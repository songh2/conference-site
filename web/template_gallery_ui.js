// 12종 전문 학술행사 홈페이지 템플릿 갤러리 · 축소 실화면 미리보기 · 2종 나란히 비교 · 원클릭 생성 (web/template_gallery_ui.js)
import { h } from './form.js';
import { TEMPLATES_12, TEMPLATE_BY_ID, TEMPLATE_CATEGORIES, getFeaturedHomeTemplates } from './templates_catalog.js';

export const galleryUiState = {
  modalOpen: false,
  activeCategory: 'all',
  device: 'pc', // 'pc' | 'mobile'
  compareIds: [],
  compareViewOpen: false,
  fullscreenId: '',
  htmlCache: new Map(),
  renderQueue: Promise.resolve(),
};

const PHOTO_SRC_BY_ID = {
  p01: 'web/samples/p01.webp',
  p02: 'web/samples/p02.webp',
  p03: 'web/samples/p03.webp',
  p04: 'web/samples/p04.webp',
  p05: 'web/samples/p05.webp',
  p06: 'web/samples/p06.webp',
  p07: 'web/samples/p07.webp',
  p08: 'web/samples/p08.webp',
};

const PHOTO_FREE_TPLS = new Set([
  'tpl-04-dept-seminar',
  'tpl-05-speaker-workshop',
  'tpl-07-timetable-conference',
  'tpl-08-registration-workshop',
]);

function buildGalleryCardSamplePayload(tpl, userData, isBlank) {
  const base = JSON.parse(JSON.stringify(tpl.sample));
  base.web_style = tpl.id;
  delete base._virtual_sample;
  const hasDefaultPhoto = tpl.defaultPhoto && PHOTO_SRC_BY_ID[tpl.defaultPhoto] && !PHOTO_FREE_TPLS.has(tpl.id);
  if (hasDefaultPhoto) {
    // https:// placeholder passes schema check cleanly and is swapped to local bundled webp data/path in srcdoc
    base.hero = {
      image: `https://sample.local/${tpl.defaultPhoto}.webp`,
      credit: { ko: '시안 미리보기용 샘플 이미지', en: 'Preview sample photo' },
    };
  }
  if (!isBlank && userData && typeof userData === 'object') {
    const tl = (o) => (o && typeof o === 'object' ? ((o.ko || '').trim() || (o.en || '').trim()) : String(o || '').trim());
    if (tl(userData.title)) base.title = JSON.parse(JSON.stringify(userData.title));
    if (tl(userData.subtitle)) base.subtitle = JSON.parse(JSON.stringify(userData.subtitle));
    if (tl(userData.host)) base.host = JSON.parse(JSON.stringify(userData.host));
    if (userData.dates && (userData.dates.start || tl(userData.dates.display))) {
      base.dates = Object.assign({}, base.dates || {}, JSON.parse(JSON.stringify(userData.dates)));
    }
    if (userData.venue && tl(userData.venue.name)) {
      base.venue = Object.assign({}, base.venue || {}, JSON.parse(JSON.stringify(userData.venue)));
    }
    if (Array.isArray(userData.speakers) && userData.speakers.some((s) => s && tl(s.name))) {
      base.speakers = JSON.parse(JSON.stringify(userData.speakers));
    }
    if (Array.isArray(userData.program) && userData.program.some((p) => p && (p.date || (p.items && p.items.length)))) {
      base.program = JSON.parse(JSON.stringify(userData.program));
    }
  }
  return base;
}

const sampleDataUrlCache = new Map();
async function getSamplePhotoDataUrl(pid) {
  if (sampleDataUrlCache.has(pid)) return sampleDataUrlCache.get(pid);
  const src = PHOTO_SRC_BY_ID[pid];
  if (!src) return '';
  try {
    const r = await fetch(src);
    if (!r.ok) return '';
    const buf = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    const durl = 'data:image/webp;base64,' + btoa(bin);
    sampleDataUrlCache.set(pid, durl);
    return durl;
  } catch (e) { return ''; }
}

async function injectBaseHrefAndSamples(rawHtml) {
  if (!rawHtml) return '';
  let out = rawHtml;
  const matches = Array.from(new Set(Array.from(out.matchAll(/https:\/\/sample\.local\/(p0[1-8])\.webp/g)).map((m) => m[1])));
  for (const pid of matches) {
    const durl = await getSamplePhotoDataUrl(pid);
    out = out.split(`https://sample.local/${pid}.webp`).join(durl || '');
  }
  return out;
}

function enqueueTemplatePreviewHtml(tpl, hooks, iframeEl, onLoaded) {
  const userData = hooks.getData();
  const isBlank = hooks.isBlank(userData);
  const titleSig = (!isBlank && userData && userData.title && (userData.title.ko || userData.title.en)) || '';
  const cacheKey = `${tpl.id}::${isBlank ? 'sample' : titleSig}`;
  if (galleryUiState.htmlCache.has(cacheKey)) {
    const cached = galleryUiState.htmlCache.get(cacheKey);
    if (iframeEl) iframeEl.srcdoc = cached;
    if (onLoaded) onLoaded(cached);
    return Promise.resolve(cached);
  }
  if (!hooks.isEngineReady()) return Promise.resolve('');

  const job = galleryUiState.renderQueue.then(async () => {
    if (galleryUiState.htmlCache.has(cacheKey)) {
      const cached = galleryUiState.htmlCache.get(cacheKey);
      if (iframeEl && iframeEl.isConnected) iframeEl.srcdoc = cached;
      if (onLoaded) onLoaded(cached);
      return cached;
    }
    try {
      const payload = buildGalleryCardSamplePayload(tpl, userData, isBlank);
      const bundle = await hooks.renderPreviewBundle(JSON.stringify(payload), tpl.id);
      const html = await injectBaseHrefAndSamples((bundle && bundle.html) || '');
      if (html) {
        galleryUiState.htmlCache.set(cacheKey, html);
        if (iframeEl && iframeEl.isConnected) iframeEl.srcdoc = html;
        if (onLoaded) onLoaded(html);
      }
      return html;
    } catch (e) {
      return '';
    }
  });
  galleryUiState.renderQueue = job.catch(() => '');
  return job;
}

function renderMiniArchitectureBanner(tpl, userTitle) {
  const photoSrc = tpl.defaultPhoto && PHOTO_SRC_BY_ID[tpl.defaultPhoto] && !PHOTO_FREE_TPLS.has(tpl.id)
    ? PHOTO_SRC_BY_ID[tpl.defaultPhoto]
    : '';
  return h('div', {
    class: 'tpl12-mini-cover',
    style: `background:${tpl.heroBg};color:${tpl.heroFg};--tpl-accent:${tpl.accent}`,
  }, [
    photoSrc ? h('img', { src: photoSrc, alt: '', loading: 'lazy', class: 'tpl12-mini-photo' }) : null,
    photoSrc ? h('span', { class: 'tpl12-mini-scrim' }) : null,
    h('div', { class: 'tpl12-mini-inner' }, [
      h('span', { class: 'tpl12-mini-num', text: `${tpl.num} · ${tpl.enName}` }),
      h('strong', { class: 'tpl12-mini-title', text: userTitle || (tpl.sample.title && (tpl.sample.title.ko || tpl.sample.title.en)) || tpl.name }),
      h('span', { class: 'tpl12-mini-struct', text: tpl.structureDiff }),
    ]),
  ]);
}

export function renderFeatured3HomeTemplates(hooks) {
  const curStyle = (hooks.getData() && hooks.getData().web_style) || '';
  const activeTplId = TEMPLATE_BY_ID[curStyle] ? curStyle : (hooks.getActiveTemplateId() || 'tpl-05-speaker-workshop');
  const recId = hooks.getRecommendedTemplateId() || '';
  const featured = getFeaturedHomeTemplates(recId);
  const userTitle = ((hooks.getData() && hooks.getData().title && hooks.getData().title.ko) || '').trim();

  const wrap = h('div', { class: 'tpl12-home-block', id: 'home-featured-12templates-block' });

  wrap.appendChild(h('div', { class: 'home-section-head-row' }, [
    h('span', { class: 'home-section-caption', text: '학회 대표 추천 디자인 3종 · 카드를 누르면 오른쪽 미리보기가 즉시 바뀝니다' }),
    h('button', {
      type: 'button',
      class: 'btn-sm ghost tpl12-open-gallery-btn',
      id: 'btn-open-12-templates-gallery',
      text: '전체 템플릿 12종 갤러리 · 비교 →',
      onclick: () => {
        galleryUiState.modalOpen = true;
        galleryUiState.fullscreenId = '';
        galleryUiState.compareViewOpen = false;
        hooks.onRerenderModals();
      },
    }),
  ]));

  const grid = h('div', { class: 'home-design-picks tpl12-featured-grid', id: 'home-featured-designs' });
  featured.forEach((tpl) => {
    const isSelected = activeTplId === tpl.id;
    const isAiRec = recId === tpl.id;
    grid.appendChild(h('article', {
      class: 'home-design-card tpl12-featured-card' + (isSelected ? ' is-selected' : ''),
      'data-template-id': tpl.id,
      'data-featured-type': tpl.eventTypeCompat,
    }, [
      h('button', {
        type: 'button',
        class: 'tpl12-card-preview-hit',
        'aria-pressed': isSelected ? 'true' : 'false',
        title: `${tpl.num}. ${tpl.name} 오른쪽에 미리보기`,
        onclick: () => hooks.onSelectTemplate(tpl.id, { enterEditor: false }),
      }, [
        renderMiniArchitectureBanner(tpl, userTitle),
        h('div', { class: 'home-design-meta' }, [
          h('div', { class: 'home-design-badge-row' }, [
            h('span', { class: 'home-rec-chip', text: isAiRec ? '문서 분석 맞춤 추천' : tpl.badge }),
            isSelected ? h('span', { class: 'home-selected-mark', text: '미리보기 중' }) : null,
          ]),
          h('strong', { class: 'home-design-title', text: `${tpl.num}. ${tpl.name}` }),
          h('span', { class: 'home-design-desc', text: tpl.rationale }),
        ]),
      ]),
      h('div', { class: 'tpl12-card-actions' }, [
        h('button', {
          type: 'button',
          class: 'mini ghost',
          text: '오른쪽 미리보기',
          onclick: () => hooks.onSelectTemplate(tpl.id, { enterEditor: false }),
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm btn-primary-studio tpl12-use-btn',
          'data-use-template': tpl.id,
          text: '이 디자인 사용하기 →',
          onclick: () => hooks.onSelectTemplate(tpl.id, { enterEditor: true }),
        }),
      ]),
    ]));
  });
  wrap.appendChild(grid);

  return wrap;
}

export function renderStudioInlineTemplateBar(hooks) {
  const curStyle = (hooks.getData() && hooks.getData().web_style) || '';
  const curTpl = TEMPLATE_BY_ID[curStyle] || TEMPLATE_BY_ID[hooks.getActiveTemplateId()] || null;
  return h('div', { class: 'tpl12-inline-bar', id: 'studio-inline-template-bar' }, [
    h('div', { class: 'tpl12-inline-copy' }, [
      h('span', { class: 'badge ok', style: 'margin-left:0', text: curTpl ? `현재 템플릿: ${curTpl.num}. ${curTpl.name}` : '편집 디자인 3.0 적용 중' }),
      h('span', { class: 'tpl12-inline-sub', text: curTpl ? curTpl.structureDiff : '12종 전문 학회 템플릿으로 언제든 원고 손실 없이 디자인만 바꿀 수 있습니다.' }),
    ]),
    h('div', { class: 'row', style: 'gap:6px;margin:0;flex-wrap:wrap' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-studio-open-12gallery',
        text: '전문 학회 템플릿 12종 갤러리 · 비교 열기',
        onclick: () => {
          galleryUiState.modalOpen = true;
          galleryUiState.fullscreenId = '';
          hooks.onRerenderModals();
        },
      }),
    ]),
  ]);
}

export function renderTemplateGalleryModal(hooks) {
  if (!galleryUiState.modalOpen) return null;
  const close = () => {
    galleryUiState.modalOpen = false;
    galleryUiState.fullscreenId = '';
    galleryUiState.compareViewOpen = false;
    hooks.onRerenderModals();
  };

  const curStyle = (hooks.getData() && hooks.getData().web_style) || '';
  const activeTplId = TEMPLATE_BY_ID[curStyle] ? curStyle : (hooks.getActiveTemplateId() || 'tpl-05-speaker-workshop');
  const recId = hooks.getRecommendedTemplateId() || 'tpl-05-speaker-workshop';
  const dev = galleryUiState.device;
  const userTitle = ((hooks.getData() && hooks.getData().title && hooks.getData().title.ko) || '').trim();

  const toggleCompare = (tplId) => {
    const idx = galleryUiState.compareIds.indexOf(tplId);
    if (idx >= 0) {
      galleryUiState.compareIds.splice(idx, 1);
      if (galleryUiState.compareIds.length === 0) galleryUiState.compareViewOpen = false;
    } else {
      if (galleryUiState.compareIds.length >= 2) galleryUiState.compareIds.shift();
      galleryUiState.compareIds.push(tplId);
      if (galleryUiState.compareIds.length === 2) galleryUiState.compareViewOpen = true;
    }
    hooks.onRerenderModals();
  };

  if (galleryUiState.fullscreenId && TEMPLATE_BY_ID[galleryUiState.fullscreenId]) {
    const fsTpl = TEMPLATE_BY_ID[galleryUiState.fullscreenId];
    const fsIdx = TEMPLATES_12.findIndex((x) => x.id === fsTpl.id);
    const fsFrame = h('iframe', {
      class: 'tpl12-fs-iframe' + (dev === 'mobile' ? ' is-mobile' : ''),
      title: `${fsTpl.num}. ${fsTpl.name} 전체화면 미리보기`,
      sandbox: 'allow-scripts',
    });
    setTimeout(() => enqueueTemplatePreviewHtml(fsTpl, hooks, fsFrame), 0);

    return h('div', {
      class: 'studio-modal-backdrop tpl12-modal-backdrop is-fullscreen',
      id: 'template-gallery-fullscreen-modal',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': `${fsTpl.name} 전체화면 미리보기`,
    }, [
      h('div', { class: 'tpl12-fs-shell' }, [
        h('header', { class: 'tpl12-fs-bar' }, [
          h('div', { class: 'row', style: 'gap:10px;margin:0;align-items:center' }, [
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              text: '← 12종 갤러리로 돌아가기',
              onclick: () => { galleryUiState.fullscreenId = ''; hooks.onRerenderModals(); },
            }),
            h('strong', { style: 'font-size:15.5px', text: `${fsTpl.num}. ${fsTpl.name} (${fsTpl.enName})` }),
            h('span', { class: 'home-rec-chip', text: fsTpl.structureDiff }),
          ]),
          h('div', { class: 'row', style: 'gap:8px;margin:0;align-items:center' }, [
            h('div', { class: 'seg', role: 'group', 'aria-label': '기기 화면 전환' }, [
              h('button', {
                type: 'button',
                'aria-pressed': dev === 'pc' ? 'true' : 'false',
                text: 'PC 화면',
                onclick: () => { galleryUiState.device = 'pc'; hooks.onRerenderModals(); },
              }),
              h('button', {
                type: 'button',
                'aria-pressed': dev === 'mobile' ? 'true' : 'false',
                text: '스마트폰 화면',
                onclick: () => { galleryUiState.device = 'mobile'; hooks.onRerenderModals(); },
              }),
            ]),
            fsIdx > 0 ? h('button', {
              type: 'button',
              class: 'mini ghost',
              text: '◀ 이전 디자인',
              onclick: () => { galleryUiState.fullscreenId = TEMPLATES_12[fsIdx - 1].id; hooks.onRerenderModals(); },
            }) : null,
            fsIdx < TEMPLATES_12.length - 1 ? h('button', {
              type: 'button',
              class: 'mini ghost',
              text: '다음 디자인 ▶',
              onclick: () => { galleryUiState.fullscreenId = TEMPLATES_12[fsIdx + 1].id; hooks.onRerenderModals(); },
            }) : null,
            h('button', {
              type: 'button',
              class: 'btn-sm btn-primary-studio',
              text: '이 디자인 사용하기 →',
              onclick: () => {
                close();
                hooks.onSelectTemplate(fsTpl.id, { enterEditor: true });
              },
            }),
            h('button', { type: 'button', class: 'btn-sm ghost', text: '닫기 ✕', onclick: close }),
          ]),
        ]),
        h('div', { class: 'tpl12-fs-stage' }, [fsFrame]),
      ]),
    ]);
  }

  const filtered = galleryUiState.activeCategory === 'all'
    ? TEMPLATES_12
    : TEMPLATES_12.filter((t) => t.category === galleryUiState.activeCategory);

  let bodyNode = null;
  if (galleryUiState.compareViewOpen && galleryUiState.compareIds.length >= 1) {
    const cmpList = galleryUiState.compareIds.map((id) => TEMPLATE_BY_ID[id]).filter(Boolean);
    if (cmpList.length === 1) {
      const fallbackSecond = TEMPLATES_12.find((t) => t.id !== cmpList[0].id) || TEMPLATES_12[0];
      cmpList.push(fallbackSecond);
    }
    const cols = cmpList.map((tpl) => {
      const fr = h('iframe', {
        class: 'tpl12-cmp-iframe' + (dev === 'mobile' ? ' is-mobile' : ''),
        title: `${tpl.num}. ${tpl.name} 비교 미리보기`,
        sandbox: 'allow-scripts',
        'data-cmp-loaded': '0',
      });
      setTimeout(() => enqueueTemplatePreviewHtml(tpl, hooks, fr, () => fr.setAttribute('data-cmp-loaded', '1')), 0);
      return h('div', { class: 'tpl12-cmp-col', 'data-compare-col': tpl.id }, [
        h('div', { class: 'tpl12-cmp-col-head' }, [
          h('div', { style: 'min-width:0;flex:1' }, [
            h('div', { class: 'row', style: 'gap:6px;margin:0 0 4px' }, [
              h('span', { class: 'home-rec-chip', text: `${tpl.num} · ${tpl.categoryLabel}` }),
              recId === tpl.id ? h('span', { class: 'badge ok', text: '추천' }) : null,
            ]),
            h('h3', { style: 'margin:0;font-size:16.5px', text: `${tpl.name} (${tpl.enName})` }),
            h('p', { style: 'margin:3px 0 0;font-size:12.3px;color:var(--muted)', text: `구조 특징: ${tpl.structureDiff}` }),
          ]),
          h('button', {
            type: 'button',
            class: 'btn-sm btn-primary-studio',
            text: '이 디자인 사용하기 →',
            onclick: () => {
              close();
              hooks.onSelectTemplate(tpl.id, { enterEditor: true });
            },
          }),
        ]),
        h('div', { class: 'tpl12-cmp-frame-wrap' }, [fr]),
      ]);
    });
    bodyNode = h('div', { class: 'tpl12-cmp-wrap', id: 'template-side-by-side-compare' }, [
      h('div', { class: 'tpl12-cmp-banner' }, [
        h('span', { text: '두 템플릿의 첫 화면 위계, 연사·시간표 배치, 모바일 구성을 실제 렌더링 화면으로 나란히 비교합니다.' }),
        h('div', { class: 'row', style: 'gap:6px;margin:0' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '← 전체 12종 목록으로',
            onclick: () => { galleryUiState.compareViewOpen = false; hooks.onRerenderModals(); },
          }),
          h('button', {
            type: 'button',
            class: 'mini ghost',
            text: '비교 초기화',
            onclick: () => { galleryUiState.compareIds = []; galleryUiState.compareViewOpen = false; hooks.onRerenderModals(); },
          }),
        ]),
      ]),
      h('div', { class: 'tpl12-cmp-grid' }, cols),
    ]);
  } else {
    const cards = filtered.map((tpl) => {
      const isCur = activeTplId === tpl.id;
      const isRec = recId === tpl.id || tpl.featuredHome;
      const inCmp = galleryUiState.compareIds.includes(tpl.id);
      const liveFrame = h('iframe', {
        class: 'tpl12-live-thumb-frame',
        title: `${tpl.num}. ${tpl.name} 실화면 축소 미리보기`,
        sandbox: 'allow-scripts',
        tabindex: '-1',
        'data-thumb-loaded': '0',
      });
      const fallbackCover = renderMiniArchitectureBanner(tpl, userTitle);
      setTimeout(() => enqueueTemplatePreviewHtml(tpl, hooks, liveFrame, () => {
        liveFrame.setAttribute('data-thumb-loaded', '1');
        liveFrame.classList.add('is-ready');
        fallbackCover.style.display = 'none';
      }), 15);

      return h('article', {
        class: 'tpl12-gallery-card' + (isCur ? ' is-current' : '') + (inCmp ? ' is-comparing' : ''),
        'data-gallery-tpl-id': tpl.id,
      }, [
        h('div', {
          class: 'tpl12-thumb-viewport' + (dev === 'mobile' ? ' is-mobile-vp' : ''),
          onclick: () => { galleryUiState.fullscreenId = tpl.id; hooks.onRerenderModals(); },
          title: '클릭하면 전체화면 미리보기로 크게 확인합니다',
        }, [
          fallbackCover,
          hooks.isEngineReady() ? liveFrame : null,
          h('span', { class: 'tpl12-zoom-pill', text: '크게 보기 ⤢' }),
        ]),
        h('div', { class: 'tpl12-card-body' }, [
          h('div', { class: 'tpl12-card-badges' }, [
            h('span', { class: 'tpl12-num-tag', text: tpl.num }),
            h('span', { class: 'tpl12-cat-tag', text: tpl.categoryLabel }),
            isRec ? h('span', { class: 'home-rec-chip', text: recId === tpl.id ? '맞춤 추천' : '추천' }) : null,
            isCur ? h('span', { class: 'badge ok', text: '현재 선택됨' }) : null,
          ]),
          h('h3', { class: 'tpl12-card-title', text: tpl.name }),
          h('div', { class: 'tpl12-card-en', text: tpl.enName }),
          h('p', { class: 'tpl12-card-rationale', text: tpl.rationale }),
          h('div', { class: 'tpl12-card-diff', text: `구조: ${tpl.structureDiff}` }),
          h('div', { class: 'tpl12-gallery-actions' }, [
            h('button', {
              type: 'button',
              class: 'mini ghost',
              text: '전체화면',
              onclick: () => { galleryUiState.fullscreenId = tpl.id; hooks.onRerenderModals(); },
            }),
            h('button', {
              type: 'button',
              class: 'mini' + (inCmp ? '' : ' ghost'),
              'aria-pressed': inCmp ? 'true' : 'false',
              text: inCmp ? '✓ 비교 선택됨' : '다른 디자인과 비교',
              onclick: () => toggleCompare(tpl.id),
            }),
            h('button', {
              type: 'button',
              class: 'btn-sm btn-primary-studio tpl12-gallery-use-btn',
              'data-gallery-use': tpl.id,
              text: '이 디자인 사용하기',
              onclick: () => {
                close();
                hooks.onSelectTemplate(tpl.id, { enterEditor: true });
              },
            }),
          ]),
        ]),
      ]);
    });
    bodyNode = h('div', { class: 'tpl12-gallery-grid', id: 'template-12-gallery-grid' }, cards);
  }

  return h('div', {
    class: 'studio-modal-backdrop tpl12-modal-backdrop',
    id: 'template-12-gallery-modal-backdrop',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'tpl12-gallery-heading',
    onclick: (ev) => { if (ev.target === ev.currentTarget) close(); },
  }, [
    h('div', { class: 'tpl12-modal-card', id: 'template-12-gallery-modal' }, [
      h('header', { class: 'tpl12-modal-head' }, [
        h('div', {}, [
          h('span', { class: 'starter-eyebrow', text: '국내외 실제 학술행사 구조 분석 기반 · 12종 독립 조판 시스템' }),
          h('h2', { id: 'tpl12-gallery-heading', style: 'margin:2px 0 0;font-size:21px', text: '전문 학회 홈페이지 템플릿 12종 갤러리' }),
          h('p', { style: 'margin:4px 0 0;font-size:13.2px;color:var(--muted)', text: '단순 색상 변경이 아니라 표지·연사·시간표·신청 기한 배치가 행사 성격에 맞게 각각 다릅니다. 디자인을 바꿔도 입력한 내 행사 정보는 100% 보존됩니다.' }),
        ]),
        h('div', { class: 'row', style: 'gap:8px;margin:0;align-items:center;flex-wrap:wrap' }, [
          h('div', { class: 'seg', role: 'group', 'aria-label': '갤러리 미리보기 기기 전환' }, [
            h('button', {
              type: 'button',
              id: 'btn-tpl12-dev-pc',
              'aria-pressed': dev === 'pc' ? 'true' : 'false',
              text: 'PC 미리보기',
              onclick: () => { galleryUiState.device = 'pc'; hooks.onRerenderModals(); },
            }),
            h('button', {
              type: 'button',
              id: 'btn-tpl12-dev-mobile',
              'aria-pressed': dev === 'mobile' ? 'true' : 'false',
              text: '모바일 미리보기',
              onclick: () => { galleryUiState.device = 'mobile'; hooks.onRerenderModals(); },
            }),
          ]),
          h('button', {
            type: 'button',
            class: 'btn-sm' + (galleryUiState.compareViewOpen ? '' : ' ghost'),
            id: 'btn-tpl12-open-compare',
            disabled: galleryUiState.compareIds.length === 0 ? true : null,
            text: `디자인 나란히 비교 (${galleryUiState.compareIds.length}/2)`,
            onclick: () => {
              galleryUiState.compareViewOpen = !galleryUiState.compareViewOpen;
              hooks.onRerenderModals();
            },
          }),
          h('button', { type: 'button', class: 'btn-sm ghost', id: 'btn-close-tpl12-gallery', text: '닫기 ✕', onclick: close }),
        ]),
      ]),

      h('nav', { class: 'tpl12-cat-bar', 'aria-label': '템플릿 분류 필터' }, TEMPLATE_CATEGORIES.map((cat) =>
        h('button', {
          type: 'button',
          class: 'tpl12-cat-pill' + (galleryUiState.activeCategory === cat.id && !galleryUiState.compareViewOpen ? ' is-on' : ''),
          'data-tpl-cat': cat.id,
          onclick: () => {
            galleryUiState.activeCategory = cat.id;
            galleryUiState.compareViewOpen = false;
            hooks.onRerenderModals();
          },
        }, [cat.label])
      )),

      bodyNode,
    ]),
  ]);
}
