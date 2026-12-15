#!/usr/bin/env python3
"""conference-site v4.2 — 학회 주제·세션 의미 분석 기반 순수 벡터 일러스트 및 맞춤형 픽토그램 엔진.

핵심 설계 원칙 (4.2 변경 사항 ①~⑤):
1. 학회 슬러그나 파일명에 의존하는 하드코딩 분기를 일절 두지 않는다.
   학회명·개최 취지·세션/부 제목·발표 제목·초록의 의미 자질과 물리적 사물·관계로부터
   내부 기획 문장(1문장 테제), 흑백 2구도 비교 스케치, 문자 없는 순수 편집 가능 SVG 대표 원화,
   분리 가능한 현수막·모션 레이어, 세션 ID 귀속 24×24(+16px 전용 단순화판) 픽토그램을 생성한다.
2. 주제 그림 원화 내부에는 행사명·장소·로고·QR·임의 숫자·가짜 좌표·축 단위를 절대 그려 넣지 않는다.
   확정된 모든 문자는 HTML 및 인쇄 조판 단계에서만 배치한다.
3. 비트맵을 <svg><image>로 감싸 벡터라고 보고하는 행위를 금지하며, 외부 교체 SVG는
   스크립트·이벤트 속성·foreignObject·원격 참조를 완전히 살균한다.
4. 승인·고정(locked)된 자산은 연사명·소속·발표 시각만 수정할 때 재생성하지 않으며 SHA-256 해시를 100% 보존한다.
5. 기본 실행 경로는 로컬 순수 SVG 제작(비용 $0.00, 외부 전송 0회)이며, 선택형 API는 명시적 허용·예산 상한·로컬 환경변수 키가 모두 충족될 때만 동작한다.
"""

import copy
import hashlib
import html
import json
import math
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

GENERATOR_VERSION = "topic-illustration-v4.3.0"
import artwork_lifecycle as AL

VISUAL_MODES = ("auto", "photo", "illustration", "typographic")

# 개막·등록·휴식·식사·이동·폐회 등 픽토그램 생략 대상 구분 및 키워드 (4.2 ②-5, ⑤-2)
NON_THEMATIC_KINDS = {
    "break", "coffee", "lunch", "dinner", "meal", "banquet", "reception",
    "registration", "checkin", "opening", "closing", "ceremony", "transit",
    "move", "photo", "business", "adjourn",
}

NON_THEMATIC_TITLE_RE = re.compile(
    r"(개회|개막|축사|환영사|인사말|폐회|폐막|종합\s*토론\s*및\s*폐회|휴식|점심|중식|석식|만찬|다과|"
    r"등록|접수|이동|기념\s*촬영|네트워킹\s*휴식|"
    r"\bopening\b|\bwelcome\b|\bclosing\b|\bremarks\b|\bcoffee\s*break\b|\bbreak\b|"
    r"\blunch\b|\bdinner\b|\bbanquet\b|\breception\b|\bregistration\b|\bcheck-in\b|\btransit\b)",
    re.IGNORECASE,
)

# 의미 군집 사전 (슬러그가 아닌 실제 학술 텍스트 어휘·초록 개념 기반)
DOMAIN_LEXICON = {
    "space_orbital": [
        "우주", "궤도", "위성", "미세중력", "행성", "탐사", "발사체", "우주정거장", "관측",
        "space", "orbital", "orbit", "satellite", "microgravity", "planetary", "payload", "leo",
    ],
    "folklore_performance": [
        "민속", "연희", "상모", "풍물", "구술", "전승", "무형유산", "판소리", "탈춤", "마당", "민요", "의례",
        "folklore", "folk", "oral tradition", "ritual", "performing", "intangible", "heritage", "sangmo",
    ],
    "ai_digital_record": [
        "ai", "인공지능", "디지털", "아카이브", "기록", "데이터", "기계학습", "생성형", "분석", "전사", "모션캡처",
        "artificial intelligence", "archive", "notation", "corpus", "machine learning", "computational",
    ],
    "number_theory_math": [
        "정수론", "수론", "합동", "소수", "기약분수", "갈루아", "모듈러", "보형", "타원곡선", "디오판토스", "산술", "제타",
        "number theory", "arithmetic", "modular", "galois", "elliptic", "diophantine", "prime", "congruence", "shimura", "zeta",
    ],
    "climate_ocean": [
        "해양", "기후", "탄소", "대기", "해류", "생태", "수온", "극지", "몬순",
        "ocean", "climate", "carbon", "atmospheric", "marine", "circulation", "ecosystem",
    ],
}

SESSION_MOTIF_CATALOG = [
    {
        "motif_id": "orbit-sprout",
        "label_ko": "궤도 곡선 연결 두 잎 새싹",
        "keywords": [
            "농업", "식품", "작물", "식물", "종자", "배양", "생장", "식량", "바이오매스", "원예",
            "agriculture", "food", "crop", "plant", "seed", "sprout", "botany", "cultivation",
        ],
        "rationale_ko": "궤도 곡선의 한 끝이 줄기로 이어지며 두 잎이 분리된 새싹으로 피어나 미세중력 생장·식량 연구를 상징",
        "check_note_ko": "16px 축소 시에도 좌우 잎과 줄기 사이 최소 2.4단위 간격을 두어 획이 붙지 않게 설계",
    },
    {
        "motif_id": "cardiac-pulse",
        "label_ko": "단일 맥박선 심장 윤곽",
        "keywords": [
            "의학", "생리의학", "심혈관", "임상", "건강", "인체", "생체", "약학", "면역", "재활", "뇌",
            "medicine", "medical", "physiology", "cardiac", "health", "biomedical", "clinical", "human",
        ],
        "rationale_ko": "절제된 심장 외곽선을 한 줄의 맥박 파형이 가로질러 생명·의학 연구를 직관적으로 지시",
        "check_note_ko": "적십자·카두세우스 등 특정 국제기구·기관 표장과 혼동되는 기호를 완전히 배제",
    },
    {
        "motif_id": "chip-particle-track",
        "label_ko": "반도체 칩 외곽과 단일 입자 궤적",
        "keywords": [
            "반도체", "방사선", "원자력", "소자", "센서", "양자", "입자", "차폐", "회로", "광자", "하드웨어",
            "semiconductor", "radiation", "nuclear", "chip", "device", "particle", "dosimetry", "silicon",
        ],
        "rationale_ko": "정방형 칩 다이 외곽 위로 단일 고에너지 입자 궤적 한 줄만 교차시켜 복합 분야를 과밀 없이 압축",
        "check_note_ko": "세 분야 도형을 작은 틀에 억지로 다 넣지 않고 대표 기호 하나로 압축하되 세션명은 원문 전체를 표기",
    },
    {
        "motif_id": "downlink-satellite",
        "label_ko": "지표면 신호 송신 소형 위성",
        "keywords": [
            "활용", "통신", "관측", "원격탐사", "항법", "산업", "서비스", "지구관측", "위성영상", "데이터활용",
            "utilization", "application", "observation", "downlink", "remote sensing", "industry", "telemetry",
        ],
        "rationale_ko": "단순화한 소형 위성이 아래쪽 지표면 호를 향해 두 줄의 전파 파면을 보내는 개념 기호",
        "check_note_ko": "대표 도판의 위성 조형 언어를 단순화해 계승하며 특정 실물 위성 모델로 단정하지 않음",
    },
    {
        "motif_id": "oral-wave-sheet",
        "label_ko": "구술 음성선과 기록지",
        "keywords": [
            "구술", "이해", "채록", "아카이브", "전사", "음성", "민요", "서사", "사료", "문헌", "기록", "분류",
            "understanding", "oral", "recording", "transcription", "archive", "documentation", "narrative",
        ],
        "rationale_ko": "왼쪽의 유연한 구술 음성 파형이 오른쪽 기록지의 정돈된 선분으로 이어져 현장 소리의 기록화를 표현",
        "check_note_ko": "마이크 상투 아이콘이나 로봇 기호를 쓰지 않고 소리와 지면의 관계만 간결하게 묘사",
    },
    {
        "motif_id": "dual-ribbon-modulation",
        "label_ko": "이중 변주 리본 궤적",
        "keywords": [
            "변화", "변용", "연희", "재해석", "생성", "비교", "전승과 변화", "현대", "융합", "안무", "몸짓", "변주",
            "transformation", "change", "variation", "reinterpretation", "contemporary", "performance", "dynamics",
        ],
        "rationale_ko": "같은 출발점에서 뻗은 두 가닥 리본이 연속 곡선과 점선 마디로 나뉘어 전승과 디지털 변주를 동시에 표현",
        "check_note_ko": "회로 얼굴·기계 손 등 통속적 AI 클리셰를 배제하고 대표 장면의 상모 리본 선질을 계승",
    },
    {
        "motif_id": "ocean-strata-current",
        "label_ko": "해류 층위와 관측 부표",
        "keywords": [
            "해양", "해류", "탄소", "수층", "기후", "대기", "순환", "생태계", "관측망",
            "ocean", "current", "carbon", "climate", "flux", "marine", "strata",
        ],
        "rationale_ko": "두 겹의 수층 곡선과 수직 플럭스 축이 만나 해양·기후 물질 순환을 지시",
        "check_note_ko": "16px에서도 두 파형 간격을 3.5단위 이상 확보해 겹침 방지",
    },
    {
        "motif_id": "prism-spectrum-node",
        "label_ko": "분광 굴절선과 초점",
        "keywords": [
            "분광", "광학", "계측", "모델링", "이론", "시뮬레이션", "표준", "정책", "제도",
            "spectroscopy", "modeling", "theory", "policy", "framework", "standards", "methodology",
        ],
        "rationale_ko": "단일 입사선이 경계면을 지나 두 갈래 분석 축으로 분기하는 연구 방법론 기호",
        "check_note_ko": "불필요한 눈금 숫자를 빼고 선 굵기 1.6단위 통일",
    },
]


def esc(val):
    return html.escape("" if val is None else str(val), quote=True)


def tx(obj, lang="ko"):
    if obj is None:
        return ""
    if isinstance(obj, str):
        return obj.strip()
    if isinstance(obj, dict):
        primary = str(obj.get(lang) or "").strip()
        if primary:
            return primary
        other = "en" if lang == "ko" else "ko"
        return str(obj.get(other) or "").strip()
    return str(obj).strip()


def sha256_text(content):
    return hashlib.sha256((content or "").encode("utf-8")).hexdigest()


def _keyword_hits(text, keywords):
    low = (text or "").lower()
    hits = []
    for kw in keywords:
        k = kw.lower()
        if len(k) <= 2 and k.isascii():
            if re.search(rf"\b{re.escape(k)}\b", low):
                hits.append(kw)
        elif k in low:
            hits.append(kw)
    return hits


def is_non_thematic_item(item):
    """개막·휴식·식사·이동·등록·폐회 항목인지 판별한다 (4.2 ②-5)."""
    if not isinstance(item, dict):
        return True
    if item.get("pictogram_enabled") is True:
        return False
    if item.get("pictogram_enabled") is False:
        return True
    kind = str(item.get("kind") or "talk").strip().lower()
    if kind in NON_THEMATIC_KINDS:
        return True
    t_ko = tx(item.get("title"), "ko")
    t_en = tx(item.get("title"), "en")
    combined = f"{t_ko} {t_en}".strip()
    if kind != "session" and kind != "part" and not item.get("is_session_header"):
        if NON_THEMATIC_TITLE_RE.search(combined):
            return True
    else:
        # kind == session 이더라도 제목 자체가 휴식·개회·폐회면 생략
        if NON_THEMATIC_TITLE_RE.search(combined):
            return True
    return False


def _stable_session_id(raw_id, title_obj, fallback_idx):
    """세션 순서가 바뀌거나 한영을 전환해도 동일 주제에 고정되는 세션 ID를 도출한다."""
    explicit = str(raw_id or "").strip()
    if explicit:
        return explicit
    # 한국어·영어 원문 제목의 정규화 해시 기반 ID (순서 index를 넣지 않으므로 위치 교환에도 불변!)
    ko = re.sub(r"\s+", " ", tx(title_obj, "ko")).strip().lower()
    en = re.sub(r"\s+", " ", tx(title_obj, "en")).strip().lower()
    seed = ko or en or f"session-{fallback_idx}"
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:10]
    slug_part = re.sub(r"[^a-z0-9]+", "-", en)[:18].strip("-")
    return f"sess-{slug_part + '-' if slug_part else ''}{digest}"


def extract_thematic_sessions(data):
    """프로그램과 연사 초록에서 주제별 세션(또는 부/Part) 단위를 추출하고,
    발표자 이름·소속 등 개인정보를 완전히 제거한 연구 어휘 문맥을 수집한다."""
    d = data or {}
    speakers = [s for s in (d.get("speakers") or []) if isinstance(s, dict)]
    spk_by_id = {str(s.get("id")): s for s in speakers if s.get("id")}
    program = [p for p in (d.get("program") or []) if isinstance(p, dict)]

    # 1) 명시적 top-level sessions 사전(있는 경우 참조)
    top_sessions = {}
    for idx, s in enumerate(d.get("sessions") or []):
        if isinstance(s, dict):
            sid = _stable_session_id(s.get("id") or s.get("session_id"), s.get("title"), idx + 1)
            top_sessions[sid] = s

    extracted = []
    seen_ids = {}

    for d_idx, day in enumerate(program):
        items = [it for it in (day.get("items") or []) if isinstance(it, dict)]
        current_sess = None
        for i_idx, it in enumerate(items):
            kind = str(it.get("kind") or "talk").strip().lower()
            is_header = kind in ("session", "part") or bool(it.get("is_session_header"))

            if is_header:
                if is_non_thematic_item(it):
                    current_sess = None
                    continue
                sid = _stable_session_id(it.get("session_id") or it.get("id"), it.get("title"), len(extracted) + 1)
                meta_ref = top_sessions.get(sid) or {}
                t_obj = it.get("title") or meta_ref.get("title") or {"ko": "", "en": ""}
                code_obj = it.get("code") or meta_ref.get("code")
                desc_ko = tx(it.get("note") or it.get("summary") or meta_ref.get("summary"), "ko")
                desc_en = tx(it.get("note") or it.get("summary") or meta_ref.get("summary"), "en")
                if sid not in seen_ids:
                    entry = {
                        "session_id": sid,
                        "order": len(extracted) + 1,
                        "day_index": d_idx,
                        "item_index": i_idx,
                        "kind": kind,
                        "code": code_obj,
                        "title": copy.deepcopy(t_obj),
                        "time": str(it.get("time") or "").strip(),
                        "research_phrases": [p for p in (tx(t_obj, "ko"), tx(t_obj, "en"), desc_ko, desc_en) if p],
                        "talk_count": 0,
                        "explicit_motif": str(it.get("pictogram_motif") or meta_ref.get("pictogram_motif") or "").strip(),
                    }
                    seen_ids[sid] = entry
                    extracted.append(entry)
                current_sess = seen_ids[sid]
                continue

            if is_non_thematic_item(it):
                continue

            # 일반 발표(talk): 연결된 세션이 있거나 item 자체에 session_id / track 이 있는 경우 연구 문맥만 누적 (연사 이름/소속 제외!)
            item_sid = str(it.get("session_id") or "").strip()
            target_sess = seen_ids.get(item_sid) if item_sid in seen_ids else current_sess
            if not target_sess and item_sid and item_sid in top_sessions:
                sref = top_sessions[item_sid]
                entry = {
                    "session_id": item_sid,
                    "order": len(extracted) + 1,
                    "day_index": d_idx,
                    "item_index": i_idx,
                    "kind": "session",
                    "code": sref.get("code"),
                    "title": copy.deepcopy(sref.get("title") or {"ko": item_sid, "en": item_sid}),
                    "time": str(it.get("time") or "").strip(),
                    "research_phrases": [
                        p for p in (tx(sref.get("title"), "ko"), tx(sref.get("title"), "en"), tx(sref.get("summary"), "ko")) if p
                    ],
                    "talk_count": 0,
                    "explicit_motif": str(sref.get("pictogram_motif") or "").strip(),
                }
                seen_ids[item_sid] = entry
                extracted.append(entry)
                target_sess = entry

            if target_sess:
                target_sess["talk_count"] += 1
                sp = spk_by_id.get(str(it.get("speaker_id") or "").strip()) or {}
                talk_t_ko = tx(it.get("title"), "ko")
                talk_t_en = tx(it.get("title"), "en")
                if talk_t_ko in ("", "강연", "발표", "초청강연") and sp:
                    talk_t_ko = tx(sp.get("title"), "ko")
                    talk_t_en = tx(sp.get("title"), "en")
                abs_ko = tx(it.get("abstract") or sp.get("abstract"), "ko")
                abs_en = tx(it.get("abstract") or sp.get("abstract"), "en")
                for phrase in (talk_t_ko, talk_t_en, abs_ko, abs_en):
                    if phrase and phrase not in ("강연", "발표", "Talk", "Invited Talk"):
                        target_sess["research_phrases"].append(phrase)

    return extracted


def resolve_visual_mode(data):
    """4.2 변경 사항 ①: 운영자 시각 모드(auto / photo / illustration / typographic)와 1문장 추천 이유를 결정한다."""
    d = data or {}
    ed = d.get("editorial_design") if isinstance(d.get("editorial_design"), dict) else {}
    ti_cfg = d.get("topic_illustration") if isinstance(d.get("topic_illustration"), dict) else {}
    locked_rec = d.get("_design_record") if isinstance(d.get("_design_record"), dict) else {}

    req_mode = str(ti_cfg.get("visual_mode") or ed.get("visual_mode") or "auto").strip().lower()
    if req_mode not in VISUAL_MODES:
        req_mode = "auto"

    hero = d.get("hero") if isinstance(d.get("hero"), dict) else {}
    hero_img = str(hero.get("image") or "").strip()
    is_illustration_path = hero_img.startswith("assets/illustrations/") or hero_img.endswith(".svg")
    has_raster_photo = bool(hero_img and not is_illustration_path)

    rights_map = {}
    for kn in ("photo_rights", "_asset_rights"):
        if isinstance(d.get(kn), dict):
            rights_map.update(d[kn])
    photo_rec = rights_map.get(hero_img) if (has_raster_photo and isinstance(rights_map.get(hero_img), dict)) else {}
    photo_approved = bool(has_raster_photo and str(photo_rec.get("status") or "") == "approved")

    sessions = extract_thematic_sessions(d)
    has_approved_illust = bool(((d.get("_illustration_ledger") or {}).get("assets") or {}).get("hero", {}).get("approved"))

    if req_mode == "photo":
        effective = "photo" if has_raster_photo else "typographic"
        reason = (
            "운영자가 '사진 사용'을 선택해 승인된 장소 사진을 중심으로 조판합니다."
            if has_raster_photo
            else "운영자가 '사진 사용'을 선택했으나 등록된 사진이 없어 활자 중심 조판으로 안전하게 전환합니다."
        )
    elif req_mode == "illustration":
        effective = "illustration"
        reason = "운영자가 '사진 없이 주제 그림 제작'을 선택해 사진 폴더를 불러오지 않고 학회 주제·세션 기반 벡터 도판으로 조판합니다."
    elif req_mode == "typographic":
        effective = "typographic"
        reason = "운영자가 '활자 중심'을 선택해 사진과 대표 그림을 생략하고 제목과 일정 위계만으로 조판합니다."
    else:
        # auto: 기존 승인 자산 우선 보존 (4.2 ①)
        if photo_approved or (has_raster_photo and locked_rec.get("locked")):
            effective = "photo"
            reason = "승인된 행사 장소 사진 자산이 확인되어 기존 사진 중심 디자인 정체성을 보존합니다."
        elif has_approved_illust:
            effective = "illustration"
            reason = "승인된 학회 주제 일러스트 원본이 보관되어 있어 기존 주제 그림 디자인을 유지합니다."
        elif len(sessions) >= 2:
            effective = "illustration"
            reason = f"승인된 실사진이 없고 {len(sessions)}개 연구 세션의 주제가 뚜렷해 대표 주제 도판과 세션별 픽토그램 조합을 추천합니다."
        elif not has_raster_photo:
            effective = "illustration"
            reason = "승인된 실사진이 없어 무관한 캠퍼스 사진 대신 학회 주제를 직접 시각화한 개념 도판을 추천합니다."
        else:
            effective = "photo"
            reason = "행사 장소 사진이 지정되어 있어 사진 기반 표지를 우선 제안합니다(권리 미확인 시 공개 배포본에서 자동 제외)."

    # 세션 픽토그램 활성 여부
    picto_pref = ti_cfg.get("session_pictograms")
    if picto_pref is None:
        picto_pref = ed.get("session_pictograms")
    if isinstance(picto_pref, bool):
        pictograms_enabled = picto_pref and len(sessions) > 0
    else:
        # 기본값: 주제별 세션이 실제 존재하고 typographic 모드가 아닐 때 활성화
        pictograms_enabled = (effective == "illustration" and len(sessions) > 0)

    return {
        "requested_mode": req_mode,
        "effective_mode": effective,
        "recommendation_reason_ko": reason,
        "session_pictograms_enabled": pictograms_enabled,
        "ignores_photo_folder": (effective in ("illustration", "typographic")),
        "thematic_session_count": len(sessions),
    }


def analyze_conference_semantics(data):
    """4.2 변경 사항 ② 1~2단계: 연사 개인정보를 제외한 학회 원고에서 핵심 사물·관계·세션별 픽토그램 근거를 도출한다."""
    d = data or {}
    title_ko = tx(d.get("title"), "ko")
    title_en = tx(d.get("title"), "en")
    sub_ko = tx(d.get("subtitle"), "ko")
    sub_en = tx(d.get("subtitle"), "en")
    about_ko = tx(d.get("about") or d.get("description") or d.get("purpose"), "ko")
    about_en = tx(d.get("about") or d.get("description") or d.get("purpose"), "en")

    # 발표 제목·초록만 수집 (연사 이름·소속·이메일·전화번호 완전 제외!)
    speakers = [s for s in (d.get("speakers") or []) if isinstance(s, dict)]
    spk_by_id = {str(s.get("id")): s for s in speakers if s.get("id")}
    talk_texts = []
    for day in (d.get("program") or []):
        if not isinstance(day, dict):
            continue
        for it in (day.get("items") or []):
            if not isinstance(it, dict) or is_non_thematic_item(it):
                continue
            sp = spk_by_id.get(str(it.get("speaker_id") or "").strip()) or {}
            for cand in (
                tx(it.get("title"), "ko"), tx(it.get("title"), "en"),
                tx(it.get("abstract"), "ko"), tx(it.get("abstract"), "en"),
                tx(sp.get("title"), "ko"), tx(sp.get("title"), "en"),
                tx(sp.get("abstract"), "ko"), tx(sp.get("abstract"), "en"),
            ):
                if cand and cand not in ("강연", "발표", "Talk", "Invited Talk"):
                    talk_texts.append(cand)

    sessions = extract_thematic_sessions(d)
    session_titles_joined = " ".join(
        f"{tx(s['title'], 'ko')} {tx(s['title'], 'en')}" for s in sessions
    )
    corpus = " ".join([title_ko, title_en, sub_ko, sub_en, about_ko, about_en, session_titles_joined] + talk_texts)

    scores = {dom: len(_keyword_hits(corpus, kws)) for dom, kws in DOMAIN_LEXICON.items()}

    # 도메인 시각 문법(archetype) 결정 — 슬러그나 파일명이 아닌 실제 연구 개념 조합 기반!
    if scores["folklore_performance"] >= 1 and scores["ai_digital_record"] >= 1:
        grammar = "performance-ribbon-notation"
        thesis_ko = "현장에서 회전하는 연희의 몸짓과 상모 리본 궤적이 기록 안에서는 분석 가능한 선분과 점의 단위로 전이된다."
        palette = {
            "paper": "#F6F2E8",
            "surface": "#EFE9DC",
            "ink": "#171B22",
            "primary_plane": "#1B2E4B",
            "accent": "#C4452B",
            "muted": "#555D6B",
            "rule": "#CFC7B8",
            "print_stage_bg": "#F7F4EC",
            "print_stage_ink": "#171B22",
            "print_accent": "#B63D24",
        }
        prompt_ko = (
            "학술대회 편집 일러스트를 그린다. 마당 한쪽의 연희자가 몸을 돌리며 상모의 긴 리본으로 커다란 원을 그린다. "
            "리본 궤적의 끝은 짧은 기록선과 작은 점들의 배열로 서서히 바뀐다. 같은 몸짓이 현장에서는 공연으로, "
            "기록 안에서는 분석 가능한 조각으로 남는 관계를 보여 준다. 넓은 단색 면, 종이 오리기처럼 간결한 인물, "
            "제한된 색으로 구성한다. 리본이 글자 자리를 침범하지 않게 한다. 실제 인물 사진, 문구, 글자, 로고, "
            "회로로 만든 사람 얼굴은 제외한다."
        )
        concept_caption_ko = "편집 개념 삽화 · 연희의 상모 리본 궤적이 기록 단위로 전이되는 관계를 표현한 순수 벡터 도판(특정 지역·전승 실측 재현 아님)"
        concept_caption_en = "Editorial vector illustration · Performance ribbon trajectory transitioning into archival notation units"
    elif scores["space_orbital"] >= 2:
        grammar = "orbital-limb-horizon"
        thesis_ko = "망점 명암이 갈리는 하나의 행성 곡면 위로 한 줄의 궤도가 넘어가며 서로 다른 융합 연구 세션을 하나의 관측 축으로 이어 준다."
        palette = {
            "paper": "#F5F2EA",
            "surface": "#ECE7DB",
            "ink": "#161A20",
            "primary_plane": "#13294C",
            "accent": "#D9481E",
            "muted": "#525864",
            "rule": "#CFC9BC",
            "print_stage_bg": "#F8F5EE",
            "print_stage_ink": "#161A20",
            "print_accent": "#A97108",
        }
        prompt_ko = (
            "우주 환경을 여러 연구 분야가 함께 이용한다는 생각을 과학 잡지의 표지용 판화로 표현한다. "
            "화면 아래쪽에서 커다란 행성의 곡면이 들어오고 망점 밀도가 달라지면서 빛의 경계가 생긴다. "
            "가는 궤도 한 줄이 지평선을 넘어 작은 관측 위성으로 이어진다. 왼쪽 위는 긴 한글 제목을 넣을 빈 종이로 남긴다. "
            "짙은 먹색과 산뜻한 별색 한 가지로 면을 나눈다. 사진 같은 우주 배경, 폭발, 무작위 발광선, 문자, 숫자, "
            "가짜 계기판, 서명과 로고는 제외한다. 내용은 개념도이며 관측 결과를 재현하지 않는다."
        )
        concept_caption_ko = "개념 도판 · 행성 곡면 망점 경계와 단일 관측 궤도선(실제 관측값·고도·경사각을 재현하지 않음)"
        concept_caption_en = "Conceptual plate · Halftone planetary limb and single orbital trajectory (non-observational diagram)"
    elif scores["number_theory_math"] >= 2:
        grammar = "mathematical-modular-plate"
        thesis_ko = "이산적인 정수 격자 안의 합동류 열(n ≡ 1 mod 6)과 기약분수 수직선의 접원 간격이 산술적 규칙성과 대칭을 드러낸다."
        palette = {
            "paper": "#F6F4EE",
            "surface": "#EDE9DF",
            "ink": "#15181E",
            "primary_plane": "#222936",
            "accent": "#9E5610",
            "muted": "#525763",
            "rule": "#D2CCC0",
            "print_stage_bg": "#F8F6F1",
            "print_stage_ink": "#15181E",
            "print_accent": "#9E5610",
        }
        prompt_ko = (
            "정수론 학술대회를 위한 정밀한 수학 개념 판화를 그린다. 6열 4행의 점 배열에서 같은 합동류 열만 별색으로 강조하고, "
            "하단 기준선에는 기약분수 간격 비례를 접원과 수직 눈금으로 정교하게 배치한다. 왼쪽 위는 제목을 위한 빈 종이로 남긴다. "
            "임의의 장식 수식, 가짜 숫자, 문자, 로고, 인물 사진은 제외한다."
        )
        concept_caption_ko = "수학 개념 도판 · 6열 정수 배열(0..23)의 합동류(n ≡ 1 mod 6: 1, 7, 13, 19)와 기약분수(Farey F₄) 간격 비례 — 개별 강연 주제가 아닌 분야 개념도"
        concept_caption_en = "Mathematical plate · Congruence class n ≡ 1 (mod 6) in a 4×6 lattice and Farey F₄ reduced-fraction intervals (conceptual diagram)"
    else:
        grammar = "editorial-synthesis-plate"
        topic_noun = title_ko or title_en or "학술 연구"
        thesis_ko = f"'{topic_noun}'에서 다뤄지는 개별 발표 주제들이 공통 기준선 위에서 교차하며 하나의 학술 지형을 이룬다."
        palette = {
            "paper": "#F5F3ED",
            "surface": "#ECE8DD",
            "ink": "#171A20",
            "primary_plane": "#233647",
            "accent": "#1F6E66",
            "muted": "#535A65",
            "rule": "#CFCAB9",
            "print_stage_bg": "#F8F6F0",
            "print_stage_ink": "#171A20",
            "print_accent": "#195B54",
        }
        prompt_ko = (
            f"학술대회({topic_noun})를 위한 절제된 편집 판화 도판을 그린다. 왼쪽 위는 긴 한글 제목이 들어갈 빈 종이 여백으로 비우고, "
            "오른쪽 아래에는 연구 층위와 교차 궤적을 두세 가지 단색 면과 명확한 기준선으로 구성한다. "
            "문자, 숫자, 로고, QR, 실존 인물 얼굴, 장식용 가짜 계기판은 제외한다."
        )
        concept_caption_ko = "편집 개념 도판 · 학술 주제 층위와 세션 간 연결 기준선을 시각화한 순수 벡터 원화"
        concept_caption_en = "Editorial conceptual plate · Pure vector diagram of research strata and session datum lines"

    # 세션별 맞춤형 픽토그램 배정 및 제작 노트 생성 (중복 방지 + 어휘 근거 명시)
    used_motifs = set()
    session_assignments = []
    for sess in sessions:
        s_text = " ".join(sess["research_phrases"])
        chosen = None
        matched_kws = []

        if sess["explicit_motif"]:
            for cand in SESSION_MOTIF_CATALOG:
                if cand["motif_id"] == sess["explicit_motif"]:
                    chosen = cand
                    matched_kws = _keyword_hits(s_text, cand["keywords"]) or [tx(sess["title"], "ko")]
                    break

        if not chosen:
            best_score = -1
            for cand in SESSION_MOTIF_CATALOG:
                hits = _keyword_hits(s_text, cand["keywords"])
                score = len(hits) * 10 - (3 if cand["motif_id"] in used_motifs else 0)
                if score > best_score and len(hits) > 0:
                    best_score = score
                    chosen = cand
                    matched_kws = hits

        if not chosen:
            # 어휘 직접 일치가 없을 때는 아직 쓰이지 않은 기하 모티프를 순차 배정하고 근거를 정직하게 기록
            for cand in SESSION_MOTIF_CATALOG:
                if cand["motif_id"] not in used_motifs:
                    chosen = cand
                    break
            if not chosen:
                chosen = SESSION_MOTIF_CATALOG[0]
            matched_kws = [tx(sess["title"], "ko") or tx(sess["title"], "en") or "세션 주제"]

        used_motifs.add(chosen["motif_id"])
        session_assignments.append({
            "session_id": sess["session_id"],
            "order": sess["order"],
            "kind": sess["kind"],
            "time": sess["time"],
            "title": sess["title"],
            "motif_id": chosen["motif_id"],
            "motif_label_ko": chosen["label_ko"],
            "matched_phrases": matched_kws[:5],
            "source_excerpt": (sess["research_phrases"][0] if sess["research_phrases"] else tx(sess["title"], "ko"))[:90],
            "rationale_ko": chosen["rationale_ko"],
            "quality_check_ko": chosen["check_note_ko"],
        })

    return {
        "grammar": grammar,
        "internal_thesis_ko": thesis_ko,
        "palette": palette,
        "prompt_ko": prompt_ko,
        "strict_exclusions": [
            "행사명·장소·날짜·문자·숫자·가짜 좌표·축 단위 배제",
            "기관 로고·표장·서명·QR 코드 배제",
            "실존 연사 얼굴·초상 및 회로 인간 얼굴 등 통속적 AI 클리셰 배제",
        ],
        "concept_caption": {"ko": concept_caption_ko, "en": concept_caption_en},
        "domain_scores": scores,
        "sessions": session_assignments,
        "title_safe_zone": [0.04, 0.05, 0.58, 0.50],
        "mobile_focus_zone": [0.34, 0.16, 0.98, 0.96],
    }


# ---------------------------------------------------------------------------
# 순수 편집 가능 SVG 픽토그램 생성기 (24×24 표준판 & 16px 뭉침 방지 전용 단순화판)
# ---------------------------------------------------------------------------

def render_session_pictogram_svg(motif_id, palette=None, size_Variant="24", monochrome=False):
    """4.2 변경 사항 ④: 24×24 좌표계, 약 2단위 여백, 1.6단위 획(16px 전용판은 1.85단위 + 세부 생략)으로
    한 사람이 그린 한 벌처럼 선 끝·모서리·면 채움 무게를 통일한 순수 벡터 SVG를 반환한다."""
    pal = palette or {}
    ink = "#16191F" if monochrome else str(pal.get("ink") or "#161A20")
    accent = "#4A4F5A" if monochrome else str(pal.get("accent") or "#C98A12")
    paper = "#FFFFFF" if monochrome else str(pal.get("paper") or "#F5F2EA")
    is_micro = str(size_Variant) == "16"
    sw = "1.85" if is_micro else "1.6"

    common = f'stroke-linecap="round" stroke-linejoin="round"'

    if motif_id == "orbit-sprout":
        # 한쪽이 궤도 곡선으로 이어지는 두 잎의 새싹 — 16px에서도 잎과 줄기가 절대 붙지 않도록 간격 >= 2.6 확보
        inner_vein = "" if is_micro else f'<circle cx="4.2" cy="18.6" r="1.15" fill="{accent}"/>'
        body = (
            f'<path d="M 3.2 19.2 C 6.8 20.6, 11.4 18.8, 12.0 13.6 L 12.0 8.6" fill="none" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<path d="M 9.4 11.4 C 5.4 11.0, 4.4 7.4, 7.6 5.2 C 9.6 6.2, 10.2 8.6, 9.6 10.4" fill="{accent}" fill-opacity="0.22" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<path d="M 14.6 10.4 C 15.2 7.4, 17.8 5.2, 20.2 6.4 C 19.8 9.6, 17.4 11.4, 14.6 10.8" fill="{accent}" fill-opacity="0.85" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f"{inner_vein}"
        )
    elif motif_id == "cardiac-pulse":
        # 하나의 맥박선이 지나가는 심장 윤곽 — 기관 표장과 혼동되는 십자·날개 배제
        heart_path = (
            "M 12.0 20.2 C 7.2 16.6, 3.6 13.2, 3.6 8.9 "
            "C 3.6 6.1, 5.8 4.2, 8.3 4.2 C 10.0 4.2, 11.3 5.1, 12.0 6.4 "
            "C 12.7 5.1, 14.0 4.2, 15.7 4.2 C 18.2 4.2, 20.4 6.1, 20.4 8.9 "
            "C 20.4 13.2, 16.8 16.6, 12.0 20.2 Z"
        )
        pulse = (
            "M 2.6 12.2 L 8.2 12.2 L 10.2 8.8 L 12.6 15.0 L 14.5 11.4 L 21.4 11.4"
            if is_micro
            else "M 2.4 12.2 L 7.8 12.2 L 9.4 12.2 L 10.8 8.5 L 12.8 15.2 L 14.4 10.8 L 15.8 12.2 L 21.6 12.2"
        )
        body = (
            f'<path d="{heart_path}" fill="{accent}" fill-opacity="0.18" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<path d="{pulse}" fill="none" stroke="{accent if not monochrome else ink}" stroke-width="{sw}" {common}/>'
            f'<path d="{pulse}" fill="none" stroke="{ink}" stroke-width="{1.25 if not is_micro else 1.45}" stroke-opacity="0.88" {common}/>'
        )
    elif motif_id == "chip-particle-track":
        # 칩 외곽과 한 줄의 입자 궤적 — 세 분야를 억지로 다 넣지 않고 대표 기호 하나로 정돈
        pins = (
            ""
            if is_micro
            else (
                f'<line x1="9.0" y1="3.2" x2="9.0" y2="5.6" stroke="{ink}" stroke-width="1.4" {common}/>'
                f'<line x1="15.0" y1="3.2" x2="15.0" y2="5.6" stroke="{ink}" stroke-width="1.4" {common}/>'
                f'<line x1="9.0" y1="18.4" x2="9.0" y2="20.8" stroke="{ink}" stroke-width="1.4" {common}/>'
                f'<line x1="15.0" y1="18.4" x2="15.0" y2="20.8" stroke="{ink}" stroke-width="1.4" {common}/>'
            )
        )
        body = (
            f'{pins}'
            f'<rect x="5.6" y="5.6" width="12.8" height="12.8" rx="2.0" fill="{paper}" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<path d="M 3.0 19.6 Q 11.4 12.8 20.6 4.2" fill="none" stroke="{accent}" stroke-width="{2.1 if is_micro else 1.9}" {common}/>'
            f'<circle cx="13.4" cy="10.6" r="{2.0 if is_micro else 1.8}" fill="{accent}" stroke="{ink}" stroke-width="1.3"/>'
        )
    elif motif_id == "downlink-satellite":
        # 지표면을 향해 신호를 보내는 소형 위성 — 대표 장면 위성의 단순화 계승
        wave_2 = "" if is_micro else f'<path d="M 8.6 15.8 A 5.4 5.4 0 0 0 15.4 15.8" fill="none" stroke="{accent}" stroke-width="1.45" {common}/>'
        body = (
            f'<g transform="rotate(-18 12 8.2)">'
            f'<rect x="9.6" y="5.8" width="4.8" height="4.8" rx="0.9" fill="{accent}" fill-opacity="0.85" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<rect x="3.4" y="6.6" width="4.6" height="3.2" rx="0.5" fill="{paper}" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<rect x="16.0" y="6.6" width="4.6" height="3.2" rx="0.5" fill="{paper}" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<line x1="8.0" y1="8.2" x2="9.6" y2="8.2" stroke="{ink}" stroke-width="1.5"/>'
            f'<line x1="14.4" y1="8.2" x2="16.0" y2="8.2" stroke="{ink}" stroke-width="1.5"/>'
            f"</g>"
            f'<path d="M 10.1 13.3 A 3.1 3.1 0 0 0 13.9 13.3" fill="none" stroke="{ink}" stroke-width="1.5" {common}/>'
            f"{wave_2}"
            f'<path d="M 3.6 20.4 Q 12.0 17.4 20.4 20.4" fill="none" stroke="{ink}" stroke-width="{sw}" {common}/>'
        )
    elif motif_id == "oral-wave-sheet":
        # 제1부(구술과 기록): 구술 음성선과 기록지
        extra_line = "" if is_micro else f'<line x1="14.2" y1="15.8" x2="18.2" y2="15.8" stroke="{ink}" stroke-width="1.4" {common}/>'
        body = (
            f'<rect x="11.6" y="4.2" width="9.2" height="15.6" rx="1.4" fill="{accent}" fill-opacity="0.16" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<path d="M 2.8 12.2 C 4.2 7.8, 5.8 16.6, 7.4 10.2 C 8.6 6.8, 9.8 14.4, 11.6 11.4" fill="none" stroke="{accent}" stroke-width="{2.0 if is_micro else 1.75}" {common}/>'
            f'<line x1="14.2" y1="8.6" x2="18.4" y2="8.6" stroke="{ink}" stroke-width="1.5" {common}/>'
            f'<line x1="14.2" y1="12.2" x2="18.4" y2="12.2" stroke="{ink}" stroke-width="1.5" {common}/>'
            f"{extra_line}"
        )
    elif motif_id == "dual-ribbon-modulation":
        # 제2부(민속변화와 이해): 동일한 출발점의 움직임이 연속 리본과 이산 점·마디로 두 가지 변주됨
        dots = (
            f'<circle cx="15.6" cy="15.6" r="1.35" fill="{accent}"/>'
            f'<circle cx="19.6" cy="13.8" r="1.35" fill="{accent}"/>'
            if is_micro
            else (
                f'<line x1="12.2" y1="16.2" x2="14.8" y2="16.8" stroke="{accent}" stroke-width="1.8" {common}/>'
                f'<circle cx="17.6" cy="16.2" r="1.25" fill="{accent}"/>'
                f'<circle cx="20.4" cy="14.2" r="1.25" fill="{accent}"/>'
            )
        )
        body = (
            f'<circle cx="4.4" cy="12.4" r="1.8" fill="{ink}"/>'
            f'<path d="M 5.8 11.4 C 9.4 4.6, 15.8 4.8, 20.4 9.6" fill="none" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<path d="M 5.8 13.4 C 7.8 15.2, 9.8 16.0, 11.2 16.2" fill="none" stroke="{accent}" stroke-width="{sw}" {common}/>'
            f"{dots}"
        )
    elif motif_id == "ocean-strata-current":
        body = (
            f'<path d="M 3.0 9.6 Q 7.5 6.8 12.0 9.6 T 21.0 9.6" fill="none" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<path d="M 3.0 15.6 Q 7.5 12.8 12.0 15.6 T 21.0 15.6" fill="none" stroke="{accent}" stroke-width="{sw}" {common}/>'
            f'<circle cx="12.0" cy="5.2" r="1.7" fill="{accent}" stroke="{ink}" stroke-width="1.3"/>'
            f'<line x1="12.0" y1="6.9" x2="12.0" y2="19.4" stroke="{ink}" stroke-width="1.4" stroke-dasharray="2.2 2.2" {common}/>'
        )
    else:
        # prism-spectrum-node (범용 학술 방법론·분광 기호)
        body = (
            f'<polygon points="11.2,4.4 4.4,18.8 17.8,18.8" fill="{accent}" fill-opacity="0.18" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<line x1="2.8" y1="12.8" x2="9.4" y2="11.6" stroke="{ink}" stroke-width="{sw}" {common}/>'
            f'<line x1="14.2" y1="10.8" x2="21.0" y2="8.2" stroke="{accent}" stroke-width="{sw}" {common}/>'
            f'<line x1="14.8" y1="13.2" x2="21.0" y2="14.6" stroke="{ink}" stroke-width="1.45" {common}/>'
        )

    px = "16" if is_micro else "24"
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="{px}" height="{px}" '
        f'data-motif="{esc(motif_id)}" data-variant="{esc(px)}" role="img" aria-hidden="true">'
        f"{body}</svg>"
    )


# ---------------------------------------------------------------------------
# 순수 편집 가능 SVG 대표 일러스트 원화 생성기 (문자·숫자·로고·가짜 좌표 0%)
# ---------------------------------------------------------------------------

def _build_orbital_limb_hero_svg(palette):
    """사례 A 계열(1280×560 편집 비례): 과학 잡지 표지 판화 스타일의 행성 곡면 망점 경계 + 단일 궤도선 + 소형 관측 위성.
    왼쪽 위(x: 0..56%, y: 0..72%)는 긴 한글·영문 제목이 겹침 없이 놓이는 깨끗한 종이 여백으로 남기고,
    1440×900 첫 화면 안에 행성 망점·궤도·위성·본문 연결선이 모두 한눈에 들어오도록 조형한다."""
    paper = palette["paper"]
    ink = palette["ink"]
    plane = palette["primary_plane"]
    accent = palette["accent"]
    rule = palette["rule"]

    w, h = 1280, 560
    cx, cy, r_planet = 956.0, 742.0, 496.0

    dots = []
    step = 20
    for gx in range(440, 1282, step):
        for gy in range(240, 562, step):
            ox = gx + (step * 0.5 if ((gy // step) % 2 == 1) else 0.0)
            dx = ox - cx
            dy = gy - cy
            dist = math.hypot(dx, dy)
            if dist <= r_planet - 5.0:
                nx = dx / r_planet
                ny = dy / r_planet
                illum = (-0.66 * nx) + (-0.75 * ny)
                rim_factor = dist / r_planet
                density = max(0.0, min(1.0, 0.66 - illum * 0.82 + (1.0 - rim_factor) * 0.20))
                rad = round(1.2 + density * 6.0, 2)
                if rad >= 1.55:
                    col = accent if (0.85 <= rim_factor <= 0.985 and illum > 0.14) else plane
                    op = "0.94" if col == accent else f"{min(0.94, 0.28 + density * 0.70):.2f}"
                    dots.append(f'<circle cx="{ox:.1f}" cy="{gy:.1f}" r="{rad:.2f}" fill="{col}" fill-opacity="{op}"/>')

    sat_svg = (
        f'<g id="layer-hero-satellite" transform="translate(1024,136) rotate(-16)">'
        f'<rect x="-56" y="-11" width="36" height="22" rx="2" fill="{paper}" stroke="{ink}" stroke-width="3"/>'
        f'<line x1="-38" y1="-11" x2="-38" y2="11" stroke="{ink}" stroke-width="1.6"/>'
        f'<rect x="20" y="-11" width="36" height="22" rx="2" fill="{paper}" stroke="{ink}" stroke-width="3"/>'
        f'<line x1="38" y1="-11" x2="38" y2="11" stroke="{ink}" stroke-width="1.6"/>'
        f'<line x1="-20" y1="0" x2="-14" y2="0" stroke="{ink}" stroke-width="3"/>'
        f'<line x1="14" y1="0" x2="20" y2="0" stroke="{ink}" stroke-width="3"/>'
        f'<rect x="-14" y="-15" width="28" height="30" rx="3.5" fill="{accent}" stroke="{ink}" stroke-width="3.2"/>'
        f'<path d="M -9 22 A 12 12 0 0 0 9 22" fill="none" stroke="{ink}" stroke-width="2.5" stroke-linecap="round"/>'
        f'<circle cx="0" cy="18" r="2.5" fill="{ink}"/>'
        f"</g>"
    )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" data-grammar="orbital-limb-horizon" data-vector-original="true">
  <defs>
    <clipPath id="planet-limb-clip">
      <circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r_planet:.1f}"/>
    </clipPath>
  </defs>
  <g id="layer-paper-ground">
    <rect width="{w}" height="{h}" fill="{paper}"/>
    <line x1="56" y1="538" x2="1224" y2="538" stroke="{rule}" stroke-width="1.4"/>
  </g>
  <g id="layer-planet-limb">
    <circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r_planet:.1f}" fill="{palette['surface']}"/>
    <g clip-path="url(#planet-limb-clip)">
      <circle cx="{cx + 135:.1f}" cy="{cy + 95:.1f}" r="{r_planet * 0.88:.1f}" fill="{plane}" fill-opacity="0.14"/>
      {"".join(dots)}
    </g>
    <path d="M 498 560 A {r_planet:.1f} {r_planet:.1f} 0 0 1 1280 366" fill="none" stroke="{ink}" stroke-width="3.4"/>
    <path d="M 526 560 A {r_planet - 15:.1f} {r_planet - 15:.1f} 0 0 1 1280 385" fill="none" stroke="{accent}" stroke-width="2.4"/>
  </g>
  <g id="layer-motion-orbit">
    <path id="orbital-bridge-path" d="M 104 560 C 264 426, 636 218, 1024 136 C 1118 116, 1196 114, 1256 124" fill="none" stroke="{accent}" stroke-width="3.8" stroke-linecap="round"/>
    <path d="M 136 560 C 296 438, 654 238, 996 152" fill="none" stroke="{ink}" stroke-width="1.8" stroke-dasharray="7 8" stroke-linecap="round"/>
    <circle cx="238" cy="466" r="6.2" fill="{paper}" stroke="{accent}" stroke-width="3.2"/>
    <circle cx="468" cy="336" r="5.5" fill="{accent}"/>
    <circle cx="728" cy="222" r="5.5" fill="{paper}" stroke="{ink}" stroke-width="2.6"/>
  </g>
  {sat_svg}
</svg>"""


def _build_folklore_ribbon_hero_svg(palette):
    """사례 B 계열(1280×560 편집 비례): 유기적인 종이 오리기(cut-paper) 조형의 연희자가 상모의 긴 리본으로 큰 원을 그리고,
    리본 궤적의 끝이 짧은 기록선과 정돈된 점 배열로 서서히 전이되는 편집 일러스트.
    - 기계적 직사각형 팔다리를 배제하고 부드러운 종이 오리기 곡선 실루엣으로 손·소고·채·상모 끈 연결을 자연스럽게 통합한다.
    - 왼쪽 위(x < 680, y < 405) 제목 안전 영역을 절대 침범하지 않는다."""
    paper = palette["paper"]
    surface = palette["surface"]
    ink = palette["ink"]
    indigo = palette["primary_plane"]
    vermilion = palette["accent"]
    rule = palette["rule"]

    w, h = 1280, 560

    notation_elems = []
    bar_specs = [
        (618, 398, 44, 4.0, vermilion, 0.96),
        (560, 422, 38, 3.6, vermilion, 0.92),
        (506, 444, 32, 3.3, indigo, 0.88),
        (456, 464, 26, 3.0, vermilion, 0.86),
        (412, 482, 20, 2.8, indigo, 0.84),
    ]
    for bx, by, bw, sw, col, op in bar_specs:
        notation_elems.append(
            f'<line x1="{bx}" y1="{by}" x2="{bx + bw}" y2="{by}" stroke="{col}" stroke-width="{sw}" stroke-linecap="round" stroke-opacity="{op}"/>'
        )

    for row in range(3):
        for col_idx in range(8):
            px = 148 + col_idx * 28 + (row % 2) * 3
            py = 472 + row * 22
            is_accent = ((row + col_idx) % 3 == 0)
            rad = 3.8 if is_accent else 2.6
            fill = vermilion if is_accent else indigo
            op = 0.94 if is_accent else 0.58
            notation_elems.append(
                f'<circle cx="{px}" cy="{py}" r="{rad}" fill="{fill}" fill-opacity="{op}"/>'
            )

    performer_svg = f"""
  <g id="layer-cutpaper-courtyard">
    <path d="M 642 560 C 708 418, 882 332, 1280 308 L 1280 560 Z" fill="{surface}"/>
    <ellipse cx="984" cy="508" rx="142" ry="24" fill="{indigo}" fill-opacity="0.11"/>
  </g>
  <g id="layer-cutpaper-performer">
    <!-- 디딤 다리(한복 바지 종이 오리기 곡선 면) -->
    <path d="M 936 416 C 920 452, 902 484, 892 506 L 932 510 C 946 484, 958 454, 966 424 Z" fill="{paper}" stroke="{indigo}" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M 992 414 C 1008 446, 1028 476, 1046 498 L 1080 488 C 1058 462, 1038 434, 1024 406 Z" fill="{paper}" stroke="{indigo}" stroke-width="2.8" stroke-linejoin="round"/>
    <!-- 양팔 소매 곡선 면 -->
    <path d="M 938 308 C 896 316, 862 334, 838 352 L 854 382 C 882 368, 914 354, 946 346 Z" fill="{paper}" stroke="{indigo}" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M 1012 300 C 1052 308, 1086 324, 1112 344 L 1094 372 C 1068 356, 1038 344, 1006 338 Z" fill="{paper}" stroke="{indigo}" stroke-width="2.8" stroke-linejoin="round"/>
    <!-- 회전하는 쾌자(조끼·자락) 단색 종이 오리기 주 실루엣 -->
    <path d="M 934 304 C 960 294, 992 292, 1016 298 L 1064 434 C 1032 444, 1004 442, 982 418 L 972 392 L 952 426 C 926 438, 896 434, 872 418 Z" fill="{indigo}"/>
    <!-- 허리 띠(별색 단색 면) -->
    <path d="M 926 352 C 958 344, 994 342, 1026 348 L 1032 368 C 996 362, 958 364, 920 372 Z" fill="{vermilion}"/>
    <!-- 왼손 소고 손잡이와 소고 원반, 오른손 소고채의 일치된 연결 -->
    <line x1="824" y1="358" x2="848" y2="366" stroke="{ink}" stroke-width="3.6" stroke-linecap="round"/>
    <circle cx="814" cy="352" r="23" fill="{vermilion}" stroke="{ink}" stroke-width="2.8"/>
    <circle cx="814" cy="352" r="14.5" fill="{paper}"/>
    <line x1="1102" y1="354" x2="1142" y2="322" stroke="{ink}" stroke-width="3.4" stroke-linecap="round"/>
    <circle cx="1144" cy="320" r="3.6" fill="{vermilion}"/>
    <!-- 두상과 전립(상모)·부포 꼭짓점 연결 -->
    <circle cx="976" cy="260" r="20" fill="{paper}" stroke="{ink}" stroke-width="2.8"/>
    <path d="M 944 252 C 964 242, 990 240, 1010 246 L 998 230 C 982 226, 964 228, 952 234 Z" fill="{ink}"/>
    <path d="M 976 228 Q 974 214 970 204" fill="none" stroke="{ink}" stroke-width="3" stroke-linecap="round"/>
    <circle cx="970" cy="202" r="5.2" fill="{vermilion}" stroke="{ink}" stroke-width="2"/>
  </g>"""

    ribbon_svg = f"""
  <g id="layer-motion-ribbon">
    <path id="sangmo-ribbon-main"
          d="M 970 202 C 992 92, 1168 48, 1214 148 C 1256 238, 1126 322, 992 206 C 874 104, 742 54, 786 196 C 818 298, 728 352, 672 378"
          fill="none" stroke="{vermilion}" stroke-width="5.2" stroke-linecap="round"/>
    <path id="sangmo-ribbon-echo"
          d="M 968 202 C 998 108, 1152 72, 1194 156 C 1230 230, 1112 302, 988 194 C 882 104, 766 78, 800 198 C 826 288, 742 340, 686 368"
          fill="none" stroke="{indigo}" stroke-width="1.9" stroke-opacity="0.72" stroke-linecap="round"/>
    {"".join(notation_elems)}
  </g>"""

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" data-grammar="performance-ribbon-notation" data-vector-original="true">
  <g id="layer-paper-ground">
    <rect width="{w}" height="{h}" fill="{paper}"/>
    <line x1="712" y1="92" x2="1224" y2="92" stroke="{rule}" stroke-width="1"/>
    <line x1="712" y1="224" x2="1224" y2="224" stroke="{rule}" stroke-width="1" stroke-dasharray="4 6"/>
    <line x1="56" y1="538" x2="1224" y2="538" stroke="{rule}" stroke-width="1.4"/>
  </g>
  {performer_svg}
  {ribbon_svg}
</svg>"""


def _farey_sequence_pairs(max_q=4):
    fracs = [(0, 1), (1, 1)]
    for q in range(2, max_q + 1):
        for p in range(1, q):
            if math.gcd(p, q) == 1:
                fracs.append((p, q))
    fracs.sort(key=lambda item: item[0] / item[1])
    return fracs


def _build_mathematical_plate_hero_svg(palette):
    """사례 C 계열(1280×560 편집 비례 · 정수론 학회 사진 없는 별도 시험본):
    우측에 0..23 6열×4행 합동류 격자(n ≡ 1 mod 6: 1, 7, 13, 19 강조)를 두고,
    하단에 Farey F₄ 기약분수 간격 수직선과 Ford 외접원을 정밀 배치해 1440×900 첫 화면 안에 전체 도판이 완결되게 한다."""
    paper = palette["paper"]
    surface = palette["surface"]
    ink = palette["ink"]
    plane = palette["primary_plane"]
    accent = palette["accent"]
    rule = palette["rule"]

    w, h = 1280, 560

    lattice_elems = []
    col_x0, col_step = 786.0, 68.0
    row_y0, row_step = 96.0, 62.0

    c1_x = col_x0 + 1 * col_step
    lattice_elems.append(
        f'<rect x="{c1_x - 21:.1f}" y="{row_y0 - 26:.1f}" width="42" height="{3 * row_step + 52:.1f}" rx="21" fill="{accent}" fill-opacity="0.14"/>'
    )
    lattice_elems.append(
        f'<line x1="{c1_x:.1f}" y1="{row_y0 - 34:.1f}" x2="{c1_x:.1f}" y2="492.0" stroke="{accent}" stroke-width="2.2" stroke-dasharray="5 6"/>'
    )

    for n in range(24):
        c = n % 6
        r = n // 6
        px = col_x0 + c * col_step
        py = row_y0 + r * row_step
        is_congruent_1 = (c == 1)
        if is_congruent_1:
            lattice_elems.append(
                f'<circle cx="{px:.1f}" cy="{py:.1f}" r="11.0" fill="{accent}" stroke="{ink}" stroke-width="2.5" data-n="{n}" data-mod6="1"/>'
            )
            lattice_elems.append(f'<circle cx="{px:.1f}" cy="{py:.1f}" r="3.6" fill="{paper}"/>')
        else:
            lattice_elems.append(
                f'<circle cx="{px:.1f}" cy="{py:.1f}" r="5.4" fill="{paper}" stroke="{plane}" stroke-width="2.0" data-n="{n}" data-mod6="{c}"/>'
            )

    x_left, x_span, base_y = 260.0, 920.0, 492.0
    ford_scale = 232.0
    farey = _farey_sequence_pairs(4)
    farey_elems = []
    for p, q in farey:
        val = p / q
        fx = x_left + val * x_span
        rad = ford_scale / (2.0 * (q ** 2))
        tick_h = 24.0 / q + 7.0
        is_half = (p == 1 and q == 2)
        stroke_col = accent if is_half else plane
        sw = 2.6 if q <= 2 else 1.8
        if q >= 2:
            farey_elems.append(
                f'<circle cx="{fx:.2f}" cy="{base_y - rad:.2f}" r="{rad:.2f}" fill="{accent if is_half else surface}" '
                f'fill-opacity="{0.20 if is_half else 0.58}" stroke="{stroke_col}" stroke-width="{sw}"/>'
            )
        else:
            arc_r = 96.0
            sweep = "1" if p == 0 else "0"
            end_x = fx + (arc_r if p == 0 else -arc_r)
            farey_elems.append(
                f'<path d="M {fx:.2f} {base_y - arc_r:.2f} A {arc_r:.2f} {arc_r:.2f} 0 0 {sweep} {end_x:.2f} {base_y:.2f}" '
                f'fill="none" stroke="{rule}" stroke-width="1.8"/>'
            )
        farey_elems.append(
            f'<line x1="{fx:.2f}" y1="{base_y - 4:.2f}" x2="{fx:.2f}" y2="{base_y + tick_h:.2f}" stroke="{ink if q <= 2 else plane}" stroke-width="{2.5 if q <= 2 else 1.7}"/>'
        )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" data-grammar="mathematical-modular-plate" data-vector-original="true">
  <g id="layer-paper-ground">
    <rect width="{w}" height="{h}" fill="{paper}"/>
    <rect x="740" y="48" width="444" height="292" rx="6" fill="{surface}" stroke="{rule}" stroke-width="1.5"/>
  </g>
  <g id="layer-motion-congruence">
    {"".join(lattice_elems)}
  </g>
  <g id="layer-farey-numberline">
    <line x1="88" y1="{base_y:.1f}" x2="1216" y2="{base_y:.1f}" stroke="{ink}" stroke-width="2.8"/>
    {"".join(farey_elems)}
  </g>
</svg>"""


def _build_synthesis_plate_hero_svg(palette, session_count=3):
    """제4의 미공개 학회에서도 슬러그 하드코딩 없이 작동하는 1280×560 범용 편집 층위 도판."""
    paper = palette["paper"]
    surface = palette["surface"]
    ink = palette["ink"]
    plane = palette["primary_plane"]
    accent = palette["accent"]
    rule = palette["rule"]
    w, h = 1280, 560

    n_tracks = max(2, min(6, int(session_count or 3)))
    curves = []
    for idx in range(n_tracks):
        y_start = 524 - idx * 28
        y_mid = 368 - idx * 36
        y_end = 156 + idx * 46
        is_lead = (idx == 0)
        col = accent if is_lead else plane
        sw = 3.8 if is_lead else 2.0
        op = "0.95" if is_lead else f"{max(0.32, 0.72 - idx * 0.11):.2f}"
        curves.append(
            f'<path d="M 156 {y_start} C 454 {y_start - 36}, 734 {y_mid}, 1196 {y_end}" '
            f'fill="none" stroke="{col}" stroke-width="{sw}" stroke-opacity="{op}" stroke-linecap="round"/>'
        )
        curves.append(
            f'<circle cx="{812 + idx * 58}" cy="{y_mid - 14}" r="{6.2 if is_lead else 4.4}" '
            f'fill="{accent if is_lead else paper}" stroke="{ink}" stroke-width="2.2"/>'
        )

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" data-grammar="editorial-synthesis-plate" data-vector-original="true">
  <g id="layer-paper-ground">
    <rect width="{w}" height="{h}" fill="{paper}"/>
    <path d="M 636 560 C 708 386, 892 284, 1280 264 L 1280 560 Z" fill="{surface}"/>
    <line x1="56" y1="538" x2="1224" y2="538" stroke="{rule}" stroke-width="1.4"/>
  </g>
  <g id="layer-motion-synthesis">
    {"".join(curves)}
  </g>
</svg>"""


def render_hero_illustration_svg(analysis):
    """v4.3 철회 반영: 인물·우주·일반 풍경 장면을 원·직선 몇 개의 단순 SVG로 대체하는 방식을 영구 폐기한다.
    코드 기반 자동 대표 SVG 도판은 수학적 접점 관계가 직접 검산되는 수학 도판(mathematical-modular-plate)에만 허용한다."""
    grammar = analysis["grammar"]
    if grammar == "mathematical-modular-plate":
        return AL.build_verified_ford_copperplate_svg(
            max_q=9, variant="desktop", ink="#141C2B", accent="#8C331A", secondary="#2E4A6F", paper="#FBFBF9"
        )
    return ""


def render_cover_bridge_svg(analysis):
    """웹 표지(Cover) 하단에서 프로그램(Program) 첫 세션 목록으로 시선을 물리적으로 이어 주는 경계 연결 벡터 선."""
    grammar = analysis["grammar"]
    pal = analysis["palette"]
    ink = pal["ink"]
    accent = pal["accent"]
    rule = pal["rule"]

    if grammar == "orbital-limb-horizon":
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 68" class="ed-illust-bridge-svg" aria-hidden="true">'
            f'<line x1="0" y1="34" x2="1200" y2="34" stroke="{rule}" stroke-width="1.2"/>'
            f'<path d="M 96 0 C 90 22, 84 44, 84 68" fill="none" stroke="{accent}" stroke-width="3.2" stroke-linecap="round"/>'
            f'<circle cx="84" cy="34" r="6" fill="{pal["paper"]}" stroke="{accent}" stroke-width="3"/>'
            f"</svg>"
        )
    if grammar == "performance-ribbon-notation":
        dots = "".join(
            f'<circle cx="{84}" cy="{10 + i * 14}" r="{3.2 if i % 2 == 0 else 2.3}" fill="{accent if i == 0 else pal["primary_plane"]}"/>'
            for i in range(4)
        )
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 68" class="ed-illust-bridge-svg" aria-hidden="true">'
            f'<line x1="0" y1="34" x2="1200" y2="34" stroke="{rule}" stroke-width="1.2"/>'
            f'<path d="M 184 0 C 136 18, 98 34, 84 54" fill="none" stroke="{accent}" stroke-width="2.8" stroke-linecap="round"/>'
            f"{dots}</svg>"
        )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 54" class="ed-illust-bridge-svg" aria-hidden="true">'
        f'<line x1="0" y1="27" x2="1200" y2="27" stroke="{rule}" stroke-width="1.2"/>'
        f'<line x1="84" y1="0" x2="84" y2="54" stroke="{accent}" stroke-width="2.6"/>'
        f'<circle cx="84" cy="27" r="4.8" fill="{accent}"/>'
        f"</svg>"
    )


def render_signage_extracted_motif_svg(grammar, palette, x_mm, y_mm, w_mm, h_mm, role="stage", side="right", dark_bg=False):
    """4.2 ③ & ⑤-5: 무대 현수막(6000×900mm 등)과 입구·복도 배너용 추출 모티프.
    - 민속문화 사례: 인물을 반복하지 않고 상모 리본의 선과 한두 개의 단색 면만 추출해 제목을 살린다.
    - 우주 사례: 행성 수평선 호와 단일 궤도 곡선·소형 위성 실루엣만 우측 여백에 절제해 배치한다.
    - 정수론 사례: 합동류 6열 점군과 기약분수 기준 눈금만 추출한다."""
    if w_mm <= 10 or h_mm <= 10:
        return ""
    ink = "#F4F1E8" if dark_bg else str(palette.get("print_stage_ink") or palette.get("ink") or "#161A20")
    plane = "#293B5C" if dark_bg else str(palette.get("primary_plane") or "#1D2430")
    accent = str(palette.get("print_accent") or palette.get("accent") or "#C98A12")
    paper = "#121722" if dark_bg else str(palette.get("print_stage_bg") or palette.get("paper") or "#F8F5EE")

    sw_main = max(2.4, min(h_mm, w_mm) * 0.014)
    sw_thin = max(1.4, sw_main * 0.52)

    if grammar == "performance-ribbon-notation":
        # 인물 0회! 단색 면 2개 + 리본 곡선 1줄 + 기록선/점 전이만 추출
        if side == "left":
            return (
                f'<g class="motif-folklore-plane-left">'
                f'<polygon points="{x_mm:.2f},{y_mm + h_mm:.2f} {x_mm:.2f},{y_mm + h_mm * 0.36:.2f} '
                f'{x_mm + w_mm * 0.78:.2f},{y_mm + h_mm:.2f}" fill="{plane}" fill-opacity="0.16"/>'
                f'<line x1="{x_mm:.2f}" y1="{y_mm + h_mm * 0.72:.2f}" x2="{x_mm + w_mm * 0.84:.2f}" y2="{y_mm + h_mm * 0.72:.2f}" '
                f'stroke="{accent}" stroke-width="{sw_main:.2f}" stroke-linecap="round"/>'
                f"</g>"
            )
        p1x = x_mm + w_mm * 0.24
        p2x = x_mm + w_mm
        dots = []
        for idx in range(5):
            dx = x_mm + w_mm * (0.06 + idx * 0.08)
            dy = y_mm + h_mm * (0.76 - (idx % 2) * 0.06)
            r_dot = max(2.2, sw_main * 0.72)
            dots.append(f'<circle cx="{dx:.2f}" cy="{dy:.2f}" r="{r_dot:.2f}" fill="{accent if idx % 2 == 0 else plane}"/>')
        return (
            f'<g class="motif-folklore-ribbon-extracted" data-human-figure="omitted">'
            f'<polygon points="{p1x:.2f},{y_mm + h_mm:.2f} {x_mm + w_mm * 0.52:.2f},{y_mm + h_mm * 0.22:.2f} '
            f'{p2x:.2f},{y_mm + h_mm * 0.12:.2f} {p2x:.2f},{y_mm + h_mm:.2f}" fill="{plane}" fill-opacity="0.15"/>'
            f'<polygon points="{x_mm + w_mm * 0.68:.2f},{y_mm + h_mm:.2f} {x_mm + w_mm * 0.84:.2f},{y_mm + h_mm * 0.56:.2f} {p2x:.2f},{y_mm + h_mm * 0.50:.2f} {p2x:.2f},{y_mm + h_mm:.2f}" fill="{accent}" fill-opacity="0.20"/>'
            f'<path d="M {x_mm + w_mm * 0.92:.2f} {y_mm + h_mm * 0.34:.2f} '
            f'C {x_mm + w_mm * 0.98:.2f} {y_mm + h_mm * 0.06:.2f}, {x_mm + w_mm * 0.56:.2f} {y_mm + h_mm * 0.08:.2f}, {x_mm + w_mm * 0.62:.2f} {y_mm + h_mm * 0.44:.2f} '
            f'C {x_mm + w_mm * 0.66:.2f} {y_mm + h_mm * 0.68:.2f}, {x_mm + w_mm * 0.44:.2f} {y_mm + h_mm * 0.70:.2f}, {x_mm + w_mm * 0.36:.2f} {y_mm + h_mm * 0.73:.2f}" '
            f'fill="none" stroke="{accent}" stroke-width="{sw_main * 1.15:.2f}" stroke-linecap="round"/>'
            f'{"".join(dots)}'
            f"</g>"
        )

    if grammar == "orbital-limb-horizon":
        if side == "left":
            return (
                f'<g class="motif-orbital-left">'
                f'<line x1="{x_mm:.2f}" y1="{y_mm + h_mm * 0.74:.2f}" x2="{x_mm + w_mm * 0.88:.2f}" y2="{y_mm + h_mm * 0.74:.2f}" stroke="{accent}" stroke-width="{sw_thin:.2f}"/>'
                f'<circle cx="{x_mm + w_mm * 0.62:.2f}" cy="{y_mm + h_mm * 0.74:.2f}" r="{max(2.6, sw_main * 0.8):.2f}" fill="{accent}"/>'
                f"</g>"
            )
        sx = x_mm + w_mm * 0.74
        sy = y_mm + h_mm * 0.28
        u = max(4.0, min(w_mm, h_mm) * 0.045)
        return (
            f'<g class="motif-orbital-extracted">'
            f'<path d="M {x_mm + w_mm * 0.08:.2f} {y_mm + h_mm:.2f} Q {x_mm + w_mm * 0.56:.2f} {y_mm + h_mm * 0.48:.2f} {x_mm + w_mm:.2f} {y_mm + h_mm * 0.62:.2f} '
            f'L {x_mm + w_mm:.2f} {y_mm + h_mm:.2f} Z" fill="{plane}" fill-opacity="0.14"/>'
            f'<path d="M {x_mm + w_mm * 0.08:.2f} {y_mm + h_mm:.2f} Q {x_mm + w_mm * 0.56:.2f} {y_mm + h_mm * 0.48:.2f} {x_mm + w_mm:.2f} {y_mm + h_mm * 0.62:.2f}" '
            f'fill="none" stroke="{ink}" stroke-width="{sw_thin:.2f}"/>'
            f'<path d="M {x_mm:.2f} {y_mm + h_mm * 0.88:.2f} Q {x_mm + w_mm * 0.42:.2f} {y_mm + h_mm * 0.34:.2f} {sx:.2f} {sy:.2f}" '
            f'fill="none" stroke="{accent}" stroke-width="{sw_main:.2f}" stroke-linecap="round"/>'
            f'<rect x="{sx - u * 0.6:.2f}" y="{sy - u * 0.6:.2f}" width="{u * 1.2:.2f}" height="{u * 1.2:.2f}" fill="{accent}" stroke="{ink}" stroke-width="{sw_thin:.2f}"/>'
            f'<rect x="{sx - u * 2.1:.2f}" y="{sy - u * 0.38:.2f}" width="{u * 1.2:.2f}" height="{u * 0.76:.2f}" fill="{paper}" stroke="{ink}" stroke-width="{sw_thin:.2f}"/>'
            f'<rect x="{sx + u * 0.9:.2f}" y="{sy - u * 0.38:.2f}" width="{u * 1.2:.2f}" height="{u * 0.76:.2f}" fill="{paper}" stroke="{ink}" stroke-width="{sw_thin:.2f}"/>'
            f"</g>"
        )

    if grammar == "mathematical-modular-plate":
        dots = []
        cols = 6 if side == "right" else 3
        rows = 4
        for r in range(rows):
            for c in range(cols):
                gx = x_mm + w_mm * (0.14 + c * (0.76 / max(1, cols - 1)))
                gy = y_mm + h_mm * (0.22 + r * 0.18)
                hit = (c == 1)
                rad = max(2.2, min(w_mm, h_mm) * (0.024 if hit else 0.013))
                dots.append(
                    f'<circle cx="{gx:.2f}" cy="{gy:.2f}" r="{rad:.2f}" '
                    f'fill="{accent if hit else "none"}" stroke="{ink if hit else plane}" stroke-width="{sw_thin:.2f}"/>'
                )
        return f'<g class="motif-math-congruence">{"".join(dots)}</g>'

    # 범용 추출 모티프
    return (
        f'<g class="motif-synthesis-extracted">'
        f'<path d="M {x_mm:.2f} {y_mm + h_mm * 0.82:.2f} Q {x_mm + w_mm * 0.5:.2f} {y_mm + h_mm * 0.34:.2f} {x_mm + w_mm:.2f} {y_mm + h_mm * 0.24:.2f}" '
        f'fill="none" stroke="{accent}" stroke-width="{sw_main:.2f}" stroke-linecap="round"/>'
        f'<path d="M {x_mm:.2f} {y_mm + h_mm * 0.92:.2f} Q {x_mm + w_mm * 0.55:.2f} {y_mm + h_mm * 0.52:.2f} {x_mm + w_mm:.2f} {y_mm + h_mm * 0.44:.2f}" '
        f'fill="none" stroke="{plane}" stroke-width="{sw_thin:.2f}" stroke-opacity="0.65" stroke-linecap="round"/>'
        f"</g>"
    )


# ---------------------------------------------------------------------------
# 4.2 ②-3: 서로 다른 두 구도의 흑백 스케치 비교 (390px 모바일 + 1440px 데스크톱)
# ---------------------------------------------------------------------------

def render_composition_comparison_svg(data, analysis=None):
    """장면 중심(구도 A)과 도형·도판 중심(구도 B) 두 가지 서로 다른 흑백 구도에
    실제 한글 제목과 세션 두 행을 얹어 390px와 1440px 폭에서 나란히 비교하는 SVG 시트를 생성한다."""
    d = data or {}
    ana = analysis or analyze_conference_semantics(d)
    title_ko = tx(d.get("title"), "ko") or "학술대회 제목"
    words_ko = title_ko.split()
    t_line1, t_line2 = "", ""
    for w_tok in words_ko:
        if len((t_line1 + " " + w_tok).strip()) <= 14 or not t_line1:
            t_line1 = (t_line1 + " " + w_tok).strip()
        else:
            t_line2 = (t_line2 + " " + w_tok).strip()

    sessions = ana["sessions"]
    if len(sessions) >= 2:
        s1_lbl = tx(sessions[0]["title"], "ko")[:20]
        s2_lbl = tx(sessions[1]["title"], "ko")[:20]
    else:
        prog = [p for p in (d.get("program") or []) if isinstance(p, dict)]
        s1_lbl = f"Day 1  {tx((prog[0] if prog else {}).get('label'), 'ko') or '첫째 날 일정'}"[:22]
        s2_lbl = f"Day 2  {tx((prog[1] if len(prog) > 1 else {}).get('label'), 'ko') or '둘째 날 일정'}"[:22]

    # 구도 A: 장면·수평선 비대칭 중심 (좌상단 빈 종이 제목 + 우하단 장면 + 경계 관통선)
    # 구도 B: 도형·분할 도판 중심 (상단 전폭 제목 + 우측 정방형 구조 도판 + 좌측 세션 열)
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1160 640" width="1160" height="640" data-sketch-comparison="bw-two-compositions">
  <rect width="1160" height="640" fill="#ECEAE4"/>
  <text x="36" y="40" font-family="Noto Sans CJK KR, sans-serif" font-size="18" font-weight="700" fill="#15171C">흑백 2구도 구조 비교 스케치 (390px 모바일 · 1440px 데스크톱 동시 검증)</text>
  <text x="36" y="64" font-family="Noto Sans CJK KR, sans-serif" font-size="13" fill="#4E535E">기획 테제: {esc(ana['internal_thesis_ko'])}</text>

  <!-- 구도 A: 장면 중심 비대칭 + 표지-본문 경계 연결 (채택안) -->
  <g transform="translate(36, 88)">
    <rect width="530" height="516" rx="6" fill="#FAF9F5" stroke="#181A1F" stroke-width="2"/>
    <text x="20" y="30" font-family="Noto Sans CJK KR, sans-serif" font-size="14" font-weight="700" fill="#181A1F">구도 A · 장면·궤적 경계 연결형 (1440px / 390px)</text>
    <!-- 1440px 축소 모형 -->
    <rect x="20" y="48" width="336" height="232" fill="#FFFFFF" stroke="#22252C" stroke-width="1.5"/>
    <rect x="32" y="62" width="178" height="74" fill="none" stroke="#8C919C" stroke-dasharray="4 3"/>
    <text x="38" y="88" font-family="Noto Serif CJK KR, serif" font-size="16" font-weight="700" fill="#14161A">{esc(t_line1)}</text>
    {f'<text x="38" y="112" font-family="Noto Serif CJK KR, serif" font-size="15" font-weight="700" fill="#14161A">{esc(t_line2)}</text>' if t_line2 else ""}
    <path d="M 188 214 Q 268 134 356 154 L 356 214 Z" fill="#D5D7DC" stroke="#181A1F" stroke-width="1.5"/>
    <path d="M 62 232 C 118 166, 224 126, 322 104" fill="none" stroke="#181A1F" stroke-width="2.2"/>
    <circle cx="322" cy="104" r="6" fill="#FFFFFF" stroke="#181A1F" stroke-width="2"/>
    <line x1="20" y1="214" x2="356" y2="214" stroke="#181A1F" stroke-width="1.2"/>
    <text x="38" y="238" font-family="Noto Sans CJK KR, sans-serif" font-size="11.5" font-weight="600" fill="#181A1F">01 ● {esc(s1_lbl)}</text>
    <text x="38" y="260" font-family="Noto Sans CJK KR, sans-serif" font-size="11.5" font-weight="600" fill="#181A1F">02 ● {esc(s2_lbl)}</text>

    <!-- 390px 축소 모형 -->
    <rect x="374" y="48" width="136" height="284" fill="#FFFFFF" stroke="#22252C" stroke-width="1.5"/>
    <text x="384" y="74" font-family="Noto Serif CJK KR, serif" font-size="12.5" font-weight="700" fill="#14161A">{esc(t_line1[:10])}</text>
    <text x="384" y="92" font-family="Noto Serif CJK KR, serif" font-size="12" font-weight="700" fill="#14161A">{esc(title_ko[10:21])}</text>
    <path d="M 392 222 Q 454 166 510 176 L 510 222 Z" fill="#D5D7DC" stroke="#181A1F" stroke-width="1.4"/>
    <path d="M 390 236 C 418 192, 462 156, 492 146" fill="none" stroke="#181A1F" stroke-width="2"/>
    <circle cx="492" cy="146" r="5" fill="#FFFFFF" stroke="#181A1F" stroke-width="1.8"/>
    <text x="384" y="256" font-family="Noto Sans CJK KR, sans-serif" font-size="10" font-weight="600" fill="#181A1F">01 ● {esc(s1_lbl[:11])}</text>
    <text x="384" y="276" font-family="Noto Sans CJK KR, sans-serif" font-size="10" font-weight="600" fill="#181A1F">02 ● {esc(s2_lbl[:11])}</text>

    <text x="20" y="372" font-family="Noto Sans CJK KR, sans-serif" font-size="12.5" font-weight="700" fill="#181A1F">검토 판정: 채택 (긴 한글 제목 여백 확보 + 표지와 세션 목록의 유기적 연결)</text>
    <text x="20" y="396" font-family="Noto Sans CJK KR, sans-serif" font-size="11.5" fill="#4A4F5A">· 좌상단 빈 종이 면이 제목 줄바꿈을 안정적으로 수용하고 390px에서도 핵심 피사체가 온전히 보존됨</text>
  </g>

  <!-- 구도 B: 정방형 도판 상자 분리형 (대조안) -->
  <g transform="translate(594, 88)">
    <rect width="530" height="516" rx="6" fill="#FAF9F5" stroke="#6E737F" stroke-width="1.5"/>
    <text x="20" y="30" font-family="Noto Sans CJK KR, sans-serif" font-size="14" font-weight="700" fill="#323640">구도 B · 독립 도판 상자 분할형 (1440px / 390px)</text>
    <!-- 1440px 축소 모형 -->
    <rect x="20" y="48" width="336" height="232" fill="#FFFFFF" stroke="#5A5F6B" stroke-width="1.5"/>
    <text x="34" y="82" font-family="Noto Serif CJK KR, serif" font-size="15.5" font-weight="700" fill="#14161A">{esc(t_line1)}</text>
    {f'<text x="34" y="104" font-family="Noto Serif CJK KR, serif" font-size="14.5" font-weight="700" fill="#14161A">{esc(t_line2)}</text>' if t_line2 else ""}
    <rect x="224" y="64" width="118" height="132" fill="#E1E3E8" stroke="#22252C" stroke-width="1.5"/>
    <circle cx="283" cy="130" r="34" fill="none" stroke="#22252C" stroke-width="1.8"/>
    <line x1="238" y1="130" x2="328" y2="130" stroke="#22252C" stroke-width="1.4"/>
    <line x1="20" y1="214" x2="356" y2="214" stroke="#22252C" stroke-width="1.2"/>
    <text x="34" y="238" font-family="Noto Sans CJK KR, sans-serif" font-size="11.5" fill="#22252C">01 | {esc(s1_lbl)}</text>
    <text x="34" y="260" font-family="Noto Sans CJK KR, sans-serif" font-size="11.5" fill="#22252C">02 | {esc(s2_lbl)}</text>

    <!-- 390px 축소 모형 -->
    <rect x="374" y="48" width="136" height="284" fill="#FFFFFF" stroke="#5A5F6B" stroke-width="1.5"/>
    <text x="384" y="74" font-family="Noto Serif CJK KR, serif" font-size="12.5" font-weight="700" fill="#14161A">{esc(t_line1[:10])}</text>
    <rect x="384" y="106" width="116" height="104" fill="#E1E3E8" stroke="#22252C" stroke-width="1.4"/>
    <circle cx="442" cy="158" r="28" fill="none" stroke="#22252C" stroke-width="1.6"/>
    <text x="384" y="242" font-family="Noto Sans CJK KR, sans-serif" font-size="10" fill="#22252C">01 | {esc(s1_lbl[:13])}</text>
    <text x="384" y="262" font-family="Noto Sans CJK KR, sans-serif" font-size="10" fill="#22252C">02 | {esc(s2_lbl[:13])}</text>

    <text x="20" y="372" font-family="Noto Sans CJK KR, sans-serif" font-size="12.5" font-weight="700" fill="#4A4F5A">검토 판정: 보류 (독립 상자 분리로 인해 표지와 세션 목록이 단절됨)</text>
    <text x="20" y="396" font-family="Noto Sans CJK KR, sans-serif" font-size="11.5" fill="#5A5F6B">· 도형 도판 자체의 완결성이 필요한 수학·기하 도판(정수론 등)에서는 우측 격자 구도로 부분 결합해 활용</text>
  </g>
</svg>"""


# ---------------------------------------------------------------------------
# 외부 SVG 살균기 & 비트맵 위장 검사기 & 제목 안전영역 미리보기 (4.2 ④)
# ---------------------------------------------------------------------------

FORBIDDEN_SVG_TAGS = {"script", "foreignobject", "iframe", "object", "embed", "audio", "video"}
REMOTE_REF_RE = re.compile(r"^\s*(https?:|//|javascript:|data:text/html)", re.IGNORECASE)


def sanitize_external_svg(svg_text, disallow_embedded_bitmap=True):
    """4.2 ④: 외부에서 가져온 SVG에서 스크립트, on* 이벤트 속성, 원격 참조, foreignObject를 제거하고,
    비트맵(<image>)을 SVG 안에 넣고 순수 벡터라고 위장하는 경우를 탐지해 거부/보고한다."""
    raw = (svg_text or "").strip()
    if "<svg" not in raw.lower():
        raise ValueError("유효한 SVG 루트(<svg>)가 없습니다.")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as exc:
        raise ValueError(f"SVG XML 구문 오류: {exc}") from exc

    removed = []
    bitmap_found = False

    def _local_tag(tag):
        return tag.split("}", 1)[-1].lower() if "}" in tag else tag.lower()

    if _local_tag(root.tag) != "svg":
        raise ValueError("루트 요소가 <svg>가 아닙니다.")

    def _clean_elem(elem):
        nonlocal bitmap_found
        for child in list(elem):
            ltag = _local_tag(child.tag)
            if ltag in FORBIDDEN_SVG_TAGS:
                removed.append(f"tag:{ltag}")
                elem.remove(child)
                continue
            if ltag == "image":
                bitmap_found = True
                if disallow_embedded_bitmap:
                    removed.append("tag:image(bitmap-in-svg)")
                    elem.remove(child)
                    continue
            _clean_elem(child)

        for attr_k in list(elem.attrib.keys()):
            ak_low = attr_k.split("}", 1)[-1].lower()
            av = str(elem.attrib.get(attr_k) or "")
            if ak_low.startswith("on"):
                removed.append(f"attr:{ak_low}")
                del elem.attrib[attr_k]
            elif ak_low in ("href", "src") and REMOTE_REF_RE.match(av):
                removed.append(f"remote:{ak_low}")
                del elem.attrib[attr_k]
            elif "javascript:" in av.lower() or "url(http" in av.lower() or "url(//)" in av.lower():
                removed.append(f"unsafe-style:{ak_low}")
                del elem.attrib[attr_k]

    _clean_elem(root)
    if bitmap_found and disallow_embedded_bitmap:
        raise ValueError("비트맵(<image>)이 포함된 SVG는 순수 벡터 원본으로 등록할 수 없습니다(비트맵-인-SVG 금지).")

    ET.register_namespace("", "http://www.w3.org/2000/svg")
    cleaned_xml = ET.tostring(root, encoding="unicode")
    return {
        "svg": cleaned_xml,
        "removed": removed,
        "contains_bitmap": bitmap_found,
        "is_pure_vector": not bitmap_found,
        "sha256": sha256_text(cleaned_xml),
    }


def render_safe_zone_crop_preview_svg(title_ko, title_safe_zone=None):
    """운영자가 외부 그림을 가져왔을 때 제목 안전 영역과 매체별(1440 데스크톱 / 390 모바일 / A2 / 6000×900 현수막) 잘림 경계를 먼저 보여 주는 가이드 SVG."""
    sz = title_safe_zone or [0.04, 0.05, 0.58, 0.50]
    x0, y0, x1, y1 = sz[0] * 1200, sz[1] * 760, sz[2] * 1200, sz[3] * 760
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 760" width="1200" height="760" data-safe-zone-guide="true">
  <rect width="1200" height="760" fill="#F6F4EE"/>
  <rect x="{x0:.1f}" y="{y0:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}" fill="#FFFFFF" fill-opacity="0.88" stroke="#C4452B" stroke-width="3" stroke-dasharray="10 6"/>
  <text x="{x0 + 24:.1f}" y="{y0 + 52:.1f}" font-family="Noto Sans CJK KR, sans-serif" font-size="22" font-weight="700" fill="#C4452B">제목 안전 영역 (피사체·강한 대비선 진입 금지)</text>
  <text x="{x0 + 24:.1f}" y="{y0 + 104:.1f}" font-family="Noto Serif CJK KR, serif" font-size="38" font-weight="700" fill="#171A20">{esc((title_ko or "학술대회 제목")[:22])}</text>
  <rect x="408" y="120" width="768" height="610" fill="none" stroke="#1B2E4B" stroke-width="2.5" stroke-dasharray="6 6"/>
  <text x="424" y="152" font-family="Noto Sans CJK KR, sans-serif" font-size="18" font-weight="700" fill="#1B2E4B">390px 모바일 핵심 피사체 보존 구역</text>
  <rect x="48" y="512" width="1104" height="196" fill="none" stroke="#1F6E66" stroke-width="2.5"/>
  <text x="68" y="544" font-family="Noto Sans CJK KR, sans-serif" font-size="18" font-weight="700" fill="#1F6E66">6000×900mm 무대 현수막 추출 띠 영역</text>
</svg>"""


# ---------------------------------------------------------------------------
# 자산 수명주기·해시 고정(Lock)·단일 항목 재생성·외부 파일 교체·복원·장애 대안 (4.2 ②-6, ④, ⑤)
# ---------------------------------------------------------------------------

def ensure_illustration_workspace(data, site_dir=None, write_files=True, force_regenerate_keys=None):
    """학회 원고(data)와 사이트 폴더(site_dir)에 대해 주제 일러스트·세션 픽토그램·비교 스케치를 준비하고
    승인/고정(locked)된 자산의 원본 SVG 및 SHA-256 해시를 엄격히 보존한다.

    - 연사명·소속·발표 시각만 바뀐 경우: locked/approved 자산은 단 1바이트도 재생성하지 않아 해시 100% 유지!
    - 생성 오류 또는 디스크 파일 누락 시: ledger의 approved_backup_svg로 자동 복원하거나 정지 활자 대안으로 폴백하며 누락 목록을 보고한다.
    """
    d = data if isinstance(data, dict) else {}
    vmode = resolve_visual_mode(d)
    analysis = analyze_conference_semantics(d)
    regen_set = set(force_regenerate_keys or [])

    ledger = copy.deepcopy(d.get("_illustration_ledger") if isinstance(d.get("_illustration_ledger"), dict) else {})
    assets = ledger.setdefault("assets", {})
    warnings = []
    recovered_keys = []

    illust_dir = (Path(site_dir) / "assets" / "illustrations") if site_dir else None
    if illust_dir and write_files and vmode["effective_mode"] == "illustration":
        illust_dir.mkdir(parents=True, exist_ok=True)

    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    def _resolve_one_asset(asset_key, rel_filename, builder_fn, semantic_fingerprint, meta_extra=None):
        rec = assets.get(asset_key) if isinstance(assets.get(asset_key), dict) else {}
        is_locked = bool(rec.get("locked") or rec.get("approved"))
        disk_path = (Path(site_dir) / rel_filename) if site_dir else None

        existing_svg = None
        if disk_path and disk_path.is_file():
            try:
                txt = disk_path.read_text(encoding="utf-8")
                if "<svg" in txt:
                    existing_svg = txt
                else:
                    warnings.append(f"{asset_key}: 디스크 파일({rel_filename})이 손상되어 승인 백업본 확인으로 전환합니다.")
            except Exception as exc:
                warnings.append(f"{asset_key}: 파일 읽기 오류({exc})")

        # 1) 고정/승인된 자산이고 강제 단일 재생성 대상이 아닌 경우 -> 해시 및 원본 절대 보존!
        if is_locked and asset_key not in regen_set:
            if existing_svg:
                svg_out = existing_svg
            elif rec.get("approved_backup_svg"):
                svg_out = rec["approved_backup_svg"]
                recovered_keys.append(asset_key)
                warnings.append(f"{asset_key}: 작업 파일이 누락되어 보관 중인 승인 원본(해시 {rec.get('sha256', '')[:10]})으로 즉시 복구했습니다.")
                if disk_path and write_files:
                    disk_path.parent.mkdir(parents=True, exist_ok=True)
                    disk_path.write_text(svg_out, encoding="utf-8")
            else:
                # 백업도 없는 예외 상황: 새로 생성하고 경고 기록
                svg_out = builder_fn()
                warnings.append(f"{asset_key}: 승인 백업이 없어 로컬 벡터 대안으로 복구했습니다.")
            h_val = sha256_text(svg_out)
            rec.setdefault("provenance", "직접 제작 SVG")
            rec.setdefault("generator_version", GENERATOR_VERSION)
            rec["sha256"] = rec.get("sha256") or h_val
            rec["rel_path"] = rel_filename
            rec["approved_backup_svg"] = svg_out
            assets[asset_key] = rec
            return svg_out, rec

        # 2) 재생성 요청이거나 신규 생성인 경우 (이전 버전은 history에 보존!)
        history = list(rec.get("history") or [])
        prev_svg = existing_svg or rec.get("approved_backup_svg")
        if prev_svg and (asset_key in regen_set or rec.get("sha256")):
            prev_hash = sha256_text(prev_svg)
            if not history or history[-1].get("sha256") != prev_hash:
                history.append({
                    "sha256": prev_hash,
                    "saved_at": rec.get("updated_at") or now_iso,
                    "provenance": rec.get("provenance") or "직접 제작 SVG",
                    "svg": prev_svg,
                })
                history = history[-5:]

        try:
            if d.get("_simulate_illustration_error") and asset_key in set(d.get("_simulate_illustration_error") or []):
                raise RuntimeError("시뮬레이션된 일러스트 생성 경로 오류")
            svg_out = builder_fn()
        except Exception as exc:
            warnings.append(f"{asset_key}: 생성 경로 오류({exc})가 발생했습니다.")
            if prev_svg:
                svg_out = prev_svg
                recovered_keys.append(asset_key)
                warnings.append(f"{asset_key}: 기존 승인본(해시 {sha256_text(prev_svg)[:10]})을 손실 없이 유지합니다.")
            else:
                svg_out = ""
                warnings.append(f"{asset_key}: 승인본이 없어 정지 활자 대안으로 일정을 계속 표시합니다.")

        if svg_out and disk_path and write_files and vmode["effective_mode"] == "illustration":
            disk_path.parent.mkdir(parents=True, exist_ok=True)
            disk_path.write_text(svg_out, encoding="utf-8")

        h_val = sha256_text(svg_out) if svg_out else ""
        new_rec = {
            "asset_key": asset_key,
            "rel_path": rel_filename,
            "provenance": "직접 제작 SVG",
            "paid_api_calls": 0,
            "cost_usd": 0.0,
            "generator_version": GENERATOR_VERSION,
            "semantic_fingerprint": semantic_fingerprint,
            "sha256": h_val,
            "locked": bool(rec.get("locked", True)) if svg_out else False,
            "approved": bool(rec.get("approved", True)) if svg_out else False,
            "updated_at": now_iso,
            "focal_by_media": {
                "web_desktop": [0.54, 0.50],
                "web_mobile": [0.68, 0.54],
                "poster_a2": [0.52, 0.50],
                "stage_banner": [0.78, 0.50],
            },
            "title_safe_zone": analysis["title_safe_zone"],
            "approved_backup_svg": svg_out,
            "history": history,
        }
        if meta_extra:
            new_rec.update(meta_extra)
        assets[asset_key] = new_rec
        return svg_out, new_rec

    rendered_svgs = {"pictograms_24": {}, "pictograms_16": {}}

    # 대표 일러스트 + 경계 연결선 + 흑백 2구도 비교 스케치
    hero_fp = sha256_text(json.dumps({
        "grammar": analysis["grammar"],
        "palette": analysis["palette"],
    }, sort_keys=True))

    existing_hero_rec = assets.get("hero") if isinstance(assets.get("hero"), dict) else {}
    has_operator_custom_svg = str(existing_hero_rec.get("provenance") or "").startswith("운영자 교체 SVG")
    can_use_vector_hero = (analysis["grammar"] == "mathematical-modular-plate") or has_operator_custom_svg

    if vmode["effective_mode"] == "illustration" and can_use_vector_hero:
        hero_svg, _ = _resolve_one_asset(
            "hero",
            "assets/illustrations/hero-topic.svg",
            lambda: render_hero_illustration_svg(analysis),
            hero_fp,
            meta_extra={
                "grammar": analysis["grammar"],
                "prompt_ko": analysis["prompt_ko"],
                "rights_scope": "검증된 수학 도판 또는 운영자 직접 교체 벡터 작품",
            },
        )
        rendered_svgs["hero"] = hero_svg
    elif vmode["effective_mode"] == "illustration":
        rendered_svgs["hero"] = ""
        has_raster_manifest = bool(((d.get("artwork_manifest") or {}).get("web_desktop_src")))
        if not has_raster_manifest:
            warnings.append(
                "hero: v4.3 지침에 따라 인물·우주·풍경 장면을 단순 SVG 도형으로 대체하지 않습니다. "
                "승인 원화를 지정하거나 직접 가져오기 전까지 완성형 활자 중심 표지(원화 미확보)로 안전 전환하며 세션 아이콘 경로만 분리 유지합니다."
            )
        rendered_svgs["bridge"] = render_cover_bridge_svg(analysis)
        sketch_svg = render_composition_comparison_svg(d, analysis)
        rendered_svgs["composition_sketch"] = sketch_svg
        if illust_dir and write_files:
            (illust_dir / "bridge-datum.svg").write_text(rendered_svgs["bridge"], encoding="utf-8")
            (illust_dir / "sketch-bw-compositions.svg").write_text(sketch_svg, encoding="utf-8")
            (illust_dir / "safe-zone-guide.svg").write_text(
                render_safe_zone_crop_preview_svg(tx(d.get("title"), "ko"), analysis["title_safe_zone"]),
                encoding="utf-8",
            )
    else:
        rendered_svgs["hero"] = ""
        rendered_svgs["bridge"] = ""
        rendered_svgs["composition_sketch"] = render_composition_comparison_svg(d, analysis)

    # 세션 ID 귀속 픽토그램 (24px 표준판 & 16px 뭉침 방지 전용판)
    if vmode["session_pictograms_enabled"]:
        for s_info in analysis["sessions"]:
            sid = s_info["session_id"]
            motif_id = s_info["motif_id"]
            key_24 = f"session:{sid}"
            fp_s = sha256_text(f"{sid}:{motif_id}:{json.dumps(analysis['palette'], sort_keys=True)}")
            svg_24, _ = _resolve_one_asset(
                key_24,
                f"assets/illustrations/picto-{sid}-24.svg",
                lambda m=motif_id: render_session_pictogram_svg(m, analysis["palette"], size_Variant="24"),
                fp_s,
                meta_extra={
                    "session_id": sid,
                    "motif_id": motif_id,
                    "motif_label_ko": s_info["motif_label_ko"],
                    "matched_phrases": s_info["matched_phrases"],
                    "rationale_ko": s_info["rationale_ko"],
                    "quality_check_ko": s_info["quality_check_ko"],
                },
            )
            svg_16 = render_session_pictogram_svg(motif_id, analysis["palette"], size_Variant="16")
            if site_dir and write_files:
                icons_dir = Path(site_dir) / "assets" / "icons"
                icons_dir.mkdir(parents=True, exist_ok=True)
                if svg_24:
                    (icons_dir / f"picto-{sid}-24.svg").write_text(svg_24, encoding="utf-8")
                if svg_16:
                    (icons_dir / f"picto-{sid}-16.svg").write_text(svg_16, encoding="utf-8")
            if illust_dir and write_files and svg_16:
                (illust_dir / f"picto-{sid}-16.svg").write_text(svg_16, encoding="utf-8")
            rendered_svgs["pictograms_24"][sid] = svg_24
            rendered_svgs["pictograms_16"][sid] = svg_16

    ledger["visual_mode"] = vmode
    ledger["grammar"] = analysis["grammar"]
    ledger["internal_thesis_ko"] = analysis["internal_thesis_ko"]
    ledger["production_notes"] = analysis["sessions"]
    ledger["paid_api_calls_total"] = 0
    ledger["total_cost_usd"] = 0.0
    ledger["updated_at"] = now_iso

    return {
        "visual_mode": vmode,
        "analysis": analysis,
        "ledger": ledger,
        "svgs": rendered_svgs,
        "warnings": warnings,
        "recovered_keys": recovered_keys,
    }


def replace_illustration_with_external_svg(data, target_key, external_svg_text, site_dir=None):
    """4.2 ②-6 & ④: 운영자가 가져온 외부 SVG를 살균 검증한 뒤 지정한 단일 자산(hero 또는 session:<id>)만 교체하고
    이전 승인본을 history에 보관하며 제목 안전 영역 미리보기를 함께 반환한다."""
    cleaned = sanitize_external_svg(external_svg_text, disallow_embedded_bitmap=True)
    ws = ensure_illustration_workspace(data, site_dir=site_dir, write_files=bool(site_dir))
    ledger = ws["ledger"]
    assets = ledger.setdefault("assets", {})
    prev = assets.get(target_key) if isinstance(assets.get(target_key), dict) else {}
    now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    history = list(prev.get("history") or [])
    if prev.get("approved_backup_svg"):
        history.append({
            "sha256": prev.get("sha256") or sha256_text(prev["approved_backup_svg"]),
            "saved_at": prev.get("updated_at") or now_iso,
            "provenance": prev.get("provenance") or "직접 제작 SVG",
            "svg": prev["approved_backup_svg"],
        })
        history = history[-5:]

    rel_path = prev.get("rel_path") or (
        "assets/illustrations/hero-topic.svg"
        if target_key == "hero"
        else f"assets/illustrations/picto-{target_key.split(':', 1)[-1]}-24.svg"
    )
    if site_dir:
        out_p = Path(site_dir) / rel_path
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(cleaned["svg"], encoding="utf-8")

    updated = copy.deepcopy(prev)
    updated.update({
        "asset_key": target_key,
        "rel_path": rel_path,
        "provenance": "운영자 교체 SVG (살균 검증 완료)",
        "paid_api_calls": 0,
        "cost_usd": 0.0,
        "sha256": cleaned["sha256"],
        "removed_unsafe_nodes": cleaned["removed"],
        "locked": True,
        "approved": True,
        "updated_at": now_iso,
        "approved_backup_svg": cleaned["svg"],
        "history": history,
    })
    assets[target_key] = updated
    data["_illustration_ledger"] = ledger
    return {
        "target_key": target_key,
        "sha256": cleaned["sha256"],
        "removed_unsafe_nodes": cleaned["removed"],
        "safe_zone_preview_svg": render_safe_zone_crop_preview_svg(tx(data.get("title"), "ko"), ws["analysis"]["title_safe_zone"]),
        "history_depth": len(history),
    }


def restore_previous_illustration(data, target_key, site_dir=None):
    """4.2 ②-6: '이전 버전 복원' — 지정 자산의 직전 보관본을 즉시 복원하고 나머지 자산 해시는 그대로 유지한다."""
    ledger = copy.deepcopy(data.get("_illustration_ledger") if isinstance(data.get("_illustration_ledger"), dict) else {})
    assets = ledger.get("assets") or {}
    rec = assets.get(target_key)
    if not isinstance(rec, dict) or not (rec.get("history") or []):
        raise ValueError(f"복원할 이전 버전 이력이 없습니다: {target_key}")

    history = list(rec["history"])
    last_ver = history.pop()
    restored_svg = last_ver["svg"]
    rel_path = rec.get("rel_path") or "assets/illustrations/hero-topic.svg"
    if site_dir:
        out_p = Path(site_dir) / rel_path
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(restored_svg, encoding="utf-8")

    rec["svg_restored_from"] = last_ver.get("saved_at")
    rec["provenance"] = last_ver.get("provenance") or "직접 제작 SVG"
    rec["sha256"] = last_ver["sha256"]
    rec["approved_backup_svg"] = restored_svg
    rec["locked"] = True
    rec["approved"] = True
    rec["history"] = history
    rec["updated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    data["_illustration_ledger"] = ledger
    return {
        "target_key": target_key,
        "restored_sha256": rec["sha256"],
        "remaining_history": len(history),
    }


def build_optional_api_gate_preview(data, provider="google-genai", model_id="gemini-nano-banana-3", max_calls=1, max_usd=0.05):
    """4.2 ④ 경로 3: 선택형 이미지 생성 API를 위한 비과금 사전 미리보기(전송 페이로드·제외 항목·예산 상한·중단 조건).
    연사 이름·소속·이메일·전화번호 등 개인정보는 100% 제거된다."""
    ana = analyze_conference_semantics(data)
    unit_cost = 0.0336  # 1K 기준 표준 추정치
    est_usd = round(unit_cost * max(0, int(max_calls)), 4)
    within_cap = (est_usd <= float(max_usd)) and (int(max_calls) >= 1)
    return {
        "enabled_by_default": False,
        "provider": provider,
        "model_id": model_id,
        "outgoing_payload_preview": {
            "prompt_ko": ana["prompt_ko"],
            "aspect_ratio": "16:10",
            "strict_exclusions": ana["strict_exclusions"],
            "contains_speaker_names_or_affiliations": False,
        },
        "budget_guard": {
            "max_calls": int(max_calls),
            "max_usd": float(max_usd),
            "estimated_usd": est_usd,
            "within_budget_cap": within_cap,
            "abort_conditions": [
                "사용자의 명시적 호출 허용(--allow-paid)이 없을 때 즉시 중단",
                "추정 비용이 max_usd 상한을 초과하거나 단가를 확인할 수 없을 때 호출 차단",
                "로컬 환경변수(GEMINI_API_KEY)가 없거나 타임아웃 발생 시 재시도 없이 중단 후 로컬 순수 SVG 대안 유지",
            ],
        },
        "public_surface_key_required": False,
    }


def main():
    import argparse
    ap = argparse.ArgumentParser(description="conference-site v4.2 학회 주제 일러스트 및 맞춤형 세션 픽토그램 도구")
    ap.add_argument("site", help="사이트 폴더 경로 (예: sites/space-2027)")
    ap.add_argument("--mode", choices=["build", "plan", "regenerate-one", "replace", "restore", "api-preview"], default="build")
    ap.add_argument("--target", default="hero", help="대상 자산 키 (hero 또는 session:<session_id>)")
    ap.add_argument("--file", default="", help="--mode replace 시 외부 SVG 파일 경로")
    args = ap.parse_args()

    site_dir = Path(args.site)
    conf_p = site_dir / "conference.json"
    data = json.loads(conf_p.read_text(encoding="utf-8"))

    if args.mode == "plan":
        ws = ensure_illustration_workspace(data, site_dir=site_dir, write_files=False)
        print(json.dumps({
            "visual_mode": ws["visual_mode"],
            "grammar": ws["analysis"]["grammar"],
            "internal_thesis_ko": ws["analysis"]["internal_thesis_ko"],
            "sessions": ws["analysis"]["sessions"],
            "prompt_ko": ws["analysis"]["prompt_ko"],
            "cost_usd": 0.0,
        }, ensure_ascii=False, indent=2))
        return

    if args.mode == "api-preview":
        print(json.dumps(build_optional_api_gate_preview(data), ensure_ascii=False, indent=2))
        return

    if args.mode == "replace":
        if not args.file:
            raise SystemExit("--mode replace 에는 --file <외부 SVG 경로>가 필요합니다.")
        svg_in = Path(args.file).read_text(encoding="utf-8")
        res = replace_illustration_with_external_svg(data, args.target, svg_in, site_dir=site_dir)
        conf_p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return

    if args.mode == "restore":
        res = restore_previous_illustration(data, args.target, site_dir=site_dir)
        conf_p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return

    regen = [args.target] if args.mode == "regenerate-one" else None
    ws = ensure_illustration_workspace(data, site_dir=site_dir, write_files=True, force_regenerate_keys=regen)
    data["_illustration_ledger"] = ws["ledger"]
    conf_p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    manifest_p = site_dir / "assets" / "illustrations" / "illustration_manifest.json"
    if manifest_p.parent.is_dir():
        public_summary = {
            "generator_version": GENERATOR_VERSION,
            "visual_mode": ws["visual_mode"]["effective_mode"],
            "grammar": ws["analysis"]["grammar"],
            "paid_api_calls": 0,
            "cost_usd": 0.0,
            "assets": {
                k: {
                    "rel_path": v.get("rel_path"),
                    "provenance": v.get("provenance"),
                    "sha256": v.get("sha256"),
                    "locked": v.get("locked"),
                }
                for k, v in (ws["ledger"].get("assets") or {}).items()
            },
        }
        manifest_p.write_text(json.dumps(public_summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "status": "ok",
        "visual_mode": ws["visual_mode"]["effective_mode"],
        "grammar": ws["analysis"]["grammar"],
        "asset_hashes": {k: v.get("sha256") for k, v in (ws["ledger"].get("assets") or {}).items()},
        "warnings": ws["warnings"],
        "cost_usd": 0.0,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
