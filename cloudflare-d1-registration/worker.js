// conference-site 학회별 독립 참가 신청 · 뱅큇(만찬) 조사 · 내장 관리자 서버 (Cloudflare Workers + D1)
// - 외부 npm 패키지 0개 (Web Crypto PBKDF2-SHA256 + HMAC-SHA256 표준 API만 사용)
// - 모든 데이터와 관리자 인증 토큰은 event_slug 단위로 완전히 격리되어, 학회 A의 비밀번호로는 학회 B에 절대 접근할 수 없다.
// - 최초 요청 시에도 D1 테이블이 없으면 자동 생성(Auto-DDL)되어 Cloudflare 웹 대시보드에서 붙여넣기만 해도 동작한다.

const PBKDF2_ITERATIONS = 100000;
const ADMIN_TOKEN_TTL_SEC = 4 * 3600; // 4시간 메모리 전용 토큰
const LOGIN_WINDOW_SEC = 600;
const LOGIN_MAX_FAILS = 5;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

let _schemaEnsured = false;

const AUTO_DDL = [
  `CREATE TABLE IF NOT EXISTS events (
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
  )`,
  `CREATE TABLE IF NOT EXISTS registrations (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_registrations_event_status ON registrations(event_slug, status, id)`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
    bucket_key TEXT PRIMARY KEY,
    fail_count INTEGER NOT NULL DEFAULT 0,
    window_start INTEGER NOT NULL DEFAULT 0
  )`,
];

async function ensureSchema(db) {
  if (_schemaEnsured) return;
  for (const sql of AUTO_DDL) {
    await db.prepare(sql).run();
  }
  _schemaEnsured = true;
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '*';
  const pattern = String((env && env.ALLOWED_ORIGIN_PATTERN) || '*').trim();
  const allowOrigin = pattern === '*' ? origin : pattern;
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Bootstrap-Secret',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
  };
}

function jsonResp(request, env, status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(request, env),
    },
  });
}

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const clean = String(hex || '').trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function constantTimeEqualHex(aHex, bHex) {
  const a = String(aHex || '');
  const b = String(bHex || '');
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomHex(byteLen = 16) {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

function generateReceiptCode() {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  let s = '';
  for (let i = 0; i < 8; i++) s += alphabet[buf[i] % alphabet.length];
  return `REG-${s.slice(0, 4)}-${s.slice(4, 8)}`;
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

async function pbkdf2Hex(password, saltHex) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(password || '')),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: fromHex(saltHex),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return toHex(bits);
}

async function hmacSignHex(secretStr, messageStr) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secretStr),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(messageStr));
  return toHex(sig);
}

async function issueEventAdminToken(env, evRow) {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_TOKEN_TTL_SEC;
  const payloadObj = {
    slug: evRow.event_slug,
    ver: Number(evRow.token_version || 1),
    exp,
  };
  const payloadB64 = btoa(JSON.stringify(payloadObj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  // 서명 키에 학회 고유 password_salt 와 서버 시크릿을 함께 결합해 학회 간 교차 위조를 원천 차단
  const serverSecret = String((env && env.TOKEN_SIGNING_SECRET) || 'conf-d1-default-local-bind');
  const sigHex = await hmacSignHex(`${serverSecret}:${evRow.event_slug}:${evRow.password_salt}`, payloadB64);
  return `${payloadB64}.${sigHex}`;
}

async function verifyEventAdminToken(request, env, evRow) {
  if (!evRow) return false;
  const auth = String(request.headers.get('Authorization') || '').trim();
  if (!auth.startsWith('Bearer ')) return false;
  const raw = auth.slice(7).trim();
  const dot = raw.indexOf('.');
  if (dot <= 0) return false;
  const payloadB64 = raw.slice(0, dot);
  const sigHex = raw.slice(dot + 1);
  let payload;
  try {
    const pad = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    payload = JSON.parse(atob(pad));
  } catch (e) {
    return false;
  }
  if (!payload || payload.slug !== evRow.event_slug) return false;
  if (Number(payload.ver) !== Number(evRow.token_version || 1)) return false;
  if (Number(payload.exp) < Math.floor(Date.now() / 1000)) return false;

  const serverSecret = String((env && env.TOKEN_SIGNING_SECRET) || 'conf-d1-default-local-bind');
  const expectedHex = await hmacSignHex(`${serverSecret}:${evRow.event_slug}:${evRow.password_salt}`, payloadB64);
  return constantTimeEqualHex(sigHex, expectedHex);
}

async function checkLoginRateLimit(db, slug, ipStr) {
  const ipHash = (await sha256Hex(ipStr || 'unknown')).slice(0, 16);
  const bucketKey = `${slug}:${ipHash}`;
  const nowSec = Math.floor(Date.now() / 1000);
  const row = await db.prepare('SELECT fail_count, window_start FROM login_attempts WHERE bucket_key = ?').bind(bucketKey).first();
  if (row && (nowSec - Number(row.window_start || 0)) < LOGIN_WINDOW_SEC && Number(row.fail_count || 0) >= LOGIN_MAX_FAILS) {
    return { allowed: false, bucketKey, nowSec };
  }
  return { allowed: true, bucketKey, nowSec, prevRow: row };
}

async function recordLoginFailure(db, rateCtx) {
  const { bucketKey, nowSec, prevRow } = rateCtx;
  if (!prevRow || (nowSec - Number(prevRow.window_start || 0)) >= LOGIN_WINDOW_SEC) {
    await db.prepare('INSERT OR REPLACE INTO login_attempts (bucket_key, fail_count, window_start) VALUES (?, 1, ?)').bind(bucketKey, nowSec).run();
  } else {
    await db.prepare('UPDATE login_attempts SET fail_count = fail_count + 1 WHERE bucket_key = ?').bind(bucketKey).run();
  }
}

async function clearLoginFailures(db, bucketKey) {
  await db.prepare('DELETE FROM login_attempts WHERE bucket_key = ?').bind(bucketKey).run();
}

function cleanStr(val, maxLen = 200) {
  return String(val || '').trim().slice(0, maxLen);
}

function computeAggregates(rows, configObj, evRow) {
  const byAttendance = {};
  const byDay = {};
  const byBanquet = {};
  const dietaryItems = [];
  let totalActive = 0;
  let totalCancelled = 0;

  for (const r of rows) {
    if (r.status === 'cancelled') {
      totalCancelled += 1;
      continue;
    }
    totalActive += 1;
    const attKey = r.attendance_label || r.attendance_id || '기본 참석';
    byAttendance[attKey] = (byAttendance[attKey] || 0) + 1;

    let days = [];
    try { days = JSON.parse(r.attendance_days_json || '[]'); } catch (e) { days = []; }
    if (Array.isArray(days)) {
      for (const d of days) {
        if (d) byDay[d] = (byDay[d] || 0) + 1;
      }
    }

    const bqKey = r.banquet_label || r.banquet_choice || '미선택';
    byBanquet[bqKey] = (byBanquet[bqKey] || 0) + 1;

    if (r.dietary_note && String(r.dietary_note).trim()) {
      dietaryItems.push({
        id: r.id,
        name: r.name,
        affiliation: r.affiliation,
        banquet_label: bqKey,
        dietary_note: r.dietary_note,
      });
    }
  }

  return {
    total_active: totalActive,
    total_cancelled: totalCancelled,
    reg_open: Boolean(evRow.reg_open),
    capacity: Number(evRow.capacity || 0),
    deadline_iso: evRow.deadline_iso || '',
    purged_at: evRow.purged_at || '',
    by_attendance: byAttendance,
    by_day: byDay,
    by_banquet: byBanquet,
    dietary_items: dietaryItems,
    config: configObj,
  };
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    if (!env || !env.DB) {
      return jsonResp(request, env, 500, { ok: false, error: 'Cloudflare D1 데이터베이스 바인딩(DB)이 설정되지 않았습니다.' });
    }
    await ensureSchema(env.DB);

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path === '/api/health' || path === '/') {
      return jsonResp(request, env, 200, { ok: true, service: 'conference-site-d1-registration', version: '1.0.0' });
    }

    // 경로 규칙: /api/events/:slug/<action...>
    const m = path.match(/^\/api\/events\/([a-z0-9][a-z0-9-]{1,63})\/(.+)$/);
    if (!m) {
      return jsonResp(request, env, 404, { ok: false, error: '유효하지 않은 API 경로입니다.' });
    }
    const slug = m[1];
    const subPath = m[2];
    if (!SLUG_RE.test(slug)) {
      return jsonResp(request, env, 400, { ok: false, error: '학회 식별자(slug) 형식이 올바르지 않습니다.' });
    }

    const db = env.DB;
    const nowIso = new Date().toISOString();
    const clientIp = request.headers.get('CF-Connecting-IP') || '0.0.0.0';

    let body = {};
    if (request.method === 'POST') {
      try {
        body = await request.json();
      } catch (e) {
        return jsonResp(request, env, 400, { ok: false, error: 'JSON 요청 본문을 해석할 수 없습니다.' });
      }
    }

    const evRow = await db.prepare('SELECT * FROM events WHERE event_slug = ?').bind(slug).first();
    let evConfig = {};
    if (evRow && evRow.config_json) {
      try { evConfig = JSON.parse(evRow.config_json) || {}; } catch (e) { evConfig = {}; }
    }

    // 1) GET /api/events/:slug/public — 공개 접수 상태 및 공개 동의자 명단(이름·소속만!)
    if (request.method === 'GET' && subPath === 'public') {
      if (!evRow) {
        return jsonResp(request, env, 200, {
          ok: true,
          initialized: false,
          event_slug: slug,
          reg_open: false,
          capacity: 0,
          active_count: 0,
          is_full: false,
          participants: [],
        });
      }
      const cntRow = await db.prepare("SELECT COUNT(*) AS cnt FROM registrations WHERE event_slug = ? AND status = 'active'").bind(slug).first();
      const activeCount = Number((cntRow && cntRow.cnt) || 0);
      const cap = Number(evRow.capacity || 0);
      const isFull = cap > 0 && activeCount >= cap;
      const todayIso = nowIso.slice(0, 10);
      const deadlinePassed = Boolean(evRow.deadline_iso && todayIso > evRow.deadline_iso);
      const effectiveOpen = Boolean(evRow.reg_open) && !isFull && !deadlinePassed;

      let participants = [];
      if (evConfig.public_roster_enabled !== false) {
        const pRes = await db.prepare(
          "SELECT name, affiliation FROM registrations WHERE event_slug = ? AND status = 'active' AND consent_public = 1 ORDER BY id ASC LIMIT 500"
        ).bind(slug).all();
        participants = (pRes.results || []).map((r) => ({ name: r.name, affiliation: r.affiliation }));
      }

      return jsonResp(request, env, 200, {
        ok: true,
        initialized: true,
        event_slug: slug,
        reg_open: effectiveOpen,
        manual_open: Boolean(evRow.reg_open),
        deadline_iso: evRow.deadline_iso || '',
        deadline_passed: deadlinePassed,
        capacity: cap,
        active_count: activeCount,
        is_full: isFull,
        purged_at: evRow.purged_at || '',
        participants,
      });
    }

    // 2) POST /api/events/:slug/init — 학회 전용 공간 개설 또는 옵션 동기화 (타 학회 덮어쓰기 원천 차단)
    if (request.method === 'POST' && subPath === 'init') {
      if (env.BOOTSTRAP_SECRET) {
        const hdr = request.headers.get('X-Bootstrap-Secret') || body.bootstrap_secret || '';
        if (hdr !== env.BOOTSTRAP_SECRET) {
          return jsonResp(request, env, 403, { ok: false, error: '기관 개설 인증 키(BOOTSTRAP_SECRET)가 일치하지 않습니다.' });
        }
      }
      const rawPw = String(body.admin_password || '').trim();
      if (rawPw.length < 8) {
        return jsonResp(request, env, 400, { ok: false, error: '학회 전용 관리자 비밀번호는 8자 이상으로 설정해 주세요.' });
      }
      const titleKo = cleanStr(body.title_ko, 200);
      const titleEn = cleanStr(body.title_en, 200);
      const cap = Math.max(0, parseInt(body.capacity, 10) || 0);
      const dlIso = cleanStr(body.deadline_iso, 20);
      const cfgJson = JSON.stringify(body.config && typeof body.config === 'object' ? body.config : {});

      if (!evRow) {
        const saltHex = randomHex(16);
        const hashHex = await pbkdf2Hex(rawPw, saltHex);
        await db.prepare(
          `INSERT INTO events (event_slug, title_ko, title_en, password_hash, password_salt, token_version, reg_open, capacity, deadline_iso, config_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?)`
        ).bind(slug, titleKo, titleEn, hashHex, saltHex, cap, dlIso, cfgJson, nowIso, nowIso).run();
        return jsonResp(request, env, 200, {
          ok: true,
          mode: 'created',
          event_slug: slug,
          message_ko: `'${slug}' 학회 전용 참가 신청·뱅큇 관리 공간이 새로 개설되었습니다.`,
        });
      }

      // 이미 개설된 학회인 경우 기존 관리자 비밀번호가 일치할 때만 옵션 동기화 허용 (타인 탈취 방지!)
      const rateCtx = await checkLoginRateLimit(db, slug, clientIp);
      if (!rateCtx.allowed) {
        return jsonResp(request, env, 429, { ok: false, error: '비밀번호 확인 시도가 너무 많습니다. 10분 뒤 다시 시도해 주세요.' });
      }
      const checkHash = await pbkdf2Hex(rawPw, evRow.password_salt);
      if (!constantTimeEqualHex(checkHash, evRow.password_hash)) {
        await recordLoginFailure(db, rateCtx);
        return jsonResp(request, env, 403, {
          ok: false,
          error: `'${slug}' 학회는 이미 개설되어 있으며 입력한 관리자 비밀번호가 일치하지 않습니다. 다른 학회라면 고유 주소(slug)를 다르게 지정해 주세요.`,
        });
      }
      await clearLoginFailures(db, rateCtx.bucketKey);
      await db.prepare(
        `UPDATE events SET title_ko = ?, title_en = ?, capacity = ?, deadline_iso = ?, config_json = ?, updated_at = ? WHERE event_slug = ?`
      ).bind(titleKo || evRow.title_ko, titleEn || evRow.title_en, cap, dlIso, cfgJson, nowIso, slug).run();

      return jsonResp(request, env, 200, {
        ok: true,
        mode: 'synced',
        event_slug: slug,
        message_ko: `'${slug}' 학회 관리자 인증이 확인되어 참석·뱅큇 조사 옵션을 최신 상태로 동기화했습니다.`,
      });
    }

    // 3) POST /api/events/:slug/register — 참가자 직접 신청 및 뱅큇 조사 제출
    if (request.method === 'POST' && subPath === 'register') {
      if (!evRow) {
        return jsonResp(request, env, 400, { ok: false, error: '아직 담당자가 이 학회의 접수 공간을 개설하지 않았습니다.' });
      }
      if (body.hp && String(body.hp).trim() !== '') {
        return jsonResp(request, env, 400, { ok: false, error: '자동화된 비정상 제출이 차단되었습니다.' });
      }
      const todayIso = nowIso.slice(0, 10);
      if (!evRow.reg_open || (evRow.deadline_iso && todayIso > evRow.deadline_iso)) {
        return jsonResp(request, env, 403, { ok: false, code: 'closed', error: '참가 신청 접수가 마감되었습니다.' });
      }

      const name = cleanStr(body.name, 80);
      const affiliation = cleanStr(body.affiliation, 120);
      const roleTitle = cleanStr(body.role_title, 60);
      const emailDisplay = cleanStr(body.email, 140);
      const emailNorm = emailDisplay.toLowerCase();
      const phone = cleanStr(body.phone, 40);
      const attendanceId = cleanStr(body.attendance_id || 'all', 60);
      const attendanceLabel = cleanStr(body.attendance_label || attendanceId, 120);
      const attendanceDays = Array.isArray(body.attendance_days) ? body.attendance_days.map((d) => cleanStr(d, 20)).filter(Boolean) : [];
      const banquetChoice = cleanStr(body.banquet_choice || 'none', 60);
      const banquetLabel = cleanStr(body.banquet_label || '', 120);
      const dietaryNote = cleanStr(body.dietary_note, 200);
      const memo = cleanStr(body.memo, 300);
      const consentPublic = body.consent_public ? 1 : 0;
      const consentPrivacy = body.consent_privacy ? 1 : 0;

      if (!name) return jsonResp(request, env, 400, { ok: false, error: '성명을 입력해 주세요.' });
      if (!affiliation) return jsonResp(request, env, 400, { ok: false, error: '소속 기관·학과를 입력해 주세요.' });
      if (!EMAIL_RE.test(emailDisplay)) return jsonResp(request, env, 400, { ok: false, error: '올바른 이메일 주소를 입력해 주세요.' });
      if (!consentPrivacy) return jsonResp(request, env, 400, { ok: false, error: '개인정보 수집·이용에 동의해 주셔야 신청이 가능합니다.' });

      const existing = await db.prepare('SELECT * FROM registrations WHERE event_slug = ? AND email_norm = ?').bind(slug, emailNorm).first();

      // 신규 신청이거나 취소 상태에서 재신청할 때 정원 확인
      if (!existing || existing.status === 'cancelled') {
        const cap = Number(evRow.capacity || 0);
        if (cap > 0) {
          const cntRow = await db.prepare("SELECT COUNT(*) AS cnt FROM registrations WHERE event_slug = ? AND status = 'active'").bind(slug).first();
          if (Number((cntRow && cntRow.cnt) || 0) >= cap) {
            return jsonResp(request, env, 403, { ok: false, code: 'full', error: '신청 정원이 마감되었습니다.' });
          }
        }
      }

      if (existing && existing.status === 'active') {
        const providedReceipt = cleanStr(body.receipt_code, 32).toUpperCase();
        if (!providedReceipt) {
          return jsonResp(request, env, 409, {
            ok: false,
            code: 'already_registered',
            error: '이미 동일한 이메일로 접수된 신청 내역이 있습니다. 내용을 변경하거나 취소하려면 [내 신청 확인 · 변경 · 취소] 탭에서 발급받은 신청 확인 코드를 입력해 주세요.',
          });
        }
        const providedHash = await sha256Hex(`${slug}:${emailNorm}:${providedReceipt}`);
        if (!constantTimeEqualHex(providedHash, existing.receipt_hash)) {
          return jsonResp(request, env, 403, { ok: false, error: '신청 확인 코드가 일치하지 않습니다.' });
        }
        await db.prepare(
          `UPDATE registrations SET name = ?, affiliation = ?, role_title = ?, phone = ?, attendance_id = ?, attendance_label = ?,
           attendance_days_json = ?, banquet_choice = ?, banquet_label = ?, dietary_note = ?, memo = ?, consent_public = ?, updated_at = ?
           WHERE id = ? AND event_slug = ?`
        ).bind(
          name, affiliation, roleTitle, phone, attendanceId, attendanceLabel,
          JSON.stringify(attendanceDays), banquetChoice, banquetLabel, dietaryNote, memo, consentPublic, nowIso,
          existing.id, slug,
        ).run();

        return jsonResp(request, env, 200, {
          ok: true,
          status: 'updated',
          receipt_code: providedReceipt,
          message_ko: '신청 및 뱅큇 참석 정보가 수정되었습니다.',
        });
      }

      const receiptCode = generateReceiptCode();
      const receiptHash = await sha256Hex(`${slug}:${emailNorm}:${receiptCode}`);
      const receiptHint = receiptCode.slice(-2);

      if (existing && existing.status === 'cancelled') {
        await db.prepare(
          `UPDATE registrations SET receipt_hash = ?, receipt_hint = ?, name = ?, affiliation = ?, role_title = ?, email_display = ?, phone = ?,
           attendance_id = ?, attendance_label = ?, attendance_days_json = ?, banquet_choice = ?, banquet_label = ?, dietary_note = ?, memo = ?,
           consent_public = ?, consent_privacy = 1, status = 'active', updated_at = ?
           WHERE id = ? AND event_slug = ?`
        ).bind(
          receiptHash, receiptHint, name, affiliation, roleTitle, emailDisplay, phone,
          attendanceId, attendanceLabel, JSON.stringify(attendanceDays), banquetChoice, banquetLabel, dietaryNote, memo,
          consentPublic, nowIso, existing.id, slug,
        ).run();
      } else {
        await db.prepare(
          `INSERT INTO registrations (
            event_slug, receipt_hash, receipt_hint, name, affiliation, role_title, email_norm, email_display, phone,
            attendance_id, attendance_label, attendance_days_json, banquet_choice, banquet_label, dietary_note, memo,
            consent_public, consent_privacy, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)`
        ).bind(
          slug, receiptHash, receiptHint, name, affiliation, roleTitle, emailNorm, emailDisplay, phone,
          attendanceId, attendanceLabel, JSON.stringify(attendanceDays), banquetChoice, banquetLabel, dietaryNote, memo,
          consentPublic, nowIso, nowIso,
        ).run();
      }

      return jsonResp(request, env, 200, {
        ok: true,
        status: 'created',
        receipt_code: receiptCode,
        message_ko: '참가 신청이 정상 접수되었습니다. 신청 변경·취소용 확인 코드를 꼭 메모해 주세요.',
      });
    }

    // 4) POST /api/events/:slug/self-lookup & self-cancel — 참가자 본인 신청 조회 및 취소
    if (request.method === 'POST' && (subPath === 'self-lookup' || subPath === 'self-cancel')) {
      const emailNorm = cleanStr(body.email, 140).toLowerCase();
      const receiptCode = cleanStr(body.receipt_code, 32).toUpperCase();
      if (!emailNorm || !receiptCode) {
        return jsonResp(request, env, 400, { ok: false, error: '이메일과 신청 확인 코드를 모두 입력해 주세요.' });
      }
      const row = await db.prepare('SELECT * FROM registrations WHERE event_slug = ? AND email_norm = ?').bind(slug, emailNorm).first();
      if (!row) {
        return jsonResp(request, env, 404, { ok: false, error: '일치하는 신청 내역을 찾지 못했습니다.' });
      }
      const checkHash = await sha256Hex(`${slug}:${emailNorm}:${receiptCode}`);
      if (!constantTimeEqualHex(checkHash, row.receipt_hash)) {
        return jsonResp(request, env, 403, { ok: false, error: '신청 확인 코드가 일치하지 않습니다.' });
      }
      if (subPath === 'self-cancel') {
        await db.prepare("UPDATE registrations SET status = 'cancelled', updated_at = ? WHERE id = ? AND event_slug = ?").bind(nowIso, row.id, slug).run();
        return jsonResp(request, env, 200, { ok: true, status: 'cancelled', message_ko: '참가 신청이 취소 처리되었습니다.' });
      }
      return jsonResp(request, env, 200, {
        ok: true,
        record: {
          name: row.name,
          affiliation: row.affiliation,
          role_title: row.role_title,
          email: row.email_display,
          phone: row.phone,
          attendance_id: row.attendance_id,
          attendance_label: row.attendance_label,
          banquet_choice: row.banquet_choice,
          banquet_label: row.banquet_label,
          dietary_note: row.dietary_note,
          memo: row.memo,
          consent_public: Boolean(row.consent_public),
          status: row.status,
          updated_at: row.updated_at,
        },
      });
    }

    // 5) POST /api/events/:slug/admin/login — 학회별 전용 관리자 비밀번호 로그인
    if (request.method === 'POST' && subPath === 'admin/login') {
      if (!evRow) {
        return jsonResp(request, env, 404, { ok: false, error: `'${slug}' 학회 접수 공간이 아직 개설되지 않았습니다. 스튜디오 [제작 5]에서 먼저 개설해 주세요.` });
      }
      const rateCtx = await checkLoginRateLimit(db, slug, clientIp);
      if (!rateCtx.allowed) {
        return jsonResp(request, env, 429, { ok: false, error: '비밀번호 입력 실패가 누적되어 10분간 잠겼습니다. 잠시 후 다시 시도해 주세요.' });
      }
      const pw = String(body.password || '').trim();
      const candHash = await pbkdf2Hex(pw, evRow.password_salt);
      if (!constantTimeEqualHex(candHash, evRow.password_hash)) {
        await recordLoginFailure(db, rateCtx);
        return jsonResp(request, env, 403, { ok: false, error: '이 학회의 관리자 비밀번호가 일치하지 않습니다.' });
      }
      await clearLoginFailures(db, rateCtx.bucketKey);
      const token = await issueEventAdminToken(env, evRow);
      return jsonResp(request, env, 200, {
        ok: true,
        event_slug: slug,
        token,
        expires_in_sec: ADMIN_TOKEN_TTL_SEC,
      });
    }

    // 이하 모든 /admin/* 경로는 해당 학회(event_slug) 전용 서명 토큰 검증 필수!
    if (subPath.startsWith('admin/')) {
      const authed = await verifyEventAdminToken(request, env, evRow);
      if (!authed) {
        return jsonResp(request, env, 401, { ok: false, error: '해당 학회의 관리자 인증이 만료되었거나 권한이 없습니다. 다시 로그인해 주세요.' });
      }

      // 6) GET /api/events/:slug/admin/dashboard — 명단 + 일자별/뱅큇 집계 조회
      if (request.method === 'GET' && subPath === 'admin/dashboard') {
        const allRes = await db.prepare('SELECT * FROM registrations WHERE event_slug = ? ORDER BY id DESC').bind(slug).all();
        const rows = (allRes.results || []).map((r) => ({
          id: r.id,
          name: r.name,
          affiliation: r.affiliation,
          role_title: r.role_title,
          email: r.email_display,
          phone: r.phone,
          attendance_id: r.attendance_id,
          attendance_label: r.attendance_label,
          attendance_days_json: r.attendance_days_json,
          banquet_choice: r.banquet_choice,
          banquet_label: r.banquet_label,
          dietary_note: r.dietary_note,
          memo: r.memo,
          consent_public: Boolean(r.consent_public),
          status: r.status,
          created_at: r.created_at,
          updated_at: r.updated_at,
        }));
        const summary = computeAggregates(rows, evConfig, evRow);
        return jsonResp(request, env, 200, {
          ok: true,
          event_slug: slug,
          title_ko: evRow.title_ko,
          title_en: evRow.title_en,
          summary,
          rows,
        });
      }

      // 7) POST /api/events/:slug/admin/toggle-status — 홈페이지 재배포 없는 원클릭 접수 마감 / 재오픈 / 정원 조정
      if (request.method === 'POST' && subPath === 'admin/toggle-status') {
        const nextOpen = body.reg_open !== undefined ? (body.reg_open ? 1 : 0) : (evRow.reg_open ? 0 : 1);
        const nextCap = body.capacity !== undefined ? Math.max(0, parseInt(body.capacity, 10) || 0) : Number(evRow.capacity || 0);
        await db.prepare('UPDATE events SET reg_open = ?, capacity = ?, updated_at = ? WHERE event_slug = ?').bind(nextOpen, nextCap, nowIso, slug).run();
        return jsonResp(request, env, 200, {
          ok: true,
          reg_open: Boolean(nextOpen),
          capacity: nextCap,
          message_ko: nextOpen ? '참가 신청 접수를 다시 열었습니다.' : '참가 신청 접수를 즉시 마감했습니다.',
        });
      }

      // 8) POST /api/events/:slug/admin/update-row — 개별 신청자 취소/복원 및 뱅큇 참석 변경
      if (request.method === 'POST' && subPath === 'admin/update-row') {
        const rowId = parseInt(body.id, 10);
        if (!rowId) return jsonResp(request, env, 400, { ok: false, error: '대상 신청 번호(id)가 없습니다.' });
        const cur = await db.prepare('SELECT * FROM registrations WHERE id = ? AND event_slug = ?').bind(rowId, slug).first();
        if (!cur) return jsonResp(request, env, 404, { ok: false, error: '해당 학회의 신청 내역을 찾을 수 없습니다.' });

        const nextStatus = body.status === 'cancelled' ? 'cancelled' : (body.status === 'active' ? 'active' : cur.status);
        const nextBq = body.banquet_choice !== undefined ? cleanStr(body.banquet_choice, 60) : cur.banquet_choice;
        const nextBqLabel = body.banquet_label !== undefined ? cleanStr(body.banquet_label, 120) : cur.banquet_label;
        const nextDiet = body.dietary_note !== undefined ? cleanStr(body.dietary_note, 200) : cur.dietary_note;

        await db.prepare(
          'UPDATE registrations SET status = ?, banquet_choice = ?, banquet_label = ?, dietary_note = ?, updated_at = ? WHERE id = ? AND event_slug = ?'
        ).bind(nextStatus, nextBq, nextBqLabel, nextDiet, nowIso, rowId, slug).run();

        return jsonResp(request, env, 200, { ok: true, id: rowId, status: nextStatus });
      }

      // 9) POST /api/events/:slug/admin/purge-pii — 행사 종료 후 개인정보 일괄 영구 파기 (비밀번호 재확인 + 확인 문구 필수)
      if (request.method === 'POST' && subPath === 'admin/purge-pii') {
        const confirmPhrase = cleanStr(body.confirm_phrase, 40);
        if (confirmPhrase !== '개인정보영구파기' && confirmPhrase !== 'PURGE') {
          return jsonResp(request, env, 400, { ok: false, error: "확인 문구로 '개인정보영구파기'를 정확히 입력해 주세요." });
        }
        const pw = String(body.password || '').trim();
        const candHash = await pbkdf2Hex(pw, evRow.password_salt);
        if (!constantTimeEqualHex(candHash, evRow.password_hash)) {
          return jsonResp(request, env, 403, { ok: false, error: '관리자 비밀번호 재확인이 일치하지 않아 파기를 중단했습니다.' });
        }
        const cntRow = await db.prepare('SELECT COUNT(*) AS cnt FROM registrations WHERE event_slug = ?').bind(slug).first();
        const deletedCount = Number((cntRow && cntRow.cnt) || 0);

        await db.prepare('DELETE FROM registrations WHERE event_slug = ?').bind(slug).run();
        await db.prepare('UPDATE events SET reg_open = 0, purged_at = ?, updated_at = ? WHERE event_slug = ?').bind(nowIso, nowIso, slug).run();

        return jsonResp(request, env, 200, {
          ok: true,
          event_slug: slug,
          deleted_count: deletedCount,
          purged_at: nowIso,
          message_ko: `'${slug}' 학회의 참가자 개인정보 ${deletedCount}건을 데이터베이스에서 영구 파기하고 접수를 마감했습니다.`,
        });
      }
    }

    return jsonResp(request, env, 404, { ok: false, error: '지원하지 않는 요청입니다.' });
  },
};
