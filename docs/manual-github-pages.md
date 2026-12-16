# 학회 홈페이지 GitHub Pages 운영 매뉴얼 (conference-site 통합 스튜디오)

이 매뉴얼은 코딩 경험이 없는 학과·연구소 행정 담당자나 대학원생 조교가 **학회 홈페이지와 인쇄용 포스터를 생성·게시·수정·복구·인수인계**할 수 있도록 실제 클릭 위치와 파일명 기준으로 정리한 한국어 운영 문서입니다. 각 장에는 **클릭 위치 · 실제 파일명 · 변경 예시 · 성공 화면 · 실패 시 복구법**을 모두 수록했습니다.

> **스튜디오 3대 영역 안내**: 새 행사는 **`홈페이지 제작`(6단계) → `이어서 GitHub에 공개하기` → `홈페이지 운영`(`GitHub에 올리기`, 5단계)** 순서로 진행하고, 이미 공개된 행사의 호실·시간표 수정은 **`홈페이지 관리`(`기존 내용 고치기`, 4단계) → `같은 주소에 다시 게시`**를 누르면 저장소 생성과 Pages 초기 설정을 건너뛰고 곧바로 **`운영 3. 파일 올리기`**로 이동합니다. 게시용 ZIP만 전달받은 경우에는 첫 화면의 **`게시용 ZIP만 올리기`**로 바로 시작할 수 있습니다(내부 수정용 백업 ZIP은 자동 차단되며 관리 화면으로 안내됩니다).


## 1. 저장소와 사이트 주소 구분

GitHub에서 파일을 관리하는 **저장소 주소(관리용)**와 참가자에게 안내하는 **실제 홈페이지 주소(공개용)**는 서로 다릅니다. 포스터 QR 코드와 공문에는 반드시 공개용 사이트 주소를 넣어야 합니다.

- **클릭 위치**: GitHub 로그인 → 대상 저장소 상단 **`Settings`** 탭 → 왼쪽 메뉴 **`Pages`** → 상단 **`Visit site`** 옆 주소 확인
- **실제 파일명**: `sites/<행사슬러그>/conference.json` 안의 `"site_url"` 및 `"poster"` 객체
- **변경 예시**:
  - 저장소 관리 주소(참가자 배포 금지): `https://github.com/snu-math/ntc2027`
  - 공개 홈페이지 주소(`site_url` 입력값): `https://snu-math.github.io/ntc2027/`
  ```json
  {
    "slug": "ntc2027",
    "site_url": "https://snu-math.github.io/ntc2027/"
  }
  ```
  *(주의: GitHub Pages 하위 경로 `/ntc2027/`과 `/NTC2027/`은 대소문자를 구분합니다. 저장소 이름의 대소문자와 끝의 `/`를 정확히 맞추세요.)*
- **성공 화면**: 브라우저 시크릿 창에서 `https://<계정>.github.io/<저장소이름>/`을 열었을 때 GitHub 코드 목록이 아니라 학회 표지와 프로그램 시간표가 바로 열립니다.
- **실패 시 복구법**:
  - QR 코드를 찍었는데 GitHub 파일 목록 화면이 뜨면 `site_url`에 `github.com` 주소를 잘못 넣은 것입니다. `conference.json`의 `site_url`을 `github.io` 공개 주소로 고친 뒤 `build.py`와 `make_poster.py`를 다시 실행해 포스터 PDF를 재발급하세요.

## 2. 현재 배포 방식과 대상 브랜치 확인

파일을 올리기 전에 해당 저장소가 어떤 브랜치와 폴더에서 홈페이지를 내보내고 있는지 먼저 확인합니다.

- **클릭 위치**: GitHub 저장소 → 상단 **`Settings`** → 왼쪽 **`Pages`** → **`Build and deployment`** 구역의 **`Source`** 및 **`Branch`** 확인
- **실제 파일명**: 공개 저장소 최상위 `index.html`, `conference.json`, `.nojekyll`, `README.md`, `assets/`
- **변경 예시**:
  - 표준 권장 설정: **`Source`** = `Deploy from a branch`, **`Branch`** = `main`, 폴더 = `/ (root)` → **`Save`** 클릭
  - 주의: 공개 행사 저장소에 생성기 전체 폴더(`scripts/`, `web/`, `sites/`)를 올리는 것이 아니라, **`dist/<행사슬러그>/` 배포 폴더 안의 내용물만** 최상위(`/`)에 올립니다.
- **성공 화면**: `Settings → Pages` 상단에 `"Your site is live at https://<계정>.github.io/<저장소이름>/"` 문구가 표시되고(반영까지 최대 10분 소요 가능), 저장소 최상위에 `.nojekyll` 빈 파일이 존재합니다.
- **실패 시 복구법**:
  - `Source`가 `None`으로 되어 있으면 `Deploy from a branch` → `main` → `/ (root)` 선택 후 **`Save`**를 누릅니다.
  - `dist/<슬러그>` 폴더 자체를 통째로 올려 `저장소/dist/ntc2027/index.html`처럼 한 겹 더 감싸졌다면 해당 하위 폴더를 지우고 `index.html`이 저장소 맨 위(root)에 오도록 다시 올립니다.

## 3. 최초 행사 생성

웹 편집 스튜디오(설치 불필요) 또는 로컬 Python CLI로 첫 행사 홈페이지와 A2 교정본 포스터를 생성합니다.

- **클릭 위치**:
  - **웹 편집 스튜디오 경로**: `https://songh2.github.io/conference-site/` 접속 → 시작 안내 확인(또는 `나중에 준비하고 둘러보기`) → **`① 기본 정보·행사 유형`**(행사명·일시·장소) → **`② 일정·연사`** → **`③ 디자인·대표 이미지`**(`이 디자인 유지` 및 대표 이미지 공개 승인 확인) → **`④ 검사·내보내기`**(`홈페이지 게시용 ZIP 받기` · `내부 인수인계용 패키지 받기`) → **`GitHub에 홈페이지 올리기 (⑤ 공개·운영) →`** 클릭
  - **터미널(CLI) 경로**: 저장소 루트 폴더에서 아래 명령을 한 줄씩 실행
- **실제 파일명**:
  - 내부 작업 원본(비공개 보관): `sites/my-conf-2027/conference.json`
  - 공개 배포 산출물(GitHub 업로드 대상): `dist/my-conf-2027/index.html`, `dist/my-conf-2027/conference.json`, `dist/my-conf-2027/.nojekyll`, `dist/my-conf-2027/assets/conference.ics`
- **변경 예시**:
  ```bash
  python3 scripts/new_site.py my-conf-2027 --from sites/example-2027
  python3 scripts/validate.py sites/my-conf-2027/conference.json
  python3 scripts/build.py sites/my-conf-2027 --deploy dist/my-conf-2027
  python3 scripts/make_poster.py sites/my-conf-2027 --layout editorial --size A2 --lang both
  ```
- **성공 화면**: `validate.py`에서 `검사 완료: 오류 0건`이 출력되고, `dist/my-conf-2027/` 안에 평문 이메일과 `_todo` 내부 메모가 제거된 공개용 `index.html`·`conference.json`이 생성됩니다.
- **실패 시 복구법**:
  - `validate.py`에서 JSON 문법 오류 행·열 번호가 출력되면 해당 줄의 쉼표(`,`) 또는 따옴표(`"`) 누락을 수정한 뒤 다시 실행합니다.
  - 평문 이메일이 포함된 내부 원본 `sites/my-conf-2027/conference.json`을 공개 저장소에 직접 올리지 않도록 반드시 `dist/my-conf-2027/` 폴더의 파일만 업로드합니다.

## 4. 등록 링크 변경

구글폼 외부 신청 주소를 열거나 내장 구글 시트(Apps Script) 등록 주소를 연결·마감할 때 사용합니다.

- **클릭 위치**:
  - 웹 스튜디오: **`전체 편집`** → **`등록`** 탭 → **`등록 상태`**(`auto` / `open` / `closed` / `soon` / `not_required`) 및 **`외부 신청 양식 주소(form_url)`** 또는 **`Apps Script 웹 앱 주소(endpoint)`** 수정 → **`배포용 ZIP 받기`**
  - 구글폼에서 링크 복사 위치: 구글폼 우측 상단 **`보내기(Send)`** → 링크 아이콘 → 참가자용 `.../viewform` 주소 복사(`/edit` 관리자 주소 절대 사용 금지)
- **실제 파일명**: `sites/<슬러그>/conference.json`의 `"registration"` 블록
- **변경 예시**:
  ```json
  "registration": {
    "status": "open",
    "deadline": "2027-02-03",
    "fee": { "ko": "무료 (사전등록자 점심 쿠폰 제공)", "en": "Free (Lunch coupon for registrants)" },
    "form_url": "https://docs.google.com/forms/d/e/1FAIpQLSdExamplePublicForm/viewform"
  }
  ```
- **성공 화면**: 표지 주요 행동 버튼이 **`사전등록`**으로 활성화되고, 본문 `참가 등록` 구역에 `접수 진행 중` 상태·기한·등록비·신청 이동 버튼이 나타납니다. 마감 시 `"status": "closed"`로 바꾸면 신청 버튼이 즉시 비활성화됩니다.
- **실패 시 복구법**:
  - `validate.py`에서 `registration.form_url 에 편집용(/edit) 관리자 주소가 들어 있습니다` 오류가 나면 구글폼의 `보내기` 버튼에서 응답자용 `viewform` 주소를 다시 복사해 교체합니다.

## 5. 긴급 장소 변경

행사 직전 강의실이나 건물이 바뀌었을 때, 기존에 승인된 표지 디자인과 사진 구도를 흔들지 않고 장소와 상단 한 줄 긴급 공지만 즉시 갱신합니다.

- **클릭 위치**: 웹 스튜디오 **`기본 정보`** 탭의 **`강의실·호수`** 및 **`더보기(공지)`** 탭의 **`공지 추가`** (또는 `conference.json`의 `venue.room`, `notices` 맨 앞 항목 추가) → 재빌드 후 GitHub 저장소 **`Add file → Upload files`**로 덮어쓰기
- **실제 파일명**: `sites/<슬러그>/conference.json` → 재빌드된 `dist/<슬러그>/index.html`, `dist/<슬러그>/conference.json`, `dist/<슬러그>/assets/conference.ics`
- **변경 예시**:
  ```json
  "venue": {
    "name": { "ko": "서울대학교", "en": "Seoul National University" },
    "room": { "ko": "129동(상산수리과학관) 203호", "en": "Room 203, Building 129" },
    "address": { "ko": "서울특별시 관악구 관악로 1 서울대학교 129동 (우 08826)", "en": "Building 129, Seoul National University, 1 Gwanak-ro, Gwanak-gu, Seoul 08826, Korea" }
  },
  "notices": [
    {
      "date": "2027-02-09",
      "text": {
        "ko": "[장소 변경] 본 행사 강의실이 129동 101호에서 129동 203호로 변경되었습니다.",
        "en": "[Room Change] The lecture room has changed from Room 101 to Room 203 in Building 129."
      }
    }
  ]
  ```
- **성공 화면**: 홈페이지 표지 메타 줄, 시간표 바로 위 한 줄 긴급 공지, `행사장 주소 복사` 클립보드 문구, `.ics` 일정 파일, A2 포스터의 호실 표기가 한 번의 빌드로 모두 `203호`로 일치 갱신됩니다.
- **실패 시 복구법**:
  - 생성된 `index.html`만 메모장으로 직접 고치면 언어 전환(`EN`)이나 `.ics` 파일·`conference.json`에서 옛 호실(`101호`)이 다시 나타납니다. 반드시 원본 `conference.json`만 고쳐 다시 빌드하세요.

## 6. 연사·초록 교체

연사 변경, 강연 제목 확정, 초록 추가, 발표자료(`slides`)나 초록집(`abstract_book`), 확정 포스터(`published_poster`) 연결 시 사용합니다.

- **클릭 위치**: 웹 스튜디오 **`일정·연사`**(또는 **`연사`** · **`프로그램`** 탭) → 대상 연사의 `강연 제목`, `초록`, `발표자료` 수정. 연사 얼굴 사진을 올릴 경우 **`초상권 공개 동의 확인(portrait_consent)`** 체크박스 필수 확인
- **실제 파일명**: `sites/<슬러그>/conference.json` (`speakers[]`, `program[].items[]`, 선택 항목 `abstract_book`, `published_poster`) 및 `sites/<슬러그>/assets/` 내 첨부 PDF
- **변경 예시**:
  ```json
  {
    "id": "yoonbok-lee",
    "name": { "ko": "이윤복", "en": "Yoonbok Lee" },
    "affiliation": { "ko": "인천대학교", "en": "Incheon National University" },
    "title": { "ko": "QRH 해설강연", "en": "Expository Lecture on QRH" },
    "abstract": { "ko": "리만 가설 주변의 정량적 결과를 해설한다.", "en": "We survey quantitative results around the Riemann Hypothesis." }
  }
  ```
  *(참고: 영문 제목이 아직 도착하지 않아 `"en": ""`로 비워 두면 영어 화면에서 기계 자동번역을 하지 않고 한국어 원문 옆에 `KO 원문` 표지를 붙여 오역을 방지합니다. 초록집 HTML은 `python3 scripts/make_abstract_book.py sites/<슬러그>`로 함께 갱신할 수 있습니다.)*
- **성공 화면**: 시간표 해당 발표의 **`초록 · 링크`**를 펼쳤을 때 새 초록과 **`공유 주소 복사`**(`#abs-talk-...`)가 작동하고, 연사 색인과 세션 사이 양방향 링크가 정확히 왕복합니다.
- **실패 시 복구법**:
  - `program[].items[].speaker_id`에 적은 식별자가 `speakers[].id`에 없으면 `validate.py`가 즉시 오류로 알려 줍니다. 오탈자를 맞춰 수정하세요.
  - 연사 사진을 넣었는데 공개 배포본에 나오지 않는다면 `portrait_consent: true`가 누락된 것입니다(본인 동의 확인 전에는 안전을 위해 자동 제외됩니다).

## 7. 사진 출처와 공개 허용 확인

대표 사진과 캠퍼스 사진은 **로컬 시안 미리보기**와 **공개 GitHub 저장소 배포**의 허용 범위가 다릅니다.

- **클릭 위치**: `conference.json`의 `"photo_rights"` 및 `"hero.credit"` 확인 → 터미널에서 `python3 scripts/validate.py` 및 `python3 scripts/build.py sites/<슬러그> --deploy dist/<슬러그>` 출력 경고 점검
- **실제 파일명**: `sites/<슬러그>/conference.json`, `scripts/photo_pipeline.py`
- **변경 예시**:
  - 기본값(`"status": "review_pending"`): 재게시 허가가 문서로 확인되기 전에는 `--deploy` 공개 산출물에서 사진 파일이 자동 제외되고 **순수 활자 대체 표지(`monograph-ledger`)**로 안전하게 빌드됩니다.
  - 주최 기관·권리자로부터 웹 공개 허가와 필수 출처 표기를 확인한 뒤에만 `"status": "approved"` 및 `"allowed_media": ["local_preview", "web_public", "print_proof", "share_og"]`로 전환합니다:
  ```json
  "photo_rights": {
    "assets/hero-campus-1280w.jpg": {
      "source_bundle": "snu_photo_gallery",
      "asset_id": "S05",
      "purpose": "hero",
      "allowed_media": ["local_preview", "web_public", "print_proof"],
      "modifiable": true,
      "credit": { "ko": "사진 제공: 서울대학교 사진갤러리", "en": "Photo courtesy of SNU Photo Gallery" },
      "evidence": "비영리 학술행사 안내 목적 확인 및 출처 표기 완료(원본 2차 재배포 제외)",
      "status": "approved"
    }
  }
  ```
  *(주의: 서울대 사진갤러리 이용안내 기준 영리 목적 사용 및 원본 2차 제공은 금지되며, 개최지가 서울대학교가 아닌 학회에 서울대 사진을 넣으면 `validate.py`가 오류로 차단합니다.)*
- **성공 화면**: 공개 허용된 사진만 EXIF 위치정보가 제거된 크기별 파생본(`640w`, `1280w`, `1920w` 및 모바일 구도)으로 `dist/<슬러그>/assets/`에 포함되고, 웹 화면과 포스터 하단에 출처 문구가 선명하게 표시됩니다.
- **실패 시 복구법**:
  - 재게시 허가가 불분명한 사진을 실수로 올렸다면 `"status": "review_pending"`으로 되돌려 다시 `--deploy`를 실행한 뒤, 출력되는 `INFO 교체·제거되어 기존 GitHub 저장소에서 삭제해야 할 파일` 목록대로 GitHub 웹에서 해당 이미지 파일을 삭제합니다.

## 8. 미리보기 및 변경 검토

GitHub에 올리기 전에 로컬 컴퓨터에서 실제 GitHub Pages와 동일한 **저장소 하위 경로(`/<저장소명>/`)**로 열어 깨진 파일이 없는지 검토합니다.

- **클릭 위치**: 터미널에서 임시 폴더 안에 저장소 이름과 같은 하위 폴더를 두고 `python3 -m http.server` 실행 → 브라우저에서 데스크톱 폭(`1440px`)과 휴대폰 폭(`390px`, 개발자 도구 기기 툴바) 순서로 확인
- **실제 파일명**: `dist/<슬러그>/index.html`, `dist/<슬러그>/conference.json`, `dist/<슬러그>/assets/*`
- **변경 예시**:
  ```bash
  mkdir -p /tmp/pages-check
  cp -R dist/my-conf-2027 /tmp/pages-check/my-conf-2027
  python3 -m http.server 8123 --directory /tmp/pages-check
  ```
  브라우저에서 `http://localhost:8123/my-conf-2027/` 접속 (확인 후 터미널에서 `Ctrl + C`로 서버 종료)
- **성공 화면**:
  1. 하위 경로(`/my-conf-2027/`)에서도 사진·후원 로고·`.ics` 내려받기가 404 없이 모두 열립니다.
  2. 날짜 탭 이동 후 브라우저 **뒤로 가기**가 동작하고, **한국어 ↔ EN** 전환 시 현재 보던 날짜와 열린 초록이 초기화되지 않습니다.
  3. 페이지 소스 보기에서 평문 이메일(`@`)과 로컬 개인 컴퓨터 경로(`/Users/...`)가 0건입니다.
- **실패 시 복구법**:
  - 로고나 이미지가 깨지면 파일명 대소문자(`.JPG` vs `.jpg`) 불일치이거나 `assets/` 밖의 경로를 적은 것입니다. 소문자 파일명으로 통일해 `sites/<슬러그>/assets/` 안에 넣고 다시 빌드하세요.

## 9. 게시 후 실제 주소 확인

GitHub 저장소에 파일을 업로드하고 배포가 끝난 뒤 실제 참가자 환경에서 최종 점검합니다.

- **클릭 위치**:
  1. GitHub 저장소 메인 → **`Add file`** → **`Upload files`** → `dist/<슬러그>/` 안의 파일(`index.html`, `conference.json`, `.nojekyll`, `README.md`, `assets/` 폴더)을 끌어다 놓기 → 하단 **`Commit changes`** 클릭
  2. 상단 **`Actions`** 탭(또는 커밋 옆 상태 점)이 초록색 체크(`✓`)로 바뀔 때까지 대기(최대 10분)
  3. 휴대폰과 PC 시크릿 창에서 공개 주소 접속 및 포스터 인쇄본 QR 코드 카메라 스캔
- **실제 파일명**: 공개 저장소의 `index.html`, `conference.json`, `.nojekyll`, `assets/`
- **변경 예시**:
  - 이전 사진(`assets/old-hero.webp`)을 새 사진이나 활자 대체본으로 바꾼 경우: GitHub 저장소의 `assets/` 폴더로 들어가 더 이상 쓰지 않는 옛 파일 오른쪽 위 **`...` → `Delete file` → `Commit changes...`**로 잔여 파일을 삭제합니다.
- **성공 화면**: 휴대폰 카메라로 A2 포스터의 QR 코드를 비췄을 때 공개 주소로 즉시 연결되고, 카카오톡·슬랙에 주소를 붙여넣었을 때 행사명·기간·장소가 적힌 미리보기 정보가 정확히 표시됩니다.
- **실패 시 복구법**:
  - 커밋 후 10분이 지났는데도 옛날 내용이 보이면 브라우저 캐시 때문입니다. `Ctrl + Shift + R`(Mac은 `Cmd + Shift + R`) 강제 새로고침 또는 시크릿 창으로 확인하세요.

## 10. 배포 오류와 직전 정상본 복구

업로드 실수로 화면이 깨지거나 404가 떴을 때 당황하지 않고 직전 정상 상태로 되돌리는 절차입니다.

- **클릭 위치**: GitHub 저장소 메인 화면 파일 목록 오른쪽 위 시계 아이콘 **`Commits`**(커밋 이력) 클릭 → 문제가 생기기 직전 커밋 제목 클릭 → 우측 상단 **`Browse files`**로 정상 파일 확인 (또는 보관해 둔 직전 배포 ZIP 재업로드)
- **실제 파일명**: 공개 저장소 `index.html`, `conference.json`, `.nojekyll`
- **변경 예시 (원인별 즉시 복구)**:
  1. **사이트 전체가 404 Not Found**: 저장소 최상위에 `index.html`이 있는지 확인(폴더째 올려 `dist/index.html`이 되었으면 최상위로 다시 업로드) 및 `Settings → Pages` 브랜치가 `main` / `/ (root)`인지 확인.
  2. **내용이 빈 화면이거나 깨짐**: 보관 중인 직전 정상 `배포용 ZIP` 압축을 풀어 `Add file → Upload files`로 전체 덮어쓰기 후 **`Commit changes`** 클릭.
  3. **Git CLI 사용 시 직전 커밋으로 안전 되돌리기**:
     ```bash
     git revert HEAD --no-edit
     ```
- **성공 화면**: `Actions` 배포 완료(최대 10분) 후 공개 주소가 직전 정상 화면으로 복원됩니다.
- **실패 시 복구법**:
  - 만약 평문 개인 연락처나 비공개 문서를 실수로 공개 저장소에 올렸다면 단순 덮어쓰기만으로는 과거 `Commits` 이력에 남습니다. 즉시 `Settings → Danger Zone → Change repository visibility`에서 저장소를 비공개로 내리거나 해당 저장소를 삭제하고 깨끗한 `dist/<슬러그>/` 파일만으로 새 저장소를 만드세요(`docs/security.md` 참고).

## 11. 종료·보관·다음 연도 복제

행사가 끝난 뒤 증빙용 아카이브로 안전하게 보관하고, 다음 해 행사를 실수 없이 새로 시작하는 방법입니다.

- **클릭 위치**:
  - **종료·보관**: `conference.json`에서 `"registration": { "status": "closed" }` 확인 및 발표자 동의가 완료된 발표자료(`slides`), 초록집(`abstract_book`), 확정 포스터(`published_poster`)만 추가 빌드해 게시 유지(연구재단 등 결과보고 증빙 주소 보존)
  - **다음 연도 복제**: 보관해 둔 **내부 원본 폴더(`sites/ntc2027/`)**를 새 연도 이름으로 복제한 뒤 옛 연도 고유값을 초기화
- **실제 파일명**: `sites/ntc2028/conference.json`
- **변경 예시**:
  ```bash
  python3 scripts/new_site.py ntc2028 --from sites/ntc2027
  ```
  복제 직후 `sites/ntc2028/conference.json`에서 반드시 초기화·교체할 5가지 항목:
  1. `"slug": "ntc2028"` 및 `"site_url": "https://<계정>.github.io/ntc2028/"`
  2. `"title"`, `"dates"`, `"venue"`, `"updated"`
  3. `"registration.form_url"` 또는 `"registration.endpoint"` (작년 신청 시트로 접수가 섞이지 않도록 일단 `""`로 비움!)
  4. `"participants": []` 및 `"poster.qr_verified_hash": ""`
  5. `"notices": []`, `"speakers": []`, `"program": []`
- **성공 화면**: 작년 홈페이지(`.../ntc2027/`)는 종료 안내와 함께 기록 아카이브로 그대로 유지되고, 새 연도 홈페이지(`.../ntc2028/`)는 별도 저장소에서 작년 참가자·작년 신청 링크 혼입 없이 깨끗하게 시작됩니다.
- **실패 시 복구법**:
  - 작년 저장소에 새 연도 파일을 덮어쓰면 작년 증빙 주소가 사라집니다. 매년 새 저장소(`ntc2028`)를 새로 만들고 작년 저장소는 읽기 전용으로 남겨 두세요.

## 12. 운영 점검표 및 인수인계 대장

### 복사해서 쓰는 내부 운영대장

아래 표는 공개 저장소가 아닌 학과·연구실 내부 업무 폴더에 원본 `conference.json`과 함께 보관하세요.

| 항목 | 기록 내용 예시 |
|---|---|
| 행사명 / 슬러그 | 정기 정수론 학회 2027 (`ntc2027`) |
| 공개 홈페이지 주소 | `https://<계정>.github.io/NTC2027/` |
| GitHub 저장소 / 관리 계정 | `https://github.com/<계정>/NTC2027` (담당자 인수인계 확인) |
| 내부 원본 보관 위치 | 학과 공유 드라이브 `2027_정수론학회/internal/conference.json` |
| 등록 응답 시트 / Apps Script | 구글 시트 문서 이름 및 소유 공용 계정 |
| 대표 사진 권리 상태 | `review_pending`(로컬 검토용, 공개본은 활자 대체본 게시) 또는 `approved`(허가 근거 기록) |

### 게시 직전 최종 확인표

- [ ] `python3 scripts/validate.py` 검사 결과 **오류 0건**인가?
- [ ] 공개 배포 폴더(`dist/<슬러그>/`) 안에 `.nojekyll`, `index.html`, 공개용 `conference.json`이 모두 들어 있는가?
- [ ] 권리 미확인(`review_pending`) 사진이나 동의받지 않은 연사 사진이 공개 폴더에서 제외되었는가?
- [ ] 등록 주소에 편집용(`/edit`) 관리자 링크가 아닌 응답자용 공개 주소가 들어갔는가?
- [ ] 데스크톱(`1440px`)과 휴대폰(`390px`)에서 행사명·사전행사/본행사 시각·강의실·주소 복사·한영 전환이 정상 동작하는가?
- [ ] A2 포스터 PDF의 QR 코드를 실제 카메라로 읽었을 때 `site_url`과 일치하며 사람이 읽을 주소가 함께 적혀 있는가?


## 12. 화면 움직임 제어 · 6초 홍보 포스터 · 현장 인쇄물(현수막·배너) 운영 (v4.1)

홈페이지·A2 포스터와 동일한 디자인 정체성(서체·강조색·창/사선 벡터 모티프)을 이어받아 첫 화면 연결 움직임, 이메일/홍보용 6초 GIF·MP4, 강연장 무대 현수막·건물 입구 환영 현수막·복도 세로 배너를 일관되게 제작하고 관리합니다.

### 12-1. 화면 효과 끄기, 공개본 정지본 복구, 사진 교체 후 재검수 및 GIF 용량 줄이기

- **클릭 위치**: 웹 편집기 **3. 샘플 디자인 선택**(또는 전체 편집 **디자인** 탭) → **편집 디자인 3.0 구성 선택** 상자 하단 **첫 화면 연결 움직임**에서 **움직임 없음 (정지본 비교)** 클릭 → 우측 상단 **배포용 ZIP 받기** 클릭. (방문자가 직접 화면 상단 메뉴의 **움직임 끄기** 버튼을 누르거나 운영체제 접근성 설정에서 `동작 줄이기`를 켜면 운영자 설정과 무관하게 즉시 정지 상태로 표시됩니다.)
- **실제 파일명**: `conference.json` (`motion.mode`), `dist/ntc2027/index.html`, `dist/ntc2027/motion/motion-ntc2027-ko-typo-600x750-email.gif`
- **변경 예시 (정지본 복구 및 로컬 CLI 모션 포스터 재생성)**:
  ```json
  "motion": {
    "version": 1,
    "mode": "off",
    "fallback": "static"
  }
  ```
  ```sh
  python3 scripts/make_motion_poster.py sites/example-2027 --out dist/example-2027-motion --lang ko --photo-mode typographic
  ```
- **사진 교체 후 재검수 및 GIF 용량 줄이기**: 대표 사진이나 일정·강의실을 바꾼 뒤에는 웹·A2 포스터·공유 이미지(`og-image.png`)·6초 GIF·MP4를 모두 다시 생성해 첫 프레임(0초)과 마지막 프레임(6초)에 이전 날짜나 옛 호실이 한 프레임이라도 남지 않았는지 확인합니다. 이메일용 GIF는 `600×750` 기준 3MB 이내로 자동 최적화되며, 사진 디테일이 많아 용량을 더 줄여야 할 때는 `--photo-mode typographic`(순수 활자·벡터 모티프판, 약 0.16MB)을 사용하거나 정지 포스터 PNG와 영상 링크로 대체합니다.
- **성공 화면**: 미리보기 상단 메뉴에서 움직임이 즉시 멈추고 첫 페인트부터 제목·일시·장소가 100% 선명하게 고정되며, GIF 파일을 열었을 때 1회 재생 후 마지막 완성 포스터 장면에서 멈춥니다.

### 12-2. 현장 인쇄물(무대 현수막 · 입구 환영 현수막 · 복도 세로 배너) 교정본 제작 및 발주 사고 방지

- **클릭 위치**: 웹 편집기 **4. 결과물·배포** 하단 **현장 인쇄물 바로 만들기**(또는 전체 편집 **⑩ 현장 인쇄물** 탭) → `1. 설치 장소 및 매체`(무대 / 입구 / 복도 등록처 / 복도 강연장) 선택 → 실측 전이면 `2. 완성 폭·높이 실측 여부`에서 **모름 (시험용 예시 치수로 교정본 먼저 만들기)** 선택, 실측 후에는 **실측 치수 직접 입력**에서 `600cm`, `90cm` 또는 `6m`, `0.9m` 입력 → **교정본 만들기 · 사전검증 실행** 클릭.
- **실제 파일명**:
  - 교정본(검토 전용 · 공개 웹 폴더 외부에 분리 보관): `stage-01_front_6000x900mm_scale-1-10_r02_PROOF.pdf`, `entrance-01_front_4000x900mm_scale-1-10_r02_PROOF.pdf`, `corridor-reg-01_front_600x1800mm_scale-1-5_r02_PROOF.pdf`, `corridor-hall-01_front_600x1800mm_scale-1-5_r02_PROOF.pdf`
  - 치수·가림 안내도: `guides/stage-01_occlusion_dimension_GUIDE.png`
  - 실측·업체 규격·4종 승인 완료 시에만 별도 생성되는 발주 원고: `production/stage-01_front_6000x900mm_scale-1-10_r03_PRODUCTION.pdf` 및 `production/VENDOR_ORDER_SHEET.md`
- **실측값 입력 및 CLI 실행 예시 (zsh 호환)**:
  ```sh
  python3 scripts/make_signage.py sites/example-2027 --out dist/example-2027-onsite-signage --rev 1
  ```
- **교정본에서 반드시 확인할 5가지**:
  1. **무대 현수막**: 연단(약 1.18m)과 단체사진 서 있는 참석자 머리선, 우측 보조 빔스크린 가림 영역 위로 공식 행사명과 연도(`2027`)가 온전히 남는지, 중앙 세로(4:5) 단체사진 크롭 시 연도가 잘리지 않는지 확인합니다.
  2. **건물 입구 환영 현수막**: `'환영합니다'`가 공식 행사명보다 작게 억제되어 있고, 실제 찾아갈 건물·층·호실(`129동 101호`)과 등록처 위치가 명확히 분리되어 있는지 확인합니다.
  3. **복도 세로 안내 배너**: 등록처 안내 배너와 강연장 안내 배너의 고유 번호·화살표 방향이 실제 담당자가 서서 보는 방향과 일치하는지(양면 배너의 앞·뒷면 화살표를 임의로 자동 반전하지 않음), 하단 거치대 가림 구간(약 240mm)이 비어 있는지 확인합니다.
  4. **축척·도련·유효 해상도 삼중 대조**: 예컨대 완성 크기 `6000×900mm`, 업체 축척 `1:10`, 사방 도련 `30mm`일 때 문서 완성선(`TrimBox`)이 `600×90mm`, 도련 포함 크기(`MediaBox`)가 `606×96mm`인지 대조합니다. `2048px` 사진을 `6000mm` 전폭으로 쓰면 약 `8.7 PPI`에 불과하므로 억지 업스케일 대신 공통 원근 창·사선 벡터 모티프를 사용합니다.
  5. **시거리 축소 인쇄 시험**: `6m` 폭 현수막을 `12m` 거리에서 읽는 시야각은 폭 `30cm` 축소 인쇄본을 약 `60cm` 거리에서 보는 조건과 대응합니다(인쇄 대화상자에서 `페이지에 맞춤`을 끄고 자로 폭을 확인합니다).
- **강의실·규격 수정 후 재승인 및 잘못된 구버전 회수 절차**:
  - 행사명, 날짜, 강의실(예: `101호` → `201호`), 로고, 치수, 화살표 방향 중 하나라도 바뀌면 이전 승인 해시(`approvedHash`)가 **자동으로 무효화**되며 `production/` 발주 폴더에서 구버전이 즉시 제외됩니다.
  - 담당자는 ① 기존에 공유 폴더나 메일 초안에 넣어 둔 구버전 PDF 파일명에 `폐기_발주금지_` 접두어를 붙여 격리하고, ② 이미 인쇄소에 전달했거나 출력이 끝난 품목은 경고창의 `[재출력 확인 필요]` 알림에 따라 재출력 또는 현장 수정 스티커 부착 여부를 결정한 뒤(웹페이지 수정만으로 현장 안내 변경이 완료된 것으로 간주하지 않음), ③ 최신 교정본(`r02`, `r03` 등 수정 번호 증가)을 다시 검수해 `approvedHash`를 갱신 승인합니다.
  - **다음 해 행사 복제 주의**: 다음 연도 행사를 복제할 때 디자인 계열과 모티프는 이어받을 수 있으나, 현장 실측값(`sizeSource`)·복도 화살표 방향(`direction`)·현장 게시 허가·업체 승인 상태(`approval`)는 자동 승계되지 않고 모두 초기화(`example` / `false`)됩니다.

### 12-3. 제작 업체 사양 확인용 표준 문의 문안 (복사용)

> 학회 현수막 제작을 준비하고 있습니다. 첨부 예정인 설치 위치별 완성 크기와 수량을 기준으로 권장 소재, 후가공 방식, 실제 인쇄 가능 영역, 사방 여백과 도련, 원고 축척, 최소 해상도와 선 굵기, 색상 프로파일, 글꼴 처리, 파일 형식, 교정 방법을 알려 주십시오. 가능하면 해당 규격의 원고 틀도 부탁드립니다. 현재는 제작 사양 확인 단계이며 발주 확정은 별도로 안내드리겠습니다.


## 13. 사진 없이 주제 일러스트로 시작·교체·복원·무과금 재출력 (v4.2)

실사진이 없거나 장소 사진이 학회 주제를 설명하지 못할 때, 학회 제목·개최 취지·세션/부 제목·발표 초록의 핵심 사물과 관계를 분석해 **순수 편집 가능 벡터(SVG) 대표 일러스트**와 **세션 ID 귀속 맞춤형 픽토그램(24×24 표준판 + 16px 뭉침 방지 전용판)**을 비용 없이(`$0.00`) 생성·관리합니다.

### 13-1. 사진 없이 시작하기

- **클릭 위치**: 웹 편집기 **3. 디자인 선택 → 편집 디자인 3.0 구성 선택 → v4.2 시각 제작 방식**에서 **사진 없이 주제 그림 제작** 클릭 (세부 시간표에서 주제 세션 구분 행은 `구분`을 **주제 세션 표제 (픽토그램 자동 연결)** 또는 **부(Part) 표제**로 선택).
- **실제 파일명**: `conference.json` (`editorial_design.visual_mode`), `assets/illustrations/hero-topic.svg`, `assets/illustrations/picto-*.svg`, `assets/illustrations/illustration_manifest.json`
- **변경 예시 (사진 폴더와 API 키 없이 즉시 제작)**:
  ```json
  "web_style": "editorial",
  "hero": { "image": "" },
  "editorial_design": {
    "visual_mode": "illustration",
    "composition": "illustrated-plate",
    "session_pictograms": true
  }
  ```
  ```sh
  python3 scripts/topic_illustration.py sites/example-2027 --mode build
  python3 scripts/build.py sites/example-2027 --deploy dist/example-2027
  ```
- **성공 화면**: 사진 폴더가 있어도 래스터 사진을 불러오지 않으며, 빈 이미지 상자나 무관한 대학 사진 없이 학회 주제에 맞춘 순수 벡터 대표 도판과 주제 세션별 픽토그램(개회·휴식·식사·폐회 제외)이 홈페이지·A2 포스터·무대 현수막·6초 GIF/MP4에 일관되게 반영됩니다.
- **실패 시 복구법**:
  - 대표 그림과 세션 표식을 모두 생략한 순수 텍스트 조판이 필요하면 **활자 중심**(`"visual_mode": "typographic"`)을 선택해 즉시 전환합니다.

### 13-2. 그림 한 개만 교체하기 (외부 제작 SVG 가져오기 및 단일 재생성)

- **클릭 위치**: 웹 편집기 **3. 디자인 선택 → v4.2 시각 제작 방식**에서 **내 SVG 파일로 교체** 클릭(또는 **한국어 생성 문안 복사 ($0.00)**로 개인정보가 제거된 문안을 복사해 외부 도구에서 벡터 제작 후 업로드, 특정 항목만 다시 그릴 때는 **대표 그림만 다시 만들기 ($0.00)** 클릭).
- **실제 파일명**: `assets/illustrations/hero-topic.svg` 또는 `assets/illustrations/picto-세션ID-24.svg`, `assets/illustrations/safe-zone-guide.svg`
- **변경 예시 (특정 세션 픽토그램 1개만 교체 또는 재생성)**:
  ```sh
  python3 scripts/topic_illustration.py sites/example-2027 --mode replace --target hero --file custom-hero.svg
  python3 scripts/topic_illustration.py sites/example-2027 --mode regenerate-one --target session:sess-01
  ```
- **성공 화면**: 지정한 그림 1개만 살균 검증(`<script>`, `on*` 이벤트, 원격 주소, 비트맵 `<image>` 위장 차단)과 제목 안전 영역 가이드를 거쳐 교체되며, 나머지 고정된 대표 그림과 다른 세션 픽토그램의 SHA-256 해시는 그대로 유지됩니다.
- **실패 시 복구법**:
  - 가져온 SVG 안에 비트맵(`<image>`)이 들어 있으면 순수 벡터 원본 보호를 위해 교체가 거부됩니다. 벡터 경로(`<path>`, `<circle>` 등)로 저장한 SVG를 다시 지정하세요.

### 13-3. 승인본 복원하기

- **클릭 위치**: 웹 편집기 **3. 디자인 선택 → v4.2 시각 제작 방식 → 이전 버전 복원** 클릭.
- **실제 파일명**: `conference.json` (`_illustration_ledger.assets`), `assets/illustrations/hero-topic.svg`
- **변경 예시 (직전 승인 원본 즉시 복원)**:
  ```sh
  python3 scripts/topic_illustration.py sites/example-2027 --mode restore --target hero
  python3 scripts/build.py sites/example-2027 --deploy dist/example-2027
  ```
- **성공 화면**: 교체하거나 다시 만든 그림이 마음에 들지 않을 때 보관된 직전 승인 SVG와 원래 해시로 즉시 되돌아가며, 작업 중 파일이 실수로 삭제되어도 승인 백업본에서 자동 복구됩니다.
- **실패 시 복구법**:
  - 복원 이력이 비어 있을 때는 `git checkout -- sites/example-2027/conference.json`으로 커밋된 승인 원고를 되돌린 뒤 다시 빌드합니다.

### 13-4. 비용 없이 재출력하기 ($0.00 무과금 문구·시간 수정 및 전 매체 재출력)

- **클릭 위치**: 웹 편집기 **2. 일정·연사**에서 연사명·발표 시각·강의실을 수정한 뒤 **4. 결과물·배포**에서 **배포용 ZIP 받기**, **인쇄용 포스터 만들기**, **현장 인쇄물 바로 만들기** 클릭.
- **실제 파일명**: `dist/example-2027/index.html`, `poster-A2.pdf`, `stage-01_front_6000x900mm_scale-1-10_r01_PROOF.pdf`, `motion-example-2027-ko-typo-600x750-email.gif`
- **변경 예시 (유료 API 호출 0회로 전 매체 일괄 재출력)**:
  ```sh
  python3 scripts/build.py sites/example-2027 --deploy dist/example-2027
  python3 scripts/make_poster.py sites/example-2027 --layout editorial --size A2 --lang both
  python3 scripts/make_signage.py sites/example-2027 --out dist/example-2027-signage --rev 1
  python3 scripts/make_motion_poster.py sites/example-2027 --out dist/example-2027-motion --lang ko --photo-mode typographic
  ```
- **성공 화면**: 연사명이나 발표 시각을 고쳐도 승인·고정된 SVG 원화는 단 1바이트도 다시 생성되지 않고(해시 불변, API 호출 `0회`, 비용 `$0.00`), 홈페이지·A2 포스터·무대 현수막·6초 홍보 영상/GIF의 글자만 최신 원고로 정확히 갱신됩니다.
- **실패 시 복구법**:
  - 선택형 이미지 API 미리보기(`python3 scripts/topic_illustration.py sites/example-2027 --mode api-preview`)는 전송 예정 문안과 예산 상한만 점검하며 키가 없거나 허용하지 않으면 절대 외부로 요청을 보내지 않습니다.


## 14. v4.3 대표 원화 생애주기 및 실제 브라우저 검수·승인 분리

- **4종 대표 원화 방식**: `승인 원화 사용`(`approved_original`), `새 그림 제작`(`create_new` — 핵심 동작·대상·도구·공간·재질·빛 추출 및 두 방향 제안), `직접 가져오기`(`import_custom`), `활자 중심`(`typographic`).
- **단순 SVG 대표 그림 대체 폐기**: 이미지 모델이 없거나 생성이 실패할 때 인물·우주·풍경을 단순 도형 SVG로 대체하지 않으며, 기존 승인 원화를 보존하거나 완성형 활자 중심 표지로 전환하고 `원화 미확보`로 기록합니다.
- **현수막 확대 해상도 대조**: `python3 scripts/artwork_lifecycle.py sites/<slug> --mode banner-dpi` 로 실제 크롭 화소와 인쇄소 권장 PPI를 비교하고, 미달 시 대표 선과 색면만 벡터로 재조판합니다.
- **승인 분리 원칙**: 기술 검사 통과와 별개로, 운영자(사용자)가 최종 확인하기 전까지 디자인 승인 상태는 항상 `대기`(`pending`)로 유지합니다.


## 15. 스튜디오 ⑤ 홈페이지 공개·운영 초보자 10단계 · 버전 식별자 · 복구·인계 (2026-12 통합판)

터미널이나 토큰 없이 웹 스튜디오의 **⑤ 홈페이지 공개·운영** 화면(전체 편집의 **배포** 탭과 동일)만 따라 행사 전용 GitHub 저장소를 만들고 실제 참가자 홈페이지를 공개·수정·복구·인수인계하는 표준 절차입니다.

- **왼쪽 4가지 작업 모드**: **`처음 공개`** · **`기존 홈페이지 수정`** · **`문제 해결`** · **`행사 종료·인계`**
- **오른쪽 3가지 전환 화면**: **`공개될 화면`**(실제 공개본 미리보기) · **`GitHub 따라하기`**(안내 예시 카드와 클릭 위치) · **`게시 결과`**(버전 대조·시크릿 창 점검·QR 공유)
- **잘못된 완료 판정 방지**: 주소 입력칸에 글자를 적거나 새 탭을 열었다는 사실만으로 게시 완료로 표시하지 않으며, 임시 입력값과 확정된 `site_url`을 분리합니다.

### 15-1. 처음 공개하는 초보자 10단계 (예시: 조직 `example-lab`, 저장소 `spring-2027`)

| 순서 | 스튜디오 제공 기능 | GitHub 및 브라우저에서 할 일과 확인 기준 |
|---|---|---|
| 1. 계정 준비 | `GitHub 가입`, `로그인`, `저장소 만들기` 새 탭 버튼 | 본인 개인 계정으로 로그인·이메일 인증 후 소속 학회·부서 조직(`Organization`)의 저장소 생성·관리 권한을 확인합니다(비밀번호·토큰은 스튜디오에 입력하지 않음). |
| 2. 저장소 만들기 | 짧은 영문 저장소 이름 제안·`이름 복사`, `기존 저장소 연결` 전환 | `New repository`에서 **Owner**를 개인이 아닌 기관 조직(`example-lab`)으로 고르고 **Repository name**(`spring-2027`), 공개 허용 행사만 **Public**, 처음이면 **Add README**를 켠 뒤 **Create repository**를 누릅니다(비공개 행사는 여기서 공개 경로를 중단). |
| 3. 대상 확인 | `저장소 주소 붙여넣기` URL 파서 검증 및 `저장소 열기 / 파일 업로드 위치 / Pages 설정 / Actions 열기` 링크 자동 생성 | `https://github.com/example-lab/spring-2027` 주소를 붙여 넣어 소유자·저장소·기본 브랜치(`main`)를 확인합니다(`songh2/conference-site` 도구 저장소나 다른 행사 저장소 덮어쓰기 자동 차단). |
| 4. 공개 주소와 파일 준비 | 관리 주소(`github.com`)와 참가자용 예상 공개 주소(`https://example-lab.github.io/spring-2027/`, 대표 저장소 `<owner>.github.io`는 루트 주소, 기존 사용자 도메인 보존) 분리 표시 | `공개될 화면`에서 공개 승인되지 않은 후보 이미지가 제외되었는지, 행사명·연락처가 맞는지 확인하고 **`홈페이지 게시용 ZIP 받기`**를 누릅니다(공개 저장소에 올리는 즉시 Pages 설정 전에도 타인이 파일을 볼 수 있으므로 내부 인계용 ZIP은 절대 올리지 마세요). |
| 5. 압축 풀기 | Mac(`Finder 더블클릭` / 숨김 파일 `Command+Shift+.`) · Windows(`우클릭 → 모두 추출` / `보기 → 숨긴 항목`) 안내 전환 및 `압축을 푼 폴더 검사` | 압축을 푼 폴더를 열었을 때 최상위에 `index.html`, `conference.json`, `.nojekyll`, `README.md`, `assets/`가 바로 보여야 합니다(ZIP 파일 자체나 바깥 상위 폴더째 올리지 않음). |
| 6. 파일 올리기 | `파일 업로드 위치 열기`, `커밋 문구 복사`, 파일당 `25 MiB` 초과·한 번에 `100개` 초과 자동 구분 점검 | GitHub 저장소 `Add file → Upload files`(빈 저장소는 `uploading an existing file`)에 폴더 안 파일과 `assets` 폴더를 함께 끌어넣고 **`Commit changes`**를 누릅니다(`100개` 초과 시 상대경로를 유지해 묶음별 분할 업로드 안내 제공, `.nojekyll` 누락 시 `Add file → Create new file`로 복구). |
| 7. 홈페이지 켜기 | `이 행사 Pages 설정 열기` 및 선택값 안내 | `Settings → Pages → Build and deployment → Source`에서 **`Deploy from a branch`**, 업로드 브랜치(**`main`**)와 **`/(root)`**를 고르고 **`Save`**를 누릅니다(기존 Actions 배포나 `/docs` 방식 저장소는 임의 변경 금지). |
| 8. 배포 확인 | `배포 기록(Actions) 열기`, `공개 주소 붙여넣기`, `게시된 사이트 열기` | `Actions`에서 최신 Pages 작업 완료를 확인하고(반영에 최대 10분 소요 가능) `Settings → Pages → Visit site`로 열린 실제 주소를 복사해 스튜디오에 붙여 넣습니다. |
| 9. 참가자 화면 확인 | 공개 버전 식별자(`conf-site-version`, 예: `v1-0bc442f294`) 일치 대조(CORS 차단 시 화면 하단 버전 직접 대조 경로 제공)와 사람 점검표 분리 | 시크릿(로그아웃) 창과 휴대폰에서 행사명·날짜·장소·세션·이미지·PDF·신청 링크·한영 전환을 직접 확인합니다(실제 참가 신청 전송 금지). 확인 상태는 `준비 중 / 업로드 사용자 확인 / 배포 대기 / 실제 접속 확인 / 최신 버전 확인 / 사용자 점검 완료 / 재배포 필요 / 확인 불가` 8단계로 구분됩니다. |
| 10. 공유 및 보관 | `참가자용 주소 복사`, `QR 확인·저장`, `공지 문구 복사`, `관리 화면 열기`, `수정용 백업 받기` | 휴대폰 카메라로 QR을 스캔해 같은 행사가 열리는지 확인한 뒤 참가자용 공개 주소만 공유합니다(실제 주소가 달라졌다면 `site_url`을 갱신하고 홈페이지·포스터·QR을 다시 생성해 재배포). |

### 15-2. 기존 홈페이지 수정(301호 → 302호 실습) · 잔여 파일 정리 · 장애 복구 · 종료·인수인계

1. **기존 홈페이지 수정 실습 (`301호 → 302호`)**:
   - 보관해 둔 내부 원본(`internal/conference.json`)을 불러오고 현재 공개본은 `GitHub Code → Download ZIP`으로 백업합니다.
   - 강의실을 `301호`에서 `302호`로 수정하면 스튜디오가 **`공개된 이전 버전`**과 **`수정 중인 새 버전`**을 구분해 **`재배포 필요`** 상태로 전환합니다.
   - 새 게시용 ZIP을 받아 같은 저장소·같은 경로에 업로드하면(이미 켜진 Pages는 다시 설정할 필요 없음) 새 버전 식별자로 갱신됩니다.
2. **교체 후 남은 파일 정리 (`compute_removed_github_files`)**:
   - 대표 이미지 A를 B로 교체해 덮어쓰기 업로드만 하면 저장소 `assets/` 안에 예전 A 파일이 남습니다. 스튜디오가 분리해 주는 **삭제 후보(`assets/...`)**만 복구본 확인 후 삭제하고, `CNAME`·`.nojekyll`·소유 불명확 파일은 보호합니다.
3. **6대 증상별 즉시 해결표 (`문제 해결` 탭)**:
   - `Settings 또는 Pages가 보이지 않음` (권한·조직 정책 확인, 임의 Public 전환 금지) · `브랜치가 없음` (첫 커밋 여부 확인) · `404 또는 README만 보임` (최상위 `index.html`·폴더 중첩·브랜치 대조) · `사진·자료만 깨짐` (`assets/` 상대경로·대소문자·공개 승인 확인) · `예전 내용이 보임` (버전 번호 대조 후 시크릿 창 재확인) · `등록이 작동하지 않음` (정적 사이트 공개와 외부 설문/Apps Script 접수 연동 별도 점검).
   - 민감자료가 잘못 올라갔다면 Pages 중단만으로 저장소나 과거 커밋 기록에서 사라지지 않으므로 즉시 공개 중단·공유 중지·비밀키 폐기/교체·커밋 이력 정리를 수행합니다.
4. **행사 종료(`Unpublish site`)와 담당자 인수인계 카드**:
   - 종료 후 **`자료 보존`** / **`신청 종료 및 자료 공개`** / **`홈페이지 게시 중단`**(`Settings → Pages → 게시 주소 옆 메뉴(⋯) → Unpublish site`, 저장소 삭제와 다르며 후속 푸시 시 재게시될 수 있음)을 구분합니다.
   - **인수인계 카드**에는 행사명, 공개·관리 주소, 소유자(조직), 담당 역할, 브랜치·폴더, 마지막 확인 버전·시각, 비공개 백업 위치만 기록하며 **비밀번호·API 키·세션·토큰은 절대 저장하지 않습니다**. 후임자는 본인 계정 권한으로 저장소에 접근하고 본인 FactChat 키를 새로 연결합니다.
