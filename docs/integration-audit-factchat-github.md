# 통합 작업지시서 인수 점검 및 공식 규격 대조 기록 (묶음 A)

- **확인 기준일**: 2026년 12월 15일
- **인수 브랜치 및 커밋**: `design/carbon-1-5` @ `f05a5b70e512d3744b8c2879b9445aa36b697acd` (`origin/design/carbon-1-5` 일치, `origin/main` @ `7ff4aac984c302e1f92f4e12ef4ed9ed831eeddd`)
- **작업 트리 초기 상태**: 미커밋 변경 0건 (`git status --short` 빈 출력)

## 1. 기존 시험 실행 결과

| 실행 명령 | 결과 | 비고 |
|---|---|---|
| `python3 scripts/make_web_manifest.py --check` | 통과 (`OK`) | 정적 매니페스트 일치 |
| `python3 scripts/validate.py sites/example-2027` | 통과 (`오류 0건, 경고 7건`) | 예시 사이트 정상 |
| `python3 scripts/audit_field_guides.py` | 통과 (`총 79개 항목, 누락 0건`) | Node 18 환경 호환 래퍼 보강 대상 |
| `python3 scripts/selftest.py` | 통과 (`ALL PASSED`) | 기존 v1~v4.3 및 카본 1~5차 회귀 통과 |
| `node --check web/{guide,main,ai,hero_studio}.js` | 통과 (오류 0건) | macOS Node `v26.14.0` 기준 |

## 2. 구현됨 · 부분 구현 · 누락 현황

| 영역 | 상태 | 확인된 현재 구현과 변경 과제 |
|---|---|---|
| 7종 행사 유형·실시간 40:60 미리보기·갤러리 8장·EXIF 제거 업로드·Folio 3종 | **구현됨** | `web/event_types.js`, `web/gallery_store.js`, `web/hero_studio.js`, `scripts/editorial_engine.py` 정상 동작. 그대로 재사용·보존 |
| 공개 배포 화이트리스트·이메일 난독화·내부 인수인계 ZIP 분리 | **구현됨** | `scripts/preflight.py` (`audit_public_zip`, `make_handover_zip`, `compute_removed_github_files`) 동작. 공개 버전 식별값(`conf-site-version`) 및 키 잔존 감사 추가 필요 |
| 첫 화면 업무용 계정(Google·GitHub 조직) 및 FactChat 키 준비 안내 2종 | **누락** | 현재 첫 화면은 행사 유형 7종 선택부터 시작함. 행사 유형 위에 단계 번호 없는 `시작 안내` 카드 2종·재방문 접힘 막대·모바일 아코디언 신설 필요 |
| 기존 텍스트용 FactChat 설정 및 브라우저 키 저장 (`web/ai.js`) | **부분 구현** | `api.baze.co/v1/gateway`, `factchat-cloud.mindlogic.ai` 호스트 목록과 원고 추출용 텍스트 호출이 있으나, `remember` 체크 시 `localStorage['conf-builder:aikey']`에 평문 저장됨. FactChat 이미지 키의 브라우저 저장을 차단하고 기존 저장 키 감지·`기존 키 지우기` 안내 추가 필요 |
| 서울대 FactChat 이미지 생성 서버 어댑터 및 후보 합성 | **누락** | `web/hero_studio.js`와 `scripts/studio_server.py`는 현재 Google 직접 연동(`gemini-nano-banana-3`, 달러 단가)만 지원함. 서울대 기본 경로를 FactChat으로 두고 Google 직접 연동은 별도 선택지로 분리 보존 필요 |
| 5단계 `⑤ 홈페이지 공개·운영` 및 10개 초보자 세부 절차 | **부분 구현** | 현재 `WIZARD_STEPS`가 4단계이며 `web/guide.js`의 6단계 체크리스트는 `siteInput`에 1글자만 입력해도 `site_url`을 덮어쓰고 `d5` 완료로 표시하는 결함이 있음. 독립 5단계(`⑤ 홈페이지 공개·운영`), 좌측 4모드×우측 3보기, 10세부 절차, 8종 확인 상태, `301호→302호` 실습, 복구·종료·인계 카드로 전면 개편 필요 |

## 3. FactChat / Mindlogic API Gateway 공식 문서 확인 규격표 (2026-12-15 확인)

| 항목 | 공식 문서로 확인된 규격 | 계정별 상이 / 미확인(실계정 검증 필요) 항목 |
|---|---|---|
| 확인 문서 및 날짜 | 2026-12-15 열람: `https://www.factchat.bot/ko/`, `https://docs.mindlogic.ai/docs/general/api-gateway/getting-started/overview` (2026-10-06), `/authentication` (2026-11-29), `/models` (2026-12-13), `/reference/credits` (2026-09-28), `https://docs.mindlogic.ai/docs/dcu-ac/api-gateway/reference/estimate` (2026-09-29), `/reference/pricing` (2026-09-28), `https://apis.io/apis/mindlogic/mindlogic-images-api/` (OpenAPI 3.2.0) | `https://docs.factchat.kr/docs/snu/...` 2개 주소는 외부 비공개로 미열람(검증 후보로만 취급). 서울대 스누챗 전용 직링크 도메인은 공개 문서에 특정되지 않아 `https://my.snu.ac.kr/` 포털 경유를 기본 안내함 |
| 허용 게이트웨이 호스트 | `https://factchat-cloud.mindlogic.ai/v1/gateway` 및 `https://api.baze.co/v1/gateway` (HTTPS 전용, 끝 슬래시 경로 규칙) | 서울대 테넌트가 두 공식 게이트웨이 중 어느 기본 Base URL을 안내하는지는 발급 화면의 Base URL 표시에 따름(두 공식 호스트 모두 허용 목록에 등록하고 임의 외부 호스트는 차단) |
| 인증 방식 및 키 발급 | 헤더 `Authorization: Bearer <YOUR_API_KEY>` (또는 `x-api-key: <YOUR_API_KEY>`). 웹 화면 좌측 하단 `API Gateway` → `API 키 생성` (생성 시 1회만 전체 키 표시, 상태 `Active · Inactive · Expired · On hold`) | 서울대 구성원 그룹별 `API Gateway` 메뉴 노출 여부 및 무료/기관 크레딧 계정의 키 발급 허용 여부는 학교 관리자 정책에 따름 (`403` 시 권한 확인 안내) |
| 모델 목록 및 이미지 출력 구분 | `GET /v1/gateway/models/` 또는 `GET /v1/gateway/models/?type=image` (무료·크레딧 차감 0). 응답 `data[]` 각 항목의 `id`(요청 시 `model` 값), `type`(`llm`, `image`, `video`, `audio` 등), `owned_by`로 텍스트/시각 입력 모델(`llm`)과 이미지 생성 모델(`image`)을 엄격히 구분 | 서울대 계정에 실제 활성화된 `type="image"` 모델 ID 목록과 Nano Banana 3 계열 포함 여부는 사용자 키의 `/models/?type=image` 응답으로만 확정 가능 |
| 잔액 조회 및 사전 비용 추정 | 잔액: `GET /v1/gateway/credits/` → `total.remaining`, `monthly_allocated`, `org_granted`, `purchased` (무료 조회). 사전 견적: `POST /v1/gateway/estimate/` 본문 `{"kind": "image", "model": "<id>", "number_of_images": 1, ...}` → `credits`(소수 넷째 자리), `exact`, `bound`(`exact`/`minimum`/`maximum`/`approximate`), `lines` (차감·예약 0) | 기관 계약 계정에 단가가 등록되지 않은 경우 `billing` 블록이나 `/credits/` 세부 항목이 생략되거나 권한 제한될 수 있음 → 조회 불가 시 `확인 불가`로 정직하게 표시 |
| 이미지 생성 · 상태 조회 · 취소 | 생성: `POST /v1/gateway/images/generate/` 본문 `{"model": "<id>", "prompt": "<설명>", "number_of_images": 1, "aspect_ratio": "16:9", "image_size": "...", "quality": "..."}`. 동기 제공자(Google·OpenAI 계열)는 즉시 이미지 반환, 비동기 제공자(Fal·Replicate 계열)는 `operation_id` 반환 후 `GET /v1/gateway/images/generate/{operation_id}/?model=<id>` 폴링(분당 300회 한도). 실제 차감 크레딧은 `credits_charged` 또는 `billing.deducted_credit`로 확인. 게이트웨이 취소 전용 API는 공개 규격에 없음 → 로컬에서 `결과 반영 중지`로 처리하고 기접수분 과금 가능성 고지 | 모델별 세부 허용 파라미터(`aspect_ratio` vs `image_size` vs `quality`)와 동기 응답 내 이미지 전달 필드(`b64_json` / 서명 URL 보관 기한)는 선택 모델에 따라 다를 수 있어 base64와 허용 호스트 서명 URL 즉시 로컬 저장을 모두 지원(외부 다운로드 시 인증 헤더 완전 제거) |
| 오류 코드 및 한도 | `400`(잘못된 파라미터·모델 경로 불일치·편집 전용 모델 `input_images` 누락), `401`(키 누락·만료·비활성), `403`(조직/그룹 미허용 모델·IP 제한·API Gateway 비활성), `404`(미존재 모델 ID), `413`(25MB 초과), `422`(스키마 검증 실패), `429`(분당 300회 요청 또는 크레딧 예약 한도 초과) | 학교 방화벽·허용 IP 정책 적용 여부(`403` 반환 시 기관 담당자 문의 안내) |

## 4. GitHub Pages 공식 문서 대조 요약 (2026-12-15 확인)

- **조직(Organization) 소유 원칙**: 담당자마다 본인 개인 계정으로 로그인하되 행사 저장소는 기관/학회 Organization 소유(`Owner` 드롭다운)로 생성하며, 비밀번호·토큰 공유 없이 구성원 역할로 인계한다.
- **저장소 생성 버튼명**: 우상단 `+` → `New repository` → `Owner` 선택 → `Repository name` 입력 → 공개 행사에 한해 `Public` 선택 → 첫 생성 시 `Add README` 켜기 → `Create repository`.
- **웹 업로드 제한**: 브라우저 업로드(`Add file → Upload files` → `Commit changes`)는 **파일당 25 MiB 이하**, **한 번에 최대 100개 파일**로 제한된다. 숨김 파일 `.nojekyll` 누락 시 `Add file → Create new file`로 직접 생성한다.
- **Pages 게시 설정**: `Settings` → 좌측 `Pages` → `Build and deployment` 아래 `Source`에서 `Deploy from a branch` 선택 → 업로드 브랜치(`main`)와 `/(root)` 선택 후 `Save` → `Actions` 배포 완료(최대 10분 소요 가능) 후 `Settings → Pages → Visit site`로 실제 주소 확인.
- **게시 중단(종료)**: 저장소 삭제와 별개로 `Settings → Pages`의 `Your site is live at ...` 옆 `⋯` 메뉴 → `Unpublish site`로 현재 배포만 내릴 수 있다(공개 저장소의 파일·과거 커밋 이력은 남으며, 후속 커밋 푸시 시 재게시될 수 있음).

## 사용편의성 개선 착수 전 버전·브랜치 대조 기록 (2026-12-16)

- **개발·검증 기준 브랜치 및 커밋**: `design/carbon-1-5` (`3609b42df1173f7f4f9c7c66b03ce6dc4c683443`)
- **공개 GitHub Pages(`https://songh2.github.io/conference-site/`) 구버전 노출 원인**: 원격 공개 배포 브랜치인 `origin/main`(`7ff4aac` / `e3cc189`)에 아직 `design/carbon-1-5` 브랜치를 병합하지 않도록 보류("기존 운영 홈페이지의 변경과 공개 배포는 최종 검토 전까지 보류")한 상태이기 때문이다. 편집기 상단에 `로컬 실행 / 공개 웹` 구분과 빌드 버전 식별자를 상시 표시해 실행 환경을 즉시 구별하도록 조치했다.
