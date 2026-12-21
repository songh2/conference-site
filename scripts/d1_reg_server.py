#!/usr/bin/env python3
"""Cloudflare Workers + D1 학회별 내장 참가 신청·뱅큇·관리 시스템의 로컬 SQLite 미러 엔진.

`cloudflare-d1-registration/worker.js` 와 100% 동일한 REST 계약(`/api/events/<slug>/...`)을
파이썬 표준 라이브러리(`sqlite3`, `hashlib.pbkdf2_hmac`, `hmac`, `secrets`)만으로 제공한다.
- 로컬 스튜디오(`studio_server.py`)의 `/api/d1-reg/events/<slug>/...` 경로에 마운트되어
  초보 직원이 외부 Cloudflare 배포 전에도 내 PC에서 신청·뱅큇 집계·마감·엑셀·개인정보 파기를 실제 DB로 즉시 검증할 수 있다.
- `selftest.py` 및 브라우저 E2E 검증에서 학회 간 비밀번호·명단 격리, 정원·마감, 개인정보 영구 파기를 결정론적으로 시험한다.
"""
import base64
import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

PBKDF2_ITERATIONS = 100_000
ADMIN_TOKEN_TTL_SEC = 4 * 3600
LOGIN_WINDOW_SEC = 600
LOGIN_MAX_FAILS = 5
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,63}$")
EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")

SCHEMA_SQL = (Path(__file__).resolve().parent.parent / "cloudflare-d1-registration" / "schema.sql")


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _clean_str(val, max_len: int = 200) -> str:
    return str(val or "").strip()[:max_len]


def _sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _pbkdf2_hex(password: str, salt_hex: str) -> str:
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt_hex),
        PBKDF2_ITERATIONS,
        dklen=32,
    )
    return dk.hex()


def _generate_receipt_code() -> str:
    alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
    chars = "".join(secrets.choice(alphabet) for _ in range(8))
    return f"REG-{chars[:4]}-{chars[4:]}"


class LocalD1RegistrationService:
    """Cloudflare Worker + D1 계약과 1:1 일치하는 스레드 안전 SQLite 백엔드."""

    def __init__(self, db_path=":memory:", token_signing_secret: str = ""):
        self.db_path = str(db_path)
        self.signing_secret = token_signing_secret or secrets.token_hex(32)
        self._lock = threading.Lock()
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self):
        ddl = SCHEMA_SQL.read_text(encoding="utf-8")
        with self._lock:
            self._conn.executescript(ddl)
            self._conn.commit()

    def close(self):
        with self._lock:
            self._conn.close()

    def _issue_token(self, ev_row: dict) -> str:
        payload = {
            "slug": ev_row["event_slug"],
            "ver": int(ev_row["token_version"] or 1),
            "exp": int(time.time()) + ADMIN_TOKEN_TTL_SEC,
        }
        raw_b64 = base64.urlsafe_b64encode(
            json.dumps(payload, separators=(",", ":")).encode("utf-8")
        ).decode("ascii").rstrip("=")
        key = f"{self.signing_secret}:{ev_row['event_slug']}:{ev_row['password_salt']}".encode("utf-8")
        sig = hmac.new(key, raw_b64.encode("ascii"), hashlib.sha256).hexdigest()
        return f"{raw_b64}.{sig}"

    def _verify_token(self, auth_header: str, ev_row: dict | None) -> bool:
        if not ev_row:
            return False
        auth = str(auth_header or "").strip()
        if not auth.startswith("Bearer "):
            return False
        tok = auth[7:].strip()
        if "." not in tok:
            return False
        raw_b64, sig_hex = tok.split(".", 1)
        try:
            pad = raw_b64 + "=" * (-len(raw_b64) % 4)
            payload = json.loads(base64.urlsafe_b64decode(pad.encode("ascii")).decode("utf-8"))
        except Exception:
            return False
        if payload.get("slug") != ev_row["event_slug"]:
            return False
        if int(payload.get("ver", -1)) != int(ev_row["token_version"] or 1):
            return False
        if int(payload.get("exp", 0)) < int(time.time()):
            return False
        key = f"{self.signing_secret}:{ev_row['event_slug']}:{ev_row['password_salt']}".encode("utf-8")
        expected = hmac.new(key, raw_b64.encode("ascii"), hashlib.sha256).hexdigest()
        return hmac.compare_digest(sig_hex, expected)

    def _check_rate_limit(self, slug: str, client_ip: str):
        bucket = f"{slug}:{_sha256_hex(client_ip or '127.0.0.1')[:16]}"
        now_sec = int(time.time())
        cur = self._conn.execute(
            "SELECT fail_count, window_start FROM login_attempts WHERE bucket_key = ?",
            (bucket,),
        ).fetchone()
        if cur and (now_sec - int(cur["window_start"])) < LOGIN_WINDOW_SEC and int(cur["fail_count"]) >= LOGIN_MAX_FAILS:
            return False, bucket, now_sec, cur
        return True, bucket, now_sec, cur

    def _record_fail(self, bucket: str, now_sec: int, prev_row):
        if not prev_row or (now_sec - int(prev_row["window_start"])) >= LOGIN_WINDOW_SEC:
            self._conn.execute(
                "INSERT OR REPLACE INTO login_attempts (bucket_key, fail_count, window_start) VALUES (?, 1, ?)",
                (bucket, now_sec),
            )
        else:
            self._conn.execute(
                "UPDATE login_attempts SET fail_count = fail_count + 1 WHERE bucket_key = ?",
                (bucket,),
            )
        self._conn.commit()

    def _clear_fails(self, bucket: str):
        self._conn.execute("DELETE FROM login_attempts WHERE bucket_key = ?", (bucket,))
        self._conn.commit()

    @staticmethod
    def _compute_aggregates(rows: list[dict], config_obj: dict, ev_row: dict) -> dict:
        by_attendance: dict[str, int] = {}
        by_day: dict[str, int] = {}
        by_banquet: dict[str, int] = {}
        dietary_items = []
        total_active = 0
        total_cancelled = 0

        for r in rows:
            if r["status"] == "cancelled":
                total_cancelled += 1
                continue
            total_active += 1
            att_k = r["attendance_label"] or r["attendance_id"] or "기본 참석"
            by_attendance[att_k] = by_attendance.get(att_k, 0) + 1
            try:
                days = json.loads(r["attendance_days_json"] or "[]")
            except Exception:
                days = []
            if isinstance(days, list):
                for d in days:
                    if d:
                        by_day[str(d)] = by_day.get(str(d), 0) + 1
            bq_k = r["banquet_label"] or r["banquet_choice"] or "미선택"
            by_banquet[bq_k] = by_banquet.get(bq_k, 0) + 1
            if str(r.get("dietary_note") or "").strip():
                dietary_items.append({
                    "id": r["id"],
                    "name": r["name"],
                    "affiliation": r["affiliation"],
                    "banquet_label": bq_k,
                    "dietary_note": r["dietary_note"],
                })

        return {
            "total_active": total_active,
            "total_cancelled": total_cancelled,
            "reg_open": bool(ev_row["reg_open"]),
            "capacity": int(ev_row["capacity"] or 0),
            "deadline_iso": ev_row["deadline_iso"] or "",
            "purged_at": ev_row["purged_at"] or "",
            "by_attendance": by_attendance,
            "by_day": by_day,
            "by_banquet": by_banquet,
            "dietary_items": dietary_items,
            "config": config_obj,
        }

    def handle_request(
        self,
        method: str,
        sub_api_path: str,
        body: dict | None = None,
        headers: dict | None = None,
        client_ip: str = "127.0.0.1",
    ) -> tuple[int, dict]:
        """`/api/...` 상대 경로를 받아 `(http_status, response_dict)` 를 반환한다."""
        path = "/" + str(sub_api_path or "").strip("/")
        headers = headers or {}
        body = body if isinstance(body, dict) else {}

        if path in ("/", "/api/health"):
            return 200, {"ok": True, "service": "conference-site-d1-local-mirror", "version": "1.0.0"}

        m = re.match(r"^/api/events/([a-z0-9][a-z0-9-]{1,63})/(.+)$", path)
        if not m:
            return 404, {"ok": False, "error": "유효하지 않은 내장 등록 API 경로입니다."}

        slug, action = m.group(1), m.group(2)
        if not SLUG_RE.match(slug):
            return 400, {"ok": False, "error": "학회 식별자(slug) 형식이 올바르지 않습니다."}

        now_iso = _now_iso()
        auth_hdr = headers.get("Authorization") or headers.get("authorization") or ""

        with self._lock:
            row_raw = self._conn.execute("SELECT * FROM events WHERE event_slug = ?", (slug,)).fetchone()
            ev_row = dict(row_raw) if row_raw else None
            ev_cfg = {}
            if ev_row and ev_row.get("config_json"):
                try:
                    ev_cfg = json.loads(ev_row["config_json"]) or {}
                except Exception:
                    ev_cfg = {}

            # 1) GET public
            if method == "GET" and action == "public":
                if not ev_row:
                    return 200, {
                        "ok": True,
                        "initialized": False,
                        "event_slug": slug,
                        "reg_open": False,
                        "capacity": 0,
                        "active_count": 0,
                        "is_full": False,
                        "participants": [],
                    }
                cnt = self._conn.execute(
                    "SELECT COUNT(*) AS cnt FROM registrations WHERE event_slug = ? AND status = 'active'",
                    (slug,),
                ).fetchone()["cnt"]
                cap = int(ev_row["capacity"] or 0)
                is_full = cap > 0 and cnt >= cap
                today_iso = now_iso[:10]
                dl_passed = bool(ev_row["deadline_iso"] and today_iso > ev_row["deadline_iso"])
                eff_open = bool(ev_row["reg_open"]) and (not is_full) and (not dl_passed)

                participants = []
                if ev_cfg.get("public_roster_enabled") is not False:
                    p_rows = self._conn.execute(
                        "SELECT name, affiliation FROM registrations WHERE event_slug = ? AND status = 'active' AND consent_public = 1 ORDER BY id ASC LIMIT 500",
                        (slug,),
                    ).fetchall()
                    participants = [{"name": r["name"], "affiliation": r["affiliation"]} for r in p_rows]

                return 200, {
                    "ok": True,
                    "initialized": True,
                    "event_slug": slug,
                    "reg_open": eff_open,
                    "manual_open": bool(ev_row["reg_open"]),
                    "deadline_iso": ev_row["deadline_iso"] or "",
                    "deadline_passed": dl_passed,
                    "capacity": cap,
                    "active_count": cnt,
                    "is_full": is_full,
                    "purged_at": ev_row["purged_at"] or "",
                    "participants": participants,
                }

            # 2) POST init
            if method == "POST" and action == "init":
                raw_pw = str(body.get("admin_password") or "").strip()
                if len(raw_pw) < 8:
                    return 400, {"ok": False, "error": "학회 전용 관리자 비밀번호는 8자 이상으로 설정해 주세요."}
                title_ko = _clean_str(body.get("title_ko"), 200)
                title_en = _clean_str(body.get("title_en"), 200)
                cap = max(0, int(body.get("capacity") or 0))
                dl_iso = _clean_str(body.get("deadline_iso"), 20)
                cfg_json = json.dumps(body.get("config") if isinstance(body.get("config"), dict) else {}, ensure_ascii=False)

                if not ev_row:
                    salt_hex = secrets.token_hex(16)
                    hash_hex = _pbkdf2_hex(raw_pw, salt_hex)
                    self._conn.execute(
                        """INSERT INTO events (
                            event_slug, title_ko, title_en, password_hash, password_salt,
                            token_version, reg_open, capacity, deadline_iso, config_json, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?)""",
                        (slug, title_ko, title_en, hash_hex, salt_hex, cap, dl_iso, cfg_json, now_iso, now_iso),
                    )
                    self._conn.commit()
                    return 200, {
                        "ok": True,
                        "mode": "created",
                        "event_slug": slug,
                        "message_ko": f"'{slug}' 학회 전용 참가 신청·뱅큇 관리 공간이 새로 개설되었습니다.",
                    }

                allowed, bucket, now_sec, prev_r = self._check_rate_limit(slug, client_ip)
                if not allowed:
                    return 429, {"ok": False, "error": "비밀번호 확인 시도가 너무 많습니다. 10분 뒤 다시 시도해 주세요."}
                cand_hash = _pbkdf2_hex(raw_pw, ev_row["password_salt"])
                if not hmac.compare_digest(cand_hash, ev_row["password_hash"]):
                    self._record_fail(bucket, now_sec, prev_r)
                    return 403, {
                        "ok": False,
                        "error": f"'{slug}' 학회는 이미 개설되어 있으며 입력한 관리자 비밀번호가 일치하지 않습니다.",
                    }
                self._clear_fails(bucket)
                self._conn.execute(
                    "UPDATE events SET title_ko = ?, title_en = ?, capacity = ?, deadline_iso = ?, config_json = ?, updated_at = ? WHERE event_slug = ?",
                    (title_ko or ev_row["title_ko"], title_en or ev_row["title_en"], cap, dl_iso, cfg_json, now_iso, slug),
                )
                self._conn.commit()
                return 200, {
                    "ok": True,
                    "mode": "synced",
                    "event_slug": slug,
                    "message_ko": f"'{slug}' 학회 관리자 인증이 확인되어 참석·뱅큇 옵션을 동기화했습니다.",
                }

            # 3) POST register
            if method == "POST" and action == "register":
                if not ev_row:
                    return 400, {"ok": False, "error": "아직 담당자가 이 학회의 접수 공간을 개설하지 않았습니다."}
                if str(body.get("hp") or "").strip():
                    return 400, {"ok": False, "error": "자동화된 비정상 제출이 차단되었습니다."}
                today_iso = now_iso[:10]
                if (not ev_row["reg_open"]) or (ev_row["deadline_iso"] and today_iso > ev_row["deadline_iso"]):
                    return 403, {"ok": False, "code": "closed", "error": "참가 신청 접수가 마감되었습니다."}

                name = _clean_str(body.get("name"), 80)
                affiliation = _clean_str(body.get("affiliation"), 120)
                role_title = _clean_str(body.get("role_title"), 60)
                email_disp = _clean_str(body.get("email"), 140)
                email_norm = email_disp.lower()
                phone = _clean_str(body.get("phone"), 40)
                att_id = _clean_str(body.get("attendance_id") or "all", 60)
                att_lbl = _clean_str(body.get("attendance_label") or att_id, 120)
                att_days = [_clean_str(d, 20) for d in (body.get("attendance_days") or []) if _clean_str(d, 20)]
                bq_choice = _clean_str(body.get("banquet_choice") or "none", 60)
                bq_lbl = _clean_str(body.get("banquet_label") or "", 120)
                dietary = _clean_str(body.get("dietary_note"), 200)
                memo = _clean_str(body.get("memo"), 300)
                c_pub = 1 if body.get("consent_public") else 0
                c_priv = 1 if body.get("consent_privacy") else 0

                if not name:
                    return 400, {"ok": False, "error": "성명을 입력해 주세요."}
                if not affiliation:
                    return 400, {"ok": False, "error": "소속 기관·학과를 입력해 주세요."}
                if not EMAIL_RE.match(email_disp):
                    return 400, {"ok": False, "error": "올바른 이메일 주소를 입력해 주세요."}
                if not c_priv:
                    return 400, {"ok": False, "error": "개인정보 수집·이용에 동의해 주셔야 신청이 가능합니다."}

                ex_raw = self._conn.execute(
                    "SELECT * FROM registrations WHERE event_slug = ? AND email_norm = ?",
                    (slug, email_norm),
                ).fetchone()
                existing = dict(ex_raw) if ex_raw else None

                if (not existing) or existing["status"] == "cancelled":
                    cap = int(ev_row["capacity"] or 0)
                    if cap > 0:
                        cnt = self._conn.execute(
                            "SELECT COUNT(*) AS cnt FROM registrations WHERE event_slug = ? AND status = 'active'",
                            (slug,),
                        ).fetchone()["cnt"]
                        if cnt >= cap:
                            return 403, {"ok": False, "code": "full", "error": "신청 정원이 마감되었습니다."}

                if existing and existing["status"] == "active":
                    prov_code = _clean_str(body.get("receipt_code"), 32).upper()
                    if not prov_code:
                        return 409, {
                            "ok": False,
                            "code": "already_registered",
                            "error": "이미 동일한 이메일로 접수된 신청 내역이 있습니다. 내용을 변경·취소하려면 [내 신청 확인 · 변경 · 취소] 탭에서 신청 확인 코드를 입력해 주세요.",
                        }
                    prov_hash = _sha256_hex(f"{slug}:{email_norm}:{prov_code}")
                    if not hmac.compare_digest(prov_hash, existing["receipt_hash"]):
                        return 403, {"ok": False, "error": "신청 확인 코드가 일치하지 않습니다."}
                    self._conn.execute(
                        """UPDATE registrations SET name = ?, affiliation = ?, role_title = ?, phone = ?,
                           attendance_id = ?, attendance_label = ?, attendance_days_json = ?, banquet_choice = ?,
                           banquet_label = ?, dietary_note = ?, memo = ?, consent_public = ?, updated_at = ?
                           WHERE id = ? AND event_slug = ?""",
                        (
                            name, affiliation, role_title, phone, att_id, att_lbl,
                            json.dumps(att_days, ensure_ascii=False), bq_choice, bq_lbl, dietary, memo, c_pub, now_iso,
                            existing["id"], slug,
                        ),
                    )
                    self._conn.commit()
                    return 200, {
                        "ok": True,
                        "status": "updated",
                        "receipt_code": prov_code,
                        "message_ko": "신청 및 뱅큇 참석 정보가 수정되었습니다.",
                    }

                receipt_code = _generate_receipt_code()
                receipt_hash = _sha256_hex(f"{slug}:{email_norm}:{receipt_code}")
                receipt_hint = receipt_code[-2:]

                if existing and existing["status"] == "cancelled":
                    self._conn.execute(
                        """UPDATE registrations SET receipt_hash = ?, receipt_hint = ?, name = ?, affiliation = ?,
                           role_title = ?, email_display = ?, phone = ?, attendance_id = ?, attendance_label = ?,
                           attendance_days_json = ?, banquet_choice = ?, banquet_label = ?, dietary_note = ?, memo = ?,
                           consent_public = ?, consent_privacy = 1, status = 'active', updated_at = ?
                           WHERE id = ? AND event_slug = ?""",
                        (
                            receipt_hash, receipt_hint, name, affiliation, role_title, email_disp, phone,
                            att_id, att_lbl, json.dumps(att_days, ensure_ascii=False), bq_choice, bq_lbl, dietary, memo,
                            c_pub, now_iso, existing["id"], slug,
                        ),
                    )
                else:
                    self._conn.execute(
                        """INSERT INTO registrations (
                            event_slug, receipt_hash, receipt_hint, name, affiliation, role_title, email_norm, email_display, phone,
                            attendance_id, attendance_label, attendance_days_json, banquet_choice, banquet_label, dietary_note, memo,
                            consent_public, consent_privacy, status, created_at, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)""",
                        (
                            slug, receipt_hash, receipt_hint, name, affiliation, role_title, email_norm, email_disp, phone,
                            att_id, att_lbl, json.dumps(att_days, ensure_ascii=False), bq_choice, bq_lbl, dietary, memo,
                            c_pub, now_iso, now_iso,
                        ),
                    )
                self._conn.commit()
                return 200, {
                    "ok": True,
                    "status": "created",
                    "receipt_code": receipt_code,
                    "message_ko": "참가 신청이 정상 접수되었습니다. 신청 변경·취소용 확인 코드를 꼭 메모해 주세요.",
                }

            # 4) POST self-lookup & self-cancel
            if method == "POST" and action in ("self-lookup", "self-cancel"):
                email_norm = _clean_str(body.get("email"), 140).lower()
                receipt_code = _clean_str(body.get("receipt_code"), 32).upper()
                if not email_norm or not receipt_code:
                    return 400, {"ok": False, "error": "이메일과 신청 확인 코드를 모두 입력해 주세요."}
                r_raw = self._conn.execute(
                    "SELECT * FROM registrations WHERE event_slug = ? AND email_norm = ?",
                    (slug, email_norm),
                ).fetchone()
                if not r_raw:
                    return 404, {"ok": False, "error": "일치하는 신청 내역을 찾지 못했습니다."}
                row = dict(r_raw)
                chk = _sha256_hex(f"{slug}:{email_norm}:{receipt_code}")
                if not hmac.compare_digest(chk, row["receipt_hash"]):
                    return 403, {"ok": False, "error": "신청 확인 코드가 일치하지 않습니다."}
                if action == "self-cancel":
                    self._conn.execute(
                        "UPDATE registrations SET status = 'cancelled', updated_at = ? WHERE id = ? AND event_slug = ?",
                        (now_iso, row["id"], slug),
                    )
                    self._conn.commit()
                    return 200, {"ok": True, "status": "cancelled", "message_ko": "참가 신청이 취소 처리되었습니다."}
                return 200, {
                    "ok": True,
                    "record": {
                        "name": row["name"],
                        "affiliation": row["affiliation"],
                        "role_title": row["role_title"],
                        "email": row["email_display"],
                        "phone": row["phone"],
                        "attendance_id": row["attendance_id"],
                        "attendance_label": row["attendance_label"],
                        "banquet_choice": row["banquet_choice"],
                        "banquet_label": row["banquet_label"],
                        "dietary_note": row["dietary_note"],
                        "memo": row["memo"],
                        "consent_public": bool(row["consent_public"]),
                        "status": row["status"],
                        "updated_at": row["updated_at"],
                    },
                }

            # 5) POST admin/login
            if method == "POST" and action == "admin/login":
                if not ev_row:
                    return 404, {"ok": False, "error": f"'{slug}' 학회 접수 공간이 아직 개설되지 않았습니다."}
                allowed, bucket, now_sec, prev_r = self._check_rate_limit(slug, client_ip)
                if not allowed:
                    return 429, {"ok": False, "error": "비밀번호 입력 실패가 누적되어 10분간 잠겼습니다."}
                pw = str(body.get("password") or "").strip()
                cand_hash = _pbkdf2_hex(pw, ev_row["password_salt"])
                if not hmac.compare_digest(cand_hash, ev_row["password_hash"]):
                    self._record_fail(bucket, now_sec, prev_r)
                    return 403, {"ok": False, "error": "이 학회의 관리자 비밀번호가 일치하지 않습니다."}
                self._clear_fails(bucket)
                tok = self._issue_token(ev_row)
                return 200, {"ok": True, "event_slug": slug, "token": tok, "expires_in_sec": ADMIN_TOKEN_TTL_SEC}

            # 6..9) Protected /admin/*
            if action.startswith("admin/"):
                if not self._verify_token(auth_hdr, ev_row):
                    return 401, {"ok": False, "error": "해당 학회의 관리자 인증이 만료되었거나 권한이 없습니다."}

                if method == "GET" and action == "admin/dashboard":
                    r_all = self._conn.execute(
                        "SELECT * FROM registrations WHERE event_slug = ? ORDER BY id DESC",
                        (slug,),
                    ).fetchall()
                    rows = [
                        {
                            "id": r["id"],
                            "name": r["name"],
                            "affiliation": r["affiliation"],
                            "role_title": r["role_title"],
                            "email": r["email_display"],
                            "phone": r["phone"],
                            "attendance_id": r["attendance_id"],
                            "attendance_label": r["attendance_label"],
                            "attendance_days_json": r["attendance_days_json"],
                            "banquet_choice": r["banquet_choice"],
                            "banquet_label": r["banquet_label"],
                            "dietary_note": r["dietary_note"],
                            "memo": r["memo"],
                            "consent_public": bool(r["consent_public"]),
                            "status": r["status"],
                            "created_at": r["created_at"],
                            "updated_at": r["updated_at"],
                        }
                        for r in r_all
                    ]
                    summary = self._compute_aggregates(rows, ev_cfg, ev_row)
                    return 200, {
                        "ok": True,
                        "event_slug": slug,
                        "title_ko": ev_row["title_ko"],
                        "title_en": ev_row["title_en"],
                        "summary": summary,
                        "rows": rows,
                    }

                if method == "POST" and action == "admin/toggle-status":
                    next_open = (1 if body["reg_open"] else 0) if "reg_open" in body else (0 if ev_row["reg_open"] else 1)
                    next_cap = max(0, int(body["capacity"] or 0)) if "capacity" in body else int(ev_row["capacity"] or 0)
                    self._conn.execute(
                        "UPDATE events SET reg_open = ?, capacity = ?, updated_at = ? WHERE event_slug = ?",
                        (next_open, next_cap, now_iso, slug),
                    )
                    self._conn.commit()
                    return 200, {
                        "ok": True,
                        "reg_open": bool(next_open),
                        "capacity": next_cap,
                        "message_ko": "참가 신청 접수를 다시 열었습니다." if next_open else "참가 신청 접수를 즉시 마감했습니다.",
                    }

                if method == "POST" and action == "admin/update-row":
                    row_id = int(body.get("id") or 0)
                    cur_raw = self._conn.execute(
                        "SELECT * FROM registrations WHERE id = ? AND event_slug = ?",
                        (row_id, slug),
                    ).fetchone()
                    if not cur_raw:
                        return 404, {"ok": False, "error": "해당 학회의 신청 내역을 찾을 수 없습니다."}
                    cur = dict(cur_raw)
                    next_st = "cancelled" if body.get("status") == "cancelled" else ("active" if body.get("status") == "active" else cur["status"])
                    next_bq = _clean_str(body["banquet_choice"], 60) if "banquet_choice" in body else cur["banquet_choice"]
                    next_bq_lbl = _clean_str(body["banquet_label"], 120) if "banquet_label" in body else cur["banquet_label"]
                    next_diet = _clean_str(body["dietary_note"], 200) if "dietary_note" in body else cur["dietary_note"]
                    self._conn.execute(
                        "UPDATE registrations SET status = ?, banquet_choice = ?, banquet_label = ?, dietary_note = ?, updated_at = ? WHERE id = ? AND event_slug = ?",
                        (next_st, next_bq, next_bq_lbl, next_diet, now_iso, row_id, slug),
                    )
                    self._conn.commit()
                    return 200, {"ok": True, "id": row_id, "status": next_st}

                if method == "POST" and action == "admin/purge-pii":
                    phrase = _clean_str(body.get("confirm_phrase"), 40)
                    if phrase not in ("개인정보영구파기", "PURGE"):
                        return 400, {"ok": False, "error": "확인 문구로 '개인정보영구파기'를 정확히 입력해 주세요."}
                    pw = str(body.get("password") or "").strip()
                    cand_hash = _pbkdf2_hex(pw, ev_row["password_salt"])
                    if not hmac.compare_digest(cand_hash, ev_row["password_hash"]):
                        return 403, {"ok": False, "error": "관리자 비밀번호 재확인이 일치하지 않아 파기를 중단했습니다."}
                    deleted_cnt = self._conn.execute(
                        "SELECT COUNT(*) AS cnt FROM registrations WHERE event_slug = ?",
                        (slug,),
                    ).fetchone()["cnt"]
                    self._conn.execute("DELETE FROM registrations WHERE event_slug = ?", (slug,))
                    self._conn.execute(
                        "UPDATE events SET reg_open = 0, purged_at = ?, updated_at = ? WHERE event_slug = ?",
                        (now_iso, now_iso, slug),
                    )
                    self._conn.commit()
                    return 200, {
                        "ok": True,
                        "event_slug": slug,
                        "deleted_count": deleted_cnt,
                        "purged_at": now_iso,
                        "message_ko": f"'{slug}' 학회의 참가자 개인정보 {deleted_cnt}건을 데이터베이스에서 영구 파기하고 접수를 마감했습니다.",
                    }

        return 404, {"ok": False, "error": "지원하지 않는 요청입니다."}
