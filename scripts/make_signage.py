#!/usr/bin/env python3
"""conference-site 4.1 현장 인쇄물(무대 현수막 · 입구 환영 현수막 · 복도 세로 배너) 생성기 (scripts/make_signage.py).

7.1절 A~G 핵심 원칙:
  1. 포스터를 가로로 늘려서 현수막을 만드는 방식을 엄격히 금지한다.
     무대 뒤(6000×900mm 예시), 건물 입구(4000×900mm 예시), 복도 세로 배너(600×1800mm 예시)의
     물리 비례·시거리·가림 영역·읽기 순서에 맞춰 1:1 밀리미터(mm) 좌표계에서 각각 새로 조판한다.
  2. 홈페이지·A2 포스터·6초 GIF/MP4와 동일한 공통 정체성 레코드(editorial_engine.resolve_shared_identity)에서
     서체(명조/고딕)·연도 비례·배경/강조색·원근 창 간격(또는 정문 사선/관측 돔) 벡터 모티프·로고 순서를 참조한다.
  3. 무대 현수막은 동일 무대·가림 조건에서 비교할 수 있도록 두 안을 생성한다:
     - 무대안 A (제목 중심형): 안전영역 가로 약 70%에 공식 행사명+연도를 상단 비가림 띠에 두고 양 끝에 원근 창 벡터 모티프 배치
     - 무대안 B (비대칭형): 왼쪽 제목·날짜 정렬축 + 오른쪽 연도·원근 창 모티프 군집 (중앙 세로 단체사진 및 우측 보조 스크린 가림 위험 자동 진단·복구 지원)
  4. 교정본(PROOF · 검토용 · 발주 금지)과 발주용(PRODUCTION) 생성 경로를 완전히 분리한다.
     실측·업체 규격·방향·4종 승인·기술 검사가 모두 통과한 경우에만 별도 깨끗한 벡터 원고 PDF와 업체 전달서를 생성한다.
"""
import argparse
import base64
import copy
import html
import json
import math
import mimetypes
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import editorial_engine as EE  # noqa: E402
import photo_pipeline as PP  # noqa: E402
import signage_preflight as SP
import artwork_lifecycle as AL
import topic_illustration as TI  # noqa: E402

SERIF_STACK_SVG = "'Noto Serif CJK KR', 'Source Han Serif K', 'AppleMyungjo', 'Nanum Myeongjo', serif"
SANS_STACK_SVG = "'Noto Sans CJK KR', 'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif"
MONO_STACK_SVG = "'DejaVu Sans Mono', 'SFMono-Regular', Menlo, monospace"


def esc(val):
    return html.escape(str(val or ""), quote=True)


def estimate_text_width_mm(text, cap_height_mm, font_kind="serif"):
    """7.1.C: 안전 영역 안에서 한글·영문·숫자 글자 폭(mm)을 추정한다.
    SVG font-size(em_mm) 대비 실제 인쇄 한글 글자 높이(cap_height_mm ≈ 0.84 * em_mm)를 구분해 다룬다."""
    s = str(text or "")
    if not s:
        return 0.0
    em_mm = float(cap_height_mm) / 0.84
    serif_factor = 1.02 if font_kind == "serif" else 0.98
    total_em = 0.0
    for ch in s:
        cp = ord(ch)
        if ch == " ":
            total_em += 0.33
        elif 0xAC00 <= cp <= 0xD7A3 or 0x4E00 <= cp <= 0x9FFF or 0x3130 <= cp <= 0x318F:
            total_em += 1.00 * serif_factor
        elif ch in "·|—–/()[]":
            total_em += 0.48
        elif ch.isdigit():
            total_em += 0.58
        elif "A" <= ch <= "Z":
            total_em += 0.67 * serif_factor
        else:
            total_em += 0.53 * serif_factor
    return round(total_em * em_mm, 2)


def cap_mm_to_em_mm(cap_height_mm):
    """실제 인쇄 글자 높이(mm) → SVG/CSS font-size(em mm) 환산."""
    return round(float(cap_height_mm) / 0.84, 3)


def em_mm_to_doc_pt(em_mm, scale_denominator):
    """1:1 물리 em(mm) → 축척 문서(1:scale) 위의 캔버스 pt 수치 환산 (1mm = 72/25.4 pt)."""
    doc_mm = float(em_mm) / float(scale_denominator or 10)
    return round(doc_mm * (72.0 / 25.4), 2)


def split_semantic_korean_lines(text, protected_tokens=None):
    """7.1.C: '정수론', '학회', '101호' 등 보호 어절이 중간에서 끊어지지 않도록 의미 단위 두 줄로 나눈다."""
    s = re.sub(r"\s+", " ", str(text or "").strip())
    if not s:
        return [""]
    words = s.split(" ")
    if len(words) >= 2:
        best_idx = 1
        best_diff = 1e9
        for i in range(1, len(words)):
            l1 = " ".join(words[:i])
            l2 = " ".join(words[i:])
            diff = abs(len(l1) - len(l2))
            if diff < best_diff:
                best_diff = diff
                best_idx = i
        return [" ".join(words[:best_idx]), " ".join(words[best_idx:])]

    # 띄어쓰기가 없는 단일 장문일 때 보호 토큰 경계를 피해 분할
    prot = list(protected_tokens or ["정수론", "학회", "101호", "201호", "상산수리과학관", "서울대학교"])
    mid = len(s) // 2
    forbidden_cuts = set()
    for tok in prot:
        start = 0
        while tok and True:
            pos = s.find(tok, start)
            if pos < 0:
                break
            for cut in range(pos + 1, pos + len(tok)):
                forbidden_cuts.add(cut)
            start = pos + 1
    candidates = [c for c in range(2, len(s) - 1) if c not in forbidden_cuts]
    if not candidates:
        return [s]
    cut = min(candidates, key=lambda c: abs(c - mid))
    return [s[:cut], s[cut:]]


def extract_room_callout(data, lang="ko"):
    """건물·층·호실 목적지 표기를 공식 데이터에서 정확히 추출한다(임의 추정 도보 시간 기재 금지)."""
    v = (data or {}).get("venue") or {}
    v_name = EE.tx(v.get("name"), lang)
    v_room = EE.tx(v.get("room"), lang)
    if not v_room:
        return {"headline": v_name or "행사장 미정", "sub": "", "reg_desk": "등록처 현장 안내"}

    # 예: "129동(상산수리과학관) 101호" -> headline="129동 101호", sub="상산수리과학관"
    m = re.match(r"^(\S+?동)\(([^)]+)\)\s*(.+)$", v_room.strip())
    if m and lang == "ko":
        dong, bldg_alias, room_no = m.group(1), m.group(2), m.group(3)
        return {
            "headline": f"{dong} {room_no}",
            "sub": f"{v_name} {bldg_alias}".strip(),
            "reg_desk": f"등록 · 안내  {room_no} 앞 로비",
        }
    return {
        "headline": v_room,
        "sub": v_name,
        "reg_desk": f"등록 · 안내  {v_room} 앞" if lang == "ko" else f"Registration · Outside {v_room}",
    }


def build_default_signage_items(data):
    """7.1.B & D: 실측 전 행사 데이터로부터 무대(A/B 비교 가능), 건물 입구 환영형, 복도 세로형(등록처·발표장 분리) 기본 세트를 생성한다."""
    room_info = extract_room_callout(data, "ko")
    return [
        {
            "id": "stage-01",
            "role": "stage",
            "variant": "A",
            "locationLabel": {"ko": f"강연장 무대 뒤 ({room_info['headline']})", "en": "Main Auditorium Stage Backdrop"},
            "eventRef": "current",
            "identityRef": "approved",
            "sizeMm": [6000, 900],
            "sizeSource": "example",
            "copies": 1,
            "viewDistanceM": 12.0,
            "face": "front",
            "direction": None,
            "occlusionMm": [
                {"id": "podium", "label": "연단 상단 가림(모의 추정)", "critical": True, "rect": [360, 560, 760, 340]},
                {"id": "group-heads", "label": "단체촬영 인물 머리선(모의 추정)", "critical": True, "rect": [1100, 585, 3800, 315]},
                {"id": "aux-screen", "label": "우측 보조 스크린 하강 가능 구역(모의 참조)", "critical": False, "rect": [4680, 70, 1120, 490]},
            ],
            "occlusionChecked": False,
            "vendor": {
                "scaleDenominator": None,
                "bleedMm": None,
                "safeInsetMm": None,
                "finishing": None,
                "finishingForbidMm": None,
                "minEffectivePpi": None,
                "colorProfile": None,
                "format": None,
            },
            "approval": {"content": False, "rights": False, "venue": False, "proof": False, "approvedHash": None},
        },
        {
            "id": "entrance-01",
            "role": "entrance",
            "variant": "A",
            "locationLabel": {"ko": "건물 입구 환영 현수막", "en": "Building Entrance Welcome Banner"},
            "eventRef": "current",
            "identityRef": "approved",
            "sizeMm": [4000, 900],
            "sizeSource": "example",
            "copies": 1,
            "viewDistanceM": 8.0,
            "face": "front",
            "direction": None,
            "occlusionMm": [],
            "occlusionChecked": False,
            "vendor": {
                "scaleDenominator": None,
                "bleedMm": None,
                "safeInsetMm": None,
                "finishing": None,
                "finishingForbidMm": None,
                "minEffectivePpi": None,
                "colorProfile": None,
                "format": None,
            },
            "approval": {"content": False, "rights": False, "venue": False, "proof": False, "approvedHash": None},
        },
        {
            "id": "corridor-reg-01",
            "role": "corridor",
            "purpose": "registration",
            "variant": "A",
            "locationLabel": {"ko": "1층 로비 → 등록처 안내 세로 배너", "en": "Corridor Stand Banner — Registration Desk"},
            "eventRef": "current",
            "identityRef": "approved",
            "sizeMm": [600, 1800],
            "sizeSource": "example",
            "copies": 1,
            "viewDistanceM": 3.5,
            "face": "front",
            "direction": "straight",
            "directionNote": "예시 방향(현장 동선 확인 전 발주 잠금)",
            "occlusionMm": [
                {"id": "stand-base", "label": "하단 거치대 가림 영역", "rect": [0, 1560, 600, 240]},
            ],
            "occlusionChecked": False,
            "vendor": {
                "scaleDenominator": None,
                "bleedMm": None,
                "safeInsetMm": None,
                "finishing": None,
                "finishingForbidMm": [40, 25, 240, 25],
                "minEffectivePpi": None,
                "colorProfile": None,
                "format": None,
            },
            "approval": {"content": False, "rights": False, "venue": False, "proof": False, "approvedHash": None},
        },
        {
            "id": "corridor-hall-01",
            "role": "corridor",
            "purpose": "lecture_hall",
            "variant": "A",
            "locationLabel": {"ko": f"복도 분기점 → 강연장({room_info['headline']}) 안내 세로 배너", "en": "Corridor Stand Banner — Main Lecture Hall"},
            "eventRef": "current",
            "identityRef": "approved",
            "sizeMm": [600, 1800],
            "sizeSource": "example",
            "copies": 1,
            "viewDistanceM": 3.5,
            "face": "front",
            "direction": "right",
            "directionNote": "예시 방향(현장 동선 확인 전 발주 잠금)",
            "occlusionMm": [
                {"id": "stand-base", "label": "하단 거치대 가림 영역", "rect": [0, 1560, 600, 240]},
            ],
            "occlusionChecked": False,
            "vendor": {
                "scaleDenominator": None,
                "bleedMm": None,
                "safeInsetMm": None,
                "finishing": None,
                "finishingForbidMm": [40, 25, 240, 25],
                "minEffectivePpi": None,
                "colorProfile": None,
                "format": None,
            },
            "approval": {"content": False, "rights": False, "venue": False, "proof": False, "approvedHash": None},
        },
    ]


def _resolve_item_dimensions_mm(item):
    role = str(item.get("role") or "stage")
    defaults = SP.EXAMPLE_DEFAULTS_BY_ROLE.get(role, SP.EXAMPLE_DEFAULTS_BY_ROLE["stage"])
    errors = []
    displays = []

    if item.get("sizeInput"):
        pw = SP.parse_length_to_mm(item["sizeInput"][0])
        ph = SP.parse_length_to_mm(item["sizeInput"][1])
        if not pw["ok"]:
            errors.append(pw["error"])
        if not ph["ok"]:
            errors.append(ph["error"])
        w_mm = pw["mm"] if pw["ok"] else defaults["sizeMm"][0]
        h_mm = ph["mm"] if ph["ok"] else defaults["sizeMm"][1]
        displays = [pw.get("display") or f"{w_mm:g} mm", ph.get("display") or f"{h_mm:g} mm"]
    elif item.get("sizeMm"):
        pw = SP.parse_length_to_mm(item["sizeMm"][0], explicit_unit="mm")
        ph = SP.parse_length_to_mm(item["sizeMm"][1], explicit_unit="mm")
        if not pw["ok"]:
            errors.append(pw["error"])
        if not ph["ok"]:
            errors.append(ph["error"])
        w_mm = pw["mm"] if pw["ok"] else defaults["sizeMm"][0]
        h_mm = ph["mm"] if ph["ok"] else defaults["sizeMm"][1]
        displays = [pw.get("display") or f"{w_mm:g} mm", ph.get("display") or f"{h_mm:g} mm"]
    else:
        w_mm, h_mm = defaults["sizeMm"]
        displays = [f"{w_mm:g} mm", f"{h_mm:g} mm"]

    return w_mm, h_mm, displays, errors


def _load_logo_data_uri(site_dir, rel_path):
    if not site_dir or not rel_path:
        return None
    p = Path(site_dir) / str(rel_path)
    if not p.is_file() or p.is_symlink():
        return None
    mime = mimetypes.guess_type(p.name)[0] or "image/png"
    b64 = base64.b64encode(p.read_bytes()).decode("ascii")
    w, h = PP.read_any_image_dimensions(p.read_bytes())
    return {"uri": f"data:{mime};base64,{b64}", "px": [w or 320, h or 80]}


def _render_vector_motif_svg(ident, x_mm, y_mm, w_mm, h_mm, side="left", accent_allowed=True, dark_bg=False):
    """7.1.C: B02의 원근 창 간격(또는 정문 사선 / 관측 돔 / 원장 기준선)을 순수 벡터로 그린다.
    강조색은 행사 전체 규칙에 따라 단 하나의 창(또는 단일 사선)에만 사용한다."""
    fam = ident["motif_family"]
    acc = ident["colors"]["print_accent"] if dark_bg else ident["colors"]["accent"]
    base_col = "#E6E1D5" if dark_bg else "#232832"
    frame_col = "#343D4E" if dark_bg else "#D5CFC3"

    if w_mm <= 8 or h_mm <= 8:
        return ""

    if fam in ("orbital-limb-horizon", "performance-ribbon-notation", "mathematical-modular-plate", "editorial-synthesis-plate"):
        ipal = ((ident.get("illustration_scope") or {}).get("palette")) or {}
        return TI.render_signage_extracted_motif_svg(
            fam,
            ipal,
            x_mm,
            y_mm,
            w_mm,
            h_mm,
            side=side,
            dark_bg=dark_bg,
        )

    if fam == "gate-diagonal":
        y_a = y_mm + h_mm * (0.76 if side == "left" else 0.34)
        y_b = y_mm + h_mm * (0.34 if side == "left" else 0.76)
        stroke = acc if accent_allowed else "#7D8594"
        return (
            f'<g class="motif-gate-diagonal">'
            f'<polygon points="{x_mm:.2f},{y_mm+h_mm:.2f} {x_mm:.2f},{y_a:.2f} {x_mm+w_mm:.2f},{y_b:.2f} {x_mm+w_mm:.2f},{y_mm+h_mm:.2f}" '
            f'fill="{stroke}" fill-opacity="0.16"/>'
            f'<line x1="{x_mm:.2f}" y1="{y_a:.2f}" x2="{x_mm+w_mm:.2f}" y2="{y_b:.2f}" stroke="{stroke}" stroke-width="{max(2.2, h_mm*0.012):.2f}"/>'
            f"</g>"
        )

    if fam == "dome-horizon":
        cx = x_mm + w_mm * 0.5
        cy = y_mm + h_mm * 0.88
        r = min(w_mm * 0.42, h_mm * 0.42)
        return (
            f'<g class="motif-dome">'
            f'<path d="M {cx-r:.2f} {cy:.2f} A {r:.2f} {r:.2f} 0 0 1 {cx+r:.2f} {cy:.2f} Z" fill="none" stroke="{acc if accent_allowed else base_col}" stroke-width="{max(2.0, h_mm*0.01):.2f}"/>'
            f'<line x1="{x_mm:.2f}" y1="{cy:.2f}" x2="{x_mm+w_mm:.2f}" y2="{cy:.2f}" stroke="{frame_col}" stroke-width="1.8"/>'
            f"</g>"
        )

    # 기본값: window-perspective (B02 원근 창 간격 벡터 모티프) 또는 ledger-spine
    panes = ident["vector_motif"]["left_panes" if side == "left" else "right_panes"]
    rects = []
    for p in panes:
        px = x_mm + w_mm * p["x_norm"]
        pw = max(4.0, w_mm * p["w_norm"])
        is_lit = bool(p["is_lit"] and accent_allowed)
        fill = acc if is_lit else base_col
        op = "0.92" if is_lit else ("0.24" if dark_bg else "0.14")
        rects.append(
            f'<rect x="{px:.2f}" y="{y_mm:.2f}" width="{pw:.2f}" height="{h_mm:.2f}" fill="{fill}" fill-opacity="{op}"/>'
        )
    return f'<g class="motif-window-perspective">{"".join(rects)}</g>'


def layout_signage_item(data, item, site_dir=None, variant_override=None, auto_relocate=True):
    """7.1절 매체별 1:1 물리 밀리미터(mm) 조판 및 조판 실패 4단계 복구·사전검증을 수행한다."""
    d = data or {}
    it = copy.deepcopy(item or {})
    if variant_override:
        it["variant"] = variant_override

    ident = EE.resolve_shared_identity(d)
    role = str(it.get("role") or "stage")
    variant = str(it.get("variant") or "A").upper()
    w_mm, h_mm, dim_displays, dim_errors = _resolve_item_dimensions_mm(it)
    it["sizeMm"] = [w_mm, h_mm]

    vendor = it.get("vendor") if isinstance(it.get("vendor"), dict) else {}
    role_def = SP.EXAMPLE_DEFAULTS_BY_ROLE.get(role, SP.EXAMPLE_DEFAULTS_BY_ROLE["stage"])
    scale_denom = int(vendor.get("scaleDenominator") or role_def["defaultScale"])
    boxes = SP.compute_scaled_document_boxes([w_mm, h_mm], scale_denominator=scale_denom, bleed_mm=vendor.get("bleedMm"))

    # 기본 안전 여백(업체 미회신 시 보수적 교정 기준값 사용하되 vendor.safeInsetMm 자체는 None으로 보존)
    default_safe = (
        [max(55.0, h_mm * 0.09), max(140.0, w_mm * 0.032), max(65.0, h_mm * 0.10), max(140.0, w_mm * 0.032)]
        if role in ("stage", "entrance")
        else [75.0, 42.0, 90.0, 42.0]
    )
    safe_4 = SP.normalize_four_edges_mm(vendor.get("safeInsetMm"), allow_none=True) or default_safe
    default_forbid = [0.0, 0.0, 240.0, 0.0] if role == "corridor" else [0.0, 0.0, 0.0, 0.0]
    forbid_4 = SP.normalize_four_edges_mm(vendor.get("finishingForbidMm"), allow_none=True) or default_forbid
    zones = SP.compute_effective_clear_zone([w_mm, h_mm], safe_inset_mm=safe_4, finishing_forbid_mm=(forbid_4 if auto_relocate else [0.0, 0.0, 0.0, 0.0]))
    cx, cy, cw, ch = zones["clear_rect_mm"]

    tech_errors = list(dim_errors)
    tech_warnings = SP.check_orientation_sanity(role, w_mm, h_mm)
    recovery_log = []

    # 사진이 강제로 배치된 경우 유효 PPI 정직 계산 (7.1.E & G-5)
    photo_ppi_report = None
    forced_photo = it.get("photoPlacement")  # 예: {"widthMm": 6000, "heightMm": 900, "origPx": [2048, 1366], "crop": [0,0,1,1]}
    if isinstance(forced_photo, dict):
        px_wh = forced_photo.get("origPx") or [0, 0]
        if (not px_wh[0]) and site_dir and ident["photo_scope"]["hero_image"]:
            p_cand = Path(site_dir) / ident["photo_scope"]["hero_image"]
            if p_cand.is_file():
                w_p, h_p = PP.read_any_image_dimensions(p_cand.read_bytes())
                px_wh = [w_p or 2048, h_p or 1366]
        min_ppi = vendor.get("minEffectivePpi") or 100.0
        photo_ppi_report = SP.compute_signage_effective_ppi(
            px_wh[0] or 2048,
            px_wh[1] or 1366,
            forced_photo.get("crop") or [0.0, 0.0, 1.0, 1.0],
            float(forced_photo.get("widthMm") or w_mm),
            float(forced_photo.get("heightMm") or h_mm),
            min_required_ppi=min_ppi,
        )
        if not photo_ppi_report["ok"]:
            if forced_photo.get("allowVectorFallback", False):
                tech_warnings.append(photo_ppi_report["summary_ko"] + " → 벡터 창·사선 모티프로 자동 전환함")
                recovery_log.append("전폭 사진 유효 PPI 미달로 원근 창 간격 벡터 모티프로 대체")
            else:
                tech_errors.append(photo_ppi_report["summary_ko"])

    # 색상: 무대 조명 보정값 vs 입구/복도 주간 고대비 밝은 바탕 우선 (7.1.C)
    is_dark_stage = (ident["motif_family"] == "gate-diagonal" and role == "stage" and variant == "A")
    bg_hex = ident["colors"]["print_stage_bg"] if is_dark_stage else ident["colors"]["print_stage_bg" if role == "stage" else "screen_bg"]
    if ident["motif_family"] == "gate-diagonal" and role in ("entrance", "corridor"):
        # 7.1.C 예시 II: 입구와 복도는 밝은 바탕에 짙은 글자를 먼저 시험한다
        bg_hex = "#F6F4EF"
    ink_hex = "#F7F4EC" if is_dark_stage else "#141619"
    muted_hex = "#C8C4BA" if is_dark_stage else "#4A4E57"
    rule_hex = "#343D4F" if is_dark_stage else "#CFCAC0"
    strong_rule_hex = "#EAE6DC" if is_dark_stage else "#181A1E"
    accent_hex = ident["colors"]["print_accent"] if is_dark_stage else ident["colors"]["accent"]

    title_font_kind = ident["typography"]["title_font"]
    title_family = SERIF_STACK_SVG if title_font_kind == "serif" else SANS_STACK_SVG
    protected_tokens = ident["typography"]["protected_tokens_ko"]

    t_main_ko = ident["title"]["main_ko"] or ident["title"]["ko"]
    t_year = ident["title"]["year"]
    t_en = ident["title"]["en"] if ident["title"]["has_confirmed_en"] else ""
    if not ident["title"]["has_confirmed_en"]:
        recovery_log.append("영문 공식명 미확정 → 임의 번역 없이 생략하고 확인 항목으로 기록")

    short_dates = EE._short_date_code(d) or EE.tx(EE._date_summary_obj(d), "ko")
    room_info = extract_room_callout(d, "ko")
    venue_inline = EE.tx(EE._venue_inline_obj(d), "ko")
    host_ko = EE.tx(d.get("host"), "ko") or EE.tx(d.get("organizer"), "ko")
    org_ko = EE.tx(d.get("organizer"), "ko")

    # 로고 수집 및 과밀(예: 8개 이상) 검사 (7.1.B & G-4)
    logos_meta = []
    for sp in ident["logos"]:
        l_loaded = _load_logo_data_uri(site_dir, sp["logo"])
        logos_meta.append({
            "name": sp["name_ko"] or sp["name_en"],
            "logo_path": sp["logo"],
            "data": l_loaded,
        })
    separate_sponsor_board = False
    max_inline_logos = 4 if role == "stage" else (3 if role == "entrance" else 2)
    if len(logos_meta) > max_inline_logos:
        separate_sponsor_board = True
        tech_errors.append(
            f"후원/참여 기관 로고 {len(logos_meta)}개를 현수막 1장에 왜곡 없이 배치할 최소 여백·높이가 부족합니다 — "
            f"임의 삭제·가로 압축 대신 '별도 후원 기관 안내판(600×1800mm)' 병행 제작을 제안하며 주최 측 승인 전 발주를 보류합니다."
        )
        recovery_log.append(f"로고 {len(logos_meta)}개 과밀 감지 → 로고 왜곡/삭제 금지, 별도 후원 안내판 분리 제안 및 인쇄 보류")

    # 현장 가림 영역(연단·인물 머리선 등)을 고려한 유효 상단 비가림 높이 계산
    occlusions = it.get("occlusionMm") or []
    bottom_occ_top_y = h_mm - zones["effective_edges_mm"][2]
    right_occ_left_x = w_mm - zones["effective_edges_mm"][1]
    if auto_relocate:
        for occ in occlusions:
            if not isinstance(occ, dict) or not occ.get("rect"):
                continue
            if not occ.get("critical", True):
                continue
            ox, oy, ow, oh = [float(v) for v in occ["rect"]]
            # 하단 절반에 걸치는 광폭 가림(연단·인물 머리선 등)이면 중요 텍스트를 그 위로 올린다
            if oy >= h_mm * 0.42 and ow >= w_mm * 0.10:
                bottom_occ_top_y = min(bottom_occ_top_y, oy - 24.0)
            # 우측 가장자리 가림(아일릿·보조 스크린 등)이면 우측 안전 한계를 당긴다
            if ox >= w_mm * 0.72 and oh >= h_mm * 0.45:
                right_occ_left_x = min(right_occ_left_x, ox - 32.0)

    avail_clear_x0 = cx
    avail_clear_x1 = min(cx + cw, right_occ_left_x)
    avail_clear_w = max(120.0, avail_clear_x1 - avail_clear_x0)
    avail_clear_y0 = cy
    avail_clear_y1 = max(cy + h_mm * 0.26, bottom_occ_top_y)
    avail_clear_h = max(80.0, avail_clear_y1 - avail_clear_y0)

    svg_parts = []
    placed_elements = []
    typography_metrics = {}
    group_photo_audit = {}

    # =========================================================================
    # 매체 1: 강연장 무대 뒤 가로 현수막 (role == "stage", 예: 6000×900mm, 4500×600mm)
    # =========================================================================
    if role == "stage":
        view_dist = float(it.get("viewDistanceM") or 12.0)
        min_title_cap_mm = max(56.0, min(h_mm * 0.13, view_dist * 6.5))

        # 단체사진 중앙 세로/4:5 크롭 범위 (전체 폭의 중앙 54%: x = 23% ~ 77%)
        center_crop_x0 = w_mm * 0.23
        center_crop_x1 = w_mm * 0.77

        # 무대안 B에서 연도가 중앙 단체사진 크롭 밖으로 잘리고 autoRecoverYear 옵션이 켜진 경우 복구
        effective_variant = variant
        if variant == "B" and bool(it.get("recoverYearIfCropped")):
            effective_variant = "A"
            recovery_log.append("무대안 B의 오른쪽 연도('2027')가 중앙 단체사진 크롭 영역 밖으로 벗어나 제목 옆 기준선으로 복귀(중복 표기 없음)")

        if effective_variant == "A":
            # --- 무대안 A: 제목 중심형 (안전 영역 가로 약 70% 제목+연도 배정, 양 끝 원근 창 벡터 모티프) ---
            motif_share = 0.115
            # 6000×900mm 기준 안전영역 높이(약 455mm) 안에서 12m 원거리 가독성 최우선 대형 제목(약 218mm)
            target_cap_mm = min(h_mm * 0.242, avail_clear_h * 0.44)
            title_lines = [t_main_ko]
            show_en_inline = bool(t_en)
            track_em = 0.045  # 명조 대형 현수막 자간 여유로 안전영역 약 65~70% 점유 및 원거리 획 뭉침 방지

            year_gap_mm = target_cap_mm * 0.44 if t_year else 0.0
            for step in range(4):
                motif_w = avail_clear_w * motif_share
                text_band_w = avail_clear_w - (motif_w * 2 + 110.0)
                main_w = max(estimate_text_width_mm(ln, target_cap_mm, title_font_kind) * (1.0 + track_em) for ln in title_lines)
                yr_w = estimate_text_width_mm(t_year, target_cap_mm * 0.76, title_font_kind) if (t_year and len(title_lines) == 1) else 0.0
                needed_w = main_w + yr_w + year_gap_mm
                if needed_w <= text_band_w:
                    break
                if step == 0:
                    motif_share = 0.055
                    track_em = 0.015
                    recovery_log.append("1단계 복구: 양 끝 창 모티프 점유 폭을 11.5%→5.5%로 축소해 제목 안전 폭 확보")
                elif step == 1 and len(t_main_ko) >= 14:
                    title_lines = split_semantic_korean_lines(t_main_ko, protected_tokens)
                    target_cap_mm = min(target_cap_mm, avail_clear_h * 0.26)
                    recovery_log.append(f"2·3단계 복구: 보호 어절을 유지한 의미 단위 2줄 조판({' / '.join(title_lines)})")
                else:
                    scale_ratio = max(min_title_cap_mm / max(1.0, target_cap_mm), text_band_w / max(1.0, needed_w) * 0.95)
                    target_cap_mm = max(min_title_cap_mm, round(target_cap_mm * scale_ratio, 1))
                    recovery_log.append(f"4단계 복구: 가로 장평 압축 없이 글자 인쇄 높이를 {target_cap_mm:.1f}mm로 비례 조정")

            motif_w = avail_clear_w * motif_share
            motif_h = min(avail_clear_h * 0.90, h_mm * 0.56)
            motif_y = avail_clear_y0 + 6.0

            if motif_w >= 45.0:
                svg_parts.append(_render_vector_motif_svg(ident, avail_clear_x0, motif_y, motif_w, motif_h, side="left", accent_allowed=True, dark_bg=is_dark_stage))
                svg_parts.append(_render_vector_motif_svg(ident, avail_clear_x1 - motif_w, motif_y, motif_w, motif_h, side="right", accent_allowed=False, dark_bg=is_dark_stage))

            em_title = cap_mm_to_em_mm(target_cap_mm)
            yr_cap_mm = round(target_cap_mm * 0.76, 2)
            em_year = cap_mm_to_em_mm(yr_cap_mm)

            center_x = (avail_clear_x0 + avail_clear_x1) * 0.5
            if len(title_lines) == 1:
                main_w = estimate_text_width_mm(title_lines[0], target_cap_mm, title_font_kind) * (1.0 + track_em)
                yr_w = estimate_text_width_mm(t_year, yr_cap_mm, title_font_kind) if t_year else 0.0
                tot_w = main_w + (yr_w + target_cap_mm * 0.44 if t_year else 0.0)
                start_x = max(avail_clear_x0 + motif_w + 30.0, center_x - tot_w * 0.5)
                base_y = avail_clear_y0 + target_cap_mm * 0.96
                svg_parts.append(
                    f'<text x="{start_x:.2f}" y="{base_y:.2f}" font-family="{title_family}" font-weight="700" '
                    f'letter-spacing="{em_title * track_em:.2f}" font-size="{em_title:.2f}" fill="{ink_hex}">{esc(title_lines[0])}</text>'
                )
                if t_year:
                    yr_x = start_x + main_w + target_cap_mm * 0.44
                    svg_parts.append(
                        f'<text x="{yr_x:.2f}" y="{base_y:.2f}" font-family="{title_family}" font-weight="700" '
                        f'font-size="{em_year:.2f}" fill="{accent_hex}">{esc(t_year)}</text>'
                    )
                title_bbox = [round(start_x, 1), round(base_y - target_cap_mm * 0.94, 1), round(min(tot_w, avail_clear_w), 1), round(target_cap_mm * 1.14, 1)]
                after_title_y = base_y
            else:
                base_y1 = avail_clear_y0 + target_cap_mm * 0.96
                base_y2 = base_y1 + target_cap_mm * 1.28
                max_lw = 0.0
                for idx_l, ln in enumerate(title_lines[:2]):
                    disp_ln = f"{ln} {t_year}".strip() if (idx_l == len(title_lines[:2]) - 1 and t_year) else ln
                    lw = estimate_text_width_mm(disp_ln, target_cap_mm, title_font_kind)
                    max_lw = max(max_lw, lw)
                    by = base_y1 if idx_l == 0 else base_y2
                    svg_parts.append(
                        f'<text x="{center_x:.2f}" y="{by:.2f}" text-anchor="middle" font-family="{title_family}" font-weight="700" '
                        f'font-size="{em_title:.2f}" fill="{ink_hex}">{esc(disp_ln)}</text>'
                    )
                title_bbox = [round(center_x - max_lw * 0.5, 1), round(base_y1 - target_cap_mm * 0.94, 1), round(max_lw, 1), round((base_y2 - base_y1) + target_cap_mm * 1.14, 1)]
                after_title_y = base_y2

            placed_elements.append({"id": "title-and-year", "label": "공식 행사명 및 연도", "critical": True, "rect": title_bbox})

            # 한글 명조 하단 돌출부(descender ~0.22em) 아래 충분한 호흡 공간 확보 후 영문 공식명 배치
            cur_y = after_title_y + target_cap_mm * 0.24
            if show_en_inline and (avail_clear_y1 - cur_y) >= h_mm * 0.15:
                en_cap = max(26.0, min(42.0, target_cap_mm * 0.19))
                en_em = cap_mm_to_em_mm(en_cap)
                cur_y += en_cap * 1.32
                svg_parts.append(
                    f'<text x="{center_x:.2f}" y="{cur_y:.2f}" text-anchor="middle" font-family="{SANS_STACK_SVG}" '
                    f'font-weight="500" letter-spacing="0.8" font-size="{en_em:.2f}" fill="{muted_hex}">{esc(t_en)}</text>'
                )

            # 구분 기준선 + 1행 일시·장소·기관(12m 원거리용 46~50mm 인쇄 글자 높이 + 후원 로고)
            rule_y = min(avail_clear_y1 - h_mm * 0.095, cur_y + h_mm * 0.036)
            band_x0 = avail_clear_x0 + motif_w + 36.0
            band_x1 = avail_clear_x1 - motif_w - 36.0
            svg_parts.append(f'<line x1="{band_x0:.2f}" y1="{rule_y:.2f}" x2="{band_x1:.2f}" y2="{rule_y:.2f}" stroke="{rule_hex}" stroke-width="{max(1.8, h_mm*0.0024):.2f}"/>')

            meta_cap = max(28.0, min(48.0, h_mm * 0.052))
            meta_em = cap_mm_to_em_mm(meta_cap)
            meta_y = min(avail_clear_y1 - 8.0, rule_y + meta_cap * 1.38)
            org_parts = [x for x in (f"주최 {host_ko}" if host_ko else "", ("후원 " + " · ".join(l["name"] for l in logos_meta[:3])) if (logos_meta and not separate_sponsor_board) else "") if x]
            meta_str = "   ·   ".join(x for x in (short_dates, venue_inline, " · ".join(org_parts)) if x)
            meta_w = estimate_text_width_mm(meta_str, meta_cap, "sans")
            if meta_w > (band_x1 - band_x0):
                meta_cap = max(22.0, meta_cap * ((band_x1 - band_x0) / max(1.0, meta_w)) * 0.95)
                meta_em = cap_mm_to_em_mm(meta_cap)
                meta_w = estimate_text_width_mm(meta_str, meta_cap, "sans")
            svg_parts.append(
                f'<text x="{center_x:.2f}" y="{meta_y:.2f}" text-anchor="middle" font-family="{SANS_STACK_SVG}" '
                f'font-weight="600" font-size="{meta_em:.2f}" fill="{ink_hex}">{esc(meta_str)}</text>'
            )
            placed_elements.append({
                "id": "meta-and-host",
                "label": "일시·장소·주최 표기",
                "critical": True,
                "rect": [round(center_x - min(meta_w, band_x1 - band_x0) * 0.5, 1), round(meta_y - meta_cap, 1), round(min(meta_w, band_x1 - band_x0), 1), round(meta_cap * 1.18, 1)],
            })

            survives_center_crop = (title_bbox[0] >= center_crop_x0 - 260.0) and ((title_bbox[0] + title_bbox[2]) <= center_crop_x1 + 260.0)
            group_photo_audit = {
                "variant": "A",
                "full_horizontal_legible": True,
                "center_vertical_crop_range_mm": [round(center_crop_x0, 1), round(center_crop_x1, 1)],
                "title_and_year_survive_center_crop": survives_center_crop,
                "above_standing_heads_y_mm": round(meta_y, 1),
                "note_ko": "제목과 연도('2027')가 중앙 상단 비가림 영역에 함께 모여 있어 가로 전체 단체사진·중앙 세로 크롭·연단/인물 가림 조건 모두에서 온전히 보존됨",
            }
            typography_metrics = {
                "title_printed_cap_height_mm": round(target_cap_mm, 1),
                "title_canvas_doc_pt": em_mm_to_doc_pt(em_title, scale_denom),
                "year_printed_cap_height_mm": yr_cap_mm,
                "meta_printed_cap_height_mm": round(meta_cap, 1),
                "meta_canvas_doc_pt": em_mm_to_doc_pt(meta_em, scale_denom),
                "title_line_count": len(title_lines),
            }

        else:
            # --- 무대안 B: 비대칭형 (왼쪽 제목·영문·날짜 한 축 정렬 + 오른쪽 연도·원근 창 세로 면 군집, '2027' 중복 표기 금지) ---
            left_x = avail_clear_x0 + 46.0
            right_cluster_w = avail_clear_w * 0.27
            left_zone_w = avail_clear_w - right_cluster_w - 130.0

            target_cap_mm = min(h_mm * 0.232, avail_clear_h * 0.43)
            title_lines = [t_main_ko]
            if estimate_text_width_mm(t_main_ko, target_cap_mm, title_font_kind) * 1.03 > left_zone_w:
                if len(t_main_ko) >= 13:
                    title_lines = split_semantic_korean_lines(t_main_ko, protected_tokens)
                    target_cap_mm = min(target_cap_mm, avail_clear_h * 0.25)
                else:
                    ratio = left_zone_w / max(1.0, estimate_text_width_mm(t_main_ko, target_cap_mm, title_font_kind) * 1.03)
                    target_cap_mm = max(min_title_cap_mm, round(target_cap_mm * ratio * 0.95, 1))

            em_title = cap_mm_to_em_mm(target_cap_mm)
            bar_h = min(avail_clear_h * 0.88, h_mm * 0.54)
            svg_parts.append(f'<rect x="{avail_clear_x0:.2f}" y="{avail_clear_y0 + 6.0:.2f}" width="14" height="{bar_h:.2f}" fill="{accent_hex}"/>')

            by = avail_clear_y0 + target_cap_mm * 0.96
            max_lw = 0.0
            for ln in title_lines[:2]:
                lw = estimate_text_width_mm(ln, target_cap_mm, title_font_kind) * 1.03
                max_lw = max(max_lw, lw)
                svg_parts.append(
                    f'<text x="{left_x:.2f}" y="{by:.2f}" font-family="{title_family}" font-weight="700" '
                    f'letter-spacing="{em_title * 0.03:.2f}" font-size="{em_title:.2f}" fill="{ink_hex}">{esc(ln)}</text>'
                )
                by += target_cap_mm * 1.24
            last_title_y = by - target_cap_mm * 1.24
            placed_elements.append({
                "id": "title-main",
                "label": "공식 행사명(좌측 축)",
                "critical": True,
                "rect": [round(left_x, 1), round(avail_clear_y0, 1), round(max_lw, 1), round(last_title_y - avail_clear_y0 + 18.0, 1)],
            })

            cur_left_y = last_title_y + target_cap_mm * 0.24
            if t_en and (avail_clear_y1 - cur_left_y) >= h_mm * 0.15:
                en_cap = max(25.0, min(38.0, target_cap_mm * 0.18))
                cur_left_y += en_cap * 1.32
                svg_parts.append(
                    f'<text x="{left_x:.2f}" y="{cur_left_y:.2f}" font-family="{SANS_STACK_SVG}" font-weight="500" '
                    f'font-size="{cap_mm_to_em_mm(en_cap):.2f}" fill="{muted_hex}">{esc(t_en)}</text>'
                )

            meta_cap = max(26.0, min(44.0, h_mm * 0.048))
            meta_em = cap_mm_to_em_mm(meta_cap)
            meta_y = min(avail_clear_y1 - 10.0, cur_left_y + meta_cap * 1.55)
            org_b = [x for x in (f"주최 {host_ko}" if host_ko else "", ("후원 " + " · ".join(l["name"] for l in logos_meta[:2])) if (logos_meta and not separate_sponsor_board) else "") if x]
            meta_left_str = "  ·  ".join(x for x in (short_dates, venue_inline, " · ".join(org_b)) if x)
            meta_left_w = estimate_text_width_mm(meta_left_str, meta_cap, "sans")
            svg_parts.append(
                f'<text x="{left_x:.2f}" y="{meta_y:.2f}" font-family="{SANS_STACK_SVG}" font-weight="600" '
                f'font-size="{meta_em:.2f}" fill="{ink_hex}">{esc(meta_left_str)}</text>'
            )
            placed_elements.append({
                "id": "meta-left",
                "label": "일시·장소·주최 표기(좌측 축)",
                "critical": True,
                "rect": [round(left_x, 1), round(meta_y - meta_cap, 1), round(min(meta_left_w, left_zone_w), 1), round(meta_cap * 1.18, 1)],
            })

            # 오른쪽: 연도('2027')와 원근 창 세로 면 사이에 96mm 명확한 간격 확보 (겹침 원천 차단)
            motif_w = right_cluster_w * 0.42
            svg_parts.append(_render_vector_motif_svg(ident, avail_clear_x1 - motif_w, avail_clear_y0 + 6.0, motif_w, bar_h, side="right", accent_allowed=True, dark_bg=is_dark_stage))

            yr_cap = min(h_mm * 0.22, target_cap_mm * 0.96)
            yr_em = cap_mm_to_em_mm(yr_cap)
            yr_bbox = None
            if t_year:
                yr_w = estimate_text_width_mm(t_year, yr_cap, title_font_kind)
                yr_right_x = avail_clear_x1 - motif_w - 96.0
                yr_y = avail_clear_y0 + yr_cap * 1.00
                svg_parts.append(
                    f'<text x="{yr_right_x:.2f}" y="{yr_y:.2f}" text-anchor="end" font-family="{title_family}" '
                    f'font-weight="700" font-size="{yr_em:.2f}" fill="{accent_hex}">{esc(t_year)}</text>'
                )
                yr_bbox = [round(yr_right_x - yr_w, 1), round(yr_y - yr_cap * 0.94, 1), round(yr_w, 1), round(yr_cap * 1.12, 1)]
                placed_elements.append({"id": "year-right", "label": "연도 표기(우측 비대칭 축)", "critical": True, "rect": yr_bbox})

            year_in_center = True if not yr_bbox else ((yr_bbox[0] + yr_bbox[2]) <= center_crop_x1)
            if not year_in_center:
                tech_warnings.append(
                    f"무대안 B 비대칭 구도 주의: 우측 연도({t_year}, x={yr_bbox[0]:g}~{yr_bbox[0]+yr_bbox[2]:g}mm)가 "
                    f"중앙 세로 단체사진 영역(x<={center_crop_x1:.0f}mm) 밖에 놓여 단체 촬영 크롭 시 연도가 잘릴 수 있습니다(무대안 A 권장 또는 recoverYearIfCropped 사용)."
                )
            group_photo_audit = {
                "variant": "B",
                "full_horizontal_legible": True,
                "center_vertical_crop_range_mm": [round(center_crop_x0, 1), round(center_crop_x1, 1)],
                "title_and_year_survive_center_crop": year_in_center,
                "above_standing_heads_y_mm": round(meta_y, 1),
                "note_ko": "빈 무대 전폭 조형미는 강하나, 중앙 세로 단체사진 촬영 또는 우측 보조 빔스크린 하강 시 우측 연도('2027')가 잘릴 위험이 있어 채택안에서 보류함",
            }
            typography_metrics = {
                "title_printed_cap_height_mm": round(target_cap_mm, 1),
                "title_canvas_doc_pt": em_mm_to_doc_pt(em_title, scale_denom),
                "year_printed_cap_height_mm": round(yr_cap, 1),
                "meta_printed_cap_height_mm": round(meta_cap, 1),
                "meta_canvas_doc_pt": em_mm_to_doc_pt(meta_em, scale_denom),
                "title_line_count": len(title_lines),
            }

    # =========================================================================
    # 매체 2: 건물 입구 환영 현수막 (role == "entrance", 예: 4000×900mm)
    #   - 찾아온 행사가 맞는지 판별할 공식 행사명(좌측)과 실제 목적지 건물·층·호실·등록처(우측) 분리
    #   - '환영합니다'는 공식명보다 절대 커지지 않음 (공식명의 약 28%)
    #   - 강조색 면이 강의실 표기의 왼쪽 수직 기준선으로 이어짐 (화살표 모양 장식 금지)
    # =========================================================================
    elif role == "entrance":
        left_w = avail_clear_w * 0.57
        dest_x0 = avail_clear_x0 + avail_clear_w * 0.61
        dest_w = avail_clear_x1 - dest_x0

        # 좌측: 작은 환영 문구 + 공식 행사명 + 영문명 + 기간·주최
        welcome_cap = min(38.0, h_mm * 0.042)
        title_cap = min(132.0, h_mm * 0.148)
        assert welcome_cap < title_cap * 0.45

        full_ko = ident["title"]["ko"]
        title_lines = [full_ko]
        if estimate_text_width_mm(full_ko, title_cap, title_font_kind) > left_w:
            if len(full_ko) >= 14:
                title_lines = split_semantic_korean_lines(full_ko, protected_tokens)
                title_cap = min(title_cap, h_mm * 0.112)
            else:
                title_cap = max(56.0, title_cap * (left_w / estimate_text_width_mm(full_ko, title_cap, title_font_kind)) * 0.95)

        # 좌측 끝 좁은 원근 창 모티프(무채색)로 통일성 부여
        motif_w = min(140.0, left_w * 0.08)
        svg_parts.append(_render_vector_motif_svg(ident, avail_clear_x0, avail_clear_y0 + 18.0, motif_w, avail_clear_h - 36.0, side="left", accent_allowed=False, dark_bg=False))
        tx_x = avail_clear_x0 + motif_w + 38.0
        usable_left_w = left_w - motif_w - 44.0
        if max(estimate_text_width_mm(ln, title_cap, title_font_kind) for ln in title_lines) > usable_left_w:
            ratio = usable_left_w / max(estimate_text_width_mm(ln, title_cap, title_font_kind) for ln in title_lines)
            title_cap = max(52.0, round(title_cap * ratio * 0.95, 1))

        wy = avail_clear_y0 + welcome_cap * 1.65
        svg_parts.append(
            f'<text x="{tx_x:.2f}" y="{wy:.2f}" font-family="{SANS_STACK_SVG}" font-weight="600" '
            f'font-size="{cap_mm_to_em_mm(welcome_cap):.2f}" fill="{muted_hex}">환영합니다 · Welcome</text>'
        )

        ty = wy + title_cap * 1.48
        em_t = cap_mm_to_em_mm(title_cap)
        for ln in title_lines[:2]:
            svg_parts.append(
                f'<text x="{tx_x:.2f}" y="{ty:.2f}" font-family="{title_family}" font-weight="700" '
                f'font-size="{em_t:.2f}" fill="{ink_hex}">{esc(ln)}</text>'
            )
            ty += title_cap * 1.26
        last_ty = ty - title_cap * 1.26
        placed_elements.append({
            "id": "entrance-title",
            "label": "공식 행사명",
            "critical": True,
            "rect": [round(tx_x, 1), round(wy + 18.0, 1), round(usable_left_w, 1), round(last_ty - wy, 1)],
        })

        sub_y = last_ty + title_cap * 0.26
        if t_en:
            en_cap = min(36.0, title_cap * 0.28)
            sub_y += en_cap * 1.45
            svg_parts.append(
                f'<text x="{tx_x:.2f}" y="{sub_y:.2f}" font-family="{SANS_STACK_SVG}" font-weight="500" '
                f'font-size="{cap_mm_to_em_mm(en_cap):.2f}" fill="{muted_hex}">{esc(t_en)}</text>'
            )
        date_cap = min(44.0, h_mm * 0.049)
        dy = min(avail_clear_y1 - 36.0, sub_y + date_cap * 2.15)
        sp_txt = ("후원 " + " · ".join(l["name"] for l in logos_meta[:2])) if (logos_meta and not separate_sponsor_board) else ""
        date_host = "   ·   ".join(x for x in (short_dates, f"주최 {host_ko}" if host_ko else "", sp_txt) if x)
        svg_parts.append(
            f'<text x="{tx_x:.2f}" y="{dy:.2f}" font-family="{SANS_STACK_SVG}" font-weight="600" '
            f'font-size="{cap_mm_to_em_mm(date_cap):.2f}" fill="{ink_hex}">{esc(date_host)}</text>'
        )

        # 우측 목적지 블록: 왼쪽 수직 강조색 기준선(14mm 폭) + 건물·호실 + 등록처
        bar_y0 = avail_clear_y0 + 18.0
        bar_h = avail_clear_h - 36.0
        svg_parts.append(f'<rect x="{dest_x0:.2f}" y="{bar_y0:.2f}" width="14" height="{bar_h:.2f}" fill="{accent_hex}"/>')
        dx = dest_x0 + 54.0
        inner_dest_w = max(120.0, dest_w - 62.0)

        lbl_cap = min(36.0, h_mm * 0.040)
        ly = wy
        svg_parts.append(
            f'<text x="{dx:.2f}" y="{ly:.2f}" font-family="{SANS_STACK_SVG}" font-weight="700" '
            f'font-size="{cap_mm_to_em_mm(lbl_cap):.2f}" fill="{accent_hex}">강연장 · VENUE</text>'
        )

        room_head = str(it.get("destinationOverride") or room_info["headline"])
        room_cap = min(132.0, h_mm * 0.146)
        if estimate_text_width_mm(room_head, room_cap, "sans") > inner_dest_w:
            room_cap = max(52.0, round(room_cap * (inner_dest_w / estimate_text_width_mm(room_head, room_cap, "sans")) * 0.94, 1))
        ry = ly + room_cap * 1.48
        svg_parts.append(
            f'<text x="{dx:.2f}" y="{ry:.2f}" font-family="{SANS_STACK_SVG}" font-weight="700" '
            f'font-size="{cap_mm_to_em_mm(room_cap):.2f}" fill="{ink_hex}">{esc(room_head)}</text>'
        )

        sub_cap = min(44.0, h_mm * 0.049)
        sy = ry + room_cap * 0.24 + sub_cap * 1.45
        if room_info["sub"]:
            svg_parts.append(
                f'<text x="{dx:.2f}" y="{sy:.2f}" font-family="{SANS_STACK_SVG}" font-weight="500" '
                f'font-size="{cap_mm_to_em_mm(sub_cap):.2f}" fill="{muted_hex}">{esc(room_info["sub"])}</text>'
            )
        svg_parts.append(
            f'<text x="{dx:.2f}" y="{dy:.2f}" font-family="{SANS_STACK_SVG}" font-weight="700" '
            f'font-size="{cap_mm_to_em_mm(date_cap):.2f}" fill="{ink_hex}">{esc(room_info["reg_desk"])}</text>'
        )
        placed_elements.append({
            "id": "entrance-destination",
            "label": "목적지 호실 및 등록처",
            "critical": True,
            "rect": [round(dest_x0, 1), round(bar_y0, 1), round(dest_w, 1), round(bar_h, 1)],
        })
        typography_metrics = {
            "welcome_printed_cap_height_mm": round(welcome_cap, 1),
            "title_printed_cap_height_mm": round(title_cap, 1),
            "title_canvas_doc_pt": em_mm_to_doc_pt(em_t, scale_denom),
            "destination_printed_cap_height_mm": round(room_cap, 1),
            "welcome_smaller_than_title": (welcome_cap < title_cap),
        }

    # =========================================================================
    # 매체 3: 복도 세로형 안내 배너 (role == "corridor", 예: 600×1800mm)
    #   - 상단 행사 식별 → 눈높이(y=480~1220mm) 목적지·진행 방향 → 하단 선택 정보 → 최하단 거치대 가림 영역 비움
    #   - 등록처(registration)와 발표장(lecture_hall) 구분, 앞·뒷면 화살표 자동 뒤집기 금지, 미확정 시 방향 추정 금지
    # =========================================================================
    else:
        purpose = str(it.get("purpose") or "lecture_hall")
        direction = it.get("direction")
        pad_x = avail_clear_x0 + 16.0
        inner_w = avail_clear_w - 32.0

        # 1) 상단 행사 식별 영역 (y = cy .. cy + 320mm)
        svg_parts.append(_render_vector_motif_svg(ident, pad_x, avail_clear_y0, inner_w * 0.44, 22.0, side="left", accent_allowed=True, dark_bg=False))
        top_title_cap = min(38.0, inner_w * 0.082)
        top_lines = split_semantic_korean_lines(ident["title"]["ko"], protected_tokens) if estimate_text_width_mm(ident["title"]["ko"], top_title_cap, title_font_kind) > inner_w else [ident["title"]["ko"]]
        ty = avail_clear_y0 + 76.0
        for ln in top_lines[:2]:
            svg_parts.append(
                f'<text x="{pad_x:.2f}" y="{ty:.2f}" font-family="{title_family}" font-weight="700" '
                f'font-size="{cap_mm_to_em_mm(top_title_cap):.2f}" fill="{ink_hex}">{esc(ln)}</text>'
            )
            ty += top_title_cap * 1.34
        if t_en:
            en_c = min(16.5, top_title_cap * 0.44)
            svg_parts.append(
                f'<text x="{pad_x:.2f}" y="{ty + 4.0:.2f}" font-family="{SANS_STACK_SVG}" font-weight="500" '
                f'font-size="{cap_mm_to_em_mm(en_c):.2f}" fill="{muted_hex}">{esc(t_en)}</text>'
            )
            ty += en_c * 1.6

        sep1_y = ty + 34.0
        svg_parts.append(f'<line x1="{pad_x:.2f}" y1="{sep1_y:.2f}" x2="{pad_x+inner_w:.2f}" y2="{sep1_y:.2f}" stroke="{strong_rule_hex}" stroke-width="2.2"/>')

        # 2) 눈높이 핵심 목적지 + 방향 영역 (y ≈ 470 ~ 1180mm)
        eye_y0 = sep1_y + 48.0
        eye_h = min(680.0, (avail_clear_y1 - eye_y0) * 0.72)
        # 강조색 수직 정렬선 (방향 표시와 목적지의 공통 왼쪽 기준선)
        svg_parts.append(f'<rect x="{pad_x:.2f}" y="{eye_y0:.2f}" width="10" height="{eye_h:.2f}" fill="{accent_hex}"/>')
        content_x = pad_x + 34.0
        content_w = inner_w - 38.0

        if purpose == "registration":
            role_kicker = "등록 · 안내데스크  |  REGISTRATION"
            dest_main = str(it.get("destinationOverride") or "등록 · 안내처")
            dest_sub = f"{room_info['headline']} 앞 로비"
        else:
            role_kicker = "본 학회 강연장  |  LECTURE HALL"
            dest_main = str(it.get("destinationOverride") or room_info["headline"])
            dest_sub = room_info["sub"] or "본 학회 발표장"

        rk_cap = 20.0
        svg_parts.append(
            f'<text x="{content_x:.2f}" y="{eye_y0 + 24.0:.2f}" font-family="{SANS_STACK_SVG}" font-weight="700" '
            f'font-size="{cap_mm_to_em_mm(rk_cap):.2f}" fill="{accent_hex}">{esc(role_kicker)}</text>'
        )

        dm_cap = min(68.0, content_w * 0.17)
        if estimate_text_width_mm(dest_main, dm_cap, "sans") > content_w:
            dm_cap = max(38.0, round(dm_cap * (content_w / estimate_text_width_mm(dest_main, dm_cap, "sans")) * 0.94, 1))
        dmy = eye_y0 + 28.0 + dm_cap * 1.38
        svg_parts.append(
            f'<text x="{content_x:.2f}" y="{dmy:.2f}" font-family="{SANS_STACK_SVG}" font-weight="700" '
            f'font-size="{cap_mm_to_em_mm(dm_cap):.2f}" fill="{ink_hex}">{esc(dest_main)}</text>'
        )
        ds_cap = 26.0
        dsy = dmy + ds_cap * 1.62
        svg_parts.append(
            f'<text x="{content_x:.2f}" y="{dsy:.2f}" font-family="{SANS_STACK_SVG}" font-weight="500" '
            f'font-size="{cap_mm_to_em_mm(ds_cap):.2f}" fill="{muted_hex}">{esc(dest_sub)}</text>'
        )

        # 진행 방향 화살표 프레임 (미확정 시 방향 추정 금지!)
        arr_box_y = dsy + 48.0
        arr_box_s = min(188.0, eye_y0 + eye_h - arr_box_y - 16.0)
        arr_box_s = max(120.0, arr_box_s)
        if direction in SP.DIRECTION_GLYPHS:
            glyph, dir_ko = SP.DIRECTION_GLYPHS[direction]
            svg_parts.append(
                f'<rect x="{content_x:.2f}" y="{arr_box_y:.2f}" width="{arr_box_s:.2f}" height="{arr_box_s:.2f}" fill="{ink_hex}"/>'
                f'<text x="{content_x + arr_box_s*0.5:.2f}" y="{arr_box_y + arr_box_s*0.69:.2f}" text-anchor="middle" '
                f'font-family="{SANS_STACK_SVG}" font-weight="700" font-size="{arr_box_s*0.64:.2f}" fill="{bg_hex}">{esc(glyph)}</text>'
                f'<text x="{content_x + arr_box_s + 26.0:.2f}" y="{arr_box_y + arr_box_s*0.56:.2f}" '
                f'font-family="{SANS_STACK_SVG}" font-weight="700" font-size="{cap_mm_to_em_mm(32.0):.2f}" fill="{ink_hex}">{esc(dir_ko)}</text>'
            )
        else:
            svg_parts.append(
                f'<rect x="{content_x:.2f}" y="{arr_box_y:.2f}" width="{content_w - 12.0:.2f}" height="124" '
                f'fill="none" stroke="{accent_hex}" stroke-width="3" stroke-dasharray="10,7"/>'
                f'<text x="{content_x + 20.0:.2f}" y="{arr_box_y + 72.0:.2f}" font-family="{SANS_STACK_SVG}" font-weight="700" '
                f'font-size="{cap_mm_to_em_mm(23.0):.2f}" fill="{accent_hex}">[진행 방향 현장 확인 대기 · 발주 보류]</text>'
            )

        placed_elements.append({
            "id": "corridor-wayfinding-core",
            "label": "눈높이 목적지 및 방향 표시",
            "critical": True,
            "rect": [round(pad_x, 1), round(eye_y0, 1), round(inner_w, 1), round(max(eye_h, (arr_box_y + arr_box_s) - eye_y0), 1)],
        })

        # 3) 하단 선택 정보 (거치대 가림 y >= 1530mm 위쪽에서 완전히 종료!)
        low_y = min(avail_clear_y1 - 92.0, eye_y0 + eye_h + 64.0)
        svg_parts.append(f'<line x1="{pad_x:.2f}" y1="{low_y:.2f}" x2="{pad_x+inner_w:.2f}" y2="{low_y:.2f}" stroke="{rule_hex}" stroke-width="1.6"/>')
        info_cap = 19.5
        cor_org_txt = f"주최 {host_ko}" if host_ko else (("후원 " + logos_meta[0]["name"]) if logos_meta else venue_inline)
        svg_parts.append(
            f'<text x="{pad_x:.2f}" y="{low_y + 38.0:.2f}" font-family="{SANS_STACK_SVG}" font-weight="600" '
            f'font-size="{cap_mm_to_em_mm(info_cap):.2f}" fill="{ink_hex}">{esc(short_dates)}</text>'
            f'<text x="{pad_x:.2f}" y="{low_y + 72.0:.2f}" font-family="{SANS_STACK_SVG}" font-weight="500" '
            f'font-size="{cap_mm_to_em_mm(17.5):.2f}" fill="{muted_hex}">{esc(cor_org_txt)}</text>'
        )
        placed_elements.append({
            "id": "corridor-footer-info",
            "label": "하단 일정·주최 정보",
            "critical": True,
            "rect": [round(pad_x, 1), round(low_y, 1), round(inner_w, 1), 84.0],
        })
        typography_metrics = {
            "top_title_printed_cap_height_mm": round(top_title_cap, 1),
            "destination_printed_cap_height_mm": round(dm_cap, 1),
            "destination_canvas_doc_pt": em_mm_to_doc_pt(cap_mm_to_em_mm(dm_cap), scale_denom),
            "bottom_stand_clear_from_y_mm": round(low_y + 84.0, 1),
            "stand_reserve_height_mm": round(h_mm - (low_y + 84.0), 1),
        }

    # 배치 후 후가공 금지 영역·현장 가림 영역 충돌 정밀 검사 (auto_relocate=False 일 때나 극단적 가림에서 정확히 경고/차단)
    collisions = SP.detect_zone_collisions(
        [w_mm, h_mm],
        placed_elements,
        safe_inset_mm=safe_4,
        finishing_forbid_mm=forbid_4,
        occlusion_items=occlusions,
    )
    for col in collisions:
        tech_errors.append(col["suggestion_ko"])

    readiness = SP.evaluate_signage_order_readiness(
        it,
        event_identity_hash=ident["identity_hash"],
        technical_errors=tech_errors,
        technical_warnings=tech_warnings,
    )

    return {
        "item": it,
        "role": role,
        "variant": variant,
        "identity": ident,
        "size_mm": [w_mm, h_mm],
        "size_displays": dim_displays,
        "boxes": boxes,
        "zones": zones,
        "colors": {
            "bg": bg_hex,
            "ink": ink_hex,
            "muted": muted_hex,
            "rule": rule_hex,
            "strong_rule": strong_rule_hex,
            "accent": accent_hex,
        },
        "artwork_inner_svg": "\n  ".join(svg_parts),
        "placed_elements": placed_elements,
        "collisions": collisions,
        "photo_ppi_report": photo_ppi_report,
        "separate_sponsor_board_proposed": separate_sponsor_board,
        "omitted_items_rationale": [
            {"item": k, "reason_ko": r} for k, r in role_def.get("omittedByDefault", [])
        ],
        "recovery_log": recovery_log,
        "typography_metrics": typography_metrics,
        "group_photo_audit": group_photo_audit,
        "readiness": readiness,
    }


def render_signage_svg(layout_result, mode="PROOF"):
    """7.1.E & F: 동일 조판 결과(layout_result)로부터 목적별 벡터 SVG를 생성한다.
      - mode="PROOF"      : 완성면 + 상단/하단 외곽 교정 띠('교정본 · 검토용 · 발주 금지') — 원고 내부 임시선 없음
      - mode="GUIDE"      : 치수선·안전영역·후가공 금지영역·현장 가림 사각형·배치 요소 상자가 모두 표시된 치수·가림 안내도
      - mode="PRODUCTION" : 도련(bleed)까지 배경만 확장한 100% 순수 인쇄 원고 (가림선·치수선·워터마크·임시 문구 0건!)
    """
    lr = layout_result
    w_mm, h_mm = lr["size_mm"]
    boxes = lr["boxes"]
    c = lr["colors"]
    it = lr["item"]
    rd = lr["readiness"]

    if mode == "PRODUCTION":
        if not rd["can_produce_order_files"]:
            raise PermissionError("승인·실측·업체 규격 또는 기술 검사가 완료되지 않아 발주용(PRODUCTION) 원고를 생성할 수 없습니다.")
        b_top, b_right, b_bot, b_left = [
            (boxes["physical_bleed_mm"][i] if boxes["physical_bleed_mm"] else 0.0) for i in range(4)
        ]
        tot_w = w_mm + b_left + b_right
        tot_h = h_mm + b_top + b_bot
        doc_w, doc_h = boxes["doc_media_mm"]
        return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-b_left:.2f} {-b_top:.2f} {tot_w:.2f} {tot_h:.2f}" width="{doc_w:.4f}mm" height="{doc_h:.4f}mm">
  <rect x="{-b_left:.2f}" y="{-b_top:.2f}" width="{tot_w:.2f}" height="{tot_h:.2f}" fill="{c['bg']}"/>
  {lr['artwork_inner_svg']}
</svg>"""

    if mode == "GUIDE":
        pad = max(80.0, min(w_mm, h_mm) * 0.14)
        tot_w = w_mm + pad * 2
        tot_h = h_mm + pad * 2.2
        cx, cy, cw, ch = lr["zones"]["clear_rect_mm"]
        f_top, f_right, f_bot, f_left = lr["zones"]["finishing_edges_mm"]
        overlays = []
        # 후가공 금지 영역(붉은 빗금 띠)
        for rx, ry, rw, rh in (
            (0, 0, w_mm, f_top),
            (w_mm - f_right, 0, f_right, h_mm),
            (0, h_mm - f_bot, w_mm, f_bot),
            (0, 0, f_left, h_mm),
        ):
            if rw > 0.5 and rh > 0.5:
                overlays.append(f'<rect x="{rx:.1f}" y="{ry:.1f}" width="{rw:.1f}" height="{rh:.1f}" fill="#C83228" fill-opacity="0.14" stroke="#C83228" stroke-width="3" stroke-dasharray="14,8"/>')
        # 안전 영역(녹색 점선)
        overlays.append(f'<rect x="{cx:.1f}" y="{cy:.1f}" width="{cw:.1f}" height="{ch:.1f}" fill="none" stroke="#1E6B43" stroke-width="3.5" stroke-dasharray="18,10"/>')
        # 현장 가림 영역(주황 반투명)
        lbl_fs = max(20.0, min(w_mm, h_mm) * 0.036)
        for occ in (it.get("occlusionMm") or []):
            if isinstance(occ, dict) and occ.get("rect"):
                ox, oy, ow, oh = [float(v) for v in occ["rect"]]
                overlays.append(
                    f'<rect x="{ox:.1f}" y="{oy:.1f}" width="{ow:.1f}" height="{oh:.1f}" fill="#D97706" fill-opacity="0.18" stroke="#B45309" stroke-width="3.5"/>'
                    f'<text x="{ox + 16:.1f}" y="{oy + lbl_fs * 1.25:.1f}" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="{lbl_fs:.1f}" fill="#92400E">{esc(occ.get("label") or "가림 영역")} ({ow:g}×{oh:g}mm)</text>'
                )
        head_fs = max(24.0, min(w_mm, h_mm) * 0.042)
        return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-pad:.1f} {-pad*1.1:.1f} {tot_w:.1f} {tot_h:.1f}">
  <rect x="{-pad:.1f}" y="{-pad*1.1:.1f}" width="{tot_w:.1f}" height="{tot_h:.1f}" fill="#ECEAE4"/>
  <text x="0" y="{-pad*0.36:.1f}" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="{head_fs:.1f}" fill="#141619">[{esc(it.get('id'))} 치수·가림 안내도 · 검토 전용] 완성 크기 {w_mm:g}×{h_mm:g} mm ({esc(boxes['scale_label'])}) · 녹색=안전영역 · 적색=후가공/거치대 금지 · 주황=현장 가림(추정)</text>
  <rect x="0" y="0" width="{w_mm:.2f}" height="{h_mm:.2f}" fill="{c['bg']}" stroke="#141619" stroke-width="4"/>
  {lr['artwork_inner_svg']}
  {"".join(overlays)}
  <text x="{w_mm*0.5:.1f}" y="{h_mm + pad*0.62:.1f}" text-anchor="middle" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="{head_fs*0.92:.1f}" fill="#991B1B">교정 및 치수 검토용 도면 · 인쇄 발주 원고로 사용 금지 (PROOF &amp; OCCLUSION GUIDE — DO NOT PRINT)</text>
</svg>"""

    # 기본 PROOF SVG: 문서 완성선(doc_trim_mm) 그대로 출력하되 외곽 하단 스탬프로 교정본/발주금지 명시
    # 좁은 세로형 배너(w_mm < 1200mm)에서는 2줄로 자동 분할해 좌우 글자 잘림을 원천 차단한다.
    doc_w, doc_h = boxes["doc_trim_mm"]
    wm = rd["watermark_ko"] or "교정본 · 검토용 · 발주 금지"
    if w_mm < 1200.0:
        stamp_h = 68.0
        fs1 = 15.5
        fs2 = 13.5
        line1 = "교정본 · 검토용 · 발주 금지 (PROOF ONLY)"
        line2 = f"[{it.get('id')} · {w_mm:g}×{h_mm:g}mm ({boxes['scale_label']}) · hash:{rd['current_spec_hash'][:10]}]"
        stamp_group = (
            f'<g class="proof-only-banner">'
            f'<rect x="0" y="{h_mm - stamp_h:.2f}" width="{w_mm:.2f}" height="{stamp_h:.2f}" fill="#7F1D1D" fill-opacity="0.94"/>'
            f'<text x="{w_mm * 0.5:.2f}" y="{h_mm - 39.0:.2f}" text-anchor="middle" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="{fs1:.1f}" fill="#FEF2F2">{esc(line1)}</text>'
            f'<text x="{w_mm * 0.5:.2f}" y="{h_mm - 14.0:.2f}" text-anchor="middle" font-family="{SANS_STACK_SVG}" font-weight="500" font-size="{fs2:.1f}" fill="#FECACA">{esc(line2)}</text>'
            f"</g>"
        )
    else:
        stamp_h = max(34.0, min(w_mm, h_mm) * 0.048)
        stamp_fs = stamp_h * 0.54
        stamp_label = f"[{it.get('id')} · 안 {lr['variant']} · {w_mm:g}×{h_mm:g}mm ({boxes['scale_label']})]  {wm}  |  hash:{rd['current_spec_hash']}"
        stamp_group = (
            f'<g class="proof-only-banner">'
            f'<rect x="0" y="{h_mm - stamp_h:.2f}" width="{w_mm:.2f}" height="{stamp_h:.2f}" fill="#7F1D1D" fill-opacity="0.93"/>'
            f'<text x="{w_mm * 0.5:.2f}" y="{h_mm - stamp_h * 0.28:.2f}" text-anchor="middle" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="{stamp_fs:.2f}" fill="#FEF2F2">{esc(stamp_label)}</text>'
            f"</g>"
        )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w_mm:.2f} {h_mm:.2f}" width="{doc_w:.4f}mm" height="{doc_h:.4f}mm">
  <rect x="0" y="0" width="{w_mm:.2f}" height="{h_mm:.2f}" fill="{c['bg']}"/>
  {lr['artwork_inner_svg']}
  {stamp_group}
</svg>"""


def render_stage_ab_comparison_mockup_svg(layout_a, layout_b):
    """7.1.A, B, F.1~3: 동일 강연장 무대(연단·인물 7인 단체촬영·우측 보조 스크린·4:5 중앙 단체사진 크롭선) 위에
    무대안 A(제목 중심형)와 무대안 B(비대칭형)를 같은 크기·배경으로 나란히 배치한 가상 설치 시뮬레이션 SVG."""
    def _stage_bay(lr, y_offset, title_badge):
        # 무대 벽 전체 폭 8400mm × 높이 3600mm 비례 -> 캔버스 폭 1260 × 540px (1px ≈ 6.67mm)
        wall_w, wall_h = 1260, 510
        scale = 1260.0 / 8400.0
        bw = lr["size_mm"][0] * scale
        bh = lr["size_mm"][1] * scale
        bx = (wall_w - bw) * 0.5
        by = 96.0  # 바닥에서 약 2.0m 상단 게시

        # 현수막 내부 아트워크(워터마크 제외 순수 조판) 삽입
        c = lr["colors"]
        # 7인의 단체사진 서 있는 인물 실루엣 (키 1700~1760mm -> 255~264px, 머리 정점이 현수막 하단 일부와 겹침!)
        people_svg = []
        for idx, px_norm in enumerate([0.29, 0.36, 0.43, 0.50, 0.57, 0.64, 0.71]):
            px = wall_w * px_norm
            tall = 258 + (idx % 3) * 7
            head_y = wall_h - tall
            people_svg.append(
                f'<circle cx="{px:.1f}" cy="{head_y + 18:.1f}" r="16" fill="#2A2F3A" fill-opacity="0.82"/>'
                f'<path d="M {px-28:.1f} {wall_h} L {px-24:.1f} {head_y+42:.1f} Q {px:.1f} {head_y+32:.1f} {px+24:.1f} {head_y+42:.1f} L {px+28:.1f} {wall_h} Z" fill="#232833" fill-opacity="0.84"/>'
            )

        # 좌측 연단 (폭 820mm, 높이 1180mm)
        pod_x = bx + 54.0
        pod_w = 820.0 * scale
        pod_h = 1180.0 * scale
        pod_y = wall_h - pod_h

        # 우측 천장 보조 스크린 하강 점선 (폭 1150mm)
        scr_x = bx + bw * 0.78
        scr_w = bw * 0.19
        scr_h = bh * 0.64

        # 중앙 4:5 세로 단체사진 촬영 프레임
        crop_x0 = bx + bw * 0.23
        crop_w = bw * 0.54

        gp = lr["group_photo_audit"]
        verdict_col = "#166534" if gp.get("title_and_year_survive_center_crop") else "#9A3412"
        verdict_txt = "중앙 단체사진 크롭 시 행사명+연도 100% 보존 (채택)" if gp.get("title_and_year_survive_center_crop") else "중앙 단체사진 크롭/보조 스크린에 우측 '2027' 걸림 위험 (보류)"

        return f"""
  <g transform="translate(40, {y_offset})">
    <text x="0" y="-14" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="18" fill="#141619">{esc(title_badge)}</text>
    <text x="{wall_w}" y="-14" text-anchor="end" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="15" fill="{verdict_col}">{esc(verdict_txt)}</text>
    <!-- 강연장 전면 벽체 및 목재 루버 -->
    <rect x="0" y="0" width="{wall_w}" height="{wall_h}" fill="#DDD8CE" stroke="#B9B2A4" stroke-width="1.5"/>
    <rect x="0" y="{wall_h - 38}" width="{wall_w}" height="38" fill="#B5A68E"/>
    <line x1="0" y1="52" x2="{wall_w}" y2="52" stroke="#C5BEB0" stroke-width="2"/>
    <!-- 현수막 본체 (6000×900mm 비례) -->
    <svg x="{bx:.2f}" y="{by:.2f}" width="{bw:.2f}" height="{bh:.2f}" viewBox="0 0 {lr['size_mm'][0]:.2f} {lr['size_mm'][1]:.2f}">
      <rect x="0" y="0" width="{lr['size_mm'][0]:.2f}" height="{lr['size_mm'][1]:.2f}" fill="{c['bg']}"/>
      {lr['artwork_inner_svg']}
    </svg>
    <rect x="{bx:.2f}" y="{by:.2f}" width="{bw:.2f}" height="{bh:.2f}" fill="none" stroke="#141619" stroke-width="1.5"/>
    <!-- 우측 보조 빔스크린 가림 가능 영역 -->
    <rect x="{scr_x:.1f}" y="{by - 12:.1f}" width="{scr_w:.1f}" height="{scr_h:.1f}" fill="#1E293B" fill-opacity="0.10" stroke="#475569" stroke-width="1.5" stroke-dasharray="6,4"/>
    <text x="{scr_x + 8:.1f}" y="{by + 16:.1f}" font-family="{SANS_STACK_SVG}" font-size="11.5" font-weight="600" fill="#334155">보조 스크린 하강 구역(추정)</text>
    <!-- 좌측 연단 -->
    <rect x="{pod_x:.1f}" y="{pod_y:.1f}" width="{pod_w:.1f}" height="{pod_h:.1f}" fill="#6B533B" stroke="#4A3725" stroke-width="1.5"/>
    <text x="{pod_x + pod_w*0.5:.1f}" y="{pod_y + 24:.1f}" text-anchor="middle" font-family="{SANS_STACK_SVG}" font-size="11.5" fill="#F5F0E6">연단(1.18m)</text>
    <!-- 단체촬영 인물 실루엣 (7인) -->
    {"".join(people_svg)}
    <!-- 중앙 단체사진(4:5 / 세로 크롭) 시야 프레임 -->
    <rect x="{crop_x0:.1f}" y="{by - 18:.1f}" width="{crop_w:.1f}" height="{wall_h - by + 8:.1f}" fill="none" stroke="#9E5610" stroke-width="2" stroke-dasharray="8,5"/>
    <text x="{crop_x0 + 10:.1f}" y="{by - 24:.1f}" font-family="{SANS_STACK_SVG}" font-size="12" font-weight="700" fill="#9E5610">중앙 단체사진 촬영 크롭 범위 (54%)</text>
  </g>"""

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1340 1200" width="1340" height="1200">
  <rect width="1340" height="1200" fill="#F4F2EC"/>
  <text x="40" y="38" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="22" fill="#141619">가상 무대 설치 및 단체사진 가림 비교 모형 (실측 전 시뮬레이션 · 실제 현장 사진 아님)</text>
  <text x="40" y="64" font-family="{SANS_STACK_SVG}" font-size="14" fill="#4E525B">동일 강연장 전면 벽(8.4m 가정) · 현수막 6000×900mm · 시거리 12m(폭 30cm 축소 인쇄본을 60cm 거리에서 읽는 시야각과 동등)</text>
  {_stage_bay(layout_a, 108, "무대안 A (채택) · 제목 중심형 — 상단 비가림 영역 70% 제목+연도 통합 · 양 끝 원근 창 벡터 모티프")}
  {_stage_bay(layout_b, 668, "무대안 B (비교 대안) · 비대칭형 — 좌측 제목·일시 정렬축 + 우측 연도·원근 창 세로 면 군집")}
</svg>"""


def render_onsite_suite_mockup_svg(stage_lr, entrance_lr, corridor_reg_lr, corridor_hall_lr):
    """7.1.F.1~2: 건물 입구 환영 현수막(4000×900mm)과 실내 복도 안내 세로 배너 2종(600×1800mm 등록처·강연장)의
    설치 높이·눈높이·거치대 가림 비례를 한눈에 검증하는 가상 현장 설치 모형 SVG."""
    c_ent = entrance_lr["colors"]
    c_reg = corridor_reg_lr["colors"]
    c_hall = corridor_hall_lr["colors"]

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1340 660" width="1340" height="660">
  <rect width="1340" height="660" fill="#F4F2EC"/>
  <text x="36" y="36" font-family="{SANS_STACK_SVG}" font-weight="700" font-size="21" fill="#141619">가상 건물 입구 및 복도 동선 설치 모형 (실측 전 시뮬레이션 · 실제 현장 사진 아님)</text>
  <text x="36" y="60" font-family="{SANS_STACK_SVG}" font-size="13.5" fill="#4E525B">외부 진입(건물 입구 4000×900mm) → 1층 로비 등록처 배너(600×1800mm) → 강연장 101호 분기 배너(600×1800mm) 일관 정체성 검증</text>

  <!-- 좌측: 건물 입구 캐노피 & 유리문 (폭 720px) -->
  <g transform="translate(36, 86)">
    <rect x="0" y="0" width="720" height="536" fill="#E3DFD5" stroke="#BDB6A8" stroke-width="1.5"/>
    <rect x="0" y="0" width="720" height="64" fill="#2A2E37"/>
    <text x="18" y="28" font-family="{SANS_STACK_SVG}" font-size="13" font-weight="700" fill="#E5E1D8">1. 건물 입구 외부 캐노피 (4000×900mm 예시 · 시거리 8m)</text>
    <!-- 유리 출입문 프레임 -->
    <rect x="92" y="246" width="536" height="290" fill="#CFD8DF" stroke="#6E7885" stroke-width="3"/>
    <line x1="360" y1="246" x2="360" y2="536" stroke="#6E7885" stroke-width="4"/>
    <!-- 입구 환영 현수막 (520×117px = 4000:900) -->
    <svg x="100" y="96" width="520" height="117" viewBox="0 0 {entrance_lr['size_mm'][0]:.2f} {entrance_lr['size_mm'][1]:.2f}">
      <rect width="{entrance_lr['size_mm'][0]:.2f}" height="{entrance_lr['size_mm'][1]:.2f}" fill="{c_ent['bg']}"/>
      {entrance_lr['artwork_inner_svg']}
    </svg>
    <rect x="100" y="96" width="520" height="117" fill="none" stroke="#141619" stroke-width="1.5"/>
    <!-- 접근하는 참가자 스케일 인물(1.70m ≈ 221px) -->
    <circle cx="196" cy="332" r="14" fill="#232833" fill-opacity="0.82"/>
    <path d="M 174 536 L 179 354 Q 196 346 213 354 L 218 536 Z" fill="#232833" fill-opacity="0.82"/>
  </g>

  <!-- 우측: 실내 로비·복도 세로형 배너 2종 + 서 있는 사람 눈높이(1.48m) + 하단 거치대 가림 -->
  <g transform="translate(788, 86)">
    <rect x="0" y="0" width="516" height="536" fill="#EAE6DD" stroke="#BDB6A8" stroke-width="1.5"/>
    <rect x="0" y="0" width="516" height="64" fill="#2A2E37"/>
    <text x="18" y="28" font-family="{SANS_STACK_SVG}" font-size="13" font-weight="700" fill="#E5E1D8">2. 실내 복도 X배너 2종 (600×1800mm · 하단 거치대 비움)</text>
    <rect x="0" y="502" width="516" height="34" fill="#C4B7A1"/>

    <!-- 등록처 세로 배너 (120×360px = 600:1800, 바닥 거치대 다리 위 20px 띄움: y=122..482) -->
    <g transform="translate(64, 122)">
      <svg x="0" y="0" width="120" height="360" viewBox="0 0 {corridor_reg_lr['size_mm'][0]:.2f} {corridor_reg_lr['size_mm'][1]:.2f}">
        <rect width="{corridor_reg_lr['size_mm'][0]:.2f}" height="{corridor_reg_lr['size_mm'][1]:.2f}" fill="{c_reg['bg']}"/>
        {corridor_reg_lr['artwork_inner_svg']}
      </svg>
      <rect x="0" y="0" width="120" height="360" fill="none" stroke="#141619" stroke-width="1.4"/>
      <line x1="8" y1="340" x2="-10" y2="380" stroke="#333" stroke-width="3.5"/>
      <line x1="112" y1="340" x2="130" y2="380" stroke="#333" stroke-width="3.5"/>
      <circle cx="8" cy="8" r="3" fill="#333"/><circle cx="112" cy="8" r="3" fill="#333"/>
      <circle cx="8" cy="350" r="3" fill="#333"/><circle cx="112" cy="350" r="3" fill="#333"/>
    </g>

    <!-- 강연장 101호 세로 배너 -->
    <g transform="translate(234, 122)">
      <svg x="0" y="0" width="120" height="360" viewBox="0 0 {corridor_hall_lr['size_mm'][0]:.2f} {corridor_hall_lr['size_mm'][1]:.2f}">
        <rect width="{corridor_hall_lr['size_mm'][0]:.2f}" height="{corridor_hall_lr['size_mm'][1]:.2f}" fill="{c_hall['bg']}"/>
        {corridor_hall_lr['artwork_inner_svg']}
      </svg>
      <rect x="0" y="0" width="120" height="360" fill="none" stroke="#141619" stroke-width="1.4"/>
      <line x1="8" y1="340" x2="-10" y2="380" stroke="#333" stroke-width="3.5"/>
      <line x1="112" y1="340" x2="130" y2="380" stroke="#333" stroke-width="3.5"/>
      <circle cx="8" cy="8" r="3" fill="#333"/><circle cx="112" cy="8" r="3" fill="#333"/>
      <circle cx="8" cy="350" r="3" fill="#333"/><circle cx="112" cy="350" r="3" fill="#333"/>
    </g>

    <!-- 복도 보행자 스케일 인물(1.68m = 336px, y=166..502) 및 눈높이 기준선(y=204) -->
    <circle cx="436" cy="184" r="16" fill="#232833" fill-opacity="0.82"/>
    <path d="M 412 502 L 417 212 Q 436 202 455 212 L 460 502 Z" fill="#232833" fill-opacity="0.82"/>
    <line x1="36" y1="204" x2="480" y2="204" stroke="#9E5610" stroke-width="1.6" stroke-dasharray="6,4"/>
    <text x="486" y="196" text-anchor="end" font-family="{SANS_STACK_SVG}" font-size="11.5" font-weight="700" fill="#9E5610">보행자 눈높이(약 1.48m)</text>
  </g>
</svg>"""


def composite_banner_onto_site_photo(site_photo_path, banner_png_path, quad_points, out_path):
    """7.1.F.1: 실제 현장 사진이 있을 때 사용자가 지정한 게시 영역 네 모서리[(x0,y0),(x1,y1),(x2,y2),(x3,y3)]에
    원근 변환(homography)으로 현수막을 합성한다. EXIF 위치/기기 정보를 모두 제거하고 내부 검토용 표시를 남긴다."""
    from PIL import Image, ImageDraw
    import numpy as np

    base = Image.open(site_photo_path).convert("RGBA")
    banner = Image.open(banner_png_path).convert("RGBA")
    bw, bh = banner.size

    # dst quad -> src rect 역행렬 계수 계산 (8-parameter projective transform)
    dst = [tuple(map(float, pt)) for pt in quad_points]
    src = [(0.0, 0.0), (float(bw), 0.0), (float(bw), float(bh)), (0.0, float(bh))]
    A = []
    B = []
    for (dx, dy), (sx, sy) in zip(dst, src):
        A.append([dx, dy, 1, 0, 0, 0, -sx * dx, -sx * dy])
        A.append([0, 0, 0, dx, dy, 1, -sy * dx, -sy * dy])
        B.extend([sx, sy])
    coeffs = np.linalg.solve(np.array(A, dtype=float), np.array(B, dtype=float))
    warped = banner.transform(base.size, Image.Transform.PERSPECTIVE, coeffs.tolist(), Image.Resampling.BICUBIC)

    # 마스크 다각형으로 합성
    mask = Image.new("L", base.size, 0)
    ImageDraw.Draw(mask).polygon(dst, fill=255)
    out_im = Image.composite(warped, base, mask).convert("RGB")
    # EXIF 없는 깨끗한 PNG 저장
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    out_im.save(out_path, format="PNG")
    return str(out_path)


def _svg_to_pdf_and_png(svg_markup, page_w_mm, page_h_mm, trim_box_mm, pdf_path, png_path=None, swatch_path=None):
    """WeasyPrint + pypdf + pypdfium2 로 벡터 PDF(TrimBox/BleedBox 포함), 축소 미리보기 PNG, 1:1 실제 크기 부분 견본을 생성한다."""
    html_wrap = f"""<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<style>
  @page {{ size: {page_w_mm:.4f}mm {page_h_mm:.4f}mm; margin: 0; }}
  html, body {{ margin: 0; padding: 0; width: {page_w_mm:.4f}mm; height: {page_h_mm:.4f}mm; overflow: hidden; }}
  svg {{ width: {page_w_mm:.4f}mm; height: {page_h_mm:.4f}mm; display: block; }}
</style></head><body>{svg_markup}</body></html>"""

    try:
        import weasyprint
        import pypdf
    except ImportError:
        return {"pdf_created": False, "png_created": False, "swatch_created": False, "reason": "weasyprint_or_pypdf_unavailable"}

    pdf_p = Path(pdf_path)
    pdf_p.parent.mkdir(parents=True, exist_ok=True)
    raw_pdf = pdf_p.with_suffix(".raw.pdf")
    weasyprint.HTML(string=html_wrap).write_pdf(str(raw_pdf))

    PT_PER_MM = 72.0 / 25.4
    reader = pypdf.PdfReader(str(raw_pdf))
    writer = pypdf.PdfWriter()
    page = reader.pages[0]
    w_pt = page_w_mm * PT_PER_MM
    h_pt = page_h_mm * PT_PER_MM
    tx0, ty0, tx1, ty1 = [v * PT_PER_MM for v in trim_box_mm]
    page.mediabox = pypdf.generic.RectangleObject((0.0, 0.0, w_pt, h_pt))
    page.bleedbox = pypdf.generic.RectangleObject((0.0, 0.0, w_pt, h_pt))
    page.trimbox = pypdf.generic.RectangleObject((tx0, ty0, tx1, ty1))
    writer.add_page(page)
    with open(pdf_p, "wb") as f:
        writer.write(f)
    raw_pdf.unlink(missing_ok=True)

    png_ok = False
    swatch_ok = False
    if png_path or swatch_path:
        try:
            import pypdfium2 as pdfium
            doc = pdfium.PdfDocument(str(pdf_p))
            p0 = doc[0]
            if png_path:
                # 긴 현수막을 초고해상도 단일 캔버스로 렌더링하지 않고 긴 변 1800px 내외의 화면용 축소 미리보기로 렌더링 (7.1.E)
                max_pt = max(w_pt, h_pt, 1.0)
                scale = min(4.0, max(1.2, 1800.0 / max_pt))
                pil_im = p0.render(scale=scale).to_pil()
                Path(png_path).parent.mkdir(parents=True, exist_ok=True)
                pil_im.save(png_path, format="PNG")
                png_ok = True
            if swatch_path:
                # 7.1.E: 세밀한 검사용 실제 크기(1:1 물리 크기 150 PPI 상당) 부분 견본(중앙 제목 획 일부 크롭)
                high_scale = min(10.0, max(3.5, 3200.0 / max(w_pt, h_pt, 1.0)))
                hi_im = p0.render(scale=high_scale).to_pil()
                cw = min(hi_im.width, 960)
                ch = min(hi_im.height, 420)
                cx0 = max(0, int(hi_im.width * 0.24))
                cy0 = max(0, int(hi_im.height * 0.14))
                crop_im = hi_im.crop((cx0, cy0, min(hi_im.width, cx0 + cw), min(hi_im.height, cy0 + ch)))
                Path(swatch_path).parent.mkdir(parents=True, exist_ok=True)
                crop_im.save(swatch_path, format="PNG")
                swatch_ok = True
            doc.close()
        except Exception:
            pass

    return {"pdf_created": True, "png_created": png_ok, "swatch_created": swatch_ok}


def format_signage_filename(item, boxes, revision=1, stage="PROOF", ext="pdf"):
    """7.1.G 예시 파일명 규칙: stage-01_front_6000x900mm_scale-1-10_r01_PROOF.pdf"""
    iid = re.sub(r"[^a-zA-Z0-9_-]+", "-", str(item.get("id") or "sign-01")).strip("-")
    face = str(item.get("face") or "front")
    w_mm, h_mm = boxes["physical_trim_mm"]
    sc = boxes["scale_denominator"]
    rev = max(1, int(revision or 1))
    return f"{iid}_{face}_{int(round(w_mm))}x{int(round(h_mm))}mm_scale-1-{sc}_r{rev:02d}_{stage}.{ext}"


def build_signage_suite(site_dir, out_dir, revision=1, include_stage_alt_b=True):
    """행사 폴더(site_dir)로부터 3종(무대 A/B + 입구 + 복도 등록처/강연장) 교정본, 가상 설치 모형, 치수·가림 안내도,
    검사 결과표, 그리고 승인 조건 충족 항목에 한해 별도 발주용(PRODUCTION) PDF와 업체 전달서를 생성한다."""
    site = Path(site_dir)
    out = Path(out_dir)
    proof_dir = out / "proof"
    guide_dir = out / "guides"
    mockup_dir = out / "mockups"
    prod_dir = out / "production"
    for d_p in (proof_dir, guide_dir, mockup_dir):
        d_p.mkdir(parents=True, exist_ok=True)
    # 이전 발주 폴더가 남아 있으면 구버전 혼입 방지를 위해 비우고 승인 통과분만 새로 생성 (7.1.F.4 & 6)
    if prod_dir.exists():
        shutil.rmtree(prod_dir)

    data = json.loads((site / "conference.json").read_text(encoding="utf-8"))
    signage_cfg = data.get("signage") if isinstance(data.get("signage"), dict) else {}
    raw_items = signage_cfg.get("items") if isinstance(signage_cfg.get("items"), list) and signage_cfg.get("items") else build_default_signage_items(data)

    results = []
    production_files = []
    revoked_alerts = []
    layouts_by_role = {}
    stage_a_lr = None
    stage_b_lr = None

    for it in raw_items:
        lr = layout_signage_item(data, it, site_dir=site)
        boxes = lr["boxes"]
        iid = str(it.get("id") or "sign")

        # 1) 교정본(PROOF) SVG / PDF / PNG / 1:1 부분 견본
        proof_svg_str = render_signage_svg(lr, mode="PROOF")
        proof_svg_name = format_signage_filename(it, boxes, revision=revision, stage="PROOF", ext="svg")
        proof_pdf_name = format_signage_filename(it, boxes, revision=revision, stage="PROOF", ext="pdf")
        proof_png_name = format_signage_filename(it, boxes, revision=revision, stage="PROOF", ext="png")
        swatch_name = f"{iid}_{it.get('face') or 'front'}_actual-detail-swatch_PROOF.png"

        (proof_dir / proof_svg_name).write_text(proof_svg_str, encoding="utf-8")
        render_info = _svg_to_pdf_and_png(
            proof_svg_str,
            boxes["doc_trim_mm"][0],
            boxes["doc_trim_mm"][1],
            [0.0, 0.0, boxes["doc_trim_mm"][0], boxes["doc_trim_mm"][1]],
            proof_dir / proof_pdf_name,
            png_path=proof_dir / proof_png_name,
            swatch_path=proof_dir / swatch_name,
        )

        proof_pdf_audit = None
        if render_info["pdf_created"]:
            expected_proof_boxes = {
                "doc_media_mm": boxes["doc_trim_mm"],
                "doc_trim_mm": boxes["doc_trim_mm"],
            }
            proof_pdf_audit = SP.inspect_generated_signage_pdf(
                proof_dir / proof_pdf_name,
                expected_proof_boxes,
                expected_texts=[lr["identity"]["title"]["main_ko"]],
                is_production=False,
            )

        # 2) 치수·가림 안내도(GUIDE) SVG / PNG
        guide_svg_str = render_signage_svg(lr, mode="GUIDE")
        guide_svg_path = guide_dir / f"{iid}_occlusion_dimension_GUIDE.svg"
        guide_png_path = guide_dir / f"{iid}_occlusion_dimension_GUIDE.png"
        guide_svg_path.write_text(guide_svg_str, encoding="utf-8")
        _svg_to_pdf_and_png(
            guide_svg_str, 320.0, 180.0 if lr["role"] != "corridor" else 360.0,
            [0.0, 0.0, 320.0, 180.0 if lr["role"] != "corridor" else 360.0],
            guide_dir / f"_{iid}_tmp.pdf", png_path=guide_png_path,
        )
        (guide_dir / f"_{iid}_tmp.pdf").unlink(missing_ok=True)

        # 3) 승인·실측·업체 규격·기술 검사 모두 통과한 경우에만 별도 PRODUCTION 폴더와 발주 원고 생성 (7.1.F.4 & 5)
        prod_pdf_audit = None
        prod_pdf_rel = ""
        if lr["readiness"]["can_produce_order_files"]:
            prod_dir.mkdir(parents=True, exist_ok=True)
            prod_svg_str = render_signage_svg(lr, mode="PRODUCTION")
            prod_pdf_name = format_signage_filename(it, boxes, revision=revision, stage="PRODUCTION", ext="pdf")
            prod_svg_name = format_signage_filename(it, boxes, revision=revision, stage="PRODUCTION", ext="svg")
            (prod_dir / prod_svg_name).write_text(prod_svg_str, encoding="utf-8")
            p_res = _svg_to_pdf_and_png(
                prod_svg_str,
                boxes["doc_media_mm"][0],
                boxes["doc_media_mm"][1],
                boxes["pdf_trimbox_mm"],
                prod_dir / prod_pdf_name,
            )
            if p_res["pdf_created"]:
                prod_pdf_audit = SP.inspect_generated_signage_pdf(
                    prod_dir / prod_pdf_name,
                    boxes,
                    expected_texts=[lr["identity"]["title"]["main_ko"]],
                    is_production=True,
                )
                if prod_pdf_audit["ok"]:
                    prod_pdf_rel = f"production/{prod_pdf_name}"
                    production_files.append(prod_pdf_rel)
                else:
                    # PDF 사후 검수 실패 시 즉시 발주 파일 폐기
                    (prod_dir / prod_pdf_name).unlink(missing_ok=True)
                    lr["readiness"]["can_produce_order_files"] = False
                    lr["readiness"]["stage"] = "PROOF_ONLY"
                    lr["readiness"]["blockers"].extend(prod_pdf_audit["errors"])
            else:
                prod_pdf_audit = {"status": "unverified_no_pdf_renderer", "ok": True, "warnings": ["WeasyPrint 미설치 환경으로 벡터 SVG 발주 원고만 생성하고 PDF 상자 검사는 미검증으로 기록합니다."]}
                prod_pdf_rel = f"production/{prod_svg_name}"
                production_files.append(prod_pdf_rel)

        if lr["readiness"]["approval_invalidated"]:
            revoked_alerts.append({
                "id": iid,
                "previous_hash": lr["readiness"]["previous_approved_hash"],
                "current_hash": lr["readiness"]["current_spec_hash"],
                "reprint_alert": lr["readiness"]["reprint_alert"],
            })

        # 무대 현수막일 때 동일 무대 비교용 대안 B도 함께 교정 생성 (7.1.A & F.2)
        alt_b_entry = None
        if lr["role"] == "stage" and stage_a_lr is None:
            stage_a_lr = lr
            if include_stage_alt_b:
                it_b = copy.deepcopy(it)
                it_b["id"] = f"{iid}-altB"
                it_b["variant"] = "B"
                stage_b_lr = layout_signage_item(data, it_b, site_dir=site)
                b_svg = render_signage_svg(stage_b_lr, mode="PROOF")
                b_pdf_name = format_signage_filename(it_b, stage_b_lr["boxes"], revision=revision, stage="PROOF", ext="pdf")
                b_png_name = format_signage_filename(it_b, stage_b_lr["boxes"], revision=revision, stage="PROOF", ext="png")
                (proof_dir / format_signage_filename(it_b, stage_b_lr["boxes"], revision=revision, stage="PROOF", ext="svg")).write_text(b_svg, encoding="utf-8")
                _svg_to_pdf_and_png(
                    b_svg,
                    stage_b_lr["boxes"]["doc_trim_mm"][0],
                    stage_b_lr["boxes"]["doc_trim_mm"][1],
                    [0.0, 0.0, stage_b_lr["boxes"]["doc_trim_mm"][0], stage_b_lr["boxes"]["doc_trim_mm"][1]],
                    proof_dir / b_pdf_name,
                    png_path=proof_dir / b_png_name,
                )
                alt_b_entry = {
                    "id": it_b["id"],
                    "variant": "B",
                    "proof_pdf": f"proof/{b_pdf_name}",
                    "proof_png": f"proof/{b_png_name}",
                    "group_photo_audit": stage_b_lr["group_photo_audit"],
                    "warnings": stage_b_lr["readiness"]["technical_warnings"],
                }

        layouts_by_role.setdefault(lr["role"], []).append(lr)
        results.append({
            "id": iid,
            "role": lr["role"],
            "variant": lr["variant"],
            "purpose": it.get("purpose") or "",
            "size_mm": lr["size_mm"],
            "size_displays": lr["size_displays"],
            "scale_label": boxes["scale_label"],
            "doc_trim_mm": boxes["doc_trim_mm"],
            "doc_media_mm": boxes["doc_media_mm"],
            "proof_svg": f"proof/{proof_svg_name}",
            "proof_pdf": f"proof/{proof_pdf_name}" if render_info["pdf_created"] else "",
            "proof_png": f"proof/{proof_png_name}" if render_info["png_created"] else "",
            "detail_swatch_png": f"proof/{swatch_name}" if render_info.get("swatch_created") else "",
            "guide_svg": f"guides/{guide_svg_path.name}",
            "guide_png": f"guides/{guide_png_path.name}",
            "production_pdf": prod_pdf_rel,
            "proof_pdf_audit": proof_pdf_audit,
            "production_pdf_audit": prod_pdf_audit,
            "typography_metrics": lr["typography_metrics"],
            "group_photo_audit": lr["group_photo_audit"],
            "omitted_items_rationale": lr["omitted_items_rationale"],
            "recovery_log": lr["recovery_log"],
            "readiness": lr["readiness"],
            "stage_alternative_b": alt_b_entry,
        })

    # 4) 가상 무대 A/B 비교 모형 및 건물 입구·복도 설치 모형 렌더링
    mockups_generated = {}
    if stage_a_lr and stage_b_lr:
        stage_cmp_svg = render_stage_ab_comparison_mockup_svg(stage_a_lr, stage_b_lr)
        sc_svg_p = mockup_dir / "mockup-stage-A-vs-B-same-stage.svg"
        sc_png_p = mockup_dir / "mockup-stage-A-vs-B-same-stage.png"
        sc_svg_p.write_text(stage_cmp_svg, encoding="utf-8")
        _svg_to_pdf_and_png(stage_cmp_svg, 335.0, 300.0, [0, 0, 335, 300], mockup_dir / "_tmp_sc.pdf", png_path=sc_png_p)
        (mockup_dir / "_tmp_sc.pdf").unlink(missing_ok=True)
        mockups_generated["stage_ab_comparison_svg"] = f"mockups/{sc_svg_p.name}"
        mockups_generated["stage_ab_comparison_png"] = f"mockups/{sc_png_p.name}"

    ent_list = layouts_by_role.get("entrance") or []
    cor_list = layouts_by_role.get("corridor") or []
    if stage_a_lr and ent_list and cor_list:
        c_reg = cor_list[0]
        c_hall = cor_list[1] if len(cor_list) > 1 else cor_list[0]
        suite_svg = render_onsite_suite_mockup_svg(stage_a_lr, ent_list[0], c_reg, c_hall)
        su_svg_p = mockup_dir / "mockup-entrance-and-corridor-suite.svg"
        su_png_p = mockup_dir / "mockup-entrance-and-corridor-suite.png"
        su_svg_p.write_text(suite_svg, encoding="utf-8")
        _svg_to_pdf_and_png(suite_svg, 335.0, 165.0, [0, 0, 335, 165], mockup_dir / "_tmp_su.pdf", png_path=su_png_p)
        (mockup_dir / "_tmp_su.pdf").unlink(missing_ok=True)
        mockups_generated["entrance_corridor_svg"] = f"mockups/{su_svg_p.name}"
        mockups_generated["entrance_corridor_png"] = f"mockups/{su_png_p.name}"

    # 5) 발주 가능 항목이 1개 이상일 때만 업체 전달서(VENDOR_ORDER_SHEET.md)를 production/ 안에 생성
    if production_files:
        lines = [
            f"# 현장 인쇄물 업체 전달서 — {EE.tx(data.get('title'), 'ko')}",
            "",
            "| 설치 ID | 면 | 실제 완성 크기(mm) | 원고 축척 | 문서 완성선(TrimBox) | 도련 포함(MediaBox) | 파일명 | 규격 해시 |",
            "|---|---|---|---|---|---|---|---|",
        ]
        for r in results:
            if r["production_pdf"]:
                it_match = next(x for x in raw_items if x.get("id") == r["id"])
                lines.append(
                    f"| {r['id']} | {it_match.get('face') or 'front'} | {r['size_mm'][0]:g}×{r['size_mm'][1]:g} mm | "
                    f"{r['scale_label']} | {r['doc_trim_mm'][0]:g}×{r['doc_trim_mm'][1]:g} mm | "
                    f"{r['doc_media_mm'][0]:g}×{r['doc_media_mm'][1]:g} mm | `{Path(r['production_pdf']).name}` | `{r['readiness']['current_spec_hash']}` |"
                )
        (prod_dir / "VENDOR_ORDER_SHEET.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    # 6) 전체 검사 결과표 및 미확정 항목 보고서 저장
    ident = EE.resolve_shared_identity(data)
    summary = {
        "version": "4.1",
        "slug": data.get("slug"),
        "title_ko": ident["title"]["ko"],
        "shared_identity": ident,
        "production_ready_count": len(production_files),
        "production_files": production_files,
        "revoked_or_invalidated_items": revoked_alerts,
        "mockups": mockups_generated,
        "vendor_inquiry_template_ko": SP.VENDOR_INQUIRY_TEMPLATE_KO,
        "items": results,
    }
    (out / "signage-inspection-report.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    md_lines = [
        f"# 현장 인쇄물 교정·사전검증 보고서 — {ident['title']['ko']}",
        "",
        f"- 공통 디자인 정체성 해시: `{ident['identity_hash']}` (모티프: `{ident['motif_family']}`, 서체: `{ident['typography']['title_font']}`, 강조색: `{ident['colors']['accent']}`)",
        f"- 무대 조명 색상 보정 기록: {ident['colors']['print_color_note']}",
        f"- 발주 가능(`PRODUCTION`) 파일 수: **{len(production_files)}개** (미확정 항목이 남아 있는 동안 발주 폴더는 생성되지 않습니다)",
        "",
        "## 품목별 검수 상태",
        "",
        "| 품목 ID | 용도 | 완성 치수(환산) | 원고 축척 / 문서 크기 | 판정 단계 | 주요 미확정·보류 사유 |",
        "|---|---|---|---|---|---|",
    ]
    for r in results:
        reasons = r["readiness"]["blockers"] + r["readiness"]["pending_checks"][:2] + r["readiness"]["missing_approvals"][:2]
        reason_str = " / ".join(reasons) if reasons else "전 항목 승인·검증 통과"
        md_lines.append(
            f"| `{r['id']}` | {r['role']} ({r['variant']}) | {' × '.join(r['size_displays'])} | "
            f"{r['scale_label']} ({r['doc_trim_mm'][0]:g}×{r['doc_trim_mm'][1]:g}mm) | **{r['readiness']['stage']}** | {reason_str} |"
        )
    md_lines.extend([
        "",
        "## 대표 원화 현수막 확대 해상도 대조 (v4.3)",
        "",
        f"- 판정: **{AL.audit_banner_raster_dpi(data.get('artwork_manifest'), 6000.0, 900.0)['action']}** ({AL.audit_banner_raster_dpi(data.get('artwork_manifest'), 6000.0, 900.0)['effective_ppi']} PPI vs 업체 권장 {AL.audit_banner_raster_dpi(data.get('artwork_manifest'), 6000.0, 900.0)['vendor_min_ppi']} PPI)",
        f"- 사유: {AL.audit_banner_raster_dpi(data.get('artwork_manifest'), 6000.0, 900.0)['reason_ko']}",
        "",
        "## 제작 업체 사양 확인용 문의 문안",
        "",
        f"> {SP.VENDOR_INQUIRY_TEMPLATE_KO}",
        "",
    ])
    summary["banner_raster_dpi_audit"] = AL.audit_banner_raster_dpi(data.get("artwork_manifest"), 6000.0, 900.0)
    (out / "signage-inspection-report.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out / "SIGNAGE_PREFLIGHT_REPORT.md").write_text("\n".join(md_lines), encoding="utf-8")
    return summary


def preview_signage_for_web_studio(data, role="stage", variant="A", width_input="6000mm", height_input="900mm", purpose="lecture_hall", direction="right", show_guide=False):
    """웹 편집기(Pyodide) 실시간 미리보기·검사용: 외부 바이너리 없이 순수 벡터 SVG와 사전검증 결과를 즉시 반환한다."""
    items = (data.get("signage") or {}).get("items") if isinstance(data.get("signage"), dict) else None
    target_item = None
    if isinstance(items, list):
        for cand in items:
            if isinstance(cand, dict) and cand.get("role") == role:
                if role != "corridor" or (cand.get("purpose") or "lecture_hall") == purpose:
                    target_item = copy.deepcopy(cand)
                    break
    if target_item is None:
        defaults = build_default_signage_items(data)
        target_item = next((x for x in defaults if x["role"] == role and (role != "corridor" or x.get("purpose") == purpose)), defaults[0])

    target_item["variant"] = variant
    target_item["sizeInput"] = [str(width_input), str(height_input)]
    if role == "corridor":
        target_item["purpose"] = purpose
        target_item["direction"] = None if direction in (None, "", "null", "unknown") else direction

    lr = layout_signage_item(data, target_item, site_dir=None)
    svg_doc = render_signage_svg(lr, mode="GUIDE" if show_guide else "PROOF")
    stage_ab_svg = ""
    if role == "stage":
        lr_a = layout_signage_item(data, target_item, site_dir=None, variant_override="A")
        lr_b = layout_signage_item(data, target_item, site_dir=None, variant_override="B")
        stage_ab_svg = render_stage_ab_comparison_mockup_svg(lr_a, lr_b)

    return {
        "svg": svg_doc,
        "stage_ab_mockup_svg": stage_ab_svg,
        "size_mm": lr["size_mm"],
        "size_displays": lr["size_displays"],
        "boxes": lr["boxes"],
        "typography_metrics": lr["typography_metrics"],
        "group_photo_audit": lr["group_photo_audit"],
        "omitted_items_rationale": lr["omitted_items_rationale"],
        "recovery_log": lr["recovery_log"],
        "readiness": lr["readiness"],
        "vendor_inquiry_ko": SP.VENDOR_INQUIRY_TEMPLATE_KO,
    }


def main():
    ap = argparse.ArgumentParser(description="conference-site 4.1 현장 인쇄물(무대·입구·복도) 교정본 및 검증 생성기")
    ap.add_argument("site", help="행사 폴더 경로 (예: sites/example-2027)")
    ap.add_argument("--out", default="", help="출력 폴더 (기본값: dist/<slug>/signage — 공개 웹 폴더와 반드시 분리)")
    ap.add_argument("--rev", type=int, default=1, help="교정 번호 (기본값: 1 -> r01)")
    args = ap.parse_args()

    site = Path(args.site)
    data = json.loads((site / "conference.json").read_text(encoding="utf-8"))
    slug = str(data.get("slug") or site.name)
    out = Path(args.out) if args.out else (Path("dist") / f"{slug}-onsite-signage")

    rep = build_signage_suite(site, out, revision=args.rev)
    print(f"OK    signage suite ({len(rep['items'])} items) -> {out}")
    print(f"      production_ready_count = {rep['production_ready_count']} (0 when unconfirmed/example specs remain)")
    for r in rep["items"]:
        print(f"      - {r['id']} [{r['role']} {r['variant']}] {r['size_mm'][0]:g}x{r['size_mm'][1]:g}mm -> {r['readiness']['stage']} ({r['proof_pdf'] or r['proof_svg']})")


if __name__ == "__main__":
    main()
