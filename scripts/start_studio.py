#!/usr/bin/env python3
"""학회 디자인 스튜디오 운영체제 공통 실행기 (Windows · macOS · Linux).

역할 (§2A-2):
1. Python 버전(>=3.9), 압축 해제 위치, 디스크 여유 공간, 필수/선택 의존성, OS 비밀 저장소 상태를 점검한다.
2. 시스템 Python 이나 전역 환경을 절대 변경하지 않으며, 명령행 인자로 API 키 입력을 받지 않는다(거부 및 경고).
3. 기본 포트(8765)에 이미 실행 중인 프로세스가 있으면 `/api/instance`로 같은 스튜디오·같은 설치 프로필(`profile_id`)인지
   확인한 뒤에만 재사용한다. 다른 포크이거나 정체 불명의 서버이면 재사용하지 않고 새 빈 포트(8766~)로 격리 실행하며
   포트 변경 이유와 프로필 자동 복원 방법을 한국어로 안내한다.
4. `scripts/studio_server.py` 준비 응답을 확인한 뒤 기본 브라우저로 `http://127.0.0.1:<port>/`를 연다.
"""
import argparse
import json
import os
import platform
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

SCRIPT_PATH = Path(__file__).resolve()
REPO_ROOT = SCRIPT_PATH.parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

MIN_PYTHON = (3, 9)
DEFAULT_PORT = 8765
MAX_PORT_SCAN = 25
MIN_FREE_DISK_BYTES = 30 * 1024 * 1024  # 30 MiB

IT_ADMIN_REQUEST_TEMPLATE_KO = """[전산 담당 부서 협조 요청 문구 예시]
안녕하세요. 학술행사 홈페이지 제작 도구(conference-site 로컬 스튜디오) 실행을 위해
업무용 PC에 공식 Python 3.11 이상(python.org 공식 배포본, 사용자 영역 설치 · 관리자 권한 불필요) 사용 허가 또는 설치 지원을 요청드립니다.
외부 서버 개방 없이 내 컴퓨터 내부(127.0.0.1)에서만 실행되는 정적 홈페이지 제작 도구입니다. 감사합니다."""


def _print_box(title_ko: str, lines: list):
    bar = "=" * 68
    print(bar)
    print(f"  {title_ko}")
    print(bar)
    for ln in lines:
        print(f"  {ln}")
    print(bar)


def check_not_inside_unextracted_zip(repo_root: Path):
    raw = str(repo_root)
    low = raw.lower()
    # Windows 탐색기 임시 압축 폴더 패턴 또는 .zip 하위 경로 감지
    if ".zip\\" in low or ".zip/" in low or ("\\appdata\\local\\temp\\temp" in low and ".zip" in low) or "\\wz" in low:
        return False, (
            "압축을 풀지 않고 ZIP 파일 내부(임시 폴더)에서 바로 실행되었습니다.\n"
            "  복구 방법: 다운로드한 ZIP 파일을 마우스 오른쪽 클릭 → [압축 풀기(전체 압축 풀기)]로\n"
            "  바탕화면이나 문서 폴더에 먼저 푼 다음, 압축이 풀린 일반 폴더 안에서 실행 파일을 열어 주세요."
        )
    if not (repo_root / "index.html").is_file() or not (repo_root / "web" / "main.js").is_file():
        return False, (
            f"스튜디오 필수 파일(index.html, web/main.js)을 '{repo_root}'에서 찾지 못했습니다.\n"
            "  복구 방법: 전체 폴더의 압축이 온전히 풀렸는지 확인한 뒤 저장소 최상위 폴더에서 다시 실행해 주세요."
        )
    return True, ""


def check_python_version(ver_info=None):
    v = ver_info or sys.version_info
    if (v.major, v.minor) < MIN_PYTHON:
        return False, (
            f"현재 Python 버전({v.major}.{v.minor})이 지원 최소 버전({MIN_PYTHON[0]}.{MIN_PYTHON[1]})보다 낮습니다.\n"
            "  복구 방법: 공식 Python 3.11 이상을 설치하거나 기관 전산 담당자에게 아래 문구로 요청해 주세요.\n"
            "  Python 설치가 제한된 PC라면 웹 브라우저에서 키 없이 바로 편집할 수도 있습니다(AI 이미지 직접 생성만 제외).\n\n"
            + IT_ADMIN_REQUEST_TEMPLATE_KO
        )
    return True, f"{v.major}.{v.minor}.{v.micro}"


def inspect_dependencies(repo_root: Path):
    """필수 의존성(Python 표준 라이브러리)과 선택 의존성(번들 segno 휠, Pillow)을 구분 점검한다."""
    required_modules = ("http.server", "json", "sqlite3", "ssl", "urllib.request", "zipfile", "zlib")
    missing_req = []
    for mod in required_modules:
        try:
            __import__(mod)
        except Exception:
            missing_req.append(mod)

    whl_segno = repo_root / "web" / "vendor" / "segno-1.6.6-py3-none-any.whl"
    has_segno = False
    try:
        __import__("segno")
        has_segno = True
    except ImportError:
        if whl_segno.is_file():
            has_segno = True

    has_pillow = False
    pillow_ver = ""
    try:
        import PIL  # type: ignore
        has_pillow = True
        pillow_ver = getattr(PIL, "__version__", "installed")
    except ImportError:
        has_pillow = False

    return {
        "ok": len(missing_req) == 0,
        "missing_required": missing_req,
        "optional_segno_qr": has_segno,
        "optional_pillow": has_pillow,
        "optional_pillow_version": pillow_ver,
    }


def check_disk_space(target_dir: Path):
    probe = target_dir
    while not probe.exists() and probe.parent != probe:
        probe = probe.parent
    try:
        usage = shutil.disk_usage(str(probe))
        if usage.free < MIN_FREE_DISK_BYTES:
            free_mb = usage.free / (1024 * 1024)
            return False, (
                f"디스크 여유 공간이 부족합니다(현재 {free_mb:.1f} MiB · 최소 30 MiB 필요).\n"
                "  복구 방법: 불필요한 임시 파일을 정리해 저장 공간을 확보한 뒤 다시 실행해 주세요."
            ), usage.free
        return True, "", usage.free
    except Exception:
        return True, "", None


def probe_running_instance(port: int, timeout_s=0.8):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    url = f"http://127.0.0.1:{int(port)}/api/instance"
    try:
        with opener.open(url, timeout=timeout_s) as resp:
            if resp.status != 200:
                return {"occupied": True, "is_studio": False}
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
            if isinstance(data, dict) and data.get("app") == "conference-site-studio":
                return {
                    "occupied": True,
                    "is_studio": True,
                    "profile_id": str(data.get("profile_id") or ""),
                    "install_slot": str(data.get("install_slot") or ""),
                    "port": int(port),
                }
            return {"occupied": True, "is_studio": False}
    except Exception:
        # HTTP 응답이 없더라도 소켓 포트가 점유되어 있는지 확인
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.35)
            in_use = (s.connect_ex(("127.0.0.1", int(port))) == 0)
        return {"occupied": in_use, "is_studio": False}


def choose_port_for_profile(preferred_port: int, expected_profile_id: str):
    """기존 포트 8765 에 같은 스튜디오·같은 작업본(profile_id)이 떠 있으면 재사용하고,
    다른 프로그램이나 다른 포크 작업본이 쓰고 있으면 절대 키를 보내지 않도록 새 빈 포트를 배정한다 (§2A-2 5번)."""
    first = probe_running_instance(preferred_port)
    if not first["occupied"]:
        return {"action": "start_new", "port": preferred_port, "reason_ko": ""}
    if first.get("is_studio") and first.get("profile_id") == expected_profile_id:
        return {
            "action": "reuse_existing",
            "port": preferred_port,
            "reason_ko": f"이미 같은 스튜디오 작업본(프로필 {expected_profile_id})이 포트 {preferred_port}에서 실행 중이므로 그대로 엽니다.",
        }

    why_busy = (
        f"다른 폴더의 스튜디오 포크/작업본(프로필 {first.get('profile_id')})"
        if first.get("is_studio")
        else "다른 프로그램(정체 미확인 서버)"
    )
    for cand_port in range(preferred_port + 1, preferred_port + MAX_PORT_SCAN + 1):
        pr = probe_running_instance(cand_port, timeout_s=0.35)
        if pr.get("is_studio") and pr.get("profile_id") == expected_profile_id:
            return {
                "action": "reuse_existing",
                "port": cand_port,
                "reason_ko": f"이미 실행 중인 현재 작업본(포트 {cand_port})을 재사용합니다.",
            }
        if not pr["occupied"]:
            return {
                "action": "start_new",
                "port": cand_port,
                "reason_ko": (
                    f"기본 포트({preferred_port})를 {why_busy}이(가) 사용 중이어서 안전하게 포트 {cand_port}(으)로 분리해 열었습니다.\n"
                    "  · 다른 서버로 API 키가 전달되지 않도록 완벽히 격리되었습니다.\n"
                    "  · 주소 포트가 바뀌어도 이 작업본의 최근 행사는 로컬 프로필 보관함에서 자동 복원되며, 수정용 백업 ZIP으로도 언제든 불러올 수 있습니다."
                ),
            }
    return {
        "action": "error",
        "port": 0,
        "reason_ko": (
            f"포트 {preferred_port}~{preferred_port + MAX_PORT_SCAN} 범위가 모두 사용 중입니다.\n"
            "  복구 방법: 실행 중인 다른 로컬 서버를 종료하거나 `python3 scripts/start_studio.py --port 8900` 처럼 빈 포트를 지정해 주세요."
        ),
    }


def reject_cli_api_key_args(raw_argv):
    for arg in (raw_argv or []):
        low = str(arg).lower()
        if any(tok in low for tok in ("--api-key", "--factchat-key", "factchat_api_key=", "sk-")):
            return False, (
                "보안 보호: 명령행(터미널 인자)에는 API 키를 입력하지 마세요!\n"
                "  명령행에 적은 키는 운영체제 실행 기록(.zsh_history, PowerShell 기록, 프로세스 목록)에 평문으로 남을 수 있습니다.\n"
                "  키 인자 없이 스튜디오를 실행한 뒤, 브라우저 화면 상단의 [서울대 FactChat API 키 연결] 마스킹 입력칸에 붙여 넣어 주세요."
            )
    return True, ""


def run_preflight_summary(repo_root: Path, profile_dir: str = "", preferred_port: int = DEFAULT_PORT):
    import secret_store as SS_STORE
    ok_zip, zip_err = check_not_inside_unextracted_zip(repo_root)
    if not ok_zip:
        return {"ok": False, "code": "UNEXTRACTED_ZIP", "error_ko": zip_err}

    ok_py, py_msg = check_python_version()
    if not ok_py:
        return {"ok": False, "code": "PYTHON_VERSION_UNSUPPORTED", "error_ko": py_msg}

    deps = inspect_dependencies(repo_root)
    if not deps["ok"]:
        return {
            "ok": False,
            "code": "MISSING_STDLIB_DEPENDENCY",
            "error_ko": (
                f"Python 필수 표준 모듈({', '.join(deps['missing_required'])})을 불러오지 못했습니다.\n"
                "  복구 방법: 공식 python.org 설치본으로 Python을 다시 설치하거나 전산 담당자에게 문의해 주세요."
            ),
        }

    prof = SS_STORE.StudioInstallationProfile(
        repo_root,
        appdata_root=Path(profile_dir).expanduser().resolve() if profile_dir else None,
    )
    ok_disk, disk_err, free_bytes = check_disk_space(prof.appdata_root)
    if not ok_disk:
        return {"ok": False, "code": "LOW_DISK_SPACE", "error_ko": disk_err}

    store = SS_STORE.ProfileScopedSecretStore(prof)
    st_info = store.info()
    port_plan = choose_port_for_profile(preferred_port, prof.profile_id)
    if port_plan["action"] == "error":
        return {"ok": False, "code": "PORT_EXHAUSTED", "error_ko": port_plan["reason_ko"]}

    return {
        "ok": True,
        "code": "READY",
        "os_family": prof.os_family,
        "os_release": platform.platform(),
        "cpu_arch": platform.machine(),
        "python_version": py_msg,
        "repo_root": str(repo_root),
        "profile_id": prof.profile_id,
        "profile_dir": str(prof.profile_dir),
        "free_disk_bytes": free_bytes,
        "dependencies": deps,
        "secret_store": st_info,
        "tool_repo": prof.tool_identity,
        "port_plan": port_plan,
    }


def main(argv=None):
    raw_argv = list(sys.argv[1:] if argv is None else argv)
    safe_cli, cli_err = reject_cli_api_key_args(raw_argv)
    if not safe_cli:
        _print_box("API 키 명령행 입력 차단 안내", cli_err.splitlines())
        return 2

    ap = argparse.ArgumentParser(description="학회 디자인 스튜디오 독립 실행 시작기 (Windows · macOS · Linux)")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help="우선 사용할 로컬 포트 (기본 8765)")
    ap.add_argument("--profile-dir", default="", help="사용자 프로필 데이터 경로 재정의(격리 시험용)")
    ap.add_argument("--gallery-zip", default="", help="사진 묶음 ZIP 경로 (선택)")
    ap.add_argument("--no-browser", action="store_true", help="브라우저 자동 열기 생략")
    ap.add_argument("--check-only", action="store_true", help="실행 전 환경·의존성·비밀저장소·포트 점검 결과만 JSON 출력 후 종료")
    ap.add_argument("--allow-env-api-key", action="store_true", help="개발자 전용: FACTCHAT_API_KEY 환경변수 명시적 허용")
    args = ap.parse_args(raw_argv)

    summary = run_preflight_summary(REPO_ROOT, profile_dir=args.profile_dir, preferred_port=args.port)
    if args.check_only:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return 0 if summary.get("ok") else 1

    if not summary.get("ok"):
        _print_box("학회 디자인 스튜디오 시작 점검 안내", str(summary.get("error_ko") or "실행 환경을 확인해 주세요.").splitlines())
        return 1

    port_plan = summary["port_plan"]
    chosen_port = int(port_plan["port"])
    st_info = summary["secret_store"]
    deps = summary["dependencies"]

    info_lines = [
        f"실행 폴더  : {summary['repo_root']}",
        f"운영체제   : {summary['os_family']} ({summary['cpu_arch']}) · Python {summary['python_version']}",
        f"작업 프로필: {summary['profile_id']} (다른 포크·다른 직원 데이터와 자동 격리됨)",
        f"키 보관함  : {st_info['backend_label_ko']} — {'저장 지원' if st_info['available'] else '이번 실행(메모리) 전용'}",
        f"선택 모듈  : QR 코드({'사용 가능' if deps['optional_segno_qr'] else '글자 대체'}) · 고해상도 이미지 처리({'Pillow ' + deps['optional_pillow_version'] if deps['optional_pillow'] else '표준 라이브러리 모드'})",
    ]
    if not st_info["available"] and st_info.get("reason_ko"):
        info_lines.append(f"보관함 안내: {st_info['reason_ko']}")
    if port_plan.get("reason_ko"):
        for rln in port_plan["reason_ko"].splitlines():
            info_lines.append(rln)
    _print_box("학회 디자인 스튜디오 (내 PC 독립 실행)", info_lines)

    # 1) 이미 같은 작업본이 떠 있는 경우 새 서버를 중복 실행하지 않고 브라우저만 연다
    if port_plan["action"] == "reuse_existing":
        target_url = f"http://127.0.0.1:{chosen_port}/"
        inst_file = Path(summary["profile_dir"]) / "active_instance.json"
        if inst_file.is_file():
            try:
                inst_obj = json.loads(inst_file.read_text(encoding="utf-8"))
                if inst_obj.get("launch_ticket") and int(inst_obj.get("port") or 0) == chosen_port:
                    target_url = f"http://127.0.0.1:{chosen_port}/?studio_ticket={inst_obj['launch_ticket']}"
            except Exception:
                pass
        print(f"  브라우저 열기 주소: http://127.0.0.1:{chosen_port}/")
        if not args.no_browser:
            if not webbrowser.open(target_url):
                print(f"  [브라우저 수동 열기 안내] 자동으로 창이 열리지 않았습니다. 브라우저 주소창에 http://127.0.0.1:{chosen_port}/ 를 붙여 넣어 주세요.")
        return 0

    # 2) 새 로컬 루프백 서버 구동 (Windows 에서는 다중 계정 보호용 실행 티켓 쿠키를 기본 활성화)
    use_ticket = (summary["os_family"] == "windows")
    srv_cmd = [
        sys.executable,
        str(REPO_ROOT / "scripts" / "studio_server.py"),
        "--bind", "127.0.0.1",
        "--port", str(chosen_port),
    ]
    if args.profile_dir:
        srv_cmd.extend(["--profile-dir", args.profile_dir])
    if args.gallery_zip:
        srv_cmd.extend(["--gallery-zip", args.gallery_zip])
    if args.allow_env_api_key:
        srv_cmd.append("--allow-env-api-key")
    if use_ticket:
        srv_cmd.append("--require-launch-ticket")

    proc = subprocess.Popen(srv_cmd, cwd=str(REPO_ROOT))
    ready = False
    t0 = time.time()
    while time.time() - t0 < 10.0:
        if proc.poll() is not None:
            break
        pr = probe_running_instance(chosen_port, timeout_s=0.4)
        if pr.get("is_studio") and pr.get("profile_id") == summary["profile_id"]:
            ready = True
            break
        time.sleep(0.15)

    if not ready:
        rc = proc.poll()
        if rc is None:
            proc.terminate()
        _print_box("스튜디오 로컬 서버 시작 실패", [
            f"포트 {chosen_port}에서 로컬 서버 준비 응답을 받지 못했습니다(종료 코드: {rc}).",
            "복구 방법: 보안 프로그램이 로컬 루프백(127.0.0.1) 파이썬 실행을 막고 있지 않은지 확인하거나,",
            "`python3 scripts/start_studio.py --port 8770` 으로 다른 포트를 지정해 다시 실행해 주세요.",
        ])
        return 1

    open_url = f"http://127.0.0.1:{chosen_port}/"
    inst_file = Path(summary["profile_dir"]) / "active_instance.json"
    if use_ticket and inst_file.is_file():
        try:
            inst_obj = json.loads(inst_file.read_text(encoding="utf-8"))
            if inst_obj.get("launch_ticket"):
                open_url = f"http://127.0.0.1:{chosen_port}/?studio_ticket={inst_obj['launch_ticket']}"
        except Exception:
            pass

    if not args.no_browser:
        opened = False
        try:
            opened = bool(webbrowser.open(open_url))
        except Exception:
            opened = False
        if not opened:
            print(f"\n  [브라우저 자동 열기 실패 안내] 브라우저가 자동으로 열리지 않았습니다.")
            print(f"  크롬·엣지·사파리 주소창에 아래 주소를 직접 복사해 열어 주세요:\n    http://127.0.0.1:{chosen_port}/\n")

    try:
        return proc.wait()
    except KeyboardInterrupt:
        print("\n  스튜디오 서버를 안전하게 종료합니다(저장된 행사 파일은 보존됩니다)...")
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
