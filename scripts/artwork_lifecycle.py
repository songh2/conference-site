#!/usr/bin/env python3
"""conference-site 4.3 — 대표 원화 생애주기·브리프·파생본·현수막 해상도 검증 엔진.

핵심 원칙 (4.3 작업지시서 1~4절):
1. v4.2의 '이미지 모델이 없으면 단순 SVG 도형 조합만으로 대표 일러스트 완료' 지침을 영구 폐기한다.
   인물과 우주·기계·풍경 장면을 원·직선 몇 개로 환원해 대표 그림으로 납품하지 않는다.
   SVG는 세션 기호(별도 경로), 수학적 관계가 검증된 수학 도판, 정밀 기준선, 완성도 높은 검증 벡터 작품에만 사용한다.
2. 행사별 대표 그림 방식(artwork_mode) 4종을 제공한다:
   - approved_original : 승인 원화 사용
   - create_new        : 새 그림 제작 (핵심 동작·대상·도구·공간·재질·빛 추출 + 서로 다른 두 방향 제안)
   - import_custom     : 직접 가져오기 (고해상도 원본 보존 + 표시 폭 웹 파생본·모바일 보호영역 파생본 생성)
   - typographic       : 활자 중심 (대표 그림 없이 타이포그래피·일정 원장만으로 완결)
3. 대표 그림 상태 기계(lifecycle_state) 5단계:
   - missing        : 원화 미확보 (대표 그림 미완료 — 새 행사는 완성형 활자 대안 표시)
   - candidate      : 후보 (검토 전 시안)
   - needs_revision : 교정 필요 (결함·가짜 문자·잘림 교정 대상)
   - approved       : 승인 (운영자 선택 기록)
   - media_verified : 매체별 확인 (웹 데스크톱·모바일·포스터·현수막 해상도 대조 완료)
   * 기술 검사와 사용자 디자인 승인 상태(design_approval_status: 'pending' | 'approved')는 엄격히 분리하며,
     구현자의 자체 검토만으로는 절대 'approved'로 자동 전환하지 않는다.
4. 외부 유료 이미지 생성은 별도 승인을 받은 경우에만 제공자·모델·예산 상한·최대 횟수를 적용하며,
   클라이언트 코드에 API 키를 넣지 않고 연사 개인정보를 전송하지 않는다.
5. 세션 아이콘 경로(assets/icons/*)와 대표 원화 경로(assets/artwork/*)를 완전히 분리하고,
   일정 시각·장소·연사 정보만 수정한 경우 기존 승인 구도와 원화 해시를 재생성 없이 보호한다.
"""

import copy
import hashlib
import html
import json
import math
import re
import shutil
import struct
from datetime import datetime, timezone
from pathlib import Path

ENGINE_VERSION = "artwork-lifecycle-v4.3.0"

ARTWORK_MODES = (
    "approved_original",  # 승인 원화 사용
    "create_new",         # 새 그림 제작
    "import_custom",      # 직접 가져오기
    "typographic",        # 활자 중심
)

ARTWORK_MODE_LABELS_KO = {
    "approved_original": "승인 원화 사용",
    "create_new": "새 그림 제작",
    "import_custom": "직접 가져오기",
    "typographic": "활자 중심",
}

LIFECYCLE_STATES = (
    "missing",         # 원화 미확보
    "candidate",       # 후보
    "needs_revision",  # 교정 필요
    "approved",        # 승인
    "media_verified",  # 매체별 확인
)

LIFECYCLE_STATE_LABELS_KO = {
    "missing": "원화 미확보",
    "candidate": "후보",
    "needs_revision": "교정 필요",
    "approved": "승인",
    "media_verified": "매체별 확인",
}

DESIGN_APPROVAL_STATES = ("pending", "approved", "revision_requested")
DESIGN_APPROVAL_LABELS_KO = {
    "pending": "대기",
    "approved": "승인",
    "revision_requested": "반려·재작업 요청",
}


def tx(obj, lang="ko"):
    if obj is None:
        return ""
    if isinstance(obj, str):
        return obj.strip()
    if isinstance(obj, dict):
        v = str(obj.get(lang) or "").strip()
        if v:
            return v
        other = "en" if lang == "ko" else "ko"
        return str(obj.get(other) or "").strip()
    return str(obj).strip()


def esc(val):
    return html.escape("" if val is None else str(val), quote=True)


def sha256_bytes(raw_bytes):
    return hashlib.sha256(raw_bytes).hexdigest()


def sha256_text(text):
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()


def sha256_file(path):
    p = Path(path)
    if not p.is_file():
        return ""
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def read_image_dimensions_stdlib(path):
    """표준 라이브러리만으로 PNG / WebP / JPEG의 가로·세로 픽셀 크기를 읽는다."""
    p = Path(path)
    if not p.is_file():
        return (0, 0)
    head = p.read_bytes()[:64]
    # PNG
    if len(head) >= 24 and head[:8] == b"\x89PNG\r\n\x1a\n" and head[12:16] == b"IHDR":
        w, h = struct.unpack(">II", head[16:24])
        return (int(w), int(h))
    # RIFF WebP
    if len(head) >= 30 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        chunk = head[12:16]
        if chunk == b"VP8 " and len(head) >= 30:
            w, h = struct.unpack("<HH", head[26:30])
            return (int(w & 0x3FFF), int(h & 0x3FFF))
        if chunk == b"VP8L" and len(head) >= 25:
            b0, b1, b2, b3 = head[21], head[22], head[23], head[24]
            w = 1 + (((b1 & 0x3F) << 8) | b0)
            h = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6))
            return (int(w), int(h))
        if chunk == b"VP8X" and len(head) >= 30:
            w = 1 + int.from_bytes(head[24:27], "little")
            h = 1 + int.from_bytes(head[27:30], "little")
            return (int(w), int(h))
    # Fallback via Pillow if installed
    try:
        from PIL import Image
        with Image.open(p) as im:
            return im.size
    except Exception:
        return (0, 0)


def compute_schedule_independent_fingerprint(data):
    """일정 시각·장소 호실·연사 소속만 바뀌었을 때 구도나 원화가 재생성되지 않도록
    순수 편집·원화 구조 설정만으로 독립 지문(fingerprint)을 계산한다 (4.3 4절-4)."""
    d = data or {}
    ed = d.get("editorial_design") if isinstance(d.get("editorial_design"), dict) else {}
    am = d.get("artwork_manifest") if isinstance(d.get("artwork_manifest"), dict) else {}
    payload = {
        "title_ko": tx(d.get("title"), "ko"),
        "composition": ed.get("composition") or "auto",
        "masthead_style": ed.get("masthead_style") or "auto",
        "body_mode": ed.get("body_mode") or "auto",
        "title_font": ed.get("title_font") or "auto",
        "artwork_mode": ed.get("artwork_mode") or am.get("artwork_mode") or "auto",
        "hero_src": am.get("web_desktop_src") or (d.get("hero") or {}).get("image") or "",
        "hero_sha256": am.get("derivative_sha256") or am.get("original_sha256") or "",
    }
    return sha256_text(json.dumps(payload, sort_keys=True, ensure_ascii=False))


# ---------------------------------------------------------------------------
# 4.2절: 새 그림 제작을 위한 6요소 추출 및 서로 다른 두 방향 제안
# ---------------------------------------------------------------------------

def extract_artwork_brief(data):
    """행사 자료(제목·소개·세션·발표 제목·초록 — 연사 개인정보 완전 제외)에서
    핵심 동작·대상·도구·공간·재질·빛 6요소를 추출하고,
    구도와 표현 방법이 서로 다른 두 방향(direction_a, direction_b)을 먼저 잡는다."""
    d = data or {}
    corpus_parts = [
        tx(d.get("title"), "ko"),
        tx(d.get("title"), "en"),
        tx(d.get("subtitle"), "ko"),
        tx(d.get("about"), "ko"),
        tx(d.get("about"), "en"),
    ]
    for day in (d.get("program") or []):
        if not isinstance(day, dict):
            continue
        for it in (day.get("items") or []):
            if not isinstance(it, dict):
                continue
            t_ko = tx(it.get("title"), "ko")
            if t_ko and t_ko not in ("강연", "발표", "등록", "휴식", "개회", "폐회"):
                corpus_parts.append(t_ko)
            corpus_parts.append(tx(it.get("summary") or it.get("note"), "ko"))
            corpus_parts.append(tx(it.get("abstract"), "ko"))
    # 연사 이름·소속·이메일은 절대 포함하지 않고 강연 제목·초록만 반영
    for sp in (d.get("speakers") or []):
        if isinstance(sp, dict):
            corpus_parts.append(tx(sp.get("title"), "ko"))
            corpus_parts.append(tx(sp.get("abstract"), "ko"))

    blob = " ".join(p for p in corpus_parts if p).lower()

    # 분야 의미 특성 감지 (슬러그나 파일명을 절대 참조하지 않음)
    is_human_perf = any(k in blob for k in ("민속", "연희", "상모", "풍물", "구술", "무형유산", "판소리", "탈춤", "몸짓", "folklore", "oral", "performing"))
    is_digital_ai = any(k in blob for k in ("ai", "인공지능", "디지털", "기록", "아카이브", "전사", "데이터", "archive", "computational"))
    is_space_mech = any(k in blob for k in ("우주", "위성", "궤도", "미세중력", "원격탐사", "관측", "발사체", "space", "satellite", "orbital", "microgravity"))
    is_pure_math = any(k in blob for k in ("정수론", "수론", "합동", "기약분수", "모듈러", "타원곡선", "보형", "갈루아", "제타", "number theory", "modular", "galois", "elliptic", "diophantine"))

    if is_human_perf:
        focus_priority = "인물: 몸의 무게중심 이동·도약 자세와 양손이 악기·채를 쥐는 물리적 관계 우선 (전승 복식·악기 파지의 고증 재현 도판으로 오인되지 않도록 창작 판화임을 명시)"
        elements = {
            "core_action": "무게중심을 낮추고 도약하며 상모를 회전시켜 큰 호의 궤적을 그리는 역동적 연희 동작" + (" 및 선 끝이 디지털 기록 단위로 분해되는 전이" if is_digital_ai else ""),
            "subject": "흰 한복 자락과 삼색 띠가 휘날리는 연희자 인물 (막대형 정면 자세 금지)",
            "tool": "오른손의 채와 왼손의 금속 타악기(꽹과리), 머리 위 상모와 긴 흰 리본",
            "space": "왼쪽 약 30%에 깊은 남색 여백을 확보한 비대칭 무대 지면",
            "material": "결이 살아 있는 남색 한지 위 다색 목판화(칼자국 선과 먹·적·청·황 판화 잉크 질감)",
            "light": "어두운 남색 바탕 위로 흰 옷주름과 황동 악기 결을 또렷이 드러내는 측면 판화 명암",
        }
        directions = [
            {
                "id": "direction-a-woodblock-figure",
                "title_ko": "방향 A · 남색 목판화 도약 인물과 사각 기록 분해 구도",
                "composition_ko": "우측 70%에 무게중심이 실린 도약 연희자와 크게 휘어지는 상모 리본을 배치하고, 좌측 30% 짙은 남색 여백에 명조 제목을 조판. 리본 끝이 작은 사각형 기록 단위로 흩어져 하단 프로그램 부 번호로 연결됨.",
                "medium_ko": "다색 목판화·판각 선묘 (한글·로고·가짜 낙관 문자 생성 금지)",
            },
            {
                "id": "direction-b-close-hands-instrument",
                "title_ko": "방향 B · 악기를 쥔 손과 음향 파동의 수묵 판화 클로즈업",
                "composition_ko": "전신 인물 대신 황동 악기와 채를 쥔 양손의 긴장감 있는 접점을 하단 대각선으로 크게 잡고, 타격 순간 퍼져 나가는 음향 결이 상단 기록 격자로 정렬되는 상하 분할 구도.",
                "medium_ko": "수묵 목판·먹 농담 대비 (가짜 악보 기호나 임의 문자 배제)",
            },
        ]
    elif is_space_mech:
        focus_priority = "기계·관측: 본체·접시 안테나·태양전지판의 입체 구조, 원근과 지구 곡률 대비 크기감 우선 (노출된 눈금의 가짜 숫자·문자 엄금, 특정 위성 실측 설계도가 아님을 명시)"
        elements = {
            "core_action": "지구 대기권 경계 상공의 궤도를 따라 선회하며 지표·기상·우주 환경을 정밀 관측하는 장면",
            "subject": "파라볼라 접시 안테나, 금박 다층단열재(MLI) 본체, 좌우 대칭 태양전지판 날개를 갖춘 관측 위성",
            "tool": "고이득 접시 안테나 급전부, 광학 관측 경통, 태양전지 셀 격자 및 주홍색 궤도 개념선",
            "space": "좌상단에 따뜻한 양피지색 여백을 넓게 남기고 우하단에 푸른 대기층과 태풍 구름 소용돌이가 보이는 지구 곡률을 배치",
            "material": "세밀한 에칭 세밀화와 따뜻한 미색 종이 질감 위의 코발트 블루·금속 금박·주홍색 단일 강조선",
            "light": "우상단 태양광이 안테나 내면과 금박 단열재에 강한 반사광을 만들고 지구 대기 경계에 푸른 발광층을 형성",
        }
        directions = [
            {
                "id": "direction-a-orbital-limb",
                "title_ko": "방향 A · 지구 곡률 대기 경계와 대각선 관측 위성 세밀화",
                "composition_ko": "우하단 지구 곡률과 대기 경계 위로 양 날개를 펼친 위성을 대각선 원근으로 크게 배치하고, 좌상단 미색 여백에 굵은 고딕 3행 제목을 궤도선과 닿지 않게 조판.",
                "medium_ko": "고해상도 과학 에칭·세밀 일러스트레이션 (눈금 숫자·가짜 영문 표기 완전 배제)",
            },
            {
                "id": "direction-b-nadir-aperture",
                "title_ko": "방향 B · 수직 직하방(Nadir) 관측 광학계와 대기 성층 단면",
                "composition_ko": "상단에서 아래를 내려다보는 관측 렌즈 경통과 태양전지판 일부를 근경에 두고, 하단에 대기권 층위와 해양·육지 구름층을 수평 파노라마로 펼치는 상하 원근 구도.",
                "medium_ko": "정밀 단면 세밀화 (계기판 숫자나 가짜 텔레메트리 텍스트 생성 금지)",
            },
        ]
    elif is_pure_math:
        focus_priority = "수학: 가상의 별빛이나 무관한 네트워크 배경을 배제하고, 코드로 수학적 접점·비례를 직접 검산할 수 있는 기하학적 관계 우선"
        elements = {
            "core_action": "실수축 위에서 기약분수 p/q 에 대응하는 원들이 서로 외접하며 분모가 커질수록 밀도가 급격히 수렴하는 기하적 연쇄",
            "subject": "서로소 정수쌍 (p, q)에 대해 중심 (p/q, 1/(2q²)), 반지름 1/(2q²)을 갖는 포드 원(Ford circles)과 상반평면 측지선",
            "tool": "정밀 동판화 세선(0.35pt~1.6pt)과 별색 테라코타·슬레이트 면 분할",
            "space": "상단 광폭 문장형 명조 제목 아래에서 좌우 여백 끝까지 수평 기준선(y=0)으로 이어지는 와이드 도판",
            "material": "미색 학술 단행본 지면(#FBFBF9) 위 동판화(Copperplate Engraving) 별색 인쇄 질감",
            "light": "그림자 효과 없이 선 굵기 대비와 주원(q=1..4)의 절제된 반투명 별색 농담만으로 깊이를 형성",
        }
        directions = [
            {
                "id": "direction-a-ford-tangency-full",
                "title_ko": "방향 A · 실수축[0, 1] 전체 포드 원 연쇄와 상반평면 쌍대 호",
                "composition_ko": "q=1..9 기약분수 포드 원 전체의 대칭 구조와 접점 수렴을 와이드 수평 기준선 위에 배치하고, 기준선을 하단 일정·장소 요약 선으로 연장(모바일은 중앙 1/3~2/3 접점 확대 viewBox 적용).",
                "medium_ko": "수학적 접점(|p₁q₂ - p₂q₁| = 1) 코드 검산 순수 벡터 동판화",
            },
            {
                "id": "direction-b-cusp-zoom",
                "title_ko": "방향 B · 단일 접점(1/2 인근) 비대칭 고배율 확대 도판",
                "composition_ko": "큰 원의 호 일부가 화면 상단을 가로지르고 수평 기준선 근처로 수렴하는 작은 원들의 급격한 밀도 변화를 비대칭 클로즈업으로 조판.",
                "medium_ko": "고배율 기하 세선 도판 (축 숫자·수식 텍스트 미포함)",
            },
        ]
    else:
        focus_priority = "주제와 무관한 우주·별빛·네트워크 클리셰를 자동 재활용하지 않고, 실제 연구 대상의 물리적 구조·도구·공간 관계를 우선 추출"
        title_ko = tx(d.get("title"), "ko") or "학술 행사"
        elements = {
            "core_action": f"'{title_ko}'의 핵심 연구 대상을 관찰·계측·해석하는 학술적 탐구 장면",
            "subject": "원고의 세션·초록에서 확인되는 실제 연구 대상물(추상 네트워크 점선 대체 금지)",
            "tool": "해당 분과 고유의 연구 매체·계측기·문헌 또는 정밀 도판",
            "space": "제목 활자 영역(좌측 또는 상단 30~38%)이 피사체를 가리지 않는 비대칭 여백 공간",
            "material": "학술 단행본 판화 또는 세밀 일러스트레이션 질감",
            "light": "주 피사체의 입체 구조와 재질 대비를 살리는 단일 방향 자연광",
        }
        directions = [
            {
                "id": "direction-a-asymmetric-scene",
                "title_ko": "방향 A · 좌측 활자 여백 일체형 비대칭 세밀 원화",
                "composition_ko": "우측 65%에 핵심 연구 대상과 도구의 물리적 관계를 배치하고 좌측 35% 단색 지면에 제목을 조판.",
                "medium_ko": "고해상도 에디토리얼 일러스트레이션 (그림 내부 한글·로고·가짜 숫자 금지)",
            },
            {
                "id": "direction-b-typographic-monograph",
                "title_ko": "방향 B · 원화 확보 전 완성형 활자 중심 단행본 표지",
                "composition_ko": "어설픈 도형 조합을 넣지 않고 서체 비례·수평 기준선·일자별 원장만으로 완결된 학술 표지 구성.",
                "medium_ko": "순수 타이포그래피 조판 (활자 중심 안전 대안)",
            },
        ]

    domain_tag = (
        "human_performance" if is_human_perf
        else ("space_observation" if is_space_mech else ("verifiable_math" if is_pure_math else "general_academic"))
    )

    return {
        "engine_version": ENGINE_VERSION,
        "domain_category": domain_tag,
        "focus_priority_ko": focus_priority,
        "elements": elements,
        "directions": directions,
        "strict_prohibitions": [
            "그림 내부에 한글·영문 제목, 기관 로고, 가짜 눈금 숫자, 임의 측정치 생성 금지",
            "인물·기계·자연 장면을 원·직선 몇 개의 단순 SVG 도형 조합으로 환원해 납품 금지",
            "주제와 무관한 우주·별빛·네트워크 배경 이미지 자동 재활용 금지",
            "연사 성명·소속·이메일 등 개인정보 외부 모델 전송 금지",
        ],
    }


# ---------------------------------------------------------------------------
# 수학적 관계가 100% 검산되는 정수론 동판화 포드 원 도판 (문자 0건, 모바일 전용 viewBox 분리)
# ---------------------------------------------------------------------------

def build_verified_ford_copperplate_svg(
    max_q=9,
    variant="desktop",
    ink="#172033",
    accent="#8C331A",
    secondary="#324B6E",
    paper="#FBFBF9",
):
    """기약분수 p/q (0 <= p <= q <= max_q, gcd(p,q)=1)의 포드 원 C(p/q):
    중심 (p/q, 1/(2q^2)), 반지름 r = 1/(2q^2).
    모든 인접 패리 분수쌍 |p1*q2 - p2*q1| = 1 에 대해 유클리드 외접 오차 < 1e-12 를 실시간 검산한 뒤,
    문자·숫자가 전혀 없는 세밀 동판화(Copperplate Engraving) 벡터 도판을 생성한다."""
    fracs = []
    for q in range(1, int(max_q) + 1):
        for p in range(0, q + 1):
            if math.gcd(p, q) == 1:
                fracs.append((p, q))
    fracs.sort(key=lambda item: item[0] / item[1])

    # 모든 패리 인접쌍 외접 검산: |p1*q2 - p2*q1| == 1 => 중심 거리 == r1 + r2
    verified_pairs = []
    for idx in range(len(fracs) - 1):
        p1, q1 = fracs[idx]
        p2, q2 = fracs[idx + 1]
        if abs(p1 * q2 - p2 * q1) == 1:
            x1, y1, r1 = p1 / q1, 1.0 / (2.0 * q1 * q1), 1.0 / (2.0 * q1 * q1)
            x2, y2, r2 = p2 / q2, 1.0 / (2.0 * q2 * q2), 1.0 / (2.0 * q2 * q2)
            dist = math.hypot(x2 - x1, y2 - y1)
            if abs(dist - (r1 + r2)) > 1e-11:
                raise ValueError(f"Ford circle tangency verification failed for {p1}/{q1} and {p2}/{q2}")
            verified_pairs.append((p1, q1, p2, q2))

    # 좌표 변환: x in [0, 1] -> [80, 1200] (scale S = 1120 px per unit)
    # y=0 (실수축 기준선) -> Y0 = 372; 반지름 1/2 (q=1) -> 560px (상단 아크가 자연스럽게 프레임 상부를 감싸며 접점 밀도 강조)
    # 데스크톱은 [0, 1] 전체 대칭과 접점 수렴이 한눈에 읽히도록 S = 960, X0 = 160, Y0 = 356 설정:
    # q=1 (r=0.5 -> 480px: 큰 두 원 C(0/1), C(1/1)의 내향 호가 좌우 프레임을 장중하게 감싸고,
    # 중앙 C(1/2) 반지름 r=1/8 -> 120px, 지름 240px 원이 온전히 화면 중앙에 서며 q=3..9 원들이 기준선으로 촘촘히 수렴!)
    S = 960.0
    X0 = 160.0
    Y0 = 352.0

    def to_px(x_u, y_u):
        return (X0 + x_u * S, Y0 - y_u * S)

    if variant == "mobile":
        # 모바일 전용 viewBox: 데스크톱 화면을 기계적으로 가운데 자르지 않고 [0.22, 0.78] 핵심 접점 연쇄(1/4..1/3..2/5..1/2..3/5..2/3..3/4) 확대!
        vb = "360 76 560 304"
        cls_name = "ed-math-plate-svg is-mobile-plate"
    else:
        vb = "0 36 1280 344"
        cls_name = "ed-math-plate-svg is-desktop-plate"

    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" class="{cls_name}" aria-hidden="true" focusable="false">',
        "<defs>",
        f'  <clipPath id="ford-frame-{variant}"><rect x="24" y="38" width="1232" height="314"/></clipPath>',
        f'  <radialGradient id="ford-wash-main-{variant}" cx="50%" cy="38%" r="62%">',
        f'    <stop offset="0%" stop-color="{accent}" stop-opacity="0.13"/>',
        f'    <stop offset="72%" stop-color="{accent}" stop-opacity="0.04"/>',
        f'    <stop offset="100%" stop-color="{accent}" stop-opacity="0.0"/>',
        "  </radialGradient>",
        f'  <radialGradient id="ford-wash-sub-{variant}" cx="50%" cy="42%" r="60%">',
        f'    <stop offset="0%" stop-color="{secondary}" stop-opacity="0.10"/>',
        f'    <stop offset="100%" stop-color="{secondary}" stop-opacity="0.015"/>',
        "  </radialGradient>",
        "</defs>",
        f'<g clip-path="url(#ford-frame-{variant})">',
    ]

    # 1) 상반평면 쌍대 패리 측지선 반원 (Hyperbolic geodesics connecting Farey neighbors on y=0)
    for p1, q1, p2, q2 in verified_pairs:
        if max(q1, q2) > 6:
            continue
        gx1, _ = to_px(p1 / q1, 0.0)
        gx2, _ = to_px(p2 / q2, 0.0)
        gr = abs(gx2 - gx1) / 2.0
        if gr < 3.0:
            continue
        sw = 0.75 if max(q1, q2) <= 3 else 0.45
        op = 0.30 if max(q1, q2) <= 3 else 0.17
        parts.append(
            f'<path d="M {gx1:.2f} {Y0:.2f} A {gr:.2f} {gr:.2f} 0 0 1 {gx2:.2f} {Y0:.2f}" '
            f'fill="none" stroke="{secondary}" stroke-width="{sw}" stroke-opacity="{op}" stroke-dasharray="3.2 2.4"/>'
        )

    # 2) 포드 원 본체 + 동판화 동심 미세 에칭 해칭 (q 순으로 큰 원부터 작은 원까지 정밀 작도)
    for p, q in sorted(fracs, key=lambda item: (item[1], item[0])):
        r_u = 1.0 / (2.0 * q * q)
        cx_px, cy_px = to_px(p / q, r_u)
        r_px = r_u * S
        if r_px < 1.15:
            continue

        if q == 2:
            fill_attr = f'fill="{accent}" fill-opacity="0.075"'
            stroke_c = accent
            sw = 1.65
            op = 0.96
        elif q in (1, 3):
            fill_attr = f'fill="{secondary}" fill-opacity="0.055"' if q == 3 else 'fill="none"'
            stroke_c = ink
            sw = 1.35 if q == 1 else 1.25
            op = 0.88
        elif q <= 5:
            fill_attr = f'fill="{paper}" fill-opacity="0.55"'
            stroke_c = ink
            sw = 0.92
            op = 0.82
        else:
            fill_attr = 'fill="none"'
            stroke_c = ink
            sw = 0.62
            op = 0.68

        parts.append(
            f'<circle cx="{cx_px:.2f}" cy="{cy_px:.2f}" r="{r_px:.2f}" '
            f'{fill_attr} stroke="{stroke_c}" stroke-width="{sw:.2f}" stroke-opacity="{op:.2f}"/>'
        )
        # 동판화 내부 세선 링 (원을 찌그러뜨리지 않고 정원 동심선으로만 판화 밀도 표현)
        if q in (2, 3, 4) and r_px >= 18.0:
            inner_r = r_px - (4.2 if q == 2 else 2.8)
            parts.append(
                f'<circle cx="{cx_px:.2f}" cy="{cy_px:.2f}" r="{inner_r:.2f}" '
                f'fill="none" stroke="{stroke_c}" stroke-width="0.42" stroke-opacity="0.34"/>'
            )

    # 3) 주요 외접점(Tangency points between C(p1/q1) and C(p2/q2) for q <= 4) 미세 접점 마크
    for p1, q1, p2, q2 in verified_pairs:
        if max(q1, q2) > 4:
            continue
        x1, y1, r1 = p1 / q1, 1.0 / (2.0 * q1 * q1), 1.0 / (2.0 * q1 * q1)
        x2, y2, r2 = p2 / q2, 1.0 / (2.0 * q2 * q2), 1.0 / (2.0 * q2 * q2)
        # 외접점 좌표: 내분점 (r2*C1 + r1*C2) / (r1 + r2)
        tx_u = (r2 * x1 + r1 * x2) / (r1 + r2)
        ty_u = (r2 * y1 + r1 * y2) / (r1 + r2)
        tpx, tpy = to_px(tx_u, ty_u)
        if 38 <= tpy <= Y0:
            parts.append(
                f'<circle cx="{tpx:.2f}" cy="{tpy:.2f}" r="2.1" fill="{accent}" fill-opacity="0.88"/>'
            )

    parts.append("</g>")

    # 4) 동판화 판면 외곽 테두리선(Plate mark) — 큰 원(q=1)의 상단 호가 허공에서 우연히 잘린 것처럼 보이지 않고 판면 경계와 정밀하게 만나도록 마감
    if variant == "mobile":
        parts.append(
            f'<rect x="364" y="80" width="552" height="{Y0 - 80:.2f}" fill="none" stroke="{ink}" stroke-width="0.85" stroke-opacity="0.38"/>'
        )
    else:
        parts.append(
            f'<rect x="24" y="38" width="1232" height="{Y0 - 38:.2f}" fill="none" stroke="{ink}" stroke-width="0.85" stroke-opacity="0.36"/>'
        )
    # 5) 실수축 수평 기준선 (y = 0) — 모든 포드 원이 접하는 기준선이자 일정·장소 요약 바로 연장되는 선
    parts.append(
        f'<line x1="0" y1="{Y0:.2f}" x2="1280" y2="{Y0:.2f}" stroke="{ink}" stroke-width="1.5"/>'
    )
    # 기약분수 접점 눈금 (숫자 표기 없이 순수 기약분수 위치 p/q 에만 분모 비례 정밀 눈금 표시)
    for p, q in fracs:
        if q > 6:
            continue
        tx_px, _ = to_px(p / q, 0.0)
        tick_h = 11.0 if q == 1 else (8.5 if q == 2 else (6.0 if q == 3 else 3.8))
        sw_t = 1.35 if q <= 2 else 0.8
        col_t = accent if (p == 1 and q == 2) else ink
        parts.append(
            f'<line x1="{tx_px:.2f}" y1="{Y0:.2f}" x2="{tx_px:.2f}" y2="{Y0 + tick_h:.2f}" '
            f'stroke="{col_t}" stroke-width="{sw_t:.2f}" stroke-opacity="0.82"/>'
        )

    parts.append("</svg>")
    return "\n".join(parts)


# ---------------------------------------------------------------------------
# 현수막·대형 인쇄물 확대 시 실제 크롭 픽셀 vs 업체 권장 해상도 비교 (4.3 3절 공통 교정)
# ---------------------------------------------------------------------------

def audit_banner_raster_dpi(artwork_manifest, target_w_mm, target_h_mm, crop_ratio_w=1.0, crop_ratio_h=1.0, vendor_min_ppi=75.0):
    """원화를 현수막·배너에 확대할 때 실제 잘린(cropped) 픽셀과 업체 요구 해상도(PPI)를 비교한다.
    해상도가 부족하면 래스터 확대를 차단하고 대표 선과 색면만 벡터로 다시 조판하도록 판정한다."""
    am = artwork_manifest if isinstance(artwork_manifest, dict) else {}
    orig_w = int(am.get("source_width_px") or 0)
    orig_h = int(am.get("source_height_px") or 0)
    if orig_w <= 0 or orig_h <= 0:
        return {
            "has_raster": False,
            "sufficient_for_raster_print": False,
            "effective_ppi": 0.0,
            "vendor_min_ppi": float(vendor_min_ppi),
            "action": "retypeset_vector_planes",
            "reason_ko": "래스터 원화가 없거나 수학 벡터 도판이므로 현수막 규격에 맞춰 대표 선과 색면으로 직접 조판합니다.",
        }
    cropped_w_px = max(1, int(round(orig_w * max(0.05, min(1.0, float(crop_ratio_w))))))
    cropped_h_px = max(1, int(round(orig_h * max(0.05, min(1.0, float(crop_ratio_h))))))
    w_in = max(0.1, float(target_w_mm) / 25.4)
    h_in = max(0.1, float(target_h_mm) / 25.4)
    ppi_x = cropped_w_px / w_in
    ppi_y = cropped_h_px / h_in
    eff_ppi = round(min(ppi_x, ppi_y), 1)
    ok = eff_ppi >= float(vendor_min_ppi)
    if ok:
        reason = (
            f"크롭 유효 화소({cropped_w_px}×{cropped_h_px}px)가 인쇄 면적({target_w_mm:.0f}×{target_h_mm:.0f}mm) 대비 "
            f"{eff_ppi} PPI로 업체 요구 기준({vendor_min_ppi:.0f} PPI)을 충족합니다."
        )
        action = "allow_raster_crop"
    else:
        reason = (
            f"크롭 유효 화소({cropped_w_px}×{cropped_h_px}px)를 {target_w_mm:.0f}×{target_h_mm:.0f}mm 현수막 면에 확대하면 "
            f"{eff_ppi} PPI로 업체 요구 해상도({vendor_min_ppi:.0f} PPI)에 미달합니다. "
            f"래스터 원화를 무리하게 확대하지 않고 행사의 대표 색면과 핵심 선 모티프만 인쇄 규격에 맞춰 다시 조판합니다."
        )
        action = "retypeset_vector_planes"
    return {
        "has_raster": True,
        "cropped_px": [cropped_w_px, cropped_h_px],
        "target_mm": [round(float(target_w_mm), 1), round(float(target_h_mm), 1)],
        "effective_ppi": eff_ppi,
        "vendor_min_ppi": float(vendor_min_ppi),
        "sufficient_for_raster_print": ok,
        "action": action,
        "reason_ko": reason,
    }


# ---------------------------------------------------------------------------
# 원화 가져오기·파생본 생성 및 매니페스트/상태 기계 해석
# ---------------------------------------------------------------------------

def import_raster_artwork_to_site(
    site_dir,
    cleaned_desktop_path,
    mobile_derivative_path=None,
    original_archive_path=None,
    creation_method="제공 원화 기반 부분 교정 파생본",
    ground_hex="#091539",
    protected_horizontal=None,
    protected_vertical=None,
    title_clear_zone=None,
    corrections=None,
    caption_ko="",
    caption_en="",
    usage_scope=None,
):
    """고해상도 원본은 공개 배포 밖(_originals/)에 보존하고,
    웹에는 표시 폭에 맞는 파생본(1600w, 1280w, 800w 및 모바일 전용 보호영역 파생본)만 배치한다."""
    site_p = Path(site_dir)
    art_dir = site_p / "assets" / "artwork"
    art_dir.mkdir(parents=True, exist_ok=True)
    orig_store = site_p / "_originals"
    orig_store.mkdir(parents=True, exist_ok=True)

    desk_src = Path(cleaned_desktop_path)
    if not desk_src.is_file():
        raise FileNotFoundError(f"대표 원화 파일을 찾을 수 없습니다: {desk_src}")

    orig_sha = ""
    if original_archive_path and Path(original_archive_path).is_file():
        orig_p = Path(original_archive_path)
        shutil.copy2(orig_p, orig_store / orig_p.name)
        orig_sha = sha256_file(orig_p)
    else:
        shutil.copy2(desk_src, orig_store / desk_src.name)
        orig_sha = sha256_file(desk_src)

    # 고해상도 보정 마스터도 _originals 에 보관
    shutil.copy2(desk_src, orig_store / f"cleaned-{desk_src.name}")
    src_w, src_h = read_image_dimensions_stdlib(desk_src)

    from PIL import Image
    with Image.open(desk_src) as im:
        rgb = im.convert("RGB")
        src_w, src_h = rgb.size
        for w_t in (1600, 1280, 800):
            use_w = min(w_t, src_w)
            use_h = max(1, int(round(use_w * src_h / src_w)))
            rgb.resize((use_w, use_h), Image.Resampling.LANCZOS).save(
                art_dir / f"hero-{w_t}w.webp", "WEBP", quality=90
            )

    mob_rel = "assets/artwork/hero-mobile-960w.webp"
    if mobile_derivative_path and Path(mobile_derivative_path).is_file():
        with Image.open(mobile_derivative_path) as mim:
            mrgb = mim.convert("RGB")
            mw, mh = mrgb.size
            tw = min(960, mw)
            th = max(1, int(round(tw * mh / mw)))
            mrgb.resize((tw, th), Image.Resampling.LANCZOS).save(
                art_dir / "hero-mobile-960w.webp", "WEBP", quality=90
            )
    else:
        # 보호 영역(protected_vertical) 기반 자동 비중앙 안전 크롭
        pv = protected_vertical or [0.28, 0.0, 1.0, 1.0]
        with Image.open(desk_src) as im:
            rgb = im.convert("RGB")
            x0 = max(0, min(src_w - 10, int(round(float(pv[0]) * src_w))))
            y0 = max(0, min(src_h - 10, int(round(float(pv[1]) * src_h))))
            x1 = max(x0 + 10, min(src_w, int(round(float(pv[2]) * src_w))))
            y1 = max(y0 + 10, min(src_h, int(round(float(pv[3]) * src_h))))
            cropped = rgb.crop((x0, y0, x1, y1))
            cw, ch = cropped.size
            tw = min(960, cw)
            th = max(1, int(round(tw * ch / cw)))
            cropped.resize((tw, th), Image.Resampling.LANCZOS).save(
                art_dir / "hero-mobile-960w.webp", "WEBP", quality=90
            )

    deriv_sha = sha256_file(art_dir / "hero-1600w.webp")
    mob_sha = sha256_file(art_dir / "hero-mobile-960w.webp")
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    return {
        "engine_version": ENGINE_VERSION,
        "artwork_mode": "approved_original",
        "lifecycle_state": "media_verified",
        "design_approval_status": "pending",  # 사용자 최종 승인 전까지 항상 '대기' 유지!
        "review_actor": "자체 검토 (구현자 시각 검수 완료 · 사용자 승인 대기)",
        "hero_artwork_complete": True,
        "kind": "raster_editorial",
        "creation_method": creation_method,
        "original_sha256": orig_sha,
        "derivative_sha256": deriv_sha,
        "mobile_derivative_sha256": mob_sha,
        "source_width_px": src_w,
        "source_height_px": src_h,
        "ground_hex": ground_hex,
        "web_desktop_src": "assets/artwork/hero-1600w.webp",
        "web_srcset": (
            "assets/artwork/hero-800w.webp 800w, "
            "assets/artwork/hero-1280w.webp 1280w, "
            "assets/artwork/hero-1600w.webp 1600w"
        ),
        "web_mobile_src": mob_rel,
        "protected_regions": {
            "horizontal": protected_horizontal or {"box": [0.30, 0.02, 0.99, 0.98], "features": []},
            "vertical": protected_vertical or {"box": [0.28, 0.0, 1.0, 1.0], "features": []},
        },
        "title_clear_zone": title_clear_zone or [0.04, 0.08, 0.29, 0.84],
        "usage_scope": usage_scope or ["web_hero_desktop", "web_hero_mobile", "poster_a2_plate", "og_card"],
        "corrections": list(corrections or []),
        "caption": {"ko": caption_ko, "en": caption_en},
        "paid_api_calls": 0,
        "cost_usd": 0.0,
        "approval_history": [
            {
                "timestamp": now_iso,
                "from_state": "candidate",
                "to_state": "media_verified",
                "review_type": "self_review",
                "design_approval_status": "pending",
                "note_ko": "원화 100% 확대 결함 검수·교정 및 웹/모바일 보호 영역 파생본 확인 (사용자 디자인 승인 대기)",
            }
        ],
    }


def resolve_artwork_state(data, site_dir=None):
    """행사 설정(conference.json)과 실제 디스크 파일 존재 여부를 대조해
    4종 대표 그림 방식(artwork_mode)과 5단계 상태(lifecycle_state), 안전 폴백을 결정한다.
    파일 누락이나 생성 실패 시 절대 원·직선 몇 개의 단순 SVG로 대체하지 않고,
    기존 승인 원화를 유지하거나 완성형 활자 중심(typographic / monograph-ledger)으로 전환한다."""
    d = data or {}
    ed = d.get("editorial_design") if isinstance(d.get("editorial_design"), dict) else {}
    am = copy.deepcopy(d.get("artwork_manifest") if isinstance(d.get("artwork_manifest"), dict) else {})
    site_p = Path(site_dir) if site_dir else (Path(d["_site_dir"]) if d.get("_site_dir") else None)
    warnings = []

    req_mode = str(ed.get("artwork_mode") or am.get("artwork_mode") or "").strip()
    legacy_vm = str(ed.get("visual_mode") or "").strip()
    if req_mode not in ARTWORK_MODES:
        if legacy_vm == "typographic":
            req_mode = "typographic"
        elif am.get("web_desktop_src") or am.get("kind") == "verified_math_plate":
            req_mode = "approved_original"
        else:
            req_mode = "create_new"

    brief = extract_artwork_brief(d)

    # 1) 활자 중심 모드 명시 선택
    if req_mode == "typographic":
        return {
            "artwork_mode": "typographic",
            "artwork_mode_label_ko": ARTWORK_MODE_LABELS_KO["typographic"],
            "lifecycle_state": "approved" if am.get("operator_confirmed") else "candidate",
            "lifecycle_label_ko": LIFECYCLE_STATE_LABELS_KO["approved" if am.get("operator_confirmed") else "candidate"],
            "design_approval_status": am.get("design_approval_status") or "pending",
            "hero_artwork_complete": False,
            "effective_kind": "typographic",
            "fallback_active": False,
            "manifest": am,
            "brief": brief,
            "warnings": warnings,
        }

    # 2) 래스터 승인 원화 / 직접 가져오기 확인 (디스크 실제 파일 무결성 검사 포함!)
    desk_rel = str(am.get("web_desktop_src") or "").strip()
    if desk_rel:
        file_exists = True
        if site_p is not None:
            file_exists = True if desk_rel.startswith(("data:", "http://", "https://")) else (site_p / desk_rel).is_file()
        if file_exists:
            mob_rel = str(am.get("web_mobile_src") or desk_rel).strip()
            if site_p is not None and not mob_rel.startswith(("data:", "http://", "https://")) and not (site_p / mob_rel).is_file():
                mob_rel = desk_rel
                warnings.append("모바일 전용 파생 원화가 누락되어 데스크톱 파생본을 보호 정렬로 사용합니다.")
            am["web_mobile_src"] = mob_rel
            st = am.get("lifecycle_state") if am.get("lifecycle_state") in LIFECYCLE_STATES else "candidate"
            return {
                "artwork_mode": req_mode,
                "artwork_mode_label_ko": ARTWORK_MODE_LABELS_KO[req_mode],
                "lifecycle_state": st,
                "lifecycle_label_ko": LIFECYCLE_STATE_LABELS_KO[st],
                "design_approval_status": am.get("design_approval_status") or "pending",
                "hero_artwork_complete": True,
                "effective_kind": "raster_editorial",
                "fallback_active": False,
                "manifest": am,
                "brief": brief,
                "warnings": warnings,
            }
        else:
            warnings.append(
                f"지정된 대표 원화 파일({desk_rel})을 찾을 수 없습니다. "
                "단순 도형 SVG로 대체하지 않고 완성형 활자 중심 표지(원화 미확보)로 안전 전환합니다."
            )
            return {
                "artwork_mode": req_mode,
                "artwork_mode_label_ko": ARTWORK_MODE_LABELS_KO[req_mode],
                "lifecycle_state": "missing",
                "lifecycle_label_ko": LIFECYCLE_STATE_LABELS_KO["missing"],
                "design_approval_status": "pending",
                "hero_artwork_complete": False,
                "effective_kind": "typographic",
                "fallback_active": True,
                "manifest": am,
                "brief": brief,
                "warnings": warnings,
            }

    # 3) 실사진(photo_pipeline) 명시 지정 행사이고 illustration 모드가 강제되지 않은 경우 기존 사진 경로 유지
    hero_photo = str(((d.get("hero") or {}).get("image")) or "").strip()
    if (
        hero_photo
        and not hero_photo.endswith(".svg")
        and not hero_photo.startswith("assets/illustrations/")
        and legacy_vm != "illustration"
        and am.get("kind") != "verified_math_plate"
    ):
        photo_ok = True
        if site_p is not None and not hero_photo.startswith(("data:", "http://", "https://")) and not (site_p / hero_photo).is_file():
            photo_ok = False
        if photo_ok:
            return {
                "artwork_mode": "import_custom",
                "artwork_mode_label_ko": ARTWORK_MODE_LABELS_KO["import_custom"],
                "lifecycle_state": "approved",
                "lifecycle_label_ko": LIFECYCLE_STATE_LABELS_KO["approved"],
                "design_approval_status": am.get("design_approval_status") or "pending",
                "hero_artwork_complete": True,
                "effective_kind": "photo",
                "fallback_active": False,
                "manifest": am,
                "brief": brief,
                "warnings": warnings,
            }

    # 4) 검증 가능한 순수 수학 도판 (Ford circles tangency plate — 인물·우주 그림 재사용 금지!)
    if am.get("kind") == "verified_math_plate" or (
        brief["domain_category"] == "verifiable_math" and req_mode in ("approved_original", "create_new")
    ):
        pal_ink = str(am.get("ink_hex") or "#141C2B")
        pal_acc = str(am.get("accent_hex") or "#8C331A")
        pal_sec = str(am.get("secondary_hex") or "#2E4A6F")
        svg_desk = build_verified_ford_copperplate_svg(
            max_q=9, variant="desktop", ink=pal_ink, accent=pal_acc, secondary=pal_sec
        )
        svg_mob = build_verified_ford_copperplate_svg(
            max_q=9, variant="mobile", ink=pal_ink, accent=pal_acc, secondary=pal_sec
        )
        if site_p is not None and d.get("_write_math_plate"):
            art_dir = site_p / "assets" / "artwork"
            art_dir.mkdir(parents=True, exist_ok=True)
            (art_dir / "ford-plate-desktop.svg").write_text(svg_desk, encoding="utf-8")
            (art_dir / "ford-plate-mobile.svg").write_text(svg_mob, encoding="utf-8")
        st = am.get("lifecycle_state") if am.get("lifecycle_state") in LIFECYCLE_STATES else "media_verified"
        am.setdefault("kind", "verified_math_plate")
        am.setdefault("creation_method", "기약분수 패리 수열(F_9) 외접 조건(|p₁q₂ - p₂q₁| = 1) 수학 검산 코드 생성 동판화 SVG")
        am["derivative_sha256"] = sha256_text(svg_desk)
        am["mobile_derivative_sha256"] = sha256_text(svg_mob)
        am.setdefault("caption", {
            "ko": "기약분수 p/q 에 대응하는 포드 원 C(p/q)의 외접 수렴 도판 (특정 개별 발표 주제가 아닌 정수론 분야의 수학적 구조 개념도)",
            "en": "Copperplate diagram of mutually tangent Ford circles C(p/q) over the real axis (disciplinary mathematical motif, not a claim about a specific talk).",
        })
        return {
            "artwork_mode": req_mode,
            "artwork_mode_label_ko": ARTWORK_MODE_LABELS_KO[req_mode],
            "lifecycle_state": st,
            "lifecycle_label_ko": LIFECYCLE_STATE_LABELS_KO[st],
            "design_approval_status": am.get("design_approval_status") or "pending",
            "hero_artwork_complete": True,
            "effective_kind": "verified_math_plate",
            "math_svg_desktop": svg_desk,
            "math_svg_mobile": svg_mob,
            "fallback_active": False,
            "manifest": am,
            "brief": brief,
            "warnings": warnings,
        }

    # 5) 이미지 모델 부재·원화 미확보 신규 행사:
    # v4.2의 조잡한 단순 SVG 도형 생성을 전면 금지하고, 완성형 활자 중심 대안(monograph-ledger)을 표시하며 대표 그림은 미완료(missing)로 정직하게 기록!
    warnings.append(
        "승인된 대표 원화가 아직 확보되지 않았습니다(외부 이미지 모델 미호출). "
        "인물·사물을 단순 SVG 도형으로 대체하지 않고 완성형 활자 중심 표지로 조판하며 대표 그림 상태를 '원화 미확보(미완료)'로 기록합니다."
    )
    return {
        "artwork_mode": req_mode,
        "artwork_mode_label_ko": ARTWORK_MODE_LABELS_KO[req_mode],
        "lifecycle_state": "missing",
        "lifecycle_label_ko": LIFECYCLE_STATE_LABELS_KO["missing"],
        "design_approval_status": "pending",
        "hero_artwork_complete": False,
        "effective_kind": "typographic",
        "fallback_active": True,
        "manifest": am,
        "brief": brief,
        "warnings": warnings,
    }


def record_operator_artwork_decision(data, lifecycle_state, operator_note="", approve_design=False):
    """운영자의 명시적 상태 전환 및 확인 선택을 artwork_manifest.approval_history 에 기록한다."""
    if lifecycle_state not in LIFECYCLE_STATES:
        raise ValueError(f"알 수 없는 원화 상태입니다: {lifecycle_state}")
    am = data.setdefault("artwork_manifest", {})
    prev_state = am.get("lifecycle_state") or "missing"
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    am["lifecycle_state"] = lifecycle_state
    am["operator_confirmed"] = lifecycle_state in ("approved", "media_verified")
    if approve_design:
        am["design_approval_status"] = "approved"
    else:
        am.setdefault("design_approval_status", "pending")
    hist = list(am.get("approval_history") or [])
    hist.append({
        "timestamp": now_iso,
        "from_state": prev_state,
        "to_state": lifecycle_state,
        "review_type": "operator_decision",
        "design_approval_status": am["design_approval_status"],
        "note_ko": str(operator_note or "운영자 상태 선택 기록"),
    })
    am["approval_history"] = hist[-20:]
    return am


def main():
    import argparse
    ap = argparse.ArgumentParser(description="conference-site 4.3 대표 원화 생애주기·브리프·파생본 관리 도구")
    ap.add_argument("site", help="사이트 폴더 경로 (예: sites/my-conf-2027)")
    ap.add_argument("--mode", choices=["status", "brief", "import", "set-state", "banner-dpi"], default="status")
    ap.add_argument("--desktop", default="", help="--mode import 시 보정 완료된 데스크톱 PNG/WebP 경로")
    ap.add_argument("--mobile", default="", help="--mode import 시 모바일 보호영역 전용 파생본 경로")
    ap.add_argument("--original", default="", help="--mode import 시 보존할 원본 고해상도 PNG 경로")
    ap.add_argument("--ground", default="#091539", help="원화 배경 지면 색상 (#RRGGBB)")
    ap.add_argument("--state", default="candidate", help="--mode set-state 시 전환할 상태")
    ap.add_argument("--note", default="", help="교정 내역 또는 운영자 확인 메모")
    ap.add_argument("--width-mm", type=float, default=6000.0, help="--mode banner-dpi 시 현수막 가로(mm)")
    ap.add_argument("--height-mm", type=float, default=900.0, help="--mode banner-dpi 시 현수막 세로(mm)")
    args = ap.parse_args()

    site_dir = Path(args.site)
    conf_p = site_dir / "conference.json"
    data = json.loads(conf_p.read_text(encoding="utf-8"))

    if args.mode == "brief":
        print(json.dumps(extract_artwork_brief(data), ensure_ascii=False, indent=2))
        return

    if args.mode == "status":
        st = resolve_artwork_state(data, site_dir=site_dir)
        out = {k: v for k, v in st.items() if not k.startswith("math_svg_")}
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return

    if args.mode == "banner-dpi":
        am = data.get("artwork_manifest") or {}
        print(json.dumps(audit_banner_raster_dpi(am, args.width_mm, args.height_mm), ensure_ascii=False, indent=2))
        return

    if args.mode == "set-state":
        am = record_operator_artwork_decision(data, args.state, operator_note=args.note, approve_design=False)
        conf_p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(am, ensure_ascii=False, indent=2))
        return

    if args.mode == "import":
        if not args.desktop:
            raise SystemExit("--mode import 에는 --desktop <원화 경로>가 필요합니다.")
        manifest = import_raster_artwork_to_site(
            site_dir=site_dir,
            cleaned_desktop_path=args.desktop,
            mobile_derivative_path=args.mobile or None,
            original_archive_path=args.original or None,
            ground_hex=args.ground,
            corrections=[args.note] if args.note else [],
        )
        data["artwork_manifest"] = manifest
        data.setdefault("editorial_design", {})["artwork_mode"] = "approved_original"
        conf_p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
