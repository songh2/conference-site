# AGENTS.md — AI 코딩 에이전트(Gemini·Codex·Claude Code 등) 작업 안내

작업 착수 전 현재 저장소 상태(`git status --short`, `git branch --show-current`, `git rev-parse HEAD`)를 확인해 사용자 로컬 작업을 보존하고, 아래 두 유형 중 어디에 해당하는지 구분하세요.

## 1. 작업 유형 구분

### 유형 A · 개별 학술행사 제작 및 수정 (`sites/<slug>/conference.json`)
- 원문 사실을 단일 원본(`conference.json`)으로 유지하고 미확정 사항은 `_todo`에 둔다. 미확정 연사·강연 제목·가짜 아바타·추정 도보 시간·빈 신청 링크를 만들지 않는다.
- 신규 디자인은 `web_style: "editorial"`과 `editorial_design`(`band-architecture`, `threshold-nocturne`, `split-panorama`, `monograph-ledger`)을 사용해 제목 면·대표 소재·공간 배분·본문 진입 방식을 조판한다. 구형 행사는 명시적 재디자인 요청 전까지 기존 `web_style`과 주소를 보존한다.
- 사진 권리(`photo_rights`) 기본값은 `review_pending`이며, 확인되지 않은 사진은 로컬 미리보기(`--allow-pending-preview`)에서만 검토하고 공개 배포(`--deploy`)에서는 제외해 활자 대체본을 함께 검증한다. 비공개 로컬 절대경로를 산출물에 남기지 않는다.
- 코드 테스트 통과만으로 완료를 선언하지 않고 실제 브라우저 렌더링 화면과 포스터 PDF를 시각 검수해 결함을 교정한다.

### 유형 B · 생성기 및 웹 편집기 개발 (`scripts/`, `template/`, `web/`, `docs/`)
- 핵심 파이프라인은 `scripts/editorial_engine.py`, `scripts/photo_pipeline.py`, `scripts/build.py`, `scripts/make_poster.py`, `scripts/preflight.py`, `scripts/validate.py`에 두며, `web/bridge.py`(Pyodide)는 동일 모듈을 호출한다.
- 특정 학회 슬러그(`ntc2027` 등)나 사진 번호로 분기해 예시만 좋게 만드는 조건문, 단과대학 색상 강제, OpenDesign 필수 실행을 금지한다(OpenDesign 및 원화 도구는 로컬 선택 보조).
- `DESIGN.md`는 스튜디오 편집기 UI 전용 규격이므로 학술행사 출력물에 주입하지 않는다.
- `scripts/`·`template/`·`themes/` 수정 후 반드시 `python3 scripts/make_web_manifest.py`로 `web/manifest.json`을 갱신한다.

## 2. 필수 실행 검사

```bash
git status --short
python3 scripts/make_web_manifest.py
python3 scripts/validate.py sites/example-2027
python3 scripts/selftest.py
git diff --check
```

- 상세 변경 기록 및 모듈 대응표: `docs/v3-design-governance.md`, 운영 매뉴얼: `docs/manual-github-pages.md`.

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

