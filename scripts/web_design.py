#!/usr/bin/env python3
"""새 학회 홈페이지 3종 구성(A·B·C) 빌더, 추천기, 로컬 작도 SVG 및 web_design 검증 모듈.

구성 ID (`web_style` 단일 기준):
  - form-study      : A. 연구의 형태 (잉크색 히어로 + 규칙 곡선 작도 + 좌측 날짜 여백 시간축)
  - editorial-index : B. 학술지 표지 (종이색 지면 + 상단 주최·날짜 선 + 명조 표지/확대 윤곽 + 목차형 일정)
  - field-forum     : C. 현장 중심 (크림 지면 + 대형 날짜·비대칭 대표 사진/색인판 + 상단 날짜별 탐색)

표준 라이브러리만 사용하며 외부 유료 생성 API나 폰트 CDN 없이 로컬에서 완결된다.
"""
import html
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB_TEMPLATE_DIR = ROOT / "template" / "web"

NEW_WEB_STYLE_LIST = [
    ("form-study", "추천 A · 연구의 형태 (시간축 · 규칙 선 작도)"),
    ("editorial-index", "추천 B · 학술지 표지 (목차형 · 명조 표지)"),
    ("field-forum", "추천 C · 현장 중심 (날짜 탐색 · 대표 사진)"),
]
NEW_WEB_STYLE_IDS = [k for k, _ in NEW_WEB_STYLE_LIST]
WEB_DESIGN_MOTIFS = ("flow", "link", "layer")
MOTIF_LABELS = {
    "flow": "흐름 (곡률 다발)",
    "link": "연결 (교차 포락선)",
    "layer": "겹 (등고 단층)",
}

HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
TZ_NAME_RE = re.compile(r"^[A-Za-z0-9_+\-]+(?:/[A-Za-z0-9_+\-]+){0,2}$")

STYLE_DEFAULTS = {
    "form-study": {
        "bg": "#faf9f4",
        "surface": "#ffffff",
        "hero_bg": "#081c29",
        "accent": "#70e7c8",
        "body_accent": "#0b5d56",
    },
    "editorial-index": {
        "bg": "#f6f2e9",
        "surface": "#fbf9f3",
        "hero_bg": "#f6f2e9",
        "accent": "#a43224",
        "body_accent": "#a43224",
    },
    "field-forum": {
        "bg": "#f4f1ea",
        "surface": "#ffffff",
        "hero_bg": "#f4f1ea",
        "accent": "#1747c1",
        "body_accent": "#1747c1",
    },
}

HUMANITIES_KEYWORDS = (
    "심포지엄", "인문", "사회", "도시", "기억", "역사", "문학", "철학",
    "예술", "문화", "언어", "공동", "학술지", "비평", "고전", "아카이브",
    "법학", "교육", "심리", "종교", "인류", "미학",
    "symposium", "humanities", "history", "literature", "philosophy",
    "culture", "urban", "memory", "archive", "joint", "monograph", "society",
)


def _tx(obj, lang="ko"):
    if obj is None:
        return ""
    if isinstance(obj, str):
        return obj
    return obj.get(lang) or obj.get("ko") or obj.get("en") or ""


def expand_hex(color_str):
    s = str(color_str or "").strip()
    if not HEX_COLOR_RE.match(s):
        return None
    if len(s) == 4:
        return ("#" + s[1] * 2 + s[2] * 2 + s[3] * 2).lower()
    return s.lower()


def hex_to_rgb(hex_str):
    h = expand_hex(hex_str)
    if not h:
        return (11, 92, 171)
    return (int(h[1:3], 16), int(h[3:5], 16), int(h[5:7], 16))


def rgb_to_hex(rgb):
    r, g, b = [max(0, min(255, int(round(c)))) for c in rgb]
    return f"#{r:02x}{g:02x}{b:02x}"


def blend_rgb(c1, c2, ratio):
    t = max(0.0, min(1.0, float(ratio)))
    return (
        c1[0] * (1.0 - t) + c2[0] * t,
        c1[1] * (1.0 - t) + c2[1] * t,
        c1[2] * (1.0 - t) + c2[2] * t,
    )


def relative_luminance(rgb):
    vals = []
    for ch in rgb:
        s = ch / 255.0
        vals.append(s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4)
    return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2]


def contrast_ratio(hex_a, hex_b):
    la = relative_luminance(hex_to_rgb(hex_a))
    lb = relative_luminance(hex_to_rgb(hex_b))
    hi, lo = (la, lb) if la >= lb else (lb, la)
    return (hi + 0.05) / (lo + 0.05)


def _adjust_for_contrast(fg_hex, bg_hex_list, target=4.6, toward_dark=True):
    """fg_hex 가 모든 bg_hex_list 에 대해 target 이상의 명도 대비를 갖도록 밝기를 점진 보정한다."""
    if all(contrast_ratio(fg_hex, bg) >= target for bg in bg_hex_list):
        return expand_hex(fg_hex), False
    src = hex_to_rgb(fg_hex)
    pole = (10, 18, 26) if toward_dark else (246, 250, 248)
    best = expand_hex(fg_hex)
    for step in range(1, 41):
        cand = rgb_to_hex(blend_rgb(src, pole, step / 40.0))
        best = cand
        if all(contrast_ratio(cand, bg) >= target for bg in bg_hex_list):
            return cand, True
    return best, True


def compute_accent_vars(style_id, raw_accent=None):
    """공식 지정색이나 사용자 강조색을 받아 가독성(본문 대비 >= 4.5:1)을 보장하는 CSS 변수를 산출한다.

    가독성이 낮은 밝은 색·연한 색을 지정받으면 강조 면(--accent-surface, --hero-line)에는 원래 색감을 살리고
    본문 링크·시간 글자(--accent-text)와 버튼 글자(--accent-ink)는 읽히도록 자동 보정한다.
    """
    spec = STYLE_DEFAULTS.get(style_id, STYLE_DEFAULTS["form-study"])
    user_hex = expand_hex(raw_accent) if raw_accent else None
    base_accent = user_hex or spec["accent"]
    bg_list = [spec["bg"], spec["surface"]]
    adjusted = False

    # 1) 밝은 본문 위 강조 텍스트(--accent-text): >= 4.6:1 보장
    text_seed = user_hex or spec["body_accent"]
    accent_text, adj_text = _adjust_for_contrast(text_seed, bg_list, target=4.6, toward_dark=True)
    adjusted = adjusted or (bool(user_hex) and adj_text)

    # 2) 강조 면(--accent-surface): 사용자 지정색을 면 배경 틴트로 보존
    surface_rgb = blend_rgb(hex_to_rgb("#ffffff"), hex_to_rgb(base_accent), 0.14)
    accent_surface = rgb_to_hex(surface_rgb)
    # 강조 면 위에서도 --accent-text 가 4.5:1 이상인지 재확인
    accent_text, adj_surf = _adjust_for_contrast(accent_text, bg_list + [accent_surface], target=4.6, toward_dark=True)
    adjusted = adjusted or (bool(user_hex) and adj_surf)

    # 3) 기본 버튼(--accent / --accent-ink)
    if style_id == "form-study" and not user_hex:
        btn_bg = spec["body_accent"]
    else:
        btn_bg = base_accent
    c_white = contrast_ratio(btn_bg, "#ffffff")
    c_dark = contrast_ratio(btn_bg, "#081c29")
    if c_white >= 4.5:
        btn_ink = "#ffffff"
    elif c_dark >= 4.5:
        btn_ink = "#081c29"
    else:
        # 중간 명도(예: 주황·청록 중간톤)면 버튼 바탕을 살짝 깊게 해 흰 글자 4.6:1 확보
        btn_bg, _ = _adjust_for_contrast(btn_bg, ["#ffffff"], target=4.6, toward_dark=True)
        btn_ink = "#ffffff"
        if user_hex:
            adjusted = True

    # 4) form-study 다크 히어로(#081C29) 위 곡선·버튼 색(--hero-line)
    hero_line = base_accent
    if style_id == "form-study":
        if contrast_ratio(hero_line, spec["hero_bg"]) < 4.5:
            hero_line, adj_hero = _adjust_for_contrast(hero_line, [spec["hero_bg"]], target=4.6, toward_dark=False)
            adjusted = adjusted or (bool(user_hex) and adj_hero)

    vars_map = {
        "--accent": btn_bg,
        "--accent-ink": btn_ink,
        "--accent-surface": accent_surface,
        "--accent-text": accent_text,
        "--focus": accent_text,
    }
    if style_id == "form-study":
        vars_map["--hero-line"] = hero_line

    ratios = {
        "accent_text_on_bg": round(contrast_ratio(accent_text, spec["bg"]), 2),
        "accent_text_on_surface": round(contrast_ratio(accent_text, accent_surface), 2),
        "button_ink_on_accent": round(contrast_ratio(btn_ink, btn_bg), 2),
    }
    return vars_map, adjusted, ratios


def normalize_web_design(raw_wd):
    """검증된 기본값이 채워진 web_design 사전을 돌려준다 (원본 변경 없음)."""
    wd = raw_wd if isinstance(raw_wd, dict) else {}
    motif = str(wd.get("motif") or "flow").strip()
    if motif not in WEB_DESIGN_MOTIFS:
        motif = "flow"
    seed_raw = wd.get("seed", 27)
    if isinstance(seed_raw, int) and not isinstance(seed_raw, bool) and 0 <= seed_raw <= 999999:
        seed = seed_raw
    else:
        seed = 27
    accent = expand_hex(wd.get("accent")) if wd.get("accent") else ""
    fp = wd.get("focal_point")
    if (
        isinstance(fp, (list, tuple))
        and len(fp) == 2
        and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in fp)
    ):
        fx = round(max(0.0, min(1.0, float(fp[0]))), 3)
        fy = round(max(0.0, min(1.0, float(fp[1]))), 3)
    else:
        fx, fy = 0.5, 0.42
    return {
        "version": 1,
        "motif": motif,
        "seed": seed,
        "accent": accent,
        "focal_point": [fx, fy],
    }


def validate_web_design(wd, errors, warnings):
    """conference.json 의 선택적 web_design 객체를 검증한다 (임의 HTML·CSS·JS 삽입 차단)."""
    if wd in (None, {}):
        return
    if not isinstance(wd, dict):
        errors.append("web_design 은 객체({...})여야 합니다")
        return

    allowed_keys = {"version", "motif", "seed", "accent", "focal_point"}
    unknown = sorted(set(wd.keys()) - allowed_keys)
    if unknown:
        errors.append("web_design 에 허용되지 않은 항목이 있습니다: " + ", ".join(unknown))

    if "version" in wd and wd["version"] is not None:
        ver = wd["version"]
        if isinstance(ver, bool) or not isinstance(ver, int) or ver != 1:
            errors.append(f"web_design.version 은 정수 1 이어야 합니다 → {ver!r}")

    if "motif" in wd and wd["motif"] not in (None, ""):
        m = wd["motif"]
        if not isinstance(m, str) or m not in WEB_DESIGN_MOTIFS:
            errors.append(f"web_design.motif 는 {', '.join(WEB_DESIGN_MOTIFS)} 중 하나여야 합니다 → {m!r}")

    if "seed" in wd and wd["seed"] is not None:
        sd = wd["seed"]
        if isinstance(sd, bool) or not isinstance(sd, int) or not (0 <= sd <= 999999):
            errors.append(f"web_design.seed 는 0~999999 사이의 정수여야 합니다 → {sd!r}")

    if "accent" in wd and wd["accent"] not in (None, ""):
        acc = wd["accent"]
        if not isinstance(acc, str) or not HEX_COLOR_RE.match(acc.strip()):
            errors.append(f"web_design.accent 는 #RRGGBB 또는 #RGB 색상 코드여야 합니다 → {acc!r}")

    if "focal_point" in wd and wd["focal_point"] is not None:
        fp = wd["focal_point"]
        if (
            not isinstance(fp, (list, tuple))
            or len(fp) != 2
            or any(isinstance(x, bool) or not isinstance(x, (int, float)) for x in fp)
        ):
            errors.append("web_design.focal_point 는 [가로, 세로] 숫자 2개 목록이어야 합니다 (예: [0.5, 0.42])")
        elif any(not (0.0 <= float(x) <= 1.0) for x in fp):
            errors.append(f"web_design.focal_point 값은 0 이상 1 이하여야 합니다 → {fp!r}")


def validate_registration_timezone(reg, errors):
    if not isinstance(reg, dict):
        return
    tz = reg.get("timezone")
    if tz in (None, ""):
        return
    if not isinstance(tz, str) or not TZ_NAME_RE.match(tz.strip()):
        errors.append(f"registration.timezone 형식이 올바르지 않습니다 (예: Asia/Seoul) → {tz!r}")


# ---------------------------------------------------------------------------
# Deterministic Parametric Local SVG Artwork (Section 4.A)
# ---------------------------------------------------------------------------
def _seed_params(seed):
    """정수 seed 로부터 결정론적 조형 매개변수(회전각·중심 이동·곡률 비틀림)를 산출한다."""
    s = int(seed) % 100000
    a = ((s * 1103515245 + 12345) & 0x7FFFFFFF) / 2147483647.0
    b = (((s + 37) * 134775813 + 1) & 0x7FFFFFFF) / 2147483647.0
    c = (((s + 91) * 1664525 + 1013904223) & 0x7FFFFFFF) / 2147483647.0
    return a, b, c


def _rot(x, y, cx, cy, deg):
    rad = math.radians(deg)
    ca, sa = math.cos(rad), math.sin(rad)
    dx, dy = x - cx, y - cy
    return (cx + dx * ca - dy * sa, cy + dx * sa + dy * ca)


def _fmt_pt(pt):
    return f"{pt[0]:.1f},{pt[1]:.1f}"


def generate_parametric_svgs(motif="flow", seed=27):
    """주제별 작도 방식(flow·link·layer)과 seed 에 따라 규칙적인 선 다발 SVG 3종(데스크톱·모바일·날짜 구분선)을 만든다.

    임의 입자나 무작위 파형을 흩뿌리지 않고, 등간격 곡선의 제어점과 회전각을 조금씩 이동해
    겹침의 밀도 차이로 하나의 도형 윤곽이 드러나게 한다.
    """
    a, b, c = _seed_params(seed)
    n_lines = 22
    paths_desktop = []
    paths_mobile = []
    paths_divider = []

    if motif == "link":
        # 연결(link): 회전하는 두 호 위의 등간격 대응점을 잇는 사영 포락선 다발
        cx, cy = 355.0 + (a - 0.5) * 34.0, 260.0 + (b - 0.5) * 28.0
        rx, ry = 250.0, 224.0
        phase = 0.85 + c * 0.45
        rot_base = (a - 0.5) * 22.0
        for i in range(n_lines):
            t = i / float(n_lines - 1)
            th1 = -1.18 + t * 2.18
            th2 = th1 + phase + 0.34 * math.sin(t * math.pi)
            p0 = _rot(cx + rx * math.cos(th1) + 78.0, cy + ry * math.sin(th1), cx, cy, rot_base)
            p3 = _rot(cx + rx * math.cos(th2) + 88.0, cy + ry * math.sin(th2), cx, cy, rot_base + t * 9.0)
            c1 = _rot(112.0 + t * 76.0, 118.0 + t * 185.0, cx, cy, rot_base * 0.5)
            c2 = _rot(150.0 + (1.0 - t) * 92.0, 382.0 - t * 150.0, cx, cy, -rot_base * 0.5)
            op = 0.24 + 0.64 * math.sin(t * math.pi) ** 0.85
            sw = 1.05 + 0.55 * math.sin(t * math.pi)
            paths_desktop.append(
                f'<path d="M{_fmt_pt(p0)} C{_fmt_pt(c1)} {_fmt_pt(c2)} {_fmt_pt(p3)}" '
                f'stroke-opacity="{op:.2f}" stroke-width="{sw:.2f}"/>'
            )
            if i % 2 == 0:
                mt = i / float(n_lines - 1)
                mx0, my0 = -16.0 + mt * 120.0, 128.0
                mx3, my3 = 260.0 + mt * 180.0, 12.0 + mt * 78.0
                mc1 = (110.0 + mt * 85.0, 18.0 + (1.0 - mt) * 32.0)
                mc2 = (225.0 - mt * 55.0, 96.0 - mt * 34.0)
                paths_mobile.append(
                    f'<path d="M{_fmt_pt((mx0, my0))} C{_fmt_pt(mc1)} {_fmt_pt(mc2)} {_fmt_pt((mx3, my3))}" '
                    f'stroke-opacity="{0.28 + 0.55 * math.sin(mt * math.pi):.2f}" stroke-width="1.2"/>'
                )
        for k in range(3):
            dy = k * 4.2
            paths_divider.append(
                f'<path d="M2,{18.0 - dy:.1f} C26,{3.0 + dy:.1f} 56,{19.0 - dy:.1f} 82,{5.0 + dy:.1f}" '
                f'stroke-opacity="{0.45 + k * 0.22:.2f}" stroke-width="1.25"/>'
            )

    elif motif == "layer":
        # 겹(layer): 오른쪽 경계 밖에서 겹겹이 접히며 회전하는 등고선 리본 단층
        cx, cy = 430.0 + (a - 0.5) * 26.0, 262.0 + (b - 0.5) * 24.0
        base_rot = -12.0 + c * 24.0
        for i in range(n_lines):
            t = i / float(n_lines - 1)
            rx = 128.0 + i * 13.5
            ry = 86.0 + i * 9.8
            ang = base_rot + i * 1.65
            left_p = _rot(cx - rx, cy + (t - 0.5) * 34.0, cx, cy, ang)
            top_p = _rot(cx + rx * 0.52, cy - ry, cx, cy, ang)
            bot_p = _rot(cx + rx * 0.58, cy + ry, cx, cy, ang)
            c_up1 = _rot(cx - rx * 0.98, cy - ry * 0.76, cx, cy, ang)
            c_up2 = _rot(cx - rx * 0.14, cy - ry * 1.04, cx, cy, ang)
            c_dn1 = _rot(cx - rx * 0.96, cy + ry * 0.78, cx, cy, ang)
            c_dn2 = _rot(cx - rx * 0.10, cy + ry * 1.04, cx, cy, ang)
            op = 0.20 + 0.68 * ((1.0 - abs(t - 0.45) * 1.35) if abs(t - 0.45) < 0.7 else 0.12)
            sw = 1.0 + (0.6 if i % 5 == 0 else 0.15)
            paths_desktop.append(
                f'<path d="M{_fmt_pt(top_p)} C{_fmt_pt(c_up2)} {_fmt_pt(c_up1)} {_fmt_pt(left_p)} '
                f'C{_fmt_pt(c_dn1)} {_fmt_pt(c_dn2)} {_fmt_pt(bot_p)}" '
                f'stroke-opacity="{max(0.18, min(0.9, op)):.2f}" stroke-width="{sw:.2f}"/>'
            )
            if i < 12:
                ry_m = 34.0 + i * 8.2
                rx_m = 160.0 + i * 16.0
                paths_mobile.append(
                    f'<path d="M{235.0 - rx_m:.1f},128 C{235.0 - rx_m * 0.55:.1f},{118.0 - ry_m:.1f} '
                    f'{255.0 + rx_m * 0.45:.1f},{114.0 - ry_m:.1f} {260.0 + rx_m:.1f},128" '
                    f'stroke-opacity="{0.24 + i * 0.05:.2f}" stroke-width="1.2"/>'
                )
        for k in range(3):
            off = k * 4.5
            paths_divider.append(
                f'<path d="M2,{19.0 - off * 0.5:.1f} Q42,{2.0 + off:.1f} 82,{17.0 - off * 0.4:.1f}" '
                f'stroke-opacity="{0.42 + k * 0.24:.2f}" stroke-width="1.25"/>'
            )

    else:
        # 흐름(flow, 기본값): 오른쪽 경계 밖에서 들어와 왼쪽 여백 쪽으로 휘어지는 등간격 곡률 선 다발
        cx, cy = 320.0, 260.0
        tilt = -9.0 + a * 18.0
        bend_shift = (b - 0.5) * 54.0
        waist_x = 84.0 + c * 38.0
        for i in range(n_lines):
            t = i / float(n_lines - 1)
            p0 = _rot(604.0, -24.0 + i * 15.5, cx, cy, tilt + i * 0.55)
            p3 = _rot(612.0, 248.0 + i * 15.0, cx, cy, tilt - i * 0.45)
            ctrl1 = _rot(waist_x + i * 7.2, 108.0 + i * 11.4 + bend_shift, cx, cy, tilt * 0.6 + i * 0.7)
            ctrl2 = _rot(waist_x + 28.0 + (n_lines - i) * 6.4, 386.0 - i * 8.6 + bend_shift * 0.5, cx, cy, -tilt * 0.4 + i * 0.5)
            op = 0.22 + 0.68 * math.sin(t * math.pi) ** 0.8
            sw = 1.05 + 0.55 * math.sin(t * math.pi)
            paths_desktop.append(
                f'<path d="M{_fmt_pt(p0)} C{_fmt_pt(ctrl1)} {_fmt_pt(ctrl2)} {_fmt_pt(p3)}" '
                f'stroke-opacity="{op:.2f}" stroke-width="{sw:.2f}"/>'
            )
            if i % 2 == 0:
                k = i // 2
                y_start = 128.0 - k * 3.0
                c1_y = 20.0 + k * 5.2
                c2_y = 14.0 + (11 - k) * 4.6
                paths_mobile.append(
                    f'<path d="M{-14 + k * 14},{y_start:.1f} C{118 + k * 11},{c1_y:.1f} '
                    f'{274 - k * 7},{c2_y:.1f} {436},{66.0 + k * 5.2:.1f}" '
                    f'stroke-opacity="{0.26 + 0.56 * math.sin((k / 10.0) * math.pi):.2f}" stroke-width="1.25"/>'
                )
        for k in range(3):
            s_off = k * 3.8
            paths_divider.append(
                f'<path d="M2,{17.0 - s_off:.1f} C28,{2.0 + s_off:.1f} 54,{4.0 + s_off:.1f} 82,{16.0 - s_off * 0.6:.1f}" '
                f'stroke-opacity="{0.44 + k * 0.24:.2f}" stroke-width="1.25"/>'
            )

    desktop_svg = (
        '<svg viewBox="0 0 560 520" fill="none" xmlns="http://www.w3.org/2000/svg" '
        'preserveAspectRatio="xMidYMid slice" aria-hidden="true">'
        '<g stroke="var(--hero-line)" stroke-linecap="round">'
        + "".join(paths_desktop)
        + "</g></svg>"
    )
    mobile_svg = (
        '<svg viewBox="0 0 420 120" fill="none" xmlns="http://www.w3.org/2000/svg" '
        'preserveAspectRatio="none" aria-hidden="true">'
        '<g stroke="var(--hero-line)" stroke-linecap="round">'
        + "".join(paths_mobile)
        + "</g></svg>"
    )
    divider_svg = (
        '<svg viewBox="0 0 84 22" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'
        '<g stroke="currentColor" stroke-linecap="round">'
        + "".join(paths_divider)
        + "</g></svg>"
    )
    return {
        "desktop_svg": desktop_svg,
        "mobile_svg": mobile_svg,
        "divider_svg": divider_svg,
    }


def extract_outline_glyph(data, lang="ko"):
    """학술지 표지(B) 우측 도판에 자를 행사명 대표 한 글자를 추출한다 (임의 문구 생성 금지)."""
    raw = _tx((data or {}).get("title"), lang)
    cleaned = re.sub(r"[\s\d\-–—·:;,.!?()\[\]{}'\"“”‘’/\\|<>+#*_~`]+", "", raw)
    if cleaned:
        return cleaned[0]
    slug = str((data or {}).get("slug") or "A").strip()
    return slug[0].upper() if slug else "A"


# ---------------------------------------------------------------------------
# Automatic Style Recommender for Newly Created Events (Section 5.5)
# ---------------------------------------------------------------------------
def estimate_title_lines(title_text):
    """줄바꿈과 한글·한자·영문 글자 폭을 바탕으로 첫 화면 대제목의 예상 줄 수를 계산한다."""
    text = str(title_text or "").strip()
    if not text:
        return 1
    total_lines = 0
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        units = 0.0
        for ch in line:
            cp = ord(ch)
            if (
                0xAC00 <= cp <= 0xD7A3  # Hangul
                or 0x3130 <= cp <= 0x318F
                or 0x4E00 <= cp <= 0x9FFF  # CJK Unified Ideographs
                or 0x3400 <= cp <= 0x4DBF
                or 0xF900 <= cp <= 0xFAFF
            ):
                units += 1.0
            elif ch.isspace():
                units += 0.35
            else:
                units += 0.56
        # 첫 화면 대제목 한 줄당 평균 약 11.5 전각 글자 폭 기준
        total_lines += max(1, int(math.ceil(units / 11.5)))
    return max(1, total_lines)


def _is_multiday(data):
    prog = [p for p in ((data or {}).get("program") or []) if isinstance(p, dict) and p.get("date")]
    distinct_prog_dates = {p.get("date") for p in prog}
    if len(distinct_prog_dates) >= 2 or len((data or {}).get("program") or []) >= 2:
        return True
    dates = (data or {}).get("dates") or {}
    s, e = str(dates.get("start") or "").strip(), str(dates.get("end") or "").strip()
    return bool(s and e and e > s)


def _has_humanities_cue(data):
    blob = " ".join([
        _tx((data or {}).get("title"), "ko"),
        _tx((data or {}).get("title"), "en"),
        _tx((data or {}).get("subtitle"), "ko"),
        _tx((data or {}).get("subtitle"), "en"),
        _tx((data or {}).get("kicker"), "ko"),
        _tx((data or {}).get("host"), "ko"),
        _tx((data or {}).get("about"), "ko"),
    ]).lower()
    return any(kw in blob for kw in HUMANITIES_KEYWORDS)


def recommend_web_style(data):
    """우선순위: 대표 사진 + 다일 행사면 C → 긴 제목(실제 줄 수 보정)·인문/심포지엄 주제면 B → 나머지는 A.

    이유를 디자인 전문 용어 없이 한 문장으로 돌려준다.
    """
    d = data or {}
    lang = d.get("lang_default") if d.get("lang_default") in ("ko", "en") else "ko"
    hero_img = str(((d.get("hero") or {}).get("image")) or "").strip()
    multiday = _is_multiday(d)
    title_txt = _tx(d.get("title"), lang) or _tx(d.get("title"), "ko") or _tx(d.get("title"), "en")
    est_lines = estimate_title_lines(title_txt)
    humanities = _has_humanities_cue(d)

    if hero_img and multiday:
        return {
            "style": "field-forum",
            "estimated_lines": est_lines,
            "reason": "대표 사진과 여러 날 일정을 함께 보여 주고 날짜별로 바로 찾아볼 수 있어 이 안을 추천합니다.",
        }
    if est_lines >= 3 or (est_lines >= 2 and len(title_txt.replace("\n", "").strip()) >= 16) or humanities:
        return {
            "style": "editorial-index",
            "estimated_lines": est_lines,
            "reason": "긴 제목의 줄바꿈과 발표 순서를 학술지 표지와 목차처럼 또렷하게 읽을 수 있어 이 안을 추천합니다.",
        }
    if hero_img:
        return {
            "style": "form-study",
            "estimated_lines": est_lines,
            "reason": "대표 사진과 시간 흐름에 따른 강연 일정을 한눈에 정돈해 보여 줄 수 있어 이 안을 추천합니다.",
        }
    return {
        "style": "form-study",
        "estimated_lines": est_lines,
        "reason": "사진이 없어도 연구 주제를 선으로 표현하고 시간 순서대로 일정을 읽을 수 있어 이 안을 추천합니다.",
    }


# ---------------------------------------------------------------------------
# Single-File HTML Composition Builder (Section 5.3)
# ---------------------------------------------------------------------------
def _date_range_text(data, lang):
    d = (data or {}).get("dates") or {}
    disp = _tx(d.get("display"), lang)
    if disp:
        return disp
    s, e = d.get("start") or "", d.get("end") or ""
    if s and e and s != e:
        return f"{s} – {e}"
    return s


def build_web_composition(public_data, style_id, embedded_only=False, compare_preview=False, has_static_ics=False):
    """template/web/ 공유 코어와 구도별 스타일을 결합해 단일 index.html 문자열을 생성한다."""
    if style_id not in NEW_WEB_STYLE_IDS:
        style_id = "form-study"

    lang = public_data.get("lang_default") if public_data.get("lang_default") in ("ko", "en") else "ko"
    wd = normalize_web_design(public_data.get("web_design"))
    vars_map, contrast_adjusted, contrast_ratios = compute_accent_vars(style_id, wd.get("accent") or None)

    tpl = (WEB_TEMPLATE_DIR / "index.template.html").read_text(encoding="utf-8")
    base_css = (WEB_TEMPLATE_DIR / "base.css").read_text(encoding="utf-8")
    comp_css = (WEB_TEMPLATE_DIR / "compositions.css").read_text(encoding="utf-8")
    core_js = (WEB_TEMPLATE_DIR / "core.js").read_text(encoding="utf-8")

    css_lines = [f"body.comp-{style_id} {{"]
    for k, v in vars_map.items():
        css_lines.append(f"  {k}: {v};")
    css_lines.append("}")
    vars_css = "\n".join(css_lines)

    svgs = generate_parametric_svgs(motif=wd["motif"], seed=wd["seed"])
    art_payload = {
        "style": style_id,
        "motif": wd["motif"],
        "seed": wd["seed"],
        "focal_point": wd["focal_point"],
        "glyph": extract_outline_glyph(public_data, lang=lang),
        "has_static_ics": bool(has_static_ics),
        "contrast_adjusted": contrast_adjusted,
        "contrast_ratios": contrast_ratios,
        "desktop_svg": svgs["desktop_svg"] if style_id == "form-study" else "",
        "mobile_svg": svgs["mobile_svg"] if style_id == "form-study" else "",
        "divider_svg": svgs["divider_svg"] if style_id == "form-study" else "",
    }

    title = _tx(public_data.get("title"), lang).replace("\n", " ").strip() or public_data.get("slug") or "학술행사"
    venue = public_data.get("venue") or {}
    venue_txt = " · ".join(x for x in [_tx(venue.get("name"), lang), _tx(venue.get("room"), lang)] if x)
    date_txt = _date_range_text(public_data, lang)
    desc = " | ".join(x for x in [title, date_txt, venue_txt] if x)
    noscript_info = " · ".join(x for x in [date_txt, venue_txt] if x)

    attrs = []
    if embedded_only:
        attrs.append("data-embedded-only")
    if compare_preview:
        attrs.append("data-compare-preview")
    data_attrs = (" " + " ".join(attrs)) if attrs else ""

    art_json = json.dumps(art_payload, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    data_json = json.dumps(public_data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")

    return (
        tpl.replace("{{LANG}}", html.escape(lang))
        .replace("{{STYLE_ID}}", html.escape(style_id))
        .replace("{{MOTIF}}", html.escape(wd["motif"]))
        .replace("{{TITLE}}", html.escape(title))
        .replace("{{DESCRIPTION}}", html.escape(desc))
        .replace("{{NOSCRIPT_INFO}}", html.escape(noscript_info))
        .replace("{{BASE_CSS}}", base_css)
        .replace("{{COMP_CSS}}", comp_css)
        .replace("{{VARS_CSS}}", vars_css)
        .replace("{{ART_JSON}}", art_json)
        .replace("{{DATA_ATTRS}}", data_attrs)
        .replace("{{DATA_JSON}}", data_json)
        .replace("{{CORE_JS}}", core_js)
    )
