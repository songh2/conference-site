# 포크(Fork) 사용자용 독립 실행 및 행사 공개 안내서

원본 저장소(`songh2/conference-site`) 수정 권한이 없는 다른 부서·학회 직원이 **본인 또는 기관의 포크(Fork)**로 도구를 가져와 독립 운영하는 절차입니다.

## 1. Fork 생성 (최초 1회)
1. GitHub에 업무용 계정으로 로그인한 뒤 `https://github.com/songh2/conference-site` 우측 상단 **`Fork`**를 누릅니다.
2. **Owner**(소유자: 학과·연구실 Organization 또는 본인 계정)와 **Repository name**(예: `dept-conference-studio`)을 고르고 **`Create fork`**를 누릅니다.

## 2. 본인 포크에서 로컬 PC로 내려받기
- **초보자 권장(ZIP)**: 본인 포크 화면에서 녹색 **`<> Code`** → **`Download ZIP`**을 눌러 내 PC에 압축을 풉니다.
- **Git 사용자**: `git clone https://github.com/<내-소유자>/<내-포크이름>.git`으로 복제합니다.

## 3. 내 PC에서 독립 실행 및 본인 키 연결
1. Windows는 **`Start-Studio-Windows.cmd`**, Mac은 **`Start-Studio-Mac.command`**를 실행합니다.
2. 포크 설치본은 고유 로컬 프로필(`profile_id`)로 실행되므로 **원 개발자의 초안·계정·키가 전혀 없으며**, 같은 PC에 원본과 포크가 함께 있어도 서로의 FactChat API 키나 프로젝트가 섞이지 않습니다.
3. AI 이미지가 필요하면 상단 **`서울대 FactChat API 키 연결`**에서 본인의 키를 연결합니다.

## 4. 행사 홈페이지 공개는 반드시 ‘별도 행사 저장소’에 올리기
- 포크한 제작 도구 저장소(`<내-소유자>/<내-포크이름>`)는 **제작 프로그램 보관용**입니다. 스튜디오는 원본(`songh2/conference-site`)뿐 아니라 **현재 실행 중인 포크 저장소**에 행사 파일을 잘못 덮어쓰려는 시도를 자동으로 감지해 차단합니다.
- **`홈페이지 제작` (6단계)** 완료 후 **`이어서 GitHub에 공개하기`**로 **`홈페이지 운영` (`GitHub에 올리기`)**에 들어가면:
  1. `운영 2. 저장소 준비`에서 행사 전용 새 저장소(예: `snu-math-org/spring-2027`)를 만듭니다.
  2. `운영 3. 파일 올리기`에서 게시용 ZIP 압축을 푼 파일들을 올립니다(도구가 다른 저장소로 자동 `git push`하지 않으며 사용자가 직접 확인 후 업로드).
  3. `운영 4. Pages 켜기` → `운영 5. 실제 공개 확인`에서 버전 번호(`conf-site-version`) 일치를 확인합니다.
