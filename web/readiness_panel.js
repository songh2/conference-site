// 업무용 계정 준비(제작 1) 및 서울대 FactChat API 키 안전 연결·OS별 비밀 저장 관리 (§2A-3, §3, §4 제작 1)
// - FactChat 키는 브라우저 저장소(localStorage / sessionStorage / cookie / URL / 진단 객체)에 절대 저장하지 않으며,
//   동일 출처 로컬 루프백 서버(127.0.0.1)로 1회 마스킹 전송 후 입력칸에서 즉시 비운다(실패 시에도 입력값 재출력 0건).
// - '저장됨', '인증 확인', '이미지 권한 확인', '생성 성공' 4단계를 엄격히 구분하며, 키 입력·불러오기만으로 인증 완료로 표시하지 않는다.
// - '이번 연결 끊기'(메모리만 해제·저장 키 보존), '이 PC에서 저장한 키 삭제'(현재 프로필 저장 항목 명시 삭제),
//   '키 교체'(새 키 검증 실패 시 기존 정상 키 보존), '키 없이 시작'을 분리한다.

import { h } from './form.js';
import * as AI from './ai.js';
import { applyInstanceOrSessionMeta, scopedLsKey, studioProfileState } from './storage_ns.js';

export const ORG_READINESS_KEY = 'conf-builder:org-readiness';

export const FACTCHAT_INTRO_QUOTE_KO =
  '자신의 서울대 스누챗에서 발급받은 API 키를 입력하세요. 저장을 선택하면 현재 컴퓨터의 로그인 계정에서 다시 사용할 수 있습니다. 공용 컴퓨터에서는 ‘이번 실행만 사용’을 선택하고 작업 후 스튜디오를 종료하세요. 키는 GitHub와 행사 홈페이지에 포함되지 않습니다.';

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
    summary: '로컬 서버에 키가 준비되어 있으나 아직 [연결 확인]을 실행하지 않았습니다(저장·불러오기만으로 인증 완료 처리하지 않음).',
  },
  auth_verified: {
    code: 'auth_verified',
    label: '인증 확인',
    badge: '인증 확인',
    tone: 'ok',
    badgeClass: 'ok',
    summary: 'FactChat 게이트웨이 인증이 확인되었습니다. 사용 가능한 이미지 생성 모델 권한을 함께 확인해 주세요.',
  },
  image_supported: {
    code: 'image_supported',
    label: '이미지 권한 확인',
    badge: '이미지 권한 확인',
    tone: 'ok',
    badgeClass: 'ok',
    summary: '현재 계정에 허용된 이미지 생성 모델이 확인되었습니다(무료 조회 · 크레딧 차감 0).',
  },
  generation_succeeded: {
    code: 'generation_succeeded',
    label: '생성 성공',
    badge: '생성 성공',
    tone: 'ok',
    badgeClass: 'ok',
    summary: '현재 세션에서 FactChat 이미지 생성 응답 수신 및 로컬 보관이 확인되었습니다.',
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
  [`${HTTPS}factchat-cloud.mindlogic.ai/v1/gateway`, '공식 게이트웨이 1 · factchat-cloud.mindlogic.ai/v1/gateway'],
  [`${HTTPS}api.baze.co/v1/gateway`, '공식 게이트웨이 2 · api.baze.co/v1/gateway'],
];

export const SNU_KEY_GUIDE_6_STEPS = [
  {
    step: 1,
    desc: '서울대 포털(my.snu.ac.kr) 로그인 후 본인이 사용할 수 있는 스누챗(SNUChat)에 접속합니다.',
    verify: '소속과 계정을 확인합니다. 메뉴가 없으면 소속 기관 담당자에게 이용 권한을 문의합니다.',
  },
  {
    step: 2,
    desc: 'API Gateway 또는 공식 안내의 API 키 관리 메뉴를 엽니다.',
    verify: '메뉴가 보이지 않으면 웹 채팅 이용 권한과 API 권한을 따로 확인합니다.',
  },
  {
    step: 3,
    desc: '서비스에서 허용하면 ‘학회 디자인 스튜디오’ 전용 키를 발급합니다.',
    verify: '키 전체가 보이는 화면은 캡처하거나 메신저·공유 문서에 올리지 않습니다.',
  },
  {
    step: 4,
    desc: '상단 [서울대 FactChat API 키 연결]을 열고 마스킹 입력칸에 붙여 넣은 뒤 보관 범위를 고릅니다.',
    verify: '개인 업무 PC만 저장을 선택하고, 공용 PC는 기본값인 ‘이번 실행만 사용’을 유지합니다.',
  },
  {
    step: 5,
    desc: '[연결 확인]을 눌러 인증과 이미지 생성 권한·사용 가능한 모델을 무료로 확인합니다.',
    verify: '이 단계에서는 이미지를 생성하거나 크레딧을 차감하지 않습니다.',
  },
  {
    step: 6,
    desc: '공용 PC에서는 작업 후 [이번 연결 끊기] 및 [스튜디오 종료]를 누릅니다.',
    verify: '로컬 연결 해제·저장 키 삭제와 발급처(API Gateway)에서의 키 영구 폐기는 별개입니다. 유출 의심 시 발급처에서 즉시 폐기하세요.',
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
  storageChoice: 'session', // 기본값: 'session' ('이번 실행만 사용') | 'os_store' ('이 PC의 내 계정에 저장')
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
  secretStoreLabelKo: '이번 실행만 사용',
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
    shareTextConsent: false,
  },
};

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
    githubChoice: obj.githubChoice || (ghReady ? 'ready' : ''), // '' | 'ready' | 'later'
    googleChoice: obj.googleChoice || (ggReady ? 'ready' : ''), // '' | 'ready' | 'later'
    factchatChoice: obj.factchatChoice || '',                   // '' | 'ready' | 'later'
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
    readinessUiState.secretStoreLabelKo = '이번 실행만 사용';
    readinessUiState.secretStoreReasonKo = '';
    readinessUiState.hasSavedOsKey = false;
    readinessUiState.legacyMacosKeyDetected = false;
    readinessUiState.factchat.configured = false;
    readinessUiState.factchat.state = 'disconnected';
    readinessUiState.factchat.configuredSource = '';
    readinessUiState.factchat.imageModels = [];
    readinessUiState.factchat.recommendedModel = '';
    readinessUiState.factchat.creditsRemaining = null;
    readinessUiState.factchat.creditsNote = '확인 불가';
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
    readinessUiState.secretStoreBackendId = String(fc.secret_store_backend_id || (storeAvail ? 'macos_keychain' : 'memory_only'));
    readinessUiState.secretStoreLabelKo = String(fc.secret_store_label_ko || (storeAvail ? 'macOS 키체인' : '이번 실행만 사용'));
    readinessUiState.secretStoreReasonKo = String(fc.secret_store_reason_ko || '');
    readinessUiState.hasSavedOsKey = Boolean(fc.has_saved_os_key);
    readinessUiState.legacyMacosKeyDetected = Boolean(fc.legacy_macos_key_detected);
    readinessUiState.envKeyIgnored = Boolean(fc.env_key_ignored);
    if (!storeAvail && readinessUiState.storageChoice === 'os_store') {
      readinessUiState.storageChoice = 'session';
    }
    const stCode = FACTCHAT_STATUS_META[fc.state] ? fc.state : (fc.configured ? 'configured_unverified' : 'disconnected');
    readinessUiState.factchat = Object.assign({}, readinessUiState.factchat, {
      configured: Boolean(fc.configured),
      state: stCode,
      configuredSource: String(fc.configured_source || ''),
      gatewayBase: String(fc.gateway_base || readinessUiState.factchat.gatewayBase),
      imageModels: Array.isArray(fc.image_models) ? fc.image_models : [],
      recommendedModel: String(fc.recommended_model || ''),
      llmModelCount: Number(fc.llm_model_count || 0),
      creditsRemaining: typeof fc.credits_remaining === 'number' ? fc.credits_remaining : null,
      creditsNote: String(fc.credits_note || (typeof fc.credits_remaining === 'number' ? `${fc.credits_remaining.toLocaleString('ko-KR')} cr` : '확인 불가')),
      lastErrorKo: String(fc.last_error_ko || ''),
      saveWarningKo: String(fc.save_warning_ko || ''),
      lastCheckedAt: String(fc.last_checked_at || ''),
      shareTextConsent: Boolean(fc.share_text_consent),
    });
  }
}

export async function refreshFactchatSessionStatus() {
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
    throw new Error(readinessUiState.serverAccessDeniedReason || '안전한 API 키 연결은 내 PC에서 실행한 로컬 스튜디오(127.0.0.1)에서만 가능합니다.');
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
  const res = await postFactchatAction('/api/studio/shutdown', {});
  applyServerFactchatSnapshot(null);
  readinessUiState.actionFeedback = res.message_ko || '로컬 스튜디오 서버를 안전하게 종료했습니다.';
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

function describeEnvironmentLabel() {
  if (!readinessUiState.serverConnected) {
    if (readinessUiState.serverAccessDeniedReason) return '접근 차단됨 (다른 OS 로그인 계정)';
    return '정적 웹(GitHub Pages) · 로컬 실행 필요';
  }
  const osMap = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };
  const osName = osMap[readinessUiState.osFamily] || '로컬 PC';
  const portInfo = `127.0.0.1:${readinessUiState.port || 8765}`;
  return `${osName} 로컬 스튜디오 (${portInfo})`;
}

function describeConfiguredSourceKo(src) {
  if (!src) return '미연결';
  if (src === 'session_memory') return '이번 실행만 사용 (세션 메모리)';
  if (src === 'macos_keychain') return 'macOS 키체인 (현재 로그인 계정)';
  if (src === 'windows_credman') return 'Windows 자격 증명 관리자 (현재 로그인 계정 · 기기 한정)';
  if (src === 'linux_secret_service') return 'Linux 데스크톱 비밀 저장소';
  if (src === 'developer_env') return '개발자 명시 환경변수 (FACTCHAT_API_KEY)';
  return src;
}

// 4단계 상태 분리 표시칩: '저장됨' / '인증 확인' / '이미지 권한 확인' / '생성 성공' (§2A-3)
function renderFourSeparatedStateChips() {
  const fc = readinessUiState.factchat;
  const savedOn = Boolean(readinessUiState.hasSavedOsKey);
  const authOn = ['auth_verified', 'image_supported', 'generation_succeeded'].includes(fc.state);
  const imgOn = ['image_supported', 'generation_succeeded'].includes(fc.state);
  const genOn = fc.state === 'generation_succeeded';

  const makeChip = (id, label, active, sub) => h('div', {
    class: 'fc-stage-chip' + (active ? ' is-on' : ''),
    id,
    'data-active': active ? 'true' : 'false',
  }, [
    h('span', { class: 'fc-stage-dot', text: active ? '●' : '○' }),
    h('b', { text: label }),
    h('span', { class: 'fc-stage-sub', text: sub }),
  ]);

  return h('div', { class: 'fc-four-stages-grid', id: 'factchat-four-stages', 'aria-label': 'FactChat 키 연결 4단계 상태' }, [
    makeChip('fc-chip-saved', '저장됨', savedOn, savedOn ? readinessUiState.secretStoreLabelKo : '저장 안 함'),
    makeChip('fc-chip-auth', '인증 확인', authOn, authOn ? '게이트웨이 확인됨' : '미확인'),
    makeChip('fc-chip-image', '이미지 권한 확인', imgOn, imgOn ? `모델 ${fc.imageModels.length}개` : '미확인'),
    makeChip('fc-chip-gen', '생성 성공', genOn, genOn ? '세션 생성 확인됨' : '생성 전'),
  ]);
}

// §2A-3 순서 고정: 실행 환경과 상태 -> 마스킹 입력칸 -> '이번 실행만 사용 / 이 PC의 내 계정에 저장' -> '연결 확인' -> '사용 가능한 이미지 모델 보기'
export function renderFactchatConnectionCore(hooks = {}) {
  const { onRerender = () => {}, toast = () => {}, onSkipKeyless = null, idPrefix = 'fc' } = hooks;
  const fc = readinessUiState.factchat;
  const meta = FACTCHAT_STATUS_META[fc.state] || FACTCHAT_STATUS_META.disconnected;
  const isLocal = Boolean(readinessUiState.serverConnected);
  const legacyBrowserInfo = AI.inspectLegacyBrowserKey();

  const box = h('div', { class: 'fc-core-panel', id: `${idPrefix}-connection-core` });

  // 필수 인용 안내문 (§2A-3 원문 일치)
  box.appendChild(h('blockquote', { class: 'fc-verbatim-quote', id: `${idPrefix}-intro-quote` }, [
    FACTCHAT_INTRO_QUOTE_KO,
  ]));

  // 1) 실행 환경과 상태
  const envBox = h('div', { class: 'fc-env-status-box', id: `${idPrefix}-env-status` }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [
      h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
        h('b', { text: '1. 실행 환경과 상태:' }),
        h('span', { class: 'badge ' + (isLocal ? 'ok' : 'warn'), id: `${idPrefix}-env-badge`, text: describeEnvironmentLabel() }),
        h('span', {
          class: 'badge ' + meta.badgeClass,
          id: idPrefix === 'fc' ? 'factchat-status-badge' : `${idPrefix}-status-badge`,
          'data-fc-state': fc.state,
          text: isLocal ? meta.label : '정적 웹 · 로컬 실행 필요',
        }),
      ]),
      isLocal && fc.configured ? h('span', {
        class: 'f-help',
        style: 'margin:0',
        text: `현재 로드 출처: ${describeConfiguredSourceKo(fc.configuredSource)}`,
      }) : null,
    ]),
    isLocal ? renderFourSeparatedStateChips() : null,
    readinessUiState.portChangedFromDefault && isLocal ? h('div', { class: 'msg warn', style: 'margin-top:8px;margin-bottom:0' }, [
      `기본 포트(8765)가 다른 작업에서 사용 중이어서 현재 ${readinessUiState.port}번 포트로 열렸습니다. 저장된 행사 원고는 이 설치 프로필 보관함에서 자동으로 복원됩니다.`,
    ]) : null,
    readinessUiState.envKeyIgnored && isLocal ? h('div', { class: 'f-help', style: 'margin-top:6px' }, [
      '안내: 다른 개발 도구의 환경변수(FACTCHAT_API_KEY)가 감지되었으나, 의도치 않은 키 혼용을 막기 위해 자동으로 채택하지 않았습니다.',
    ]) : null,
  ]);
  box.appendChild(envBox);

  // 이전 브라우저 localStorage 잔존 키 정리 배너
  if (legacyBrowserInfo.hasLegacyFactchatKey) {
    box.appendChild(h('div', { class: 'msg warn', id: 'legacy-factchat-key-notice', style: 'margin-top:10px' }, [
      h('b', { text: '예전 브라우저에 남아 있던 FactChat 키가 감지되었습니다 (값 비표시·자동 전송 안 함)' }),
      h('div', { style: 'margin-top:6px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-wipe-legacy-factchat-key',
          text: '브라우저 잔존 키 안전하게 지우기',
          onclick: () => {
            AI.clearLegacyFactchatBrowserKey();
            toast('브라우저에 남아 있던 이전 FactChat 키를 삭제했습니다(다른 서비스 설정 보존).');
            onRerender();
          },
        }),
      ]),
    ]));
  }

  // 기존 Mac 사용자 고정 키체인 항목 감지 시 명시적 동의 이전 배너 (§2A-4: 자동 호출 금지, 무단 삭제 금지)
  if (isLocal && readinessUiState.legacyMacosKeyDetected && !fc.configured) {
    box.appendChild(h('div', { class: 'msg warn', id: `${idPrefix}-legacy-macos-banner`, style: 'margin-top:10px' }, [
      h('b', { text: '이 Mac의 기존 버전에서 저장한 키체인 항목이 확인되었습니다' }),
      h('p', { style: 'margin:4px 0 8px;font-size:12.5px', text: '새 설치나 포크가 기존 키를 무단으로 자동 호출하지 않도록 빈 상태로 시작했습니다. 본인이 저장한 키가 맞다면 현재 설치 프로필로 연결하거나, 기존 항목을 건드리지 않고 새로 시작할 수 있습니다.' }),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: `${idPrefix}-btn-accept-legacy-macos`,
          disabled: readinessUiState.busyAction ? 'disabled' : null,
          text: '이전에 저장한 키 연결',
          onclick: async () => {
            readinessUiState.busyAction = 'legacy';
            onRerender();
            try {
              const res = await postFactchatAction('/api/factchat/legacy-key', { accept: true });
              readinessUiState.actionFeedback = res.message_ko || '이전 키를 현재 프로필에 연결했습니다.';
              toast(readinessUiState.actionFeedback);
            } catch (err) {
              toast(err.message, 'bad');
            } finally {
              readinessUiState.busyAction = '';
              onRerender();
            }
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: `${idPrefix}-btn-decline-legacy-macos`,
          disabled: readinessUiState.busyAction ? 'disabled' : null,
          text: '새로 시작 (기존 키 유지·사용 안 함)',
          onclick: async () => {
            readinessUiState.busyAction = 'legacy';
            onRerender();
            try {
              const res = await postFactchatAction('/api/factchat/legacy-key', { accept: false });
              readinessUiState.actionFeedback = res.message_ko || '기존 키를 사용하지 않고 새로 시작합니다.';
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

  // 정적 웹(GitHub Pages) 또는 다른 OS 계정 차단 시 안내
  if (!isLocal) {
    box.appendChild(h('div', { class: 'box', style: 'margin-top:10px' }, [
      readinessUiState.serverAccessDeniedReason
        ? h('div', { class: 'msg bad', text: readinessUiState.serverAccessDeniedReason })
        : h('p', {
          style: 'margin:0 0 8px;font-size:13px',
          text: '현재 공개 웹(GitHub Pages)에서 열려 있습니다. 웹페이지는 방문자 PC에 프로그램을 설치하거나 API 키를 받지 않습니다. 키 없이 사진·활자로 홈페이지를 끝까지 만들거나, 내 PC로 내려받아 독립 실행하세요.',
        }),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
        h('a', {
          class: 'btn-sm',
          href: `${HTTPS}github.com/songh2/conference-site`,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: '내 PC에서 실행하기 (ZIP 다운로드 안내) ↗',
        }),
        onSkipKeyless ? h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: `${idPrefix}-btn-start-keyless-web`,
          text: '키 없이 시작',
          onclick: () => onSkipKeyless(),
        }) : null,
      ]),
    ]));
    return box;
  }

  // 2) 마스킹 입력칸 & 3) '이번 실행만 사용 / 이 PC의 내 계정에 저장'
  const showInputArea = !fc.configured || readinessUiState.replaceKeyMode;
  const keyInputId = idPrefix === 'fc' ? 'factchat-masked-key-input' : `${idPrefix}-masked-key-input`;
  const maskedInput = h('input', {
    type: 'password',
    class: 'f-input',
    id: keyInputId,
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: readinessUiState.replaceKeyMode
      ? '교체할 새 서울대 FactChat API 키 입력 (검증 실패 시 기존 정상 키 보존)'
      : '서울대 스누챗·FactChat API 키 붙여넣기 (전송 즉시 입력칸에서 비워짐)',
    'aria-label': '서울대 FactChat API 키 마스킹 입력',
  });

  const gwSelect = h('select', {
    class: 'f-input',
    id: `${idPrefix}-gateway-select`,
    onchange: (ev) => { readinessUiState.factchat.gatewayBase = ev.target.value; },
  }, OFFICIAL_FACTCHAT_GATEWAYS.map(([url, label]) => h('option', {
    value: url,
    selected: fc.gatewayBase === url ? 'selected' : null,
    text: label,
  })));

  const storeAvail = readinessUiState.secretStoreAvailable;
  const storeName = readinessUiState.secretStoreLabelKo || '운영체제 비밀 저장소';

  const radioSession = h('input', {
    type: 'radio',
    name: `${idPrefix}-storage-scope`,
    id: `${idPrefix}-radio-session-only`,
    value: 'session',
    checked: (!storeAvail || readinessUiState.storageChoice !== 'os_store') ? 'checked' : null,
    onchange: () => { readinessUiState.storageChoice = 'session'; },
  });
  const radioOsStore = h('input', {
    type: 'radio',
    name: `${idPrefix}-storage-scope`,
    id: `${idPrefix}-radio-os-store`,
    value: 'os_store',
    disabled: storeAvail ? null : 'disabled',
    checked: (storeAvail && readinessUiState.storageChoice === 'os_store') ? 'checked' : null,
    onchange: () => { if (storeAvail) readinessUiState.storageChoice = 'os_store'; },
  });

  const shareTextChk = h('input', {
    type: 'checkbox',
    id: `${idPrefix}-share-text-consent`,
    checked: fc.shareTextConsent ? 'checked' : null,
  });

  if (showInputArea) {
    box.appendChild(h('div', { class: 'fc-input-section', style: 'margin-top:12px' }, [
      h('label', { class: 'f-label', for: keyInputId }, [
        readinessUiState.replaceKeyMode ? '2. 교체할 새 API 키 입력 (마스킹)' : '2. 서울대 FactChat API 키 입력 (마스킹)',
        maskedInput,
      ]),
      h('div', { class: 'fc-storage-radios', role: 'radiogroup', 'aria-label': 'API 키 보관 방식 선택', style: 'margin-top:10px' }, [
        h('div', { style: 'font-weight:600;font-size:13px;margin-bottom:6px', text: '3. 보관 범위 선택 (기본: 이번 실행만 사용)' }),
        h('label', { class: 'fc-radio-card', for: `${idPrefix}-radio-session-only` }, [
          radioSession,
          h('div', {}, [
            h('b', { text: '이번 실행만 사용 (권장 기본값 · 공용 PC 안전)' }),
            h('div', { class: 'f-help', style: 'margin:2px 0 0', text: '현재 로컬 서버 메모리에만 두고 스튜디오를 종료하면 즉시 사라집니다.' }),
          ]),
        ]),
        h('label', { class: 'fc-radio-card' + (storeAvail ? '' : ' is-disabled'), for: `${idPrefix}-radio-os-store` }, [
          radioOsStore,
          h('div', {}, [
            h('b', { text: `이 PC의 내 계정에 저장 (${storeName})` }),
            h('div', {
              class: 'f-help',
              style: 'margin:2px 0 0',
              text: storeAvail
                ? `현재 컴퓨터의 로그인 계정(${storeName})에만 암호화 보관하여 다음 실행 때 다시 불러옵니다(다른 기기로 동기화·로밍 안 함).`
                : `이 PC에서는 이번 실행만 사용할 수 있습니다${readinessUiState.secretStoreReasonKo ? ` (${readinessUiState.secretStoreReasonKo})` : ''}.`,
            }),
          ]),
        ]),
      ]),
      h('details', { style: 'margin-top:8px' }, [
        h('summary', { style: 'font-size:12.5px;color:var(--muted);cursor:pointer', text: '고급 설정 · 공식 게이트웨이 선택 및 원고 텍스트 추출 공유 동의' }),
        h('div', { style: 'margin-top:8px;display:grid;gap:8px' }, [
          h('label', { class: 'f-label' }, ['공식 FactChat 게이트웨이', gwSelect]),
          h('label', { class: 'readiness-check-row', for: `${idPrefix}-share-text-consent` }, [
            shareTextChk,
            h('span', { text: '공문·포스터 텍스트 추출 기능에서도 이 로컬 서버 연결을 경유해 사용 (브라우저로 키를 내려보내지 않음)' }),
          ]),
        ]),
      ]),
    ]));
  } else {
    box.appendChild(h('div', { class: 'fc-connected-card', style: 'margin-top:12px' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [
        h('div', {}, [
          h('b', { text: '2~3. 현재 로컬 서버에 키가 로드되어 있습니다 (키 원문 비표시)' }),
          h('div', { class: 'f-help', style: 'margin:2px 0 0', text: `보관 방식: ${describeConfiguredSourceKo(fc.configuredSource)}${readinessUiState.hasSavedOsKey ? ` · ${storeName}에 저장됨` : ' · 이번 실행 메모리 전용'}` }),
        ]),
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
      ]),
    ]));
  }

  // 4) '연결 확인' + 보조 동작 ('이번 연결 끊기', '저장된 키 다시 불러오기', '이 PC에서 저장한 키 삭제', '키 없이 시작')
  const handleConnectAndVerify = async (verifyImmediately = true) => {
    const rawVal = showInputArea ? String(maskedInput.value || '').trim() : '';
    if (showInputArea) {
      maskedInput.value = ''; // 전송 즉시 비움 (실패 시에도 재출력 0건!)
    }
    const persistOs = Boolean(storeAvail && readinessUiState.storageChoice === 'os_store');
    const isReplacing = Boolean(readinessUiState.replaceKeyMode && fc.configured);

    if (showInputArea && !rawVal && !fc.configured) {
      toast('발급받은 서울대 FactChat API 키를 입력해 주세요. 키가 없으면 [키 없이 시작]을 누르세요.', 'bad');
      return;
    }

    readinessUiState.busyAction = 'verify';
    onRerender();
    try {
      if (rawVal) {
        await postFactchatAction('/api/factchat/connect', {
          api_key: rawVal,
          gateway_base: gwSelect.value,
          persist_os_store: persistOs,
          share_text_consent: Boolean(shareTextChk.checked),
          replace_mode: isReplacing,
          verify_on_replace: isReplacing && verifyImmediately,
        });
      }
      if (verifyImmediately && !(isReplacing && rawVal)) {
        const vRes = await postFactchatAction('/api/factchat/verify', {});
        readinessUiState.actionFeedback = vRes.message_ko || '연결 확인을 마쳤습니다.';
      } else if (isReplacing && rawVal) {
        readinessUiState.actionFeedback = '새 키 인증을 확인하고 안전하게 교체했습니다.';
      } else {
        readinessUiState.actionFeedback = '로컬 서버에 키를 등록했습니다(미검증). [연결 확인]을 눌러 권한을 확인하세요.';
      }
      readinessUiState.replaceKeyMode = false;
      readinessUiState.actionFeedbackKind = readinessUiState.factchat.state === 'permission_or_quota_issue' ? 'warn' : 'ok';
      saveOrgReadiness({ factchatChoice: 'ready' });
      toast(readinessUiState.actionFeedback, readinessUiState.actionFeedbackKind === 'warn' ? 'bad' : 'ok');
    } catch (err) {
      readinessUiState.actionFeedback = err.message;
      readinessUiState.actionFeedbackKind = 'bad';
      toast(err.message, 'bad');
    } finally {
      readinessUiState.busyAction = '';
      onRerender();
    }
  };

  const actionRow = h('div', { class: 'row', style: 'margin-top:12px;gap:8px;flex-wrap:wrap;align-items:center' });
  actionRow.appendChild(h('button', {
    type: 'button',
    class: 'btn',
    id: idPrefix === 'fc' ? 'btn-verify-factchat' : `${idPrefix}-btn-verify-factchat`,
    disabled: readinessUiState.busyAction ? 'disabled' : null,
    text: readinessUiState.busyAction === 'verify'
      ? '연결 확인 중…'
      : (readinessUiState.replaceKeyMode ? '새 키 확인 후 교체 (0 크레딧)' : '4. 연결 확인 (0 크레딧)'),
    onclick: () => handleConnectAndVerify(true),
  }));

  if (showInputArea && !readinessUiState.replaceKeyMode) {
    actionRow.appendChild(h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      id: `${idPrefix}-btn-register-only`,
      disabled: readinessUiState.busyAction ? 'disabled' : null,
      text: '확인 없이 키만 등록(미검증)',
      onclick: () => handleConnectAndVerify(false),
    }));
  }

  if (readinessUiState.replaceKeyMode) {
    actionRow.appendChild(h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      id: `${idPrefix}-btn-cancel-replace`,
      text: '교체 취소 (기존 키 유지)',
      onclick: () => {
        maskedInput.value = '';
        readinessUiState.replaceKeyMode = false;
        onRerender();
      },
    }));
  }

  // 5) 사용 가능한 이미지 모델 보기 (§2A-3)
  actionRow.appendChild(h('button', {
    type: 'button',
    class: 'btn-sm ghost',
    id: `${idPrefix}-btn-show-image-models`,
    disabled: !fc.configured ? 'disabled' : null,
    'aria-expanded': readinessUiState.showImageModelsList ? 'true' : 'false',
    text: '5. 사용 가능한 이미지 모델 보기',
    onclick: async () => {
      if (fc.configured && fc.state === 'configured_unverified' && !fc.imageModels.length) {
        await handleConnectAndVerify(true);
      }
      readinessUiState.showImageModelsList = !readinessUiState.showImageModelsList;
      onRerender();
    },
  }));

  if (!fc.configured && readinessUiState.hasSavedOsKey) {
    actionRow.appendChild(h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      id: `${idPrefix}-btn-reload-saved-key`,
      disabled: readinessUiState.busyAction ? 'disabled' : null,
      text: `저장된 키 불러오기 (${storeName})`,
      onclick: async () => {
        readinessUiState.busyAction = 'reload';
        onRerender();
        try {
          const res = await postFactchatAction('/api/factchat/reload-saved-key', {});
          readinessUiState.actionFeedback = res.message_ko || '저장된 키를 불러왔습니다.';
          toast(readinessUiState.actionFeedback);
        } catch (err) {
          toast(err.message, 'bad');
        } finally {
          readinessUiState.busyAction = '';
          onRerender();
        }
      },
    }));
  }

  if (onSkipKeyless) {
    actionRow.appendChild(h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      id: `${idPrefix}-btn-skip-keyless`,
      text: '키 없이 시작',
      onclick: () => {
        saveOrgReadiness({ factchatChoice: 'later' });
        onSkipKeyless();
      },
    }));
  }
  box.appendChild(actionRow);

  // 사용 가능한 이미지 모델 목록 패널 (실제 생성은 제작 3 대표 이미지에서 명시적으로 수행)
  if (readinessUiState.showImageModelsList) {
    const models = fc.imageModels || [];
    box.appendChild(h('div', { class: 'box fc-models-box', id: `${idPrefix}-image-models-panel`, style: 'margin-top:10px' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap' }, [
        h('b', { text: `허용된 이미지 생성 모델 (${models.length}개) · 크레딧 잔액: ${fc.creditsNote || '확인 불가'}` }),
        fc.recommendedModel ? h('span', { class: 'badge ok', text: `추천: ${fc.recommendedModel}` }) : null,
      ]),
      models.length > 0
        ? h('ul', { style: 'margin:8px 0 6px;padding-left:18px;font-size:12.5px' },
          models.map((m) => h('li', { text: `${m.id}${m.id === fc.recommendedModel ? ' (스튜디오 기본 추천)' : ''}` })))
        : h('p', { class: 'f-help', style: 'margin:6px 0', text: fc.state === 'configured_unverified' ? '[4. 연결 확인]을 먼저 누르면 허용된 이미지 모델 목록을 조회합니다.' : '현재 키에 허용된 이미지 생성 모델이 조회되지 않았습니다. 스누챗 API Gateway 권한을 확인하거나 사진·활자로 제작을 진행하세요.' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '이 화면에서는 모델을 조회만 하며 이미지를 자동 생성하지 않습니다. 실제 AI 그림 생성은 [홈페이지 제작 → 3. 대표 이미지와 디자인]에서 예상 사용량을 확인한 뒤 명시적으로 실행합니다.' }),
    ]));
  }

  // 피드백 / 저장 경고 / 오류 표시 (키 원문은 서버·클라이언트 모두 마스킹 보장)
  if (fc.saveWarningKo) {
    box.appendChild(h('div', { class: 'msg warn', style: 'margin-top:10px;margin-bottom:0', text: fc.saveWarningKo }));
  }
  if (fc.lastErrorKo) {
    box.appendChild(h('div', { class: 'msg warn', id: `${idPrefix}-error-msg`, style: 'margin-top:10px;margin-bottom:0', text: fc.lastErrorKo }));
  } else if (readinessUiState.actionFeedback) {
    box.appendChild(h('div', {
      class: 'msg ' + (readinessUiState.actionFeedbackKind === 'bad' ? 'bad' : (readinessUiState.actionFeedbackKind === 'warn' ? 'warn' : 'ok-box')),
      id: `${idPrefix}-feedback-msg`,
      style: 'margin-top:10px;margin-bottom:0',
      text: readinessUiState.actionFeedback,
    }));
  }

  // 분리된 해제·삭제·서버 종료 제어 막대 (§2A-3: '이번 연결 끊기' vs '이 PC에서 저장한 키 삭제' vs 발급처 폐기 안내)
  const manageRow = h('div', { class: 'fc-manage-strip', style: 'margin-top:12px;padding-top:10px;border-top:1px solid var(--line)' }, [
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, [
      fc.configured ? h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        id: idPrefix === 'fc' ? 'btn-disconnect-factchat' : `${idPrefix}-btn-disconnect-session`,
        disabled: readinessUiState.busyAction ? 'disabled' : null,
        text: '이번 연결 끊기 (저장한 키는 유지)',
        onclick: async () => {
          readinessUiState.busyAction = 'disconnect';
          onRerender();
          try {
            await postFactchatAction('/api/factchat/disconnect', { clear_os_store: false });
            readinessUiState.replaceKeyMode = false;
            readinessUiState.showImageModelsList = false;
            readinessUiState.actionFeedback = readinessUiState.hasSavedOsKey
              ? `이번 실행의 서버 메모리·모델·진행 요청 연결만 끊었습니다(${storeName}에 저장한 키는 삭제하지 않고 그대로 유지됩니다).`
              : '이번 실행의 서버 메모리 연결을 끊었습니다.';
            readinessUiState.actionFeedbackKind = 'info';
            toast(readinessUiState.actionFeedback);
          } catch (err) {
            toast(err.message, 'bad');
          } finally {
            readinessUiState.busyAction = '';
            onRerender();
          }
        },
      }) : null,
      readinessUiState.hasSavedOsKey ? h('button', {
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
            const res = await postFactchatAction('/api/factchat/delete-saved-key', { also_disconnect_memory: true });
            readinessUiState.replaceKeyMode = false;
            readinessUiState.showImageModelsList = false;
            readinessUiState.actionFeedback = res.message_ko || '이 PC에 저장된 키를 삭제했습니다.';
            readinessUiState.actionFeedbackKind = 'info';
            toast(readinessUiState.actionFeedback);
          } catch (err) {
            toast(err.message, 'bad');
          } finally {
            readinessUiState.busyAction = '';
            onRerender();
          }
        },
      }) : null,
      h('button', {
        type: 'button',
        class: 'mini ghost',
        id: `${idPrefix}-btn-toggle-issue-steps`,
        text: readinessUiState.showKeySteps ? '발급·폐기 안내 접기' : '스누챗 키 발급·폐기 방법',
        onclick: () => {
          readinessUiState.showKeySteps = !readinessUiState.showKeySteps;
          onRerender();
        },
      }),
      h('a', {
        class: 'mini ghost',
        href: `${HTTPS}my.snu.ac.kr/`,
        target: '_blank',
        rel: 'noopener noreferrer',
        text: '서울대 포털(스누챗) 열기 ↗',
      }),
    ]),
    h('p', {
      class: 'f-help',
      style: 'margin:6px 0 0',
      text: '공용 PC 안내: 브라우저 탭만 닫아도 로컬 서버 프로세스가 살아 있으면 세션 메모리가 유지됩니다. 공용 PC에서는 반드시 [이번 연결 끊기]와 상단 [스튜디오 종료]를 함께 누르세요. 키 유출이 의심될 때는 스누챗 API Gateway 화면에서 키 자체를 폐기(해지)해야 합니다.',
    }),
  ]);
  box.appendChild(manageRow);

  if (readinessUiState.showKeySteps) {
    box.appendChild(h('div', { class: 'readiness-steps-box', style: 'margin-top:8px' }, [
      h('table', { class: 'readiness-steps-table' }, [
        h('thead', {}, [h('tr', {}, [h('th', { text: '순서' }), h('th', { text: '발급 및 안전 연결' }), h('th', { text: '확인 · 폐기 안내' })])]),
        h('tbody', {}, SNU_KEY_GUIDE_6_STEPS.map((row) => h('tr', {}, [
          h('td', { class: 'step-num-cell', text: String(row.step) }),
          h('td', { text: row.desc }),
          h('td', { text: row.verify }),
        ]))),
      ]),
    ]));
  }

  return box;
}

// 상단 [서울대 FactChat API 키 연결] 원클릭 모달 (§3: 어디서든 한 번에 열기)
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
    h('div', { class: 'studio-modal-card', id: 'factchat-key-modal' }, [
      h('div', { class: 'studio-modal-head' }, [
        h('div', {}, [
          h('span', { class: 'starter-eyebrow', text: '직원별 PC 독립 실행 · 개인 비밀키 보호' }),
          h('h2', { id: 'factchat-modal-title', style: 'margin:2px 0 0;font-size:19px', text: '서울대 FactChat API 키 연결' }),
        ]),
        h('div', { class: 'row', style: 'gap:6px' }, [
          readinessUiState.serverConnected && onShutdownStudio ? h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-modal-shutdown-studio',
            text: '스튜디오 종료 (공용 PC)',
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
          toast('API 키 없이 제작을 계속합니다. 샘플 사진·내 사진 업로드·활자 표지와 ZIP 저장은 모두 가능합니다.');
        },
      }),
    ]),
  ]);
}

// 제작 1 — 업무용 계정 준비 ('먼저 홈페이지를 누가 관리할지 정해 주세요' — §4 제작 1)
export function renderCreationStep1AccountPrep(hooks = {}) {
  const { onRerender = () => {}, onOrgChanged = () => {}, onProceedNext = null, toast = () => {} } = hooks;
  const org = loadOrgReadiness();
  const fc = readinessUiState.factchat;
  const fcMeta = FACTCHAT_STATUS_META[fc.state] || FACTCHAT_STATUS_META.disconnected;

  const wrap = h('section', { class: 'create-step1-prep', id: 'create-step1-account-prep', 'aria-label': '제작 1. 업무용 계정 준비' });

  // 이미 준비를 마친 복귀 사용자에게는 매번 다시 묻지 않고 짧은 요약과 바로 진행 제공 (§4 제작 1)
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
              `FactChat(선택): ${fc.configured ? `시스템 상태 — ${fcMeta.label}` : '미연결(사진·활자 가능)'}`,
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
        'aria-pressed': currentChoice === 'ready' ? 'true' : 'false',
        text: '준비했어요',
        onclick: () => onPickChoice('ready'),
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
        'aria-pressed': currentChoice === 'later' ? 'true' : 'false',
        text: '나중에',
        onclick: () => onPickChoice('later'),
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
        h('p', { class: 'f-help', style: 'margin:4px 0 8px', text: '용도: 완성한 정적 홈페이지를 무료로 인터넷에 공개하는 기관 저장소입니다. 비밀번호를 공유하지 않고 담당자별 본인 계정으로 조직(Organization)에 참여해 관리합니다(이 단계에서 행사 저장소를 미리 만들 필요는 없습니다).' }),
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
        h('li', { text: '2) [내 조직 확인]에서 소속 학회·학과 Organization이 보이는지, 새 저장소 생성(Repository creation) 권한이 있는지 확인합니다.' }),
        h('li', { text: '3) 조직이 없다면 부서 관리자에게 생성 또는 초대를 요청하세요. 실제 행사 저장소 생성은 제작 완료 후 [홈페이지 운영]에서 안내합니다.' }),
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

  // 카드 3: 선택 사항인 FactChat
  const sysVerifiedFc = ['auth_verified', 'image_supported', 'generation_succeeded'].includes(fc.state);
  const fcCard = h('article', { class: 'box prep-account-card', id: 'prep-card-factchat' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap' }, [
      h('div', { style: 'flex:1;min-width:210px' }, [
        h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
          h('b', { style: 'font-size:15px', text: '3. 서울대 FactChat API 키 (선택 사항 · AI 그림 생성용)' }),
          h('span', {
            class: 'badge ' + (sysVerifiedFc ? 'ok' : 'warn'),
            id: 'prep-badge-factchat-system',
            text: `시스템 확인: ${readinessUiState.serverConnected ? fcMeta.label : '정적 웹(미연결)'}`,
          }),
          org.factchatChoice ? h('span', {
            class: 'badge',
            text: org.factchatChoice === 'later' ? '사진·활자로 먼저 진행' : '사용자 체크됨',
          }) : null,
        ]),
        h('p', { class: 'f-help', style: 'margin:4px 0 8px', text: '용도: 행사 주제에 맞는 AI 표지 그림을 만들 때 본인 크레딧으로 호출합니다. 샘플 사진 8장·내 사진·활자 중심 디자인으로 만들 분은 키 없이 바로 다음 단계로 가셔도 됩니다.' }),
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
        text: fc.configured ? 'FactChat 연결 상태 · 모델 확인' : '서울대 FactChat API 키 연결 열기',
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

  // 단계별 도움말 ('무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' — §3)
  wrap.appendChild(h('details', { class: 'step-structured-help', style: 'margin-top:10px' }, [
    h('summary', { text: '도움말 · 무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' }),
    h('div', { class: 'step-structured-help-body' }, [
      h('p', {}, [h('b', { text: '무엇을 하나요: ' }), '행사 홈페이지를 개인 계정이 아닌 학회·부서 공간으로 관리할 담당 계정 준비 여부를 정합니다.']),
      h('p', {}, [h('b', { text: '성공하면 어떻게 보이나요: ' }), '각 항목이 ‘사용자 준비 체크됨’ 또는 ‘나중에 설정’으로 기록되며, FactChat을 연결한 경우 ‘인증 확인 / 이미지 권한 확인’ 배지가 구분되어 나타납니다.']),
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
  const isLocal = Boolean(readinessUiState.serverConnected);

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
          text: isLocal ? `${meta.label}${readinessUiState.hasSavedOsKey ? ` · ${readinessUiState.secretStoreLabelKo} 저장됨` : ''}` : '정적 웹 · 로컬 실행 필요',
        }),
      ]),
      h('div', { class: 'fc-compact-sub', text: 'AI 그림을 만들 때 본인 키로 연결합니다. 사진이나 활자로 시작하면 키가 없어도 됩니다.' }),
    ]),
    h('div', { class: 'fc-compact-ctrl-col' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-open-factchat-modal-inline',
        text: fc.configured ? '연결 상태 · 키 관리' : 'API 키 연결 열기',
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
