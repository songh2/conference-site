// 자료(공문·포스터·안내 메일)를 AI 에 보내 conference.json 후보를 받는다 (P0-6 유료 실행 격리 + FactChat 브라우저 키 저장 원천 차단 적용).
// - FactChat 키는 localStorage / sessionStorage / 쿠키 / URL / 진단 객체에 절대 저장하지 않으며,
//   기존 버전이 conf-builder:aikey 에 남겨 둔 FactChat 키가 있으면 값을 표시하거나 자동 전송하지 않고
//   사용자가 [기존 키 지우기]를 눌렀을 때만 다른 서비스(OpenAI 등)의 키를 건드리지 않고 안전하게 삭제한다.
// - 서비스(factchat / openai / custom) 전환 시 키·모델·예산 원장·캐시가 서로 섞이지 않도록 공급자별로 분리한다.
// 주의: 텍스트 요청에는 /v1/gateway/estimate/ 를 절대 호출하지 않는다(팩트챗 공식 문서상 이미지 생성 전용).
import { writeTemp, call } from './engine.js';
import { scopedLsKey } from './storage_ns.js';
import {
  getEphemeralFactchatGatewayBase,
  getEphemeralFactchatKeyForRequest,
  getEphemeralRecommendedTextModel,
  hasEphemeralFactchatKey,
  registerEphemeralWipeListener,
} from './factchat_ephemeral.js';

const HTTPS = 'https' + '://';

export const PROVIDERS = {
  factchat: {
    name: '팩트챗 (서울대 구성원)',
    group: '서울대 구성원',
    base: `${HTTPS}api.baze.co/v1/gateway`,
    model: '',
    slash: true,
    keyHelp: '상단 [서울대 FactChat API 키 연결]에서 입력한 이번 작업용 키가 있으면 별도 재입력 없이 바로 연동됩니다(어디에도 저장되지 않으며 창을 닫으면 사라짐).',
    modelHelp: '"모델 목록 불러오기"를 눌러 현재 계정에 허용된 텍스트 모델을 고르거나 모델 ID를 직접 입력하세요(claude-… 계열은 포스터 이미지도 읽음).',
    revokeText: '로컬 연결을 해제하거나 브라우저 메모리를 비워도 발급된 키 자체는 살아 있습니다. 키 유출이 의심되거나 작업이 끝났다면 서울대 스누챗·팩트챗 웹 화면 → 왼쪽 아래 [API Gateway] → 해당 키 옆 메뉴에서 영구 폐기(해지)하세요.',
  },
  openai: {
    name: 'OpenAI (개인 계정)',
    group: '개인적으로 쓰는 LLM 서비스',
    base: `${HTTPS}api.openai.com/v1`,
    model: '',
    slash: false,
    keyHelp: '본인이 OpenAI 개발자 플랫폼(platform.openai.com)에서 만든 키. 사용료는 본인 계정에서 차감됩니다.',
    modelHelp: '"모델 목록 불러오기"로 현재 사용 가능한 모델 ID를 확인해 선택하세요.',
    revokeText: '이 브라우저에서 키를 지워도 키 자체는 유효합니다. OpenAI 개발자 플랫폼(platform.openai.com/api-keys) → 해당 키 오른쪽 휴지통 아이콘을 눌러 영구 폐기하세요.',
  },
  custom: {
    name: '직접 입력 (다른 서비스, OpenAI 호환 주소)',
    group: '개인적으로 쓰는 LLM 서비스',
    base: '',
    model: '',
    slash: false,
    keyHelp: '본인이 쓰는 서비스의 개발자 문서를 확인해 보안(TLS) 주소와 키를 입력하세요.',
    modelHelp: '해당 서비스에서 제공하는 모델 ID를 직접 입력하거나 목록을 불러오세요.',
    revokeText: '브라우저에서 키를 삭제한 뒤, 해당 AI 서비스의 API 키 관리 콘솔에서도 키를 해지(Revoke)하세요.',
  },
};

const SKEY = 'conf-builder:ai';
const KKEY = 'conf-builder:aikey';
const KKEY_OWNER = 'conf-builder:aikey-provider';
export const LEDGER_KEY = 'conf-builder:ai-ledger';
const memoryKeysByProvider = { factchat: '', openai: '', custom: '' };
registerEphemeralWipeListener(() => { memoryKeysByProvider.factchat = ''; });

function resolveEffectiveAiSettings(s) {
  if (!s || s.provider !== 'factchat') return s;
  const ephKey = getEphemeralFactchatKeyForRequest();
  const effKey = s.key || ephKey || '';
  const effBase = (!s.key && ephKey) ? (getEphemeralFactchatGatewayBase() || s.base) : s.base;
  const effModel = (s.model && s.model.trim()) ? s.model : (getEphemeralRecommendedTextModel() || '');
  return { ...s, key: effKey, base: effBase, model: effModel };
}

export function hasConnectedEphemeralFactchat() {
  return Boolean(memoryKeysByProvider.factchat || hasEphemeralFactchatKey());
}
export const OFFICIAL_HOSTS = ['api.baze.co', 'factchat-cloud.mindlogic.ai', 'api.openai.com'];
const OLD_FACTCHAT_BASE = `${HTTPS}factchat-cloud.mindlogic.ai/v1/gateway`;

export const DEFAULT_BUDGET = { perCallLimit: 15, sessionLimit: 120 };

function readRawSettingsObj() {
  try { return JSON.parse(localStorage.getItem(scopedLsKey(SKEY)) || localStorage.getItem(SKEY) || '{}') || {}; } catch (e) { return {}; }
}

function activeProviderFromStorage() {
  const raw = readRawSettingsObj();
  return PROVIDERS[raw.provider] ? raw.provider : 'factchat';
}

export function inspectLegacyBrowserKey() {
  let hasRawKey = false;
  let owner = '';
  try {
    const val = localStorage.getItem(KKEY);
    hasRawKey = Boolean(val && String(val).trim());
    owner = String(localStorage.getItem(KKEY_OWNER) || '').trim();
  } catch (e) {
    return { hasLegacyFactchatKey: false, hasOtherProviderBrowserKey: false, storedProvider: '' };
  }
  if (!hasRawKey) {
    return { hasLegacyFactchatKey: false, hasOtherProviderBrowserKey: false, storedProvider: '' };
  }
  const raw = readRawSettingsObj();
  const effectiveOwner = owner || (PROVIDERS[raw.provider] ? raw.provider : 'factchat');
  return {
    hasLegacyFactchatKey: effectiveOwner === 'factchat',
    hasOtherProviderBrowserKey: effectiveOwner !== 'factchat',
    storedProvider: effectiveOwner,
  };
}

export function clearLegacyFactchatBrowserKey() {
  memoryKeysByProvider.factchat = '';
  const info = inspectLegacyBrowserKey();
  if (!info.hasLegacyFactchatKey) {
    return { cleared: false, preservedOtherProvider: info.hasOtherProviderBrowserKey };
  }
  try {
    localStorage.removeItem(KKEY);
    localStorage.removeItem(KKEY_OWNER);
    sessionStorage.removeItem(KKEY);
    const raw = readRawSettingsObj();
    if (raw.provider === 'factchat' || !raw.provider) raw.remember = false;
    if (raw.byProvider && raw.byProvider.factchat) raw.byProvider.factchat.remember = false;
    localStorage.setItem(scopedLsKey(SKEY), JSON.stringify(raw));
  } catch (e) { /* ignore */ }
  return { cleared: true, preservedOtherProvider: false };
}

export function loadSettings(targetProvider = null) {
  const raw = readRawSettingsObj();
  const prov = (targetProvider && PROVIDERS[targetProvider])
    ? targetProvider
    : (PROVIDERS[raw.provider] ? raw.provider : 'factchat');
  const p = PROVIDERS[prov];
  const byProv = (raw.byProvider && typeof raw.byProvider === 'object' && raw.byProvider[prov]) ? raw.byProvider[prov] : {};

  let base = (byProv.base !== undefined ? byProv.base : (raw.provider === prov ? raw.base : '')) || p.base;
  if (prov === 'factchat' && base && base.replace(/\/+$/, '') === OLD_FACTCHAT_BASE) {
    // 두 공식 게이트웨이 모두 유효하나 기본 표시값은 게이트웨이 설정을 유지
    base = OLD_FACTCHAT_BASE;
  }
  let model = (byProv.model !== undefined ? byProv.model : (raw.provider === prov ? raw.model : '')) || p.model;
  if (model === 'gpt-6-luna') model = '';

  // FactChat 은 브라우저 영구 저장(remember)을 원천 비활성화한다
  const remember = prov === 'factchat' ? false : Boolean(byProv.remember !== undefined ? byProv.remember : (raw.provider === prov && raw.remember));
  const redactPii = (byProv.redactPii !== undefined ? byProv.redactPii : raw.redactPii) !== false;
  const perCallLimit = Number(byProv.perCallLimit || raw.perCallLimit) > 0 ? Number(byProv.perCallLimit || raw.perCallLimit) : DEFAULT_BUDGET.perCallLimit;
  const sessionLimit = Number(byProv.sessionLimit || raw.sessionLimit) > 0 ? Number(byProv.sessionLimit || raw.sessionLimit) : DEFAULT_BUDGET.sessionLimit;

  let stored = '';
  try {
    sessionStorage.removeItem(KKEY);
    if (prov !== 'factchat' && remember) {
      const info = inspectLegacyBrowserKey();
      if (!info.hasLegacyFactchatKey && (!info.storedProvider || info.storedProvider === prov)) {
        stored = localStorage.getItem(KKEY) || '';
      }
    }
  } catch (e) { stored = ''; }

  // 주의: 기존 브라우저에 저장된 FactChat 키(conf-builder:aikey)는 절대 자동 로드하거나 화면에 표시하지 않는다!
  const key = memoryKeysByProvider[prov] || (prov === 'factchat' ? '' : stored);

  return {
    provider: prov,
    base,
    model,
    remember,
    sendImages: byProv.sendImages !== undefined ? byProv.sendImages : raw.sendImages,
    redactPii,
    perCallLimit,
    sessionLimit,
    key,
  };
}

export function saveSettings(s) {
  const prov = PROVIDERS[s.provider] ? s.provider : 'factchat';
  const safeRemember = prov === 'factchat' ? false : Boolean(s.remember);
  memoryKeysByProvider[prov] = s.key || '';

  try {
    const prevRaw = readRawSettingsObj();
    const byProvider = Object.assign({}, prevRaw.byProvider || {});
    byProvider[prov] = {
      base: s.base || PROVIDERS[prov].base,
      model: s.model || '',
      remember: safeRemember,
      sendImages: s.sendImages,
      redactPii: s.redactPii !== false,
      perCallLimit: Number(s.perCallLimit) > 0 ? Number(s.perCallLimit) : DEFAULT_BUDGET.perCallLimit,
      sessionLimit: Number(s.sessionLimit) > 0 ? Number(s.sessionLimit) : DEFAULT_BUDGET.sessionLimit,
    };
    localStorage.setItem(scopedLsKey(SKEY), JSON.stringify({
      provider: prov,
      base: byProvider[prov].base,
      model: byProvider[prov].model,
      remember: safeRemember,
      sendImages: s.sendImages,
      redactPii: byProvider[prov].redactPii,
      perCallLimit: byProvider[prov].perCallLimit,
      sessionLimit: byProvider[prov].sessionLimit,
      byProvider,
    }));

    // FactChat 키는 절대 conf-builder:aikey 에 기록하지 않으며, 다른 서비스가 저장해 둔 키도 임의 삭제하지 않는다.
    if (prov !== 'factchat') {
      const info = inspectLegacyBrowserKey();
      if (safeRemember && s.key) {
        localStorage.setItem(KKEY, s.key);
        localStorage.setItem(KKEY_OWNER, prov);
      } else if (!info.hasLegacyFactchatKey && (!info.storedProvider || info.storedProvider === prov)) {
        localStorage.removeItem(KKEY);
        localStorage.removeItem(KKEY_OWNER);
      }
    }
    sessionStorage.removeItem(KKEY);
  } catch (e) { /* 저장 불가 시 현재 메모리에서만 유지 */ }
}

export function forgetKey(provider = null) {
  const prov = provider && PROVIDERS[provider] ? provider : activeProviderFromStorage();
  memoryKeysByProvider[prov] = '';
  try {
    const info = inspectLegacyBrowserKey();
    if (!provider || info.storedProvider === prov || (prov === 'factchat' && info.hasLegacyFactchatKey)) {
      localStorage.removeItem(KKEY);
      localStorage.removeItem(KKEY_OWNER);
    }
    sessionStorage.removeItem(KKEY);
  } catch (e) { /* ignore */ }
}

export function revokeGuidance(provider) {
  return (PROVIDERS[provider] || PROVIDERS.factchat).revokeText;
}

// ---------- 로컬 앱 예산 예약 원장 (공급자별 분리 + 정산 미확인 잠금 영속 보존) ----------
function ledgerStorageKeyFor(provider = null) {
  const prov = provider && PROVIDERS[provider] ? provider : activeProviderFromStorage();
  return scopedLsKey(prov === 'factchat' ? LEDGER_KEY : `${LEDGER_KEY}:${prov}`);
}

export function loadLedger(provider = null) {
  let l = {};
  const lKey = ledgerStorageKeyFor(provider);
  try { l = JSON.parse(localStorage.getItem(lKey) || '{}'); } catch (e) { l = {}; }
  return {
    spentCredits: typeof l.spentCredits === 'number' ? Math.round(l.spentCredits * 1000) / 1000 : 0,
    reservedCredits: typeof l.reservedCredits === 'number' ? Math.round(l.reservedCredits * 1000) / 1000 : 0,
    inFlight: !!l.inFlight,
    pendingSettlement: l.pendingSettlement || null, // { at, model, reserved, reason }
    history: Array.isArray(l.history) ? l.history.slice(-20) : [],
  };
}

function saveLedger(l, provider = null) {
  const lKey = ledgerStorageKeyFor(provider);
  try { localStorage.setItem(lKey, JSON.stringify(l)); } catch (e) { /* ignore */ }
  return l;
}

export function estimateLocalMaxCredits(s, charCount, imageCount, maxTokens = 16000) {
  // 텍스트 /estimate/ API 가 없으므로 로컬 보수적 상한치로 사전 예약하고 응답 후 실제 차감값으로 정산한다.
  const isOpus = /opus/i.test(s.model || '');
  const baseRate = isOpus ? 4.5 : 1.2;
  const inEst = Math.max(0.2, (charCount / 3500) * 0.35 + (imageCount || 0) * 0.6);
  const outEst = (maxTokens / 8000) * baseRate;
  return Math.round((inEst + outEst) * 100) / 100;
}

export function reserveBudget(s, estimatedCredits) {
  const prov = (s && s.provider) || activeProviderFromStorage();
  const l = loadLedger(prov);
  if (l.pendingSettlement) {
    throw new Error(`이전 유료 AI 호출이 '정산 미확인' 상태입니다(${l.pendingSettlement.reason}). 자동 재시도로 인한 이중 과금을 막기 위해 잠겨 있으니, 포털에서 크레딧 차감 여부를 확인한 뒤 [정산 확인 완료 · 잠금 해제]를 눌러 주세요.`);
  }
  if (l.inFlight) {
    throw new Error('이미 AI 요청이 진행 중입니다. 중복 과금을 막기 위해 응답이 끝날 때까지 기다려 주세요.');
  }
  const perLimit = Number(s && s.perCallLimit) || DEFAULT_BUDGET.perCallLimit;
  const sesLimit = Number(s && s.sessionLimit) || DEFAULT_BUDGET.sessionLimit;
  const est = Math.max(0.1, Number(estimatedCredits) || 1);
  if (est > perLimit) {
    throw new Error(`이번 요청의 예상 최대 비용(${est} cr)이 이 앱에 설정한 1회 안전 한도(${perLimit} cr)를 넘습니다. 파일/쪽수를 줄이거나 한도를 조정하세요.`);
  }
  if (l.spentCredits + est > sesLimit) {
    throw new Error(`누적 사용량(${l.spentCredits} cr) + 이번 예약(${est} cr)이 이 앱의 작업 총예산(${sesLimit} cr)을 초과합니다.`);
  }
  const txId = 'tx-' + Date.now();
  l.inFlight = true;
  l.reservedCredits = est;
  saveLedger(l, prov);
  return { txId, reserved: est, provider: prov };
}

export function settleBudget(tx, s, resBody, errObj) {
  const prov = (tx && tx.provider) || (s && s.provider) || activeProviderFromStorage();
  const l = loadLedger(prov);
  l.inFlight = false;
  const reserved = l.reservedCredits || (tx && tx.reserved) || 0;
  l.reservedCredits = 0;

  if (errObj) {
    if (errObj.ambiguousBilling) {
      // 타임아웃·네트워크 단절·5xx 등 서버 과금 여부를 확신할 수 없는 경우 예약분을 보수적으로 유지하고 정산 미확인 잠금
      l.pendingSettlement = {
        at: new Date().toISOString(),
        model: (s && s.model) || '',
        reserved,
        reason: errObj.message || '응답 지연 또는 연결 중단',
      };
      l.spentCredits = Math.round((l.spentCredits + reserved) * 1000) / 1000;
    }
    saveLedger(l, prov);
    return l;
  }

  const deducted = resBody && resBody.billing && typeof resBody.billing.deducted_credit === 'number'
    ? resBody.billing.deducted_credit
    : null;

  if ((s && s.provider) === 'factchat' && deducted === null) {
    // 팩트챗 게이트웨이 응답에 billing.deducted_credit 가 누락된 경우 정산 미확인 상태로 표시
    l.pendingSettlement = {
      at: new Date().toISOString(),
      model: (s && s.model) || '',
      reserved,
      reason: '응답에 billing.deducted_credit 정산 필드가 없습니다',
    };
    l.spentCredits = Math.round((l.spentCredits + reserved) * 1000) / 1000;
    saveLedger(l, prov);
    return l;
  }

  const actual = deducted !== null ? deducted : reserved;
  l.spentCredits = Math.round((l.spentCredits + actual) * 1000) / 1000;
  l.history.push({ at: new Date().toISOString(), model: (s && s.model) || '', credits: actual, exact: deducted !== null });
  saveLedger(l, prov);
  return l;
}

export function clearPendingSettlement(adjustSpentToZero = false, provider = null) {
  const l = loadLedger(provider);
  if (l.pendingSettlement && adjustSpentToZero) {
    l.spentCredits = Math.max(0, Math.round((l.spentCredits - (l.pendingSettlement.reserved || 0)) * 1000) / 1000);
  }
  l.pendingSettlement = null;
  l.inFlight = false;
  l.reservedCredits = 0;
  return saveLedger(l, provider);
}

export function resetLedger(provider = null) {
  return saveLedger({ spentCredits: 0, reservedCredits: 0, inFlight: false, pendingSettlement: null, history: [] }, provider);
}

// ---------- 발신 전 개인정보·비공개 메모 마스킹 ----------
const PII_EMAIL_RE = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
const PII_PHONE_RE = /\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b/g;
const PII_TODO_RE = /^.*(?:_todo|비공개\s*메모|주민등록번호).*$/gim;

export function redactText(raw) {
  let emails = 0, phones = 0, todos = 0;
  const text = String(raw || '')
    .replace(PII_TODO_RE, () => { todos++; return '[내부 비공개 메모 제외됨]'; })
    .replace(PII_EMAIL_RE, () => { emails++; return '[이메일 마스킹됨]'; })
    .replace(PII_PHONE_RE, () => { phones++; return '[휴대전화 마스킹됨]'; });
  return { text, counts: { emails, phones, todos, total: emails + phones + todos } };
}

export function prepareOutboundParts(parts, redactOn = true) {
  if (!redactOn) return { parts, summary: { emails: 0, phones: 0, todos: 0, total: 0 } };
  const sum = { emails: 0, phones: 0, todos: 0, total: 0 };
  const next = parts.map((p) => {
    if (p.kind !== 'text') return p;
    const r = redactText(p.text);
    sum.emails += r.counts.emails;
    sum.phones += r.counts.phones;
    sum.todos += r.counts.todos;
    sum.total += r.counts.total;
    return { ...p, text: r.text };
  });
  return { parts: next, summary: sum };
}

// 보낼 주소 확인: https 가 아니면 보내지 않고, 공식 주소가 아니면 화면에서 한 번 더 묻는다
export function baseStatus(base) {
  let u;
  try { u = new URL(base); } catch (e) { return { ok: false, reason: '주소 형식이 올바르지 않습니다.' }; }
  if (u.protocol !== 'https:') return { ok: false, host: u.host, reason: '보안 연결(https)로 시작하는 주소만 쓸 수 있습니다(키가 암호화되지 않은 채 전송될 수 있음).' };
  return { ok: true, official: OFFICIAL_HOSTS.includes(u.host), host: u.host };
}

export function keyShape(k) {
  const v = k || '';
  if (!v) return { ok: false, text: '키가 비어 있습니다.' };
  if (/\s/.test(v.trim())) return { ok: false, text: '키 중간에 빈칸이나 줄바꿈이 있습니다. 다시 복사해 붙여 넣으세요.' };
  if (/[^\x21-\x7e]/.test(v.trim())) return { ok: false, text: '키에 한글이나 특수 기호가 섞여 있습니다. 다시 복사해 붙여 넣으세요.' };
  const t = v.trim();
  const trimmed = t !== v ? ' · 앞뒤 빈칸은 자동으로 지웁니다' : '';
  // 화면 캡처나 DOM 진단에서 키 일부 문자조차 노출되지 않도록 길이만 표시
  return { ok: t.length > 10, text: t.length > 10 ? `입력됨 (${t.length}자 · 마스킹 보호됨)${trimmed}` : `입력됨: ${t.length}자 — 너무 짧습니다. 끝까지 복사했는지 확인하세요.` };
}

function endpoint(s, path) {
  if (String(path).includes('/estimate')) {
    throw new Error('텍스트 요청에는 /v1/gateway/estimate/ 엔드포인트를 호출할 수 없습니다.');
  }
  const base = (s.base || '').replace(/\/+$/, '');
  const slash = (PROVIDERS[s.provider] || {}).slash;
  return base + path + (slash ? '/' : '');
}
export function apiFormat(s) {
  return s.provider === 'factchat' && /^claude/i.test(s.model || '') ? 'anthropic' : 'openai';
}
export function canSendImages(s) {
  if (apiFormat(s) === 'anthropic') return true;
  if (s.provider === 'factchat') return false;
  return s.sendImages !== false;
}

async function fetchJson(url, opts, timeoutMs) {
  const fetchFn = (typeof globalThis.__confAiMockFetch === 'function') ? globalThis.__confAiMockFetch : fetch;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs || 240000);
  let res;
  try { res = await fetchFn(url, { ...opts, signal: ctl.signal }); }
  catch (e) {
    clearTimeout(t);
    const err = new Error(e.name === 'AbortError'
      ? '응답 시간이 초과되어 중단했습니다(서버 과금 여부 정산 미확인 — 자동 재시도 금지).'
      : 'AI 서비스 연결이 중간에 끊겼습니다(정산 미확인 — 포털 사용 내역을 먼저 확인하세요). ' + e.message);
    err.ambiguousBilling = true;
    throw err;
  }
  clearTimeout(t);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch (e) { body = null; }
  if (!res.ok) {
    const msg = (body && (body.error && (body.error.message || body.error) || body.detail && (body.detail.message || body.detail))) || text.slice(0, 300);
    const hint = {
      401: '키가 틀렸거나 만료되었습니다.',
      403: '이 키로 쓸 수 없는 모델이거나 권한이 없습니다.',
      404: '주소나 모델 이름을 확인하세요("모델 목록 불러오기" 권장).',
      413: '보낸 자료가 너무 큽니다. 파일 수나 쪽수를 줄이세요.',
      429: '사용 한도나 크레딧을 확인하세요(자동 재시도하지 않음).',
    }[res.status] || '';
    const err = new Error(`AI 서비스 오류 ${res.status}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)} ${hint}`);
    if (res.status >= 500 || res.status === 408 || res.status === 504) err.ambiguousBilling = true;
    throw err;
  }
  if (!body) {
    const err = new Error('AI 서비스가 해석할 수 없는 응답을 보냈습니다: ' + text.slice(0, 200));
    err.ambiguousBilling = true;
    throw err;
  }
  return body;
}

export async function listModels(rawS) {
  const s = resolveEffectiveAiSettings(rawS);
  if (!s.key) throw new Error('상단 [서울대 FactChat API 키 연결] 또는 아래 API 키 입력칸에 이번 작업용 키를 먼저 넣어 주세요.');
  const st = baseStatus(s.base); if (!st.ok) throw new Error(st.reason);
  const body = await fetchJson(endpoint(s, '/models'), { headers: { Authorization: 'Bearer ' + s.key } }, 30000);
  const arr = Array.isArray(body) ? body : (body.data || body.models || []);
  return arr.map((m) => (typeof m === 'string' ? { id: m } : m)).filter((m) => m && m.id && (!m.type || m.type === 'llm'));
}

// ---------- 자료 읽기 ----------
const MAX_IMAGES = 12;
const LONG_SIDE = 1568;

export async function readFiles(files, onProgress) {
  const parts = [];
  const notes = [];
  let images = 0;
  for (const [n, f] of Array.from(files).entries()) {
    const name = f.name;
    const low = name.toLowerCase();
    onProgress && onProgress(`자료 읽는 중 (${n + 1}/${files.length}): ${name}`);
    if (/\.(png|jpe?g|webp|gif)$/.test(low)) {
      if (images >= MAX_IMAGES) { notes.push(`${name}: 그림이 너무 많아 건너뛰었습니다(최대 ${MAX_IMAGES}장).`); continue; }
      const url = URL.createObjectURL(f);
      try {
        const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('그림을 열 수 없습니다: ' + name)); i.src = url; });
        const k = Math.min(1, LONG_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        parts.push({ kind: 'image', name, mime: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] });
        images++;
      } finally { URL.revokeObjectURL(url); }
    } else if (/\.(txt|md|csv|tsv|xlsx|json|hwpx|docx|pdf)$/.test(low)) {
      const p = await writeTemp(name, new Uint8Array(await f.arrayBuffer()));
      const text = await call('extract_text', p);
      if (text && text.trim()) parts.push({ kind: 'text', name, text: text.trim() });
      else if (low.endsWith('.pdf')) notes.push(`${name}: 글자 레이어가 없는 스캔형 PDF입니다(외부 CDN 미사용). 포스터 이미지(PNG/JPG)나 HWPX·DOCX·안내문 붙여넣기를 이용해 주세요.`);
      else notes.push(`${name}: 글자를 찾지 못했습니다.`);
    } else if (low.endsWith('.hwp')) {
      notes.push(`${name}: 예전 한글 형식(.hwp)은 읽을 수 없습니다. 한글에서 "다른 이름으로 저장 → HWPX"로 저장해 올려 주세요.`);
    } else {
      notes.push(`${name}: 지원하지 않는 형식입니다(그림, 한글 HWPX, 워드 DOCX, 텍스트).`);
    }
  }
  return { parts, notes };
}

export function systemPrompt({ schema, skeleton, themes, today }) {
  const themeIds = (themes || []).map((t) => `${t.id}(${(t.name && t.name.ko) || ''})`).join(', ');
  return `너는 학회·워크숍·세미나 홈페이지를 만드는 도구의 "자료 정리" 단계다.
사용자가 준 자료(공문, 포스터, 안내 메일 등)를 읽고, 아래 형식의 conference.json 을 JSON 객체 하나로만 출력한다.
설명 문장·마크다운·코드 블록 표시(\`\`\`)를 쓰지 않는다. 출력 전체가 JSON 이어야 한다.

[반드시 지킬 것]
1. 사실만 적는다. 자료에 없는 소개글·연사·등록비·마감일·영문 표기·이메일을 지어내지 않는다. 모르면 "" 나 [] 로 두고, "_todo" 배열에 무엇을 확인해야 하는지 한국어로 적는다.
2. 모든 문장은 {"ko": "...", "en": "..."} 쌍이다. 사람 이름의 영문 표기는 자료에 적혀 있을 때만 쓴다.
3. 날짜는 YYYY-MM-DD, 시간은 "HH:MM–HH:MM".
4. "예정", "미정", "추후 확정"인 날·항목은 "tentative": true.
5. 발표자가 있으면 speakers[] 에 id(영문 소문자·숫자·하이픈)를 붙이고, program 항목의 speaker_id 로 연결한다.
6. 참가자 명단·개인 연락처는 넣지 않는다.
7. slug 는 행사명을 바탕으로 영문 소문자·숫자·하이픈으로 짓는다.
8. updated 는 오늘 날짜 ${today}.
9. theme 은 사용자가 요청했을 때만 바꾼다. 쓸 수 있는 id: ${themeIds}.

[항목 설명 — references/schema.md]
${schema}

[빈 틀 — 이 키 구조를 따른다]
${skeleton}`;
}

function userText(parts, extra) {
  const lines = [];
  if (extra && extra.trim()) lines.push('[사용자 요청]\n' + extra.trim() + '\n');
  lines.push('[자료]');
  parts.forEach((p, i) => {
    if (p.kind === 'text') lines.push(`--- 자료 ${i + 1}: ${p.name} (글자) ---\n${p.text}`);
    else lines.push(`--- 자료 ${i + 1}: ${p.name} (그림으로 첨부) ---`);
  });
  lines.push('\n위 자료로 conference.json 을 JSON 객체 하나로 출력하세요.');
  return lines.join('\n');
}

export async function extract(rawS, system, rawParts, extra) {
  const s = resolveEffectiveAiSettings(rawS);
  if (!s.key) throw new Error('상단 [서울대 FactChat API 키 연결] 또는 API 키 칸에 이번 작업용 키를 넣어 주세요.');
  if (!s.model || !s.model.trim()) throw new Error('먼저 "모델 목록 불러오기"를 눌러 모델을 고르거나 허용된 모델 ID를 입력해 주세요.');
  const st = baseStatus(s.base); if (!st.ok) throw new Error(st.reason);

  const { parts, summary: redaction } = prepareOutboundParts(rawParts, s.redactPii !== false);
  const fmt = apiFormat(s);
  const imgs = canSendImages(s) ? parts.filter((p) => p.kind === 'image') : [];
  const dropped = parts.filter((p) => p.kind === 'image').length - imgs.length;
  const textParts = parts.filter((p) => p.kind === 'text');
  if (!textParts.length && !imgs.length) {
    throw new Error(dropped ? '선택한 모델은 그림을 읽지 못하는데 자료에 글자가 없습니다. claude-… 계열 모델을 선택하세요.' : '읽을 자료가 없습니다.');
  }
  const text = userText(textParts.concat(imgs.map((p) => ({ kind: 'image', name: p.name }))), extra);
  const est = estimateLocalMaxCredits(s, system.length + text.length, imgs.length, 16000);
  const tx = reserveBudget(s, est);

  let body, url, headers;
  if (fmt === 'anthropic') {
    url = endpoint(s, '/claude/v1/messages');
    headers = { 'x-api-key': s.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
    body = {
      model: s.model, max_tokens: 16000, system,
      messages: [{ role: 'user', content: imgs.map((p) => ({ type: 'image', source: { type: 'base64', media_type: p.mime, data: p.data } })).concat([{ type: 'text', text }]) }],
    };
  } else {
    url = endpoint(s, '/chat/completions');
    headers = { Authorization: 'Bearer ' + s.key, 'content-type': 'application/json' };
    const content = imgs.length ? [{ type: 'text', text }].concat(imgs.map((p) => ({ type: 'image_url', image_url: { url: `data:${p.mime};base64,${p.data}` } }))) : text;
    body = { model: s.model, messages: [{ role: 'system', content: system }, { role: 'user', content }] };
    if (s.provider === 'openai') body.response_format = { type: 'json_object' };
  }

  let res;
  try {
    res = await fetchJson(url, { method: 'POST', headers, body: JSON.stringify(body) });
    settleBudget(tx, s, res, null);
  } catch (e) {
    settleBudget(tx, s, null, e);
    throw e;
  }

  let out = '';
  if (fmt === 'anthropic') out = (res.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  else {
    const m = res.choices && res.choices[0] && res.choices[0].message;
    out = m ? (typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('')) : '';
  }
  return { text: out, usage: res.usage || null, billing: res.billing || null, redaction, dropped, format: fmt };
}

export async function chat(rawS, system, messages, opts) {
  const s = resolveEffectiveAiSettings(rawS);
  const o = opts || {};
  if (!s.key) throw new Error('상단 [서울대 FactChat API 키 연결]에서 이번 작업용 API 키를 먼저 연결해 주세요.');
  if (!s.model || !s.model.trim()) throw new Error('모델 이름을 먼저 선택하거나 입력해 주세요 ("시작하기" 탭의 AI 칸).');
  const st = baseStatus(s.base); if (!st.ok) throw new Error(st.reason);

  const charLen = system.length + messages.reduce((acc, m) => acc + String(m.text || '').length, 0);
  const est = estimateLocalMaxCredits(s, charLen, 0, o.maxTokens || 16000);
  const tx = reserveBudget(s, est);

  const fmt = apiFormat(s);
  let body, url, headers;
  if (fmt === 'anthropic') {
    url = endpoint(s, '/claude/v1/messages');
    headers = { 'x-api-key': s.key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' };
    body = { model: s.model, max_tokens: o.maxTokens || 16000, system, messages: messages.map((m) => ({ role: m.role, content: m.text })) };
  } else {
    url = endpoint(s, '/chat/completions');
    headers = { Authorization: 'Bearer ' + s.key, 'content-type': 'application/json' };
    body = { model: s.model, messages: [{ role: 'system', content: system }].concat(messages.map((m) => ({ role: m.role, content: m.text }))) };
    if (o.json && s.provider === 'openai') body.response_format = { type: 'json_object' };
  }

  let res;
  try {
    res = await fetchJson(url, { method: 'POST', headers, body: JSON.stringify(body) }, o.timeoutMs || 300000);
    settleBudget(tx, s, res, null);
  } catch (e) {
    settleBudget(tx, s, null, e);
    throw e;
  }

  let out = '';
  if (fmt === 'anthropic') out = (res.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  else {
    const m = res.choices && res.choices[0] && res.choices[0].message;
    out = m ? (typeof m.content === 'string' ? m.content : (m.content || []).map((c) => c.text || '').join('')) : '';
  }
  const stop = fmt === 'anthropic' ? res.stop_reason : (res.choices && res.choices[0] && res.choices[0].finish_reason);
  return { text: out, usage: res.usage || null, billing: res.billing || null, truncated: stop === 'max_tokens' || stop === 'length', format: fmt };
}

export function parseJson(text) {
  let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0) throw new Error('AI 응답에서 JSON 객체를 찾지 못했습니다(기존 입력 데이터는 그대로 보존됩니다).');
  if (b > a) {
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { /* 부분 복구 시도 */ }
  }
  const partial = {};
  const slice = t.slice(a);
  for (const key of ['slug', 'title', 'subtitle', 'dates', 'venue', 'host', 'about', 'speakers', 'program', 'registration', '_todo']) {
    const re = new RegExp(`"${key}"\\s*:\\s*(\\{[\\s\\S]*?\\}|\\[[\\s\\S]*?\\]|"[^"]*")(?=\\s*,\\s*"|\\s*\\}|$)`);
    const m = slice.match(re);
    if (m) {
      try { partial[key] = JSON.parse(m[1]); } catch (e) { /* 깨진 단일 필드는 건너뜀 */ }
    }
  }
  if (Object.keys(partial).length) {
    partial._partialRecovery = true;
    return partial;
  }
  throw new Error('AI 응답 JSON 형식이 손상되어 적용을 보류했습니다(현재 편집 중인 프로젝트 데이터는 덮어쓰지 않고 안전하게 유지됩니다).');
}

const isEmpty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(isEmpty));
const tl = (o) => (o && typeof o === 'object' ? (o.ko || o.en || '') : (o || ''));

export const CANDIDATE_GROUPS = [
  { key: 'title_meta', label: '행사명 · 부제 · 주소용 이름(slug)', keys: ['title', 'short_title', 'subtitle', 'kicker', 'slug'] },
  { key: 'dates', label: '행사 일시 (dates)', keys: ['dates'] },
  { key: 'venue', label: '장소 · 오시는 길 (venue)', keys: ['venue'] },
  { key: 'host_about', label: '주최 · 소개글 (host, about)', keys: ['host', 'about'] },
  { key: 'speakers', label: '초청 연사 · 초록 (speakers)', keys: ['speakers'] },
  { key: 'program', label: '날짜별 시간표 (program)', keys: ['program'] },
  { key: 'registration', label: '사전등록 안내 (registration)', keys: ['registration'] },
  { key: 'people_more', label: '조직위원회 · 공지 · 후원', keys: ['committees', 'notices', 'sponsors'] },
];

export function summarizeCandidateDiff(current, incoming) {
  const cur = current || {};
  const inc = incoming || {};
  const rows = [];
  for (const g of CANDIDATE_GROUPS) {
    const hasNew = g.keys.some((k) => !isEmpty(inc[k]));
    if (!hasNew) continue;
    let preview = '';
    if (g.key === 'title_meta') preview = [tl(inc.title), inc.slug ? `(${inc.slug})` : ''].filter(Boolean).join(' ');
    else if (g.key === 'dates') preview = tl(inc.dates && inc.dates.display) || [inc.dates && inc.dates.start, inc.dates && inc.dates.end].filter(Boolean).join(' ~ ');
    else if (g.key === 'venue') preview = [tl(inc.venue && inc.venue.name), tl(inc.venue && inc.venue.room)].filter(Boolean).join(' · ');
    else if (g.key === 'host_about') preview = [tl(inc.host), tl(inc.about).slice(0, 50)].filter(Boolean).join(' / ');
    else if (g.key === 'speakers') preview = `연사 ${(inc.speakers || []).length}명`;
    else if (g.key === 'program') preview = `일정 ${(inc.program || []).length}일`;
    else if (g.key === 'registration') preview = [inc.registration && inc.registration.deadline, tl(inc.registration && inc.registration.fee)].filter(Boolean).join(' · ') || '등록 설정';
    else preview = g.keys.filter((k) => !isEmpty(inc[k])).join(', ');
    const hadExisting = g.keys.some((k) => !isEmpty(cur[k]));
    rows.push({ key: g.key, label: g.label, keys: g.keys, preview: preview || '(값 있음)', hadExisting });
  }
  return rows;
}

export function mergeSelectedCandidates(current, incoming, selectedGroupKeys, mode = 'replace') {
  const allowed = new Set();
  for (const g of CANDIDATE_GROUPS) {
    if (selectedGroupKeys.includes(g.key)) g.keys.forEach((k) => allowed.add(k));
  }
  const filtered = {};
  for (const k of allowed) {
    if (incoming[k] !== undefined && !isEmpty(incoming[k])) filtered[k] = incoming[k];
  }
  if (Array.isArray(incoming._todo) && incoming._todo.length) filtered._todo = incoming._todo;
  const base = JSON.parse(JSON.stringify(current || {}));
  if (mode === 'replace') {
    for (const k of Object.keys(filtered)) {
      if (k === '_todo') continue;
      base[k] = JSON.parse(JSON.stringify(filtered[k]));
    }
  } else {
    const merged = merge(base, filtered, 'fill');
    Object.assign(base, merged);
  }
  const todos = [].concat(base._todo || [], filtered._todo || []);
  if (todos.length) base._todo = Array.from(new Set(todos));
  return base;
}

export function merge(current, incoming, mode) {
  if (mode === 'replace') {
    const out = JSON.parse(JSON.stringify(incoming));
    delete out._partialRecovery;
    for (const k of ['web_style', 'theme', 'logo', 'email_protection', 'poster', 'site_url']) {
      if (current[k] != null && !isEmpty(current[k]) && (isEmpty(out[k]) || (k === 'theme' && out[k] === 'default'))) out[k] = current[k];
    }
    return out;
  }
  const fill = (cur, inc) => {
    if (isEmpty(cur)) return inc === undefined ? cur : JSON.parse(JSON.stringify(inc));
    if (cur && inc && typeof cur === 'object' && typeof inc === 'object' && !Array.isArray(cur) && !Array.isArray(inc)) {
      const o = { ...cur };
      for (const k of Object.keys(inc)) {
        if (k === '_partialRecovery') continue;
        o[k] = fill(cur[k], inc[k]);
      }
      return o;
    }
    return cur;
  };
  const out = fill(current, incoming);
  delete out._partialRecovery;
  const todo = [].concat(current._todo || [], incoming._todo || []);
  if (todo.length) out._todo = Array.from(new Set(todo));
  return out;
}
