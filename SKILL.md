---
name: conference-site
description: 학회·워크숍·세미나·심포지엄 홈페이지(한/영 전환 단일 정적 HTML)와 인쇄용 포스터(A1~A4) 제작·수정 스킬. 행사 정보를 conference.json 으로 정리해 실제 입력 기반 추천 시안(연구의 형태·학술지 표지·현장 중심)과 공개 배포본을 만들고, 사전등록·초록·발표자료·포스터·인수인계까지 처리한다.
---

# 학회 홈페이지 제작 스킬 (conference-site)

행사 작성 시 원문 사실을 지키고 미정 사항은 내부 확인 목록(`_todo`)에 둔다. 실제 입력으로 추천안을 보여 주고 명시한 디자인과 브랜드를 존중한다. 원본을 보존하고 공개 가능한 정보와 파일만 내보낸다. 생성한 `index.html`을 수동 편집하지 않는다. 생성기 개발 시 공유 템플릿과 스크립트를 개선할 수 있으며 기존 행사 호환성과 공개본을 검증한다.

## 1. 일상 행사 작성 절차

1. **원문 추출과 누락 질문**: 공문·메일·초청장에서 확정된 사실(행사명, 시작·종료일, 장소·호실, 주최, 일정·연사, 등록 방식, 문의처)만 추출하고, 빠진 필수 정보만 한 번에 묶어 질문한다(`references/intake-questions.md`). 소개글·영문 성명·등록비·마감일·회차·영문 부제를 임의로 지어내거나 표준 로마자 표기법으로 추측 변환하지 않는다.
2. **원본 작성 (`sites/<slug>/conference.json`)**:
   ```bash
   python3 scripts/new_site.py <slug>
   ```
   - 문구는 `{"ko": "...", "en": "..."}` 쌍으로 적고 미확정 일정에는 `"tentative": true`를 붙인다(`references/schema.md`).
   - 문의·연사·위원 이메일은 공개 출처가 확인된 업무용 주소만 원본에 평문으로 두면 `build.py`가 공개본에서 자동 난독화(`email_enc`)한다.
   - 신규 연사 사진(`speakers[].photo`)은 명시적 동의(`"portrait_consent": true`)가 확인된 파일만 공개본에 내보낸다. 과거 자료에서 동의값이 비어 있는 사진은 원본 경로를 유지하고 재확인 대상으로 안내한다.
3. **디자인 추천과 브랜드 적용**:
   - 새 행사는 초보자 추천 시안 3종 — `form-study`(A · 연구의 형태), `editorial-index`(B · 학술지 표지), `field-forum`(C · 현장 중심) — 중 실제 입력(대표 사진·다일 여부·제목 줄 수·주제)에 맞는 안을 한 문장 이유와 함께 제안한다. 이 세 개는 첫 버전 제작 범위이며 영구 제한이 아니다.
   - 기존 행사 파일의 `web_style` 누락은 기존 기본형(`default`)으로 열고, 기존 프리셋·7종 샘플·기본형 ID는 불러오기와 고급 설정에 그대로 유지한다.
   - 서울대 단과대학 색상 재수집과 기관명 기반 자동 배색 선택은 하지 않는다. 공식 지정색을 요청받으면 사용자가 준 색상값(`web_design.accent` 또는 `theme`)과 사용 권한이 확인된 로고(`logo.src`)만 적용하고, 명도 대비가 낮으면 강조 면에 해당 색을 쓰고 본문·버튼 글자는 4.5:1 이상 읽히도록 조정한 결과를 보여 준다.
4. **등록 상태 구분**:
   - `신청 가능(open)` · `신청 예정(soon)` · `마감(closed)` · `현장 참석(not_required)` · `행사 종료(ended)`를 행사 시간대(`registration.timezone`, 한국 행사 기본 `Asia/Seoul`) 날짜 경계로 구분한다.
   - 실제 신청 주소(`form_url` 또는 `endpoint`)가 없으면 작동하는 듯한 가짜 버튼을 달지 않는다. 마감 후에는 일정을, 종료 후에는 실제 공개된 발표자료·기록을 앞세운다.
5. **검증과 공개 배포본 생성**:
   ```bash
   python3 scripts/validate.py sites/<slug>/conference.json
   python3 scripts/build.py sites/<slug> --deploy dist/<slug>
   ```
   - 공개 배포 폴더(`dist/<slug>/`)는 공개용 객체에서 허용된 로컬 자산 참조만 새 임시 폴더를 거쳐 산출한다. 원본 폴더나 비공개 메모(`_todo`), 미동의 사진, 미참조 파일은 공개 저장소에 올리지 않는다.
   - 파이썬을 실행할 수 없는 환경에서는 검증된 `conference.json`을 전달하고 브라우저 제작 도구(`docs/manual-web.md`) 또는 빈 템플릿 경로(`docs/manual-chatgpt.md`)를 안내한다.

## 2. 세부 기능 및 운영 문서 연결

- **데이터 스키마 전체 명세**: `references/schema.md`
- **브라우저 제작 스튜디오(설치 없음 · AI 자동 채우기 선택)**: `docs/manual-web.md`
- **GitHub Pages 첫 게시 · 수정 · 복구 · 인수인계 매뉴얼**: `docs/manual-github-pages.md` (브라우저용 `docs/manual-github-pages.html`)
- **구글 시트 내장 등록 양식 및 외부 신청서 운영**: `docs/manual-google-sheet.md`, `references/registration-sheet.md`, `references/registration-form.md`
- **인쇄용 학술 포스터(A1~A4) · 초록집 제작**: `docs/poster.md` (`scripts/make_poster.py`, `scripts/make_abstract_book.py`)
- **배색 프리셋 및 로고 사용 원칙**: `docs/themes.md`
- **OpenDesign 앱 및 AI 포스터 시안 연계**: `docs/open-design.md`, `open-design/README.md`
- **공개 저장소 개인정보·보안 점검 및 준비 일정표**: `docs/security.md`, `references/checklist.md`
