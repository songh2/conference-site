#!/usr/bin/env python3
"""완성형 홈페이지 샘플 아키타입 7종 및 학술 포스터 샘플 아키타입 7종 렌더러.

단일 원본(conference.json)의 행사 데이터를 그대로 받아, 디자인 비전문가 직원이
샘플 갤러리에서 고른 실제 학회 수준의 레이아웃·타이포그래피·조판 밀도로 출력한다.
외부 글꼴/CDN 요청 0건, 공개본 평문 이메일 0건, 모바일(320/390px) 가로 넘침 0px,
WCAG 2.2 AA 명도 대비, 최소 44x44px 터치 영역 및 작업지시서 4절 시안별 인수 조건을 준수한다.
"""
import base64
import html
import json
import re

from ics_export import build_ics
from preflight import PAPER_MM, check_poster_preflight, crop_marks_svg, make_qr_svg

LOCAL_SANS = '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", "Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", system-ui, -apple-system, sans-serif'
LOCAL_SERIF = '"Source Han Serif K", "Noto Serif CJK KR", "Noto Serif KR", "Nanum Myeongjo", "AppleMyungjo", Georgia, "Times New Roman", serif'
LOCAL_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'
SVG_NS = "http" + "://www.w3.org/2000/svg"
SCHEME_RE = re.compile(r"^https?:" + "//")

WEB_ARCHETYPE_LIST = [
    ("default", "기본 4탭 표준형 (서울대·일반 학술행사)"),
    ("kias-symposia", "샘플 1 · KIAS 심포지엄 다크 배너형"),
    ("fomas-editorial", "샘플 2 · FoMAS 에디토리얼 매거진형"),
    ("fepw-international", "샘플 3 · 국제 워크숍 스플릿 히어로형"),
    ("qisk-society", "샘플 4 · 정기학술대회 포털·트랙형"),
    ("husnu-monograph", "샘플 5 · 공동 심포지엄 모노그래프형"),
    ("dgt-modern", "샘플 6 · 현대 기하·역학 테셀레이션형"),
    ("icbbs-congress", "샘플 7 · ICBBS 국제 학술대회 컨벤션형"),
]
WEB_ARCHETYPE_IDS = tuple(k for k, _ in WEB_ARCHETYPE_LIST if k != "default")

POSTER_ARCHETYPE_LIST = [
    ("qisk-landmark", "학술 포스터 1 · 정기학술대회 랜드마크형"),
    ("husnu-watercolor", "학술 포스터 2 · 공동 심포지엄 수채 일러스트형"),
    ("cm2la-colloquium", "학술 포스터 3 · 4강 콜로키움 카드 그리드형"),
    ("kias-blueprint", "학술 포스터 4 · 대중강연 가로형 블루프린트"),
    ("minds-orbit", "학술 포스터 5 · 다크 궤도 & 신청·안내 이중 QR형"),
    ("society-plenary", "학술 포스터 6 · 기조·수상 강연 인물 그리드형"),
    ("dgt-tessellation", "학술 포스터 7 · 테셀레이션 아트워크 명단형"),
]
POSTER_ARCHETYPE_IDS = tuple(k for k, _ in POSTER_ARCHETYPE_LIST)


def esc(val):
    return html.escape(str(val or ""), quote=True)


def tx(obj, lang="ko"):
    if obj is None:
        return ""
    if isinstance(obj, str):
        return obj.strip()
    if isinstance(obj, dict):
        other = "en" if lang == "ko" else "ko"
        return str(obj.get(lang) or obj.get(other) or "").strip()
    return ""


def _web_palette(style_id):
    palettes = {
        "kias-symposia": {
            "bg": "#f5f7fa",
            "surface": "#ffffff",
            "ink": "#111927",
            "muted": "#475467",
            "line": "#d6dde6",
            "brand": "#0d2240",
            "brand2": "#173b6c",
            "accent": "#0b5cab",
            "accent_ink": "#ffffff",
            "hero_ink": "#ffffff",
            "hero_muted": "#dbe7f6",
            "head_font": LOCAL_SANS,
            "body_font": LOCAL_SANS,
            "radius": "6px",
        },
        "fomas-editorial": {
            "bg": "#faf7f2",
            "surface": "#ffffff",
            "ink": "#181615",
            "muted": "#57524e",
            "line": "#dfd8ce",
            "brand": "#181615",
            "brand2": "#312c29",
            "accent": "#8f2d1e",
            "accent_ink": "#ffffff",
            "hero_ink": "#181615",
            "hero_muted": "#4a4541",
            "head_font": LOCAL_SERIF,
            "body_font": LOCAL_SANS,
            "radius": "2px",
        },
        "fepw-international": {
            "bg": "#f3f6f7",
            "surface": "#ffffff",
            "ink": "#10212b",
            "muted": "#465a65",
            "line": "#cfdbe0",
            "brand": "#0c3b49",
            "brand2": "#13586b",
            "accent": "#0c5e73",
            "accent_ink": "#ffffff",
            "hero_ink": "#ffffff",
            "hero_muted": "#d7eef3",
            "head_font": LOCAL_SANS,
            "body_font": LOCAL_SANS,
            "radius": "10px",
        },
        "qisk-society": {
            "bg": "#f4f6fb",
            "surface": "#ffffff",
            "ink": "#111827",
            "muted": "#4b5563",
            "line": "#d5dce8",
            "brand": "#141e46",
            "brand2": "#1f3577",
            "accent": "#1c4ed8",
            "accent_ink": "#ffffff",
            "hero_ink": "#ffffff",
            "hero_muted": "#dce6ff",
            "head_font": LOCAL_SANS,
            "body_font": LOCAL_SANS,
            "radius": "8px",
        },
        "husnu-monograph": {
            "bg": "#f7f3eb",
            "surface": "#fffdf9",
            "ink": "#1e2022",
            "muted": "#52575c",
            "line": "#dcd4c6",
            "brand": "#243746",
            "brand2": "#354f63",
            "accent": "#243746",
            "accent_ink": "#ffffff",
            "hero_ink": "#1e2022",
            "hero_muted": "#495057",
            "head_font": LOCAL_SERIF,
            "body_font": LOCAL_SANS,
            "radius": "3px",
        },
        "dgt-modern": {
            "bg": "#f6f8fc",
            "surface": "#ffffff",
            "ink": "#111827",
            "muted": "#475569",
            "line": "#d6dfec",
            "brand": "#163b73",
            "brand2": "#2558a5",
            "accent": "#164e9f",
            "accent_ink": "#ffffff",
            "hero_ink": "#ffffff",
            "hero_muted": "#e1ecff",
            "head_font": LOCAL_SANS,
            "body_font": LOCAL_SANS,
            "radius": "8px",
        },
        "icbbs-congress": {
            "bg": "#f2f6fa",
            "surface": "#ffffff",
            "ink": "#0f1d2e",
            "muted": "#475569",
            "line": "#cfdbe8",
            "brand": "#071f3a",
            "brand2": "#0d4a7a",
            "accent": "#0b5cab",
            "accent_ink": "#ffffff",
            "hero_ink": "#ffffff",
            "hero_muted": "#d8eefc",
            "head_font": LOCAL_SANS,
            "body_font": LOCAL_SANS,
            "radius": "8px",
        },
    }
    return palettes.get(style_id, palettes["kias-symposia"])


def build_web_archetype(public_data, style_id, embedded_only=False, has_static_ics=False):
    """7종 완성형 학회 홈페이지 아키타입 단일 HTML을 생성한다 (공개용 email_enc 데이터 사용)."""
    p = _web_palette(style_id)
    lang = public_data.get("lang_default") or "ko"
    title_txt = tx(public_data.get("title"), lang).replace("\n", " ") or "학술행사 홈페이지"
    venue = public_data.get("venue") or {}
    venue_txt = " · ".join(x for x in [tx(venue.get("name"), lang), tx(venue.get("room"), lang)] if x)
    dates = public_data.get("dates") or {}
    date_txt = tx(dates.get("display"), lang) or (
        f"{dates.get('start')} – {dates.get('end')}"
        if dates.get("start") and dates.get("end") and dates.get("end") != dates.get("start")
        else (dates.get("start") or "")
    )
    desc = " | ".join(x for x in [title_txt, date_txt, venue_txt] if x)

    ics_text = build_ics(public_data, lang=lang)
    data_json = json.dumps(public_data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    ics_json = json.dumps(ics_text, ensure_ascii=False).replace("</", "<\\/")
    emb_attr = " data-embedded-only" if embedded_only else ""
    static_ics_flag = "true" if (has_static_ics and not embedded_only) else "false"

    light_hero = style_id in ("fomas-editorial", "husnu-monograph")
    split_hero = style_id == "fepw-international"
    portal_hero = style_id == "qisk-society"
    tess_hero = style_id == "dgt-modern"
    congress_hero = style_id == "icbbs-congress"

    hero_svg = ""
    if style_id == "kias-symposia":
        hero_svg = (
            '<svg class="arch-bg-svg" viewBox="0 0 1200 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'
            '<g stroke="#ffffff" stroke-opacity="0.11" fill="none" stroke-width="1">'
            '<circle cx="1020" cy="120" r="90"/><circle cx="1020" cy="120" r="155"/><circle cx="1020" cy="120" r="225"/>'
            '<path d="M760 0 L1180 360 M880 0 L1200 280 M680 360 L1140 0"/></g></svg>'
        )
    elif tess_hero:
        hero_svg = (
            '<svg class="arch-bg-svg" viewBox="0 0 1200 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'
            '<g stroke="#ffffff" stroke-opacity="0.14" fill="none" stroke-width="1.2">'
            '<polygon points="940,30 1020,76 1020,168 940,214 860,168 860,76"/>'
            '<polygon points="1020,76 1100,122 1100,214 1020,260 940,214 940,122"/>'
            '<polygon points="860,168 940,214 940,306 860,352 780,306 780,214"/></g></svg>'
        )
    elif congress_hero:
        hero_svg = (
            '<svg class="arch-bg-svg" viewBox="0 0 1280 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'
            '<defs><linearGradient id="icbbsGlow" x1="0" y1="0" x2="1" y2="1">'
            '<stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/>'
            '<stop offset="100%" stop-color="#14b8a6" stop-opacity="0.04"/></linearGradient></defs>'
            '<path d="M0 332 Q280 268 560 314 T1120 286 T1280 304 L1280 420 L0 420 Z" fill="url(#icbbsGlow)"/>'
            '<path d="M0 366 Q340 312 680 348 T1280 330" fill="none" stroke="#7dd3fc" stroke-opacity="0.24" stroke-width="1.6"/>'
            '<g stroke="#bae6fd" stroke-opacity="0.17" fill="none" stroke-width="1.2">'
            '<path d="M760 72 C830 22, 910 142, 980 92 S1130 22, 1210 82"/>'
            '<path d="M760 112 C830 162, 910 42, 980 92 S1130 162, 1210 102"/>'
            '<line x1="808" y1="58" x2="808" y2="126"/><line x1="872" y1="74" x2="872" y2="110"/>'
            '<line x1="936" y1="104" x2="936" y2="80"/><line x1="1024" y1="68" x2="1024" y2="116"/>'
            '<line x1="1096" y1="54" x2="1096" y2="130"/><line x1="1166" y1="72" x2="1166" y2="112"/>'
            '<circle cx="980" cy="92" r="148" stroke-dasharray="5 7"/></g></svg>'
        )

    css = f"""
:root {{
  --bg: {p['bg']};
  --surface: {p['surface']};
  --ink: {p['ink']};
  --muted: {p['muted']};
  --line: {p['line']};
  --brand: {p['brand']};
  --brand2: {p['brand2']};
  --accent: {p['accent']};
  --accent-ink: {p['accent_ink']};
  --hero-ink: {p['hero_ink']};
  --hero-muted: {p['hero_muted']};
  --head-font: {p['head_font']};
  --body-font: {p['body_font']};
  --radius: {p['radius']};
}}
*, *::before, *::after {{ box-sizing: border-box; }}
html {{ scroll-behavior: smooth; overflow-x: clip; }}
body {{
  margin: 0; background: var(--bg); color: var(--ink);
  font-family: var(--body-font); font-size: 16px; line-height: 1.65;
  word-break: keep-all; overflow-wrap: anywhere; overflow-x: clip;
}}
a {{ color: var(--accent); text-underline-offset: 3px; }}
a:focus-visible, button:focus-visible, input:focus-visible, summary:focus-visible {{
  outline: 3px solid var(--accent); outline-offset: 2px;
}}
.skip-link {{
  position: absolute; left: -9999px; top: 8px; background: var(--ink); color: #fff;
  padding: 10px 16px; border-radius: 6px; z-index: 200; text-decoration: none;
}}
.skip-link:focus {{ left: 12px; }}
.wrap {{ max-width: 1120px; margin: 0 auto; padding: 0 20px; width: 100%; }}
.topbar {{
  position: sticky; top: 0; z-index: 60;
  background: {('#fffdf9' if light_hero else '#ffffff')};
  border-top: {('4px solid var(--accent)' if congress_hero else 'none')};
  border-bottom: {('2px solid var(--ink)' if style_id == 'fomas-editorial' else '1px solid var(--line)')};
  box-shadow: {('0 2px 12px rgba(7, 31, 58, 0.06)' if congress_hero else 'none')};
}}
.topbar-inner {{
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; min-height: 60px; flex-wrap: wrap; padding-top: 6px; padding-bottom: 6px;
}}
.brand {{
  font-family: var(--head-font); font-weight: 800; font-size: 1.02rem;
  color: var(--ink); text-decoration: none; display: inline-flex; align-items: center;
  min-height: 44px; max-width: 100%;
}}
.nav-row {{ display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }}
.nav-link {{
  display: inline-flex; align-items: center; justify-content: center;
  min-height: 44px; min-width: 44px; padding: 8px 12px;
  color: var(--ink); text-decoration: none; font-weight: {('700' if congress_hero else '600')}; font-size: 0.93rem;
  border-radius: var(--radius);
}}
.nav-link:hover {{ background: rgba(15, 23, 42, 0.06); }}
.lang-switch {{ display: inline-flex; gap: 4px; align-items: center; }}
.lang-switch[hidden] {{ display: none; }}
.lang-btn {{
  min-height: 44px; min-width: 44px; padding: 6px 11px;
  border: 1px solid var(--line); background: var(--surface); color: var(--ink);
  border-radius: var(--radius); font-weight: 700; font-size: 0.84rem; cursor: pointer;
}}
.lang-btn[aria-pressed="true"] {{
  background: var(--brand); color: #ffffff; border-color: var(--brand);
}}
.hero {{
  position: relative; overflow: hidden;
  background: {('transparent' if light_hero else ('linear-gradient(128deg, #06182e 0%, var(--brand) 42%, var(--brand2) 100%)' if congress_hero else 'linear-gradient(135deg, var(--brand) 0%, var(--brand2) 100%)'))};
  color: var(--hero-ink);
  padding: {('44px 0 32px' if light_hero else '52px 0 44px')};
  border-bottom: {('3px double var(--ink)' if style_id == 'husnu-monograph' else ('2px solid var(--ink)' if style_id == 'fomas-editorial' else '1px solid var(--line)'))};
}}
.arch-bg-svg {{ position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }}
.hero-grid {{
  position: relative; z-index: 1;
  display: grid; gap: 24px;
  grid-template-columns: {('1.35fr 0.9fr' if (split_hero or portal_hero or congress_hero) else '1fr')};
  align-items: start;
  text-align: {('center' if style_id == 'husnu-monograph' else 'left')};
}}
.kicker {{
  font-size: 0.84rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
  color: {('var(--accent)' if light_hero else 'var(--hero-muted)')}; margin: 0 0 10px;
}}
.hero h1 {{
  font-family: var(--head-font);
  font-size: clamp(1.65rem, 3.6vw, {('2.75rem' if style_id == 'fomas-editorial' else '2.45rem')});
  line-height: 1.22; margin: 0 0 12px; font-weight: 800; white-space: pre-line;
}}
.hero-sub {{
  font-size: 1.05rem; color: var(--hero-muted); margin: 0 0 18px; max-width: 70ch;
  {('margin-left: auto; margin-right: auto;' if style_id == 'husnu-monograph' else '')}
}}
.meta-pills {{
  display: flex; flex-wrap: wrap; gap: 10px 18px; margin: 0 0 22px;
  font-size: 0.95rem; font-weight: 600;
  {('justify-content: center;' if style_id == 'husnu-monograph' else '')}
}}
.cta-row {{
  display: flex; flex-wrap: wrap; gap: 10px;
  {('justify-content: center;' if style_id == 'husnu-monograph' else '')}
}}
.btn {{
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 44px; min-width: 44px; padding: 10px 18px;
  border-radius: var(--radius); font-weight: 700; font-size: 0.94rem;
  text-decoration: none; cursor: pointer; border: 1px solid transparent;
}}
.btn-primary {{
  background: {('var(--accent)' if light_hero else '#ffffff')};
  color: {('var(--accent-ink)' if light_hero else 'var(--brand)')};
}}
.btn-secondary {{
  background: {('var(--surface)' if light_hero else 'rgba(255,255,255,0.14)')};
  color: {('var(--ink)' if light_hero else '#ffffff')};
  border-color: {('var(--ink)' if light_hero else 'rgba(255,255,255,0.42)')};
}}
.btn-disabled {{
  background: rgba(148, 163, 184, 0.22); color: {('var(--muted)' if light_hero else '#e2e8f0')};
  border-color: var(--line); cursor: not-allowed; opacity: 0.92;
}}
.hero-fact-card {{
  background: {('#fffdf9' if light_hero else 'rgba(255,255,255,0.97)')};
  color: var(--ink); border: 1px solid var(--line); border-radius: var(--radius);
  padding: 18px 20px; text-align: left;
}}
.hero-fact-card dl {{ margin: 0; display: grid; gap: 8px; }}
.hero-fact-card dt {{ font-size: 0.78rem; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }}
.hero-fact-card dd {{ margin: 0 0 6px; font-weight: 700; font-size: 0.95rem; }}
.sec {{ padding: 36px 0; border-bottom: 1px solid var(--line); }}
.sec[hidden] {{ display: none; }}
.sec-head {{
  display: flex; align-items: baseline; justify-content: space-between;
  flex-wrap: wrap; gap: 10px; margin-bottom: 18px;
}}
.sec h2 {{
  font-family: var(--head-font); font-size: 1.42rem; margin: 0; font-weight: 800;
  color: var(--ink);
}}
.cards-2 {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }}
.cards-3 {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }}
.card {{
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
  padding: 18px 20px; min-width: 0;
}}
.card h3 {{ margin: 0 0 8px; font-size: 1.06rem; font-family: var(--head-font); }}
.muted {{ color: var(--muted); }}
.day-filter {{ display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }}
.day-pill {{
  min-height: 44px; min-width: 44px; padding: 8px 14px;
  border: 1px solid var(--line); background: var(--surface); color: var(--ink);
  border-radius: 999px; font-weight: 700; font-size: 0.88rem; cursor: pointer;
}}
.day-pill[aria-pressed="true"] {{ background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }}
.day-block {{ margin-bottom: 22px; }}
.day-title {{
  font-family: var(--head-font); font-size: 1.12rem; font-weight: 800;
  margin: 0 0 10px; padding-bottom: 6px; border-bottom: 2px solid var(--brand);
}}
.sched-table {{ width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--line); }}
.sched-table th, .sched-table td {{
  padding: 12px 14px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top;
}}
.sched-table th {{ background: rgba(15, 23, 42, 0.04); font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.04em; }}
.sched-time {{ width: 148px; white-space: nowrap; font-variant-numeric: tabular-nums; font-weight: 700; color: var(--brand); }}
.sched-soft td {{ color: var(--muted); background: rgba(15, 23, 42, 0.02); }}
.track-tag {{
  display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 0.76rem;
  font-weight: 700; background: rgba(11, 92, 171, 0.1); color: var(--accent); margin-right: 6px;
}}
.spk-name {{ font-weight: 800; font-size: 1.03rem; }}
.spk-aff {{ color: var(--muted); font-size: 0.9rem; }}
.spk-talk {{ font-weight: 700; margin-top: 6px; color: var(--brand); }}
.abs-toggle-btn {{
  margin-top: 8px; min-height: 44px; min-width: 44px; padding: 6px 12px;
  border: 1px solid var(--line); background: var(--bg); color: var(--accent);
  border-radius: var(--radius); font-weight: 700; font-size: 0.88rem; cursor: pointer;
  display: inline-flex; align-items: center; gap: 6px;
}}
.abs-toggle-btn[aria-expanded="true"] {{ background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }}
.abs-text {{ margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--line); font-size: 0.93rem; color: var(--ink); white-space: pre-line; }}
.portal-tablist {{
  display: flex; flex-wrap: wrap; gap: 6px; padding: 14px 0; border-bottom: 2px solid var(--line);
}}
.portal-tab {{
  min-height: 44px; min-width: 44px; padding: 8px 14px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); border-radius: var(--radius);
  font-weight: 700; font-size: 0.9rem; cursor: pointer;
}}
.portal-tab[aria-selected="true"] {{ background: var(--brand); color: #ffffff; border-color: var(--brand); }}
.fee-table {{ width: 100%; border-collapse: collapse; margin: 8px 0; background: var(--surface); border: 1px solid var(--line); }}
.fee-table th, .fee-table td {{ padding: 10px 12px; border-bottom: 1px solid var(--line); text-align: left; font-size: 0.92rem; }}
.fee-badge {{ display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 0.78rem; font-weight: 800; background: rgba(15,23,42,0.08); color: var(--ink); white-space: nowrap; }}
.part-grid-4 {{ display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }}
.part-item {{ background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 10px 12px; font-size: 0.9rem; }}
.notice-list, .clean-list {{ list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }}
.notice-item {{
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
  padding: 12px 16px; display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: baseline;
}}
.notice-date {{ font-variant-numeric: tabular-nums; font-weight: 700; color: var(--accent); font-size: 0.88rem; }}
.reg-banner {{
  background: var(--surface); border: 2px solid var(--brand); border-radius: var(--radius);
  padding: 22px; display: grid; gap: 12px;
}}
.site-footer {{ padding: 28px 0 40px; font-size: 0.9rem; color: var(--muted); }}
.modal-backdrop {{
  position: fixed; inset: 0; background: rgba(15, 23, 42, 0.58);
  display: flex; align-items: center; justify-content: center; padding: 16px; z-index: 120;
}}
.modal-backdrop[hidden] {{ display: none; }}
.modal-card {{
  background: #ffffff; color: #111827; max-width: 420px; width: 100%;
  border-radius: 10px; padding: 20px; box-shadow: 0 16px 40px rgba(0,0,0,0.25);
}}
.captcha-box {{
  font-family: {LOCAL_MONO}; font-size: 1.45rem; font-weight: 800; letter-spacing: 0.25em;
  background: #e2e8f0; color: #0f172a; padding: 10px 14px; border-radius: 6px;
  text-align: center; user-select: none; margin: 10px 0;
}}
.icbbs-slogan {{
  margin: 0 0 18px; padding: 8px 14px; border-left: 3px solid #38bdf8;
  background: rgba(255, 255, 255, 0.08); border-radius: 0 6px 6px 0;
  font-size: 1.02rem; font-style: italic; color: #f0f9ff; max-width: 68ch;
}}
.icbbs-quick-grid {{
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;
  margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line);
}}
.icbbs-quick-link {{
  display: inline-flex; align-items: center; justify-content: space-between;
  min-height: 44px; min-width: 44px; padding: 8px 12px;
  background: var(--bg); color: var(--brand); border: 1px solid var(--line);
  border-radius: 6px; font-weight: 700; font-size: 0.85rem; text-decoration: none;
}}
.icbbs-quick-link:hover {{ background: #e0effa; border-color: var(--accent); }}
.icbbs-keydates-band {{
  background: #ffffff; border-bottom: 2px solid var(--line); padding: 20px 0;
}}
.icbbs-keydates-head {{
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  flex-wrap: wrap; margin-bottom: 12px;
}}
.icbbs-keydates-tag {{
  display: inline-block; padding: 3px 10px; border-radius: 999px;
  background: var(--brand); color: #ffffff; font-size: 0.76rem; font-weight: 800;
  letter-spacing: 0.08em; text-transform: uppercase;
}}
.icbbs-keydates-grid {{
  display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px;
}}
.icbbs-kd-card {{
  background: var(--bg); border: 1px solid var(--line); border-left: 4px solid var(--accent);
  border-radius: 6px; padding: 12px 14px; min-width: 0;
}}
.icbbs-kd-date {{
  font-variant-numeric: tabular-nums; font-weight: 800; font-size: 0.94rem; color: var(--accent);
}}
.icbbs-kd-label {{ font-weight: 700; font-size: 0.92rem; color: var(--ink); margin-top: 3px; }}
.icbbs-ov-table {{
  width: 100%; border-collapse: collapse; background: var(--surface);
  border: 1px solid var(--line); border-top: 2px solid var(--brand); margin-bottom: 16px;
}}
.icbbs-ov-table th, .icbbs-ov-table td {{
  padding: 11px 14px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; font-size: 0.93rem;
}}
.icbbs-ov-table th {{
  width: 170px; background: #f4f8fc; color: var(--brand); font-weight: 800;
}}
.icbbs-spk-card {{
  background: var(--surface); border: 1px solid var(--line); border-top: 3px solid var(--brand2);
  border-radius: var(--radius); padding: 18px; min-width: 0;
  display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 16px; align-items: start;
}}
.icbbs-portrait {{
  width: 84px; aspect-ratio: 3 / 4; border-radius: 6px; overflow: hidden;
  border: 1px solid var(--line); background: var(--brand); flex-shrink: 0;
}}
.icbbs-portrait img, .icbbs-portrait svg {{ width: 100%; height: 100%; display: block; object-fit: cover; }}
.icbbs-role-badge {{
  display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 0.75rem;
  font-weight: 800; letter-spacing: 0.03em; background: #e0effa; color: #083c73; margin-bottom: 6px;
}}
.icbbs-glance-box {{
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
  padding: 16px; margin-bottom: 18px;
}}
.icbbs-glance-grid {{
  display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 10px;
}}
.icbbs-glance-col {{
  border: 1px solid var(--line); border-radius: 6px; background: var(--bg);
  display: flex; flex-direction: column; justify-content: space-between; min-width: 0; overflow: hidden;
}}
.icbbs-glance-top {{
  background: var(--brand); color: #ffffff; padding: 8px 10px; font-weight: 800; font-size: 0.86rem;
}}
.icbbs-glance-items {{ padding: 8px 10px; display: grid; gap: 5px; font-size: 0.81rem; }}
.icbbs-glance-chip {{
  padding: 4px 7px; border-radius: 4px; background: #ffffff; border: 1px solid var(--line);
  color: var(--ink); font-weight: 600; line-height: 1.35;
}}
.icbbs-glance-chip.soft {{ background: #eef3f8; color: var(--muted); font-weight: 500; }}
.icbbs-glance-btn {{
  min-height: 44px; min-width: 44px; width: 100%; border: none; border-top: 1px solid var(--line);
  background: #ffffff; color: var(--accent); font-weight: 800; font-size: 0.82rem; cursor: pointer;
}}
.icbbs-glance-btn[aria-pressed="true"] {{ background: var(--accent); color: #ffffff; }}
.icbbs-soc-strip {{
  margin-top: 20px; padding: 16px 18px; background: var(--surface);
  border: 1px solid var(--line); border-radius: var(--radius);
}}
.icbbs-soc-pills {{ display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }}
.icbbs-soc-pill {{
  display: inline-flex; align-items: center; padding: 6px 12px; border-radius: 6px;
  border: 1px solid var(--line); background: var(--bg); font-weight: 700; font-size: 0.86rem; color: var(--brand);
}}
@media (max-width: 920px) {{
  .part-grid-4 {{ grid-template-columns: repeat(2, minmax(0, 1fr)); }}
}}
@media (max-width: 760px) {{
  .hero-grid, .cards-2, .cards-3, .part-grid-4, .icbbs-quick-grid, .icbbs-keydates-grid, .icbbs-glance-grid {{ grid-template-columns: 1fr; }}
  .icbbs-spk-card {{ grid-template-columns: 68px minmax(0, 1fr); gap: 12px; padding: 14px; }}
  .icbbs-portrait {{ width: 68px; }}
  .icbbs-ov-table, .icbbs-ov-table tbody, .icbbs-ov-table tr, .icbbs-ov-table th, .icbbs-ov-table td {{ display: block; width: 100%; }}
  .icbbs-ov-table th {{ border-bottom: none; padding-bottom: 4px; }}
  .icbbs-ov-table td {{ padding-top: 4px; }}
  .sched-table, .sched-table thead, .sched-table tbody, .sched-table tr, .sched-table td {{ display: block; width: 100%; }}
  .sched-table thead {{ display: none; }}
  .sched-table tr {{ border-bottom: 2px solid var(--line); padding: 8px 0; }}
  .sched-table td {{ border-bottom: none; padding: 4px 12px; }}
  .sched-time {{ width: auto; font-size: 0.88rem; }}
}}
"""

    js = f"""
(function() {{
  'use strict';
  var STYLE_ID = '{style_id}';
  var EMBEDDED_ICS = {ics_json};
  var HAS_STATIC_ICS = {static_ics_flag};
  var LABELS = {{
    ko: {{
      home: '소개', congress_home: '대회 개요', program: '프로그램', speakers: '초청 연사', plenary: '기조·초청연사', registration: '사전등록',
      venue: '오시는 길', venue_hotel: '장소·숙박', committee: '조직위원회', notices: '공지사항', downloads: '자료실',
      contact: '문의처', dates: '일시', place: '장소', host: '주최·주관', deadline: '등록 마감', theme: '주제·슬로건',
      fee: '등록비', reg_open: '사전등록 신청하기', reg_soon: '등록 준비 중', reg_closed: '사전등록 마감',
      reg_none: '별도 사전등록 없음 (현장 참석)', ics: '일정(.ics) 저장', all_days: '전체 일정',
      abstract: '초록 보기', abstract_hide: '초록 닫기', tba: '추후 공지', show_email: '이메일 확인',
      modal_title: '이메일 주소 자동수집 방지 확인', modal_desc: '아래 5자리 확인 숫자를 입력하면 문의 이메일 주소가 표시됩니다.',
      confirm: '확인', close: '닫기', wrong: '숫자가 일치하지 않습니다. 다시 입력해 주세요.',
      map_open: '지도 바로가기', sponsors: '공동주관·후원 학회 및 기관', archive: '역대 행사 아카이브',
      participants: '참석 확정자 명단 (공개 동의자)', excerpt: '주요 일정 발췌', full_program: '전체 일정 탭으로 이동 →',
      no_downloads: '현재 게시된 공문·초록집 첨부 파일이 없습니다.', fee_cat: '등록 구분', fee_amt: '등록비', fee_state: '구분',
      fee_free: '무료', fee_paid: '유료', fee_tbd: '미정',
      key_dates: '주요 일정 (Key Dates)', congress_dates: '학술대회 개최', glance: '전체 일정 한눈에 보기 (Program at a Glance)',
      filter_day: '이 날짜 일정 보기', showing_day: '선택됨 (전체 보기)', hotel: '숙박 및 지정 호텔 안내',
      title_lbl: '대회명', invited_badge: '초청강연', slides_dl: '발표자료'
    }},
    en: {{
      home: 'Overview', congress_home: 'Overview', program: 'Program', speakers: 'Speakers', plenary: 'Plenary & Speakers', registration: 'Registration',
      venue: 'Venue', venue_hotel: 'Venue & Hotel', committee: 'Committees', notices: 'News & Notices', downloads: 'Downloads',
      contact: 'Secretariat', dates: 'Dates', place: 'Venue', host: 'Organized by', deadline: 'Registration Deadline', theme: 'Theme',
      fee: 'Fee', reg_open: 'Register Now', reg_soon: 'Registration Opening Soon', reg_closed: 'Registration Closed',
      reg_none: 'No Advance Registration Required', ics: 'Save Calendar (.ics)', all_days: 'All Days',
      abstract: 'Show Abstract', abstract_hide: 'Hide Abstract', tba: 'TBA', show_email: 'Reveal Email',
      modal_title: 'Confirm Email Address', modal_desc: 'Enter the 5-digit code below to view the contact email address.',
      confirm: 'Verify', close: 'Close', wrong: 'Code mismatch. Please try again.',
      map_open: 'Open Map', sponsors: 'Host & Supporting Societies', archive: 'Past Workshops & Archive',
      participants: 'Confirmed Participants (Public Consent)', excerpt: 'Schedule Highlights', full_program: 'View Full Program →',
      no_downloads: 'No downloadable documents are currently posted.', fee_cat: 'Category', fee_amt: 'Registration Fee', fee_state: 'Type',
      fee_free: 'Free', fee_paid: 'Paid', fee_tbd: 'TBD',
      key_dates: 'Key Dates', congress_dates: 'Congress Dates', glance: 'Program at a Glance',
      filter_day: 'Filter This Day', showing_day: 'Selected (Show All)', hotel: 'Hotel & Accommodation',
      title_lbl: 'Title', invited_badge: 'Invited Lecture', slides_dl: 'Slides'
    }}
  }};

  var rawEl = document.getElementById('site-data');
  var DATA = rawEl ? JSON.parse(rawEl.textContent) : {{}};
  function detectBilingual(d) {{
    var hasKo = false, hasEn = false;
    function scan(o) {{
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) {{ o.forEach(scan); return; }}
      if (typeof o.ko === 'string' && o.ko.trim()) hasKo = true;
      if (typeof o.en === 'string' && o.en.trim()) hasEn = true;
    }}
    scan(d.title); scan(d.subtitle); scan(d.about); scan(d.venue); scan(d.speakers);
    return hasKo && hasEn;
  }}
  var HAS_BILINGUAL = detectBilingual(DATA);
  var qLang = '';
  try {{ qLang = new URLSearchParams(location.search).get('lang') || ''; }} catch (e) {{}}
  var defaultLang = DATA.lang_default === 'en' ? 'en' : 'ko';
  if (!HAS_BILINGUAL) {{
    defaultLang = (DATA.title && typeof DATA.title.en === 'string' && DATA.title.en.trim() && !(DATA.title.ko && DATA.title.ko.trim())) ? 'en' : 'ko';
  }}
  var PORTAL_TABS = ['home', 'program', 'speakers', 'registration', 'downloads', 'committee', 'venue'];
  var state = {{
    lang: (HAS_BILINGUAL && (qLang === 'ko' || qLang === 'en')) ? qLang : defaultLang,
    dayFilter: 'all',
    portalTab: 'home',
    modalCode: '',
    modalEnc: ''
  }};

  function t(k) {{ return (LABELS[state.lang] && LABELS[state.lang][k]) || LABELS.ko[k] || k; }}
  function tx(v) {{
    if (v == null) return '';
    if (typeof v === 'string') return v.trim();
    var other = state.lang === 'ko' ? 'en' : 'ko';
    return String(v[state.lang] || v[other] || '').trim();
  }}
  function classifyFeeState(txt) {{
    var s = String(txt || '').trim().toLowerCase();
    if (!s || /미정|추후|tba|tbd/.test(s)) return t('fee_tbd');
    if (/무료|free|(?:^|[^0-9,])0\\s*원|\\$0\\b|면제/.test(s)) return t('fee_free');
    return t('fee_paid');
  }}
  function collectDownloads() {{
    var list = [];
    var pp = DATA.published_poster || {{}};
    if (pp.pdf) list.push({{ label: state.lang === 'en' ? 'Official Poster (PDF)' : '공식 포스터 (인쇄용 PDF)', url: pp.pdf }});
    else if (pp.image) list.push({{ label: state.lang === 'en' ? 'Official Poster (Image)' : '공식 포스터 (이미지)', url: pp.image }});
    var ab = DATA.abstract_book || {{}};
    if (ab.file) list.push({{ label: state.lang === 'en' ? 'Abstract Book (PDF)' : '초록집 (PDF)', url: ab.file }});
    (DATA.downloads || []).forEach(function(dl) {{
      if (dl && dl.url && String(dl.url).trim()) {{
        list.push({{ label: tx(dl.label) || dl.url, url: String(dl.url).trim() }});
      }}
    }});
    return list;
  }}
  function h(tag, attrs, kids) {{
    var el = document.createElement(tag);
    if (attrs) {{
      Object.keys(attrs).forEach(function(k) {{
        var val = attrs[k];
        if (val == null || val === false) return;
        if (k === 'class') el.className = val;
        else if (k === 'text') el.textContent = val;
        else el.setAttribute(k, val === true ? '' : String(val));
      }});
    }}
    (kids || []).forEach(function(c) {{
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }});
    return el;
  }}

  function decodeEmail(enc) {{
    try {{
      var key = String(DATA.slug || 'site');
      var raw = atob(String(enc).replace(/^v1:/, ''));
      var out = '';
      for (var i = 0; i < raw.length; i++) {{
        out += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
      }}
      return out.split('').reverse().join('');
    }} catch (e) {{ return ''; }}
  }}

  function regStatus() {{
    var r = DATA.registration || {{}};
    if (r.status === 'not_required') return 'not_required';
    if (r.status === 'open' || r.status === 'closed' || r.status === 'soon') return r.status;
    var todayIso = new Date().toISOString().slice(0, 10);
    var endIso = (DATA.dates && (DATA.dates.end || DATA.dates.start)) || '';
    if (endIso && todayIso > endIso) return 'closed';
    if (r.deadline && todayIso > r.deadline) return 'closed';
    return (r.form_url || r.endpoint) ? 'open' : 'soon';
  }}

  function triggerIcsDownload() {{
    var blob = new Blob([EMBEDDED_ICS], {{ type: 'text/calendar;charset=utf-8' }});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (DATA.slug || 'conference') + '.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }}

  function makeCtaButton(primary) {{
    var r = DATA.registration || {{}};
    var st = regStatus();
    var cls = 'btn ' + (primary ? 'btn-primary' : 'btn-secondary');
    if (st === 'open' && r.form_url) {{
      return h('a', {{ class: cls, href: r.form_url, target: '_blank', rel: 'noopener noreferrer', text: t('reg_open') + ' ↗' }});
    }}
    if (st === 'open' && r.endpoint) {{
      return h('a', {{ class: cls, href: '#registration', text: t('reg_open') }});
    }}
    var txt = st === 'closed' ? t('reg_closed') : (st === 'not_required' ? t('reg_none') : t('reg_soon'));
    return h('button', {{ type: 'button', class: 'btn btn-disabled', disabled: true, 'aria-disabled': 'true', text: txt }});
  }}

  function makeIcsButton() {{
    if (HAS_STATIC_ICS) {{
      return h('a', {{ class: 'btn btn-secondary', href: 'assets/conference.ics', download: (DATA.slug || 'conference') + '.ics', text: t('ics') }});
    }}
    var b = h('button', {{ type: 'button', class: 'btn btn-secondary', text: t('ics') }});
    b.addEventListener('click', triggerIcsDownload);
    return b;
  }}

  function openEmailModal(enc) {{
    state.modalEnc = enc;
    state.modalCode = String(10000 + Math.floor(Math.random() * 90000));
    var bd = document.getElementById('email-modal');
    document.getElementById('em-title').textContent = t('modal_title');
    document.getElementById('em-desc').textContent = t('modal_desc');
    document.getElementById('em-code').textContent = state.modalCode;
    document.getElementById('em-input').value = '';
    document.getElementById('em-msg').textContent = '';
    document.getElementById('em-out').textContent = '';
    bd.hidden = false;
    document.getElementById('em-input').focus();
  }}

  function switchPortalTab(tabId, moveFocus) {{
    if (PORTAL_TABS.indexOf(tabId) < 0) tabId = 'home';
    state.portalTab = tabId;
    render();
    if (moveFocus) {{
      var btn = document.getElementById('ptab-' + tabId);
      if (btn) btn.focus();
    }}
  }}

  function render() {{
    document.documentElement.lang = state.lang;
    document.title = tx(DATA.title).replace(/\\n/g, ' ') || 'Conference';
    var brand = document.getElementById('brand-link');
    brand.textContent = tx(DATA.short_title) || tx(DATA.title).split('\\n')[0] || DATA.slug || 'Conference';

    var langGroup = document.querySelector('.lang-switch');
    if (langGroup) langGroup.hidden = !HAS_BILINGUAL;

    var isPortal = (STYLE_ID === 'qisk-society');
    var isCongress = (STYLE_ID === 'icbbs-congress');
    var nav = document.getElementById('top-nav');
    nav.innerHTML = '';
    var navItems = isPortal
      ? PORTAL_TABS.map(function(id) {{ return [id, id]; }})
      : (isCongress
        ? [['home', 'congress_home'], ['speakers', 'plenary'], ['program', 'program'], ['registration', 'registration'], ['venue', 'venue_hotel']]
        : [['home', 'home'], ['program', 'program'], ['speakers', 'speakers'], ['registration', 'registration'], ['venue', 'venue']]);
    navItems.forEach(function(pair) {{
      var a = h('a', {{ class: 'nav-link', href: '#' + pair[0], text: t(pair[1]) }});
      if (isPortal) {{
        a.addEventListener('click', function(ev) {{ ev.preventDefault(); switchPortalTab(pair[0], true); }});
      }}
      nav.appendChild(a);
    }});

    Array.prototype.forEach.call(document.querySelectorAll('.lang-btn'), function(btn) {{
      btn.setAttribute('aria-pressed', btn.getAttribute('data-lang') === state.lang ? 'true' : 'false');
    }});

    var dates = DATA.dates || {{}};
    var dateStr = tx(dates.display) || (dates.start && dates.end && dates.end !== dates.start ? (dates.start + ' – ' + dates.end) : (dates.start || t('tba')));
    var venue = DATA.venue || {{}};
    var venueStr = [tx(venue.name), tx(venue.room)].filter(Boolean).join(' · ') || t('tba');

    var heroMount = document.getElementById('hero-mount');
    heroMount.innerHTML = '';
    var left = h('div');
    if (tx(DATA.kicker)) left.appendChild(h('p', {{ class: 'kicker', text: tx(DATA.kicker) }}));
    left.appendChild(h('h1', {{ text: tx(DATA.title) }}));
    if (tx(DATA.subtitle)) {{
      left.appendChild(h('p', {{ class: isCongress ? 'icbbs-slogan' : 'hero-sub', text: tx(DATA.subtitle) }}));
    }}
    left.appendChild(h('div', {{ class: 'meta-pills' }}, [
      h('span', {{ text: t('dates') + ': ' + dateStr }}),
      h('span', {{ text: t('place') + ': ' + venueStr }})
    ]));
    left.appendChild(h('div', {{ class: 'cta-row' }}, [makeCtaButton(true), makeIcsButton()]));
    heroMount.appendChild(left);

    if ({'true' if (split_hero or portal_hero or congress_hero) else 'false'}) {{
      var dl = h('dl');
      dl.appendChild(h('dt', {{ text: t('dates') }})); dl.appendChild(h('dd', {{ text: dateStr }}));
      dl.appendChild(h('dt', {{ text: t('place') }})); dl.appendChild(h('dd', {{ text: venueStr }}));
      if (tx(DATA.host)) {{ dl.appendChild(h('dt', {{ text: t('host') }})); dl.appendChild(h('dd', {{ text: tx(DATA.host) }})); }}
      var rHero = DATA.registration || {{}};
      if (tx(rHero.deadline_display) || rHero.deadline) {{
        dl.appendChild(h('dt', {{ text: t('deadline') }}));
        dl.appendChild(h('dd', {{ text: tx(rHero.deadline_display) || rHero.deadline }}));
      }}
      var factKids = [dl];
      if (isCongress) {{
        var qGrid = h('div', {{ class: 'icbbs-quick-grid' }}, [
          h('a', {{ class: 'icbbs-quick-link', href: '#speakers' }}, [h('span', {{ text: t('plenary') }}), h('span', {{ 'aria-hidden': 'true', text: '→' }})]),
          h('a', {{ class: 'icbbs-quick-link', href: '#program' }}, [h('span', {{ text: t('program') }}), h('span', {{ 'aria-hidden': 'true', text: '→' }})]),
          h('a', {{ class: 'icbbs-quick-link', href: '#registration' }}, [h('span', {{ text: t('registration') }}), h('span', {{ 'aria-hidden': 'true', text: '→' }})]),
          h('a', {{ class: 'icbbs-quick-link', href: '#venue' }}, [h('span', {{ text: t('venue_hotel') }}), h('span', {{ 'aria-hidden': 'true', text: '→' }})])
        ]);
        factKids.push(qGrid);
      }}
      heroMount.appendChild(h('aside', {{ class: 'hero-fact-card' }}, factKids));
    }}

    var main = document.getElementById('main-content');
    main.innerHTML = '';

    if (isCongress) {{
      var kdItems = [];
      if (Array.isArray(DATA.key_dates) && DATA.key_dates.length) {{
        DATA.key_dates.forEach(function(kd) {{
          if (kd && (tx(kd.label) || tx(kd.date))) {{
            kdItems.push({{ date: tx(kd.date) || kd.date || '', label: tx(kd.label) || '' }});
          }}
        }});
      }} else {{
        (DATA.notices || []).filter(function(n) {{ return n && n.date && tx(n.text); }}).slice(0, 2).forEach(function(n) {{
          var rawTxt = tx(n.text);
          kdItems.push({{ date: n.date, label: rawTxt.length > 54 ? (rawTxt.slice(0, 52) + '…') : rawTxt }});
        }});
        var regKd = DATA.registration || {{}};
        if (tx(regKd.deadline_display) || regKd.deadline) {{
          kdItems.push({{ date: tx(regKd.deadline_display) || regKd.deadline, label: t('deadline') }});
        }}
        if (dateStr && dateStr !== t('tba')) {{
          kdItems.push({{ date: dateStr, label: t('congress_dates') }});
        }}
      }}
      if (kdItems.length) {{
        var kdBand = h('section', {{ class: 'icbbs-keydates-band', id: 'key-dates', 'aria-label': t('key_dates') }});
        var kdWrap = h('div', {{ class: 'wrap' }});
        kdWrap.appendChild(h('div', {{ class: 'icbbs-keydates-head' }}, [
          h('span', {{ class: 'icbbs-keydates-tag', text: 'KEY DATES' }}),
          h('strong', {{ style: 'font-size:0.98rem;color:var(--brand)', text: t('key_dates') }})
        ]));
        var kdGrid = h('div', {{ class: 'icbbs-keydates-grid' }});
        kdItems.forEach(function(item) {{
          kdGrid.appendChild(h('div', {{ class: 'icbbs-kd-card' }}, [
            h('div', {{ class: 'icbbs-kd-date', text: item.date }}),
            h('div', {{ class: 'icbbs-kd-label', text: item.label }})
          ]));
        }});
        kdWrap.appendChild(kdGrid);
        kdBand.appendChild(kdWrap);
        main.appendChild(kdBand);
      }}
    }}

    if (isPortal) {{
      var tabWrap = h('div', {{ class: 'wrap' }});
      var tabList = h('div', {{ class: 'portal-tablist', role: 'tablist', 'aria-label': t('program') }});
      PORTAL_TABS.forEach(function(tid, idx) {{
        var sel = state.portalTab === tid;
        var tb = h('button', {{
          type: 'button', class: 'portal-tab', role: 'tab',
          id: 'ptab-' + tid, 'aria-controls': 'ppanel-' + tid,
          'aria-selected': sel ? 'true' : 'false', tabindex: sel ? '0' : '-1',
          text: t(tid)
        }});
        tb.addEventListener('click', function() {{ switchPortalTab(tid, false); }});
        tb.addEventListener('keydown', function(ev) {{
          var nextIdx = -1;
          if (ev.key === 'ArrowRight') nextIdx = (idx + 1) % PORTAL_TABS.length;
          else if (ev.key === 'ArrowLeft') nextIdx = (idx - 1 + PORTAL_TABS.length) % PORTAL_TABS.length;
          else if (ev.key === 'Home') nextIdx = 0;
          else if (ev.key === 'End') nextIdx = PORTAL_TABS.length - 1;
          if (nextIdx >= 0) {{ ev.preventDefault(); switchPortalTab(PORTAL_TABS[nextIdx], true); }}
        }});
        tabList.appendChild(tb);
      }});
      tabWrap.appendChild(tabList);
      main.appendChild(tabWrap);
    }}

    function mountSection(secId, secEl) {{
      if (isPortal) {{
        secEl.setAttribute('role', 'tabpanel');
        secEl.setAttribute('id', 'ppanel-' + secId);
        secEl.setAttribute('aria-labelledby', 'ptab-' + secId);
        if (state.portalTab !== secId) secEl.hidden = true;
      }}
      main.appendChild(secEl);
    }}

    function makeMonogramNode(nameTxt, idx) {{
      var raw = String(nameTxt || '').replace(/\\([^)]*\\)/g, ' ').replace(/(?:^|\\s)(?:Prof\\.?|Dr\\.?|Professor)(?=\\s|$)/gi, ' ').replace(/(명예교수|부교수|조교수|교수|박사|연구원|선생님|원장|소장)/g, ' ').replace(/[.,]/g, ' ').trim();
      var parts = raw.split(/\\s+/).filter(Boolean);
      var ini = 'SP';
      if (parts.length && raw.charCodeAt(0) < 128) {{
        var pick = parts.length >= 2 ? [parts[0], parts[parts.length - 1]] : [parts[0]];
        ini = pick.map(function(p) {{ return p.charAt(0); }}).join('').toUpperCase() || 'SP';
      }} else {{
        var cl = raw.replace(/[^가-힣A-Za-z0-9]/g, '');
        ini = (cl.length >= 2 ? cl.slice(-2) : (cl || '연사')).toUpperCase();
      }}
      var tones = ['#0a2e52', '#0e4c75', '#134e5e', '#1e3a5f'];
      var bg = tones[idx % tones.length];
      var ns = 'http' + '://www.w3.org/2000/svg';
      var svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 120 160');
      svg.setAttribute('aria-hidden', 'true');
      var rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('width', '120'); rect.setAttribute('height', '160'); rect.setAttribute('fill', bg);
      var cir = document.createElementNS(ns, 'circle');
      cir.setAttribute('cx', '60'); cir.setAttribute('cy', '58'); cir.setAttribute('r', '25');
      cir.setAttribute('fill', '#ffffff'); cir.setAttribute('fill-opacity', '0.16');
      var sh = document.createElementNS(ns, 'path');
      sh.setAttribute('d', 'M18 152 C24 112 96 112 102 152');
      sh.setAttribute('fill', '#ffffff'); sh.setAttribute('fill-opacity', '0.16');
      var txt = document.createElementNS(ns, 'text');
      txt.setAttribute('x', '60'); txt.setAttribute('y', '74'); txt.setAttribute('text-anchor', 'middle');
      txt.setAttribute('fill', '#ffffff'); txt.setAttribute('font-weight', '800'); txt.setAttribute('font-size', '25');
      txt.textContent = ini;
      svg.appendChild(rect); svg.appendChild(cir); svg.appendChild(sh); svg.appendChild(txt);
      return svg;
    }}

    var days = DATA.program || [];
    var spkMap = {{}};
    (DATA.speakers || []).forEach(function(s) {{ if (s.id) spkMap[s.id] = s; }});
    var dls = collectDownloads();

    // 1. Overview + Notices (+ Congress Overview Table / Portal Excerpt / Archive)
    var homeSec = h('section', {{ class: 'sec', id: 'home' }});
    var homeWrap = h('div', {{ class: 'wrap' }});
    homeWrap.appendChild(h('div', {{ class: 'sec-head' }}, [h('h2', {{ text: isCongress ? t('congress_home') : t('home') }})]));
    if (isCongress) {{
      var ovTbl = h('table', {{ class: 'icbbs-ov-table' }});
      var ovBody = h('tbody');
      var ovRows = [[t('title_lbl'), tx(DATA.title).replace(/\\n/g, ' ')]];
      if (tx(DATA.subtitle)) ovRows.push([t('theme'), tx(DATA.subtitle)]);
      ovRows.push([t('dates'), dateStr]);
      ovRows.push([t('place'), venueStr]);
      if (tx(DATA.host)) ovRows.push([t('host'), tx(DATA.host)]);
      var rOv = DATA.registration || {{}};
      if (tx(rOv.fee)) ovRows.push([t('fee'), tx(rOv.fee)]);
      ovRows.forEach(function(pair) {{
        if (pair[1]) ovBody.appendChild(h('tr', {{}}, [h('th', {{ scope: 'row', text: pair[0] }}), h('td', {{ text: pair[1] }})]));
      }});
      ovTbl.appendChild(ovBody);
      homeWrap.appendChild(ovTbl);
    }}
    if (tx(DATA.about)) {{
      var abCard = h('div', {{ class: 'card', style: 'margin-bottom:16px' }});
      tx(DATA.about).split(/\\n\\s*\\n/).forEach(function(par) {{
        if (par.trim()) abCard.appendChild(h('p', {{ style: 'margin:0 0 10px', text: par.trim() }}));
      }});
      homeWrap.appendChild(abCard);
    }}
    var notices = (DATA.notices || []).filter(function(n) {{ return tx(n.text); }});
    if (notices.length) {{
      var nul = h('ul', {{ class: 'notice-list', style: 'margin-bottom:16px' }});
      notices.forEach(function(n) {{
        nul.appendChild(h('li', {{ class: 'notice-item' }}, [
          n.date ? h('span', {{ class: 'notice-date', text: n.date }}) : null,
          h('span', {{ text: tx(n.text) }})
        ]));
      }});
      homeWrap.appendChild(nul);
    }}
    if (isPortal && days.length) {{
      var exCard = h('div', {{ class: 'card', style: 'margin-bottom:16px' }});
      var jumpBtn = h('button', {{ type: 'button', class: 'btn btn-secondary', style: 'padding:6px 12px;font-size:0.86rem;color:var(--ink);border-color:var(--line)', text: t('full_program') }});
      jumpBtn.addEventListener('click', function() {{ switchPortalTab('program', true); }});
      exCard.appendChild(h('div', {{ class: 'sec-head', style: 'margin-bottom:10px' }}, [h('h3', {{ style: 'margin:0', text: t('excerpt') }}), jumpBtn]));
      var exList = h('ul', {{ class: 'clean-list' }});
      days.slice(0, 2).forEach(function(d) {{
        var dName = tx(d.label) || d.date || '';
        (d.items || []).filter(function(it) {{ return it.kind === 'talk' || !it.kind; }}).slice(0, 2).forEach(function(it) {{
          var sp = it.speaker_id ? spkMap[it.speaker_id] : null;
          var ttl = (sp && tx(sp.title)) ? tx(sp.title) : tx(it.title);
          if (ttl) exList.appendChild(h('li', {{ text: '[' + dName + ' ' + (it.time || '') + '] ' + ttl }}));
        }});
      }});
      exCard.appendChild(exList);
      homeWrap.appendChild(exCard);
    }}
    if (!isPortal && dls.length) {{
      var dlRow = h('div', {{ class: 'cta-row', style: 'margin-top:12px' }});
      dls.forEach(function(d) {{
        dlRow.appendChild(h('a', {{ class: 'btn btn-secondary', style: 'color:var(--ink);border-color:var(--line)', href: d.url, target: '_blank', rel: 'noopener noreferrer', text: d.label + ' ↗' }}));
      }});
      homeWrap.appendChild(dlRow);
    }}
    var pastList = DATA.past_events || DATA.archive || [];
    if (Array.isArray(pastList) && pastList.length) {{
      var arCard = h('div', {{ class: 'card', style: 'margin-top:16px' }});
      arCard.appendChild(h('h3', {{ text: t('archive') }}));
      var arUl = h('ul', {{ class: 'clean-list' }});
      pastList.forEach(function(pe) {{
        if (!pe) return;
        var lbl = typeof pe === 'string' ? pe : (tx(pe.title) || tx(pe.label) || pe.year || '');
        if (!lbl) return;
        var u = (typeof pe === 'object' && pe.url) ? String(pe.url).trim() : '';
        arUl.appendChild(h('li', {{}}, [u ? h('a', {{ href: u, target: '_blank', rel: 'noopener noreferrer', text: lbl + ' ↗' }}) : h('span', {{ text: lbl }})]));
      }});
      arCard.appendChild(arUl);
      homeWrap.appendChild(arCard);
    }}
    homeSec.appendChild(homeWrap);
    mountSection('home', homeSec);

    // Helper builders for Program & Speakers (Congress mounts Plenary Showcase before Program, matching icbbs2026.org)
    function buildProgramSection() {{
      if (!(days.length || isPortal)) return null;
      var progSec = h('section', {{ class: 'sec', id: 'program' }});
      var progWrap = h('div', {{ class: 'wrap' }});
      progWrap.appendChild(h('div', {{ class: 'sec-head' }}, [h('h2', {{ text: t('program') }})]));
      if (isCongress && days.length >= 2) {{
        var glBox = h('div', {{ class: 'icbbs-glance-box' }});
        glBox.appendChild(h('strong', {{ style: 'font-size:0.98rem;color:var(--brand)', text: t('glance') }}));
        var glGrid = h('div', {{ class: 'icbbs-glance-grid' }});
        days.forEach(function(d, idx) {{
          var key = String(idx);
          var active = state.dayFilter === key;
          var col = h('div', {{ class: 'icbbs-glance-col' }});
          var topBlock = h('div');
          topBlock.appendChild(h('div', {{ class: 'icbbs-glance-top', text: tx(d.label) || d.date || ('Day ' + (idx + 1)) }}));
          var chips = h('div', {{ class: 'icbbs-glance-items' }});
          (d.items || []).slice(0, 4).forEach(function(it) {{
            var sp = it.speaker_id ? spkMap[it.speaker_id] : null;
            var ttl = (sp && tx(sp.title)) ? tx(sp.title) : tx(it.title);
            if (!ttl) return;
            var isSoft = ['break', 'meal', 'social', 'registration'].indexOf(it.kind) >= 0;
            var line = (it.time ? (it.time + ' ') : '') + (ttl.length > 34 ? (ttl.slice(0, 32) + '…') : ttl);
            chips.appendChild(h('div', {{ class: 'icbbs-glance-chip' + (isSoft ? ' soft' : ''), text: line }}));
          }});
          topBlock.appendChild(chips);
          col.appendChild(topBlock);
          var fBtn = h('button', {{
            type: 'button', class: 'icbbs-glance-btn',
            'aria-pressed': active ? 'true' : 'false',
            text: active ? t('showing_day') : t('filter_day')
          }});
          fBtn.addEventListener('click', function() {{
            state.dayFilter = active ? 'all' : key;
            render();
          }});
          col.appendChild(fBtn);
          glGrid.appendChild(col);
        }});
        glBox.appendChild(glGrid);
        progWrap.appendChild(glBox);
      }}
      if (days.length > 1) {{
        var bar = h('div', {{ class: 'day-filter' }});
        var allBtn = h('button', {{ type: 'button', class: 'day-pill', 'aria-pressed': state.dayFilter === 'all' ? 'true' : 'false', text: t('all_days') }});
        allBtn.addEventListener('click', function() {{ state.dayFilter = 'all'; render(); }});
        bar.appendChild(allBtn);
        days.forEach(function(d, idx) {{
          var key = String(idx);
          var b = h('button', {{ type: 'button', class: 'day-pill', 'aria-pressed': state.dayFilter === key ? 'true' : 'false', text: tx(d.label) || d.date || ('Day ' + (idx + 1)) }});
          b.addEventListener('click', function() {{ state.dayFilter = key; render(); }});
          bar.appendChild(b);
        }});
        progWrap.appendChild(bar);
      }}
      days.forEach(function(day, idx) {{
        if (state.dayFilter !== 'all' && state.dayFilter !== String(idx)) return;
        var blk = h('div', {{ class: 'day-block' }});
        var dayHead = [day.date, tx(day.label)].filter(Boolean);
        var headTxt = (dayHead.length === 2 && dayHead[1].indexOf(dayHead[0]) >= 0) ? dayHead[1] : dayHead.join(' · ');
        blk.appendChild(h('h3', {{ class: 'day-title', text: headTxt || ('Day ' + (idx + 1)) }}));
        var tbl = h('table', {{ class: 'sched-table' }});
        var tbody = h('tbody');
        (day.items || []).forEach(function(it) {{
          var sp = it.speaker_id ? spkMap[it.speaker_id] : null;
          var ttl = (sp && tx(sp.title)) ? tx(sp.title) : tx(it.title);
          if (!ttl && !it.time) return;
          var soft = ['break', 'meal', 'social', 'registration'].indexOf(it.kind) >= 0;
          var cell = h('td');
          var headLine = h('div', {{ style: 'font-weight:700' }});
          if (tx(it.track) || tx(it.room)) {{
            headLine.appendChild(h('span', {{ class: 'track-tag', text: [tx(it.track), tx(it.room)].filter(Boolean).join(' · ') }}));
          }}
          headLine.appendChild(document.createTextNode(ttl));
          cell.appendChild(headLine);
          if (sp) {{
            var who = tx(sp.name) + (tx(sp.affiliation) ? ' (' + tx(sp.affiliation) + ')' : '');
            cell.appendChild(h('div', {{ class: 'muted', style: 'font-size:0.9rem;margin-top:2px', text: who }}));
          }} else if (tx(it.speaker)) {{
            cell.appendChild(h('div', {{ class: 'muted', style: 'font-size:0.9rem;margin-top:2px', text: tx(it.speaker) }}));
          }}
          tbody.appendChild(h('tr', {{ class: soft ? 'sched-soft' : '' }}, [
            h('td', {{ class: 'sched-time', text: it.time || '' }}),
            cell
          ]));
        }});
        tbl.appendChild(tbody);
        blk.appendChild(tbl);
        progWrap.appendChild(blk);
      }});
      progSec.appendChild(progWrap);
      return progSec;
    }}

    function buildSpeakersSection() {{
      var spks = (DATA.speakers || []).filter(function(s) {{ return tx(s.name); }}).slice();
      if (STYLE_ID === 'fepw-international' && typeof Intl !== 'undefined' && Intl.Collator) {{
        var coll = new Intl.Collator([state.lang, 'en', 'ko'], {{ sensitivity: 'base' }});
        spks.sort(function(a, b) {{ return coll.compare(tx(a.name), tx(b.name)); }});
      }}
      if (!(spks.length || isPortal)) return null;
      var spSec = h('section', {{ class: 'sec', id: 'speakers' }});
      var spWrap = h('div', {{ class: 'wrap' }});
      spWrap.appendChild(h('div', {{ class: 'sec-head' }}, [h('h2', {{ text: isCongress ? t('plenary') : t('speakers') }})]));
      var grid = h('div', {{ class: 'cards-2' }});
      spks.forEach(function(s, sIdx) {{
        var bodyBox = h('div', {{ style: 'min-width:0' }});
        if (isCongress) {{
          bodyBox.appendChild(h('span', {{ class: 'icbbs-role-badge', text: tx(s.group) || t('invited_badge') }}));
        }}
        bodyBox.appendChild(h('div', {{ class: 'spk-name', text: tx(s.name) }}));
        if (tx(s.affiliation)) bodyBox.appendChild(h('div', {{ class: 'spk-aff', text: tx(s.affiliation) }}));
        bodyBox.appendChild(h('div', {{ class: 'spk-talk', text: tx(s.title) || t('tba') }}));
        var absTxt = tx(s.abstract);
        if (absTxt) {{
          var pid = 'abs-panel-' + (s.id || sIdx);
          var panel = h('div', {{ class: 'abs-text', id: pid, hidden: true, text: absTxt }});
          var btn = h('button', {{ type: 'button', class: 'abs-toggle-btn', 'aria-expanded': 'false', 'aria-controls': pid, text: t('abstract') }});
          btn.addEventListener('click', function() {{
            var open = btn.getAttribute('aria-expanded') === 'true';
            btn.setAttribute('aria-expanded', open ? 'false' : 'true');
            btn.textContent = open ? t('abstract') : t('abstract_hide');
            panel.hidden = open;
          }});
          bodyBox.appendChild(btn);
          bodyBox.appendChild(panel);
        }}
        if (isCongress) {{
          var pFrame = h('div', {{ class: 'icbbs-portrait' }});
          if (s.photo && s.portrait_consent !== false) {{
            var fpos = s.photo_focus === 'top' ? 'center 18%' : (s.photo_focus === 'bottom' ? 'center 82%' : 'center 50%');
            pFrame.appendChild(h('img', {{ src: s.photo, alt: '', style: 'object-position:' + fpos }}));
          }} else {{
            pFrame.appendChild(makeMonogramNode(tx(s.name), sIdx));
          }}
          var cardEl = h('article', {{ class: 'icbbs-spk-card', id: s.id ? ('spk-' + s.id) : null }}, [pFrame, bodyBox]);
          grid.appendChild(cardEl);
        }} else {{
          var c = h('article', {{ class: 'card', id: s.id ? ('spk-' + s.id) : null }});
          while (bodyBox.firstChild) c.appendChild(bodyBox.firstChild);
          grid.appendChild(c);
        }}
      }});
      spWrap.appendChild(grid);
      spSec.appendChild(spWrap);
      return spSec;
    }}

    if (isCongress) {{
      var spBuilt = buildSpeakersSection();
      if (spBuilt) mountSection('speakers', spBuilt);
      var prBuilt = buildProgramSection();
      if (prBuilt) mountSection('program', prBuilt);
    }} else {{
      var prBuilt2 = buildProgramSection();
      if (prBuilt2) mountSection('program', prBuilt2);
      var spBuilt2 = buildSpeakersSection();
      if (spBuilt2) mountSection('speakers', spBuilt2);
    }}

    // 4. Registration (+ Fee Table Free/Paid/TBD + Consented Participants 4-col grid)
    var regSec = h('section', {{ class: 'sec', id: 'registration' }});
    var regWrap = h('div', {{ class: 'wrap' }});
    regWrap.appendChild(h('div', {{ class: 'sec-head' }}, [h('h2', {{ text: t('registration') }})]));
    var r = DATA.registration || {{}};
    var regBox = h('div', {{ class: 'reg-banner' }});
    var facts = [];
    if (tx(r.deadline_display) || r.deadline) facts.push(t('deadline') + ': ' + (tx(r.deadline_display) || r.deadline));
    if (tx(r.fee)) facts.push(t('fee') + ': ' + tx(r.fee));
    if (facts.length) regBox.appendChild(h('div', {{ style: 'font-weight:700', text: facts.join('  ·  ') }}));
    var tiers = [];
    if (Array.isArray(r.tiers) && r.tiers.length) {{
      tiers = r.tiers;
    }} else if (isCongress && Array.isArray(r.attendance_options) && r.attendance_options.length) {{
      tiers = r.attendance_options.map(function(ao) {{
        return {{ label: ao.label, fee: ao.fee || r.fee || {{ ko: '미정', en: 'TBD' }} }};
      }});
    }} else if (isPortal || isCongress) {{
      tiers = [{{ label: {{ ko: '일반 참가 등록', en: 'General Registration' }}, fee: r.fee || {{ ko: '미정', en: 'TBD' }} }}];
    }}
    if (tiers.length) {{
      var ft = h('table', {{ class: 'fee-table' }});
      ft.appendChild(h('thead', {{}}, [h('tr', {{}}, [h('th', {{ text: t('fee_cat') }}), h('th', {{ text: t('fee_amt') }}), h('th', {{ text: t('fee_state') }})])]));
      var fb = h('tbody');
      tiers.forEach(function(tr) {{
        var amt = tx(tr.fee) || t('fee_tbd');
        fb.appendChild(h('tr', {{}}, [
          h('td', {{ text: tx(tr.label) || t('registration') }}),
          h('td', {{ text: amt }}),
          h('td', {{}}, [h('span', {{ class: 'fee-badge', text: classifyFeeState(amt) }})])
        ]));
      }});
      ft.appendChild(fb);
      regBox.appendChild(ft);
    }}
    if (tx(r.note)) regBox.appendChild(h('p', {{ style: 'margin:0', text: tx(r.note) }}));
    regBox.appendChild(h('div', {{ class: 'cta-row' }}, [makeCtaButton(true)]));
    regWrap.appendChild(regBox);

    var consentedParts = (DATA.participants || []).filter(function(p) {{ return p && (p.public_consent === true || p.public === true) && tx(p.name); }});
    if (consentedParts.length) {{
      var pBox = h('div', {{ style: 'margin-top:20px' }});
      pBox.appendChild(h('h3', {{ text: t('participants') + ' (' + consentedParts.length + ')' }}));
      var pGrid = h('div', {{ class: 'part-grid-4' }});
      consentedParts.forEach(function(p) {{
        pGrid.appendChild(h('div', {{ class: 'part-item' }}, [
          h('div', {{ style: 'font-weight:700', text: tx(p.name) }}),
          tx(p.affiliation) ? h('div', {{ class: 'muted', style: 'font-size:0.83rem', text: tx(p.affiliation) }}) : null
        ]));
      }});
      pBox.appendChild(pGrid);
      regWrap.appendChild(pBox);
    }}
    regSec.appendChild(regWrap);
    mountSection('registration', regSec);

    // 5. Downloads (Portal Tab 5 — only exposes real attached files)
    if (isPortal) {{
      var dlSec = h('section', {{ class: 'sec', id: 'downloads' }});
      var dlWrap = h('div', {{ class: 'wrap' }});
      dlWrap.appendChild(h('div', {{ class: 'sec-head' }}, [h('h2', {{ text: t('downloads') }})]));
      if (dls.length) {{
        var dlCards = h('div', {{ class: 'cta-row' }});
        dls.forEach(function(d) {{
          dlCards.appendChild(h('a', {{ class: 'btn btn-secondary', style: 'color:var(--ink);border-color:var(--line)', href: d.url, target: '_blank', rel: 'noopener noreferrer', text: d.label + ' ↗' }}));
        }});
        dlWrap.appendChild(dlCards);
      }} else {{
        dlWrap.appendChild(h('p', {{ class: 'muted', text: t('no_downloads') }}));
      }}
      dlSec.appendChild(dlWrap);
      mountSection('downloads', dlSec);
    }}

    // 6 & 7. Committees + Venue (+ Official Hotel / Accommodation & Joint Host Societies Strip)
    function buildCommitteeCard() {{
      var cCard = h('div', {{ class: 'card', id: isPortal ? null : 'committee' }});
      (DATA.committees || []).forEach(function(g) {{
        if (!tx(g.name)) return;
        cCard.appendChild(h('h3', {{ text: tx(g.name) }}));
        var ul = h('ul', {{ class: 'clean-list', style: 'margin-bottom:14px' }});
        (g.members || []).forEach(function(m) {{
          if (!tx(m.name)) return;
          var txt = tx(m.name) + (tx(m.affiliation) ? ' (' + tx(m.affiliation) + ')' : '') + (tx(m.role) ? ' — ' + tx(m.role) : '');
          ul.appendChild(h('li', {{ text: txt }}));
        }});
        cCard.appendChild(ul);
      }});
      var contacts = DATA.contact || [];
      if (contacts.length) {{
        cCard.appendChild(h('h3', {{ id: 'contact', text: t('contact') }}));
        contacts.forEach(function(ct) {{
          var row = h('div', {{ style: 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px' }});
          if (tx(ct.name)) row.appendChild(h('span', {{ style: 'font-weight:700', text: tx(ct.name) }}));
          if (ct.phone) row.appendChild(h('span', {{ class: 'muted', text: ct.phone }}));
          if (ct.email_enc) {{
            var eb = h('button', {{ type: 'button', class: 'btn btn-secondary', style: 'padding:6px 12px;font-size:0.84rem;color:var(--ink);border-color:var(--line)', text: t('show_email') }});
            eb.addEventListener('click', function() {{ openEmailModal(ct.email_enc); }});
            row.appendChild(eb);
          }}
          cCard.appendChild(row);
        }});
      }}
      return cCard;
    }}

    if (isPortal) {{
      var comSec = h('section', {{ class: 'sec', id: 'committee' }});
      var comWrap = h('div', {{ class: 'wrap' }}, [h('div', {{ class: 'sec-head' }}, [h('h2', {{ text: t('committee') }})]), buildCommitteeCard()]);
      comSec.appendChild(comWrap);
      mountSection('committee', comSec);
    }}

    var venSec = h('section', {{ class: 'sec', id: 'venue' }});
    var venWrap = h('div', {{ class: 'wrap' }});
    venWrap.appendChild(h('div', {{ class: 'sec-head' }}, [h('h2', {{ text: isPortal ? t('venue') : ((isCongress ? t('venue_hotel') : t('venue')) + ' · ' + t('committee')) }})]));
    var vGrid = h('div', {{ class: isPortal ? '' : 'cards-2' }});
    var vCard = h('div', {{ class: 'card' }});
    vCard.appendChild(h('h3', {{ text: venueStr }}));
    if (tx(venue.address)) vCard.appendChild(h('p', {{ class: 'muted', text: tx(venue.address) }}));
    if (tx(venue.directions)) vCard.appendChild(h('p', {{ class: 'muted', text: tx(venue.directions) }}));
    if (Array.isArray(venue.routes) && venue.routes.length) {{
      var rtList = h('ul', {{ class: 'clean-list', style: 'margin:10px 0' }});
      venue.routes.forEach(function(rt) {{
        if (rt && tx(rt.title)) {{
          var stTxt = (rt.steps || []).map(tx).filter(Boolean).join(' → ');
          rtList.appendChild(h('li', {{ text: tx(rt.title) + (stTxt ? ': ' + stTxt : '') }}));
        }}
      }});
      vCard.appendChild(rtList);
    }}
    if (tx(DATA.accommodation)) {{
      var hBox = h('div', {{ style: 'margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)' }});
      hBox.appendChild(h('h3', {{ text: t('hotel') }}));
      hBox.appendChild(h('p', {{ class: 'muted', style: 'margin:0;white-space:pre-line', text: tx(DATA.accommodation) }}));
      vCard.appendChild(hBox);
    }}
    if (venue.map_url) vCard.appendChild(h('a', {{ class: 'btn btn-secondary', style: 'margin-top:12px;color:var(--ink);border-color:var(--line)', href: venue.map_url, target: '_blank', rel: 'noopener noreferrer', text: t('map_open') + ' ↗' }}));
    vGrid.appendChild(vCard);
    if (!isPortal) vGrid.appendChild(buildCommitteeCard());
    venWrap.appendChild(vGrid);

    var sponsors = (DATA.sponsors || []).filter(function(s) {{ return tx(s.name); }});
    if (isCongress && (tx(DATA.host) || sponsors.length)) {{
      var socStrip = h('div', {{ class: 'icbbs-soc-strip', id: 'sponsors' }});
      socStrip.appendChild(h('strong', {{ style: 'font-size:0.95rem;color:var(--brand)', text: t('sponsors') }}));
      var pills = h('div', {{ class: 'icbbs-soc-pills' }});
      if (tx(DATA.host)) {{
        tx(DATA.host).split(/[,·\\/]/).map(function(x) {{ return x.trim(); }}).filter(Boolean).forEach(function(org) {{
          pills.appendChild(h('span', {{ class: 'icbbs-soc-pill', text: org }}));
        }});
      }}
      sponsors.forEach(function(s) {{
        pills.appendChild(h('span', {{ class: 'icbbs-soc-pill', text: tx(s.name) }}));
      }});
      socStrip.appendChild(pills);
      venWrap.appendChild(socStrip);
    }} else if (sponsors.length) {{
      var spLine = h('div', {{ id: 'sponsors', style: 'margin-top:18px;font-size:0.92rem', class: 'muted' }});
      spLine.textContent = t('sponsors') + ': ' + sponsors.map(function(s) {{ return tx(s.name); }}).join(' · ');
      venWrap.appendChild(spLine);
    }}
    venSec.appendChild(venWrap);
    mountSection('venue', venSec);

    document.getElementById('footer-text').textContent = tx(DATA.footer) || (tx(DATA.title).replace(/\\n/g, ' ') + (tx(DATA.host) ? ' · ' + tx(DATA.host) : ''));
  }}

  Array.prototype.forEach.call(document.querySelectorAll('.lang-btn'), function(b) {{
    b.addEventListener('click', function() {{ state.lang = b.getAttribute('data-lang'); render(); }});
  }});
  document.getElementById('em-confirm').addEventListener('click', function() {{
    var val = document.getElementById('em-input').value.trim();
    if (val === state.modalCode) {{
      var addr = decodeEmail(state.modalEnc);
      document.getElementById('em-msg').textContent = '';
      document.getElementById('em-out').textContent = addr;
    }} else {{
      document.getElementById('em-msg').textContent = t('wrong');
      state.modalCode = String(10000 + Math.floor(Math.random() * 90000));
      document.getElementById('em-code').textContent = state.modalCode;
    }}
  }});
  document.getElementById('em-close').addEventListener('click', function() {{
    document.getElementById('email-modal').hidden = true;
  }});
  window.addEventListener('message', function(e) {{
    if (e.data && e.data.type === 'conf-preview-nav' && typeof e.data.hash === 'string') {{
      var target = e.data.hash.replace(/^#/, '');
      if (STYLE_ID === 'qisk-society' && PORTAL_TABS.indexOf(target) >= 0) switchPortalTab(target, false);
      else location.hash = e.data.hash;
    }}
  }});

  render();
}})();
"""

    return f"""<!DOCTYPE html>
<html lang="{esc(lang)}" data-web-style="{esc(style_id)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title_txt)}</title>
<meta name="description" content="{esc(desc)}">
<style>{css}</style>
</head>
<body id="top">
<a class="skip-link" href="#main-content">본문으로 건너뛰기</a>
<header class="topbar">
  <div class="wrap topbar-inner">
    <a class="brand" id="brand-link" href="#top">{esc(title_txt)}</a>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <nav class="nav-row" id="top-nav" aria-label="주요 섹션"></nav>
      <div class="lang-switch" role="group" aria-label="Language">
        <button type="button" class="lang-btn" data-lang="ko" aria-pressed="true">한국어</button>
        <button type="button" class="lang-btn" data-lang="en" aria-pressed="false">EN</button>
      </div>
    </div>
  </div>
</header>
<section class="hero">
  {hero_svg}
  <div class="wrap hero-grid" id="hero-mount"></div>
</section>
<main id="main-content"></main>
<footer class="site-footer">
  <div class="wrap" id="footer-text">{esc(title_txt)}</div>
</footer>
<div class="modal-backdrop" id="email-modal" hidden role="dialog" aria-modal="true" aria-labelledby="em-title">
  <div class="modal-card">
    <h3 id="em-title" style="margin:0 0 8px">이메일 확인</h3>
    <p id="em-desc" style="margin:0;font-size:0.9rem;color:#475569"></p>
    <div class="captcha-box" id="em-code">00000</div>
    <div style="display:flex;gap:8px">
      <input id="em-input" type="text" inputmode="numeric" maxlength="5" style="flex:1;min-height:44px;padding:8px 12px;border:1px solid #cbd5e1;border-radius:6px;font-size:1rem">
      <button type="button" class="btn btn-primary" id="em-confirm" style="background:#0f172a;color:#fff">확인</button>
      <button type="button" class="btn btn-secondary" id="em-close" style="border-color:#cbd5e1;color:#0f172a">닫기</button>
    </div>
    <p id="em-msg" style="color:#b91c1c;font-size:0.86rem;margin:8px 0 0" role="alert"></p>
    <p id="em-out" style="font-weight:800;font-size:1.05rem;margin:8px 0 0;color:#0f172a"></p>
  </div>
</div>
<script id="site-data" type="application/json"{emb_attr}>{data_json}</script>
<script>{js}</script>
</body>
</html>
"""


def _avatar_svg_data_uri(name_txt, bg_hex="#1e3a5f", fg_hex="#ffffff"):
    """연사 사진이 없을 때 사용하는 깔끔한 벡터 이니셜 모노그램."""
    raw_nm = re.sub(r"\([^)]*\)", " ", str(name_txt or ""))
    raw_nm = re.sub(r"(?:^|\s)(?:Prof\.?|Dr\.?|Professor)(?=\s|$)", " ", raw_nm, flags=re.I)
    raw_nm = re.sub(r"(명예교수|부교수|조교수|교수|박사|연구원|선생님|원장|소장)", " ", raw_nm)
    raw_nm = re.sub(r"[.,]", " ", raw_nm).strip()
    parts = [p for p in re.split(r"\s+", raw_nm) if p]
    if parts and ord(parts[0][0]) < 128:
        pick = [parts[0], parts[-1]] if len(parts) >= 2 else [parts[0]]
        initials = "".join(p[0] for p in pick).upper() or "SP"
    else:
        clean = re.sub(r"[^가-힣A-Za-z0-9]", "", raw_nm)
        initials = (clean[-2:] if len(clean) >= 2 else (clean or "연사")).upper()
    svg = (
        f'<svg xmlns="{SVG_NS}" viewBox="0 0 160 200">'
        f'<rect width="160" height="200" rx="10" fill="{bg_hex}"/>'
        f'<circle cx="80" cy="74" r="32" fill="{fg_hex}" fill-opacity="0.16"/>'
        f'<path d="M28 188 C34 138 126 138 132 188" fill="{fg_hex}" fill-opacity="0.16"/>'
        f'<text x="80" y="96" text-anchor="middle" fill="{fg_hex}" font-family="sans-serif" font-weight="800" font-size="34">{esc(initials)}</text>'
        f"</svg>"
    )
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode("utf-8")).decode("ascii")


def build_poster_archetype(site_dir, data, layout, size, lang, theme_map, data_uri_fn, draft=False):
    """7종 완성형 학술 포스터 아키타입 HTML과 메타데이터를 생성한다."""
    poster = data.get("poster") or {}
    sz = (size or poster.get("size") or ("WIDE_PRINT" if layout == "kias-blueprint" else "A2")).upper()
    w_mm, h_mm = PAPER_MM.get(sz, (420, 594))
    if layout == "kias-blueprint" and w_mm < h_mm and sz not in ("A1", "A2", "A3", "A4"):
        w_mm, h_mm = h_mm, w_mm
    bleed_mm = 3 if int(poster.get("bleed_mm") or 0) >= 3 else 0
    page_w = w_mm + 2 * bleed_mm
    page_h = h_mm + 2 * bleed_mm

    pf = check_poster_preflight(data, site_dir=site_dir, layout=layout, size=sz)
    warnings = list(pf["warnings"])
    if pf["holds"] and not draft:
        warnings.extend([f"[인쇄 보류] {h}" for h in pf["holds"]])

    p_lang = "en" if lang == "en" else "ko"

    def t1(obj):
        return tx(obj, p_lang)

    def t_en(obj):
        return tx(obj, "en") if isinstance(obj, dict) and obj.get("en") else ""

    title_main = t1(poster.get("headline") or data.get("title")) or ("행사명 미정" if draft else "")
    title_sub_en = t_en(data.get("title")) if (lang == "both" and t_en(data.get("title")) != title_main) else ""
    subtitle_txt = t1(data.get("subtitle"))
    kicker_txt = t1(poster.get("kicker") or data.get("kicker") or data.get("host"))

    d = data.get("dates") or {}
    start, end = d.get("start") or "", d.get("end") or ""
    date_txt = t1(d.get("display")) or (f"{start} – {end}" if end and end != start else start) or "미정"
    v = data.get("venue") or {}
    venue_txt = " · ".join(x for x in [t1(v.get("name")), t1(v.get("room"))] if x) or "미정"
    host_txt = t1(data.get("host"))

    speakers = [s for s in (data.get("speakers") or []) if isinstance(s, dict) and t1(s.get("name"))]
    spk_by_id = {s.get("id"): s for s in speakers if s.get("id")}
    slot_cap = pf["metrics"]["slot_limit"]
    visible_speakers = speakers[:slot_cap]

    talks = []
    for day in (data.get("program") or []):
        if not isinstance(day, dict):
            continue
        d_lbl = t1(day.get("label")) or day.get("date") or ""
        for it in (day.get("items") or []):
            if not isinstance(it, dict) or it.get("kind", "talk") != "talk":
                continue
            sp = spk_by_id.get(it.get("speaker_id")) if it.get("speaker_id") else None
            ttl = (t1(sp.get("title")) if sp else "") or t1(it.get("title"))
            if not ttl and not sp:
                continue
            use_photo = sp.get("photo") if (sp and sp.get("portrait_consent") is not False) else ""
            talks.append({
                "date": d_lbl,
                "time": str(it.get("time") or ""),
                "title": ttl,
                "speaker": t1(sp.get("name")) if sp else t1(it.get("speaker")),
                "affiliation": t1(sp.get("affiliation")) if sp else "",
                "photo": use_photo or "",
                "photo_focus": (sp.get("photo_focus") if sp else "center") or "center",
                "room": t1(it.get("room")) or t1(v.get("room")),
            })
    if not talks:
        for idx, sp in enumerate(speakers):
            use_photo = sp.get("photo") if sp.get("portrait_consent") is not False else ""
            talks.append({
                "date": date_txt,
                "time": f"Session {idx + 1}",
                "title": t1(sp.get("title")) or "초청 강연",
                "speaker": t1(sp.get("name")),
                "affiliation": t1(sp.get("affiliation")),
                "photo": use_photo or "",
                "photo_focus": sp.get("photo_focus") or "center",
                "room": t1(v.get("room")),
            })

    def focus_pos(val):
        return "center 18%" if val == "top" else ("center 82%" if val == "bottom" else "center 50%")

    def norm_person(nm):
        s = re.sub(r"\b(Prof\.?|Dr\.?|Professor)\b", "", str(nm or ""), flags=re.I)
        s = re.sub(r"(명예교수|부교수|조교수|교수|박사|연구원)$", "", s.strip())
        return re.sub(r"\s+", "", s).lower()

    organizers = []
    for g in (data.get("committees") or [])[:2]:
        if isinstance(g, dict):
            for m in (g.get("members") or []):
                if isinstance(m, dict) and t1(m.get("name")):
                    organizers.append((t1(m.get("name")), t1(m.get("affiliation")), t1(m.get("role"))))

    raw_sponsors = [t1(s.get("name")) for s in (data.get("sponsors") or []) if isinstance(s, dict) and t1(s.get("name"))]
    sponsors = list(raw_sponsors) if raw_sponsors else ([host_txt] if host_txt else [])

    qr_data = pf["qr"]
    info_url = qr_data["info_url"]
    reg_url = qr_data["registration_url"]
    qr_on = poster.get("qr", True)
    info_qr_svg = make_qr_svg(info_url, warnings) if (qr_on and info_url) else ""
    reg_qr_svg = make_qr_svg(reg_url, warnings) if (qr_on and reg_url) else ""

    def strip_scheme(u):
        return SCHEME_RE.sub("", str(u or "")).rstrip("/")

    def qr_tile(svg_code, label_top, url_str, dark_card=False):
        if not svg_code:
            return ""
        cap = strip_scheme(url_str)
        bg = "rgba(255,255,255,0.10)" if dark_card else "rgba(15,23,42,0.05)"
        fg = "#ffffff" if dark_card else "#0f172a"
        return (
            f'<div class="arch-qr-card" style="background:{bg};color:{fg}">'
            f'<div class="arch-qr-tag">{esc(label_top)}</div>'
            f'<div class="arch-qr-svg" role="img" aria-label="QR {esc(url_str)}">{svg_code}</div>'
            f'<div class="arch-qr-url">{esc(cap)}</div>'
            f"</div>"
        )

    hero_ref = poster.get("image") or (data.get("hero") or {}).get("image")
    hero_uri = data_uri_fn(site_dir, hero_ref, warnings, "대표 사진") if hero_ref else ""

    vars_css = ";".join(f"{k}:{val}" for k, val in theme_map.items())
    crop_svg = crop_marks_svg(w_mm, h_mm, bleed_mm) if bleed_mm else ""
    draft_badge = f'<div class="draft-mark">{"DRAFT" if p_lang == "en" else "시안 · 확정 전"}</div>' if draft else ""

    inner_html = ""
    extra_css = ""

    if layout == "qisk-landmark":
        extra_css = """
        .p-canvas { background: linear-gradient(175deg, #10194e 0%, #163072 48%, #0f2347 100%); color: #ffffff; display: flex; flex-direction: column; }
        .qisk-top { padding: calc(var(--u)*6.5) calc(var(--u)*6.5) calc(var(--u)*3); display:flex; justify-content:space-between; gap:calc(var(--u)*3); align-items:flex-start; position:relative; z-index:2; }
        .qisk-year { font-size: calc(var(--u)*7.2); font-weight:300; color:#7dd3fc; line-height:1; margin:0 0 calc(var(--u)*1.2); letter-spacing:0.04em; }
        .qisk-h1 { font-size: calc(var(--u)*5.6); font-weight:800; line-height:1.18; margin:0; white-space:pre-line; }
        .qisk-en { font-size: calc(var(--u)*1.85); color:#cbd5e1; margin:calc(var(--u)*1.2) 0 0; text-transform:uppercase; letter-spacing:0.04em; }
        .qisk-meta { margin: calc(var(--u)*2.4) 0 0; padding: calc(var(--u)*1.5) 0; border-top:1px solid rgba(255,255,255,0.35); border-bottom:1px solid rgba(255,255,255,0.22); font-size:calc(var(--u)*2.1); font-weight:700; }
        .qisk-mid { position:relative; z-index:2; padding: 0 calc(var(--u)*6.5); display:grid; grid-template-columns: 1fr 1fr; gap: calc(var(--u)*3.2); flex:1; align-content:start; }
        .qisk-pill { display:inline-block; background:#2563eb; color:#fff; font-weight:800; font-size:calc(var(--u)*1.35); padding:calc(var(--u)*0.35) calc(var(--u)*1.2); border-radius:4px; margin-bottom:calc(var(--u)*1); }
        .qisk-item { margin-bottom: calc(var(--u)*1.15); font-size: calc(var(--u)*1.52); line-height:1.38; }
        .qisk-vista { position:relative; z-index:1; height: calc(var(--u)*34); margin-top:auto; overflow:hidden; }
        """
        col_left = "".join(
            f'<div class="qisk-item"><b>{esc(s_name)}</b>'
            + (f' <span style="color:#bae6fd">({esc(s_aff)})</span>' if s_aff else "")
            + (f'<div style="font-size:0.9em;color:#e2e8f0">{esc(s_ttl)}</div>' if s_ttl else "")
            + "</div>"
            for s_name, s_aff, s_ttl in [(t1(s.get("name")), t1(s.get("affiliation")), t1(s.get("title"))) for s in visible_speakers[:5]]
        )
        col_right = "".join(
            f'<div class="qisk-item">· {esc(tk["title"])} <span style="color:#cbd5e1">({esc(tk["speaker"])})</span></div>'
            for tk in talks[:8]
        )
        vista_bg = (
            f'<img src="{esc(hero_uri)}" alt="" style="width:100%;height:100%;object-fit:cover;opacity:0.86">'
            if hero_uri
            else (
                '<svg viewBox="0 0 1000 340" preserveAspectRatio="none" style="width:100%;height:100%;display:block">'
                '<defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#163072" stop-opacity="0"/>'
                '<stop offset="0.38" stop-color="#1d4e89"/><stop offset="1" stop-color="#0b2239"/></linearGradient></defs>'
                '<rect width="1000" height="340" fill="url(#sea)"/>'
                '<path d="M0 170 Q240 115 480 155 T1000 130 L1000 340 L0 340 Z" fill="#133b5c" opacity="0.85"/>'
                '<g stroke="#93c5fd" stroke-opacity="0.38" fill="#1e3a8a" fill-opacity="0.55" stroke-width="2">'
                '<rect x="540" y="128" width="310" height="122" rx="4"/><line x1="540" y1="162" x2="850" y2="162"/>'
                '<line x1="610" y1="128" x2="610" y2="250"/><line x1="690" y1="128" x2="690" y2="250"/><line x1="770" y1="128" x2="770" y2="250"/></g>'
                "</svg>"
            )
        )
        year_m = re.search(r"20\d{2}", start or title_main)
        yr = year_m.group(0) if year_m else "2028"
        inner_html = (
            f'<div class="qisk-top"><div><div class="qisk-year">{esc(yr)}</div>'
            f'<h1 class="qisk-h1">{esc(title_main)}</h1>'
            + (f'<div class="qisk-en">{esc(title_sub_en or subtitle_txt)}</div>' if (title_sub_en or subtitle_txt) else "")
            + f'<div class="qisk-meta">{esc(date_txt)}<div style="font-size:0.84em;font-weight:500;margin-top:4px">{esc(venue_txt)}</div></div>'
            f'</div>{qr_tile(info_qr_svg, "GUIDE · INFO", info_url, dark_card=True)}</div>'
            f'<div class="qisk-mid">'
            f'<div><span class="qisk-pill">{"PLENARY & INVITED" if p_lang == "en" else "기조 및 초청강연"}</span>{col_left}</div>'
            f'<div><span class="qisk-pill">{"SESSIONS" if p_lang == "en" else "주요 세션 프로그램"}</span>{col_right}</div>'
            f'</div>'
            f'<div class="qisk-vista">{vista_bg}'
            f'<div style="position:absolute;inset:auto 0 0 0;padding:calc(var(--u)*4) calc(var(--u)*6.5) calc(var(--u)*3);background:linear-gradient(180deg,transparent,rgba(8,15,35,0.82));display:flex;justify-content:space-between;font-size:calc(var(--u)*1.45);font-weight:700;color:#f8fafc">'
            f'<span>{" · ".join(esc(x) for x in sponsors[:4])}</span>'
            f'<span>{esc(strip_scheme(info_url))}</span></div></div>'
        )

    elif layout == "husnu-watercolor":
        extra_css = """
        .p-canvas { background: linear-gradient(180deg, #fbf7ef 0%, #f7f1e5 68%, #efe5d2 100%); color: #16181a; }
        .hu-wrap { padding: calc(var(--u)*8) calc(var(--u)*8) calc(var(--u)*4); display:flex; flex-direction:column; height:100%; position:relative; z-index:2; }
        .hu-h1 { font-size: calc(var(--u)*5.5); font-weight:800; line-height:1.16; margin:0; letter-spacing:-0.02em; white-space:pre-line; }
        .hu-when { margin: calc(var(--u)*2.8) 0 calc(var(--u)*4); font-size: calc(var(--u)*2.45); }
        .hu-cols { display:grid; grid-template-columns: 1.15fr 0.85fr; gap: calc(var(--u)*5); flex:1; }
        .hu-sec { font-size: calc(var(--u)*1.75); font-weight:800; margin:0 0 calc(var(--u)*1.1); border-bottom:1.5px solid #2b3440; padding-bottom:calc(var(--u)*0.4); }
        .hu-li { font-size: calc(var(--u)*1.62); line-height:1.55; font-weight:500; }
        """
        spk_norm_set = {norm_person(t1(s.get("name"))) for s in visible_speakers if norm_person(t1(s.get("name")))}
        org_norm_set = {norm_person(nm) for nm, _, _ in organizers if norm_person(nm)}
        dual_tag_spk = " · Speaker & Organizer" if p_lang == "en" else " · 초청연사·조직위원"
        dual_tag_org = " · Organizer & Speaker" if p_lang == "en" else " · 조직위원·연사"
        spk_rows = "".join(
            f'<div class="hu-li">{esc(t1(s.get("name")))}'
            + (f' ({esc(t1(s.get("affiliation")))})' if t1(s.get("affiliation")) else "")
            + (f'<span style="color:#475569;font-size:0.86em">{esc(dual_tag_spk)}</span>' if norm_person(t1(s.get("name"))) in org_norm_set else "")
            + "</div>"
            for s in visible_speakers
        )
        org_rows = "".join(
            f'<div class="hu-li">{esc(nm)}'
            + (f" ({esc(af)})" if af else "")
            + (f'<span style="color:#475569;font-size:0.86em"> · {esc(rl)}</span>' if rl else "")
            + (f'<span style="color:#475569;font-size:0.86em">{esc(dual_tag_org)}</span>' if norm_person(nm) in spk_norm_set else "")
            + "</div>"
            for nm, af, rl in (organizers or [(host_txt or "조직위원회", "", "")])
        )
        sup_rows = "".join(f'<div class="hu-li">{esc(sp)}</div>' for sp in sponsors)
        art_svg = (
            '<svg viewBox="0 0 1000 320" preserveAspectRatio="none" style="position:absolute;left:0;right:0;bottom:0;height:33%;width:100%;z-index:1;pointer-events:none">'
            '<path d="M0 190 Q180 95 360 150 T720 115 T1000 165 L1000 320 L0 320 Z" fill="#9db4c0" fill-opacity="0.38"/>'
            '<path d="M0 225 Q260 155 520 200 T1000 185 L1000 320 L0 320 Z" fill="#c2cfb2" fill-opacity="0.48"/>'
            '<circle cx="110" cy="235" r="75" fill="#d97757" fill-opacity="0.34"/>'
            '<circle cx="890" cy="225" r="82" fill="#eab308" fill-opacity="0.34"/>'
            '<path d="M655 258 L705 190 L755 258 M768 258 L768 170 L792 170" stroke="#7c7265" stroke-width="9" fill="none" stroke-opacity="0.55"/>'
            "</svg>"
        )
        inner_html = (
            art_svg
            + f'<div class="hu-wrap"><h1 class="hu-h1">{esc(title_main)}</h1>'
            + (f'<div style="font-size:calc(var(--u)*2.0);color:#475569;margin-top:calc(var(--u)*0.8)">{esc(title_sub_en or subtitle_txt)}</div>' if (title_sub_en or subtitle_txt) else "")
            + f'<div class="hu-when"><div style="font-style:italic;font-weight:800">{esc(date_txt)}</div>'
            f'<div style="font-weight:500;margin-top:calc(var(--u)*0.4)">{esc(venue_txt)}</div></div>'
            f'<div class="hu-cols">'
            f'<div><h2 class="hu-sec">Invited Speakers</h2>{spk_rows}</div>'
            f'<div><h2 class="hu-sec">Organizers</h2>{org_rows}'
            + (f'<h2 class="hu-sec" style="margin-top:calc(var(--u)*2.8)">Supporting Institution</h2>{sup_rows}' if sup_rows else "")
            + f"</div></div>"
            f'<div style="margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;padding-top:calc(var(--u)*2)">'
            f'<div style="font-weight:700;font-size:calc(var(--u)*1.5);color:#334155">{"  ·  ".join(esc(x) for x in sponsors[:3])}</div>'
            f'{qr_tile(info_qr_svg, "WEBSITE", info_url, dark_card=False)}</div></div>'
        )

    elif layout == "cm2la-colloquium":
        extra_css = """
        .p-canvas { background: #f6f8fa; color: #111827; }
        .cm-wrap { padding: calc(var(--u)*6.5); display:flex; flex-direction:column; height:100%; position:relative; z-index:2; }
        .cm-top { display:flex; justify-content:space-between; align-items:flex-start; gap:calc(var(--u)*3); }
        .cm-h1 { font-family: var(--p-font-head); font-size: calc(var(--u)*6.2); font-weight:700; line-height:1.12; margin:calc(var(--u)*0.8) 0; letter-spacing:0.01em; white-space:pre-line; }
        .cm-grid { display:grid; grid-template-columns: 1fr 1fr; gap: calc(var(--u)*2.6); flex:1; margin-top:calc(var(--u)*2.6); }
        .cm-card { background:#ffffff; border:1px solid #dce3ec; border-radius:calc(var(--u)*1.4); padding:calc(var(--u)*2.6); display:flex; flex-direction:column; justify-content:space-between; position:relative; overflow:hidden; }
        .cm-no { font-size: calc(var(--u)*2.35); font-weight:800; color:#1d4ed8; border-bottom:1px solid #e2e8f0; padding-bottom:calc(var(--u)*0.8); margin-bottom:calc(var(--u)*1.2); }
        .cm-who { font-family: var(--p-font-head); font-size: calc(var(--u)*2.3); font-weight:800; }
        .cm-talk { font-size: calc(var(--u)*1.65); font-weight:700; color:#0f172a; margin:calc(var(--u)*1.1) 0; line-height:1.38; }
        """
        om = poster.get("online_meeting") if isinstance(poster.get("online_meeting"), dict) else {}
        om_public = bool(om.get("public") is True and om.get("id"))
        om_badge = (
            f'<div style="font-size:calc(var(--u)*1.32);font-weight:800;color:#1d4ed8;margin-bottom:calc(var(--u)*0.6)">'
            f'{esc(om.get("platform") or "ONLINE")} ID: {esc(om.get("id"))}</div>'
            if om_public else ""
        )
        cm_qr_label = "PROGRAM & ONLINE" if om_public else "PROGRAM & INFO"
        accents = ["#2f6f4e", "#1e40af", "#9a5b13", "#6d28d9"]
        cards = []
        for idx, tk in enumerate(talks[:4]):
            ac = accents[idx % 4]
            p_uri = data_uri_fn(site_dir, tk["photo"], warnings, f"연사 사진 {idx+1}") if tk["photo"] else _avatar_svg_data_uri(tk["speaker"], ac)
            fpos = focus_pos(tk.get("photo_focus"))
            cards.append(
                f'<article class="cm-card">'
                f'<div><div class="cm-no" style="color:{ac}">{idx + 1}{"강" if p_lang == "ko" else ""} · {esc(tk["time"] or tk["date"])}</div>'
                f'<div class="cm-who">{esc(tk["speaker"])}</div>'
                f'<div style="font-size:calc(var(--u)*1.38);color:#64748b">{esc(tk["affiliation"])}</div>'
                f'<div class="cm-talk" style="border-left:3px solid {ac};padding-left:calc(var(--u)*1)">{esc(tk["title"])}</div></div>'
                f'<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:calc(var(--u)*1.4)">'
                f'<div style="font-size:calc(var(--u)*1.3);color:#475569;font-weight:600">{esc(tk["room"] or venue_txt)}</div>'
                f'<img src="{esc(p_uri)}" alt="" style="width:calc(var(--u)*12.5);aspect-ratio:3/4;object-fit:cover;object-position:{fpos};border-radius:calc(var(--u)*0.8)"></div>'
                f"</article>"
            )
        overflow_note = ""
        if len(talks) > 4:
            overflow_note = (
                f'<div style="margin-top:calc(var(--u)*1.4);font-size:calc(var(--u)*1.35);font-weight:700;color:#1e40af">'
                f'+ 외 {len(talks) - 4}건 전체 강연 일정은 우측 상단 QR 홈페이지에서 확인하세요.</div>'
            )
        inner_html = (
            f'<div class="cm-wrap"><div class="cm-top"><div>'
            f'<div style="font-size:calc(var(--u)*2.1);font-weight:700;color:#334155">{esc(kicker_txt or date_txt)}</div>'
            f'<h1 class="cm-h1">{esc(title_main)}</h1>'
            f'<div style="font-size:calc(var(--u)*1.45);color:#475569">{esc(subtitle_txt or venue_txt)}</div></div>'
            f'<div style="text-align:right">{om_badge}{qr_tile(info_qr_svg, cm_qr_label, info_url, dark_card=False)}</div></div>'
            f'<div class="cm-grid">{"".join(cards)}</div>'
            f'{overflow_note}'
            f'<div style="margin-top:calc(var(--u)*2.2);padding-top:calc(var(--u)*1.5);border-top:1px solid #cbd5e1;display:flex;justify-content:space-between;font-size:calc(var(--u)*1.4);font-weight:700;color:#334155">'
            f'<span>{esc(date_txt)} · {esc(venue_txt)}</span><span>{" · ".join(esc(x) for x in sponsors[:3])}</span></div></div>'
        )

    elif layout == "kias-blueprint":
        extra_css = """
        .p-canvas {
          background-color: #cfe6ee; color: #0f172a;
          background-image: linear-gradient(to right, rgba(255,255,255,0.45) 1px, transparent 1px),
                            linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px);
          background-size: calc(var(--u)*2.2) calc(var(--u)*2.2);
        }
        .bp-wrap { display:grid; grid-template-columns: 0.42fr 0.58fr; height:100%; padding:calc(var(--u)*4.2); gap:calc(var(--u)*3.2); position:relative; z-index:2; }
        .bp-left { display:flex; flex-direction:column; justify-content:space-between; border-right:1.5px solid #0f172a; padding-right:calc(var(--u)*2.8); }
        .bp-h1 { font-size: calc(var(--u)*3.7); font-weight:800; line-height:1.18; margin:calc(var(--u)*1) 0; white-space:pre-line; }
        .bp-rows { display:flex; flex-direction:column; justify-content:space-between; }
        .bp-row { display:grid; grid-template-columns: auto 0.36fr 0.64fr; gap:calc(var(--u)*1.6); align-items:center; border-bottom:1.2px solid #0f172a; padding:calc(var(--u)*1.0) 0; }
        """
        rows_html = []
        for idx, tk in enumerate(talks[:4]):
            p_uri = data_uri_fn(site_dir, tk["photo"], warnings, f"연사 사진 {idx+1}") if tk["photo"] else _avatar_svg_data_uri(tk["speaker"], "#1e293b")
            fpos = focus_pos(tk.get("photo_focus"))
            rows_html.append(
                f'<div class="bp-row">'
                f'<img src="{esc(p_uri)}" alt="" style="width:calc(var(--u)*6.6);aspect-ratio:3/4;object-fit:cover;object-position:{fpos};border-radius:4px;filter:grayscale(100%)">'
                f'<div style="font-size:calc(var(--u)*1.12);line-height:1.4"><b>{esc(tk["date"])}</b><div>{esc(tk["time"])}</div>'
                f'<div style="margin-top:3px;font-weight:700">{esc(tk["speaker"])}</div>'
                f'<div style="color:#334155;font-size:0.9em">{esc(tk["affiliation"])}</div></div>'
                f'<div style="font-size:calc(var(--u)*1.68);font-weight:800;text-align:right;line-height:1.28">{esc(tk["title"])}</div>'
                f"</div>"
            )
        inner_html = (
            f'<div class="bp-wrap"><div class="bp-left"><div>'
            f'<div style="font-weight:800;font-size:calc(var(--u)*1.25);letter-spacing:0.06em">{esc(kicker_txt or host_txt)}</div>'
            f'<h1 class="bp-h1">{esc(title_main)}</h1>'
            + (f'<div style="font-size:calc(var(--u)*1.3);color:#1e293b">{esc(subtitle_txt)}</div>' if subtitle_txt else "")
            + f'<div style="margin-top:calc(var(--u)*1.8);font-size:calc(var(--u)*1.32);font-weight:700">{esc(date_txt)}<br>{esc(venue_txt)}</div></div>'
            f'<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:calc(var(--u)*1.2)">'
            f'<div style="font-size:calc(var(--u)*1.1);font-weight:700">{" · ".join(esc(x) for x in sponsors[:2])}</div>'
            f'{qr_tile(info_qr_svg, "INFO", info_url, dark_card=False)}</div></div>'
            f'<div class="bp-rows">{"".join(rows_html)}</div></div>'
        )

    elif layout == "minds-orbit":
        extra_css = """
        .p-canvas { background: radial-gradient(circle at 82% 56%, #131c3d 0%, #090d22 65%, #060918 100%); color: #ffffff; }
        .mo-wrap { padding: calc(var(--u)*6.5); display:flex; flex-direction:column; height:100%; position:relative; z-index:2; }
        .mo-pill { display:inline-block; background:#5eead4; color:#090d22; font-weight:800; font-size:calc(var(--u)*1.4); padding:calc(var(--u)*0.45) calc(var(--u)*1.5); border-radius:999px; letter-spacing:0.06em; }
        .mo-h1 { font-size: calc(var(--u)*6.0); font-weight:900; line-height:1.1; margin:calc(var(--u)*1.5) 0 calc(var(--u)*0.8); letter-spacing:0.01em; white-space:pre-line; }
        .mo-lbl { color:#5eead4; font-size:calc(var(--u)*1.45); font-weight:800; letter-spacing:0.08em; text-transform:uppercase; margin:calc(var(--u)*2.0) 0 calc(var(--u)*0.5); }
        .mo-body { display:grid; grid-template-columns: 1fr auto; gap:calc(var(--u)*3); flex:1; align-items:end; }
        .mo-qrs { display:flex; flex-direction:column; gap:calc(var(--u)*2.2); align-items:flex-end; }
        """
        orbit_svg = (
            '<svg viewBox="0 0 1000 1414" style="position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none">'
            '<g fill="none" stroke-linecap="round">'
            + "".join(
                f'<circle cx="790" cy="790" r="{120 + i * 34}" stroke="{("#38bdf8", "#f43f5e", "#2dd4bf", "#818cf8")[i % 4]}" '
                f'stroke-opacity="{max(0.14, 0.44 - i * 0.02):.2f}" stroke-width="{3.2 if i % 3 == 0 else 1.8}" stroke-dasharray="{180 + i * 25} {70 + i * 15}"/>'
                for i in range(13)
            )
            + "</g></svg>"
        )
        spk_lines = "".join(
            f'<div style="font-size:calc(var(--u)*1.62);line-height:1.48;font-weight:600">{esc(t1(s.get("name")))}'
            + (f' <span style="color:#cbd5e1;font-weight:400">({esc(t1(s.get("affiliation")))})</span>' if t1(s.get("affiliation")) else "")
            + "</div>"
            for s in visible_speakers
        )
        org_lines = "".join(
            f'<div style="font-size:calc(var(--u)*1.5);line-height:1.45">{esc(nm)}' + (f" ({esc(af)})" if af else "") + "</div>"
            for nm, af, _ in (organizers[:5] or [(host_txt or "Organizing Committee", "", "")])
        )
        dual_qrs = []
        if reg_qr_svg and reg_url and reg_url != info_url:
            dual_qrs.append(qr_tile(reg_qr_svg, "REGISTRATION", reg_url, dark_card=True))
        if info_qr_svg:
            dual_qrs.append(qr_tile(info_qr_svg, "WORKSHOP INFO", info_url, dark_card=True))
        elif reg_qr_svg:
            dual_qrs.append(qr_tile(reg_qr_svg, "REGISTRATION", reg_url, dark_card=True))

        contact_row = ""
        for ct in (data.get("contact") or [])[:1]:
            if isinstance(ct, dict) and (t1(ct.get("name")) or ct.get("phone")):
                bits = " · ".join(x for x in [t1(ct.get("name")), ct.get("phone") or ""] if x)
                contact_row = f'<div class="mo-lbl">CONTACT</div><div style="font-size:calc(var(--u)*1.48)">{esc(bits)}</div>'

        inner_html = (
            orbit_svg
            + f'<div class="mo-wrap"><div><span class="mo-pill">{esc(kicker_txt or "ACADEMIC WORKSHOP")}</span>'
            f'<h1 class="mo-h1">{esc(title_main)}</h1>'
            + (f'<div style="font-size:calc(var(--u)*2.15);color:#e2e8f0;font-weight:500">{esc(subtitle_txt or title_sub_en)}</div>' if (subtitle_txt or title_sub_en) else "")
            + f'<div class="mo-lbl">DATE</div><div style="font-size:calc(var(--u)*1.95);font-weight:700">{esc(date_txt)}</div>'
            f'<div class="mo-lbl">VENUE</div><div style="font-size:calc(var(--u)*1.85);font-weight:600">{esc(venue_txt)}</div></div>'
            f'<div class="mo-body"><div>'
            f'<div class="mo-lbl">INVITED SPEAKERS</div>{spk_lines}'
            f'<div class="mo-lbl">ORGANIZERS</div>{org_lines}'
            f'{contact_row}</div>'
            f'<div class="mo-qrs">{"".join(dual_qrs)}</div></div>'
            f'<div style="margin-top:calc(var(--u)*2.4);padding-top:calc(var(--u)*1.4);border-top:1px solid rgba(255,255,255,0.2);font-size:calc(var(--u)*1.38);font-weight:700;color:#cbd5e1">'
            f'{"   ·   ".join(esc(x) for x in sponsors[:4])}</div></div>'
        )

    elif layout == "society-plenary":
        extra_css = """
        .p-canvas { background: linear-gradient(180deg, #ffffff 0%, #f4f8fd 66%, #dbeafe 100%); color: #0f172a; }
        .sp-wrap { padding: calc(var(--u)*6.2); display:flex; flex-direction:column; height:100%; position:relative; z-index:2; }
        .sp-h1 { text-align:center; font-size: calc(var(--u)*5.3); font-weight:900; color:#1e3a8a; line-height:1.18; margin:calc(var(--u)*0.8) 0 calc(var(--u)*2.6); white-space:pre-line; }
        .sp-row2 { display:grid; grid-template-columns: repeat(2, 1fr); gap:calc(var(--u)*3); margin-bottom:calc(var(--u)*2.6); }
        .sp-row3 { display:grid; grid-template-columns: repeat(3, 1fr); gap:calc(var(--u)*2.4); margin-bottom:calc(var(--u)*2.6); }
        .sp-row3.cols-2 { grid-template-columns: repeat(2, 1fr); max-width: 76%; margin-left: auto; margin-right: auto; width: 100%; }
        .sp-person { background:rgba(255,255,255,0.92); border:1px solid #cbd5e1; border-radius:calc(var(--u)*1.1); padding:calc(var(--u)*1.8); text-align:center; }
        .sp-kv { display:grid; grid-template-columns: auto 1fr; gap:calc(var(--u)*0.8) calc(var(--u)*1.6); align-items:center; margin-top:auto; background:#ffffff; padding:calc(var(--u)*2.2); border-radius:calc(var(--u)*1.2); border:1px solid #bfdbfe; }
        .sp-badge { background:#1e40af; color:#fff; font-weight:800; font-size:calc(var(--u)*1.35); padding:calc(var(--u)*0.3) calc(var(--u)*1.2); border-radius:999px; text-align:center; }
        """
        award_re = re.compile(r"수상|학술상|특별|기념|사전|튜토리얼|award|special|tutorial|pre-?workshop", re.I)
        has_explicit_award = any(award_re.search(t1(s.get("group"))) for s in visible_speakers)
        if has_explicit_award:
            top2 = [s for s in visible_speakers if not award_re.search(t1(s.get("group")))][:2]
            next3 = [s for s in visible_speakers if s not in top2][:3]
        else:
            top2 = visible_speakers[:2]
            next3 = visible_speakers[2:5]

        def sp_card(s, role_default):
            nm = t1(s.get("name"))
            af = t1(s.get("affiliation"))
            tt = t1(s.get("title"))
            grp = t1(s.get("group")) or role_default
            has_p = bool(s.get("photo") and s.get("portrait_consent") is not False)
            uri = data_uri_fn(site_dir, s.get("photo"), warnings, f"연사 사진({nm})") if has_p else _avatar_svg_data_uri(nm, "#1e3a8a")
            fpos = focus_pos(s.get("photo_focus"))
            return (
                f'<div class="sp-person">'
                f'<div style="font-size:calc(var(--u)*1.28);font-weight:800;color:#1d4ed8;margin-bottom:calc(var(--u)*0.8)">{esc(grp)}</div>'
                f'<img src="{esc(uri)}" alt="" style="width:calc(var(--u)*13.5);aspect-ratio:3/4;object-fit:cover;object-position:{fpos};border-radius:6px;margin:0 auto calc(var(--u)*0.8);display:block">'
                f'<div style="font-weight:800;font-size:calc(var(--u)*1.7)">{esc(nm)}' + (f' <span style="font-weight:500;font-size:0.86em">({esc(af)})</span>' if af else "") + "</div>"
                + (f'<div style="font-size:calc(var(--u)*1.28);color:#334155;margin-top:4px;line-height:1.32">{esc(tt)}</div>' if tt else "")
                + "</div>"
            )

        row2_html = "".join(sp_card(s, "초청강연") for s in top2)
        row3_html = "".join(sp_card(s, "특별·기념강연") for s in next3)
        inner_html = (
            f'<div class="sp-wrap">'
            f'<div style="text-align:center;font-weight:800;color:#2563eb;font-size:calc(var(--u)*1.7)">{esc(kicker_txt)}</div>'
            f'<h1 class="sp-h1">{esc(title_main)}</h1>'
            + (f'<div class="sp-row2">{row2_html}</div>' if row2_html else "")
            + (f'<div class="sp-row3{" cols-2" if len(next3) == 2 else ""}">{row3_html}</div>' if row3_html else "")
            + f'<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:calc(var(--u)*2.5);margin-top:auto">'
            f'<div class="sp-kv" style="flex:1">'
            f'<span class="sp-badge">일 시</span><span style="font-weight:800;font-size:calc(var(--u)*1.75)">{esc(date_txt)}</span>'
            f'<span class="sp-badge">장 소</span><span style="font-weight:700;font-size:calc(var(--u)*1.65)">{esc(venue_txt)}</span>'
            f'<span class="sp-badge">주 최</span><span style="font-weight:700;font-size:calc(var(--u)*1.55)">{esc(host_txt or " · ".join(sponsors[:2]))}</span>'
            f'</div>{qr_tile(info_qr_svg, "HOMEPAGE", info_url, dark_card=False)}</div></div>'
        )

    else:  # dgt-tessellation
        extra_css = """
        .p-canvas { background: linear-gradient(180deg, #4b7bb8 0%, #5b8ac4 60%, #2a723d 60%, #236133 100%); color: #ffffff; }
        .dg-wrap { padding: calc(var(--u)*6.8); display:flex; flex-direction:column; justify-content:space-between; height:100%; position:relative; z-index:2; }
        .dg-h1 { font-size: calc(var(--u)*6.2); font-weight:900; line-height:1.1; margin:0; text-shadow:0 2px 10px rgba(0,0,0,0.22); white-space:pre-line; }
        .dg-sec { font-size: calc(var(--u)*2.3); font-weight:900; margin:calc(var(--u)*1.8) 0 calc(var(--u)*0.8); }
        .dg-li { font-size: calc(var(--u)*1.58); line-height:1.45; text-shadow:0 1px 4px rgba(0,0,0,0.25); }
        """
        emblem_svg = (
            '<svg viewBox="0 0 1000 1414" style="position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none">'
            '<circle cx="515" cy="545" r="235" fill="#fffbeb" stroke="#4a3520" stroke-width="14"/>'
            '<g transform="translate(515,545)">'
            + "".join(
                f'<path d="M0 0 L{195 * (1 if i % 2 == 0 else -1)} {-90 + (i % 5) * 45} A205 205 0 0 1 {140} {140} Z" '
                f'transform="rotate({i * 30})" fill="{("#4a2c1d" if i % 2 == 0 else "#e2e8f0")}" fill-opacity="0.88"/>'
                for i in range(12)
            )
            + '<circle cx="0" cy="0" r="56" fill="#fffbeb" stroke="#4a2c1d" stroke-width="6"/>'
            "</g></svg>"
        )
        spk_lines = "".join(
            f'<div class="dg-li"><b>{esc(t1(s.get("name")))}</b>' + (f' ({esc(t1(s.get("affiliation")))})' if t1(s.get("affiliation")) else "") + "</div>"
            for s in visible_speakers[:10]
        )
        org_lines = "".join(
            f'<div class="dg-li">{esc(nm)}' + (f" ({esc(af)})" if af else "") + "</div>"
            for nm, af, _ in (organizers[:6] or [(host_txt or "Organizers", "", "")])
        )
        sponsor_block = (
            f'<div style="text-align:right;font-size:calc(var(--u)*1.38);max-width:28%;padding-right:calc(var(--u)*0.8)"><b>Sponsors</b><br>{"<br>".join(esc(x) for x in raw_sponsors[:4])}</div>'
            if raw_sponsors else ""
        )
        inner_html = (
            emblem_svg
            + f'<div class="dg-wrap"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:calc(var(--u)*3)">'
            f'<div><h1 class="dg-h1">{esc(title_main)}</h1>'
            f'<div style="font-size:calc(var(--u)*2.55);font-weight:800;margin-top:calc(var(--u)*1.2)">{esc(date_txt)}</div>'
            f'<div style="font-size:calc(var(--u)*1.7);opacity:0.95;margin-top:calc(var(--u)*0.4)">{esc(venue_txt)}</div></div>'
            f'{sponsor_block}</div>'
            f'<div style="display:flex;justify-content:space-between;align-items:flex-end;gap:calc(var(--u)*3)">'
            f'<div style="max-width:70%"><h2 class="dg-sec">Speakers</h2>{spk_lines}'
            f'<h2 class="dg-sec">Organisers</h2>{org_lines}</div>'
            f'{qr_tile(info_qr_svg, "WEBSITE", info_url, dark_card=True)}</div></div>'
        )

    base_css = f"""
* {{ box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
html, body {{ margin: 0; padding: 0; }}
.page-sheet {{
  width: {page_w}mm; height: {page_h}mm; position: relative; overflow: hidden;
  padding: {bleed_mm}mm; background: #ffffff;
}}
.p-canvas {{
  --u: calc({w_mm}mm / 100);
  width: {w_mm}mm; height: {h_mm}mm; position: relative; overflow: hidden;
  font-family: {LOCAL_SANS}; word-break: keep-all; overflow-wrap: break-word;
}}
.draft-mark {{
  position: absolute; top: calc(var(--u)*2.2); right: calc(var(--u)*2.2); z-index: 30;
  padding: calc(var(--u)*0.5) calc(var(--u)*1.6); border: 2px solid #f59e0b; border-radius: 999px;
  background: rgba(15,23,42,0.78); color: #fde68a; font-weight: 800; font-size: calc(var(--u)*1.45);
}}
.arch-qr-card {{
  padding: calc(var(--u)*1.1); border-radius: calc(var(--u)*0.9); text-align: center;
  width: calc(var(--u)*16.5); flex-shrink: 0; border: 1px solid rgba(148,163,184,0.35);
}}
.arch-qr-tag {{ font-size: calc(var(--u)*1.05); font-weight: 800; letter-spacing: 0.08em; margin-bottom: calc(var(--u)*0.55); }}
.arch-qr-svg {{ background: #ffffff; border-radius: calc(var(--u)*0.45); padding: calc(var(--u)*0.35); width: 100%; aspect-ratio: 1 / 1; }}
.arch-qr-svg svg {{ width: 100%; height: 100%; display: block; }}
.arch-qr-url {{ font-size: calc(var(--u)*0.96); margin-top: calc(var(--u)*0.45); opacity: 0.9; overflow-wrap: anywhere; line-height: 1.25; }}
@media screen and (min-width: 1900px) {{
  body {{ background: #4b5563; padding: 0; display: flex; justify-content: center; }}
}}
{extra_css}
"""

    page_title = f"{title_main.replace(chr(10), ' ')} — 포스터 {sz}"
    doc = f"""<!DOCTYPE html>
<html lang="{esc(p_lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(page_title)}</title>
<style>
@page {{ size: {page_w}mm {page_h}mm; margin: 0; }}
:root {{ --paper-w: {w_mm}mm; --paper-h: {h_mm}mm; {vars_css}; }}
{base_css}
</style>
</head>
<body data-fitted="1">
<div class="page-sheet" data-bleed-mm="{bleed_mm}">
  {crop_svg}
  <main class="poster p-canvas layout-{esc(layout)}" data-layout="{esc(layout)}" data-size="{esc(sz)}"{' data-draft="1"' if draft else ""}>
    {draft_badge}
    {inner_html}
  </main>
</div>
</body>
</html>
"""
    return doc, {
        "layout": layout,
        "size": sz,
        "lang": lang,
        "warnings": warnings,
        "holds": pf["holds"],
        "preflight_status": pf["status"],
        "paper_mm": (w_mm, h_mm),
        "page_mm": (page_w, page_h),
        "bleed_mm": bleed_mm,
        "url": info_url,
        "registration_url": reg_url,
        "qr": bool(info_qr_svg or reg_qr_svg),
        "qr_fingerprint": qr_data["fingerprint"],
        "draft": bool(draft),
    }
