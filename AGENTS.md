# AGENTS.md — AI 코딩 에이전트(Codex·Claude Code·Gemini 등) 작업 안내

작업에 착수하기 전 요청이 아래 두 유형 중 어디에 해당하는지 먼저 구분하세요.

## 1. 작업 유형 구분

### 유형 A · 개별 행사 작성 및 수정 (`sites/<slug>/conference.json`)
- 행사 작성 시 원문 사실을 지키고 미정 사항은 `_todo`(내부 확인 목록)에 둔다.
- 실제 입력으로 추천안을 보여 주고 사용자가 명시한 디자인(`web_style`, `web_design`, `theme`)과 브랜드를 존중한다.
- 기관명이나 학과명만 보고 배색 프리셋을 자동으로 찾아 넣지 않는다. 공식 지정색·로고를 요청받으면 사용자가 제공한 색상값과 사용 권한이 확인된 로고 파일만 적용하고, 가독성이 낮으면 강조 면에 색을 쓰고 글자는 읽히도록 조정한다.
- 원본(`conference.json` 및 비공개 자료)을 보존하고 공개 가능한 정보와 허용된 파일만 내보낸다. 신규 연사 사진은 명시적 초상권 동의(`portrait_consent: true`)만 공개본에 포함한다.
- 생성된 `index.html`을 수동 편집하지 않으며, 개별 행사 하나 때문에 공유 템플릿(`template/`)이나 스크립트(`scripts/`)를 고치지 않는다.

### 유형 B · 생성기 및 편집기 개발 (`template/`, `scripts/`, `web/`, `docs/`)
- 생성기 개발 시 공유 템플릿(`template/`, `template/web/`), 스크립트(`scripts/`), 브라우저 스튜디오(`index.html`, `web/`)를 개선할 수 있으며, 기존 행사 호환성(`default`·기존 7종·신규 3종)과 공개본 안전을 검증한다.
- 홈페이지·검사·포스터·초록집·등록 스크립트의 핵심 로직은 `scripts/*.py`에 두고, 브라우저 도구(`web/bridge.py`)는 같은 모듈을 Pyodide에서 호출한다.
- `scripts/`·`template/`·`themes/`를 수정한 뒤에는 반드시 `python3 scripts/make_web_manifest.py`로 `web/manifest.json`을 갱신한다.
- `themes/` 프리셋을 수정한 경우에만 `python3 scripts/export_open_design.py --repo`를 실행한다(서울대 단과대학 색상 재수집은 중단함).

## 2. 필수 검증 명령

```bash
python3 scripts/make_web_manifest.py
python3 scripts/validate.py sites/example-2027
python3 scripts/build.py sites/example-2027 --deploy dist/example-2027
python3 scripts/selftest.py
git diff --check
```

- 참고 문서: `SKILL.md`(일상 작업 원칙), `DESIGN.md`(편집기 UI와 행사 출력물 규격 구분), `references/schema.md`(데이터 계약), `docs/manual-github-pages.md`(게시·수정·복구·인수인계 운영 매뉴얼).
