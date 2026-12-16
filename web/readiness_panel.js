// 업무용 계정 준비(제작 1) 및 서울대 FactChat API 키 웹·로컬 통합 일회성(순수 메모리 전용) 연결 관리
// - 웹페이지(GitHub Pages)와 로컬 스튜디오(127.0.0.1) 구분 없이 동일한 '이번 작업용 API 키 입력칸'을 제공한다.
// - 복잡한 저장 옵션을 두지 않으며, API 키는 localStorage / sessionStorage / IndexedDB / 쿠키 / OS 키체인 /
//   URL / DOM value 속성 / conference.json / 게시용·백업용 ZIP 어디에도 저장하지 않는다.
// - 창을 닫거나 새로고침(pagehide / beforeunload)할 때, 또는 [지금 키 지우기]를 누르면 흔적 없이 즉시 소멸한다.

import { h } from './form.js';
import * as AI from './ai.js';
import { applyInstanceOrSessionMeta, scopedLsKey } from './storage_ns.js';
import {
  ALLOWED_FACTCHAT_GATEWAYS,
  connectAndVerifyEphemeralKey,
  getEphemeralFactchatSnapshot,
  hasEphemeralFactchatKey,
  syncEphemeralKeyFromLocalConnect,
  wipeEphemeralFactchatSession,
} from './factchat_ephemeral.js';

export const ORG_READINESS_KEY = 'conf-builder:org-readiness';

export const FACTCHAT_INTRO_QUOTE_KO =
  '이번 작업 동안만 메모리에서 사용하고, 창을 닫으면 흔적 없이 사라집니다. 브라우저·컴퓨터·GitHub·홈페이지 ZIP 어디에도 API 키를 저장하지 않습니다.';

export const FACTCHAT_STATUS_META = {
  disconnected: {
    code: 'disconnected',
    label: '미연결',
    badge: '미연결',
    tone: 'warn',
    badgeClass: 'warn',
    summary: '연결된 FactChat 키가 없습니다. 키 없이도 사진·갤러리·활자 표지와 공개 ZIP 제작은 모두 가능합니다.',
  },
  configured_unverified: {
    code: 'configured_unverified',
    label: '설정됨·미검증',
    badge: '설정됨·미검증',
    tone: 'warn',
    badgeClass: 'warn',
    summary: '이번 작업 메모리에 키가 준비되어 있으나 아직 [바로 연결 확인]을 실행하지 않았습니다.',
  },
  auth_verified: {
    code: 'auth_verified',
    label: '인증 확인',
    badge: '인증 확인',
    tone: 'ok',
    badgeClass: 'ok',
    summary: 'FactChat 게이트웨이 인증이 확인되었습니다(이번 작업 메모리 전용 · 창을 닫으면 자동 삭제).',
  },
  image_supported: {
    code: 'image_supported',
    label: '이미지 권한 확인',
    badge: '이미지 권한 확인',
    tone: 'ok',
    badgeClass: 'ok',
    summary: '현재 키에 허용된 이미지 생성 모델이 확인되었습니다(무료 조회 · 크레딧 차감 0 · 창을 닫으면 자동 삭제).',
  },
  generation_succeeded: {
    code: 'generation_succeeded',
    label: '생성 성공',
    badge: '생성 성공',
    tone: 'ok',
    badgeClass: 'ok',
    summary: '이번 작업에서 FactChat 이미지 생성 응답 수신 및 반영이 확인되었습니다.',
  },
  permission_or_quota_issue: {
    code: 'permission_or_quota_issue',
    label: '권한·한도 확인 필요',
    badge: '권한·한도 확인 필요',
    tone: 'bad',
    badgeClass: 'bad',
    summary: '키 만료·비활성, 이미지 생성 모델 권한 미허용, 조직 정책 또는 크레딧 잔액·한도를 확인해야 합니다.',
  },
};

const HTTPS = 'https' + '://';

export const OFFICIAL_FACTCHAT_GATEWAYS = [
  [ALLOWED_FACTCHAT_GATEWAYS[0], '공식 게이트웨이 1 · factchat-cloud.mindlogic.ai/v1/gateway'],
  [ALLOWED_FACTCHAT_GATEWAYS[1], '공식 게이트웨이 2 · api.baze.co/v1/gateway'],
];

export const SNU_KEY_GUIDE_6_STEPS = [
  {
    step: 1,
    desc: '서울대 포털(my.snu.ac.kr) 로그인 후 본인이 사용할 수 있는 스누챗(SNUChat)·FactChat에 접속합니다.',
    verify: '소속과 계정을 확인합니다. 메뉴가 없으면 소속 기관 담당자에게 이용 권한을 문의합니다.',
  },
  {
    step: 2,
    desc: '화면 왼쪽 아래의 API Gateway(API 키 관리) 메뉴를 엽니다.',
    verify: '메뉴가 보이지 않으면 웹 채팅 이용 권한과 API 권한을 따로 확인합니다.',
  },
  {
    step: 3,
    desc: '‘학회 홈페이지 작업용’ 키를 발급받아 안전한 개인 메모장에 보관합니다.',
    verify: '키 전체가 보이는 화면은 캡처하거나 메신저·공유 문서·GitHub에 올리지 않습니다.',
  },
  {
    step: 4,
    desc: '스튜디오 상단 [서울대 FactChat API 키 연결]을 눌러 ‘이번 작업용 API 키 입력칸’에 붙여넣습니다.',
    verify: '웹페이지와 내 PC 로컬 스튜디오 어디서든 저장 없이 이번 작업 메모리에만 연결됩니다.',
  },
  {
    step: 5,
    desc: '[바로 연결 확인 (0 크레딧)]을 눌러 인증과 허용된 모델을 무료로 확인합니다.',
    verify: '이 단계에서는 이미지를 생성하거나 크레딧을 차감하지 않습니다.',
  },
  {
    step: 6,
    desc: '작업이 끝나면 창을 닫거나 [지금 키 지우기]를 누릅니다.',
    verify: '창을 닫으면 스튜디오 메모리에서 흔적 없이 사라집니다. 키 유출이 의심될 때는 스누챗 API Gateway에서 키 자체를 폐기하세요.',
  },
];

export const GOOGLE_WORK_ACCOUNT_REQUEST_TEMPLATE = `[업무용 Google 계정 / 공유 드라이브 이용 협조 요청]
안녕하세요. 학술행사 홈페이지 및 참가 신청 자료를 담당자 변경 이후에도 기관 자산으로 안전하게 보존·인계하기 위해, 소속 기관에서 제공하거나 승인한 업무용 Google 계정(또는 학과·연구단 Google Workspace 공유 드라이브 폴더 권한) 이용 방법을 안내받고자 합니다.
개인 계정이나 공동 비밀번호 방식 대신 기관 정책에 맞는 계정·공유 드라이브 절차 확인을 부탁드립니다. 감사합니다.`;

export const readinessUiState = {
  modalOpen: false,
  helpModalOpen: false,
  forceExpanded: false,
  expandedCard: '',
  highlightCard: '',
  showKeySteps: false,
  showConnectForm: false,
  showImageModelsList: false,
  replaceKeyMode: false,
  storageChoice: 'session', // 일회성 메모리 전용 고정
  prepHowtoOpen: { github: false, google: false, factchat: false },
  prepStepExpandedOnce: false,
  busyAction: '',
  actionFeedback: '',
  actionFeedbackKind: 'info',
  serverConnected: false,
  serverAccessDeniedReason: '',
  sessionToken: '',
  osFamily: 'web',
  profileId: 'default',
  port: 8765,
  portChangedFromDefault: false,
  keychainSupported: false,
  secretStoreAvailable: false,
  secretStoreBackendId: 'memory_only',
  secretStoreLabelKo: '이번 작업만 사용(메모리 전용)',
  secretStoreReasonKo: '',
  hasSavedOsKey: false,
  legacyMacosKeyDetected: false,
  envKeyIgnored: false,
  factchat: {
    configured: false,
    state: 'disconnected',
    configuredSource: '',
    gatewayBase: OFFICIAL_FACTCHAT_GATEWAYS[0][0],
    imageModels: [],
    recommendedModel: '',
    llmModelCount: 0,
    creditsRemaining: null,
    creditsNote: '확인 불가',
    lastErrorKo: '',
    saveWarningKo: '',
    lastCheckedAt: '',
    shareTextConsent: true,
  },
};

export function syncEphemeralToReadinessState() {
  const snap = getEphemeralFactchatSnapshot();
  const stCode = FACTCHAT_STATUS_META[snap.state] ? snap.state : (snap.configured ? 'auth_verified' : 'disconnected');
  readinessUiState.factchat = Object.assign({}, readinessUiState.factchat, {
    configured: Boolean(snap.configured),
    state: stCode,
    configuredSource: snap.configured ? 'ephemeral_memory' : '',
    gatewayBase: String(snap.gatewayBase || readinessUiState.factchat.gatewayBase),
    imageModels: Array.isArray(snap.imageModels) ? snap.imageModels : [],
    recommendedModel: String(snap.recommendedModel || ''),
    llmModelCount: Number(snap.llmModelCount || 0),
    creditsRemaining: typeof snap.creditsRemaining === 'number' ? snap.creditsRemaining : null,
    creditsNote: String(snap.creditsNote || '확인 불가'),
    lastErrorKo: String(snap.lastErrorKo || ''),
    saveWarningKo: '',
    lastCheckedAt: String(snap.lastCheckedAt || ''),
    shareTextConsent: true,
  });
}

// 탭·창 닫기 또는 새로고침 시 브라우저 메모리 + 로컬 서버 메모리 즉시 자동 소거
let _unloadHandlersInstalled = false;
export function installFactchatUnloadWipeHandlers() {
  if (_unloadHandlersInstalled || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  _unloadHandlersInstalled = true;
  const wipeNow = () => {
    const hadServer = Boolean(readinessUiState.serverConnected && readinessUiState.sessionToken);
    const tok = readinessUiState.sessionToken;
    wipeEphemeralFactchatSession({
      notifyLocalServer: hadServer,
      localSessionToken: tok,
      useKeepalive: true,
    });
    readinessUiState.factchat.configured = false;
    readinessUiState.factchat.state = 'disconnected';
    readinessUiState.factchat.configuredSource = '';
    readinessUiState.factchat.imageModels = [];
    readinessUiState.factchat.recommendedModel = '';
  };
  window.addEventListener('pagehide', wipeNow);
  window.addEventListener('beforeunload', wipeNow);
}
installFactchatUnloadWipeHandlers();

export function sanitizeGithubOwnerName(raw) {
  return String(raw || '').trim().replace(/^@+/, '').replace(/[^A-Za-z0-9-]/g, '').replace(/^-+|-+$/g, '').slice(0, 39);
}

export function loadOrgReadiness() {
  let obj = {};
  try {
    obj = JSON.parse(localStorage.getItem(scopedLsKey(ORG_READINESS_KEY)) || '{}') || {};
  } catch (e) {
    obj = {};
  }
  const ghReady = Boolean(obj.githubOrgMemberReady && obj.githubRepoAdminReady) || obj.githubChoice === 'ready';
  const ggReady = Boolean(obj.googleWorkReady) || obj.googleChoice === 'ready';
  return {
    dismissedOrStarted: Boolean(obj.dismissedOrStarted),
    orgName: sanitizeGithubOwnerName(obj.orgName || ''),
    googleWorkReady: Boolean(obj.googleWorkReady || obj.googleChoice === 'ready'),
    githubOrgMemberReady: Boolean(obj.githubOrgMemberReady || obj.githubChoice === 'ready'),
    githubRepoAdminReady: Boolean(obj.githubRepoAdminReady || obj.githubChoice === 'ready'),
    githubChoice: obj.githubChoice || (ghReady ? 'ready' : ''),
    googleChoice: obj.googleChoice || (ggReady ? 'ready' : ''),
    factchatChoice: obj.factchatChoice || '',
    updatedAt: String(obj.updatedAt || ''),
  };
}

export function saveOrgReadiness(patch = {}) {
  const cur = loadOrgReadiness();
  const next = {
    dismissedOrStarted: patch.dismissedOrStarted !== undefined ? Boolean(patch.dismissedOrStarted) : cur.dismissedOrStarted,
    orgName: patch.orgName !== undefined ? sanitizeGithubOwnerName(patch.orgName) : cur.orgName,
    googleWorkReady: patch.googleWorkReady !== undefined ? Boolean(patch.googleWorkReady) : cur.googleWorkReady,
    githubOrgMemberReady: patch.githubOrgMemberReady !== undefined ? Boolean(patch.githubOrgMemberReady) : cur.githubOrgMemberReady,
    githubRepoAdminReady: patch.githubRepoAdminReady !== undefined ? Boolean(patch.githubRepoAdminReady) : cur.githubRepoAdminReady,
    githubChoice: patch.githubChoice !== undefined ? String(patch.githubChoice) : cur.githubChoice,
    googleChoice: patch.googleChoice !== undefined ? String(patch.googleChoice) : cur.googleChoice,
    factchatChoice: patch.factchatChoice !== undefined ? String(patch.factchatChoice) : cur.factchatChoice,
    updatedAt: new Date().toISOString(),
  };
  if (patch.githubChoice === 'ready') {
    next.githubOrgMemberReady = true;
    next.githubRepoAdminReady = true;
  } else if (patch.githubChoice === 'later' && patch.githubOrgMemberReady === undefined) {
    next.githubOrgMemberReady = false;
    next.githubRepoAdminReady = false;
  }
  if (patch.googleChoice === 'ready') {
    next.googleWorkReady = true;
  } else if (patch.googleChoice === 'later' && patch.googleWorkReady === undefined) {
    next.googleWorkReady = false;
  }
  try {
    localStorage.setItem(scopedLsKey(ORG_READINESS_KEY), JSON.stringify(next));
  } catch (e) { /* ignore */ }
  return next;
}

export function isAccountPrepAcknowledged() {
  const org = loadOrgReadiness();
  if (org.dismissedOrStarted) return true;
  const ghDone = org.githubChoice === 'ready' || org.githubChoice === 'later';
  const ggDone = org.googleChoice === 'ready' || org.googleChoice === 'later';
  const fcDone = org.factchatChoice === 'ready' || org.factchatChoice === 'later' || readinessUiState.factchat.configured;
  return Boolean(ghDone && ggDone && fcDone);
}

export function applyServerFactchatSnapshot(srvPayload) {
  if (!srvPayload || !srvPayload.ok) {
    readinessUiState.serverConnected = false;
    readinessUiState.sessionToken = '';
    readinessUiState.keychainSupported = false;
    readinessUiState.secretStoreAvailable = false;
    readinessUiState.secretStoreBackendId = 'memory_only';
    readinessUiState.secretStoreLabelKo = '이번 작업만 사용(메모리 전용)';
    readinessUiState.secretStoreReasonKo = '';
    readinessUiState.hasSavedOsKey = false;
    readinessUiState.legacyMacosKeyDetected = false;
    // 정적 웹(GitHub Pages)에서 브라우저 메모리에 연결된 일회성 키가 있으면 상태를 보존한다!
    if (hasEphemeralFactchatKey()) {
      syncEphemeralToReadinessState();
    } else {
      readinessUiState.factchat.configured = false;
      readinessUiState.factchat.state = 'disconnected';
      readinessUiState.factchat.configuredSource = '';
      readinessUiState.factchat.imageModels = [];
      readinessUiState.factchat.recommendedModel = '';
      readinessUiState.factchat.creditsRemaining = null;
      readinessUiState.factchat.creditsNote = '확인 불가';
    }
    return;
  }
  applyInstanceOrSessionMeta(srvPayload);
  readinessUiState.serverConnected = true;
  readinessUiState.serverAccessDeniedReason = '';
  if (srvPayload.session_token) readinessUiState.sessionToken = srvPayload.session_token;
  if (srvPayload.os_family) readinessUiState.osFamily = String(srvPayload.os_family);
  if (srvPayload.profile_id) readinessUiState.profileId = String(srvPayload.profile_id);
  if (srvPayload.port) readinessUiState.port = Number(srvPayload.port);
  readinessUiState.portChangedFromDefault = Boolean(srvPayload.port_changed_from_default);

  const fc = srvPayload.factchat || null;
  if (fc && typeof fc === 'object') {
    const storeAvail = Boolean(fc.secret_store_available !== undefined ? fc.secret_store_available : fc.keychain_supported);
    readinessUiState.keychainSupported = storeAvail;
    readinessUiState.secretStoreAvailable = storeAvail;
    readinessUiState.secretStoreBackendId = 'memory_only';
    readinessUiState.secretStoreLabelKo = String(fc.secret_store_label_ko || '운영체제 비밀 저장소');
    readinessUiState.secretStoreReasonKo = String(fc.secret_store_reason_ko || '');
    readinessUiState.hasSavedOsKey = Boolean(fc.has_saved_os_key);
    readinessUiState.legacyMacosKeyDetected = Boolean(fc.legacy_macos_key_detected);
    readinessUiState.envKeyIgnored = Boolean(fc.env_key_ignored);
    readinessUiState.storageChoice = 'session';

    const stCode = FACTCHAT_STATUS_META[fc.state] ? fc.state : (fc.configured ? 'configured_unverified' : 'disconnected');
    readinessUiState.factchat = Object.assign({}, readinessUiState.factchat, {
      configured: Boolean(fc.configured),
      state: stCode,
      configuredSource: fc.configured ? 'session_memory' : '',
      gatewayBase: String(fc.gateway_base || readinessUiState.factchat.gatewayBase),
      imageModels: Array.isArray(fc.image_models) ? fc.image_models : [],
      recommendedModel: String(fc.recommended_model || ''),
      llmModelCount: Number(fc.llm_model_count || 0),
      creditsRemaining: typeof fc.credits_remaining === 'number' ? fc.credits_remaining : null,
      creditsNote: String(fc.credits_note || (typeof fc.credits_remaining === 'number' ? `${fc.credits_remaining.toLocaleString('ko-KR')} cr` : '확인 불가')),
      lastErrorKo: String(fc.last_error_ko || ''),
      saveWarningKo: String(fc.save_warning_ko || ''),
      lastCheckedAt: String(fc.last_checked_at || ''),
      shareTextConsent: true,
    });
  }
}

export async function refreshFactchatSessionStatus() {
  installFactchatUnloadWipeHandlers();
  try {
    const r = await fetch('/api/session', { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) {
      let errObj = null;
      try { errObj = await r.json(); } catch (e) { /* ignore */ }
      applyServerFactchatSnapshot(null);
      if (r.status === 403 && errObj && errObj.error) {
        readinessUiState.serverAccessDeniedReason = String(errObj.error);
      }
      return readinessUiState;
    }
    const j = await r.json();
    applyServerFactchatSnapshot(j);
    return readinessUiState;
  } catch (e) {
    applyServerFactchatSnapshot(null);
    return readinessUiState;
  }
}

export async function postFactchatAction(path, body = {}) {
  if (!readinessUiState.serverConnected || !readinessUiState.sessionToken) {
    await refreshFactchatSessionStatus();
  }
  if (!readinessUiState.serverConnected || !readinessUiState.sessionToken) {
    throw new Error(readinessUiState.serverAccessDeniedReason || '로컬 스튜디오 서버에 연결되어 있지 않습니다.');
  }
  const r = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Studio-Session': readinessUiState.sessionToken,
    },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({ ok: false, error: `응답 해석 실패 (${r.status})` }));
  if (j && j.factchat) {
    applyServerFactchatSnapshot({
      ok: true,
      session_token: readinessUiState.sessionToken,
      os_family: readinessUiState.osFamily,
      profile_id: readinessUiState.profileId,
      port: readinessUiState.port,
      port_changed_from_default: readinessUiState.portChangedFromDefault,
      factchat: j.factchat,
    });
  }
  if (!r.ok || !j.ok) {
    throw new Error(j.error || `요청 처리 실패 (HTTP ${r.status})`);
  }
  return j;
}

export async function shutdownLocalStudioServer(hooks = {}) {
  const { toast = () => {}, onRerender = () => {} } = hooks;
  wipeEphemeralFactchatSession();
  const res = await postFactchatAction('/api/studio/shutdown', {});
  applyServerFactchatSnapshot(null);
  readinessUiState.actionFeedback = res.message_ko || '로컬 스튜디오 서버와 메모리 키를 안전하게 종료했습니다.';
  readinessUiState.actionFeedbackKind = 'info';
  toast(readinessUiState.actionFeedback);
  onRerender();
  return res;
}

export function openReadinessCard(targetCard, rerenderFn) {
  if (targetCard === 'factchat') {
    readinessUiState.modalOpen = true;
    readinessUiState.showConnectForm = true;
  } else {
    readinessUiState.forceExpanded = true;
    readinessUiState.highlightCard = targetCard || '';
  }
  if (typeof rerenderFn === 'function') rerenderFn();
}

export function renderReadinessReturnChip(targetCard, labelText, onRerender) {
  return h('button', {
    type: 'button',
    class: 'mini ghost readiness-jump-chip',
    text: labelText,
    onclick: () => openReadinessCard(targetCard, onRerender),
  });
}

function describeEnvironmentModeKo() {
  if (!readinessUiState.serverConnected) {
    return '웹 브라우저 메모리 전용 (저장 안 함)';
  }
  const osMap = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };
  const osName = osMap[readinessUiState.osFamily] || '내 PC';
  return `${osName} 로컬 메모리 전용 (저장 안 함)`;
}

// 웹·로컬 공통 일회성 '이번 작업용 API 키 입력칸' 핵심 패널
export function renderFactchatConnectionCore(hooks = {}) {
  const { onRerender = () => {}, toast = () => {}, onSkipKeyless = null, idPrefix = 'fc' } = hooks;
  const fc = readinessUiState.factchat;
  const meta = FACTCHAT_STATUS_META[fc.state] || FACTCHAT_STATUS_META.disconnected;
  const isLocal = Boolean(readinessUiState.serverConnected);
  const legacyBrowserInfo = AI.inspectLegacyBrowserKey();

  const box = h('div', { class: 'fc-core-panel fc-ephemeral-clean', id: `${idPrefix}-connection-core` });

  // 1) 상단 일회성·자동 소멸 안심 안내 배너
  box.appendChild(h('div', { class: 'fc-ephemeral-banner', id: `${idPrefix}-ephemeral-banner` }, [
    h('div', { class: 'fc-ephemeral-banner-head' }, [
      h('strong', { text: '이번 작업 동안만 메모리에서 사용하고, 창을 닫으면 흔적 없이 사라집니다.' }),
      h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap;margin:0' }, [
        h('span', { class: 'badge', id: `${idPrefix}-env-badge`, text: describeEnvironmentModeKo() }),
        h('span', {
          class: 'badge ' + meta.badgeClass,
          id: idPrefix === 'fc' ? 'factchat-status-badge' : `${idPrefix}-status-badge`,
          'data-fc-state': fc.state,
          text: meta.label,
        }),
      ]),
    ]),
    h('p', {
      class: 'fc-ephemeral-banner-sub',
      text: '복잡한 저장 옵션 없이 지금 열린 화면의 메모리에만 잠시 연결됩니다. 브라우저 · 컴퓨터 · GitHub · 배포 ZIP 어디에도 남지 않으며, 탭을 닫거나 새로고침하면 자동으로 지워집니다.',
    }),
  ]));

  // (예외 정리) 예전 버전에서 브라우저나 로컬 OS에 남겨 둔 키가 감지된 경우에만 1클릭 삭제 제공
  if (legacyBrowserInfo.hasLegacyFactchatKey) {
    box.appendChild(h('div', { class: 'msg warn', id: 'legacy-factchat-key-notice', style: 'margin-top:10px' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:0' }, [
        h('span', { text: '이전 버전에서 브라우저에 남아 있던 키 흔적이 감지되었습니다(자동 로드 안 함).' }),
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-wipe-legacy-factchat-key',
          text: '브라우저 잔존 키 삭제',
          onclick: () => {
            AI.clearLegacyFactchatBrowserKey();
            toast('브라우저에 남아 있던 이전 FactChat 키를 삭제했습니다.');
            onRerender();
          },
        }),
      ]),
    ]));
  }

  if (isLocal && readinessUiState.hasSavedOsKey) {
    box.appendChild(h('div', { class: 'msg warn', id: `${idPrefix}-legacy-os-key-cleanup`, style: 'margin-top:10px' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:0' }, [
        h('span', { text: `이전 버전에서 이 PC(${readinessUiState.secretStoreLabelKo})에 저장해 둔 키가 있습니다(자동 불러오기 안 함).` }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: `${idPrefix}-btn-delete-saved-os-key`,
          style: 'color:#b91c1c;border-color:#fca5a5',
          disabled: readinessUiState.busyAction ? 'disabled' : null,
          text: '이 PC에서 저장한 키 삭제',
          onclick: async () => {
            readinessUiState.busyAction = 'delete_os_key';
            onRerender();
            try {
              const res = await postFactchatAction('/api/factchat/delete-saved-key', { also_disconnect_memory: false });
              readinessUiState.actionFeedback = res.message_ko || '이전에 PC에 저장되어 있던 키를 완전히 삭제했습니다.';
              readinessUiState.actionFeedbackKind = 'info';
              toast(readinessUiState.actionFeedback);
            } catch (err) {
              toast(err.message, 'bad');
            } finally {
              readinessUiState.busyAction = '';
              onRerender();
            }
          },
        }),
      ]),
    ]));
  }

  // 2) 깔끔한 '이번 작업용 API 키 입력칸' (미연결 시 또는 키 교체 시)
  const showInputArea = !fc.configured || readinessUiState.replaceKeyMode;
  const keyInputId = idPrefix === 'fc' ? 'factchat-masked-key-input' : `${idPrefix}-masked-key-input`;
  const gwSelect = h('select', {
    class: 'f-input',
    id: `${idPrefix}-gateway-select`,
    onchange: (ev) => { readinessUiState.factchat.gatewayBase = ev.target.value; },
  }, OFFICIAL_FACTCHAT_GATEWAYS.map(([url, label]) => h('option', {
    value: url,
    selected: fc.gatewayBase === url ? 'selected' : null,
    text: label,
  })));

  const maskedInput = h('input', {
    type: 'password',
    class: 'f-input fc-clean-key-input',
    id: keyInputId,
    autocomplete: 'off',
    spellcheck: 'false',
    'data-lpignore': 'true',
    'data-1p-ignore': 'true',
    placeholder: readinessUiState.replaceKeyMode
      ? '교체할 새 서울대 FactChat API 키를 붙여넣으세요 (실패 시 기존 연결 유지)'
      : '서울대 스누챗·FactChat에서 복사한 API 키를 여기에 붙여넣으세요',
    'aria-label': '이번 작업용 서울대 FactChat API 키 입력칸',
    onkeydown: (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        handleConnectAndVerify();
      }
    },
  });

  const handleConnectAndVerify = async () => {
    const rawVal = showInputArea ? String(maskedInput.value || '').trim() : '';
    if (showInputArea) {
      maskedInput.value = ''; // 전송 즉시 입력칸에서 비움 (실패 시에도 DOM에 남지 않음)
    }
    const isReplacing = Boolean(readinessUiState.replaceKeyMode && fc.configured);

    if (showInputArea && !rawVal && !fc.configured) {
      toast('이번 작업용 API 키 입력칸에 발급받은 FactChat 키를 붙여넣어 주세요.', 'bad');
      return;
    }

    readinessUiState.busyAction = 'verify';
    onRerender();
    try {
      const selectedGw = gwSelect.value || readinessUiState.factchat.gatewayBase || OFFICIAL_FACTCHAT_GATEWAYS[0][0];
      if (isLocal && readinessUiState.sessionToken) {
        if (rawVal) {
          await postFactchatAction('/api/factchat/connect', {
            api_key: rawVal,
            gateway_base: selectedGw,
            persist_os_store: false, // 복잡한 저장 없이 항상 일회성 메모리 전용!
            share_text_consent: true,
            replace_mode: isReplacing,
            verify_on_replace: isReplacing,
          });
        }
        if (!(isReplacing && rawVal)) {
          const vRes = await postFactchatAction('/api/factchat/verify', {});
          readinessUiState.actionFeedback = vRes.message_ko || '이번 작업용 API 키 연결 확인을 마쳤습니다(창을 닫으면 자동 삭제).';
        } else {
          readinessUiState.actionFeedback = '새 키 인증을 확인하고 이번 작업용 키를 교체했습니다(창을 닫으면 자동 삭제).';
        }
        if (rawVal) {
          syncEphemeralKeyFromLocalConnect(rawVal, readinessUiState.factchat.gatewayBase);
        }
      } else {
        // 공개 웹(GitHub Pages) 또는 정적 실행: 브라우저 순수 메모리에서 직접 검증
        const res = await connectAndVerifyEphemeralKey({
          apiKey: rawVal,
          gatewayBase: selectedGw,
          replaceMode: isReplacing,
        });
        syncEphemeralToReadinessState();
        readinessUiState.actionFeedback = res.message_ko || '이번 작업용 API 키 연결 확인을 마쳤습니다.';
      }

      readinessUiState.replaceKeyMode = false;
      readinessUiState.actionFeedbackKind = readinessUiState.factchat.state === 'permission_or_quota_issue' ? 'warn' : 'ok';
      saveOrgReadiness({ factchatChoice: 'ready' });
      toast(readinessUiState.actionFeedback, readinessUiState.actionFeedbackKind === 'warn' ? 'bad' : 'ok');
    } catch (err) {
      if (!isLocal && !isReplacing) {
        syncEphemeralToReadinessState();
      }
      readinessUiState.actionFeedback = err.message;
      readinessUiState.actionFeedbackKind = 'bad';
      toast(err.message, 'bad');
    } finally {
      readinessUiState.busyAction = '';
      onRerender();
    }
  };

  const handleDisconnectNow = async () => {
    readinessUiState.busyAction = 'disconnect';
    onRerender();
    try {
      wipeEphemeralFactchatSession();
      if (isLocal && readinessUiState.sessionToken) {
        await postFactchatAction('/api/factchat/disconnect', { clear_os_store: false });
      } else {
        syncEphemeralToReadinessState();
      }
      readinessUiState.replaceKeyMode = false;
      readinessUiState.showImageModelsList = false;
      readinessUiState.actionFeedback = '메모리에서 API 키를 즉시 지우고 연결을 해제했습니다.';
      readinessUiState.actionFeedbackKind = 'info';
      toast(readinessUiState.actionFeedback);
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      readinessUiState.busyAction = '';
      onRerender();
    }
  };

  if (showInputArea) {
    box.appendChild(h('div', { class: 'fc-clean-entry-card', id: `${idPrefix}-clean-entry-card` }, [
      h('label', { class: 'fc-clean-label', for: keyInputId }, [
        h('span', {
          class: 'fc-clean-label-title',
          text: readinessUiState.replaceKeyMode ? '교체할 이번 작업용 API 키 입력칸' : '이번 작업용 API 키 입력칸',
        }),
        h('span', { class: 'fc-clean-label-hint', text: '입력 즉시 가려지며 연결 후 입력칸에서 바로 비워집니다' }),
      ]),
      maskedInput,
      h('div', { class: 'row fc-clean-actions', style: 'margin-top:10px;gap:8px;flex-wrap:wrap;align-items:center' }, [
        h('button', {
          type: 'button',
          class: 'btn',
          id: idPrefix === 'fc' ? 'btn-verify-factchat' : `${idPrefix}-btn-verify-factchat`,
          disabled: readinessUiState.busyAction ? 'disabled' : null,
          text: readinessUiState.busyAction === 'verify'
            ? '연결 확인 중…'
            : (readinessUiState.replaceKeyMode ? '새 키 확인 후 교체 (0 크레딧)' : '바로 연결 확인 (0 크레딧)'),
          onclick: () => handleConnectAndVerify(),
        }),
        readinessUiState.replaceKeyMode ? h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: `${idPrefix}-btn-cancel-replace`,
          text: '교체 취소 (기존 키 유지)',
          onclick: () => {
            maskedInput.value = '';
            readinessUiState.replaceKeyMode = false;
            onRerender();
          },
        }) : null,
        onSkipKeyless && !readinessUiState.replaceKeyMode ? h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: `${idPrefix}-btn-skip-keyless`,
          text: '키 없이 제작 계속하기',
          onclick: () => {
            saveOrgReadiness({ factchatChoice: 'later' });
            onSkipKeyless();
          },
        }) : null,
      ]),
    ]));
  } else {
    box.appendChild(h('div', { class: 'fc-connected-clean-card', id: `${idPrefix}-connected-card` }, [
      h('div', { class: 'fc-connected-clean-head' }, [
        h('div', {}, [
          h('strong', { text: '이번 작업용 API 키가 메모리에 연결되어 있습니다' }),
          h('div', {
            class: 'f-help',
            style: 'margin:3px 0 0',
            text: `허용 이미지 모델 ${fc.imageModels.length}개${fc.recommendedModel ? ` (추천: ${fc.recommendedModel})` : ''} · 텍스트 모델 ${fc.llmModelCount || 0}개 · 잔액: ${(fc.creditsNote || '확인 불가').replace(/ cr$/, '\u00a0cr')}`,
          }),
          h('div', {
            class: 'f-help',
            style: 'margin:2px 0 0;color:#0f766e',
            text: '어디에도 저장되지 않았으며, 이 창을 닫거나 새로고침하면 흔적 없이 사라집니다.',
          }),
        ]),
      ]),
      h('div', { class: 'row', style: 'margin-top:10px;gap:8px;flex-wrap:wrap;align-items:center' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: idPrefix === 'fc' ? 'btn-disconnect-factchat' : `${idPrefix}-btn-disconnect-session`,
          style: 'background:#fff1f2;color:#be123c;border:1px solid #fecdd3',
          disabled: readinessUiState.busyAction ? 'disabled' : null,
          text: '지금 키 지우기 (연결 끊기)',
          onclick: () => handleDisconnectNow(),
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: `${idPrefix}-btn-open-replace-key`,
          text: '키 교체',
          onclick: () => {
            readinessUiState.replaceKeyMode = true;
            onRerender();
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: `${idPrefix}-btn-show-image-models`,
          'aria-expanded': readinessUiState.showImageModelsList ? 'true' : 'false',
          text: readinessUiState.showImageModelsList ? '이미지 모델 목록 접기' : '사용 가능한 이미지 모델 보기',
          onclick: () => {
            readinessUiState.showImageModelsList = !readinessUiState.showImageModelsList;
            onRerender();
          },
        }),
      ]),
    ]));
  }

  // 사용 가능한 이미지 모델 목록 패널
  if (readinessUiState.showImageModelsList && fc.configured) {
    const models = fc.imageModels || [];
    box.appendChild(h('div', { class: 'box fc-models-box', id: `${idPrefix}-image-models-panel`, style: 'margin-top:10px' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;margin:0' }, [
        h('b', { text: `허용된 이미지 생성 모델 (${models.length}개) · 잔액: ${fc.creditsNote || '확인 불가'}` }),
        fc.recommendedModel ? h('span', { class: 'badge ok', text: `추천: ${fc.recommendedModel}` }) : null,
      ]),
      models.length > 0
        ? h('ul', { style: 'margin:8px 0 6px;padding-left:18px;font-size:12.5px' },
          models.map((m) => h('li', { text: `${m.id}${m.id === fc.recommendedModel ? ' (스튜디오 기본 추천)' : ''}` })))
        : h('p', { class: 'f-help', style: 'margin:6px 0', text: '현재 키에 허용된 이미지 생성 모델이 조회되지 않았습니다. 텍스트 문서 정리나 기본 사진·활자 표지는 그대로 사용할 수 있습니다.' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '실제 AI 그림 생성은 [홈페이지 제작 → 3. 대표 이미지와 디자인]에서 예상 사용량을 확인한 뒤 직접 버튼을 눌렀을 때만 실행됩니다.' }),
    ]));
  }

  // 상태 메시지 / 오류 안내
  if (fc.lastErrorKo) {
    box.appendChild(h('div', { class: 'msg warn', id: `${idPrefix}-error-msg`, style: 'margin-top:10px;margin-bottom:0', text: fc.lastErrorKo }));
  } else if (readinessUiState.actionFeedback && !(fc.configured && !readinessUiState.replaceKeyMode && readinessUiState.actionFeedbackKind === 'ok')) {
    box.appendChild(h('div', {
      class: 'msg ' + (readinessUiState.actionFeedbackKind === 'bad' ? 'bad' : (readinessUiState.actionFeedbackKind === 'warn' ? 'warn' : 'ok-box')),
      id: `${idPrefix}-feedback-msg`,
      style: 'margin-top:10px;margin-bottom:0',
      text: readinessUiState.actionFeedback,
    }));
  }

  // 3) 접혀 있는 보조 도움말 (스누챗 키 발급 방법 및 게이트웨이 선택)
  box.appendChild(h('details', { class: 'fc-clean-help-drawer', style: 'margin-top:12px' }, [
    h('summary', { text: '스누챗 API 키 발급 방법 · 게이트웨이 주소 설정 (필요할 때만 펼치기)' }),
    h('div', { class: 'fc-clean-help-body' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 8px' }, [
        h('span', { class: 'f-help', style: 'margin:0', text: '서울대 포털 로그인 → 스누챗 → 왼쪽 아래 [API Gateway]에서 전용 키를 발급받아 복사합니다.' }),
        h('a', {
          class: 'mini ghost',
          href: `${HTTPS}my.snu.ac.kr/`,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: '서울대 포털(스누챗) 열기 ↗',
        }),
      ]),
      h('label', { class: 'f-label', style: 'margin-bottom:8px' }, ['공식 FactChat 게이트웨이 주소', gwSelect]),
      h('table', { class: 'readiness-steps-table' }, [
        h('thead', {}, [h('tr', {}, [h('th', { text: '순서' }), h('th', { text: '발급 및 일회성 연결' }), h('th', { text: '보안 안내' })])]),
        h('tbody', {}, SNU_KEY_GUIDE_6_STEPS.map((row) => h('tr', {}, [
          h('td', { class: 'step-num-cell', text: String(row.step) }),
          h('td', { text: row.desc }),
          h('td', { text: row.verify }),
        ]))),
      ]),
    ]),
  ]));

  return box;
}

// 상단 [서울대 FactChat API 키 연결] 원클릭 모달 (웹·로컬 구분 없이 동일한 깔끔한 일회성 입력창)
export function renderFactchatKeyModal(hooks = {}) {
  if (!readinessUiState.modalOpen) return null;
  const { onRerender = () => {}, toast = () => {}, onShutdownStudio = null } = hooks;
  const close = () => {
    readinessUiState.modalOpen = false;
    readinessUiState.replaceKeyMode = false;
    onRerender();
  };

  return h('div', {
    class: 'studio-modal-backdrop',
    id: 'factchat-key-modal-backdrop',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'factchat-modal-title',
    onclick: (ev) => { if (ev.target === ev.currentTarget) close(); },
  }, [
    h('div', { class: 'studio-modal-card fc-clean-modal-card', id: 'factchat-key-modal' }, [
      h('div', { class: 'studio-modal-head' }, [
        h('div', {}, [
          h('span', { class: 'starter-eyebrow', text: '웹 · 내 PC 공통 · 저장하지 않는 일회성 연결' }),
          h('h2', { id: 'factchat-modal-title', style: 'margin:2px 0 0;font-size:19px', text: '서울대 FactChat API 키 연결' }),
        ]),
        h('div', { class: 'row', style: 'gap:6px;margin:0' }, [
          readinessUiState.serverConnected && onShutdownStudio ? h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-modal-shutdown-studio',
            text: '로컬 서버 종료',
            onclick: () => onShutdownStudio(),
          }) : null,
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-close-factchat-modal',
            text: '닫기',
            onclick: close,
          }),
        ]),
      ]),
      renderFactchatConnectionCore({
        idPrefix: 'fc',
        onRerender,
        toast,
        onSkipKeyless: () => {
          close();
          toast('API 키 없이 제작을 계속합니다. 기본 샘플 사진·내 사진 업로드·활자 표지와 ZIP 저장은 모두 무료로 가능합니다.');
        },
      }),
    ]),
  ]);
}

// 제작 1 — 업무용 계정 준비 ('먼저 홈페이지를 누가 관리할지 정해 주세요')
export function renderCreationStep1AccountPrep(hooks = {}) {
  const { onRerender = () => {}, onOrgChanged = () => {}, onProceedNext = null, toast = () => {} } = hooks;
  const org = loadOrgReadiness();
  const fc = readinessUiState.factchat;
  const fcMeta = FACTCHAT_STATUS_META[fc.state] || FACTCHAT_STATUS_META.disconnected;

  const wrap = h('section', { class: 'create-step1-prep', id: 'create-step1-account-prep', 'aria-label': '제작 1. 업무용 계정 준비' });

  const alreadyAck = isAccountPrepAcknowledged();
  if (alreadyAck && !readinessUiState.prepStepExpandedOnce) {
    wrap.appendChild(h('div', { class: 'box prep-returning-banner', id: 'prep-returning-summary' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap' }, [
        h('div', {}, [
          h('b', { text: '이전에 확인한 업무용 계정 준비 설정이 유지되고 있습니다' }),
          h('div', {
            class: 'f-help',
            style: 'margin:3px 0 0',
            text: [
              `GitHub 기관: ${org.githubChoice === 'ready' ? (org.orgName ? `준비됨 (${org.orgName})` : '사용자 확인됨') : '나중에'}`,
              `Google 업무 계정: ${org.googleChoice === 'ready' ? '사용자 확인됨' : '나중에'}`,
              `FactChat(일회성·선택): ${fc.configured ? `이번 작업 연결됨 (${fcMeta.label})` : '미연결(필요할 때만 입력)'}`,
            ].join(' · '),
          }),
        ]),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-reopen-prep-cards',
            text: '준비 항목 다시 보기·변경',
            onclick: () => {
              readinessUiState.prepStepExpandedOnce = true;
              onRerender();
            },
          }),
          onProceedNext ? h('button', {
            type: 'button',
            class: 'btn',
            id: 'btn-prep-fast-next',
            text: '다음: 2. 행사 형태 고르기 →',
            onclick: () => onProceedNext(),
          }) : null,
        ]),
      ]),
    ]));
    return wrap;
  }

  wrap.appendChild(h('div', { class: 'prep-question-lead' }, [
    h('h3', { class: 'wiz-question-heading', text: '먼저 홈페이지를 누가 관리할지 정해 주세요' }),
    h('p', { class: 'f-help', style: 'margin:4px 0 12px', text: '담당자가 바뀌어도 학회·학과 자산이 끊기지 않도록 기관 공간을 확인합니다. 아직 계정이 없어도 [나중에]를 눌러 홈페이지 시안과 ZIP 파일을 먼저 만들 수 있습니다.' }),
  ]));

  const makeChoiceTriplet = (cardKey, currentChoice, onPickChoice) => {
    const howtoOpen = Boolean(readinessUiState.prepHowtoOpen[cardKey]);
    return h('div', { class: 'prep-triplet-btns', role: 'group' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm' + (currentChoice === 'ready' ? '' : ' ghost'),
        id: `btn-prep-${cardKey}-ready`,
        'data-prep-choice': 'ready',
        'aria-pressed': currentChoice === 'ready' ? 'true' : 'false',
        text: '준비했어요',
        onclick: () => { readinessUiState.prepStepExpandedOnce = true; onPickChoice('ready'); },
      }),
      h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        id: `btn-prep-${cardKey}-howto`,
        'aria-expanded': howtoOpen ? 'true' : 'false',
        text: howtoOpen ? '준비 방법 접기' : '준비 방법',
        onclick: () => {
          readinessUiState.prepHowtoOpen[cardKey] = !howtoOpen;
          onRerender();
        },
      }),
      h('button', {
        type: 'button',
        class: 'btn-sm' + (currentChoice === 'later' ? '' : ' ghost'),
        id: `btn-prep-${cardKey}-later`,
        'data-prep-choice': 'later',
        'aria-pressed': currentChoice === 'later' ? 'true' : 'false',
        text: '나중에',
        onclick: () => { readinessUiState.prepStepExpandedOnce = true; onPickChoice('later'); },
      }),
    ]);
  };

  // 카드 1: GitHub 기관 공간
  const orgInp = h('input', {
    type: 'text',
    class: 'f-input',
    id: 'readiness-org-name-input',
    value: org.orgName,
    spellcheck: 'false',
    placeholder: '예: snu-math-conf 또는 example-lab (영문·숫자·하이픈)',
    onchange: (ev) => {
      const cleaned = sanitizeGithubOwnerName(ev.target.value);
      ev.target.value = cleaned;
      saveOrgReadiness({ orgName: cleaned });
      onOrgChanged(cleaned);
      if (cleaned) toast(`GitHub 기관 조직명(${cleaned})을 기록했습니다. 홈페이지 운영 단계에서 기본 소유자로 제안됩니다.`);
    },
  });

  const ghCard = h('article', { class: 'box prep-account-card', id: 'prep-card-github' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap' }, [
      h('div', { style: 'flex:1;min-width:210px' }, [
        h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
          h('b', { style: 'font-size:15px', text: '1. GitHub 기관 공간 (Organization)' }),
          h('span', {
            class: 'badge ' + (org.githubChoice === 'ready' ? 'ok' : 'warn'),
            id: 'prep-badge-github',
            text: org.githubChoice === 'ready'
              ? `사용자 준비 체크됨${org.orgName ? ` (${org.orgName})` : ''}`
              : (org.githubChoice === 'later' ? '나중에 설정' : '미선택 · 시스템 직접 권한 미검증'),
          }),
        ]),
        h('p', { class: 'f-help', style: 'margin:4px 0 8px', text: '용도: 완성한 정적 홈페이지를 무료로 인터넷에 공개하는 기관 저장소입니다. 비밀번호를 공유하지 않고 담당자별 본인 계정으로 조직(Organization)에 참여해 관리합니다.' }),
      ]),
      makeChoiceTriplet('github', org.githubChoice, (c) => {
        saveOrgReadiness({ githubChoice: c });
        onRerender();
      }),
    ]),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:4px' }, [
      h('a', { class: 'mini ghost', href: `${HTTPS}github.com/login`, target: '_blank', rel: 'noopener noreferrer', id: 'link-github-login', text: 'GitHub 로그인 ↗' }),
      h('a', { class: 'mini ghost', href: `${HTTPS}github.com/settings/organizations`, target: '_blank', rel: 'noopener noreferrer', id: 'link-github-orgs', text: '내 조직 확인 ↗' }),
    ]),
    (org.githubChoice === 'ready' || readinessUiState.prepHowtoOpen.github || org.orgName) ? h('div', { style: 'margin-top:10px' }, [
      h('label', { class: 'f-label', for: 'readiness-org-name-input' }, [
        '학회·학과·부서 GitHub 조직명 (선택 · 홈페이지 운영 단계와 공유)',
        orgInp,
      ]),
    ]) : null,
    readinessUiState.prepHowtoOpen.github ? h('div', { class: 'prep-howto-drawer', style: 'margin-top:10px' }, [
      h('ul', { class: 'readiness-notes-list' }, [
        h('li', { text: '1) 담당자 본인의 업무 이메일로 GitHub에 로그인합니다(공용 아이디·비밀번호 공유 금지).' }),
        h('li', { text: '2) [내 조직 확인]에서 소속 학회·학과 Organization이 보이는지, 새 저장소 생성 권한이 있는지 확인합니다.' }),
        h('li', { text: '3) 실제 행사 저장소 생성은 제작 완료 후 [홈페이지 운영]에서 안내합니다.' }),
      ]),
    ]) : null,
  ]);
  wrap.appendChild(ghCard);

  // 카드 2: Google 업무용 계정
  const ggCard = h('article', { class: 'box prep-account-card', id: 'prep-card-google' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap' }, [
      h('div', { style: 'flex:1;min-width:210px' }, [
        h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
          h('b', { style: 'font-size:15px', text: '2. Google 업무용 계정 (Forms · Sheets 응답 관리)' }),
          h('span', {
            class: 'badge ' + (org.googleChoice === 'ready' ? 'ok' : 'warn'),
            id: 'prep-badge-google',
            text: org.googleChoice === 'ready' ? '사용자 준비 체크됨' : (org.googleChoice === 'later' ? '나중에 설정' : '미선택'),
          }),
        ]),
        h('p', { class: 'f-help', style: 'margin:4px 0 8px', text: '용도: 참가 신청 설문지(Google Forms)와 응답 시트(Google Sheets), 수정용 백업 ZIP을 보관합니다. 참가 신청을 받지 않는 행사는 [나중에]를 고르세요.' }),
      ]),
      makeChoiceTriplet('google', org.googleChoice, (c) => {
        saveOrgReadiness({ googleChoice: c });
        onRerender();
      }),
    ]),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:4px' }, [
      h('a', { class: 'mini ghost', href: `${HTTPS}accounts.google.com/`, target: '_blank', rel: 'noopener noreferrer', id: 'link-google-work-login', text: 'Google 계정 확인 ↗' }),
      h('button', {
        type: 'button',
        class: 'mini ghost',
        id: 'btn-copy-google-req-template',
        text: '기관 업무용 계정 협조 요청 문구 복사',
        onclick: async () => {
          await navigator.clipboard.writeText(GOOGLE_WORK_ACCOUNT_REQUEST_TEMPLATE);
          toast('기관 담당자에게 보낼 업무용 Google 계정 요청 문구를 복사했습니다.');
        },
      }),
    ]),
    readinessUiState.prepHowtoOpen.google ? h('div', { class: 'prep-howto-drawer', style: 'margin-top:10px' }, [
      h('ul', { class: 'readiness-notes-list' }, [
        h('li', { text: '1) 기관이 제공·승인한 업무용 Google 계정으로 로그인하고 응답 관리 담당자를 정합니다.' }),
        h('li', { text: '2) 공유 드라이브(Shared Drive)가 있다면 설문지와 응답 스프레드시트를 기관 공유 폴더에 두어 인계 누락을 막습니다.' }),
        h('li', { text: '3) 실제 설문지 링크 연결은 [제작 5. 참가 신청과 Google 연동]에서 단계별로 진행합니다.' }),
      ]),
    ]) : null,
  ]);
  wrap.appendChild(ggCard);

  // 카드 3: 선택 사항인 FactChat (일회성 입력)
  const sysVerifiedFc = ['auth_verified', 'image_supported', 'generation_succeeded'].includes(fc.state);
  const fcCard = h('article', { class: 'box prep-account-card', id: 'prep-card-factchat' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap' }, [
      h('div', { style: 'flex:1;min-width:210px' }, [
        h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
          h('b', { style: 'font-size:15px', text: '3. 서울대 FactChat API 키 (선택 사항 · 이번 작업만 연결)' }),
          h('span', {
            class: 'badge ' + (sysVerifiedFc ? 'ok' : 'warn'),
            id: 'prep-badge-factchat-system',
            text: `현재 상태: ${fcMeta.label}`,
          }),
          org.factchatChoice ? h('span', {
            class: 'badge',
            text: org.factchatChoice === 'later' ? '사진·활자로 먼저 진행' : '사용자 체크됨',
          }) : null,
        ]),
        h('p', { class: 'f-help', style: 'margin:4px 0 8px', text: '용도: AI 표지 그림 생성이나 문서 정리가 필요할 때만 이번 작업용으로 붙여넣어 쓰고, 창을 닫으면 흔적 없이 사라집니다. 샘플 사진 8장·내 사진·활자 디자인은 키 없이 바로 진행됩니다.' }),
      ]),
      makeChoiceTriplet('factchat', org.factchatChoice || (sysVerifiedFc ? 'ready' : ''), (c) => {
        saveOrgReadiness({ factchatChoice: c });
        if (c === 'ready' && !fc.configured) {
          readinessUiState.prepHowtoOpen.factchat = true;
        }
        onRerender();
      }),
    ]),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:6px' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-prep-open-factchat-connect',
        text: fc.configured ? '이번 작업 연결 상태 · 키 지우기' : '이번 작업용 API 키 입력칸 열기',
        onclick: () => {
          readinessUiState.prepHowtoOpen.factchat = !readinessUiState.prepHowtoOpen.factchat;
          onRerender();
        },
      }),
    ]),
    readinessUiState.prepHowtoOpen.factchat ? h('div', { style: 'margin-top:10px' }, [
      renderFactchatConnectionCore({
        idPrefix: 'prep-fc',
        onRerender,
        toast,
        onSkipKeyless: () => {
          saveOrgReadiness({ factchatChoice: 'later' });
          readinessUiState.prepHowtoOpen.factchat = false;
          onRerender();
        },
      }),
    ]) : null,
  ]);
  wrap.appendChild(fcCard);

  wrap.appendChild(h('details', { class: 'step-structured-help', style: 'margin-top:10px' }, [
    h('summary', { text: '도움말 · 무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' }),
    h('div', { class: 'step-structured-help-body' }, [
      h('p', {}, [h('b', { text: '무엇을 하나요: ' }), '행사 홈페이지를 개인 계정이 아닌 학회·부서 공간으로 관리할 담당 계정 준비 여부를 정합니다.']),
      h('p', {}, [h('b', { text: '성공하면 어떻게 보이나요: ' }), '각 항목이 ‘사용자 준비 체크됨’ 또는 ‘나중에 설정’으로 기록되며, FactChat을 연결한 경우 이번 작업 동안만 연결 배지가 켜집니다.']),
      h('p', {}, [h('b', { text: '안 될 때: ' }), '지금 당장 계정이 없어도 모두 [나중에]를 누르고 다음 단계로 이동해 홈페이지 시안과 게시용 ZIP까지 완성할 수 있습니다.']),
    ]),
  ]));

  return wrap;
}

// 레거시 12탭 '시작하기(start)' 호환용 준비 패널
export function renderReadinessPanel(hooks = {}) {
  const { onRerender = () => {}, toast = () => {} } = hooks;
  const fc = readinessUiState.factchat;
  const meta = FACTCHAT_STATUS_META[fc.state] || FACTCHAT_STATUS_META.disconnected;

  const outer = h('section', {
    class: 'compact-factchat-first-bar',
    id: 'studio-readiness-section',
    'aria-label': '서울대 FactChat API 키 및 사전 준비 안내',
  });

  const keyBar = h('div', { class: 'fc-compact-row' }, [
    h('div', { class: 'fc-compact-label-col' }, [
      h('div', { class: 'fc-compact-title-line' }, [
        h('b', { text: '서울대 FactChat API 키 연결' }),
        h('span', {
          class: 'badge ' + meta.badgeClass,
          id: 'factchat-compact-badge',
          text: `${meta.label} · 저장 안 함`,
        }),
      ]),
      h('div', { class: 'fc-compact-sub', text: '웹·로컬 구분 없이 이번 작업 동안만 메모리에 연결하고 창을 닫으면 사라집니다.' }),
    ]),
    h('div', { class: 'fc-compact-ctrl-col' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-open-factchat-modal-inline',
        text: fc.configured ? '연결 상태 · 키 지우기' : '이번 작업용 API 키 입력',
        onclick: () => {
          readinessUiState.modalOpen = true;
          onRerender();
        },
      }),
    ]),
  ]);
  outer.appendChild(keyBar);
  outer.appendChild(h('details', {
    class: 'fc-onboarding-1line',
    id: 'onboarding-1line-details',
    open: readinessUiState.forceExpanded ? 'open' : null,
  }, [
    h('summary', { text: '업무용 계정(GitHub 조직 · Google) 및 API 키 준비 확인 열기' }),
    h('div', { class: 'fc-onboarding-body' }, [
      renderCreationStep1AccountPrep({ onRerender, toast }),
    ]),
  ]));
  return outer;
}
