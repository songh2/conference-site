#!/usr/bin/env python3
"""conference.json 검사 스크립트.

사용법:
    python3 scripts/validate.py sites/<slug>/conference.json

필수 항목·날짜 형식·한/영 누락을 점검하고 결과를 출력합니다.
오류(ERROR)가 있으면 종료 코드 1, 경고(WARN)만 있으면 0을 반환합니다.
표준 라이브러리만 사용하므로 별도 설치가 필요 없습니다.
"""
import json
import re
import sys
from datetime import date
from pathlib import Path

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

sys.path.insert(0, str(Path(__file__).resolve().parent))
from themes import resolve_theme  # noqa: E402

ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME = re.compile(r"^\d{1,2}:\d{2}(\s*[–\-~]\s*\d{1,2}:\d{2})?\s*[–\-~]?$")
REQUIRED_TOP = ["slug", "title", "dates", "venue", "program", "registration"]


def is_bilingual(v):
    return isinstance(v, dict) and ("ko" in v or "en" in v)


def check_bilingual(path, v, errors, warnings, required=False):
    if v is None or v == "":
        if required:
            errors.append(f"{path}: 필수 항목인데 비어 있습니다")
        return
    if isinstance(v, str):
        warnings.append(f"{path}: 문자열 하나만 있습니다. {{\"ko\": ..., \"en\": ...}} 형태를 권장합니다")
        return
    if not is_bilingual(v):
        errors.append(f"{path}: {{\"ko\": ..., \"en\": ...}} 형태여야 합니다")
        return
    ko, en = (v.get("ko") or "").strip(), (v.get("en") or "").strip()
    if required and not ko and not en:
        errors.append(f"{path}: 한글/영문 모두 비어 있습니다")
    elif not en and ko:
        warnings.append(f"{path}: 영문(en)이 비어 있어 영어 화면에 한글이 그대로 표시됩니다")
    elif not ko and en:
        warnings.append(f"{path}: 한글(ko)이 비어 있어 한글 화면에 영문이 그대로 표시됩니다")


def check_iso(path, v, errors, allow_empty=True):
    if not v:
        if not allow_empty:
            errors.append(f"{path}: 날짜가 필요합니다 (YYYY-MM-DD)")
        return None
    if not ISO.match(str(v)):
        errors.append(f"{path}: 날짜 형식이 YYYY-MM-DD 가 아닙니다 → {v!r}")
        return None
    try:
        return date.fromisoformat(v)
    except ValueError:
        errors.append(f"{path}: 존재하지 않는 날짜입니다 → {v!r}")
        return None


def check_url(path, v, warnings):
    if not v:
        return
    if not (v.startswith("http://") or v.startswith("https://") or v.startswith("assets/") or v.startswith("./") or v.startswith("#")):
        warnings.append(f"{path}: URL 형식이 이상합니다 → {v!r}")


def validate(data):
    errors, warnings = [], []

    for k in REQUIRED_TOP:
        if k not in data:
            errors.append(f"최상위 '{k}' 항목이 없습니다")
    slug = data.get("slug", "")
    if slug and not re.match(r"^[a-z0-9][a-z0-9\-]*$", slug):
        errors.append("slug 는 소문자·숫자·하이픈만 사용합니다 (예: ntc2027)")

    check_bilingual("title", data.get("title"), errors, warnings, required=True)
    for k in ["short_title", "subtitle", "kicker", "about", "host", "footer", "accommodation", "sponsors_note"]:
        if k in data:
            check_bilingual(k, data.get(k), errors, warnings)

    d = data.get("dates") or {}
    start = check_iso("dates.start", d.get("start"), errors, allow_empty=False)
    end = check_iso("dates.end", d.get("end"), errors)
    if start and end and end < start:
        errors.append("dates.end 가 dates.start 보다 앞섭니다")
    if "display" in d:
        check_bilingual("dates.display", d.get("display"), errors, warnings)

    v = data.get("venue") or {}
    check_bilingual("venue.name", v.get("name"), errors, warnings, required=True)
    for k in ["room", "address", "directions"]:
        if k in v:
            check_bilingual(f"venue.{k}", v.get(k), errors, warnings)
    check_url("venue.map_url", v.get("map_url"), warnings)
    check_url("venue.campus_map_url", v.get("campus_map_url"), warnings)

    hero = data.get("hero") or {}
    if hero.get("image"):
        check_url("hero.image", hero.get("image"), warnings)
    elif str(data.get("web_style") or "default").strip() not in ("editorial", "scene", "form-study", "editorial-index", "field-forum") and not str(data.get("web_style") or "").strip().startswith("tpl-"):
        warnings.append("hero.image 가 비어 있어 대표 사진 대신 기본 그라데이션 배경이 사용됩니다")

    # 좌표 (지도 삽입용)
    lat, lng = v.get("lat"), v.get("lng")
    if (lat is None) != (lng is None):
        errors.append("venue.lat 와 venue.lng 는 둘 다 넣거나 둘 다 비워야 합니다")
    if lat is not None:
        try:
            if not (-90 <= float(lat) <= 90 and -180 <= float(lng) <= 180):
                errors.append("venue.lat/lng 범위가 이상합니다 (위도 -90~90, 경도 -180~180)")
        except (TypeError, ValueError):
            errors.append("venue.lat/lng 는 숫자여야 합니다 (예: 37.4596, 126.9522)")

    # 참가자 명단
    for i, pt in enumerate(data.get("participants") or []):
        check_bilingual(f"participants[{i}].name", pt.get("name"), errors, warnings, required=True)
        if "affiliation" in pt:
            check_bilingual(f"participants[{i}].affiliation", pt.get("affiliation"), errors, warnings)
    if "participants_note" in data:
        check_bilingual("participants_note", data.get("participants_note"), errors, warnings)
    purl = data.get("participants_url")
    if purl:
        check_url("participants_url", purl, warnings)
        if "docs.google.com" in purl and "output=csv" not in purl:
            warnings.append("participants_url: 구글 시트는 '파일 → 공유 → 웹에 게시 → CSV' 로 만든 주소(…output=csv)를 넣어야 합니다")
        warnings.append("participants_url 사용 시 게시한 탭에 이름·소속(·동의) 열만 있는지 확인하세요 (이메일 등 다른 열이 함께 공개되지 않도록)")

    for i, g in enumerate(data.get("committees") or []):
        check_bilingual(f"committees[{i}].name", g.get("name"), errors, warnings, required=True)
        for j, m in enumerate(g.get("members") or []):
            p = f"committees[{i}].members[{j}]"
            check_bilingual(f"{p}.name", m.get("name"), errors, warnings, required=True)
            if "affiliation" in m:
                check_bilingual(f"{p}.affiliation", m.get("affiliation"), errors, warnings)
            check_url(f"{p}.url", m.get("url"), warnings)
            if m.get("email") and "@" not in m["email"]:
                errors.append(f"{p}.email 형식이 이상합니다 → {m['email']!r}")

    speaker_ids = {}
    for i, s in enumerate(data.get("speakers") or []):
        p = f"speakers[{i}]"
        check_bilingual(f"{p}.name", s.get("name"), errors, warnings, required=True)
        sid = s.get("id")
        if not sid:
            warnings.append(f"{p}.id 가 없어 프로그램 표에서 이 발표자를 연결(speaker_id)할 수 없습니다")
        elif not re.match(r"^[a-z0-9][a-z0-9\-]*$", sid):
            errors.append(f"{p}.id 는 소문자·숫자·하이픈만 사용합니다 → {sid!r}")
        elif sid in speaker_ids:
            errors.append(f"{p}.id {sid!r} 가 speakers[{speaker_ids[sid]}] 와 중복됩니다")
        else:
            speaker_ids[sid] = i
        for k in ("title", "abstract", "affiliation"):
            if k in s:
                check_bilingual(f"{p}.{k}", s.get(k), errors, warnings)
        if not (s.get("title") and (s["title"].get("ko") or s["title"].get("en"))):
            warnings.append(f"{p}: 강연 제목이 없어 '강연 제목 추후 공지' 로 표시됩니다")
        check_url(f"{p}.url", s.get("url"), warnings)
        if s.get("email") and "@" not in s["email"]:
            errors.append(f"{p}.email 형식이 이상합니다 → {s['email']!r}")
        slides = s.get("slides")
        if isinstance(slides, list):
            for k, sl in enumerate(slides):
                if not isinstance(sl, dict) or not sl.get("url"):
                    errors.append(f"{p}.slides[{k}] 는 {{\"label\": ko/en, \"url\": ...}} 형태여야 합니다")
                else:
                    check_url(f"{p}.slides[{k}].url", sl["url"], warnings)
        elif slides:
            check_url(f"{p}.slides", slides, warnings)

    # 홈페이지 표시용 포스터 이미지, 초록집, 오시는 길(경로 카드·캠퍼스 지도), 후원 기관
    for key, fields in (("published_poster", ("image", "pdf")), ("abstract_book", ("file",))):
        obj = data.get(key)
        if isinstance(obj, dict):
            for f in fields:
                check_url(f"{key}.{f}", obj.get(f), warnings)
            if key == "published_poster" and "caption" in obj:
                check_bilingual("published_poster.caption", obj.get("caption"), errors, warnings)
            if key == "abstract_book" and "note" in obj:
                check_bilingual("abstract_book.note", obj.get("note"), errors, warnings)
        elif obj:
            errors.append(f"{key} 는 {{...}} 형태여야 합니다")
    venue = data.get("venue") or {}
    for i, r in enumerate(venue.get("routes") or []):
        p = f"venue.routes[{i}]"
        if not isinstance(r, dict):
            errors.append(f"{p} 는 {{title, steps}} 형태여야 합니다")
            continue
        if r.get("icon") and r.get("icon") not in ("plane", "subway", "bus", "taxi", "walk", "pin"):
            warnings.append(f"{p}.icon 은 plane, subway, bus, taxi, walk, pin 중 하나를 권장합니다 → {r.get('icon')!r}")
        check_bilingual(f"{p}.title", r.get("title"), errors, warnings, required=True)
        for sub_k in ("subtitle", "note", "source_label"):
            if sub_k in r:
                check_bilingual(f"{p}.{sub_k}", r.get(sub_k), errors, warnings)
        if isinstance(r.get("card"), dict):
            for ck in ("label", "text"):
                if ck in r["card"]:
                    check_bilingual(f"{p}.card.{ck}", r["card"].get(ck), errors, warnings)
        steps = r.get("steps")
        if not isinstance(steps, list) or not steps:
            errors.append(f"{p}.steps 는 한/영 문장의 목록이어야 합니다")
        else:
            for j, st in enumerate(steps):
                check_bilingual(f"{p}.steps[{j}]", st, errors, warnings, required=True)
        check_url(f"{p}.source", r.get("source"), warnings)
    cm = venue.get("campus_map")
    if isinstance(cm, dict):
        check_url("venue.campus_map.src", cm.get("src"), warnings)
        if "caption" in cm:
            check_bilingual("venue.campus_map.caption", cm.get("caption"), errors, warnings)
        for li_idx, lg in enumerate(cm.get("legend") or []):
            if isinstance(lg, dict) and "label" in lg:
                check_bilingual(f"venue.campus_map.legend[{li_idx}].label", lg.get("label"), errors, warnings)
    for i, sp in enumerate(data.get("sponsors") or []):
        if isinstance(sp, dict):
            check_url(f"sponsors[{i}].logo", sp.get("logo"), warnings)
            check_url(f"sponsors[{i}].url", sp.get("url"), warnings)

    for i, day in enumerate(data.get("program") or []):
        check_iso(f"program[{i}].date", day.get("date"), errors, allow_empty=False)
        if "label" in day:
            check_bilingual(f"program[{i}].label", day.get("label"), errors, warnings)
        for j, it in enumerate(day.get("items") or []):
            p = f"program[{i}].items[{j}]"
            check_bilingual(f"{p}.title", it.get("title"), errors, warnings, required=True)
            for opt_bi in ("track", "room"):
                if isinstance(it.get(opt_bi), dict):
                    check_bilingual(f"{p}.{opt_bi}", it.get(opt_bi), errors, warnings)
            tm = it.get("time", "")
            if tm and not TIME.match(tm):
                warnings.append(f"{p}.time: 'HH:MM–HH:MM' 형식을 권장합니다 → {tm!r}")
            sid = it.get("speaker_id")
            if sid and sid not in speaker_ids:
                errors.append(f"{p}.speaker_id {sid!r} 에 해당하는 speakers[].id 가 없습니다")

    from academic_templates import ACADEMIC_TEMPLATE_IDS, LIFECYCLE_PHASES
    from archetypes import POSTER_ARCHETYPE_IDS, WEB_ARCHETYPE_IDS
    from preflight import HTTPS_PREFIX, PAPER_MM, is_admin_edit_url, is_http_url, is_spreadsheet_url
    from editorial_engine import EDITORIAL_STYLE_ID, validate_editorial_design
    from photo_pipeline import inspect_photo_governance
    from scene_engine import SCENE_STYLE_ID, validate_scene_design
    from web_design import NEW_WEB_STYLE_IDS, validate_registration_timezone, validate_web_design

    allowed_web_styles = [EDITORIAL_STYLE_ID, SCENE_STYLE_ID] + list(NEW_WEB_STYLE_IDS) + list(WEB_ARCHETYPE_IDS) + list(ACADEMIC_TEMPLATE_IDS)
    ws = data.get("web_style")
    if ws not in (None, "", "default") and ws not in allowed_web_styles:
        errors.append(f"web_style 은 default 또는 {', '.join(allowed_web_styles)} 중 하나여야 합니다 → {ws!r}")
    validate_web_design(data.get("web_design"), errors, warnings)
    validate_scene_design(data.get("scene_design"), errors, warnings)
    validate_editorial_design(data.get("editorial_design"), errors, warnings)
    pg = inspect_photo_governance(data, for_public_deploy=False)
    errors.extend(pg["errors"])
    warnings.extend(pg["warnings"])

    r = data.get("registration") or {}
    validate_registration_timezone(r, errors)
    check_iso("registration.deadline", r.get("deadline"), errors)
    check_url("registration.form_url", r.get("form_url"), warnings)
    if r.get("form_url") and is_spreadsheet_url(r.get("form_url")):
        errors.append("registration.form_url 에 담당자용 응답 시트 주소(spreadsheets)가 들어 있습니다. 참가자용 설문 응답자 링크(viewform 또는 forms.gle)를 넣어 주세요")
    elif r.get("form_url") and is_admin_edit_url(r.get("form_url")):
        errors.append("registration.form_url 에 편집용(/edit) 관리자 주소가 들어 있습니다. 응답자용 공개 링크(viewform)로 바꾸세요")
    d1_cfg = r.get("d1") if isinstance(r.get("d1"), dict) else {}
    d1_enabled = bool(d1_cfg.get("enabled"))
    if d1_cfg:
        for forbidden_pw_key in ("password", "admin_password", "password_hash", "password_salt", "bootstrap_secret", "token"):
            if d1_cfg.get(forbidden_pw_key):
                errors.append(f"registration.d1.{forbidden_pw_key}: 학회 관리자 비밀번호나 인증 비밀값은 conference.json 에 저장할 수 없습니다(서버 개설 시 1회 전송 후 즉시 폐기됨)")
        d1_api = str(d1_cfg.get("api_base") or "").strip()
        if d1_api:
            is_local_dev = any(d1_api.startswith(pfx) for pfx in ("http://127.0.0.1", "http://localhost", "http://studio.localtest"))
            if not d1_api.startswith(HTTPS_PREFIX) and not is_local_dev:
                errors.append(f"registration.d1.api_base 는 보안 https:// Worker 주소여야 합니다 → {d1_api!r}")
            elif is_local_dev:
                warnings.append("registration.d1.api_base 가 내 PC 로컬 시험 서버(127.0.0.1)로 되어 있습니다. 실제 GitHub Pages 공개 전에는 기관 Cloudflare Worker 주소(https://...workers.dev)로 바꾸세요")
        elif d1_enabled:
            warnings.append("registration.d1.api_base(Cloudflare Worker 주소)가 아직 입력되지 않아 홈페이지 미리보기에서 '체험 모드'로 동작합니다. 실제 접수 전 Worker 주소를 연결하고 학회 공간을 개설하세요")
    if not r.get("form_url") and not r.get("endpoint") and not d1_enabled and r.get("status") != "not_required":
        warnings.append("registration.form_url 이 비어 있어 '사전등록 폼 준비 중'으로 표시됩니다")
    if r.get("status") not in (None, "", "auto", "open", "closed", "soon", "not_required", "extended"):
        errors.append("registration.status 는 auto/open/closed/soon/not_required/extended 중 하나여야 합니다")
    for ci, cat in enumerate(r.get("categories") or []):
        if not isinstance(cat, dict):
            errors.append(f"registration.categories[{ci}] 는 객체여야 합니다")
            continue
        if "label" in cat:
            check_bilingual(f"registration.categories[{ci}].label", cat.get("label"), errors, warnings)
        check_iso(f"registration.categories[{ci}].deadline", cat.get("deadline"), errors)
        check_iso(f"registration.categories[{ci}].extended_deadline", cat.get("extended_deadline"), errors)
        if cat.get("url"):
            check_url(f"registration.categories[{ci}].url", cat.get("url"), warnings)
            if is_spreadsheet_url(cat.get("url")):
                errors.append(f"registration.categories[{ci}].url 에 담당자용 응답 시트 주소(spreadsheets)가 들어 있습니다")
            elif is_admin_edit_url(cat.get("url")):
                errors.append(f"registration.categories[{ci}].url 에 편집용(/edit) 관리자 주소가 들어 있습니다")
        if cat.get("status") not in (None, "", "auto", "open", "extended", "soon", "closed", "tba"):
            errors.append(f"registration.categories[{ci}].status 값이 허용 범위를 벗어났습니다")
    lc = data.get("lifecycle")
    if lc not in (None, {}):
        if not isinstance(lc, dict):
            errors.append("lifecycle 은 객체여야 합니다")
        else:
            if lc.get("mode") not in (None, "", "auto", "manual"):
                errors.append("lifecycle.mode 는 auto 또는 manual 이어야 합니다")
            if lc.get("stage") not in (None, "") and lc.get("stage") not in LIFECYCLE_PHASES:
                errors.append(f"lifecycle.stage 는 {', '.join(LIFECYCLE_PHASES)} 중 하나여야 합니다")
            if lc.get("simulated_today"):
                check_iso("lifecycle.simulated_today", lc.get("simulated_today"), errors)

    # 홈페이지 안 등록 양식 (구글 시트 + Apps Script)
    endpoint = r.get("endpoint") or ""
    options = r.get("attendance_options") or []
    if endpoint:
        if not str(endpoint).startswith(HTTPS_PREFIX):
            errors.append(f"registration.endpoint 는 보안 웹 주소여야 합니다 → {endpoint!r}")
        elif "script.google.com" not in endpoint or not endpoint.rstrip("/").endswith("/exec"):
            warnings.append("registration.endpoint 가 Apps Script 웹 앱 주소(…/exec) 모양이 아닙니다. 배포 화면의 '웹 앱 URL'을 그대로 붙여 넣었는지 확인하세요")
        if not options:
            errors.append("registration.endpoint 를 쓰려면 registration.attendance_options 가 1개 이상 필요합니다")
        if not is_bilingual(r.get("privacy_notice")) or not ((r["privacy_notice"].get("ko") or "").strip() or (r["privacy_notice"].get("en") or "").strip()):
            errors.append("registration.endpoint 를 쓰려면 개인정보 수집·이용 안내문 registration.privacy_notice(ko/en)가 필요합니다")
        else:
            check_bilingual("registration.privacy_notice", r.get("privacy_notice"), errors, warnings)
        if data.get("participants_url"):
            warnings.append("registration.endpoint 가 있으면 참가자 명단은 endpoint 에서 읽으므로 participants_url 은 쓰이지 않습니다")
    elif options:
        warnings.append("registration.attendance_options 가 있지만 endpoint 가 비어 있어 등록 양식이 표시되지 않습니다 (Apps Script 배포 후 웹 앱 URL 을 넣으세요)")
    seen_opt = set()
    for i, o in enumerate(options):
        p = f"registration.attendance_options[{i}]"
        oid = o.get("id")
        if not oid or not re.match(r"^[a-z0-9][a-z0-9\-]*$", oid):
            errors.append(f"{p}.id 는 소문자·숫자·하이픈만 사용합니다 → {oid!r}")
        elif oid in seen_opt:
            errors.append(f"{p}.id {oid!r} 가 중복됩니다")
        else:
            seen_opt.add(oid)
        check_bilingual(f"{p}.label", o.get("label"), errors, warnings, required=True)
        if "note" in o:
            check_bilingual(f"{p}.note", o.get("note"), errors, warnings)
        days = o.get("days")
        if not isinstance(days, list) or not days:
            errors.append(f"{p}.days 는 참석일(YYYY-MM-DD) 목록이어야 합니다")
        else:
            for dv in days:
                check_iso(f"{p}.days", dv, errors, allow_empty=False)

    if not (data.get("contact") or []):
        warnings.append("contact 가 비어 있어 '문의처는 추후 공지' 로 표시됩니다")
    for i, c in enumerate(data.get("contact") or []):
        if c.get("email") and "@" not in c["email"]:
            errors.append(f"contact[{i}].email 형식이 이상합니다 → {c['email']!r}")

    check_iso("updated", data.get("updated"), errors)

    if data.get("email_protection") not in (None, "", "captcha", "none"):
        errors.append("email_protection 은 captcha 또는 none 이어야 합니다")
    enc_in_source = []
    for i, g in enumerate(data.get("committees") or []):
        for j, m in enumerate(g.get("members") or []):
            if m.get("email_enc"):
                enc_in_source.append(f"committees[{i}].members[{j}]")
    for i, s in enumerate(data.get("speakers") or []):
        if s.get("email_enc"):
            enc_in_source.append(f"speakers[{i}]")
    for i, c in enumerate(data.get("contact") or []):
        if c.get("email_enc"):
            enc_in_source.append(f"contact[{i}]")
    if enc_in_source:
        warnings.append("원본에는 평문 email 을 적으세요(난독화는 build.py 가 합니다). email_enc 가 있는 곳: " + ", ".join(enc_in_source))

    # 테마(배색) — 프리셋 id, CSS 변수 객체, 또는 둘의 조합
    _vars, t_err, t_warn = resolve_theme(data.get("theme"))
    errors.extend(t_err)
    warnings.extend(t_warn)

    # 기관 로고 (선택) — 파일은 사용 권한이 있는 것만. 이 템플릿은 어떤 기관의 로고도 포함하지 않는다.
    logo = data.get("logo")
    if logo not in (None, "", {}):
        if not isinstance(logo, dict):
            errors.append("logo 는 {\"src\": \"assets/logo.svg\", \"alt\": {\"ko\": ..., \"en\": ...}} 형태여야 합니다")
        else:
            src = logo.get("src") or ""
            if src:
                check_url("logo.src", src, warnings)
                if not (isinstance(logo.get("alt"), dict) and (logo["alt"].get("ko") or logo["alt"].get("en"))):
                    warnings.append("logo.alt(기관명 등 대체 텍스트)가 비어 있습니다. 화면 낭독기 사용자를 위해 채우세요")

    # 홈페이지 주소 (포스터 QR 코드에 쓰임)
    su = data.get("site_url")
    if su and not is_http_url(su):
        errors.append(f"site_url 은 웹 주소여야 합니다 → {su!r}")
    elif su and is_admin_edit_url(su):
        errors.append(f"site_url 에 편집용(/edit) 관리자 주소가 들어 있습니다 → {su!r}")

    # 공개 자산 정책(초상권 명시 동의·과거 미입력 재확인·거부 사진 타 필드 중복 참조 충돌·상위 경로) 검사
    from preflight import inspect_public_asset_policy
    asset_policy = inspect_public_asset_policy(data)
    errors.extend(asset_policy["errors"])
    warnings.extend(asset_policy["warnings"])

    # 연사 사진·구분 (포스터에서 사용)
    for i, s in enumerate(data.get("speakers") or []):
        if s.get("photo"):
            check_url(f"speakers[{i}].photo", s.get("photo"), warnings)
        if "group" in s:
            check_bilingual(f"speakers[{i}].group", s.get("group"), errors, warnings)

    # 포스터 설정 (scripts/make_poster.py)
    valid_poster_layouts = (None, "", "auto", "editorial", "scene", "program", "speakers", "lecture", "photo", "classic") + tuple(POSTER_ARCHETYPE_IDS)
    poster = data.get("poster")
    if poster not in (None, {}):
        if not isinstance(poster, dict):
            errors.append("poster 는 객체여야 합니다")
        else:
            if poster.get("layout") not in valid_poster_layouts:
                errors.append("poster.layout 은 허용된 배치 이름 중 하나여야 합니다")
            if str(poster.get("size") or "A2").upper() not in PAPER_MM:
                errors.append(f"poster.size 는 {', '.join(PAPER_MM)} 중 하나입니다")
            if poster.get("lang") not in (None, "", "ko", "en", "both"):
                errors.append("poster.lang 은 ko, en, both 중 하나입니다")
            if poster.get("bleed_mm") not in (None, "", 0, 3, "0", "3"):
                errors.append("poster.bleed_mm 은 0 또는 3 이어야 합니다")
            if poster.get("overflow_mode") not in (None, "", "hold", "curated_with_full_qr"):
                errors.append("poster.overflow_mode 는 hold 또는 curated_with_full_qr 이어야 합니다")
            for k in ("headline", "kicker", "note"):
                if k in poster:
                    check_bilingual(f"poster.{k}", poster.get(k), errors, warnings)
            for j, cr in enumerate(poster.get("credits") or []):
                if isinstance(cr, dict):
                    for ck in ("label", "text"):
                        if ck in cr:
                            check_bilingual(f"poster.credits[{j}].{ck}", cr.get(ck), errors, warnings)
            for j, hl in enumerate(poster.get("highlights") or []):
                check_bilingual(f"poster.highlights[{j}]", hl, errors, warnings)
            if poster.get("image"):
                check_url("poster.image", poster.get("image"), warnings)
            if poster.get("url"):
                if not is_http_url(poster["url"]):
                    errors.append("poster.url 은 웹 주소여야 합니다")
                elif is_admin_edit_url(poster["url"]):
                    errors.append("poster.url 에 편집용(/edit) 관리자 주소가 들어 있습니다")
            if poster.get("registration_url"):
                if not is_http_url(poster["registration_url"]):
                    errors.append("poster.registration_url 은 웹 주소여야 합니다")
                elif is_admin_edit_url(poster["registration_url"]):
                    errors.append("poster.registration_url 에 편집용(/edit) 관리자 주소가 들어 있습니다")
            if poster.get("speaker_id") and poster["speaker_id"] not in {s.get("id") for s in data.get("speakers") or []}:
                errors.append(f"poster.speaker_id {poster['speaker_id']!r} 에 해당하는 speakers[].id 가 없습니다")
            if not (poster.get("url") or su):
                warnings.append("poster: 홈페이지 주소(site_url 또는 poster.url)가 없어 포스터에 QR 코드가 들어가지 않습니다")

    from editorial_engine import validate_motion_config
    from signage_preflight import validate_signage_config
    validate_motion_config(data.get("motion"), errors, warnings)
    validate_signage_config(data.get("signage"), errors, warnings)

    for todo in data.get("_todo") or []:
        warnings.append(f"[확인 필요] {todo}")

    return errors, warnings


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    path = Path(argv[1])
    if path.is_dir():
        path = path / "conference.json"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        print(f"ERROR: 파일이 없습니다: {path}")
        return 1
    except json.JSONDecodeError as e:
        print(f"ERROR: JSON 문법 오류 ({path}) — {e.lineno}행 {e.colno}열: {e.msg}")
        return 1

    errors, warnings = validate(data)
    for w in warnings:
        print(f"WARN  {w}")
    for e in errors:
        print(f"ERROR {e}")
    print(f"\n검사 완료: 오류 {len(errors)}건, 경고 {len(warnings)}건 — {path}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
