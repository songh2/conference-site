#!/usr/bin/env python3
"""12종 전문 학술행사 홈페이지 템플릿 렌더러 (scripts/academic_templates.py).

단순 색상·사진 교체가 아니라, 실제 국내외 학회·워크숍·심포지엄·국제 콘퍼런스 사례의
정보 우선순위와 조판 문법을 반영하여 다음 요소가 모두 구조적으로 다른 12종 템플릿을 생성한다:
  - 히어로(표지) 구조 및 대표 이미지/기하 작도 배치
  - 타이포그래피(명조 / 산세리프 / 영문 디스플레이) 및 색상·여백 리듬
  - 상단 내비게이션 구조 및 첫 화면 정보 우선순위
  - 연사 소개 방식 (단독 석학 모노그래프 / 사진 유·무 균형 그리드 / 플래그십 키노트 카드)
  - 일정표 형식 (단일 원본 program 기반 7종 뷰: 전체 비교·날짜별·시간순·장소별·동시 세션·모바일·인쇄용)
  - 참가 신청·제출 기한별 독립 상태 표시 및 행사 진행 5단계(준비/접수/임박/당일/종료 후) 동적 CTA
  - 모바일 전용 레이아웃(360px~768px 가로 넘침 0px) 및 인쇄 전용 레이아웃(@media print)
  - 평문 이메일 노출 0건 (v1: 난독화 캡차 모달 내장), 외부 폰트/CDN 의존성 0건
"""
import datetime
import html
import json
import re

LOCAL_SANS = '"Pretendard Variable", "Pretendard", "Apple SD Gothic Neo", "Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", system-ui, -apple-system, sans-serif'
LOCAL_SERIF = '"Source Han Serif K", "Noto Serif CJK KR", "Noto Serif KR", "Nanum Myeongjo", "AppleMyungjo", Georgia, "Times New Roman", serif'
LOCAL_DISPLAY_EN = 'Georgia, "Times New Roman", "Source Han Serif K", "Noto Serif KR", serif'
LOCAL_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'

ACADEMIC_TEMPLATE_SPECS = [
    {
        "id": "tpl-01-invited-lecture",
        "num": "01",
        "name_ko": "초청강연형",
        "name_en": "Invited Lecture",
        "badge_ko": "단일 석학 · 콜로퀴움",
        "category": "lecture",
        "hero_variant": "asymmetric-monograph",
        "font_mode": "serif-title",
        "section_order": ["about", "speakers", "program", "registration", "venue", "committees", "contact"],
        "palette": {
            "bg": "#FAF8F3", "surface": "#FFFFFF", "surface_alt": "#F2EEE5",
            "hero_bg": "#F3ECE0", "hero_fg": "#1F1A17", "hero_muted": "#5C5149",
            "ink": "#1C1917", "muted": "#57534E", "line": "#DFD9CE",
            "accent": "#7C2D12", "accent_fg": "#FFFFFF", "accent_soft": "#FBECE6",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": True,
    },
    {
        "id": "tpl-02-intensive-course",
        "num": "02",
        "name_ko": "하루 집중 강의형",
        "name_en": "One-Day Intensive Course",
        "badge_ko": "튜토리얼 · 단기 강좌",
        "category": "lecture",
        "hero_variant": "syllabus-banner",
        "font_mode": "sans-clean",
        "section_order": ["syllabus_prep", "program", "speakers", "downloads", "registration", "venue", "contact"],
        "palette": {
            "bg": "#F7F9FB", "surface": "#FFFFFF", "surface_alt": "#EDF2F7",
            "hero_bg": "#102A43", "hero_fg": "#F0F4F8", "hero_muted": "#BCCCDC",
            "ink": "#102A43", "muted": "#486581", "line": "#D9E2EC",
            "accent": "#0B5ED7", "accent_fg": "#FFFFFF", "accent_soft": "#E7F1FF",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": True,
    },
    {
        "id": "tpl-03-lecture-series",
        "num": "03",
        "name_ko": "연속 특강형",
        "name_en": "Colloquium & Lecture Series",
        "badge_ko": "다회차 시리즈 · 연속 강연",
        "category": "lecture",
        "hero_variant": "series-ledger",
        "font_mode": "serif-title",
        "section_order": ["series_overview", "program", "speakers", "about", "registration", "venue", "contact"],
        "palette": {
            "bg": "#F8F7F4", "surface": "#FFFFFF", "surface_alt": "#EFECE6",
            "hero_bg": "#1C252C", "hero_fg": "#F5F3EE", "hero_muted": "#C2C8CC",
            "ink": "#182026", "muted": "#546068", "line": "#DCDAD3",
            "accent": "#0F6258", "accent_fg": "#FFFFFF", "accent_soft": "#E6F4F1",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": False,
    },
    {
        "id": "tpl-04-dept-seminar",
        "num": "04",
        "name_ko": "연구실·학과 세미나형",
        "name_en": "Department & Lab Seminar",
        "badge_ko": "정기 세미나 · 사진 없이도 완결",
        "category": "lecture",
        "hero_variant": "swiss-broadsheet",
        "font_mode": "sans-clean",
        "section_order": ["about", "program", "speakers", "venue", "registration", "contact"],
        "palette": {
            "bg": "#FFFFFF", "surface": "#F9FAFB", "surface_alt": "#F3F4F6",
            "hero_bg": "#FFFFFF", "hero_fg": "#111827", "hero_muted": "#4B5563",
            "ink": "#111827", "muted": "#4B5563", "line": "#E5E7EB",
            "accent": "#1E3A8A", "accent_fg": "#FFFFFF", "accent_soft": "#EFF6FF",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": True,
    },
    {
        "id": "tpl-05-speaker-workshop",
        "num": "05",
        "name_ko": "연사 중심 워크숍형",
        "name_en": "Speaker-Focused Research Workshop",
        "badge_ko": "초청 연사·연구 주제 우선 (추천)",
        "category": "workshop",
        "hero_variant": "geometric-lattice",
        "font_mode": "serif-title",
        "section_order": ["about", "speakers", "program", "committees", "registration", "venue", "contact"],
        "palette": {
            "bg": "#F6F6F2", "surface": "#FFFFFF", "surface_alt": "#ECECE4",
            "hero_bg": "#122950", "hero_fg": "#FFF7E2", "hero_muted": "#C8D8F4",
            "ink": "#16202A", "muted": "#4E5D6C", "line": "#D8DDD8",
            "accent": "#123873", "accent_fg": "#FFFFFF", "accent_soft": "#EBF1FA",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": False,
    },
    {
        "id": "tpl-06-joint-symposium",
        "num": "06",
        "name_ko": "대학 간 공동 심포지엄형",
        "name_en": "Inter-University Joint Symposium",
        "badge_ko": "양교 공동 주최 · 회차 아카이브 (추천)",
        "category": "workshop",
        "hero_variant": "bilateral-masthead",
        "font_mode": "serif-title",
        "section_order": ["about", "speakers", "program", "venue", "past_editions", "committees", "registration", "contact"],
        "palette": {
            "bg": "#F9F7F3", "surface": "#FFFFFF", "surface_alt": "#F1EDE5",
            "hero_bg": "#6E2323", "hero_fg": "#FFF9F2", "hero_muted": "#F2D6D3",
            "ink": "#231B1A", "muted": "#5F5250", "line": "#E2DAD2",
            "accent": "#7A2323", "accent_fg": "#FFFFFF", "accent_soft": "#FBF0EE",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": False,
    },
    {
        "id": "tpl-07-timetable-conference",
        "num": "07",
        "name_ko": "시간표 중심 학술대회형",
        "name_en": "Timetable-First Conference",
        "badge_ko": "전체·날짜별 시간표 즉시 진입 (추천)",
        "category": "conference",
        "hero_variant": "compact-timetable-strip",
        "font_mode": "sans-clean",
        "section_order": ["program", "speakers", "registration", "about", "venue", "committees", "contact"],
        "palette": {
            "bg": "#F6F7F5", "surface": "#FFFFFF", "surface_alt": "#EBEEE9",
            "hero_bg": "#152D29", "hero_fg": "#F2F8EE", "hero_muted": "#BBD4C8",
            "ink": "#152623", "muted": "#4B5E5A", "line": "#D6DDD9",
            "accent": "#0B6655", "accent_fg": "#FFFFFF", "accent_soft": "#E6F5F1",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": True,
    },
    {
        "id": "tpl-08-registration-workshop",
        "num": "08",
        "name_ko": "참가 신청 중심 워크숍형",
        "name_en": "Registration & Hands-On Workshop",
        "badge_ko": "참가 조건 · 준비물 · 신청 우선",
        "category": "workshop",
        "hero_variant": "action-split-card",
        "font_mode": "sans-clean",
        "section_order": ["registration", "syllabus_prep", "program", "speakers", "venue", "about", "contact"],
        "palette": {
            "bg": "#F6F6FA", "surface": "#FFFFFF", "surface_alt": "#ECECF5",
            "hero_bg": "#251E54", "hero_fg": "#FFFFFF", "hero_muted": "#CFCBF0",
            "ink": "#1B1833", "muted": "#534F6E", "line": "#DCDCE8",
            "accent": "#3B28A8", "accent_fg": "#FFFFFF", "accent_soft": "#EFEFFE",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": True,
    },
    {
        "id": "tpl-09-annual-meeting",
        "num": "09",
        "name_ko": "정기학술대회 및 정기총회형",
        "name_en": "Annual Academic Meeting & General Assembly",
        "badge_ko": "기한별 상태 · 총회 · 분과 발표",
        "category": "conference",
        "hero_variant": "society-deadlines-portal",
        "font_mode": "serif-title",
        "section_order": ["deadlines_board", "program", "assembly_notice", "speakers", "registration", "committees", "sponsors", "venue", "contact"],
        "palette": {
            "bg": "#FAF7F2", "surface": "#FFFFFF", "surface_alt": "#F3ECE1",
            "hero_bg": "#3A1D1B", "hero_fg": "#FFF4DC", "hero_muted": "#E8CEB0",
            "ink": "#241917", "muted": "#5E4F4B", "line": "#E3D9CC",
            "accent": "#8A3324", "accent_fg": "#FFFFFF", "accent_soft": "#FCEEEB",
        },
        "default_lang": "ko",
        "hide_single_day_tabs": False,
    },
    {
        "id": "tpl-10-bilateral-conference",
        "num": "10",
        "name_ko": "국제 교류 학회형",
        "name_en": "International Bilateral Exchange Conference",
        "badge_ko": "국·영문 병기 · 시간대 · 방문자 안내",
        "category": "international",
        "hero_variant": "bilingual-exchange",
        "font_mode": "en-editorial",
        "section_order": ["about", "speakers", "program", "intl_guide", "registration", "venue", "committees", "contact"],
        "palette": {
            "bg": "#F7F8FA", "surface": "#FFFFFF", "surface_alt": "#EDF0F5",
            "hero_bg": "#162A3A", "hero_fg": "#F5F8FA", "hero_muted": "#BDD0DE",
            "ink": "#15232E", "muted": "#4E606E", "line": "#D8E0E7",
            "accent": "#0F4C81", "accent_fg": "#FFFFFF", "accent_soft": "#E8F1F8",
        },
        "default_lang": "en",
        "hide_single_day_tabs": False,
    },
    {
        "id": "tpl-11-large-congress",
        "num": "11",
        "name_ko": "대규모 국제학술대회형",
        "name_en": "Large-Scale International Congress",
        "badge_ko": "다트랙 컨벤션 · 부문별 기한 · 후원 로고",
        "category": "international",
        "hero_variant": "congress-portal",
        "font_mode": "sans-clean",
        "section_order": ["deadlines_board", "speakers", "program", "registration", "intl_guide", "sponsors", "committees", "venue", "contact"],
        "palette": {
            "bg": "#F5F7FA", "surface": "#FFFFFF", "surface_alt": "#E9EEF5",
            "hero_bg": "#0B1F3A", "hero_fg": "#FFFFFF", "hero_muted": "#B8CBE4",
            "ink": "#0F1E32", "muted": "#4A5C75", "line": "#D5DFEC",
            "accent": "#0B4F9E", "accent_fg": "#FFFFFF", "accent_soft": "#E7F0FC",
        },
        "default_lang": "en",
        "hide_single_day_tabs": False,
    },
    {
        "id": "tpl-12-premium-international",
        "num": "12",
        "name_ko": "프리미엄 국제 콘퍼런스형",
        "name_en": "Flagship International Conference",
        "badge_ko": "플래그십 국제학회 · 체류·공항 컨시어지",
        "category": "international",
        "hero_variant": "flagship-stage",
        "font_mode": "en-editorial",
        "section_order": ["deadlines_board", "about", "speakers", "program", "intl_guide", "registration", "venue", "sponsors", "committees", "contact"],
        "palette": {
            "bg": "#F7F8F6", "surface": "#FFFFFF", "surface_alt": "#ECEFEA",
            "hero_bg": "#0A3634", "hero_fg": "#F4FAF8", "hero_muted": "#B8DBD6",
            "ink": "#132625", "muted": "#495E5C", "line": "#D6DFDD",
            "accent": "#0B5D57", "accent_fg": "#FFFFFF", "accent_soft": "#E5F4F2",
        },
        "default_lang": "en",
        "hide_single_day_tabs": False,
    },
]

ACADEMIC_TEMPLATE_IDS = tuple(t["id"] for t in ACADEMIC_TEMPLATE_SPECS)
ACADEMIC_TEMPLATE_BY_ID = {t["id"]: t for t in ACADEMIC_TEMPLATE_SPECS}

# 17종 공식 세션 유형 + 레거시 호환
SESSION_KINDS_META = {
    "keynote": {"ko": "기조강연", "en": "Keynote Lecture", "general": False, "tone": "accent"},
    "invited": {"ko": "초청강연", "en": "Invited Talk", "general": False, "tone": "accent"},
    "talk": {"ko": "연구발표", "en": "Research Talk", "general": False, "tone": "talk"},
    "poster": {"ko": "포스터 발표", "en": "Poster Session", "general": False, "tone": "poster"},
    "panel": {"ko": "패널토론", "en": "Panel Discussion", "general": False, "tone": "talk"},
    "hands_on": {"ko": "실습", "en": "Hands-On Lab", "general": False, "tone": "poster"},
    "opening": {"ko": "개회식", "en": "Opening Ceremony", "general": True, "tone": "ceremony"},
    "closing": {"ko": "폐회식", "en": "Closing Ceremony", "general": True, "tone": "ceremony"},
    "registration": {"ko": "참가 등록", "en": "Registration", "general": True, "tone": "general"},
    "break": {"ko": "휴식", "en": "Coffee Break", "general": True, "tone": "general"},
    "lunch": {"ko": "점심", "en": "Lunch", "general": True, "tone": "general"},
    "meal": {"ko": "식사", "en": "Meal", "general": True, "tone": "general"},
    "banquet": {"ko": "만찬", "en": "Banquet & Reception", "general": True, "tone": "social"},
    "social": {"ko": "만찬·친교", "en": "Social Event", "general": True, "tone": "social"},
    "award": {"ko": "시상식", "en": "Awards Ceremony", "general": True, "tone": "ceremony"},
    "photo": {"ko": "단체사진", "en": "Group Photo", "general": True, "tone": "general"},
    "assembly": {"ko": "정기총회", "en": "General Assembly", "general": True, "tone": "assembly"},
    "meeting": {"ko": "회의·총회", "en": "Meeting", "general": True, "tone": "assembly"},
    "tour": {"ko": "기관 견학", "en": "Technical & Campus Tour", "general": True, "tone": "social"},
    "custom": {"ko": "기타 행사", "en": "Special Session", "general": False, "tone": "talk"},
    "other": {"ko": "기타", "en": "Other", "general": False, "tone": "talk"},
    "session": {"ko": "세션 표제", "en": "Session", "general": True, "tone": "ceremony"},
    "part": {"ko": "부(Part)", "en": "Part", "general": True, "tone": "ceremony"},
}

LIFECYCLE_PHASES = {
    "preparing": {"ko": "행사 준비 중", "en": "In Preparation", "cta_ko": "프로그램 초안 보기", "cta_en": "View Draft Programme", "target": "#program"},
    "registration_open": {"ko": "참가 신청 접수 중", "en": "Registration Open", "cta_ko": "참가 신청하기", "cta_en": "Register Now", "target": "#registration"},
    "upcoming": {"ko": "행사 임박 · 사전 안내", "en": "Upcoming Event", "cta_ko": "오시는 길 · 일정 확인", "cta_en": "Check Venue & Schedule", "target": "#program"},
    "live_today": {"ko": "오늘 행사 진행 중", "en": "Live Today", "cta_ko": "오늘 시간표 바로가기", "cta_en": "Today's Timetable", "target": "#program"},
    "post_event": {"ko": "행사 종료 · 자료 아카이브", "en": "Event Concluded", "cta_ko": "발표자료 · 기록 보기", "cta_en": "View Proceedings & Archive", "target": "#program"},
}


def esc(v):
    return html.escape(str(v or ""), quote=True)


def tx(obj, lang="ko"):
    if obj is None:
        return ""
    if isinstance(obj, str):
        return obj.strip()
    if isinstance(obj, dict):
        other = "en" if lang == "ko" else "ko"
        return str(obj.get(lang) or obj.get(other) or "").strip()
    return str(obj).strip()


def bi_span(obj, lang="ko", cls="", tag="span", show_untranslated=False):
    if obj is None:
        return ""
    if isinstance(obj, str):
        s = obj.strip()
        return f'<{tag} class="{esc(cls)}">{esc(s)}</{tag}>' if s else ""
    ko = str(obj.get("ko") or "").strip()
    en = str(obj.get("en") or "").strip()
    if not ko and not en:
        return ""
    cur = (ko or en) if lang == "ko" else (en or ko)
    badge = ""
    if show_untranslated and lang == "en" and not en and ko:
        badge = ' <small class="at-untranslated-tag">[KO only]</small>'
    cls_attr = f' class="{esc(cls)}"' if cls else ""
    return (
        f'<{tag}{cls_attr} data-bi-ko="{esc(ko)}" data-bi-en="{esc(en)}">'
        f'{esc(cur)}{badge}</{tag}>'
    )


def _resolve_lifecycle_state(data, today_iso=None):
    lc = data.get("lifecycle") if isinstance(data.get("lifecycle"), dict) else {}
    if not today_iso:
        sim = str(lc.get("simulated_today") or "").strip()
        today_iso = sim if re.match(r"^\d{4}-\d{2}-\d{2}$", sim) else datetime.date.today().isoformat()
    mode = str(lc.get("mode") or "auto").strip()
    manual_stage = str(lc.get("stage") or "").strip()
    if mode == "manual" and manual_stage in LIFECYCLE_PHASES:
        return manual_stage, LIFECYCLE_PHASES[manual_stage]

    dates = data.get("dates") or {}
    start = str(dates.get("start") or "").strip()
    end = str(dates.get("end") or start).strip()
    reg = data.get("registration") or {}
    reg_status = str(reg.get("status") or "auto").strip()
    has_reg_link = bool(str(reg.get("form_url") or "").strip() or str(reg.get("endpoint") or "").strip())
    deadline = str(reg.get("deadline") or "").strip()

    if end and today_iso > end:
        return "post_event", LIFECYCLE_PHASES["post_event"]
    if start and end and start <= today_iso <= end:
        return "live_today", LIFECYCLE_PHASES["live_today"]
    if reg_status == "open" and has_reg_link:
        return "registration_open", LIFECYCLE_PHASES["registration_open"]
    if reg_status == "soon":
        return "preparing", LIFECYCLE_PHASES["preparing"]
    if reg_status == "auto" and has_reg_link:
        if not deadline or today_iso <= deadline:
            return "registration_open", LIFECYCLE_PHASES["registration_open"]
    if start:
        try:
            d_start = datetime.date.fromisoformat(start)
            d_now = datetime.date.fromisoformat(today_iso)
            if 0 < (d_start - d_now).days <= 14:
                return "upcoming", LIFECYCLE_PHASES["upcoming"]
        except ValueError:
            pass
    if reg_status == "closed" or (deadline and today_iso > deadline):
        return "upcoming", LIFECYCLE_PHASES["upcoming"]
    return "preparing", LIFECYCLE_PHASES["preparing"]


def _resolve_custom_palette(spec, data):
    pal = dict(spec["palette"])
    ed = data.get("editorial_design") if isinstance(data.get("editorial_design"), dict) else {}
    wd = data.get("web_design") if isinstance(data.get("web_design"), dict) else {}
    custom_accent = str(ed.get("custom_accent") or wd.get("accent") or "").strip()
    if re.match(r"^#[0-9a-fA-F]{6}$", custom_accent):
        pal["accent"] = custom_accent
    return pal


def _geometric_lattice_svg(stroke="#99BFFA"):
    return (
        f'<svg class="at-geo-svg" viewBox="0 0 640 320" fill="none" aria-hidden="true">'
        f'<g stroke="{esc(stroke)}" stroke-opacity="0.24" stroke-width="1">'
        f'<circle cx="520" cy="160" r="130"/><circle cx="520" cy="160" r="88"/><circle cx="520" cy="160" r="46"/>'
        f'<circle cx="432" cy="160" r="88"/><circle cx="564" cy="96" r="64"/>'
        f'<line x1="340" y1="160" x2="640" y2="160"/><line x1="520" y1="10" x2="520" y2="310"/>'
        f'<path d="M360 280 Q470 60 620 140"/></g></svg>'
    )


def _render_hero_media(data, spec):
    ed = data.get("editorial_design") if isinstance(data.get("editorial_design"), dict) else {}
    if ed.get("_explicit_no_photo") or ed.get("visual_mode") == "typographic":
        return ""
    hero = data.get("hero") or {}
    img = str(hero.get("image") or "").strip()
    if ed.get("visual_mode") == "illustration" and not img:
        pal = _resolve_custom_palette(spec, data)
        return (
            f'<figure class="at-hero-figure at-hero-illustration" data-region="hero" style="padding:20px;display:flex;align-items:center;justify-content:center;min-height:220px">'
            f'<svg viewBox="0 0 420 240" fill="none" aria-hidden="true" style="width:100%;max-width:380px;height:auto">'
            f'<rect x="8" y="8" width="404" height="224" rx="12" stroke="{esc(pal["accent"])}" stroke-opacity="0.35" stroke-width="1.4"/>'
            f'<circle cx="210" cy="120" r="82" stroke="{esc(pal["accent"])}" stroke-opacity="0.55" stroke-width="1.6"/>'
            f'<circle cx="164" cy="120" r="52" stroke="{esc(pal["accent"])}" stroke-opacity="0.4" stroke-width="1.3"/>'
            f'<circle cx="256" cy="120" r="52" stroke="{esc(pal["accent"])}" stroke-opacity="0.4" stroke-width="1.3"/>'
            f'<line x1="36" y1="120" x2="384" y2="120" stroke="{esc(pal["accent"])}" stroke-opacity="0.3" stroke-dasharray="4 4"/>'
            f'<line x1="210" y1="24" x2="210" y2="216" stroke="{esc(pal["accent"])}" stroke-opacity="0.3" stroke-dasharray="4 4"/>'
            f'</svg></figure>'
        )
    if not img:
        return ""
    fp = ed.get("focal_point")
    fx, fy = 50.0, 46.0
    if isinstance(fp, (list, tuple)) and len(fp) == 2:
        try:
            fx = max(0.0, min(100.0, float(fp[0]) * (100.0 if float(fp[0]) <= 1.0 else 1.0)))
            fy = max(0.0, min(100.0, float(fp[1]) * (100.0 if float(fp[1]) <= 1.0 else 1.0)))
        except (TypeError, ValueError):
            pass
    bright = max(0.45, min(1.5, float(ed.get("photo_brightness") or 1.0)))
    scrim = max(0.0, min(0.85, float(ed.get("photo_scrim") if ed.get("photo_scrim") is not None else 0.0)))
    fit = "contain" if str(ed.get("photo_fit") or "cover") == "contain" else "cover"
    credit_html = bi_span(hero.get("credit"), "ko", cls="at-photo-credit", tag="figcaption")
    scrim_div = f'<span class="at-hero-scrim" aria-hidden="true" style="position:absolute;inset:0;background:rgba(8,15,26,{scrim:.2f});pointer-events:none"></span>' if scrim > 0 else ""
    return (
        f'<figure class="at-hero-figure" data-region="hero">'
        f'<img src="{esc(img)}" alt="" style="object-fit:{fit};object-position:{fx:.1f}% {fy:.1f}%;filter:brightness({bright:.2f});">'
        f'{scrim_div}{credit_html}</figure>'
    )


def _render_deadlines_board(data, lang):
    reg = data.get("registration") or {}
    cats = reg.get("categories") if isinstance(reg.get("categories"), list) else []
    today_iso = datetime.date.today().isoformat()
    cards = []
    if cats:
        for idx, c in enumerate(cats):
            if not isinstance(c, dict):
                continue
            lbl = bi_span(c.get("label") or {"ko": "신청 항목", "en": "Submission"}, lang, tag="strong")
            dl = str(c.get("deadline") or "").strip()
            ext_dl = str(c.get("extended_deadline") or "").strip()
            tz = str(c.get("timezone") or reg.get("timezone") or "Asia/Seoul").strip()
            st = str(c.get("status") or "auto").strip()
            url = str(c.get("url") or "").strip()
            eff_dl = ext_dl or dl
            if st == "auto":
                if not url and not eff_dl:
                    st_code = "tba"
                elif eff_dl and today_iso > eff_dl:
                    st_code = "closed"
                elif ext_dl:
                    st_code = "extended"
                else:
                    st_code = "open" if url else "soon"
            else:
                st_code = st
            badge_map = {
                "open": ({"ko": "접수 중", "en": "Open"}, "is-open"),
                "extended": ({"ko": "마감 연장", "en": "Extended"}, "is-extended"),
                "soon": ({"ko": "접수 예정", "en": "Upcoming"}, "is-soon"),
                "closed": ({"ko": "마감", "en": "Closed"}, "is-closed"),
                "tba": ({"ko": "일정 추후 공지", "en": "TBA"}, "is-soon"),
            }
            b_obj, b_cls = badge_map.get(st_code, ({"ko": "안내", "en": "Info"}, "is-soon"))
            date_html = ""
            if ext_dl and dl and ext_dl != dl:
                date_html = f'<div class="at-dl-date"><del>{esc(dl)}</del> → <b>{esc(ext_dl)}</b> <small>({esc(tz)})</small></div>'
            elif eff_dl:
                date_html = f'<div class="at-dl-date"><b>{esc(eff_dl)}</b> <small>({esc(tz)})</small></div>'
            action_html = ""
            if url and st_code in ("open", "extended"):
                btn_lbl = bi_span({"ko": "바로가기 ↗", "en": "Submit / Apply ↗"}, lang)
                action_html = f'<a class="at-dl-link" href="{esc(url)}" target="_blank" rel="noopener">{btn_lbl}</a>'
            cards.append(
                f'<div class="at-dl-card {b_cls}" data-region="registration" data-cat-idx="{idx}">'
                f'<div class="at-dl-top">{lbl}<span class="at-status-pill {b_cls}">{bi_span(b_obj, lang)}</span></div>'
                f'{date_html}{action_html}</div>'
            )
    else:
        dl = str(reg.get("deadline") or "").strip()
        dl_disp = bi_span(reg.get("deadline_display"), lang) or esc(dl or ("추후 공지" if lang == "ko" else "TBA"))
        fee = bi_span(reg.get("fee"), lang) or esc("무료" if lang == "ko" else "Free")
        tz = str(reg.get("timezone") or "Asia/Seoul").strip()
        st = str(reg.get("status") or "auto").strip()
        has_link = bool(reg.get("form_url") or reg.get("endpoint"))
        is_closed = st == "closed" or (st == "auto" and dl and today_iso > dl)
        st_obj = {"ko": "마감", "en": "Closed"} if is_closed else ({"ko": "접수 중", "en": "Open"} if has_link else {"ko": "안내 준비 중", "en": "Preparing"})
        st_cls = "is-closed" if is_closed else ("is-open" if has_link else "is-soon")
        cards.append(
            f'<div class="at-dl-card {st_cls}" data-region="registration">'
            f'<div class="at-dl-top">{bi_span({"ko": "참가 등록 기한", "en": "Registration Deadline"}, lang, tag="strong")}'
            f'<span class="at-status-pill {st_cls}">{bi_span(st_obj, lang)}</span></div>'
            f'<div class="at-dl-date"><b>{dl_disp}</b> <small>({esc(tz)})</small></div>'
            f'<div class="at-dl-fee">{bi_span({"ko": "참가비", "en": "Fee"}, lang)}: {fee}</div>'
            f'</div>'
        )
    if not cards:
        return ""
    sec_title = bi_span({"ko": "주요 신청 및 제출 기한", "en": "Key Dates & Deadlines"}, lang, tag="h2", cls="at-sec-title")
    return f'<section class="at-section at-sec-deadlines" id="deadlines" data-region="registration"><div class="at-wrap">{sec_title}<div class="at-dl-grid">{"".join(cards)}</div></div></section>'


def _render_speakers_section(data, spec, lang):
    speakers = [s for s in (data.get("speakers") or []) if isinstance(s, dict) and (tx(s.get("name"), "ko") or tx(s.get("name"), "en"))]
    if not speakers:
        return ""
    is_solo = spec["id"] in ("tpl-01-invited-lecture", "tpl-02-intensive-course") and len(speakers) == 1
    sec_heading = {"ko": "연사 소개" if is_solo else "초청 연사 및 발표 주제", "en": "Featured Speaker" if is_solo else "Invited Speakers"}
    cards = []
    for idx, sp in enumerate(speakers):
        sid = str(sp.get("id") or f"spk-{idx+1}")
        photo = str(sp.get("photo") or "").strip() if sp.get("portrait_consent") is True else ""
        nm_ko = tx(sp.get("name"), "ko")
        nm_en = tx(sp.get("name"), "en")
        initials = ((nm_en or nm_ko or "S")[:1]).upper()
        avatar_html = (
            f'<img class="at-spk-photo" src="{esc(photo)}" alt="{esc(nm_ko or nm_en)}">'
            if photo else f'<span class="at-spk-monogram" aria-hidden="true">{esc(initials)}</span>'
        )
        # tpl-05 연사 중심 워크숍형은 사진이 없는 연구자도 균형 잡힌 활자 카드로 조판
        if spec["id"] == "tpl-05-speaker-workshop" and not photo:
            avatar_html = ""
        grp_html = bi_span(sp.get("group"), lang, cls="at-spk-group")
        name_html = bi_span(sp.get("name"), lang, cls="at-spk-name", tag="h3")
        aff_html = bi_span(sp.get("affiliation"), lang, cls="at-spk-aff")
        talk_html = bi_span(sp.get("title"), lang, cls="at-spk-talk", tag="p") if (tx(sp.get("title"), "ko") or tx(sp.get("title"), "en")) else ""
        abs_raw = sp.get("abstract")
        abs_html = ""
        if tx(abs_raw, "ko") or tx(abs_raw, "en"):
            if is_solo:
                abs_html = f'<div class="at-spk-abstract-open">{bi_span(abs_raw, lang, tag="p")}</div>'
            else:
                sum_lbl = bi_span({"ko": "발표 초록 보기", "en": "Read Abstract"}, lang)
                abs_html = f'<details class="at-spk-details"><summary>{sum_lbl}</summary><div class="at-spk-abs-body">{bi_span(abs_raw, lang, tag="p")}</div></details>'
        links = []
        if sp.get("url"):
            links.append(f'<a class="at-chip-link" href="{esc(sp["url"])}" target="_blank" rel="noopener">{bi_span({"ko": "연구자 홈페이지 ↗", "en": "Website ↗"}, lang)}</a>')
        if sp.get("email_enc"):
            links.append(f'<button type="button" class="at-chip-link" data-email-enc="{esc(sp["email_enc"])}">{bi_span({"ko": "이메일 확인", "en": "Email"}, lang)}</button>')
        slides = sp.get("slides")
        if isinstance(slides, str) and slides.strip():
            links.append(f'<a class="at-chip-link" href="{esc(slides)}" target="_blank" rel="noopener">{bi_span({"ko": "발표자료", "en": "Slides"}, lang)}</a>')
        elif isinstance(slides, list):
            for sl in slides:
                if isinstance(sl, dict) and sl.get("url"):
                    links.append(f'<a class="at-chip-link" href="{esc(sl["url"])}" target="_blank" rel="noopener">{bi_span(sl.get("label") or {"ko": "발표자료", "en": "Slides"}, lang)}</a>')
        links_html = f'<div class="at-spk-links">{"".join(links)}</div>' if links else ""
        cards.append(
            f'<article class="at-spk-card{" is-solo" if is_solo else ""}{" no-photo-card" if not avatar_html else ""}" id="spk-{esc(sid)}" data-region="speakers" data-speaker-idx="{idx}">'
            f'{f"<div class=at-spk-media>{avatar_html}</div>" if avatar_html else ""}'
            f'<div class="at-spk-body">{grp_html}{name_html}{aff_html}{talk_html}{abs_html}{links_html}</div>'
            f'</article>'
        )
    grid_cls = "at-spk-grid is-solo-grid" if is_solo else ("at-spk-grid is-dense-grid" if len(speakers) >= 9 else "at-spk-grid")
    return (
        f'<section class="at-section at-sec-speakers" id="speakers" data-region="speakers">'
        f'<div class="at-wrap">'
        f'<div class="at-sec-head">{bi_span(sec_heading, lang, tag="h2", cls="at-sec-title")}'
        f'<span class="at-sec-count">{len(speakers)}{"명" if lang == "ko" else " speakers"}</span></div>'
        f'<div class="{grid_cls}">{"".join(cards)}</div>'
        f'</div></section>'
    )


def _render_program_section(data, spec, lang):
    program = [d for d in (data.get("program") or []) if isinstance(d, dict) and (d.get("date") or d.get("items"))]
    if not program:
        return ""
    spk_map = {str(s.get("id")): s for s in (data.get("speakers") or []) if isinstance(s, dict) and s.get("id")}
    venue_default_room = (data.get("venue") or {}).get("room")
    multi_day = len(program) > 1

    # Collect all normalized items across days & rooms for our 7 unified views!
    flat_items = []
    rooms_seen = []
    has_parallel = False
    for d_idx, day in enumerate(program):
        d_iso = str(day.get("date") or f"day-{d_idx+1}")
        d_lbl = day.get("label") or {"ko": d_iso, "en": d_iso}
        time_counts = {}
        for i_idx, it in enumerate(day.get("items") or []):
            if not isinstance(it, dict):
                continue
            tm = str(it.get("time") or "").strip()
            kind = str(it.get("kind") or "talk").strip()
            kmeta = SESSION_KINDS_META.get(kind, SESSION_KINDS_META["talk"])
            sp_obj = spk_map.get(str(it.get("speaker_id") or ""))
            room_obj = it.get("room") or it.get("track") or venue_default_room or {"ko": "본회장", "en": "Main Hall"}
            room_key = tx(room_obj, "ko") or tx(room_obj, "en") or "Main"
            if room_key and room_key not in rooms_seen:
                rooms_seen.append(room_key)
            if tm and not kmeta["general"]:
                time_counts[tm] = time_counts.get(tm, 0) + 1
                if time_counts[tm] >= 2:
                    has_parallel = True

            title_obj = it.get("title")
            if sp_obj and (tx(sp_obj.get("title"), "ko") or tx(sp_obj.get("title"), "en")):
                if tx(title_obj, "ko") in ("", "강연", "발표", "Talk"):
                    title_obj = sp_obj.get("title")
            spk_disp = ""
            if sp_obj:
                spk_disp = (
                    f'<a class="at-prog-spk-link" href="#spk-{esc(sp_obj["id"])}">'
                    f'{bi_span(sp_obj.get("name"), lang)}'
                    f'{f" <small>({bi_span(sp_obj.get(chr(97)+chr(102)+chr(102)+chr(105)+chr(108)+chr(105)+chr(97)+chr(116)+chr(105)+chr(111)+chr(110)), lang)})</small>" if (tx(sp_obj.get("affiliation"), "ko") or tx(sp_obj.get("affiliation"), "en")) else ""}'
                    f'</a>'
                )
            elif not kmeta["general"] and (tx(it.get("speaker"), "ko") or tx(it.get("speaker"), "en")):
                spk_disp = f'<span class="at-prog-spk-text">{bi_span(it.get("speaker"), lang)}</span>'

            abs_drawer = ""
            if sp_obj and (tx(sp_obj.get("abstract"), "ko") or tx(sp_obj.get("abstract"), "en")):
                abs_drawer = (
                    f'<details class="at-prog-abs"><summary>{bi_span({"ko": "초록 · 장소 상세", "en": "Abstract & Room"}, lang)}</summary>'
                    f'<div class="at-prog-abs-box">{bi_span(sp_obj.get("abstract"), lang, tag="p")}</div></details>'
                )
            note_html = bi_span(it.get("note"), lang, cls="at-prog-note", tag="div") if it.get("note") else ""
            tent_html = f'<span class="at-tentative-badge">{bi_span({"ko": "예정", "en": "Tentative"}, lang)}</span>' if (it.get("tentative") or day.get("tentative")) else ""
            custom_kind_lbl = it.get("custom_kind_label") if kind == "custom" and it.get("custom_kind_label") else {"ko": kmeta["ko"], "en": kmeta["en"]}

            flat_items.append({
                "day_idx": d_idx,
                "item_idx": i_idx,
                "date": d_iso,
                "day_label": d_lbl,
                "time": tm,
                "kind": kind,
                "kind_meta": kmeta,
                "kind_badge_html": f'<span class="at-kind-pill tone-{esc(kmeta["tone"])}">{bi_span(custom_kind_lbl, lang)}</span>',
                "room_obj": room_obj,
                "room_key": room_key,
                "title_html": bi_span(title_obj, lang, cls="at-prog-title", tag="strong", show_untranslated=(spec["category"] == "international")),
                "spk_html": spk_disp,
                "note_html": note_html,
                "abs_html": abs_drawer,
                "tent_html": tent_html,
            })

    # 7종 뷰 전환 탭 (전체 일정표 / 날짜별 일정표 / 시간순 목록 / 장소별 일정 / 동시 진행 세션 / 모바일 일정표 / 인쇄용 일정표)
    default_view = "by-day" if (multi_day and spec["id"] != "tpl-07-timetable-conference") else "overview"
    if spec["id"] == "tpl-03-lecture-series":
        default_view = "chronological"
    user_pref_view = str(data.get("program_default_view") or "").strip()
    if user_pref_view in ("overview", "by-day", "chronological", "by-room", "parallel", "mobile-cards", "printable"):
        default_view = user_pref_view
    view_defs = [
        ("overview", {"ko": "전체 일정표", "en": "Full Timetable"}),
        ("by-day", {"ko": "날짜별 일정표", "en": "By Date"}),
        ("chronological", {"ko": "시간순 목록", "en": "Chronological"}),
        ("by-room", {"ko": "장소별 일정", "en": "By Room"}),
        ("parallel", {"ko": "동시 진행 세션", "en": "Parallel Sessions"}),
        ("mobile-cards", {"ko": "모바일 일정표", "en": "Mobile Cards"}),
        ("printable", {"ko": "인쇄용 일정표", "en": "Print View"}),
    ]
    view_tabs_html = "".join(
        f'<button type="button" class="at-view-tab{" is-active" if vid == default_view else ""}" data-prog-view-btn="{vid}" aria-pressed="{"true" if vid == default_view else "false"}">{bi_span(vlbl, lang)}</button>'
        for vid, vlbl in view_defs
    )

    # View 1: 전체 일정표 (Overview table across all days)
    ov_rows = []
    for row in flat_items:
        day_col = f'<td class="at-col-day">{bi_span(row["day_label"], lang)}</td>' if multi_day else ""
        ov_rows.append(
            f'<tr class="at-tr-{"general" if row["kind_meta"]["general"] else "talk"}" data-region="program" data-day-idx="{row["day_idx"]}" data-item-idx="{row["item_idx"]}">'
            f'{day_col}'
            f'<th scope="row" class="at-col-time">{esc(row["time"])}</th>'
            f'<td class="at-col-kind">{row["kind_badge_html"]}</td>'
            f'<td class="at-col-main">{row["title_html"]} {row["tent_html"]}{f"<div class=at-row-spk>{row[chr(115)+chr(112)+chr(107)+chr(95)+chr(104)+chr(116)+chr(109)+chr(108)]}</div>" if row["spk_html"] else ""}{row["note_html"]}{row["abs_html"]}</td>'
            f'<td class="at-col-room">{bi_span(row["room_obj"], lang)}</td>'
            f'</tr>'
        )
    ov_head_day = f'<th>{bi_span({"ko": "날짜", "en": "Date"}, lang)}</th>' if multi_day else ""
    view_overview = (
        f'<div class="at-prog-pane{" is-active" if default_view == "overview" else ""}" data-prog-pane="overview">'
        f'<div class="at-table-scroll"><table class="at-prog-table"><thead><tr>{ov_head_day}'
        f'<th>{bi_span({"ko": "시간", "en": "Time"}, lang)}</th>'
        f'<th>{bi_span({"ko": "유형", "en": "Type"}, lang)}</th>'
        f'<th>{bi_span({"ko": "발표 및 행사 내용", "en": "Session & Speaker"}, lang)}</th>'
        f'<th>{bi_span({"ko": "장소", "en": "Room"}, lang)}</th></tr></thead>'
        f'<tbody>{"".join(ov_rows)}</tbody></table></div></div>'
    )

    # View 2: 날짜별 일정표 (By-Day tabs)
    day_btns = []
    day_panels = []
    for d_idx, day in enumerate(program):
        d_iso = str(day.get("date") or f"day-{d_idx+1}")
        d_lbl = day.get("label") or {"ko": d_iso, "en": d_iso}
        if not spec.get("hide_single_day_tabs") or multi_day:
            day_btns.append(
                f'<button type="button" class="at-day-tab{" is-active" if d_idx == 0 else ""}" data-day-target="{esc(d_iso)}">{bi_span(d_lbl, lang)}</button>'
            )
        d_rows = [r for r in flat_items if r["day_idx"] == d_idx]
        trs = "".join(
            f'<tr class="at-tr-{"general" if r["kind_meta"]["general"] else "talk"}" data-region="program" data-day-idx="{r["day_idx"]}" data-item-idx="{r["item_idx"]}">'
            f'<th scope="row" class="at-col-time">{esc(r["time"])}</th>'
            f'<td class="at-col-main"><div class="at-inline-badges">{r["kind_badge_html"]}{r["tent_html"]}<span class="at-room-inline">{bi_span(r["room_obj"], lang)}</span></div>'
            f'{r["title_html"]}{f"<div class=at-row-spk>{r[chr(115)+chr(112)+chr(107)+chr(95)+chr(104)+chr(116)+chr(109)+chr(108)]}</div>" if r["spk_html"] else ""}{r["note_html"]}{r["abs_html"]}</td></tr>'
            for r in d_rows
        )
        day_panels.append(
            f'<div class="at-day-panel{" is-active" if d_idx == 0 else ""}" data-day-panel="{esc(d_iso)}">'
            f'<h3 class="at-day-subheading">{bi_span(d_lbl, lang)}</h3>'
            f'<div class="at-table-scroll"><table class="at-prog-table"><tbody>{trs}</tbody></table></div></div>'
        )
    day_nav_bar = f'<div class="at-day-tabs">{"".join(day_btns)}</div>' if day_btns else ""
    view_by_day = f'<div class="at-prog-pane{" is-active" if default_view == "by-day" else ""}" data-prog-pane="by-day">{day_nav_bar}{"".join(day_panels)}</div>'

    # View 3: 시간순 목록 (Chronological stream / Series ledger)
    chrono_cards = "".join(
        f'<div class="at-chrono-item" data-region="program" data-day-idx="{r["day_idx"]}" data-item-idx="{r["item_idx"]}">'
        f'<div class="at-chrono-when"><span class="at-chrono-date">{bi_span(r["day_label"], lang)}</span><strong class="at-chrono-time">{esc(r["time"])}</strong></div>'
        f'<div class="at-chrono-what"><div class="at-inline-badges">{r["kind_badge_html"]}{r["tent_html"]}<span class="at-room-inline">{bi_span(r["room_obj"], lang)}</span></div>'
        f'{r["title_html"]}{f"<div class=at-row-spk>{r[chr(115)+chr(112)+chr(107)+chr(95)+chr(104)+chr(116)+chr(109)+chr(108)]}</div>" if r["spk_html"] else ""}{r["note_html"]}{r["abs_html"]}</div></div>'
        for r in flat_items
    )
    view_chrono = f'<div class="at-prog-pane{" is-active" if default_view == "chronological" else ""}" data-prog-pane="chronological"><div class="at-chrono-list">{chrono_cards}</div></div>'

    # View 4: 장소별 일정 (Grouped by Room)
    room_blocks = []
    for rk in (rooms_seen or ["Main"]):
        r_items = [r for r in flat_items if r["room_key"] == rk]
        if not r_items:
            continue
        room_heading = bi_span(r_items[0]["room_obj"], lang, tag="h3", cls="at-room-group-title")
        lis = "".join(
            f'<div class="at-room-row" data-region="program" data-day-idx="{r["day_idx"]}" data-item-idx="{r["item_idx"]}">'
            f'<span class="at-room-time">{bi_span(r["day_label"], lang) if multi_day else ""} <b>{esc(r["time"])}</b></span>'
            f'<div class="at-room-content">{r["kind_badge_html"]} {r["title_html"]} {r["spk_html"]}</div></div>'
            for r in r_items
        )
        room_blocks.append(f'<div class="at-room-group">{room_heading}{lis}</div>')
    view_by_room = f'<div class="at-prog-pane{" is-active" if default_view == "by-room" else ""}" data-prog-pane="by-room"><div class="at-room-groups">{"".join(room_blocks)}</div></div>'

    # View 5: 동시 진행 세션 (Parallel matrix by time slot x room)
    slot_keys = []
    slot_map = {}
    for r in flat_items:
        sk = (r["date"], r["time"])
        if sk not in slot_map:
            slot_keys.append((r["date"], r["time"], r["day_label"]))
            slot_map[sk] = {}
        slot_map[sk].setdefault(r["room_key"], []).append(r)
    cols = rooms_seen if len(rooms_seen) >= 1 else ["Main"]
    par_head = "".join(f'<th>{esc(c)}</th>' for c in cols)
    par_trs = []
    for d_iso, tm, d_lbl in slot_keys:
        cells = []
        for c in cols:
            entries = slot_map[(d_iso, tm)].get(c, [])
            cell_inner = "".join(
                f'<div class="at-par-cell-item">{e["kind_badge_html"]}<div>{e["title_html"]}</div>{e["spk_html"]}</div>'
                for e in entries
            ) or '<span class="at-par-empty">—</span>'
            cells.append(f'<td>{cell_inner}</td>')
        par_trs.append(
            f'<tr><th scope="row" class="at-col-time">{f"<small>{bi_span(d_lbl, lang)}</small><br>" if multi_day else ""}{esc(tm)}</th>{"".join(cells)}</tr>'
        )
    par_note = "" if has_parallel else f'<p class="at-prog-hint">{bi_span({"ko": "동일 시간대에 복수 강의실(트랙) 세션을 입력하면 열별로 나란히 비교됩니다.", "en": "Sessions running concurrently across multiple rooms appear side-by-side here."}, lang)}</p>'
    view_parallel = (
        f'<div class="at-prog-pane{" is-active" if default_view == "parallel" else ""}" data-prog-pane="parallel">{par_note}'
        f'<div class="at-table-scroll"><table class="at-prog-table at-parallel-table"><thead><tr><th>{bi_span({"ko": "시간대", "en": "Time Slot"}, lang)}</th>{par_head}</tr></thead>'
        f'<tbody>{"".join(par_trs)}</tbody></table></div></div>'
    )

    # View 6: 모바일 일정표 (Thumb-friendly cards)
    mob_cards = "".join(
        f'<article class="at-mob-prog-card" data-region="program" data-day-idx="{r["day_idx"]}" data-item-idx="{r["item_idx"]}">'
        f'<div class="at-mob-prog-top"><span>{bi_span(r["day_label"], lang) if multi_day else ""} <b>{esc(r["time"])}</b></span>{r["kind_badge_html"]}</div>'
        f'<div class="at-mob-prog-title">{r["title_html"]} {r["tent_html"]}</div>'
        f'{f"<div class=at-mob-prog-spk>{r[chr(115)+chr(112)+chr(107)+chr(95)+chr(104)+chr(116)+chr(109)+chr(108)]}</div>" if r["spk_html"] else ""}'
        f'<div class="at-mob-prog-room">{bi_span(r["room_obj"], lang)}</div></article>'
        for r in flat_items
    )
    view_mobile = f'<div class="at-prog-pane{" is-active" if default_view == "mobile-cards" else ""}" data-prog-pane="mobile-cards"><div class="at-mob-prog-stack">{mob_cards}</div></div>'

    # View 7: 인쇄용 일정표 (Clean monochrome print sheet + Print button)
    pr_rows = "".join(
        f'<tr><td>{bi_span(r["day_label"], lang) if multi_day else esc(r["date"])}</td><td><b>{esc(r["time"])}</b></td>'
        f'<td>{bi_span({"ko": r["kind_meta"]["ko"], "en": r["kind_meta"]["en"]}, lang)}</td>'
        f'<td>{r["title_html"]}{f" — {r[chr(115)+chr(112)+chr(107)+chr(95)+chr(104)+chr(116)+chr(109)+chr(108)]}" if r["spk_html"] else ""}</td>'
        f'<td>{bi_span(r["room_obj"], lang)}</td></tr>'
        for r in flat_items
    )
    view_printable = (
        f'<div class="at-prog-pane{" is-active" if default_view == "printable" else ""}" data-prog-pane="printable">'
        f'<div class="at-print-toolbar"><p>{bi_span({"ko": "현장 배부 및 공문 첨부용 흑백 정돈 시간표입니다.", "en": "Clean monochrome schedule formatted for printing and handouts."}, lang)}</p>'
        f'<button type="button" class="at-btn-outline" onclick="window.print()">{bi_span({"ko": "인쇄 / PDF 저장", "en": "Print / Save PDF"}, lang)}</button></div>'
        f'<table class="at-print-sheet-table"><thead><tr><th>{bi_span({"ko": "일자", "en": "Date"}, lang)}</th><th>{bi_span({"ko": "시간", "en": "Time"}, lang)}</th><th>{bi_span({"ko": "구분", "en": "Category"}, lang)}</th><th>{bi_span({"ko": "내용 · 발표자", "en": "Session & Speaker"}, lang)}</th><th>{bi_span({"ko": "장소", "en": "Room"}, lang)}</th></tr></thead><tbody>{pr_rows}</tbody></table></div>'
    )

    tz_str = str((data.get("registration") or {}).get("timezone") or "Asia/Seoul")
    tz_badge = f'<span class="at-tz-note">{bi_span({"ko": f"기준 시간대: {tz_str}", "en": f"All times in {tz_str}"}, lang)}</span>'

    return (
        f'<section class="at-section at-sec-program" id="program" data-region="program">'
        f'<div class="at-wrap">'
        f'<div class="at-sec-head">{bi_span({"ko": "프로그램 및 세부 일정", "en": "Programme & Timetable"}, lang, tag="h2", cls="at-sec-title")}{tz_badge}</div>'
        f'<div class="at-view-switcher" role="tablist" aria-label="일정표 보기 방식 7종">{view_tabs_html}</div>'
        f'{view_overview}{view_by_day}{view_chrono}{view_by_room}{view_parallel}{view_mobile}{view_printable}'
        f'</div></section>'
    )


def _render_registration_section(data, spec, lang, lc_code):
    reg = data.get("registration") or {}
    status = str(reg.get("status") or "auto").strip()
    if status == "not_required" and spec["id"] != "tpl-08-registration-workshop":
        return (
            f'<section class="at-section at-sec-registration" id="registration" data-region="registration"><div class="at-wrap">'
            f'{bi_span({"ko": "참가 안내", "en": "Participation"}, lang, tag="h2", cls="at-sec-title")}'
            f'<div class="at-reg-box"><p>{bi_span({"ko": "별도의 사전 신청 없이 행사 당일 현장에서 자유롭게 참석하실 수 있습니다.", "en": "Open attendance on-site without prior registration."}, lang)}</p></div>'
            f'</div></section>'
        )
    fee_html = bi_span(reg.get("fee") or {"ko": "무료", "en": "Free"}, lang)
    dl_txt = bi_span(reg.get("deadline_display"), lang) or esc(str(reg.get("deadline") or ("추후 공지" if lang == "ko" else "TBA")))
    tz = esc(str(reg.get("timezone") or "Asia/Seoul"))
    note_html = bi_span(reg.get("note"), lang, tag="p", cls="at-reg-note") if reg.get("note") else ""
    form_url = str(reg.get("form_url") or "").strip()
    endpoint = str(reg.get("endpoint") or "").strip()
    today_iso = datetime.date.today().isoformat()
    dl_iso = str(reg.get("deadline") or "").strip()
    is_closed = status == "closed" or lc_code == "post_event" or (status == "auto" and dl_iso and today_iso > dl_iso)

    cta_html = ""
    if is_closed:
        cta_html = f'<span class="at-btn-disabled">{bi_span({"ko": "참가 신청이 마감되었습니다", "en": "Registration Closed"}, lang)}</span>'
    elif form_url:
        cta_html = f'<a class="at-btn-primary" href="{esc(form_url)}" target="_blank" rel="noopener">{bi_span({"ko": "참가 신청서 작성하기 (Google Forms) ↗", "en": "Complete Registration Form ↗"}, lang)}</a>'
    elif endpoint:
        cta_html = f'<a class="at-btn-primary" href="{esc(endpoint)}" target="_blank" rel="noopener">{bi_span({"ko": "온라인 참가 신청하기 ↗", "en": "Register Online ↗"}, lang)}</a>'
    else:
        cta_html = f'<span class="at-btn-disabled">{bi_span({"ko": "온라인 신청 링크 준비 중", "en": "Registration Link Preparing"}, lang)}</span>'

    # tpl-08 참가 신청 중심 워크숍형: 참가비 무료 vs 사전 등록 필수 구분 강조
    obligation_row = ""
    if spec["id"] == "tpl-08-registration-workshop":
        ob_txt = {"ko": "사전 신청 필수 (좌석 및 실습 자료 준비)", "en": "Pre-registration mandatory"} if status != "not_required" else {"ko": "현장 자율 참석", "en": "Walk-in allowed"}
        obligation_row = f'<div class="at-reg-kv"><span>{bi_span({"ko": "신청 의무", "en": "Requirement"}, lang)}</span><strong>{bi_span(ob_txt, lang)}</strong></div>'

    return (
        f'<section class="at-section at-sec-registration" id="registration" data-region="registration">'
        f'<div class="at-wrap">'
        f'{bi_span({"ko": "참가 신청 및 등록 안내", "en": "Registration"}, lang, tag="h2", cls="at-sec-title")}'
        f'<div class="at-reg-box">'
        f'<div class="at-reg-grid">'
        f'<div class="at-reg-kv"><span>{bi_span({"ko": "참가비", "en": "Registration Fee"}, lang)}</span><strong>{fee_html}</strong></div>'
        f'{obligation_row}'
        f'<div class="at-reg-kv"><span>{bi_span({"ko": "신청 마감", "en": "Deadline"}, lang)}</span><strong>{dl_txt} <small>({tz})</small></strong></div>'
        f'</div>'
        f'{note_html}'
        f'<div class="at-reg-actions">{cta_html}</div>'
        f'</div></div></section>'
    )


def _render_venue_section(data, spec, lang):
    v = data.get("venue") or {}
    if not (tx(v.get("name"), "ko") or tx(v.get("name"), "en")):
        return ""
    v_name = bi_span(v.get("name"), lang, tag="h3", cls="at-venue-name")
    v_room = bi_span(v.get("room"), lang, tag="p", cls="at-venue-room")
    v_addr = bi_span(v.get("address"), lang, tag="p", cls="at-venue-addr")
    v_dir = bi_span(v.get("directions"), lang, tag="p", cls="at-venue-dir")
    links = []
    if v.get("map_url"):
        links.append(f'<a class="at-btn-outline" href="{esc(v["map_url"])}" target="_blank" rel="noopener">{bi_span({"ko": "지도 앱에서 열기 ↗", "en": "Open Map ↗"}, lang)}</a>')
    elif v.get("map_query"):
        q_enc = html.escape(str(v["map_query"]).replace(" ", "+"), quote=True)
        links.append(f'<a class="at-btn-outline" href="https://www.google.com/maps/search/?api=1&query={q_enc}" target="_blank" rel="noopener">{bi_span({"ko": "구글 지도에서 위치 보기 ↗", "en": "View on Google Maps ↗"}, lang)}</a>')
    if v.get("campus_map_url"):
        links.append(f'<a class="at-btn-outline" href="{esc(v["campus_map_url"])}" target="_blank" rel="noopener">{bi_span({"ko": "캠퍼스 배치도 보기 ↗", "en": "Campus Map ↗"}, lang)}</a>')

    routes_html = ""
    routes = [r for r in (v.get("routes") or []) if isinstance(r, dict) and (tx(r.get("title"), "ko") or tx(r.get("title"), "en"))]
    if routes:
        rcards = []
        for r in routes:
            steps = "".join(f'<li>{bi_span(st, lang)}</li>' for st in (r.get("steps") or []) if tx(st, "ko") or tx(st, "en"))
            rcards.append(
                f'<div class="at-route-card"><strong>{bi_span(r.get("title"), lang)}</strong>'
                f'{bi_span(r.get("subtitle"), lang, tag="small", cls="at-route-sub")}'
                f'{f"<ol>{steps}</ol>" if steps else ""}</div>'
            )
        routes_html = f'<div class="at-routes-grid">{"".join(rcards)}</div>'

    accom = data.get("accommodation")
    accom_html = ""
    if tx(accom, "ko") or tx(accom, "en"):
        accom_html = f'<div class="at-accom-card"><h4>{bi_span({"ko": "숙박 안내", "en": "Accommodation"}, lang)}</h4>{bi_span(accom, lang, tag="p")}</div>'

    return (
        f'<section class="at-section at-sec-venue" id="venue" data-region="venue">'
        f'<div class="at-wrap">'
        f'{bi_span({"ko": "장소 및 오시는 길", "en": "Venue & Directions"}, lang, tag="h2", cls="at-sec-title")}'
        f'<div class="at-venue-card">{v_name}{v_room}{v_addr}{v_dir}'
        f'{f"<div class=at-venue-links>{chr(32).join(links)}</div>" if links else ""}'
        f'{routes_html}{accom_html}</div></div></section>'
    )


def _render_extra_section(sec_key, data, spec, lang, lc_code):
    if sec_key == "about":
        ab = data.get("about")
        notices = [n for n in (data.get("notices") or []) if isinstance(n, dict) and (tx(n.get("text"), "ko") or tx(n.get("text"), "en"))]
        if not (tx(ab, "ko") or tx(ab, "en") or notices):
            return ""
        paras = ""
        if tx(ab, "ko") or tx(ab, "en"):
            paras = f'<div class="at-prose">{bi_span(ab, lang, tag="p", show_untranslated=(spec["category"] == "international"))}</div>'
        not_html = ""
        if notices:
            nis = "".join(f'<li><span class="at-notice-date">{esc(n.get("date") or "")}</span> {bi_span(n.get("text"), lang)}</li>' for n in notices)
            not_html = f'<div class="at-notices-box"><h3>{bi_span({"ko": "공지사항", "en": "Announcements"}, lang)}</h3><ul>{nis}</ul></div>'
        return f'<section class="at-section at-sec-about" id="about" data-region="about"><div class="at-wrap">{bi_span({"ko": "행사 소개", "en": "Overview"}, lang, tag="h2", cls="at-sec-title")}{paras}{not_html}</div></section>'

    if sec_key == "speakers":
        return _render_speakers_section(data, spec, lang)
    if sec_key == "program":
        return _render_program_section(data, spec, lang)
    if sec_key == "registration":
        return _render_registration_section(data, spec, lang, lc_code)
    if sec_key == "venue":
        return _render_venue_section(data, spec, lang)
    if sec_key == "deadlines_board":
        return _render_deadlines_board(data, lang)

    if sec_key == "syllabus_prep":
        prep = data.get("workshop_prep") if isinstance(data.get("workshop_prep"), dict) else {}
        goal = prep.get("objective") or data.get("about")
        items = prep.get("bring_items")
        target_aud = prep.get("audience")
        if not (tx(goal, "ko") or tx(goal, "en") or tx(items, "ko") or tx(items, "en")):
            return ""
        cards = []
        if tx(goal, "ko") or tx(goal, "en"):
            cards.append(f'<div class="at-prep-card"><h3>{bi_span({"ko": "과정 목표 및 개요", "en": "Course Objective"}, lang)}</h3>{bi_span(goal, lang, tag="p")}</div>')
        if tx(target_aud, "ko") or tx(target_aud, "en"):
            cards.append(f'<div class="at-prep-card"><h3>{bi_span({"ko": "참여 대상", "en": "Target Audience"}, lang)}</h3>{bi_span(target_aud, lang, tag="p")}</div>')
        if tx(items, "ko") or tx(items, "en"):
            cards.append(f'<div class="at-prep-card"><h3>{bi_span({"ko": "사전 준비물", "en": "Prerequisites & Equipment"}, lang)}</h3>{bi_span(items, lang, tag="p")}</div>')
        return f'<section class="at-section at-sec-prep" id="prep" data-region="about"><div class="at-wrap"><div class="at-prep-grid">{"".join(cards)}</div></div></section>'

    if sec_key == "series_overview":
        program = data.get("program") or []
        if not program:
            return ""
        next_day = program[0]
        return (
            f'<section class="at-section at-sec-series-spot" id="series-next" data-region="program"><div class="at-wrap">'
            f'<div class="at-series-spotlight"><span>{bi_span({"ko": "연속 특강 안내", "en": "Lecture Series"}, lang)}</span>'
            f'<strong>{bi_span({"ko": f"총 {len(program)}회차 연속 강연", "en": f"{len(program)}-Session Series"}, lang)}</strong>'
            f'<p>{bi_span(next_day.get("label") or {"ko": next_day.get("date", ""), "en": next_day.get("date", "")}, lang)}</p></div></div></section>'
        )

    if sec_key == "assembly_notice":
        asm = data.get("general_assembly") if isinstance(data.get("general_assembly"), dict) else None
        # Also detect if any program item has kind == 'assembly'
        prog_asm = None
        for d in data.get("program") or []:
            for it in (d.get("items") or []):
                if isinstance(it, dict) and it.get("kind") == "assembly":
                    prog_asm = (d, it)
                    break
        if not asm and not prog_asm:
            return ""
        title_b = (asm and asm.get("title")) or (prog_asm and prog_asm[1].get("title")) or {"ko": "회원 정기총회 안내", "en": "General Assembly Notice"}
        when_txt = esc((asm and asm.get("time")) or (prog_asm and f'{prog_asm[0].get("date", "")} {prog_asm[1].get("time", "")}') or "")
        desc_b = (asm and asm.get("note")) or (prog_asm and prog_asm[1].get("note")) or {"ko": "학술발표 세션과 별도로 회원 정기총회가 진행됩니다.", "en": "The General Assembly for society members is held separately from academic sessions."}
        return (
            f'<section class="at-section at-sec-assembly" id="assembly" data-region="program"><div class="at-wrap">'
            f'<div class="at-assembly-box"><span class="at-status-pill is-extended">{bi_span({"ko": "학회 공식 일정", "en": "Society Assembly"}, lang)}</span>'
            f'<h2>{bi_span(title_b, lang)}</h2>'
            f'{f"<p class=at-asm-when><b>{when_txt}</b></p>" if when_txt else ""}'
            f'{bi_span(desc_b, lang, tag="p")}</div></div></section>'
        )

    if sec_key == "past_editions":
        pasts = [p for p in (data.get("past_events") or []) if isinstance(p, dict) and (tx(p.get("title"), "ko") or tx(p.get("title"), "en"))]
        if not pasts:
            return ""
        items_html = "".join(
            f'<li class="at-past-item"><strong>{esc(p.get("year") or "")}</strong> {bi_span(p.get("title"), lang)}'
            f'{f" <a href={esc(p[chr(117)+chr(114)+chr(108)])} target=_blank rel=noopener>↗</a>" if p.get("url") else ""}</li>'
            for p in pasts
        )
        return f'<section class="at-section at-sec-past" id="past-editions"><div class="at-wrap">{bi_span({"ko": "지난 회차 심포지엄 기록", "en": "Previous Editions"}, lang, tag="h2", cls="at-sec-title")}<ul class="at-past-list">{items_html}</ul></div></section>'

    if sec_key == "intl_guide":
        ig = data.get("international_guide") if isinstance(data.get("international_guide"), dict) else {}
        accom = data.get("accommodation")
        v_dir = (data.get("venue") or {}).get("directions")
        cards = []
        if tx(ig.get("airport_transfer"), "ko") or tx(ig.get("airport_transfer"), "en") or tx(v_dir, "en"):
            cards.append(f'<div class="at-intl-card"><h3>{bi_span({"ko": "공항에서 행사장 이동", "en": "Airport to Venue Transit"}, lang)}</h3>{bi_span(ig.get("airport_transfer") or v_dir, lang, tag="p")}</div>')
        if tx(ig.get("hotel_info"), "ko") or tx(ig.get("hotel_info"), "en") or tx(accom, "ko") or tx(accom, "en"):
            cards.append(f'<div class="at-intl-card"><h3>{bi_span({"ko": "숙박 및 체류 안내", "en": "Accommodation & Stay"}, lang)}</h3>{bi_span(ig.get("hotel_info") or accom, lang, tag="p")}</div>')
        if tx(ig.get("presentation_guide"), "ko") or tx(ig.get("presentation_guide"), "en"):
            cards.append(f'<div class="at-intl-card"><h3>{bi_span({"ko": "발표 및 포스터 규격 안내", "en": "Presentation Guidelines"}, lang)}</h3>{bi_span(ig.get("presentation_guide"), lang, tag="p")}</div>')
        if tx(ig.get("visa_entry"), "ko") or tx(ig.get("visa_entry"), "en"):
            cards.append(f'<div class="at-intl-card"><h3>{bi_span({"ko": "해외 참가자 입국·초청장 안내", "en": "Visa & Invitation Letter"}, lang)}</h3>{bi_span(ig.get("visa_entry"), lang, tag="p")}</div>')
        if not cards:
            return ""
        return (
            f'<section class="at-section at-sec-intl" id="travel-guide" data-region="venue"><div class="at-wrap">'
            f'{bi_span({"ko": "해외 참가자 방문 및 발표 안내", "en": "International Attendee & Travel Guide"}, lang, tag="h2", cls="at-sec-title")}'
            f'<div class="at-intl-grid">{"".join(cards)}</div></div></section>'
        )

    if sec_key == "committees":
        comms = [g for g in (data.get("committees") or []) if isinstance(g, dict) and (g.get("members") or [])]
        if not comms:
            return ""
        groups_html = []
        for g in comms:
            mems = []
            for m in (g.get("members") or []):
                if not isinstance(m, dict):
                    continue
                nm = bi_span(m.get("name"), lang, tag="strong")
                if m.get("url"):
                    nm = f'<a href="{esc(m["url"])}" target="_blank" rel="noopener">{nm} ↗</a>'
                aff = bi_span(m.get("affiliation"), lang, cls="at-mem-aff")
                role = bi_span(m.get("role"), lang, cls="at-mem-role")
                em = f' <button type="button" class="at-chip-link" data-email-enc="{esc(m["email_enc"])}">✉</button>' if m.get("email_enc") else ""
                mems.append(f'<li class="at-mem-item">{nm} {role} {aff}{em}</li>')
            groups_html.append(f'<div class="at-comm-group"><h3>{bi_span(g.get("name"), lang)}</h3><ul>{"".join(mems)}</ul></div>')
        return f'<section class="at-section at-sec-committees" id="committee" data-region="committees"><div class="at-wrap">{bi_span({"ko": "조직위원회 및 운영진", "en": "Committees"}, lang, tag="h2", cls="at-sec-title")}<div class="at-comm-grid">{"".join(groups_html)}</div></div></section>'

    if sec_key == "sponsors":
        spons = [s for s in (data.get("sponsors") or []) if isinstance(s, dict) and (tx(s.get("name"), "ko") or tx(s.get("name"), "en") or s.get("logo"))]
        s_note = data.get("sponsors_note")
        if not spons and not (tx(s_note, "ko") or tx(s_note, "en")):
            return ""
        items = []
        for s in spons:
            nm = bi_span(s.get("name"), lang, cls="at-spon-name")
            logo = f'<img src="{esc(s["logo"])}" alt="{esc(tx(s.get("name"), lang))}" class="at-spon-logo">' if s.get("logo") else ""
            inner = f'{logo}{nm}'
            if s.get("url"):
                inner = f'<a href="{esc(s["url"])}" target="_blank" rel="noopener">{inner}</a>'
            items.append(f'<div class="at-spon-card">{inner}</div>')
        note_p = bi_span(s_note, lang, tag="p", cls="at-spon-note") if s_note else ""
        return f'<section class="at-section at-sec-sponsors" id="sponsors" data-region="sponsors"><div class="at-wrap">{bi_span({"ko": "공동 주최 및 후원 기관", "en": "Co-Organizers & Sponsors"}, lang, tag="h2", cls="at-sec-title")}{note_p}<div class="at-spon-grid">{"".join(items)}</div></div></section>'

    if sec_key == "downloads":
        dls = [d for d in (data.get("downloads") or []) if isinstance(d, dict) and d.get("url")]
        if not dls:
            return ""
        btns = "".join(f'<a class="at-btn-outline" href="{esc(d["url"])}" target="_blank" rel="noopener">{bi_span(d.get("label") or {"ko": "자료 내려받기", "en": "Download"}, lang)} ⬇</a>' for d in dls)
        return f'<section class="at-section at-sec-downloads" id="downloads"><div class="at-wrap">{bi_span({"ko": "강의 및 행사 자료", "en": "Materials & Downloads"}, lang, tag="h2", cls="at-sec-title")}<div class="at-dl-btns">{btns}</div></div></section>'

    if sec_key == "contact":
        contacts = [c for c in (data.get("contact") or []) if isinstance(c, dict) and (tx(c.get("name"), "ko") or tx(c.get("name"), "en") or c.get("email_enc") or c.get("phone"))]
        if not contacts:
            return ""
        c_items = []
        for c in contacts:
            em_btn = f'<button type="button" class="at-chip-link" data-email-enc="{esc(c["email_enc"])}">{bi_span({"ko": "이메일 주소 확인", "en": "Reveal Email"}, lang)}</button>' if c.get("email_enc") else ""
            ph = f'<span class="at-contact-phone">{esc(c["phone"])}</span>' if c.get("phone") else ""
            c_items.append(f'<div class="at-contact-card"><strong>{bi_span(c.get("name"), lang)}</strong> {bi_span(c.get("role"), lang, cls="at-contact-role")} <div class="at-contact-actions">{em_btn} {ph}</div></div>')
        return f'<section class="at-section at-sec-contact" id="contact" data-region="contact"><div class="at-wrap">{bi_span({"ko": "문의처", "en": "Contact"}, lang, tag="h2", cls="at-sec-title")}<div class="at-contact-grid">{"".join(c_items)}</div></div></section>'

    return ""


def _render_hero_by_variant(data, spec, pal, lang, lc_code, lc_meta):
    variant = spec["hero_variant"]
    hero_media = _render_hero_media(data, spec)
    kicker = bi_span(data.get("kicker") or data.get("host"), lang, cls="at-kicker", tag="div")
    title_h1 = bi_span(data.get("title"), lang, cls="at-h1", tag="h1")
    subtitle = bi_span(data.get("subtitle"), lang, cls="at-subtitle", tag="p")
    dates = data.get("dates") or {}
    date_txt = bi_span(dates.get("display"), lang) or esc(" – ".join(x for x in [dates.get("start"), dates.get("end")] if x))
    venue = data.get("venue") or {}
    venue_txt = " · ".join(x for x in [bi_span(venue.get("name"), lang), bi_span(venue.get("room"), lang)] if x)
    tz = esc(str((data.get("registration") or {}).get("timezone") or "Asia/Seoul"))
    tz_pill = f'<span class="at-tz-chip">{tz}</span>' if spec["category"] == "international" else ""

    lc_pill = f'<span class="at-lifecycle-badge lc-{esc(lc_code)}">{bi_span({"ko": lc_meta["ko"], "en": lc_meta["en"]}, lang)}</span>'
    primary_cta = f'<a class="at-hero-cta" href="{esc(lc_meta["target"])}" data-region="registration">{bi_span({"ko": lc_meta["cta_ko"], "en": lc_meta["cta_en"]}, lang)}</a>'

    meta_bar = (
        f'<div class="at-hero-meta" data-region="when">'
        f'<div class="at-meta-item"><span>{bi_span({"ko": "일시", "en": "Date"}, lang)}</span><strong>{date_txt} {tz_pill}</strong></div>'
        f'<div class="at-meta-item" data-region="venue"><span>{bi_span({"ko": "장소", "en": "Venue"}, lang)}</span><strong>{venue_txt}</strong></div>'
        f'</div>'
    )

    if variant == "bilateral-masthead":
        co_hosts = data.get("co_hosts") if isinstance(data.get("co_hosts"), list) and len(data.get("co_hosts")) >= 2 else None
        host_raw = tx(data.get("host"), lang)
        if co_hosts:
            h_a = bi_span(co_hosts[0], lang, cls="at-cohost-name")
            h_b = bi_span(co_hosts[1], lang, cls="at-cohost-name")
        elif "·" in host_raw or "×" in host_raw or "/" in host_raw:
            parts = [p.strip() for p in re.split(r"[·×/]", host_raw) if p.strip()]
            h_a = f'<span class="at-cohost-name">{esc(parts[0])}</span>'
            h_b = f'<span class="at-cohost-name">{esc(parts[1] if len(parts) > 1 else parts[0])}</span>'
        else:
            h_a = bi_span(data.get("host") or {"ko": "공동 주최 기관 A", "en": "Partner Institution A"}, lang, cls="at-cohost-name")
            h_b = bi_span((data.get("venue") or {}).get("name") or {"ko": "공동 주최 기관 B", "en": "Partner Institution B"}, lang, cls="at-cohost-name")
        return (
            f'<section class="at-hero hero-bilateral" id="top">'
            f'<div class="at-wrap">'
            f'<div class="at-bilateral-bar">{h_a}<span class="at-bilateral-cross" aria-hidden="true">×</span>{h_b}</div>'
            f'<div class="at-hero-grid">{f"<div class=at-hero-copy data-region=title>{lc_pill}{title_h1}{subtitle}{meta_bar}<div class=at-hero-actions>{primary_cta}</div></div>"}{hero_media}</div>'
            f'</div></section>'
        )

    if variant == "action-split-card":
        reg = data.get("registration") or {}
        fee_b = bi_span(reg.get("fee") or {"ko": "무료", "en": "Free"}, lang)
        ob_b = bi_span({"ko": "사전 신청 필수", "en": "Pre-registration Mandatory"} if reg.get("status") != "not_required" else {"ko": "현장 참석 가능", "en": "Open Walk-in"}, lang)
        dl_b = bi_span(reg.get("deadline_display"), lang) or esc(str(reg.get("deadline") or ("추후 공지" if lang == "ko" else "TBA")))
        return (
            f'<section class="at-hero hero-action-split" id="top"><div class="at-wrap"><div class="at-action-split-grid">'
            f'<div class="at-hero-copy" data-region="title">{lc_pill}{kicker}{title_h1}{subtitle}{meta_bar}</div>'
            f'<aside class="at-hero-reg-card" data-region="registration">'
            f'<h3>{bi_span({"ko": "참가 신청 요약", "en": "Participation Summary"}, lang)}</h3>'
            f'<dl><dt>{bi_span({"ko": "참가 비용", "en": "Fee"}, lang)}</dt><dd>{fee_b}</dd>'
            f'<dt>{bi_span({"ko": "신청 조건", "en": "Requirement"}, lang)}</dt><dd>{ob_b}</dd>'
            f'<dt>{bi_span({"ko": "신청 기한", "en": "Deadline"}, lang)}</dt><dd>{dl_b}</dd></dl>'
            f'{primary_cta}</aside></div></div></section>'
        )

    if variant == "geometric-lattice":
        return (
            f'<section class="at-hero hero-geometric" id="top">{_geometric_lattice_svg()}'
            f'<div class="at-wrap"><div class="at-hero-copy" data-region="title">{lc_pill}{kicker}{title_h1}{subtitle}{meta_bar}'
            f'<div class="at-hero-actions">{primary_cta}<a class="at-hero-sec-cta" href="#speakers">{bi_span({"ko": "초청 연사 명단 ↓", "en": "Invited Speakers ↓"}, lang)}</a></div></div></div></section>'
        )

    if variant == "compact-timetable-strip":
        return (
            f'<section class="at-hero hero-compact-strip" id="top">'
            f'<div class="at-wrap"><div class="at-compact-strip-row">'
            f'<div data-region="title">{lc_pill}{kicker}{title_h1}{subtitle}</div>'
            f'<div class="at-compact-right">{meta_bar}<div class="at-hero-actions">{primary_cta}</div></div>'
            f'</div></div></section>'
        )

    if variant == "swiss-broadsheet":
        return (
            f'<section class="at-hero hero-swiss" id="top"><div class="at-wrap">'
            f'<div class="at-swiss-top-rule"><span>{kicker}</span>{lc_pill}</div>'
            f'<div data-region="title">{title_h1}{subtitle}</div>'
            f'{meta_bar}</div></section>'
        )

    # Default / asymmetric-monograph / syllabus-banner / series-ledger / society-deadlines-portal / bilingual-exchange / congress-portal / flagship-stage
    return (
        f'<section class="at-hero hero-{esc(variant)}{" has-hero-photo" if hero_media else ""}" id="top">'
        f'{hero_media if variant in ("flagship-stage", "congress-portal") else ""}'
        f'<div class="at-wrap"><div class="at-hero-grid">'
        f'<div class="at-hero-copy" data-region="title">{lc_pill}{kicker}{title_h1}{subtitle}{meta_bar}<div class="at-hero-actions">{primary_cta}</div></div>'
        f'{hero_media if variant not in ("flagship-stage", "congress-portal") else ""}'
        f'</div></div></section>'
    )


def build_academic_template_html(public_data, template_id, embedded_only=False, has_static_ics=False):
    spec = ACADEMIC_TEMPLATE_BY_ID.get(template_id, ACADEMIC_TEMPLATE_SPECS[0])
    d = public_data or {}
    lang = "en" if d.get("lang_default") == "en" else ("en" if (not d.get("lang_default") and spec["default_lang"] == "en") else "ko")
    pal = _resolve_custom_palette(spec, d)
    lc_code, lc_meta = _resolve_lifecycle_state(d)

    title_plain = tx(d.get("title"), lang) or spec["name_ko"]
    short_nav = bi_span(d.get("short_title") or d.get("title"), lang, cls="at-brand-title")
    logo = d.get("logo") if isinstance(d.get("logo"), dict) and d["logo"].get("src") else None
    logo_html = f'<img src="{esc(logo["src"])}" alt="{esc(tx(logo.get("alt"), lang))}" class="at-brand-logo">' if logo else ""

    # Build ordered sections according to template's unique information priority
    rendered_sections = []
    nav_links = []
    nav_labels = {
        "deadlines_board": ("#deadlines", {"ko": "주요 기한", "en": "Key Dates"}),
        "about": ("#about", {"ko": "소개", "en": "Overview"}),
        "syllabus_prep": ("#prep", {"ko": "준비 안내", "en": "Preparation"}),
        "speakers": ("#speakers", {"ko": "연사", "en": "Speakers"}),
        "program": ("#program", {"ko": "프로그램", "en": "Programme"}),
        "assembly_notice": ("#assembly", {"ko": "정기총회", "en": "Assembly"}),
        "intl_guide": ("#travel-guide", {"ko": "방문·체류", "en": "Travel & Stay"}),
        "registration": ("#registration", {"ko": "참가 신청", "en": "Registration"}),
        "venue": ("#venue", {"ko": "오시는 길", "en": "Venue"}),
        "committees": ("#committee", {"ko": "위원회", "en": "Committees"}),
        "sponsors": ("#sponsors", {"ko": "후원", "en": "Sponsors"}),
        "contact": ("#contact", {"ko": "문의", "en": "Contact"}),
    }
    for sk in spec["section_order"]:
        sec_html = _render_extra_section(sk, d, spec, lang, lc_code)
        if sec_html:
            rendered_sections.append(sec_html)
            if sk in nav_labels:
                href, lobj = nav_labels[sk]
                nav_links.append(f'<a href="{href}">{bi_span(lobj, lang)}</a>')

    hero_html = _render_hero_by_variant(d, spec, pal, lang, lc_code, lc_meta)
    footer_txt = bi_span(d.get("footer") or d.get("host") or d.get("title"), lang)
    ics_link = f' · <a href="assets/conference.ics" download>{bi_span({"ko": "캘린더 일정(.ics)", "en": "Add to Calendar (.ics)"}, lang)}</a>' if (has_static_ics and not embedded_only) else ""

    title_font = LOCAL_SERIF if spec["font_mode"] == "serif-title" else (LOCAL_DISPLAY_EN if spec["font_mode"] == "en-editorial" else LOCAL_SANS)
    data_json = json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    slug_safe = json.dumps(str(d.get("slug") or "site"))

    return f"""<!DOCTYPE html>
<html lang="{esc(lang)}" data-academic-template="{esc(spec['id'])}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title_plain)}</title>
<style>
  :root {{
    --at-bg: {pal['bg']};
    --at-surface: {pal['surface']};
    --at-surface-alt: {pal['surface_alt']};
    --at-hero-bg: {pal['hero_bg']};
    --at-hero-fg: {pal['hero_fg']};
    --at-hero-muted: {pal['hero_muted']};
    --at-ink: {pal['ink']};
    --at-muted: {pal['muted']};
    --at-line: {pal['line']};
    --at-accent: {pal['accent']};
    --at-accent-fg: {pal['accent_fg']};
    --at-accent-soft: {pal['accent_soft']};
    --at-font-sans: {LOCAL_SANS};
    --at-font-title: {title_font};
    --at-font-mono: {LOCAL_MONO};
  }}
  *, *::before, *::after {{ box-sizing: border-box; }}
  html {{ scroll-behavior: smooth; }}
  body {{
    margin: 0;
    background: var(--at-bg);
    color: var(--at-ink);
    font-family: var(--at-font-sans);
    font-size: 16px;
    line-height: 1.65;
    word-break: keep-all;
    overflow-wrap: break-word;
    -webkit-font-smoothing: antialiased;
  }}
  img {{ max-width: 100%; height: auto; }}
  a {{ color: var(--at-accent); text-decoration: none; }}
  a:hover {{ text-decoration: underline; }}
  :focus-visible {{ outline: 2px solid var(--at-accent); outline-offset: 2px; }}
  .at-wrap {{ width: min(1140px, 92%); margin: 0 auto; }}

  /* 상단 내비게이션 */
  .at-topbar {{
    position: sticky; top: 0; z-index: 40;
    background: rgba(255, 255, 255, 0.94);
    backdrop-filter: blur(8px);
    border-bottom: 1px solid var(--at-line);
  }}
  .at-topbar-inner {{
    display: flex; align-items: center; justify-content: space-between;
    gap: 16px; min-height: 60px; padding: 8px 0; flex-wrap: wrap;
  }}
  .at-brand {{
    display: inline-flex; align-items: center; gap: 10px;
    font-weight: 700; color: var(--at-ink); font-size: 15.5px; max-width: 340px;
  }}
  .at-brand-title {{ overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }}
  .at-brand-logo {{ height: 30px; width: auto; }}
  .at-nav {{ display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 14px; font-weight: 600; }}
  .at-nav a {{ color: var(--at-ink); padding: 4px 2px; }}
  .at-nav a:hover {{ color: var(--at-accent); text-decoration: none; }}
  .at-lang-switch {{
    display: inline-flex; border: 1px solid var(--at-line); border-radius: 999px;
    padding: 2px; background: var(--at-surface-alt);
  }}
  .at-lang-switch button {{
    border: 0; background: transparent; padding: 4px 10px; border-radius: 999px;
    font: 600 12.5px var(--at-font-sans); color: var(--at-muted); cursor: pointer; min-height: 28px;
  }}
  .at-lang-switch button.is-on {{ background: var(--at-ink); color: #ffffff; }}

  /* 히어로 공통 및 12종 변형 */
  .at-hero {{
    position: relative; overflow: hidden;
    background: var(--at-hero-bg); color: var(--at-hero-fg);
    padding: clamp(38px, 6vw, 76px) 0;
    border-bottom: 1px solid var(--at-line);
  }}
  .at-geo-svg {{ position: absolute; right: 0; top: 0; height: 100%; width: auto; pointer-events: none; }}
  .at-hero-grid {{
    display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.9fr);
    gap: clamp(24px, 4vw, 48px); align-items: center;
  }}
  .at-hero:not(.has-hero-photo) .at-hero-grid {{ grid-template-columns: minmax(0, 1fr); }}
  .at-kicker {{
    font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
    color: var(--at-hero-muted); margin-bottom: 10px;
  }}
  .at-h1 {{
    font-family: var(--at-font-title);
    font-size: clamp(28px, 4.3vw, 52px);
    line-height: 1.16; letter-spacing: -0.03em; margin: 10px 0 14px;
    overflow-wrap: anywhere;
  }}
  .at-subtitle {{ font-size: clamp(15.5px, 1.5vw, 19px); color: var(--at-hero-muted); margin: 0 0 22px; max-width: 68ch; }}
  .at-lifecycle-badge {{
    display: inline-flex; align-items: center; padding: 4px 11px; border-radius: 999px;
    font-size: 12px; font-weight: 700; background: rgba(255,255,255,0.16); color: var(--at-hero-fg);
    border: 1px solid rgba(255,255,255,0.28); margin-bottom: 10px;
  }}
  .hero-swiss .at-lifecycle-badge, .hero-asymmetric-monograph .at-lifecycle-badge {{
    background: var(--at-accent-soft); color: var(--at-accent); border-color: transparent;
  }}
  .at-hero-meta {{
    display: flex; flex-wrap: wrap; gap: 14px 28px; padding-top: 16px;
    border-top: 1px solid rgba(128,128,128,0.28); font-size: 14.5px;
    font-variant-numeric: tabular-nums;
  }}
  .at-meta-item {{ display: flex; flex-direction: column; gap: 2px; }}
  .at-meta-item span {{ font-size: 12px; color: var(--at-hero-muted); font-weight: 600; }}
  .at-tz-chip {{
    display: inline-block; padding: 1px 7px; border-radius: 6px; font-size: 11.5px;
    background: rgba(255,255,255,0.16); margin-left: 6px;
  }}
  .at-hero-actions {{ display: flex; gap: 10px; flex-wrap: wrap; margin-top: 22px; }}
  .at-hero-cta, .at-btn-primary {{
    display: inline-flex; align-items: center; justify-content: center;
    min-height: 44px; padding: 10px 22px; border-radius: 999px;
    background: var(--at-accent); color: var(--at-accent-fg);
    font-weight: 700; font-size: 14.5px; border: 0; cursor: pointer;
  }}
  .at-hero-sec-cta, .at-btn-outline {{
    display: inline-flex; align-items: center; justify-content: center;
    min-height: 44px; padding: 10px 18px; border-radius: 999px;
    border: 1px solid currentColor; color: inherit; background: transparent;
    font-weight: 600; font-size: 14px; cursor: pointer;
  }}
  .at-hero-figure {{
    position: relative; margin: 0; border-radius: 16px; overflow: hidden;
    box-shadow: 0 16px 40px rgba(0,0,0,0.18); background: rgba(0,0,0,0.12);
  }}
  .at-hero-figure img {{ width: 100%; height: clamp(220px, 32vw, 360px); display: block; }}
  .at-photo-credit {{ font-size: 11.5px; padding: 6px 12px; opacity: 0.78; }}

  /* 변형: 플래그십 & 컨벤션 풀블리드 배경 */
  .hero-flagship-stage.has-hero-photo, .hero-congress-portal.has-hero-photo {{ isolation: isolate; min-height: 420px; display: flex; flex-direction: column; justify-content: flex-end; }}
  .hero-flagship-stage > .at-wrap, .hero-congress-portal > .at-wrap {{ width: min(1140px, 92%); }}
  .hero-flagship-stage.has-hero-photo > .at-hero-figure, .hero-congress-portal.has-hero-photo > .at-hero-figure {{
    position: absolute; inset: 0; z-index: -1; border-radius: 0; box-shadow: none;
  }}
  .hero-flagship-stage.has-hero-photo > .at-hero-figure img, .hero-congress-portal.has-hero-photo > .at-hero-figure img {{
    height: 100%; opacity: 0.34;
  }}
  .hero-flagship-stage .at-hero-grid, .hero-congress-portal .at-hero-grid {{ grid-template-columns: minmax(0, 1fr); }}

  /* 변형: 공동 심포지엄 양교 동등 마스트헤드 */
  .at-bilateral-bar {{
    display: flex; align-items: center; justify-content: flex-start; gap: 14px; flex-wrap: wrap;
    padding-bottom: 16px; margin-bottom: 18px; border-bottom: 1px solid rgba(255,255,255,0.26);
  }}
  .at-cohost-name {{ font-size: clamp(16px, 1.8vw, 21px); font-weight: 750; letter-spacing: -0.01em; }}
  .at-bilateral-cross {{ opacity: 0.65; font-size: 18px; }}

  /* 변형: 참가 신청 워크숍 우측 요약 카드 */
  .at-action-split-grid {{ display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(270px, 0.75fr); gap: 28px; align-items: stretch; }}
  .at-hero-reg-card {{
    background: var(--at-surface); color: var(--at-ink); border-radius: 16px; padding: 22px;
    display: flex; flex-direction: column; justify-content: space-between; gap: 14px;
    box-shadow: 0 18px 42px rgba(0,0,0,0.2);
  }}
  .at-hero-reg-card h3 {{ margin: 0; font-size: 17px; }}
  .at-hero-reg-card dl {{ margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 8px 14px; font-size: 14px; }}
  .at-hero-reg-card dt {{ color: var(--at-muted); font-weight: 600; }}
  .at-hero-reg-card dd {{ margin: 0; font-weight: 700; }}

  /* 변형: 시간표 중심 컴팩트 헤더 & 스위스 브로드시트 */
  .hero-compact-strip {{ padding: 28px 0; }}
  .at-compact-strip-row {{ display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; flex-wrap: wrap; }}
  .hero-compact-strip .at-h1 {{ font-size: clamp(24px, 3vw, 36px); margin: 6px 0 8px; }}
  .hero-swiss {{ padding: 36px 0 28px; border-bottom: 2px solid var(--at-ink); }}
  .at-swiss-top-rule {{ display: flex; justify-content: space-between; align-items: center; gap: 12px; border-bottom: 1px solid var(--at-line); padding-bottom: 10px; margin-bottom: 14px; }}

  /* 본문 섹션 공통 */
  .at-section {{ padding: clamp(36px, 5vw, 64px) 0; border-bottom: 1px solid var(--at-line); }}
  .at-sec-head {{ display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }}
  .at-sec-title {{ font-family: var(--at-font-title); font-size: clamp(21px, 2.3vw, 28px); margin: 0 0 18px; letter-spacing: -0.02em; }}
  .at-sec-head .at-sec-title {{ margin-bottom: 0; }}
  .at-sec-count, .at-tz-note {{ font-size: 13.5px; color: var(--at-muted); font-weight: 600; }}
  .at-prose p {{ margin: 0 0 14px; max-width: 74ch; white-space: pre-line; }}

  /* 주요 기한 보드 */
  .at-dl-grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 14px; }}
  .at-dl-card {{ background: var(--at-surface); border: 1px solid var(--at-line); border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 8px; }}
  .at-dl-top {{ display: flex; justify-content: space-between; align-items: center; gap: 8px; }}
  .at-status-pill {{ font-size: 11.5px; font-weight: 700; padding: 3px 9px; border-radius: 999px; }}
  .at-status-pill.is-open {{ background: #E6F6EC; color: #096B36; }}
  .at-status-pill.is-extended {{ background: #FEF3C7; color: #92400E; }}
  .at-status-pill.is-closed {{ background: #F3F4F6; color: #4B5563; }}
  .at-status-pill.is-soon {{ background: var(--at-accent-soft); color: var(--at-accent); }}
  .at-dl-date {{ font-variant-numeric: tabular-nums; font-size: 14.5px; }}

  /* 연사 그리드 (1명 ~ 30명+ 대응) */
  .at-spk-grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 16px; }}
  .at-spk-grid.is-solo-grid {{ grid-template-columns: minmax(0, 1fr); }}
  .at-spk-grid.is-dense-grid {{ grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }}
  .at-spk-card {{
    background: var(--at-surface); border: 1px solid var(--at-line); border-radius: 14px;
    padding: 18px; display: flex; gap: 14px; align-items: flex-start;
  }}
  .at-spk-card.no-photo-card {{ border-left: 3.5px solid var(--at-accent); }}
  .at-spk-photo, .at-spk-monogram {{
    width: 56px; height: 56px; border-radius: 50%; object-fit: cover; flex-shrink: 0;
  }}
  .at-spk-monogram {{
    display: inline-flex; align-items: center; justify-content: center;
    background: var(--at-accent-soft); color: var(--at-accent); font-weight: 700; font-size: 20px;
  }}
  .at-spk-body {{ min-width: 0; flex: 1; }}
  .at-spk-group {{ font-size: 12px; font-weight: 700; color: var(--at-accent); display: block; }}
  .at-spk-name {{ margin: 2px 0 3px; font-size: 17px; }}
  .at-spk-aff {{ font-size: 13.5px; color: var(--at-muted); display: block; }}
  .at-spk-talk {{ margin: 8px 0 0; font-size: 14.2px; font-weight: 600; }}
  .at-spk-details {{ margin-top: 8px; font-size: 13.5px; }}
  .at-spk-details summary {{ cursor: pointer; color: var(--at-accent); font-weight: 600; }}
  .at-spk-links {{ display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }}
  .at-chip-link {{
    border: 1px solid var(--at-line); background: var(--at-surface-alt); color: var(--at-ink);
    padding: 4px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 600; cursor: pointer;
  }}

  /* 프로그램 7종 뷰 */
  .at-view-switcher {{
    display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 16px;
    padding: 5px; background: var(--at-surface-alt); border-radius: 12px;
  }}
  .at-view-tab, .at-day-tab {{
    border: 1px solid transparent; background: transparent; color: var(--at-muted);
    padding: 7px 12px; border-radius: 8px; font: 600 13.2px var(--at-font-sans); cursor: pointer; min-height: 36px;
  }}
  .at-view-tab.is-active, .at-day-tab.is-active {{
    background: var(--at-surface); color: var(--at-ink); border-color: var(--at-line);
    box-shadow: 0 1px 3px rgba(0,0,0,0.06);
  }}
  .at-prog-pane {{ display: none; }}
  .at-prog-pane.is-active {{ display: block; }}
  .at-day-tabs {{ display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; }}
  .at-day-panel {{ display: none; }}
  .at-day-panel.is-active {{ display: block; }}
  .at-table-scroll {{ width: 100%; overflow-x: auto; }}
  .at-prog-table {{ width: 100%; border-collapse: collapse; background: var(--at-surface); border-radius: 12px; overflow: hidden; font-size: 14.5px; }}
  .at-prog-table th, .at-prog-table td {{ padding: 13px 14px; text-align: left; border-bottom: 1px solid var(--at-line); vertical-align: top; }}
  .at-prog-table thead th {{ background: var(--at-surface-alt); font-size: 13px; color: var(--at-muted); font-weight: 700; }}
  .at-col-time {{ white-space: nowrap; font-variant-numeric: tabular-nums; width: 130px; font-weight: 700; }}
  .at-col-day {{ white-space: nowrap; width: 140px; font-weight: 600; color: var(--at-muted); }}
  .at-col-kind {{ width: 118px; }}
  .at-col-room {{ width: 150px; color: var(--at-muted); font-size: 13.5px; }}
  .at-tr-general {{ background: var(--at-surface-alt); }}
  .at-kind-pill {{
    display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11.8px; font-weight: 700; white-space: nowrap;
    background: var(--at-surface-alt); color: var(--at-ink);
  }}
  .at-kind-pill.tone-accent {{ background: var(--at-accent-soft); color: var(--at-accent); }}
  .at-kind-pill.tone-assembly, .at-kind-pill.tone-ceremony {{ background: #FEF3C7; color: #92400E; }}
  .at-kind-pill.tone-poster {{ background: #E0F2FE; color: #075985; }}
  .at-inline-badges {{ display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 4px; }}
  .at-room-inline {{ font-size: 12.5px; color: var(--at-muted); }}
  .at-tentative-badge {{ font-size: 11.5px; padding: 1px 6px; border-radius: 4px; background: #FEF3C7; color: #92400E; font-weight: 700; }}
  .at-row-spk {{ margin-top: 4px; font-size: 13.8px; }}
  .at-prog-note {{ margin-top: 4px; font-size: 13px; color: var(--at-muted); }}
  .at-prog-abs {{ margin-top: 6px; font-size: 13.2px; }}
  .at-prog-abs summary {{ cursor: pointer; color: var(--at-accent); font-weight: 600; }}

  .at-chrono-list, .at-mob-prog-stack {{ display: flex; flex-direction: column; gap: 10px; }}
  .at-chrono-item, .at-mob-prog-card {{
    background: var(--at-surface); border: 1px solid var(--at-line); border-radius: 12px; padding: 14px 16px;
  }}
  .at-chrono-item {{ display: grid; grid-template-columns: 170px minmax(0, 1fr); gap: 16px; }}
  .at-chrono-when {{ display: flex; flex-direction: column; font-variant-numeric: tabular-nums; }}
  .at-room-groups {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 16px; }}
  .at-room-group {{ background: var(--at-surface); border: 1px solid var(--at-line); border-radius: 14px; padding: 16px; }}
  .at-room-row {{ padding: 10px 0; border-top: 1px solid var(--at-line); display: flex; flex-direction: column; gap: 4px; }}
  .at-mob-prog-top {{ display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 13px; margin-bottom: 6px; }}
  .at-mob-prog-room {{ margin-top: 6px; font-size: 12.5px; color: var(--at-muted); }}
  .at-print-toolbar {{ display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }}
  .at-print-sheet-table {{ width: 100%; border-collapse: collapse; background: #ffffff; color: #000000; font-size: 13.5px; }}
  .at-print-sheet-table th, .at-print-sheet-table td {{ border: 1px solid #333333; padding: 8px 10px; text-align: left; }}

  /* 등록 · 준비물 · 총회 · 국제안내 · 장소 · 위원회 · 후원 · 문의 */
  .at-reg-box, .at-venue-card, .at-assembly-box {{
    background: var(--at-surface); border: 1px solid var(--at-line); border-radius: 16px; padding: 22px 24px;
  }}
  .at-assembly-box {{ border-left: 5px solid var(--at-accent); }}
  .at-reg-grid, .at-prep-grid, .at-intl-grid, .at-comm-grid, .at-contact-grid, .at-routes-grid {{
    display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px;
  }}
  .at-reg-kv {{ display: flex; flex-direction: column; gap: 4px; }}
  .at-reg-kv span {{ font-size: 13px; color: var(--at-muted); font-weight: 600; }}
  .at-reg-actions, .at-venue-links, .at-dl-btns {{ margin-top: 18px; display: flex; gap: 10px; flex-wrap: wrap; }}
  .at-btn-disabled {{
    display: inline-flex; align-items: center; min-height: 44px; padding: 10px 20px;
    border-radius: 999px; background: var(--at-surface-alt); color: var(--at-muted); font-weight: 600;
  }}
  .at-prep-card, .at-intl-card, .at-comm-group, .at-contact-card, .at-route-card {{
    background: var(--at-surface); border: 1px solid var(--at-line); border-radius: 14px; padding: 16px 18px;
  }}
  .at-prep-card h3, .at-intl-card h3, .at-comm-group h3 {{ margin: 0 0 8px; font-size: 16px; }}
  .at-spon-grid {{ display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }}
  .at-spon-card {{
    background: var(--at-surface); border: 1px solid var(--at-line); border-radius: 12px;
    padding: 12px 18px; display: inline-flex; align-items: center; gap: 10px; font-weight: 600;
  }}
  .at-spon-logo {{ max-height: 36px; width: auto; }}
  .at-footer {{ padding: 32px 0 40px; font-size: 13.5px; color: var(--at-muted); text-align: center; }}

  /* 이메일 캡차 모달 */
  .at-email-dialog {{ border: 1px solid var(--at-line); border-radius: 16px; padding: 22px; width: min(380px, 92vw); }}
  .at-email-dialog::backdrop {{ background: rgba(0,0,0,0.45); }}

  /* 모바일 전용 최적화 (360px ~ 768px 가로 넘침 0px) */
  @media (max-width: 768px) {{
    .at-hero-grid, .at-action-split-grid, .at-chrono-item {{ grid-template-columns: minmax(0, 1fr); }}
    .at-nav {{ gap: 10px; font-size: 13px; }}
    .at-brand {{ max-width: 210px; }}
    .at-prog-table thead {{ display: none; }}
    .at-prog-table, .at-prog-table tbody, .at-prog-table tr, .at-prog-table th, .at-prog-table td {{
      display: block; width: 100%;
    }}
    .at-prog-table tr {{ padding: 10px 12px; border-bottom: 1px solid var(--at-line); }}
    .at-prog-table th, .at-prog-table td {{ padding: 3px 0; border: 0; width: auto; white-space: normal; }}
    .at-parallel-table thead {{ display: table-header-group; }}
    .at-parallel-table {{ display: table; }}
    .at-parallel-table tbody {{ display: table-row-group; }}
    .at-parallel-table tr {{ display: table-row; }}
    .at-parallel-table th, .at-parallel-table td {{ display: table-cell; padding: 8px; border-bottom: 1px solid var(--at-line); }}
  }}

  @media print {{
    .at-topbar, .at-view-switcher, .at-hero-actions, .at-print-toolbar button {{ display: none !important; }}
    .at-hero {{ background: #ffffff !important; color: #000000 !important; padding: 18px 0 !important; }}
    .at-section {{ padding: 16px 0 !important; break-inside: avoid; }}
    .at-prog-pane {{ display: none !important; }}
    .at-prog-pane[data-prog-pane="printable"] {{ display: block !important; }}
  }}
</style>
</head>
<body>
<header class="at-topbar">
  <div class="at-wrap at-topbar-inner">
    <a class="at-brand" href="#top">{logo_html}{short_nav}</a>
    <nav class="at-nav" aria-label="섹션 탐색">{"".join(nav_links)}</nav>
    <div class="at-lang-switch" role="group" aria-label="언어 전환">
      <button type="button" data-set-lang="ko" class="{"is-on" if lang == "ko" else ""}">한국어</button>
      <button type="button" data-set-lang="en" class="{"is-on" if lang == "en" else ""}">EN</button>
    </div>
  </div>
</header>

<main>
{hero_html}
{"".join(rendered_sections)}
</main>

<footer class="at-footer">
  <div class="at-wrap">{footer_txt}{ics_link}</div>
</footer>

<dialog class="at-email-dialog" id="at-email-dialog">
  <form method="dialog" id="at-email-form">
    <h3 style="margin:0 0 8px;font-size:16px">자동 수집 방지 확인</h3>
    <p style="margin:0 0 10px;font-size:13.5px;color:var(--at-muted)">아래 5자리 확인 코드를 입력하면 이메일 주소가 표시됩니다.</p>
    <canvas id="at-captcha-canvas" width="160" height="44" style="border:1px solid #ddd;border-radius:8px;display:block;margin-bottom:10px"></canvas>
    <input id="at-captcha-input" type="text" maxlength="5" autocomplete="off" placeholder="5자리 코드 입력" style="width:100%;padding:9px 11px;border:1px solid #ccc;border-radius:8px;font-size:15px;margin-bottom:10px">
    <div id="at-email-revealed" style="margin-bottom:10px;font-weight:700;word-break:break-all"></div>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button type="button" id="at-captcha-close" class="at-chip-link">닫기</button>
      <button type="submit" class="at-chip-link" style="background:var(--at-accent);color:#fff;border:0">확인</button>
    </div>
  </form>
</dialog>

<script id="site-data" type="application/json">{data_json}</script>
<script>
(function(){{
  var SLUG = {slug_safe};
  function setLang(lg){{
    if(lg!=='ko'&&lg!=='en')return;
    document.documentElement.lang = lg;
    document.querySelectorAll('[data-set-lang]').forEach(function(b){{
      b.classList.toggle('is-on', b.getAttribute('data-set-lang')===lg);
    }});
    document.querySelectorAll('[data-bi-ko],[data-bi-en]').forEach(function(el){{
      var ko = el.getAttribute('data-bi-ko') || '';
      var en = el.getAttribute('data-bi-en') || '';
      var val = lg==='ko' ? (ko || en) : (en || ko);
      if(val) el.textContent = val;
    }});
  }}
  document.querySelectorAll('[data-set-lang]').forEach(function(b){{
    b.addEventListener('click', function(){{ setLang(b.getAttribute('data-set-lang')); }});
  }});

  document.querySelectorAll('[data-prog-view-btn]').forEach(function(btn){{
    btn.addEventListener('click', function(){{
      var tgt = btn.getAttribute('data-prog-view-btn');
      document.querySelectorAll('[data-prog-view-btn]').forEach(function(x){{
        var on = x.getAttribute('data-prog-view-btn')===tgt;
        x.classList.toggle('is-active', on);
        x.setAttribute('aria-pressed', on?'true':'false');
      }});
      document.querySelectorAll('[data-prog-pane]').forEach(function(p){{
        p.classList.toggle('is-active', p.getAttribute('data-prog-pane')===tgt);
      }});
    }});
  }});

  document.querySelectorAll('[data-day-target]').forEach(function(btn){{
    btn.addEventListener('click', function(){{
      var dt = btn.getAttribute('data-day-target');
      document.querySelectorAll('[data-day-target]').forEach(function(x){{
        x.classList.toggle('is-active', x.getAttribute('data-day-target')===dt);
      }});
      document.querySelectorAll('[data-day-panel]').forEach(function(p){{
        p.classList.toggle('is-active', p.getAttribute('data-day-panel')===dt);
      }});
    }});
  }});

  function decodeEmailV1(enc, slug){{
    if(!enc || enc.indexOf('v1:')!==0) return '';
    try {{
      var b64 = enc.slice(3).replace(/-/g,'+').replace(/_/g,'/');
      while(b64.length % 4) b64 += '=';
      var raw = atob(b64);
      var key = String(slug || 'site');
      var out = [];
      for(var i=0;i<raw.length;i++){{
        out.push(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
      }}
      return new TextDecoder().decode(new Uint8Array(out));
    }} catch(e){{ return ''; }}
  }}

  var dlg = document.getElementById('at-email-dialog');
  var curEnc = '', curCode = '';
  function drawCode(){{
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    curCode = '';
    for(var i=0;i<5;i++) curCode += chars.charAt(Math.floor(Math.random()*chars.length));
    var cv = document.getElementById('at-captcha-canvas');
    if(!cv || !cv.getContext) return;
    var g = cv.getContext('2d');
    g.fillStyle = '#f5f5f2'; g.fillRect(0,0,160,44);
    g.font = 'bold 22px monospace'; g.fillStyle = '#182422';
    g.fillText(curCode.split('').join(' '), 18, 30);
  }}
  document.querySelectorAll('[data-email-enc]').forEach(function(b){{
    b.addEventListener('click', function(){{
      curEnc = b.getAttribute('data-email-enc') || '';
      document.getElementById('at-email-revealed').textContent = '';
      document.getElementById('at-captcha-input').value = '';
      drawCode();
      if(dlg && dlg.showModal) dlg.showModal();
    }});
  }});
  var closeBtn = document.getElementById('at-captcha-close');
  if(closeBtn) closeBtn.addEventListener('click', function(){{ if(dlg && dlg.close) dlg.close(); }});
  var form = document.getElementById('at-email-form');
  if(form) form.addEventListener('submit', function(ev){{
    ev.preventDefault();
    var v = (document.getElementById('at-captcha-input').value || '').trim().toUpperCase();
    if(v === curCode){{
      var addr = decodeEmailV1(curEnc, SLUG);
      document.getElementById('at-email-revealed').innerHTML = addr ? ('<a href="mailto:'+addr+'">'+addr+'</a>') : '확인 실패';
    }} else {{
      drawCode();
      document.getElementById('at-captcha-input').value = '';
    }}
  }});
}})();
</script>
</body>
</html>"""
