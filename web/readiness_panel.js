// 첫 화면 시작 안내 — ① 업무용 Google 계정·GitHub 기관 공간 & ② 서울대 스누챗(SNUChat·FactChat) API 키 안전한 연결
// - 단계 번호(①~⑤)를 차지하지 않으며 편집기에서만 노출된다(참가자 공개 홈페이지·포스터·공유 이미지 비노출).
// - 링크 클릭만으로 계정·조직·권한 확인 완료로 표시하지 않는다(사용자 직접 확인 체크만 반영).
// - FactChat 키는 브라우저 저장소(localStorage/sessionStorage/cookie/URL/진단 객체)에 절대 저장하지 않으며,
//   동일 출처 로컬 루프백 서버(127.0.0.1)로 1회 마스킹 전송 후 입력칸에서 즉시 지운다.

import { h } from './form.js';
import * as AI from './ai.js';

export const ORG_READINESS_KEY = 'conf-builder:org-readiness';

export const FACTCHAT_STATUS_META = {
  disconnected: {
    code: 'disconnected',
    label: '미연결',
    badgeClass: 'warn',
    summary: '연결된 FactChat 키가 없습니다. 키 없이도 사진·갤러리·픽토그램·활자 표지와 공개 ZIP 제작은 모두 가능합니다.',
  },
  configured_unverified: {
    code: 'configured_unverified',
    label: '설정됨·미검증',
    badgeClass: 'warn',
    summary: '로컬 서버에 키가 설정되어 있으나 아직 이번 세션에서 무료 연결 확인을 실행하지 않았습니다(키 입력만으로 완료 처리하지 않음).',
  },
  auth_verified: {
    code: 'auth_verified',
    label: '인증 확인',
    badgeClass: 'ok',
    summary: 'FactChat 게이트웨이 키 인증이 확인되었습니다. 이미지 생성 모델 지원 여부를 추가로 확인해 주세요.',
  },
  image_supported: {
    code: 'image_supported',
    label: '이미지 지원 확인',
    badgeClass: 'ok',
    summary: '현재 계정에 허용된 이미지 생성 모델이 확인되었습니다(시험 생성·크레딧 차감 0).',
  },
  generation_succeeded: {
    code: 'generation_succeeded',
    label: '생성 성공',
    badgeClass: 'ok',
    summary: '현재 세션에서 FactChat 이미지 생성 응답 수신 및 로컬 보관이 확인되었습니다.',
  },
  permission_or_quota_issue: {
    code: 'permission_or_quota_issue',
    label: '권한·한도 확인 필요',
    badgeClass: 'bad',
    summary: '키 만료·비활성, 이미지 생성 모델 권한 미허용, 조직 IP 정책 또는 크레딧 잔액·한도를 확인해야 합니다.',
  },
};

export const OFFICIAL_FACTCHAT_GATEWAYS = [
  ['https://factchat-cloud.mindlogic.ai/v1/gateway', '공식 게이트웨이 1 · factchat-cloud.mindlogic.ai/v1/gateway'],
  ['https://api.baze.co/v1/gateway', '공식 게이트웨이 2 · api.baze.co/v1/gateway'],
];

export const SNU_KEY_GUIDE_6_STEPS = [
  {
    step: 1,
    desc: '서울대 포털에서 본인이 사용할 수 있는 스누챗에 접속합니다.',
    verify: '소속과 계정을 확인합니다. 메뉴가 없으면 소속 기관의 서비스 담당자에게 이용 권한을 문의합니다.',
  },
  {
    step: 2,
    desc: 'API Gateway 또는 공식 안내에 표시된 API 키 관리 화면을 엽니다.',
    verify: '메뉴가 보이지 않으면 웹 채팅 이용 권한과 API 권한을 따로 확인합니다.',
  },
  {
    step: 3,
    desc: '서비스에서 허용하면 ‘학회 디자인 스튜디오’ 전용 키를 발급합니다.',
    verify: '범위 설정이 가능하면 필요한 모델만 선택합니다. 키 전체가 보이는 화면은 캡처하지 않습니다.',
  },
  {
    step: 4,
    desc: '키를 안전한 보관 도구에 저장한 뒤 로컬 스튜디오의 ‘안전하게 연결’을 누릅니다.',
    verify: '채팅창에 키를 보내거나 코드에 붙여 넣지 않습니다. 연결 실패 시 발급 계정과 만료·해지 여부를 확인합니다.',
  },
  {
    step: 5,
    desc: '‘연결 확인’에서 이미지 생성 권한과 사용 가능한 모델을 확인합니다.',
    verify: '이 단계에서 이미지를 생성하거나 크레딧을 시험 차감하지 않습니다. 무료 확인 수단이 없으면 ‘미검증’을 유지합니다.',
  },
  {
    step: 6,
    desc: '사용을 마치면 로컬 연결을 해제합니다.',
    verify: '연결 해제와 서비스에서 키 폐기는 다릅니다. 유출이 의심되면 발급처에서 즉시 폐기하고 새 키로 교체합니다.',
  },
];

export const GOOGLE_WORK_ACCOUNT_REQUEST_TEMPLATE = `[업무용 Google 계정 / 공유 드라이브 이용 협조 요청]
안녕하세요. 학술행사 홈페이지 및 참가 신청 자료를 담당자 변경 이후에도 기관 자산으로 안전하게 보존·인계하기 위해, 소속 기관에서 제공하거나 승인한 업무용 Google 계정(또는 학과·연구단 Google Workspace 공유 드라이브 폴더 권한) 이용 방법을 안내받고자 합니다.
개인 계정이나 공동 비밀번호 방식 대신 기관 정책에 맞는 계정·공유 드라이브 절차 확인을 부탁드립니다. 감사합니다.`;

// 세션 메모리 상태 (절대 localStorage에 키나 검증 완료 상태를 영속 저장하지 않음 -> 새 세션마다 재확인)
export const readinessUiState = {
  forceExpanded: false,
  highlightCard: '', // '' | 'account' | 'factchat'
  showKeySteps: false,
  showConnectForm: false,
  busyAction: '',
  actionFeedback: '',
  actionFeedbackKind: 'info', // 'info' | 'ok' | 'warn' | 'bad'
  serverConnected: false,
  sessionToken: '',
  keychainSupported: false,
  factchat: {
    state: 'disconnected', // 6가지 상태 중 하나
    configuredSource: '', // '' | 'session_memory' | 'env' | 'macos_keychain'
    gatewayBase: OFFICIAL_FACTCHAT_GATEWAYS[0][0],
    imageModels: [],
    recommendedModel: '',
    llmModelCount: 0,
    creditsRemaining: null, // null 이면 '확인 불가'
    creditsNote: '확인 불가',
    lastErrorKo: '',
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
    obj = JSON.parse(localStorage.getItem(ORG_READINESS_KEY) || '{}') || {};
  } catch (e) {
    obj = {};
  }
  return {
    dismissedOrStarted: Boolean(obj.dismissedOrStarted),
    orgName: sanitizeGithubOwnerName(obj.orgName || ''),
    googleWorkReady: Boolean(obj.googleWorkReady),
    githubOrgMemberReady: Boolean(obj.githubOrgMemberReady),
    githubRepoAdminReady: Boolean(obj.githubRepoAdminReady),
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
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(ORG_READINESS_KEY, JSON.stringify(next));
  } catch (e) { /* ignore */ }
  return next;
}

export function applyServerFactchatSnapshot(srvPayload) {
  if (!srvPayload || !srvPayload.ok) {
    readinessUiState.serverConnected = false;
    readinessUiState.sessionToken = '';
    readinessUiState.keychainSupported = false;
    readinessUiState.factchat.state = 'disconnected';
    readinessUiState.factchat.configuredSource = '';
    readinessUiState.factchat.imageModels = [];
    readinessUiState.factchat.recommendedModel = '';
    readinessUiState.factchat.creditsRemaining = null;
    readinessUiState.factchat.creditsNote = '확인 불가';
    return;
  }
  readinessUiState.serverConnected = true;
  if (srvPayload.session_token) readinessUiState.sessionToken = srvPayload.session_token;
  const fc = srvPayload.factchat || null;
  if (fc && typeof fc === 'object') {
    readinessUiState.keychainSupported = Boolean(fc.keychain_supported);
    const stCode = FACTCHAT_STATUS_META[fc.state] ? fc.state : (fc.configured ? 'configured_unverified' : 'disconnected');
    readinessUiState.factchat = Object.assign({}, readinessUiState.factchat, {
      state: stCode,
      configuredSource: String(fc.configured_source || ''),
      gatewayBase: String(fc.gateway_base || readinessUiState.factchat.gatewayBase),
      imageModels: Array.isArray(fc.image_models) ? fc.image_models : [],
      recommendedModel: String(fc.recommended_model || ''),
      llmModelCount: Number(fc.llm_model_count || 0),
      creditsRemaining: typeof fc.credits_remaining === 'number' ? fc.credits_remaining : null,
      creditsNote: String(fc.credits_note || (typeof fc.credits_remaining === 'number' ? `${fc.credits_remaining.toLocaleString('ko-KR')} cr` : '확인 불가')),
      lastErrorKo: String(fc.last_error_ko || ''),
      lastCheckedAt: String(fc.last_checked_at || ''),
      shareTextConsent: Boolean(fc.share_text_consent),
    });
  }
}

export async function refreshFactchatSessionStatus() {
  try {
    const r = await fetch('/api/session', { cache: 'no-store', credentials: 'same-origin' });
    if (!r.ok) {
      applyServerFactchatSnapshot(null);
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

async function postFactchatAction(path, body = {}) {
  if (!readinessUiState.serverConnected || !readinessUiState.sessionToken) {
    await refreshFactchatSessionStatus();
  }
  if (!readinessUiState.serverConnected || !readinessUiState.sessionToken) {
    throw new Error('이미지 직접 생성과 안전한 키 연결은 로컬 스튜디오(127.0.0.1) 실행이 필요합니다.');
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
    applyServerFactchatSnapshot({ ok: true, session_token: readinessUiState.sessionToken, factchat: j.factchat });
  }
  if (!r.ok || !j.ok) {
    throw new Error(j.error || `요청 처리 실패 (HTTP ${r.status})`);
  }
  return j;
}

function isWideViewport() {
  return typeof window === 'undefined' || window.innerWidth > 900;
}

export function openReadinessCard(targetCard, rerenderFn) {
  readinessUiState.forceExpanded = true;
  readinessUiState.highlightCard = targetCard || '';
  if (targetCard === 'factchat') readinessUiState.showConnectForm = true;
  if (typeof rerenderFn === 'function') rerenderFn();
  setTimeout(() => {
    const el = document.getElementById(targetCard === 'factchat' ? 'readiness-card-factchat' : 'readiness-card-account')
      || document.getElementById('studio-readiness-section');
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 30);
}

export function renderReadinessReturnChip(targetCard, labelText, onRerender) {
  return h('button', {
    type: 'button',
    class: 'mini ghost readiness-jump-chip',
    text: labelText,
    onclick: () => openReadinessCard(targetCard, onRerender),
  });
}

export function renderReadinessPanel(hooks = {}) {
  const { onRerender = () => {}, toast = () => {} } = hooks;
  const fc = readinessUiState.factchat;
  const meta = FACTCHAT_STATUS_META[fc.state] || FACTCHAT_STATUS_META.disconnected;
  const isLocal = Boolean(fc.serverConnected);
  const isConnected = isLocal && !['disconnected', 'unverified'].includes(fc.state);

  const outer = h('section', {
    class: 'compact-factchat-first-bar',
    id: 'studio-readiness-section',
    'aria-label': '서울대 FactChat API 키 및 사전 준비 안내',
  });

  const keyBar = h('div', { class: 'fc-compact-row' });
  keyBar.appendChild(h('div', { class: 'fc-compact-label-col' }, [
    h('div', { class: 'fc-compact-title-line' }, [
      h('b', { text: isLocal ? '서울대 FactChat API 키' : '서울대 FactChat API 키 연결 방법' }),
      h('span', { class: 'badge ' + (meta.tone || 'warn'), id: 'factchat-status-badge', text: isLocal ? meta.badge : '정적 웹 · 로컬 실행 필요' }),
    ]),
    h('div', { class: 'fc-compact-sub', text: 'AI 그림을 만들 때 사용합니다. 사진으로 시작하면 지금 입력하지 않아도 됩니다.' }),
  ]));

  const rightControls = h('div', { class: 'fc-compact-ctrl-col' });
  if (!isLocal) {
    rightControls.appendChild(h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      id: 'btn-static-factchat-guide',
      text: '로컬 스튜디오 실행 안내 보기',
      onclick: () => {
        readinessUiState.expandedCard = readinessUiState.expandedCard === 'factchat' ? '' : 'factchat';
        onRerender();
      },
    }));
  } else if (!isConnected && !readinessUiState.editingConnectedKey) {
    const inp = h('input', {
      type: 'password',
      id: 'factchat-masked-key-input',
      class: 'fc-compact-input',
      autocomplete: 'off',
      spellcheck: 'false',
      placeholder: '발급받은 FactChat API 키 붙여넣기',
      'aria-label': '서울대 FactChat API 키',
    });
    const btnConn = h('button', {
      type: 'button',
      class: 'btn-sm',
      id: 'btn-connect-factchat-key',
      text: fc.busy ? '확인 중…' : '연결',
      disabled: fc.busy ? 'disabled' : null,
      onclick: async () => {
        const rawKey = (inp.value || '').trim();
        if (!rawKey) {
          toast('서울대 FactChat API 키를 입력해 주세요.', 'bad');
          inp.focus();
          return;
        }
        inp.value = '';
        await connectFactchatKeyToLocalServer(rawKey, { onRerender, toast });
      },
    });
    inp.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); btnConn.click(); }
    });
    rightControls.append(inp, btnConn);
  } else {
    rightControls.append(
      h('span', { class: 'fc-connected-summary', text: `${fc.maskedHint || '키 보호 연결됨'}${fc.recommendedModel ? ' · ' + fc.recommendedModel : ''}` }),
      h('button', {
        type: 'button',
        class: 'mini',
        id: 'btn-disconnect-factchat-key',
        text: '연결 해제',
        onclick: async () => {
          await disconnectFactchatFromLocalServer({ onRerender, toast });
        },
      }),
    );
  }

  rightControls.appendChild(h('button', {
    type: 'button',
    class: 'mini',
    id: 'btn-factchat-issue-guide',
    text: '발급 방법',
    onclick: () => {
      readinessUiState.expandedCard = readinessUiState.expandedCard === 'factchat' ? '' : 'factchat';
      onRerender();
    },
  }));
  keyBar.appendChild(rightControls);
  outer.appendChild(keyBar);

  if (fc.lastMessage) {
    outer.appendChild(h('div', { class: 'fc-compact-msg', text: fc.lastMessage }));
  }

  const guideOpen = Boolean(readinessUiState.expandedCard);
  const fullLegacyPanel = renderLegacyFullReadinessPanel(hooks);
  if (isLocal && !isConnected) {
    const dupInp = fullLegacyPanel.querySelector && fullLegacyPanel.querySelector('#factchat-masked-key-input');
    if (dupInp) dupInp.id = 'factchat-detail-key-input';
  }
  outer.appendChild(h('details', {
    class: 'fc-onboarding-1line',
    id: 'onboarding-1line-details',
    open: guideOpen ? 'open' : null,
    ontoggle: (ev) => { if (!ev.currentTarget.open) readinessUiState.expandedCard = ''; },
  }, [
    h('summary', { text: '처음 사용하시나요? 업무용 계정과 API 키 준비 방법' }),
    h('div', { class: 'fc-onboarding-body' }, [fullLegacyPanel]),
  ]));
  return outer;
}

function renderLegacyFullReadinessPanel(hooks) {
  const { onRerender, onOrgChanged, toast } = hooks;
  const orgState = loadOrgReadiness();
  const fc = readinessUiState.factchat;
  const fcMeta = FACTCHAT_STATUS_META[fc.state] || FACTCHAT_STATUS_META.disconnected;
  const legacyInfo = AI.inspectLegacyBrowserKey();
  const acctCount = [orgState.googleWorkReady, orgState.githubOrgMemberReady, orgState.githubRepoAdminReady].filter(Boolean).length;
  const isExpanded = !orgState.dismissedOrStarted || readinessUiState.forceExpanded;

  // 재방문 시 접힌 '준비 사항' 요약 막대 (언제든 펼쳐 재설정 가능)
  if (!isExpanded) {
    return h('section', {
      class: 'readiness-collapsed-bar',
      id: 'studio-readiness-section',
      'aria-label': '시작 전 준비 사항 요약 및 재설정',
    }, [
      h('div', { class: 'readiness-collapsed-info' }, [
        h('b', { text: '준비 사항' }),
        h('span', {
          class: 'badge ' + (acctCount === 3 ? 'ok' : 'warn'),
          text: `업무용 계정·조직 ${acctCount}/3 확인${orgState.orgName ? ` (${orgState.orgName})` : ''}`,
        }),
        h('span', {
          class: 'badge ' + fcMeta.badgeClass,
          id: 'factchat-status-badge-collapsed',
          text: `FactChat: ${fcMeta.label}`,
        }),
        legacyInfo.hasLegacyFactchatKey ? h('span', {
          class: 'badge bad',
          text: '이전 브라우저 저장 키 정리 필요',
        }) : null,
      ]),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'mini',
          id: 'btn-expand-readiness',
          text: '준비 사항 열기 · 재설정',
          onclick: () => {
            readinessUiState.forceExpanded = true;
            onRerender();
          },
        }),
      ]),
    ]);
  }

  const defaultDetailOpen = isWideViewport();

  // -------------------------------------------------------------------------
  // 상단 시작 안내 원문 (§2 필수 표시 문구 정확히 일치)
  // -------------------------------------------------------------------------
  const introBox = h('div', { class: 'readiness-verbatim-lead' }, [
    h('div', { class: 'readiness-eyebrow-row' }, [
      h('span', { class: 'starter-eyebrow', text: '시작 안내 · 단계 번호와 무관한 사전 준비' }),
      orgState.dismissedOrStarted ? h('button', {
        type: 'button',
        class: 'mini',
        id: 'btn-collapse-readiness',
        text: '준비 사항 접기',
        onclick: () => {
          readinessUiState.forceExpanded = false;
          readinessUiState.highlightCard = '';
          onRerender();
        },
      }) : null,
    ]),
    h('p', { class: 'readiness-lead-heading' }, [
      h('strong', { text: '학회 디자인 스튜디오를 시작하기 전에 두 가지를 준비해 주세요.' }),
    ]),
    h('p', { class: 'readiness-lead-item' }, [
      h('strong', { text: '1. 업무용 Google 계정과 GitHub 기관 공간을 준비해 주세요.' }),
      h('br'),
      '담당자가 바뀌어도 행사 자료와 홈페이지를 계속 관리할 수 있도록 소속 기관에서 제공하거나 승인한 Google 업무용 계정을 사용하세요. GitHub에서는 담당자마다 본인 계정으로 로그인하고, 학회나 부서의 조직(Organization)에 참여하세요. 조직이 없다면 담당자와 협의해 새로 만드세요. 행사 홈페이지 저장소는 해당 조직 소유로 만드세요.',
    ]),
    h('p', { class: 'readiness-lead-item' }, [
      h('strong', { text: '2. 서울대학교 스누챗(SNUChat·FactChat)에서 API 키를 발급받아 안전하게 보관해 주세요.' }),
      h('br'),
      'API 키는 스튜디오가 내 권한으로 AI를 사용할 때 필요한 비밀키입니다. 이미지 생성에 크레딧이 사용될 수 있습니다. 키는 기관이 승인한 비밀번호 관리 도구에 보관하세요. 이메일·메신저·공유 문서·GitHub에는 올리지 마세요.',
    ]),
    h('p', { class: 'readiness-lead-foot', text: '아직 준비되지 않으셨나요? 먼저 행사 정보를 작성하고 사진과 디자인을 미리 볼 수 있습니다. 필요한 기능을 사용할 때 다시 안내해 드립니다.' }),
  ]);

  // -------------------------------------------------------------------------
  // 카드 ① 업무용 Google 계정과 GitHub 기관 공간
  // -------------------------------------------------------------------------
  const orgInput = h('input', {
    type: 'text',
    class: 'f-input',
    id: 'readiness-org-name-input',
    value: orgState.orgName,
    spellcheck: 'false',
    placeholder: '예: example-lab 또는 snu-math-conf (영문·숫자·하이픈)',
    onchange: (ev) => {
      const cleaned = sanitizeGithubOwnerName(ev.target.value);
      ev.target.value = cleaned;
      saveOrgReadiness({ orgName: cleaned });
      if (typeof onOrgChanged === 'function') onOrgChanged(cleaned);
      toast(cleaned ? `기관·학회 조직 이름(${cleaned})을 저장했습니다. ⑤ 홈페이지 공개·운영 단계에서도 함께 제안됩니다.` : '조직 이름을 비웠습니다.');
    },
  });

  const makeManualCheck = (fieldKey, idAttr, labelTxt) => h('label', { class: 'readiness-check-row', for: idAttr }, [
    h('input', {
      type: 'checkbox',
      id: idAttr,
      checked: orgState[fieldKey] ? 'checked' : null,
      onchange: (ev) => {
        saveOrgReadiness({ [fieldKey]: Boolean(ev.target.checked) });
        onRerender();
      },
    }),
    h('span', { text: labelTxt }),
  ]);

  const cardAccount = h('article', {
    class: 'readiness-card' + (readinessUiState.highlightCard === 'account' ? ' is-highlighted' : ''),
    id: 'readiness-card-account',
  }, [
    h('div', { class: 'readiness-card-head' }, [
      h('div', {}, [
        h('h3', { class: 'readiness-card-title', text: '① 업무용 계정 · GitHub 기관 조직' }),
        h('p', { class: 'readiness-card-summary', text: 'Google은 자료 보관과 신청 관리(Drive·Forms·Sheets)에, GitHub 조직(Organization)은 행사 사이트 소유와 담당자별 권한 관리에 씁니다.' }),
      ]),
      h('span', {
        class: 'badge ' + (acctCount === 3 ? 'ok' : 'warn'),
        id: 'account-readiness-badge',
        text: acctCount === 3 ? '사용자 확인 완료 (3/3)' : `사용자 직접 확인 (${acctCount}/3)`,
      }),
    ]),
    h('details', { class: 'readiness-howto', open: defaultDetailOpen ? true : null }, [
      h('summary', { class: 'readiness-howto-sum', text: '따라 하기 · 로그인 링크 및 조직 권한 확인' }),
      h('div', { class: 'readiness-howto-body' }, [
        h('div', { class: 'readiness-link-row' }, [
          h('a', { class: 'btn-sm ghost', href: 'https://accounts.google.com/', target: '_blank', rel: 'noopener noreferrer', id: 'link-google-work-login', text: 'Google 업무용 계정 로그인 ↗' }),
          h('a', { class: 'btn-sm ghost', href: 'https://github.com/login', target: '_blank', rel: 'noopener noreferrer', id: 'link-github-login', text: 'GitHub 로그인 ↗' }),
          h('a', { class: 'btn-sm ghost', href: 'https://github.com/settings/organizations', target: '_blank', rel: 'noopener noreferrer', id: 'link-github-orgs', text: '내 조직 확인 ↗' }),
          h('a', { class: 'btn-sm ghost', href: 'https://github.com/organizations/new', target: '_blank', rel: 'noopener noreferrer', id: 'link-github-org-new', text: 'GitHub 조직 만들기 ↗' }),
        ]),
        h('ul', { class: 'readiness-notes-list' }, [
          h('li', { text: '기관이 제공하는 Google 업무용 계정이 있으면 우선 사용하고, 공유 드라이브(Shared Drive)를 쓸 수 있으면 기관 정책 범위에서 활용하세요. 새 유료 Workspace 계약이나 공동 로그인용 공용 계정 개설을 기본 경로로 삼지 않습니다.' }),
          h('li', { text: 'GitHub 조직이 이미 있으면 새로 만들지 말고 기존 조직 관리자에게 초대를 요청하세요. 후임자에게는 비밀번호나 API 키를 넘기지 않고 조직 역할과 저장소 접근 권한으로만 인계합니다.' }),
          h('li', { text: '위 링크를 누른 것만으로는 준비 완료로 표시되지 않습니다. 실제 로그인과 권한을 확인한 뒤 아래 항목을 직접 체크해 주세요.' }),
        ]),
        h('div', { class: 'row', style: 'margin:8px 0;gap:6px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'mini',
            id: 'btn-copy-google-req-template',
            text: '기관 Google 계정·공유 드라이브 요청 문구 복사',
            onclick: async () => {
              await navigator.clipboard.writeText(GOOGLE_WORK_ACCOUNT_REQUEST_TEMPLATE);
              toast('기관 담당자에게 보낼 업무용 Google 계정·공유 드라이브 요청 문구를 복사했습니다.');
            },
          }),
        ]),
        h('label', { class: 'f-label', style: 'margin-top:8px' }, [
          '학회·부서 GitHub 조직 이름 (⑤ 홈페이지 공개·운영과 공유)',
          orgInput,
          h('span', { class: 'f-help', text: '여기에 입력한 조직 이름을 5단계 저장소 소유자(Owner)로 기본 제안하되, 실제 저장소 주소와 일치하는지 다시 대조합니다.' }),
        ]),
        h('div', { class: 'readiness-checks-box' }, [
          makeManualCheck('googleWorkReady', 'chk-ready-google-work', '소속 기관이 제공·승인한 Google 업무용 계정(또는 공유 드라이브) 사용을 직접 확인했습니다.'),
          makeManualCheck('githubOrgMemberReady', 'chk-ready-github-org', '담당자 본인 GitHub 계정으로 로그인하고 학회·부서 조직(Organization) 가입(참여)을 직접 확인했습니다.'),
          makeManualCheck('githubRepoAdminReady', 'chk-ready-github-repo-admin', '해당 조직에서 행사 저장소 생성 및 관리(Settings → Pages) 권한을 직접 확인했습니다.'),
        ]),
      ]),
    ]),
  ]);

  // -------------------------------------------------------------------------
  // 카드 ② 서울대 스누챗(SNUChat·FactChat) API 키 발급 및 안전한 연결
  // -------------------------------------------------------------------------
  const gwSelect = h('select', {
    class: 'f-input',
    id: 'factchat-gateway-select',
    onchange: (ev) => { readinessUiState.factchat.gatewayBase = ev.target.value; },
  }, OFFICIAL_FACTCHAT_GATEWAYS.map(([url, label]) => h('option', {
    value: url,
    selected: fc.gatewayBase === url ? 'selected' : null,
    text: label,
  })));

  const maskedKeyInput = h('input', {
    type: 'password',
    class: 'f-input',
    id: 'factchat-masked-key-input',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: '스누챗·FactChat API 키 붙여 넣기 (전송 즉시 입력칸에서 지워짐)',
  });
  const keychainOptIn = h('input', {
    type: 'checkbox',
    id: 'factchat-save-keychain',
    disabled: readinessUiState.keychainSupported ? null : true,
  });
  const shareTextOptIn = h('input', {
    type: 'checkbox',
    id: 'factchat-share-text-optin',
    checked: fc.shareTextConsent ? 'checked' : null,
  });

  const legacyBanner = legacyInfo.hasLegacyFactchatKey ? h('div', {
    class: 'msg warn',
    id: 'legacy-factchat-key-notice',
    style: 'margin-bottom:10px',
  }, [
    h('b', { text: '이전 버전 브라우저 저장 키가 감지되었습니다 (키 값은 표시하지 않음)' }),
    h('p', {
      style: 'margin:4px 0 8px;font-size:12.5px',
      text: '예전 편집기에서 이 브라우저에 기억해 둔 FactChat 키가 남아 있습니다. 보안을 위해 스튜디오는 이 키를 서버로 자동 전송하지 않으며 다른 서비스(OpenAI 등)의 키도 임의로 건드리지 않습니다. 아래 버튼으로 브라우저 저장 키를 먼저 지운 뒤 로컬 서버에 안전하게 연결하세요.',
    }),
    h('button', {
      type: 'button',
      class: 'btn-sm',
      id: 'btn-wipe-legacy-factchat-key',
      text: '기존 키 지우기',
      onclick: () => {
        const res = AI.clearLegacyFactchatBrowserKey();
        toast(res.cleared
          ? '이 브라우저에 저장되어 있던 이전 FactChat 키를 안전하게 삭제했습니다(다른 서비스 설정 보존).'
          : '삭제할 FactChat 브라우저 저장 키가 없습니다.');
        onRerender();
      },
    }),
  ]) : null;

  const connectBox = readinessUiState.showConnectForm ? h('div', {
    class: 'readiness-connect-box',
    id: 'factchat-connect-box',
  }, readinessUiState.serverConnected ? [
    h('b', { text: '로컬 스튜디오(127.0.0.1) 안전 연결 — 키는 브라우저에 저장되지 않고 서버로만 1회 전달됩니다' }),
    h('div', { style: 'display:grid;grid-template-columns:1fr;gap:10px;margin-top:8px' }, [
      h('label', { class: 'f-label' }, ['공식 게이트웨이 주소 (임의 호스트 전송 차단)', gwSelect]),
      h('label', { class: 'f-label' }, ['FactChat API 키 (마스킹 입력)', maskedKeyInput]),
    ]),
    h('div', { style: 'display:grid;gap:6px;margin:8px 0' }, [
      h('label', { class: 'readiness-check-row', for: 'factchat-save-keychain' }, [
        keychainOptIn,
        h('span', {
          text: readinessUiState.keychainSupported
            ? '선택적 장기 보관: 이 개인 Mac의 운영체제 비밀 저장소(macOS 키체인)에도 보관 (공용 컴퓨터는 체크하지 마세요 — 기본은 세션 메모리 전용)'
            : '운영체제 키체인 미지원 환경: 공용 컴퓨터 안전 기본값인 이번 실행(세션 메모리)에만 보관합니다.',
        }),
      ]),
      h('label', { class: 'readiness-check-row', for: 'factchat-share-text-optin' }, [
        shareTextOptIn,
        h('span', { text: '동일 계정 동의: 공문·포스터 원고 텍스트 추출 기능에서도 이 로컬 서버 연결을 경유해 사용 (키를 브라우저로 다시 내려보내지 않음)' }),
      ]),
    ]),
    h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-factchat-submit-key',
        disabled: readinessUiState.busyAction ? true : null,
        text: readinessUiState.busyAction === 'connect' ? '연결 중…' : '로컬 서버 메모리에 연결 (미검증 상태로 등록)',
        onclick: async () => {
          const rawKey = String(maskedKeyInput.value || '').trim();
          maskedKeyInput.value = ''; // 전송 즉시 입력칸에서 제거!
          if (!rawKey) {
            toast('연결할 FactChat API 키를 입력해 주세요.', 'bad');
            return;
          }
          if (/\s/.test(rawKey) || /[^\x21-\x7e]/.test(rawKey)) {
            toast('키에 공백·줄바꿈·한글이 섞여 있습니다. 발급 화면에서 다시 복사해 붙여 넣으세요.', 'bad');
            return;
          }
          readinessUiState.busyAction = 'connect';
          onRerender();
          try {
            await postFactchatAction('/api/factchat/connect', {
              api_key: rawKey,
              gateway_base: gwSelect.value,
              persist_keychain: Boolean(keychainOptIn.checked && readinessUiState.keychainSupported),
              share_text_consent: Boolean(shareTextOptIn.checked),
            });
            readinessUiState.actionFeedback = '로컬 서버 세션 메모리에 키를 등록했습니다(현재 상태: 설정됨·미검증). 이어서 [연결 확인]을 눌러 무료로 이미지 모델 권한을 확인하세요.';
            readinessUiState.actionFeedbackKind = 'ok';
            toast('키를 로컬 서버에만 안전하게 전달하고 입력칸을 즉시 비웠습니다. 이제 [연결 확인]을 눌러 주세요.');
          } catch (err) {
            readinessUiState.actionFeedback = err.message;
            readinessUiState.actionFeedbackKind = 'bad';
            toast(err.message, 'bad');
          } finally {
            readinessUiState.busyAction = '';
            onRerender();
          }
        },
      }),
      h('button', {
        type: 'button',
        class: 'mini',
        text: '입력창 닫기',
        onclick: () => {
          maskedKeyInput.value = '';
          readinessUiState.showConnectForm = false;
          onRerender();
        },
      }),
    ]),
  ] : [
    h('b', { text: '이미지 직접 생성은 로컬 스튜디오 또는 기관에서 승인한 연결 서버가 필요합니다' }),
    h('p', {
      style: 'margin:6px 0 8px;font-size:12.5px',
      text: '현재 정적 웹 페이지 모드이므로 보안을 위해 브라우저에서 API 키를 입력받지 않으며 외부 페이지가 사용자 컴퓨터에 임의 연결하지도 않습니다. Mac 터미널에서 로컬 스튜디오 서버를 실행하거나, 스누챗 웹에서 직접 만든 이미지를 가져와 사용할 수 있습니다.',
    }),
    h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        id: 'btn-copy-local-server-cmd',
        text: '로컬 실행 명령 복사 (python3 scripts/studio_server.py --port 8765)',
        onclick: async () => {
          await navigator.clipboard.writeText('python3 scripts/studio_server.py --port 8765');
          toast('Mac 터미널용 로컬 스튜디오 실행 명령을 복사했습니다(실제 비밀키는 명령문에 적지 마세요).');
        },
      }),
    ]),
  ]) : null;

  const keyStepsBox = readinessUiState.showKeySteps ? h('div', {
    class: 'readiness-steps-box',
    id: 'factchat-6steps-box',
  }, [
    h('table', { class: 'readiness-steps-table' }, [
      h('thead', {}, [
        h('tr', {}, [
          h('th', { text: '순서' }),
          h('th', { text: '발급 및 연결 방법' }),
          h('th', { text: '성공 확인 · 복구' }),
        ]),
      ]),
      h('tbody', {}, SNU_KEY_GUIDE_6_STEPS.map((row) => h('tr', {}, [
        h('td', { class: 'step-num-cell', text: String(row.step) }),
        h('td', { text: row.desc }),
        h('td', { text: row.verify }),
      ]))),
    ]),
    h('div', { class: 'f-help', style: 'margin-top:8px' }, [
      '학교 화면의 메뉴 확인이나 연동 문의에 추가 정보가 필요할 때는 ',
      h('b', { text: '키 값 없이 필요한 자료' }),
      '(공식 개발 문서 주소, 민감정보를 가린 메뉴 화면, 허용 모델 이름과 비용 단위)만 확인하며 원본 키·인증 헤더·전체 설정 파일은 절대 공유하지 마세요.',
    ]),
  ]) : null;

  const cardFactchat = h('article', {
    class: 'readiness-card' + (readinessUiState.highlightCard === 'factchat' ? ' is-highlighted' : ''),
    id: 'readiness-card-factchat',
  }, [
    h('div', { class: 'readiness-card-head' }, [
      h('div', {}, [
        h('h3', { class: 'readiness-card-title', text: '② 서울대 스누챗(SNUChat·FactChat) API 키' }),
        h('p', { class: 'readiness-card-summary', text: fcMeta.summary }),
      ]),
      h('span', {
        class: 'badge ' + fcMeta.badgeClass,
        id: 'factchat-status-badge',
        'data-fc-state': fc.state,
        text: fcMeta.label,
      }),
    ]),
    legacyBanner,
    h('details', { class: 'readiness-howto', open: defaultDetailOpen ? true : null }, [
      h('summary', { class: 'readiness-howto-sum', text: '따라 하기 · 키 발급 6단계 및 로컬 안전 연결' }),
      h('div', { class: 'readiness-howto-body' }, [
        h('div', { class: 'readiness-link-row' }, [
          h('a', {
            class: 'btn-sm ghost',
            href: 'https://my.snu.ac.kr/',
            target: '_blank',
            rel: 'noopener noreferrer',
            id: 'btn-open-snuchat-portal',
            title: '서울대학교 포털(my.snu.ac.kr)을 열고 로그인한 뒤 스누챗(SNUChat) 서비스로 이동합니다(미확인 추정 도메인이나 API 주소를 로그인 링크로 쓰지 않음)',
            text: '스누챗 열기 (서울대 포털) ↗',
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-toggle-key-howto',
            'aria-expanded': String(readinessUiState.showKeySteps),
            text: readinessUiState.showKeySteps ? '키 발급 방법 접기' : '키 발급 방법',
            onclick: () => {
              readinessUiState.showKeySteps = !readinessUiState.showKeySteps;
              onRerender();
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-open-safe-connect',
            'aria-expanded': String(readinessUiState.showConnectForm),
            text: '안전하게 연결',
            onclick: () => {
              readinessUiState.showConnectForm = !readinessUiState.showConnectForm;
              onRerender();
              if (readinessUiState.showConnectForm) {
                setTimeout(() => document.getElementById('factchat-masked-key-input')?.focus(), 20);
              }
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-verify-factchat',
            disabled: (!readinessUiState.serverConnected || fc.state === 'disconnected' || readinessUiState.busyAction) ? true : null,
            title: '이미지를 생성하거나 크레딧을 시험 차감하지 않고 무료 모델·잔액 조회만으로 권한을 확인합니다',
            text: readinessUiState.busyAction === 'verify' ? '확인 중…' : '연결 확인 (0 크레딧)',
            onclick: async () => {
              readinessUiState.busyAction = 'verify';
              onRerender();
              try {
                const res = await postFactchatAction('/api/factchat/verify', {});
                readinessUiState.actionFeedback = res.message_ko || '무료 연결 확인을 마쳤습니다.';
                readinessUiState.actionFeedbackKind = (readinessUiState.factchat.state === 'permission_or_quota_issue') ? 'warn' : 'ok';
                toast(readinessUiState.actionFeedback, readinessUiState.actionFeedbackKind === 'warn' ? 'bad' : 'ok');
              } catch (err) {
                readinessUiState.actionFeedback = err.message;
                readinessUiState.actionFeedbackKind = 'bad';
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
            id: 'btn-disconnect-factchat',
            disabled: (!readinessUiState.serverConnected || fc.state === 'disconnected' || readinessUiState.busyAction) ? true : null,
            text: '연결 해제',
            onclick: async () => {
              readinessUiState.busyAction = 'disconnect';
              onRerender();
              try {
                await postFactchatAction('/api/factchat/disconnect', { clear_keychain: true });
                readinessUiState.actionFeedback = '로컬 스튜디오의 키 연결을 해제했습니다. (주의: 로컬 연결 해제와 스누챗 API Gateway에서의 키 영구 폐기는 다르므로, 공용 PC 사용 후나 유출 의심 시 발급처에서 키를 폐기하세요.)';
                readinessUiState.actionFeedbackKind = 'info';
                toast('로컬 스튜디오 FactChat 연결을 해제했습니다.');
              } catch (err) {
                readinessUiState.actionFeedback = err.message;
                readinessUiState.actionFeedbackKind = 'bad';
                toast(err.message, 'bad');
              } finally {
                readinessUiState.busyAction = '';
                onRerender();
              }
            },
          }),
        ]),
        h('p', {
          class: 'f-help',
          style: 'margin:4px 0 8px',
          text: '안내: 서울대 포털(my.snu.ac.kr) 로그인 후 본인에게 허용된 스누챗(SNUChat) 메뉴로 접속하세요. 타 대학 로그인 주소나 API 게이트웨이 호출 주소는 로그인 화면이 아닙니다.',
        }),
        keyStepsBox,
        connectBox,
        (fc.state !== 'disconnected' || fc.lastErrorKo || readinessUiState.actionFeedback) ? h('div', {
          class: 'readiness-status-detail',
          id: 'factchat-status-detail',
        }, [
          h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;font-size:12.5px' }, [
            h('span', {}, [h('b', { text: '현재 상태: ' }), fcMeta.label]),
            fc.configuredSource ? h('span', {}, [
              h('b', { text: '보관 위치: ' }),
              fc.configuredSource === 'env' ? '서버 환경변수(FACTCHAT_API_KEY)' : (fc.configuredSource === 'macos_keychain' ? 'macOS 키체인 + 세션 메모리' : '로컬 서버 세션 메모리(종료 시 즉시 소멸)'),
            ]) : null,
            h('span', {}, [
              h('b', { text: '허용 이미지 모델: ' }),
              fc.imageModels.length ? `${fc.imageModels.length}개 (${fc.recommendedModel || fc.imageModels[0].id})` : (fc.state === 'configured_unverified' ? '미확인 ([연결 확인] 필요)' : '없음'),
            ]),
            h('span', {}, [h('b', { text: '크레딧 잔액: ' }), fc.creditsNote || '확인 불가']),
          ]),
          fc.lastErrorKo ? h('div', { class: 'msg warn', style: 'margin-top:6px;margin-bottom:0', text: fc.lastErrorKo }) : null,
          (!fc.lastErrorKo && readinessUiState.actionFeedback) ? h('div', {
            class: 'f-help',
            style: 'margin-top:6px;color:var(--ink)',
            text: readinessUiState.actionFeedback,
          }) : null,
        ]) : null,
      ]),
    ]),
  ]);

  const actionRow = h('div', { class: 'readiness-bottom-actions' }, [
    h('button', {
      type: 'button',
      class: 'btn',
      id: 'btn-readiness-confirm-start',
      text: '준비 상태 확인 후 시작',
      onclick: () => {
        saveOrgReadiness({ dismissedOrStarted: true });
        readinessUiState.forceExpanded = false;
        readinessUiState.highlightCard = '';
        onRerender();
        toast(`준비 상태를 저장했습니다(계정·조직 ${acctCount}/3 · FactChat ${fcMeta.label}). 상단 [준비 사항]에서 언제든 다시 열 수 있습니다.`);
      },
    }),
    h('button', {
      type: 'button',
      class: 'btn ghost',
      id: 'btn-readiness-skip-explore',
      text: '나중에 준비하고 둘러보기',
      onclick: () => {
        saveOrgReadiness({ dismissedOrStarted: true });
        readinessUiState.forceExpanded = false;
        readinessUiState.highlightCard = '';
        onRerender();
        toast('키와 계정 준비 없이 바로 둘러보기를 시작합니다. 사진 업로드·갤러리 8장·픽토그램·활자 표지와 ZIP 내보내기를 모두 사용할 수 있습니다.');
      },
    }),
  ]);

  return h('section', {
    class: 'readiness-panel',
    id: 'studio-readiness-section',
    'aria-label': '학회 디자인 스튜디오 시작 전 두 가지 준비 안내',
  }, [
    introBox,
    h('div', { class: 'readiness-cards-grid' }, [cardAccount, cardFactchat]),
    actionRow,
  ]);
}
