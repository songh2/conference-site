#!/usr/bin/env python3
"""인쇄 프리플라이트(유효 PPI·슬롯 초과·4모듈 QR·도련/재단선) 및 배포용 ZIP / 내부 인수인계 패키지 점검·생성."""
import copy
import hashlib
import io
import json
import os
import re
import shutil
import struct
import tempfile
import zipfile
from pathlib import Path

HTTPS_PREFIX = "https" + "://"
HTTP_PREFIX = "http" + "://"
GH_IO_DOMAIN = "songh2." + "github" + ".io"
PUBLIC_STATIC_TOP_FILES = frozenset({"index.html", "conference.json", ".nojekyll", "README.md"})
SITE_README_TEMPLATE = (
    "# {title}\n\n"
    f"이 저장소는 [conference-site 웹 도구]({HTTPS_PREFIX}{GH_IO_DOMAIN}/conference-site/)로 만든 행사 홈페이지입니다.\n\n"
    "- 홈페이지 주소: 저장소 **Settings → Pages** 에 표시됩니다.\n"
    "- 내용을 고칠 때: 웹 도구에서 보관해 둔 **원본 conference.json**(또는 내부 인수인계 패키지)을 불러와 고친 뒤, "
    "새 게시용 ZIP 의 파일을 이 저장소에 다시 올립니다(같은 이름은 덮어쓰기).\n"
    "- 이 저장소의 `conference.json` 은 공개본입니다. 이메일은 수집 방지 처리(`email_enc`)되어 있으며, "
    "평문 이메일이나 비공개 파일이 든 내부 원본은 여기에 올리지 마세요.\n"
)
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
SECRET_KEY_LEAK_RE = re.compile(r"(?:\bsk-(?:factchat|fc|proj|live|test|ant)-[A-Za-z0-9._\-]{8,}\b|\bsk-[A-Za-z0-9._\-]{16,}\b|\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b|\bAIzaSy[A-Za-z0-9_\-]{20,}\b|Authorization\s*:\s*Bearer\s+[A-Za-z0-9._\-]{10,}|(?:FACTCHAT_API_KEY|GEMINI_API_KEY|OPENAI_API_KEY)\s*=\s*['\"]?[A-Za-z0-9._\-]{8,})")
ADMIN_EDIT_RE = re.compile(r"/(?:edit|aring|admin)(?:[/?#]|$)", re.IGNORECASE)
EXTERNAL_FONT_RE = re.compile(r"fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net/gh/orioncactus/pretendard", re.IGNORECASE)

PAPER_MM = {
    "A1": (594, 841),
    "A2": (420, 594),
    "A3": (297, 420),
    "A4": (210, 297),
    "WIDE_PRINT": (420, 221),
    "WIDE_WEB": (423, 222),
}

SLOT_LIMITS = {
    "editorial": 40,
    "scene": 32,
    "program": 28,
    "speakers": 30,
    "lecture": 1,
    "photo": 12,
    "classic": 20,
    "qisk-landmark": 14,
    "husnu-watercolor": 16,
    "cm2la-colloquium": 4,
    "kias-blueprint": 4,
    "minds-orbit": 16,
    "society-plenary": 7,
    "dgt-tessellation": 12,
}


def is_http_url(val):
    s = str(val or "").strip()
    return s.startswith((HTTPS_PREFIX, HTTP_PREFIX))


def is_spreadsheet_url(val):
    s = str(val or "").strip().lower()
    return ("docs.google." + "com/spreadsheets") in s


def is_admin_edit_url(val):
    s = str(val or "").strip()
    if not is_http_url(s):
        return False
    if "docs.google.com/" in s and "/edit" in s.lower():
        return True
    if "forms.gle/" not in s and "docs.google.com/forms/" in s and "viewform" not in s.lower() and ADMIN_EDIT_RE.search(s):
        return True
    return False


def qr_fingerprint(reg_url, info_url):
    payload = f"reg={str(reg_url or '').strip()}|info={str(info_url or '').strip()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]


def resolve_poster_qrs(data):
    """사전등록 신청용 QR 주소와 홈페이지 안내용 QR 주소를 분리해 반환한다."""
    poster = data.get("poster") or {}
    reg = data.get("registration") or {}
    info_url = str(poster.get("url") or data.get("site_url") or "").strip()
    reg_url = str(poster.get("registration_url") or reg.get("form_url") or "").strip()
    reg_status = str(reg.get("status") or "auto").strip()
    if reg_status in ("closed", "soon", "not_required"):
        reg_url = str(poster.get("registration_url") or "").strip()

    errors, warnings = [], []
    if reg_url and is_admin_edit_url(reg_url):
        errors.append(f"사전등록 주소에 편집용(/edit) 관리자 링크가 들어 있습니다. 응답자용 공개 링크(viewform)로 바꾸세요 → {reg_url}")
    if info_url and is_admin_edit_url(info_url):
        errors.append(f"홈페이지 안내 주소에 편집용(/edit) 링크가 들어 있습니다 → {info_url}")

    fp = qr_fingerprint(reg_url, info_url)
    verified_fp = str(poster.get("qr_verified_hash") or "").strip()
    qr_verified = bool(verified_fp and verified_fp == fp)
    if verified_fp and verified_fp != fp:
        warnings.append("QR 연결 주소가 변경되어 이전 QR 스캔 확인 상태가 만료되었습니다. 변경된 QR을 휴대폰으로 다시 스캔해 확인하세요.")

    return {
        "registration_url": reg_url,
        "info_url": info_url,
        "fingerprint": fp,
        "qr_verified": qr_verified,
        "errors": errors,
        "warnings": warnings,
    }


def make_qr_svg(url, warnings=None, dark="#111111"):
    """ISO/IEC 18004 최소 4모듈 밝은 보호 여백(quiet zone)과 흰색 배경을 SVG 내부에 보장한다."""
    if not url:
        return ""
    try:
        import segno
    except ImportError:
        import sys
        whl = Path(__file__).resolve().parent.parent / "web" / "vendor" / "segno-1.6.6-py3-none-any.whl"
        if whl.is_file() and str(whl) not in sys.path:
            sys.path.insert(0, str(whl))
        try:
            import segno
        except ImportError:
            if isinstance(warnings, list):
                warnings.append("QR 코드: segno 가 없어 생략했습니다. 주소는 글자로 표시됩니다.")
            return ""
    q = segno.make(str(url), error="m")
    raw_svg = q.svg_inline(dark=dark, light="#ffffff", border=4, omitsize=True)
    m = re.search(r'viewBox="0 0 (\d+) (\d+)"', raw_svg)
    if m and '<rect ' not in raw_svg:
        vb_w, vb_h = m.group(1), m.group(2)
        raw_svg = raw_svg.replace(
            f'viewBox="0 0 {vb_w} {vb_h}">',
            f'viewBox="0 0 {vb_w} {vb_h}" shape-rendering="crispEdges"><rect width="{vb_w}" height="{vb_h}" fill="#ffffff"/>',
            1,
        )
    raw_svg = raw_svg.replace(f'stroke="{dark}"', f'stroke="{dark}" stroke-width="1.06"', 1)
    return raw_svg

def read_image_dimensions(raw_bytes):
    """표준 라이브러리만으로 PNG / JPEG 픽셀 해상도(가로, 세로)를 읽는다."""
    if not raw_bytes or len(raw_bytes) < 24:
        return None
    if raw_bytes[:8] == b"\x89PNG\r\n\x1a\n":
        w, h = struct.unpack(">II", raw_bytes[16:24])
        return (int(w), int(h))
    if raw_bytes[:2] == b"\xff\xd8":
        i = 2
        n = len(raw_bytes)
        while i + 9 < n:
            if raw_bytes[i] != 0xFF:
                i += 1
                continue
            marker = raw_bytes[i + 1]
            while marker == 0xFF and i + 2 < n:
                i += 1
                marker = raw_bytes[i + 1]
            if marker in (0xD8, 0xD9):
                i += 2
                continue
            if i + 4 > n:
                break
            seg_len = struct.unpack(">H", raw_bytes[i + 2 : i + 4])[0]
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                if i + 9 <= n:
                    h, w = struct.unpack(">HH", raw_bytes[i + 5 : i + 9])
                    return (int(w), int(h))
                break
            if seg_len < 2:
                break
            i += 2 + seg_len
    return None


def compute_effective_ppi(px_w, px_h, box_mm_w, box_mm_h):
    if not px_w or not px_h or box_mm_w <= 0 or box_mm_h <= 0:
        return 0.0
    ppi_w = px_w / (box_mm_w / 25.4)
    ppi_h = px_h / (box_mm_h / 25.4)
    return round(min(ppi_w, ppi_h), 1)


def ppi_thresholds_for_size(size):
    sz = str(size or "A2").upper()
    if sz in ("A4", "A3"):
        return (250.0, 180.0)
    if sz == "WIDE_WEB":
        return (96.0, 72.0)
    return (180.0, 120.0)


def check_poster_preflight(data, site_dir=None, layout="program", size="A2"):
    """포스터 인쇄 전 유효 PPI, 슬롯 초과, QR 분리·유효성을 점검한다."""
    poster = data.get("poster") or {}
    sz = str(size or poster.get("size") or "A2").upper()
    w_mm, h_mm = PAPER_MM.get(sz, (420, 594))
    if layout == "kias-blueprint" and w_mm < h_mm:
        w_mm, h_mm = h_mm, w_mm

    holds, warnings, metrics = [], [], {}
    qr_info = resolve_poster_qrs(data)
    holds.extend(qr_info["errors"])
    warnings.extend(qr_info["warnings"])

    speakers = [s for s in (data.get("speakers") or []) if isinstance(s, dict) and s.get("name")]
    talks = sum(
        1
        for d in (data.get("program") or [])
        if isinstance(d, dict)
        for it in (d.get("items") or [])
        if isinstance(it, dict) and it.get("kind", "talk") == "talk" and (it.get("title") or it.get("speaker_id") or it.get("speaker"))
    )
    slot_cap = SLOT_LIMITS.get(layout, 20)
    count = talks if layout in ("cm2la-colloquium", "kias-blueprint", "program") and talks else len(speakers)
    overflow_mode = str(poster.get("overflow_mode") or "hold").strip()
    if count > slot_cap:
        if overflow_mode == "curated_with_full_qr" and bool(qr_info["info_url"]):
            warnings.append(
                f"슬롯 초과 요약 모드: 전체 {count}건 중 대표 {slot_cap}건만 인쇄하고 나머지는 홈페이지 안내 QR로 연결합니다."
            )
        else:
            holds.append(
                f"배치 '{layout}' 권장 슬롯({slot_cap}건)을 초과했습니다(현재 {count}건). 포스터 설정에서 '대표 연사만 인쇄 + 전체 일정 QR 안내(curated_with_full_qr)'를 선택하거나 명단형/일정표형 배치를 고르세요."
            )
    metrics["slot_count"] = count
    metrics["slot_limit"] = slot_cap

    rec_ppi, hold_ppi = ppi_thresholds_for_size(sz)
    if site_dir:
        base = Path(site_dir)
        img_checks = []
        hero_ref = poster.get("image") or (data.get("hero") or {}).get("image")
        if hero_ref and not is_http_url(hero_ref):
            img_checks.append(("대표 배경 이미지", hero_ref, w_mm, h_mm * 0.5))
        am_pf = data.get("artwork_manifest") if isinstance(data.get("artwork_manifest"), dict) else {}
        if not hero_ref and am_pf.get("kind") == "raster_editorial":
            orig_d = base / "_originals"
            art_ref = ""
            if orig_d.is_dir():
                cands = sorted(orig_d.glob("cleaned-*"))
                if cands:
                    art_ref = f"_originals/{cands[0].name}"
            if not art_ref and am_pf.get("web_desktop_src"):
                art_ref = str(am_pf["web_desktop_src"])
            if art_ref:
                # 실제 포스터 원화 도판 인쇄 폭(무리한 전면 확대 없이 340x170mm 도판 프레임 조판) 기준 PPI 검산
                plate_w = min(340.0, w_mm * 0.81)
                plate_h = plate_w * 0.5
                img_checks.append(("대표 원화 도판", art_ref, plate_w, plate_h))
        for idx, sp in enumerate(speakers):
            pref = sp.get("photo")
            if pref and not is_http_url(pref):
                img_checks.append((f"연사 사진({idx + 1})", pref, w_mm * 0.22, w_mm * 0.275))
        ppi_list = []
        for label, ref, bw, bh in img_checks:
            p = (base / ref).resolve()
            if p.is_file() and p.suffix.lower() in (".png", ".jpg", ".jpeg"):
                dims = read_image_dimensions(p.read_bytes())
                if dims:
                    eff = compute_effective_ppi(dims[0], dims[1], bw, bh)
                    ppi_list.append({"label": label, "ref": ref, "px": dims, "effective_ppi": eff})
                    if eff < hold_ppi:
                        holds.append(f"{label}({ref}) 유효 해상도가 {eff} PPI 로 인쇄 보류 기준({int(hold_ppi)} PPI) 미만입니다.")
                    elif eff < rec_ppi:
                        warnings.append(f"{label}({ref}) 유효 해상도가 {eff} PPI 로 권장 기준({int(rec_ppi)} PPI)보다 낮습니다.")
        metrics["images"] = ppi_list

    status = "hold" if holds else ("warn" if warnings else "ready")
    return {
        "status": status,
        "holds": holds,
        "warnings": warnings,
        "qr": qr_info,
        "metrics": metrics,
    }


def crop_marks_svg(trim_w_mm, trim_h_mm, bleed_mm=3):
    """+3mm 도련(bleed) 바깥 모서리에 인쇄소용 벡터 재단선(crop marks)을 그린다."""
    if not bleed_mm or bleed_mm <= 0:
        return ""
    b = float(bleed_mm)
    tw = float(trim_w_mm)
    th = float(trim_h_mm)
    total_w = tw + 2 * b
    total_h = th + 2 * b
    arm = max(2.2, b * 0.82)
    gap = 0.6
    x0, x1 = b, b + tw
    y0, y1 = b, b + th
    segs = [
        f"M 0 {y0} L {x0 - gap} {y0}",
        f"M {x0} 0 L {x0} {y0 - gap}",
        f"M {total_w - arm} {y0} L {total_w} {y0}",
        f"M {x1} 0 L {x1} {y0 - gap}",
        f"M 0 {y1} L {x0 - gap} {y1}",
        f"M {x0} {y1 + gap} L {x0} {total_h}",
        f"M {x1 + gap} {y1} L {total_w} {y1}",
        f"M {x1} {y1 + gap} L {x1} {total_h}",
    ]
    d_attr = " ".join(segs)
    return (
        f'<svg class="crop-marks" viewBox="0 0 {total_w} {total_h}" '
        f'style="position:absolute;inset:0;width:{total_w}mm;height:{total_h}mm;z-index:99;pointer-events:none" aria-hidden="true">'
        f'<path d="{d_attr}" stroke="#111111" stroke-width="0.2" fill="none"/>'
        f'<path d="{d_attr}" stroke="#ffffff" stroke-width="0.08" stroke-dasharray="0.6 0.6" fill="none"/>'
        "</svg>"
    )


def strip_jpeg_exif(raw_bytes):
    """공개 배포용 JPEG 에서 APP1(EXIF/GPS 위치·촬영 기기 메타데이터) 세그먼트를 제거한다."""
    if not raw_bytes or len(raw_bytes) < 4 or raw_bytes[:2] != b"\xff\xd8":
        return raw_bytes
    out = bytearray(b"\xff\xd8")
    i = 2
    n = len(raw_bytes)
    while i < n:
        if raw_bytes[i] != 0xFF:
            out.extend(raw_bytes[i:])
            break
        if i + 1 >= n:
            out.extend(raw_bytes[i:])
            break
        marker = raw_bytes[i + 1]
        if marker == 0xDA:  # SOS: 이미지 스캔 데이터 시작
            out.extend(raw_bytes[i:])
            break
        if marker in (0xD8, 0xD9) or (0xD0 <= marker <= 0xD7):
            out.extend(raw_bytes[i : i + 2])
            i += 2
            continue
        if i + 4 > n:
            out.extend(raw_bytes[i:])
            break
        seg_len = struct.unpack(">H", raw_bytes[i + 2 : i + 4])[0]
        seg_end = i + 2 + seg_len
        if marker == 0xE1 and raw_bytes[i + 4 : i + 10] in (b"Exif\x00\x00", b"http:/"):
            i = seg_end
            continue
        out.extend(raw_bytes[i:seg_end])
        i = seg_end
    return bytes(out)


def normalize_local_asset_ref(raw_ref):
    """로컬 assets/... 참조 경로를 정규화하고 상위 경로(..)·역슬래시·루트 경로를 차단한다."""
    if raw_ref is None:
        return (None, None)
    s = str(raw_ref).strip()
    if not s:
        return (None, None)
    low = s.lower()
    if s.startswith((HTTPS_PREFIX, HTTP_PREFIX)) or low.startswith(("data:", "mailto:", "tel:", "#")):
        return (None, None)
    if "\x00" in s or "\\" in s:
        return (None, "경로에 허용되지 않는 문자(\\\\ 또는 제어문자)가 포함되어 있습니다")
    clean = s.split("#", 1)[0].split("?", 1)[0].strip()
    if clean.startswith("./"):
        clean = clean[2:]
    if clean.startswith("/"):
        return (None, "절대 경로(/...)는 허용되지 않습니다. assets/... 상대 경로를 사용하세요")
    parts = [p for p in clean.split("/") if p != ""]
    if not parts:
        return (None, None)
    if any(p in (".", "..") for p in parts):
        return (None, "상위 경로(..) 또는 현재 경로(.) 참조는 허용되지 않습니다")
    if parts[0] != "assets":
        return (None, "로컬 첨부 파일은 반드시 assets/ 폴더 아래 경로여야 합니다")
    if len(parts) < 2:
        return (None, "assets/ 뒤에 실제 파일 경로가 필요합니다")
    return ("/".join(parts), None)


def iter_schema_asset_fields(data, include_unconsented_portraits=False):
    """스키마에서 공개·첨부 파일을 담을 수 있는 명시적 필드만 순회한다 (_todo·자유 텍스트 제외)."""
    if not isinstance(data, dict):
        return
    hero = data.get("hero")
    if isinstance(hero, dict) and hero.get("image"):
        yield ("hero.image", hero.get("image"))
    logo = data.get("logo")
    if isinstance(logo, dict) and logo.get("src"):
        yield ("logo.src", logo.get("src"))
    poster = data.get("poster")
    if isinstance(poster, dict) and poster.get("image"):
        yield ("poster.image", poster.get("image"))
    pub_poster = data.get("published_poster")
    if isinstance(pub_poster, dict):
        if pub_poster.get("image"):
            yield ("published_poster.image", pub_poster.get("image"))
        if pub_poster.get("pdf"):
            yield ("published_poster.pdf", pub_poster.get("pdf"))
    ab = data.get("abstract_book")
    if isinstance(ab, dict) and ab.get("file"):
        yield ("abstract_book.file", ab.get("file"))
    venue = data.get("venue")
    if isinstance(venue, dict):
        if venue.get("campus_map_url"):
            yield ("venue.campus_map_url", venue.get("campus_map_url"))
        cm = venue.get("campus_map")
        if isinstance(cm, dict) and cm.get("src"):
            yield ("venue.campus_map.src", cm.get("src"))
        for i, rt in enumerate(venue.get("routes") or []):
            if isinstance(rt, dict) and rt.get("source"):
                src_val = str(rt.get("source")).strip()
                if src_val.startswith(("assets/", "./assets/", "../", "/")) or "\\" in src_val:
                    yield (f"venue.routes[{i}].source", src_val)
    for i, sp in enumerate(data.get("speakers") or []):
        if not isinstance(sp, dict):
            continue
        if sp.get("photo"):
            if include_unconsented_portraits or sp.get("portrait_consent") is True:
                yield (f"speakers[{i}].photo", sp.get("photo"))
        slides = sp.get("slides")
        if isinstance(slides, str) and slides.strip():
            yield (f"speakers[{i}].slides", slides)
        elif isinstance(slides, list):
            for j, sl in enumerate(slides):
                if isinstance(sl, dict) and sl.get("url"):
                    yield (f"speakers[{i}].slides[{j}].url", sl.get("url"))
    for i, dl in enumerate(data.get("downloads") or []):
        if isinstance(dl, dict) and dl.get("url"):
            yield (f"downloads[{i}].url", dl.get("url"))
    for i, gl in enumerate(data.get("gallery") or []):
        if isinstance(gl, dict) and gl.get("src"):
            yield (f"gallery[{i}].src", gl.get("src"))
    if data.get("og_image"):
        yield ("og_image", data.get("og_image"))
    ed = data.get("editorial_design")
    if isinstance(ed, dict) and isinstance(ed.get("responsive_picture"), dict):
        rp = ed["responsive_picture"]
        for idx, item in enumerate(rp.get("desktop_sources") or []):
            if isinstance(item, dict) and item.get("src"):
                yield (f"editorial_design.responsive_picture.desktop_sources[{idx}].src", item["src"])
        for idx, item in enumerate(rp.get("mobile_sources") or []):
            if isinstance(item, dict) and item.get("src"):
                yield (f"editorial_design.responsive_picture.mobile_sources[{idx}].src", item["src"])
        fb = rp.get("fallback")
        if isinstance(fb, dict) and fb.get("src"):
            yield ("editorial_design.responsive_picture.fallback.src", fb["src"])
    am = data.get("artwork_manifest")
    if isinstance(am, dict):
        if am.get("web_desktop_src"):
            yield ("artwork_manifest.web_desktop_src", am["web_desktop_src"])
        if am.get("web_mobile_src"):
            yield ("artwork_manifest.web_mobile_src", am["web_mobile_src"])
        srcset = str(am.get("web_srcset") or "").strip()
        if srcset:
            for s_idx, part in enumerate(srcset.split(",")):
                tok = part.strip().split()[0] if part.strip() else ""
                if tok.startswith("assets/"):
                    yield (f"artwork_manifest.web_srcset[{s_idx}]", tok)
    for i, spn in enumerate(data.get("sponsors") or []):
        if isinstance(spn, dict) and spn.get("logo"):
            yield (f"sponsors[{i}].logo", spn.get("logo"))


def scrub_private_fields(raw_data):
    """원본 객체에서 비공개 메모(_*), 미동의 참가자, 비공개 회의, 명시적 동의 없는 연사 사진을 제거한 공개 사본을 반환한다."""
    def _strip_underscore(obj):
        if isinstance(obj, dict):
            return {k: _strip_underscore(v) for k, v in obj.items() if not str(k).startswith("_")}
        if isinstance(obj, list):
            return [_strip_underscore(x) for x in obj]
        return obj

    out = _strip_underscore(copy.deepcopy(raw_data))
    if not isinstance(out, dict):
        return {}
    if "participants" in out:
        if isinstance(out["participants"], list):
            consented = [
                p for p in out["participants"]
                if isinstance(p, dict) and (p.get("public_consent") is True or p.get("public") is True)
            ]
            if consented:
                out["participants"] = consented
            else:
                del out["participants"]
    if isinstance(out.get("poster"), dict) and isinstance(out["poster"].get("online_meeting"), dict):
        if out["poster"]["online_meeting"].get("public") is not True:
            del out["poster"]["online_meeting"]
    for sp in out.get("speakers") or []:
        if isinstance(sp, dict) and sp.get("portrait_consent") is not True:
            sp.pop("photo", None)
    return out


def is_safe_local_asset_file(site_dir, norm_ref):
    """site_dir/assets 안의 실제 일반 파일인지 검증하고 외부를 가리키는 심볼릭 링크를 차단한다."""
    norm, err = normalize_local_asset_ref(norm_ref)
    if err or not norm:
        return (False, err or "유효하지 않은 자산 경로")
    site_root = Path(site_dir)
    if not site_root.exists():
        return (False, "사이트 폴더가 없습니다")
    site_resolved = site_root.resolve()
    assets_dir = site_root / "assets"
    if assets_dir.is_symlink():
        try:
            assets_dir.resolve().relative_to(site_resolved)
        except ValueError:
            return (False, "assets 폴더가 사이트 외부 경로를 가리키는 심볼릭 링크입니다")
    cur = site_root
    for part in norm.split("/"):
        cur = cur / part
        if cur.is_symlink():
            try:
                cur.resolve().relative_to((site_root / "assets").resolve())
            except ValueError:
                return (False, f"심볼릭 링크가 사이트 assets 외부 경로를 가리킵니다 ({norm})")
    try:
        resolved = cur.resolve()
        resolved.relative_to((site_root / "assets").resolve())
    except ValueError:
        return (False, f"파일 경로가 assets 폴더 바깥을 가리킵니다 ({norm})")
    if not resolved.is_file():
        return (False, "파일이 존재하지 않습니다")
    return (True, "")


def inspect_public_asset_policy(raw_data, site_dir=None):
    """초상권 명시 동의·과거 미입력 재확인·거부 사진 타 필드 충돌·상위 경로·심볼릭 링크 정책을 일괄 검사한다."""
    errors, warnings = [], []
    rejected_map = {}
    unconfirmed_map = {}

    for i, sp in enumerate((raw_data or {}).get("speakers") or []):
        if not isinstance(sp, dict):
            continue
        raw_photo = str(sp.get("photo") or "").strip()
        consent = sp.get("portrait_consent")
        if consent not in (None, "", True, False):
            errors.append(f"speakers[{i}].portrait_consent 는 true 또는 false 여야 합니다 → {consent!r}")
        if not raw_photo:
            continue
        norm, perr = normalize_local_asset_ref(raw_photo)
        if perr:
            errors.append(f"speakers[{i}].photo: {perr} → {raw_photo!r}")
            key = raw_photo
        else:
            key = norm or raw_photo
        if consent is True:
            continue
        if consent is False:
            rejected_map.setdefault(key, []).append(f"speakers[{i}].photo")
        else:
            unconfirmed_map.setdefault(key, []).append(f"speakers[{i}].photo")
            warnings.append(
                f"[초상권 재확인 대상] speakers[{i}].photo ({raw_photo}): 과거 동의값(portrait_consent)이 비어 있습니다. "
                "원본 경로는 유지되나 본인 동의를 재확인해 체크(true)하기 전에는 공개 배포본에서 제외됩니다."
            )

    allowed_refs = set()
    excluded_symlinks = []
    for field_path, val in iter_schema_asset_fields(raw_data, include_unconsented_portraits=False):
        s_val = str(val or "").strip()
        if not s_val:
            continue
        norm, perr = normalize_local_asset_ref(s_val)
        if perr:
            errors.append(f"{field_path}: {perr} → {s_val!r}")
            continue
        key = norm or s_val
        if key in rejected_map:
            owners = ", ".join(rejected_map[key])
            errors.append(
                f"초상권 거부 사진 참조 충돌: {owners} 에서 공개 거부(portrait_consent=false)된 파일 '{key}' 이(가) "
                f"'{field_path}' 에서도 참조되고 있습니다. 조용히 포함할 수 없으므로 중복 참조를 제거하거나 동의를 확인하세요."
            )
            continue
        if key in unconfirmed_map:
            owners = ", ".join(unconfirmed_map[key])
            errors.append(
                f"초상권 미확인 사진 참조 충돌: {owners} 의 재확인 대상 파일 '{key}' 이(가) "
                f"'{field_path}' 에서도 참조되고 있습니다. 초상권 동의를 먼저 확인하거나 중복 참조를 제거하세요."
            )
            continue
        if norm:
            if site_dir is not None:
                cand = Path(site_dir) / norm
                if cand.exists() or cand.is_symlink():
                    safe_ok, reason = is_safe_local_asset_file(site_dir, norm)
                    if not safe_ok:
                        excluded_symlinks.append((field_path, norm, reason))
                        warnings.append(f"{field_path}: {reason} — 공개 배포 파일에서 제외합니다")
                        continue
            allowed_refs.add(norm)

    return {
        "errors": errors,
        "warnings": warnings,
        "allowed_refs": sorted(allowed_refs),
        "rejected_refs": sorted(rejected_map.keys()),
        "unconfirmed_refs": sorted(unconfirmed_map.keys()),
        "excluded_symlinks": excluded_symlinks,
    }


def collect_public_asset_refs(public_data, want_ics=False):
    """공개용 객체(public_data)의 허용 필드에서 로컬 assets/... 파일 목록만 산출한다."""
    refs = set()
    for _fp, val in iter_schema_asset_fields(public_data, include_unconsented_portraits=False):
        norm, err = normalize_local_asset_ref(val)
        if norm and not err:
            refs.add(norm)
    if want_ics:
        refs.add("assets/conference.ics")
    return sorted(refs)


def stage_public_site(site_dir, index_html_text, public_data, want_ics=False, ics_text="", default_readme_text=""):
    """새 임시 스테이징 폴더에 공개 허용된 파일만 조립해 반환한다 (원본→공개객체→허용참조→새임시폴더)."""
    stage_dir = Path(tempfile.mkdtemp(prefix="conf-public-stage-"))
    (stage_dir / "index.html").write_text(index_html_text, encoding="utf-8", newline="\n")
    (stage_dir / "conference.json").write_text(json.dumps(public_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    (stage_dir / ".nojekyll").write_text("", encoding="utf-8", newline="\n")

    site_root = Path(site_dir)
    readme_src = site_root / "README.md"
    if readme_src.exists() and not readme_src.is_symlink() and readme_src.is_file():
        shutil.copy2(readme_src, stage_dir / "README.md")
    elif default_readme_text:
        (stage_dir / "README.md").write_text(default_readme_text, encoding="utf-8", newline="\n")

    copied = []
    skipped_warnings = []
    for norm_ref in collect_public_asset_refs(public_data, want_ics=False):
        cand = site_root / norm_ref
        if not cand.exists() and not cand.is_symlink():
            continue
        safe_ok, reason = is_safe_local_asset_file(site_root, norm_ref)
        if not safe_ok:
            skipped_warnings.append(f"{norm_ref}: {reason} — 배포에서 제외됨")
            continue
        dst = stage_dir / norm_ref
        dst.parent.mkdir(parents=True, exist_ok=True)
        raw_bytes = cand.read_bytes()
        if cand.suffix.lower() in (".jpg", ".jpeg"):
            raw_bytes = strip_jpeg_exif(raw_bytes)
        dst.write_bytes(raw_bytes)
        copied.append(norm_ref)

    # v4.2: 공개 허용된 순수 벡터 일러스트·세션 픽토그램 SVG 원본 복사 (내부 구도 비교 스케치·안전영역 가이드·내부 프롬프트 제외)
    illust_src_dir = site_root / "assets" / "illustrations"
    ed_cfg = public_data.get("editorial_design") if isinstance(public_data.get("editorial_design"), dict) else {}
    if (
        illust_src_dir.is_dir()
        and not illust_src_dir.is_symlink()
        and ed_cfg.get("active_fallback") != "monograph-ledger"
        and ed_cfg.get("visual_mode") != "typographic"
        and ed_cfg.get("composition") not in ("woodblock-plate", "horizon-plate", "math-broadsheet", "monograph-ledger")
    ):
        for svg_cand in sorted(illust_src_dir.glob("*.svg")):
            if svg_cand.name.startswith(("sketch-", "safe-zone-")):
                continue
            rel_ref = f"assets/illustrations/{svg_cand.name}"
            safe_ok, _ = is_safe_local_asset_file(site_root, rel_ref)
            if safe_ok:
                dst_svg = stage_dir / rel_ref
                dst_svg.parent.mkdir(parents=True, exist_ok=True)
                dst_svg.write_bytes(svg_cand.read_bytes())
                copied.append(rel_ref)

    icons_src_dir = site_root / "assets" / "icons"
    if (
        icons_src_dir.is_dir()
        and not icons_src_dir.is_symlink()
        and ed_cfg.get("visual_mode") != "typographic"
        and ed_cfg.get("artwork_mode") != "typographic"
    ):
        for ico_cand in sorted(icons_src_dir.glob("*.svg")):
            rel_ico = f"assets/icons/{ico_cand.name}"
            safe_ok, _ = is_safe_local_asset_file(site_root, rel_ico)
            if safe_ok:
                dst_ico = stage_dir / rel_ico
                dst_ico.parent.mkdir(parents=True, exist_ok=True)
                dst_ico.write_bytes(ico_cand.read_bytes())
                copied.append(rel_ico)

    if want_ics and ics_text:
        ics_dst = stage_dir / "assets" / "conference.ics"
        ics_dst.parent.mkdir(parents=True, exist_ok=True)
        ics_dst.write_text(ics_text, encoding="utf-8", newline="\n")
        copied.append("assets/conference.ics")

    return stage_dir, sorted(set(copied)), skipped_warnings


def sync_staged_to_deploy(stage_dir, deploy_dir, site_dir=None):
    """스테이징 폴더의 공개 산출물을 deploy_dir 로 반영한다."""
    stage_root = Path(stage_dir)
    deploy_root = Path(deploy_dir)
    if site_dir is not None and deploy_root.resolve() == Path(site_dir).resolve():
        raise ValueError("배포 폴더(--deploy)는 원본 폴더(site_dir)와 같을 수 없습니다.")
    deploy_root.mkdir(parents=True, exist_ok=True)

    target_assets = deploy_root / "assets"
    if site_dir is not None and target_assets.exists():
        if target_assets.resolve() == (Path(site_dir) / "assets").resolve():
            raise ValueError("배포 assets 경로가 원본 assets 경로와 같습니다.")
    if target_assets.is_symlink() or target_assets.is_file():
        target_assets.unlink()
    elif target_assets.is_dir():
        shutil.rmtree(target_assets)

    staged_assets = stage_root / "assets"
    if staged_assets.is_dir():
        shutil.copytree(staged_assets, target_assets)

    for top_name in PUBLIC_STATIC_TOP_FILES:
        src = stage_root / top_name
        dst = deploy_root / top_name
        if src.is_file():
            if dst.is_symlink():
                dst.unlink()
            shutil.copy2(src, dst)
        elif top_name == "README.md" and dst.is_symlink():
            dst.unlink()


def pack_dir_to_zip_bytes(folder_dir):
    """스테이징 또는 배포 폴더의 파일들을 결정론적 순서의 ZIP 바이트로 묶는다."""
    root = Path(folder_dir)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for p in sorted(root.rglob("*")):
            if p.is_file() and not p.is_symlink():
                zf.write(p, p.relative_to(root).as_posix())
    return buf.getvalue()


def audit_public_zip(zip_bytes):
    """공개 홈페이지 게시용 ZIP 을 배포 전 점검한다 (허용 파일 목록·25MiB/100개 한도·중첩·대소문자·평문 이메일·비공개 메모·초상권·EXIF)."""
    errors, warnings, files = [], [], []
    max_one = 25 * 1024 * 1024
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        infos = [inf for inf in zf.infolist() if not inf.is_dir()]
        names = [inf.filename for inf in infos]
        name_set = set(names)
        lower_map = {nm.lower(): nm for nm in names}

        if "index.html" not in name_set:
            errors.append("ZIP 최상위에 index.html 이 없습니다(폴더가 한 겹 더 감싸졌는지 확인하세요).")
        if "conference.json" not in name_set:
            errors.append("ZIP 최상위에 공개본 conference.json 이 없습니다.")
        if len(infos) > 100:
            warnings.append(f"파일 수가 {len(infos)}개로 GitHub 웹 화면 드래그 업로드 한도(100개)를 넘습니다. Git CLI 로 올리거나 불필요한 파일을 줄이세요.")

        conf_data = None
        allowed_assets = set()
        if "conference.json" in name_set:
            try:
                conf_data = json.loads(zf.read("conference.json").decode("utf-8"))
            except Exception as exc:  # noqa: BLE001
                errors.append(f"conference.json JSON 파싱 오류: {exc}")
            if isinstance(conf_data, dict):
                priv_keys = [k for k in conf_data.keys() if str(k).startswith("_")]
                if priv_keys:
                    errors.append(f"conference.json 에 내부 전용 키({', '.join(priv_keys)})가 남아 있습니다.")
                for idx, pt in enumerate(conf_data.get("participants") or []):
                    if not isinstance(pt, dict) or not (pt.get("public_consent") is True or pt.get("public") is True):
                        errors.append(f"conference.json participants[{idx}] 에 공개 동의 없는 참가자가 남아 있습니다.")
                        break
                for idx, sp in enumerate(conf_data.get("speakers") or []):
                    if isinstance(sp, dict) and sp.get("photo") and sp.get("portrait_consent") is not True:
                        errors.append(f"conference.json speakers[{idx}].photo 에 명시적 초상권 동의(portrait_consent=true) 없는 사진이 남아 있습니다.")
                pol = inspect_public_asset_policy(conf_data)
                errors.extend(pol["errors"])
                want_ics = bool(conf_data.get("calendar_ics")) or any(
                    isinstance(dl, dict) and dl.get("url") == "assets/conference.ics"
                    for dl in (conf_data.get("downloads") or [])
                )
                allowed_assets = set(collect_public_asset_refs(conf_data, want_ics=want_ics))

        for inf in infos:
            nm = inf.filename
            sz = inf.file_size
            files.append({"path": nm, "bytes": sz})
            if ".." in nm.split("/") or nm.startswith("/"):
                errors.append(f"허용되지 않는 압축 경로({nm})가 포함되어 있습니다.")
            if nm.lower().endswith(".zip"):
                errors.append(f"ZIP 안에 또 다른 압축 파일({nm})이 들어 있습니다.")
            if nm.startswith("internal/") or nm in ("HANDOVER.md", "ASSET_RIGHTS.json", "DO_NOT_PUBLISH_TO_GITHUB.txt"):
                errors.append(f"공개용 ZIP 에 내부 인수인계 전용 파일({nm})이 포함되어 있습니다.")
            elif nm.startswith("assets/"):
                if conf_data is not None and nm not in allowed_assets and not re.match(r"^assets/(icons/picto-[A-Za-z0-9_-]+|illustrations/(hero-topic|bridge-datum|picto-[A-Za-z0-9_-]+))\.svg$", nm):
                    errors.append(f"공개 허용 목록에 없는 미참조·비동의 파일({nm})이 ZIP 에 포함되어 있습니다.")
            elif nm not in PUBLIC_STATIC_TOP_FILES:
                errors.append(f"공개 허용 목록에 없는 최상위 파일({nm})이 ZIP 에 포함되어 있습니다.")
            if sz > max_one:
                errors.append(f"{nm} 크기가 {sz / (1024 * 1024):.1f} MiB 로 GitHub 웹 업로드 한도(25 MiB)를 초과합니다.")
            raw = zf.read(nm)
            raw_latin = raw.decode("latin-1", errors="ignore")
            if SECRET_KEY_LEAK_RE.search(raw_latin):
                errors.append(f"{nm}: API 비밀키 또는 인증 토큰 의심 문자열이 포함되어 공개 배포가 차단되었습니다.")
            if nm.lower().endswith((".jpg", ".jpeg")) and b"Exif\x00\x00" in raw[:4096]:
                warnings.append(f"{nm}: JPEG EXIF 메타데이터가 남아 있습니다.")
            if nm.endswith((".html", ".json", ".ics")):
                txt = raw.decode("utf-8", errors="replace")
                if '"_todo"' in txt or '"_internal"' in txt:
                    errors.append(f"{nm}: 비공개 내부 메모(_todo)가 남아 있습니다.")
                if nm.endswith((".html", ".json")):
                    scrub = re.sub(r"data:[^\"')]+", "", txt)
                    if ("docs.google." + "com/spreadsheets") in scrub.lower():
                        errors.append(f"{nm}: 담당자용 응답 관리 구글 시트 주소(spreadsheets)가 공개 파일에 노출되었습니다.")
                    if EMAIL_RE.search(scrub):
                        errors.append(f"{nm}: 난독화되지 않은 평문 이메일 주소가 포함되어 있습니다.")
                if nm.endswith(".html"):
                    if EXTERNAL_FONT_RE.search(txt):
                        errors.append(f"{nm}: 외부 글꼴 CDN 링크가 남아 있습니다.")
                    for ref in re.findall(r'(?:src|href)="(assets/[^"#?]+)"', txt):
                        if ref not in name_set:
                            if ref.lower() in lower_map:
                                errors.append(f"대소문자 불일치 링크: HTML 은 '{ref}' 를 가리키나 실제 파일은 '{lower_map[ref.lower()]}' 입니다(GitHub Pages 404 원인).")
                            else:
                                warnings.append(f"참조된 파일 '{ref}' 이(가) ZIP 안에 없습니다.")

    return {
        "ok": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "file_count": len(files),
        "total_bytes": sum(f["bytes"] for f in files),
        "files": files,
    }


def collect_asset_rights(data):
    """업로드·참조된 로고, 배경 사진, 연사 사진의 저작권·초상권 확인 대장을 만든다."""
    items = []
    rights_meta = data.get("_asset_rights") if isinstance(data.get("_asset_rights"), dict) else {}

    def add_item(role, path, note=""):
        if not path:
            return
        meta = rights_meta.get(path) if isinstance(rights_meta.get(path), dict) else {}
        items.append({
            "role": role,
            "path": path,
            "source_or_credit": note or meta.get("source", "담당자 확인 필요"),
            "license_verified": bool(meta.get("license_verified", False)),
            "portrait_consent": meta.get("portrait_consent", "해당 없음" if "연사" not in role else "본인 동의 확인 필요"),
        })

    hero = data.get("hero") or {}
    credit = (hero.get("credit") or {}).get("ko") if isinstance(hero.get("credit"), dict) else str(hero.get("credit") or "")
    add_item("홈페이지 대표 배경", hero.get("image"), credit)
    logo = data.get("logo") or {}
    add_item("상단 기관 로고", logo.get("src"), "기관 공식 CI/BI 사용 권한 확인")
    poster = data.get("poster") or {}
    add_item("포스터 전용 사진", poster.get("image"), credit)
    for i, sp in enumerate(data.get("speakers") or []):
        if isinstance(sp, dict) and sp.get("photo"):
            nm = (sp.get("name") or {}).get("ko") if isinstance(sp.get("name"), dict) else str(sp.get("name") or f"연사 {i + 1}")
            sp_credit = str(sp.get("photo_credit") or "").strip()
            p_path = sp.get("photo")
            meta = rights_meta.get(p_path) if isinstance(rights_meta.get(p_path), dict) else {}
            if sp.get("portrait_consent") is True:
                p_consent = "본인 초상 이용 동의 확인됨 (웹·인쇄)"
            elif sp.get("portrait_consent") is False:
                p_consent = "미동의 — 공개 배포본 제외"
            else:
                p_consent = meta.get("portrait_consent", "본인 동의 확인 필요")
            items.append({
                "role": f"연사 사진 ({nm})",
                "path": p_path,
                "source_or_credit": sp_credit or meta.get("source", "촬영자·출처 확인 필요"),
                "license_verified": bool(sp_credit or meta.get("license_verified", False)),
                "portrait_consent": p_consent,
                "crop_focus_3x4": str(sp.get("photo_focus") or "center"),
            })
    for i, s in enumerate(data.get("sponsors") or []):
        if isinstance(s, dict) and s.get("logo"):
            nm = (s.get("name") or {}).get("ko") if isinstance(s.get("name"), dict) else str(s.get("name") or f"후원 {i + 1}")
            add_item(f"후원 기관 로고 ({nm})", s.get("logo"), "기관 공식 로고 파일 확인")
    return {
        "slug": data.get("slug") or "site",
        "policy": "기관 공식 배포 파일·직접 촬영본·라이선스 확인본만 게시하며, 인물 사진은 본인 초상권 동의를 확인합니다.",
        "assets": items,
    }


def render_handover_markdown(data):
    """비밀값(API 키·토큰·복구코드)을 절대 포함하지 않는 차기 담당자 인수인계 문서를 생성한다."""
    slug = data.get("slug") or "conference-site"
    title_obj = data.get("title") or {}
    title = (title_obj.get("ko") or title_obj.get("en") or slug) if isinstance(title_obj, dict) else str(title_obj)
    site_url = data.get("site_url") or f"(배포 후 확인: GitHub Organization Pages / {slug})"
    reg = data.get("registration") or {}
    reg_mode = "외부 신청서 링크(Google Forms 등)" if reg.get("form_url") and not reg.get("endpoint") else (
        "홈페이지 내장 등록 양식(Google Sheets Apps Script)" if reg.get("endpoint") else "사전등록 미사용 또는 추후 연결"
    )
    return f"""# {title} ({slug}) — 내부 인수인계 안내서 (비공개 보관용)

> 주의: 이 패키지(`internal/conference.json`, `ASSET_RIGHTS.json`, `HANDOVER.md`)에는 평문 연락처와 내부 확인 메모(`_todo`)가 포함되어 있으므로 **절대 공개 GitHub 저장소에 업로드하지 마시고**, 학과/기관 공식 공유 드라이브에만 보관하세요. API 키·비밀번호·2FA 복구코드는 이 문서와 JSON 어디에도 저장하지 않습니다.

## 1. 행사 및 배포 기본 현황
- **행사명**: {title.replace(chr(10), ' ')}
- **주소용 이름(slug)**: `{slug}`
- **공개 홈페이지 주소**: `{site_url}`
- **사전등록 접수 방식**: {reg_mode}
- **배포 확인 상태 (4단계 기준)**:
  - [ ] `배포 중` (GitHub Pages Actions 배포 진행 중, 반영에 최대 10분 소요 가능)
  - [ ] `확인 완료` (시크릿 창에서 실제 공개 URL 접속·등록 버튼·QR 스캔 대조 완료)
  - [ ] `오류` (파일 누락·대소문자 불일치·404 발생 — 스튜디오 자동 점검으로 재확인)
  - [ ] `오프라인 미확인` (인터넷 연결 전 로컬에서만 ZIP 생성 완료)

## 2. GitHub Organization 공동 소유자(Owner 2인) 및 연도별 아카이브 원칙
1. **기관/연구실 GitHub Organization 사용**: 개인 계정 단일 소유로 두지 않고 학과·연구단 Organization 아래에 `{slug}` 저장소를 둡니다.
2. **개인 계정 기반 Owner 2인 이상 유지**: 정·부 담당자 **2인 이상을 각자의 개인 GitHub 계정으로 Organization Owner** 에 등록하고, **각자 본인 계정에 개별 2단계 인증(2FA)** 을 설정합니다. (공용 아이디·공용 OTP·복구코드 보관 위치 공유는 금지합니다.)
3. **이전 연도 저장소 이름 변경(Rename) 금지**: 새해 행사를 열 때는 기존 저장소 이름을 바꾸지 말고 **새 연도 저장소(예: `{slug}` 다음 연도 신규 저장소)** 를 새로 만드세요. 기존 저장소 이름을 바꾸면 이미 인쇄된 포스터 QR 코드와 공문 링크가 깨집니다.

## 3. Google Forms · 응답 Google Sheets · 공유 드라이브 인수인계
1. **공유 드라이브(Shared Drive) 우선 보관**: 학과·기관 Google Workspace 공유 드라이브 안에 행사 폴더를 만들어 신청 폼, 응답 시트, `internal/conference.json` 원본을 함께 보관합니다.
2. **Google Forms + 연결된 응답 시트 동시 권한 이전**: 개인 드라이브에서 만들었다면 **신청 폼(Google Forms)과 연결된 응답 스프레드시트(Google Sheets) 두 파일 모두** 후임 담당자에게 편집자/소유자로 이전합니다.
3. **외부 참석자 비로그인 열람 확인**: 배포 직후 반드시 **브라우저 시크릿(사생활 보호) 창**에서 신청 링크와 QR 코드를 열어 `'조직 내부 사용자만 열람 가능'` 제한이 꺼져 있는지 확인하세요.

## 4. 수정 방법 및 권리·개인정보 정리
1. 일정·연사를 수정할 때는 제작 도구에서 내부 인수인계 ZIP(또는 `internal/conference.json`)을 불러와 수정하고 내려받기 전 파일 목록을 확인한 뒤 **`홈페이지 게시용 ZIP 받기`** 결과만 행사용 공개 저장소에 덮어씁니다(빠진 옛 파일은 저장소에서 삭제).
2. 포스터나 신청 주소(`site_url`, `registration.form_url`)를 바꾼 경우에는 QR 스캔 확인 상태가 만료되므로 인쇄 전 실제 휴대폰 카메라로 QR 코드를 다시 찍어 확인합니다.
3. 행사 종료 후에는 개인정보 수집·이용 안내문에 적힌 보유 기간에 맞춰 응답 시트의 개인정보를 파기하고, 참가자 명단 비공개 전환 여부를 점검합니다.
"""


def scrub_secrets_for_handover(data):
    """내부 인수인계 원본에서도 실수로 들어간 API 키·세션·토큰 형태 필드 및 문자열을 재귀적으로 제거한다."""
    bad_keys = {
        "api_key", "apikey", "factchat_key", "factchat_api_key", "openai_key", "openai_api_key",
        "gemini_api_key", "secret", "token", "session_token", "auth_token", "bearer_token",
    }

    def _walk(obj):
        if isinstance(obj, dict):
            out = {}
            for k, v in obj.items():
                if str(k).lower() in bad_keys:
                    continue
                out[k] = _walk(v)
            return out
        if isinstance(obj, list):
            return [_walk(x) for x in obj]
        if isinstance(obj, str) and SECRET_KEY_LEAK_RE.search(obj):
            return SECRET_KEY_LEAK_RE.sub("[REDACTED_SECRET]", obj)
        return obj

    return _walk(json.loads(json.dumps(data, ensure_ascii=False)))


def make_handover_zip(data, assets_dir=None):
    """[내부 인수인계용 파일] ZIP 바이트를 생성한다 (공개 업로드 금지 마커 포함)."""
    clean = scrub_secrets_for_handover(data)
    rights = collect_asset_rights(clean)
    handover_md = render_handover_markdown(clean)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("DO_NOT_PUBLISH_TO_GITHUB.txt", "이 압축 파일은 학과/기관 내부 인수인계 전용입니다. 평문 연락처와 내부 메모가 들어 있으므로 공개 GitHub 저장소에 올리지 마세요.\n")
        zf.writestr("HANDOVER.md", handover_md)
        zf.writestr("ASSET_RIGHTS.json", json.dumps(rights, ensure_ascii=False, indent=2) + "\n")
        zf.writestr("internal/conference.json", json.dumps(clean, ensure_ascii=False, indent=2) + "\n")
        if assets_dir:
            adir = Path(assets_dir)
            if adir.is_dir():
                for f in sorted(adir.rglob("*")):
                    if f.is_file():
                        rel = "internal/assets/" + f.relative_to(adir).as_posix()
                        zf.writestr(rel, f.read_bytes())
    return buf.getvalue()


def compute_removed_github_files(previous_paths, current_paths_or_zip):
    """이전 배포본(또는 교체 전 자산 목록)에는 있었으나 새 공개 배포본에서 제거된 파일 목록을 반환한다.
    GitHub 웹 화면에서 새 ZIP 파일을 드래그 업로드할 때 저장소에 남는 옛 사진·자산을 삭제하도록 안내할 때 쓴다.
    """
    prev_set = {
        str(p).strip().lstrip("./")
        for p in (previous_paths or [])
        if str(p).strip() and not str(p).strip().endswith("/")
    }
    if isinstance(current_paths_or_zip, (bytes, bytearray)):
        with zipfile.ZipFile(io.BytesIO(current_paths_or_zip)) as zf:
            cur_set = {inf.filename for inf in zf.infolist() if not inf.is_dir()}
    else:
        cur_set = {
            str(p).strip().lstrip("./")
            for p in (current_paths_or_zip or [])
            if str(p).strip() and not str(p).strip().endswith("/")
        }
    removed = sorted(p for p in (prev_set - cur_set) if p.startswith("assets/"))
    return removed


# --- BUNDLE_D_PREFLIGHT_EXTENSIONS ---
def compute_public_build_version(public_data, asset_hashes=None):
    """공개 산출물 내용과 공개 자산 해시만으로 결정론적·비자기참조 버전 식별값(v1-10hex)을 계산한다 (§7.3).
    개인정보 및 내부 편집 식별자(_project_id 등)를 포함하지 않으며 같은 원고와 자산이면 항상 같은 값이 나온다."""
    clean = scrub_private_fields(public_data or {}) if isinstance(public_data, dict) else copy.deepcopy(public_data or {})
    if isinstance(clean, dict):
        for volatile_key in ("_build_version", "build_version", "_todo", "photo_rights", "_asset_rights"):
            clean.pop(volatile_key, None)
        if clean.get("web_style") in (None, "", "default"):
            clean.pop("web_style", None)
    canonical_json = json.dumps(clean, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    h = hashlib.sha256()
    h.update(b"conf-site-public-v1\n")
    h.update(canonical_json.encode("utf-8"))
    for rel_path, sha_val in sorted((asset_hashes or {}).items()):
        h.update(f"\nasset:{rel_path}:{sha_val}".encode("utf-8"))
    return "v1-" + h.hexdigest()[:10]


if "compute_removed_github_files" not in globals():
    def compute_removed_github_files(previous_paths, current_paths):
        """직전 게시 파일 목록과 새 게시 파일 목록을 비교해 CNAME·비소유 파일을 보호하고 assets 삭제 후보만 분리한다."""
        protected = {"CNAME", ".nojekyll", "README.md", "LICENSE", ".gitignore"}
        cur_set = {str(x if isinstance(x, str) else x.get("path", "")) for x in (current_paths or [])}
        removed = []
        for item in (previous_paths or []):
            p = str(item if isinstance(item, str) else item.get("path", "")).strip()
            if not p or p in cur_set:
                continue
            base = p.rsplit("/", 1)[-1]
            if p in protected or base in protected or not p.startswith("assets/"):
                continue
            removed.append(p)
        return sorted(set(removed))
else:
    _orig_compute_removed = compute_removed_github_files
    def compute_removed_github_files(previous_paths, current_paths):
        protected = {"CNAME", ".nojekyll", "README.md", "LICENSE", ".gitignore"}
        if isinstance(previous_paths, (bytes, bytearray)):
            with zipfile.ZipFile(io.BytesIO(previous_paths)) as zf:
                prev_strs = [inf.filename for inf in zf.infolist() if not inf.is_dir()]
        else:
            prev_strs = [str(x if isinstance(x, str) else x.get("path", "")) for x in (previous_paths or [])]
        if isinstance(current_paths, (bytes, bytearray)):
            cur_arg = current_paths
        else:
            cur_arg = [str(x if isinstance(x, str) else x.get("path", "")) for x in (current_paths or [])]
        cand = _orig_compute_removed(prev_strs, cur_arg)
        return [p for p in cand if p not in protected and p.rsplit("/", 1)[-1] not in protected and p.startswith("assets/")]


_orig_audit_public_zip_d = audit_public_zip
def audit_public_zip(zip_bytes):
    res = _orig_audit_public_zip_d(zip_bytes)
    files = list(res.get("files") or [])
    build_ver = ""
    try:
        with zipfile.ZipFile(io.BytesIO(zip_bytes), "r") as zf:
            if "index.html" in zf.namelist():
                idx_txt = zf.read("index.html").decode("utf-8", errors="replace")
                m_ver = re.search(r'<meta\s+name=["\']conf-site-version["\']\s+content=["\']([^"\']+)["\']', idx_txt)
                if m_ver:
                    build_ver = m_ver.group(1).strip()
            for entry in files:
                if "sha256" not in entry and entry.get("path") in zf.namelist():
                    entry["sha256"] = hashlib.sha256(zf.read(entry["path"])).hexdigest()[:16]
    except Exception:
        pass
    oversize_25mib = [f for f in files if int(f.get("bytes") or 0) > 25 * 1024 * 1024]
    warns = list(res.get("warnings") or [])
    if oversize_25mib:
        warns.append(
            f"GitHub 웹 업로드 파일당 한도(25 MiB) 초과 파일 {len(oversize_25mib)}개: "
            + ", ".join(x["path"] for x in oversize_25mib)
        )
    if len(files) > 100:
        warns.append(
            f"전체 파일 수({len(files)}개)가 GitHub 웹 한 번에 올리기 한도(100개)를 넘어 묶음 분할 업로드가 필요합니다."
        )
    res["build_version"] = build_ver
    res["oversize_files"] = oversize_25mib
    res["exceeds_100_files"] = len(files) > 100
    res["warnings"] = warns
    return res
