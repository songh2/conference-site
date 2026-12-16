// 제4차 작업: 실제 학술행사 운영 기능 고도화 모듈 (web/academic_ops_panel.js)
// 1) 7종 일정표 기본 뷰 설정 안내 (단일 program 원본 → 전체/날짜별/시간순/장소별/동시세션/모바일/인쇄용)
// 2) 항목별 독립 신청·제출 기한 관리 (사전등록·일반등록·발표신청·초록제출·포스터제출·학술지원비·마감·마감연장)
// 3) 행사 진행 5단계(준비/접수/임박/당일/종료 후) 자동·수동 전환 + 날짜 시뮬레이터 + 정적 GitHub Pages / Google Forms 실제 차단 원리 안내
// 4) 국제학회 전용 컨시어지(한·영 기본언어, 기준 시간대, 공항·숙소·발표규격·초청장, 공동주최·지난회차 아카이브)
// 5) 이전 행사를 복제하여 다음 회차 행사 안전 생성 (새 _project_id·새 slug 발급, 기존 공개 사이트 덮어쓰기 원천 차단)

import { h } from './form.js';

export const PROGRAM_7_VIEWS = [
  ['', '템플릿별 최적 뷰 자동 선택 (권장)'],
  ['overview', '1. 전체 일정표 (한눈에 비교)'],
  ['by-day', '2. 날짜별 일정표 (일자 탭 전환)'],
  ['chronological', '3. 시간순 목록 (연속 회차 원장)'],
  ['by-room', '4. 장소별 일정 (강의실·분과별 묶음)'],
  ['parallel', '5. 동시 진행 세션 (시간대 × 강의실 격자)'],
  ['mobile-cards', '6. 모바일 일정표 (스마트폰 카드형)'],
  ['printable', '7. 인쇄용 일정표 (현장 배부·공문 첨부 흑백 표)'],
];

export const DEADLINE_CATEGORY_PRESETS = [
  { id: 'early_reg', ko: '사전등록 (Early Registration)', en: 'Early-Bird Registration' },
  { id: 'regular_reg', ko: '일반등록 (Regular Registration)', en: 'General Registration' },
  { id: 'talk_sub', ko: '발표 신청 (Oral Presentation)', en: 'Oral Talk Submission' },
  { id: 'abstract_sub', ko: '초록 제출 (Abstract Submission)', en: 'Abstract Submission' },
  { id: 'poster_sub', ko: '포스터 제출 (Poster Submission)', en: 'Poster Submission' },
  { id: 'grant_sub', ko: '학술 지원비 신청 (Travel Grant)', en: 'Travel Grant / Fellowship' },
];

export const LIFECYCLE_5_STAGES = [
  { id: 'preparing', label: '1. 행사 준비 단계', desc: '프로그램·연사 준비 중 안내 및 초안 일정 연결' },
  { id: 'registration_open', label: '2. 접수 단계', desc: '참가 신청·초록 제출 버튼 전면 강조' },
  { id: 'upcoming', label: '3. 행사 임박 단계', desc: '접수 마감 안내 및 오시는 길·최종 시간표 우선 안내' },
  { id: 'live_today', label: '4. 행사 당일', desc: '오늘 진행 중 배지 및 당일 시간표·강의실 바로가기' },
  { id: 'post_event', label: '5. 행사 종료 후', desc: '신청 버튼 마감 전환 및 발표자료·기록 아카이브 안내' },
];

function ensureBi(obj, key) {
  if (!obj[key] || typeof obj[key] !== 'object') {
    obj[key] = { ko: typeof obj[key] === 'string' ? obj[key] : '', en: '' };
  }
  return obj[key];
}

// 제작 4 프로그램 상단: 7종 일정표 뷰 & 17종 세션 안내 바
export function renderProgram7ViewsBar(hooks) {
  const d = hooks.getData() || {};
  const curView = d.program_default_view || '';

  const sel = h('select', { class: 'f-input', id: 'select-program-default-7view' }, PROGRAM_7_VIEWS.map(([val, lbl]) =>
    h('option', { value: val, text: lbl })
  ));
  sel.value = curView;
  sel.addEventListener('change', () => {
    if (sel.value) d.program_default_view = sel.value;
    else delete d.program_default_view;
    hooks.onChanged(['program_default_view'], { structure: true });
  });

  return h('div', { class: 'ops4-box', id: 'program-7views-control-bar' }, [
    h('div', { class: 'ops4-row-between' }, [
      h('div', {}, [
        h('span', { class: 'starter-eyebrow', text: '단일 데이터 기반 7종 일정표 자동 생성 · 17종 학술 세션 지원' }),
        h('strong', { style: 'display:block;font-size:14.5px;margin-top:2px', text: '한 번만 입력하면 7가지 일정표(전체·날짜별·시간순·장소별·동시세션·모바일·인쇄용)가 자동 동기화됩니다' }),
      ]),
    ]),
    h('label', { class: 'ops4-inline-field', style: 'margin-top:8px' }, [
      h('span', { text: '방문자에게 처음 보여줄 기본 일정표 형태' }),
      sel,
    ]),
  ]);
}

// 제작 5 참가 신청 하단: 독립 항목별 마감 관리 + 5단계 생애주기 전환 + 정적 페이지/외부 폼 안내
export function renderDeadlinesAndLifecyclePanel(hooks) {
  const d = hooks.getData() || {};
  if (!d.registration || typeof d.registration !== 'object') d.registration = { status: 'auto', timezone: 'Asia/Seoul' };
  const reg = d.registration;
  if (!Array.isArray(reg.categories)) reg.categories = [];
  if (!d.lifecycle || typeof d.lifecycle !== 'object') d.lifecycle = { mode: 'auto', stage: 'registration_open', simulated_today: '' };
  const lc = d.lifecycle;

  const wrap = h('section', { class: 'ops4-stack', id: 'academic-deadlines-lifecycle-panel' });

  // 1. 항목별 독립 기한·시간대·링크·상태 관리 (사전등록·일반등록·발표·초록·포스터·지원비·마감·마감연장)
  const catBox = h('div', { class: 'ops4-card', id: 'independent-deadlines-card' });
  catBox.appendChild(h('div', { class: 'ops4-card-head' }, [
    h('span', { class: 'starter-eyebrow', text: '부문별 독립 기한 · 마감 연장 관리' }),
    h('h3', { text: '사전등록 · 초록 · 포스터 · 학술지원비 부문별 마감 관리 (선택)' }),
    h('p', { class: 'f-help', style: 'margin:3px 0 0', text: '발표 초록은 마감되었어도 일반 참가 등록이나 후기 포스터 접수는 계속 열려 있도록 항목마다 기간·상태·링크를 따로 운영할 수 있습니다.' }),
  ]));

  const presetRow = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin:10px 0' }, DEADLINE_CATEGORY_PRESETS.map((pr) =>
    h('button', {
      type: 'button',
      class: 'mini ghost',
      'data-add-deadline-cat': pr.id,
      text: `+ ${pr.ko.split(' (')[0]} 추가`,
      onclick: () => {
        reg.categories.push({
          id: `${pr.id}_${reg.categories.length + 1}`,
          label: { ko: pr.ko.split(' (')[0], en: pr.en },
          deadline: reg.deadline || '',
          extended_deadline: '',
          timezone: reg.timezone || 'Asia/Seoul',
          status: 'auto',
          url: reg.form_url || '',
        });
        hooks.onChanged(['registration', 'categories'], { structure: true });
        hooks.onRerender();
      },
    })
  ));
  catBox.appendChild(presetRow);

  if (reg.categories.length > 0) {
    const listWrap = h('div', { class: 'ops4-cat-list' });
    reg.categories.forEach((cat, idx) => {
      const lbl = ensureBi(cat, 'label');
      const koIn = h('input', { type: 'text', class: 'f-input', placeholder: '항목명(국문)', value: lbl.ko || '' });
      const enIn = h('input', { type: 'text', class: 'f-input', placeholder: 'English Label', value: lbl.en || '' });
      koIn.addEventListener('input', () => { lbl.ko = koIn.value; hooks.onChanged(['registration', 'categories']); });
      enIn.addEventListener('input', () => { lbl.en = enIn.value; hooks.onChanged(['registration', 'categories']); });

      const stSel = h('select', { class: 'f-input' }, [
        ['auto', '마감일 자동 판정'],
        ['open', '접수 중 (Open)'],
        ['extended', '마감 연장 (Extended)'],
        ['soon', '접수 예정 (Upcoming)'],
        ['closed', '접수 마감 (Closed)'],
      ].map(([v, l]) => h('option', { value: v, text: l })));
      stSel.value = cat.status || 'auto';
      stSel.addEventListener('change', () => {
        cat.status = stSel.value;
        hooks.onChanged(['registration', 'categories'], { structure: true });
        hooks.onRerender();
      });

      const dlIn = h('input', { type: 'date', class: 'f-input', value: cat.deadline || '' });
      dlIn.addEventListener('change', () => { cat.deadline = dlIn.value; hooks.onChanged(['registration', 'categories'], { structure: true }); });

      const extIn = h('input', { type: 'date', class: 'f-input', value: cat.extended_deadline || '', title: '마감 연장 시 새 마감일을 넣으면 기존 날짜에 취소선 후 연장일이 표시됩니다' });
      extIn.addEventListener('change', () => {
        cat.extended_deadline = extIn.value;
        if (extIn.value && cat.status === 'open') cat.status = 'extended';
        hooks.onChanged(['registration', 'categories'], { structure: true });
      });

      const tzIn = h('input', { type: 'text', class: 'f-input', placeholder: 'Asia/Seoul', value: cat.timezone || reg.timezone || 'Asia/Seoul' });
      tzIn.addEventListener('change', () => { cat.timezone = tzIn.value.trim() || 'Asia/Seoul'; hooks.onChanged(['registration', 'categories']); });

      const urlIn = h('input', { type: 'url', class: 'f-input', placeholder: 'https://forms.gle/... (이 부문 전용 접수 링크 · 비우면 링크 생략)', value: cat.url || '' });
      urlIn.addEventListener('input', () => { cat.url = urlIn.value.trim(); hooks.onChanged(['registration', 'categories']); });

      listWrap.appendChild(h('div', { class: 'ops4-cat-item', 'data-deadline-cat-row': String(idx) }, [
        h('div', { class: 'ops4-row-between' }, [
          h('strong', { style: 'font-size:13.5px', text: `부문 ${idx + 1}. ${lbl.ko || '신청 항목'}` }),
          h('button', {
            type: 'button', class: 'mini ghost', style: 'color:#b91c1c', text: '삭제',
            onclick: () => {
              reg.categories.splice(idx, 1);
              hooks.onChanged(['registration', 'categories'], { structure: true });
              hooks.onRerender();
            },
          }),
        ]),
        h('div', { class: 'ops4-grid3' }, [
          h('label', {}, [h('small', { text: '국문 항목명' }), koIn]),
          h('label', {}, [h('small', { text: '영문 항목명' }), enIn]),
          h('label', {}, [h('small', { text: '진행 상태' }), stSel]),
          h('label', {}, [h('small', { text: '원래 마감일' }), dlIn]),
          h('label', {}, [h('small', { text: '마감 연장일 (연장 시 입력)' }), extIn]),
          h('label', {}, [h('small', { text: '기준 시간대' }), tzIn]),
        ]),
        h('label', { style: 'display:block;margin-top:6px' }, [
          h('small', { text: '참가자용 접수 링크 (주의: 관리자 /edit 주소나 응답 시트 spreadsheets 주소는 자동 차단됨)' }),
          urlIn,
        ]),
      ]));
    });
    catBox.appendChild(listWrap);
  }
  wrap.appendChild(catBox);

  // 2. 행사 진행 5단계 화면 전환 & 정적 페이지 / Google Forms 차단 안내
  const lcBox = h('div', { class: 'ops4-card', id: 'event-lifecycle-5stages-card' });
  lcBox.appendChild(h('div', { class: 'ops4-card-head' }, [
    h('span', { class: 'starter-eyebrow', text: '행사 진행 5단계 생애주기 · 자동 및 수동 전환' }),
    h('h3', { text: '행사 진행 단계별 첫 화면 배지·주요 버튼 전환' }),
    h('p', { class: 'f-help', style: 'margin:3px 0 0', text: '행사 준비 → 접수 → 임박 → 행사 당일 → 종료 후 5단계에 맞춰 첫 화면 상태 배지와 대표 행동 버튼이 바뀝니다.' }),
  ]));

  const modeSeg = h('div', { class: 'seg', role: 'group', 'aria-label': '생애주기 전환 방식', style: 'margin:10px 0' }, [
    ['auto', '날짜·마감일 기준 자동 전환 (권장)'],
    ['manual', '담당자가 선택한 단계로 수동 고정'],
  ].map(([mVal, mLbl]) => h('button', {
    type: 'button',
    'aria-pressed': (lc.mode || 'auto') === mVal ? 'true' : 'false',
    text: mLbl,
    onclick: () => {
      lc.mode = mVal;
      if (mVal === 'auto') lc.simulated_today = '';
      hooks.onChanged(['lifecycle'], { structure: true });
      hooks.onRerender();
    },
  })));
  lcBox.appendChild(modeSeg);

  const stageGrid = h('div', { class: 'ops4-stage-grid' }, LIFECYCLE_5_STAGES.map((st) => {
    const active = lc.mode === 'manual' && lc.stage === st.id;
    return h('button', {
      type: 'button',
      class: 'ops4-stage-btn' + (active ? ' is-on' : ''),
      'data-lifecycle-stage-btn': st.id,
      onclick: () => {
        lc.mode = 'manual';
        lc.stage = st.id;
        hooks.onChanged(['lifecycle'], { structure: true });
        hooks.onRerender();
      },
    }, [
      h('strong', { text: st.label }),
      h('span', { text: st.desc }),
    ]);
  }));
  lcBox.appendChild(stageGrid);

  // 날짜 시뮬레이터 (자동 모드 시험용)
  const simIn = h('input', { type: 'date', class: 'f-input', style: 'max-width:190px', value: lc.simulated_today || '' });
  simIn.addEventListener('change', () => {
    lc.mode = 'auto';
    lc.simulated_today = simIn.value;
    hooks.onChanged(['lifecycle'], { structure: true });
  });
  lcBox.appendChild(h('div', { class: 'row', style: 'gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap' }, [
    h('span', { style: 'font-size:12.5px;font-weight:600', text: '자동 전환 날짜 미리 시험해 보기:' }),
    simIn,
    lc.simulated_today ? h('button', {
      type: 'button', class: 'mini ghost', text: '시뮬레이션 해제 (실제 오늘 날짜 사용)',
      onclick: () => {
        lc.simulated_today = '';
        hooks.onChanged(['lifecycle'], { structure: true });
        hooks.onRerender();
      },
    }) : null,
  ]));

  lcBox.appendChild(h('div', { class: 'ops4-static-notice', role: 'note' }, [
    h('strong', { text: '꼭 알아두세요 · 정적 홈페이지(GitHub Pages)와 외부 신청 폼 마감의 차이' }),
    h('ul', {}, [
      h('li', {}, [h('b', { text: '정적 웹페이지 동작 원리: ' }), 'GitHub Pages는 별도 유료 서버 없이 동작하는 정적 홈페이지입니다. 방문자가 접속할 때 브라우저가 기준 시간대(Asia/Seoul 등)의 날짜를 계산해 화면의 신청 버튼을 마감 상태로 보여주거나, 담당자가 위 단계를 수동 고정해 재게시할 수 있습니다.']),
      h('li', {}, [h('b', { text: 'Google Forms 실제 접수 차단 필수: ' }), '홈페이지 화면에서 신청 버튼이 숨겨지더라도 이미 링크를 복사해 둔 사람은 설문 주소로 접속할 수 있습니다. 실제 접수를 완전히 막으려면 반드시 Google 설문지 편집 화면 → [응답] 탭 → [응답 받지 않음] 스위치를 함께 꺼 주세요.']),
    ]),
  ]));
  wrap.appendChild(lcBox);

  return wrap;
}

// 제작 4 하단: 국제학회 지원 패널 (한영 전환 · 시간대 · 공항/숙소/발표규격/비자 · 공동주최 · 지난 회차)
export function renderInternationalAndSeriesPanel(hooks) {
  const d = hooks.getData() || {};
  if (!d.international_guide || typeof d.international_guide !== 'object') d.international_guide = {};
  const ig = d.international_guide;
  if (!d.registration) d.registration = { timezone: 'Asia/Seoul' };

  const mkBiArea = (lbl, key, phKo, phEn) => {
    const bi = ensureBi(ig, key);
    const ko = h('textarea', { class: 'f-input', rows: 2, placeholder: phKo });
    ko.value = bi.ko || '';
    const en = h('textarea', { class: 'f-input', rows: 2, placeholder: phEn });
    en.value = bi.en || '';
    ko.addEventListener('input', () => { bi.ko = ko.value; hooks.onChanged(['international_guide', key]); });
    en.addEventListener('input', () => { bi.en = en.value; hooks.onChanged(['international_guide', key]); });
    return h('div', { style: 'margin-bottom:10px' }, [
      h('strong', { style: 'display:block;font-size:13px;margin-bottom:4px', text: lbl }),
      h('div', { class: 'ops4-grid2' }, [ko, en]),
    ]);
  };

  const langSel = h('select', { class: 'f-input' }, [
    ['ko', '한국어 첫 화면 (영문 전환 버튼 함께 제공)'],
    ['en', 'English 첫 화면 (국제학회 권장 · 국문 전환 함께 제공)'],
  ].map(([v, l]) => h('option', { value: v, text: l })));
  langSel.value = d.lang_default || 'ko';
  langSel.addEventListener('change', () => {
    d.lang_default = langSel.value;
    hooks.onSetPreviewLang(langSel.value);
    hooks.onChanged(['lang_default'], { structure: true });
  });

  const tzSel = h('select', { class: 'f-input' }, [
    ['Asia/Seoul', '한국 표준시 · Asia/Seoul (KST, UTC+9)'],
    ['UTC', '협정 세계시 · UTC (UTC+0)'],
    ['Asia/Tokyo', '일본 표준시 · Asia/Tokyo (JST, UTC+9)'],
    ['Europe/London', '유럽 런던 · Europe/London'],
    ['America/New_York', '미국 동부 · America/New_York'],
  ].map(([v, l]) => h('option', { value: v, text: l })));
  tzSel.value = d.registration.timezone || 'Asia/Seoul';
  tzSel.addEventListener('change', () => {
    d.registration.timezone = tzSel.value;
    hooks.onChanged(['registration', 'timezone'], { structure: true });
  });

  // 공동 주최 기관 2곳 동등 표기 (co_hosts)
  if (!Array.isArray(d.co_hosts)) d.co_hosts = [];
  const coA = d.co_hosts[0] || { ko: '', en: '' };
  const coB = d.co_hosts[1] || { ko: '', en: '' };
  const syncCoHosts = () => {
    if (coA.ko || coA.en || coB.ko || coB.en) d.co_hosts = [coA, coB];
    else delete d.co_hosts;
    hooks.onChanged(['co_hosts']);
  };
  const coAKo = h('input', { type: 'text', class: 'f-input', placeholder: '공동 주최 기관 A (국문)', value: coA.ko || '' });
  const coAEn = h('input', { type: 'text', class: 'f-input', placeholder: 'Partner Institution A (EN)', value: coA.en || '' });
  const coBKo = h('input', { type: 'text', class: 'f-input', placeholder: '공동 주최 기관 B (국문)', value: coB.ko || '' });
  const coBEn = h('input', { type: 'text', class: 'f-input', placeholder: 'Partner Institution B (EN)', value: coB.en || '' });
  [coAKo, coAEn, coBKo, coBEn].forEach((el) => el.addEventListener('input', () => {
    coA.ko = coAKo.value; coA.en = coAEn.value;
    coB.ko = coBKo.value; coB.en = coBEn.value;
    syncCoHosts();
  }));

  return h('details', { class: 'f-group f-collapse', id: 'step4-international-series-drawer', style: 'margin-top:14px' }, [
    h('summary', { class: 'f-collapse-sum' }, [
      h('span', { class: 'f-collapse-title', text: '4. 국제학회 영문·시간대·공항/숙소 안내 및 공동 주최 기관 설정 (선택)' }),
      h('span', { class: 'f-collapse-hint', text: '국제학회 · 공동 심포지엄' }),
    ]),
    h('div', { class: 'f-collapse-body' }, [
      h('div', { class: 'ops4-grid2', style: 'margin-bottom:12px' }, [
        h('label', {}, [h('small', { text: '처음 열릴 기본 언어' }), langSel]),
        h('label', {}, [h('small', { text: '개최지 기준 시간대 (일정·마감일 병기)' }), tzSel]),
      ]),
      mkBiArea('인천·김포공항에서 행사장 이동 안내', 'airport_transfer', '예: 인천공항 6017번 리무진 버스 → 서울대 정문 하차', 'e.g. Airport Limousine Bus #6017 from ICN directly to SNU Main Gate'),
      mkBiArea('해외·타지역 참가자 숙소 및 셔틀 안내', 'hotel_info', '예: 호암교수회관 및 협약 호텔 안내', 'e.g. Hoam Faculty House & partner hotel shuttle information'),
      mkBiArea('구두·포스터 발표 규격 안내', 'presentation_guide', '예: 구두 발표 20분+질의 5분, 포스터 A0 세로 규격', 'e.g. Oral talk 20+5 min, Poster board A0 portrait'),
      mkBiArea('입국 비자 · 공식 초청장 발급 안내', 'visa_entry', '예: 초청장이 필요한 해외 연사는 사무국 이메일로 문의', 'e.g. Contact the secretariat for official invitation letters for visa application'),
      h('div', { style: 'margin-top:10px;padding-top:10px;border-top:1px solid var(--line)' }, [
        h('strong', { style: 'display:block;font-size:13px;margin-bottom:6px', text: '대학·기관 간 공동 심포지엄 동등 마스트헤드 (06번 템플릿 등에서 양교 동등 크기 표시)' }),
        h('div', { class: 'ops4-grid2' }, [coAKo, coAEn, coBKo, coBEn]),
      ]),
    ]),
  ]);
}

// 이전 행사를 복제하여 다음 회차(차년도) 행사를 안전하게 생성 (기존 공개 사이트 덮어쓰기 원천 차단!)
export function cloneEventForNextEdition(sourceData, mintProjectIdFn) {
  const cloned = JSON.parse(JSON.stringify(sourceData || {}));
  delete cloned._virtual_sample;
  delete cloned._hybrid_sample_overlay;
  const oldTitleKo = ((cloned.title && cloned.title.ko) || '').trim();
  const oldTitleEn = ((cloned.title && cloned.title.en) || '').trim();
  const oldSlug = String(cloned.slug || 'conference').trim();
  const oldUrl = String(cloned.site_url || '').trim();
  const oldStart = String((cloned.dates && cloned.dates.start) || '').trim();
  const oldYearMatch = (oldStart || oldTitleKo || oldSlug).match(/(20\d{2})/);
  const oldYear = oldYearMatch ? Number(oldYearMatch[1]) : new Date().getFullYear();
  const nextYear = oldYear + 1;

  const bumpText = (txt) => {
    if (!txt) return '';
    let out = txt.replace(new RegExp(String(oldYear), 'g'), String(nextYear));
    out = out.replace(/제(\d+)회/, (_m, n) => `제${Number(n) + 1}회`);
    if (out === txt) out = `${txt} (${nextYear})`;
    return out;
  };

  // 1. 새 프로젝트 ID 및 새 slug 발급 (절대 기존 저장소/주소를 덮어쓰지 않도록!)
  cloned._project_id = mintProjectIdFn();
  let nextSlug = oldSlug.replace(new RegExp(String(oldYear), 'g'), String(nextYear));
  if (nextSlug === oldSlug) nextSlug = `${oldSlug}-${nextYear}`;
  cloned.slug = nextSlug.toLowerCase().replace(/[^a-z0-9\-]/g, '-');

  // 2. 기존 배포 기록 및 공개 URL 완전 초기화 (실수로 기존 운영 사이트에 덮어쓰기 게시 방지!)
  cloned.site_url = '';
  delete cloned._deploy_record;
  delete cloned._github_ops;

  // 3. 제목 연도/회차 갱신 및 생애주기 '준비 단계' 초기화
  if (!cloned.title || typeof cloned.title !== 'object') cloned.title = { ko: '', en: '' };
  cloned.title.ko = bumpText(oldTitleKo || '다음 회차 학술행사');
  if (oldTitleEn) cloned.title.en = oldTitleEn.replace(new RegExp(String(oldYear), 'g'), String(nextYear));
  cloned.lifecycle = { mode: 'auto', stage: 'preparing', simulated_today: '' };

  // 4. 이전 회차 공개 주소가 있었다면 자동으로 past_events(지난 회차 기록)에 연결 보존!
  if (oldTitleKo) {
    if (!Array.isArray(cloned.past_events)) cloned.past_events = [];
    cloned.past_events.unshift({
      year: String(oldYear),
      title: { ko: oldTitleKo, en: oldTitleEn || oldTitleKo },
      url: oldUrl || '',
    });
  }

  // 5. 날짜 연도 +1년 이동 (참가자가 헷갈리지 않도록 tentative 표시)
  if (cloned.dates && cloned.dates.start) {
    cloned.dates.start = cloned.dates.start.replace(new RegExp('^' + oldYear), String(nextYear));
  }
  if (cloned.dates && cloned.dates.end) {
    cloned.dates.end = cloned.dates.end.replace(new RegExp('^' + oldYear), String(nextYear));
  }

  return cloned;
}
