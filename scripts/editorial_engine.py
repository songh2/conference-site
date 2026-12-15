#!/usr/bin/env python3
"""conference-site 3.0 편집 디자인 생성 엔진 (scripts/editorial_engine.py).

단일 색상표 교체나 슬러그별 조건문 없이, 제목 면·대표 소재·공간 배분·본문 진입 구조가
독립적으로 달라지는 4종의 웹·포스터 편집 아키텍처와 1200×630 공유 이미지를 생성한다.

구성(composition):
  1. band-architecture  : 밝은 광폭 제목 면(한 줄 제목 + 우측 끝 기준선 연도 + 1줄 일시·호실)
                          → 양끝 풀블리드 사진 띠(모바일 별도 크롭) → 같은 12열 기준선의 시간표
  2. threshold-nocturne : 첫 화면 전체가 한 장의 야경/암부 사진(불투명 남색 막 금지, 상단 암부 명조 제목,
                          하단 사전/본행사·장소·비대칭 주요 행동 문턱 바) → 밝은 종이색 첫날 시간표 직결
  3. monograph-ledger   : 사진 미보유·권리 보류 공개 배포·장문 제목·연속 강연용 순수 활자 편집 표지
                          (비대칭 일자/회차 원장 + 수직·수평 기준선만으로 완결)
  4. split-panorama     : 비대칭 분할 표지 및 하단 피사체 보존 파노라마(다인 심포지엄·해안/관측 학술대회 등)

본문(body_mode):
  - timetable       : 다일 시간표 (고정 시각 열 + 가변 제목 열, 모바일 1줄 시각·발표자 + 2줄 제목, 양방향 연사 색인)
  - symposium-2col  : 다인 초청 연사(10~20인) 2열 명단 전면 배치 + 세션 연결
  - series-axis     : 소수 균등 회차(3~6강) 콜로퀴움 고정 기준선 원장(2×2 / 수직 축)
  - congress-roles  : 대규모 학술대회 절차 안내 바 + 트랙/강의실 필터 시간표

외부 폰트 CDN·외부 스크립트 호출 0건. 자바스크립트·이미지 실패 시에도 전 일정·연사·장소가 읽힌다.
"""
import copy
import datetime as _dt
import hashlib
import html
import json
import math
import re
from pathlib import Path

import photo_pipeline as PP
import topic_illustration as TI
import preflight as PF
import artwork_lifecycle as AL

EDITORIAL_STYLE_ID = "editorial"
COMPOSITIONS = (
    "auto",
    "band-architecture",
    "threshold-nocturne",
    "monograph-ledger",
    "split-panorama",
    "schedule-strip",
    "illustrated-plate",
    "woodblock-plate",
    "horizon-plate",
    "math-broadsheet",
)
MASTHEAD_STYLES = (
    "auto",
    "overlay-book",
    "technical-index",
    "broadsheet-double",
    "classic-bar",
)
BODY_MODES = (
    "auto",
    "timetable",
    "symposium-2col",
    "series-axis",
    "congress-roles",
    "narrative-parts",
    "title-axis-schedule",
    "multiday-monograph",
    "single-lecture",
    "intensive-day",
    "workshop-compact",
)
EVENT_ARCHETYPES = (
    "auto",
    "solo-single",
    "solo-intensive",
    "solo-series",
    "multi-single-day",
    "multi-multi-day",
    "small-workshop",
    "international-conf",
)
TITLE_FONTS = ("auto", "sans", "serif")
PAPER_TONES = ("warm-paper", "cool-ash", "chalk", "hanji-ivory", "technical-sheet")
COLOPHON_MARKS = ("none", "farey-ruler", "ford-colophon")

FONT_STACK_SANS = (
    '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", '
    '"Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", system-ui, -apple-system, sans-serif'
)
FONT_STACK_SERIF = (
    '"Source Han Serif K", "Source Han Serif KR", "Noto Serif CJK KR", "Noto Serif KR", '
    '"Nanum Myeongjo", "PT Serif", Georgia, "AppleMyungjo", "Batang", "Times New Roman", serif'
)
FONT_STACK_MONO = (
    'ui-monospace, "SFMono-Regular", "JetBrains Mono", Menlo, Consolas, monospace'
)

PAPER_PALETTES = {
    "warm-paper": {
        "bg": "#F6F4EF",
        "surface": "#FCFBF8",
        "band_bg": "#EFECE4",
        "ink": "#141619",
        "muted": "#4E525B",
        "subtle": "#6B707B",
        "rule": "#D8D4CA",
        "rule_strong": "#181A1E",
        "default_accent": "#9E5610",  # #F6F4EF 대비 5.18:1, 따뜻한 창빛 계열
    },
    "cool-ash": {
        "bg": "#F3F5F7",
        "surface": "#FFFFFF",
        "band_bg": "#E7ECF0",
        "ink": "#12161C",
        "muted": "#4A525D",
        "subtle": "#66707D",
        "rule": "#D3DAE1",
        "rule_strong": "#141920",
        "default_accent": "#1B4D89",  # #F3F5F7 대비 7.42:1
    },
    "chalk": {
        "bg": "#FBFBF9",
        "surface": "#FFFFFF",
        "band_bg": "#F1F0EC",
        "ink": "#141C2B",
        "muted": "#465062",
        "subtle": "#646E80",
        "rule": "#D8D7D0",
        "rule_strong": "#141C2B",
        "default_accent": "#8C331A",
    },
    "hanji-ivory": {
        "bg": "#FAF7F0",
        "surface": "#F2EFE6",
        "band_bg": "#EFECE2",
        "ink": "#16181F",
        "muted": "#464A57",
        "subtle": "#656977",
        "rule": "#D8D2C5",
        "rule_strong": "#091539",
        "default_accent": "#8E341A",
    },
    "technical-sheet": {
        "bg": "#F7F9FC",
        "surface": "#FFFFFF",
        "band_bg": "#ECF1F7",
        "ink": "#13294C",
        "muted": "#455875",
        "subtle": "#627591",
        "rule": "#CFD8E6",
        "rule_strong": "#13294C",
        "default_accent": "#B83914",
    },
}


def esc(val):
    return html.escape(str(val or ""), quote=True)


def tx(obj, lang="ko"):
    if obj is None:
        return ""
    if isinstance(obj, str):
        return obj.strip()
    if isinstance(obj, dict):
        other = "en" if lang == "ko" else "ko"
        v = str(obj.get(lang) or "").strip()
        if v:
            return v
        return str(obj.get(other) or "").strip()
    return ""


def tx_with_missing_flag(obj, lang="ko"):
    """5절: 언어 전환 시 번역 누락 여부를 함께 반환해 원문과 구분 표시한다(기계 자동번역 금지)."""
    if obj is None:
        return ("", False)
    if isinstance(obj, str):
        return (obj.strip(), False)
    if isinstance(obj, dict):
        primary = str(obj.get(lang) or "").strip()
        if primary:
            return (primary, False)
        other = "en" if lang == "ko" else "ko"
        fallback = str(obj.get(other) or "").strip()
        if fallback:
            return (fallback, True)
    return ("", False)


def bi_attrs(obj):
    """클라이언트 언어 전환용 data-ko / data-en / data-missing-en / data-missing-ko 속성을 생성한다."""
    if isinstance(obj, dict):
        ko_raw = str(obj.get("ko") or "").strip()
        en_raw = str(obj.get("en") or "").strip()
        ko_val = ko_raw or en_raw
        en_val = en_raw or ko_raw
        miss_en = "1" if (not en_raw and ko_raw) else "0"
        miss_ko = "1" if (not ko_raw and en_raw) else "0"
    else:
        s = str(obj or "").strip()
        ko_val, en_val, miss_en, miss_ko = s, s, "0", "0"
    return (
        f'data-ko="{esc(ko_val)}" data-en="{esc(en_val)}" '
        f'data-miss-en="{miss_en}" data-miss-ko="{miss_ko}"'
    )


def render_bi(obj, lang="ko", tag="span", cls="", show_untranslated_badge=False):
    val, is_missing = tx_with_missing_flag(obj, lang)
    c_attr = f' class="{esc(cls)}"' if cls else ""
    badge = ""
    if show_untranslated_badge and is_missing and val:
        b_txt = "KO 원문" if lang == "en" else "EN 원문"
        badge = f' <small class="ed-untranslated" aria-label="번역 미등록 원문">{b_txt}</small>'
    return f"<{tag}{c_attr} {bi_attrs(obj)}>{esc(val)}{badge}</{tag}>"


def split_title_and_year(title_text):
    """'정기 정수론 학회 2027' -> ('정기 정수론 학회', '2027').
    단일 <h1> 안에서 본제목과 연도를 분리 조판하되 접근성 제목은 하나로 유지한다."""
    t = str(title_text or "").strip()
    m = re.match(r"^(.*?)\s+(20\d{2})$", t)
    if m and len(m.group(1).strip()) >= 2:
        return m.group(1).strip(), m.group(2)
    m2 = re.match(r"^(20\d{2})\s+(.*)$", t)
    if m2 and len(m2.group(2).strip()) >= 2:
        return m2.group(2).strip(), m2.group(1)
    return t, ""


def prevent_orphan_korean_chunks(text):
    """'정기 정수론 학회' 등에서 줄 끝 '학 / 회' 한 글자 분리를 막기 위해 의미 어절 단위로 묶는다."""
    raw = str(text or "").strip()
    if not raw:
        return ""
    lines = [ln.strip() for ln in raw.split("\n") if ln.strip()]
    rendered_lines = []
    for ln in lines:
        words = ln.split()
        if len(words) <= 1:
            rendered_lines.append(f'<span class="ed-kw">{esc(ln)}</span>')
            continue
        # 2글자 이하 마지막 명사('학회', '대회', '강연', '회의')는 앞 단어와이거나 자체 nowrap 블록으로 보호
        chunks = [f'<span class="ed-kw">{esc(w)}</span>' for w in words]
        rendered_lines.append(" ".join(chunks))
    return "<br>".join(rendered_lines)


def _hex_to_rgb(h):
    s = str(h or "").strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) != 6 or not re.match(r"^[0-9a-fA-F]{6}$", s):
        return (158, 86, 16)
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def _rgb_to_hex(rgb):
    return "#{:02X}{:02X}{:02X}".format(
        max(0, min(255, int(round(rgb[0])))),
        max(0, min(255, int(round(rgb[1])))),
        max(0, min(255, int(round(rgb[2])))),
    )


def _rel_lum(hex_color):
    r, g, b = _hex_to_rgb(hex_color)
    out = []
    for c in (r, g, b):
        v = c / 255.0
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2]


def contrast_ratio(hex_a, hex_b):
    la, lb = _rel_lum(hex_a), _rel_lum(hex_b)
    hi, lo = (la, lb) if la >= lb else (lb, la)
    return (hi + 0.05) / (lo + 0.05)


def ensure_accessible_accent(accent_hex, bg_hex, min_ratio=4.6):
    """작은 글자 명도 대비 4.5:1 이상을 보장하도록 강조색 명도를 미세 조정한다 (8절 3항)."""
    cand = accent_hex if re.match(r"^#[0-9a-fA-F]{6}$", str(accent_hex or "")) else "#9E5610"
    if contrast_ratio(cand, bg_hex) >= min_ratio:
        return cand
    r, g, b = _hex_to_rgb(cand)
    bg_dark = _rel_lum(bg_hex) < 0.25
    target = (248, 245, 238) if bg_dark else (16, 18, 22)
    for step in range(1, 33):
        t = step / 32.0
        mixed = _rgb_to_hex((r * (1 - t) + target[0] * t, g * (1 - t) + target[1] * t, b * (1 - t) + target[2] * t))
        if contrast_ratio(mixed, bg_hex) >= min_ratio:
            return mixed
    return "#F5F2EA" if bg_dark else "#181A1E"


# --- 3절 세 번째 해법: 기약분수(Farey) 눈금 및 포드 원 접점 검산 유틸리티 ---

def generate_farey_sequence(max_q=3):
    """분모 <= max_q 인 [0, 1] 기약분수 p/q 를 크기순으로 생성한다 (예: max_q=3 -> 0/1, 1/3, 1/2, 2/3, 1/1)."""
    fracs = []
    for q in range(1, int(max_q) + 1):
        for p in range(0, q + 1):
            if math.gcd(p, q) == 1:
                fracs.append((p, q))
    fracs.sort(key=lambda item: item[0] / item[1])
    return fracs


def verify_ford_tangency(p, q, r, s):
    """두 기약분수 p/q, r/s 에 대응하는 포드 원 C(p/q, 1/(2q^2)), C(r/s, 1/(2s^2)) 의 외접 조건 |ps - qr| = 1 과
    유클리드 중심 거리 == 반지름 합을 동시에 검산한다 (3절)."""
    if q <= 0 or s <= 0 or math.gcd(abs(p), q) != 1 or math.gcd(abs(r), s) != 1:
        return {"adjacent_det": False, "tangent_metric_ok": False, "det": None}
    det = abs(p * s - q * r)
    x1, y1, rad1 = p / q, 1.0 / (2.0 * q * q), 1.0 / (2.0 * q * q)
    x2, y2, rad2 = r / s, 1.0 / (2.0 * s * s), 1.0 / (2.0 * s * s)
    dist_sq = (x1 - x2) ** 2 + (y1 - y2) ** 2
    rad_sum_sq = (rad1 + rad2) ** 2
    metric_ok = abs(dist_sq - rad_sum_sq) < 1e-11
    return {
        "adjacent_det": det == 1,
        "tangent_metric_ok": (det == 1 and metric_ok),
        "det": det,
        "c1": (round(x1, 6), round(y1, 6), round(rad1, 6)),
        "c2": (round(x2, 6), round(y2, 6), round(rad2, 6)),
    }


def render_colophon_mark_svg(mark_mode, ink_color="#4E525B"):
    """표지·판권(colophon) 하단에만 선택적으로 놓이는 절제된 편집 표식. 실제 강연 시각 근처에는 절대 배치하지 않는다."""
    if mark_mode == "farey-ruler":
        seq = generate_farey_sequence(3)  # (0,1), (1,3), (1,2), (2,3), (1,1)
        ticks = []
        for p, q in seq:
            x = 12 + (p / q) * 196.0
            h = 7 if q == 1 else (5.5 if q == 2 else 4.2)
            lbl = "0" if p == 0 else ("1" if p == q else f"{p}/{q}")
            ticks.append(
                f'<line x1="{x:.2f}" y1="10" x2="{x:.2f}" y2="{10 - h:.2f}" stroke="{ink_color}" stroke-width="0.9"/>'
                f'<text x="{x:.2f}" y="20" text-anchor="middle" font-size="7.5" fill="{ink_color}" font-family="{esc(FONT_STACK_MONO)}">{lbl}</text>'
            )
        return (
            f'<svg class="ed-colophon-mark" viewBox="0 0 220 24" width="176" height="20" aria-hidden="true">'
            f'<line x1="12" y1="10" x2="208" y2="10" stroke="{ink_color}" stroke-width="0.75" stroke-opacity="0.55"/>'
            f'{"".join(ticks)}</svg>'
        )
    if mark_mode == "ford-colophon":
        seq = generate_farey_sequence(4)
        # 인접 쌍 접점 검산(|ps - qr| = 1) 통과 확인
        for idx in range(len(seq) - 1):
            chk = verify_ford_tangency(seq[idx][0], seq[idx][1], seq[idx + 1][0], seq[idx + 1][1])
            if not chk["tangent_metric_ok"]:
                return ""
        scale = 160.0
        base_y = 44.0
        circles = []
        for p, q in seq:
            cx = 20.0 + (p / q) * scale
            r_px = (1.0 / (2.0 * q * q)) * scale
            cy = base_y - r_px
            # 반경이 상단 밖으로 나가는 q=1 원(r=80)은 판권 높이 안에 호(clipPath)로 절제
            circles.append(
                f'<circle cx="{cx:.3f}" cy="{cy:.3f}" r="{r_px:.3f}" fill="none" stroke="{ink_color}" stroke-width="0.85" stroke-opacity="0.72"/>'
            )
        return (
            f'<svg class="ed-colophon-mark" viewBox="0 0 200 48" width="160" height="38" aria-hidden="true">'
            f'<defs><clipPath id="ed-ford-clip"><rect x="0" y="2" width="200" height="43"/></clipPath></defs>'
            f'<g clip-path="url(#ed-ford-clip)">{"".join(circles)}</g>'
            f'<line x1="20" y1="{base_y}" x2="180" y2="{base_y}" stroke="{ink_color}" stroke-width="0.85"/>'
            f'</svg>'
        )
    return ""


# --- 편집 브리프 및 독립 레이아웃 결정 ---

def _detect_registration_state(data, ref_date_iso=None):
    """5절 표 2행: 접수 전·진행·마감·현장 접수·미정 중 근거 있는 상태만 산출한다(빈 링크나 종료 후 활성 버튼 차단)."""
    reg = (data or {}).get("registration") or {}
    dates = (data or {}).get("dates") or {}
    raw_status = str(reg.get("status") or "auto").strip()
    form_url = str(reg.get("form_url") or "").strip()
    endpoint = str(reg.get("endpoint") or "").strip()
    has_channel = bool(form_url or endpoint)
    end_iso = str(dates.get("end") or dates.get("start") or "").strip()
    deadline_iso = str(reg.get("deadline") or "").strip()

    today_s = ref_date_iso or _dt.date.today().isoformat()
    if end_iso and re.match(r"^\d{4}-\d{2}-\d{2}$", end_iso) and today_s > end_iso:
        return {"code": "ended", "can_submit": False, "has_channel": has_channel, "channel": "none"}

    if raw_status == "not_required":
        return {"code": "not_required", "can_submit": False, "has_channel": False, "channel": "none"}
    if raw_status == "closed":
        return {"code": "closed", "can_submit": False, "has_channel": has_channel, "channel": "none"}
    if raw_status == "soon":
        return {"code": "soon", "can_submit": False, "has_channel": has_channel, "channel": "none"}
    if deadline_iso and re.match(r"^\d{4}-\d{2}-\d{2}$", deadline_iso) and today_s > deadline_iso and raw_status == "auto":
        return {"code": "closed", "can_submit": False, "has_channel": has_channel, "channel": "none"}

    if has_channel:
        ch = "embedded" if endpoint else "external"
        return {"code": "open", "can_submit": True, "has_channel": True, "channel": ch}
    return {"code": "tba", "can_submit": False, "has_channel": False, "channel": "none"}


def resolve_editorial_plan(data):
    """행사 원고와 사진 메타데이터로부터 제목·대표 소재·공간 배분·본문 진입 방식을 도출한다.
    특정 학회 슬러그(ntc2027 등)나 특정 사진 번호에 종속된 하드코딩 분기를 일절 두지 않는다."""
    d = data or {}
    ed = d.get("editorial_design") if isinstance(d.get("editorial_design"), dict) else {}
    locked_rec = d.get("_design_record") if isinstance(d.get("_design_record"), dict) else {}

    hero = d.get("hero") if isinstance(d.get("hero"), dict) else {}
    raw_hero_img = str(hero.get("image") or "").strip()
    active_fallback = str(ed.get("active_fallback") or "").strip()

    # v4.3: 원화 생애주기 상태(approved_original / create_new / import_custom / typographic) 및 세션 픽토그램 분리 해석
    art_state = AL.resolve_artwork_state(d, site_dir=d.get("_site_dir"))
    ti_ws = TI.ensure_illustration_workspace(d, site_dir=d.get("_site_dir"), write_files=False)
    vmode_info = ti_ws["visual_mode"]
    ti_ana = ti_ws["analysis"]
    explicit_photo_mode = str(ed.get("visual_mode") or "").strip() == "photo"
    is_raster_hero = bool(raw_hero_img and not raw_hero_img.startswith("assets/illustrations/") and not raw_hero_img.endswith(".svg"))
    if active_fallback == "monograph-ledger":
        hero_img = ""
    elif explicit_photo_mode and is_raster_hero:
        hero_img = raw_hero_img
    elif art_state["effective_kind"] in ("raster_editorial", "verified_math_plate") or vmode_info["ignores_photo_folder"] or not is_raster_hero:
        hero_img = ""
    else:
        hero_img = raw_hero_img

    # 사진 권리 대장에서 자산 가이드 조회(있을 경우 피사체 보존 영역·암부 특성만 일반 속성으로 참조)
    rights_map = {}
    for kn in ("photo_rights", "_asset_rights"):
        if isinstance(d.get(kn), dict):
            rights_map.update(d[kn])
    hero_rights = rights_map.get(hero_img) if isinstance(rights_map.get(hero_img), dict) else {}
    asset_id = str(ed.get("asset_id") or hero_rights.get("asset_id") or "").strip()
    guide = PP.CATALOG_EDITORIAL_GUIDE.get(asset_id) or {}

    speakers = [s for s in (d.get("speakers") or []) if isinstance(s, dict) and tx(s.get("name"), "ko")]
    program = [p for p in (d.get("program") or []) if isinstance(p, dict)]
    all_items = [it for day in program for it in (day.get("items") or []) if isinstance(it, dict)]
    talk_items = [it for it in all_items if (it.get("kind") or "talk") == "talk"]
    has_parallel_tracks = any(tx(it.get("track"), "ko") for it in all_items) or len({tx(it.get("room"), "ko") for it in all_items if tx(it.get("room"), "ko")}) >= 2

    title_ko = tx(d.get("title"), "ko")
    title_en = tx(d.get("title"), "en")
    main_ko, year_tok = split_title_and_year(title_ko)
    is_long_title = len(main_ko) >= 18 or len(title_en) >= 58

    # 1) 표지 공간 구성(composition) 결정 — 학회명·파일명 분기 없이 원화 지면 명도·검증 도판 성격·편집 지정값으로 도출
    req_comp = str(ed.get("composition") or locked_rec.get("editorial_composition") or "auto").strip()
    art_manifest = art_state["manifest"]
    art_kind = art_state["effective_kind"]
    ground_hex = str(art_manifest.get("ground_hex") or ed.get("cover_ground") or "").strip()
    is_dark_ground_art = bool(ground_hex and _rel_lum(ground_hex) < 0.08)

    PHOTO_COMPATIBLE_COMPOSITIONS = ("band-architecture", "threshold-nocturne", "split-panorama", "schedule-strip")
    if active_fallback == "monograph-ledger":
        composition = "monograph-ledger"
    elif explicit_photo_mode and hero_img:
        if req_comp in PHOTO_COMPATIBLE_COMPOSITIONS:
            composition = req_comp
        else:
            dark_sky = bool(ed.get("dark_upper_sky") or guide.get("dark_upper_sky"))
            pres_box = (ed.get("preserve_box") or (guide.get("preserve_region") or {}).get("box"))
            bottom_subject = bool(isinstance(pres_box, (list, tuple)) and len(pres_box) == 4 and float(pres_box[1]) >= 0.65)
            if dark_sky and bottom_subject:
                composition = "split-panorama"
            elif dark_sky:
                composition = "threshold-nocturne"
            elif len(speakers) >= 12 or has_parallel_tracks:
                composition = "split-panorama"
            else:
                composition = "band-architecture"
    elif req_comp == "monograph-ledger" or vmode_info["effective_mode"] == "typographic" or art_state["artwork_mode"] == "typographic":
        composition = "monograph-ledger"
    elif art_state["fallback_active"] and art_kind == "typographic" and not ti_ws["svgs"].get("hero"):
        composition = "monograph-ledger"
    elif req_comp in ("woodblock-plate", "horizon-plate") and art_kind == "raster_editorial":
        composition = req_comp
    elif req_comp == "math-broadsheet" and (art_kind == "verified_math_plate" or ti_ws["svgs"].get("hero")):
        composition = "math-broadsheet"
    elif art_kind == "raster_editorial" and req_comp in ("", "auto", "illustrated-plate"):
        composition = "woodblock-plate" if is_dark_ground_art else "horizon-plate"
    elif art_kind == "verified_math_plate" and req_comp in ("", "auto"):
        composition = "math-broadsheet"
    elif req_comp == "illustrated-plate" or (vmode_info["effective_mode"] == "illustration" and req_comp in ("", "auto", "illustrated-plate")):
        composition = "illustrated-plate" if ti_ws["svgs"].get("hero") else "monograph-ledger"
    elif not hero_img:
        composition = "monograph-ledger"
    elif req_comp in COMPOSITIONS and req_comp != "auto":
        composition = req_comp
    else:
        dark_sky = bool(ed.get("dark_upper_sky") or guide.get("dark_upper_sky"))
        pres_box = (ed.get("preserve_box") or (guide.get("preserve_region") or {}).get("box"))
        bottom_subject = bool(isinstance(pres_box, (list, tuple)) and len(pres_box) == 4 and float(pres_box[1]) >= 0.65)
        if dark_sky and bottom_subject:
            composition = "split-panorama"
        elif dark_sky:
            composition = "threshold-nocturne"
        elif len(speakers) >= 12 or has_parallel_tracks:
            composition = "split-panorama"
        else:
            composition = "band-architecture"

    # 1-B) 상단 탐색(masthead_style) 결정
    req_mast = str(ed.get("masthead_style") or "auto").strip()
    if composition == "monograph-ledger":
        masthead_style = "broadsheet-double" if req_mast == "broadsheet-double" else "classic-bar"
    elif req_mast in MASTHEAD_STYLES and req_mast != "auto":
        masthead_style = req_mast
    elif composition == "woodblock-plate":
        masthead_style = "overlay-book"
    elif composition == "horizon-plate":
        masthead_style = "technical-index"
    elif composition == "math-broadsheet":
        masthead_style = "broadsheet-double"
    else:
        masthead_style = "classic-bar"

    # 2) 본문 구조(body_mode) 결정 — 7종 시작 유형 및 독립 속성(연사 수·날짜 수·회차·소규모·국제) 반영
    req_body = str(ed.get("body_mode") or locked_rec.get("editorial_body_mode") or "auto").strip()
    req_arch = str(ed.get("event_archetype") or "auto").strip()
    mods = ed.get("modifiers") if isinstance(ed.get("modifiers"), dict) else {}
    has_part_headers = any(str(it.get("kind") or "").lower() == "part" for it in all_items)
    has_session_headers = sum(1 for it in all_items if str(it.get("kind") or "").lower() == "session") >= 2
    has_workshop_prep = bool(d.get("workshop_prep") or ed.get("workshop_prep") or mods.get("small_group"))
    is_intl_flag = bool(mods.get("international") or req_arch == "international-conf")

    if req_body in BODY_MODES and req_body != "auto":
        body_mode = req_body
    elif req_arch == "solo-single" and len(talk_items) <= 1 and len(program) <= 1:
        body_mode = "single-lecture"
    elif req_arch == "solo-intensive" and len(program) <= 1:
        body_mode = "intensive-day"
    elif req_arch == "solo-series":
        body_mode = "series-axis"
    elif req_arch == "small-workshop":
        body_mode = "workshop-compact"
    elif req_arch == "international-conf":
        body_mode = "congress-roles"
    elif req_arch == "multi-multi-day" and len(program) >= 2:
        body_mode = "multiday-monograph"
    elif composition == "woodblock-plate" or has_part_headers:
        body_mode = "narrative-parts"
    elif composition == "horizon-plate" or (len(program) == 1 and has_session_headers):
        body_mode = "title-axis-schedule"
    elif composition == "math-broadsheet":
        body_mode = "multiday-monograph"
    else:
        if is_intl_flag or has_parallel_tracks or (len(program) >= 4 and len(talk_items) >= 12) or bool(d.get("submission_url")):
            body_mode = "congress-roles"
        elif has_workshop_prep and len(talk_items) <= 6:
            body_mode = "workshop-compact"
        elif len(speakers) == 1 and len(program) <= 1 and len(talk_items) == 1:
            body_mode = "single-lecture"
        elif len(speakers) == 1 and len(program) == 1 and len(talk_items) >= 2:
            body_mode = "intensive-day"
        elif 3 <= len(talk_items) <= 6 and (len(speakers) <= 6) and all(len(day.get("items") or []) <= 4 for day in program) and len(program) >= 2:
            body_mode = "series-axis"
        elif len(speakers) >= 12:
            body_mode = "symposium-2col"
        else:
            body_mode = "timetable"

    # 3) 제목 서체(명조 vs 고딕) 및 지면 톤 결정 — 공통 크림색 테마 강제 탈피
    req_font = str(ed.get("title_font") or "auto").strip()
    if req_font in ("sans", "serif"):
        title_font = req_font
    elif composition == "horizon-plate":
        title_font = "sans"
    else:
        title_font = "serif"

    raw_pt = str(ed.get("paper_tone") or "").strip()
    if raw_pt in PAPER_TONES:
        paper_tone = raw_pt
    elif composition == "woodblock-plate":
        paper_tone = "hanji-ivory"
    elif composition == "horizon-plate":
        paper_tone = "technical-sheet"
    elif composition == "math-broadsheet":
        paper_tone = "chalk"
    else:
        paper_tone = "warm-paper"
    pal = dict(PAPER_PALETTES[paper_tone])
    if composition == "illustrated-plate":
        tpal = ti_ana["palette"]
        pal["bg"] = tpal["paper"]
        pal["surface"] = tpal["surface"]
        pal["band_bg"] = tpal["surface"]
        pal["ink"] = tpal["ink"]
        pal["muted"] = tpal["muted"]
        pal["rule"] = tpal["rule"]
        pal["rule_strong"] = tpal["primary_plane"]
        pal["default_accent"] = tpal["accent"]

    raw_accent = str(ed.get("accent") or "").strip() or pal["default_accent"]
    accent = ensure_accessible_accent(raw_accent, pal["bg"], min_ratio=4.5 if composition == "illustrated-plate" else 4.6)

    # 4) 데스크톱·모바일 초점 및 크롭 박스 + 사진별 정렬·밝기·대비·채우기 설정
    desk_crop = ed.get("desktop_crop") or guide.get("desktop_crop") or [0.0, 0.14, 1.0, 0.90]
    mob_crop = ed.get("mobile_crop") or guide.get("mobile_crop") or [0.08, 0.16, 0.88, 0.92]
    pres_box = ed.get("preserve_box") or (guide.get("preserve_region") or {}).get("box")
    bottom_anchored_photo = bool(isinstance(pres_box, (list, tuple)) and len(pres_box) == 4 and float(pres_box[1]) >= 0.65)

    fx = round((float(desk_crop[0]) + float(desk_crop[2])) * 50.0, 1)
    fy = 96.0 if bottom_anchored_photo else round((float(desk_crop[1]) + float(desk_crop[3])) * 50.0, 1)
    if composition == "threshold-nocturne" and ed.get("focal_point") is None:
        fy = 60.0
    has_custom_focal = isinstance(ed.get("focal_point"), (list, tuple)) and len(ed["focal_point"]) == 2
    if has_custom_focal:
        fx = round(max(0.0, min(1.0, float(ed["focal_point"][0]))) * 100.0, 1)
        fy = round(max(0.0, min(1.0, float(ed["focal_point"][1]))) * 100.0, 1)

    mfx = round((float(mob_crop[0]) + float(mob_crop[2])) * 50.0, 1)
    mfy = 96.0 if (bottom_anchored_photo and not isinstance(ed.get("mobile_focal_point"), (list, tuple))) else round((float(mob_crop[1]) + float(mob_crop[3])) * 50.0, 1)
    if isinstance(ed.get("mobile_focal_point"), (list, tuple)) and len(ed["mobile_focal_point"]) == 2:
        mfx = round(max(0.0, min(1.0, float(ed["mobile_focal_point"][0]))) * 100.0, 1)
        mfy = round(max(0.0, min(1.0, float(ed["mobile_focal_point"][1]))) * 100.0, 1)
    elif has_custom_focal and not ed.get("mobile_crop"):
        mfx, mfy = fx, fy

    title_align = str(ed.get("title_align") or "left").strip().lower()
    if title_align not in ("left", "center", "right"):
        title_align = "left"

    photo_fit = str(ed.get("photo_fit") or "cover").strip().lower()
    if photo_fit not in ("cover", "contain", "original"):
        photo_fit = "cover"

    raw_aspect = str(ed.get("photo_aspect") or "").strip()
    if re.match(r"^\d+(\.\d+)?\s*/\s*\d+(\.\d+)?$", raw_aspect):
        photo_aspect = raw_aspect
    elif asset_id and asset_id in PP.KNOWN_BY_ID:
        _, _, kw, kh, _ = PP.KNOWN_BY_ID[asset_id]
        photo_aspect = f"{kw} / {kh}"
    else:
        photo_aspect = "16 / 10"

    try:
        photo_brightness = round(max(0.5, min(1.5, float(ed.get("photo_brightness", 1.0)))), 3)
    except (TypeError, ValueError):
        photo_brightness = 1.0
    try:
        photo_contrast = round(max(0.6, min(1.5, float(ed.get("photo_contrast", 1.0)))), 3)
    except (TypeError, ValueError):
        photo_contrast = 1.0
    try:
        contrast_scrim = round(max(0.0, min(0.85, float(ed.get("contrast_scrim", 0.0)))), 3)
    except (TypeError, ValueError):
        contrast_scrim = 0.0

    colophon_mark = str(ed.get("colophon_mark") or "none").strip()
    if colophon_mark not in COLOPHON_MARKS:
        colophon_mark = "none"

    tz_label = str(((d.get("registration") or {}).get("timezone_label")) or ed.get("timezone_label") or "KST (UTC+9)").strip()
    photo_height_px = int(ed.get("photo_height_px") or (408 if composition == "band-architecture" else 412))
    photo_height_px = max(320, min(620, photo_height_px))

    crop_warnings = []
    if asset_id and hero_img:
        for w in PP.check_crop_preservation(asset_id, desk_crop):
            crop_warnings.append(f"[PC 크롭] {w}")
        for w in PP.check_crop_preservation(asset_id, mob_crop):
            if f"[PC 크롭] {w}" not in crop_warnings:
                crop_warnings.append(f"[모바일 크롭] {w}")

    return {
        "version": 3,
        "composition": composition,
        "body_mode": body_mode,
        "title_font": title_font,
        "paper_tone": paper_tone,
        "palette": pal,
        "accent": accent,
        "is_long_title": is_long_title,
        "main_ko": main_ko,
        "year_tok": year_tok,
        "has_hero_image": bool(hero_img),
        "hero_image": hero_img,
        "asset_id": asset_id,
        "desktop_crop": desk_crop,
        "mobile_crop": mob_crop,
        "focal_css": f"{fx}% {fy}%",
        "mobile_focal_css": f"{mfx}% {mfy}%",
        "has_custom_focal": has_custom_focal,
        "title_align": title_align,
        "photo_fit": photo_fit,
        "photo_aspect": photo_aspect,
        "photo_brightness": photo_brightness,
        "photo_contrast": photo_contrast,
        "contrast_scrim": contrast_scrim,
        "bottom_anchored_photo": bottom_anchored_photo,
        "photo_height_px": photo_height_px,
        "colophon_mark": colophon_mark,
        "timezone_label": tz_label,
        "responsive_picture": ed.get("responsive_picture") if isinstance(ed.get("responsive_picture"), dict) else None,
        "poster_photo_mode": str(ed.get("poster_photo_mode") or "auto").strip(),
        "crop_warnings": crop_warnings,
        "visual_mode": vmode_info["effective_mode"],
        "visual_mode_requested": vmode_info["requested_mode"],
        "visual_mode_reason_ko": vmode_info["recommendation_reason_ko"],
        "illustration_grammar": ti_ana["grammar"],
        "illustration_palette": ti_ana["palette"],
        "illustration_hero_svg": ti_ws["svgs"].get("hero") or "",
        "illustration_bridge_svg": ti_ws["svgs"].get("bridge") or "",
        "illustration_caption": ti_ana["concept_caption"],
        "session_pictograms_enabled": bool(vmode_info["session_pictograms_enabled"]),
        "session_pictograms_24": ti_ws["svgs"].get("pictograms_24") or {},
        "session_pictograms_16": ti_ws["svgs"].get("pictograms_16") or {},
        "masthead_style": masthead_style,
        "artwork_state": art_state,
        "artwork_manifest": art_manifest,
        "cover_ground": ground_hex or ("#091539" if composition == "woodblock-plate" else ("#FFE9C6" if composition == "horizon-plate" else pal["bg"])),
        "math_svg_desktop": art_state.get("math_svg_desktop") or AL.build_verified_ford_copperplate_svg(max_q=9, variant="desktop"),
        "math_svg_mobile": art_state.get("math_svg_mobile") or AL.build_verified_ford_copperplate_svg(max_q=9, variant="mobile"),
        "thematic_sessions": ti_ana["sessions"],
        "illustration_warnings": list(ti_ws["warnings"]) + list(art_state.get("warnings") or []),
        "illustration_ledger": ti_ws["ledger"],
    }


def validate_editorial_design(ed, errors, warnings):
    if ed in (None, "", {}):
        return
    if not isinstance(ed, dict):
        errors.append("editorial_design 은 객체({...})여야 합니다")
        return
    comp = ed.get("composition")
    if comp not in (None, "") and comp not in COMPOSITIONS:
        errors.append(f"editorial_design.composition 은 {', '.join(COMPOSITIONS)} 중 하나여야 합니다 → {comp!r}")
    bm = ed.get("body_mode")
    if bm not in (None, "") and bm not in BODY_MODES:
        errors.append(f"editorial_design.body_mode 는 {', '.join(BODY_MODES)} 중 하나여야 합니다 → {bm!r}")
    tf = ed.get("title_font")
    if tf not in (None, "") and tf not in TITLE_FONTS:
        errors.append(f"editorial_design.title_font 는 {', '.join(TITLE_FONTS)} 중 하나여야 합니다 → {tf!r}")
    pt = ed.get("paper_tone")
    if pt not in (None, "") and pt not in PAPER_TONES:
        errors.append(f"editorial_design.paper_tone 은 {', '.join(PAPER_TONES)} 중 하나여야 합니다 → {pt!r}")
    cm = ed.get("colophon_mark")
    if cm not in (None, "") and cm not in COLOPHON_MARKS:
        errors.append(f"editorial_design.colophon_mark 는 {', '.join(COLOPHON_MARKS)} 중 하나여야 합니다 → {cm!r}")
    acc = ed.get("accent")
    if acc not in (None, "") and not re.match(r"^#[0-9a-fA-F]{6}$", str(acc)):
        errors.append(f"editorial_design.accent 는 #RRGGBB 형식이어야 합니다 → {acc!r}")
    vm = ed.get("visual_mode")
    if vm not in (None, "") and vm not in TI.VISUAL_MODES:
        errors.append(f"editorial_design.visual_mode 는 {', '.join(TI.VISUAL_MODES)} 중 하나여야 합니다 → {vm!r}")
    sp_flag = ed.get("session_pictograms")
    if sp_flag is not None and not isinstance(sp_flag, bool):
        errors.append("editorial_design.session_pictograms 는 불리언(true/false)이어야 합니다")
    am_mode = ed.get("artwork_mode")
    if am_mode not in (None, "") and am_mode not in AL.ARTWORK_MODES:
        errors.append(f"editorial_design.artwork_mode 는 {', '.join(AL.ARTWORK_MODES)} 중 하나여야 합니다 → {am_mode!r}")
    ms = ed.get("masthead_style")
    if ms not in (None, "") and ms not in MASTHEAD_STYLES:
        errors.append(f"editorial_design.masthead_style 은 {', '.join(MASTHEAD_STYLES)} 중 하나여야 합니다 → {ms!r}")
    tlk = ed.get("title_lines_ko")
    if tlk is not None and (not isinstance(tlk, list) or not all(isinstance(x, str) for x in tlk)):
        errors.append("editorial_design.title_lines_ko 는 문자열 배열이어야 합니다")
    fol = ed.get("folio")
    if fol not in (None, "") and fol not in ("wave", "fold", "orbit"):
        errors.append(f"editorial_design.folio 는 wave, fold, orbit 중 하나여야 합니다 → {fol!r}")
    ea = ed.get("event_archetype")
    if ea not in (None, "") and ea not in EVENT_ARCHETYPES:
        errors.append(f"editorial_design.event_archetype 은 {', '.join(EVENT_ARCHETYPES)} 중 하나여야 합니다 → {ea!r}")
    ta = ed.get("title_align")
    if ta not in (None, "") and ta not in ("left", "center", "right"):
        errors.append(f"editorial_design.title_align 은 left, center, right 중 하나여야 합니다 → {ta!r}")
    pf = ed.get("photo_fit")
    if pf not in (None, "") and pf not in ("cover", "contain", "original"):
        errors.append(f"editorial_design.photo_fit 은 cover, contain, original 중 하나여야 합니다 → {pf!r}")


MOTION_MODES = ("auto", "off", "custom")
MOTION_MOTIFS = ("auto", "none", "window-rule", "gate-diagonal", "dome-luminance", "series-step", "ledger-rule", "orbital-arc", "sangmo-ribbon", "congruence-axis", "synthesis-strata")
MOTION_SCROLL_TARGETS = ("program", "speakers", "registration", "venue")
MOTION_MOBILES = ("short", "off", "match")
MOTION_FALLBACKS = ("static",)


def build_window_perspective_vector_spec(side="left", count=5):
    """7.1.C: B02(해 질 녘 원근에 따라 간격이 좁아지는 건물 창)에서 추출한 공통 벡터 모티프 정의.
    웹·모션 포스터·무대 현수막·입구 현수막·복도 배너가 동일한 수학적 비례 원본을 공유한다.
    바깥쪽에서 안쪽으로 폭과 간격이 사영 비례(1.0 -> 0.42)로 좁아지며, 12m 원거리에서 회색 얼룩이 되지 않도록 5개 면만 사용한다."""
    panes = []
    ratios = [1.00, 0.80, 0.64, 0.51, 0.41][:max(2, min(6, int(count)))]
    cursor = 0.0
    raw = []
    for idx, r in enumerate(ratios):
        w = r
        gap = r * 0.72
        raw.append((idx, cursor, w))
        cursor += w + gap
    total = max(0.001, cursor - (ratios[-1] * 0.72))
    # 안쪽에서 두 번째 창 하나에만 강조색(따뜻한 창빛)을 부여
    lit_idx = min(len(raw) - 1, max(0, len(raw) - 2))
    for idx, x0, w in raw:
        nx = x0 / total
        nw = w / total
        if side == "right":
            nx = 1.0 - (nx + nw)
        panes.append({
            "index": idx,
            "x_norm": round(nx, 4),
            "w_norm": round(nw, 4),
            "is_lit": (idx == lit_idx),
        })
    return panes


def resolve_shared_identity(data):
    """7.1.C: 웹·A2 포스터·GIF·MP4·현장 현수막/배너가 단일 출처로 공유하는 행사 디자인 정체성 레코드.
    승인된 한·영 제목 조합, 서체와 굵기, 숫자 모양, 배경·본문·강조색(화면용 및 무대 조명 보정 인쇄용),
    대표 모티프 벡터 원본, 로고 순서·여백, 사진 이용 범위, 버전 및 변경 감지 해시를 반환한다."""
    d = data or {}
    plan = resolve_editorial_plan(d)
    pal = plan["palette"]
    comp = plan["composition"]
    t_ko = tx(d.get("title"), "ko")
    t_en = tx(d.get("title"), "en")
    main_ko, yr_ko = split_title_and_year(t_ko)
    main_en, yr_en = split_title_and_year(t_en)

    # 대표 벡터 모티프 계열 도출
    if comp in ("illustrated-plate", "woodblock-plate", "horizon-plate", "math-broadsheet") or (plan.get("visual_mode") == "illustration" and not plan.get("has_hero_image")):
        motif_family = plan["illustration_grammar"]
    elif comp == "threshold-nocturne":
        motif_family = "gate-diagonal"
    elif comp == "split-panorama" and plan["bottom_anchored_photo"]:
        motif_family = "dome-horizon"
    elif comp == "band-architecture":
        motif_family = "window-perspective"
    else:
        ed = d.get("editorial_design") if isinstance(d.get("editorial_design"), dict) else {}
        if str(ed.get("motif_family") or "") in ("window-perspective", "gate-diagonal", "dome-horizon", "ledger-spine", "orbital-limb-horizon", "performance-ribbon-notation", "mathematical-modular-plate", "editorial-synthesis-plate"):
            motif_family = str(ed["motif_family"])
        elif plan.get("asset_id") == "B02":
            motif_family = "window-perspective"
        else:
            motif_family = "ledger-spine"

    is_dark_family = (motif_family == "gate-diagonal")
    if comp in ("illustrated-plate", "woodblock-plate", "horizon-plate", "math-broadsheet") or motif_family in ("orbital-limb-horizon", "performance-ribbon-notation", "mathematical-modular-plate", "editorial-synthesis-plate"):
        ipal = plan["illustration_palette"]
        print_stage_bg = ipal["print_stage_bg"]
        print_stage_ink = ipal["print_stage_ink"]
        print_accent = ipal["print_accent"]
        print_color_note = (
            f"주제 일러스트({motif_family}) 계열: 무대 조명 반사를 고려한 미색 원단({print_stage_bg}) 위에 "
            f"인물·세부 장식을 덜어 낸 대표 선·면 모티프와 별색({print_accent})만 추출해 원거리 가독성을 확보"
        )
    else:
        print_stage_bg = "#0E131D" if is_dark_family else "#F8F6F1"
        print_stage_ink = "#F7F4EC" if is_dark_family else "#141619"
        print_accent = "#D98A2B" if is_dark_family else "#9E5610"
        print_color_note = (
            "야간 정문 계열: 무대 조명 반사에서도 암부 묻힘을 막기 위해 바탕 명도를 #080C13→#0E131D로 +4% 보정하고 명조 획 굵기를 Bold(700)로 고정"
            if is_dark_family else
            "따뜻한 종이 계열: 강연장 무대 상부 조명과 원단 반사를 고려해 바탕을 #F6F4EF→#F8F6F1(미색 원단 기준)로 보정하고 창빛 강조색(#9E5610)은 창 1곳·기준선 1곳에만 제한"
        )

    sponsors = []
    for idx, sp in enumerate(d.get("sponsors") or []):
        if isinstance(sp, dict) and (tx(sp.get("name"), "ko") or tx(sp.get("name"), "en")):
            sponsors.append({
                "order": idx + 1,
                "name_ko": tx(sp.get("name"), "ko"),
                "name_en": tx(sp.get("name"), "en"),
                "logo": str(sp.get("logo") or "").strip(),
                "clearspace_ratio": 0.25,
            })

    gov = PP.inspect_photo_governance(d, for_public_deploy=True)
    hero_img = plan["hero_image"]
    rights_map = {}
    for kn in ("photo_rights", "_asset_rights"):
        if isinstance(d.get(kn), dict):
            rights_map.update(d[kn])
    hr = rights_map.get(hero_img) if isinstance(rights_map.get(hero_img), dict) else {}
    allowed_media = hr.get("allowed_media") if isinstance(hr.get("allowed_media"), list) else ["local_preview"]
    photo_status = str(hr.get("status") or ("none" if not hero_img else "review_pending"))

    hash_payload = json.dumps({
        "title_ko": t_ko,
        "title_en": t_en,
        "dates": d.get("dates"),
        "venue_name": (d.get("venue") or {}).get("name"),
        "venue_room": (d.get("venue") or {}).get("room"),
        "host": d.get("host"),
        "organizer": d.get("organizer"),
        "sponsors": sponsors,
        "motif_family": motif_family,
        "title_font": plan["title_font"],
        "accent": plan["accent"],
    }, ensure_ascii=False, sort_keys=True)
    identity_hash = hashlib.sha256(hash_payload.encode("utf-8")).hexdigest()[:16]

    return {
        "version": "4.1",
        "identity_hash": identity_hash,
        "composition": comp,
        "body_mode": plan["body_mode"],
        "motif_family": motif_family,
        "title": {
            "ko": t_ko,
            "en": t_en,
            "main_ko": main_ko,
            "year": yr_ko or yr_en,
            "main_en": main_en,
            "has_confirmed_en": bool(t_en and t_en != t_ko),
        },
        "typography": {
            "title_font": plan["title_font"],
            "title_weight": 700,
            "body_font": "sans",
            "numeral_style": "tabular-nums",
            "protected_tokens_ko": ["정수론", "학회", "101호", "201호", "상산수리과학관", "서울대학교", "사전등록", "강연장", "등록처"],
        },
        "colors": {
            "screen_bg": pal["bg"],
            "screen_surface": pal["surface"],
            "screen_ink": pal["ink"],
            "screen_muted": pal["muted"],
            "screen_rule": pal["rule"],
            "screen_rule_strong": pal["rule_strong"],
            "accent": plan["accent"],
            "print_stage_bg": print_stage_bg,
            "print_stage_ink": print_stage_ink,
            "print_accent": print_accent,
            "print_color_note": print_color_note,
        },
        "vector_motif": {
            "family": motif_family,
            "left_panes": build_window_perspective_vector_spec("left", 5),
            "right_panes": build_window_perspective_vector_spec("right", 5),
            "diagonal_angle_deg": 14.0,
        },
        "logos": sponsors,
        "photo_scope": {
            "hero_image": hero_img,
            "asset_id": plan["asset_id"],
            "status": photo_status,
            "allowed_media": allowed_media,
            "large_print_allowed": ("large_print" in allowed_media and photo_status == "approved"),
            "public_web_allowed": (hero_img not in gov.get("excluded_public_refs", [])) if hero_img else False,
        },
        "illustration_scope": {
            "visual_mode": plan["visual_mode"],
            "grammar": plan["illustration_grammar"],
            "palette": plan["illustration_palette"],
            "provenance": "직접 제작 SVG",
            "paid_api_calls": 0,
            "cost_usd": 0.0,
            "session_pictograms_enabled": plan["session_pictograms_enabled"],
            "thematic_session_count": len(plan["thematic_sessions"]),
        },
    }


def validate_motion_config(motion, errors, warnings):
    """0.7절: motion 스키마 검증. 미지원 값·유효하지 않은 대상은 정지 상태로 복구하고 편집기 경고만 남긴다.
    임의 스크립트·스타일·외부 URL 주입은 오류로 차단한다."""
    if motion in (None, ""):
        return
    if not isinstance(motion, dict):
        warnings.append("motion 설정은 객체({...})여야 하므로 정지 상태(static)로 복구합니다")
        return
    raw_dump = json.dumps(motion, ensure_ascii=False)
    if re.search(r"(<script|javascript:|https?://|expression\(|url\()", raw_dump, flags=re.I):
        errors.append("motion 설정에는 외부 주소(http/https), 스크립트, 인라인 스타일 함수를 넣을 수 없습니다")
        return
    mode = motion.get("mode")
    if mode not in (None, "") and mode not in MOTION_MODES:
        warnings.append(f"motion.mode={mode!r} 는 지원하지 않아 정지(static)로 복구합니다 (허용: {', '.join(MOTION_MODES)})")
    motif = motion.get("motif")
    if motif not in (None, "") and motif not in MOTION_MOTIFS:
        warnings.append(f"motion.motif={motif!r} 는 지원하지 않아 정지(static)로 복구합니다")
    st = motion.get("scrollTarget")
    if st not in (None, "") and st not in MOTION_SCROLL_TARGETS:
        warnings.append(f"motion.scrollTarget={st!r} 대상이 유효하지 않아 정지(static)로 복구합니다")
    mob = motion.get("mobile")
    if mob not in (None, "") and mob not in MOTION_MOBILES:
        warnings.append(f"motion.mobile={mob!r} 는 지원하지 않아 short 기본값으로 복구합니다")
    intro = motion.get("introMs")
    if intro is not None:
        if not isinstance(intro, (int, float)) or intro < 0 or intro > 2000:
            warnings.append("motion.introMs 는 0~1200ms 범위를 권장하며 범위를 벗어나면 안전 기본값(900ms)으로 복구합니다")


def resolve_motion_plan(data, plan=None):
    """0.3·0.7절: 기존 데이터에 motion 이 없으면 기존 정적 출력을 보존한다.
    명시된 motion 설정이 있을 때 장면·제목 길이·회차 구조에 맞춰 모티프를 도출하고,
    미지원 값이나 설명 불가능한 조합은 안전하게 static 으로 복구한다."""
    d = data or {}
    if plan is None:
        plan = resolve_editorial_plan(d)
    raw = d.get("motion")
    if not isinstance(raw, dict):
        return {
            "present": False,
            "active": False,
            "mode": "off",
            "motif": "none",
            "intro_ms": 0,
            "scroll_target": "program",
            "mobile": "off",
            "fallback": "static",
            "warnings": [],
        }

    raw_dump = json.dumps(raw, ensure_ascii=False)
    if re.search(r"(<script|javascript:|https?://|expression\(|url\()", raw_dump, flags=re.I):
        return {
            "present": True, "active": False, "mode": "off", "motif": "none",
            "intro_ms": 0, "scroll_target": "program", "mobile": "off", "fallback": "static",
            "warnings": ["외부 주소/스크립트가 감지되어 정지 상태로 복구했습니다."],
        }

    warns = []
    mode = str(raw.get("mode") or "auto").strip()
    if mode not in MOTION_MODES:
        warns.append(f"미지원 mode({mode}) → static 복구")
        return {
            "present": True, "active": False, "mode": "off", "motif": "none",
            "intro_ms": 0, "scroll_target": "program", "mobile": "off", "fallback": "static",
            "warnings": warns,
        }
    if mode == "off":
        return {
            "present": True, "active": False, "mode": "off", "motif": "none",
            "intro_ms": 0, "scroll_target": "program", "mobile": "off", "fallback": "static",
            "warnings": warns,
        }

    scroll_target = str(raw.get("scrollTarget") or "program").strip()
    if scroll_target not in MOTION_SCROLL_TARGETS:
        warns.append(f"유효하지 않은 scrollTarget({scroll_target}) → static 복구")
        return {
            "present": True, "active": False, "mode": "off", "motif": "none",
            "intro_ms": 0, "scroll_target": "program", "mobile": "off", "fallback": "static",
            "warnings": warns,
        }

    req_motif = str(raw.get("motif") or "auto").strip()
    if req_motif not in MOTION_MOTIFS:
        warns.append(f"미지원 motif({req_motif}) → static 복구")
        return {
            "present": True, "active": False, "mode": "off", "motif": "none",
            "intro_ms": 0, "scroll_target": scroll_target, "mobile": "off", "fallback": "static",
            "warnings": warns,
        }

    reg_state = _detect_registration_state(d)
    program = [p for p in (d.get("program") or []) if isinstance(p, dict) and (p.get("items") or [])]

    # 0.7절 자동 선택 규칙:
    # - 긴 미확정 행사는 정지형
    # - 4회 연속 강연(series-axis)은 회차 이동에만(series-step)
    # - 천문학 관측 돔(하단 피사체 보존 야경)은 하늘·돔 명암 정돈만(dome-luminance)
    # - 안 Ⅰ(band-architecture)은 창 기준선→시간표(window-rule)
    # - 안 Ⅱ(threshold-nocturne)은 정문 하단 사선 정돈(gate-diagonal)
    if mode == "auto" or req_motif == "auto":
        if plan["is_long_title"] and (reg_state["code"] == "tba" or not program):
            motif = "none"
        elif plan["composition"] == "split-panorama" and plan["bottom_anchored_photo"]:
            motif = "dome-luminance"
        elif plan["body_mode"] == "series-axis":
            motif = "series-step"
        elif plan["composition"] == "threshold-nocturne":
            motif = "gate-diagonal"
        elif plan["composition"] == "illustrated-plate":
            g_map = {
                "orbital-limb-horizon": "orbital-arc",
                "performance-ribbon-notation": "sangmo-ribbon",
                "mathematical-modular-plate": "congruence-axis",
                "editorial-synthesis-plate": "synthesis-strata",
            }
            motif = g_map.get(plan["illustration_grammar"], "synthesis-strata")
        elif plan["composition"] == "band-architecture":
            motif = "window-rule"
        elif plan["composition"] == "monograph-ledger":
            motif = "none" if plan["is_long_title"] else "ledger-rule"
        else:
            motif = "none"
    else:
        motif = req_motif

    active = motif != "none"
    intro_raw = raw.get("introMs", 900 if motif != "gate-diagonal" else 800)
    try:
        intro_ms = int(intro_raw)
    except (TypeError, ValueError):
        intro_ms = 900
    if intro_ms < 0 or intro_ms > 1200:
        intro_ms = max(0, min(1200, intro_ms))

    mobile_mode = str(raw.get("mobile") or "short").strip()
    if mobile_mode not in MOTION_MOBILES:
        mobile_mode = "short"

    return {
        "present": True,
        "active": active,
        "mode": mode,
        "motif": motif,
        "intro_ms": intro_ms if active else 0,
        "scroll_target": scroll_target,
        "mobile": mobile_mode,
        "fallback": "static",
        "warnings": warns,
    }



# --- HTML 조각 빌더 ---

def _render_picture_html(data, plan, lang="ko", cls="ed-hero-media", sizes="100vw"):
    hero = (data or {}).get("hero") or {}
    img_src = str(hero.get("image") or "").strip()
    if not img_src:
        return ""
    alt_obj = hero.get("alt")
    if not isinstance(alt_obj, dict) or not (alt_obj.get("ko") or alt_obj.get("en")):
        guide = PP.CATALOG_EDITORIAL_GUIDE.get(plan["asset_id"]) or {}
        if guide.get("scene_ko"):
            alt_obj = {"ko": guide["scene_ko"], "en": guide.get("scene_en") or guide["scene_ko"]}
        else:
            v_ko = tx(((data or {}).get("venue") or {}).get("name"), "ko") or "행사장"
            v_en = tx(((data or {}).get("venue") or {}).get("name"), "en") or "Venue"
            alt_obj = {"ko": f"{v_ko} 전경 사진", "en": f"View of {v_en}"}
    alt_txt = tx(alt_obj, lang)

    rp = plan.get("responsive_picture")
    obj_pos = "50% 100%" if (plan["bottom_anchored_photo"] and not plan.get("has_custom_focal")) else plan["focal_css"]
    mob_pos = plan.get("mobile_focal_css") or obj_pos
    fit_mode = "contain" if plan.get("photo_fit") == "contain" else "cover"
    style_pos = (
        f'style="--ed-desk-focal:{esc(obj_pos)};--ed-mob-focal:{esc(mob_pos)};'
        f'--ed-photo-fit:{fit_mode};'
        f'--ed-photo-brightness:{plan.get("photo_brightness", 1.0)};'
        f'--ed-photo-contrast:{plan.get("photo_contrast", 1.0)};"'
    )

    if isinstance(rp, dict) and rp.get("desktop_sources"):
        mob_srcs = rp.get("mobile_sources") or []
        desk_srcs = rp.get("desktop_sources") or []
        fb = rp.get("fallback") or desk_srcs[-1]
        mob_tag = ""
        if mob_srcs:
            mob_set = ", ".join(f"{esc(x['src'])} {int(x['width'])}w" for x in mob_srcs)
            mob_tag = f'<source media="(max-width: 640px)" type="image/webp" srcset="{mob_set}" sizes="100vw">'
        desk_set = ", ".join(f"{esc(x['src'])} {int(x['width'])}w" for x in desk_srcs)
        w_attr = int(fb.get("width") or 1280)
        h_attr = int(fb.get("height") or 720)
        fb_src = esc(fb.get("src") or img_src)
        return (
            f'<picture class="{esc(cls)}">'
            f"{mob_tag}"
            f'<source type="image/webp" srcset="{desk_set}" sizes="{esc(sizes)}">'
            f'<img src="{fb_src}" alt="{esc(alt_txt)}" {bi_attrs(alt_obj)} data-alt-bi="1" '
            f'width="{w_attr}" height="{h_attr}" fetchpriority="high" {style_pos}>'
            f"</picture>"
        )

    return (
        f'<picture class="{esc(cls)}">'
        f'<img src="{esc(img_src)}" alt="{esc(alt_txt)}" {bi_attrs(alt_obj)} data-alt-bi="1" '
        f'width="1600" height="900" fetchpriority="high" {style_pos}>'
        f"</picture>"
    )


def _render_photo_caption_html(data, plan, lang="ko", dark_surface=False):
    hero = (data or {}).get("hero") or {}
    cap_obj = hero.get("caption")
    cred_obj = hero.get("credit")
    guide = PP.CATALOG_EDITORIAL_GUIDE.get(plan["asset_id"]) or {}

    parts_ko, parts_en = [], []
    if isinstance(cap_obj, dict) and (cap_obj.get("ko") or cap_obj.get("en")):
        parts_ko.append(tx(cap_obj, "ko"))
        parts_en.append(tx(cap_obj, "en"))
    elif guide.get("caption_ko"):
        parts_ko.append(guide["caption_ko"])
        parts_en.append(guide.get("caption_en") or guide["caption_ko"])

    if isinstance(cred_obj, dict) and (cred_obj.get("ko") or cred_obj.get("en")):
        ck, ce = tx(cred_obj, "ko"), tx(cred_obj, "en")
        if ck and ck not in parts_ko:
            parts_ko.append(ck)
        if ce and ce not in parts_en:
            parts_en.append(ce)

    if not parts_ko and not parts_en:
        return ""
    merged = {"ko": " · ".join(x for x in parts_ko if x), "en": " · ".join(x for x in parts_en if x)}
    cls = "ed-photo-caption is-dark" if dark_surface else "ed-photo-caption"
    return f'<figcaption class="{cls}">{render_bi(merged, lang)}</figcaption>'


def _build_title_h1_html(data, plan, lang="ko"):
    """단일 접근성 <h1> 안에서 한글 제목('정기 정수론 학회')과 우측 기준선 연도('2027'), 모바일 줄바꿈을 조판한다."""
    t_obj = (data or {}).get("title") or {}
    ko_full = tx(t_obj, "ko")
    en_full = tx(t_obj, "en") or ko_full
    ko_main, ko_yr = split_title_and_year(ko_full)
    en_main, en_yr = split_title_and_year(en_full)

    ed = (data or {}).get("editorial_design") if isinstance((data or {}).get("editorial_design"), dict) else {}
    custom_ko_lines = ed.get("title_lines_ko")
    if isinstance(custom_ko_lines, list) and custom_ko_lines:
        ko_main_html = "<br>".join(f'<span class="ed-kw">{esc(x)}</span>' for x in custom_ko_lines if str(x).strip())
    else:
        ko_main_html = prevent_orphan_korean_chunks(ko_main)
    en_main_html = prevent_orphan_korean_chunks(en_main)

    cur_main_html = ko_main_html if lang == "ko" else en_main_html
    cur_yr = ko_yr if lang == "ko" else (en_yr or ko_yr)
    full_aria = ko_full if lang == "ko" else en_full

    yr_span = ""
    if ko_yr or en_yr:
        yr_span = (
            f' <span class="ed-h1-year" data-ko="{esc(ko_yr)}" data-en="{esc(en_yr or ko_yr)}">'
            f"{esc(cur_yr)}</span>"
        )

    sub_en_line = ""
    if en_full and en_full != ko_full:
        # 한국어 화면에서는 영문 공식명을 작은 두 번째 줄로, 영어 화면에서는 한국어 공식명을 작은 보조 줄로 표시
        sec_obj = {"ko": en_full, "en": ko_full}
        sub_en_line = f'<p class="ed-subtitle-official">{render_bi(sec_obj, lang)}</p>'

    user_sub = (data or {}).get("subtitle")
    if isinstance(user_sub, dict) and (str(user_sub.get("ko") or "").strip() or str(user_sub.get("en") or "").strip()):
        sub_en_line += f'<p class="ed-subtitle-topic">{render_bi(user_sub, lang)}</p>'

    size_cls = "is-long" if plan["is_long_title"] else "is-display"
    return (
        f'<h1 class="ed-h1 {size_cls}" aria-label="{esc(full_aria)}" '
        f'data-aria-ko="{esc(ko_full)}" data-aria-en="{esc(en_full)}">'
        f'<span class="ed-h1-main" data-html-ko="{esc(ko_main_html)}" data-html-en="{esc(en_main_html)}">'
        f"{cur_main_html}</span>{yr_span}</h1>"
        f"{sub_en_line}"
    )


def _date_summary_obj(data):
    d = (data or {}).get("dates") or {}
    disp = d.get("display")
    if isinstance(disp, dict) and (disp.get("ko") or disp.get("en")):
        return {"ko": tx(disp, "ko"), "en": tx(disp, "en")}
    s = str(d.get("start") or "").strip()
    e = str(d.get("end") or "").strip()
    val = f"{s} – {e}" if (s and e and s != e) else s
    return {"ko": val, "en": val}


def _compact_date_summary_obj(data):
    raw = _date_summary_obj(data)
    ko = re.sub(r"20\d{2}년\s*", "", raw["ko"]).strip()
    en = re.sub(r",?\s*20\d{2}\b", "", raw["en"]).strip()
    return {"ko": ko or raw["ko"], "en": en or raw["en"]}


def _short_date_code(data):
    d = (data or {}).get("dates") or {}
    s = str(d.get("start") or "").strip()
    e = str(d.get("end") or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", s) and re.match(r"^\d{4}-\d{2}-\d{2}$", e):
        if s == e:
            return s.replace("-", ".")
        if s[:4] == e[:4]:
            return f"{s.replace('-', '.')} — {e[5:].replace('-', '.')}"
        return f"{s.replace('-', '.')} — {e.replace('-', '.')}"
    return s or ""


def _venue_inline_obj(data):
    v = (data or {}).get("venue") or {}
    n_ko, n_en = tx(v.get("name"), "ko"), tx(v.get("name"), "en")
    r_ko, r_en = tx(v.get("room"), "ko"), tx(v.get("room"), "en")
    ko = " ".join(x for x in (n_ko, r_ko) if x).strip()
    en = ", ".join(x for x in (r_en, n_en) if x).strip()
    return {"ko": ko, "en": en or ko}


def _full_copy_address_obj(data):
    v = (data or {}).get("venue") or {}
    addr_ko = tx(v.get("address"), "ko")
    addr_en = tx(v.get("address"), "en")
    inline = _venue_inline_obj(data)
    ko = f"{addr_ko} ({inline['ko']})".strip() if (addr_ko and inline["ko"] and inline["ko"] not in addr_ko) else (addr_ko or inline["ko"])
    en = f"{inline['en']}, {addr_en}".strip(", ") if (addr_en and inline["en"] and inline["en"] not in addr_en) else (addr_en or inline["en"])
    return {"ko": ko, "en": en or ko}


def _render_masthead_html(data, plan, reg_state, lang="ko", dark_mode=False):
    st = (data or {}).get("short_title")
    t_obj = (data or {}).get("title") or {}
    brand_obj = st if (isinstance(st, dict) and (st.get("ko") or st.get("en"))) else t_obj
    speakers = [s for s in ((data or {}).get("speakers") or []) if isinstance(s, dict) and tx(s.get("name"), "ko")]
    program = [p for p in ((data or {}).get("program") or []) if isinstance(p, dict)]
    venue = (data or {}).get("venue") or {}
    has_venue = bool(tx(venue.get("name"), "ko") or tx(venue.get("room"), "ko") or tx(venue.get("address"), "ko") or (venue.get("routes") or []))
    has_reg = bool((data or {}).get("registration") or (data or {}).get("registration_url") or reg_state.get("code") != "not_required")

    # 0.4절: 공개 데이터가 실제로 존재하는 장만 탐색에 포함 (여섯 점 고정 복제 금지)
    nav_items = []
    if program:
        nav_items.append(("#program", "program", {"ko": "프로그램", "en": "Program"}))
    if speakers:
        nav_items.append(("#speakers", "speakers", {"ko": "연사", "en": "Speakers"}))
    if has_reg:
        nav_items.append(("#registration", "registration", {"ko": "등록", "en": "Registration"}))
    if has_venue:
        nav_items.append(("#venue", "venue", {"ko": "오시는 길", "en": "Venue"}))

    links_html = "".join(
        f'<a href="{href}" class="ed-nav-link" data-sec-link="{sec_id}">{render_bi(lbl, lang)}</a>'
        for href, sec_id, lbl in nav_items
    )
    ko_active = "is-active" if lang == "ko" else ""
    en_active = "is-active" if lang == "en" else ""
    mstyle = plan.get("masthead_style") or "classic-bar"
    cls = f"ed-masthead is-{esc(mstyle)}" + (" is-dark" if dark_mode else "")

    motion_plan = resolve_motion_plan(data, plan)
    motion_btn_html = ""
    if motion_plan["present"]:
        motion_btn_html = (
            f'<button type="button" class="ed-motion-toggle" id="ed-motion-toggle" '
            f'aria-pressed="false" data-label-off-ko="움직임 끄기" data-label-off-en="Motion off" '
            f'data-label-on-ko="움직임 켜기" data-label-on-en="Motion on">'
            f'{esc("움직임 끄기" if lang == "ko" else "Motion off")}</button>'
        )

    first_sec_lbl = nav_items[0][2] if nav_items else {"ko": "표지", "en": "Top"}
    short_dc = _short_date_code(data)
    meta_kicker = ""
    if mstyle == "technical-index":
        tz_short = esc(plan.get("timezone_label") or "KST")
        meta_kicker = f'<span class="ed-mast-coord">{esc(short_dc or "WORKSHOP")} · {tz_short}</span>'
    elif mstyle == "broadsheet-double":
        v_short = tx(((data or {}).get("venue") or {}).get("name"), lang)
        meta_kicker = f'<span class="ed-mast-colophon">{esc(short_dc)}' + (f' · {esc(v_short)}' if v_short else '') + '</span>'

    return f"""
    <header class="{cls}" id="top" data-masthead-style="{esc(mstyle)}">
      <div class="ed-grid-wrap ed-masthead-inner">
        <div class="ed-brand-cluster">{meta_kicker}<a href="#top" class="ed-brand">{render_bi(brand_obj, lang)}</a></div>
        <div class="ed-mobile-bar">
          <span class="ed-current-sec" id="ed-current-sec" aria-live="polite">{render_bi(first_sec_lbl, lang)}</span>
          <button type="button" class="ed-nav-toggle" id="ed-nav-toggle" aria-expanded="false" aria-controls="ed-primary-nav">
            {render_bi({"ko": "메뉴", "en": "Menu"}, lang)}
          </button>
        </div>
        <nav class="ed-nav" id="ed-primary-nav" aria-label="주요 메뉴">
          <div class="ed-nav-links">{links_html}</div>
          <div class="ed-nav-tools">
            {motion_btn_html}
            <div class="ed-lang-switch" role="group" aria-label="언어 선택 / Language">
              <button type="button" class="ed-lang-btn {ko_active}" data-set-lang="ko" aria-pressed="{'true' if lang == 'ko' else 'false'}">한국어</button>
              <span class="ed-lang-sep" aria-hidden="true">/</span>
              <button type="button" class="ed-lang-btn {en_active}" data-set-lang="en" aria-pressed="{'true' if lang == 'en' else 'false'}">EN</button>
            </div>
          </div>
        </nav>
      </div>
    </header>"""


def _render_primary_cta_html(reg_state, lang="ko", variant="light"):
    """5절 & 3절: 등록이 열렸을 때만 사전등록을 주요 행동으로 두고, 등록과 프로그램을 같은 크기의 두 상자로 만들지 않는다."""
    if reg_state["code"] == "open":
        primary_lbl = {"ko": "사전등록", "en": "Register"}
        sec_lbl = {"ko": "프로그램 보기 ↓", "en": "Program ↓"}
        return (
            f'<div class="ed-actions is-{esc(variant)}">'
            f'<a href="#registration" class="ed-cta-primary">{render_bi(primary_lbl, lang)}</a>'
            f'<a href="#program" class="ed-cta-quiet">{render_bi(sec_lbl, lang)}</a>'
            f"</div>"
        )
    primary_lbl = {"ko": "프로그램 보기 ↓", "en": "View Program ↓"}
    status_map = {
        "soon": {"ko": "등록 예정", "en": "Registration Soon"},
        "tba": {"ko": "등록 일정 추후 공지", "en": "Registration TBA"},
        "closed": {"ko": "사전등록 마감", "en": "Registration Closed"},
        "not_required": {"ko": "별도 등록 없이 참석", "en": "Open Attendance"},
        "ended": {"ko": "행사 종료", "en": "Conference Ended"},
    }
    st_lbl = status_map.get(reg_state["code"], status_map["tba"])
    return (
        f'<div class="ed-actions is-{esc(variant)}">'
        f'<a href="#program" class="ed-cta-primary">{render_bi(primary_lbl, lang)}</a>'
        f'<a href="#registration" class="ed-cta-quiet">{render_bi(st_lbl, lang)}</a>'
        f"</div>"
    )



def _render_v43_artwork_picture_html(data, plan, lang="ko", cls="ed-v43-picture", mobile_bp_px=760):
    am = plan.get("artwork_manifest") or {}
    desk_src = str(am.get("web_desktop_src") or "").strip()
    srcset = str(am.get("web_srcset") or "").strip()
    mob_src = str(am.get("web_mobile_src") or desk_src).strip()
    cap_obj = am.get("caption") if isinstance(am.get("caption"), dict) else {}
    alt_ko = tx(cap_obj, "ko") or tx((data or {}).get("title"), "ko") or "학술대회 대표 원화"
    alt_en = tx(cap_obj, "en") or tx((data or {}).get("title"), "en") or alt_ko
    alt_obj = {"ko": alt_ko, "en": alt_en}
    alt_cur = alt_ko if lang == "ko" else alt_en
    w_px = int(am.get("source_width_px") or 1600)
    h_px = int(am.get("source_height_px") or 800)
    mob_tag = (
        f'<source media="(max-width: {int(mobile_bp_px)}px)" type="image/webp" srcset="{esc(mob_src)}">'
        if mob_src
        else ""
    )
    desk_tag = (
        f'<source type="image/webp" srcset="{esc(srcset)}" sizes="(max-width: {int(mobile_bp_px)}px) 100vw, min(100vw, 1440px)">'
        if srcset
        else ""
    )
    return (
        f'<picture class="{esc(cls)}">'
        f"{mob_tag}{desk_tag}"
        f'<img src="{esc(desk_src)}" alt="{esc(alt_cur)}" {bi_attrs(alt_obj)} data-alt-bi="1" '
        f'width="{w_px}" height="{h_px}" fetchpriority="high">'
        f"</picture>"
    )


def _auto_semantic_korean_lines(title_ko, mode="woodblock"):
    """명시적 title_lines_ko 가 없을 때도 'AI 시대의 / 민속문화', '우주 환경의 / 과학적 활용과 / 미래 융합 산업의 기회'처럼
    조사·어절 의미 단위로 균형 있게 행을 나눈다."""
    t = str(title_ko or "").strip()
    if not t:
        return []
    if "\n" in t:
        return [x.strip() for x in t.splitlines() if x.strip()]
    words = t.split()
    if mode == "woodblock" and len(words) == 3 and len(t) <= 16:
        return [" ".join(words[:2]), words[2]]
    if mode == "horizon" and len(words) >= 5:
        # 2어절 / 2어절 / 나머지 의미 분절 (예: '우주 환경의' / '과학적 활용과' / '미래 융합 산업의 기회')
        return [" ".join(words[:2]), " ".join(words[2:4]), " ".join(words[4:])]
    if len(words) >= 4:
        mid = max(2, len(words) // 2)
        return [" ".join(words[:mid]), " ".join(words[mid:])]
    return [t]

def _render_cover_html(data, plan, reg_state, lang="ko"):
    comp = plan["composition"]
    h1_block = _build_title_h1_html(data, plan, lang)
    date_obj = _date_summary_obj(data)
    short_date = _short_date_code(data)
    venue_obj = _venue_inline_obj(data)
    copy_addr = _full_copy_address_obj(data)
    tz = plan["timezone_label"]

    copy_btn_html = (
        f'<button type="button" class="ed-copy-inline" data-copy-ko="{esc(copy_addr["ko"])}" '
        f'data-copy-en="{esc(copy_addr["en"])}">'
        f'{render_bi({"ko": "주소 복사", "en": "Copy address"}, lang)}</button>'
    )

    # 1) 안 Ⅰ 구조: band-architecture (광폭 밝은 제목 면 + 1줄 일시·장소 + 양끝 풀블리드 사진 띠)
    if comp == "band-architecture":
        masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=False)
        pic_html = _render_picture_html(data, plan, lang, cls="ed-band-picture", sizes="100vw")
        cap_html = _render_photo_caption_html(data, plan, lang, dark_surface=False)
        cta_html = _render_primary_cta_html(reg_state, lang, variant="editorial")
        return f"""
        {masthead}
        <section class="ed-cover ed-cover-band" aria-label="행사 표지" data-title-align="{esc(plan['title_align'])}" data-photo-fit="{esc(plan['photo_fit'])}" style="--ed-photo-aspect:{esc(plan['photo_aspect'])};--ed-photo-scrim:{plan['contrast_scrim']};">
          <div class="ed-grid-wrap">
            <div class="ed-title-plane">
              {h1_block}
            </div>
            <div class="ed-meta-rail">
              <div class="ed-meta-datecode">{esc(short_date)}</div>
              <div class="ed-meta-facts">
                <span class="ed-fact-when">{render_bi(_compact_date_summary_obj(data), lang)}</span>
                <span class="ed-fact-sep" aria-hidden="true">·</span>
                <span class="ed-fact-where">{render_bi(venue_obj, lang)}</span>
                <span class="ed-fact-tz">{esc(tz)}</span>
                {copy_btn_html}
              </div>
              <div class="ed-meta-cta">{cta_html}</div>
            </div>
          </div>
          <figure class="ed-fullbleed-band" id="ed-motion-anchor-band" style="--band-h:{plan['photo_height_px']}px;">
            <div class="ed-band-frame">
              <div class="ed-band-media-settle">{pic_html}</div>
            </div>
            <div class="ed-grid-wrap ed-caption-wrap">
              <div class="ed-window-datum-rail" aria-hidden="true">
                <span class="ed-motion-intro-tick"></span>
                <span class="ed-motion-scroll-rule"></span>
              </div>
              {cap_html}
            </div>
          </figure>
        </section>"""

    # 2) 안 Ⅱ 구조: threshold-nocturne (첫 화면 전체가 한 장의 야경 사진 + 상단 암부 명조 제목 + 하단 문턱 바)
    if comp == "threshold-nocturne":
        masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=True)
        pic_html = _render_picture_html(data, plan, lang, cls="ed-nocturne-picture", sizes="100vw")
        cap_html = _render_photo_caption_html(data, plan, lang, dark_surface=True)
        cta_html = _render_primary_cta_html(reg_state, lang, variant="nocturne")
        return f"""
        <section class="ed-cover ed-cover-nocturne" aria-label="행사 표지" data-title-align="{esc(plan['title_align'])}" data-photo-fit="{esc(plan['photo_fit'])}" style="--ed-photo-aspect:{esc(plan['photo_aspect'])};--ed-photo-scrim:{plan['contrast_scrim']};">
          {masthead}
          <div class="ed-nocturne-upper">
            <div class="ed-grid-wrap">
              <div class="ed-nocturne-title-zone">
                {h1_block}
              </div>
            </div>
          </div>
          <figure class="ed-nocturne-stage" id="ed-motion-anchor-gate">
            {pic_html}
            <div class="ed-nocturne-diagonal-veil" aria-hidden="true"></div>
          </figure>
          <div class="ed-nocturne-datum-bridge" aria-hidden="true"><span class="ed-motion-scroll-rule"></span></div>
          <div class="ed-nocturne-threshold">
            <div class="ed-grid-wrap ed-threshold-inner">
              <div class="ed-threshold-facts">
                <div class="ed-threshold-when">{render_bi(date_obj, lang)} <span class="ed-fact-tz">{esc(tz)}</span></div>
                <div class="ed-threshold-where">
                  {render_bi(venue_obj, lang)} {copy_btn_html}
                </div>
              </div>
              <div class="ed-threshold-cta">
                {cta_html}
              </div>
            </div>
            <div class="ed-grid-wrap ed-nocturne-cap-row">{cap_html}</div>
          </div>
        </section>"""

    # 3) split-panorama (강연 중심: 제목과 연사·강연 소개가 큰 영역, 옆에 보조 사진, 아래 초록·일정)
    if comp == "split-panorama":
        is_dark_sky = bool(plan["bottom_anchored_photo"] or (PP.CATALOG_EDITORIAL_GUIDE.get(plan["asset_id"]) or {}).get("dark_upper_sky"))
        masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=is_dark_sky)
        pic_html = _render_picture_html(data, plan, lang, cls="ed-split-picture", sizes="(max-width: 900px) 100vw, 46vw")
        cap_html = _render_photo_caption_html(data, plan, lang, dark_surface=is_dark_sky)
        cta_html = _render_primary_cta_html(reg_state, lang, variant="nocturne" if is_dark_sky else "editorial")
        host_obj = (data or {}).get("host")
        host_html = f'<div class="ed-kicker-host">{render_bi(host_obj, lang)}</div>' if (isinstance(host_obj, dict) and (host_obj.get("ko") or host_obj.get("en"))) else ""
        tone_cls = "is-night-dome" if is_dark_sky else "is-day-atelier"

        spks = [s for s in ((data or {}).get("speakers") or []) if isinstance(s, dict) and (tx(s.get("name"), "ko") or tx(s.get("name"), "en"))]
        spotlight_html = ""
        if spks:
            s0 = spks[0]
            spk_label = {"ko": "초청 연사" if len(spks) == 1 else f"주요 연사 ({len(spks)}명)", "en": "Featured Speaker" if len(spks) == 1 else f"Featured Speakers ({len(spks)})"}
            s0_name = render_bi(s0.get("name") or {}, lang)
            s0_aff_obj = s0.get("affiliation") or {}
            s0_aff = f' <span class="ed-split-spk-aff">· {render_bi(s0_aff_obj, lang)}</span>' if (tx(s0_aff_obj, "ko") or tx(s0_aff_obj, "en")) else ""
            s0_talk_obj = s0.get("title") or {}
            s0_talk = f'<div class="ed-split-talk-title">{render_bi(s0_talk_obj, lang)}</div>' if (tx(s0_talk_obj, "ko") or tx(s0_talk_obj, "en")) else ""
            s0_abs_obj = s0.get("abstract") or {}
            abs_ko = tx(s0_abs_obj, "ko")
            abs_en = tx(s0_abs_obj, "en")
            s0_abs_html = ""
            if abs_ko or abs_en:
                short_abs = {
                    "ko": (abs_ko[:115] + "…") if len(abs_ko) > 118 else abs_ko,
                    "en": (abs_en[:145] + "…") if len(abs_en) > 148 else abs_en,
                }
                s0_abs_html = f'<p class="ed-split-abs-lead">{render_bi(short_abs, lang)}</p>'
            more_spks = ""
            if len(spks) > 1:
                others_ko = ", ".join(tx(x.get("name"), "ko") for x in spks[1:4] if tx(x.get("name"), "ko"))
                others_en = ", ".join(tx(x.get("name"), "en") for x in spks[1:4] if tx(x.get("name"), "en"))
                if others_ko or others_en:
                    more_spks = f'<div class="ed-split-more-spks">+ {render_bi({"ko": others_ko, "en": others_en or others_ko}, lang)}</div>'
            spotlight_html = f'''
              <div class="ed-split-lecture-spotlight">
                <div class="ed-split-spk-kicker">{render_bi(spk_label, lang)}</div>
                <div class="ed-split-spk-who"><strong>{s0_name}</strong>{s0_aff}</div>
                {s0_talk}
                {s0_abs_html}
                {more_spks}
              </div>'''

        return f"""
        <section class="ed-cover ed-cover-split {tone_cls}" aria-label="행사 표지" data-title-align="{esc(plan['title_align'])}" data-photo-fit="{esc(plan['photo_fit'])}" style="--ed-photo-aspect:{esc(plan['photo_aspect'])};--ed-photo-scrim:{plan['contrast_scrim']};">
          {masthead}
          <div class="ed-grid-wrap ed-split-grid">
            <div class="ed-split-text">
              {host_html}
              {h1_block}
              {spotlight_html}
              <dl class="ed-split-dl">
                <div><dt>{render_bi({"ko": "일시", "en": "Dates"}, lang)}</dt><dd>{render_bi(date_obj, lang)} <span class="ed-fact-tz">{esc(tz)}</span></dd></div>
                <div><dt>{render_bi({"ko": "장소", "en": "Venue"}, lang)}</dt><dd>{render_bi(venue_obj, lang)} {copy_btn_html}</dd></div>
              </dl>
              {cta_html}
            </div>
            <figure class="ed-split-figure">
              <div class="ed-split-frame">{pic_html}</div>
              {cap_html}
            </figure>
          </div>
        </section>"""

    # 3-0) schedule-strip (일정 중심: 얕은 사진 띠 + 간결한 제목·일시 바 + 곧바로 일자별 시간표 진입)
    if comp == "schedule-strip":
        masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=False)
        pic_html = _render_picture_html(data, plan, lang, cls="ed-strip-picture", sizes="100vw")
        has_pic = bool(pic_html)
        cap_html = _render_photo_caption_html(data, plan, lang, dark_surface=False) if has_pic else ""
        cta_html = _render_primary_cta_html(reg_state, lang, variant="editorial")
        host_obj = (data or {}).get("host")
        host_html = f'<span class="ed-strip-host">{render_bi(host_obj, lang)}</span>' if (isinstance(host_obj, dict) and (host_obj.get("ko") or host_obj.get("en"))) else ""
        band_html = ""
        if has_pic:
            band_html = f'''
          <figure class="ed-strip-photo-band" id="ed-motion-anchor-band">
            <div class="ed-strip-band-frame">{pic_html}</div>
            <div class="ed-grid-wrap ed-strip-cap-wrap">{cap_html}</div>
          </figure>'''
        return f"""
        {masthead}
        <section class="ed-cover ed-cover-schedule-strip" aria-label="행사 표지" data-title-align="{esc(plan['title_align'])}" data-photo-fit="{esc(plan['photo_fit'])}" style="--ed-photo-aspect:{esc(plan['photo_aspect'])};--ed-photo-scrim:{plan['contrast_scrim']};">
          {band_html}
          <div class="ed-grid-wrap ed-strip-compact-header">
            <div class="ed-strip-title-col">
              {host_html}
              {h1_block}
            </div>
            <div class="ed-strip-meta-row">
              <div class="ed-strip-facts">
                <strong class="ed-strip-when">{render_bi(_compact_date_summary_obj(data), lang)}</strong>
                <span class="ed-fact-sep" aria-hidden="true">·</span>
                <span class="ed-strip-where">{render_bi(venue_obj, lang)}</span>
                <span class="ed-fact-tz">{esc(tz)}</span>
                {copy_btn_html}
              </div>
              <div class="ed-strip-cta">{cta_html}</div>
            </div>
          </div>
        </section>"""

    # 3-A) v4.3 woodblock-plate (남색 목판화 장면 + 좌측 ~30% 여백/별도 남색 지면 연결 + 명조 제목 + 상모 사각 흩어짐 → 부 번호 연결)
    if comp == "woodblock-plate":
        ground = "#091239"
        masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=True)
        pic_html = _render_v43_artwork_picture_html(data, plan, lang, cls="ed-wb-picture", mobile_bp_px=760)
        cta_html = _render_primary_cta_html(reg_state, lang, variant="woodblock")
        host_obj = (data or {}).get("host")
        kicker_obj = (data or {}).get("kicker")
        host_html = ""
        if isinstance(host_obj, dict) and (host_obj.get("ko") or host_obj.get("en")):
            host_html = f'<p class="ed-wb-kicker">{render_bi(host_obj, lang)}</p>'
        if isinstance(kicker_obj, dict) and (kicker_obj.get("ko") or kicker_obj.get("en")):
            host_html += f'<p class="ed-wb-subkicker">{render_bi(kicker_obj, lang)}</p>'

        ed_cfg = (data or {}).get("editorial_design") if isinstance((data or {}).get("editorial_design"), dict) else {}
        t_obj = (data or {}).get("title") or {}
        ko_full = tx(t_obj, "ko")
        en_full = tx(t_obj, "en") or ko_full
        ko_lines = ed_cfg.get("title_lines_ko") or _auto_semantic_korean_lines(ko_full, mode="woodblock")
        ko_h1_inner = "<br>".join(f'<span class="ed-kw">{esc(ln)}</span>' for ln in ko_lines if str(ln).strip())
        en_h1_inner = prevent_orphan_korean_chunks(en_full)
        cur_inner = ko_h1_inner if lang == "ko" else en_h1_inner
        sub_line = ""
        if en_full and en_full != ko_full:
            sub_line = f'<p class="ed-wb-en-sub">{render_bi({"ko": en_full, "en": ko_full}, lang)}</p>'
        wb_h1 = (
            f'<h1 class="ed-h1 ed-wb-h1" aria-label="{esc(ko_full if lang == "ko" else en_full)}" '
            f'data-aria-ko="{esc(ko_full)}" data-aria-en="{esc(en_full)}">'
            f'<span class="ed-h1-main" data-html-ko="{esc(ko_h1_inner)}" data-html-en="{esc(en_h1_inner)}">{cur_inner}</span>'
            f"</h1>{sub_line}"
        )
        am_cap = (plan.get("artwork_manifest") or {}).get("caption") or {}
        cap_html = (
            f'<figcaption class="ed-wb-caption">{render_bi(am_cap, lang)}</figcaption>'
            if (tx(am_cap, "ko") or tx(am_cap, "en"))
            else ""
        )
        return f"""
        <section class="ed-cover ed-cover-woodblock" aria-label="행사 표지" data-editorial-composition="woodblock-plate" style="--ed-cover-ground:{esc(ground)};">
          {masthead}
          <div class="ed-wb-stage-outer">
            <div class="ed-wb-ground-extension" aria-hidden="true"></div>
            <div class="ed-wb-stage">
              <div class="ed-wb-copy">
                {host_html}
                {wb_h1}
                <div class="ed-wb-meta">
                  <div class="ed-wb-when">{render_bi(date_obj, lang)} <span class="ed-fact-tz">{esc(tz)}</span></div>
                  <div class="ed-wb-where">{render_bi(venue_obj, lang)} {copy_btn_html}</div>
                </div>
                <div class="ed-wb-actions">{cta_html}</div>
              </div>
              <figure class="ed-wb-figure" id="ed-motion-anchor-band">
                {pic_html}
                {cap_html}
              </figure>
            </div>
          </div>
          <div class="ed-wb-square-bridge" aria-hidden="true">
            <svg class="ed-wb-bridge-svg" viewBox="0 0 1440 54" preserveAspectRatio="none">
              <rect x="0" y="0" width="1440" height="24" fill="var(--ed-cover-ground, #091539)"/>
              <rect x="0" y="24" width="1440" height="30" fill="var(--ed-bg, #FAF7F0)"/>
              <path d="M 438 4 C 330 16, 196 26, 86 42" fill="none" stroke="#8E341A" stroke-width="1.1" stroke-opacity="0.38" stroke-dasharray="3 5"/>
              <rect x="426" y="3" width="11" height="11" fill="#FFECD0" transform="rotate(-7 431 8)"/>
              <rect x="352" y="8" width="10" height="10" fill="#FFECD0" fill-opacity="0.92" transform="rotate(-4 357 13)"/>
              <rect x="274" y="14" width="10" height="10" fill="#FFCA72" stroke="#091539" stroke-width="1.2" transform="rotate(-2 279 19)"/>
              <rect x="194" y="21" width="11" height="11" fill="#091539" stroke="#FFECD0" stroke-width="1.2"/>
              <rect x="126" y="29" width="12" height="12" fill="#091539"/>
              <rect x="72" y="35" width="14" height="14" fill="#091539"/>
            </svg>
          </div>
        </section>"""

    # 3-B) v4.3 horizon-plate (지구 곡률과 위성 세밀화 + 좌상단 굵은 고딕 3행 제목 궤도선 비침범 + 모바일 양 날개 보존)
    if comp == "horizon-plate":
        ground = "#FDE6C2"
        masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=False)
        pic_html = _render_v43_artwork_picture_html(data, plan, lang, cls="ed-hz-picture", mobile_bp_px=820)
        cta_html = _render_primary_cta_html(reg_state, lang, variant="horizon")
        host_obj = (data or {}).get("host")
        kicker_html = ""
        if isinstance(host_obj, dict) and (host_obj.get("ko") or host_obj.get("en")):
            kicker_html = f'<p class="ed-hz-kicker">{render_bi(host_obj, lang)}</p>'

        ed_cfg = (data or {}).get("editorial_design") if isinstance((data or {}).get("editorial_design"), dict) else {}
        t_obj = (data or {}).get("title") or {}
        ko_full = tx(t_obj, "ko")
        en_full = tx(t_obj, "en") or ko_full
        ko_lines = ed_cfg.get("title_lines_ko") or _auto_semantic_korean_lines(ko_full, mode="horizon")
        ko_h1_inner = "<br>".join(f'<span class="ed-kw">{esc(ln)}</span>' for ln in ko_lines if str(ln).strip())
        en_h1_inner = prevent_orphan_korean_chunks(en_full)
        cur_inner = ko_h1_inner if lang == "ko" else en_h1_inner
        sub_line = ""
        if en_full and en_full != ko_full:
            sub_line = f'<p class="ed-hz-en-sub">{render_bi({"ko": en_full, "en": ko_full}, lang)}</p>'
        hz_h1 = (
            f'<h1 class="ed-h1 ed-hz-h1" aria-label="{esc(ko_full if lang == "ko" else en_full)}" '
            f'data-aria-ko="{esc(ko_full)}" data-aria-en="{esc(en_full)}">'
            f'<span class="ed-h1-main" data-html-ko="{esc(ko_h1_inner)}" data-html-en="{esc(en_h1_inner)}">{cur_inner}</span>'
            f"</h1>{sub_line}"
        )
        am_cap = (plan.get("artwork_manifest") or {}).get("caption") or {}
        cap_html = (
            f'<figcaption class="ed-hz-caption">{render_bi(am_cap, lang)}</figcaption>'
            if (tx(am_cap, "ko") or tx(am_cap, "en"))
            else ""
        )
        return f"""
        <section class="ed-cover ed-cover-horizon" aria-label="행사 표지" data-editorial-composition="horizon-plate" style="--ed-cover-ground:{esc(ground)};">
          {masthead}
          <div class="ed-hz-stage-outer">
            <div class="ed-hz-stage">
              <div class="ed-hz-copy">
                {kicker_html}
                {hz_h1}
                <div class="ed-hz-meta">
                  <div class="ed-hz-when">{render_bi(date_obj, lang)} <span class="ed-fact-tz">{esc(tz)}</span></div>
                  <div class="ed-hz-where">{render_bi(venue_obj, lang)} {copy_btn_html}</div>
                </div>
                <div class="ed-hz-actions">{cta_html}</div>
              </div>
              <figure class="ed-hz-figure" id="ed-motion-anchor-band">
                {pic_html}
                {cap_html}
              </figure>
            </div>
          </div>
        </section>"""

    # 3-C) v4.3 math-broadsheet (정수론 학술지 광폭 명조 문장 + 우측 기준선 연도 + 수학 검산 포드 원 동판화 + 수평 기준선 연장)
    if comp == "math-broadsheet":
        masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=False)
        cta_html = _render_primary_cta_html(reg_state, lang, variant="broadsheet")
        host_obj = (data or {}).get("host")
        host_html = (
            f'<p class="ed-mb-host">{render_bi(host_obj, lang)}</p>'
            if (isinstance(host_obj, dict) and (host_obj.get("ko") or host_obj.get("en")))
            else ""
        )
        am_cap = (plan.get("artwork_manifest") or {}).get("caption") or plan.get("illustration_caption") or {}
        cap_html = (
            f'<figcaption class="ed-mb-caption">{render_bi(am_cap, lang)}</figcaption>'
            if (tx(am_cap, "ko") or tx(am_cap, "en"))
            else ""
        )
        desk_svg = plan.get("math_svg_desktop") or ""
        mob_svg = plan.get("math_svg_mobile") or ""
        return f"""
        <section class="ed-cover ed-cover-math-broadsheet" aria-label="행사 표지" data-editorial-composition="math-broadsheet">
          {masthead}
          <div class="ed-grid-wrap ed-mb-wrap">
            <div class="ed-mb-title-header">
              {host_html}
              {h1_block}
            </div>
            <figure class="ed-mb-plate-figure" id="ed-motion-anchor-band">
              <div class="ed-mb-svg-stage" role="img" aria-label="{esc(tx(am_cap, lang) or tx(data.get('title'), lang))}">
                {desk_svg}
                {mob_svg}
              </div>
              {cap_html}
            </figure>
            <div class="ed-mb-datum-bar">
              <div class="ed-mb-datum-facts">
                <div class="ed-mb-fact-item">
                  <span class="ed-mb-fact-k">{render_bi({"ko": "일정 요약", "en": "Dates"}, lang)}</span>
                  <span class="ed-mb-fact-v">{render_bi(date_obj, lang)} <span class="ed-fact-tz">{esc(tz)}</span></span>
                </div>
                <div class="ed-mb-fact-item">
                  <span class="ed-mb-fact-k">{render_bi({"ko": "장소", "en": "Venue"}, lang)}</span>
                  <span class="ed-mb-fact-v">{render_bi(venue_obj, lang)} {copy_btn_html}</span>
                </div>
              </div>
              <div class="ed-mb-datum-cta">{cta_html}</div>
            </div>
          </div>
        </section>"""

    # 4) v4.2 illustrated-plate (사진 없이 학회 주제·세션 분석으로 제작한 순수 벡터 대표 도판 + 표지-본문 경계 연결선)
    if comp == "illustrated-plate" and plan.get("illustration_hero_svg"):
        masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=False)
        cta_html = _render_primary_cta_html(reg_state, lang, variant="editorial")
        host_obj = (data or {}).get("host")
        host_html = (
            f'<p class="ed-illust-host">{render_bi(host_obj, lang)}</p>'
            if (isinstance(host_obj, dict) and (host_obj.get("ko") or host_obj.get("en")))
            else ""
        )
        cap_obj = plan.get("illustration_caption") or {}
        cap_html = (
            f'<figcaption class="ed-illust-caption">{render_bi(cap_obj, lang)}</figcaption>'
            if (cap_obj.get("ko") or cap_obj.get("en"))
            else ""
        )
        bridge_svg = plan.get("illustration_bridge_svg") or ""
        return f"""
        {masthead}
        <section class="ed-cover ed-cover-illustrated" aria-label="행사 표지" data-illustration-grammar="{esc(plan['illustration_grammar'])}">
          <div class="ed-grid-wrap ed-illust-canvas">
            <div class="ed-illust-copy">
              {host_html}
              {h1_block}
              <div class="ed-illust-facts">
                <div class="ed-illust-fact-row">
                  <span class="ed-mono-k">{render_bi({"ko": "일시", "en": "Dates"}, lang)}</span>
                  <span class="ed-mono-v">{render_bi(date_obj, lang)} <span class="ed-fact-tz">{esc(tz)}</span></span>
                </div>
                <div class="ed-illust-fact-row">
                  <span class="ed-mono-k">{render_bi({"ko": "장소", "en": "Venue"}, lang)}</span>
                  <span class="ed-mono-v">{render_bi(venue_obj, lang)} {copy_btn_html}</span>
                </div>
              </div>
              <div class="ed-illust-actions">{cta_html}</div>
            </div>
            <figure class="ed-illust-plate-wrap" id="ed-motion-anchor-illust">
              <div class="ed-illust-svg-frame" role="img" aria-label="{esc(tx(cap_obj, lang) or tx(data.get('title'), lang))}">
                {plan['illustration_hero_svg']}
              </div>
              {cap_html}
            </figure>
          </div>
          <div class="ed-grid-wrap ed-illust-bridge-wrap" aria-hidden="true">
            {bridge_svg}
          </div>
        </section>"""

    # 5) monograph-ledger (사진 없음 · 공개 배포 활자 대체본 · 연속 강연 · 장문 제목 표지)
    masthead = _render_masthead_html(data, plan, reg_state, lang, dark_mode=False)
    cta_html = _render_primary_cta_html(reg_state, lang, variant="editorial")
    program = [p for p in ((data or {}).get("program") or []) if isinstance(p, dict)]
    day_ledger_rows = []
    for idx, day in enumerate(program[:6]):
        d_iso = str(day.get("date") or "").strip()
        d_short = d_iso[5:].replace("-", ".") if len(d_iso) == 10 else f"0{idx + 1}"
        lbl_obj = day.get("label") or {"ko": d_iso, "en": d_iso}
        items = [it for it in (day.get("items") or []) if isinstance(it, dict)]
        times = [str(it.get("time") or "").strip() for it in items if str(it.get("time") or "").strip()]
        span_txt = ""
        if times:
            first_start = re.split(r"[–\-~]", times[0])[0].strip()
            last_parts = re.split(r"[–\-~]", times[-1])
            last_end = last_parts[-1].strip() if len(last_parts) > 1 else last_parts[0].strip()
            span_txt = f"{first_start}–{last_end}" if (first_start and last_end and first_start != last_end) else first_start
        day_ledger_rows.append(
            f'<a href="#day-panel-{idx}" class="ed-ledger-day" data-jump-day="{idx}">'
            f'<span class="ed-ledger-num">{esc(d_short)}</span>'
            f'<span class="ed-ledger-lbl">{render_bi(lbl_obj, lang)}</span>'
            f'<span class="ed-ledger-hrs">{esc(span_txt)}</span>'
            f"</a>"
        )
    ledger_html = "".join(day_ledger_rows)
    host_obj = (data or {}).get("host")
    host_line = f'<p class="ed-monograph-host">{render_bi(host_obj, lang)}</p>' if (isinstance(host_obj, dict) and (host_obj.get("ko") or host_obj.get("en"))) else ""

    return f"""
    {masthead}
    <section class="ed-cover ed-cover-monograph" aria-label="행사 표지">
      <div class="ed-grid-wrap">
        <div class="ed-monograph-top">
          {host_line}
          {h1_block}
        </div>
        <div class="ed-monograph-columns">
          <div class="ed-monograph-facts">
            <div class="ed-mono-row">
              <span class="ed-mono-k">{render_bi({"ko": "일시", "en": "Schedule"}, lang)}</span>
              <span class="ed-mono-v">{render_bi(date_obj, lang)} <span class="ed-fact-tz">{esc(tz)}</span></span>
            </div>
            <div class="ed-mono-row">
              <span class="ed-mono-k">{render_bi({"ko": "장소", "en": "Location"}, lang)}</span>
              <span class="ed-mono-v">{render_bi(venue_obj, lang)} {copy_btn_html}</span>
            </div>
            <div class="ed-mono-actions">{cta_html}</div>
          </div>
          <div class="ed-monograph-index" aria-label="일자별 구성 요약">
            {ledger_html}
          </div>
        </div>
        <div class="ed-window-datum-rail is-ledger" id="ed-motion-anchor-ledger" aria-hidden="true">
          <span class="ed-motion-intro-tick"></span>
          <span class="ed-motion-scroll-rule"></span>
        </div>
      </div>
    </section>"""


def _render_notices_strip_html(data, lang="ko"):
    """5절 표 3행: 중요한 최신 변경 한 건과 일시를 한 줄로 먼저 보여 주고, 나머지는 접힌 날짜순 목록으로 두어 프로그램을 밀지 않는다."""
    notices = [n for n in ((data or {}).get("notices") or []) if isinstance(n, dict) and (tx(n.get("text"), "ko") or tx(n.get("text"), "en"))]
    if not notices:
        return ""
    notices_sorted = sorted(notices, key=lambda x: str(x.get("date") or ""), reverse=True)
    top = notices_sorted[0]
    top_date = str(top.get("date") or "").strip()
    rest = notices_sorted[1:]

    more_html = ""
    if rest:
        items_li = "".join(
            f'<li><time datetime="{esc(n.get("date") or "")}">{esc(n.get("date") or "")}</time>'
            f'<span>{render_bi(n.get("text"), lang)}</span></li>'
            for n in rest
        )
        more_lbl = {"ko": f"이전 공지 {len(rest)}건 더 보기", "en": f"{len(rest)} earlier notice(s)"}
        more_html = (
            f'<details class="ed-notice-more">'
            f"<summary>{render_bi(more_lbl, lang)}</summary>"
            f'<ul class="ed-notice-list">{items_li}</ul>'
            f"</details>"
        )

    return f"""
    <section class="ed-notice-strip" aria-label="공지사항">
      <div class="ed-grid-wrap ed-notice-inner">
        <div class="ed-notice-lead">
          <span class="ed-notice-tag">{render_bi({"ko": "공지", "en": "Notice"}, lang)}</span>
          {f'<time class="ed-notice-date" datetime="{esc(top_date)}">{esc(top_date)}</time>' if top_date else ""}
          <p class="ed-notice-text">{render_bi(top.get("text"), lang)}</p>
        </div>
        {more_html}
      </div>
    </section>"""


def _build_speaker_session_map(data):
    """연사 ID -> 해당 연사가 발표하는 세션 목록을 매핑해 양방향 이동(연사 <-> 세션)을 만든다."""
    program = [p for p in ((data or {}).get("program") or []) if isinstance(p, dict)]
    spk_sessions = {}
    for d_idx, day in enumerate(program):
        d_date = str(day.get("date") or "").strip()
        d_lbl = day.get("label") or {"ko": d_date, "en": d_date}
        for i_idx, it in enumerate(day.get("items") or []):
            if not isinstance(it, dict):
                continue
            talk_id = f"talk-d{d_idx + 1}-{i_idx + 1}"
            sid = str(it.get("speaker_id") or "").strip()
            if sid:
                spk_sessions.setdefault(sid, []).append({
                    "day_idx": d_idx,
                    "item_idx": i_idx,
                    "talk_id": talk_id,
                    "abs_id": f"abs-{talk_id}",
                    "date": d_date,
                    "day_label": d_lbl,
                    "time": str(it.get("time") or "").strip(),
                    "item_title": it.get("title"),
                })
    return spk_sessions


def _render_program_and_speakers_html(data, plan, lang="ko", has_static_ics=False):
    program = [p for p in ((data or {}).get("program") or []) if isinstance(p, dict)]
    speakers = [s for s in ((data or {}).get("speakers") or []) if isinstance(s, dict) and tx(s.get("name"), "ko")]
    spk_by_id = {str(s.get("id")): s for s in speakers if s.get("id")}
    spk_sessions = _build_speaker_session_map(data)
    default_room = ((data or {}).get("venue") or {}).get("room")
    tz = plan["timezone_label"]
    body_mode = plan["body_mode"]

    ics_link = ""
    if has_static_ics:
        ics_link = (
            f'<a href="assets/conference.ics" download class="ed-util-link">'
            f'{render_bi({"ko": "캘린더(.ics) 저장", "en": "Download .ics"}, lang)}</a>'
        )

    # 대규모 학술대회 역할 메뉴 바 (congress-roles)
    role_bar = ""
    if body_mode == "congress-roles":
        tracks = []
        for day in program:
            for it in (day.get("items") or []):
                if isinstance(it, dict) and tx(it.get("track"), "ko"):
                    tk = tx(it.get("track"), "ko")
                    if tk not in [x[0] for x in tracks]:
                        tracks.append((tk, it.get("track")))
        track_btns = ""
        if tracks:
            btns = [
                f'<button type="button" class="ed-track-chip is-active" data-filter-track="all">'
                f'{render_bi({"ko": "전체 트랙", "en": "All Tracks"}, lang)}</button>'
            ]
            for tk_id, tk_obj in tracks:
                btns.append(
                    f'<button type="button" class="ed-track-chip" data-filter-track="{esc(tk_id)}">'
                    f"{render_bi(tk_obj, lang)}</button>"
                )
            track_btns = f'<div class="ed-track-bar" role="group" aria-label="트랙 필터">{"".join(btns)}</div>'
        role_bar = track_btns

    # 다인 심포지엄(symposium-2col)일 때는 초청 연사 2열 명단을 일정 바로 위에 전면 배치
    speakers_html = _render_speakers_section_html(data, speakers, spk_sessions, lang)

    # 워크숍·소규모 모임 준비물/참여 안내 블록 (workshop-compact 또는 workshop_prep 데이터가 있을 때 상단 배치)
    prep_raw = (data or {}).get("workshop_prep") or (((data or {}).get("editorial_design") or {}).get("workshop_prep") if isinstance((data or {}).get("editorial_design"), dict) else None)
    prep_block_html = ""
    if isinstance(prep_raw, dict) and any(prep_raw.get(k) for k in ("bring", "capacity", "participation", "note")):
        p_cards = []
        for pk, plbl in (
            ("bring", {"ko": "준비물 · 사전 설치", "en": "What to Bring & Setup"}),
            ("participation", {"ko": "참여 방식", "en": "How to Participate"}),
            ("capacity", {"ko": "정원 · 대상", "en": "Capacity & Audience"}),
            ("note", {"ko": "현장 유의사항", "en": "Workshop Notes"}),
        ):
            pv = prep_raw.get(pk)
            if isinstance(pv, dict) and (tx(pv, "ko") or tx(pv, "en")):
                p_cards.append(f'<div class="ed-prep-item"><span class="ed-prep-k">{render_bi(plbl, lang)}</span><div class="ed-prep-v">{render_bi(pv, lang)}</div></div>')
            elif isinstance(pv, str) and pv.strip():
                p_cards.append(f'<div class="ed-prep-item"><span class="ed-prep-k">{render_bi(plbl, lang)}</span><div class="ed-prep-v">{esc(pv.strip())}</div></div>')
        if p_cards:
            prep_block_html = f"""
            <section class="ed-section ed-prep-section" id="workshop-prep" aria-label="워크숍 준비사항">
              <div class="ed-grid-wrap">
                <div class="ed-prep-box">
                  <h2 class="ed-prep-h2">{render_bi({"ko": "참여 및 준비사항 안내", "en": "Preparation & Participation"}, lang)}</h2>
                  <div class="ed-prep-grid">{"".join(p_cards)}</div>
                </div>
              </div>
            </section>"""

    # 1인 단일 강연 (single-lecture): 날짜 탭·필터 없이 연사 소개·강연 제목·일시/장소·초록 본문을 한 호흡으로 조판
    if body_mode == "single-lecture":
        sp0 = speakers[0] if speakers else {}
        first_talk = None
        for dy in program:
            for it in (dy.get("items") or []):
                if isinstance(it, dict) and str(it.get("kind") or "talk") == "talk":
                    first_talk = (dy, it)
                    break
            if first_talk:
                break
        dy0, it0 = first_talk if first_talk else ((program[0] if program else {}), {})
        t_obj0 = (sp0.get("title") if (sp0 and isinstance(sp0.get("title"), dict) and (tx(sp0["title"], "ko") or tx(sp0["title"], "en"))) else None) or it0.get("title") or (data or {}).get("subtitle") or {"ko": "초청 강연", "en": "Invited Lecture"}
        abs_obj0 = it0.get("abstract") or (sp0.get("abstract") if sp0 else None) or (data or {}).get("about")
        tm0 = str(it0.get("time") or "").strip()
        rm0 = it0.get("room") if (isinstance(it0.get("room"), dict) and (tx(it0.get("room"), "ko") or tx(it0.get("room"), "en"))) else default_room
        slides0 = it0.get("slides") or (sp0.get("slides") if sp0 else "")
        slide_btn0 = f'<a href="{esc(slides0)}" class="ed-slide-link">{render_bi({"ko": "발표자료 내려받기 (PDF)", "en": "Download Slides (PDF)"}, lang)}</a>' if isinstance(slides0, str) and slides0.strip() else ""
        spk_card0 = ""
        if sp0:
            aff0 = sp0.get("affiliation")
            aff_h0 = f'<div class="ed-solo-aff">{render_bi(aff0, lang)}</div>' if (isinstance(aff0, dict) and (tx(aff0, "ko") or tx(aff0, "en"))) else ""
            spk_card0 = f"""
            <div class="ed-solo-speaker" id="speaker-{esc(sp0.get('id') or 'main')}">
              <span class="ed-solo-kicker">{render_bi({"ko": "연사", "en": "Speaker"}, lang)}</span>
              <h3 class="ed-solo-name">{render_bi(sp0.get("name"), lang)}</h3>
              {aff_h0}
            </div>"""
        meta_chips0 = []
        if tm0:
            meta_chips0.append(f'<span class="ed-solo-chip"><strong>{render_bi({"ko": "시간", "en": "Time"}, lang)}</strong> {esc(tm0)} ({esc(tz)})</span>')
        if isinstance(rm0, dict) and (tx(rm0, "ko") or tx(rm0, "en")):
            meta_chips0.append(f'<span class="ed-solo-chip"><strong>{render_bi({"ko": "강의실", "en": "Room"}, lang)}</strong> {render_bi(rm0, lang)}</span>')
        abs_html0 = (
            f'<div class="ed-solo-abstract"><h4>{render_bi({"ko": "강연 초록", "en": "Abstract"}, lang)}</h4><p>{render_bi(abs_obj0, lang, show_untranslated_badge=True)}</p></div>'
            if (isinstance(abs_obj0, dict) and (tx(abs_obj0, "ko") or tx(abs_obj0, "en")))
            else ""
        )
        return prep_block_html + f"""
        <section class="ed-section ed-program-section ed-solo-lecture-section" id="program" aria-labelledby="ed-prog-h2">
          <div class="ed-grid-wrap">
            <div class="ed-sec-header">
              <div>
                <h2 id="ed-prog-h2">{render_bi({"ko": "강연 소개 및 초록", "en": "Lecture & Abstract"}, lang)}</h2>
              </div>
              <div class="ed-sec-tools">{ics_link}</div>
            </div>
            <article class="ed-solo-card" id="talk-d1-1">
              {spk_card0}
              <div class="ed-solo-main">
                <h3 class="ed-solo-talk-title">{render_bi(t_obj0, lang, show_untranslated_badge=True)}</h3>
                {f'<div class="ed-solo-meta-row">{"".join(meta_chips0)}</div>' if meta_chips0 else ""}
                {abs_html0}
                {f'<div class="ed-detail-actions" style="margin-top:14px">{slide_btn0}</div>' if slide_btn0 else ""}
              </div>
            </article>
          </div>
        </section>"""

    # 1인 하루 집중 강연 (intensive-day): 연사 소개 1회 상단 고정 + 오전·오후 연속 강의 및 휴식 순서
    if body_mode == "intensive-day":
        sp0 = speakers[0] if speakers else {}
        spk_banner = ""
        if sp0:
            aff0 = sp0.get("affiliation")
            aff_h0 = f'<span class="ed-int-aff">{render_bi(aff0, lang)}</span>' if (isinstance(aff0, dict) and (tx(aff0, "ko") or tx(aff0, "en"))) else ""
            spk_banner = f"""
            <div class="ed-intensive-speaker" id="speaker-{esc(sp0.get('id') or 'main')}">
              <span class="ed-solo-kicker">{render_bi({"ko": "강연자 (전 강의 진행)", "en": "Lecturer"}, lang)}</span>
              <div class="ed-int-who"><strong>{render_bi(sp0.get("name"), lang)}</strong> {aff_h0}</div>
            </div>"""
        lec_rows = []
        lec_no = 0
        items_int = (program[0].get("items") or []) if program else []
        for idx_i, it in enumerate(items_int):
            if not isinstance(it, dict):
                continue
            kd = str(it.get("kind") or "talk").strip().lower()
            tm_i = str(it.get("time") or "").strip()
            t_i = it.get("title") or {"ko": "강의", "en": "Lecture"}
            talk_id = f"talk-d1-{idx_i + 1}"
            abs_id = f"abs-{talk_id}"
            if kd == "talk":
                lec_no += 1
                abs_i = it.get("abstract")
                abs_d = (
                    f'<details class="ed-talk-details" id="{esc(abs_id)}"><summary>{render_bi({"ko": "강의 요지 · 자료", "en": "Outline & Notes"}, lang)}</summary><div class="ed-talk-details-body"><p class="ed-abs-text">{render_bi(abs_i, lang)}</p></div></details>'
                    if (isinstance(abs_i, dict) and (tx(abs_i, "ko") or tx(abs_i, "en")))
                    else ""
                )
                lec_rows.append(f"""
                <div class="ed-int-row is-lecture" id="{esc(talk_id)}">
                  <div class="ed-int-time"><span class="ed-int-ord">{render_bi({"ko": f"제{lec_no}강", "en": f"Part {lec_no}"}, lang)}</span><span>{esc(tm_i)}</span></div>
                  <div class="ed-int-body"><h3>{render_bi(t_i, lang)}</h3>{abs_d}</div>
                </div>""")
            else:
                lec_rows.append(f"""
                <div class="ed-int-row is-break" id="{esc(talk_id)}">
                  <div class="ed-int-time"><span>{esc(tm_i)}</span></div>
                  <div class="ed-int-body"><span>{render_bi(t_i, lang)}</span></div>
                </div>""")
        return prep_block_html + f"""
        <section class="ed-section ed-program-section" id="program" aria-labelledby="ed-prog-h2">
          <div class="ed-grid-wrap">
            <div class="ed-sec-header">
              <div>
                <h2 id="ed-prog-h2">{render_bi({"ko": "집중 강연 시간표", "en": "Intensive Lecture Schedule"}, lang)}</h2>
                <p class="ed-sec-meta">{render_bi({"ko": f"오전·오후 연속 강의 ({tz})", "en": f"Full-day intensive sessions ({tz})"}, lang)}</p>
              </div>
              <div class="ed-sec-tools">{ics_link}</div>
            </div>
            {spk_banner}
            <div class="ed-int-list">{"".join(lec_rows)}</div>
          </div>
        </section>"""

    # 소수 균등 강연 시리즈(series-axis)일 때 회차 선택 필터 + 2×2 / 고정 기준선 회차 원장으로 조판
    if body_mode == "series-axis":
        cards = []
        seq_no = 0
        for d_idx, day in enumerate(program):
            d_date = str(day.get("date") or "").strip()
            d_lbl = day.get("label") or {"ko": d_date, "en": d_date}
            for i_idx, it in enumerate(day.get("items") or []):
                if not isinstance(it, dict) or (it.get("kind") or "talk") != "talk":
                    continue
                seq_no += 1
                talk_id = f"talk-d{d_idx + 1}-{i_idx + 1}"
                abs_id = f"abs-{talk_id}"
                sid = str(it.get("speaker_id") or "").strip()
                sp = spk_by_id.get(sid) or {}
                sp_name = sp.get("name") if sp else it.get("speaker")
                sp_aff = sp.get("affiliation") if sp else None
                t_obj = it.get("title")
                if sp and isinstance(sp.get("title"), dict) and (tx(sp["title"], "ko") or tx(sp["title"], "en")):
                    if tx(t_obj, "ko") in ("", "강연", "발표", "특강", "초청강연", "세미나") and tx(t_obj, "en") in ("", "Talk", "Lecture", "Invited Talk", "Plenary", "Seminar"):
                        t_obj = sp["title"]
                abs_obj = it.get("abstract") or (sp.get("abstract") if sp else None)
                abs_drawer = ""
                if isinstance(abs_obj, dict) and (tx(abs_obj, "ko") or tx(abs_obj, "en")):
                    abs_drawer = (
                        f'<details class="ed-abs-details" id="{esc(abs_id)}">'
                        f'<summary>{render_bi({"ko": "초록 및 공유 주소", "en": "Abstract & Permalink"}, lang)}</summary>'
                        f'<div class="ed-abs-body"><p>{render_bi(abs_obj, lang, show_untranslated_badge=True)}</p>'
                        f'<button type="button" class="ed-permalink-btn" data-share-hash="#{esc(abs_id)}">'
                        f'{render_bi({"ko": "이 강연 주소 복사", "en": "Copy talk link"}, lang)}</button></div>'
                        f"</details>"
                    )
                spk_jump = ""
                if sid:
                    spk_jump = (
                        f'<a href="#speaker-{esc(sid)}" class="ed-spk-ref" data-from-talk="{esc(talk_id)}">'
                        f"{render_bi(sp_name, lang)}</a>"
                    )
                elif sp_name:
                    spk_jump = f'<span class="ed-spk-plain">{render_bi(sp_name, lang)}</span>'
                aff_span = f'<span class="ed-spk-aff">{render_bi(sp_aff, lang)}</span>' if sp_aff else ""
                cards.append(f"""
                <article class="ed-series-item" id="{esc(talk_id)}" data-series-seq="{seq_no}">
                  <div class="ed-series-head">
                    <span class="ed-series-ord">{render_bi({"ko": f"제{seq_no}강", "en": f"Lecture {seq_no}"}, lang)}</span>
                    <span class="ed-series-when">{render_bi(d_lbl, lang)} · {esc(it.get("time") or "")}</span>
                  </div>
                  <h3 class="ed-series-title">{render_bi(t_obj, lang, show_untranslated_badge=True)}</h3>
                  <div class="ed-series-who">{spk_jump} {aff_span}</div>
                  {abs_drawer}
                </article>""")
        prog_sec = f"""
        <section class="ed-section ed-program-section" id="program" aria-labelledby="ed-prog-h2">
          <div class="ed-grid-wrap">
            <div class="ed-sec-header">
              <div>
                <h2 id="ed-prog-h2">{render_bi({"ko": "강연 시리즈 일정", "en": "Lecture Series Schedule"}, lang)}</h2>
                <p class="ed-sec-meta">{render_bi({"ko": f"모든 시각은 {tz} 기준입니다.", "en": f"All times are in {tz}."}, lang)}</p>
              </div>
              <div class="ed-sec-tools">{ics_link}</div>
            </div>
            {f'<div class="ed-track-bar ed-series-filter" role="group" aria-label="회차 선택"><button type="button" class="ed-track-chip is-active" data-filter-series="all">{render_bi({"ko": "전체 회차", "en": "All Sessions"}, lang)}</button>' + "".join(f'<button type="button" class="ed-track-chip" data-filter-series="{idx_c + 1}">{render_bi({"ko": f"{idx_c + 1}회차", "en": f"Session {idx_c + 1}"}, lang)}</button>' for idx_c in range(len(cards))) + '</div>' if len(cards) >= 2 else ""}
            <div class="ed-series-grid">{"".join(cards)}</div>
          </div>
        </section>"""
        return prog_sec + speakers_html

    # 표준 다일 시간표 (timetable / symposium-2col / congress-roles)
    day_tabs = []
    day_panels = []
    for d_idx, day in enumerate(program):
        d_date = str(day.get("date") or "").strip()
        lbl_obj = day.get("label") or {"ko": d_date, "en": d_date}
        lbl_ko = tx(lbl_obj, "ko")
        is_pre = ("사전" in lbl_ko) or ("pre-event" in tx(lbl_obj, "en").lower())
        active_cls = "is-active" if d_idx == 0 else ""

        day_tabs.append(
            f'<button type="button" role="tab" class="ed-day-tab {active_cls}" '
            f'id="day-tab-{d_idx}" aria-controls="day-panel-{d_idx}" '
            f'aria-selected="{"true" if d_idx == 0 else "false"}" data-day-idx="{d_idx}" data-day-date="{esc(d_date)}">'
            f"{render_bi(lbl_obj, lang)}"
            f'</button>'
        )

        note_obj = day.get("note")
        day_note_html = ""
        if isinstance(note_obj, dict) and (tx(note_obj, "ko") or tx(note_obj, "en")):
            day_note_html = f'<p class="ed-day-note">{render_bi(note_obj, lang)}</p>'

        rows_html = []
        sess_seq_counter = 0
        for i_idx, it in enumerate(day.get("items") or []):
            if not isinstance(it, dict):
                continue
            kind = str(it.get("kind") or "talk").strip()
            talk_id = f"talk-d{d_idx + 1}-{i_idx + 1}"
            abs_id = f"abs-{talk_id}"
            tm_raw = str(it.get("time") or "").strip()

            # v4.2 주제 세션 / 부(Part) 헤더 행: 번호 -> 픽토그램(aria-hidden) -> 전체 세션명 -> 시간 (좁은 화면에서 시간 줄바꿈)
            if kind.lower() in ("session", "part") or bool(it.get("is_session_header")):
                is_non_them = TI.is_non_thematic_item(it)
                sid_hdr = TI._stable_session_id(it.get("session_id") or it.get("id"), it.get("title"), i_idx + 1)
                t_hdr_obj = it.get("title") or {"ko": "", "en": ""}
                code_obj = it.get("code")
                if not is_non_them:
                    sess_seq_counter += 1
                if isinstance(code_obj, dict) and (tx(code_obj, "ko") or tx(code_obj, "en")):
                    ord_html = f'<span class="ed-sess-ord">{render_bi(code_obj, lang)}</span>'
                elif isinstance(code_obj, str) and code_obj.strip():
                    ord_html = f'<span class="ed-sess-ord">{esc(code_obj.strip())}</span>'
                elif not is_non_them:
                    ord_lbl = (
                        {"ko": f"제{sess_seq_counter}부", "en": f"Part {sess_seq_counter}"}
                        if kind.lower() == "part"
                        else {"ko": f"{sess_seq_counter:02d}", "en": f"{sess_seq_counter:02d}"}
                    )
                    ord_html = f'<span class="ed-sess-ord">{render_bi(ord_lbl, lang)}</span>'
                else:
                    ord_html = ""

                picto_24 = ""
                if (not is_non_them) and plan.get("session_pictograms_enabled"):
                    raw_p24 = (plan.get("session_pictograms_24") or {}).get(sid_hdr) or ""
                    if raw_p24:
                        picto_24 = f'<span class="ed-sess-picto" aria-hidden="true">{raw_p24}</span>'

                sess_note = it.get("note") or it.get("summary")
                sess_note_html = (
                    f'<p class="ed-sess-summary">{render_bi(sess_note, lang)}</p>'
                    if isinstance(sess_note, dict) and (tx(sess_note, "ko") or tx(sess_note, "en"))
                    else ""
                )
                time_hdr_html = f'<span class="ed-sess-time">{esc(tm_raw)}</span>' if tm_raw else ""
                # narrative-parts (민속문화 등 부 중심 인문 단행본): 상모 리본 사각 분해와 이어지는 남색 사각 인장 부 번호(반복 아이콘 생략)
                if body_mode == "narrative-parts" and not is_non_them:
                    picto_24 = ""
                    if ord_html:
                        ord_html = ord_html.replace('class="ed-sess-ord"', 'class="ed-sess-ord is-woodblock-seal"')
                # title-axis-schedule (우주 워크숍 등 기술 세션): 주홍색 원호(vermilion arc)를 세션 번호의 작은 강조에만 이어 감!
                elif body_mode == "title-axis-schedule" and not is_non_them and ord_html:
                    arc_svg = (
                        '<svg class="ed-vermilion-arc-mark" viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">'
                        '<path d="M 4.5 19.5 A 11.2 11.2 0 1 1 22.8 8.2" fill="none" stroke="#D9481E" stroke-width="2.1" stroke-linecap="round"/>'
                        '</svg>'
                    )
                    ord_html = ord_html.replace('<span class="ed-sess-ord">', f'<span class="ed-sess-ord is-vermilion-arc">{arc_svg}')

                cls_non = " is-non-thematic-header" if is_non_them else ""
                cls_bm = f" is-bm-{esc(body_mode)}"
                rows_html.append(f"""
                <div class="ed-sched-session-head{cls_non}{cls_bm}" id="session-{esc(sid_hdr)}" data-session-id="{esc(sid_hdr)}" role="listitem">
                  <div class="ed-sess-head-main">
                    {ord_html}
                    {picto_24}
                    <h4 class="ed-sess-title">{render_bi(t_hdr_obj, lang, show_untranslated_badge=True)}</h4>
                    {time_hdr_html}
                  </div>
                  {sess_note_html}
                </div>""")
                continue
            tm_html = (
                f'<span class="ed-time-val">{esc(tm_raw)}</span>'
                if tm_raw
                else f'<span class="ed-time-tba">{render_bi({"ko": "시간 추후 안내", "en": "Time TBA"}, lang)}</span>'
            )

            sid = str(it.get("speaker_id") or "").strip()
            sp = spk_by_id.get(sid) or {}
            t_obj = it.get("title") or {"ko": "", "en": ""}
            t_ko_raw = tx(t_obj, "ko")
            t_en_raw = tx(t_obj, "en")

            # speakers[id].title 에 확정 제목이 있고 program item 에는 '강연'/'Talk' 일반명만 적힌 경우 확정 강연 제목을 표시
            sp_title = sp.get("title") if isinstance(sp.get("title"), dict) else None
            has_sp_specific_title = bool(sp_title and (tx(sp_title, "ko") or tx(sp_title, "en")))
            is_generic_talk_word = t_ko_raw in ("강연", "발표", "초청강연") and t_en_raw in ("", "Talk", "Invited Talk")
            if has_sp_specific_title and is_generic_talk_word:
                display_title_obj = sp_title
                title_is_tba = False
            elif kind == "talk" and is_generic_talk_word and sid:
                display_title_obj = {"ko": "강연 (제목 추후 공지)", "en": "Talk (Title to be announced)"}
                title_is_tba = True
            else:
                display_title_obj = t_obj
                title_is_tba = False

            # 발표자 및 소속 구성
            who_html = ""
            if sp:
                aff_obj = sp.get("affiliation")
                aff_html = f' <span class="ed-row-aff">{render_bi(aff_obj, lang)}</span>' if (isinstance(aff_obj, dict) and (tx(aff_obj, "ko") or tx(aff_obj, "en"))) else ""
                who_html = (
                    f'<a href="#speaker-{esc(sid)}" class="ed-row-speaker" data-from-talk="{esc(talk_id)}">'
                    f'{render_bi(sp.get("name"), lang)}</a>{aff_html}'
                )
            else:
                inline_spk = it.get("speaker")
                if isinstance(inline_spk, dict) and (tx(inline_spk, "ko") or tx(inline_spk, "en")):
                    who_html = f'<span class="ed-row-speaker-inline">{render_bi(inline_spk, lang)}</span>'

            room_obj = it.get("room") if (isinstance(it.get("room"), dict) and (tx(it.get("room"), "ko") or tx(it.get("room"), "en"))) else default_room
            room_chip = ""
            if kind == "talk" and isinstance(room_obj, dict) and (tx(room_obj, "ko") or tx(room_obj, "en")):
                room_chip = f'<span class="ed-row-room">{render_bi(room_obj, lang)}</span>'

            track_val = tx(it.get("track"), "ko")
            track_chip = ""
            if track_val:
                track_chip = f'<span class="ed-row-track">{render_bi(it.get("track"), lang)}</span>'

            it_note = it.get("note")
            note_inline = ""
            if isinstance(it_note, dict) and (tx(it_note, "ko") or tx(it_note, "en")):
                note_inline = f'<p class="ed-row-note">{render_bi(it_note, lang)}</p>'

            # 초록 / 상세 / 공유 링크 서랍
            abs_obj = it.get("abstract") if (isinstance(it.get("abstract"), dict) and (tx(it.get("abstract"), "ko") or tx(it.get("abstract"), "en"))) else (sp.get("abstract") if sp else None)
            has_abs = bool(isinstance(abs_obj, dict) and (tx(abs_obj, "ko") or tx(abs_obj, "en")))
            slides = it.get("slides") or (sp.get("slides") if sp else None)
            slides_html = ""
            if isinstance(slides, str) and slides.strip():
                slides_html = f'<a href="{esc(slides)}" class="ed-slide-link">{render_bi({"ko": "발표자료 PDF", "en": "Slides (PDF)"}, lang)}</a>'
            elif isinstance(slides, list):
                s_links = []
                for sl in slides:
                    if isinstance(sl, dict) and sl.get("url"):
                        lbl = sl.get("label") or {"ko": "자료", "en": "File"}
                        s_links.append(f'<a href="{esc(sl["url"])}" class="ed-slide-link">{render_bi(lbl, lang)}</a>')
                slides_html = " ".join(s_links)

            detail_drawer = ""
            if kind == "talk" and (has_abs or slides_html or sid):
                abs_p = (
                    f'<p class="ed-abs-text">{render_bi(abs_obj, lang, show_untranslated_badge=True)}</p>'
                    if has_abs
                    else f'<p class="ed-abs-pending">{render_bi({"ko": "초록은 추후 게시됩니다.", "en": "Abstract will be posted once available."}, lang)}</p>'
                )
                to_spk = (
                    f'<a href="#speaker-{esc(sid)}" class="ed-detail-link" data-from-talk="{esc(talk_id)}">'
                    f'{render_bi({"ko": "연사 정보·다른 발표 보기 →", "en": "Speaker profile & talks →"}, lang)}</a>'
                    if sid
                    else ""
                )
                sum_lbl = {"ko": "초록 · 링크", "en": "Abstract · Link"} if has_abs else {"ko": "발표 링크 · 상세", "en": "Permalink · Info"}
                detail_drawer = (
                    f'<details class="ed-talk-details" id="{esc(abs_id)}">'
                    f"<summary>{render_bi(sum_lbl, lang)}</summary>"
                    f'<div class="ed-talk-details-body">'
                    f"{abs_p}"
                    f'<div class="ed-detail-actions">'
                    f"{slides_html}"
                    f"{to_spk}"
                    f'<button type="button" class="ed-permalink-btn" data-share-hash="#{esc(abs_id)}">'
                    f'{render_bi({"ko": "공유 주소 복사", "en": "Copy permalink"}, lang)}</button>'
                    f"</div></div></details>"
                )

            disp_ko_check = tx(display_title_obj, "ko")
            disp_en_check = tx(display_title_obj, "en").lower()
            is_discussion_item = (
                kind.lower() in ("discussion", "panel", "debate", "roundtable")
                or bool(re.search(r"(종합\s*토론|지정\s*토론|패널\s*토론|라운드테이블|전체\s*토론|^토론)", disp_ko_check))
                or bool(re.search(r"(panel\s*discussion|general\s*discussion|roundtable|debate)", disp_en_check))
            )
            is_ceremony_or_break = TI.is_non_thematic_item(it) and not is_discussion_item
            role_cls = " is-role-discussion" if is_discussion_item else (" is-role-quiet" if is_ceremony_or_break else " is-role-presentation")
            row_kind_cls = f"is-kind-{esc(kind)}{role_cls}" + (" is-tba-title" if title_is_tba else "")

            disc_badge = ""
            if body_mode == "narrative-parts" and is_discussion_item:
                disc_badge = f'<span class="ed-disc-badge">{render_bi({"ko": "토론", "en": "Discussion"}, lang)}</span>'
            elif body_mode == "narrative-parts" and not is_ceremony_or_break and kind == "talk":
                disc_badge = f'<span class="ed-pres-badge">{render_bi({"ko": "발표", "en": "Paper"}, lang)}</span>'

            if body_mode == "title-axis-schedule":
                # 우주 워크숍 등: 넓은 화면에서 시간 → 강연명 → 연사 순서로 세 기준선을 먼저 잡는다!
                rows_html.append(f"""
                <div class="ed-sched-row is-title-axis {row_kind_cls}" id="{esc(talk_id)}" data-day-idx="{d_idx}" data-track="{esc(track_val or 'all')}">
                  <div class="ed-col-time">{tm_html}</div>
                  <div class="ed-col-topic">
                    <div class="ed-topic-head">
                      {track_chip}
                      <span class="ed-topic-title">{render_bi(display_title_obj, lang, show_untranslated_badge=True)}</span>
                      {room_chip}
                    </div>
                    {note_inline}
                    {detail_drawer}
                  </div>
                  <div class="ed-col-who">{who_html}</div>
                </div>""")
            elif body_mode == "narrative-parts":
                # 민속문화 등: 짙은 먹색 활자·넉넉한 행간·발표와 토론의 명확한 위계 구분
                who_block_np = f'<div class="ed-np-byline">{who_html} {room_chip}</div>' if (who_html or room_chip) else ""
                rows_html.append(f"""
                <div class="ed-sched-row is-narrative-row {row_kind_cls}" id="{esc(talk_id)}" data-day-idx="{d_idx}" data-track="{esc(track_val or 'all')}">
                  <div class="ed-col-time">{tm_html}</div>
                  <div class="ed-np-main">
                    <div class="ed-topic-head">
                      {disc_badge}
                      {track_chip}
                      <span class="ed-topic-title">{render_bi(display_title_obj, lang, show_untranslated_badge=True)}</span>
                    </div>
                    {who_block_np}
                    {note_inline}
                    {detail_drawer}
                  </div>
                </div>""")
            else:
                rows_html.append(f"""
                <div class="ed-sched-row {row_kind_cls}" id="{esc(talk_id)}" data-day-idx="{d_idx}" data-track="{esc(track_val or 'all')}">
                  <div class="ed-col-time">{tm_html}</div>
                  <div class="ed-col-who">{who_html}</div>
                  <div class="ed-col-topic">
                    <div class="ed-topic-head">
                      {track_chip}
                      <span class="ed-topic-title">{render_bi(display_title_obj, lang, show_untranslated_badge=True)}</span>
                      {room_chip}
                    </div>
                    {note_inline}
                    {detail_drawer}
                  </div>
                </div>""")

        pre_badge = (
            f'<span class="ed-day-kind is-pre">{render_bi({"ko": "사전행사", "en": "Pre-event"}, lang)}</span>'
            if is_pre
            else f'<span class="ed-day-kind is-main">{render_bi({"ko": "본행사", "en": "Main Conference"}, lang)}</span>'
        )
        show_day_hdr = (len(program) > 1) or (body_mode not in ("narrative-parts", "title-axis-schedule"))
        day_hdr_block = (
            f'<div class="ed-day-heading"><div class="ed-day-title-wrap">{pre_badge} <h3>{render_bi(lbl_obj, lang)}</h3></div><span class="ed-day-iso">{esc(d_date)}</span></div>'
            if show_day_hdr
            else ""
        )
        day_panels.append(f"""
        <div class="ed-day-panel {'is-active' if d_idx == 0 else ''}" id="day-panel-{d_idx}" role="tabpanel" aria-labelledby="day-tab-{d_idx}" data-day-panel="{d_idx}">
          {day_hdr_block}
          {day_note_html}
          {f'<div class="ed-axis-datum-head" aria-hidden="true"><span>{render_bi({"ko": "시간", "en": "Time"}, lang)}</span><span>{render_bi({"ko": "강연명", "en": "Lecture Title"}, lang)}</span><span>{render_bi({"ko": "연사 · 소속", "en": "Speaker"}, lang)}</span></div>' if body_mode == "title-axis-schedule" else ""}
          <div class="ed-sched-table is-bm-{esc(body_mode)}" role="list">
            {"".join(rows_html)}
          </div>
        </div>""")

    all_btn = ""
    if len(program) > 1:
        all_btn = (
            f'<button type="button" role="tab" class="ed-day-tab" id="day-tab-all" '
            f'aria-selected="false" data-day-idx="all">'
            f'{render_bi({"ko": "전체 일정", "en": "All Days"}, lang)}</button>'
        )

    # v4.2: 주제 세션 바로가기 레일 (16px 뭉침 방지 전용 픽토그램 + 세션명 — 표지 궤도/리본 연결선과 직결)
    sess_jump_rail = ""
    them_sessions = plan.get("thematic_sessions") or []
    if len(them_sessions) >= 2:
        chips = []
        for idx_s, s_item in enumerate(them_sessions, 1):
            sid_j = s_item["session_id"]
            use_p16 = plan.get("session_pictograms_enabled") and body_mode != "narrative-parts"
            p16 = ((plan.get("session_pictograms_16") or {}).get(sid_j) or "") if use_p16 else ""
            p16_span = f'<span class="ed-jump-picto" aria-hidden="true">{p16}</span>' if p16 else ""
            if body_mode == "narrative-parts":
                ord_obj = {"ko": f"제{idx_s}부", "en": f"Part {idx_s}"}
                ord_span = f'<span class="ed-jump-ord is-wb-sq">{render_bi(ord_obj, lang)}</span>'
            else:
                ord_txt = f"0{idx_s}" if idx_s < 10 else str(idx_s)
                ord_span = f'<span class="ed-jump-ord">{esc(ord_txt)}</span>'
            chips.append(
                f'<a href="#session-{esc(sid_j)}" class="ed-session-jump-chip is-bm-{esc(body_mode)}" data-jump-session="{esc(sid_j)}">'
                f'{ord_span}'
                f'{p16_span}'
                f'<span class="ed-jump-lbl">{render_bi(s_item["title"], lang)}</span>'
                f"</a>"
            )
        sess_jump_rail = f'<nav class="ed-session-jump-rail" aria-label="{esc("주제별 세션 바로가기" if lang == "ko" else "Jump to thematic sessions")}">{"".join(chips)}</nav>'

    prog_html = f"""
    <section class="ed-section ed-program-section" id="program" aria-labelledby="ed-prog-h2">
      <div class="ed-grid-wrap">
        <div class="ed-sec-header">
          <div>
            <h2 id="ed-prog-h2">{render_bi({"ko": "프로그램", "en": "Program"}, lang)}</h2>
            <p class="ed-sec-meta">{render_bi({"ko": f"시간대: {tz}", "en": f"Timezone: {tz}"}, lang)}</p>
          </div>
          {f'<p class="ed-prog-epigraph">{render_bi((data or {}).get("about"), lang)}</p>' if (body_mode in ("narrative-parts", "title-axis-schedule") and isinstance((data or {}).get("about"), dict) and (tx((data or {}).get("about"), "ko") or tx((data or {}).get("about"), "en"))) else ""}
          <div class="ed-sec-tools">{ics_link}</div>
        </div>
        {sess_jump_rail}
        {role_bar}
        {f'<div class="ed-sched-search-bar"><input type="search" id="ed-sched-search" class="ed-sched-search-input" placeholder="{esc("발표 제목·연사·소속 검색" if lang == "ko" else "Search talks, speakers, affiliations")}" data-ph-ko="발표 제목·연사·소속 검색" data-ph-en="Search talks, speakers, affiliations" aria-label="일정 검색"><button type="button" id="ed-sched-reset" class="ed-sched-reset-btn" hidden>{render_bi({"ko": "조건 초기화", "en": "Reset filter"}, lang)}</button><p id="ed-sched-empty" class="ed-sched-empty" hidden>{render_bi({"ko": "일치하는 발표가 없습니다. 검색어나 분과 필터를 초기화해 보세요.", "en": "No matching sessions found. Reset your search or track filter."}, lang)}</p></div>' if sum(1 for dy in program for it in (dy.get("items") or []) if isinstance(it, dict) and str(it.get("kind") or "talk") == "talk") >= 5 else ""}
        {f'<div class="ed-day-tabs is-bm-{esc(body_mode)}" role="tablist" aria-label="날짜별 일정 선택">{"".join(day_tabs)}{all_btn}</div>' if len(program) > 1 else ""}
        <div class="ed-day-panels">
          {"".join(day_panels)}
        </div>
      </div>
    </section>"""

    if body_mode == "symposium-2col":
        return speakers_html + prog_html
    return prep_block_html + prog_html + ('' if (body_mode == 'workshop-compact' and not speakers) else speakers_html)


def _render_speakers_section_html(data, speakers, spk_sessions, lang="ko"):
    """5절 표 5행: 연사 사진이 없으면 가짜 아바타나 이니셜 원을 만들지 않고 이름·소속·발표 시각 연결만으로 단정하게 조판한다."""
    if not speakers:
        return ""
    cards = []
    for sp in speakers:
        sid = str(sp.get("id") or "").strip()
        anchor_id = f"speaker-{sid}" if sid else ""
        has_consented_photo = bool(sp.get("photo") and sp.get("portrait_consent") is True)
        photo_tag = ""
        if has_consented_photo:
            nm_alt = tx(sp.get("name"), lang)
            photo_tag = f'<img src="{esc(sp["photo"])}" alt="{esc(nm_alt)}" class="ed-spk-photo" loading="lazy" width="72" height="88">'

        url = str(sp.get("url") or "").strip()
        name_inner = render_bi(sp.get("name"), lang)
        name_html = f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer" class="ed-spk-ext">{name_inner} ↗</a>' if url else name_inner

        # 한국어일 때 영문 성명을 함께 병기해 해외/국내 연구자 식별성 강화(확인된 en 필드가 있을 때만)
        en_nm = tx(sp.get("name"), "en")
        ko_nm = tx(sp.get("name"), "ko")
        roman_sub = ""
        if en_nm and ko_nm and en_nm != ko_nm:
            roman_sub = f'<span class="ed-spk-roman">{render_bi({"ko": en_nm, "en": ko_nm}, lang)}</span>'

        aff_obj = sp.get("affiliation")
        aff_html = f'<div class="ed-spk-card-aff">{render_bi(aff_obj, lang)}</div>' if (isinstance(aff_obj, dict) and (tx(aff_obj, "ko") or tx(aff_obj, "en"))) else ""

        sess_list = spk_sessions.get(sid) or []
        sess_links = []
        for s_info in sess_links_source(sess_list, sp):
            sess_links.append(
                f'<a href="#{esc(s_info["talk_id"])}" class="ed-spk-session-link" '
                f'data-jump-day="{s_info["day_idx"]}" data-jump-talk="{esc(s_info["talk_id"])}">'
                f'<span class="ed-sess-when">{render_bi(s_info["day_label"], lang)} {esc(s_info["time"])}</span>'
                f'<span class="ed-sess-arrow">{render_bi(s_info["title_obj"], lang, show_untranslated_badge=True)} →</span>'
                f"</a>"
            )

        email_btn = ""
        if sp.get("email_enc") or sp.get("email"):
            enc_v = esc(sp.get("email_enc") or "")
            plain_v = esc(sp.get("email") or "")
            email_btn = (
                f'<button type="button" class="ed-email-btn" data-email-enc="{enc_v}" data-email-plain="{plain_v}">'
                f'{render_bi({"ko": "이메일 확인", "en": "Reveal email"}, lang)}</button>'
            )

        cards.append(f"""
        <article class="ed-spk-card" {f'id="{esc(anchor_id)}"' if anchor_id else ""}>
          {photo_tag}
          <div class="ed-spk-card-body">
            <div class="ed-spk-name-line">
              <h3 class="ed-spk-name">{name_html}</h3>
              {roman_sub}
              {email_btn}
            </div>
            {aff_html}
            <div class="ed-spk-sessions">{"".join(sess_links)}</div>
          </div>
        </article>""")

    return f"""
    <section class="ed-section ed-speakers-section" id="speakers" aria-labelledby="ed-spk-h2">
      <div class="ed-grid-wrap">
        <div class="ed-sec-header">
          <div>
            <h2 id="ed-spk-h2">{render_bi({"ko": "초청 연사 색인", "en": "Invited Speakers"}, lang)}</h2>
            <p class="ed-sec-meta">{render_bi({"ko": f"총 {len(speakers)}명 · 발표 시각을 누르면 시간표 해당 행으로 이동합니다.", "en": f"{len(speakers)} speakers · Select a session time to jump back to the timetable."}, lang)}</p>
          </div>
          <button type="button" class="ed-return-talk-btn" id="ed-return-talk-btn" hidden>
            {render_bi({"ko": "← 방금 보던 발표로 돌아가기", "en": "← Back to previous talk"}, lang)}
          </button>
        </div>
        <div class="ed-spk-grid">
          {"".join(cards)}
        </div>
      </div>
    </section>"""


def sess_links_source(sess_list, sp):
    out = []
    sp_title = sp.get("title") if isinstance(sp.get("title"), dict) else None
    has_sp_title = bool(sp_title and (tx(sp_title, "ko") or tx(sp_title, "en")))
    for s in sess_list:
        it_t = s.get("item_title") or {}
        if has_sp_title and tx(it_t, "ko") in ("", "강연", "발표"):
            t_obj = sp_title
        elif tx(it_t, "ko") in ("", "강연") and tx(it_t, "en") in ("", "Talk"):
            t_obj = {"ko": "시간표 발표 보기", "en": "View session in timetable"}
        else:
            t_obj = it_t
        out.append({**s, "title_obj": t_obj})
    return out


def _render_registration_section_html(data, reg_state, plan, lang="ko", compare_preview=False):
    reg = (data or {}).get("registration") or {}
    status_labels = {
        "open": {"ko": "접수 진행 중", "en": "Open for Registration"},
        "soon": {"ko": "접수 시작 전 (일정 준비 중)", "en": "Opening Soon"},
        "tba": {"ko": "등록 일정 및 신청 경로 추후 공지", "en": "Registration Details TBA"},
        "closed": {"ko": "사전등록 마감", "en": "Pre-registration Closed"},
        "not_required": {"ko": "별도 사전등록 없이 현장 참석 가능", "en": "No Pre-registration Required"},
        "ended": {"ko": "행사 종료 (등록 마감)", "en": "Conference Ended"},
    }
    st_badge = status_labels.get(reg_state["code"], status_labels["tba"])

    # 근거 있는 메타데이터만 표기(없는 참가비나 마감일을 지어내지 않음)
    dl_disp = reg.get("deadline_display")
    dl_iso = str(reg.get("deadline") or "").strip()
    if isinstance(dl_disp, dict) and (tx(dl_disp, "ko") or tx(dl_disp, "en")):
        dl_obj = dl_disp
    elif dl_iso:
        dl_obj = {"ko": f"{dl_iso} ({plan['timezone_label']})", "en": f"{dl_iso} ({plan['timezone_label']})"}
    else:
        dl_obj = {"ko": "추후 공지", "en": "To be announced"}

    fee_raw = reg.get("fee")
    if isinstance(fee_raw, dict) and (tx(fee_raw, "ko") or tx(fee_raw, "en")):
        fee_obj = fee_raw
    else:
        fee_obj = {"ko": "별도 안내 없음 (주최 측 공지 참고)", "en": "Not specified (see announcements)"}

    note_html = ""
    if isinstance(reg.get("note"), dict) and (tx(reg["note"], "ko") or tx(reg["note"], "en")):
        note_html = f'<p class="ed-reg-note">{render_bi(reg["note"], lang)}</p>'

    form_block = ""
    if reg_state["can_submit"] and reg_state["channel"] == "external":
        f_url = str(reg.get("form_url") or "").strip()
        form_block = (
            f'<div class="ed-reg-external">'
            f'<a href="{esc(f_url)}" target="_blank" rel="noopener noreferrer" class="ed-cta-primary">'
            f'{render_bi({"ko": "외부 사전등록 양식 열기 ↗", "en": "Open Registration Form ↗"}, lang)}</a>'
            f"</div>"
        )
    elif reg_state["can_submit"] and reg_state["channel"] == "embedded":
        opts = [o for o in (reg.get("attendance_options") or []) if isinstance(o, dict) and o.get("id")]
        opt_radios = []
        for idx, opt in enumerate(opts):
            oid = str(opt.get("id"))
            chk = "checked" if idx == 0 else ""
            opt_note = ""
            if isinstance(opt.get("note"), dict) and (tx(opt["note"], "ko") or tx(opt["note"], "en")):
                opt_note = f'<small class="ed-opt-note">{render_bi(opt["note"], lang)}</small>'
            opt_radios.append(
                f'<label class="ed-radio-row">'
                f'<input type="radio" name="attendance" value="{esc(oid)}" {chk} required>'
                f'<span class="ed-radio-text">{render_bi(opt.get("label"), lang)}{opt_note}</span>'
                f"</label>"
            )
        priv_obj = reg.get("privacy_notice") or {"ko": "", "en": ""}
        disabled_attr = "disabled" if compare_preview else ""
        form_block = f"""
        <form class="ed-reg-form" id="ed-reg-form" data-endpoint="{esc(reg.get('endpoint') or '')}" novalidate>
          <div class="ed-form-grid">
            <label class="ed-field">
              <span>{render_bi({"ko": "성명 *", "en": "Full Name *"}, lang)}</span>
              <input type="text" name="name" required autocomplete="name" {disabled_attr}>
            </label>
            <label class="ed-field">
              <span>{render_bi({"ko": "소속 기관 *", "en": "Affiliation *"}, lang)}</span>
              <input type="text" name="affiliation" required autocomplete="organization" {disabled_attr}>
            </label>
            <label class="ed-field ed-field-wide">
              <span>{render_bi({"ko": "이메일 * (홈페이지 비공개)", "en": "Email * (never shown publicly)"}, lang)}</span>
              <input type="email" name="email" required autocomplete="email" {disabled_attr}>
            </label>
          </div>
          <fieldset class="ed-fieldset">
            <legend>{render_bi({"ko": "참석 일정 선택 *", "en": "Attendance Option *"}, lang)}</legend>
            {"".join(opt_radios)}
          </fieldset>
          <details class="ed-privacy-box">
            <summary>{render_bi({"ko": "개인정보 수집·이용 안내 전문 보기", "en": "Privacy & Data Collection Notice"}, lang)}</summary>
            <div class="ed-privacy-text">{render_bi(priv_obj, lang)}</div>
          </details>
          <label class="ed-check-row">
            <input type="checkbox" name="privacy_agree" required {disabled_attr}>
            <span>{render_bi({"ko": "[필수] 위 개인정보 수집·이용 안내에 동의합니다.", "en": "[Required] I agree to the privacy notice above."}, lang)}</span>
          </label>
          <label class="ed-check-row">
            <input type="checkbox" name="public_list_agree" {disabled_attr}>
            <span>{render_bi({"ko": "[선택] 참가자 명단(성명·소속만, 이메일 제외) 홈페이지 게시에 동의합니다.", "en": "[Optional] List my name and affiliation (excluding email) on the participant list."}, lang)}</span>
          </label>
          <div class="ed-form-submit-row">
            <button type="submit" class="ed-cta-primary" {disabled_attr}>{render_bi({"ko": "사전등록 신청하기", "en": "Submit Registration"}, lang)}</button>
            <p class="ed-form-status" id="ed-reg-status" role="status" aria-live="polite"></p>
          </div>
        </form>"""
    else:
        msg_map = {
            "soon": {"ko": "사전등록 양식을 준비하고 있습니다. 접수가 열리면 이 자리에 신청 경로가 게시됩니다.", "en": "The registration form is being prepared and will appear here once open."},
            "tba": {"ko": "현재 확정된 온라인 등록 링크가 없습니다. 등록 기간과 대상이 확정되는 대로 공지합니다.", "en": "Online registration schedule and link have not yet been announced."},
            "closed": {"ko": "온라인 사전등록이 마감되었습니다. 현장 접수 가능 여부는 주최 측 안내를 확인해 주세요.", "en": "Online pre-registration is closed. Please check organizer notices regarding on-site attendance."},
            "not_required": {"ko": "본 행사는 별도 사전등록 신청 없이 참석하실 수 있습니다.", "en": "No advance registration is required to attend this event."},
            "ended": {"ko": "본 행사는 종료되어 등록 신청을 받지 않습니다.", "en": "This conference has concluded and registration is closed."},
        }
        form_block = f'<p class="ed-reg-inactive">{render_bi(msg_map.get(reg_state["code"], msg_map["tba"]), lang)}</p>'

    return f"""
    <section class="ed-section ed-reg-section" id="registration" aria-labelledby="ed-reg-h2">
      <div class="ed-grid-wrap">
        <div class="ed-sec-header">
          <div>
            <h2 id="ed-reg-h2">{render_bi({"ko": "참가 등록", "en": "Registration"}, lang)}</h2>
          </div>
          <span class="ed-reg-status-pill is-{esc(reg_state['code'])}">{render_bi(st_badge, lang)}</span>
        </div>
        <dl class="ed-reg-summary">
          <div>
            <dt>{render_bi({"ko": "접수 상태", "en": "Status"}, lang)}</dt>
            <dd>{render_bi(st_badge, lang)}</dd>
          </div>
          <div>
            <dt>{render_bi({"ko": "신청 기한", "en": "Deadline"}, lang)}</dt>
            <dd>{render_bi(dl_obj, lang)}</dd>
          </div>
          <div>
            <dt>{render_bi({"ko": "등록비", "en": "Registration Fee"}, lang)}</dt>
            <dd>{render_bi(fee_obj, lang)}</dd>
          </div>
        </dl>
        {note_html}
        {form_block}
      </div>
    </section>"""


def _render_venue_and_colophon_html(data, plan, lang="ko"):
    v = (data or {}).get("venue") or {}
    venue_inline = _venue_inline_obj(data)
    addr_obj = v.get("address") if (isinstance(v.get("address"), dict) and (tx(v.get("address"), "ko") or tx(v.get("address"), "en"))) else venue_inline
    copy_addr = _full_copy_address_obj(data)

    map_links = []
    if v.get("map_url"):
        map_links.append(
            f'<a href="{esc(v["map_url"])}" target="_blank" rel="noopener noreferrer" class="ed-util-link">'
            f'{render_bi({"ko": "지도에서 위치 열기 ↗", "en": "Open in Map ↗"}, lang)}</a>'
        )
    if v.get("campus_map_url"):
        map_links.append(
            f'<a href="{esc(v["campus_map_url"])}" target="_blank" rel="noopener noreferrer" class="ed-util-link">'
            f'{render_bi({"ko": "캠퍼스 지도(PDF) ↗", "en": "Campus Map (PDF) ↗"}, lang)}</a>'
        )

    dir_note = ""
    if isinstance(v.get("directions"), dict) and (tx(v["directions"], "ko") or tx(v["directions"], "en")):
        dir_note = f'<p class="ed-venue-dir-note">{render_bi(v["directions"], lang)}</p>'

    routes_html = []
    for r in (v.get("routes") or []):
        if not isinstance(r, dict):
            continue
        steps_li = "".join(f"<li>{render_bi(st, lang)}</li>" for st in (r.get("steps") or []) if isinstance(st, (dict, str)))
        r_sub = f'<p class="ed-route-sub">{render_bi(r["subtitle"], lang)}</p>' if isinstance(r.get("subtitle"), dict) and (tx(r["subtitle"], "ko") or tx(r["subtitle"], "en")) else ""
        r_note = f'<p class="ed-route-note">{render_bi(r["note"], lang)}</p>' if isinstance(r.get("note"), dict) and (tx(r["note"], "ko") or tx(r["note"], "en")) else ""
        r_card = ""
        if isinstance(r.get("card"), dict) and (tx(r["card"].get("text"), "ko") or tx(r["card"].get("text"), "en")):
            c_txt = r["card"]["text"]
            r_card = (
                f'<div class="ed-taxi-card">'
                f'<div class="ed-taxi-label">{render_bi(r["card"].get("label") or {"ko": "택시 기사님께 보여 주세요", "en": "Show to taxi driver"}, lang)}</div>'
                f'<pre class="ed-taxi-pre">{render_bi(c_txt, lang)}</pre>'
                f'<button type="button" class="ed-copy-inline" data-copy-ko="{esc(tx(c_txt, "ko"))}" data-copy-en="{esc(tx(c_txt, "en"))}">'
                f'{render_bi({"ko": "택시 안내 복사", "en": "Copy taxi card"}, lang)}</button>'
                f"</div>"
            )
        r_src = ""
        if r.get("source"):
            sl = r.get("source_label") or {"ko": "공식 교통 안내", "en": "Official transit guide"}
            r_src = f'<a href="{esc(r["source"])}" target="_blank" rel="noopener noreferrer" class="ed-route-src">{render_bi(sl, lang)} ↗</a>'
        routes_html.append(f"""
        <article class="ed-route-item">
          <h3>{render_bi(r.get("title"), lang)}</h3>
          {r_sub}
          <ol class="ed-route-steps">{steps_li}</ol>
          {r_card}
          {r_note}
          {r_src}
        </article>""")

    routes_grid = f'<div class="ed-routes-grid">{"".join(routes_html)}</div>' if routes_html else ""

    # 조직위원회 및 후원기관
    comm_blocks = []
    for g in ((data or {}).get("committees") or []):
        if not isinstance(g, dict):
            continue
        m_items = []
        for m in (g.get("members") or []):
            if not isinstance(m, dict):
                continue
            m_nm = render_bi(m.get("name"), lang)
            if m.get("url"):
                m_nm = f'<a href="{esc(m["url"])}" target="_blank" rel="noopener noreferrer">{m_nm}</a>'
            m_aff = f' <span class="ed-comm-aff">({render_bi(m["affiliation"], lang)})</span>' if isinstance(m.get("affiliation"), dict) and (tx(m["affiliation"], "ko") or tx(m["affiliation"], "en")) else ""
            em_btn = ""
            if m.get("email_enc") or m.get("email"):
                em_btn = (
                    f' <button type="button" class="ed-email-btn" data-email-enc="{esc(m.get("email_enc") or "")}" '
                    f'data-email-plain="{esc(m.get("email") or "")}">'
                    f'{render_bi({"ko": "이메일", "en": "Email"}, lang)}</button>'
                )
            m_items.append(f"<li>{m_nm}{m_aff}{em_btn}</li>")
        comm_blocks.append(
            f'<div class="ed-comm-group"><h3>{render_bi(g.get("name"), lang)}</h3>'
            f'<ul class="ed-comm-list">{"".join(m_items)}</ul></div>'
        )

    sponsors_items = []
    for sp in ((data or {}).get("sponsors") or []):
        if not isinstance(sp, dict):
            continue
        logo = str(sp.get("logo") or "").strip()
        nm_html = render_bi(sp.get("name"), lang)
        inner = f'<img src="{esc(logo)}" alt="{esc(tx(sp.get("name"), lang))}" class="ed-sponsor-logo" loading="lazy"><span>{nm_html}</span>' if logo else nm_html
        if sp.get("url"):
            sponsors_items.append(f'<a href="{esc(sp["url"])}" target="_blank" rel="noopener noreferrer" class="ed-sponsor-item">{inner}</a>')
        else:
            sponsors_items.append(f'<span class="ed-sponsor-item">{inner}</span>')

    org_sec = ""
    if comm_blocks or sponsors_items:
        sp_block = ""
        if sponsors_items:
            sp_block = (
                f'<div class="ed-sponsors-bar">'
                f'<h3>{render_bi({"ko": "후원 · 지원", "en": "Supported by"}, lang)}</h3>'
                f'<div class="ed-sponsors-list">{"".join(sponsors_items)}</div></div>'
            )
        org_sec = f"""
        <section class="ed-section ed-org-section" id="organization" aria-label="위원회 및 후원">
          <div class="ed-grid-wrap">
            {f'<div class="ed-comm-grid">{"".join(comm_blocks)}</div>' if comm_blocks else ""}
            {sp_block}
          </div>
        </section>"""

    footer_obj = (data or {}).get("footer") or (data or {}).get("title") or {"ko": "", "en": ""}
    updated = str((data or {}).get("updated") or "").strip()
    mark_svg = render_colophon_mark_svg(plan["colophon_mark"], ink_color=plan["palette"]["subtle"])

    return f"""
    <section class="ed-section ed-venue-section" id="venue" aria-labelledby="ed-venue-h2">
      <div class="ed-grid-wrap">
        <div class="ed-sec-header">
          <div>
            <h2 id="ed-venue-h2">{render_bi({"ko": "행사장 및 오시는 길", "en": "Venue & Directions"}, lang)}</h2>
          </div>
          <div class="ed-sec-tools">
            {" ".join(map_links)}
          </div>
        </div>
        <div class="ed-venue-card">
          <div class="ed-venue-primary">
            <div class="ed-venue-place">{render_bi(venue_inline, lang)}</div>
            <div class="ed-venue-addr">{render_bi(addr_obj, lang)}</div>
          </div>
          <div class="ed-venue-copy-wrap">
            <button type="button" class="ed-cta-quiet ed-copy-btn" data-copy-ko="{esc(copy_addr['ko'])}" data-copy-en="{esc(copy_addr['en'])}">
              {render_bi({"ko": "행사장 주소 복사", "en": "Copy venue address"}, lang)}
            </button>
            <span class="ed-copy-feedback" id="ed-copy-toast" role="status" aria-live="polite"></span>
          </div>
        </div>
        {dir_note}
        {routes_grid}
      </div>
    </section>
    {org_sec}
    <footer class="ed-footer">
      <div class="ed-grid-wrap ed-footer-inner">
        <div class="ed-footer-meta">
          <p class="ed-footer-org">{render_bi(footer_obj, lang)}</p>
          {f'<p class="ed-footer-updated">{render_bi({"ko": f"최종 갱신: {updated}", "en": f"Last updated: {updated}"}, lang)}</p>' if updated else ""}
        </div>
        {mark_svg}
      </div>
    </footer>"""


def _build_editorial_css(plan):
    pal = plan["palette"]
    accent = plan["accent"]
    title_stack = FONT_STACK_SERIF if plan["title_font"] == "serif" else FONT_STACK_SANS

    return f"""
    :root {{
      --ed-bg: {pal['bg']};
      --ed-surface: {pal['surface']};
      --ed-band: {pal['band_bg']};
      --ed-ink: {pal['ink']};
      --ed-muted: {pal['muted']};
      --ed-subtle: {pal['subtle']};
      --ed-rule: {pal['rule']};
      --ed-rule-strong: {pal['rule_strong']};
      --ed-accent: {accent};
      --ed-font-title: {title_stack};
      --ed-font-body: {FONT_STACK_SANS};
      --ed-font-mono: {FONT_STACK_MONO};
      --ed-margin: 72px;
      --ed-maxw: 1440px;
      --ed-header-h: 56px;
      --ed-time-col: 152px;
      --ed-who-col: 236px;
    }}
    *, *::before, *::after {{ box-sizing: border-box; }}
    html {{
      background: var(--ed-bg);
      color: var(--ed-ink);
      font-family: var(--ed-font-body);
      font-size: 16px;
      line-height: 1.55;
      -webkit-text-size-adjust: 100%;
      scroll-padding-top: 76px;
    }}
    body {{
      margin: 0;
      background: var(--ed-bg);
      color: var(--ed-ink);
      word-break: keep-all;
      overflow-wrap: break-word;
      overflow-x: hidden;
    }}
    [id] {{ scroll-margin-top: 78px; }}
    a {{ color: inherit; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }}
    a:focus-visible, button:focus-visible, summary:focus-visible, input:focus-visible {{
      outline: 2px solid var(--ed-accent);
      outline-offset: 2px;
    }}
    .ed-skip {{
      position: absolute; left: -9999px; top: 8px; z-index: 999;
      background: var(--ed-ink); color: var(--ed-bg); padding: 8px 14px; text-decoration: none;
    }}
    .ed-skip:focus {{ left: 16px; }}

    /* === 3차 참가자 모바일 일정(시간 -> 제목 -> 연사 -> 장소) · 고대비 포커스 · 동작 줄이기 · 인쇄 스타일 === */
    @media (max-width: 720px) {{
      .ed-row, .ed-talk-row, .ed-tt-row, .ed-mono-sched-row {{
        display: flex !important;
        flex-direction: column !important;
        align-items: flex-start !important;
        gap: 4px !important;
        padding: 13px 0 !important;
      }}
      .ed-row > .ed-col-time, .ed-row > time, .ed-tt-time {{ order: 1 !important; font-size: 0.84rem !important; font-weight: 700 !important; color: var(--ed-accent) !important; }}
      .ed-row > .ed-col-main, .ed-tt-main {{ order: 2 !important; width: 100% !important; }}
      .ed-row > .ed-col-who, .ed-tt-who {{ order: 3 !important; font-size: 0.9rem !important; }}
      .ed-row > .ed-col-where, .ed-tt-room, .ed-track-pill {{ order: 4 !important; font-size: 0.82rem !important; }}
      .ed-cta-primary, .ed-day-tab, .ed-lang-btn, .ed-nav-toggle {{
        min-height: 44px !important;
        min-width: 44px !important;
      }}
    }}
    @media (prefers-reduced-motion: reduce) {{
      *, *::before, *::after {{
        animation-duration: 0.001ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.001ms !important;
        scroll-behavior: auto !important;
      }}
    }}
    @media print {{
      .ed-masthead, .ed-motion-toggle, .ed-copy-inline, .ed-program-tools, .ed-mock-reg-bar {{ display: none !important; }}
      body, html {{ background: #ffffff !important; color: #000000 !important; font-size: 11pt !important; }}
      .ed-day-panel[hidden] {{ display: block !important; }}
      details {{ display: block !important; }}
      .ed-section, .ed-row {{ break-inside: avoid; page-break-inside: avoid; }}
    }}

    .ed-kw {{ display: inline-block; white-space: nowrap; }}
    .ed-untranslated {{
      display: inline-block; font-size: 0.72em; font-weight: 500;
      color: var(--ed-subtle); border: 1px solid var(--ed-rule);
      padding: 0 5px; margin-left: 4px; vertical-align: 1px;
    }}
    .ed-grid-wrap {{
      width: 100%;
      max-width: var(--ed-maxw);
      margin: 0 auto;
      padding-left: var(--ed-margin);
      padding-right: var(--ed-margin);
    }}

    /* 상단 마스트헤드 — 고정 시 앵커 가림 방지용 56px 슬림 단색 바 */
    .ed-masthead {{
      position: sticky; top: 0; z-index: 50;
      background: var(--ed-bg);
      border-bottom: 1px solid var(--ed-rule);
    }}
    .ed-masthead.is-dark {{
      position: relative;
      background: #070A10;
      color: #F4F1E8;
      border-bottom: 1px solid rgba(244, 241, 232, 0.14);
    }}
    .ed-masthead-inner {{
      min-height: var(--ed-header-h);
      display: flex; align-items: center; justify-content: space-between; gap: 20px;
      padding-top: 8px; padding-bottom: 8px;
    }}
    .ed-brand {{
      font-weight: 650; font-size: 0.94rem; letter-spacing: -0.01em;
      text-decoration: none; white-space: nowrap;
      max-width: min(64vw, 520px); overflow: hidden; text-overflow: ellipsis;
    }}
    .ed-nav {{
      display: flex; align-items: center; flex-wrap: wrap; gap: 18px 24px;
    }}
    .ed-nav-link {{
      font-size: 0.91rem; text-decoration: none; color: inherit; opacity: 0.86;
      padding: 6px 0;
    }}
    .ed-nav-link:hover {{ opacity: 1; text-decoration: underline; }}
    .ed-nav-link[aria-current="location"] {{
      opacity: 1; font-weight: 700;
      text-decoration: underline; text-decoration-thickness: 2px;
      text-underline-offset: 6px; text-decoration-color: var(--ed-accent);
    }}
    .ed-nav-links {{ display: flex; align-items: center; flex-wrap: wrap; gap: 16px 22px; }}
    .ed-nav-tools {{ display: inline-flex; align-items: center; gap: 10px; }}
    .ed-mobile-bar {{ display: none; align-items: center; gap: 10px; margin-left: auto; }}
    .ed-current-sec {{ font-size: 0.84rem; font-weight: 600; color: var(--ed-muted); }}
    .ed-masthead.is-dark .ed-current-sec {{ color: rgba(244, 241, 232, 0.78); }}
    .ed-nav-toggle {{
      background: transparent; border: 1px solid currentColor; color: inherit;
      font: inherit; font-size: 0.83rem; font-weight: 600;
      min-height: 34px; padding: 4px 11px; cursor: pointer;
    }}
    .ed-motion-toggle {{
      background: transparent; border: 1px solid var(--ed-rule); color: inherit;
      font: inherit; font-size: 0.8rem; padding: 4px 9px; cursor: pointer; opacity: 0.82;
      white-space: nowrap;
    }}
    .ed-motion-toggle:hover {{ opacity: 1; border-color: currentColor; }}
    .ed-motion-toggle[aria-pressed="true"] {{ opacity: 1; font-weight: 650; border-color: var(--ed-accent); }}
    html.ed-compact-nav .ed-mobile-bar {{ display: inline-flex; }}
    html.ed-compact-nav .ed-nav {{
      width: 100%; flex-direction: column; align-items: stretch;
      gap: 10px; padding: 10px 0 6px; border-top: 1px solid var(--ed-rule);
    }}
    html.ed-compact-nav .ed-nav[hidden] {{ display: none !important; }}
    html.ed-compact-nav .ed-nav-links {{ flex-direction: column; align-items: flex-start; gap: 6px; }}
    html.ed-compact-nav .ed-nav-tools {{ justify-content: space-between; padding-top: 6px; border-top: 1px solid rgba(128,128,128,0.16); }}

    /* v4.0/4.1 절제된 장면-시간표 연결 모션 레이어 (기본 상태는 항상 100% 가독 완성본, opacity:0 초기화 금지) */
    .ed-band-media-settle {{ width: 100%; height: 100%; }}
    html[data-motion-active="1"][data-motion-intro="1"] .ed-band-media-settle {{
      animation: edBandContrastSettle var(--ed-intro-ms, 900ms) cubic-bezier(0.22, 1, 0.36, 1) 1;
    }}
    @keyframes edBandContrastSettle {{
      0% {{ filter: contrast(0.94) brightness(0.985); }}
      100% {{ filter: contrast(1) brightness(1); }}
    }}
    .ed-window-datum-rail {{
      position: relative;
      height: 14px;
      margin-top: 6px;
      pointer-events: none;
      overflow: hidden;
    }}
    .ed-window-datum-rail .ed-motion-intro-tick {{
      position: absolute;
      left: var(--ed-time-col, 152px);
      top: 0;
      width: 1px;
      height: 10px;
      background: var(--ed-rule-strong);
      transform-origin: top center;
    }}
    html[data-motion-active="1"][data-motion-intro="1"] .ed-window-datum-rail .ed-motion-intro-tick {{
      animation: edTickDrop var(--ed-intro-ms, 900ms) cubic-bezier(0.22, 1, 0.36, 1) 1;
    }}
    @keyframes edTickDrop {{
      0% {{ transform: scaleY(0.35); opacity: 0.45; }}
      100% {{ transform: scaleY(1); opacity: 1; }}
    }}
    .ed-window-datum-rail .ed-motion-scroll-rule {{
      position: absolute;
      left: var(--ed-time-col, 152px);
      right: 0;
      bottom: 2px;
      height: 2px;
      background: linear-gradient(90deg, var(--ed-accent) 0%, var(--ed-rule-strong) 42%, var(--ed-rule) 100%);
      transform-origin: left center;
      transform: scaleX(var(--ed-scroll-p-scale, 1));
      will-change: transform;
    }}
    .ed-window-datum-rail.is-ledger .ed-motion-intro-tick,
    .ed-window-datum-rail.is-ledger .ed-motion-scroll-rule {{
      left: 0;
    }}
    .ed-nocturne-diagonal-veil {{
      position: absolute; left: 0; right: 0; bottom: 0; height: 24%;
      pointer-events: none;
      background: linear-gradient(166deg, rgba(6, 9, 15, 0) 42%, rgba(6, 9, 15, 0.34) 100%);
      opacity: 0;
    }}
    html[data-motion-active="1"][data-motion-intro="1"] .ed-nocturne-diagonal-veil {{
      animation: edGateDiagonalLift var(--ed-intro-ms, 800ms) ease-out 1;
    }}
    @keyframes edGateDiagonalLift {{
      0% {{ opacity: 0.85; }}
      100% {{ opacity: 0; }}
    }}
    .ed-nocturne-datum-bridge {{
      position: relative; z-index: 3; height: 3px; width: 100%;
      pointer-events: none; overflow: hidden;
    }}
    .ed-nocturne-datum-bridge .ed-motion-scroll-rule {{
      display: block; height: 2px; width: 100%;
      background: linear-gradient(90deg, #D98A2B 0%, rgba(244,241,232,0.45) 60%, transparent 100%);
      transform-origin: left center;
      transform: scaleX(var(--ed-scroll-p-scale, 1));
    }}
    html[data-motion-active="1"][data-motion-motif="dome-luminance"][data-motion-intro="1"] .ed-split-picture img {{
      animation: edDomeSettle var(--ed-intro-ms, 900ms) ease-out 1;
    }}
    @keyframes edDomeSettle {{
      0% {{ filter: brightness(0.92) contrast(0.96); }}
      100% {{ filter: brightness(1) contrast(1); }}
    }}
    html[data-motion-off="1"] .ed-band-media-settle,
    html[data-motion-off="1"] .ed-motion-intro-tick,
    html[data-motion-off="1"] .ed-nocturne-diagonal-veil,
    html[data-motion-off="1"] .ed-split-picture img {{
      animation: none !important;
      filter: none !important;
    }}
    html[data-motion-off="1"] .ed-motion-scroll-rule {{
      transform: scaleX(1) !important;
    }}
    .ed-lang-switch {{
      display: inline-flex; align-items: center; gap: 4px;
      padding-left: 12px; border-left: 1px solid var(--ed-rule);
    }}
    .ed-masthead.is-dark .ed-lang-switch {{ border-left-color: rgba(244, 241, 232, 0.22); }}
    .ed-lang-btn {{
      background: none; border: 0; color: inherit; cursor: pointer;
      font: inherit; font-size: 0.86rem; padding: 6px 5px; opacity: 0.62;
    }}
    .ed-lang-btn.is-active {{ opacity: 1; font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }}
    .ed-lang-sep {{ opacity: 0.35; font-size: 0.8rem; }}

    /* 단일 접근성 H1 조판 */
    .ed-h1 {{
      margin: 0;
      font-family: var(--ed-font-title);
      font-weight: 700;
      letter-spacing: -0.032em;
      line-height: 1.07;
      display: flex; align-items: baseline; justify-content: space-between;
      flex-wrap: wrap; gap: 8px 24px;
    }}
    .ed-h1.is-display {{
      font-size: clamp(2.35rem, 6.2vw, 5.75rem); /* 1440px 기준 약 90~92px */
    }}
    .ed-h1.is-long {{
      font-size: clamp(1.85rem, 4.1vw, 3.6rem);
      line-height: 1.18;
    }}
    .ed-h1-main {{ flex: 0 1 auto; min-width: 0; }}
    .ed-h1-year {{
      font-variant-numeric: tabular-nums;
      font-size: 0.56em;
      font-weight: 500;
      letter-spacing: -0.02em;
      margin-left: auto;
      white-space: nowrap;
      opacity: 0.88;
    }}
    .ed-subtitle-official {{
      margin: 12px 0 0;
      font-size: clamp(0.96rem, 1.25vw, 1.14rem);
      color: var(--ed-muted);
      letter-spacing: 0.006em;
      font-weight: 400;
    }}
    .ed-subtitle-topic {{
      margin: 6px 0 0;
      font-size: 1rem;
      color: var(--ed-muted);
    }}

    /* 공통 행동 링크 (두 개의 같은 크기 상자 지양) */
    .ed-actions {{ display: inline-flex; align-items: center; flex-wrap: wrap; gap: 14px 18px; }}
    .ed-cta-primary {{
      display: inline-flex; align-items: center; justify-content: center;
      min-height: 40px; padding: 8px 18px;
      background: var(--ed-ink); color: var(--ed-bg);
      font-size: 0.92rem; font-weight: 600; text-decoration: none;
      border: 1px solid var(--ed-ink); cursor: pointer;
    }}
    .ed-actions.is-nocturne .ed-cta-primary {{
      background: #F4F1E8; color: #0B0F17; border-color: #F4F1E8;
    }}
    .ed-cta-quiet {{
      display: inline-flex; align-items: center; min-height: 38px;
      font-size: 0.9rem; font-weight: 500; color: inherit;
      background: transparent; border: 0; padding: 4px 2px;
      text-decoration: underline; text-underline-offset: 0.24em; cursor: pointer;
    }}
    .ed-copy-inline {{
      background: none; border: 1px solid currentColor; color: inherit;
      font: inherit; font-size: 0.78rem; padding: 2px 8px; margin-left: 6px;
      opacity: 0.78; cursor: pointer; vertical-align: middle;
    }}
    .ed-copy-inline:hover {{ opacity: 1; }}
    .ed-fact-tz {{
      font-size: 0.82rem; opacity: 0.75; margin-left: 4px;
      font-variant-numeric: tabular-nums;
    }}

    /* --- 구성 1: band-architecture (안 Ⅰ 불이 켜진 창) --- */
    .ed-cover-band {{ padding-top: 26px; }}
    .ed-title-plane {{ padding-bottom: 16px; }}
    .ed-meta-rail {{
      display: grid;
      grid-template-columns: var(--ed-time-col) 1fr auto;
      align-items: center;
      gap: 10px 20px;
      padding: 10px 0 12px;
      border-top: 1px solid var(--ed-rule-strong);
      font-size: 0.91rem;
    }}
    .ed-meta-datecode {{
      font-variant-numeric: tabular-nums;
      font-weight: 650;
      letter-spacing: -0.01em;
      white-space: nowrap;
    }}
    .ed-meta-facts {{ color: var(--ed-ink); line-height: 1.4; }}
    .ed-fact-sep {{ margin: 0 7px; color: var(--ed-subtle); }}
    .ed-fullbleed-band {{ margin: 0; width: 100%; }}
    .ed-band-frame {{
      width: 100%;
      height: var(--band-h, 408px);
      background: var(--ed-band);
      overflow: hidden;
      border-top: 1px solid var(--ed-rule);
      border-bottom: 1px solid var(--ed-rule);
    }}
    .ed-band-picture, .ed-band-picture img {{
      display: block; width: 100%; height: 100%;
      object-fit: var(--ed-photo-fit, cover);
      object-position: var(--ed-desk-focal, 50% 50%);
      filter: brightness(var(--ed-photo-brightness, 1)) contrast(var(--ed-photo-contrast, 1));
    }}
    .ed-band-frame, .ed-split-frame, .ed-nocturne-stage {{ position: relative; }}
    .ed-band-frame::after, .ed-split-frame::after, .ed-nocturne-stage::after {{
      content: ""; position: absolute; inset: 0; pointer-events: none;
      background: rgba(6, 9, 15, var(--ed-photo-scrim, 0));
    }}
    .ed-cover[data-photo-fit="original"] .ed-band-frame {{
      height: auto; max-height: 74vh; aspect-ratio: var(--ed-photo-aspect, 16 / 10);
    }}
    .ed-cover[data-photo-fit="original"] .ed-split-frame {{
      aspect-ratio: var(--ed-photo-aspect, 3 / 2);
    }}
    .ed-cover[data-photo-fit="contain"] .ed-band-frame,
    .ed-cover[data-photo-fit="contain"] .ed-split-frame {{
      background: #0B101A;
    }}
    .ed-cover[data-title-align="center"] .ed-title-plane,
    .ed-cover[data-title-align="center"] .ed-nocturne-title-zone,
    .ed-cover[data-title-align="center"] .ed-split-text {{
      text-align: center; margin-left: auto; margin-right: auto;
    }}
    .ed-cover[data-title-align="center"] .ed-h1 {{ justify-content: center; }}
    .ed-cover[data-title-align="center"] .ed-h1-year {{ margin-left: 0; }}
    .ed-cover[data-title-align="right"] .ed-title-plane,
    .ed-cover[data-title-align="right"] .ed-nocturne-title-zone,
    .ed-cover[data-title-align="right"] .ed-split-text {{
      text-align: right; margin-left: auto;
    }}
    .ed-cover[data-title-align="right"] .ed-h1 {{ justify-content: flex-end; }}
    .ed-cover[data-title-align="right"] .ed-h1-year {{ margin-left: 0; }}
    .ed-caption-wrap {{ display: flex; justify-content: flex-end; padding-top: 4px; padding-bottom: 3px; }}
    .ed-photo-caption {{
      font-size: 0.74rem; color: var(--ed-subtle); line-height: 1.35;
    }}
    .ed-photo-caption.is-dark {{ color: rgba(244, 241, 232, 0.68); }}

    /* --- 구성 2: threshold-nocturne (안 Ⅱ 밤의 문 — 첫 장 전체가 끊김 없는 한 장의 사진, 불투명 남색 막 금지) --- */
    .ed-cover-nocturne {{
      position: relative;
      background: #06090F;
      color: #F5F2EA;
      height: 100vh;
      min-height: 700px;
      max-height: 900px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
    }}
    .ed-cover-nocturne .ed-masthead.is-dark {{
      position: relative;
      z-index: 3;
      background: rgba(6, 9, 15, 0.58);
      border-bottom: 1px solid rgba(244, 241, 232, 0.14);
    }}
    .ed-nocturne-upper {{
      position: relative;
      z-index: 2;
      padding: 20px 0 36px;
      background: linear-gradient(180deg, rgba(6, 9, 15, 0.88) 0%, rgba(6, 9, 15, 0.56) 62%, rgba(6, 9, 15, 0.0) 100%);
      margin-bottom: auto;
    }}
    .ed-nocturne-title-zone {{ max-width: 1120px; }}
    .ed-cover-nocturne .ed-h1 {{
      font-size: clamp(2.2rem, 5.2vw, 4.7rem);
      color: #F7F4EC;
      text-shadow: 0 2px 18px rgba(0, 0, 0, 0.55);
    }}
    .ed-cover-nocturne .ed-subtitle-official {{ color: rgba(245, 242, 234, 0.82); margin-top: 8px; }}
    .ed-nocturne-stage {{
      position: absolute;
      inset: 0;
      z-index: 0;
      margin: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #06090F;
    }}
    .ed-nocturne-picture, .ed-nocturne-picture img {{
      display: block; width: 100%; height: 100%;
      object-fit: var(--ed-photo-fit, cover);
      object-position: var(--ed-desk-focal, 50% 60%);
      filter: brightness(var(--ed-photo-brightness, 1)) contrast(var(--ed-photo-contrast, 1));
    }}
    .ed-nocturne-threshold {{
      position: relative;
      z-index: 2;
      background: linear-gradient(0deg, rgba(6, 9, 15, 0.94) 0%, rgba(6, 9, 15, 0.80) 72%, rgba(6, 9, 15, 0.0) 100%);
      padding: 26px 0 12px;
    }}
    .ed-threshold-inner {{
      display: flex; align-items: center; justify-content: space-between;
      flex-wrap: wrap; gap: 14px 28px;
    }}
    .ed-threshold-when {{
      font-size: 0.96rem; font-weight: 600; font-variant-numeric: tabular-nums;
    }}
    .ed-threshold-where {{
      font-size: 0.9rem; color: rgba(245, 242, 234, 0.82); margin-top: 3px;
    }}
    .ed-nocturne-cap-row {{ display: flex; justify-content: flex-end; padding-top: 6px; }}

    /* --- 구성 3: split-panorama (하단 피사체 보존 파노라마 · 비대칭 분할 표지) --- */
    .ed-cover-split {{ border-bottom: 1px solid var(--ed-rule); }}
    .ed-cover-split.is-night-dome {{ background: #080D16; color: #F4F2EC; border-bottom-color: #1E2636; }}
    .ed-cover-split.is-night-dome .ed-subtitle-official,
    .ed-cover-split.is-night-dome .ed-subtitle-topic {{ color: rgba(244, 242, 236, 0.76); }}
    .ed-split-grid {{
      display: grid; grid-template-columns: 1.18fr 0.96fr; gap: 32px 44px;
      align-items: center; padding-top: 30px; padding-bottom: 30px;
    }}
    .ed-split-lecture-spotlight {{
      margin: 16px 0 6px; padding: 12px 15px;
      border-left: 3px solid var(--ed-accent);
      background: rgba(128, 128, 128, 0.06);
    }}
    .ed-split-spk-kicker {{
      font-size: 0.76rem; font-weight: 700; letter-spacing: 0.04em;
      color: var(--ed-accent); margin-bottom: 3px; text-transform: uppercase;
    }}
    .ed-cover-split.is-night-dome .ed-split-spk-kicker {{ color: #F5B95F; }}
    .ed-split-spk-who {{ font-size: 1.02rem; line-height: 1.4; }}
    .ed-split-spk-aff {{ font-size: 0.88rem; opacity: 0.82; }}
    .ed-split-talk-title {{
      margin-top: 5px; font-weight: 700; font-size: 1.06rem; line-height: 1.36;
    }}
    .ed-split-abs-lead {{
      margin: 6px 0 0; font-size: 0.88rem; line-height: 1.52; opacity: 0.86;
    }}
    .ed-split-more-spks {{ margin-top: 5px; font-size: 0.83rem; opacity: 0.78; }}
    /* --- 구성 3-0: schedule-strip (일정 중심: 얕은 사진 띠 + 간결한 제목 + 시간표 바로 진입) --- */
    .ed-cover-schedule-strip {{
      border-bottom: 1.5px solid var(--ed-rule-strong);
      background: var(--ed-bg);
    }}
    .ed-strip-photo-band {{ margin: 0; width: 100%; }}
    .ed-strip-band-frame {{
      width: 100%; height: 138px; overflow: hidden;
      background: var(--ed-band); border-bottom: 1px solid var(--ed-rule);
    }}
    .ed-strip-picture, .ed-strip-picture img {{
      display: block; width: 100%; height: 100%;
      object-fit: var(--ed-photo-fit, cover);
      object-position: var(--ed-desk-focal, 50% 50%);
      filter: brightness(var(--ed-photo-brightness, 1)) contrast(var(--ed-photo-contrast, 1));
    }}
    .ed-strip-cap-wrap {{ display: flex; justify-content: flex-end; padding-top: 2px; }}
    .ed-strip-compact-header {{ padding-top: 14px; padding-bottom: 14px; }}
    .ed-strip-host {{
      display: block; font-size: 0.8rem; font-weight: 650; color: var(--ed-muted); margin-bottom: 4px;
    }}
    .ed-cover-schedule-strip .ed-h1,
    .ed-cover-schedule-strip .ed-h1.is-display,
    .ed-cover-schedule-strip .ed-h1.is-long {{
      font-size: clamp(1.52rem, 2.7vw, 2.35rem);
      line-height: 1.16;
    }}
    .ed-cover-schedule-strip .ed-subtitle-official,
    .ed-cover-schedule-strip .ed-subtitle-topic {{
      margin-top: 4px; font-size: 0.9rem;
    }}
    .ed-strip-meta-row {{
      margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--ed-rule);
      display: flex; align-items: center; justify-content: space-between;
      flex-wrap: wrap; gap: 10px 18px; font-size: 0.9rem;
    }}
    .ed-strip-facts {{ display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 7px; }}
    @media (max-width: 760px) {{
      .ed-strip-band-frame {{ height: 96px; }}
      .ed-strip-picture img {{ object-position: var(--ed-mob-focal, var(--ed-desk-focal, 50% 50%)); }}
    }}
    .ed-cover-split .ed-h1.is-display {{ font-size: clamp(2.1rem, 4.1vw, 3.7rem); }}
    .ed-kicker-host {{ font-size: 0.84rem; font-weight: 600; letter-spacing: 0.04em; opacity: 0.78; margin-bottom: 12px; }}
    .ed-split-dl {{
      margin: 22px 0 24px; padding-top: 14px; border-top: 1px solid currentColor;
      display: grid; gap: 10px;
    }}
    .ed-split-dl > div {{ display: grid; grid-template-columns: 64px 1fr; gap: 12px; font-size: 0.93rem; }}
    .ed-split-dl dt {{ font-weight: 650; opacity: 0.72; }}
    .ed-split-dl dd {{ margin: 0; font-variant-numeric: tabular-nums; }}
    .ed-split-figure {{ margin: 0; }}
    .ed-split-frame {{
      width: 100%; aspect-ratio: 3 / 2; overflow: hidden;
      background: #0D131F; border: 1px solid rgba(128,128,128,0.22);
    }}
    .ed-split-picture, .ed-split-picture img {{
      display: block; width: 100%; height: 100%;
      object-fit: var(--ed-photo-fit, cover);
      object-position: var(--ed-desk-focal, 50% 50%);
      filter: brightness(var(--ed-photo-brightness, 1)) contrast(var(--ed-photo-contrast, 1));
    }}
    @media (max-width: 680px) {{
      .ed-band-picture img, .ed-nocturne-picture img, .ed-split-picture img {{
        object-position: var(--ed-mob-focal, var(--ed-desk-focal, 50% 50%));
      }}
    }}

    /* --- 구성 4: monograph-ledger (순수 활자 공개 대체본 · 장문 제목 · 연속 강연) --- */
    .ed-cover-monograph {{
      padding: 44px 0 34px;
      border-bottom: 1px solid var(--ed-rule-strong);
    }}
    .ed-monograph-host {{
      margin: 0 0 10px; font-size: 0.88rem; color: var(--ed-muted); font-weight: 600;
    }}
    .ed-monograph-top {{ padding-bottom: 26px; border-bottom: 1px solid var(--ed-rule-strong); }}
    .ed-monograph-columns {{
      display: grid; grid-template-columns: 1.15fr 1fr; gap: 28px 48px; padding-top: 20px;
    }}
    .ed-mono-row {{
      display: grid; grid-template-columns: 76px 1fr; gap: 12px;
      padding: 7px 0; border-bottom: 1px solid var(--ed-rule); font-size: 0.95rem;
    }}
    .ed-mono-k {{ color: var(--ed-muted); font-weight: 600; }}
    .ed-mono-v {{ font-variant-numeric: tabular-nums; }}
    .ed-mono-actions {{ padding-top: 18px; }}
    .ed-monograph-index {{ display: grid; align-content: start; }}
    .ed-ledger-day {{
      display: grid; grid-template-columns: 58px 1fr auto; gap: 12px; align-items: baseline;
      padding: 9px 0; border-bottom: 1px solid var(--ed-rule);
      text-decoration: none; font-size: 0.93rem;
    }}
    .ed-ledger-day:hover {{ color: var(--ed-accent); }}
    .ed-ledger-num {{ font-family: var(--ed-font-mono); font-size: 0.85rem; font-weight: 600; }}
    .ed-ledger-hrs {{ font-variant-numeric: tabular-nums; font-size: 0.85rem; color: var(--ed-muted); }}

    /* --- 한 줄 공지 띠 (일정 접근 지연 방지) --- */
    .ed-notice-strip {{
      border-bottom: 1px solid var(--ed-rule);
      background: var(--ed-surface);
    }}
    .ed-notice-inner {{
      padding-top: 7px; padding-bottom: 7px;
      display: flex; align-items: baseline; justify-content: space-between;
      flex-wrap: wrap; gap: 8px 20px; font-size: 0.91rem;
    }}
    .ed-notice-lead {{ display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px 12px; flex: 1 1 520px; }}
    .ed-notice-tag {{
      font-size: 0.76rem; font-weight: 700; letter-spacing: 0.04em;
      text-transform: uppercase; color: var(--ed-ink);
      border: 1px solid var(--ed-rule-strong); padding: 1px 6px;
    }}
    .ed-notice-date {{ font-variant-numeric: tabular-nums; color: var(--ed-muted); font-size: 0.85rem; }}
    .ed-notice-text {{ margin: 0; }}
    .ed-notice-more summary {{ cursor: pointer; font-size: 0.84rem; color: var(--ed-muted); white-space: nowrap; }}
    .ed-notice-list {{
      margin: 8px 0 2px; padding-left: 0; list-style: none; width: 100%;
      border-top: 1px solid var(--ed-rule); padding-top: 8px;
    }}
    .ed-notice-list li {{ display: flex; gap: 12px; padding: 4px 0; font-size: 0.88rem; }}
    .ed-notice-list time {{ flex: 0 0 92px; font-variant-numeric: tabular-nums; color: var(--ed-muted); }}

    /* --- 공통 본문 섹션 --- */
    .ed-section {{ padding: 34px 0; border-bottom: 1px solid var(--ed-rule); }}
    .ed-program-section {{ padding-top: 22px; }}
    .ed-sec-header {{
      display: flex; align-items: baseline; justify-content: space-between;
      flex-wrap: wrap; gap: 10px 20px; margin-bottom: 20px;
    }}
    .ed-sec-header h2 {{
      margin: 0; font-family: var(--ed-font-title);
      font-size: clamp(1.38rem, 2vw, 1.72rem); letter-spacing: -0.02em;
    }}
    .ed-sec-meta {{ margin: 4px 0 0; font-size: 0.88rem; color: var(--ed-muted); }}
    .ed-util-link {{ font-size: 0.88rem; font-weight: 500; }}

    /* --- 프로그램 날짜 탭 (따뜻한 창빛 강조색은 현재 선택된 날짜 한 곳에만 사용) --- */
    .ed-day-tabs {{
      display: flex; flex-wrap: wrap; gap: 0 22px;
      border-bottom: 1px solid var(--ed-rule);
      margin-bottom: 22px;
    }}
    .ed-day-tab {{
      background: none; border: 0; border-bottom: 3px solid transparent;
      padding: 10px 2px 11px; margin-bottom: -1px;
      font: inherit; font-size: 0.96rem; font-weight: 500;
      color: var(--ed-muted); cursor: pointer;
    }}
    .ed-day-tab:hover {{ color: var(--ed-ink); }}
    .ed-day-tab.is-active {{
      color: var(--ed-accent);
      border-bottom-color: var(--ed-accent);
      font-weight: 700;
    }}
    .ed-track-bar {{ display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }}
    .ed-track-chip {{
      background: transparent; border: 1px solid var(--ed-rule); color: var(--ed-muted);
      padding: 5px 12px; font: inherit; font-size: 0.85rem; cursor: pointer;
    }}
    .ed-track-chip.is-active {{ border-color: var(--ed-ink); color: var(--ed-ink); font-weight: 600; background: var(--ed-surface); }}

    /* 자바스크립트가 없어도 모든 날짜 패널이 그대로 읽히고, JS 활성화 시에만 선택 탭 필터가 작동 */
    html.js-ready .ed-day-panel {{ display: none; }}
    html.js-ready .ed-day-panel.is-active {{ display: block; }}
    .ed-day-panel + .ed-day-panel {{ margin-top: 32px; }}
    html.js-ready .ed-day-panel + .ed-day-panel {{ margin-top: 0; }}
    html.js-ready.show-all-days .ed-day-panel {{ display: block; }}
    html.js-ready.show-all-days .ed-day-panel + .ed-day-panel {{ margin-top: 36px; }}

    .ed-day-heading {{
      display: flex; align-items: baseline; justify-content: space-between;
      flex-wrap: wrap; gap: 8px; padding-bottom: 10px;
      border-bottom: 1px solid var(--ed-rule-strong);
    }}
    .ed-day-title-wrap {{ display: flex; align-items: baseline; gap: 10px; }}
    .ed-day-heading h3 {{ margin: 0; font-size: 1.08rem; font-weight: 650; }}
    .ed-day-kind {{
      font-size: 0.76rem; font-weight: 700; padding: 1px 7px;
      border: 1px solid var(--ed-rule-strong);
    }}
    .ed-day-kind.is-pre {{ background: var(--ed-surface); color: var(--ed-muted); border-color: var(--ed-rule); }}
    .ed-day-iso {{ font-variant-numeric: tabular-nums; font-size: 0.86rem; color: var(--ed-muted); }}
    .ed-day-note {{ margin: 10px 0 4px; font-size: 0.91rem; color: var(--ed-muted); }}

    /* 시간표 본문: 16.5~17px, 행간 1.5, 고정 폭 숫자, 시각 열 고정 + 제목 열 가변 폭, 생략부호 금지 */
    .ed-sched-table {{ width: 100%; }}
    .ed-sched-row {{
      display: grid;
      grid-template-columns: var(--ed-time-col) var(--ed-who-col) minmax(0, 1fr);
      gap: 8px 24px;
      align-items: baseline;
      padding: 14px 0;
      border-bottom: 1px solid var(--ed-rule);
      font-size: 1.04rem; /* 16.6px */
      line-height: 1.5;
    }}
    .ed-sched-row:target {{
      background: rgba(158, 86, 16, 0.08);
      padding-left: 10px; padding-right: 10px; margin-left: -10px; margin-right: -10px;
    }}
    .ed-sched-row.is-kind-registration,
    .ed-sched-row.is-kind-break,
    .ed-sched-row.is-kind-meal,
    .ed-sched-row.is-kind-other {{
      color: var(--ed-muted);
      font-size: 0.97rem;
      padding-top: 10px; padding-bottom: 10px;
    }}
    .ed-col-time {{
      font-variant-numeric: tabular-nums;
      font-weight: 600;
      white-space: nowrap;
    }}
    .ed-time-tba {{ font-size: 0.88rem; font-weight: 500; color: var(--ed-muted); }}
    .ed-row-speaker {{ font-weight: 650; text-decoration: none; border-bottom: 1px solid var(--ed-rule-strong); }}
    .ed-row-speaker:hover {{ color: var(--ed-accent); border-bottom-color: var(--ed-accent); }}
    .ed-row-speaker-inline {{ font-weight: 550; font-size: 0.96rem; }}
    .ed-row-aff {{ display: block; font-size: 0.86rem; color: var(--ed-muted); margin-top: 1px; }}
    .ed-topic-head {{ display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; }}
    .ed-topic-title {{ font-weight: 500; }}
    .ed-sched-row.is-tba-title .ed-topic-title {{ color: var(--ed-muted); font-weight: 400; }}
    .ed-row-room {{ font-size: 0.83rem; color: var(--ed-subtle); }}
    .ed-row-track {{
      font-size: 0.76rem; font-weight: 650; padding: 1px 6px;
      border: 1px solid var(--ed-rule); background: var(--ed-surface);
    }}
    .ed-row-note {{ margin: 4px 0 0; font-size: 0.88rem; color: var(--ed-muted); }}
    .ed-talk-details {{ margin-top: 6px; font-size: 0.91rem; }}
    .ed-talk-details summary {{
      cursor: pointer; color: var(--ed-muted); font-size: 0.84rem; display: inline-block;
    }}
    .ed-talk-details summary:hover {{ color: var(--ed-ink); }}
    .ed-talk-details-body {{
      margin-top: 8px; padding: 12px 14px;
      background: var(--ed-surface); border-left: 2px solid var(--ed-ink);
    }}
    .ed-abs-text, .ed-abs-pending {{ margin: 0 0 10px; line-height: 1.62; }}
    .ed-abs-pending {{ color: var(--ed-muted); font-size: 0.88rem; }}
    .ed-detail-actions {{ display: flex; flex-wrap: wrap; gap: 10px 16px; align-items: center; font-size: 0.84rem; }}
    .ed-permalink-btn {{
      background: none; border: 1px solid var(--ed-rule-strong); color: var(--ed-ink);
      font: inherit; font-size: 0.8rem; padding: 3px 9px; cursor: pointer;
    }}

    /* 연속 강연 시리즈(series-axis) 2×2 원장 */
    .ed-series-grid {{
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 40px; border-top: 1px solid var(--ed-rule-strong);
    }}
    .ed-series-item {{
      padding: 20px 0; border-bottom: 1px solid var(--ed-rule);
      display: flex; flex-direction: column; justify-content: space-between;
    }}
    .ed-series-head {{
      display: flex; justify-content: space-between; gap: 12px;
      font-size: 0.86rem; color: var(--ed-muted); font-variant-numeric: tabular-nums;
      margin-bottom: 8px;
    }}
    .ed-series-ord {{ font-weight: 700; color: var(--ed-ink); }}
    .ed-series-title {{
      margin: 0 0 10px; font-family: var(--ed-font-title);
      font-size: 1.24rem; line-height: 1.35;
    }}
    .ed-series-who {{ font-size: 0.95rem; }}
    .ed-spk-aff {{ color: var(--ed-muted); margin-left: 6px; font-size: 0.88rem; }}

    /* --- 초청 연사 색인 (가짜 아바타 금지, 양방향 세션 이동) --- */
    .ed-spk-grid {{
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 44px; border-top: 1px solid var(--ed-rule-strong);
    }}
    .ed-spk-card {{
      display: flex; align-items: flex-start; gap: 16px;
      padding: 15px 0; border-bottom: 1px solid var(--ed-rule);
    }}
    .ed-spk-card:target {{
      background: rgba(158, 86, 16, 0.08);
      padding-left: 10px; padding-right: 10px; margin-left: -10px; margin-right: -10px;
    }}
    .ed-spk-photo {{
      flex: 0 0 64px; width: 64px; height: 80px; object-fit: cover;
      border: 1px solid var(--ed-rule);
    }}
    .ed-spk-card-body {{ flex: 1 1 auto; min-width: 0; }}
    .ed-spk-name-line {{ display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 10px; }}
    .ed-spk-name {{ margin: 0; font-size: 1.05rem; font-weight: 650; }}
    .ed-spk-roman {{ font-size: 0.86rem; color: var(--ed-muted); }}
    .ed-spk-card-aff {{ font-size: 0.9rem; color: var(--ed-muted); margin-top: 2px; }}
    .ed-spk-sessions {{ margin-top: 7px; display: grid; gap: 4px; }}
    .ed-spk-session-link {{
      display: inline-flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline;
      font-size: 0.85rem; text-decoration: none; color: var(--ed-ink);
    }}
    .ed-spk-session-link:hover {{ color: var(--ed-accent); text-decoration: underline; }}
    .ed-sess-when {{ font-variant-numeric: tabular-nums; color: var(--ed-muted); }}
    .ed-return-talk-btn {{
      background: var(--ed-surface); border: 1px solid var(--ed-rule-strong);
      font: inherit; font-size: 0.86rem; padding: 6px 12px; cursor: pointer;
    }}
    .ed-email-btn {{
      background: none; border: 1px solid var(--ed-rule); color: var(--ed-muted);
      font: inherit; font-size: 0.76rem; padding: 1px 7px; cursor: pointer;
    }}

    /* --- 참가 등록 --- */
    .ed-reg-status-pill {{
      font-size: 0.83rem; font-weight: 650; padding: 4px 10px;
      border: 1px solid var(--ed-rule-strong); background: var(--ed-surface);
    }}
    .ed-reg-status-pill.is-open {{ border-color: var(--ed-accent); color: var(--ed-accent); }}
    .ed-reg-summary {{
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px 28px; margin: 0 0 24px; padding: 16px 0;
      border-top: 1px solid var(--ed-rule-strong); border-bottom: 1px solid var(--ed-rule);
    }}
    .ed-reg-summary dt {{ font-size: 0.82rem; color: var(--ed-muted); margin-bottom: 4px; }}
    .ed-reg-summary dd {{ margin: 0; font-weight: 600; font-size: 0.96rem; }}
    .ed-reg-form {{ max-width: 780px; }}
    .ed-form-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 14px 20px; margin-bottom: 16px; }}
    .ed-field {{ display: flex; flex-direction: column; gap: 5px; font-size: 0.88rem; font-weight: 550; }}
    .ed-field-wide {{ grid-column: 1 / -1; }}
    .ed-field input {{
      min-height: 40px; padding: 8px 10px; font: inherit; font-size: 0.95rem;
      border: 1px solid var(--ed-rule-strong); background: var(--ed-surface); color: var(--ed-ink);
    }}
    .ed-fieldset {{
      border: 1px solid var(--ed-rule); padding: 12px 16px; margin: 0 0 14px;
    }}
    .ed-fieldset legend {{ font-size: 0.88rem; font-weight: 650; padding: 0 6px; }}
    .ed-radio-row, .ed-check-row {{
      display: flex; align-items: flex-start; gap: 9px; padding: 6px 0;
      font-size: 0.92rem; cursor: pointer;
    }}
    .ed-opt-note {{ display: block; color: var(--ed-muted); font-size: 0.82rem; }}
    .ed-privacy-box {{ margin: 10px 0; font-size: 0.86rem; }}
    .ed-privacy-box summary {{ cursor: pointer; color: var(--ed-muted); }}
    .ed-privacy-text {{
      margin-top: 8px; padding: 10px 12px; background: var(--ed-surface);
      border: 1px solid var(--ed-rule); white-space: pre-line; line-height: 1.55;
    }}
    .ed-form-submit-row {{ display: flex; align-items: center; flex-wrap: wrap; gap: 14px; margin-top: 14px; }}
    .ed-form-status {{ margin: 0; font-size: 0.9rem; }}
    .ed-reg-inactive {{ margin: 8px 0 0; color: var(--ed-muted); max-width: 680px; }}

    /* --- 행사장 및 오시는 길 --- */
    .ed-venue-card {{
      display: flex; align-items: baseline; justify-content: space-between;
      flex-wrap: wrap; gap: 12px 24px; padding: 16px 0;
      border-top: 1px solid var(--ed-rule-strong); border-bottom: 1px solid var(--ed-rule);
      margin-bottom: 20px;
    }}
    .ed-venue-place {{ font-size: 1.12rem; font-weight: 650; }}
    .ed-venue-addr {{ font-size: 0.94rem; color: var(--ed-muted); margin-top: 3px; }}
    .ed-copy-feedback {{ font-size: 0.84rem; color: var(--ed-accent); margin-left: 10px; }}
    .ed-venue-dir-note {{ font-size: 0.9rem; color: var(--ed-muted); margin: 0 0 18px; }}
    .ed-routes-grid {{
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px 40px;
    }}
    .ed-route-item {{ border-top: 1px solid var(--ed-rule); padding-top: 14px; }}
    .ed-route-item h3 {{ margin: 0 0 6px; font-size: 1rem; }}
    .ed-route-sub, .ed-route-note {{ margin: 4px 0; font-size: 0.86rem; color: var(--ed-muted); }}
    .ed-route-steps {{ margin: 8px 0; padding-left: 18px; font-size: 0.92rem; line-height: 1.56; }}
    .ed-route-steps li + li {{ margin-top: 4px; }}
    .ed-route-src {{ font-size: 0.83rem; color: var(--ed-muted); }}
    .ed-taxi-card {{
      margin: 10px 0; padding: 10px 12px; background: var(--ed-surface);
      border: 1px solid var(--ed-rule-strong);
    }}
    .ed-taxi-label {{ font-size: 0.78rem; font-weight: 700; color: var(--ed-muted); margin-bottom: 4px; }}
    .ed-taxi-pre {{ margin: 0 0 6px; font-family: var(--ed-font-body); font-size: 0.9rem; white-space: pre-wrap; }}

    /* --- 위원회 · 후원 · 판권 --- */
    .ed-comm-grid {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px 40px; }}
    .ed-comm-group h3, .ed-sponsors-bar h3 {{
      margin: 0 0 10px; font-size: 0.92rem; text-transform: uppercase;
      letter-spacing: 0.03em; color: var(--ed-muted);
      border-bottom: 1px solid var(--ed-rule); padding-bottom: 6px;
    }}
    .ed-comm-list {{ margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: 0.93rem; }}
    .ed-comm-aff {{ color: var(--ed-muted); }}
    .ed-sponsors-bar {{ margin-top: 28px; }}
    .ed-sponsors-list {{ display: flex; flex-wrap: wrap; align-items: center; gap: 16px 28px; }}
    .ed-sponsor-item {{ display: inline-flex; align-items: center; gap: 10px; text-decoration: none; font-size: 0.92rem; font-weight: 550; }}
    .ed-sponsor-logo {{ height: 30px; width: auto; max-width: 180px; object-fit: contain; }}
    .ed-footer {{ padding: 26px 0 40px; font-size: 0.86rem; color: var(--ed-muted); }}
    .ed-footer-inner {{ display: flex; align-items: flex-end; justify-content: space-between; flex-wrap: wrap; gap: 16px; }}
    .ed-footer-org, .ed-footer-updated {{ margin: 0; }}
    .ed-footer-updated {{ font-size: 0.8rem; margin-top: 3px; font-variant-numeric: tabular-nums; }}

    /* 이메일 확인 모달 */
    .ed-modal-backdrop {{
      position: fixed; inset: 0; background: rgba(12, 15, 20, 0.56);
      display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 200;
    }}
    .ed-modal-backdrop[hidden] {{ display: none; }}
    .ed-modal {{
      background: var(--ed-surface); color: var(--ed-ink);
      border: 1px solid var(--ed-rule-strong); padding: 20px 22px; width: 100%; max-width: 360px;
    }}
    .ed-modal h3 {{ margin: 0 0 8px; font-size: 1.02rem; }}
    .ed-modal-row {{ display: flex; gap: 8px; align-items: center; margin: 10px 0; }}
    .ed-modal input {{ flex: 1; min-height: 36px; padding: 6px 8px; font: inherit; border: 1px solid var(--ed-rule-strong); }}


    /* --- v4.2 주제 일러스트 표지(ed-cover-illustrated) 및 세션 픽토그램 행 --- */
    .ed-cover-illustrated {{
      background: var(--ed-bg);
      padding-top: 34px;
      position: relative;
      overflow: hidden;
    }}
    .ed-illust-canvas {{
      position: relative;
      display: flex;
      flex-direction: column;
    }}
    .ed-illust-copy {{
      position: relative;
      z-index: 3;
      width: 53%;
      max-width: 680px;
      padding-bottom: 18px;
    }}
    .ed-illust-host {{
      margin: 0 0 10px;
      font-size: 0.88rem;
      font-weight: 650;
      letter-spacing: 0.03em;
      color: var(--ed-muted);
    }}
    .ed-illust-facts {{
      margin-top: 20px;
      padding-top: 14px;
      border-top: 1.5px solid var(--ed-rule-strong);
      display: grid;
      gap: 8px;
      font-size: 0.96rem;
    }}
    .ed-illust-fact-row {{
      display: grid;
      grid-template-columns: 56px 1fr;
      gap: 10px;
      align-items: baseline;
    }}
    .ed-illust-actions {{
      margin-top: 18px;
    }}
    .ed-illust-plate-wrap {{
      margin: -315px 0 0;
      position: relative;
      z-index: 1;
      width: 100%;
    }}
    .ed-illust-svg-frame {{
      width: 100%;
      overflow: hidden;
    }}
    .ed-illust-svg-frame > svg {{
      width: 100%;
      height: auto;
      display: block;
    }}
    .ed-illust-caption {{
      margin-top: 8px;
      font-size: 0.8rem;
      color: var(--ed-muted);
      text-align: right;
    }}
    .ed-illust-bridge-wrap {{
      margin-top: 4px;
    }}
    .ed-illust-bridge-svg {{
      width: 100%;
      height: 46px;
      display: block;
    }}
    html[data-motion-active="1"] #layer-motion-orbit,
    html[data-motion-active="1"] #layer-motion-ribbon,
    html[data-motion-active="1"] #layer-motion-congruence,
    html[data-motion-active="1"] #layer-motion-synthesis {{
      animation: ed-illust-layer-settle 0.95s cubic-bezier(0.22, 1, 0.36, 1) both;
    }}
    @keyframes ed-illust-layer-settle {{
      from {{ transform: translateY(6px); }}
      to {{ transform: translateY(0); }}
    }}

    /* 주제 세션 바로가기 칩 (16px 전용 픽토그램) */
    .ed-session-jump-rail {{
      display: flex;
      flex-wrap: wrap;
      gap: 8px 10px;
      margin: 0 0 20px;
      padding: 12px 0 14px;
      border-top: 1px solid var(--ed-rule);
      border-bottom: 1px solid var(--ed-rule);
    }}
    .ed-session-jump-chip {{
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 6px 12px;
      background: var(--ed-surface);
      border: 1px solid var(--ed-rule);
      text-decoration: none;
      font-size: 0.88rem;
      font-weight: 600;
    }}
    .ed-session-jump-chip:hover {{
      border-color: var(--ed-accent);
    }}
    .ed-jump-ord {{
      font-variant-numeric: tabular-nums;
      font-size: 0.78rem;
      color: var(--ed-accent);
      font-weight: 700;
    }}
    .ed-jump-picto {{
      display: inline-flex;
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }}
    .ed-jump-picto svg {{ width: 16px; height: 16px; display: block; }}

    /* 프로그램 표 내 주제 세션 표제 행: 번호 -> 24px 픽토그램 -> 전체 세션명 -> 시간 */
    .ed-sched-session-head {{
      margin-top: 18px;
      padding: 14px 14px 12px;
      background: var(--ed-surface);
      border-top: 2px solid var(--ed-rule-strong);
      border-bottom: 1px solid var(--ed-rule);
    }}
    .ed-sched-session-head:first-child {{ margin-top: 0; }}
    .ed-sess-head-main {{
      display: flex;
      align-items: center;
      gap: 11px;
    }}
    .ed-sess-ord {{
      font-variant-numeric: tabular-nums;
      font-size: 0.84rem;
      font-weight: 750;
      letter-spacing: 0.03em;
      color: var(--ed-accent);
      flex-shrink: 0;
      min-width: 26px;
    }}
    .ed-sess-picto {{
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      flex-shrink: 0;
    }}
    .ed-sess-picto svg {{
      width: 24px;
      height: 24px;
      display: block;
    }}
    .ed-sess-title {{
      margin: 0;
      font-family: var(--ed-font-title);
      font-size: 1.12rem;
      font-weight: 700;
      line-height: 1.32;
      color: var(--ed-ink);
      flex: 1 1 auto;
    }}
    .ed-sess-time {{
      margin-left: auto;
      font-variant-numeric: tabular-nums;
      font-size: 0.92rem;
      font-weight: 650;
      color: var(--ed-muted);
      white-space: nowrap;
      flex-shrink: 0;
    }}
    .ed-sess-summary {{
      margin: 6px 0 0 37px;
      font-size: 0.88rem;
      color: var(--ed-muted);
    }}

    /* --- 태블릿 & 모바일 반응형 (390px 여백 20px, 320px 및 200% 확대 가로 넘침 0px) --- */
    @media (max-width: 1024px) {{
      :root {{ --ed-margin: 36px; --ed-time-col: 132px; --ed-who-col: 196px; }}
      .ed-split-grid {{ grid-template-columns: 1fr; gap: 22px; }}
      .ed-monograph-columns {{ grid-template-columns: 1fr; }}
      .ed-illust-copy {{ width: 100%; max-width: none; }}
      .ed-illust-plate-wrap {{ margin-top: 0; }}
    }}
    @media (max-width: 760px) {{
      :root {{ --ed-margin: 20px; }}
      .ed-masthead-inner {{ flex-wrap: wrap; gap: 6px 12px; }}
      .ed-nav-link {{ font-size: 0.9rem; min-height: 36px; display: inline-flex; align-items: center; }}
      .ed-lang-switch {{ padding-left: 8px; }}
      .ed-window-datum-rail .ed-motion-intro-tick,
      .ed-window-datum-rail .ed-motion-scroll-rule {{ left: 0; }}

      /* 모바일 H1: '정기 정수론 학회'와 '2027'의 행을 자연스럽게 분리하고 단어 끝 1글자 고립 방지 */
      .ed-cover-band {{ padding-top: 22px; }}
      .ed-title-plane {{ padding-bottom: 14px; }}
      .ed-h1.is-display {{
        font-size: clamp(1.92rem, 8.2vw, 2.45rem);
        flex-direction: column; align-items: flex-start; gap: 2px;
      }}
      .ed-h1-year {{ margin-left: 0; font-size: 0.62em; }}
      .ed-meta-rail {{
        grid-template-columns: 1fr; gap: 8px; padding: 10px 0 12px; font-size: 0.88rem;
      }}
      .ed-band-frame {{ height: 216px; }}

      /* 안 Ⅱ 모바일: 가로 사진을 화면 전체 높이에 강제 확대하지 않고 상단 암부 제목과 원래 비율(16:10) 사진을 잇고 바로 첫날 일정으로 연결 */
      .ed-cover-nocturne {{ height: auto; min-height: 0; max-height: none; }}
      .ed-cover-nocturne .ed-masthead.is-dark {{ background: #06090F; }}
      .ed-nocturne-upper {{ background: #06090F; padding: 16px 0 12px; margin-bottom: 0; }}
      .ed-cover-nocturne .ed-h1 {{
        font-size: clamp(1.88rem, 8vw, 2.35rem);
        flex-direction: column; align-items: flex-start; gap: 2px;
      }}
      .ed-nocturne-stage {{
        position: relative; inset: auto; z-index: 1;
        height: auto; aspect-ratio: 16 / 10;
      }}
      .ed-nocturne-picture, .ed-nocturne-picture img {{
        height: 100%; aspect-ratio: 16 / 10;
      }}
      .ed-nocturne-threshold {{ background: #080C13; border-top: 1px solid rgba(245,242,234,0.14); padding: 12px 0 10px; }}

      .ed-illust-copy {{ width: 100%; max-width: none; padding-bottom: 12px; }}
      .ed-illust-plate-wrap {{ margin-top: 0; }}
      /* 모바일 390px/320px: 왼쪽 빈 종이 여백만 덜어내고 오른쪽 핵심 피사체(위성·연희자·합동류 격자)를 절대 자르지 않음 */
      .ed-illust-svg-frame > svg {{ width: 126%; margin-left: -26%; max-width: none; }}
      .ed-cover-illustrated {{ padding-top: 18px; }}
      /* 4.2 ④: 좁은 화면에서는 세션 시간을 다음 줄로 보낸다 */
      .ed-sess-head-main {{ flex-wrap: wrap; row-gap: 4px; }}
      .ed-sess-time {{ flex-basis: 100%; margin-left: 0; padding-left: 37px; font-size: 0.86rem; }}
      .ed-sess-summary {{ margin-left: 0; }}

      /* 모바일 시간표: 1줄에 시각 + 발표자, 2줄에 긴 제목 (표가 화면 밖으로 밀리지 않음) */
      .ed-sched-row {{
        grid-template-columns: auto 1fr;
        grid-template-areas:
          "time who"
          "topic topic";
        gap: 4px 12px;
        padding: 12px 0;
        font-size: 0.98rem;
      }}
      .ed-col-time {{ grid-area: time; font-size: 0.93rem; }}
      .ed-col-who {{ grid-area: who; text-align: right; }}
      .ed-row-aff {{ display: inline; margin-left: 4px; }}
      .ed-col-topic {{ grid-area: topic; margin-top: 2px; }}

      .ed-series-grid, .ed-spk-grid, .ed-routes-grid, .ed-comm-grid, .ed-form-grid, .ed-reg-summary {{
        grid-template-columns: minmax(0, 1fr);
      }}
      .ed-field, .ed-field-wide, .ed-field input, .ed-field select, .ed-field textarea {{
        grid-column: 1 / -1 !important;
        min-width: 0 !important;
        max-width: 100% !important;
        width: 100% !important;
      }}
    }}
    @media (max-height: 460px) {{
      .ed-masthead {{ position: relative; }}
      .ed-band-frame {{ height: 180px; }}
    }}
    /* =====================================================================
       conference-site 4.3 — 3종 비획일 편집 체제 (목판화 장서 / 지평선 기술축 / 수학 학술지 브로드시트)
       ===================================================================== */
    .ed-brand-cluster {{ display: flex; align-items: baseline; gap: 12px; min-width: 0; }}
    .ed-mast-coord {{
      font-family: var(--ed-font-mono); font-size: 0.72rem; font-weight: 600;
      letter-spacing: 0.08em; color: #933315; text-transform: uppercase;
      padding: 2px 7px; border: 1px solid rgba(147, 51, 21, 0.32); white-space: nowrap;
    }}
    .ed-mast-colophon {{
      font-family: var(--ed-font-mono); font-size: 0.74rem; letter-spacing: 0.05em;
      color: var(--ed-muted); white-space: nowrap;
    }}

    /* 1) 상단 탐색 차별화: overlay-book (남색 장서 러닝헤드) / technical-index (기술 색인 레일) / broadsheet-double (학술지 복선) */
    .ed-masthead.is-overlay-book {{
      position: relative;
      background: var(--ed-cover-ground, #091539);
      color: #FFECD0;
      border-bottom: 1px solid rgba(255, 236, 208, 0.14);
    }}
    .ed-masthead.is-overlay-book .ed-brand {{
      font-family: {FONT_STACK_SERIF};
      font-weight: 700; font-size: 0.98rem; letter-spacing: -0.02em; color: #FFECD0;
    }}
    .ed-masthead.is-overlay-book .ed-nav-link {{
      font-family: {FONT_STACK_SERIF}; color: #F5E5CB; font-size: 0.9rem;
    }}
    .ed-masthead.is-overlay-book .ed-nav-link[aria-current="location"] {{
      text-decoration-color: #FFCA72; color: #FFCA72;
    }}
    .ed-masthead.is-overlay-book .ed-motion-toggle,
    .ed-masthead.is-overlay-book .ed-lang-btn {{
      color: #FFECD0; border-color: rgba(255, 236, 208, 0.28);
    }}

    .ed-masthead.is-technical-index {{
      position: relative;
      background: var(--ed-cover-ground, #FFE9C6);
      color: #13294C;
      border-bottom: 1px solid rgba(19, 41, 76, 0.15);
    }}
    .ed-masthead.is-technical-index .ed-brand {{
      font-weight: 800; letter-spacing: -0.03em; color: #13294C;
    }}
    .ed-masthead.is-technical-index .ed-nav-link {{
      font-weight: 600; font-size: 0.87rem; padding: 5px 10px;
      border-radius: 2px; color: #13294C;
    }}
    .ed-masthead.is-technical-index .ed-nav-link[aria-current="location"] {{
      background: rgba(19, 41, 76, 0.08); text-decoration: none;
      border-bottom: 2px solid #D9481E;
    }}

    .ed-masthead.is-broadsheet-double {{
      position: sticky; top: 0;
      background: #FBFBF9;
      color: #141C2B;
      border-top: 2px solid #141C2B;
      border-bottom: 3px double #141C2B;
    }}
    .ed-masthead.is-broadsheet-double .ed-brand {{
      font-family: {FONT_STACK_SERIF}; font-weight: 700; font-size: 0.96rem;
    }}

    /* 2-A) 민속문화 계열: woodblock-plate (남색 목판화 + 좌측 30% 여백 & 별도 남색 지면 연결 + 상모 사각형 분해 연결) */
    .ed-cover-woodblock {{
      background: var(--ed-cover-ground, #091539);
      color: #FFECD0;
      position: relative;
      overflow: hidden;
    }}
    .ed-wb-stage-outer {{
      container-type: inline-size;
      width: 100%;
      background: var(--ed-cover-ground, #091239);
      display: flex;
      justify-content: center;
    }}
    .ed-wb-ground-extension {{ display: none; }}
    .ed-wb-stage {{
      position: relative;
      width: min(100%, 1520px);
      margin: 0 auto;
      display: grid;
      grid-template-columns: minmax(21.5rem, 29.5%) minmax(0, 70.5%);
      align-items: center;
      background: var(--ed-cover-ground, #091239);
    }}
    .ed-wb-figure {{
      margin: 0;
      width: 100%;
      position: relative;
      overflow: hidden;
      background: var(--ed-cover-ground, #091239);
    }}
    .ed-wb-picture {{
      display: block;
      width: 100%;
      position: relative;
      overflow: hidden;
    }}
    .ed-wb-picture::before {{
      content: "";
      position: absolute;
      inset: 0 auto 0 0;
      width: 24px;
      background: linear-gradient(to right, var(--ed-cover-ground, #091239) 0%, rgba(9, 18, 57, 0) 100%);
      pointer-events: none;
      z-index: 2;
    }}
    .ed-wb-picture img {{
      display: block;
      width: 140.45%;
      max-width: none;
      margin-left: -40.45%;
      height: auto;
    }}
    .ed-wb-copy {{
      position: relative;
      z-index: 3;
      padding: clamp(22px, 2.8vw, 40px) 14px clamp(22px, 2.8vw, 40px) clamp(24px, 4.4vw, 64px);
      color: #FFECD0;
    }}
    .ed-wb-kicker {{
      margin: 0 0 4px;
      font-size: clamp(0.82rem, 1.02vw, 0.96rem);
      font-weight: 600;
      letter-spacing: 0.04em;
      color: #FFCA72;
      line-height: 1.5;
    }}
    .ed-wb-subkicker {{
      margin: 0 0 14px;
      font-size: 0.84rem;
      color: rgba(255, 202, 114, 0.88);
    }}
    .ed-wb-h1 {{
      margin: 12px 0 10px;
      font-family: {FONT_STACK_SERIF};
      font-weight: 600;
      font-synthesis-weight: none;
      -webkit-text-stroke: 0.35px rgba(255, 236, 208, 0.45);
      -webkit-font-smoothing: antialiased;
      font-size: clamp(2.95rem, 3.85cqw, 3.65rem);
      line-height: 1.16;
      letter-spacing: -0.038em;
      color: #FFECD0;
      font-variant-numeric: lining-nums proportional-nums;
    }}
    .ed-wb-en-sub {{
      margin: 0 0 20px;
      font-family: {FONT_STACK_SERIF};
      font-size: clamp(0.86rem, 1.05vw, 0.98rem);
      color: rgba(255, 236, 208, 0.78);
      line-height: 1.45;
    }}
    .ed-wb-meta {{
      margin: 0 0 18px;
      padding-top: 12px;
      border-top: 1px solid rgba(255, 236, 208, 0.24);
      font-family: {FONT_STACK_SERIF};
      font-size: clamp(0.84rem, 1.02cqw, 0.96rem);
      line-height: 1.65;
      color: #F7E7CE;
      font-variant-numeric: tabular-nums lining-nums;
    }}
    .ed-wb-when {{ font-weight: 600; margin-bottom: 4px; }}
    .ed-wb-where {{ color: rgba(255, 236, 208, 0.9); }}
    .ed-cover-woodblock .ed-fact-tz {{
      font-size: 0.76rem; opacity: 0.75; margin-left: 4px;
    }}
    .ed-cover-woodblock .ed-copy-inline {{
      background: rgba(255, 236, 208, 0.08);
      color: #FFECD0;
      border: 1px solid rgba(255, 236, 208, 0.36);
      font-size: 0.75rem;
      padding: 2px 8px;
      margin-left: 6px;
      cursor: pointer;
    }}
    .ed-actions.is-woodblock {{
      display: flex; flex-wrap: wrap; align-items: center; gap: 14px;
    }}
    .ed-actions.is-woodblock .ed-cta-primary {{
      background: rgba(255, 236, 208, 0.12);
      color: #FFECD0;
      border: 1px solid #FFCA72;
      padding: 10px 18px;
      font-family: {FONT_STACK_SERIF};
      font-weight: 700;
      font-size: 0.93rem;
      text-decoration: none;
      letter-spacing: -0.01em;
    }}
    .ed-actions.is-woodblock .ed-cta-primary:hover {{
      background: #FFECD0; color: #091239;
    }}
    .ed-actions.is-woodblock .ed-cta-quiet {{
      color: #FFCA72; font-size: 0.88rem; text-decoration: underline;
      text-underline-offset: 4px;
    }}
    .ed-wb-caption {{
      padding: 8px clamp(20px, 4vw, 68px) 10px;
      font-size: 0.76rem;
      color: rgba(255, 236, 208, 0.66);
      background: var(--ed-cover-ground, #091239);
      text-align: right;
    }}
    .ed-wb-square-bridge {{
      width: 100%;
      line-height: 0;
      overflow: hidden;
    }}
    .ed-wb-bridge-svg {{
      display: block;
      width: 100%;
      height: 50px;
    }}
    .ed-wb-bridge-inner {{
      display: flex; align-items: center; gap: 10px;
    }}
    .ed-wb-sq {{
      display: inline-block;
      background: #FFECD0;
      border: 1.5px solid #091239;
      transform: rotate(-4deg);
    }}
    .ed-wb-sq.is-s1 {{ width: 14px; height: 14px; }}
    .ed-wb-sq.is-s2 {{ width: 11px; height: 11px; transform: rotate(2deg); }}
    .ed-wb-sq.is-s3 {{ width: 9px; height: 9px; background: #091239; border-color: #091239; }}
    .ed-wb-sq.is-s4 {{ width: 7px; height: 7px; background: #091239; border-color: #091239; opacity: 0.75; }}

    @media (min-width: 761px) and (max-width: 1120px) {{
      .ed-wb-stage {{
        grid-template-columns: minmax(280px, 35%) minmax(0, 65%);
      }}
      .ed-wb-copy {{
        padding: 28px 14px 28px 32px;
      }}
    }}
    @media (max-width: 760px) {{
      .ed-wb-stage {{
        grid-template-columns: 1fr;
      }}
      .ed-wb-copy {{
        width: 100%;
        padding: 24px 20px 18px;
      }}
      .ed-wb-picture::before {{
        inset: 0 auto auto 0;
        width: 52%;
        height: 16px;
        background: linear-gradient(to bottom, var(--ed-cover-ground, #091239) 0%, rgba(9, 18, 57, 0) 100%);
      }}
      .ed-wb-picture img {{
        width: 100%;
        margin-left: 0;
      }}
      .ed-wb-h1 {{ font-size: clamp(2.15rem, 9.5vw, 2.85rem); margin: 10px 0 8px; }}
      .ed-wb-en-sub {{ margin-bottom: 14px; }}
      .ed-wb-meta {{ font-size: 0.88rem; margin-bottom: 16px; padding-top: 10px; }}
      .ed-wb-figure {{ width: 100%; }}
      .ed-wb-caption {{ text-align: left; padding: 8px 20px 10px; font-size: 0.73rem; }}
    }}

    /* 2-B) 우주 워크숍 계열: horizon-plate (지구 곡률과 위성 구조 + 좌상단 굵은 고딕 3행 제목 궤도 비침범 + 200% 확대 자동 분리) */
    .ed-cover-horizon {{
      background: var(--ed-cover-ground, #FDE6C2);
      color: #13294C;
      position: relative;
      border-bottom: 1px solid rgba(19, 41, 76, 0.16);
    }}
    .ed-hz-stage-outer {{
      container-type: inline-size;
      width: 100%;
      background: var(--ed-cover-ground, #FDE6C2);
    }}
    .ed-hz-stage {{
      position: relative;
      width: min(100%, 1500px);
      margin: 0 auto;
      display: grid;
      grid-template-columns: 1fr;
      background: var(--ed-cover-ground, #FDE6C2);
    }}
    .ed-hz-copy {{
      grid-row: 1;
      grid-column: 1;
      position: relative;
      z-index: 3;
      width: min(92%, max(43.8%, 27rem));
      min-height: 25.7cqw;
      padding: 3.1cqw 0 12px 4.6cqw;
      color: #13294C;
    }}
    .ed-hz-figure {{
      grid-row: 2;
      grid-column: 1;
      margin: min(0px, max(-25.7cqw, calc(23.2rem - 51.5cqw))) 0 0;
      width: 100%;
      position: relative;
      z-index: 1;
    }}
    .ed-hz-picture {{
      display: block;
      width: 100%;
      position: relative;
    }}
    .ed-hz-picture::before {{
      content: "";
      position: absolute;
      inset: 0 auto auto 0;
      width: 65%;
      height: 18px;
      background: linear-gradient(to bottom, var(--ed-cover-ground, #FDE6C2) 0%, rgba(253, 230, 194, 0) 100%);
      pointer-events: none;
      z-index: 2;
    }}
    .ed-hz-picture img {{
      display: block;
      width: 100%;
      height: auto;
    }}
    .ed-hz-kicker {{
      margin: 0 0 8px;
      font-size: 0.8rem;
      font-weight: 800;
      letter-spacing: 0.12em;
      color: #933315;
      text-transform: uppercase;
    }}
    .ed-hz-h1 {{
      margin: 0 0 0.55cqw;
      font-family: {FONT_STACK_SANS};
      font-weight: 900;
      font-size: clamp(1.65rem, 3.22cqw, 3.16rem);
      line-height: 1.15;
      letter-spacing: -0.05em;
      color: #13294C;
    }}
    .ed-hz-en-sub {{
      margin: 0 0 12px;
      font-size: clamp(0.78rem, 0.92vw, 0.88rem);
      line-height: 1.4;
      color: rgba(19, 41, 76, 0.76);
      max-width: 46ch;
    }}
    .ed-hz-meta {{
      margin: 0 0 14px;
      font-size: clamp(0.84rem, 0.98vw, 0.94rem);
      line-height: 1.52;
      font-weight: 600;
      color: #13294C;
      font-variant-numeric: tabular-nums;
    }}
    .ed-cover-horizon .ed-copy-inline {{
      background: rgba(19, 41, 76, 0.06);
      color: #13294C;
      border: 1px solid rgba(19, 41, 76, 0.32);
      font-size: 0.74rem;
      padding: 1px 7px;
      margin-left: 6px;
      cursor: pointer;
    }}
    .ed-actions.is-horizon {{
      display: flex; flex-wrap: wrap; align-items: center; gap: 14px;
    }}
    .ed-actions.is-horizon .ed-cta-primary {{
      background: #13294C;
      color: #FFFDF8;
      border: none;
      border-left: 4px solid #D9481E;
      padding: 9px 17px;
      font-weight: 700;
      font-size: 0.9rem;
      text-decoration: none;
    }}
    .ed-actions.is-horizon .ed-cta-quiet {{
      color: #933315;
      font-weight: 700;
      font-size: 0.86rem;
      text-decoration: underline;
      text-underline-offset: 4px;
    }}
    .ed-hz-caption {{
      padding: 7px clamp(20px, 4.5vw, 72px) 10px;
      font-size: 0.75rem;
      color: rgba(19, 41, 76, 0.72);
      background: var(--ed-cover-ground, #FDE6C2);
    }}
    @container (max-width: 73.5rem) {{
      .ed-hz-copy {{
        width: 100%;
        min-height: 0;
        max-width: none;
        padding: 22px 4.5cqw 14px;
      }}
      .ed-hz-figure {{ margin-top: 0; }}
      .ed-hz-picture::before {{ width: 100%; }}
      .ed-hz-h1 {{ font-size: clamp(1.85rem, 5.4cqw, 2.55rem); }}
    }}
    @media (max-width: 1160px) {{
      .ed-hz-copy {{
        width: 100%;
        min-height: 0;
        max-width: none;
        padding: 24px clamp(20px, 4.5vw, 56px) 14px;
      }}
      .ed-hz-figure {{ margin-top: 0; }}
      .ed-hz-picture::before {{ width: 100%; }}
      .ed-hz-h1 {{ font-size: clamp(1.9rem, 5.8vw, 2.65rem); }}
    }}
    @media (max-width: 820px) {{
      .ed-hz-copy {{ padding: 20px 20px 12px; }}
      .ed-hz-h1 {{ font-size: clamp(1.78rem, 7.6vw, 2.35rem); line-height: 1.18; }}
      .ed-hz-caption {{ padding: 6px 20px 10px; font-size: 0.72rem; }}
    }}

    /* 2-C) 정수론 계열: math-broadsheet (광폭 명조 문장 제목 + 우측 기준선 연도 + 포드 원 동판화 + 기준선 연장) */
    .ed-cover-math-broadsheet {{
      background: #FBFBF9;
      color: #141C2B;
      border-bottom: 2px solid #141C2B;
    }}
    .ed-mb-wrap {{
      padding-top: 30px;
      padding-bottom: 24px;
    }}
    .ed-mb-host {{
      margin: 0 0 8px;
      font-family: var(--ed-font-mono);
      font-size: 0.78rem;
      letter-spacing: 0.08em;
      color: #8C331A;
      text-transform: uppercase;
    }}
    .ed-cover-math-broadsheet .ed-h1 {{
      margin: 0 0 6px;
      font-family: {FONT_STACK_SERIF};
      font-weight: 700;
      font-size: clamp(2.35rem, 4.8vw, 4.25rem);
      line-height: 1.12;
      letter-spacing: -0.04em;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px 24px;
    }}
    .ed-cover-math-broadsheet .ed-h1-year {{
      font-family: {FONT_STACK_SERIF};
      font-size: clamp(1.5rem, 2.6vw, 2.35rem);
      font-weight: 400;
      letter-spacing: 0.02em;
      color: #8C331A;
      margin-left: auto;
    }}
    .ed-cover-math-broadsheet .ed-subtitle-official {{
      margin: 4px 0 14px;
      font-family: {FONT_STACK_SERIF};
      font-size: 1.02rem;
      color: #465062;
    }}
    .ed-mb-plate-figure {{
      margin: 8px 0 0;
    }}
    .ed-mb-svg-stage {{
      width: 100%;
      background: #FBFBF9;
    }}
    .ed-math-plate-svg {{
      display: block;
      width: 100%;
      height: auto;
    }}
    .ed-math-plate-svg.is-mobile-plate {{ display: none; }}
    @media (max-width: 760px) {{
      .ed-math-plate-svg.is-desktop-plate {{ display: none; }}
      .ed-math-plate-svg.is-mobile-plate {{ display: block; }}
    }}
    .ed-mb-caption {{
      margin-top: 6px;
      font-size: 0.76rem;
      color: #5A6478;
      text-align: right;
    }}
    .ed-mb-datum-bar {{
      margin-top: 14px;
      padding-top: 14px;
      border-top: 1.5px solid #141C2B;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px 28px;
    }}
    .ed-mb-datum-facts {{
      display: flex; flex-wrap: wrap; gap: 12px 32px; flex: 1 1 520px;
    }}
    .ed-mb-fact-item {{ display: flex; flex-direction: column; gap: 2px; }}
    .ed-mb-fact-k {{
      font-family: var(--ed-font-mono); font-size: 0.73rem; font-weight: 700;
      letter-spacing: 0.06em; color: #8C331A; text-transform: uppercase;
    }}
    .ed-mb-fact-v {{ font-size: 0.94rem; font-weight: 600; color: #141C2B; }}
    .ed-actions.is-broadsheet {{
      display: flex; align-items: center; gap: 16px;
    }}
    .ed-actions.is-broadsheet .ed-cta-primary {{
      background: #8C331A;
      color: #FFFFFF;
      border: 1px solid #8C331A;
      padding: 10px 22px;
      font-family: {FONT_STACK_SERIF};
      font-weight: 700;
      text-decoration: none;
    }}

    /* 3-A) 본문 차별화: narrative-parts (민속문화 — 짙은 먹색·넉넉한 행간·남색 사각 부 번호·발표/토론 위계 분리) */
    html[data-editorial-body="narrative-parts"] body {{
      line-height: 1.76;
    }}
    html[data-editorial-body="narrative-parts"] .ed-about-lead {{
      font-family: {FONT_STACK_SERIF};
      font-size: 1.08rem;
      line-height: 1.85;
      color: #16181F;
      max-width: 68ch;
    }}
    .ed-session-jump-chip.is-bm-narrative-parts {{
      background: transparent;
      border: none;
      border-bottom: 2px solid #091539;
      border-radius: 0;
      padding: 6px 4px 8px 0;
      margin-right: 18px;
      font-family: {FONT_STACK_SERIF};
    }}
    .ed-jump-ord.is-wb-sq {{
      background: #091539;
      color: #FFECD0;
      padding: 2px 8px;
      font-size: 0.78rem;
      font-weight: 700;
    }}
    .ed-sched-session-head.is-bm-narrative-parts {{
      background: transparent;
      border: none;
      border-top: 2.5px solid #091539;
      border-bottom: 1px solid #C8C1B2;
      padding: 22px 0 16px;
      margin-top: 28px;
    }}
    .ed-sess-ord.is-woodblock-seal {{
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: #091539;
      color: #FFECD0;
      font-family: {FONT_STACK_SERIF};
      font-weight: 700;
      font-size: 0.88rem;
      padding: 4px 11px;
      letter-spacing: 0.02em;
    }}
    .ed-sched-session-head.is-bm-narrative-parts .ed-sess-title {{
      font-family: {FONT_STACK_SERIF};
      font-size: 1.38rem;
      font-weight: 700;
      color: #091539;
      letter-spacing: -0.03em;
    }}
    .ed-sched-row.is-narrative-row {{
      display: grid;
      grid-template-columns: 136px minmax(0, 1fr);
      gap: 18px;
      padding: 20px 0;
      border-bottom: 1px solid #DFD9CC;
    }}
    .ed-sched-row.is-narrative-row.is-role-presentation .ed-topic-title {{
      font-family: {FONT_STACK_SERIF};
      font-size: 1.16rem;
      font-weight: 700;
      line-height: 1.56;
      color: #14161D;
    }}
    .ed-np-byline {{
      margin-top: 6px;
      font-size: 0.95rem;
      color: #383C48;
      display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px;
    }}
    .ed-pres-badge {{
      display: inline-block;
      font-size: 0.72rem;
      font-weight: 700;
      color: #091539;
      border: 1px solid rgba(9, 21, 57, 0.35);
      padding: 1px 6px;
      margin-right: 6px;
      vertical-align: 2px;
    }}
    .ed-sched-row.is-narrative-row.is-role-discussion {{
      margin-left: 24px;
      padding: 15px 18px;
      background: #EFEBE0;
      border-left: 4px double #091539;
      border-bottom: 1px solid #D8D1C1;
    }}
    .ed-sched-row.is-narrative-row.is-role-discussion .ed-topic-title {{
      font-family: {FONT_STACK_SANS};
      font-size: 1.0rem;
      font-weight: 650;
      color: #222838;
    }}
    .ed-disc-badge {{
      display: inline-block;
      background: #8E341A;
      color: #FFFDF9;
      font-size: 0.72rem;
      font-weight: 700;
      padding: 1px 7px;
      margin-right: 7px;
      vertical-align: 1px;
    }}
    .ed-sched-row.is-narrative-row.is-role-quiet {{
      padding: 12px 0;
      color: #555966;
    }}

    /* 3-B) 본문 차별화: title-axis-schedule (우주 워크숍 — 시간 | 강연명 | 연사 3기준선 + 주홍색 원호는 세션 번호에만 절제 적용) */
    .ed-axis-datum-head {{
      display: grid;
      grid-template-columns: 148px minmax(0, 1fr) 240px;
      gap: 20px;
      padding: 10px 0 8px;
      border-top: 2px solid #13294C;
      border-bottom: 1px solid #13294C;
      font-family: var(--ed-font-mono);
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #455875;
      text-transform: uppercase;
    }}
    .ed-sched-row.is-title-axis {{
      display: grid;
      grid-template-columns: 148px minmax(0, 1fr) 240px;
      gap: 20px;
      align-items: baseline;
      padding: 15px 0;
      border-bottom: 1px solid #D5DFEC;
    }}
    .ed-sched-row.is-title-axis .ed-topic-title {{
      font-weight: 700;
      font-size: 1.04rem;
      color: #13294C;
      line-height: 1.45;
    }}
    .ed-sched-session-head.is-bm-title-axis-schedule {{
      background: #FFFFFF;
      border: 1px solid #CFD8E6;
      border-left: 3px solid #13294C;
      padding: 14px 18px;
      margin-top: 22px;
    }}
    .ed-sess-ord.is-vermilion-arc {{
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      font-family: var(--ed-font-mono);
      font-weight: 800;
      font-size: 0.82rem;
      color: #13294C;
    }}
    .ed-vermilion-arc-mark {{
      position: absolute;
      inset: 1px;
      width: 28px;
      height: 28px;
      pointer-events: none;
    }}
    .ed-session-jump-chip.is-bm-title-axis-schedule {{
      background: #FFFFFF;
      border: 1px solid #C5D1E2;
      color: #13294C;
    }}
    .ed-session-jump-chip.is-bm-title-axis-schedule .ed-jump-ord {{
      color: #D9481E;
      font-family: var(--ed-font-mono);
      font-weight: 800;
    }}

    @media (max-width: 860px) {{
      .ed-axis-datum-head {{ display: none; }}
      .ed-sched-row.is-title-axis,
      .ed-sched-row.is-narrative-row {{
        grid-template-columns: minmax(0, 1fr);
        gap: 6px;
      }}
      .ed-sched-row.is-narrative-row.is-role-discussion {{
        margin-left: 10px;
        padding: 12px 14px;
      }}
    }}


    .ed-prog-epigraph {{
      margin: 4px 0 0;
      max-width: 58ch;
      font-size: 0.94rem;
      line-height: 1.68;
      color: var(--ed-muted);
    }}
    html[data-editorial-body="narrative-parts"] .ed-prog-epigraph {{
      font-family: {FONT_STACK_SERIF};
      color: #2A2E39;
    }}
    .ed-sched-row.is-title-axis.is-role-quiet {{
      padding: 10px 0;
    }}
    .ed-sched-row.is-title-axis.is-role-quiet .ed-topic-title,
    .ed-sched-row.is-title-axis.is-role-quiet .ed-time-val {{
      font-weight: 500;
      font-size: 0.93rem;
      color: var(--ed-muted);
    }}
    @container (max-width: 840px) {{
      .ed-wb-stage {{
        flex-direction: column;
      }}
      .ed-wb-copy, .ed-hz-copy {{
        position: static;
        width: 100%;
        padding: 22px 24px 14px;
      }}
      .ed-wb-h1 {{ font-size: clamp(1.85rem, 8.2cqw, 2.75rem); }}
      .ed-hz-h1 {{ font-size: clamp(1.7rem, 6.8cqw, 2.45rem); }}
      .ed-wb-meta {{ font-size: clamp(0.84rem, 2.5cqw, 0.96rem); }}
      .ed-wb-figure {{ width: 100%; }}
    }}
    @media (max-width: 960px) {{
      .ed-mast-coord, .ed-mast-colophon {{ display: none !important; }}
    }}
    @media (max-width: 767px) {{
      .ed-brand {{ max-width: 48vw; font-size: 0.88rem; }}
      .ed-masthead-inner {{ flex-wrap: wrap; row-gap: 0; }}
      .ed-wb-bridge-svg {{ height: 34px; }}
    }}

    @media (prefers-reduced-motion: reduce) {{
      *, *::before, *::after {{ scroll-behavior: auto !important; transition: none !important; animation: none !important; }}
      .ed-motion-scroll-rule {{ transform: scaleX(1) !important; }}
    }}
    @media print {{
      .ed-window-datum-rail, .ed-nocturne-diagonal-veil, .ed-nocturne-datum-bridge {{ animation: none !important; opacity: 1 !important; }}
      .ed-motion-scroll-rule {{ transform: scaleX(1) !important; }}
      .ed-masthead, .ed-actions, .ed-copy-inline, .ed-copy-btn, .ed-day-tabs, .ed-return-talk-btn, .ed-permalink-btn {{ display: none !important; }}
      html.js-ready .ed-day-panel {{ display: block !important; margin-bottom: 20px; }}
      body {{ background: #FFFFFF; color: #000000; }}
    }}
    """


def _build_editorial_js():
    """점진적 향상 런타임:
    - 언어 전환 시 현재 날짜 탭, 열린 초록(details), 현재 스크롤 위치를 100% 보존하고 공식명을 자동 번역하지 않음
    - 날짜 탭 전환 및 브라우저 뒤로 가기/앞으로 가기(history/hash) 동기화
    - 발표 <-> 연사 양방향 왕복 이동 및 고정 헤더 여백 보존
    - 오프라인/file:// 에서도 작동하는 주소 복사 및 공유 링크 복사
    - 이메일 확인 코드 복호화 및 내장 Google Apps Script 사전등록 전송"""
    return r"""
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js-ready');

  var dataEl = document.getElementById('site-data');
  var siteData = {};
  try { siteData = JSON.parse(dataEl ? dataEl.textContent : '{}'); } catch (e) { siteData = {}; }
  var isComparePreview = dataEl && dataEl.hasAttribute('data-compare-preview');
  var curLang = root.getAttribute('lang') === 'en' ? 'en' : 'ko';
  var curDay = '0';
  var lastOriginTalkId = '';

  function selectDay(dayKey, pushUrl) {
    var tabs = document.querySelectorAll('.ed-day-tab');
    var panels = document.querySelectorAll('.ed-day-panel');
    if (!tabs.length) return;
    if (dayKey === 'all') {
      curDay = 'all';
      root.classList.add('show-all-days');
    } else {
      var idxStr = String(dayKey);
      var exists = false;
      panels.forEach(function (p) { if (p.getAttribute('data-day-panel') === idxStr) exists = true; });
      if (!exists) idxStr = '0';
      curDay = idxStr;
      root.classList.remove('show-all-days');
      panels.forEach(function (p) {
        p.classList.toggle('is-active', p.getAttribute('data-day-panel') === idxStr);
      });
    }
    tabs.forEach(function (t) {
      var active = t.getAttribute('data-day-idx') === curDay;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (pushUrl) {
      try {
        var u = new URL(window.location.href);
        u.searchParams.set('day', curDay);
        history.pushState({ day: curDay, lang: curLang }, '', u.toString());
      } catch (e) {}
    }
  }

  function applyLang(nextLang, pushUrl) {
    if (nextLang !== 'ko' && nextLang !== 'en') return;
    var prevScrollY = window.scrollY;
    curLang = nextLang;
    root.setAttribute('lang', nextLang);

    document.querySelectorAll('[data-ko]').forEach(function (el) {
      if (el.hasAttribute('data-alt-bi')) {
        el.setAttribute('alt', el.getAttribute('data-' + nextLang) || '');
        return;
      }
      var val = el.getAttribute('data-' + nextLang) || '';
      var miss = el.getAttribute('data-miss-' + nextLang) === '1';
      el.textContent = val;
      if (miss && val && el.closest('.ed-topic-title, .ed-series-title, .ed-sess-arrow, .ed-abs-text')) {
        var badge = document.createElement('small');
        badge.className = 'ed-untranslated';
        badge.textContent = nextLang === 'en' ? 'KO 원문' : 'EN 원문';
        el.appendChild(document.createTextNode(' '));
        el.appendChild(badge);
      }
    });

    document.querySelectorAll('[data-html-ko]').forEach(function (el) {
      var h = el.getAttribute('data-html-' + nextLang);
      if (h) el.innerHTML = h;
    });
    document.querySelectorAll('[data-aria-ko]').forEach(function (el) {
      var a = el.getAttribute('data-aria-' + nextLang);
      if (a) el.setAttribute('aria-label', a);
    });
    document.querySelectorAll('.ed-lang-btn').forEach(function (btn) {
      var on = btn.getAttribute('data-set-lang') === nextLang;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    // 스크롤 위치·선택된 날짜·열린 발표 상세를 그대로 유지
    window.scrollTo(0, prevScrollY);
    if (pushUrl) {
      try {
        var u = new URL(window.location.href);
        u.searchParams.set('lang', nextLang);
        history.replaceState({ day: curDay, lang: nextLang }, '', u.toString());
      } catch (e) {}
    }
  }

  function copyTextWithFallback(txt, doneCb) {
    if (!txt) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { doneCb(true); }).catch(function () { fallbackCopy(txt, doneCb); });
    } else {
      fallbackCopy(txt, doneCb);
    }
  }
  function fallbackCopy(txt, doneCb) {
    var ta = document.createElement('textarea');
    ta.value = txt;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    doneCb(ok);
  }

  function revealTargetHash(hashStr) {
    if (!hashStr || hashStr.charAt(0) !== '#') return;
    var id = decodeURIComponent(hashStr.slice(1));
    var target = document.getElementById(id);
    if (!target) return;
    var row = target.closest('.ed-sched-row') || (target.classList.contains('ed-sched-row') ? target : null);
    if (row && row.hasAttribute('data-day-idx')) {
      selectDay(row.getAttribute('data-day-idx'), false);
    }
    var det = target.tagName === 'DETAILS' ? target : target.querySelector('details');
    if (det && hashStr.indexOf('#abs-') === 0) det.open = true;
    target.scrollIntoView({ block: 'start' });
  }

  // 이벤트 위임
  document.addEventListener('click', function (e) {
    var langBtn = e.target.closest('[data-set-lang]');
    if (langBtn) {
      applyLang(langBtn.getAttribute('data-set-lang'), true);
      return;
    }
    var dayTab = e.target.closest('.ed-day-tab');
    if (dayTab) {
      selectDay(dayTab.getAttribute('data-day-idx'), true);
      return;
    }
    var ledgerJump = e.target.closest('[data-jump-day]');
    if (ledgerJump) {
      e.preventDefault();
      var dIdx = ledgerJump.getAttribute('data-jump-day');
      var talkId = ledgerJump.getAttribute('data-jump-talk');
      selectDay(dIdx, true);
      var dest = talkId ? document.getElementById(talkId) : document.getElementById('day-panel-' + dIdx);
      if (dest) {
        if (talkId) { try { history.pushState({ day: dIdx, lang: curLang }, '', '#' + talkId); } catch (err) {} }
        dest.scrollIntoView({ block: 'start' });
      }
      return;
    }
    var fromTalkLink = e.target.closest('[data-from-talk]');
    if (fromTalkLink) {
      lastOriginTalkId = fromTalkLink.getAttribute('data-from-talk') || '';
      var retBtn = document.getElementById('ed-return-talk-btn');
      if (retBtn && lastOriginTalkId) retBtn.hidden = false;
      return;
    }
    if (e.target.closest('#ed-return-talk-btn')) {
      if (lastOriginTalkId) revealTargetHash('#' + lastOriginTalkId);
      return;
    }
    var trackBtn = e.target.closest('[data-filter-track]');
    if (trackBtn) {
      var tk = trackBtn.getAttribute('data-filter-track');
      document.querySelectorAll('[data-filter-track]').forEach(function (b) { b.classList.toggle('is-active', b === trackBtn); });
      document.querySelectorAll('.ed-sched-row').forEach(function (r) {
        var rt = r.getAttribute('data-track') || 'all';
        r.hidden = (tk !== 'all' && rt !== tk && rt !== 'all');
      });
      return;
    }
    var copyBtn = e.target.closest('[data-copy-ko]');
    if (copyBtn) {
      var txt = copyBtn.getAttribute('data-copy-' + curLang) || copyBtn.getAttribute('data-copy-ko');
      copyTextWithFallback(txt, function () {
        var prev = copyBtn.textContent;
        copyBtn.textContent = curLang === 'en' ? 'Copied' : '복사됨';
        var toast = document.getElementById('ed-copy-toast');
        if (toast) toast.textContent = txt;
        setTimeout(function () { copyBtn.textContent = prev; }, 1800);
      });
      return;
    }
    var shareBtn = e.target.closest('[data-share-hash]');
    if (shareBtn) {
      var h = shareBtn.getAttribute('data-share-hash');
      var fullUrl = window.location.href.split('#')[0] + h;
      copyTextWithFallback(fullUrl, function () {
        var prev = shareBtn.textContent;
        shareBtn.textContent = curLang === 'en' ? 'Link copied' : '주소 복사됨';
        setTimeout(function () { shareBtn.textContent = prev; }, 1800);
      });
      return;
    }
    var emailBtn = e.target.closest('.ed-email-btn');
    if (emailBtn) {
      openEmailDialog(emailBtn.getAttribute('data-email-enc'), emailBtn.getAttribute('data-email-plain'));
    }
  });


  // 세션·연사 검색 및 조건 초기화 + 연속 강연 회차 필터
  var activeTrack = 'all';
  var searchInput = document.getElementById('ed-sched-search');
  var resetBtn = document.getElementById('ed-sched-reset');
  var emptyMsg = document.getElementById('ed-sched-empty');
  function applyScheduleFilters() {
    var q = searchInput ? (searchInput.value || '').trim().toLowerCase() : '';
    var activeBtn = document.querySelector('[data-filter-track].is-active');
    activeTrack = activeBtn ? (activeBtn.getAttribute('data-filter-track') || 'all') : 'all';
    var rows = document.querySelectorAll('.ed-sched-row');
    if (!rows.length) return;
    var vis = 0;
    rows.forEach(function (r) {
      var rt = r.getAttribute('data-track') || 'all';
      var trackOk = (activeTrack === 'all' || rt === activeTrack || rt === 'all');
      var textOk = !q || (r.textContent || '').toLowerCase().indexOf(q) !== -1;
      var show = trackOk && textOk;
      r.hidden = !show;
      if (show) vis++;
    });
    if (q && document.querySelectorAll('.ed-day-panel').length > 1) {
      selectDay('all', false);
    }
    if (resetBtn) resetBtn.hidden = !(q || activeTrack !== 'all');
    if (emptyMsg) emptyMsg.hidden = (vis > 0);
  }
  if (searchInput) {
    searchInput.addEventListener('input', applyScheduleFilters);
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      if (searchInput) searchInput.value = '';
      var allTk = document.querySelector('[data-filter-track="all"]');
      if (allTk) {
        document.querySelectorAll('[data-filter-track]').forEach(function (b) { b.classList.toggle('is-active', b === allTk); });
      }
      applyScheduleFilters();
      if (searchInput) searchInput.focus();
    });
  }
  document.addEventListener('click', function (ev) {
    if (ev.target.closest('[data-filter-track]')) {
      setTimeout(applyScheduleFilters, 0);
    }
    var serBtn = ev.target.closest('[data-filter-series]');
    if (serBtn) {
      var sv = serBtn.getAttribute('data-filter-series') || 'all';
      document.querySelectorAll('[data-filter-series]').forEach(function (b) { b.classList.toggle('is-active', b === serBtn); });
      document.querySelectorAll('.ed-series-item').forEach(function (card) {
        card.hidden = (sv !== 'all' && card.getAttribute('data-series-seq') !== sv);
      });
    }
  });

  // 스튜디오 실시간 미리보기 안전 postMessage 브리지 (허용된 필드·토큰만 반영, 코드/외부 HTML 실행 금지)
  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    var msg = ev.data;
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
    if (msg.type === 'conf-preview-lang' && (msg.lang === 'ko' || msg.lang === 'en')) {
      applyLang(msg.lang, false);
      if (searchInput) {
        var ph = searchInput.getAttribute('data-ph-' + msg.lang);
        if (ph) searchInput.setAttribute('placeholder', ph);
      }
    } else if (msg.type === 'conf-preview-fast-photo' && msg.photoUrl) {
      var covPics = document.querySelectorAll('.ed-cover picture');
      var firstIm = null;
      covPics.forEach(function (pic) {
        pic.querySelectorAll('source').forEach(function (s) { s.setAttribute('srcset', msg.photoUrl); });
        var im = pic.querySelector('img');
        if (im) {
          if (!firstIm) firstIm = im;
          im.setAttribute('src', msg.photoUrl);
          if (msg.alt) im.setAttribute('alt', msg.alt);
          if (msg.focalCss) im.style.objectPosition = msg.focalCss;
        }
      });
      if (typeof msg.caption === 'string') {
        document.querySelectorAll('.ed-cover .ed-photo-caption').forEach(function (cp) { cp.textContent = msg.caption; });
      }
      var sendAck = function () {
        try {
          window.parent.postMessage({
            type: 'conf-preview-fast-photo-ack',
            token: msg.token || 0,
            photoId: msg.photoId || '',
            naturalWidth: firstIm ? (firstIm.naturalWidth || 0) : 0,
            caption: typeof msg.caption === 'string' ? msg.caption : '',
          }, '*');
        } catch (err) {}
      };
      if (firstIm && firstIm.decode) {
        firstIm.decode().then(sendAck).catch(sendAck);
      } else if (firstIm && !firstIm.complete) {
        firstIm.onload = sendAck;
        firstIm.onerror = sendAck;
      } else {
        sendAck();
      }
    } else if (msg.type === 'conf-preview-fast-style' && msg.styles && typeof msg.styles === 'object') {
      var st = msg.styles;
      if (typeof st.accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(st.accent)) {
        document.documentElement.style.setProperty('--ed-accent', st.accent);
      }
      if (typeof st.focalCss === 'string' && /^[0-9.]+%\s+[0-9.]+%$/.test(st.focalCss)) {
        document.documentElement.style.setProperty('--ed-hero-pos', st.focalCss);
        document.querySelectorAll('.ed-cover img, .ed-band-photo img, .ed-gate-stage img, .ed-split-photo img').forEach(function (im) {
          im.style.objectPosition = st.focalCss;
        });
      }
      if (typeof st.brightness === 'number' && st.brightness >= 0.4 && st.brightness <= 1.4) {
        document.documentElement.style.setProperty('--ed-hero-bright', String(st.brightness));
      }
      if (typeof st.titleAlign === 'string' && ['left', 'center', 'right'].indexOf(st.titleAlign) !== -1) {
        var cov = document.querySelector('.ed-cover');
        if (cov) cov.setAttribute('data-title-align', st.titleAlign);
      }
      if (st.titleFont === 'serif' || st.titleFont === 'sans') {
        var ff = st.titleFont === 'serif'
          ? '"Source Han Serif K", "Noto Serif KR", "Nanum Myeongjo", Georgia, serif'
          : '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
        document.querySelectorAll('.ed-cover .ed-h1').forEach(function (h1) { h1.style.fontFamily = ff; });
      }
    } else if (msg.type === 'conf-preview-restore-state' && msg.viewState && typeof msg.viewState === 'object') {
      var vs = msg.viewState;
      if (vs.lang === 'ko' || vs.lang === 'en') applyLang(vs.lang, false);
      if (vs.dayIdx != null && document.querySelector('.ed-day-tab[data-day-idx="' + vs.dayIdx + '"]')) {
        selectDay(String(vs.dayIdx), false);
      }
      if (Array.isArray(vs.openIds)) {
        vs.openIds.forEach(function (oid) {
          var dEl = typeof oid === 'string' ? document.getElementById(oid) : null;
          if (dEl && dEl.tagName === 'DETAILS') dEl.open = true;
        });
      }
      if (typeof vs.searchQuery === 'string' && searchInput && vs.searchQuery) {
        searchInput.value = vs.searchQuery;
        applyScheduleFilters();
      }
      if (typeof vs.scrollY === 'number' && vs.scrollY > 0) {
        window.scrollTo(0, vs.scrollY);
      }
    }
  });

  // 이메일 복호화 대화상자 (emailcodec.py 호환)
  var emailModal = document.getElementById('ed-email-modal');
  var currentCaptcha = '';
  var currentEnc = '';
  var currentPlain = '';
  function decodeXorEmail(enc) {
    try {
      var key = String(siteData.slug || 'site');
      var raw = atob(String(enc).replace(/^v1:/, ''));
      var out = '';
      for (var i = 0; i < raw.length; i++) out += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
      return out.split('').reverse().join('');
    } catch (e) { return ''; }
  }
  function openEmailDialog(enc, plain) {
    if (!emailModal) return;
    currentEnc = enc || '';
    currentPlain = plain || '';
    currentCaptcha = String(10000 + Math.floor(Math.random() * 90000));
    var cv = document.getElementById('ed-captcha-canvas');
    if (cv && cv.getContext) {
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#EFECE4'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#141619'; ctx.font = '700 22px monospace';
      ctx.fillText(currentCaptcha, 28, 30);
    }
    document.getElementById('ed-captcha-input').value = '';
    document.getElementById('ed-email-result').textContent = '';
    emailModal.hidden = false;
    document.getElementById('ed-captcha-input').focus();
  }
  var closeModalBtn = document.getElementById('ed-modal-close');
  if (closeModalBtn) closeModalBtn.addEventListener('click', function () { emailModal.hidden = true; });
  var verifyBtn = document.getElementById('ed-captcha-verify');
  if (verifyBtn) verifyBtn.addEventListener('click', function () {
    var val = (document.getElementById('ed-captcha-input').value || '').trim();
    var res = document.getElementById('ed-email-result');
    if (val === currentCaptcha) {
      var addr = currentPlain || decodeXorEmail(currentEnc);
      res.innerHTML = '';
      var a = document.createElement('a');
      a.href = 'mailto:' + addr;
      a.textContent = addr;
      res.appendChild(a);
    } else {
      res.textContent = curLang === 'en' ? 'Verification code does not match.' : '확인 숫자가 일치하지 않습니다.';
    }
  });

  // 내장 사전등록 폼 제출
  var regForm = document.getElementById('ed-reg-form');
  if (regForm) {
    var regSubmitting = false;
    regForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (isComparePreview) return;
      if (regSubmitting) return;
      var st = document.getElementById('ed-reg-status');
      var nameVal = (regForm.elements.name.value || '').trim();
      var affVal = (regForm.elements.affiliation.value || '').trim();
      var emailVal = (regForm.elements.email.value || '').trim();
      var agree = regForm.elements.privacy_agree.checked;
      if (!nameVal || !affVal || !emailVal || !agree) {
        st.textContent = curLang === 'en' ? 'Please complete all required fields and privacy consent.' : '필수 항목과 개인정보 동의란을 모두 채워 주세요.';
        return;
      }
      var endpoint = regForm.getAttribute('data-endpoint');
      var isEmbedded = dataEl && dataEl.hasAttribute('data-embedded-only');
      if (isEmbedded) {
        regSubmitting = true;
        var mockMode = regForm.getAttribute('data-mock-mode') || 'success';
        st.textContent = curLang === 'en' ? 'Preview mode: simulating registration (no real data sent)...' : '미리보기 모의 접수 중입니다 (실제 외부 전송 없음)...';
        setTimeout(function () {
          regSubmitting = false;
          if (mockMode === 'error' || mockMode === 'network_error') {
            st.textContent = curLang === 'en' ? 'Simulated error: connection failed. Your input is preserved — please try again.' : '모의 네트워크 오류: 전송에 실패했습니다. 입력하신 내용은 그대로 보존되었으니 다시 시도해 주세요.';
          } else {
            st.textContent = (curLang === 'en' ? '[Preview Mock] Registration checked for ' : '[미리보기 모의 완료] 실제 서버로 전송하지 않고 신청 동작만 확인했습니다: ') + nameVal;
          }
        }, 120);
        return;
      }
      if (!endpoint) return;
      regSubmitting = true;
      st.textContent = curLang === 'en' ? 'Submitting...' : '등록 정보를 전송하고 있습니다...';
      var payload = {
        name: nameVal,
        affiliation: affVal,
        email: emailVal,
        attendance: regForm.elements.attendance ? regForm.elements.attendance.value : '',
        consent_public: !!(regForm.elements.public_list_agree && regForm.elements.public_list_agree.checked)
      };
      fetch(endpoint, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
        .then(function () {
          regSubmitting = false; st.textContent = curLang === 'en' ? 'Registration submitted. Thank you.' : '사전등록 신청이 접수되었습니다.';
          regForm.reset();
        })
        .catch(function () {
          st.textContent = curLang === 'en' ? 'Network error while submitting. Please try again.' : '네트워크 오류로 전송하지 못했습니다. 잠시 후 다시 시도해 주세요.';
        });
    });
  }

  // 초기 URL 파라미터(day, lang) 및 해시(#talk-..., #abs-..., #speaker-...) 복원 + 뒤로 가기(popstate)
  function syncFromLocation() {
    try {
      var u = new URL(window.location.href);
      var qLang = u.searchParams.get('lang');
      if (qLang === 'ko' || qLang === 'en') applyLang(qLang, false);
      var qDay = u.searchParams.get('day');
      if (qDay !== null) selectDay(qDay, false);
    } catch (e) {}
    if (window.location.hash) revealTargetHash(window.location.hash);
  }
  window.addEventListener('popstate', function (ev) {
    if (ev.state && ev.state.day !== undefined) selectDay(ev.state.day, false);
    if (ev.state && ev.state.lang) applyLang(ev.state.lang, false);
    syncFromLocation();
  });
  window.addEventListener('hashchange', function () {
    if (window.location.hash) revealTargetHash(window.location.hash);
  });
  syncFromLocation();

  // --- v4.0/4.1 반응형 탐색(접힘 메뉴 Esc·초점 복원·현재 장 표시) 및 장면-시간표 연결 모션 컨트롤러 ---
  if (typeof window.__edMotionDestroy === 'function') {
    try { window.__edMotionDestroy(); } catch (e) {}
  }

  var cleanupFns = [];
  function onEvt(target, type, fn, opts) {
    if (!target || !target.addEventListener) return;
    target.addEventListener(type, fn, opts || false);
    cleanupFns.push(function () {
      try { target.removeEventListener(type, fn, opts || false); } catch (e) {}
    });
  }

  // 1) 접힘 메뉴(좁은 화면 <=767px 또는 중간 폭 넘침 시) + Esc 초점 복귀 + 숨은 메뉴 Tab 제외(hidden)
  var navToggle = document.getElementById('ed-nav-toggle');
  var primaryNav = document.getElementById('ed-primary-nav');
  var mastheadInner = document.querySelector('.ed-masthead-inner');
  var navOpen = false;

  function setCompactNavState(isCompact) {
    root.classList.toggle('ed-compact-nav', isCompact);
    if (!primaryNav || !navToggle) return;
    if (!isCompact) {
      navOpen = false;
      primaryNav.hidden = false;
      navToggle.setAttribute('aria-expanded', 'false');
    } else {
      primaryNav.hidden = !navOpen;
      navToggle.setAttribute('aria-expanded', navOpen ? 'true' : 'false');
    }
  }

  function evaluateNavFit() {
    var vw = window.innerWidth || 1280;
    if (vw <= 767) {
      setCompactNavState(true);
      return;
    }
    if (vw >= 1200) {
      setCompactNavState(false);
      return;
    }
    // 768~1199px: 실제 줄바꿈/넘침이 먼저 발생하면 일찍 접는다
    setCompactNavState(false);
    if (mastheadInner && mastheadInner.scrollWidth > mastheadInner.clientWidth + 4) {
      setCompactNavState(true);
    }
  }

  if (navToggle && primaryNav) {
    onEvt(navToggle, 'click', function () {
      navOpen = !navOpen;
      primaryNav.hidden = !navOpen;
      navToggle.setAttribute('aria-expanded', navOpen ? 'true' : 'false');
    });
    onEvt(document, 'keydown', function (ev) {
      if (ev.key === 'Escape' && navOpen && root.classList.contains('ed-compact-nav')) {
        navOpen = false;
        primaryNav.hidden = true;
        navToggle.setAttribute('aria-expanded', 'false');
        navToggle.focus();
      }
    });
    onEvt(primaryNav, 'click', function (ev) {
      var a = ev.target.closest('a[href^="#"]');
      if (a && navOpen && root.classList.contains('ed-compact-nav')) {
        navOpen = false;
        primaryNav.hidden = true;
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }
  evaluateNavFit();

  // 2) 현재 장(aria-current="location") 표시 갱신 (일반 스크롤은 history 기록을 늘리지 않음)
  var secLinks = Array.prototype.slice.call(document.querySelectorAll('.ed-nav-link[data-sec-link]'));
  var curSecLabel = document.getElementById('ed-current-sec');
  function updateActiveSection() {
    if (!secLinks.length) return;
    var bestLink = secLinks[0];
    var threshold = 112;
    for (var i = 0; i < secLinks.length; i++) {
      var sid = secLinks[i].getAttribute('data-sec-link');
      var secEl = document.getElementById(sid);
      if (secEl) {
        var r = secEl.getBoundingClientRect();
        if (r.top <= threshold) bestLink = secLinks[i];
      }
    }
    secLinks.forEach(function (lnk) {
      if (lnk === bestLink) {
        lnk.setAttribute('aria-current', 'location');
      } else {
        lnk.removeAttribute('aria-current');
      }
    });
    if (curSecLabel && bestLink) {
      curSecLabel.textContent = (bestLink.textContent || '').trim();
    }
  }
  updateActiveSection();

  // 3) 모션 계획 및 움직임 감소/끄기 제어 (0.3, 0.5, 0.7, 0.8절)
  var motionPlan = (siteData && siteData._motion_resolved) || null;
  var motionToggleBtn = document.getElementById('ed-motion-toggle');
  var mqlReduced = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var userMotionOff = false;
  try { userMotionOff = sessionStorage.getItem('ed_motion_off') === '1'; } catch (e) { userMotionOff = false; }

  var rafId = 0;
  var introTimer = 0;

  function isMotionSuppressed() {
    if (!motionPlan || !motionPlan.active) return true;
    if (mqlReduced && mqlReduced.matches) return true;
    if (userMotionOff) return true;
    return false;
  }

  function syncMotionToggleUi() {
    var suppressed = isMotionSuppressed();
    root.setAttribute('data-motion-off', suppressed ? '1' : '0');
    root.setAttribute('data-motion-active', suppressed ? '0' : '1');
    if (motionToggleBtn) {
      var osForced = !!(mqlReduced && mqlReduced.matches);
      var offState = userMotionOff || osForced;
      motionToggleBtn.setAttribute('aria-pressed', offState ? 'true' : 'false');
      var key = offState ? ('data-label-on-' + curLang) : ('data-label-off-' + curLang);
      motionToggleBtn.textContent = motionToggleBtn.getAttribute(key) || (offState ? '움직임 켜기' : '움직임 끄기');
      motionToggleBtn.disabled = osForced;
    }
    if (suppressed) {
      cancelIntroNow();
      root.style.setProperty('--ed-scroll-p', '1');
      root.style.setProperty('--ed-scroll-p-scale', '1');
    }
  }

  function cancelIntroNow() {
    if (introTimer) { clearTimeout(introTimer); introTimer = 0; }
    root.removeAttribute('data-motion-intro');
  }

  // 안 Ⅰ 연속 진행률 계산: p = clamp((0.90H - y) / (0.35H), 0, 1)
  // 위치 측정은 움직이지 않는 부모(anchorEl)에서 하고 자식 장식(.ed-motion-scroll-rule)만 transform 한다.
  var anchorEl = document.getElementById('ed-motion-anchor-band')
    || document.getElementById('ed-motion-anchor-gate')
    || document.getElementById('ed-motion-anchor-ledger');

  function computeScrollProgress() {
    rafId = 0;
    updateActiveSection();
    if (isMotionSuppressed() || !anchorEl) {
      root.style.setProperty('--ed-scroll-p', '1');
      root.style.setProperty('--ed-scroll-p-scale', '1');
      return;
    }
    var H = window.innerHeight || 900;
    var rect = anchorEl.getBoundingClientRect();
    var y = rect.bottom;
    var denom = Math.max(1, 0.35 * H);
    var p = (0.90 * H - y) / denom;
    if (p < 0) p = 0;
    if (p > 1) p = 1;
    var isShortMobile = (window.innerWidth || 1280) <= 767 && motionPlan.mobile === 'short';
    var minScale = isShortMobile ? 0.42 : 0.16;
    var scaleVal = minScale + (1 - minScale) * p;
    root.style.setProperty('--ed-scroll-p', p.toFixed(4));
    root.style.setProperty('--ed-scroll-p-scale', scaleVal.toFixed(4));
  }

  function scheduleTick() {
    if (document.hidden) return;
    if (!rafId) rafId = window.requestAnimationFrame(computeScrollProgress);
  }

  if (motionToggleBtn) {
    onEvt(motionToggleBtn, 'click', function () {
      if (mqlReduced && mqlReduced.matches) return;
      userMotionOff = !userMotionOff;
      try { sessionStorage.setItem('ed_motion_off', userMotionOff ? '1' : '0'); } catch (e) {}
      syncMotionToggleUi();
      computeScrollProgress();
    });
  }

  if (mqlReduced) {
    var onMqlChange = function () { syncMotionToggleUi(); computeScrollProgress(); };
    if (mqlReduced.addEventListener) {
      mqlReduced.addEventListener('change', onMqlChange);
      cleanupFns.push(function () { try { mqlReduced.removeEventListener('change', onMqlChange); } catch (e) {} });
    }
  }

  // 도입 연출(0~introMs): #program 이나 세션 해시로 진입했거나 이미 본 탭이면 생략, 스크롤·클릭·키 입력 즉시 종료
  var hasDirectHash = !!(window.location.hash && window.location.hash.length > 1 && window.location.hash !== '#top');
  var seenIntro = false;
  try { seenIntro = sessionStorage.getItem('ed_seen_intro_' + (siteData.slug || 'site')) === '1'; } catch (e) { seenIntro = false; }

  syncMotionToggleUi();
  if (!isMotionSuppressed() && !hasDirectHash && !seenIntro && motionPlan && motionPlan.intro_ms > 0) {
    try { sessionStorage.setItem('ed_seen_intro_' + (siteData.slug || 'site'), '1'); } catch (e) {}
    root.style.setProperty('--ed-intro-ms', String(motionPlan.intro_ms) + 'ms');
    root.setAttribute('data-motion-intro', '1');
    introTimer = window.setTimeout(cancelIntroNow, motionPlan.intro_ms + 40);
  }

  onEvt(window, 'scroll', function () {
    if (root.hasAttribute('data-motion-intro') && window.scrollY > 4) cancelIntroNow();
    scheduleTick();
  }, { passive: true });
  onEvt(window, 'resize', function () {
    evaluateNavFit();
    scheduleTick();
  }, { passive: true });
  onEvt(document, 'visibilitychange', function () {
    if (document.hidden) {
      cancelIntroNow();
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
    } else {
      scheduleTick();
    }
  });
  onEvt(document, 'keydown', function (ev) {
    if (ev.key === 'Tab' || ev.key === 'Enter' || ev.key === 'ArrowDown' || ev.key === 'PageDown') {
      cancelIntroNow();
    }
  });
  onEvt(window, 'beforeprint', function () {
    cancelIntroNow();
    root.style.setProperty('--ed-scroll-p', '1');
    root.style.setProperty('--ed-scroll-p-scale', '1');
  });

  computeScrollProgress();

  window.__edMotionDestroy = function () {
    cancelIntroNow();
    if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
    while (cleanupFns.length) {
      var fn = cleanupFns.pop();
      try { fn(); } catch (e) {}
    }
  };
})();
"""


FOLIO_DEFAULTS = {
    "wave": ("#233be5", "#f5f6ff"),
    "fold": ("#ad3014", "#fff3e4"),
    "orbit": ("#006351", "#ebfaf1"),
}


def build_folio_svg(edition, custom_accent="", standalone=False):
    """Decorative print series SVG generator (single source of truth for cover & web/*.svg thumbnails)."""
    def_ink, paper = FOLIO_DEFAULTS[edition]
    ink = (
        ensure_accessible_accent(custom_accent, paper, min_ratio=4.5)
        if (custom_accent and re.match(r"^#[0-9a-fA-F]{6}$", str(custom_accent)))
        else def_ink
    )
    leaves = []
    for i in range(87):
        t = i / 86
        x, y = 185 + 270 * t, 285 - 150 * t
        angle = -65 + 215 * t
        if edition == "fold":
            shape = '<rect x="-123" y="-123" width="246" height="246" rx="9"/>'
            angle = -15 + 110 * t
        else:
            shape = '<ellipse rx="151" ry="69"/>'
        if edition == "orbit":
            x, y, angle = 320, 210, 360 * t
            shape = '<ellipse cx="85" rx="150" ry="70" fill="none"/>'
        leaves.append(f'<g transform="translate({x:.1f} {y:.1f}) rotate({angle:.1f})">{shape}</g>')
    xmlns = ' xmlns="http://www.w3.org/2000/svg"' if standalone else ""
    svg = (
        f'<svg{xmlns} class="folio-print" aria-hidden="true" viewBox="0 -40 640 500" '
        f'fill="{paper}" stroke="{ink}" stroke-width="1.6">{"".join(leaves)}</svg>'
    )
    return svg, ink, paper


def _folio_cover(edition, custom_accent=""):
    """Decorative print series. Each leaf is drawn back to front, without scripts.
    Mobile (<=760px) preserves natural DOM/keyboard reading order: Title -> Key Info & CTA -> Folio Graphic."""
    art, ink, paper = build_folio_svg(edition, custom_accent=custom_accent, standalone=False)
    css = """
    @media screen {
      :root { --ed-ink:#11141c; --ed-accent:INK; --ed-bg:#fff; --ed-muted:#49505a; }
      .ed-cover-monograph { background:PAPER; padding:0; border:0; }
      .ed-cover-monograph .ed-grid-wrap {
        display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr);
        align-items:center; padding-block:clamp(26px,4vw,68px) 32px;
      }
      .ed-monograph-top { border:0; padding:0; min-width:0; }
      .ed-monograph-host { color:INK; display:flex; align-items:center; gap:10px; margin-bottom:24px; }
      .ed-monograph-host:before { content:""; width:28px; height:3px; background:INK; flex:none; }
      .ed-cover .ed-h1 { display:block; line-height:1.08; letter-spacing:-.065em; text-wrap:balance; }
      .ed-cover .ed-h1.is-display { font-size:clamp(2.2rem,5.6vw,5.3rem); }
      .ed-cover .ed-h1.is-long { font-size:clamp(1.9rem,3.7vw,3.8rem); }
      .ed-cover .ed-h1-year { display:block; font:500 1em/1.06 Arial,sans-serif; letter-spacing:-.07em; color:INK; opacity:1; }
      .ed-cover .ed-subtitle-official { margin-top:22px; font-size:1.05rem; }
      .ed-cover .ed-subtitle-topic { font-size:1rem; margin-top:8px; }
      .folio-print { width:100%; display:block; }
      .ed-monograph-columns { grid-column:1/-1; margin-top:30px; border-top:2px solid; padding-top:10px; align-self:stretch; }
      .ed-window-datum-rail { grid-column:1/-1; }
      .ed-monograph-columns > *, .ed-mono-v, .ed-ledger-lbl { min-width:0; }
      .ed-ledger-day { padding-block:13px; }
      .ed-ledger-day:hover { background:#ffffff80; }
      .ed-ledger-num, .ed-mono-k { color:INK; }
      .ed-cta-primary { background:INK; border-color:INK; color:white; min-height:46px; border-radius:4px; }
      .ed-cta-primary:hover { background:#12151e; }
      .ed-cover .ed-kw, .ed-h1-main { white-space:normal; overflow-wrap:anywhere; max-width:100%; }
      .ed-cover .ed-kw { display:inline; }
      .ed-section h2 { letter-spacing:-.045em; }
      .ed-nav-link, .ed-lang-btn { min-height:44px; display:inline-flex; align-items:center; }
    }
    @media screen and (min-width:761px) {
      .ed-monograph-top { grid-column:1; grid-row:1; }
      .folio-print { grid-column:2; grid-row:1; }
      .ed-monograph-columns { grid-column:1/-1; grid-row:2; }
    }
    @media screen and (max-width:760px) {
      .ed-cover-monograph .ed-grid-wrap { grid-template-columns:minmax(0,1fr); }
      .ed-cover .ed-h1.is-display { font-size:clamp(2.25rem,10.8vw,4rem); }
      .folio-print { width:min(100%,360px); margin:16px auto 0; }
      .ed-monograph-columns { margin-top:16px; gap:18px; grid-template-columns:minmax(0,1fr); }
      .ed-mono-row { grid-template-columns:4.4em minmax(0,1fr); gap:6px; }
      .ed-ledger-day { grid-template-columns:auto 1fr; gap:4px 12px; }
      .ed-ledger-hrs { grid-column:2; }
      .ed-cover .ed-monograph-host { margin-bottom:14px; }
    }
    @media screen and (prefers-reduced-motion:no-preference) {
      .folio-print { animation:unfold .65s ease-out both; }
      @keyframes unfold { from { transform:translateY(12px) rotate(-4deg); opacity:.35; } }
    }
    @media print { .folio-print { display:none } }
    """
    if edition == "fold":
        css += """
        @media screen and (min-width:761px) {
          .folio-print { grid-column:1; grid-row:1; width:92%; }
          .ed-monograph-top { grid-column:2; grid-row:1; }
          .ed-monograph-columns { grid-column:1/-1; grid-row:2; }
          .ed-cover .ed-h1-year { font-family:Georgia,serif; font-style:italic; }
        }
        """
    if edition == "orbit":
        css += """
        @media screen and (min-width:1000px) {
          .ed-cover-monograph .ed-grid-wrap { grid-template-columns:minmax(0,1.25fr) minmax(0,1fr); }
          .folio-print { grid-column:2; grid-row:1/3; }
          .ed-monograph-top { grid-column:1; grid-row:1; }
          .ed-monograph-columns { grid-column:1; grid-row:2; grid-template-columns:minmax(0,1fr); gap:16px; }
          .ed-monograph-index { display:flex; flex-wrap:wrap; gap:8px 16px; }
          .ed-ledger-day { display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding:6px 0; }
          .ed-ledger-num { display:none; }
          .ed-cover .ed-h1-year { font-size:.72em; }
        }
        """
    return art, css.replace("INK", ink).replace("PAPER", paper)


def build_editorial_web_html(public_data, embedded_only=False, compare_preview=False, has_static_ics=False):
    """단일 정적 index.html 을 생성한다. 외부 글꼴·CDN 요청이 없으며 JS 비활성 시에도 전 내용을 읽을 수 있다."""
    d = public_data or {}
    lang = "en" if d.get("lang_default") == "en" else "ko"
    plan = resolve_editorial_plan(d)
    motion_plan = resolve_motion_plan(d, plan)
    reg_state = _detect_registration_state(d)
    d = copy.deepcopy(d)
    for k_priv in list(d.keys()):
        if str(k_priv).startswith("_"):
            d.pop(k_priv, None)
    if plan.get("visual_mode") in ("illustration", "typographic") and isinstance(d.get("hero"), dict):
        d["hero"]["image"] = ""
        d["hero"].pop("sources", None)
    if motion_plan["present"]:
        d["_motion_resolved"] = motion_plan

    title_txt = tx(d.get("title"), lang) or d.get("slug") or "학술행사"
    date_txt = tx(_date_summary_obj(d), lang)
    venue_txt = tx(_venue_inline_obj(d), lang)
    meta_desc = " · ".join(x for x in (title_txt, date_txt, venue_txt) if x)

    og_image_meta = ""
    if str(d.get("og_image") or "").strip():
        og_image_meta = f'<meta property="og:image" content="{esc(d["og_image"])}">'

    cover_html = _render_cover_html(d, plan, reg_state, lang=lang)
    notices_html = _render_notices_strip_html(d, lang=lang)
    about_obj = d.get("about")
    about_html = ""
    if isinstance(about_obj, dict) and (tx(about_obj, "ko") or tx(about_obj, "en")) and plan["body_mode"] not in ("narrative-parts", "title-axis-schedule"):
        about_html = f"""
        <section class="ed-section ed-about-section" id="about">
          <div class="ed-grid-wrap">
            <p class="ed-about-lead">{render_bi(about_obj, lang)}</p>
          </div>
        </section>"""
    prog_and_spk_html = _render_program_and_speakers_html(d, plan, lang=lang, has_static_ics=has_static_ics)
    reg_html = _render_registration_section_html(d, reg_state, plan, lang=lang, compare_preview=compare_preview)
    venue_footer_html = _render_venue_and_colophon_html(d, plan, lang=lang)

    css = _build_editorial_css(plan)
    ed = d.get("editorial_design") or {}
    edition = ed.get("folio") if isinstance(ed, dict) else None
    if edition in ("wave", "fold", "orbit") and 'class="ed-cover ed-cover-monograph"' in cover_html:
        art, style = _folio_cover(edition, custom_accent=str(ed.get("accent") or "").strip())
        rail_marker = '<div class="ed-window-datum-rail'
        if rail_marker in cover_html:
            cover_html = cover_html.replace(rail_marker, art + rail_marker, 1)
        else:
            marker = '<div class="ed-monograph-columns">'
            cover_html = cover_html.replace(marker, art + marker, 1)
        css += style
    js = _build_editorial_js()
    data_attrs = []
    if embedded_only:
        data_attrs.append("data-embedded-only")
    if compare_preview:
        data_attrs.append("data-compare-preview")
    attr_s = (" " + " ".join(data_attrs)) if data_attrs else ""
    safe_json = json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    css += '\n    /* Carbon v2: 7종 행사 유형 맞춤형 본문·검색·실시간 프리뷰 변수 */\n    .ed-h1, .ed-h1-main { overflow-wrap: anywhere; }\n    .ed-cover img, .ed-band-photo img, .ed-gate-stage img, .ed-split-photo img {\n      object-position: var(--ed-hero-pos, center center);\n      filter: brightness(var(--ed-hero-bright, 1));\n    }\n    .ed-cover[data-title-align="center"] .ed-h1,\n    .ed-cover[data-title-align="center"] .ed-subtitle-official,\n    .ed-cover[data-title-align="center"] .ed-monograph-host { text-align: center; justify-content: center; }\n    .ed-cover[data-title-align="right"] .ed-h1,\n    .ed-cover[data-title-align="right"] .ed-subtitle-official,\n    .ed-cover[data-title-align="right"] .ed-monograph-host { text-align: right; justify-content: flex-end; }\n    .ed-prep-box { background: var(--ed-surface, #fff); border: 1.5px solid var(--ed-rule-strong, #181a1e); padding: 20px 24px; }\n    .ed-prep-h2 { margin: 0 0 14px; font-size: 1.18rem; letter-spacing: -0.02em; }\n    .ed-prep-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px 20px; }\n    .ed-prep-item { border-top: 1px solid var(--ed-rule, #d8d4ca); padding-top: 8px; }\n    .ed-prep-k { display: block; font-size: 0.78rem; font-weight: 700; color: var(--ed-accent); margin-bottom: 4px; }\n    .ed-prep-v { font-size: 0.94rem; line-height: 1.55; }\n    .ed-solo-card { display: grid; grid-template-columns: minmax(200px, 280px) minmax(0, 1fr); gap: 28px; background: var(--ed-surface, #fff); border-top: 2px solid var(--ed-rule-strong, #181a1e); border-bottom: 1px solid var(--ed-rule, #d8d4ca); padding: 28px 0; }\n    @media (max-width: 760px) { .ed-solo-card { grid-template-columns: 1fr; gap: 16px; } }\n    .ed-solo-kicker { display: inline-block; font-size: 0.78rem; font-weight: 700; color: var(--ed-accent); letter-spacing: 0.04em; margin-bottom: 6px; }\n    .ed-solo-name { margin: 0 0 6px; font-size: 1.45rem; }\n    .ed-solo-aff { color: var(--ed-muted); font-size: 0.94rem; }\n    .ed-solo-talk-title { margin: 0 0 12px; font-size: clamp(1.35rem, 2.3vw, 1.85rem); line-height: 1.3; letter-spacing: -0.025em; }\n    .ed-solo-meta-row { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-bottom: 16px; font-size: 0.92rem; color: var(--ed-muted); }\n    .ed-solo-abstract h4 { margin: 0 0 8px; font-size: 0.88rem; color: var(--ed-muted); }\n    .ed-solo-abstract p { margin: 0; font-size: 1rem; line-height: 1.72; white-space: pre-line; }\n    .ed-intensive-speaker { background: var(--ed-surface, #fff); border-left: 4px solid var(--ed-accent); padding: 14px 18px; margin-bottom: 18px; }\n    .ed-int-who { font-size: 1.08rem; }\n    .ed-int-aff { color: var(--ed-muted); font-size: 0.92rem; margin-left: 8px; }\n    .ed-int-list { border-top: 1.5px solid var(--ed-rule-strong, #181a1e); }\n    .ed-int-row { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 18px; padding: 16px 0; border-bottom: 1px solid var(--ed-rule, #d8d4ca); align-items: baseline; }\n    .ed-int-row.is-break { padding: 10px 0; color: var(--ed-muted); font-size: 0.9rem; background: rgba(0,0,0,0.015); }\n    .ed-int-ord { display: inline-block; font-weight: 700; color: var(--ed-accent); margin-right: 8px; font-size: 0.86rem; }\n    .ed-int-time { font-variant-numeric: tabular-nums; font-size: 0.93rem; color: var(--ed-muted); }\n    .ed-int-body h3 { margin: 0; font-size: 1.12rem; line-height: 1.38; }\n    @media (max-width: 640px) { .ed-int-row { grid-template-columns: 1fr; gap: 4px; } }\n    .ed-sched-search-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 0 0 14px; }\n    .ed-sched-search-input { flex: 1 1 240px; max-width: 380px; min-height: 44px; padding: 8px 13px; border: 1px solid var(--ed-rule-strong, #181a1e); background: var(--ed-surface, #fff); color: var(--ed-ink); font: inherit; font-size: 0.92rem; }\n    .ed-sched-reset-btn { min-height: 44px; padding: 8px 14px; border: 1px solid var(--ed-rule-strong, #181a1e); background: transparent; color: var(--ed-ink); font: inherit; font-size: 0.86rem; font-weight: 600; cursor: pointer; }\n    .ed-sched-empty { width: 100%; margin: 6px 0 0; padding: 14px; background: var(--ed-surface, #fff); border: 1px dashed var(--ed-muted); font-size: 0.92rem; color: var(--ed-muted); }\n'
    return f"""<!DOCTYPE html>
<html lang="{esc(lang)}" data-editorial-composition="{esc(plan['composition'])}" data-editorial-body="{esc(plan['body_mode'])}" data-motion-motif="{esc(motion_plan['motif'])}" data-motion-active="{'1' if motion_plan['active'] else '0'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc(title_txt)}</title>
  <meta name="description" content="{esc(meta_desc)}">
  <meta property="og:title" content="{esc(title_txt)}">
  <meta property="og:description" content="{esc(meta_desc)}">
  <meta property="og:type" content="website">
  {og_image_meta}
  <style>{css}</style>
</head>
<body>
  <a href="#program" class="ed-skip">{esc("본문 프로그램으로 바로가기" if lang == "ko" else "Skip to program")}</a>
  {cover_html}
  <main id="main-content">
    {notices_html}
    {about_html}
    {prog_and_spk_html}
    {reg_html}
    {venue_footer_html}
  </main>
  <div class="ed-modal-backdrop" id="ed-email-modal" hidden role="dialog" aria-modal="true" aria-labelledby="ed-modal-title">
    <div class="ed-modal">
      <h3 id="ed-modal-title">{render_bi({"ko": "이메일 주소 확인", "en": "Confirm email address"}, lang)}</h3>
      <p style="margin:0 0 8px;font-size:0.86rem;color:var(--ed-muted);">{render_bi({"ko": "자동 수집 방지를 위해 아래 다섯 자리 숫자를 입력해 주세요.", "en": "Enter the 5 digits below to view the email address."}, lang)}</p>
      <canvas id="ed-captcha-canvas" width="140" height="42" aria-label="확인 숫자 그림"></canvas>
      <div class="ed-modal-row">
        <input type="text" id="ed-captcha-input" inputmode="numeric" maxlength="5" autocomplete="off">
        <button type="button" class="ed-cta-primary" id="ed-captcha-verify">{render_bi({"ko": "확인", "en": "Verify"}, lang)}</button>
      </div>
      <p id="ed-email-result" style="margin:6px 0;font-weight:600;"></p>
      <button type="button" class="ed-cta-quiet" id="ed-modal-close">{render_bi({"ko": "닫기", "en": "Close"}, lang)}</button>
    </div>
  </div>
  <script id="site-data" type="application/json"{attr_s}>{safe_json}</script>
  <script>{js}</script>
</body>
</html>
"""


# --- 7절: A2 세로(420×594mm) 매체별 인쇄 교정본 포스터 & 1200×630 공유 이미지 ---

def build_editorial_poster_html(data, size="A2", lang="both", image_dims=None):
    """웹과 같은 제목·정렬 기준·대표 장면을 쓰되 A2 세로 지면(420×594mm 등)의 물리 비례에 맞게 다시 조판한다."""
    d = data or {}
    sz = str(size or "A2").upper()
    w_mm, h_mm = PF.PAPER_MM.get(sz, (420, 594))
    plan = resolve_editorial_plan(d)
    pal = plan["palette"]
    accent = plan["accent"]
    comp = plan["composition"]
    p_lang = "en" if lang == "en" else "ko"

    title_ko = tx(d.get("title"), p_lang)
    title_sub = tx(d.get("title"), "en") if lang == "both" and tx(d.get("title"), "en") != title_ko else ""
    main_t, yr_t = split_title_and_year(title_ko)
    date_txt = tx(_date_summary_obj(d), p_lang)
    venue_txt = tx(_venue_inline_obj(d), p_lang)
    addr_txt = tx((d.get("venue") or {}).get("address"), p_lang)

    speakers = [s for s in (d.get("speakers") or []) if isinstance(s, dict) and tx(s.get("name"), p_lang)]
    spk_by_id = {str(s.get("id")): s for s in speakers if s.get("id")}
    spk_sess_map = _build_speaker_session_map(d)
    program = [p for p in (d.get("program") or []) if isinstance(p, dict)]

    spk_cols = 3 if (comp == "threshold-nocturne" and len(speakers) >= 9) else (2 if len(speakers) >= 6 else 1)
    spk_items = []
    for sp in speakers:
        sid = str(sp.get("id") or "")
        nm = tx(sp.get("name"), p_lang)
        en_n = tx(sp.get("name"), "en")
        aff = tx(sp.get("affiliation"), p_lang)
        sub_n = f' <span class="p-spk-en">{esc(en_n)}</span>' if (lang == "both" and en_n and en_n != nm) else ""
        sess_l = spk_sess_map.get(sid) or []
        slot_tag = ""
        if sess_l:
            s0 = sess_l[0]
            mmdd = s0["date"][5:].replace("-", ".") if len(s0["date"]) == 10 else ""
            t0 = re.split(r"[–\-~]", s0["time"])[0].strip() if s0["time"] else ""
            slot_tag = f'<span class="p-spk-slot">{esc((mmdd + " " + t0).strip())}</span>'
        sp_topic = tx(sp.get("title"), p_lang)
        topic_line = f'<div class="p-spk-topic">{esc(sp_topic)}</div>' if sp_topic else ""
        spk_items.append(
            f'<li><div class="p-spk-main"><span class="p-spk-nm"><strong>{esc(nm)}</strong>{sub_n}</span>'
            f'<span class="p-spk-right">{esc(aff)}{slot_tag}</span></div>{topic_line}</li>'
        )

    day_rows = []
    for day in program[:5]:
        dl = tx(day.get("label"), p_lang) or str(day.get("date") or "")
        items = [it for it in (day.get("items") or []) if isinstance(it, dict)]
        times = [str(it.get("time") or "").strip() for it in items if str(it.get("time") or "").strip()]
        t_span = ""
        if times:
            t0 = re.split(r"[–\-~]", times[0])[0].strip()
            t1_parts = re.split(r"[–\-~]", times[-1])
            t1 = t1_parts[-1].strip() if len(t1_parts) > 1 else t1_parts[0].strip()
            t_span = f"{t0}–{t1}"
        mini_lines = []
        for it in items[:12]:
            tm_i = str(it.get("time") or ("추후 안내" if p_lang == "ko" else "TBA")).strip()
            sid_i = str(it.get("speaker_id") or "").strip()
            sp_i = spk_by_id.get(sid_i)
            it_title = tx(it.get("title"), p_lang)
            if sp_i:
                sp_nm_i = tx(sp_i.get("name"), p_lang)
                sp_t_i = tx(sp_i.get("title"), p_lang)
                desc_i = f"{sp_nm_i} · {sp_t_i}" if sp_t_i else f"{sp_nm_i} ({tx(sp_i.get('affiliation'), p_lang)})"
            else:
                inl_s = tx(it.get("speaker"), p_lang)
                desc_i = f"{it_title} — {inl_s}" if inl_s else it_title
            mini_lines.append(f'<div class="p-mini-it"><span class="p-mini-tm">{esc(tm_i)}</span><span>{esc(desc_i)}</span></div>')
        more_cnt = max(0, len(items) - 12)
        if more_cnt:
            mini_lines.append(f'<div class="p-mini-more">{esc(f"외 {more_cnt}개 세션 · 전체 시간표 홈페이지 참조" if p_lang == "ko" else f"+ {more_cnt} more sessions on website")}</div>')
        day_rows.append(
            f'<div class="p-day-block"><div class="p-day-top"><strong>{esc(dl)}</strong>'
            f'<span>{esc(t_span)}</span></div>'
            f'<div class="p-mini-list">{"".join(mini_lines)}</div></div>'
        )

    comm_lines = []
    for g in (d.get("committees") or []):
        if isinstance(g, dict):
            gn = tx(g.get("name"), p_lang)
            m_names = ", ".join(tx(m.get("name"), p_lang) for m in (g.get("members") or []) if isinstance(m, dict) and tx(m.get("name"), p_lang))
            if gn and m_names:
                comm_lines.append(f"<div><strong>{esc(gn)}</strong> {esc(m_names)}</div>")

    qr_info = PF.resolve_poster_qrs(d)
    info_url = qr_info["info_url"]
    qr_block = ""
    if info_url and not qr_info["errors"]:
        qr_svg = PF.make_qr_svg(info_url, dark="#111111")
        readable_url = re.sub(r"^https?://", "", info_url).rstrip("/")
        if qr_svg:
            qr_block = (
                f'<div class="p-qr-card">'
                f'<div class="p-qr-svg">{qr_svg}</div>'
                f'<div class="p-qr-text">'
                f'<strong>{esc("홈페이지 · 프로그램" if p_lang == "ko" else "Website & Program")}</strong>'
                f'<span class="p-qr-url">{esc(readable_url)}</span>'
                f"</div></div>"
            )
        else:
            qr_block = f'<div class="p-qr-text-only"><strong>Web</strong> {esc(readable_url)}</div>'

    footer_org = tx(d.get("footer"), p_lang) or tx(d.get("host"), p_lang) or title_ko
    sponsors = [s for s in (d.get("sponsors") or []) if isinstance(s, dict)]
    sponsor_html = ""
    if sponsors:
        sp_parts = []
        for sp in sponsors:
            lg = str(sp.get("logo") or "").strip()
            sn = tx(sp.get("name"), p_lang)
            if lg:
                sp_parts.append(f'<span class="p-sp-item"><img src="{esc(lg)}" alt="{esc(sn)}"><span>{esc(sn)}</span></span>')
            elif sn:
                sp_parts.append(f'<span class="p-sp-item"><span>{esc(sn)}</span></span>')
        sponsor_html = f'<div class="p-sponsors">{"".join(sp_parts)}</div>'

    hero = d.get("hero") or {}
    poster_cfg = d.get("poster") if isinstance(d.get("poster"), dict) else {}
    has_dedicated_poster_img = bool(poster_cfg.get("image"))
    hero_src = str(poster_cfg.get("image") or hero.get("image") or "").strip()
    guide = PP.CATALOG_EDITORIAL_GUIDE.get(plan["asset_id"]) or {}
    if hero_src:
        photo_credit = tx(hero.get("caption"), p_lang) or guide.get("caption_ko" if p_lang == "ko" else "caption_en") or ""
        cred_extra = tx(hero.get("credit"), p_lang)
        if cred_extra and cred_extra not in photo_credit:
            photo_credit = f"{photo_credit} · {cred_extra}".strip(" ·")
    else:
        photo_credit = "" 

    poster_photo_mode = plan["poster_photo_mode"]
    inset_300ppi = poster_photo_mode == "inset-300ppi"
    ppi_note = "교정본(Proof) · 인쇄소 도련·CMYK 프로파일 확정 전 검토용"
    if hero_src and image_dims and len(image_dims) == 2:
        target_photo_w = min(200.0, w_mm - 48.0) if inset_300ppi else float(w_mm)
        # 이미 크롭된 웹 파생본이면 중복 크롭 계산을 하지 않고 실제 픽셀 전체(0,0,1,1)로 계산
        crop_for_calc = plan["desktop_crop"] if has_dedicated_poster_img else [0.0, 0.0, 1.0, 1.0]
        rep = PP.compute_crop_ppi_report(image_dims[0], image_dims[1], crop_for_calc, target_photo_w)
        ppi_note = (
            f"교정본(Proof) · 유효 {rep['effective_ppi']} PPI "
            f"({rep['remaining_px'][0]}×{rep['remaining_px'][1]}px / 폭 {rep['print_mm'][0]}mm"
            + (f" · 300 PPI 기준 최대 폭 {rep['max_width_mm_at_300ppi']}mm" if rep["effective_ppi"] < 295 else " · 300 PPI 충족")
            + ")"
        )

    title_stack = FONT_STACK_SERIF if plan["title_font"] == "serif" else FONT_STACK_SANS
    h1_pt = "39pt" if plan["is_long_title"] else ("64pt" if not hero_src else "56pt")

    am_poster = d.get("artwork_manifest") if isinstance(d.get("artwork_manifest"), dict) else (plan.get("artwork_manifest") or {})
    poster_art_uri = str(am_poster.get("poster_data_uri") or am_poster.get("web_desktop_src") or hero_src or "").strip()

    if comp in ("woodblock-plate", "horizon-plate") and poster_art_uri:
        is_wb = comp == "woodblock-plate"
        hero_bg = "#091239" if is_wb else "#FDE8C5"
        hero_ink = "#FFECD0" if is_wb else "#13294C"
        hero_sub = "rgba(255,236,208,0.80)" if is_wb else "rgba(19,41,76,0.76)"
        kicker_col = "#FFCA72" if is_wb else "#933315"
        ed_cfg_p = d.get("editorial_design") if isinstance(d.get("editorial_design"), dict) else {}
        t_lines_p = ed_cfg_p.get("title_lines_ko") or _auto_semantic_korean_lines(main_t, mode="woodblock" if is_wb else "horizon")
        h1_lines_html = "<br>".join(f'<span class="ed-kw">{esc(ln)}</span>' for ln in t_lines_p if str(ln).strip()) or prevent_orphan_korean_chunks(main_t)
        cap_p = tx(am_poster.get("caption"), p_lang)
        plate_w_mm = 266.0 if is_wb else 348.0
        eff_p_note = ppi_note
        if image_dims and len(image_dims) == 2:
            src_px_w = int(round(image_dims[0] * (0.712 if is_wb else 1.0)))
            eff_v = round(src_px_w / (plate_w_mm / 25.4), 1)
            eff_p_note = f"원화 도판 유효 {eff_v} PPI ({src_px_w}×{image_dims[1]}px / 도판 폭 {plate_w_mm:.0f}mm) · 유료 API 0회 ($0.00) · 인쇄 교정본(Proof)"

        p_rows_v43 = []
        s_cnt = 0
        for d_idx, day in enumerate(program[:3]):
            d_items = [it for it in (day.get("items") or []) if isinstance(it, dict)]
            for i_idx, it in enumerate(d_items[:18]):
                kind_i = str(it.get("kind") or "talk").strip().lower()
                tm_i = str(it.get("time") or "").strip()
                t_i = tx(it.get("title"), p_lang)
                is_disc = any(kw in t_i for kw in ("종합 토론", "종합토론", "라운드테이블", "General Discussion"))
                if kind_i in ("session", "part") or bool(it.get("is_session_header")):
                    non_th = TI.is_non_thematic_item(it)
                    sid_p = TI._stable_session_id(it.get("session_id") or it.get("id"), it.get("title"), i_idx + 1)
                    if not non_th:
                        s_cnt += 1
                    ord_p = (f"제{s_cnt}부" if p_lang == "ko" else f"Part {s_cnt}") if (is_wb and not non_th) else (f"{s_cnt:02d}" if not non_th else "")
                    pic_p = ""
                    if (not is_wb) and (not non_th) and plan.get("session_pictograms_enabled"):
                        raw_svg_p = (plan.get("session_pictograms_24") or {}).get(sid_p) or ""
                        if raw_svg_p:
                            pic_p = f'<span class="p-sess-pic">{raw_svg_p}</span>'
                    ord_tag = f'<span class="p-sess-ord">{esc(ord_p)}</span>' if ord_p else ""
                    tm_tag = f'<span class="p-sess-tm">{esc(tm_i)}</span>' if tm_i else ""
                    wb_cls = " is-wb-part" if is_wb else ""
                    p_rows_v43.append(
                        f'<div class="p-sess-hdr{wb_cls}">{ord_tag}{pic_p}<strong class="p-sess-nm">{esc(t_i)}</strong>{tm_tag}</div>'
                    )
                else:
                    sid_spk = str(it.get("speaker_id") or "").strip()
                    sp_i = spk_by_id.get(sid_spk)
                    if sp_i:
                        sp_nm_i = tx(sp_i.get("name"), p_lang)
                        sp_aff_i = tx(sp_i.get("affiliation"), p_lang)
                        sp_t_i = tx(sp_i.get("title"), p_lang)
                        talk_lbl = sp_t_i if (t_i in ("", "강연", "발표", "초청강연", "Talk") and sp_t_i) else (t_i or sp_t_i)
                        who_lbl = f"{sp_nm_i} ({sp_aff_i})" if sp_aff_i else sp_nm_i
                        desc_html = f'<span class="p-talk-t">{esc(talk_lbl)}</span> <span class="p-talk-w">— {esc(who_lbl)}</span>'
                    else:
                        inl_s = tx(it.get("speaker"), p_lang)
                        desc_html = f'<span class="p-talk-t">{esc(t_i)}</span>' + (f' <span class="p-talk-w">— {esc(inl_s)}</span>' if inl_s else "")
                    row_cls = " is-disc-capstone" if is_disc else (" is-quiet" if TI.is_non_thematic_item(it) else "")
                    p_rows_v43.append(
                        f'<div class="p-sched-it{row_cls}"><span class="p-sched-tm">{esc(tm_i)}</span><span class="p-sched-desc">{desc_html}</span></div>'
                    )

        host_txt_p = tx(d.get("host"), p_lang)
        kicker_p_tag = f'<p class="p-host-kicker">{esc(host_txt_p)}</p>' if host_txt_p else ""
        sub_p_tag = f'<p class="sub-en">{esc(title_sub)}</p>' if title_sub else ""
        addr_p_tag = f"<p>{esc(addr_txt)}</p>" if addr_txt else ""
        fee_p_txt = tx((d.get("registration") or {}).get("fee") or (d.get("registration") or {}).get("note"), p_lang) or "세부 일정 및 초록은 QR 홈페이지를 참조해 주세요."
        cap_sep = " · " if cap_p else ""

        wb_hero_html = (
            f'<div class="v43-wb-hero">'
            f'  <div class="v43-wb-copy">'
            f'    {kicker_p_tag}'
            f'    <h1>{h1_lines_html}</h1>'
            f'    {sub_p_tag}'
            f'    <div class="v43-wb-meta"><strong>{esc(date_txt)}</strong><br><span>{esc(venue_txt)}</span></div>'
            f'  </div>'
            f'  <div class="v43-wb-art"><img src="{esc(poster_art_uri)}" alt="{esc(cap_p or title_ko)}"></div>'
            f'</div>'
        )
        hz_hero_html = (
            f'<div class="v43-hz-hero">'
            f'  <div class="v43-hz-copy">'
            f'    {kicker_p_tag}'
            f'    <h1>{h1_lines_html}</h1>'
            f'    {sub_p_tag}'
            f'  </div>'
            f'  <div class="v43-hz-art"><img src="{esc(poster_art_uri)}" alt="{esc(cap_p or title_ko)}"></div>'
            f'</div>'
            f'<div class="v43-meta-strip"><strong>{esc(date_txt)}</strong><span>{esc(venue_txt)}</span></div>'
        )
        hero_top_html = wb_hero_html if is_wb else hz_hero_html

        return f"""<!DOCTYPE html>
<html lang="{esc(p_lang)}">
<head>
<meta charset="utf-8">
<title>{esc(title_ko)} — {esc(sz)} Poster</title>
<style>
  @page {{ size: {w_mm}mm {h_mm}mm; margin: 0; }}
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: {w_mm}mm; height: {h_mm}mm;
    background: {pal['bg']}; color: {pal['ink']};
    font-family: {FONT_STACK_SANS}; overflow: hidden; word-break: keep-all;
  }}
  .sheet {{ width: {w_mm}mm; height: {h_mm}mm; display: flex; flex-direction: column; justify-content: space-between; }}
  .ed-kw {{ display: inline-block; white-space: nowrap; }}
  .p-host-kicker {{ margin: 0 0 2.5mm; font-size: 9.2pt; font-weight: 700; color: {kicker_col}; letter-spacing: 0.05em; }}
  .v43-wb-hero {{
    width: {w_mm}mm; height: 196mm; background: {hero_bg}; color: {hero_ink};
    display: grid; grid-template-columns: 146mm 274mm; align-items: center; overflow: hidden;
    border-bottom: 1.2mm solid #8E341A; flex-shrink: 0;
  }}
  .v43-wb-copy {{ padding: 14mm 6mm 14mm 22mm; z-index: 2; }}
  .v43-wb-copy h1 {{
    margin: 0; font-family: {FONT_STACK_SERIF}; font-size: 40pt; font-weight: 700;
    line-height: 1.14; letter-spacing: -0.035em; color: #FFECD0;
  }}
  .v43-wb-copy .sub-en {{ margin: 3mm 0 6mm; font-family: {FONT_STACK_SERIF}; font-size: 10.5pt; color: {hero_sub}; }}
  .v43-wb-meta {{
    padding-top: 4mm; border-top: 0.3mm solid rgba(255,236,208,0.28);
    font-family: {FONT_STACK_SERIF}; font-size: 9.8pt; line-height: 1.55; color: #F7E7CE;
  }}
  .v43-wb-art {{ width: 274mm; height: 196mm; overflow: hidden; position: relative; display: flex; align-items: center; }}
  .v43-wb-art img {{ width: 140.45%; max-width: none; margin-left: -40.45%; height: auto; display: block; }}
  .v43-hz-hero {{
    width: {w_mm}mm; height: 196mm; background: {hero_bg}; color: {hero_ink};
    position: relative; overflow: hidden; border-bottom: 0.5mm solid rgba(19,41,76,0.24); flex-shrink: 0;
  }}
  .v43-hz-copy {{ position: absolute; left: 22mm; top: 13mm; width: 185mm; z-index: 3; }}
  .v43-hz-copy h1 {{
    margin: 0; font-family: {FONT_STACK_SANS}; font-size: 29.5pt; font-weight: 900;
    line-height: 1.14; letter-spacing: -0.048em; color: #13294C;
  }}
  .v43-hz-copy .sub-en {{ margin: 2.5mm 0 0; font-size: 9.4pt; color: {hero_sub}; line-height: 1.35; max-width: 155mm; }}
  .v43-hz-art {{
    position: absolute; right: 0; bottom: 0; width: 360mm; height: 180mm; overflow: hidden;
  }}
  .v43-hz-art::before {{
    content: ""; position: absolute; inset: 0 auto 0 0; width: 38mm;
    background: linear-gradient(to right, #FDE8C5 0%, #FDE8C5 18%, rgba(253,232,197,0) 100%); z-index: 2;
  }}
  .v43-hz-art::after {{
    content: ""; position: absolute; inset: 0 35% auto 0; height: 14mm;
    background: linear-gradient(to bottom, #FDE8C5 0%, rgba(253,232,197,0) 100%); z-index: 2;
  }}
  .v43-hz-art img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .v43-meta-strip {{
    margin: 0 22mm; padding: 3.8mm 0; border-bottom: 0.45mm solid {pal['rule_strong']};
    display: flex; justify-content: space-between; align-items: baseline; font-size: 11.2pt; font-variant-numeric: tabular-nums;
  }}
  .v43-body {{
    flex: 1 1 auto; padding: 6.5mm 22mm 4mm; display: flex; flex-direction: column; justify-content: flex-start; gap: 6.5mm; overflow: hidden;
  }}
  .p-sched-rows {{ display: grid; gap: 1.75mm; }}
  .p-sess-hdr {{
    margin-top: 2mm; padding: 1.7mm 2.6mm; background: {pal['surface']};
    border-top: 0.45mm solid {pal['rule_strong']}; border-bottom: 0.22mm solid {pal['rule']};
    display: flex; align-items: center; gap: 2.4mm;
  }}
  .p-sess-hdr.is-wb-part {{ background: rgba(9,18,57,0.05); border-top: 0.6mm solid #091239; }}
  .p-sess-hdr:first-child {{ margin-top: 0; }}
  .p-sess-ord {{ font-size: 8.8pt; font-weight: 800; color: {accent}; font-variant-numeric: tabular-nums; min-width: 8mm; }}
  .p-sess-hdr.is-wb-part .p-sess-ord {{ background: #091239; color: #FFECD0; padding: 0.4mm 1.8mm; font-family: {FONT_STACK_SERIF}; }}
  .p-sess-pic {{ display: inline-flex; width: 5.5mm; height: 5.5mm; flex-shrink: 0; }}
  .p-sess-pic svg {{ width: 5.5mm; height: 5.5mm; display: block; }}
  .p-sess-nm {{ font-family: {title_stack}; font-size: 10.4pt; font-weight: 700; color: {pal['ink']}; flex: 1 1 auto; }}
  .p-sess-tm {{ font-size: 8.6pt; font-weight: 600; color: {pal['muted']}; font-variant-numeric: tabular-nums; }}
  .p-sched-it {{
    display: grid; grid-template-columns: 23mm 1fr; gap: 2.4mm;
    font-size: 8.9pt; line-height: 1.36; padding: 0.55mm 0; border-bottom: 0.16mm solid {pal['rule']};
  }}
  .p-sched-it.is-quiet {{ color: {pal['muted']}; font-size: 8.3pt; }}
  .p-sched-it.is-disc-capstone {{
    margin-top: 1.4mm; padding: 1.6mm 2.4mm; background: rgba(142,52,26,0.07);
    border-left: 0.9mm solid #8E341A; border-bottom: 0.3mm solid rgba(142,52,26,0.28); font-weight: 700;
  }}
  .p-sched-tm {{ font-variant-numeric: tabular-nums; font-weight: 600; color: {pal['muted']}; }}
  .p-talk-t {{ font-weight: 600; color: {pal['ink']}; }}
  .p-talk-w {{ color: {pal['muted']}; }}
  .p-them-bottom-grid {{
    margin-top: 2.5mm; padding-top: 3mm; border-top: 0.4mm solid {pal['rule_strong']};
    display: grid; grid-template-columns: 1.5fr 0.85fr; gap: 8mm; align-items: start;
  }}
  .spk-side-head {{ margin: 0 0 2mm; font-size: 9.4pt; font-weight: 700; color: {pal['muted']}; border-bottom: 0.35mm solid {pal['rule_strong']}; padding-bottom: 1mm; }}
  .spk-grid {{ list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.6mm 6mm; }}
  .spk-grid li {{ font-size: 8.9pt; padding-bottom: 1mm; border-bottom: 0.16mm solid {pal['rule']}; }}
  .p-spk-main {{ display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; }}
  .p-spk-en {{ font-size: 7.8pt; color: {pal['muted']}; margin-left: 1mm; }}
  .p-spk-right {{ font-size: 8.1pt; color: {pal['muted']}; text-align: right; }}
  .p-spk-slot {{ font-size: 7.5pt; color: {accent}; margin-left: 1mm; font-variant-numeric: tabular-nums; font-weight: 600; }}
  .p-spk-topic {{ display: block; font-size: 8.1pt; color: {pal['ink']}; margin-top: 0.45mm; line-height: 1.32; }}
  .p-venue-box p {{ margin: 0 0 1.4mm; font-size: 8.5pt; line-height: 1.42; color: {pal['ink']}; }}
  .colophon {{
    padding: 3.5mm 22mm 9mm; border-top: 0.35mm solid {pal['rule_strong']};
    display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm; flex-shrink: 0;
  }}
  .org-col {{ font-size: 8.8pt; color: {pal['muted']}; line-height: 1.4; }}
  .org-col strong {{ display: block; color: {pal['ink']}; font-size: 10pt; }}
  .p-sponsors {{ display: flex; align-items: center; gap: 5mm; margin-top: 1.2mm; }}
  .p-sp-item {{ display: inline-flex; align-items: center; gap: 2mm; font-size: 8.6pt; color: {pal['ink']}; }}
  .p-sp-item img {{ height: 6mm; width: auto; }}
  .proof-line {{ font-size: 7.1pt; color: {pal['muted']}; margin-top: 1mm; font-variant-numeric: tabular-nums; }}
  .p-qr-card {{ display: flex; align-items: center; gap: 3mm; background: #FFFFFF; border: 0.35mm solid {pal['rule_strong']}; padding: 2mm 3.2mm; }}
  .p-qr-svg svg {{ width: 24mm; height: 24mm; display: block; }}
  .p-qr-text strong {{ display: block; font-size: 8.3pt; color: #141619; }}
  .p-qr-url {{ display: block; font-size: 7.6pt; color: #4E525B; margin-top: 0.5mm; word-break: break-all; max-width: 38mm; }}
</style>
</head>
<body>
  <div class="sheet" data-layout="editorial" data-poster-variant="{esc(comp)}">
    {hero_top_html}
    <div class="v43-body">
      <div class="p-sched-rows">{"".join(p_rows_v43)}</div>
      <div class="p-them-bottom-grid">
        <div>
          <h2 class="spk-side-head">{esc(f"발표 연사 · Speakers ({len(speakers)})")}</h2>
          <ul class="spk-grid">{"".join(spk_items[:8])}</ul>
        </div>
        <div class="p-venue-box">
          <h2 class="spk-side-head">{esc("장소 및 참가 안내 · Venue & Info")}</h2>
          <p><strong>{esc(venue_txt)}</strong></p>
          {addr_p_tag}
          <p>{esc(fee_p_txt)}</p>
        </div>
      </div>
    </div>
    <div class="colophon">
      <div class="org-col">
        <strong>{esc(footer_org)}</strong>
        {sponsor_html}
        <div class="proof-line">{esc(cap_p)}{cap_sep}{esc(eff_p_note)}</div>
      </div>
      {qr_block}
    </div>
  </div>
</body>
</html>"""

    if comp == "math-broadsheet" and plan.get("math_svg_desktop"):
        plan = dict(plan)
        plan["illustration_hero_svg"] = plan["math_svg_desktop"]
        plan["illustration_caption"] = (plan.get("artwork_manifest") or {}).get("caption") or plan.get("illustration_caption")
    if comp in ("illustrated-plate", "math-broadsheet") and plan.get("illustration_hero_svg"):
        # v4.2: 학회 주제 순수 벡터 대표 도판 + 세션별 맞춤형 픽토그램(주제 헤더에만 부착, 발표 행·휴식 행 생략) A2 인쇄 조판
        p_sess_blocks = []
        sess_ord_counter = 0
        for d_idx, day in enumerate(program[:5]):
            dl = tx(day.get("label"), p_lang) or str(day.get("date") or "")
            d_items = [it for it in (day.get("items") or []) if isinstance(it, dict)]
            row_frags = []
            for i_idx, it in enumerate(d_items[:18]):
                kind_i = str(it.get("kind") or "talk").strip().lower()
                tm_i = str(it.get("time") or "").strip()
                t_i = tx(it.get("title"), p_lang)
                if kind_i in ("session", "part") or bool(it.get("is_session_header")):
                    non_th = TI.is_non_thematic_item(it)
                    sid_p = TI._stable_session_id(it.get("session_id") or it.get("id"), it.get("title"), i_idx + 1)
                    if not non_th:
                        sess_ord_counter += 1
                    c_obj = it.get("code")
                    ord_p = tx(c_obj, p_lang) if c_obj else (
                        (f"제{sess_ord_counter}부" if p_lang == "ko" else f"Part {sess_ord_counter}")
                        if (kind_i == "part" and not non_th)
                        else (f"{sess_ord_counter:02d}" if not non_th else "")
                    )
                    pic_p = ""
                    if (not non_th) and plan.get("session_pictograms_enabled"):
                        raw_svg_p = (plan.get("session_pictograms_24") or {}).get(sid_p) or ""
                        if raw_svg_p:
                            pic_p = f'<span class="p-sess-pic">{raw_svg_p}</span>'
                    ord_span_p = f'<span class="p-sess-ord">{esc(ord_p)}</span>' if ord_p else ""
                    tm_span_p = f'<span class="p-sess-tm">{esc(tm_i)}</span>' if tm_i else ""
                    row_frags.append(
                        f'<div class="p-sess-hdr" data-session-id="{esc(sid_p)}">'
                        f'{ord_span_p}{pic_p}<strong class="p-sess-nm">{esc(t_i)}</strong>{tm_span_p}</div>'
                    )
                else:
                    sid_spk = str(it.get("speaker_id") or "").strip()
                    sp_i = spk_by_id.get(sid_spk)
                    if sp_i:
                        sp_nm_i = tx(sp_i.get("name"), p_lang)
                        sp_aff_i = tx(sp_i.get("affiliation"), p_lang)
                        sp_t_i = tx(sp_i.get("title"), p_lang)
                        talk_lbl = sp_t_i if (t_i in ("", "강연", "발표", "초청강연", "Talk", "Invited Talk") and sp_t_i) else (t_i or sp_t_i)
                        who_lbl = f"{sp_nm_i} ({sp_aff_i})" if sp_aff_i else sp_nm_i
                        desc_html = f'<span class="p-talk-t">{esc(talk_lbl)}</span> <span class="p-talk-w">— {esc(who_lbl)}</span>'
                    else:
                        inl_s = tx(it.get("speaker"), p_lang)
                        desc_html = f'<span class="p-talk-t">{esc(t_i)}</span>' + (f' <span class="p-talk-w">— {esc(inl_s)}</span>' if inl_s else "")
                    quiet_cls = " is-quiet" if TI.is_non_thematic_item(it) else ""
                    row_frags.append(
                        f'<div class="p-sched-it{quiet_cls}">'
                        f'<span class="p-sched-tm">{esc(tm_i or ("추후" if p_lang == "ko" else "TBA"))}</span>'
                        f'<span class="p-sched-desc">{desc_html}</span>'
                        f"</div>"
                    )
            if len(d_items) > 18:
                rem_n = len(d_items) - 18
                row_frags.append(
                    f'<div class="p-mini-more">{esc(f"외 {rem_n}개 항목 · 전체 일정은 홈페이지 참조" if p_lang == "ko" else f"+ {rem_n} more items on website")}</div>'
                )
            day_ban_p = f'<div class="p-day-banner"><strong>{esc(dl)}</strong></div>' if len(program) > 1 else ""
            p_sess_blocks.append(
                f'<div class="p-day-card">{day_ban_p}<div class="p-sched-rows">{"".join(row_frags)}</div></div>'
            )

        has_them_sess = len(plan.get("thematic_sessions") or []) >= 1
        h1_illust_pt = "31pt" if len(main_t) >= 24 else ("37pt" if plan["is_long_title"] else "48pt")
        cap_illust = tx(plan.get("illustration_caption"), p_lang)
        prov_note = "직접 제작 순수 벡터 SVG · 유료 API 호출 0회 ($0.00) · 인쇄 교정본(Proof)"
        body_cols_css = "1fr" if (has_them_sess and len(program) == 1) else ("1.15fr 0.95fr" if (not has_them_sess and spk_items) else f"repeat({min(2, max(1, len(program)))}, minmax(0, 1fr))")

        return f"""<!DOCTYPE html>
<html lang="{esc(p_lang)}">
<head>
<meta charset="utf-8">
<title>{esc(title_ko)} — {esc(sz)} Poster</title>
<style>
  @page {{ size: {w_mm}mm {h_mm}mm; margin: 0; }}
  :root {{ --p-deep: {pal['bg']}; --p-accent: {accent}; }}
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: {w_mm}mm; height: {h_mm}mm;
    background: {pal['bg']}; color: {pal['ink']};
    font-family: {FONT_STACK_SANS}; overflow: hidden; word-break: keep-all;
  }}
  .sheet {{
    width: {w_mm}mm; height: {h_mm}mm;
    display: flex; flex-direction: column; justify-content: space-between;
  }}
  .illust-hero {{
    position: relative; width: {w_mm}mm; padding: 16mm 24mm 8mm; overflow: hidden;
    border-bottom: 0.6mm solid {pal['rule_strong']}; background: {pal['bg']}; flex-shrink: 0;
    display: flex; flex-direction: column; gap: 5mm;
  }}
  .illust-art {{
    position: relative; width: 100%; height: 104mm; z-index: 1; order: 2;
  }}
  .illust-art > svg {{
    width: 100%; height: 100%; display: block;
  }}
  .illust-title-safe {{
    position: relative; z-index: 2; order: 1;
    width: 100%; padding: 0;
  }}
  .p-host-kicker {{
    margin: 0 0 2.5mm; font-size: 9.5pt; font-weight: 700; color: {pal['muted']}; letter-spacing: 0.03em;
  }}
  h1 {{
    margin: 0; font-family: {title_stack}; font-size: {h1_illust_pt}; font-weight: 700;
    line-height: 1.09; letter-spacing: -0.028em; color: {pal['ink']};
  }}
  .yr {{ display: inline-block; font-size: 0.62em; font-weight: 600; color: {accent}; margin-left: 2.5mm; font-variant-numeric: tabular-nums; }}
  .sub-en {{ margin: 2.8mm 0 0; font-size: 11.2pt; color: {pal['muted']}; line-height: 1.32; }}
  .illust-meta-strip {{
    margin: 0 24mm; padding: 4.2mm 0;
    border-bottom: 0.45mm solid {pal['rule_strong']};
    display: flex; justify-content: space-between; align-items: baseline; gap: 8mm;
    font-size: 11.6pt; font-variant-numeric: tabular-nums; flex-shrink: 0;
  }}
  .illust-program-zone {{
    flex: 1 1 auto; padding: 5.5mm 24mm 4mm;
    display: grid; grid-template-columns: {body_cols_css}; gap: 10mm;
    align-content: start; overflow: hidden;
  }}
  .p-day-banner {{
    font-size: 10pt; padding-bottom: 1.4mm; margin-bottom: 2mm;
    border-bottom: 0.4mm solid {pal['rule_strong']}; color: {pal['ink']};
  }}
  .p-sched-rows {{ display: grid; gap: 1.25mm; }}
  .p-sess-hdr {{
    margin-top: 2.2mm; padding: 1.8mm 2.6mm;
    background: {pal['surface']}; border-top: 0.45mm solid {pal['rule_strong']}; border-bottom: 0.22mm solid {pal['rule']};
    display: flex; align-items: center; gap: 2.4mm;
  }}
  .p-sess-hdr:first-child {{ margin-top: 0; }}
  .p-sess-ord {{ font-size: 8.8pt; font-weight: 700; color: {accent}; font-variant-numeric: tabular-nums; min-width: 6.5mm; }}
  .p-sess-pic {{ display: inline-flex; width: 5.8mm; height: 5.8mm; flex-shrink: 0; }}
  .p-sess-pic svg {{ width: 5.8mm; height: 5.8mm; display: block; }}
  .p-sess-nm {{ font-family: {title_stack}; font-size: 10.6pt; font-weight: 700; color: {pal['ink']}; flex: 1 1 auto; }}
  .p-sess-tm {{ font-size: 8.8pt; font-weight: 600; color: {pal['muted']}; font-variant-numeric: tabular-nums; white-space: nowrap; }}
  .p-sched-it {{
    display: grid; grid-template-columns: 23mm 1fr; gap: 2.4mm;
    font-size: 8.9pt; line-height: 1.36; padding: 0.55mm 0; border-bottom: 0.16mm solid {pal['rule']};
  }}
  .p-sched-it.is-quiet {{ color: {pal['muted']}; font-size: 8.4pt; }}
  .p-sched-tm {{ font-variant-numeric: tabular-nums; font-weight: 600; color: {pal['muted']}; }}
  .p-talk-t {{ font-weight: 600; color: {pal['ink']}; }}
  .p-sched-it.is-quiet .p-talk-t {{ font-weight: 500; color: {pal['muted']}; }}
  .p-talk-w {{ color: {pal['muted']}; }}
  .spk-side-head {{
    margin: 0 0 2.5mm; font-size: 9.8pt; font-weight: 700; color: {pal['muted']};
    border-bottom: 0.4mm solid {pal['rule_strong']}; padding-bottom: 1.3mm;
  }}
  .spk-grid {{
    list-style: none; margin: 0; padding: 0;
    display: grid; grid-template-columns: 1fr; gap: 1.8mm;
  }}
  .spk-grid.is-2col {{ grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2mm 6mm; }}
  .p-them-bottom-grid {{
    margin-top: 3mm; padding-top: 3.5mm; border-top: 0.4mm solid {pal['rule_strong']};
    display: grid; grid-template-columns: 1.45fr 0.85fr; gap: 8mm; align-items: start;
  }}
  .p-venue-box p {{ margin: 0 0 1.6mm; font-size: 8.7pt; line-height: 1.45; color: {pal['ink']}; }}
  .spk-grid li {{ font-size: 9.6pt; padding-bottom: 1.3mm; border-bottom: 0.18mm solid {pal['rule']}; }}
  .p-spk-main {{ display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; }}
  .p-spk-en {{ font-size: 8.2pt; color: {pal['muted']}; margin-left: 1mm; }}
  .p-spk-right {{ font-size: 8.5pt; color: {pal['muted']}; text-align: right; }}
  .p-spk-slot {{ font-size: 7.8pt; color: {accent}; margin-left: 1.2mm; font-variant-numeric: tabular-nums; font-weight: 600; }}
  .p-spk-topic {{ font-size: 8.3pt; color: {pal['ink']}; margin-top: 0.4mm; }}
  .colophon {{
    padding: 4mm 24mm 10mm; border-top: 0.35mm solid {pal['rule_strong']};
    display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm; flex-shrink: 0;
  }}
  .org-col {{ font-size: 9pt; color: {pal['muted']}; line-height: 1.42; }}
  .org-col strong {{ display: block; color: {pal['ink']}; font-size: 10.2pt; }}
  .p-sponsors {{ display: flex; align-items: center; gap: 5mm; margin-top: 1.4mm; }}
  .p-sp-item {{ display: inline-flex; align-items: center; gap: 2mm; font-size: 8.8pt; color: {pal['ink']}; white-space: nowrap; }}
  .ed-kw {{ display: inline-block; white-space: nowrap; }}
  .p-sp-item img {{ height: 6.4mm; width: auto; }}
  .proof-line {{ font-size: 7.3pt; color: {pal['muted']}; margin-top: 1.2mm; font-variant-numeric: tabular-nums; }}
  .p-qr-card {{
    display: flex; align-items: center; gap: 3.2mm;
    background: #FFFFFF; border: 0.35mm solid {pal['rule_strong']}; padding: 2.2mm 3.4mm;
  }}
  .p-qr-svg svg {{ width: 25mm; height: 25mm; display: block; }}
  .p-qr-text strong {{ display: block; font-size: 8.5pt; color: #141619; }}
  .p-qr-url {{ display: block; font-size: 7.8pt; color: #4E525B; margin-top: 0.6mm; word-break: break-all; max-width: 40mm; }}
</style>
</head>
<body>
  <div class="sheet" data-layout="editorial" data-poster-variant="illustrated" data-illustration-grammar="{esc(plan['illustration_grammar'])}">
    <div class="illust-hero">
      <div class="illust-art">{plan['illustration_hero_svg']}</div>
      <div class="illust-title-safe">
        {f'<p class="p-host-kicker">{esc(tx(d.get("host"), p_lang))}</p>' if tx(d.get("host"), p_lang) else ""}
        <h1><span>{prevent_orphan_korean_chunks(main_t)}</span>{f'<span class="yr">{esc(yr_t)}</span>' if yr_t else ""}</h1>
        {f'<p class="sub-en">{esc(title_sub)}</p>' if title_sub else ""}
      </div>
    </div>
    <div class="illust-meta-strip">
      <strong>{esc(date_txt)}</strong>
      <span>{esc(venue_txt)}</span>
    </div>
    <div class="illust-program-zone">
      {"".join(p_sess_blocks)}
      {f'<div><h2 class="spk-side-head">{esc(f"초청 연사 · Invited Speakers ({len(speakers)})")}</h2><ul class="spk-grid">{"".join(spk_items)}</ul></div>' if ((not has_them_sess) and spk_items) else ""}
      {f'<div class="p-them-bottom-grid"><div><h2 class="spk-side-head">{esc(f"발표 연사 · Speakers ({len(speakers)})")}</h2><ul class="spk-grid is-2col">{"".join(spk_items[:8])}</ul></div><div class="p-venue-box"><h2 class="spk-side-head">{esc("장소 및 참가 안내 · Venue & Info" if p_lang == "ko" else "Venue & Registration")}</h2><p><strong>{esc(venue_txt)}</strong></p>{f"<p>{esc(addr_txt)}</p>" if addr_txt else ""}<p>{esc(tx((d.get("registration") or {}).get("fee") or (d.get("registration") or {}).get("note"), p_lang) or ("세부 안내 및 초록은 QR 홈페이지 참조" if p_lang == "ko" else "Scan QR for full abstracts and updates"))}</p></div></div>' if (has_them_sess and spk_items) else ""}
    </div>
    <div class="colophon">
      <div class="org-col">
        <strong>{esc(footer_org)}</strong>
        {sponsor_html}
        <div class="proof-line">{esc(cap_illust)}{" · " if cap_illust else ""}{esc(prov_note)}</div>
      </div>
      {qr_block}
    </div>
  </div>
</body>
</html>"""

    is_nocturne = comp == "threshold-nocturne" and bool(hero_src)
    is_night_dome = comp == "split-panorama" and plan["bottom_anchored_photo"] and bool(hero_src)

    if is_nocturne:
        return f"""<!DOCTYPE html>
<html lang="{esc(p_lang)}">
<head>
<meta charset="utf-8">
<title>{esc(title_ko)} — {esc(sz)} Poster</title>
<style>
  @page {{ size: {w_mm}mm {h_mm}mm; margin: 0; }}
  :root {{ --p-deep: #070A10; --p-accent: {accent}; }}
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: {w_mm}mm; height: {h_mm}mm;
    font-family: {FONT_STACK_SANS}; background: #070A10; color: #141619;
    overflow: hidden; word-break: keep-all;
  }}
  .sheet {{ width: {w_mm}mm; height: {h_mm}mm; display: flex; flex-direction: column; }}
  .dark-upper {{ background: #070A10; color: #F6F3EB; padding: 20mm 24mm 9mm; }}
  h1 {{
    margin: 0; font-family: {FONT_STACK_SERIF}; font-size: {h1_pt}; font-weight: 700;
    line-height: 1.07; letter-spacing: -0.028em;
    display: flex; align-items: baseline; justify-content: space-between; gap: 8mm;
  }}
  .yr {{ font-size: 0.56em; font-weight: 500; font-variant-numeric: tabular-nums; opacity: 0.88; }}
  .sub-en {{ margin: 3mm 0 0; font-size: 13.5pt; color: rgba(246,243,235,0.78); }}
  .sky-speakers {{ margin-top: 8mm; padding-top: 4mm; border-top: 0.35mm solid rgba(246,243,235,0.28); }}
  .sky-speakers h2 {{ margin: 0 0 3mm; font-size: 9.6pt; letter-spacing: 0.08em; text-transform: uppercase; color: rgba(246,243,235,0.72); }}
  .spk-grid {{
    list-style: none; margin: 0; padding: 0;
    display: grid; grid-template-columns: repeat({spk_cols}, minmax(0, 1fr)); gap: 2.2mm 8mm;
  }}
  .spk-grid li {{ font-size: 10.6pt; border-bottom: 0.2mm solid rgba(246,243,235,0.16); padding-bottom: 1.2mm; }}
  .p-spk-main {{ display: flex; justify-content: space-between; align-items: baseline; gap: 2mm; }}
  .p-spk-en {{ font-size: 8.4pt; color: rgba(246,243,235,0.68); margin-left: 1mm; }}
  .p-spk-right {{ font-size: 9pt; color: rgba(246,243,235,0.78); text-align: right; }}
  .p-spk-slot {{ font-size: 8pt; color: rgba(246,243,235,0.58); margin-left: 1.5mm; font-variant-numeric: tabular-nums; }}
  .p-spk-topic {{ font-size: 8.4pt; color: rgba(246,243,235,0.72); margin-top: 0.5mm; }}
  .gate-band {{ width: {w_mm}mm; height: 204mm; overflow: hidden; background: #070A10; flex-shrink: 0; }}
  .gate-band img {{ width: 100%; height: 100%; object-fit: cover; object-position: 50% 74%; display: block; }}
  .light-plinth {{
    flex: 1 1 auto; background: #F6F4EF; color: #141619;
    padding: 10mm 24mm 12mm;
    display: flex; flex-direction: column; justify-content: space-between;
  }}
  .meta-strip {{
    display: flex; justify-content: space-between; align-items: baseline; gap: 10mm;
    padding-bottom: 3.8mm; border-bottom: 0.55mm solid #141619;
    font-size: 12.2pt; font-variant-numeric: tabular-nums;
  }}
  .plinth-days {{
    display: grid; grid-template-columns: repeat({max(1, min(3, len(day_rows)))}, minmax(0, 1fr));
    gap: 8mm; margin-top: 5mm;
  }}
  .p-day-block {{ font-size: 9.5pt; }}
  .p-day-top {{
    display: flex; justify-content: space-between; align-items: baseline;
    font-variant-numeric: tabular-nums; border-bottom: 0.3mm solid #141619; padding-bottom: 1.4mm; margin-bottom: 2mm;
  }}
  .p-mini-list {{ display: grid; gap: 1.2mm; font-size: 8.7pt; color: #2C3038; line-height: 1.38; }}
  .p-mini-it {{ display: grid; grid-template-columns: 21mm 1fr; gap: 2mm; }}
  .p-mini-tm {{ font-variant-numeric: tabular-nums; font-weight: 600; color: #4E525B; }}
  .p-mini-more {{ font-size: 8.2pt; color: #6B707B; margin-top: 0.6mm; }}
  .comms-bar {{
    margin-top: 4mm; padding-top: 3mm; border-top: 0.25mm solid #D6D2C8;
    display: flex; flex-wrap: wrap; gap: 2mm 10mm; font-size: 8.8pt; color: #4A4E57;
  }}
  .comms-bar strong {{ color: #141619; margin-right: 1.5mm; }}
  .foot-row {{
    display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm;
    padding-top: 3.5mm; border-top: 0.35mm solid #D6D2C8;
  }}
  .org-col {{ font-size: 9.2pt; color: #4E525B; line-height: 1.44; }}
  .org-col strong {{ display: block; color: #141619; font-size: 10.4pt; }}
  .p-sponsors {{ display: flex; align-items: center; gap: 5mm; margin-top: 1.8mm; }}
  .p-sp-item {{ display: inline-flex; align-items: center; gap: 2mm; font-size: 8.8pt; color: #141619; }}
  .p-sp-item img {{ height: 6.5mm; width: auto; }}
  .proof-line {{ font-size: 7.3pt; color: #6B707B; margin-top: 1.2mm; font-variant-numeric: tabular-nums; }}
  .p-qr-card {{
    display: flex; align-items: center; gap: 3.5mm;
    background: #FFFFFF; border: 0.35mm solid #141619; padding: 2.5mm 3.6mm;
  }}
  .p-qr-svg svg {{ width: 27mm; height: 27mm; display: block; }}
  .p-qr-text strong {{ display: block; font-size: 8.8pt; color: #141619; }}
  .p-qr-url {{ display: block; font-size: 8pt; color: #4E525B; margin-top: 0.8mm; word-break: break-all; max-width: 40mm; }}
</style>
</head>
<body>
  <div class="sheet" data-layout="editorial" data-poster-variant="nocturne">
    <div class="dark-upper">
      <h1><span>{prevent_orphan_korean_chunks(main_t)}</span>{f'<span class="yr">{esc(yr_t)}</span>' if yr_t else ""}</h1>
      {f'<p class="sub-en">{esc(title_sub)}</p>' if title_sub else ""}
      {f'<div class="sky-speakers"><h2>{esc("초청 연사 · Invited Speakers")}</h2><ul class="spk-grid">{"".join(spk_items)}</ul></div>' if spk_items else ""}
    </div>
    <div class="gate-band"><img src="{esc(hero_src)}" alt="{esc(photo_credit or venue_txt)}"></div>
    <div class="light-plinth">
      <div>
        <div class="meta-strip">
          <strong>{esc(date_txt)}</strong>
          <span>{esc(venue_txt)}</span>
        </div>
        <div class="plinth-days">{"".join(day_rows)}</div>
        <div class="comms-bar">
          {f'<div><strong>{esc("주소" if p_lang == "ko" else "Address")}</strong> {esc(addr_txt)}</div>' if addr_txt else ""}
          {"".join(comm_lines)}
        </div>
      </div>
      <div class="foot-row">
        <div class="org-col">
          <strong>{esc(footer_org)}</strong>
          {sponsor_html}
          <div class="proof-line">{esc(photo_credit)}{" · " if photo_credit else ""}{esc(ppi_note)}</div>
        </div>
        {qr_block}
      </div>
    </div>
  </div>
</body>
</html>"""

    photo_h_mm = 192 if len(speakers) <= 12 else 156
    obj_pos_poster = "50% 100%" if is_night_dome else ("50% 48%" if has_dedicated_poster_img else plan["focal_css"])
    photo_section_html = ""
    if hero_src and inset_300ppi:
        photo_section_html = (
            f'<div class="photo-inset-row">'
            f'<div class="photo-inset-box"><img src="{esc(hero_src)}" alt="{esc(photo_credit)}" style="object-position:{esc(obj_pos_poster)};"></div>'
            f'<div class="photo-inset-cap"><strong>{esc(photo_credit)}</strong><br><span>{esc(ppi_note)}</span></div>'
            f"</div>"
        )
    elif hero_src:
        photo_section_html = (
            f'<div class="horizon-photo" style="height:{photo_h_mm}mm;">'
            f'<img src="{esc(hero_src)}" alt="{esc(photo_credit)}" style="object-position:{esc(obj_pos_poster)};">'
            f"</div>"
        )
    else:
        # 공개 배포용(사진 미포함) A2 포스터: 현수막·6초 모션 포스터와 동일한 원근 창 간격 벡터 모티프 띠로 시각 정체성을 일체화
        vec_panes = []
        for p_spec in build_window_perspective_vector_spec("right", 5):
            tx_n = p_spec["x_norm"] + p_spec["w_norm"] * 0.5
            px_v = 24.0 + (w_mm - 48.0) * p_spec["x_norm"]
            pw_v = max(10.0, (w_mm - 48.0) * p_spec["w_norm"])
            py0_v = 36.0 - 20.0 * tx_n
            py1_v = 114.0 + 16.0 * tx_n
            p_fill = accent if p_spec["is_lit"] else "#242A35"
            p_op = "0.94" if p_spec["is_lit"] else "0.18"
            mid_y = py0_v + (py1_v - py0_v) * 0.62
            vec_panes.append(
                f'<rect x="{px_v:.2f}" y="{py0_v:.2f}" width="{pw_v:.2f}" height="{py1_v - py0_v:.2f}" fill="{p_fill}" fill-opacity="{p_op}"/>'
                f'<line x1="{px_v:.2f}" y1="{mid_y:.2f}" x2="{px_v + pw_v:.2f}" y2="{mid_y:.2f}" stroke="{pal["bg"]}" stroke-width="1.2"/>'
            )
        photo_section_html = (
            f'<div class="horizon-photo" style="height:146mm;display:flex;align-items:center;justify-content:center;">'
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w_mm} 146" style="width:100%;height:100%;display:block;">'
            f'<rect width="{w_mm}" height="146" fill="{pal["band_bg"]}"/>'
            f'<line x1="24" y1="33" x2="{w_mm - 24}" y2="13" stroke="{pal["rule"]}" stroke-width="0.6"/>'
            f'<line x1="24" y1="117" x2="{w_mm - 24}" y2="133" stroke="{pal["rule"]}" stroke-width="0.6"/>'
            f'{"".join(vec_panes)}'
            f"</svg></div>"
        )

    return f"""<!DOCTYPE html>
<html lang="{esc(p_lang)}">
<head>
<meta charset="utf-8">
<title>{esc(title_ko)} — {esc(sz)} Poster</title>
<style>
  @page {{ size: {w_mm}mm {h_mm}mm; margin: 0; }}
  :root {{ --p-deep: {pal['bg']}; --p-accent: {accent}; }}
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: {w_mm}mm; height: {h_mm}mm;
    background: {pal['bg']}; color: {pal['ink']};
    font-family: {FONT_STACK_SANS}; overflow: hidden; word-break: keep-all;
  }}
  .sheet {{
    width: {w_mm}mm; height: {h_mm}mm;
    display: flex; flex-direction: column; justify-content: space-between;
  }}
  .top-plane {{ padding: 22mm 24mm 0; }}
  h1 {{
    margin: 0; font-family: {title_stack}; font-size: {h1_pt}; font-weight: 700;
    line-height: 1.06; letter-spacing: -0.03em;
    display: flex; align-items: baseline; justify-content: space-between; gap: 8mm;
  }}
  .yr {{ font-size: 0.54em; font-weight: 500; font-variant-numeric: tabular-nums; opacity: 0.86; }}
  .sub-en {{ margin: 3mm 0 0; font-size: 13.8pt; color: {pal['muted']}; }}
  .meta-bar {{
    margin-top: 6.5mm; padding: 4mm 0;
    border-top: 0.6mm solid {pal['rule_strong']}; border-bottom: 0.35mm solid {pal['rule_strong']};
    display: flex; justify-content: space-between; align-items: baseline; gap: 8mm;
    font-size: 12.2pt; font-variant-numeric: tabular-nums;
  }}
  .standing-columns {{
    flex: 1 1 auto;
    padding: 8mm 24mm 7mm;
    display: grid;
    grid-template-columns: { "0.96fr 1.28fr" if spk_items else "1fr" };
    gap: 14mm;
    align-content: space-between;
  }}
  .col-box {{ display: flex; flex-direction: column; justify-content: space-between; }}
  .col-head {{
    margin: 0 0 3.5mm; font-size: 10pt; font-weight: 700;
    letter-spacing: 0.06em; text-transform: uppercase; color: {pal['muted']};
    border-bottom: 0.4mm solid {pal['rule_strong']}; padding-bottom: 1.6mm;
  }}
  .p-day-block + .p-day-block {{ margin-top: 4.2mm; }}
  .p-day-top {{
    display: flex; justify-content: space-between; gap: 4mm; align-items: baseline;
    font-size: 10.6pt; font-variant-numeric: tabular-nums;
    border-bottom: 0.25mm solid {pal['rule']}; padding-bottom: 1.1mm; margin-bottom: 1.6mm;
  }}
  .p-mini-list {{ display: grid; gap: 1.1mm; font-size: 9.1pt; color: {pal['ink']}; line-height: 1.38; }}
  .p-mini-it {{ display: grid; grid-template-columns: 22mm 1fr; gap: 2mm; }}
  .p-mini-tm {{ font-variant-numeric: tabular-nums; font-weight: 600; color: {pal['muted']}; }}
  .p-mini-more {{ font-size: 8.4pt; color: {pal['subtle']}; margin-top: 0.5mm; }}
  .comms {{
    margin-top: 5mm; padding-top: 3.2mm; border-top: 0.25mm solid {pal['rule']};
    font-size: 9.1pt; line-height: 1.52; color: {pal['muted']};
  }}
  .comms strong {{ color: {pal['ink']}; margin-right: 2mm; }}
  .spk-grid {{
    list-style: none; margin: 0; padding: 0;
    display: grid; grid-template-columns: repeat({spk_cols}, minmax(0, 1fr));
    gap: 3mm 9mm;
  }}
  .spk-grid li {{
    font-size: 11.6pt; padding: 2mm 0; border-bottom: 0.24mm solid {pal['rule']};
  }}
  .p-spk-main {{ display: flex; justify-content: space-between; align-items: baseline; gap: 2.5mm; }}
  .p-spk-en {{ font-size: 9pt; color: {pal['muted']}; margin-left: 1.2mm; }}
  .p-spk-right {{ font-size: 9.6pt; color: {pal['muted']}; text-align: right; }}
  .p-spk-slot {{ display: inline-block; font-size: 8.2pt; color: {accent}; margin-left: 1.6mm; font-variant-numeric: tabular-nums; font-weight: 600; }}
  .p-spk-topic {{ font-size: 9.2pt; color: {pal['ink']}; margin-top: 0.8mm; font-weight: 500; }}
  .horizon-photo {{
    width: {w_mm}mm; overflow: hidden; flex-shrink: 0;
    border-top: 0.5mm solid {pal['rule_strong']}; border-bottom: 0.35mm solid {pal['rule_strong']};
    background: {pal['band_bg']};
  }}
  .horizon-photo img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .photo-inset-row {{
    padding: 2mm 24mm 6mm; display: flex; align-items: flex-end; gap: 9mm;
    border-top: 0.35mm solid {pal['rule']}; padding-top: 6mm;
  }}
  .photo-inset-box {{ width: 200mm; height: 128mm; overflow: hidden; border: 0.4mm solid {pal['rule_strong']}; flex-shrink: 0; }}
  .photo-inset-box img {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .photo-inset-cap {{ font-size: 9pt; color: {pal['muted']}; line-height: 1.55; max-width: 155mm; }}
  .colophon {{
    padding: 5.5mm 24mm 11mm;
    display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm;
    background: {pal['bg']};
  }}
  .org-col {{ font-size: 9.4pt; color: {pal['muted']}; line-height: 1.45; }}
  .org-col strong {{ display: block; color: {pal['ink']}; font-size: 10.6pt; }}
  .p-sponsors {{ display: flex; align-items: center; gap: 5mm; margin-top: 1.8mm; }}
  .p-sp-item {{ display: inline-flex; align-items: center; gap: 2.2mm; font-size: 9pt; color: {pal['ink']}; white-space: nowrap; }}
  .ed-kw {{ display: inline-block; white-space: nowrap; }}
  .p-sp-item img {{ height: 6.8mm; width: auto; }}
  .proof-line {{ font-size: 7.5pt; color: {pal['subtle']}; margin-top: 1.4mm; font-variant-numeric: tabular-nums; }}
  .p-qr-card {{
    display: flex; align-items: center; gap: 3.5mm;
    background: #FFFFFF; border: 0.35mm solid {pal['rule_strong']}; padding: 2.5mm 3.6mm;
  }}
  .p-qr-svg svg {{ width: 27mm; height: 27mm; display: block; }}
  .p-qr-text strong {{ display: block; font-size: 8.8pt; color: #141619; }}
  .p-qr-url {{ display: block; font-size: 8pt; color: #4E525B; margin-top: 0.8mm; word-break: break-all; max-width: 40mm; }}
</style>
</head>
<body>
  <div class="sheet" data-layout="editorial" data-poster-variant="horizon">
    <div class="top-plane">
      <h1><span>{prevent_orphan_korean_chunks(main_t)}</span>{f'<span class="yr">{esc(yr_t)}</span>' if yr_t else ""}</h1>
      {f'<p class="sub-en">{esc(title_sub)}</p>' if title_sub else ""}
      <div class="meta-bar">
        <strong>{esc(date_txt)}</strong>
        <span>{esc(venue_txt)}</span>
      </div>
    </div>

    <div class="standing-columns">
      <div class="col-box">
        <div>
          <h2 class="col-head">{esc("일정 구성 · Schedule" if p_lang == "ko" else "Schedule")}</h2>
          {"".join(day_rows)}
        </div>
        <div class="comms">
          {f'<div><strong>{esc("장소" if p_lang == "ko" else "Venue")}</strong> {esc(addr_txt or venue_txt)}</div>' if (addr_txt or venue_txt) else ""}
          {"".join(comm_lines)}
        </div>
      </div>
      {f'<div class="col-box"><div><h2 class="col-head">{esc(f"초청 연사 · Invited Speakers ({len(speakers)})")}</h2><ul class="spk-grid">{"".join(spk_items)}</ul></div></div>' if spk_items else ""}
    </div>

    {photo_section_html}

    <div class="colophon">
      <div class="org-col">
        <strong>{esc(footer_org)}</strong>
        {sponsor_html}
        <div class="proof-line">{esc(photo_credit)}{" · " if photo_credit else ""}{esc(ppi_note if hero_src else "활자 중심 인쇄 교정본(벡터 텍스트)")}</div>
      </div>
      {qr_block}
    </div>
  </div>
</body>
</html>"""


def build_editorial_og_html(data, lang="ko"):
    """7절: 1200×630 공유 이미지(og-image.png)용 HTML.
    휴대폰 메신저 작은 썸네일에서도 행사명·기간·장소 세 가지가 단번에 읽히도록 큰 활자와 여백으로 조판한다."""
    d = data or {}
    plan = resolve_editorial_plan(d)
    pal = plan["palette"]
    is_dark = plan["composition"] == "threshold-nocturne" and bool(plan["hero_image"])
    bg = "#080C13" if is_dark else pal["bg"]
    fg = "#F6F3EB" if is_dark else pal["ink"]
    muted = "rgba(246,243,235,0.78)" if is_dark else pal["muted"]
    rule = "rgba(246,243,235,0.26)" if is_dark else pal["rule_strong"]

    title_ko = tx(d.get("title"), lang)
    title_en = tx(d.get("title"), "en") if lang == "ko" else tx(d.get("title"), "ko")
    main_t, yr_t = split_title_and_year(title_ko)
    short_d = _short_date_code(d) or tx(_date_summary_obj(d), lang)
    venue_txt = tx(_venue_inline_obj(d), lang)
    hero_src = str((d.get("hero") or {}).get("image") or "").strip()
    title_stack = FONT_STACK_SERIF if plan["title_font"] == "serif" else FONT_STACK_SANS
    fs = "52px" if plan["is_long_title"] else "74px"

    photo_strip = ""
    if plan["composition"] == "illustrated-plate" and plan.get("illustration_hero_svg"):
        photo_strip = f'<div class="og-photo og-illust">{plan["illustration_hero_svg"]}</div>'
    elif hero_src:
        photo_strip = (
            f'<div class="og-photo"><img src="{esc(hero_src)}" alt="" '
            f'style="object-position:{esc(plan["focal_css"])};"></div>'
        )

    return f"""<!DOCTYPE html>
<html lang="{esc(lang)}">
<head>
<meta charset="utf-8">
<style>
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0; width: 1200px; height: 630px;
    background: {bg}; color: {fg}; font-family: {FONT_STACK_SANS};
    overflow: hidden; word-break: keep-all;
  }}
  .og-card {{
    width: 1200px; height: 630px;
    display: flex; flex-direction: column; justify-content: space-between;
  }}
  .og-top {{ padding: 54px 64px 28px; }}
  h1 {{
    margin: 0; font-family: {title_stack}; font-size: {fs}; font-weight: 700;
    line-height: 1.08; letter-spacing: -0.03em;
    display: flex; align-items: baseline; justify-content: space-between; gap: 24px;
  }}
  .yr {{ font-size: 0.58em; font-weight: 500; font-variant-numeric: tabular-nums; opacity: 0.86; }}
  .en {{ margin: 12px 0 0; font-size: 24px; color: {muted}; }}
  .meta {{
    margin-top: 26px; padding-top: 18px; border-top: 2px solid {rule};
    display: flex; justify-content: space-between; align-items: baseline; gap: 24px;
    font-size: 27px; font-weight: 600; font-variant-numeric: tabular-nums;
  }}
  .og-photo {{ width: 1200px; height: 236px; overflow: hidden; margin-top: auto; border-top: 1px solid {rule}; }}
  .og-photo img, .og-illust > svg {{ width: 100%; height: 100%; object-fit: cover; display: block; }}
  .og-typobar {{ padding: 0 64px 52px; font-size: 22px; color: {muted}; }}
</style>
</head>
<body>
  <div class="og-card">
    <div class="og-top">
      <h1><span>{prevent_orphan_korean_chunks(main_t)}</span>{f'<span class="yr">{esc(yr_t)}</span>' if yr_t else ""}</h1>
      {f'<p class="en">{esc(title_en)}</p>' if title_en and title_en != title_ko else ""}
      <div class="meta">
        <span>{esc(short_d)}</span>
        <span>{esc(venue_txt)}</span>
      </div>
    </div>
    {photo_strip if photo_strip else f'<div class="og-typobar">{esc(tx(_date_summary_obj(d), lang))}</div>'}
  </div>
</body>
</html>"""
