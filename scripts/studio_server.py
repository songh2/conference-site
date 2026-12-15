#!/usr/bin/env python3
"""conference-site 로컬 루프백 실시간 디자인 스튜디오 서버 (127.0.0.1 전용).

역할:
1. 정적 웹 스튜디오(index.html, web/*)를 로컬 루프백(127.0.0.1)에서 서빙한다(인터넷 공개 금지).
2. 로컬 파이썬 web/bridge.py 빠른 실행 엔드포인트(/api/bridge/*)를 제공해 오프라인이나 첫 실행에서도 즉시(<25ms) 렌더링한다.
3. 사용자 컴퓨터의 conference-site_Gallery_B_8.zip 이 연결된 경우 1회 클릭 일괄 가져오기(/api/local-gallery/bundle.zip)를 지원한다.
4. gemini-nano-banana-3 이미지 생성 브리지(/api/nano-banana/*)를 제공한다:
   - GEMINI_API_KEY 는 오직 서버 환경변수(os.environ)에서만 읽으며 HTML·JS·로그·응답·ZIP 에 절대 노출하지 않는다.
   - 허용 출처(Origin/Host)·세션 토큰(X-Studio-Session)·요청 크기(<=64KB)·분당 요청 횟수·요청 식별자(request_id) 중복 과금 방지를 강제한다.
   - 기본 유료 호출은 0회이며, 모의 API 모드(mock_success/mock_error/mock_duplicate/mock_delay/mock_budget_exceeded)와
     명시적 사용자 비용 승인 후 실제 gemini-nano-banana-3 호출을 엄격히 구분한다.
"""
import argparse
import base64
import hashlib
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
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zlib
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))
import nano_banana as NB  # noqa: E402
import factchat_adapter as FCA  # noqa: E402

ALLOWED_HOSTS_RE = re.compile(r"^(?:127\.0\.0\.1|localhost|studio\.localtest)(?::\d+)?$", re.I)
EMAIL_LEAK_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
MAX_JSON_BODY_BYTES = 8 * 1024 * 1024
MAX_NANO_BODY_BYTES = 64 * 1024
RATE_LIMIT_PER_MIN = 12


def _make_editorial_mock_png(width=1280, height=720, seed_text="direction-a", direction_id="engraved-plate"):
    """외부 유료 호출 없이 후보 합성·모바일 보호 영역·지연 응답 격리를 검증하기 위한 고해상도 모의 원화 PNG 생성 ($0.00).
    좌상단 제목 안전 여백을 비워 두고 오른쪽/하단에 방향 A(동판 기하 도판) 또는 방향 B(건축적 색면 조형)를 그린다."""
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
        # 좌상단 40% × 46% 제목 보호 여백은 깨끗한 종이 지면으로 유지하고 우측/하단에 도판 작도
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
        # Pillow 미설치 환경용 순수 표준 라이브러리 PNG 생성기 (640x360)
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


class StudioRuntimeState:
    def __init__(self, gallery_zip_path=None, budget_limit_usd=0.50):
        self.session_token = secrets.token_urlsafe(24)
        self.work_dir = Path(tempfile.mkdtemp(prefix="conf_studio_work_"))
        (self.work_dir / "assets").mkdir(parents=True, exist_ok=True)
        if gallery_zip_path:
            cand_p = Path(gallery_zip_path).expanduser().resolve()
            self.gallery_zip_path = cand_p if cand_p.is_file() else None
        else:
            self.gallery_zip_path = None
            for auto_cand in (
                REPO_ROOT / "conference-site_Gallery_B_8.zip",
                REPO_ROOT.parent / "conference-site_Gallery_B_8.zip",
                Path.home() / "Downloads" / "conference-site_Gallery_B_8.zip",
                Path.home() / "Desktop" / "conference-site_Gallery_B_8.zip",
            ):
                try:
                    if auto_cand.is_file():
                        self.gallery_zip_path = auto_cand.resolve()
                        break
                except Exception:
                    pass
        self.budget_limit_usd = float(budget_limit_usd)
        self.spent_usd = 0.0
        self.lock = threading.Lock()
        self.bridge_lock = threading.Lock()
        self.rate_timestamps = []
        self.requests_by_id = {}   # request_id -> {"status": "in_flight"|"done"|"cancelled"|"error", "response": dict}
        self.cancelled_ids = set()
        self.factchat = FCA.FactChatRuntimeManager(mock_png_builder=_make_editorial_mock_png)

        os.environ["CONF_SITE_ROOT"] = str(REPO_ROOT)
        os.environ["CONF_SITE_WORK"] = str(self.work_dir)
        if str(REPO_ROOT / "web") not in sys.path:
            sys.path.insert(0, str(REPO_ROOT / "web"))
        import bridge as web_bridge  # noqa: E402
        self.bridge = web_bridge

    def cleanup(self):
        shutil.rmtree(self.work_dir, ignore_errors=True)

    def has_api_key(self):
        return bool(str(os.environ.get("GEMINI_API_KEY") or "").strip())


def find_default_gallery_zip():
    env_p = str(os.environ.get("CONF_GALLERY_ZIP") or "").strip()
    candidates = [
        Path(env_p).expanduser() if env_p else REPO_ROOT / "__none__",
        REPO_ROOT / "conference-site_Gallery_B_8.zip",
        REPO_ROOT.parent / "conference-site_Gallery_B_8.zip",
        Path.home() / "Downloads" / "conference-site_Gallery_B_8.zip",
        Path.home() / "Desktop" / "conference-site_Gallery_B_8.zip",
    ]
    for c in candidates:
        try:
            if c.is_file():
                return c
        except OSError:
            continue
    return None


def make_handler(runtime: StudioRuntimeState):
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/javascript", ".mjs")
    mimetypes.add_type("image/webp", ".webp")
    mimetypes.add_type("image/svg+xml", ".svg")
    mimetypes.add_type("application/wasm", ".wasm")

    class StudioHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(REPO_ROOT), **kwargs)

        def log_message(self, fmt, *args):
            # API 키나 쿼리 토큰이 로그에 남지 않도록 경로만 최소 기록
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

        def _require_session(self):
            tok = (self.headers.get("X-Studio-Session") or "").strip()
            if not tok or not secrets.compare_digest(tok, runtime.session_token):
                return False
            return True

        def _send_json(self, code, payload):
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def _read_json_body(self, max_bytes):
            length = int(self.headers.get("Content-Length") or "0")
            if length <= 0 or length > max_bytes:
                raise ValueError(f"요청 본문 크기가 허용 범위(1~{max_bytes} 바이트)를 벗어났습니다.")
            raw = self.rfile.read(length)
            return json.loads(raw.decode("utf-8"))

        def do_GET(self):
            ok, reason = self._is_loopback_and_allowed_origin()
            if not ok:
                return self._send_json(403, {"ok": False, "error": reason})

            parsed_path = self.path.split("?", 1)[0]
            if parsed_path == "/api/session":
                return self._send_json(200, {
                    "ok": True,
                    "session_token": runtime.session_token,
                    "native_bridge": True,
                    "model": NB.MODEL_ID,
                    "has_gemini_api_key": runtime.has_api_key(),
                    "local_gallery_available": bool(runtime.gallery_zip_path),
                    "local_gallery_name": runtime.gallery_zip_path.name if runtime.gallery_zip_path else "",
                    "budget_limit_usd": round(runtime.budget_limit_usd, 4),
                    "spent_usd": round(runtime.spent_usd, 4),
                    "pricing_usd": NB.STANDARD_IMAGE_OUTPUT_USD,
                    "default_image_provider": "factchat",
                    "factchat": runtime.factchat.public_snapshot(),
                })

            if parsed_path == "/api/local-gallery/bundle.zip":
                if not runtime.gallery_zip_path or not runtime.gallery_zip_path.is_file():
                    return self._send_json(404, {"ok": False, "error": "연결된 로컬 Gallery ZIP 파일이 없습니다."})
                data = runtime.gallery_zip_path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
                return

            rel_clean = parsed_path.lstrip("/")
            parts = [p for p in rel_clean.split("/") if p]
            if any(p == ".." or (p.startswith(".") and p != ".nojekyll") for p in parts):
                return self._send_json(403, {"ok": False, "error": "비공개 설정 및 숨김 경로는 정적 파일로 제공하지 않습니다."})
            if any("secret" in p.lower() or "keychain" in p.lower() or p.lower().endswith(".env") for p in parts):
                return self._send_json(403, {"ok": False, "error": "비밀 설정 파일 접근이 차단되었습니다."})
            return super().do_GET()

        def do_POST(self):
            ok, reason = self._is_loopback_and_allowed_origin()
            if not ok:
                return self._send_json(403, {"ok": False, "error": reason})
            if not self._require_session():
                return self._send_json(403, {"ok": False, "error": "유효하지 않은 스튜디오 세션 토큰입니다. 페이지를 새로고침해 주세요."})

            parsed_path = self.path.split("?", 1)[0]
            if parsed_path == "/api/bridge/asset":
                return self._handle_bridge_asset()
            if parsed_path == "/api/bridge/call":
                return self._handle_bridge_call()
            if parsed_path == "/api/github-ops/check-live":
                return self._handle_github_check_live()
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
            if parsed_path == "/api/factchat/estimate":
                return self._handle_factchat_estimate()
            if parsed_path == "/api/factchat/generate":
                return self._handle_factchat_generate()
            if parsed_path == "/api/factchat/cancel":
                return self._handle_factchat_cancel()
            if parsed_path == "/api/factchat/unlock-settlement":
                return self._handle_factchat_unlock_settlement()
            return self._send_json(404, {"ok": False, "error": "알 수 없는 API 경로입니다."})


        def _handle_github_check_live(self):
            import ipaddress
            import socket
            import urllib.parse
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
                headers={"Accept": "text/html,application/xhtml+xml;q=0.9", "User-Agent": "conference-site-version-checker/1.0"},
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
                "opendesign_bundle", "theme_contrast", "themes_list", "extract_text", "import_zip",
                "archetypes_list", "poster_preflight", "audit_zip", "make_handover", "design_brief",
                "commons_queries", "commons_parse_response", "nano_banana_prompt_export",
                "nano_banana_two_directions", "deleted_github_files", "editorial_plan",
                "topic_illustration_plan", "topic_illustration_regenerate_one",
                "topic_illustration_replace_svg", "topic_illustration_restore",
                "topic_illustration_api_preview", "signage_preview", "motion_poster_preview",
                "shared_identity_info", "artwork_lifecycle_status", "artwork_set_lifecycle_state",
                "inspect_zip_for_import", "commit_staged_zip", "discard_staged_zip",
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
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
                snap = runtime.factchat.connect_key(
                    api_key=body.get("api_key"),
                    gateway_base=body.get("gateway_base") or "",
                    persist_keychain=bool(body.get("persist_keychain")),
                    share_text_consent=bool(body.get("share_text_consent")),
                )
                return self._send_json(200, {"ok": True, "factchat": snap})
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": FCA.redact_secret(str(e)), "factchat": runtime.factchat.public_snapshot()})

        def _handle_factchat_verify(self):
            try:
                snap, msg_ko = runtime.factchat.verify_connection()
                return self._send_json(200, {"ok": True, "factchat": snap, "message_ko": msg_ko})
            except Exception as e:
                return self._send_json(400, {"ok": False, "error": FCA.redact_secret(str(e)), "factchat": runtime.factchat.public_snapshot()})

        def _handle_factchat_disconnect(self):
            try:
                body = self._read_json_body(MAX_NANO_BODY_BYTES)
            except Exception:
                body = {"clear_keychain": True}
            snap = runtime.factchat.disconnect(clear_keychain=bool(body.get("clear_keychain", True)))
            return self._send_json(200, {"ok": True, "factchat": snap})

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
                # 1) 중복 요청 방지 (중복 클릭·재시도·새로고침 시 재과금 0회)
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

                # 2) 분당 요청 횟수 제한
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
                            "error": "로컬 서버에 GEMINI_API_KEY 환경변수가 설정되지 않았습니다. 모의 시험 모드를 쓰거나 터미널에서 키를 설정해 실행해 주세요.",
                        })

                runtime.requests_by_id[req_id] = {"status": "in_flight", "started_at": now}

            # 지연 모의 시험 (빠른 사진 전환 중 늦게 도착한 응답 격리 시험용)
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
                # 2026-12-15 공식 Gemini API v1beta/interactions 규격 (max_output_tokens 미포함, 대문자 K 해상도)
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
                    # 응답 내 base64 이미지 추출 (v1beta interactions / inline_data 호환)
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
    ap.add_argument("--gallery-zip", default="", help="브로슈어 8장 ZIP 경로 (생략 시 ~/Downloads/conference-site_Gallery_B_8.zip 자동 탐색)")
    ap.add_argument("--budget-usd", type=float, default=0.50, help="세션 최대 이미지 생성 예산 한도 USD (기본 $0.50, 승인 전 유료 호출 0회)")
    args = ap.parse_args(argv)

    if args.bind not in ("127.0.0.1", "localhost"):
        raise SystemExit("보안 정책 위반: 검수용 로컬 스튜디오 서버는 127.0.0.1(루프백)에만 바인딩할 수 있습니다.")

    gzip = Path(args.gallery_zip).expanduser() if args.gallery_zip else find_default_gallery_zip()
    runtime = StudioRuntimeState(gallery_zip_path=gzip, budget_limit_usd=args.budget_usd)
    try:
        srv = ThreadingLoopbackServer((args.bind, args.port), make_handler(runtime))
    except OSError as exc:
        runtime.cleanup()
        raise SystemExit(
            f"포트 {args.port} 를 열지 못했습니다({exc}). 이미 사용 중이면 `python3 scripts/studio_server.py --port 8766` 처럼 다른 포트를 지정해 실행하세요."
        ) from exc
    fc_snap = runtime.factchat.public_snapshot()
    print(f"OK    conference-site 실시간 디자인 스튜디오: http://127.0.0.1:{args.port}/")
    print(f"      로컬 갤러리 ZIP 연결: {'예 (' + runtime.gallery_zip_path.name + ')' if runtime.gallery_zip_path else '아니오 (브라우저에서 ZIP 직접 선택 가능)'}")
    print(f"      서울대 FactChat(기본): {'설정됨·미검증 (화면에서 [연결 확인] 실행 필요)' if fc_snap['configured'] else '미연결 (화면의 [안전하게 연결]에서 1회 마스킹 연결 가능)'}")
    print(f"      Google Gemini 직접 연동(선택): {'설정됨 (승인 전 호출 0회)' if runtime.has_api_key() else '미설정 (FactChat 사용에 영향 없음)'}")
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
