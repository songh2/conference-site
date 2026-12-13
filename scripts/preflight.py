#!/usr/bin/env python3
"""인쇄 프리플라이트(유효 PPI·슬롯 초과·4모듈 QR·도련/재단선) 및 배포용 ZIP / 내부 인수인계 패키지 점검·생성."""
import hashlib
import io
import json
import re
import struct
import zipfile
from pathlib import Path

HTTPS_PREFIX = "https" + "://"
HTTP_PREFIX = "http" + "://"
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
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
            f'viewBox="0 0 {vb_w} {vb_h}"><rect width="{vb_w}" height="{vb_h}" fill="#ffffff"/>',
            1,
        )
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


def audit_public_zip(zip_bytes):
    """공개 홈페이지 게시용 ZIP 을 배포 전 점검한다 (25MiB/100개 한도·중첩·대소문자·평문 이메일·비공개 메모·EXIF)."""
    errors, warnings, files = [], [], []
    max_one = 25 * 1024 * 1024
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        infos = [inf for inf in zf.infolist() if not inf.is_dir()]
        names = [inf.filename for inf in infos]
        name_set = set(names)
        lower_map = {nm.lower(): nm for nm in names}

        if "index.html" not in name_set:
            errors.append("ZIP 최상위에 index.html 이 없습니다(폴더가 한 겹 더 감싸졌는지 확인하세요).")
        if len(infos) > 100:
            warnings.append(f"파일 수가 {len(infos)}개로 GitHub 웹 화면 드래그 업로드 한도(100개)를 넘습니다. Git CLI 로 올리거나 불필요한 파일을 줄이세요.")

        for inf in infos:
            nm = inf.filename
            sz = inf.file_size
            files.append({"path": nm, "bytes": sz})
            if nm.lower().endswith(".zip"):
                errors.append(f"ZIP 안에 또 다른 압축 파일({nm})이 들어 있습니다.")
            if nm.startswith("internal/") or nm in ("HANDOVER.md", "ASSET_RIGHTS.json"):
                errors.append(f"공개용 ZIP 에 내부 인수인계 전용 파일({nm})이 포함되어 있습니다.")
            if sz > max_one:
                errors.append(f"{nm} 크기가 {sz / (1024 * 1024):.1f} MiB 로 GitHub 웹 업로드 한도(25 MiB)를 초과합니다.")
            raw = zf.read(nm)
            if nm.lower().endswith((".jpg", ".jpeg")) and b"Exif\x00\x00" in raw[:4096]:
                warnings.append(f"{nm}: JPEG EXIF 메타데이터가 남아 있습니다.")
            if nm.endswith((".html", ".json", ".ics")):
                txt = raw.decode("utf-8", errors="replace")
                if '"_todo"' in txt or '"_internal"' in txt:
                    errors.append(f"{nm}: 비공개 내부 메모(_todo)가 남아 있습니다.")
                if nm.endswith((".html", ".json")):
                    scrub = re.sub(r"data:[^\"')]+", "", txt)
                    leaked = [m for m in EMAIL_RE.findall(scrub) if not m.endswith("example.org") or nm.endswith((".html", ".json"))]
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
  - [ ] `배포 중` (GitHub Pages 빌드 진행 중, 보통 1~3분 소요)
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
1. 일정·연사를 수정할 때는 학회 홈페이지·포스터 스튜디오에서 `internal/conference.json` 을 불러와 수정한 뒤 **`[홈페이지 게시용 ZIP]`** 만 다시 받아 GitHub 저장소에 덮어씁니다.
2. 포스터나 신청 주소(`site_url`, `registration.form_url`)를 바꾼 경우에는 QR 스캔 확인 상태가 만료되므로 인쇄 전 실제 휴대폰 카메라로 QR 코드를 다시 찍어 확인합니다.
3. 행사 종료 후에는 개인정보 수집·이용 안내문에 적힌 보유 기간에 맞춰 응답 시트의 개인정보를 파기하고, 참가자 명단 비공개 전환 여부를 점검합니다.
"""


def scrub_secrets_for_handover(data):
    """내부 인수인계 원본에서도 실수로 들어간 API 키/토큰 형태 필드는 제거한다."""
    clean = json.loads(json.dumps(data, ensure_ascii=False))
    for bad_key in ("api_key", "apiKey", "factchat_key", "openai_key", "secret", "token"):
        clean.pop(bad_key, None)
    return clean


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
