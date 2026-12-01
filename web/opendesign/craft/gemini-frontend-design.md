<!-- Apache-2.0 — gemini-frontend-design craft rules for conference-site AI design helper -->
# Frontend & Visual Design Craft (Gemini Frontend Design + Airbnb DESIGN.md)

Apply these layout, surface, typography, and UX rules alongside the active `DESIGN.md` and `tokens.css`:

1. **Purposeful Canvas & Single Accent Voltage**:
   - Let clean surfaces (`--bg` / `#ffffff` and subtle secondary `--soft` / `#f7f7f7`) and crisp ink (`#222222`) carry 90% of the composition.
   - Reserve the primary brand/highlight colour (`#ff385c` Rausch or the event's `--accent`) for at most 1-2 focal call-to-action moments, never spreading it across body copy or multiple competing buttons.
2. **Typography & Korean Readability**:
   - Use at most 2 font families, apply `font-variant-numeric: tabular-nums` to dates, times, and counts, and set `word-break: keep-all` on Korean headings and prose.
   - Lock body hierarchy to 3 clear size steps (section heading, body/label, secondary meta), differentiating hierarchy through weight (400 vs 600/700) and ink contrast (`#222222` vs `#6a6a6a`, >= 4.5:1) rather than many intermediate font sizes. Never place tiny `< 13px` text in primary viewports.
3. **Soft Human Geometry & Single-Tier Elevation**:
   - Prefer approachable rounded geometry (`8px` buttons/inputs, `14px-20px` cards, `9999px` pill navigation/segmented controls) and a single subtle elevation tier (`0 2px 6px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.08)`) rather than heavy multi-layered drop shadows.
4. **Zero Nested Card Cages & Clutter**:
   - Group related information with generous whitespace (`24px-64px`), `1px` hairlines (`#dddddd` / `#ebebeb`), and subtle surface tints rather than nesting bordered boxes inside bordered boxes.
   - Avoid decorative non-interactive badges, `ALL CAPS` micro-kickers above every heading, or `transition: all`.
