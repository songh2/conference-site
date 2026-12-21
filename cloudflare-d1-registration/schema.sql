-- conference-site 학회별 독립 참가 신청 · 뱅큇 조사 · 내장 관리자 데이터베이스 스키마 (Cloudflare D1 / SQLite 호환)
-- 적용 명령: npx wrangler d1 execute conference-reg-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS events (
  event_slug TEXT PRIMARY KEY,
  title_ko TEXT NOT NULL DEFAULT '',
  title_en TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 1,
  reg_open INTEGER NOT NULL DEFAULT 1,
  capacity INTEGER NOT NULL DEFAULT 0,
  deadline_iso TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  purged_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_slug TEXT NOT NULL,
  receipt_hash TEXT NOT NULL,
  receipt_hint TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  affiliation TEXT NOT NULL,
  role_title TEXT NOT NULL DEFAULT '',
  email_norm TEXT NOT NULL,
  email_display TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  attendance_id TEXT NOT NULL,
  attendance_label TEXT NOT NULL DEFAULT '',
  attendance_days_json TEXT NOT NULL DEFAULT '[]',
  banquet_choice TEXT NOT NULL DEFAULT 'none',
  banquet_label TEXT NOT NULL DEFAULT '',
  dietary_note TEXT NOT NULL DEFAULT '',
  memo TEXT NOT NULL DEFAULT '',
  consent_public INTEGER NOT NULL DEFAULT 0,
  consent_privacy INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(event_slug, email_norm)
);

CREATE INDEX IF NOT EXISTS idx_registrations_event_status
  ON registrations(event_slug, status, id);

CREATE TABLE IF NOT EXISTS login_attempts (
  bucket_key TEXT PRIMARY KEY,
  fail_count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL DEFAULT 0
);
