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
