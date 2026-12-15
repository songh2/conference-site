// fields.js 의 정의대로 입력 양식을 그리고, 입력하면 데이터(conference.json 객체)를 바로 고친다.
import { putAsset, assetUrl, assets } from './engine.js';
import { resolveFieldGuide } from './field_guides.js';

export function getPath(obj, path) {
  let o = obj;
  for (const k of path) { if (o == null) return undefined; o = o[k]; }
  return o;
}
export function setPath(obj, path, val) {
  let o = obj;
  for (let i = 0; i < path.length - 1; i++) {
    const k = path[i];
    if (o[k] == null || typeof o[k] !== 'object') o[k] = typeof path[i + 1] === 'number' ? [] : {};
    o = o[k];
  }
  o[path[path.length - 1]] = val;
}
export function h(tag, attrs, children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v; // 고정 아이콘·문구에만 쓴다(사용자 입력에는 쓰지 않음)
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of [].concat(children || [])) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

let uid = 0;
const nextId = () => 'f' + (++uid);
const tl = (o) => (o && typeof o === 'object' ? (o.ko || o.en || '') : (o || ''));

// 한글 음절(가~힣)을 국립국어원 로마자 표기 기본 음가로 풀어 주소용 이름(slug)·연사 id 를 자동 생성한다.
const CHO = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const JUNG = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const JONG = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'p', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];

export function romanizeSlug(s, maxLen = 36) {
  let out = '';
  const str = String(s || '').trim();
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const n = code - 0xac00;
      out += CHO[Math.floor(n / 588)] + JUNG[Math.floor((n % 588) / 28)] + JONG[n % 28];
    } else {
      out += str[i];
    }
  }
  return out
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen)
    .replace(/-+$/g, '');
}

export function slugify(s) {
  return romanizeSlug(s, 40);
}

// 사용자가 직접 입력하지 않은 slug / 연사 id 만 자동 갱신하기 위한 메모리 추적표 (JSON 파일에는 저장하지 않음)
const autoSlugMap = new WeakMap();
const autoSpeakerIdMap = new WeakMap();

export function makeAutoSlug(root) {
  if (!root || typeof root !== 'object') return '';
  const en = (root.title && root.title.en) || (root.short_title && root.short_title.en) || '';
  const ko = (root.title && root.title.ko) || (root.short_title && root.short_title.ko) || '';
  let base = romanizeSlug(en.trim() || ko.trim(), 32);
  if (/^\d+$/.test(base)) base = 'conf-' + base;
  if (!base && root.dates && /^\d{4}/.test(root.dates.start || '') && (en.trim() || ko.trim())) {
    base = 'workshop-' + root.dates.start.slice(0, 4);
  }
  return base;
}

export function makeAutoSpeakerId(sp, speakers) {
  if (!sp || typeof sp !== 'object') return '';
  const en = (sp.name && sp.name.en) || '';
  const ko = (sp.name && sp.name.ko) || '';
  let base = romanizeSlug(en.trim() || ko.trim(), 28);
  if (!base) return '';
  if (/^\d+$/.test(base)) base = 'sp-' + base;
  const used = new Set((speakers || []).filter((x) => x && x !== sp && x.id).map((x) => x.id));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export function syncAutoIdentifiers(root, path) {
  const res = { slugChanged: false, speakerIdChanged: null };
  if (!root || !Array.isArray(path)) return res;
  if (path[0] === 'title' || path[0] === 'short_title' || (path[0] === 'dates' && path[1] === 'start')) {
    const cur = root.slug || '';
    if (cur === '' || cur === autoSlugMap.get(root)) {
      const next = makeAutoSlug(root);
      if (next && next !== cur) {
        root.slug = next;
        autoSlugMap.set(root, next);
        res.slugChanged = true;
      }
    }
  }
  if (path[0] === 'speakers' && typeof path[1] === 'number' && path[2] === 'name') {
    const idx = path[1];
    const sp = (root.speakers || [])[idx];
    if (sp) {
      const cur = sp.id || '';
      if (cur === '' || cur === autoSpeakerIdMap.get(sp)) {
        const next = makeAutoSpeakerId(sp, root.speakers);
        if (next && next !== cur) {
          const prev = cur;
          sp.id = next;
          autoSpeakerIdMap.set(sp, next);
          if (prev) {
            for (const day of root.program || []) {
              for (const it of (day && day.items) || []) {
                if (it && it.speaker_id === prev) it.speaker_id = next;
              }
            }
          }
          res.speakerIdChanged = { index: idx, id: next };
        }
      }
    }
  }
  return res;
}

function markManualIdentifier(root, path, val) {
  if (path.length === 1 && path[0] === 'slug') {
    if (!val) autoSlugMap.delete(root);
    else autoSlugMap.set(root, '__manual__');
  } else if (path.length === 3 && path[0] === 'speakers' && path[2] === 'id') {
    const sp = (root.speakers || [])[path[1]];
    if (sp) {
      if (!val) autoSpeakerIdMap.delete(sp);
      else autoSpeakerIdMap.set(sp, '__manual__');
    }
  }
}

const KIND_DEFAULT_TITLES = {
  talk: { ko: '강연', en: 'Talk' },
  registration: { ko: '등록', en: 'Registration' },
  break: { ko: '휴식', en: 'Break' },
  meal: { ko: '식사', en: 'Meal' },
  social: { ko: '만찬', en: 'Banquet' },
  meeting: { ko: '회의', en: 'Meeting' },
  other: { ko: '기타 일정', en: 'Session' },
};
const AUTO_TITLE_SET = new Set(Object.values(KIND_DEFAULT_TITLES).map((v) => `${v.ko}|${v.en}`).concat(['|']));

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function hasMeaningfulValue(v) {
  if (v == null || v === '' || v === false) return false;
  if (typeof v === 'number') return !Number.isNaN(v);
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.some(hasMeaningfulValue);
  if (typeof v === 'object') return Object.values(v).some(hasMeaningfulValue);
  return false;
}

function label(f, id) {
  return h('label', { class: 'f-label', for: id }, [f.label, f.required ? h('span', { class: 'req', title: '필수', text: ' *' }) : null]);
}
function help(f) { return f.help ? h('div', { class: 'f-help', text: f.help }) : null; }
function pathAttr(path) { return path && path.length ? path.join('.') : null; }

// ---------------------------------------------------------------------------
export function renderFields(container, fields, ctx, basePath) {
  for (const f of fields) container.appendChild(renderField(f, ctx, basePath || []));
}

const fieldTips = {
  slug: '홈페이지 주소 끝에 붙는 이름입니다. 예를 들어 spring-2027처럼 영문과 숫자, 붙임표를 사용하세요. 공개 후에는 유지하세요.',
  short_title: '상단 메뉴에 들어갈 짧은 이름입니다. 휴대폰에서 한 줄로 읽히는지 확인하세요.',
  subtitle: '행사명 아래에 이번 행사의 핵심 주제를 한 문장으로 적으세요.',
  start: '달력에서 행사 첫날을 선택하세요. 사전행사가 있다면 본행사 시작일과 구분하세요.',
  end: '행사가 끝나는 날입니다. 시작일보다 앞선 날짜가 아닌지 확인하세요.',
  timezone: '한국에서 열리면 Asia/Seoul을 사용하세요. 해외 행사라면 현지 시간대를 확인하세요.',
  time: '예를 들어 09:30–10:20처럼 시작과 끝을 24시간제로 적고 앞 순서와 겹치는지 확인하세요.',
  room: '참가자가 찾아갈 건물명과 호실을 함께 적으세요. 예를 들어 연구관 301호입니다.',
  speaker_id: '먼저 연사를 추가한 뒤 해당 발표자를 선택하세요. 시간표에서 이름을 눌러 연결을 확인하세요.',
  abstract: '발표자가 제공한 초록을 붙여 넣고 줄바꿈과 수식이 맞는지 확인하세요.',
  form_url: '참가자용 신청 링크를 복사하세요. 로그아웃한 창에서 직접 열어 편집 화면이 나오지 않는지 확인하세요.',
  endpoint: '내장 신청서를 쓸 때만 배포한 웹 앱 주소를 넣으세요. 시트 편집 링크와 구분하세요.',
  privacy_notice: '실제로 수집하는 정보, 이용 목적과 보관 기간을 담당자와 확인한 뒤 작성하세요.',
  portrait_consent: '사진을 홈페이지에 공개해도 된다는 동의를 받은 경우에만 선택하세요.',
  alt: '이미지를 볼 수 없는 분을 위해 로고의 기관명이나 사진의 핵심 내용을 짧게 적으세요.',
  email: '공개 가능한 업무용 주소를 넣고 철자와 도메인을 확인하세요.',
  site_url: '공개될 홈페이지 전체 주소를 https://부터 넣으세요. 게시 후 QR 코드로 직접 열어보세요.',
  map_url: '지도에서 정확한 행사장 핀을 선택하고 공유 링크를 복사하세요.',
  affiliation: '발표자가 확인한 소속 기관과 부서명을 적으세요.',
  fee: '참가비와 납부 방법을 함께 적으세요. 무료로 확정된 경우에는 무료라고 적으세요.',
  directions: '가까운 역이나 정류장부터 행사장 입구까지 이동 순서대로 적으세요.',
};
const typeTips = {
  bi: '한국어와 영어를 각각 작성하고 미리보기에서 언어를 전환해 두 표기를 확인하세요.',
  bitext: '언어별로 문단을 나누어 적고 휴대폰에서도 문단 길이가 적절한지 확인하세요.',
  check: '이 기능을 사용할 때만 선택하세요. 선택을 해제하면 다시 꺼집니다.',
  number: '표시된 단위를 확인하고 숫자만 입력하세요.',
  date: '달력에서 날짜를 선택하고 연도와 월을 다시 확인하세요.',
  select: '목록에서 한 가지를 선택하세요. 미리보기에서 결과를 비교하며 바꿀 수 있습니다.',
  list: '추가 버튼으로 한 건씩 입력하세요. 삭제하기 전에 대상 항목을 확인하세요.',
  bilist: '한 항목씩 추가하고 같은 내용의 한국어와 영어를 한 쌍으로 맞추세요.',
  asset: '공개해도 되는 파일만 선택하세요. 내보낸 폴더에서 해당 파일이 열리는지 확인하세요.',
  color: '색상표에서 고른 뒤 배경과 글자가 또렷하게 구분되는지 확인하세요.',
  theme: '색상 견본을 선택하고 미리보기에서 본문과 버튼의 가독성을 확인하세요.',
  days: '프로그램에서 날짜를 먼저 만든 뒤 해당하는 날을 선택하세요.',
  speakerRef: '연사 목록에 먼저 이름을 등록하고 해당 발표와 연결하세요.',
  slides: '공개 허락을 받은 최종 발표자료를 선택하고 링크가 열리는지 확인하세요.',
};
const LIST_CONTEXT_LABELS = {
  speakers: '연사',
  program: '일정 날짜',
  items: '시간표 항목',
  committees: '위원회',
  members: '위원',
  contact: '문의처',
  routes: '경로 카드',
  steps: '이동 단계',
  legend: '범례',
  attendance_options: '참석 구분',
  notices: '공지',
  downloads: '자료',
  gallery: '사진',
  sponsors: '지원 기관',
  credits: '기관 표기',
  _slides: '발표자료',
};

export function describePathContext(path) {
  if (!Array.isArray(path) || !path.length) return '';
  const parts = [];
  for (let i = 0; i < path.length; i++) {
    if (typeof path[i] === 'number' && i > 0) {
      const parentKey = String(path[i - 1]);
      const noun = LIST_CONTEXT_LABELS[parentKey] || parentKey;
      parts.push(`${path[i] + 1}번째 ${noun}`);
    }
  }
  return parts.join(' · ');
}

let externalGuideResolver = null;
export function registerFieldGuideResolver(fn) {
  externalGuideResolver = typeof fn === 'function' ? fn : null;
}

function addWritingGuide(el, f, path, ctx) {
  if (!el || !f.label || f.type === 'group') return;
  const id = nextId();
  const ctxPrefix = describePathContext(path);
  const fullLabel = ctxPrefix ? `${ctxPrefix} · ${f.label}` : f.label;
  const customSpec = externalGuideResolver ? externalGuideResolver(f, path, ctx) : null;

  const titleTip = f.key === 'title' && (path.length === 1
    ? '공식 행사명을 적으세요. 예를 들어 2027 봄 학술대회입니다. 날짜와 장소는 별도 칸에 입력하세요.'
    : '공식 프로그램에 적힌 제목을 옮기고 발표 순서와 대조하세요.');
  const fallbackTip = titleTip || fieldTips[f.key] || typeTips[f.type] || f.placeholder ||
    ('확정된 ' + f.label + ' 내용을 원문과 대조한 뒤 입력하세요. 미정인 선택 항목은 비워 두세요.');

  if (customSpec && customSpec.brief && !f.help && !el.querySelector(':scope > .f-help')) {
    const briefEl = h('div', { class: 'f-help f-brief-guide', text: customSpec.brief });
    const head0 = el.querySelector(':scope > .f-list-head');
    if (head0) head0.after(briefEl);
    else el.appendChild(briefEl);
  }

  let detailBody;
  if (customSpec && customSpec.purpose) {
    detailBody = h('div', { id, class: 'writing-guide-body' }, [
      h('p', { class: 'wg-line' }, [h('b', { text: '용도: ' }), customSpec.purpose]),
      customSpec.example ? h('p', { class: 'wg-line' }, [h('b', { text: '입력 예시: ' }), customSpec.example]) : null,
      h('p', { class: 'wg-line' }, [h('b', { text: '필수 여부·빈칸 동작: ' }), customSpec.requiredInfo || (f.required ? '필수 항목입니다. 비워 두면 배포 ZIP 생성 전 점검에서 안내합니다.' : '선택 항목입니다. 비워 두면 공개 화면에서 해당 요소가 자동으로 생략됩니다.')]),
      customSpec.verify ? h('p', { class: 'wg-line' }, [h('b', { text: '확인 방법: ' }), customSpec.verify]) : null,
      customSpec.mistake ? h('p', { class: 'wg-line' }, [h('b', { text: '자주 하는 실수·복구: ' }), customSpec.mistake]) : null,
    ].filter(Boolean));
  } else {
    detailBody = h('p', { id, text: fallbackTip });
  }

  const guide = h('details', { class: 'writing-guide' }, [
    h('summary', { text: '작성 방법', 'aria-label': fullLabel + ' 작성 방법' }),
    detailBody,
  ]);
  const head = el.querySelector(':scope > .f-list-head');
  const afterBrief = el.querySelector(':scope > .f-brief-guide');
  if (head) (afterBrief || head).after(guide);
  else el.appendChild(guide);
  if (!head) el.querySelectorAll('input:not([type=hidden]),textarea,select').forEach((input) => {
    input.setAttribute('aria-describedby', [input.getAttribute('aria-describedby'), id].filter(Boolean).join(' '));
    if (f.type === 'bi' || f.type === 'bitext') {
      const langTxt = (input.previousElementSibling && input.previousElementSibling.textContent) || '';
      input.setAttribute('aria-label', `${fullLabel} (${langTxt})`.trim());
    } else if (!input.getAttribute('aria-label') && ctxPrefix) {
      input.setAttribute('aria-label', fullLabel);
    }
  });
}

function renderField(f, ctx, base) {
  const path = f.key == null ? base.slice() : base.concat([f.key]);
  const R = RENDER[f.type];
  if (!R) return h('div', { class: 'f-error', text: '알 수 없는 항목 형식: ' + f.type });
  const el = R(f, ctx, path, base);
  addWritingGuide(el, f, path, ctx);
  const dp = pathAttr(f.key == null && f.id ? base.concat([f.id]) : path);
  if (el && dp && !el.getAttribute('data-path')) el.setAttribute('data-path', dp);
  return el;
}

function syncDomAfterAuto(el, root, autoRes) {
  const scope = el && el.closest ? (el.closest('#panel') || el.ownerDocument) : null;
  if (!scope || !scope.querySelectorAll) return;
  if (autoRes.slugChanged) {
    scope.querySelectorAll('[data-path="slug"] input.f-input').forEach((inp) => {
      if (inp !== el) inp.value = root.slug || '';
    });
    scope.querySelectorAll('[data-slug-live]').forEach((node) => {
      node.textContent = root.slug || '(행사명을 입력하면 자동 생성됩니다)';
    });
  }
  if (autoRes.speakerIdChanged) {
    const { index, id } = autoRes.speakerIdChanged;
    scope.querySelectorAll(`[data-path="speakers.${index}.id"] input.f-input`).forEach((inp) => {
      if (inp !== el) inp.value = id;
    });
  }
  if (autoRes.speakerIdChanged || (el && el._inSpeakerName)) {
    scope.querySelectorAll('select.speaker-ref-select').forEach((sel) => {
      if (sel._refreshOptions) sel._refreshOptions();
    });
  }
}

function syncSiblingBiTitle(el, titlePath, nextTitle) {
  const cardBody = el && el.closest ? el.closest('.card-body') : null;
  if (!cardBody || !cardBody.querySelector) return;
  const biWrap = cardBody.querySelector(`[data-path="${titlePath.join('.')}"]`);
  if (!biWrap) return;
  const inputs = biWrap.querySelectorAll('input.f-input, textarea.f-input');
  if (inputs[0]) inputs[0].value = nextTitle.ko || '';
  if (inputs[1]) inputs[1].value = nextTitle.en || '';
}

function onEdit(ctx, path, el) {
  const autoRes = syncAutoIdentifiers(ctx.root(), path);
  syncDomAfterAuto(el, ctx.root(), autoRes);
  ctx.changed(path);
  // 이 입력이 들어 있는 카드들의 제목(요약)을 다시 쓴다
  let n = el;
  while (n) { if (n._updateSummary) n._updateSummary(); n = n.parentElement; }
}

const RENDER = {
  text(f, ctx, path) {
    const id = nextId();
    const input = h('input', { id, type: 'text', class: 'f-input', placeholder: f.placeholder || '', value: getPath(ctx.root(), path) ?? '' });
    input.addEventListener('input', () => {
      const val = input.value;
      setPath(ctx.root(), path, val);
      markManualIdentifier(ctx.root(), path, val.trim());
      onEdit(ctx, path, input);
    });
    return h('div', { class: 'field' }, [label(f, id), input, help(f)]);
  },
  textarea(f, ctx, path) {
    const id = nextId();
    const ta = h('textarea', { id, class: 'f-input', rows: 4, placeholder: f.placeholder || '' });
    ta.value = getPath(ctx.root(), path) ?? '';
    ta.addEventListener('input', () => { setPath(ctx.root(), path, ta.value); onEdit(ctx, path, ta); });
    return h('div', { class: 'field' }, [label(f, id), ta, help(f)]);
  },
  number(f, ctx, path) {
    const id = nextId();
    const v = getPath(ctx.root(), path);
    const input = h('input', { id, type: 'number', step: 'any', class: 'f-input f-short', value: v == null ? '' : v });
    input.addEventListener('input', () => { setPath(ctx.root(), path, input.value === '' ? null : Number(input.value)); onEdit(ctx, path, input); });
    return h('div', { class: 'field' }, [label(f, id), input, help(f)]);
  },
  date(f, ctx, path) {
    const id = nextId();
    const v = getPath(ctx.root(), path) ?? '';
    const useDate = !v || ISO.test(v);
    const input = h('input', { id, type: useDate ? 'date' : 'text', class: 'f-input f-short', value: v, placeholder: 'YYYY-MM-DD' });
    input.addEventListener('input', () => { setPath(ctx.root(), path, input.value); onEdit(ctx, path, input); });
    return h('div', { class: 'field' }, [label(f, id), input, help(f)]);
  },
  color(f, ctx, path) {
    const id = nextId();
    const raw = String(getPath(ctx.root(), path) || '#1b3b86');
    const safeHex = HEX_COLOR.test(raw) ? raw : '#1b3b86';
    const picker = h('input', { type: 'color', class: 'f-color', value: safeHex, 'aria-label': f.label + ' 색상 선택기' });
    const text = h('input', { id, type: 'text', class: 'f-input f-short f-mono', value: raw, placeholder: '#1b3b86' });
    picker.addEventListener('input', () => { text.value = picker.value; setPath(ctx.root(), path, picker.value); onEdit(ctx, path, picker); });
    text.addEventListener('input', () => {
      if (HEX_COLOR.test(text.value.trim())) picker.value = text.value.trim();
      setPath(ctx.root(), path, text.value.trim());
      onEdit(ctx, path, text);
    });
    return h('div', { class: 'field' }, [label(f, id), h('div', { class: 'color-row' }, [picker, text]), help(f)]);
  },
  select(f, ctx, path) {
    const id = nextId();
    const v = getPath(ctx.root(), path);
    const opts = f.options.slice();
    if (v != null && v !== '' && !opts.some((o) => o[0] === v)) opts.push([v, String(v)]);
    const sel = h('select', { id, class: 'f-input f-short' }, opts.map(([val, lab]) => h('option', { value: val, text: lab })));
    sel.value = v == null || v === '' ? opts[0][0] : v;
    sel.addEventListener('change', () => {
      setPath(ctx.root(), path, sel.value);
      if (path.length === 5 && path[0] === 'program' && path[2] === 'items' && path[4] === 'kind') {
        const itemPath = path.slice(0, 4);
        const curTitle = getPath(ctx.root(), itemPath.concat(['title'])) || { ko: '', en: '' };
        const sig = `${(curTitle.ko || '').trim()}|${(curTitle.en || '').trim()}`;
        const def = KIND_DEFAULT_TITLES[sel.value];
        if (def && AUTO_TITLE_SET.has(sig)) {
          const nextTitle = { ko: def.ko, en: def.en };
          setPath(ctx.root(), itemPath.concat(['title']), nextTitle);
          syncSiblingBiTitle(sel, itemPath.concat(['title']), nextTitle);
        }
      }
      onEdit(ctx, path, sel);
    });
    return h('div', { class: 'field' }, [label(f, id), sel, help(f)]);
  },
  check(f, ctx, path) {
    const id = nextId();
    const cb = h('input', { id, type: 'checkbox' });
    cb.checked = !!getPath(ctx.root(), path);
    cb.addEventListener('change', () => { setPath(ctx.root(), path, cb.checked); onEdit(ctx, path, cb); });
    return h('div', { class: 'field field-check' }, [cb, h('label', { for: id, text: f.label }), help(f)]);
  },
  bi(f, ctx, path) { return biField(f, ctx, path, !!f.multiline); },
  bitext(f, ctx, path) { return biField(f, ctx, path, true, 5); },

  group(f, ctx, path, base) {
    if (f.collapsible) {
      const key = 'grp:' + (f.key == null ? base.concat([f.id || f.label]).join('.') : path.join('.'));
      const filled = f.ignoreFilled ? false : (f.key == null
        ? (f.fields || []).some((sf) => hasMeaningfulValue(getPath(ctx.root(), base.concat([sf.key]))))
        : hasMeaningfulValue(getPath(ctx.root(), path)));
      const det = h('details', { class: 'f-group f-collapse' });
      if (ctx.openSet.has(key) || filled) det.open = true;
      det.addEventListener('toggle', () => { if (det.open) ctx.openSet.add(key); else ctx.openSet.delete(key); });
      const rightBadge = f.liveSlug
        ? h('span', { class: 'badge ok f-mono', 'data-slug-live': '1', text: ctx.root().slug || '자동 생성 대기' })
        : (filled ? h('span', { class: 'badge ok', text: '입력됨' }) : h('span', { class: 'f-collapse-hint', text: '펼치기' }));
      det.appendChild(h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: f.label }),
        rightBadge,
      ]));
      const body = h('div', { class: 'f-collapse-body' });
      renderFields(body, f.fields, ctx, path);
      det.appendChild(body);
      return det;
    }
    const box = h('fieldset', { class: 'f-group' }, [h('legend', { text: f.label })]);
    renderFields(box, f.fields, ctx, path);
    return box;
  },

  list(f, ctx, path) {
    const wrap = h('div', { class: 'f-list' });
    const items = getPath(ctx.root(), path);
    const arr = Array.isArray(items) ? items : [];
    const head = h('div', { class: 'f-list-head' }, [h('h3', { text: f.label }), h('span', { class: 'count', text: arr.length + '개' })]);
    wrap.appendChild(head);
    if (f.help) wrap.appendChild(help(f));
    arr.forEach((item, i) => {
      const ip = path.concat([i]);
      const key = ip.join('.');
      const det = h('details', { class: 'card', 'data-path': key });
      if (ctx.openSet.has(key)) det.open = true;
      det.addEventListener('toggle', () => { if (det.open) ctx.openSet.add(key); else ctx.openSet.delete(key); });
      const sum = h('summary', {}, [h('span', { class: 'card-no', text: String(i + 1) }), h('span', { class: 'card-title' })]);
      const titleEl = sum.querySelector('.card-title');
      det._updateSummary = () => { titleEl.textContent = f.summary ? f.summary(getPath(ctx.root(), ip) || {}) : '항목 ' + (i + 1); };
      det._updateSummary();
      const tools = h('div', { class: 'card-tools' }, [
        h('button', { type: 'button', class: 'mini', title: '위로 이동', 'aria-label': '위로 이동', text: '↑', disabled: i === 0 ? true : null, onclick: (e) => { e.preventDefault(); move(ctx, path, i, i - 1); } }),
        h('button', { type: 'button', class: 'mini', title: '아래로 이동', 'aria-label': '아래로 이동', text: '↓', disabled: i === arr.length - 1 ? true : null, onclick: (e) => { e.preventDefault(); move(ctx, path, i, i + 1); } }),
        h('button', { type: 'button', class: 'mini', title: '이 항목 복제', 'aria-label': '이 항목 복제', text: '복제', onclick: (e) => { e.preventDefault(); const list = getPath(ctx.root(), path); const copy = JSON.parse(JSON.stringify(list[i])); if (path.length === 1 && path[0] === 'speakers') { copy.id = ''; copy.id = makeAutoSpeakerId(copy, list); } list.splice(i + 1, 0, copy); ctx.openSet.add(path.concat([i + 1]).join('.')); ctx.changed(path, { structure: true }); } }),
        h('button', { type: 'button', class: 'mini danger', title: '이 항목 삭제', 'aria-label': `${f.label} ${i + 1}번째 항목 삭제`, text: '삭제', onclick: (e) => { e.preventDefault(); if (confirm('이 항목을 지울까요?')) { getPath(ctx.root(), path).splice(i, 1); remapOpenSetOnRemove(ctx.openSet, path, i); ctx.changed(path, { structure: true }); } } }),
      ]);
      sum.appendChild(tools);
      det.appendChild(sum);
      const body = h('div', { class: 'card-body' });
      renderFields(body, f.item, ctx, ip);
      det.appendChild(body);
      wrap.appendChild(det);
    });
    wrap.appendChild(h('button', {
      type: 'button', class: 'btn-add', text: '+ ' + (f.addLabel || '추가'),
      onclick: () => {
        let list = getPath(ctx.root(), path);
        if (!Array.isArray(list)) { list = []; setPath(ctx.root(), path, list); }
        list.push(f.newItem ? f.newItem() : {});
        ctx.openSet.add(path.concat([list.length - 1]).join('.'));
        ctx.changed(path, { structure: true });
      },
    }));
    return wrap;
  },

  bilist(f, ctx, path) {
    const arr = Array.isArray(getPath(ctx.root(), path)) ? getPath(ctx.root(), path) : [];
    const wrap = h('div', { class: 'f-list' }, [h('div', { class: 'f-list-head' }, [h('h3', { text: f.label }), h('span', { class: 'count', text: arr.length + '개' })])]);
    if (f.help) wrap.appendChild(help(f));
    arr.forEach((v, i) => {
      const row = h('div', { class: 'bilist-row', 'data-path': path.concat([i]).join('.') });
      row.appendChild(biField({ label: (i + 1) + '.', placeholder: f.placeholder || '' }, ctx, path.concat([i]), false));
      row.appendChild(h('div', { class: 'card-tools bilist-tools' }, [
        h('button', { type: 'button', class: 'mini', title: '위로 이동', 'aria-label': '위로 이동', text: '↑', disabled: i === 0 ? true : null, onclick: () => moveSimple(ctx, path, i, i - 1) }),
        h('button', { type: 'button', class: 'mini', title: '아래로 이동', 'aria-label': '아래로 이동', text: '↓', disabled: i === arr.length - 1 ? true : null, onclick: () => moveSimple(ctx, path, i, i + 1) }),
        h('button', { type: 'button', class: 'mini danger', title: '삭제', 'aria-label': '삭제', text: '삭제', onclick: () => { getPath(ctx.root(), path).splice(i, 1); ctx.changed(path, { structure: true }); } }),
      ]));
      wrap.appendChild(row);
    });
    wrap.appendChild(h('button', {
      type: 'button', class: 'btn-add', text: '+ ' + (f.addLabel || '문구 추가'),
      onclick: () => {
        let a = getPath(ctx.root(), path);
        if (!Array.isArray(a)) { a = []; setPath(ctx.root(), path, a); }
        a.push({ ko: '', en: '' });
        ctx.changed(path, { structure: true });
      },
    }));
    return wrap;
  },

  asset(f, ctx, path, base) { return assetField(f, ctx, path, base); },

  speakerRef(f, ctx, path) {
    const id = nextId();
    const sel = h('select', { id, class: 'f-input speaker-ref-select' });
    const buildOptions = () => {
      const curVal = getPath(ctx.root(), path) || '';
      const sp = (ctx.root().speakers || []).filter((s) => s && s.id);
      const isWizard = ctx.mode === 'wizard';
      const opts = [['', '(연사 선택 안 함 — 직접 입력)']].concat(sp.map((s) => {
        const nm = tl(s.name) || s.id;
        const aff = tl(s.affiliation);
        const lab = isWizard
          ? (aff ? `${nm} · ${aff}` : nm)
          : `${nm} (${s.id})`;
        return [s.id, lab];
      }));
      if (curVal && !sp.some((s) => s.id === curVal)) opts.push([curVal, curVal + ' (연사 목록에 없음)']);
      sel.innerHTML = '';
      opts.forEach(([val, lab]) => sel.appendChild(h('option', { value: val, text: lab })));
      sel.value = curVal;
    };
    sel._refreshOptions = buildOptions;
    buildOptions();
    sel.addEventListener('change', () => {
      setPath(ctx.root(), path, sel.value);
      if (sel.value && path.length === 5 && path[0] === 'program' && path[2] === 'items' && path[4] === 'speaker_id') {
        const itemPath = path.slice(0, 4);
        const curTitle = getPath(ctx.root(), itemPath.concat(['title'])) || { ko: '', en: '' };
        if (!(curTitle.ko || '').trim() && !(curTitle.en || '').trim()) {
          const nextTitle = { ko: '강연', en: 'Talk' };
          setPath(ctx.root(), itemPath.concat(['title']), nextTitle);
          syncSiblingBiTitle(sel, itemPath.concat(['title']), nextTitle);
        }
      }
      onEdit(ctx, path, sel);
    });
    return h('div', { class: 'field' }, [label(f, id), sel, help(f)]);
  },

  days(f, ctx, path) {
    const cur = Array.isArray(getPath(ctx.root(), path)) ? getPath(ctx.root(), path) : [];
    const progDays = (ctx.root().program || []).map((d) => d && d.date).filter((d) => d && ISO.test(d));
    const all = Array.from(new Set(progDays.concat(cur))).sort();
    const box = h('div', { class: 'field' }, [h('div', { class: 'f-label', text: f.label })]);
    if (!all.length) box.appendChild(h('div', { class: 'f-help', text: ctx.mode === 'wizard' ? '먼저 "일정·연사" 단계에서 날짜를 넣으면 여기에서 고를 수 있습니다.' : '먼저 "프로그램" 탭에서 날짜를 넣으면 여기에서 고를 수 있습니다.' }));
    const row = h('div', { class: 'chips' });
    all.forEach((d) => {
      const id = nextId();
      const cb = h('input', { id, type: 'checkbox' });
      cb.checked = cur.includes(d);
      cb.addEventListener('change', () => {
        const now = new Set(Array.isArray(getPath(ctx.root(), path)) ? getPath(ctx.root(), path) : []);
        if (cb.checked) now.add(d); else now.delete(d);
        setPath(ctx.root(), path, Array.from(now).sort());
        onEdit(ctx, path, cb);
      });
      row.appendChild(h('span', { class: 'chip' }, [cb, h('label', { for: id, text: d })]));
    });
    box.appendChild(row);
    return box;
  },

  slides(f, ctx, path, base) {
    const raw = getPath(ctx.root(), path);
    const list = Array.isArray(raw) ? raw.map((x) => (typeof x === 'string' ? { url: x } : x)) : (raw ? [{ url: raw }] : []);
    const wrap = h('div', { class: 'f-list' }, [h('div', { class: 'f-list-head' }, [h('h3', { text: f.label })])]);
    const save = (arr) => {
      // 라벨 없는 파일 하나면 원래처럼 문자열로 둔다
      if (arr.length === 1 && !tl(arr[0].label)) setPath(ctx.root(), path, arr[0].url || '');
      else if (!arr.length) setPath(ctx.root(), path, '');
      else setPath(ctx.root(), path, arr);
    };
    const tmp = { _slides: list }; // 모든 줄이 같은 목록을 고친다
    const tctx = { ...ctx, root: () => tmp, changed: () => { save(tmp._slides); ctx.changed(path); } };
    list.forEach((sl, i) => {
      const row = h('div', { class: 'slide-row' });
      row.appendChild(biField({ label: '이름 (비우면 "발표자료")' }, tctx, ['_slides', i, 'label'], false));
      const speakerId = (getPath(ctx.root(), base) || {}).id;
      row.appendChild(assetField({ label: '파일 또는 링크', accept: '.pdf,application/pdf,*/*', dir: 'slides', fixedName: speakerId ? speakerId + (i ? '-' + (i + 1) : '') : null }, tctx, ['_slides', i, 'url'], ['_slides', i]));
      row.appendChild(h('button', { type: 'button', class: 'mini danger', text: '삭제', 'aria-label': '발표자료 삭제', onclick: () => { list.splice(i, 1); save(list); ctx.changed(path, { structure: true }); } }));
      wrap.appendChild(row);
    });
    wrap.appendChild(h('button', { type: 'button', class: 'btn-add', text: '+ 발표자료 추가', onclick: () => { list.push({ label: { ko: '', en: '' }, url: '' }); setPath(ctx.root(), path, list); ctx.changed(path, { structure: true }); } }));
    return wrap;
  },

  theme(f, ctx, path) {
    const box = h('div', { class: 'field' }, [h('div', { class: 'f-label', text: f.label })]);
    const cur = getPath(ctx.root(), path);
    const curId = typeof cur === 'string' ? cur : (cur && cur.preset) || '';
    if (cur && typeof cur === 'object') box.appendChild(h('div', { class: 'note', text: ctx.mode === 'wizard' ? '지금은 직접 추천받은 맞춤 배색이 적용되어 있습니다. 아래 카드를 누르면 해당 대학 기본 배색으로 바뀝니다.' : '지금은 색을 직접 지정한 테마입니다(JSON 직접 편집 탭에서 보기). 아래에서 고르면 프리셋으로 바뀝니다.' }));
    const themes = ctx.themes || [];
    if (!themes.length) { box.appendChild(h('div', { class: 'f-help', text: '테마 목록은 파이썬 엔진이 준비되면 나타납니다.' })); return box; }
    const groups = [['snu', '서울대학교'], ['generic', '일반']];
    const ST = { official: '공식값', extracted: '홈페이지 배색', generic: '일반', draft: '초안' };
    for (const [g, gl] of groups) {
      const list = themes.filter((t) => (t.group || 'generic') === g || (g === 'generic' && !['snu'].includes(t.group)));
      if (!list.length) continue;
      box.appendChild(h('div', { class: 'theme-group', text: gl }));
      const grid = h('div', { class: 'theme-grid' });
      list.forEach((t) => {
        const name = (t.name && (t.name.ko || t.name.en)) || t.id;
        const b = h('button', { type: 'button', class: 'theme-card' + (t.id === curId || (!curId && t.id === 'default') ? ' on' : ''), title: t.id, 'aria-pressed': t.id === curId ? 'true' : 'false' }, [
          h('span', { class: 'sw' }, [h('i', { style: `background:${t.deep || t.primary}` }), h('i', { style: `background:${t.primary}` }), h('i', { style: `background:${t.accent}` })]),
          h('span', { class: 'tn', text: /^서울대학교\s*\(/.test(name) ? '서울대학교 공통' : (name.replace(/^서울대학교\s*/, '') || name) }),
          h('span', { class: 'ts', text: ST[t.status] || t.status }),
        ]);
        b.addEventListener('click', () => { setPath(ctx.root(), path, t.id); ctx.changed(path, { structure: true }); });
        grid.appendChild(b);
      });
      box.appendChild(grid);
    }
    box.appendChild(h('div', { class: 'f-help', text: '"홈페이지 배색"은 각 단과대학 홈페이지 화면에서 읽은 색이며 공식 색이 아닙니다. 서울대 공통·공과대학은 UI 가이드의 공식값입니다.' }));
    return box;
  },
};

function biField(f, ctx, path, multi, rows) {
  const v = getPath(ctx.root(), path);
  const cur = v && typeof v === 'object' ? v : { ko: v || '', en: '' };
  const isSpeakerName = path.length === 3 && path[0] === 'speakers' && path[2] === 'name';
  const wrap = h('div', { class: 'field field-bi' }, [h('div', { class: 'f-label' }, [f.label, f.required ? h('span', { class: 'req', text: ' *' }) : null])]);
  const cols = h('div', { class: 'bi-cols' });
  for (const lang of ['ko', 'en']) {
    const id = nextId();
    const el = multi ? h('textarea', { id, class: 'f-input', rows: rows || 2, placeholder: lang === 'ko' ? (f.placeholder || '') : '' }) : h('input', { id, type: 'text', class: 'f-input', placeholder: lang === 'ko' ? (f.placeholder || '') : '' });
    el.value = cur[lang] || '';
    if (isSpeakerName) el._inSpeakerName = true;
    el.addEventListener('input', () => {
      const now = getPath(ctx.root(), path);
      const obj = now && typeof now === 'object' ? now : { ko: now || '', en: '' };
      obj[lang] = el.value;
      setPath(ctx.root(), path, obj);
      onEdit(ctx, path, el);
    });
    cols.appendChild(h('div', { class: 'bi-col' }, [h('label', { class: 'lang', for: id, text: lang === 'ko' ? '한국어' : 'English' }), el]));
  }
  wrap.appendChild(cols);
  if (f.help) wrap.appendChild(help(f));
  return wrap;
}

function assetField(f, ctx, path, base) {
  const id = nextId();
  const v = getPath(ctx.root(), path) || '';
  const input = h('input', { id, type: 'text', class: 'f-input', value: v, placeholder: '파일 올리기 버튼을 누르거나 웹 주소 입력' });
  const thumb = h('span', { class: 'thumb' });
  const focusPos = () => {
    const item = base ? getPath(ctx.root(), base) || {} : {};
    const fc = item.photo_focus || 'center';
    return fc === 'top' ? 'center 18%' : (fc === 'bottom' ? 'center 82%' : 'center 50%');
  };
  const showThumb = () => {
    thumb.innerHTML = '';
    const p = input.value;
    const a = assets.get(p);
    if (a && /^image\//.test(a.type)) {
      if ((f.crop34 || f.dir === 'speakers') && base) {
        const img = h('img', {
          src: assetUrl(p),
          alt: '3:4 크롭 미리보기',
          style: `width:78px;height:104px;aspect-ratio:3/4;object-fit:cover;object-position:${focusPos()};border-radius:6px;border:1px solid #cbd5e1;display:inline-block;vertical-align:middle`,
        });
        const ctrls = h('span', { style: 'display:inline-flex;gap:4px;margin-left:8px;vertical-align:middle;align-items:center' }, [
          h('span', { style: 'font-size:0.78rem;color:#475569', text: '3:4 크롭 위치:' }),
          ...[['top', '위'], ['center', '중앙'], ['bottom', '아래']].map(([pos, lab]) => h('button', {
            type: 'button',
            class: 'mini',
            text: lab,
            onclick: () => {
              setPath(ctx.root(), base.concat(['photo_focus']), pos);
              img.style.objectPosition = focusPos();
              onEdit(ctx, base.concat(['photo_focus']), input);
            },
          })),
        ]);
        thumb.append(img, ctrls);
      } else {
        thumb.appendChild(h('img', { src: assetUrl(p), alt: '' }));
      }
    } else if (a) thumb.appendChild(h('span', { class: 'file-tag', text: '파일 준비됨 (' + (a.name || p) + ')' }));
    else if (p.startsWith('assets/')) thumb.appendChild(h('span', { class: 'file-tag warn', text: '파일 없음 — 올려 주세요' }));
  };
  showThumb();
  input.addEventListener('input', () => { setPath(ctx.root(), path, input.value); showThumb(); onEdit(ctx, path, input); });
  const file = h('input', { type: 'file', accept: f.accept || '*/*', class: 'hidden-file' });
  file.addEventListener('change', async () => {
    const fl = file.files && file.files[0];
    if (!fl) return;
    const ext = (fl.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
    const item = base ? getPath(ctx.root(), base) || {} : {};
    let stem = f.fixedName || (f.nameFrom && slugify(item[f.nameFrom])) || slugify(fl.name.replace(/\.[^.]+$/, '')) || 'file';
    const dir = f.dir ? f.dir + '/' : '';
    const p = `assets/${dir}${stem}.${ext}`;
    await putAsset(p, new Uint8Array(await fl.arrayBuffer()), fl.type, fl.name);
    input.value = p;
    setPath(ctx.root(), path, p);
    showThumb();
    onEdit(ctx, path, input);
    file.value = '';
  });
  const pick = h('button', { type: 'button', class: 'btn-sm', text: '파일 올리기', onclick: () => file.click() });
  const clear = h('button', { type: 'button', class: 'btn-sm ghost', text: '비우기', onclick: () => { input.value = ''; setPath(ctx.root(), path, ''); showThumb(); onEdit(ctx, path, input); } });
  return h('div', { class: 'field field-asset' }, [label(f, id), h('div', { class: 'asset-row' }, [input, pick, clear, file]), thumb, help(f)]);
}

function remapOpenSetOnSwap(openSet, listPath, i, j) {
  if (!openSet) return;
  const prefix = listPath.join('.') + '.';
  const next = new Set();
  for (const k of openSet) {
    if (!k.startsWith(prefix)) { next.add(k); continue; }
    const rest = k.slice(prefix.length);
    const m = rest.match(/^(\d+)(\..*|$)/);
    if (!m) { next.add(k); continue; }
    const idx = Number(m[1]);
    const tail = m[2] || '';
    if (idx === i) next.add(`${prefix}${j}${tail}`);
    else if (idx === j) next.add(`${prefix}${i}${tail}`);
    else next.add(k);
  }
  openSet.clear();
  for (const k of next) openSet.add(k);
}

function remapOpenSetOnRemove(openSet, listPath, removedIdx) {
  if (!openSet) return;
  const prefix = listPath.join('.') + '.';
  const next = new Set();
  for (const k of openSet) {
    if (!k.startsWith(prefix)) { next.add(k); continue; }
    const rest = k.slice(prefix.length);
    const m = rest.match(/^(\d+)(\..*|$)/);
    if (!m) { next.add(k); continue; }
    const idx = Number(m[1]);
    const tail = m[2] || '';
    if (idx === removedIdx) continue;
    if (idx > removedIdx) next.add(`${prefix}${idx - 1}${tail}`);
    else next.add(k);
  }
  openSet.clear();
  for (const k of next) openSet.add(k);
}

function move(ctx, path, i, j) {
  const list = getPath(ctx.root(), path);
  if (!Array.isArray(list) || j < 0 || j >= list.length) return;
  const [x] = list.splice(i, 1);
  list.splice(j, 0, x);
  remapOpenSetOnSwap(ctx.openSet, path, i, j);
  ctx.openSet.add(path.concat([j]).join('.'));
  ctx.changed(path, { structure: true });
}

function moveSimple(ctx, path, i, j) {
  const list = getPath(ctx.root(), path);
  if (!Array.isArray(list) || j < 0 || j >= list.length) return;
  const [x] = list.splice(i, 1);
  list.splice(j, 0, x);
  ctx.changed(path, { structure: true });
}
