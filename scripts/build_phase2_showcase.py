#!/usr/bin/env python3
"""2차 아트디렉션 대표 행사 3종(다일 국제학회 · 실습 워크숍 · 단일 세미나) 2구도 비교 및 원화 유/무 공개본 생성 검증 스크립트.

원칙:
- 저장소의 sites/ 폴더에는 example-2027 외의 폴더를 만들지 않는다(공개 폴더 오염 방지).
- 지정된 출력 디렉터리(기본 /tmp/conf_carbon_phase2_showcases)에 각 행사의:
  1) 구도 A / 구도 B 비교 HTML (동일 원고 전후 비교)
  2) 최종 선정안의 원화/승인 이미지 포함 공개 배포본(--deploy)
  3) 원화 미포함(순수 활자 대체본) 공개 배포본(--deploy)
  을 모두 빌드하고 validate.py · audit_public_zip 검사를 수행한다.
"""
import argparse
import copy
import io
import json
import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import build as B  # noqa: E402
import preflight as PF  # noqa: E402
import validate as V  # noqa: E402
from studio_server import _make_editorial_mock_png  # noqa: E402


def _showcase_definitions():
    return [
        {
            "key": "intl_congress",
            "label_ko": "다일 국제학회",
            "reason_ko": "긴 영문 제호와 이중 괘선 마스트헤드(broadsheet-double), 검산된 포드 원 학술 도판으로 발행물 같은 위계를 세우고 다일·병렬 트랙 탐색으로 즉시 연결함.",
            "comp_a": {"composition": "math-broadsheet", "visual_mode": "illustration", "artwork_mode": "approved_original", "masthead_style": "broadsheet-double", "body_mode": "congress-roles", "title_font": "serif", "paper_tone": "chalk"},
            "comp_b": {"composition": "monograph-ledger", "visual_mode": "typographic", "artwork_mode": "typographic", "masthead_style": "broadsheet-double", "body_mode": "congress-roles", "title_font": "serif", "paper_tone": "cool-ash"},
            "artwork_Manifest": {
                "artwork_mode": "approved_original",
                "effective_kind": "verified_math_plate",
                "lifecycle_state": "approved",
                "public_approved": True,
                "design_approval_status": "pending",
                "caption": {
                    "ko": "도판 I · 기약분수 포드 원(Ford Circles, |ps − qr| = 1) 외접 기하 구조",
                    "en": "Plate I · Ford Circles tangency locus (|ps − qr| = 1) on the modular upper half-plane",
                },
            },
            "data": {
                "slug": "showcase-intl-congress-2027",
                "web_style": "editorial",
                "lang_default": "en",
                "title": {
                    "ko": "2027 산술기하학·보형 형식 및 L-함수 국제학술대회",
                    "en": "International Congress on Arithmetic Geometry, Automorphic Forms & L-Functions 2027",
                },
                "short_title": {"ko": "ICAGL 2027", "en": "ICAGL 2027"},
                "subtitle": {
                    "ko": "갈루아 표현, p-진 코호몰로지와 시무라 다양체의 최근 진전",
                    "en": "Recent Advances in Galois Representations, p-adic Cohomology, and Shimura Varieties",
                },
                "host": {"ko": "예시수리과학연구원 국제학술위원회", "en": " Organizing Committee, Example Institute for Mathematical Sciences"},
                "dates": {
                    "start": "2027-10-18",
                    "end": "2027-10-20",
                    "display": {"ko": "2027년 10월 18일(월) – 20일(수)", "en": "October 18–20, 2027"},
                },
                "venue": {
                    "name": {"ko": "예시수리과학연구원 국제회의동", "en": "International Hall, Example Mathematical Institute"},
                    "room": {"ko": "대강당 101 · 세미나실 202", "en": "Auditorium 101 & Seminar Room 202"},
                    "address": {"ko": "서울특별시 동대문구 예시회기로 85", "en": "85 Example-ro, Dongdaemun-gu, Seoul, Republic of Korea"},
                    "directions": {
                        "ko": "인천국제공항에서 공항철도 서울역 환승 후 1호선 청량리역 하차, 택시 10분.",
                        "en": "Take AREX from Incheon Airport to Seoul Station, transfer to Line 1 (Cheongnyangni), 10 min by taxi.",
                    },
                },
                "registration": {
                    "status": "open",
                    "deadline": "2027-09-30",
                    "timezone": "Asia/Seoul",
                    "timezone_label": "KST (UTC+9)",
                    "fee": {"ko": "일반 USD 150 · 박사후연구원·학생 무료", "en": "Regular USD 150 · Postdocs & Students Waived"},
                    "form_url": "https://example.org/icagl2027-register",
                },
                "speakers": [
                    {"id": "claire-moreau", "name": {"ko": "클레어 모로", "en": "Claire Moreau"}, "affiliation": {"ko": "파리 제11대학 (가상)", "en": "Université Paris-Saclay (Sample)"}, "title": {"ko": "시무라 다양체의 정칙 코호몰로지 소멸 정리", "en": "Vanishing Theorems for Coherent Cohomology of Shimura Varieties"}, "abstract": {"ko": "비분기 소수 위에서의 비틀림 코호몰로지 경계를 증명합니다.", "en": "We establish torsion cohomology bounds at unramified primes."}},
                    {"id": "haruto-sato", "name": {"ko": "사토 하루토", "en": "Haruto Sato"}, "affiliation": {"ko": "교토수리해석연구소 (가상)", "en": "RIMS Kyoto (Sample)"}, "title": {"ko": "p-진 L-함수와 이와사와 주추측의 기하학적 구성", "en": "Geometric Constructions in p-adic L-Functions and Iwasawa Main Conjectures"}, "abstract": {"ko": "오일러 계의 정합성을 통해 특이 소수에서의 하한을 도출합니다.", "en": "Euler system compatibility yields lower bounds at exceptional primes."}},
                    {"id": "seojin-han", "name": {"ko": "한서진", "en": "Seojin Han"}, "affiliation": {"ko": "예시대학교 수리과학부 (가상)", "en": "Example University (Sample)"}, "title": {"ko": "보형 표현의 국소-대역 정합성과 흔적 공식", "en": "Local-Global Compatibility and Arthur Trace Formulae"}, "abstract": {"ko": "내시경적 전이 아래에서의 국소 인자 보존을 다룹니다.", "en": "Preservation of local factors under endoscopic transfer."}},
                ],
                "program": [
                    {
                        "date": "2027-10-18",
                        "label": {"ko": "10월 18일(월) · Day 1", "en": "Oct 18 (Mon) · Day 1"},
                        "items": [
                            {"time": "09:00–09:30", "kind": "registration", "title": {"ko": "등록 및 자료 배부", "en": "Registration & Welcome Packet"}},
                            {"time": "09:30–10:30", "kind": "talk", "speaker_id": "claire-moreau", "title": {"ko": "기조강연 I · 시무라 다양체의 코호몰로지", "en": "Plenary I · Cohomology of Shimura Varieties"}, "track": {"ko": "Track A · 대강당 101", "en": "Track A · Auditorium 101"}},
                            {"time": "11:00–12:00", "kind": "talk", "speaker_id": "haruto-sato", "title": {"ko": "초청강연 · p-진 L-함수와 오일러 계", "en": "Invited Talk · p-adic L-Functions & Euler Systems"}, "track": {"ko": "Track B · 세미나실 202", "en": "Track B · Room 202"}},
                        ],
                    },
                    {
                        "date": "2027-10-19",
                        "label": {"ko": "10월 19일(화) · Day 2", "en": "Oct 19 (Tue) · Day 2"},
                        "items": [
                            {"time": "10:00–11:00", "kind": "talk", "speaker_id": "seojin-han", "title": {"ko": "기조강연 II · 국소-대역 정합성", "en": "Plenary II · Local-Global Compatibility"}, "track": {"ko": "Track A · 대강당 101", "en": "Track A · Auditorium 101"}},
                            {"time": "14:00–16:00", "kind": "other", "title": {"ko": "열린 문제 토론 및 신진 연구자 포스터 세션", "en": "Open Problems Roundtable & Junior Poster Session"}, "track": {"ko": "중앙 로비", "en": "Main Atrium"}},
                        ],
                    },
                ],
                "contact": [{"name": {"ko": "국제학술 사무국", "en": "ICAGL Secretariat"}, "email": "icagl2027@example.org"}],
            },
        },
        {
            "key": "hands_on_workshop",
            "label_ko": "실습 워크숍",
            "reason_ko": "비대칭 좌우 분할 지면(split-panorama)에 실습 소재 도판을 배치하고, 본문 최상단에 준비물·참여 방식·24명 정원 카드를 우선 노출해 모바일 실무 탐색성을 극대화함.",
            "comp_a": {"composition": "split-panorama", "visual_mode": "photo", "body_mode": "workshop-compact", "event_archetype": "small-workshop", "title_font": "sans", "paper_tone": "warm-paper"},
            "comp_b": {"composition": "monograph-ledger", "folio": "fold", "visual_mode": "typographic", "artwork_mode": "typographic", "body_mode": "workshop-compact", "event_archetype": "small-workshop", "title_font": "sans", "accent": "#ad3014"},
            "make_workshop_png": True,
            "data": {
                "slug": "showcase-hands-on-workshop-2027",
                "web_style": "editorial",
                "lang_default": "ko",
                "title": {
                    "ko": "고문헌 한지 보존과 비파괴 분광 분석 실습 워크숍",
                    "en": "Hands-on Workshop on Hanji Paper Conservation & Non-Destructive Spectroscopy",
                },
                "short_title": {"ko": "한지 보존 워크숍", "en": "Hanji Conservation Lab"},
                "subtitle": {
                    "ko": "섬유 현미경 판독, 배접 풀 배합 실습과 휴대용 XRF 측정 데이터 정합",
                    "en": "Fiber Microscopy, Wheat-Starch Sizing & Portable XRF Calibration",
                },
                "host": {"ko": "예시문화유산보존연구소 실습교육실", "en": "Conservation Lab, Example Cultural Heritage Institute"},
                "dates": {
                    "start": "2027-06-11",
                    "end": "2027-06-11",
                    "display": {"ko": "2027년 6월 11일(금) 13:00–18:00", "en": "June 11, 2027 (Fri) 13:00–18:00"},
                },
                "venue": {
                    "name": {"ko": "예시문화유산보존연구소 보존과학동", "en": "Conservation Science Building, Example Heritage Institute"},
                    "room": {"ko": "2층 습식 보존실습실 204호", "en": "Wet Conservation Lab 204 (2F)"},
                    "address": {"ko": "서울특별시 종로구 예시박물관길 24", "en": "24 Example Museum-gil, Jongno-gu, Seoul"},
                },
                "registration": {
                    "status": "open",
                    "deadline": "2027-05-28",
                    "timezone": "Asia/Seoul",
                    "fee": {"ko": "실습 재료비 30,000원 (한지 시편·방진 가운 포함)", "en": "KRW 30,000 materials fee included"},
                    "form_url": "https://example.org/hanji-workshop-2027",
                },
                "workshop_prep": {
                    "bring": {"ko": "개인 노트북(분광 스펙트럼 CSV 실습용), 묶음 머리끈, 굽 낮은 닫힌 신발 필수", "en": "Laptop for CSV spectrum analysis, hair tie, closed-toe flat shoes required"},
                    "participation": {"ko": "2인 1조 현미경·분광기 직접 조작 실습 (사전 안전 수칙 동의 필수)", "en": "Paired hands-on microscopy & XRF measurement"},
                    "capacity": {"ko": "선착순 16명 정원 확정 (대기자 4명 별도 접수)", "en": "Confirmed 16 seats max (4 waitlist)"},
                },
                "speakers": [
                    {"id": "soyeon-park", "name": {"ko": "박소연", "en": "Soyeon Park"}, "affiliation": {"ko": "예시문화유산보존연구소 수석보존가 (가상)", "en": "Lead Conservator, Example Heritage Institute (Sample)"}, "title": {"ko": "닥섬유 손상 유형 판독과 저농도 소맥전분 배접 실습", "en": "Diagnosing Mulberry Fiber Degradation & Low-Viscosity Starch Lining"}, "abstract": {"ko": "18세기 한지 시편 모사본을 이용해 세척·보강·건조 전 과정을 직접 수행합니다.", "en": "Hands-on washing, mending, and drying using 18th-century replica Hanji sheets."}},
                    {"id": "minho-jung", "name": {"ko": "정민호", "en": "Minho Jung"}, "affiliation": {"ko": "예시박물관 보존과학팀 (가상)", "en": "Example Museum Conservation Science (Sample)"}, "title": {"ko": "비접촉 XRF 안료 스펙트럼 측정과 기준선 보정", "en": "Non-Contact XRF Pigment Measurement & Baseline Calibration"}, "abstract": {"ko": "측정 거리와 조사 시간 오차를 줄이는 현장 교정 절차를 실습합니다.", "en": "Field calibration workflow minimizing stand-off distance error."}},
                ],
                "program": [
                    {
                        "date": "2027-06-11",
                        "label": {"ko": "6월 11일(금) 실습 일정", "en": "June 11 (Fri) Lab Schedule"},
                        "items": [
                            {"time": "13:00–13:20", "kind": "registration", "title": {"ko": "실험실 안전 교육 및 시편 키트 수령", "en": "Lab Safety Briefing & Specimen Kit Pickup"}},
                            {"time": "13:20–15:20", "kind": "talk", "speaker_id": "soyeon-park", "title": {"ko": "실습 1부 · 섬유 현미경 판독과 배접 보강", "en": "Lab 1 · Fiber Microscopy & Starch Mending"}},
                            {"time": "15:20–15:40", "kind": "break", "title": {"ko": "건조 판 정리 및 장비 교대 휴식", "en": "Drying Board Setup & Equipment Rotation Break"}},
                            {"time": "15:40–17:40", "kind": "talk", "speaker_id": "minho-jung", "title": {"ko": "실습 2부 · 휴대용 XRF 안료 측정 및 CSV 해석", "en": "Lab 2 · Portable XRF Measurement & CSV Spectrum Analysis"}},
                        ],
                    }
                ],
                "contact": [{"name": {"ko": "실습 운영팀", "en": "Workshop Coordinator"}, "email": "workshop2027@example.org"}],
            },
        },
        {
            "key": "single_seminar",
            "label_ko": "단일 세미나",
            "reason_ko": "단일 강연 제목·초청 연사·일시·강의실을 한 호흡에 읽는 콜로폰 명조 조판(monograph-ledger + single-lecture)으로 날짜 탭과 검색 필터를 모두 덜어내고 초록으로 곧장 이어지게 함.",
            "comp_a": {"composition": "monograph-ledger", "visual_mode": "typographic", "artwork_mode": "typographic", "body_mode": "single-lecture", "event_archetype": "solo-single", "title_font": "serif", "paper_tone": "warm-paper"},
            "comp_b": {"composition": "monograph-ledger", "folio": "orbit", "visual_mode": "typographic", "artwork_mode": "typographic", "body_mode": "single-lecture", "event_archetype": "solo-single", "title_font": "sans", "accent": "#006351"},
            "data": {
                "slug": "showcase-single-seminar-2027",
                "web_style": "editorial",
                "lang_default": "ko",
                "title": {
                    "ko": "초청 콜로키움 · 조선 후기 천문 의기와 시간 규율의 재구성",
                    "en": "Invited Colloquium · Astronomical Instruments and Temporal Order in Late Joseon",
                },
                "short_title": {"ko": "과학사 초청 콜로키움", "en": "History of Science Colloquium"},
                "host": {"ko": "예시대학교 과학사·과학철학 협동과정", "en": "Program in History & Philosophy of Science, Example University"},
                "dates": {
                    "start": "2027-04-15",
                    "end": "2027-04-15",
                    "display": {"ko": "2027년 4월 15일(목) 오후 4:00–5:40", "en": "April 15, 2027 (Thu) 16:00–17:40"},
                },
                "venue": {
                    "name": {"ko": "예시대학교 인문관", "en": "Humanities Hall, Example University"},
                    "room": {"ko": "세미나실 308호", "en": "Seminar Room 308"},
                    "address": {"ko": "서울특별시 관악구 예시대학로 1 인문관", "en": "1 Example University-ro, Gwanak-gu, Seoul"},
                },
                "registration": {
                    "status": "not_required",
                    "note": {"ko": "별도 사전등록 없이 학내외 연구자·학생 누구나 현장 참석 가능합니다.", "en": "Open to all faculty, researchers, and students without prior registration."},
                },
                "speakers": [
                    {
                        "id": "yoonseo-choi",
                        "name": {"ko": "최윤서", "en": "Yoonseo Choi"},
                        "affiliation": {"ko": "케임브리지대학교 과학사학과 초빙연구원 (가상)", "en": "Visiting Fellow, Dept. of History and Philosophy of Science, Cambridge (Sample)"},
                        "bio": {"ko": "동아시아 천문 역법과 관측 기구의 물질문화를 연구하며 『관상감의 밤과 시간』(2025, 가상)을 집필했다.", "en": "Historian of East Asian astronomy and material culture of precision instruments."},
                        "title": {"ko": "혼천시계와 누각(漏刻) 기록으로 본 18세기 서울의 시각 체계", "en": "Armillary Clocks, Water Clepsydrae, and Urban Timekeeping in 18th-Century Seoul"},
                        "abstract": {
                            "ko": "본 강연은 관상감 일성정시(日星定時) 관측 기록과 현존 혼천시계 톱니 비례를 대조하여, 18세기 한양 도성 안에서 시각이 어떻게 측정·타종·행정 문서화되었는지 추적한다. 서양 자명종 기술의 수용을 단순 모방이 아니라 전통 백각법(百刻法)과의 정밀한 절충 과정으로 재해석한다.",
                            "en": "Comparing Royal Bureau of Astronomy observation logs with surviving armillary clock gear ratios, this lecture reconstructs how urban time was measured, sounded, and bureaucratically standardized in 18th-century Seoul.",
                        },
                    }
                ],
                "program": [
                    {
                        "date": "2027-04-15",
                        "label": {"ko": "2027년 4월 15일(목)", "en": "April 15, 2027 (Thu)"},
                        "items": [
                            {"time": "16:00–17:15", "kind": "talk", "speaker_id": "yoonseo-choi", "title": {"ko": "혼천시계와 누각(漏刻) 기록으로 본 18세기 서울의 시각 체계", "en": "Armillary Clocks, Water Clepsydrae, and Urban Timekeeping in 18th-Century Seoul"}},
                            {"time": "17:15–17:40", "kind": "other", "title": {"ko": "지정 질의 및 자유 토론", "en": "Open Q&A and Discussion"}},
                        ],
                    }
                ],
                "contact": [{"name": {"ko": "콜로키움 간사", "en": "Colloquium Organizer"}, "email": "hps-seminar@example.org"}],
            },
        },
    ]


def build_all_showcases(out_root: Path):
    if out_root.exists():
        shutil.rmtree(out_root)
    out_root.mkdir(parents=True, exist_ok=True)

    summary = []
    for spec in _showcase_definitions():
        case_root = out_root / spec["key"]
        case_root.mkdir(parents=True, exist_ok=True)

        # 1) 구도 A (선정안 — 원화/승인 이미지 포함)
        src_a = case_root / "src_comp_a"
        (src_a / "assets").mkdir(parents=True, exist_ok=True)
        data_a = copy.deepcopy(spec["data"])
        data_a["editorial_design"] = copy.deepcopy(spec["comp_a"])
        if spec.get("artwork_Manifest"):
            data_a["artwork_manifest"] = copy.deepcopy(spec["artwork_Manifest"])
        if spec.get("make_workshop_png"):
            png_bytes = _make_editorial_mock_png(1280, 840, seed_text="hanji-fiber-spectroscopy", direction_id="architectural-material")
            (src_a / "assets" / "workshop-plate.png").write_bytes(png_bytes)
            data_a["hero"] = {
                "image": "assets/workshop-plate.png",
                "alt": {"ko": "한지 섬유 질감과 분광 기하 도판", "en": "Hanji paper texture and spectroscopy geometric plate"},
                "credit": {"ko": "자체 제작 실습 소재 그래픽 도판 (공개 승인 완료)", "en": "In-house studio material plate (cleared for public web)"},
            }
            data_a["photo_rights"] = {
                "assets/workshop-plate.png": {
                    "source_bundle": "custom_upload",
                    "asset_id": "WS_PLATE_01",
                    "status": "approved",
                    "allowed_media": ["local_preview", "web_public"],
                }
            }
        (src_a / "conference.json").write_text(json.dumps(data_a, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        errs_a, warns_a = V.validate(data_a)
        if errs_a:
            raise RuntimeError(f"{spec['key']} comp_a validate failed: {errs_a}")
        deploy_a = case_root / "deploy_selected_with_art"
        B.build(src_a, deploy_a, quiet=True)
        audit_a = PF.audit_public_zip(PF.pack_dir_to_zip_bytes(deploy_a))
        if audit_a["errors"]:
            raise RuntimeError(f"{spec['key']} deploy_a audit failed: {audit_a['errors']}")

        # 2) 구도 B (동일 원고 비교안)
        src_b = case_root / "src_comp_b"
        (src_b / "assets").mkdir(parents=True, exist_ok=True)
        data_b = copy.deepcopy(spec["data"])
        data_b["editorial_design"] = copy.deepcopy(spec["comp_b"])
        (src_b / "conference.json").write_text(json.dumps(data_b, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        errs_b, _ = V.validate(data_b)
        if errs_b:
            raise RuntimeError(f"{spec['key']} comp_b validate failed: {errs_b}")
        deploy_b = case_root / "deploy_alt_composition"
        B.build(src_b, deploy_b, quiet=True)

        # 3) 원화 미포함 공개본 (순수 활자 폴백 검증)
        src_noart = case_root / "src_without_art"
        (src_noart / "assets").mkdir(parents=True, exist_ok=True)
        data_noart = copy.deepcopy(spec["data"])
        noart_ed = copy.deepcopy(spec["comp_a"])
        noart_ed.pop("folio", None)
        noart_ed["composition"] = "monograph-ledger"
        noart_ed["visual_mode"] = "typographic"
        noart_ed["artwork_mode"] = "typographic"
        data_noart["editorial_design"] = noart_ed
        (src_noart / "conference.json").write_text(json.dumps(data_noart, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        deploy_noart = case_root / "deploy_public_without_art"
        B.build(src_noart, deploy_noart, quiet=True)
        audit_noart = PF.audit_public_zip(PF.pack_dir_to_zip_bytes(deploy_noart))
        if audit_noart["errors"]:
            raise RuntimeError(f"{spec['key']} deploy_noart audit failed: {audit_noart['errors']}")

        summary.append({
            "key": spec["key"],
            "label_ko": spec["label_ko"],
            "reason_ko": spec["reason_ko"],
            "selected_html": str(deploy_a / "index.html"),
            "alt_html": str(deploy_b / "index.html"),
            "without_art_html": str(deploy_noart / "index.html"),
            "zip_file_count_with_art": audit_a["file_count"],
            "zip_file_count_without_art": audit_noart["file_count"],
        })

    (out_root / "showcase_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return summary


def main(argv=None):
    ap = argparse.ArgumentParser(description="2차 아트디렉션 대표 행사 3종 빌드 및 공개본 검증")
    ap.add_argument("--out", default="/tmp/conf_carbon_phase2_showcases", help="출력 폴더 경로 (저장소 외부 권장)")
    args = ap.parse_args(argv)
    out = Path(args.out).resolve()
    res = build_all_showcases(out)
    for r in res:
        print(f"OK    [{r['label_ko']}] 선정안·비교안·무원화 공개본 검증 통과 -> {r['selected_html']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
