#!/usr/bin/env python3
"""웹 도구(index.html)가 브라우저 안 파이썬으로 내려받을 저장소 파일 목록(web/manifest.json)을 만든다.

    python3 scripts/make_web_manifest.py          # web/manifest.json 갱신
    python3 scripts/make_web_manifest.py --check  # 최신인지 확인만 (selftest 가 사용)

scripts/·template/·themes/ 를 고친 뒤에는 이 스크립트를 다시 실행해 커밋한다.
version 은 파일 내용으로 만든 값이라, 파일이 바뀌면 브라우저가 옛 파일을 쓰지 않는다.
"""
import ast
import hashlib
import json
import sys
from pathlib import Path

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "manifest.json"

TEXT_EXTS = frozenset({
    ".py", ".html", ".css", ".js", ".mjs", ".gs", ".json", ".md", ".svg", ".txt", ".ics", ".yml", ".yaml", ".toml", ".sql",
})

FILES = [
    "scripts/build.py", "scripts/validate.py", "scripts/themes.py", "scripts/emailcodec.py",
    "scripts/archetypes.py", "scripts/academic_templates.py", "scripts/doc_extractor.py", "scripts/web_design.py", "scripts/scene_engine.py", "scripts/photo_pipeline.py", "scripts/artwork_lifecycle.py", "scripts/topic_illustration.py", "scripts/editorial_engine.py", "scripts/commons_search.py", "scripts/nano_banana.py", "scripts/preflight.py", "scripts/ics_export.py",
    "scripts/make_poster.py", "scripts/make_motion_poster.py", "scripts/signage_preflight.py", "scripts/make_signage.py", "scripts/make_abstract_book.py", "scripts/make_registration_script.py", "scripts/builtin_reg_widget.py", "scripts/export_open_design.py",
    "template/index.template.html", "template/style.css", "template/app.js",
    "template/web/index.template.html", "template/web/base.css", "template/web/compositions.css", "template/web/core.js",
    "template/poster.css", "template/poster.js", "template/registration.gs", "template/conference.skeleton.json",
    "references/schema.md", "web/bridge.py",
    "open-design/skills/conference-poster/SKILL.md",   # 웹 도구의 "OpenDesign 앱용 묶음"에 넣는다
]
EXAMPLE = "sites/example-2027"


def _canonical_file_bytes(path_obj: Path) -> bytes:
    """Windows Git core.autocrlf=true 환경에서 텍스트 파일이 CRLF로 체크아웃된 경우에도
    LF 기준으로 동일한 매니페스트 버전 해시를 산출한다(바이너리 파일은 원바이트 그대로 해시)."""
    raw = path_obj.read_bytes()
    if path_obj.suffix.lower() in TEXT_EXTS and b"\x00" not in raw:
        return raw.replace(b"\r\n", b"\n")
    return raw


def _verify_pyodide_imports(files):
    """web/bridge.py 및 포함된 scripts/*.py 가 import 하는 모든 로컬 모듈이 manifest 에 들어 있는지 검증한다."""
    file_set = set(files)
    missing = []
    for rel in files:
        if not rel.endswith(".py"):
            continue
        tree = ast.parse((ROOT / rel).read_text(encoding="utf-8"), filename=rel)
        for node in ast.walk(tree):
            mods = []
            if isinstance(node, ast.Import):
                mods = [a.name.split(".")[0] for a in node.names]
            elif isinstance(node, ast.ImportFrom) and node.module:
                mods = [node.module.split(".")[0]]
            for mod in mods:
                cand_script = f"scripts/{mod}.py"
                cand_web = f"web/{mod}.py"
                if (ROOT / cand_script).is_file() and cand_script not in file_set:
                    missing.append(f"{rel} -> {cand_script}")
                elif (ROOT / cand_web).is_file() and cand_web not in file_set:
                    missing.append(f"{rel} -> {cand_web}")
    if missing:
        raise SystemExit("ERROR: Pyodide manifest(FILES)에 누락된 로컬 파이썬 모듈이 있습니다:\n  " + "\n  ".join(sorted(set(missing))))


def build_manifest():
    files = list(FILES) + sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "themes").glob("*.json"))
    _verify_pyodide_imports(files)
    example_assets = sorted(p.relative_to(ROOT / EXAMPLE).as_posix() for p in (ROOT / EXAMPLE / "assets").rglob("*")
                            if p.is_file() and p.name != "README.txt")
    h = hashlib.sha256()
    for f in files + [EXAMPLE + "/conference.json"] + [EXAMPLE + "/" + a for a in example_assets]:
        h.update(f.encode())
        h.update(_canonical_file_bytes(ROOT / f))
    return {
        "version": h.hexdigest()[:12],
        "files": files,
        "example": {"conference": EXAMPLE + "/conference.json", "assets": example_assets, "base": EXAMPLE},
        "vendor": {"segno": "web/vendor/segno-1.6.6-py3-none-any.whl"},
    }


def main():
    m = build_manifest()
    text = json.dumps(m, ensure_ascii=False, indent=2) + "\n"
    if "--check" in sys.argv:
        ok = OUT.exists() and OUT.read_text(encoding="utf-8") == text
        print("OK" if ok else "web/manifest.json 이 최신이 아닙니다 — python3 scripts/make_web_manifest.py")
        return 0 if ok else 1
    OUT.write_text(text, encoding="utf-8", newline="\n")
    print(f"OK    {OUT.relative_to(ROOT)}  (파일 {len(m['files'])}개, version {m['version']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
