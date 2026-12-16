// 서울대 FactChat API 키 일회성(순수 메모리 전용) 세션 및 웹·로컬 통합 게이트웨이 클라이언트
// - API 키는 클로저 내부 변수(_ephemeralKey)에만 잠시 머물며 localStorage, sessionStorage,
//   IndexedDB, 쿠키, URL, DOM value 속성, 진단 객체, conference.json, 게시용/백업용 ZIP 어디에도 기록하지 않는다.
// - 창을 닫거나 새로고침(pagehide / beforeunload)할 때, 또는 [지금 키 지우기]를 누르면 즉시 메모리에서 소거된다.

const HTTPS = 'https' + '://';

export const ALLOWED_FACTCHAT_GATEWAYS = [
  `${HTTPS}factchat-cloud.mindlogic.ai/v1/gateway`,
  `${HTTPS}api.baze.co/v1/gateway`,
];

const PER_CALL_CREDIT_LIMIT = 25;
const SESSION_CREDIT_LIMIT = 120;

const PII_EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PII_PHONE_RE = /\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b/;
const SECRET_TOKEN_RE = /\b(?:sk-[A-Za-z0-9_-]{10,}|fc-[A-Za-z0-9_-]{10,}|Bearer\s+[A-Za-z0-9._-]{10,})\b/gi;

// 순수 메모리 클로저 보관소 (외부에서 직접 참조 불가)
let _ephemeralKey = '';
const _wipeListeners = new Set();
const _cancelledReqIds = new Set();
const _completedByReqId = new Map();

function makeInitialSnapshot(gatewayBase = ALLOWED_FACTCHAT_GATEWAYS[0]) {
  return {
    configured: false,
    state: 'disconnected',
    configuredSource: '',
    gatewayBase: normalizeFactchatGateway(gatewayBase),
    imageModels: [],
    recommendedModel: '',
    recommendedTextModel: '',
    llmModelCount: 0,
    creditsRemaining: null,
    creditsNote: '확인 불가',
    lastErrorKo: '',
    saveWarningKo: '',
    lastCheckedAt: '',
    spentCredits: 0,
    reservedCredits: 0,
    perCallCreditLimit: PER_CALL_CREDIT_LIMIT,
    sessionCreditLimit: SESSION_CREDIT_LIMIT,
    pendingSettlement: null,
  };
}

let _snapshot = makeInitialSnapshot();

export function normalizeFactchatGateway(raw) {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  if (ALLOWED_FACTCHAT_GATEWAYS.includes(cleaned)) return cleaned;
  return ALLOWED_FACTCHAT_GATEWAYS[0];
}

export function redactFactchatSecret(text, rawSecret = '') {
  let out = String(text || '');
  const s = String(rawSecret || _ephemeralKey || '').trim();
  if (s && s.length >= 6) {
    out = out.split(s).join('[API 키 보호됨]');
  }
  out = out.replace(SECRET_TOKEN_RE, '[API 키 보호됨]');
  return out;
}

export function registerEphemeralWipeListener(fn) {
  if (typeof fn === 'function') _wipeListeners.add(fn);
}

export function hasEphemeralFactchatKey() {
  return Boolean(_ephemeralKey && _ephemeralKey.length > 0);
}

// 네트워크 요청 발신 직전에만 사용하는 내부 조회 함수 (DOM 렌더링이나 저장소에 절대 전달 금지)
export function getEphemeralFactchatKeyForRequest() {
  return _ephemeralKey;
}

export function getEphemeralFactchatGatewayBase() {
  return _snapshot.gatewayBase || ALLOWED_FACTCHAT_GATEWAYS[0];
}

export function getEphemeralRecommendedTextModel() {
  return _snapshot.recommendedTextModel || '';
}

export function syncEphemeralKeyFromLocalConnect(rawKey, gatewayBase = '') {
  const k = String(rawKey || '').trim();
  if (!k) return;
  _ephemeralKey = k;
  if (gatewayBase) {
    _snapshot.gatewayBase = normalizeFactchatGateway(gatewayBase);
  }
}

export function getEphemeralFactchatSnapshot() {
  return {
    configured: Boolean(_ephemeralKey),
    state: _ephemeralKey ? _snapshot.state : 'disconnected',
    configuredSource: _ephemeralKey ? 'ephemeral_memory' : '',
    gatewayBase: _snapshot.gatewayBase,
    imageModels: _snapshot.imageModels.map((m) => ({ ...m })),
    recommendedModel: _snapshot.recommendedModel,
    recommendedTextModel: _snapshot.recommendedTextModel,
    llmModelCount: _snapshot.llmModelCount,
    creditsRemaining: _snapshot.creditsRemaining,
    creditsNote: _snapshot.creditsNote,
    lastErrorKo: _snapshot.lastErrorKo,
    saveWarningKo: '',
    lastCheckedAt: _snapshot.lastCheckedAt,
    spentCredits: _snapshot.spentCredits,
    reservedCredits: _snapshot.reservedCredits,
    perCallCreditLimit: _snapshot.perCallCreditLimit,
    sessionCreditLimit: _snapshot.sessionCreditLimit,
    pendingSettlement: _snapshot.pendingSettlement ? { ..._snapshot.pendingSettlement } : null,
  };
}

export function wipeEphemeralFactchatSession(opts = {}) {
  const { notifyLocalServer = false, localSessionToken = '', useKeepalive = false } = opts;
  _ephemeralKey = '';
  const prevGw = _snapshot.gatewayBase;
  _snapshot = makeInitialSnapshot(prevGw);
  _cancelledReqIds.clear();
  _completedByReqId.clear();

  // 화면에 열려 있는 비밀번호 입력칸이 있다면 즉시 비움
  if (typeof document !== 'undefined') {
    const inp = document.getElementById('factchat-masked-key-input');
    if (inp) inp.value = '';
  }

  for (const fn of _wipeListeners) {
    try { fn(); } catch (e) { /* ignore */ }
  }

  if (notifyLocalServer && localSessionToken && typeof fetch === 'function') {
    try {
      fetch('/api/factchat/disconnect', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: Boolean(useKeepalive),
        headers: {
          'Content-Type': 'application/json',
          'X-Studio-Session': localSessionToken,
        },
        body: JSON.stringify({ clear_os_store: false }),
      }).catch(() => {});
    } catch (e) { /* ignore */ }
  }

  return getEphemeralFactchatSnapshot();
}

function getTransportFetch() {
  if (typeof globalThis !== 'undefined' && typeof globalThis.__FACTCHAT_WEB_MOCK_FETCH === 'function') {
    return globalThis.__FACTCHAT_WEB_MOCK_FETCH;
  }
  return fetch.bind(globalThis);
}

async function gatewayJsonRequest(url, { method = 'GET', apiKey = '', bodyObj = null, timeoutMs = 25000 } = {}) {
  const fetchFn = getTransportFetch();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (bodyObj !== null) {
    headers['Content-Type'] = 'application/json';
  }
  let res;
  try {
    res = await fetchFn(url, {
      method,
      headers,
      body: bodyObj !== null ? JSON.stringify(bodyObj) : undefined,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: ctl.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    const e = new Error(
      err && err.name === 'AbortError'
        ? 'FactChat 게이트웨이 응답 시간이 초과되었습니다.'
        : `FactChat 게이트웨이에 연결하지 못했습니다(${redactFactchatSecret(err && err.message ? err.message : String(err), apiKey)}).`,
    );
    e.isNetworkError = true;
    throw e;
  }
  clearTimeout(timer);
  const rawText = await res.text();
  let parsed = null;
  try { parsed = rawText ? JSON.parse(rawText) : {}; } catch (e) { parsed = null; }
  return { status: res.status, ok: res.ok, body: parsed, rawText };
}

function classifyModelsPayload(allBody, imgBody) {
  const extractArr = (b) => {
    if (!b) return [];
    if (Array.isArray(b)) return b;
    if (Array.isArray(b.data)) return b.data;
    if (Array.isArray(b.models)) return b.models;
    return [];
  };
  const allArr = extractArr(allBody);
  const imgArr = extractArr(imgBody);
  const byId = new Map();

  for (const item of allArr) {
    const obj = typeof item === 'string' ? { id: item } : item;
    if (!obj || !obj.id) continue;
    byId.set(String(obj.id), { ...obj, id: String(obj.id) });
  }
  for (const item of imgArr) {
    const obj = typeof item === 'string' ? { id: item, type: 'image' } : item;
    if (!obj || !obj.id) continue;
    const prev = byId.get(String(obj.id)) || {};
    byId.set(String(obj.id), { ...prev, ...obj, id: String(obj.id), type: 'image' });
  }

  const imageRe = /(?:nano-banana|imagen|gpt-image|dall-e|flux|recraft|ideogram|sdxl|stable-diffusion|midjourney|-image)/i;
  const imageModels = [];
  const textModels = [];

  for (const m of byId.values()) {
    const t = String(m.type || m.modality || m.category || '').toLowerCase();
    if (t === 'image' || imageRe.test(m.id)) {
      imageModels.push({ id: m.id, label: m.name || m.id });
    } else if (!t || t === 'llm' || t === 'chat' || t === 'text') {
      textModels.push({ id: m.id });
    }
  }

  const rankImg = (id) => {
    if (/nano-banana-3/i.test(id)) return 0;
    if (/nano-banana/i.test(id)) return 1;
    if (/imagen/i.test(id)) return 2;
    if (/gpt-image/i.test(id)) return 3;
    if (/flux/i.test(id)) return 4;
    return 9;
  };
  imageModels.sort((a, b) => rankImg(a.id) - rankImg(b.id) || a.id.localeCompare(b.id));

  const rankText = (id) => {
    if (/claude-sonnet-4-5/i.test(id)) return 0;
    if (/claude.*sonnet/i.test(id)) return 1;
    if (/^claude/i.test(id)) return 2;
    if (/gpt-4o/i.test(id)) return 3;
    return 9;
  };
  textModels.sort((a, b) => rankText(a.id) - rankText(b.id) || a.id.localeCompare(b.id));

  return {
    imageModels,
    recommendedModel: imageModels[0] ? imageModels[0].id : '',
    recommendedTextModel: textModels[0] ? textModels[0].id : '',
    llmModelCount: textModels.length,
  };
}

function parseCreditsPayload(body) {
  if (!body || typeof body !== 'object') return { remaining: null, note: '확인 불가' };
  const candidates = [
    body.remaining,
    body.credits_remaining,
    body.balance,
    body.total && body.total.remaining,
    body.data && body.data.remaining,
    body.credit && body.credit.remaining,
  ];
  for (const c of candidates) {
    if (typeof c === 'number' && Number.isFinite(c)) {
      const rounded = Math.round(c * 100) / 100;
      return { remaining: rounded, note: `${rounded.toLocaleString('ko-KR')}\u00a0cr` };
    }
  }
  return { remaining: null, note: '확인 불가' };
}

export async function connectAndVerifyEphemeralKey({
  apiKey = '',
  gatewayBase = ALLOWED_FACTCHAT_GATEWAYS[0],
  replaceMode = false,
} = {}) {
  const candidate = String(apiKey || '').trim();
  const usingExisting = !candidate && Boolean(_ephemeralKey) && !replaceMode;
  const targetKey = usingExisting ? _ephemeralKey : candidate;

  if (!targetKey) {
    throw new Error('발급받은 서울대 FactChat API 키를 입력칸에 붙여넣어 주세요.');
  }
  if (/\s/.test(targetKey) || /[^\x21-\x7e]/.test(targetKey)) {
    throw new Error('API 키에 공백·줄바꿈 또는 한글이 섞여 있습니다. 키 원문만 다시 복사해 붙여넣어 주세요.');
  }
  if (targetKey.length < 8) {
    throw new Error('API 키 길이가 너무 짧습니다. 끝까지 복사되었는지 확인해 주세요.');
  }

  const preferredBase = normalizeFactchatGateway(gatewayBase);
  const candidateBases = [
    preferredBase,
    ...ALLOWED_FACTCHAT_GATEWAYS.filter((g) => g !== preferredBase),
  ];

  let chosenBase = preferredBase;
  let modelsRes = null;
  let lastNetworkErr = null;

  for (const base of candidateBases) {
    try {
      const res = await gatewayJsonRequest(`${base}/models/`, { method: 'GET', apiKey: targetKey, timeoutMs: 20000 });
      chosenBase = base;
      modelsRes = res;
      break;
    } catch (err) {
      lastNetworkErr = err;
    }
  }

  if (!modelsRes) {
    const msg = redactFactchatSecret(
      lastNetworkErr ? lastNetworkErr.message : 'FactChat 게이트웨이 연결에 실패했습니다.',
      targetKey,
    );
    if (!replaceMode && !usingExisting) {
      _snapshot.lastErrorKo = msg;
    }
    throw new Error(msg);
  }

  if (modelsRes.status === 401 || modelsRes.status === 403) {
    const authErr = modelsRes.status === 401
      ? 'API 키가 올바르지 않거나 만료되었습니다(401). 스누챗 API Gateway에서 유효한 키인지 확인해 주세요.'
      : '이 API 키에 게이트웨이 호출 권한이 없습니다(403). 스누챗 API 권한 설정을 확인해 주세요.';
    if (replaceMode && _ephemeralKey) {
      // 키 교체 실패 시 기존 정상 키와 상태를 그대로 유지
      throw new Error(`${authErr} (기존에 연결된 키는 그대로 유지됩니다.)`);
    }
    _ephemeralKey = '';
    _snapshot = Object.assign(makeInitialSnapshot(chosenBase), {
      state: 'permission_or_quota_issue',
      lastErrorKo: authErr,
      lastCheckedAt: new Date().toISOString(),
    });
    throw new Error(authErr);
  }

  if (!modelsRes.ok) {
    const errMsg = redactFactchatSecret(
      `FactChat 게이트웨이 응답 오류 (HTTP ${modelsRes.status}). 잠시 후 다시 확인해 주세요.`,
      targetKey,
    );
    if (replaceMode && _ephemeralKey) {
      throw new Error(`${errMsg} (기존에 연결된 키는 그대로 유지됩니다.)`);
    }
    throw new Error(errMsg);
  }

  // 이미지 전용 모델 목록 및 크레딧 잔액 무료 조회 (0 크레딧)
  const [imgRes, credRes] = await Promise.all([
    gatewayJsonRequest(`${chosenBase}/models/?type=image`, { method: 'GET', apiKey: targetKey, timeoutMs: 15000 }).catch(() => null),
    gatewayJsonRequest(`${chosenBase}/credits/`, { method: 'GET', apiKey: targetKey, timeoutMs: 12000 }).catch(() => null),
  ]);

  const classified = classifyModelsPayload(
    modelsRes.body,
    imgRes && imgRes.ok ? imgRes.body : null,
  );
  const credits = credRes && credRes.ok
    ? parseCreditsPayload(credRes.body)
    : { remaining: null, note: '확인 불가' };

  const quotaZero = typeof credits.remaining === 'number' && credits.remaining <= 0;
  let nextState = 'auth_verified';
  let lastErr = '';
  if (quotaZero) {
    nextState = 'permission_or_quota_issue';
    lastErr = '남은 FactChat 크레딧 잔액이 0 cr 입니다. 스누챗 한도를 확인해 주세요.';
  } else if (classified.imageModels.length > 0) {
    nextState = 'image_supported';
  }

  _ephemeralKey = targetKey;
  _snapshot = {
    ..._snapshot,
    configured: true,
    state: nextState,
    configuredSource: 'ephemeral_memory',
    gatewayBase: chosenBase,
    imageModels: classified.imageModels,
    recommendedModel: classified.recommendedModel,
    recommendedTextModel: classified.recommendedTextModel,
    llmModelCount: classified.llmModelCount,
    creditsRemaining: credits.remaining,
    creditsNote: credits.note,
    lastErrorKo: lastErr,
    saveWarningKo: '',
    lastCheckedAt: new Date().toISOString(),
  };

  const messageKo = nextState === 'image_supported'
    ? `이번 작업용 API 키 연결 확인 완료 (이미지 모델 ${classified.imageModels.length}개 · 텍스트 모델 ${classified.llmModelCount}개 · 잔액 ${credits.note} · 창을 닫으면 자동 삭제)`
    : (nextState === 'auth_verified'
      ? `API 키 인증 확인 완료 (텍스트 모델 ${classified.llmModelCount}개 사용 가능 · 허용된 이미지 모델은 조회되지 않음 · 창을 닫으면 자동 삭제)`
      : lastErr);

  return {
    ok: true,
    message_ko: messageKo,
    factchat: getEphemeralFactchatSnapshot(),
  };
}

export async function estimateEphemeralFactchatImage({
  model = '',
  numberOfImages = 1,
  aspectRatio = '16:9',
} = {}) {
  if (!_ephemeralKey) {
    return { can_query: false, estimated_credits: null, display_ko: '확인 불가 (키 미연결)' };
  }
  const targetModel = String(model || _snapshot.recommendedModel || '').trim();
  if (!targetModel) {
    return { can_query: false, estimated_credits: null, display_ko: '확인 불가 (모델 미선택)' };
  }
  try {
    const res = await gatewayJsonRequest(`${_snapshot.gatewayBase}/estimate/`, {
      method: 'POST',
      apiKey: _ephemeralKey,
      bodyObj: {
        kind: 'image',
        model: targetModel,
        number_of_images: Number(numberOfImages) || 1,
        aspect_ratio: aspectRatio || '16:9',
      },
      timeoutMs: 12000,
    });
    if (!res.ok || !res.body) {
      return { can_query: false, estimated_credits: null, display_ko: '확인 불가 (사전 견적 미지원 모델)' };
    }
    const b = res.body;
    const est = [
      b.estimated_credit,
      b.estimated_credits,
      b.credit,
      b.credits,
      b.total_credit,
      b.data && b.data.estimated_credit,
    ].find((v) => typeof v === 'number' && Number.isFinite(v));
    if (typeof est === 'number') {
      const r = Math.round(est * 100) / 100;
      return { can_query: true, estimated_credits: r, display_ko: `약 ${r} cr (1장 예상)` };
    }
    return { can_query: false, estimated_credits: null, display_ko: '확인 불가' };
  } catch (e) {
    return { can_query: false, estimated_credits: null, display_ko: '확인 불가' };
  }
}

export function cancelEphemeralFactchatRequest(requestId) {
  if (requestId) _cancelledReqIds.add(String(requestId));
  return {
    ok: true,
    cost_warning_ko: '결과 반영을 중지했습니다. 이미 게이트웨이에 접수된 작업은 크레딧이 차감될 수 있습니다.',
  };
}

export function unlockEphemeralFactchatSettlement(revertReserved = false) {
  if (_snapshot.pendingSettlement && revertReserved) {
    _snapshot.spentCredits = Math.max(
      0,
      Math.round((_snapshot.spentCredits - (_snapshot.pendingSettlement.reserved || 0)) * 1000) / 1000,
    );
  }
  _snapshot.pendingSettlement = null;
  _snapshot.reservedCredits = 0;
  return getEphemeralFactchatSnapshot();
}

function base64ToBytes(b64) {
  const clean = String(b64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const bin = atob(clean);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

async function extractGeneratedImageBytes(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const first = (Array.isArray(payload.data) && payload.data[0])
    || (Array.isArray(payload.images) && payload.images[0])
    || payload;
  const b64 = first.b64_json || first.image_base64 || first.base64 || payload.b64_json || payload.image_base64;
  if (b64 && typeof b64 === 'string') {
    return { bytes: base64ToBytes(b64), mime: first.mime_type || payload.mime_type || 'image/png' };
  }
  const imgUrl = first.url || first.image_url || payload.url;
  if (imgUrl && typeof imgUrl === 'string') {
    const fetchFn = getTransportFetch();
    let r;
    try {
      r = await fetchFn(imgUrl, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    } catch (corsErr) {
      throw new Error('FactChat에서 이미지는 생성되었으나 브라우저 보안 정책(CORS)으로 원본 이미지 내려받기가 차단되었습니다. 내 PC 로컬 스튜디오에서 실행하거나 스누챗 웹에서 이미지를 내려받아 [가져오기]를 이용해 주세요.');
    }
    if (!r.ok) {
      throw new Error(`생성된 이미지 파일을 내려받지 못했습니다 (HTTP ${r.status}).`);
    }
    const buf = await r.arrayBuffer();
    return {
      bytes: new Uint8Array(buf),
      mime: r.headers.get('content-type') || 'image/png',
    };
  }
  return null;
}

export async function generateEphemeralFactchatImage({
  requestId = '',
  eventSlug = '',
  model = '',
  prompt = '',
  directionId = '',
  aspectRatio = '16:9',
  userConfirmedCost = false,
  forbiddenNames = [],
} = {}) {
  if (!_ephemeralKey) {
    throw new Error('먼저 상단 [서울대 FactChat API 키 연결]에서 이번 작업용 API 키를 입력해 주세요.');
  }
  if (!userConfirmedCost) {
    throw new Error('크레딧 차감 및 공개 주제 전송 동의 체크박스를 먼저 선택해 주세요.');
  }
  if (_snapshot.pendingSettlement) {
    throw new Error(`정산 미확인 잠금 상태입니다(${_snapshot.pendingSettlement.reason}). 스누챗 사용 내역을 확인한 뒤 잠금을 해제해 주세요.`);
  }
  if (requestId && _completedByReqId.has(requestId)) {
    return { ..._completedByReqId.get(requestId), deduplicated: true };
  }

  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    throw new Error('생성 설명(프롬프트)이 비어 있습니다.');
  }
  for (const nm of (forbiddenNames || [])) {
    if (nm && cleanPrompt.includes(nm)) {
      throw new Error(`개인정보 보호: 생성 설명에 연사·담당자 실명('${nm}')이 포함되어 전송을 차단했습니다.`);
    }
  }
  if (PII_EMAIL_RE.test(cleanPrompt) || PII_PHONE_RE.test(cleanPrompt)) {
    throw new Error('개인정보 보호: 생성 설명에 이메일 또는 전화번호가 포함되어 전송을 차단했습니다.');
  }

  const chosenModel = String(model || _snapshot.recommendedModel || '').trim();
  if (!chosenModel) {
    throw new Error('사용 가능한 이미지 생성 모델이 선택되지 않았습니다. [연결 확인]을 먼저 실행해 주세요.');
  }

  const est = await estimateEphemeralFactchatImage({ model: chosenModel, numberOfImages: 1, aspectRatio });
  const reserveCr = (est.can_query && typeof est.estimated_credits === 'number' && est.estimated_credits > 0)
    ? est.estimated_credits
    : 5;

  if (reserveCr > _snapshot.perCallCreditLimit) {
    throw new Error(`예상 사용량(${reserveCr} cr)이 1회 안전 상한(${_snapshot.perCallCreditLimit} cr)을 초과하여 차단했습니다.`);
  }
  if (_snapshot.spentCredits + reserveCr > _snapshot.sessionCreditLimit) {
    throw new Error(`이번 작업 누적 사용량(${_snapshot.spentCredits} cr) + 예상 사용량(${reserveCr} cr)이 세션 안전 상한(${_snapshot.sessionCreditLimit} cr)을 초과합니다.`);
  }

  const activeKey = _ephemeralKey;
  const base = _snapshot.gatewayBase;
  let genRes;
  try {
    genRes = await gatewayJsonRequest(`${base}/images/generate/`, {
      method: 'POST',
      apiKey: activeKey,
      bodyObj: {
        model: chosenModel,
        prompt: cleanPrompt,
        number_of_images: 1,
        aspect_ratio: aspectRatio || '16:9',
      },
      timeoutMs: 90000,
    });
  } catch (netErr) {
    _snapshot.spentCredits = Math.round((_snapshot.spentCredits + reserveCr) * 1000) / 1000;
    _snapshot.pendingSettlement = {
      at: new Date().toISOString(),
      model: chosenModel,
      reserved: reserveCr,
      reason: redactFactchatSecret(netErr.message, activeKey),
    };
    throw new Error(`${redactFactchatSecret(netErr.message, activeKey)} (이중 과금을 막기 위해 정산 미확인 잠금으로 전환했습니다.)`);
  }

  if (!genRes.ok) {
    if (genRes.status >= 500 || genRes.status === 408 || genRes.status === 504) {
      _snapshot.spentCredits = Math.round((_snapshot.spentCredits + reserveCr) * 1000) / 1000;
      _snapshot.pendingSettlement = {
        at: new Date().toISOString(),
        model: chosenModel,
        reserved: reserveCr,
        reason: `게이트웨이 지연/오류 (HTTP ${genRes.status})`,
      };
    }
    if (genRes.status === 401 || genRes.status === 403 || genRes.status === 429) {
      _snapshot.state = 'permission_or_quota_issue';
    }
    const detail = genRes.body && (genRes.body.error?.message || genRes.body.error || genRes.body.detail);
    throw new Error(redactFactchatSecret(
      `FactChat 이미지 생성 오류 (HTTP ${genRes.status})${detail ? `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`,
      activeKey,
    ));
  }

  let finalBody = genRes.body || {};
  const opId = finalBody.operation_id || (finalBody.data && finalBody.data.operation_id);
  if (opId && !Array.isArray(finalBody.data)) {
    for (let attempt = 0; attempt < 25; attempt++) {
      if (requestId && _cancelledReqIds.has(String(requestId))) {
        throw new Error('사용자가 결과 반영을 중지했습니다.');
      }
      await new Promise((r) => setTimeout(r, 1200));
      const pollRes = await gatewayJsonRequest(
        `${base}/images/generate/${encodeURIComponent(opId)}/?model=${encodeURIComponent(chosenModel)}`,
        { method: 'GET', apiKey: activeKey, timeoutMs: 20000 },
      );
      if (pollRes.ok && pollRes.body) {
        const st = String(pollRes.body.status || '').toLowerCase();
        if (st === 'failed' || st === 'error') {
          throw new Error(redactFactchatSecret('FactChat 비동기 이미지 생성 작업이 실패했습니다.', activeKey));
        }
        if (st === 'succeeded' || st === 'completed' || Array.isArray(pollRes.body.data) || pollRes.body.b64_json || pollRes.body.url) {
          finalBody = pollRes.body;
          break;
        }
      }
    }
  }

  const extracted = await extractGeneratedImageBytes(finalBody);
  if (!extracted || !extracted.bytes || !extracted.bytes.length) {
    throw new Error('FactChat 응답에서 이미지 데이터를 찾지 못했습니다.');
  }

  const deducted = (finalBody.billing && typeof finalBody.billing.deducted_credit === 'number')
    ? finalBody.billing.deducted_credit
    : (typeof finalBody.credits_charged === 'number' ? finalBody.credits_charged : reserveCr);

  _snapshot.spentCredits = Math.round((_snapshot.spentCredits + deducted) * 1000) / 1000;
  if (typeof _snapshot.creditsRemaining === 'number') {
    _snapshot.creditsRemaining = Math.max(0, Math.round((_snapshot.creditsRemaining - deducted) * 100) / 100);
    _snapshot.creditsNote = `${_snapshot.creditsRemaining.toLocaleString('ko-KR')} cr`;
  }
  _snapshot.state = 'generation_succeeded';

  const nowIso = new Date().toISOString();
  const out = {
    ok: true,
    provider: 'factchat',
    request_id: requestId,
    event_slug: eventSlug,
    model: chosenModel,
    is_mock: false,
    deduplicated: false,
    aspect_ratio: aspectRatio || '16:9',
    direction_id: directionId,
    credits_charged: deducted,
    created_at: nowIso,
    mime: extracted.mime || 'image/png',
    bytes: extracted.bytes,
    provenance_ko: `서울대 FactChat 실시간 생성 원화 (${chosenModel} · ${nowIso.slice(0, 16).replace('T', ' ')})`,
    factchat: getEphemeralFactchatSnapshot(),
  };
  if (requestId) _completedByReqId.set(requestId, out);
  return out;
}
