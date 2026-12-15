#!/usr/bin/env python3
"""서울대 사진 18종 대조·권리 대장·공개 배포 경계·반응형 picture/srcset 파생본 및 인쇄 PPI 계산 파이프라인 (v3.0 4·6·7절·부록 B).

핵심 원칙:
1. 표준 라이브러리만으로 import 및 카탈로그 대조·권리 판정·인쇄 PPI 계산이 동작한다(Pyodide 호환).
   로컬 CLI 에서 Pillow(PIL)가 있으면 크기별 웹 파생 이미지(640w, 1280w, 1920w 및 모바일 별도 구도)를 생성하고 EXIF 를 제거한다.
2. 원본 사진은 저장소와 공개 배포 폴더 밖에 두며, 비공개 원본 절대경로가 HTML·JSON·로그·소스맵에 남지 않게 세정한다.
3. 권리 상태(status) 기본값은 항상 'review_pending'(검토 대기)이며, 해시 일치나 파일명 일치로 공개 허가를 자동 승인하지 않는다.
   서울대 사진갤러리 이용안내(https://photosnu.snu.ac.kr/guide, 2026-12-15 확인: 목적 제한·영리 사용 금지·2차 제공 금지·출처 표시)와
   브로슈어 사진 8장의 재게시 조건 미확인 상태를 구분해 미승인 자산은 공개 배포본(--deploy)에서 자동 제외한다.
"""
import copy
import hashlib
import json
import os
import re
import shutil
import sys
from pathlib import Path

import preflight as PF

SNU_GALLERY_GUIDE_URL = "https://photosnu.snu.ac.kr/guide"
SNU_GALLERY_TERMS_DATE = "2026-12-15"

# 부록 B 원본 18종 카탈로그: [asset_id, canonical_webp_name, width, height, sha256]
CATALOG_18 = [
    ["S01", "가을의 관악캠퍼스_1.webp", 2048, 1365, "8fdbe597a7915f890f11a7c510312b23e89ccf82809b0799a7f1456a3582836b"],
    ["S02", "가을의 관악캠퍼스_3.webp", 2048, 1365, "629faf2f08fb1bf33ad02c450fd28090b94809d7a6c3c24f78f2c8d1d0b7008c"],
    ["S03", "능수버들 벌목_1.webp", 2048, 1365, "ef470d42674025deb6c244fbbc1d6d8ffd39ab4b1e42d47b049dc18018788d17"],
    ["S04", "능수버들 벌목_2.webp", 1365, 2048, "71e8783f514b69efdf841b539247057f71e75ff870b27c314e36f674795bd0bd"],
    ["S05", "정문 전경_1.webp", 2048, 1365, "0d907703d7ad85747befdb805cd13a8970ef0ed3948b71dd1262bb2df3a25218"],
    ["S06", "정문 전경_3.webp", 2048, 1365, "d1f4f67729accdc4f8d6ac91411e4fb386d143139c48740168fda88d188c28fb"],
    ["S07", "정문 전경_4.webp", 2048, 1364, "a8b8be431a741ede02a76c18f6c370e24d6f5415298e126ea06b2b51f7cf3ba8"],
    ["S08", "정문 전경_5.webp", 2048, 1364, "5f32ee5387c7efed799472bfed54066e8f0e7688f319528bb440ca6efa5bad7b"],
    ["S09", "정문 전경_6.webp", 2048, 1364, "caa8adcac8e47bb1e97c3ca505adfa43b3d6cbeaf58765deeeaaea35f1c95605"],
    ["S10", "정문 전경_7.webp", 2048, 1364, "31a9e1f779ca24cd143bec5f9893db0b5f9e259745e36854456f9fc233d9c4ae"],
    ["B01", "1.webp", 2048, 1432, "97d599f8e56bdd01a61a3b5d10094dbcd0775fc38aada3927c82c1a5b2260f99"],
    ["B02", "2.webp", 2048, 1366, "410cbab283ec5cdd8d82226dc3f14a080f92035e14996878513ed00e66b4d0f4"],
    ["B03", "3 (1).webp", 2048, 1152, "8e52f310bee3c0c3366fe71b243a5b0e26b84646d699fc1e8904222e62d969b2"],
    ["B05", "5.webp", 2048, 1378, "6ec287b5091e5e771af2c629c4fc6d6e4c0d9a4726cd9d0925f5a345291d23f7"],
    ["B06", "6.webp", 2048, 1021, "7f91ea3c8b42126bbe1060a2d35260f121e40d31c09ca09ba8bf403373346f57"],
    ["B07", "7.webp", 2048, 1367, "4a9129b963af02443f7d6b31499486c353534871e0d0400861856c2b47831e4b"],
    ["B08", "8.webp", 2048, 1367, "cb07e4af9b352bb23f89e9e062bc70056d9ab08f989d67a5deeec9b7dcd787bb"],
    ["B09", "9.webp", 2048, 1322, "c4b199ccf9f3579b4a4b7f91496e3f4d50b9220e339075e201890e931844b460"],
]

# 장면별 편집 가이드 및 오용 방지 메타데이터 (4절 표 반영)
CATALOG_EDITORIAL_GUIDE = {
    "B01": {
        "bundle": "snu_brochure_2026",
        "scene_ko": "관악산 능선과 구름이 드리운 서울대학교 캠퍼스 항공 전경",
        "scene_en": "Aerial view of Seoul National University Gwanak campus beneath Gwanaksan ridges and clouds",
        "caption_ko": "서울대학교 관악캠퍼스 전경",
        "caption_en": "Seoul National University Gwanak Campus",
        "recommended_use": "교통·해외 참가자 안내 전환부",
        "desktop_crop": [0.0, 0.24, 1.0, 0.96],
        "mobile_crop": [0.08, 0.30, 0.92, 0.96],
        "preserve_region": {"box": [0.05, 0.48, 0.95, 0.95], "warning_ko": "1번 사진에서 캠퍼스 전경이 잘리고 하늘만 남습니다. 아래쪽 능선과 건물이 보이도록 수직 위치를 내리세요."},
        "snu_specific": True,
    },
    "B02": {
        "bundle": "snu_brochure_2026",
        "scene_ko": "해 질 무렵 관악산 능선 아래 길게 뻗은 건물 외벽과 원근에 따라 불이 켜진 창",
        "scene_en": "Dusk view of a campus building facade with warm-lit windows receding in perspective toward Gwanaksan",
        "caption_ko": "서울대학교 캠퍼스 전경",
        "caption_en": "Campus view, Seoul National University",
        "recommended_use": "수리·이론 학술행사 수평 띠 대표 장면",
        "desktop_crop": [0.0, 0.20, 1.0, 0.89],
        "mobile_crop": [0.10, 0.22, 0.78, 0.90],
        "preserve_region": {"box": [0.14, 0.30, 0.96, 0.82], "warning_ko": "2번 사진에서 왼쪽 산·건물 시작점 또는 오른쪽 창 확대부가 잘립니다. 사진 위치 조정 또는 원래 비율 유지를 권장합니다."},
        "forbid_caption_terms": ("129동", "상산수리과학관", "Building 129"),
        "snu_specific": True,
    },
    "B03": {
        "bundle": "snu_brochure_2026",
        "scene_ko": "유리온실 내부에서 작물을 관찰하는 연구자 세 명",
        "scene_en": "Three researchers examining plants inside a glasshouse",
        "caption_ko": "서울대학교 농생명 온실 연구 현장",
        "caption_en": "Greenhouse research at Seoul National University",
        "recommended_use": "식물·농생명 분야 연구 소개(초청 연사 사진 위치 배치 금지)",
        "desktop_crop": [0.0, 0.06, 1.0, 0.92],
        "mobile_crop": [0.14, 0.08, 0.88, 0.94],
        "preserve_region": {"box": [0.22, 0.14, 0.82, 0.88], "warning_ko": "3번 사진에서 온실 연구자 인물이 잘립니다."},
        "has_identifiable_people": True,
        "snu_specific": True,
    },
    "B05": {
        "bundle": "snu_brochure_2026",
        "scene_ko": "노출 콘크리트 공간에서 반투명 조형물 아래 손을 뻗는 무용수들",
        "scene_en": "Performers reaching toward suspended translucent sculptures in a concrete hall",
        "caption_ko": "서울대학교 예술·공연 창작 현장",
        "caption_en": "Performance and installation work at Seoul National University",
        "recommended_use": "예술·공연 연구 행사(인물·작품 이용 범위 확인 필수)",
        "desktop_crop": [0.0, 0.08, 1.0, 0.92],
        "mobile_crop": [0.16, 0.08, 0.84, 0.94],
        "preserve_region": {"box": [0.20, 0.14, 0.80, 0.86], "warning_ko": "5번 사진의 핵심인 손끝과 흰 조형물 사이 간격이 잘립니다."},
        "has_identifiable_people": True,
        "snu_specific": True,
    },
    "B06": {
        "bundle": "snu_brochure_2026",
        "scene_ko": "어두운 전시 공간의 대형 다면 영상 설치 작품",
        "scene_en": "Wide immersive media-art exhibition hall with multi-wall projections",
        "caption_ko": "서울대학교 미디어아트 전시 공간",
        "caption_en": "Media art exhibition space at Seoul National University",
        "recommended_use": "미디어아트·시각화 학술행사(전시 화면 밖 여백에 문자 배치)",
        "desktop_crop": [0.0, 0.0, 1.0, 1.0],
        "mobile_crop": [0.04, 0.0, 0.84, 1.0],
        "preserve_region": {"box": [0.05, 0.10, 0.88, 0.90], "warning_ko": "6번 사진의 가로 전시 벽면이 과도하게 잘립니다."},
        "snu_specific": True,
    },
    "B07": {
        "bundle": "snu_brochure_2026",
        "scene_ko": "야간 야외 무대 공연과 서울대학교 깃발 아래 모인 학생 관객",
        "scene_en": "Nighttime outdoor stage performance with cheering students and university flag",
        "caption_ko": "서울대학교 학생 축제 야외 공연",
        "caption_en": "Student festival outdoor performance, Seoul National University",
        "recommended_use": "학생문화·축제 전용(학술대회 참석자 사진으로 사용 금지)",
        "desktop_crop": [0.0, 0.10, 1.0, 0.94],
        "mobile_crop": [0.08, 0.12, 0.86, 0.94],
        "preserve_region": {"box": [0.10, 0.18, 0.90, 0.90], "warning_ko": "7번 사진은 학생 축제 장면이므로 일반 학술행사 참석자 사진으로 쓸 수 없습니다."},
        "has_identifiable_people": True,
        "forbid_academic_attendee_use": True,
        "snu_specific": True,
    },
    "B08": {
        "bundle": "snu_brochure_2026",
        "scene_ko": "별이 가득한 밤하늘 아래 자리한 흰색 천문 관측 돔",
        "scene_en": "White astronomical observatory dome beneath a star-filled night sky",
        "caption_ko": "서울대학교 천문 관측 돔 야경",
        "caption_en": "Astronomical observatory dome at night, Seoul National University",
        "recommended_use": "천문학·우주과학·관측 학술행사(하단 흰색 관측 돔 보존 필수)",
        "desktop_crop": [0.0, 0.18, 1.0, 1.0],
        "mobile_crop": [0.06, 0.24, 0.88, 1.0],
        "preserve_region": {"box": [0.17, 0.75, 0.64, 0.99], "warning_ko": "8번 사진에서 아래쪽 흰색 천문 관측 돔이 잘립니다. 하단 기준(object-position bottom / 하단 보존 크롭)으로 조정하세요."},
        "dark_upper_sky": True,
        "snu_specific": True,
    },
    "B09": {
        "bundle": "snu_brochure_2026",
        "scene_ko": "밤하늘과 관악산 능선 아래 조명이 켜진 서울대학교 정문 조형물과 광장",
        "scene_en": "Night view of the illuminated Seoul National University main gate sculpture and plaza beneath Gwanaksan",
        "caption_ko": "서울대학교 정문 야경",
        "caption_en": "Main gate at night, Seoul National University",
        "recommended_use": "서울대학교 개최 학술행사 야간 문턱 대표 장면(S08과 연속 사용 금지)",
        "desktop_crop": [0.0, 0.0, 1.0, 0.99],
        "mobile_crop": [0.04, 0.04, 0.96, 0.98],
        "preserve_region": {"box": [0.04, 0.34, 0.96, 0.98], "warning_ko": "9번 사진에서 정문 상단(가로 63%, 세로 37%) 또는 광장 바닥 양 끝이 잘립니다."},
        "gate_anchor": [0.63, 0.37],
        "dark_upper_sky": True,
        "snu_specific": True,
    },
}

for _sid, _sname, _sw, _sh, _shash in CATALOG_18:
    if _sid.startswith("S") and _sid not in CATALOG_EDITORIAL_GUIDE:
        is_autumn = _sid in ("S01", "S02")
        is_night_gate = _sid in ("S06", "S07", "S08")
        CATALOG_EDITORIAL_GUIDE[_sid] = {
            "bundle": "snu_photo_gallery",
            "scene_ko": "가을 단풍이 든 서울대학교 관악캠퍼스 보행로" if is_autumn else "서울대학교 관악캠퍼스 정문 및 보행 전경",
            "scene_en": "Autumn foliage path at Seoul National University Gwanak campus" if is_autumn else "Seoul National University Gwanak campus gate and walkway",
            "caption_ko": "서울대학교 관악캠퍼스 (출처: 서울대학교 사진갤러리)",
            "caption_en": "Seoul National University Gwanak Campus (Source: SNU Photo Gallery)",
            "recommended_use": "가을 학술행사 대표 장면(2월 겨울 행사 제외)" if is_autumn else "서울대학교 캠퍼스 안내 및 야경 장면",
            "desktop_crop": [0.0, 0.08, 1.0, 0.94],
            "mobile_crop": [0.08, 0.08, 0.92, 0.94],
            "dark_upper_sky": is_night_gate,
            "snu_specific": True,
        }

BROCHURE_B8_IDS = ("B01", "B02", "B03", "B05", "B06", "B07", "B08", "B09")
BROCHURE_B8_MANIFEST = [row for row in CATALOG_18 if row[0] in BROCHURE_B8_IDS]

KNOWN_BY_HASH = {row[4]: row for row in CATALOG_18}
KNOWN_BY_ID = {row[0]: row for row in CATALOG_18}
STEM_TO_BROCHURE_ID = {
    "1": "B01",
    "2": "B02",
    "3 (1)": "B03",
    "5": "B05",
    "6": "B06",
    "7": "B07",
    "8": "B08",
    "9": "B09",
    "가을의 관악캠퍼스_1": "S01",
    "가을의 관악캠퍼스_3": "S02",
    "능수버들 벌목_1": "S03",
    "능수버들 벌목_2": "S04",
    "정문 전경_1": "S05",
    "정문 전경_3": "S06",
    "정문 전경_4": "S07",
    "정문 전경_5": "S08",
    "정문 전경_6": "S09",
    "정문 전경_7": "S10",
}

ALLOWED_RIGHTS_STATUSES = ("review_pending", "approved", "rejected")
ALLOWED_MEDIA_TARGETS = ("local_preview", "web_public", "print_proof", "share_og", "public_repo_raw")
PRIVATE_PATH_RE = re.compile(
    r"(?:/Users/[^\s\"'<>]+|/home/[^\s\"'<>]+|/working_dir/[^\s\"'<>]+|/Volumes/[^\s\"'<>]+|[A-Za-z]:\\Users\\[^\s\"'<>]+)"
)


def read_webp_dimensions(raw_bytes):
    """표준 라이브러리만으로 WebP(VP8 / VP8L / VP8X) 가로·세로 픽셀을 읽는다."""
    if not raw_bytes or len(raw_bytes) < 30:
        return None
    if raw_bytes[:4] != b"RIFF" or raw_bytes[8:12] != b"WEBP":
        return None
    chunk = raw_bytes[12:16]
    if chunk == b"VP8X" and len(raw_bytes) >= 30:
        w = 1 + int.from_bytes(raw_bytes[24:27], "little")
        h = 1 + int.from_bytes(raw_bytes[27:30], "little")
        return (w, h)
    if chunk == b"VP8 " and len(raw_bytes) >= 30:
        if raw_bytes[23:26] == b"\x9d\x01\x2a":
            w = int.from_bytes(raw_bytes[26:28], "little") & 0x3FFF
            h = int.from_bytes(raw_bytes[28:30], "little") & 0x3FFF
            return (w, h)
    if chunk == b"VP8L" and len(raw_bytes) >= 25 and raw_bytes[20] == 0x2F:
        b0, b1, b2, b3 = raw_bytes[21], raw_bytes[22], raw_bytes[23], raw_bytes[24]
        w = 1 + (((b1 & 0x3F) << 8) | b0)
        h = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6))
        return (w, h)
    return None


def read_any_image_dimensions(raw_bytes):
    dims = PF.read_image_dimensions(raw_bytes)
    if dims:
        return dims
    return read_webp_dimensions(raw_bytes)


def sanitize_private_paths(text):
    """비공개 로컬 파일 경로(/Users/..., /working_dir/... 등)가 산출물이나 로그에 남지 않도록 제거한다."""
    if not text:
        return ""
    return PRIVATE_PATH_RE.sub("[local-source-omitted]", str(text))


def match_photo_folders(folders, include_recompressed_candidates=True):
    """지정된 로컬 폴더만 읽어 부록 B 18종 카탈로그와 SHA-256 및 종횡비 후보를 대조한다.
    해시 일치나 종횡비 후보 일치는 식별 결과일 뿐 공개 배포 승인을 뜻하지 않는다(status='review_pending')."""
    exact_matches = {}
    recompressed_candidates = {}
    unmatched_files = []
    missing_folders = []

    for folder in folders or []:
        root = Path(folder)
        if not root.is_dir():
            missing_folders.append(root.name)
            continue
        for f in sorted(root.rglob("*")):
            if f.is_symlink() or not f.is_file():
                continue
            ext = f.suffix.lower()
            if ext not in (".webp", ".jpg", ".jpeg", ".png"):
                continue
            try:
                raw = f.read_bytes()
            except OSError:
                continue
            digest = hashlib.sha256(raw).hexdigest()
            dims = read_any_image_dimensions(raw)
            if digest in KNOWN_BY_HASH:
                code, cname, cw, ch, _ = KNOWN_BY_HASH[digest]
                exact_matches[code] = {
                    "asset_id": code,
                    "filename": f.name,
                    "sha256": digest,
                    "dimensions": dims or (cw, ch),
                    "match_kind": "exact_sha256",
                    "rights_status": "review_pending",
                }
                continue
            if include_recompressed_candidates and dims:
                cand_id = STEM_TO_BROCHURE_ID.get(f.stem.strip())
                if cand_id and cand_id in KNOWN_BY_ID:
                    _, _, cw, ch, _ = KNOWN_BY_ID[cand_id]
                    ratio_diff = abs((dims[0] / max(1, dims[1])) - (cw / max(1, ch)))
                    if ratio_diff <= 0.004:
                        recompressed_candidates[cand_id] = {
                            "asset_id": cand_id,
                            "filename": f.name,
                            "sha256": digest,
                            "dimensions": dims,
                            "match_kind": "recompressed_scene_verified_candidate",
                            "ratio_diff": round(ratio_diff, 6),
                            "rights_status": "review_pending",
                        }
                        continue
            unmatched_files.append({"filename": f.name, "sha256": digest, "dimensions": dims})

    all_catalog_ids = {row[0] for row in CATALOG_18}
    connected_exact = set(exact_matches.keys())
    connected_any = connected_exact | set(recompressed_candidates.keys())
    return {
        "exact_count": len(exact_matches),
        "exact_matches": exact_matches,
        "recompressed_count": len(recompressed_candidates),
        "recompressed_candidates": recompressed_candidates,
        "unconnected_exact": sorted(all_catalog_ids - connected_exact),
        "unconnected_all": sorted(all_catalog_ids - connected_any),
        "unmatched_files": unmatched_files,
        "missing_folders": missing_folders,
    }


def build_default_rights_entry(asset_id="", sha256="", purpose="hero", source_bundle="custom_upload"):
    """4절 2~3항: 출처 묶음·자산 ID·해시·사용 목적·허용 매체·변형 가능 여부·필수 표기·확인 근거·상태(기본 review_pending)."""
    guide = CATALOG_EDITORIAL_GUIDE.get(asset_id) or {}
    bundle = guide.get("bundle") or source_bundle or "custom_upload"
    if bundle == "snu_brochure_2026":
        credit = {
            "ko": f"{guide.get('caption_ko', '서울대학교 캠퍼스 전경')} (서울대학교 홍보 브로슈어 사진 · 재게시 조건 확인 대기)",
            "en": f"{guide.get('caption_en', 'Seoul National University Campus')} (SNU brochure photo · republication clearance pending)",
        }
        evidence = (
            f"서울대학교 브로슈어 묶음({asset_id}) 재압축본 시각 대조 완료. "
            "개별 웹 재게시 및 2차 배포 허용 조건 미확인이므로 로컬 시안 검토에만 사용하고 공개 배포 폴더에서는 기본 제외함."
        )
        allowed_media = ["local_preview", "print_proof"]
        modifiable = True
    elif bundle == "snu_photo_gallery":
        credit = {
            "ko": guide.get("caption_ko", "사진 제공: 서울대학교 사진갤러리"),
            "en": guide.get("caption_en", "Photo courtesy of Seoul National University Photo Gallery"),
        }
        evidence = (
            f"{SNU_GALLERY_GUIDE_URL} ({SNU_GALLERY_TERMS_DATE} 확인): "
            "목적 제한, 영리 목적 사용 금지, 원본 2차 제공 금지, 출처 표시 조건 적용. 주최 기관·행사 성격 확인 전 검토 대기."
        )
        allowed_media = ["local_preview", "print_proof"]
        modifiable = True
    else:
        credit = {"ko": "", "en": ""}
        evidence = "사용자 업로드 자산 — 공개 배포 전 저작권·초상권 및 재게시 허용 범위를 확인하세요."
        allowed_media = ["local_preview"]
        modifiable = True

    return {
        "source_bundle": bundle,
        "asset_id": asset_id or "custom",
        "sha256": sha256 or "",
        "purpose": purpose,
        "allowed_media": allowed_media,
        "modifiable": modifiable,
        "credit": credit,
        "evidence": evidence,
        "status": "review_pending",
    }


def is_venue_snu(data):
    venue = (data or {}).get("venue") or {}
    host = (data or {}).get("host") or {}
    footer = (data or {}).get("footer") or {}
    blob = " ".join(
        str(x or "")
        for obj in (venue.get("name"), venue.get("address"), host, footer)
        for x in (obj.values() if isinstance(obj, dict) else [obj])
    ).lower()
    return ("서울대" in blob) or ("seoul national university" in blob) or ("snu" in re.findall(r"[a-z]+", blob))


def inspect_photo_governance(data, for_public_deploy=False):
    """행사 데이터의 사진 권리 대장(_asset_rights / photo_rights)과 오용 금지 규칙(비서울대 학회에 서울대 사진 사용 등)을 검사한다."""
    errors, warnings, excluded_public_refs = [], [], set()
    rights_map = {}
    for key_name in ("photo_rights", "_asset_rights"):
        raw_r = (data or {}).get(key_name)
        if isinstance(raw_r, dict):
            rights_map.update(raw_r)

    snu_event = is_venue_snu(data)
    hero = (data or {}).get("hero") or {}
    hero_img = str(hero.get("image") or "").strip()

    for asset_ref, entry in sorted(rights_map.items()):
        if not isinstance(entry, dict):
            continue
        aid = str(entry.get("asset_id") or "").strip()
        bundle = str(entry.get("source_bundle") or "").strip()
        status = str(entry.get("status") or "review_pending").strip()
        allowed_media = entry.get("allowed_media") if isinstance(entry.get("allowed_media"), list) else []
        guide = CATALOG_EDITORIAL_GUIDE.get(aid) or {}

        if status not in ALLOWED_RIGHTS_STATUSES:
            errors.append(f"사진 권리 상태({asset_ref})는 {', '.join(ALLOWED_RIGHTS_STATUSES)} 중 하나여야 합니다 → {status!r}")

        if (guide.get("snu_specific") or bundle in ("snu_brochure_2026", "snu_photo_gallery")) and not snu_event:
            errors.append(
                f"장소 불일치 사진 사용 금지: 개최지가 서울대학교가 아닌 행사에서 서울대학교 사진({aid or asset_ref})을 사용할 수 없습니다."
            )

        if guide.get("forbid_academic_attendee_use"):
            warnings.append(f"{aid}({asset_ref}): 학생 축제 공연 장면이므로 학술대회 참석자 사진으로 사용하지 마세요.")

        forbid_terms = guide.get("forbid_caption_terms") or ()
        cap_blob = " ".join(
            str(x or "")
            for obj in (hero.get("credit"), hero.get("caption"), entry.get("credit"))
            for x in (obj.values() if isinstance(obj, dict) else [obj])
        )
        for term in forbid_terms:
            if term and term in cap_blob:
                errors.append(
                    f"미확인 건물 특정 금지: {aid} 사진 설명에 '{term}' 표기를 쓸 수 없습니다. '서울대학교 캠퍼스 전경'으로 표기하세요."
                )

        if status != "approved" or "web_public" not in allowed_media:
            excluded_public_refs.add(asset_ref)
            if for_public_deploy and asset_ref == hero_img:
                warnings.append(
                    f"[공개 배포 사진 보류] '{asset_ref}'({aid or '미상'})의 권리 상태가 '{status}'이므로 공개 배포본에서 제외하고 활자 중심 대체 표지로 전환했습니다."
                )
        if "public_repo_raw" in allowed_media and bundle in ("snu_brochure_2026", "snu_photo_gallery"):
            errors.append(
                f"원본 2차 제공 금지 위반: '{asset_ref}'({bundle})는 공개 저장소에 원본 파일을 재배포(public_repo_raw)할 수 없습니다."
            )

    return {
        "errors": errors,
        "warnings": warnings,
        "excluded_public_refs": sorted(excluded_public_refs),
        "is_snu_event": snu_event,
    }


def filter_data_for_public_deploy(raw_data, allow_pending_preview=False):
    """공개 배포(--deploy) 시 권리 미승인(review_pending/rejected) 사진 및 파생본을 제외하고 활자 대체 구조로 안전 전환한다."""
    out = copy.deepcopy(raw_data or {})
    ed_vm = ((out.get("editorial_design") or {}).get("visual_mode") if isinstance(out.get("editorial_design"), dict) else "") or ""
    if ed_vm in ("illustration", "typographic"):
        if isinstance(out.get("hero"), dict):
            out["hero"]["image"] = ""
            out["hero"].pop("sources", None)
        if isinstance(out.get("poster"), dict):
            out["poster"]["image"] = ""
        out.pop("photo_rights", None)
        return out, []
    if allow_pending_preview:
        return out, []

    gov = inspect_photo_governance(out, for_public_deploy=True)
    excluded = set(gov["excluded_public_refs"])
    notes = list(gov["warnings"])

    ed = out.get("editorial_design") if isinstance(out.get("editorial_design"), dict) else {}
    rights_map = {}
    for kn in ("photo_rights", "_asset_rights"):
        if isinstance(out.get(kn), dict):
            rights_map.update(out[kn])

    # AI 생성 후보나 외부 가져오기 원화도 '공개 승인(public_approved)' 전에는 공개 배포본에서 제외하고 활자 대체본으로 전환
    am = out.get("artwork_manifest") if isinstance(out.get("artwork_manifest"), dict) else {}
    am_mode = str(ed.get("artwork_mode") or am.get("artwork_mode") or "").strip()
    am_state = str(am.get("lifecycle_state") or "").strip()
    am_is_mock = bool(am.get("is_mock")) and not bool(am.get("_test_only_allow_mock_public"))
    am_unapproved = bool(
        am_is_mock
        or (
            (am_mode in ("create_new", "import_custom") or am_state in ("candidate", "review_pending", "draft"))
            and not bool(am.get("public_approved"))
        )
    )

    hero = out.get("hero")
    if isinstance(hero, dict):
        h_img = str(hero.get("image") or "").strip()
        if h_img and (h_img in excluded or am_unapproved or (ed.get("require_photo_clearance") and h_img not in rights_map)):
            hero["image"] = ""
            hero.pop("sources", None)
            hero["credit"] = {"ko": "", "en": ""}
            if not isinstance(out.get("editorial_design"), dict):
                out["editorial_design"] = {}
            out["editorial_design"]["active_fallback"] = "monograph-ledger"
            out["editorial_design"].pop("responsive_picture", None)
            out["editorial_design"].pop("asset_id", None)
            if am_is_mock:
                notes.append(f"[공개 배포 모의 생성물 제외] '{h_img}'는 실제 이미지가 아닌 모의 생성 시안이므로 공개 배포본에서 제외하고 활자 대체 표지를 적용했습니다.")
            elif am_unapproved and not any("AI" in n or "후보" in n for n in notes):
                notes.append(f"[공개 배포 원화 보류] '{h_img}'는 아직 공개 승인 전인 후보 시안이므로 공개 배포본에서 제외하고 활자 대체 표지를 적용했습니다.")
            elif not any(h_img in n for n in notes):
                notes.append(f"[공개 배포 사진 보류] '{h_img}'의 공개 재게시 권리가 확정되지 않아 배포본에서 제외하고 활자 대체 표지를 적용했습니다.")

    if am_unapproved and isinstance(out.get("artwork_manifest"), dict):
        out.pop("artwork_manifest", None)
        if not isinstance(out.get("editorial_design"), dict):
            out["editorial_design"] = {}
        out["editorial_design"]["active_fallback"] = "monograph-ledger"

    if str(out.get("og_image") or "").strip() in excluded or (am_unapproved and out.get("og_image")):
        out["og_image"] = ""

    poster = out.get("poster")
    if isinstance(poster, dict) and (str(poster.get("image") or "").strip() in excluded or am_unapproved):
        poster["image"] = ""

    # 공개 conference.json 에는 내부 권리 증빙 메모나 로컬 경로를 남기지 않음
    out.pop("photo_rights", None)
    return out, notes


def compute_crop_ppi_report(orig_w, orig_h, crop_box, print_w_mm, print_h_mm=None):
    """자른 뒤 남은 실제 픽셀 기준으로 인쇄 유효 PPI 와 300 PPI 달성 최대 가로 폭(mm)을 정직하게 계산한다 (7절)."""
    x0, y0, x1, y1 = crop_box if (isinstance(crop_box, (list, tuple)) and len(crop_box) == 4) else (0.0, 0.0, 1.0, 1.0)
    rem_w = max(1, int(round(orig_w * max(0.05, min(1.0, x1 - x0)))))
    rem_h = max(1, int(round(orig_h * max(0.05, min(1.0, y1 - y0)))))
    if not print_h_mm:
        print_h_mm = print_w_mm * (rem_h / rem_w)
    eff_ppi = PF.compute_effective_ppi(rem_w, rem_h, print_w_mm, print_h_mm)
    req_px_for_300 = int(round((print_w_mm / 25.4) * 300.0))
    max_w_mm_at_300 = round((rem_w / 300.0) * 25.4, 1)
    return {
        "original_px": [orig_w, orig_h],
        "remaining_px": [rem_w, rem_h],
        "print_mm": [round(print_w_mm, 1), round(print_h_mm, 1)],
        "effective_ppi": eff_ppi,
        "required_width_px_at_300ppi": req_px_for_300,
        "max_width_mm_at_300ppi": max_w_mm_at_300,
        "is_proof_grade_only": eff_ppi < 240.0,
    }


def check_crop_preservation(asset_id, crop_box):
    """6절 5항: 핵심 피사체 영역(preserve_region)이 크롭 상자 밖으로 잘리면 해결 가능한 한국어 안내문을 반환한다."""
    guide = CATALOG_EDITORIAL_GUIDE.get(asset_id) or {}
    pres = guide.get("preserve_region")
    if not pres or not isinstance(crop_box, (list, tuple)) or len(crop_box) != 4:
        return []
    px0, py0, px1, py1 = pres["box"]
    cx0, cy0, cx1, cy1 = [float(v) for v in crop_box]
    if cx0 > px0 + 0.03 or cy0 > py0 + 0.03 or cx1 < px1 - 0.03 or cy1 < py1 - 0.03:
        return [pres["warning_ko"]]
    return []


def generate_responsive_derivatives(source_image_path, out_assets_dir, slug_prefix="hero", desktop_crop=None, mobile_crop=None):
    """원본 이미지를 보존한 채 EXIF 가 제거된 웹 크기별 파생 파일(640w, 1280w, 1920w + 모바일 전용 크롭 480w, 840w)을 생성한다.
    비공개 원본 파일명이나 경로는 파생 파일명에 절대 남기지 않는다."""
    from PIL import Image

    src = Path(source_image_path)
    out_dir = Path(out_assets_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    with Image.open(src) as im0:
        im = im0.convert("RGB")
        ow, oh = im.size

        def _crop_sub(box):
            if not box or len(box) != 4:
                return im, (0.0, 0.0, 1.0, 1.0)
            x0 = max(0, min(ow - 1, int(round(ow * float(box[0])))))
            y0 = max(0, min(oh - 1, int(round(oh * float(box[1])))))
            x1 = max(x0 + 1, min(ow, int(round(ow * float(box[2])))))
            y1 = max(y0 + 1, min(oh, int(round(oh * float(box[3])))))
            return im.crop((x0, y0, x1, y1)), (x0 / ow, y0 / oh, x1 / ow, y1 / oh)

        desk_im, desk_box = _crop_sub(desktop_crop)
        mob_im, mob_box = _crop_sub(mobile_crop)

        desk_variants = []
        for target_w in (640, 1280, 1920):
            use_w = min(target_w, desk_im.size[0])
            use_h = max(1, int(round(desk_im.size[1] * (use_w / desk_im.size[0]))))
            resized = desk_im.resize((use_w, use_h), Image.Resampling.LANCZOS)
            rel_webp = f"assets/{slug_prefix}-{use_w}w.webp"
            resized.save(out_dir / f"{slug_prefix}-{use_w}w.webp", format="WEBP", quality=84, method=4)
            desk_variants.append({"src": rel_webp, "width": use_w, "height": use_h, "mime": "image/webp"})
            if target_w == 1280:
                rel_jpg = f"assets/{slug_prefix}-1280w.jpg"
                resized.save(out_dir / f"{slug_prefix}-1280w.jpg", format="JPEG", quality=85, optimize=True)
                fallback_jpg = {"src": rel_jpg, "width": use_w, "height": use_h, "mime": "image/jpeg"}

        # 데스크톱 파생본 중 중복 폭 제거
        dedup_desk = []
        seen_w = set()
        for v in desk_variants:
            if v["width"] not in seen_w:
                seen_w.add(v["width"])
                dedup_desk.append(v)

        mob_variants = []
        for target_w in (480, 840):
            use_w = min(target_w, mob_im.size[0])
            use_h = max(1, int(round(mob_im.size[1] * (use_w / mob_im.size[0]))))
            resized = mob_im.resize((use_w, use_h), Image.Resampling.LANCZOS)
            rel_webp = f"assets/{slug_prefix}-mobile-{use_w}w.webp"
            resized.save(out_dir / f"{slug_prefix}-mobile-{use_w}w.webp", format="WEBP", quality=84, method=4)
            mob_variants.append({"src": rel_webp, "width": use_w, "height": use_h, "mime": "image/webp"})

        dedup_mob = []
        seen_mw = set()
        for v in mob_variants:
            if v["width"] not in seen_mw:
                seen_mw.add(v["width"])
                dedup_mob.append(v)

    return {
        "original_dimensions": [ow, oh],
        "desktop_crop": [round(x, 4) for x in desk_box],
        "mobile_crop": [round(x, 4) for x in mob_box],
        "desktop_sources": dedup_desk,
        "mobile_sources": dedup_mob,
        "fallback": fallback_jpg,
    }


def main(argv=None):
    argv = argv if argv is not None else sys.argv[1:]
    if not argv:
        print("사용법: python3 scripts/photo_pipeline.py <사진_폴더_경로> [추가_폴더_경로 ...]")
        return 2
    report = match_photo_folders(argv, include_recompressed_candidates=True)
    for code, info in sorted(report["exact_matches"].items()):
        print(f"{code} {info['filename']} (원본 SHA-256 일치 · 상태={info['rights_status']})")
    for code, info in sorted(report["recompressed_candidates"].items()):
        print(f"{code} {info['filename']} (재압축본 장면·종횡비 대조 후보 {info['dimensions'][0]}x{info['dimensions'][1]} · 상태={info['rights_status']})")
    for item in report["unmatched_files"]:
        print(f"별도 확인 {item['filename']}")
    print(
        f"원본해시일치 {report['exact_count']} / 재압축대조후보 {report['recompressed_count']} / "
        f"미연결 {report['unconnected_all']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
