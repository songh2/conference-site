// 2차 대표 이미지 4경로 통합 선택기 (사진 갤러리 / 내 사진 올리기 / 사진 없이 / AI 그림 만들기)
// 표지 구도(composition)와 이미지 출처를 완전히 분리하여 활자↔사진 전환 시 설정 유실을 방지한다.

import { h } from './form.js';
import * as E from './engine.js';
import * as GS from './gallery_store.js';
import { applyServerFactchatSnapshot, FACTCHAT_STATUS_META, readinessUiState, syncEphemeralToReadinessState } from './readiness_panel.js';
import {
  cancelEphemeralFactchatRequest,
  estimateEphemeralFactchatImage,
  generateEphemeralFactchatImage,
  getEphemeralFactchatSnapshot,
  hasEphemeralFactchatKey,
  unlockEphemeralFactchatSettlement,
} from './factchat_ephemeral.js';

const PHOTO_COMPOSITIONS = [
  ['band-architecture', '사진 중심 (수평 사진 띠)', '넓은 가로 사진과 분리된 제목, 바로 아래 일시·장소'],
  ['split-panorama', '강연 중심 (좌우 분할)', '제목과 연사 소개가 큰 영역, 옆에 보조 사진'],
  ['schedule-strip', '일정 중심 (얕은 사진 띠)', '얕은 사진 띠와 간결한 제목 아래 바로 시간표 진입'],
  ['threshold-nocturne', '야경 전면 표지', '첫 화면 전체 사진 위에 제목과 하단 일시 바를 얹습니다'],
];

const NANO_PRICING_USD = { '1K': 0.0336, '2K': 0.0504, '4K': 0.1130, '8K': 0.3402 };

export const heroUiState = {
  activeTab: '',            // 'gallery' | 'upload' | 'no-photo' | 'ai-gen'
  sampleBundleTab: 'auto',  // 'auto' | 'brochure_b8' | 'public_sample_p8'
  inspectorOpen: false,
  cropTarget: 'desktop',    // 'desktop' | 'mobile'
  galleryItems: [],
  galleryLoadedOnce: false,
  lastImportReport: null,
  serverInfo: { connected: false, localGalleryAvailable: false, hasGeminiApiKey: false, budgetLimitUsd: 0.5, spentUsd: 0 },
  selectToken: 0,           // 빠른 연속 클릭 시 역순 지연 응답 폐기용 단조 증가 토큰
  artificialDelayByPhotoId: {}, // 5차 자동 검증용 역순 지연 주입 훅
  aiProvider: 'factchat',   // 'factchat' (서울대 기본) | 'gemini_direct' (선택 보존)
  factchatModel: '',
  factchatEstimate: null,   // { display_ko, credits, can_query }
  aiConfirmedUnknownQuote: false,
  preCandidateSnapshot: null, // '기존 사진' 비교·복귀용 직전 표지 기록
  aiDirections: null,
  selectedDirectionId: 'engraved-plate',
  aiPromptText: '',
  aiPublicTopic: '',
  aiAspectRatio: '16:9',
  aiSafeZone: 'top-left',
  aiResolution: '1K',
  aiMockScenario: 'mock_success',
  aiUserConfirmedPaid: false,
  aiInFlightReqId: '',
  aiLastRequestKey: '',
  aiLastRequestId: '',
  aiStatusMsg: '',
  aiCandidates: [],
};

if (typeof window !== 'undefined') {
  window.__confStudioHeroState = heroUiState;
}

function makeOfflineMockArtworkDataUrl(promptText, directionId) {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
  const ctx = c.getContext('2d');
  let hash = 2166136261;
  const src = `${directionId}:${promptText}`;
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const h1 = Math.abs(hash) % 45;
  const isArch = directionId === 'architectural-material';
  ctx.fillStyle = isArch ? '#F2ECE0' : '#F7F4EC';
  ctx.fillRect(0, 0, 1280, 720);

  // 좌상단 제목 보호 여백은 비워 두고 우측/하단에 학술 도판 작도
  if (isArch) {
    ctx.fillStyle = '#D6CCBA';
    ctx.fillRect(560, 88, 616, 530);
    ctx.fillStyle = `rgb(${36 + h1}, ${62 + (h1 % 30)}, 104)`;
    ctx.beginPath();
    ctx.moveTo(610, 618);
    ctx.lineTo(920, 156);
    ctx.lineTo(1176, 618);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#B25634';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(860, 390, 138, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const cx = 876;
    const cy = 392;
    for (let i = 0; i < 7; i++) {
      ctx.strokeStyle = i === 3 ? '#9A3B26' : `rgb(${20 + (h1 % 24)}, ${40 + (h1 % 28)}, 88)`;
      ctx.lineWidth = i === 3 ? 4 : 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 70 + i * 38, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = '#1D3258';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(490, cy);
    ctx.lineTo(1210, cy);
    ctx.stroke();
  }
  return c.toDataURL('image/png');
}

function dataUrlToUint8(dataUrl) {
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function refreshGalleryRuntimeState() {
  const [initialItems, cands, srv] = await Promise.all([
    GS.listGalleryItemsMeta(),
    GS.listAiCandidates(),
    GS.checkLocalServerGallery(),
  ]);
  let items = initialItems;
  const hasB8 = items.filter((x) => x.source === 'brochure_b8').length === 8;
  const hasP8 = items.filter((x) => x.source === 'public_sample_p8').length === 8;
  if ((!hasB8 && srv && srv.connected && srv.localGalleryAvailable) || !hasP8) {
    items = await GS.ensureDefaultSamplesReady(srv);
  }
  heroUiState.galleryItems = items;
  heroUiState.aiCandidates = cands;
  heroUiState.serverInfo = srv;
  if (srv && srv.rawPayload) {
    applyServerFactchatSnapshot(srv.rawPayload);
    const recM = readinessUiState.factchat.recommendedModel;
    if (recM && !heroUiState.factchatModel) heroUiState.factchatModel = recM;
  } else if (!srv || !srv.connected) {
    applyServerFactchatSnapshot(null);
    const recM = readinessUiState.factchat.recommendedModel;
    if (recM && !heroUiState.factchatModel) heroUiState.factchatModel = recM;
  }
  heroUiState.galleryLoadedOnce = true;
}

function inferCurrentHeroTab(data) {
  const d = data || {};
  const ed = d.editorial_design || {};
  const heroImg = String((d.hero && d.hero.image) || '').trim();
  if (heroImg && ed.visual_mode === 'photo') {
    if (String(ed._hero_source || '') === 'ai_candidate' || heroImg.includes('ai-candidate') || heroImg.includes('factchat-hero') || heroImg.includes('imported-hero')) return 'ai-gen';
    if (String(ed.asset_id || '').startsWith('U_') || String(ed._hero_source || '') === 'user_upload') return 'upload';
    return 'gallery';
  }
  if (ed.artwork_mode === 'create_new' && heroImg.includes('ai-candidate')) return 'ai-gen';
  if (ed.folio || ed.visual_mode === 'illustration') return 'no-photo';
  return 'gallery';
}

function recommendCompatiblePhotoComposition(itemMeta, data) {
  const d = data || {};
  const speakers = Array.isArray(d.speakers) ? d.speakers : [];
  if (itemMeta && itemMeta.darkUpperSky && Array.isArray(itemMeta.preserveBox) && itemMeta.preserveBox[1] >= 0.65) {
    return { comp: 'split-panorama', reason: '하단 주요 피사체(관측 돔 등)가 잘리지 않도록 좌우 비대칭 분할 구도를 자동 제안했습니다.' };
  }
  if (itemMeta && itemMeta.darkUpperSky) {
    return { comp: 'threshold-nocturne', reason: '상단 밤하늘 암부에 명조 제목이 또렷이 읽히도록 야경 문턱 구도를 자동 제안했습니다.' };
  }
  if (speakers.length >= 8) {
    return { comp: 'split-panorama', reason: '다수 연사 행사에 맞춰 제목·일시와 사진의 균형을 잡는 분할 구도를 제안했습니다.' };
  }
  return { comp: 'band-architecture', reason: '제목 가독성과 사진의 수평 비례를 함께 살리는 수평 사진 띠 구도를 적용했습니다.' };
}

// 활자/도판 구도에서 사진으로 전환할 때 이전 활자 구도를 보관하고 호환 사진 구도를 즉시 적용한다.
export function applyPhotoToEventData(data, assetPath, itemMeta, pref, sourceKind = 'brochure_b8') {
  const keepTplStyle = String(data.web_style || '').startsWith('tpl-') ? data.web_style : 'editorial';
  data.web_style = keepTplStyle;
  if (!data.editorial_design || typeof data.editorial_design !== 'object') data.editorial_design = {};
  const eo = data.editorial_design;

  const wasPhoto = eo.visual_mode === 'photo' && Boolean(data.hero && data.hero.image);
  if (!wasPhoto) {
    eo._stashed_typographic_config = {
      web_style: data.web_style || 'editorial',
      composition: eo.composition || 'monograph-ledger',
      visual_mode: eo.visual_mode || 'typographic',
      artwork_mode: eo.artwork_mode || 'typographic',
      folio: eo.folio || '',
      title_font: eo.title_font || 'auto',
      accent: eo.accent || '',
      paper_tone: eo.paper_tone || '',
    };
  }

  delete eo.folio;
  delete eo.active_fallback;
  eo.visual_mode = 'photo';
  eo.require_photo_clearance = true;
  eo._hero_source = sourceKind;
  eo.asset_id = itemMeta.id || 'custom';
  eo.dark_upper_sky = Boolean(itemMeta.darkUpperSky);
  if (Array.isArray(itemMeta.preserveBox)) eo.preserve_box = itemMeta.preserveBox.slice();
  else delete eo.preserve_box;

  const validPhotoComps = new Set(PHOTO_COMPOSITIONS.map((x) => x[0]));
  const stashedPhotoComp = eo._stashed_photo_config && eo._stashed_photo_config.composition;
  if (validPhotoComps.has(eo.composition)) {
    // 현재 사진 호환 구도 유지 (단, 직전 사진 특성 전용 구도였으면 사진 특성에 맞게 추천 갱신 가능)
    if (!eo._user_locked_photo_comp) {
      const rec = recommendCompatiblePhotoComposition(itemMeta, data);
      eo.composition = rec.comp;
      eo._photo_comp_reason = rec.reason;
    }
  } else if (stashedPhotoComp && validPhotoComps.has(stashedPhotoComp) && eo._user_locked_photo_comp) {
    eo.composition = stashedPhotoComp;
  } else {
    const rec = recommendCompatiblePhotoComposition(itemMeta, data);
    eo.composition = rec.comp;
    eo._photo_comp_reason = rec.reason;
  }

  applyPrefToEditorialObj(eo, itemMeta, pref);

  if (!data.hero || typeof data.hero !== 'object') data.hero = {};
  data.hero.image = assetPath;
  data.hero.alt = {
    ko: pref.alt_ko || itemMeta.sceneKo || '행사 대표 이미지',
    en: pref.alt_en || itemMeta.sceneEn || itemMeta.sceneKo || 'Conference hero image',
  };
  if (sourceKind === 'brochure_b8') {
    data.hero.credit = {
      ko: `${itemMeta.sceneKo} (서울대학교 브로슈어 사진 · 공개 재게시 권리 확인 필요)`,
      en: `${itemMeta.sceneEn} (SNU brochure photo · public clearance required)`,
    };
  } else if (sourceKind === 'public_sample_p8') {
    data.hero.credit = {
      ko: itemMeta.creditKo || `${itemMeta.sceneKo} (${itemMeta.license || 'CC0'}, Wikimedia Commons)`,
      en: itemMeta.creditEn || `${itemMeta.sceneEn || itemMeta.sceneKo} (${itemMeta.license || 'CC0'}, Wikimedia Commons)`,
    };
  } else if (sourceKind === 'ai_candidate') {
    if (pref.credit_ko || pref.credit_en) {
      data.hero.credit = {
        ko: pref.credit_ko || pref.credit_en || '',
        en: pref.credit_en || pref.credit_ko || '',
      };
    } else if (pref.provider === 'external_import') {
      data.hero.credit = {
        ko: '외부에서 제작해 가져온 행사 대표 이미지',
        en: 'Imported custom conference artwork',
      };
    } else if (pref.provider === 'gemini_direct') {
      data.hero.credit = {
        ko: pref.isMock ? 'Google Gemini 직접 연동 모의 시안 ($0.00)' : `${pref.model || 'gemini-nano-banana-3'} 생성 원화 (SynthID 포함)`,
        en: pref.isMock ? 'Mock Gemini direct preview' : `Generated with ${pref.model || 'gemini-nano-banana-3'}`,
      };
    } else {
      data.hero.credit = {
        ko: pref.isMock ? '서울대 FactChat 규격 모의 시안 (0 cr)' : `서울대 FactChat 생성 원화 (${pref.model || 'FactChat'})`,
        en: pref.isMock ? 'Mock SNU FactChat composition preview' : `Generated via SNU FactChat (${pref.model || 'FactChat'})`,
      };
    }
  }

  if (!data.photo_rights || typeof data.photo_rights !== 'object') data.photo_rights = {};
  const approvedForEvent = sourceKind === 'public_sample_p8' ? true : Boolean(pref.event_web_approved);
  data.photo_rights[assetPath] = {
    source_bundle: sourceKind === 'brochure_b8'
      ? 'snu_brochure_2026'
      : (sourceKind === 'public_sample_p8' ? 'public_redistributable_8' : (sourceKind === 'ai_candidate' ? 'ai_generated_candidate' : 'custom_upload')),
    asset_id: itemMeta.id || 'custom',
    sha256: itemMeta.sha256 || '',
    purpose: 'hero',
    allowed_media: approvedForEvent ? ['local_preview', 'web_public'] : ['local_preview'],
    modifiable: true,
    credit: data.hero.credit || { ko: '', en: '' },
    evidence: approvedForEvent
      ? '운영자가 이 행사 홈페이지 공개 사용 권한을 확인함 (갤러리 원본 2차 재배포는 별도이며 허용하지 않음)'
      : '권리 검토 대기(review_pending) — 편집 시안에서만 확인하며 공개본·배포용 ZIP에서는 활자 표지로 자동 전환됨',
    status: approvedForEvent ? 'approved' : 'review_pending',
  };
}

export function applyPrefToEditorialObj(eo, itemMeta, pref) {
  eo.title_align = pref.title_align || 'left';
  eo.photo_fit = pref.photo_fit || 'cover';
  eo.photo_brightness = typeof pref.photo_brightness === 'number' ? pref.photo_brightness : 1.0;
  eo.photo_contrast = typeof pref.photo_contrast === 'number' ? pref.photo_contrast : 1.0;
  eo.contrast_scrim = typeof pref.contrast_scrim === 'number' ? pref.contrast_scrim : 0.0;
  eo.desktop_crop = Array.isArray(pref.desktop_crop) ? pref.desktop_crop.slice() : [0.0, 0.14, 1.0, 0.90];
  eo.mobile_crop = Array.isArray(pref.mobile_crop) ? pref.mobile_crop.slice() : [0.08, 0.16, 0.88, 0.92];
  eo.focal_point = Array.isArray(pref.focal_point) ? pref.focal_point.slice() : [0.5, 0.5];
  eo.mobile_focal_point = Array.isArray(pref.mobile_focal_point) ? pref.mobile_focal_point.slice() : eo.focal_point.slice();
  if (itemMeta && itemMeta.width && itemMeta.height) {
    eo.photo_aspect = `${itemMeta.width} / ${itemMeta.height}`;
  }
  if (!eo._photo_prefs_by_id || typeof eo._photo_prefs_by_id !== 'object') eo._photo_prefs_by_id = {};
  if (itemMeta && itemMeta.id) {
    eo._photo_prefs_by_id[itemMeta.id] = Object.assign({}, pref);
  }
}

// 사진 선택 해제 시 갤러리 원본은 유지한 채 직전 활자/Folio/도판 구도를 복원한다.
export function clearPhotoFromEventAndRestoreTypographic(data) {
  if (!data.editorial_design || typeof data.editorial_design !== 'object') data.editorial_design = {};
  const eo = data.editorial_design;
  if (data.hero && data.hero.image) {
    eo._stashed_photo_config = {
      hero_image: data.hero.image,
      asset_id: eo.asset_id || '',
      composition: eo.composition || 'band-architecture',
      hero_source: eo._hero_source || '',
    };
    data.hero.image = '';
  }
  delete eo.asset_id;
  delete eo._hero_source;
  delete eo.preserve_box;
  delete eo.dark_upper_sky;

  const snap = eo._stashed_typographic_config;
  if (snap && typeof snap === 'object') {
    data.web_style = String(data.web_style || '').startsWith('tpl-') ? data.web_style : (snap.web_style || 'editorial');
    if (snap.folio) {
      eo.folio = snap.folio;
      eo.composition = 'monograph-ledger';
      eo.visual_mode = 'typographic';
      eo.artwork_mode = 'typographic';
      eo.title_font = 'sans';
      if (snap.accent) eo.accent = snap.accent;
    } else {
      delete eo.folio;
      eo.composition = (snap.composition && !PHOTO_COMPOSITIONS.some((p) => p[0] === snap.composition))
        ? snap.composition
        : 'monograph-ledger';
      eo.visual_mode = snap.visual_mode === 'illustration' ? 'illustration' : 'typographic';
      eo.artwork_mode = snap.artwork_mode === 'approved_original' ? 'approved_original' : 'typographic';
      if (snap.title_font) eo.title_font = snap.title_font;
      if (snap.accent) eo.accent = snap.accent; else delete eo.accent;
      if (snap.paper_tone) eo.paper_tone = snap.paper_tone;
    }
  } else {
    if (!String(data.web_style || '').startsWith('tpl-')) data.web_style = 'editorial';
    delete eo.folio;
    eo.composition = 'monograph-ledger';
    eo.visual_mode = 'typographic';
    eo.artwork_mode = 'typographic';
  }
}

function openZoomInspectionDialog(itemMeta, fullUrl, pref) {
  let dlg = document.getElementById('hero-zoom-dialog');
  if (dlg) dlg.remove();
  const deskFocal = `${((pref?.focal_point?.[0] ?? 0.5) * 100).toFixed(1)}% ${((pref?.focal_point?.[1] ?? 0.5) * 100).toFixed(1)}%`;
  const mobFocal = `${((pref?.mobile_focal_point?.[0] ?? 0.5) * 100).toFixed(1)}% ${((pref?.mobile_focal_point?.[1] ?? 0.5) * 100).toFixed(1)}%`;

  dlg = h('dialog', { id: 'hero-zoom-dialog', class: 'hero-zoom-dialog', 'aria-label': '원화 100% 확대 및 모바일 크롭 검수' }, [
    h('div', { class: 'hero-zoom-head' }, [
      h('div', {}, [
        h('b', { text: `${itemMeta.id} · ${itemMeta.sceneKo || itemMeta.filename}` }),
        h('span', { class: 'f-help', style: 'margin-left:10px', text: `${itemMeta.width || 1280}×${itemMeta.height || 720}px · 권리: ${pref?.event_web_approved ? '이 행사 사용 승인' : '검토 대기 (review_pending)'}` }),
      ]),
      h('button', { type: 'button', class: 'btn-sm ghost', text: '닫기 (Esc)', onclick: () => dlg.close() }),
    ]),
    h('div', { class: 'hero-zoom-grid' }, [
      h('div', { class: 'hero-zoom-pane' }, [
        h('div', { class: 'hero-zoom-label', text: '원본 100% 세부 검수 (스크롤하여 손·윤곽·가짜 글자·로고 잘림 확인)' }),
        h('div', { class: 'hero-zoom-scroll' }, [
          h('img', { src: fullUrl, alt: itemMeta.sceneKo || '', style: 'max-width:none;display:block' }),
        ]),
      ]),
      h('div', { class: 'hero-zoom-pane is-mobile-crop' }, [
        h('div', { class: 'hero-zoom-label', text: `휴대폰(390px) 표지 크롭 비교 (초점 ${mobFocal})` }),
        h('div', { class: 'hero-zoom-mobile-box' }, [
          h('img', { src: fullUrl, alt: itemMeta.sceneKo || '', style: `width:100%;height:100%;object-fit:cover;object-position:${mobFocal}` }),
        ]),
        h('div', { class: 'hero-zoom-label', style: 'margin-top:10px', text: `PC 가로 띠 크롭 비교 (초점 ${deskFocal})` }),
        h('div', { class: 'hero-zoom-pc-box' }, [
          h('img', { src: fullUrl, alt: itemMeta.sceneKo || '', style: `width:100%;height:100%;object-fit:cover;object-position:${deskFocal}` }),
        ]),
        itemMeta.preserveNoteKo ? h('p', { class: 'f-help', style: 'margin:8px 0 0', text: `보호 기준: ${itemMeta.preserveNoteKo}` }) : null,
      ]),
    ]),
  ]);
  document.body.appendChild(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', 'open');
}

export function renderHeroMediaSelectorPanel(hooks) {
  const {
    getState,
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
    onOpenFactchatReadiness,
  } = hooks;

  const st = getState();
  const d = st.data || {};
  const ed = d.editorial_design || {};
  if (!heroUiState.activeTab) {
    heroUiState.activeTab = inferCurrentHeroTab(d);
  }

  const root = h('section', { class: 'hero-studio-panel', id: 'hero-studio-panel', 'aria-label': '대표 이미지 및 표지 선택기' });

  // 아직 IndexedDB 목록을 안 읽었으면 비동기 로드 후 현재 패널만 갱신
  if (!heroUiState.galleryLoadedOnce) {
    refreshGalleryRuntimeState().then(() => {
      if (document.getElementById('hero-studio-panel')) renderTab();
    });
  }

  const curHeroImg = String((d.hero && d.hero.image) || '').trim();
  const curAssetId = String(ed.asset_id || '').trim();
  const isPhotoActive = ed.visual_mode === 'photo' && Boolean(curHeroImg);

  const commitChange = (immediate = true) => {
    st.lastZipAudit = null;
    ++st.changeSeq;
    saveNow();
    syncCheckpointToolbar();
    renderNav();
    renderTab();
    refreshPreview({ immediate });
    refreshCheck();
  };

  // 상단 제목 + 현재 상태 요약 + 사진 해제 버튼
  const statusBadgeText = isPhotoActive
    ? `사진 적용 중 (${curAssetId || curHeroImg.split('/').pop()})`
    : (ed.folio ? `Folio 그래픽 (${ed.folio})` : (ed.visual_mode === 'illustration' ? '주제별 학술 도판' : '순수 활자 표지'));

  const userUploadCount = heroUiState.galleryItems.filter((x) => x.source === 'user_upload').length;
  const quickUploadInput = h('input', {
    type: 'file',
    id: 'input-always-user-photo-upload',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.heic,.heif',
    class: 'hidden-file',
    onchange: async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (!f) return;
      try {
        const { item, lowResWarn } = await GS.importUserPhotoFile(f);
        await refreshGalleryRuntimeState();
        heroUiState.activeTab = 'upload';
        await selectGalleryOrUploadPhoto(item, 'user_upload');
        toast(lowResWarn
          ? `내 사진을 올리고 오른쪽 표지에 바로 적용했습니다. (${lowResWarn})`
          : `내 사진(${item.originalLabel})을 보관함에 저장하고 오른쪽 표지에 바로 적용했습니다.`);
      } catch (err) {
        toast(err.message, 'bad');
      }
    },
  });

  const primaryMode = heroUiState.activeTab === 'ai-gen'
    ? 'ai'
    : ((heroUiState.activeTab === 'no-photo' || (!isPhotoActive && (ed.visual_mode === 'typographic' || ed.folio))) ? 'none' : 'photo');

  root.appendChild(h('div', { class: 'hero-studio-head' }, [
    h('div', {}, [
      h('h3', { class: 'wiz-question-heading', text: '어떤 이미지를 쓰시겠어요?' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '고른 방식에 필요한 기능만 펼쳐지며 이미지 방식에 맞는 디자인이 자동 추천됩니다.' }),
    ]),
    h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
      h('span', { class: 'badge ok', text: statusBadgeText }),
      isPhotoActive ? h('button', {
        type: 'button',
        class: 'mini',
        id: 'btn-clear-hero-photo',
        text: '이미지 빼기',
        onclick: () => {
          pushDesignUndo('대표 사진 선택 해제');
          ++heroUiState.selectToken;
          clearPhotoFromEventAndRestoreTypographic(st.data);
          heroUiState.activeTab = 'no-photo';
          if (hooks.onAutoRecommendDesignForImageMode) hooks.onAutoRecommendDesignForImageMode('none');
          commitChange(true);
          toast('이미지를 빼고 활자 중심 표지로 전환했습니다(보관된 사진은 유지됨).');
        },
      }) : null,
    ]),
  ]));

  // §4 제작 3 필수: 사진 사용 / AI로 그림 만들기 / 이미지 없이 시작 3가지만 먼저 제시
  const threeModesGrid = h('div', { class: 'hero-three-modes-grid', role: 'tablist', 'aria-label': '대표 이미지 방식 3가지 선택' }, [
    h('button', {
      type: 'button',
      role: 'tab',
      id: 'btn-hero-mode-photo',
      class: 'hero-mode-card' + (primaryMode === 'photo' ? ' is-active' : ''),
      'aria-selected': primaryMode === 'photo' ? 'true' : 'false',
      onclick: async () => {
        heroUiState.activeTab = 'gallery';
        if (hooks.onAutoRecommendDesignForImageMode) hooks.onAutoRecommendDesignForImageMode('photo');
        if (!isPhotoActive) {
          const avail = heroUiState.galleryItems.find((x) => x.source === 'public_sample_p8') || heroUiState.galleryItems[0];
          if (avail) {
            await selectGalleryOrUploadPhoto(avail, avail.source || 'public_sample_p8');
            return;
          }
        }
        commitChange(true);
      },
    }, [
      h('b', { text: '사진 사용' }),
      h('span', { text: '샘플 8장 · 내 사진 갤러리 · 직접 올리기' }),
    ]),
    h('button', {
      type: 'button',
      role: 'tab',
      id: 'btn-hero-mode-ai',
      class: 'hero-mode-card' + (primaryMode === 'ai' ? ' is-active' : ''),
      'aria-selected': primaryMode === 'ai' ? 'true' : 'false',
      onclick: () => {
        heroUiState.activeTab = 'ai-gen';
        if (hooks.onAutoRecommendDesignForImageMode) hooks.onAutoRecommendDesignForImageMode('ai');
        renderTab();
      },
    }, [
      h('b', { text: 'AI로 그림 만들기' }),
      h('span', { text: '주제 한 줄 · 구도 제안 · FactChat 연결 생성' }),
    ]),
    h('button', {
      type: 'button',
      role: 'tab',
      id: 'btn-hero-mode-none',
      class: 'hero-mode-card' + (primaryMode === 'none' ? ' is-active' : ''),
      'aria-selected': primaryMode === 'none' ? 'true' : 'false',
      onclick: () => {
        pushDesignUndo('이미지 없이 시작 전환');
        ++heroUiState.selectToken;
        clearPhotoFromEventAndRestoreTypographic(st.data);
        st.data.web_style = 'editorial';
        if (!st.data.editorial_design) st.data.editorial_design = {};
        delete st.data.editorial_design.folio;
        st.data.editorial_design.visual_mode = 'typographic';
        st.data.editorial_design.artwork_mode = 'typographic';
        st.data.editorial_design.composition = 'monograph-ledger';
        heroUiState.activeTab = 'no-photo';
        if (hooks.onAutoRecommendDesignForImageMode) hooks.onAutoRecommendDesignForImageMode('none');
        commitChange(true);
        toast('빈 사진 영역 없이 제목·일정·장소가 재배치되는 활자 중심 표지로 전환했습니다.');
      },
    }, [
      h('b', { text: '이미지 없이 시작' }),
      h('span', { text: '활자 중심 · 선택형 픽토그램 조판' }),
    ]),
  ]);
  root.appendChild(threeModesGrid);

  // '사진 사용'일 때만 사진 하위 탭(샘플 8장 / 내 사진 / 직접 올리기)을 펼친다 (§4 제작 3: 고른 방식에 필요한 기능만 펼침)
  if (primaryMode === 'photo') {
    if (!['gallery', 'upload'].includes(heroUiState.activeTab)) heroUiState.activeTab = 'gallery';
    const tabs = [
      ['gallery', '샘플 사진 8장'],
      ['upload', userUploadCount > 0 ? `내 사진 갤러리 (${userUploadCount})` : '내 사진 갤러리'],
    ];
    const topControlsRow = h('div', { class: 'hero-top-controls-row', style: 'margin-top:10px' }, [
      h('div', { class: 'hero-tab-bar', role: 'tablist', 'aria-label': '사진 보관함 선택' },
        tabs.map(([tid, tlabel], idx) =>
          h('button', {
            type: 'button',
            role: 'tab',
            id: `hero-tab-${tid}`,
            class: 'hero-tab-btn' + (heroUiState.activeTab === tid ? ' is-active' : ''),
            'aria-selected': heroUiState.activeTab === tid ? 'true' : 'false',
            onclick: () => { heroUiState.activeTab = tid; renderTab(); },
            onkeydown: (ev) => {
              if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
                ev.preventDefault();
                const nextIdx = (idx + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
                heroUiState.activeTab = tabs[nextIdx][0];
                renderTab();
                document.getElementById(`hero-tab-${tabs[nextIdx][0]}`)?.focus();
              }
            },
          }, [h('span', { text: tlabel })])
        )
      ),
      h('div', { class: 'hero-quick-actions' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-always-upload-my-photo',
          text: '+ 직접 올리기',
          onclick: () => quickUploadInput.click(),
        }),
        quickUploadInput,
      ]),
    ]);
    root.appendChild(topControlsRow);
  } else {
    root.appendChild(quickUploadInput);
  }

  // 사진 선택 공통 실행 함수 (역순 지연 응답 레이스 방어 포함)
  const selectGalleryOrUploadPhoto = async (itemMeta, sourceKind = 'brochure_b8') => {
    const myToken = ++heroUiState.selectToken;
    const tStart = performance.now();
    const artificialMs = Number(heroUiState.artificialDelayByPhotoId[itemMeta.id] || 0);
    if (artificialMs > 0) {
      await new Promise((r) => setTimeout(r, artificialMs));
    }
    if (myToken !== heroUiState.selectToken) return; // 더 최근 클릭이 이미 발생함 -> 늦은 응답 즉시 폐기!

    const fullRec = await GS.getGalleryFullRecord(itemMeta.id);
    if (myToken !== heroUiState.selectToken) return;
    if (!fullRec || !fullRec.bytes) {
      toast(`${itemMeta.id} 원본 데이터를 찾을 수 없습니다. ZIP을 다시 가져와 주세요.`, 'bad');
      return;
    }

    const savedPref = (ed._photo_prefs_by_id && ed._photo_prefs_by_id[itemMeta.id])
      ? Object.assign(await GS.getPhotoPref(itemMeta.id), ed._photo_prefs_by_id[itemMeta.id])
      : await GS.getPhotoPref(itemMeta.id);
    if (myToken !== heroUiState.selectToken) return;

    const ext = (fullRec.mime === 'image/jpeg') ? 'jpg' : (fullRec.mime === 'image/png' ? 'png' : 'webp');
    const assetPath = `assets/hero-${itemMeta.id.toLowerCase()}.${ext}`;

    // 이미 사진 표지가 오른쪽 iframe에 떠 있고 구도가 유지되는 경우, 파이썬 재빌드를 기다리지 않고 즉시(<25ms) 실제 사진을 교체!
    let fastVisualMs = null;
    try {
      const pFrame = document.getElementById('preview-frame');
      const wasSameCompPhoto = isPhotoActive && Boolean(ed._user_locked_photo_comp) && Boolean(st.iframeObserved && st.iframeObserved.hasCoverImg);
      if (wasSameCompPhoto && st.previewBuildMode !== 'public' && pFrame && pFrame.contentWindow) {
        const fastBlobUrl = await GS.getGalleryFastDataUrl(itemMeta.id);
        if (myToken !== heroUiState.selectToken) return;
        if (fastBlobUrl) {
          const fp = savedPref.focal_point || [0.5, 0.5];
          const focalCss = `${(fp[0] * 100).toFixed(1)}% ${(fp[1] * 100).toFixed(1)}%`;
          const capKo = sourceKind === 'public_sample_p8'
            ? (fullRec.creditKo || fullRec.sceneKo || '')
            : (sourceKind === 'brochure_b8' ? `${fullRec.sceneKo} (시안 전용)` : (fullRec.sceneKo || ''));
          pFrame.contentWindow.postMessage({
            type: 'conf-preview-fast-photo',
            photoUrl: fastBlobUrl,
            photoId: itemMeta.id,
            token: myToken,
            alt: fullRec.sceneKo || '',
            caption: capKo,
            focalCss,
          }, '*');
          fastVisualMs = Math.round(performance.now() - tStart);
          if (Array.isArray(st.lastPerfLog)) {
            st.lastPerfLog.push({
              kind: 'cached-photo-fast-swap',
              photoId: itemMeta.id,
              visualSwapMs: fastVisualMs,
            });
          }
        }
      }
    } catch (e) { /* continue to full sync */ }

    pushDesignUndo(`대표 사진 선택 (${itemMeta.id})`);
    await E.putAsset(assetPath, fullRec.bytes, fullRec.mime || 'image/webp', fullRec.filename);
    if (myToken !== heroUiState.selectToken) return;

    applyPhotoToEventData(st.data, assetPath, fullRec, savedPref, sourceKind);
    st.lastZipAudit = null;
    ++st.changeSeq;
    saveNow();
    syncCheckpointToolbar();
    renderNav();
    renderTab();
    refreshPreview({ immediate: true, tStart, tBtn: fastVisualMs != null ? fastVisualMs : Math.round(performance.now() - tStart), fastVisualMs });
    refreshCheck();
  };

  // 자동화 E2E(7x4=28 조합 및 8장 역순 지연 레이스) 호출용 훅
  if (typeof window !== 'undefined') {
    window.__confStudioHeroActions = {
      selectPhotoById: async (id) => {
        const it = heroUiState.galleryItems.find((x) => x.id === id);
        if (!it) throw new Error('Photo not in gallery: ' + id);
        return await selectGalleryOrUploadPhoto(it, it.source || 'brochure_b8');
      },
    };
  }

  // =========================================================================
  // 탭 1: 사진 갤러리 (브로슈어 8장 일괄 등록 · 영구 보관 · 키보드 탐색)
  // =========================================================================
  if (heroUiState.activeTab === 'gallery') {
    const brochureItems = heroUiState.galleryItems.filter((x) => x.source === 'brochure_b8');
    const publicSampleItems = heroUiState.galleryItems.filter((x) => x.source === 'public_sample_p8');
    const effectiveBundle = heroUiState.sampleBundleTab === 'public_sample_p8'
      ? (publicSampleItems.length ? 'public_sample_p8' : 'brochure_b8')
      : (heroUiState.sampleBundleTab === 'brochure_b8'
        ? (brochureItems.length ? 'brochure_b8' : 'public_sample_p8')
        : (brochureItems.length === 8 ? 'brochure_b8' : (publicSampleItems.length ? 'public_sample_p8' : 'brochure_b8')));
    const displayedSampleItems = effectiveBundle === 'public_sample_p8' ? publicSampleItems : brochureItems;
    const zipInput = h('input', {
      type: 'file',
      accept: '.zip,application/zip',
      class: 'hidden-file',
      id: 'input-gallery-zip',
      onchange: async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (!f) return;
        try {
          toast('브로슈어 8장 ZIP 무결성(SHA-256) 및 경량 썸네일을 준비하고 있습니다…');
          const report = await GS.connectCustomLocalGalleryZipFile(f, readinessUiState.sessionToken);
          heroUiState.lastImportReport = report;
          await refreshGalleryRuntimeState();
          renderTab();
          toast(report.ok
            ? `브로슈어 사진 ${report.importedCount}/8장을 갤러리에 영구 등록했습니다.`
            : `갤러리 등록 결과: ${report.importedCount}/8장 성공 (누락 ${report.missing.length} · 불일치 ${report.hashMismatches.length})`,
            report.ok ? 'ok' : 'bad');
        } catch (err) {
          toast('갤러리 ZIP 가져오기 실패: ' + err.message, 'bad');
        }
        ev.target.value = '';
      },
    });

    const backupInput = h('input', {
      type: 'file',
      accept: '.json,application/json',
      class: 'hidden-file',
      onchange: async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (!f) return;
        try {
          const n = await GS.importGallerySettingsBackupJson(await f.text());
          await refreshGalleryRuntimeState();
          renderTab();
          toast(`사진별 초점·크롭·정렬 설정 ${n}건을 복원했습니다.`);
        } catch (err) {
          toast('백업 복원 실패: ' + err.message, 'bad');
        }
        ev.target.value = '';
      },
    });

    const selectedIsUnapprovedBrochure = isPhotoActive && ed._hero_source === 'brochure_b8' && !((ed._photo_prefs_by_id && ed._photo_prefs_by_id[curAssetId] && ed._photo_prefs_by_id[curAssetId].event_web_approved));
    if (selectedIsUnapprovedBrochure) {
      root.appendChild(h('div', { class: 'hero-sian-notice', id: 'hero-sian-only-notice' }, [
        h('span', { class: 'hero-sian-tag', text: '시안 전용 사진' }),
        h('span', { text: '오른쪽 편집 시안에는 바로 표시되며, 공개 재배포 허락 전이므로 공개본·배포용 ZIP에서는 깔끔한 활자 표지로 자동 전환됩니다. 바로 공개할 사진이 필요하면 [기본 샘플 8장(공개 허용)]이나 [+ 내 사진 올리기]를 선택하세요.' }),
      ]));
    }

    const bundleHeader = h('div', { class: 'hero-bundle-strip' }, [
      h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
        brochureItems.length > 0 ? h('button', {
          type: 'button',
          class: 'mini' + (effectiveBundle === 'brochure_b8' ? ' is-on' : ''),
          id: 'btn-sample-bundle-b8',
          text: `캠퍼스 브로슈어 8장 (시안 전용)`,
          onclick: () => { heroUiState.sampleBundleTab = 'brochure_b8'; renderTab(); },
        }) : null,
        publicSampleItems.length > 0 ? h('button', {
          type: 'button',
          class: 'mini' + (effectiveBundle === 'public_sample_p8' ? ' is-on' : ''),
          id: 'btn-sample-bundle-p8',
          text: `기본 샘플 8장 (공개 배포 허용)`,
          onclick: () => { heroUiState.sampleBundleTab = 'public_sample_p8'; renderTab(); },
        }) : null,
      ]),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
        heroUiState.serverInfo.localGalleryAvailable ? h('button', {
          type: 'button',
          class: 'mini',
          id: 'btn-import-local-gallery',
          text: brochureItems.length === 8 ? '샘플 8장 재검증' : '샘플 8장 불러오기',
          onclick: async () => {
            try {
              const report = await GS.importFromLocalServerGallery();
              heroUiState.lastImportReport = report;
              heroUiState.sampleBundleTab = 'brochure_b8';
              await refreshGalleryRuntimeState();
              renderTab();
              toast(`샘플 사진 ${report.importedCount}/8장을 불러왔습니다.`);
            } catch (err) {
              toast(err.message, 'bad');
            }
          },
        }) : null,
        brochureItems.length < 8 ? h('button', {
          type: 'button',
          class: 'mini',
          id: 'btn-pick-gallery-zip',
          text: '샘플 8장 ZIP 불러오기',
          onclick: () => zipInput.click(),
        }) : h('button', {
          type: 'button',
          class: 'mini',
          id: 'btn-pick-gallery-zip',
          style: 'opacity:0.75',
          text: '다른 샘플 ZIP 선택',
          onclick: () => zipInput.click(),
        }),
        zipInput,
        backupInput,
      ]),
    ]);
    root.appendChild(bundleHeader);

    if (displayedSampleItems.length === 0) {
      root.appendChild(h('div', { class: 'hero-empty-gallery' }, [
        h('p', { style: 'margin:0 0 6px;font-weight:600', text: '샘플 사진 8장을 준비하고 있습니다…' }),
        h('p', { class: 'f-help', style: 'margin:0', text: '잠시만 기다리거나 위 [샘플 8장 ZIP 불러오기]로 conference-site_Gallery_B_8.zip 을 선택해 주세요.' }),
      ]));
    } else {
      // PC 4열 2행 우선, 좁은 화면 2열 그리드 (§7.1)
      const grid = h('div', { class: 'hero-gallery-grid is-4x2', role: 'listbox', 'aria-label': '샘플 사진 8장 목록' });
      displayedSampleItems.forEach((item, idx) => {
        const isSelected = isPhotoActive && curAssetId === item.id;
        const imgEl = h('img', { alt: item.sceneKo, loading: 'lazy', decoding: 'async', width: 320, height: 200 });
        GS.getGalleryThumbUrl(item.id).then((u) => { if (u) imgEl.src = u; });

        const isPublicBundle = item.source === 'public_sample_p8';
        const savedPref = (ed._photo_prefs_by_id && ed._photo_prefs_by_id[item.id]) || null;
        const isApproved = isPublicBundle || Boolean(savedPref && savedPref.event_web_approved);
        const badgeLabel = isPublicBundle ? `기본 샘플 · ${item.license || 'CC0'}` : (isApproved ? '공개 승인됨' : '시안 전용');

        const card = h('div', {
          class: 'hero-photo-card is-compact' + (isSelected ? ' is-selected' : ''),
          role: 'option',
          tabindex: '0',
          'aria-selected': isSelected ? 'true' : 'false',
          'data-photo-id': item.id,
          onclick: () => selectGalleryOrUploadPhoto(item, item.source || 'brochure_b8'),
          onkeydown: (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              selectGalleryOrUploadPhoto(item, item.source || 'brochure_b8');
            } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown' || ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
              ev.preventDefault();
              const cards = Array.from(grid.querySelectorAll('.hero-photo-card'));
              const dir = (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') ? 1 : -1;
              const next = cards[(idx + dir + cards.length) % cards.length];
              if (next) next.focus();
            }
          },
        }, [
          h('div', { class: 'hero-photo-thumb' }, [
            imgEl,
            h('span', { class: 'hero-photo-id', text: badgeLabel }),
            isSelected ? h('span', { class: 'hero-photo-check', text: '✓ 적용됨' }) : null,
          ]),
          h('div', { class: 'hero-photo-body' }, [
            h('div', { class: 'hero-photo-title-row' }, [
              h('b', { class: 'hero-photo-title', text: item.sceneKo }),
              h('button', {
                type: 'button',
                class: 'hero-zoom-mini-btn',
                title: '원본 확대 및 모바일 구도 보기',
                text: '확대',
                onclick: async (ev) => {
                  ev.stopPropagation();
                  const fullUrl = await GS.getGalleryFullBlobUrl(item.id);
                  const pref = await GS.getPhotoPref(item.id);
                  openZoomInspectionDialog(item, fullUrl, pref);
                },
              }),
            ]),
            isPublicBundle ? h('div', { class: 'hero-photo-meta', text: `${item.author || 'Wikimedia Commons'} (${item.license})` }) : null,
          ]),
        ]);
        grid.appendChild(card);
      });
      root.appendChild(grid);
    }
  }

  // =========================================================================
  // 탭 2: 내 사진 올리기 (파일 선택·끌어놓기·HEIC 변환 안내·EXIF 제거·원본 삭제 분리)
  // =========================================================================
  if (heroUiState.activeTab === 'upload') {
    if (heroUiState.saveToMyPhotosDefault === undefined) heroUiState.saveToMyPhotosDefault = true;
    const userUploads = heroUiState.galleryItems.filter((x) => x.source === 'user_upload');
    const uploadMsgBox = h('div', { class: 'hero-upload-feedback', hidden: true });
    const myZipRestoreInput = h('input', {
      type: 'file', id: 'input-restore-my-photos-zip', accept: '.zip,application/zip', class: 'hidden-file',
      onchange: async (ev) => {
        const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f) return;
        try {
          const res = await GS.importMyPhotosPrivateBackupZip(new Uint8Array(await f.arrayBuffer()));
          await refreshGalleryRuntimeState(); renderTab();
          toast(`내 사진 백업 ZIP에서 사진 ${res.restoredCount}장을 복원했습니다.`);
        } catch (err) { toast(err.message, 'bad'); }
      },
    });
    root.appendChild(h('div', { class: 'my-photos-mode-bar' }, [
      h('label', { class: 'starter-mod-chip', style: 'cursor:pointer' }, [
        h('input', {
          type: 'checkbox', id: 'chk-save-to-my-photos',
          checked: heroUiState.saveToMyPhotosDefault ? 'checked' : null,
          onchange: (ev) => { heroUiState.saveToMyPhotosDefault = Boolean(ev.target.checked); renderTab(); },
        }),
        h('span', { text: heroUiState.saveToMyPhotosDefault ? '내 사진에 보관 (이 브라우저의 다른 행사에서도 재사용)' : '이 행사에서만 사용 (보관함에 남기지 않음)' }),
      ]),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button', class: 'mini', id: 'btn-export-my-photos-zip', text: '내 사진 백업 (사진 포함 비공개 ZIP)',
          onclick: async () => {
            const { zipBytes, photoCount } = await GS.exportMyPhotosPrivateBackupZip();
            if (!photoCount) return toast('보관된 내 사진이 아직 없습니다.', 'bad');
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([zipBytes], { type: 'application/zip' }));
            a.download = 'my-photos-private-backup.zip'; a.click();
            toast(`내 사진 ${photoCount}장(원본 파일+목록+설정)을 비공개 ZIP으로 내려받았습니다.`);
          },
        }),
        h('button', { type: 'button', class: 'mini', id: 'btn-import-my-photos-zip', text: '내 사진 백업 복원 (ZIP)', onclick: () => myZipRestoreInput.click() }),
        myZipRestoreInput,
      ]),
    ]));

    const handleUploadFiles = async (fileList) => {
      const f = fileList && fileList[0];
      if (!f) return;
      uploadMsgBox.hidden = true;
      try {
        const { item, lowResWarn } = await GS.importUserPhotoFile(f);
        await refreshGalleryRuntimeState();
        await selectGalleryOrUploadPhoto(item, 'user_upload');
        if (lowResWarn) {
          toast(`사진을 적용했습니다 (EXIF 제거 완료). 참고: ${lowResWarn}`);
        } else {
          toast(`내 사진(${item.originalLabel})의 EXIF 위치 정보를 제거하고 홈페이지 표지에 합성했습니다.`);
        }
      } catch (err) {
        uploadMsgBox.hidden = false;
        uploadMsgBox.className = 'hero-upload-feedback is-error';
        uploadMsgBox.textContent = err.message;
        toast(err.code === 'UNSUPPORTED_HEIC' ? 'HEIC 변환 방법을 안내 상자에서 확인해 주세요.' : err.message, 'bad');
      }
    };

    const fileInput = h('input', {
      type: 'file',
      id: 'input-user-photo-upload',
      accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp,.heic,.heif',
      class: 'hidden-file',
      onchange: (ev) => { handleUploadFiles(ev.target.files); ev.target.value = ''; },
    });

    const dropZone = h('div', {
      class: 'hero-dropzone',
      tabindex: '0',
      role: 'button',
      'aria-label': '내 사진 파일 선택 또는 끌어놓기 (JPEG, PNG, WebP)',
      onclick: () => fileInput.click(),
      onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fileInput.click(); } },
      ondragover: (ev) => { ev.preventDefault(); dropZone.classList.add('is-dragover'); },
      ondragleave: () => dropZone.classList.remove('is-dragover'),
      ondrop: (ev) => {
        ev.preventDefault();
        dropZone.classList.remove('is-dragover');
        handleUploadFiles(ev.dataTransfer && ev.dataTransfer.files);
      },
    }, [
      h('b', { text: '여기에 사진을 끌어놓거나 눌러서 선택하세요 (JPEG · PNG · WebP)' }),
      h('span', { class: 'f-help', text: '업로드 즉시 GPS 위치·카메라 EXIF 메타데이터를 제거한 깨끗한 웹 파생본을 만듭니다. 아이폰 HEIC 사진은 JPEG/WebP 변환 방법을 자동 안내하며, 실패해도 현재 오른쪽 미리보기 화면은 유지됩니다.' }),
      fileInput,
    ]);
    root.appendChild(dropZone);
    root.appendChild(uploadMsgBox);

    if (userUploads.length > 0) {
      const listWrap = h('div', { class: 'hero-gallery-grid', style: 'margin-top:10px' });
      userUploads.forEach((item) => {
        const isSelected = isPhotoActive && curAssetId === item.id;
        const imgEl = h('img', { alt: item.sceneKo, loading: 'lazy' });
        GS.getGalleryThumbUrl(item.id).then((u) => { if (u) imgEl.src = u; });

        listWrap.appendChild(h('div', { class: 'hero-photo-card' + (isSelected ? ' is-selected' : '') }, [
          h('div', { class: 'hero-photo-thumb', onclick: () => selectGalleryOrUploadPhoto(item, 'user_upload') }, [
            imgEl,
            h('span', { class: 'hero-photo-id', text: '내 사진 · EXIF 제거됨' }),
            isSelected ? h('span', { class: 'hero-photo-check', text: '✓ 적용 중' }) : null,
          ]),
          h('div', { class: 'hero-photo-body' }, [
            h('b', { class: 'hero-photo-title', text: item.originalLabel || item.sceneKo }),
            h('div', { class: 'hero-photo-meta', text: `${item.width}×${item.height}px` }),
            h('div', { class: 'hero-photo-actions', style: 'gap:4px;flex-wrap:wrap' }, [
              h('button', {
                type: 'button',
                class: 'mini',
                text: isSelected ? '이 행사에서 빼기' : '이 행사에 적용',
                onclick: () => {
                  if (isSelected) {
                    pushDesignUndo('내 사진 행사 제외');
                    clearPhotoFromEventAndRestoreTypographic(st.data);
                    commitChange(true);
                    toast('현재 행사 표지에서만 제외했습니다. 내 사진 보관함에는 그대로 남아 있습니다.');
                  } else {
                    selectGalleryOrUploadPhoto(item, 'user_upload');
                  }
                },
              }),
              h('button', {
                type: 'button',
                class: 'mini',
                text: '확대 검수',
                onclick: async () => {
                  const fullUrl = await GS.getGalleryFullBlobUrl(item.id);
                  const pref = await GS.getPhotoPref(item.id);
                  openZoomInspectionDialog(item, fullUrl, pref);
                },
              }),
              h('button', {
                type: 'button',
                class: 'mini',
                style: 'color:#b91c1c',
                text: '내 사진에서 삭제',
                onclick: async () => {
                  if (isSelected) {
                    clearPhotoFromEventAndRestoreTypographic(st.data);
                  }
                  await GS.deleteGalleryItemPermanently(item.id);
                  await refreshGalleryRuntimeState();
                  commitChange(true);
                  toast('보관함에서 해당 업로드 사진을 영구 삭제했습니다.');
                },
              }),
            ]),
          ]),
        ]));
      });
      root.appendChild(listWrap);
    }
  }

  // =========================================================================
  // 탭 3: 사진 없이 (주제별 대표 도판 · Folio 3종 · 순수 활자 + 독립 세션 픽토그램)
  // =========================================================================
  if (heroUiState.activeTab === 'no-photo') {
    const activeFolio = d.web_style === 'editorial' ? (ed.folio || '') : '';
    const isTopicPlate = !isPhotoActive && !activeFolio && ed.visual_mode === 'illustration';
    const isPureTypo = !isPhotoActive && !activeFolio && ed.visual_mode !== 'illustration';

    const noPhotoGrid = h('div', { class: 'hero-nophoto-grid' }, [
      // 1) 순수 활자 단행본 표지
      h('button', {
        type: 'button',
        class: 'hero-nophoto-card' + (isPureTypo ? ' is-selected' : ''),
        'aria-pressed': String(isPureTypo),
        id: 'btn-nophoto-typographic',
        onclick: () => {
          pushDesignUndo('순수 활자 표지 선택');
          clearPhotoFromEventAndRestoreTypographic(st.data);
          st.data.web_style = 'editorial';
          const eo = st.data.editorial_design;
          delete eo.folio;
          eo.visual_mode = 'typographic';
          eo.artwork_mode = 'typographic';
          eo.composition = 'monograph-ledger';
          commitChange(true);
        },
      }, [
        h('b', { text: '순수 활자 단행본 표지' + (isPureTypo ? ' ✓' : '') }),
        h('span', { text: '그림 없이 제목 조판, 여백, 일시·장소 원장 비례만으로 학술 단행본처럼 완성합니다.' }),
      ]),

      // 2) 주제별 학술 대표 도판 ($0.00, 작은 아이콘 확대 금지)
      h('button', {
        type: 'button',
        class: 'hero-nophoto-card' + (isTopicPlate ? ' is-selected' : ''),
        'aria-pressed': String(isTopicPlate),
        id: 'btn-nophoto-illustration',
        onclick: () => {
          pushDesignUndo('주제별 대표 도판 선택');
          clearPhotoFromEventAndRestoreTypographic(st.data);
          st.data.web_style = 'editorial';
          const eo = st.data.editorial_design;
          delete eo.folio;
          eo.visual_mode = 'illustration';
          eo.artwork_mode = 'approved_original';
          eo.composition = 'illustrated-plate';
          commitChange(true);
        },
      }, [
        h('b', { text: '주제별 학술 대표 도판 ($0.00)' + (isTopicPlate ? ' ✓' : '') }),
        h('span', { text: '행사 주제와 세션 맥락에 맞춘 표지 전용 큰 벡터 도판을 배치합니다 (작은 아이콘 단순 확대 금지).' }),
      ]),
    ]);
    root.appendChild(noPhotoGrid);

    // 3) Folio 3종 그래픽 표지 (파동·접지·궤도)
    const folios = [
      ['wave', '파동 (Wave)', '학회 · 심포지엄', '#233be5'],
      ['fold', '접지 (Fold)', '워크숍 · 실습', '#ad3014'],
      ['orbit', '궤도 (Orbit)', '세미나 · 강연', '#006351'],
    ];
    root.appendChild(h('div', { class: 'hero-folio-strip' }, [
      h('div', { class: 'f-help', style: 'margin-bottom:6px;font-weight:600;color:#1f2937', text: '파동 · 접지 · 궤도 그래픽 표지 (모바일에서 제목 → 핵심 행동 → 그래픽 순으로 읽힘)' }),
      h('div', { class: 'folio-options' }, folios.map(([key, name, use, color]) =>
        h('button', {
          type: 'button',
          'aria-pressed': String(activeFolio === key),
          style: '--print:' + color,
          onclick: () => {
            pushDesignUndo(`Folio 표지 (${key})`);
            clearPhotoFromEventAndRestoreTypographic(st.data);
            st.data.web_style = 'editorial';
            const eo = st.data.editorial_design;
            Object.assign(eo, {
              folio: key,
              composition: 'monograph-ledger',
              visual_mode: 'typographic',
              artwork_mode: 'typographic',
              title_font: 'sans',
              accent: color,
            });
            commitChange(true);
          },
        }, [
          h('img', { src: `web/${key}.svg`, alt: '' }),
          h('b', { text: name + (activeFolio === key ? ' ✓' : '') }),
          h('span', { text: use }),
        ])
      )),
    ]));

    // 독립 제어: 시간표 세션 옆 작은 픽토그램 켜기/끄기
    const sessionPicOn = ed.session_pictograms !== false;
    root.appendChild(h('div', { class: 'hero-independent-row' }, [
      h('label', { class: 'starter-mod-chip', style: 'cursor:pointer' }, [
        h('input', {
          type: 'checkbox',
          checked: sessionPicOn ? 'checked' : null,
          onchange: (ev) => {
            pushDesignUndo('세션 작은 픽토그램 표시 전환');
            st.data.web_style = 'editorial';
            if (!st.data.editorial_design) st.data.editorial_design = {};
            st.data.editorial_design.session_pictograms = Boolean(ev.target.checked);
            commitChange(true);
          },
        }),
        h('span', { text: '본문 시간표의 학술 세션 옆 작은 주제 아이콘(16~24px 픽토그램) 표시 — 표지 그림과 독립 제어' }),
      ]),
    ]));
  }

  // =========================================================================
  // 탭 4: AI 그림 만들기 (서울대 기본: FactChat 크레딧 연동 · 별도 선택지: Google Gemini 직접 연동 보존)
  // =========================================================================
  if (heroUiState.activeTab === 'ai-gen') {
    const srv = heroUiState.serverInfo;
    const isFactchat = heroUiState.aiProvider !== 'gemini_direct';
    const fc = readinessUiState.factchat;
    const fcMeta = FACTCHAT_STATUS_META[fc.state] || FACTCHAT_STATUS_META.disconnected;
    const currentEventSlug = String((d && d.slug) || '').trim();

    // 현재 행사 연사·담당자 실명 목록 추출 (기본 전송 차단용)
    const collectForbiddenNames = () => {
      const names = [];
      for (const sp of (d.speakers || [])) {
        if (!sp || typeof sp !== 'object') continue;
        const nObj = sp.name;
        const ko = typeof nObj === 'object' ? (nObj.ko || '') : String(nObj || '');
        const en = typeof nObj === 'object' ? (nObj.en || '') : '';
        if (ko.trim().length >= 2) names.push(ko.trim());
        if (en.trim().length >= 3) names.push(en.trim());
      }
      for (const ct of (d.contact || [])) {
        if (!ct || typeof ct !== 'object') continue;
        const nObj = ct.name;
        const ko = typeof nObj === 'object' ? (nObj.ko || '') : String(nObj || '');
        if (ko.trim().length >= 2) names.push(ko.trim());
      }
      return Array.from(new Set(names));
    };

    // 공급자 선택 막대: 서울대 FactChat(기본) vs Google Gemini 직접 연동(보존)
    root.appendChild(h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px' }, [
      h('div', { class: 'seg', role: 'group', 'aria-label': '이미지 생성 서비스 선택' }, [
        h('button', {
          type: 'button',
          id: 'btn-ai-provider-factchat',
          'aria-pressed': isFactchat ? 'true' : 'false',
          text: '서울대 FactChat (기본)',
          onclick: () => {
            heroUiState.aiProvider = 'factchat';
            heroUiState.aiUserConfirmedPaid = false;
            heroUiState.aiStatusMsg = '';
            renderTab();
          },
        }),
        h('button', {
          type: 'button',
          id: 'btn-ai-provider-gemini',
          'aria-pressed': !isFactchat ? 'true' : 'false',
          text: 'Google Gemini 직접 연동 (선택)',
          onclick: () => {
            heroUiState.aiProvider = 'gemini_direct';
            heroUiState.aiUserConfirmedPaid = false;
            heroUiState.aiStatusMsg = '';
            renderTab();
          },
        }),
      ]),
      typeof onOpenFactchatReadiness === 'function' ? h('button', {
        type: 'button',
        class: 'mini',
        id: 'btn-jump-factchat-readiness',
        text: '스누챗·FactChat 키 준비 및 안전 연결 열기 →',
        onclick: () => onOpenFactchatReadiness(),
      }) : null,
    ]));

    // 외부(스누챗 웹 등) 생성 결과 가져오기 입력
    const extImportIn = h('input', {
      type: 'file',
      id: 'input-import-external-ai-image',
      accept: 'image/png,image/jpeg,image/webp',
      class: 'hidden-file',
      onchange: async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        if (!f) return;
        const bytes = new Uint8Array(await f.arrayBuffer());
        const nowIso = new Date().toISOString();
        const rec = await GS.saveAiCandidateRecord({
          id: 'AI_EXT_' + Date.now(),
          provider: 'external_import',
          eventSlug: currentEventSlug,
          model: 'external-imported-image',
          createdAt: nowIso,
          directionId: heroUiState.selectedDirectionId,
          resolution: '원본',
          aspectRatio: heroUiState.aiAspectRatio,
          prompt: heroUiState.aiPromptText || '스누챗·외부 도구에서 직접 만든 원화 가져오기',
          isMock: false,
          costUsd: 0,
          creditsCharged: null,
          publicApproved: false,
          mime: f.type || 'image/png',
          bytes,
          provenanceKo: `스누챗·외부 도구에서 직접 제작해 가져온 로컬 이미지 (${nowIso.slice(0, 16).replace('T', ' ')} · 공개 승인 전)`,
        });
        await refreshGalleryRuntimeState();
        renderTab();
        toast(`가져온 이미지를 로컬 후보 보관함(${rec.id})에 저장했습니다. [이 그림 사용]을 눌러 오른쪽 홈페이지에 합성해 보세요.`);
        ev.target.value = '';
      },
    });

    // 공급자별 연결 상태 · 비용 단위 · 한도 안내 상자 (FactChat cr vs Google USD 엄격 분리)
    if (isFactchat) {
      const activeFcModel = heroUiState.factchatModel || fc.recommendedModel || (fc.imageModels[0] && fc.imageModels[0].id) || '';
      if (activeFcModel && heroUiState.factchatModel !== activeFcModel && fc.imageModels.some((m) => m.id === activeFcModel)) {
        heroUiState.factchatModel = activeFcModel;
      }
      const ephSnap = !srv.connected ? getEphemeralFactchatSnapshot() : null;
      const hasAnyFcConn = Boolean(srv.connected ? fc.configured : hasEphemeralFactchatKey());
      const perCap = (srv.factchat && srv.factchat.per_call_credit_limit) || (ephSnap && ephSnap.perCallCreditLimit) || 25;
      const sesCap = (srv.factchat && srv.factchat.session_credit_limit) || (ephSnap && ephSnap.sessionCreditLimit) || 120;
      const spentCr = (srv.factchat && srv.factchat.spent_credits) || (ephSnap && ephSnap.spentCredits) || 0;
      const pendingLock = (srv.factchat && srv.factchat.pending_settlement) || (ephSnap && ephSnap.pendingSettlement);

      root.appendChild(h('div', { class: 'hero-ai-Connection', id: 'factchat-hero-connection-box' }, [
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px' }, [
          h('b', {
            text: `서울대 FactChat · 이미지 1장 기본 · 비용 단위: 크레딧(cr) · 잔액: ${fc.creditsNote || '확인 불가'} · 안전 상한: 1회 ${perCap} cr / 세션 ${spentCr}/${sesCap} cr`,
          }),
          h('span', {
            class: 'badge ' + fcMeta.badgeClass,
            id: 'hero-factchat-state-badge',
            text: `FactChat: ${fcMeta.label}`,
          }),
        ]),
        !hasAnyFcConn ? h('div', { class: 'msg warn', id: 'factchat-static-fallback-box', style: 'margin:8px 0 4px' }, [
          h('b', { text: '이번 작업용 서울대 FactChat API 키를 연결하면 바로 AI 이미지를 생성할 수 있습니다' }),
          h('p', { style: 'margin:4px 0 8px;font-size:12px', text: '입력한 키는 어디에도 저장되지 않으며 창을 닫으면 즉시 사라집니다. 키 없이 스누챗 웹에서 직접 만든 이미지를 가져올 수도 있습니다.' }),
          h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
            typeof onOpenFactchatReadiness === 'function' ? h('button', {
              type: 'button',
              class: 'btn-sm',
              id: 'btn-static-open-ephemeral-key',
              text: '이번 작업용 API 키 입력칸 열기 →',
              onclick: () => onOpenFactchatReadiness(),
            }) : null,
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-static-copy-prompt',
              text: '생성 설명 복사',
              onclick: async () => {
                if (!heroUiState.aiPromptText) return toast('먼저 아래 [2. 무료 구도 방향 2종 제안받기]로 설명을 만든 뒤 복사하세요.', 'bad');
                await navigator.clipboard.writeText(heroUiState.aiPromptText);
                toast('개인정보가 제거된 생성 설명을 복사했습니다. 스누챗 웹 화면에 붙여 넣어 이미지를 만드세요.');
              },
            }),
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-static-import-snuchat-img',
              text: '스누챗에서 직접 만든 이미지 가져오기',
              onclick: () => extImportIn.click(),
            }),
          ]),
        ]) : null,
        pendingLock ? h('div', { class: 'msg bad', id: 'factchat-pending-settlement-box', style: 'margin:8px 0 4px' }, [
          h('b', { text: `[정산 미확인 잠금] ${pendingLock.reason}` }),
          h('p', { style: 'margin:4px 0 6px;font-size:12px', text: '이중 차감을 막기 위해 자동 재시도가 차단되었습니다. 스누챗 사용 내역에서 크레딧 차감 여부를 먼저 확인한 뒤 잠금을 해제하세요.' }),
          h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
            h('button', {
              type: 'button',
              class: 'mini',
              id: 'btn-factchat-unlock-settled',
              text: '스누챗 내역 확인 완료 · 잠금 해제',
              onclick: async () => {
                if (srv.connected && srv.sessionToken) {
                  await fetch('/api/factchat/unlock-settlement', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Studio-Session': srv.sessionToken },
                    body: JSON.stringify({ revert_reserved: false }),
                  });
                  await refreshGalleryRuntimeState();
                } else {
                  unlockEphemeralFactchatSettlement(false);
                  syncEphemeralToReadinessState();
                }
                renderTab();
                toast('정산 미확인 잠금을 해제했습니다.');
              },
            }),
          ]),
        ]) : null,
        h('p', {
          class: 'f-help',
          style: 'margin:4px 0 0',
          text: '개인정보 보호: 행사 주제·색상·분위기·제목 여백만 바탕으로 구도를 제안하며, 연사 실명·전화번호·이메일·신청자 정보·비공개 초록·갤러리 원본 사진은 기본 전송하지 않습니다. 별도 Google AI 키가 없어도 FactChat 생성은 정상 동작합니다.',
        }),
      ]));
    } else {
      const unitUsd = NANO_PRICING_USD[heroUiState.aiResolution] || 0.0336;
      const remUsd = Math.max(0, (srv.budgetLimitUsd || 0.5) - (srv.spentUsd || 0));
      root.appendChild(h('div', { class: 'hero-ai-Connection' }, [
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px' }, [
          h('b', { text: `Google 직접 연동: gemini-nano-banana-3 (해상도 ${heroUiState.aiResolution} · 1장 · 예상 단가 $${unitUsd.toFixed(4)} · 잔여 예산 $${remUsd.toFixed(4)})` }),
          h('span', {
            class: 'badge ' + (srv.connected ? (srv.hasGeminiApiKey ? 'ok' : 'warn') : 'warn'),
            text: srv.connected
              ? (srv.hasGeminiApiKey ? 'GEMINI_API_KEY 준비됨 (승인 전 $0)' : 'GEMINI_API_KEY 미설정 (모의 시험 전용)')
              : '정적 페이지 모드',
          }),
        ]),
        h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '주의: Google 직접 연동은 서버의 GEMINI_API_KEY만 사용하며 서울대 FactChat 키를 Google로 절대 전달하지 않습니다.' }),
      ]));
    }

    // 1단계: 공개 주제 + 모델·비율·제목 여백 설정 (지원하지 않는 설정은 숨김)
    const defaultTopic = heroUiState.aiPublicTopic
      || String((d.subtitle && (d.subtitle.ko || d.subtitle.en)) || (d.title && (d.title.ko || d.title.en)) || '').trim();
    const topicInput = h('input', {
      type: 'text',
      class: 'f-input',
      id: 'ai-public-topic-input',
      value: defaultTopic,
      placeholder: '예: 대수적 정수론과 보형 형식, 또는 디지털 인문학과 기록 보관',
      oninput: (ev) => { heroUiState.aiPublicTopic = ev.target.value; },
    });

    const fcModelOptions = fc.imageModels.length
      ? fc.imageModels.map((m) => [
          m.id,
          m.id + (m.id === fc.recommendedModel ? (/nano-banana-3/i.test(m.id) ? ' (Nano Banana 3 확인 · 우선 추천)' : ' (계정 허용 추천)') : ''),
        ])
      : [['', '상단 [서울대 FactChat API 키 연결] 확인 후 허용 이미지 모델 표시']];

    root.appendChild(h('div', { class: 'hero-ai-controls' }, [
      h('label', { class: 'f-label' }, ['1. 공개 가능한 행사 주제 키워드 (연사명·연락처·비공개 메모 입력 금지)', topicInput]),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-top:6px' }, [
        isFactchat ? h('label', { class: 'f-label', style: 'margin:0;width:100%;max-width:100%;min-width:0' }, [
          '허용 이미지 모델',
          h('select', {
            class: 'f-input',
            id: 'factchat-image-model-select',
            style: 'width:100%;max-width:100%;min-width:0;display:block;margin-top:4px',
            disabled: fc.imageModels.length === 0 ? true : null,
            onchange: (ev) => {
              heroUiState.factchatModel = ev.target.value;
              heroUiState.factchatEstimate = null;
              renderTab();
            },
          }, fcModelOptions.map(([val, lbl]) => h('option', {
            value: val,
            selected: (heroUiState.factchatModel || fc.recommendedModel) === val ? 'selected' : null,
            text: lbl,
          }))),
        ]) : null,
        h('label', { class: 'f-label', style: 'margin:0' }, [
          '가로세로 비율 ',
          h('select', {
            class: 'f-input',
            id: 'ai-aspect-ratio-select',
            style: 'width:auto;max-width:100%;min-width:0;display:inline-block;margin-left:4px',
            onchange: (ev) => {
              heroUiState.aiAspectRatio = ev.target.value;
              heroUiState.factchatEstimate = null;
              renderTab();
            },
          }, (isFactchat ? ['16:9', '4:3', '1:1'] : ['16:9', '4:3', '3:2']).map((ar) => h('option', {
            value: ar,
            selected: heroUiState.aiAspectRatio === ar ? 'selected' : null,
            text: ar,
          }))),
        ]),
        h('label', { class: 'f-label', style: 'margin:0' }, [
          '제목 보호 여백 ',
          h('select', {
            class: 'f-input',
            style: 'width:auto;max-width:100%;min-width:0;display:inline-block;margin-left:4px',
            onchange: (ev) => { heroUiState.aiSafeZone = ev.target.value; renderTab(); },
          }, [
            ['top-left', '좌상단 여백'],
            ['left-band', '왼쪽 세로 여백'],
            ['upper-sky', '상단 가로 여백'],
          ].map(([v, l]) => h('option', { value: v, selected: heroUiState.aiSafeZone === v ? 'selected' : null, text: l }))),
        ]),
        !isFactchat ? h('label', { class: 'f-label', style: 'margin:0' }, [
          '해상도 ',
          h('select', {
            class: 'f-input',
            style: 'width:auto;max-width:100%;min-width:0;display:inline-block;margin-left:4px',
            onchange: (ev) => { heroUiState.aiResolution = ev.target.value; renderTab(); },
          }, ['1K', '2K', '4K', '8K'].map((rz) => h('option', {
            value: rz,
            selected: heroUiState.aiResolution === rz ? 'selected' : null,
            text: `${rz} ($${NANO_PRICING_USD[rz].toFixed(4)})`,
          }))),
        ]) : h('span', { class: 'f-help', style: 'align-self:center;margin:0', text: '생성 매수: 기본 1장' }),
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-ai-propose-two',
          text: isFactchat ? '2. 무료 구도 방향 2종 제안받기 (0 cr)' : '2. 무료 구도 방향 2종 제안받기 ($0.00)',
          onclick: async () => {
            if (!E.isReady()) return toast('엔진 준비 후 바로 실행됩니다.');
            const res = await E.callJson(
              'nano_banana_two_directions',
              JSON.stringify(st.data),
              heroUiState.aiAspectRatio,
              heroUiState.aiSafeZone,
              heroUiState.aiPublicTopic
            );
            heroUiState.aiDirections = res.directions || [];
            const chosen = heroUiState.aiDirections[0];
            if (chosen) {
              heroUiState.selectedDirectionId = chosen.id;
              heroUiState.aiPromptText = chosen.prompt;
            }
            renderTab();
          },
        }),
      ]),
    ]));

    // 2단계: 서로 다른 2가지 무료 구도 방향 카드 선택
    if (heroUiState.aiDirections && heroUiState.aiDirections.length) {
      root.appendChild(h('div', { class: 'hero-nophoto-grid', style: 'margin-top:8px' },
        heroUiState.aiDirections.map((dir) => {
          const on = heroUiState.selectedDirectionId === dir.id;
          return h('button', {
            type: 'button',
            class: 'hero-nophoto-card' + (on ? ' is-selected' : ''),
            'aria-pressed': String(on),
            onclick: () => {
              heroUiState.selectedDirectionId = dir.id;
              heroUiState.aiPromptText = dir.prompt;
              renderTab();
            },
          }, [
            h('b', { text: dir.title + (on ? ' ✓' : '') }),
            h('span', { text: dir.summary }),
          ]);
        })
      ));
    }

    // 3단계: 생성 설명 직접 읽고 수정
    const promptBox = h('textarea', {
      class: 'f-input f-mono',
      id: 'ai-prompt-textarea',
      rows: 3,
      value: heroUiState.aiPromptText,
      placeholder: '위 [무료 구도 방향 2종 제안받기]를 누르거나 공개 주제 기반 원화 설명을 직접 읽고 다듬으세요.',
      oninput: (ev) => { heroUiState.aiPromptText = ev.target.value; },
    });
    promptBox.value = heroUiState.aiPromptText;
    root.appendChild(h('label', { class: 'f-label', style: 'margin-top:8px' }, [
      '3. 요청 본문 직접 읽고 수정하기 (연사 실명·전화번호·이메일·비공개 초록·갤러리 원본 전송 금지)',
      promptBox,
    ]));

    // 후보를 현재 행사 표지에 채택하고 로컬 파일로 영구 연결하는 함수
    const adoptAiCandidateToHero = async (cand) => {
      const fullCand = cand.bytes ? cand : await GS.getAiCandidate(cand.id);
      if (!fullCand || !fullCand.bytes) return;
      const curSlugNow = String((st.data && st.data.slug) || '').trim();
      if (fullCand.eventSlug && curSlugNow && fullCand.eventSlug !== curSlugNow) {
        toast(`이 후보(${fullCand.id})는 '${fullCand.eventSlug}' 행사 전용으로 보관되어 현재 행사('${curSlugNow}')에는 자동 반영하지 않습니다.`, 'bad');
        return;
      }
      if (!heroUiState.preCandidateSnapshot && st.data && st.data.hero && st.data.hero.image && !String(st.data.hero.image).includes('ai-candidate-') && !String(st.data.hero.image).includes('factchat-hero-')) {
        heroUiState.preCandidateSnapshot = {
          hero: JSON.parse(JSON.stringify(st.data.hero)),
          editorial_design: JSON.parse(JSON.stringify(st.data.editorial_design || {})),
          photo_rights: JSON.parse(JSON.stringify(st.data.photo_rights || {})),
          artwork_manifest: st.data.artwork_manifest ? JSON.parse(JSON.stringify(st.data.artwork_manifest)) : null,
        };
      }
      ++heroUiState.selectToken;
      const ext = fullCand.mime === 'image/jpeg' ? 'jpg' : (fullCand.mime === 'image/webp' ? 'webp' : 'png');
      const prefix = fullCand.provider === 'factchat' ? 'factchat-hero' : (fullCand.provider === 'external_import' ? 'imported-hero' : 'ai-candidate');
      const assetPath = `assets/${prefix}-${fullCand.id.toLowerCase()}.${ext}`;
      pushDesignUndo(`대표 그림 후보 적용 (${fullCand.id})`);
      await E.putAsset(assetPath, fullCand.bytes, fullCand.mime || 'image/png', `${fullCand.id}.${ext}`);

      const creditKo = fullCand.provider === 'external_import'
        ? '스누챗·외부 도구에서 직접 제작해 가져온 대표 이미지'
        : (fullCand.provider === 'gemini_direct'
          ? (fullCand.isMock ? 'Google Gemini 직접 연동 모의 시안 ($0.00)' : `${fullCand.model} 생성 원화 (SynthID 포함)`)
          : (fullCand.isMock ? '서울대 FactChat 규격 모의 시안 (0 cr)' : `서울대 FactChat 생성 원화 (${fullCand.model})`));
      const creditEn = fullCand.provider === 'external_import'
        ? 'Custom imported conference hero artwork'
        : (fullCand.provider === 'gemini_direct'
          ? (fullCand.isMock ? 'Mock Gemini direct preview' : `Generated with ${fullCand.model}`)
          : (fullCand.isMock ? 'Mock SNU FactChat preview' : `Generated via SNU FactChat (${fullCand.model})`));

      const pref = Object.assign(GS.defaultPhotoPrefFor(fullCand.id), {
        provider: fullCand.provider || 'factchat',
        model: fullCand.model || '',
        isMock: Boolean(fullCand.isMock),
        event_web_approved: Boolean(fullCand.publicApproved),
        credit_ko: creditKo,
        credit_en: creditEn,
        alt_ko: fullCand.altKo || '행사 주제 일러스트레이션 시안',
        alt_en: fullCand.altEn || 'Conference thematic illustration candidate',
      });
      applyPhotoToEventData(st.data, assetPath, {
        id: fullCand.id,
        width: 1280,
        height: 720,
        sceneKo: fullCand.altKo || '행사 주제 대표 원화 후보',
        sceneEn: fullCand.altEn || 'Conference thematic artwork candidate',
        darkUpperSky: false,
      }, pref, 'ai_candidate');
      st.data.artwork_manifest = {
        artwork_mode: fullCand.provider === 'external_import' ? 'import_custom' : 'create_new',
        lifecycle_state: fullCand.publicApproved ? 'approved' : 'candidate',
        public_approved: Boolean(fullCand.publicApproved),
        design_approval_status: 'pending',
        provider: fullCand.provider || 'factchat',
        model: fullCand.model || '',
        created_at: fullCand.createdAt || new Date().toISOString(),
        is_mock: Boolean(fullCand.isMock),
        synthid: Boolean(fullCand.provider === 'gemini_direct' && !fullCand.isMock),
      };
      if (fullCand.isMock && fullCand.publicApproved && typeof window !== 'undefined' && window.__CONF_TEST_ALLOW_MOCK_APPROVAL === true) {
        st.data.artwork_manifest._test_only_allow_mock_public = true;
      }
      commitChange(true);
    };

    // 생성 요청 실행기 (공급자 분리 + 중복 차단 + 정산 미확인 잠금 + 늦은 응답 원래 행사 격리)
    const runAiGeneration = async (execMode, autoAdopt = true) => {
      const prompt = String(heroUiState.aiPromptText || '').trim();
      if (!prompt) return toast('먼저 [무료 구도 방향 2종 제안받기]를 누르거나 생성 설명을 입력해 주세요.', 'bad');

      const forbiddenNames = collectForbiddenNames();
      for (const fnm of forbiddenNames) {
        if (fnm && prompt.includes(fnm)) {
          return toast(`개인정보 보호: 생성 설명에 연사·담당자 실명('${fnm}')이 포함되어 전송을 차단했습니다. 이름 대신 학술 주제어로 수정해 주세요.`, 'bad');
        }
      }
      if (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(prompt) || /01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/.test(prompt)) {
        return toast('개인정보 보호: 생성 설명에 이메일 또는 전화번호가 포함되어 전송을 차단했습니다.', 'bad');
      }

      const provTag = isFactchat ? 'fc' : 'nb3';
      const selectedFcModel = heroUiState.factchatModel || fc.recommendedModel || (fc.imageModels[0] && fc.imageModels[0].id) || '';
      const modelKey = isFactchat ? (selectedFcModel || 'factchat-mock-image') : heroUiState.aiResolution;
      const dedupSignature = `${provTag}:${execMode}:${heroUiState.selectedDirectionId}:${modelKey}:${heroUiState.aiAspectRatio}:${prompt}`;

      let reqId;
      if (execMode === 'mock_duplicate' && heroUiState.aiLastRequestId) {
        reqId = heroUiState.aiLastRequestId;
      } else if (heroUiState.aiInFlightReqId) {
        toast('이미 생성 요청이 진행 중입니다(중복 클릭 차단됨).');
        return;
      } else {
        reqId = `${provTag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        heroUiState.aiLastRequestKey = dedupSignature;
        heroUiState.aiLastRequestId = reqId;
      }

      const tokenAtLaunch = heroUiState.selectToken;
      const slugAtLaunch = String((st.data && st.data.slug) || '').trim();
      const projectIdAtLaunch = String((st.data && st.data._project_id) || '').trim();
      heroUiState.aiInFlightReqId = reqId;
      heroUiState.aiStatusMsg = isFactchat
        ? 'FactChat 이미지 생성 요청 처리 중… (중복 클릭 및 자동 재시도 차단 활성)'
        : 'Google Gemini 이미지 생성 요청 처리 중…';
      renderTab();

      try {
        let respData;
        if (isFactchat) {
          if (srv.connected && srv.sessionToken) {
            const r = await fetch('/api/factchat/generate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Studio-Session': srv.sessionToken },
              body: JSON.stringify({
                request_id: reqId,
                event_slug: slugAtLaunch,
                mode: execMode,
                model: execMode === 'live' ? selectedFcModel : (selectedFcModel || 'factchat-mock-image'),
                prompt,
                direction_id: heroUiState.selectedDirectionId,
                aspect_ratio: heroUiState.aiAspectRatio,
                user_confirmed_cost: Boolean(heroUiState.aiUserConfirmedPaid),
                user_confirmed_unknown_quote: Boolean(heroUiState.aiConfirmedUnknownQuote),
                forbidden_names: forbiddenNames,
                delay_ms: (execMode === 'mock_delay' || execMode === 'mock_async_poll') ? 1100 : 0,
              }),
            });
            respData = await r.json();
            if (respData && respData.factchat) {
              applyServerFactchatSnapshot({ ok: true, session_token: srv.sessionToken, factchat: respData.factchat });
              if (heroUiState.serverInfo) heroUiState.serverInfo.factchat = respData.factchat;
            }
            if (!r.ok || !respData.ok) {
              throw new Error(respData.error || `FactChat 생성 실패 (${r.status})`);
            }
          } else if (execMode === 'live') {
            respData = await generateEphemeralFactchatImage({
              requestId: reqId,
              eventSlug: slugAtLaunch,
              model: selectedFcModel,
              prompt,
              directionId: heroUiState.selectedDirectionId,
              aspectRatio: heroUiState.aiAspectRatio,
              userConfirmedCost: Boolean(heroUiState.aiUserConfirmedPaid),
              forbiddenNames,
            });
            syncEphemeralToReadinessState();
          } else {
            if (execMode === 'mock_delay' || execMode === 'mock_async_poll') await new Promise((r) => setTimeout(r, 1100));
            if (heroUiState.aiInFlightReqId !== reqId) return;
            if (execMode === 'mock_error' || execMode.startsWith('mock_auth') || execMode.startsWith('mock_no_') || execMode.startsWith('mock_quota') || execMode.startsWith('mock_ambiguous')) {
              throw new Error(`[정적 모의 시험: ${execMode}] 현재 화면과 원고는 그대로 유지됩니다.`);
            }
            const dUrl = makeOfflineMockArtworkDataUrl(prompt, heroUiState.selectedDirectionId);
            const nowIso = new Date().toISOString();
            respData = {
              ok: true,
              provider: 'factchat',
              request_id: reqId,
              event_slug: slugAtLaunch,
              model: 'factchat-mock-image',
              is_mock: true,
              deduplicated: execMode === 'mock_duplicate',
              aspect_ratio: heroUiState.aiAspectRatio,
              direction_id: heroUiState.selectedDirectionId,
              credits_charged: 0,
              created_at: nowIso,
              mime: 'image/png',
              bytes: dataUrlToUint8(dUrl),
              provenance_ko: `정적 모드 FactChat 규격 모의 시안 (0 cr · 실제 외부 호출 아님 · ${nowIso})`,
            };
          }
        } else {
          // Google Gemini 직접 연동 보존 경로
          if (srv.connected && srv.sessionToken) {
            const r = await fetch('/api/nano-banana/generate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Studio-Session': srv.sessionToken },
              body: JSON.stringify({
                request_id: reqId,
                mode: execMode,
                prompt,
                direction_id: heroUiState.selectedDirectionId,
                resolution: heroUiState.aiResolution,
                aspect_ratio: heroUiState.aiAspectRatio,
                user_confirmed_cost: Boolean(heroUiState.aiUserConfirmedPaid),
                delay_ms: execMode === 'mock_delay' ? 1100 : 0,
              }),
            });
            respData = await r.json();
            if (!r.ok || !respData.ok) {
              throw new Error(respData.error || `생성 실패 (${r.status})`);
            }
            respData.provider = 'gemini_direct';
          } else {
            if (execMode === 'live') {
              throw new Error('정적 페이지에서는 유료 API를 직접 호출할 수 없습니다. 로컬에서 studio_server.py 를 실행해 주세요.');
            }
            if (execMode === 'mock_delay') await new Promise((r) => setTimeout(r, 1100));
            if (heroUiState.aiInFlightReqId !== reqId) return;
            if (execMode === 'mock_error') throw new Error('[모의 실패 시험] 서버 일시 오류(502) — 직전 화면이 유지됩니다.');
            if (execMode === 'mock_budget_exceeded') throw new Error('예산 한도 초과 차단 시험 통과 ($0.00).');
            const dUrl = makeOfflineMockArtworkDataUrl(prompt, heroUiState.selectedDirectionId);
            respData = {
              ok: true,
              provider: 'gemini_direct',
              request_id: reqId,
              model: 'gemini-nano-banana-3',
              is_mock: true,
              deduplicated: execMode === 'mock_duplicate',
              resolution: heroUiState.aiResolution,
              aspect_ratio: heroUiState.aiAspectRatio,
              direction_id: heroUiState.selectedDirectionId,
              billed_usd: 0,
              mime: 'image/png',
              bytes: dataUrlToUint8(dUrl),
              provenance_ko: '정적 모드 Google 직접 연동 모의 시안 ($0.00 · 실제 호출 아님)',
            };
          }
        }

        if (heroUiState.aiInFlightReqId !== reqId) {
          // 사용자가 대기 중 '결과 반영 중지'를 누른 경우: 현재 화면에 절대 덮어쓰지 않음!
          return;
        }

        const imgBytes = respData.bytes || base64ToUint8(respData.image_b64);
        const candId = (isFactchat ? 'FC_' : 'NB_') + reqId.replace(/[^A-Za-z0-9]/g, '').slice(-10).toUpperCase();
        const savedCand = await GS.saveAiCandidateRecord({
          id: candId,
          provider: isFactchat ? 'factchat' : 'gemini_direct',
          eventSlug: slugAtLaunch,
          requestId: reqId,
          model: respData.model || (isFactchat ? 'factchat-image' : 'gemini-nano-banana-3'),
          createdAt: respData.created_at || new Date().toISOString(),
          directionId: respData.direction_id || heroUiState.selectedDirectionId,
          resolution: respData.resolution || respData.image_size || '기본',
          aspectRatio: respData.aspect_ratio || heroUiState.aiAspectRatio,
          prompt,
          isMock: Boolean(respData.is_mock),
          costUsd: Number(respData.billed_usd || 0),
          creditsCharged: typeof respData.credits_charged === 'number' ? respData.credits_charged : null,
          publicApproved: false,
          mime: respData.mime || 'image/png',
          bytes: imgBytes,
          provenanceKo: respData.provenance_ko || '',
        });

        heroUiState.aiInFlightReqId = '';
        await refreshGalleryRuntimeState();

        const curSlugNow = String((st.data && st.data.slug) || '').trim();
        const curProjectIdNow = String((st.data && st.data._project_id) || '').trim();
        const switchedEvent = (slugAtLaunch !== curSlugNow) || (Boolean(projectIdAtLaunch) && projectIdAtLaunch !== curProjectIdNow);
        const switchedPhoto = heroUiState.selectToken !== tokenAtLaunch;

        if (respData.deduplicated) {
          heroUiState.aiStatusMsg = `중복 요청 차단 작동: 기존 후보(${savedCand.id})를 재사용했으며 추가 차감은 없습니다.`;
          renderTab();
          return;
        }
        if (switchedEvent) {
          heroUiState.aiStatusMsg = `생성 중 다른 행사('${curSlugNow || '새 행사'}')로 이동하셔서, 늦게 도착한 후보(${savedCand.id})는 원래 행사('${slugAtLaunch || '이전 행사'}') 후보 보관함에만 격리 저장했습니다(현재 행사 표지·ZIP·저장소에 반영 안 함).`;
          toast(heroUiState.aiStatusMsg);
          renderTab();
          return;
        }
        if (switchedPhoto || !autoAdopt) {
          heroUiState.aiStatusMsg = `생성 중 다른 표지를 선택하셔서 늦은 후보(${savedCand.id})는 후보 보관함에만 안전하게 저장했습니다.`;
          toast(heroUiState.aiStatusMsg);
          renderTab();
          return;
        }

        heroUiState.aiStatusMsg = `${respData.is_mock ? (isFactchat ? '[FactChat 모의 0 cr]' : '[모의 $0.00]') : '[실제 생성 완료]'} 후보(${savedCand.id})를 로컬에 저장하고 오른쪽 홈페이지와 합성했습니다.`;
        await adoptAiCandidateToHero(savedCand);
      } catch (err) {
        if (heroUiState.aiInFlightReqId !== reqId) {
          // 이미 사용자가 '결과 반영 중지'를 눌러 폴링을 멈춘 경우 중지 안내 문구를 그대로 유지한다
          return;
        }
        heroUiState.aiInFlightReqId = '';
        heroUiState.aiStatusMsg = '오류 복구됨 (직전 화면·원고 유지): ' + err.message;
        renderTab();
        toast(err.message, 'bad');
      }
    };

    // 4단계: 예상 사용량 확인(FactChat) → 생성 버튼 1회 클릭 → 진행/결과 반영 중지 → 복사/가져오기
    if (isFactchat) {
      const selectedFcModel = heroUiState.factchatModel || fc.recommendedModel || (fc.imageModels[0] && fc.imageModels[0].id) || '';
      const estInfo = heroUiState.factchatEstimate;
      const quoteUnknown = estInfo && !estInfo.can_query;
      const ephExecSnap = !srv.connected ? getEphemeralFactchatSnapshot() : null;
      const activePendingLock = (srv.factchat && srv.factchat.pending_settlement) || (ephExecSnap && ephExecSnap.pendingSettlement);
      const fcCallable = Boolean(srv.connected || hasEphemeralFactchatKey());
      const canLiveFactchat = Boolean(
        fcCallable
        && (fc.state === 'image_supported' || fc.state === 'generation_succeeded')
        && selectedFcModel
        && !activePendingLock
        && heroUiState.aiUserConfirmedPaid
        && (!quoteUnknown || heroUiState.aiConfirmedUnknownQuote)
        && !heroUiState.aiInFlightReqId
      );

      root.appendChild(h('div', { class: 'hero-ai-exec-box', id: 'factchat-exec-box' }, [
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-factchat-estimate',
            disabled: (!fcCallable || !selectedFcModel || Boolean(heroUiState.aiInFlightReqId)) ? true : null,
            text: '예상 사용량 확인 (0 cr)',
            onclick: async () => {
              try {
                if (srv.connected && srv.sessionToken) {
                  const r = await fetch('/api/factchat/estimate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Studio-Session': srv.sessionToken },
                    body: JSON.stringify({
                      mode: 'live',
                      model: selectedFcModel,
                      number_of_images: 1,
                      aspect_ratio: heroUiState.aiAspectRatio,
                    }),
                  });
                  const j = await r.json();
                  heroUiState.factchatEstimate = j.estimate || { can_query: false, display_ko: '확인 불가' };
                } else {
                  heroUiState.factchatEstimate = await estimateEphemeralFactchatImage({
                    model: selectedFcModel,
                    numberOfImages: 1,
                    aspectRatio: heroUiState.aiAspectRatio,
                  });
                }
                renderTab();
              } catch (err) {
                heroUiState.factchatEstimate = { can_query: false, display_ko: '확인 불가' };
                renderTab();
              }
            },
          }),
          h('span', {
            class: 'f-help',
            id: 'factchat-estimate-label',
            style: 'margin:0;font-weight:600;color:var(--ink)',
            text: `예상 차감량: ${estInfo ? estInfo.display_ko : (fc.state === 'image_supported' || fc.state === 'generation_succeeded' ? '[예상 사용량 확인]을 눌러 조회하세요' : '확인 불가 (연결 확인 전)')}`,
          }),
        ]),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px' }, [
          h('select', {
            class: 'f-input',
            id: 'ai-mock-scenario-select',
            style: 'width:100%;max-width:100%;min-width:0',
            onchange: (ev) => { heroUiState.aiMockScenario = ev.target.value; },
          }, [
            ['mock_success', '규격 모의 시험: 정상 생성 (0 cr)'],
            ['mock_async_poll', '규격 모의 시험: 지연 작업(operation_id) 응답 (1.1초)'],
            ['mock_delay', '규격 모의 시험: 지연 응답 · 행사 전환 격리 (1.1초)'],
            ['mock_duplicate', '규격 모의 시험: 중복 클릭 차단 (0 cr)'],
            ['mock_auth_401', '규격 모의 시험: 잘못된·만료된 키 (401)'],
            ['mock_no_image_perm_403', '규격 모의 시험: 인증 성공·이미지 권한 없음 (403)'],
            ['mock_quota_429', '규격 모의 시험: 잔액·한도 부족 (429)'],
            ['mock_ambiguous_timeout', '규격 모의 시험: 정산 미확인 잠금 (자동 재시도 차단)'],
            ['mock_error', '규격 모의 시험: 서버 일시 오류 복구 (502)'],
          ].map(([v, l]) => h('option', { value: v, selected: heroUiState.aiMockScenario === v ? 'selected' : null, text: l }))),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-ai-run-mock',
            disabled: Boolean(heroUiState.aiInFlightReqId),
            text: 'FactChat 모의 후보 생성 (0 cr)',
            onclick: () => runAiGeneration(heroUiState.aiMockScenario, true),
          }),
          heroUiState.aiInFlightReqId ? h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-ai-cancel',
            text: '결과 반영 중지',
            onclick: async () => {
              const rid = heroUiState.aiInFlightReqId;
              heroUiState.aiInFlightReqId = '';
              if (srv.connected && srv.sessionToken) {
                const r = await fetch('/api/factchat/cancel', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'X-Studio-Session': srv.sessionToken },
                  body: JSON.stringify({ request_id: rid }),
                }).then((x) => x.json()).catch(() => ({}));
                heroUiState.aiStatusMsg = r.cost_warning_ko || '결과 반영을 중지했습니다. 이미 게이트웨이에 접수된 작업은 크레딧이 차감될 수 있습니다.';
              } else {
                const cRes = cancelEphemeralFactchatRequest(rid);
                heroUiState.aiStatusMsg = cRes.cost_warning_ko;
              }
              renderTab();
              toast(heroUiState.aiStatusMsg);
            },
          }) : null,
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-copy-ai-prompt',
            text: '생성 설명 복사',
            onclick: async () => {
              if (!heroUiState.aiPromptText) return toast('복사할 생성 설명이 없습니다.', 'bad');
              await navigator.clipboard.writeText(heroUiState.aiPromptText);
              toast('개인정보가 제외된 원화 설명을 복사했습니다.');
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-import-external-ai',
            text: '스누챗에서 직접 만든 이미지 가져오기',
            onclick: () => extImportIn.click(),
          }),
          extImportIn,
        ]),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px;padding-top:8px;border-top:1px dashed #cbd5e1' }, [
          h('label', { class: 'starter-mod-chip', style: 'cursor:pointer' }, [
            h('input', {
              type: 'checkbox',
              id: 'chk-factchat-confirm-paid',
              checked: heroUiState.aiUserConfirmedPaid ? 'checked' : null,
              onchange: (ev) => { heroUiState.aiUserConfirmedPaid = Boolean(ev.target.checked); renderTab(); },
            }),
            h('span', { text: 'FactChat 크레딧 차감 및 공개 주제 전송 동의 (1장 생성)' }),
          ]),
          quoteUnknown ? h('label', { class: 'starter-mod-chip', style: 'cursor:pointer' }, [
            h('input', {
              type: 'checkbox',
              id: 'chk-factchat-confirm-unknown-quote',
              checked: heroUiState.aiConfirmedUnknownQuote ? 'checked' : null,
              onchange: (ev) => { heroUiState.aiConfirmedUnknownQuote = Boolean(ev.target.checked); renderTab(); },
            }),
            h('span', { text: '예상량 확인 불가 모델 — 기관 크레딧 정책 확인 후 1회 호출 동의' }),
          ]) : null,
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-ai-run-live',
            disabled: !canLiveFactchat,
            text: selectedFcModel ? `서울대 FactChat 실제 생성 (${selectedFcModel})` : '서울대 FactChat 실제 생성 ([연결 확인] 후 활성화)',
            onclick: () => runAiGeneration('live', true),
          }),
        ]),
        heroUiState.aiStatusMsg ? h('div', { class: 'f-help', id: 'ai-status-msg', style: 'margin-top:6px;color:#0f172a;font-weight:600', text: heroUiState.aiStatusMsg }) : null,
      ]));
    } else {
      // Google Gemini 직접 연동 실행 막대 (별도 선택지 보존)
      const unitUsd = NANO_PRICING_USD[heroUiState.aiResolution] || 0.0336;
      root.appendChild(h('div', { class: 'hero-ai-exec-box' }, [
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;align-items:center' }, [
          h('select', {
            class: 'f-input',
            id: 'ai-mock-scenario-select',
            style: 'width:100%;max-width:100%;min-width:0',
            onchange: (ev) => { heroUiState.aiMockScenario = ev.target.value; },
          }, [
            ['mock_success', '모의 시험: 정상 생성 ($0.00)'],
            ['mock_delay', '모의 시험: 지연 응답 (1.1초 · 전환 격리 시험)'],
            ['mock_duplicate', '모의 시험: 중복 요청 차단 ($0.00)'],
            ['mock_error', '모의 시험: 서버 오류 복구'],
            ['mock_budget_exceeded', '모의 시험: 예산 한도 초과 차단'],
          ].map(([v, l]) => h('option', { value: v, selected: heroUiState.aiMockScenario === v ? 'selected' : null, text: l }))),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-ai-run-mock',
            disabled: Boolean(heroUiState.aiInFlightReqId),
            text: '모의 후보 생성 ($0.00)',
            onclick: () => runAiGeneration(heroUiState.aiMockScenario, true),
          }),
          heroUiState.aiInFlightReqId ? h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-ai-cancel',
            text: '요청 취소',
            onclick: async () => {
              const rid = heroUiState.aiInFlightReqId;
              heroUiState.aiInFlightReqId = '';
              if (srv.connected && srv.sessionToken) {
                const r = await fetch('/api/nano-banana/cancel', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'X-Studio-Session': srv.sessionToken },
                  body: JSON.stringify({ request_id: rid }),
                }).then((x) => x.json()).catch(() => ({}));
                heroUiState.aiStatusMsg = r.cost_warning_ko || '요청을 취소했습니다. 이미 접수된 유료 요청은 비용이 발생할 수 있습니다.';
              } else {
                heroUiState.aiStatusMsg = '요청 대기를 취소했습니다.';
              }
              renderTab();
              toast(heroUiState.aiStatusMsg);
            },
          }) : null,
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '생성 설명 복사',
            onclick: async () => {
              if (!heroUiState.aiPromptText) return toast('복사할 생성 설명이 없습니다.', 'bad');
              await navigator.clipboard.writeText(heroUiState.aiPromptText);
              toast('개인정보가 제외된 원화 설명을 복사했습니다.');
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '외부 결과 가져오기',
            onclick: () => extImportIn.click(),
          }),
          extImportIn,
        ]),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px;padding-top:8px;border-top:1px dashed #cbd5e1' }, [
          h('label', { class: 'starter-mod-chip', style: 'cursor:pointer' }, [
            h('input', {
              type: 'checkbox',
              checked: heroUiState.aiUserConfirmedPaid ? 'checked' : null,
              onchange: (ev) => { heroUiState.aiUserConfirmedPaid = Boolean(ev.target.checked); renderTab(); },
            }),
            h('span', { text: `Google 유료 호출 승인 확인 (예상 $${unitUsd.toFixed(4)} · 공개 주제만 전송)` }),
          ]),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-ai-run-live',
            disabled: !(srv.connected && srv.hasGeminiApiKey && heroUiState.aiUserConfirmedPaid && !heroUiState.aiInFlightReqId),
            text: `gemini-nano-banana-3 실제 생성 ($${unitUsd.toFixed(4)})`,
            onclick: () => runAiGeneration('live', true),
          }),
        ]),
        heroUiState.aiStatusMsg ? h('div', { class: 'f-help', id: 'ai-status-msg', style: 'margin-top:6px;color:#0f172a;font-weight:600', text: heroUiState.aiStatusMsg }) : null,
      ]));
    }

    // 5단계: 현재 행사 전용 후보 보관함 및 비교 막대 ('기존 사진 / 생성 후보 / 휴대폰 보기 / 이 그림 사용 / 되돌리기' + '공개 승인')
    const eventCandidates = heroUiState.aiCandidates.filter((c) => !c.eventSlug || !currentEventSlug || c.eventSlug === currentEventSlug);
    const otherEventCount = heroUiState.aiCandidates.length - eventCandidates.length;

    if (eventCandidates.length > 0 || otherEventCount > 0) {
      root.appendChild(h('div', { class: 'hero-ai-compare-bar', style: 'margin-top:10px;padding:8px 10px;border-radius:8px;background:var(--surface-soft);border:1px solid var(--line-soft)' }, [
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px' }, [
          h('b', { style: 'font-size:12.5px', text: `현재 행사(${currentEventSlug || '작성 중'}) 후보 보관함 (${eventCandidates.length}건 · 로컬 저장됨)` }),
          h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap' }, [
            heroUiState.preCandidateSnapshot ? h('button', {
              type: 'button',
              class: 'mini',
              id: 'btn-compare-prior-photo',
              text: '기존 사진',
              onclick: () => {
                const snap = heroUiState.preCandidateSnapshot;
                if (!snap) return;
                pushDesignUndo('후보 비교 전 기존 사진 복귀');
                st.data.hero = JSON.parse(JSON.stringify(snap.hero));
                st.data.editorial_design = JSON.parse(JSON.stringify(snap.editorial_design));
                st.data.photo_rights = JSON.parse(JSON.stringify(snap.photo_rights));
                if (snap.artwork_manifest) st.data.artwork_manifest = JSON.parse(JSON.stringify(snap.artwork_manifest));
                else delete st.data.artwork_manifest;
                commitChange(true);
                toast('생성 후보 적용 전의 기존 사진으로 전환했습니다.');
              },
            }) : null,
            eventCandidates[0] ? h('button', {
              type: 'button',
              class: 'mini',
              id: 'btn-compare-latest-cand',
              text: '생성 후보',
              onclick: () => adoptAiCandidateToHero(eventCandidates[0]),
            }) : null,
            typeof setDevice === 'function' ? h('button', {
              type: 'button',
              class: 'mini' + (st.device === 'mobile' ? ' is-on' : ''),
              id: 'btn-candidate-mobile-view',
              text: st.device === 'mobile' ? 'PC 화면 보기' : '휴대폰 보기',
              onclick: () => {
                setDevice(st.device === 'mobile' ? 'pc' : 'mobile');
                renderTab();
              },
            }) : null,
            typeof undoDesignChange === 'function' ? h('button', {
              type: 'button',
              class: 'mini',
              id: 'btn-candidate-undo',
              text: '되돌리기',
              onclick: () => undoDesignChange(),
            }) : null,
          ]),
        ]),
        otherEventCount > 0 ? h('div', {
          class: 'f-help',
          id: 'other-event-isolated-note',
          style: 'margin-top:4px',
          text: `다른 행사에서 요청·보관된 후보 ${otherEventCount}건은 행사 간 혼입을 막기 위해 해당 행사에서만 표시됩니다.`,
        }) : null,
      ]));
    }

    if (eventCandidates.length > 0) {
      const tray = h('div', { class: 'hero-gallery-grid', style: 'margin-top:10px' });
      eventCandidates.forEach((cand) => {
        const isCurrent = isPhotoActive && curAssetId === cand.id;
        const imgEl = h('img', { alt: cand.altKo || '' });
        if (cand.thumbBytes || cand.bytes) {
          const blob = new Blob([cand.thumbBytes || cand.bytes], { type: cand.thumbMime || cand.mime || 'image/png' });
          imgEl.src = URL.createObjectURL(blob);
        }
        const provLabel = cand.provider === 'external_import'
          ? '스누챗·외부 가져오기'
          : (cand.provider === 'gemini_direct'
            ? (cand.isMock ? 'Gemini 모의($0)' : `Gemini · ${cand.model}`)
            : (cand.isMock ? 'FactChat 모의(0 cr)' : `FactChat · ${cand.model}`));
        const chargeMeta = cand.provider === 'factchat' && !cand.isMock
          ? (typeof cand.creditsCharged === 'number' ? ` · ${cand.creditsCharged} cr` : ' · 차감량 확인 불가')
          : '';

        tray.appendChild(h('div', { class: 'hero-photo-card' + (isCurrent ? ' is-selected' : ''), 'data-ai-cand-id': cand.id }, [
          h('div', { class: 'hero-photo-thumb', onclick: () => adoptAiCandidateToHero(cand) }, [
            imgEl,
            h('span', { class: 'hero-photo-id', text: `${cand.id} · ${provLabel}` }),
            isCurrent ? h('span', { class: 'hero-photo-check', text: '✓ 시안 적용 중' }) : null,
          ]),
          h('div', { class: 'hero-photo-body' }, [
            h('b', { class: 'hero-photo-title', text: `${cand.directionId === 'architectural-material' ? '방향 B 조형' : '방향 A 도판'} (${cand.aspectRatio || '16:9'})` }),
            h('div', {
              class: 'hero-photo-meta',
              text: `${cand.publicApproved ? '공개 배포 승인됨' : '후보 상태 (공개본·ZIP 자동 제외)'}${chargeMeta}`,
            }),
            cand.provenanceKo ? h('div', { class: 'hero-photo-note', text: cand.provenanceKo }) : null,
            h('div', { class: 'hero-photo-actions', style: 'gap:4px;flex-wrap:wrap' }, [
              h('button', {
                type: 'button',
                class: 'mini',
                text: isCurrent ? '적용 중' : '이 그림 사용',
                onclick: () => adoptAiCandidateToHero(cand),
              }),
              h('button', {
                type: 'button',
                class: 'mini',
                disabled: (cand.isMock && !(typeof window !== 'undefined' && window.__CONF_TEST_ALLOW_MOCK_APPROVAL === true)) ? true : null,
                title: cand.isMock ? '모의 생성 시안은 실사용 공개 배포 대상이 아니므로 공개본·ZIP에서 항상 제외됩니다' : '이 후보 이미지를 실제 공개 홈페이지와 게시용 ZIP에 포함하도록 승인합니다',
                text: cand.isMock ? '모의 시안 (공개 제외)' : (cand.publicApproved ? '공개 승인 취소' : '공개 승인'),
                onclick: async () => {
                  if (cand.isMock && !(typeof window !== 'undefined' && window.__CONF_TEST_ALLOW_MOCK_APPROVAL === true)) {
                    return toast('모의 생성 시안은 실제 공개 홈페이지에 게시할 수 없습니다. 실제 이미지 또는 스누챗에서 만든 이미지를 가져와 승인하세요.', 'bad');
                  }
                  const full = await GS.getAiCandidate(cand.id);
                  if (!full) return;
                  full.publicApproved = !full.publicApproved;
                  await GS.saveAiCandidateRecord(full);
                  await refreshGalleryRuntimeState();
                  if (isCurrent) await adoptAiCandidateToHero(full);
                  else renderTab();
                },
              }),
              typeof setDevice === 'function' ? h('button', {
                type: 'button',
                class: 'mini',
                text: '휴대폰 보기',
                onclick: async () => {
                  if (!isCurrent) await adoptAiCandidateToHero(cand);
                  setDevice('mobile');
                  renderTab();
                },
              }) : null,
              h('button', {
                type: 'button',
                class: 'mini',
                text: '확대 검수',
                onclick: async () => {
                  const full = await GS.getAiCandidate(cand.id);
                  if (!full || !full.bytes) return;
                  const u = URL.createObjectURL(new Blob([full.bytes], { type: full.mime || 'image/png' }));
                  openZoomInspectionDialog(
                    { id: full.id, sceneKo: full.provenanceKo || 'AI 생성 후보', width: 1280, height: 720, preserveNoteKo: '좌상단 제목 안전 여백 및 가짜 문자 유무 확인' },
                    u,
                    { event_web_approved: full.publicApproved, focal_point: [0.5, 0.5], mobile_focal_point: [0.5, 0.5] }
                  );
                },
              }),
            ]),
          ]),
        ]));
      });
      root.appendChild(tray);
    }
  }

  // =========================================================================
  // 선택된 사진 전용 실시간 조정기 (구도·제목 정렬·채우기/원본 비율·밝기·대비·초점 드래그+키보드·PC/모바일 크롭·권리 분리)
  // =========================================================================
  if (isPhotoActive) {
    const activeMeta = heroUiState.galleryItems.find((x) => x.id === curAssetId)
      || heroUiState.aiCandidates.find((x) => x.id === curAssetId)
      || { id: curAssetId || 'custom', sceneKo: '선택된 대표 이미지', width: 1600, height: 1000 };

    const curPref = Object.assign(
      GS.defaultPhotoPrefFor(activeMeta),
      (ed._photo_prefs_by_id && ed._photo_prefs_by_id[activeMeta.id]) || {},
      {
        title_align: ed.title_align || 'left',
        photo_fit: ed.photo_fit || 'cover',
        photo_brightness: typeof ed.photo_brightness === 'number' ? ed.photo_brightness : 1.0,
        photo_contrast: typeof ed.photo_contrast === 'number' ? ed.photo_contrast : 1.0,
        contrast_scrim: typeof ed.contrast_scrim === 'number' ? ed.contrast_scrim : 0.0,
        focal_point: Array.isArray(ed.focal_point) ? ed.focal_point : [0.5, 0.5],
        mobile_focal_point: Array.isArray(ed.mobile_focal_point) ? ed.mobile_focal_point : [0.5, 0.5],
        desktop_crop: Array.isArray(ed.desktop_crop) ? ed.desktop_crop : [0, 0.14, 1, 0.90],
        mobile_crop: Array.isArray(ed.mobile_crop) ? ed.mobile_crop : [0.08, 0.16, 0.88, 0.92],
        event_web_approved: Boolean(d.photo_rights && d.photo_rights[curHeroImg] && d.photo_rights[curHeroImg].status === 'approved'),
      }
    );

    const persistAndSyncPhotoPref = async (patch, fastCssOnly = false) => {
      const next = Object.assign({}, curPref, patch);
      if (activeMeta.id) await GS.savePhotoPref(activeMeta.id, next);
      applyPrefToEditorialObj(st.data.editorial_design, activeMeta, next);
      if (d.photo_rights && d.photo_rights[curHeroImg]) {
        d.photo_rights[curHeroImg].status = next.event_web_approved ? 'approved' : 'review_pending';
        d.photo_rights[curHeroImg].allowed_media = next.event_web_approved ? ['local_preview', 'web_public'] : ['local_preview'];
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'event_web_approved') && d.artwork_manifest && typeof d.artwork_manifest === 'object') {
        d.artwork_manifest.public_approved = Boolean(next.event_web_approved);
        d.artwork_manifest.lifecycle_state = next.event_web_approved ? 'approved' : 'candidate';
        if (d.artwork_manifest.is_mock && next.event_web_approved && typeof window !== 'undefined' && window.__CONF_TEST_ALLOW_MOCK_APPROVAL === true) {
          d.artwork_manifest._test_only_allow_mock_public = true;
        } else {
          delete d.artwork_manifest._test_only_allow_mock_public;
        }
        if (activeMeta && activeMeta.id) {
          const candFull = await GS.getAiCandidate(activeMeta.id);
          if (candFull) {
            candFull.publicApproved = Boolean(next.event_web_approved);
            await GS.saveAiCandidateRecord(candFull);
            await refreshGalleryRuntimeState();
          }
        }
      }
      if (fastCssOnly) {
        fastPatchPreviewStyle({
          titleAlign: next.title_align,
          photoFit: next.photo_fit,
          brightness: next.photo_brightness,
          contrast: next.photo_contrast,
          scrim: next.contrast_scrim,
          deskFocal: `${(next.focal_point[0] * 100).toFixed(1)}% ${(next.focal_point[1] * 100).toFixed(1)}%`,
          mobFocal: `${(next.mobile_focal_point[0] * 100).toFixed(1)}% ${(next.mobile_focal_point[1] * 100).toFixed(1)}%`,
        });
        ++st.changeSeq;
        saveNow();
        syncCheckpointToolbar();
        refreshPreview({ immediate: false });
      } else {
        commitChange(true);
      }
    };

    const isMobTarget = heroUiState.cropTarget === 'mobile';
    const activeFocal = isMobTarget ? curPref.mobile_focal_point : curPref.focal_point;
    const deskWarn = GS.checkPreserveWarningForPref(activeMeta, curPref, 'desktop');
    const mobWarn = GS.checkPreserveWarningForPref(activeMeta, curPref, 'mobile');

    // 드래그 및 키보드 화살표 초점 패드
    const padImg = h('img', { alt: '', draggable: 'false' });
    if (activeMeta.source === 'brochure_b8' || activeMeta.source === 'user_upload') {
      GS.getGalleryThumbUrl(activeMeta.id).then((u) => { if (u) padImg.src = u; });
    } else if (E.assetUrl(curHeroImg)) {
      padImg.src = E.assetUrl(curHeroImg);
    }

    const pinEl = h('span', {
      class: 'hero-focal-pin',
      style: `left:${(activeFocal[0] * 100).toFixed(1)}%;top:${(activeFocal[1] * 100).toFixed(1)}%`,
    });

    const moveFocalTo = (nx, ny, finalCommit = false) => {
      const clampedX = Number(Math.max(0, Math.min(1, nx)).toFixed(3));
      const clampedY = Number(Math.max(0, Math.min(1, ny)).toFixed(3));
      pinEl.style.left = `${(clampedX * 100).toFixed(1)}%`;
      pinEl.style.top = `${(clampedY * 100).toFixed(1)}%`;
      const halfW = isMobTarget ? 0.36 : 0.48;
      const halfH = isMobTarget ? 0.38 : 0.36;
      const box = [
        Number(Math.max(0, clampedX - halfW).toFixed(3)),
        Number(Math.max(0, clampedY - halfH).toFixed(3)),
        Number(Math.min(1, clampedX + halfW).toFixed(3)),
        Number(Math.min(1, clampedY + halfH).toFixed(3)),
      ];
      const patch = isMobTarget
        ? { mobile_focal_point: [clampedX, clampedY], mobile_crop: box }
        : { focal_point: [clampedX, clampedY], desktop_crop: box };
      persistAndSyncPhotoPref(patch, !finalCommit);
    };

    const focalPad = h('div', {
      class: 'hero-focal-pad',
      id: 'hero-focal-pad',
      tabindex: '0',
      role: 'slider',
      'aria-label': `${isMobTarget ? '휴대폰' : 'PC'} 사진 초점 위치 조정 (마우스 드래그 또는 화살표 키)`,
      'aria-valuetext': `가로 ${Math.round(activeFocal[0] * 100)}%, 세로 ${Math.round(activeFocal[1] * 100)}%`,
      onpointerdown: (ev) => {
        ev.preventDefault();
        focalPad.setPointerCapture(ev.pointerId);
        const updateFromEvent = (e, isEnd) => {
          const rect = focalPad.getBoundingClientRect();
          const rx = (e.clientX - rect.left) / Math.max(1, rect.width);
          const ry = (e.clientY - rect.top) / Math.max(1, rect.height);
          moveFocalTo(rx, ry, isEnd);
        };
        updateFromEvent(ev, false);
        const onMove = (e) => updateFromEvent(e, false);
        const onUp = (e) => {
          focalPad.removeEventListener('pointermove', onMove);
          focalPad.removeEventListener('pointerup', onUp);
          updateFromEvent(e, true);
        };
        focalPad.addEventListener('pointermove', onMove);
        focalPad.addEventListener('pointerup', onUp);
      },
      onkeydown: (ev) => {
        const step = ev.shiftKey ? 0.05 : 0.02;
        if (ev.key === 'ArrowLeft') { ev.preventDefault(); moveFocalTo(activeFocal[0] - step, activeFocal[1], true); }
        else if (ev.key === 'ArrowRight') { ev.preventDefault(); moveFocalTo(activeFocal[0] + step, activeFocal[1], true); }
        else if (ev.key === 'ArrowUp') { ev.preventDefault(); moveFocalTo(activeFocal[0], activeFocal[1] - step, true); }
        else if (ev.key === 'ArrowDown') { ev.preventDefault(); moveFocalTo(activeFocal[0], activeFocal[1] + step, true); }
      },
    }, [
      padImg,
      Array.isArray(activeMeta.preserveBox) ? h('span', {
        class: 'hero-preserve-guide',
        title: '권장 피사체 보존 영역',
        style: `left:${activeMeta.preserveBox[0] * 100}%;top:${activeMeta.preserveBox[1] * 100}%;width:${(activeMeta.preserveBox[2] - activeMeta.preserveBox[0]) * 100}%;height:${(activeMeta.preserveBox[3] - activeMeta.preserveBox[1]) * 100}%`,
      }) : null,
      pinEl,
    ]);

    const inspectorDet = h('details', {
      class: 'f-group f-collapse hero-inspector-details',
      id: 'hero-inspector-details',
      open: heroUiState.inspectorOpen ? 'open' : null,
      ontoggle: (ev) => { heroUiState.inspectorOpen = ev.currentTarget.open; },
    }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: `초점·크롭·밝기·공개 사용 허락 세부 조절 (${activeMeta.id})` }),
        h('span', { class: 'f-collapse-hint', text: '선택 조정' }),
      ]),
      h('div', { class: 'hero-photo-inspector f-collapse-body' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px' }, [
        h('b', { style: 'font-size:0.86rem', text: `선택 사진 세부 조정 (${activeMeta.id}) — 사진별로 자동 기억됨 · 글자는 이미지에 구워 넣지 않음` }),
        ed._photo_comp_reason ? h('span', { class: 'f-help', style: 'margin:0', text: ed._photo_comp_reason }) : null,
      ]),

      // 사진 표지 구도 3종 (이미지 출처와 분리된 구도 전환)
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-bottom:8px' },
        PHOTO_COMPOSITIONS.map(([cid, clabel, cdesc]) =>
          h('button', {
            type: 'button',
            class: 'mini' + (ed.composition === cid ? ' is-on' : ''),
            'aria-pressed': String(ed.composition === cid),
            title: cdesc,
            text: `구도: ${clabel}` + (ed.composition === cid ? ' ✓' : ''),
            onclick: () => {
              pushDesignUndo(`사진 표지 구도 (${clabel})`);
              st.data.editorial_design.composition = cid;
              st.data.editorial_design._user_locked_photo_comp = true;
              commitChange(true);
            },
          })
        )
      ),

      h('div', { class: 'hero-inspector-cols' }, [
        // 왼쪽: 초점 드래그 패드 (PC / 휴대폰 별도 크롭)
        h('div', { class: 'hero-inspector-left' }, [
          h('div', { class: 'row', style: 'gap:4px;margin-bottom:6px' }, [
            h('button', {
              type: 'button',
              class: 'mini' + (!isMobTarget ? ' is-on' : ''),
              id: 'btn-crop-target-pc',
              text: 'PC 초점·크롭',
              onclick: () => { heroUiState.cropTarget = 'desktop'; renderTab(); },
            }),
            h('button', {
              type: 'button',
              class: 'mini' + (isMobTarget ? ' is-on' : ''),
              id: 'btn-crop-target-mobile',
              text: '휴대폰 별도 크롭',
              onclick: () => { heroUiState.cropTarget = 'mobile'; renderTab(); },
            }),
            h('button', {
              type: 'button',
              class: 'mini',
              text: '원본 초점 복구',
              onclick: () => {
                const def = GS.defaultPhotoPrefFor(activeMeta);
                persistAndSyncPhotoPref({
                  focal_point: def.focal_point,
                  mobile_focal_point: def.mobile_focal_point,
                  desktop_crop: def.desktop_crop,
                  mobile_crop: def.mobile_crop,
                  photo_fit: 'cover',
                  photo_brightness: 1.0,
                  contrast_scrim: 0.0,
                }, false);
              },
            }),
          ]),
          focalPad,
          h('div', { class: 'f-help', style: 'margin-top:4px', text: `드래그 또는 포커스 후 화살표 키로 조정 (${isMobTarget ? '휴대폰' : 'PC'}: 가로 ${Math.round(activeFocal[0] * 100)}%, 세로 ${Math.round(activeFocal[1] * 100)}%)` }),
          deskWarn ? h('div', { class: 'hero-crop-warn', text: deskWarn }) : null,
          mobWarn ? h('div', { class: 'hero-crop-warn', text: mobWarn }) : null,
        ]),

        // 오른쪽: 제목 정렬 · 채우기/전체보기/원본비율 · 밝기 · 글자 대비 · 권리 분리
        h('div', { class: 'hero-inspector-right' }, [
          h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap;margin-bottom:6px' }, [
            h('span', { class: 'f-help', style: 'min-width:64px', text: '제목 정렬:' }),
            ...[['left', '왼쪽'], ['center', '가운데'], ['right', '오른쪽']].map(([al, lbl]) =>
              h('button', {
                type: 'button',
                class: 'mini' + (curPref.title_align === al ? ' is-on' : ''),
                'aria-pressed': String(curPref.title_align === al),
                text: lbl,
                onclick: () => persistAndSyncPhotoPref({ title_align: al }, false),
              })
            ),
          ]),
          h('div', { class: 'row', style: 'gap:4px;flex-wrap:wrap;margin-bottom:8px' }, [
            h('span', { class: 'f-help', style: 'min-width:64px', text: '사진 비율:' }),
            ...[['cover', '채우기'], ['contain', '전체 보기'], ['original', '원본 비율 복구']].map(([fm, lbl]) =>
              h('button', {
                type: 'button',
                class: 'mini' + (curPref.photo_fit === fm ? ' is-on' : ''),
                'aria-pressed': String(curPref.photo_fit === fm),
                text: lbl,
                onclick: () => persistAndSyncPhotoPref({ photo_fit: fm }, false),
              })
            ),
          ]),
          h('label', { class: 'f-label', style: 'margin-bottom:6px;font-size:0.8rem' }, [
            `사진 밝기 (${Math.round(curPref.photo_brightness * 100)}%)`,
            h('input', {
              type: 'range', min: '60', max: '130', step: '2',
              value: String(Math.round(curPref.photo_brightness * 100)),
              oninput: (ev) => persistAndSyncPhotoPref({ photo_brightness: Number(ev.target.value) / 100 }, true),
              onchange: (ev) => persistAndSyncPhotoPref({ photo_brightness: Number(ev.target.value) / 100 }, false),
            }),
          ]),
          h('label', { class: 'f-label', style: 'margin-bottom:8px;font-size:0.8rem' }, [
            `글자 대비 보호 음영 (${Math.round(curPref.contrast_scrim * 100)}%)`,
            h('input', {
              type: 'range', min: '0', max: '70', step: '5',
              value: String(Math.round(curPref.contrast_scrim * 100)),
              oninput: (ev) => persistAndSyncPhotoPref({ contrast_scrim: Number(ev.target.value) / 100 }, true),
              onchange: (ev) => persistAndSyncPhotoPref({ contrast_scrim: Number(ev.target.value) / 100 }, false),
            }),
          ]),
          h('div', { class: 'hero-rights-box' }, [
            h('label', { class: 'starter-mod-chip', style: 'cursor:pointer;width:100%' }, [
              h('input', {
                type: 'checkbox',
                id: 'chk-event-photo-approved',
                disabled: Boolean(activeMeta && activeMeta.isMock && !(typeof window !== 'undefined' && window.__CONF_TEST_ALLOW_MOCK_APPROVAL === true)) ? true : null,
                checked: curPref.event_web_approved ? 'checked' : null,
                onchange: (ev) => persistAndSyncPhotoPref({ event_web_approved: Boolean(ev.target.checked) }, false),
              }),
              h('span', { text: '1. 이 행사 홈페이지 공개 사용 승인 확인 (체크 전에는 review_pending 으로 공개본·배포 ZIP에서 자동 제외되고 활자 표지로 전환됨)' }),
            ]),
            h('div', {
              class: 'f-help',
              style: 'margin-top:4px',
              text: '2. 공개 갤러리 기본 내장·원본 재배포 승인: 미승인 고정 (브로슈어 8장 원본과 미승인 썸네일은 공개 저장소·Pages에 절대 내장하지 않음)',
            }),
          ]),
        ]),
      ]),
      ]),
    ]);
    root.appendChild(inspectorDet);
  }

  // 기본 샘플 자동 적용 도우미 (전체 디자인 선택 시 사진이 아직 없는 새 행사에 대표 샘플 1장을 즉시 적용)
  if (typeof window !== 'undefined' && window.__confStudioHeroActions) {
    window.__confStudioHeroActions.ensureDefaultSampleApplied = async () => {
      if (!heroUiState.galleryItems.length) {
        await refreshGalleryRuntimeState();
      }
      const b01 = heroUiState.galleryItems.find((x) => x.id === 'B01') || heroUiState.galleryItems.find((x) => x.source === 'brochure_b8');
      const p01 = heroUiState.galleryItems.find((x) => x.id === 'P01') || heroUiState.galleryItems.find((x) => x.source === 'public_sample_p8');
      const pick = b01 || p01;
      if (pick) {
        await selectGalleryOrUploadPhoto(pick, pick.source || 'brochure_b8');
        return pick.id;
      }
      return '';
    };
  }

  return root;
}

export async function applyDefaultSamplePhotoIfBlankNewEvent(hooks) {
  const st = hooks.getState();
  const d = st.data || {};
  const ed = d.editorial_design || {};
  // 이미 사진이 있거나 사용자가 명시적으로 '사진 없이'를 고른 경우에는 덮어쓰지 않는다 (§5, §7.1)
  if ((d.hero && d.hero.image) || ed._explicit_no_photo === true) return false;
  if (!heroUiState.galleryItems.length) {
    await refreshGalleryRuntimeState();
  }
  const pick = heroUiState.galleryItems.find((x) => x.id === 'B01')
    || heroUiState.galleryItems.find((x) => x.source === 'brochure_b8')
    || heroUiState.galleryItems.find((x) => x.id === 'P01')
    || heroUiState.galleryItems.find((x) => x.source === 'public_sample_p8');
  if (!pick) return false;
  const fullRec = await GS.getGalleryFullRecord(pick.id);
  if (!fullRec || !fullRec.bytes) return false;
  const savedPref = await GS.getPhotoPref(pick.id);
  const ext = (fullRec.mime === 'image/jpeg') ? 'jpg' : (fullRec.mime === 'image/png' ? 'png' : 'webp');
  const assetPath = `assets/hero-${pick.id.toLowerCase()}.${ext}`;
  await E.putAsset(assetPath, fullRec.bytes, fullRec.mime || 'image/webp', fullRec.filename);
  applyPhotoToEventData(st.data, assetPath, fullRec, savedPref, pick.source || 'brochure_b8');
  return true;
}
