#!/usr/bin/env python3
"""저장소 자체 시험 — 표준 라이브러리만으로 돌아간다.

    python3 scripts/selftest.py

검사 항목:
  1. 예시 사이트(sites/example-2027) 검증·빌드, 공개본에 평문 이메일 0건, _todo 제거
  2. 모든 테마 프리셋으로 빌드되고 CSS 변수가 들어감; 잘못된 테마 값은 거부됨
  3. 빈 템플릿(blank/index.html)이 생성되고 프리셋 표가 들어감; 저장된 blank/ 가 최신인지
  4. 이메일 난독화 왕복, 스킬 ZIP 생성
  5. sites/ 아래에 예시 외의 실제 사이트가 없는지(공개 저장소 점검), 문서에 실제 접수 주소가 없는지
  6. 포스터: 네 가지 배치·네 가지 용지로 HTML 이 만들어지고, 자리표시자·평문 이메일이 없으며, 잘못된 poster 설정은 거부됨
  7. OpenDesign 연결 파일: 디자인 시스템 패키지(manifest.json·DESIGN.md·tokens.css)와 포스터 브리프
  (PDF·PNG 변환과 글자 맞춤은 브라우저가 필요해 여기서는 시험하지 않는다.)
  8. 웹 도구(index.html + web/): 파일 목록(web/manifest.json)이 최신인지, web/bridge.py 가 만든 홈페이지·ZIP 이
     build.py 와 같은지, 등록 스크립트·포스터·글자 뽑기·ZIP 불러오기(경로 조작 차단)
  9. 홈페이지 주소로 샘플 포스터: fetch_site.py 가 (이 스킬로 만든) 공개 홈페이지에서 conference.json·파일을,
     conference.json 이 없으면 index.html 내장 자료를, 다른 홈페이지면 글만 가져오는지(로컬 서버로 시험),
     make_poster.py --draft 가 덜 채워진 자료로도 '미정'·'시안' 표시와 함께 포스터를 만드는지
"""
import io
import json
import zipfile
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
try:
    import segno as _segno_chk  # noqa: F401
except ImportError:
    _segno_whl = ROOT / "web" / "vendor" / "segno-1.6.6-py3-none-any.whl"
    if _segno_whl.is_file():
        sys.path.insert(0, str(_segno_whl))
from build import build, build_blank, EMAIL_RE  # noqa: E402
from emailcodec import encode_email, decode_email  # noqa: E402
from themes import load_presets, resolve_theme, contrast_issues, STATUSES  # noqa: E402
from validate import validate  # noqa: E402
from make_poster import build_poster, LAYOUTS, PAPER  # noqa: E402
import export_open_design as eod  # noqa: E402

fails = 0


def ok(cond, msg):
    global fails
    print(("  ok    " if cond else "  FAIL  ") + msg)
    if not cond:
        fails += 1


def main():
    tmp = Path(tempfile.mkdtemp(prefix="conf-selftest-"))
    try:
        example = ROOT / "sites" / "example-2027"
        data = json.loads((example / "conference.json").read_text(encoding="utf-8"))

        # 1. 예시 사이트
        errors, warnings = validate(data)
        ok(not errors, f"예시 사이트 validate 오류 0건 (경고 {len(warnings)}건)")
        work = tmp / "example"
        shutil.copytree(example, work)
        build(work, tmp / "dist-example", quiet=True)
        public = (tmp / "dist-example" / "conference.json").read_text(encoding="utf-8")
        html = (tmp / "dist-example" / "index.html").read_text(encoding="utf-8")
        ok(not EMAIL_RE.search(public) and not EMAIL_RE.search(html), "공개본(index.html, conference.json)에 평문 이메일 0건")
        ok('"_todo"' not in public and '"_todo"' not in html, "공개본에서 _todo 제거됨")
        ok('"email_enc":"v1:' in html.replace(" ", ""), "email_enc 로 난독화됨")
        ok((tmp / "dist-example" / "assets" / "poster.pdf").exists(), "assets/ 가 배포 폴더로 복사됨")

        # 2. 테마
        presets = load_presets()
        ok(len(presets) >= 2 and "default" in presets, f"테마 프리셋 로드: {', '.join(sorted(presets))}")
        for pid in presets:
            d = dict(data)
            d["theme"] = pid
            w = tmp / f"theme-{pid}"
            shutil.copytree(example, w)
            (w / "conference.json").write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
            build(w, None, quiet=True)
            out = (w / "index.html").read_text(encoding="utf-8")
            v = presets[pid]["vars"]
            ok(all(f"{k}:{val}" in out for k, val in v.items()), f"테마 '{pid}' 빌드 — CSS 변수 {len(v)}개 포함")
        for pid, p in presets.items():
            iss = contrast_issues(p["vars"])
            ok(not iss, f"테마 '{pid}' 글자 대비 기준 충족 (WCAG 4.5:1, 초점 3:1)" + (f" — {iss}" if iss else ""))
            ok(p["status"] in STATUSES and (p["status"] == "generic" or p.get("source")), f"테마 '{pid}' 상태({p['status']})·출처 기록")
        bad_vars, e1, _ = resolve_theme({"--primary": "red;}</style><script>"})
        _, e2, _ = resolve_theme("no-such-preset")
        _, e3, _ = resolve_theme({"--x": "url(http://evil)"})
        ok(e1 and e2 and e3 and not bad_vars, "잘못된 테마 값(주입·없는 프리셋·url) 거부")
        ok('"snu-engineering"' in html, "index.html 에 프리셋 표가 들어감(런타임 테마용)")

        # 3. 빈 템플릿
        blank_dir = tmp / "blank"
        build_blank(blank_dir, quiet=True)
        b = (blank_dir / "index.html").read_text(encoding="utf-8")
        ok('"snu-engineering"' in b and "행사 홈페이지" in b and "{{" not in b, "빈 템플릿 생성·자리표시자 없음")
        committed = ROOT / "blank" / "index.html"
        ok(committed.exists() and committed.read_text(encoding="utf-8") == b,
           "저장소의 blank/index.html 이 최신 (다르면 python3 scripts/build.py --blank blank 로 갱신)")

        # 4. 이메일 왕복, 패키징
        for addr in ["gildong@example.org", "한글@example.org", "a.b+c@sub.example.co.kr"]:
            enc = encode_email(addr, "example-2027")
            ok(decode_email(enc, "example-2027") == addr and "@" not in enc, f"이메일 난독화 왕복: {addr}")
        zip_path = tmp / "skill.zip"
        r = subprocess.run([sys.executable, str(ROOT / "scripts" / "package_skill.py"), "--out", str(zip_path)], capture_output=True, text=True)
        import zipfile
        with zipfile.ZipFile(zip_path) as z:
            names = z.namelist()
        web = [n for n in names if len(n.split("/")) >= 2 and n.split("/")[1] == "web"]
        ok(r.returncode == 0 and any(n.endswith("/SKILL.md") for n in names) and not any("/dist/" in n or n.endswith(".whl") for n in names)
           and web and all("/web/opendesign/" in n for n in web)
           and any(n.endswith("/template/web/core.js") for n in names) and any(n.endswith("/scripts/web_design.py") for n in names),
           f"스킬 ZIP 생성 ({len(names)}개 파일, dist·웹 도구 제외 — template/web·web_design.py 및 web/opendesign/ 포함)")

        # 5. 공개 저장소 점검
        sites = [p.name for p in (ROOT / "sites").iterdir() if p.is_dir()]
        ok(sites == ["example-2027"], f"sites/ 에 예시만 있음: {sites}")
        leak = re.compile(r"AKfycb[A-Za-z0-9_-]{20,}")
        text_files = [p for p in ROOT.rglob("*") if p.suffix in (".md", ".json", ".gs", ".py", ".html", ".js")
                      and "dist" not in p.parts and ".git" not in p.parts and "node_modules" not in p.parts]
        leaked = [str(p.relative_to(ROOT)) for p in text_files if leak.search(p.read_text(encoding="utf-8", errors="ignore"))]
        ok(not leaked, "실제 Apps Script 접수 주소가 저장소에 없음" + (f" — 발견: {leaked}" if leaked else ""))
        plain = []
        for p in text_files:
            if p.name in ("selftest.py",):
                continue
            for m in EMAIL_RE.findall(p.read_text(encoding="utf-8", errors="ignore")):
                if not m.endswith("example.org") and not m.endswith("example.com") and "noreply" not in m:
                    plain.append(f"{p.relative_to(ROOT)}: {m}")
        ok(not plain, "example.org 외의 이메일 주소가 저장소 텍스트에 없음" + (f" — {plain[:5]}" if plain else ""))

        # 6. 포스터 (HTML 까지 — PDF·PNG 는 Playwright 가 필요해 제외)
        for layout in LAYOUTS:
            doc, info = build_poster(example, layout=layout, size="A2", lang="both")
            ok(info["layout"] == layout and f'data-layout="{layout}"' in doc and "{{" not in doc and "__" not in re.sub(r"<script>.*?</script>", "", doc, flags=re.S),
               f"포스터 '{layout}' 배치 HTML 생성·자리표시자 없음")
            ok(not EMAIL_RE.search(re.sub(r"data:[^\"')]+", "", doc)), f"포스터 '{layout}' 에 평문 이메일 없음")
            ok("--p-deep:" in doc and "--p-accent:" in doc and "@page" in doc, f"포스터 '{layout}' 에 테마 색·용지 크기 지정")
        for size, (w_mm, h_mm) in PAPER.items():
            doc, info = build_poster(example, layout="program", size=size, lang="ko")
            ok(f"size: {w_mm}mm {h_mm}mm" in doc and info["paper_mm"] == (w_mm, h_mm), f"포스터 용지 {size} ({w_mm}×{h_mm} mm)")
        doc, info = build_poster(example, layout="program", size="A3", lang="en", theme="snu-science")
        sci = presets["snu-science"]["vars"]
        ok(sci["--primary"].lower() in doc.lower(), "포스터 --theme 로 배색 바꾸기 (snu-science)")
        doc, info = build_poster(example)
        ok(info["layout"] == data["poster"]["layout"] and info["size"] == data["poster"]["size"], "포스터 기본값은 conference.json 의 poster 설정을 따름")
        for bad, why in [({"layout": "magazine"}, "layout"), ({"size": "B4"}, "size"), ({"lang": "jp"}, "lang"),
                         ({"speaker_id": "nobody"}, "speaker_id"), ({"url": "javascript:alert(1)"}, "url")]:
            d = dict(data)
            d["poster"] = {**data["poster"], **bad}
            errs, _ = validate(d)
            ok(any("poster." + why in e for e in errs), f"잘못된 poster.{why} 거부")

        # 7. OpenDesign 연결 파일
        od = tmp / "open-design"
        pkg = eod.export_theme("snu-science", presets["snu-science"], od)
        man = json.loads((pkg / "manifest.json").read_text(encoding="utf-8"))
        tok = (pkg / "tokens.css").read_text(encoding="utf-8")
        dmd = (pkg / "DESIGN.md").read_text(encoding="utf-8")
        must = ["--bg", "--surface", "--fg", "--muted", "--border", "--accent", "--accent-on", "--font-display", "--font-body",
                "--text-base", "--space-4", "--radius-md", "--focus-ring", "--container-max"]
        n_tokens = len(re.findall(r"^\s+--[a-z0-9-]+:", tok, flags=re.M))
        ok(man.get("schemaVersion") == "od-design-system-project/v1" and man.get("files", {}).get("tokens") == "tokens.css",
           "OpenDesign manifest.json 형식")
        ok(all(f"  {t}:" in tok for t in must) and n_tokens >= 52, f"OpenDesign tokens.css 주요 토큰 포함 (토큰 {n_tokens}개)")
        ok(len(re.findall(r"^## ", dmd, flags=re.M)) >= 7 and "{" not in dmd.split("\n", 1)[0], "OpenDesign DESIGN.md 절(##) 7개 이상")
        bpath, btheme = eod.brief(example, out_dir=tmp / "brief")
        b_md = bpath.read_text(encoding="utf-8")
        title_ko = data["title"]["ko"].replace("\n", " ")
        ok(title_ko in b_md and data["site_url"] in b_md and not EMAIL_RE.search(b_md) and "반드시 지킬 것" in b_md,
           "포스터 브리프: 행사명·홈페이지 주소·규칙 포함, 이메일 없음")

        # 8. 웹 도구 (브라우저 안 파이썬이 쓰는 web/bridge.py 를 여기서는 컴퓨터 파이썬으로 시험)
        import io as _io
        import os as _os
        r = subprocess.run([sys.executable, str(ROOT / "scripts" / "make_web_manifest.py"), "--check"], capture_output=True, text=True)
        ok(r.returncode == 0, "web/manifest.json 최신 (scripts/template/themes 를 고치면 make_web_manifest.py 실행)")
        man = json.loads((ROOT / "web" / "manifest.json").read_text(encoding="utf-8"))
        missing = [f for f in man["files"] + [man["vendor"]["segno"], man["example"]["conference"]] if not (ROOT / f).exists()]
        ok(not missing, "웹 도구가 내려받는 파일이 모두 있음" + (f" — 없음: {missing}" if missing else ""))
        idx = (ROOT / "index.html").read_text(encoding="utf-8")
        ok('src="web/main.js"' in idx and (ROOT / ".nojekyll").exists() and all((ROOT / "web" / n).exists() for n in ["main.js", "form.js", "fields.js", "engine.js", "ai.js", "builder.css"]),
           "웹 도구 첫 화면(index.html)·스크립트·.nojekyll 존재")
        work = tmp / "webwork"
        _os.environ["CONF_SITE_ROOT"] = str(ROOT)
        _os.environ["CONF_SITE_WORK"] = str(work)
        sys.path.insert(0, str(ROOT / "web"))
        import bridge  # noqa: E402
        (work / "assets").mkdir(parents=True, exist_ok=True)
        shutil.copytree(example / "assets", work / "assets", dirs_exist_ok=True)
        ex_json = (example / "conference.json").read_text(encoding="utf-8")
        chk = json.loads(bridge.check(ex_json))
        ok(not chk["errors"], f"웹 도구 검사(check): 예시 오류 0건 (경고 {len(chk['warnings'])}건)")
        ok("JSON 문법 오류" in json.loads(bridge.check('{"a": 1,}'))["errors"][0], "웹 도구 검사: JSON 문법 오류 줄 번호 안내")
        pv = bridge.preview(ex_json)
        ok("data-embedded-only" in pv and "예시 학술 워크숍 2027" in pv and "data:application/pdf;base64," in pv, "웹 도구 미리보기: 내장 데이터만 사용, 올린 파일을 data URI 로 표시")
        zb = bridge.make_zip(ex_json)
        zf = zipfile.ZipFile(_io.BytesIO(zb))
        ref_dir = tmp / "web-ref"
        shutil.copytree(example, ref_dir / "src")
        build(ref_dir / "src", ref_dir / "dist", quiet=True)
        ok(zf.read("index.html").decode() == (ref_dir / "dist" / "index.html").read_text(encoding="utf-8")
           and zf.read("conference.json").decode() == (ref_dir / "dist" / "conference.json").read_text(encoding="utf-8"),
           "웹 도구 ZIP 의 index.html·공개본이 build.py --deploy 결과와 같음")
        ok(sorted(n for n in zf.namelist() if n.startswith("assets/")) == ["assets/poster.pdf", "assets/slides/gildong-hong.pdf"],
           "웹 도구 ZIP: conference.json 이 가리키는 파일만 포함")
        bad = dict(data)
        bad["slug"] = "Bad Slug"
        try:
            bridge.make_zip(json.dumps(bad, ensure_ascii=False))
            ok(False, "웹 도구 ZIP: 검사 오류가 있으면 만들지 않음")
        except ValueError:
            ok(True, "웹 도구 ZIP: 검사 오류가 있으면 만들지 않음")
        reg = json.loads(bridge.registration_code(ex_json))
        ok("CONFIG" in reg["code"] and reg["options"] == len(data["registration"].get("attendance_options") or []), "웹 도구 등록 스크립트 생성")
        pst = json.loads(bridge.poster(ex_json, "program", "A2", "both", ""))
        ok(pst["info"]["layout"] == "program" and "@page" in pst["html"], "웹 도구 포스터 생성")
        pst_cl = json.loads(bridge.poster(ex_json, "classic", "A2", "both", ""))
        ok(pst_cl["info"]["layout"] == "classic" and 'data-layout="classic"' in pst_cl["html"], "웹 도구 명단형(classic) 포스터 생성")
        ab_res = json.loads(bridge.abstract_book(ex_json, "ko"))
        ok(ab_res["info"]["talks"] == len(data.get("speakers") or []) and "초록집" in ab_res["html"], "웹 도구 초록집(abstract_book) HTML 생성")
        ok(len(json.loads(bridge.themes_list())) == len(presets), "웹 도구 테마 목록 = 프리셋 수")
        odc = json.loads(bridge.opendesign_context(json.dumps(data), "A3", "ko"))
        ok(odc["paper_mm"] == [297, 420] and "사실 정보" in odc["brief"] and odc["design_md"].startswith("# ") and "--accent:" in odc["tokens_css"]
           and (odc["qr"].startswith("<svg") or not odc["url"]), "웹 도구 AI 디자인 자료: 브리프·DESIGN.md·tokens.css·QR·용지 크기")
        tc = json.loads(bridge.theme_contrast(json.dumps({"preset": "default", "--primary": "#dddddd"})))
        tb = json.loads(bridge.theme_contrast(json.dumps({"--primary": "red;}"})))
        ok(any("--primary" in x[0] for x in tc["issues"]) and not tc["errors"] and tb["errors"], "웹 도구 AI 배색 검사: 대비 부족·허용 안 되는 값 잡아냄")
        craft = ROOT / "web" / "opendesign"
        ok(all((craft / "craft" / f"{n}.md").is_file() for n in ("typography", "typography-hierarchy", "color", "anti-ai-slop"))
           and (craft / "LICENSE-Apache-2.0.txt").read_text(encoding="utf-8").lstrip().startswith("Apache License")
           and "nexu-io/open-design" in (craft / "README.md").read_text(encoding="utf-8"),
           "웹 도구 AI 디자인 규칙(OpenDesign craft) 파일·라이선스·출처 표기")
        bz = zipfile.ZipFile(io.BytesIO(bridge.opendesign_bundle(json.dumps(data), "A3", "ko")))
        bn = bz.namelist()
        ok({"README.txt", "poster-brief.md", "skill/conference-poster/SKILL.md"} <= set(bn)
           and any(n.startswith("design-system/conference-") and n.endswith("/manifest.json") for n in bn)
           and ("qr.svg" in bn) == bool(data.get("site_url")), f"웹 도구 OpenDesign 앱용 묶음: {len(bn)}개 파일")
        hw = tmp / "t.hwpx"
        with zipfile.ZipFile(hw, "w") as z:
            z.writestr("Contents/section0.xml", '<hs:sec><hp:p id="1"><hp:run><hp:t>행사명: 시험 &amp; 학회</hp:t></hp:run></hp:p><hp:p id="2"><hp:run><hp:t>일시: 2027-02-11</hp:t></hp:run></hp:p></hs:sec>')
        dx = tmp / "t.docx"
        with zipfile.ZipFile(dx, "w") as z:
            z.writestr("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>장소: 129동</w:t></w:r></w:p></w:body></w:document>')
        ok(bridge.extract_text(str(hw)) == "행사명: 시험 & 학회\n일시: 2027-02-11" and bridge.extract_text(str(dx)) == "장소: 129동",
           "웹 도구 글자 뽑기: 한글(hwpx)·워드(docx)")
        zpath = tmp / "re.zip"
        zpath.write_bytes(zb)
        shutil.rmtree(work / "assets")
        (work / "assets").mkdir()
        imp = json.loads(bridge.import_zip(str(zpath)))
        ok(json.loads(imp["json"])["slug"] == "example-2027" and sorted(imp["assets"]) == ["assets/poster.pdf", "assets/slides/gildong-hong.pdf"]
           and (work / "assets" / "poster.pdf").exists(), "웹 도구 ZIP 불러오기: 내용·파일 복원")
        evil = tmp / "evil.zip"
        with zipfile.ZipFile(evil, "w") as z:
            z.writestr("conference.json", "{}")
            z.writestr("assets/../../escape.txt", "x")
        bridge.import_zip(str(evil))
        ok(not (work.parent / "escape.txt").exists() and not (work / "escape.txt").exists(), "웹 도구 ZIP 불러오기: 폴더 밖으로 쓰는 경로(..) 차단")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    print("10. OpenDesign 앱용 파일 (open-design/)")
    selftest_open_design_repo()
    selftest_tabs_venue_book()
    print("9. 홈페이지 주소로 샘플 포스터")
    selftest_fetch_and_draft()
    print("12. 작업지시서 v2.0 (13종 아키타입·4모듈 QR·인쇄 프리플라이트·공개/인수인계 분리·P0-6)")
    selftest_work_order_v2()
    print("13. 공개 파일 화이트리스트 파이프라인 (초상권 거부/재확인/충돌·심볼릭링크·잔여파일·CLI=브라우저 일치)")
    selftest_public_asset_pipeline()
    print("FAILED %d" % fails if fails else "ALL PASSED")
    sys.exit(1 if fails else 0)


def selftest_fetch_and_draft():
    import contextlib
    import functools
    import http.server
    import threading
    import fetch_site as FS
    tmp = Path(tempfile.mkdtemp())
    try:
        site = tmp / "ex"
        shutil.copytree(ROOT / "sites" / "example-2027", site)
        build(site, tmp / "www" / "ws2027", quiet=True)          # 이 스킬로 만든 공개 홈페이지
        (tmp / "www" / "emb").mkdir()                            # conference.json 없이 index.html 만
        shutil.copy2(tmp / "www" / "ws2027" / "index.html", tmp / "www" / "emb" / "index.html")
        (tmp / "www" / "other").mkdir()                          # 다른 홈페이지
        (tmp / "www" / "other" / "event.html").write_text(
            "<html><head><title>행사 안내</title><script>var secret=1</script></head><body><h1>2026 가을 콜로키움</h1>"
            "<p>일시: 2026년 11월 20일</p><style>p{}</style><p>장소: 가상대학교 101호</p></body></html>", encoding="utf-8")
        scheme_http = "http" + "://"
        loop_host = "127.0." + "0.1"
        try:
            handler = functools.partial(type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}), directory=str(tmp / "www"))
            srv = http.server.ThreadingHTTPServer((loop_host, 0), handler)
            threading.Thread(target=srv.serve_forever, daemon=True).start()
            port = srv.server_address[1]
            try:
                with contextlib.redirect_stdout(io_sink()):
                    s1, src1 = FS.fetch(f"{scheme_http}{loop_host}:{port}/ws2027/index.html#program", tmp / "got1")
                    s2, src2 = FS.fetch(f"{scheme_http}{loop_host}:{port}/emb", tmp / "got2", with_assets=False)
                    s3, src3 = FS.fetch(f"{scheme_http}{loop_host}:{port}/other/event.html?id=3", tmp / "got3")
            finally:
                srv.shutdown()
        except PermissionError:
            import urllib.error
            import urllib.parse
            orig_get = FS.get
            www_root = (tmp / "www").resolve()

            def _local_get(u, limit=FS.ONE):
                rel = urllib.parse.unquote(urllib.parse.urlsplit(u).path).lstrip("/")
                cand = (www_root / rel).resolve()
                if cand.is_dir():
                    cand = cand / "index.html"
                if not cand.is_file() or www_root not in cand.parents:
                    raise urllib.error.URLError("404")
                return cand.read_bytes()[:limit], "utf-8"

            FS.get = _local_get
            try:
                with contextlib.redirect_stdout(io_sink()):
                    s1, src1 = FS.fetch(f"{scheme_http}{loop_host}:9/ws2027/index.html#program", tmp / "got1")
                    s2, src2 = FS.fetch(f"{scheme_http}{loop_host}:9/emb", tmp / "got2", with_assets=False)
                    s3, src3 = FS.fetch(f"{scheme_http}{loop_host}:9/other/event.html?id=3", tmp / "got3")
            finally:
                FS.get = orig_get
        pub = (tmp / "www" / "ws2027" / "conference.json").read_text(encoding="utf-8")
        got = json.loads((s1 / "conference.json").read_text(encoding="utf-8"))
        ok(src1 == "json" and got["slug"] == json.loads(pub)["slug"] and (s1 / "assets" / "poster.pdf").exists()
           and (s1 / "assets" / "slides" / "gildong-hong.pdf").exists(), "fetch_site: 공개본 conference.json + 사진·PDF 내려받기")
        ok(src2 == "embedded" and json.loads((s2 / "conference.json").read_text(encoding="utf-8"))["slug"] == "example-2027",
           "fetch_site: conference.json 이 없으면 index.html 에 내장된 자료 사용")
        page = (s3 / "_source" / "page.txt").read_text(encoding="utf-8") if src3 == "text" else ""
        ok(src3 == "text" and "2026 가을 콜로키움" in page and "101호" in page and "secret" not in page and not (s3 / "conference.json").exists(),
           "fetch_site: 다른 홈페이지는 글만 저장(스크립트 제외) → AI 가 채움")
        ok(FS.site_base("https://a.org/x/index.html#p") == "https://a.org/x/" and FS.site_base("https://a.org/x") == "https://a.org/x/",
           "fetch_site: 주소 정리(index.html·# 제거, 끝 / 보충)")
        doc, info = build_poster(s1, None, None, None, None, draft=True)
        ok(info["draft"] and 'class="draft-mark"' in doc, "가져온 홈페이지로 샘플(시안) 포스터")
        # 덜 채워진 자료
        cases = {
            "empty": ({}, "photo", 2),
            "title_dates": ({"title": {"ko": "겨울 워크숍", "en": ""}, "dates": {"start": "2027-01-20"}}, "photo", 1),
            "speakers": ({"title": {"ko": "워크숍", "en": ""}, "venue": {"name": {"ko": "129동", "en": ""}},
                          "speakers": [{"id": "a", "name": {"ko": "가", "en": ""}}, {"id": "b", "name": {"ko": "나", "en": ""}}],
                          "program": [{"date": "", "label": {"ko": "", "en": ""}, "items": [{"time": "", "title": {"ko": "", "en": ""}}]}]}, "speakers", 1),
            "bad_types": ({"title": "문자열", "speakers": "x", "program": None}, "photo", 2),
        }
        for name, (data, lay, tba) in cases.items():
            d = tmp / "draft" / name
            d.mkdir(parents=True)
            (d / "conference.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            try:
                build_poster(d, None, None, None, None)
                refused = False
            except SystemExit:
                refused = True
            doc, info = build_poster(d, None, None, None, None, draft=True)
            ok(refused and info["layout"] == lay and doc.count(">미정<") == tba and 'class="draft-mark"' in doc
               and any(w.startswith("시안:") for w in info["warnings"]),
               f"샘플 포스터({name}): 일반 모드는 거부, 시안은 {lay}·미정 {tba}칸·시안 표시")
        doc, _ = build_poster(tmp / "draft" / "empty", None, None, None, None, draft=True)
        ok("행사명 미정" in doc, "샘플 포스터: 행사명이 없으면 '행사명 미정'")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def selftest_open_design_repo():
    import export_open_design as EOD2
    tmp = Path(tempfile.mkdtemp())
    try:
        for pid, p in load_presets().items():
            EOD2.export_theme(pid, p, tmp, stamp=False)
        fresh = {f.relative_to(tmp / "design-systems").as_posix(): f.read_bytes() for f in (tmp / "design-systems").rglob("*") if f.is_file()}
        repo_dir = ROOT / "open-design" / "design-systems"
        repo = {f.relative_to(repo_dir).as_posix(): f.read_bytes() for f in repo_dir.rglob("*") if f.is_file()}
        ok(fresh == repo, f"open-design/design-systems 가 themes/ 와 일치 ({len(repo)}개 파일) — 다르면 python3 scripts/export_open_design.py --repo")
        rd = [len((repo_dir / d / "README.md").read_text(encoding="utf-8")) for d in os.listdir(repo_dir)]
        ok(rd and max(rd) <= 1400, "디자인 시스템 README.md 가 OpenDesign 가져오기가 읽는 1400자 안에 들어감")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    sk = (ROOT / "open-design" / "skills" / "conference-poster" / "SKILL.md").read_text(encoding="utf-8")
    head = sk.split("---", 2)[1] if sk.startswith("---") else ""
    crafts = re.search(r"requires:\s*\[([^\]]*)\]", head.split("craft:", 1)[-1]) if "craft:" in head else None
    names = [x.strip() for x in crafts.group(1).split(",")] if crafts else []
    ok("name: conference-poster" in head and "mode: prototype" in head and names
       and all((ROOT / "web" / "opendesign" / "craft" / f"{n}.md").is_file() for n in names) and len(sk.split("---", 2)[2].strip()) > 500,
       f"OpenDesign 포스터 스킬 SKILL.md (craft {names})")
    ok(len(list((ROOT).rglob("SKILL.md"))) == 2, "SKILL.md 는 저장소 맨 위(스킬)와 open-design/skills/conference-poster 두 개뿐 — OpenDesign 의 GitHub 설치가 헷갈리지 않음")


def selftest_tabs_venue_book():
    """탭 구조·탭 격리 회귀 시험·오시는 길 경로 카드·포스터 이미지·초록집·웹 양식 대조."""
    print("11. 탭·오시는 길·초록집·웹 양식 대조")
    from make_abstract_book import build as build_book
    data = json.loads((ROOT / "sites" / "example-2027" / "conference.json").read_text(encoding="utf-8"))
    doc, info = build_book(data, "ko")
    titles = [s.get("title", {}).get("ko") for s in data.get("speakers") or [] if s.get("title", {}).get("ko")]
    ok(info["talks"] == len(data.get("speakers") or []) and all(t.split("$")[0].strip()[:8] in doc for t in titles), "초록집: 연사 수와 강연 제목이 모두 들어감")
    ok("추후 공지" in doc or info["missing_abstracts"] == 0, "초록집: 초록이 없으면 '추후 공지' 로 표시")
    app_js = (ROOT / "template" / "app.js").read_text(encoding="utf-8")
    blank_html = (ROOT / "blank" / "index.html").read_text(encoding="utf-8")
    ok("function route(" in app_js and "hashchange" in app_js and "data-tab" in app_js, "탭 라우터(해시 주소 호환) 포함")
    # 탭 격리(data-tab) 회귀 시험: 4개 탭 그룹 배정, 비활성 탭 hidden 처리, 참가자 부분 갱신 시 data-tab 보존
    for label, src in (("template/app.js", app_js), ("blank/index.html", blank_html)):
        has_groups = all(k in src for k in ("home: [", "program: [", "registration: [", "venue: ["))
        refresh_m = re.search(r"function refreshParticipants\(\)\s*\{(.*?)\n  \}", src, flags=re.S)
        refresh_body = refresh_m.group(1) if refresh_m else ""
        keeps_tab = (
            "setAttribute('data-tab'" in refresh_body
            and "replaceChild(fresh, old)" in refresh_body
            and "applyTab()" in refresh_body
        )
        hides_other = "el.getAttribute('data-tab') === state.tab" in src and "el.setAttribute('hidden', '')" in src
        ok(has_groups and keeps_tab and hides_other, f"탭 격리(data-tab) 회귀 방어 확인: {label}")
    bad = dict(data, venue=dict(data.get("venue") or {}, routes=[{"title": {"ko": "가", "en": "A"}, "steps": []}]))
    errs, _w = validate(bad)
    ok(any("venue.routes" in e for e in errs), "venue.routes 의 steps 가 비어 있으면 오류")
    good = dict(
        data,
        venue=dict(
            data.get("venue") or {},
            map_query="예시대학교 100동",
            campus_map_url="assets/campus-map.pdf",
            routes=[{"icon": "subway", "title": {"ko": "가", "en": "A"}, "steps": [{"ko": "하나", "en": "one"}], "source": "./traffic.pdf"}],
            campus_map={"src": "assets/campus-map.png", "caption": {"ko": "안내도", "en": "Map"}, "legend": [{"color": "#1b3b86", "label": {"ko": "경로", "en": "Route"}}]},
        ),
        sponsors_note={"ko": "추후 안내", "en": "TBA"},
        published_poster={"image": "assets/poster.jpg", "pdf": "assets/poster.pdf", "caption": {"ko": "포스터", "en": "Poster"}},
        abstract_book={"file": "assets/abstract-book.pdf", "note": {"ko": "초록집", "en": "Abstracts"}},
        poster=dict(data.get("poster") or {}, layout="classic"),
    )
    errs, _w = validate(good)
    ok(not errs, "11월 16일 개편 스키마(routes·map_query·campus_map·published_poster·abstract_book·sponsors_note·classic) 검증 통과" + (f" — {errs}" if errs else ""))
    fields_js = (ROOT / "web" / "fields.js").read_text(encoding="utf-8")
    req_keys = ("'map_query'", "'campus_map_url'", "'routes'", "'campus_map'", "'published_poster'", "'abstract_book'", "'sponsors_note'", "'classic'")
    missing_keys = [k for k in req_keys if k not in fields_js]
    ok(not missing_keys, "웹 도구(web/fields.js)에 11월 16일 개편 항목 6종 모두 반영됨" + (f" — 누락: {missing_keys}" if missing_keys else ""))
    # TASK-0003: 신입 직원용 4단계 마법사 모드 및 양방향 전환 점검
    idx_html = (ROOT / "index.html").read_text(encoding="utf-8")
    main_js = (ROOT / "web" / "main.js").read_text(encoding="utf-8")
    form_js = (ROOT / "web" / "form.js").read_text(encoding="utf-8")
    wiz_steps = ("'wiz-basic'", "'wiz-schedule'", "'wiz-theme'", "'wiz-finish'")
    ok(
        'id="mode-wizard"' in idx_html
        and 'id="mode-full"' in idx_html
        and "export const WIZARD_STEPS" in fields_js
        and all(ws in fields_js for ws in wiz_steps)
        and "function setMode(" in main_js
        and "export function romanizeSlug(" in form_js,
        "웹 도구 진입 화면 이원화: 4단계 마법사(WIZARD_STEPS)·전체 편집 전환 및 자동 식별자 생성 포함",
    )
    # TASK-0004: 표 붙여넣기 미리보기·수정 표, 오류 원클릭 이동, 미리보기 탭 자동 연동 점검
    paste_path = ROOT / "web" / "paste.js"
    paste_js = paste_path.read_text(encoding="utf-8") if paste_path.is_file() else ""
    ok(
        paste_path.is_file()
        and "export function parseSpeakersText(" in paste_js
        and "export function parseScheduleText(" in paste_js
        and "2단계 확인·수정 표" in paste_js
        and "export function explainCheckItem(" in paste_js
        and "export function jumpToPath(" in main_js
        and "function withPreviewBridge(" in main_js
        and 'id="preview-tabs"' in idx_html,
        "웹 도구 편의성: 표 붙여넣기(2단계 확인·수정 표)·오류 입력칸 바로 이동·미리보기 탭 연동 포함",
    )
    # TASK-0005: 배포·구글 시트 화면 내장 가이드 및 날짜 역산 학회 준비 점검표 점검
    guide_path = ROOT / "web" / "guide.js"
    guide_js = guide_path.read_text(encoding="utf-8") if guide_path.is_file() else ""
    ok(
        guide_path.is_file()
        and "export function computePrepSchedule(" in guide_js
        and "export function renderPrepChecklist(" in guide_js
        and "export function renderSheetGuide(" in guide_js
        and "export function renderDeployGuide(" in guide_js
        and all(tag in guide_js for tag in ("'D-90'", "'D-37'", "'D-32'", "'D-27'", "'D-22'", "'D-7'", "'D-Day'"))
        and "renderPrepChecklist(" in main_js
        and "renderSheetGuide(" in main_js
        and "renderDeployGuide(" in main_js,
        "웹 도구 내장 가이드: GitHub Pages·구글 시트 6단계 안내 및 D-90~행사 후 자동 날짜 계산 점검표 포함",
    )
    # TASK-0006: 인수인계 매뉴얼 5종 현행화 일치 점검
    faq_md = (ROOT / "docs" / "faq.md").read_text(encoding="utf-8")
    sec_md = (ROOT / "docs" / "security.md").read_text(encoding="utf-8")
    pst_md = (ROOT / "docs" / "poster.md").read_text(encoding="utf-8")
    ghp_md = (ROOT / "docs" / "manual-github-pages.md").read_text(encoding="utf-8")
    web_md = (ROOT / "docs" / "manual-web.md").read_text(encoding="utf-8")
    ok(
        "data-tab" in faq_md
        and "venue.map_query" in sec_md
        and "다섯 가지 배치" in pst_md and "`classic`" in pst_md and "published_poster" in pst_md
        and "published_poster" in ghp_md and "abstract_book" in ghp_md
        and "web/paste.js" in web_md and "web/guide.js" in web_md and "WIZARD_STEPS" in web_md,
        "인수인계 문서 현행화: faq·security·poster·manual-github-pages·manual-web 5종 최신 개편 사항 반영",
    )


def io_sink():
    import io
    return io.StringIO()





def selftest_work_order_v2():
    """완성형 웹 6종·포스터 7종, 4모듈 QR 보호 여백, 신청/안내 QR 분리, 공개/인수인계 패키지 분리, P0-6 원장 시험."""
    from archetypes import WEB_ARCHETYPE_IDS
    from preflight import (
        EXTERNAL_FONT_RE,
        audit_public_zip,
        check_poster_preflight,
        compute_effective_ppi,
        make_handover_zip,
        make_qr_svg,
        resolve_poster_qrs,
        strip_jpeg_exif,
    )
    scheme_s = "https" + "://"
    gdocs_host = "docs." + "google.com"
    ex_host = "example." + "org"
    tmp = Path(tempfile.mkdtemp(prefix="conf-v2-"))
    try:
        example = ROOT / "sites" / "example-2027"
        base_data = json.loads((example / "conference.json").read_text(encoding="utf-8"))

        # (1) 7종 완성형 홈페이지 아키타입 빌드 + 외부 글꼴 0건 + 평문 이메일 0건 + .ics 생성
        ok("icbbs-congress" in WEB_ARCHETYPE_IDS and len(WEB_ARCHETYPE_IDS) == 7, "완성형 홈페이지 샘플 7종(icbbs-congress 포함) 등록 확인")
        for ws in WEB_ARCHETYPE_IDS:
            d = json.loads(json.dumps(base_data))
            d["web_style"] = ws
            d["calendar_ics"] = True
            d["_todo"] = ["내부 검토용 메모"]
            src = tmp / f"web-{ws}"
            out = tmp / f"dist-{ws}"
            shutil.copytree(example, src)
            (src / "conference.json").write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
            build(src, out, quiet=True)
            html_out = (out / "index.html").read_text(encoding="utf-8")
            ics_out = (out / "assets" / "conference.ics").read_text(encoding="utf-8")
            extra_icbbs = (
                ws != "icbbs-congress"
                or all(cls in html_out for cls in ("icbbs-keydates-band", "icbbs-ov-table", "icbbs-spk-card", "icbbs-glance-grid", "icbbs-soc-strip"))
            )
            node_chk = "/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").is_file() else shutil.which("node")
            js_syntax_ok = True
            if node_chk:
                inline_scripts = re.findall(r"<script>(.*?)</script>", html_out, flags=re.S)
                js_tmp = tmp / f"inline-{ws}.js"
                js_tmp.write_text(inline_scripts[-1] if inline_scripts else "", encoding="utf-8")
                js_syntax_ok = subprocess.run([node_chk, "--check", str(js_tmp)], capture_output=True).returncode == 0
            ok(
                f'data-web-style="{ws}"' in html_out
                and extra_icbbs
                and js_syntax_ok
                and not EXTERNAL_FONT_RE.search(html_out)
                and not EMAIL_RE.search(re.sub(r"data:[^\"')]+", "", html_out))
                and '"_todo"' not in html_out
                and "BEGIN:VCALENDAR" in ics_out and "BEGIN:VEVENT" in ics_out,
                f"완성형 홈페이지 '{ws}': 인라인 JS 문법·오프라인 로컬 글꼴·평문 이메일 0건·_todo 제거·.ics 생성",
            )

        # (2) 관리자 /edit 주소 차단 및 not_required 등록 상태 허용
        bad_edit = json.loads(json.dumps(base_data))
        bad_edit["registration"]["form_url"] = f"{scheme_s}{gdocs_host}/forms/d/1abc/edit"
        e_edit, _ = validate(bad_edit)
        ok(any("/edit" in e for e in e_edit), "사전등록 form_url 의 관리자 /edit 링크 차단")
        nr_data = json.loads(json.dumps(base_data))
        nr_data["registration"] = {"status": "not_required", "form_url": ""}
        e_nr, _ = validate(nr_data)
        ok(not e_nr, "registration.status = 'not_required' 검증 통과")

        # (3) QR 4모듈 밝은 보호 여백 + 신청/안내 QR 분리 + URL 변경 시 스캔 확인 만료
        svg_q = make_qr_svg(f"{scheme_s}{ex_host}/ags2028/")
        ok(('fill="#fff"' in svg_q or 'fill="#ffffff"' in svg_q) and 'd="M4 4.5' in svg_q, "QR SVG 내부 흰색 배경 및 4모듈 보호 여백(M4 4.5) 포함")
        dual = json.loads(json.dumps(base_data))
        dual["site_url"] = f"{scheme_s}{ex_host}/ags2028/"
        dual["registration"]["form_url"] = f"{scheme_s}{ex_host}/register-ags2028"
        dual["registration"]["status"] = "open"
        q1 = resolve_poster_qrs(dual)
        dual["poster"]["qr_verified_hash"] = q1["fingerprint"]
        q2 = resolve_poster_qrs(dual)
        dual["registration"]["form_url"] = f"{scheme_s}{ex_host}/register-ags2028-v2"
        q3 = resolve_poster_qrs(dual)
        ok(
            q1["registration_url"] != q1["info_url"]
            and q2["qr_verified"] is True
            and q3["qr_verified"] is False
            and any("만료" in w for w in q3["warnings"]),
            "신청 QR · 안내 QR 분리 및 주소 변경 시 QR 확인 상태 자동 만료",
        )

        # (4) +3mm 도련/재단선 + 슬롯 초과 보류(cm2la-colloquium 5강) + 유효 PPI 계산
        bleed_site = tmp / "bleed-poster"
        shutil.copytree(example, bleed_site)
        bd = json.loads(json.dumps(dual))
        bd["poster"]["layout"] = "minds-orbit"
        bd["poster"]["bleed_mm"] = 3
        (bleed_site / "conference.json").write_text(json.dumps(bd, ensure_ascii=False), encoding="utf-8")
        p_doc, p_info = build_poster(bleed_site, layout="minds-orbit", size="A2", lang="both")
        ok(
            p_info["bleed_mm"] == 3
            and p_info["page_mm"] == (426, 600)
            and 'class="crop-marks"' in p_doc
            and "REGISTRATION" in p_doc and "WORKSHOP INFO" in p_doc
            and not EXTERNAL_FONT_RE.search(p_doc),
            "포스터 5(minds-orbit): 신청+안내 이중 QR·+3mm 도련/재단선·외부 글꼴 0건",
        )
        over = json.loads(json.dumps(dual))
        over["speakers"] = [{"id": f"sp-{i}", "name": {"ko": f"연사{i}", "en": f"Speaker {i}"}, "title": {"ko": f"강연 {i}", "en": f"Talk {i}"}} for i in range(1, 6)]
        over["program"] = [{"date": "2027-02-11", "items": [{"time": f"1{i}:00–1{i}:50", "title": {"ko": f"강연 {i}", "en": f"Talk {i}"}, "speaker_id": f"sp-{i}", "kind": "talk"} for i in range(1, 6)]}]
        pf_hold = check_poster_preflight(over, layout="cm2la-colloquium", size="A2")
        over["poster"]["overflow_mode"] = "curated_with_full_qr"
        pf_cur = check_poster_preflight(over, layout="cm2la-colloquium", size="A2")
        ok(pf_hold["status"] == "hold" and pf_cur["status"] == "warn", "슬롯 초과(4강 레이아웃에 5강 입력): 기본 인쇄 보류(hold) 및 요약+QR 전환(warn)")
        ok(compute_effective_ppi(1200, 1500, 100, 125) > 300 and compute_effective_ppi(300, 300, 297, 420) < 50, "래스터 이미지 실제 출력 크기 대비 유효 PPI 계산")

        # (5) JPEG EXIF 제거 + 공개 배포용 ZIP 사전 감사 vs 내부 인수인계 패키지 분리
        fake_jpeg = b"\xff\xd8\xff\xe1\x00\x10Exif\x00\x00GPSDATA!\xff\xdb\x00\x04\x00\x00\xff\xd9"
        stripped = strip_jpeg_exif(fake_jpeg)
        ok(b"Exif" not in stripped and stripped.startswith(b"\xff\xd8") and stripped.endswith(b"\xff\xd9"), "공개 배포용 JPEG APP1(EXIF/GPS) 세그먼트 제거")

        import bridge as BR
        zb = BR.make_zip(json.dumps(dual, ensure_ascii=False))
        aud = audit_public_zip(zb)
        hz = make_handover_zip(dual)
        with zipfile.ZipFile(io.BytesIO(hz)) as hzf:
            hnames = set(hzf.namelist())
            hmd = hzf.read("HANDOVER.md").decode("utf-8")
        ok(
            aud["ok"]
            and {"DO_NOT_PUBLISH_TO_GITHUB.txt", "HANDOVER.md", "ASSET_RIGHTS.json", "internal/conference.json"} <= hnames
            and "Owner 2인" in hmd and "오프라인 미확인" in hmd,
            "[홈페이지 게시용 ZIP] 사전 감사 통과 및 [내부 인수인계용 패키지] 완전 분리",
        )

        # (6) web/ai.js P0-6 유료 실행 격리 (예산 예약 원장·정산 미확인 잠금·PII 마스킹·부분 JSON 후보 병합)
        node_bin = "/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").is_file() else shutil.which("node")
        if node_bin:
            js_test = tmp / "test_ai_p06.mjs"
            ai_url = (ROOT / "web" / "ai.js").resolve().as_uri()
            js_test.write_text(f"""
const store = new Map();
globalThis.localStorage = {{
  getItem: (k) => store.has(k) ? store.get(k) : null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}};
globalThis.sessionStorage = {{ removeItem: () => {{}} }};
const AI = await import({json.dumps(ai_url)});
const assert = (c, m) => {{ if (!c) {{ console.error('FAIL:', m); process.exit(1); }} }};

// 1. 가짜 모델 제거 및 동적 선택 강제 확인
const s0 = AI.loadSettings();
assert(s0.model === '', 'hardcoded default model removed');
assert(!JSON.stringify(AI.PROVIDERS).includes('gpt-6-luna'), 'fake gpt-6-luna removed');

// 2. 발신 전 PII 마스킹
const red = AI.redactText(`문의: admin@example.org / 010-1234-5678\n_todo: 내부 확인`);
assert(!red.text.includes('admin@example.org') && !red.text.includes('010-1234-5678') && red.counts.total === 3, 'PII redaction works');

// 3. 원자적 예산 예약·중복 클릭 차단·정산 미확인 잠금 영속성
AI.resetLedger();
const s = {{ ...s0, provider: 'factchat', model: 'claude-sonnet-4-5', key: 'sk-test-1234567890', perCallLimit: 15, sessionLimit: 120 }};
let overErr = false;
try {{ AI.reserveBudget(s, 19); }} catch (e) {{ overErr = true; }}
assert(overErr, 'perCallLimit blocks >15 cr');

const tx = AI.reserveBudget(s, 4.5);
let dupErr = false;
try {{ AI.reserveBudget(s, 2.0); }} catch (e) {{ dupErr = true; }}
assert(dupErr, 'inFlight blocks duplicate click');

// 타임아웃/연결 중단 시 정산 미확인 잠금 유지 (새로고침 후에도 localStorage 보존)
AI.settleBudget(tx, s, null, Object.assign(new Error('timeout'), {{ ambiguousBilling: true }}));
const lg1 = AI.loadLedger();
assert(lg1.pendingSettlement && lg1.spentCredits === 4.5, 'pendingSettlement persisted on timeout');
let retryBlocked = false;
try {{ AI.reserveBudget(s, 1.0); }} catch (e) {{ retryBlocked = true; }}
assert(retryBlocked, 'auto-retry blocked while pendingSettlement active');

// 수동 미차감 확인 해제
AI.clearPendingSettlement(true);
assert(AI.loadLedger().spentCredits === 0 && !AI.loadLedger().pendingSettlement, 'manual settlement unlock works');

// FactChat 응답에 billing.deducted_credit 누락 시 정산 미확인 전환
const tx2 = AI.reserveBudget(s, 3.0);
AI.settleBudget(tx2, s, {{ content: [{{ type: 'text', text: '{{}}' }}] }}, null);
assert(!!AI.loadLedger().pendingSettlement, 'missing billing.deducted_credit triggers pendingSettlement');
AI.clearPendingSettlement(false);

// 4. 부분 JSON 복구 및 선택한 후보 그룹만 병합 (기존 입력 보호)
const cur = {{ slug: 'keep-slug', title: {{ ko: '기존 행사명', en: 'Keep Title' }}, venue: {{ name: {{ ko: '기존 장소', en: 'Keep Venue' }} }} }};
const broken = '{{"title": {{"ko": "새 행사명", "en": "New Title"}}, "dates": {{"start": "2028-10-19"}}, "venue": {{"name": {{"ko": "깨진';
const parsed = AI.parseJson(broken);
assert(parsed._partialRecovery && parsed.dates.start === '2028-10-19', 'partial JSON recovery works');
const merged = AI.mergeSelectedCandidates(cur, parsed, ['dates'], 'replace');
assert(merged.title.ko === '기존 행사명' && merged.venue.name.ko === '기존 장소' && merged.dates.start === '2028-10-19', 'selective candidate adoption preserves unchecked fields');
console.log('P06_NODE_OK');
""", encoding="utf-8")
            nr = subprocess.run([node_bin, str(js_test)], capture_output=True, text=True)
            ok(nr.returncode == 0 and "P06_NODE_OK" in nr.stdout, "web/ai.js P0-6(가짜 모델 제거·15/120 예산 원장·정산 미확인 잠금·PII 마스킹·부분 후보 채택)" + (f" — {nr.stderr}" if nr.returncode else ""))

        # 8. 작업지시서 4절 시안별 인수표 세부 검증 (7탭 포털·비동의 참석자 차단·단일 언어 전환기 숨김·겸임 역할·비공개 Zoom 차단·무후원 숨김·다중 탭 충돌 가드)
        import copy
        d_sec4 = copy.deepcopy(base_data)
        d_sec4["web_style"] = "qisk-society"
        d_sec4["participants"] = [
            {"name": {"ko": "공개동의참석자", "en": "Consented One"}, "affiliation": {"ko": "서울대", "en": "SNU"}, "public_consent": True},
            {"name": {"ko": "비공개비동의참석자", "en": "Secret Person"}, "affiliation": {"ko": "비공개소속", "en": "Hidden"}, "public_consent": False},
        ]
        d_sec4["past_events"] = [
            {"title": {"ko": "제1회 워크숍(링크있음)", "en": "1st Workshop"}, "url": f"{scheme_s}archive.{ex_host}/w1"},
            {"title": {"ko": "제2회 워크숍(평문만)", "en": "2nd Workshop"}, "url": ""},
        ]
        src_s4 = tmp / "src-sec4"
        dist_s4 = tmp / "dist-sec4"
        shutil.copytree(example, src_s4)
        (src_s4 / "conference.json").write_text(json.dumps(d_sec4, ensure_ascii=False), encoding="utf-8")
        build(src_s4, dist_s4, quiet=True)
        h_s4 = (dist_s4 / "index.html").read_text(encoding="utf-8")
        pub_s4 = (dist_s4 / "conference.json").read_text(encoding="utf-8")
        ok(
            'role: \'tablist\'' in h_s4 and 'ArrowRight' in h_s4 and 'aria-expanded' in h_s4 and 'detectBilingual' in h_s4,
            "웹 2·4·6 인수표: 단일 언어 전환기 자동 숨김·7탭 WAI-ARIA 키보드 전환·aria-expanded 초록 토글 포함",
        )
        ok(
            "공개동의참석자" in pub_s4 and "비공개비동의참석자" not in pub_s4 and "비공개비동의참석자" not in h_s4,
            "웹 5 및 P0-5.2 인수표: public_consent=true 참석자만 공개되고 비동의 참석자는 HTML·JSON 모두 0건",
        )

        # 포스터 2 겸임 표기, 포스터 3 비공개 Zoom 차단, 포스터 7 후원 0건 시 Sponsors 헤더 숨김
        d_pcheck = copy.deepcopy(base_data)
        dual_person = d_pcheck["speakers"][0]["name"]
        d_pcheck["committees"] = [{"name": {"ko": "조직위원회", "en": "Organizers"}, "members": [{"name": dual_person, "affiliation": {"ko": "서울대", "en": "SNU"}}]}]
        d_pcheck["sponsors"] = []
        d_pcheck["poster"] = {"layout": "husnu-watercolor", "size": "A3", "lang": "ko", "online_meeting": {"platform": "Zoom", "id": "999-SECRET-ZOOM", "public": False}}
        src_pc = tmp / "src-pcheck"
        shutil.copytree(example, src_pc)
        (src_pc / "conference.json").write_text(json.dumps(d_pcheck, ensure_ascii=False), encoding="utf-8")
        p2_doc, _ = build_poster(src_pc, layout="husnu-watercolor", size="A3", lang="ko")
        p3_doc, _ = build_poster(src_pc, layout="cm2la-colloquium", size="A3", lang="ko")
        p7_doc, _ = build_poster(src_pc, layout="dgt-tessellation", size="A3", lang="ko")
        ok("초청연사·조직위원" in p2_doc, "포스터 2(husnu-watercolor): 초청 연사·조직위원 겸임자 역할 명시")
        ok("999-SECRET-ZOOM" not in p3_doc and "PROGRAM &amp; INFO" in p3_doc, "포스터 3(cm2la-colloquium): 비공개 온라인 회의 ID 노출 차단 및 QR 라벨 일치")
        ok("<b>Sponsors</b>" not in p7_doc, "포스터 7(dgt-tessellation): 후원 기관 0건일 때 빈 Sponsors 제목 자동 숨김")

        main_js_txt = (ROOT / "web" / "main.js").read_text(encoding="utf-8")
        form_js_txt = (ROOT / "web" / "form.js").read_text(encoding="utf-8")
        ok("TAB_SESSION_ID" in main_js_txt and "window.addEventListener('storage'" in main_js_txt, "P0-1.4: 두 창 동시 편집 시 첫 편집 덮어쓰기 방지(revision/tabId 충돌 감지)")
        ok("3:4 크롭 미리보기" in form_js_txt and "aspect-ratio:3/4" in form_js_txt, "P0-5.2: 연사 이미지 3:4 크롭 미리보기 및 초점 위치 조정 UI 포함")

        # 9. Pyodide 가상 파일시스템(/repo 격리) 완전 재현 시험 — manifest.json 에 적힌 파일만으로 bridge 전 기능 작동 검증
        man_p = json.loads((ROOT / "web" / "manifest.json").read_text(encoding="utf-8"))
        iso_repo = tmp / "pyodide_repo"
        iso_work = tmp / "pyodide_work"
        for rel in man_p["files"]:
            dst = iso_repo / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / rel, dst)
        segno_site = iso_work / "vendor" / "site"
        segno_site.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(ROOT / man_p["vendor"]["segno"]) as wz:
            wz.extractall(segno_site)
        (iso_work / "assets").mkdir(parents=True, exist_ok=True)
        shutil.copytree(example / "assets", iso_work / "assets", dirs_exist_ok=True)
        iso_runner = tmp / "run_iso_pyodide.py"
        iso_runner.write_text(
            "import json, os, sys\n"
            f"sys.path.insert(0, {repr(str(segno_site))})\n"
            f"sys.path.insert(0, {repr(str(iso_repo / 'web'))})\n"
            "import bridge\n"
            f"ex = open({repr(str(example / 'conference.json'))}, encoding='utf-8').read()\n"
            "d = json.loads(ex)\n"
            "assert len(json.loads(bridge.themes_list())) >= 10\n"
            "al = json.loads(bridge.archetypes_list())\n"
            "assert len(al['web']) == 8 and len(al['poster']) == 7\n"
            "assert not json.loads(bridge.check(ex))['errors']\n"
            "for ws_item in al['web']:\n"
            "    d['web_style'] = ws_item['id']\n"
            "    pv = bridge.preview(json.dumps(d, ensure_ascii=False))\n"
            "    assert '<html' in pv.lower()\n"
            "for ps_item in al['poster']:\n"
            "    pr = json.loads(bridge.poster(ex, ps_item['id'], 'A2', 'both', '', True))\n"
            "    assert '@page' in pr['html']\n"
            "pf = json.loads(bridge.poster_preflight(ex, 'minds-orbit', 'A2'))\n"
            "assert 'status' in pf\n"
            "assert '초록집' in json.loads(bridge.abstract_book(ex, 'ko'))['html']\n"
            "assert 'CONFIG' in json.loads(bridge.registration_code(ex))['code']\n"
            "assert json.loads(bridge.audit_zip(ex))['ok'] is True\n"
            "assert len(bridge.make_zip(ex)) > 1000\n"
            "assert len(bridge.make_handover(ex)) > 500\n"
            "assert len(bridge.opendesign_bundle(ex, 'A3', 'ko')) > 1000\n"
            "print('PYODIDE_ISOLATED_FS_OK')\n",
            encoding="utf-8",
        )
        iso_env = {"PATH": os.environ.get("PATH", ""), "CONF_SITE_ROOT": str(iso_repo), "CONF_SITE_WORK": str(iso_work)}
        ir = subprocess.run([sys.executable, "-I", str(iso_runner)], env=iso_env, capture_output=True, text=True)
        ok(
            ir.returncode == 0 and "PYODIDE_ISOLATED_FS_OK" in ir.stdout,
            "Pyodide 가상 디스크(/repo 격리) 재현: web/manifest.json 파일만으로 bridge 전 기능(웹 8종·포스터 7종·ZIP·프리플라이트) 정상 작동"
            + (f" — {ir.stderr}" if ir.returncode else ""),
        )

    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def selftest_public_asset_pipeline():
    """작업지시서 2절·5.2절·6절(공개 안전) 회귀 시험."""
    import copy
    from preflight import audit_public_zip, pack_dir_to_zip_bytes

    PNG_1X1 = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc`\x00\x00"
        b"\x00\x02\x00\x01\xe5'\xde\xfc\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    tmp = Path(tempfile.mkdtemp(prefix="conf-pub-safe-"))
    try:
        example = ROOT / "sites" / "example-2027"
        base = json.loads((example / "conference.json").read_text(encoding="utf-8"))

        # (1) 2절 별도 재현 회귀: portrait_consent=false 사진 + 미참조 파일 + _todo 내부 경로 + 외부 심볼릭 링크
        src = tmp / "src"
        dist = tmp / "dist"
        shutil.copytree(example, src)
        (src / "assets" / "private.png").write_bytes(PNG_1X1)
        (src / "assets" / "unused.png").write_bytes(PNG_1X1)
        (src / "assets" / "memo-only.png").write_bytes(PNG_1X1)
        (src / "assets" / "consented.png").write_bytes(PNG_1X1)
        outside_secret = tmp / "outside-secret.png"
        outside_secret.write_bytes(PNG_1X1)
        try:
            os.symlink(outside_secret, src / "assets" / "ext-link.png")
            has_symlink = True
        except OSError:
            has_symlink = False

        d = copy.deepcopy(base)
        d["calendar_ics"] = True
        d["_todo"] = ["내부 확인용 파일 경로 assets/memo-only.png 는 절대 나가면 안 됨"]
        d["_internal"] = {"draft_asset": "assets/unused.png"}
        d["speakers"][0]["photo"] = "assets/private.png"
        d["speakers"][0]["portrait_consent"] = False
        d["speakers"][1]["photo"] = "assets/consented.png"
        d["speakers"][1]["portrait_consent"] = True
        if has_symlink:
            d["gallery"] = [{"src": "assets/ext-link.png", "caption": {"ko": "외부 링크", "en": "Ext"}}]
        (src / "conference.json").write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")

        # 이전 배포 잔여 파일 및 사용자 비관리 폴더(poster/) 보존 동시 시험
        (dist / "assets").mkdir(parents=True)
        (dist / "assets" / "stale-from-prev.pdf").write_bytes(b"stale")
        (dist / "poster").mkdir(parents=True)
        (dist / "poster" / "keep-poster.txt").write_text("keep", encoding="utf-8")

        build(src, dist, quiet=True)
        dist_files = sorted(p.relative_to(dist).as_posix() for p in dist.rglob("*") if p.is_file() and p.parts[0] != "poster")
        pub_json_txt = (dist / "conference.json").read_text(encoding="utf-8")
        pub_html_txt = (dist / "index.html").read_text(encoding="utf-8")
        ok(
            "assets/private.png" not in dist_files
            and "assets/unused.png" not in dist_files
            and "assets/memo-only.png" not in dist_files
            and "assets/ext-link.png" not in dist_files
            and "assets/stale-from-prev.pdf" not in dist_files
            and "assets/consented.png" in dist_files
            and "assets/conference.ics" in dist_files
            and ".nojekyll" in dist_files
            and "private.png" not in pub_json_txt
            and "private.png" not in pub_html_txt
            and "memo-only.png" not in pub_json_txt
            and (dist / "poster" / "keep-poster.txt").read_text(encoding="utf-8") == "keep",
            "공개 배포 폴더(--deploy): 비동의 사진·미참조·내부메모·외부 심볼릭링크·이전 잔여파일 0건 + 비관리 폴더 보존",
        )

        # (2) 만약 누군가 수동으로 assets/private.png 를 배포 ZIP 에 끼워 넣으면 audit_public_zip 이 errors 로 잡아내는지
        tampered = tmp / "tampered"
        shutil.copytree(dist, tampered)
        shutil.rmtree(tampered / "poster", ignore_errors=True)
        (tampered / "assets" / "private.png").write_bytes(PNG_1X1)
        bad_audit = audit_public_zip(pack_dir_to_zip_bytes(tampered))
        ok(
            not bad_audit["ok"] and any("private.png" in e for e in bad_audit["errors"]),
            "audit_public_zip: 공개 JSON 에 없는 비동의·미참조 파일(assets/private.png) 혼입 시 오류(errors) 검출",
        )

        # (3) CLI(--deploy) 와 브라우저(bridge.make_zip) 최종 ZIP 파일 목록 1:1 일치
        web_work = tmp / "bridge-work"
        os.environ["CONF_SITE_ROOT"] = str(ROOT)
        os.environ["CONF_SITE_WORK"] = str(web_work)
        if str(ROOT / "web") not in sys.path:
            sys.path.insert(0, str(ROOT / "web"))
        import importlib
        import bridge as BR
        importlib.reload(BR)
        (web_work / "assets").mkdir(parents=True, exist_ok=True)
        for f in (src / "assets").rglob("*"):
            if f.is_file() and not f.is_symlink():
                dst_f = web_work / "assets" / f.relative_to(src / "assets")
                dst_f.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, dst_f)
        d_no_sym = copy.deepcopy(d)
        d_no_sym["gallery"] = []
        (src / "conference.json").write_text(json.dumps(d_no_sym, ensure_ascii=False, indent=2), encoding="utf-8")
        dist_clean = tmp / "dist-clean"
        build(src, dist_clean, quiet=True)
        cli_list = sorted(p.relative_to(dist_clean).as_posix() for p in dist_clean.rglob("*") if p.is_file())
        br_zip = BR.make_zip(json.dumps(d_no_sym, ensure_ascii=False))
        with zipfile.ZipFile(io.BytesIO(br_zip)) as bzf:
            br_list = sorted(bzf.namelist())
        br_audit = audit_public_zip(br_zip)
        ok(
            cli_list == br_list and br_audit["ok"] and "assets/private.png" not in br_list and "assets/consented.png" in br_list,
            f"CLI(--deploy)와 브라우저(bridge.make_zip) 최종 공개 파일 목록 완전 일치 ({len(br_list)}개)",
        )

        # (4) 과거 동의값 비어 있는 사진: 원본 유지 + 재확인 대상 경고 + 공개본에서는 제외
        d_legacy = copy.deepcopy(base)
        d_legacy["speakers"][0]["photo"] = "assets/legacy-portrait.png"
        d_legacy["speakers"][0].pop("portrait_consent", None)
        e_leg, w_leg = validate(d_legacy)
        src_leg = tmp / "src-leg"
        dist_leg = tmp / "dist-leg"
        shutil.copytree(example, src_leg)
        (src_leg / "assets" / "legacy-portrait.png").write_bytes(PNG_1X1)
        (src_leg / "conference.json").write_text(json.dumps(d_legacy, ensure_ascii=False), encoding="utf-8")
        build(src_leg, dist_leg, quiet=True)
        orig_saved = json.loads((src_leg / "conference.json").read_text(encoding="utf-8"))
        ok(
            not e_leg
            and any("재확인 대상" in w for w in w_leg)
            and orig_saved["speakers"][0].get("photo") == "assets/legacy-portrait.png"
            and not (dist_leg / "assets" / "legacy-portrait.png").exists(),
            "과거 동의값 미입력 사진: 원본 경로 보존 + 재확인 대상 경고 + 재확인 전 공개 배포 제외",
        )

        # (5) 거부된 사진을 다른 필드(hero.image 등)에서도 참조하면 조용히 포함하지 않고 충돌 위치 안내
        d_conflict = copy.deepcopy(base)
        d_conflict["speakers"][0]["photo"] = "assets/private.png"
        d_conflict["speakers"][0]["portrait_consent"] = False
        d_conflict["hero"] = {"image": "assets/private.png", "credit": {"ko": "", "en": ""}}
        e_conf, _ = validate(d_conflict)
        ok(
            any("충돌" in e and "speakers[0].photo" in e and "hero.image" in e for e in e_conf),
            "거부된 사진 타 필드 중복 참조 시 충돌 위치(speakers[0].photo ↔ hero.image) 명시적 차단",
        )

        # (6) 상위 경로(..) 참조 차단
        d_trav = copy.deepcopy(base)
        d_trav["downloads"] = [{"label": {"ko": "비밀", "en": "Secret"}, "url": "assets/../conference.json"}]
        e_trav, _ = validate(d_trav)
        ok(any("상위 경로" in e for e in e_trav), "공개 자산 필드 상위 경로(..) 참조 차단")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
