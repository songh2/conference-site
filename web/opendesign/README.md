# OpenDesign 디자인 규칙 (웹 도구의 "AI 디자인" 기능이 씀)

웹 도구의 **AI 디자인 시안(포스터)** 과 **AI 배색·첫 화면 그림 제안(홈페이지)** 은 AI(팩트챗 등 본인 키)에게
아래 규칙을 함께 보내, OpenDesign 이 AI 에이전트에게 주는 것과 같은 디자인 기준으로 결과를 만들게 합니다.

| 파일 | 내용 |
|---|---|
| `craft/typography.md` | 글자 크기 단계, 행간(한글·중국어 등 CJK 는 제목도 1.3 이상), 자간, 글꼴 2종 이내 |
| `craft/typography-hierarchy.md` | 시선이 들어가는 곳 하나, 단계 사이의 대비, 정보 흐름 |
| `craft/color.md` | 배색 구조(중성색 70–90%, 강조색 1개), 강조색 남용 금지, 대비 기준 |
| `craft/anti-ai-slop.md` | "AI 가 만든 티" 나는 패턴 금지(흔한 보라 계열, 이모지 아이콘, 지어낸 수치·문구 등) |
| `craft/gemini-frontend-design.md` | `DESIGN.md` 기반 표면·단일 강조색·3단계 본문 위계·중첩 박스 배제·모션 규율 (Apache-2.0) |

## 출처와 라이선스

- 출처: [nexu-io/open-design](https://github.com/nexu-io/open-design) 의 `craft/` 폴더, 커밋 `5a0c477` (2026-11-02).
  파일 내용은 **고치지 않고 그대로** 복사했습니다.
- 라이선스: Apache License 2.0 — 전문은 같은 폴더의 `LICENSE-Apache-2.0.txt`.
- 위 파일 안에 적혀 있듯, OpenDesign 의 이 규칙들은 [refero_skill](https://github.com/referodesign/refero_skill)(MIT)을 바탕으로 다듬은 것입니다.
- conference-site 는 OpenDesign 앱을 포함하지 않습니다. OpenDesign 앱 자체를 쓰는 방법은 `docs/open-design.md`.
