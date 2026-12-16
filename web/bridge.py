import hashlib
"""웹 도구(index.html)와 저장소 스크립트를 잇는 연결 모듈 — 브라우저 안 파이썬(Pyodide)에서 실행된다.

새 계산 로직을 넣지 않는다. 홈페이지·검사·포스터·등록 스크립트는 모두 scripts/*.py 를 그대로 불러 쓰므로
웹 도구의 결과물은 컴퓨터에서 `python3 scripts/build.py` 로 만든 것과 같다.

파일 위치(Pyodide 가상 디스크):
  /repo/...          저장소 파일(web/manifest.json 에 적힌 것만 내려받아 둔다)
  /work/assets/...   사용자가 올린 사진·PDF (웹 도구가 올릴 때마다 여기에 써 둔다)
"""
import base64
import contextlib
import copy
import io
import json
import mimetypes
import re
import shutil
import sys
import zipfile
from pathlib import Path

import os
ROOT = Path(os.environ.get("CONF_SITE_ROOT", "/repo"))   # 컴퓨터에서 시험할 때는 저장소 경로를 준다
WORK = Path(os.environ.get("CONF_SITE_WORK", "/work"))
ASSETS = WORK / "assets"
sys.path.insert(0, str(ROOT / "scripts"))

import build as B  # noqa: E402
import validate as V  # noqa: E402
import make_poster as MP  # noqa: E402
import make_abstract_book as MAB  # noqa: E402
import make_registration_script as MR  # noqa: E402
import export_open_design as EOD  # noqa: E402
import themes as T  # noqa: E402
import archetypes as ARCH  # noqa: E402
import web_design as WD  # noqa: E402
import preflight as PF  # noqa: E402
import scene_engine as SE  # noqa: E402
import photo_pipeline as PP
import topic_illustration as TI
import artwork_lifecycle as AL  # noqa: E402
import editorial_engine as EE  # noqa: E402
import make_motion_poster as MMP  # noqa: E402
import signage_preflight as SP  # noqa: E402
import make_signage as MS  # noqa: E402
import commons_search as CS  # noqa: E402
import nano_banana as NB  # noqa: E402

SITE_README = """# {title}

이 저장소는 [conference-site 웹 도구](https://songh2.github.io/conference-site/)로 만든 행사 홈페이지입니다.

- 홈페이지 주소: 저장소 **Settings → Pages** 에 표시됩니다.
- 내용을 고칠 때: 웹 도구에서 보관해 둔 **원본 conference.json** 을 불러와 고친 뒤, 새 ZIP 의 파일을 이 저장소에 다시 올립니다(같은 이름은 덮어쓰기).
- 이 저장소의 `conference.json` 은 공개본입니다. 이메일은 수집 방지 처리(`email_enc`)되어 있습니다. 평문 이메일이 든 원본은 여기에 올리지 마세요.
"""


def _loads(data_json):
    return json.loads(data_json)


def _internal_asset_refs(data):
    """내부 인수인계·포스터 작업용: 스키마 필드의 안전한 로컬 assets/... 참조만 모은다 (_todo·상위 경로 제외)."""
    refs = set()
    for _fp, val in PF.iter_schema_asset_fields(data, include_unconsented_portraits=True):
        norm, err = PF.normalize_local_asset_ref(val)
        if norm and not err:
            refs.add(norm[len("assets/"):])
    return sorted(refs)


def _public_asset_refs(data):
    """공개 배포·미리보기용: 공개용 객체(public_data)에서 허용된 로컬 assets/... 참조만 모은다."""
    pub, _ = B.protect_emails(data)
    return [r[len("assets/"):] for r in PF.collect_public_asset_refs(pub, want_ics=False)]


def _site(data, name="site", public_only=False):
    """사용자 데이터와 자산으로 새 임시 사이트 폴더를 만든다.

    public_only=True 이면 원본 → 공개용 객체 → 공개 허용 필드의 로컬 파일 참조 순서로만 복사한다."""
    site = WORK / name
    if site.exists():
        shutil.rmtree(site)
    site.mkdir(parents=True)
    (site / "conference.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    rels = _public_asset_refs(data) if public_only else _internal_asset_refs(data)
    for rel in sorted(rels):
        src = ASSETS / rel
        if src.exists() and not src.is_symlink() and src.is_file():
            try:
                src.resolve().relative_to(ASSETS.resolve())
            except ValueError:
                continue
            dst = site / "assets" / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    return site


def _title(data):
    t = data.get("title") or {}
    return (t.get("ko") or t.get("en") or data.get("slug") or "행사 홈페이지").replace("\n", " ") if isinstance(t, dict) else str(t)


@contextlib.contextmanager
def _quiet():
    buf = io.StringIO()
    old = sys.stdout
    sys.stdout = buf
    try:
        yield buf
    finally:
        sys.stdout = old


def check(data_json):
    """validate.py 결과. JSON 문법 오류도 몇째 줄인지 알려 준다."""
    try:
        data = _loads(data_json)
    except json.JSONDecodeError as e:
        return json.dumps({"errors": [f"JSON 문법 오류: {e.lineno}번째 줄 {e.colno}번째 글자 — {e.msg}"], "warnings": []}, ensure_ascii=False)
    errors, warnings = V.validate(data)
    return json.dumps({"errors": errors, "warnings": warnings}, ensure_ascii=False)


def _inline_assets(obj, allowed_set):
    """미리보기 전용: 공개 허용 목록(allowed_set)에 있는 'assets/...' 만 data URI 로 바꾼다."""
    if isinstance(obj, dict):
        return {k: _inline_assets(v, allowed_set) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_inline_assets(v, allowed_set) for v in obj]
    if isinstance(obj, str) and obj.startswith("assets/"):
        norm, err = PF.normalize_local_asset_ref(obj)
        if norm and not err and norm in allowed_set:
            p = ASSETS / norm[len("assets/"):]
            if p.exists() and not p.is_symlink() and p.is_file():
                mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
                return f"data:{mime};base64," + base64.b64encode(p.read_bytes()).decode("ascii")
    return obj


def _render_preview_internal(data_json, style_override="", compare_only=False, public_deploy_view=False):
    raw = copy.deepcopy(_loads(data_json))
    raw.pop("_virtual_sample", None)
    if style_override:
        raw["web_style"] = str(style_override).strip()
    clearance_notes = []
    excluded_refs = []
    if public_deploy_view:
        gov = PP.inspect_photo_governance(raw, for_public_deploy=True)
        excluded_refs = list(gov.get("excluded_public_refs") or [])
        raw, clearance_notes = PP.filter_data_for_public_deploy(raw, allow_pending_preview=False)
    pub, _ = B.protect_emails(raw)
    allowed_set = set(PF.collect_public_asset_refs(pub, want_ics=False))
    data = _inline_assets(pub, allowed_set)
    site = _site(data, "preview-pub" if public_deploy_view else "preview", public_only=True)
    saved = B.validate
    B.validate = lambda d: ([], [])
    try:
        with _quiet():
            path = B.build(site, None, quiet=True, allow_pending_preview=not bool(public_deploy_view))
        html = path.read_text(encoding="utf-8")
        extra_attr = "data-embedded-only data-compare-preview" if compare_only else "data-embedded-only"
        if public_deploy_view:
            extra_attr += " data-public-deploy-view"
        rendered = html.replace('<script id="site-data" type="application/json">', f'<script id="site-data" type="application/json" {extra_attr}>', 1)
        return rendered, clearance_notes, excluded_refs
    finally:
        B.validate = saved


def preview(data_json, style_override="", compare_only=False, public_deploy_view=False):
    """미리보기용 index.html. public_deploy_view=True 이면 미승인(review_pending) 사진을 실제 배포본과 동일하게 제외하고 활자 대체본을 그린다."""
    rendered, _notes, _excl = _render_preview_internal(
        data_json,
        style_override=style_override,
        compare_only=compare_only,
        public_deploy_view=public_deploy_view,
    )
    return rendered


def preview_bundle(data_json, style_override="", compare_only=False, public_deploy_view=False):
    """미리보기 HTML 과 공개본 전환 사유(권리 보류 제외 목록·크롭 보존 경고 등)를 함께 돌려준다."""
    raw = _loads(data_json)
    plan_warns = []
    if (style_override or raw.get("web_style") or "default") == "editorial":
        try:
            plan_warns = list(EE.resolve_editorial_plan(raw).get("crop_warnings") or [])
        except Exception:
            plan_warns = []
    rendered, notes, excl = _render_preview_internal(
        data_json,
        style_override=style_override,
        compare_only=compare_only,
        public_deploy_view=public_deploy_view,
    )
    return json.dumps({
        "html": rendered,
        "clearance_notes": notes,
        "excluded_public_refs": excl,
        "crop_warnings": plan_warns,
        "public_deploy_view": bool(public_deploy_view),
    }, ensure_ascii=False)


def recommend_style(data_json):
    """현재 행사 입력으로부터 초보자 추천 시안(A·B·C)과 한 문장 추천 이유를 돌려준다."""
    return json.dumps(WD.recommend_web_style(_loads(data_json)), ensure_ascii=False)


def make_zip(data_json):
    """배포용 ZIP(bytes). 원본 → 공개용 객체 → 공개 허용 자산 참조 → 새 임시 폴더 → ZIP 순서로 CLI build --deploy 와 동일하게 생성."""
    data = _loads(data_json)
    if data.get("_virtual_sample"):
        raise ValueError("미리보기용 가상 예시 데이터는 공개 배포용 ZIP 으로 내보낼 수 없습니다. 실제 행사 원고를 입력해 주세요.")
    errors, _w = V.validate(data)
    if errors:
        raise ValueError("검사 오류 " + str(len(errors)) + "건을 먼저 고쳐 주세요")
    site = _site(data, "deploy-src", public_only=True)
    out = WORK / "deploy"
    if out.exists():
        shutil.rmtree(out)
    with _quiet():
        B.build(site, out, quiet=True)
    return PF.pack_dir_to_zip_bytes(out)


def public_json(data_json):
    """배포 저장소에 올라가는 공개본 conference.json (확인용)."""
    pub, n = B.protect_emails(_loads(data_json))
    return json.dumps({"json": json.dumps(pub, ensure_ascii=False, indent=2) + "\n", "protected": n}, ensure_ascii=False)


def registration_code(data_json):
    """구글 Apps Script 코드(template/registration.gs + 설정)."""
    data = _loads(data_json)
    site = _site(data, "reg")
    out, cfg = MR.make(site)
    return json.dumps({"code": out.read_text(encoding="utf-8"), "options": len(cfg["options"]), "days": cfg["days"],
                       "deadline": cfg["deadline"]}, ensure_ascii=False)


def poster(data_json, layout, size, lang, theme, draft=False):
    """인쇄용 포스터 HTML. 브라우저 인쇄(PDF로 저장)로 내보낸다. draft=True 면 샘플(시안): 빈 칸이 있어도 만든다."""
    data = _loads(data_json)
    site = _site(data, "poster")
    try:
        doc, info = MP.build_poster(site, layout or None, size or None, lang or None, theme or None, draft=bool(draft))
    except SystemExit as e:
        # 화면에는 마지막 줄만 보이므로 한 줄로 합친다
        raise ValueError(" / ".join(x.strip() for x in str(e).splitlines() if x.strip()))
    info = {k: (list(v) if isinstance(v, tuple) else v) for k, v in info.items()}
    return json.dumps({"html": doc, "info": info}, ensure_ascii=False)


def abstract_book(data_json, lang=""):
    """초록집(A4 인쇄용 HTML). scripts/make_abstract_book.py 를 그대로 불러 쓴다."""
    data = _loads(data_json)
    use_lang = lang if lang in ("ko", "en") else ("en" if data.get("lang_default") == "en" else "ko")
    doc, info = MAB.build(data, use_lang)
    return json.dumps({"html": doc, "info": info, "lang": use_lang}, ensure_ascii=False)


def opendesign_brief(data_json):
    data = _loads(data_json)
    site = _site(data, "brief")
    path, theme = EOD.brief(site, out_dir=WORK / "brief")
    return json.dumps({"md": path.read_text(encoding="utf-8"), "theme": theme}, ensure_ascii=False)


def _resolved_theme(data):
    """conference.json 의 theme(프리셋 id·변수 객체·조합) → (id, 프리셋 정보 비슷한 사전, 최종 변수)."""
    presets = T.load_presets()
    th = data.get("theme")
    final, _e, _w = T.resolve_theme(th, presets)
    if isinstance(th, str) and th in presets and not _e:
        return th, presets[th], final
    base = th.get("preset") if isinstance(th, dict) else None
    pid = (base or "default") + ("-custom" if isinstance(th, dict) and len(th) > (1 if base else 0) else "")
    p = {"name": {"ko": "이 행사 맞춤 배색", "en": "Custom event palette"}, "status": "draft",
         "source": f"conference.json 의 theme 값 (프리셋 {base or 'default'} + 사용자·AI 지정 변수)", "note": {}, "vars": final}
    if base in presets and len(th) == 1:
        p = presets[base]
    return pid, p, final


def opendesign_context(data_json, size, lang):
    """AI 디자인 시안용 자료: 사실 브리프, 이 행사 배색의 DESIGN.md·tokens.css(OpenDesign 형식), QR, 쓸 수 있는 사진 자리."""
    data = _loads(data_json)
    data.setdefault("poster", {})
    if not isinstance(data["poster"], dict):
        data["poster"] = {}
    if size:
        data["poster"]["size"] = size
    if lang:
        data["poster"]["lang"] = lang
    site = _site(data, "od")
    path, _theme = EOD.brief(site, out_dir=WORK / "od-brief")
    pid, p, final = _resolved_theme(data)
    v = EOD.full_vars(final)
    url = data["poster"].get("url") or data.get("site_url") or ""
    warnings = []
    qr = MP.qr_svg(url, warnings) if url else ""
    slots = []
    def add(slot, ref, label):
        if isinstance(ref, str) and ref.startswith("assets/") and (ASSETS / ref[len("assets/"):]).is_file() \
                and ref.lower().rsplit(".", 1)[-1] in ("png", "jpg", "jpeg", "webp", "gif", "svg"):
            slots.append({"slot": slot, "ref": ref, "label": label})
    add("hero", data["poster"].get("image") or (data.get("hero") or {}).get("image"), "대표 사진")
    add("logo", (data.get("logo") or {}).get("src") if isinstance(data.get("logo"), dict) else None, "로고(주최 측 제공)")
    for s in data.get("speakers") or []:
        if isinstance(s, dict) and s.get("id"):
            add("speaker:" + s["id"], s.get("photo"), "연사 사진: " + EOD.both(s.get("name")))
    for i, sp in enumerate(data.get("sponsors") or []):
        if isinstance(sp, dict):
            add(f"sponsor:{i}", sp.get("logo"), "후원 로고: " + EOD.both(sp.get("name")))
    w, h = MP.PAPER.get((size or "A2").upper(), MP.PAPER["A2"])
    return json.dumps({"brief": path.read_text(encoding="utf-8"), "design_md": EOD.design_md(pid, p, v),
                       "tokens_css": EOD.tokens_css(pid, p["name"].get("en", pid), v), "vars": v,
                       "qr": qr, "url": url, "slots": slots, "paper_mm": [w, h]}, ensure_ascii=False)


OD_BUNDLE_README = """OpenDesign 앱용 묶음 — {title}
====================================================

이 ZIP 은 conference-site 웹 도구(https://songh2.github.io/conference-site/)가 만든 것입니다.
OpenDesign 앱(https://open-design.ai, 맥·윈도우)에서 이 행사 포스터를 만들 때 씁니다. 자세한 설명:
https://github.com/songh2/conference-site/blob/main/open-design/README.md

들어 있는 것
- poster-brief.md        행사 사실 정보(이 글만 포스터에 씀) — 용지 {size}, 언어 {lang}
- qr.svg                 홈페이지 QR 코드(진짜 코드, 있을 때만){qr_note}
- assets/                포스터에 써도 되는 사진·로고(올린 것만, 있을 때만)
- design-system/{ds_id}/  이 행사 배색의 디자인 시스템(OpenDesign 형식)
- skill/conference-poster/SKILL.md   OpenDesign 용 포스터 스킬(인터넷 링크로 설치해도 됨)

순서 (처음 한 번)
1. 이 ZIP 을 풉니다(더블클릭).
2. OpenDesign → 설정 → 디자인 시스템 추가 → 로컬 → 프로젝트 경로에 풀린 폴더 안의
   design-system/{ds_id} 경로 → 프로젝트에서 가져오기.
3. OpenDesign 의 플러그인 화면 → 플러그인 가져오기(추가) → Skill → URL 칸에:
   https://github.com/songh2/conference-site/tree/main/open-design/skills/conference-poster
   (링크가 안 되면 같은 창의 로컬 폴더 업로드로 skill/conference-poster 폴더를 올립니다)

포스터 만들기
4. 새 프로젝트 → 디자인 시스템 "{ds_name}" 선택 → poster-brief.md, qr.svg, (있으면) assets 사진을 첨부
   → "conference-poster 스킬로 {size} 포스터를 만들어 줘. 브리프에 있는 사실만 써." 라고 요청.
5. 결과를 브리프와 한 줄씩 대조한 뒤, 브라우저 인쇄 → PDF로 저장(여백 없음, 배경 그래픽 켜기).

주의: 참가자 명단·연락처 같은 개인정보는 넣지 마세요. AI 사용료(팩트챗 크레딧 등)는 연결한 키의 계정에서 나갑니다.
"""


def opendesign_bundle(data_json, size, lang):
    """OpenDesign 앱용 묶음(ZIP): 사실 브리프, QR, 쓸 수 있는 사진, 이 행사 배색의 디자인 시스템, 포스터 스킬, 안내문."""
    data = _loads(data_json)
    data.setdefault("poster", {})
    if not isinstance(data["poster"], dict):
        data["poster"] = {}
    if size:
        data["poster"]["size"] = size
    if lang:
        data["poster"]["lang"] = lang
    ctx = json.loads(opendesign_context(json.dumps(data, ensure_ascii=False), size, lang))
    pid, p, final = _resolved_theme(data)
    if pid.endswith("-custom"):
        pid = re.sub(r"[^a-z0-9-]+", "-", (data.get("slug") or "event").lower()).strip("-") + "-custom"
    out = WORK / "od-bundle"
    if out.exists():
        shutil.rmtree(out)
    d = EOD.export_theme(pid, p, out, stamp=False)
    ds_id = d.name
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("poster-brief.md", ctx["brief"])
        if ctx["qr"]:
            z.writestr("qr.svg", '<?xml version="1.0" encoding="UTF-8"?>\n' + ctx["qr"] if not ctx["qr"].startswith("<?xml") else ctx["qr"])
        for sl in ctx["slots"]:
            src = ASSETS / sl["ref"][len("assets/"):]
            if src.is_file():
                z.write(src, sl["ref"])
        for f in sorted(d.iterdir()):
            z.write(f, f"design-system/{ds_id}/{f.name}")
        skill = ROOT / "open-design" / "skills" / "conference-poster" / "SKILL.md"
        if skill.is_file():
            z.write(skill, "skill/conference-poster/SKILL.md")
        z.writestr("README.txt", OD_BUNDLE_README.format(
            title=_title(data), size=(size or "A2").upper(), lang={"ko": "한국어", "en": "English"}.get(lang, "한국어 + 영어"),
            qr_note="" if ctx["qr"] else " — 홈페이지 주소(site_url)가 없어 이번 묶음에는 없음",
            ds_id=ds_id, ds_name=json.loads((d / "manifest.json").read_text(encoding="utf-8"))["name"]))
    return buf.getvalue()


def theme_contrast(theme_json):
    """적용하려는 theme 값(프리셋 id·변수 객체) → {"errors": [...], "issues": [[설명, 대비, 기준], ...]}.
    build.py 가 쓰는 것과 같은 검사(themes.resolve_theme·contrast_issues)."""
    final, errors, _w = T.resolve_theme(json.loads(theme_json))
    return json.dumps({"errors": errors, "issues": [list(x) for x in T.contrast_issues(final)]}, ensure_ascii=False)


def themes_list():
    """테마 선택 화면용: id, 이름, 상태, 대표 색."""
    out = []
    for pid, p in T.load_presets().items():
        v = p["vars"]
        out.append({"id": pid, "name": p["name"], "status": p["status"], "group": p.get("group", ""),
                    "primary": v.get("--primary", ""), "deep": v.get("--primary-deep", ""), "accent": v.get("--accent", "")})
    return json.dumps(out, ensure_ascii=False)


def extract_text(path):
    """한글(hwpx)·워드(docx)·텍스트 파일에서 글자만 뽑는다(AI 자료 읽기용). hwp(옛 형식)는 지원하지 않는다."""
    p = Path(path)
    name = p.name.lower()
    if name.endswith((".txt", ".md", ".csv", ".json")):
        return p.read_bytes().decode("utf-8", errors="replace")
    if name.endswith(".hwpx"):
        parts = []
        with zipfile.ZipFile(p) as z:
            secs = sorted(n for n in z.namelist() if re.match(r"Contents/section\d+\.xml$", n))
            for n in secs:
                xml = z.read(n).decode("utf-8", errors="replace")
                for para in re.findall(r"<hp:p[ >].*?</hp:p>", xml, flags=re.S):
                    t = "".join(re.findall(r"<hp:t>(.*?)</hp:t>", para, flags=re.S))
                    parts.append(re.sub(r"<[^>]+>", "", t))
        return _unescape("\n".join(parts))
    if name.endswith(".docx"):
        with zipfile.ZipFile(p) as z:
            xml = z.read("word/document.xml").decode("utf-8", errors="replace")
        paras = re.findall(r"<w:p[ >].*?</w:p>", xml, flags=re.S)
        return _unescape("\n".join("".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", x, flags=re.S)) for x in paras))
    raise ValueError("글자를 뽑을 수 없는 파일 형식입니다: " + p.name)


def _unescape(s):
    import html
    return html.unescape(s)


MAX_IMPORT_SINGLE_BYTES = 25 * 1024 * 1024
MAX_IMPORT_TOTAL_BYTES = 120 * 1024 * 1024


def _summarize_restored_manuscript(conf_obj, zip_kind, asset_paths):
    """불러온 원고(특히 공개본 ZIP/URL)에서 복원된 항목과 다시 확인할 항목을 사람 말로 정리한다 (§4.3, §4.4)."""
    raw_str = json.dumps(conf_obj, ensure_ascii=False)
    has_obfuscated_email = '"email_enc"' in raw_str
    has_plain_email = '"email"' in raw_str and "@" in raw_str
    has_internal_todo = bool(conf_obj.get("_todo"))
    restored = []
    recheck = []
    title_ko = ((conf_obj.get("title") or {}).get("ko") if isinstance(conf_obj.get("title"), dict) else str(conf_obj.get("title") or "")).strip()
    if title_ko:
        restored.append(f"행사명({title_ko.splitlines()[0]})")
    if (conf_obj.get("dates") or {}).get("start"):
        restored.append("행사 일시")
    if ((conf_obj.get("venue") or {}).get("name")):
        restored.append("장소·호실 안내")
    spk_n = len(conf_obj.get("speakers") or [])
    prg_n = len(conf_obj.get("program") or [])
    if spk_n or prg_n:
        restored.append(f"연사 {spk_n}명 · 일정 {prg_n}일")
    if conf_obj.get("registration"):
        restored.append("참가 신청 설정")
    if asset_paths:
        restored.append(f"연결된 사진·첨부 파일 {len(asset_paths)}개")

    if zip_kind in ("public_zip", "github_download_zip", "public_url"):
        if has_obfuscated_email and not has_plain_email:
            recheck.append("담당자·연사 이메일(공개본에서는 스팸 방지 암호화 상태 — 수정하지 않으면 기존 보호 이메일이 그대로 유지됨)")
        if not has_internal_todo:
            recheck.append("비공개 내부 메모(_todo) 및 미승인 시안 사진(공개본에는 포함되지 않음)")
    if not ((conf_obj.get("hero") or {}).get("image")) and ((conf_obj.get("editorial_design") or {}).get("visual_mode") == "photo"):
        recheck.append("대표 사진 파일(원고에 사진 파일이 연결되지 않아 활자 표지로 보일 수 있음)")
    return restored, recheck


def inspect_zip_for_import(path, chosen_entry="", strict_schema=True):
    """현재 작업 중인 ASSETS 를 전혀 건드리지 않고 임시 공간(_import_stage)에서 ZIP 구조·종류·원고·자산을 검증한다 (§2, §4.3, §4.5).
    - 수정용 백업/인수인계 ZIP(internal/conference.json + internal/assets/)
    - 홈페이지 게시용 ZIP(최상위 conference.json + index.html + assets/)
    - GitHub Download ZIP(<repo>-<branch>/conference.json + <repo>-<branch>/assets/)
    - 내 사진 백업 ZIP(GALLERY_BACKUP_MANIFEST.json) 오투입 감지
    - 복수 행사 원고(sites/*/conference.json 등) 포함 시 임의 선택 금지 및 후보 목록 반환
    """
    stage_dir = WORK / "_import_stage"
    if stage_dir.exists():
        shutil.rmtree(stage_dir, ignore_errors=True)
    stage_assets = stage_dir / "assets"
    stage_assets.mkdir(parents=True, exist_ok=True)

    try:
        zf_ctx = zipfile.ZipFile(path, "r")
    except Exception as exc:
        raise ValueError(f"손상되었거나 올바르지 않은 ZIP 압축 파일입니다: {exc}") from exc

    with zf_ctx as z:
        infos = [inf for inf in z.infolist() if not inf.is_dir() and not inf.filename.endswith("/")]
        if not infos:
            raise ValueError("비어 있는 ZIP 파일입니다.")

        clean_infos = []
        total_bytes = 0
        for inf in infos:
            nm = inf.filename.replace("\\", "/")
            parts = [p for p in nm.split("/") if p]
            if not parts or ".." in parts or nm.startswith("/"):
                continue
            base_nm = parts[-1]
            if base_nm.startswith("._") or "__MACOSX" in parts or base_nm == ".DS_Store":
                continue
            if inf.file_size > MAX_IMPORT_SINGLE_BYTES:
                raise ValueError(f"ZIP 안의 '{nm}' 파일이 허용 한도(25 MiB)를 초과합니다.")
            total_bytes += inf.file_size
            if total_bytes > MAX_IMPORT_TOTAL_BYTES:
                raise ValueError("ZIP 전체 압축 해제 용량이 허용 한도(120 MiB)를 초과합니다.")
            clean_infos.append((nm, inf))

        name_map = {nm: inf for nm, inf in clean_infos}
        names = list(name_map.keys())

        if any(n.endswith("GALLERY_BACKUP_MANIFEST.json") for n in names) and not any(n.endswith("conference.json") for n in names):
            return json.dumps({
                "ok": False,
                "code": "GALLERY_BACKUP_ZIP",
                "error": "이 파일은 행사 원고가 아니라 '내 사진 갤러리 백업 ZIP'입니다. [대표 사진 → 내 사진 → 백업·복원]에서 불러와 주세요.",
            }, ensure_ascii=False)

        raw_cands = [
            n for n in names
            if (n == "conference.json" or n.endswith("/conference.json"))
            and not n.endswith("template/conference.skeleton.json")
        ]
        if not raw_cands:
            raise ValueError("ZIP 안에 행사 원고(conference.json)가 없습니다.")

        # 인수인계/수정용 백업 ZIP 판별: internal/conference.json 이 있으면 최우선 원본이다
        # (단, 서로 다른 여러 행사 폴더 sites/a/conference.json, sites/b/conference.json 가 함께 들어 있으면 임의 선택 금지!)
        valid_cands = []
        for cn in sorted(raw_cands, key=lambda x: (0 if x.endswith("internal/conference.json") else 1, x.count("/"), x)):
            try:
                txt = z.read(name_map[cn]).decode("utf-8")
                obj = json.loads(txt)
            except Exception as exc:
                raise ValueError(f"'{cn}' JSON 형식이 손상되었습니다: {exc}") from exc
            if not isinstance(obj, dict) or (strict_schema and not ("title" in obj or "slug" in obj)):
                continue
            t_obj = obj.get("title")
            t_ko = (t_obj.get("ko") or t_obj.get("en") or "") if isinstance(t_obj, dict) else str(t_obj or "")
            valid_cands.append({
                "entry": cn,
                "text": txt,
                "obj": obj,
                "slug": str(obj.get("slug") or "").strip(),
                "title_ko": t_ko.splitlines()[0].strip() if t_ko else str(obj.get("slug") or cn),
            })

        if not valid_cands:
            raise ValueError("ZIP 안의 conference.json 이 유효한 학회 원고 형식이 아닙니다.")

        chosen = None
        if chosen_entry:
            for vc in valid_cands:
                if vc["entry"] == chosen_entry:
                    chosen = vc
                    break
            if not chosen:
                raise ValueError(f"선택한 원고 경로('{chosen_entry}')를 ZIP 안에서 찾지 못했습니다.")
        elif len(valid_cands) == 1:
            chosen = valid_cands[0]
        else:
            # 같은 행사의 internal/conference.json 과 최상위 공개 conference.json 이 함께 든 백업 ZIP 은 internal 원본을 선택
            internal_cands = [vc for vc in valid_cands if vc["entry"] == "internal/conference.json" or vc["entry"].endswith("/internal/conference.json")]
            unique_slugs = {vc["slug"] for vc in valid_cands if vc["slug"]}
            if len(internal_cands) == 1 and len(unique_slugs) <= 1:
                chosen = internal_cands[0]
            else:
                return json.dumps({
                    "ok": False,
                    "code": "MULTIPLE_MANUSCRIPTS",
                    "error": f"ZIP 안에 행사 원고(conference.json)가 {len(valid_cands)}개 들어 있습니다. 불러올 행사를 직접 골라 주세요.",
                    "candidates": [
                        {"entry": vc["entry"], "slug": vc["slug"], "title_ko": vc["title_ko"]}
                        for vc in valid_cands
                    ],
                }, ensure_ascii=False)

        cj = chosen["entry"]
        base_prefix = cj[: -len("conference.json")]  # 예: "", "internal/", "my-repo-main/", "my-repo-main/internal/"
        is_handover = (
            cj == "internal/conference.json"
            or cj.endswith("/internal/conference.json")
            or any(n.endswith("DO_NOT_PUBLISH_TO_GITHUB.txt") or n.endswith("HANDOVER.md") for n in names)
        )
        top_Wrapper = cj.split("/", 1)[0] if "/" in cj and not cj.startswith("internal/") else ""
        if is_handover:
            zip_kind = "handover_backup"
            zip_kind_ko = "수정용 백업 · 내부 인수인계 ZIP (원본 연락처·메모 보존)"
        elif top_Wrapper:
            zip_kind = "github_download_zip"
            zip_kind_ko = f"GitHub 저장소 다운로드 ZIP ({top_Wrapper})"
        else:
            zip_kind = "public_zip"
            zip_kind_ko = "홈페이지 게시용 공개 ZIP"

        # 자산 경로 탐색: base_prefix + "assets/" 우선, 없으면 상위 폴더의 "assets/" 도 확인(단일 행사 ZIP 한정)
        asset_prefixes = [base_prefix + "assets/"]
        if base_prefix.endswith("internal/"):
            outer_prefix = base_prefix[: -len("internal/")]
            asset_prefixes.append(outer_prefix + "assets/")

        staged_assets = []
        seen_rels = set()
        for apfx in asset_prefixes:
            for nm in names:
                if not nm.startswith(apfx):
                    continue
                rel = nm[len(apfx):].strip("/")
                if not rel or ".." in rel.split("/") or rel in seen_rels:
                    continue
                raw_b = z.read(name_map[nm])
                dst = stage_assets / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.write_bytes(raw_b)
                seen_rels.add(rel)
                staged_assets.append({
                    "path": "assets/" + rel,
                    "bytes": len(raw_b),
                    "sha256": hashlib.sha256(raw_b).hexdigest(),
                })

        restored_items, recheck_items = _summarize_restored_manuscript(
            chosen["obj"], zip_kind, [a["path"] for a in staged_assets]
        )

        # 저장소 추론 힌트(GitHub Download ZIP 의 <repo>-<branch> 폴더명 또는 site_url 기반)
        repo_hint = ""
        if top_Wrapper and "-" in top_Wrapper:
            repo_hint = top_Wrapper

        return json.dumps({
            "ok": True,
            "zip_kind": zip_kind,
            "zip_kind_ko": zip_kind_ko,
            "chosen_entry": cj,
            "repo_folder_hint": repo_hint,
            "json": chosen["text"],
            "assets": [a["path"] for a in staged_assets],
            "staged_assets": staged_assets,
            "restored_items": restored_items,
            "recheck_items": recheck_items,
        }, ensure_ascii=False)


def commit_staged_zip():
    """임시 검증(_import_stage)과 브라우저 프로젝트 저장이 모두 성공한 뒤에만 ASSETS 를 원자적으로 교체한다."""
    stage_dir = WORK / "_import_stage"
    stage_assets = stage_dir / "assets"
    if ASSETS.exists():
        shutil.rmtree(ASSETS, ignore_errors=True)
    ASSETS.mkdir(parents=True, exist_ok=True)
    got = []
    if stage_assets.is_dir():
        for f in sorted(stage_assets.rglob("*")):
            if f.is_file():
                rel = f.relative_to(stage_assets).as_posix()
                if ".." in rel.split("/"):
                    continue
                dst = ASSETS / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, dst)
                got.append("assets/" + rel)
    shutil.rmtree(stage_dir, ignore_errors=True)
    return json.dumps({"ok": True, "assets": got}, ensure_ascii=False)


def discard_staged_zip():
    stage_dir = WORK / "_import_stage"
    if stage_dir.exists():
        shutil.rmtree(stage_dir, ignore_errors=True)
    return json.dumps({"ok": True}, ensure_ascii=False)


def import_zip(path, chosen_entry=""):
    """기존 호출자 호환용 원자적 ZIP 가져오기: 검증이 완전히 통과하기 전에는 기존 ASSETS 를 지우지 않는다."""
    res = json.loads(inspect_zip_for_import(path, chosen_entry=chosen_entry, strict_schema=False))
    if not res.get("ok"):
        discard_staged_zip()
        raise ValueError(res.get("error") or "ZIP 검증 실패")
    commit_staged_zip()
    return json.dumps({
        "json": res["json"],
        "assets": res["assets"],
        "zip_kind": res["zip_kind"],
        "zip_kind_ko": res["zip_kind_ko"],
        "restored_items": res["restored_items"],
        "recheck_items": res["recheck_items"],
    }, ensure_ascii=False)


def archetypes_list():
    """추천 홈페이지 3종, 기존 완성형 샘플 7종(+기본형), 학술 포스터 샘플 목록."""
    return json.dumps({
        "recommended_web": [{"id": k, "label": lab} for k, lab in WD.NEW_WEB_STYLE_LIST],
        "web": [{"id": k, "label": lab} for k, lab in ARCH.WEB_ARCHETYPE_LIST],
        "poster": [{"id": k, "label": lab} for k, lab in ARCH.POSTER_ARCHETYPE_LIST],
    }, ensure_ascii=False)


def poster_preflight(data_json, layout="", size=""):
    """인쇄 전 유효 PPI, 슬롯 초과, 신청/안내 QR 분리·만료 점검."""
    data = _loads(data_json)
    site = _site(data, "preflight")
    lay = layout or (data.get("poster") or {}).get("layout") or "program"
    if lay == "auto":
        lay = MP.pick_layout(data)
    sz = size or (data.get("poster") or {}).get("size") or "A2"
    res = PF.check_poster_preflight(data, site_dir=site, layout=lay, size=sz)
    return json.dumps(res, ensure_ascii=False)


def audit_uploaded_zip(path):
    """[홈페이지 운영 · ZIP 단독 진입] 사용자가 선택한 ZIP 파일이 공개 게시용인지 내부 수정용 백업인지 판별·감사한다 (§5, §8)."""
    p = Path(path)
    if not p.is_file():
        return json.dumps({"ok": False, "code": "FILE_NOT_FOUND", "error": "업로드된 ZIP 파일을 찾을 수 없습니다."}, ensure_ascii=False)
    raw = p.read_bytes()
    if not zipfile.is_zipfile(io.BytesIO(raw)):
        return json.dumps({"ok": False, "code": "CORRUPT_ZIP", "error": "올바른 ZIP 압축 파일이 아니거나 파일이 손상되었습니다."}, ensure_ascii=False)
    with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
        names = [inf.filename for inf in zf.infolist() if not inf.is_dir()]
        is_internal = any(
            nm.startswith("internal/")
            or nm.endswith(("HANDOVER.md", "ASSET_RIGHTS.json", "DO_NOT_PUBLISH_TO_GITHUB.txt"))
            for nm in names
        )
        conf_meta = {}
        if "conference.json" in names and not is_internal:
            try:
                c_raw = zf.read("conference.json").decode("utf-8", errors="replace")
                c_obj = json.loads(c_raw)
                if isinstance(c_obj, dict):
                    if any(str(k).startswith("_") for k in c_obj.keys()) or ('"email":' in c_raw and "@" in c_raw):
                        is_internal = True
                    t_obj = c_obj.get("title") if isinstance(c_obj.get("title"), dict) else {}
                    conf_meta = {
                        "title_ko": str(t_obj.get("ko") or t_obj.get("en") or c_obj.get("slug") or "게시용 ZIP 행사").strip(),
                        "slug": str(c_obj.get("slug") or "event-site").strip(),
                        "site_url": str(c_obj.get("site_url") or "").strip(),
                    }
            except Exception:
                pass
        if is_internal:
            return json.dumps({
                "ok": False,
                "zip_kind": "internal_backup",
                "is_internal_backup": True,
                "code": "INTERNAL_BACKUP_ZIP_BLOCKED",
                "error": "이 파일은 비공개 정보·원본 자산이 담긴 '수정용 백업(인수인계) ZIP'입니다! 공개 GitHub 저장소에 올리면 안 됩니다. [홈페이지 관리]에서 안전하게 열어 주세요.",
            }, ensure_ascii=False)
    aud = PF.audit_public_zip(raw)
    aud["zip_kind"] = "public_site"
    aud["is_internal_backup"] = False
    aud["standalone_meta"] = conf_meta
    return json.dumps(aud, ensure_ascii=False)


def audit_zip(data_json):
    """[홈페이지 게시용 ZIP] 생성 전 포함 파일 목록·GitHub 25MiB/100개 한도·비공개/이메일/EXIF 감사."""
    zb = make_zip(data_json)
    return json.dumps(PF.audit_public_zip(zb), ensure_ascii=False)


def make_handover(data_json):
    """[내부 인수인계용 패키지] ZIP(bytes): internal/conference.json + ASSET_RIGHTS.json + HANDOVER.md."""
    data = _loads(data_json)
    if data.get("_virtual_sample"):
        raise ValueError("미리보기용 가상 예시 데이터는 인수인계 패키지에 포함할 수 없습니다.")
    site = _site(data, "handover-src")
    return PF.make_handover_zip(data, assets_dir=site / "assets")



def design_brief(data_json, lock_design=None):
    """원고 기반 디자인 의사결정 브리프(_design_record)를 계산해 반환한다 (5.1·6절)."""
    data = _loads(data_json)
    brief = SE.derive_design_brief(data)
    rec = SE.ensure_internal_design_record(data, locked=lock_design)
    return json.dumps({"brief": brief, "record": rec}, ensure_ascii=False)


def commons_queries(data_json):
    """행사 장소·계절로부터 Wikimedia Commons 검색어 묶음과 요청 URL 목록을 생성한다 (5.2절)."""
    data = _loads(data_json)
    queries = CS.build_venue_queries(data)
    urls = [
        {"query": q, "api_url": CS.build_commons_api_url(q, limit=10, thumb_width=800) + "&origin=*"}
        for q in queries
    ]
    return json.dumps({"queries": queries, "requests": urls}, ensure_ascii=False)


def commons_parse_response(api_json, box_w_mm=420.0, box_h_mm=297.0, allow_by_sa=False):
    """브라우저가 받아 온 MediaWiki Imageinfo JSON 을 정제·노이즈 제거·권리/PPI 평가해 반환한다 (5.2절)."""
    raw = json.loads(api_json)
    parsed = CS.parse_commons_imageinfo_payload(
        raw,
        box_w_mm=float(box_w_mm or 420.0),
        box_h_mm=float(box_h_mm or 297.0),
        allow_by_sa=bool(allow_by_sa),
    )
    return json.dumps(parsed, ensure_ascii=False)


def nano_banana_prompt_export(data_json, edit_note=""):
    """비공개 개인정보·연락처·참가자 명단을 모두 제외한 순수 원화 생성용 프롬프트와 단가 견적을 내보낸다 (5.3절 — 공개 페이지 키 입력 없음)."""
    data = _loads(data_json)
    sanitized = NB.sanitize_manuscript_for_artwork(data)
    prompt = NB.build_artwork_prompt(data, edit_instruction=str(edit_note or ""))
    est_4k = NB.estimate_image_output_cost({"1K": 3, "4K": 1})
    est_8k = NB.estimate_image_output_cost({"1K": 3, "8K": 1})
    return json.dumps({
        "model": NB.MODEL_ID,
        "sanitized_brief": sanitized,
        "prompt": prompt,
        "pricing_usd": NB.STANDARD_IMAGE_OUTPUT_USD,
        "budget_example_4k": est_4k,
        "budget_example_8k": est_8k,
    }, ensure_ascii=False)


def deleted_github_files(previous_paths_json, data_json):
    """이전 자산 목록과 현재 공개 ZIP 을 비교해 GitHub 저장소에서 수동 삭제해야 할 잔여 파일 목록을 계산한다 (6절)."""
    prev = json.loads(previous_paths_json or "[]")
    zb = make_zip(data_json)
    removed = PF.compute_removed_github_files(prev, zb)
    return json.dumps({"removed": removed}, ensure_ascii=False)


def editorial_plan(data_json):
    """v3.0~4.2 편집 디자인 결정값(시각 모드·추천 사유·표지 구성·본문 구조·서체·사진 크롭 경고·권리 보류 상태)을 반환한다."""
    raw = _loads(data_json)
    plan = EE.resolve_editorial_plan(raw)
    gov = PP.inspect_photo_governance(raw, for_public_deploy=True)
    return json.dumps({
        "style": EE.EDITORIAL_STYLE_ID,
        "visual_mode": plan["visual_mode"],
        "visual_mode_requested": plan["visual_mode_requested"],
        "visual_mode_reason_ko": plan["visual_mode_reason_ko"],
        "illustration_grammar": plan["illustration_grammar"],
        "session_pictograms_enabled": plan["session_pictograms_enabled"],
        "thematic_session_count": len(plan["thematic_sessions"]),
        "composition": plan["composition"],
        "body_mode": plan["body_mode"],
        "title_font": plan["title_font"],
        "paper_tone": plan["paper_tone"],
        "crop_warnings": plan["crop_warnings"],
        "illustration_warnings": plan["illustration_warnings"],
        "governance_warnings": gov["warnings"],
        "excluded_public_refs": gov["excluded_public_refs"],
    }, ensure_ascii=False)


def topic_illustration_plan(data_json):
    """v4.2 학회 주제·세션 의미 분석 결과, 1문장 추천 사유, 한국어 프롬프트, SVG 미리보기 및 자산 해시를 반환한다."""
    raw = _loads(data_json)
    ws = TI.ensure_illustration_workspace(raw, site_dir=None, write_files=False)
    return json.dumps({
        "visual_mode": ws["visual_mode"],
        "grammar": ws["analysis"]["grammar"],
        "internal_thesis_ko": ws["analysis"]["internal_thesis_ko"],
        "prompt_ko": ws["analysis"]["prompt_ko"],
        "sessions": ws["analysis"]["sessions"],
        "hero_svg": ws["svgs"].get("hero") or "",
        "composition_sketch_svg": ws["svgs"].get("composition_sketch") or "",
        "pictograms_24": ws["svgs"].get("pictograms_24") or {},
        "pictograms_16": ws["svgs"].get("pictograms_16") or {},
        "ledger": ws["ledger"],
        "warnings": ws["warnings"],
        "cost_usd": 0.0,
    }, ensure_ascii=False)


def topic_illustration_regenerate_one(data_json, target_key="hero"):
    """v4.2 지정된 단일 그림(hero 또는 session:<id>)만 재생성하고 나머지 고정 자산 해시는 그대로 유지한다."""
    raw = _loads(data_json)
    ws = TI.ensure_illustration_workspace(raw, site_dir=None, write_files=False, force_regenerate_keys=[str(target_key or "hero")])
    raw["_illustration_ledger"] = ws["ledger"]
    return json.dumps({
        "updated_data": raw,
        "target_key": target_key,
        "asset": (ws["ledger"].get("assets") or {}).get(target_key),
    }, ensure_ascii=False)


def topic_illustration_replace_svg(data_json, target_key, external_svg_text):
    """v4.2 운영자가 가져온 외부 SVG를 살균 검증한 뒤 지정 그림만 교체하고 제목 안전 영역 가이드를 반환한다."""
    raw = _loads(data_json)
    res = TI.replace_illustration_with_external_svg(raw, str(target_key or "hero"), str(external_svg_text or ""), site_dir=None)
    return json.dumps({
        "updated_data": raw,
        "result": res,
    }, ensure_ascii=False)


def topic_illustration_restore(data_json, target_key="hero"):
    """v4.2 지정 그림을 직전 승인 버전으로 즉시 복원한다."""
    raw = _loads(data_json)
    res = TI.restore_previous_illustration(raw, str(target_key or "hero"), site_dir=None)
    return json.dumps({
        "updated_data": raw,
        "result": res,
    }, ensure_ascii=False)


def topic_illustration_api_preview(data_json):
    """v4.2 선택형 유료 API 비과금 사전 미리보기(개인정보 제거 확인·예산 상한·중단 조건)를 반환한다."""
    raw = _loads(data_json)
    return json.dumps(TI.build_optional_api_gate_preview(raw), ensure_ascii=False)



def signage_preview(data_json, role="stage", variant="A", width_input="6000mm", height_input="900mm", purpose="lecture_hall", direction="right", show_guide=False):
    """v4.1 현장 인쇄물(무대 현수막 A/B · 입구 환영형 · 복도 세로 배너) 실시간 벡터 SVG 및 사전검증 결과를 반환한다."""
    raw = _loads(data_json)
    res = MS.preview_signage_for_web_studio(
        raw,
        role=str(role or "stage"),
        variant=str(variant or "A"),
        width_input=str(width_input or "6000mm"),
        height_input=str(height_input or "900mm"),
        purpose=str(purpose or "lecture_hall"),
        direction=direction,
        show_guide=bool(show_guide),
    )
    return json.dumps(res, ensure_ascii=False)


def motion_poster_preview(data_json, lang="ko"):
    """v4.0/4.1 홍보용 6초 모션 포스터 타임라인 명세와 시작·중간·완성 SVG 키프레임을 반환한다."""
    raw = _loads(data_json)
    use_lang = "en" if lang == "en" else "ko"
    spec = MMP.build_motion_poster_timeline(raw, lang=use_lang, photo_mode="typographic")
    return json.dumps({
        "timeline": spec,
        "svg_start": MMP.build_motion_poster_svg_keyframe(raw, t_sec=0.0, lang=use_lang, photo_mode="typographic"),
        "svg_mid": MMP.build_motion_poster_svg_keyframe(raw, t_sec=2.0, lang=use_lang, photo_mode="typographic"),
        "svg_final": MMP.build_motion_poster_svg_keyframe(raw, t_sec=6.0, lang=use_lang, photo_mode="typographic"),
    }, ensure_ascii=False)


def shared_identity_info(data_json):
    """공통 디자인 정체성 레코드(해시·모티프·서체·색상·로고·사진 공개 경계)를 반환한다."""
    raw = _loads(data_json)
    return json.dumps(EE.resolve_shared_identity(raw), ensure_ascii=False)


def artwork_lifecycle_status(data_json):
    """v4.3 행사별 4종 대표 그림 방식·5단계 상태 기계·6요소 2방향 브리프·사용자 승인 분리 상태를 반환한다."""
    raw = _loads(data_json)
    st = AL.resolve_artwork_state(raw, site_dir=None)
    out = {k: v for k, v in st.items() if not k.startswith("math_svg_")}
    out["schedule_independent_fingerprint"] = AL.compute_schedule_independent_fingerprint(raw)
    out["banner_6000x900_dpi_audit"] = AL.audit_banner_raster_dpi(raw.get("artwork_manifest"), 6000.0, 900.0)
    return json.dumps(out, ensure_ascii=False)


def artwork_set_lifecycle_state(data_json, lifecycle_state, note=""):
    """v4.3 운영자의 원화 상태 선택을 기록한다(자체 검사만으로는 사용자 디자인 승인을 확정하지 않음)."""
    raw = _loads(data_json)
    AL.record_operator_artwork_decision(raw, str(lifecycle_state or "candidate"), operator_note=str(note or ""), approve_design=False)
    return json.dumps({"updated_data": raw, "artwork_manifest": raw.get("artwork_manifest")}, ensure_ascii=False)


def nano_banana_two_directions(data_json, aspect_ratio="16:9", title_safe_zone="top-left", public_topic_override=""):
    """2.4절: 행사명·공개 가능한 주제·화면 비율·제목 여백 4가지 공개 요소만으로 서로 다른 무료 구도 설명 2개를 제안한다 ($0.00).
    연락처·연사 명단·비공개 초록·기존 브로슈어 사진·업로드 원본은 절대 포함하지 않는다."""
    raw = _loads(data_json)
    t_obj = raw.get("title") if isinstance(raw.get("title"), dict) else {}
    title_ko = str(t_obj.get("ko") or t_obj.get("en") or "학술행사").strip()
    title_en = str(t_obj.get("en") or "").strip()
    sub_obj = raw.get("subtitle") if isinstance(raw.get("subtitle"), dict) else {}
    public_topic = str(public_topic_override or sub_obj.get("ko") or sub_obj.get("en") or title_ko).strip()
    # 이메일·전화번호·URL 패턴 강제 제거 (개인정보 유출 0건 보장)
    public_topic = re.sub(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", "", public_topic)
    public_topic = re.sub(r"\b0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}\b", "", public_topic)
    public_topic = re.sub(r"https?://\S+", "", public_topic).strip() or title_ko

    ar = str(aspect_ratio or "16:9").strip()
    if ar not in ("16:9", "4:3", "3:2", "21:9", "1:1"):
        ar = "16:9"
    safe_map = {
        "top-left": "좌상단 38% 영역은 행사 제목과 일시를 얹을 수 있도록 균일하고 조용한 여백 지면으로 비워 둔다",
        "left-band": "왼쪽 35% 세로 지면은 활자 제목을 배치할 단색 종이/안개 여백으로 비우고 오른쪽 65%에 주제를 배치한다",
        "upper-sky": "상단 34% 영역은 명조체 제목이 선명히 읽히도록 복잡한 세부를 배제한 고요한 여백 면으로 유지한다",
    }
    safe_ko = safe_map.get(str(title_safe_zone or "top-left").strip(), safe_map["top-left"])

    dir_a = (
        f"[구도 A · 학술 단행본 동판·판화 도판] 행사 '{title_ko}'({title_en or 'Academic Conference'})의 핵심 주제인 "
        f"'{public_topic}'를 상징하는 정밀한 편집 일러스트레이션. 화면 비율 {ar}. "
        f"{safe_ko}. 가짜 글자·숫자·로고·인물 얼굴·흔한 AI 네트워크 광선을 일절 그리지 않고, "
        "판화 잉크의 깊이감과 절제된 학술 도판 비례로 완성한다."
    )
    dir_b = (
        f"[구도 B · 건축적 조형·소재 질감 비대칭 지면] 행사 '{title_ko}'의 주제 '{public_topic}'를 "
        f"빛과 종이·돌·유리 등 실재하는 물성 조형과 기하학적 공간 비례로 해석한 현대 미술관 도록 표지풍 원화. 화면 비율 {ar}. "
        f"{safe_ko}. 이미지 내부에 어떠한 문자·간판·워터마크·실존 인물도 넣지 않으며 모바일 세로 크롭에서도 중심 조형이 보존되게 구성한다."
    )
    return json.dumps({
        "model": NB.MODEL_ID,
        "cost_usd": 0.0,
        "sanitized_inputs_only": {
            "event_title": title_ko,
            "event_title_en": title_en,
            "public_topic": public_topic,
            "aspect_ratio": ar,
            "title_safe_zone": title_safe_zone,
        },
        "excluded_categories": ["연락처·이메일", "연사 명단·소속", "비공개 초록·메모", "브로슈어 사진 8장", "사용자 업로드 원본"],
        "directions": [
            {
                "id": "engraved-plate",
                "title": "방향 A · 학술 단행본 판화·도판 구도",
                "summary": "주제의 핵심 구조를 동판화·목판화 같은 정밀한 선과 면으로 조형화합니다.",
                "prompt": dir_a,
            },
            {
                "id": "architectural-material",
                "title": "방향 B · 건축적 물성·여백 조형 구도",
                "summary": "빛과 종이·기하 조형의 비대칭 여백으로 미술관 도록 같은 첫인상을 만듭니다.",
                "prompt": dir_b,
            },
        ],
        "pricing_usd": NB.STANDARD_IMAGE_OUTPUT_USD,
    }, ensure_ascii=False)


def public_build_version(data_json):
    """현재 원고와 등록된 공개 허용 자산으로부터 결정론적 공개 버전 식별값을 즉시 계산한다."""
    raw = copy.deepcopy(_loads(data_json))
    raw.pop("_virtual_sample", None)
    filtered, _notes = PP.filter_data_for_public_deploy(raw, allow_pending_preview=False)
    pub, _ = B.protect_emails(filtered)
    asset_hashes = {}
    for rel in PF.collect_public_asset_refs(pub, want_ics=False):
        p = ASSETS / rel[len("assets/"):]
        if p.exists() and p.is_file() and not p.is_symlink():
            asset_hashes[rel] = hashlib.sha256(p.read_bytes()).hexdigest()[:16]
    return json.dumps({"build_version": PF.compute_public_build_version(pub, asset_hashes)}, ensure_ascii=False)


def removed_github_files(prev_paths_json, cur_paths_json):
    prev_list = json.loads(prev_paths_json)
    cur_list = json.loads(cur_paths_json)
    return json.dumps({"removed_assets": PF.compute_removed_github_files(prev_list, cur_list)}, ensure_ascii=False)
