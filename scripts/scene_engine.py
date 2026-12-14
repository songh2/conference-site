#!/usr/bin/env python3
"""행사별 독자적 대표 장면(도판·풍경·활자)과 본문 편집·인쇄 포스터를 연결하는 설계 엔진 (재작업 지시서 2.0 — 3·5·6·7절).

핵심 원칙:
- 이전의 고정 A/B/C 3분할 카드, '사진이 있으면 C 추천', 거대 파란 날짜 + 우측 사진 상자, 날짜 3중 반복, 비대한 공지 상자를 폐기한다.
- 원고(주제·장소·계절·참가자 최우선 행동·제목 길이·연사/회차 구조·보유 이미지)를 읽어:
  1) 내부 제작 기록(`_design_record`: 주제를 그릴 이유 1문장, 장소를 보여 줄 이유 1문장, 원화 해시, 웹/모바일/포스터 크롭·초점, 출처)을 도출하고,
  2) 배경·전경(도판/원화)·활자·기준선 메타·로고/QR 독립 레이어로 첫 화면과 A2 포스터를 각각 매체 특성에 맞게 조판하며,
  3) 본문(한 줄 공지, 다일 시간표 / 다인 심포지엄 2열 명단 / 소수 균등 강연 축 정렬 / 대형 학술대회 역할 메뉴, 오시는 길)을 정보 성격에 맞게 편집한다.
"""
import hashlib
import html
import json
import math
import re
from pathlib import Path

import preflight as PF

ROOT = Path(__file__).resolve().parent.parent
SCENE_STYLE_ID = "scene"

SCENE_MODES = (
    "auto",
    "ford-copperplate",
    "winter-campus-woodblock",
    "autumn-symposium-wash",
    "colloquium-blueprint",
    "coastal-congress-horizon",
    "architectural-typographic",
    "custom-artwork-scene",
)

POSTER_SERIES_ROLES = ("overview", "program", "public-lecture")


def _tx(obj, lang="ko"):
    if isinstance(obj, dict):
        other = "en" if lang == "ko" else "ko"
        v = obj.get(lang)
        if v is not None and str(v).strip():
            return str(v).strip()
        v2 = obj.get(other)
        return str(v2).strip() if v2 is not None else ""
    if isinstance(obj, str):
        return obj.strip()
    return ""


def _bilingual_attr(obj):
    ko = _tx(obj, "ko")
    en = _tx(obj, "en") or ko
    if not ko and en:
        ko = en
    return f'data-ko="{html.escape(ko)}" data-en="{html.escape(en)}"'


def _span_bi(obj, lang="ko", cls="", tag="span"):
    txt = _tx(obj, lang)
    c_attr = f' class="{html.escape(cls)}"' if cls else ""
    return f"<{tag}{c_attr} {_bilingual_attr(obj)}>{html.escape(txt)}</{tag}>"


def split_title_and_year(title_text):
    """'정기 정수론 학회 2027' -> ('정기 정수론 학회', '2027'). 연도를 중복하지 않고 같은 기준선 작은 활자로 분리한다."""
    t = str(title_text or "").strip()
    m = re.match(r"^(.*?)\s+(20\d{2})$", t)
    if m and len(m.group(1).strip()) >= 3:
        return m.group(1).strip(), m.group(2)
    m2 = re.match(r"^(20\d{2})\s+(.*)$", t)
    if m2 and len(m2.group(2).strip()) >= 3:
        return m2.group(2).strip(), m2.group(1)
    return t, ""


def wrap_korean_phrases_html(text):
    """어절 단위로 묶어 '학 / 회' 같은 단어 내부 한 글자 고립 줄바꿈을 방지한다."""
    words = str(text or "").split()
    if not words:
        return ""
    if len(words) <= 3:
        # 예: '정기' + '정수론 학회' 로 묶어 명사구가 한 덩어리로 유지되게 함
        if len(words) == 3 and len(words[1]) + len(words[2]) <= 8:
            chunks = [words[0], f"{words[1]} {words[2]}"]
        else:
            chunks = words
    else:
        chunks = words
    return " ".join(f'<span class="kw">{html.escape(c)}</span>' for c in chunks)


def _detect_season(start_iso):
    s = str(start_iso or "").strip()
    if len(s) >= 7 and s[5:7].isdigit():
        m = int(s[5:7])
        if m in (12, 1, 2):
            return "winter"
        if m in (3, 4, 5):
            return "spring"
        if m in (6, 7, 8):
            return "summer"
        if m in (9, 10, 11):
            return "autumn"
    return "neutral"


def derive_design_brief(data):
    """원고에서 주제·장소·시기·성격·참가자 최우선 행동을 추출해 디자인 의사결정 기록을 만든다 (5.1절)."""
    d = data or {}
    sd = d.get("scene_design") if isinstance(d.get("scene_design"), dict) else {}
    explicit_scene = str(sd.get("scene_mode") or "").strip()

    title_ko = _tx(d.get("title"), "ko")
    title_en = _tx(d.get("title"), "en")
    sub_ko = _tx(d.get("subtitle"), "ko")
    sub_en = _tx(d.get("subtitle"), "en")
    about_ko = _tx(d.get("about"), "ko")
    venue_ko = _tx((d.get("venue") or {}).get("name"), "ko")
    venue_en = _tx((d.get("venue") or {}).get("name"), "en")
    room_ko = _tx((d.get("venue") or {}).get("room"), "ko")
    blob = f"{title_ko} {title_en} {sub_ko} {sub_en} {about_ko} {venue_ko} {venue_en}".lower()

    dates = d.get("dates") or {}
    start_iso = str(dates.get("start") or "").strip()
    end_iso = str(dates.get("end") or "").strip()
    season = _detect_season(start_iso)

    speakers = d.get("speakers") or []
    program = d.get("program") or []
    total_talks = sum(
        1 for day in program for it in (day.get("items") or [])
        if (it.get("kind") or "talk") == "talk"
    )
    consented_photos = sum(
        1 for sp in speakers
        if isinstance(sp, dict) and sp.get("photo") and sp.get("portrait_consent") is True
    )
    hero_img = str(((d.get("hero") or {}).get("image")) or "").strip()

    reg = d.get("registration") or {}
    has_reg_target = bool(str(reg.get("form_url") or "").strip() or str(reg.get("endpoint") or "").strip())
    reg_status = str(reg.get("status") or "auto").strip()
    primary_action = "register" if (has_reg_target and reg_status not in ("closed", "not_required", "ended")) else "program"

    # 주제별·장소별 장면 선택 (고정 3안이 아니라 원고 특성에 따라 분기)
    is_number_theory = any(k in blob for k in ("정수론", "number theory", "산술기하", "arithmetic", "modular", "디오판토스"))
    is_coastal = any(k in blob for k in ("강릉", "부산", "제주", "해운대", "여수", "포항", "인천", "gangneung", "busan", "jeju", "coast", "ocean", "bexco"))
    is_large_congress = (
        (len(program) >= 4 and total_talks >= 8)
        or any(k in blob for k in ("정기학술대회", "정기총회", "국제학술대회", "congress", "annual meeting", "convention"))
        or bool(d.get("submission_url") or (reg.get("categories")))
    )
    is_colloquium_series = (
        not is_large_congress
        and not is_coastal
        and (
            (2 <= len(speakers) <= 6 and any(k in blob for k in ("콜로퀴움", "콜로키움", "강연 시리즈", "연속 강연", "colloquium", "lecture series")))
            or (2 <= len(speakers) <= 5 and 0 < consented_photos < len(speakers))
        )
    )
    is_autumn_symposium = (
        season == "autumn"
        and len(speakers) >= 8
        and consented_photos == 0
    )
    venue_tbd = (not venue_ko and not venue_en) or any(k in f"{venue_ko} {venue_en}".lower() for k in ("미정", "추후", "tbd", "to be announced"))

    if explicit_scene in SCENE_MODES and explicit_scene != "auto":
        scene_mode = explicit_scene
    elif hero_img and sd.get("prefer_hero_artwork"):
        scene_mode = "custom-artwork-scene"
    elif is_number_theory:
        scene_mode = "ford-copperplate"
    elif is_colloquium_series:
        scene_mode = "colloquium-blueprint"
    elif is_coastal or is_large_congress:
        scene_mode = "coastal-congress-horizon"
    elif is_autumn_symposium:
        scene_mode = "autumn-symposium-wash"
    elif venue_tbd or (not hero_img and len( title_en ) >= 75 and not venue_ko):
        scene_mode = "architectural-typographic"
    elif season == "winter" and (venue_ko or venue_en):
        scene_mode = "winter-campus-woodblock"
    elif hero_img:
        scene_mode = "custom-artwork-scene"
    else:
        scene_mode = "architectural-typographic"

    # 본문 정보 구조(schedule_editorial) 결정
    if scene_mode == "colloquium-blueprint":
        body_mode = "colloquium-series"
    elif scene_mode == "autumn-symposium-wash" and total_talks <= 2:
        body_mode = "symposium-roster"
    elif is_large_congress or scene_mode == "coastal-congress-horizon":
        body_mode = "congress-roles"
    elif len(program) >= 2:
        body_mode = "multiday-chronological"
    else:
        body_mode = "clean-ledger"

    # 두 가지 서로 다른 1문장 이유 (5.1절: 대표 이미지를 바꿔 끼워도 똑같은 일반론 금지)
    if is_number_theory:
        why_subject = "기약분수 p/q의 분모 제곱에 반비례해 작아지며 서로 접하는 포드 원 동판화로 유리수 조밀성과 정수론 학회의 정체성을 직접 드러냅니다."
    elif scene_mode == "colloquium-blueprint":
        why_subject = "모눈 제도판 위 회차별 기준선과 기하 원호로 강연 시리즈의 동등한 회차 구조와 수학적 질서를 보여 줍니다."
    elif is_large_congress:
        why_subject = "대회명·공동 총회 위계와 역할별 안내·등록·초록 제출 동선을 분리해 다수의 분과 참가자가 즉시 자기 절차를 찾게 합니다."
    else:
        why_subject = "과장된 장식 도형 대신 행사 제목의 행갈이와 시간표·명단의 비례만으로 학술 모임의 성격을 단정하게 전달합니다."

    if venue_tbd:
        why_place = "개최 장소가 아직 확정되지 않았으므로 가상의 건물이나 풍경을 꾸며내지 않고 활자 비례로만 첫 화면을 완결합니다."
    elif is_coastal:
        why_place = f"개최지({venue_ko or venue_en})의 해안 수평선과 저녁 하늘 여백을 전면에 펼쳐 원거리에서도 개최 도시와 대회 인상이 한눈에 읽히게 합니다."
    elif "서울대" in venue_ko or "seoul national university" in venue_en.lower():
        why_place = f"{'겨울 관악산 능선' if season == 'winter' else '가을 관악산과 캠퍼스 수채 풍경'}의 여백으로 서울대학교 개최 분위기를 환기하되 특정 호실 사진처럼 오인되지 않게 절제합니다."
    else:
        why_place = f"개최지({venue_ko or venue_en})의 계절감과 공간 여백을 제목 배경과 한 장면으로 묶어 장소 인상을 남깁니다."

    palette_map = {
        "ford-copperplate": {"paper": "#F4EFE4", "surface": "#FAF7F0", "ink": "#13262C", "muted": "#4B5C62", "accent": "#B6492D", "secondary": "#163840", "brass": "#C49A52"},
        "winter-campus-woodblock": {"paper": "#F5F2EA", "surface": "#FAF8F3", "ink": "#1B2A32", "muted": "#4E6068", "accent": "#2B5668", "secondary": "#3D5560", "brass": "#9B7B56"},
        "autumn-symposium-wash": {"paper": "#F7F3EA", "surface": "#FCF9F2", "ink": "#201D1A", "muted": "#5C534A", "accent": "#9E3E22", "secondary": "#C5893A", "brass": "#B77B38"},
        "colloquium-blueprint": {"paper": "#DCECEF", "surface": "#E7F3F5", "ink": "#132328", "muted": "#455B61", "accent": "#1B5668", "secondary": "#263B42", "brass": "#6A8D96"},
        "coastal-congress-horizon": {"paper": "#F3F5F8", "surface": "#FFFFFF", "ink": "#132033", "muted": "#4C5B70", "accent": "#1B4B8A", "secondary": "#0E1C36", "brass": "#6CA6D9"},
        "architectural-typographic": {"paper": "#F6F5F1", "surface": "#FFFFFF", "ink": "#191918", "muted": "#555450", "accent": "#222220", "secondary": "#3B3A37", "brass": "#88857E"},
        "custom-artwork-scene": {"paper": "#F5F3EE", "surface": "#FFFFFF", "ink": "#182026", "muted": "#4E5861", "accent": "#1E4D6B", "secondary": "#243746", "brass": "#B58E58"},
    }
    pal = dict(palette_map.get(scene_mode, palette_map["architectural-typographic"]))
    if sd.get("accent") and re.match(r"^#[0-9A-Fa-f]{6}$", str(sd.get("accent"))):
        pal["accent"] = str(sd["accent"])

    art_seed_blob = json.dumps({"scene": scene_mode, "hero": hero_img, "pal": pal["accent"]}, sort_keys=True)
    art_hash = hashlib.sha256(art_seed_blob.encode("utf-8")).hexdigest()[:16]

    return {
        "scene_mode": scene_mode,
        "body_mode": body_mode,
        "season": season,
        "primary_action": primary_action,
        "has_reg_target": has_reg_target,
        "venue_tbd": venue_tbd,
        "title_length_ko": len(title_ko),
        "title_length_en": len(title_en),
        "speaker_count": len(speakers),
        "consented_portrait_count": consented_photos,
        "day_count": len(program),
        "talk_count": total_talks,
        "why_subject_scene": why_subject,
        "why_place_scene": why_place,
        "palette": pal,
        "artwork_hash": art_hash,
        "crops": {
            "web_desktop": sd.get("crop_desktop") or {"x_center": 0.50, "scale": 1240},
            "web_mobile": sd.get("crop_mobile") or {"x_center": 0.465, "scale": 940},
            "poster_a2": sd.get("crop_poster") or {"x_center": 0.485, "scale": 2440},
            "focal_point": sd.get("focal_point") or [0.5, 0.42],
        },
    }


# ---------------------------------------------------------------------------
# Precision Mathematical & Seasonal Vector Scene Generators
# ---------------------------------------------------------------------------
def generate_ford_Circles(q_max=48, x_min=-0.08, x_max=1.08):
    """기약분수 p/q 에 대해 중심 (p/q, 1/(2q^2)), 반지름 1/(2q^2) 인 등방 포드 원을 생성한다."""
    items = []
    for q in range(1, q_max + 1):
        r = 1.0 / (2.0 * q * q)
        for p in range(-1, q + 2):
            if math.gcd(abs(p), q) == 1:
                x = p / float(q)
                if x + r >= x_min and x - r <= x_max:
                    items.append((p, q, x, r))
    items.sort(key=lambda t: (-t[3], t[2]))
    return items


def render_ford_copperplate_svg(target="desktop", dark_ground=False):
    """동판화·별색 인쇄 감각의 등방 포드 원 도판 (v2 교정본: 중앙 1/2 원 상단 2R 여유 확보로 잘림 0건)."""
    if target == "desktop":
        w, h, base_y, scale, x_center, q_max = 1440, 368, 336.0, 1220.0, 0.50, 48
        # 검증: 2 * r(1/2) * scale = 0.25 * 1220 = 305px < 336px -> 상단 31px 온전한 여백!
    elif target == "mobile":
        w, h, base_y, scale, x_center, q_max = 760, 296, 270.0, 920.0, 0.465, 38
        # 검증: 0.25 * 920 = 230px < 270px -> 상단 40px 온전한 여백!
    else:  # A2 세로 포스터 도판
        w, h, base_y, scale, x_center, q_max = 1600, 700, 654.0, 2380.0, 0.485, 52
        # 검증: 0.25 * 2380 = 595px < 654px -> 상단 59px 온전한 여백!

    bg = "#10242A" if dark_ground else "#F4EFE4"
    stroke_main = "#E8DEC8" if dark_ground else "#132C33"
    vermilion = "#C85232" if dark_ground else "#B6492D"
    teal_spot = "#1D4650" if dark_ground else "#173A42"
    brass = "#D1A75E" if dark_ground else "#C49A52"
    inner_ring = "#F4EFE4" if not dark_ground else "#E8DEC8"

    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="유리수 접점 기하 도판">',
        f'<rect width="{w}" height="{h}" fill="{bg}"/>',
    ]
    # 기준선 근처에서 밀도가 급격히 변하는 동판화 수평 보조선
    for k in range(1, 10):
        yy = base_y - (k * k * (3.1 if target != "poster" else 5.8))
        if yy > 14:
            op = 0.12 if dark_ground else 0.09
            out.append(f'<line x1="0" y1="{yy:.1f}" x2="{w}" y2="{yy:.1f}" stroke="{stroke_main}" stroke-opacity="{op}" stroke-width="0.7"/>')

    # 인접 패리 쌍(1/2와 1/3, 1/2와 2/3, 1/3과 1/4, 2/3와 3/4)의 접점을 지나는 미세 작도 호
    for x_a, x_b in ((0.0, 0.5), (0.5, 1.0), (1 / 3, 0.5), (0.5, 2 / 3), (0.25, 1 / 3), (2 / 3, 0.75)):
        xa_px = (w * 0.5) + (x_a - x_center) * scale
        xb_px = (w * 0.5) + (x_b - x_center) * scale
        rr = abs(xb_px - xa_px) * 0.5
        if rr > 8:
            out.append(
                f'<path d="M {xa_px:.2f} {base_y:.2f} A {rr:.2f} {rr:.2f} 0 0 1 {xb_px:.2f} {base_y:.2f}" '
                f'fill="none" stroke="{brass}" stroke-opacity="0.34" stroke-width="0.85" stroke-dasharray="3 3"/>'
            )

    for p, q, x, r in generate_ford_Circles(q_max=q_max):
        cx = (w * 0.5) + (x - x_center) * scale
        rad = r * scale
        cy = base_y - rad
        if cx + rad < -140 or cx - rad > w + 140 or rad < 0.48:
            continue

        if q == 2:
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{rad:.2f}" fill="{vermilion}" fill-opacity="0.93" stroke="{stroke_main}" stroke-width="1.65"/>')
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{max(1.0, rad - 7.0):.2f}" fill="none" stroke="{inner_ring}" stroke-opacity="0.52" stroke-width="0.85"/>')
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{max(1.0, rad - 15.0):.2f}" fill="none" stroke="{inner_ring}" stroke-opacity="0.24" stroke-width="0.6"/>')
        elif q == 3:
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{rad:.2f}" fill="{teal_spot}" fill-opacity="0.94" stroke="{stroke_main}" stroke-width="1.4"/>')
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{max(1.0, rad - 5.0):.2f}" fill="none" stroke="{brass}" stroke-opacity="0.62" stroke-width="0.8"/>')
        elif q == 1:
            # 양끝 단위원(0/1, 1/1)은 화면 좌우 바깥에서 안쪽으로 부드럽게 감싸는 동판 윤곽호로 작동
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{rad:.2f}" fill="{brass}" fill-opacity="0.06" stroke="{stroke_main}" stroke-width="1.35"/>')
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{rad - 8.0:.2f}" fill="none" stroke="{stroke_main}" stroke-opacity="0.28" stroke-width="0.7"/>')
        elif q in (4, 5):
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{rad:.2f}" fill="{brass}" fill-opacity="0.26" stroke="{stroke_main}" stroke-width="1.15"/>')
        elif q <= 10:
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{rad:.2f}" fill="{brass}" fill-opacity="0.13" stroke="{stroke_main}" stroke-width="0.88"/>')
        else:
            out.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{rad:.2f}" fill="none" stroke="{stroke_main}" stroke-opacity="0.72" stroke-width="0.58"/>')

        if q <= 6 and 30 < cx < w - 30:
            out.append(f'<line x1="{cx:.2f}" y1="{base_y:.2f}" x2="{cx:.2f}" y2="{base_y + 6.5:.2f}" stroke="{stroke_main}" stroke-opacity="0.55" stroke-width="0.85"/>')

    # 수평 기준선 (웹에서는 바로 아래 일정·장소 영역의 상단 경계선과 하나로 이어진다)
    out.append(f'<line x1="0" y1="{base_y:.2f}" x2="{w}" y2="{base_y:.2f}" stroke="{stroke_main}" stroke-width="2.1"/>')
    out.append("</svg>")
    return "\n".join(out)


def render_seasonal_ridge_svg(season="winter", target="desktop"):
    """05(HU-SNU) 및 5.3절 판화 예시처럼 종이 여백으로 자연스럽게 스며드는 산 능선과 나뭇가지 수채·판화 도판.
    v1의 딱딱한 사각 상자를 제거하고 다층 수묵·담채 능선과 섬세한 겨울/가을 수목 실루엣으로 구성한다.
    """
    w, h = (1440, 340) if target == "desktop" else ((760, 260) if target == "mobile" else (1600, 560))
    is_autumn = season == "autumn"
    paper = "#F7F3EA" if is_autumn else "#F5F2EA"
    sky_mid = "#EFE6D5" if is_autumn else "#E8ECEB"
    ridge_far = "#C2A88E" if is_autumn else "#A9BAC0"
    ridge_mid = "#8F6852" if is_autumn else "#607882"
    ridge_near = "#4A362C" if is_autumn else "#263A42"
    foliage_a = "#B85230" if is_autumn else "#3B4F56"
    foliage_b = "#D49B42" if is_autumn else "#536870"

    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="캠퍼스 산 능선 판화 풍경">',
        "<defs>",
        '<linearGradient id="paperWash" x1="0" y1="0" x2="0" y2="1">',
        f'<stop offset="0%" stop-color="{paper}" stop-opacity="1"/>',
        f'<stop offset="38%" stop-color="{paper}" stop-opacity="0.96"/>',
        f'<stop offset="100%" stop-color="{sky_mid}" stop-opacity="1"/>',
        "</linearGradient>",
        "</defs>",
        f'<rect width="{w}" height="{h}" fill="url(#paperWash)"/>',
        # 한지 결 미세 수평선
    ]
    for idx in range(6, int(h // 18)):
        yy = idx * 18
        out.append(f'<line x1="0" y1="{yy}" x2="{w}" y2="{yy}" stroke="{ridge_mid}" stroke-opacity="0.045" stroke-width="0.8"/>')

    # 원경 관악산 암릉 실루엣
    out.append(
        f'<path d="M0,{h} L0,{h*0.48:.1f} C{w*0.07:.1f},{h*0.42:.1f} {w*0.13:.1f},{h*0.26:.1f} {w*0.19:.1f},{h*0.22:.1f} '
        f'C{w*0.23:.1f},{h*0.25:.1f} {w*0.27:.1f},{h*0.20:.1f} {w*0.31:.1f},{h*0.27:.1f} '
        f'C{w*0.39:.1f},{h*0.39:.1f} {w*0.47:.1f},{h*0.44:.1f} {w*0.56:.1f},{h*0.37:.1f} '
        f'C{w*0.65:.1f},{h*0.29:.1f} {w*0.73:.1f},{h*0.24:.1f} {w*0.81:.1f},{h*0.31:.1f} '
        f'C{w*0.89:.1f},{h*0.37:.1f} {w*0.95:.1f},{h*0.30:.1f} {w},{h*0.36:.1f} L{w},{h} Z" '
        f'fill="{ridge_far}" fill-opacity="0.44"/>'
    )
    # 중경 산자락 능선
    out.append(
        f'<path d="M0,{h} L0,{h*0.64:.1f} C{w*0.12:.1f},{h*0.55:.1f} {w*0.24:.1f},{h*0.48:.1f} {w*0.37:.1f},{h*0.58:.1f} '
        f'C{w*0.49:.1f},{h*0.65:.1f} {w*0.63:.1f},{h*0.49:.1f} {w*0.77:.1f},{h*0.45:.1f} '
        f'C{w*0.88:.1f},{h*0.48:.1f} {w*0.95:.1f},{h*0.54:.1f} {w},{h*0.51:.1f} L{w},{h} Z" '
        f'fill="{ridge_mid}" fill-opacity="0.56"/>'
    )
    # 계곡 사이로 은은하게 드러나는 캠퍼스 지붕선과 상징 조형 실루엣 (외곽선 없는 판화 면 처리)
    gx = w * 0.72
    gy = h * 0.80
    gh = h * 0.22
    out.append(
        f'<path d="M{gx - gh*0.58:.1f},{gy:.1f} L{gx:.1f},{gy - gh*0.78:.1f} L{gx + gh*0.58:.1f},{gy:.1f} '
        f'L{gx + gh*0.44:.1f},{gy:.1f} L{gx:.1f},{gy - gh*0.56:.1f} L{gx - gh*0.44:.1f},{gy:.1f} Z" '
        f'fill="{paper}" fill-opacity="0.82"/>'
    )
    out.append(
        f'<rect x="{gx + gh*0.45:.1f}" y="{gy - gh*0.96:.1f}" width="{gh*0.13:.1f}" height="{gh*0.96:.1f}" fill="{paper}" fill-opacity="0.84"/>'
    )
    out.append(
        f'<rect x="{gx + gh*0.33:.1f}" y="{gy - gh*0.96:.1f}" width="{gh*0.25:.1f}" height="{gh*0.09:.1f}" fill="{paper}" fill-opacity="0.84"/>'
    )

    # 근경 언덕과 양옆 겨울 가느다란 나뭇가지 / 가을 수목 군락
    out.append(
        f'<path d="M0,{h} L0,{h*0.79:.1f} C{w*0.22:.1f},{h*0.73:.1f} {w*0.48:.1f},{h*0.84:.1f} {w*0.74:.1f},{h*0.78:.1f} '
        f'C{w*0.87:.1f},{h*0.75:.1f} {w*0.95:.1f},{h*0.77:.1f} {w},{h*0.74:.1f} L{w},{h} Z" fill="{ridge_near}"/>'
    )
    if is_autumn:
        for cx_r, cy_r, rr, col in [
            (0.06, 0.77, 0.08, foliage_a), (0.12, 0.81, 0.065, foliage_b),
            (0.18, 0.83, 0.055, foliage_a), (0.86, 0.77, 0.075, foliage_b),
            (0.93, 0.74, 0.085, foliage_a),
        ]:
            out.append(f'<circle cx="{w*cx_r:.1f}" cy="{h*cy_r:.1f}" r="{h*rr:.1f}" fill="{col}" fill-opacity="0.72"/>')
    else:
        # 겨울 소나무·능선 수묵 담채 실루엣 (눈송이 클리셰나 딱딱한 직선 없이 부드러운 판화 필치로 처리)
        for bx, sc, op in ((w * 0.07, 1.0, 0.42), (w * 0.13, 0.78, 0.30), (w * 0.88, 0.92, 0.38), (w * 0.94, 0.72, 0.28)):
            by = h * 0.79
            th = h * 0.22 * sc
            tw = th * 0.52
            out.append(
                f'<path d="M{bx:.1f},{by - th:.1f} '
                f'C{bx - tw*0.45:.1f},{by - th*0.58:.1f} {bx - tw*0.85:.1f},{by - th*0.28:.1f} {bx - tw:.1f},{by:.1f} '
                f'L{bx + tw:.1f},{by:.1f} '
                f'C{bx + tw*0.85:.1f},{by - th*0.28:.1f} {bx + tw*0.45:.1f},{by - th*0.58:.1f} {bx:.1f},{by - th:.1f} Z" '
                f'fill="{foliage_a}" fill-opacity="{op}"/>'
            )
    out.append("</svg>")
    return "\n".join(out)


def render_coastal_horizon_svg(target="desktop"):
    """07·08(한국양자정보학회 강릉 해안·하늘) 참조: 위쪽 깊은 저녁 하늘에 제목 여백을 두고 아래로 해안선과 바다 결이 펼쳐지는 도판."""
    w, h = (1440, 420) if target == "desktop" else ((760, 320) if target == "mobile" else (1600, 580))
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" role="img" aria-label="해안 수평선과 저녁 하늘 도판">',
        "<defs>",
        '<linearGradient id="coastalSky" x1="0" y1="0" x2="0.2" y2="1">',
        '<stop offset="0%" stop-color="#0C1933"/>',
        '<stop offset="48%" stop-color="#173564"/>',
        '<stop offset="72%" stop-color="#3B6E9C"/>',
        '<stop offset="100%" stop-color="#87B3C8"/>',
        "</linearGradient>",
        "</defs>",
        f'<rect width="{w}" height="{h}" fill="url(#coastalSky)"/>',
        # 원경 해안 산맥
        f'<path d="M0,{h*0.66:.1f} L{w*0.18:.1f},{h*0.60:.1f} L{w*0.36:.1f},{h*0.63:.1f} '
        f'L{w*0.58:.1f},{h*0.58:.1f} L{w*0.79:.1f},{h*0.62:.1f} L{w},{h*0.59:.1f} L{w},{h*0.68:.1f} L0,{h*0.68:.1f} Z" fill="#132845" fill-opacity="0.82"/>',
        # 바다 수평면
        f'<rect x="0" y="{h*0.67:.1f}" width="{w}" height="{h*0.33:.1f}" fill="#184C70"/>',
        # 만(bay)을 따라 휘어지는 해변 모래톱과 흰 파도선
        f'<path d="M0,{h*0.73:.1f} C{w*0.28:.1f},{h*0.75:.1f} {w*0.56:.1f},{h*0.84:.1f} {w*0.88:.1f},{h} L0,{h} Z" fill="#D9CCB8" fill-opacity="0.86"/>',
        f'<path d="M0,{h*0.72:.1f} C{w*0.29:.1f},{h*0.74:.1f} {w*0.57:.1f},{h*0.83:.1f} {w*0.90:.1f},{h}" fill="none" stroke="#F4F8FB" stroke-opacity="0.82" stroke-width="3.2"/>',
        f'<path d="M{w*0.08:.1f},{h*0.70:.1f} C{w*0.35:.1f},{h*0.72:.1f} {w*0.63:.1f},{h*0.80:.1f} {w*0.96:.1f},{h*0.96:.1f}" fill="none" stroke="#DCECF5" stroke-opacity="0.45" stroke-width="1.5"/>',
        "</svg>",
    ]
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Web HTML Builder (Scene-Integrated Hero + Content-Specific Body Editorial)
# ---------------------------------------------------------------------------
def build_scene_web_html(public_data, embedded_only=False, compare_preview=False, has_static_ics=False):
    """단일 HTML 안에 한·영 전환, 키보드 초록 토글, 이메일 확인 모달, 5상태 등록, 인쇄 규칙을 모두 포함한 공개 홈페이지를 만든다."""
    d = public_data or {}
    lang = d.get("lang_default") if d.get("lang_default") in ("ko", "en") else "ko"
    brief = derive_design_brief(d)
    pal = brief["palette"]
    scene_mode = brief["scene_mode"]
    body_mode = brief["body_mode"]

    raw_title_ko = _tx(d.get("title"), "ko") or _tx(d.get("title"), "en") or d.get("slug") or "학술행사"
    raw_title_en = _tx(d.get("title"), "en") or raw_title_ko
    main_ko, yr_ko = split_title_and_year(raw_title_ko)
    main_en, yr_en = split_title_and_year(raw_title_en)
    year_badge = yr_ko or yr_en

    dates = d.get("dates") or {}
    s_iso, e_iso = dates.get("start") or "", dates.get("end") or ""
    # 첫 화면 날짜 요약은 단 한 번만 간결하게 표시 (사전행사/본행사 세부 시간은 프로그램 첫머리에서 구분)
    if s_iso and e_iso and s_iso != e_iso:
        if s_iso[:7] == e_iso[:7]:
            date_once_ko = f"{s_iso[:4]}년 {int(s_iso[5:7])}월 {int(s_iso[8:10])}일 – {int(e_iso[8:10])}일"
        else:
            date_once_ko = f"{s_iso[:4]}년 {int(s_iso[5:7])}월 {int(s_iso[8:10])}일 – {int(e_iso[5:7])}월 {int(e_iso[8:10])}일"
        date_once_en = f"{s_iso} – {e_iso}"
    elif s_iso:
        date_once_ko = f"{s_iso[:4]}년 {int(s_iso[5:7])}월 {int(s_iso[8:10])}일" if len(s_iso) == 10 else s_iso
        date_once_en = s_iso
    else:
        date_once_ko = _tx(dates.get("display"), "ko")
        date_once_en = _tx(dates.get("display"), "en") or date_once_ko
    date_once_obj = {"ko": date_once_ko, "en": date_once_en}

    venue = d.get("venue") or {}
    v_ko = " · ".join(x for x in [_tx(venue.get("name"), "ko"), _tx(venue.get("room"), "ko")] if x)
    v_en = " · ".join(x for x in [_tx(venue.get("name"), "en"), _tx(venue.get("room"), "en")] if x) or v_ko
    venue_once_obj = {"ko": v_ko, "en": v_en}

    # 상단 탐색 메뉴 (대규모 학술대회일 때만 역할별 확장 메뉴 노출 — 4절 ICBBS/QISK 원칙)
    nav_items = []
    if d.get("program") or (body_mode == "colloquium-series" and d.get("speakers")):
        nav_items.append(("#program", {"ko": "일정표", "en": "Program"}))
    if d.get("speakers") and body_mode != "colloquium-series":
        nav_items.append(("#speakers", {"ko": "연사", "en": "Speakers"}))
    if brief["has_reg_target"] or (d.get("registration") or {}).get("fee", {}).get("ko") or (d.get("registration") or {}).get("note", {}).get("ko"):
        nav_items.append(("#registration", {"ko": "사전등록", "en": "Registration"}))
    if body_mode == "congress-roles":
        if (d.get("registration") or {}).get("submission_url") or d.get("submission_url"):
            nav_items.append(("#submission", {"ko": "초록 제출", "en": "Abstract Submission"}))
        if d.get("downloads") or (d.get("abstract_book") or {}).get("file"):
            nav_items.append(("#materials", {"ko": "자료·초록집", "en": "Proceedings"}))
    if v_ko or (venue.get("routes")):
        nav_items.append(("#venue", {"ko": "오시는 길", "en": "Venue"}))
    if d.get("committees") or d.get("contact"):
        nav_items.append(("#committees", {"ko": "위원회·문의", "en": "Committees"}))

    nav_html = "".join(
        f'<a href="{href}" {_bilingual_attr(lbl)}>{html.escape(_tx(lbl, lang))}</a>'
        for href, lbl in nav_items
    )

    # 대표 행동(등록 중이면 신청 하나에 무게, 프로그램은 텍스트 링크)
    reg = d.get("registration") or {}
    ext_form = str(reg.get("form_url") or "").strip()
    emb_ep = str(reg.get("endpoint") or "").strip()
    reg_status_raw = str(reg.get("status") or "auto").strip()
    if brief["primary_action"] == "register":
        reg_href = ext_form if (ext_form and not emb_ep) else "#registration"
        reg_target_attr = ' target="_blank" rel="noopener"' if (ext_form and not emb_ep) else ""
        cta_html = (
            f'<a class="btn-primary" href="{html.escape(reg_href)}"{reg_target_attr} '
            f'data-ko="사전등록 신청" data-en="Register">{"사전등록 신청" if lang == "ko" else "Register"}</a>'
        )
        if d.get("program") or d.get("speakers"):
            cta_html += (
                f'<a class="link-quiet" href="#program" '
                f'data-ko="일정표 살펴보기 →" data-en="View program →">{"일정표 살펴보기 →" if lang == "ko" else "View program →"}</a>'
            )
    else:
        cta_html = ""
        if d.get("program") or d.get("speakers"):
            cta_html += (
                f'<a class="link-quiet" href="#program" '
                f'data-ko="프로그램 바로가기 →" data-en="Program →">{"프로그램 바로가기 →" if lang == "ko" else "Program →"}</a>'
            )
        if reg_status_raw == "closed":
            cta_html += '<span class="status-pill" data-ko="사전등록 마감" data-en="Registration closed">사전등록 마감</span>'
        elif reg_status_raw == "not_required":
            cta_html += '<span class="status-pill" data-ko="별도 사전등록 없이 현장 참석" data-en="Walk-in attendance">별도 사전등록 없이 현장 참석</span>'

    # 첫 화면 장면 조립 (좌우 반반 상자가 아니라 제목과 도판/배경이 한 장면을 이룸)
    title_ko_wrapped = wrap_korean_phrases_html(main_ko if lang == "ko" else main_en)
    yr_html = f'<span class="hero-year">{html.escape(year_badge)}</span>' if year_badge else ""
    sub_line = ""
    if raw_title_en and raw_title_en != raw_title_ko:
        sec_t = raw_title_en if lang == "ko" else raw_title_ko
        sub_line = f'<p class="hero-en-title">{wrap_korean_phrases_html(sec_t)}</p>'
    if _tx(d.get("subtitle"), lang):
        sub_line += _span_bi(d.get("subtitle"), lang, cls="hero-subtitle", tag="p")

    hero_credit_obj = (d.get("hero") or {}).get("credit") or {}
    credit_html = ""
    if _tx(hero_credit_obj, "ko") or _tx(hero_credit_obj, "en"):
        credit_html = f'<div class="scene-credit wrap">{_span_bi(hero_credit_obj, lang, cls="credit-txt")}</div>'

    is_dark_sky = scene_mode == "coastal-congress-horizon"
    if scene_mode == "ford-copperplate":
        desk_svg = render_ford_copperplate_svg("desktop", dark_ground=False)
        mob_svg = render_ford_copperplate_svg("mobile", dark_ground=False)
        hero_section_html = f"""
        <section class="hero-scene hero-plate">
          <div class="wrap hero-head-space">
            <h1 class="hero-h1"><span class="hero-main-txt" data-ko="{html.escape(main_ko)}" data-en="{html.escape(main_en)}">{title_ko_wrapped}</span>{yr_html}</h1>
            {sub_line}
          </div>
          <div class="scene-bleed" aria-hidden="false">
            <div class="svg-desktop">{desk_svg}</div>
            <div class="svg-mobile">{mob_svg}</div>
          </div>
        </section>"""
    elif scene_mode in ("winter-campus-woodblock", "autumn-symposium-wash"):
        season_key = "autumn" if scene_mode == "autumn-symposium-wash" else "winter"
        desk_svg = render_seasonal_ridge_svg(season_key, "desktop")
        mob_svg = render_seasonal_ridge_svg(season_key, "mobile")
        hero_section_html = f"""
        <section class="hero-scene hero-wash">
          <div class="wash-canvas">
            <div class="wrap hero-wash-overlay">
              <h1 class="hero-h1"><span class="hero-main-txt" data-ko="{html.escape(main_ko)}" data-en="{html.escape(main_en)}">{title_ko_wrapped}</span>{yr_html}</h1>
              {sub_line}
            </div>
            <div class="scene-bleed">
              <div class="svg-desktop">{desk_svg}</div>
              <div class="svg-mobile">{mob_svg}</div>
            </div>
          </div>
        </section>"""
    elif scene_mode == "coastal-congress-horizon":
        desk_svg = render_coastal_horizon_svg("desktop")
        mob_svg = render_coastal_horizon_svg("mobile")
        hero_section_html = f"""
        <section class="hero-scene hero-coastal is-dark-scene">
          <div class="coastal-stage">
            <div class="scene-bg-art">
              <div class="svg-desktop">{desk_svg}</div>
              <div class="svg-mobile">{mob_svg}</div>
            </div>
            <div class="wrap coastal-copy">
              {f'<div class="coastal-year">{html.escape(year_badge)}</div>' if year_badge else ''}
              <h1 class="hero-h1"><span class="hero-main-txt" data-ko="{html.escape(main_ko)}" data-en="{html.escape(main_en)}">{title_ko_wrapped}</span></h1>
              {sub_line}
            </div>
          </div>
        </section>"""
    elif scene_mode == "custom-artwork-scene" and (d.get("hero") or {}).get("image"):
        img_src = html.escape(d["hero"]["image"])
        fp = brief["crops"]["focal_point"]
        fx, fy = int(round(float(fp[0]) * 100)), int(round(float(fp[1]) * 100))
        hero_section_html = f"""
        <section class="hero-scene hero-custom-art">
          <div class="wrap hero-head-space">
            <h1 class="hero-h1"><span class="hero-main-txt" data-ko="{html.escape(main_ko)}" data-en="{html.escape(main_en)}">{title_ko_wrapped}</span>{yr_html}</h1>
            {sub_line}
          </div>
          <div class="custom-art-band">
            <img src="{img_src}" alt="{html.escape(raw_title_ko)}" style="object-position:{fx}% {fy}%;" onerror="this.parentNode.classList.add(&#39;img-failed&#39;);this.style.display=&#39;none&#39;;">
          </div>
          {credit_html}
        </section>"""
    else:
        # colloquium-blueprint 또는 architectural-typographic: 과잉 삽화 없이 정교한 기준선·모눈·활자 비례로 완결
        hero_section_html = f"""
        <section class="hero-scene hero-typographic {'is-blueprint' if scene_mode == 'colloquium-blueprint' else ''}">
          <div class="wrap hero-typo-inner">
            { _span_bi(d.get('host'), lang, cls='typo-host', tag='div') if _tx(d.get('host'), lang) else '' }
            <h1 class="hero-h1"><span class="hero-main-txt" data-ko="{html.escape(main_ko)}" data-en="{html.escape(main_en)}">{title_ko_wrapped}</span>{yr_html}</h1>
            {sub_line}
          </div>
        </section>"""

    # 기준선 연장 메타 바 (날짜 1회 요약 + 장소 + 단일 중심 행동)
    meta_parts = []
    if date_once_ko or date_once_en:
        meta_parts.append(_span_bi(date_once_obj, lang, cls="meta-date", tag="strong"))
    if v_ko or v_en:
        meta_parts.append(_span_bi(venue_once_obj, lang, cls="meta-venue"))
    elif brief["venue_tbd"]:
        meta_parts.append('<span class="meta-venue is-tbd" data-ko="장소 추후 공지" data-en="Venue to be announced">장소 추후 공지</span>')
    meta_joined = '<span class="meta-dot" aria-hidden="true">·</span>'.join(meta_parts)

    # 공지: 큰 박스 나열이 아니라 날짜 + 내용 한 줄 편집
    notices = d.get("notices") or []
    notices_html = ""
    if notices:
        n_rows = []
        for nt in notices:
            nd = html.escape(str(nt.get("date") or ""))
            n_rows.append(
                f'<li class="notice-row"><span class="notice-dt">{nd}</span>'
                f'{_span_bi(nt.get("text") or {}, lang, cls="notice-txt")}</li>'
            )
        notices_html = f'<section class="notices-band" aria-label="공지사항"><div class="wrap"><ul class="notice-list">{"".join(n_rows)}</ul></div></section>'

    # 소개글 (있는 경우에만 간결한 독서 폭 65ch 로 조판)
    about_html = ""
    if _tx(d.get("about"), "ko") or _tx(d.get("about"), "en"):
        about_html = f'<section class="sec" id="about"><div class="prose-narrow">{_span_bi(d.get("about"), lang, tag="p")}</div></section>'

    # 본문 프로그램 & 연사 (행사의 실제 성격에 따라 다른 조판 구조 적용!)
    spk_map = {s["id"]: s for s in (d.get("speakers") or []) if isinstance(s, dict) and s.get("id")}
    program_html = _render_body_program_and_speakers(d, lang, body_mode, spk_map)

    # 등록 섹션 (외부 링크 vs 내장 구글 시트 양식 vs 마감/현장참석 정직하게 표시)
    reg_html = _render_registration_section(d, lang, brief, compare_preview)

    # 자료 다운로드 / 포스터 / 초록집
    materials_html = _render_materials_section(d, lang, has_static_ics)

    # 오시는 길 & 위원회 (정보 성격 분리: 경로는 단계별 행, 위원회는 2열 명단 + 이메일 보호 버튼)
    venue_comm_html = _render_venue_and_committees(d, lang)

    footer_obj = d.get("footer") or d.get("host") or d.get("title") or {}
    sponsors = d.get("sponsors") or []
    sp_strip = ""
    if sponsors:
        sp_nodes = []
        for sp in sponsors:
            s_nm = _span_bi(sp.get("name") or {}, lang, cls="sponsor-name")
            if sp.get("logo"):
                s_img = f'<img src="{html.escape(sp["logo"])}" alt="{html.escape(_tx(sp.get("name"), lang))}" class="sponsor-logo" onerror="this.style.display=&#39;none&#39;;">'
            else:
                s_img = ""
            if sp.get("url"):
                sp_nodes.append(f'<a href="{html.escape(sp["url"])}" class="sponsor-item" target="_blank" rel="noopener">{s_img}{s_nm}</a>')
            else:
                sp_nodes.append(f'<span class="sponsor-item">{s_img}{s_nm}</span>')
        sp_strip = f'<div class="sponsor-bar"><span class="sponsor-lbl" data-ko="후원·지원" data-en="Supported by">{"후원·지원" if lang == "ko" else "Supported by"}</span>{"".join(sp_nodes)}</div>'

    data_attrs = []
    if embedded_only:
        data_attrs.append("data-embedded-only")
    if compare_preview:
        data_attrs.append("data-compare-preview")
    attr_str = (" " + " ".join(data_attrs)) if data_attrs else ""
    safe_json = json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    return f"""<!DOCTYPE html>
<html lang="{html.escape(lang)}" data-scene-mode="{html.escape(scene_mode)}" data-body-mode="{html.escape(body_mode)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(raw_title_ko if lang == "ko" else raw_title_en)}</title>
<meta name="description" content="{html.escape(' | '.join(x for x in [raw_title_ko, date_once_ko, v_ko] if x))}">
<style>
{_scene_stylesheet(pal, scene_mode, is_dark_sky)}
</style>
</head>
<body id="top">
<a class="skip-link" href="#main-content">본문으로 건너뛰기 / Skip to content</a>

<header class="site-topbar">
  <div class="wrap topbar-row">
    <a class="brand-mark" href="#top" {_bilingual_attr(d.get("short_title") if (_tx(d.get("short_title"), "ko") or _tx(d.get("short_title"), "en")) else (d.get("title") or {}))}>{html.escape((_tx(d.get("short_title"), lang) or _tx(d.get("title"), lang))[:38])}</a>
    <div class="topbar-controls">
      <nav class="site-nav" aria-label="주요 구역">{nav_html}</nav>
      <div class="lang-switch" role="group" aria-label="언어 전환">
        <button type="button" class="lang-btn" data-set-lang="ko" aria-pressed="{'true' if lang == 'ko' else 'false'}">한국어</button>
        <button type="button" class="lang-btn" data-set-lang="en" aria-pressed="{'true' if lang == 'en' else 'false'}">EN</button>
      </div>
    </div>
  </div>
</header>

{hero_section_html}

<div class="baseline-bar">
  <div class="wrap baseline-inner">
    <div class="meta-line">{meta_joined}</div>
    <div class="cta-line">{cta_html}</div>
  </div>
</div>

{notices_html}

<main id="main-content" class="wrap">
  {about_html}
  {program_html}
  {reg_html}
  {materials_html}
  {venue_comm_html}
</main>

<footer class="site-footer">
  <div class="wrap footer-inner">
    {sp_strip}
    <div class="footer-copy">{_span_bi(footer_obj, lang)}</div>
  </div>
</footer>

<div class="email-modal" id="email-modal" hidden role="dialog" aria-modal="true" aria-labelledby="email-modal-title">
  <div class="email-dialog">
    <h3 id="email-modal-title" data-ko="이메일 주소 확인" data-en="Reveal E-mail Address">이메일 주소 확인</h3>
    <p class="muted" data-ko="자동 수집 방지를 위해 아래 숫자를 입력해 주세요." data-en="Enter the digits shown below to view the address.">자동 수집 방지를 위해 아래 숫자를 입력해 주세요.</p>
    <div class="captcha-box" id="captcha-display" aria-hidden="true"></div>
    <div class="captcha-row">
      <input type="text" id="captcha-input" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="확인 숫자 4자리">
      <button type="button" class="btn-primary" id="captcha-verify-btn" data-ko="확인" data-en="Verify">확인</button>
      <button type="button" class="btn-ghost" id="captcha-close-btn" data-ko="닫기" data-en="Close">닫기</button>
    </div>
    <p class="captcha-out" id="captcha-result" role="status"></p>
  </div>
</div>

<script id="site-data" type="application/json"{attr_str}>{safe_json}</script>
<script>
{_scene_runtime_js()}
</script>
</body>
</html>"""


def _render_body_program_and_speakers(d, lang, body_mode, spk_map):
    program = d.get("program") or []
    speakers = d.get("speakers") or []

    # Case A: 소수 균등 강연 시리즈(04 KIAS 강연 시리즈 · 09 콜로퀴움 참조) — 회차·일시·인물·제목 기준선 고정 (누락 사진 가짜 얼굴 금지!)
    if body_mode == "colloquium-series" and speakers:
        cards = []
        # 프로그램에서 연사별 날짜/시간 매핑
        slot_by_spk = {}
        flat_talks = []
        for day in program:
            for it in (day.get("items") or []):
                if (it.get("kind") or "talk") == "talk":
                    flat_talks.append((day.get("date") or "", day.get("label") or {}, it))
                    if it.get("speaker_id"):
                        slot_by_spk[it["speaker_id"]] = (day.get("date") or "", it.get("time") or "", it.get("title") or {})

        for idx, sp in enumerate(speakers):
            sid = sp.get("id") or f"s{idx+1}"
            dt_iso, tm_str, prog_title = slot_by_spk.get(sid, ("", "", {}))
            if not dt_iso and idx < len(flat_talks):
                dt_iso = flat_talks[idx][0]
                tm_str = flat_talks[idx][2].get("time") or ""
                prog_title = flat_talks[idx][2].get("title") or {}
            talk_obj = sp.get("title") if (_tx(sp.get("title"), "ko") or _tx(sp.get("title"), "en")) else prog_title
            has_consented_photo = bool(sp.get("photo") and sp.get("portrait_consent") is True)
            if has_consented_photo:
                visual_el = f'<div class="series-portrait"><img src="{html.escape(sp["photo"])}" alt="{html.escape(_tx(sp.get("name"), lang))}" onerror="this.parentNode.classList.add(&#39;img-failed&#39;);this.style.display=&#39;none&#39;;"></div>'
            else:
                # 누락된 사진을 가짜 얼굴로 채우지 않고 제도 원호와 회차 기호로 정직하게 조판 (04 참조)
                visual_el = (
                    f'<div class="series-glyph" aria-hidden="true">'
                    f'<svg viewBox="0 0 88 88"><circle cx="44" cy="44" r="34" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="3 3"/>'
                    f'<line x1="10" y1="74" x2="78" y2="74" stroke="currentColor" stroke-width="1.4"/>'
                    f'<text x="44" y="51" text-anchor="middle" font-size="22" font-weight="700" fill="currentColor">{idx+1}</text></svg></div>'
                )
            abs_ko, abs_en = _tx(sp.get("abstract"), "ko"), _tx(sp.get("abstract"), "en")
            abs_html = ""
            if abs_ko or abs_en:
                aid = f"abs-{html.escape(sid)}"
                abs_html = (
                    f'<button type="button" class="abs-toggle" aria-expanded="false" aria-controls="{aid}" '
                    f'data-ko="초록 보기" data-en="Abstract">{"초록 보기" if lang == "ko" else "Abstract"}</button>'
                    f'<div class="abs-panel" id="{aid}" hidden>{_span_bi(sp.get("abstract") or {}, lang, tag="p")}</div>'
                )
            cards.append(
                f'<article class="series-row" id="spk-{html.escape(sid)}">'
                f'<div class="series-num"><span data-ko="{idx+1}강" data-en="Lecture {idx+1}">{f"{idx+1}강" if lang == "ko" else f"Lecture {idx+1}"}</span>'
                f'<small>{html.escape(dt_iso)} {html.escape(tm_str)}</small></div>'
                f'{visual_el}'
                f'<div class="series-who">{_span_bi(sp.get("name") or {}, lang, cls="series-spk-name", tag="h3")}'
                f'{_span_bi(sp.get("affiliation") or {}, lang, cls="series-spk-aff", tag="div")}</div>'
                f'<div class="series-topic">{_span_bi(talk_obj or {}, lang, cls="series-talk-title", tag="div")}{abs_html}</div>'
                f'</article>'
            )
        return (
            f'<section class="sec" id="program">'
            f'<div class="sec-header"><h2 data-ko="강연 구성" data-en="Lecture Series">{"강연 구성" if lang == "ko" else "Lecture Series"}</h2></div>'
            f'<div class="series-ledger">{"".join(cards)}</div></section>'
        )

    out_sections = []
    # 프로그램 섹션
    if program:
        disp_ko = _tx((d.get("dates") or {}).get("display"), "ko")
        disp_en = _tx((d.get("dates") or {}).get("display"), "en") or disp_ko
        lead_html = ""
        if disp_ko or disp_en:
            lead_html = f'<div class="program-phase-note" data-ko="{html.escape(disp_ko)}" data-en="{html.escape(disp_en)}">{html.escape(disp_ko if lang == "ko" else disp_en)}</div>'

        day_nav = ""
        if len(program) >= 2:
            links = []
            for i, day in enumerate(program):
                dlbl = day.get("label") if (_tx(day.get("label"), "ko") or _tx(day.get("label"), "en")) else {"ko": day.get("date") or f"Day {i+1}", "en": day.get("date") or f"Day {i+1}"}
                links.append(f'<a href="#prog-day-{i}" {_bilingual_attr(dlbl)}>{html.escape(_tx(dlbl, lang))}</a>')
            day_nav = f'<nav class="day-anchor-bar" aria-label="날짜별 바로가기">{"".join(links)}</nav>'

        day_blocks = []
        for i, day in enumerate(program):
            dlbl = day.get("label") if (_tx(day.get("label"), "ko") or _tx(day.get("label"), "en")) else {"ko": day.get("date") or "", "en": day.get("date") or ""}
            dnote = day.get("note") or {}
            note_el = _span_bi(dnote, lang, cls="day-subnote", tag="p") if (_tx(dnote, "ko") or _tx(dnote, "en")) else ""
            rows = []
            for j, it in enumerate(day.get("items") or []):
                tm = html.escape(it.get("time") or ("추후 안내" if lang == "ko" else "TBA"))
                kind = it.get("kind") or "talk"
                sid = it.get("speaker_id") or ""
                sp = spk_map.get(sid)
                sp_obj = it.get("speaker") or {}
                if not (_tx(sp_obj, "ko") or _tx(sp_obj, "en")) and sp:
                    n_ko, a_ko = _tx(sp.get("name"), "ko"), _tx(sp.get("affiliation"), "ko")
                    n_en, a_en = _tx(sp.get("name"), "en") or n_ko, _tx(sp.get("affiliation"), "en") or a_ko
                    sp_obj = {
                        "ko": f"{n_ko} ({a_ko})" if a_ko else n_ko,
                        "en": f"{n_en} ({a_en})" if a_en else n_en,
                    }
                talk_obj = it.get("title") or {}
                if sp and (_tx(talk_obj, "ko") in ("", "강연")) and (_tx(sp.get("title"), "ko") or _tx(sp.get("title"), "en")):
                    talk_obj = sp.get("title")
                is_soft = kind in ("registration", "break", "meal", "social", "meeting", "other") and not (_tx(sp_obj, "ko") or _tx(sp_obj, "en"))
                extra = []
                if it.get("note") and (_tx(it["note"], "ko") or _tx(it["note"], "en")):
                    extra.append(_span_bi(it["note"], lang, cls="item-note"))
                if sp:
                    for sl_i, sl in enumerate(sp.get("slides") or []):
                        if sl.get("url"):
                            lbl_s = sl.get("label") or {"ko": "발표자료", "en": "Slides"}
                            extra.append(f'<a class="slide-link" href="{html.escape(sl["url"])}" {_bilingual_attr(lbl_s)}>{html.escape(_tx(lbl_s, lang))}</a>')
                    if _tx(sp.get("abstract"), "ko") or _tx(sp.get("abstract"), "en"):
                        aid = f"abs-{i}-{j}"
                        extra.append(
                            f'<button type="button" class="abs-toggle" aria-expanded="false" aria-controls="{aid}" '
                            f'data-ko="초록" data-en="Abstract">{"초록" if lang == "ko" else "Abstract"}</button>'
                            f'<div class="abs-panel" id="{aid}" hidden>{_span_bi(sp.get("abstract"), lang, tag="p")}</div>'
                        )
                sp_span = _span_bi(sp_obj, lang, cls="row-speaker") if (_tx(sp_obj, "ko") or _tx(sp_obj, "en")) else ""
                rows.append(
                    f'<div class="sched-row{" is-soft" if is_soft else ""}">'
                    f'<div class="sched-time">{tm}</div>'
                    f'<div class="sched-body">{_span_bi(talk_obj, lang, cls="row-title")}{sp_span}{"".join(extra)}</div>'
                    f'</div>'
                )
            day_blocks.append(
                f'<div class="day-group" id="prog-day-{i}">'
                f'<div class="day-group-head">{_span_bi(dlbl, lang, tag="h3")}{note_el}</div>'
                f'<div class="day-group-rows">{"".join(rows)}</div></div>'
            )
        out_sections.append(
            f'<section class="sec" id="program">'
            f'<div class="sec-header"><h2 data-ko="프로그램" data-en="Program">{"프로그램" if lang == "ko" else "Program"}</h2>{lead_html}</div>'
            f'{day_nav}{"".join(day_blocks)}</section>'
        )

    # 초청 연사 명단 (얼굴 사진이 없거나 소수일 때 빈 액자 없이 2열 활자 조판으로 통일 — 05 HU-SNU 참조)
    if speakers:
        items = []
        for sp in speakers:
            sid = html.escape(sp.get("id") or "")
            nm_ko, nm_en = _tx(sp.get("name"), "ko"), _tx(sp.get("name"), "en")
            dual_name = f"{nm_ko} ({nm_en})" if (nm_ko and nm_en and nm_ko != nm_en) else (nm_ko or nm_en)
            name_obj = {"ko": dual_name, "en": nm_en or nm_ko}
            topic_el = _span_bi(sp.get("title"), lang, cls="roster-topic") if (_tx(sp.get("title"), "ko") or _tx(sp.get("title"), "en")) else ""
            em_btn = ""
            if sp.get("email_enc"):
                em_btn = f' <button type="button" class="email-reveal-btn" data-enc="{html.escape(sp["email_enc"])}" data-ko="이메일" data-en="E-mail">{"이메일" if lang == "ko" else "E-mail"}</button>'
            items.append(
                f'<li class="roster-item" id="spk-{sid}">'
                f'<div class="roster-who">{_span_bi(name_obj, lang, cls="roster-name")}{em_btn}</div>'
                f'<div class="roster-meta">{_span_bi(sp.get("affiliation") or {}, lang, cls="roster-aff")}{topic_el}</div>'
                f'</li>'
            )
        out_sections.append(
            f'<section class="sec" id="speakers">'
            f'<div class="sec-header"><h2 data-ko="초청 연사" data-en="Invited Speakers">{"초청 연사" if lang == "ko" else "Invited Speakers"}</h2></div>'
            f'<ul class="roster-two-col">{"".join(items)}</ul></section>'
        )

    return "".join(out_sections)


def _render_registration_section(d, lang, brief, compare_preview):
    reg = d.get("registration") or {}
    ext_url = str(reg.get("form_url") or "").strip()
    endpoint = str(reg.get("endpoint") or "").strip()
    fee_obj = reg.get("fee") or {}
    dl_obj = reg.get("deadline_display") or {}
    note_obj = reg.get("note") or {}
    status_raw = str(reg.get("status") or "auto").strip()

    if not (ext_url or endpoint or _tx(fee_obj, "ko") or _tx(note_obj, "ko") or status_raw in ("closed", "not_required")):
        return ""

    meta_rows = []
    if _tx(dl_obj, "ko") or _tx(dl_obj, "en") or reg.get("deadline"):
        d_txt = dl_obj if (_tx(dl_obj, "ko") or _tx(dl_obj, "en")) else {"ko": reg.get("deadline"), "en": reg.get("deadline")}
        meta_rows.append(f'<div><dt data-ko="신청 마감" data-en="Deadline">{"신청 마감" if lang == "ko" else "Deadline"}</dt><dd>{_span_bi(d_txt, lang)}</dd></div>')
    if _tx(fee_obj, "ko") or _tx(fee_obj, "en"):
        meta_rows.append(f'<div><dt data-ko="등록비" data-en="Fee">{"등록비" if lang == "ko" else "Fee"}</dt><dd>{_span_bi(fee_obj, lang)}</dd></div>')
    meta_dl = f'<dl class="reg-kv">{"".join(meta_rows)}</dl>' if meta_rows else ""
    note_p = _span_bi(note_obj, lang, cls="reg-note", tag="p") if (_tx(note_obj, "ko") or _tx(note_obj, "en")) else ""

    body_el = ""
    if status_raw == "closed":
        body_el = '<p class="reg-state-msg" data-ko="사전등록 접수가 마감되었습니다." data-en="Pre-registration is closed.">사전등록 접수가 마감되었습니다.</p>'
    elif status_raw == "not_required":
        body_el = '<p class="reg-state-msg" data-ko="별도의 사전등록 없이 당일 현장 참석이 가능합니다." data-en="No pre-registration required; walk-in attendance is welcome.">별도의 사전등록 없이 당일 현장 참석이 가능합니다.</p>'
    elif endpoint:
        opts = reg.get("attendance_options") or []
        opt_html = ""
        if opts:
            radios = []
            for idx, o in enumerate(opts):
                oid = html.escape(str(o.get("id") or f"opt{idx}"))
                chk = " checked" if idx == 0 else ""
                radios.append(
                    f'<label class="reg-radio"><input type="radio" name="attend_opt" value="{oid}"{chk}> '
                    f'{_span_bi(o.get("label") or {}, lang)}</label>'
                )
            opt_html = f'<fieldset class="reg-fieldset"><legend data-ko="참석 구분 *" data-en="Attendance *">{"참석 구분 *" if lang == "ko" else "Attendance *"}</legend>{"".join(radios)}</fieldset>'
        priv_html = ""
        if _tx(reg.get("privacy_notice"), "ko") or _tx(reg.get("privacy_notice"), "en"):
            priv_html = (
                f'<details class="reg-privacy"><summary data-ko="개인정보 수집·이용 안내 보기" data-en="Privacy notice">{"개인정보 수집·이용 안내 보기" if lang == "ko" else "Privacy notice"}</summary>'
                f'{_span_bi(reg.get("privacy_notice"), lang, cls="privacy-body", tag="p")}</details>'
            )
        body_el = f"""
        <form class="emb-reg-form" id="emb-reg-form" novalidate>
          <div class="reg-inputs">
            <label><span data-ko="성명 *" data-en="Full Name *">{"성명 *" if lang == "ko" else "Full Name *"}</span><input type="text" id="reg-name" required maxlength="60"></label>
            <label><span data-ko="소속 기관 *" data-en="Affiliation *">{"소속 기관 *" if lang == "ko" else "Affiliation *"}</span><input type="text" id="reg-aff" required maxlength="100"></label>
            <label><span data-ko="이메일 *" data-en="E-mail *">{"이메일 *" if lang == "ko" else "E-mail *"}</span><input type="email" id="reg-email" required maxlength="120"></label>
          </div>
          {opt_html}
          {priv_html}
          <label class="reg-check"><input type="checkbox" id="reg-consent-privacy" required> <span data-ko="개인정보 수집·이용에 동의합니다 (필수)" data-en="I agree to the privacy notice (required)">{"개인정보 수집·이용에 동의합니다 (필수)" if lang == "ko" else "I agree to the privacy notice (required)"}</span></label>
          <label class="reg-check"><input type="checkbox" id="reg-consent-public"> <span data-ko="참가자 명단(성명·소속) 홈페이지 게시에 동의합니다 (선택)" data-en="List my name and affiliation on the participant list (optional)">{"참가자 명단(성명·소속) 홈페이지 게시에 동의합니다 (선택)" if lang == "ko" else "List my name and affiliation on the participant list (optional)"}</span></label>
          <div class="reg-submit-row">
            <button type="submit" class="btn-primary" id="reg-submit-btn" data-ko="사전등록 제출" data-en="Submit Registration">{"사전등록 제출" if lang == "ko" else "Submit Registration"}</button>
            <span class="reg-feedback" id="reg-feedback" role="status"></span>
          </div>
        </form>"""
    elif ext_url:
        body_el = (
            f'<p><a class="btn-primary" href="{html.escape(ext_url)}" target="_blank" rel="noopener" '
            f'data-ko="외부 신청서 열기 →" data-en="Open Registration Form →">{"외부 신청서 열기 →" if lang == "ko" else "Open Registration Form →"}</a></p>'
        )
    else:
        body_el = '<p class="reg-state-msg" data-ko="사전등록 링크 준비 중입니다." data-en="Registration link will open soon.">사전등록 링크 준비 중입니다.</p>'

    # 공개 동의된 참가자 명단만 표시
    pts = [p for p in (d.get("participants") or []) if isinstance(p, dict) and (p.get("public_consent") is True or p.get("public") is True)]
    pt_html = ""
    if pts:
        li = "".join(f'<li><strong>{html.escape(_tx(p.get("name"), lang) or str(p.get("name") or ""))}</strong> <span>{html.escape(_tx(p.get("affiliation"), lang) or str(p.get("affiliation") or ""))}</span></li>' for p in pts)
        pt_html = f'<div class="participants-block"><h3 data-ko="등록 참가자 (게시 동의자)" data-en="Registered Participants">{"등록 참가자 (게시 동의자)" if lang == "ko" else "Registered Participants"}</h3><ul class="pt-grid">{li}</ul></div>'

    role_tracks_html = ""
    sub_url = str(reg.get("submission_url") or d.get("submission_url") or "").strip()
    chk_url = str(reg.get("check_url") or d.get("check_url") or "").strip()
    cats = reg.get("categories") or []
    if sub_url or chk_url or cats:
        track_cards = []
        for c in cats:
            if isinstance(c, dict):
                track_cards.append(
                    f'<div class="role-track-item">'
                    f'<strong>{_span_bi(c.get("role") or c.get("name") or {}, lang)}</strong>'
                    f'<span>{_span_bi(c.get("fee") or c.get("detail") or {}, lang)}</span></div>'
                )
        action_links = []
        if sub_url:
            action_links.append(f'<a class="btn-ghost" id="submission" href="{html.escape(sub_url)}" target="_blank" rel="noopener" data-ko="초록·발표 제출 →" data-en="Submit Abstract →">{"초록·발표 제출 →" if lang == "ko" else "Submit Abstract →"}</a>')
        if chk_url:
            action_links.append(f'<a class="btn-ghost" href="{html.escape(chk_url)}" target="_blank" rel="noopener" data-ko="접수·등록 확인 →" data-en="Check Registration →">{"접수·등록 확인 →" if lang == "ko" else "Check Registration →"}</a>')
        role_tracks_html = (
            (f'<div class="role-track-grid">{"".join(track_cards)}</div>' if track_cards else '')
            + (f'<div class="role-action-bar">{"".join(action_links)}</div>' if action_links else '')
        )

    return (
        f'<section class="sec" id="registration">'
        f'<div class="sec-header"><h2 data-ko="사전등록" data-en="Registration">{"사전등록" if lang == "ko" else "Registration"}</h2></div>'
        f'{meta_dl}{role_tracks_html}{note_p}{body_el}{pt_html}</section>'
    )


def _render_materials_section(d, lang, has_static_ics):
    links = []
    for dl in d.get("downloads") or []:
        if dl.get("url"):
            lbl = dl.get("label") or {"ko": "자료 내려받기", "en": "Download"}
            links.append(f'<li><a href="{html.escape(dl["url"])}" {_bilingual_attr(lbl)}>{html.escape(_tx(lbl, lang))}</a></li>')
    ab = (d.get("abstract_book") or {}).get("file")
    if ab:
        links.append(f'<li><a href="{html.escape(ab)}" data-ko="초록집 PDF 내려받기" data-en="Abstract Book (PDF)">{"초록집 PDF 내려받기" if lang == "ko" else "Abstract Book (PDF)"}</a></li>')
    pp = d.get("published_poster") or {}
    if pp.get("pdf"):
        links.append(f'<li><a href="{html.escape(pp["pdf"])}" data-ko="공식 인쇄용 포스터 PDF" data-en="Official Poster (PDF)">{"공식 인쇄용 포스터 PDF" if lang == "ko" else "Official Poster (PDF)"}</a></li>')
    elif pp.get("image"):
        links.append(f'<li><a href="{html.escape(pp["image"])}" data-ko="공식 포스터 이미지" data-en="Official Poster">{"공식 포스터 이미지" if lang == "ko" else "Official Poster"}</a></li>')
    if has_static_ics:
        links.append('<li><a href="assets/conference.ics" data-ko="일정 달력 파일 (.ics)" data-en="Calendar (.ics)">일정 달력 파일 (.ics)</a></li>')

    if not links:
        return ""
    return (
        f'<section class="sec" id="materials">'
        f'<div class="sec-header"><h2 data-ko="배포 자료" data-en="Materials & Downloads">{"배포 자료" if lang == "ko" else "Materials & Downloads"}</h2></div>'
        f'<ul class="materials-links">{"".join(links)}</ul></section>'
    )


def _render_venue_and_committees(d, lang):
    out = []
    venue = d.get("venue") or {}
    v_name = _tx(venue.get("name"), lang)
    routes = venue.get("routes") or []
    if v_name or routes or _tx(venue.get("address"), lang):
        addr = _span_bi(venue.get("address") or {}, lang, cls="venue-addr", tag="p") if _tx(venue.get("address"), lang) else ""
        direc = _span_bi(venue.get("directions") or {}, lang, cls="venue-note", tag="p") if _tx(venue.get("directions"), lang) else ""
        map_links = []
        if venue.get("map_url"):
            map_links.append(f'<a href="{html.escape(venue["map_url"])}" target="_blank" rel="noopener" data-ko="지도 열기 →" data-en="Open Map →">{"지도 열기 →" if lang == "ko" else "Open Map →"}</a>')
        if venue.get("campus_map_url"):
            map_links.append(f'<a href="{html.escape(venue["campus_map_url"])}" target="_blank" rel="noopener" data-ko="캠퍼스 지도 PDF →" data-en="Campus Map PDF →">{"캠퍼스 지도 PDF →" if lang == "ko" else "Campus Map PDF →"}</a>')
        m_row = f'<p class="venue-ext-links">{" · ".join(map_links)}</p>' if map_links else ""

        rt_blocks = []
        for rt in routes:
            steps = "".join(f"<li>{_span_bi(st, lang)}</li>" for st in (rt.get("steps") or []))
            card_box = ""
            if isinstance(rt.get("card"), dict) and _tx(rt["card"].get("text"), lang):
                card_box = f'<pre class="taxi-card">{html.escape(_tx(rt["card"]["text"], lang))}</pre>'
            r_note = _span_bi(rt.get("note") or {}, lang, cls="route-small-note", tag="p") if _tx(rt.get("note"), lang) else ""
            rt_blocks.append(
                f'<div class="route-entry">'
                f'{_span_bi(rt.get("title") or {}, lang, tag="h3")}'
                f'<ol>{steps}</ol>{card_box}{r_note}</div>'
            )
        rt_grid = f'<div class="routes-ledger">{"".join(rt_blocks)}</div>' if rt_blocks else ""
        out.append(
            f'<section class="sec" id="venue">'
            f'<div class="sec-header"><h2 data-ko="오시는 길" data-en="Venue & Directions">{"오시는 길" if lang == "ko" else "Venue & Directions"}</h2></div>'
            f'{addr}{m_row}{direc}{rt_grid}</section>'
        )

    comms = d.get("committees") or []
    contacts = d.get("contact") or []
    if comms or contacts:
        cols = []
        for cm in comms:
            m_li = []
            for m in cm.get("members") or []:
                if not (_tx(m.get("name"), "ko") or _tx(m.get("name"), "en")):
                    continue
                nm_el = _span_bi(m.get("name") or {}, lang, cls="mem-name")
                if m.get("url"):
                    nm_el = f'<a href="{html.escape(m["url"])}" target="_blank" rel="noopener">{nm_el}</a>'
                em_el = ""
                if m.get("email_enc"):
                    em_el = f' <button type="button" class="email-reveal-btn" data-enc="{html.escape(m["email_enc"])}" data-ko="이메일" data-en="E-mail">{"이메일" if lang == "ko" else "E-mail"}</button>'
                m_li.append(f'<li><span>{nm_el}{em_el}</span>{_span_bi(m.get("affiliation") or {}, lang, cls="mem-aff")}</li>')
            if m_li:
                cols.append(f'<div class="comm-group">{_span_bi(cm.get("name") or {}, lang, tag="h3")}<ul>{"".join(m_li)}</ul></div>')
        for ct in contacts:
            em_el = f' <button type="button" class="email-reveal-btn" data-enc="{html.escape(ct["email_enc"])}" data-ko="이메일 확인" data-en="Reveal E-mail">{"이메일 확인" if lang == "ko" else "Reveal E-mail"}</button>' if ct.get("email_enc") else ""
            ph_el = f' · {html.escape(str(ct.get("phone")))}' if ct.get("phone") else ""
            cols.append(f'<div class="comm-group"><h3 data-ko="문의처" data-en="Contact">{"문의처" if lang == "ko" else "Contact"}</h3><p>{_span_bi(ct.get("name") or {}, lang)}{ph_el}{em_el}</p></div>')
        if cols:
            out.append(
                f'<section class="sec" id="committees">'
                f'<div class="sec-header"><h2 data-ko="위원회 · 문의" data-en="Committees & Contact">{"위원회 · 문의" if lang == "ko" else "Committees & Contact"}</h2></div>'
                f'<div class="comm-two-col">{"".join(cols)}</div></section>'
            )
    return "".join(out)


def _scene_stylesheet(pal, scene_mode, is_dark_sky):
    return f"""
  :root {{
    --paper: {pal['paper']};
    --surface: {pal['surface']};
    --ink: {pal['ink']};
    --muted: {pal['muted']};
    --accent: {pal['accent']};
    --line: rgba(20, 34, 40, 0.16);
    --line-strong: {pal['ink']};
    --font-serif: "Noto Serif CJK KR", "Noto Serif KR", "AppleMyungjo", Georgia, serif;
    --font-sans: "Noto Sans CJK KR", "Noto Sans KR", -apple-system, BlinkMacSystemFont, sans-serif;
    --text-heading: 1.45rem;
    --text-body: 1rem;
    --text-sm: 0.875rem;
  }}
  * {{ box-sizing: border-box; }}
  button {{ width: auto; height: auto; min-height: 0; line-height: 1.35; display: inline-block; vertical-align: middle; }}
  input[type="radio"], input[type="checkbox"] {{ width: auto; height: auto; display: inline-block; vertical-align: middle; margin: 0 7px 0 0; }}
  html {{ scroll-behavior: smooth; }}
  body {{
    margin: 0;
    background: var(--paper);
    color: var(--ink);
    font-family: var(--font-sans);
    font-size: 1rem;
    line-height: 1.65;
    word-break: keep-all;
    overflow-wrap: break-word;
    -webkit-font-smoothing: antialiased;
  }}
  .kw {{ display: inline-block; white-space: nowrap; }}
  .skip-link {{
    position: absolute; left: -9999px; top: 0;
    background: var(--ink); color: var(--paper); padding: 8px 14px; z-index: 100;
  }}
  .skip-link:focus {{ left: 12px; top: 12px; }}
  .wrap {{ max-width: 1160px; margin: 0 auto; padding: 0 36px; }}
  /* Top Navigation: single compact line, nowrap links so words never break vertically */
  .site-topbar {{
    border-bottom: 1px solid var(--line);
    background: {'#0C1933' if is_dark_sky else 'var(--paper)'};
    color: {'#F2F6FA' if is_dark_sky else 'var(--ink)'};
  }}
  .topbar-row {{
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 24px;
    padding-top: 12px; padding-bottom: 12px;
  }}
  .brand-mark {{
    font-family: var(--font-serif);
    font-weight: 700; font-size: 1rem;
    color: inherit; text-decoration: none;
    white-space: nowrap;
  }}
  .topbar-controls {{
    text-align: right;
  }}
  .site-nav {{
    display: inline-block; vertical-align: middle; margin-right: 14px;
  }}
  .site-nav a {{
    display: inline-block; margin-left: 16px;
    color: {'rgba(242,246,250,0.84)' if is_dark_sky else 'var(--muted)'};
    text-decoration: none; font-size: 0.875rem; font-weight: 600;
    white-space: nowrap;
  }}
  .site-nav a:first-child {{ margin-left: 0; }}
  .site-nav a:hover {{ color: {'#FFFFFF' if is_dark_sky else 'var(--ink)'}; }}
  .lang-switch {{
    display: inline-block; vertical-align: middle; white-space: nowrap;
    border: 1px solid {'rgba(255,255,255,0.28)' if is_dark_sky else 'var(--line)'};
    border-radius: 3px;
  }}
  .lang-btn {{
    appearance: none; border: 0; background: transparent;
    color: inherit; font-family: inherit; font-size: 12.5px; font-weight: 600;
    padding: 4px 10px; cursor: pointer; white-space: nowrap; flex: 0 0 auto;
  }}
  .lang-btn[aria-pressed="true"] {{
    background: {'#F2F6FA' if is_dark_sky else 'var(--ink)'};
    color: {'#0C1933' if is_dark_sky else 'var(--paper)'};
  }}
  /* Hero Scene Layers */
  .hero-scene {{ position: relative; }}
  .hero-head-space {{ padding-top: 46px; padding-bottom: 22px; }}
  .hero-h1 {{
    margin: 0;
    font-family: var(--font-serif);
    font-size: 3.45rem;

    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.028em;
    display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 16px;
  }}
  .hero-year {{
    font-family: var(--font-serif);
    font-size: 1.55rem;

    font-weight: 500;
    color: var(--accent);
    white-space: nowrap;
  }}
  .hero-en-title, .hero-subtitle {{
    margin: 10px 0 0;
    max-width: 65ch;
    font-size: 1rem;
    color: var(--muted);
  }}
  .scene-bleed {{ width: 100%; overflow: hidden; }}
  .scene-bleed svg {{ display: block; width: 100%; height: auto; }}
  .svg-mobile {{ display: none; }}
  /* Wash mode: title sits inside upper sky space of unified paper wash */
  .wash-canvas {{ position: relative; }}
  .hero-wash-overlay {{ padding-top: 44px; padding-bottom: 8px; position: relative; z-index: 2; }}
  /* Coastal dark sky mode */
  .coastal-stage {{ position: relative; min-height: 390px; display: flex; align-items: flex-start; overflow: hidden; background: #0C1933; color: #F5F8FC; }}
  .coastal-stage .scene-bg-art {{ position: absolute; inset: 0; z-index: 1; }}
  .coastal-stage .scene-bg-art svg {{ width: 100%; height: 100%; object-fit: cover; }}
  .coastal-copy {{ position: relative; z-index: 2; padding-top: 52px; padding-bottom: 110px; }}
  .coastal-year {{ font-size: 2rem; font-weight: 300; color: #9CC7E8; letter-spacing: 0.04em; margin-bottom: 4px; }}
  .is-dark-scene .hero-en-title, .is-dark-scene .hero-subtitle {{ color: rgba(245, 248, 252, 0.84); }}
  /* Blueprint grid mode (04 reference) */
  .is-blueprint {{
    background-image:
      linear-gradient(to right, rgba(19, 35, 40, 0.07) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(19, 35, 40, 0.07) 1px, transparent 1px);
    background-size: 28px 28px;
    border-bottom: 1.5px solid var(--line-strong);
  }}
  .hero-typo-inner {{ padding-top: 56px; padding-bottom: 44px; }}
  .typo-host {{ font-size: 0.875rem; font-weight: 700; color: var(--accent); margin-bottom: 10px; }}
  .custom-art-band {{ width: 100%; max-height: 440px; overflow: hidden; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line-strong); }}
  .custom-art-band img {{ display: block; width: 100%; height: 400px; object-fit: cover; }}
  .scene-credit {{ padding: 6px 36px; font-size: 0.875rem; color: var(--muted); }}
  /* Extended Baseline Strip */
  .baseline-bar {{
    border-bottom: 1.5px solid var(--line-strong);
    background: var(--paper);
  }}
  .baseline-inner {{
    padding-top: 16px; padding-bottom: 18px;
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px 28px;
  }}
  .meta-line {{
    display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 12px;
    font-size: 1rem; flex: 1 1 auto;
    font-variant-numeric: tabular-nums;
  }}
  .meta-date, .meta-venue {{ white-space: nowrap; }}
  .meta-dot {{ color: var(--muted); }}
  .cta-line {{ display: flex; flex-wrap: nowrap; align-items: center; gap: 18px; flex: 0 0 auto; }}
  .btn-primary {{
    appearance: none; border: 0;
    display: inline-block;
    background: var(--accent);
    color: #FFFFFF;
    font-family: inherit;
    font-size: 0.875rem;
    font-weight: 700;
    padding: 10px 20px;
    border-radius: 3px;
    text-decoration: none;
    cursor: pointer;
    white-space: nowrap;
    transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
  }}
  .btn-primary:hover {{ opacity: 0.9; }}
  .btn-ghost {{
    appearance: none; border: 1px solid var(--line-strong); background: transparent;
    color: var(--ink); font-family: inherit; font-size: 0.875rem; font-weight: 600;
    padding: 9px 14px; border-radius: 3px; cursor: pointer; white-space: nowrap;
  }}
  .link-quiet {{
    color: var(--ink);
    font-size: 0.875rem;
    font-weight: 700;
    text-decoration: none;
    border-bottom: 1px solid var(--ink);
    padding-bottom: 2px;
    white-space: nowrap;
  }}
  .status-pill {{
    font-size: 0.875rem; font-weight: 600; color: var(--muted);
    padding: 4px 10px; border: 1px solid var(--line); border-radius: 2px; white-space: nowrap;
  }}
  /* Single-line Notices */
  .notices-band {{ border-bottom: 1px solid var(--line); padding: 12px 0; }}
  .notice-list {{ list-style: none; margin: 0; padding: 0; }}
  .notice-row {{
    display: flex; align-items: baseline; gap: 16px;
    padding: 5px 0; font-size: 0.85rem;
  }}
  .notice-dt {{
    flex: 0 0 94px; font-weight: 700; color: var(--accent);
    font-variant-numeric: tabular-nums; white-space: nowrap;
  }}
  /* Main Editorial Sections */
  .sec {{ padding: 48px 0; border-bottom: 1px solid var(--line); }}
  .sec-header {{
    display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between;
    gap: 10px 24px; margin-bottom: 24px;
  }}
  .sec-header h2 {{
    margin: 0; font-family: var(--font-serif);
    font-size: 1.5rem; font-weight: 700; letter-spacing: -0.02em;
    white-space: nowrap; flex-shrink: 0;
  }}
  .custom-art-band.img-failed {{ display: none; }}
  .series-portrait.img-failed {{ border-style: dashed; opacity: 0.45; }}
  .role-track-grid {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 20px; margin: 0 0 16px; }}
  .role-track-item {{ border-top: 1.5px solid var(--line-strong); padding: 10px 0 4px; display: flex; flex-direction: column; gap: 3px; font-size: 0.875rem; }}
  .role-action-bar {{ display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 16px; }}
  .program-phase-note {{ font-size: 0.875rem; color: var(--muted); font-variant-numeric: tabular-nums; }}
  .prose-narrow {{ max-width: 65ch; }}
  .day-anchor-bar {{ display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 28px; }}
  .day-anchor-bar a {{
    text-decoration: none; color: var(--ink); font-size: 0.875rem; font-weight: 600;
    padding: 6px 13px; border: 1px solid var(--line); border-radius: 2px; white-space: nowrap;
  }}
  .day-anchor-bar a:hover {{ border-color: var(--line-strong); }}
  .day-group {{ margin-bottom: 34px; }}
  .day-group-head {{
    border-top: 1.5px solid var(--line-strong); padding: 12px 0 10px;
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 8px 20px;
  }}
  .day-group-head h3 {{ margin: 0; font-size: 1.08rem; font-weight: 700; }}
  .day-subnote {{ margin: 0; font-size: 0.875rem; color: var(--muted); max-width: 62ch; }}
  .sched-row {{
    display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 18px;
    padding: 10px 0; border-top: 1px solid var(--line);
  }}
  .sched-row.is-soft {{ color: var(--muted); }}
  .sched-time {{ font-variant-numeric: tabular-nums; font-size: 0.875rem; font-weight: 600; white-space: nowrap; }}
  .sched-body {{ display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 12px; }}
  .row-title {{ font-weight: 700; }}
  .sched-row.is-soft .row-title {{ font-weight: 500; }}
  .row-speaker {{ color: var(--muted); }}
  .item-note {{ font-size: 0.875rem; color: var(--accent); }}
  .slide-link, .abs-toggle {{
    appearance: none; background: transparent; border: 1px solid var(--line);
    color: var(--ink); font-family: inherit; font-size: 13px; font-weight: 600;
    padding: 2px 8px; border-radius: 2px; text-decoration: none; cursor: pointer; white-space: nowrap;
  }}
  .abs-panel {{ flex: 1 0 100%; margin-top: 8px; padding: 12px 16px; background: var(--surface); border-left: 2px solid var(--accent); max-width: 65ch; font-size: 0.875rem; }}
  .abs-panel p {{ margin: 0; }}
  /* Colloquium Series Axis Ledger (04 & 09 reference) */
  .series-ledger {{ border-top: 1.5px solid var(--line-strong); }}
  .series-row {{
    display: grid; grid-template-columns: 136px 88px 210px minmax(0, 1fr);
    gap: 22px; align-items: center; padding: 18px 0; border-bottom: 1px solid var(--line-strong);
  }}
  .series-num span {{ display: block; font-family: var(--font-serif); font-size: 1.2rem; font-weight: 700; color: var(--accent); }}
  .series-num small {{ display: block; font-size: 0.875rem; color: var(--muted); font-variant-numeric: tabular-nums; margin-top: 3px; }}
  .series-portrait {{ width: 84px; height: 96px; overflow: hidden; border-bottom: 2px solid var(--line-strong); background: var(--surface); }}
  .series-portrait img {{ width: 100%; height: 100%; object-fit: cover; filter: grayscale(100%) contrast(1.06); }}
  .series-glyph {{ width: 84px; height: 88px; color: var(--ink); }}
  .series-spk-name {{ margin: 0; font-size: 1.05rem; font-weight: 700; }}
  .series-spk-aff {{ font-size: 0.875rem; color: var(--muted); margin-top: 3px; }}
  .series-talk-title {{ font-family: var(--font-serif); font-size: 1.15rem; font-weight: 700; line-height: 1.4; }}
  /* Two-column Speaker Roster (05 reference) */
  .roster-two-col {{
    list-style: none; margin: 0; padding: 0;
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 44px;
  }}
  .roster-item {{
    padding: 10px 0; border-top: 1px solid var(--line);
    display: flex; justify-content: space-between; align-items: baseline; gap: 14px;
  }}
  .roster-name {{ font-weight: 700; }}
  .roster-meta {{ text-align: right; font-size: 0.875rem; color: var(--muted); }}
  .roster-topic {{ display: block; color: var(--accent); font-weight: 600; }}
  /* Registration */
  .reg-kv {{ display: flex; flex-wrap: wrap; gap: 16px 36px; margin: 0 0 18px; }}
  .reg-kv div {{ display: flex; gap: 10px; align-items: baseline; }}
  .reg-kv dt {{ font-weight: 700; font-size: 0.875rem; color: var(--muted); }}
  .reg-kv dd {{ margin: 0; font-weight: 600; }}
  .emb-reg-form {{ max-width: 720px; padding-top: 8px; }}
  .reg-inputs {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-bottom: 16px; }}
  .reg-inputs label {{ display: flex; flex-direction: column; gap: 5px; font-size: 0.875rem; font-weight: 600; }}
  .reg-inputs input {{ padding: 9px 11px; border: 1px solid var(--line-strong); border-radius: 2px; background: var(--surface); font-family: inherit; font-size: 0.95rem; }}
  .reg-fieldset {{ border: 1px solid var(--line); padding: 12px 16px; margin: 0 0 14px; }}
  .reg-fieldset legend {{ font-size: 0.875rem; font-weight: 700; padding: 0 6px; }}
  .reg-radio, .reg-check {{ display: flex; align-items: center; font-size: 0.875rem; margin: 7px 0; cursor: pointer; }}
  .reg-privacy {{ margin: 10px 0; font-size: 0.875rem; color: var(--muted); max-width: 65ch; }}
  .privacy-body {{ white-space: pre-line; padding: 10px 14px; background: var(--surface); border-left: 2px solid var(--line-strong); }}
  .reg-submit-row {{ margin-top: 14px; display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }}
  .reg-feedback {{ font-size: 0.875rem; font-weight: 600; color: var(--accent); }}
  .pt-grid {{ list-style: none; padding: 0; margin: 12px 0 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 24px; font-size: 0.875rem; }}
  /* Materials, Venue & Committees */
  .materials-links {{ list-style: none; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 12px 26px; }}
  .materials-links a {{ color: var(--ink); font-weight: 700; text-decoration: none; border-bottom: 1px solid var(--ink); padding-bottom: 2px; }}
  .venue-addr {{ font-weight: 600; margin: 0 0 6px; }}
  .venue-ext-links a {{ color: var(--accent); font-weight: 700; text-decoration: none; }}
  .venue-note {{ font-size: 0.875rem; color: var(--muted); max-width: 65ch; margin: 8px 0 22px; }}
  .routes-ledger {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 40px; }}
  .route-entry {{ border-top: 1px solid var(--line-strong); padding-top: 12px; }}
  .route-entry h3 {{ margin: 0 0 8px; font-size: 1rem; }}
  .route-entry ol {{ margin: 0; padding-left: 18px; font-size: 0.875rem; }}
  .route-entry li {{ margin-bottom: 4px; }}
  .taxi-card {{ margin: 10px 0 0; padding: 10px 12px; background: var(--surface); border: 1px solid var(--line); font-family: inherit; font-size: 0.875rem; white-space: pre-wrap; }}
  .route-small-note {{ font-size: 13px; color: var(--muted); margin: 6px 0 0; }}
  .comm-two-col {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px 44px; }}
  .comm-group h3 {{ margin: 0 0 10px; font-size: 1rem; }}
  .comm-group ul {{ list-style: none; margin: 0; padding: 0; }}
  .comm-group li {{ padding: 7px 0; border-top: 1px solid var(--line); display: flex; justify-content: space-between; gap: 12px; font-size: 0.875rem; }}
  .comm-group a {{ color: var(--ink); font-weight: 700; text-decoration: none; }}
  .mem-aff {{ color: var(--muted); }}
  .email-reveal-btn {{
    appearance: none; border: 1px solid var(--line); background: transparent;
    color: var(--muted); font-size: 12px; padding: 1px 6px; border-radius: 2px; cursor: pointer; white-space: nowrap;
  }}
  /* Footer & Modal */
  .site-footer {{ padding: 28px 0 44px; font-size: 0.875rem; color: var(--muted); }}
  .sponsor-bar {{ display: flex; flex-wrap: wrap; align-items: center; gap: 14px 22px; margin-bottom: 14px; }}
  .sponsor-lbl {{ font-weight: 700; }}
  .sponsor-item {{ display: inline-flex; align-items: center; gap: 8px; color: var(--ink); text-decoration: none; font-weight: 600; white-space: nowrap; }}
  .sponsor-name {{ white-space: nowrap; }}
  .sponsor-logo {{ height: 28px; width: auto; object-fit: contain; }}
  .email-modal[hidden] {{ display: none; }}
  .email-modal {{ position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 200; }}
  .email-dialog {{ background: var(--surface); color: var(--ink); padding: 24px; max-width: 380px; width: 100%; border: 1px solid var(--line-strong); }}
  .captcha-box {{ font-size: 1.5rem; font-weight: 700; letter-spacing: 0.25em; padding: 10px; background: var(--paper); text-align: center; margin: 10px 0; font-variant-numeric: tabular-nums; }}
  .captcha-row {{ display: flex; gap: 8px; }}
  .captcha-row input {{ width: 90px; padding: 8px; font-family: inherit; font-size: 0.95rem; border: 1px solid var(--line-strong); }}
  @media (max-width: 820px) {{
    .wrap {{ padding: 0 20px; }}
    .topbar-row {{ display: block; padding-top: 10px; padding-bottom: 10px; }}
    .brand-mark {{ display: block; margin-bottom: 6px; }}
    .topbar-controls {{ display: block; text-align: left; }}
    .site-nav {{ display: block; margin: 0 0 8px 0; }}
    .site-nav a {{ margin: 0 12px 4px 0; }}
    .meta-date, .meta-venue {{ white-space: normal; }}
    .cta-line {{ flex-wrap: wrap; width: 100%; }}
    .hero-head-space {{ padding-top: 28px; padding-bottom: 16px; }}
    .hero-h1 {{ font-size: 2.05rem; }}
    .hero-year {{ font-size: 1.2rem; }}
    .svg-desktop {{ display: none; }}
    .svg-mobile {{ display: block; }}
    .notice-row {{ flex-direction: column; gap: 2px; }}
    .notice-dt {{ flex: none; }}
    .sched-row {{ grid-template-columns: 1fr; gap: 3px; }}
    .series-row {{ grid-template-columns: 1fr; gap: 10px; }}
    .roster-two-col, .routes-ledger, .comm-two-col, .reg-inputs, .pt-grid, .role-track-grid {{ grid-template-columns: 1fr; }}
    .roster-item {{ flex-direction: column; gap: 2px; }}
    .roster-meta {{ text-align: left; }}
  }}
  @media (max-width: 360px) {{
    .wrap {{ padding: 0 14px; }}
    .hero-h1 {{ font-size: 1.72rem; }}
    .meta-line {{ font-size: 0.92rem; }}
  }}
  @media (prefers-reduced-motion: reduce) {{
    html {{ scroll-behavior: auto; }}
    * {{ transition: none !important; }}
  }}
  @media print {{
    .site-topbar, .cta-line, .day-anchor-bar, .emb-reg-form, .email-reveal-btn {{ display: none !important; }}
    .abs-panel[hidden] {{ display: block !important; }}
    body {{ background: #FFFFFF; color: #000000; }}
  }}
"""


def _scene_runtime_js():
    return """
(function () {
  var dataEl = document.getElementById('site-data');
  var DATA = {};
  try { DATA = dataEl ? JSON.parse(dataEl.textContent) : {}; } catch (e) { DATA = {}; }
  var isCompare = Boolean(dataEl && dataEl.hasAttribute('data-compare-preview'));

  function setLanguage(lang) {
    if (lang !== 'ko' && lang !== 'en') return;
    document.documentElement.lang = lang;
    Array.prototype.forEach.call(document.querySelectorAll('[data-ko]'), function (el) {
      var next = el.getAttribute('data-' + lang) || el.getAttribute('data-ko') || '';
      if (el.classList.contains('hero-main-txt')) {
        var words = next.split(/\\s+/).filter(Boolean);
        el.innerHTML = words.map(function (w) {
          var esc = w.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          return '<span class="kw">' + esc + '</span>';
        }).join(' ');
      } else {
        el.textContent = next;
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll('.lang-btn'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-set-lang') === lang ? 'true' : 'false');
    });
    try { localStorage.setItem('conf-lang', lang); } catch (e) {}
  }

  Array.prototype.forEach.call(document.querySelectorAll('.lang-btn'), function (btn) {
    btn.addEventListener('click', function () { setLanguage(btn.getAttribute('data-set-lang')); });
  });

  Array.prototype.forEach.call(document.querySelectorAll('.abs-toggle'), function (btn) {
    btn.addEventListener('click', function () {
      var target = document.getElementById(btn.getAttribute('aria-controls'));
      if (!target) return;
      var open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', open ? 'false' : 'true');
      target.hidden = open;
    });
  });

  // XOR v1 email obfuscation decoder (compatible with scripts/emailcodec.py)
  function decodeEmailV1(enc) {
    if (!enc || enc.indexOf('v1:') !== 0) return '';
    try {
      var raw = atob(enc.slice(3));
      var keyLen = 4;
      if (raw.length <= keyLen) return '';
      var out = [];
      for (var i = keyLen; i < raw.length; i++) {
        out.push(raw.charCodeAt(i) ^ raw.charCodeAt((i - keyLen) % keyLen));
      }
      return new TextDecoder().decode(new Uint8Array(out));
    } catch (e) { return ''; }
  }

  var modal = document.getElementById('email-modal');
  var capDisp = document.getElementById('captcha-display');
  var capIn = document.getElementById('captcha-input');
  var capOut = document.getElementById('captcha-result');
  var currentEnc = '', currentCode = '';

  Array.prototype.forEach.call(document.querySelectorAll('.email-reveal-btn'), function (b) {
    b.addEventListener('click', function () {
      currentEnc = b.getAttribute('data-enc') || '';
      currentCode = String(1000 + Math.floor(Math.random() * 9000));
      if (capDisp) capDisp.textContent = currentCode;
      if (capIn) capIn.value = '';
      if (capOut) capOut.textContent = '';
      if (modal) { modal.hidden = false; if (capIn) capIn.focus(); }
    });
  });
  var verifyBtn = document.getElementById('captcha-verify-btn');
  var closeBtn = document.getElementById('captcha-close-btn');
  if (verifyBtn) {
    verifyBtn.addEventListener('click', function () {
      if (capIn && capIn.value.trim() === currentCode) {
        var addr = decodeEmailV1(currentEnc);
        if (capOut) capOut.textContent = addr || '복호화 오류';
      } else if (capOut) {
        capOut.textContent = document.documentElement.lang === 'en' ? 'Digits do not match.' : '숫자가 일치하지 않습니다.';
      }
    });
  }
  if (closeBtn && modal) {
    closeBtn.addEventListener('click', function () { modal.hidden = true; });
  }


  function todayInTz(tz) {
    try {
      var parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
      var y = '', m = '', d = '';
      parts.forEach(function (p) { if (p.type === 'year') y = p.value; if (p.type === 'month') m = p.value; if (p.type === 'day') d = p.value; });
      if (y && m && d) return y + '-' + m + '-' + d;
    } catch (e) {}
    return new Date().toISOString().slice(0, 10);
  }
  (function syncKstRegistrationState() {
    var reg = (DATA && DATA.registration) || {};
    var st = String(reg.status || 'auto');
    if (st !== 'auto') return;
    var nowIso = todayInTz(reg.timezone || 'Asia/Seoul');
    var endIso = ((DATA && DATA.dates) || {}).end || ((DATA && DATA.dates) || {}).start || '';
    var dlIso = String(reg.deadline || '');
    if ((endIso && nowIso > endIso) || (dlIso && nowIso > dlIso)) {
      var formEl = document.getElementById('emb-reg-form');
      if (formEl) {
        formEl.innerHTML = '<p class="reg-state-msg" data-ko="사전등록 접수가 마감되었습니다." data-en="Pre-registration is closed.">'
          + (document.documentElement.lang === 'en' ? 'Pre-registration is closed.' : '사전등록 접수가 마감되었습니다.') + '</p>';
      }
      Array.prototype.forEach.call(document.querySelectorAll('.cta-line .btn-primary'), function (btn) {
        btn.style.display = 'none';
      });
    }
  })();

  // Embedded registration submission with compare-preview guard
  var form = document.getElementById('emb-reg-form');
  if (form) {
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var fb = document.getElementById('reg-feedback');
      if (isCompare) {
        if (fb) fb.textContent = document.documentElement.lang === 'en'
          ? 'Preview mode: submission is disabled.'
          : '미리보기 안전 모드에서는 실제 신청이 전송되지 않습니다.';
        return;
      }
      var nm = (document.getElementById('reg-name') || {}).value || '';
      var af = (document.getElementById('reg-aff') || {}).value || '';
      var em = (document.getElementById('reg-email') || {}).value || '';
      var cp = (document.getElementById('reg-consent-privacy') || {}).checked;
      if (!nm.trim() || !af.trim() || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(em.trim()) || !cp) {
        if (fb) fb.textContent = document.documentElement.lang === 'en'
          ? 'Please complete all required fields and privacy consent.'
          : '필수 입력 항목(성명·소속·이메일)과 개인정보 동의를 확인해 주세요.';
        return;
      }
      var ep = ((DATA.registration || {}).endpoint) || '';
      if (!ep) return;
      var optEl = form.querySelector('input[name="attend_opt"]:checked');
      var pubEl = document.getElementById('reg-consent-public');
      var cbName = '__confRegCb' + Date.now();
      if (fb) fb.textContent = document.documentElement.lang === 'en' ? 'Submitting...' : '전송 중...';
      var s = document.createElement('script');
      window[cbName] = function (res) {
        delete window[cbName];
        if (s.parentNode) s.parentNode.removeChild(s);
        if (res && res.ok) {
          form.reset();
          if (fb) fb.textContent = document.documentElement.lang === 'en' ? 'Registration completed.' : '사전등록이 접수되었습니다.';
        } else if (fb) {
          fb.textContent = (res && res.message) || (document.documentElement.lang === 'en' ? 'Submission error.' : '접수 처리 중 오류가 발생했습니다.');
        }
      };
      s.onerror = function () {
        if (fb) fb.textContent = document.documentElement.lang === 'en' ? 'Network error.' : '네트워크 연결을 확인해 주세요.';
      };
      var qs = [
        'action=register',
        'name=' + encodeURIComponent(nm.trim()),
        'affiliation=' + encodeURIComponent(af.trim()),
        'email=' + encodeURIComponent(em.trim()),
        'option=' + encodeURIComponent(optEl ? optEl.value : ''),
        'consent_public=' + ((pubEl && pubEl.checked) ? 'Y' : 'N'),
        'consent_privacy=Y',
        'cb=' + encodeURIComponent(cbName)
      ].join('&');
      s.src = ep + (ep.indexOf('?') >= 0 ? '&' : '?') + qs;
      document.head.appendChild(s);
    });
  }
})();
"""


# ---------------------------------------------------------------------------
# A2 / Print Poster Builder (Media-Adapted Vertical Typography + Dual/Single QR)
# ---------------------------------------------------------------------------
def build_scene_poster_html(raw_data, size="A2", lang="both", scene_override="", series_role="overview"):
    """웹 화면을 단순 확대하지 않고 세로 인쇄 비례에 맞게 다시 조판한 포스터 HTML 을 생성한다 (3·6절)."""
    d = PF.scrub_private_fields(raw_data)
    brief = derive_design_brief(d)
    scene_mode = scene_override if (scene_override in SCENE_MODES and scene_override != "auto") else brief["scene_mode"]
    if series_role not in POSTER_SERIES_ROLES:
        series_role = "overview"

    w_mm, h_mm = PF.PAPER_MM.get(size, PF.PAPER_MM["A2"])
    title_ko = _tx(d.get("title"), "ko") or _tx(d.get("title"), "en") or "학술행사"
    title_en = _tx(d.get("title"), "en")
    main_ko, yr_ko = split_title_and_year(title_ko)
    main_en, yr_en = split_title_and_year(title_en)
    yr = yr_ko or yr_en

    dates = d.get("dates") or {}
    s_iso, e_iso = dates.get("start") or "", dates.get("end") or ""
    if s_iso and e_iso and s_iso != e_iso:
        date_str = f"{s_iso[:4]}년 {int(s_iso[5:7])}월 {int(s_iso[8:10])}일 – {int(e_iso[5:7])}월 {int(e_iso[8:10])}일"
    elif s_iso:
        date_str = f"{s_iso[:4]}년 {int(s_iso[5:7])}월 {int(s_iso[8:10])}일" if len(s_iso) == 10 else s_iso
    else:
        date_str = _tx(dates.get("display"), "ko") or _tx(dates.get("display"), "en")

    venue = d.get("venue") or {}
    venue_str = " · ".join(x for x in [_tx(venue.get("name"), "ko"), _tx(venue.get("room"), "ko")] if x)
    if not venue_str:
        venue_str = _tx(venue.get("name"), "en") or "장소 추후 공지"

    # QR 처리: 링크가 미정이면 시험용 가짜 QR을 넣지 않는다! 신청 URL 과 안내 URL 이 다르면 목적을 명기한 2개, 같으면 1개 생성 (03·07 참조)
    qr_info = PF.resolve_poster_qrs(d)
    warns = []
    qr_cards_html = ""
    reg_u = qr_info.get("registration_url") or ""
    inf_u = qr_info.get("info_url") or ""
    if reg_u and inf_u and reg_u != inf_u:
        q1 = PF.make_qr_svg(reg_u, warns, dark="#102027")
        q2 = PF.make_qr_svg(inf_u, warns, dark="#102027")
        qr_cards_html = (
            f'<div class="qr-pair">'
            f'<div class="qr-box">{q1}<div class="qr-cap"><strong>사전등록 · REGISTER</strong><small>{html.escape(reg_u.replace("https://", "")[:32])}</small></div></div>'
            f'<div class="qr-box">{q2}<div class="qr-cap"><strong>행사 안내 · WEBSITE</strong><small>{html.escape(inf_u.replace("https://", "")[:32])}</small></div></div>'
            f'</div>'
        )
    elif inf_u or reg_u:
        u = inf_u or reg_u
        q1 = PF.make_qr_svg(u, warns, dark="#102027")
        lbl = "홈페이지 · 사전등록" if (d.get("registration") or {}).get("endpoint") or reg_u else "행사 안내 · WEBSITE"
        qr_cards_html = (
            f'<div class="qr-pair">'
            f'<div class="qr-box">{q1}<div class="qr-cap"><strong>{lbl}</strong><small>{html.escape(u.replace("https://", "").rstrip("/")[:34])}</small></div></div>'
            f'</div>'
        )

    speakers = d.get("speakers") or []
    program = d.get("program") or []
    comms = d.get("committees") or []

    # 테마 톤 설정
    is_dark_poster = scene_mode in ("ford-copperplate", "coastal-congress-horizon")
    if scene_mode == "ford-copperplate":
        bg, fg, muted, accent, rule = "#10242A", "#F4EFE4", "#B7C6C4", "#D86943", "rgba(244,239,228,0.22)"
        plate_svg = render_ford_copperplate_svg("poster", dark_ground=True)
    elif scene_mode == "coastal-congress-horizon":
        bg, fg, muted, accent, rule = "#0D1C36", "#F4F8FC", "#B4C7DC", "#7CC0F0", "rgba(244,248,252,0.22)"
        plate_svg = render_coastal_horizon_svg("poster")
    elif scene_mode in ("winter-campus-woodblock", "autumn-symposium-wash"):
        is_aut = scene_mode == "autumn-symposium-wash"
        bg, fg, muted, accent, rule = ("#F7F3EA" if is_aut else "#F5F2EA"), "#1C2428", "#535E63", ("#9E3E22" if is_aut else "#2A5468"), "rgba(28,36,40,0.20)"
        plate_svg = render_seasonal_ridge_svg("autumn" if is_aut else "winter", "poster")
    elif scene_mode == "colloquium-blueprint":
        bg, fg, muted, accent, rule = "#DCECEF", "#122328", "#445A60", "#1A5568", "rgba(18,35,40,0.22)"
        plate_svg = ""
    elif scene_mode == "custom-artwork-scene" and (d.get("hero") or {}).get("image"):
        bg, fg, muted, accent, rule = "#F5F3EE", "#182026", "#4E5861", "#1E4D6B", "rgba(24,32,38,0.20)"
        fp = brief["crops"]["focal_point"]
        fx, fy = int(round(float(fp[0]) * 100)), int(round(float(fp[1]) * 100))
        plate_svg = f'<img src="{html.escape(d["hero"]["image"])}" alt="" style="display:block;width:{w_mm}mm;height:145mm;object-fit:cover;object-position:{fx}% {fy}%;">'
    else:
        bg, fg, muted, accent, rule = "#F5F4EF", "#181817", "#555450", "#181817", "rgba(24,24,23,0.22)"
        plate_svg = ""

    # 연사·일정 조판 (08 연작 역할 지원: overview 대표 포스터 / program 상세 일정 / public-lecture 특강)
    spk_li = []
    for sp in speakers:
        nm_ko = _tx(sp.get("name"), "ko") or _tx(sp.get("name"), "en")
        nm_en = _tx(sp.get("name"), "en")
        en_s = f' <span class="en">{html.escape(nm_en)}</span>' if (lang == "both" and nm_en and nm_en != nm_ko) else ""
        aff_s = html.escape(_tx(sp.get("affiliation"), "ko") or _tx(sp.get("affiliation"), "en"))
        tp_s = _tx(sp.get("title"), "ko") or _tx(sp.get("title"), "en")
        tp_el = f' · <em>{html.escape(tp_s)}</em>' if tp_s else ""
        spk_li.append(f'<li><span class="who"><strong>{html.escape(nm_ko)}</strong>{en_s}</span><span class="aff">{aff_s}{tp_el}</span></li>')

    day_summaries = []
    for day in program:
        dl = _tx(day.get("label"), "ko") or day.get("date") or ""
        talks_in_day = [it for it in (day.get("items") or []) if (it.get("kind") or "talk") == "talk"]
        first_tm = (day.get("items") or [{}])[0].get("time") or ""
        dnote = _tx(day.get("note"), "ko")
        summary_line = f"{first_tm} 시작 · 발표·세션 {len(day.get('items') or [])}건" if first_tm else f"세션 {len(talks_in_day)}건"
        if dnote:
            summary_line += f" ({dnote})"
        summary_kw = " ".join(f'<span class="kw">{html.escape(tok)}</span>' for tok in summary_line.split())
        day_summaries.append(f'<div class="p-day"><strong>{html.escape(dl)}</strong><span>{summary_kw}</span></div>')

    comm_lines = []
    for cm in comms:
        cn = _tx(cm.get("name"), "ko") or _tx(cm.get("name"), "en")
        names = " · ".join(
            f"{_tx(m.get('name'), 'ko') or _tx(m.get('name'), 'en')}({_tx(m.get('affiliation'), 'ko') or _tx(m.get('affiliation'), 'en')})"
            for m in (cm.get("members") or []) if (_tx(m.get("name"), "ko") or _tx(m.get("name"), "en"))
        )
        if names:
            comm_lines.append(f'<div><strong>{html.escape(cn)}</strong>　{html.escape(names)}</div>')

    sponsor_names = " · ".join(_tx(s.get("name"), "ko") or _tx(s.get("name"), "en") for s in (d.get("sponsors") or []) if (_tx(s.get("name"), "ko") or _tx(s.get("name"), "en")))
    footer_org = _tx(d.get("footer"), "ko") or _tx(d.get("host"), "ko") or title_ko

    # 05(HU-SNU) 스타일은 상단 활자 + 중간 2열 명단 + 하단 전면 수채 능선으로 배치
    bottom_bleed_mode = scene_mode in ("winter-campus-woodblock", "autumn-symposium-wash")
    series_kicker = {
        "overview": _tx(d.get("kicker"), "en") or _tx(d.get("kicker"), "ko") or "ACADEMIC CONFERENCE",
        "program": "DETAILED PROGRAM & SCHEDULE",
        "public-lecture": "SPECIAL PUBLIC LECTURE",
    }[series_role]

    title_wrapped = wrap_korean_phrases_html(main_ko)
    en_sub_html = f'<p class="en-title">{html.escape(title_en)}</p>' if (lang == "both" and title_en and title_en != title_ko) else ""

    if scene_mode == "colloquium-blueprint":
        # 04·09 강연 시리즈 전용 포스터: 모눈 바탕 + 회차·인물·강연 제목 기준선 정렬 (WeasyPrint flex/grid 겹침 방지를 위해 flex 행 사용)
        slot_by_sid = {}
        for day in program:
            for it in (day.get("items") or []):
                if it.get("speaker_id"):
                    slot_by_sid[it["speaker_id"]] = f"{day.get('date') or ''} {it.get('time') or ''}".strip()
        rows_4 = []
        for idx, sp in enumerate(speakers[:6]):
            nm = _tx(sp.get("name"), "ko") or _tx(sp.get("name"), "en")
            af = _tx(sp.get("affiliation"), "ko") or _tx(sp.get("affiliation"), "en")
            tt = _tx(sp.get("title"), "ko") or _tx(sp.get("title"), "en") or f"제{idx+1}회 초청강연"
            when_s = slot_by_sid.get(sp.get("id") or "", "")
            has_p = bool(sp.get("photo") and sp.get("portrait_consent") is True)
            p_box = (
                f'<div class="bp-photo"><img src="{html.escape(sp["photo"])}" alt="{html.escape(nm)}"></div>'
                if has_p else
                f'<div class="bp-num-arc"><span>{idx+1}</span></div>'
            )
            rows_4.append(
                f'<div class="bp-row">{p_box}'
                f'<div class="bp-who"><div class="bp-ord">{idx+1}강{(" · " + html.escape(when_s)) if when_s else ""}</div><strong>{html.escape(nm)}</strong><span>{html.escape(af)}</span></div>'
                f'<div class="bp-talk">{wrap_korean_phrases_html(tt)}</div></div>'
            )
        middle_html = f'<div class="bp-ledger">{"".join(rows_4)}</div>'
        plate_band_html = ""
    elif bottom_bleed_mode:
        middle_html = f"""
        <div class="two-col-body">
          <div>
            <h2>초청 연사 · INVITED SPEAKERS</h2>
            <ul class="spk-ul">{"".join(spk_li[:14])}</ul>
          </div>
          <div>
            <h2>일정 및 위원회 · OVERVIEW</h2>
            <div class="days-box">{"".join(day_summaries)}</div>
            <div class="comms-box">{"".join(comm_lines)}</div>
          </div>
        </div>"""
        plate_band_html = f'<div class="bottom-landscape">{plate_svg}</div>'
    elif series_role == "program" and program:
        # 08 연작 포스터 2번: 세부 프로그램 전용 포스터 (4일치 세션·시간표를 2단으로 상세 조판)
        plate_band_html = f'<div class="mid-plate is-compact-band">{plate_svg}</div>' if plate_svg else ""
        prog_cols = []
        spk_by_id = {s.get("id"): s for s in speakers if isinstance(s, dict) and s.get("id")}
        for day in program[:6]:
            dl = _tx(day.get("label"), "ko") or day.get("date") or ""
            it_rows = []
            for it in (day.get("items") or [])[:8]:
                tm = html.escape(it.get("time") or "")
                tt = _tx(it.get("title"), "ko") or _tx(it.get("title"), "en")
                sp_o = spk_by_id.get(it.get("speaker_id") or "")
                who_s = f" — {_tx(sp_o.get('name'), 'ko')}({_tx(sp_o.get('affiliation'), 'ko')})" if sp_o else ""
                it_rows.append(f'<li><span class="tm">{tm}</span><span class="ds">{html.escape(tt + who_s)}</span></li>')
            prog_cols.append(f'<div class="prog-card"><h2>{html.escape(dl)}</h2><ul class="prog-detail-ul">{"".join(it_rows)}</ul></div>')
        middle_html = f'<div class="two-col-body">{"".join(prog_cols)}</div>'
    elif series_role == "public-lecture" and speakers:
        # 08 연작 포스터 3번: 시민·대중 공개특강 전용 포스터 (같은 학회 정체성과 바닥 로고축을 유지하면서 단일 강연을 크게 부각)
        plate_band_html = f'<div class="mid-plate">{plate_svg}</div>' if plate_svg else ""
        feat = next((s for s in speakers if "특강" in (_tx(s.get("title"), "ko") or "") or "public" in (_tx(s.get("title"), "en") or "").lower()), speakers[-1])
        f_nm = _tx(feat.get("name"), "ko") or _tx(feat.get("name"), "en")
        f_en = _tx(feat.get("name"), "en")
        f_af = _tx(feat.get("affiliation"), "ko") or _tx(feat.get("affiliation"), "en")
        f_tt = _tx(feat.get("title"), "ko") or _tx(feat.get("title"), "en")
        middle_html = f"""
        <div class="pub-lec-box">
          <h2>특별 공개강연 · PUBLIC LECTURE</h2>
          <div class="pub-lec-title">{wrap_korean_phrases_html(f_tt)}</div>
          <div class="pub-lec-spk"><strong>{html.escape(f_nm)}</strong> {f'<span>({html.escape(f_en)})</span>' if f_en and f_en != f_nm else ''} · {html.escape(f_af)}</div>
        </div>"""
    else:
        plate_band_html = f'<div class="mid-plate">{plate_svg}</div>' if plate_svg else ""
        if not speakers:
            # 연사 명단이 확정되지 않은 초기 원고(Case 5 등)에서는 빈 '초청 연사 (0)' 칸을 만들지 않고 일정·안내만으로 단정하게 조판
            sub_p = _tx(d.get("subtitle"), "ko") or _tx(d.get("subtitle"), "en")
            middle_html = (
                f'<div class="single-col-body">'
                + (f'<p class="lead-note">{html.escape(sub_p)}</p>' if sub_p else '')
                + (f'<h2>일정 안내 · PRELIMINARY SCHEDULE</h2><div class="days-box">{"".join(day_summaries)}</div>' if day_summaries else '')
                + (f'<div class="comms-box">{"".join(comm_lines)}</div>' if comm_lines else '')
                + '</div>'
            )
        else:
            spk_col_cls = "spk-ul two-subcol" if len(speakers) > 11 else "spk-ul"
            middle_html = f"""
            <div class="two-col-body">
              <div>
                <h2>일정 구성 · SCHEDULE</h2>
                <div class="days-box">{"".join(day_summaries)}</div>
                <div class="comms-box">{"".join(comm_lines)}</div>
              </div>
              <div>
                <h2>초청 연사 · INVITED SPEAKERS ({len(speakers)})</h2>
                <ul class="{spk_col_cls}">{"".join(spk_li)}</ul>
              </div>
            </div>"""

    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>{html.escape(title_ko)} — Poster ({html.escape(size)})</title>
<style>
  @page {{ size: {w_mm}mm {h_mm}mm; margin: 0; }}
  :root {{ --p-deep: {bg}; --p-accent: {accent}; }}
  * {{ box-sizing: border-box; }}
  html, body {{
    margin: 0; padding: 0;
    width: {w_mm}mm; height: {h_mm}mm;
    background: {bg}; color: {fg};
    font-family: "Noto Sans CJK KR", "Noto Sans KR", sans-serif;
    overflow: hidden;
    word-break: keep-all;
  }}
  .kw {{ display: inline-block; white-space: nowrap; }}
  .poster-sheet {{
    position: relative;
    width: {w_mm}mm; height: {h_mm}mm;
    display: flex; flex-direction: column; justify-content: space-between;
    padding: 24mm 25mm 20mm;
    {'background-image: linear-gradient(to right, rgba(18,35,40,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(18,35,40,0.06) 1px, transparent 1px); background-size: 9mm 9mm;' if scene_mode == 'colloquium-blueprint' else ''}
  }}
  .p-kicker {{ font-size: 11.5pt; font-weight: 700; letter-spacing: 0.07em; color: {accent}; text-transform: uppercase; margin-bottom: 5mm; }}
  h1 {{
    margin: 0;
    font-family: "Noto Serif CJK KR", "Noto Serif KR", Georgia, serif;
    font-size: { '44pt' if len(main_ko) > 16 else '54pt' };
    line-height: 1.13; letter-spacing: -0.028em; font-weight: 700;
  }}
  h1 .yr {{ font-size: 26pt; font-weight: 500; color: {accent}; margin-left: 4mm; white-space: nowrap; }}
  .en-title {{ margin: 3.5mm 0 0; font-size: 14.5pt; color: {muted}; letter-spacing: 0.015em; }}
  .p-meta-bar {{
    margin-top: 8mm; padding-top: 4.5mm; border-top: 0.55mm solid {fg};
    display: flex; justify-content: space-between; align-items: baseline; gap: 10mm;
    font-size: 13.5pt; font-variant-numeric: tabular-nums;
  }}
  .mid-plate {{ margin: 6mm -25mm; }}
  .mid-plate svg {{ display: block; width: {w_mm}mm; height: auto; }}
  .bottom-landscape {{ margin: auto -25mm 0; }}
  .bottom-landscape svg {{ display: block; width: {w_mm}mm; height: auto; max-height: 150mm; }}
  .two-col-body {{ display: grid; grid-template-columns: 1.05fr 1.1fr; gap: 14mm; z-index: 2; }}
  h2 {{
    margin: 0 0 3.5mm; font-size: 11.5pt; letter-spacing: 0.05em;
    color: {accent}; border-bottom: 0.35mm solid {rule}; padding-bottom: 1.8mm;
  }}
  .p-day {{ margin-bottom: 3mm; font-size: 11pt; line-height: 1.48; }}
  .p-day strong {{ display: block; color: {fg}; }}
  .p-day span {{ color: {muted}; font-size: 10.2pt; }}
  .comms-box {{ margin-top: 5mm; font-size: 9.8pt; line-height: 1.55; color: {muted}; }}
  .comms-box strong {{ color: {fg}; }}
  .spk-ul {{ list-style: none; margin: 0; padding: 0; display: grid; gap: 1.8mm; }}
  .spk-ul.two-subcol {{ grid-template-columns: 1fr 1fr; gap: 1.6mm 6mm; }}
  .spk-ul li {{
    display: flex; justify-content: space-between; align-items: baseline; gap: 3mm;
    font-size: 10.6pt; border-bottom: 0.2mm solid {rule}; padding-bottom: 1.1mm;
  }}
  .spk-ul .en {{ color: {muted}; font-size: 9.4pt; margin-left: 1.5mm; }}
  .spk-ul .aff {{ color: {muted}; font-size: 9.8pt; text-align: right; }}
  .spk-ul em {{ font-style: normal; color: {accent}; }}
  .p-top {{ flex-shrink: 0; }}
  .mid-plate.is-compact-band {{ max-height: 105mm; overflow: hidden; }}
  .single-col-body {{ margin: 12mm 0 auto; max-width: 310mm; }}
  .lead-note {{ font-size: 13.5pt; color: {muted}; line-height: 1.6; margin: 0 0 10mm; }}
  .prog-detail-ul {{ list-style: none; margin: 0 0 4mm; padding: 0; font-size: 9.8pt; }}
  .prog-detail-ul li {{ display: flex; gap: 3mm; padding: 1.4mm 0; border-bottom: 0.2mm solid {rule}; }}
  .prog-detail-ul .tm {{ flex: 0 0 26mm; font-weight: 700; font-variant-numeric: tabular-nums; color: {accent}; }}
  .pub-lec-box {{ margin: 6mm 0 auto; padding: 9mm 0; border-top: 0.6mm solid {rule}; border-bottom: 0.6mm solid {rule}; }}
  .pub-lec-title {{ font-family: "Noto Serif CJK KR", serif; font-size: 28pt; font-weight: 700; line-height: 1.28; margin: 4mm 0 5mm; }}
  .pub-lec-spk {{ font-size: 14pt; color: {muted}; }}
  .pub-lec-spk strong {{ color: {fg}; font-size: 16pt; }}
  /* Blueprint series rows */
  .bp-ledger {{ border-top: 0.6mm solid {fg}; margin: 10mm 0 auto; width: 100%; flex-shrink: 0; }}
  .bp-row {{ display: flex; align-items: center; gap: 8mm; padding: 7.5mm 0; border-bottom: 0.35mm solid {fg}; width: 100%; }}
  .bp-photo {{ flex: 0 0 32mm; width: 32mm; height: 38mm; overflow: hidden; border-bottom: 0.7mm solid {fg}; }}
  .bp-photo img {{ width: 100%; height: 100%; object-fit: cover; filter: grayscale(100%); }}
  .bp-num-arc {{ flex: 0 0 32mm; width: 32mm; height: 32mm; border: 0.45mm dashed {fg}; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 20pt; font-weight: 700; color: {accent}; }}
  .bp-who {{ flex: 0 0 74mm; }}
  .bp-ord {{ font-size: 10pt; font-weight: 700; color: {accent}; font-variant-numeric: tabular-nums; }}
  .bp-who strong {{ display: block; font-size: 14.5pt; margin-top: 1mm; }}
  .bp-who span {{ font-size: 10.5pt; color: {muted}; }}
  .bp-talk {{ flex: 1 1 auto; font-family: "Noto Serif CJK KR", serif; font-size: 17pt; font-weight: 700; line-height: 1.35; }}
  /* Footer & QR */
  .p-foot {{
    margin-top: 4mm; padding-top: 4mm; border-top: 0.35mm solid {rule};
    display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm; z-index: 2;
  }}
  .p-org {{ font-size: 10.2pt; color: {muted}; line-height: 1.5; }}
  .p-org strong {{ display: block; color: {fg}; font-size: 11pt; }}
  .qr-pair {{ display: flex; gap: 4mm; }}
  .qr-box {{
    display: flex; align-items: center; gap: 3.2mm;
    background: #FFFFFF; color: #102027; padding: 2.6mm 3.5mm; border-radius: 1.2mm;
    border: 0.25mm solid rgba(16,32,39,0.2);
  }}
  .qr-box svg {{ width: 23mm; height: 23mm; display: block; flex-shrink: 0; }}
  .qr-cap strong {{ display: block; font-size: 8.8pt; white-space: nowrap; }}
  .qr-cap small {{ display: block; font-size: 7.8pt; color: #4A5B62; margin-top: 0.8mm; word-break: break-all; max-width: 34mm; }}
</style>
</head>
<body>
  <div class="poster-sheet" data-layout="scene">
    <div class="p-top">
      <div class="p-kicker">{html.escape(series_kicker)}</div>
      <h1>{title_wrapped}{f'<span class="yr">{html.escape(yr)}</span>' if yr else ''}</h1>
      {en_sub_html}
      <div class="p-meta-bar">
        <strong>{html.escape(date_str)}</strong>
        <span>{html.escape(venue_str)}</span>
      </div>
    </div>

    {'' if bottom_bleed_mode else plate_band_html}
    {middle_html}
    {plate_band_html if bottom_bleed_mode else ''}

    <div class="p-foot">
      <div class="p-org">
        <strong>{html.escape(footer_org)}</strong>
        {f'<span>후원·지원: {html.escape(sponsor_names)}</span>' if sponsor_names else ''}
        {f'<div style="font-size:8.2pt;margin-top:0.8mm;">{html.escape(_tx((d.get("hero") or {}).get("credit"), "ko") or _tx((d.get("hero") or {}).get("credit"), "en"))}</div>' if (_tx((d.get("hero") or {}).get("credit"), "ko") or _tx((d.get("hero") or {}).get("credit"), "en")) else ''}
      </div>
      {qr_cards_html}
    </div>
  </div>
</body>
</html>"""


def validate_scene_design(sd, errors, warnings):
    if sd in (None, ""):
        return
    if not isinstance(sd, dict):
        errors.append("scene_design 은 객체여야 합니다")
        return
    sm = sd.get("scene_mode")
    if sm not in (None, "") and sm not in SCENE_MODES:
        errors.append(f"scene_design.scene_mode 는 {', '.join(SCENE_MODES)} 중 하나여야 합니다 → {sm!r}")
    sr = sd.get("series_role")
    if sr not in (None, "") and sr not in POSTER_SERIES_ROLES:
        errors.append(f"scene_design.series_role 는 {', '.join(POSTER_SERIES_ROLES)} 중 하나여야 합니다 → {sr!r}")
    acc = sd.get("accent")
    if acc not in (None, "") and not re.match(r"^#[0-9A-Fa-f]{6}$", str(acc)):
        errors.append(f"scene_design.accent 는 #RRGGBB 형식이어야 합니다 → {acc!r}")
    fp = sd.get("focal_point")
    if fp is not None:
        if not (isinstance(fp, list) and len(fp) == 2 and all(isinstance(v, (int, float)) and 0.0 <= float(v) <= 1.0 for v in fp)):
            errors.append("scene_design.focal_point 는 [0~1, 0~1] 숫자 쌍이어야 합니다")


def ensure_internal_design_record(raw_data, locked=None):
    """내부 원본(internal/conference.json)에 디자인 의사결정 기록(_design_record)을 저장한다. 공개 배포본에서는 자동 제거된다."""
    brief = derive_design_brief(raw_data)
    prev = raw_data.get("_design_record") if isinstance(raw_data.get("_design_record"), dict) else {}
    hero = raw_data.get("hero") or {}
    rec = {
        "scene_mode": brief["scene_mode"],
        "body_mode": brief["body_mode"],
        "why_subject_scene": brief["why_subject_scene"],
        "why_place_scene": brief["why_place_scene"],
        "artwork_hash": brief["artwork_hash"],
        "crops": brief["crops"],
        "attribution": _tx(hero.get("credit"), "ko") or _tx(hero.get("credit"), "en"),
        "locked": bool(prev.get("locked")) if locked is None else bool(locked),
    }
    raw_data["_design_record"] = rec
    return rec
