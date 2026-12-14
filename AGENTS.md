# AGENTS.md — AI 코딩 에이전트(Codex·Claude Code·Gemini 등) 작업 안내

작업에 착수하기 전 요청이 아래 두 유형 중 어디에 해당하는지 먼저 구분하세요.

## 1. 작업 유형 구분

### 유형 A · 개별 행사 작성 및 수정 (`sites/<slug>/conference.json`)
- 원문 사실을 단일 원본(`conference.json`)으로 지키고 미정 사항은 `_todo`(내부 확인 목록)에 둔다. 없는 사실, 가짜 인물 사진, 추측성 영문 성명을 지어내지 않는다.
- 원고의 주제·장소·계절·인물 구조를 분석해 그 행사를 구별하는 대표 장면(`web_style: "scene"`, `scene_design`)과 본문 편집을 조판하고, 실제 렌더링된 웹 화면과 포스터 PDF를 직접 열어 시각적 결함을 수정한다.
- 기존 행사를 열었을 때는 저장된 디자인을 임의로 변환하지 않으며, 승인된 디자인은 날짜·시간표·연락처 수정 시 그대로 유지한다.
- 공개 배포본(`dist/<slug>/`)에는 공개 허용 필드에서 참조된 로컬 자산만 내보내고, 사진 교체로 빠진 이전 자산은 GitHub 저장소 삭제 필요 목록으로 안내한다. 생성된 `index.html`을 수동 편집하지 않는다.

### 유형 B · 생성기 및 편집기 개발 (`template/`, `scripts/`, `web/`, `docs/`)
- 핵심 조판·검증·무료 사진 검색·선택형 원화 어댑터 로직은 `scripts/*.py`(`scene_engine.py`, `commons_search.py`, `nano_banana.py`, `build.py`, `make_poster.py`, `preflight.py`, `validate.py`)에 두고, 브라우저 스튜디오(`web/bridge.py`)는 Pyodide에서 동일 모듈을 호출한다.
- 공개 GitHub Pages 편집기에는 유료 이미지 생성 API 키 입력창을 두지 않는다(로컬 `GEMINI_API_KEY` 전용 + 브라우저는 원화 지시문 내보내기/완성 원화 가져오기 지원).
- 편집기 UI 규격(`DESIGN.md`)이 학술 행사 출력물 디자인에 자동 주입되지 않도록 분리하고, 기존 행사 호환성(`default`, 이전 3안, 기존 7종 샘플)을 유지한다.
- `scripts/`·`template/`·`themes/` 수정 후에는 반드시 `python3 scripts/make_web_manifest.py`로 `web/manifest.json`을 갱신한다.

## 2. 필수 검증 명령

```bash
python3 scripts/make_web_manifest.py
python3 scripts/validate.py sites/example-2027
python3 scripts/build.py sites/example-2027 --deploy dist/example-2027
python3 scripts/selftest.py
python3 scripts/package_skill.py --out /tmp/conference-site.zip
git diff --check
```

- 참고 문서: `SKILL.md`(실행 원칙), `DESIGN.md`(스튜디오 편집기 UI 전용 규격 — 행사 산출물 주입 금지), `references/schema.md`(데이터 계약), `docs/manual-github-pages.md`(운영 매뉴얼).
