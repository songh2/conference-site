# 학회 홈페이지 GitHub Pages 운영 매뉴얼

2026년 12월 14일 한국 시간 기준 · Windows와 Mac 공통 · 웹 브라우저로 진행 · 첫 게시부터 인수인계까지

**가장 중요한 원칙**　제작 도구와 행사 홈페이지를 구분하세요. [제작 도구](https://songh2.github.io/conference-site/)에서 홈페이지 파일을 만든 다음, **행사용으로 새로 만든 저장소**에 공개용 파일만 넣습니다. 제작 도구 자체가 들어 있는 songh2/conference-site의 파일이나 Pages 설정은 그대로 둡니다.

> 처음 게시할 때는 1~7장을 따라가세요. 이미 운영 중이면 8장, 잘못 올렸으면 10~11장, 담당자가 바뀌면 12장으로 가세요. 웹 브라우저에서 체크박스를 누르며 보거나 A4로 인쇄하려면 같은 내용의 [`docs/manual-github-pages.html`](./manual-github-pages.html)을 여세요.

## 1. 주소와 담당자를 먼저 정하세요

아래 값은 연습 예시입니다. 실제 소유자와 행사 이름으로 바꾸세요.

|구분|예시|어디에 쓰나요|
|---|---|---|
|소유자|sample-lab|GitHub 개인 계정 또는 학회 조직의 로그인 이름입니다. 표시 이름과 다를 수 있습니다.|
|저장소 이름|geometry-2027|행사 파일을 담는 공간입니다. 영문 소문자·숫자·붙임표 조합을 권합니다.|
|관리 주소|https://github.com/sample-lab/geometry-2027|파일을 올리고 변경 이력을 보는 곳입니다.|
|참가자 주소|https://sample-lab.github.io/geometry-2027/|홈페이지, 안내 공문, 홍보물에 쓰는 주소입니다. 최종값은 Pages 화면에서 복사합니다.|
|신청 주소|기관이 승인한 신청서의 응답자용 링크|참가자가 신청을 제출하는 곳입니다. 관리자 편집 주소와 응답 목록은 비공개입니다.|

[GitHub Pages 기본 주소와 사이트 종류](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)를 기준으로 설명합니다. 기존 도메인을 연결한 조직은 실제 표시 주소가 다를 수 있습니다. 한 행사에 저장소 하나를 권합니다. 매년 새 저장소를 만들면 지난해 포스터의 QR이 올해 페이지로 바뀌는 일을 피할 수 있습니다.

**공개 가능 여부부터 결정하세요.** 무료 개인·조직 플랜의 이 절차는 공개 저장소를 사용합니다. 공개 저장소에 올린 자료는 Pages를 켜기 전부터 볼 수 있습니다. 비공개 저장소를 쓰더라도 사이트 접근 제한이 자동 보장된다고 생각하면 안 됩니다. 비공개 초록, 참석자 전용 자료, 결제 정보는 기관의 권한 관리 시스템에 두세요. [Pages 생성 조건](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) · [사용 제한](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## 2. 계정과 행사 저장소를 만드세요

1. [GitHub](https://github.com/)를 엽니다. 계정이 있으면 **Sign in**, 없으면 **Sign up**을 선택합니다. 안내에 따라 이메일을 확인하고 로그인합니다. [계정 생성 안내](https://docs.github.com/en/get-started/start-your-journey/creating-an-account-on-github)
2. 여러 해 운영할 학회라면 기존 학회 조직이 있는지 확인하세요. 조직 이름이 소유자 선택 목록에 없다면 조직 관리자에게 저장소 생성 또는 권한 부여를 요청하세요. 개인 비밀번호를 여러 명이 돌려 쓰지 않습니다.
3. [새 저장소 만들기](https://github.com/new)를 엽니다. **Owner**가 학회 조직 또는 의도한 본인 계정인지 확인합니다. **Repository name**에 예를 들어 geometry-2027을 넣습니다. 개인 메모나 전화번호를 설명란에 적지 않습니다.
4. 공개 승인을 받은 행사라면 **Public**을 선택합니다. 처음에는 **Add README**를 켜 두면 파일이 하나 있는 상태로 시작해 다음 메뉴를 찾기 쉽습니다. 템플릿, .gitignore, 라이선스는 이 예시에서 지정할 필요가 없습니다.
5. **Create repository**를 누릅니다. 저장소 상단의 소유자/이름을 다시 읽고 **Code** 탭에서 브랜치 이름을 확인합니다. 이 안내에서는 main을 씁니다. 실제 이름이 다르면 이후에도 그 이름을 사용합니다.
6. 관리 주소를 즐겨찾기에 추가합니다. **Settings**가 안 보이면 상단 탭 오른쪽의 더보기 메뉴와 본인 권한을 확인하세요. 해당 저장소를 관리할 수 있는 사람이 Pages 설정을 맡습니다.

**성공 확인**　행사 저장소의 Code 탭에 README.md가 보입니다. 빈 저장소로 만들었다면 첫 업로드 때 **uploading an existing file** 링크를 이용하면 됩니다. 행사 저장소에서 scripts, template, web 등 제작기 소스 폴더가 보이면 주소부터 다시 확인하세요. [저장소 생성 공식 안내](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)

## 3. 홈페이지를 만들고 참가자 입장에서 확인하세요

1. 관리 화면은 그대로 두고 새 탭에서 [학회 홈페이지 제작 도구](https://songh2.github.io/conference-site/)를 엽니다. 기존 원고가 보이면 먼저 **원본 저장**과 **결과물·배포 → 내부 인수인계용 패키지(ZIP) 받기**를 실행하세요. 초기화하거나 예시를 불러오면 작업 중인 내용이 바뀝니다.
2. **단계별 안내 → 1 기본 정보**에서 행사명, 시작일·종료일, 장소·건물·호실, 주최, 공개 문의처를 원문과 맞춥니다. 영문 이름이 미확정이면 담당자에게 확인합니다. **예시 채워 보기**는 연습용입니다. 실전에는 **빈 양식으로 초기화** 후 입력하세요.
3. 같은 단계의 **사전등록 안내 추가**에서 접수 상태·마감일·등록비·외부 신청 양식 주소를 입력합니다. 처음에는 기관에서 승인받은 외부 신청 링크가 확인하기 쉽습니다. 외부 신청서에서 참가자용 링크를 복사하고 로그아웃 창에서 열어 보세요. 대상이 교외 참가자라면 학교 계정 없이 열려야 합니다. 신청을 받지 않으면 **별도 사전등록 없음**을 고릅니다.
4. **2 일정·연사**에서 날짜별 시간, 강연 제목, 이름과 소속을 맞춥니다. 동의가 확인되지 않은 사진은 처음부터 넣지 마세요. 파일명에도 전화번호·이메일·학번을 쓰지 않습니다.
5. **3 디자인 선택**에서 방금 입력한 제목이 들어간 추천 시안 3종(A 연구의 형태 · B 학술지 표지 · C 현장 중심)을 비교해 고릅니다. 추천 시안 3종과 기본 4탭형은 대표 사진·기관 로고·강조색 변경이 홈페이지에 즉시 반영됩니다(아래 '기존 샘플 7종'을 열면 고정 배색 구조여서 해당 옵션이 감춰지고 전환 버튼이 안내됩니다).
6. 오른쪽 **PC / 휴대폰**과 **새 창**에서 제목 잘림, 날짜, 강연 시간, 지도, 등록 링크를 확인합니다. 한·영 화면을 모두 엽니다. 신청서가 열리는 것과 정상 접수되는 것은 다릅니다. 승인된 테스트용 신청서에서 가상 자료로 제출·접수 결과까지 확인하세요.
7. **4 결과물·배포**에서 누락 오류를 해결합니다. 경고도 각각 읽고 날짜, 주소, 자료 파일을 점검합니다. 상단의 **원본 저장**은 공개 홈페이지를 갱신하지 않습니다.

**내장 접수 양식을 쓰는 경우**　[저장소의 시트 연결 안내](https://github.com/songh2/conference-site/blob/main/docs/manual-google-sheet.md)를 따로 확인하세요. 전체 편집 → 등록에서 실제 양식이 나타나고 시험 제출이 저장되는지 확인합니다. 버튼이 같은 등록 구역으로만 이동한다면 그대로 공개하지 마세요. 작동이 확인된 기본형이나 외부 신청 링크로 바꾸세요.

## 4. 내려받은 파일을 세 종류로 나누세요

컴퓨터에 ‘행사명 → 게시전검토’, ‘행사명 → 내부원본’, ‘행사명 → 이전게시본’ 폴더를 따로 만드세요. 내부원본은 담당자만 접근할 수 있는 장소에 둡니다.

|화면에서 누르는 버튼|내려받는 파일의 예|보관 장소|
|---|---|---|
|홈페이지 게시용 ZIP 받기|geometry-2027-public-homepage.zip|게시전검토에 압축을 풉니다. 검토한 내용물만 공개합니다.|
|내부 인수인계용 패키지(ZIP) 받기|geometry-2027-INTERNAL-HANDOVER-DO-NOT-PUBLISH.zip|내부원본에 보관합니다. 수정에 쓸 자료와 원본이 들어 있습니다.|
|원본 저장|geometry-2027-internal-conference.json|내부원본에 보관합니다. 이 파일만으로 사진·PDF까지 복원되지는 않습니다.|

파일명 앞부분은 행사 설정에 따라 달라집니다. **파일 이름이 conference.json으로 같아도 출처가 중요합니다.** 게시용 ZIP에서 나온 공개 JSON만 올리세요. 내부 ZIP, internal 폴더, HANDOVER.md, ASSET_RIGHTS.json, DO_NOT_PUBLISH_TO_GITHUB.txt, 신청서 응답 파일은 올리지 않습니다.

**압축 풀기**　Windows에서는 게시용 ZIP을 우클릭해 ‘모두 추출’을, Mac에서는 ZIP을 이중 클릭합니다. 날짜별 새 폴더에 풉니다. 이전 행사 폴더 위에 풀면 빼기로 한 파일이 남을 수 있습니다. 압축 해제 후 index.html이 바로 보이는 위치까지 들어갑니다.

|공개 후보|확인할 내용|
|---|---|
|index.html|대소문자까지 일치해야 합니다. 이 파일과 공개 JSON을 같은 게시본에서 가져옵니다.|
|conference.json|메모장이나 텍스트 편집기로 열어 내부 메모, 개인 연락처, 비공개 화상회의 주소, 숨겨야 할 경로가 없는지 봅니다. 저장하지 않고 닫습니다.|
|assets 폴더|하위 폴더까지 열어 모든 사진·PDF·달력 파일을 확인합니다. 첨부가 없으면 폴더가 없을 수 있습니다.|
|.nojekyll|생성된 파일을 유지합니다. Mac Finder에서는 Command+Shift+마침표, Windows 탐색기에서는 보기 메뉴의 숨긴 항목 표시를 확인합니다.|
|README.md|내용을 읽고 공개 가능한 경우에만 넣습니다. 저장소의 기존 안내를 유지하려면 업로드에서 빼도 됩니다.|

> **자동 검사를 통과해도 사진과 첨부 파일을 직접 확인하세요.** 게시용 ZIP 생성기는 공개 허용 필드와 명시적 초상권 동의(`portrait_consent: true`)가 확인된 파일만 새 임시 폴더로 내보내고 내려받기 전에 실제 파일 목록을 보여 주지만, 잘못 연결한 파일이나 문서 내부 개인정보까지 대신 판단할 수는 없습니다. 압축을 푼 새 폴더에서 `assets/` 파일 목록을 직접 열어 확인하고, 의도하지 않은 사진이 보이면 게시를 멈추고 원본 연결을 지운 뒤 다시 내보내세요. 난독화한 이메일도 공개 가능한 업무용 주소만 사용하세요.

이미지의 위치 정보와 PDF의 작성자·주석·숨은 페이지도 확인합니다. 내부 초록집 원본 대신 공개 승인된 PDF를 사용하세요. 공개 전에 압축을 푼 index.html을 열면 기본 모양을 볼 수 있지만 실제 웹 주소에서 링크를 다시 검사해야 합니다.

## 5. GitHub에 올리세요

1. 2장에서 만든 **행사용 저장소**의 Code 탭으로 돌아갑니다. 선택된 브랜치가 main인지 확인합니다. **Add file → Upload files**를 누릅니다.
2. 압축을 푼 폴더 안으로 들어갑니다. index.html, 공개 conference.json, .nojekyll, 필요한 assets 폴더를 한꺼번에 선택해 업로드 영역에 끌어다 놓습니다. ZIP 자체나 바깥 폴더 전체를 올리면 홈페이지 첫 파일을 찾지 못할 수 있습니다. assets 안의 파일을 꺼내 최상위에 흩어 놓지 마세요.
3. 업로드 대기 목록에서 index.html 앞에 다른 폴더 이름이 없는지 확인합니다. 사진은 예를 들어 assets/hero.jpg처럼 보여야 합니다. 잘못 골랐다면 **Commit changes** 전에 목록에서 빼거나 화면을 나가 다시 시작합니다.
4. 변경 설명에 ‘학회 홈페이지 최초 게시’라고 씁니다. 첫 공개이며 직접 반영할 권한이 있다면 **Commit directly to the main branch**에 해당하는 선택지를 고른 뒤 **Commit changes**를 누릅니다. 별도 검토가 필요하거나 main 직접 반영이 막혀 있으면 9장 절차를 사용합니다.
5. **Code**로 돌아와 최상위에 index.html과 conference.json이 나란히 있고, assets를 열면 예상한 파일이 있는지 확인합니다. .nojekyll이 빠졌다면 **Add file → Create new file**에서 이름을 정확히 .nojekyll로 적고 내용은 빈 상태로 저장합니다. 빈 파일 저장이 안 되면 한 줄 바꿈을 넣어 저장하세요.

**업로드 한도**　GitHub 웹 업로드는 파일당 25 MiB, 한 번에 최대 100개입니다. 게시 사이트는 1 GB 이하여야 합니다. 파일이 많으면 검토 브랜치에서 나눠 올리고 마지막에 한 번에 병합하세요. 대용량 영상은 기관 저장소에 두고 공개 링크를 연결하세요. [업로드 공식 안내](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository) · [새 파일 생성](https://docs.github.com/en/repositories/working-with-files/managing-files/creating-new-files) · [Pages 한도](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## 6. GitHub Pages를 켜세요

1. 행사 저장소 상단의 **Settings**를 클릭합니다. 오른쪽 위 프로필의 개인 설정과 구별하세요.
2. 왼쪽 **Code and automation → Pages**를 엽니다. **Build and deployment** 영역에서 **Source → Deploy from a branch**를 고릅니다.
3. **Branch**에서 파일을 올린 브랜치(여기서는 main)를 고릅니다. 폴더는 **/(root)**를 고릅니다. 이 예시에서 index.html이 저장소 최상위에 있기 때문입니다. **Save**를 누릅니다.
4. **Actions** 탭에서 Pages 배포 작업을 확인합니다. 실행 중이면 기다리고, 빨간 실패 표시가 나면 해당 실행 안의 실패 단계를 엽니다. 성공하면 **Settings → Pages → Visit site**를 누릅니다. 반영에는 최대 10분이 걸릴 수 있습니다. 반복해서 파일을 다시 올리기 전에 상태를 보세요.
5. 방문 화면의 실제 https 주소를 복사합니다. **Enforce HTTPS**를 선택할 수 있으면 켜고, 사진과 링크도 https로 열리는지 확인합니다. 별도 도메인이 없다면 Custom domain은 비워 둡니다.

**확인이 안 될 때**　브랜치가 목록에 없으면 첫 커밋이 있는지 봅니다. 설정을 저장했는데 배포가 시작되지 않으면 저장소 관리 권한과 확인된 이메일을 가진 담당자가 게시 브랜치에 변경을 반영했는지, 조직이 Pages를 허용하는지 확인합니다. 원래 별도 Actions 배포를 쓰던 저장소에서는 기존 방식을 바꾸기 전에 관리자와 확인하세요.

[게시 소스 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) · [게시 상태와 반영 시간](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) · [HTTPS 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https)

## 7. 주소를 확정하고 포스터 QR까지 시험하세요

- GitHub에서 로그아웃한 새 창과 휴대폰 이동통신망으로 실제 주소를 엽니다. 행사명과 날짜가 맞는지 확인합니다. GitHub 파일 목록이 나오면 관리 주소를 복사한 것입니다.
- 제작 도구의 **전체 편집 → 기본 정보 → 공개된 홈페이지 주소**에 Visit site로 확인한 주소를 붙여 넣습니다. 이 주소가 달라졌다면 원본과 인수인계 ZIP을 갱신하고 8장 방식으로 다시 게시합니다.
- 프로그램의 첫날·마지막 날, 한·영 전환, 발표자와 초록, 자료 PDF, 달력 파일, 지도와 등록을 차례로 엽니다. 달력에서 일시·시간대·장소를 눈으로 확인합니다.
- 포스터는 주소 확정 후 다시 생성합니다. 홈페이지 안내 QR과 신청 QR을 각각 휴대폰 카메라로 읽습니다. 안내 QR은 홈페이지, 신청 QR은 응답자 화면으로 가야 합니다. 인쇄를 맡기기 전에 종이 시험 출력에서도 확인합니다.
- 마지막으로 다른 담당자 한 명에게 참가자 주소만 보내 열어 보도록 합니다. 점검이 끝나면 게시 날짜, 주소, 변경 내역, Code 탭 최신 커밋 링크, 내부 원본 보관 위치를 기록합니다.

## 8. 내용 수정 실습 · 강의실이 101호에서 203호로 바뀌었을 때

1. **기존 공개본을 보관합니다.** 행사 저장소 → Code 탭 → 녹색 **Code → Download ZIP**을 눌러 이전게시본에 날짜를 붙여 둡니다. 직전 정상 커밋 링크도 복사합니다. [저장소 ZIP 받기](https://docs.github.com/en/repositories/working-with-files/using-files/downloading-source-code-archives)
2. 제작 도구에서 현재 작업을 먼저 백업합니다. **단계별 안내 → 1 기본 정보 → 보관 파일 열기** 또는 **전체 편집 → 시작하기 → 불러오기**에서 해당 행사의 내부 인수인계 ZIP을 선택합니다. 기존 자산이 교체될 수 있으므로 파일을 잘못 고르지 않게 주의합니다.
3. 제목과 사진이 맞는지 확인합니다. 내부 ZIP이 없다면 기존 게시용 ZIP 또는 행사 저장소의 Download ZIP으로 복구를 시도합니다. 이 경우 내부 메모, 원래의 평문 연락처, 빠진 사진은 복구되지 않을 수 있습니다.
4. 기본 정보의 강의실을 203호로 바꿉니다. 영문 안내, 일정별 장소, 교통 안내, 지도, 신청서, PDF·포스터·달력에도 101호가 적혀 있는지 찾습니다. 수정 가능한 원본에서 함께 고칩니다.
5. PC와 휴대폰 미리보기에서 확인하고 **다른 날짜나 버전 이름의 폴더**에 새 내부 ZIP과 게시용 ZIP을 받습니다. 게시용만 새 폴더에 풀어 4장의 검사를 반복합니다.
6. 새 저장소를 만들 필요가 없습니다. 같은 저장소에 5장과 같은 방법으로 새 index.html과 공개 conference.json, 변경된 assets를 함께 올립니다. 같은 경로의 파일을 교체합니다. 설명은 ‘강연장 101호에서 203호로 변경, 한영 안내 및 달력 갱신’처럼 적습니다.
7. **이전 파일은 자동으로 사라지지 않습니다.** 새 ZIP에서 빠진 옛 강의실 지도나 발표 파일은 GitHub에 그대로 남을 수 있습니다. GitHub에서 해당 파일을 열어 더보기 → **Delete file**로 삭제하고 변경을 기록합니다. 관련 파일이 많으면 9장의 같은 브랜치에서 모두 수정한 뒤 병합합니다. [파일 삭제](https://docs.github.com/en/repositories/working-with-files/managing-files/deleting-files-in-a-repository)
8. 기존 Pages 설정은 유지합니다. Actions 성공 후 원래 참가자 주소에서 강력 새로고침을 합니다. Windows에서는 Ctrl+F5, Mac의 Chrome에서는 Command+Shift+R을 사용합니다. 모바일에서도 203호와 새 파일을 확인하세요. 이미 내려받은 포스터나 개인 일정표에는 옛 정보가 남을 수 있으므로 별도 정정 안내가 필요합니다.

**자주 하는 변경**　등록 마감은 전체 편집 → 등록 → 접수 상태에서 **마감**을 선택하고 외부 신청서의 응답 접수도 따로 닫습니다. 마감 연장은 신청서와 홈페이지 날짜·표시 문구·포스터를 함께 바꿉니다. 명시적으로 ‘접수 중’을 선택했다면 날짜만으로 자동 종료된다고 가정하지 마세요. 행사 당일 긴급 수정도 동일한 공개 검사를 거칩니다.

## 9. 두 사람이 검토한 뒤 한 번에 공개하려면

브랜치는 변경 내용을 모아 두는 작업본입니다. Pull request는 작업본을 게시 브랜치에 반영해 달라는 검토 요청입니다. **공개 저장소의 작업 브랜치 파일도 공개됩니다.** 내부 초안 보관에는 쓰지 마세요.

1. 파일 업로드의 마지막 단계에서 **Create a new branch for this commit**을 선택하고 update-venue처럼 이름을 붙입니다. 화면에 따라 **Propose changes** 또는 **Commit changes**로 저장합니다.
2. 여러 번 올리거나 삭제할 때는 Code 탭의 브랜치 선택기에서 방금 만든 update-venue를 선택했는지 매번 확인합니다.
3. **Compare & pull request** 또는 **Pull requests → New pull request**에서 base는 main, compare는 update-venue로 선택합니다. 제목과 변경 이유, 확인한 주소·파일을 적고 **Create pull request**를 누릅니다. 이미 같은 검토 요청이 열려 있으면 기존 요청에 이어서 반영합니다.
4. 검토자는 **Files changed**에서 바뀐 파일·삭제 목록·공개 JSON을 확인합니다. 화면 검토는 제작 도구나 해당 브랜치의 ZIP으로 합니다. 이 매뉴얼의 main 게시 방식에서는 작업 브랜치가 자동으로 별도 미리보기 사이트가 되지 않습니다.
5. 검토 후 권한자가 **Merge pull request → Confirm merge** 또는 허용된 병합 방법을 선택합니다. 버튼이 비활성화되면 필요한 검토나 검사 실패를 먼저 확인합니다. 이후 Actions와 참가자 주소를 점검합니다. [검토 요청 만들기](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-a-pull-request)

## 10. 장애가 났을 때 증상별로 확인하세요

|증상|먼저 할 일|해결되지 않으면|
|---|---|---|
|404 또는 README만 보임|Visit site 주소, 대소문자, main과 /(root), 최상위 index.html을 확인합니다.|Actions 최신 결과를 열고 잘못 올린 바깥 폴더를 정리합니다. [공식 404 점검](https://docs.github.com/en/pages/getting-started-with-github-pages/troubleshooting-404-errors-for-github-pages-sites)|
|사진·PDF만 안 열림|GitHub의 assets 폴더에서 파일명·확장자·대소문자를 비교합니다.|하위 경로에서 /assets/로 시작하면 도메인 루트를 가리킬 수 있습니다. 제작 원본에서 파일을 다시 연결하고 내보냅니다.|
|내용이 예전과 같음|커밋이 게시 브랜치에 들어갔는지, Actions가 끝났는지 확인합니다.|index.html과 공개 JSON이 같은 버전인지 확인하고 비공개 창에서 엽니다.|
|신청이 안 되거나 로그인 요구|응답자 링크·마감 상태·외부인 허용 정책을 확인합니다.|기관 제한은 관리자에게 문의합니다. 신청 완료를 검증하기 전에는 접수 안내를 보류합니다.|
|내부 양식 버튼만 있고 제출이 안 됨|실제 입력칸과 테스트 응답 저장 여부를 확인합니다.|검증된 외부 신청 링크로 전환하거나 작동하는 기본형을 사용합니다.|
|ZIP 불러오기 후 사진이 사라짐|다른 행사 또는 JSON만 불러왔는지 확인합니다.|백업한 내부 ZIP을 열거나 원본 사진을 다시 연결합니다. 복구 전 기존 백업에 덮어쓰지 않습니다.|
|Pages 메뉴가 없음|저장소 설정인지 확인하고 소유자·권한·플랜을 확인합니다.|조직 관리자에게 Pages 허용 여부를 확인합니다. 비공개 자료가 든 저장소를 즉시 Public으로 바꾸지 마세요.|
|파일이 너무 많거나 큼|압축 전 개별 파일 크기와 개수를 봅니다.|PDF·이미지를 줄이고 9장 방식으로 나누어 올립니다.|
|잘못된 버전이 공개됨|개인정보 노출인지 일반 오기인지 구분합니다.|일반 오기는 아래 복구 절차, 노출 의심은 즉시 11장으로 이동합니다.|

**일반 오류 복구**　직전 정상 게시용 ZIP을 새 폴더에 풉니다. GitHub의 Download ZIP이라면 한 겹 더 들어가 index.html이 있는 곳을 찾습니다. 취소하려는 버전에서만 추가된 파일을 목록으로 만듭니다. 정상 파일을 같은 위치에 다시 올리고 불필요해진 파일도 삭제합니다. 변경 이유를 ‘직전 정상본 복원’으로 남깁니다. 배포 성공 후 참가자 주소와 신청 링크를 확인합니다. 내부 편집 원본도 정상본으로 맞춥니다.

검토 요청으로 병합했다면 닫힌 요청의 **Revert**가 보일 때 누르고 생성된 역변경 요청을 검토·병합할 수도 있습니다. 충돌하거나 버튼이 없으면 위의 정상본 복구 방법을 사용합니다. [병합 취소 공식 안내](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/reverting-a-pull-request)

## 11. 내부 원본·연락처·비공개 사진을 잘못 올린 경우

1. 추가 공유를 멈추고 저장소 관리자와 기관 담당자에게 즉시 알립니다. 노출 경로·시간·커밋 링크를 제한된 기록에 남깁니다. 공개 이슈에 개인정보를 다시 적지 않습니다.
2. 신청서 편집 권한이나 API 키·토큰이 노출됐다면 해당 서비스에서 즉시 권한을 회수하거나 키를 폐기·재발급합니다. 홈페이지 파일에서 글자만 지워서는 끝나지 않습니다.
3. 게시 화면을 즉시 내려야 하면 저장소 **Settings → Pages**에서 현재 사이트 옆의 메뉴를 열어 **Unpublish site**를 선택하고 확인합니다. 후속 게시도 멈춥니다. 이 조치는 홈페이지 게시만 중지합니다. 공개 저장소 원본·이력에는 별도 조치가 필요합니다. [게시 중지](https://docs.github.com/en/pages/getting-started-with-github-pages/unpublishing-a-github-pages-site)
4. 관리자와 함께 저장소 접근 제한, 문제 파일 삭제, 과거 커밋·브랜치·포크·캐시의 잔존 범위를 확인합니다. 단순 삭제나 Revert로 과거 공개 기록이 사라지지 않습니다. 이력 재작성은 협업에 영향을 줄 수 있어 담당 관리자와 [GitHub의 민감정보 제거 안내](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)에 따라 진행합니다.
5. 깨끗한 원본에서 다시 생성해 다른 담당자가 공개 JSON과 실제 자산 목록을 대조합니다. 기관의 사고 대응 절차에 따라 재개 여부를 결정하고 홈페이지와 기존 파일 직접 주소를 각각 확인합니다.

## 12. 행사 종료와 다음 담당자 인수인계

- **행사 종료**　신청 접수와 불필요한 외부 링크를 닫습니다. 공개 허락을 받은 발표자료만 남깁니다. 사진·참가자 명단의 공개 기간, 문의처, 자료 링크의 유효기간을 확인합니다.
- **기록 보존**　기존 행사 주소와 저장소 이름은 가능한 한 유지합니다. 다음 해에는 새 저장소를 만들고 원고 사본에서 이전 행사 날짜·연사·접수처·QR·자료를 비웁니다. 기존 동의를 다음 행사에도 자동 적용하지 않습니다.
- **담당자 교체**　학회 조직에는 가능하면 소유자 두 명 이상을 둡니다. 새 담당자 본인 계정으로 행사 저장소, 내부 보관 폴더, 신청서와 응답 자료, 별도 도메인의 관리 권한을 각각 확인한 뒤 이전 담당자의 권한을 정리합니다. [조직 소유권 연속성 안내](https://docs.github.com/en/organizations/managing-peoples-access-to-your-organization-with-roles/maintaining-ownership-continuity-for-your-organization)
- **인수 시험**　새 담당자가 내부 ZIP을 불러와 강의실을 임시 수정하고 미리보기와 새 게시용 ZIP까지만 만듭니다. 실제 홈페이지에 시험 문구를 게시하지 않습니다. 내부 원본과 공개본을 구분할 수 있으면 인계를 마칩니다.

### 복사해서 쓰는 내부 운영대장

|항목|기록할 값|
|---|---|
|행사명과 운영 연도| |
|참가자용 홈페이지 / 관리용 저장소 주소| |
|소유 조직 / 주 담당 / 대체 담당| |
|게시 브랜치와 폴더 / 별도 도메인 관리 주체| |
|최근 정상 게시 일시와 커밋 링크| |
|직전 정상 게시 ZIP / 내부 인수인계 ZIP 보관 위치| |
|신청서 관리 주체 / 마감 일시와 시간대| |
|사진·발표자료 공개 승인 및 재검토 날짜| |
|마지막 휴대폰·QR·신청 시험 결과| |
|다음 점검일 / 남은 일| |

비밀번호·인증 코드·API 키를 이 표에 기록하지 마세요. 운영대장은 내부에 보관합니다.

### 게시 직전 최종 확인표

- [ ] 제작 도구와 행사 저장소의 주소를 구별했다.
- [ ] 내부 ZIP과 직전 정상본을 따로 보관했다.
- [ ] 공개 JSON과 assets의 모든 파일을 확인했다.
- [ ] index.html이 게시 위치의 최상위에 있다.
- [ ] 한·영 행사명, 날짜, 시간대, 강의실과 지도 위치가 맞다.
- [ ] 신청 상태와 외부 신청서 상태가 같고 실제 접수를 시험했다.
- [ ] 로그아웃 창과 휴대폰에서 참가자 주소를 열었다.
- [ ] 안내 QR과 신청 QR을 각각 확인하고 운영대장을 갱신했다.

메뉴와 파일명은 [편집기](https://github.com/songh2/conference-site/blob/main/web/main.js), [입력 항목](https://github.com/songh2/conference-site/blob/main/web/fields.js), [ZIP 처리](https://github.com/songh2/conference-site/blob/main/web/bridge.py), [기존 운영 안내](https://github.com/songh2/conference-site/blob/main/docs/manual-github-pages.md)를 참고했습니다. GitHub 화면의 세부 문구는 언어와 권한에 따라 다를 수 있습니다.

## 부록 · 고급 운영 항목 (기존 검증 안내 보존)

### A. GitHub 웹에서 `conference.json` 및 첨부 자료만 빠르게 갱신할 때
- 가장 안전한 방법은 제작 도구에서 내부 인수인계 ZIP을 열어 고친 뒤 새 **홈페이지 게시용 ZIP**을 받아 올리는 것입니다.
- 부득이하게 GitHub 웹 편집기(연필 아이콘)에서 공개 `conference.json`의 문구만 수정할 때는 따옴표·쉼표 문법이 깨지지 않도록 주의하고, 평문 이메일을 절대 직접 적지 마세요. 이메일 추가가 필요하면 저장소의 `tools/encode-email.html`(또는 `python3 scripts/encode_email.py --slug <slug> 주소`)로 만든 `"email_enc": "v1:..."` 값을 사용합니다.
- 공식 포스터와 초록집을 공개 저장소 `assets/`에 직접 추가해 연결할 때의 키 이름:
  - 홈페이지 하단 공식 포스터 게시: `"published_poster": {"image": "assets/poster.jpg", "pdf": "assets/poster.pdf"}`
  - 프로그램 상단 초록집 PDF 게시: `"abstract_book": {"file": "assets/abstract-book.pdf"}`
  - 파일 경로는 대소문자와 확장자까지 실제 업로드 파일명과 정확히 일치해야 합니다(`Hero.JPG` ≠ `hero.jpg`).

### B. 사용자 도메인(Custom domain) 및 대안 호스팅
- **학교·학회 고유 도메인 연결**: 별도 도메인(예: `symposium2027.example.org` 또는 학과 전산실이 발급한 하위 도메인)을 쓰려면 도메인 관리처(또는 학교 전산 부서)에 `CNAME` 레코드를 등록한 뒤 저장소 **Settings → Pages → Custom domain**에 입력하고 **Enforce HTTPS**를 켭니다. 인쇄 포스터 QR과 공문을 발송하기 전에 주소를 먼저 확정하세요.
- **대안 정적 호스팅**: 기관 정책상 GitHub 접속이 제한되거나 비공개 저장소 기반 배포가 필요한 경우에는 **Cloudflare Pages**(폴더 직접 업로드 지원) 또는 **학교·학과 공식 웹서버**(게시용 ZIP 압축 해제본을 그대로 정적 폴더에 탑재)를 사용할 수 있습니다(`references/hosting.md` 비교 참고).
