#!/usr/bin/env python3
"""conference-site 4.1 홍보용 6초 모션 포스터 생성기 (scripts/make_motion_poster.py).

0.6절 제작 규격:
  - 웹·인쇄·현수막과 동일한 공통 조판 원본(resolve_shared_identity)을 사용한다.
  - 애니메이션 프레임마다 글자를 이미지 모델에 다시 그리게 하지 않는다(고정 정수 좌표 레이어 합성).
  - 4:5 세로 마스터 1080×1350 무음 MP4 (24fps, 6.0초 = 144프레임)
  - 이메일용 600×750 GIF (초당 10프레임 활동 구간 + 정지 구간 프레임 지연, 1회 재생 후 마지막 프레임 정지, 목표 3MB 이내)
  - 첫 프레임(0초)만 표시되는 이메일 환경에서도 완성 표지(행사명·기간·개최지)로 읽힌다.
  - 실사진을 쓸 수 없는 공개 배포 경로에서는 독립적인 활자와 대표 벡터 모티프만으로 동일 연출을 생성한다.
  - 로컬 인코더(ffmpeg/Pillow)가 없는 환경(브라우저 Pyodide 등)에서는 키프레임 SVG·재생 시간 명세·정지 포스터·실행 안내를 남기고 GIF/MP4 미완료 상태를 정직하게 기록한다.
"""
import argparse
import json
import math
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import editorial_engine as EE  # noqa: E402
import photo_pipeline as PP  # noqa: E402
import preflight as PF  # noqa: E402

MASTER_W, MASTER_H = 1080, 1350
EMAIL_W, EMAIL_H = 600, 750
FPS_MP4 = 24
DURATION_SEC = 6.0
TOTAL_FRAMES_MP4 = int(FPS_MP4 * DURATION_SEC)  # 144 frames
EMAIL_GIF_MAX_BYTES = 3 * 1024 * 1024  # 3 MiB

KR_SERIF_BOLD_CANDIDATES = (
    ("/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc", 1),
    ("/System/Library/Fonts/Supplemental/AppleMyungjo.ttf", 0),
)
KR_SANS_BOLD_CANDIDATES = (
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", 1),
    ("/System/Library/Fonts/AppleSDGothicNeo.ttc", 6),
)
KR_SANS_REG_CANDIDATES = (
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", 1),
    ("/System/Library/Fonts/AppleSDGothicNeo.ttc", 0),
)


def _ease_out_cubic(x):
    x = max(0.0, min(1.0, float(x)))
    return 1.0 - pow(1.0 - x, 3)


def compute_beat_state(t_sec):
    """0.6절 6초 타임라인 상태값 계산:
      0.0s       : 이메일 첫 프레임용 완성 표지 (행사명·기간·개최지 100% 가독)
      0.0~1.2s   : 공통 기준선 하나가 창의 간격 또는 교문의 사선에 맞춰 펼쳐짐
      1.2~2.4s   : 보조 강조색이 기준선을 한 번 스치고 장면 한 면이 선명해짐 (한글 자소·받침·로고 고정)
      2.4~3.5s   : 확정된 세부 장소·사전행사·등록 안내 묶음이 고정 좌표에 추가됨
      3.5~6.0s   : 완성 포스터를 2.5초 동안 정지해 읽을 시간 확보
    """
    t = max(0.0, min(DURATION_SEC, float(t_sec)))
    rule_p = _ease_out_cubic(t / 1.2) if t < 1.2 else 1.0
    if t < 1.2:
        accent_p = 0.0
        clarity_p = 0.0
    elif t < 2.4:
        raw = (t - 1.2) / 1.2
        accent_p = _ease_out_cubic(raw)
        clarity_p = _ease_out_cubic(raw)
    else:
        accent_p = 1.0
        clarity_p = 1.0

    if t < 2.4:
        detail_p = 0.0
    elif t < 3.5:
        detail_p = _ease_out_cubic((t - 2.4) / 1.1)
    else:
        detail_p = 1.0

    return {
        "t_sec": round(t, 3),
        "rule_progress": round(rule_p, 4),
        "accent_progress": round(accent_p, 4),
        "scene_clarity": round(clarity_p, 4),
        "detail_opacity": round(detail_p, 4),
        "is_static_hold": (t >= 3.5),
    }


def build_motion_poster_timeline(data, lang="ko", photo_mode="auto"):
    """Pyodide·CLI 공용: 6초 모션 포스터 타임라인 명세와 문구 구성을 반환한다."""
    d = data or {}
    ident = EE.resolve_shared_identity(d)
    plan = EE.resolve_editorial_plan(d)
    reg_state = EE._detect_registration_state(d)

    use_photo = False
    hero_rel = str((d.get("hero") or {}).get("image") or "").strip()
    if photo_mode == "real" and hero_rel:
        use_photo = True
    elif photo_mode == "auto" and hero_rel and ident["photo_scope"]["public_web_allowed"]:
        use_photo = True

    t_main = ident["title"]["main_ko"] if lang == "ko" else (ident["title"]["main_en"] or ident["title"]["main_ko"])
    t_year = ident["title"]["year"]
    t_sub = ident["title"]["en"] if (lang == "ko" and ident["title"]["has_confirmed_en"]) else (ident["title"]["ko"] if lang == "en" else "")
    short_dates = EE._short_date_code(d) or EE.tx(EE._date_summary_obj(d), lang)
    venue_name = EE.tx(((d.get("venue") or {}).get("name")), lang)
    venue_room = EE.tx(((d.get("venue") or {}).get("room")), lang)
    date_detail = EE.tx(EE._date_summary_obj(d), lang)
    host_txt = EE.tx(d.get("host"), lang) or EE.tx(d.get("organizer"), lang)

    reg_map_ko = {
        "open": "사전등록 진행 중",
        "soon": "사전등록 예정",
        "closed": "사전등록 마감",
        "tba": "등록 일정 추후 공지",
        "not_required": "별도 등록 없이 참석 가능",
        "ended": "행사 종료",
    }
    reg_map_en = {
        "open": "Pre-registration Open",
        "soon": "Registration Opens Soon",
        "closed": "Registration Closed",
        "tba": "Registration TBA",
        "not_required": "Open Attendance",
        "ended": "Conference Ended",
    }
    reg_badge = (reg_map_en if lang == "en" else reg_map_ko).get(reg_state["code"], "")
    site_url = str(d.get("site_url") or "").strip()

    return {
        "version": "4.1",
        "lang": lang,
        "master_size": [MASTER_W, MASTER_H],
        "email_gif_size": [EMAIL_W, EMAIL_H],
        "duration_sec": DURATION_SEC,
        "fps_mp4": FPS_MP4,
        "total_frames_mp4": TOTAL_FRAMES_MP4,
        "use_photo": use_photo,
        "hero_rel": hero_rel if use_photo else "",
        "motif_family": ident["motif_family"],
        "colors": ident["colors"],
        "text": {
            "kicker": " · ".join(x for x in (short_dates, venue_name) if x),
            "title_main": t_main,
            "title_year": t_year,
            "title_sub": t_sub,
            "venue_full": " ".join(x for x in (venue_name, venue_room) if x).strip(),
            "date_detail": date_detail,
            "reg_badge": reg_badge,
            "host": host_txt,
            "sponsors": [sp["name_ko" if lang == "ko" else "name_en"] or sp["name_ko"] for sp in ident["logos"]],
            "site_url": site_url,
        },
        "vector_motif": ident["vector_motif"],
        "beats": [
            {"range_sec": [0.0, 0.0], "role": "frame0-cover", "desc": "첫 프레임 완성 표지(행사명·기간·개최지 즉시 가독)"},
            {"range_sec": [0.0, 1.2], "role": "datum-unfold", "desc": "공통 기준선이 창 간격/교문 사선에 맞춰 수평 전개"},
            {"range_sec": [1.2, 2.4], "role": "accent-clarity", "desc": "강조색이 기준선을 한 번 스치고 대표 장면 대비 정돈"},
            {"range_sec": [2.4, 3.5], "role": "detail-reveal", "desc": "확정 강의실·사전/본행사·등록 안내가 고정 좌표에 등장"},
            {"range_sec": [3.5, 6.0], "role": "reading-hold", "desc": "2.5초 정지 유지 후 마지막 프레임에서 1회 재생 종료"},
        ],
    }


def build_motion_poster_svg_keyframe(data, t_sec=6.0, lang="ko", photo_mode="typographic"):
    """브라우저 미리보기 및 인코더 미설치 환경용 순수 벡터 SVG 키프레임(1080×1350)."""
    spec = build_motion_poster_timeline(data, lang=lang, photo_mode=photo_mode)
    beat = compute_beat_state(t_sec)
    c = spec["colors"]
    is_dark = (spec["motif_family"] == "gate-diagonal")
    bg = c["print_stage_bg"] if is_dark else c["screen_bg"]
    ink = c["print_stage_ink"] if is_dark else c["screen_ink"]
    muted = "#C7C4BC" if is_dark else c["screen_muted"]
    rule = "#323846" if is_dark else c["screen_rule"]
    accent = c["print_accent"] if is_dark else c["accent"]

    pad_x = 84
    avail_w = MASTER_W - pad_x * 2
    rule_w = max(28.0, avail_w * beat["rule_progress"])
    acc_w = avail_w * 0.36 * beat["accent_progress"]
    det_op = beat["detail_opacity"]

    # 대표 벡터 모티프 영역 (y=520..920)
    panes_svg = []
    scene_bg = "#131926" if is_dark else "#EAE5DA"
    panes_svg.append(f'<rect x="{pad_x}" y="510" width="{avail_w}" height="380" fill="{scene_bg}"/>')
    prog_t = min(1.0, max(0.08, beat["rule_progress"] * 0.55 + beat["accent_progress"] * 0.45))
    if spec["motif_family"] == "orbital-limb-horizon":
        end_x = pad_x + 80 + (avail_w - 170) * prog_t
        end_y = 860 - 270 * prog_t
        panes_svg.append(
            f'<path d="M {pad_x + 210} 890 A 470 470 0 0 1 {pad_x + avail_w} 684 L {pad_x + avail_w} 890 Z" fill="{c["screen_rule_strong"]}" fill-opacity="0.16"/>'
            f'<path d="M {pad_x + 210} 890 A 470 470 0 0 1 {pad_x + avail_w} 684" fill="none" stroke="{ink}" stroke-width="3"/>'
            f'<path d="M {pad_x + 56} 884 Q {pad_x + 340} 670 {end_x:.1f} {end_y:.1f}" fill="none" stroke="{accent}" stroke-width="4.5" stroke-linecap="round"/>'
            f'<g transform="translate({pad_x + avail_w - 118}, 584) rotate(-16)">'
            f'<rect x="-12" y="-12" width="24" height="24" rx="3" fill="{accent}" stroke="{ink}" stroke-width="2.5"/>'
            f'<rect x="-42" y="-8" width="24" height="16" fill="{bg}" stroke="{ink}" stroke-width="2"/>'
            f'<rect x="18" y="-8" width="24" height="16" fill="{bg}" stroke="{ink}" stroke-width="2"/>'
            f'</g>'
        )
    elif spec["motif_family"] == "performance-ribbon-notation":
        # 인물은 고정되고 분리된 상모 리본 경로와 기록 점만 시간(prog_t)에 따라 전개됨 (4.2 ③)
        dash_len = int(920 * prog_t)
        dots_n = int(round(8 * beat["detail_opacity"]))
        dots_svg = "".join(
            f'<circle cx="{pad_x + 76 + i * 28}" cy="{838 + (i % 2) * 16}" r="4.5" fill="{accent if i % 2 == 0 else c["screen_rule_strong"]}"/>'
            for i in range(dots_n)
        )
        panes_svg.append(
            f'<polygon points="{pad_x + 520},890 {pad_x + 620},660 {pad_x + avail_w},615 {pad_x + avail_w},890" fill="{c["screen_rule_strong"]}" fill-opacity="0.12"/>'
            f'<g id="static-performer">'
            f'<polygon points="{pad_x + 710},675 {pad_x + 776},664 {pad_x + 818},776 {pad_x + 756},786 {pad_x + 686},768" fill="{c["screen_rule_strong"]}"/>'
            f'<circle cx="{pad_x + 742}" cy="634" r="18" fill="{bg}" stroke="{ink}" stroke-width="2.6"/>'
            f'<circle cx="{pad_x + 738}" cy="596" r="5" fill="{accent}"/>'
            f'</g>'
            f'<path d="M {pad_x + 738} 596 C {pad_x + 760} 520, {pad_x + 882} 524, {pad_x + 850} 610 C {pad_x + 816} 690, {pad_x + 610} 540, {pad_x + 540} 668 C {pad_x + 492} 758, {pad_x + 360} 790, {pad_x + 260} 816" '
            f'fill="none" stroke="{accent}" stroke-width="5" stroke-linecap="round" stroke-dasharray="{dash_len} 1200"/>'
            f'{dots_svg}'
        )
    elif spec["motif_family"] == "mathematical-modular-plate":
        lat_svg = []
        lit_rows = max(1, int(round(4 * prog_t)))
        for n in range(24):
            cc = n % 6
            rr = n // 6
            gx = pad_x + 460 + cc * 68
            gy = 568 + rr * 58
            is_c1 = (cc == 1 and rr < lit_rows)
            lat_svg.append(
                f'<circle cx="{gx}" cy="{gy}" r="{10 if is_c1 else 5}" fill="{accent if is_c1 else bg}" stroke="{ink if is_c1 else c["screen_rule_strong"]}" stroke-width="2.4"/>'
            )
        panes_svg.append("".join(lat_svg) + f'<line x1="{pad_x + 44}" y1="846" x2="{pad_x + avail_w - 44}" y2="846" stroke="{ink}" stroke-width="2.6"/>')
    elif spec["motif_family"] == "gate-diagonal":
        panes_svg.append(
            f'<polygon points="{pad_x},890 {pad_x + avail_w},795 {pad_x + avail_w},890" fill="{accent}" fill-opacity="{0.22 + 0.35 * beat["scene_clarity"]:.2f}"/>'
            f'<line x1="{pad_x}" y1="862" x2="{pad_x + avail_w}" y2="778" stroke="{accent}" stroke-width="4"/>'
        )
    else:
        for p in spec["vector_motif"]["right_panes"]:
            px = pad_x + avail_w * (0.28 + 0.68 * p["x_norm"])
            pw = max(10.0, avail_w * 0.56 * p["w_norm"])
            fill = accent if p["is_lit"] else ("#2A303C" if not is_dark else "#283244")
            op = (0.72 + 0.28 * beat["scene_clarity"]) if p["is_lit"] else (0.16 + 0.14 * beat["scene_clarity"])
            panes_svg.append(f'<rect x="{px:.1f}" y="546" width="{pw:.1f}" height="308" fill="{fill}" fill-opacity="{op:.3f}"/>')

    txt = spec["text"]
    esc = EE.esc
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {MASTER_W} {MASTER_H}" width="{MASTER_W}" height="{MASTER_H}">
  <rect width="{MASTER_W}" height="{MASTER_H}" fill="{bg}"/>
  <text x="{pad_x}" y="106" font-family="Noto Sans CJK KR, sans-serif" font-size="25" font-weight="600" fill="{muted}">{esc(txt['kicker'])}</text>
  <line x1="{pad_x}" y1="132" x2="{MASTER_W - pad_x}" y2="132" stroke="{rule}" stroke-width="2"/>
  <text x="{pad_x}" y="252" font-family="Noto Serif CJK KR, serif" font-size="82" font-weight="700" fill="{ink}">{esc(txt['title_main'])}</text>
  {f'<text x="{MASTER_W - pad_x}" y="252" text-anchor="end" font-family="Noto Serif CJK KR, serif" font-size="54" font-weight="700" fill="{accent}">{esc(txt["title_year"])}</text>' if txt["title_year"] else ""}
  {f'<text x="{pad_x}" y="314" font-family="Noto Sans CJK KR, sans-serif" font-size="28" fill="{muted}">{esc(txt["title_sub"])}</text>' if txt["title_sub"] else ""}
  <line x1="{pad_x}" y1="474" x2="{pad_x + rule_w:.1f}" y2="474" stroke="{ink}" stroke-width="2.5"/>
  {f'<line x1="{pad_x}" y1="474" x2="{pad_x + acc_w:.1f}" y2="474" stroke="{accent}" stroke-width="5"/>' if acc_w > 1 else ""}
  {"".join(panes_svg)}
  <g opacity="{det_op:.3f}">
    <text x="{pad_x}" y="972" font-family="Noto Sans CJK KR, sans-serif" font-size="33" font-weight="700" fill="{ink}">{esc(txt['venue_full'])}</text>
    <text x="{pad_x}" y="1024" font-family="Noto Sans CJK KR, sans-serif" font-size="25" fill="{muted}">{esc(txt['date_detail'])}</text>
    {f'<rect x="{pad_x}" y="1062" width="250" height="48" fill="none" stroke="{accent}" stroke-width="2.5"/><text x="{pad_x + 18}" y="1094" font-family="Noto Sans CJK KR, sans-serif" font-size="23" font-weight="700" fill="{accent}">{esc(txt["reg_badge"])}</text>' if txt["reg_badge"] else ""}
  </g>
  <line x1="{pad_x}" y1="1210" x2="{MASTER_W - pad_x}" y2="1210" stroke="{rule}" stroke-width="1.5"/>
  <text x="{pad_x}" y="1258" font-family="Noto Sans CJK KR, sans-serif" font-size="23" font-weight="600" fill="{ink}">{esc(txt['host'])}</text>
  <text x="{MASTER_W - pad_x}" y="1258" text-anchor="end" font-family="Noto Sans CJK KR, sans-serif" font-size="21" fill="{muted}">{esc(txt['site_url'].replace('https://', ''))}</text>
</svg>"""


def _load_pil_font(candidates, size_px):
    from PIL import ImageFont
    for path, idx in candidates:
        p = Path(path)
        if p.is_file():
            try:
                return ImageFont.truetype(str(p), size_px, index=idx)
            except Exception:
                continue
    return ImageFont.load_default()


def _hex_rgba(h, alpha=255):
    h = str(h or "#000000").lstrip("#")
    if len(h) != 6:
        return (20, 22, 25, alpha)
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(alpha))


def _wrap_text_pil(draw, text, font, max_w):
    if not text:
        return []
    words = text.split(" ")
    lines = []
    cur = ""
    for w in words:
        cand = (cur + " " + w).strip() if cur else w
        bbox = draw.textbbox((0, 0), cand, font=font)
        if (bbox[2] - bbox[0]) <= max_w or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def render_motion_poster_files(site_dir, out_dir, lang="ko", photo_mode="auto", photo_override_path=None):
    """6초 모션 포스터(1080×1350 MP4 + 600×750 1회 재생 GIF + 시작·중간·완성 PNG + 메타데이터)를 생성한다."""
    site = Path(site_dir)
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    data = json.loads((site / "conference.json").read_text(encoding="utf-8"))
    spec = build_motion_poster_timeline(data, lang=lang, photo_mode=photo_mode)

    slug = str(data.get("slug") or site.name or "event")
    suffix = f"{slug}-{lang}-{'photo' if (photo_mode == 'real' or spec['use_photo'] or photo_override_path) else 'typo'}"

    # Pillow 또는 ffmpeg 미설치 환경 대응 (0.6절)
    try:
        from PIL import Image, ImageDraw, ImageEnhance
        has_pil = True
    except ImportError:
        has_pil = False
    ffmpeg_bin = shutil.which("ffmpeg")

    if not has_pil or not ffmpeg_bin:
        for tag, ts in (("start", 0.0), ("mid", 2.0), ("final", 6.0)):
            (out / f"motion-{suffix}-{tag}.svg").write_text(
                build_motion_poster_svg_keyframe(data, t_sec=ts, lang=lang, photo_mode=photo_mode),
                encoding="utf-8",
            )
        manifest = {
            "status": "incomplete_missing_encoder",
            "has_pillow": has_pil,
            "has_ffmpeg": bool(ffmpeg_bin),
            "timeline": spec,
            "how_to_encode": f"python3 scripts/make_motion_poster.py {site} --out {out} --lang {lang}",
        }
        (out / f"motion-{suffix}-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
        return manifest

    c = spec["colors"]
    is_dark = (spec["motif_family"] == "gate-diagonal")
    bg_rgb = _hex_rgba(c["print_stage_bg"] if is_dark else c["screen_bg"])[:3]
    ink_rgba = _hex_rgba(c["print_stage_ink"] if is_dark else c["screen_ink"])
    muted_rgba = _hex_rgba("#C7C4BC" if is_dark else c["screen_muted"])
    rule_rgba = _hex_rgba("#343B4A" if is_dark else c["screen_rule"])
    strong_rgba = _hex_rgba("#E8E4DA" if is_dark else c["screen_rule_strong"])
    accent_rgba = _hex_rgba(c["print_accent"] if is_dark else c["accent"])

    pad_x = 82
    avail_w = MASTER_W - pad_x * 2

    f_kicker = _load_pil_font(KR_SANS_BOLD_CANDIDATES, 25)
    f_title_lg = _load_pil_font(KR_SERIF_BOLD_CANDIDATES if EE.resolve_editorial_plan(data)["title_font"] == "serif" else KR_SANS_BOLD_CANDIDATES, 80 if len(spec["text"]["title_main"]) <= 12 else 58)
    f_year = _load_pil_font(KR_SERIF_BOLD_CANDIDATES, 54)
    f_sub = _load_pil_font(KR_SANS_REG_CANDIDATES, 27)
    f_venue = _load_pil_font(KR_SANS_BOLD_CANDIDATES, 33)
    f_detail = _load_pil_font(KR_SANS_REG_CANDIDATES, 23)
    f_badge = _load_pil_font(KR_SANS_BOLD_CANDIDATES, 22)
    f_foot = _load_pil_font(KR_SANS_BOLD_CANDIDATES, 22)
    f_url = _load_pil_font(KR_SANS_REG_CANDIDATES, 20)

    # 1) 불변 상단/하단 타이포 레이어 (프레임 간 자소·받침 흔들림 0.0px 보장)
    static_top = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    dt = ImageDraw.Draw(static_top)
    txt = spec["text"]

    dt.text((pad_x, 74), txt["kicker"], font=f_kicker, fill=muted_rgba)
    dt.line([(pad_x, 122), (MASTER_W - pad_x, 122)], fill=rule_rgba, width=2)

    year_reserve = 175 if txt["title_year"] else 0
    title_lines = _wrap_text_pil(dt, txt["title_main"], f_title_lg, avail_w - year_reserve)
    y_cur = 156
    for idx, line in enumerate(title_lines[:2]):
        dt.text((pad_x, y_cur), line, font=f_title_lg, fill=ink_rgba)
        if idx == 0 and txt["title_year"]:
            yb = dt.textbbox((0, 0), txt["title_year"], font=f_year)
            yw = yb[2] - yb[0]
            dt.text((MASTER_W - pad_x - yw, y_cur + 24), txt["title_year"], font=f_year, fill=accent_rgba)
        y_cur += 98

    if txt["title_sub"]:
        for sline in _wrap_text_pil(dt, txt["title_sub"], f_sub, avail_w)[:2]:
            dt.text((pad_x, y_cur + 6), sline, font=f_sub, fill=muted_rgba)
            y_cur += 36

    # 하단 고정 판권·URL 및 QR(검증된 주소가 있을 때만)
    dt.line([(pad_x, 1188), (MASTER_W - pad_x, 1188)], fill=rule_rgba, width=2)
    footer_left = txt["host"]
    if txt["sponsors"]:
        sp_join = " · ".join(txt["sponsors"][:2])
        sp_labeled = f"후원 {sp_join}" if lang == "ko" else f"Supported by {sp_join}"
        footer_left = f"{footer_left}  |  {sp_labeled}" if footer_left else sp_labeled
    dt.text((pad_x, 1214), footer_left, font=f_foot, fill=ink_rgba)
    if txt["site_url"]:
        clean_u = txt["site_url"].replace("https://", "").replace("http://", "").rstrip("/")
        dt.text((pad_x, 1252), clean_u, font=f_url, fill=muted_rgba)

    # 후원사 로고가 로컬에 있으면 하단 우측에 정적 배치
    ident = EE.resolve_shared_identity(data)
    for sp in ident["logos"][:1]:
        if sp["logo"]:
            lp = site / sp["logo"]
            if lp.is_file():
                try:
                    limg = Image.open(lp).convert("RGBA")
                    target_h = 40
                    target_w = max(1, int(round(limg.width * (target_h / float(limg.height)))))
                    limg = limg.resize((target_w, target_h), Image.Resampling.LANCZOS)
                    bg_chip = Image.new("RGBA", (target_w + 16, target_h + 12), (255, 255, 255, 242))
                    bg_chip.paste(limg, (8, 6), limg)
                    static_top.paste(bg_chip, (MASTER_W - pad_x - bg_chip.width, 1212), bg_chip)
                except Exception:
                    pass

    # 2) 2.4~3.5초에 고정 좌표로 합류하는 세부 정보 레이어
    detail_layer = Image.new("RGBA", (MASTER_W, MASTER_H), (0, 0, 0, 0))
    dd = ImageDraw.Draw(detail_layer)
    dd.text((pad_x, 938), txt["venue_full"], font=f_venue, fill=ink_rgba)
    dy = 992
    for dline in _wrap_text_pil(dd, txt["date_detail"], f_detail, avail_w)[:2]:
        dd.text((pad_x, dy), dline, font=f_detail, fill=muted_rgba)
        dy += 34
    if txt["reg_badge"]:
        bb = dd.textbbox((0, 0), txt["reg_badge"], font=f_badge)
        bw = (bb[2] - bb[0]) + 36
        bh = 46
        by = max(1078, dy + 14)
        dd.rectangle([pad_x, by, pad_x + bw, by + bh], outline=accent_rgba, width=3)
        dd.text((pad_x + 18, by + 10), txt["reg_badge"], font=f_badge, fill=accent_rgba)

    # 3) 중앙 대표 장면(y=456..896, 폭 916×440): 실사진 또는 순수 벡터 창 간격 모티프
    datum_y = max(424, y_cur + 24)
    scene_box_x = pad_x
    scene_box_y = datum_y + 28
    scene_box_w = avail_w
    scene_box_h = max(340, 896 - scene_box_y)
    photo_path = None
    if photo_override_path and Path(photo_override_path).is_file():
        photo_path = Path(photo_override_path)
    elif (photo_mode == "real" or spec["use_photo"]) and (data.get("hero") or {}).get("image"):
        cand = site / str(data["hero"]["image"])
        if cand.is_file():
            photo_path = cand

    photo_crop_full = None
    photo_crop_soft = None
    if photo_path is not None:
        raw_im = Image.open(photo_path).convert("RGB")
        plan = EE.resolve_editorial_plan(data)
        cx0, cy0, cx1, cy1 = plan["desktop_crop"]
        x0 = max(0, min(raw_im.width - 1, int(round(cx0 * raw_im.width))))
        y0 = max(0, min(raw_im.height - 1, int(round(cy0 * raw_im.height))))
        x1 = max(x0 + 1, min(raw_im.width, int(round(cx1 * raw_im.width))))
        y1 = max(y0 + 1, min(raw_im.height, int(round(cy1 * raw_im.height))))
        sub = raw_im.crop((x0, y0, x1, y1))
        # 비율 유지 센터 커버 크롭
        target_ratio = scene_box_w / float(scene_box_h)
        cur_ratio = sub.width / float(sub.height)
        if cur_ratio > target_ratio:
            nw = int(round(sub.height * target_ratio))
            sx = max(0, (sub.width - nw) // 2)
            sub = sub.crop((sx, 0, sx + nw, sub.height))
        else:
            nh = int(round(sub.width / target_ratio))
            sy = max(0, (sub.height - nh) // 2)
            sub = sub.crop((0, sy, sub.width, sy + nh))
        photo_crop_full = sub.resize((scene_box_w, scene_box_h), Image.Resampling.LANCZOS)
        photo_crop_soft = ImageEnhance.Contrast(ImageEnhance.Brightness(photo_crop_full).enhance(0.96)).enhance(0.91)

    def render_frame(t_sec):
        beat = compute_beat_state(t_sec)
        frame = Image.new("RGBA", (MASTER_W, MASTER_H), bg_rgb + (255,))
        fd = ImageDraw.Draw(frame, "RGBA")

        # 중앙 장면 합성
        if photo_crop_full is not None and photo_crop_soft is not None:
            blended = Image.blend(photo_crop_soft, photo_crop_full, beat["scene_clarity"])
            frame.paste(blended.convert("RGBA"), (scene_box_x, scene_box_y))
            fd.rectangle([scene_box_x, scene_box_y, scene_box_x + scene_box_w, scene_box_y + scene_box_h], outline=rule_rgba, width=2)
        else:
            # 순수 활자·원근 창 간격 벡터 구성 (공개 배포용)
            plane_bg = _hex_rgba("#141B29" if is_dark else "#ECE7DC")
            fd.rectangle([scene_box_x, scene_box_y, scene_box_x + scene_box_w, scene_box_y + scene_box_h], fill=plane_bg, outline=rule_rgba, width=2)
            prog_t = min(1.0, max(0.06, beat["rule_progress"] * 0.52 + beat["accent_progress"] * 0.48))
            if spec["motif_family"] == "orbital-limb-horizon":
                # 정지된 행성 망점 곡면 + 소형 위성 위로 분리된 단일 궤도선만 호를 그리며 진행
                cx_p, cy_p, r_p = scene_box_x + int(scene_box_w * 0.76), scene_box_y + scene_box_h + 210, 430
                for gx in range(scene_box_x + 180, scene_box_x + scene_box_w - 8, 22):
                    for gy in range(scene_box_y + 150, scene_box_y + scene_box_h - 6, 22):
                        dist = math.hypot(gx - cx_p, gy - cy_p)
                        if dist <= r_p - 6:
                            dens = max(0.15, min(1.0, (dist / r_p)))
                            rr = max(2, int(round(2 + (1.0 - dens) * 5)))
                            col_d = accent_rgba if dist >= r_p - 24 else _hex_rgba(c["screen_rule_strong"], 155)
                            fd.ellipse([gx - rr, gy - rr, gx + rr, gy + rr], fill=col_d)
                # 관측 위성 (우상단 고정)
                sx_s, sy_s = scene_box_x + scene_box_w - 134, scene_box_y + 112
                fd.rectangle([sx_s - 44, sy_s - 9, sx_s - 18, sy_s + 9], fill=_hex_rgba(c["screen_bg"]), outline=ink_rgba, width=2)
                fd.rectangle([sx_s + 18, sy_s - 9, sx_s + 44, sy_s + 9], fill=_hex_rgba(c["screen_bg"]), outline=ink_rgba, width=2)
                fd.rectangle([sx_s - 13, sy_s - 13, sx_s + 13, sy_s + 13], fill=accent_rgba, outline=ink_rgba, width=3)
                # 분리된 궤도 경로 애니메이션
                pts_orb = []
                steps_n = max(3, int(round(48 * prog_t)))
                for s_i in range(steps_n + 1):
                    u = (s_i / 48.0)
                    ox = (1 - u) ** 2 * (scene_box_x + 48) + 2 * (1 - u) * u * (scene_box_x + 360) + (u ** 2) * sx_s
                    oy = (1 - u) ** 2 * (scene_box_y + scene_box_h - 18) + 2 * (1 - u) * u * (scene_box_y + 165) + (u ** 2) * sy_s
                    pts_orb.append((int(round(ox)), int(round(oy))))
                if len(pts_orb) >= 2:
                    fd.line(pts_orb, fill=accent_rgba, width=5)
                for n_u in (0.18, 0.42, 0.68, 0.90):
                    if prog_t >= n_u:
                        nx_o = int((1 - n_u) ** 2 * (scene_box_x + 48) + 2 * (1 - n_u) * n_u * (scene_box_x + 360) + (n_u ** 2) * sx_s)
                        ny_o = int((1 - n_u) ** 2 * (scene_box_y + scene_box_h - 18) + 2 * (1 - n_u) * n_u * (scene_box_y + 165) + (n_u ** 2) * sy_s)
                        fd.ellipse([nx_o - 6, ny_o - 6, nx_o + 6, ny_o + 6], fill=_hex_rgba(c["screen_bg"]), outline=accent_rgba, width=3)
            elif spec["motif_family"] == "performance-ribbon-notation":
                # 종이 오리기 연희자 면은 완전히 정지하고, 분리된 상모 리본 궤적과 기록 점만 전개됨 (4.2 ③)
                indigo_c = _hex_rgba(c["screen_rule_strong"], 255)
                courtyard_c = (229, 222, 206, 255)
                paper_c = _hex_rgba(c["screen_bg"], 255)
                fd.polygon([
                    (scene_box_x + 430, scene_box_y + scene_box_h - 2),
                    (scene_box_x + 548, scene_box_y + 220),
                    (scene_box_x + scene_box_w - 2, scene_box_y + 182),
                    (scene_box_x + scene_box_w - 2, scene_box_y + scene_box_h - 2),
                ], fill=courtyard_c)
                px_b, py_b = scene_box_x + 706, scene_box_y + 206
                # 디딤 다리 & 소매 (밝은 한지색 종이 오리기 면)
                fd.polygon([(px_b - 28, py_b + 124), (px_b + 2, py_b + 120), (px_b - 18, py_b + 196), (px_b - 48, py_b + 192)], fill=paper_c, outline=indigo_c, width=3)
                fd.polygon([(px_b + 18, py_b + 122), (px_b + 48, py_b + 116), (px_b + 82, py_b + 182), (px_b + 52, py_b + 190)], fill=paper_c, outline=indigo_c, width=3)
                fd.polygon([(px_b - 24, py_b + 30), (px_b - 94, py_b + 62), (px_b - 80, py_b + 88), (px_b - 16, py_b + 62)], fill=paper_c, outline=indigo_c, width=3)
                fd.polygon([(px_b + 36, py_b + 24), (px_b + 106, py_b + 54), (px_b + 92, py_b + 80), (px_b + 28, py_b + 54)], fill=paper_c, outline=indigo_c, width=3)
                # 쾌자 주 실루엣 (짙은 남색 단색 면 — 밝은 마당 면 위에서 선명한 대비)
                fd.polygon([(px_b - 30, py_b + 24), (px_b + 42, py_b + 18), (px_b + 78, py_b + 134), (px_b + 16, py_b + 138), (px_b + 4, py_b + 110), (px_b - 14, py_b + 138), (px_b - 64, py_b + 124)], fill=indigo_c)
                fd.polygon([(px_b - 34, py_b + 66), (px_b + 46, py_b + 58), (px_b + 50, py_b + 76), (px_b - 38, py_b + 84)], fill=accent_rgba)
                # 왼손 소고와 오른손 소고채
                fd.ellipse([px_b - 122, py_b + 46, px_b - 82, py_b + 86], fill=accent_rgba, outline=ink_rgba, width=3)
                fd.ellipse([px_b - 114, py_b + 54, px_b - 90, py_b + 78], fill=paper_c)
                fd.line([(px_b + 98, py_b + 64), (px_b + 132, py_b + 38)], fill=ink_rgba, width=3)
                # 두상과 상모 꼭짓점
                fd.ellipse([px_b - 10, py_b - 22, px_b + 26, py_b + 14], fill=paper_c, outline=ink_rgba, width=3)
                fd.polygon([(px_b - 22, py_b - 18), (px_b + 38, py_b - 24), (px_b + 28, py_b - 38), (px_b - 12, py_b - 32)], fill=ink_rgba)
                cap_x, cap_y = px_b + 6, py_b - 52
                fd.line([(px_b + 8, py_b - 36), (cap_x, cap_y)], fill=ink_rgba, width=3)
                fd.ellipse([cap_x - 5, cap_y - 5, cap_x + 5, cap_y + 5], fill=accent_rgba)
                # 분리된 상모 리본 3단 3차 베지어 원호 샘플링 (SVG 원화 곡률과 1:1 일치하는 매끄러운 원운동)
                cubics = [
                    ((cap_x, cap_y), (cap_x + 18, cap_y - 96), (cap_x + 162, cap_y - 128), (cap_x + 188, cap_y - 42)),
                    ((cap_x + 188, cap_y - 42), (cap_x + 214, cap_y + 38), (cap_x + 112, cap_y + 102), (cap_x + 14, cap_y + 4)),
                    ((cap_x + 14, cap_y + 4), (cap_x - 78, cap_y - 86), (cap_x - 186, cap_y - 118), (cap_x - 152, cap_y - 6)),
                    ((cap_x - 152, cap_y - 6), (cap_x - 124, cap_y + 84), (cap_x - 216, cap_y + 128), (scene_box_x + 316, scene_box_y + 292)),
                ]
                all_pts = []
                for p0, p1, p2, p3 in cubics:
                    for s_k in range(25):
                        tt = s_k / 24.0
                        mt = 1.0 - tt
                        bx = (mt**3)*p0[0] + 3*(mt**2)*tt*p1[0] + 3*mt*(tt**2)*p2[0] + (tt**3)*p3[0]
                        by = (mt**3)*p0[1] + 3*(mt**2)*tt*p1[1] + 3*mt*(tt**2)*p2[1] + (tt**3)*p3[1]
                        all_pts.append((int(round(bx)), int(round(by))))
                cur_n = max(4, int(round(len(all_pts) * prog_t)))
                ribbon_pts = all_pts[:cur_n]
                echo_pts = [(px_i - 5, py_i + 9) for (px_i, py_i) in ribbon_pts]
                if len(echo_pts) >= 2:
                    fd.line(echo_pts, fill=indigo_c, width=2)
                if len(ribbon_pts) >= 2:
                    fd.line(ribbon_pts, fill=accent_rgba, width=5)
                if prog_t > 0.55:
                    vis_ratio = min(1.0, (prog_t - 0.55) / 0.45)
                    n_bars = int(round(5 * vis_ratio))
                    for b_i in range(n_bars):
                        bx_n = scene_box_x + 280 - b_i * 34
                        by_n = scene_box_y + 306 + b_i * 18
                        fd.line([(bx_n, by_n), (bx_n + 24, by_n)], fill=accent_rgba if b_i % 2 == 0 else indigo_c, width=4)
                    n_cols = int(round(6 * vis_ratio))
                    for r_d in range(3):
                        for c_d in range(n_cols):
                            dx_d = scene_box_x + 58 + c_d * 24
                            dy_d = scene_box_y + 356 + r_d * 20
                            col_dot = accent_rgba if (r_d + c_d) % 3 == 0 else indigo_c
                            fd.ellipse([dx_d - 4, dy_d - 4, dx_d + 4, dy_d + 4], fill=col_dot)
            elif spec["motif_family"] == "mathematical-modular-plate":
                # 6열 x 4행 합동류 격자(n ≡ 1 mod 6 순차 점등) + 하단 Farey 기약분수 간격 눈금
                lit_rows = max(1, int(round(4 * prog_t)))
                c1_x = scene_box_x + 430 + 68
                fd.line([(c1_x, scene_box_y + 42), (c1_x, scene_box_y + 372)], fill=accent_rgba, width=2)
                for n_v in range(24):
                    cc = n_v % 6
                    rr = n_v // 6
                    gx = scene_box_x + 430 + cc * 68
                    gy = scene_box_y + 72 + rr * 62
                    if cc == 1 and rr < lit_rows:
                        fd.ellipse([gx - 11, gy - 11, gx + 11, gy + 11], fill=accent_rgba, outline=ink_rgba, width=3)
                        fd.ellipse([gx - 4, gy - 4, gx + 4, gy + 4], fill=_hex_rgba(c["screen_bg"]))
                    else:
                        fd.ellipse([gx - 6, gy - 6, gx + 6, gy + 6], fill=_hex_rgba(c["screen_bg"]), outline=strong_rgba, width=2)
                base_fy = scene_box_y + 372
                fd.line([(scene_box_x + 54, base_fy), (scene_box_x + scene_box_w - 54, base_fy)], fill=ink_rgba, width=3)
                for p_f, q_f in ((0, 1), (1, 4), (1, 3), (1, 2), (2, 3), (3, 4), (1, 1)):
                    fx_p = int(round(scene_box_x + 74 + (p_f / float(q_f)) * (scene_box_w - 148)))
                    rad_f = max(7, int(round(136.0 / (2.0 * (q_f ** 2)))))
                    if q_f >= 2:
                        fd.ellipse([fx_p - rad_f, base_fy - 2 * rad_f, fx_p + rad_f, base_fy], outline=accent_rgba if (p_f == 1 and q_f == 2) else strong_rgba, width=2)
                    fd.line([(fx_p, base_fy - 4), (fx_p, base_fy + int(22 / q_f) + 6)], fill=ink_rgba, width=2)
            elif spec["motif_family"] == "gate-diagonal":
                y_left = scene_box_y + scene_box_h - 36
                y_right = scene_box_y + scene_box_h - int(130 + 24 * beat["scene_clarity"])
                fd.polygon([(scene_box_x, scene_box_y + scene_box_h), (scene_box_x, y_left), (scene_box_x + scene_box_w, y_right), (scene_box_x + scene_box_w, scene_box_y + scene_box_h)], fill=_hex_rgba(c["print_accent"], int(60 + 70 * beat["scene_clarity"])))
                fd.line([(scene_box_x, y_left), (scene_box_x + scene_box_w, y_right)], fill=accent_rgba, width=4)
            else:
                # B02 원근 창 간격 건축 판화형 벡터 모티프: 오른쪽 큰 창에서 왼쪽 소실점 방향으로 수렴하는 처마선·창틀과 점등된 한 개의 창
                panes = spec["vector_motif"]["right_panes"]
                inner_x0 = scene_box_x + 56
                inner_w = scene_box_w - 112
                top_left_y = scene_box_y + 118
                top_right_y = scene_box_y + 44
                bot_left_y = scene_box_y + scene_box_h - 86
                bot_right_y = scene_box_y + scene_box_h - 44
                fd.line([(inner_x0, top_left_y), (inner_x0 + inner_w, top_right_y)], fill=rule_rgba, width=2)
                fd.line([(inner_x0, bot_left_y), (inner_x0 + inner_w, bot_right_y)], fill=rule_rgba, width=2)
                for p in panes:
                    t_x = p["x_norm"] + p["w_norm"] * 0.5
                    px0 = int(round(inner_x0 + inner_w * p["x_norm"]))
                    pw = max(14, int(round(inner_w * p["w_norm"])))
                    py0 = int(round(top_left_y + (top_right_y - top_left_y) * t_x)) + 10
                    py1 = int(round(bot_left_y + (bot_right_y - bot_left_y) * t_x)) - 10
                    if p["is_lit"]:
                        alpha = int(round(190 + 65 * beat["scene_clarity"]))
                        col = accent_rgba[:3] + (alpha,)
                    else:
                        alpha = int(round(44 + 38 * beat["scene_clarity"]))
                        col = (30, 35, 44, alpha) if not is_dark else (220, 224, 235, alpha)
                    pane_layer = Image.new("RGBA", (pw, max(20, py1 - py0)), col)
                    frame.alpha_composite(pane_layer, (px0, py0))
                    mid_muntin_y = int(round(py0 + (py1 - py0) * 0.62))
                    fd.line([(px0, mid_muntin_y), (px0 + pw, mid_muntin_y)], fill=_hex_rgba(c["screen_bg"], 175), width=2)

        # 0~1.2s 공통 기준선 전개 & 1.2~2.4s 강조색 스침 (제목 높이에 맞춰 충돌 원천 차단)
        cur_rule_w = int(round(max(36.0, avail_w * beat["rule_progress"])))
        fd.line([(pad_x, datum_y), (pad_x + cur_rule_w, datum_y)], fill=strong_rgba, width=3)
        fd.line([(pad_x, datum_y - 10), (pad_x, datum_y + 10)], fill=strong_rgba, width=3)
        if beat["accent_progress"] > 0.01:
            acc_len = int(round(avail_w * 0.34 * beat["accent_progress"]))
            fd.line([(pad_x, datum_y), (pad_x + max(8, acc_len), datum_y)], fill=accent_rgba, width=5)

        # 불변 타이포 레이어 합성
        frame.alpha_composite(static_top)

        # 2.4~3.5s 세부 장소·사전행사·등록 안내 고정 좌표 페이드 인
        if beat["detail_opacity"] >= 0.999:
            frame.alpha_composite(detail_layer)
        elif beat["detail_opacity"] > 0.004:
            r, g, b, a = detail_layer.split()
            a = a.point(lambda v: int(round(v * beat["detail_opacity"])))
            faded = Image.merge("RGBA", (r, g, b, a))
            frame.alpha_composite(faded)

        return frame.convert("RGB")

    with tempfile.TemporaryDirectory(prefix="conf_motion_") as tmpd:
        tmp = Path(tmpd)
        # 144 frames for 24fps 6.0s MP4
        key_frames = {}
        for f_idx in range(TOTAL_FRAMES_MP4):
            t_sec = f_idx / float(FPS_MP4)
            im = render_frame(t_sec)
            im.save(tmp / f"f_{f_idx:04d}.png", format="PNG")
            if f_idx == 0:
                key_frames["start"] = im
            elif f_idx == 48:  # 2.0s
                key_frames["mid"] = im
            elif f_idx == TOTAL_FRAMES_MP4 - 1:
                key_frames["final"] = im

        start_png = out / f"motion-{suffix}-frame0-start.png"
        mid_png = out / f"motion-{suffix}-frame48-mid.png"
        final_png = out / f"motion-{suffix}-frame143-final.png"
        key_frames["start"].save(start_png, format="PNG")
        key_frames["mid"].save(mid_png, format="PNG")
        key_frames["final"].save(final_png, format="PNG")

        # 1080×1350 무음 MP4 (24fps, 144 frames, H.264 yuv420p)
        mp4_path = out / f"motion-{suffix}-1080x1350.mp4"
        subprocess.run([
            ffmpeg_bin, "-y", "-hide_banner", "-loglevel", "error",
            "-framerate", str(FPS_MP4),
            "-i", str(tmp / "f_%04d.png"),
            "-frames:v", str(TOTAL_FRAMES_MP4),
            "-an",
            "-c:v", "libx264",
            "-preset", "medium",
            "-crf", "18",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            str(mp4_path),
        ], check=True)

        # 이메일용 600×750 GIF: 0.0~3.5초는 10fps(35프레임, 각 100ms), 마지막 완성 프레임(3.5~6.0초)은 단일 프레임 2500ms 지연,
        # loop 미포함(1회 재생 후 마지막 완성 포스터 프레임에서 영구 정지!), 용량 3MB 이내 보장
        gif_frames_rgb = []
        gif_durations_ms = []
        active_steps = 35  # 0.0s .. 3.4s at 100ms each = 3.5s
        for step in range(active_steps):
            t_s = step * 0.1
            im600 = render_frame(t_s).resize((EMAIL_W, EMAIL_H), Image.Resampling.LANCZOS)
            gif_frames_rgb.append(im600)
            gif_durations_ms.append(100)
        final600 = key_frames["final"].resize((EMAIL_W, EMAIL_H), Image.Resampling.LANCZOS)
        gif_frames_rgb.append(final600)
        gif_durations_ms.append(2500)  # 3.5s ~ 6.0s hold = total 6000ms

        # 최종 프레임의 마스터 팔레트(256색 MEDIANCUT, 디더링 최소화)로 양자화해 글자 떨림·색 띠 방지
        master_pal_img = final600.quantize(colors=224, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        quant_frames = [
            im.quantize(palette=master_pal_img, dither=Image.Dither.NONE)
            for im in gif_frames_rgb
        ]
        gif_path = out / f"motion-{suffix}-600x750-email.gif"
        # Pillow GIF save: `loop` 인자를 생략하면 Netscape 반복 확장 블록을 쓰지 않아 표준 뷰어·브라우저·메일 클라이언트에서 1회 재생 후 마지막 프레임에서 멈춘다!
        quant_frames[0].save(
            gif_path,
            format="GIF",
            save_all=True,
            append_images=quant_frames[1:],
            duration=gif_durations_ms,
            optimize=True,
        )

        # 만약 3MB 초과 시 프레임 간격을 8fps로 자동 경량화 (0.6절)
        if gif_path.stat().st_size > EMAIL_GIF_MAX_BYTES:
            slim_frames = quant_frames[::2] + [quant_frames[-1]]
            slim_durs = [200] * (len(slim_frames) - 1) + [2500]
            slim_frames[0].save(
                gif_path,
                format="GIF",
                save_all=True,
                append_images=slim_frames[1:],
                duration=slim_durs,
                optimize=True,
            )

    gif_bytes = gif_path.stat().st_size
    mp4_bytes = mp4_path.stat().st_size
    report = {
        "status": "ok",
        "lang": lang,
        "photo_used": bool(photo_path is not None),
        "mp4_path": str(mp4_path),
        "mp4_size_bytes": mp4_bytes,
        "mp4_dimensions": [MASTER_W, MASTER_H],
        "mp4_fps": FPS_MP4,
        "mp4_frames": TOTAL_FRAMES_MP4,
        "mp4_duration_sec": DURATION_SEC,
        "gif_path": str(gif_path),
        "gif_size_bytes": gif_bytes,
        "gif_under_3mb": (gif_bytes <= EMAIL_GIF_MAX_BYTES),
        "gif_dimensions": [EMAIL_W, EMAIL_H],
        "gif_frames_encoded": len(quant_frames),
        "gif_total_duration_ms": sum(gif_durations_ms),
        "gif_plays_once_stops_on_final": True,
        "keyframes": {
            "start": str(start_png),
            "mid": str(mid_png),
            "final": str(final_png),
        },
        "timeline": spec,
    }
    (out / f"motion-{suffix}-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    return report


def main():
    ap = argparse.ArgumentParser(description="conference-site 4.1 6초 홍보용 모션 포스터(MP4/GIF) 생성기")
    ap.add_argument("site", help="행사 폴더 경로 (예: sites/example-2027)")
    ap.add_argument("--out", default="", help="출력 폴더 (기본값: dist/<slug>/motion)")
    ap.add_argument("--lang", choices=("ko", "en", "both"), default="ko", help="출력 언어 (both 이면 ko, en 각각 생성)")
    ap.add_argument("--photo-mode", choices=("auto", "real", "typographic"), default="auto", help="실사진/활자 모드")
    ap.add_argument("--photo-file", default="", help="로컬 비공개 사진 직접 지정(선택)")
    args = ap.parse_args()

    site = Path(args.site)
    data = json.loads((site / "conference.json").read_text(encoding="utf-8"))
    slug = str(data.get("slug") or site.name)
    out = Path(args.out) if args.out else (Path("dist") / slug / "motion")

    langs = ("ko", "en") if args.lang == "both" else (args.lang,)
    for lg in langs:
        rep = render_motion_poster_files(
            site, out, lang=lg, photo_mode=args.photo_mode,
            photo_override_path=args.photo_file or None,
        )
        print(f"OK    motion({lg}) -> status={rep['status']} mp4={rep.get('mp4_path','-')} gif={rep.get('gif_path','-')} ({rep.get('gif_size_bytes',0)} B)")


if __name__ == "__main__":
    main()
