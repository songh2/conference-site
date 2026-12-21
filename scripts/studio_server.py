#!/usr/bin/env python3
"""conference-site 로컬 루프백 실시간 디자인 스튜디오 서버 (127.0.0.1 전용 · 직원별 PC 독립 실행 지원).

역할 및 보안 경계 (§2A):
1. 정적 웹 스튜디오(index.html, web/*)를 로컬 루프백(127.0.0.1)에서만 서빙한다(외부 네트워크 바인딩 금지).
2. 설치 폴더별 격리 프로필(scripts/secret_store.py)과 연동하여 OS·비밀 저장 가능 여부·저장 방식·상태·이유 및
   제작 도구 저장소 보호 목록(원본 + 현재 포크)만 UI 에 반환한다(키 원문·부분값 반환 0건).
3. 동일 PC의 다른 OS 로그인 사용자가 루프백 포트에 접속해 타인의 저장 키·모델·원고·파일을 조작하지 못하도록
   소켓 소유자 UID 검증(POSIX) 및 로컬 실행 티켓 HttpOnly 쿠키 검증을 수행한다.
4. Downloads·Desktop 외 임의 폴더의 사진 묶음 ZIP 직접 선택 연결(/api/local-gallery/connect-zip),
   포트 변경 시 초안 복원용 비공개 프로필 볼트(/api/profile-vault/projects, 비밀키 제외),
   공용 PC 작업 종료를 위한 안전한 서버 종료(/api/studio/shutdown)를 제공한다.
"""
import argparse
import base64
import hashlib
import http.cookies
import http.server
import io
import json
import mimetypes
import os
import re
import secrets
import shutil
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import zlib
from pathlib import Path

for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))
import nano_banana as NB  # noqa: E402
import factchat_adapter as FCA  # noqa: E402
import d1_reg_server as D1R  # noqa: E402
import secret_store as SS_STORE  # noqa: E402

ALLOWED_HOSTS_RE = re.compile(r"^(?:127\.0\.0\.1|localhost|studio\.localtest)(?::\d+)?$", re.I)
EMAIL_LEAK_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
MAX_JSON_BODY_BYTES = 16 * 1024 * 1024
MAX_GALLERY_ZIP_UPLOAD_BYTES = 72 * 1024 * 1024
MAX_NANO_BODY_BYTES = 64 * 1024
RATE_LIMIT_PER_MIN = 16
OWNER_COOKIE_NAME = "ConfStudioOwner"


def _make_editorial_mock_png(width=1280, height=720, seed_text="direction-a", direction_id="engraved-plate"):
    """외부 유료 호출 없이 후보 합성·모바일 보호 영역·지연 응답 격리를 검증하기 위한 고해상도 모의 원화 PNG 생성 ($0.00)."""
    digest = hashlib.sha256(f"{direction_id}:{seed_text}".encode("utf-8")).digest()
    try:
        from PIL import Image, ImageDraw
        if direction_id == "architectural-material":
            bg = (242, 236, 224)
            c1 = (32 + (digest[0] % 40), 58 + (digest[1] % 50), 92 + (digest[2] % 50))
            c2 = (176 + (digest[3] % 45), 88 + (digest[4] % 40), 52)
            c3 = (214, 204, 186)
        else:
            bg = (247, 244, 236)
            c1 = (18 + (digest[0] % 28), 36 + (digest[1] % 44), 78 + (digest[2] % 60))
            c2 = (146 + (digest[3] % 50), 56 + (digest[4] % 35), 36)
            c3 = (196, 190, 176)

        im = Image.new("RGB", (width, height), bg)
        dr = ImageDraw.Draw(im)
        if direction_id == "architectural-material":
            dr.rectangle([int(width * 0.44), int(height * 0.12), int(width * 0.92), int(height * 0.86)], fill=c3)
            dr.polygon([
                (int(width * 0.48), int(height * 0.86)),
                (int(width * 0.72), int(height * 0.22)),
                (int(width * 0.92), int(height * 0.86)),
            ], fill=c1)
            dr.ellipse([int(width * 0.56), int(height * 0.34), int(width * 0.78), int(height * 0.73)], outline=c2, width=5)
            dr.line([(int(width * 0.08), int(height * 0.86)), (int(width * 0.92), int(height * 0.86))], fill=c1, width=3)
        else:
            cx, cy = int(width * 0.68), int(height * 0.54)
            for idx in range(7):
                r = int(min(width, height) * (0.10 + idx * 0.052))
                col = c2 if idx == 3 else c1
                w = 4 if idx == 3 else 2
                dr.ellipse([cx - r, cy - r, cx + r, cy + r], outline=col, width=w)
            dr.line([(int(width * 0.38), cy), (int(width * 0.95), cy)], fill=c1, width=2)
            dr.line([(cx, int(height * 0.10)), (cx, int(height * 0.92))], fill=c3, width=2)
        buf = io.BytesIO()
        im.save(buf, format="PNG", optimize=True)
        return buf.getvalue()
    except Exception:
        w, h = 640, 360
        rows = []
        for y in range(h):
            row = bytearray([0])
            for x in range(w):
                in_art = x > int(w * 0.42) and y > int(h * 0.18)
                if in_art and ((x - int(w * 0.68)) ** 2 + (y - int(h * 0.54)) ** 2) < (int(h * 0.28) ** 2):
                    row.extend((28, 54, 108) if direction_id != "architectural-material" else (178, 86, 48))
                else:
                    row.extend((246, 243, 235))
            rows.append(bytes(row))
        raw = zlib.compress(b"".join(rows), 6)

        def _chunk(tag, data):
            return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

        ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
        return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", raw) + _chunk(b"IEND", b"")


def _resolve_loopback_peer_uid_posix(peer_port: int, server_port: int):
    """동일 PC 다중 사용자 환경에서 루프백 접속 소켓의 실제 OS 사용자 UID를 확인한다.
    확인할 수 없는 환경에서는 None 을 반환하고, 다른 UID임이 확인되면 해당 정수 UID를 반환한다."""
    if not hasattr(os, "getuid") or peer_port <= 0:
        return None
    # 1) Linux /proc/net/tcp, /proc/net/tcp6 (커널 소켓 테이블 직접 조회, <0.3ms)
    if sys.platform.startswith("linux"):
        target_port_hex = f"{int(peer_port):04X}"
        srv_port_hex = f"{int(server_port):04X}" if server_port else ""
        for proc_path in ("/proc/net/tcp", "/proc/net/tcp6"):
            try:
                txt = Path(proc_path).read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            for line in txt.splitlines()[1:]:
                cols = line.split()
                if len(cols) < 8:
                    continue
                local_addr, rem_addr, st_hex = cols[1], cols[2], cols[3]
                if st_hex != "01":  # TCP_ESTABLISHED
                    continue
                loc_p = local_addr.split(":")[-1].upper()
                rem_p = rem_addr.split(":")[-1].upper()
                if loc_p == target_port_hex and (not srv_port_hex or rem_p == srv_port_hex):
                    try:
                        return int(cols[7])
                    except ValueError:
                        pass
        return None

    # 2) macOS: lsof 는 현재 사용자 소유 소켓만 빠르게 반환(-a -u $UID). 일치 항목이 있으면 본인 UID 반환.
    if sys.platform == "darwin" and shutil.which("lsof"):
        my_uid = os.getuid()
        try:
            proc = subprocess.run(
                ["lsof", "-nP", "-a", "-u", str(my_uid), f"-iTCP@127.0.0.1:{int(peer_port)}", "-Fn"],
                capture_output=True,
                text=True,
                timeout=1.5,
            )
            if proc.returncode == 0 and f":{int(peer_port)}->" in (proc.stdout or ""):
                return my_uid
            # 타 사용자 소켓인지 전체 조회 시도(권한 제한 시 빈 출력 -> 타 사용자로 간주 가능)
            proc_all = subprocess.run(
                ["lsof", "-nP", f"-iTCP@127.0.0.1:{int(peer_port)}", "-Fu"],
                capture_output=True,
                text=True,
                timeout=1.5,
            )
            for ln in (proc_all.stdout or "").splitlines():
                if ln.startswith("u") and ln[1:].isdigit():
                    uid_found = int(ln[1:])
                    if uid_found != my_uid:
                        return uid_found
        except Exception:
            pass
    return None


def find_default_gallery_zip(profile: SS_STORE.StudioInstallationProfile = None):
    env_p = str(os.environ.get("CONF_GALLERY_ZIP") or "").strip()
    prof_p = str(profile.custom_gallery_zip or "").strip() if profile else ""
    candidates = []
    if env_p:
        candidates.append(Path(env_p).expanduser())
    if prof_p:
        candidates.append(Path(prof_p).expanduser())
    candidates.extend([
        REPO_ROOT / "conference-site_Gallery_B_8.zip",
        REPO_ROOT.parent / "conference-site_Gallery_B_8.zip",
        Path.home() / "Downloads" / "conference-site_Gallery_B_8.zip",
        Path.home() / "Desktop" / "conference-site_Gallery_B_8.zip",
    ])
    for c in candidates:
        try:
            if c.is_file():
                return c.resolve()
        except OSError:
            continue
    return None


class StudioRuntimeState:
    def __init__(
        self,
        gallery_zip_path=None,
        budget_limit_usd=0.50,
        profile_dir=None,
        repo_root=None,
        allow_env_api_key=False,
        require_launch_ticket=False,
        secret_backend=None,
        peer_uid_resolver=None,
        port_number=8765,
    ):
        self.repo_root = Path(repo_root).expanduser().resolve() if repo_root else REPO_ROOT
        self.profile = SS_STORE.StudioInstallationProfile(
            self.repo_root,
            appdata_root=Path(profile_dir).expanduser().resolve() if profile_dir else None,
        )
        self.secret_store = SS_STORE.ProfileScopedSecretStore(self.profile, backend=secret_backend)
        self.session_token = secrets.token_urlsafe(24)
        self.owner_cookie_token = secrets.token_urlsafe(24)
        self.launch_ticket = secrets.token_urlsafe(24)
        self.require_launch_ticket = bool(require_launch_ticket)
        self.peer_uid_resolver = peer_uid_resolver
        self.owner_uid = os.getuid() if hasattr(os, "getuid") else None
        self.port_number = int(port_number or 8765)
        self.server_ref = None

        self.work_dir = Path(tempfile.mkdtemp(prefix="conf_studio_work_"))
        (self.work_dir / "assets").mkdir(parents=True, exist_ok=True)
        if gallery_zip_path:
            cand_p = Path(gallery_zip_path).expanduser().resolve()
            self.gallery_zip_path = cand_p if cand_p.is_file() else None
        else:
            self.gallery_zip_path = find_default_gallery_zip(self.profile)

        self.budget_limit_usd = float(budget_limit_usd)
        self.spent_usd = 0.0
        self.lock = threading.Lock()
        self.bridge_lock = threading.Lock()
        self.rate_timestamps = []
        self.requests_by_id = {}
        self.cancelled_ids = set()
        self.factchat = FCA.FactChatRuntimeManager(
            mock_png_builder=_make_editorial_mock_png,
            secret_store=self.secret_store,
            allow_env_api_key=allow_env_api_key,
            auto_load_saved_key=False,
        )
        d1_db_file = (self.profile.profile_dir / "local_d1_reg.sqlite3") if self.profile.storage_ready else ":memory:"
        self.d1_reg = D1R.LocalD1RegistrationService(db_path=d1_db_file)

        # 비공개 프로필 폴더(0600)에 현재 실행 인스턴스 정보 기록 (동일 작업본 재사용 및 수동 복구용 · API 키 미포함)
        if self.profile.storage_ready:
            try:
                SS_STORE._write_private_json(self.profile.profile_dir / "active_instance.json", {
                    "pid": os.getpid(),
                    "port": self.port_number,
                    "profile_id": self.profile.profile_id,
                    "launch_ticket": self.launch_ticket,
                    "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                })
            except Exception:
                pass

        os.environ["CONF_SITE_ROOT"] = str(self.repo_root)
        os.environ["CONF_SITE_WORK"] = str(self.work_dir)
        if str(self.repo_root / "web") not in sys.path:
            sys.path.insert(0, str(self.repo_root / "web"))
        import bridge as web_bridge  # noqa: E402
        self.bridge = web_bridge

    def cleanup(self):
        try:
            self.factchat.disconnect(clear_os_store=False)
        except Exception:
            pass
        try:
            self.d1_reg.close()
        except Exception:
            pass
        if self.profile.storage_ready:
            inst_f = self.profile.profile_dir / "active_instance.json"
            try:
                if inst_f.is_file():
                    inst_f.unlink()
            except Exception:
                pass
        shutil.rmtree(self.work_dir, ignore_errors=True)

    def has_api_key(self):
        return bool(str(os.environ.get("GEMINI_API_KEY") or "").strip())


def make_handler(runtime: StudioRuntimeState):
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/javascript", ".mjs")
    mimetypes.add_type("image/webp", ".webp")
    mimetypes.add_type("image/svg+xml", ".svg")
    mimetypes.add_type("application/wasm", ".wasm")

    class StudioHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(runtime.repo_root), **kwargs)

        def log_message(self, fmt, *args):
            # API 키나 쿼리 티켓이 로그에 남지 않도록 기본 출력 억제
            pass

        def _is_loopback_and_allowed_origin(self):
            client_ip = (self.client_address[0] or "")
            if client_ip not in ("127.0.0.1", "::1", "::ffff:127.0.0.1"):
                return False, "루프백(127.0.0.1) 연결만 허용됩니다."
            host = (self.headers.get("Host") or "").strip()
            if host and not ALLOWED_HOSTS_RE.match(host):
                return False, f"허용되지 않은 Host 헤더입니다: {host}"
            origin = (self.headers.get("Origin") or "").strip()
            if origin:
                m = re.match(r"^https?://([^/]+)$", origin, re.I)
                if not m or not ALLOWED_HOSTS_RE.match(m.group(1)):
                    return False, "허용되지 않은 Origin 출처입니다."
            return True, ""

        def _has_valid_owner_cookie(self):
            raw_cookie = self.headers.get("Cookie") or ""
            if not raw_cookie:
                return False
            try:
                jar = http.cookies.SimpleCookie()
                jar.load(raw_cookie)
                morsel = jar.get(OWNER_COOKIE_NAME)
                if morsel and secrets.compare_digest(morsel.value, runtime.owner_cookie_token):
                    return True
            except Exception:
                pass
            return False

        def _verify_same_os_user(self):
            """동일 PC의 다른 OS 로그인 계정이 이 로컬 스튜디오 세션·저장 키·원고에 접근하는 것을 차단한다."""
            if self._has_valid_owner_cookie():
                return True, ""

            peer_port = int(self.client_address[1]) if len(self.client_address) > 1 else 0
            srv_port = int(self.server.server_address[1]) if getattr(self, "server", None) else runtime.port_number
            peer_uid = None
            if callable(runtime.peer_uid_resolver):
                peer_uid = runtime.peer_uid_resolver(peer_port, self.headers)
            elif runtime.owner_uid is not None:
                peer_uid = _resolve_loopback_peer_uid_posix(peer_port, srv_port)

            effective_owner_uid = runtime.owner_uid if runtime.owner_uid is not None else (0 if callable(runtime.peer_uid_resolver) else None)
            if effective_owner_uid is not None and peer_uid is not None and peer_uid != effective_owner_uid:
                return False, "보안 차단: 이 스튜디오를 시작한 운영체제 로그인 계정만 접근할 수 있습니다. 본인 계정으로 로그인해 별도 스튜디오를 실행해 주세요."

            if runtime.require_launch_ticket:
                return False, "보안 차단: 시작 실행기(Start-Studio)가 발급한 로컬 사용자 인증 쿠키가 없습니다. 실행기 파일을 다시 열어 접속해 주세요."

            return True, ""

        def _require_session(self):
            user_ok, _msg = self._verify_same_os_user()
            if not user_ok:
                return False
            tok = (self.headers.get("X-Studio-Session") or "").strip()
            if not tok or not secrets.compare_digest(tok, runtime.session_token):
                return False
            return True

        def _send_json(self, code, payload, set_owner_cookie=False):
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            if set_owner_cookie:
                self.send_header(
                    "Set-Cookie",
                    f"{OWNER_COOKIE_NAME}={runtime.owner_cookie_token}; HttpOnly; SameSite=Strict; Path=/",
                )
            self.end_headers()
            self.wfile.write(raw)

        def _read_json_body(self, max_bytes):
            length = int(self.headers.get("Content-Length") or "0")
            if length <= 0 or length > max_bytes:
                raise ValueError(f"요청 본문 크기가 허용 범위(1~{max_bytes} 바이트)를 벗어났습니다.")
            raw = self.rfile.read(length)
            return json.loads(raw.decode("utf-8"))

        def _send_d1_cors_json(self, code, payload):
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Bootstrap-Secret")
            self.end_headers()
            self.wfile.write(raw)

        def _is_loopback_for_d1(self):
            client_ip = (self.client_address[0] or "")
            if client_ip not in ("127.0.0.1", "::1", "::ffff:127.0.0.1"):
                return False, "루프백(127.0.0.1) 연결만 허용됩니다."
            host = (self.headers.get("Host") or "").strip()
            if host and not ALLOWED_HOSTS_RE.match(host):
                return False, f"허용되지 않은 Host 헤더입니다: {host}"
            return True, ""

        def do_OPTIONS(self):
            parsed_path = self.path.split("?", 1)[0]
            if parsed_path.startswith("/api/d1-reg/"):
                ok, _r = self._is_loopback_for_d1()
                if not ok:
                    return self._send_json(403, {"ok": False, "error": "loopback only"})
                self.send_response(204)
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Bootstrap-Secret")
                self.send_header("Access-Control-Max-Age", "86400")
                self.end_headers()
                return
            self.send_response(204)
            self.end_headers()

        def do_GET(self):
            parsed_url = urllib.parse.urlsplit(self.path)
            parsed_path = parsed_url.path
            if parsed_path.startswith("/api/d1-reg/"):
                ok, reason = self._is_loopback_for_d1()
                if not ok:
                    return self._send_d1_cors_json(403, {"ok": False, "error": reason})
                same_user, user_err = self._verify_same_os_user()
                if not same_user:
                    return self._send_d1_cors_json(403, {"ok": False, "error": user_err})
                sub = parsed_path[len("/api/d1-reg"):]
                code, out = runtime.d1_reg.handle_request("GET", sub, headers=dict(self.headers))
                return self._send_d1_cors_json(code, out)

            ok, reason = self._is_loopback_and_allowed_origin()
            if not ok:
                return self._send_json(403, {"ok": False, "error": reason})

            # 1) 실행기 티켓 교환: URL 쿼리에 티켓이 있으면 즉시 HttpOnly 쿠키로 교환하고 주소창에서 제거(302)한다 (§2A-4 URL 비밀 미노출)
            if parsed_url.query:
                qs = urllib.parse.parse_qs(parsed_url.query)
                ticket_vals = qs.get("studio_ticket") or []
                if ticket_vals:
                    cand_ticket = str(ticket_vals[0] or "").strip()
                    if secrets.compare_digest(cand_ticket, runtime.launch_ticket):
                        clean_q = urllib.parse.urlencode([(k, v) for k, vals in qs.items() if k != "studio_ticket" for v in vals])
                        redir_to = (parsed_path or "/") + (f"?{clean_q}" if clean_q else "")
                        self.send_response(302)
                        self.send_header("Location", redir_to)
                        self.send_header("Cache-Control", "no-store")
                        self.send_header(
                            "Set-Cookie",
                            f"{OWNER_COOKIE_NAME}={runtime.owner_cookie_token}; HttpOnly; SameSite=Strict; Path=/",
                        )
                        self.end_headers()
                        return
                    return self._send_json(403, {"ok": False, "error": "유효하지 않은 로컬 실행 티켓입니다."})

            # 2) 공개 비민감 인스턴스 식별 핸드셰이크 (실행기가 기존 포트 8765 재사용 가능 여부를 판별할 때 사용 · 키/토큰 미포함)
            if parsed_path == "/api/instance":
                srv_port = int(self.server.server_address[1]) if getattr(self, "server", None) else runtime.port_number
                return self._send_json(200, {
                    "ok": True,
                    "app": "conference-site-studio",
                    "profile_id": runtime.profile.profile_id,
                    "install_slot": runtime.profile.install_slot,
                    "os_family": runtime.profile.os_family,
                    "port": srv_port,
                    "port_changed_from_default": srv_port != 8765,
                    "tool_repo": runtime.profile.tool_identity,
                })

            if parsed_path == "/api/session":
                same_user, user_err = self._verify_same_os_user()
                if not same_user:
                    return self._send_json(403, {"ok": False, "code": "DIFFERENT_OS_USER", "error": user_err})
                srv_port = int(self.server.server_address[1]) if getattr(self, "server", None) else runtime.port_number
                return self._send_json(200, {
                    "ok": True,
                    "app": "conference-site-studio",
                    "session_token": runtime.session_token,
                    "native_bridge": True,
                    "os_family": runtime.profile.os_family,
                    "profile_id": runtime.profile.profile_id,
                    "install_slot": runtime.profile.install_slot,
                    "port": srv_port,
                    "port_changed_from_default": srv_port != 8765,
                    "tool_repo": runtime.profile.tool_identity,
                    "model": NB.MODEL_ID,
                    "has_gemini_api_key": runtime.has_api_key(),
                    "local_gallery_available": bool(runtime.gallery_zip_path and runtime.gallery_zip_path.is_file()),
                    "local_gallery_name": runtime.gallery_zip_path.name if (runtime.gallery_zip_path and runtime.gallery_zip_path.is_file()) else "",
                    "budget_limit_usd": round(runtime.budget_limit_usd, 4),
                    "spent_usd": round(runtime.spent_usd, 4),
                    "pricing_usd": NB.STANDARD_IMAGE_OUTPUT_USD,
                    "default_image_provider": "factchat",
                    "factchat": runtime.factchat.public_snapshot(),
                }, set_owner_cookie=True)

            if parsed_path == "/api/local-gallery/bundle.zip":
                same_user, user_err = self._verify_same_os_user()
                if not same_user:
                    return self._send_json(403, {"ok": False, "error": user_err})
                if not runtime.gallery_zip_path or not runtime.gallery_zip_path.is_file():
                    return self._send_json(404, {"ok": False, "error": "연결된 로컬 사진 묶음 ZIP 파일이 없습니다."})
                data = runtime.gallery_zip_path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
                return

            if parsed_path == "/api/profile-vault/projects":
                if not self._require_session():
                    return self._send_json(403, {"ok": False, "error": "유효한 로컬 세션 토큰이 필요합니다."})
                return self._send_json(200, {
                    "ok": True,
                    "profile_id": runtime.profile.profile_id,
                    "projects": runtime.profile.load_vault_projects_index(),
                })

            rel_clean = parsed_path.lstrip("/")
            parts = [p for p in rel_clean.split("/") if p]
            if any(p == ".." or (p.startswith(".") and p != ".nojekyll") for p in parts):
                return self._send_json(403, {"ok": False, "error": "비공개 설정 및 숨김 경로는 정적 파일로 제공하지 않습니다."})
            if any("secret" in p.lower() or "keychain" in p.lower() or p.lower().endswith(".env") for p in parts):
                return self._send_json(403, {"ok": False, "error": "비밀 설정 파일 접근이 차단되었습니다."})
            return super().do_GET()

        def do_POST(self):
            parsed_path_early = self.path.split("?", 1)[0]
            if parsed_path_early.startswith("/api/d1-reg/"):
                ok, reason = self._is_loopback_for_d1()
                if not ok:
                    return self._send_d1_cors_json(403, {"ok": False, "error": reason})
                same_user, user_err = self._verify_same_os_user()
                if not same_user:
                    return self._send_d1_cors_json(403, {"ok": False, "error": user_err})
                try:
                    body = self._read_json_body(256 * 1024)
                except Exception as exc:
                    return self._send_d1_cors_json(400, {"ok": False, "error": str(exc)})
                sub = parsed_path_early[len("/api/d1-reg"):]
                code, out = runtime.d1_reg.handle_request("POST", sub, body=body, headers=dict(self.headers))
                return self._send_d1_cors_json(code, out)

            ok, reason = self._is_loopback_and_allowed_origin()
            if not ok:
                return self._send_json(403, {"ok": False, "error": reason})
            same_user, user_err = self._verify_same_os_user()
            if not same_user:
                return self._send_json(403, {"ok": False, "code": "DIFFERENT_OS_USER", "error": user_err})
            if not self._require_session():
                return self._send_json(403, {"ok": False, "error": "유효하지 않은 스튜디오 세션 토큰입니다. 페이지를 새로고침해 주세요."})

            parsed_path = self.path.split("?", 1)[0]
            if parsed_path == "/api/bridge/asset":
                return self._handle_bridge_asset()
            if parsed_path == "/api/bridge/call":
                return self._handle_bridge_call()
            if parsed_path == "/api/github-ops/check-live":
                return self._handle_github_check_live()
            if parsed_path == "/api/local-gallery/connect-zip":
                return self._handle_connect_gallery_zip()
            if parsed_path == "/api/profile-vault/projects":
                return self._handle_save_profile_vault()
            if parsed_path == "/api/studio/shutdown":
                return self._handle_studio_shutdown()
            if parsed_path == "/api/nano-banana/generate":
                return self._handle_nano_generate()
            if parsed_path == "/api/nano-banana/cancel":
                return self._handle_nano_cancel()
            if parsed_path == "/api/factchat/connect":
                return self._handle_factchat_connect()
            if parsed_path == "/api/factchat/verify":
                return self._handle_factchat_verify()
            if parsed_path == "/api/factchat/disconnect":
                return self._handle_factchat_disconnect()
            if parsed_path == "/api/factchat/delete-saved-key":
                return self._handle_factchat_delete_saved_key()
            if parsed_path == "/api/factchat/reload-saved-key":
                return self._handle_factchat_reload_saved_key()
            if parsed_path == "/api/factchat/legacy-key":
                return self._handle_factchat_legacy_key()
            if parsed_path == "/api/factchat/estimate":
                return self._handle_factchat_estimate()
            if parsed_path == "/api/factchat/generate":
                return self._handle_factchat_generate()
            if parsed_path == "/api/factchat/cancel":
                return self._handle_factchat_cancel()
            if parsed_path == "/api/factchat/unlock-settlement":
                return self._handle_factchat_unlock_settlement()
            return self._send_json(404, {"ok": False, "error": "알 수 없는 API 경로입니다."})

        def _handle_connect_gallery_zip(self):
            """Downloads/Desktop 이외의 어느 폴더에 있는 사진 묶음 ZIP이든 파일 선택기로 올려 로컬 갤러리로 연결한다."""
            try:
                body = self._read_json_body(MAX_GALLERY_ZIP_UPLOAD_BYTES)
            except Exception as exc:
                return self._send_json(400, {"ok": False, "error": str(exc)})

            local_path_str = str(body.get("local_path") or "").strip()
            b64_data = str(body.get("bytes_b64") or "").strip()
            fname = re.sub(r"[^A-Za-z0-9가-힣._ ()\-]", "_", str(body.get("filename") or "custom-gallery.zip"))
            if not fname.lower().endswith(".zip"):
                fname += ".zip"

            if b64_data:
                try:
                    raw = base64.b64decode(b64_data.encode("ascii"))
                except Exception:
                    return self._send_json(400, {"ok": False, "error": "ZIP 바이트 인코딩이 올바르지 않습니다."})
                try:
                    with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
                        img_entries = [
                            n for n in zf.namelist()
                            if not n.endswith("/") and n.lower().endswith((".webp", ".jpg", ".jpeg", ".png"))
                        ]
                except Exception:
                    return self._send_json(400, {"ok": False, "error": "올바른 ZIP 압축 파일이 아니거나 파일이 손상되었습니다."})
                if not img_entries:
                    return self._send_json(400, {"ok": False, "error": "선택한 ZIP 파일 안에 사용할 수 있는 사진(.webp, .jpg, .png)이 없습니다."})

                dst_dir = runtime.profile.profile_dir if runtime.profile.storage_ready else runtime.work_dir
                dst_path = dst_dir / fname
                dst_path.write_bytes(raw)
                if os.name != "nt":
                    try:
                        os.chmod(dst_path, 0o600)
                    except OSError:
                        pass
                runtime.gallery_zip_path = dst_path
                runtime.profile.set_custom_gallery_zip(str(dst_path))
                return self._send_json(200, {
                    "ok": True,
                    "local_gallery_available": True,
                    "local_gallery_name": dst_path.name,
                    "image_count": len(img_entries),
                })

            if local_path_str:
                cand = Path(local_path_str).expanduser()
                if not cand.is_file() or not zipfile.is_zipfile(cand):
                    return self._send_json(400, {"ok": False, "error": "지정한 경로에서 유효한 사진 ZIP 파일을 찾을 수 없습니다."})
                runtime.gallery_zip_path = cand.resolve()
                runtime.profile.set_custom_gallery_zip(str(runtime.gallery_zip_path))
                return self._send_json(200, {
                    "ok": True,
                    "local_gallery_available": True,
                    "local_gallery_name": runtime.gallery_zip_path.name,
                })

            return self._send_json(400, {"ok": False, "error": "연결할 사진 ZIP 파일을 선택해 주세요."})

        def _handle_save_profile_vault(self):
            try:
                body = self._read_json_body(MAX_JSON_BODY_BYTES)
            except Exception as exc:
                return self._send_json(400, {"ok": False, "error": str(exc)})
            projects = body.get("projects") if isinstance(body.get("projects"), list) else []
            saved = runtime.profile.save_vault_projects_index(projects)
            return self._send_json(200, {"ok": True, "saved": saved, "profile_id": runtime.profile.profile_id})

        def _handle_studio_shutdown(self):
            """공용 PC 사용 후 메모리 내 키를 즉시 비우고 로컬 서버 프로세스를 안전하게 종료한다."""
            runtime.factchat.disconnect(clear_os_store=False)
            self._send_json(200, {
                "ok": True,
                "message_ko": "현재 실행 중인 로컬 스튜디오 서버와 메모리 연결을 안전하게 종료했습니다(저장해 둔 행사 파일과 공개된 홈페이지는 그대로 유지됩니다).",
            })
            srv = runtime.server_ref or getattr(self, "server", None)
            if srv is not None:
                threading.Thread(target=lambda: (time.sleep(0.18), srv.shutdown()), daemon=True).start()

        def _handle_github_check_live(self):
            import ipaddress
            import socket
            try:
                body = self._read_json_body(8192)
            except Exception as exc:
                return self._send_json(400, {"ok": False, "error": str(exc)})
            target_url = str(body.get("url") or "").strip()
            parsed = urllib.parse.urlparse(target_url)
            if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
                return self._send_json(400, {"ok": False, "error": "유효한 https:// 공개 홈페이지 주소만 확인할 수 있습니다."})
            host = parsed.hostname.lower()
            if host in ("github.com", "www.github.com", "localhost") or host.endswith((".local", ".localtest")):
                return self._send_json(400, {"ok": False, "error": "관리 저장소나 로컬 주소는 참가자 공개 확인 대상이 아닙니다."})
            try:
                infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
                for info in infos:
                    ip_obj = ipaddress.ip_address(info[4][0])
                    if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_reserved or ip_obj.is_multicast:
                        return self._send_json(403, {"ok": False, "error": "내부망·루프백 주소로의 원격 조회는 차단됩니다."})
            except Exception as exc:
                return self._send_json(200, {"ok": False, "unverifiable": True, "error": f"호스트 조회 불가: {exc}"})

            class _SafePublicRedirect(urllib.request.HTTPRedirectHandler):
                def redirect_request(self, req, fp, code, msg, headers, newurl):
                    np = urllib.parse.urlparse(newurl)
                    if np.scheme != "https" or not np.hostname:
                        raise ValueError("비보안 리다이렉트 차단")
                    for inf in socket.getaddrinfo(np.hostname, np.port or 443, type=socket.SOCK_STREAM):
                        ip2 = ipaddress.ip_address(inf[4][0])
                        if ip2.is_private or ip2.is_loopback or ip2.is_link_local or ip2.is_reserved:
                            raise ValueError("사설망 리다이렉트 차단")
                    return super().redirect_request(req, fp, code, msg, headers, newurl)

            req = urllib.request.Request(
                target_url,
                headers={"Accept": "text/html,application/xhtml+xml;q=0.9", "User-Agent": "conference-site-version-checker/2.0"},
                method="GET",
            )
            try:
                opener = urllib.request.build_opener(_SafePublicRedirect())
                with opener.open(req, timeout=7) as resp:
                    status = resp.status
                    html_bytes = resp.read(512 * 1024)
                return self._send_json(200, {
                    "ok": status == 200,
                    "http_status": status,
                    "html_excerpt": html_bytes.decode("utf-8", errors="replace"),
                })
            except urllib.error.HTTPError as he:
                return self._send_json(200, {"ok": False, "http_status": he.code, "error": f"HTTP {he.code}"})
            except Exception as exc:
                return self._send_json(200, {"ok": False, "unverifiable": True, "error": str(exc)})

        def _handle_bridge_asset(self):
            try:
                body = self._read_json_body(32 * 1024 * 1024)
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": str(e)})
            action = str(body.get("action") or "put")
            rel_path = str(body.get("path") or "").strip()
            if not rel_path.startswith("assets/") or ".." in rel_path.split("/"):
                return self._send_json(400, {"ok": False, "error": "허용되지 않은 자산 경로입니다."})
            target = (runtime.work_dir / rel_path).resolve()
            try:
                target.relative_to((runtime.work_dir / "assets").resolve())
            except ValueError:
                return self._send_json(400, {"ok": False, "error": "경로 이탈 차단"})

            with runtime.bridge_lock:
                if action == "delete":
                    if target.is_file():
                        target.unlink()
                    return self._send_json(200, {"ok": True})
                b64 = str(body.get("bytes_b64") or "")
                raw = base64.b64decode(b64.encode("ascii"))
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(raw)
            return self._send_json(200, {"ok": True, "size": len(raw)})

        def _handle_bridge_call(self):
            try:
                body = self._read_json_body(MAX_JSON_BODY_BYTES)
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": str(e)})
            fn_name = str(body.get("name") or "").strip()
            args = body.get("args") if isinstance(body.get("args"), list) else []
            allowed_fns = {
                "check", "preview", "preview_bundle", "recommend_style", "make_zip", "public_json",
                "registration_code", "poster", "abstract_book", "opendesign_brief", "opendesign_context",
                "opendesign_bundle", "theme_contrast", "themes_list", "extract_text", "analyze_document_text", "import_zip",
                "archetypes_list", "poster_preflight", "audit_zip", "audit_uploaded_zip", "make_handover", "design_brief",
                "commons_queries", "commons_parse_response", "nano_banana_prompt_export",
                "nano_banana_two_directions", "deleted_github_files", "editorial_plan",
                "topic_illustration_plan", "topic_illustration_regenerate_one",
                "topic_illustration_replace_svg", "topic_illustration_restore",
                "topic_illustration_api_preview", "signage_preview", "motion_poster_preview",
                "shared_identity_info", "artwork_lifecycle_status", "artwork_set_lifecycle_state",
                "inspect_zip_for_import", "commit_staged_zip", "discard_staged_zip",
                "public_build_version", "removed_github_files", "make_url_qr_svg",
                "_write_temp", "_read_asset", "_read_staged_asset",
            }
            if fn_name not in allowed_fns:
                return self._send_json(400, {"ok": False, "error": f"허용되지 않은 bridge 호출: {fn_name}"})
            try:
                with runtime.bridge_lock:
                    if fn_name == "_write_temp":
                        safe = re.sub(r"[^A-Za-z0-9._-]", "_", str(args[0] or "upload"))
                        up_dir = runtime.work_dir / "upload"
                        up_dir.mkdir(parents=True, exist_ok=True)
                        dst = up_dir / f"{int(time.time() * 1000)}-{safe}"
                        dst.write_bytes(base64.b64decode(str(args[1] or "").encode("ascii")))
                        return self._send_json(200, {"ok": True, "kind": "str", "result": str(dst)})
                    if fn_name == "_read_asset":
                        rel = str(args[0] or "")
                        if not rel.startswith("assets/") or ".." in rel.split("/"):
                            raise ValueError("잘못된 자산 경로")
                        p = (runtime.work_dir / rel).resolve()
                        p.relative_to((runtime.work_dir / "assets").resolve())
                        return self._send_json(200, {"ok": True, "kind": "bytes", "bytes_b64": base64.b64encode(p.read_bytes()).decode("ascii")})
                    if fn_name == "_read_staged_asset":
                        rel = str(args[0] or "")
                        if not rel.startswith("assets/") or ".." in rel.split("/"):
                            raise ValueError("잘못된 임시 자산 경로")
                        stage_root = (runtime.work_dir / "_import_stage" / "assets").resolve()
                        p = (runtime.work_dir / "_import_stage" / rel).resolve()
                        p.relative_to(stage_root)
                        return self._send_json(200, {"ok": True, "kind": "bytes", "bytes_b64": base64.b64encode(p.read_bytes()).decode("ascii")})
                    runtime.bridge.WORK = runtime.work_dir
                    runtime.bridge.ASSETS = runtime.work_dir / "assets"
                    fn = getattr(runtime.bridge, fn_name)
                    res = fn(*args)
                if isinstance(res, (bytes, bytearray)):
                    return self._send_json(200, {
                        "ok": True,
                        "kind": "bytes",
                        "bytes_b64": base64.b64encode(bytes(res)).decode("ascii"),
                    })
                return self._send_json(200, {"ok": True, "kind": "str", "result": res})
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": str(e)})

        def _handle_factchat_connect(self):
            bad_key_for_redact = ""
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
                bad_key_for_redact = str(body.get("api_key") or "")
                persist_flag = body.get("persist_os_store")
                if persist_flag is None:
                    persist_flag = body.get("persist_keychain")
                snap = runtime.factchat.connect_key(
                    api_key=body.get("api_key"),
                    gateway_base=body.get("gateway_base") or "",
                    persist_os_store=bool(persist_flag),
                    share_text_consent=bool(body.get("share_text_consent")),
                    replace_mode=bool(body.get("replace_mode")),
                    verify_on_replace=bool(body.get("verify_on_replace")),
                )
                return self._send_json(200, {"ok": True, "factchat": snap})
            except Exception as e:
                return self._send_json(400, {
                    "ok": False,
                    "error": FCA.redact_secret(str(e), bad_key_for_redact),
                    "factchat": runtime.factchat.public_snapshot(),
                })

        def _handle_factchat_verify(self):
            try:
                snap, msg_ko = runtime.factchat.verify_connection()
                return self._send_json(200, {"ok": True, "factchat": snap, "message_ko": msg_ko})
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": FCA.redact_secret(str(e)), "factchat": runtime.factchat.public_snapshot()})

        def _handle_factchat_disconnect(self):
            """'이번 연결 끊기' 기본 동작: clear_os_store 기본값은 False (저장된 OS 키를 무단 삭제하지 않음 — §2A-3)."""
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
            except Exception:
                body = {}
            clear_flag = body.get("clear_os_store")
            if clear_flag is None:
                clear_flag = bool(body.get("clear_keychain", False))
            snap = runtime.factchat.disconnect(clear_os_store=bool(clear_flag))
            return self._send_json(200, {"ok": True, "factchat": snap})

        def _handle_factchat_delete_saved_key(self):
            """'이 PC에서 저장한 키 삭제' 명시적 동작."""
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
            except Exception:
                body = {}
            also_disc = bool(body.get("also_disconnect_memory", True))
            ok_del, msg_ko, snap = runtime.factchat.delete_saved_os_key(also_disconnect_memory=also_disc)
            return self._send_json(200 if ok_del else 400, {"ok": ok_del, "message_ko": msg_ko, "factchat": snap})

        def _handle_factchat_reload_saved_key(self):
            try:
                snap = runtime.factchat.reload_saved_os_key()
                return self._send_json(200, {
                    "ok": True,
                    "message_ko": "이 PC의 내 계정에 저장된 키를 불러왔습니다(상태: 설정됨·미검증). [연결 확인]을 눌러 주세요.",
                    "factchat": snap,
                })
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": FCA.redact_secret(str(e)), "factchat": runtime.factchat.public_snapshot()})

        def _handle_factchat_legacy_key(self):
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
                accept = bool(body.get("accept"))
                snap, msg_ko = runtime.factchat.handle_legacy_macos_key(accept=accept)
                return self._send_json(200, {"ok": True, "message_ko": msg_ko, "factchat": snap})
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": FCA.redact_secret(str(e)), "factchat": runtime.factchat.public_snapshot()})

        def _handle_factchat_estimate(self):
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
                est = runtime.factchat.estimate_credits(
                    model_id=body.get("model") or "",
                    number_of_images=body.get("number_of_images") or 1,
                    aspect_ratio=body.get("aspect_ratio") or "",
                    image_size=body.get("image_size") or "",
                    quality=body.get("quality") or "",
                    mode=body.get("mode") or "live",
                )
                return self._send_json(200, {"ok": True, "estimate": est, "factchat": runtime.factchat.public_snapshot()})
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": FCA.redact_secret(str(e)), "factchat": runtime.factchat.public_snapshot()})

        def _handle_factchat_cancel(self):
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": str(e)})
            res = runtime.factchat.stop_result_application(body.get("request_id") or "")
            res["factchat"] = runtime.factchat.public_snapshot()
            return self._send_json(200, res)

        def _handle_factchat_unlock_settlement(self):
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
            except Exception:
                body = {}
            snap = runtime.factchat.clear_pending_settlement(revert_reserved=bool(body.get("revert_reserved")))
            return self._send_json(200, {"ok": True, "factchat": snap})

        def _handle_factchat_generate(self):
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": str(e)})
            now = time.time()
            with runtime.lock:
                runtime.rate_timestamps = [t for t in runtime.rate_timestamps if now - t < 60.0]
                if len(runtime.rate_timestamps) >= RATE_LIMIT_PER_MIN:
                    return self._send_json(429, {"ok": False, "error": "분당 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요."})
                runtime.rate_timestamps.append(now)
            forbidden = body.get("forbidden_names") if isinstance(body.get("forbidden_names"), list) else []
            code, payload = runtime.factchat.generate_image(body, forbidden_names=forbidden)
            if "factchat" not in payload or payload["factchat"] is None:
                payload["factchat"] = runtime.factchat.public_snapshot()
            return self._send_json(code, payload)

        def _handle_nano_cancel(self):
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": str(e)})
            req_id = str(body.get("request_id") or "").strip()
            with runtime.lock:
                if req_id:
                    runtime.cancelled_ids.add(req_id)
                    if req_id in runtime.requests_by_id and runtime.requests_by_id[req_id].get("status") == "in_flight":
                        runtime.requests_by_id[req_id]["status"] = "cancelled"
            return self._send_json(200, {
                "ok": True,
                "request_id": req_id,
                "cancelled": True,
                "cost_warning_ko": "요청 대기를 취소했습니다. 이미 외부 이미지 생성 서버에 접수된 유료 요청은 제공자 정책에 따라 비용이 발생할 수 있습니다.",
            })

        def _handle_nano_generate(self):
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": str(e)})

            req_id = str(body.get("request_id") or "").strip()
            if not req_id or len(req_id) > 96:
                return self._send_json(400, {"ok": False, "error": "유효한 요청 식별자(request_id)가 필요합니다."})

            mode = str(body.get("mode") or "mock_success").strip()
            prompt = str(body.get("prompt") or "").strip()
            direction_id = str(body.get("direction_id") or "engraved-plate").strip()
            resolution = str(body.get("resolution") or "1K").strip().upper()
            aspect_ratio = str(body.get("aspect_ratio") or "16:9").strip()
            delay_ms = max(0, min(8000, int(body.get("delay_ms") or 0)))

            if resolution not in NB.STANDARD_IMAGE_OUTPUT_USD:
                return self._send_json(400, {"ok": False, "error": f"지원하지 않는 해상도({resolution})입니다. 1K, 2K, 4K, 8K(대문자 K)만 허용됩니다."})
            if not prompt:
                return self._send_json(400, {"ok": False, "error": "생성 설명(프롬프트)이 비어 있습니다."})
            if EMAIL_LEAK_RE.search(prompt) or "data:image/" in prompt:
                return self._send_json(400, {"ok": False, "error": "개인정보(이메일) 또는 원본 이미지 데이터가 포함되어 전송이 차단되었습니다."})
            if any(k in body for k in ("image_bytes", "reference_image", "speakers", "contacts")):
                return self._send_json(400, {"ok": False, "error": "원본 사진·연사 명단·연락처는 이미지 생성 서버로 전송할 수 없습니다."})

            now = time.time()
            with runtime.lock:
                existing = runtime.requests_by_id.get(req_id)
                if existing:
                    if existing["status"] == "done":
                        dup_resp = dict(existing["response"])
                        dup_resp["deduplicated"] = True
                        dup_resp["billed_usd"] = 0.0
                        return self._send_json(200, dup_resp)
                    if existing["status"] == "in_flight":
                        return self._send_json(409, {
                            "ok": False,
                            "deduplicated": True,
                            "error": "동일한 요청(request_id)이 이미 생성 중입니다. 중복 과금을 막기 위해 추가 호출을 차단했습니다.",
                        })

                runtime.rate_timestamps = [t for t in runtime.rate_timestamps if now - t < 60.0]
                if len(runtime.rate_timestamps) >= RATE_LIMIT_PER_MIN:
                    return self._send_json(429, {"ok": False, "error": "분당 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요."})
                runtime.rate_timestamps.append(now)

                est_cost = NB.STANDARD_IMAGE_OUTPUT_USD[resolution]
                if mode == "mock_budget_exceeded" or (mode == "live" and runtime.spent_usd + est_cost > runtime.budget_limit_usd):
                    return self._send_json(402, {
                        "ok": False,
                        "code": "BUDGET_EXCEEDED",
                        "error": f"예산 한도 초과: 예상 비용(${est_cost:.4f})이 잔여 예산(${max(0.0, runtime.budget_limit_usd - runtime.spent_usd):.4f})을 넘습니다.",
                    })

                if mode == "live":
                    if not bool(body.get("user_confirmed_cost")):
                        return self._send_json(400, {"ok": False, "error": "유료 API 호출 전 비용 및 전송 내용 동의 확인이 필요합니다."})
                    if not runtime.has_api_key():
                        return self._send_json(503, {
                            "ok": False,
                            "code": "NO_API_KEY",
                            "error": "로컬 서버에 GEMINI_API_KEY 환경변수가 설정되지 않았습니다.",
                        })

                runtime.requests_by_id[req_id] = {"status": "in_flight", "started_at": now}

            if mode == "mock_delay" or delay_ms > 0:
                wait_s = max(delay_ms / 1000.0, 0.9 if mode == "mock_delay" else 0.0)
                end_t = time.time() + wait_s
                while time.time() < end_t:
                    if req_id in runtime.cancelled_ids:
                        return self._send_json(499, {"ok": False, "cancelled": True, "error": "사용자가 요청을 취소했습니다."})
                    time.sleep(0.05)

            if mode == "mock_error":
                with runtime.lock:
                    runtime.requests_by_id[req_id] = {"status": "error"}
                return self._send_json(502, {
                    "ok": False,
                    "is_mock": True,
                    "error": "[모의 실패 시험] 이미지 생성 서버 일시 오류(502)가 발생했습니다. 직전 화면과 원고는 안전하게 유지됩니다.",
                })

            if mode in ("mock_success", "mock_delay", "mock_duplicate"):
                png_bytes = _make_editorial_mock_png(1280, 720, seed_text=prompt, direction_id=direction_id)
                resp = {
                    "ok": True,
                    "request_id": req_id,
                    "model": NB.MODEL_ID,
                    "is_mock": True,
                    "deduplicated": False,
                    "resolution": resolution,
                    "aspect_ratio": aspect_ratio,
                    "direction_id": direction_id,
                    "estimated_usd": NB.STANDARD_IMAGE_OUTPUT_USD[resolution],
                    "billed_usd": 0.0,
                    "remaining_budget_usd": round(max(0.0, runtime.budget_limit_usd - runtime.spent_usd), 4),
                    "mime": "image/png",
                    "image_b64": base64.b64encode(png_bytes).decode("ascii"),
                    "provenance_ko": "모의 API 검증 시안 ($0.00 · 실제 유료 호출 아님)",
                }
                with runtime.lock:
                    runtime.requests_by_id[req_id] = {"status": "done", "response": resp}
                return self._send_json(200, resp)

            if mode == "live":
                api_key = str(os.environ.get("GEMINI_API_KEY") or "").strip()
                api_url = "https://generativelanguage.googleapis.com/v1beta/interactions"
                payload_api = {
                    "model": NB.MODEL_ID,
                    "input": prompt,
                    "response_format": {
                        "type": "image",
                        "mime_type": "image/png",
                        "aspect_ratio": aspect_ratio if aspect_ratio in ("16:9", "4:3", "3:2", "1:1", "21:9") else "16:9",
                        "image_size": resolution,
                    },
                }
                req = urllib.request.Request(
                    api_url,
                    data=json.dumps(payload_api).encode("utf-8"),
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": api_key,
                        "Api-Revision": "2026-05-20",
                    },
                    method="POST",
                )
                try:
                    with urllib.request.urlopen(req, timeout=45) as resp_http:
                        raw_api = json.loads(resp_http.read().decode("utf-8"))
                    img_b64 = ""
                    mime_out = "image/png"
                    blob_str = json.dumps(raw_api)
                    m_b64 = re.search(r'"(?:data|image_bytes|b64_json)"\s*:\s*"([A-Za-z0-9+/=]{128,})"', blob_str)
                    if m_b64:
                        img_b64 = m_b64.group(1)
                    if not img_b64:
                        raise RuntimeError("API 응답에서 이미지 데이터를 찾지 못했습니다.")
                    est_cost = NB.STANDARD_IMAGE_OUTPUT_USD[resolution]
                    with runtime.lock:
                        runtime.spent_usd = round(runtime.spent_usd + est_cost, 4)
                        out_resp = {
                            "ok": True,
                            "request_id": req_id,
                            "model": NB.MODEL_ID,
                            "is_mock": False,
                            "deduplicated": False,
                            "resolution": resolution,
                            "aspect_ratio": aspect_ratio,
                            "direction_id": direction_id,
                            "estimated_usd": est_cost,
                            "billed_usd": est_cost,
                            "remaining_budget_usd": round(max(0.0, runtime.budget_limit_usd - runtime.spent_usd), 4),
                            "mime": mime_out,
                            "image_b64": img_b64,
                            "provenance_ko": f"{NB.MODEL_ID} 실제 생성 후보 (SynthID/C2PA 포함 · 공개 전 검토 필요)",
                        }
                        runtime.requests_by_id[req_id] = {"status": "done", "response": out_resp}
                    return self._send_json(200, out_resp)
                except urllib.error.HTTPError as he:
                    with runtime.lock:
                        runtime.requests_by_id[req_id] = {"status": "error"}
                    return self._send_json(502, {"ok": False, "error": f"Gemini API 오류 ({he.code}) — 자동 재시도를 하지 않습니다."})
                except Exception as ex:
                    with runtime.lock:
                        runtime.requests_by_id[req_id] = {"status": "error"}
                    return self._send_json(502, {"ok": False, "error": f"이미지 생성 요청 실패: {ex}"})

            return self._send_json(400, {"ok": False, "error": f"알 수 없는 실행 모드: {mode}"})

    return StudioHandler


class ThreadingLoopbackServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main(argv=None):
    ap = argparse.ArgumentParser(description="conference-site 로컬 루프백 실시간 디자인 스튜디오 서버")
    ap.add_argument("--bind", default="127.0.0.1", help="루프백 바인딩 주소 (기본 127.0.0.1, 외부 공개 금지)")
    ap.add_argument("--port", type=int, default=8765, help="포트 번호 (기본 8765)")
    ap.add_argument("--gallery-zip", default="", help="사진 묶음 ZIP 경로 (생략 시 자동 탐색 또는 브라우저에서 직접 선택)")
    ap.add_argument("--budget-usd", type=float, default=0.50, help="세션 최대 이미지 생성 예산 한도 USD (기본 $0.50)")
    ap.add_argument("--profile-dir", default="", help="사용자 프로필 저장 경로 재정의(시험·격리용)")
    ap.add_argument("--allow-env-api-key", action="store_true", help="개발자 전용: FACTCHAT_API_KEY 환경변수 명시적 사용 허용")
    ap.add_argument("--require-launch-ticket", action="store_true", help="다중 사용자 PC 보호용 로컬 실행 티켓 쿠키 강제")
    args = ap.parse_args(argv)

    if args.bind not in ("127.0.0.1", "localhost"):
        raise SystemExit("보안 정책 위반: 로컬 스튜디오 서버는 127.0.0.1(루프백)에만 바인딩할 수 있습니다.")

    runtime = StudioRuntimeState(
        gallery_zip_path=Path(args.gallery_zip).expanduser() if args.gallery_zip else None,
        budget_limit_usd=args.budget_usd,
        profile_dir=args.profile_dir or None,
        allow_env_api_key=bool(args.allow_env_api_key),
        require_launch_ticket=bool(args.require_launch_ticket),
        port_number=args.port,
    )
    try:
        srv = ThreadingLoopbackServer((args.bind, args.port), make_handler(runtime))
        runtime.server_ref = srv
    except OSError as exc:
        runtime.cleanup()
        raise SystemExit(
            f"포트 {args.port} 를 열지 못했습니다({exc}). 이미 사용 중이면 `python3 scripts/start_studio.py` 또는 `--port 8766`으로 실행하세요."
        ) from exc

    actual_port = srv.server_address[1]
    fc_snap = runtime.factchat.public_snapshot()
    open_url = f"http://127.0.0.1:{actual_port}/"
    print(f"OK    conference-site 학회 디자인 스튜디오: {open_url}")
    print(f"      실행 환경 · 프로필: {runtime.profile.os_family} ({fc_snap['secret_store_label_ko']}) · 프로필 {runtime.profile.profile_id}")
    print(f"      로컬 사진 묶음 ZIP: {'연결됨 (' + runtime.gallery_zip_path.name + ')' if runtime.gallery_zip_path else '미연결 (기본 샘플 8장 내장됨 · 화면에서 사진 ZIP 직접 선택 가능)'}")
    print(f"      서울대 FactChat 상태: {'저장된 키 불러옴(미검증 — 화면에서 [연결 확인] 실행)' if fc_snap['configured'] else '미연결 (화면 상단 [서울대 FactChat API 키 연결]에서 입력)'}")
    if fc_snap.get("env_key_ignored"):
        print("      참고: 다른 작업 키 혼선을 막기 위해 시스템 FACTCHAT_API_KEY 환경변수는 자동 채택하지 않았습니다.")
    print("      종료 방법: 화면 상단 [스튜디오 종료] 버튼 또는 이 창에서 Ctrl+C")
    sys.stdout.flush()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()
        runtime.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
