# conference-site 3.0 지침 감사 및 생성기 구조 변경 기록

2026-12-15 기준 `SKILL.md`, `AGENTS.md`, `README.md`, `docs/themes.md` 및 실제 빌드 진입점을 전수 대조해 아래 규칙을 제거·통합·유지하고 모듈 대응표를 확정했다.

## 1. 지침 대조 및 제거·통합·유지 결정 (6절 1항)

| 구분 | 기존 위치 및 내용 | 조치 | 이유 |
|---|---|---|---|
| 사진 유무 고정 추천 | 초기 `web_design.py`의 '대표 사진이 있으면 현장 중심(`field-forum`) 자동 추천' 잔재 설명 | **제거** | 사진 보유 여부와 무관하게 제목 면·사진 구도·본문 진입 방식을 독립 결정해야 함 |
| 주제어→단일 도판 강제 | `scene_engine.py`의 `'정수론' → ford-copperplate` 등 주제어 단일 매핑을 기본 경로로 두던 방식 | **전환 (`editorial` 기본)** | 포드 원이나 정문 사진을 미리 주인공으로 고정하지 않고, 실사진(`band-architecture`, `threshold-nocturne`, `split-panorama`) 및 순수 활자(`monograph-ledger`) 구조로 분리함(구형 `scene` 행사는 호환 유지) |
| 개최 대학·단과대학 색상 강제 | `themes/snu-*.json` 16종 단과대학 배색 프리셋 설명 | **선택 기능으로 한정** | `docs/themes.md` 및 `README.md`에서 단과대학 색상을 강제하지 않음을 명시하고, 구형 `default` 4탭 호환용 선택 프리셋으로만 유지 |
| OpenDesign 실행 위치 | `README.md`·`web/main.js`의 OpenDesign 앱 연계 안내 | **선택적 로컬 보조로 통합** | 기본 빌드·검증 경로는 외부 API 키나 OpenDesign 없이 완결되며, 로컬에서 시안 탐색이 필요할 때만 선택적으로 사용 |
| 시안 비교 탭·검토 메모 노출 | 내부 비교판(`compare-*.html`) 및 `_design_record`, `photo_rights`, `_todo` | **공개 배포 원천 차단 유지·강화** | `preflight.scrub_private_fields` 및 `photo_pipeline.filter_data_for_public_deploy`가 공개본 `index.html`·`conference.json`·배포 ZIP에서 내부 메모와 미승인(`review_pending`) 사진을 모두 제외 |
| 버전별 중복 스타일 안내 | `README.md` 내 v1 3종(`form-study` 등) 중심 설명과 `SKILL.md` v2 설명 불일치 | **v3.0 단일 흐름으로 통합** | 신규 행사는 `web_style: "editorial"`(`editorial_design`)을 기본 권장하고, 기존 행사는 명시적 재디자인 선택 전까지 원래 `web_style`과 URL을 그대로 보존 |

## 2. 생성기 모듈 경로 대응표 (6절 2항)

| 역할 | 기존 경로 | v3.0 경로 및 변경 내용 |
|---|---|---|
| 웹 빌드 진입점 | `scripts/build.py` (`build_web_archetype`, `build_web_composition`, `build_scene_web_html`) | `scripts/build.py` → `editorial_engine.build_editorial_web_html` 우선 분기 추가 + `--deploy` 시 `photo_pipeline.filter_data_for_public_deploy`로 미승인(`review_pending`) 사진 자동 제외 및 활자 대체본 전환(`--allow-pending-preview`는 로컬 시안 검토 전용) |
| 독립 편집 조판 엔진 | `scripts/archetypes.py` (`_web_palette` 색상 분기), `scripts/scene_engine.py` | **신설** `scripts/editorial_engine.py`: 제목 면·대표 소재·공간 배분·본문 진입이 독립적으로 달라지는 4종 표지(`band-architecture`, `threshold-nocturne`, `split-panorama`, `monograph-ledger`) × 4종 본문(`timetable`, `symposium-2col`, `series-axis`, `congress-roles`) + A2 교정본 포스터 + `1200×630` 공유 이미지 |
| 사진 대조·권리·반응형 | `scripts/preflight.py` (초상권·경로 검증 중심) | **신설** `scripts/photo_pipeline.py`: 부록 B 18종 SHA-256 및 종횡비 대조, 9개 항목 권리 대장(`status="review_pending"` 기본), `photosnu.snu.ac.kr/guide` 조건 및 비서울대 행사 서울대 사진 차단, EXIF 제거 반응형 `<picture>`/`srcset`(`640w`/`1280w`/`1920w` + 모바일 별도 크롭), 자른 뒤 남은 픽셀 기준 유효 PPI 계산 |
| 포스터·QR·프리플라이트 | `scripts/make_poster.py`, `scripts/preflight.py` | `poster.layout: "editorial"` 추가, QR 4모듈 보호 여백 및 사람이 읽을 주소 병기, A2 전폭(`2400px` 기준 `145.1 PPI`) vs `200mm` 축소(`304.8 PPI`) 정직 표기 및 교정본(Proof) 명시 |
| 브라우저 편집기 브리지 | `web/bridge.py`, `web/fields.js`, `web/main.js`, `scripts/make_web_manifest.py` | Pyodide `web/manifest.json`에 `photo_pipeline.py`·`editorial_engine.py` 등록(AST import 자동 검증), 미리보기와 공개 ZIP 자산 경계 분리 |
