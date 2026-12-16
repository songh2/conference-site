#!/usr/bin/env python3
"""서울대 스누챗(SNUChat·FactChat / Mindlogic BAZE API Gateway) 서버 전용 이미지 생성 어댑터.

보안 및 설계 원칙 (§2A):
1. 이 모듈은 오직 로컬 루프백 서버(scripts/studio_server.py)에서만 import 하며,
   Pyodide 정적 웹 매니페스트(web/manifest.json)나 공개/인계 배포 ZIP 에 절대 포함하지 않는다.
2. API 키는 브라우저 저장소에 두지 않고 현재 로컬 서버 세션 메모리, 또는 사용자가 명시적으로 동의한
   현재 OS 로그인 계정의 비밀 저장소(scripts/secret_store.py: macOS 키체인, Windows 자격 증명 관리자,
   검증된 Linux Secret Service — 설치 프로필별 격리)에만 보관한다.
3. 일반 실행기는 시스템 환경변수(FACTCHAT_API_KEY)를 자동 채택하지 않으며, 개발자용 명시적 옵션
   (allow_env_api_key=True)일 때만 허용하고 출처를 구분 표시한다.
4. '이번 연결 끊기'는 서버 메모리·모델·한도·진행 요청만 정리하고 저장된 키를 무단 삭제하지 않으며,
   '이 PC에서 저장한 키 삭제'는 현재 설치 프로필의 저장 항목만 명시적으로 삭제한다.
   '키 교체'는 새 키 확인이 실패하면 기존 정상 키를 그대로 보존한다.
5. 허용된 공식 게이트웨이 호스트(factchat-cloud.mindlogic.ai, api.baze.co)의 HTTPS 경로로만 인증 헤더를 보내며,
   생성 이미지 URL 다운로드 시에는 외부 저장소로 인증 헤더를 절대 전달하지 않고 PNG/JPEG 메타데이터를 정제한다.
"""
import base64
import ipaddress
import json
import os
import re
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import preflight as PF
import secret_store as SS_STORE

REPO_ROOT = Path(__file__).resolve().parent.parent

OFFICIAL_GATEWAY_BASES = (
    "https://factchat-cloud.mindlogic.ai/v1/gateway",
    "https://api.baze.co/v1/gateway",
)
ALLOWED_GATEWAY_HOSTS = frozenset({"factchat-cloud.mindlogic.ai", "api.baze.co"})

# 서명된 결과 이미지 다운로드 허용 호스트 접미사 (인증 헤더 없이 GET 전용, 사설/루프백 IP 차단)
ALLOWED_MEDIA_HOST_SUFFIXES = (
    ".mindlogic.ai",
    ".baze.co",
    ".baze.cloud",
    ".factchat.bot",
    ".factchat.ai",
    ".amazonaws.com",
    ".cloudfront.net",
    ".googleapis.com",
    ".blob.core.windows.net",
)

MAX_MEDIA_DOWNLOAD_BYTES = 20 * 1024 * 1024
DEFAULT_PER_CALL_CREDIT_LIMIT = 25.0
DEFAULT_SESSION_CREDIT_LIMIT = 120.0

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b")

VALID_STATES = (
    "disconnected",
    "configured_unverified",
    "auth_verified",
    "image_supported",
    "generation_succeeded",
    "permission_or_quota_issue",
)


def _utc_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def redact_secret(text, secret_val=""):
    """예외·로그·오류 문구에서 API 키나 Bearer 토큰을 완전히 마스킹한다."""
    out = str(text or "")
    sec = str(secret_val or "").strip()
    if sec and len(sec) >= 6:
        out = out.replace(sec, "[REDACTED_KEY]")
    out = re.sub(r"Bearer\s+[A-Za-z0-9._\-]{8,}", "Bearer [REDACTED_KEY]", out, flags=re.I)
    out = re.sub(r"\bsk-[A-Za-z0-9._\-]{8,}\b", "[REDACTED_KEY]", out)
    return out


def validate_gateway_base(base_url):
    raw = str(base_url or "").strip().rstrip("/")
    if not raw:
        raw = OFFICIAL_GATEWAY_BASES[0]
    parsed = urllib.parse.urlparse(raw)
    if parsed.scheme != "https":
        raise ValueError("FactChat 게이트웨이는 보안 연결(https://) 주소만 허용됩니다.")
    host = (parsed.hostname or "").lower()
    if host not in ALLOWED_GATEWAY_HOSTS or parsed.port not in (None, 443):
        raise ValueError(
            f"허용되지 않은 API 호스트({host or raw})입니다. 공식 FactChat 게이트웨이 주소만 사용할 수 있습니다."
        )
    if not parsed.path.rstrip("/").endswith("/v1/gateway"):
        raise ValueError("공식 게이트웨이 경로(/v1/gateway)만 허용됩니다.")
    return f"https://{host}/v1/gateway"


def validate_api_key_shape(api_key):
    clean_key = str(api_key or "").strip()
    if not clean_key:
        raise ValueError("API 키가 비어 있습니다.")
    if re.search(r"\s", clean_key) or re.search(r"[^\x21-\x7e]", clean_key):
        raise ValueError("API 키에 공백·줄바꿈·한글이 포함되어 있습니다.")
    if len(clean_key) < 8:
        raise ValueError("API 키 길이가 너무 짧습니다. 전체 키를 복사했는지 확인해 주세요.")
    return clean_key


def inspect_prompt_safety(prompt_text, forbidden_names=None):
    txt = str(prompt_text or "").strip()
    if not txt:
        return False, "생성 설명(프롬프트)이 비어 있습니다."
    if len(txt) > 4000:
        return False, "생성 설명이 너무 깁니다(4,000자 이하로 줄여 주세요)."
    if EMAIL_RE.search(txt):
        return False, "개인정보 보호: 생성 설명에 이메일 주소가 포함되어 전송이 차단되었습니다."
    if PHONE_RE.search(txt):
        return False, "개인정보 보호: 생성 설명에 전화번호가 포함되어 전송이 차단되었습니다."
    if "data:image/" in txt.lower():
        return False, "원본 사진이나 base64 이미지 데이터는 프롬프트에 넣을 수 없습니다."
    if "_todo" in txt.lower():
        return False, "비공개 내부 메모(_todo)가 포함되어 전송이 차단되었습니다."
    for nm in (forbidden_names or []):
        clean_nm = str(nm or "").strip()
        if len(clean_nm) >= 2 and clean_nm in txt:
            return False, "개인정보 보호: 연사·담당자 실명이 생성 설명에 포함되어 전송이 차단되었습니다."
    return True, ""


def detect_image_mime_and_clean(raw_bytes):
    """이미지 매직 바이트와 크기를 검증하고 JPEG EXIF 및 PNG 텍스트 메타데이터를 정제한다."""
    if not isinstance(raw_bytes, (bytes, bytearray)) or len(raw_bytes) < 16:
        raise ValueError("유효한 이미지 바이트가 아닙니다.")
    if len(raw_bytes) > MAX_MEDIA_DOWNLOAD_BYTES:
        raise ValueError("이미지 크기가 허용 한도(20 MiB)를 초과합니다.")
    data = bytes(raw_bytes)
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return _strip_png_text_chunks(data), "image/png", "png"
    if data.startswith(b"\xff\xd8\xff"):
        return PF.strip_jpeg_exif(data), "image/jpeg", "jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return data, "image/webp", "webp"
    raise ValueError("허용되지 않은 이미지 파일 형식입니다(PNG, JPEG, WebP만 허용).")


def _strip_png_text_chunks(png_bytes):
    """생성 이미지 메타데이터에 프롬프트나 식별 토큰이 남지 않도록 PNG tEXt/iTXt/zTXt/eXIf 청크를 제거한다."""
    import struct
    if not png_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return png_bytes
    out = bytearray(b"\x89PNG\r\n\x1a\n")
    pos = 8
    n = len(png_bytes)
    drop_tags = {b"tEXt", b"iTXt", b"zTXt", b"eXIf"}
    while pos + 8 <= n:
        length = struct.unpack(">I", png_bytes[pos:pos + 4])[0]
        tag = png_bytes[pos + 4:pos + 8]
        chunk_end = pos + 12 + length
        if chunk_end > n:
            return png_bytes
        if tag not in drop_tags:
            out.extend(png_bytes[pos:chunk_end])
        pos = chunk_end
        if tag == b"IEND":
            break
    return bytes(out)


def validate_safe_media_download_url(url_str, allow_custom_resolver=False):
    parsed = urllib.parse.urlparse(str(url_str or "").strip())
    if parsed.scheme != "https":
        raise ValueError("생성 결과 이미지는 https:// 주소에서만 내려받을 수 있습니다.")
    if parsed.username or parsed.password:
        raise ValueError("인증 정보가 포함된 미디어 URL은 허용되지 않습니다.")
    host = (parsed.hostname or "").lower()
    if not host:
        raise ValueError("미디어 URL 호스트가 비어 있습니다.")
    allowed_host = (host in ALLOWED_GATEWAY_HOSTS) or any(
        host == sfx.lstrip(".") or host.endswith(sfx) for sfx in ALLOWED_MEDIA_HOST_SUFFIXES
    )
    if not allowed_host:
        raise ValueError(f"승인되지 않은 외부 이미지 저장소 호스트({host})입니다.")
    if not allow_custom_resolver:
        try:
            infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise ValueError(f"이미지 저장소 호스트 주소를 확인할 수 없습니다: {exc}") from exc
        for info in infos:
            ip_obj = ipaddress.ip_address(info[4][0])
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
            ):
                raise ValueError("내부망·루프백 주소로의 이미지 다운로드는 차단됩니다.")
    return parsed.geturl()


def _default_http_transport(method, url, headers=None, json_body=None, timeout_s=45):
    req_headers = {
        "Accept": "application/json",
        "User-Agent": "conference-site-local-studio/2.0",
    }
    if headers:
        req_headers.update(headers)
    raw_data = None
    if json_body is not None:
        raw_data = json.dumps(json_body, ensure_ascii=False).encode("utf-8")
        req_headers["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(url, data=raw_data, headers=req_headers, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=timeout_s) as resp:
            status = resp.status
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            body_bytes = resp.read(MAX_MEDIA_DOWNLOAD_BYTES + 1024)
            return status, resp_headers, body_bytes
    except urllib.error.HTTPError as e:
        body_bytes = e.read(65536) if e.fp else b""
        resp_headers = {k.lower(): v for k, v in (e.headers.items() if e.headers else [])}
        return e.code, resp_headers, body_bytes


class _NoAuthRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        validate_safe_media_download_url(newurl)
        new_req = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new_req is not None:
            for h_name in list(new_req.headers.keys()) + list(new_req.unredirected_hdrs.keys()):
                if h_name.lower() in ("authorization", "x-api-key", "cookie"):
                    new_req.headers.pop(h_name, None)
                    new_req.unredirected_hdrs.pop(h_name, None)
        return new_req


def _default_media_downloader(url, timeout_s=30):
    safe_url = validate_safe_media_download_url(url)
    opener = urllib.request.build_opener(_NoAuthRedirectHandler())
    req = urllib.request.Request(
        safe_url,
        headers={"Accept": "image/png,image/webp,image/jpeg,image/*;q=0.8", "User-Agent": "conference-site-local-studio/2.0"},
        method="GET",
    )
    with opener.open(req, timeout=timeout_s) as resp:
        ctype = (resp.headers.get("Content-Type") or "").lower()
        if ctype and not (ctype.startswith("image/") or "octet-stream" in ctype):
            raise ValueError(f"이미지 파일이 아닌 응답 형식({ctype})이 반환되어 차단했습니다.")
        raw = resp.read(MAX_MEDIA_DOWNLOAD_BYTES + 1)
        if len(raw) > MAX_MEDIA_DOWNLOAD_BYTES:
            raise ValueError("다운로드 이미지가 20 MiB 한도를 초과합니다.")
        return raw


def pick_recommended_image_model(image_models):
    """Nano Banana 3 가 해당 계정의 FactChat 이미지 출력 목록에 실제로 있으면 우선 추천하고,
    없으면 실제 허용된 첫 이미지 모델을 반환한다(임의의 Google 모델 ID 재사용 금지)."""
    if not image_models:
        return ""
    for m in image_models:
        mid = str(m.get("id") or "").lower()
        if "nano-banana-3" in mid or "nanobanana-3" in mid or "nano_banana_3" in mid:
            return m["id"]
    for m in image_models:
        mid = str(m.get("id") or "").lower()
        if "nano-banana" in mid:
            return m["id"]
    return str(image_models[0].get("id") or "")


class FactChatRuntimeManager:
    """로컬 스튜디오 서버 내 FactChat 연결·검증·견적·생성 상태 관리자."""

    def __init__(
        self,
        per_call_credit_limit=DEFAULT_PER_CALL_CREDIT_LIMIT,
        session_credit_limit=DEFAULT_SESSION_CREDIT_LIMIT,
        transport_fn=None,
        media_download_fn=None,
        mock_png_builder=None,
        secret_store: SS_STORE.ProfileScopedSecretStore = None,
        allow_env_api_key: bool = False,
        auto_load_saved_key: bool = True,
    ):
        self._lock = threading.Lock()
        self._transport = transport_fn or _default_http_transport
        self._media_download = media_download_fn or _default_media_downloader
        self._mock_png_builder = mock_png_builder
        self.allow_env_api_key = bool(allow_env_api_key)

        if secret_store is None:
            profile = SS_STORE.StudioInstallationProfile(REPO_ROOT)
            secret_store = SS_STORE.ProfileScopedSecretStore(profile)
        self.secret_store = secret_store

        self.gateway_base = validate_gateway_base(os.environ.get("FACTCHAT_GATEWAY_BASE") or OFFICIAL_GATEWAY_BASES[0])
        raw_env_key = str(os.environ.get("FACTCHAT_API_KEY") or "").strip()
        self.env_key_ignored = bool(raw_env_key and not self.allow_env_api_key)

        loaded_key = ""
        loaded_source = ""
        load_err = ""
        if self.allow_env_api_key and raw_env_key:
            loaded_key = raw_env_key
            loaded_source = "developer_env"
        elif auto_load_saved_key and self.secret_store.available():
            val, err = self.secret_store.load()
            if val:
                loaded_key = val
                loaded_source = self.secret_store.backend.backend_id
            elif err:
                load_err = err

        self._api_key = loaded_key
        self.configured_source = loaded_source
        # 저장소나 개발자 환경변수에서 불러왔더라도 새 실행에서는 인증 성공을 자동 표시하지 않고 '설정됨·미검증'으로 시작! (§2A-3)
        self.state = "configured_unverified" if self._api_key else "disconnected"

        self.image_models = []
        self.llm_models = []
        self.recommended_model = ""
        self.credits_remaining = None
        self.credits_note = "확인 불가"
        self.last_error_ko = load_err
        self.save_warning_ko = ""
        self.last_checked_at = ""
        self.share_text_consent = False

        self.per_call_credit_limit = float(per_call_credit_limit)
        self.session_credit_limit = float(session_credit_limit)
        self.spent_credits = 0.0
        self.pending_settlement = None

        self.requests_by_id = {}
        self.stopped_ids = set()
        self.active_live_count = 0

    def has_key(self):
        with self._lock:
            return bool(self._api_key)

    def _reset_account_session_caches_locked(self):
        """새 키 연결 또는 연결 해제 시 이전 계정의 모델·잔액·누적 비용·진행 요청이 절대 섞이지 않게 초기화한다 (§2A-4)."""
        for rid, rec in list(self.requests_by_id.items()):
            if rec.get("status") == "in_flight":
                self.stopped_ids.add(rid)
                rec["status"] = "stopped"
        self.requests_by_id.clear()
        self.image_models = []
        self.llm_models = []
        self.recommended_model = ""
        self.credits_remaining = None
        self.credits_note = "확인 불가"
        self.spent_credits = 0.0
        self.pending_settlement = None
        self.last_checked_at = ""

    def public_snapshot(self):
        """절대 비밀키 원문이나 부분 문자열을 포함하지 않는 상태 요약만 반환한다."""
        store_info = self.secret_store.info()
        with self._lock:
            return {
                "configured": bool(self._api_key),
                "configured_source": self.configured_source if self._api_key else "",
                "state": self.state if self._api_key or self.state == "permission_or_quota_issue" else "disconnected",
                "gateway_base": self.gateway_base,
                "os_family": store_info.get("os_family", "other"),
                "keychain_supported": bool(store_info.get("available")),
                "secret_store_available": bool(store_info.get("available")),
                "secret_store_backend_id": store_info.get("backend_id", "memory_only"),
                "secret_store_label_ko": store_info.get("backend_label_ko", "이번 실행만 사용"),
                "secret_store_reason_ko": store_info.get("reason_ko", ""),
                "has_saved_os_key": bool(store_info.get("has_saved_key")),
                "legacy_macos_key_detected": bool(store_info.get("legacy_macos_key_detected")),
                "env_key_ignored": bool(self.env_key_ignored),
                "profile_id": store_info.get("profile_id", ""),
                "image_models": list(self.image_models),
                "recommended_model": self.recommended_model,
                "llm_model_count": len(self.llm_models),
                "credits_remaining": self.credits_remaining,
                "credits_note": self.credits_note,
                "per_call_credit_limit": round(self.per_call_credit_limit, 4),
                "session_credit_limit": round(self.session_credit_limit, 4),
                "spent_credits": round(self.spent_credits, 4),
                "pending_settlement": dict(self.pending_settlement) if self.pending_settlement else None,
                "last_error_ko": self.last_error_ko,
                "save_warning_ko": self.save_warning_ko,
                "last_checked_at": self.last_checked_at,
                "share_text_consent": bool(self.share_text_consent),
            }

    def connect_key(
        self,
        api_key,
        gateway_base="",
        persist_keychain=False,
        persist_os_store=None,
        share_text_consent=False,
        replace_mode=False,
        verify_on_replace=False,
    ):
        clean_key = validate_api_key_shape(api_key)
        clean_base = validate_gateway_base(gateway_base or self.gateway_base)
        want_persist = bool(persist_os_store) if persist_os_store is not None else bool(persist_keychain)

        # 키 교체(replace_mode) 시 새 키 확인 실패하면 기존 정상 키를 완벽히 보존한다 (§2A-3)
        with self._lock:
            prev_snapshot = {
                "api_key": self._api_key,
                "gateway_base": self.gateway_base,
                "configured_source": self.configured_source,
                "state": self.state,
                "image_models": list(self.image_models),
                "llm_models": list(self.llm_models),
                "recommended_model": self.recommended_model,
                "credits_remaining": self.credits_remaining,
                "credits_note": self.credits_note,
                "share_text_consent": self.share_text_consent,
            }

        if replace_mode and verify_on_replace and prev_snapshot["api_key"]:
            try:
                st_probe, _h, raw_probe = self._transport(
                    "GET", f"{clean_base}/models/", headers=self._auth_headers(clean_key), timeout_s=15
                )
            except Exception as exc:
                msg = redact_secret(f"새 키 연결 확인 중 네트워크 오류가 발생해 기존 키를 그대로 보존했습니다: {exc}", clean_key)
                raise ValueError(msg) from exc
            if st_probe != 200:
                obj_p = self._parse_json_safe(raw_probe)
                err_p = self._extract_gateway_error(st_probe, obj_p, raw_probe, clean_key)
                raise ValueError(f"새 키 검증 실패로 기존 정상 키를 그대로 보존했습니다 — {err_p}")

        saved_os = False
        save_warn = ""
        if want_persist:
            if self.secret_store.available():
                saved_os, save_err = self.secret_store.save(clean_key)
                if not saved_os:
                    save_warn = redact_secret(save_err or "비밀 저장소에 저장하지 못해 이번 실행 메모리에만 보관합니다.", clean_key)
            else:
                save_warn = "이 PC에서는 비밀 저장소를 사용할 수 없어 이번 실행 메모리에만 보관합니다."

        with self._lock:
            self._reset_account_session_caches_locked()
            self._api_key = clean_key
            self.gateway_base = clean_base
            self.configured_source = self.secret_store.backend.backend_id if saved_os else "session_memory"
            self.state = "configured_unverified"
            self.last_error_ko = ""
            self.save_warning_ko = save_warn
            self.share_text_consent = bool(share_text_consent)

        if replace_mode and verify_on_replace:
            self.verify_connection()
        return self.public_snapshot()

    def disconnect(self, clear_keychain=False, clear_os_store=None):
        """기본은 '이번 연결 끊기'(메모리·모델·한도·진행 요청만 정리, 저장된 키 보존)이다 (§2A-3).
        clear_os_store=True (또는 clear_keychain=True)일 때만 현재 프로필의 저장된 키까지 함께 삭제한다."""
        want_clear = bool(clear_os_store) if clear_os_store is not None else bool(clear_keychain)
        if want_clear:
            self.secret_store.delete()
        with self._lock:
            self._api_key = ""
            self.configured_source = ""
            self.state = "disconnected"
            self._reset_account_session_caches_locked()
            self.last_error_ko = ""
            self.save_warning_ko = ""
            self.share_text_consent = False
        return self.public_snapshot()

    def delete_saved_os_key(self, also_disconnect_memory=True):
        """'이 PC에서 저장한 키 삭제' — 현재 설치 프로필의 OS 저장 항목만 명시적으로 삭제하고 결과를 반환한다."""
        ok_del, msg_ko = self.secret_store.delete()
        with self._lock:
            if also_disconnect_memory or self.configured_source == self.secret_store.backend.backend_id:
                self._api_key = ""
                self.configured_source = ""
                self.state = "disconnected"
                self._reset_account_session_caches_locked()
                self.share_text_consent = False
            elif self._api_key:
                self.configured_source = "session_memory"
            self.save_warning_ko = ""
        return ok_del, msg_ko, self.public_snapshot()

    def reload_saved_os_key(self):
        """이번 연결을 끊은 뒤 이 PC에 저장된 키를 다시 현재 세션으로 불러온다(인증 전이므로 configured_unverified)."""
        if not self.secret_store.available():
            raise ValueError("이 PC에서는 운영체제 비밀 저장소를 사용할 수 없습니다.")
        val, err = self.secret_store.load()
        if not val:
            raise ValueError(err or "현재 프로필에 저장된 FactChat API 키가 없습니다.")
        with self._lock:
            self._reset_account_session_caches_locked()
            self._api_key = val
            self.configured_source = self.secret_store.backend.backend_id
            self.state = "configured_unverified"
            self.last_error_ko = ""
            self.save_warning_ko = ""
        return self.public_snapshot()

    def handle_legacy_macos_key(self, accept: bool):
        """기존 Mac 사용자의 전역 키체인 항목에 대한 명시적 이전 동의/거부 처리 (§2A-4)."""
        if not accept:
            self.secret_store.decline_legacy_macos_key()
            return self.public_snapshot(), "이전에 저장된 키를 사용하지 않고 새 프로필로 시작합니다(기존 키체인 항목은 삭제하지 않고 보존됨)."
        val, err = self.secret_store.migrate_legacy_macos_key_with_consent()
        if not val:
            raise ValueError(err or "이전 키체인 항목을 가져오지 못했습니다.")
        with self._lock:
            self._reset_account_session_caches_locked()
            self._api_key = val
            self.configured_source = self.secret_store.backend.backend_id
            self.state = "configured_unverified"
            self.last_error_ko = ""
            self.save_warning_ko = ""
        return self.public_snapshot(), "이전에 저장한 키를 현재 프로필로 연결했습니다(상태: 설정됨·미검증). 이어서 [연결 확인]을 눌러 주세요."

    def clear_pending_settlement(self, revert_reserved=False):
        with self._lock:
            if self.pending_settlement and revert_reserved:
                reserved = float(self.pending_settlement.get("reserved_credits") or 0.0)
                self.spent_credits = max(0.0, round(self.spent_credits - reserved, 4))
            self.pending_settlement = None
        return self.public_snapshot()

    def _auth_headers(self, key_val):
        return {"Authorization": f"Bearer {key_val}"}

    def _parse_json_safe(self, raw_bytes):
        try:
            return json.loads((raw_bytes or b"").decode("utf-8", errors="replace"))
        except Exception:
            return None

    def _extract_gateway_error(self, status, body_obj, raw_bytes, key_val):
        detail = ""
        if isinstance(body_obj, dict):
            err = body_obj.get("error") or body_obj.get("detail") or body_obj.get("message")
            if isinstance(err, dict):
                detail = str(err.get("message") or err.get("detail") or err)
            elif err:
                detail = str(err)
        if not detail and raw_bytes:
            detail = raw_bytes.decode("utf-8", errors="replace")[:220]
        detail = redact_secret(detail, key_val)

        if status == 401:
            return "인증 실패(401): 키가 잘못되었거나 만료·비활성(Inactive/Expired) 상태입니다. 스누챗 API Gateway에서 키 상태를 확인하거나 새 키로 교체해 주세요."
        if status == 403:
            return f"권한 확인 필요(403): 현재 조직·그룹에서 해당 기능/모델이 허용되지 않았거나 IP 접근 제한이 있습니다. ({detail or '기관 담당자에게 API Gateway 및 이미지 모델 권한을 문의하세요'})"
        if status == 404:
            return f"경로 또는 모델을 찾을 수 없습니다(404): 계정에 허용된 모델 목록을 다시 불러와 선택해 주세요. ({detail})"
        if status == 429:
            return "요청 한도 또는 크레딧 잔액 부족(429): 스누챗 사용 내역과 잔여 크레딧을 확인한 뒤 다시 시도해 주세요."
        return f"FactChat 게이트웨이 오류(HTTP {status}): {detail or '응답을 처리하지 못했습니다.'}"

    def verify_connection(self):
        """무료 엔드포인트(GET /models/, GET /credits/)만으로 인증·이미지 모델 권한·잔액을 확인한다(크레딧 차감 0)."""
        with self._lock:
            key_val = self._api_key
            base = self.gateway_base
        if not key_val:
            raise ValueError("연결된 FactChat API 키가 없습니다. 먼저 상단 [서울대 FactChat API 키 연결]에서 키를 입력해 주세요.")

        try:
            st_all, _h1, raw_all = self._transport("GET", f"{base}/models/", headers=self._auth_headers(key_val), timeout_s=20)
        except Exception as exc:
            msg = redact_secret(f"게이트웨이 연결 실패: {exc}", key_val)
            with self._lock:
                self.last_error_ko = msg
                self.last_checked_at = _utc_iso()
            raise RuntimeError(msg) from exc

        obj_all = self._parse_json_safe(raw_all)
        if st_all != 200 or not isinstance(obj_all, (dict, list)):
            err_ko = self._extract_gateway_error(st_all, obj_all, raw_all, key_val)
            with self._lock:
                if st_all in (401, 403, 402, 429):
                    self.state = "permission_or_quota_issue"
                self.last_error_ko = err_ko
                self.last_checked_at = _utc_iso()
            return self.public_snapshot(), err_ko

        entries = obj_all if isinstance(obj_all, list) else (obj_all.get("data") or obj_all.get("models") or [])
        img_catalog_checked = any(isinstance(it, dict) and str(it.get("type") or "").strip() for it in entries)
        try:
            st_img, _h2, raw_img = self._transport(
                "GET", f"{base}/models/?type=image", headers=self._auth_headers(key_val), timeout_s=15
            )
            obj_img = self._parse_json_safe(raw_img)
            if st_img == 200 and isinstance(obj_img, (dict, list)):
                img_catalog_checked = True
                extra = obj_img if isinstance(obj_img, list) else (obj_img.get("data") or [])
                entries = list(entries) + list(extra)
        except Exception:
            pass

        seen_ids = set()
        img_models = []
        llm_models = []
        for item in entries:
            if not isinstance(item, dict) or not item.get("id"):
                continue
            mid = str(item["id"]).strip()
            if mid in seen_ids:
                continue
            seen_ids.add(mid)
            mtype = str(item.get("type") or "").strip().lower()
            rec = {
                "id": mid,
                "owned_by": str(item.get("owned_by") or ""),
                "type": mtype or "llm",
            }
            if mtype == "image":
                img_models.append(rec)
            elif mtype in ("", "llm"):
                llm_models.append(rec)

        credits_rem = None
        credits_note = "확인 불가"
        quota_exhausted = False
        try:
            st_cr, _hc, raw_cr = self._transport("GET", f"{base}/credits/", headers=self._auth_headers(key_val), timeout_s=15)
            obj_cr = self._parse_json_safe(raw_cr)
            if st_cr == 200 and isinstance(obj_cr, dict):
                tot = obj_cr.get("total") if isinstance(obj_cr.get("total"), dict) else {}
                rem = tot.get("remaining")
                if isinstance(rem, (int, float)):
                    credits_rem = round(float(rem), 4)
                    credits_note = f"{credits_rem:,.2f} cr"
                    if credits_rem <= 0:
                        quota_exhausted = True
        except Exception:
            credits_rem = None
            credits_note = "확인 불가"

        rec_model = pick_recommended_image_model(img_models)
        checked_at = _utc_iso()

        with self._lock:
            self.image_models = img_models
            self.llm_models = llm_models
            self.recommended_model = rec_model
            self.credits_remaining = credits_rem
            self.credits_note = credits_note
            self.last_checked_at = checked_at

            if quota_exhausted:
                self.state = "permission_or_quota_issue"
                self.last_error_ko = "인증은 확인되었으나 계정의 잔여 크레딧이 0 cr 이하입니다. 크레딧 배정·충전 상태를 확인해 주세요."
                msg_ko = self.last_error_ko
            elif img_models:
                if self.state != "generation_succeeded":
                    self.state = "image_supported"
                self.last_error_ko = ""
                msg_ko = (
                    f"무료 연결 확인 완료(0 cr): 허용된 이미지 생성 모델 {len(img_models)}개 확인 "
                    f"(추천 모델: {rec_model} · 잔액: {credits_note})"
                )
            elif not img_catalog_checked:
                self.state = "auth_verified"
                self.last_error_ko = ""
                msg_ko = (
                    f"키 인증이 확인되었습니다(모델 {len(llm_models)}개 조회 · 잔액: {credits_note}). "
                    "다만 무료 목록에서 이미지 출력 모델 구분값이 확인되지 않아 시험 차감 없이 '인증 확인' 상태만 유지합니다."
                )
            else:
                self.state = "permission_or_quota_issue"
                self.last_error_ko = (
                    f"키 인증은 성공(텍스트 모델 {len(llm_models)}개 확인)했으나 현재 계정에 허용된 이미지 생성(type=image) 모델이 없습니다. "
                    "스누챗 담당 부서에 이미지 모델 API 허용 여부를 확인하거나, 스누챗 웹에서 직접 만든 이미지를 가져와 사용하세요."
                )
                msg_ko = self.last_error_ko

        return self.public_snapshot(), msg_ko

    def estimate_credits(self, model_id, number_of_images=1, aspect_ratio="", image_size="", quality="", mode="live"):
        """POST /v1/gateway/estimate/ 로 생성 전 예상 차감 크레딧을 무료 조회한다(차감·예약 0)."""
        num = max(1, min(4, int(number_of_images or 1)))
        if mode != "live":
            return {
                "ok": True,
                "is_mock": True,
                "model": model_id or "factchat-mock-image",
                "credits": 0.0,
                "exact": True,
                "bound": "exact",
                "unit": "cr",
                "display_ko": "0 cr (모의 시험 · 실제 차감 없음)",
                "can_query": True,
            }

        with self._lock:
            key_val = self._api_key
            base = self.gateway_base
        if not key_val:
            return {
                "ok": False,
                "credits": None,
                "unit": "cr",
                "can_query": False,
                "display_ko": "확인 불가 (키 미연결)",
            }
        if not model_id:
            return {
                "ok": False,
                "credits": None,
                "unit": "cr",
                "can_query": False,
                "display_ko": "확인 불가 (이미지 모델 미선택)",
            }

        payload = {"kind": "image", "model": str(model_id).strip(), "number_of_images": num}
        if aspect_ratio:
            payload["aspect_ratio"] = str(aspect_ratio).strip()
        if image_size:
            payload["image_size"] = str(image_size).strip()
        if quality:
            payload["quality"] = str(quality).strip()

        try:
            st, _h, raw = self._transport(
                "POST", f"{base}/estimate/", headers=self._auth_headers(key_val), json_body=payload, timeout_s=15
            )
            obj = self._parse_json_safe(raw)
            if st == 200 and isinstance(obj, dict) and isinstance(obj.get("credits"), (int, float)):
                cr = round(float(obj["credits"]), 4)
                bound = str(obj.get("bound") or ("exact" if obj.get("exact") else "approximate"))
                bound_ko = {
                    "exact": "정확한 차감 예정",
                    "minimum": "최소 차감(생성 토큰에 따라 증가 가능)",
                    "maximum": "최대 차감 이하",
                    "approximate": "예상치(실제와 차이 가능)",
                }.get(bound, "예상치")
                return {
                    "ok": True,
                    "is_mock": False,
                    "model": str(model_id),
                    "credits": cr,
                    "exact": bool(obj.get("exact")),
                    "bound": bound,
                    "unit": "cr",
                    "can_query": True,
                    "display_ko": f"{cr:,.4f} cr ({bound_ko})",
                }
        except Exception:
            pass

        return {
            "ok": True,
            "is_mock": False,
            "model": str(model_id),
            "credits": None,
            "exact": False,
            "bound": "unknown",
            "unit": "cr",
            "can_query": False,
            "display_ko": "확인 불가 (계정 단가 미등록 또는 사전 견적 미지원 — 상한 확인 후 승인 시에만 호출)",
        }

    def stop_result_application(self, request_id):
        """공급자가 원격 작업 취소를 지원하지 않으므로 로컬에서 '결과 반영 중지'로 기록하고 비용 유의사항을 알린다."""
        rid = str(request_id or "").strip()
        with self._lock:
            if rid:
                self.stopped_ids.add(rid)
                rec = self.requests_by_id.get(rid)
                if rec and rec.get("status") == "in_flight":
                    rec["status"] = "stopped"
        return {
            "ok": True,
            "request_id": rid,
            "stopped": True,
            "label_ko": "결과 반영 중지",
            "cost_warning_ko": "결과 반영을 중지했습니다. FactChat 게이트웨이는 이미 접수된 생성 작업의 원격 취소를 지원하지 않으므로 이미 처리된 크레딧이 차감될 수 있습니다.",
        }

    def _extract_image_bytes_from_gateway_obj(self, obj):
        candidates = []
        if isinstance(obj, dict):
            for list_key in ("data", "images", "files", "output", "results"):
                val = obj.get(list_key)
                if isinstance(val, list):
                    candidates.extend(val)
            if obj.get("b64_json") or obj.get("data_base64") or obj.get("image_b64") or obj.get("url"):
                candidates.append(obj)

        for item in candidates:
            if isinstance(item, str):
                if item.startswith("data:image/") and ";base64," in item:
                    raw = base64.b64decode(item.split(";base64,", 1)[1])
                    return detect_image_mime_and_clean(raw)
                if item.startswith("https://"):
                    raw = self._media_download(item)
                    return detect_image_mime_and_clean(raw)
            elif isinstance(item, dict):
                b64_str = item.get("b64_json") or item.get("data_base64") or item.get("image_b64") or ""
                if isinstance(b64_str, str) and b64_str.strip():
                    s = b64_str.strip()
                    if s.startswith("data:image/") and ";base64," in s:
                        s = s.split(";base64,", 1)[1]
                    raw = base64.b64decode(s)
                    return detect_image_mime_and_clean(raw)
                u_str = item.get("url") or item.get("image_url") or item.get("download_url") or ""
                if isinstance(u_str, dict):
                    u_str = u_str.get("url") or ""
                if isinstance(u_str, str) and u_str.strip():
                    s = u_str.strip()
                    if s.startswith("data:image/") and ";base64," in s:
                        raw = base64.b64decode(s.split(";base64,", 1)[1])
                        return detect_image_mime_and_clean(raw)
                    raw = self._media_download(s)
                    return detect_image_mime_and_clean(raw)
        raise ValueError("게이트웨이 응답에서 이미지 데이터를 찾지 못했습니다.")

    def _extract_charged_credits(self, obj, resp_headers):
        if isinstance(obj, dict):
            if isinstance(obj.get("credits_charged"), (int, float)):
                return round(float(obj["credits_charged"]), 4)
            billing = obj.get("billing")
            if isinstance(billing, dict) and isinstance(billing.get("deducted_credit"), (int, float)):
                return round(float(billing["deducted_credit"]), 4)
            if isinstance(obj.get("credits"), (int, float)):
                return round(float(obj["credits"]), 4)
        hdr_val = (resp_headers or {}).get("x-credits-charged")
        if hdr_val is not None:
            try:
                return round(float(hdr_val), 4)
            except ValueError:
                pass
        return None

    def generate_image(self, body, forbidden_names=None):
        """FactChat 이미지 1장 생성(또는 규격 일치 모의 시험)을 수행한다."""
        req_id = str(body.get("request_id") or "").strip()
        if not req_id or len(req_id) > 96:
            return 400, {"ok": False, "error": "유효한 요청 식별자(request_id)가 필요합니다."}

        mode = str(body.get("mode") or "mock_success").strip()
        event_slug = str(body.get("event_slug") or "").strip()
        prompt = str(body.get("prompt") or "").strip()
        direction_id = str(body.get("direction_id") or "engraved-plate").strip()
        aspect_ratio = str(body.get("aspect_ratio") or "16:9").strip()
        image_size = str(body.get("image_size") or "").strip()
        quality = str(body.get("quality") or "").strip()
        requested_model = str(body.get("model") or "").strip()
        delay_ms = max(0, min(8000, int(body.get("delay_ms") or 0)))

        if any(k in body for k in ("image_bytes", "reference_image", "input_images", "speakers", "contacts")):
            return 400, {"ok": False, "error": "개인정보 보호: 연사 명단·연락처·갤러리/업로드 원본 이미지는 전송할 수 없습니다."}

        safe_ok, safe_reason = inspect_prompt_safety(prompt, forbidden_names=forbidden_names)
        if not safe_ok:
            return 400, {"ok": False, "error": safe_reason}

        with self._lock:
            existing = self.requests_by_id.get(req_id)
            if existing:
                if existing["status"] == "done":
                    dup = dict(existing["response"])
                    dup["deduplicated"] = True
                    dup["credits_charged"] = 0.0
                    return 200, dup
                if existing["status"] == "in_flight":
                    return 409, {
                        "ok": False,
                        "deduplicated": True,
                        "error": "동일한 생성 요청이 이미 처리 중입니다(중복 차감 차단).",
                    }

            if mode == "live":
                if self.pending_settlement:
                    return 409, {
                        "ok": False,
                        "code": "PENDING_SETTLEMENT",
                        "error": (
                            f"이전 요청({self.pending_settlement.get('reason')})의 크레딧 정산 여부가 확인되지 않아 자동 재요청이 잠겨 있습니다. "
                            "스누챗 사용 내역에서 실제 차감 여부를 확인한 뒤 잠금을 해제해 주세요."
                        ),
                        "factchat": None,
                    }
                if self.active_live_count >= 1:
                    return 429, {"ok": False, "error": "이미 진행 중인 FactChat 생성 요청이 있습니다. 완료 후 다시 시도해 주세요."}
                if not self._api_key:
                    return 503, {"ok": False, "code": "NO_FACTCHAT_KEY", "error": "로컬 서버에 연결된 FactChat API 키가 없습니다. 상단 [서울대 FactChat API 키 연결]을 먼저 진행해 주세요."}
                if not bool(body.get("user_confirmed_cost")):
                    return 400, {"ok": False, "error": "크레딧 사용 및 공개 주제 전송 범위에 대한 사용자 확인 체크가 필요합니다."}

                allowed_ids = [m["id"] for m in self.image_models]
                if not allowed_ids:
                    return 403, {
                        "ok": False,
                        "code": "IMAGE_MODEL_UNVERIFIED",
                        "error": "먼저 [연결 확인(0 크레딧)]으로 현재 계정에 허용된 이미지 생성 모델을 확인해 주세요(임의 모델 ID 호출 금지).",
                    }
                if requested_model and requested_model not in allowed_ids:
                    return 400, {
                        "ok": False,
                        "code": "MODEL_NOT_ALLOWED",
                        "error": f"선택한 모델({requested_model})은 현재 계정의 허용 이미지 모델 목록에 없습니다.",
                    }
                use_model = requested_model or self.recommended_model or allowed_ids[0]
            else:
                use_model = requested_model or self.recommended_model or "factchat-mock-image"

            key_val = self._api_key
            base = self.gateway_base
            self.requests_by_id[req_id] = {"status": "in_flight", "event_slug": event_slug, "started_at": time.time()}
            if mode == "live":
                self.active_live_count += 1

        try:
            if mode in ("mock_delay", "mock_async_poll") or delay_ms > 0:
                wait_s = max(delay_ms / 1000.0, 0.9 if mode in ("mock_delay", "mock_async_poll") else 0.0)
                end_t = time.time() + wait_s
                while time.time() < end_t:
                    if req_id in self.stopped_ids:
                        return 499, {
                            "ok": False,
                            "stopped": True,
                            "label_ko": "결과 반영 중지",
                            "error": "사용자가 결과 반영 중지를 선택해 후보 반영을 멈췄습니다.",
                        }
                    time.sleep(0.05)

            if mode == "mock_auth_401":
                with self._lock:
                    self.requests_by_id[req_id]["status"] = "error"
                    self.state = "permission_or_quota_issue"
                    self.last_error_ko = "[모의 시험 401] 만료되었거나 잘못된 FactChat 키입니다. 스누챗 API Gateway에서 키 상태를 확인해 주세요."
                return 401, {"ok": False, "is_mock": True, "error": self.last_error_ko, "factchat": self.public_snapshot()}

            if mode == "mock_no_image_perm_403":
                with self._lock:
                    self.requests_by_id[req_id]["status"] = "error"
                    self.state = "permission_or_quota_issue"
                    self.last_error_ko = "[모의 시험 403] 인증은 성공했으나 이 그룹에 이미지 생성 모델 권한이 허용되지 않았습니다."
                return 403, {"ok": False, "is_mock": True, "error": self.last_error_ko, "factchat": self.public_snapshot()}

            if mode == "mock_quota_429":
                with self._lock:
                    self.requests_by_id[req_id]["status"] = "error"
                    self.state = "permission_or_quota_issue"
                    self.last_error_ko = "[모의 시험 429] 잔여 크레딧 부족 또는 분당 요청 한도 초과입니다."
                return 429, {"ok": False, "is_mock": True, "error": self.last_error_ko, "factchat": self.public_snapshot()}

            if mode == "mock_ambiguous_timeout":
                with self._lock:
                    self.requests_by_id[req_id]["status"] = "error"
                    self.pending_settlement = {
                        "request_id": req_id,
                        "model": use_model,
                        "reserved_credits": 0.0,
                        "reason": "모의 응답 지연·정산 미확인(자동 재시도 차단됨)",
                        "at": _utc_iso(),
                    }
                return 504, {
                    "ok": False,
                    "is_mock": True,
                    "code": "AMBIGUOUS_SETTLEMENT",
                    "error": "[모의 정산 미확인] 응답 시간 초과로 과금 여부를 확정할 수 없어 자동 재시도를 차단했습니다.",
                    "factchat": self.public_snapshot(),
                }

            if mode == "mock_error":
                with self._lock:
                    self.requests_by_id[req_id]["status"] = "error"
                return 502, {
                    "ok": False,
                    "is_mock": True,
                    "error": "[모의 실패 시험] FactChat 게이트웨이 일시 오류(502) — 현재 행사 원고와 직전 표지는 그대로 유지됩니다.",
                    "factchat": self.public_snapshot(),
                }

            if mode in ("mock_success", "mock_delay", "mock_duplicate", "mock_async_poll"):
                raw_png = self._mock_png_builder(1280, 720, seed_text=f"factchat:{prompt}", direction_id=direction_id)
                clean_bytes, mime, _ext = detect_image_mime_and_clean(raw_png)
                now_iso = _utc_iso()
                resp = {
                    "ok": True,
                    "provider": "factchat",
                    "request_id": req_id,
                    "event_slug": event_slug,
                    "model": use_model,
                    "is_mock": True,
                    "deduplicated": False,
                    "aspect_ratio": aspect_ratio,
                    "image_size": image_size or "1280x720",
                    "direction_id": direction_id,
                    "unit": "cr",
                    "credits_charged": 0.0,
                    "created_at": now_iso,
                    "mime": mime,
                    "image_b64": base64.b64encode(clean_bytes).decode("ascii"),
                    "provenance_ko": f"서울대 FactChat 규격 모의 시안 (0 cr · 실제 외부 호출 아님 · {now_iso})",
                    "factchat": self.public_snapshot(),
                }
                with self._lock:
                    self.requests_by_id[req_id] = {"status": "done", "event_slug": event_slug, "response": resp}
                return 200, resp

            est = self.estimate_credits(
                use_model,
                number_of_images=1,
                aspect_ratio=aspect_ratio,
                image_size=image_size,
                quality=quality,
                mode="live",
            )
            est_cr = est.get("credits")
            if isinstance(est_cr, (int, float)):
                if est_cr > self.per_call_credit_limit:
                    return 402, {
                        "ok": False,
                        "code": "PER_CALL_LIMIT_EXCEEDED",
                        "error": f"예상 차감 크레딧({est_cr:.4f} cr)이 1회 상한({self.per_call_credit_limit:.2f} cr)을 초과합니다.",
                        "factchat": self.public_snapshot(),
                    }
                if self.spent_credits + est_cr > self.session_credit_limit:
                    return 402, {
                        "ok": False,
                        "code": "SESSION_LIMIT_EXCEEDED",
                        "error": f"누적 사용({self.spent_credits:.4f} cr) + 예상({est_cr:.4f} cr)이 세션 한도({self.session_credit_limit:.2f} cr)를 초과합니다.",
                        "factchat": self.public_snapshot(),
                    }
            elif not bool(body.get("user_confirmed_unknown_quote")):
                return 400, {
                    "ok": False,
                    "code": "QUOTE_UNKNOWN_CONFIRM_REQUIRED",
                    "error": "사전 예상 크레딧 조회가 불가(확인 불가)한 모델입니다. 기관 크레딧 정책과 1회 호출 동의를 먼저 확인해 주세요.",
                    "factchat": self.public_snapshot(),
                }

            gen_payload = {
                "model": use_model,
                "prompt": prompt,
                "number_of_images": 1,
            }
            if aspect_ratio:
                gen_payload["aspect_ratio"] = aspect_ratio
            if image_size:
                gen_payload["image_size"] = image_size
            if quality:
                gen_payload["quality"] = quality

            try:
                st, resp_headers, raw = self._transport(
                    "POST",
                    f"{base}/images/generate/",
                    headers=self._auth_headers(key_val),
                    json_body=gen_payload,
                    timeout_s=90,
                )
            except Exception as exc:
                err_txt = redact_secret(str(exc), key_val)
                with self._lock:
                    self.requests_by_id[req_id]["status"] = "error"
                    self.pending_settlement = {
                        "request_id": req_id,
                        "model": use_model,
                        "reserved_credits": float(est_cr or 0.0),
                        "reason": f"네트워크/시간 초과({err_txt})",
                        "at": _utc_iso(),
                    }
                return 504, {
                    "ok": False,
                    "code": "AMBIGUOUS_SETTLEMENT",
                    "error": f"응답 수신 중 연결이 중단되어 정산 미확인 잠금으로 전환했습니다(자동 재시도 금지): {err_txt}",
                    "factchat": self.public_snapshot(),
                }

            obj = self._parse_json_safe(raw)
            if st not in (200, 201, 202) or not isinstance(obj, dict):
                err_ko = self._extract_gateway_error(st, obj, raw, key_val)
                with self._lock:
                    self.requests_by_id[req_id]["status"] = "error"
                    if st in (401, 402, 403, 429):
                        self.state = "permission_or_quota_issue"
                        self.last_error_ko = err_ko
                    elif st >= 500:
                        self.pending_settlement = {
                            "request_id": req_id,
                            "model": use_model,
                            "reserved_credits": float(est_cr or 0.0),
                            "reason": f"게이트웨이 {st} 오류(차감 여부 확인 필요)",
                            "at": _utc_iso(),
                        }
                return (st if 400 <= st < 600 else 502), {"ok": False, "error": err_ko, "factchat": self.public_snapshot()}

            op_id = str(obj.get("operation_id") or "").strip()
            if op_id and not any(k in obj for k in ("data", "images", "b64_json", "url")):
                poll_deadline = time.time() + 110.0
                while time.time() < poll_deadline:
                    if req_id in self.stopped_ids:
                        return 499, {
                            "ok": False,
                            "stopped": True,
                            "label_ko": "결과 반영 중지",
                            "error": "사용자가 결과 반영 중지를 선택해 폴링을 멈췄습니다(이미 접수된 작업은 과금될 수 있음).",
                            "factchat": self.public_snapshot(),
                        }
                    time.sleep(1.2)
                    q_model = urllib.parse.quote(use_model, safe="")
                    q_op = urllib.parse.quote(op_id, safe="")
                    pst, resp_headers, praw = self._transport(
                        "GET",
                        f"{base}/images/generate/{q_op}/?model={q_model}",
                        headers=self._auth_headers(key_val),
                        timeout_s=25,
                    )
                    pobj = self._parse_json_safe(praw)
                    if pst != 200 or not isinstance(pobj, dict):
                        err_ko = self._extract_gateway_error(pst, pobj, praw, key_val)
                        return 502, {"ok": False, "error": err_ko, "factchat": self.public_snapshot()}
                    pstatus = str(pobj.get("status") or "").lower()
                    if pstatus in ("failed", "error", "canceled", "cancelled"):
                        return 502, {
                            "ok": False,
                            "error": redact_secret(f"비동기 이미지 생성 실패: {pobj.get('error') or pstatus}", key_val),
                            "factchat": self.public_snapshot(),
                        }
                    if pstatus in ("succeeded", "completed", "done") or any(k in pobj for k in ("data", "images", "b64_json", "url")):
                        obj = pobj
                        break
                else:
                    with self._lock:
                        self.pending_settlement = {
                            "request_id": req_id,
                            "model": use_model,
                            "reserved_credits": float(est_cr or 0.0),
                            "reason": "비동기 작업 대기 시간 초과(스누챗 내역 확인 필요)",
                            "at": _utc_iso(),
                        }
                    return 504, {
                        "ok": False,
                        "code": "AMBIGUOUS_SETTLEMENT",
                        "error": "이미지 생성 대기 시간이 초과되어 정산 미확인 상태로 잠갔습니다.",
                        "factchat": self.public_snapshot(),
                    }

            if req_id in self.stopped_ids:
                return 499, {
                    "ok": False,
                    "stopped": True,
                    "label_ko": "결과 반영 중지",
                    "error": "사용자가 결과 반영 중지를 선택해 도착한 응답을 현재 화면에 적용하지 않았습니다.",
                    "factchat": self.public_snapshot(),
                }

            # 교체된 키의 늦은 응답이 새 계정 상태를 덮어쓰지 않도록 현재 활성 키와 일치 확인
            with self._lock:
                still_same_key = (self._api_key == key_val and bool(key_val))
            if not still_same_key:
                return 499, {
                    "ok": False,
                    "stopped": True,
                    "label_ko": "결과 반영 중지",
                    "error": "요청 도중 키 연결이 해제되거나 다른 키로 교체되어 이전 계정의 응답을 폐기했습니다.",
                    "factchat": self.public_snapshot(),
                }

            clean_bytes, mime, _ext = self._extract_image_bytes_from_gateway_obj(obj)
            charged = self._extract_charged_credits(obj, resp_headers)
            now_iso = _utc_iso()

            with self._lock:
                self.state = "generation_succeeded"
                self.last_error_ko = ""
                if isinstance(charged, (int, float)):
                    self.spent_credits = round(self.spent_credits + charged, 4)
                    if isinstance(self.credits_remaining, (int, float)):
                        self.credits_remaining = max(0.0, round(self.credits_remaining - charged, 4))
                        self.credits_note = f"{self.credits_remaining:,.2f} cr"

            snap = self.public_snapshot()
            charge_txt = f"{charged:,.4f} cr 차감" if isinstance(charged, (int, float)) else "차감량 확인 불가"
            resp = {
                "ok": True,
                "provider": "factchat",
                "request_id": req_id,
                "event_slug": event_slug,
                "model": use_model,
                "is_mock": False,
                "deduplicated": False,
                "aspect_ratio": aspect_ratio,
                "image_size": image_size,
                "direction_id": direction_id,
                "unit": "cr",
                "credits_charged": charged,
                "credits_charged_note": charge_txt,
                "created_at": now_iso,
                "mime": mime,
                "image_b64": base64.b64encode(clean_bytes).decode("ascii"),
                "provenance_ko": f"서울대 FactChat 생성 ({use_model} · {charge_txt} · {now_iso} · 공개 승인 전 후보)",
                "factchat": snap,
            }
            with self._lock:
                self.requests_by_id[req_id] = {"status": "done", "event_slug": event_slug, "response": resp}
            return 200, resp
        finally:
            if mode == "live":
                with self._lock:
                    self.active_live_count = max(0, self.active_live_count - 1)
