# 학회 홈페이지 내장 참가 신청 · 뱅큇 조사 · 학회별 관리 설명서 (Cloudflare Workers + D1)

구글 폼(Google Forms)이나 구글 시트(Google Sheets)를 매번 새로 만들고 링크를 연결할 필요 없이, **각 학회 홈페이지 안에서 곧바로 참가 신청과 뱅큇(만찬) 조사를 받고 그 학회 전용 비밀번호로 명단·만찬 집계·접수 마감·엑셀 다운로드·개인정보 영구 파기까지 처리**할 수 있습니다.

## 1. 전체 구조와 보안 격리 원칙

- **학회별 완전 독립 관리 (`event_slug` 격리)**: 하나의 기관용 Cloudflare Worker + D1 서버를 학과나 연구단에서 공용으로 써도, 모든 신청 데이터와 관리자 인증은 학회 고유 식별자(`slug`)와 학회별 고유 솔트(`PBKDF2-SHA256`, 10만 회 해싱)로 완전히 격리됩니다. **학회 A의 관리자 비밀번호로는 학회 B의 명단을 열람·마감·파기할 수 없습니다.**
- **홈페이지 파일에 비밀번호 무저장**: 관리자 비밀번호나 해시는 `conference.json`, `index.html`, 브라우저 저장소, 게시용 ZIP 어디에도 저장되지 않습니다.
- **메모리 전용 관리자 로그인**: 학회 홈페이지의 **`담당자 관리`** 창에서 로그인한 인증 토큰은 브라우저 메모리에만 머물며, 탭이나 창을 닫으면 즉시 자동 로그아웃됩니다.

## 2. 초보 직원의 학회별 사용 순서 (스튜디오 `제작 5`)

1. **`홈페이지 제작 → 5. 참가 신청과 관리`** 단계에서 **`가. 홈페이지 자체 신청 · 뱅큇 조사 · 내장 관리자 (Google 불필요)`**를 선택합니다.
2. **조사 항목 선택**:
   - **뱅큇(만찬) 참석 여부 조사** 및 **식사 제한(채식·할랄·알레르기) 메모** 사용 여부를 체크합니다.
   - 필요에 따라 만찬 선택지(`공식 만찬 참석 / 불참`, `리셉션 + 만찬 / 만찬만 / 불참` 등)와 정원을 지정합니다.
3. **이 학회 전용 공간 개설**:
   - 기관의 Cloudflare Worker 주소(`https://...workers.dev`)를 입력합니다(내 PC 로컬 스튜디오에서 먼저 시험할 때는 **`[내 PC 로컬 시험 서버로 연결]`** 클릭).
   - **이 학회 전용 관리자 비밀번호(8자 이상)**를 정해 입력하고 **`[이 학회 접수 공간 개설 · 옵션 동기화]`** 버튼을 누릅니다.
4. **홈페이지에서 바로 운영**:
   - 공개된 학회 홈페이지의 **`참가 신청`** 구역 하단 **`담당자 관리`** 버튼을 누르거나 주소 뒤에 `?admin`을 붙여 접속합니다.
   - 설정한 학회 비밀번호로 로그인하면 다음 기능을 즉시 사용할 수 있습니다.
     - **실시간 집계**: 유효 신청자 수, 일자별 참석 인원, **뱅큇(만찬) 옵션별 참석 인원 및 식사 제한 명단**
     - **원클릭 마감 / 재오픈**: 홈페이지를 다시 빌드·업로드하지 않아도 **`[지금 바로 접수 마감하기]`** 한 번으로 즉시 접수를 닫거나 다시 열 수 있습니다.
     - **3시트 엑셀(`.xlsx`) 및 CSV 다운로드**: `1_전체신청명단`, `2_뱅큇_일자집계`, `3_명찰인쇄용` 3개 시트가 담긴 표준 엑셀 파일을 원클릭으로 내려받습니다.
     - **개인정보 일괄 영구 파기**: 행사 종료 및 정산이 끝난 뒤 비밀번호 재확인과 `'개인정보영구파기'` 확인 문구를 입력해 해당 학회의 개인정보를 DB에서 영구 삭제하고 **파기 확인서(`.txt`)**를 보관합니다.

## 3. 기관(학과·연구단) 최초 1회 Cloudflare Workers + D1 무료 배포 방법 (약 5분)

기관에서 아래 절차로 무료 서버를 **최초 한 번만** 만들어 주소를 직원들에게 알려 주면, 이후 모든 학회 행사에서 영구적으로 재사용할 수 있습니다.

### 방법 A. Cloudflare 웹 대시보드에서 클릭만으로 만들기 (설치 불필요)

1. Cloudflare 대시보드 로그인 → 왼쪽 메뉴 **Storage & Databases → D1 SQL Database → Create**를 눌러 `conference-reg-db`를 만듭니다.
2. 왼쪽 메뉴 **Compute (Workers) → Workers & Pages → Create → Start with Hello World!**를 눌러 `conference-site-registration` 워커를 만듭니다.
3. 워커의 **Edit code**를 눌러 이 저장소의 `cloudflare-d1-registration/worker.js`(또는 스튜디오 `제작 5`의 **`[worker.js 서버 코드 복사]`** 버튼) 내용을 그대로 붙여넣고 **Deploy**를 누릅니다(최초 요청 시 테이블이 자동으로 생성됩니다).
4. 워커 **Settings → Bindings → Add → D1 database**를 선택하고 Variable name에 **`DB`**, D1 database에 방금 만든 `conference-reg-db`를 연결합니다.
5. 워커 **Settings → Variables and Secrets → Add**에서 Type을 **Secret**, 이름을 **`TOKEN_SIGNING_SECRET`**으로 두고 임의의 긴 문자열(20자 이상)을 저장하면 완료됩니다. 생성된 `https://conference-site-registration.<계정>.workers.dev` 주소를 스튜디오 `제작 5`에 넣어 사용하세요.

### 방법 B. 터미널(Wrangler CLI)로 배포하기

```bash
cd cloudflare-d1-registration
npx wrangler d1 create conference-reg-db
# 출력된 database_id 를 wrangler.toml 에 기입
npx wrangler d1 execute conference-reg-db --remote --file=./schema.sql
npx wrangler secret put TOKEN_SIGNING_SECRET
npx wrangler deploy
```
