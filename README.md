# conference-site — 학회·워크샵·세미나 홈페이지 제작 스킬


## 직원별 PC 독립 실행 및 3대 작업 영역 안내 (Windows · macOS · 포크 지원)

원 개발자의 컴퓨터(Mac mini 등)가 꺼져 있어도 각 직원이 **본인 업무용 PC(Windows 11/10, macOS)**에서 ZIP 다운로드 또는 Fork만으로 독립 실행할 수 있습니다.

- **바로 실행**: Windows는 `Start-Studio-Windows.cmd`, macOS는 `Start-Studio-Mac.command`, Linux/터미널은 `python3 scripts/start_studio.py` (또는 `python3 scripts/studio_server.py --port 8765` 실행 후 로컬 브라우저 접속)
- **3대 작업 영역**:
  1. **`홈페이지 제작` (6단계)** — `새로 만들기 →`: 업무용 계정 준비 → 행사 형태 → 대표 이미지와 디자인 → 행사 기본 정보와 프로그램 → 참가 신청과 Google 연동 → 최종 확인과 ZIP 저장 (`이어서 GitHub에 공개하기`)
  2. **`홈페이지 운영` (`GitHub에 올리기`, 5단계)** — `처음 공개 →` / `게시용 ZIP만 올리기`: 게시 대상 선택 → 저장소 준비 → 파일 올리기 → Pages 켜기 → 실제 공개 확인 (`conf-site-version` 일치 검증)
  3. **`홈페이지 관리` (`기존 내용 고치기`, 4단계)** — `기존 홈페이지 열기 →`: 홈페이지 열기 → 수정할 곳 선택 → 변경점 확인 → 저장 또는 `같은 주소에 다시 게시`
- **직원별 안내서**: [Windows 첫 실행 안내서](docs/quick-start-windows.md) · [macOS 첫 실행 안내서](docs/quick-start-macos.md) · [포크 독립 실행 안내서](docs/guide-fork-independent.md)

학과·연구소에서 반복되는 **행사 홈페이지 만들기**를 자동화하기 위한 템플릿 + 스크립트 + AI 스킬입니다.
행사 정보 몇 가지만 주면 **한국어/영어 전환 홈페이지 한 장**이 나오고, GitHub Pages 같은 무료 호스팅에 올려 **몇 년이고 유지**할 수 있습니다.

- 누구나 자유롭게 쓸 수 있습니다 (MIT 라이선스). 서울대학교 구성원(행정 담당자·대학원생·교수)을 1차 대상으로 썼지만 어느 기관이든 쓸 수 있습니다.
- **웹 도구**: 설치 없이 브라우저에서 칸을 채우고 ZIP 을 받아 올리면 끝 → **https://songh2.github.io/conference-site/** (`docs/manual-web.md`)
- **Claude · ChatGPT(Edu) · Codex** 어디서나 같은 폴더를 "스킬"로 올려 씁니다. 파이썬을 못 쓰는 환경을 위한 경로도 있습니다.
- 서울대학교 공식 서비스가 아니라 수리과학부 행정 담당자가 만든 개인 프로젝트입니다. 기관 로고·색상의 사용은 각 기관 규정을 따르세요.

## 무엇이 나오나

| 기능 | 내용 |
|---|---|
| 한/영 전환 | 우측 상단 버튼. 모든 문장은 `{"ko", "en"}` 쌍 |
| 프로그램 표 | 날짜별 시간표, "예정" 배지, 등록·휴식·식사 구분 |
| 발표자·초록 | 이름 → 초록 카드 연결, 수식(`$...$`) 렌더링, 발표자료 PDF 링크 |
| 홈페이지 안 등록 양식 | 이름·소속·이메일·참석 구분 → 구글 시트. 참가자 명단(이름·소속, 동의자만) 자동 표시 |
| 이메일 보호 | 위원·발표자 이메일은 그림 속 확인 코드를 입력해야 보임 (수집 방지) |
| 구도와 디자인 | 제목 면·대표 사진 구도·본문 진입 방식이 독립적으로 달라지는 편집 디자인 3.0(`editorial`: 수평 사진 띠 · 야간 전면 무대 · 비대칭 파노라마 · 순수 활자 원장) 및 구형 행사 호환 양식(`scene`, `default`, `themes/` 선택 프리셋, 샘플 7종) 지원. 권리 미확인 사진은 공개 배포본에서 자동 제외하고 활자 대체본으로 안전 전환 |
| 인쇄 | 메뉴·버튼 제외, 일정·초록·위원·명단이 문서로 출력 |
| **포스터** | 같은 `conference.json` 으로 **A1~A4 인쇄용 포스터(PDF·PNG)**. 일정표형·연사형·강연형·사진형, 테마 배색, QR 코드, 글자 크기 자동 맞춤. **홈페이지 주소만으로 샘플(시안) 포스터**(덜 채워진 홈페이지도 가능, 빈 칸은 "미정") → `docs/poster.md` |
| OpenDesign 연계 (선택) | 기본 홈페이지·포스터 제작에는 외부 API 키나 OpenDesign이 필요 없습니다. 로컬에서 추가 시안 탐색이 필요할 때만 선택적으로 브리프·디자인 시스템을 [OpenDesign](https://github.com/nexu-io/open-design) 앱으로 내보내 활용할 수 있습니다 → `docs/open-design.md` |
| 유지 | 행사 후 발표자료·사진·포스터 추가 → 증빙 자료 주소로 보존. 종료 표시 자동 |

예시 사이트: `sites/example-2027/` (모든 인물·기관은 가상). 빌드하면 `sites/example-2027/index.html` 을 더블클릭해 볼 수 있습니다.

## 빨리 시작하기

### 웹 도구 (설치 없음, 가장 쉬움)
**https://songh2.github.io/conference-site/** 를 Chrome·Edge 로 엽니다 → 예시 채워 보기 또는 빈 양식으로 초기화 → 첫 화면 준비 안내 2종(업무용 Google·GitHub 조직, 서울대 스누챗·FactChat 키 안전 연결 — 건너뛰기 가능) → ① 기본 정보·행사 유형 · ② 일정·연사 → ③ 디자인·대표 이미지(실시간 미리보기·갤러리·FactChat 이미지 합성) → ④ 검사·내보내기(편집 시안 vs 공개본 비교, **홈페이지 게시용 ZIP 받기** / **내부 인수인계용 패키지 받기**) → ⑤ 홈페이지 공개·운영(GitHub 초보자 10단계·버전 확인·복구·인계, `docs/manual-github-pages.md`). 공문·포스터를 올리면 AI 가 칸을 채우는 기능도 있습니다(본인 API 키 — 서울대 구성원은 팩트챗에서 발급, 개인적으로 LLM 서비스를 쓰는 분은 그 서비스의 키). 입력 내용은 그 브라우저에만 저장됩니다. → `docs/manual-web.md`

### AI 도우미에게 시키기
| 도구 | 설정 방법 |
|---|---|
| **Claude** (claude.ai, Claude Code) | `docs/manual-claude.md` — ZIP 올리기 또는 `~/.claude/skills/` 에 clone |
| **ChatGPT** (Edu·Enterprise·Business 의 Skills, 또는 프로젝트) | `docs/manual-chatgpt.md` |
| **Codex** (CLI·IDE·클라우드) | `.agents/skills/conference-site` 에 clone → `$conference-site` |

그 다음 대화창에:
> "학회 홈페이지 만들어 줘. 아래 교수님 메일 내용 참고해서. (메일 붙여넣기)"

빠진 정보를 묻고 `conference.json` 과 홈페이지 파일을 만들어 줍니다. 파일을 공개하는 방법은 **`docs/manual-github-pages.md`** (계정 만들기부터 끝까지).

### 사람이 직접 (파이썬 3.8 이상, 추가 설치 없음)
```bash
python3 scripts/new_site.py my-workshop-2027 --from sites/example-2027
python3 scripts/validate.py sites/my-workshop-2027/conference.json
python3 scripts/build.py sites/my-workshop-2027 --deploy dist/my-workshop-2027
python3 scripts/make_poster.py sites/my-workshop-2027 --layout editorial --size A2 --lang both
```

### 파이썬 없이
`blank/index.html`(빈 틀) + 직접 쓴 `conference.json` 두 파일을 GitHub 에 올리면 됩니다. 이메일은 `tools/encode-email.html` 로 보호값을 만들어 넣습니다. → `docs/manual-chatgpt.md` 4절

## 문서 안내

| 문서 | 내용 |
|---|---|
| `docs/manual-web.md` | **웹 도구**(설치 없음) 사용법 — 채우기, AI 자동 채우기(팩트챗·OpenAI), ZIP 받기, 저장 위치, 문제 해결 |
| `docs/manual-github-pages.md` | **GitHub Pages 운영 매뉴얼 (1~12장 · 내부 운영대장 · 게시 직전 최종 확인표)** 및 브라우저용 `docs/manual-github-pages.html` |
| `docs/manual-google-sheet.md` | 등록 양식용 **구글 계정 선택(개인/학교/부서 공용)**, 시트·Apps Script 만들기, 계정 옮기기, 개인정보 운영 |
| `docs/manual-chatgpt.md` | ChatGPT(Edu) Skills·프로젝트·Codex 에서 쓰기, 파이썬 없이 쓰기 |
| `docs/manual-claude.md` | claude.ai·Claude Code 에서 쓰기 |
| `docs/themes.md` | 테마 고르기, 서울대 단과대학 프리셋 목록·근거, 서울대 UI 규정, 프리셋 추가·로고 |
| `docs/poster.md` | 인쇄용 포스터 만들기 — 배치 4종, 크기, 설정 항목, 인쇄 점검표 |
| `docs/open-design.md` | OpenDesign 과 함께 쓰기 — 웹 도구 AI 디자인, 디자인 시스템·브리프 내보내기, 가져오기, 주의할 점 |
| `open-design/README.md` | **OpenDesign 앱(맥·윈도우) 설치와 팩트챗 키 연결**, 디자인 시스템 22개·포스터 스킬 가져오기 |
| `docs/security.md` | 무엇이 공개되는지, 공개 전 점검표, 사고 대응 |
| `docs/faq.md` | 자주 묻는 질문 (발표자 자료 접수, 주소, 명단 등) |
| `references/schema.md` | `conference.json` 모든 항목 |
| `references/speaker-submission.md` | 발표자 제목·초록·발표자료 받기 → 반영 |
| `references/registration-sheet.md` | 등록 양식 클릭 순서·운영·문제 해결 |
| `references/registration-form.md` | (대안) 구글폼으로 등록받기 |
| `references/checklist.md` | 학회 준비 체크리스트 |
| `references/hosting.md` | 호스팅 비교 (GitHub Pages / Cloudflare Pages / Google Sites) |

## 폴더 구조

```
conference-site/            ← 이 폴더 자체가 스킬 (SKILL.md 가 있는 폴더)
├── SKILL.md                AI 가 읽는 작업 지시서 (Claude·ChatGPT·Codex 공통)
├── AGENTS.md               Codex 등 코딩 에이전트용 안내
├── template/               공유 홈페이지 코어 (template/web/: index.template.html, base.css, compositions.css, core.js)
│                           + 기본 4탭·포스터 틀 (index.template.html, style.css, app.js, poster.css, poster.js)
├── themes/                 배색 프리셋 (snu + 서울대 단과대학 16종, 범용 5종, _template)
├── scripts/                파이썬 스크립트 (new_site, validate, build, import_speakers, import_participants,
│                           make_registration_script, encode_email, theme_gallery, make_poster, fetch_site, export_open_design,
│                           package_skill, selftest)
├── references/             AI 와 사람이 같이 보는 참고 문서
├── docs/                   사람용 매뉴얼
├── chatgpt/                ChatGPT 프로젝트 지시문
├── index.html, web/        웹 도구 (GitHub Pages 로 공개, scripts/*.py 를 브라우저 안 파이썬으로 실행)
├── open-design/            OpenDesign 앱용: 디자인 시스템 22개(design-systems/), 포스터 스킬(skills/conference-poster/), 안내서
├── tools/encode-email.html 브라우저에서 이메일 보호값 만들기 (파이썬 불필요)
├── blank/index.html        빈 템플릿 (conference.json 만 올려도 동작)
├── sites/example-2027/     가상 예시 사이트
└── dist/                   빌드 결과 (git 에 올리지 않음)
```

## 꼭 지킬 것

- **개인정보를 공개 저장소에 쓰지 않습니다.** 이메일은 원본에만 평문으로 두고 `build.py` 가 공개본에서 난독화합니다. 참가자 명단은 이름·소속만, 동의자만. 등록 응답 시트는 공유하지 않습니다. → `docs/security.md`
- **자료에 없는 것을 지어내지 않습니다.** 영문 성명·등록비·마감일·소개글이 없으면 비우고 `_todo` 에 남깁니다.
- **개인정보 안내문은 초안**입니다. 보유 기간 등은 기관 담당 부서와 확정하세요. 이 저장소는 법률 자문을 제공하지 않습니다.
- 기관 로고·사진·글꼴은 사용 권한이 있는 것만 넣습니다. 이 저장소에는 어떤 기관의 로고도 들어 있지 않습니다.

## 자체 시험
```bash
python3 scripts/selftest.py
```
예시 사이트 빌드, 모든 테마 빌드, 빈 템플릿 생성, 공개본 평문 이메일 검사, 테마 값 검증, 포스터, 웹 도구 연결 모듈(결과가 build.py 와 같은지)을 확인합니다. `scripts/`·`template/`·`themes/` 를 고치면 `python3 scripts/make_web_manifest.py` 로 웹 도구 파일 목록도 갱신합니다. 브라우저 동작 시험(언어 전환, 등록 양식, 이메일 창, 인쇄)은 개발 중 Chromium 으로 확인했으며 저장소에는 포함하지 않았습니다.

## 개선 아이디어
- 포스터: 도련(재단 여유) 옵션, SNS 정사각·세로 이미지, 현수막 비율
- 참가자 수 자동 집계 표시, 명찰 PDF 생성 (초록집 PDF 는 `scripts/make_abstract_book.py` 로 만들 수 있음)
- 영문 성명 조회 보조 (확인은 사람이)

## 라이선스와 면책
MIT — `LICENSE`. 자유롭게 수정·재배포할 수 있습니다. 이 소프트웨어는 있는 그대로 제공되며, 개인정보 처리·상표 사용·호스팅 서비스 약관의 준수는 사용자 책임입니다. 기여는 `CONTRIBUTING.md`.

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

## 업무용 계정 준비 · 서울대 FactChat 이미지 연동 · ⑤ GitHub 공개 운영 (2026-12 통합)

- **로컬 스튜디오 실행**:
  ```bash
  python3 scripts/studio_server.py --port 8765
  ```
  브라우저에서 `http://127.0.0.1:8765/` 접속(종료는 터미널에서 `Control+C`, 포트 사용 중이면 `--port 8766`).
- **첫 화면 준비 안내 2종 (`web/readiness_panel.js`)**: ① 업무용 Google 계정·GitHub 기관 조직 공간 안내, ② 서울대 스누챗(SNUChat·FactChat) API 키 안전 연결(6단계 상태 분리, 로컬 루프백 세션 메모리에만 보관, 브라우저 저장소·ZIP·로그 잔존 `0건`). 키 없이도 전 제작·공개 절차를 완료할 수 있습니다.
- **서울대 FactChat 이미지 서버 어댑터 (`scripts/factchat_adapter.py`, `web/hero_studio.js`)**: 공식 Mindlogic API Gateway 규격(`/v1/gateway/models/?type=image`, `0 cr` `/estimate/`, 비동기 `/images/generate/`, 서명 URL 무인증 다운로드, PNG 비밀 메타데이터 정제, `결과 반영 중지`, 행사별 늦은 응답 격리, 채택·공개 승인 분리)을 지원하며 Google Gemini 직접 연결 선택지도 보존합니다.
- **⑤ 홈페이지 공개·운영 (`web/github_ops.js`, `scripts/preflight.py`)**: 관리 주소(`github.com`)와 참가자용 공개 주소(`github.io`) 분리, `25 MiB`/`100개` 제한 검사, `.nojekyll` 누락 복구, 결정론적 공개 버전 식별자(`<meta name="conf-site-version" content="v1-...">`), 8단계 배포 확인 상태, `301호 → 302호` 재배포·복원 및 잔여 `assets/` 정리(`CNAME` 보호), `Unpublish site` 게시 중단, 비밀값 없는 인수인계 카드를 제공합니다.
