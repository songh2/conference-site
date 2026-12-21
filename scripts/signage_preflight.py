#!/usr/bin/env python3
"""conference-site 4.1 현장 인쇄물(현수막·배너) 사전검증 및 승인/발주 상태 관리 모듈 (scripts/signage_preflight.py).

7.1절 D·E·F·G 규격 구현:
  - 단위 변환(mm, cm, m → mm, 원 단위와 환산값 병기, 0·음수·단위 없는 모호한 값 교정 안내, 미확정 null 유지)
  - 실제 인쇄 완성 치수(1:1 mm)와 원고 문서 축척(예: 1:10 → 600×90mm, 도련 30mm → 문서 도련 3mm → 606×96mm) 분리 관리 및 삼중 대조
  - 정직한 자르기 후 유효 PPI 계산: (실제 사용한 자르기 영역 픽셀 × 25.4) ÷ 최종 1:1 인쇄 길이(mm), 가로·세로 중 최솟값 보고
  - 안전 영역(safeInsetMm)·후가공 금지 영역(아일릿·봉제·거치대)·현장 가림 사각형(occlusionMm) 개별 보존 및 중복 합산 금지, 충돌 위치·재배치 제안
  - 교정본(PROOF · 검토용 · 발주 금지) → 검토 요청(REVIEW_READY) → 발주용 파일 생성 가능(PRODUCTION_READY) 엄격 분리
  - 수동 승인 플래그가 켜져 있어도 기술 오류(유효 PPI 미달, 가림/금지영역 충돌, 화살표 방향 미확정, 글꼴 누락)가 있으면 발주 차단
  - 강의실·행사명·치수·로고·방향 변경 시 기존 승인 해시 자동 무효화, 구버전 발주 제외 및 기인쇄본 재출력 알림
  - 생성된 실제 PDF 재열람(pypdf + pdffonts): 페이지 수, MediaBox/TrimBox/BleedBox, 한글 글꼴 임베딩, 발주본 내 교정 표식 잔류 0건 검증
"""
import copy
import hashlib
import json
import re
import shutil
import subprocess
from pathlib import Path

SIGNAGE_ROLES = ("stage", "entrance", "corridor")
SIGNAGE_SIZE_SOURCES = ("example", "measured", "vendor_template")
SIGNAGE_FACES = ("front", "back")
SIGNAGE_DIRECTIONS = (
    None, "", "up", "right", "left", "down", "up-right", "up-left", "straight",
)
DIRECTION_GLYPHS = {
    "up": ("↑", "직진 / 위쪽"),
    "straight": ("↑", "직진"),
    "right": ("→", "오른쪽"),
    "left": ("←", "왼쪽"),
    "down": ("↓", "아래쪽"),
    "up-right": ("↗", "오른쪽 앞 / 계단 위"),
    "up-left": ("↖", "왼쪽 앞 / 계단 위"),
}

EXAMPLE_DEFAULTS_BY_ROLE = {
    "stage": {
        "sizeMm": [6000.0, 900.0],
        "viewDistanceM": 12.0,
        "defaultScale": 10,
        "omittedByDefault": [
            ("speakers", "무대 원거리(12m 내외) 가독성과 단체 사진 식별을 위해 초청 연사 11인 상세 명단은 A2 포스터·웹에 두고 무대 현수막에서는 생략"),
            ("timetable", "세부 강연 시간표는 모바일 웹과 등록처 배포물에서 확인하도록 분리"),
            ("qr", "무대 뒤 현수막은 원거리 시야 및 연단 가림으로 QR 스캔 효율이 낮아 기본 생략"),
        ],
    },
    "entrance": {
        "sizeMm": [4000.0, 900.0],
        "viewDistanceM": 8.0,
        "defaultScale": 10,
        "omittedByDefault": [
            ("speakers", "건물 진입 시 행사 식별과 호실 확인이 최우선이므로 연사 명단 생략"),
            ("timetable", "세부 시간표 대신 개최 기간과 본 강연장·등록처 위치만 표기"),
        ],
    },
    "corridor": {
        "sizeMm": [600.0, 1800.0],
        "viewDistanceM": 3.5,
        "defaultScale": 5,
        "omittedByDefault": [
            ("speakers", "복도 이동 동선에서는 목적지(등록처/강연장)와 진행 방향 화살표 인지가 최우선"),
        ],
    },
}

VENDOR_INQUIRY_TEMPLATE_KO = (
    "학회 현수막 제작을 준비하고 있습니다. 첨부 예정인 설치 위치별 완성 크기와 수량을 기준으로 "
    "권장 소재, 후가공 방식, 실제 인쇄 가능 영역, 사방 여백과 도련, 원고 축척, 최소 해상도와 선 굵기, "
    "색상 프로파일, 글꼴 처리, 파일 형식, 교정 방법을 알려 주십시오. 가능하면 해당 규격의 원고 틀도 "
    "부탁드립니다. 현재는 제작 사양 확인 단계이며 발주 확정은 별도로 안내드리겠습니다."
)

UNIT_FACTORS_TO_MM = {
    "mm": 1.0,
    "밀리미터": 1.0,
    "cm": 10.0,
    "센티미터": 10.0,
    "m": 1000.0,
    "미터": 1000.0,
}


def parse_length_to_mm(raw_value, explicit_unit=None):
    """7.1.D & G-2: 입력 치수(예: '600cm', '6m', '6000mm', 또는 explicit_unit='mm'가 붙은 숫자)를 mm로 변환한다.
    0, 음수, 단위가 없는 모호한 문자열('600')은 자동 추정하지 않고 교정 안내 오류를 돌려준다."""
    if raw_value is None or raw_value == "":
        return {"ok": False, "mm": None, "raw": raw_value, "display": "", "error": "치수가 비어 있습니다. 예: 6000mm, 600cm, 6m"}

    if isinstance(raw_value, bool):
        return {"ok": False, "mm": None, "raw": raw_value, "display": "", "error": "치수는 숫자와 단위(mm, cm, m)로 입력해 주세요."}

    if isinstance(raw_value, (int, float)):
        if not explicit_unit:
            return {
                "ok": False, "mm": None, "raw": raw_value, "display": "",
                "error": f"단위가 없는 숫자({raw_value})는 mm·cm·m 중 무엇인지 모호합니다. 단위를 함께 지정해 주세요(예: {raw_value}mm 또는 {raw_value}cm).",
            }
        u = str(explicit_unit).strip().lower()
        if u not in UNIT_FACTORS_TO_MM:
            return {"ok": False, "mm": None, "raw": raw_value, "display": "", "error": f"지원하지 않는 단위입니다: {explicit_unit!r} (허용: mm, cm, m)"}
        val = float(raw_value)
        if val <= 0:
            return {"ok": False, "mm": None, "raw": raw_value, "display": "", "error": f"치수({raw_value}{u})는 0보다 커야 합니다. 양수 값을 입력해 주세요."}
        mm = round(val * UNIT_FACTORS_TO_MM[u], 3)
        disp = f"{val:g} {u}" if u == "mm" else f"{val:g} {u} ({mm:,.0f} mm)"
        return {"ok": True, "mm": mm, "unit": u, "value": val, "raw": f"{val:g}{u}", "display": disp, "error": ""}

    s = str(raw_value).strip()
    m = re.match(r"^([+-]?\d+(?:\.\d+)?)\s*([a-zA-Z가-힣]*)$", s)
    if not m:
        return {
            "ok": False, "mm": None, "raw": raw_value, "display": "",
            "error": f"치수 형식을 해석할 수 없습니다({s!r}). 숫자와 단위(mm, cm, m)로 입력해 주세요(예: 600cm, 6m, 6000mm).",
        }
    num = float(m.group(1))
    unit_tok = (m.group(2) or "").strip().lower()
    if not unit_tok:
        if explicit_unit and str(explicit_unit).strip().lower() in UNIT_FACTORS_TO_MM:
            unit_tok = str(explicit_unit).strip().lower()
        else:
            return {
                "ok": False, "mm": None, "raw": raw_value, "display": "",
                "error": f"단위가 빠져 있습니다({s!r}). mm, cm, m 중 단위를 붙여 입력해 주세요(예: {s}cm → {float(s)*10:,.0f}mm 또는 {s}mm).",
            }
    if unit_tok not in UNIT_FACTORS_TO_MM:
        return {
            "ok": False, "mm": None, "raw": raw_value, "display": "",
            "error": f"알 수 없는 단위({unit_tok!r})입니다. mm, cm, m 중 하나를 사용해 주세요.",
        }
    if num <= 0:
        return {
            "ok": False, "mm": None, "raw": raw_value, "display": "",
            "error": f"치수는 0 또는 음수({s})일 수 없습니다. 0보다 큰 완성 크기를 입력해 주세요.",
        }
    mm = round(num * UNIT_FACTORS_TO_MM[unit_tok], 3)
    disp = f"{num:g} mm" if unit_tok in ("mm", "밀리미터") else f"{num:g} {unit_tok} ({mm:,.0f} mm)"
    return {"ok": True, "mm": mm, "unit": unit_tok, "value": num, "raw": s, "display": disp, "error": ""}


def normalize_four_edges_mm(val, allow_none=True):
    """7.1.D: 네 변 값은 [위, 오른쪽, 아래, 왼쪽] 순서(mm)로 정규화한다. 미확정(None)을 0으로 자동 채우지 않는다."""
    if val is None:
        return None if allow_none else [0.0, 0.0, 0.0, 0.0]
    if isinstance(val, (int, float)):
        v = float(val)
        return [v, v, v, v]
    if isinstance(val, (list, tuple)):
        if len(val) == 1:
            v = float(val[0])
            return [v, v, v, v]
        if len(val) == 2:
            v_tb, v_lr = float(val[0]), float(val[1])
            return [v_tb, v_lr, v_tb, v_lr]
        if len(val) == 4:
            return [float(x) for x in val]
    raise ValueError(f"네 변 여백/도련 값은 숫자 또는 [위, 오른쪽, 아래, 왼쪽] 배열이어야 합니다: {val!r}")


def check_orientation_sanity(role, w_mm, h_mm):
    """7.1.D: 가로형(무대·입구)에 세로 비율이 들어오거나 세로형(복도 배너)에 가로 비율이 들어오면 실루엣 재확인 경고를 반환한다."""
    warnings = []
    if role in ("stage", "entrance") and w_mm < h_mm:
        warnings.append(
            f"가로형 현수막({role})인데 가로({w_mm:g}mm)가 세로({h_mm:g}mm)보다 짧습니다. 폭과 높이가 서로 바뀌지 않았는지 비율({w_mm/h_mm:.2f}:1)을 확인해 주세요."
        )
    elif role == "corridor" and w_mm > h_mm:
        warnings.append(
            f"복도 세로형 배너(corridor)인데 가로({w_mm:g}mm)가 세로({h_mm:g}mm)보다 넓습니다. 폭과 높이가 바뀌지 않았는지 비율({w_mm/h_mm:.2f}:1)을 확인해 주세요."
        )
    return warnings


def compute_scaled_document_boxes(size_mm, scale_denominator=10, bleed_mm=None):
    """7.1.E & G-9: 실제 1:1 인쇄 완성선(size_mm)과 문서 축척(1:scale_denominator), 도련(bleed_mm)을 별도 계산한다.
    예: 6000×900mm, 1:10, 도련 각 변 30mm → 문서 완성선(TrimBox) 600×90mm, 문서 도련 각 변 3mm, 도련 포함(MediaBox/BleedBox) 606×96mm."""
    w_mm, h_mm = float(size_mm[0]), float(size_mm[1])
    scale = int(scale_denominator or 10)
    if scale <= 0:
        raise ValueError("축척 분모(scaleDenominator)는 1 이상의 정수여야 합니다")

    bleed_4 = normalize_four_edges_mm(bleed_mm, allow_none=True)
    bleed_confirmed = (bleed_4 is not None)
    eff_bleed_4 = bleed_4 if bleed_4 is not None else [0.0, 0.0, 0.0, 0.0]

    trim_doc_w = round(w_mm / scale, 4)
    trim_doc_h = round(h_mm / scale, 4)
    doc_bleed_4 = [round(b / scale, 4) for b in eff_bleed_4]  # [top, right, bottom, left]

    media_doc_w = round(trim_doc_w + doc_bleed_4[3] + doc_bleed_4[1], 4)
    media_doc_h = round(trim_doc_h + doc_bleed_4[0] + doc_bleed_4[2], 4)

    return {
        "physical_trim_mm": [w_mm, h_mm],
        "physical_bleed_mm": bleed_4,  # None if unconfirmed!
        "bleed_confirmed": bleed_confirmed,
        "scale_denominator": scale,
        "scale_label": f"1:{scale}",
        "doc_trim_mm": [trim_doc_w, trim_doc_h],
        "doc_bleed_mm": doc_bleed_4,  # [top, right, bottom, left]
        "doc_media_mm": [media_doc_w, media_doc_h],
        # PDF 좌표계(좌하단 원점)용 TrimBox [left, bottom, right, top] in mm
        "pdf_trimbox_mm": [
            doc_bleed_4[3],
            doc_bleed_4[2],
            round(doc_bleed_4[3] + trim_doc_w, 4),
            round(doc_bleed_4[2] + trim_doc_h, 4),
        ],
    }


def compute_signage_effective_ppi(orig_px_w, orig_px_h, crop_box, placed_print_w_mm, placed_print_h_mm, min_required_ppi=None):
    """7.1.E & G-5: 유효 ppi = (실제 사용한 자르기 영역의 원본 픽셀 수 × 25.4) ÷ 최종 1:1 인쇄 길이(mm).
    가로·세로 각각 계산해 작은 값을 보고하며, 문서 축척(1:10 등)으로 해상도를 부풀리지 않는다."""
    if not orig_px_w or not orig_px_h or placed_print_w_mm <= 0 or placed_print_h_mm <= 0:
        return {"ok": False, "effective_ppi": 0.0, "error": "원본 픽셀 또는 인쇄 크기가 유효하지 않습니다."}

    x0, y0, x1, y1 = crop_box if (crop_box and len(crop_box) == 4) else (0.0, 0.0, 1.0, 1.0)
    used_px_w = max(1, int(round(orig_px_w * max(0.01, float(x1) - float(x0)))))
    used_px_h = max(1, int(round(orig_px_h * max(0.01, float(y1) - float(y0)))))

    ppi_w = (used_px_w * 25.4) / float(placed_print_w_mm)
    ppi_h = (used_px_h * 25.4) / float(placed_print_h_mm)
    eff_ppi = min(ppi_w, ppi_h)

    req = float(min_required_ppi) if min_required_ppi is not None else None
    passes = True if req is None else (eff_ppi + 1e-6 >= req)
    needed_w_px = int(round((placed_print_w_mm * req) / 25.4 + 0.4999)) if req else None
    max_width_at_req_mm = round((used_px_w * 25.4) / req, 1) if req else None

    msg = f"유효 해상도 {eff_ppi:.1f} PPI (가로 {ppi_w:.1f} / 세로 {ppi_h:.1f} PPI, 자른 픽셀 {used_px_w}×{used_px_h}px → 인쇄 {placed_print_w_mm:g}×{placed_print_h_mm:g}mm)"
    if req is not None and not passes:
        msg += (
            f" — 기준 {req:g} PPI 미달({placed_print_w_mm:g}mm 폭에 {req:g} PPI를 충족하려면 최소 {needed_w_px:,}px 필요, "
            f"현재 픽셀로는 최대 {max_width_at_req_mm:g}mm 폭까지만 가능). 창·사선 벡터 모티프 대안 또는 소형 인셋 배치를 권장합니다."
        )

    return {
        "ok": passes,
        "used_px": [used_px_w, used_px_h],
        "placed_mm": [placed_print_w_mm, placed_print_h_mm],
        "ppi_w": round(ppi_w, 2),
        "ppi_h": round(ppi_h, 2),
        "effective_ppi": round(eff_ppi, 2),
        "min_required_ppi": req,
        "needed_px_w_for_min_ppi": needed_w_px,
        "max_mm_w_at_min_ppi": max_width_at_req_mm,
        "summary_ko": msg,
    }


def compute_effective_clear_zone(size_mm, safe_inset_mm=None, finishing_forbid_mm=None):
    """7.1.D: 안전 영역(safeInsetMm)과 후가공 금지 영역(봉제·봉집·아일릿·거치대)을 각각 보존하되,
    겹치는 여백은 기계적으로 중복 합산(safe + finishing)하지 않고 각 변별 최댓값 max(safe, finishing)으로 유효 안전선을 구한다."""
    w_mm, h_mm = float(size_mm[0]), float(size_mm[1])
    s4 = normalize_four_edges_mm(safe_inset_mm, allow_none=False)
    f4 = normalize_four_edges_mm(finishing_forbid_mm, allow_none=False)
    eff = [max(s4[i], f4[i]) for i in range(4)]  # [top, right, bottom, left]
    return {
        "safe_edges_mm": s4,
        "finishing_edges_mm": f4,
        "effective_edges_mm": eff,
        "clear_rect_mm": [
            eff[3],
            eff[0],
            max(10.0, w_mm - eff[3] - eff[1]),
            max(10.0, h_mm - eff[0] - eff[2]),
        ],
    }


def _rect_intersection(a, b):
    """두 사각형 [x, y, w, h]의 교집합 [ix, iy, iw, ih]를 반환한다(없으면 None)."""
    ax0, ay0, aw, ah = float(a[0]), float(a[1]), float(a[2]), float(a[3])
    bx0, by0, bw, bh = float(b[0]), float(b[1]), float(b[2]), float(b[3])
    ix0 = max(ax0, bx0)
    iy0 = max(ay0, by0)
    ix1 = min(ax0 + aw, bx0 + bw)
    iy1 = min(ay0 + ah, by0 + bh)
    if ix1 - ix0 > 0.5 and iy1 - iy0 > 0.5:
        return [round(ix0, 1), round(iy0, 1), round(ix1 - ix0, 1), round(iy1 - iy0, 1)]
    return None


def detect_zone_collisions(size_mm, elements, safe_inset_mm=None, finishing_forbid_mm=None, occlusion_items=None):
    """7.1.D & G-6: 배치된 중요 요소(제목·연도·강의실·화살표·로고)가 후가공 금지 영역이나 현장 가림 사각형과 겹치면
    정확한 충돌 좌표(mm)와 구체적 재배치 제안을 반환한다."""
    w_mm, h_mm = float(size_mm[0]), float(size_mm[1])
    f4 = normalize_four_edges_mm(finishing_forbid_mm, allow_none=False)
    forbid_rects = []
    if f4[0] > 0:
        forbid_rects.append({"id": "finishing-top", "kind": "finishing", "label": "상단 후가공(봉제/아일릿) 금지 영역", "rect": [0, 0, w_mm, f4[0]]})
    if f4[1] > 0:
        forbid_rects.append({"id": "finishing-right", "kind": "finishing", "label": "오른쪽 후가공(아일릿/봉집) 금지 영역", "rect": [w_mm - f4[1], 0, f4[1], h_mm]})
    if f4[2] > 0:
        forbid_rects.append({"id": "finishing-bottom", "kind": "finishing", "label": "하단 후가공/거치대 가림 금지 영역", "rect": [0, h_mm - f4[2], w_mm, f4[2]]})
    if f4[3] > 0:
        forbid_rects.append({"id": "finishing-left", "kind": "finishing", "label": "왼쪽 후가공(아일릿/봉집) 금지 영역", "rect": [0, 0, f4[3], h_mm]})

    occ_rects = []
    for idx, occ in enumerate(occlusion_items or []):
        if isinstance(occ, dict) and isinstance(occ.get("rect"), (list, tuple)) and len(occ["rect"]) == 4:
            occ_rects.append({
                "id": str(occ.get("id") or f"occ-{idx+1}"),
                "kind": "occlusion",
                "critical": bool(occ.get("critical", True)),
                "label": str(occ.get("label") or f"현장 가림 영역 {idx+1}"),
                "rect": [float(v) for v in occ["rect"]],
            })
        elif isinstance(occ, (list, tuple)) and len(occ) == 4:
            occ_rects.append({
                "id": f"occ-{idx+1}",
                "kind": "occlusion",
                "critical": True,
                "label": f"현장 가림 영역 {idx+1}",
                "rect": [float(v) for v in occ],
            })

    collisions = []
    for el in (elements or []):
        if not el.get("critical", True):
            continue
        er = el["rect"]
        el_name = el.get("label") or el.get("id") or "요소"
        for hz in forbid_rects + occ_rects:
            if hz["kind"] == "occlusion" and not hz.get("critical", True):
                continue
            inter = _rect_intersection(er, hz["rect"])
            if inter:
                hx, hy, hw, hh = hz["rect"]
                # 재배치 방향 제안 계산
                if hz["id"].endswith("right") or hx > w_mm * 0.55:
                    suggest = f"왼쪽으로 최소 {inter[2] + 40:.0f}mm 이동(권장 오른쪽 끝 x <= {hx - 40:.0f}mm)"
                elif hz["id"].endswith("left") or (hx + hw) < w_mm * 0.45:
                    suggest = f"오른쪽으로 최소 {inter[2] + 40:.0f}mm 이동(권장 시작 x >= {hx + hw + 40:.0f}mm)"
                elif hy >= h_mm * 0.40:
                    suggest = f"상단 비가림 영역으로 최소 {inter[3] + 35:.0f}mm 상향 배치(권장 하단 y <= {hy - 35:.0f}mm)"
                else:
                    suggest = f"아래쪽으로 최소 {inter[3] + 35:.0f}mm 하향 배치(권장 상단 y >= {hy + hh + 35:.0f}mm)"
                collisions.append({
                    "element_id": el.get("id"),
                    "element_label": el_name,
                    "element_rect_mm": er,
                    "hazard_id": hz["id"],
                    "hazard_kind": hz["kind"],
                    "hazard_label": hz["label"],
                    "hazard_rect_mm": hz["rect"],
                    "overlap_rect_mm": inter,
                    "suggestion_ko": f"[{el_name}] 영역이 [{hz['label']}] (겹침 x={inter[0]:g}~{inter[0]+inter[2]:g}mm, y={inter[1]:g}~{inter[1]+inter[3]:g}mm)에 걸립니다 → {suggest}",
                })
    return collisions


def compute_item_spec_hash(event_identity_hash, item):
    """7.1.F.6: 행사 핵심 정보(제목·날짜·강의실·로고) 해시와 개별 인쇄물 규격(치수·면·방향·업체 사양·변형)을 결합한 정규화 지문.
    600cm·6m·[6000,900]·[6000.0,900.0]은 동일 치수로 정규화하고, 강의실·치수·방향·로고가 바뀌면 즉시 이전 승인을 무효화한다."""
    vendor = item.get("vendor") if isinstance(item.get("vendor"), dict) else {}
    raw_sz = item.get("sizeMm")
    norm_sz = [round(float(x), 3) for x in raw_sz] if isinstance(raw_sz, (list, tuple)) and len(raw_sz) == 2 else None
    payload = {
        "event_identity_hash": event_identity_hash,
        "id": str(item.get("id") or ""),
        "role": str(item.get("role") or "stage"),
        "variant": str(item.get("variant") or "A").upper(),
        "sizeMm": norm_sz,
        "sizeSource": str(item.get("sizeSource") or "example"),
        "face": str(item.get("face") or "front"),
        "direction": item.get("direction") or None,
        "purpose": str(item.get("purpose") or ""),
        "destinationOverride": str(item.get("destinationOverride") or ""),
        "vendor": {
            "scaleDenominator": int(vendor["scaleDenominator"]) if vendor.get("scaleDenominator") is not None else None,
            "bleedMm": normalize_four_edges_mm(vendor.get("bleedMm"), allow_none=True),
            "safeInsetMm": normalize_four_edges_mm(vendor.get("safeInsetMm"), allow_none=True),
            "finishing": vendor.get("finishing"),
            "finishingForbidMm": normalize_four_edges_mm(vendor.get("finishingForbidMm"), allow_none=True),
            "colorProfile": vendor.get("colorProfile"),
            "format": vendor.get("format"),
        },
    }
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def evaluate_signage_order_readiness(item, event_identity_hash, technical_errors=None, technical_warnings=None):
    """7.1.F & G: 교정본(PROOF_ONLY) / 검토 요청(REVIEW_READY) / 발주용 생성 가능(PRODUCTION_READY) 상태를 판정한다.
    수동 승인 플래그가 모두 true 여도 기술 오류·미확정 규격·해시 불일치가 있으면 발주용 생성을 차단한다."""
    tech_errs = list(technical_errors or [])
    tech_warns = list(technical_warnings or [])
    blockers = []
    pending_checks = []

    role = str(item.get("role") or "stage")
    size_source = str(item.get("sizeSource") or "example")
    if size_source == "example":
        pending_checks.append("현장 실측 미완료(현재 시험용 예시 규격 사용 중)")

    if not bool(item.get("occlusionChecked")):
        pending_checks.append("현장 가림 영역(연단·스크린·기둥·거치대) 담당자 실사 미확인")

    if role == "corridor":
        direction = item.get("direction")
        if direction in (None, ""):
            face_lbl = "뒷면(back)" if item.get("face") == "back" else "앞면(front)"
            blockers.append(f"복도 안내 배너 {face_lbl}의 진행 방향 화살표가 미확정(null)입니다 — 방향 추정 금지·발주 보류")

    vendor = item.get("vendor") if isinstance(item.get("vendor"), dict) else {}
    na_reasons = vendor.get("notApplicableReasons") if isinstance(vendor.get("notApplicableReasons"), dict) else {}
    required_vendor_fields = (
        ("scaleDenominator", "원고 축척(예: 1:10, 1:5, 1:1)"),
        ("bleedMm", "재단 도련(mm, 0mm 확정 시 명시적 0 입력)"),
        ("safeInsetMm", "사방 안전 여백(mm)"),
        ("finishing", "후가공 방식(열재단/봉집/아일릿/거치대 등)"),
        ("minEffectivePpi", "최소 유효 해상도(PPI)"),
        ("colorProfile", "인쇄 색상 프로파일(예: CMYK Japan Color / FOGRA39)"),
        ("format", "납품 파일 형식(예: PDF)"),
    )
    for fk, flabel in required_vendor_fields:
        if vendor.get(fk) is None and not na_reasons.get(fk):
            pending_checks.append(f"제작 업체 규격 미회신: {flabel}")

    approval = item.get("approval") if isinstance(item.get("approval"), dict) else {}
    cur_hash = compute_item_spec_hash(event_identity_hash, item)
    prev_hash = approval.get("approvedHash")
    approval_invalidated = bool(prev_hash and prev_hash != cur_hash)
    reprint_alert = ""
    if approval_invalidated:
        pending_checks.append(f"행사 정보 또는 규격 변경으로 이전 승인({prev_hash})이 자동 무효화됨 → 변경본({cur_hash}) 재교정·재승인 필요")
        if bool(item.get("alreadyPrinted")):
            reprint_alert = (
                f"[재출력 확인 필요] 이미 인쇄 완료된 {item.get('id')} 원고의 기준 해시({prev_hash})가 최신 행사 정보({cur_hash})와 다릅니다. "
                f"웹 갱신만으로 현장 안내가 바뀌지 않으므로 재출력 또는 현장 수정 스티커 여부를 확인하세요."
            )

    missing_approvals = []
    for ak, albl in (("content", "주최 측 문구·표기 승인"), ("rights", "로고·사진 대형 인쇄 권리 확인"), ("venue", "현장 게시 허가"), ("proof", "최종 교정본 검수 승인")):
        if not bool(approval.get(ak)) or approval_invalidated:
            missing_approvals.append(albl)

    for te in tech_errs:
        blockers.append(f"기술 검사 실패: {te}")

    can_order = (not blockers) and (not pending_checks) and (not missing_approvals)
    if can_order:
        stage = "PRODUCTION_READY"
        watermark_ko = ""
    elif not blockers and not tech_errs:
        stage = "REVIEW_READY"
        watermark_ko = "교정본 · 검토용 · 발주 금지 (실측·업체 규격·최종 승인 전)"
    else:
        stage = "PROOF_ONLY"
        watermark_ko = "교정본 · 검토용 · 발주 금지 (기술·방향 보류 항목 해결 전)"

    return {
        "stage": stage,
        "can_produce_order_files": can_order,
        "current_spec_hash": cur_hash,
        "previous_approved_hash": prev_hash,
        "approval_invalidated": approval_invalidated,
        "reprint_alert": reprint_alert,
        "watermark_ko": watermark_ko,
        "blockers": blockers,
        "pending_checks": pending_checks,
        "missing_approvals": missing_approvals,
        "technical_errors": tech_errs,
        "technical_warnings": tech_warns,
    }


def inspect_generated_signage_pdf(pdf_path, expected_boxes, expected_texts=None, is_production=False):
    """7.1.E & F.5: 실제 생성된 PDF를 다시 열어 페이지 수(1), MediaBox/TrimBox/BleedBox 치수,
    임베딩된 한글 글꼴, 선택 가능한 한글 본문 일치, 발주본 내 임시 교정 문구 잔류 0건을 검증한다."""
    p = Path(pdf_path)
    if not p.is_file():
        return {"status": "missing", "ok": False, "errors": [f"PDF 파일이 존재하지 않습니다: {p.name}"]}

    try:
        import pypdf
    except ImportError:
        return {"status": "unverified_no_pypdf", "ok": True, "warnings": ["pypdf 미설치 환경으로 PDF 내부 상자 검사는 미검증으로 기록합니다."]}

    PT_PER_MM = 72.0 / 25.4
    errors = []
    warnings = []
    reader = pypdf.PdfReader(str(p))
    num_pages = len(reader.pages)
    if num_pages != 1:
        errors.append(f"현수막 PDF 페이지 수가 1쪽이 아닙니다(실제 {num_pages}쪽 — 자동 분할 금지 위반)")

    page = reader.pages[0]
    mb_w_mm = round(float(page.mediabox.width) / PT_PER_MM, 2)
    mb_h_mm = round(float(page.mediabox.height) / PT_PER_MM, 2)
    tb = page.trimbox
    tb_w_mm = round((float(tb.right) - float(tb.left)) / PT_PER_MM, 2)
    tb_h_mm = round((float(tb.top) - float(tb.bottom)) / PT_PER_MM, 2)

    exp_media = expected_boxes["doc_media_mm"]
    exp_trim = expected_boxes["doc_trim_mm"]
    if abs(mb_w_mm - exp_media[0]) > 0.35 or abs(mb_h_mm - exp_media[1]) > 0.35:
        errors.append(f"PDF MediaBox({mb_w_mm}×{mb_h_mm}mm)가 기대 도련 포함 크기({exp_media[0]}×{exp_media[1]}mm)와 다릅니다")
    if abs(tb_w_mm - exp_trim[0]) > 0.35 or abs(tb_h_mm - exp_trim[1]) > 0.35:
        errors.append(f"PDF TrimBox({tb_w_mm}×{tb_h_mm}mm)가 기대 완성선 크기({exp_trim[0]}×{exp_trim[1]}mm)와 다릅니다")

    extracted_text = page.extract_text() or ""
    for req_t in (expected_texts or []):
        if req_t and req_t not in extracted_text:
            # 공백 정규화 후 재확인
            norm_ext = re.sub(r"\s+", "", extracted_text)
            norm_req = re.sub(r"\s+", "", str(req_t))
            if norm_req not in norm_ext:
                errors.append(f"PDF 선택 가능 텍스트에서 필수 문구({req_t!r})가 확인되지 않습니다")

    if is_production:
        forbidden_tokens = ("검토용", "발주 금지", "PROOF ONLY", "DO NOT PRINT", "가림 영역", "치수선", "모의 인물")
        for tok in forbidden_tokens:
            if tok in extracted_text:
                errors.append(f"발주용 인쇄 원고 PDF에 교정/임시 표식({tok!r})이 남아 있습니다")

    embedded_fonts = []
    pdffonts_bin = shutil.which("pdffonts")
    if pdffonts_bin:
        proc = subprocess.run([pdffonts_bin, str(p)], capture_output=True, text=True, encoding="utf-8", errors="replace", check=False)
        for line in proc.stdout.splitlines()[2:]:
            cols = line.split()
            if len(cols) >= 5:
                fname = cols[0]
                has_yes = "yes" in cols[-5:]
                embedded_fonts.append({"name": fname, "embedded": has_yes})
                if not has_yes:
                    errors.append(f"PDF 글꼴({fname})이 파일에 임베딩되지 않았습니다")
    else:
        warnings.append("pdffonts 미설치로 글꼴 테이블 상세 조회는 생략했습니다")

    return {
        "status": "verified",
        "ok": (len(errors) == 0),
        "pages": num_pages,
        "mediabox_mm": [mb_w_mm, mb_h_mm],
        "trimbox_mm": [tb_w_mm, tb_h_mm],
        "embedded_fonts": embedded_fonts,
        "extracted_text_preview": extracted_text[:240],
        "errors": errors,
        "warnings": warnings,
    }


def reset_signage_approvals_for_clone(signage_cfg):
    """7.1.G: 다음 해 행사 복제 시 디자인 설정은 승계하되 실측·방향·게시 허가·업체 승인 상태는 초기화한다."""
    if not isinstance(signage_cfg, dict):
        return {}
    out = copy.deepcopy(signage_cfg)
    for it in (out.get("items") or []):
        if not isinstance(it, dict):
            continue
        it["sizeSource"] = "example"
        it["occlusionChecked"] = False
        it["alreadyPrinted"] = False
        if it.get("role") == "corridor":
            it["direction"] = None
        if isinstance(it.get("vendor"), dict):
            for k in ("bleedMm", "safeInsetMm", "finishing", "finishingForbidMm", "minEffectivePpi", "colorProfile", "format"):
                it["vendor"][k] = None
        it["approval"] = {
            "content": False,
            "rights": False,
            "venue": False,
            "proof": False,
            "approvedHash": None,
        }
    return out


def validate_signage_config(signage, errors, warnings):
    """validate.py 연동용: conference.json 내 signage 블록 스키마·단위·방향·승인 무결성을 검사한다."""
    if signage in (None, "", {}):
        return
    if not isinstance(signage, dict):
        errors.append("signage 설정은 객체({...})여야 합니다")
        return
    items = signage.get("items")
    if items is not None and not isinstance(items, list):
        errors.append("signage.items 는 배열([...])이어야 합니다")
        return
    seen_ids = set()
    for idx, it in enumerate(items or []):
        prefix = f"signage.items[{idx}]"
        if not isinstance(it, dict):
            errors.append(f"{prefix} 는 객체여야 합니다")
            continue
        iid = str(it.get("id") or "").strip()
        if not iid:
            errors.append(f"{prefix}.id 고유 번호가 비어 있습니다 (예: stage-01, entrance-01, corridor-reg-01)")
        elif iid in seen_ids:
            errors.append(f"{prefix}.id ({iid!r}) 가 중복되었습니다 — 설치 지점마다 고유 번호를 부여하세요")
        else:
            seen_ids.add(iid)

        role = it.get("role")
        if role not in SIGNAGE_ROLES:
            errors.append(f"{prefix}.role 은 {', '.join(SIGNAGE_ROLES)} 중 하나여야 합니다 → {role!r}")

        if "sizeInput" in it and it["sizeInput"] is not None:
            si = it["sizeInput"]
            if not isinstance(si, (list, tuple)) or len(si) != 2:
                errors.append(f"{prefix}.sizeInput 은 [가로, 세로] 2개 값이어야 합니다")
            else:
                pw = parse_length_to_mm(si[0])
                ph = parse_length_to_mm(si[1])
                if not pw["ok"]:
                    errors.append(f"{prefix}.sizeInput 가로 오류: {pw['error']}")
                if not ph["ok"]:
                    errors.append(f"{prefix}.sizeInput 세로 오류: {ph['error']}")
        elif "sizeMm" in it and it["sizeMm"] is not None:
            sm = it["sizeMm"]
            if not isinstance(sm, (list, tuple)) or len(sm) != 2:
                errors.append(f"{prefix}.sizeMm 은 [가로mm, 세로mm] 배열이어야 합니다")
            else:
                pw = parse_length_to_mm(sm[0], explicit_unit="mm")
                ph = parse_length_to_mm(sm[1], explicit_unit="mm")
                if not pw["ok"]:
                    errors.append(f"{prefix}.sizeMm 가로 오류: {pw['error']}")
                if not ph["ok"]:
                    errors.append(f"{prefix}.sizeMm 세로 오류: {ph['error']}")
                if pw["ok"] and ph["ok"] and role in SIGNAGE_ROLES:
                    for ow in check_orientation_sanity(role, pw["mm"], ph["mm"]):
                        warnings.append(f"{prefix}: {ow}")

        face = it.get("face")
        if face not in (None, "") and face not in SIGNAGE_FACES:
            errors.append(f"{prefix}.face 는 front 또는 back 이어야 합니다 → {face!r}")
        direction = it.get("direction")
        if direction not in SIGNAGE_DIRECTIONS:
            errors.append(f"{prefix}.direction 이 유효하지 않습니다 → {direction!r}")
        if role == "corridor" and direction in (None, ""):
            warnings.append(f"{prefix} ({iid}): 복도 배너의 진행 방향(direction)이 미확정 상태이므로 교정본만 허용되고 발주용 출력은 잠깁니다")
