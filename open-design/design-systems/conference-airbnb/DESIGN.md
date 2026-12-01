# Airbnb Warm Canvas (Rausch Coral) — conference-site theme

> Category: Education & Academic Events
> Academic conference / workshop / seminar materials for Airbnb Warm Canvas (Rausch Coral) (에어비앤비 웜 화이트 (코랄 포인트)). Exported from the conference-site theme preset `airbnb`.

## Provenance
- Source: DESIGN.md (airbnb.co.kr 디자인 분석 기반 범용 배색 — WCAG AA 4.5:1 명도 대비 충족)
- Status: `generic` (범용). `extracted` means the colours were read from the institution's public website and are **not** an official brand specification. `official` means the key colours come from a published UI guide.
- No logo, emblem, signature or typeface file is bundled. Institutional signatures must be used only as supplied by the institution and in their prescribed colours (for Seoul National University: SNU Blue, SNU Gray, black or white).

## Visual Theme & Atmosphere
Calm, credible academic event material: a deep, saturated field (#222222 → #c80d3a → #92174d) carrying large, confident headline type, with one warm highlight colour (#d70466) reserved for dates, labels and the key call-to-action. Information density is high (programmes, speaker lists), so structure and legibility come before decoration.

## Color
- **Hero / poster field:** `#222222` (start), `#c80d3a` (middle), `#92174d` (end) — white text on this field (15.9:1 on the darkest stop).
- **Highlight:** `#d70466` with `#ffffff` text when used as a background (5.1:1). Use for dates, section labels and one primary button. Never for long body text.
- **Page:** background `#ffffff`, surface `#ffffff`, text `#222222`, secondary text `#3f3f3f`, borders `#dddddd`.
- Keep to these colours; do not add off-palette hues.

## Typography
- **Display:** "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", -apple-system, system-ui, sans-serif
- **Body:** "Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif
- Korean text uses `word-break: keep-all` (break at spaces, never inside a word). Headlines tight leading (1.1–1.2) and slight negative tracking; body 1.45–1.65.
- Names: Korean name followed by the person's own English spelling. Never romanise names automatically.

## Layout & Composition
- Print posters use ISO A sizes (A1 594×841, A2 420×594, A3 297×420, A4 210×297 mm), portrait, no margins/bleed unless the printer asks.
- Order of information: series/host line → title (2–3 lines) → date & venue band → programme or speakers → host/sponsor strip, website and QR code at the bottom.
- Generous outer margin (~6.5% of the width). One accent rule under the title block.

## Components
- **Date/venue band:** label column (small caps, highlight colour) + value column (bold, large).
- **Programme table:** time column in highlight colour with tabular figures; day headers as tinted bars with a highlight left edge; breaks/meals dimmed.
- **Speaker list:** keynote speakers enlarged in a row; invited speakers flowing in 2–3 columns (name, English name, affiliation).
- **QR code:** black on a white tile, at least 25 mm on A2.

## Accessibility
- Normal text ≥ 4.5:1, large text ≥ 3:1 against its actual background; all pairs above were checked by conference-site's selftest.
- Do not convey information by colour alone (tentative items also carry a "예정 / tentative" label).

## Content Rules (important)
- Every fact (title, date, time, venue, room, names, affiliations, talk titles) must come verbatim from the event's `conference.json` / brief. Do not invent speakers, fees, deadlines or slogans.
- Do not generate photographs or likenesses of real people. Background imagery may be abstract or a photo supplied by the organiser.
- Do not add institutional logos that were not supplied.

## Anti-patterns
- Rainbow gradients, neon glows, stock "AI brain" imagery.
- Body copy in the highlight colour; more than two type families.
- Text over busy photo areas without a darkening scrim.
