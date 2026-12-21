// conference-site 웹 도구 — 화면 연결
import { TABS, WIZARD_STEPS, WIZARD_BASIC_FIELDS, WIZARD_STEP4_CORE_FIELDS, WIZARD_SCHEDULE_FIELDS, LEGACY_WIZARD_STEP_ALIASES, WEB_STYLES, NEW_WEB_STYLES, LEGACY_WEB_SAMPLE_IDS, POSTER_LAYOUTS, POSTER_SIZES } from './fields.js';
import { renderFields, getPath, setPath, makeAutoSlug, makeAutoSpeakerId, h } from './form.js';
import { renderPasteHelper, explainCheckItem, findAssetOwnerPath } from './paste.js';
import { renderPrepChecklist, renderSheetGuide, renderDeployGuide, renderRegistrationStep5Panel, inferRegistrationMode } from './guide.js';
import {
  EVENT_TYPES_7, EVENT_TYPE_GROUPS_3, OVERALL_DESIGNS_3, RECOMMENDED_DESIGN_BY_EVENT_TYPE,
  getSampleScheduleSummaryForType, EVENT_TYPE_BY_ID, isUserManuscriptBlank,
  detectManuscriptConflicts, resolveEditorialFromModifiers, buildEffectivePreviewData,
} from './event_types.js';
import { PRESET_HTML_CACHE } from './presets_cache.js';
import { TEMPLATES_12, TEMPLATE_BY_ID, recommendTemplateForManuscript } from './templates_catalog.js';
import { galleryUiState, renderFeatured3HomeTemplates, renderStudioInlineTemplateBar, renderTemplateGalleryModal } from './template_gallery_ui.js';
import { directEditState, openDirectEditForTarget, renderDirectEditModal } from './direct_edit.js';
import { nlEditorState, renderNaturalLanguageEditorCard, renderDocumentVerificationCard } from './nl_editor.js';
import { renderProgram7ViewsBar, renderDeadlinesAndLifecyclePanel, renderInternationalAndSeriesPanel, cloneEventForNextEdition } from './academic_ops_panel.js';
import { resolveFieldGuide, STUDIO_CONTROL_GUIDES } from './field_guides.js';
import { renderHeroMediaSelectorPanel, refreshGalleryRuntimeState, applyDefaultSamplePhotoIfBlankNewEvent, heroUiState } from './hero_studio.js';
import {
  renderReadinessPanel, renderCreationStep1AccountPrep, renderFactchatKeyModal,
  isAccountPrepAcknowledged, shutdownLocalStudioServer,
  refreshFactchatSessionStatus, openReadinessCard,
  renderReadinessReturnChip, readinessUiState, loadOrgReadiness,
} from './readiness_panel.js';
import {
  OPS_5_STEPS, clearGithubRightPaneOverlay, updateIsolatedDeployRecord,
  renderGithubOpsStudio, getIsolatedDeployRecord, resolveEffectiveDeployState, DEPLOY_VERIFY_STATES, githubOpsUiState,
} from './github_ops.js';
import {
  MANAGE_4_STEPS, renderManageStepPanel, summarizeDeployBadgeForProject, formatSavedTimeKo,
  projectUiState, ensureProjectId, mintProjectId, saveProjectToVault, refreshRecentProjectsList,
  loadProjectWithAssetsFromVault, migrateSingleDraftOnBoot, executeAtomicProjectSwitch,
  importProjectFromFileAtomically, renderEntryModeHeader, renderExistingSiteOpenPanel, renderReeditHubPanel, refreshReeditToolbarLive,
} from './project_manager.js';
import {
  ensureStudioProfileInitialized, scopedLsKey, getActiveProfileId,
  inspectUnscopedLegacyDraftForCurrentProfile, markLegacyDraftDecision, studioProfileState,
} from './storage_ns.js';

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

const NAV_SESSION_KEY = 'conf-builder:nav-pos-v2';
const state = {
  area: 'home', // 'home' | 'create' | 'ops' | 'manage'
  lastAreaTabs: { create: 'create-1', ops: 'ops-1', manage: 'manage-1' },
  returnContext: null, // { fromArea, fromTab, projectId, label }
  showLegacyFinishChoice: false,
  homeStartPath: 'design', // 'design' | 'document' | 'load'
  homeShowAllTypes: false,
  homeDocPasteText: '',
  homeDocBusy: false,
  homeDocStatus: '',
  homeImportUrl: '',
  data: null, mode: 'wizard', tab: 'create-1', previewHash: '#home',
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
    userPickedCustomPhoto: false,
    activeTemplateId: 'tpl-05-speaker-workshop',
    recommendedTemplateId: '',
  },
  lastZipAudit: null, zipAuditLoading: false, lastPublicBuildVersion: '',
  baselinePublicAssets: [], showImageFinder: false, commonsResults: null, commonsLoading: false,
};
// Expose read-only diagnostics hook for automated browser verification in Phase 5
window.__confStudioDiag = () => ({
  changeSeq: state.changeSeq,
  renderedSeq: state.renderedSeq,
  eventType: state.studio.eventType,
  activeTemplateId: state.studio.activeTemplateId,
  webStyle: (state.data && state.data.web_style) || '',
  galleryOpen: galleryUiState.modalOpen,
  directEditOpen: directEditState.open,
  directEditRegion: (directEditState.target && directEditState.target.region) || '',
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
  area: state.area,
  opsStep: githubOpsUiState.activeStep,
  manageStep: projectUiState.manageStep,
  profileId: getActiveProfileId(),
  returnContext: state.returnContext,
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
    localStorage.setItem(scopedLsKey(STUDIO_META_KEY), JSON.stringify({
      eventType: state.studio.eventType,
      modifiers: state.studio.modifiers,
      previewSampleMode: state.studio.previewSampleMode,
      activeTemplateId: state.studio.activeTemplateId,
      recommendedTemplateId: state.studio.recommendedTemplateId,
      savedCheckpoint: state.savedCheckpoint,
    }));
  } catch (e) { /* ignore */ }
}

function loadStudioMeta() {
  try {
    const raw = localStorage.getItem(scopedLsKey(STUDIO_META_KEY));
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
  const sm = state.studio.previewSampleMode || 'sample';
  if (srcBadge) {
    if (state.previewBuildMode === 'public') {
      srcBadge.textContent = '실제 공개본 (예시 제외)';
      srcBadge.className = 'pv-source-badge is-manuscript';
    } else if (sm === 'sample') {
      srcBadge.textContent = '예시 미리보기';
      srcBadge.className = 'pv-source-badge is-sample';
    } else if (sm === 'hybrid') {
      srcBadge.textContent = '내 입력 + 예시 보완';
      srcBadge.className = 'pv-source-badge is-sample';
    } else {
      srcBadge.textContent = '내 원고 화면';
      srcBadge.className = 'pv-source-badge is-manuscript';
    }
  }
  if (srcToggle) {
    srcToggle.textContent = sm === 'manuscript' ? '유형 예시로 보기' : '내 원고로 보기';
  }
}

function loadMode() {
  try { return localStorage.getItem(scopedLsKey(MODE_KEY)) === 'full' ? 'full' : 'wizard'; } catch (e) { return 'wizard'; }
}

const WIZ_TO_FULL = {
  'create-1': 'start', 'create-2': 'start', 'create-3': 'design',
  'create-4': 'basic', 'create-5': 'registration', 'create-6': 'export',
  'ops-1': 'deploy', 'ops-2': 'deploy', 'ops-3': 'deploy', 'ops-4': 'deploy', 'ops-5': 'deploy',
  'manage-1': 'start', 'manage-2': 'basic', 'manage-3': 'export', 'manage-4': 'deploy',
  'wiz-type': 'start', 'wiz-theme': 'design', 'wiz-photo': 'design',
  'wiz-basic': 'basic', 'wiz-schedule': 'program', 'wiz-finish': 'export', 'wiz-deploy': 'deploy',
};
const FULL_TO_WIZ = {
  start: 'create-2',
  design: 'create-3',
  basic: 'create-4', people: 'create-4', more: 'create-4',
  program: 'create-4', speakers: 'create-4',
  registration: 'create-5',
  poster: 'create-6', signage: 'create-6', export: 'create-6', json: 'create-6',
  deploy: 'ops-1',
};

// §7 기존 진입점·별칭 -> 새 3영역(create / ops / manage) 및 단계 정확 해석기
export function resolveAreaAndStepFromTab(rawTab, intent = '') {
  const t = String(rawTab || '').trim();
  if (t === 'home') return { area: 'home', tab: 'create-1', legacyAmbiguousFinish: false };
  // 주의 (§7): 구형 wiz-deploy 및 전체 편집 deploy 는 별칭 변환 전에 원래 게시 목적을 보존해 운영으로 직접 이동!
  if (t === 'wiz-deploy' || t === 'deploy') return { area: 'ops', tab: 'ops-1', legacyAmbiguousFinish: false };
  if (t.startsWith('ops-')) return { area: 'ops', tab: t, legacyAmbiguousFinish: false };
  if (t.startsWith('manage-')) return { area: 'manage', tab: t, legacyAmbiguousFinish: false };
  if (t === 'wiz-finish') {
    if (intent === 'deploy') return { area: 'ops', tab: 'ops-1', legacyAmbiguousFinish: false };
    if (intent === 'export') return { area: 'create', tab: 'create-6', legacyAmbiguousFinish: false };
    return { area: 'create', tab: 'create-6', legacyAmbiguousFinish: true };
  }
  if (t === 'wiz-type') return { area: 'create', tab: 'create-2', legacyAmbiguousFinish: false };
  if (t === 'wiz-theme' || t === 'wiz-photo') return { area: 'create', tab: 'create-3', legacyAmbiguousFinish: false };
  if (t === 'wiz-basic' || t === 'wiz-schedule') return { area: 'create', tab: 'create-4', legacyAmbiguousFinish: false };
  if (t === 'wiz-reg') return { area: 'create', tab: 'create-5', legacyAmbiguousFinish: false };
  if (t.startsWith('create-')) return { area: 'create', tab: t, legacyAmbiguousFinish: false };
  return { area: 'create', tab: 'create-1', legacyAmbiguousFinish: false };
}

function persistNavPosition(pushHistory = false) {
  const snap = {
    area: state.area,
    mode: state.mode,
    tab: state.tab,
    opsStep: githubOpsUiState.activeStep,
    manageStep: projectUiState.manageStep,
    editSection: projectUiState.editSection,
    editHubActive: projectUiState.editHubActive,
    previewHash: state.previewHash,
  };
  try {
    sessionStorage.setItem(scopedLsKey(NAV_SESSION_KEY), JSON.stringify(snap));
  } catch (e) { /* ignore */ }
  if (pushHistory && typeof history !== 'undefined' && history.pushState) {
    const hTag = state.mode === 'full' ? `#full:${state.tab}` : `#${state.area}:${state.tab}`;
    if (location.hash !== hTag) {
      try { history.pushState(snap, '', hTag); } catch (e) { /* ignore */ }
    }
  }
}

function restoreNavPositionOnBoot() {
  const hashRaw = String(location.hash || '').replace(/^#/, '').trim();
  if (hashRaw) {
    if (hashRaw.startsWith('full:')) {
      state.mode = 'full';
      state.tab = hashRaw.slice(5) || 'start';
      state.area = 'create';
      return;
    }
    if (hashRaw.includes(':')) {
      const [ar, tb] = hashRaw.split(':', 2);
      if (['home', 'create', 'ops', 'manage'].includes(ar)) {
        state.mode = 'wizard';
        state.area = ar;
        state.tab = tb || (ar === 'ops' ? 'ops-1' : (ar === 'manage' ? 'manage-1' : 'create-1'));
        if (ar === 'ops') githubOpsUiState.activeStep = Number(state.tab.split('-')[1] || 1);
        if (ar === 'manage') projectUiState.manageStep = Number(state.tab.split('-')[1] || 1);
        return;
      }
    }
    if (LEGACY_WIZARD_STEP_ALIASES[hashRaw] || hashRaw.startsWith('create-') || hashRaw.startsWith('ops-') || hashRaw.startsWith('manage-') || hashRaw === 'home') {
      const res = resolveAreaAndStepFromTab(hashRaw);
      state.mode = 'wizard';
      state.area = res.area;
      state.tab = res.tab;
      state.showLegacyFinishChoice = res.legacyAmbiguousFinish;
      return;
    }
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(scopedLsKey(NAV_SESSION_KEY)) || 'null');
    if (saved && saved.area) {
      state.mode = saved.mode === 'full' ? 'full' : 'wizard';
      state.area = saved.area;
      state.tab = saved.tab || 'create-1';
      if (saved.opsStep) githubOpsUiState.activeStep = saved.opsStep;
      if (saved.manageStep) projectUiState.manageStep = saved.manageStep;
      if (saved.editSection) projectUiState.editSection = saved.editSection;
      if (typeof saved.editHubActive === 'boolean') projectUiState.editHubActive = saved.editHubActive;
      if (saved.previewHash) state.previewHash = saved.previewHash;
      return;
    }
  } catch (e) { /* ignore */ }
  // 첫 방문/새 탭에서는 처음 화면(3대 작업 카드 + 최근 작업)으로 시작 (§1, §3)
  state.area = state.mode === 'full' ? 'create' : 'home';
  state.tab = state.mode === 'full' ? 'start' : 'create-1';
}

// 영역 이동 전 자동 저장 확인 (§3: 저장 실패 시 현재 화면을 보존하고 다시 저장·백업을 제공)
export function navigateToArea(nextArea, nextTab = '', opts = {}) {
  const { intent = '', forceIgnoreSaveError = false, pushHistory = true } = opts;
  if (!forceIgnoreSaveError && state.area !== 'home' && state.data && !isUserManuscriptBlank(state.data)) {
    saveNow();
    if (projectUiState.lastSaveError) {
      toast('자동 저장에 실패해 현재 화면을 그대로 유지했습니다. 상단 배너에서 다시 저장하거나 수정용 백업 ZIP을 받아 주세요.', 'bad');
      renderTab();
      return false;
    }
  }

  state.mode = 'wizard';
  try { localStorage.setItem(scopedLsKey(MODE_KEY), 'wizard'); } catch (e) { /* ignore */ }

  if (nextArea === 'home') {
    state.area = 'home';
    clearGithubRightPaneOverlay();
  } else if (nextArea === 'ops') {
    state.area = 'ops';
    const stepTarget = nextTab && nextTab.startsWith('ops-') ? nextTab : (state.lastAreaTabs.ops || 'ops-1');
    state.tab = stepTarget;
    state.lastAreaTabs.ops = stepTarget;
    githubOpsUiState.activeStep = Math.min(5, Math.max(1, Number(stepTarget.split('-')[1] || 1)));
    projectUiState.entryTrack = 'new';
  } else if (nextArea === 'manage') {
    state.area = 'manage';
    clearGithubRightPaneOverlay();
    let mTab = nextTab && nextTab.startsWith('manage-') ? nextTab : (state.lastAreaTabs.manage || 'manage-1');
    if (!nextTab && projectUiState.editHubActive && !isUserManuscriptBlank(state.data)) {
      mTab = `manage-${projectUiState.manageStep || 2}`;
    }
    state.tab = mTab;
    state.lastAreaTabs.manage = mTab;
    projectUiState.manageStep = Math.min(4, Math.max(1, Number(mTab.split('-')[1] || 1)));
    projectUiState.entryTrack = 'edit';
  } else {
    // 'create' 또는 레거시 탭 ID
    const resolved = nextTab ? resolveAreaAndStepFromTab(nextTab, intent) : { area: 'create', tab: state.lastAreaTabs.create || 'create-1', legacyAmbiguousFinish: false };
    if (resolved.area === 'ops') {
      return navigateToArea('ops', resolved.tab, opts);
    }
    state.area = 'create';
    clearGithubRightPaneOverlay();
    state.tab = resolved.tab;
    state.lastAreaTabs.create = resolved.tab;
    state.showLegacyFinishChoice = Boolean(resolved.legacyAmbiguousFinish);
    projectUiState.entryTrack = 'new';
    projectUiState.comparingBeforeEdit = false;
  }

  syncModeButtons();
  syncAreaLayoutChrome();
  renderNav();
  renderTab();
  persistNavPosition(pushHistory);
  const p = $('#panel');
  if (p) p.scrollTop = 0;
  refreshPreview({ immediate: true });
  setTimeout(updatePcPreviewScale, 15);
  return true;
}

if (typeof window !== 'undefined') {
  window.__confStudioNavigate = navigateToArea;
  window.addEventListener('popstate', (ev) => {
    if (ev.state && ev.state.area) {
      state.mode = ev.state.mode || 'wizard';
      navigateToArea(ev.state.area, ev.state.tab, { forceIgnoreSaveError: true, pushHistory: false });
    } else {
      restoreNavPositionOnBoot();
      syncAreaLayoutChrome();
      renderNav();
      renderTab();
    }
  });
}

function syncAreaLayoutChrome() {
  const lay = $('#workspace-layout');
  const effArea = state.mode === 'full' ? 'create' : state.area;
  if (lay) lay.setAttribute('data-area', effArea);

  document.querySelectorAll('#top-area-tabs [data-area-target]').forEach((btn) => {
    const tgt = btn.getAttribute('data-area-target');
    const on = state.mode === 'wizard' && (state.area === tgt || (state.area === 'home' && tgt === 'create'));
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });

  // 모바일 상단 영역명 + '현재 단계 / 전체 단계' 및 하단 이전·다음 도크 갱신 (§3)
  const mobNameEl = $('#mob-area-name');
  const mobStepEl = $('#mob-step-counter');
  const mobPrev = $('#mob-btn-prev');
  const mobNext = $('#mob-btn-next');
  if (state.mode === 'full') {
    const idx = Math.max(0, TABS.findIndex((t) => t.id === state.tab));
    if (mobNameEl) mobNameEl.textContent = '전체 편집';
    if (mobStepEl) mobStepEl.textContent = `${idx + 1} / ${TABS.length} 탭`;
    if (mobPrev) mobPrev.hidden = idx <= 0;
    if (mobNext) mobNext.hidden = idx >= TABS.length - 1;
  } else if (state.area === 'home') {
    if (mobNameEl) mobNameEl.textContent = '홈페이지 제작 · 시작 화면';
    if (mobStepEl) mobStepEl.textContent = '디자인 선택 · 미리보기';
    if (mobPrev) mobPrev.hidden = true;
    if (mobNext) mobNext.hidden = true;
  } else {
    const stepsList = state.area === 'ops' ? OPS_5_STEPS : (state.area === 'manage' ? MANAGE_4_STEPS : WIZARD_STEPS);
    const areaTitle = state.area === 'ops' ? '홈페이지 운영 (GitHub에 올리기)' : (state.area === 'manage' ? '홈페이지 관리 (기존 내용 고치기)' : '홈페이지 제작');
    const idx = Math.max(0, stepsList.findIndex((s) => s.id === state.tab));
    if (mobNameEl) mobNameEl.textContent = areaTitle;
    if (mobStepEl) mobStepEl.textContent = `${idx + 1} / ${stepsList.length} 단계`;
    if (mobPrev) {
      mobPrev.hidden = idx <= 0;
      mobPrev.onclick = () => { if (idx > 0) navigateToArea(state.area, stepsList[idx - 1].id); };
    }
    if (mobNext) {
      mobNext.hidden = idx >= stepsList.length - 1;
      mobNext.onclick = () => { if (idx < stepsList.length - 1) navigateToArea(state.area, stepsList[idx + 1].id); };
    }
  }
}

// ---------------------------------------------------------------- 시작
init();
async function init() {
  // 1) 로컬 실행 프로필(profile_id) 및 포크 보호 메타를 सबसे 먼저 확정해 localStorage / IndexedDB 격리를 보장한다 (§2A-5)
  await ensureStudioProfileInitialized();
  state.mode = loadMode();
  restoreNavPositionOnBoot();
  wireChrome();
  syncModeButtons();
  await E.loadSavedAssets();
  const savedMeta = loadStudioMeta();
  if (savedMeta) {
    if (savedMeta.eventType && EVENT_TYPE_BY_ID[savedMeta.eventType]) state.studio.eventType = savedMeta.eventType;
    if (savedMeta.modifiers) state.studio.modifiers = savedMeta.modifiers;
    if (savedMeta.activeTemplateId && TEMPLATE_BY_ID[savedMeta.activeTemplateId]) state.studio.activeTemplateId = savedMeta.activeTemplateId;
    if (savedMeta.recommendedTemplateId) state.studio.recommendedTemplateId = savedMeta.recommendedTemplateId;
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
    state.data.web_style = 'tpl-05-speaker-workshop';
    state.studio.activeTemplateId = 'tpl-05-speaker-workshop';
    state.studio.hadExistingDraftOnBoot = false;
    state.studio.previewSampleMode = 'sample';
    state.recInfo = recommendWebStyleLocal(state.data);
  }
  ensureAutoIds(state.data);
  ensureProjectId(state.data);
  if (!state.savedCheckpoint) state.savedCheckpoint = captureDesignSnapshot('초기 기준 시안');
  state.previewLang = (state.studio.modifiers && state.studio.modifiers.international) || state.data.lang_default === 'en' ? 'en' : 'ko';
  syncPreviewLangButtons();
  syncCheckpointToolbar();
  syncAreaLayoutChrome();
  renderNav();
  renderTab();
  renderStudioModals();
  renderPreEngineCachedPreview();
  updatePcPreviewScale();
  bootEngine();
  refreshFactchatSessionStatus().then(async () => {
    await refreshRecentProjectsList();
    syncTopHeaderIndicators();
    renderTab();
    renderStudioModals();
  });
  refreshGalleryRuntimeState().then(() => {
    if ($('#hero-studio-panel')) renderTab();
  });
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
    const isLocal = readinessUiState.serverConnected || E.isNativeServerMode();
    envEl.textContent = `${isLocal ? '내 PC 로컬 실행' : '공개 정적 웹'} · ${verShort}`;
    envEl.className = 'env-build-badge ' + (isLocal ? 'is-local' : 'is-public');
  }
  const fcBtn = $('#btn-top-factchat-key');
  if (fcBtn) {
    const fc = readinessUiState.factchat || {};
    const connected = Boolean(fc.configured && fc.state && fc.state !== 'disconnected');
    const verified = ['auth_verified', 'image_supported', 'generation_succeeded'].includes(fc.state);
    const lblText = connected
      ? (verified ? 'FactChat 연결 확인됨' : 'FactChat 키 설정됨(미검증)')
      : '서울대 FactChat API 키 연결';
    const lblSpan = fcBtn.querySelector('.fc-label');
    if (lblSpan) lblSpan.textContent = lblText;
    else fcBtn.textContent = lblText;
    fcBtn.classList.toggle('is-connected', connected);
    fcBtn.classList.toggle('is-verified', verified);
  }
  syncAreaLayoutChrome();
}

function focusOrOpenFactchatKeyEntry() {
  readinessUiState.modalOpen = true;
  renderStudioModals();
  setTimeout(() => {
    document.getElementById('factchat-masked-key-input')?.focus();
  }, 30);
}

function renderStudioHelpModal() {
  if (!readinessUiState.helpModalOpen) return null;
  const close = () => { readinessUiState.helpModalOpen = false; renderStudioModals(); };
  const itRequestText = `[학술행사 홈페이지 제작 도구용 Python 3 설치 협조 요청]\n안녕하세요. 학술행사 정적 홈페이지 로컬 제작 도구(conference-site)를 업무용 PC(127.0.0.1 루프백 전용)에서 실행하기 위해 공식 Python 3.10 이상(python.org 또는 Microsoft Store 공식 배포본) 사용자 범위 설치 가능 여부 확인을 부탁드립니다. 관리자 권한이나 보안 설정 해제는 필요하지 않습니다. 감사합니다.`;

  return h('div', {
    class: 'studio-modal-backdrop',
    id: 'studio-help-modal-backdrop',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'studio-help-modal-title',
    onclick: (ev) => { if (ev.target === ev.currentTarget) close(); },
  }, [
    h('div', { class: 'studio-modal-card', id: 'studio-help-modal' }, [
      h('div', { class: 'studio-modal-head' }, [
        h('div', {}, [
          h('span', { class: 'starter-eyebrow', text: '직원별 PC 독립 실행 · 포크 · 수동 복구 안내' }),
          h('h2', { id: 'studio-help-modal-title', style: 'margin:2px 0 0;font-size:19px', text: '내 컴퓨터에서 스튜디오 실행 및 도움말' }),
        ]),
        h('div', { class: 'row', style: 'gap:6px' }, [
          readinessUiState.serverConnected ? h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-help-shutdown-server',
            text: '스튜디오 로컬 서버 종료',
            onclick: async () => {
              await shutdownLocalStudioServer({ toast, onRerender: () => { syncTopHeaderIndicators(); renderTab(); renderStudioModals(); } });
            },
          }) : null,
          h('button', { type: 'button', class: 'btn-sm ghost', id: 'btn-close-help-modal', text: '닫기', onclick: close }),
        ]),
      ]),

      h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '최초 개발자의 Mac mini가 꺼져 있어도 각 직원이 자기 PC에서 ZIP을 내려받거나 포크해 완전히 독립적으로 제작·운영·관리할 수 있습니다.' }),

      h('div', { class: 'box', style: 'margin-bottom:10px' }, [
        h('b', { text: '1. Windows에서 실행 (기본 경로 · Git/터미널 불필요)' }),
        h('ol', { style: 'margin:6px 0 6px;padding-left:18px;font-size:12.8px;line-height:1.6' }, [
          h('li', { text: 'GitHub 저장소 상단 초록색 [Code → Download ZIP]을 받아 반드시 [모두 추출(압축 풀기)]을 실행합니다(ZIP 압축 창 안에서 바로 실행 금지).' }),
          h('li', { text: '압축을 푼 폴더 안의 Start-Studio-Windows.cmd 를 더블클릭하면 브라우저(http://127.0.0.1:8765/)가 자동으로 열립니다.' }),
          h('li', { text: '본인 FactChat 키를 저장하면 현재 PC의 Windows 자격 증명 관리자(로밍 안 됨)에만 안전하게 보관됩니다.' }),
        ]),
        h('details', {}, [
          h('summary', { style: 'font-size:12px;cursor:pointer;color:var(--muted)', text: 'Windows 실행기 실패 시 PowerShell 수동 실행 명령 보기' }),
          h('pre', { class: 'gh-handover-preview', style: 'margin-top:6px;font-size:11.8px', text: ['Get-Location', 'Get-ChildItem', 'py -3 --version', 'py -3 .\\scripts\\start_studio.py'].join('\n') }),
        ]),
      ]),

      h('div', { class: 'box', style: 'margin-bottom:10px' }, [
        h('b', { text: '2. Mac에서 실행 (Apple Silicon · Intel 공통)' }),
        h('ol', { style: 'margin:6px 0 6px;padding-left:18px;font-size:12.8px;line-height:1.6' }, [
          h('li', { text: '내려받은 ZIP을 더블클릭해 압축을 푼 뒤 폴더 안의 Start-Studio-Mac.command 를 실행합니다.' }),
          h('li', { text: '본인 FactChat 키 저장을 선택하면 현재 Mac 로그인 키체인(이 설치 프로필 전용)에만 보관됩니다.' }),
        ]),
        h('details', {}, [
          h('summary', { style: 'font-size:12px;cursor:pointer;color:var(--muted)', text: 'macOS 터미널 수동 실행 명령 보기' }),
          h('pre', { class: 'gh-handover-preview', style: 'margin-top:6px;font-size:11.8px', text: ['pwd', 'ls', 'python3 --version', 'python3 scripts/start_studio.py'].join('\n') }),
        ]),
      ]),

      h('div', { class: 'box', style: 'margin-bottom:10px' }, [
        h('b', { text: '3. GitHub에서 포크(Fork)해 사용하려는 직원 안내' }),
        h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '코드를 직접 관리하려면 우측 상단 [Fork]로 본인·기관 포크를 만든 뒤 그 포크에서 복제하거나 ZIP을 받아 같은 실행기를 씁니다. 원본 저장소 쓰기 권한은 필요 없으며, 포크 저장소 자체를 행사 게시 대상으로 덮어쓰지 않도록 자동 보호됩니다.' }),
      ]),

      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-copy-it-python-request',
          text: '기관 전산 담당자 Python 설치 요청 문구 복사',
          onclick: async () => {
            await navigator.clipboard.writeText(itRequestText);
            toast('전산 담당자 협조 요청 문구를 복사했습니다.');
          },
        }),
        h('a', { class: 'btn-sm ghost', href: 'docs/manual-web.md', target: '_blank', rel: 'noopener', text: '전체 사용 설명서 ↗' }),
        h('a', { class: 'btn-sm ghost', href: 'docs/manual-github-pages.html', target: '_blank', rel: 'noopener', text: 'GitHub 운영 매뉴얼 ↗' }),
      ]),
    ]),
  ]);
}

function renderStudioModals() {
  const mount = document.getElementById('studio-modals-root');
  if (!mount) return;
  mount.innerHTML = '';
  const fcModal = renderFactchatKeyModal({
    onRerender: () => {
      syncTopHeaderIndicators();
      renderTab();
      renderStudioModals();
    },
    toast,
    onShutdownStudio: async () => {
      await shutdownLocalStudioServer({
        toast,
        onRerender: () => {
          readinessUiState.modalOpen = false;
          syncTopHeaderIndicators();
          renderTab();
          renderStudioModals();
        },
      });
    },
  });
  if (fcModal) mount.appendChild(fcModal);
  const helpModal = renderStudioHelpModal();
  if (helpModal) mount.appendChild(helpModal);
  const tplModal = renderTemplateGalleryModal(templateGalleryHooks());
  if (tplModal) mount.appendChild(tplModal);
  const deModal = renderDirectEditModal(directEditHooks());
  if (deModal) mount.appendChild(deModal);
}

function makeProjectHooks() {
  return {
    getCurrentData: () => state.data,
    getSavedAt: () => state.savedAt,
    isBlankFn: isUserManuscriptBlank,
    toast,
    rerender: () => { renderNav(); renderTab(); syncTopHeaderIndicators(); },
    onDownloadRecoveryBackup: () => downloadHandover(),
    onEnterManageStep: (stepNo) => {
      projectUiState.manageStep = stepNo;
      navigateToArea('manage', `manage-${stepNo}`);
    },
    onNavigateManageStep: (stepNo) => {
      projectUiState.manageStep = stepNo;
      navigateToArea('manage', `manage-${stepNo}`);
    },
    onNavigatePreviewHash: (pvHash) => {
      if (pvHash) navigatePreview(pvHash);
    },
    onOpenOpsStatus: () => {
      githubOpsUiState.subMode = 'check-status';
      navigateToArea('ops', 'ops-5');
    },
    onHandoverRepublishToOps: async ({ hasPublishedTarget, hasAnyChange, diffs }) => {
      saveNow();
      await refreshCheck();
      await refreshZipAudit(true);
      githubOpsUiState.standaloneZipReport = null;
      if (hasPublishedTarget) {
        githubOpsUiState.subMode = hasAnyChange ? 'update-site' : 'check-status';
        githubOpsUiState.handoverBannerText = hasAnyChange
          ? `관리에서 수정한 내용(${(diffs || []).join(', ') || '변경분'})을 인계받았습니다. 기존 저장소·브랜치 설정을 유지하므로 저장소 생성과 Pages 설정을 건너뛰고 바로 [운영 3. 파일 올리기]부터 진행합니다.`
          : '변경된 자료가 없어 게시 상태 확인 단계로 이동했습니다.';
        navigateToArea('ops', hasAnyChange ? 'ops-3' : 'ops-5');
      } else {
        githubOpsUiState.subMode = 'first-publish';
        githubOpsUiState.handoverBannerText = '수정한 행사를 GitHub에 처음 공개하기 위해 운영 1단계로 인계했습니다.';
        navigateToArea('ops', 'ops-1');
      }
    },
    onSwitchTrack: (nextTrack) => {
      if (nextTrack === 'edit') navigateToArea('manage', projectUiState.editHubActive ? 'manage-2' : 'manage-1');
      else navigateToArea('create', 'create-1');
    },
    onResumeLatest: async (latestRec) => {
      if (!isUserManuscriptBlank(state.data)) {
        if (!projectUiState.editBaselineData) projectUiState.editBaselineData = cloneJson(state.data);
        projectUiState.editHubActive = true;
        navigateToArea('manage', 'manage-2');
        return;
      }
      if (latestRec && latestRec.projectId) {
        await executeAtomicProjectSwitch(makeProjectHooks(), async () => {
          const { proj, assets } = await loadProjectWithAssetsFromVault(latestRec.projectId);
          return {
            data: proj.data,
            assets,
            isLocalRecent: true,
            kindKo: '최근 작업 복원',
            restoredItems: [`행사명(${proj.titleKo})`, `사진·첨부 ${assets.length}개`],
            recheckItems: [],
            toastMsg: `"${proj.titleKo}" 작업을 열었습니다.`,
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
      setData(restored, '수정 전 원래 내용으로 되돌렸습니다.');
    },
    onSaveModifiedLocalOnly: async () => {
      try {
        await saveProjectToVault(state.data, null, { locallyModified: true });
        projectUiState.editBaselineSavedLocally = true;
        saveNow();
        renderTab();
        toast('수정본을 이 PC 보관함에 저장했습니다(인터넷 공개본은 재게시 후 반영됩니다).');
      } catch (e) {
        renderTab();
      }
    },
    onSaveModifiedLocalAndBackupZip: async () => {
      try {
        await saveProjectToVault(state.data, null, { locallyModified: true });
        projectUiState.editBaselineSavedLocally = true;
        saveNow();
        renderTab();
      } catch (e) {
        renderTab();
      }
      await downloadHandover();
    },
    onSaveModifiedBackupZip: async () => {
      try {
        await saveProjectToVault(state.data, null, { locallyModified: true });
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
        toast(`선택한 파일 이름이 누락된 경로(${missingPaths.join(', ')})와 일치하지 않습니다.`, 'warn');
      }
    },
    onCloneNextEditionById: (pid) => cloneCurrentOrVaultEventToNextEdition(pid),
    onOpenExternalAiUrlModal: () => urlBox('reedit-ext'),
    renderSectionEditor: (secId, container) => renderReeditSectionFields(secId, container),
  };
}

function renderReeditSectionFields(secId, container) {
  const c = ctx();
  if (secId === 'venue' || secId === 'basic') {
    const basicTab = TABS.find((t) => t.id === 'basic');
    const venueFields = (basicTab && basicTab.fields)
      ? basicTab.fields.filter((f) => ['title', 'subtitle', 'dates', 'venue', 'slug'].includes(f.key))
      : [];
    const box = h('div', { class: 'form' });
    renderFields(box, venueFields, c);
    container.appendChild(box);
    return;
  }
  if (secId === 'schedule') {
    container.appendChild(renderSoloMultiDayDedupCard());
    container.appendChild(scheduleDateBar());
    container.appendChild(renderPasteHelper({ mode: 'both', getRoot: () => state.data, onApplied: onPasteApplied, toast }));
    const box = h('div', { class: 'form' });
    renderFields(box, WIZARD_SCHEDULE_FIELDS, c);
    container.appendChild(box);
    return;
  }
  if (secId === 'registration' || secId === 'reg') {
    container.appendChild(renderDeadlinesAndLifecyclePanel(academicOpsHooks()));
    container.appendChild(renderRegistrationStep5Panel({
      getRoot: () => state.data,
      onChanged: changed,
      makeScript: () => E.callJson('registration_code', JSON.stringify(state.data)),
      saveFile: save,
      onJump: jumpToPath,
      toast,
      rerender: () => { renderTab(); refreshPreview({ immediate: true }); },
    }));
    return;
  }
  if (secId === 'notices' || secId === 'notice') {
    const moreTab = TABS.find((t) => t.id === 'more');
    const noticeFields = (moreTab && moreTab.fields) ? moreTab.fields.filter((f) => f.key === 'notices' || f.key === 'downloads') : [];
    const box = h('div', { class: 'form' });
    renderFields(box, noticeFields, c);
    container.appendChild(box);
    return;
  }
  if (secId === 'design') {
    container.appendChild(CUSTOM.createStep3MediaDesign());
    return;
  }
  if (secId === 'contact') {
    const basicTab = TABS.find((t) => t.id === 'basic');
    const peopleTab = TABS.find((t) => t.id === 'people');
    const hostFields = (basicTab && basicTab.fields) ? basicTab.fields.filter((f) => ['host', 'about'].includes(f.key)) : [];
    const box = h('div', { class: 'form' });
    renderFields(box, [...hostFields, ...((peopleTab && peopleTab.fields) || [])], c);
    container.appendChild(box);
    return;
  }
}

function bootEngine() {
  E.start(setStatus).then(async () => {
    syncTopHeaderIndicators();
    state.themes = await E.callJson('themes_list');
    await migrateSingleDraftOnBoot(state.data, state.savedAt);
    renderTab();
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
    const raw = localStorage.getItem(scopedLsKey(DRAFT_KEY));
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
    const curRaw = localStorage.getItem(scopedLsKey(DRAFT_KEY));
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
    localStorage.setItem(scopedLsKey(DRAFT_KEY), JSON.stringify({ data: state.data, savedAt: nextIso, rev: state.draftRev, tabId: TAB_SESSION_ID, autoRecommend: Boolean(state.autoRecommend) }));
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
  if (ev.key !== scopedLsKey(DRAFT_KEY) || !ev.newValue) return;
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
  try { localStorage.setItem(scopedLsKey(SPLIT_KEY), mode); } catch (e) { /* ignore */ }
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
  const btnDirectToggle = $('#btn-toggle-direct-edit');
  if (btnDirectToggle) {
    btnDirectToggle.addEventListener('click', () => {
      directEditState.clickToEditEnabled = !directEditState.clickToEditEnabled;
      const on = directEditState.clickToEditEnabled;
      btnDirectToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
      btnDirectToggle.classList.toggle('is-direct-on', on);
      btnDirectToggle.textContent = on ? '✎ 클릭 편집 켜짐' : '✎ 클릭 편집 꺼짐';
      const fr = $('#preview-frame');
      if (fr && fr.contentWindow) {
        try { fr.contentWindow.postMessage({ type: 'conf-preview-direct-mode', enabled: on }, '*'); } catch (e) { /* ignore */ }
      }
    });
  }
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
  $('#btn-save').addEventListener('click', downloadHandover);

  const brandHome = $('#btn-brand-home');
  if (brandHome) {
    brandHome.addEventListener('click', (ev) => {
      ev.preventDefault();
      navigateToArea('home');
    });
  }
  document.querySelectorAll('#top-area-tabs [data-area-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-area-target');
      navigateToArea(target);
    });
  });
  const topFcBtn = $('#btn-top-factchat-key');
  if (topFcBtn) {
    topFcBtn.addEventListener('click', () => focusOrOpenFactchatKeyEntry());
  }
  const topHelpBtn = $('#btn-top-help');
  if (topHelpBtn) {
    topHelpBtn.addEventListener('click', () => {
      readinessUiState.helpModalOpen = true;
      renderStudioModals();
    });
  }
  window.addEventListener('focusin', (ev) => {
    const tag = ev.target && ev.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      document.body.classList.add('is-keyboard-open');
    }
  });
  window.addEventListener('focusout', () => {
    setTimeout(() => {
      const ae = document.activeElement;
      const tag = ae && ae.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        document.body.classList.remove('is-keyboard-open');
      }
    }, 60);
  });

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
    if (e.key === 'Escape') {
      if (directEditState.open) { directEditState.open = false; directEditState.target = null; renderStudioModals(); return; }
      if (galleryUiState.fullscreenId) { galleryUiState.fullscreenId = ''; renderStudioModals(); return; }
      if (galleryUiState.modalOpen) { galleryUiState.modalOpen = false; renderStudioModals(); return; }
      if (state.fullscreenPreview) toggleFullscreenPreview(false);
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
    const savedSplit = localStorage.getItem(scopedLsKey(SPLIT_KEY));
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
  const prevTab = state.tab;
  if (nextMode === 'wizard') {
    const dest = targetTab || FULL_TO_WIZ[prevTab] || 'create-4';
    const res = resolveAreaAndStepFromTab(dest);
    navigateToArea(res.area, res.tab);
    return;
  }
  // 전체 편집 12탭 중 'deploy'를 고른 경우에는 §7 지침대로 운영으로 직접 연결하되 full 탭 접근도 호환
  state.mode = 'full';
  try { localStorage.setItem(scopedLsKey(MODE_KEY), 'full'); } catch (e) { /* ignore */ }
  state.tab = targetTab || WIZ_TO_FULL[prevTab] || 'basic';
  clearGithubRightPaneOverlay();
  syncModeButtons();
  syncAreaLayoutChrome();
  renderNav();
  renderTab();
  persistNavPosition(true);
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
  if (stepId === 'create-1') {
    return isAccountPrepAcknowledged() ? h('span', { class: 'badge ok', text: '✓' }) : null;
  }
  if (stepId === 'create-2') {
    return state.studio.eventType ? h('span', { class: 'badge ok', text: '✓' }) : null;
  }
  if (stepId === 'create-3') {
    if (d.hero && d.hero.image) return h('span', { class: 'badge ok', text: '이미지' });
    if (ed._explicit_no_photo || ed.visual_mode === 'typographic' || ed.folio) return h('span', { class: 'badge ok', text: '활자' });
    return null;
  }
  if (stepId === 'create-4') {
    const okBasic = !!(tl(d.title).trim() && d.dates && d.dates.start && d.venue && tl(d.venue.name).trim() && d.slug);
    const spN = (d.speakers || []).filter((s) => s && tl(s.name).trim()).length;
    const dayN = (d.program || []).length;
    if (okBasic && (spN || dayN)) return h('span', { class: 'badge ok', text: `${spN}명·${dayN}일` });
    if (okBasic) return h('span', { class: 'badge ok', text: '✓' });
    return null;
  }
  if (stepId === 'create-5') {
    const reg = d.registration || {};
    const m = inferRegistrationMode(reg);
    if (m === 'none') return h('span', { class: 'badge ok', text: '생략' });
    if (m === 'd1' && reg.d1 && reg.d1.enabled) return h('span', { class: 'badge ok', text: reg.d1.api_base ? '자체관리' : '자체(체험)' });
    if (reg.form_url || reg.endpoint) return h('span', { class: 'badge ok', text: '연결' });
    return null;
  }
  if (stepId === 'create-6') {
    if (state.check && !isUserManuscriptBlank(d)) {
      const n = state.check.errors.length;
      if (n) return h('span', { class: 'badge bad', text: `보완 ${n}` });
      return h('span', { class: 'badge ok', text: '준비됨' });
    }
  }
  return null;
}

function renderNav() {
  const nav = $('#tabs');
  if (!nav) return;
  nav.innerHTML = '';
  syncAreaLayoutChrome();

  if (state.mode === 'wizard') {
    if (state.area === 'home') return;

    if (state.area === 'ops') {
      nav.appendChild(h('div', { class: 'nav-cap', text: '홈페이지 운영 · GitHub에 올리기' }));
      for (const s of OPS_5_STEPS) {
        const on = githubOpsUiState.activeStep === s.step;
        nav.appendChild(h('button', {
          type: 'button',
          id: `nav-tab-${s.id}`,
          class: 'tab wiz-tab' + (on ? ' on' : ''),
          'aria-current': on ? 'step' : null,
          onclick: () => navigateToArea('ops', s.id),
        }, [
          h('span', { class: 'ti wiz-step-no', text: s.icon }),
          h('span', { class: 'tab-txt' }, [h('span', { text: `운영 ${s.step}. ${s.title}` }), h('span', { class: 'tab-sub', text: s.sub })]),
        ]));
      }
      nav.appendChild(h('div', { class: 'nav-switch' }, [
        h('button', { type: 'button', text: '← 처음 화면 (영역 선택)', onclick: () => navigateToArea('home') }),
      ]));
      return;
    }

    if (state.area === 'manage') {
      nav.appendChild(h('div', { class: 'nav-cap', text: '홈페이지 관리 · 기존 내용 고치기' }));
      for (const s of MANAGE_4_STEPS) {
        const on = projectUiState.manageStep === s.step;
        nav.appendChild(h('button', {
          type: 'button',
          id: `nav-tab-${s.id}`,
          class: 'tab wiz-tab' + (on ? ' on' : ''),
          'aria-current': on ? 'step' : null,
          onclick: () => navigateToArea('manage', s.id),
        }, [
          h('span', { class: 'ti wiz-step-no', text: s.icon }),
          h('span', { class: 'tab-txt' }, [h('span', { text: `관리 ${s.step}. ${s.title}` }), h('span', { class: 'tab-sub', text: s.sub })]),
        ]));
      }
      nav.appendChild(h('div', { class: 'nav-switch' }, [
        h('button', { type: 'button', text: '세부 설정 전체 편집 (12탭) →', onclick: () => setMode('full') }),
      ]));
      return;
    }

    // state.area === 'create' (홈페이지 제작 6단계)
    nav.appendChild(h('button', {
      type: 'button',
      class: 'tab wiz-back-start-btn',
      id: 'btn-nav-back-home',
      onclick: () => navigateToArea('home'),
    }, [
      h('span', { text: '← 시작 화면 (디자인·안내문)' }),
    ]));
    nav.appendChild(h('div', { class: 'nav-cap', text: '홈페이지 제작 · 세부 단계' }));
    for (const s of WIZARD_STEPS) {
      const on = s.id === state.tab;
      const b = h('button', {
        type: 'button',
        id: `nav-tab-${s.id}`,
        class: 'tab wiz-tab' + (on ? ' on' : ''),
        'aria-current': on ? 'step' : null,
        onclick: () => navigateToArea('create', s.id),
      }, [
        h('span', { class: 'ti wiz-step-no', text: s.icon }),
        h('span', { class: 'tab-txt' }, [h('span', { text: `제작 ${s.step}. ${s.title}` }), h('span', { class: 'tab-sub', text: s.sub })]),
      ]);
      const badge = wizardStepBadge(s.id);
      if (badge) b.appendChild(badge);
      nav.appendChild(b);
    }
    nav.appendChild(h('div', { class: 'nav-switch' }, [
      h('button', { type: 'button', text: '고급 전체 편집 (12탭) →', onclick: () => setMode('full') }),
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
    h('button', { type: 'button', class: 'qp-orb', title: '자동 점검 및 배포 화면으로 이동', 'aria-label': '자동 점검 및 배포 화면으로 이동', html: ICON_CHECK_ORB, onclick: () => { if (state.mode === 'wizard') navigateToArea('create', 'create-6'); else state.tab = 'export'; renderNav(); renderTab(); $('#panel').scrollTop = 0; } }),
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
      focusOrOpenFactchatKeyEntry();
    },
    onAutoRecommendDesignForImageMode: (imgMode) => {
      // 사용자가 직접 다른 디자인을 고정 선택하기 전에는 이미지 방식에 맞춰 3종 디자인 중 하나를 자동 추천 적용 (§4 제작 3)
      if (state.studio.overallDesignPicked) return;
      const eo = ensureEditorialDesignObj();
      if (imgMode === 'none') {
        const spScale = state.studio.modifiers && state.studio.modifiers.speaker_scale;
        const targetOd = spScale === 'solo' ? 'lecture-focus' : 'schedule-focus';
        eo.overall_design_choice = targetOd;
      } else {
        const recByType = RECOMMENDED_DESIGN_BY_EVENT_TYPE[state.studio.eventType] || 'photo-focus';
        eo.overall_design_choice = recByType;
        const odObj = OVERALL_DESIGNS_3.find((x) => x.id === recByType) || OVERALL_DESIGNS_3[0];
        if (imgMode === 'photo' || imgMode === 'ai') eo.composition = odObj.composition;
      }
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
      h('span', { class: 'starter-eyebrow', text: '제작 2 · 행사 형태 7종' }),
      h('h3', { class: 'wiz-question-heading', text: '어떤 행사를 준비하고 계신가요?' }),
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

  // 첫 입력 시 나머지 영역이 갑자기 비어 보이지 않도록 부분 입력 중에는 'hybrid'(내 입력 + 미입력 예시 보완),
  // 연사나 일정까지 본격 입력되면 'manuscript'로 자연스럽게 전환한다 (공개본에는 언제나 예시 0건!)
  if (joined && !isDesignOnlyPath(joined) && !isUserManuscriptBlank(state.data)) {
    const hasSpOrProg = (Array.isArray(state.data.speakers) && state.data.speakers.some((s) => s && tl(s.name)))
      || (Array.isArray(state.data.program) && state.data.program.some((p) => p && (p.date || (Array.isArray(p.items) && p.items.length))));
    if (state.studio.previewSampleMode === 'sample') {
      state.studio.previewSampleMode = (state.area === 'home' && !hasSpOrProg) ? 'hybrid' : 'manuscript';
      saveStudioMeta();
    } else if (state.studio.previewSampleMode === 'hybrid' && hasSpOrProg) {
      state.studio.previewSampleMode = 'manuscript';
      saveStudioMeta();
    }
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
function renderSaveErrorBannerIfNeeded() {
  if (!projectUiState.lastSaveError) return null;
  return h('div', { class: 'msg bad', id: 'save-failure-recovery-banner', role: 'alert', style: 'margin-bottom:12px' }, [
    h('b', { text: `자동 저장 실패 (현재 화면과 원고는 메모리에 보존 중): ${projectUiState.lastSaveError}` }),
    h('p', { style: 'margin:4px 0 8px;font-size:12.5px', text: '작업 손실을 막기 위해 아래 버튼으로 다시 저장하거나 수정용 백업 ZIP을 내려받아 주세요.' }),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-retry-save-now',
        text: '다시 저장 시도',
        onclick: () => { saveNow(true); renderTab(); },
      }),
      h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        id: 'btn-download-recovery-backup',
        text: '수정용 백업 ZIP 내려받기',
        onclick: () => downloadHandover(),
      }),
    ]),
  ]);
}

function renderReturnContextBannerIfNeeded() {
  const rc = state.returnContext;
  if (!rc) return null;
  if (state.area === rc.fromArea && state.tab === rc.fromTab) return null;
  const curPid = (state.data && state.data._project_id) || '';
  if (rc.projectId && curPid && rc.projectId !== curPid) return null;

  return h('div', { class: 'return-context-banner', id: 'return-context-banner' }, [
    h('span', {}, [h('b', { text: '오류 보완 이동 중: ' }), `수정을 마치면 원래 작업 단계(${rc.label || rc.fromTab})로 바로 돌아가 재검사합니다.`]),
    h('div', { class: 'row', style: 'gap:6px;margin:0' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-return-from-error-fix',
        text: `← ${rc.label || '원래 확인 단계'}로 돌아가 재검사`,
        onclick: async () => {
          const targetArea = rc.fromArea;
          const targetTab = rc.fromTab;
          state.returnContext = null;
          saveNow();
          await refreshCheck();
          await refreshZipAudit(true);
          navigateToArea(targetArea, targetTab);
        },
      }),
      h('button', {
        type: 'button',
        class: 'mini ghost',
        text: '닫기',
        onclick: () => { state.returnContext = null; renderTab(); },
      }),
    ]),
  ]);
}

// 제1차 전면 재설계 첫 화면: 좌측 35% 직관적 시작 스튜디오 + 우측 65% 실시간 완성형 홈페이지 미리보기
const HOME_FEATURED_3_PRESETS = [
  {
    eventType: 'multi-single-day',
    designId: 'photo-focus',
    photoIdx: 'p01',
    badge: '가장 많이 쓰는 학술행사',
    title: '하루 학술대회 · 심포지엄',
    rationale: '여러 연사의 발표 순서와 시간표, 참가 신청 버튼을 첫 화면에서 한눈에 보여줍니다.',
    accentBg: '#132944',
    accentFg: '#F6F4EE',
    sampleThumbUrl: 'web/samples/p01.webp',
  },
  {
    eventType: 'solo-single',
    designId: 'lecture-focus',
    photoIdx: 'p03',
    badge: '콜로퀴움 · 특별 초청강연',
    title: '초청 강연 · 학과 세미나',
    rationale: '강연 제목과 초청 연사 소개, 일시·호실·초록이 군더더기 없이 한 호흡으로 이어집니다.',
    accentBg: '#F1E6D6',
    accentFg: '#3B231E',
    sampleThumbUrl: 'web/samples/p03.webp',
  },
  {
    eventType: 'intl-conference',
    designId: 'photo-focus',
    photoIdx: 'p07',
    badge: '영문 · 해외 참가자 지원',
    title: '국제학회 · 다일 콘퍼런스',
    rationale: '국·영문 전환, 한국 표준시(KST), 날짜별 세션과 공항·숙소 안내를 체계적으로 담습니다.',
    accentBg: '#122E26',
    accentFg: '#EBF5EE',
    sampleThumbUrl: 'web/samples/p07.webp',
  },
];

const HOME_QUICK_SAMPLE_PHOTOS = [
  { id: 'p01', src: 'web/samples/p01.webp', label: '캠퍼스 전경 1' },
  { id: 'p02', src: 'web/samples/p02.webp', label: '연구 공간 2' },
  { id: 'p03', src: 'web/samples/p03.webp', label: '자연과 건축 3' },
  { id: 'p04', src: 'web/samples/p04.webp', label: '학술 강연장 4' },
  { id: 'p05', src: 'web/samples/p05.webp', label: '야간 캠퍼스 5' },
  { id: 'p06', src: 'web/samples/p06.webp', label: '도서관·아카이브 6' },
  { id: 'p07', src: 'web/samples/p07.webp', label: '국제 콘퍼런스 7' },
  { id: 'p08', src: 'web/samples/p08.webp', label: '현대 조형 공간 8' },
];

async function applyQuickBundledSamplePhoto(photoItem, markUserPicked = true) {
  if (markUserPicked) state.studio.userPickedCustomPhoto = true;
  try {
    const res = await fetch(photoItem.src);
    if (!res.ok) throw new Error('샘플 사진을 불러오지 못했습니다.');
    const buf = new Uint8Array(await res.arrayBuffer());
    const assetPath = `assets/hero-${photoItem.id}.webp`;
    pushDesignUndo(`대표 사진 변경 (${photoItem.label})`);
    await E.putAsset(assetPath, buf, 'image/webp', `${photoItem.id}.webp`);
    state.data.hero = Object.assign({}, state.data.hero || {}, {
      image: assetPath,
      credit: { ko: '내부 시안 검토용 샘플 사진 (공개 전 사용 권한 확인 필수)', en: 'Internal preview sample photo (verify rights before publishing)' },
    });
    state.data.photo_rights = 'review_pending';
    const eo = ensureEditorialDesignObj();
    delete eo._explicit_no_photo;
    eo.visual_mode = 'photo';
    if (!eo.composition || eo.composition === 'monograph-ledger') {
      eo.composition = 'band-architecture';
    }
    ++state.changeSeq;
    saveNow();
    saveStudioMeta();
    syncCheckpointToolbar();
    renderTab();
    refreshPreview({ immediate: true });
  } catch (err) {
    toast(err.message || '사진 적용 중 오류가 발생했습니다.', 'bad');
  }
}

function parseBasicNoticeLocally(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return null;
  const lines = txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const patch = {};
  const titleMatch = txt.match(/(?:행사명|학회명|세미나명|워크숍명|강연명|제목)\s*[:：]\s*(.+)/);
  const firstCleanLine = lines.find((l) => l.length >= 4 && l.length <= 90 && !/^(안녕하세요|수신|발신|참조|일시|장소|주최)/.test(l));
  const titleKo = (titleMatch ? titleMatch[1] : (firstCleanLine || '')).trim();
  if (titleKo) {
    patch.title = { ko: titleKo, en: '' };
  }
  const isoDates = [];
  const dateRe = /(20\d{2})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?/g;
  let m;
  while ((m = dateRe.exec(txt)) !== null) {
    const iso = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
    if (!isoDates.includes(iso)) isoDates.push(iso);
  }
  const timeDispMatch = txt.match(/(?:일시|기간|날짜)\s*[:：]\s*(.+)/);
  if (isoDates.length || timeDispMatch) {
    patch.dates = {
      start: isoDates[0] || '',
      end: isoDates[1] || isoDates[0] || '',
      display: { ko: timeDispMatch ? timeDispMatch[1].trim() : '', en: '' },
    };
  }
  const venueMatch = txt.match(/(?:장소|개최장소|위치)\s*[:：]\s*(.+)/);
  if (venueMatch) {
    const vRaw = venueMatch[1].trim();
    patch.venue = { name: { ko: vRaw, en: '' }, room: { ko: '', en: '' } };
  }
  const hostMatch = txt.match(/(?:주최|주관|주최·주관)\s*[:：]\s*(.+)/);
  if (hostMatch) {
    patch.host = { ko: hostMatch[1].trim(), en: '' };
  }
  const purposeMatch = txt.match(/(?:취지|목적|개요|안내)\s*[:：]\s*(.+)/);
  if (purposeMatch) {
    patch.about = { ko: purposeMatch[1].trim(), en: '' };
  } else if (lines.length > 2) {
    patch.about = { ko: lines.slice(0, 5).join('\n'), en: '' };
  }
  let recType = 'multi-single-day';
  if (/[A-Za-z]{4,}\s+[A-Za-z]{4,}/.test(titleKo) || /international|symposium|congress|utc|kst/i.test(txt)) {
    recType = 'intl-conference';
  } else if (isoDates.length >= 2 && isoDates[0] !== isoDates[1]) {
    recType = 'multi-multi-day';
  } else if (/워크숍|실습|노트북|정원/.test(txt)) {
    recType = 'small-workshop';
  } else if (/콜로퀴움|특강|초청강연|세미나/.test(txt) && !/세션\s*2|발표\s*2/.test(txt)) {
    recType = 'solo-single';
  }
  return { patch, recType, foundFields: Object.keys(patch) };
}


const PHOTO_FREE_DEFAULT_TEMPLATES = new Set([
  'tpl-04-dept-seminar',
  'tpl-05-speaker-workshop',
  'tpl-07-timetable-conference',
  'tpl-08-registration-workshop',
]);


function materializeSampleIntoManuscriptIfBlank() {
  if (!isUserManuscriptBlank(state.data)) return;
  const eff = buildEffectiveSourceForRender();
  if (!eff) return;
  for (const k of ['kicker', 'title', 'short_title', 'subtitle', 'host', 'dates', 'venue', 'about', 'speakers', 'program', 'registration', 'contact', 'co_hosts', 'workshop_prep', 'general_assembly', 'international_guide']) {
    if (eff[k] !== undefined) state.data[k] = cloneJson(eff[k]);
  }
  delete state.data._virtual_sample;
  delete state.data._hybrid_sample_overlay;
  ensureAutoIds(state.data);
  state.studio.previewSampleMode = 'manuscript';
}


function academicOpsHooks() {
  return {
    getData: () => state.data,
    onChanged: (pathArr, opts) => changed(pathArr, opts),
    onRerender: () => renderTab(),
    onSetPreviewLang: (lg) => setPreviewLanguage(lg),
  };
}

async function cloneCurrentOrVaultEventToNextEdition(projectId = '') {
  let srcData = state.data;
  let srcAssets = null;
  if (projectId) {
    try {
      const loaded = await loadProjectWithAssetsFromVault(projectId);
      if (loaded && loaded.proj && loaded.proj.data) {
        srcData = loaded.proj.data;
        srcAssets = loaded.assets || [];
      }
    } catch (e) { /* fallback */ }
  }
  if (!srcData || isUserManuscriptBlank(srcData)) {
    materializeSampleIntoManuscriptIfBlank();
    srcData = state.data;
  }
  if (!isUserManuscriptBlank(state.data)) {
    try { await saveProjectToVault(state.data); } catch (e) { /* keep */ }
  }
  if (srcAssets) {
    await E.replaceAllAssetsAtomically(srcAssets);
  }
  const cloned = cloneEventForNextEdition(srcData, mintProjectId);
  projectUiState.entryTrack = 'new';
  projectUiState.editHubActive = false;
  projectUiState.editBaselineData = null;
  setData(cloned, `이전 행사를 보존하고 다음 회차("${(cloned.title && cloned.title.ko) || cloned.slug}", 새 주소 ${cloned.slug})로 안전하게 복제했습니다.`);
  try { await saveProjectToVault(cloned); } catch (e) { /* ignore */ }
  navigateToArea('create', 'create-4');
}

function directEditHooks() {
  return {
    getData: () => state.data,
    pushUndo: (lbl) => pushDesignUndo(lbl),
    onEnsureWritableManuscript: () => materializeSampleIntoManuscriptIfBlank(),
    onChanged: (pathArr, opts) => {
      changed(pathArr, opts);
      renderTab();
    },
    onRerenderModals: () => renderStudioModals(),
    onPickSamplePhoto: (ph) => applyQuickBundledSamplePhoto(ph, true),
    onUploadCustomHeroFile: async (file) => {
      pushDesignUndo(`내 대표 사진 업로드 (${file.name})`);
      state.studio.userPickedCustomPhoto = true;
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const assetPath = `assets/hero-custom-${Date.now().toString(36)}.${ext}`;
      const buf = new Uint8Array(await file.arrayBuffer());
      await E.putAsset(assetPath, buf, file.type || 'image/jpeg', file.name);
      state.data.hero = Object.assign({}, state.data.hero || {}, {
        image: assetPath,
        credit: { ko: '', en: '' },
      });
      state.data.photo_rights = 'review_pending';
      const eo = ensureEditorialDesignObj();
      delete eo._explicit_no_photo;
      eo.visual_mode = 'photo';
      changed(['hero', 'image'], { structure: true });
      renderTab();
      toast(`"${file.name}" 사진을 대표 이미지로 적용했습니다. 공개 전 저작권·초상권 확인란을 체크해 주세요.`);
    },
    onJumpToHeroAiStudio: () => {
      heroUiState.activeTab = 'ai-gen';
      navigateToArea('create', 'create-3');
    },
    onJumpToPath: (p) => jumpToPath(p),
  };
}

function nlEditorHooks() {
  return {
    getData: () => state.data,
    getEffectivePreviewData: () => buildEffectiveSourceForRender(),
    toast,
    onRerender: () => renderTab(),
    onApplyProposal: (prop) => {
      pushDesignUndo(`자연어 수정 (${prop.summaryKo.slice(0, 24)})`);
      if (prop.nextTemplateId && TEMPLATE_BY_ID[prop.nextTemplateId]) {
        state.studio.activeTemplateId = prop.nextTemplateId;
      }
      const keepPid = state.data && state.data._project_id;
      const next = cloneJson(prop.nextData);
      delete next._virtual_sample;
      delete next._hybrid_sample_overlay;
      if (keepPid) next._project_id = keepPid;
      ensureAutoIds(next);
      state.data = next;
      if (!isUserManuscriptBlank(state.data)) {
        state.studio.previewSampleMode = 'manuscript';
      }
      if (next.lang_default === 'en') {
        state.previewLang = 'en';
        syncPreviewLangButtons();
      }
      if (prop.switchMobilePreview) {
        setDevice('mobile');
      }
      ++state.changeSeq;
      saveNow();
      saveStudioMeta();
      syncCheckpointToolbar();
      renderNav();
      renderTab();
      refreshPreview({ immediate: true });
      refreshCheck();
      toast('검토한 변경안을 홈페이지에 반영했습니다(언제든 [되돌리기]로 복원 가능).');
    },
    onConfirmGenerateFromDoc: async (report) => {
      pushDesignUndo('문서 구조화 추출 기반 홈페이지 생성');
      const recTpl = report.recommended_template_id || 'tpl-05-speaker-workshop';
      state.studio.recommendedTemplateId = recTpl;
      if (TEMPLATE_BY_ID[recTpl]) {
        state.studio.activeTemplateId = recTpl;
        state.data.web_style = recTpl;
      }
      Object.assign(state.data, cloneJson(Object.assign({}, state.data, report.patch || {})));
      if (Array.isArray(report.needs_human_check) && report.needs_human_check.length) {
        state.data._todo = report.needs_human_check.map((n) => `${n.label_ko}: ${n.reason_ko}`);
      }
      ensureAutoIds(state.data);
      if (!state.data.slug || state.data.slug === 'site') {
        state.data.slug = makeAutoSlug(state.data) || 'conference-2027';
      }
      state.studio.previewSampleMode = 'manuscript';
      nlEditorState.docAnalysisReport = null;
      ++state.changeSeq;
      saveNow();
      saveStudioMeta();
      await refreshPreview({ immediate: true });
      await refreshCheck();
      navigateToArea('create', 'create-4');
      toast(`원문에서 확인된 사실 ${(report.verified_facts || []).length}건을 반영해 홈페이지를 생성했습니다.`);
    },
  };
}

function templateGalleryHooks() {
  return {
    getData: () => state.data,
    isBlank: isUserManuscriptBlank,
    isEngineReady: () => E.isReady(),
    getActiveTemplateId: () => state.studio.activeTemplateId,
    getRecommendedTemplateId: () => state.studio.recommendedTemplateId,
    renderPreviewBundle: (payloadJson, tplId) => E.callJson('preview_bundle', payloadJson, tplId, true, false),
    onRerenderModals: () => renderStudioModals(),
    onSelectTemplate: (tplId, opts) => applyAcademicTemplate(tplId, opts),
  };
}

async function applyAcademicTemplate(templateId, opts = {}) {
  const tpl = TEMPLATE_BY_ID[templateId];
  if (!tpl) return;
  const t0 = performance.now();
  pushDesignUndo(`학회 템플릿 선택 (${tpl.num}. ${tpl.name})`);
  state.studio.activeTemplateId = tpl.id;
  state.data.web_style = tpl.id;
  const compatSpec = EVENT_TYPE_BY_ID[tpl.eventTypeCompat] || EVENT_TYPES_7[0];
  state.studio.eventType = compatSpec.id;
  state.studio.modifiers = cloneJson(compatSpec.modifiers);
  const eo = ensureEditorialDesignObj();
  Object.assign(eo, resolveEditorialFromModifiers(compatSpec.id, state.studio.modifiers));

  const defLang = (tpl.sample && tpl.sample.lang_default) || 'ko';
  if (isUserManuscriptBlank(state.data)) {
    state.previewLang = defLang;
    state.data.lang_default = defLang;
  } else if (tpl.category === 'international') {
    state.previewLang = 'en';
  }
  syncPreviewLangButtons();

  // 사진 선택 상태 보존 또는 템플릿 성격에 맞는 자동 대표 이미지 매칭
  if (!state.studio.userPickedCustomPhoto && !eo._explicit_no_photo) {
    if (PHOTO_FREE_DEFAULT_TEMPLATES.has(tpl.id)) {
      state.data.hero = { image: '', credit: { ko: '', en: '' } };
    } else if (tpl.defaultPhoto && E.isReady()) {
      const ph = HOME_QUICK_SAMPLE_PHOTOS.find((x) => x.id === tpl.defaultPhoto);
      if (ph) {
        try {
          const res = await fetch(ph.src);
          if (res.ok) {
            const buf = new Uint8Array(await res.arrayBuffer());
            const assetPath = `assets/hero-${ph.id}.webp`;
            await E.putAsset(assetPath, buf, 'image/webp', `${ph.id}.webp`);
            state.data.hero = {
              image: assetPath,
              credit: { ko: '내부 시안 검토용 샘플 사진 (공개 전 사용 권한 확인 필수)', en: 'Internal preview sample photo (verify rights before publishing)' },
            };
            state.data.photo_rights = 'review_pending';
          }
        } catch (e) { /* ignore */ }
      }
    }
  }

  ++state.changeSeq;
  saveNow();
  saveStudioMeta();
  syncCheckpointToolbar();
  renderNav();
  renderTab();
  await refreshPreview({ immediate: true, tStart: t0 });
  refreshCheck();

  if (opts && opts.enterEditor) {
    navigateToArea('create', 'create-4');
    toast(`"${tpl.num}. ${tpl.name}" 디자인으로 홈페이지를 생성했습니다. 내용을 입력하면 오른쪽에 바로 반영됩니다.`);
  } else if (window.innerWidth <= 900) {
    toast(`"${tpl.num}. ${tpl.name}" 시안이 미리보기에 적용되었습니다.`);
  }
}

function renderHomeHubPanel() {
  const wrap = h('section', { class: 'home-hub-wrap', id: 'home-hub-panel', 'aria-label': '학회 홈페이지 스튜디오 시작 화면' });
  const saveErrBanner = renderSaveErrorBannerIfNeeded();
  if (saveErrBanner) wrap.appendChild(saveErrBanner);

  const legacyDraft = inspectUnscopedLegacyDraftForCurrentProfile();
  if (legacyDraft.available) {
    wrap.appendChild(h('div', { class: 'msg warn', id: 'legacy-draft-import-banner' }, [
      h('b', { text: `이전 작업 초안("${legacyDraft.titleKo}")이 있습니다` }),
      h('p', { style: 'margin:4px 0 8px;font-size:13px', text: '기존 원본을 덮어쓰지 않고 안전하게 보관했습니다. 지금 작업으로 복사해 이어서 편집할까요?' }),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-import-legacy-draft-once',
          text: '복사해서 이어하기',
          onclick: () => {
            markLegacyDraftDecision('imported');
            const copy = cloneJson(legacyDraft.data);
            ensureProjectId(copy);
            setData(copy, `"${legacyDraft.titleKo}" 초안을 불러왔습니다.`);
            navigateToArea('create', 'create-4');
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-dismiss-legacy-draft-once',
          text: '새 홈페이지로 시작',
          onclick: () => {
            markLegacyDraftDecision('dismissed');
            renderTab();
          },
        }),
      ]),
    ]));
  }

  const curBlank = isUserManuscriptBlank(state.data);
  const curTitle = !curBlank ? ((tl(state.data.title) || state.data.slug || '').split('\n')[0].trim() || '작성 중인 행사') : '';
  const recents = projectUiState.recentProjectsCache || [];
  const activePath = state.homeStartPath || 'design';

  // 1. 첫 화면 핵심 문구 ("어떤 행사를 준비하고 계세요?")
  wrap.appendChild(h('header', { class: 'home-hero-intro' }, [
    h('div', { class: 'home-hero-eyebrow-row' }, [
      h('span', { class: 'home-calm-pill', text: '서울대학교 학술행사 스튜디오' }),
      h('span', { class: 'home-calm-meta', text: readinessUiState.serverConnected ? '내 PC 독립 실행 중' : '바로 미리보기 가능' }),
    ]),
    h('h1', { class: 'home-hub-title', id: 'home-main-heading', text: '어떤 행사를 준비하고 계세요?' }),
    h('p', {
      class: 'home-hub-sub',
      id: 'home-main-lead',
      text: '마음에 드는 디자인을 고르거나 행사 안내문을 올려주세요. 홈페이지를 바로 만들어 드릴게요.',
    }),
  ]));

  // 2. 3가지 핵심 시작 경로 선택 탭 (① 디자인을 보고 시작하기 / ② 행사 자료로 자동 만들기 / ③ 기존 홈페이지 불러오기)
  const pathNav = h('div', { class: 'home-path-switcher', role: 'tablist', 'aria-label': '홈페이지 시작 방법 3가지' }, [
    [
      'design',
      '① 디자인을 보고 시작하기',
      '추천 시안 즉시 선택',
    ],
    [
      'document',
      '② 행사 자료로 자동 만들기',
      '계획서·공문·안내문',
    ],
    [
      'load',
      '③ 기존 홈페이지 불러오기',
      recents.length ? `최근 작업 ${recents.length}건` : '최근·백업·복제',
    ],
  ].map(([id, title, sub]) => h('button', {
    type: 'button',
    role: 'tab',
    id: `home-path-tab-${id}`,
    class: 'home-path-tab' + (activePath === id ? ' is-active' : ''),
    'aria-selected': activePath === id ? 'true' : 'false',
    onclick: () => {
      state.homeStartPath = id;
      renderTab();
    },
  }, [
    h('strong', { class: 'home-path-tab-title', text: title }),
    h('span', { class: 'home-path-tab-sub', text: sub }),
  ])));
  wrap.appendChild(pathNav);

  // 3. 선택된 시작 경로별 본문 패널
  const pathBody = h('div', { class: 'home-path-panel', id: `home-path-panel-${activePath}`, role: 'tabpanel' });

  if (activePath === 'design') {
    const curType = state.studio.eventType || 'solo-single';
    const userTitleVal = (state.data && state.data.title && state.data.title.ko) || '';
    const userDateDisp = (state.data && state.data.dates && state.data.dates.display && state.data.dates.display.ko) || '';
    const userVenueVal = (state.data && state.data.venue && state.data.venue.name && state.data.venue.name.ko) || '';

    pathBody.appendChild(renderFeatured3HomeTemplates(templateGalleryHooks()));

    const quickTryBox = h('div', { class: 'home-quick-try-box' }, [
      h('label', { class: 'home-quick-label', for: 'home-quick-title-input' }, [
        h('span', { text: '내 행사명으로 바로 미리보기' }),
        h('small', { text: '입력한 내용은 다른 디자인을 눌러도 그대로 유지됩니다' }),
      ]),
      h('input', {
        id: 'home-quick-title-input',
        type: 'text',
        class: 'f-input',
        placeholder: '예: 2027 서울대학교 수리과학 봄 심포지엄',
        value: userTitleVal,
        oninput: (ev) => {
          if (!state.data.title || typeof state.data.title !== 'object') state.data.title = { ko: '', en: '' };
          state.data.title.ko = ev.target.value;
          if (!state.data.slug || state.data.slug === 'site') {
            state.data.slug = makeAutoSlug(state.data) || 'conference-2027';
          }
          changed(['title', 'ko']);
        },
      }),
      h('details', { class: 'home-quick-details' }, [
        h('summary', { text: '일시·장소 및 대표 사진 8장 바로 바꿔보기' }),
        h('div', { class: 'home-quick-details-body' }, [
          h('div', { class: 'home-quick-two-cols' }, [
            h('label', { class: 'home-quick-sublabel' }, [
              h('span', { text: '일시 표시 문구' }),
              h('input', {
                type: 'text',
                class: 'f-input',
                placeholder: '예: 2027년 5월 14일(금) 09:30–17:30',
                value: userDateDisp,
                oninput: (ev) => {
                  if (!state.data.dates) state.data.dates = { start: '', end: '', display: { ko: '', en: '' } };
                  if (!state.data.dates.display) state.data.dates.display = { ko: '', en: '' };
                  state.data.dates.display.ko = ev.target.value;
                  changed(['dates', 'display', 'ko']);
                },
              }),
            ]),
            h('label', { class: 'home-quick-sublabel' }, [
              h('span', { text: '개최 장소' }),
              h('input', {
                type: 'text',
                class: 'f-input',
                placeholder: '예: 서울대학교 상산수리과학관 101호',
                value: userVenueVal,
                oninput: (ev) => {
                  if (!state.data.venue) state.data.venue = { name: { ko: '', en: '' }, room: { ko: '', en: '' } };
                  if (!state.data.venue.name) state.data.venue.name = { ko: '', en: '' };
                  state.data.venue.name.ko = ev.target.value;
                  changed(['venue', 'name', 'ko']);
                },
              }),
            ]),
          ]),
          h('div', { class: 'home-quick-photos-wrap' }, [
            h('div', { class: 'row', style: 'justify-content:space-between;margin:6px 0 6px' }, [
              h('span', { style: 'font-size:12.5px;font-weight:600', text: '제공 샘플 사진 8장 (클릭 즉시 반영)' }),
              h('button', {
                type: 'button',
                class: 'mini ghost',
                text: '사진 없이 타이포로 보기',
                onclick: () => {
                  pushDesignUndo('사진 없는 타이포 디자인 전환');
                  state.data.hero = { image: '', credit: { ko: '', en: '' } };
                  const eo = ensureEditorialDesignObj();
                  eo._explicit_no_photo = true;
                  eo.visual_mode = 'typographic';
                  eo.composition = 'monograph-ledger';
                  ++state.changeSeq;
                  saveNow();
                  saveStudioMeta();
                  renderTab();
                  refreshPreview({ immediate: true });
                },
              }),
            ]),
            h('div', { class: 'home-quick-photo-grid', id: 'home-quick-photo-grid' }, HOME_QUICK_SAMPLE_PHOTOS.map((ph) => {
              const curHero = (state.data && state.data.hero && state.data.hero.image) || '';
              const activePhoto = curHero.includes(ph.id);
              return h('button', {
                type: 'button',
                class: 'home-quick-photo-btn' + (activePhoto ? ' is-on' : ''),
                title: `${ph.label} 적용`,
                'aria-pressed': activePhoto ? 'true' : 'false',
                onclick: () => applyQuickBundledSamplePhoto(ph),
              }, [
                h('img', { src: ph.src, alt: ph.label, loading: 'lazy' }),
              ]);
            })),
            h('p', { class: 'home-photo-rights-note', text: '안내: 기본 제공 사진 8장은 시안 검토용입니다. 실제 공개 전에는 사용 권한을 확인하거나 내 행사 사진으로 교체해 주세요.' }),
          ]),
        ]),
      ]),
    ]);
    pathBody.appendChild(quickTryBox);

    const primaryRow = h('div', { class: 'home-primary-cta-row' });
    if (!curBlank) {
      primaryRow.appendChild(h('button', {
        type: 'button',
        class: 'btn btn-primary-studio home-main-cta',
        id: 'btn-home-create-continue',
        text: `이 디자인으로 내 행사 상세 편집하기 (${curTitle.slice(0, 14)}${curTitle.length > 14 ? '…' : ''}) →`,
        onclick: () => navigateToArea('create', 'create-4'),
      }));
      primaryRow.appendChild(h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        id: 'btn-home-create-fresh',
        text: '빈 상태로 새로 시작',
        onclick: async () => {
          await startNewWithoutConfirmWipe();
          navigateToArea('create', isAccountPrepAcknowledged() ? 'create-2' : 'create-1');
        },
      }));
    } else {
      primaryRow.appendChild(h('button', {
        type: 'button',
        class: 'btn btn-primary-studio home-main-cta',
        id: 'btn-home-create-start',
        text: '이 디자인으로 홈페이지 만들기 →',
        onclick: () => navigateToArea('create', isAccountPrepAcknowledged() ? 'create-2' : 'create-1'),
      }));
    }
    pathBody.appendChild(primaryRow);

  } else if (activePath === 'document') {
    const docFileInput = h('input', {
      type: 'file',
      id: 'home-doc-file-input',
      multiple: true,
      accept: '.hwpx,.docx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp,.pdf,.xlsx',
      class: 'hidden-file',
      onchange: async (ev) => {
        const files = ev.target.files;
        if (!files || !files.length) return;
        state.homeDocBusy = true;
        state.homeDocStatus = '파일에서 행사 정보를 읽는 중입니다…';
        renderTab();
        try {
          const { parts, notes } = await AI.readFiles(files, (msg) => { state.homeDocStatus = msg; });
          const extractedTexts = parts.filter((p) => p.kind === 'text').map((p) => p.text).join('\n\n');
          if (extractedTexts) {
            state.homeDocPasteText = (state.homeDocPasteText ? state.homeDocPasteText + '\n\n' : '') + extractedTexts;
          }
          const noteMsg = notes.length ? ` (${notes.join(' / ')})` : '';
          state.homeDocStatus = parts.length
            ? `파일 ${parts.length}건에서 내용을 불러왔습니다. 아래 [초안 만들기]를 눌러 반영하세요.${noteMsg}`
            : `불러올 수 있는 본문을 찾지 못했습니다.${noteMsg}`;
        } catch (err) {
          state.homeDocStatus = '파일 읽기 오류: ' + (err.message || err);
        } finally {
          state.homeDocBusy = false;
          ev.target.value = '';
          renderTab();
        }
      },
    });

    const fc = readinessUiState.factchat || {};
    const fcReady = Boolean(fc.configured && fc.state && fc.state !== 'disconnected');

    pathBody.appendChild(h('div', { class: 'home-doc-import-card' }, [
      h('div', { class: 'home-doc-head' }, [
        h('strong', { text: '행사계획서·공문·안내 메일로 한 번에 초안 만들기' }),
        h('p', { text: '한글 공문(HWPX), 워드(DOCX), 텍스트/일정표(TXT·CSV), 포스터 이미지를 올리거나 아래 칸에 행사 안내문을 붙여넣으세요. 원문에 없는 내용은 임의로 지어내지 않습니다.' }),
      ]),
      h('div', { class: 'home-doc-upload-bar' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-home-pick-doc-files',
          text: '파일 선택 (HWPX · DOCX · PDF · XLSX · CSV · TXT · 이미지)',
          onclick: () => docFileInput.click(),
        }),
        docFileInput,
        h('button', {
          type: 'button',
          class: 'mini ghost',
          text: fcReady ? 'FactChat AI 연결됨' : 'FactChat API 키 연결 (선택)',
          onclick: () => focusOrOpenFactchatKeyEntry(),
        }),
      ]),
      state.homeDocStatus ? h('div', { class: 'home-doc-status', role: 'status', text: state.homeDocStatus }) : null,
      nlEditorState.docAnalysisReport ? renderDocumentVerificationCard(nlEditorState.docAnalysisReport, nlEditorHooks()) : null,
      h('label', { class: 'home-quick-label', for: 'home-doc-paste-area' }, [
        h('span', { text: '행사 안내문 또는 이메일 본문 붙여넣기' }),
      ]),
      (() => {
        const ta = h('textarea', {
          id: 'home-doc-paste-area',
          class: 'f-input home-doc-textarea',
          rows: 6,
        placeholder: '예시:\n행사명: 2027 서울대학교 수리과학 공동 심포지엄\n일시: 2027년 5월 14일(금) 09:30–17:30\n장소: 서울대학교 상산수리과학관 101호\n주최: 서울대학교 수리과학부\n취지: 확률론과 기하학 분야의 최신 연구 성과를 공유합니다.',
          oninput: (ev) => { state.homeDocPasteText = ev.target.value; },
        });
        ta.value = state.homeDocPasteText || '';
        return ta;
      })(),
      h('p', { class: 'home-privacy-note', text: '개인정보 보호 안내: 참가자 명단, 주민등록번호, 개인 계좌번호 등 불필요한 개인정보는 붙여넣기 전에 제외해 주세요.' }),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:10px' }, [
        h('button', {
          type: 'button',
          class: 'btn btn-primary-studio',
          id: 'btn-home-generate-from-doc',
          text: '문서 내용 자동 분석 및 사실 검수하기 →',
          onclick: async () => {
            const raw = String(state.homeDocPasteText || '').trim();
            if (!raw) {
              toast('먼저 행사 안내문을 붙여넣거나 문서 파일(HWPX·DOCX·PDF·XLSX·CSV·TXT)을 선택해 주세요.', 'bad');
              return;
            }
            if (E.isReady()) {
              try {
                const rep = await E.callJson('analyze_document_text', raw, '행사자료');
                nlEditorState.docAnalysisReport = rep;
                if (rep && rep.recommended_template_id && TEMPLATE_BY_ID[rep.recommended_template_id]) {
                  state.studio.recommendedTemplateId = rep.recommended_template_id;
                  await applyAcademicTemplate(rep.recommended_template_id, { enterEditor: false });
                }
                renderTab();
                return;
              } catch (err) {
                toast('문서 분석 오류: ' + err.message, 'bad');
              }
            }
            const parsed = parseBasicNoticeLocally(raw);
            if (!parsed || !parsed.foundFields.length) {
              toast('문서에서 추출 가능한 항목을 찾지 못했습니다.', 'bad');
              return;
            }
            Object.assign(state.data, cloneJson(Object.assign({}, state.data, parsed.patch)));
            saveNow();
            refreshPreview({ immediate: true });
            navigateToArea('create', 'create-4');
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          text: '정밀 AI 문서 추출 열기 →',
          onclick: () => setMode('full', 'start'),
        }),
      ]),
    ]));

  } else {
    const loadFileInput = h('input', {
      type: 'file',
      id: 'home-load-project-file',
      accept: '.zip,.json,application/zip,application/json',
      class: 'hidden-file',
      onchange: async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!f) return;
        await importProjectFromFileAtomically(f, makeProjectHooks());
      },
    });

    const displayRows = [];
    if (!curBlank) {
      const curPid = ensureProjectId(state.data);
      const curDep = summarizeDeployBadgeForProject(state.data, state.lastPublicBuildVersion, projectUiState.editBaselineSavedLocally);
      displayRows.push({
        projectId: curPid,
        isActiveMemory: true,
        titleKo: curTitle,
        savedAt: state.savedAt,
        deployLabel: curDep.label,
        deployClass: curDep.cls,
      });
    }
    for (const r of recents) {
      if (!displayRows.some((x) => x.projectId === r.projectId)) displayRows.push(r);
    }

    const recentSec = h('div', { class: 'home-load-card', id: 'home-recent-projects', 'aria-label': '최근 작업 홈페이지' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;margin:0 0 8px' }, [
        h('strong', { text: `최근 작업 홈페이지 (${displayRows.length}건)` }),
        h('button', {
          type: 'button',
          class: 'mini ghost',
          text: '홈페이지 관리 전체 열기 →',
          onclick: () => navigateToArea('manage', 'manage-1'),
        }),
      ]),
    ]);

    if (displayRows.length === 0) {
      recentSec.appendChild(h('p', {
        class: 'f-help',
        style: 'margin:4px 0 12px',
        text: '이 컴퓨터에 저장된 최근 홈페이지가 아직 없습니다. 아래에서 백업 파일이나 공개된 홈페이지 주소를 불러올 수 있습니다.',
      }));
    } else {
      const listBox = h('div', { class: 'home-recent-list' });
      displayRows.slice(0, 5).forEach((item) => {
        const timeTxt = formatSavedTimeKo(item.savedAt);
        const openItem = async () => {
          if (!item.isActiveMemory) {
            await executeAtomicProjectSwitch(makeProjectHooks(), async () => {
              const { proj, assets } = await loadProjectWithAssetsFromVault(item.projectId);
              return {
                data: proj.data,
                assets,
                isLocalRecent: true,
                kindKo: '최근 작업',
                restoredItems: [`행사명(${proj.titleKo})`],
                recheckItems: [],
                toastMsg: `"${proj.titleKo}" 홈페이지를 불러왔습니다.`,
              };
            });
          }
          if (!projectUiState.editBaselineData) projectUiState.editBaselineData = cloneJson(state.data);
          projectUiState.editHubActive = true;
          navigateToArea('manage', 'manage-2');
        };
        listBox.appendChild(h('div', { class: 'home-recent-row', 'data-recent-project-id': item.projectId }, [
          h('div', { class: 'home-recent-info' }, [
            h('div', { class: 'home-recent-title-line' }, [
              h('b', { text: item.titleKo }),
              h('span', { class: `badge ${item.deployClass === 'ok' ? 'ok' : (item.deployClass === 'warn' ? 'warn' : '')}`, text: item.deployLabel }),
            ]),
            h('span', { class: 'home-recent-meta-line', text: timeTxt ? `${timeTxt} 저장됨` : '현재 편집 중' }),
          ]),
          h('button', { type: 'button', class: 'btn-sm', text: '이어서 수정 →', onclick: openItem }),
        ]));
      });
      recentSec.appendChild(listBox);
    }

    recentSec.appendChild(h('div', { class: 'home-load-actions-box' }, [
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:0 0 10px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-home-load-backup-file',
          text: '수정용 백업(ZIP) · JSON 파일 불러오기',
          onclick: () => loadFileInput.click(),
        }),
        loadFileInput,
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-home-clone-next-edition',
          text: '작년·이전 행사를 다음 회차로 복제 →',
          onclick: () => {
            const firstRec = (projectUiState.recentProjectsCache || [])[0];
            if (!isUserManuscriptBlank(state.data)) cloneCurrentOrVaultEventToNextEdition('');
            else if (firstRec && firstRec.projectId) cloneCurrentOrVaultEventToNextEdition(firstRec.projectId);
            else navigateToArea('manage', 'manage-1');
          },
        }),
      ]),
      h('div', { class: 'home-url-import-row' }, [
        h('input', {
          type: 'url',
          class: 'f-input',
          id: 'home-load-public-url-input',
          placeholder: '공개된 홈페이지 주소 입력 (예: https://기관.github.io/행사명/)',
          value: state.homeImportUrl || '',
          oninput: (ev) => { state.homeImportUrl = ev.target.value; },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm',
          text: '주소에서 불러오기',
          onclick: () => {
            if (!String(state.homeImportUrl || '').trim()) {
              toast('불러올 홈페이지 주소를 입력해 주세요.', 'bad');
              return;
            }
            importFromUrl(state.homeImportUrl.trim(), {});
          },
        }),
      ]),
    ]));
    pathBody.appendChild(recentSec);
  }

  wrap.appendChild(pathBody);

  // 4. 3대 작업 영역 요약 바로가기 (홈페이지 제작 · 홈페이지 운영 · 홈페이지 관리)
  const homeOpsZipInput = h('input', {
    type: 'file',
    id: 'input-home-ops-zip',
    accept: '.zip,application/zip',
    class: 'hidden-file',
    onchange: async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      const rep = await auditStandaloneZipFile(f);
      githubOpsUiState.standaloneZipReport = { fileName: f.name, fileObj: f, audit: rep };
      githubOpsUiState.subMode = 'first-publish';
      navigateToArea('ops', 'ops-1');
    },
  });
  const curDepSummary = summarizeDeployBadgeForProject(state.data, state.lastPublicBuildVersion, projectUiState.editBaselineSavedLocally);

  const cardsGrid = h('div', { class: 'home-three-cards-grid', id: 'home-three-cards-grid', 'aria-label': '제작 · 운영 · 관리 바로가기' }, [
    h('article', { class: 'home-area-card is-compact', id: 'home-card-create' }, [
      h('div', {}, [
        h('span', { class: 'home-card-persistent-sub', text: '새로 만들기 · 디자인 편집' }),
        h('h2', { class: 'home-card-title', text: '홈페이지 제작' }),
      ]),
      h('div', { class: 'row', style: 'gap:6px;margin:6px 0 0;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'mini',
          text: !curBlank ? '상세 편집 이어하기 →' : '단계별 제작 열기 →',
          onclick: () => navigateToArea('create', !curBlank ? (state.lastAreaTabs.create || 'create-4') : (isAccountPrepAcknowledged() ? 'create-2' : 'create-1')),
        }),
      ]),
    ]),
    h('article', { class: 'home-area-card is-compact', id: 'home-card-ops' }, [
      h('div', {}, [
        h('span', { class: 'home-card-persistent-sub', text: 'GitHub에 올리기' }),
        h('h2', { class: 'home-card-title', text: '홈페이지 운영' }),
      ]),
      h('div', { class: 'row', style: 'gap:6px;margin:6px 0 0;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'mini',
          id: 'btn-home-ops-first',
          text: curDepSummary.hasPublishedOnce ? '다시 게시 · 확인 →' : '처음 공개 →',
          onclick: () => {
            githubOpsUiState.subMode = curDepSummary.hasPublishedOnce ? 'update-site' : 'first-publish';
            navigateToArea('ops', curDepSummary.hasPublishedOnce ? 'ops-3' : 'ops-1');
          },
        }),
        h('button', {
          type: 'button',
          class: 'mini ghost',
          id: 'btn-home-ops-zip-only',
          text: '파일만 올리기',
          onclick: () => homeOpsZipInput.click(),
        }),
        homeOpsZipInput,
      ]),
    ]),
    h('article', { class: 'home-area-card is-compact', id: 'home-card-manage' }, [
      h('div', {}, [
        h('span', { class: 'home-card-persistent-sub', text: '기존 내용 고치기' }),
        h('h2', { class: 'home-card-title', text: '홈페이지 관리' }),
      ]),
      h('div', { class: 'row', style: 'gap:6px;margin:6px 0 0;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'mini',
          id: 'btn-home-manage-open',
          text: '불러오기 · 수정 · 복원 →',
          onclick: () => navigateToArea('manage', 'manage-1'),
        }),
      ]),
    ]),
  ]);
  wrap.appendChild(cardsGrid);

  // 5. 비차단 사전 준비 안내 (업무용 Google 계정, GitHub 기관 조직/권한, 서울대 FactChat API 키 연결)
  const orgReady = loadOrgReadiness();
  const fc = readinessUiState.factchat || {};
  const fcConnected = Boolean(fc.configured && fc.state && fc.state !== 'disconnected');
  const fcVerified = ['auth_verified', 'image_supported', 'generation_succeeded'].includes(fc.state);

  wrap.appendChild(h('details', { class: 'home-readiness-accordion', id: 'home-readiness-guide' }, [
    h('summary', { class: 'home-readiness-summary' }, [
      h('div', { class: 'home-readiness-sum-left' }, [
        h('strong', { text: '처음 사용 전 준비 안내 · 3가지' }),
        h('span', { text: '지금 계정이 없어도 디자인 선택과 홈페이지 제작은 바로 시작할 수 있습니다' }),
      ]),
      h('span', {
        class: 'home-fc-pill ' + (fcConnected ? 'is-on' : ''),
        text: fcConnected ? (fcVerified ? 'FactChat 연결됨' : 'FactChat 설정됨') : 'FactChat 미연결(선택)',
      }),
    ]),
    h('div', { class: 'home-readiness-grid' }, [
      h('div', { class: 'home-ready-item' }, [
        h('div', { class: 'home-ready-head' }, [
          h('strong', { text: '1. 업무용 Google 계정 준비' }),
          h('span', { class: 'badge ' + (orgReady.googleReady === 'yes' ? 'ok' : ''), text: orgReady.googleReady === 'yes' ? '준비됨' : '신청 접수 시 필요' }),
        ]),
        h('p', { text: '참가 신청을 Google Forms·Sheets로 받을 때 개인 계정 대신 학과·연구실 업무용 계정을 쓰면 담당자 변경 시에도 안전하게 인수인계됩니다.' }),
        h('button', {
          type: 'button',
          class: 'mini ghost',
          text: '계정 준비 안내 보기 →',
          onclick: () => navigateToArea('create', 'create-1'),
        }),
      ]),
      h('div', { class: 'home-ready-item' }, [
        h('div', { class: 'home-ready-head' }, [
          h('strong', { text: '2. GitHub 기관 조직과 사용자별 권한 준비' }),
          h('span', { class: 'badge ' + (orgReady.githubOrgName ? 'ok' : ''), text: orgReady.githubOrgName ? `${orgReady.githubOrgName}` : '공개 시 필요' }),
        ]),
        h('p', { text: '무료 홈페이지 공개(GitHub Pages)를 위해 학과·연구소 GitHub 조직(Organization)을 만들고 직원별 계정 권한을 부여합니다.' }),
        h('button', {
          type: 'button',
          class: 'mini ghost',
          text: '조직·권한 설정 안내 →',
          onclick: () => navigateToArea('create', 'create-1'),
        }),
      ]),
      h('div', { class: 'home-ready-item' }, [
        h('div', { class: 'home-ready-head' }, [
          h('strong', { text: '3. 서울대학교 FactChat API 키 연결' }),
          h('span', { class: 'badge ' + (fcConnected ? 'ok' : ''), text: fcConnected ? '연결됨' : '선택 사항' }),
        ]),
        h('p', { text: 'AI 문서 정리나 맞춤 이미지가 필요할 때만 이번 작업용으로 붙여넣어 쓰고, 창을 닫으면 흔적 없이 사라집니다. 키가 없어도 모든 템플릿과 편집을 쓸 수 있습니다.' }),
        h('div', { class: 'row', style: 'gap:6px;margin:0;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'mini',
            id: 'btn-home-open-factchat-modal',
            text: fcConnected ? 'FactChat 연결 상태 · 키 관리' : 'FactChat API 키 연결하기',
            onclick: () => focusOrOpenFactchatKeyEntry(),
          }),
          h('button', {
            type: 'button',
            class: 'mini ghost',
            id: 'btn-home-open-os-guide',
            text: '처음 실행 · 설정 도움말',
            onclick: () => { readinessUiState.helpModalOpen = true; renderStudioModals(); },
          }),
        ]),
      ]),
    ]),
  ]));

  return wrap;
}

async function auditStandaloneZipFile(file) {
  if (!E.isReady()) {
    toast('엔진 준비 중입니다. 잠시 후 다시 시도해 주세요.');
    return { ok: false, errors: ['파이썬 검증 엔진이 아직 준비되지 않았습니다.'] };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const tempPath = await E.writeTemp(file.name, bytes);
  return await E.callJson('audit_uploaded_zip', tempPath);
}

async function startNewWithoutConfirmWipe() {
  if (!isUserManuscriptBlank(state.data)) {
    try { await saveProjectToVault(state.data); } catch (e) { /* keep */ }
  }
  await E.clearAssets();
  const d = await freshData();
  d._project_id = mintProjectId();
  d.web_style = state.studio.activeTemplateId || 'tpl-05-speaker-workshop';
  projectUiState.entryTrack = 'new';
  projectUiState.editHubActive = false;
  projectUiState.comparingBeforeEdit = false;
  projectUiState.editBaselineData = null;
  projectUiState.editBaselineSavedLocally = false;
  state.studio.overallDesignPicked = false;
  state.returnContext = null;
  setData(d, !isUserManuscriptBlank(state.data) ? '이전 작업을 [최근 작업]에 안전하게 보관하고 새 행사를 시작합니다.' : '');
}

function githubOpsHooks() {
  return {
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
    jumpToPath: (dotPath) => {
      state.returnContext = {
        fromArea: 'ops',
        fromTab: `ops-${githubOpsUiState.activeStep || 1}`,
        projectId: (state.data && state.data._project_id) || '',
        label: `홈페이지 운영 ${githubOpsUiState.activeStep || 1}단계`,
      };
      jumpToPath(dotPath);
    },
    onNavigateOpsStep: (stepNo) => navigateToArea('ops', `ops-${stepNo}`),
    onAuditStandaloneZip: (file) => auditStandaloneZipFile(file),
    onRouteBackupZipToManage: async (file) => {
      navigateToArea('manage', 'manage-1');
      if (file) await importProjectFromFileAtomically(file, makeProjectHooks());
    },
    onOpenManageFromBackup: () => navigateToArea('manage', 'manage-1'),
    makeQrSvg: async (url) => E.callJson('make_url_qr_svg', String(url || '')),
    onBackToCreate6: () => navigateToArea('create', 'create-6'),
    recentProjects: projectUiState.recentProjectsCache || [],
    onSelectRecentProjectForOps: async (pid) => {
      const { proj, assets } = await loadProjectWithAssetsFromVault(pid);
      await E.replaceAllAssetsAtomically(assets);
      setData(proj.data, `"${proj.titleKo}" 행사를 게시 대상으로 불러왔습니다.`);
      githubOpsUiState.standaloneZipReport = null;
      await refreshCheck();
      await refreshZipAudit(true);
      renderTab();
    },
    openAccountReadiness: () => navigateToArea('create', 'create-1'),
    verifyRemoteUrlViaServer: async (url) => {
      if (!readinessUiState.serverConnected || !readinessUiState.sessionToken) return '';
      const r = await fetch('/api/github-ops/check-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Studio-Session': readinessUiState.sessionToken },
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
  };
}

function renderTab() {
  if (state.mode === 'wizard' && LEGACY_WIZARD_STEP_ALIASES[state.tab]) {
    const res = resolveAreaAndStepFromTab(state.tab);
    state.area = res.area;
    state.tab = res.tab;
    state.showLegacyFinishChoice = res.legacyAmbiguousFinish;
  }

  const panel = $('#panel');
  if (!panel) return;
  panel.innerHTML = '';
  syncTopHeaderIndicators();

  if (state.mode === 'wizard' && state.area === 'home') {
    clearGithubRightPaneOverlay();
    panel.appendChild(renderHomeHubPanel());
    return;
  }

  const saveErrBanner = renderSaveErrorBannerIfNeeded();
  if (saveErrBanner) panel.appendChild(saveErrBanner);

  const retBanner = renderReturnContextBannerIfNeeded();
  if (retBanner) panel.appendChild(retBanner);

  // 1) 홈페이지 운영 (5단계)
  if (state.mode === 'wizard' && state.area === 'ops') {
    panel.appendChild(renderGithubOpsStudio(githubOpsHooks()));
    return;
  }

  // 2) 홈페이지 관리 (4단계)
  if (state.mode === 'wizard' && state.area === 'manage') {
    clearGithubRightPaneOverlay();
    panel.appendChild(renderManageStepPanel(projectUiState.manageStep || 1, makeProjectHooks()));
    if ((projectUiState.manageStep || 1) === 2) panel.appendChild(renderNaturalLanguageEditorCard(nlEditorHooks()));
    return;
  }

  clearGithubRightPaneOverlay();

  // 3) 홈페이지 제작 (6단계) 또는 고급 전체 편집 (12탭)
  const list = state.mode === 'wizard' ? WIZARD_STEPS : TABS;
  const tab = list.find((t) => t.id === state.tab) || list[0];
  state.tab = tab.id;
  syncPreviewForTab(tab.id);

  if (state.mode === 'wizard') {
    const dots = h('span', { class: 'wiz-dots', 'aria-hidden': 'true' }, WIZARD_STEPS.map((s) => h('i', { class: s.step < tab.step ? 'done' : (s.step === tab.step ? 'cur' : '') })));
    panel.appendChild(h('div', { class: 'wiz-head' }, [
      h('div', { class: 'wiz-step-meta' }, [h('span', { text: `홈페이지 제작 · ${tab.step} / ${WIZARD_STEPS.length} 단계` }), dots]),
      h('h2', { class: 'panel-title', text: `제작 ${tab.step}. ${tab.title}` }),
      tab.lead ? h('p', { class: 'lead', text: tab.lead }) : null,
    ]));
    if (tab.custom && CUSTOM[tab.custom]) panel.appendChild(CUSTOM[tab.custom]());
  } else {
    panel.appendChild(h('h2', { class: 'panel-title', text: tab.title }));
    if (tab.id === 'program') {
      panel.appendChild(scheduleDateBar());
      panel.appendChild(renderPasteHelper({ mode: 'program', getRoot: () => state.data, onApplied: onPasteApplied, toast }));
    }
    if (tab.id === 'speakers') {
      panel.appendChild(renderPasteHelper({ mode: 'speakers', getRoot: () => state.data, onApplied: onPasteApplied, toast }));
    }
    if (tab.id === 'poster') panel.appendChild(urlBox('poster'));
    if (tab.fields) {
      const box = h('div', { class: 'form' });
      renderFields(box, tab.fields, ctx());
      panel.appendChild(box);
      if (tab.id === 'basic') panel.appendChild(siteUrlToolsBar());
    }
    if (tab.custom && CUSTOM[tab.custom]) panel.appendChild(CUSTOM[tab.custom]());
  }

  const i = list.indexOf(tab);
  const navRow = h('div', { class: 'step-nav' });
  if (i > 0) {
    navRow.appendChild(h('button', {
      type: 'button',
      class: 'btn ghost',
      id: 'btn-step-prev',
      text: '← ' + (state.mode === 'wizard' ? `이전: 제작 ${list[i - 1].step}. ${list[i - 1].title}` : list[i - 1].title),
      onclick: () => {
        if (state.mode === 'wizard') navigateToArea('create', list[i - 1].id);
        else { state.tab = list[i - 1].id; renderNav(); renderTab(); panel.scrollTop = 0; }
      },
    }));
  } else {
    navRow.appendChild(h('button', {
      type: 'button',
      class: 'btn ghost',
      text: '← 처음 화면',
      onclick: () => navigateToArea('home'),
    }));
  }
  if (i < list.length - 1) {
    navRow.appendChild(h('button', {
      type: 'button',
      class: 'btn',
      id: 'btn-step-next',
      text: (state.mode === 'wizard' ? `다음: 제작 ${list[i + 1].step}. ${list[i + 1].title} →` : list[i + 1].title + ' →'),
      onclick: () => {
        if (state.mode === 'wizard') navigateToArea('create', list[i + 1].id);
        else { state.tab = list[i + 1].id; renderNav(); renderTab(); panel.scrollTop = 0; }
      },
    }));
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
  } else if (e.data.type === 'conf-preview-click-edit') {
    openDirectEditForTarget({
      region: String(e.data.region || 'title'),
      speakerIdx: typeof e.data.speakerIdx === 'number' ? e.data.speakerIdx : -1,
      dayIdx: typeof e.data.dayIdx === 'number' ? e.data.dayIdx : -1,
      itemIdx: typeof e.data.itemIdx === 'number' ? e.data.itemIdx : -1,
      catIdx: typeof e.data.catIdx === 'number' ? e.data.catIdx : -1,
    }, directEditHooks());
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
        var adb=document.querySelector('.at-day-tab.is-active, .ed-day-tab.is-active, [data-day-filter].is-active, .day-tab.active');
        var ad=adb?(adb.getAttribute('data-day-target')||adb.getAttribute('data-day-filter')||adb.getAttribute('data-day')||''):'';
        var h1El=document.querySelector('h1');
        var covEl=document.querySelector('.at-hero, .ed-cover');
        var covIm=document.querySelector('.at-hero-figure img, .ed-cover picture img, .ed-cover img');
        if(covIm&&!covIm.naturalWidth&&covIm.decode&&!covIm.__decWait){covIm.__decWait=1;covIm.decode().then(function(){covIm.__decWait=0;reportState(false);}).catch(function(){covIm.__decWait=0;});}
        var capEl=document.querySelector('.at-photo-credit, .ed-cover .ed-photo-caption');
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
    var directOn=${directEditState.clickToEditEnabled ? 'true' : 'false'};
    var stTag=document.createElement('style');
    stTag.textContent='[data-studio-hover-edit]{outline:2px dashed #0b5d57 !important;outline-offset:3px !important;cursor:pointer !important;position:relative;}#__studio_edit_tip{position:fixed;z-index:9999;pointer-events:none;background:#172826;color:#fff;font:600 12px/1.3 system-ui,sans-serif;padding:5px 10px;border-radius:999px;box-shadow:0 6px 18px rgba(0,0,0,0.22);display:none;}';
    document.head.appendChild(stTag);
    var tip=document.createElement('div');tip.id='__studio_edit_tip';document.body.appendChild(tip);
    var regionNames={title:'제목·머리말',hero:'대표 사진',when:'행사 일시',venue:'개최 장소',speakers:'발표자',program:'프로그램 일정',registration:'참가 신청',about:'행사 소개',contact:'문의처'};
    function findEditableRegion(node){
      if(!node||!node.closest)return null;
      if(node.closest('[data-prog-view-btn],[data-day-target],[data-set-lang],summary,.at-topbar'))return null;
      var el=node.closest('[data-region]');
      if(el)return el;
      if(node.closest('h1'))return node.closest('h1');
      if(node.closest('.ed-cover picture, .ed-cover img'))return node.closest('.ed-cover');
      return null;
    }
    function resolvePayload(el){
      var reg=el.getAttribute('data-region')||(el.tagName==='H1'?'title':(el.classList.contains('ed-cover')?'hero':'title'));
      var sIdx=el.hasAttribute('data-speaker-idx')?Number(el.getAttribute('data-speaker-idx')):-1;
      var dIdx=el.hasAttribute('data-day-idx')?Number(el.getAttribute('data-day-idx')):-1;
      var iIdx=el.hasAttribute('data-item-idx')?Number(el.getAttribute('data-item-idx')):-1;
      var cIdx=el.hasAttribute('data-cat-idx')?Number(el.getAttribute('data-cat-idx')):-1;
      return {type:'conf-preview-click-edit',region:reg,speakerIdx:sIdx,dayIdx:dIdx,itemIdx:iIdx,catIdx:cIdx};
    }
    var lastHov=null;
    document.addEventListener('mousemove',function(ev){
      if(!directOn){if(lastHov){lastHov.removeAttribute('data-studio-hover-edit');lastHov=null;}tip.style.display='none';return;}
      var el=findEditableRegion(ev.target);
      if(lastHov&&lastHov!==el)lastHov.removeAttribute('data-studio-hover-edit');
      lastHov=el;
      if(el){
        el.setAttribute('data-studio-hover-edit','1');
        var p=resolvePayload(el);
        tip.textContent='✎ 클릭하여 '+(regionNames[p.region]||'이 영역')+' 바로 수정';
        tip.style.left=Math.min(window.innerWidth-190,ev.clientX+12)+'px';
        tip.style.top=Math.max(8,ev.clientY-34)+'px';
        tip.style.display='block';
      }else{tip.style.display='none';}
    },{passive:true});
    document.addEventListener('click',function(ev){
      if(!directOn)return;
      var el=findEditableRegion(ev.target);
      if(!el)return;
      ev.preventDefault();
      ev.stopPropagation();
      window.parent.postMessage(resolvePayload(el),'*');
    },true);
    window.addEventListener('message',function(ev){
      if(ev.source===window.parent&&ev.data&&ev.data.type==='conf-preview-direct-mode'){
        directOn=Boolean(ev.data.enabled);
        if(!directOn&&lastHov){lastHov.removeAttribute('data-studio-hover-edit');lastHov=null;tip.style.display='none';}
      }
    });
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
  return buildEffectivePreviewData(baseData, studioForRender, { publicDeployView: state.previewBuildMode === 'public', templateFixtures: TEMPLATE_BY_ID });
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
  const prevSig = state.lastZipAudit ? `${state.lastZipAudit.ok}:${state.lastZipAudit.build_version || ''}:${(state.lastZipAudit.files || []).length}` : '';
  try {
    const nextAudit = await E.callJson('audit_zip', JSON.stringify(state.data));
    state.lastZipAudit = nextAudit;
    if (nextAudit && nextAudit.build_version) state.lastPublicBuildVersion = nextAudit.build_version;
    const nextSig = nextAudit ? `${nextAudit.ok}:${nextAudit.build_version || ''}:${(nextAudit.files || []).length}` : '';
    if (nextSig !== prevSig && ['create-6', 'ops-1', 'ops-2', 'ops-3', 'wiz-finish', 'wiz-deploy', 'export', 'deploy'].includes(state.tab)) {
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
    if (state.mode === 'wizard') { navigateToArea('create', 'create-6'); } else { state.tab = 'export'; renderNav(); renderTab(); }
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
    const zipName = `${state.data.slug || 'site'}-public-homepage.zip`;
    save(bytes, zipName, 'application/zip');
    updateIsolatedDeployRecord(state.data, {
      lastExportedZipVersion: audit.build_version || '',
      lastExportedZipName: zipName,
      lastExportedZipFiles: (audit.files || []).map((f) => ({ path: f.path, sha256: f.sha256 || '' })),
      lastExportedAt: new Date().toLocaleString('ko-KR'),
    });
    try { await saveProjectToVault(state.data); } catch (e) { /* ignore */ }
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

// 1인 여러 날 연속 강연 시 같은 연사 정보를 반복 입력하지 않게 하는 1회 입력·자동 연결 카드 (§4 제작 4 필수)
function renderSoloMultiDayDedupCard() {
  const d = state.data || {};
  const isSoloScale = Boolean(state.studio.modifiers && state.studio.modifiers.speaker_scale === 'solo');
  const speakers = Array.isArray(d.speakers) ? d.speakers : [];
  const program = Array.isArray(d.program) ? d.program : [];
  if (!isSoloScale && !(speakers.length <= 1 && program.length >= 2)) {
    return h('div', { hidden: 'hidden' });
  }
  const sp = speakers[0] || { id: 'main-speaker', name: { ko: '', en: '' }, affiliation: { ko: '', en: '' } };
  const nameIn = h('input', {
    type: 'text',
    class: 'f-input',
    id: 'solo-dedup-speaker-name-ko',
    value: (sp.name && sp.name.ko) || '',
    placeholder: '초청 연사 성명 (한 번만 입력하면 전체 날짜 강연에 자동 연결)',
  });
  const affIn = h('input', {
    type: 'text',
    class: 'f-input',
    id: 'solo-dedup-speaker-aff-ko',
    value: (sp.affiliation && sp.affiliation.ko) || '',
    placeholder: '소속 기관·직함 (예: 서울대학교 수리과학부)',
  });

  const applySoloSpeakerToAllDays = () => {
    const nm = nameIn.value.trim();
    if (!nm) {
      toast('연사 이름을 입력해 주세요.', 'bad');
      return;
    }
    if (!Array.isArray(d.speakers) || d.speakers.length === 0) {
      d.speakers = [{ id: '', name: { ko: '', en: '' }, affiliation: { ko: '', en: '' }, title: { ko: '', en: '' }, abstract: { ko: '', en: '' }, slides: '', url: '', email: '' }];
    }
    const target = d.speakers[0];
    if (!target.name || typeof target.name !== 'object') target.name = { ko: '', en: '' };
    if (!target.affiliation || typeof target.affiliation !== 'object') target.affiliation = { ko: '', en: '' };
    target.name.ko = nm;
    target.affiliation.ko = affIn.value.trim();
    if (!target.id) target.id = makeAutoSpeakerId(target, d.speakers) || 'invited-speaker';

    let linkedCount = 0;
    for (const day of (d.program || [])) {
      for (const it of (day.items || [])) {
        if ((it.kind || 'talk') === 'talk') {
          it.speaker_id = target.id;
          linkedCount++;
        }
      }
    }
    changed('speakers');
    renderTab();
    toast(`초청 연사("${nm}") 정보를 1회 등록하고 ${linkedCount}개 강연 일정에 일괄 연결했습니다(날짜마다 반복 입력 불필요).`);
  };

  return h('div', { class: 'box', id: 'solo-multiday-dedup-bar', style: 'margin-bottom:12px;background:#f8fafc' }, [
    h('b', { style: 'font-size:13.8px', text: '1인 강연 간편 입력 — 연사 정보를 한 번만 적으면 모든 날짜 강연에 자동 연결됩니다' }),
    h('div', { class: 'grid2', style: 'margin-top:8px;gap:8px' }, [
      h('label', { class: 'f-label' }, ['초청 연사 이름', nameIn]),
      h('label', { class: 'f-label' }, ['소속 기관', affIn]),
    ]),
    h('div', { class: 'row', style: 'margin-top:8px' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-apply-solo-speaker-all-days',
        text: '연사 1회 저장 및 전체 강연 일정에 일괄 연결',
        onclick: applySoloSpeakerToAllDays,
      }),
    ]),
  ]);
}

// ---------------------------------------------------------------- 탭별 화면
const CUSTOM = {
  // 제작 1 — 업무용 계정 준비
  createStep1Prep() {
    return renderCreationStep1AccountPrep({
      onRerender: () => { saveNow(); renderNav(); renderTab(); syncTopHeaderIndicators(); },
      onOrgChanged: () => { saveNow(); renderNav(); },
      onProceedNext: () => navigateToArea('create', 'create-2'),
      toast,
    });
  },

  // 제작 2 — 행사 형태
  createStep2Type() {
    const wrap = h('div', { class: 'custom' });
    wrap.appendChild(renderStudioInlineTemplateBar(templateGalleryHooks()));
    wrap.appendChild(renderEventTypeStarterPanel({ closable: false }));
    wrap.appendChild(h('details', { class: 'step-structured-help', style: 'margin-top:12px' }, [
      h('summary', { text: '도움말 · 무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' }),
      h('div', { class: 'step-structured-help-body' }, [
        h('p', {}, [h('b', { text: '무엇을 하나요: ' }), '연사 인원(1인 / 다인)과 기간(단일 / 하루 / 여러 날 / 소규모 / 국제학회)에 가장 가까운 형태를 고릅니다.']),
        h('p', {}, [h('b', { text: '성공하면 어떻게 보이나요: ' }), '선택 즉시 오른쪽 미리보기에 해당 형태의 연사 배치와 일정표 구조가 가상 예시로 나타납니다.']),
        h('p', {}, [h('b', { text: '안 될 때: ' }), '소규모나 국제학회 여부를 나중에 바꾸더라도 이미 작성한 실제 행사 원고는 절대 지워지지 않습니다.']),
      ]),
    ]));
    return wrap;
  },

  // 제작 3 — 대표 이미지와 디자인 (§4 제작 3: 사진 사용 / AI 그림 / 이미지 없이 먼저 선택 -> 자동 디자인 추천 -> '다른 디자인 보기' 비교)
  createStep3MediaDesign() {
    const wrap = h('div', { class: 'custom' });
    wrap.appendChild(renderStudioInlineTemplateBar(templateGalleryHooks()));
    wrap.appendChild(renderHeroMediaSelectorPanel(heroStudioHooks()));

    const curDesignId = resolveCurrentOverallDesignId(state.data) || RECOMMENDED_DESIGN_BY_EVENT_TYPE[state.studio.eventType] || 'photo-focus';
    const curOd = OVERALL_DESIGNS_3.find((x) => x.id === curDesignId) || OVERALL_DESIGNS_3[0];

    // 별도의 디자인 결정을 두 번 강요하지 않고 추천 디자인을 요약 표시하며 '다른 디자인 보기'에서 3가지를 비교 (§4 제작 3)
    const compareDrawer = h('details', {
      class: 'f-group f-collapse',
      id: 'other-designs-compare-drawer',
      style: 'margin-top:14px',
    }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: `현재 적용된 전체 디자인: ${curOd.title} (${state.studio.overallDesignPicked ? '직접 선택됨' : '이미지 방식 맞춤 추천'}) — 다른 디자인 보기` }),
        h('span', { class: 'f-collapse-hint', text: '3종 비교 펼치기' }),
      ]),
      h('div', { class: 'f-collapse-body' }, [
        renderThreeOverallDesignsPanel({ includePhotoPickerBelow: false, includeAdvancedDrawer: true }),
      ]),
    ]);
    wrap.appendChild(compareDrawer);

    wrap.appendChild(h('details', { class: 'step-structured-help', style: 'margin-top:12px' }, [
      h('summary', { text: '도움말 · 무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' }),
      h('div', { class: 'step-structured-help-body' }, [
        h('p', {}, [h('b', { text: '무엇을 하나요: ' }), '대표 이미지 방식(사진 사용 / AI로 그림 만들기 / 이미지 없이 시작)을 고릅니다.']),
        h('p', {}, [h('b', { text: '성공하면 어떻게 보이나요: ' }), '오른쪽 표지가 즉시 바뀌고 가장 어울리는 전체 디자인이 함께 적용됩니다. 다음 단계에서 행사명을 고쳐도 고른 이미지와 구도는 초기화되지 않습니다.']),
        h('p', {}, [h('b', { text: '안 될 때: ' }), '적당한 사진이나 API 키가 없으면 [이미지 없이 시작]을 누르세요. 빈 사진 틀 없이 깔끔한 학술 활자 표지가 완성됩니다.']),
      ]),
    ]));
    return wrap;
  },

  // 제작 4 — 행사 기본 정보와 프로그램 (기본정보·문의처 -> 연사·일정 -> 공지·교통·자료 + 신청 요약만 표시 — §4 제작 4)
  createStep4Content() {
    const wrap = h('div', { class: 'custom wiz-content-unified' });
    wrap.appendChild(renderNaturalLanguageEditorCard(nlEditorHooks()));
    wrap.appendChild(CUSTOM.wizBasicTop());

    // 1. 행사명·일시·장소·주최·문의처
    const secBasic = h('section', { class: 'wiz-content-sec', id: 'wiz-basic-section' }, [
      h('h3', { class: 'wiz-sec-heading', text: '1. 행사명 · 일시 · 장소 · 주최 · 문의처' }),
      h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '필수 항목(행사명, 시작일, 기관명)부터 입력하면 오른쪽 화면이 내 행사 원고로 즉시 전환됩니다.' }),
    ]);
    const formBasic = h('div', { class: 'form' });
    renderFields(formBasic, WIZARD_STEP4_CORE_FIELDS, ctx());
    secBasic.appendChild(formBasic);
    wrap.appendChild(secBasic);

    // 2. 연사·일정 (1인 다일 중복 입력 방지 카드 포함)
    const secSched = h('section', { class: 'wiz-content-sec', id: 'wiz-schedule-section', style: 'margin-top:20px;padding-top:18px;border-top:1.5px solid var(--line)' }, [
      h('h3', { class: 'wiz-sec-heading', text: '2. 연사 · 일정 (초록 · 수식 $...$ · 발표자료 지원)' }),
      h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '엑셀·한글 시간표를 붙여넣거나 날짜별 시간표를 추가합니다.' }),
      renderProgram7ViewsBar(academicOpsHooks()),
      renderSoloMultiDayDedupCard(),
      CUSTOM.wizScheduleTop(),
    ]);
    const formSched = h('div', { class: 'form' });
    renderFields(formSched, WIZARD_SCHEDULE_FIELDS, ctx());
    secSched.appendChild(formSched);
    wrap.appendChild(secSched);

    // 3. 공지·교통·자료
    const moreTab = TABS.find((t) => t.id === 'more');
    const extraFields = (moreTab && moreTab.fields) ? moreTab.fields.filter((f) => ['notices', 'downloads', 'accommodation'].includes(f.key)) : [];
    const extraBody = h('div', { class: 'f-collapse-body form' });
    renderFields(extraBody, extraFields, ctx());
    wrap.appendChild(h('details', { class: 'f-group f-collapse', id: 'step4-notices-downloads-drawer', style: 'margin-top:16px' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '3. 공지사항 · 숙박 · 내려받기 자료 추가 (선택)' }),
        h('span', { class: 'f-collapse-hint', text: '펼치기' }),
      ]),
      extraBody,
    ]));
    wrap.appendChild(renderInternationalAndSeriesPanel(academicOpsHooks()));

    // 참가 신청은 다음 단계(제작 5)로 분리하고 현재 단계에서는 요약만 표시 (§4 제작 4)
    const reg = (state.data && state.data.registration) || {};
    const rMode = inferRegistrationMode(reg);
    const rSummary = rMode === 'none'
      ? `신청 받지 않음 (${reg.status || '현장 참석'})`
      : ((rMode === 'd1' && reg.d1 && reg.d1.enabled)
        ? `홈페이지 자체 신청·뱅큇 조사·내장 관리자 켜짐 (${reg.d1.api_base ? '서버 연결됨' : '미리보기 체험 모드'})`
        : (reg.form_url ? `외부 신청 링크 연결됨 (${reg.form_url})` : (reg.endpoint ? '홈페이지 내장 신청서(/exec) 연결됨' : '아직 설정 전 — 다음 단계(제작 5)에서 설정합니다')));
    wrap.appendChild(h('div', { class: 'box', id: 'step4-registration-summary-chip', style: 'margin-top:14px;background:#f9fafb' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:0' }, [
        h('span', { style: 'font-size:13px' }, [h('b', { text: '참가 신청 요약: ' }), rSummary]),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-jump-to-step5-reg',
          text: '제작 5. 참가 신청 설정으로 이동 →',
          onclick: () => navigateToArea('create', 'create-5'),
        }),
      ]),
    ]));
    return wrap;
  },

  // 제작 5 — 참가 신청과 Google 연동
  createStep5Registration() {
    const box = h('div', { class: 'custom' });
    box.appendChild(renderRegistrationStep5Panel({
      getRoot: () => state.data,
      onChanged: changed,
      makeScript: () => E.callJson('registration_code', JSON.stringify(state.data)),
      saveFile: save,
      onJump: jumpToPath,
      toast,
      rerender: () => { renderNav(); renderTab(); refreshPreview({ immediate: true }); },
    }));
    box.appendChild(renderDeadlinesAndLifecyclePanel(academicOpsHooks()));
    return box;
  },

  // 제작 6 — 최종 확인과 ZIP 저장 + '이어서 GitHub에 공개하기' 원클릭 운영 인계 (§4 제작 6)
  createStep6Finish() {
    const wrap = h('div', { class: 'custom', id: 'create-step6-finish-panel' });

    // §7 구형 wiz-finish 로 직접 들어와 의도가 불명확할 때의 선택 배너
    if (state.showLegacyFinishChoice) {
      wrap.appendChild(h('div', { class: 'msg warn', id: 'legacy-wiz-finish-choice-banner', style: 'margin-bottom:12px' }, [
        h('b', { text: '어떤 작업을 진행하시겠어요?' }),
        h('div', { class: 'row', style: 'gap:8px;margin-top:6px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            text: '현재 화면 유지: 파일 검사 및 게시용 ZIP 저장 (제작 6)',
            onclick: () => { state.showLegacyFinishChoice = false; renderTab(); },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: 'GitHub 게시·배포 기록으로 이동 (홈페이지 운영) →',
            onclick: () => { state.showLegacyFinishChoice = false; navigateToArea('ops', 'ops-1'); },
          }),
        ]),
      ]));
    }

    // 실제 공개될 화면을 PC·휴대폰에서 대조하는 상단 빠른 막대 (§4 제작 6)
    wrap.appendChild(h('div', { class: 'box', id: 'create6-device-compare-bar' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin:0' }, [
        h('div', {}, [
          h('b', { style: 'font-size:14.5px', text: '1. 실제 공개될 화면을 PC와 휴대폰에서 대조해 주세요' }),
          h('div', { class: 'f-help', style: 'margin:2px 0 0', text: '미승인 시안 사진과 내부 메모가 빠진 실제 공개본(공개본 보기)을 기준으로 확인합니다.' }),
        ]),
        h('div', { class: 'row', style: 'gap:6px;margin:0;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm' + (state.device === 'pc' && state.previewBuildMode === 'public' ? '' : ' ghost'),
            id: 'btn-create6-preview-pc-public',
            text: '오른쪽: PC 공개본 보기',
            onclick: () => { setDevice('pc'); setPreviewBuildMode('public'); },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm' + (state.device === 'mobile' && state.previewBuildMode === 'public' ? '' : ' ghost'),
            id: 'btn-create6-preview-mobile-public',
            text: '오른쪽: 휴대폰 공개본 보기',
            onclick: () => { setDevice('mobile'); setPreviewBuildMode('public'); },
          }),
        ]),
      ]),
    ]));

    // 2. 게시 불가 필수 항목 vs 단순 권고 분리 검사 결과 (오류 클릭 시 returnContext 기록 후 복귀!)
    wrap.appendChild(checkResults());

    // 3. 홈페이지 게시용 ZIP vs 수정용 백업 ZIP 분리 카드
    wrap.appendChild(renderExportSeparatedCards());

    // 4. 완료 및 운영 인계 카드 (§4 제작 6 원문 필수: '홈페이지 파일이 준비되었습니다. 아직 인터넷에 공개되지 않았습니다.' + '이어서 GitHub에 공개하기' + '나중에 게시')
    const hasErrors = Boolean(state.check && state.check.errors && state.check.errors.length > 0);
    const blankNow = isUserManuscriptBlank(state.data);
    if (!hasErrors && !blankNow && !state.lastZipAudit && !state.zipAuditLoading) {
      refreshZipAudit(true);
    }
    if (!hasErrors && !blankNow) {
      const audit = state.lastZipAudit;
      const curVer = (audit && audit.build_version) || state.lastPublicBuildVersion || '';
      wrap.appendChild(h('div', {
        class: 'box',
        id: 'create6-completion-handover-card',
        style: 'margin-top:14px;border:2px solid var(--ink);background:#f8fafc',
      }, [
        h('span', { class: 'badge warn', text: '미공개 로컬 파일 준비 완료' }),
        h('h3', {
          id: 'create6-not-published-yet-heading',
          style: 'margin:8px 0 6px;font-size:17.5px;color:#16181d',
          text: '홈페이지 파일이 준비되었습니다. 아직 인터넷에 공개되지 않았습니다.',
        }),
        h('p', {
          class: 'f-help',
          style: 'margin:0 0 12px',
          text: `ZIP 파일을 컴퓨터에 저장하는 것만으로는 참가자가 접속할 수 없습니다. 아래 [이어서 GitHub에 공개하기]를 누르면 방금 만든 행사와 검사 결과${curVer ? `(버전 ${curVer})` : ''}를 다시 고를 필요 없이 곧바로 홈페이지 운영으로 넘깁니다.`,
        }),
        h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap;margin:0' }, [
          h('button', {
            type: 'button',
            class: 'btn',
            id: 'btn-handover-to-ops',
            text: '이어서 GitHub에 공개하기 →',
            onclick: async () => {
              saveNow();
              await refreshCheck();
              const freshAudit = state.lastZipAudit || await refreshZipAudit(true);
              const ver = (freshAudit && freshAudit.build_version) || curVer || '';
              if (ver) {
                updateIsolatedDeployRecord(state.data, {
                  lastExportedZipVersion: ver,
                  lastExportedZipName: `${state.data.slug || 'site'}-public-homepage.zip`,
                  lastExportedZipFiles: (freshAudit && freshAudit.files) ? freshAudit.files.map((f) => ({ path: f.path, sha256: f.sha256 || '' })) : [],
                });
              }
              try { await saveProjectToVault(state.data); } catch (e) { /* ignore */ }
              githubOpsUiState.standaloneZipReport = null;
              githubOpsUiState.subMode = 'first-publish';
              githubOpsUiState.handoverBannerText = `제작 6단계에서 "${tl(state.data.title).split('\n')[0] || state.data.slug}" 행사와 파일 검사 결과${ver ? `(버전 ${ver})` : ''}를 그대로 인계받았습니다. 파일을 다시 선택하지 않고 바로 저장소 준비로 넘어가세요.`;
              navigateToArea('ops', 'ops-1');
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn ghost',
            id: 'btn-publish-later',
            text: '나중에 게시',
            onclick: async () => {
              const ver = (state.lastZipAudit && state.lastZipAudit.build_version) || curVer || 'ready';
              updateIsolatedDeployRecord(state.data, { lastExportedZipVersion: ver });
              saveNow();
              try { await saveProjectToVault(state.data); } catch (e) { /* ignore */ }
              toast('게시 준비 상태로 저장했습니다. 언제든 처음 화면 [최근 작업]이나 [홈페이지 운영]에서 이어서 공개할 수 있습니다.');
              navigateToArea('home');
            },
          }),
        ]),
      ]));
    }

    // 보조 인쇄물(포스터·현수막·초록집·준비 점검표) 접힘 서랍 보존 (기존 기능 100% 유지)
    const posterTab = TABS.find((t) => t.id === 'poster');
    const pubPosterField = posterTab && posterTab.fields ? posterTab.fields.find((f) => f.key === 'published_poster') : null;
    const posterBody = h('div', { class: 'f-collapse-body' }, [CUSTOM.poster()]);
    if (pubPosterField) renderFields(posterBody, [pubPosterField], ctx());

    wrap.appendChild(h('details', { class: 'f-group f-collapse', style: 'margin-top:14px' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '선택 · 인쇄용 학술 포스터(A1~A4) · 현장 현수막 · 초록집 PDF 만들기' }),
        h('span', { class: 'f-collapse-hint', text: '부가 도구 펼치기' }),
      ]),
      h('div', { class: 'f-collapse-body' }, [
        posterBody,
        CUSTOM.signage(),
        CUSTOM.speakers(),
      ]),
    ]));

    wrap.appendChild(h('details', { class: 'step-structured-help', style: 'margin-top:12px' }, [
      h('summary', { text: '도움말 · 무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' }),
      h('div', { class: 'step-structured-help-body' }, [
        h('p', {}, [h('b', { text: '무엇을 하나요: ' }), '공개본을 PC·휴대폰으로 확인한 뒤 GitHub에 올릴 [홈페이지 게시용 ZIP]과 비공개 보관용 [수정용 백업 ZIP]을 저장합니다.']),
        h('p', {}, [h('b', { text: '성공하면 어떻게 보이나요: ' }), '실제 포함 파일 목록과 버전 번호(v1-...)가 확인되고 [이어서 GitHub에 공개하기] 버튼으로 파일 재선택 없이 운영 단계에 진입합니다.']),
        h('p', {}, [h('b', { text: '안 될 때: ' }), '필수 보완 항목이 있으면 [해당 입력칸으로 바로 이동]을 눌러 고친 뒤 상단 초록색 복귀 막대로 이 화면에 바로 돌아올 수 있습니다.']),
      ]),
    ]));
    return wrap;
  },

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
    box.appendChild(renderGithubOpsStudio(githubOpsHooks()));
    box.appendChild(renderPrepChecklist({
      getRoot: () => state.data,
      onJump: jumpToPath,
      toast,
    }));
    return box;
  },

  _legacyDeployUnused() {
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
  if (p === 'studio.event_type') return 'create-2';
  if (p.startsWith('registration')) return 'create-5';
  if (p === 'slug' || p === 'title' || p === 'subtitle' || p === 'host' || p === 'about' || p.startsWith('dates.') || p.startsWith('contact') || p.startsWith('committees')) return 'create-4';
  if (p.startsWith('venue.') || p === 'venue' || p.startsWith('notices') || p.startsWith('downloads') || p === 'accommodation') return 'create-4';
  if (p.startsWith('speakers') || p.startsWith('program')) return 'create-4';
  if (p.startsWith('photo_rights') || p.startsWith('hero')) return 'create-3';
  if (p === 'theme' || p === 'web_style' || p.startsWith('web_design') || p.startsWith('scene_design') || p.startsWith('editorial_design') || p === 'logo.src' || p === 'logo.alt') return 'create-3';
  if (p === 'site_url') return 'ops-2';
  if (p.startsWith('published_poster') || p.startsWith('abstract_book')) return 'create-6';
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
  // 제작 6(최종 확인)이나 운영 단계에서 오류를 고치러 다른 단계로 이동할 때 되돌아올 위치를 기억한다 (§2, §4 제작 6, §7)
  if (state.mode === 'wizard' && !state.returnContext) {
    if (state.area === 'create' && state.tab === 'create-6') {
      state.returnContext = {
        fromArea: 'create',
        fromTab: 'create-6',
        projectId: (state.data && state.data._project_id) || '',
        label: '제작 6. 최종 확인과 ZIP 저장',
      };
    } else if (state.area === 'ops') {
      state.returnContext = {
        fromArea: 'ops',
        fromTab: `ops-${githubOpsUiState.activeStep || 1}`,
        projectId: (state.data && state.data._project_id) || '',
        label: `운영 ${githubOpsUiState.activeStep || 1}단계`,
      };
    }
  }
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
  if (nextMode === 'wizard') {
    const res = resolveAreaAndStepFromTab(nextTab);
    state.area = res.area;
    state.tab = res.tab;
    if (res.area === 'ops') githubOpsUiState.activeStep = Number(res.tab.split('-')[1] || 1);
  } else {
    state.mode = nextMode;
    state.tab = nextTab;
    try { localStorage.setItem(scopedLsKey(MODE_KEY), nextMode); } catch (e) { /* ignore */ }
  }
  syncModeButtons();
  syncAreaLayoutChrome();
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
  box.appendChild(h('p', { class: c.errors.length ? 'sum bad' : 'sum ok', text: c.errors.length ? `게시할 수 없는 필수 보완 항목 ${c.errors.length}건 — 해당 칸으로 이동해 채우면 이 확인 화면으로 바로 돌아옵니다.` : `필수 항목 이상 없음 · 참고 확인 ${c.warnings.length}건` }));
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
  const updShape = () => {
    if (!key.value && prov.value === 'factchat' && AI.hasConnectedEphemeralFactchat()) {
      shape.textContent = '상단 [서울대 FactChat API 키 연결]의 이번 작업용 키가 메모리에 연결되어 있습니다 (창을 닫으면 자동 삭제)';
      shape.className = 'f-help key-shape ok';
      return;
    }
    const r = AI.keyShape(key.value);
    shape.textContent = r.text;
    shape.className = 'f-help key-shape ' + (r.ok ? 'ok' : 'bad');
  };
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
          text: '이어서 GitHub에 공개하기 (홈페이지 운영) →',
          onclick: () => {
            githubOpsUiState.standaloneZipReport = null;
            githubOpsUiState.subMode = 'first-publish';
            navigateToArea('ops', 'ops-1');
          },
        }) : null,
        h('a', { class: 'btn-sm ghost', href: 'docs/manual-github-pages.html', target: '_blank', rel: 'noopener', text: 'GitHub Pages 운영 매뉴얼 ↗' }),
      ]),
    ]),
    h('div', { class: 'box', style: 'border-color:#f59e0b' }, [
      h('h3', { text: '② 수정용 백업 ZIP · 비공개 원본 보관 (공개 GitHub 업로드 금지)' }),
      h('p', { text: '수정에 쓸 내부 원본(internal/conference.json), 사진·초상권 권리 대장(ASSET_RIGHTS.json), 인수인계서(HANDOVER.md)가 들어 있습니다. 담당자만 접근할 수 있는 내부원본 폴더에 따로 보관하세요.' }),
      h('div', { class: 'row' }, [
        h('button', { type: 'button', class: 'btn ghost', id: 'btn-download-backup-zip', text: '수정용 백업 ZIP 받기 (비공개 보관)', onclick: downloadHandover }),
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
