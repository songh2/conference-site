// conference-site 웹 도구 — 화면 연결
import { TABS, WIZARD_STEPS, WIZARD_BASIC_FIELDS, WIZARD_SCHEDULE_FIELDS, LEGACY_WIZARD_STEP_ALIASES, WEB_STYLES, NEW_WEB_STYLES, LEGACY_WEB_SAMPLE_IDS, POSTER_LAYOUTS, POSTER_SIZES } from './fields.js';
import { renderFields, getPath, setPath, makeAutoSlug, makeAutoSpeakerId, h } from './form.js';
import { renderPasteHelper, explainCheckItem, findAssetOwnerPath } from './paste.js';
import { renderPrepChecklist, renderSheetGuide, renderDeployGuide } from './guide.js';
import {
  EVENT_TYPES_7, EVENT_TYPE_GROUPS_3, OVERALL_DESIGNS_3, RECOMMENDED_DESIGN_BY_EVENT_TYPE,
  getSampleScheduleSummaryForType, EVENT_TYPE_BY_ID, isUserManuscriptBlank,
  detectManuscriptConflicts, resolveEditorialFromModifiers, buildEffectivePreviewData,
} from './event_types.js';
import { PRESET_HTML_CACHE } from './presets_cache.js';
import { resolveFieldGuide, STUDIO_CONTROL_GUIDES } from './field_guides.js';
import { renderHeroMediaSelectorPanel, refreshGalleryRuntimeState, applyDefaultSamplePhotoIfBlankNewEvent, heroUiState } from './hero_studio.js';
import {
  renderReadinessPanel, refreshFactchatSessionStatus, openReadinessCard,
  renderReadinessReturnChip, readinessUiState, loadOrgReadiness,
} from './readiness_panel.js';
import {
  renderGithubOpsStudio, getIsolatedDeployRecord, resolveEffectiveDeployState, DEPLOY_VERIFY_STATES, githubOpsUiState,
} from './github_ops.js';
import {
  projectUiState, ensureProjectId, mintProjectId, saveProjectToVault, refreshRecentProjectsList,
  loadProjectWithAssetsFromVault, migrateSingleDraftOnBoot, executeAtomicProjectSwitch,
  importProjectFromFileAtomically, renderEntryModeHeader, renderExistingSiteOpenPanel, renderReeditHubPanel, refreshReeditToolbarLive,
} from './project_manager.js';

const ICON_ALERT = '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>';
const ICON_KEY = '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3m-3 3 3 3m-5.5-.5 2.5 2.5"/></svg>';
import * as E from './engine.js';
import * as AI from './ai.js';
import * as D from './design.js';

const DRAFT_KEY = 'conf-builder:draft';
const STUDIO_META_KEY = 'conf-builder:studio-meta';
const REPO = 'https://github.com/songh2/conference-site';
const MODE_KEY = 'conf-builder:mode';
const SPLIT_KEY = 'conf-builder:split';
const PC_DESIGN_WIDTH = 1280;
const TAB_SESSION_ID = 'tab-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
const ICON_CHECK_ORB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

const state = {
  data: null, mode: 'wizard', tab: 'wiz-type', previewHash: '#home',
  openSet: new Set(), themes: [], check: null, savedAt: null, draftRev: 0,
  externalConflict: false, aiResult: null, device: 'pc', split: 'even', navFilter: '',
  autoRecommend: false, recInfo: null, designUndo: null,
  undoStack: [], redoStack: [], savedCheckpoint: null, comparingBefore: false,
  previewSeq: 0, changeSeq: 0, renderedSeq: 0, miniSeq: 0,
  isComposing: false, previewCoalesceTimer: null, userScrolledPreview: false, iframeObserved: { scrollY: 0, lang: 'ko', activeDay: '', openIds: [], h1: '', coverClass: '', hasCoverImg: false, heroNaturalWidth: 0, heroCaption: '', fastPhotoAckToken: 0, fastPhotoAckId: '' },
  previewLang: 'ko', previewBuildMode: 'draft', fullscreenPreview: false, pinTopPreview: false,
  publicClearanceNotes: [], liveSampleCache: new Map(), lastPerfLog: [],
  studio: {
    eventType: 'solo-single',
    modifiers: { speaker_scale: 'solo', day_scale: 'single-talk', small_scale: false, international: false },
    previewSampleMode: 'sample',
    showQuickDrawer: false,
    hadExistingDraftOnBoot: false,
    overallDesignPicked: false,
  },
  lastZipAudit: null, zipAuditLoading: false, lastPublicBuildVersion: '',
  baselinePublicAssets: [], showImageFinder: false, commonsResults: null, commonsLoading: false,
};
// Expose read-only diagnostics hook for automated browser verification in Phase 5
window.__confStudioDiag = () => ({
  changeSeq: state.changeSeq,
  renderedSeq: state.renderedSeq,
  eventType: state.studio.eventType,
  modifiers: state.studio.modifiers,
  previewSampleMode: state.studio.previewSampleMode,
  previewBuildMode: state.previewBuildMode,
  device: state.device,
  previewLang: state.previewLang,
  engineReady: E.isReady(),
  perfLog: state.lastPerfLog.slice(-60),
  hasVirtualSampleInData: Boolean(state.data && state.data._virtual_sample), iframeH1: state.iframeObserved.h1, iframeLang: state.iframeObserved.lang, iframeScrollY: state.iframeObserved.scrollY, iframeCoverClass: state.iframeObserved.coverClass, iframeHeroWidth: state.iframeObserved.heroNaturalWidth, iframeHeroCaption: state.iframeObserved.heroCaption, fastPhotoAckToken: state.iframeObserved.fastPhotoAckToken, fastPhotoAckId: state.iframeObserved.fastPhotoAckId,
  readinessOrg: loadOrgReadiness(), factchatState: readinessUiState.factchat.state, legacyKeyInfo: AI.inspectLegacyBrowserKey(), wizardStepsCount: WIZARD_STEPS.length, activeTab: state.tab, deployRecord: getIsolatedDeployRecord(state.data).rec, lastPublicBuildVersion: (state.lastZipAudit && state.lastZipAudit.build_version) || state.lastPublicBuildVersion || '',
  entryTrack: projectUiState.entryTrack,
  editHubActive: projectUiState.editHubActive,
  editSection: projectUiState.editSection,
  comparingBeforeEdit: projectUiState.comparingBeforeEdit,
  activeProjectId: (state.data && state.data._project_id) || '',
  recentProjectsCount: projectUiState.recentProjectsCache.length,
  lastSaveError: projectUiState.lastSaveError,
});

const $ = (sel) => document.querySelector(sel);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tl = (o) => (o && typeof o === 'object' ? (o.ko || o.en || '') : (o || ''));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

function cloneJson(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function captureDesignSnapshot(label = '시안') {
  const d = state.data || {};
  return {
    label,
    at: Date.now(),
    autoRecommend: state.autoRecommend,
    eventType: state.studio.eventType,
    modifiers: cloneJson(state.studio.modifiers),
    hasWebStyle: Object.prototype.hasOwnProperty.call(d, 'web_style'),
    web_style: d.web_style,
    hasWebDesign: Object.prototype.hasOwnProperty.call(d, 'web_design'),
    web_design: cloneJson(d.web_design),
    editorial_design: cloneJson(d.editorial_design),
    scene_design: cloneJson(d.scene_design),
    _design_record: cloneJson(d._design_record),
    artwork_manifest: cloneJson(d.artwork_manifest),
    photo_rights: cloneJson(d.photo_rights),
    _asset_rights: cloneJson(d._asset_rights),
    theme: cloneJson(d.theme),
    hero: cloneJson(d.hero),
    logo: cloneJson(d.logo),
    motion: cloneJson(d.motion),
    lang_default: d.lang_default,
  };
}

function designSnapshotSignature(snap) {
  if (!snap) return '';
  const { label, at, ...rest } = snap;
  return JSON.stringify(rest);
}

function applyDesignSnapshotToData(targetData, snap, restoreStudio = true) {
  if (!targetData || !snap) return;
  if (snap.hasWebStyle && snap.web_style !== undefined) targetData.web_style = snap.web_style; else delete targetData.web_style;
  if (snap.hasWebDesign && snap.web_design !== undefined) targetData.web_design = cloneJson(snap.web_design); else delete targetData.web_design;
  if (snap.editorial_design !== undefined) targetData.editorial_design = cloneJson(snap.editorial_design); else delete targetData.editorial_design;
  if (snap.scene_design !== undefined) targetData.scene_design = cloneJson(snap.scene_design); else delete targetData.scene_design;
  if (snap._design_record !== undefined) targetData._design_record = cloneJson(snap._design_record); else delete targetData._design_record;
  if (snap.artwork_manifest !== undefined) targetData.artwork_manifest = cloneJson(snap.artwork_manifest); else delete targetData.artwork_manifest;
  if (snap.photo_rights !== undefined) targetData.photo_rights = cloneJson(snap.photo_rights); else delete targetData.photo_rights;
  if (snap._asset_rights !== undefined) targetData._asset_rights = cloneJson(snap._asset_rights); else delete targetData._asset_rights;
  if (snap.theme !== undefined) targetData.theme = cloneJson(snap.theme); else delete targetData.theme;
  if (snap.hero !== undefined) targetData.hero = cloneJson(snap.hero);
  if (snap.logo !== undefined) targetData.logo = cloneJson(snap.logo);
  if (snap.motion !== undefined) targetData.motion = cloneJson(snap.motion); else delete targetData.motion;
  if (snap.lang_default) targetData.lang_default = snap.lang_default;
  if (restoreStudio) {
    if (snap.eventType && EVENT_TYPE_BY_ID[snap.eventType]) state.studio.eventType = snap.eventType;
    if (snap.modifiers) state.studio.modifiers = cloneJson(snap.modifiers);
    state.autoRecommend = Boolean(snap.autoRecommend);
  }
}

function saveStudioMeta() {
  try {
    localStorage.setItem(STUDIO_META_KEY, JSON.stringify({
      eventType: state.studio.eventType,
      modifiers: state.studio.modifiers,
      previewSampleMode: state.studio.previewSampleMode,
      savedCheckpoint: state.savedCheckpoint,
    }));
  } catch (e) { /* ignore */ }
}

function loadStudioMeta() {
  try {
    const raw = localStorage.getItem(STUDIO_META_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}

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

function collectAssetPathsFromObj(d) {
  const out = new Set();
  const walk = (o) => {
    if (typeof o === 'string') {
      if (o.startsWith('assets/') && !o.includes('..')) out.add(o);
    } else if (Array.isArray(o)) {
      o.forEach(walk);
    } else if (o && typeof o === 'object') {
      Object.entries(o).forEach(([k, v]) => { if (!k.startsWith('_')) walk(v); });
    }
  };
  walk(d);
  return Array.from(out).sort();
}

function recommendWebStyleLocal(d) {
  const cur = d || {};
  const lang = cur.lang_default === 'en' ? 'en' : 'ko';
  const titleObj = cur.title || {};
  const titleTxt = (typeof titleObj === 'string' ? titleObj : (titleObj[lang] || titleObj.ko || titleObj.en || ''));
  const estLines = estimateTitleLines(titleTxt);
  const venueKo = tl((cur.venue || {}).name);
  const blob = [tl(cur.title), (cur.title && cur.title.en) || '', tl(cur.subtitle), tl(cur.about), venueKo].join(' ').toLowerCase();
  const startIso = String((cur.dates || {}).start || '');
  const month = /^\d{4}-(\d{2})/.test(startIso) ? Number(startIso.slice(5, 7)) : 0;
  const isWinter = [12, 1, 2].includes(month);
  const isAutumn = [9, 10, 11].includes(month);
  const spkCount = (cur.speakers || []).length;
  const heroImg = String((cur.hero && cur.hero.image) || '').trim();

  let sceneMode = 'architectural-typographic';
  let reason = '행사 제목의 행갈이와 본문 시간표·명단의 비례만으로 학술 모임의 성격을 단정하게 전달합니다.';
  let placeReason = venueKo ? `개최지(${venueKo}) 정보를 기준선 메타에 한 번만 명확히 배치합니다.` : '개최 장소 확정 전에도 허구 풍경 없이 활자 조판만으로 완결합니다.';

  if (/정수론|number theory|산술기하|modular/.test(blob)) {
    sceneMode = 'ford-copperplate';
    reason = '기약분수 분모 제곱에 반비례해 서로 접하는 포드 원 동판화로 정수론 학회의 정체성을 첫 화면과 포스터에 직접 드러냅니다.';
  } else if (/콜로퀴움|콜로키움|강연 시리즈|연속 강연|colloquium|lecture series/.test(blob) && spkCount >= 2 && spkCount <= 6) {
    sceneMode = 'colloquium-blueprint';
    reason = '모눈 제도판 위 회차별 기준선과 기하 원호로 강연 시리즈의 동등한 회차 구조를 정렬합니다.';
  } else if (/강릉|부산|제주|여수|포항|해운대|gangneung|busan|jeju|coast|정기학술대회|국제학술대회|congress/.test(blob)) {
    sceneMode = 'coastal-congress-horizon';
    reason = '개최 도시의 해안 수평선·저녁 하늘 여백 위에 대회명과 역할별 안내·등록·제출 동선을 분리해 배치합니다.';
  } else if (isAutumn && spkCount >= 8) {
    sceneMode = 'autumn-symposium-wash';
    reason = '따뜻한 한지 수채 능선과 2열 초청 연사 명단을 한 흐름으로 묶어 공동 심포지엄의 계절감과 인물을 함께 보여 줍니다.';
  } else if (isWinter && venueKo) {
    sceneMode = 'winter-campus-woodblock';
    reason = '겨울 산 능선 판화 여백 위에 제목 두 행을 얹어 계절과 캠퍼스 분위기를 차분하게 전달합니다.';
  } else if (heroImg) {
    sceneMode = 'custom-artwork-scene';
    reason = '선택하신 대표 원화·사진을 제목 영역 및 기준선과 한 장면으로 연결하고 출처를 함께 표기합니다.';
  }
  return { style: 'editorial', scene_mode: sceneMode, estimated_lines: estLines, reason, placeReason };
}

function applyAutoRecommendation(d) {
  if (!d || typeof d !== 'object') return;
  const rec = recommendWebStyleLocal(d);
  state.recInfo = rec;
  const locked = d._design_record && d._design_record.locked;
  // 수동으로 선택한 web_style(editorial, folio 등)을 텍스트 입력 중에 덮어쓰지 않도록 보호한다
  if (state.autoRecommend && !locked && !d.web_style) {
    d.web_style = 'editorial';
  }
}

function pushDesignUndo(label) {
  const snap = captureDesignSnapshot(label || '이전 설정');
  const top = state.undoStack[state.undoStack.length - 1];
  if (!top || designSnapshotSignature(top) !== designSnapshotSignature(snap)) {
    state.undoStack.push(snap);
    if (state.undoStack.length > 35) state.undoStack.shift();
  }
  state.redoStack = [];
  state.comparingBefore = false;
  state.designUndo = state.undoStack[state.undoStack.length - 1] || null;
  syncCheckpointToolbar();
}

function undoDesignChange() {
  if (!state.undoStack.length || !state.data) return;
  const curSnap = captureDesignSnapshot('현재 설정');
  const prevSnap = state.undoStack.pop();
  state.redoStack.push(curSnap);
  state.comparingBefore = false;
  applyDesignSnapshotToData(state.data, prevSnap, true);
  state.designUndo = state.undoStack[state.undoStack.length - 1] || null;
  state.lastZipAudit = null;
  ++state.changeSeq;
  saveNow();
  saveStudioMeta();
  syncCheckpointToolbar();
  renderNav();
  renderTab();
  refreshPreview({ immediate: true });
  refreshCheck();
  toast('이전 시안으로 되돌렸습니다. 입력한 원고와 사진 보관함은 그대로 유지됩니다.');
}

function redoDesignChange() {
  if (!state.redoStack.length || !state.data) return;
  const curSnap = captureDesignSnapshot('되돌리기 전');
  const nextSnap = state.redoStack.pop();
  state.undoStack.push(curSnap);
  state.comparingBefore = false;
  applyDesignSnapshotToData(state.data, nextSnap, true);
  state.designUndo = state.undoStack[state.undoStack.length - 1] || null;
  state.lastZipAudit = null;
  ++state.changeSeq;
  saveNow();
  saveStudioMeta();
  syncCheckpointToolbar();
  renderNav();
  renderTab();
  refreshPreview({ immediate: true });
  refreshCheck();
  toast('다시 실행했습니다.');
}

function commitDesignCheckpoint() {
  state.savedCheckpoint = captureDesignSnapshot('확정 기준 시안');
  state.comparingBefore = false;
  saveStudioMeta();
  syncCheckpointToolbar();
  toast('현재 시안을 저장 기준점으로 지정했습니다 ("이 시안 사용").');
}

function revertToCheckpoint() {
  if (!state.savedCheckpoint || !state.data) return;
  pushDesignUndo('기준 시안 복귀 전');
  state.comparingBefore = false;
  applyDesignSnapshotToData(state.data, state.savedCheckpoint, true);
  ++state.changeSeq;
  saveNow();
  saveStudioMeta();
  syncCheckpointToolbar();
  renderNav();
  renderTab();
  refreshPreview({ immediate: true });
  refreshCheck();
  toast('기준점으로 저장해 둔 시안으로 복귀했습니다. 작성 중인 원고는 그대로 남습니다.');
}

function toggleCompareBefore() {
  if (!state.savedCheckpoint) return;
  state.comparingBefore = !state.comparingBefore;
  syncCheckpointToolbar();
  ++state.changeSeq;
  refreshPreview({ immediate: true });
}

function isDirtyFromCheckpoint() {
  if (!state.savedCheckpoint) return false;
  return designSnapshotSignature(captureDesignSnapshot()) !== designSnapshotSignature(state.savedCheckpoint);
}

function syncCheckpointToolbar() {
  const dirty = isDirtyFromCheckpoint();
  const diffEl = $('#pv-checkpoint-diff');
  if (diffEl) {
    if (state.comparingBefore) {
      diffEl.textContent = '비교 중: 변경 전(기준 시안) 화면';
      diffEl.className = 'pv-diff-tag is-dirty';
    } else if (dirty) {
      diffEl.textContent = '변경됨 · 기준 시안과 다름';
      diffEl.className = 'pv-diff-tag is-dirty';
    } else {
      diffEl.textContent = '저장된 기준 시안과 일치';
      diffEl.className = 'pv-diff-tag';
    }
  }
  const cmpBtn = $('#btn-compare-before');
  if (cmpBtn) {
    cmpBtn.disabled = !dirty && !state.comparingBefore;
    cmpBtn.setAttribute('aria-pressed', state.comparingBefore ? 'true' : 'false');
    cmpBtn.textContent = state.comparingBefore ? '현재 시안 보기' : '변경 전/현재 비교';
  }
  const revBtn = $('#btn-revert-checkpoint');
  if (revBtn) revBtn.disabled = !dirty && !state.comparingBefore;
  const undoBtn = $('#btn-undo');
  if (undoBtn) undoBtn.disabled = state.undoStack.length === 0;
  const redoBtn = $('#btn-redo');
  if (redoBtn) redoBtn.disabled = state.redoStack.length === 0;

  const srcBadge = $('#pv-source-badge');
  const srcToggle = $('#btn-toggle-sample-source');
  const isSample = state.studio.previewSampleMode === 'sample';
  if (srcBadge) {
    srcBadge.textContent = isSample ? '미리보기용 예시 (저장·ZIP 제외)' : '내 원고 화면';
    srcBadge.className = 'pv-source-badge ' + (isSample ? 'is-sample' : 'is-manuscript');
  }
  if (srcToggle) {
    srcToggle.textContent = isSample ? '내 원고로 보기' : '유형 예시로 보기';
  }
}

function loadMode() {
  try { return localStorage.getItem(MODE_KEY) === 'full' ? 'full' : 'wizard'; } catch (e) { return 'wizard'; }
}

const WIZ_TO_FULL = { 'wiz-type': 'start', 'wiz-theme': 'design', 'wiz-photo': 'design', 'wiz-basic': 'basic', 'wiz-schedule': 'program', 'wiz-finish': 'deploy', 'wiz-deploy': 'deploy' };
const FULL_TO_WIZ = {
  start: 'wiz-type',
  design: 'wiz-theme',
  basic: 'wiz-basic', people: 'wiz-basic', registration: 'wiz-basic', more: 'wiz-basic',
  program: 'wiz-basic', speakers: 'wiz-basic',
  poster: 'wiz-finish', signage: 'wiz-finish', export: 'wiz-finish', json: 'wiz-finish',
  deploy: 'wiz-finish',
};

// ---------------------------------------------------------------- 시작
init();
async function init() {
  state.mode = loadMode();
  state.tab = state.mode === 'wizard' ? 'wiz-type' : 'start';
  wireChrome();
  syncModeButtons();
  await E.loadSavedAssets();
  const savedMeta = loadStudioMeta();
  if (savedMeta) {
    if (savedMeta.eventType && EVENT_TYPE_BY_ID[savedMeta.eventType]) state.studio.eventType = savedMeta.eventType;
    if (savedMeta.modifiers) state.studio.modifiers = savedMeta.modifiers;
    if (savedMeta.savedCheckpoint) state.savedCheckpoint = savedMeta.savedCheckpoint;
  }
  const savedDraft = loadDraft();
  if (savedDraft) {
    delete savedDraft._virtual_sample;
    state.data = savedDraft;
    state.studio.hadExistingDraftOnBoot = !isUserManuscriptBlank(savedDraft);
    state.studio.previewSampleMode = isUserManuscriptBlank(savedDraft) ? 'sample' : 'manuscript';
    state.recInfo = recommendWebStyleLocal(state.data);
  } else {
    state.data = await freshData();
    state.data.web_style = 'editorial';
    state.studio.hadExistingDraftOnBoot = false;
    state.studio.previewSampleMode = 'sample';
    state.recInfo = recommendWebStyleLocal(state.data);
  }
  ensureAutoIds(state.data);
  if (!state.savedCheckpoint) state.savedCheckpoint = captureDesignSnapshot('초기 기준 시안');
  state.previewLang = (state.studio.modifiers && state.studio.modifiers.international) || state.data.lang_default === 'en' ? 'en' : 'ko';
  syncPreviewLangButtons();
  syncCheckpointToolbar();
  renderNav();
  renderTab();
  // 엔진 준비 전에도 최초 화면에서 선택된 행사 유형의 참가자 페이지를 즉시(<30ms) 표시한다!
  renderPreEngineCachedPreview();
  updatePcPreviewScale();
  bootEngine();
  refreshFactchatSessionStatus().then(() => { syncTopHeaderIndicators(); if ($('#studio-readiness-section') || $('#hero-studio-panel')) renderTab(); });
  refreshGalleryRuntimeState().then(() => { if ($('#hero-studio-panel')) renderTab(); });
}

function syncTopHeaderIndicators() {
  const titleEl = $('#top-current-event-title');
  if (titleEl) {
    const t = state.data && !isUserManuscriptBlank(state.data)
      ? ((tl(state.data.title) || state.data.slug || '').split('\n')[0].trim() || '작성 중인 행사')
      : '새 행사 준비 중';
    titleEl.textContent = t.length > 26 ? t.slice(0, 26) + '…' : t;
  }
  const envEl = $('#studio-env-build-badge');
  if (envEl) {
    const mf = E.getManifest();
    const verShort = (mf && mf.version) ? String(mf.version).slice(0, 8) : 'dev';
    const isLocal = E.isNativeServerMode() || ['127.0.0.1', 'localhost', 'studio.localtest'].includes(location.hostname);
    envEl.textContent = `${isLocal ? '로컬 실행' : '공개 웹'} · 빌드 ${verShort}`;
    envEl.className = 'env-build-badge ' + (isLocal ? 'is-local' : 'is-public');
  }
  const fcBtn = $('#btn-top-factchat-key');
  if (fcBtn) {
    const fc = readinessUiState.factchat || {};
    const connected = Boolean(fc.configured && fc.state && fc.state !== 'disconnected');
    fcBtn.textContent = connected ? 'FactChat 연결됨 · 관리' : '서울대 FactChat API 키 연결';
    fcBtn.classList.toggle('is-connected', connected);
  }
}

function focusOrOpenFactchatKeyEntry() {
  // 첫 화면에 입력칸이 이미 펼쳐져 있으면 중복 창을 띄우지 않고 해당 입력칸으로 즉시 포커스 이동 (§6)
  let inp = document.getElementById('factchat-masked-key-input');
  if (inp) {
    inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
    inp.focus();
    return;
  }
  readinessUiState.collapsed = false;
  readinessUiState.showConnectForm = true;
  if (state.mode === 'wizard' && !['wiz-basic', 'wiz-type'].includes(state.tab)) {
    state.tab = WIZARD_STEPS[0].id;
    renderNav();
  }
  projectUiState.entryTrack = 'new';
  projectUiState.editHubActive = false;
  renderTab();
  setTimeout(() => {
    const el = document.getElementById('factchat-masked-key-input') || document.getElementById('readiness-card-factchat');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (el.focus) el.focus();
    }
  }, 40);
}

function makeProjectHooks() {
  return {
    getCurrentData: () => state.data,
    getSavedAt: () => state.savedAt,
    isBlankFn: isUserManuscriptBlank,
    toast,
    rerender: () => { renderNav(); renderTab(); syncTopHeaderIndicators(); },
    onDownloadRecoveryBackup: () => downloadHandover(),
    onSwitchTrack: (nextTrack) => {
      projectUiState.entryTrack = nextTrack === 'edit' ? 'edit' : 'new';
      if (nextTrack === 'new') {
        projectUiState.editHubActive = false;
        projectUiState.comparingBeforeEdit = false;
      }
      renderNav();
      renderTab();
      refreshPreview({ immediate: true });
    },
    onResumeLatest: async (latestRec) => {
      if (!isUserManuscriptBlank(state.data)) {
        if (!projectUiState.editBaselineData) projectUiState.editBaselineData = cloneJson(state.data);
        projectUiState.entryTrack = 'edit';
        projectUiState.editHubActive = true;
        renderNav();
        renderTab();
        refreshPreview({ immediate: true });
        return;
      }
      if (latestRec && latestRec.projectId) {
        await executeAtomicProjectSwitch(makeProjectHooks(), async () => {
          const { proj, assets } = await loadProjectWithAssetsFromVault(latestRec.projectId);
          return {
            data: proj.data,
            assets,
            kindKo: '최근 작업 복원',
            restoredItems: [`행사명(${proj.titleKo})`, `사진·첨부 ${assets.length}개`],
            recheckItems: [],
            toastMsg: `"${proj.titleKo}" 마지막 작업을 이어서 엽니다.`,
          };
        });
      }
    },
    applyLoadedProject: (nextData, msg, opts = {}) => {
      ensureProjectId(nextData);
      setData(nextData, opts.silentRestore ? '' : msg, { skipVaultRejectToast: true });
      syncTopHeaderIndicators();
    },
    onMutateData: (msg) => {
      ++state.changeSeq;
      state.lastZipAudit = null;
      saveNow();
      renderNav();
      renderTab();
      refreshPreview({ immediate: true });
      refreshCheck();
      if (msg) toast(msg);
    },
    onToggleCompareBefore: () => {
      projectUiState.comparingBeforeEdit = !projectUiState.comparingBeforeEdit;
      renderTab();
      refreshPreview({ immediate: true });
    },
    onRevertToBaseline: () => {
      if (!projectUiState.editBaselineData) return;
      const keepId = state.data && state.data._project_id;
      const restored = cloneJson(projectUiState.editBaselineData);
      if (keepId) restored._project_id = keepId;
      projectUiState.comparingBeforeEdit = false;
      projectUiState.editBaselineSavedLocally = false;
      setData(restored, '불러왔을 때의 원래 내용으로 되돌렸습니다.');
    },
    onSaveModifiedBackupZip: async () => {
      try {
        await saveProjectToVault(state.data);
        projectUiState.editBaselineSavedLocally = true;
        renderTab();
      } catch (e) {
        renderTab();
      }
      await downloadHandover();
    },
    onConnectMissingAssetFiles: async (files, missingPaths) => {
      let linked = 0;
      for (const f of files) {
        const fname = f.name.toLowerCase();
        const matchPath = missingPaths.find((mp) => mp.toLowerCase().endsWith('/' + fname)) || (files.length === 1 && missingPaths.length === 1 ? missingPaths[0] : '');
        if (matchPath) {
          await E.putAsset(matchPath, new Uint8Array(await f.arrayBuffer()), f.type || '', f.name);
          linked++;
        }
      }
      if (linked > 0) {
        try { await saveProjectToVault(state.data); } catch (e) { /* ignore */ }
        ++state.changeSeq;
        renderTab();
        refreshPreview({ immediate: true });
        toast(`누락되었던 사진·파일 ${linked}개를 현재 행사에 연결했습니다.`);
      } else {
        toast(`선택한 파일 이름이 누락된 경로(${missingPaths.join(', ')})와 일치하지 않습니다. 파일 이름을 확인해 주세요.`, 'warn');
      }
    },
    onOpenExternalAiUrlModal: () => urlBox('reedit-ext'),
    renderSectionEditor: (secId, container) => renderReeditSectionFields(secId, container),
  };
}

function renderReeditSectionFields(secId, container) {
  const c = ctx();
  if (secId === 'basic') {
    const basicTab = TABS.find((t) => t.id === 'basic');
    const box = h('div', { class: 'form' });
    if (basicTab && basicTab.fields) renderFields(box, basicTab.fields, c);
    container.appendChild(box);
    return;
  }
  if (secId === 'schedule') {
    container.appendChild(scheduleDateBar());
    container.appendChild(renderPasteHelper({ mode: 'both', getRoot: () => state.data, onApplied: onPasteApplied, toast }));
    const wizSched = WIZARD_STEPS.find((s) => s.id === 'wiz-schedule') || TABS.find((t) => t.id === 'program');
    const spkTab = TABS.find((t) => t.id === 'speakers');
    const prgTab = TABS.find((t) => t.id === 'program');
    const box = h('div', { class: 'form' });
    if (wizSched && wizSched.fields) {
      renderFields(box, wizSched.fields, c);
    } else {
      if (spkTab && spkTab.fields) renderFields(box, spkTab.fields, c);
      if (prgTab && prgTab.fields) renderFields(box, prgTab.fields, c);
    }
    container.appendChild(box);
    return;
  }
  if (secId === 'registration') {
    const regTab = TABS.find((t) => t.id === 'registration');
    const box = h('div', { class: 'form' });
    if (regTab && regTab.fields) renderFields(box, regTab.fields, c);
    container.appendChild(box);
    return;
  }
  if (secId === 'notices') {
    const moreTab = TABS.find((t) => t.id === 'more');
    const noticeFields = (moreTab && moreTab.fields) ? moreTab.fields.filter((f) => f.key === 'notices' || f.key === 'downloads') : [];
    const box = h('div', { class: 'form' });
    renderFields(box, noticeFields, c);
    container.appendChild(box);
    return;
  }
  if (secId === 'design') {
    container.appendChild(renderUnifiedDesignPicker(false));
    return;
  }
  if (secId === 'republish') {
    githubOpsUiState.subMode = 'update-site';
    container.appendChild(renderGithubOpsStudio(githubOpsHooks()));
  }
}

function bootEngine() {
  E.start(setStatus).then(async () => {
    syncTopHeaderIndicators();
    state.themes = await E.callJson('themes_list');
    await migrateSingleDraftOnBoot(state.data, state.savedAt);
    if (['design', 'poster', 'wiz-theme', 'wiz-finish', 'wiz-basic', 'wiz-type', 'start'].includes(state.tab)) renderTab();
    await refreshPreview({ immediate: true });
    await refreshCheck();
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
    if (typeof window !== 'undefined' && window.__CONF_TEST_FORCE_SAVE_FAIL === true) {
      throw new Error('저장 공간 부족 또는 비공개 창 저장 제한');
    }
    if (state.data && state.data._virtual_sample) delete state.data._virtual_sample;
    if (state.data) ensureProjectId(state.data);
    const nextIso = new Date().toISOString();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ data: state.data, savedAt: nextIso, rev: state.draftRev, tabId: TAB_SESSION_ID, autoRecommend: Boolean(state.autoRecommend) }));
    state.savedAt = nextIso;
    projectUiState.lastSaveError = '';
    const savedEl = $('#saved');
    if (savedEl) {
      savedEl.classList.remove('is-err');
      savedEl.textContent = projectUiState.editHubActive
        ? '편집본 임시 저장됨 (재게시 전)'
        : ('자동 저장 ' + new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }));
    }
    syncTopHeaderIndicators();
    saveProjectToVault(state.data, null, { savedAt: nextIso }).catch((vaultErr) => {
      projectUiState.lastSaveError = vaultErr.message || String(vaultErr);
      const sEl = $('#saved');
      if (sEl) {
        sEl.classList.add('is-err');
        sEl.textContent = '⚠ 브라우저 보관함 저장 실패 — 백업 ZIP을 받아 두세요';
      }
    });
  } catch (e) {
    projectUiState.lastSaveError = e.message || '브라우저 저장 공간 부족';
    const sEl = $('#saved');
    if (sEl) {
      sEl.classList.add('is-err');
      sEl.textContent = '⚠ 저장 실패(화면 유지 중) — 수정용 백업 받기를 눌러 주세요';
    }
    if ($('#entry-track-header')) renderTab();
  }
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
  if (d && d._virtual_sample) delete d._virtual_sample;
  ensureAutoIds(d);
  state.data = d;
  state.studio.previewSampleMode = isUserManuscriptBlank(d) ? 'sample' : 'manuscript';
  ++state.changeSeq;
  saveStudioMeta();
  syncCheckpointToolbar();
  if (!(opts && opts.preserveBaseline)) {
    state.baselinePublicAssets = collectAssetPathsFromObj(d);
  }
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

function updatePcPreviewScale() {
  const wrap = $('#frame-wrap');
  const stage = $('#frame-stage');
  const frame = $('#preview-frame');
  const badge = $('#pc-scale-badge');
  if (!wrap || !stage || !frame) return;
  if (state.device !== 'pc') {
    stage.classList.remove('is-pc-scaled');
    frame.style.width = '';
    frame.style.height = '';
    frame.style.transform = '';
    if (badge) badge.textContent = `${PC_DESIGN_WIDTH}px`;
    return;
  }
  const availW = Math.max(320, wrap.clientWidth - 28);
  const availH = Math.max(240, wrap.clientHeight - 28);
  if (availW >= PC_DESIGN_WIDTH) {
    stage.classList.remove('is-pc-scaled');
    frame.style.width = '100%';
    frame.style.height = '100%';
    frame.style.transform = '';
    if (badge) badge.textContent = `${availW}px · 100%`;
  } else {
    const scale = Math.max(0.35, availW / PC_DESIGN_WIDTH);
    stage.classList.add('is-pc-scaled');
    frame.style.width = `${PC_DESIGN_WIDTH}px`;
    frame.style.height = `${Math.round(availH / scale)}px`;
    frame.style.transform = `scale(${scale.toFixed(4)})`;
    if (badge) badge.textContent = `${PC_DESIGN_WIDTH}px · ${Math.round(scale * 100)}%`;
  }
}

function syncPreviewLangButtons() {
  const koBtn = $('#pv-lang-ko');
  const enBtn = $('#pv-lang-en');
  if (koBtn) koBtn.setAttribute('aria-pressed', state.previewLang === 'ko' ? 'true' : 'false');
  if (enBtn) enBtn.setAttribute('aria-pressed', state.previewLang === 'en' ? 'true' : 'false');
}

function setPreviewLanguage(lang) {
  if (lang !== 'ko' && lang !== 'en') return;
  state.previewLang = lang;
  syncPreviewLangButtons();
  const fr = $('#preview-frame');
  if (fr && fr.contentWindow) {
    try { fr.contentWindow.postMessage({ type: 'conf-preview-lang', lang }, '*'); } catch (e) { /* ignore */ }
  }
}

function setPreviewBuildMode(mode) {
  if (mode !== 'draft' && mode !== 'public') return;
  if (state.previewBuildMode === mode) return;
  state.previewBuildMode = mode;
  const dBtn = $('#pv-view-draft');
  const pBtn = $('#pv-view-public');
  if (dBtn) dBtn.setAttribute('aria-pressed', mode === 'draft' ? 'true' : 'false');
  if (pBtn) pBtn.setAttribute('aria-pressed', mode === 'public' ? 'true' : 'false');
  ++state.changeSeq;
  refreshPreview({ immediate: true });
}

function toggleFullscreenPreview(forceVal) {
  const next = typeof forceVal === 'boolean' ? forceVal : !state.fullscreenPreview;
  state.fullscreenPreview = next;
  document.body.classList.toggle('preview-fullscreen', next);
  const fsBtn = $('#dev-fullscreen');
  if (fsBtn) {
    fsBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
    fsBtn.textContent = next ? '편집기로 복귀 (Esc)' : '전체 화면';
  }
  setTimeout(updatePcPreviewScale, 20);
}

function wireChrome() {
  $('#dev-pc').addEventListener('click', () => setDevice('pc'));
  const devTab = $('#dev-tablet');
  if (devTab) devTab.addEventListener('click', () => setDevice('tablet'));
  $('#dev-mobile').addEventListener('click', () => setDevice('mobile'));
  const devFs = $('#dev-fullscreen');
  if (devFs) devFs.addEventListener('click', () => toggleFullscreenPreview());

  const langKo = $('#pv-lang-ko');
  const langEn = $('#pv-lang-en');
  if (langKo) langKo.addEventListener('click', () => setPreviewLanguage('ko'));
  if (langEn) langEn.addEventListener('click', () => setPreviewLanguage('en'));

  const vDraft = $('#pv-view-draft');
  const vPub = $('#pv-view-public');
  if (vDraft) vDraft.addEventListener('click', () => setPreviewBuildMode('draft'));
  if (vPub) vPub.addEventListener('click', () => setPreviewBuildMode('public'));

  const btnUseCp = $('#btn-use-checkpoint');
  const btnCmp = $('#btn-compare-before');
  const btnRev = $('#btn-revert-checkpoint');
  const btnUndo = $('#btn-undo');
  const btnRedo = $('#btn-redo');
  const btnSampleToggle = $('#btn-toggle-sample-source');
  if (btnUseCp) btnUseCp.addEventListener('click', commitDesignCheckpoint);
  if (btnCmp) btnCmp.addEventListener('click', toggleCompareBefore);
  if (btnRev) btnRev.addEventListener('click', revertToCheckpoint);
  if (btnUndo) btnUndo.addEventListener('click', undoDesignChange);
  if (btnRedo) btnRedo.addEventListener('click', redoDesignChange);
  if (btnSampleToggle) {
    btnSampleToggle.addEventListener('click', () => {
      state.studio.previewSampleMode = state.studio.previewSampleMode === 'sample' ? 'manuscript' : 'sample';
      saveStudioMeta();
      syncCheckpointToolbar();
      ++state.changeSeq;
      renderTab();
      refreshPreview({ immediate: true });
    });
  }

  const quickBtn = $('#btn-quick-starter');
  if (quickBtn) {
    quickBtn.addEventListener('click', () => {
      state.studio.showQuickDrawer = !state.studio.showQuickDrawer;
      quickBtn.setAttribute('aria-pressed', state.studio.showQuickDrawer ? 'true' : 'false');
      renderTab();
      if (state.studio.showQuickDrawer) $('#panel').scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  $('#open-preview').addEventListener('click', openPreviewWindow);
  $('#reload-preview').addEventListener('click', () => { ++state.changeSeq; refreshPreview({ immediate: true }); });
  $('#btn-zip').addEventListener('click', downloadZip);
  $('#btn-save').addEventListener('click', downloadOriginal);

  const tp = $('#toggle-preview');
  if (tp) {
    tp.addEventListener('click', () => {
      document.body.classList.remove('pin-top-preview');
      state.pinTopPreview = false;
      const pinBtn = $('#toggle-preview-pin');
      if (pinBtn) pinBtn.setAttribute('aria-pressed', 'false');
      const on = document.body.classList.toggle('show-preview');
      tp.textContent = on ? '편집 화면으로 돌아가기' : '전체 미리보기 열기';
      setTimeout(updatePcPreviewScale, 20);
    });
  }
  const tpPin = $('#toggle-preview-pin');
  if (tpPin) {
    tpPin.addEventListener('click', () => {
      document.body.classList.remove('show-preview');
      if (tp) tp.textContent = '전체 미리보기 열기';
      state.pinTopPreview = !state.pinTopPreview;
      document.body.classList.toggle('pin-top-preview', state.pinTopPreview);
      tpPin.setAttribute('aria-pressed', state.pinTopPreview ? 'true' : 'false');
      setTimeout(updatePcPreviewScale, 20);
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.fullscreenPreview) {
      toggleFullscreenPreview(false);
    }
  });

  const mw = $('#mode-wizard');
  const mf = $('#mode-full');
  if (mw) mw.addEventListener('click', () => setMode('wizard'));
  if (mf) mf.addEventListener('click', () => setMode('full'));
  document.querySelectorAll('#preview-tabs button[data-pv-tab]').forEach((b) => {
    b.addEventListener('click', () => navigatePreview(b.getAttribute('data-pv-tab')));
  });
  document.querySelectorAll('[data-split-btn]').forEach((b) => {
    b.addEventListener('click', () => { setSplit(b.getAttribute('data-split-btn')); setTimeout(updatePcPreviewScale, 20); });
  });
  try {
    const savedSplit = localStorage.getItem(SPLIT_KEY);
    if (savedSplit) setSplit(savedSplit);
  } catch (e) { /* ignore */ }

  const wrap = $('#frame-wrap');
  if (wrap && window.ResizeObserver) {
    const ro = new ResizeObserver(() => updatePcPreviewScale());
    ro.observe(wrap);
  } else {
    window.addEventListener('resize', updatePcPreviewScale);
  }

  // 한글 IME 입력 조합 보존: 조합 중에는 전체 미리보기 srcdoc 교체를 미루어 글자 깨짐과 커서 튐을 방지한다
  const panel = $('#panel');
  panel.addEventListener('compositionstart', () => { state.isComposing = true; });
  panel.addEventListener('compositionend', () => {
    state.isComposing = false;
    scheduleTextPreviewCoalesced(160);
  });
  panel.addEventListener('focusin', (e) => {
    const holder = e.target && e.target.closest ? e.target.closest('[data-path]') : null;
    if (holder && !state.userScrolledPreview) {
      const p = holder.getAttribute('data-path') || '';
      if (p.startsWith('program') || p.startsWith('registration') || p.startsWith('venue')) {
        syncPreviewForPath(p);
      }
    }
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
  if (!['pc', 'tablet', 'mobile'].includes(d)) return;
  state.device = d;
  const fr = $('#preview-frame');
  if (fr) fr.className = d === 'mobile' ? 'mobile' : (d === 'tablet' ? 'tablet' : '');
  const pcBtn = $('#dev-pc');
  const tbBtn = $('#dev-tablet');
  const mbBtn = $('#dev-mobile');
  if (pcBtn) pcBtn.setAttribute('aria-pressed', d === 'pc' ? 'true' : 'false');
  if (tbBtn) tbBtn.setAttribute('aria-pressed', d === 'tablet' ? 'true' : 'false');
  if (mbBtn) mbBtn.setAttribute('aria-pressed', d === 'mobile' ? 'true' : 'false');
  updatePcPreviewScale();
}
function resolveCurrentOverallDesignId(d) {
  const eo = (d && d.editorial_design) || {};
  if (eo.overall_design_choice && ['photo-focus', 'lecture-focus', 'schedule-focus'].includes(eo.overall_design_choice)) {
    return eo.overall_design_choice;
  }
  if (eo.composition === 'split-panorama') return 'lecture-focus';
  if (eo.composition === 'schedule-strip') return 'schedule-focus';
  if (eo.composition === 'band-architecture') return 'photo-focus';
  return '';
}

function wizardStepBadge(stepId) {
  const d = state.data || {};
  const ed = d.editorial_design || {};
  if (stepId === 'wiz-type') {
    return state.studio.eventType ? h('span', { class: 'badge ok', text: '✓' }) : null;
  }
  if (stepId === 'wiz-theme') {
    return (resolveCurrentOverallDesignId(d) || ed.folio || (d.web_style && d.web_style !== 'editorial'))
      ? h('span', { class: 'badge ok', text: '✓' })
      : null;
  }
  if (stepId === 'wiz-photo') {
    if (d.hero && d.hero.image) return h('span', { class: 'badge ok', text: '사진' });
    if (ed._explicit_no_photo || ed.visual_mode === 'typographic') return h('span', { class: 'badge ok', text: '활자' });
    return null;
  }
  if (stepId === 'wiz-basic') {
    const okBasic = !!(tl(d.title).trim() && d.dates && d.dates.start && d.venue && tl(d.venue.name).trim() && d.slug);
    const spN = (d.speakers || []).filter((s) => s && tl(s.name).trim()).length;
    const dayN = (d.program || []).length;
    if (okBasic && (spN || dayN)) return h('span', { class: 'badge ok', text: `${spN}명·${dayN}일` });
    if (okBasic) return h('span', { class: 'badge ok', text: '✓' });
    return null;
  }
  if (stepId === 'wiz-finish') {
    const { rec } = getIsolatedDeployRecord(state.data);
    const curVer = (state.lastZipAudit && state.lastZipAudit.build_version) || state.lastPublicBuildVersion || '';
    const eff = resolveEffectiveDeployState(rec, curVer);
    if (eff === 'redeploy_needed') return h('span', { class: 'badge bad', text: '재게시 필요' });
    if (eff === 'user_inspection_done' || eff === 'latest_version_verified') return h('span', { class: 'badge ok', text: '게시됨' });
    if (state.check && !isUserManuscriptBlank(d)) {
      const n = state.check.errors.length;
      const w = state.check.warnings.length;
      if (n) return h('span', { class: 'badge bad', text: `오류 ${n}` });
      if (w) return h('span', { class: 'badge warn', text: `참고 ${w}` });
      return h('span', { class: 'badge ok', text: '✓' });
    }
  }
  return null;
}
function renderNav() {
  const nav = $('#tabs');
  nav.innerHTML = '';
  if (state.mode === 'wizard' && projectUiState.entryTrack === 'edit') {
    if (projectUiState.editHubActive) {
      nav.appendChild(h('div', { class: 'nav-cap', text: '기존 홈페이지 수정' }));
      const editSecs = [
        { id: 'basic', icon: '①', title: '행사명·일시·장소', sub: '제목·날짜·강의실·문의' },
        { id: 'schedule', icon: '②', title: '일정·연사', sub: '시간표·발표자·초록' },
        { id: 'reg', icon: '③', title: '참가 신청·오시는 길', sub: '등록 링크·지도·숙소' },
        { id: 'notice', icon: '④', title: '공지·자료', sub: '공지사항·파일 다운로드' },
        { id: 'design', icon: '⑤', title: '사진·디자인', sub: '현재 표지·대표 사진 교체' },
      ];
      for (const sec of editSecs) {
        const on = (projectUiState.editSection || 'basic') === sec.id;
        nav.appendChild(h('button', {
          type: 'button',
          class: 'tab wiz-tab' + (on ? ' on' : ''),
          'aria-current': on ? 'step' : null,
          onclick: () => {
            projectUiState.editSection = sec.id;
            renderNav(); renderTab();
            const target = document.getElementById('reedit-section-body');
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          },
        }, [
          h('span', { class: 'ti wiz-step-no', text: sec.icon }),
          h('span', { class: 'tab-txt' }, [h('span', { text: sec.title }), h('span', { class: 'tab-sub', text: sec.sub })]),
        ]));
      }
      nav.appendChild(h('button', {
        type: 'button',
        class: 'tab wiz-tab',
        onclick: () => {
          projectUiState.entryTrack = 'new';
          state.tab = 'wiz-finish';
          renderNav(); renderTab(); $('#panel').scrollTop = 0;
        },
      }, [
        h('span', { class: 'ti wiz-step-no', text: '↗' }),
        h('span', { class: 'tab-txt' }, [h('span', { text: '같은 주소에 다시 게시' }), h('span', { class: 'tab-sub', text: 'GitHub 재배포·변경 파일 확인' })]),
      ]));
    } else {
      nav.appendChild(h('div', { class: 'nav-cap', text: '기존 홈페이지 불러오기' }));
      const openSecs = [
        { target: 'reedit-recent-box', icon: '1', title: '최근 작업', sub: '이 브라우저에서 작업한 행사' },
        { target: 'reedit-file-box', icon: '2', title: '파일에서 열기', sub: '수정용 백업 ZIP · JSON' },
        { target: 'reedit-url-box', icon: '3', title: '공개 주소로 열기', sub: '게시된 홈페이지 URL 복원' },
      ];
      openSecs.forEach((sec, idx) => {
        nav.appendChild(h('button', {
          type: 'button',
          class: 'tab wiz-tab' + (idx === 0 ? ' on' : ''),
          onclick: () => {
            const el = document.getElementById(sec.target);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          },
        }, [
          h('span', { class: 'ti wiz-step-no', text: sec.icon }),
          h('span', { class: 'tab-txt' }, [h('span', { text: sec.title }), h('span', { class: 'tab-sub', text: sec.sub })]),
        ]));
      });
    }
    nav.appendChild(h('div', { class: 'nav-switch' }, [
      h('button', { type: 'button', text: '세부 설정 전체 편집 (12탭) →', onclick: () => setMode('full') }),
    ]));
    return;
  }
  if (state.mode === 'wizard') {
    nav.appendChild(h('div', { class: 'nav-cap', text: '초보자 5단계 안내' }));
    for (const s of WIZARD_STEPS) {
      const on = s.id === state.tab;
      const b = h('button', {
        type: 'button',
        class: 'tab wiz-tab' + (on ? ' on' : ''),
        'aria-current': on ? 'step' : null,
        onclick: () => { projectUiState.entryTrack = 'new'; state.tab = s.id; renderNav(); renderTab(); $('#panel').scrollTop = 0; },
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
    h('button', { type: 'button', text: '← 초보자용 5단계 안내로 보기', onclick: () => setMode('wizard') }),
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
    h('button', { type: 'button', class: 'qp-seg', title: '일정 및 연사 단계로 바로 이동', onclick: () => { state.tab = state.mode === 'wizard' ? 'wiz-basic' : 'program'; renderNav(); renderTab(); $('#panel').scrollTop = 0; } }, [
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

const EDITORIAL_GALLERY_CHOICES = [
  { id: 'auto', title: '원고·사진 자동 편집', sub: '사진 특성·인원·회차에 맞춰 표지와 본문을 결정' },
  { id: 'band-architecture', title: '수평 사진 띠와 광폭 제목 면', sub: '한 줄 제목·기준선 연도 + 풀블리드 사진 띠 + 시간표 직결' },
  { id: 'threshold-nocturne', title: '야간 전면 사진과 암부 제목', sub: '암부 명조 제목 + 하단 문턱 바 → 밝은 첫날 일정' },
  { id: 'split-panorama', title: '비대칭 분할 · 하단 피사체 보존', sub: '관측 돔·파노라마·다인 심포지엄 비대칭 조판' },
  { id: 'woodblock-plate', title: '어두운 목판화 지면 · 사각 부 번호 (v4.3)', sub: '좌측 30% 어두운 여백·별도 지면 연결 + 명조 제목 + 발표/토론 위계 분리' },
  { id: 'horizon-plate', title: '지평선 세밀화 · 3기준선 시간표 (v4.3)', sub: '좌상단 굵은 고딕 제목 + 시간·강연명·연사 기준선 + 세션 번호 원호 강조' },
  { id: 'math-broadsheet', title: '수학 동판화 브로드시트 (v4.3)', sub: '광폭 명조 문장·우측 연도 + 외접 검산 포드 원 도판 + 기준선 연장' },
  { id: 'monograph-ledger', title: '순수 활자 학술지 원장 (활자 중심)', sub: '원화 미확보·권리 대기 시 단순 도형 SVG 없이 활자 비례만으로 완결' },
];

function ensureEditorialDesignObj() {
  if (!state.data.editorial_design || typeof state.data.editorial_design !== 'object' || Array.isArray(state.data.editorial_design)) {
    state.data.editorial_design = { composition: 'auto', title_font: 'auto', paper_tone: 'warm-paper' };
  }
  return state.data.editorial_design;
}

const SCENE_GALLERY_CHOICES = [
  { id: 'auto', title: '원고 기반 자동 맞춤', sub: '주제·장소·계절에 따라 최적 장면 선택' },
  { id: 'ford-copperplate', title: '수리·기하 동판화 도판', sub: '등방 포드 원 · 기준선 연장 · 별색 인쇄' },
  { id: 'winter-campus-woodblock', title: '겨울 산 능선 · 캠퍼스 판화', sub: '한지 여백과 다층 수묵 능선' },
  { id: 'autumn-symposium-wash', title: '가을 심포지엄 수채 능선', sub: '따뜻한 종이 결과 2열 명단 조판' },
  { id: 'colloquium-blueprint', title: '콜로퀴움 · 강연 시리즈 제도판', sub: '모눈 바탕 · 회차별 고정 기준선' },
  { id: 'coastal-congress-horizon', title: '해안 도시 대형 학술대회', sub: '저녁 하늘 수평선 · 역할별 절차 분리' },
  { id: 'architectural-typographic', title: '순수 활자 조판 (이미지 없음)', sub: '장소 미정·초장문 제목도 비례만으로 완결' },
  { id: 'custom-artwork-scene', title: '직접 선택한 사진 · 원화 장면', sub: '보유 사진·Commons·완성 원화 합성' },
];

const LEGACY_SAMPLE_META = [
  { id: 'default', tag: '기본 4탭형', title: '4탭 분리 표준형 (홈·프로그램·등록·오시는 길)', desc: '기존 기본 양식 · 배색 프리셋과 대표 사진·로고를 지원합니다.', swatch: ['#0f2a46', '#173a5e', '#c69214'] },
  { id: 'form-study', tag: '이전 시안 A', title: '연구의 형태 (시간축 · 선 작도)', desc: '기존 v1 호환 레이아웃', swatch: ['#081c29', '#f4f2e9', '#70e7c8'] },
  { id: 'editorial-index', tag: '이전 시안 B', title: '학술지 표지 (목차형)', desc: '기존 v1 호환 레이아웃', swatch: ['#f6f2e9', '#22201d', '#a43224'] },
  { id: 'field-forum', tag: '이전 시안 C', title: '현장 중심 (날짜 탐색)', desc: '기존 v1 호환 레이아웃', swatch: ['#f4f1ea', '#141413', '#1747c1'] },
  { id: 'kias-symposia', tag: '기존 샘플 1', title: 'KIAS 심포지엄 다크 배너형', desc: '고정 네이비 기하 배너 + 일자별 프로그램', swatch: ['#0d2240', '#173b6c', '#0b5cab'] },
  { id: 'fomas-editorial', tag: '기존 샘플 2', title: 'FoMAS 에디토리얼 매거진형', desc: '고정 오프화이트 지면 + 일자 필터', swatch: ['#faf7f2', '#181615', '#8f2d1e'] },
  { id: 'fepw-international', tag: '기존 샘플 3', title: '국제 워크숍 스플릿 히어로형', desc: '좌측 타이틀 + 우측 일정 카드', swatch: ['#0c3b49', '#13586b', '#f3f6f7'] },
  { id: 'qisk-society', tag: '기존 샘플 4', title: '정기학술대회 포털·트랙형', desc: '병렬 트랙 표 + 공지사항 보드', swatch: ['#141e46', '#1c4ed8', '#f4f6fb'] },
  { id: 'husnu-monograph', tag: '기존 샘플 5', title: '공동 심포지엄 모노그래프형', desc: '고정 미색 학술지 조판', swatch: ['#f7f3eb', '#243746', '#dcd4c6'] },
  { id: 'dgt-modern', tag: '기존 샘플 6', title: '현대 기하·역학 테셀레이션형', desc: '코발트 테셀레이션 헤더', swatch: ['#163b73', '#2558a5', '#f6f8fc'] },
  { id: 'icbbs-congress', tag: '기존 샘플 7', title: 'ICBBS 국제 학술대회 컨벤션형', desc: '주요 일정 띠 + 기조연사 쇼케이스', swatch: ['#071f3a', '#0d4a7a', '#38bdf8'] },
];

function ensureSceneDesignObj() {
  if (!state.data.scene_design || typeof state.data.scene_design !== 'object' || Array.isArray(state.data.scene_design)) {
    state.data.scene_design = { scene_mode: 'auto', focal_point: [0.5, 0.42] };
  }
  return state.data.scene_design;
}

function selectWebStyle(nextId, labelForToast) {
  const curStyle = (state.data && state.data.web_style) || 'default';
  if (curStyle !== nextId || state.autoRecommend) pushDesignUndo(curStyle);
  state.autoRecommend = false;
  state.data.web_style = nextId;
  if (nextId === 'editorial') {
    ensureEditorialDesignObj();
    if (state.data.calendar_ics === undefined) state.data.calendar_ics = true;
  } else if (nextId === 'scene') {
    ensureSceneDesignObj();
    if (state.data.calendar_ics === undefined) state.data.calendar_ics = true;
  }
  state.lastZipAudit = null;
  saveNow();
  renderNav();
  renderTab();
  refreshPreview();
  refreshCheck();
  if (labelForToast) toast(`"${labelForToast}" 디자인을 적용했습니다. 입력한 행사 원고는 그대로 보존됩니다.`);
}

function lockCurrentDesign(jumpToTextEdit = false) {
  if (!state.data) return;
  const rec = recommendWebStyleLocal(state.data);
  if (!state.data.web_style) state.data.web_style = 'scene';
  if (state.data.web_style === 'scene') {
    const sd = ensureSceneDesignObj();
    if (!sd.scene_mode || sd.scene_mode === 'auto') sd.scene_mode = rec.scene_mode;
  }
  state.data._design_record = Object.assign({}, state.data._design_record || {}, {
    locked: true,
    scene_mode: (state.data.scene_design && state.data.scene_design.scene_mode) || rec.scene_mode,
    why_subject_scene: rec.reason,
    why_place_scene: rec.placeReason,
    locked_at: today(),
  });
  state.autoRecommend = false;
  saveNow();
  if (jumpToTextEdit) {
    state.tab = state.mode === 'wizard' ? 'wiz-basic' : 'program';
    renderNav();
    renderTab();
    toast('현재 디자인을 고정했습니다. 날짜·시간표·명단을 고쳐도 그림과 구도는 바뀌지 않습니다.');
  } else {
    renderTab();
    toast('현재 디자인을 고정했습니다 ("이 디자인 유지" 저장됨).');
  }
}

async function runCommonsBrowserSearch(customQuery = '', allowBySa = false) {
  if (!E.isReady()) return toast('파이썬 엔진이 준비된 뒤 검색할 수 있습니다.');
  state.commonsLoading = true;
  renderTab();
  try {
    let queries = [];
    if (customQuery.trim()) {
      queries = [customQuery.trim()];
    } else {
      const qInfo = await E.callJson('commons_queries', JSON.stringify(state.data));
      queries = (qInfo.queries || []).slice(0, 3);
    }
    if (!queries.length) {
      state.commonsResults = { status: 'empty', query: '', candidates: [], rejected: [], note: '장소명이 비어 있어 검색어를 만들지 못했습니다. 행사 장소를 입력하거나 내장 도판·활자 조판을 사용하세요.' };
      return;
    }
    let mergedCandidates = [];
    let mergedRejected = [];
    let hadNetworkError = false;
    const seen = new Set();
    for (const q of queries) {
      const params = new URLSearchParams({
        action: 'query', generator: 'search', gsrnamespace: '6', gsrsearch: q, gsrlimit: '10',
        prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '800',
        format: 'json', formatversion: '2', origin: '*',
      });
      try {
        const resp = await fetch('https://commons.wikimedia.org/w/api.php?' + params.toString(), { credentials: 'omit' });
        if (!resp.ok) { hadNetworkError = true; continue; }
        const rawJson = await resp.text();
        const parsed = await E.callJson('commons_parse_response', rawJson, 420.0, 297.0, allowBySa);
        for (const c of (parsed.candidates || [])) {
          if (!seen.has(c.title)) { seen.add(c.title); mergedCandidates.push(c); }
        }
        for (const r of (parsed.rejected || [])) {
          if (!seen.has(r.title)) { seen.add(r.title); mergedRejected.push(r); }
        }
      } catch (err) {
        hadNetworkError = true;
      }
    }
    if (mergedCandidates.length) {
      state.commonsResults = { status: 'ok', query: queries.join(' / '), candidates: mergedCandidates.slice(0, 8), rejected: mergedRejected.slice(0, 6) };
    } else if (hadNetworkError && !mergedRejected.length) {
      state.commonsResults = { status: 'network_blocked', query: queries.join(' / '), candidates: [], rejected: [], note: '네트워크 차단 또는 오프라인 상태라 Wikimedia Commons 에 연결하지 못했습니다. 가짜 완료 처리하지 않으며, 학문 맞춤 자체 도판·보유 사진 업로드·활자 조판으로 바로 완성할 수 있습니다.' };
    } else if (mergedRejected.length) {
      state.commonsResults = { status: 'filtered_out', query: queries.join(' / '), candidates: [], rejected: mergedRejected.slice(0, 6), note: '검색 결과는 있었으나 해상도·권리(CC0/PD/CC BY)·노이즈 기준을 통과한 사진이 없습니다. 자체 도판 또는 보유 사진을 권장합니다.' };
    } else {
      state.commonsResults = { status: 'empty', query: queries.join(' / '), candidates: [], rejected: [], note: '일치하는 공개 사진이 없습니다. 학문 맞춤 도판이나 활자 중심 조판을 사용하세요.' };
    }
  } finally {
    state.commonsLoading = false;
    renderTab();
  }
}

async function adoptCommonsCandidate(cand) {
  const targetUrl = String(cand.thumb_url || cand.url || '');
  if (!targetUrl.startsWith('https://upload.wikimedia.org/')) {
    return toast('허용된 Wikimedia 이미지 호스트(upload.wikimedia.org)만 내려받을 수 있습니다.', 'bad');
  }
  try {
    const r = await fetch(targetUrl, { credentials: 'omit' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes.length > 15 * 1024 * 1024) throw new Error('파일 크기가 15MB 를 넘습니다.');
    const ext = (cand.mime || '').includes('png') ? 'png' : 'jpg';
    const assetPath = `assets/commons-hero.${ext}`;
    pushDesignUndo('Commons 사진 채택');
    await E.putAsset(assetPath, bytes, cand.mime || 'image/jpeg');
    state.data.web_style = 'scene';
    const sd = ensureSceneDesignObj();
    sd.scene_mode = 'custom-artwork-scene';
    sd.prefer_hero_artwork = true;
    state.data.hero = {
      image: assetPath,
      credit: cand.credit || { ko: `사진: ${cand.artist || 'Wikimedia Commons'} (${cand.license_short}) · ${cand.description_url}`, en: `Photo: ${cand.artist || 'Wikimedia Commons'} (${cand.license_short}) · ${cand.description_url}` },
    };
    state.data._asset_rights = Object.assign({}, state.data._asset_rights || {}, {
      [assetPath]: {
        source: cand.description_url,
        artist: cand.artist,
        license: cand.license_short,
        license_url: cand.license_url,
        license_verified: true,
        original_dimensions: `${cand.width}x${cand.height}`,
      },
    });
    saveNow();
    renderTab();
    refreshPreview();
    refreshCheck();
    toast('선택한 Wikimedia Commons 사진과 출처·라이선스 표기를 함께 반영했습니다.');
  } catch (e) {
    toast('사진을 가져오지 못했습니다(원문 페이지에서 직접 내려받아 올려 주세요): ' + e.message, 'bad');
  }
}

function renderCommonsFinderPanel() {
  const d = state.data || {};
  const titlePreview = (tl(d.title) || '행사 제목 미리보기').split('\n')[0];
  const qInput = h('input', { type: 'search', class: 'f-input', placeholder: '직접 검색어 입력 (비우면 개최 장소·계절로 자동 검색, 예: Seoul National University Gwanak campus)' });
  const bySaCheck = h('input', { type: 'checkbox', id: 'commons-allow-bysa' });
  const res = state.commonsResults;

  const panel = h('div', { class: 'box', style: 'margin-top:14px;border-color:#0f766e;background:#f0fdfa' }, [
    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [
      h('h3', { style: 'margin:0', text: '무료 공개 사진 찾기 (Wikimedia Commons · 권리·해상도 검증)' }),
      h('button', { type: 'button', class: 'mini', text: '닫기', onclick: () => { state.showImageFinder = false; renderTab(); } }),
    ]),
    h('p', { class: 'f-help', style: 'margin:6px 0 10px', text: 'CC0·퍼블릭 도메인·CC BY 사진을 우선 선별하며, 역·병원·시위·문서 스캔 노이즈를 걸러냅니다. 후보 위에 실제 행사 제목을 웹·휴대폰·포스터 비율로 얹어 보고 필요한 1장만 가져옵니다.' }),
    h('div', { class: 'key-row' }, [
      qInput,
      h('button', {
        type: 'button', class: 'btn-sm', disabled: state.commonsLoading ? true : null,
        text: state.commonsLoading ? '검색 중…' : '공개 사진 검색',
        onclick: () => runCommonsBrowserSearch(qInput.value, bySaCheck.checked),
      }),
    ]),
    h('div', { style: 'margin-top:6px' }, [
      h('span', { class: 'chip' }, [bySaCheck, h('label', { for: 'commons-allow-bysa', text: 'CC BY-SA(동일조건변경허락) 후보도 포함해 보기' })]),
    ]),
  ]);

  if (res) {
    if (res.note) {
      panel.appendChild(h('div', { class: 'msg ' + (res.status === 'ok' ? 'ok-box' : 'warn'), style: 'margin-top:10px', text: res.note }));
    }
    if (res.candidates && res.candidates.length) {
      const grid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;margin-top:12px' });
      res.candidates.forEach((c) => {
        grid.appendChild(h('div', { style: 'background:#fff;border:1px solid #cbd5e1;border-radius:6px;padding:10px;display:flex;flex-direction:column;gap:8px' }, [
          // 웹(16:9) · 모바일/포스터 비율 제목 오버레이 미리보기
          h('div', { style: 'position:relative;height:132px;overflow:hidden;border-radius:4px;background:#1e293b' }, [
            h('img', { src: c.thumb_url, alt: c.object_name, style: 'width:100%;height:100%;object-fit:cover' }),
            h('div', { style: 'position:absolute;inset:auto 0 0 0;padding:8px 10px;background:linear-gradient(transparent,rgba(15,23,42,0.82));color:#fff;font-size:0.82rem;font-weight:700', text: titlePreview }),
          ]),
          h('div', { style: 'font-size:0.82rem;font-weight:700;color:#0f172a', text: c.object_name }),
          h('div', { style: 'font-size:0.76rem;color:#475569;line-height:1.4' }, [
            `저작자: ${c.artist || '표기 확인'} · ${c.license_short} · 원본 ${c.width}×${c.height}px (A2 가로띠 ${c.ppi ? c.ppi.ppi_w : '?'} ppi)`,
            ' · ',
            h('a', { href: c.description_url, target: '_blank', rel: 'noopener', text: '원문·권리 확인 ↗' }),
          ]),
          h('button', { type: 'button', class: 'btn-sm', text: '이 사진과 출처 표기 채택', onclick: () => adoptCommonsCandidate(c) }),
        ]));
      });
      panel.appendChild(grid);
    }
    if (res.rejected && res.rejected.length) {
      panel.appendChild(h('details', { style: 'margin-top:10px;font-size:0.8rem;color:#475569' }, [
        h('summary', { text: `기준 미충족으로 자동 제외한 후보 ${res.rejected.length}건 보기` }),
        h('ul', { style: 'margin:6px 0 0;padding-left:18px' }, res.rejected.map((r) => h('li', { text: `${r.object_name}: ${r.reject_reason}` }))),
      ]));
    }
  }
  return panel;
}

function renderNanoBananaPromptBox() {
  const outArea = h('textarea', { class: 'f-input f-mono', rows: 4, readonly: true, placeholder: '"원화 지시문 만들기"를 누르면 개인정보·연락처가 제외된 순수 원화 프롬프트가 생성됩니다.' });
  const editNoteIn = h('input', { type: 'text', class: 'f-input', placeholder: '수정 지시문 (선택 — 예: 상단 제목 위치에 닿는 어두운 가지를 아래로 옮기고 여백을 넓힌다)' });
  const costSummary = h('div', { class: 'f-help', style: 'margin-top:6px', text: '표준 출력 단가 참고(2026-12-14 gemini-nano-banana-3 기준, 총액 보장값 아님): 1K $0.0336 · 2K $0.0504 · 4K $0.1130 · 8K $0.3402 (예: 1K 시안 3장 + 4K 최종 1장 = $0.2138).' });
  const importInput = h('input', {
    type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'hidden-file',
    onchange: async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      const ext = (f.name.split('.').pop() || 'png').toLowerCase();
      const assetPath = `assets/original-artwork.${ext}`;
      pushDesignUndo('완성 원화 가져오기');
      await E.putAsset(assetPath, new Uint8Array(await f.arrayBuffer()), f.type || 'image/png');
      state.data.web_style = 'scene';
      const sd = ensureSceneDesignObj();
      sd.scene_mode = 'custom-artwork-scene';
      sd.prefer_hero_artwork = true;
      state.data.hero = Object.assign({}, state.data.hero || {}, { image: assetPath });
      saveNow(); renderTab(); refreshPreview(); refreshCheck();
      toast('완성된 원화를 불러와 제목·기준선과 합성했습니다. 마음에 들지 않으면 "되돌리기"로 즉시 복구할 수 있습니다.');
      ev.target.value = '';
    },
  });

  return h('details', { class: 'f-group f-collapse', style: 'margin-top:14px' }, [
    h('summary', { class: 'f-collapse-sum' }, [
      h('span', { class: 'f-collapse-title', text: '선택형 원화 지시문 내보내기 · 완성 원화 가져오기 (Nano Banana 3 호환 · 공개 페이지 키 입력 없음)' }),
      h('span', { class: 'f-collapse-hint', text: '선택 기능' }),
    ]),
    h('div', { class: 'f-collapse-body' }, [
      h('p', { class: 'f-help', style: 'margin-top:0', text: '공개 GitHub Pages 에서는 보안을 위해 유료 이미지 API 키를 입력받지 않습니다. 대신 ① 개인정보·연락처·명단이 제거된 순수 배경 원화 지시문을 내보내거나, ② 완성된 원화 이미지를 가져와 정확한 제목·날짜·QR 레이어와 합성할 수 있습니다. (로컬 Mac 에서는 GEMINI_API_KEY 환경변수로 scripts/nano_banana.py 를 실행합니다.)' }),
      costSummary,
      h('label', { class: 'f-label', style: 'margin-top:8px' }, ['렌더링 검토 후 부분 수정 지시 (선택)', editNoteIn]),
      h('div', { class: 'row', style: 'margin:8px 0' }, [
        h('button', {
          type: 'button', class: 'btn-sm ghost', text: '원화 지시문 만들기',
          onclick: async () => {
            if (!E.isReady()) return toast('파이썬 엔진 준비 후 사용 가능합니다.');
            const r = await E.callJson('nano_banana_prompt_export', JSON.stringify(state.data), editNoteIn.value);
            outArea.value = r.prompt;
          },
        }),
        h('button', {
          type: 'button', class: 'btn-sm ghost', text: '지시문 복사',
          onclick: async () => {
            if (!outArea.value) return toast('먼저 "원화 지시문 만들기"를 눌러 주세요.');
            await navigator.clipboard.writeText(outArea.value);
            toast('원화 전용 프롬프트를 복사했습니다.');
          },
        }),
        h('button', { type: 'button', class: 'btn-sm', text: '완성 원화 이미지 가져오기', onclick: () => importInput.click() }),
        importInput,
      ]),
      outArea,
    ]),
  ]);
}

function renderThreeOverallDesignsPanel(opts = {}) {
  const { includePhotoPickerBelow = true, includeAdvancedDrawer = true } = opts;
  const d = state.data || {};
  const ed = d.editorial_design || {};
  const curType = state.studio.eventType || 'multi-multi-day';
  const recDesignId = RECOMMENDED_DESIGN_BY_EVENT_TYPE[curType] || 'photo-focus';
  const activeDesignId = resolveCurrentOverallDesignId(d);
  const hasActivePhoto = Boolean(d.hero && d.hero.image);

  const sec = h('section', { class: 'overall-design-3-box', id: 'overall-design-3-panel', 'aria-label': '전체 디자인 3종 선택' });
  sec.appendChild(h('div', { class: 'starter-head' }, [
    h('div', {}, [
      h('span', { class: 'starter-eyebrow', text: '② 전체 디자인' }),
      h('h3', { class: 'starter-title', text: '어떤 분위기로 보여드릴까요?' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '하나를 고르면 샘플 사진이 들어간 완성 시안이 오른쪽에 바로 나타나고, 바로 아래에서 다른 사진으로 바꿀 수 있습니다.' }),
    ]),
    state.undoStack.length > 0 ? h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      id: 'btn-undo-overall-design',
      text: '이전 디자인으로 되돌리기',
      onclick: undoDesignChange,
    }) : null,
  ]));

  const cardsGrid = h('div', { class: 'overall-design-3-grid', role: 'radiogroup', 'aria-label': '전체 디자인 3가지' });
  OVERALL_DESIGNS_3.forEach((od) => {
    const isSelected = activeDesignId === od.id;
    const isRecommended = recDesignId === od.id;
    const card = h('button', {
      type: 'button',
      role: 'radio',
      class: 'overall-design-card' + (isSelected ? ' is-selected' : ''),
      'data-overall-design': od.id,
      'aria-checked': isSelected ? 'true' : 'false',
      onclick: async () => {
        const t0 = performance.now();
        pushDesignUndo(`전체 디자인 선택 (${od.title})`);
        state.autoRecommend = false;
        state.studio.overallDesignPicked = true;
        state.data.web_style = 'editorial';
        const eo = ensureEditorialDesignObj();
        delete eo.folio;
        delete eo._explicit_no_photo;
        eo.overall_design_choice = od.id;
        eo.composition = od.composition;
        eo._user_locked_photo_comp = true;
        eo.visual_mode = 'photo';

        // 사진을 아직 고르지 않은 새 행사에는 대표 샘플 사진을 자동으로 즉시 적용 (§5, §7.1)
        if (!(state.data.hero && state.data.hero.image)) {
          await applyDefaultSamplePhotoIfBlankNewEvent(heroStudioHooks());
          // applyDefaultSamplePhotoIfBlankNewEvent 안에서 composition을 유지하도록 다시 고정
          eo.overall_design_choice = od.id;
          eo.composition = od.composition;
          eo._user_locked_photo_comp = true;
        }
        heroUiState.activeTab = 'gallery';
        state.lastZipAudit = null;
        ++state.changeSeq;
        saveNow();
        saveStudioMeta();
        syncCheckpointToolbar();
        const tBtn = Math.round(performance.now() - t0);
        renderNav();
        renderTab();
        refreshPreview({ immediate: true, tStart: t0, tBtn });
        refreshCheck();
      },
    }, [
      h('div', { class: 'od-card-top' }, [
        h('b', { class: 'od-card-title', text: od.title }),
        h('div', { class: 'od-card-badges' }, [
          isRecommended ? h('span', { class: 'od-badge-rec', text: '추천' }) : null,
          isSelected ? h('span', { class: 'od-badge-sel', text: '✓ 선택됨' }) : null,
        ]),
      ]),
      h('div', { class: 'od-card-thumb', html: od.thumbSvg }),
      h('p', { class: 'od-card-desc', text: od.desc }),
      h('span', { class: 'od-card-layout', text: od.layoutNote }),
    ]);
    cardsGrid.appendChild(card);
  });
  sec.appendChild(cardsGrid);

  // 전체 디자인을 고르면 바로 같은 지면 아래에 대표 사진 선택기(샘플 8장)가 즉시 열린다 (§5)
  const shouldShowInlinePhotos = includePhotoPickerBelow && (
    state.tab === 'wiz-theme'
    || state.studio.overallDesignPicked
    || Boolean(activeDesignId)
    || hasActivePhoto
    || Boolean(ed._explicit_no_photo)
  );
  if (shouldShowInlinePhotos) {
    sec.appendChild(renderHeroMediaSelectorPanel(heroStudioHooks()));
  }

  if (includeAdvancedDrawer) {
    const advOpen = Boolean(state.studio.advancedDrawerOpen || heroUiState.activeTab === 'ai-gen');
    const advBody = h('div', { class: 'f-collapse-body' });
    advBody.appendChild(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-bottom:12px' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-open-ai-hero-generator',
        text: 'AI로 대표 그림 만들기 (서울대 FactChat)',
        onclick: () => {
          state.studio.advancedDrawerOpen = true;
          heroUiState.activeTab = 'ai-gen';
          renderTab();
          document.getElementById('hero-studio-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        },
      }),
    ]));
    advBody.appendChild(renderLegacyAdvancedDesignControls(false));
    sec.appendChild(h('details', {
      class: 'f-group f-collapse advanced-design-drawer',
      id: 'advanced-design-drawer',
      open: advOpen ? 'open' : null,
      ontoggle: (ev) => { state.studio.advancedDrawerOpen = ev.currentTarget.open; },
    }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '다른 방법 · 세부 디자인 조정 (AI 그림 · 픽토그램 · 색상 · 글꼴 · Folio · 구형 테마)' }),
        h('span', { class: 'f-collapse-hint', text: '고급 설정' }),
      ]),
      advBody,
    ]));
  }
  return sec;
}

function renderUnifiedDesignPicker(isFullMode) {
  if (!isFullMode) {
    return renderThreeOverallDesignsPanel({ includePhotoPickerBelow: true, includeAdvancedDrawer: true });
  }
  const box = h('div', { class: 'design-unified-full' });
  box.appendChild(renderThreeOverallDesignsPanel({ includePhotoPickerBelow: true, includeAdvancedDrawer: false }));
  box.appendChild(renderLegacyAdvancedDesignControls(true));
  return box;
}

function renderLegacyAdvancedDesignControls(isFullMode) {
  const d = state.data || {};
  const curStyle = d.web_style || 'default';
  const rec = recommendWebStyleLocal(d);
  state.recInfo = rec;
  const sd = (d.scene_design && typeof d.scene_design === 'object') ? d.scene_design : {};
  const curSceneMode = sd.scene_mode || 'auto';
  const isLocked = Boolean(d._design_record && d._design_record.locked);
  const isScene = curStyle === 'scene';

  const wrap = h('div', { class: 'design-unified' });

  const folios = [
    ['wave', '파동', '학회 · 심포지엄', '#233be5'],
    ['fold', '접지', '워크숍 · 실습', '#ad3014'],
    ['orbit', '궤도', '세미나 · 강연', '#006351'],
  ];
  const activeFolio = curStyle === 'editorial' && d.editorial_design?.folio;
  const clearFolioAndRestore = (eo) => {
    if (!eo || !eo.folio) return;
    delete eo.folio;
    const snap = eo._pre_folio_snapshot;
    if (snap && typeof snap === 'object') {
      if (snap.composition) eo.composition = snap.composition; else eo.composition = 'auto';
      if (snap.visual_mode) eo.visual_mode = snap.visual_mode; else delete eo.visual_mode;
      if (snap.artwork_mode) eo.artwork_mode = snap.artwork_mode; else delete eo.artwork_mode;
      if (snap.title_font) eo.title_font = snap.title_font; else eo.title_font = 'auto';
      if (snap.accent) eo.accent = snap.accent; else delete eo.accent;
      delete eo._pre_folio_snapshot;
    } else {
      delete eo.accent;
      if (eo.visual_mode === 'typographic') eo.visual_mode = 'auto';
      if (eo.artwork_mode === 'typographic') delete eo.artwork_mode;
    }
  };
  wrap._clearFolioAndRestore = clearFolioAndRestore;
  wrap.appendChild(h('section', { class: 'folio-picker' }, [
    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [
      h('h3', { text: '사진 없이 시작하는 표지 (Folio 3종)' }),
      activeFolio ? h('button', {
        type: 'button', class: 'mini', text: '표지 해제 · 이전 사진/배색 복원',
        onclick: () => {
          pushDesignUndo('Folio 표지 해제');
          clearFolioAndRestore(ensureEditorialDesignObj());
          state.lastZipAudit = null;
          ++state.changeSeq;
          saveNow(); syncCheckpointToolbar(); renderNav(); renderTab(); refreshPreview({ immediate: true }); refreshCheck();
        },
      }) : null,
    ]),
    h('p', { text: '한 가지를 고르면 제목과 일정이 바로 적용됩니다. 모바일에서는 제목 → 일시·장소·행동 버튼 → 그래픽 순으로 읽히며, 기존 사진과 배색 설정은 그대로 보관됩니다.' }),
    h('div', { class: 'folio-options' }, folios.map(([key, name, use, color]) =>
      h('button', {
        type: 'button', 'aria-pressed': String(activeFolio === key), style: '--print:' + color,
        onclick: () => {
          pushDesignUndo('표지 선택 전');
          state.autoRecommend = false;
          d.web_style = 'editorial';
          const eo = ensureEditorialDesignObj();
          if (activeFolio === key) {
            clearFolioAndRestore(eo);
          } else {
            if (!eo.folio) {
              eo._pre_folio_snapshot = {
                composition: eo.composition,
                visual_mode: eo.visual_mode,
                artwork_mode: eo.artwork_mode,
                title_font: eo.title_font,
                accent: eo.accent,
              };
            }
            Object.assign(eo, {
              folio: key, composition: 'monograph-ledger', visual_mode: 'typographic',
              artwork_mode: 'typographic', title_font: 'sans', accent: color,
            });
          }
          state.lastZipAudit = null;
          ++state.changeSeq;
          saveNow(); syncCheckpointToolbar(); renderNav(); renderTab(); refreshPreview({ immediate: true }); refreshCheck();
          document.querySelector('.folio-options [aria-pressed="true"]')?.focus({ preventScroll: true });
        },
      }, [
        h('img', { src: 'web/' + key + '.svg', alt: '' }),
        h('b', { text: name + (activeFolio === key ? ' ✓' : '') }),
        h('span', { text: use }),
      ])
    )),
    state.undoStack.length ? h('button', { type: 'button', class: 'btn-sm ghost', text: '직전 디자인으로 되돌리기', onclick: undoDesignChange }) : null,
  ]));

  // 1) 결과 중심 4대 조작 막대: '추천안 보기', '다른 이미지 찾기', '이 디자인 유지', '문구만 변경' (+ 되돌리기)
  wrap.appendChild(h('div', { class: 'rec-banner', style: 'flex-direction:column;align-items:stretch;gap:10px' }, [
    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap' }, [
      h('div', { class: 'rec-banner-top' }, [
        h('span', { class: 'badge ok', style: 'margin-left:0', text: activeFolio ? '그래픽 표지 적용 중' : isScene ? '행사 맞춤 장면 조판 적용 중' : `기존 호환 양식 (${curStyle})` }),
        isLocked ? h('span', { class: 'badge warn', text: '디자인 유지 고정됨' }) : null,
      ]),
      state.designUndo ? h('button', { type: 'button', class: 'btn-sm ghost', text: '되돌리기', onclick: undoDesignChange }) : null,
    ]),
    h('p', { class: 'rec-reason', style: 'margin:0', text: `주제 표현: ${rec.reason}` }),
    h('p', { class: 'f-help', style: 'margin:0', text: `장소·분위기: ${rec.placeReason}` }),
    h('div', { class: 'row', style: 'margin-top:4px' }, [
      h('button', {
        type: 'button', class: 'btn-sm' + (isScene && curSceneMode === 'auto' ? '' : ' ghost'),
        text: '추천안 보기',
        onclick: () => {
          pushDesignUndo('추천안 보기');
          state.data.web_style = 'scene';
          const sObj = ensureSceneDesignObj();
          sObj.scene_mode = 'auto';
          if (state.data._design_record) state.data._design_record.locked = false;
          saveNow(); renderNav(); renderTab(); refreshPreview(); refreshCheck();
          toast('행사 원고에 맞춘 추천 대표 장면을 적용했습니다.');
        },
      }),
      h('button', {
        type: 'button', class: 'btn-sm ghost',
        text: '다른 이미지 찾기',
        onclick: () => {
          state.showImageFinder = !state.showImageFinder;
          renderTab();
          if (state.showImageFinder && !state.commonsResults) runCommonsBrowserSearch('', false);
        },
      }),
      h('button', {
        type: 'button', class: 'btn-sm' + (isLocked ? '' : ' ghost'),
        text: isLocked ? '✓ 이 디자인 유지 중' : '이 디자인 유지',
        onclick: () => lockCurrentDesign(false),
      }),
      h('button', {
        type: 'button', class: 'btn-sm ghost',
        text: '문구만 변경 →',
        onclick: () => lockCurrentDesign(true),
      }),
    ]),
  ]));

  if (state.showImageFinder) {
    wrap.appendChild(renderCommonsFinderPanel());
  }

  // 1-B) conference-site 3.0 편집 아키텍처 (제목 면·대표 소재·공간 배분·본문 진입 독립 조판)
  const isEditorial = curStyle === 'editorial';
  const edObj = (d.editorial_design && typeof d.editorial_design === 'object') ? d.editorial_design : {};
  const curEdComp = edObj.composition || 'auto';
  const edBox = h('div', { class: 'box nearby-controls', style: 'margin-top:14px' }, [
    h('h3', { style: 'margin:0 0 6px', text: '편집 디자인 3.0 구성 선택 (권장 — 실사진·순수 활자 겸용)' }),
    h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '색상만 바꾸는 대신 제목 면·사진/주제 그림 구도·본문 진입 구조가 독립적으로 달라집니다. 권리 미확인(검토 대기) 사진은 미리보기에서만 보이고 공개 ZIP에서는 활자 대체 표지로 자동 전환됩니다.' }),
    (() => {
      const curVm = edObj.visual_mode || 'auto';
      const hasHeroPhoto = Boolean(d.hero && d.hero.image && !String(d.hero.image).endsWith('.svg'));
      const reasonTxt = curVm === 'illustration'
        ? '사진 폴더를 불러오지 않고 학회 제목·세션 연구 내용을 분석해 직접 제작한 순수 벡터 도판과 세션 픽토그램을 배치합니다 ($0.00).'
        : (curVm === 'photo'
          ? (hasHeroPhoto ? '허용된 행사 사진을 중심으로 조판합니다.' : '선택된 사진이 없어 활자 중심 조판으로 안전하게 대체됩니다.')
          : (curVm === 'typographic'
            ? '사진과 대표 그림을 생략하고 제목과 일정 정보 위계만으로 조판합니다.'
            : (hasHeroPhoto ? '추천 이유: 등록된 행사 장소 사진이 확인되어 기존 사진 중심 구도를 우선 유지합니다.' : '추천 이유: 승인된 실사진이 없어 무관한 캠퍼스 사진 대신 학회 주제·세션 기반 벡터 일러스트 도판을 추천합니다.')));
      const curArtMode = edObj.artwork_mode || ((d.artwork_manifest && d.artwork_manifest.artwork_mode) || 'approved_original');
      const curLifeState = (d.artwork_manifest && d.artwork_manifest.lifecycle_state) || 'missing';
      const curApproval = (d.artwork_manifest && d.artwork_manifest.design_approval_status) || 'pending';
      const artModeChoices = [
        ['approved_original', '승인 원화 사용'],
        ['create_new', '새 그림 제작'],
        ['import_custom', '직접 가져오기'],
        ['typographic', '활자 중심'],
      ];
      const vmModes = [
        ['auto', '자동 (추천)'],
        ['photo', '사진 사용'],
        ['illustration', '검증 수학 도판 / 원화'],
        ['typographic', '활자 중심'],
      ];
      const setVm = (m) => {
        pushDesignUndo('시각 제작 방식 변경');
        state.data.web_style = 'editorial';
        const eo = ensureEditorialDesignObj();
        if (eo.folio) wrap._clearFolioAndRestore(eo); eo.visual_mode = m;
        if (m === 'illustration') eo.composition = 'illustrated-plate';
        else if (m === 'typographic') eo.composition = 'monograph-ledger';
        else if (eo.composition === 'illustrated-plate' && m === 'photo') eo.composition = 'auto';
        saveNow(); renderNav(); renderTab(); refreshPreview(); refreshCheck();
      };
      return h('div', { class: 'f-group', style: 'margin:0 0 12px;padding:10px 12px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px' }, [
        h('div', { style: 'font-weight:700;font-size:0.86rem;margin-bottom:6px', text: `v4.3 대표 원화 방식 (${curArtMode}) · 원화 상태: ${curLifeState} · 사용자 디자인 승인: ${curApproval === 'approved' ? '승인' : '대기'}` }),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-bottom:8px' }, artModeChoices.map(([aid, albl]) =>
          h('button', {
            type: 'button',
            class: 'btn-sm' + (curArtMode === aid ? '' : ' ghost'),
            text: albl,
            onclick: () => {
              pushDesignUndo('대표 원화 방식 변경');
              state.data.web_style = 'editorial';
              const eo = ensureEditorialDesignObj();
              if (eo.folio) wrap._clearFolioAndRestore(eo); eo.artwork_mode = aid;
              if (aid === 'typographic') { eo.visual_mode = 'typographic'; eo.composition = 'monograph-ledger'; }
              else if (eo.visual_mode === 'typographic') { eo.visual_mode = 'auto'; eo.composition = 'auto'; }
              saveNow(); renderNav(); renderTab(); refreshPreview(); refreshCheck();
            },
          })
        )),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-bottom:6px' }, vmModes.map(([id, lbl]) =>
          h('button', { type: 'button', class: 'btn-sm' + (curVm === id ? '' : ' ghost'), text: lbl, onclick: () => setVm(id) })
        )),
        h('p', { class: 'f-help', style: 'margin:0 0 8px;color:#1e293b', text: reasonTxt }),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button', class: 'btn-sm ghost',
            text: (edObj.session_pictograms === false ? '세션 픽토그램: 꺼짐' : '세션 픽토그램: 켜짐'),
            onclick: () => {
              state.data.web_style = 'editorial';
              const eo = ensureEditorialDesignObj();
              eo.session_pictograms = (eo.session_pictograms === false);
              saveNow(); renderTab(); refreshPreview();
            },
          }),
          h('button', {
            type: 'button', class: 'btn-sm ghost',
            text: '대표 그림만 다시 만들기 ($0.00)',
            onclick: async () => {
              if (!state.py) return toast('파이썬 엔진 준비 중입니다.');
              state.py.globals.set('_ti_in', JSON.stringify(state.data));
              const raw = state.py.runPython('bridge.topic_illustration_regenerate_one(_ti_in, "hero")');
              const parsed = JSON.parse(raw);
              state.data = parsed.updated_data;
              state.data.web_style = 'editorial';
              ensureEditorialDesignObj().visual_mode = 'illustration';
              saveNow(); renderTab(); refreshPreview();
              toast('대표 벡터 도판만 새로 제작했으며 이전 버전은 복원 이력에 보관했습니다.');
            },
          }),
          h('button', {
            type: 'button', class: 'btn-sm ghost',
            text: '내 SVG 파일로 교체',
            onclick: () => {
              const inp = document.createElement('input');
              inp.type = 'file';
              inp.accept = '.svg,image/svg+xml';
              inp.onchange = async () => {
                const file = inp.files && inp.files[0];
                if (!file || !state.py) return;
                const txt = await file.text();
                try {
                  state.py.globals.set('_ti_in', JSON.stringify(state.data));
                  state.py.globals.set('_ti_svg', txt);
                  const raw = state.py.runPython('bridge.topic_illustration_replace_svg(_ti_in, "hero", _ti_svg)');
                  const parsed = JSON.parse(raw);
                  state.data = parsed.updated_data;
                  state.data.web_style = 'editorial';
                  ensureEditorialDesignObj().visual_mode = 'illustration';
                  saveNow(); renderTab(); refreshPreview();
                  toast('외부 SVG 살균 검증을 거쳐 대표 그림을 교체했습니다.');
                } catch (err) {
                  toast('SVG 교체 거부: ' + err.message);
                }
              };
              inp.click();
            },
          }),
          h('button', {
            type: 'button', class: 'btn-sm ghost',
            text: '이전 버전 복원',
            onclick: () => {
              if (!state.py) return;
              try {
                state.py.globals.set('_ti_in', JSON.stringify(state.data));
                const raw = state.py.runPython('bridge.topic_illustration_restore(_ti_in, "hero")');
                const parsed = JSON.parse(raw);
                state.data = parsed.updated_data;
                saveNow(); renderTab(); refreshPreview();
                toast('직전 승인 그림으로 복원했습니다.');
              } catch (err) {
                toast('복원할 이전 버전 이력이 없습니다.');
              }
            },
          }),
          h('button', {
            type: 'button', class: 'btn-sm ghost',
            text: '한국어 생성 문안 복사 ($0.00)',
            onclick: async () => {
              if (!state.py) return;
              state.py.globals.set('_ti_in', JSON.stringify(state.data));
              const raw = state.py.runPython('bridge.topic_illustration_plan(_ti_in)');
              const parsed = JSON.parse(raw);
              if (navigator.clipboard && parsed.prompt_ko) {
                await navigator.clipboard.writeText(parsed.prompt_ko);
                toast('연사 개인정보가 제외된 한국어 일러스트 문안을 클립보드에 복사했습니다.');
              }
            },
          }),
        ]),
      ]);
    })(),
    h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:8px;margin-bottom:10px' },
      EDITORIAL_GALLERY_CHOICES.map((ch) => {
        const on = !activeFolio && isEditorial && curEdComp === ch.id;
        return h('button', {
          type: 'button',
          class: 'theme-card' + (on ? ' on' : ''),
          'aria-pressed': on ? 'true' : 'false',
          style: 'text-align:left;padding:10px 12px;display:flex;flex-direction:column;gap:3px;min-height:68px',
          onclick: () => {
            pushDesignUndo('편집 3.0 구성 변경');
            state.data.web_style = 'editorial';
            const eo = ensureEditorialDesignObj();
            if (eo.folio) wrap._clearFolioAndRestore(eo); eo.composition = ch.id;
            saveNow(); renderNav(); renderTab(); refreshPreview(); refreshCheck();
          },
        }, [
          h('b', { style: 'font-size:0.88rem;color:#111827', text: ch.title + (on ? ' ✓' : '') }),
          h('span', { style: 'font-size:0.77rem;color:#4b5563;line-height:1.35', text: ch.sub }),
        ]);
      })
    ),
    h('details', { class: 'f-group f-collapse', style: 'margin-top:6px' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '고급 편집 설정 (제목 서체 명조/고딕 · 지면 종이색 · 사진 공개 승인 상태)' }),
        h('span', { class: 'f-collapse-hint', text: '선택' }),
      ]),
      h('div', { class: 'f-collapse-body row', style: 'gap:10px;flex-wrap:wrap;padding-top:8px' }, [
        h('button', { type: 'button', class: 'btn-sm ghost', text: '제목 서체: 명조(Serif)', onclick: () => { state.data.web_style = 'editorial'; ensureEditorialDesignObj().title_font = 'serif'; saveNow(); renderTab(); refreshPreview(); } }),
        h('button', { type: 'button', class: 'btn-sm ghost', text: '제목 서체: 고딕(Sans)', onclick: () => { state.data.web_style = 'editorial'; ensureEditorialDesignObj().title_font = 'sans'; saveNow(); renderTab(); refreshPreview(); } }),
        h('button', { type: 'button', class: 'btn-sm ghost', text: '지면: 따뜻한 종이색', onclick: () => { state.data.web_style = 'editorial'; ensureEditorialDesignObj().paper_tone = 'warm-paper'; saveNow(); renderTab(); refreshPreview(); } }),
        h('button', { type: 'button', class: 'btn-sm ghost', text: '지면: 차가운 회백색', onclick: () => { state.data.web_style = 'editorial'; ensureEditorialDesignObj().paper_tone = 'cool-ash'; saveNow(); renderTab(); refreshPreview(); } }),
      ]),
    ]),
    (() => {
      const mObj = (d.motion && typeof d.motion === 'object') ? d.motion : null;
      const curMode = mObj ? (mObj.mode || 'auto') : 'auto';
      const setMotionMode = (modeVal) => {
        pushDesignUndo('화면 움직임 설정 변경');
        if (!state.data.motion || typeof state.data.motion !== 'object') {
          state.data.motion = { version: 1, mode: modeVal, motif: 'auto', introMs: 900, scrollTarget: 'program', mobile: 'short', fallback: 'static' };
        } else {
          state.data.motion.mode = modeVal;
        }
        saveNow(); renderTab(); refreshPreview(); refreshCheck();
      };
      return h('div', { style: 'margin-top:10px;padding-top:10px;border-top:1px solid #e5e7eb' }, [
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [
          h('b', { style: 'font-size:0.86rem', text: '첫 화면 연결 움직임 (방문자 OS 움직임 감소 설정 항상 우선)' }),
          h('div', { class: 'row', style: 'gap:6px' }, [
            h('button', { type: 'button', class: 'btn-sm' + (curMode === 'auto' ? '' : ' ghost'), text: '자동 (권장)', onclick: () => setMotionMode('auto') }),
            h('button', { type: 'button', class: 'btn-sm' + (curMode === 'off' ? '' : ' ghost'), text: '움직임 없음 (정지본 비교)', onclick: () => setMotionMode('off') }),
            h('button', { type: 'button', class: 'btn-sm' + (curMode === 'custom' ? '' : ' ghost'), text: '직접 조정', onclick: () => setMotionMode('custom') }),
            h('button', { type: 'button', class: 'btn-sm ghost', text: '다시 보기 ↻', onclick: () => refreshPreview() }),
          ]),
        ]),
        curMode === 'custom' ? h('details', { class: 'f-group f-collapse', style: 'margin-top:8px' }, [
          h('summary', { class: 'f-collapse-sum' }, [
            h('span', { class: 'f-collapse-title', text: '움직임 세부 조정 (연출 모티프 · 도입 시간 0~1200ms)' }),
            h('span', { class: 'f-collapse-hint', text: '펼치기' }),
          ]),
          h('div', { class: 'f-collapse-body row', style: 'gap:8px;flex-wrap:wrap;padding-top:8px' }, [
            h('button', { type: 'button', class: 'btn-sm ghost', text: '창 간격 → 시간표 기준선', onclick: () => { state.data.motion.motif = 'window-rule'; saveNow(); refreshPreview(); } }),
            h('button', { type: 'button', class: 'btn-sm ghost', text: '정문 하단 사선 정돈', onclick: () => { state.data.motion.motif = 'gate-diagonal'; saveNow(); refreshPreview(); } }),
            h('button', { type: 'button', class: 'btn-sm ghost', text: '도입 900ms', onclick: () => { state.data.motion.introMs = 900; saveNow(); refreshPreview(); } }),
            h('button', { type: 'button', class: 'btn-sm ghost', text: '도입 생략(스크롤 선만)', onclick: () => { state.data.motion.introMs = 0; saveNow(); refreshPreview(); } }),
          ]),
        ]) : null,
      ]);
    })(),
  ]);
  wrap.appendChild(edBox);

  // 2) 대표 장면 방향 선택 및 보유 사진·초점·로고·강조색 조정
  const controlsBox = h('div', { class: 'box nearby-controls', style: 'margin-top:16px' }, [
    h('h3', { style: 'margin:0 0 8px', text: '대표 장면 방향 및 사진·로고 조정' }),
    h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '컨셉이나 프롬프트를 직접 입력할 필요가 없습니다. 다른 장면 느낌을 시험해 보고 싶을 때만 아래 방향을 눌러 우측 실시간 화면과 비교하세요.' }),
  ]);

  const sceneGrid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:8px;margin-bottom:14px' },
    SCENE_GALLERY_CHOICES.map((ch) => {
      const on = isScene && curSceneMode === ch.id;
      return h('button', {
        type: 'button',
        class: 'theme-card' + (on ? ' on' : ''),
        'aria-pressed': on ? 'true' : 'false',
        style: 'text-align:left;padding:10px 12px;display:flex;flex-direction:column;gap:3px;min-height:68px',
        onclick: () => {
          pushDesignUndo('장면 변경');
          state.data.web_style = 'scene';
          const sObj = ensureSceneDesignObj();
          sObj.scene_mode = ch.id;
          saveNow(); renderNav(); renderTab(); refreshPreview(); refreshCheck();
        },
      }, [
        h('b', { style: 'font-size:0.88rem;color:#111827', text: ch.title + (on ? ' ✓' : '') }),
        h('span', { style: 'font-size:0.77rem;color:#4b5563;line-height:1.35', text: ch.sub }),
      ]);
    })
  );
  controlsBox.appendChild(sceneGrid);

  const subFieldsBox = h('div', { class: 'form' });
  renderFields(subFieldsBox, [
    {
      type: 'group', key: 'hero', label: '보유 사진 · 원화 직접 올리기 (선택 — 주최 기관 허락이 확인된 이미지)', fields: [
        { type: 'asset', key: 'image', label: '대표 이미지 파일', accept: 'image/*', fixedName: 'hero', help: '사진을 올리고 위에서 "직접 선택한 사진·원화 장면"을 고르면 제목과 한 장면으로 배치됩니다.' },
        { type: 'bi', key: 'credit', label: '출처·저작자·라이선스 표기 (웹과 인쇄 포스터 하단에 함께 표시)' },
      ],
    },
    {
      type: 'group', key: 'logo', label: '기관 공식 로고 (선택 — 권한이 확인된 파일만)', collapsible: !isFullMode, fields: [
        { type: 'asset', key: 'src', label: '공식 로고 파일', accept: 'image/*', fixedName: 'logo' },
        { type: 'bi', key: 'alt', label: '로고 대체 텍스트 (기관명)' },
      ],
    },
    { type: 'check', key: 'calendar_ics', label: '일정 달력 파일(assets/conference.ics) 함께 생성·배포' },
    ...(isFullMode ? [{ type: 'select', key: 'email_protection', label: '이메일 보호', options: [['captcha', '확인 숫자 입력 후 보이기 (권장)'], ['none', '그냥 보이기 (권장하지 않음)']] }] : []),
  ], ctx());
  controlsBox.appendChild(subFieldsBox);
  wrap.appendChild(controlsBox);

  // 3) 선택형 Nano Banana 3 호환 프롬프트 내보내기 / 원화 가져오기 (공개 페이지 키 입력창 없음!)
  wrap.appendChild(renderNanoBananaPromptBox());

  // 4) 기존 호환 양식 (기존 행사 열기 호환용)
  const legacyOpen = !isScene;
  const legacyCards = LEGACY_SAMPLE_META.map((m) => {
    const on = curStyle === m.id;
    return h('button', {
      type: 'button',
      class: 'theme-card' + (on ? ' on' : ''),
      'aria-pressed': on ? 'true' : 'false',
      style: 'text-align:left;padding:11px;display:flex;flex-direction:column;gap:4px;min-height:88px;',
      onclick: () => selectWebStyle(m.id, m.title),
    }, [
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;width:100%;gap:6px' }, [
        h('span', { class: 'ts', style: 'font-weight:700', text: m.tag }),
        h('span', { class: 'sw' }, m.swatch.map((c) => h('i', { style: `background:${c}` }))),
      ]),
      h('b', { style: 'font-size:0.88rem;color:#111827', text: m.title + (on ? ' ✓' : '') }),
      h('span', { style: 'font-size:0.78rem;color:#4b5563;line-height:1.35', text: m.desc }),
    ]);
  });
  wrap.appendChild(h('details', { class: 'f-group f-collapse', open: legacyOpen, style: 'margin-top:16px' }, [
    h('summary', { class: 'f-collapse-sum' }, [
      h('span', { class: 'f-collapse-title', text: '기존 호환 양식 열기 (이전 버전 행사 유지용)' }),
      h('span', { class: 'f-collapse-hint', text: legacyOpen ? '현재 사용 중' : '펼치기' }),
    ]),
    h('div', { class: 'f-collapse-body' }, [
      h('p', { class: 'f-help', style: 'margin-top:0', text: '이전에 만든 행사를 원래 레이아웃 그대로 유지할 때만 사용합니다. 기존 행사를 열었을 때는 저장된 레이아웃을 자동으로 바꾸지 않습니다.' }),
      h('div', { class: 'theme-grid', style: 'grid-template-columns:repeat(auto-fill,minmax(205px,1fr));gap:10px' }, legacyCards),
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


function selectEventType(typeId, customModifiers = null) {
  const spec = EVENT_TYPE_BY_ID[typeId];
  if (!spec) return;
  const t0 = performance.now();
  pushDesignUndo(`행사 유형 변경 (${spec.title})`);
  state.studio.eventType = typeId;
  state.studio.modifiers = customModifiers ? cloneJson(customModifiers) : cloneJson(spec.modifiers);
  if (!state.data.web_style || state.autoRecommend) state.data.web_style = 'editorial';
  const eo = ensureEditorialDesignObj();
  Object.assign(eo, resolveEditorialFromModifiers(typeId, state.studio.modifiers));
  if (state.studio.modifiers.international) {
    state.previewLang = 'en';
  } else if (spec.lang_default) {
    state.previewLang = spec.lang_default;
  }
  syncPreviewLangButtons();
  ++state.changeSeq;
  saveNow();
  saveStudioMeta();
  syncCheckpointToolbar();
  const tBtn = Math.round(performance.now() - t0);
  renderNav();
  const panel = $('#panel');
  const prevScroll = panel ? panel.scrollTop : 0;
  renderTab();
  if (panel) panel.scrollTop = prevScroll;

  // 엔진 준비 전이거나 기본 샘플 상태이면 캐시된 HTML을 즉시(<30ms) 먼저 반영한 뒤 최종 동기화한다
  renderPreEngineCachedPreview(typeId, t0, tBtn);
  refreshPreview({ immediate: true, tStart: t0, tBtn });
  refreshCheck();
}

function updateStudioModifiers(patch) {
  const t0 = performance.now();
  pushDesignUndo('행사 구조 옵션 조정');
  state.studio.modifiers = Object.assign({}, state.studio.modifiers || {}, patch);
  const eo = ensureEditorialDesignObj();
  Object.assign(eo, resolveEditorialFromModifiers(state.studio.eventType, state.studio.modifiers));
  if (Object.prototype.hasOwnProperty.call(patch, 'international')) {
    state.previewLang = patch.international ? 'en' : 'ko';
    syncPreviewLangButtons();
  }
  ++state.changeSeq;
  saveNow();
  saveStudioMeta();
  syncCheckpointToolbar();
  const panel = $('#panel');
  const prevScroll = panel ? panel.scrollTop : 0;
  renderTab();
  if (panel) panel.scrollTop = prevScroll;
  refreshPreview({ immediate: true, tStart: t0, tBtn: Math.round(performance.now() - t0) });
}

function heroStudioHooks() {
  return {
    getState: () => state,
    pushDesignUndo,
    saveNow,
    syncCheckpointToolbar,
    renderNav,
    renderTab,
    refreshPreview,
    refreshCheck,
    fastPatchPreviewStyle,
    setDevice,
    undoDesignChange,
    toast,
    onOpenFactchatReadiness: () => {
      if (!['wiz-basic', 'start'].includes(state.tab)) {
        state.tab = state.mode === 'wizard' ? 'wiz-basic' : 'start';
        renderNav();
      }
      openReadinessCard('factchat', () => renderTab());
    },
  };
}

function renderEventTypeStarterPanel(opts = {}) {
  const curType = state.studio.eventType || 'solo-single';
  const curSpec = EVENT_TYPE_BY_ID[curType] || EVENT_TYPES_7[0];
  const mods = state.studio.modifiers || {};
  const isSample = state.studio.previewSampleMode === 'sample';
  const conflicts = detectManuscriptConflicts(state.data, mods, curType);
  const sampleRows = getSampleScheduleSummaryForType(curType);

  const box = h('section', { class: 'starter-studio-box', id: 'starter-event-types', 'data-path': 'studio.event_type' });

  box.appendChild(h('div', { class: 'starter-head' }, [
    h('div', {}, [
      h('span', { class: 'starter-eyebrow', text: '① 행사 형태' }),
      h('h3', { class: 'starter-title', text: '어떤 행사인가요?' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '강연·학회 형태를 고르면 제목, 연사, 날짜 탭과 시간표 구조가 오른쪽 화면에 바로 바뀝니다.' }),
    ]),
    opts.closable ? h('button', {
      type: 'button', class: 'mini', text: '접기 ✕',
      onclick: () => {
        state.studio.showQuickDrawer = false;
        const qb = $('#btn-quick-starter');
        if (qb) qb.setAttribute('aria-pressed', 'false');
        renderTab();
      },
    }) : null,
  ]));

  // 3묶음 ('연사 한 명' / '여러 연사' / '그 밖의 구성') 7종 카드 (§5)
  const groupsWrap = h('div', { class: 'starter-3groups-wrap' });
  EVENT_TYPE_GROUPS_3.forEach((grp) => {
    const grpCards = h('div', { class: 'starter-group-cards', role: 'group', 'aria-label': grp.title });
    grp.typeIds.forEach((tid) => {
      const t = EVENT_TYPE_BY_ID[tid];
      if (!t) return;
      const on = curType === t.id;
      grpCards.appendChild(h('button', {
        type: 'button',
        class: 'starter-type-card is-grouped' + (on ? ' is-selected' : ''),
        'data-event-type': t.id,
        'aria-pressed': on ? 'true' : 'false',
        onclick: () => selectEventType(t.id),
      }, [
        h('div', { class: 'st-thumb', html: t.thumbSvg }),
        h('div', { class: 'st-card-copy' }, [
          h('div', { class: 'st-title-row' }, [
            h('span', { class: 'st-title', text: t.title }),
            on ? h('span', { class: 'st-check-pill', text: '✓ 선택됨' }) : null,
          ]),
          h('span', { class: 'st-fit', text: t.fit }),
        ]),
      ]));
    });
    groupsWrap.appendChild(h('div', { class: 'starter-group-col' }, [
      h('div', { class: 'starter-group-head' }, [
        h('b', { text: grp.title }),
        h('span', { text: grp.desc }),
      ]),
      grpCards,
    ]));
  });
  box.appendChild(groupsWrap);

  // 선택한 유형에 대한 한 문장 설명 + 예시 시간표 요약 (§5)
  box.appendChild(h('div', { class: 'selected-type-preview-bar', id: 'selected-event-type-summary' }, [
    h('div', { class: 'stp-desc-col' }, [
      h('div', { class: 'stp-title' }, [
        h('span', { class: 'badge ok', style: 'margin-left:0;margin-right:6px', text: `현재 형태: ${curSpec.title}` }),
        h('span', { text: curSpec.diffNote }),
      ]),
    ]),
    sampleRows.length ? h('div', { class: 'stp-sched-mini', 'aria-label': '선택한 행사 형태의 예시 시간표' }, [
      h('span', { class: 'stp-sched-cap', text: '예시 시간표 구조' }),
      h('div', { class: 'stp-sched-chips' }, sampleRows.map((r) =>
        h('span', { class: 'stp-sched-chip', text: `${r.day ? r.day + ' ' : ''}${r.time} · ${r.title}` })
      )),
    ]) : null,
  ]));

  if (conflicts.length) {
    box.appendChild(h('div', { class: 'msg warn', style: 'margin:8px 0 0' }, [
      h('b', { text: '기존 원고 보존 안내: ' }),
      conflicts.join(' '),
    ]));
  }

  // 세부 조합(기간·인원·국제 여부·예시/내 원고)은 접힘 설정으로 분리해 나중에 언제든 바꿀 수 있게 보존 (§5)
  const modDetails = h('details', { class: 'f-group f-collapse starter-mod-details', style: 'margin-top:8px' }, [
    h('summary', { class: 'f-collapse-sum' }, [
      h('span', { class: 'f-collapse-title', text: '기간 · 인원 · 국제학회(한영) 세부 조합 바꾸기 (선택)' }),
      h('span', { class: 'f-collapse-hint', text: '나중에 변경 가능' }),
    ]),
    h('div', { class: 'f-collapse-body starter-modifiers' }, [
      h('div', { class: 'starter-mod-row' }, [
        h('span', { class: 'starter-mod-lbl', text: '세부 조합' }),
        h('div', { class: 'seg', role: 'group', 'aria-label': '연사 규모' }, [
          ['solo', '연사 1인'],
          ['multi', '연사 다인'],
        ].map(([val, lbl]) => h('button', {
          type: 'button',
          'aria-pressed': mods.speaker_scale === val ? 'true' : 'false',
          text: lbl,
          onclick: () => updateStudioModifiers({ speaker_scale: val }),
        }))),
        h('div', { class: 'seg', role: 'group', 'aria-label': '일정 규모' }, [
          ['single-talk', '단일 1회 강연'],
          ['single-day', '하루 일정'],
          ['multi-day', '여러 날 일정'],
        ].map(([val, lbl]) => h('button', {
          type: 'button',
          'aria-pressed': mods.day_scale === val ? 'true' : 'false',
          text: lbl,
          onclick: () => updateStudioModifiers({ day_scale: val }),
        }))),
        h('button', {
          type: 'button',
          class: 'mini',
          style: mods.small_scale ? 'background:var(--ink);color:#fff;border-color:var(--ink)' : '',
          'aria-pressed': mods.small_scale ? 'true' : 'false',
          text: (mods.small_scale ? '✓ ' : '') + '소규모·준비물 중심',
          onclick: () => updateStudioModifiers({ small_scale: !mods.small_scale }),
        }),
        h('button', {
          type: 'button',
          class: 'mini',
          style: mods.international ? 'background:var(--ink);color:#fff;border-color:var(--ink)' : '',
          'aria-pressed': mods.international ? 'true' : 'false',
          text: (mods.international ? '✓ ' : '') + '국제·한영 안내',
          onclick: () => updateStudioModifiers({ international: !mods.international }),
        }),
      ]),
      h('div', { class: 'starter-mod-row' }, [
        h('span', { class: 'starter-mod-lbl', text: '미리보기 원고' }),
        h('div', { class: 'seg', role: 'group', 'aria-label': '미리보기 예시와 내 원고 전환' }, [
          h('button', {
            type: 'button',
            'aria-pressed': isSample ? 'true' : 'false',
            text: '미리보기용 예시',
            onclick: () => {
              state.studio.previewSampleMode = 'sample';
              saveStudioMeta(); syncCheckpointToolbar(); ++state.changeSeq; renderTab(); refreshPreview({ immediate: true });
            },
          }),
          h('button', {
            type: 'button',
            'aria-pressed': !isSample ? 'true' : 'false',
            text: '내 원고로 보기',
            onclick: () => {
              state.studio.previewSampleMode = 'manuscript';
              saveStudioMeta(); syncCheckpointToolbar(); ++state.changeSeq; renderTab(); refreshPreview({ immediate: true });
            },
          }),
        ]),
      ]),
    ]),
  ]);
  box.appendChild(modDetails);
  return box;
}

function ctx() {
  return { root: () => state.data, mode: state.mode, openSet: state.openSet, themes: state.themes, changed };
}
function isDesignOnlyPath(joined) {
  return /^(theme|web_style|web_design|editorial_design|scene_design|hero|logo|photo_rights|_asset_rights|artwork_manifest|motion)(\.|$)/.test(joined);
}

function changed(path, opts) {
  ++state.changeSeq;
  state.comparingBefore = false;
  state.lastZipAudit = null;
  const joined = Array.isArray(path) && path.length ? path.join('.') : '';

  // 사용자가 실제 원고 칸에 내용을 입력하면 자동으로 '미리보기용 예시'에서 '내 원고로 보기'로 전환한다
  if (joined && !isDesignOnlyPath(joined) && state.studio.previewSampleMode === 'sample' && !isUserManuscriptBlank(state.data)) {
    state.studio.previewSampleMode = 'manuscript';
    saveStudioMeta();
  }

  if (state.autoRecommend && projectUiState.entryTrack !== 'edit' && !projectUiState.editHubActive) {
    const prevStyle = state.data && state.data.web_style;
    applyAutoRecommendation(state.data);
    if (prevStyle !== (state.data && state.data.web_style) && ['wiz-theme', 'design'].includes(state.tab)) {
      opts = Object.assign({}, opts, { structure: true });
    }
  } else {
    state.recInfo = recommendWebStyleLocal(state.data);
  }

  // 일정 수정 중에는 해당 날짜를, 등록 수정 중에는 등록 영역을 유지하되 사용자가 다른 곳을 보고 있을 때 매 글자마다 강제 스크롤하지 않는다
  if (joined) {
    if (joined.startsWith('registration')) {
      if (state.previewHash !== '#registration') navigatePreview('#registration');
    } else if (joined.startsWith('program')) {
      const mDay = joined.match(/^program\.(\d+)/);
      if (mDay && state.data && Array.isArray(state.data.program)) {
        const dayObj = state.data.program[Number(mDay[1])];
        if (dayObj && dayObj.date) state._editingProgramDate = dayObj.date;
      }
      if (previewMainTab(state.previewHash) !== '#program') navigatePreview('#program');
    }
    if (joined === 'site_url' && state.tab === 'basic') {
      opts = Object.assign({}, opts, { structure: true });
    }
  }

  saveDraft();
  syncCheckpointToolbar();
  refreshQuickPillBar();
  refreshReeditToolbarLive(state.data);
  setPreviewSyncStatus('busy', '◌ 반영 중…');
  if (opts && opts.structure) {
    refreshPreview({ immediate: true });
  } else {
    scheduleTextPreviewCoalesced(185);
  }
  scheduleCheck();
  if (state.mode === 'wizard') renderNav();
  if (opts && opts.structure) { const p = $('#panel'); const top = p.scrollTop; renderTab(); p.scrollTop = top; }
}
function onPasteApplied(kind, msg) {
  state.openSet.add(kind === 'speakers' ? 'speakers.0' : 'program.0');
  state.lastZipAudit = null;
  if (state.autoRecommend && projectUiState.entryTrack !== 'edit' && !projectUiState.editHubActive) applyAutoRecommendation(state.data);
  saveNow();
  renderNav(); renderTab();
  navigatePreview('#program');
  refreshPreview(); refreshCheck();
  if (msg) toast(msg);
}
function renderTab() {
  if (state.mode === 'wizard' && LEGACY_WIZARD_STEP_ALIASES[state.tab]) {
    state.tab = LEGACY_WIZARD_STEP_ALIASES[state.tab];
  }
  if (!['wiz-deploy', 'wiz-finish', 'deploy'].includes(state.tab)) {
    const ghOv = document.getElementById('gh-right-pane-overlay');
    const fStage = document.getElementById('frame-stage');
    if (ghOv) ghOv.hidden = true;
    if (fStage) fStage.style.display = '';
  }
  const list = state.mode === 'wizard' ? WIZARD_STEPS : TABS;
  const tab = list.find((t) => t.id === state.tab) || list[0];
  state.tab = tab.id;
  syncPreviewForTab(tab.id);
  const panel = $('#panel');
  panel.innerHTML = '';
  syncTopHeaderIndicators();

  // '기존 홈페이지 수정' 허브가 열려 있을 때는 신규 제작 순서를 강제하지 않고 바로 수정 허브를 표시한다 (§3.2, §4.6)
  if (state.mode === 'wizard' && projectUiState.entryTrack === 'edit') {
    panel.appendChild(renderEntryModeHeader(makeProjectHooks()));
    if (projectUiState.editHubActive) {
      panel.appendChild(renderReeditHubPanel(makeProjectHooks()));
    } else {
      panel.appendChild(renderExistingSiteOpenPanel(makeProjectHooks()));
    }
    return;
  }

  if (!['wiz-type', 'start'].includes(tab.id)) {
    panel.appendChild(renderQuickPillBar());
  }
  if (state.studio.showQuickDrawer && !['wiz-type', 'start'].includes(tab.id)) {
    panel.appendChild(renderEventTypeStarterPanel({ closable: true }));
  }
  if (state.mode === 'wizard') {
    if (tab.id === 'wiz-type') {
      panel.appendChild(renderEntryModeHeader(makeProjectHooks()));
      panel.appendChild(renderReadinessPanel({ onRerender: () => { saveNow(); renderTab(); syncTopHeaderIndicators(); }, toast }));
    } else {
      const dots = h('span', { class: 'wiz-dots', 'aria-hidden': 'true' }, WIZARD_STEPS.map((s) => h('i', { class: s.step < tab.step ? 'done' : (s.step === tab.step ? 'cur' : '') })));
      panel.appendChild(h('div', { class: 'wiz-head' }, [
        h('div', { class: 'wiz-step-meta' }, [h('span', { text: `${tab.step} / ${WIZARD_STEPS.length} 단계` }), dots]),
        h('h2', { class: 'panel-title', text: `${tab.step}. ${tab.title}` }),
        tab.lead ? h('p', { class: 'lead', text: tab.lead }) : null,
      ]));
    }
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
  if (tab.fields && tab.custom !== 'wizContentUnified') {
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
function setPreviewSyncStatus(kind, text, retryFn = null) {
  const el = $('#pv-sync-status');
  if (!el) return;
  el.className = 'pv-sync ' + kind;
  el.innerHTML = '';
  el.textContent = text;
  if (retryFn) {
    el.append(' ');
    el.appendChild(h('button', { type: 'button', class: 'mini', style: 'padding:1px 7px;min-height:22px', text: '다시 시도', onclick: retryFn }));
  }
}

window.addEventListener('message', (e) => {
  const fr = $('#preview-frame');
  if (!fr || e.source !== fr.contentWindow || !e.data || typeof e.data !== 'object') return;
  if (e.data.type === 'conf-preview-state-report') {
    const sy = typeof e.data.scrollY === 'number' && Number.isFinite(e.data.scrollY) ? Math.max(0, Math.round(e.data.scrollY)) : 0;
    const lg = e.data.lang === 'en' ? 'en' : 'ko';
    const ad = typeof e.data.activeDay === 'string' ? e.data.activeDay.slice(0, 40) : '';
    const oids = Array.isArray(e.data.openIds) ? e.data.openIds.filter((x) => typeof x === 'string').slice(0, 50) : [];
    const h1Txt = typeof e.data.h1 === 'string' ? e.data.h1.slice(0, 240) : '';
    state.iframeObserved = Object.assign({}, state.iframeObserved, {
      scrollY: sy, lang: lg, activeDay: ad, openIds: oids, h1: h1Txt,
      coverClass: typeof e.data.coverClass === 'string' ? e.data.coverClass.slice(0, 120) : '',
      hasCoverImg: Boolean(e.data.hasCoverImg),
      heroNaturalWidth: Number(e.data.heroNaturalWidth || 0),
      heroCaption: typeof e.data.heroCaption === 'string' ? e.data.heroCaption.slice(0, 240) : '',
    });
    if (e.data.userScrolled) state.userScrolledPreview = sy > 40;
    if (lg !== state.previewLang) {
      state.previewLang = lg;
      syncPreviewLangButtons();
    }
  } else if (e.data.type === 'conf-preview-fast-photo-ack') {
    state.iframeObserved.fastPhotoAckToken = Number(e.data.token || 0);
    state.iframeObserved.fastPhotoAckId = String(e.data.photoId || '');
    if (e.data.naturalWidth) state.iframeObserved.heroNaturalWidth = Number(e.data.naturalWidth);
    if (typeof e.data.caption === 'string') state.iframeObserved.heroCaption = e.data.caption;
  }
});

function captureIframeViewState() {
  const obs = state.iframeObserved || {};
  return {
    scrollY: obs.scrollY || 0,
    lang: state.previewLang || obs.lang || 'ko',
    activeDay: state._editingProgramDate || obs.activeDay || '',
    openIds: Array.isArray(obs.openIds) ? obs.openIds.slice() : [],
  };
}
function _unusedDirectCapture() {
  const fr = $('#preview-frame');
  if (!fr) return null;
  try {
    const doc = fr.contentDocument;
    const win = fr.contentWindow;
    if (!doc || !win || !doc.body) return null;
    const openIds = [];
    doc.querySelectorAll('details[open]').forEach((det, idx) => {
      const row = det.closest('[id]');
      openIds.push(det.id || (row ? `row:${row.id}` : `idx:${idx}`));
    });
    const activeDayBtn = doc.querySelector('.ed-day-tab.is-active, [data-day-filter].is-active, .day-tab.active');
    return {
      scrollY: win.scrollY || doc.documentElement.scrollTop || 0,
      lang: doc.documentElement.getAttribute('lang') || state.previewLang,
      activeDay: state._editingProgramDate || (activeDayBtn && (activeDayBtn.getAttribute('data-day-target') || activeDayBtn.getAttribute('data-day-filter') || activeDayBtn.getAttribute('data-day'))) || '',
      openIds,
    };
  } catch (e) {
    return null;
  }
}

function withPreviewBridge(html, hash, restoreState = null) {
  const safeHash = JSON.stringify(String(hash || '#home'));
  const safeRestore = JSON.stringify(restoreState || { lang: state.previewLang });
  const script = `<script>(function(){
    var h=${safeHash};
    var st=${safeRestore}||{};
    window.addEventListener('message',function(e){
      if(e.source!==window.parent||!e.data)return;
      if(e.data.type==='conf-preview-nav'&&typeof e.data.hash==='string'){
        var target=e.data.hash==='#home'?'#top':e.data.hash;
        if(target==='#top'){window.scrollTo(0,0);}
        else{var el=document.querySelector(target);if(el)el.scrollIntoView({block:'start'});else location.hash=e.data.hash;}
      }
      if(e.data.type==='conf-preview-fast-style'){
        var cov=document.querySelector('.ed-cover');
        if(cov){
          if(typeof e.data.titleAlign==='string'&&/^(left|center|right)$/.test(e.data.titleAlign))cov.setAttribute('data-title-align',e.data.titleAlign);
          if(typeof e.data.photoFit==='string'&&/^(cover|contain|original)$/.test(e.data.photoFit))cov.setAttribute('data-photo-fit',e.data.photoFit);
          if(typeof e.data.scrim==='number')cov.style.setProperty('--ed-photo-scrim',String(Math.max(0,Math.min(0.85,e.data.scrim))));
        }
        document.querySelectorAll('.ed-band-picture img,.ed-nocturne-picture img,.ed-split-picture img').forEach(function(im){
          if(typeof e.data.deskFocal==='string'&&/^[0-9.]+%\s+[0-9.]+%$/.test(e.data.deskFocal))im.style.setProperty('--ed-desk-focal',e.data.deskFocal);
          if(typeof e.data.mobFocal==='string'&&/^[0-9.]+%\s+[0-9.]+%$/.test(e.data.mobFocal))im.style.setProperty('--ed-mob-focal',e.data.mobFocal);
          if(typeof e.data.photoFit==='string'&&/^(cover|contain|original)$/.test(e.data.photoFit))im.style.setProperty('--ed-photo-fit',e.data.photoFit==='contain'?'contain':'cover');
          if(typeof e.data.brightness==='number')im.style.setProperty('--ed-photo-brightness',String(Math.max(0.5,Math.min(1.5,e.data.brightness))));
          if(typeof e.data.contrast==='number')im.style.setProperty('--ed-photo-contrast',String(Math.max(0.6,Math.min(1.5,e.data.contrast))));
        });
      }
    });
    function applyRestore(){
      if(st.lang&&(st.lang==='ko'||st.lang==='en')){
        var lb=document.querySelector('[data-set-lang="'+st.lang+'"], [data-lang-btn="'+st.lang+'"]');
        if(lb&&document.documentElement.lang!==st.lang)lb.click();
      }
      if(st.activeDay){
        var db=document.querySelector('[data-day-target="'+st.activeDay+'"], [data-day-filter="'+st.activeDay+'"], [data-day="'+st.activeDay+'"]');
        if(db)db.click();
      }
      if(Array.isArray(st.openIds)){
        st.openIds.forEach(function(k){
          if(k.indexOf('row:')===0){
            var r=document.getElementById(k.slice(4));
            var d=r&&r.querySelector('details');
            if(d)d.open=true;
          }
        });
      }
      if(typeof st.scrollY==='number'&&st.scrollY>0){
        window.scrollTo(0,st.scrollY);
      }else if(h&&h!=='#home'){
        var sec=document.querySelector(h);
        if(sec)sec.scrollIntoView({block:'start'});
      }
    }
    function reportState(userScrolled){
      try{
        var oids=[];
        document.querySelectorAll('details[open]').forEach(function(det,idx){
          var row=det.closest('[id]');
          oids.push(det.id||(row?'row:'+row.id:'idx:'+idx));
        });
        var adb=document.querySelector('.ed-day-tab.is-active, [data-day-filter].is-active, .day-tab.active');
        var ad=adb?(adb.getAttribute('data-day-target')||adb.getAttribute('data-day-filter')||adb.getAttribute('data-day')||''):'';
        var h1El=document.querySelector('h1');
        var covEl=document.querySelector('.ed-cover');
        var covIm=document.querySelector('.ed-cover picture img, .ed-cover img');
        if(covIm&&!covIm.naturalWidth&&covIm.decode&&!covIm.__decWait){covIm.__decWait=1;covIm.decode().then(function(){covIm.__decWait=0;reportState(false);}).catch(function(){covIm.__decWait=0;});}
        var capEl=document.querySelector('.ed-cover .ed-photo-caption');
        window.parent.postMessage({
          type:'conf-preview-state-report',
          scrollY:window.scrollY||document.documentElement.scrollTop||0,
          lang:document.documentElement.lang||'ko',
          activeDay:ad,
          openIds:oids,
          h1:h1El?h1El.textContent.replace(/\s+/g,' ').trim():'',
          coverClass:covEl?(covEl.className||''):'',
          hasCoverImg:Boolean(covIm),
          heroNaturalWidth:covIm?(covIm.naturalWidth||0):0,
          heroCaption:capEl?(capEl.textContent||'').trim():'',
          userScrolled:Boolean(userScrolled)
        },'*');
      }catch(err){}
    }
    window.addEventListener('scroll',function(){reportState(true);},{passive:true});
    document.addEventListener('click',function(){setTimeout(function(){reportState(false);},30);},true);
    document.addEventListener('toggle',function(){reportState(false);},true);
    window.addEventListener('load',function(){reportState(false);});
    document.addEventListener('load',function(ev){if(ev&&ev.target&&ev.target.tagName==='IMG')reportState(false);},true);
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){applyRestore();setTimeout(function(){reportState(false);},20);});
    else setTimeout(function(){applyRestore();setTimeout(function(){reportState(false);},20);},0);
  })();<\/script>`;
  return html.includes('</body>') ? html.replace('</body>', script + '</body>') : (html + script);
}

function renderPreEngineCachedPreview(typeId = null, tStart = null, tBtn = 0) {
  const tid = typeId || state.studio.eventType || 'solo-single';
  if (state.studio.previewSampleMode !== 'sample') return false;
  const cached = PRESET_HTML_CACHE[tid];
  if (!cached) return false;
  // 엔진 준비 전이거나 아직 기본 디자인일 때 로컬 사전 캐시에서 즉시(<30ms) 표시
  if (!E.isReady()) {
    const viewState = captureIframeViewState() || { lang: state.previewLang };
    lastHtml = cached;
    $('#preview-frame').srcdoc = withPreviewBridge(cached, state.previewHash, viewState);
    setPreviewSyncStatus('ok', '● 캐시 시안 즉시 표시됨 (엔진 준비 중)');
    if (tStart != null) {
      state.lastPerfLog.push({ kind: 'pre-engine-cache', eventType: tid, btnMs: tBtn, firstVisualMs: Math.round(performance.now() - tStart) });
    }
    return true;
  }
  return false;
}

function scheduleTextPreviewCoalesced(delayMs = 185) {
  clearTimeout(state.previewCoalesceTimer);
  state.previewCoalesceTimer = setTimeout(() => {
    if (state.isComposing) return; // 한글 조합이 끝날 때 compositionend 에서 실행됨
    refreshPreview({ immediate: true });
  }, delayMs);
}

const schedulePreview = () => scheduleTextPreviewCoalesced(185);
const scheduleCheck = debounce(() => refreshCheck(), 450);
let lastHtml = '';

function buildEffectiveSourceForRender() {
  if (projectUiState.comparingBeforeEdit && projectUiState.editBaselineData) {
    return buildEffectivePreviewData(cloneJson(projectUiState.editBaselineData), {
      ...state.studio,
      previewSampleMode: 'manuscript',
    });
  }
  let baseData = state.data;
  let studioForRender = state.studio;
  if (state.comparingBefore && state.savedCheckpoint) {
    baseData = cloneJson(state.data || {});
    applyDesignSnapshotToData(baseData, state.savedCheckpoint, false);
    studioForRender = {
      ...state.studio,
      eventType: state.savedCheckpoint.eventType || state.studio.eventType,
      modifiers: state.savedCheckpoint.modifiers || state.studio.modifiers,
    };
  }
  return buildEffectivePreviewData(baseData, studioForRender);
}

function renderPublicClearanceBanner(notes) {
  const ban = $('#preview-public-banner');
  if (!ban) return;
  if (state.previewBuildMode !== 'public') {
    ban.hidden = true;
    ban.innerHTML = '';
    return;
  }
  ban.hidden = false;
  if (notes && notes.length) {
    ban.className = 'preview-public-banner';
    ban.textContent = '공개본 검증: ' + notes.join(' / ');
  } else {
    ban.className = 'preview-public-banner is-clean';
    ban.textContent = '공개본 검증 완료: 권리 미확인 사진이나 내부 비공개 메모가 포함되지 않은 실제 배포 화면입니다.';
  }
}

export function fastPatchPreviewStyle(patch) {
  const fr = $('#preview-frame');
  if (fr && fr.contentWindow) {
    try { fr.contentWindow.postMessage(Object.assign({ type: 'conf-preview-fast-style' }, patch), '*'); } catch (e) { /* ignore */ }
  }
}

async function refreshPreview(opts = {}) {
  const targetChangeSeq = state.changeSeq;
  const t0 = (opts && opts.tStart) || performance.now();
  const tBtn = (opts && opts.tBtn) || 0;
  if (!E.isReady()) {
    renderPreEngineCachedPreview(state.studio.eventType, t0, tBtn);
    return;
  }
  const reqSeq = ++state.previewSeq;
  setPreviewSyncStatus('busy', '◌ 반영 중…');

  const payloadObj = buildEffectiveSourceForRender();
  const isPublicView = state.previewBuildMode === 'public';
  const payloadJson = JSON.stringify(payloadObj);
  const cacheKey = `${isPublicView ? 'pub' : 'draft'}:${payloadJson}`;

  // 이미 동일 설정으로 렌더링된 시안이 메모리에 있으면 즉시(<30ms) 반영!
  if (state.liveSampleCache.has(cacheKey) && !(opts === true)) {
    const cachedBundle = state.liveSampleCache.get(cacheKey);
    if (reqSeq !== state.previewSeq) return;
    const viewState = captureIframeViewState() || { lang: state.previewLang };
    viewState.lang = state.previewLang;
    lastHtml = cachedBundle.html;
    state.publicClearanceNotes = cachedBundle.clearance_notes || [];
    renderPublicClearanceBanner(state.publicClearanceNotes);
    $('#preview-frame').srcdoc = withPreviewBridge(lastHtml, state.previewHash, viewState);
    state.renderedSeq = targetChangeSeq;
    syncPreviewButtons();
    $('#preview-msg').textContent = '';
    setPreviewSyncStatus('ok', '● 반영 완료');
    const ms = Math.round(performance.now() - t0);
    state.lastPerfLog.push({ kind: 'cached-hit', btnMs: tBtn, firstVisualMs: ms, syncMs: ms });
    return;
  }

  try {
    const bundle = await E.callJson('preview_bundle', payloadJson, '', false, isPublicView);
    if (reqSeq !== state.previewSeq) return; // 오래된 응답이나 늦은 결과 폐기
    const html = bundle.html;
    if (state.liveSampleCache.size > 24) {
      const oldestKey = state.liveSampleCache.keys().next().value;
      state.liveSampleCache.delete(oldestKey);
    }
    state.liveSampleCache.set(cacheKey, bundle);

    const viewState = captureIframeViewState() || { lang: state.previewLang };
    viewState.lang = state.previewLang;
    lastHtml = html;
    state.publicClearanceNotes = bundle.clearance_notes || [];
    renderPublicClearanceBanner(state.publicClearanceNotes);
    $('#preview-frame').srcdoc = withPreviewBridge(lastHtml, state.previewHash, viewState);
    state.renderedSeq = targetChangeSeq;
    state._editingProgramDate = '';
    syncPreviewButtons();
    $('#preview-msg').textContent = '';
    setPreviewSyncStatus('ok', '● 반영 완료');
    const syncMs = Math.round(performance.now() - t0);
    state.lastPerfLog.push({ kind: 'full-sync', btnMs: tBtn, firstVisualMs: syncMs, syncMs });

    if (['wiz-theme', 'design'].includes(state.tab)) {
      const activeMini = document.querySelector('.mini-pv-card.on .mini-pv-frame');
      if (activeMini) {
        activeMini.srcdoc = html.replace('data-embedded-only', 'data-embedded-only data-compare-preview');
      }
    }
  } catch (e) {
    // 늦게 도착한 이전 요청의 오류는 무시하고 직전 정상 화면을 그대로 유지한다
    if (reqSeq === state.previewSeq) {
      $('#preview-msg').textContent = '미리보기 갱신 실패 (직전 화면 유지 중): ' + e.message;
      setPreviewSyncStatus('bad', '⚠ 반영 실패', () => { ++state.changeSeq; refreshPreview({ immediate: true }); });
    }
  }
}

async function ensureFreshRenderBeforeExport() {
  if (state.comparingBefore) {
    state.comparingBefore = false;
    syncCheckpointToolbar();
  }
  if (state.data && state.data._virtual_sample) {
    delete state.data._virtual_sample;
  }
  if (E.isReady() && state.renderedSeq !== state.changeSeq) {
    await refreshPreview({ immediate: true });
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
    if (state.lastZipAudit && state.lastZipAudit.build_version) state.lastPublicBuildVersion = state.lastZipAudit.build_version;
    if (['wiz-finish', 'wiz-deploy', 'export', 'deploy'].includes(state.tab)) {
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
  await ensureFreshRenderBeforeExport();
  if (isUserManuscriptBlank(state.data)) { state.studio.previewSampleMode = 'manuscript'; syncCheckpointToolbar(); renderTab(); refreshPreview({ immediate: true }); return toast('현재는 미리보기용 예시 상태입니다. 기본 정보(행사명·시작일·기관명)를 입력한 뒤 배포용 ZIP을 내려받으세요.', 'bad'); }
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
  await ensureFreshRenderBeforeExport();
  if (!E.isReady()) return downloadOriginal();
  try {
    const bytes = await E.call('make_handover', JSON.stringify(state.data));
    save(bytes, `${state.data.slug || 'site'}-INTERNAL-HANDOVER-DO-NOT-PUBLISH.zip`, 'application/zip');
    toast('[내부 인수인계용 패키지]를 저장했습니다(원본 JSON + 권리확인표 + 인수인계서). 절대 공개 GitHub 저장소에 올리지 마세요.');
  } catch (e) { toast('인수인계 패키지를 만들지 못했습니다: ' + e.message, 'bad'); }
}
async function downloadOriginal() {
  await ensureFreshRenderBeforeExport();
  const clean = JSON.parse(JSON.stringify(state.data || {}));
  delete clean._virtual_sample;
  save(JSON.stringify(clean, null, 2) + '\n', `${state.data.slug || 'site'}-internal-conference.json`, 'application/json');
  toast('수정용 내부 원본 JSON 파일을 저장했습니다. 평문 이메일과 메모가 들어 있으니 공개 GitHub 저장소에 절대 올리지 마세요.');
}

// ---------------------------------------------------------------- 불러오기
async function startNew() {
  if (!isUserManuscriptBlank(state.data)) {
    try { await saveProjectToVault(state.data); } catch (e) { /* keep */ }
    if (!confirm('현재 작업은 [기존 홈페이지 수정 → 최근 작업]에 보관하고 새 홈페이지를 시작할까요?')) return;
  }
  await E.clearAssets();
  const d = await freshData();
  d._project_id = mintProjectId();
  projectUiState.entryTrack = 'new';
  projectUiState.editHubActive = false;
  projectUiState.comparingBeforeEdit = false;
  projectUiState.editBaselineData = null;
  state.autoRecommend = false;
  setData(d, '새 홈페이지 제작을 시작합니다. 이전 작업은 [최근 작업]에 안전하게 보관되어 있습니다.');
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
  return importProjectFromFileAtomically(file, makeProjectHooks());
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
  if (!s.key) {
    return h('div', { class: 'msg warn' }, [
      '이 선택형 AI 시안 기능은 API 키가 필요합니다(일반 홈페이지 제작·갤러리·픽토그램·활자 표지는 키 없이 무료 사용 가능). ',
      '서울대 구성원은 상단 ',
      h('b', { text: '준비 사항 → 안전하게 연결' }),
      ' 안내를 확인하거나 "시작하기" 탭의 AI 칸에서 현재 세션에만 키를 연결하세요(브라우저 저장 안 함).',
    ]);
  }
  return h('div', { class: 'f-help', text: `현재 연결된 텍스트 AI: ${(AI.PROVIDERS[s.provider] || {}).name || s.provider} · 모델 ${s.model || '(미선택)'} (브라우저 영구 저장 안 함)` });
}
function aiReady() {
  const s = AI.loadSettings();
  if (!s.key) { toast('이 기능을 쓰려면 먼저 API 키를 현재 세션에 연결해 주세요(브라우저 저장소에 남기지 않음).', 'bad'); return null; }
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
  wizType() {
    const wrap = h('div', { class: 'custom wiz-type-progressive' });
    wrap.appendChild(renderEventTypeStarterPanel({ closable: false }));
    // 첫 화면에서 바로 '다인 여러 날 행사' → '사진 중심' → '샘플 8장'까지 추가 [다음] 버튼 없이 한 흐름으로 이어지게 구성 (§1, §3.2, §5)
    wrap.appendChild(renderThreeOverallDesignsPanel({ includePhotoPickerBelow: true, includeAdvancedDrawer: false }));
    return wrap;
  },

  wizPhoto() {
    const wrap = h('div', { class: 'custom' });
    wrap.appendChild(renderHeroMediaSelectorPanel(heroStudioHooks()));
    return wrap;
  },

  wizContentUnified() {
    const wrap = h('div', { class: 'custom wiz-content-unified' });
    wrap.appendChild(CUSTOM.wizBasicTop());

    const secBasic = h('section', { class: 'wiz-content-sec', id: 'wiz-basic-section' }, [
      h('h3', { class: 'wiz-sec-heading', text: '1. 기본 정보 · 장소 · 참가 신청' }),
      h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '필수 항목(행사명, 시작일, 기관명)만 먼저 입력해도 오른쪽 홈페이지가 실제 원고로 전환됩니다.' }),
    ]);
    const formBasic = h('div', { class: 'form' });
    renderFields(formBasic, WIZARD_BASIC_FIELDS, ctx());
    secBasic.appendChild(formBasic);
    wrap.appendChild(secBasic);

    const secSched = h('section', { class: 'wiz-content-sec', id: 'wiz-schedule-section', style: 'margin-top:20px;padding-top:18px;border-top:1.5px solid var(--line)' }, [
      h('h3', { class: 'wiz-sec-heading', text: '2. 연사 및 날짜별 시간표' }),
      h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '엑셀·한글 시간표를 그대로 붙여넣거나 아래에서 연사와 시간표 항목을 순서대로 추가하세요.' }),
      CUSTOM.wizScheduleTop(),
    ]);
    const formSched = h('div', { class: 'form' });
    renderFields(formSched, WIZARD_SCHEDULE_FIELDS, ctx());
    secSched.appendChild(formSched);
    wrap.appendChild(secSched);
    return wrap;
  },

  wizBasicTop() {
    const wrap = h('div', { class: 'custom' });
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
    wrap.appendChild(h('div', { id: 'wiz-github-ops-anchor', style: 'margin-top:14px' }, [CUSTOM.deploy()]));

    const posterTab = TABS.find((t) => t.id === 'poster');
    const pubPosterField = posterTab && posterTab.fields ? posterTab.fields.find((f) => f.key === 'published_poster') : null;
    const posterSec = h('details', { class: 'f-group f-collapse' }, [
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

    wrap.appendChild(h('details', { class: 'f-group f-collapse' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '현장 인쇄물 바로 만들기 (강연장 무대 현수막 A·B 비교 · 건물 입구 환영형 · 복도 세로 배너)' }),
        h('span', { class: 'badge ok', text: '교정본·사전검증' }),
      ]),
      h('div', { class: 'f-collapse-body' }, [CUSTOM.signage()]),
    ]));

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
    box.appendChild(renderReadinessPanel({ onRerender: () => { saveNow(); renderTab(); }, toast }));
    box.appendChild(renderEventTypeStarterPanel({ closable: false }));
    box.appendChild(h('div', { class: 'mode-callout' }, [
      h('p', { text: '처음 홈페이지를 만드시나요? 어려운 기술 용어 없이 5단계만 따라가며 완성할 수 있는 초보자 안내 모드가 준비되어 있습니다.' }),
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

  signage() {
    const box = h('div', { class: 'custom box', id: 'signage-studio-box' });
    box.appendChild(h('h3', { text: '현장 인쇄물 제작 스튜디오 (무대 현수막 · 입구 환영 현수막 · 복도 안내 배너)' }));
    box.appendChild(h('p', { class: 'f-help', text: '포스터를 가로로 늘리지 않고 홈페이지·A2 포스터와 동일한 서체·색상·창/사선 벡터 모티프로 매체별 비율에 맞춰 새로 조판합니다. 실측값이나 업체 규격서를 아직 몰라도 예시 규격으로 즉시 검토용 교정본을 만들 수 있으며, 미확정 항목이 남아 있는 동안 실발주 파일 생성은 안전하게 잠깁니다.' }));

    const roleSel = selectEl([
      ['stage', '① 강연장 무대 뒤 가로 현수막 (예시 6000×900 mm · 무대안 A/B 비교)'],
      ['entrance', '② 건물 입구 환영 현수막 (예시 4000×900 mm · 행사명 + 호실/등록처)'],
      ['corridor_reg', '③ 복도 세로 안내 배너 — 등록처 안내 (예시 600×1800 mm)'],
      ['corridor_hall', '④ 복도 세로 안내 배너 — 강연장 호실 안내 (예시 600×1800 mm)'],
    ], 'stage');
    const sizeKnownSel = selectEl([
      ['unknown', '모름 (시험용 예시 치수로 교정본 먼저 만들기)'],
      ['custom', '실측 치수 직접 입력 (mm · cm · m 자동 환산)'],
    ], 'unknown');
    const wIn = h('input', { type: 'text', class: 'f-input', value: '600cm', placeholder: '가로 (예: 6000mm, 600cm, 6m)' });
    const hIn = h('input', { type: 'text', class: 'f-input', value: '90cm', placeholder: '세로 (예: 900mm, 90cm, 0.9m)' });
    const copiesIn = h('input', { type: 'number', class: 'f-input', value: '1', min: '1', max: '50', style: 'max-width:90px' });
    const faceSel = selectEl([
      ['front', '한 면 (단면 인쇄)'],
      ['both_manual', '양면 (앞·뒷면 화살표 자동 반전 금지 · 면별 개별 확인)'],
    ], 'front');
    const vendorKnownSel = selectEl([
      ['unknown', '모름 (제작 업체 사양 문의 전 · 발주 잠금)'],
      ['known', '제작사 규격서 있음 (축척 · 도련 · 여백 확인)'],
    ], 'unknown');
    const variantSel = selectEl([
      ['A', '무대안 A (권장) — 제목 중심형 (단체사진 중앙 크롭 시 행사명+연도 보존)'],
      ['B', '무대안 B — 비대칭형 (좌측 제목 축 + 우측 연도·창 모티프 군집)'],
    ], 'A');
    const dirSel = selectEl([
      ['right', '→ 오른쪽 (예시)'],
      ['straight', '↑ 직진 (예시)'],
      ['left', '← 왼쪽 (예시)'],
      ['up-right', '↗ 오른쪽 앞 / 계단'],
      ['unknown', '미확정 (현장 동선 확인 대기 — 방향 추정 금지)'],
    ], 'right');
    const guideChk = h('input', { type: 'checkbox' });
    const sitePhotoIn = h('input', { type: 'file', accept: 'image/*', class: 'f-input' });

    const customSizeRow = h('div', { class: 'row', style: 'gap:10px;margin-top:8px;display:none' }, [
      h('label', { class: 'f-label', style: 'flex:1' }, ['완성 가로 폭 (단위 포함)', wIn]),
      h('label', { class: 'f-label', style: 'flex:1' }, ['완성 세로 높이 (단위 포함)', hIn]),
    ]);
    sizeKnownSel.addEventListener('change', () => {
      customSizeRow.style.display = sizeKnownSel.value === 'custom' ? 'flex' : 'none';
    });
    roleSel.addEventListener('change', () => {
      const rv = roleSel.value;
      if (rv === 'stage') { wIn.value = '600cm'; hIn.value = '90cm'; }
      else if (rv === 'entrance') { wIn.value = '400cm'; hIn.value = '90cm'; }
      else { wIn.value = '60cm'; hIn.value = '180cm'; }
    });

    const outBox = h('div', { style: 'margin-top:14px' });
    let lastSvg = '';
    let lastFilename = 'stage-01_PROOF.svg';

    const buildProof = async () => {
      if (!E.isReady()) return toast('파이썬 엔진 준비 후 바로 실행됩니다.');
      const rv = roleSel.value;
      const role = rv.startsWith('corridor') ? 'corridor' : rv;
      const purpose = rv === 'corridor_reg' ? 'registration' : 'lecture_hall';
      const defDims = role === 'stage' ? ['6000mm', '900mm'] : (role === 'entrance' ? ['4000mm', '900mm'] : ['600mm', '1800mm']);
      const useW = sizeKnownSel.value === 'custom' ? wIn.value.trim() : defDims[0];
      const useH = sizeKnownSel.value === 'custom' ? hIn.value.trim() : defDims[1];
      try {
        const res = await E.callJson(
          'signage_preview',
          JSON.stringify(state.data),
          role,
          variantSel.value,
          useW,
          useH,
          purpose,
          dirSel.value,
          guideChk.checked
        );
        lastSvg = res.svg;
        lastFilename = `${role}-${variantSel.value}_${Math.round(res.size_mm[0])}x${Math.round(res.size_mm[1])}mm_PROOF.svg`;
        outBox.innerHTML = '';

        const rd = res.readiness || {};
        outBox.appendChild(h('div', { class: 'msg warn', style: 'margin-bottom:10px' }, [
          h('b', { text: `현재 상태: ${rd.stage} — 교정본(검토용 · 발주 금지) | 환산 크기: ${(res.size_displays || []).join(' × ')} | 원고 축척 ${res.boxes.scale_label} (문서 ${res.boxes.doc_trim_mm[0]}×${res.boxes.doc_trim_mm[1]}mm)` }),
          ...(rd.blockers || []).map((bTxt) => h('div', { style: 'color:#991b1b;font-weight:600;margin-top:4px', text: '• 차단: ' + bTxt })),
          ...(rd.pending_checks || []).slice(0, 4).map((pTxt) => h('div', { style: 'margin-top:3px;font-size:0.84rem', text: '• 확인 대기: ' + pTxt })),
        ]));

        const svgWrap = h('div', { style: 'background:#e7e5df;padding:12px;border:1px solid #cbd5e1;overflow-x:auto' });
        svgWrap.innerHTML = res.svg;
        const svgEl = svgWrap.querySelector('svg');
        if (svgEl) { svgEl.style.width = '100%'; svgEl.style.height = 'auto'; svgEl.style.maxHeight = role === 'corridor' ? '560px' : '240px'; }
        outBox.appendChild(svgWrap);

        if (res.stage_ab_mockup_svg) {
          const mockDet = h('details', { style: 'margin-top:10px', open: true }, [
            h('summary', { style: 'font-weight:700;cursor:pointer', text: '동일 무대 A안 vs B안 설치·연단·단체사진(4:5 중앙 크롭) 가림 비교 모형 보기' }),
          ]);
          const mockDiv = h('div', { style: 'margin-top:8px;border:1px solid #cbd5e1;background:#f4f2ec;padding:8px' });
          mockDiv.innerHTML = res.stage_ab_mockup_svg;
          const mSvg = mockDiv.querySelector('svg');
          if (mSvg) { mSvg.style.width = '100%'; mSvg.style.height = 'auto'; }
          mockDet.appendChild(mockDiv);
          outBox.appendChild(mockDet);
        }

        outBox.appendChild(h('div', { class: 'row', style: 'margin-top:10px;gap:8px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button', class: 'btn-sm', text: '교정본 벡터 SVG 내려받기',
            onclick: () => {
              const blob = new Blob([lastSvg], { type: 'image/svg+xml;charset=utf-8' });
              const u = URL.createObjectURL(blob);
              const aEl = document.createElement('a');
              aEl.href = u; aEl.download = lastFilename; aEl.click();
              setTimeout(() => URL.revokeObjectURL(u), 2000);
            },
          }),
          h('button', {
            type: 'button', class: 'btn-sm ghost', text: '새 창에서 교정본 인쇄/PDF 확인',
            onclick: () => {
              const w = window.open('', '_blank');
              if (!w) return toast('팝업 차단을 해제해 주세요.', 'bad');
              w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${lastFilename}</title><style>@page{margin:8mm;}body{margin:0;background:#f4f2ec;font-family:sans-serif;padding:16px;}svg{width:100%;height:auto;box-shadow:0 2px 12px rgba(0,0,0,.12);}</style></head><body>${lastSvg}</body></html>`);
              w.document.close();
            },
          }),
          h('button', {
            type: 'button', class: 'btn-sm ghost', text: '제작 업체 문의 문안 복사',
            onclick: async () => {
              await navigator.clipboard.writeText(res.vendor_inquiry_ko || '');
              toast('업체 제작 사양 확인용 문의 문안을 복사했습니다.');
            },
          }),
        ]));
      } catch (err) {
        toast(err.message || String(err), 'bad');
      }
    };

    box.appendChild(h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px' }, [
      h('label', { class: 'f-label' }, ['1. 설치 장소 및 매체', roleSel]),
      h('label', { class: 'f-label' }, ['2. 완성 폭·높이 실측 여부', sizeKnownSel]),
      h('label', { class: 'f-label' }, ['3. 수량', copiesIn]),
      h('label', { class: 'f-label' }, ['4. 인쇄 면 (단면 / 양면)', faceSel]),
      h('label', { class: 'f-label' }, ['5. 제작사 규격서 유무', vendorKnownSel]),
      h('label', { class: 'f-label' }, ['6. 현장 사진 선택 (합성 검토용 · 비공개)', sitePhotoIn]),
    ]));
    box.appendChild(customSizeRow);

    box.appendChild(h('details', { class: 'f-group f-collapse', style: 'margin-top:10px' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '시안 변형 · 복도 화살표 방향 · 치수/가림 안내선 표시 (필요할 때 펼치기)' }),
        h('span', { class: 'f-collapse-hint', text: '선택' }),
      ]),
      h('div', { class: 'f-collapse-body row', style: 'gap:12px;flex-wrap:wrap;padding-top:8px;align-items:flex-end' }, [
        h('label', { class: 'f-label' }, ['무대 시안 선택', variantSel]),
        h('label', { class: 'f-label' }, ['복도 진행 방향', dirSel]),
        h('label', { style: 'display:inline-flex;align-items:center;gap:6px;font-size:0.86rem;cursor:pointer;padding-bottom:8px' }, [guideChk, '안전영역·후가공·현장 가림 안내선 표시']),
      ]),
    ]));

    box.appendChild(h('div', { class: 'row', style: 'margin-top:12px;gap:8px' }, [
      h('button', { type: 'button', class: 'btn', text: '교정본 만들기 · 사전검증 실행', onclick: buildProof }),
    ]));
    box.appendChild(outBox);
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
    const wrap = h('div', { class: 'custom' });
    wrap.appendChild(h('div', { class: 'row', style: 'justify-content:flex-end;margin-bottom:8px' }, [
      renderReadinessReturnChip('account', '업무용 Google 계정·공유 드라이브 준비 안내 열기 →', () => {
        state.tab = state.mode === 'wizard' ? 'wiz-basic' : 'start';
        renderNav(); renderTab();
      }),
    ]));
    wrap.appendChild(renderSheetGuide({
      getRoot: () => state.data,
      onChanged: changed,
      makeScript: () => E.callJson('registration_code', JSON.stringify(state.data)),
      saveFile: save,
      onJump: jumpToPath,
      toast,
    }));
    return wrap;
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

  wizDeploy() {
    return CUSTOM.deploy();
  },

  deploy() {
    const box = h('div', { class: 'custom' });
    box.appendChild(renderGithubOpsStudio({
      getState: () => state,
      onChanged: changed,
      saveNow,
      renderNav,
      renderTab,
      setPreviewBuildMode,
      refreshPreview,
      refreshCheck,
      refreshZipAudit,
      downloadZip,
      downloadHandover,
      downloadOriginal,
      jumpToPath,
      openAccountReadiness: () => {
        state.tab = state.mode === 'wizard' ? 'wiz-basic' : 'start';
        openReadinessCard('account', () => { renderNav(); renderTab(); });
      },
      verifyRemoteUrlViaServer: async (url) => {
        if (!heroUiState.serverInfo || !heroUiState.serverInfo.connected || !heroUiState.serverInfo.sessionToken) return '';
        const r = await fetch('/api/github-ops/check-live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Studio-Session': heroUiState.serverInfo.sessionToken },
          body: JSON.stringify({ url }),
        });
        const j = await r.json();
        if (j && j.ok && j.html_excerpt) return j.html_excerpt;
        if (j && j.http_status && j.http_status !== 200) {
          throw Object.assign(new Error('HTTP ' + j.http_status), { httpStatus: j.http_status });
        }
        return '';
      },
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
  if (p === 'studio.event_type') return 'wiz-type';
  if (p === 'slug' || p === 'title' || p === 'subtitle' || p === 'host' || p === 'about' || p.startsWith('dates.') || p.startsWith('contact') || p.startsWith('committees')) return 'wiz-basic';
  if (/^venue\.(name|room|address|map_query|directions|routes)/.test(p)) return 'wiz-basic';
  if (/^registration\.(status|deadline|fee|form_url|note)$/.test(p)) return 'wiz-basic';
  if (p.startsWith('speakers') || p.startsWith('program')) return 'wiz-basic';
  if (p.startsWith('photo_rights') || p.startsWith('hero')) return 'wiz-photo';
  if (p === 'theme' || p === 'web_style' || p.startsWith('web_design') || p.startsWith('scene_design') || p.startsWith('editorial_design') || p === 'logo.src' || p === 'logo.alt') return 'wiz-theme';
  if (p === 'site_url' || p.startsWith('published_poster') || p.startsWith('abstract_book')) return 'wiz-finish';
  return null;
}
function fullTabForPath(p) {
  if (!p) return 'basic';
  if (p.startsWith('program')) return 'program';
  if (p.startsWith('speakers') || p.startsWith('abstract_book')) return 'speakers';
  if (p.startsWith('committees') || p.startsWith('contact')) return 'people';
  if (p.startsWith('registration') || p.startsWith('participants')) return 'registration';
  if (p === 'theme' || p === 'web_style' || p.startsWith('web_design') || p.startsWith('scene_design') || p.startsWith('editorial_design') || p.startsWith('photo_rights') || p.startsWith('hero') || p.startsWith('logo') || p === 'email_protection') return 'design';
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
  const remChip = h('span', { class: 'chip' });
  const sync = () => {
    const p = AI.PROVIDERS[prov.value];
    keyHelp.textContent = p.keyHelp;
    modelHelp.textContent = p.modelHelp + ' 지금 선택: ' + (AI.canSendImages({ ...s, provider: prov.value, model: model.value }) ? '그림까지 읽음' : '글자만 읽음');
    if (prov.value === 'factchat') {
      remember.checked = false;
      remember.disabled = true;
      remChip.style.display = 'none';
    } else {
      remember.disabled = false;
      remChip.style.display = '';
    }
  };
  const persist = () => { Object.assign(s, { provider: prov.value, base: base.value.trim(), key: key.value.trim(), model: model.value.trim(), remember: remember.checked }); AI.saveSettings(s); sync(); };
  prov.addEventListener('change', () => { const nextS = AI.loadSettings(prov.value); Object.assign(s, nextS); base.value = nextS.base; model.value = nextS.model; key.value = nextS.key; remember.checked = nextS.remember; updShape(); sync(); AI.saveSettings(s); });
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
      (() => { remChip.append(remember, h('label', { for: 'ai-remember', text: '이 브라우저에 키 기억 (개인 OpenAI 등 전용 · FactChat은 브라우저 저장 차단)' })); sync(); return remChip; })(),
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
        h('p', { class: 'src' }, ['참고: ', a('https://www.factchat.bot/ko/', 'FactChat 공식 안내'), ' 및 ', a('https://my.snu.ac.kr/', '서울대학교 포털(스누챗 접속)'), ' (2026-12-15 확인. 서울대 세부 허용 모델·크레딧 정책은 학교 스누챗 화면 기준이며 외부 비공개 개발 문서 주소는 검증 후보로만 취급함)']),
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
        (() => {
          const curPaths = new Set((audit.files || []).map((f) => f.path));
          const removed = (state.baselinePublicAssets || []).filter((p) => p.startsWith('assets/') && !curPaths.has(p));
          if (!removed.length) return null;
          return h('div', { class: 'msg warn', style: 'margin-top:10px' }, [
            h('b', { text: `사진·파일 교체로 이번 ZIP 에서 빠진 이전 파일 ${removed.length}개 — GitHub 저장소에서도 삭제해 주세요:` }),
            h('ul', { style: 'margin:6px 0 0;padding-left:18px' }, removed.map((rp) => h('li', {}, [h('code', { text: rp })]))),
          ]);
        })(),
      ]) : h('div', { class: 'row', style: 'margin-bottom:10px' }, [
        h('button', { type: 'button', class: 'btn-sm ghost', text: '내려받기 전 실제 ZIP 파일 목록 확인', onclick: () => refreshZipAudit(false) }),
      ]),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-bottom:10px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-step4-compare-draft',
          text: '오른쪽: 편집 시안 보기',
          onclick: () => setPreviewBuildMode('draft'),
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-step4-compare-public',
          text: '오른쪽: 실제 공개본 보기 (미승인·모의 이미지 제외 대조)',
          onclick: () => setPreviewBuildMode('public'),
        }),
        audit && audit.build_version ? h('span', { class: 'badge ok', text: `공개본 버전: ${audit.build_version}` }) : null,
      ]),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
        h('button', { type: 'button', class: 'btn', text: '홈페이지 게시용 ZIP 받기', onclick: downloadZip }),
        (!state.check || state.check.errors.length === 0) ? h('button', {
          type: 'button',
          class: 'btn',
          id: 'btn-go-github-deploy',
          style: 'background:var(--ink);border-color:var(--ink)',
          text: 'GitHub에 홈페이지 올리기 (⑤ 공개·운영) →',
          onclick: () => {
            state.tab = state.mode === 'wizard' ? 'wiz-deploy' : 'deploy';
            renderNav();
            renderTab();
            $('#panel').scrollTop = 0;
          },
        }) : null,
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-already-have-zip-deploy',
          text: '이미 ZIP을 받았습니다 · 업로드 안내 열기 →',
          onclick: () => {
            state.tab = state.mode === 'wizard' ? 'wiz-deploy' : 'deploy';
            renderNav();
            renderTab();
            $('#panel').scrollTop = 0;
          },
        }),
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
  const box = $('#toasts');
  if (box) {
    while (box.children.length >= 2) box.firstElementChild.remove();
  }
  const t = h('div', { class: 'toast ' + (kind || ''), role: 'status', text: msg });
  if (box) box.appendChild(t);
  setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 4000);
}
