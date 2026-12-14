---
version: alpha
name: Airbnb-kr-design-analysis
description: 순백색 캔버스(#ffffff)와 단일 브랜드 포인트 컬러인 에어비앤비 라우쉬(Rausch, #ff385c)를 축으로 작동하는 따뜻하고 여유로운 소비자 중심 플랫폼 디자인 시스템(airbnb.co.kr 기준). 과장된 굵기 대신 절제된 웨이트(500~700)의 산세리프 타이포그래피와 한글 어절 단위 줄바꿈(keep-all), 사진·콘텐츠 중심의 넉넉한 여백으로 시각적 위계를 세운다. 상단 내비게이션 중앙에는 손그림 스타일 32px 아이콘이 결합된 3대 핵심 탭(숙소·체험·서비스, 신규 배지 포함)을 두고, 그 아래에 1px 헤어라인으로 구분된 알약형 통합 검색바(여행지·날짜·여행자 + 원형 라우쉬 검색 버튼)를 배치한다. 모든 인터랙티브 요소는 8px 버튼 모서리, 14~20px 카드 모서리, 9999px 알약형 컨트롤 등 부드러운 곡률로 통일되어 친근하고 직관적인 사용성을 만든다.

colors:
  primary: "#ff385c"
  primary-active: "#e00b41"
  primary-gradient-start: "#e61e4d"
  primary-gradient-end: "#d70466"
  primary-accessible-ink: "#c80d3a"
  primary-soft: "#fff0f3"
  primary-disabled: "#ffd1da"
  primary-error-text: "#c13515"
  primary-error-text-hover: "#b32505"
  luxe: "#460479"
  plus: "#92174d"
  ink: "#222222"
  body: "#3f3f3f"
  muted: "#6a6a6a"
  muted-soft: "#929292"
  hairline: "#dddddd"
  hairline-soft: "#ebebeb"
  border-strong: "#c1c1c1"
  canvas: "#ffffff"
  surface-soft: "#f7f7f7"
  surface-card: "#ffffff"
  surface-strong: "#f2f2f2"
  on-primary: "#ffffff"
  on-dark: "#ffffff"
  legal-link: "#428bff"
  star-rating: "#222222"
  success: "#008a05"
  success-soft: "#ebf7ed"
  warning: "#b25e00"
  warning-soft: "#fff5eb"
  scrim: "#000000"

typography:
  display-xl:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', -apple-system, system-ui, Roboto, sans-serif"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 1.38
    letterSpacing: -0.02em
  display-lg:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 1.28
    letterSpacing: -0.015em
  display-md:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1.35
    letterSpacing: -0.01em
  display-sm:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: -0.01em
  title-md:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.38
    letterSpacing: 0
  title-sm:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 1.40
    letterSpacing: 0
  rating-display:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', sans-serif"
    fontSize: 64px
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: -1px
  body-md:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: 0
  body-sm:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: 0
  caption:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 13.5px
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: 0
  caption-sm:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: 0
  badge:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', sans-serif"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: 0
  micro-label:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', sans-serif"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 1.33
    letterSpacing: 0
  uppercase-tag:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', sans-serif"
    fontSize: 10px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0.02em
  button-md:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: 0
  button-sm:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 13.5px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: 0
  link:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.43
    letterSpacing: 0
  nav-link:
    fontFamily: "'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: 0

rounded:
  none: 0px
  xs: 4px
  sm: 8px
  md: 14px
  lg: 20px
  xl: 32px
  full: 9999px

spacing:
  xxs: 2px
  xs: 4px
  sm: 8px
  md: 12px
  base: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
  section: 64px

components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-md}"
    rounded: "{rounded.sm}"
    padding: 12px 22px
    height: 46px
  button-primary-active:
    backgroundColor: "{colors.primary-active}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
  button-primary-disabled:
    backgroundColor: "{colors.primary-disabled}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
  button-secondary:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.button-md}"
    rounded: "{rounded.sm}"
    padding: 11px 20px
    height: 46px
  button-tertiary-text:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.button-sm}"
  button-pill-rausch:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-sm}"
    rounded: "{rounded.full}"
    padding: 10px 20px
  search-orb:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    height: 48px
  icon-button-circle:
    backgroundColor: "{colors.surface-strong}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: 36px
  icon-button-outline:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: 40px
  top-nav:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.nav-link}"
    height: 72px
  product-tab-active:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.nav-link}"
    rounded: "{rounded.none}"
  product-tab-inactive:
    backgroundColor: transparent
    textColor: "{colors.muted}"
    typography: "{typography.nav-link}"
  search-bar-pill:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.full}"
    padding: 10px 16px 10px 24px
    height: 64px
  search-field-segment:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    padding: 8px 20px
  category-strip:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.muted}"
    typography: "{typography.button-sm}"
  category-tab-active:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.button-sm}"
    rounded: "{rounded.none}"
  property-card:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
  property-card-photo:
    rounded: "{rounded.md}"
  experience-card:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.title-md}"
    rounded: "{rounded.md}"
  city-link-block:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.title-sm}"
  rating-display-card:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.rating-display}"
  guest-favorite-badge:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.badge}"
    rounded: "{rounded.full}"
    padding: 5px 12px
  new-tag:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-dark}"
    typography: "{typography.uppercase-tag}"
    rounded: "{rounded.full}"
    padding: 2px 7px
  amenity-row:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
    padding: 12px 0
  reviews-card:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
  host-card:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: 24px
  reservation-card:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: 24px
  date-picker-day:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.full}"
  date-picker-day-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-dark}"
    rounded: "{rounded.full}"
  text-input:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: 12px 14px
    height: 48px
  footer-light:
    backgroundColor: "{colors.surface-soft}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    padding: 48px 80px
  footer-link:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
  legal-band:
    backgroundColor: "{colors.surface-soft}"
    textColor: "{colors.muted}"
    typography: "{typography.caption-sm}"
---


## 적용 범위 (편집기 UI 전용 · 학술 행사 산출물 자동 주입 금지)

- 이 문서의 색상(`#ff385c`), 둥근 알약형 검색바, 상업 서비스 카드 곡률은 **오직 브라우저 제작 도구(`index.html`, `web/studio.css`)의 편집기 크롬**에만 제한적으로 참고합니다.
- **절대 학술 행사 홈페이지(`scripts/scene_engine.py`, `template/`)나 인쇄용 학술 포스터(`scripts/make_poster.py`)에 이 문서의 상업 서비스 스타일을 주입하지 마세요.** 각 학술 행사의 홈페이지와 포스터는 해당 행사의 주제·장소·계절·원고 밀도에 맞춘 독자적 학술 조판으로 설계합니다.

## 0. 적용 범위 구분 (제작 편집기 규격 vs 생성된 행사 홈페이지·포스터 규격)

이 문서는 **제작 도구(편집기 UI)** 와 **생성되는 학회 홈페이지·포스터(행사 출력물)** 의 적용 범위를 엄격히 분리한다. 편집기 외곽을 꾸미는 규칙을 생성된 학회 홈페이지에 그대로 강제하지 않는다.

| 구분 | 대상 경로 | 시각·조판 규격 |
|---|---|---|
| **편집기 UI 규격** | `index.html`, `web/builder.css`, `web/*.js` | 아래 1~8절에 정의된 순백 캔버스(`#ffffff`), 먹색 텍스트(`#222222`), 단일 라우쉬 코랄(`#ff385c`) 완료 CTA, 상단 모드 스위처(`단계별 안내` / `전체 편집`), 3열 작업 공간 및 44px 이상 터치 타깃 규칙을 적용한다. |
| **생성된 행사 홈페이지 출력 규격** | `template/web/*`, `scripts/web_design.py`, `template/*`, `scripts/archetypes.py` | 참가자가 첫 화면에서 **어떤 행사인지·언제 어디서 열리는지·지금 무엇을 할 수 있는지** 즉시 파악하도록 하나의 기능 코어(`template/web/core.js`, `base.css`) 위에 서로 다른 구도를 독립 설계한다.<br>• **`form-study` (A · 연구의 형태)**: 잉크색 히어로(`#081C29`) + 미색 활자(`#F4F2E9`) + 규칙적 로컬 SVG 곡선 다발(`flow`·`link`·`layer`) + 밝은 본문 좌측 날짜 여백·우측 시간축.<br>• **`editorial-index` (B · 학술지 표지)**: 종이색(`#F6F2E9`) + 먹색(`#22201D`) + 석류색(`#A43224`) + 상단 주최·날짜 헤어라인 + 큰 명조 제목·우측 확대 글자/도판 + 학술지 목차형 일정.<br>• **`field-forum` (C · 현장 중심)**: 크림색(`#F4F1EA`) + 검정 활자 + 코발트(`#1747C1`) + 대형 날짜 조판·비대칭 대표 사진(초점 제어·전체 보기, 사진 삭제 시 일정 색인판) + 상단 날짜별·트랙별 탐색 막대.<br>• **기존 호환 양식**: 기본 4탭 표준형(`default`, `themes/*.json` 프리셋)과 기존 샘플 7종을 그대로 유지한다. |
| **공통 출력 품질·접근성 기준** | 모든 생성 홈페이지·포스터 | 일반 본문 명도 대비 **4.5:1 이상**(저대비 공식 지정색은 강조 면에 쓰고 글자 대비를 자동 보정), 외부 폰트 CDN 의존성 0건(시스템·로컬 한글 명조/고딕 스택), `320·390·768·1440px` 반응형 줄바꿈 완결, 정지 화면 완결성을 기본 기준으로 삼는다. |


## Overview

[에어비앤비 코리아(airbnb.co.kr)](https://www.airbnb.co.kr/)는 순백색 바닥(`{colors.canvas}` #ffffff)과 깊이 있는 먹색 잉크(`{colors.ink}` #222222) 위에 단 하나의 브랜드 전압인 **라우쉬(Rausch)**(`{colors.primary}` #ff385c)만을 아껴 쓰는 소비자 친화적 플랫폼 디자인의 표준이다. 전체 화면의 90% 이상은 흰색 배경, 연한 회백색 보조 표면(`{colors.surface-soft}` #f7f7f7), 1px 헤어라인(`{colors.hairline}` #dddddd)으로 구성되며, 라우쉬 색상은 가장 중요한 대표 행동 유도 버튼(CTA), 통합 검색바 우측의 원형 검색 버튼(`{component.search-orb}`), 위시리스트 하트 저장 상태에만 집중 배치된다.

한국어 웹 환경에서는 `Airbnb Cereal VF` 영문·숫자 가변 글꼴과 `Pretendard`, `Apple SD Gothic Neo`, `Noto Sans KR` 한글 산세리프 스택이 결합되어 작동한다. 금융·엔터프라이즈 대시보드처럼 굵고 무거운 제목으로 위계를 누르지 않고, 20~28px 크기의 절제된 제목 웨이트(600~700)와 어절 단위 줄바꿈(`word-break: keep-all`), 넉넉한 여백으로 정보를 편안하게 읽히게 한다.

조형 언어는 전체적으로 부드럽고 인간적이다. 기본 버튼과 입력창은 8px(`{rounded.sm}`), 콘텐츠 카드와 요약 패널은 14~20px(`{rounded.md}`~`{rounded.lg}`), 상단 모드 전환기와 통합 검색바는 완전한 알약형 9999px(`{rounded.full}`) 곡률을 사용해 날카로운 직각 테두리에서 오는 행정 도구 특유의 피로감을 없앤다.

**Key Characteristics:**
- 단일 포인트 컬러 절제: `{colors.primary}`(#ff385c)는 화면당 핵심 행동 버튼(예: 검색, 예약, 배포용 ZIP 받기) 1~2곳에만 쓰이며, 보조 버튼은 모두 흰 배경 + `{colors.ink}` 테두리 또는 중립 캡슐로 처리한다.
- 한글 가독성 중심 타이포그래피: 영문·숫자는 `Airbnb Cereal VF`(대체 `Pretendard`/`Inter`), 한글은 `Apple SD Gothic Neo`·`Noto Sans KR`가 자연스럽게 이어지며 시각·날짜·금액(`₩70,000`)에는 고정폭 숫자(`tabular-nums`)를 적용한다.
- 상단 중앙 탭 전환 구조: 좌측 브랜드 워드마크, 정중앙 핵심 작업 모드 전환(`숙소` / `체험` / `서비스` 구조), 우측 보조 유틸리티 및 대표 행동 버튼이 한 줄의 깨끗한 상단 바(`{component.top-nav}`) 안에 정렬된다.
- 알약형 3분할 요약·탐색 바(`{component.search-bar-pill}`): 1px 세로 헤어라인으로 구획된 핵심 정보 세그먼트(`여행지` · `날짜` · `게스트`)와 우측 원형 라우쉬 실행 버튼이 첫 화면의 즉각적인 행동 진입점을 형성한다.
- 단일 그림자 위계(Single-tier Elevation): 다단계 그림자를 쌓지 않고 평면(`none`)과 부드러운 단일 플로팅 그림자(`rgba(0,0,0,0.02) 0 0 0 1px, rgba(0,0,0,0.04) 0 2px 6px, rgba(0,0,0,0.10) 0 4px 8px`) 두 가지만으로 표면의 깊이를 나눈다.
- 중첩 박스 배제: 카드 안에 다시 테두리 카드를 겹겹이 넣는 대신 여백(`{spacing.lg}`), 연한 표면 톤(`{colors.surface-soft}`), `1px` 구분선(`{colors.hairline-soft}`)으로 정보를 정돈한다.

## Colors

### Brand & Accent
- **Rausch** (`{colors.primary}` #ff385c): 브랜드 시그니처 컬러. 주요 CTA 버튼 배경, 알약형 검색바 우측 원형 버튼, 핵심 진행 표시에만 제한적으로 사용한다.
- **Rausch Active** (`{colors.primary-active}` #e00b41): 클릭·포인터 누름 상태의 고채도 변형색이다.
- **Rausch Gradient** (`{colors.primary-gradient-start}` #e61e4d -> `{colors.primary-gradient-end}` #d70466): 한국어 사이트의 대표 예약·제출 CTA 버튼에 쓰이는 미세한 수평 그라데이션이다.
- **Rausch Accessible Ink** (`{colors.primary-accessible-ink}` #c80d3a): 흰 배경(`#ffffff`) 위에서 작은 텍스트나 링크로 강조색을 쓸 때 WCAG AA 4.5:1 명도 대비(5.7:1)를 만족하는 진한 라우쉬 텍스트 토큰이다.
- **Rausch Soft** (`{colors.primary-soft}` #fff0f3): 선택된 카드나 강조 배너의 아주 연한 배경 틴트다.
- **Rausch Disabled** (`{colors.primary-disabled}` #ffd1da): 비활성화된 주요 CTA 배경색이다.
- **Luxe Purple** (`{colors.luxe}` #460479) 및 **Plus Magenta** (`{colors.plus}` #92174d): 하위 전용 브랜드에서만 쓰이며 일반 화면에는 사용하지 않는다.

### Surface
- **Canvas** (`{colors.canvas}` #ffffff): 모든 기본 화면과 편집 패널의 순백색 바닥면이다.
- **Surface Soft** (`{colors.surface-soft}` #f7f7f7): 보조 사이드바, 접이식 요약 헤더 호버, 미리보기 스테이지 배경, 하단 푸터에 쓰이는 가장 연한 중립 회백색이다.
- **Surface Strong** (`{colors.surface-strong}` #f2f2f2): 원형 아이콘 버튼이나 비활성 세그먼트 배경에 쓰이는 한 단계 진한 중립 표면색이다.

### Hairlines & Borders
- **Hairline** (`{colors.hairline}` #dddddd): 입력창 기본 외곽선, 카드 1px 테두리, 세그먼트 구분선의 표준 색이다.
- **Hairline Soft** (`{colors.hairline-soft}` #ebebeb): 긴 폼 섹션 사이나 목록 행 사이를 가볍게 나누는 연한 구분선이다.
- **Border Strong** (`{colors.border-strong}` #c1c1c1): 호버된 입력창이나 보조 아웃라인 버튼의 강조 테두리다.

### Text
- **Ink** (`{colors.ink}` #222222): 순수 검정(`#000000`) 대신 사용하는 주 텍스트 색상으로 제목, 본문, 활성 탭, 별점(`★ 4.95`)까지 모두 이 색을 쓴다.
- **Body** (`{colors.body}` #3f3f3f): 긴 안내 문단과 설명글에서 눈의 피로를 줄이는 보조 본문 색이다.
- **Muted** (`{colors.muted}` #6a6a6a): 비활성 탭, 입력창 도움말, 날짜·장소 부가 설명에 쓰이며 흰 배경 대비 5.3:1로 WCAG AA 기준을 충족한다.
- **Muted Soft** (`{colors.muted-soft}` #929292): 비활성 플레이스홀더 전용 색이다(정보 전달용 텍스트에는 쓰지 않는다).
- **On Primary** (`{colors.on-primary}` #ffffff): 라우쉬 및 먹색(`#222222`) 채움 버튼 위의 흰 글자다.

### Semantic
- **Error** (`{colors.primary-error-text}` #c13515) / **Error Hover** (`{colors.primary-error-text-hover}` #b32505): 필수 입력 누락 및 형식 오류 안내 문구에 쓰이며 라우쉬 브랜드 색과 명확히 구분된다.
- **Success** (`{colors.success}` #008a05) / **Success Soft** (`{colors.success-soft}` #ebf7ed): 준비 완료 상태나 검증 통과 표시에 쓰인다.
- **Warning** (`{colors.warning}` #b25e00) / **Warning Soft** (`{colors.warning-soft}` #fff5eb): 참고 확인 및 권장 안내에 쓰인다.

### Scrim
- **Scrim** (`{colors.scrim}` #000000, 불투명도 50%): 모달 대화상자 및 모바일 전체 화면 드로어 뒤쪽 배경 막이다.

## Typography

### Font Family
기본 글꼴 체인은 `'Airbnb Cereal VF', Circular, 'Pretendard', 'Apple SD Gothic Neo', 'Noto Sans KR', -apple-system, system-ui, sans-serif` 단일 산세리프 계열로 통일한다. 데이터 시간표, 인원수, 날짜 역산(`D-30`), 금액 표기에는 별도의 고정폭 글꼴을 섞지 않고 동일 글꼴에서 `font-variant-numeric: tabular-nums`를 켜서 숫자 열을 반듯하게 맞춘다(코드 편집기 영역만 시스템 고정폭 글꼴 예외 허용).

### Hierarchy

| Token | Size | Weight | Line Height | Letter Spacing | Use |
|---|---|---|---|---|---|
| `{typography.rating-display}` | 64px | 700 | 1.10 | -1px | 핵심 지표·평점 대형 숫자 강조 |
| `{typography.display-xl}` | 28px | 700 | 1.38 | -0.02em | 첫 화면 대표 제목 (`h1`) |
| `{typography.display-lg}` | 22px | 600 | 1.28 | -0.015em | 작업 패널·주요 섹션 제목 (`h2`) |
| `{typography.display-md}` | 20px | 700 | 1.35 | -0.01em | 서브 페이지·모달 헤더 제목 |
| `{typography.display-sm}` | 18px | 600 | 1.33 | -0.01em | 주요 그룹 제목 |
| `{typography.title-md}` | 16px | 600 | 1.38 | 0 | 카드 제목, 주요 항목명 (`h3`) |
| `{typography.title-sm}` | 15px | 500 | 1.40 | 0 | 푸터·사이드바 그룹 제목 |
| `{typography.body-md}` | 15px | 400 | 1.55 | 0 | 기본 본문 및 폼 입력 텍스트 |
| `{typography.body-sm}` | 14px | 400 | 1.45 | 0 | 카드 보조 메타 정보, 표 본문 |
| `{typography.caption}` | 13.5px | 600 | 1.33 | 0 | 입력창 상단 라벨, 알약형 세그먼트 제목 |
| `{typography.caption-sm}` | 13px | 400 | 1.35 | 0 | 도움말 캡션, 푸터 법적 고지 |
| `{typography.badge}` | 12px | 600 | 1.20 | 0 | 상태 표시 알약 라벨 (`게스트 선호`, `준비됨`) |
| `{typography.button-md}` | 15px | 600 | 1.25 | 0 | 주요 CTA 및 기본 버튼 |
| `{typography.button-sm}` | 13.5px | 600 | 1.30 | 0 | 보조 액션 및 세그먼트 토글 |
| `{typography.nav-link}` | 15px | 600 | 1.25 | 0 | 상단 내비게이션 탭 라벨 |

### Principles
- 본문 영역에서는 **제목(`22px`), 본문·라벨(`15px`), 보조 설명(`13.5px`)의 3단계 크기 규율**을 엄격히 지켜 글자 크기가 중구난방으로 쪼개지지 않게 하고, 위계 차이는 굵기(`400` vs `600`/`700`)와 명도(`#222222` vs `#6a6a6a`)로 만든다.
- 첫 화면(Above the fold)에는 `13px` 미만의 미세 글자를 배치하지 않는다.
- 한국어 문장은 `word-break: keep-all`과 `overflow-wrap: break-word`를 함께 적용해 단어 중간이 어색하게 끊기지 않도록 한다.

### Note on Font Substitutes
`Airbnb Cereal VF`가 설치되지 않은 환경에서는 `Pretendard`, `Apple SD Gothic Neo`, `Noto Sans KR` 순으로 자동 대체되며, 한글 자소 높이와 숫자 균형이 가장 자연스럽게 이어진다.

## Layout

### Spacing System
- **기본 단위:** 4px 그리드 (`{spacing.xs}` 4px · `{spacing.sm}` 8px · `{spacing.md}` 12px · `{spacing.base}` 16px · `{spacing.lg}` 24px · `{spacing.xl}` 32px · `{spacing.xxl}` 48px · `{spacing.section}` 64px).
- **섹션 간격:** 콘텐츠 페이지의 대단원 간격은 `{spacing.section}`(64px), 작업 도구 패널 내부의 논리 그룹 간격은 `{spacing.lg}`~`{spacing.xl}`(24~32px)로 넉넉한 호흡을 유지한다.
- **패널·카드 내부 여백:** 주요 박스와 폼 그룹은 `{spacing.lg}`(24px) 여백을 기본으로 두어 답답함을 없앤다.

### Grid & Container
- **일반 웹페이지 최대 폭:** `1120px~1280px` 중앙 정렬, 좌우 여백 데스크톱 `24~40px`, 모바일 `16~20px`.
- **웹 빌더 작업 공간(`conference-site`):** 상단 `72px` 고정 헤더 아래에서 **좌측 단계 내비게이션(`240px`) + 중앙 편집 캔버스(`minmax(400px, 1fr)`) + 우측 실시간 디바이스 스테이지(`minmax(380px, 45%)`)** 3열 그리드로 구성하며, 사용자가 작업 성격에 따라 편집 집중·균형·미리보기 확대 비율을 즉시 전환할 수 있게 한다.

### Whitespace Philosophy
장식용 배지나 중복 안내 상자를 덜어내고 흰 여백(`#ffffff`)과 얇은 `1px` 구분선(`#ebebeb`)으로 시각적 휴식 공간을 확보한다. 입력 폼에서는 필수 입력칸을 먼저 깔끔하게 노출하고 선택·심화 항목은 부드러운 아코디언(`details`)으로 접어 인지 부담을 낮춘다.

## Elevation

시스템 전체에서 그림자는 단 한 단계만 사용한다.

- **Flat (`none`):** 본문 바닥, 기본 입력 폼 섹션, 사이드바, 푸터 등 전체 표면의 90% 이상.
- **Floating Card & Pill Shadow:** `0 0 0 1px rgba(0, 0, 0, 0.02), 0 2px 6px rgba(0, 0, 0, 0.04), 0 4px 12px rgba(0, 0, 0, 0.08)` — 상단 알약형 요약·모드 바, 호버된 선택 카드, 실시간 미리보기 디바이스 프레임, 토스트 알림에만 제한적으로 적용한다.
- **Modal Scrim:** `rgba(0, 0, 0, 0.50)` 반투명 배경 막.

## Components

### Buttons
- **`button-primary`**: 라우쉬(`#ff385c` 또는 `#e61e4d -> #d70466` 미세 그라데이션) 배경, 흰색 텍스트, `8px` 모서리(`{rounded.sm}`), 높이 `44~48px`. 화면에서 가장 중요한 완료·생성·배포 행동에만 사용한다.
- **`button-secondary`**: 순백색(`#ffffff`) 배경에 `1px solid #222222` 또는 `#dddddd` 테두리와 `#222222` 텍스트를 쓰며, 호버 시 `#f7f7f7` 표면으로 부드럽게 반응한다.
- **`button-pill-dark`**: 활성화된 세그먼트나 핵심 보조 토글에 쓰이는 `#222222` 먹색 알약형 선택 상태다(라우쉬 남용을 막아 시각적 피로를 줄인다).

### Search & Quick-Jump Pill Surface
- **`search-bar-pill`**: 에어비앤비의 상징적인 알약형(`9999px`) 상단 요약·탐색 바. 흰 배경과 단일 플로팅 그림자 안에 1px 세로선으로 핵심 정보 세그먼트(예: 행사명 · 일시 · 장소 · 일정)를 나누고, 각 칸을 누르면 해당 편집 위치로 즉시 이동한다.

### Top Navigation
- **`top-nav`**: 높이 `72px` 순백색 헤더, 하단 `1px solid #ebebeb` 구분선. 좌측에는 선명한 브랜드 타이틀, 중앙에는 알약형 작업 모드 전환기(`단계별 안내` / `전체 편집`), 우측에는 엔진 상태 표시와 `원본 저장`·`배포용 ZIP 받기` 대표 CTA를 한 줄에 배치한다.

### Cards & Accordions
- **선택 카드 (`start-card`, `theme-card`)**: `14px` 모서리(`{rounded.md}`), 흰 배경, `1px solid #dddddd` 외곽선. 호버 시 `#222222` 테두리와 단일 그림자로 살짝 떠오르며, 선택된 테마 카드는 `2px solid #222222`와 체크 표시로 명확히 구분한다.
- **목록 아이템 아코디언 (`card`, `f-collapse`)**: 카드 안에 또 다른 무거운 박스 테두리를 중첩하지 않고, 부드러운 `14px` 외곽선과 `#f7f7f7` 요약 헤더로 여닫힘 상태를 명확히 보여 준다.

### Forms
- **`text-input`**: 높이 `44~48px`, `8px~10px` 모서리, 흰 배경, `1px solid #c1c1c1` 외곽선으로 입력 영역이 배경과 또렷이 구분된다. 포커스 시 번지는 네온 광선 대신 에어비앤비 방식의 **`2px solid #222222` 선명한 먹색 테두리**로 전환해 입력 위치를 직관적으로 알려 준다.

### Footer
- **`footer-light`**: 어두운 반전 푸터 대신 `#f7f7f7`(`{colors.surface-soft}`) 밝은 바닥면과 `1px solid #dddddd` 상단 구분선, `#6a6a6a` 차분한 안내 문구로 페이지 흐름을 가볍게 마무리한다.

## Responsive Behavior

| Name | Width | Key Changes |
|---|---|---|
| Mobile | < 744px | 상단 바가 2단으로 자연스럽게 접히고 좌측 단계 탭이 가로 스크롤 알약 스트립으로 전환된다. 2열 입력칸(한/영 병기 등)은 1열로 쌓이며, 우측 미리보기는 하단 고정 알약 버튼(`미리보기 열기`)으로 전체 화면 오버레이 전환된다. |
| Tablet | 744-1128px | 좌측 단계 내비게이션(`200px`)과 편집 패널이 나란히 유지되며, 미리보기는 플로팅 드로어 형태로 언제든 여닫을 수 있다. |
| Desktop | 1128-1440px | 좌측 내비게이션 + 중앙 편집 패널 + 우측 실시간 디바이스 미리보기 3열 작업 공간이 한 화면에 모두 펼쳐진다. |
| Wide | > 1440px | 편집 본문 줄 길이가 지나치게 길어지지 않도록 패널 내부 최대 폭을 제어해 눈동자 이동 거리를 줄인다. |

### Touch Targets
- 모든 주요 버튼과 탭, 입력창은 최소 `40~48px` 높이를 확보해 마우스와 터치스크린 모두에서 오작동 없이 누를 수 있다.

### Collapsing Strategy
- 화면 폭이 줄어들 때 요소들을 억지로 축소하지 않고 열 개수(`3열 -> 2열 -> 1열`)를 단계적으로 줄이며, 한/영 병기 입력칸(`bi-cols`)은 모바일에서 상하 스택으로 전환한다.

## Known Gaps

- **실시간 지도 타일 커스텀 마커:** [에어비앤비 코리아](https://www.airbnb.co.kr/) 검색 결과 지도의 가격 알약 마커는 외부 지도 SDK 전용 기능으로, 학회 홈페이지에서는 표준 지도 임베드와 단계별 경로 카드(`routes`)로 대체한다.
- **전용 상용 글꼴 라이선스:** `Airbnb Cereal VF` 웹폰트 파일 자체는 상용 라이선스 자산이므로 배포물에 직접 번들링하지 않고, 로컬 시스템 글꼴 및 오픈소스 한글 글꼴(`Pretendard`, `Noto Sans KR`) 폴백 체인으로 동일한 비례와 웨이트 감각을 구현한다.

## Sources
- [에어비앤비 코리아 메인 페이지](https://www.airbnb.co.kr/)
- [에어비앤비 코리아 체험 및 서비스 구조](https://www.airbnb.co.kr/south-korea/things-to-do)
- [에어비앤비 게스트 선호 숙소 디자인 및 배지 안내](https://www.airbnb.co.kr/help/article/3496)
- [에어비앤비 접근성 및 검색 필터 안내](https://www.airbnb.co.kr/help/article/3138)
