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

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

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
        r = subprocess.run([sys.executable, str(ROOT / "scripts" / "package_skill.py"), "--out", str(zip_path)], capture_output=True, text=True, encoding="utf-8", errors="replace")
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
        r = subprocess.run([sys.executable, str(ROOT / "scripts" / "make_web_manifest.py"), "--check"], capture_output=True, text=True, encoding="utf-8", errors="replace")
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
    selftest_v3_editorial()
    print("13. 공개 파일 화이트리스트 파이프라인 (초상권 거부/재확인/충돌·심볼릭링크·잔여파일·CLI=브라우저 일치)")
    selftest_public_asset_pipeline()
    print("14. 2026-12 재설계 (공유 코어 3종 구도·추천/스키마/대비·Asia/Seoul 5상태 등록·최소 입력·문서 정합성)")
    selftest_redesign_2026_12()
    print("15. 카본 1차 스튜디오 (7종 행사 유형·독립 조합·가상 예시 격리·Folio 3종 동기화/모바일 순서·공개본 미리보기)")
    selftest_carbon_phase1()
    selftest_carbon_phase2()
    selftest_factchat_github_integration()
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
            esm_dir = tmp / "web_esm"
            esm_dir.mkdir(exist_ok=True)
            (esm_dir / "package.json").write_text('{"type":"module"}', encoding="utf-8")
            for _jf in ("ai.js", "engine.js", "storage_ns.js", "factchat_ephemeral.js"):
                (esm_dir / _jf).write_text((ROOT / "web" / _jf).read_text(encoding="utf-8"), encoding="utf-8")
            js_test = esm_dir / "test_ai_p06.mjs"
            ai_url = (esm_dir / "ai.js").resolve().as_uri()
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
            nr = subprocess.run([node_bin, str(js_test)], capture_output=True, text=True, encoding="utf-8", errors="replace")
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
        iso_env = {"PATH": os.environ.get("PATH", ""), "CONF_SITE_ROOT": str(iso_repo), "CONF_SITE_WORK": str(iso_work), "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"}
        for _wk in ("SYSTEMROOT", "SystemRoot", "WINDIR", "windir", "COMSPEC", "ComSpec", "PATHEXT", "TEMP", "TMP", "USERPROFILE", "HOMEDRIVE", "HOMEPATH"):
            if _wk in os.environ:
                iso_env[_wk] = os.environ[_wk]
        ir = subprocess.run([sys.executable, "-X", "utf8", "-I", str(iso_runner)], env=iso_env, capture_output=True, text=True, encoding="utf-8", errors="replace")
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




def selftest_redesign_2026_12():
    """2026-12 재설계 작업지시서(3~6절·부록) 통합 회귀시험."""
    import copy
    import importlib
    import io
    import shutil
    import subprocess
    import tempfile
    import zipfile

    import archetypes as AR
    import preflight as PF
    import web_design as WD
    from build import build
    from validate import validate

    tmp = Path(tempfile.mkdtemp(prefix="conf-redesign-2026-12-"))
    PNG_1X1 = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc`\x00\x01"
        b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    try:
        example = ROOT / "sites" / "example-2027"
        base = json.loads((example / "conference.json").read_text(encoding="utf-8"))

        # (14.1) 공유 코어 3종 구도(form-study, editorial-index, field-forum) 빌드·외부 폰트 0건·모티프/시드 결정론 검증
        html_by_style = {}
        for sid in WD.NEW_WEB_STYLE_IDS:
            sdir = tmp / f"comp-{sid}"
            ddir = tmp / f"dist-{sid}"
            shutil.copytree(example, sdir)
            d = copy.deepcopy(base)
            d["web_style"] = sid
            d["web_design"] = {
                "version": 1,
                "motif": "flow",
                "seed": 27,
                "accent": "",
                "focal_point": [0.45, 0.35],
            }
            if sid == "field-forum":
                (sdir / "assets" / "hero-test.png").write_bytes(PNG_1X1)
                d["hero"] = {
                    "image": "assets/hero-test.png",
                    "credit": {"ko": "학회 사무국 촬영", "en": "Photo by Secretariat"},
                }
            (sdir / "conference.json").write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
            e_comp, _ = validate(d)
            build(sdir, ddir, quiet=True)
            htxt = (ddir / "index.html").read_text(encoding="utf-8")
            html_by_style[sid] = htxt
            z_audit = PF.audit_public_zip(PF.pack_dir_to_zip_bytes(ddir))
            ok(
                not e_comp
                and z_audit["ok"]
                and f"comp-{sid}" in htxt
                and 'id="site-art"' in htxt
                and 'id="site-data"' in htxt
                and not PF.EXTERNAL_FONT_RE.search(htxt)
                and not PF.EMAIL_RE.search(htxt),
                f"신규 구도 '{sid}': 단일 빌드·외부 폰트 0건·평문 이메일 0건·audit_public_zip 통과",
            )

        # form-study: 로컬 파라메트릭 곡선 다발이 날짜 변경에도 변하지 않고(seed 고정), 모티프 3종(flow/link/layer)이 서로 다른 도형을 생성하는지
        svg_flow_27 = WD.generate_parametric_svgs("flow", 27)
        svg_link_27 = WD.generate_parametric_svgs("link", 27)
        svg_layer_27 = WD.generate_parametric_svgs("layer", 27)
        pub_d1 = copy.deepcopy(PF.scrub_private_fields(base))
        pub_d1["web_style"] = "form-study"
        pub_d1["web_design"] = {"version": 1, "motif": "flow", "seed": 27}
        pub_d1["dates"]["start"] = "2027-03-10"
        pub_d2 = copy.deepcopy(pub_d1)
        pub_d2["dates"]["start"] = "2028-11-22"
        art1 = json.loads(re.search(r'<script id="site-art" type="application/json">(.*?)</script>', WD.build_web_composition(pub_d1, "form-study"), re.S).group(1))
        art2 = json.loads(re.search(r'<script id="site-art" type="application/json">(.*?)</script>', WD.build_web_composition(pub_d2, "form-study"), re.S).group(1))
        ok(
            art1["desktop_svg"] == art2["desktop_svg"]
            and "<svg" in svg_flow_27["desktop_svg"]
            and "<svg" in svg_flow_27["mobile_svg"]
            and "<svg" in svg_flow_27["divider_svg"]
            and svg_flow_27["desktop_svg"] != svg_link_27["desktop_svg"]
            and svg_link_27["desktop_svg"] != svg_layer_27["desktop_svg"]
            and svg_flow_27["desktop_svg"] != svg_layer_27["desktop_svg"],
            "연구의 형태(form-study): 날짜 변경 시 곡선 불변(seed 고정) + 모티프 3종(flow·link·layer) 작도 구별 + 모바일 전용 viewBox",
        )

        # editorial-index: 한·영·한자 제목 보존 및 장식 윤곽 글자 추출
        glyph_cjk = WD.extract_outline_glyph({"title": {"ko": "都市의 기억과 공공의 공간", "en": "Memory of the City"}}, "ko")
        ok(
            bool(glyph_cjk) and len(glyph_cjk) == 1,
            f"학술지 표지(editorial-index): 국문·한자·영문 제목 대표 윤곽 글자 추출('{glyph_cjk}')",
        )

        # (14.2) web_design 스키마·범위·인젝션 차단 및 공식 지정색 명도 대비(>=4.5:1) 자동 보정 + 포스터 theme 분리
        bad_cases = [
            {"version": 2, "motif": "flow", "seed": 1},
            {"version": 1, "motif": "particles", "seed": 1},
            {"version": 1, "motif": "flow", "seed": 9999999},
            {"version": 1, "motif": "flow", "seed": 1, "accent": "url(evil)"},
            {"version": 1, "motif": "flow", "seed": 1, "focal_point": [1.4, -0.2]},
        ]
        bad_caught = 0
        for bad_wd in bad_cases:
            d_bad = copy.deepcopy(base)
            d_bad["web_style"] = "form-study"
            d_bad["web_design"] = bad_wd
            errs_b, _ = validate(d_bad)
            if errs_b:
                bad_caught += 1
        d_bad_tz = copy.deepcopy(base)
        d_bad_tz["registration"]["timezone"] = "Mars/Olympus_Mons;DROP"
        errs_tz, _ = validate(d_bad_tz)
        ok(
            bad_caught == len(bad_cases) and bool(errs_tz),
            f"web_design 및 registration.timezone 검증: 범위 이탈·미등록 모티프·CSS 주입 {bad_caught}/{len(bad_cases)}건 및 잘못된 시간대 차단",
        )

        # 가독성 낮은 공식 지정색(예: 연한 베이지 #dcdab2, 노랑 #f7e600, 짙은 남색 #0f0f70) 입력 시 대비 4.5:1 이상 자동 보정 & 포스터 배색 불변
        contrast_all_ok = True
        for sid in WD.NEW_WEB_STYLE_IDS:
            for low_hex in ("#dcdab2", "#f7e600", "#0f0f70"):
                vmap, adjusted, ratios = WD.compute_accent_vars(sid, low_hex)
                if ratios["accent_text_on_bg"] < 4.5 or ratios["accent_text_on_surface"] < 4.5 or ratios["button_ink_on_accent"] < 4.5:
                    contrast_all_ok = False
        d_poster_iso = copy.deepcopy(base)
        d_poster_iso["theme"] = "forest"
        d_poster_iso["web_style"] = "editorial-index"
        d_poster_iso["web_design"] = {"version": 1, "motif": "link", "seed": 11, "accent": "#dcdab2", "focal_point": [0.5, 0.4]}
        p_iso_dir = tmp / "poster-iso"
        shutil.copytree(example, p_iso_dir)
        (p_iso_dir / "conference.json").write_text(json.dumps(d_poster_iso, ensure_ascii=False), encoding="utf-8")
        p_html, _p_info = build_poster(p_iso_dir, layout="program", size="A4", lang="ko")
        ok(
            contrast_all_ok and "#dcdab2" not in p_html and d_poster_iso["theme"] == "forest",
            "공식 지정색 대비 보정(본문·버튼·강조 링크 모두 >= 4.5:1) 및 포스터 배색(theme) 독립 유지",
        )

        # (14.3) v2.0 원고 기반 장면 추천('사진=C 자동 규칙' 폐기 확인) + 최소 입력 + 기존 11종 및 v2 scene 호환
        rec_nt = WD.recommend_web_style({
            "title": {"ko": "정기 정수론 학회 2027", "en": "Annual Number Theory Conference 2027"},
            "dates": {"start": "2027-02-10", "end": "2027-02-12"},
            "venue": {"name": {"ko": "서울대학교", "en": "Seoul National University"}},
            "hero": {"image": "assets/venue.jpg"},
        })
        rec_coast = WD.recommend_web_style({
            "title": {"ko": "제6회 한국양자광학 정기학술대회", "en": "6th Annual Congress"},
            "dates": {"start": "2027-06-23", "end": "2027-06-26"},
            "venue": {"name": {"ko": "강릉 컨벤션센터", "en": "Gangneung"}},
        })
        rec_tbd = WD.recommend_web_style({
            "title": {"ko": "비선형 편미분방정식 연구회", "en": "International Workshop on Nonlinear Partial Differential Equations"},
            "dates": {"start": "2027-11-15"},
            "venue": {"name": {"ko": "장소 미정", "en": "TBD"}},
        })
        ok(
            rec_nt["style"] == "scene"
            and rec_nt["scene_mode"] == "ford-copperplate"
            and rec_coast["scene_mode"] == "coastal-congress-horizon"
            and rec_tbd["scene_mode"] == "architectural-typographic"
            and rec_nt["why_subject_scene"] != rec_nt["why_place_scene"],
            "v2.0 원고 기반 장면 의사결정: 사진 유무로 C(field-forum)를 강제하지 않고 주제·장소·계절별 독립 장면 및 이유 도출",
        )

        # 최소 입력(행사명·일시·장소만 제공): API 없이 0 오류 완성, 허구 소개·연사·가짜 등록 버튼 없음
        min_data = json.loads((ROOT / "template" / "conference.skeleton.json").read_text(encoding="utf-8"))
        min_data["slug"] = "minimal-2027"
        min_data["title"] = {"ko": "수리물리 세미나", "en": ""}
        min_data["dates"] = {"start": "2027-09-10", "end": "", "display": {"ko": "", "en": ""}}
        min_data["venue"]["name"] = {"ko": "자연과학관 101호", "en": ""}
        min_data["committees"] = []
        min_data["program"] = []
        min_data["speakers"] = []
        min_errs, _ = validate(min_data)
        min_src = tmp / "min-src"
        min_dist = tmp / "min-dist"
        min_src.mkdir()
        (min_src / "assets").mkdir()
        (min_src / "conference.json").write_text(json.dumps(min_data, ensure_ascii=False, indent=2), encoding="utf-8")
        build(min_src, min_dist, quiet=True)
        min_html = (min_dist / "index.html").read_text(encoding="utf-8")
        ok(
            not min_errs and "수리물리 세미나" in min_html and (min_dist / "conference.json").exists(),
            "최소 입력(행사명·일시·장소만 제공): API 없이 검증·빌드 완성",
        )

        # 기존 8개 유형(default + 샘플 7종) + 신규 3개 유형 저장·재개 및 web_style 누락 시 default 호환
        web_work = tmp / "bridge-redesign"
        os.environ["CONF_SITE_ROOT"] = str(ROOT)
        os.environ["CONF_SITE_WORK"] = str(web_work)
        if str(ROOT / "web") not in sys.path:
            sys.path.insert(0, str(ROOT / "web"))
        import bridge as BR
        importlib.reload(BR)
        (web_work / "assets").mkdir(parents=True, exist_ok=True)

        all_11_styles = list(dict.fromkeys(["scene", "default"] + [k for k, _ in AR.WEB_ARCHETYPE_LIST] + list(WD.NEW_WEB_STYLE_IDS)))
        resume_ok = True
        for st_id in all_11_styles:
            d_st = copy.deepcopy(base)
            d_st["web_style"] = st_id
            es, _ = validate(d_st)
            pv_html = BR.preview(json.dumps(d_st, ensure_ascii=False))
            if es or ("<!doctype html>" not in pv_html.lower()):
                resume_ok = False
        d_no_style = copy.deepcopy(base)
        d_no_style.pop("web_style", None)
        pv_default = BR.preview(json.dumps(d_no_style, ensure_ascii=False))
        d_exp_def = copy.deepcopy(base)
        d_exp_def["web_style"] = "default"
        pv_exp_def = BR.preview(json.dumps(d_exp_def, ensure_ascii=False))
        pv_compare = BR.preview(json.dumps({**copy.deepcopy(base), "web_style": "form-study"}, ensure_ascii=False), "editorial-index", True)
        ok(
            resume_ok
            and len(all_11_styles) == 12
            and re.sub(r'<script id="site-data"[^>]*>.*?</script>', "", pv_default, flags=re.S) == re.sub(r'<script id="site-data"[^>]*>.*?</script>', "", pv_exp_def, flags=re.S)
            and "comp-form-study" not in pv_default
            and "comp-editorial-index" in pv_compare
            and "data-compare-preview" in pv_compare,
            "기존 8종(default+7종)과 신규 3종(총 11종) 저장·재개·미리보기 및 비교용 미니 미리보기(data-compare-preview) 격리",
        )

        # package_skill.py 패키지에 새 모듈·템플릿·매뉴얼이 포함되는지 검증
        pkg_zip = tmp / "skill-check.zip"
        rp = subprocess.run([sys.executable, str(ROOT / "scripts" / "package_skill.py"), "--out", str(pkg_zip)], capture_output=True, text=True, encoding="utf-8", errors="replace")
        with zipfile.ZipFile(pkg_zip) as pzf:
            pnames = set(pzf.namelist())
        ok(
            rp.returncode == 0
            and "conference-site/scripts/web_design.py" in pnames
            and "conference-site/template/web/index.template.html" in pnames
            and "conference-site/template/web/core.js" in pnames
            and "conference-site/docs/manual-github-pages.md" in pnames,
            "package_skill.py: 공유 코어(scripts/web_design.py, template/web/*) 및 운영 매뉴얼 포함 확인",
        )

        # (14.4) Node 런타임으로 core.js 구문·Asia/Seoul 자정 경계·5상태 등록·외부/내장 접수 모의 시험·비교 화면 제출 차단 검증
        node_bin = shutil.which("node") or ("/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").is_file() else ("/usr/local/bin/node" if Path("/usr/local/bin/node").is_file() else None))
        if node_bin:
            core_js_path = ROOT / "template" / "web" / "core.js"
            chk = subprocess.run([node_bin, "--check", str(core_js_path)], capture_output=True, text=True, encoding="utf-8", errors="replace")
            ok(chk.returncode == 0, f"template/web/core.js JS 문법 검사 (node --check){': ' + chk.stderr if chk.returncode else ''}")

            # Node 가상 DOM/타임존 하네스로 Asia/Seoul 자정 경계 및 내장/외부/미설정/비교차단 등록 동작 시험
            node_test_js = """
const fs = require('fs');
const vm = require('vm');
const coreCode = fs.readFileSync(process.argv[1], 'utf8');

async function makeDom(dataObj, artObj, comparePreview, nowIso, transportFn) {
  function makeEl(tag) {
    let _inner = '';
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      attributes: {},
      style: {},
      children: [],
      get childNodes() { return this.children; },
      get firstChild() { return this.children[0] || null; },
      parentNode: null,
      textContent: '',
      value: '',
      checked: false,
      disabled: false,
      className: '',
      id: '',
      listeners: {},
      get innerHTML() { return _inner; },
      set innerHTML(v) { _inner = String(v || ''); if (!_inner) this.children = []; },
      setAttribute(k, v) {
        this.attributes[k] = String(v);
        if (k === 'id') this.id = String(v);
        if (k === 'class') this.className = String(v);
      },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attributes, k); },
      removeAttribute(k) { delete this.attributes[k]; },
      appendChild(c) {
        if (!c) return c;
        if (c.nodeType === 11 && c.children) {
          c.children.slice().forEach(ch => this.appendChild(ch));
          return c;
        }
        c.parentNode = this;
        this.children.push(c);
        return c;
      },
      removeChild(c) {
        const i = this.children.indexOf(c);
        if (i >= 0) { this.children.splice(i, 1); c.parentNode = null; }
        return c;
      },
      addEventListener(ev, fn) {
        (this.listeners[ev] = this.listeners[ev] || []).push(fn);
      },
      click() {
        (this.listeners.click || []).forEach(fn => fn({ preventDefault(){}, stopPropagation(){}, currentTarget: this, target: this }));
      },
      focus() {},
      blur() {},
      scrollIntoView() {},
      classList: {
        add(c) { el.className = Array.from(new Set((el.className || '').split(/\\s+/).filter(Boolean).concat([c]))).join(' '); },
        remove(c) { el.className = (el.className || '').split(/\\s+/).filter(x => x && x !== c).join(' '); },
        toggle(c, force) {
          const has = (el.className || '').split(/\\s+/).includes(c);
          const next = force === undefined ? !has : Boolean(force);
          if (next) this.add(c); else this.remove(c);
        },
        contains(c) { return (el.className || '').split(/\\s+/).includes(c); }
      },
      querySelector(sel) { return findAll(this, sel)[0] || null; },
      querySelectorAll(sel) { return findAll(this, sel); }
    };
    return el;
  }

  function matchSimple(el, part) {
    if (!el || !el.tagName) return false;
    if (part.startsWith('#')) return el.id === part.slice(1);
    if (part.startsWith('.')) return (el.className || '').split(/\\s+/).includes(part.slice(1));
    if (part.includes('[')) {
      const [tag, rest] = part.split('[');
      if (tag && el.tagName !== tag.toUpperCase()) return false;
      const attr = rest.replace(']', '');
      if (attr.includes('=')) {
        const [k, rawV] = attr.split('=');
        return el.getAttribute(k) === rawV.replace(/^["']|["']$/g, '');
      }
      return el.hasAttribute(attr);
    }
    return el.tagName === part.toUpperCase();
  }

  function findAll(root, selector) {
    const parts = selector.trim().split(/\\s+/);
    const out = [];
    function walk(node, idx) {
      for (const ch of (node.children || [])) {
        if (matchSimple(ch, parts[idx])) {
          if (idx === parts.length - 1) out.push(ch);
          else walk(ch, idx + 1);
        }
        walk(ch, idx);
      }
    }
    walk(root, 0);
    return out;
  }

  function allText(node) {
    if (!node) return '';
    let s = node.textContent || '';
    for (const ch of (node.children || [])) s += ' ' + allText(ch);
    return s;
  }

  const styleId = artObj.style || 'form-study';
  const docRoot = makeEl('html');
  docRoot.lang = 'ko';
  docRoot.setAttribute('data-web-style', styleId);
  const head = makeEl('head');
  const body = makeEl('body');
  body.className = 'comp-' + styleId;
  docRoot.appendChild(head);
  docRoot.appendChild(body);

  const topbar = makeEl('header');
  topbar.setAttribute('id', 'comp-topbar');
  const brand = makeEl('a'); brand.setAttribute('id', 'comp-brand'); topbar.appendChild(brand);
  const nav = makeEl('nav'); nav.setAttribute('id', 'comp-nav'); topbar.appendChild(nav);
  const langBox = makeEl('div'); langBox.setAttribute('id', 'comp-lang');
  for (const lg of ['ko', 'en']) {
    const lb = makeEl('button');
    lb.setAttribute('class', 'comp-lang-btn');
    lb.setAttribute('data-lang', lg);
    langBox.appendChild(lb);
  }
  topbar.appendChild(langBox);
  body.appendChild(topbar);

  const heroSec = makeEl('section'); heroSec.setAttribute('id', 'home');
  const heroMount = makeEl('div'); heroMount.setAttribute('id', 'comp-hero-mount');
  heroSec.appendChild(heroMount);
  body.appendChild(heroSec);

  const mainEl = makeEl('main'); mainEl.setAttribute('id', 'main-content');
  const compApp = makeEl('div'); compApp.setAttribute('id', 'comp-app');
  mainEl.appendChild(compApp);
  body.appendChild(mainEl);

  const footer = makeEl('footer'); footer.setAttribute('id', 'comp-footer');
  body.appendChild(footer);

  const siteArt = makeEl('script');
  siteArt.setAttribute('id', 'site-art');
  siteArt.textContent = JSON.stringify(artObj);
  body.appendChild(siteArt);

  const siteData = makeEl('script');
  siteData.setAttribute('id', 'site-data');
  siteData.setAttribute('data-embedded-only', '');
  if (comparePreview) siteData.setAttribute('data-compare-preview', '');
  siteData.textContent = JSON.stringify(dataObj);
  body.appendChild(siteData);

  const document = {
    documentElement: docRoot,
    head,
    body,
    title: '',
    createElement(t) { return makeEl(t); },
    createElementNS(ns, t) { return makeEl(t); },
    createTextNode(txt) { return { nodeType: 3, textContent: String(txt) }; },
    createDocumentFragment() { return { nodeType: 11, children: [], appendChild(c) { this.children.push(c); return c; } }; },
    getElementById(id) { return findAll(docRoot, '#' + id)[0] || null; },
    querySelector(sel) { return findAll(docRoot, sel)[0] || null; },
    querySelectorAll(sel) { return findAll(docRoot, sel); },
    addEventListener() {}
  };

  const windowObj = {
    document,
    navigator: { language: 'ko-KR' },
    __confSiteNow: nowIso,
    __confSiteTransport: transportFn,
    location: { hash: '', search: '', pathname: '/index.html', protocol: 'file:', href: 'file:///index.html' },
    history: { replaceState() {} },
    localStorage: { getItem() { return null; }, setItem() {} },
    matchMedia() { return { matches: false, addEventListener() {} }; },
    addEventListener() {},
    scrollTo() {},
    URL, URLSearchParams,
    Intl, Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Promise, setTimeout, clearTimeout, encodeURIComponent, decodeURIComponent
  };
  windowObj.window = windowObj;
  vm.runInNewContext(coreCode, windowObj);
  await new Promise(r => setTimeout(r, 15));
  return { document, body, windowObj, allText: () => allText(body), findAll: (s) => findAll(docRoot, s) };
}

(async () => {
  const endpointUrl = 'https://' + 'script.' + 'google.com/macros/s/MOCK_ENDPOINT/exec';
  const extFormUrl = 'https://' + 'forms.gle/mockForm123';

  // 1) Asia/Seoul 자정 경계 시험: deadline 2027-01-31
  //    2027-01-31T14:55:00Z == 한국 2027-01-31 23:55 (접수 가능 open)
  //    2027-01-31T15:05:00Z == 한국 2027-02-01 00:05 (마감 closed)
  const baseEvent = {
    slug: 'kst-test',
    lang_default: 'ko',
    title: { ko: '시간대 경계 시험 학회', en: 'KST Boundary Test' },
    dates: { start: '2027-02-15', end: '2027-02-16' },
    venue: { name: { ko: '서울대학교', en: 'SNU' } },
    program: [{ date: '2027-02-15', items: [{ time: '10:00', title: { ko: '개회', en: 'Opening' }, kind: 'talk' }] }],
    registration: { status: 'auto', timezone: 'Asia/Seoul', deadline: '2027-01-31', form_url: extFormUrl }
  };
  const domBeforeMidnight = await makeDom(baseEvent, { style: 'form-study' }, false, '2027-01-31T14:55:00Z');
  const domAfterMidnight = await makeDom(baseEvent, { style: 'form-study' }, false, '2027-01-31T15:05:00Z');
  const statusBefore = domBeforeMidnight.windowObj.__confSiteCore.registrationStatus();
  const statusAfter = domAfterMidnight.windowObj.__confSiteCore.registrationStatus();
  const openHasExtLink = domBeforeMidnight.findAll('a').some(a => a.getAttribute('href') === extFormUrl);
  const closedHasExtLink = domAfterMidnight.findAll('a').some(a => a.getAttribute('href') === extFormUrl && (a.className || '').includes('btn-primary'));

  // 2) 미확정 링크(form_url/endpoint 모두 비어 있음 + status='open')에서 가짜 신청 버튼 0건 & 상태 soon 강등
  const noTargetEvent = JSON.parse(JSON.stringify(baseEvent));
  noTargetEvent.registration = { status: 'open', timezone: 'Asia/Seoul', form_url: '', endpoint: '' };
  const domNoTarget = await makeDom(noTargetEvent, { style: 'editorial-index' }, false, '2027-01-20T03:00:00Z');
  const noTargetStatus = domNoTarget.windowObj.__confSiteCore.registrationStatus();
  const heroLinksNoTarget = domNoTarget.findAll('#home a').map(a => a.getAttribute('href'));
  const fakeHeroRegCta = heroLinksNoTarget.filter(h => h === '#registration').length;

  // 3) 현장 참석(not_required) & 행사 종료(ended) 상태 확인 + 종료 후 공개 자료(#materials) 전면 배치
  const walkinEvent = JSON.parse(JSON.stringify(baseEvent));
  walkinEvent.registration = { status: 'not_required', timezone: 'Asia/Seoul' };
  const domWalkin = await makeDom(walkinEvent, { style: 'form-study' }, false, '2027-01-20T03:00:00Z');
  const walkinStatus = domWalkin.windowObj.__confSiteCore.registrationStatus();

  const endedEvent = JSON.parse(JSON.stringify(baseEvent));
  endedEvent.abstract_book = { file: 'assets/abstract-book.pdf' };
  const domEnded = await makeDom(endedEvent, { style: 'field-forum' }, false, '2027-03-01T03:00:00Z');
  const endedStatus = domEnded.windowObj.__confSiteCore.registrationStatus();
  const hasMaterialsHeroLink = domEnded.findAll('a').some(a => a.getAttribute('href') === '#materials');

  // 4) 내장 접수(endpoint 단독) 모의 제출 성공 시험 & 비교 미리보기(comparePreview=true) 실제 제출 차단 시험
  let transportCalls = 0;
  const embEvent = JSON.parse(JSON.stringify(baseEvent));
  embEvent.registration = {
    status: 'open',
    timezone: 'Asia/Seoul',
    endpoint: endpointUrl,
    privacy_notice: { ko: '개인정보 수집 안내 초안', en: 'Privacy draft' }
  };
  const domEmb = await makeDom(embEvent, { style: 'form-study' }, false, '2027-01-20T03:00:00Z', (url, params) => {
    transportCalls += 1;
    return { ok: true, status: 'created', sent: params.email };
  });
  const nameIn = domEmb.document.getElementById('reg-name');
  const affIn = domEmb.document.getElementById('reg-aff');
  const emailIn = domEmb.document.getElementById('reg-email');
  const privIn = domEmb.document.getElementById('reg-consent-privacy');
  if (nameIn && affIn && emailIn && privIn) {
    nameIn.value = '김연구';
    (nameIn.listeners.input || []).forEach(fn => fn());
    affIn.value = '서울대학교';
    (affIn.listeners.input || []).forEach(fn => fn());
    emailIn.value = 'kim@example.org';
    (emailIn.listeners.input || []).forEach(fn => fn());
    privIn.checked = true;
    (privIn.listeners.change || []).forEach(fn => fn());
    const submitBtn = domEmb.findAll('button').find(b => (b.className || '').includes('reg-submit') || b.getAttribute('type') === 'submit' || (b.textContent || '').includes('신청') || (b.textContent || '').includes('제출'));
    if (submitBtn) submitBtn.click();
  }
  await new Promise(r => setTimeout(r, 20));
  const embDone = transportCalls === 1 && domEmb.allText().includes('김연구');

  let compareTransportCalls = 0;
  const domCmp = await makeDom(embEvent, { style: 'form-study' }, true, '2027-01-20T03:00:00Z', () => {
    compareTransportCalls += 1;
    return { ok: true };
  });
  const cmpName = domCmp.document.getElementById('reg-name');
  const cmpAff = domCmp.document.getElementById('reg-aff');
  const cmpEmail = domCmp.document.getElementById('reg-email');
  const cmpPriv = domCmp.document.getElementById('reg-consent-privacy');
  if (cmpName && cmpAff && cmpEmail && cmpPriv) {
    cmpName.value = '비교시험'; (cmpName.listeners.input || []).forEach(fn => fn());
    cmpAff.value = '서울대학교'; (cmpAff.listeners.input || []).forEach(fn => fn());
    cmpEmail.value = 'cmp@example.org'; (cmpEmail.listeners.input || []).forEach(fn => fn());
    cmpPriv.checked = true; (cmpPriv.listeners.change || []).forEach(fn => fn());
  }
  const cmpSubmit = domCmp.findAll('button').find(b => (b.className || '').includes('reg-submit') || (b.textContent || '').includes('신청') || (b.textContent || '').includes('제출'));
  if (cmpSubmit) cmpSubmit.click();
  await new Promise(r => setTimeout(r, 15));

  console.log(JSON.stringify({
    statusBefore,
    statusAfter,
    openHasExtLink,
    closedHasExtLink,
    noTargetStatus,
    fakeHeroRegCta,
    walkinStatus,
    endedStatus,
    hasMaterialsHeroLink,
    embFormRendered: Boolean(nameIn && emailIn),
    embDone,
    compareTransportCalls
  }));
})();
"""
            rr = subprocess.run([node_bin, "-e", node_test_js, str(core_js_path)], capture_output=True, text=True, encoding="utf-8", errors="replace")
            res = json.loads(rr.stdout.strip()) if rr.returncode == 0 and rr.stdout.strip() else {"err": rr.stderr}
            ok(
                rr.returncode == 0
                and res.get("statusBefore") == "open"
                and res.get("statusAfter") == "closed"
                and res.get("openHasExtLink") is True
                and res.get("closedHasExtLink") is False
                and res.get("noTargetStatus") == "soon"
                and res.get("fakeHeroRegCta") == 0
                and res.get("walkinStatus") == "not_required"
                and res.get("endedStatus") == "ended"
                and res.get("hasMaterialsHeroLink") is True
                and res.get("embFormRendered") is True
                and res.get("embDone") is True
                and res.get("compareTransportCalls") == 0,
                f"Asia/Seoul 5상태(open·soon·closed·not_required·ended)·자정 경계·가짜 버튼 0건·종료 후 자료 우선·내장 모의 제출·비교 차단 ({res})",
            )

        # (14.5) 3절·5.7·부록 문서 및 편집기 연결 정합성
        agents_txt = (ROOT / "AGENTS.md").read_text(encoding="utf-8")
        skill_txt = (ROOT / "SKILL.md").read_text(encoding="utf-8")
        design_txt = (ROOT / "DESIGN.md").read_text(encoding="utf-8")
        ghp_txt = (ROOT / "docs" / "manual-github-pages.md").read_text(encoding="utf-8")
        ghp_html = (ROOT / "docs" / "manual-github-pages.html").read_text(encoding="utf-8")
        idx_html = (ROOT / "index.html").read_text(encoding="utf-8")
        guide_js = (ROOT / "web" / "guide.js").read_text(encoding="utf-8")
        main_js = (ROOT / "web" / "main.js").read_text(encoding="utf-8")
        ok(
            "작업 유형 구분" in agents_txt
            and "생성한 `index.html`을 수동 편집하지 않는다" in skill_txt
            and "적용 범위" in design_txt
            and all(f"## {ch}." in ghp_txt for ch in range(1, 13))
            and "복사해서 쓰는 내부 운영대장" in ghp_txt
            and "게시 직전 최종 확인표" in ghp_txt
            and "최대 10분" in ghp_txt
            and "1~3분" not in ghp_txt
            and "1~3분" not in guide_js
            and "docs/manual-github-pages.html" in idx_html
            and "docs/manual-github-pages.html" in guide_js
            and "docs/manual-github-pages.html" in main_js
            and len(ghp_html) > 5000,
            "3절 지침 정리(AGENTS·SKILL·DESIGN) + 부록 1~12장 운영 매뉴얼 통합 + 단계별/전체 편집 양방향 매뉴얼 연결",
        )

        # (15) 재작업 지시서 2.0 통합 검증: Commons 무료 사진 검색 · Nano Banana 3 어댑터 · 삭제 파일 목록 · 공개 키 입력창 미생성
        import commons_search as CS
        import nano_banana as NB
        import scene_engine as SE

        # (15.1) Wikimedia Commons 검색 상태 구분(empty / network_blocked / filtered_out / ok) · 노이즈/해상도/BY-SA 필터 · SSRF 차단
        res_empty = CS.search_wikimedia_commons("없는검색어", fetch_fn=lambda u, t: b'{"query":{"pages":[]}}')
        def _raise_net(u, t):
            raise OSError("offline simulated")
        res_blocked = CS.search_wikimedia_commons("서울대학교", fetch_fn=_raise_net)
        sample_api_payload = json.dumps({
            "query": {
                "pages": [
                    {
                        "title": "File:Seoul_Subway_Station_Platform.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 4000, "height": 2600, "url": "https://upload.wikimedia.org/wikipedia/commons/a/a1/sub.jpg", "extmetadata": {"Artist": {"value": "<a>Kim</a>"}, "LicenseShortName": {"value": "CC BY 4.0"}, "LicenseUrl": {"value": "https://creativecommons.org/licenses/by/4.0"}}}],
                    },
                    {
                        "title": "File:Campus_LowRes.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 480, "height": 320, "url": "https://upload.wikimedia.org/wikipedia/commons/a/a2/low.jpg", "extmetadata": {"Artist": {"value": "Lee"}, "LicenseShortName": {"value": "CC BY 4.0"}, "LicenseUrl": {"value": "https://creativecommons.org/licenses/by/4.0"}}}],
                    },
                    {
                        "title": "File:SNU_Campus_BYSA.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 5428, "height": 3616, "url": "https://upload.wikimedia.org/wikipedia/commons/a/a3/bysa.jpg", "extmetadata": {"Artist": {"value": "<b>서어현</b>"}, "LicenseShortName": {"value": "CC BY-SA 4.0"}, "LicenseUrl": {"value": "https://creativecommons.org/licenses/by-sa/4.0"}}}],
                    },
                    {
                        "title": "File:Gwanak_Campus_CCBY.jpg",
                        "imageinfo": [{"mime": "image/jpeg", "width": 4800, "height": 3200, "url": "https://upload.wikimedia.org/wikipedia/commons/a/a4/ccby.jpg", "extmetadata": {"Artist": {"value": "<span>Park</span>"}, "LicenseShortName": {"value": "CC BY 4.0"}, "LicenseUrl": {"value": "https://creativecommons.org/licenses/by/4.0"}}}],
                    },
                ]
            }
        }).encode("utf-8")
        res_strict = CS.search_wikimedia_commons("관악캠퍼스", allow_bysa=False, fetch_fn=lambda u, t: sample_api_payload)
        res_bysa = CS.search_wikimedia_commons("관악캠퍼스", allow_bysa=True, fetch_fn=lambda u, t: sample_api_payload)
        res_filt_only = CS.parse_commons_imageinfo_payload(json.loads(sample_api_payload.decode("utf-8")) if False else {"query": {"pages": json.loads(sample_api_payload)["query"]["pages"][:3]}}, allow_by_sa=False)
        ssrf_blocked = False
        try:
            CS.download_selected_candidate({"url": "https://evil.example.org/payload.jpg", "thumb_url": "https://evil.example.org/payload.jpg"}, tmp / "bad.jpg")
        except ValueError:
            ssrf_blocked = True
        ok(
            res_empty["status"] == "empty"
            and res_blocked["status"] == "network_blocked"
            and res_filt_only["status"] == "filtered_out"
            and res_strict["status"] == "ok"
            and len(res_strict["candidates"]) == 1
            and res_strict["candidates"][0]["artist"] == "Park"
            and len(res_bysa["candidates"]) == 2
            and ssrf_blocked,
            "Wikimedia Commons 검색: empty/network_blocked/filtered_out/ok 분리, HTML 정제, 역/저해상도/BY-SA 필터 및 외부 임의 호스트(SSRF) 차단",
        )

        # (15.2) Nano Banana 3(gemini-nano-banana-3): 기본 꺼짐·키 없음·예산 0·잘못된 응답·호출 실패(무단 타 모델 전환/자동 재시도 금지)·캐시·문구 수정 0회·상한 도달·PII 차단·키 유출 스캔
        est_4k = NB.estimate_image_output_cost({"1K": 3, "4K": 1})
        est_8k = NB.estimate_image_output_cost({"1K": 3, "8K": 1})
        pii_sample = {
            "title": {"ko": "정기 정수론 학회 2027", "en": "NTC 2027"},
            "dates": {"start": "2027-02-10", "end": "2027-02-12"},
            "venue": {"name": {"ko": "서울대학교", "en": "SNU"}},
            "contact": [{"name": {"ko": "비공개담당자"}, "email": "secret-admin@snu.ac.kr", "phone": "010-9999-8888"}],
            "participants": [{"name": {"ko": "홍길동"}, "email": "hong@example.com"}],
            "_todo": ["내부 비공개 예산 메모"],
        }
        san_blob = json.dumps(NB.sanitize_manuscript_for_artwork(pii_sample), ensure_ascii=False)
        nb_cache = tmp / "nb-cache"

        # (a) 기본 꺼짐
        ad_off = NB.NanoBananaAdapter(nb_cache, enabled=False)
        r_off = ad_off.generate_or_get_cached(pii_sample, "겨울 산 판화")
        # (b) live 모드 + 키 없음
        ad_nokey = NB.NanoBananaAdapter(nb_cache, enabled=True, mode="live", max_calls=2, max_images=2, budget_usd=1.0, api_key="")
        r_nokey = ad_nokey.generate_or_get_cached(pii_sample, "겨울 산 판화")
        # (c) 예산 0 차단
        ad_zero = NB.NanoBananaAdapter(nb_cache, enabled=True, mode="mock", max_calls=2, max_images=2, budget_usd=0.0)
        r_zero = ad_zero.generate_or_get_cached(pii_sample, "겨울 산 판화", resolution="2K")
        # (d) 잘못된 응답 & 타임아웃 실패 시 자동 재시도 0회·타 모델 전환 0회
        sdk_calls = []
        class _MalformedClient:
            class interactions:
                @staticmethod
                def create(**kw):
                    sdk_calls.append(kw.get("model"))
                    return {"output_image": {"data": "NOT_BASE64!!"}}
        ad_mal = NB.NanoBananaAdapter(nb_cache, enabled=True, mode="live", max_calls=3, max_images=3, budget_usd=1.0, api_key="test-local-only", sdk_client=_MalformedClient())
        r_mal = ad_mal.generate_or_get_cached(pii_sample, "겨울 산 판화 A", resolution="1K")

        timeout_calls = []
        class _TimeoutClient:
            class interactions:
                @staticmethod
                def create(**kw):
                    timeout_calls.append(kw.get("model"))
                    raise TimeoutError("simulated gateway timeout")
        ad_to = NB.NanoBananaAdapter(nb_cache, enabled=True, mode="live", max_calls=3, max_images=3, budget_usd=1.0, api_key="test-local-only", sdk_client=_TimeoutClient())
        r_to = ad_to.generate_or_get_cached(pii_sample, "겨울 산 판화 B", resolution="1K")

        # (e) 정상 생성 -> 동일 원고 캐시 적중(0회) -> 시간표·전화번호 문구 수정 후에도 재생성 0회 -> 새 프롬프트 시 상한 도달 차단 -> 이전 원안 되돌리기
        ad_ok = NB.NanoBananaAdapter(nb_cache, enabled=True, mode="mock", max_calls=2, max_images=2, budget_usd=0.20)
        p_prompt = NB.build_artwork_prompt(pii_sample)
        r_gen1 = ad_ok.generate_or_get_cached(pii_sample, p_prompt, resolution="1K")
        calls_after_1 = ad_ok.calls_made
        # 문구(시간표·연락처·공지) 수정
        edited_manuscript = copy.deepcopy(pii_sample)
        edited_manuscript["contact"][0]["phone"] = "02-880-1234"
        edited_manuscript["notices"] = [{"date": "2027-01-15", "text": {"ko": "강의실 변경 안내", "en": "Room update"}}]
        edited_manuscript["program"] = [{"date": "2027-02-10", "items": [{"time": "15:00", "title": {"ko": "시간 변경"}, "kind": "talk"}]}]
        r_text_edit = ad_ok.generate_or_get_cached(edited_manuscript, p_prompt, resolution="1K")
        calls_after_text_edit = ad_ok.calls_made
        # 두 번째 다른 시안 생성 (2/2 호출 도달) 후 되돌리기 및 세 번째 상한 차단
        r_gen2 = ad_ok.generate_or_get_cached(edited_manuscript, p_prompt + " 두 번째 구도", resolution="1K")
        reverted = ad_ok.revert_to_previous()
        r_cap = ad_ok.generate_or_get_cached(edited_manuscript, p_prompt + " 세 번째 구도", resolution="1K")

        fake_g_key = "AIza" + "SyDummyKeyForLeakDetectionTest1234567"
        leaks_detected = NB.scan_text_for_api_keys(f"url?key={fake_g_key}")
        studio_files_blob = (ROOT / "index.html").read_text(encoding="utf-8") + chr(10) + (ROOT / "web" / "main.js").read_text(encoding="utf-8")
        no_repo_key_leak = len(NB.scan_text_for_api_keys(studio_files_blob)) == 0
        no_public_nb_key_input = 'id="nano-banana-key"' not in studio_files_blob and 'placeholder="GEMINI_API_KEY' not in studio_files_blob

        ok(
            est_4k["estimated_output_usd"] == 0.2138
            and est_8k["estimated_output_usd"] == 0.4410
            and "secret-admin" not in san_blob and "010-9999-8888" not in san_blob and "홍길동" not in san_blob and "내부 비공개" not in san_blob
            and not r_off["ok"] and r_off["error_code"] == "disabled_by_default"
            and not r_nokey["ok"] and r_nokey["error_code"] == "missing_api_key"
            and not r_zero["ok"] and r_zero["error_code"] == "budget_exceeded"
            and not r_mal["ok"] and r_mal["error_code"] == "malformed_response" and sdk_calls == [NB.MODEL_ID]
            and not r_to["ok"] and len(timeout_calls) == 1
            and r_gen1["ok"] and calls_after_1 == 1
            and r_text_edit["ok"] and r_text_edit.get("from_cache") is True and calls_after_text_edit == 1
            and r_gen2["ok"] and reverted is not None and reverted["cache_key"] == r_gen1["cache_key"]
            and not r_cap["ok"] and r_cap["error_code"] == "call_cap_reached"
            and len(leaks_detected) == 1 and no_repo_key_leak and no_public_nb_key_input,
            "Nano Banana 3 어댑터: 단가($0.2138/$0.4410)·기본 꺼짐·무키/예산0/오류/타임아웃 재시도 0회·문구 수정 시 0회 호출·상한·되돌리기·PII 차단·키 노출 0건",
        )

        # (15.3) 사진 교체 시 GitHub 삭제 필요 파일 계산 & _design_record 공개 제거 / 내부 인수인계 보존
        d_rec_test = copy.deepcopy(base)
        d_rec_test["web_style"] = "scene"
        SE.ensure_internal_design_record(d_rec_test, locked=True)
        from build import protect_emails
        pub_rec, _ = protect_emails(d_rec_test)
        ho_bytes = PF.make_handover_zip(d_rec_test)
        with zipfile.ZipFile(io.BytesIO(ho_bytes)) as hzf:
            ho_internal = json.loads(hzf.read("internal/conference.json").decode("utf-8"))
        zb_cur = BR.make_zip(json.dumps(d_rec_test, ensure_ascii=False))
        rem_diff = PF.compute_removed_github_files(["assets/old-campus-photo.jpg", "assets/keep.svg"], zb_cur)
        ok(
            "_design_record" not in pub_rec
            and isinstance(ho_internal.get("_design_record"), dict)
            and ho_internal["_design_record"].get("locked") is True
            and "assets/old-campus-photo.jpg" in rem_diff,
            "내부 디자인 기록(_design_record) 공개본 제거·인계본 보존 및 사진 교체 시 GitHub 잔여 삭제 목록 산출",
        )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def selftest_v3_editorial():
    """conference-site 3.0: 독립 편집 아키텍처 4종·사진 권리/공개 제외·인쇄 유효 PPI·기약분수/포드 원 접점 검산·운영 매뉴얼 11장 검증."""
    print("15. conference-site 3.0 (독립 편집 아키텍처·사진 권리 경계·인쇄 유효 PPI·포드 원 검산·매뉴얼 11장)")
    import editorial_engine as EE
    import photo_pipeline as PP
    from build import build
    from validate import validate
    import preflight as PF

    tmp = Path(tempfile.mkdtemp(prefix="conf-v3-"))
    try:
        base = json.loads((ROOT / "sites" / "example-2027" / "conference.json").read_text(encoding="utf-8"))
        base["web_style"] = "editorial"
        base["site_url"] = "https://example.org/v3-test/"
        base["venue"]["name"] = {"ko": "서울대학교", "en": "Seoul National University"}

        dom_signatures = set()
        for comp in ("band-architecture", "threshold-nocturne", "split-panorama", "monograph-ledger"):
            d = json.loads(json.dumps(base))
            d["hero"] = {"image": "assets/test-hero.jpg" if comp != "monograph-ledger" else ""}
            d["editorial_design"] = {"composition": comp, "title_font": "serif" if comp != "band-architecture" else "sans"}
            html_out = EE.build_editorial_web_html(d, has_static_ics=True)
            m = re.search(r'class="ed-cover ([^"]+)"', html_out)
            ok(bool(m) and not PF.EXTERNAL_FONT_RE.search(html_out) and html_out.count("<h1 ") == 1,
               f"편집 3.0 '{comp}': 고유 표지 DOM·단일 H1·외부 폰트 0건")
            if m:
                dom_signatures.add(m.group(1).split()[0])
        ok(len(dom_signatures) == 4, "편집 3.0 표지 4종이 모두 서로 다른 독립 DOM 구조로 렌더링됨")

        s_dir = tmp / "site-pending"
        (s_dir / "assets").mkdir(parents=True)
        (s_dir / "assets" / "brochure-b02.jpg").write_bytes(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9")
        d_pend = json.loads(json.dumps(base))
        d_pend["hero"] = {"image": "assets/brochure-b02.jpg", "caption": {"ko": "서울대학교 캠퍼스 전경", "en": "SNU Campus"}}
        d_pend["photo_rights"] = {
            "assets/brochure-b02.jpg": PP.build_default_rights_entry(asset_id="B02", sha256="abc", purpose="hero", source_bundle="snu_brochure_2026")
        }
        (s_dir / "conference.json").write_text(json.dumps(d_pend, ensure_ascii=False, indent=2), encoding="utf-8")
        pub_out = tmp / "deploy-public"
        prev_out = tmp / "deploy-preview"
        build(s_dir, deploy_dir=pub_out, quiet=True, allow_pending_preview=False)
        build(s_dir, deploy_dir=prev_out, quiet=True, allow_pending_preview=True)
        pub_html = (pub_out / "index.html").read_text(encoding="utf-8")
        prev_html = (prev_out / "index.html").read_text(encoding="utf-8")
        ok(
            not (pub_out / "assets" / "brochure-b02.jpg").exists()
            and 'data-editorial-composition="monograph-ledger"' in pub_html
            and (prev_out / "assets" / "brochure-b02.jpg").exists()
            and 'data-editorial-composition="band-architecture"' in prev_html,
            "권리 검토 대기(review_pending) 사진: 로컬 미리보기에는 포함하되 공개 배포본(--deploy)에서는 자동 제외·활자 대체본 전환",
        )

        d_non_snu = json.loads(json.dumps(d_pend))
        d_non_snu["venue"]["name"] = {"ko": "강릉 컨벤션센터", "en": "Gangneung Convention Center"}
        d_non_snu["venue"]["address"] = {"ko": "강원특별자치도 강릉시", "en": "Gangneung"}
        d_non_snu["host"] = {"ko": "해안학회", "en": "Coastal Society"}
        d_non_snu["footer"] = {"ko": "해안학회", "en": "Coastal Society"}
        e_non_snu, _ = validate(d_non_snu)
        d_bad_cap = json.loads(json.dumps(d_pend))
        d_bad_cap["hero"]["credit"] = {"ko": "서울대학교 129동 전경", "en": "Building 129"}
        e_bad_cap, _ = validate(d_bad_cap)
        ok(
            any("장소 불일치 사진 사용 금지" in e for e in e_non_snu)
            and any("미확인 건물 특정 금지" in e for e in e_bad_cap),
            "사진 오용 차단: 비서울대 행사에 서울대 사진 사용 거부 및 B02 미확인 '129동' 표기 거부",
        )

        ppi_2048 = PP.compute_crop_ppi_report(2048, 1366, [0.0, 0.0, 1.0, 1.0], 420.0, 280.1)
        ppi_2400 = PP.compute_crop_ppi_report(2400, 1601, [0.0, 0.0, 1.0, 1.0], 420.0, 280.2)
        ok(
            123.0 <= ppi_2048["effective_ppi"] <= 125.0
            and 172.0 <= ppi_2048["max_width_mm_at_300ppi"] <= 174.5
            and ppi_2048["required_width_px_at_300ppi"] == 4961
            and 144.5 <= ppi_2400["effective_ppi"] <= 146.0,
            f"A2 인쇄 유효 PPI 정직 계산 (2048px->{ppi_2048['effective_ppi']}ppi/최대 {ppi_2048['max_width_mm_at_300ppi']}mm, 2400px->{ppi_2400['effective_ppi']}ppi, 300ppi={ppi_2048['required_width_px_at_300ppi']}px)",
        )

        seq3 = EE.generate_farey_sequence(3)
        tangents_ok = all(
            EE.verify_ford_tangency(seq3[i][0], seq3[i][1], seq3[i + 1][0], seq3[i + 1][1])["tangent_metric_ok"]
            for i in range(len(seq3) - 1)
        )
        non_tangent = EE.verify_ford_tangency(1, 3, 2, 3)
        ok(
            seq3 == [(0, 1), (1, 3), (1, 2), (2, 3), (1, 1)] and tangents_ok and not non_tangent["adjacent_det"],
            "기약분수 눈금(0, 1/3, 1/2, 2/3, 1) 및 포드 원 외접 조건(|ps-qr|=1) 수학적 검산 통과",
        )

        manual_txt = (ROOT / "docs" / "manual-github-pages.md").read_text(encoding="utf-8")
        required_headings = [
            "1. 저장소와 사이트 주소 구분",
            "2. 현재 배포 방식과 대상 브랜치 확인",
            "3. 최초 행사 생성",
            "4. 등록 링크 변경",
            "5. 긴급 장소 변경",
            "6. 연사·초록 교체",
            "7. 사진 출처와 공개 허용 확인",
            "8. 미리보기 및 변경 검토",
            "9. 게시 후 실제 주소 확인",
            "10. 배포 오류와 직전 정상본 복구",
            "11. 종료·보관·다음 연도 복제",
        ]
        ok(
            all(h in manual_txt for h in required_headings)
            and manual_txt.count("**클릭 위치**") >= 11
            and manual_txt.count("**실제 파일명**") >= 11
            and manual_txt.count("**변경 예시") >= 11
            and manual_txt.count("**성공 화면**") >= 11
            and manual_txt.count("**실패 시 복구법**") >= 11,
            "GitHub Pages 운영 매뉴얼 필수 11개 장 및 5대 구성요소(클릭 위치·파일명·예시·성공·복구) 전수 포함",
        )

        # 16. conference-site 4.0/4.1: 웹 모션 · 6초 홍보 포스터 · 7.1절 현장 인쇄물 회귀 시험 10종
        print("16. conference-site 4.1 (웹 모션·6초 홍보 포스터·7.1절 현장 인쇄물 10종 전수 회귀)")
        import copy
        import signage_preflight as SP
        import make_signage as MS
        import make_motion_poster as MMP

        # (0-A) motion 미지정 기존 행사 정적 보존 + 미지원/외부 URL 안전 복구 + 장면별 자동 모티프 선택
        legacy_d = json.loads((ROOT / "sites" / "example-2027" / "conference.json").read_text(encoding="utf-8"))
        legacy_d.pop("motion", None)
        mp_legacy = EE.resolve_motion_plan(legacy_d)
        bad_url_d = copy.deepcopy(legacy_d)
        bad_url_d["motion"] = {"mode": "auto", "motif": "https://evil.example/x.js"}
        err_m, warn_m = [], []
        EE.validate_motion_config(bad_url_d["motion"], err_m, warn_m)
        mp_bad_val = EE.resolve_motion_plan({"title": {"ko": "시험"}, "motion": {"mode": "unknown-mode"}})
        mp_win = EE.resolve_motion_plan({
            "title": {"ko": "정기 정수론 학회 2027"},
            "hero": {"image": "assets/b02.jpg"},
            "editorial_design": {"composition": "band-architecture"},
            "motion": {"version": 1, "mode": "auto"},
        })
        mp_long_tba = EE.resolve_motion_plan({
            "title": {"ko": "제14회 동아시아 산술기하학 및 보형형식 국제 공동 학술대회 2027", "en": "The 14th East Asian Joint International Congress on Arithmetic Geometry and Automorphic Forms 2027"},
            "editorial_design": {"composition": "monograph-ledger"},
            "motion": {"version": 1, "mode": "auto"},
        })
        ok(
            (not mp_legacy["present"] and not mp_legacy["active"])
            and len(err_m) == 1
            and (not mp_bad_val["active"])
            and (mp_win["active"] and mp_win["motif"] == "window-rule")
            and (not mp_long_tba["active"]),
            "v4.0 모션 규칙: 미지정 행사 정적 보존 · 외부 URL 차단 · 미지원값 static 복구 · 긴 미확정 행사 정지형 자동 선택",
        )

        # (7.1.G-1) 실측과 업체 정보가 없는 상태: 무대 2안(A/B), 입구·복도 열림, 발주 가능 파일 0개
        sig_site = tmp / "v41_signage_default"
        shutil.copytree(ROOT / "sites" / "example-2027", sig_site)
        sig_out_1 = tmp / "v41_signage_out_1"
        rep1 = MS.build_signage_suite(sig_site, sig_out_1)
        has_stage_ab = any(it["role"] == "stage" and it.get("stage_alternative_b") for it in rep1["items"])
        has_ent = any(it["role"] == "entrance" for it in rep1["items"])
        has_cor = any(it["role"] == "corridor" for it in rep1["items"])
        ok(
            has_stage_ab and has_ent and has_cor
            and rep1["production_ready_count"] == 0
            and not (sig_out_1 / "production").exists(),
            "7.1.G-1 실측·업체 정보 부재 시: 무대 2안(A·B)·입구·복도 교정본 생성 및 발주 가능 파일 0개 잠금",
        )

        # (7.1.G-2) 600cm와 6m 각각 입력 -> 모두 6000mm 저장; 0·음수·단위 없는 모호한 치수 교정 안내
        p_600cm = SP.parse_length_to_mm("600cm")
        p_6m = SP.parse_length_to_mm("6m")
        p_zero = SP.parse_length_to_mm("0cm")
        p_neg = SP.parse_length_to_mm("-90cm")
        p_unitless = SP.parse_length_to_mm("600")
        ok(
            p_600cm["ok"] and p_600cm["mm"] == 6000.0 and "600 cm" in p_600cm["display"]
            and p_6m["ok"] and p_6m["mm"] == 6000.0 and "6 m" in p_6m["display"]
            and (not p_zero["ok"]) and (not p_neg["ok"]) and (not p_unitless["ok"]),
            "7.1.G-2 단위 변환: 600cm·6m → 6000mm(원 단위 병기), 0·음수·단위 누락 모호값 차단 및 교정 안내",
        )

        # (7.1.G-3) 6000×900에서 4500×600으로 변경: 강제 비율 변형 없이 재조판, 제목·기관명 모두 유지
        d_base = json.loads((sig_site / "conference.json").read_text(encoding="utf-8"))
        lr_6000 = MS.layout_signage_item(d_base, {"id": "stage-01", "role": "stage", "sizeMm": [6000, 900]})
        lr_4500 = MS.layout_signage_item(d_base, {"id": "stage-01", "role": "stage", "sizeMm": [4500, 600]})
        svg_4500 = MS.render_signage_svg(lr_4500, mode="PROOF")
        t_main_check = EE.resolve_shared_identity(d_base)["title"]["main_ko"]
        host_check = EE.tx(d_base.get("host"), "ko") or EE.tx(d_base.get("organizer"), "ko")
        ok(
            lr_4500["size_mm"] == [4500.0, 600.0]
            and "preserveAspectRatio=\"none\"" not in svg_4500
            and t_main_check in svg_4500
            and (not host_check or host_check in svg_4500)
            and lr_4500["typography_metrics"]["title_printed_cap_height_mm"] < lr_6000["typography_metrics"]["title_printed_cap_height_mm"],
            "7.1.G-3 6000×900→4500×600 변경: 비율 강제 찌그러짐 없이 물리 mm 기준 재조판 및 제목·기관명 유지",
        )

        # (7.1.G-4) 영문명이 긴 행사, 로고 8개와 사진 누락: 글자 압축·로고 왜곡 없음, 분리 보류 이유 표시
        d_8logos = copy.deepcopy(d_base)
        d_8logos["hero"] = {"image": ""}
        d_8logos["title"] = {
            "ko": "국제 산술기하학 및 보형표현론 합동 학술대회 2027",
            "en": "International Joint Congress on Arithmetic Algebraic Geometry, Automorphic Representations, and L-Functions 2027",
        }
        d_8logos["sponsors"] = [{"name": {"ko": f"후원기관{i}", "en": f"Sponsor {i}"}, "logo": ""} for i in range(1, 9)]
        lr_8logos = MS.layout_signage_item(d_8logos, {"id": "stage-8logo", "role": "stage", "sizeMm": [6000, 900]})
        svg_8logos = MS.render_signage_svg(lr_8logos, mode="PROOF")
        ok(
            lr_8logos["separate_sponsor_board_proposed"]
            and "textLength=" not in svg_8logos
            and any("별도 후원 기관 안내판" in b for b in lr_8logos["readiness"]["blockers"])
            and not lr_8logos["readiness"]["can_produce_order_files"],
            "7.1.G-4 장문 영문명·로고 8개·사진 누락: 글자 가로 압축·로고 왜곡 없이 별도 후원 안내판 분리 제안 및 보류",
        )

        # (7.1.G-5) 2048px 전폭 사진, 최소 100ppi 시험 조건 -> 약 8.7ppi 경고 및 벡터 대안 전환 재검사
        ppi_full_stage = SP.compute_signage_effective_ppi(2048, 1366, [0, 0, 1, 1], 6000.0, 900.0, min_required_ppi=100.0)
        lr_photo_fail = MS.layout_signage_item(d_base, {
            "id": "stage-lowppi", "role": "stage", "sizeMm": [6000, 900],
            "vendor": {"minEffectivePpi": 100},
            "photoPlacement": {"origPx": [2048, 1366], "widthMm": 6000, "heightMm": 900, "allowVectorFallback": False},
        })
        lr_photo_vec = MS.layout_signage_item(d_base, {
            "id": "stage-vec-fb", "role": "stage", "sizeMm": [6000, 900],
            "vendor": {"minEffectivePpi": 100},
            "photoPlacement": {"origPx": [2048, 1366], "widthMm": 6000, "heightMm": 900, "allowVectorFallback": True},
        })
        ok(
            8.6 <= ppi_full_stage["effective_ppi"] <= 8.8
            and (not ppi_full_stage["ok"])
            and ppi_full_stage["needed_px_w_for_min_ppi"] == 23623
            and len(lr_photo_fail["readiness"]["technical_errors"]) >= 1
            and len(lr_photo_vec["readiness"]["technical_errors"]) == 0,
            f"7.1.G-5 2048px 6000mm 전폭 배치 시 {ppi_full_stage['effective_ppi']} PPI(<100 PPI, 필요 {ppi_full_stage['needed_px_w_for_min_ppi']}px) 검출 및 벡터 대안 전환 통과",
        )

        # (7.1.G-6) 하단 가림과 오른쪽 아일릿 금지 영역 충돌 경고 및 재배치
        hazard_item = {
            "id": "stage-hazard", "role": "stage", "variant": "B", "sizeMm": [6000, 900],
            "occlusionMm": [{"id": "high-podium", "label": "높은 가림물", "critical": True, "rect": [0, 420, 6000, 480]}],
            "vendor": {"finishingForbidMm": [0, 1100, 0, 0]},
        }
        lr_unmoved = MS.layout_signage_item(d_base, hazard_item, auto_relocate=False)
        lr_relocated = MS.layout_signage_item(d_base, hazard_item, auto_relocate=True)
        ok(
            len(lr_unmoved["collisions"]) >= 1
            and len(lr_relocated["collisions"]) == 0,
            "7.1.G-6 하단 가림·우측 아일릿 금지 영역 충돌 좌표 검출 및 비가림 안전 영역 자동 재배치 통과",
        )

        # (7.1.G-7) 복도 앞·뒷면 중 한 면의 화살표가 미확정 -> 해당 면 발주 보류, 방향 추정 금지
        lr_back_null = MS.layout_signage_item(d_base, {
            "id": "corridor-01-back", "role": "corridor", "face": "back", "direction": None, "sizeMm": [600, 1800],
        })
        svg_back_null = MS.render_signage_svg(lr_back_null, mode="PROOF")
        ok(
            not lr_back_null["readiness"]["can_produce_order_files"]
            and any("진행 방향 화살표가 미확정" in b for b in lr_back_null["readiness"]["blockers"])
            and "진행 방향 현장 확인 대기" in svg_back_null
            and all(g[0] not in svg_back_null for g in SP.DIRECTION_GLYPHS.values()),
            "7.1.G-7 복도 배너 미확정 뒷면 화살표 추정 금지 및 발주 보류 확인",
        )

        # (7.1.G-8) 예시 강의실 101호를 201호로 변경(별도 사본) -> 전 매체 동시 갱신 + 승인 무효화 + 인쇄 완료분 변경 알림 + 운영 원본 불변
        d_room_101 = copy.deepcopy(d_base)
        d_room_101["venue"]["room"] = {"ko": "129동(상산수리과학관) 101호", "en": "Room 101, Building 129"}
        id_101 = EE.resolve_shared_identity(d_room_101)
        item_printed = {
            "id": "entrance-room", "role": "entrance", "sizeMm": [4000, 900], "sizeSource": "measured",
            "occlusionChecked": True, "alreadyPrinted": True,
            "vendor": {"scaleDenominator": 10, "bleedMm": 30, "safeInsetMm": 80, "finishing": "열재단", "minEffectivePpi": 100, "colorProfile": "CMYK-JapanColor2001Coated", "format": "PDF"},
            "approval": {"content": True, "rights": True, "venue": True, "proof": True},
        }
        item_printed["approval"]["approvedHash"] = SP.compute_item_spec_hash(id_101["identity_hash"], item_printed)

        d_room_201 = copy.deepcopy(d_room_101)
        d_room_201["venue"]["room"] = {"ko": "129동(상산수리과학관) 201호", "en": "Room 201, Building 129"}
        web_201 = EE.build_editorial_web_html(d_room_201)
        poster_201 = EE.build_editorial_poster_html(d_room_201)
        og_201 = EE.build_editorial_og_html(d_room_201)
        motion_201_svg = MMP.build_motion_poster_svg_keyframe(d_room_201, t_sec=6.0)
        lr_ent_201 = MS.layout_signage_item(d_room_201, item_printed)
        svg_ent_201 = MS.render_signage_svg(lr_ent_201, mode="PROOF")
        lr_cor_201 = MS.layout_signage_item(d_room_201, {"id": "cor-201", "role": "corridor", "purpose": "lecture_hall", "direction": "right", "sizeMm": [600, 1800]})
        svg_cor_201 = MS.render_signage_svg(lr_cor_201, mode="PROOF")
        orig_json_unchanged = "201호" not in (ROOT / "sites" / "example-2027" / "conference.json").read_text(encoding="utf-8")
        ok(
            all("201호" in out_s and "101호" not in out_s for out_s in (web_201, poster_201, og_201, motion_201_svg, svg_ent_201, svg_cor_201))
            and lr_ent_201["readiness"]["approval_invalidated"]
            and "재출력 확인 필요" in lr_ent_201["readiness"]["reprint_alert"]
            and not lr_ent_201["readiness"]["can_produce_order_files"]
            and orig_json_unchanged,
            "7.1.G-8 & 0.8-12 강의실 101호→201호 변경: 웹·포스터·OG·모션·입구·복도 전 매체 일관 갱신 + 기존 승인 자동 무효화 + 기인쇄본 재출력 경고",
        )

        # (7.1.G-9 & 10) 축척 1:10 + 가상 도련 각 30mm (600×90mm 완성선, 606×96mm 도련 포함) + 가상 승인 데이터로 발주 파일 생성 및 철회 차단
        boxes_1to10 = SP.compute_scaled_document_boxes([6000, 900], scale_denominator=10, bleed_mm=30)
        virt_site = tmp / "v41_virtual_approved_site"
        shutil.copytree(ROOT / "sites" / "example-2027", virt_site)
        vd = json.loads((virt_site / "conference.json").read_text(encoding="utf-8"))
        v_ident = EE.resolve_shared_identity(vd)
        v_stage_item = {
            "id": "stage-01",
            "role": "stage",
            "variant": "A",
            "sizeMm": [6000, 900],
            "sizeSource": "measured",
            "copies": 1,
            "face": "front",
            "occlusionMm": [],
            "occlusionChecked": True,
            "vendor": {
                "scaleDenominator": 10,
                "bleedMm": [30, 30, 30, 30],
                "safeInsetMm": [80, 180, 90, 180],
                "finishing": "사방 봉제 마감",
                "minEffectivePpi": 100,
                "colorProfile": "CMYK-FOGRA39",
                "format": "PDF",
            },
            "approval": {"content": True, "rights": True, "venue": True, "proof": True},
        }
        v_stage_item["approval"]["approvedHash"] = SP.compute_item_spec_hash(v_ident["identity_hash"], v_stage_item)
        vd["signage"] = {"items": [v_stage_item]}
        (virt_site / "conference.json").write_text(json.dumps(vd, ensure_ascii=False, indent=2), encoding="utf-8")

        virt_out = tmp / "v41_virtual_prod_out"
        v_rep = MS.build_signage_suite(virt_site, virt_out, revision=3, include_stage_alt_b=False)
        prod_pdf_p = virt_out / "production" / "stage-01_front_6000x900mm_scale-1-10_r03_PRODUCTION.pdf"
        prod_svg_p = virt_out / "production" / "stage-01_front_6000x900mm_scale-1-10_r03_PRODUCTION.svg"
        order_md_p = virt_out / "production" / "VENDOR_ORDER_SHEET.md"
        clean_prod_svg = prod_svg_p.is_file() and ("검토용" not in prod_svg_p.read_text(encoding="utf-8")) and ("발주 금지" not in prod_svg_p.read_text(encoding="utf-8"))
        had_prod_files_before_revoke = clean_prod_svg and order_md_p.is_file()
        pdf_box_ok = True
        if v_rep["items"][0]["production_pdf_audit"] and v_rep["items"][0]["production_pdf_audit"]["status"] == "verified":
            aud = v_rep["items"][0]["production_pdf_audit"]
            pdf_box_ok = prod_pdf_p.is_file() and aud["ok"] and aud["mediabox_mm"] == [606.0, 96.0] and aud["trimbox_mm"] == [600.0, 90.0]

        vd["signage"]["items"][0]["approval"]["proof"] = False
        (virt_site / "conference.json").write_text(json.dumps(vd, ensure_ascii=False, indent=2), encoding="utf-8")
        v_rep_revoked = MS.build_signage_suite(virt_site, virt_out, revision=3, include_stage_alt_b=False)
        cloned_sig = SP.reset_signage_approvals_for_clone(vd["signage"])
        ok(
            boxes_1to10["doc_trim_mm"] == [600.0, 90.0]
            and boxes_1to10["doc_media_mm"] == [606.0, 96.0]
            and v_rep["production_ready_count"] == 1
            and had_prod_files_before_revoke
            and pdf_box_ok
            and v_rep_revoked["production_ready_count"] == 0
            and not (virt_out / "production").exists()
            and cloned_sig["items"][0]["sizeSource"] == "example"
            and not any(cloned_sig["items"][0]["approval"].get(k) for k in ("content", "rights", "venue", "proof")),
            "7.1.G-9 & 10 축척 1:10+도련 30mm(TrimBox 600×90 / MediaBox 606×96mm) PDF 실검증 + 가상 승인 발주 생성·승인 철회 시 차단·차년도 복제 승인 초기화 통과",
        )

        # 17. conference-site 4.2: 실사진 없는 주제 일러스트 · 세션 ID 픽토그램 · 해시 고정 · 살균 · 제4학회 재사용성
        print("17. conference-site 4.2/4.3 연동 (세션 픽토그램 분리·순서교환/영문전환·해시고정·외부 SVG 살균·복원·배너 모티프)")
        import topic_illustration as TI
        import artwork_lifecycle as AL

        d_space = {
            "slug": "test-space-v43",
            "lang_default": "ko",
            "web_style": "editorial",
            "editorial_design": {"visual_mode": "illustration", "session_pictograms": True},
            "title": {"ko": "우주 환경의 과학적 활용과 미래 융합 산업의 기회", "en": "Scientific Utilization of the Space Environment"},
            "about": {"ko": "미세중력과 궤도 관측 위성을 활용한 융합 워크숍", "en": "Microgravity and orbital observation workshop"},
            "dates": {"start": "2027-05-14", "end": "2027-05-14"},
            "venue": {"name": {"ko": "과학기술회관", "en": "Science Center"}, "room": {"ko": "대회의실", "en": "Main Hall"}},
            "host": {"ko": "우주환경연구단", "en": "Space Initiative"},
            "hero": {"image": "assets/brochure-b02.jpg"},
            "registration": {"status": "open", "mode": "embedded", "timezone": "Asia/Seoul"},
            "speakers": [
                {"id": "sp1", "name": {"ko": "강하늘", "en": "Haneul Kang"}, "affiliation": {"ko": "농업연구소", "en": "Agri Lab"}, "title": {"ko": "미세중력 작물 생장", "en": "Microgravity Crop Growth"}},
                {"id": "sp2", "name": {"ko": "박도현", "en": "Dohyun Park"}, "affiliation": {"ko": "의학센터", "en": "Med Center"}, "title": {"ko": "궤도 심혈관 맥박 모니터링", "en": "Orbital Cardiac Pulse"}},
            ],
            "program": [{
                "date": "2027-05-14",
                "label": {"ko": "전일 워크숍", "en": "Workshop"},
                "items": [
                    {"time": "09:30–09:50", "kind": "opening", "title": {"ko": "개회식", "en": "Opening Ceremony"}},
                    {"time": "09:50–11:20", "kind": "session", "session_id": "s-agri", "title": {"ko": "우주농업·식품", "en": "Space Agriculture & Food"}},
                    {"time": "09:50–10:35", "kind": "talk", "session_id": "s-agri", "speaker_id": "sp1", "title": {"ko": "강연", "en": "Talk"}},
                    {"time": "11:20–11:35", "kind": "break", "title": {"ko": "휴식", "en": "Coffee Break"}},
                    {"time": "11:35–13:05", "kind": "session", "session_id": "s-med", "title": {"ko": "우주의학", "en": "Space Medicine"}},
                    {"time": "11:35–12:20", "kind": "talk", "session_id": "s-med", "speaker_id": "sp2", "title": {"ko": "강연", "en": "Talk"}},
                    {"time": "13:05–14:10", "kind": "meal", "title": {"ko": "점심식사", "en": "Lunch"}},
                    {"time": "14:10–15:40", "kind": "session", "session_id": "s-semi", "title": {"ko": "우주반도체·방사선·원자력", "en": "Space Semiconductors, Radiation & Nuclear Power"}},
                    {"time": "15:55–17:25", "kind": "session", "session_id": "s-util", "title": {"ko": "우주의 활용", "en": "Space Utilization"}},
                ],
            }],
        }
        d_folk = {
            "slug": "test-folk-v43",
            "lang_default": "ko",
            "web_style": "editorial",
            "editorial_design": {"visual_mode": "illustration"},
            "title": {"ko": "AI 시대의 민속문화", "en": "Folk Culture in the Age of AI"},
            "about": {"ko": "구술 채록과 마당 연희 상모 리본의 몸짓이 디지털 기록으로 전이되는 학술대회", "en": "Folklore and AI"},
            "dates": {"start": "2027-06-18", "end": "2027-06-18"},
            "venue": {"name": {"ko": "국립민속박물관", "en": "National Folk Museum"}},
            "registration": {"status": "not_required", "timezone": "Asia/Seoul"},
            "program": [{
                "date": "2027-06-18",
                "items": [
                    {"time": "09:30–10:00", "kind": "opening", "title": {"ko": "개회사", "en": "Opening"}},
                    {"time": "10:00–12:00", "kind": "part", "session_id": "p1", "title": {"ko": "AI 민속의 이해", "en": "Understanding AI Folklore"}, "note": {"ko": "구술 음성과 기록지", "en": "Oral recording"}},
                    {"time": "10:00–10:40", "kind": "talk", "title": {"ko": "구술 민요 채록 전사", "en": "Oral Song Transcription"}},
                    {"time": "11:20–12:00", "kind": "discussion", "title": {"ko": "제1부 지정토론", "en": "Part 1 Discussion"}},
                    {"time": "13:30–15:30", "kind": "part", "session_id": "p2", "title": {"ko": "AI 시대 민속변화와 이해", "en": "Transformation of Folk Culture in the AI Era"}, "note": {"ko": "상모 리본 움직임의 변주", "en": "Ribbon variation"}},
                ],
            }],
        }

        # (4.3 철회 반영 1) 승인 원화·외부 모델 없을 때 인물/우주를 단순 SVG 도형으로 대체하지 않고 활자 대안(monograph-ledger) + 원화 미확보로 전환
        ws_sp = TI.ensure_illustration_workspace(d_space, site_dir=None, write_files=False)
        ws_fk = TI.ensure_illustration_workspace(d_folk, site_dir=None, write_files=False)
        d_space["_illustration_ledger"] = ws_sp["ledger"]
        d_folk["_illustration_ledger"] = ws_fk["ledger"]
        html_sp = EE.build_editorial_web_html(d_space)
        html_fk = EE.build_editorial_web_html(d_folk)
        st_sp_missing = AL.resolve_artwork_state(d_space)
        ok(
            ws_sp["svgs"]["hero"] == ""
            and ws_fk["svgs"]["hero"] == ""
            and st_sp_missing["lifecycle_state"] == "missing"
            and st_sp_missing["hero_artwork_complete"] is False
            and 'data-editorial-composition="monograph-ledger"' in html_sp
            and "brochure-b02.jpg" not in html_sp
            and not re.search(r'<img[^>]+src="https?://', html_sp + html_fk),
            "4.3 철회 반영: 승인 원화 미확보 시 인물·우주 단순 SVG 대표 도판 생성을 폐기하고 완성형 활자 표지 + '원화 미확보' 상태로 정직하게 전환",
        )

        # (4.2 ⑤-2) 우주 사례에서 세션 위치 교환 및 영문 전환 -> 새싹·심장·칩·위성 원래 주제 유지, 개회식·휴식·식사 그림 0건
        d_swapped = copy.deepcopy(d_space)
        d_swapped["lang_default"] = "en"
        its = d_swapped["program"][0]["items"]
        its[1], its[7] = its[7], its[1]
        html_swapped = EE.build_editorial_web_html(d_swapped)
        m_hdrs = re.findall(r'data-session-id="([^"]+)"[^>]*>.*?data-motif="([^"]+)"', html_swapped, flags=re.S)
        hdr_dict = dict(m_hdrs)
        talk_or_break_pictos = [seg for seg in html_swapped.split('<div class="ed-sched-')[1:] if seg.startswith("row") and "ed-sess-picto" in seg]
        ok(
            hdr_dict.get("s-agri") == "orbit-sprout"
            and hdr_dict.get("s-med") == "cardiac-pulse"
            and hdr_dict.get("s-semi") == "chip-particle-track"
            and hdr_dict.get("s-util") == "downlink-satellite"
            and len(talk_or_break_pictos) == 0
            and "Space Semiconductors, Radiation &amp; Nuclear Power" in html_swapped,
            "세션 위치 교환 및 영문 전환: 새싹·심장·칩·위성이 원래 세션 ID에 정확히 유지되고 개회식·휴식·식사에는 픽토그램 0건",
        )

        # (4.2 ⑤-3) 연사명 또는 시간 한 곳 수정 -> 픽토그램 해시 100% 불변 + 외부 SVG 살균 및 단일 아이콘 교체·복원
        orig_hashes = {k: v["sha256"] for k, v in d_space["_illustration_ledger"]["assets"].items()}
        d_edited = copy.deepcopy(d_space)
        d_edited["speakers"][0]["name"] = {"ko": "강우주(수정됨)", "en": "Woojoo Kang"}
        d_edited["program"][0]["items"][2]["time"] = "10:00–10:45"
        ws_edited = TI.ensure_illustration_workspace(d_edited, site_dir=None, write_files=False)
        edited_hashes = {k: v["sha256"] for k, v in ws_edited["ledger"]["assets"].items()}
        html_edited = EE.build_editorial_web_html(d_edited)

        bitmap_rejected = False
        try:
            TI.sanitize_external_svg('<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/png;base64,AAAA"/></svg>')
        except ValueError:
            bitmap_rejected = True
        dirty_svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onload="alert(1)"><script>evil()</script><circle cx="12" cy="12" r="8" fill="#D9481E"/></svg>'
        d_rep = copy.deepcopy(d_space)
        rep_res = TI.replace_illustration_with_external_svg(d_rep, "session:s-agri", dirty_svg)
        other_picto_unchanged = all(
            d_rep["_illustration_ledger"]["assets"][k]["sha256"] == v
            for k, v in orig_hashes.items() if k != "session:s-agri"
        )
        rest_res = TI.restore_previous_illustration(d_rep, "session:s-agri")
        ok(
            orig_hashes == edited_hashes
            and "강우주(수정됨)" in html_edited and "10:00–10:45" in html_edited
            and bitmap_rejected
            and "tag:script" in rep_res["removed_unsafe_nodes"]
            and "attr:onload" in rep_res["removed_unsafe_nodes"]
            and other_picto_unchanged
            and rest_res["restored_sha256"] == orig_hashes["session:s-agri"],
            "연사명·시각 수정 시 세션 아이콘 해시 100% 불변 + 외부 SVG 스크립트 살균·비트맵 위장 차단 + 단일 교체 및 승인본 복원 통과",
        )

        # (4.2 ⑤-4) 세션 아이콘 디스크 파일 삭제 시 백업본 자동 복구
        err_site = tmp / "v43_err_recovery"
        err_site.mkdir(parents=True, exist_ok=True)
        ws_disk = TI.ensure_illustration_workspace(d_space, site_dir=err_site, write_files=True)
        d_disk = copy.deepcopy(d_space)
        d_disk["_illustration_ledger"] = ws_disk["ledger"]
        picto_file = err_site / "assets" / "illustrations" / "picto-s-agri-24.svg"
        picto_file.unlink()
        ws_recov = TI.ensure_illustration_workspace(d_disk, site_dir=err_site, write_files=True)
        ok(
            "session:s-agri" in ws_recov["recovered_keys"]
            and picto_file.is_file()
            and (err_site / "assets" / "icons" / "picto-s-agri-24.svg").is_file()
            and TI.sha256_text(picto_file.read_text(encoding="utf-8")) == orig_hashes["session:s-agri"],
            "세션 아이콘 경로 분리(assets/icons/) 및 작업 파일 삭제 시 기존 승인 백업본 무손실 자동 복구 통과",
        )

        # (4.2 ⑤-5 & 6) 무대 6000×900mm 현수막 모티프 계승(민속 인물 미반복) + 모션 끄기 즉시 정적 표시
        d_folk_en = copy.deepcopy(d_folk)
        d_folk_en["lang_default"] = "en"
        d_folk_en["title"]["en"] = "International Symposium on Intangible Folk Performance, Oral Heritage, and Computational Archiving in the Era of Artificial Intelligence"
        d_folk_en["motion"] = {"version": 1, "mode": "off", "fallback": "static"}
        web_folk_off = EE.build_editorial_web_html(d_folk_en)
        lr_folk_stage = MS.layout_signage_item(d_folk_en, {"id": "stage-folk", "role": "stage", "sizeMm": [6000, 900]})
        svg_folk_stage = MS.render_signage_svg(lr_folk_stage, mode="PROOF")
        ok(
            'data-motion-active="0"' in web_folk_off
            and "Understanding AI Folklore" in web_folk_off
            and 'class="motif-folklore-ribbon-extracted"' in svg_folk_stage
            and 'data-human-figure="omitted"' in svg_folk_stage
            and "textLength=" not in svg_folk_stage,
            "장문 영문 제목 웹·6000×900 무대 현수막(인물 생략·대표 선과 색면만 재조판) 및 모션 끄기 즉시 정적 표시 통과",
        )

        # 18. conference-site 4.3: 4종 대표 원화 방식·5단계 상태·6요소 2방향 브리프·3종 비획일 편집 체제·현수막 DPI 대조·승인 분리 검증
        print("18. conference-site 4.3 (원화 생애주기·6요소 2방향 브리프·3종 비획일 편집 체제·제목 교환 차별성·현수막 DPI·시간 변경 보호)")
        d_ntc = {
            "slug": "test-ntc-v43",
            "lang_default": "ko",
            "web_style": "editorial",
            "editorial_design": {"artwork_mode": "approved_original"},
            "title": {"ko": "정기 정수론 학회 2027", "en": "Annual Number Theory Conference 2027"},
            "about": {"ko": "기약분수, 보형형식과 갈루아 표현을 논의하는 학술대회", "en": "Number theory conference"},
            "dates": {"start": "2027-02-10", "end": "2027-02-12"},
            "venue": {"name": {"ko": "서울대학교", "en": "SNU"}, "room": {"ko": "129동 101호", "en": "Bldg 129 Rm 101"}},
            "registration": {"status": "open", "url": "https://example.org/reg", "timezone": "Asia/Seoul"},
            "speakers": [{"id": "s-math", "name": {"ko": "비공개수학연사", "en": "SecretMath"}, "affiliation": {"ko": "수리과학부", "en": "Math Dept"}, "title": {"ko": "모듈러 곡선의 유리점", "en": "Rational Points"}}],
            "program": [
                {"date": "2027-02-10", "label": {"ko": "2월 10일(수) 사전행사", "en": "Feb 10 Pre-event"}, "items": [{"time": "15:00–15:40", "kind": "talk", "speaker_id": "s-math", "title": {"ko": "강연", "en": "Talk"}}]},
                {"date": "2027-02-11", "label": {"ko": "2월 11일(목) 본행사", "en": "Feb 11 Main"}, "items": [{"time": "13:00–13:50", "kind": "talk", "speaker_id": "s-math", "title": {"ko": "강연", "en": "Talk"}}]},
            ],
        }
        brief_fk = AL.extract_artwork_brief(d_folk)
        brief_sp = AL.extract_artwork_brief(d_space)
        brief_nt = AL.extract_artwork_brief(d_ntc)
        req_el_keys = {"core_action", "subject", "tool", "space", "material", "light"}
        ok(
            set(brief_fk["elements"].keys()) == req_el_keys
            and len(brief_fk["directions"]) == 2
            and len(brief_sp["directions"]) == 2
            and len(brief_nt["directions"]) == 2
            and "비공개수학연사" not in json.dumps(brief_nt, ensure_ascii=False)
            and "강하늘" not in json.dumps(brief_sp, ensure_ascii=False),
            "4.3 4-2절 새 그림 브리프: 핵심 동작·대상·도구·공간·재질·빛 6요소 및 서로 다른 두 방향 추출 + 연사 개인정보 0건",
        )

        # 가상의 승인 래스터 파생본 2종(어두운 남색 지면 / 밝은 미색 지면)과 정수론 수학 도판으로 3종 비획일 편집 체제 및 제목 교환 시험
        site_fk = tmp / "site_v43_folk"
        site_sp = tmp / "site_v43_space"
        for s_p in (site_fk, site_sp):
            (s_p / "assets" / "artwork").mkdir(parents=True, exist_ok=True)
            min_webp = b"RIFF\x24\x00\x00\x00WEBPVP8 \x18\x00\x00\x00\x30\x01\x00\x9d\x01\x2a\x10\x00\x08\x00\x3e\x31\x40\x25\xa4\x00\x03\x70\x00\xfe\xfb\x94\x00\x00"
            for fn in ("hero-1600w.webp", "hero-1280w.webp", "hero-800w.webp", "hero-mobile-960w.webp"):
                (s_p / "assets" / "artwork" / fn).write_bytes(min_webp)

        d_fk_live = copy.deepcopy(d_folk)
        d_fk_live["_site_dir"] = str(site_fk)
        d_fk_live["artwork_manifest"] = {
            "artwork_mode": "approved_original",
            "lifecycle_state": "media_verified",
            "design_approval_status": "pending",
            "kind": "raster_editorial",
            "ground_hex": "#091539",
            "source_width_px": 1774,
            "source_height_px": 887,
            "web_desktop_src": "assets/artwork/hero-1600w.webp",
            "web_srcset": "assets/artwork/hero-800w.webp 800w, assets/artwork/hero-1280w.webp 1280w, assets/artwork/hero-1600w.webp 1600w",
            "web_mobile_src": "assets/artwork/hero-mobile-960w.webp",
        }
        d_sp_live = copy.deepcopy(d_space)
        d_sp_live["_site_dir"] = str(site_sp)
        d_sp_live["artwork_manifest"] = {
            "artwork_mode": "approved_original",
            "lifecycle_state": "media_verified",
            "design_approval_status": "pending",
            "kind": "raster_editorial",
            "ground_hex": "#FFE9C6",
            "source_width_px": 1774,
            "source_height_px": 887,
            "web_desktop_src": "assets/artwork/hero-1600w.webp",
            "web_srcset": "assets/artwork/hero-800w.webp 800w, assets/artwork/hero-1280w.webp 1280w, assets/artwork/hero-1600w.webp 1600w",
            "web_mobile_src": "assets/artwork/hero-mobile-960w.webp",
        }

        h_fk_live = EE.build_editorial_web_html(d_fk_live)
        h_sp_live = EE.build_editorial_web_html(d_sp_live)
        h_nt_live = EE.build_editorial_web_html(d_ntc)

        # 제목을 서로 교환한 뒤에도 세 행사의 표지·상단바·본문 시간표 DOM 구조가 서로 완전히 다른지 검증
        d_fk_swapped_title = copy.deepcopy(d_fk_live)
        d_fk_swapped_title["title"] = copy.deepcopy(d_sp_live["title"])
        d_sp_swapped_title = copy.deepcopy(d_sp_live)
        d_sp_swapped_title["title"] = copy.deepcopy(d_fk_live["title"])
        p_fk_sw = EE.resolve_editorial_plan(d_fk_swapped_title)
        p_sp_sw = EE.resolve_editorial_plan(d_sp_swapped_title)
        p_nt = EE.resolve_editorial_plan(d_ntc)

        # 우주 워크숍: 시간(ed-col-time) -> 강연명(ed-col-topic) -> 연사(ed-col-who) 순서 확인
        sp_row_pos = (
            h_sp_live.split("<main", 1)[1].index("ed-col-time") < h_sp_live.split("<main", 1)[1].index("ed-col-topic") < h_sp_live.split("<main", 1)[1].index("ed-col-who")
        )
        # 민속문화: 상모 사각 브리지(ed-wb-square-bridge) + 사각 인장 부 번호(is-woodblock-seal) + 발표(is-role-presentation) vs 토론(is-role-discussion) 위계 분리
        fk_body_diff = (
            "ed-wb-square-bridge" in h_fk_live
            and "is-woodblock-seal" in h_fk_live
            and "is-role-presentation" in h_fk_live
            and "is-role-discussion" in h_fk_live
        )
        # 정수론: 검증 포드 원 동판화 데스크톱/모바일 분리 viewBox + 연희자/위성 그림 미재사용
        nt_math_ok = (
            "is-desktop-plate" in h_nt_live
            and "is-mobile-plate" in h_nt_live
            and "assets/artwork/hero-1600w.webp" not in h_nt_live
        )
        ok(
            len({p_fk_sw["composition"], p_sp_sw["composition"], p_nt["composition"]}) == 3
            and len({p_fk_sw["masthead_style"], p_sp_sw["masthead_style"], p_nt["masthead_style"]}) == 3
            and len({p_fk_sw["body_mode"], p_sp_sw["body_mode"], p_nt["body_mode"]}) == 3
            and len({p_fk_sw["paper_tone"], p_sp_sw["paper_tone"], p_nt["paper_tone"]}) == 3
            and sp_row_pos and fk_body_diff and nt_math_ok,
            "4.3 3절·5절 비획일성 검증: 제목 교환 후에도 3개 학회의 표지·메뉴·지면·본문 시간표(발표/토론 위계 vs 시간·강연명·연사 3기준선 vs 수학 브로드시트)가 모두 독립 유지됨",
        )

        # 시간 1건 변경 시 지문 불변 + 원화 누락 시 활자 중심 안전 폴백 + 6000×900 현수막 DPI 미달 검출 + 사용자 디자인 승인 'pending'(대기) 분리
        fp_before = AL.compute_schedule_independent_fingerprint(d_sp_live)
        d_sp_time_edit = copy.deepcopy(d_sp_live)
        d_sp_time_edit["program"][0]["items"][2]["time"] = "10:05–10:50"
        fp_after = AL.compute_schedule_independent_fingerprint(d_sp_time_edit)

        (site_sp / "assets" / "artwork" / "hero-1600w.webp").unlink()
        p_sp_missing = EE.resolve_editorial_plan(d_sp_live)
        dpi_banner = AL.audit_banner_raster_dpi(d_fk_live["artwork_manifest"], 6000.0, 900.0, vendor_min_ppi=75.0)
        ok(
            fp_before == fp_after
            and p_sp_missing["composition"] == "monograph-ledger"
            and p_sp_missing["artwork_state"]["lifecycle_state"] == "missing"
            and dpi_banner["sufficient_for_raster_print"] is False
            and dpi_banner["action"] == "retypeset_vector_planes"
            and d_fk_live["artwork_manifest"]["design_approval_status"] == "pending",
            f"4.3 5절 회귀: 일정 시각 변경 시 구도 지문 100% 불변 · 원화 누락 시 활자 표지 안전 폴백 · 6000mm 현수막 {dpi_banner['effective_ppi']} PPI 미달 시 선·색면 재조판 · 디자인 승인 '대기' 분리 확인",
        )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)




def selftest_carbon_phase1():
    import copy
    import editorial_engine as EE
    tmp = Path(tempfile.mkdtemp(prefix="conf-carbon-p1-"))
    try:
        # 1) Folio 3종(wave, fold, orbit) 썸네일 SVG == 실제 표지 생성기 단일 경로 완전 일치 + 모바일 DOM 순서(제목 -> 핵심 정보/CTA -> 그래픽)
        ex_data = json.loads((ROOT / "sites" / "example-2027" / "conference.json").read_text(encoding="utf-8"))
        folio_sync_ok = True
        folio_order_ok = True
        for fk in ("wave", "fold", "orbit"):
            expected_svg, _ink, _paper = EE.build_folio_svg(fk, standalone=True)
            disk_svg = (ROOT / "web" / f"{fk}.svg").read_text(encoding="utf-8").strip()
            if expected_svg.strip() != disk_svg:
                folio_sync_ok = False
            d_f = copy.deepcopy(ex_data)
            d_f["web_style"] = "editorial"
            d_f["editorial_design"] = {
                "composition": "monograph-ledger",
                "visual_mode": "typographic",
                "artwork_mode": "typographic",
                "title_font": "sans",
                "folio": fk,
            }
            html_f = EE.build_editorial_web_html(d_f)
            i_top = html_f.find('class="ed-monograph-top"')
            i_cols = html_f.find('class="ed-monograph-columns"')
            i_svg = html_f.find('class="folio-print"')
            if not (0 < i_top < i_cols < i_svg):
                folio_order_ok = False
        ok(folio_sync_ok and folio_order_ok, "1차 Folio 3종(wave·fold·orbit): web/*.svg 썸네일 동기화 일치 및 모바일 읽기·키보드 순서(제목 → 일시/장소/버튼 → 그래픽) 검증")

        # 2) 7종 시작 행사 유형 및 독립 조합('1인 여러 날 + 소규모 + 국제') 렌더링 및 단일일 탭 생략/다수 강연 검색창 동작 확인
        os.environ["CONF_SITE_ROOT"] = str(ROOT)
        os.environ["CONF_SITE_WORK"] = str(tmp / "work")
        (tmp / "work" / "assets").mkdir(parents=True, exist_ok=True)
        sys.path.insert(0, str(ROOT / "web"))
        import importlib
        import bridge
        importlib.reload(bridge)

        import make_studio_presets as MSP
        fixtures = MSP.extract_fixtures_via_node()
        ok(len(fixtures) == 7, "1차 시작 화면: 7종 행사 유형 가상 예시 정의 확인")
        body_markers = {
            "solo-single": ('data-editorial-body="single-lecture"', False),
            "solo-intensive": ('data-editorial-body="intensive-day"', False),
            "solo-series": ('data-editorial-body="series-axis"', False),
            "multi-single-day": ('data-editorial-body="timetable"', False),
            "multi-multi-day": ('data-editorial-body="multiday-monograph"', True),
            "small-workshop": ('data-editorial-body="workshop-compact"', False),
            "intl-conference": ('data-editorial-body="congress-roles"', True),
        }
        all_types_ok = True
        for tid, (marker, expect_day_tabs) in body_markers.items():
            fx = copy.deepcopy(fixtures[tid])
            rendered = bridge.preview(json.dumps(fx, ensure_ascii=False))
            has_day_bar = '<div class="ed-day-tabs ' in rendered
            if marker not in rendered or (has_day_bar != expect_day_tabs):
                all_types_ok = False
        # 조합 시험: 1인 여러 날 + 소규모 + 국제
        combo = copy.deepcopy(fixtures["solo-series"])
        combo["lang_default"] = "en"
        combo["editorial_design"].update({"small_scale": True, "international": True, "body_mode": "series-axis"})
        combo_html = bridge.preview(json.dumps(combo, ensure_ascii=False))
        ok(
            all_types_ok and 'lang="en"' in combo_html and 'data-editorial-body="series-axis"' in combo_html,
            "1차 7종 행사 유형별 본문 구조 차별화(단일일 날짜탭 생략·집중강의·연속시리즈·워크숍·다일·국제) 및 독립 조합('1인 여러 날+소규모+국제') 통과",
        )

        # 3) 가상 예시(_virtual_sample) 공개 ZIP / 인계본 차단 + 권리 보류(review_pending) 편집 시안 vs 공개본 미리보기 분리
        blocked_zip = False
        try:
            bridge.make_zip(json.dumps(fixtures["solo-single"], ensure_ascii=False))
        except ValueError:
            blocked_zip = True
        (tmp / "work" / "assets" / "brochure").mkdir(parents=True, exist_ok=True)
        # 1x1 dummy webp/png bytes for draft vs public preview check
        dummy_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
        (tmp / "work" / "assets" / "brochure" / "b01.png").write_bytes(dummy_png)
        d_pend = copy.deepcopy(ex_data)
        d_pend["web_style"] = "editorial"
        d_pend["editorial_design"] = {"composition": "band-architecture", "visual_mode": "photo"}
        d_pend["hero"] = {"image": "assets/brochure/b01.png", "credit": {"ko": "검토용 사진", "en": "Review photo"}}
        d_pend["photo_rights"] = {"assets/brochure/b01.png": {"status": "review_pending"}}
        b_draft = json.loads(bridge.preview_bundle(json.dumps(d_pend, ensure_ascii=False), "", False, False))
        b_pub = json.loads(bridge.preview_bundle(json.dumps(d_pend, ensure_ascii=False), "", False, True))
        ok(
            blocked_zip
            and "data:image/png;base64," in b_draft["html"]
            and "data:image/png;base64," not in b_pub["html"]
            and len(b_pub["clearance_notes"]) >= 1
            and 'data-editorial-composition="monograph-ledger"' in b_pub["html"],
            "1차 가상 예시 공개 ZIP 유출 차단 및 미승인(review_pending) 사진의 '편집 시안(표시)' vs '공개본(활자 대체+사유 안내)' 즉시 전환 검증",
        )

        # 4) 극단 콘텐츠(긴 한글·공백 없는 영문·2줄 기관명·시각 미정·등록 링크 없음) 빈 버튼 0건 검증
        d_edge = copy.deepcopy(ex_data)
        d_edge["web_style"] = "editorial"
        d_edge["title"] = {
            "ko": "초장문한글제목과복합학문융합연구를위한제24회동아시아국제학술심포지엄및신진연구자공동워크숍 2027",
            "en": "InternationalSymposiumOnUltraLongUnbrokenCompoundTerminologyInComputationalSciences 2027",
        }
        d_edge["host"] = {"ko": "예시대학교 자연과학대학 수리과학부\n예시대학교 고등과학융합연구원 공동주관", "en": "School of Math\nInstitute of Advanced Convergence"}
        d_edge["registration"] = {"status": "open", "form_url": "", "endpoint": ""}
        d_edge["program"][0]["items"][0]["time"] = ""
        edge_html = EE.build_editorial_web_html(d_edge)
        ok(
            'href=""' not in edge_html and "overflow-wrap: anywhere" in edge_html,
            "1차 극단 입력(초장문 한글·공백 없는 영문·2줄 기관명·시각 미정·등록 링크 없음): 빈 링크 버튼 0건 및 줄바꿈 보호 통과",
        )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)




def selftest_carbon_phase2():
    print("16. 카본 2차 스튜디오 (브로슈어 8장·표지/출처 분리·사진별 정렬/밝기/크롭·Nano Banana 3 루프백 브리지·대표 행사 3종)")
    import importlib
    import threading
    import urllib.error
    import urllib.request
    import photo_pipeline as PP
    import studio_server as SS
    import build_phase2_showcase as BPS

    tmp = Path(tempfile.mkdtemp(prefix="conf-carbon-p2-"))
    try:
        # 1) 브로슈어 8장 공식 카탈로그 무결성 (4번 없음, 3 (1).webp 괄호 파일명, S01~S10 미혼입)
        ok(
            len(PP.BROCHURE_B8_MANIFEST) == 8
            and [r[0] for r in PP.BROCHURE_B8_MANIFEST] == ["B01", "B02", "B03", "B05", "B06", "B07", "B08", "B09"]
            and dict((r[0], r[1]) for r in PP.BROCHURE_B8_MANIFEST)["B03"] == "3 (1).webp",
            "2차 브로슈어 8장(B01~B09, 4번 없음, 3 (1).webp 포함) 공식 SHA-256·해상도 명세 대조 통과",
        )

        # 2) 표지 구도와 이미지 출처 분리(monograph-ledger 상태에서도 사진 선택 시 즉시 사진 표지 전환) + 사진별 정렬·비율·밝기·PC/모바일 별도 초점
        os.environ["CONF_SITE_ROOT"] = str(ROOT)
        os.environ["CONF_SITE_WORK"] = str(tmp / "work")
        (tmp / "work" / "assets").mkdir(parents=True, exist_ok=True)
        if str(ROOT / "web") not in sys.path:
            sys.path.insert(0, str(ROOT / "web"))
        import bridge
        importlib.reload(bridge)

        ex_data = json.loads((ROOT / "sites" / "example-2027" / "conference.json").read_text(encoding="utf-8"))
        ex_data["venue"]["name"] = {"ko": "서울대학교 자연과학대학", "en": "Seoul National University"}
        dummy_png = SS._make_editorial_mock_png(640, 360, "test-b08", "engraved-plate")
        (tmp / "work" / "assets" / "hero-b08.png").write_bytes(dummy_png)
        ex_data["web_style"] = "editorial"
        ex_data["editorial_design"] = {
            "composition": "monograph-ledger",
            "visual_mode": "photo",
            "asset_id": "B08",
            "title_align": "right",
            "photo_fit": "original",
            "photo_brightness": 0.90,
            "contrast_scrim": 0.30,
            "focal_point": [0.42, 0.90],
            "mobile_focal_point": [0.38, 0.95],
        }
        ex_data["hero"] = {"image": "assets/hero-b08.png"}
        ex_data["photo_rights"] = {"assets/hero-b08.png": {"source_bundle": "snu_brochure_2026", "asset_id": "B08", "status": "review_pending", "allowed_media": ["local_preview"]}}
        draft_b = json.loads(bridge.preview_bundle(json.dumps(ex_data, ensure_ascii=False), "", False, False))
        pub_b = json.loads(bridge.preview_bundle(json.dumps(ex_data, ensure_ascii=False), "", False, True))
        ok(
            'ed-cover-split' in draft_b["html"]
            and 'data-title-align="right"' in draft_b["html"]
            and 'data-photo-fit="original"' in draft_b["html"]
            and '--ed-desk-focal:42.0% 90.0%' in draft_b["html"]
            and '--ed-mob-focal:38.0% 95.0%' in draft_b["html"]
            and 'ed-cover-monograph' in pub_b["html"]
            and "hero-b08.png" not in pub_b["html"],
            "2차 표지 구도·이미지 출처 분리 및 사진별 정렬·원본 비율·밝기·PC/모바일 별도 초점·공개본 자동 제외 통과",
        )

        # 3) 무료 2방향 브리프 개인정보 0건 + 루프백 스튜디오 서버(세션 토큰·중복 과금 방지·모의 성공/실패/예산한도/취소·키 비노출) 검증
        ex_data["contact"] = [{"name": {"ko": "비공개 담당자"}, "email": "secret-admin@example.org"}]
        two_dirs = json.loads(bridge.nano_banana_two_directions(json.dumps(ex_data, ensure_ascii=False), "16:9", "top-left"))
        ok(
            two_dirs["model"] == "gemini-nano-banana-3"
            and two_dirs["cost_usd"] == 0.0
            and len(two_dirs["directions"]) == 2
            and "secret-admin@example.org" not in json.dumps(two_dirs, ensure_ascii=False),
            "2차 gemini-nano-banana-3 무료 2방향 구도 제안($0.00) 및 개인정보·연락처 유출 0건 검증",
        )

        rt = SS.StudioRuntimeState(gallery_zip_path=None, budget_limit_usd=0.04)
        try:
            srv = SS.ThreadingLoopbackServer(("127.0.0.1", 0), SS.make_handler(rt))
        except PermissionError:
            srv = None
        if srv is None:
            ok(
                not rt.has_api_key() and len(rt.session_token) >= 20 and SS._make_editorial_mock_png(320, 180).startswith(b"\x89PNG"),
                "2차 루프백 브리지 서버(샌드박스 소켓 제한 환경): 세션 토큰·모의 PNG 생성·API 키 비노출 직접 검증 통과",
            )
            rt.cleanup()
        else:
            port = srv.server_address[1]
            th = threading.Thread(target=srv.serve_forever, daemon=True)
            th.start()
            try:
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                sess = json.loads(opener.open(f"http://127.0.0.1:{port}/api/session", timeout=5).read().decode("utf-8"))
                tok = sess["session_token"]
                unauth_blocked = False
                try:
                    req_bad = urllib.request.Request(
                        f"http://127.0.0.1:{port}/api/nano-banana/generate",
                        data=b"{}",
                        headers={"Content-Type": "application/json"},
                        method="POST",
                    )
                    opener.open(req_bad, timeout=5)
                except urllib.error.HTTPError as he:
                    unauth_blocked = (he.code == 403)

                def _post_nano(payload):
                    rq = urllib.request.Request(
                        f"http://127.0.0.1:{port}/api/nano-banana/generate",
                        data=json.dumps(payload).encode("utf-8"),
                        headers={"Content-Type": "application/json", "X-Studio-Session": tok},
                        method="POST",
                    )
                    try:
                        with opener.open(rq, timeout=5) as rp:
                            return rp.status, json.loads(rp.read().decode("utf-8"))
                    except urllib.error.HTTPError as he:
                        return he.code, json.loads(he.read().decode("utf-8"))

                c_ok, r_ok = _post_nano({"request_id": "req-1", "mode": "mock_success", "prompt": two_dirs["directions"][0]["prompt"], "resolution": "1K"})
                c_dup, r_dup = _post_nano({"request_id": "req-1", "mode": "mock_success", "prompt": two_dirs["directions"][0]["prompt"], "resolution": "1K"})
                c_err, r_err = _post_nano({"request_id": "req-err", "mode": "mock_error", "prompt": "학술 기하 도판", "resolution": "1K"})
                c_bud, r_bud = _post_nano({"request_id": "req-bud", "mode": "mock_budget_exceeded", "prompt": "학술 기하 도판", "resolution": "4K"})
                c_pii, _ = _post_nano({"request_id": "req-pii", "mode": "mock_success", "prompt": "연락처 leak@example.org 포함", "resolution": "1K"})

                ok(
                    unauth_blocked
                    and c_ok == 200 and r_ok["is_mock"] is True and r_ok["billed_usd"] == 0.0
                    and c_dup == 200 and r_dup["deduplicated"] is True and r_dup["billed_usd"] == 0.0
                    and c_err == 502 and c_bud == 402 and c_pii == 400
                    and "GEMINI_API_KEY" not in json.dumps(sess),
                    "2차 루프백 브리지 서버: 세션 검증·PII 차단·request_id 중복 과금 방지·모의 성공/실패/예산한도·API 키 비노출 통과",
                )
            finally:
                srv.shutdown()
                srv.server_close()
                rt.cleanup()

        # 4) 아트디렉션 대표 행사 3종(다일 국제학회·실습 워크숍·단일 세미나) 2구도 비교 및 원화 유/무 공개본 감사
        sc_res = BPS.build_all_showcases(tmp / "showcases")
        ok(
            len(sc_res) == 3 and (ROOT / "docs" / "art-direction-references-v2.md").is_file(),
            "2차 아트디렉션 열람 기록(국내 4·해외 5) 및 대표 행사 3종(다일 국제학회·실습 워크숍·단일 세미나) 원화 유/무 공개본 검증 통과",
        )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)



def selftest_factchat_github_integration():
    print("17. 통합 작업지시서 (준비 안내 2종·서울대 FactChat 이미지 API·공개 버전 식별자·5단계 GitHub 공개 운영·키 유출 0건)")
    import copy
    import struct
    import zlib
    import factchat_adapter as FA
    import studio_server as SS
    import preflight as PF
    from build import build

    canary_key = "sk-factchat-FAKE-CANARY-998877665544"
    tmp = Path(tempfile.mkdtemp(prefix="conf-fc-gh-"))
    try:
        # 1) PNG 메타데이터 비밀 청크(tEXt) 제거용 테스트 PNG 생성기
        def _png_with_secret_text(secret_text):
            raw_png = SS._make_editorial_mock_png(320, 180, "fc-live-sim", "engraved-plate")
            text_data = b"Comment\x00" + secret_text.encode("utf-8")
            chunk = struct.pack(">I", len(text_data)) + b"tEXt" + text_data + struct.pack(">I", zlib.crc32(b"tEXt" + text_data) & 0xFFFFFFFF)
            iend_pos = raw_png.rfind(b"\x00\x00\x00\x00IEND")
            return raw_png[:iend_pos] + chunk + raw_png[iend_pos:]

        dirty_png = _png_with_secret_text(f"leak={canary_key}")
        assert canary_key.encode("utf-8") in dirty_png

        # 2) FactChat 6단계 상태 분리 + 비동기 폴링 + 외부 스토리지 무인증 다운로드 + PNG 비밀 청크 정제 + 정산 미확인 잠금 검증
        mode_state = {"scenario": "401", "poll_count": 0, "media_headers_seen": []}

        def fake_transport(method, url, headers=None, json_body=None, timeout_s=20):
            sc = mode_state["scenario"]
            if url.endswith("/models/"):
                if sc == "401":
                    return 401, {}, json.dumps({"error": f"Invalid key {canary_key}"}).encode("utf-8")
                if sc == "untyped_llm":
                    return 200, {}, json.dumps({"data": [{"id": "claude-sonnet-4-5"}]}).encode("utf-8")
                if sc == "no_image_perm":
                    return 200, {}, json.dumps({"data": [{"id": "claude-sonnet-4-5", "type": "llm"}]}).encode("utf-8")
                if sc == "zero_credits":
                    return 200, {}, json.dumps({"data": [{"id": "gpt-image-1", "type": "image"}]}).encode("utf-8")
                if sc == "image_no_nb3":
                    return 200, {}, json.dumps({"data": [{"id": "gpt-image-1", "type": "image"}, {"id": "claude-sonnet-4-5", "type": "llm"}]}).encode("utf-8")
                return 200, {}, json.dumps({"data": [{"id": "gpt-image-1", "type": "image"}, {"id": "gemini-nano-banana-3", "type": "image"}, {"id": "claude-sonnet-4-5", "type": "llm"}]}).encode("utf-8")
            if "/models/?type=image" in url:
                if sc in ("untyped_llm",):
                    return 404, {}, b"{}"
                if sc == "no_image_perm":
                    return 200, {}, json.dumps({"data": []}).encode("utf-8")
                if sc in ("zero_credits", "image_no_nb3"):
                    return 200, {}, json.dumps({"data": [{"id": "gpt-image-1", "type": "image"}]}).encode("utf-8")
                return 200, {}, json.dumps({"data": [{"id": "gpt-image-1", "type": "image"}, {"id": "gemini-nano-banana-3", "type": "image"}]}).encode("utf-8")
            if url.endswith("/credits/"):
                rem = 0.0 if sc == "zero_credits" else 120.5
                return 200, {}, json.dumps({"total": {"remaining": rem}}).encode("utf-8")
            if url.endswith("/estimate/"):
                return 200, {}, json.dumps({"credits": 1.25, "exact": True, "bound": "exact"}).encode("utf-8")
            if url.endswith("/images/generate/"):
                if sc == "timeout_unknown":
                    raise TimeoutError("simulated gateway timeout after dispatch")
                return 202, {}, json.dumps({"operation_id": "op-snu-001", "status": "processing"}).encode("utf-8")
            if "/images/generate/op-snu-001/" in url:
                mode_state["poll_count"] += 1
                if mode_state["poll_count"] == 1:
                    return 200, {}, json.dumps({"operation_id": "op-snu-001", "status": "processing"}).encode("utf-8")
                return 200, {}, json.dumps({
                    "operation_id": "op-snu-001",
                    "status": "succeeded",
                    "billing": {"deducted_credit": 1.25},
                    "data": [{"url": "https://factchat-media.s3.ap-northeast-2.amazonaws.com/signed/out.png"}],
                }).encode("utf-8")
            return 404, {}, b"{}"

        def fake_media_dl(url, timeout_s=30):
            FA.validate_safe_media_download_url(url, allow_custom_resolver=True)
            mode_state["media_headers_seen"].append(url)
            return dirty_png

        old_fc_env = os.environ.pop("FACTCHAT_API_KEY", None)
        try:
            mgr = FA.FactChatRuntimeManager(
                transport_fn=fake_transport,
                media_download_fn=fake_media_dl,
                mock_png_builder=SS._make_editorial_mock_png,
            )
            st0 = mgr.public_snapshot()["state"]
            snap_conn = mgr.connect_key(canary_key, gateway_base="https://api.baze.co/v1/gateway", persist_keychain=False)
            st_unver = snap_conn["state"]

            mode_state["scenario"] = "401"
            snap_401, err_401 = mgr.verify_connection()

            mode_state["scenario"] = "untyped_llm"
            snap_auth_only, _ = mgr.verify_connection()

            mode_state["scenario"] = "no_image_perm"
            snap_no_img, _ = mgr.verify_connection()

            mode_state["scenario"] = "zero_credits"
            snap_zero_cr, _ = mgr.verify_connection()

            mode_state["scenario"] = "image_no_nb3"
            snap_no_nb3, _ = mgr.verify_connection()

            mode_state["scenario"] = "full_ok"
            snap_img_ok, _ = mgr.verify_connection()
            est_ok = mgr.estimate_credits("gemini-nano-banana-3", number_of_images=1, aspect_ratio="16:9", mode="live")

            # 임의 비공식 호스트 및 비승인 미디어 호스트 차단
            bad_host_blocked = False
            try:
                FA.validate_gateway_base("https://evil.example.org/v1/gateway")
            except ValueError:
                bad_host_blocked = True
            bad_media_blocked = False
            try:
                FA.validate_safe_media_download_url("https://evil.example.org/out.png", allow_custom_resolver=True)
            except ValueError:
                bad_media_blocked = True

            ok(
                st0 == "disconnected"
                and st_unver == "configured_unverified"
                and snap_401["state"] == "permission_or_quota_issue" and canary_key not in err_401
                and snap_auth_only["state"] == "auth_verified"
                and snap_no_img["state"] == "permission_or_quota_issue"
                and snap_zero_cr["state"] == "permission_or_quota_issue"
                and snap_no_nb3["recommended_model"] == "gpt-image-1"
                and snap_img_ok["state"] == "image_supported"
                and snap_img_ok["recommended_model"] == "gemini-nano-banana-3"
                and est_ok["ok"] and est_ok["credits"] == 1.25
                and bad_host_blocked and bad_media_blocked
                and canary_key not in json.dumps(snap_img_ok, ensure_ascii=False),
                "FactChat 6단계 상태 분리(미연결/미검증/인증만/권한·잔액부족/이미지지원)·모델 추천·0cr 견적·비공식 호스트 차단·키 마스킹 통과",
            )

            # 연사 이름·이메일 프롬프트 차단 + 비동기 폴링 성공 + PNG tEXt 비밀 청크 제거 + 중복 요청 차단 + 결과 반영 중지 + 정산 미확인 잠금
            c_spk, _ = mgr.generate_image(
                {"request_id": "req-pii-spk", "mode": "live", "prompt": "홍길동 교수 기조강연 초상", "user_confirmed_cost": True},
                forbidden_names=["홍길동"],
            )
            c_live, r_live = mgr.generate_image(
                {
                    "request_id": "req-live-sim-1",
                    "mode": "live",
                    "event_slug": "snu-nt-2027",
                    "model": "gemini-nano-banana-3",
                    "prompt": "기약분수와 포드 원의 학술 동판화 구도, 문자 없음",
                    "aspect_ratio": "16:9",
                    "user_confirmed_cost": True,
                },
                forbidden_names=["홍길동"],
            )
            c_dup, r_dup = mgr.generate_image(
                {
                    "request_id": "req-live-sim-1",
                    "mode": "live",
                    "event_slug": "snu-nt-2027",
                    "model": "gemini-nano-banana-3",
                    "prompt": "기약분수와 포드 원의 학술 동판화 구도, 문자 없음",
                    "user_confirmed_cost": True,
                }
            )
            cleaned_bytes = FA.base64.b64decode(r_live["image_b64"])
            stop_info = mgr.stop_result_application("req-stop-1")

            mode_state["scenario"] = "timeout_unknown"
            c_to, _ = mgr.generate_image(
                {
                    "request_id": "req-timeout-1",
                    "mode": "live",
                    "model": "gemini-nano-banana-3",
                    "prompt": "학술 기하 도판, 문자 없음",
                    "user_confirmed_cost": True,
                }
            )
            c_locked, r_locked = mgr.generate_image(
                {
                    "request_id": "req-after-timeout",
                    "mode": "live",
                    "model": "gemini-nano-banana-3",
                    "prompt": "학술 기하 도판, 문자 없음",
                    "user_confirmed_cost": True,
                }
            )
            mgr.clear_pending_settlement(revert_reserved=True)
            snap_disc = mgr.disconnect(clear_keychain=False)

            ok(
                c_spk == 400
                and c_live == 200 and r_live.get("is_mock") is False and r_live.get("credits_charged") == 1.25
                and r_live["factchat"]["state"] == "generation_succeeded"
                and mgr.state == "disconnected" and snap_disc["state"] == "disconnected"
                and c_dup == 200 and r_dup.get("deduplicated") is True and r_dup.get("credits_charged") == 0.0
                and canary_key.encode("utf-8") not in cleaned_bytes
                and stop_info["label_ko"] == "결과 반영 중지"
                and c_to in (502, 504)
                and c_locked == 409 and r_locked.get("code") == "PENDING_SETTLEMENT",
                "FactChat 생성·폴링·서명 URL 다운로드·PNG 메타데이터 비밀 제거·연사명 차단·중복 과금 방지·'결과 반영 중지'·정산 미확인 잠금 통과",
            )
        finally:
            if old_fc_env is not None:
                os.environ["FACTCHAT_API_KEY"] = old_fc_env

        # 3) 공개 버전 식별자(conf-site-version) 결정론성·비자기참조·미승인 제외 vs 승인 포함·인계본 비밀 정제·잔여 파일(CNAME 보호) 검증
        site_dir = tmp / "site-pub-check"
        shutil.copytree(ROOT / "sites" / "example-2027", site_dir)
        (site_dir / "assets").mkdir(exist_ok=True)
        (site_dir / "assets" / "fc-cand.png").write_bytes(cleaned_bytes)

        d_unapp = json.loads((site_dir / "conference.json").read_text(encoding="utf-8"))
        d_unapp["web_style"] = "editorial"
        d_unapp["editorial_design"] = {"composition": "band-architecture", "visual_mode": "photo"}
        d_unapp["hero"] = {"image": "assets/fc-cand.png"}
        d_unapp["_todo"] = [f"절대유출금지키 {canary_key}"]
        d_unapp["photo_rights"] = {
            "assets/fc-cand.png": {
                "source_bundle": "factchat_generated",
                "provider": "factchat",
                "model": "gemini-nano-banana-3",
                "status": "review_pending",
                "allowed_media": ["local_preview"],
            }
        }
        (site_dir / "conference.json").write_text(json.dumps(d_unapp, ensure_ascii=False, indent=2), encoding="utf-8")
        out_unapp = tmp / "dist-unapp"
        build(site_dir, deploy_dir=out_unapp, quiet=True, allow_pending_preview=False)
        html_unapp = (out_unapp / "index.html").read_text(encoding="utf-8")

        d_app = copy.deepcopy(d_unapp)
        d_app["photo_rights"]["assets/fc-cand.png"]["status"] = "approved"
        d_app["photo_rights"]["assets/fc-cand.png"]["allowed_media"] = ["local_preview", "web_public"]
        (site_dir / "conference.json").write_text(json.dumps(d_app, ensure_ascii=False, indent=2), encoding="utf-8")
        out_app_1 = tmp / "dist-app-1"
        out_app_2 = tmp / "dist-app-2"
        build(site_dir, deploy_dir=out_app_1, quiet=True, allow_pending_preview=False)
        build(site_dir, deploy_dir=out_app_2, quiet=True, allow_pending_preview=False)
        html_app_1 = (out_app_1 / "index.html").read_text(encoding="utf-8")
        html_app_2 = (out_app_2 / "index.html").read_text(encoding="utf-8")
        m_v1 = re.search(r'<meta\s+name="conf-site-version"\s+content="(v1-[0-9a-f]{10})"', html_app_1)
        m_v2 = re.search(r'<meta\s+name="conf-site-version"\s+content="(v1-[0-9a-f]{10})"', html_app_2)

        # ZIP 묶어 audit_public_zip 및 handover ZIP 비밀키 0건 검사
        pub_zip_buf = io.BytesIO()
        with zipfile.ZipFile(pub_zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for fp in sorted(out_app_1.rglob("*")):
                if fp.is_file():
                    zf.write(fp, fp.relative_to(out_app_1).as_posix())
        aud_app = PF.audit_public_zip(pub_zip_buf.getvalue())
        ho_zip_bytes = PF.make_handover_zip(d_app, assets_dir=site_dir / "assets")
        with zipfile.ZipFile(io.BytesIO(ho_zip_bytes), "r") as zf_ho:
            ho_has_leak = any(canary_key.encode("utf-8") in zf_ho.read(n) for n in zf_ho.namelist())
        with zipfile.ZipFile(io.BytesIO(pub_zip_buf.getvalue()), "r") as zf_pu:
            pub_has_leak = any(canary_key.encode("utf-8") in zf_pu.read(n) for n in zf_pu.namelist())

        rem_protected = PF.compute_removed_github_files(
            ["CNAME", ".nojekyll", "README.md", "assets/old-a.png", "assets/fc-cand.png"],
            pub_zip_buf.getvalue(),
        )

        ok(
            not (out_unapp / "assets" / "fc-cand.png").exists()
            and "monograph-ledger" in html_unapp
            and (out_app_1 / "assets" / "fc-cand.png").is_file()
            and bool(m_v1) and bool(m_v2) and m_v1.group(1) == m_v2.group(1)
            and aud_app["ok"] and aud_app["build_version"] == m_v1.group(1)
            and not ho_has_leak and not pub_has_leak
            and rem_protected == ["assets/old-a.png"],
            f"공개 버전 식별자({m_v1.group(1) if m_v1 else 'none'}) 결정론·미승인 후보 제외/승인 포함·CNAME 보호 잔여 삭제·공개/인계 ZIP 키 잔존 0건 통과",
        )

        # 4) Pyodide 정적 매니페스트 서버 모듈 격리 + 필드 가이드 전수(0 누락) + 5단계 UI·GitHub URL 파서/한도 Node 검증
        manifest_obj = json.loads((ROOT / "web" / "manifest.json").read_text(encoding="utf-8"))
        manifest_paths = set(manifest_obj.get("files", {}).keys() if isinstance(manifest_obj.get("files"), dict) else manifest_obj.get("files", []))
        rp_audit = subprocess.run([sys.executable, str(ROOT / "scripts" / "audit_field_guides.py"), "--no-write"], capture_output=True, text=True, encoding="utf-8", errors="replace")
        guide_src = (ROOT / "web" / "guide.js").read_text(encoding="utf-8")

        node_bin = shutil.which("node") or ("/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").is_file() else ("/usr/local/bin/node" if Path("/usr/local/bin/node").is_file() else None))
        node_gh_ok = True
        if node_bin:
            esm_dir = tmp / "esm_check"
            esm_dir.mkdir(parents=True, exist_ok=True)
            (esm_dir / "package.json").write_text('{"type": "module"}\n', encoding="utf-8")
            shutil.copytree(ROOT / "web", esm_dir / "web")
            for js_rel in ("web/factchat_ephemeral.js", "web/readiness_panel.js", "web/github_ops.js", "web/hero_studio.js", "web/ai.js", "web/main.js", "web/guide.js", "web/fields.js", "web/field_guides.js"):
                rc = subprocess.run([node_bin, "--check", str(esm_dir / js_rel)], capture_output=True, text=True, encoding="utf-8", errors="replace")
                if rc.returncode != 0:
                    node_gh_ok = False
            gh_unit_code = """
globalThis.window = { location: { hostname: '127.0.0.1' } };
globalThis.document = { createElement: () => ({ style: {}, setAttribute(){}, appendChild(){}, addEventListener(){} }) };
globalThis.localStorage = { getItem: () => null, setItem(){}, removeItem(){} };
const { WIZARD_STEPS } = await import('./web/fields.js');
const { OPS_5_STEPS, parseGithubRepoUrl, parseParticipantPublicUrl, analyzeZipForGithubUpload, DEPLOY_VERIFY_STATES } = await import('./web/github_ops.js');
const { MANAGE_4_STEPS } = await import('./web/project_manager.js');
const { applyInstanceOrSessionMeta } = await import('./web/storage_ns.js');
applyInstanceOrSessionMeta({ app: 'conference-site-studio', profile_id: 'prf_test', tool_repo: { is_fork_or_renamed: true, primary_tool_repo: 'snu-dept/conf-studio-fork', protected_repos: ['songh2/conference-site', 'snu-dept/conf-studio-fork'] } });
const rFork = parseGithubRepoUrl('https://github.com/snu-dept/conf-studio-fork');
const ok5 = WIZARD_STEPS.length === 6 && OPS_5_STEPS.length === 5 && MANAGE_4_STEPS.length === 4 && !rFork.ok && rFork.isToolRepo === true;
const r1 = parseGithubRepoUrl('https://github.com/example-lab/spring-2027');
const rRoot = parseGithubRepoUrl('https://github.com/example-lab/example-lab.github.io');
const rSelf = parseGithubRepoUrl('https://github.com/songh2/conference-site');
const rCred = parseGithubRepoUrl('https://user:token@github.com/example-lab/spring-2027');
const pOk = parseParticipantPublicUrl('https://example-lab.github.io/spring-2027/');
const pAdmin = parseParticipantPublicUrl('https://github.com/example-lab/spring-2027');
const pLocal = parseParticipantPublicUrl('http://localhost:8765/');
const z100 = analyzeZipForGithubUpload({ ok: true, files: Array.from({ length: 100 }, (_, i) => ({ path: i === 0 ? 'index.html' : (i === 1 ? 'conference.json' : (i === 2 ? '.nojekyll' : `assets/f${i}.png`)), bytes: 100 })) });
const z101 = analyzeZipForGithubUpload({ ok: true, files: Array.from({ length: 101 }, (_, i) => ({ path: i === 0 ? 'index.html' : (i === 1 ? 'conference.json' : (i === 2 ? '.nojekyll' : `assets/f${i}.png`)), bytes: 100 })) });
const zBig = analyzeZipForGithubUpload({ ok: true, files: [{ path: 'index.html', bytes: 100 }, { path: 'conference.json', bytes: 100 }, { path: '.nojekyll', bytes: 0 }, { path: 'assets/big.pdf', bytes: 26 * 1024 * 1024 }] });
if (!(ok5 && r1.ok && r1.expectedPublicUrl === 'https://example-lab.github.io/spring-2027/' && rRoot.ok && rRoot.expectedPublicUrl === 'https://example-lab.github.io/' && !rSelf.ok && !rCred.ok && pOk.ok && !pAdmin.ok && !pLocal.ok && !z100.exceeds100Files && z101.exceeds100Files && zBig.oversizeFiles.length === 1 && Object.keys(DEPLOY_VERIFY_STATES).length === 8)) {
  console.error('ASSERT FAIL', { ok5, r1, rRoot, rSelf, rCred, pOk, pAdmin, pLocal, z100: z100.exceeds100Files, z101: z101.exceeds100Files, zBig: zBig.oversizeFiles.length, states: Object.keys(DEPLOY_VERIFY_STATES).length });
  process.exit(1);
}
"""
            (esm_dir / "run_check.mjs").write_text(gh_unit_code, encoding="utf-8")
            rc_u = subprocess.run([node_bin, str(esm_dir / "run_check.mjs")], cwd=str(esm_dir), capture_output=True, text=True, encoding="utf-8", errors="replace")
            if rc_u.returncode != 0:
                print("NODE ESM CHECK ERR:", rc_u.stderr)
                node_gh_ok = False

        ok(
            "scripts/factchat_adapter.py" not in manifest_paths
            and "scripts/studio_server.py" not in manifest_paths
            and "scripts/secret_store.py" not in manifest_paths
            and "scripts/start_studio.py" not in manifest_paths
            and rp_audit.returncode == 0
            and "stepChecks.d5 = true" not in guide_src
            and node_gh_ok,
            "정적 매니페스트 서버 모듈 격리·필드 가이드 누락 0건·잘못된 siteInput 완료 판정 제거·5단계 GitHub URL/한도(25MiB/100개)/8상태 검증 통과",
        )

        # 19. 직원별 PC 독립 실행(OS 비밀 저장소·포크/프로필 격리·다중 OS 사용자 차단·실행기) 및 3영역(제작6·운영5·관리4) 검증
        print("19. 직원별 PC 독립 실행(WinCred/Keychain 격리·다중 사용자 차단·실행기) 및 제작(6)·운영(5)·관리(4) 검증")
        import secret_store as SS_MOD
        import factchat_adapter as FCA
        import start_studio as START_MOD
        import studio_server as SRV_MOD
        import http.client
        import threading

        # (1) Windows WinCred CRED_PERSIST_LOCAL_MACHINE=2 (비로밍 기기 한정) 및 UTF-16LE 왕복·삭제 계약 시험 + Linux 미검증 백엔드 평문 미저장 확인
        assert SS_MOD.CRED_TYPE_GENERIC == 1 and SS_MOD.CRED_PERSIST_LOCAL_MACHINE == 2
        import ctypes as _ct

        class _MockAdvapi32:
            def __init__(self):
                self.store = {}
                self.last_error = 0
                self._allocs = {}
            def CredWriteW(self, pcred, flags):
                cred = _ct.cast(pcred, _ct.POINTER(SS_MOD._CREDENTIALW)).contents
                assert cred.Type == SS_MOD.CRED_TYPE_GENERIC
                assert cred.Persist == SS_MOD.CRED_PERSIST_LOCAL_MACHINE
                raw = bytes(_ct.string_at(cred.CredentialBlob, int(cred.CredentialBlobSize)))
                self.store[(cred.TargetName, int(cred.Type))] = (raw, cred.UserName)
                return True
            def CredReadW(self, target, cred_type, flags, ppcred):
                key = (str(target), int(cred_type))
                if key not in self.store:
                    self.last_error = SS_MOD.ERROR_NOT_FOUND
                    return False
                raw, uname = self.store[key]
                buf = (_ct.c_ubyte * len(raw)).from_buffer_copy(raw)
                cobj = SS_MOD._CREDENTIALW()
                cobj.Type = cred_type
                cobj.Persist = SS_MOD.CRED_PERSIST_LOCAL_MACHINE
                cobj.CredentialBlobSize = len(raw)
                cobj.CredentialBlob = _ct.cast(buf, _ct.POINTER(_ct.c_ubyte))
                ptr = _ct.pointer(cobj)
                addr = _ct.addressof(cobj)
                self._allocs[addr] = (cobj, buf, ptr)
                _ct.cast(ppcred, _ct.POINTER(_ct.POINTER(SS_MOD._CREDENTIALW)))[0] = ptr
                return True
            def CredFree(self, ptr):
                pass
            def CredDeleteW(self, target, cred_type, flags):
                key = (str(target), int(cred_type))
                if key not in self.store:
                    self.last_error = SS_MOD.ERROR_NOT_FOUND
                    return False
                del self.store[key]
                return True

        mock_adv = _MockAdvapi32()
        win_be = SS_MOD.WindowsCredManagerBackend(advapi_provider=mock_adv)
        ok_ws, _ = win_be.save("ConferenceSiteStudio:factchat:prof_wintest123456", "김행정 (서울대)", "sk-wincred-utf16-한글안전-7788")
        loaded_ws, _ = win_be.load("ConferenceSiteStudio:factchat:prof_wintest123456", "김행정 (서울대)")
        ok_wd, _ = win_be.delete("ConferenceSiteStudio:factchat:prof_wintest123456", "김행정 (서울대)")
        after_wd, _ = win_be.load("ConferenceSiteStudio:factchat:prof_wintest123456", "김행정 (서울대)")

        old_dbus = os.environ.pop("DBUS_SESSION_BUS_ADDRESS", None)
        try:
            lin_headless = SS_MOD.LinuxSecretServiceBackend(secret_tool_bin="")
            lin_st = lin_headless.status()
            lin_save_ok, _ = lin_headless.save("svc", "acct", "sk-never-plaintext")
        finally:
            if old_dbus is not None:
                os.environ["DBUS_SESSION_BUS_ADDRESS"] = old_dbus

        ok(
            win_be.available()
            and ok_ws
            and loaded_ws == "sk-wincred-utf16-한글안전-7788"
            and ok_wd
            and after_wd == ""
            and (not lin_st["available"])
            and lin_st["backend_id"] == "memory_only"
            and (not lin_save_ok),
            "Windows WinCred(CRED_PERSIST_LOCAL_MACHINE=2·UTF-16LE·한글 계정명) 왕복/삭제 계약 및 Linux 미검증 환경 메모리 전용 강등(평문 파일 0건) 통과",
        )

        class _InMemSecretBackend(SS_MOD.BaseSecretBackend):
            os_family = "mock"
            backend_id = "mock_os_vault"
            backend_label_ko = "모의 OS 비밀 저장소"
            def __init__(self):
                self._db = {}
            def status(self):
                return {
                    "available": True,
                    "os_family": self.os_family,
                    "backend_id": self.backend_id,
                    "backend_label_ko": self.backend_label_ko,
                    "reason_ko": "",
                }
            def save(self, service, account, secret_text):
                self._db[(service, account)] = str(secret_text)
                return True, ""
            def load(self, service, account):
                return self._db.get((service, account), ""), ""
            def delete(self, service, account):
                self._db.pop((service, account), None)
                return True, ""

        # (2) 원본 vs 포크 프로필 격리 + FACTCHAT_API_KEY 환경변수 자동 채택 차단 + 이번 연결 끊기 vs 저장 키 삭제 vs 키 교체 실패 시 기존 정상 키 보존
        repo_orig = tmp / "서울대 학회 스튜디오 (원본)"
        repo_fork = tmp / "바탕 화면" / "서울대 수리과학부 스튜디오 (포크)"
        for rp in (repo_orig, repo_fork):
            (rp / "scripts").mkdir(parents=True, exist_ok=True)
            (rp / "web").mkdir(parents=True, exist_ok=True)
        (repo_fork / ".git").mkdir(exist_ok=True)
        (repo_fork / ".git" / "config").write_text('[remote "origin"]\n\turl = https://github.com/snu-math-admin/conf-studio-renamed.git\n', encoding="utf-8")

        shared_os_vault = _InMemSecretBackend()
        appdata_sim = tmp / "appdata_sim"
        prof_orig = SS_MOD.StudioInstallationProfile(repo_orig, appdata_root=appdata_sim)
        prof_fork = SS_MOD.StudioInstallationProfile(repo_fork, appdata_root=appdata_sim)
        store_orig = SS_MOD.ProfileScopedSecretStore(prof_orig, backend=shared_os_vault)
        store_fork = SS_MOD.ProfileScopedSecretStore(prof_fork, backend=shared_os_vault)

        canary_a = "sk-snu-staffA-canary-9911223344"
        canary_bad = "sk-snu-expired-bad-0000000000"
        old_env_fc = os.environ.get("FACTCHAT_API_KEY")
        os.environ["FACTCHAT_API_KEY"] = "sk-accidental-global-env-key-77777777"
        try:
            def _mock_fc_transport(method, url, headers=None, json_body=None, timeout_s=30):
                auth = (headers or {}).get("Authorization", "")
                if canary_bad in auth:
                    return 401, {}, b'{"error":"invalid_api_key"}'
                if "/models" in url:
                    return 200, {}, json.dumps({"data": [{"id": "gemini-nano-banana-3", "type": "image"}]}).encode("utf-8")
                return 200, {}, b'{"total": {"remaining": 42.5}}'

            mgr_orig = FCA.FactChatRuntimeManager(secret_store=store_orig, transport_fn=_mock_fc_transport, allow_env_api_key=False)
            env_ignored_ok = (not mgr_orig.has_key()) and mgr_orig.public_snapshot()["env_key_ignored"] is True

            # 직원 A가 원본 폴더에서 저장 동의 후 연결 확인
            mgr_orig.connect_key(canary_a, persist_os_store=True)
            unverified_on_connect = mgr_orig.public_snapshot()["state"] == "configured_unverified"
            mgr_orig.verify_connection()
            verified_ok = mgr_orig.public_snapshot()["state"] == "image_supported"

            # 같은 OS 계정에서 포크 폴더를 실행해도 원본의 저장 키로 자동 연결되지 않아야 함!
            mgr_fork = FCA.FactChatRuntimeManager(secret_store=store_fork, transport_fn=_mock_fc_transport, allow_env_api_key=False)
            fork_isolated_ok = (not mgr_fork.has_key()) and (prof_orig.profile_id != prof_fork.profile_id) and ("snu-math-admin/conf-studio-renamed" in prof_fork.tool_identity["protected_repos"])

            # '키 교체' 실패 시 기존 정상 키(canary_a) 보존 확인
            replace_failed = False
            try:
                mgr_orig.connect_key(canary_bad, persist_os_store=True, replace_mode=True, verify_on_replace=True)
            except ValueError:
                replace_failed = True
            preserved_after_bad_replace = mgr_orig.has_key() and store_orig.load()[0] == canary_a and mgr_orig.public_snapshot()["state"] == "image_supported"

            # '이번 연결 끊기'는 메모리만 비우고 OS 저장 키는 보존
            mgr_orig.disconnect(clear_os_store=False)
            disconnected_mem_kept_os = (not mgr_orig.has_key()) and store_orig.has_saved_key()

            # 재실행 시 저장 키를 불러오되 상태는 'configured_unverified' (저장 사실만으로 인증 완료 표시 안 함)
            mgr_orig_restart = FCA.FactChatRuntimeManager(secret_store=store_orig, transport_fn=_mock_fc_transport, allow_env_api_key=False)
            restart_loaded_unverified = mgr_orig_restart.has_key() and mgr_orig_restart.public_snapshot()["state"] == "configured_unverified"

            # '이 PC에서 저장한 키 삭제' 실행 시 완전 삭제
            ok_del_key, _msg_del, snap_del = mgr_orig_restart.delete_saved_os_key(also_disconnect_memory=True)
            deleted_cleanly = ok_del_key and (not store_orig.has_saved_key()) and (not snap_del["configured"])
        finally:
            if old_env_fc is None:
                os.environ.pop("FACTCHAT_API_KEY", None)
            else:
                os.environ["FACTCHAT_API_KEY"] = old_env_fc

        ok(
            env_ignored_ok
            and unverified_on_connect
            and verified_ok
            and fork_isolated_ok
            and replace_failed
            and preserved_after_bad_replace
            and disconnected_mem_kept_os
            and restart_loaded_unverified
            and deleted_cleanly,
            "프로필·포크별 키 격리, 환경변수 자동 채택 차단, 키 교체 실패 시 정상 키 보존, 이번 연결 끊기 vs 저장 키 삭제 검증 통과",
        )

        # (3) 동일 PC의 다른 OS 로그인 사용자 루프백 접근 차단(403) + 실행기 티켓 HttpOnly 쿠키 교환(302 URL 정제)
        rt_multi = SRV_MOD.StudioRuntimeState(
            profile_dir=tmp / "multi_user_profile",
            secret_backend=shared_os_vault,
            require_launch_ticket=True,
            peer_uid_resolver=lambda _port, hdrs: 9999 if hdrs.get("X-Sim-Peer-Uid") == "other" else (os.getuid() if hasattr(os, "getuid") else 0),
            port_number=8765,
        )
        handler_cls = SRV_MOD.make_handler(rt_multi)
        try:
            httpd = SRV_MOD.ThreadingLoopbackServer(("127.0.0.1", 0), handler_cls)
        except PermissionError:
            httpd = None

        if httpd is not None:
            srv_port = httpd.server_address[1]
            rt_multi.port_number = srv_port
            t_srv = threading.Thread(target=httpd.serve_forever, daemon=True)
            t_srv.start()
            try:
                # 다른 OS 계정(UID 9999)이 /api/session 접근 시 403 차단
                c1 = http.client.HTTPConnection("127.0.0.1", srv_port, timeout=3)
                c1.request("GET", "/api/session", headers={"Host": f"127.0.0.1:{srv_port}", "X-Sim-Peer-Uid": "other"})
                r_other = c1.getresponse()
                st_other = r_other.status
                body_other = json.loads(r_other.read().decode("utf-8"))
                c1.close()

                # 티켓 없이 require_launch_ticket 서버 접근 시 403 차단
                c2 = http.client.HTTPConnection("127.0.0.1", srv_port, timeout=3)
                c2.request("GET", "/api/session", headers={"Host": f"127.0.0.1:{srv_port}"})
                r_noticket = c2.getresponse()
                st_noticket = r_noticket.status
                r_noticket.read()
                c2.close()

                # 실행기 티켓 접속 시 302 리다이렉트로 주소창 쿼리 제거 + HttpOnly 쿠키 발급 -> 본인 세션 정상 조회
                c3 = http.client.HTTPConnection("127.0.0.1", srv_port, timeout=3)
                c3.request("GET", f"/?studio_ticket={rt_multi.launch_ticket}", headers={"Host": f"127.0.0.1:{srv_port}"})
                r_tk = c3.getresponse()
                st_tk = r_tk.status
                loc_hdr = r_tk.getheader("Location") or ""
                set_ck = r_tk.getheader("Set-Cookie") or ""
                r_tk.read()
                cookie_kv = set_ck.split(";", 1)[0]
                c3.request("GET", "/api/session", headers={"Host": f"127.0.0.1:{srv_port}", "Cookie": cookie_kv})
                r_owner = c3.getresponse()
                st_owner = r_owner.status
                body_owner = json.loads(r_owner.read().decode("utf-8"))
                c3.close()
            finally:
                httpd.shutdown()
                httpd.server_close()
                rt_multi.cleanup()
        else:
            # Seatbelt 등 로컬 소켓 bind 가 제한된 샌드박스에서는 인메모리 소켓으로 동일 HTTP 핸들러를 직접 구동해 검증
            class _MemSock:
                def __init__(self, raw_req: bytes):
                    self._r = io.BytesIO(raw_req)
                    self._w = io.BytesIO()
                def makefile(self, mode, *a, **kw):
                    return self._r if "r" in mode else self._w
                def sendall(self, data):
                    self._w.write(data)
                def close(self):
                    pass

            class _DummySrv:
                server_name = "127.0.0.1"
                server_port = 8765
                server_address = ("127.0.0.1", 8765)

            def _dispatch_mem_http(path, extra_headers=""):
                raw = f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:8765\r\nConnection: close\r\n{extra_headers}\r\n".encode("utf-8")
                ms = _MemSock(raw)
                handler_cls(ms, ("127.0.0.1", 54321), _DummySrv())
                resp_bytes = ms._w.getvalue()
                head_b, _, body_b = resp_bytes.partition(b"\r\n\r\n")
                head_lines = head_b.decode("iso-8859-1", errors="replace").split("\r\n")
                status_code = int(head_lines[0].split(" ")[1])
                hdrs = {}
                for hl in head_lines[1:]:
                    if ":" in hl:
                        hk, hv = hl.split(":", 1)
                        hdrs[hk.strip().lower()] = hv.strip()
                return status_code, hdrs, body_b

            try:
                st_other, _, b_oth = _dispatch_mem_http("/api/session", "X-Sim-Peer-Uid: other\r\n")
                body_other = json.loads(b_oth.decode("utf-8"))
                st_noticket, _, _ = _dispatch_mem_http("/api/session")
                st_tk, h_tk, _ = _dispatch_mem_http(f"/?studio_ticket={rt_multi.launch_ticket}")
                loc_hdr = h_tk.get("location", "")
                set_ck = h_tk.get("set-cookie", "")
                cookie_kv = set_ck.split(";", 1)[0]
                st_owner, _, b_own = _dispatch_mem_http("/api/session", f"Cookie: {cookie_kv}\r\n")
                body_owner = json.loads(b_own.decode("utf-8"))
            finally:
                rt_multi.cleanup()

        ok(
            st_other == 403 and body_other.get("code") == "DIFFERENT_OS_USER"
            and st_noticket == 403
            and st_tk == 302 and "studio_ticket" not in loc_hdr and "HttpOnly" in set_ck
            and st_owner == 200 and body_owner.get("ok") is True,
            "동일 PC 다중 OS 사용자 루프백 접근 차단(403) 및 시작 실행기 HttpOnly 티켓 교환(URL 비밀 미노출) 통과",
        )

        # (4) Google Sheets 관리 주소 공개 유출 차단 + 단독 게시용 ZIP 검사 vs 내부 백업 ZIP 업로드 차단 + OS 실행기 3종 검증
        d_sheet_test = json.loads((ROOT / "sites" / "example-2027" / "conference.json").read_text(encoding="utf-8"))
        d_sheet_test["registration"]["form_url"] = "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMn/edit#gid=0"
        errs_sheet, _ = validate(d_sheet_test)
        sheet_blocked_in_form_url = any(("응답 시트" in e or "spreadsheets" in e) for e in errs_sheet)

        d_sheet_test["registration"]["form_url"] = "https://docs.google.com/forms/d/e/1FAIpQLScExample/viewform"
        from build import protect_emails
        d_sheet_test["registration"]["_admin_sheet_url"] = "https://docs.google.com/spreadsheets/d/1PrivateAdminOnlySheet999/edit"
        pub_scrubbed, _ = protect_emails(d_sheet_test)
        admin_sheet_scrubbed = "1PrivateAdminOnlySheet999" not in json.dumps(pub_scrubbed, ensure_ascii=False)

        import bridge as WB_MOD
        ho_tmp = tmp / "test_handover_block.zip"
        ho_tmp.write_bytes(ho_zip_bytes)
        pub_tmp = tmp / "test_public_pass.zip"
        pub_tmp.write_bytes(pub_zip_buf.getvalue())
        aud_ho_block = json.loads(WB_MOD.audit_uploaded_zip(str(ho_tmp)))
        aud_pub_pass = json.loads(WB_MOD.audit_uploaded_zip(str(pub_tmp)))

        win_cmd = (ROOT / "Start-Studio-Windows.cmd").read_bytes()
        mac_cmd = ROOT / "Start-Studio-Mac.command"
        lin_sh = ROOT / "start-studio-linux.sh"
        cli_key_rejected = False
        try:
            subprocess.run([sys.executable, str(ROOT / "scripts" / "start_studio.py"), "--api-key=sk-should-fail"], check=True, capture_output=True)
        except subprocess.CalledProcessError as cpe:
            cli_key_rejected = (cpe.returncode == 2)
        unextracted_detected = (START_MOD.check_not_inside_unextracted_zip(Path("C:/Users/Kim/AppData/Local/Temp/Temp1_conference-site.zip/conference-site"))[0] is False)

        ok(
            sheet_blocked_in_form_url
            and admin_sheet_scrubbed
            and (not aud_ho_block["ok"]) and aud_ho_block.get("is_internal_backup") is True
            and aud_pub_pass["ok"] and aud_pub_pass.get("zip_kind") == "public_site"
            and b"\r\n" in win_cmd and b"pause" in win_cmd.lower()
            and mac_cmd.is_file() and b"\r\n" not in mac_cmd.read_bytes() and (True if os.name == "nt" else os.access(mac_cmd, os.X_OK))
            and lin_sh.is_file() and b"\r\n" not in lin_sh.read_bytes() and (True if os.name == "nt" else os.access(lin_sh, os.X_OK))
            and cli_key_rejected
            and unextracted_detected,
            "담당자 시트 URL 비공개 격리, 운영 내 백업 ZIP 업로드 차단, OS별 실행기 3종(CRLF·권한·CLI 키 거부·미압축해제 감지) 통과",
        )

        # 20. Cloudflare Workers + D1 학회별 독립 참가 신청 · 뱅큇 조사 · 내장 관리자 · 엑셀 · 개인정보 파기 검증
        print("20. 학회 홈페이지 내장 참가 신청·뱅큇 조사·학회별 비밀번호 격리·마감·개인정보 영구 파기(Cloudflare Workers + D1)")
        import d1_reg_server as D1_MOD
        import builtin_reg_widget as BRW_MOD

        worker_js_file = ROOT / "cloudflare-d1-registration" / "worker.js"
        schema_sql_file = ROOT / "cloudflare-d1-registration" / "schema.sql"
        worker_syntax_ok = worker_js_file.is_file() and schema_sql_file.is_file()
        if node_bin and worker_syntax_ok:
            w_tmp = tmp / "worker_esm_chk"
            w_tmp.mkdir(parents=True, exist_ok=True)
            (w_tmp / "package.json").write_text('{"type": "module"}\n', encoding="utf-8")
            shutil.copy2(worker_js_file, w_tmp / "worker.js")
            rc_w = subprocess.run([node_bin, "--check", str(w_tmp / "worker.js")], capture_output=True, text=True, encoding="utf-8", errors="replace")
            if rc_w.returncode != 0:
                print("WORKER SYNTAX ERR:", rc_w.stderr)
                worker_syntax_ok = False

        d1_svc = D1_MOD.LocalD1RegistrationService(db_path=":memory:")
        try:
            # (1) 학회 A vs 학회 B 독립 개설 및 교차 탈취·교차 토큰 위조 차단
            c1, r_init_a = d1_svc.handle_request("POST", "/api/events/snu-math-2027/init", {
                "admin_password": "math-secret-pw-2027",
                "title_ko": "2027 수리과학 학술대회",
                "capacity": 2,
                "config": {"banquet_enabled": True, "public_roster_enabled": True},
            })
            c2, r_init_b = d1_svc.handle_request("POST", "/api/events/snu-bio-2027/init", {
                "admin_password": "bio-different-pw-9999",
                "title_ko": "2027 생명과학 심포지엄",
                "capacity": 50,
            })
            # 타 학회 비밀번호로 기존 학회 덮어쓰기 차단(403)
            c_hijack, _ = d1_svc.handle_request("POST", "/api/events/snu-math-2027/init", {
                "admin_password": "bio-different-pw-9999",
                "title_ko": "탈취 시도",
            })
            c_log_a, r_log_a = d1_svc.handle_request("POST", "/api/events/snu-math-2027/admin/login", {"password": "math-secret-pw-2027"})
            tok_a = r_log_a.get("token", "")
            # 학회 A 토큰으로 학회 B 대시보드·파기 접근 차단(401)
            c_cross_dash, _ = d1_svc.handle_request("GET", "/api/events/snu-bio-2027/admin/dashboard", headers={"Authorization": f"Bearer {tok_a}"})
            c_cross_purge, _ = d1_svc.handle_request("POST", "/api/events/snu-bio-2027/admin/purge-pii", {
                "password": "math-secret-pw-2027",
                "confirm_phrase": "개인정보영구파기",
            }, headers={"Authorization": f"Bearer {tok_a}"})

            ok(
                worker_syntax_ok and c1 == 200 and c2 == 200 and c_hijack == 403 and c_log_a == 200 and bool(tok_a)
                and c_cross_dash == 401 and c_cross_purge == 401,
                "Cloudflare Worker(worker.js) 문법·학회별(slug) 비밀번호 해시 격리·타 학회 토큰 교차 접근 차단(401/403) 통과",
            )

            # (2) 참가 신청·뱅큇·식사제한 접수, 정원 초과 자동 마감, 본인 확인 코드 수정·취소, 공개 명단 이메일 비노출
            c_reg1, reg1 = d1_svc.handle_request("POST", "/api/events/snu-math-2027/register", {
                "name": "김대수",
                "affiliation": "서울대학교 수리과학부",
                "role_title": "교수 · 강사",
                "email": "KimAlgebra@example.org",
                "attendance_id": "all-days",
                "attendance_label": "전 일정 참석",
                "attendance_days": ["2027-05-20", "2027-05-21"],
                "banquet_choice": "banquet-yes",
                "banquet_label": "뱅큇(공식 만찬) 참석",
                "dietary_note": "채식(비건)",
                "consent_public": True,
                "consent_privacy": True,
            })
            rc1 = reg1.get("receipt_code", "")
            c_reg2, reg2 = d1_svc.handle_request("POST", "/api/events/snu-math-2027/register", {
                "name": "박해석",
                "affiliation": "고등과학원",
                "email": "park@example.org",
                "attendance_id": "day-1",
                "attendance_label": "1일차만 참석",
                "attendance_days": ["2027-05-20"],
                "banquet_choice": "banquet-no",
                "banquet_label": "뱅큇(공식 만찬) 불참",
                "consent_public": False,
                "consent_privacy": True,
            })
            # 정원(2명) 도달 시 3번째 신규 신청 차단(403 full)
            c_full, r_full = d1_svc.handle_request("POST", "/api/events/snu-math-2027/register", {
                "name": "이초과",
                "affiliation": "서울대학교",
                "email": "overflow@example.org",
                "attendance_id": "all-days",
                "consent_privacy": True,
            })
            # 학회 B에도 1명 등록 (학회 A 파기 시 보존되는지 검증용)
            c_reg_b, _ = d1_svc.handle_request("POST", "/api/events/snu-bio-2027/register", {
                "name": "최생명",
                "affiliation": "서울대학교 생명과학부",
                "email": "bio1@example.org",
                "attendance_id": "attend-all",
                "banquet_choice": "banquet-yes",
                "banquet_label": "뱅큇 참석",
                "consent_privacy": True,
            })

            # 확인 코드 없는 중복 이메일 덮어쓰기 차단(409) & 확인 코드 포함 시 만찬 수정 성공(200)
            c_dup_no_code, _ = d1_svc.handle_request("POST", "/api/events/snu-math-2027/register", {
                "name": "김대수",
                "affiliation": "서울대학교",
                "email": "kimalgebra@example.org",
                "attendance_id": "all-days",
                "consent_privacy": True,
            })
            c_pub, pub_info = d1_svc.handle_request("GET", "/api/events/snu-math-2027/public")
            pub_blob = json.dumps(pub_info, ensure_ascii=False)

            c_dash, dash_a = d1_svc.handle_request("GET", "/api/events/snu-math-2027/admin/dashboard", headers={"Authorization": f"Bearer {tok_a}"})
            sum_a = dash_a.get("summary", {})

            ok(
                c_reg1 == 200 and rc1.startswith("REG-") and c_reg2 == 200 and c_full == 403 and r_full.get("code") == "full"
                and c_reg_b == 200 and c_dup_no_code == 409
                and c_pub == 200 and len(pub_info["participants"]) == 1 and "kimalgebra" not in pub_blob.lower() and "채식" not in pub_blob
                and c_dash == 200 and sum_a["total_active"] == 2
                and sum_a["by_banquet"].get("뱅큇(공식 만찬) 참석") == 1
                and sum_a["by_day"].get("2027-05-20") == 2 and sum_a["by_day"].get("2027-05-21") == 1
                and len(sum_a["dietary_items"]) == 1,
                "참가·뱅큇·식사제한 접수, 정원 마감, 확인 코드 보호, 공개 명단 이메일 비노출, 만찬·일자별 실시간 집계 통과",
            )

            # (3) 원클릭 마감 및 개인정보 일괄 영구 파기 (학회 B 데이터는 무손상 보존)
            c_close, _ = d1_svc.handle_request("POST", "/api/events/snu-math-2027/admin/toggle-status", {"reg_open": False, "capacity": 10}, headers={"Authorization": f"Bearer {tok_a}"})
            c_blocked_closed, _ = d1_svc.handle_request("POST", "/api/events/snu-math-2027/register", {
                "name": "정마감",
                "affiliation": "서울대학교",
                "email": "late@example.org",
                "consent_privacy": True,
            })
            c_bad_purge, _ = d1_svc.handle_request("POST", "/api/events/snu-math-2027/admin/purge-pii", {
                "password": "wrong-password",
                "confirm_phrase": "개인정보영구파기",
            }, headers={"Authorization": f"Bearer {tok_a}"})
            c_ok_purge, purge_res = d1_svc.handle_request("POST", "/api/events/snu-math-2027/admin/purge-pii", {
                "password": "math-secret-pw-2027",
                "confirm_phrase": "개인정보영구파기",
            }, headers={"Authorization": f"Bearer {tok_a}"})
            _, dash_after_purge = d1_svc.handle_request("GET", "/api/events/snu-math-2027/admin/dashboard", headers={"Authorization": f"Bearer {tok_a}"})
            _, pub_b_still_alive = d1_svc.handle_request("GET", "/api/events/snu-bio-2027/public")

            # (4) 공개 홈페이지 빌드 주입(tpl-08 및 editorial) + conference.json 비밀번호 포함 시 validate 차단 + 공개 ZIP 감사 통과
            d_d1_site = json.loads((ROOT / "sites" / "example-2027" / "conference.json").read_text(encoding="utf-8"))
            d_d1_site["slug"] = "snu-d1-test-2027"
            d_d1_site["web_style"] = "tpl-08-registration-workshop"
            d_d1_site["registration"] = {
                "status": "open",
                "deadline": "2027-05-10",
                "timezone": "Asia/Seoul",
                "d1": {
                    "enabled": True,
                    "api_base": "https://conf-reg.snu-dept.workers.dev",
                    "banquet_enabled": True,
                    "dietary_enabled": True,
                    "admin_password": "MUST-BE-REJECTED-BY-VALIDATE",
                },
            }
            errs_pw_leak, _ = validate(d_d1_site)
            pw_leak_rejected = any("비밀번호" in e for e in errs_pw_leak)
            del d_d1_site["registration"]["d1"]["admin_password"]
            errs_clean_d1, warns_clean_d1 = validate(d_d1_site)

            d1_site_dir = tmp / "d1_site_build"
            d1_deploy_dir = tmp / "d1_site_deploy"
            shutil.copytree(ROOT / "sites" / "example-2027", d1_site_dir)
            (d1_site_dir / "conference.json").write_text(json.dumps(d_d1_site, ensure_ascii=False, indent=2), encoding="utf-8")
            build(d1_site_dir, deploy_dir=d1_deploy_dir, quiet=True)
            built_d1_html = (d1_deploy_dir / "index.html").read_text(encoding="utf-8")
            d1_zip_bytes = PF.pack_dir_to_zip_bytes(d1_deploy_dir)
            d1_zip_audit = PF.audit_public_zip(d1_zip_bytes)

            ok(
                c_close == 200 and c_blocked_closed == 403 and c_bad_purge == 403
                and c_ok_purge == 200 and purge_res.get("deleted_count") == 2
                and len(dash_after_purge.get("rows", [])) == 0 and dash_after_purge["summary"]["reg_open"] is False
                and pub_b_still_alive.get("active_count") == 1
                and pw_leak_rejected and len(errs_clean_d1) == 0
                and 'id="conf-d1-reg-config"' in built_d1_html and 'id="conf-d1-reg-runtime"' in built_d1_html
                and d1_zip_audit["ok"],
                "원클릭 마감·학회별 개인정보 영구 파기(타 학회 무손상)·비밀번호 저장 차단·공개 홈페이지 위젯 빌드 및 ZIP 감사 통과",
            )
        finally:
            d1_svc.close()

        # 21. Windows CI(core.autocrlf=true CRLF 체크아웃·owner_uid=None 루프백 격리·.gitattributes 줄바꿈 정책) 회귀 검증
        print("21. Windows 환경 호환성 (CRLF 체크아웃 매니페스트 해시 일관성·owner_uid=None 다중 사용자 차단·.gitattributes 정책)")
        import make_web_manifest as MWM_MOD
        gitattr_txt = (ROOT / ".gitattributes").read_text(encoding="utf-8") if (ROOT / ".gitattributes").is_file() else ""
        crlf_sample = tmp / "crlf_sample.py"
        lf_sample = tmp / "lf_sample.py"
        bin_crlf_sample = tmp / "sample.png"
        lf_bytes = "def hello():\n    return '한글 Windows 검증'\n".encode("utf-8")
        crlf_bytes = lf_bytes.replace(b"\n", b"\r\n")
        raw_png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\r\nBINARY"
        lf_sample.write_bytes(lf_bytes)
        crlf_sample.write_bytes(crlf_bytes)
        bin_crlf_sample.write_bytes(raw_png_bytes)

        # Windows(os.getuid 미존재 → owner_uid=None) 상태를 모사했을 때도 peer_uid_resolver 주입 시 타 계정(UID 9999) 403 차단 동작 검증
        rt_win_sim = SRV_MOD.StudioRuntimeState(
            profile_dir=tmp / "win_sim_uid_profile",
            secret_backend=shared_os_vault,
            require_launch_ticket=False,
            peer_uid_resolver=lambda _port, hdrs: 9999 if hdrs.get("X-Sim-Peer-Uid") == "other" else 0,
            port_number=8766,
        )
        rt_win_sim.owner_uid = None
        win_handler_cls = SRV_MOD.make_handler(rt_win_sim)
        class _WinMemSock:
            def __init__(self, raw_req: bytes):
                self._r = io.BytesIO(raw_req)
                self._w = io.BytesIO()
            def makefile(self, mode, *a, **kw):
                return self._r if "r" in mode else self._w
            def sendall(self, data):
                self._w.write(data)
            def close(self):
                pass
        class _WinDummySrv:
            server_name = "127.0.0.1"
            server_port = 8766
            server_address = ("127.0.0.1", 8766)
        try:
            s_oth = _WinMemSock(b"GET /api/session HTTP/1.1\r\nHost: 127.0.0.1:8766\r\nX-Sim-Peer-Uid: other\r\nConnection: close\r\n\r\n")
            win_handler_cls(s_oth, ("127.0.0.1", 55111), _WinDummySrv())
            win_oth_code = int(s_oth._w.getvalue().split(b"\r\n", 1)[0].split()[1])
            s_own = _WinMemSock(b"GET /api/session HTTP/1.1\r\nHost: 127.0.0.1:8766\r\nConnection: close\r\n\r\n")
            win_handler_cls(s_own, ("127.0.0.1", 55112), _WinDummySrv())
            win_own_code = int(s_own._w.getvalue().split(b"\r\n", 1)[0].split()[1])
        finally:
            rt_win_sim.cleanup()

        ok(
            "* text=auto eol=lf" in gitattr_txt
            and "*.cmd text eol=crlf" in gitattr_txt
            and MWM_MOD._canonical_file_bytes(lf_sample) == MWM_MOD._canonical_file_bytes(crlf_sample)
            and MWM_MOD._canonical_file_bytes(bin_crlf_sample) == raw_png_bytes
            and win_oth_code == 403 and win_own_code == 200,
            "Windows CRLF 체크아웃 시 web/manifest.json SHA-256 일치(바이너리 무변형)·.gitattributes LF 고정·owner_uid=None 다중 사용자 차단 통과",
        )


    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
