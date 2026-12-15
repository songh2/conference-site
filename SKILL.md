---
name: conference-site
description: 학회·워크숍·세미나·심포지엄 홈페이지(한/영 전환 단일 정적 HTML), A1~A4 인쇄 교정본 포스터, 1200×630 공유 이미지 제작·검수 스킬. 행사 원고와 보유 사진의 시선 흐름·권리 상태를 분석해 표지 구성과 정보 성격별 본문을 독립 조판하고, 미확인 자산 공개 제외·반응형 picture/srcset·안전 배포까지 수행한다.
---

# 학회 홈페이지 · 포스터 편집 제작 스킬 (conference-site 3.0)

> 처음 방문한 사람은 행사명을 기억하고, 다시 방문한 사람은 발표 시간과 강의실을 단번에 찾아야 한다. 사진 유무·개최 대학·날짜 개수나 학문 키워드로 특정 도판·단과대학 색상을 기계적으로 강제하지 않는다. 실제 행사 자료와 허용된 사진을 직접 열어 시선 흐름을 확인하고, 서로 다른 편집 방향을 같은 뷰포트에서 비교해 채택한다. 미승인(`review_pending`) 사진은 공개 배포 폴더에서 자동 제외하고 활자 대체 표지를 함께 검증한다.

원문 사실을 단일 원본(`conference.json`)으로 보존하고 미정 사항은 내부 확인 목록(`_todo`)에 둔다. 생성한 `index.html`을 수동 편집하지 않는다. 구형 행사는 명시적으로 재디자인을 선택할 때까지 기존 `web_style`과 주소를 그대로 보존한다.

## 1. 제작 및 검수 순서

1. **원고 대조와 편집 결정 (`editorial_design`)**:
   - 공식 한·영 행사명, 사전행사/본행사 일시와 시간대(`KST, UTC+9`), 건물·동·호실, 연사·초록, 접수 상태를 대조한다. 없는 연사·초록·아바타·도보 추정 시간·신청 링크를 지어내지 않는다.
   - 표지 구성(`band-architecture` 광폭 제목 면+수평 사진 띠 / `threshold-nocturne` 야간 전면 사진+암부 제목 / `split-panorama` 비대칭 분할·하단 피사체 보존 / `monograph-ledger` 순수 활자 원장), 제목 서체(`serif` 명조 / `sans` 고딕), 본문 구조(`timetable` / `symposium-2col` / `series-axis` / `congress-roles`)를 독립 결정한다. 승인한 구도는 `_design_record`에 잠가 공지 한 줄 수정 시 디자인이 바뀌지 않게 한다.
2. **사진 대조 · 권리 경계 · 반응형 파생본 (`scripts/photo_pipeline.py`)**:
   - 사용자가 지정한 로컬 사진 폴더만 읽고 원본은 저장소와 배포 폴더 밖에 둔다(`python3 scripts/photo_pipeline.py <사진_폴더>`).
   - 모든 사진 권리(`photo_rights`)의 기본 상태는 `review_pending`(검토 대기)이다. 서울대 사진갤러리 이용안내(`https://photosnu.snu.ac.kr/guide`: 목적 제한·영리 금지·2차 제공 금지·출처 표시) 및 브로슈어 재게시 허가 여부를 구분하며, 비서울대 학회에 서울대 사진을 쓰지 않는다.
   - 허용된 사진은 EXIF를 제거해 크기별 파일(`640w`, `1280w`, `1920w` 및 모바일 별도 구도)과 `<picture>`/`srcset`을 생성하고, 권리 미확인 사진은 `--deploy` 공개 산출물에서 자동 제외해 활자 대체본으로 전환한다.
   - 제공 사진이 없을 때만 선택 기능으로 무료 공개 사진 검색(`scripts/commons_search.py`) 또는 로컬 환경변수 기반 배경 원화 계획(`scripts/nano_banana.py --mode plan`, 기본 호출 0회·비용 \$0.00)을 보조로 사용한다.
3. **웹 · A2 포스터 · 공유 이미지 빌드 및 실제 브라우저 시각 검수**:
   ```bash
   python3 scripts/new_site.py my-conf-2027 --from sites/example-2027
   python3 scripts/validate.py sites/my-conf-2027/conference.json
   python3 scripts/build.py sites/my-conf-2027 --deploy dist/my-conf-2027
   python3 scripts/make_poster.py sites/my-conf-2027 --layout editorial --size A2 --lang both
   ```
   - 웹(`1440×900`, `390×844`, `320~1920px`, `200%` 확대, 사진 끄기, 흑백, 글꼴 실패)과 A2 세로 포스터(`420×594mm`, 남은 픽셀 기준 유효 PPI 정직 표기·교정본 명시·QR 실제 해독 및 사람이 읽을 주소 병기), `1200×630` 공유 이미지를 실제 브라우저에서 열어 결함을 원인부터 교정한다.
   - 참가자 핵심 과제(사전행사 시각, 발표↔연사 양방향 이동 후 복귀, 주소 복사, 언어 전환 시 현재 날짜·열린 발표·스크롤 유지 및 미번역 원문 구분, 근거 있는 등록 상태)를 확인한다.

## 2. 참고 문서
- **지침 변경 및 모듈 대응표**: `docs/v3-design-governance.md`
- **데이터 스키마**: `references/schema.md`
- **웹 편집 스튜디오**: `docs/manual-web.md`
- **GitHub Pages 운영 매뉴얼 (1~11장 필수 절차)**: `docs/manual-github-pages.md`, `docs/manual-github-pages.html`
- **구글 시트 등록 · 포스터 · 보안**: `docs/manual-google-sheet.md`, `docs/poster.md`, `docs/security.md`

## conference-site 4.1 현장 인쇄물 및 홍보 모션 포스터 확장

- **공통 디자인 정체성(`editorial_engine.resolve_shared_identity`)**: 홈페이지·A2 포스터·6초 GIF/MP4·강연장 무대 현수막·건물 입구 환영 현수막·복도 세로 안내 배너가 서체·연도 비례·강조색·원근 창/정문 사선 벡터 모티프·로고 여백·변경 감지 해시를 단일 원본에서 참조합니다. 포스터를 가로로 늘려 현수막을 만들지 않습니다.
- **현장 인쇄물 생성 및 사전검증(`scripts/make_signage.py`, `scripts/signage_preflight.py`)**:
  ```sh
  python3 scripts/make_signage.py sites/example-2027 --out dist/example-2027-onsite-signage
  ```
  실측·업체 규격·복도 화살표 방향·4종 승인이 미완료인 동안에는 `PROOF`(교정본 · 발주 금지)와 가상 설치/가림 모형만 생성하고 `PRODUCTION` 발주 원고를 잠급니다. 공개 GitHub Pages 배포 폴더(`--deploy`)에는 내부 교정본과 인쇄 원본을 넣지 않습니다.
- **6초 홍보용 모션 포스터(`scripts/make_motion_poster.py`)**:
  ```sh
  python3 scripts/make_motion_poster.py sites/example-2027 --out dist/example-2027-motion --lang ko --photo-mode typographic
  ```
  `1080×1350` 24fps 무음 MP4(144프레임)와 `600×750` 이메일용 3MB 이내 1회 재생(마지막 프레임 정지) GIF를 동일 조판 좌표에서 생성합니다.

## v4.2 실사진 없는 학회 주제 일러스트 및 맞춤형 세션 픽토그램

- `python3 scripts/topic_illustration.py sites/example-2027 --mode build`
  학회 제목·개최 취지·세션/부 제목·발표 초록의 핵심 사물과 관계를 분석해(연사 이름·소속 제외) 문자·숫자·가짜 좌표가 없는 순수 편집 가능 SVG 대표 도판(`assets/illustrations/hero-topic.svg`), 흑백 2구도 구조 비교 스케치(`sketch-bw-compositions.svg`), 세션 ID 귀속 `24×24`(+ `16px` 뭉침 방지 전용판) 픽토그램을 비용 없이(`$0.00`) 생성합니다.
- 4가지 시각 제작 방식(`auto`, `photo`, `illustration`, `typographic`), 단일 그림 교체(`--mode replace`), 단일 그림 재생성(`--mode regenerate-one`), 직전 승인본 복원(`--mode restore`), 선택형 API 비과금 사전 점검(`--mode api-preview`)을 지원합니다.

