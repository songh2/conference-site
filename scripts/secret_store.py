#!/usr/bin/env python3
"""운영체제별 비밀 저장소 공통 어댑터 및 설치 프로필·포크 격리 관리자 (로컬 서버 전용).

설계 및 보안 경계 (§2A):
1. 이 모듈은 오직 로컬 루프백 서버(scripts/studio_server.py, scripts/factchat_adapter.py)에서만 사용하며,
   Pyodide 정적 웹 매니페스트(web/manifest.json)나 공개/인계 ZIP 에 절대 포함하지 않는다.
2. 지원 백엔드:
   - macOS: 로그인 키체인 (`/usr/bin/security -i` 표준입력 전달, 명령행 인자 비노출, iCloud 동기화 미요청)
   - Windows: Windows 자격 증명 관리자 일반 자격 증명 (`Advapi32.dll` `CredWriteW`/`CredReadW`/`CredDeleteW`,
     `CRED_TYPE_GENERIC=1`, `CRED_PERSIST_LOCAL_MACHINE=2` 현재 사용자·현재 PC 한정, 로밍 금지, UTF-16LE 한글 지원)
   - Linux: 실제 응답이 검증된 데스크톱 Secret Service (`secret-tool` + 활성 D-Bus 세션, 또는
     `keyring.backends.SecretService.Keyring` 초기화·잠금 해제 검증 완료 시에만 활성화; 평문·파일·무효 백엔드 전면 거부)
   - 미지원/잠금/정적 환경: 영구 저장 비활성화 (`available=False`), 평문 파일 대체 저장 0건, 세션 메모리만 허용.
3. 설치 프로필 격리:
   - 사용자별 비공개 앱 데이터 경로(macOS `~/Library/Application Support/ConferenceSiteStudio`,
     Windows `%LOCALAPPDATA%\\ConferenceSiteStudio`, Linux `$XDG_CONFIG_HOME/conference-site-studio`) 아래에
     설치 폴더 경로 해시별 고유 `profile_id`(`prof_...`)를 최초 실행 시 로컬 발급한다(권한 0700/0600).
   - 새 포크나 다른 폴더의 복사본은 새 `profile_id`로 시작하며, 기존 원본이나 다른 포크의 저장 키를 자동 조회하지 않는다.
   - 기존 macOS 전역 고정 서비스명(`conference-site-studio-factchat`) 항목은 자동 로드하지 않고 존재 여부만 비파괴 점검하여,
     사용자가 명시적으로 '이전에 저장한 키 연결'에 동의한 경우에만 현재 프로필로 복사한다(원본 무단 삭제 금지).
"""
import ctypes
from ctypes import wintypes
import getpass
import hashlib
import json
import os
import re
import secrets
import shutil
import stat
import subprocess
import sys
from pathlib import Path

APP_DIR_NAME = "ConferenceSiteStudio"
LEGACY_MACOS_SERVICE = "conference-site-studio-factchat"
LEGACY_MACOS_ACCOUNT = "factchat-gateway-api-key"

GITHUB_REMOTE_RE = re.compile(
    r"(?:github\.com[:/])([A-Za-z0-9](?:[A-Za-z0-9\-]{0,37}[A-Za-z0-9])?)/([A-Za-z0-9._\-]+?)(?:\.git)?/?$",
    re.I,
)


def detect_os_family(platform_str=None):
    plat = (platform_str or sys.platform).lower()
    if plat == "darwin":
        return "macos"
    if plat in ("win32", "cygwin", "msys") or os.name == "nt":
        return "windows"
    if plat.startswith("linux"):
        return "linux"
    return "other"


def current_os_username():
    for env_k in ("USER", "USERNAME", "LOGNAME"):
        val = str(os.environ.get(env_k) or "").strip()
        if val:
            return val
    try:
        return getpass.getuser() or "localuser"
    except Exception:
        return "localuser"


def default_user_appdata_root(os_family=None):
    fam = os_family or detect_os_family()
    override = str(os.environ.get("CONF_STUDIO_PROFILE_DIR") or "").strip()
    if override:
        return Path(override).expanduser().resolve()
    home = Path.home()
    if fam == "windows":
        local_app = str(os.environ.get("LOCALAPPDATA") or "").strip()
        base = Path(local_app) if local_app else (home / "AppData" / "Local")
        return (base / APP_DIR_NAME).resolve()
    if fam == "macos":
        return (home / "Library" / "Application Support" / APP_DIR_NAME).resolve()
    xdg = str(os.environ.get("XDG_CONFIG_HOME") or "").strip()
    base = Path(xdg) if xdg else (home / ".config")
    return (base / "conference-site-studio").resolve()


def _ensure_private_dir(path_obj: Path):
    path_obj.mkdir(parents=True, exist_ok=True)
    if os.name != "nt":
        try:
            st = path_obj.stat()
            if hasattr(os, "getuid") and st.st_uid != os.getuid():
                raise PermissionError(f"프로필 디렉터리 소유자 불일치: {path_obj}")
            os.chmod(path_obj, 0o700)
        except OSError as exc:
            raise PermissionError(f"비공개 프로필 폴더 권한 설정 실패: {exc}") from exc
    return path_obj


def _write_private_json(file_path: Path, obj: dict):
    _ensure_private_dir(file_path.parent)
    tmp_path = file_path.with_suffix(f".tmp.{os.getpid()}.{secrets.token_hex(4)}")
    raw = (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    if os.name != "nt":
        fd = os.open(str(tmp_path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        try:
            os.write(fd, raw)
        finally:
            os.close(fd)
    else:
        tmp_path.write_bytes(raw)
    os.replace(str(tmp_path), str(file_path))


def _normalize_repo_path_for_hash(repo_root: Path, os_family=None):
    fam = os_family or detect_os_family()
    resolved = str(Path(repo_root).expanduser().resolve())
    if fam in ("windows", "macos"):
        resolved = resolved.lower()
    return resolved


def detect_tool_repo_identity(repo_root: Path):
    """현재 실행 중인 제작 도구의 Git 원격 정보를 비파괴적으로 읽어 원본 및 현재 포크 저장소를 보호 목록에 등록한다.
    Download ZIP 으로 받아 .git 이 없는 경우에도 오류 없이 기본 보호 목록(songh2/conference-site)을 반환한다."""
    root = Path(repo_root).expanduser().resolve()
    protected = {"songh2/conference-site"}
    remotes = []
    git_dir = root / ".git"
    config_file = None
    if git_dir.is_dir():
        cand = git_dir / "config"
        if cand.is_file():
            config_file = cand
    elif git_dir.is_file():
        # git worktree 지원 (.git 파일의 gitdir: 경로 추적)
        try:
            first_line = git_dir.read_text(encoding="utf-8", errors="replace").splitlines()[0].strip()
            if first_line.startswith("gitdir:"):
                wt_dir = (root / first_line.split("gitdir:", 1)[1].strip()).resolve()
                commondir_f = wt_dir / "commondir"
                if commondir_f.is_file():
                    common_dir = (wt_dir / commondir_f.read_text(encoding="utf-8").strip()).resolve()
                    if (common_dir / "config").is_file():
                        config_file = common_dir / "config"
                elif (wt_dir / "config").is_file():
                    config_file = wt_dir / "config"
        except Exception:
            config_file = None

    if config_file and config_file.is_file():
        try:
            cfg_txt = config_file.read_text(encoding="utf-8", errors="replace")
            for line in cfg_txt.splitlines():
                s = line.strip()
                if s.startswith("url") and "=" in s:
                    url_val = s.split("=", 1)[1].strip()
                    m = GITHUB_REMOTE_RE.search(url_val)
                    if m:
                        slug = f"{m.group(1)}/{m.group(2)}"
                        remotes.append(slug)
                        protected.add(slug.lower())
        except Exception:
            pass

    primary_fork = remotes[0] if remotes else ""
    is_fork = bool(primary_fork and primary_fork.lower() != "songh2/conference-site")
    return {
        "has_git_metadata": bool(config_file),
        "detected_remotes": remotes,
        "primary_tool_repo": primary_fork,
        "is_fork_or_renamed": is_fork,
        "protected_repos": sorted(protected),
        "install_folder_name": root.name,
    }


class StudioInstallationProfile:
    """설치 폴더별 고유 프로필 식별자(profile_id) 및 로컬 전용 비공개 프로젝트 금고(키 미포함) 관리."""

    def __init__(self, repo_root: Path, appdata_root: Path = None):
        self.repo_root = Path(repo_root).expanduser().resolve()
        self.os_family = detect_os_family()
        self.appdata_root = Path(appdata_root).expanduser().resolve() if appdata_root else default_user_appdata_root(self.os_family)
        norm_path = _normalize_repo_path_for_hash(self.repo_root, self.os_family)
        self.install_slot = hashlib.sha256(norm_path.encode("utf-8")).hexdigest()[:12]
        self.profile_dir = self.appdata_root / "profiles" / self.install_slot
        self.meta_path = self.profile_dir / "profile.json"
        self.vault_dir = self.profile_dir / "vault"
        self.tool_identity = detect_tool_repo_identity(self.repo_root)
        self.profile_id = ""
        self.legacy_key_decision = ""  # "" | "migrated" | "declined"
        self.custom_gallery_zip = ""
        self.storage_ready = False
        self.storage_error_ko = ""
        self._load_or_create()

    def _load_or_create(self):
        try:
            _ensure_private_dir(self.appdata_root)
            _ensure_private_dir(self.profile_dir)
            _ensure_private_dir(self.vault_dir)
            loaded = {}
            if self.meta_path.is_file():
                if os.name != "nt":
                    st = self.meta_path.stat()
                    if hasattr(os, "getuid") and st.st_uid != os.getuid():
                        raise PermissionError("다른 OS 사용자의 프로필 파일에 접근할 수 없습니다.")
                loaded = json.loads(self.meta_path.read_text(encoding="utf-8"))
            pid = str(loaded.get("profile_id") or "").strip()
            if not re.match(r"^prof_[a-z0-9]{12,32}$", pid):
                pid = "prof_" + secrets.token_hex(8)
            self.profile_id = pid
            self.legacy_key_decision = str(loaded.get("legacy_key_decision") or "").strip()
            self.custom_gallery_zip = str(loaded.get("custom_gallery_zip") or "").strip()
            self._save()
            self.storage_ready = True
        except Exception as exc:
            # 디스크 쓰기 제한 환경에서도 세션 전용 임시 profile_id로 안전 동작
            self.profile_id = "prof_mem_" + secrets.token_hex(6)
            self.storage_ready = False
            self.storage_error_ko = f"로컬 프로필 폴더를 열 수 없어 이번 실행 전용 임시 프로필로 시작합니다: {exc}"

    def _save(self):
        _write_private_json(self.meta_path, {
            "profile_id": self.profile_id,
            "install_slot": self.install_slot,
            "os_family": self.os_family,
            "legacy_key_decision": self.legacy_key_decision,
            "custom_gallery_zip": self.custom_gallery_zip,
        })

    def set_legacy_key_decision(self, decision: str):
        if decision not in ("migrated", "declined", ""):
            return
        self.legacy_key_decision = decision
        if self.storage_ready:
            try:
                self._save()
            except Exception:
                pass

    def set_custom_gallery_zip(self, zip_path: str):
        self.custom_gallery_zip = str(zip_path or "").strip()
        if self.storage_ready:
            try:
                self._save()
            except Exception:
                pass

    def secret_target_coordinates(self, provider="factchat"):
        safe_prov = re.sub(r"[^a-z0-9_-]", "", str(provider or "factchat").lower()) or "factchat"
        service = f"ConferenceSiteStudio:{safe_prov}:{self.profile_id}"
        account = current_os_username()
        return service, account

    # ---- 포트 변경 시에도 동일 설치본의 초안이 사라지지 않게 보존하는 로컬 비공개 원고 미러 (비밀키 절대 저장 금지!) ----
    def save_vault_projects_index(self, projects_summary: list):
        if not self.storage_ready:
            return False
        # 혹시라도 키 유사 필드가 섞이지 않도록 원천 차단
        cleaned = []
        for item in (projects_summary or [])[:24]:
            if not isinstance(item, dict) or not item.get("projectId"):
                continue
            pid = re.sub(r"[^A-Za-z0-9_-]", "", str(item.get("projectId")))[:64]
            if not pid:
                continue
            data_obj = item.get("data") if isinstance(item.get("data"), dict) else {}
            cleaned.append({
                "projectId": pid,
                "titleKo": str(item.get("titleKo") or "")[:200],
                "slug": str(item.get("slug") or "")[:80],
                "datesText": str(item.get("datesText") or "")[:120],
                "venueText": str(item.get("venueText") or "")[:160],
                "savedAt": str(item.get("savedAt") or "")[:40],
                "deployLabel": str(item.get("deployLabel") or "")[:80],
                "deployClass": str(item.get("deployClass") or "")[:24],
                "publicUrl": str(item.get("publicUrl") or "")[:300],
                "adminUrl": str(item.get("adminUrl") or "")[:300],
                "data": data_obj,
            })
        _write_private_json(self.vault_dir / "projects_mirror.json", {"projects": cleaned})
        return True

    def load_vault_projects_index(self):
        if not self.storage_ready:
            return []
        fp = self.vault_dir / "projects_mirror.json"
        if not fp.is_file():
            return []
        try:
            obj = json.loads(fp.read_text(encoding="utf-8"))
            return obj.get("projects") if isinstance(obj, dict) and isinstance(obj.get("projects"), list) else []
        except Exception:
            return []


# =============================================================================
# 운영체제별 비밀 저장소 백엔드 구현 (available / save / load / delete)
# =============================================================================

class BaseSecretBackend:
    os_family = "other"
    backend_id = "memory_only"
    backend_label_ko = "이번 실행만 사용 (영구 비밀 저장소 미지원)"

    def status(self):
        return {
            "available": False,
            "os_family": self.os_family,
            "backend_id": self.backend_id,
            "backend_label_ko": self.backend_label_ko,
            "reason_ko": "이 운영체제 환경에서는 검증된 비밀 저장소를 사용할 수 없어 이번 실행(메모리)에만 키를 보관합니다.",
        }

    def available(self):
        return bool(self.status().get("available"))

    def save(self, service: str, account: str, secret_val: str):
        return False, "이 PC에서는 운영체제 비밀 저장소를 사용할 수 없어 이번 실행만 사용할 수 있습니다."

    def load(self, service: str, account: str):
        return "", ""

    def delete(self, service: str, account: str):
        return False, "삭제할 운영체제 저장 키가 없습니다."


class MacOSKeychainBackend(BaseSecretBackend):
    os_family = "macos"
    backend_id = "macos_keychain"
    backend_label_ko = "macOS 키체인"

    def __init__(self, security_bin=None, runner=None):
        self._security_bin = security_bin or shutil.which("security") or "/usr/bin/security"
        self._runner = runner or subprocess.run

    def status(self):
        if detect_os_family() != "macos" or not Path(self._security_bin).is_file():
            return {
                "available": False,
                "os_family": "macos",
                "backend_id": self.backend_id,
                "backend_label_ko": self.backend_label_ko,
                "reason_ko": "macOS security 키체인 도구를 찾을 수 없습니다.",
            }
        try:
            proc = self._runner(
                [self._security_bin, "default-keychain"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            out = ((proc.stdout or "") + " " + (proc.stderr or "")).strip()
            if proc.returncode != 0 or not out or " no default keychain" in out.lower():
                return {
                    "available": False,
                    "os_family": "macos",
                    "backend_id": self.backend_id,
                    "backend_label_ko": self.backend_label_ko,
                    "reason_ko": "현재 로그인 계정의 기본 macOS 키체인이 없거나 잠겨 있습니다. 이번 실행만 사용할 수 있습니다.",
                }
            return {
                "available": True,
                "os_family": "macos",
                "backend_id": self.backend_id,
                "backend_label_ko": self.backend_label_ko,
                "reason_ko": "현재 Mac 로그인 계정의 기본 키체인에 안전하게 보관할 수 있습니다(다른 기기 동기화 미요청).",
            }
        except Exception:
            return {
                "available": False,
                "os_family": "macos",
                "backend_id": self.backend_id,
                "backend_label_ko": self.backend_label_ko,
                "reason_ko": "macOS 키체인 상태를 확인하지 못해 이번 실행만 사용합니다.",
            }

    @staticmethod
    def _classify_security_err(stderr_txt: str, action_ko: str):
        low = (stderr_txt or "").lower()
        if "interaction is not allowed" in low or "locked" in low or "-25308" in low:
            return f"macOS 키체인이 잠겨 있어 {action_ko}하지 못했습니다. 키체인 잠금을 해제하거나 '이번 실행만 사용'을 선택해 주세요."
        if "canceled" in low or "cancelled" in low or "-128" in low or "auth" in low or "-25293" in low:
            return f"macOS 키체인 접근이 취소되었거나 거부되어 {action_ko}하지 못했습니다. '이번 실행만 사용'으로 계속 작업할 수 있습니다."
        if "could not be found" in low or "-25300" in low:
            return ""
        return f"macOS 키체인 {action_ko} 실패 (오류 코드 확인 필요). '이번 실행만 사용'으로 계속 진행할 수 있습니다."

    def save(self, service: str, account: str, secret_val: str):
        st = self.status()
        if not st["available"]:
            return False, st["reason_ko"]
        # 명령행(ps)에 비밀값이 노출되지 않도록 반드시 `security -i` 표준입력 파이프로 전달한다
        esc_s = str(service).replace("\\", "\\\\").replace('"', '\\"')
        esc_a = str(account).replace("\\", "\\\\").replace('"', '\\"')
        esc_w = str(secret_val).replace("\\", "\\\\").replace('"', '\\"')
        cmd_line = f'add-generic-password -U -s "{esc_s}" -a "{esc_a}" -w "{esc_w}"\n'
        try:
            proc = self._runner(
                [self._security_bin, "-i"],
                input=cmd_line,
                capture_output=True,
                text=True,
                timeout=8,
            )
            if proc.returncode == 0:
                return True, ""
            err_msg = self._classify_security_err((proc.stderr or "") + " " + (proc.stdout or ""), "저장")
            return False, err_msg or "macOS 키체인 저장에 실패했습니다."
        except Exception:
            return False, "macOS 키체인 응답 시간이 초과되어 이번 실행 메모리에만 연결합니다."

    def has_entry_without_reading_secret(self, service: str, account: str):
        """비밀값(-w)을 읽거나 키체인 암호 창을 불필요하게 띄우지 않고 메타데이터 존재 여부만 점검한다."""
        if not self.available():
            return False
        try:
            proc = self._runner(
                [self._security_bin, "find-generic-password", "-s", str(service), "-a", str(account)],
                capture_output=True,
                text=True,
                timeout=5,
            )
            return proc.returncode == 0
        except Exception:
            return False

    def load(self, service: str, account: str):
        if not self.available():
            return "", ""
        try:
            proc = self._runner(
                [self._security_bin, "find-generic-password", "-s", str(service), "-a", str(account), "-w"],
                capture_output=True,
                text=True,
                timeout=6,
            )
            if proc.returncode == 0:
                return (proc.stdout or "").strip(), ""
            err_msg = self._classify_security_err(proc.stderr or "", "불러오기")
            return "", err_msg
        except Exception:
            return "", "macOS 키체인 조회 시간이 초과되어 저장된 키를 불러오지 못했습니다."

    def delete(self, service: str, account: str):
        if not self.available():
            return False, "macOS 키체인을 사용할 수 없는 환경입니다."
        try:
            proc = self._runner(
                [self._security_bin, "delete-generic-password", "-s", str(service), "-a", str(account)],
                capture_output=True,
                text=True,
                timeout=6,
            )
            if proc.returncode == 0:
                return True, "이 Mac의 현재 프로필에서 저장된 FactChat API 키를 삭제했습니다."
            low = (proc.stderr or "").lower()
            if "could not be found" in low or "-25300" in low:
                return True, "이 PC의 현재 프로필에 저장된 키가 이미 없습니다."
            return False, self._classify_security_err(proc.stderr or "", "삭제") or "macOS 키체인 항목 삭제에 실패했습니다."
        except Exception:
            return False, "macOS 키체인 삭제 요청 중 오류가 발생했습니다."


# Windows WinCred 구조체 및 상수 (Microsoft 공식 wincred.h 명세 기준)
CRED_TYPE_GENERIC = 1
CRED_PERSIST_SESSION = 1
CRED_PERSIST_LOCAL_MACHINE = 2  # 현재 로그인 사용자 + 현재 PC 한정 (다른 PC로 로밍하지 않음!)
CRED_MAX_CREDENTIAL_BLOB_SIZE = 5 * 512  # 2560 bytes
ERROR_NOT_FOUND = 1168


class _FILETIME(ctypes.Structure):
    _fields_ = [("dwLowDateTime", wintypes.DWORD), ("dwHighDateTime", wintypes.DWORD)]


class _CREDENTIALW(ctypes.Structure):
    _fields_ = [
        ("Flags", wintypes.DWORD),
        ("Type", wintypes.DWORD),
        ("TargetName", wintypes.LPWSTR),
        ("Comment", wintypes.LPWSTR),
        ("LastWritten", _FILETIME),
        ("CredentialBlobSize", wintypes.DWORD),
        ("CredentialBlob", ctypes.POINTER(ctypes.c_ubyte)),
        ("Persist", wintypes.DWORD),
        ("AttributeCount", wintypes.DWORD),
        ("Attributes", ctypes.c_void_p),
        ("TargetAlias", wintypes.LPWSTR),
        ("UserName", wintypes.LPWSTR),
    ]


class WindowsCredManagerBackend(BaseSecretBackend):
    os_family = "windows"
    backend_id = "windows_credman"
    backend_label_ko = "Windows 자격 증명 관리자"

    def __init__(self, advapi_provider=None):
        """advapi_provider 를 주입하면 비-Windows 환경에서도 WinCred 구조체·상수·유니코드 계약을 단위 시험할 수 있다."""
        self._advapi = advapi_provider
        if self._advapi is None and os.name == "nt":
            try:
                dll = ctypes.WinDLL("Advapi32.dll", use_last_error=True)
                dll.CredWriteW.argtypes = [ctypes.POINTER(_CREDENTIALW), wintypes.DWORD]
                dll.CredWriteW.restype = wintypes.BOOL
                dll.CredReadW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.POINTER(ctypes.POINTER(_CREDENTIALW))]
                dll.CredReadW.restype = wintypes.BOOL
                dll.CredDeleteW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD]
                dll.CredDeleteW.restype = wintypes.BOOL
                dll.CredFree.argtypes = [ctypes.c_void_p]
                dll.CredFree.restype = None
                self._advapi = dll
            except Exception:
                self._advapi = None

    @staticmethod
    def make_target_name(service: str, account: str):
        return f"{service}/{account}"

    def status(self):
        if self._advapi is None:
            return {
                "available": False,
                "os_family": "windows",
                "backend_id": self.backend_id,
                "backend_label_ko": self.backend_label_ko,
                "reason_ko": "Windows 자격 증명 관리자(Advapi32 WinCred)에 접근할 수 없어 이번 실행만 사용합니다.",
            }
        return {
            "available": True,
            "os_family": "windows",
            "backend_id": self.backend_id,
            "backend_label_ko": self.backend_label_ko,
            "reason_ko": "현재 Windows 로그인 계정의 자격 증명 관리자(이 PC 한정 · 로밍 안 함)에 안전하게 보관할 수 있습니다.",
        }

    def save(self, service: str, account: str, secret_val: str):
        if self._advapi is None:
            return False, "이 PC에서는 Windows 자격 증명 관리자를 사용할 수 없습니다."
        blob_bytes = str(secret_val).encode("utf-16-le")
        if len(blob_bytes) == 0 or len(blob_bytes) > CRED_MAX_CREDENTIAL_BLOB_SIZE:
            return False, "API 키 크기가 Windows 자격 증명 관리자 허용 범위(2,560바이트)를 벗어났습니다."
        buf = (ctypes.c_ubyte * len(blob_bytes)).from_buffer_copy(blob_bytes)
        target = self.make_target_name(service, account)
        cred = _CREDENTIALW()
        cred.Flags = 0
        cred.Type = CRED_TYPE_GENERIC
        target_buf = ctypes.create_unicode_buffer(target)
        comment_buf = ctypes.create_unicode_buffer("학회 디자인 스튜디오 로컬 프로필 전용 키")
        user_buf = ctypes.create_unicode_buffer(str(account))
        cred.TargetName = ctypes.cast(target_buf, wintypes.LPWSTR)
        cred.Comment = ctypes.cast(comment_buf, wintypes.LPWSTR)
        cred.CredentialBlobSize = len(blob_bytes)
        cred.CredentialBlob = ctypes.cast(buf, ctypes.POINTER(ctypes.c_ubyte))
        cred.Persist = CRED_PERSIST_LOCAL_MACHINE  # 기기 한정! 엔터프라이즈 로밍 사용 금지 (§2A-4)
        cred.AttributeCount = 0
        cred.Attributes = None
        cred.TargetAlias = None
        cred.UserName = ctypes.cast(user_buf, wintypes.LPWSTR)
        ok = bool(self._advapi.CredWriteW(ctypes.byref(cred), 0))
        if ok:
            return True, ""
        err_code = ctypes.get_last_error() if os.name == "nt" else getattr(self._advapi, "last_error", 0)
        return False, f"Windows 자격 증명 관리자에 저장하지 못했습니다(코드 {err_code}). '이번 실행만 사용'으로 계속 진행할 수 있습니다."

    def load(self, service: str, account: str):
        if self._advapi is None:
            return "", ""
        target = self.make_target_name(service, account)
        pcred = ctypes.POINTER(_CREDENTIALW)()
        ok = bool(self._advapi.CredReadW(target, CRED_TYPE_GENERIC, 0, ctypes.byref(pcred)))
        if not ok:
            err_code = ctypes.get_last_error() if os.name == "nt" else getattr(self._advapi, "last_error", ERROR_NOT_FOUND)
            if err_code in (0, ERROR_NOT_FOUND):
                return "", ""
            return "", f"Windows 자격 증명 관리자가 잠겨 있거나 접근이 제한되었습니다(코드 {err_code})."
        try:
            cred = pcred.contents
            size = int(cred.CredentialBlobSize or 0)
            if size <= 0 or size > CRED_MAX_CREDENTIAL_BLOB_SIZE:
                return "", ""
            raw = bytes(ctypes.string_at(cred.CredentialBlob, size))
            return raw.decode("utf-16-le").strip(), ""
        finally:
            self._advapi.CredFree(pcred)

    def delete(self, service: str, account: str):
        if self._advapi is None:
            return False, "Windows 자격 증명 관리자를 사용할 수 없습니다."
        target = self.make_target_name(service, account)
        ok = bool(self._advapi.CredDeleteW(target, CRED_TYPE_GENERIC, 0))
        if ok:
            return True, "이 Windows PC의 현재 로그인 계정에서 저장된 FactChat API 키를 삭제했습니다."
        err_code = ctypes.get_last_error() if os.name == "nt" else getattr(self._advapi, "last_error", ERROR_NOT_FOUND)
        if err_code == ERROR_NOT_FOUND:
            return True, "이 Windows PC의 현재 프로필에 저장된 키가 이미 없습니다."
        return False, f"Windows 자격 증명 관리자 항목 삭제에 실패했습니다(코드 {err_code})."


class LinuxSecretServiceBackend(BaseSecretBackend):
    os_family = "linux"
    backend_id = "linux_secret_service"
    backend_label_ko = "Linux Secret Service (GNOME Keyring / KWallet)"

    def __init__(self, secret_tool_bin=None, runner=None):
        self._secret_tool = secret_tool_bin if secret_tool_bin is not None else shutil.which("secret-tool")
        self._runner = runner or subprocess.run
        self._verified_mode = None  # "secret-tool" | "keyring-dbus" | "unavailable"
        self._unavailable_reason = ""
        self._keyring_obj = None

    def _probe_once(self):
        if self._verified_mode is not None:
            return
        dbus_addr = str(os.environ.get("DBUS_SESSION_BUS_ADDRESS") or "").strip()
        if not dbus_addr:
            self._verified_mode = "unavailable"
            self._unavailable_reason = "활성 데스크톱 비밀 저장소 세션(D-Bus Secret Service)이 없어 이번 실행만 사용할 수 있습니다."
            return

        # 1) secret-tool 바이너리 실제 조회 검증 (설치 여부만으로 지원 판정 금지 — §2A-4)
        if self._secret_tool and Path(self._secret_tool).is_file():
            try:
                proc = self._runner(
                    [self._secret_tool, "lookup", "application", "conference-site-studio-probe", "probe", "none"],
                    capture_output=True,
                    text=True,
                    timeout=3,
                )
                err_low = (proc.stderr or "").lower()
                # secret-tool lookup 은 항목이 없을 때 stdout 비어 있고 stderr 오류 없이 종료(returncode 0 또는 1, 단 dbus 에러 없음)
                if proc.returncode in (0, 1) and not any(bad in err_low for bad in ("cannot autolaunch", "error", "locked", "denied", "failed", "not provided")):
                    self._verified_mode = "secret-tool"
                    return
            except Exception:
                pass

        # 2) keyring 라이브러리의 SecretService 백엔드만 엄격 허용 (평문/파일/Null/미검증 백엔드 전면 거부!)
        try:
            import keyring  # type: ignore
            kr = keyring.get_keyring()
            cls_mod = f"{kr.__class__.__module__}.{kr.__class__.__name__}"
            if cls_mod == "keyring.backends.SecretService.Keyring":
                # 실제 잠금 해제 및 D-Bus 응답 여부 확인 (사용자 데이터 없는 프로브 키만 조회)
                _ = kr.get_password("conference-site-studio-probe-nonexistent", "probe")
                self._keyring_obj = kr
                self._verified_mode = "keyring-dbus"
                return
        except Exception:
            pass

        self._verified_mode = "unavailable"
        self._unavailable_reason = "잠금 해제된 Linux Secret Service 비밀 저장소가 확인되지 않아 이번 실행만 사용할 수 있습니다(평문 파일 대체 저장 안 함)."

    def status(self):
        self._probe_once()
        if self._verified_mode in ("secret-tool", "keyring-dbus"):
            label = "Linux Secret Service (secret-tool)" if self._verified_mode == "secret-tool" else "Linux Secret Service (D-Bus Keyring)"
            return {
                "available": True,
                "os_family": "linux",
                "backend_id": self.backend_id,
                "backend_label_ko": label,
                "reason_ko": "현재 데스크톱 로그인 계정의 Secret Service 비밀 저장소에 보관할 수 있습니다.",
            }
        return {
            "available": False,
            "os_family": "linux",
            "backend_id": "memory_only",
            "backend_label_ko": "비밀 저장소 미사용 (이번 실행만 사용)",
            "reason_ko": self._unavailable_reason,
        }

    def save(self, service: str, account: str, secret_val: str):
        self._probe_once()
        if self._verified_mode == "secret-tool":
            try:
                proc = self._runner(
                    [
                        self._secret_tool, "store",
                        "--label=Conference Site Studio FactChat API Key",
                        "service", str(service),
                        "account", str(account),
                    ],
                    input=str(secret_val),
                    capture_output=True,
                    text=True,
                    timeout=6,
                )
                if proc.returncode == 0:
                    return True, ""
                return False, "Linux Secret Service 비밀 저장소가 잠겨 있거나 거부되어 이번 실행 메모리에만 보관합니다."
            except Exception:
                return False, "Linux Secret Service 저장 시간이 초과되어 이번 실행 메모리에만 보관합니다."
        if self._verified_mode == "keyring-dbus" and self._keyring_obj is not None:
            try:
                self._keyring_obj.set_password(str(service), str(account), str(secret_val))
                return True, ""
            except Exception:
                return False, "Linux Secret Service 저장에 실패하여 이번 실행 메모리에만 보관합니다."
        return False, self._unavailable_reason or "이 PC에서는 이번 실행만 사용할 수 있습니다."

    def load(self, service: str, account: str):
        self._probe_once()
        if self._verified_mode == "secret-tool":
            try:
                proc = self._runner(
                    [self._secret_tool, "lookup", "service", str(service), "account", str(account)],
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if proc.returncode == 0:
                    return (proc.stdout or "").strip(), ""
                return "", ""
            except Exception:
                return "", "Linux Secret Service 조회 중 오류가 발생했습니다."
        if self._verified_mode == "keyring-dbus" and self._keyring_obj is not None:
            try:
                val = self._keyring_obj.get_password(str(service), str(account))
                return (val or "").strip(), ""
            except Exception:
                return "", "Linux Secret Service가 잠겨 있어 저장된 키를 읽지 못했습니다."
        return "", ""

    def delete(self, service: str, account: str):
        self._probe_once()
        if self._verified_mode == "secret-tool":
            try:
                proc = self._runner(
                    [self._secret_tool, "clear", "service", str(service), "account", str(account)],
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if proc.returncode == 0:
                    return True, "이 Linux 계정의 현재 프로필에서 저장된 키를 삭제했습니다."
                return False, "Linux Secret Service 항목 삭제에 실패했습니다."
            except Exception:
                return False, "Linux Secret Service 삭제 중 오류가 발생했습니다."
        if self._verified_mode == "keyring-dbus" and self._keyring_obj is not None:
            try:
                self._keyring_obj.delete_password(str(service), str(account))
                return True, "이 Linux 계정의 현재 프로필에서 저장된 키를 삭제했습니다."
            except Exception:
                return True, "현재 프로필에 저장된 키가 이미 없습니다."
        return False, "이 PC에서는 운영체제 비밀 저장소를 사용하고 있지 않습니다."


def create_os_secret_backend(os_family=None):
    fam = os_family or detect_os_family()
    if fam == "macos":
        return MacOSKeychainBackend()
    if fam == "windows":
        return WindowsCredManagerBackend()
    if fam == "linux":
        return LinuxSecretServiceBackend()
    return BaseSecretBackend()


class ProfileScopedSecretStore:
    """설치 프로필(profile_id) 단위로 격리된 FactChat 비밀 저장소 파사드."""

    def __init__(self, profile: StudioInstallationProfile, backend: BaseSecretBackend = None, provider="factchat"):
        self.profile = profile
        self.backend = backend or create_os_secret_backend(profile.os_family)
        self.provider = provider
        self.service, self.account = self.profile.secret_target_coordinates(provider=provider)

    def info(self):
        st = dict(self.backend.status())
        # 임시 메모리 프로필이면 영구 저장 비활성화 (다음 실행 때 같은 profile_id를 찾을 수 없으므로)
        if not self.profile.storage_ready:
            st["available"] = False
            st["reason_ko"] = self.profile.storage_error_ko or "로컬 프로필 폴더 쓰기가 제한되어 이번 실행만 사용합니다."
        st["profile_id"] = self.profile.profile_id
        st["has_saved_key"] = bool(self.has_saved_key()) if st["available"] else False
        st["legacy_macos_key_detected"] = bool(self.detect_legacy_macos_key_candidate())
        return st

    def available(self):
        return bool(self.profile.storage_ready and self.backend.available())

    def has_saved_key(self):
        if not self.available():
            return False
        if isinstance(self.backend, MacOSKeychainBackend):
            return self.backend.has_entry_without_reading_secret(self.service, self.account)
        val, _err = self.backend.load(self.service, self.account)
        return bool(val)

    def save(self, secret_val: str):
        if not self.available():
            return False, self.info().get("reason_ko") or "이 PC에서는 이번 실행만 사용할 수 있습니다."
        return self.backend.save(self.service, self.account, secret_val)

    def load(self):
        if not self.available():
            return "", ""
        return self.backend.load(self.service, self.account)

    def delete(self):
        if not self.available():
            return False, "이 PC에서는 저장된 키가 없거나 비밀 저장소를 사용할 수 없습니다."
        return self.backend.delete(self.service, self.account)

    def detect_legacy_macos_key_candidate(self):
        """새 포크/새 프로필이 예전 전역 고정 서비스명 키를 자동 호출하지 않도록,
        기존 원본 저장소이고 아직 결정하지 않았으며 현재 프로필 키가 없을 때만 '이전 동의 가능' 후보로 감지한다."""
        if not isinstance(self.backend, MacOSKeychainBackend) or not self.available():
            return False
        if self.profile.tool_identity.get("is_fork_or_renamed"):
            # 포크 복사본은 절대 원본의 레거시 전역 키를 승계 후보로도 자동 연결하지 않는다 (§2A-4)
            return False
        if self.profile.legacy_key_decision in ("migrated", "declined"):
            return False
        if self.has_saved_key():
            return False
        return self.backend.has_entry_without_reading_secret(LEGACY_MACOS_SERVICE, LEGACY_MACOS_ACCOUNT)

    def migrate_legacy_macos_key_with_consent(self):
        """사용자가 '이전에 저장한 키 연결'을 명시적으로 눌렀을 때만 레거시 키를 현재 프로필로 복사한다(원본 무단 삭제 안 함)."""
        if not isinstance(self.backend, MacOSKeychainBackend) or not self.available():
            return "", "macOS 키체인을 사용할 수 없는 환경입니다."
        val, err = self.backend.load(LEGACY_MACOS_SERVICE, LEGACY_MACOS_ACCOUNT)
        if not val:
            return "", err or "이전에 저장된 macOS 키체인 항목을 찾지 못했습니다."
        saved, save_err = self.save(val)
        if not saved:
            return "", save_err or "현재 프로필로 키를 복사하지 못했습니다."
        self.profile.set_legacy_key_decision("migrated")
        return val, ""

    def decline_legacy_macos_key(self):
        self.profile.set_legacy_key_decision("declined")
        return True
