// conference-site 웹 도구 — 화면 연결
import { TABS, WIZARD_STEPS, WEB_STYLES, NEW_WEB_STYLES, LEGACY_WEB_SAMPLE_IDS, POSTER_LAYOUTS, POSTER_SIZES } from './fields.js';
import { renderFields, getPath, setPath, makeAutoSlug, makeAutoSpeakerId, h } from './form.js';
import { renderPasteHelper, explainCheckItem, findAssetOwnerPath } from './paste.js';
import { renderPrepChecklist, renderSheetGuide, renderDeployGuide } from './guide.js';

const ICON_ALERT = '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>';
const ICON_KEY = '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3m-3 3 3 3m-5.5-.5 2.5 2.5"/></svg>';
import * as E from './engine.js';
import * as AI from './ai.js';
import * as D from './design.js';

const DRAFT_KEY = 'conf-builder:draft';
const REPO = 'https://github.com/songh2/conference-site';
const MODE_KEY = 'conf-builder:mode';
const SPLIT_KEY = 'conf-builder:split';
const TAB_SESSION_ID = 'tab-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
const ICON_CHECK_ORB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const state = {
  data: null, mode: 'wizard', tab: 'wiz-basic', previewHash: '#home',
  openSet: new Set(), themes: [], check: null, savedAt: null, draftRev: 0,
  externalConflict: false, aiResult: null, device: 'pc', split: 'even', navFilter: '',
  autoRecommend: false, recInfo: null, designUndo: null,
  previewSeq: 0, miniSeq: 0, lastZipAudit: null, zipAuditLoading: false,
};
const $ = (sel) => document.querySelector(sel);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tl = (o) => (o && typeof o === 'object' ? (o.ko || o.en || '') : (o || ''));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

const HUMANITIES_CUES = [
  '심포지엄', '인문', '사회', '도시', '기억', '역사', '문학', '철학',
  '예술', '문화', '언어', '공동', '학술지', '비평', '고전', '아카이브',
  '법학', '교육', '심리', '종교', '인류', '미학',
  'symposium', 'humanities', 'history', 'literature', 'philosophy',
  'culture', 'urban', 'memory', 'archive', 'joint', 'monograph', 'society',
];

function estimateTitleLines(rawTitle) {
  const txt = String(rawTitle || '').trim();
  if (!txt) return 1;
  let total = 0;
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let units = 0;
    for (const ch of line) {
      const cp = ch.codePointAt(0) || 0;
      if ((cp >= 0xAC00 && cp <= 0xD7A3) || (cp >= 0x3130 && cp <= 0x318F) || (cp >= 0x4E00 && cp <= 0x9FFF) || (cp >= 0x3400 && cp <= 0x4DBF) || (cp >= 0xF900 && cp <= 0xFAFF)) units += 1.0;
      else if (/\s/.test(ch)) units += 0.35;
      else units += 0.56;
    }
    total += Math.max(1, Math.ceil(units / 11.5));
  }
  return Math.max(1, total);
}

function recommendWebStyleLocal(d) {
  const cur = d || {};
  const lang = cur.lang_default === 'en' ? 'en' : 'ko';
  const heroImg = String((cur.hero && cur.hero.image) || '').trim();
  const progDates = new Set((cur.program || []).map((p) => p && p.date).filter(Boolean));
  const dates = cur.dates || {};
  const multiday = progDates.size >= 2 || (cur.program || []).length >= 2 || Boolean(dates.start && dates.end && dates.end > dates.start);
  const titleObj = cur.title || {};
  const titleTxt = (typeof titleObj === 'string' ? titleObj : (titleObj[lang] || titleObj.ko || titleObj.en || ''));
  const estLines = estimateTitleLines(titleTxt);
  const blob = [
    tl(cur.title), (cur.title && cur.title.en) || '',
    tl(cur.subtitle), (cur.subtitle && cur.subtitle.en) || '',
    tl(cur.kicker), tl(cur.host), tl(cur.about),
  ].join(' ').toLowerCase();
  const humanities = HUMANITIES_CUES.some((kw) => blob.includes(kw));

  if (heroImg && multiday) {
    return { style: 'field-forum', estimated_lines: estLines, reason: '대표 사진과 여러 날 일정을 함께 보여 주고 날짜별로 바로 찾아볼 수 있어 이 안을 추천합니다.' };
  }
  if (estLines >= 3 || (estLines >= 2 && titleTxt.replace(/\n/g, '').trim().length >= 16) || humanities) {
    return { style: 'editorial-index', estimated_lines: estLines, reason: '긴 제목의 줄바꿈과 발표 순서를 학술지 표지와 목차처럼 또렷하게 읽을 수 있어 이 안을 추천합니다.' };
  }
  if (heroImg) {
    return { style: 'form-study', estimated_lines: estLines, reason: '대표 사진과 시간 흐름에 따른 강연 일정을 한눈에 정돈해 보여 줄 수 있어 이 안을 추천합니다.' };
  }
  return { style: 'form-study', estimated_lines: estLines, reason: '사진이 없어도 연구 주제를 선으로 표현하고 시간 순서대로 일정을 읽을 수 있어 이 안을 추천합니다.' };
}

function applyAutoRecommendation(d) {
  if (!d || typeof d !== 'object') return;
  const rec = recommendWebStyleLocal(d);
  state.recInfo = rec;
  if (state.autoRecommend) {
    d.web_style = rec.style;
  }
}

function pushDesignUndo(label) {
  const d = state.data || {};
  state.designUndo = {
    label: label || '이전 설정',
    autoRecommend: state.autoRecommend,
    hasWebStyle: Object.prototype.hasOwnProperty.call(d, 'web_style'),
    web_style: d.web_style,
    hasWebDesign: Object.prototype.hasOwnProperty.call(d, 'web_design'),
    web_design: d.web_design ? JSON.parse(JSON.stringify(d.web_design)) : undefined,
    theme: d.theme !== undefined ? JSON.parse(JSON.stringify(d.theme)) : undefined,
    hero: d.hero ? JSON.parse(JSON.stringify(d.hero)) : undefined,
    logo: d.logo ? JSON.parse(JSON.stringify(d.logo)) : undefined,
  };
}

function undoDesignChange() {
  const u = state.designUndo;
  if (!u || !state.data) return;
  const d = state.data;
  if (u.hasWebStyle) d.web_style = u.web_style; else delete d.web_style;
  if (u.hasWebDesign && u.web_design !== undefined) d.web_design = u.web_design; else delete d.web_design;
  if (u.theme !== undefined) d.theme = u.theme; else delete d.theme;
  if (u.hero !== undefined) d.hero = u.hero;
  if (u.logo !== undefined) d.logo = u.logo;
  state.autoRecommend = Boolean(u.autoRecommend);
  state.designUndo = null;
  state.lastZipAudit = null;
  saveNow();
  renderNav();
  renderTab();
  refreshPreview();
  refreshCheck();
  toast('디자인 선택을 이전 상태로 되돌렸습니다.');
}

function loadMode() {
  try { return localStorage.getItem(MODE_KEY) === 'full' ? 'full' : 'wizard'; } catch (e) { return 'wizard'; }
}

const WIZ_TO_FULL = { 'wiz-basic': 'basic', 'wiz-schedule': 'program', 'wiz-theme': 'design', 'wiz-finish': 'export' };
const FULL_TO_WIZ = {
  start: 'wiz-basic', basic: 'wiz-basic', people: 'wiz-basic', registration: 'wiz-basic', more: 'wiz-basic',
  program: 'wiz-schedule', speakers: 'wiz-schedule',
  design: 'wiz-theme',
  poster: 'wiz-finish', export: 'wiz-finish', deploy: 'wiz-finish', json: 'wiz-finish',
};

// ---------------------------------------------------------------- 시작
init();
async function init() {
  state.mode = loadMode();
  state.tab = state.mode === 'wizard' ? 'wiz-basic' : 'start';
  wireChrome();
  syncModeButtons();
  await E.loadSavedAssets();
  const savedDraft = loadDraft();
  if (savedDraft) {
    state.data = savedDraft;
    state.recInfo = recommendWebStyleLocal(state.data);
  } else {
    state.data = await freshData();
    state.autoRecommend = true;
    applyAutoRecommendation(state.data);
  }
  ensureAutoIds(state.data);
  renderNav();
  renderTab();
  bootEngine();
}
function bootEngine() {
  E.start(setStatus).then(async () => {
    state.themes = await E.callJson('themes_list');
    if (['design', 'poster', 'wiz-theme', 'wiz-finish'].includes(state.tab)) renderTab();
    refreshPreview(); refreshCheck();
  }).catch((e) => setStatus('error', e.message));
}
function ensureAutoIds(d) {
  if (!d || typeof d !== 'object') return;
  if (!d.slug && tl(d.title)) d.slug = makeAutoSlug(d);
  for (const sp of d.speakers || []) {
    if (sp && !sp.id && tl(sp.name)) sp.id = makeAutoSpeakerId(sp, d.speakers);
  }
}
function setStatus(msg, detail) {
  const el = $('#engine');
  el.className = 'engine ' + (msg === 'ready' ? 'ok' : msg === 'error' ? 'bad' : 'busy');
  el.innerHTML = '';
  if (msg === 'ready') el.textContent = '● 준비됨';
  else if (msg === 'error') {
    el.append('● 엔진을 불러오지 못했습니다 ');
    el.appendChild(h('button', { type: 'button', class: 'btn-sm', text: '다시 시도', onclick: bootEngine }));
    el.title = detail || '';
    toast('파이썬 엔진을 불러오지 못했습니다: ' + (detail || '') + ' — 인터넷 연결을 확인하고 다시 시도하세요.', 'bad');
  } else el.textContent = '◌ ' + msg;
}

async function freshData() {
  const r = await fetch('template/conference.skeleton.json', { cache: 'no-cache' });
  const d = await r.json();
  for (const k of Object.keys(d)) if (k.startsWith('_')) delete d[k];
  d.slug = '';
  d.committees = [];
  d.program = [];
  d.updated = today();
  return d;
}
function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    state.savedAt = v.savedAt || null;
    state.draftRev = Number(v.rev) || 0;
    state.autoRecommend = Boolean(v.autoRecommend);
    state.externalConflict = false;
    return v.data || null;
  } catch (e) { return null; }
}
function saveNow(forceOverwrite = false) {
  try {
    const curRaw = localStorage.getItem(DRAFT_KEY);
    if (curRaw && !forceOverwrite) {
      const cur = JSON.parse(curRaw);
      const diskRev = Number(cur.rev) || 0;
      if (cur.tabId && cur.tabId !== TAB_SESSION_ID && diskRev > state.draftRev) {
        state.externalConflict = true;
        $('#saved').textContent = '⚠ 다른 탭에서 편집됨 — 덮어쓰기 보류 중';
        if (confirm('다른 브라우저 창(또는 탭)에서 이 행사 정보가 방금 수정되었습니다.\n첫 편집을 조용히 덮어쓰지 않도록 자동 저장을 멈췄습니다.\n\n[확인]을 누르면 이 창의 내용으로 덮어쓰고, [취소]를 누르면 상단 "원본 저장"으로 별도 보관하거나 새로고침해 최신본을 볼 수 있습니다.')) {
          state.externalConflict = false;
        } else {
          return;
        }
      }
      state.draftRev = Math.max(state.draftRev, diskRev) + 1;
    } else {
      state.draftRev = (state.draftRev || 0) + 1;
    }
    state.savedAt = new Date().toISOString();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ data: state.data, savedAt: state.savedAt, rev: state.draftRev, tabId: TAB_SESSION_ID, autoRecommend: Boolean(state.autoRecommend) }));
    $('#saved').textContent = '자동 저장 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  } catch (e) { $('#saved').textContent = '자동 저장 안 됨(브라우저 저장 공간 문제) — 원본 저장을 이용하세요'; }
}
window.addEventListener('storage', (ev) => {
  if (ev.key !== DRAFT_KEY || !ev.newValue) return;
  try {
    const incoming = JSON.parse(ev.newValue);
    if (incoming.tabId && incoming.tabId !== TAB_SESSION_ID && Number(incoming.rev) > state.draftRev) {
      state.externalConflict = true;
      const el = $('#saved');
      if (el) el.textContent = '⚠ 다른 창에서 새 저장 감지됨 (덮어쓰기 주의)';
      toast('다른 창/탭에서 행사 정보가 수정되었습니다. 덮어쓰지 않으려면 한쪽 창만 사용하거나 새로고침해 최신본을 불러오세요.', 'bad');
    }
  } catch (e) { /* ignore */ }
});
const saveDraft = debounce(saveNow, 400);

function setData(d, why, opts) {
  ensureAutoIds(d);
  state.data = d;
  if (!(opts && opts.keepAutoRecommend)) {
    state.autoRecommend = false;
  }
  state.designUndo = null;
  state.lastZipAudit = null;
  state.recInfo = recommendWebStyleLocal(d);
  if (state.autoRecommend) applyAutoRecommendation(d);
  state.openSet.clear();
  saveNow(); // 통째로 바뀌는 경우는 바로 저장
  renderNav(); renderTab();
  refreshPreview(); refreshCheck();
  if (why) toast(why);
}

// ---------------------------------------------------------------- 화면 틀 · 모드 전환
function setSplit(mode) {
  if (!['edit', 'even', 'preview'].includes(mode)) return;
  state.split = mode;
  const lay = $('#workspace-layout');
  if (lay) lay.setAttribute('data-split', mode);
  document.querySelectorAll('[data-split-btn]').forEach((b) => {
    b.setAttribute('aria-pressed', b.getAttribute('data-split-btn') === mode ? 'true' : 'false');
  });
  try { localStorage.setItem(SPLIT_KEY, mode); } catch (e) { /* ignore */ }
}

function wireChrome() {
  $('#dev-pc').addEventListener('click', () => setDevice('pc'));
  $('#dev-mobile').addEventListener('click', () => setDevice('mobile'));
  $('#open-preview').addEventListener('click', openPreviewWindow);
  $('#reload-preview').addEventListener('click', () => refreshPreview(true));
  $('#btn-zip').addEventListener('click', downloadZip);
  $('#btn-save').addEventListener('click', downloadOriginal);
  const tp = $('#toggle-preview');
  if (tp) {
    tp.addEventListener('click', () => {
      const on = document.body.classList.toggle('show-preview');
      tp.textContent = on ? '편집 화면으로 돌아가기' : '실시간 미리보기 열기';
    });
  }
  const mw = $('#mode-wizard');
  const mf = $('#mode-full');
  if (mw) mw.addEventListener('click', () => setMode('wizard'));
  if (mf) mf.addEventListener('click', () => setMode('full'));
  document.querySelectorAll('#preview-tabs button[data-pv-tab]').forEach((b) => {
    b.addEventListener('click', () => navigatePreview(b.getAttribute('data-pv-tab')));
  });
  document.querySelectorAll('[data-split-btn]').forEach((b) => {
    b.addEventListener('click', () => setSplit(b.getAttribute('data-split-btn')));
  });
  try {
    const savedSplit = localStorage.getItem(SPLIT_KEY);
    if (savedSplit) setSplit(savedSplit);
  } catch (e) { /* ignore */ }
  $('#panel').addEventListener('focusin', (e) => {
    const holder = e.target && e.target.closest ? e.target.closest('[data-path]') : null;
    if (holder) syncPreviewForPath(holder.getAttribute('data-path'));
  });
}
function syncModeButtons() {
  const isWiz = state.mode === 'wizard';
  const mw = $('#mode-wizard');
  const mf = $('#mode-full');
  if (mw) mw.setAttribute('aria-pressed', isWiz ? 'true' : 'false');
  if (mf) mf.setAttribute('aria-pressed', isWiz ? 'false' : 'true');
  const saveBtn = $('#btn-save');
  if (saveBtn) saveBtn.textContent = isWiz ? '수정용 원본 저장' : '원본 저장';
}
function setMode(nextMode, targetTab) {
  if (nextMode !== 'wizard' && nextMode !== 'full') return;
  if (state.mode === nextMode && !targetTab) return;
  const prevTab = state.tab;
  state.mode = nextMode;
  try { localStorage.setItem(MODE_KEY, nextMode); } catch (e) { /* ignore */ }
  if (targetTab) state.tab = targetTab;
  else if (nextMode === 'wizard') state.tab = FULL_TO_WIZ[prevTab] || 'wiz-basic';
  else state.tab = WIZ_TO_FULL[prevTab] || 'basic';
  syncModeButtons();
  renderNav();
  renderTab();
  $('#panel').scrollTop = 0;
}
function setDevice(d) {
  state.device = d;
  $('#preview-frame').className = d === 'mobile' ? 'mobile' : '';
  $('#dev-pc').setAttribute('aria-pressed', d === 'pc'); $('#dev-mobile').setAttribute('aria-pressed', d === 'mobile');
}
function wizardStepBadge(stepId) {
  const d = state.data || {};
  if (stepId === 'wiz-basic') {
    const okBasic = !!(tl(d.title).trim() && d.dates && d.dates.start && d.venue && tl(d.venue.name).trim() && d.slug);
    return okBasic ? h('span', { class: 'badge ok', text: '✓' }) : null;
  }
  if (stepId === 'wiz-schedule') {
    const spN = (d.speakers || []).filter((s) => s && tl(s.name).trim()).length;
    const dayN = (d.program || []).length;
    return (spN || dayN) ? h('span', { class: 'badge ok', text: `${spN}명·${dayN}일` }) : null;
  }
  if (stepId === 'wiz-theme') {
    return (d.web_style || d.theme) ? h('span', { class: 'badge ok', text: '✓' }) : null;
  }
  if (stepId === 'wiz-finish' && state.check) {
    const n = state.check.errors.length;
    const w = state.check.warnings.length;
    if (n) return h('span', { class: 'badge bad', text: `오류 ${n}` });
    if (w) return h('span', { class: 'badge warn', text: `참고 ${w}` });
    return h('span', { class: 'badge ok', text: '✓' });
  }
  return null;
}
function renderNav() {
  const nav = $('#tabs');
  nav.innerHTML = '';
  if (state.mode === 'wizard') {
    nav.appendChild(h('div', { class: 'nav-cap', text: '초보자 4단계 안내' }));
    for (const s of WIZARD_STEPS) {
      const on = s.id === state.tab;
      const b = h('button', {
        type: 'button',
        class: 'tab wiz-tab' + (on ? ' on' : ''),
        'aria-current': on ? 'step' : null,
        onclick: () => { state.tab = s.id; renderNav(); renderTab(); $('#panel').scrollTop = 0; },
      }, [
        h('span', { class: 'ti wiz-step-no', text: s.icon }),
        h('span', { class: 'tab-txt' }, [h('span', { text: s.title }), h('span', { class: 'tab-sub', text: s.sub })]),
      ]);
      const badge = wizardStepBadge(s.id);
      if (badge) b.appendChild(badge);
      nav.appendChild(b);
    }
    nav.appendChild(h('div', { class: 'nav-switch' }, [
      h('button', { type: 'button', text: '세부 설정 전체 편집 (12탭) →', onclick: () => setMode('full') }),
    ]));
    return;
  }
  nav.appendChild(h('div', { class: 'nav-cap', text: '전체 편집 (12개 탭)' }));
  const filterInput = h('input', {
    type: 'search',
    class: 'nav-filter-input',
    placeholder: '탭 빠른 찾기 (예: 등록, 포스터)',
    value: state.navFilter || '',
    'aria-label': '탭 빠른 찾기',
  });
  const listBox = h('div', { class: 'nav-tab-list' });
  const paintTabs = () => {
    listBox.innerHTML = '';
    const q = (state.navFilter || '').trim().toLowerCase();
    for (const t of TABS) {
      if (q && !t.title.toLowerCase().includes(q) && !t.id.toLowerCase().includes(q)) continue;
      const b = h('button', { type: 'button', class: 'tab' + (t.id === state.tab ? ' on' : ''), 'aria-current': t.id === state.tab ? 'page' : null, onclick: () => { state.tab = t.id; state.openSet.clear(); renderNav(); renderTab(); $('#panel').scrollTop = 0; } }, [h('span', { class: 'ti', text: t.icon }), h('span', { text: t.title })]);
      if (t.id === 'export' && state.check) {
        const n = state.check.errors.length;
        const w = state.check.warnings.length;
        if (n) b.appendChild(h('span', { class: 'badge bad', text: String(n) }));
        else if (w) b.appendChild(h('span', { class: 'badge warn', text: String(w) }));
        else b.appendChild(h('span', { class: 'badge ok', text: '✓' }));
      }
      listBox.appendChild(b);
    }
  };
  filterInput.addEventListener('input', () => { state.navFilter = filterInput.value; paintTabs(); });
  nav.appendChild(h('div', { class: 'nav-filter-wrap' }, [filterInput]));
  paintTabs();
  nav.appendChild(listBox);
  nav.appendChild(h('div', { class: 'nav-switch' }, [
    h('button', { type: 'button', text: '← 초보자용 4단계 안내로 보기', onclick: () => setMode('wizard') }),
  ]));
}

function quickPillSummary() {
  const d = state.data || {};
  const title = (tl(d.title) || '').replace(/\s+/g, ' ').trim();
  const venue = (tl(d.venue && d.venue.name) || '').trim();
  const whereVal = [title, venue].filter(Boolean).join(' · ') || '행사명과 장소 입력하기';
  const dates = d.dates || {};
  const whenVal = dates.start ? (dates.end && dates.end !== dates.start ? `${dates.start} ~ ${dates.end}` : dates.start) : '시작일과 종료일 선택하기';
  const spCount = (d.speakers || []).filter((s) => s && tl(s.name).trim()).length;
  const dayCount = (d.program || []).length;
  const whoVal = (spCount || dayCount) ? `연사 ${spCount}명 · 일정 ${dayCount}일` : '연사와 시간표 채우기';
  return {
    whereVal, whereFilled: !!(title || venue),
    whenVal, whenFilled: !!dates.start,
    whoVal, whoFilled: !!(spCount || dayCount),
  };
}

function renderQuickPillBar() {
  const s = quickPillSummary();
  return h('div', { class: 'quick-pill-bar', id: 'quick-pill-bar', role: 'region', 'aria-label': '행사 핵심 정보 요약 및 바로가기' }, [
    h('button', { type: 'button', class: 'qp-seg', title: '행사명 및 장소 입력칸으로 바로 이동', onclick: () => jumpToPath('title') }, [
      h('span', { class: 'qp-lbl', text: '행사 · 장소' }),
      h('span', { class: 'qp-val' + (s.whereFilled ? ' filled' : ''), 'data-qp': 'where', text: s.whereVal }),
    ]),
    h('button', { type: 'button', class: 'qp-seg', title: '행사 일시 입력칸으로 바로 이동', onclick: () => jumpToPath('dates.start') }, [
      h('span', { class: 'qp-lbl', text: '일시' }),
      h('span', { class: 'qp-val' + (s.whenFilled ? ' filled' : ''), 'data-qp': 'when', text: s.whenVal }),
    ]),
    h('button', { type: 'button', class: 'qp-seg', title: '일정 및 연사 단계로 바로 이동', onclick: () => { state.tab = state.mode === 'wizard' ? 'wiz-schedule' : 'program'; renderNav(); renderTab(); $('#panel').scrollTop = 0; } }, [
      h('span', { class: 'qp-lbl', text: '연사 · 시간표' }),
      h('span', { class: 'qp-val' + (s.whoFilled ? ' filled' : ''), 'data-qp': 'who', text: s.whoVal }),
    ]),
    h('button', { type: 'button', class: 'qp-orb', title: '자동 점검 및 배포 화면으로 이동', 'aria-label': '자동 점검 및 배포 화면으로 이동', html: ICON_CHECK_ORB, onclick: () => { state.tab = state.mode === 'wizard' ? 'wiz-finish' : 'export'; renderNav(); renderTab(); $('#panel').scrollTop = 0; } }),
  ]);
}

function refreshQuickPillBar() {
  const bar = $('#quick-pill-bar');
  if (!bar) return;
  const s = quickPillSummary();
  const setSeg = (key, val, filled) => {
    const el = bar.querySelector(`[data-qp="${key}"]`);
    if (!el) return;
    el.textContent = val;
    el.className = 'qp-val' + (filled ? ' filled' : '');
  };
  setSeg('where', s.whereVal, s.whereFilled);
  setSeg('when', s.whenVal, s.whenFilled);
  setSeg('who', s.whoVal, s.whoFilled);
}

const PRIMARY_COMPOSITIONS = [
  {
    id: 'form-study',
    code: 'A',
    title: '연구의 형태',
    sub: '사진 없는 워크숍 · 시간축 일정',
    desc: '잉크색 첫 화면에 규칙적인 선 다발을 배치하고, 본문은 왼쪽 날짜 여백과 오른쪽 시간 흐름으로 읽힙니다.',
    defaultAccent: '#70e7c8',
    swatch: ['#081c29', '#f4f2e9', '#70e7c8'],
  },
  {
    id: 'editorial-index',
    code: 'B',
    title: '학술지 표지',
    sub: '공동 심포지엄 · 긴 한글 제목 · 목차형',
    desc: '따뜻한 종이 지면 위에 큰 명조 제목과 우측 도판을 대비시키고, 발표 순서를 학술지 목차처럼 묶습니다.',
    defaultAccent: '#a43224',
    swatch: ['#f6f2e9', '#22201d', '#a43224'],
  },
  {
    id: 'field-forum',
    code: 'C',
    title: '현장 중심',
    sub: '국제학회 · 대표 사진 · 날짜별 탐색',
    desc: '날짜를 크게 조판하고 비대칭 대표 사진(사진이 없으면 일정 색인판)과 상단 날짜별 탐색 막대를 제공합니다.',
    defaultAccent: '#1747c1',
    swatch: ['#f4f1ea', '#141413', '#1747c1'],
  },
];

const LEGACY_SAMPLE_META = [
  { id: 'default', tag: '기본 표준형', title: '4탭 분리 표준형 (홈·프로그램·등록·오시는 길)', desc: '기존 기본 양식 · 배색 프리셋과 대표 사진·로고·내장 등록 폼을 모두 지원합니다.', swatch: ['#0f2a46', '#173a5e', '#c69214'] },
  { id: 'kias-symposia', tag: '기존 샘플 1', title: 'KIAS 심포지엄 다크 배너형', desc: '고정 네이비 기하 배너 + 일자별 프로그램·초록 구성', swatch: ['#0d2240', '#173b6c', '#0b5cab'] },
  { id: 'fomas-editorial', tag: '기존 샘플 2', title: 'FoMAS 에디토리얼 매거진형', desc: '고정 오프화이트 지면 + 일자 필터 알약 버튼', swatch: ['#faf7f2', '#181615', '#8f2d1e'] },
  { id: 'fepw-international', tag: '기존 샘플 3', title: '국제 워크숍 스플릿 히어로형', desc: '좌측 타이틀 + 우측 핵심 일정 요약 카드 2단 구성', swatch: ['#0c3b49', '#13586b', '#f3f6f7'] },
  { id: 'qisk-society', tag: '기존 샘플 4', title: '정기학술대회 포털·트랙형', desc: '병렬 트랙/세션 태그 표 + 공지사항 보드', swatch: ['#141e46', '#1c4ed8', '#f4f6fb'] },
  { id: 'husnu-monograph', tag: '기존 샘플 5', title: '공동 심포지엄 모노그래프형', desc: '고정 미색 학술지 조판 + 중앙 정렬 헤더', swatch: ['#f7f3eb', '#243746', '#dcd4c6'] },
  { id: 'dgt-modern', tag: '기존 샘플 6', title: '현대 기하·역학 테셀레이션형', desc: '고정 코발트 테셀레이션 헤더 + 스위스 그리드 시간표', swatch: ['#163b73', '#2558a5', '#f6f8fc'] },
  { id: 'icbbs-congress', tag: '기존 샘플 7', title: 'ICBBS 국제 학술대회 컨벤션형', desc: '주요 일정(Key Dates) 띠 + 기조연사 초상 쇼케이스', swatch: ['#071f3a', '#0d4a7a', '#38bdf8'] },
];

function ensureWebDesignObj() {
  if (!state.data.web_design || typeof state.data.web_design !== 'object' || Array.isArray(state.data.web_design)) {
    state.data.web_design = { version: 1, motif: 'flow', seed: 27, focal_point: [0.5, 0.42] };
  }
  if (!state.data.web_design.version) state.data.web_design.version = 1;
  return state.data.web_design;
}

function selectWebStyle(nextId, labelForToast) {
  const curStyle = (state.data && state.data.web_style) || 'default';
  if (curStyle !== nextId || state.autoRecommend) {
    pushDesignUndo(curStyle);
  }
  state.autoRecommend = false;
  state.data.web_style = nextId;
  if (['form-study', 'editorial-index', 'field-forum'].includes(nextId)) {
    ensureWebDesignObj();
    if (state.data.calendar_ics === undefined) state.data.calendar_ics = true;
  }
  state.lastZipAudit = null;
  saveNow();
  renderNav();
  renderTab();
  refreshPreview();
  refreshCheck();
  if (labelForToast) toast(`"${labelForToast}" 시안을 선택했습니다. 입력한 원고는 그대로 유지됩니다.`);
}

function scheduleMiniPreviews(frameMap) {
  if (!E.isReady() || !state.data) return;
  const mSeq = ++state.miniSeq;
  const curStyle = (state.data && state.data.web_style) || 'default';
  const snapJson = JSON.stringify(state.data);
  const order = PRIMARY_COMPOSITIONS.map((c) => c.id).sort((a, b) => (a === curStyle ? -1 : b === curStyle ? 1 : 0));

  order.forEach((styleId, idx) => {
    const delayMs = idx === 0 ? 0 : (140 * idx);
    setTimeout(async () => {
      if (mSeq !== state.miniSeq || !E.isReady()) return;
      const entry = frameMap[styleId];
      if (!entry || !entry.frame || !entry.frame.isConnected) return;
      try {
        const html = await E.call('preview', snapJson, styleId, true);
        if (mSeq !== state.miniSeq || !entry.frame.isConnected) return;
        entry.frame.srcdoc = html;
        if (entry.status) entry.status.textContent = '';
      } catch (e) {
        if (mSeq === state.miniSeq && entry.status) entry.status.textContent = '미리보기 대기 중';
      }
    }, delayMs);
  });
}

function renderUnifiedDesignPicker(isFullMode) {
  const d = state.data || {};
  const curStyle = d.web_style || 'default';
  const rec = recommendWebStyleLocal(d);
  state.recInfo = rec;
  const recMeta = PRIMARY_COMPOSITIONS.find((c) => c.id === rec.style) || PRIMARY_COMPOSITIONS[0];
  const isNew3 = PRIMARY_COMPOSITIONS.some((c) => c.id === curStyle);
  const isLegacy7 = LEGACY_WEB_SAMPLE_IDS.includes(curStyle);

  const wrap = h('div', { class: 'design-unified' });

  // 1) 한 문장 추천 이유 + 되돌리기 막대
  wrap.appendChild(h('div', { class: 'rec-banner' }, [
    h('div', { class: 'rec-banner-copy' }, [
      h('div', { class: 'rec-banner-top' }, [
        h('span', { class: 'badge ok', style: 'margin-left:0', text: `추천 시안 · ${recMeta.code}. ${recMeta.title}` }),
        state.autoRecommend
          ? h('span', { class: 'rec-lock-note', text: '입력 내용에 맞춰 자동 추천됨 (시안을 누르면 고정됩니다)' })
          : (curStyle !== rec.style
              ? h('button', { type: 'button', class: 'mini', text: `추천안(${recMeta.title}) 보기`, onclick: () => selectWebStyle(rec.style, recMeta.title) })
              : h('span', { class: 'rec-lock-note', text: '현재 선택됨' })),
      ]),
      h('p', { class: 'rec-reason', text: rec.reason }),
    ]),
    state.designUndo ? h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      text: '되돌리기',
      title: '직전 시안 및 디자인 설정으로 되돌립니다',
      onclick: undoDesignChange,
    }) : null,
  ]));

  // 2) 같은 원고로 만든 작은 화면 세 개 (선택되지 않은 두 개는 지연 생성 + 비동기 순서 보호 + 실제 신청 차단)
  const frameMap = {};
  const cardsGrid = h('div', { class: 'mini-compare-grid' }, PRIMARY_COMPOSITIONS.map((comp) => {
    const on = curStyle === comp.id;
    const isRec = rec.style === comp.id;
    const frame = h('iframe', {
      class: 'mini-pv-frame',
      title: `${comp.title} 작은 미리보기`,
      sandbox: 'allow-scripts',
      tabindex: '-1',
    });
    const status = h('span', { class: 'mini-pv-loading', text: E.isReady() ? '그리는 중…' : '엔진 준비 후 표시' });
    frameMap[comp.id] = { frame, status };

    return h('div', { class: 'mini-pv-card' + (on ? ' on' : '') }, [
      h('div', { class: 'mini-pv-head' }, [
        h('div', {}, [
          h('span', { class: 'mini-pv-code', text: `${comp.code}. ${comp.title}` }),
          isRec ? h('span', { class: 'mini-pv-rec', text: '추천' }) : null,
        ]),
        h('span', { class: 'sw' }, comp.swatch.map((c) => h('i', { style: `background:${c}` }))),
      ]),
      h('div', { class: 'mini-pv-sub', text: comp.sub }),
      h('div', { class: 'mini-pv-viewport', onclick: () => selectWebStyle(comp.id, comp.title) }, [
        frame,
        status,
      ]),
      h('p', { class: 'mini-pv-desc', text: comp.desc }),
      h('button', {
        type: 'button',
        class: 'btn-sm' + (on ? '' : ' ghost'),
        'aria-pressed': on ? 'true' : 'false',
        style: 'width:100%',
        text: on ? '✓ 현재 적용된 시안 (우측 큰 화면)' : `${comp.title} 시안으로 보기`,
        onclick: () => selectWebStyle(comp.id, comp.title),
      }),
    ]);
  }));
  wrap.appendChild(cardsGrid);
  setTimeout(() => scheduleMiniPreviews(frameMap), 0);

  // 3) 가까운 조정 도구: 사진 · 로고 · 강조색 · 초점(및 작도) · 되돌리기 (7종 미지원 옵션은 이유와 전환 버튼 안내)
  if (isLegacy7) {
    const curLegacy = LEGACY_SAMPLE_META.find((m) => m.id === curStyle);
    wrap.appendChild(h('div', { class: 'box', style: 'border-color:#f59e0b;background:#fffbeb;margin-top:18px' }, [
      h('h3', { text: `현재 "${curLegacy ? curLegacy.title : curStyle}" 레이아웃이 선택되어 있습니다` }),
      h('p', { class: 'f-help', style: 'color:#78350f;margin-top:4px', text: '이 기존 샘플 레이아웃은 고정 팔레트와 고정 헤더 구조로 제작되어 있어 대표 사진(hero), 기관 로고(logo), 강조색 변경이 홈페이지 화면에 반영되지 않으므로 해당 옵션을 숨겼습니다(포스터 제작 시에는 그대로 보존됩니다).' }),
      h('div', { class: 'row' }, [
        h('button', {
          type: 'button', class: 'btn-sm',
          text: `추천 시안(${recMeta.code}. ${recMeta.title})으로 전환해 사진·로고·강조색 쓰기`,
          onclick: () => selectWebStyle(rec.style, recMeta.title),
        }),
        h('button', {
          type: 'button', class: 'btn-sm ghost',
          text: '기본 4탭 표준형으로 전환',
          onclick: () => selectWebStyle('default', '기본 4탭 표준형'),
        }),
        state.designUndo ? h('button', { type: 'button', class: 'btn-sm ghost', text: '되돌리기', onclick: undoDesignChange }) : null,
      ].filter(Boolean)),
    ]));
    const icsOnlyBox = h('div', { class: 'form', style: 'margin-top:14px' });
    renderFields(icsOnlyBox, [
      { type: 'check', key: 'calendar_ics', label: '캘린더 일정 추가 파일(assets/conference.ics) 함께 생성·배포' },
      ...(isFullMode ? [{ type: 'select', key: 'email_protection', label: '이메일 보호', options: [['captcha', '확인 숫자 입력 후 보이기 (권장)'], ['none', '그냥 보이기 (권장하지 않음)']] }] : []),
    ], ctx());
    wrap.appendChild(icsOnlyBox);
  } else if (isNew3) {
    const activeComp = PRIMARY_COMPOSITIONS.find((c) => c.id === curStyle) || PRIMARY_COMPOSITIONS[0];
    const wd = (d.web_design && typeof d.web_design === 'object') ? d.web_design : {};
    const curAccent = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(wd.accent || '') ? wd.accent : activeComp.defaultAccent;
    const fp = Array.isArray(wd.focal_point) && wd.focal_point.length === 2 ? wd.focal_point : [0.5, 0.42];
    const hasHeroPhoto = Boolean(d.hero && String(d.hero.image || '').trim());

    const controlsBox = h('div', { class: 'box nearby-controls', style: 'margin-top:18px' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px' }, [
        h('h3', { style: 'margin:0', text: `${activeComp.code}. ${activeComp.title} 맞춤 조정 (사진 · 로고 · 강조색 · 초점)` }),
        state.designUndo ? h('button', { type: 'button', class: 'mini', text: '변경 되돌리기', onclick: undoDesignChange }) : null,
      ]),
    ]);

    // 강조색 (포스터 theme 와 분리)
    const colorPicker = h('input', { type: 'color', class: 'f-color', value: curAccent.length === 4 ? ('#' + curAccent[1] + curAccent[1] + curAccent[2] + curAccent[2] + curAccent[3] + curAccent[3]) : curAccent });
    const colorHex = h('input', { type: 'text', class: 'f-input f-mono f-short', style: 'max-width:140px', value: wd.accent || '', placeholder: activeComp.defaultAccent });
    const applyAccent = (val) => {
      pushDesignUndo('강조색');
      const obj = ensureWebDesignObj();
      if (!val) delete obj.accent;
      else obj.accent = val;
      changed(['web_design', 'accent']);
      if ($('.mini-compare-grid')) renderTab();
    };
    colorPicker.addEventListener('change', () => { colorHex.value = colorPicker.value; applyAccent(colorPicker.value); });
    colorHex.addEventListener('change', () => {
      const v = colorHex.value.trim();
      if (!v) { applyAccent(''); return; }
      if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v)) { toast('#RRGGBB 형식의 색상 코드를 입력해 주세요 (예: #1747C1).', 'bad'); return; }
      applyAccent(v);
    });
    controlsBox.appendChild(h('div', { class: 'field' }, [
      h('label', { class: 'f-label', text: '강조색 (공식 지정색이 있을 때만 변경 · 비우면 시안 기본색)' }),
      h('div', { class: 'color-row', style: 'flex-wrap:wrap' }, [
        colorPicker,
        colorHex,
        wd.accent ? h('button', { type: 'button', class: 'btn-sm ghost', text: '시안 기본색으로 복원', onclick: () => applyAccent('') }) : null,
      ].filter(Boolean)),
      h('div', { class: 'f-help', text: '밝거나 연한 색을 넣으면 강조 면에 해당 색을 쓰고 글자는 4.5:1 이상으로 읽히도록 자동 조정합니다. 포스터 배색은 따로 유지됩니다.' }),
    ]));

    // A(연구의 형태) + 사진 없을 때: 주제별 선 작도 방식 선택 (흐름 · 연결 · 겹) 및 결 바꾸기
    if (curStyle === 'form-study' && !hasHeroPhoto) {
      const curMotif = ['flow', 'link', 'layer'].includes(wd.motif) ? wd.motif : 'flow';
      const motifRow = h('div', { class: 'row', style: 'margin:6px 0' }, [
        ['flow', '흐름 (곡률 다발)'],
        ['link', '연결 (교차 포락선)'],
        ['layer', '겹 (등고 단층)'],
      ].map(([mId, mLabel]) => h('button', {
        type: 'button',
        class: 'btn-sm' + (curMotif === mId ? '' : ' ghost'),
        'aria-pressed': curMotif === mId ? 'true' : 'false',
        text: mLabel,
        onclick: () => {
          pushDesignUndo('선 작도');
          const obj = ensureWebDesignObj();
          obj.motif = mId;
          changed(['web_design', 'motif'], { structure: true });
        },
      })));
      motifRow.appendChild(h('button', {
        type: 'button',
        class: 'mini',
        text: '선 각도·간격 다른 결 보기',
        onclick: () => {
          pushDesignUndo('선 결');
          const obj = ensureWebDesignObj();
          obj.seed = ((Number(obj.seed) || 27) + 19) % 997;
          changed(['web_design', 'seed'], { structure: true });
        },
      }));
      controlsBox.appendChild(h('div', { class: 'field' }, [
        h('label', { class: 'f-label', text: '첫 화면 선 작도 방식 (원본에 저장되어 행사 날짜가 바뀌어도 그림이 유지됩니다)' }),
        motifRow,
      ]));
    }

    // 대표 사진 · 초점 · 로고 · ICS
    const subFieldsBox = h('div', { class: 'form' });
    renderFields(subFieldsBox, [
      {
        type: 'group', key: 'hero', label: '대표 사진 (선택 — 올리면 첫 화면 사진 영역에 맞게 배치되고, 지우면 도형/색인 구도로 돌아갑니다)', fields: [
          { type: 'asset', key: 'image', label: '대표 사진 파일', accept: 'image/*', fixedName: 'hero', help: '저작권과 초상 이용 권한이 확인된 사진만 올리세요.' },
          { type: 'bi', key: 'credit', label: '사진 출처 표기 (선택)' },
        ],
      },
    ], ctx());
    controlsBox.appendChild(subFieldsBox);

    if (hasHeroPhoto) {
      const fxPct = Math.round((Number(fp[0]) || 0.5) * 100);
      const fyPct = Math.round((Number(fp[1]) || 0.42) * 100);
      const setFocal = (nx, ny) => {
        pushDesignUndo('사진 초점');
        const obj = ensureWebDesignObj();
        obj.focal_point = [Math.round(nx * 100) / 100, Math.round(ny * 100) / 100];
        changed(['web_design', 'focal_point'], { structure: true });
      };
      const xRange = h('input', { type: 'range', min: '0', max: '100', value: String(fxPct) });
      const yRange = h('input', { type: 'range', min: '0', max: '100', value: String(fyPct) });
      xRange.addEventListener('change', () => setFocal(Number(xRange.value) / 100, Number(yRange.value) / 100));
      yRange.addEventListener('change', () => setFocal(Number(xRange.value) / 100, Number(yRange.value) / 100));

      controlsBox.appendChild(h('div', { class: 'field focal-box' }, [
        h('label', { class: 'f-label', text: `대표 사진 초점 위치 (현재 가로 ${fxPct}% · 세로 ${fyPct}% — 인물 얼굴이 잘리지 않게 조정)` }),
        h('div', { class: 'row', style: 'margin:6px 0' }, [
          h('button', { type: 'button', class: 'mini', text: '위쪽 (인물 얼굴 보존)', onclick: () => setFocal(0.5, 0.22) }),
          h('button', { type: 'button', class: 'mini', text: '가운데 (기본)', onclick: () => setFocal(0.5, 0.45) }),
          h('button', { type: 'button', class: 'mini', text: '아래쪽 (건물·전경)', onclick: () => setFocal(0.5, 0.72) }),
        ]),
        h('div', { class: 'grid2', style: 'margin-top:6px' }, [
          h('label', { style: 'font-size:0.85rem;display:flex;align-items:center;gap:8px' }, ['가로 ', xRange]),
          h('label', { style: 'font-size:0.85rem;display:flex;align-items:center;gap:8px' }, ['세로 ', yRange]),
        ]),
      ]));
    }

    const logoIcsBox = h('div', { class: 'form' });
    renderFields(logoIcsBox, [
      {
        type: 'group', key: 'logo', label: '기관 로고 (선택 — 상단 왼쪽, 사용 권한이 확인된 로고만)', collapsible: !isFullMode, fields: [
          { type: 'asset', key: 'src', label: '공식 로고 파일', accept: 'image/*', fixedName: 'logo' },
          { type: 'bi', key: 'alt', label: '로고 대체 텍스트 (화면 낭독용)', placeholder: '주최 기관명' },
          ...(isFullMode ? [{ type: 'check', key: 'hide_text', label: '로고만 보이고 짧은 행사명 글자는 숨기기' }] : []),
        ],
      },
      { type: 'check', key: 'calendar_ics', label: '캘린더 일정 추가 파일(assets/conference.ics) 함께 생성·배포' },
      ...(isFullMode ? [{ type: 'select', key: 'email_protection', label: '이메일 보호', options: [['captcha', '확인 숫자 입력 후 보이기 (권장)'], ['none', '그냥 보이기 (권장하지 않음)']] }] : []),
    ], ctx());
    controlsBox.appendChild(logoIcsBox);
    wrap.appendChild(controlsBox);
  } else {
    // default (기존 기본 4탭 표준형)
    const defBox = h('div', { class: 'box', style: 'margin-top:18px' }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px' }, [
        h('h3', { style: 'margin:0', text: '기본 4탭 표준형 설정 (대표 사진 · 로고 · 배색 프리셋)' }),
        state.designUndo ? h('button', { type: 'button', class: 'mini', text: '변경 되돌리기', onclick: undoDesignChange }) : null,
      ]),
    ]);
    const defFields = h('div', { class: 'form' });
    renderFields(defFields, [
      {
        type: 'group', key: 'hero', label: '대표 사진 (첫 화면 배경)', fields: [
          { type: 'asset', key: 'image', label: '사진', accept: 'image/*', fixedName: 'hero' },
          { type: 'bi', key: 'credit', label: '사진 출처' },
        ],
      },
      {
        type: 'group', key: 'logo', label: '기관 로고 (상단 왼쪽)', fields: [
          { type: 'asset', key: 'src', label: '로고 파일', accept: 'image/*', fixedName: 'logo', help: '사용 권한이 있는 파일만 올리세요.' },
          { type: 'bi', key: 'alt', label: '로고 설명 (화면 낭독용)' },
          { type: 'check', key: 'hide_text', label: '로고만 보이고 글자는 숨기기' },
        ],
      },
      { type: 'theme', key: 'theme', label: '보조 배색 프리셋 (기본 4탭형 및 기본 포스터용)' },
      { type: 'check', key: 'calendar_ics', label: '캘린더 일정 추가 파일(assets/conference.ics) 함께 생성·배포' },
      ...(isFullMode ? [{ type: 'select', key: 'email_protection', label: '이메일 보호', options: [['captcha', '확인 숫자 입력 후 보이기 (권장)'], ['none', '그냥 보이기 (권장하지 않음)']] }] : []),
    ], ctx());
    defBox.appendChild(defFields);
    wrap.appendChild(defBox);
    if (isFullMode) wrap.appendChild(aiThemeBox());
  }

  // 4) 기존 기본형 · 완성형 샘플 7종 (기존 행사 호환 및 고급 선택)
  const legacyOpen = !isNew3;
  const legacyCards = LEGACY_SAMPLE_META.map((m) => {
    const on = curStyle === m.id;
    return h('button', {
      type: 'button',
      class: 'theme-card' + (on ? ' on' : ''),
      'aria-pressed': on ? 'true' : 'false',
      style: 'text-align:left;padding:12px;display:flex;flex-direction:column;gap:5px;min-height:98px;',
      onclick: () => selectWebStyle(m.id, m.title),
    }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;width:100%;gap:6px' }, [
        h('span', { class: 'ts', style: 'font-weight:700', text: m.tag }),
        h('span', { class: 'sw' }, m.swatch.map((c) => h('i', { style: `background:${c}` }))),
      ]),
      h('b', { style: 'font-size:0.9rem;color:#111827', text: m.title + (on ? ' ✓' : '') }),
      h('span', { style: 'font-size:0.79rem;color:#4b5563;line-height:1.38', text: m.desc }),
    ]);
  });
  wrap.appendChild(h('details', { class: 'f-group f-collapse', open: legacyOpen, style: 'margin-top:18px' }, [
    h('summary', { class: 'f-collapse-sum' }, [
      h('span', { class: 'f-collapse-title', text: '기존 기본형(4탭) 및 이전 샘플 레이아웃 7종 열기 (기존 행사 호환 · 고급)' }),
      h('span', { class: 'f-collapse-hint', text: legacyOpen ? '현재 사용 중' : '펼치기' }),
    ]),
    h('div', { class: 'f-collapse-body' }, [
      h('p', { class: 'f-help', style: 'margin-top:0', text: '예전에 만든 행사 파일을 그대로 이어서 편집하거나 4탭 분리형·특수 컨벤션 샘플이 필요할 때 선택합니다. 전환해도 원고는 보존되며 언제든 되돌릴 수 있습니다.' }),
      h('div', { class: 'theme-grid', style: 'grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin-bottom:12px' }, legacyCards),
    ]),
  ]));

  return wrap;
}

function siteUrlToolsBar() {
  const cur = state.data || {};
  const u = String(cur.site_url || '').trim();
  return h('div', { class: 'row', style: 'margin:-8px 0 18px' }, [
    h('button', {
      type: 'button', class: 'btn-sm ghost', text: '공개 홈페이지 주소 복사',
      onclick: async () => {
        const val = String((state.data && state.data.site_url) || '').trim();
        if (!val) return toast('먼저 "공개된 홈페이지 주소" 칸에 주소를 입력해 주세요.', 'bad');
        try { await navigator.clipboard.writeText(val); toast('공개 홈페이지 주소를 복사했습니다.'); }
        catch (e) { toast('브라우저 복사 권한을 확인해 주세요.', 'bad'); }
      },
    }),
    h('button', {
      type: 'button', class: 'btn-sm ghost', text: '공개 주소 새 창에서 열기 ↗',
      disabled: !/^https?:\/\//i.test(u) ? true : null,
      onclick: () => {
        const val = String((state.data && state.data.site_url) || '').trim();
        if (!/^https?:\/\//i.test(val)) return toast('http:// 또는 https:// 로 시작하는 공개 주소를 입력해 주세요.', 'bad');
        window.open(val, '_blank', 'noopener');
      },
    }),
    h('a', {
      class: 'btn-sm ghost',
      href: 'docs/manual-github-pages.html',
      target: '_blank',
      rel: 'noopener',
      text: 'GitHub Pages 운영 매뉴얼 ↗',
    }),
  ]);
}

function ctx() {
  return { root: () => state.data, mode: state.mode, openSet: state.openSet, themes: state.themes, changed };
}
function changed(path, opts) {
  state.lastZipAudit = null;
  if (state.autoRecommend) {
    const prevStyle = state.data && state.data.web_style;
    applyAutoRecommendation(state.data);
    if (prevStyle !== (state.data && state.data.web_style) && ['wiz-theme', 'design'].includes(state.tab)) {
      opts = Object.assign({}, opts, { structure: true });
    }
  } else {
    state.recInfo = recommendWebStyleLocal(state.data);
  }
  if (Array.isArray(path) && path.length) {
    const joined = path.join('.');
    syncPreviewForPath(joined);
    if (joined === 'site_url' && state.tab === 'basic') {
      opts = Object.assign({}, opts, { structure: true });
    }
  }
  saveDraft();
  refreshQuickPillBar();
  schedulePreview(); scheduleCheck();
  if (state.mode === 'wizard') renderNav();
  if (opts && opts.structure) { const p = $('#panel'); const top = p.scrollTop; renderTab(); p.scrollTop = top; }
}
function onPasteApplied(kind, msg) {
  state.openSet.add(kind === 'speakers' ? 'speakers.0' : 'program.0');
  state.lastZipAudit = null;
  if (state.autoRecommend) applyAutoRecommendation(state.data);
  saveNow();
  renderNav(); renderTab();
  navigatePreview('#program');
  refreshPreview(); refreshCheck();
  if (msg) toast(msg);
}
function renderTab() {
  const list = state.mode === 'wizard' ? WIZARD_STEPS : TABS;
  const tab = list.find((t) => t.id === state.tab) || list[0];
  state.tab = tab.id;
  syncPreviewForTab(tab.id);
  const panel = $('#panel');
  panel.innerHTML = '';
  panel.appendChild(renderQuickPillBar());
  if (state.mode === 'wizard') {
    const dots = h('span', { class: 'wiz-dots', 'aria-hidden': 'true' }, WIZARD_STEPS.map((s) => h('i', { class: s.step < tab.step ? 'done' : (s.step === tab.step ? 'cur' : '') })));
    panel.appendChild(h('div', { class: 'wiz-head' }, [
      h('div', { class: 'wiz-step-meta' }, [h('span', { text: `${tab.step} / ${WIZARD_STEPS.length} 단계` }), dots]),
      h('h2', { class: 'panel-title', text: `${tab.step}. ${tab.title}` }),
      tab.lead ? h('p', { class: 'lead', text: tab.lead }) : null,
    ]));
    if (tab.customTop && CUSTOM[tab.customTop]) panel.appendChild(CUSTOM[tab.customTop]());
  } else {
    panel.appendChild(h('h2', { class: 'panel-title', text: tab.title }));
    if (tab.id === 'program') {
      panel.appendChild(scheduleDateBar());
      panel.appendChild(renderPasteHelper({ mode: 'program', getRoot: () => state.data, onApplied: onPasteApplied, toast }));
    }
    if (tab.id === 'speakers') {
      panel.appendChild(renderPasteHelper({ mode: 'speakers', getRoot: () => state.data, onApplied: onPasteApplied, toast }));
    }
    if (tab.id === 'poster') panel.appendChild(urlBox('poster')); // 홈페이지 주소로 샘플 포스터 — 탭 맨 위
  }
  if (tab.fields) {
    const box = h('div', { class: 'form' });
    renderFields(box, tab.fields, ctx());
    panel.appendChild(box);
    if (tab.id === 'basic') panel.appendChild(siteUrlToolsBar());
  }
  if (tab.custom && CUSTOM[tab.custom]) panel.appendChild(CUSTOM[tab.custom]());
  const i = list.indexOf(tab);
  const navRow = h('div', { class: 'step-nav' });
  if (i > 0) {
    navRow.appendChild(h('button', { type: 'button', class: 'btn ghost', text: '← ' + (state.mode === 'wizard' ? `이전 (${list[i - 1].title})` : list[i - 1].title), onclick: () => { state.tab = list[i - 1].id; renderNav(); renderTab(); panel.scrollTop = 0; } }));
  } else {
    navRow.appendChild(h('span'));
  }
  if (i < list.length - 1) {
    navRow.appendChild(h('button', { type: 'button', class: 'btn', text: (state.mode === 'wizard' ? `다음 단계: ${list[i + 1].title} →` : list[i + 1].title + ' →'), onclick: () => { state.tab = list[i + 1].id; renderNav(); renderTab(); panel.scrollTop = 0; } }));
  }
  panel.appendChild(navRow);
}

// ---------------------------------------------------------------- 미리보기 연동 · 검사 · 원클릭 이동
function previewHashFromDotPath(dotPath) {
  const p = String(dotPath || '');
  if (!p) return null;
  if (p.startsWith('venue.') || p === 'venue' || p === 'accommodation') return '#venue';
  if (p.startsWith('speakers.')) {
    const m = p.match(/^speakers\.(\d+)/);
    const sp = m && state.data && (state.data.speakers || [])[Number(m[1])];
    return (sp && sp.id) ? `#spk-${sp.id}` : '#program';
  }
  if (p.startsWith('program') || p.startsWith('abstract_book') || p.startsWith('downloads')) return '#program';
  if (p.startsWith('registration') || p.startsWith('participants')) return '#registration';
  if (p.startsWith('published_poster')) return '#poster';
  if (p.startsWith('committees')) return '#committee';
  if (p.startsWith('contact')) return '#contact';
  if (p.startsWith('sponsors')) return '#sponsors';
  if (p.startsWith('notices')) return '#notices';
  if (p.startsWith('gallery')) return '#gallery';
  return '#home';
}
function previewMainTab(hash) {
  const hStr = String(hash || '#home');
  if (hStr === '#venue') return '#venue';
  if (hStr === '#registration' || hStr === '#participants') return '#registration';
  if (hStr === '#program' || hStr === '#speakers' || hStr === '#abstract-book' || hStr === '#downloads' || hStr.startsWith('#spk-')) return '#program';
  return '#home';
}
function syncPreviewButtons() {
  const curMain = previewMainTab(state.previewHash);
  document.querySelectorAll('#preview-tabs button[data-pv-tab]').forEach((b) => {
    b.setAttribute('aria-pressed', b.getAttribute('data-pv-tab') === curMain ? 'true' : 'false');
  });
}
function navigatePreview(hash) {
  if (!hash) return;
  state.previewHash = hash;
  syncPreviewButtons();
  const fr = $('#preview-frame');
  if (fr && fr.contentWindow) {
    try { fr.contentWindow.postMessage({ type: 'conf-preview-nav', hash }, '*'); } catch (e) { /* ignore */ }
  }
}
function syncPreviewForPath(dotPath) {
  const next = previewHashFromDotPath(dotPath);
  if (next && next !== state.previewHash) navigatePreview(next);
}
function syncPreviewForTab(tabId) {
  const map = {
    'wiz-basic': '#home', 'wiz-schedule': '#program', 'wiz-theme': '#home', 'wiz-finish': '#home',
    start: '#home', basic: '#home', program: '#program', speakers: '#program',
    people: '#committee', registration: '#registration', design: '#home', more: '#home', poster: '#poster',
  };
  if (map[tabId]) navigatePreview(map[tabId]);
}
function withPreviewBridge(html, hash) {
  const safe = JSON.stringify(String(hash || '#home'));
  const script = `<script>(function(){var h=${safe};if(h&&h!=='#home')location.hash=h;window.addEventListener('message',function(e){if(e.data&&e.data.type==='conf-preview-nav'&&typeof e.data.hash==='string'){location.hash=e.data.hash;}});})();<\/script>`;
  return html.includes('</body>') ? html.replace('</body>', script + '</body>') : (html + script);
}

const schedulePreview = debounce(() => refreshPreview(), 700);
const scheduleCheck = debounce(() => refreshCheck(), 700);
let lastHtml = '';
async function refreshPreview() {
  if (!E.isReady()) return;
  const reqSeq = ++state.previewSeq;
  try {
    const html = await E.call('preview', JSON.stringify(state.data));
    if (reqSeq !== state.previewSeq) return; // 오래된 비동기 결과가 최신 화면을 덮지 않도록 차단
    lastHtml = html;
    $('#preview-frame').srcdoc = withPreviewBridge(lastHtml, state.previewHash);
    syncPreviewButtons();
    $('#preview-msg').textContent = '';
    if (['wiz-theme', 'design'].includes(state.tab)) {
      const activeMini = document.querySelector('.mini-pv-card.on .mini-pv-frame');
      if (activeMini) {
        activeMini.srcdoc = html.replace('data-embedded-only', 'data-embedded-only data-compare-preview');
      }
    }
  } catch (e) {
    if (reqSeq === state.previewSeq) $('#preview-msg').textContent = '미리보기를 만들지 못했습니다: ' + e.message;
  }
}

async function refreshZipAudit(silent = false) {
  if (!E.isReady() || state.zipAuditLoading) return;
  await refreshCheck();
  if (state.check && state.check.errors.length) {
    if (!silent) toast('먼저 필수 보완 항목을 채우면 실제 ZIP 포함 파일 목록을 확인할 수 있습니다.', 'bad');
    return;
  }
  state.zipAuditLoading = true;
  try {
    state.lastZipAudit = await E.callJson('audit_zip', JSON.stringify(state.data));
    if (['wiz-finish', 'export', 'deploy'].includes(state.tab)) {
      const p = $('#panel');
      const top = p ? p.scrollTop : 0;
      renderTab();
      if (p) p.scrollTop = top;
    }
  } catch (e) {
    if (!silent) toast('ZIP 파일 목록을 미리 계산하지 못했습니다: ' + e.message, 'bad');
  } finally {
    state.zipAuditLoading = false;
  }
}
function openPreviewWindow() {
  if (!lastHtml) return toast('미리보기가 아직 없습니다.');
  const url = URL.createObjectURL(new Blob([lastHtml], { type: 'text/html' }));
  window.open(url, '_blank', 'noopener');
}
async function refreshCheck() {
  if (!E.isReady()) return;
  try { state.check = await E.callJson('check', JSON.stringify(state.data)); }
  catch (e) { state.check = { errors: [e.message], warnings: [] }; }
  state.check.missing = missingAssets();
  if (!state.data.slug) {
    state.check.errors.unshift(state.mode === 'wizard'
      ? '행사명을 입력하거나 1단계 아래쪽 "홈페이지 영문 주소 이름"을 채워 주세요.'
      : '"주소용 이름(slug)"을 정해 주세요 (기본 정보 탭).');
  }
  renderNav();
  const box = $('#check-results');
  if (box) box.replaceWith(checkResults());
}
function missingAssets() {
  const out = [];
  const walk = (o) => {
    if (typeof o === 'string') { if (o.startsWith('assets/') && !E.assets.has(o)) out.push(o); }
    else if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') Object.values(o).forEach(walk);
  };
  walk(state.data);
  return Array.from(new Set(out));
}

// ---------------------------------------------------------------- 내려받기
function save(bytesOrText, name, type) {
  const blob = bytesOrText instanceof Blob ? bytesOrText : new Blob([bytesOrText], { type });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove();
}
async function downloadZip() {
  if (!E.isReady()) return toast('파이썬 엔진이 아직 준비되지 않았습니다.');
  await refreshCheck();
  if (state.check.errors.length) {
    state.tab = state.mode === 'wizard' ? 'wiz-finish' : 'export';
    renderNav(); renderTab();
    return toast('점검에서 발견된 필수 누락 항목을 먼저 채워 주세요.', 'bad');
  }
  try {
    const audit = await E.callJson('audit_zip', JSON.stringify(state.data));
    state.lastZipAudit = audit;
    if (!audit.ok) {
      renderTab();
      return toast('공개 배포용 ZIP 사전 감사에서 보완 항목이 발견되었습니다: ' + audit.errors[0], 'bad');
    }
    const bytes = await E.call('make_zip', JSON.stringify(state.data));
    save(bytes, `${state.data.slug || 'site'}-public-homepage.zip`, 'application/zip');
    renderTab();
    toast(`[홈페이지 게시용 ZIP]을 내려받았습니다 (${audit.file_count}개 파일 · ${(audit.total_bytes / 1024).toFixed(1)} KB · 비공개 메모/평문 이메일 0건 확인).`);
  } catch (e) { toast('ZIP 을 만들지 못했습니다: ' + e.message, 'bad'); }
}
async function downloadHandover() {
  if (!E.isReady()) return downloadOriginal();
  try {
    const bytes = await E.call('make_handover', JSON.stringify(state.data));
    save(bytes, `${state.data.slug || 'site'}-INTERNAL-HANDOVER-DO-NOT-PUBLISH.zip`, 'application/zip');
    toast('[내부 인수인계용 패키지]를 저장했습니다(원본 JSON + 권리확인표 + 인수인계서). 절대 공개 GitHub 저장소에 올리지 마세요.');
  } catch (e) { toast('인수인계 패키지를 만들지 못했습니다: ' + e.message, 'bad'); }
}
function downloadOriginal() {
  const clean = JSON.parse(JSON.stringify(state.data || {}));
  save(JSON.stringify(clean, null, 2) + '\n', `${state.data.slug || 'site'}-internal-conference.json`, 'application/json');
  toast('수정용 내부 원본 JSON 파일을 저장했습니다. 평문 이메일과 메모가 들어 있으니 공개 GitHub 저장소에 절대 올리지 마세요.');
}

// ---------------------------------------------------------------- 불러오기
async function startNew() {
  if (!confirm('지금 내용을 지우고 새로 시작할까요? (먼저 "원본 저장"을 해 두면 나중에 다시 불러올 수 있습니다)')) return;
  await E.clearAssets();
  const d = await freshData();
  state.autoRecommend = true;
  applyAutoRecommendation(d);
  setData(d, '새 행사를 시작합니다. 입력하시는 제목과 일정에 맞춰 시안을 추천합니다.', { keepAutoRecommend: true });
}
async function startExample() {
  if (!confirm('예시 행사(가상 데이터)로 바꿀까요? 지금 내용은 사라집니다.')) return;
  const m = E.getManifest() || await (await fetch('web/manifest.json', { cache: 'no-cache' })).json();
  const d = await (await fetch(m.example.conference + '?v=' + m.version)).json();
  await E.clearAssets();
  for (const a of m.example.assets) {
    const r = await fetch(m.example.base + '/' + a + '?v=' + m.version);
    if (r.ok) await E.putAsset(a, new Uint8Array(await r.arrayBuffer()), r.headers.get('content-type') || '');
  }
  setData(d, '예시 행사를 불러왔습니다. 모든 사람·기관·일정은 가상입니다.');
}
async function importFile(file) {
  const low = file.name.toLowerCase();
  try {
    if (low.endsWith('.json')) {
      const d = JSON.parse(await file.text());
      if (!d || typeof d !== 'object' || !('title' in d || 'slug' in d)) throw new Error('conference.json 형식이 아닙니다.');
      setData(d, 'conference.json 을 불러왔습니다.' + (JSON.stringify(d).includes('"email_enc"') ? ' (공개본이라 이메일은 난독화된 상태입니다)' : ''));
    } else if (low.endsWith('.zip')) {
      const p = await E.writeTemp(file.name, new Uint8Array(await file.arrayBuffer()));
      await E.clearAssets();
      const r = await E.callJson('import_zip', p);
      for (const a of r.assets) await E.syncAssetFromFs(a);
      setData(JSON.parse(r.json), `ZIP 을 불러왔습니다 (파일 ${r.assets.length}개 포함).`);
    } else throw new Error('conference.json 또는 .zip 파일을 골라 주세요.');
  } catch (e) { toast('불러오지 못했습니다: ' + e.message, 'bad'); }
}

// ---------------------------------------------------------------- 홈페이지 주소에서 가져오기
// 이 도구(스킬)로 만든 홈페이지: 공개본 conference.json(또는 index.html 에 내장된 자료)을 그대로 가져온다 → AI 불필요.
// 그 밖의 홈페이지: 페이지 글을 AI(시작하기 탭에 넣은 팩트챗 등 본인 키)가 읽어 conference.json 으로 정리한다.
// 브라우저 보안 규칙(CORS) 때문에, 다른 사이트에서 읽는 것을 허용한 홈페이지만 읽을 수 있다(GitHub Pages 는 허용).
const URL_LIMIT = { one: 25 * 1024 * 1024, total: 120 * 1024 * 1024, text: 60000 };
function siteBase(raw) {
  const t = String(raw || '').trim();
  if (!t) throw new Error('홈페이지 주소를 넣어 주세요 (예: https://계정이름.github.io/ntc2027/).');
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : 'https://' + t); } catch (e) { throw new Error('주소 형식이 올바르지 않습니다 (예: https://계정이름.github.io/ntc2027/).'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname); // 개발·시험용
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('https:// 로 시작하는 주소를 넣어 주세요 (이 도구는 https 주소만 읽을 수 있습니다).');
  u.hash = ''; u.search = '';
  if (!u.pathname.endsWith('/')) {
    const last = u.pathname.split('/').pop();
    u.pathname = last.includes('.') ? u.pathname.slice(0, -last.length) : u.pathname + '/';
  }
  return u;
}
function looksLikeConf(d) {
  return !!d && typeof d === 'object' && !Array.isArray(d) && ('title' in d || 'slug' in d) && ['dates', 'venue', 'program', 'speakers'].some((k) => k in d);
}
const corsHelp = '이 홈페이지는 다른 사이트(이 도구)에서 내용을 읽는 것을 허용하지 않았거나, 주소가 틀렸거나, 인터넷 연결에 문제가 있습니다. '
  + '대신 ① 그 홈페이지를 열고 Ctrl+P → "PDF로 저장" 한 파일을 "시작하기" 탭의 "자료에서 채우기"에 올리거나, ② 홈페이지 저장소의 conference.json 을 내려받아 "불러오기" 하세요.';
async function getUrl(url, as) {
  let r;
  try { r = await fetch(url, { credentials: 'omit', cache: 'no-cache' }); } catch (e) { const err = new Error(corsHelp); err.cors = true; throw err; }
  if (!r.ok) { const err = new Error(`주소에서 ${r.status} 응답을 받았습니다 (${url})`); err.status = r.status; throw err; }
  return as === 'json' ? r.json() : as === 'bytes' ? r : r.text();
}
function pageText(doc) {
  doc.querySelectorAll('script, style, noscript, template, svg, iframe').forEach((n) => n.remove());
  const title = (doc.querySelector('title') || {}).textContent || '';
  const desc = (doc.querySelector('meta[name="description"]') || { getAttribute: () => '' }).getAttribute('content') || '';
  const body = (doc.body ? doc.body.textContent : doc.documentElement.textContent || '').replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
  return [title && '페이지 제목: ' + title.trim(), desc && '설명: ' + desc.trim(), body].filter(Boolean).join('\n\n').slice(0, URL_LIMIT.text);
}
async function readSite(raw, step) {
  const base = siteBase(raw);
  const t = String(raw).trim();
  const page = new URL(/^[a-z]+:\/\//i.test(t) ? t : 'https://' + t); page.hash = '';
  // ① 공개본 conference.json
  step('홈페이지의 conference.json 을 찾는 중…');
  try {
    const d = await getUrl(new URL('conference.json', base).href, 'json');
    if (looksLikeConf(d)) return { data: d, source: 'json', base };
  } catch (e) { /* 없거나 읽을 수 없으면 ② 로 */ }
  // ② 홈페이지 HTML (내장 자료 → 없으면 AI)
  step('홈페이지를 읽는 중…');
  const html = await getUrl(page.href, 'text');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const emb = doc.getElementById('site-data');
  if (emb) {
    try { const d = JSON.parse(emb.textContent); if (looksLikeConf(d)) return { data: d, source: 'embedded', base }; } catch (e) { /* AI 로 */ }
  }
  const text = pageText(doc);
  if (text.replace(/\s/g, '').length < 30) throw new Error('홈페이지에서 읽을 글이 거의 없습니다(그림으로만 된 페이지일 수 있음). 홈페이지를 PDF로 저장해 "자료에서 채우기"에 올려 보세요.');
  return { text, source: 'ai', base, page };
}
async function fetchAssets(d, base, step) {
  const refs = new Set();
  const walk = (o) => { if (typeof o === 'string') { if (o.startsWith('assets/') && !o.split('/').includes('..')) refs.add(o); } else if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') Object.values(o).forEach(walk); };
  walk(d);
  let total = 0, n = 0; const skipped = [];
  for (const ref of refs) {
    step(`사진·파일 가져오는 중… (${++n}/${refs.size})`);
    try {
      const r = await getUrl(new URL(ref, base).href, 'bytes');
      const len = Number(r.headers.get('content-length') || 0);
      if (len > URL_LIMIT.one || total + len > URL_LIMIT.total) { skipped.push(ref); continue; }
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.length > URL_LIMIT.one || total + bytes.length > URL_LIMIT.total) { skipped.push(ref); continue; }
      total += bytes.length;
      await E.putAsset(ref, bytes, r.headers.get('content-type') || '');
    } catch (e) { skipped.push(ref); }
  }
  return { got: refs.size - skipped.length, skipped };
}
async function importFromUrl(raw, opts) {
  const o = opts || {};
  const step = o.status || (() => {});
  try { siteBase(raw); } catch (e) { toast('주소를 확인해 주세요: ' + e.message, 'bad'); return false; }
  const cur = state.data || {};
  if ((tl(cur.title) || cur.slug) && !confirm(`지금 작업 중인 "${tl(cur.title) || cur.slug}" 을(를) 이 홈페이지의 내용으로 바꿉니다.\n먼저 "원본 저장"을 해 두면 나중에 다시 불러올 수 있습니다.\n\n계속할까요?`)) return false;
  try {
    const got = await readSite(raw, step);
    let d, msg;
    if (got.source === 'ai') {
      const s = AI.loadSettings();
      if (!s.key) throw new Error('이 홈페이지는 이 도구로 만든 것이 아니어서 AI 가 글을 읽어 정리해야 합니다. "시작하기" 탭의 AI 칸에 API 키(서울대 구성원은 팩트챗 키)를 넣은 뒤 다시 눌러 주세요.');
      if (!guardBase(s)) return false;
      step('AI 가 홈페이지 글을 정리하는 중… (보통 1~3분)');
      const [schema, skeleton] = await Promise.all([fetch('references/schema.md').then((r) => r.text()), fetch('template/conference.skeleton.json').then((r) => r.text())]);
      const sys = AI.systemPrompt({ schema, skeleton, themes: state.themes, today: today() });
      const parts = [{ kind: 'text', name: '홈페이지 ' + got.page.href, text: got.text }];
      const r = await AI.extract(s, sys, parts, (o.extra || '') + `\n이 자료는 행사 홈페이지(${got.page.href})의 글입니다. site_url 에는 이 주소를 넣으세요.`);
      d = AI.merge(await freshData(), AI.parseJson(r.text), 'replace');
      await E.clearAssets();
      msg = 'AI 가 홈페이지 글을 정리했습니다. AI 는 틀릴 수 있으니 각 탭에서 원래 홈페이지와 대조하세요.';
    } else {
      d = got.data;
      await E.clearAssets();
      const a = await fetchAssets(d, got.base, step);
      msg = `홈페이지 정보를 가져왔습니다(${got.source === 'json' ? '공개본 conference.json' : '홈페이지에 내장된 자료'}, 파일 ${a.got}개)` + (a.skipped.length ? ` — 가져오지 못한 파일 ${a.skipped.length}개(너무 크거나 없음)` : '') + '. 이메일은 공개본이라 난독화된 상태입니다.';
    }
    const sk = await freshData();
    for (const k of Object.keys(sk)) if (!(k in d)) d[k] = sk[k];
    if (!d.site_url) d.site_url = got.source === 'ai' ? got.page.href : got.base.href;
    step('');
    if (o.poster) { state.posterAuto = true; state.posterDraft = true; state.tab = state.mode === 'wizard' ? 'wiz-finish' : 'poster'; }
    setData(d, msg);
    return true;
  } catch (e) {
    step('');
    toast(e.message, 'bad');
    return false;
  }
}
function urlBox(where) {
  const forPoster = where === 'poster';
  const input = h('input', { class: 'f-input', type: 'url', id: 'url-' + where, inputmode: 'url', spellcheck: 'false', placeholder: 'https://계정이름.github.io/ntc2027/' });
  const status = h('div', { class: 'ai-status' });
  const btn = h('button', {
    type: 'button', class: 'btn', text: forPoster ? '가져와서 샘플 포스터 만들기' : '이 주소에서 불러오기',
    onclick: async () => { btn.disabled = true; try { await importFromUrl(input.value, { poster: forPoster, status: (m) => { status.textContent = m; } }); } finally { btn.disabled = false; } },
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); btn.click(); } });
  return h('div', { class: 'box url-box' }, [
    h('h3', { text: forPoster ? '홈페이지 주소로 샘플 포스터 만들기' : '공개된 홈페이지 주소에서 불러오기' }),
    h('p', { class: 'f-help', text: (forPoster ? '홈페이지가 다 완성되지 않았어도 됩니다. 주소를 넣으면 그 홈페이지의 정보로 샘플(시안) 포스터를 바로 만듭니다(빈 칸은 "미정"). ' : '')
      + '이 도구(스킬)로 만든 홈페이지는 AI 없이 바로 가져오고, 다른 홈페이지는 "시작하기" 탭에 넣은 AI 키(서울대 구성원은 팩트챗)로 글을 읽어 정리합니다. 지금 작업 중인 내용은 가져온 내용으로 바뀝니다.' }),
    h('div', { class: 'key-row' }, [input, btn]),
    status,
  ]);
}

// ---------------------------------------------------------------- AI 디자인 (OpenDesign 방식, 사용자 키·크레딧 사용)
function aiKeyInfo() {
  const s = AI.loadSettings();
  if (!s.key) return h('div', { class: 'msg warn', text: '먼저 "시작하기" 탭의 AI 칸에 API 키(서울대 구성원은 팩트챗에서 발급)를 넣어 주세요. 키는 새로고침하면 다시 넣어야 합니다.' });
  return h('div', { class: 'f-help', text: `쓰는 AI: ${(AI.PROVIDERS[s.provider] || {}).name || s.provider} · 모델 ${s.model} (모델은 "시작하기" 탭에서 바꿉니다. 더 정교한 결과는 claude-opus 계열 — 크레딧이 더 듭니다)` });
}
function aiReady() {
  const s = AI.loadSettings();
  if (!s.key) { toast('먼저 "시작하기" 탭의 AI 칸에 API 키를 넣어 주세요.', 'bad'); return null; }
  if (!guardBase(s)) return null;
  return s;
}
function b64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(out);
}
function assetDataUrl(ref) {
  const a = E.assets.get(ref);
  if (!a) return '';
  const type = a.type || ({ svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }[ref.split('.').pop().toLowerCase()] || 'application/octet-stream');
  return `data:${type};base64,${b64(a.bytes)}`;
}
function requiredFacts(d) {
  const first = (o) => (tl(o) || '').split('\n')[0].trim();
  const v = d.venue || {};
  return [{ label: '행사명', value: first(d.title) }, { label: '장소', value: first(v.name) }, { label: '일시', value: (d.dates || {}).start || '', kind: 'date' }];
}
function selectEl(opts, v, cls) { const s = h('select', { class: 'f-input ' + (cls || 'f-short') }, opts.map(([a, b]) => h('option', { value: a, text: b }))); s.value = v; return s; }

function aiPosterBox() {
  const key = (state.data.slug || '') + '|' + tl(state.data.title);
  if (!state.aiPoster || state.aiPoster.key !== key) state.aiPoster = { key, versions: [], cur: -1 };
  const st = state.aiPoster;
  const p = state.data.poster || {};
  const box = h('div', { class: 'box ai-design', id: 'ai-poster' });
  box.append(
    h('h3', { text: 'AI 디자인 시안 (OpenDesign 방식 · 크레딧 사용)' }),
    h('p', { class: 'f-help', text: '위 기본 포스터가 마음에 들지 않을 때 씁니다. AI 가 OpenDesign 의 디자인 규칙(글자·색·"AI 티" 금지)과 이 행사의 디자인 시스템(배색·글꼴)을 받아 새 시안을 그립니다. 글은 행사 정보에 있는 것만 쓰게 하고, 자료에 없는 글이 보이면 경고합니다. 누를 때마다 크레딧이 들고 보통 1~3분 걸립니다.' }),
    aiKeyInfo(),
  );
  const style = selectEl(D.STYLES.map((x) => [x.id, x.name]), 'auto', 'f-input');
  const size = selectEl([['A2', 'A2'], ['A1', 'A1'], ['A3', 'A3'], ['A4', 'A4']], (p.size || 'A2').toUpperCase());
  const lang = selectEl([['both', '한국어 + 영어'], ['ko', '한국어'], ['en', 'English']], p.lang || 'both');
  const extra = h('textarea', { class: 'f-input', rows: 2, placeholder: '추가 요청 (선택) 예: 제목을 아주 크게, 밝은 바탕, 정수론 느낌의 격자 무늬, 프로그램 표는 두 단' });
  const status = h('div', { class: 'ai-status' });
  const out = h('div', { class: 'ai-design-out' });
  const feedback = h('textarea', { class: 'f-input', rows: 2, placeholder: '이렇게 바꿔 주세요. 예: 제목 글씨를 더 크게, 배경을 더 밝게, 연사 이름이 잘 보이게, 무늬를 줄여 줘' });
  const buttons = [];
  const run = async (mode) => {
    const s = aiReady(); if (!s) return;
    if (mode === 'revise' && !feedback.value.trim()) return toast('어떻게 바꿀지 적어 주세요.', 'bad');
    buttons.forEach((b) => { b.disabled = true; });
    const t0 = Date.now();
    try {
      const prev = st.versions[st.cur];
      const sz = mode === 'revise' ? prev.size : size.value;
      const lg = mode === 'revise' ? prev.lang : lang.value;
      status.textContent = '디자인 자료(브리프·디자인 시스템·규칙) 준비 중…';
      const ctx = await E.callJson('opendesign_context', JSON.stringify(state.data), sz, lg);
      const craft = await D.loadCraft();
      const system = D.posterSystem({ craft, paper: ctx.paper_mm, size: sz, lang: lg, qr: !!ctx.qr, slots: ctx.slots });
      let base, messages, label;
      if (mode === 'revise') {
        base = prev.base;
        messages = [{ role: 'user', text: base }, { role: 'assistant', text: `<artifact type="text/html">\n${prev.raw}\n</artifact>` }, { role: 'user', text: D.reviseMessage(feedback.value.trim()) }];
        label = `시안 ${st.cur + 1} 수정: ${feedback.value.trim()}`;
      } else {
        base = D.posterFirstMessage({ ctx, style: style.value, extra: extra.value.trim(), variant: mode === 'again' ? st.versions.length + 1 : 0 });
        messages = [{ role: 'user', text: base }];
        label = (D.STYLES.find((x) => x.id === style.value) || D.STYLES[0]).name.split(' — ')[0] + (extra.value.trim() ? ` · ${extra.value.trim()}` : '');
      }
      status.textContent = 'AI 가 시안을 그리는 중… (보통 1~3분, 크레딧 사용)';
      const r = await AI.chat(s, system, messages, { maxTokens: 16000 });
      const { html: raw, note } = D.extractArtifact(r.text);
      const slotUrls = {};
      for (const sl of ctx.slots) slotUrls[sl.slot] = assetDataUrl(sl.ref);
      const html = D.finishPoster(raw, { paper: ctx.paper_mm, qr: ctx.qr, slotUrls });
      const fc = D.factCheck(html, ctx.brief + '\n' + ctx.url, requiredFacts(state.data));
      st.versions.push({ raw, html, note, usage: r.usage, secs: Math.round((Date.now() - t0) / 1000), fc, base, label, paper: ctx.paper_mm, size: sz, lang: lg });
      st.cur = st.versions.length - 1;
      if (mode === 'revise') feedback.value = '';
      status.textContent = '';
      renderOut();
      out.scrollIntoView({ block: 'start' });
    } catch (e) {
      status.textContent = '';
      toast('AI 시안을 만들지 못했습니다: ' + e.message, 'bad');
    } finally { buttons.forEach((b) => { b.disabled = false; }); }
  };
  const mk = (text, mode, cls) => { const b = h('button', { type: 'button', class: cls || 'btn', text, onclick: () => run(mode) }); buttons.push(b); return b; };
  function renderOut() {
    out.innerHTML = '';
    if (!st.versions.length) return;
    const v = st.versions[st.cur];
    const tabs = h('div', { class: 'ver-tabs' }, st.versions.map((x, i) => h('button', { type: 'button', class: 'btn-sm' + (i === st.cur ? '' : ' ghost'), text: `시안 ${i + 1}`, title: x.label, onclick: () => { st.cur = i; renderOut(); } })));
    const { pw, ph, k } = D.previewScale(v.paper, Math.min(out.clientWidth || 520, 560));
    const fr = h('iframe', { class: 'ai-poster-frame', title: 'AI 디자인 시안 미리보기', sandbox: '', style: `width:${Math.round(pw)}px;height:${Math.round(ph)}px;transform:scale(${k});` });
    fr.srcdoc = v.html;
    out.append(...[
      tabs,
      h('div', { class: 'f-help', text: `${v.label} · ${v.size} · ${v.secs}초` + usageText(v.usage) }),
      v.note ? h('p', { class: 'f-help', text: 'AI 설명: ' + v.note }) : null,
      v.fc.missing.length ? h('div', { class: 'msg bad', text: '시안에 빠진 필수 정보: ' + v.fc.missing.join(', ') + ' — "이렇게 바꿔 주세요"에 넣어 달라고 요청하세요.' }) : null,
      v.fc.unknown.length ? h('div', { class: 'msg warn' }, [h('b', { text: '행사 정보에서 찾지 못한 글 — 원문과 대조하세요: ' }), v.fc.unknown.map((x) => `"${x}"`).join(', ')]) : null,
      h('div', { class: 'f-help', text: 'AI 시안은 인쇄 전에 일시·장소·이름을 원문과 한 줄씩 대조하세요. 새로고침하면 시안이 사라지니 마음에 드는 것은 "HTML 파일로 받기"로 보관하세요.' }),
      h('div', { class: 'ai-frame-wrap', style: `width:${Math.round(pw * k)}px;height:${Math.round(ph * k)}px;` }, [fr]),
      h('div', { class: 'row' }, [
        h('button', { type: 'button', class: 'btn-sm', text: '새 창에서 열기 (인쇄·PDF 저장)', onclick: () => window.open(URL.createObjectURL(new Blob([v.html], { type: 'text/html' })), '_blank', 'noopener') }),
        h('button', { type: 'button', class: 'btn-sm ghost', text: 'HTML 파일로 받기', onclick: () => save(v.html, `poster-ai-${st.cur + 1}-${v.size}.html`, 'text/html') }),
      ]),
      h('label', { class: 'f-label' }, ['이 시안을 고치기', feedback]),
      h('div', { class: 'row' }, [mk('이 시안을 고쳐 달라고 하기', 'revise'), mk('같은 방향으로 다른 시안', 'again', 'btn ghost')]),
    ].filter(Boolean));
  }
  box.append(
    h('div', { class: 'grid2' }, [h('label', { class: 'f-label' }, ['디자인 방향', style]), h('div', { class: 'row' }, [h('label', {}, ['크기 ', size]), h('label', {}, ['언어 ', lang])])]),
    h('label', { class: 'f-label' }, ['추가 요청', extra]),
    h('div', { class: 'row' }, [mk('AI 시안 만들기', 'new')]),
    status, out,
  );
  setTimeout(renderOut, 0);
  return box;
}

function buildTheme(cur, vars) {
  if (typeof cur === 'string' && cur) return { preset: cur, ...vars };
  if (cur && typeof cur === 'object') return { ...cur, ...vars };
  return { ...vars };
}
function aiThemeBox() {
  const box = h('div', { class: 'box ai-design', id: 'ai-theme' });
  const hero = (state.data.hero || {}).image || '';
  const useHero = h('input', { type: 'checkbox', id: 'ai-theme-hero' });
  useHero.checked = !hero || hero.startsWith('assets/hero-ai');
  const style = selectEl(D.STYLES.map((x) => [x.id, x.name]), 'auto', 'f-input');
  const extra = h('textarea', { class: 'f-input', rows: 2, placeholder: '추가 요청 (선택) 예: 자연과학대학 색은 유지하면서 더 산뜻하게, 따뜻한 느낌, 정수론 느낌의 격자 무늬' });
  const status = h('div', { class: 'ai-status' });
  const out = h('div');
  const btn = h('button', { type: 'button', class: 'btn', text: 'AI 제안 받기' });
  btn.addEventListener('click', async () => {
    const s = aiReady(); if (!s) return;
    btn.disabled = true; out.innerHTML = '';
    const t0 = Date.now();
    try {
      status.textContent = '지금 배색 확인 중…';
      const ctx = await E.callJson('opendesign_context', JSON.stringify(state.data), '', '');
      const craft = await D.loadCraft();
      const cur = {}; D.THEME_KEYS.forEach((k) => { if (ctx.vars[k]) cur[k] = ctx.vars[k]; });
      const th = state.data.theme;
      const presetName = typeof th === 'string' ? th : (th && th.preset) || 'default';
      status.textContent = 'AI 가 배색과 첫 화면 그림을 고르는 중… (보통 30초~2분, 크레딧 사용)';
      const r = await AI.chat(s, D.themeSystem({ craft }), [{ role: 'user', text: D.themeMessage({ title: tl(state.data.title), host: tl(state.data.host), current: cur, presetName, style: style.value, extra: extra.value.trim() }) }], { maxTokens: 8000, json: true });
      const prop = D.parseThemeProposal(r.text);
      const next = buildTheme(state.data.theme, prop.vars);
      const chk = await E.callJson('theme_contrast', JSON.stringify(next));
      status.textContent = '';
      const merged = { ...ctx.vars, ...prop.vars };
      const svgUrl = prop.svg ? 'data:image/svg+xml;base64,' + b64(new TextEncoder().encode(prop.svg)) : '';
      const mock = h('div', { class: 'hero-mock', style: `background:linear-gradient(135deg, ${merged['--primary-deep']} 0%, ${merged['--primary']} 55%, ${merged['--hero-end']} 100%);` }, [
        svgUrl && useHero.checked ? h('img', { src: svgUrl, alt: '' }) : null,
        h('div', { class: 'shade' }),
        h('div', { class: 'txt', style: `font-family:${merged['--font-head'] || ''}` }, [h('b', { text: tl(state.data.title) || '행사명' }), h('span', { class: 'cta', style: `background:${merged['--accent']};color:${merged['--accent-ink']}`, text: '사전등록' })]),
      ]);
      out.append(h('div', { class: 'box ok-box' }, [
        h('h4', { text: `AI 제안: ${prop.name}` }),
        prop.summary ? h('p', { text: prop.summary }) : null,
        h('div', { class: 'f-help', text: `${Math.round((Date.now() - t0) / 1000)}초` + usageText(r.usage) + (prop.dropped.length ? ` · 쓰지 않은 값: ${prop.dropped.join(', ')}` : '') + (prop.svg ? '' : ' · 첫 화면 그림은 받지 못했거나 안전 검사에서 빠졌습니다') }),
        mock,
        h('div', { class: 'swatches' }, Object.entries(prop.vars).filter(([k]) => /^#/.test(prop.vars[k])).map(([k, v]) => h('span', { class: 'sw', title: k }, [h('i', { style: `background:${v}` }), `${k.replace('--', '')} ${v}`]))),
        ...chk.errors.map((x) => h('div', { class: 'msg bad', text: x })),
        ...chk.issues.map(([lab, c, need]) => h('div', { class: 'msg warn', text: `글자 대비 부족: ${lab} — ${c}:1 (기준 ${need}:1). 적용해도 되지만 읽기 어려울 수 있습니다. 다시 제안 받거나 "추가 요청"에 "글자가 잘 보이게"를 적어 보세요.` })),
        h('div', { class: 'row' }, [
          h('button', {
            type: 'button', class: 'btn', text: '적용하기', disabled: chk.errors.length ? true : null,
            onclick: async () => {
              state.themeUndo = { theme: JSON.parse(JSON.stringify(state.data.theme ?? '')), heroImage: (state.data.hero || {}).image || '' };
              const d = state.data;
              d.theme = next;
              if (useHero.checked && prop.svg) {
                await E.putAsset('assets/hero-ai.svg', new TextEncoder().encode(prop.svg), 'image/svg+xml');
                d.hero = Object.assign({}, d.hero, { image: 'assets/hero-ai.svg' });
              }
              setData(d, 'AI 가 제안한 배색' + (useHero.checked && prop.svg ? '과 첫 화면 그림' : '') + '을 적용했습니다. 오른쪽 미리보기를 확인하고, 마음에 들지 않으면 "되돌리기"를 누르세요.');
            },
          }),
          h('button', { type: 'button', class: 'btn ghost', text: '버리기', onclick: () => { out.innerHTML = ''; } }),
        ]),
      ]));
    } catch (e) { status.textContent = ''; toast('AI 제안을 받지 못했습니다: ' + e.message, 'bad'); }
    finally { btn.disabled = false; }
  });
  box.append(...[
    h('h3', { text: 'AI 배색·첫 화면 그림 제안 (OpenDesign 방식 · 크레딧 사용)' }),
    h('p', { class: 'f-help', text: '원하는 분위기를 고르면 AI 가 OpenDesign 의 색·글자 규칙에 맞춰 홈페이지 배색(12가지 색), 제목 글꼴(명조/고딕), 모서리 둥글기, 첫 화면 배경 그림을 제안합니다. 적용 전에 미리 보여 주고 글자 대비를 검사합니다. 적용한 배색은 포스터(기본·AI 시안)에도 그대로 쓰입니다. 등록 양식·한영 전환 같은 기능은 바뀌지 않습니다.' }),
    aiKeyInfo(),
    h('label', { class: 'f-label' }, ['분위기', style]),
    h('label', { class: 'f-label' }, ['추가 요청', extra]),
    h('div', { class: 'row' }, [h('span', { class: 'chip' }, [useHero, h('label', { for: 'ai-theme-hero', text: hero && !hero.startsWith('assets/hero-ai') ? '첫 화면 사진을 AI 그림으로 바꾸기 (지금 사진이 있음)' : '첫 화면 배경 그림도 바꾸기' })]), btn]),
    state.themeUndo ? h('div', { class: 'row' }, [h('button', {
      type: 'button', class: 'btn-sm ghost', text: '되돌리기 (AI 적용 전 배색·그림으로)',
      onclick: () => {
        const u = state.themeUndo; const d = state.data;
        if (u.theme === '' || u.theme == null) delete d.theme; else d.theme = u.theme;
        d.hero = Object.assign({}, d.hero, { image: u.heroImage });
        state.themeUndo = null;
        setData(d, 'AI 적용 전으로 되돌렸습니다.');
      },
    })]) : null,
    status, out,
  ].filter(Boolean));
  return box;
}

// 시작일~종료일로 날짜별 일정 칸을 자동 생성하는 보조 도구
function populateDaysFromDates() {
  const dates = state.data.dates || {};
  const s = dates.start;
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return toast('먼저 기본 정보에서 행사 시작일을 선택해 주세요.', 'bad');
  }
  const e = (dates.end && /^\d{4}-\d{2}-\d{2}$/.test(dates.end) && dates.end >= s) ? dates.end : s;
  const [sy, sm, sd] = s.split('-').map(Number);
  const [ey, em, ed] = e.split('-').map(Number);
  const startDt = new Date(sy, sm - 1, sd);
  const endDt = new Date(ey, em - 1, ed);
  const diffDays = Math.round((endDt - startDt) / 86400000) + 1;
  if (diffDays > 14) return toast('자동 날짜 생성은 최대 14일 이내 행사만 지원합니다.', 'bad');
  if (!Array.isArray(state.data.program)) state.data.program = [];
  const existing = new Set(state.data.program.map((d) => d && d.date).filter(Boolean));
  const wkKo = ['일', '월', '화', '수', '목', '금', '토'];
  const wkEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const moEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let added = 0;
  for (let i = 0; i < diffDays; i++) {
    const cur = new Date(sy, sm - 1, sd + i);
    const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    if (existing.has(iso)) continue;
    const koDay = `${cur.getMonth() + 1}월 ${cur.getDate()}일(${wkKo[cur.getDay()]})` + (diffDays > 1 ? ` · ${i + 1}일차` : '');
    const enDay = `${moEn[cur.getMonth()]} ${cur.getDate()} (${wkEn[cur.getDay()]})` + (diffDays > 1 ? ` · Day ${i + 1}` : '');
    state.data.program.push({
      date: iso,
      label: { ko: koDay, en: enDay },
      tentative: false,
      note: { ko: '', en: '' },
      items: [{ time: '14:00–15:00', title: { ko: '강연', en: 'Talk' }, speaker_id: '', speaker: { ko: '', en: '' }, kind: 'talk', tentative: false }],
    });
    added++;
  }
  state.data.program.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  if (!added) return toast('시작일~종료일에 해당하는 날짜가 이미 모두 들어 있습니다.');
  state.openSet.add('program.0');
  saveNow();
  renderNav(); renderTab();
  refreshPreview(); refreshCheck();
  toast(`${added}개 날짜 일정을 자동으로 만들었습니다. 시간을 확인하고 연사를 골라 주세요.`);
}

function scheduleDateBar() {
  const dates = state.data.dates || {};
  const rangeTxt = dates.start ? (dates.end && dates.end !== dates.start ? `${dates.start} ~ ${dates.end}` : dates.start) : '시작일 미입력';
  return h('div', { class: 'wiz-quick' }, [
    h('div', {}, [
      h('div', { class: 'wiz-quick-title', text: '행사 일시로 날짜별 시간표 틀 만들기' }),
      h('div', { class: 'wiz-quick-sub', text: `현재 입력된 일시: ${rangeTxt} · 누르면 빠진 날짜 칸이 자동으로 추가됩니다.` }),
    ]),
    h('button', { type: 'button', class: 'btn-sm ghost', text: '시작일~종료일 날짜 자동 생성', onclick: populateDaysFromDates }),
  ]);
}

// ---------------------------------------------------------------- 탭별 화면
const CUSTOM = {
  wizBasicTop() {
    const wrap = h('div', { class: 'custom' });
    const file = h('input', { type: 'file', accept: '.json,.zip,application/json,application/zip', class: 'hidden-file', onchange: (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; } });
    const cur = state.data || {};
    wrap.appendChild(h('div', { class: 'wiz-quick' }, [
      h('div', {}, [
        h('div', { class: 'wiz-quick-title', text: '작업 시작 도구' }),
        h('div', { class: 'wiz-quick-sub', text: `현재 문서: ${tl(cur.title) || '새 행사 (미입력)'}` + (state.savedAt ? ' · 이 브라우저에 자동 저장 중' : '') }),
      ]),
      h('div', { class: 'row' }, [
        h('button', { type: 'button', class: 'btn-sm ghost', text: '예시 채워 보기', onclick: startExample }),
        h('button', { type: 'button', class: 'btn-sm ghost', text: '보관 파일 열기', onclick: () => file.click() }),
        h('button', { type: 'button', class: 'btn-sm ghost', text: '빈 양식으로 초기화', onclick: startNew }),
        h('a', { class: 'btn-sm ghost', href: 'docs/manual-github-pages.html', target: '_blank', rel: 'noopener', text: '운영 매뉴얼 ↗' }),
        file,
      ]),
    ]));
    const adv = h('details', { class: 'f-group f-collapse' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '예전 홈페이지 주소나 공문·포스터 파일(AI)에서 자동 채우기 (선택)' }),
        h('span', { class: 'f-collapse-hint', text: '펼치기' }),
      ]),
      h('div', { class: 'f-collapse-body' }, [urlBox('wiz'), aiPanel()]),
    ]);
    wrap.appendChild(adv);
    return wrap;
  },

  wizScheduleTop() {
    const box = h('div', { class: 'custom' });
    box.appendChild(scheduleDateBar());
    box.appendChild(renderPasteHelper({ mode: 'both', getRoot: () => state.data, onApplied: onPasteApplied, toast }));
    return box;
  },

  wizTheme() {
    return renderUnifiedDesignPicker(false);
  },

  designFull() {
    return renderUnifiedDesignPicker(true);
  },

  wizFinish() {
    const wrap = h('div', { class: 'custom' });
    wrap.appendChild(checkResults());
    wrap.appendChild(renderExportSeparatedCards());

    const posterTab = TABS.find((t) => t.id === 'poster');
    const pubPosterField = posterTab && posterTab.fields ? posterTab.fields.find((f) => f.key === 'published_poster') : null;
    const posterSec = h('details', { class: 'f-group f-collapse', open: true }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '인쇄용 학술 포스터 바로 만들기 (완성형 샘플 7종 + 기본 5종 · A1~A4/와이드/+3mm 재단선)' }),
        h('span', { class: 'badge ok', text: '인쇄·PDF' }),
      ]),
      h('div', { class: 'f-collapse-body' }, [CUSTOM.poster()]),
    ]);
    if (pubPosterField) {
      const pubBody = posterSec.querySelector('.f-collapse-body');
      renderFields(pubBody, [pubPosterField], ctx());
    }
    wrap.appendChild(posterSec);

    const spkTab = TABS.find((t) => t.id === 'speakers');
    const abField = spkTab && spkTab.fields ? spkTab.fields.find((f) => f.key === 'abstract_book') : null;
    const bookBody = h('div', { class: 'f-collapse-body' }, [CUSTOM.speakers()]);
    if (abField) renderFields(bookBody, [abField], ctx());
    wrap.appendChild(h('details', { class: 'f-group f-collapse' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '초록집(A4) 자동 만들기 및 프로그램 탭 게시 (선택)' }),
        h('span', { class: 'f-collapse-hint', text: '펼치기' }),
      ]),
      bookBody,
    ]));

    wrap.appendChild(h('details', { class: 'f-group f-collapse' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '구글 시트 자동 접수 연결 가이드 (선택 — 홈페이지 안 자체 등록 양식)' }),
        h('span', { class: 'f-collapse-hint', text: '펼치기' }),
      ]),
      h('div', { class: 'f-collapse-body' }, [
        renderSheetGuide({
          getRoot: () => state.data,
          onChanged: changed,
          makeScript: () => E.callJson('registration_code', JSON.stringify(state.data)),
          saveFile: save,
          onJump: jumpToPath,
          toast,
        }),
      ]),
    ]));

    wrap.appendChild(renderDeployGuide({
      getRoot: () => state.data,
      onChanged: changed,
      downloadZip,
      downloadHandover,
      downloadOriginal,
      getZipAudit: () => state.lastZipAudit,
      refreshZipAudit: () => refreshZipAudit(false),
      toast,
    }));

    wrap.appendChild(renderPrepChecklist({
      getRoot: () => state.data,
      onJump: jumpToPath,
      toast,
    }));

    wrap.appendChild(h('div', { class: 'mode-callout' }, [
      h('p', { text: '조직위원회 명단, 공지사항, 지원 기관 로고, 숙박 안내 등 세부 항목을 더 추가하시겠습니까?' }),
      h('button', { type: 'button', class: 'btn-sm ghost', text: '전체 편집 (12탭) 모드로 전환 →', onclick: () => setMode('full', 'more') }),
    ]));
    return wrap;
  },

  start() {
    const box = h('div', { class: 'custom' });
    box.appendChild(h('div', { class: 'mode-callout' }, [
      h('p', { text: '처음 홈페이지를 만드시나요? 어려운 기술 용어 없이 4단계만 따라가며 완성할 수 있는 초보자 안내 모드가 준비되어 있습니다.' }),
      h('button', { type: 'button', class: 'btn-sm', text: '단계별 안내 (초보자) 모드로 전환', onclick: () => setMode('wizard', 'wiz-basic') }),
    ]));
    box.appendChild(h('p', { class: 'lead', text: '행사 정보를 채우면 오른쪽에 홈페이지가 바로 보입니다. 다 되면 ZIP 을 받아 GitHub 에 올리면 끝입니다. 입력한 내용은 이 브라우저에만 자동 저장되며, 이 도구는 어떤 서버에도 내용을 보내지 않습니다(아래 AI 기능을 쓸 때만 고른 AI 서비스로 자료가 전송됩니다).' }));
    const file = h('input', { type: 'file', accept: '.json,.zip,application/json,application/zip', class: 'hidden-file', onchange: (e) => { const f = e.target.files[0]; if (f) importFile(f); e.target.value = ''; } });
    box.appendChild(h('div', { class: 'start-cards' }, [
      h('button', { type: 'button', class: 'start-card', onclick: startNew }, [h('b', { text: '새로 만들기' }), h('span', { text: '빈 양식에서 시작' })]),
      h('button', { type: 'button', class: 'start-card', onclick: startExample }, [h('b', { text: '예시로 둘러보기' }), h('span', { text: '모든 칸이 채워진 가상 행사' })]),
      h('button', { type: 'button', class: 'start-card', onclick: () => file.click() }, [h('b', { text: '불러오기' }), h('span', { text: '보관한 conference.json 이나 예전 ZIP' })]),
      file,
    ]));
    box.appendChild(urlBox('start'));
    const cur = state.data;
    box.appendChild(h('div', { class: 'note' }, [
      h('b', { text: '지금 작업 중: ' }), tl(cur.title) || '(행사명 없음)', cur.slug ? ` (${cur.slug})` : '',
      state.savedAt ? ` · 마지막 자동 저장 ${new Date(state.savedAt).toLocaleString('ko-KR')}` : '',
    ]));
    box.appendChild(aiPanel());
    box.appendChild(h('div', { class: 'tips' }, [
      h('h3', { text: '운영 매뉴얼 및 다른 제작 방법' }),
      h('p', {}, [
        '첫 게시부터 강의실 변경·장애 복구·담당자 인수인계까지 단계별 안내는 ',
        h('a', { href: 'docs/manual-github-pages.html', target: '_blank', rel: 'noopener', text: 'GitHub Pages 운영 매뉴얼 (새 창) ↗' }),
        ' 에서 확인하세요. ChatGPT·Claude·Codex 에 스킬을 올려 만든 conference.json 도 위 "불러오기"로 이어서 편집할 수 있습니다. → ',
        h('a', { href: REPO, target: '_blank', rel: 'noopener', text: '저장소' }),
      ]),
    ]));
    return box;
  },

  speakers() {
    const box = h('div', { class: 'custom box' });
    box.appendChild(h('h3', { text: '초록집 자동 만들기 (A4 인쇄·PDF 저장용)' }));
    box.appendChild(h('p', { class: 'f-help', text: '입력된 프로그램 순서와 연사 제목·초록(수식 $...$ 포함)으로 표지·시간표·초록 본문이 담긴 A4 초록집을 바로 만듭니다. 새 창에서 열기를 누른 뒤 인쇄(Ctrl+P / Cmd+P) → "PDF로 저장"한 파일을 위 "홈페이지에 올릴 초록집 PDF" 칸에 올리면 프로그램 탭 상단에 연결됩니다.' }));
    const defLang = state.data.lang_default === 'en' ? 'en' : 'ko';
    const lang = selectEl([['ko', '한국어판'], ['en', 'English']], defLang);
    const out = h('div', { class: 'book-out' });
    let bookHtml = '';
    const makeBtn = h('button', {
      type: 'button', class: 'btn', text: '초록집 미리보기 만들기',
      onclick: async () => {
        if (!E.isReady()) return toast('파이썬 엔진이 아직 준비되지 않았습니다.');
        makeBtn.disabled = true;
        try {
          const r = await E.callJson('abstract_book', JSON.stringify(state.data), lang.value);
          bookHtml = r.html;
          out.innerHTML = '';
          const fr = h('iframe', { class: 'book-frame', title: '초록집 미리보기', sandbox: 'allow-scripts' });
          fr.srcdoc = bookHtml;
          out.append(
            h('div', { class: 'f-help', text: `총 강연 ${r.info.talks}건 · 언어 ${r.lang === 'en' ? 'English' : '한국어'}` + (r.info.has_math ? ' · 수식(KaTeX) 포함' : '') }),
            r.info.missing_abstracts ? h('div', { class: 'msg warn', text: `초록이 비어 있는 연사 ${r.info.missing_abstracts}명 — 초록집에는 "추후 공지"로 표시됩니다.` }) : null,
            fr,
            h('div', { class: 'row' }, [
              h('button', { type: 'button', class: 'btn-sm', text: '새 창에서 열기 (인쇄·PDF 저장)', onclick: () => window.open(URL.createObjectURL(new Blob([bookHtml], { type: 'text/html' })), '_blank', 'noopener') }),
              h('button', { type: 'button', class: 'btn-sm ghost', text: 'HTML 파일로 받기', onclick: () => save(bookHtml, `${state.data.slug || 'site'}-abstract-book-${r.lang}.html`, 'text/html') }),
            ]),
          );
        } catch (e) {
          toast('초록집을 만들지 못했습니다: ' + e.message, 'bad');
        } finally {
          makeBtn.disabled = false;
        }
      },
    });
    box.append(h('div', { class: 'row' }, [h('label', {}, ['언어 ', lang]), makeBtn]), out);
    return box;
  },

  registration() {
    return renderSheetGuide({
      getRoot: () => state.data,
      onChanged: changed,
      makeScript: () => E.callJson('registration_code', JSON.stringify(state.data)),
      saveFile: save,
      onJump: jumpToPath,
      toast,
    });
  },

  poster() {
    const wrap = h('div', { class: 'custom' });
    const box = h('div', { class: 'custom box' });
    wrap.appendChild(box);
    box.appendChild(h('h3', { text: '포스터 만들기' }));
    box.appendChild(h('p', { class: 'f-help', text: '글은 모두 위에서 입력한 행사 정보에서 가져옵니다. 만든 뒤 "새 창에서 열기"를 누르고 Ctrl+P(Mac 은 Cmd+P) → 대상 "PDF로 저장", 여백 "없음", "배경 그래픽" 켜기로 저장하세요.' }));
    const p = state.data.poster || {};
    const sel = (opts, v) => { const s = h('select', { class: 'f-input f-short' }, opts.map(([a, b]) => h('option', { value: a, text: b }))); s.value = v; return s; };
    const lay = sel(POSTER_LAYOUTS, p.layout || 'auto');
    const size = sel(POSTER_SIZES, (p.size || 'A2').toUpperCase());
    const lang = sel([['both', '한국어 + 영어'], ['ko', '한국어'], ['en', 'English']], p.lang || 'both');
    const th = sel([['', '홈페이지와 같은 배색']].concat(state.themes.map((t) => [t.id, (t.name && t.name.ko) || t.id])), '');
    box.appendChild(h('div', { class: 'poster-controls' }, [h('label', {}, ['배치 ', lay]), h('label', {}, ['크기 ', size]), h('label', {}, ['언어 ', lang]), h('label', {}, ['배색 ', th])]));
    const draft = h('input', { type: 'checkbox', id: 'poster-draft' });
    draft.checked = state.posterDraft != null ? state.posterDraft : !!(state.check && state.check.errors.length);
    draft.addEventListener('change', () => { state.posterDraft = draft.checked; });
    box.appendChild(h('div', { class: 'row' }, [h('span', { class: 'chip' }, [draft, h('label', { for: 'poster-draft', text: '샘플(시안)로 만들기 — 빈 칸은 "미정"으로 두고, 모서리에 "시안" 표시' })])]));
    const out = h('div', { class: 'poster-out' });
    let html = '';
    let scrollAfter = false;
    const makeBtn = h('button', {
        type: 'button', class: 'btn', text: '포스터 만들기',
        onclick: async () => {
          try {
            makeBtn.disabled = true;
            const r = await E.callJson('poster', JSON.stringify(state.data), lay.value === 'auto' ? 'auto' : lay.value, size.value, lang.value, th.value, draft.checked);
            html = r.html;
            out.innerHTML = '';
            const fr = h('iframe', { class: 'poster-frame', title: '포스터 미리보기', sandbox: 'allow-scripts' });
            fr.srcdoc = html;
            out.append(
              h('div', { class: 'f-help', text: `배치 ${r.info.layout} · ${r.info.size} · ${r.info.lang}` + (r.info.qr ? ' · QR 코드 포함' : '') + (r.info.draft ? ' · 샘플(시안)' : '') }),
              ...r.info.warnings.map((w) => h('div', { class: 'msg warn', text: w })),
              fr,
              h('div', { class: 'row' }, [
                h('button', { type: 'button', class: 'btn-sm', text: '새 창에서 열기 (인쇄·PDF 저장)', onclick: () => window.open(URL.createObjectURL(new Blob([html], { type: 'text/html' })), '_blank', 'noopener') }),
                h('button', { type: 'button', class: 'btn-sm ghost', text: 'HTML 파일로 받기', onclick: () => save(html, `poster-${r.info.layout}-${r.info.size}-${r.info.lang}.html`, 'text/html') }),
              ]));
          } catch (e) {
            const m = String(e.message || e).replace(/\(또는 샘플 시안으로 만드세요: --draft\)/, '');
            toast('포스터를 만들지 못했습니다: ' + m + (/먼저 고치세요/.test(m) ? ' — 위의 "샘플(시안)로 만들기"를 켜면 빈 칸을 "미정"으로 두고 만들 수 있습니다.' : ''), 'bad');
          } finally {
            makeBtn.disabled = false;
            if (scrollAfter) { scrollAfter = false; box.scrollIntoView({ block: 'start' }); }
          }
        },
      });
    box.appendChild(h('div', { class: 'row' }, [
      makeBtn,
      h('button', {
        type: 'button', class: 'btn ghost', text: 'OpenDesign 앱용 묶음 받기 (ZIP)', title: '사실 브리프·QR·사진·이 행사 디자인 시스템·포스터 스킬·안내문 — OpenDesign 앱에서 포스터를 만들 때',
        onclick: async () => { try { const bytes = await E.call('opendesign_bundle', JSON.stringify(state.data), size.value, lang.value); save(new Blob([bytes], { type: 'application/zip' }), `${state.data.slug || 'site'}-opendesign.zip`, 'application/zip'); toast('OpenDesign 앱용 묶음을 받았습니다. 압축을 풀고 README.txt 의 순서대로 하세요.'); } catch (e) { toast('묶음을 만들지 못했습니다: ' + e.message, 'bad'); } },
      }),
    ]));
    box.appendChild(out);
    wrap.appendChild(aiPosterBox()); // AI 디자인 시안 (OpenDesign 방식)
    if (state.posterAuto) { state.posterAuto = false; scrollAfter = true; setTimeout(() => makeBtn.click(), 0); }
    return wrap;
  },

  export() {
    const box = h('div', { class: 'custom' });
    box.appendChild(checkResults());
    box.appendChild(renderExportSeparatedCards());
    box.appendChild(renderPrepChecklist({
      getRoot: () => state.data,
      onJump: jumpToPath,
      toast,
    }));
    return box;
  },

  deploy() {
    const box = h('div', { class: 'custom' });
    box.appendChild(renderDeployGuide({
      getRoot: () => state.data,
      onChanged: changed,
      downloadZip,
      downloadHandover,
      downloadOriginal,
      getZipAudit: () => state.lastZipAudit,
      refreshZipAudit: () => refreshZipAudit(false),
      toast,
    }));
    box.appendChild(renderPrepChecklist({
      getRoot: () => state.data,
      onJump: jumpToPath,
      toast,
    }));
    return box;
  },

  json() {
    const box = h('div', { class: 'custom' });
    box.appendChild(h('p', { class: 'f-help', text: '양식에 없는 항목도 여기서 고칠 수 있습니다. 고친 뒤 "적용"을 누르세요. 쉼표·따옴표가 하나만 틀려도 적용되지 않습니다.' }));
    const ta = h('textarea', { class: 'code', rows: 28, spellcheck: 'false' });
    ta.value = JSON.stringify(state.data, null, 2);
    const msg = h('div', { class: 'msg' });
    box.append(ta, msg, h('div', { class: 'row' }, [
      h('button', { type: 'button', class: 'btn', text: '적용', onclick: () => { try { const d = JSON.parse(ta.value); setData(d, 'JSON 을 적용했습니다.'); } catch (e) { msg.className = 'msg bad'; msg.textContent = 'JSON 오류: ' + e.message; } } }),
      h('button', { type: 'button', class: 'btn ghost', text: '되돌리기', onclick: () => { ta.value = JSON.stringify(state.data, null, 2); msg.textContent = ''; } }),
    ]));
    return box;
  },
};

function wizStepForPath(p) {
  if (!p) return null;
  if (p === 'slug' || p === 'title' || p === 'subtitle' || p === 'host' || p === 'about' || p.startsWith('dates.') || p.startsWith('contact') || p.startsWith('committees')) return 'wiz-basic';
  if (/^venue\.(name|room|address|map_query|directions|routes)/.test(p)) return 'wiz-basic';
  if (/^registration\.(status|deadline|fee|form_url|note)$/.test(p)) return 'wiz-basic';
  if (p.startsWith('speakers') || p.startsWith('program')) return 'wiz-schedule';
  if (p === 'theme' || p === 'web_style' || p.startsWith('web_design') || p.startsWith('hero') || p === 'logo.src' || p === 'logo.alt') return 'wiz-theme';
  if (p.startsWith('published_poster') || p.startsWith('abstract_book') || p === 'site_url') return 'wiz-finish';
  return null;
}
function fullTabForPath(p) {
  if (!p) return 'basic';
  if (p.startsWith('program')) return 'program';
  if (p.startsWith('speakers') || p.startsWith('abstract_book')) return 'speakers';
  if (p.startsWith('committees') || p.startsWith('contact')) return 'people';
  if (p.startsWith('registration') || p.startsWith('participants')) return 'registration';
  if (p === 'theme' || p === 'web_style' || p.startsWith('web_design') || p.startsWith('hero') || p.startsWith('logo') || p === 'email_protection') return 'design';
  if (p.startsWith('notices') || p.startsWith('downloads') || p.startsWith('gallery') || p.startsWith('sponsors') || p === 'accommodation' || p.startsWith('footer')) return 'more';
  if (p.startsWith('poster') || p.startsWith('published_poster')) return 'poster';
  return 'basic';
}
export function jumpToPath(dotPath, langHint) {
  if (!dotPath) return;
  let nextMode = state.mode;
  let nextTab = state.mode === 'wizard' ? wizStepForPath(dotPath) : null;
  if (!nextTab) {
    nextMode = 'full';
    nextTab = fullTabForPath(dotPath);
  }
  const parts = dotPath.split('.');
  for (let i = 0; i < parts.length; i++) {
    if (/^\d+$/.test(parts[i])) state.openSet.add(parts.slice(0, i + 1).join('.'));
  }
  const modeSwitched = nextMode !== state.mode;
  state.mode = nextMode;
  state.tab = nextTab;
  try { localStorage.setItem(MODE_KEY, nextMode); } catch (e) { /* ignore */ }
  syncModeButtons();
  renderNav();
  renderTab();

  const panel = $('#panel');
  let targetEl = null;
  for (let len = parts.length; len >= 1 && !targetEl; len--) {
    const candidate = parts.slice(0, len).join('.');
    targetEl = panel.querySelector(`[data-path="${candidate}"]`);
  }
  if (targetEl) {
    let anc = targetEl;
    while (anc && anc !== panel) {
      if (anc.tagName === 'DETAILS') anc.open = true;
      anc = anc.parentElement;
    }
    targetEl.classList.add('field-flash');
    setTimeout(() => targetEl.classList.remove('field-flash'), 2400);
    if (targetEl.scrollIntoView) targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const biInputs = targetEl.querySelectorAll('.bi-col input.f-input, .bi-col textarea.f-input');
    const focusEl = (langHint === 'en' && biInputs[1]) ? biInputs[1] : targetEl.querySelector('input:not(.hidden-file), textarea, select, button.btn-sm, button.btn-add');
    if (focusEl && focusEl.focus) focusEl.focus({ preventScroll: true });
  }
  syncPreviewForPath(dotPath);
  if (modeSwitched) toast('해당 세부 항목 편집을 위해 전체 편집 탭을 열었습니다.');
}

function renderCheckRow(rawMsg, severity) {
  const info = explainCheckItem(rawMsg);
  const row = h('div', { class: `msg ${severity} check-item` }, [
    h('span', { class: 'check-txt', text: info.text }),
  ]);
  if (info.path) {
    row.appendChild(h('button', {
      type: 'button',
      class: 'btn-sm ghost jump-btn',
      text: '해당 입력칸으로 바로 이동 →',
      onclick: () => jumpToPath(info.path, info.lang),
    }));
  }
  return row;
}

function checkResults() {
  const box = h('div', { id: 'check-results', class: 'box' }, [h('h3', { text: '자동 점검 결과' })]);
  const c = state.check;
  if (!c) { box.appendChild(h('p', { class: 'f-help', text: E.isReady() ? '점검 중…' : '파이썬 엔진이 준비되면 자동으로 점검합니다.' })); return box; }
  const todo = Array.isArray(state.data._todo) ? state.data._todo : [];
  const warns = c.warnings.filter((w) => !todo.some((t) => w.includes(t)));
  box.appendChild(h('p', { class: c.errors.length ? 'sum bad' : 'sum ok', text: c.errors.length ? `필수 보완 항목 ${c.errors.length}건 — 아래 버튼을 눌러 바로 이동해 채우면 ZIP 파일을 만들 수 있습니다.` : `필수 항목 이상 없음 · 참고 확인 ${c.warnings.length}건` }));
  c.errors.forEach((e) => box.appendChild(renderCheckRow(e, 'bad')));
  if (c.missing && c.missing.length) {
    c.missing.forEach((assetRef) => {
      const owner = findAssetOwnerPath(assetRef, state.data);
      const row = h('div', { class: 'msg warn check-item' }, [
        h('span', { class: 'check-txt', text: `${owner.label ? owner.label + ' — ' : ''}올리지 않은 파일(${assetRef})이 있습니다. 해당 칸에서 "파일 올리기"를 눌러 파일을 넣어 주세요.` }),
      ]);
      if (owner.path) {
        row.appendChild(h('button', { type: 'button', class: 'btn-sm ghost jump-btn', text: '해당 입력칸으로 바로 이동 →', onclick: () => jumpToPath(owner.path) }));
      }
      box.appendChild(row);
    });
  }
  if (todo.length) {
    box.appendChild(h('h4', { text: '확인 필요 메모 (_todo) — 공개 홈페이지에는 노출되지 않습니다' }));
    box.appendChild(h('ul', { class: 'todo' }, todo.map((t) => h('li', { text: t }))));
  }
  if (warns.length) {
    box.appendChild(h('h4', { text: '참고 및 권장 사항 (비워 두어도 제작 가능)' }));
    warns.forEach((w) => box.appendChild(renderCheckRow(w, 'warn')));
  }
  box.appendChild(h('button', { type: 'button', class: 'btn-sm ghost', text: '다시 점검하기', onclick: refreshCheck }));
  return box;
}

// ---------------------------------------------------------------- AI 로 채우기
function aiPanel() {
  const s = AI.loadSettings();
  const box = h('div', { class: 'box ai' });
  box.appendChild(h('h3', { text: '자료에서 자동으로 채우기 (AI, 선택)' }));
  box.appendChild(h('p', { class: 'f-help', text: '공문·포스터(PDF·그림)·한글(HWPX)·워드 파일을 올리면 AI 가 읽어 칸을 채웁니다. 본인의 API 키가 필요하고, 사용료는 키 주인 계정에서 나갑니다. 올린 자료는 고른 AI 서비스로 전송되므로 참가자 명단 같은 개인정보 파일은 올리지 마세요.' }));
  box.appendChild(h('div', { class: 'key-warn', role: 'note' }, [
    h('b', { class: 'ico-line' }, [h('span', { html: ICON_ALERT }), 'API 키 안내 — 꼭 읽어 주세요']),
    h('ul', {}, [
      h('li', {}, [h('b', { text: '이 웹 도구에 쓸 키는 따로 새로 발급받으세요.' }), ' 평소 쓰는 키를 넣지 마세요. 그래야 유출이 의심될 때 발급한 곳(팩트챗·OpenAI 관리 화면)에서 그 키만 바로 삭제할 수 있습니다.']),
      h('li', {}, [h('b', { text: 'API 키의 관리와 사용 책임은 사용자 본인에게 있습니다.' }), ' 키가 새면 다른 사람이 키 주인의 크레딧(사용료)을 쓸 수 있으니 각별히 유의하세요.']),
      h('li', { text: '기본으로 키는 이 화면에만 있고 어디에도 저장되지 않습니다(새로고침하면 다시 입력). 고른 AI 서비스 주소 외의 곳으로는 보내지 않습니다.' }),
      h('li', {}, [h('b', { text: '발급받은 키는 따로 안전하게 보관하세요.' }), ' 발급 화면에서 키 전체는 한 번만 보이고, 이 도구는 키를 저장하지 않습니다. 쓸 때마다 보관한 곳에서 꺼내 붙여 넣습니다.']),
      h('li', { text: '공용 PC 에서는 "키 기억"을 켜지 말고, 다 쓰면 "키 지우기"를 누르세요. 다 쓴 키는 발급한 곳에서 삭제해 두는 것이 가장 안전합니다.' }),
    ]),
  ]));
  box.appendChild(keyGuide());
  const groups = [...new Set(Object.values(AI.PROVIDERS).map((p) => p.group))];
  const prov = h('select', { class: 'f-input' }, groups.map((g) => h('optgroup', { label: g }, Object.entries(AI.PROVIDERS).filter(([, p]) => p.group === g).map(([k, p]) => h('option', { value: k, text: p.name })))));
  prov.value = s.provider;
  const base = h('input', { class: 'f-input', type: 'text', value: s.base, id: 'ai-base', spellcheck: 'false' });
  const key = h('input', { class: 'f-input', type: 'password', value: s.key, autocomplete: 'off', spellcheck: 'false', placeholder: 'API 키 (가려져 보입니다)', id: 'ai-key', 'aria-describedby': 'ai-key-shape' });
  const shape = h('div', { class: 'f-help key-shape', id: 'ai-key-shape' });
  let hideTimer = null;
  const showBtn = h('button', { type: 'button', class: 'btn-sm ghost', text: '보기', 'aria-pressed': 'false', title: '오탈자 확인용으로 키를 잠깐 보여 줍니다(15초 뒤 다시 가려짐)' });
  const setShown = (on) => {
    key.type = on ? 'text' : 'password';
    showBtn.textContent = on ? '숨기기' : '보기';
    showBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    clearTimeout(hideTimer);
    if (on) hideTimer = setTimeout(() => setShown(false), 15000);
  };
  showBtn.addEventListener('click', () => setShown(key.type === 'password'));
  const updShape = () => { const r = AI.keyShape(key.value); shape.textContent = r.text; shape.className = 'f-help key-shape ' + (r.ok ? 'ok' : 'bad'); };
  key.addEventListener('input', updShape);
  updShape();
  const remember = h('input', { type: 'checkbox', id: 'ai-remember' }); remember.checked = s.remember;
  const model = h('input', { class: 'f-input', type: 'text', value: s.model, list: 'ai-models' });
  const models = h('datalist', { id: 'ai-models' });
  const keyHelp = h('div', { class: 'f-help' }); const modelHelp = h('div', { class: 'f-help' });
  const sync = () => { const p = AI.PROVIDERS[prov.value]; keyHelp.textContent = p.keyHelp; modelHelp.textContent = p.modelHelp + ' 지금 선택: ' + (AI.canSendImages({ ...s, provider: prov.value, model: model.value }) ? '그림까지 읽음' : '글자만 읽음'); };
  const persist = () => { Object.assign(s, { provider: prov.value, base: base.value.trim(), key: key.value.trim(), model: model.value.trim(), remember: remember.checked }); AI.saveSettings(s); sync(); };
  prov.addEventListener('change', () => { const p = AI.PROVIDERS[prov.value]; base.value = p.base; model.value = p.model; persist(); });
  [base, key, model].forEach((el) => el.addEventListener('change', persist));
  key.addEventListener('input', () => { s.key = key.value.trim(); AI.saveSettings(s); });
  model.addEventListener('input', sync);
  remember.addEventListener('change', () => {
    if (remember.checked && !confirm('키를 이 브라우저에 기억할까요?\n\n· 이 도구는 songh2.github.io 주소에 있어, 같은 주소의 다른 페이지도 저장된 키를 읽을 수 있습니다.\n· 이 컴퓨터를 쓰는 다른 사람도 키를 쓸 수 있습니다.\n· 공용 PC 에서는 켜지 마세요. 개인 PC 라도 다 쓰면 "키 지우기"를 누르세요.\n\n권장하지 않습니다. 그래도 켜려면 [확인]을 누르세요.')) { remember.checked = false; }
    persist();
    if (remember.checked) toast('키를 이 브라우저에 기억합니다. 다 쓰면 "키 지우기"를 누르세요.');
  });
  sync();
  const files = h('input', { type: 'file', multiple: true, accept: '.pdf,.png,.jpg,.jpeg,.webp,.gif,.hwpx,.docx,.txt,.md', class: 'f-input' });
  const extra = h('textarea', { class: 'f-input', rows: 2, placeholder: '추가 요청 (선택) 예: 테마는 자연과학대학으로, 참석 구분은 3일/2일/1일차/2일차' });
  const mode = h('select', { class: 'f-input f-short' }, [h('option', { value: 'replace', text: '자료 내용으로 새로 채우기' }), h('option', { value: 'fill', text: '지금 비어 있는 칸만 채우기' })]);
  const status = h('div', { class: 'ai-status' });
  const result = h('div', { class: 'ai-result' });
  box.append(
    h('div', { class: 'grid2' }, [
      h('label', { class: 'f-label' }, ['AI 서비스', prov]),
      h('label', { class: 'f-label' }, ['주소', base]),
      h('div', { class: 'f-label' }, [h('label', { for: 'ai-key', text: 'API 키' }), h('div', { class: 'key-row' }, [key, showBtn]), shape, keyHelp]),
      h('label', { class: 'f-label' }, ['모델', model, models, modelHelp]),
    ]),
    h('div', { class: 'row' }, [
      h('span', { class: 'chip' }, [remember, h('label', { for: 'ai-remember', text: '이 브라우저에 키 기억 (권장하지 않음)' })]),
      h('button', { type: 'button', class: 'btn-sm ghost', text: '이 브라우저/PC에서 키 삭제', onclick: () => { AI.forgetKey(); key.value = ''; remember.checked = false; persist(); updShape(); setShown(false); toast('이 브라우저 메모리·저장소에서 키를 삭제했습니다. 포털의 키 자체는 살아 있으니 필요 시 옆의 포털 해지 안내를 확인하세요.'); } }),
      h('button', { type: 'button', class: 'btn-sm ghost', text: '포털에서 키 영구 해지 안내', onclick: () => alert(AI.revokeGuidance(prov.value)) }),
      h('button', { type: 'button', class: 'btn-sm ghost', text: '모델 목록 불러오기', onclick: async () => { persist(); if (!guardBase(s)) return; try { const ms = await AI.listModels(s); models.innerHTML = ''; ms.forEach((m) => models.appendChild(h('option', { value: m.id }))); toast(`모델 ${ms.length}개를 불러왔습니다. 모델 칸을 누르면 고를 수 있습니다.`); } catch (e) { toast(e.message, 'bad'); } } }),
    ]),
    (() => {
      const ledgerBox = h('div', { class: 'msg', style: 'background:#f8fafc;border:1px solid #cbd5e1;color:#0f172a' });
      const paintLedger = () => {
        const lg = AI.loadLedger();
        ledgerBox.innerHTML = '';
        const redactCb = h('input', { type: 'checkbox', id: 'ai-redact-pii' });
        redactCb.checked = s.redactPii !== false;
        redactCb.addEventListener('change', () => { s.redactPii = redactCb.checked; AI.saveSettings(s); });
        const perIn = h('input', { type: 'number', min: '1', max: '500', class: 'f-input f-short', style: 'width:80px', value: String(s.perCallLimit || 15) });
        const sesIn = h('input', { type: 'number', min: '1', max: '2000', class: 'f-input f-short', style: 'width:90px', value: String(s.sessionLimit || 120) });
        perIn.addEventListener('change', () => { s.perCallLimit = Number(perIn.value) || 15; AI.saveSettings(s); });
        sesIn.addEventListener('change', () => { s.sessionLimit = Number(sesIn.value) || 120; AI.saveSettings(s); });
        ledgerBox.append(
          h('div', { style: 'display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center' }, [
            h('b', { text: `이 앱의 로컬 안전 예산 (포털 전체 잔액과 별도): 누적 ${lg.spentCredits} / ${s.sessionLimit || 120} cr` }),
            h('div', { class: 'row' }, [
              h('label', { style: 'font-size:0.84rem' }, ['1회 상한(cr) ', perIn]),
              h('label', { style: 'font-size:0.84rem' }, ['작업 총예산(cr) ', sesIn]),
              h('button', { type: 'button', class: 'mini', text: '누적 원장 초기화', onclick: () => { if (confirm('로컬 누적 크레딧 기록을 0으로 초기화할까요?')) { AI.resetLedger(); paintLedger(); } } }),
            ]),
          ]),
          h('div', { style: 'margin-top:6px' }, [
            h('span', { class: 'chip' }, [redactCb, h('label', { for: 'ai-redact-pii', text: '발신 전 이메일·휴대전화·비공개 메모(_todo) 자동 마스킹 (권장)' })]),
          ]),
        );
        if (lg.pendingSettlement) {
          ledgerBox.appendChild(h('div', { class: 'msg bad', style: 'margin-top:8px' }, [
            h('b', { text: `[정산 미확인 잠금] ${lg.pendingSettlement.reason} (예약 ${lg.pendingSettlement.reserved} cr)` }),
            h('div', { style: 'font-size:0.84rem;margin:4px 0', text: '자동 재시도로 인한 이중 과금을 막기 위해 유료 호출이 일시 잠겼습니다. 팩트챗/OpenAI 포털 사용 내역에서 실제 차감 여부를 먼저 확인하세요.' }),
            h('div', { class: 'row' }, [
              h('button', { type: 'button', class: 'btn-sm', text: '포털에서 차감 확인됨 · 잠금 해제', onclick: () => { AI.clearPendingSettlement(false); paintLedger(); toast('정산 미확인 잠금을 해제했습니다(예약분 유지).'); } }),
              h('button', { type: 'button', class: 'btn-sm ghost', text: '포털 미차감 확인 · 예약분 취소 후 해제', onclick: () => { AI.clearPendingSettlement(true); paintLedger(); toast('예약 크레딧을 되돌리고 잠금을 해제했습니다.'); } }),
            ]),
          ]));
        }
      };
      state._paintAiLedger = paintLedger;
      paintLedger();
      return ledgerBox;
    })(),
    h('label', { class: 'f-label' }, ['자료 파일 (여러 개 가능 · HWPX/DOCX/TXT/포스터 이미지)', files]),
    h('label', { class: 'f-label' }, ['추가 요청', extra]),
    h('div', { class: 'row' }, [mode, h('button', {
      type: 'button', class: 'btn', text: '자료에서 채우기',
      onclick: async (ev) => {
        persist();
        if (!files.files.length) return toast('자료 파일을 골라 주세요.');
        if (!guardBase(s)) return;
        const btn = ev.currentTarget; btn.disabled = true; result.innerHTML = '';
        const t0 = Date.now();
        try {
          await E.start();
          const { parts, notes } = await AI.readFiles(files.files, (m) => { status.textContent = m; });
          status.textContent = 'AI 에 보내는 중… (보통 1~3분)';
          const [schema, skeleton] = await Promise.all([fetch('references/schema.md').then((r) => r.text()), fetch('template/conference.skeleton.json').then((r) => r.text())]);
          const sys = AI.systemPrompt({ schema, skeleton, themes: state.themes, today: today() });
          const r = await AI.extract(s, sys, parts, extra.value);
          const got = AI.parseJson(r.text);
          const merged = AI.merge(state.data, got, mode.value);
          const secs = Math.round((Date.now() - t0) / 1000);
          status.textContent = `완료 (${secs}초)` + usageText(r.usage);
          if (state._paintAiLedger) state._paintAiLedger();
          const extraNotes = notes.slice();
          if (r.redaction && r.redaction.total) extraNotes.push(`외부 전송 전 개인정보 마스킹 완료: 이메일 ${r.redaction.emails}건 · 전화번호 ${r.redaction.phones}건 · 내부메모 ${r.redaction.todos}건 제외`);
          if (r.dropped) extraNotes.push(`이 모델이 그림을 읽지 못해 그림 ${r.dropped}개를 보내지 않았습니다.`);
          showAiResult(result, merged, got, extraNotes, mode.value);
        } catch (e) { if (state._paintAiLedger) state._paintAiLedger(); status.textContent = ''; result.appendChild(h('div', { class: 'msg bad', text: e.message })); }
        finally { btn.disabled = false; }
      },
    })]),
    status, result,
  );
  return box;
}
// API 키 발급·보관 안내 (2026-10-27 공식 문서로 확인한 내용만; 확인 못 한 것은 그렇다고 적는다)
// 서울대 구성원 → 팩트챗 키, 개인적으로 쓰는 LLM 서비스 → 그 서비스의 키 로 나눠 안내한다.
function keyGuide() {
  const a = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', text });
  const li = (...c) => h('li', {}, c);
  const b = (t) => h('b', { text: t });
  return h('details', { class: 'key-guide' }, [
    h('summary', {}, [h('span', { class: 'ico-line' }, [h('span', { html: ICON_KEY }), '어떤 키를 쓰나요? · 발급·보관 방법 — 처음이면 펼쳐 보세요'])]),
    h('div', { class: 'key-who' }, [
      h('div', {}, [b('서울대 구성원'), ' → 학교가 제공하는 ', b('팩트챗'), ' 에서 키를 발급받아 씁니다. AI 서비스는 "팩트챗 (서울대 구성원)".']),
      h('div', {}, [b('개인적으로 쓰는 LLM 서비스가 있는 분'), ' → 그 서비스에서 받은 키를 넣습니다. AI 서비스는 "OpenAI (개인 계정)" 또는 "직접 입력". 사용료는 본인 부담입니다.']),
    ]),
    h('div', { class: 'grid2' }, [
      h('section', {}, [
        h('h4', { text: '① 서울대 구성원: 팩트챗 키 발급' }),
        h('ol', {}, [
          li('학교가 제공하는 팩트챗 웹사이트에 로그인합니다.'),
          li('화면 왼쪽 아래의 ', b('API Gateway'), ' 버튼을 누릅니다.'),
          li(b('API 키 생성'), ' 버튼을 눌러 키를 만듭니다. 이름을 붙일 수 있으면 "conference-site 웹도구"처럼 용도를 적습니다.'),
          li('만들어진 키를 ', b('바로 복사해 따로 보관'), '합니다. 생성된 키는 다시 조회할 수 없습니다.'),
          li('이 화면의 AI 서비스를 "팩트챗 (서울대 구성원)"으로 두고 키를 붙여 넣은 뒤 ', b('모델 목록 불러오기'), ' 로 확인합니다. 주소는 자동으로 ', h('code', { text: 'https://api.baze.co/v1/gateway' }), ' 가 들어갑니다.'),
        ]),
        h('p', { class: 'f-help', text: '사용료는 키를 만든 계정의 크레딧에서 차감됩니다. 키 삭제(해지)는 같은 API Gateway 화면에서 언제든 할 수 있고, 해지는 되돌릴 수 없습니다. 노출되었다면 즉시 해지하고 새 키를 발급받으세요.' }),
        h('p', { class: 'f-help', text: '학교 ChatGPT Edu 에서는 API 키 발급 안내를 찾지 못했습니다. 서울대 구성원은 팩트챗 키를 쓰세요.' }),
        h('p', { class: 'src' }, ['출처: 서울대 팩트챗 개발자 문서 ', a('https://docs.factchat.kr/docs/snu/api-gateway/getting-started/overview', '개요'), ' · ', a('https://docs.factchat.kr/docs/snu/api-gateway/getting-started/authentication', '인증(API 키)'), ' (2026-10-27 확인. 문서에는 로그인할 사이트가 "서울대학교 웹사이트"로만 적혀 있음)']),
      ]),
      h('section', {}, [
        h('h4', { text: '② 개인 LLM 서비스: 예) OpenAI 키 발급' }),
        h('ol', {}, [
          li(a('https://platform.openai.com/', 'platform.openai.com'), ' (개발자 플랫폼)에 로그인합니다. 계정이 없으면 가입합니다.'),
          li('API 사용료는 개발자 플랫폼의 ', a('https://platform.openai.com/account/billing/overview', '결제(Billing)'), ' 화면에서 충전한 크레딧으로 냅니다(본인 부담).'),
          li('(권장) 이 도구용 프로젝트를 따로 두고, 프로젝트의 ', b('Limits'), ' 에서 ', b('Set Budget'), ' 으로 월 사용 한도를 정합니다. 알림만으로는 사용이 멈추지 않습니다.'),
          li(a('https://platform.openai.com/api-keys', 'API keys'), ' 화면에서 ', b('Create new secret key'), ' → 이름(예: conference-site 웹도구)을 적고 만듭니다. 만료일을 고를 수 있으면 짧게 정합니다.'),
          li('나온 키를 ', b('바로 복사해 따로 보관'), '합니다. 전체 키는 만들 때 한 번만 보여 줍니다.'),
          li('이 화면의 AI 서비스를 "OpenAI (개인 계정)"로 바꾸고 키를 붙여 넣습니다.'),
        ]),
        h('p', { class: 'f-help', text: '키 삭제는 API keys 화면의 휴지통 아이콘, 사용 내역은 Usage 화면에서 봅니다. 그 밖의 서비스는 "직접 입력"을 고르고 그 서비스 개발자 문서의 OpenAI 호환 주소·키·모델 이름을 넣습니다(공식 주소가 아니면 보내기 전에 한 번 더 묻습니다).' }),
        h('p', { class: 'src' }, ['출처: OpenAI 도움말 ', a('https://help.openai.com/en/articles/4936850-where-do-i-find-my-openai-api-key', 'API 키 찾기'), ' · ', a('https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety', 'API 키 안전 수칙'), ' · ', a('https://developers.openai.com/api/docs/quickstart', '개발자 빠른 시작'), ' (2026-10-27 확인. 버튼 이름은 화면 개편으로 바뀔 수 있음)']),
      ]),
    ]),
    h('section', { class: 'key-keep' }, [
      h('h4', { text: '발급받은 키는 따로 보관하세요' }),
      h('ul', {}, [
        li('팩트챗·OpenAI 모두 키 전체를 ', b('만들 때 한 번만'), ' 보여 줍니다. 발급 창을 닫기 전에 복사해 두세요.'),
        li('이 웹 도구는 키를 저장하지 않으므로(새로고침하면 사라짐), 쓸 때마다 보관한 곳에서 꺼내 붙여 넣습니다.'),
        li(b('보관 장소'), ': 비밀번호 관리자 프로그램의 보안 메모(예: Bitwarden, 1Password)가 가장 좋습니다. 어렵다면 개인 PC 안의 암호를 건 파일에 둡니다. 키 이름·만든 날·어디에 썼는지를 함께 적어 두면 관리하기 쉽습니다.'),
        li(b('두면 안 되는 곳'), ': 행사 정보 입력 칸·conference.json·GitHub 저장소, 학과 공유 폴더, 이메일·메신저(나에게 보내기 포함), 화면 캡처, 모니터에 붙인 메모지.'),
        li(b('잃어버리면'), ': 다시 볼 수 없으니 발급한 곳에서 그 키를 삭제하고 새로 발급합니다.'),
      ]),
    ]),
  ]);
}
function usageText(u) {
  if (!u) return '';
  const n = (x) => (typeof x === 'number' ? x.toLocaleString('ko-KR') : null);
  const inp = n(u.input_tokens ?? u.prompt_tokens);
  const out = n(u.output_tokens ?? u.completion_tokens);
  if (inp || out) return ` · 사용량: 입력 ${inp || '?'} · 출력 ${out || '?'} 토큰`;
  return u.total_tokens ? ` · 사용량: ${n(u.total_tokens)} 토큰` : '';
}
// (나) 보내기 전 주소 확인: https 가 아니면 막고, 공식 주소가 아니면 한 번 더 묻는다
function guardBase(s) {
  const st = AI.baseStatus(s.base);
  if (!st.ok) { toast(st.reason, 'bad'); return false; }
  if (!st.official) {
    return confirm(`공식 주소가 아닙니다: ${st.host}\n\n이 주소로 API 키와 자료가 전송됩니다. 직접 확인한 믿을 수 있는 주소일 때만 [확인]을 누르세요.\n(공식 주소: ${AI.OFFICIAL_HOSTS.join(', ')})`);
  }
  return true;
}
function renderExportSeparatedCards() {
  const audit = state.lastZipAudit;
  if (!audit && E.isReady() && !state.zipAuditLoading && state.check && !state.check.errors.length) {
    setTimeout(() => refreshZipAudit(true), 0);
  }
  return h('div', { class: 'export-cards', id: 'export-cards-box' }, [
    h('div', { class: 'box' }, [
      h('h3', { text: '① 홈페이지 게시용 ZIP (공개 GitHub 저장소 업로드 전용)' }),
      h('p', { text: 'index.html, 공개용 conference.json(이메일 난독화 · 내부 메모 제외), .nojekyll, 허용된 assets 파일만 담깁니다. 파일 이름만으로 안전을 확정하지 말고 아래 실제 포함 파일 목록을 먼저 확인하세요.' }),
      audit ? h('div', { class: 'msg ' + (audit.ok ? 'ok-box' : 'bad'), style: 'margin-bottom:12px' }, [
        h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [
          h('b', { text: audit.ok ? `내려받기 전 실제 포함 파일 ${audit.file_count}개 (${(audit.total_bytes / 1024).toFixed(1)} KB)` : '공개 배포 사전 점검 보류' }),
          h('button', { type: 'button', class: 'mini', text: '목록 새로고침', onclick: () => refreshZipAudit(false) }),
        ]),
        ...(audit.errors || []).map((err) => h('div', { style: 'margin-top:4px;font-weight:600', text: '• ' + err })),
        h('ul', { class: 'zip-file-list' }, (audit.files || []).map((f) => h('li', {}, [
          h('code', { text: f.path }),
          h('span', { class: 'muted', text: ` ${(f.bytes / 1024).toFixed(1)} KB` }),
        ]))),
      ]) : h('div', { class: 'row', style: 'margin-bottom:10px' }, [
        h('button', { type: 'button', class: 'btn-sm ghost', text: '내려받기 전 실제 ZIP 파일 목록 확인', onclick: () => refreshZipAudit(false) }),
      ]),
      h('div', { class: 'row' }, [
        h('button', { type: 'button', class: 'btn', text: '홈페이지 게시용 ZIP 받기', onclick: downloadZip }),
        h('a', { class: 'btn-sm ghost', href: 'docs/manual-github-pages.html', target: '_blank', rel: 'noopener', text: 'GitHub Pages 운영 매뉴얼 ↗' }),
      ]),
    ]),
    h('div', { class: 'box', style: 'border-color:#f59e0b' }, [
      h('h3', { text: '② 내부 인수인계용 패키지 · 원본 저장 (공개 저장소 업로드 금지)' }),
      h('p', { text: '수정에 쓸 내부 원본(internal/conference.json), 사진·초상권 권리 대장(ASSET_RIGHTS.json), 인수인계서(HANDOVER.md)가 들어 있습니다. 담당자만 접근할 수 있는 내부원본 폴더에 따로 보관하세요.' }),
      h('div', { class: 'row' }, [
        h('button', { type: 'button', class: 'btn ghost', text: '내부 인수인계용 패키지(ZIP) 받기', onclick: downloadHandover }),
        h('button', { type: 'button', class: 'btn-sm ghost', text: '원본 저장 (JSON만)', onclick: downloadOriginal }),
      ]),
    ]),
  ]);
}

function showAiResult(box, _merged, got, notes, applyMode = 'replace') {
  const cands = AI.summarizeCandidateDiff(state.data, got);
  const selected = new Set(cands.map((c) => c.key));
  const todo = Array.isArray(got._todo) ? got._todo : [];
  const listWrap = h('div', { style: 'display:grid;gap:8px;margin:10px 0' });
  cands.forEach((c) => {
    const cb = h('input', { type: 'checkbox', checked: true });
    cb.checked = true;
    cb.addEventListener('change', () => { if (cb.checked) selected.add(c.key); else selected.delete(c.key); });
    listWrap.appendChild(h('label', { style: 'display:flex;gap:8px;align-items:flex-start;padding:8px 10px;background:#fff;border:1px solid #cbd5e1;border-radius:6px;cursor:pointer' }, [
      cb,
      h('div', {}, [
        h('div', { style: 'font-weight:700;font-size:0.9rem' }, [
          c.label,
          h('span', { class: 'badge warn', style: 'margin-left:6px', text: c.hadExisting ? '검토 대기 · 기존값 있음' : '검토 대기 · 신규' }),
        ]),
        h('div', { style: 'font-size:0.84rem;color:#475569', text: c.preview }),
      ]),
    ]));
  });
  box.append(
    h('div', { class: 'box ok-box' }, [
      h('h4', { text: 'AI 추출 후보 검토 (선택한 항목만 반영 · 기존 데이터 보호)' }),
      got._partialRecovery ? h('div', { class: 'msg warn', text: 'AI 응답 일부가 잘려 유효하게 복구된 항목만 후보로 표시했습니다. 체크하지 않은 기존 입력값은 그대로 보존됩니다.' }) : null,
      cands.length ? listWrap : h('p', { class: 'f-help', text: '새로 추출된 유효 항목이 없습니다.' }),
      todo.length ? h('div', {}, [h('b', { text: `확인 필요 메모 ${todo.length}건` }), h('ul', { class: 'todo' }, todo.map((t) => h('li', { text: t })))]) : null,
      ...notes.map((n) => h('div', { class: 'msg warn', text: n })),
      h('p', { class: 'f-help', text: '체크한 항목만 현재 문서에 반영하며, 체크를 해제한 항목은 기존 입력값을 절대 덮어쓰지 않습니다.' }),
      h('div', { class: 'row' }, [
        h('button', {
          type: 'button', class: 'btn', text: '선택한 후보 항목만 반영하기',
          onclick: () => {
            if (!selected.size) return toast('반영할 항목을 하나 이상 선택해 주세요.', 'bad');
            const next = AI.mergeSelectedCandidates(state.data, got, Array.from(selected), applyMode);
            setData(next, `선택한 ${selected.size}개 그룹의 AI 추출 후보를 반영했습니다. 원문과 한 줄씩 대조해 주세요.`);
          },
        }),
        h('button', { type: 'button', class: 'btn ghost', text: '반영 안 함 (버리기)', onclick: () => { box.innerHTML = ''; } }),
      ]),
    ].filter(Boolean)),
  );
}

// ---------------------------------------------------------------- 알림
function toast(msg, kind) {
  const t = h('div', { class: 'toast ' + (kind || ''), role: 'status', text: msg });
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), kind === 'bad' ? 9000 : 5000);
}
