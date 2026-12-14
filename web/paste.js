// API 키 없이 동작하는 복사·붙여넣기 보조 도구(미리보기·수정 표 포함) 및 검사 결과 쉬운 행정 안내 변환기
import { h, makeAutoSpeakerId } from './form.js';

const KIND_OPTS = [
  ['talk', '강연'],
  ['registration', '등록·접수'],
  ['break', '휴식'],
  ['meal', '식사'],
  ['social', '만찬·친교'],
  ['meeting', '개회·회의'],
  ['other', '기타'],
];

const KIND_DEFAULTS = {
  talk: { ko: '강연', en: 'Talk' },
  registration: { ko: '등록', en: 'Registration' },
  break: { ko: '휴식', en: 'Break' },
  meal: { ko: '식사', en: 'Meal' },
  social: { ko: '만찬', en: 'Banquet' },
  meeting: { ko: '개회 및 안내', en: 'Opening' },
  other: { ko: '기타 일정', en: 'Session' },
};

const SAMPLE_SPEAKERS = [
  '김수리\t서울대학교 수리과학부\t타원곡선과 모듈러 형식의 산술\tSuri Kim',
  '박해석\t고등과학원 수학부\t비선형 편미분방정식의 정칙성\tHaeseok Park',
  '이지하 (연세대학교 수학과) - 사교 위상수학 입문',
].join('\n');

const SAMPLE_SCHEDULE = [
  '09:30-10:00\t등록 및 안내',
  '10:00-11:00\t김수리 (서울대학교)\t타원곡선과 모듈러 형식의 산술',
  '11:00-11:20\t휴식 (다과)',
  '11:20-12:20\t박해석 (고등과학원)\t비선형 편미분방정식의 정칙성',
  '12:20-13:50\t점심 식사',
].join('\n');

const HAS_KO = /[가-힣]/;
const HAS_EN = /[A-Za-z]/;
const CLEAN_BULLET = /^\s*(?:[-•*▪▫▶▷]|(?:\(?\d+\)?[.)]))\s*/;

function splitBilingualName(raw) {
  const s = String(raw || '').trim();
  if (!s) return { ko: '', en: '' };
  const m = s.match(/^(.+?)\s*\(([A-Za-z][A-Za-z .'-]{1,60})\)\s*$/);
  if (m && HAS_KO.test(m[1])) return { ko: m[1].trim(), en: m[2].trim() };
  const m2 = s.match(/^([A-Za-z][A-Za-z .'-]{1,60})\s*\((.+?[가-힣].*?)\)\s*$/);
  if (m2) return { ko: m2[2].trim(), en: m2[1].trim() };
  if (HAS_KO.test(s)) return { ko: s, en: '' };
  return { ko: s, en: s };
}

function isSpeakerHeader(cols) {
  const joined = cols.map((c) => c.trim().toLowerCase()).join('|');
  const hits = ['이름', '성명', '연사', '발표자', '소속', '강연', '제목', 'name', 'speaker', 'affiliation', 'title'];
  let n = 0;
  for (const k of hits) if (joined.includes(k)) n++;
  return n >= 2 && !/\d{1,2}:\d{2}/.test(joined);
}

// ---------------------------------------------------------------- 1. 연사 명단 문자열 분석
export function parseSpeakersText(rawText) {
  const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const rows = [];
  let headerMap = null;

  lines.forEach((line, idx) => {
    const hasTab = line.includes('\t');
    const hasPipe = !hasTab && line.includes('|');
    if (hasTab || hasPipe) {
      const sep = hasTab ? '\t' : '|';
      const cols = line.split(sep).map((c) => c.trim()).filter((c, i, a) => !(hasPipe && (i === 0 || i === a.length - 1) && c === ''));
      if (!cols.length) return;
      if (idx === 0 && isSpeakerHeader(cols)) {
        headerMap = {};
        cols.forEach((c, ci) => {
          const lc = c.toLowerCase();
          if (/영문\s*(이름|성명)|english\s*name|name\s*\(en/i.test(lc)) headerMap.nameEn = ci;
          else if (/이름|성명|연사|발표자|^name$|^speaker$/i.test(lc) && headerMap.name == null) headerMap.name = ci;
          else if (/소속|기관|대학|affiliation|institution/i.test(lc) && headerMap.aff == null) headerMap.aff = ci;
          else if (/제목|강연|발표\s*주제|title|talk|topic/i.test(lc) && headerMap.title == null) headerMap.title = ci;
          else if (/이메일|메일|email|e-mail/i.test(lc) && headerMap.email == null) headerMap.email = ci;
        });
        return;
      }
      if (headerMap && headerMap.name != null) {
        const nm = splitBilingualName(cols[headerMap.name] || '');
        const enCol = headerMap.nameEn != null ? (cols[headerMap.nameEn] || '').trim() : '';
        rows.push({
          include: true,
          nameKo: nm.ko,
          nameEn: enCol || nm.en,
          affKo: headerMap.aff != null ? (cols[headerMap.aff] || '').trim() : '',
          titleKo: headerMap.title != null ? (cols[headerMap.title] || '').trim() : '',
          email: headerMap.email != null ? (cols[headerMap.email] || '').trim() : '',
        });
        return;
      }
      const nm = splitBilingualName(cols[0] || '');
      const fourth = (cols[3] || '').trim();
      const fourthIsEmail = fourth.includes('@');
      const fourthIsEnName = !fourthIsEmail && fourth && !HAS_KO.test(fourth) && HAS_EN.test(fourth) && fourth.split(/\s+/).length <= 4;
      rows.push({
        include: true,
        nameKo: nm.ko,
        nameEn: fourthIsEnName ? fourth : nm.en,
        affKo: (cols[1] || '').trim(),
        titleKo: (cols[2] || '').trim(),
        email: fourthIsEmail ? fourth : ((cols[4] || '').includes('@') ? cols[4].trim() : ''),
      });
      return;
    }

    // 자유 형식 한 줄: "1. 김수리 (서울대학교) - 타원곡선 개론" 또는 "김수리 / 서울대 / 제목"
    const clean = line.replace(CLEAN_BULLET, '').trim();
    if (!clean) return;
    if (clean.includes(' / ')) {
      const parts = clean.split(/\s+\/\s+/);
      const nm = splitBilingualName(parts[0]);
      rows.push({ include: true, nameKo: nm.ko, nameEn: nm.en, affKo: parts[1] || '', titleKo: parts.slice(2).join(' / '), email: '' });
      return;
    }
    const dashMatch = clean.match(/^(.+?)\s+(?:[-–—:]|·)\s+(.+)$/);
    const left = dashMatch ? dashMatch[1].trim() : clean;
    const titlePart = dashMatch ? dashMatch[2].trim() : '';
    const paren = left.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (paren) {
      const nm = splitBilingualName(paren[1]);
      rows.push({ include: true, nameKo: nm.ko, nameEn: nm.en, affKo: paren[2].trim(), titleKo: titlePart, email: '' });
      return;
    }
    const comma = left.split(/\s*,\s*/);
    const nm = splitBilingualName(comma[0]);
    rows.push({ include: true, nameKo: nm.ko, nameEn: nm.en, affKo: comma.slice(1).join(', '), titleKo: titlePart, email: '' });
  });

  return rows.filter((r) => r.nameKo || r.nameEn || r.titleKo);
}

// ---------------------------------------------------------------- 2. 시간표 문자열 분석
function normalizeTimeRange(raw) {
  const m = String(raw || '').trim().match(/^(\d{1,2}:\d{2})(?:\s*[–\-~∼]\s*(\d{1,2}:\d{2}))?/);
  if (!m) return '';
  const pad = (t) => (t.length === 4 ? '0' + t : t);
  return m[2] ? `${pad(m[1])}–${pad(m[2])}` : pad(m[1]);
}

function detectDateHeader(line, baseYear) {
  const s = line.trim().replace(/^[#*\-[\s]+|[\]\s]+$/g, '');
  const iso = s.match(/^(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})(?:일|\b)/);
  if (iso && s.length <= 36 && !/\d{1,2}:\d{2}/.test(s)) {
    return `${iso[1]}-${String(Number(iso[2])).padStart(2, '0')}-${String(Number(iso[3])).padStart(2, '0')}`;
  }
  const md = s.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (md && s.length <= 32 && !/\d{1,2}:\d{2}/.test(s)) {
    const y = baseYear || new Date().getFullYear();
    return `${y}-${String(Number(md[1])).padStart(2, '0')}-${String(Number(md[2])).padStart(2, '0')}`;
  }
  return null;
}

function guessKind(text) {
  const s = String(text || '').toLowerCase();
  if (/등록|접수|registration|check-in/.test(s)) return 'registration';
  if (/휴식|다과|커피|티타임|coffee|tea\s*break|\bbreak\b/.test(s)) return 'break';
  if (/점심|중식|석식|조식|식사|lunch|breakfast|\bmeal\b/.test(s)) return 'meal';
  if (/만찬|리셉션|환영연|친교|banquet|reception|dinner/.test(s)) return 'social';
  if (/개회|폐회|환영사|축사|총회|회의|안내|opening|closing|remarks|meeting/.test(s)) return 'meeting';
  return 'talk';
}

function matchExistingSpeaker(text, speakers) {
  const t = String(text || '').trim();
  if (!t || !Array.isArray(speakers)) return '';
  for (const sp of speakers) {
    if (!sp || !sp.id) continue;
    const ko = (sp.name && sp.name.ko || '').trim();
    const en = (sp.name && sp.name.en || '').trim();
    if ((ko && (t === ko || t.startsWith(ko + ' ') || t.startsWith(ko + '('))) || (en && t.toLowerCase().includes(en.toLowerCase()))) {
      return sp.id;
    }
  }
  return '';
}

function splitSpeakerAndAff(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (m) return { name: m[1].trim(), aff: m[2].trim() };
  return { name: s, aff: '' };
}

export function parseScheduleText(rawText, defaultDate, existingSpeakers = []) {
  const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const baseYear = (defaultDate && /^\d{4}/.test(defaultDate)) ? Number(defaultDate.slice(0, 4)) : new Date().getFullYear();
  let curDate = defaultDate || '';
  const rows = [];

  lines.forEach((line, idx) => {
    const maybeDate = detectDateHeader(line, baseYear);
    if (maybeDate) {
      curDate = maybeDate;
      return;
    }
    if (idx === 0 && /시간|time/i.test(line) && /내용|제목|발표|연사|session|speaker|title/i.test(line) && !/\d{1,2}:\d{2}/.test(line)) {
      return; // 머리글 줄 건너뛰기
    }

    let time = '';
    let colA = '';
    let colB = '';

    if (line.includes('\t') || line.includes('|')) {
      const sep = line.includes('\t') ? '\t' : '|';
      const cols = line.split(sep).map((c) => c.trim()).filter((c, i, a) => !(sep === '|' && (i === 0 || i === a.length - 1) && c === ''));
      let startCol = 0;
      if (cols[0] && /^\d{4}-\d{2}-\d{2}$/.test(cols[0])) {
        curDate = cols[0];
        startCol = 1;
      }
      const tNorm = normalizeTimeRange(cols[startCol] || '');
      if (tNorm) {
        time = tNorm;
        colA = cols[startCol + 1] || '';
        colB = cols.slice(startCol + 2).join(' · ');
      } else {
        colA = cols[startCol] || '';
        colB = cols.slice(startCol + 1).join(' · ');
      }
    } else {
      const clean = line.replace(CLEAN_BULLET, '');
      const tm = clean.match(/^(\d{1,2}:\d{2}(?:\s*[–\-~∼]\s*\d{1,2}:\d{2})?)\s+(.+)$/);
      const rest = tm ? tm[2].trim() : clean;
      if (tm) time = normalizeTimeRange(tm[1]);
      const sepMatch = rest.match(/^(.+?)\s+(?:[-–—|]|\/)\s+(.+)$/);
      if (sepMatch) {
        colA = sepMatch[1].trim();
        colB = sepMatch[2].trim();
      } else {
        colA = rest;
      }
    }

    const combined = [colA, colB].filter(Boolean).join(' ');
    const kind = guessKind(combined);
    let speakerId = '';
    let speakerText = '';
    let titleKo = '';

    if (kind !== 'talk') {
      titleKo = combined || KIND_DEFAULTS[kind].ko;
    } else if (colA && colB) {
      // 두 칸이 있으면 어느 쪽이 연사 이름인지 판별 (기존 연사 매칭 또는 길이·소속 괄호 기준)
      const spFromA = matchExistingSpeaker(colA, existingSpeakers);
      const spFromB = matchExistingSpeaker(colB, existingSpeakers);
      if (spFromA) {
        speakerId = spFromA;
        speakerText = colA;
        titleKo = colB;
      } else if (spFromB) {
        speakerId = spFromB;
        speakerText = colB;
        titleKo = colA;
      } else if (colA.length <= 28 && /\([^)]+\)/.test(colA) || colA.length <= 12) {
        speakerText = colA;
        titleKo = colB;
      } else {
        titleKo = colA;
        speakerText = colB;
      }
    } else {
      const spId = matchExistingSpeaker(colA, existingSpeakers);
      if (spId) {
        speakerId = spId;
        speakerText = colA;
        titleKo = '강연';
      } else {
        const pMatch = colA.match(/^([가-힣]{2,5}|[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*\(([^)]+)\)\s*[:：-]?\s*(.*)$/);
        if (pMatch) {
          speakerText = `${pMatch[1].trim()} (${pMatch[2].trim()})`;
          speakerId = matchExistingSpeaker(pMatch[1], existingSpeakers);
          titleKo = pMatch[3].trim() || '강연';
        } else {
          titleKo = colA;
        }
      }
    }

    rows.push({
      include: true,
      date: curDate,
      time,
      kind,
      speakerId,
      speakerText,
      titleKo: titleKo || (KIND_DEFAULTS[kind] ? KIND_DEFAULTS[kind].ko : '강연'),
    });
  });

  return rows;
}

// ---------------------------------------------------------------- 3. 미리보기·수정 표 UI
export function renderPasteHelper(opts) {
  const { mode = 'both', getRoot, onApplied, toast } = opts;
  let tab = mode === 'program' ? 'program' : 'speakers';
  const det = h('details', { class: 'f-group f-collapse paste-helper' });
  det.appendChild(h('summary', { class: 'f-collapse-sum' }, [
    h('span', { class: 'f-collapse-title', text: mode === 'speakers' ? '엑셀·한글 표·메일에서 연사 명단 복사해 붙여넣기' : mode === 'program' ? '엑셀·한글 표·메일에서 시간표 복사해 붙여넣기' : '엑셀·한글 표·메일에서 시간표·연사 목록 복사해 붙여넣기' }),
    h('span', { class: 'badge ok', text: 'API 키 불필요' }),
  ]));

  const body = h('div', { class: 'f-collapse-body paste-body' });
  det.appendChild(body);

  function paint() {
    body.innerHTML = '';
    if (mode === 'both') {
      const switcher = h('div', { class: 'seg paste-seg', role: 'group', 'aria-label': '붙여넣을 대상 선택' }, [
        h('button', { type: 'button', 'aria-pressed': tab === 'speakers' ? 'true' : 'false', text: '연사 명단 붙여넣기', onclick: () => { tab = 'speakers'; paint(); } }),
        h('button', { type: 'button', 'aria-pressed': tab === 'program' ? 'true' : 'false', text: '시간표 붙여넣기', onclick: () => { tab = 'program'; paint(); } }),
      ]);
      body.appendChild(switcher);
    }

    const isSpk = tab === 'speakers';
    body.appendChild(h('p', { class: 'f-help', text: isSpk
      ? '엑셀·한글 표의 열(이름 / 소속 / 강연 제목)이나 메일 목록을 복사해 붙여넣으세요. 바로 덮어쓰지 않고, 아래에서 표로 먼저 확인하고 직접 다듬은 뒤 반영합니다.'
      : '엑셀·한글 시간표나 메일 본문(예: 10:00-11:00 김수리 타원곡선 개론)을 붙여넣으세요. 아래 미리보기 표에서 눈으로 확인하고 다듬은 뒤 반영합니다.' }));

    const ta = h('textarea', {
      class: 'f-input paste-ta',
      rows: 5,
      placeholder: isSpk ? SAMPLE_SPEAKERS : SAMPLE_SCHEDULE,
    });

    const previewMount = h('div', { class: 'paste-preview-mount' });

    const parseBtn = h('button', {
      type: 'button',
      class: 'btn-sm',
      text: '1단계: 표로 분리해 미리보기',
      onclick: () => {
        if (!ta.value.trim()) {
          toast('먼저 복사한 내용을 위 입력칸에 붙여넣어 주세요.', 'bad');
          return;
        }
        const root = getRoot();
        if (isSpk) {
          const rows = parseSpeakersText(ta.value);
          if (!rows.length) { toast('분리할 연사 항목을 찾지 못했습니다. 한 줄에 한 명씩 적혀 있는지 확인해 주세요.', 'bad'); return; }
          renderSpeakerPreviewTable(previewMount, rows, root, onApplied, toast);
        } else {
          const defDate = ((root.program || [])[0] && root.program[0].date) || (root.dates && root.dates.start) || '';
          const rows = parseScheduleText(ta.value, defDate, root.speakers || []);
          if (!rows.length) { toast('분리할 시간표 줄을 찾지 못했습니다.', 'bad'); return; }
          renderSchedulePreviewTable(previewMount, rows, root, onApplied, toast);
        }
      },
    });

    const sampleBtn = h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      text: '예시 문구 넣어 보기',
      onclick: () => { ta.value = isSpk ? SAMPLE_SPEAKERS : SAMPLE_SCHEDULE; parseBtn.click(); },
    });

    const clearBtn = h('button', {
      type: 'button',
      class: 'btn-sm ghost',
      text: '비우기',
      onclick: () => { ta.value = ''; previewMount.innerHTML = ''; },
    });

    body.append(ta, h('div', { class: 'row' }, [parseBtn, sampleBtn, clearBtn]), previewMount);
  }

  paint();
  return det;
}

function renderSpeakerPreviewTable(mount, rows, root, onApplied, toast) {
  mount.innerHTML = '';
  const box = h('div', { class: 'paste-stage' });
  box.appendChild(h('div', { class: 'msg warn paste-notice', text: '2단계 확인·수정 표: 자동 분리된 결과입니다. 이름·소속·강연 제목이 어긋난 칸이 있으면 표 안에서 직접 고친 뒤 아래 [반영하기] 버튼을 누르세요.' }));

  const tableWrap = h('div', { class: 'paste-table-wrap' });
  const tbody = h('tbody');

  function rebuildRows() {
    tbody.innerHTML = '';
    rows.forEach((r, idx) => {
      const tr = h('tr', { class: r.include ? '' : 'row-off' });
      const cb = h('input', { type: 'checkbox', 'aria-label': `${idx + 1}행 반영 선택` });
      cb.checked = !!r.include;
      cb.addEventListener('change', () => { r.include = cb.checked; tr.className = r.include ? '' : 'row-off'; updateApplyLabel(); });

      const mkInput = (key, ph) => {
        const inp = h('input', { type: 'text', class: 'f-input paste-cell', value: r[key] || '', placeholder: ph });
        inp.addEventListener('input', () => { r[key] = inp.value; });
        return inp;
      };

      tr.append(
        h('td', { class: 'c-chk' }, [cb]),
        h('td', {}, [mkInput('nameKo', '이름(한글)')]),
        h('td', {}, [mkInput('nameEn', '영문 이름(선택)')]),
        h('td', {}, [mkInput('affKo', '소속 기관')]),
        h('td', {}, [mkInput('titleKo', '강연 제목(선택)')]),
        h('td', { class: 'c-act' }, [
          h('button', { type: 'button', class: 'mini danger', text: '삭제', 'aria-label': `${idx + 1}행 삭제`, onclick: () => { rows.splice(idx, 1); rebuildRows(); updateApplyLabel(); } }),
        ]),
      );
      tbody.appendChild(tr);
    });
  }

  const table = h('table', { class: 'paste-table' }, [
    h('thead', {}, [h('tr', {}, [
      h('th', { class: 'c-chk', text: '선택' }),
      h('th', { text: '이름 (한글) *' }),
      h('th', { text: '영문 이름 (선택)' }),
      h('th', { text: '소속 기관' }),
      h('th', { text: '강연 제목' }),
      h('th', { class: 'c-act', text: '' }),
    ])]),
    tbody,
  ]);
  tableWrap.appendChild(table);

  const applyMode = h('select', { class: 'f-input f-short' }, [
    h('option', { value: 'append', text: '기존 연사 목록 뒤에 추가' }),
    h('option', { value: 'replace', text: '기존 연사 목록을 지우고 새로 채우기' }),
  ]);

  const applyBtn = h('button', { type: 'button', class: 'btn' });
  function updateApplyLabel() {
    const cnt = rows.filter((r) => r.include && (r.nameKo.trim() || r.nameEn.trim())).length;
    applyBtn.textContent = `2단계 완료: 확인한 연사 ${cnt}명 반영하기`;
    applyBtn.disabled = cnt === 0;
  }

  applyBtn.addEventListener('click', () => {
    const valid = rows.filter((r) => r.include && (r.nameKo.trim() || r.nameEn.trim()));
    if (!valid.length) return toast('반영할 연사가 없습니다. 이름을 확인해 주세요.', 'bad');
    if (applyMode.value === 'replace' && (root.speakers || []).length && !confirm('기존에 입력된 연사 목록을 비우고 새로 채울까요?')) return;
    if (applyMode.value === 'replace' || !Array.isArray(root.speakers)) root.speakers = [];
    valid.forEach((r) => {
      const ko = r.nameKo.trim() || r.nameEn.trim();
      const en = r.nameEn.trim();
      const sp = {
        id: '',
        name: { ko, en },
        affiliation: { ko: r.affKo.trim(), en: !HAS_KO.test(r.affKo.trim()) ? r.affKo.trim() : '' },
        title: { ko: r.titleKo.trim(), en: !HAS_KO.test(r.titleKo.trim()) ? r.titleKo.trim() : '' },
        abstract: { ko: '', en: '' },
        slides: '',
        url: '',
        email: (r.email || '').trim(),
      };
      sp.id = makeAutoSpeakerId(sp, root.speakers);
      root.speakers.push(sp);
    });
    mount.innerHTML = '';
    onApplied('speakers', `확인한 연사 ${valid.length}명을 목록에 반영했습니다.`);
  });

  const addRowBtn = h('button', {
    type: 'button',
    class: 'btn-sm ghost',
    text: '+ 빈 줄 추가',
    onclick: () => { rows.push({ include: true, nameKo: '', nameEn: '', affKo: '', titleKo: '', email: '' }); rebuildRows(); updateApplyLabel(); },
  });
  const cancelBtn = h('button', { type: 'button', class: 'btn-sm ghost', text: '미리보기 닫기', onclick: () => { mount.innerHTML = ''; } });

  rebuildRows();
  updateApplyLabel();
  box.append(tableWrap, h('div', { class: 'row' }, [addRowBtn, applyMode, applyBtn, cancelBtn]));
  mount.appendChild(box);
}

function renderSchedulePreviewTable(mount, rows, root, onApplied, toast) {
  mount.innerHTML = '';
  const box = h('div', { class: 'paste-stage' });
  box.appendChild(h('div', { class: 'msg warn paste-notice', text: '2단계 확인·수정 표: 시간·구분·연사 연결·내용을 눈으로 확인하고 필요한 칸을 직접 고친 뒤 [반영하기]를 누르세요.' }));

  const fallbackDate = ((root.program || [])[0] && root.program[0].date) || (root.dates && root.dates.start) || '';
  const defaultDateInput = h('input', { type: 'date', class: 'f-input f-short', value: fallbackDate });
  defaultDateInput.addEventListener('change', () => {
    rows.forEach((r) => { if (!r.date) r.date = defaultDateInput.value; });
    rebuildRows();
    updateApplyLabel();
  });

  const autoAddSpeaker = h('input', { type: 'checkbox', id: 'paste-auto-spk' });
  autoAddSpeaker.checked = true;

  const tableWrap = h('div', { class: 'paste-table-wrap' });
  const tbody = h('tbody');

  function speakerOptions() {
    const sp = (root.speakers || []).filter((s) => s && s.id);
    return [['', '(직접 표기 또는 자동 등록)']].concat(sp.map((s) => [s.id, (s.name && (s.name.ko || s.name.en)) || s.id]));
  }

  function rebuildRows() {
    tbody.innerHTML = '';
    const spOpts = speakerOptions();
    rows.forEach((r, idx) => {
      if (!r.date && defaultDateInput.value) r.date = defaultDateInput.value;
      const tr = h('tr', { class: r.include ? '' : 'row-off' });
      const cb = h('input', { type: 'checkbox', 'aria-label': `${idx + 1}행 반영 선택` });
      cb.checked = !!r.include;
      cb.addEventListener('change', () => { r.include = cb.checked; tr.className = r.include ? '' : 'row-off'; updateApplyLabel(); });

      const dtInp = h('input', { type: 'date', class: 'f-input paste-cell', value: r.date || '' });
      dtInp.addEventListener('input', () => { r.date = dtInp.value; updateApplyLabel(); });

      const tmInp = h('input', { type: 'text', class: 'f-input paste-cell paste-time', value: r.time || '', placeholder: '14:00–15:00' });
      tmInp.addEventListener('input', () => { r.time = tmInp.value; });

      const kindSel = h('select', { class: 'f-input paste-cell' }, KIND_OPTS.map(([v, l]) => h('option', { value: v, text: l })));
      kindSel.value = r.kind || 'talk';
      kindSel.addEventListener('change', () => { r.kind = kindSel.value; });

      const spSel = h('select', { class: 'f-input paste-cell' }, spOpts.map(([v, l]) => h('option', { value: v, text: l })));
      spSel.value = r.speakerId || '';
      spSel.addEventListener('change', () => { r.speakerId = spSel.value; });

      const spTxt = h('input', { type: 'text', class: 'f-input paste-cell', value: r.speakerText || '', placeholder: '발표자(소속)' });
      spTxt.addEventListener('input', () => { r.speakerText = spTxt.value; });

      const ttInp = h('input', { type: 'text', class: 'f-input paste-cell', value: r.titleKo || '', placeholder: '강연 제목 또는 일정 내용' });
      ttInp.addEventListener('input', () => { r.titleKo = ttInp.value; updateApplyLabel(); });

      tr.append(
        h('td', { class: 'c-chk' }, [cb]),
        h('td', {}, [dtInp]),
        h('td', {}, [tmInp]),
        h('td', {}, [kindSel]),
        h('td', {}, [spSel]),
        h('td', {}, [spTxt]),
        h('td', {}, [ttInp]),
        h('td', { class: 'c-act' }, [
          h('button', { type: 'button', class: 'mini danger', text: '삭제', 'aria-label': `${idx + 1}행 삭제`, onclick: () => { rows.splice(idx, 1); rebuildRows(); updateApplyLabel(); } }),
        ]),
      );
      tbody.appendChild(tr);
    });
  }

  const table = h('table', { class: 'paste-table' }, [
    h('thead', {}, [h('tr', {}, [
      h('th', { class: 'c-chk', text: '선택' }),
      h('th', { text: '날짜 *' }),
      h('th', { text: '시간' }),
      h('th', { text: '구분' }),
      h('th', { text: '등록 연사 연결' }),
      h('th', { text: '발표자 표기' }),
      h('th', { text: '시간표 내용·제목 *' }),
      h('th', { class: 'c-act', text: '' }),
    ])]),
    tbody,
  ]);
  tableWrap.appendChild(table);

  const applyMode = h('select', { class: 'f-input f-short' }, [
    h('option', { value: 'append', text: '해당 날짜 시간표 뒤에 추가' }),
    h('option', { value: 'replace', text: '해당 날짜의 기존 시간표 교체' }),
  ]);

  const applyBtn = h('button', { type: 'button', class: 'btn' });
  function updateApplyLabel() {
    const cnt = rows.filter((r) => r.include && (r.titleKo.trim() || r.speakerId || r.speakerText.trim())).length;
    applyBtn.textContent = `2단계 완료: 확인한 시간표 ${cnt}건 반영하기`;
    applyBtn.disabled = cnt === 0;
  }

  applyBtn.addEventListener('click', () => {
    const active = rows.filter((r) => r.include && (r.titleKo.trim() || r.speakerId || r.speakerText.trim()));
    if (!active.length) return toast('반영할 시간표 줄이 없습니다.', 'bad');
    const missingDate = active.some((r) => !/^\d{4}-\d{2}-\d{2}$/.test(r.date || ''));
    if (missingDate) return toast('날짜가 비어 있는 줄이 있습니다. 표 위쪽 기본 날짜를 고르거나 각 줄의 날짜를 채워 주세요.', 'bad');

    if (!Array.isArray(root.program)) root.program = [];
    if (!Array.isArray(root.speakers)) root.speakers = [];

    const touchedDates = new Set();
    let newSpeakers = 0;

    active.forEach((r) => {
      const iso = r.date.trim();
      let dayObj = root.program.find((d) => d && d.date === iso);
      if (!dayObj) {
        dayObj = { date: iso, label: { ko: '', en: '' }, tentative: false, note: { ko: '', en: '' }, items: [] };
        root.program.push(dayObj);
      }
      if (applyMode.value === 'replace' && !touchedDates.has(iso)) {
        dayObj.items = [];
        touchedDates.add(iso);
      }

      let spId = r.speakerId || '';
      const rawSpk = (r.speakerText || '').trim();
      const ttl = (r.titleKo || '').trim();

      if (!spId && r.kind === 'talk' && rawSpk && autoAddSpeaker.checked) {
        const parsed = splitSpeakerAndAff(rawSpk);
        const existingId = matchExistingSpeaker(parsed.name, root.speakers);
        if (existingId) {
          spId = existingId;
        } else if (parsed.name) {
          const nm = splitBilingualName(parsed.name);
          const sp = {
            id: '',
            name: nm,
            affiliation: { ko: parsed.aff, en: !HAS_KO.test(parsed.aff) ? parsed.aff : '' },
            title: { ko: ttl === '강연' ? '' : ttl, en: (!HAS_KO.test(ttl) && ttl !== '강연') ? ttl : '' },
            abstract: { ko: '', en: '' },
            slides: '',
            url: '',
            email: '',
          };
          sp.id = makeAutoSpeakerId(sp, root.speakers);
          root.speakers.push(sp);
          spId = sp.id;
          newSpeakers++;
        }
      } else if (spId && r.kind === 'talk' && ttl && ttl !== '강연') {
        const sp = root.speakers.find((s) => s && s.id === spId);
        if (sp && !(sp.title && (sp.title.ko || sp.title.en))) {
          sp.title = { ko: ttl, en: !HAS_KO.test(ttl) ? ttl : '' };
        }
      }

      const defTitle = KIND_DEFAULTS[r.kind] || KIND_DEFAULTS.talk;
      const koTitle = spId ? (ttl || '강연') : (ttl || defTitle.ko);
      const enTitle = !HAS_KO.test(koTitle) && koTitle ? koTitle : defTitle.en;

      dayObj.items.push({
        time: normalizeTimeRange(r.time) || (r.time || '').trim(),
        title: { ko: koTitle, en: enTitle },
        speaker_id: spId,
        speaker: spId ? { ko: '', en: '' } : { ko: rawSpk, en: !HAS_KO.test(rawSpk) ? rawSpk : '' },
        kind: r.kind || 'talk',
        tentative: false,
      });
    });

    root.program.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    mount.innerHTML = '';
    onApplied('program', `확인한 시간표 ${active.length}건을 반영했습니다.` + (newSpeakers ? ` (새 연사 ${newSpeakers}명도 연사 명단에 함께 등록됨)` : ''));
  });

  const addRowBtn = h('button', {
    type: 'button',
    class: 'btn-sm ghost',
    text: '+ 빈 줄 추가',
    onclick: () => { rows.push({ include: true, date: defaultDateInput.value || '', time: '', kind: 'talk', speakerId: '', speakerText: '', titleKo: '강연' }); rebuildRows(); updateApplyLabel(); },
  });
  const cancelBtn = h('button', { type: 'button', class: 'btn-sm ghost', text: '미리보기 닫기', onclick: () => { mount.innerHTML = ''; } });

  rebuildRows();
  updateApplyLabel();
  box.append(
    h('div', { class: 'row paste-opts' }, [
      h('label', {}, ['날짜 없는 줄에 적용할 기본 날짜 ', defaultDateInput]),
      h('span', { class: 'chip' }, [autoAddSpeaker, h('label', { for: 'paste-auto-spk', text: '강연 발표자가 연사 목록에 없으면 연사 명단에도 자동 등록' })]),
    ]),
    tableWrap,
    h('div', { class: 'row' }, [addRowBtn, applyMode, applyBtn, cancelBtn]),
  );
  mount.appendChild(box);
}

// ---------------------------------------------------------------- 4. 검사 메시지 쉬운 행정 용어 변환 및 경로 추출
const FIELD_KO = {
  title: '행사명',
  short_title: '짧은 행사명',
  subtitle: '부제',
  kicker: '제목 위 작은 문구',
  slug: '홈페이지 영문 주소 이름',
  about: '행사 소개글',
  host: '주최·주관',
  footer: '화면 맨 아래 문구',
  accommodation: '숙박 안내',
  sponsors_note: '지원 기관 안내 문구',
  participants_note: '참가자 명단 위 안내 문구',
  participants_url: '참가자 명단 시트 주소',
  site_url: '공개된 홈페이지 주소',
  updated: '최종 수정일',
  'dates.start': '행사 시작일',
  'dates.end': '행사 종료일',
  'dates.display': '화면 표시 일시 문구',
  'venue.name': '장소 기관명',
  'venue.room': '건물·호실',
  'venue.address': '장소 주소',
  'venue.directions': '오시는 길 안내',
  'venue.map_url': '지도 바로가기 링크',
  'venue.campus_map_url': '캠퍼스 배치도 링크',
  'venue.lat': '장소 위도·경도 좌표',
  'venue.campus_map.src': '캠퍼스 안내 그림',
  'venue.campus_map.caption': '캠퍼스 안내 그림 설명',
  web_style: '홈페이지 디자인 시안',
  web_design: '홈페이지 세부 조형 설정',
  'web_design.motif': '첫 화면 선 작도 방식',
  'web_design.seed': '첫 화면 선 결 번호',
  'web_design.accent': '홈페이지 강조색',
  'web_design.focal_point': '대표 사진 초점 위치',
  'registration.timezone': '마감·종료 판정 시간대',
  'hero.image': '첫 화면 대표 사진',
  'logo.src': '상단 기관 로고 파일',
  'logo.alt': '상단 기관 로고 설명',
  'published_poster.image': '홈 하단 포스터 이미지',
  'published_poster.pdf': '홈 하단 포스터 PDF',
  'published_poster.caption': '홈 하단 포스터 설명',
  'abstract_book.file': '초록집 PDF 파일',
  'abstract_book.note': '초록집 안내 문구',
  'registration.deadline': '사전등록 마감일',
  'registration.form_url': '외부 사전등록 신청 링크',
  'registration.endpoint': '구글 시트 등록 양식 접수 주소',
  'registration.privacy_notice': '개인정보 수집·이용 안내문',
  'poster.layout': '포스터 기본 배치',
  'poster.size': '포스터 기본 용지 크기',
  'poster.lang': '포스터 언어',
  'poster.headline': '포스터 제목',
  'poster.kicker': '포스터 제목 위 문구',
  'poster.note': '포스터 강조 안내 문구',
  'poster.image': '포스터 전용 사진',
  'poster.url': '포스터 QR 코드 주소',
  'poster.speaker_id': '강연형 포스터 대상 연사',
};

function humanizeDotPath(dotPath) {
  if (!dotPath) return '';
  if (FIELD_KO[dotPath]) return FIELD_KO[dotPath];
  let m = dotPath.match(/^program\.(\d+)\.items\.(\d+)\.(\w+)$/);
  if (m) {
    const sub = { title: '시간표 내용', time: '시간', speaker_id: '강연 연사 연결', speaker: '발표자 표기', note: '비고' }[m[3]] || m[3];
    return `${Number(m[1]) + 1}번째 날짜의 ${Number(m[2]) + 1}번째 시간표 줄 (${sub})`;
  }
  m = dotPath.match(/^program\.(\d+)(?:\.(\w+))?$/);
  if (m) {
    const sub = { date: '날짜', label: '날짜 제목', note: '날짜 안내 문구' }[m[2]] || '일정';
    return `${Number(m[1]) + 1}번째 날짜 일정 (${sub})`;
  }
  m = dotPath.match(/^speakers\.(\d+)(?:\.(\w+))?/);
  if (m) {
    const sub = { name: '이름', id: '연사 고유 기호', affiliation: '소속', title: '강연 제목', abstract: '초록', url: '홈페이지', email: '이메일', slides: '발표자료', photo: '사진', group: '강연 구분' }[m[2]] || '강연 정보';
    return `${Number(m[1]) + 1}번째 연사 (${sub})`;
  }
  m = dotPath.match(/^venue\.routes\.(\d+)(?:\.steps\.(\d+)|\.card\.(\w+)|\.(\w+))?$/);
  if (m) {
    const idx = Number(m[1]) + 1;
    if (m[2] != null) return `오시는 길 ${idx}번째 경로 카드 (${Number(m[2]) + 1}단계 문구)`;
    if (m[3]) return `오시는 길 ${idx}번째 경로 카드 (택시 안내 칸)`;
    const sub = { title: '경로 제목', steps: '이동 순서', source: '출처 링크', icon: '아이콘', subtitle: '요약', note: '보충 안내' }[m[4]] || '경로 정보';
    return `오시는 길 ${idx}번째 경로 카드 (${sub})`;
  }
  m = dotPath.match(/^committees\.(\d+)\.members\.(\d+)(?:\.(\w+))?$/);
  if (m) return `${Number(m[1]) + 1}번째 위원회의 ${Number(m[2]) + 1}번째 위원 (${m[3] === 'email' ? '이메일' : m[3] === 'affiliation' ? '소속' : '이름'})`;
  m = dotPath.match(/^committees\.(\d+)/);
  if (m) return `${Number(m[1]) + 1}번째 위원회 이름`;
  m = dotPath.match(/^contact\.(\d+)/);
  if (m) return `${Number(m[1]) + 1}번째 문의처`;
  m = dotPath.match(/^registration\.attendance_options\.(\d+)/);
  if (m) return `사전등록 ${Number(m[1]) + 1}번째 참석 구분 선택지`;
  m = dotPath.match(/^sponsors\.(\d+)/);
  if (m) return `${Number(m[1]) + 1}번째 지원·후원 기관`;
  return dotPath;
}

function normalizeRawPath(raw) {
  return String(raw || '')
    .replace(/\[(\d+)\]/g, '.$1')
    .replace(/\/lng$/, '');
}

export function explainCheckItem(rawMsg) {
  const s = String(rawMsg || '').trim();
  let lang = null;
  if (s.includes('영문(en)이 비어 있어')) lang = 'en';
  else if (s.includes('한글(ko)이 비어 있어')) lang = 'ko';

  // 1. 특수 문장 매칭
  if (s.includes('주소용 이름(slug)') || s.includes('홈페이지 영문 주소 이름') || s.startsWith('slug ')) {
    return {
      path: 'slug',
      lang: null,
      label: '홈페이지 영문 주소 이름',
      text: s.startsWith('slug ') ? '홈페이지 영문 주소 이름에는 영문 소문자·숫자·하이픈(-)만 쓸 수 있습니다 (예: ntc2027).' : s,
    };
  }
  if (s.startsWith('dates.end 가 dates.start')) {
    return { path: 'dates.end', lang: null, label: '행사 종료일', text: '행사 종료일이 시작일보다 앞선 날짜로 되어 있습니다. 날짜를 확인해 주세요.' };
  }
  if (s.startsWith('hero.image 가 비어 있어')) {
    return { path: 'hero.image', lang: null, label: '첫 화면 배경 사진', text: '첫 화면 대표 사진이 비어 있어 기본 배경으로 표시됩니다 (사진 없이 진행하셔도 됩니다).' };
  }
  if (s.startsWith('venue.lat 와 venue.lng') || s.startsWith('venue.lat/lng')) {
    return { path: 'venue.lat', lang: null, label: '장소 위도·경도 좌표', text: '장소 위도와 경도 숫자는 두 칸을 모두 채우거나 모두 비워 두어야 합니다 (건물 이름으로 지도를 띄우려면 "지도 검색어" 칸만 쓰면 됩니다).' };
  }
  if (s.startsWith('registration.form_url 이 비어 있어')) {
    return { path: 'registration.form_url', lang: null, label: '사전등록 링크', text: '사전등록 신청 링크가 아직 비어 있어 홈페이지에 "사전등록 폼 준비 중"으로 안내됩니다.' };
  }
  if (s.startsWith('contact 가 비어 있어')) {
    return { path: 'contact', lang: null, label: '행사 문의처', text: '문의처가 아직 입력되지 않아 홈페이지에 "문의처는 추후 공지됩니다"로 안내됩니다.' };
  }
  if (s.startsWith('poster: 홈페이지 주소')) {
    return { path: 'site_url', lang: null, label: '공개된 홈페이지 주소', text: '공개된 홈페이지 주소가 아직 없어 포스터에 QR 코드가 생략됩니다 (GitHub에 공개한 뒤 주소를 넣으면 QR 코드가 들어갑니다).' };
  }
  if (s.startsWith('원본에는 평문 email')) {
    const em = s.match(/(committees\[\d+\]\.members\[\d+\]|speakers\[\d+\]|contact\[\d+\])/);
    const p = em ? normalizeRawPath(em[1]) + '.email' : 'contact';
    return { path: p, lang: null, label: humanizeDotPath(p), text: '공개본 파일을 불러온 상태여서 이메일이 수집 방지 암호문으로 들어 있습니다. 이메일을 고치려면 해당 칸에 실제 이메일 주소를 새로 적어 주세요.' };
  }

  // 2. 일반 경로 접두사 추출 (예: "program[0].items[1].title: ..." 또는 "speakers[0].id 는 ...")
  const pm = s.match(/^([a-z_][a-z0-9_.\[\]]*)(?::\s*|\s+(?:는|은|가|이|에)\s+)(.+)$/i);
  if (pm) {
    let dotPath = normalizeRawPath(pm[1]);
    let rest = pm[2].trim();
    if (/^speakers\.\d+$/.test(dotPath) && rest.includes('강연 제목')) dotPath += '.title';
    const label = humanizeDotPath(dotPath);
    if (rest.includes('한글/영문 모두 비어 있습니다') || rest.includes('필수 항목인데 비어 있습니다')) {
      rest = '필수 입력 칸이 비어 있습니다. 한국어나 영어 중 하나 이상 채워 주세요.';
    } else if (rest.includes('날짜가 필요합니다')) {
      rest = '날짜가 비어 있습니다. 달력에서 날짜(YYYY-MM-DD)를 선택해 주세요.';
    } else if (rest.includes('영문(en)이 비어 있어')) {
      rest = '영어(English) 칸이 비어 있어 영문 페이지에서도 한국어가 그대로 표시됩니다.';
    } else if (rest.includes('한글(ko)이 비어 있어')) {
      rest = '한국어 칸이 비어 있어 한국어 페이지에서도 영어가 그대로 표시됩니다.';
    }
    return { path: dotPath, lang, label, text: `${label} — ${rest}` };
  }

  return { path: null, lang: null, label: '', text: s };
}

export function findAssetOwnerPath(assetRef, data) {
  let found = null;
  const walk = (obj, path) => {
    if (found || obj == null) return;
    if (typeof obj === 'string') {
      if (obj === assetRef) found = path.join('.');
      return;
    }
    if (Array.isArray(obj)) {
      obj.forEach((v, i) => walk(v, path.concat([i])));
      return;
    }
    if (typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) walk(v, path.concat([k]));
    }
  };
  walk(data, []);
  return found ? { path: found, label: humanizeDotPath(found) } : { path: null, label: '' };
}
