// 7가지 시작 행사 유형 정의, 구조 축소판(SVG), 독립 조합 수정자, 미리보기 전용 가상 예시 (원고/ZIP 저장 금지)

export const EVENT_TYPES_7 = [
  {
    id: 'solo-single',
    title: '1인 단일 강연',
    fit: '초청 연사 한 분이 한 번 강연하는 콜로퀴움·특강에 잘 맞습니다.',
    diffNote: '제목과 연사, 일시·장소, 초록이 한 호흡에 이어지며 불필요한 날짜 탭을 생략합니다.',
    modifiers: { speaker_scale: 'solo', day_scale: 'single-talk', small_scale: false, international: false },
    body_mode: 'single-lecture',
    lang_default: 'ko',
    thumbSvg: `<svg viewBox="0 0 120 76" fill="none" aria-hidden="true"><rect x="1" y="1" width="118" height="74" rx="6" fill="#FAF8F4" stroke="#D6D3CD"/><rect x="10" y="10" width="70" height="7" rx="2" fill="#181A1E"/><rect x="10" y="20" width="46" height="4" rx="1.5" fill="#70757F"/><line x1="10" y1="30" x2="110" y2="30" stroke="#181A1E" stroke-width="1.2"/><rect x="10" y="36" width="28" height="30" rx="3" fill="#EFECE4" stroke="#CBC6BA"/><rect x="44" y="37" width="64" height="5" rx="1.5" fill="#181A1E"/><rect x="44" y="46" width="58" height="3.5" rx="1.5" fill="#8A8F99"/><rect x="44" y="53" width="62" height="3.5" rx="1.5" fill="#8A8F99"/><rect x="44" y="60" width="44" height="3.5" rx="1.5" fill="#8A8F99"/></svg>`,
  },
  {
    id: 'solo-intensive',
    title: '1인 하루 집중 강연',
    fit: '연사 한 분이 하루 동안 오전·오후 여러 강의를 이어 가는 집중 강좌에 잘 맞습니다.',
    diffNote: '연사 소개를 상단에 1회만 배치하고 오전·오후 강의와 휴식 순서를 또렷하게 보여 줍니다.',
    modifiers: { speaker_scale: 'solo', day_scale: 'single-day', small_scale: false, international: false },
    body_mode: 'intensive-day',
    lang_default: 'ko',
    thumbSvg: `<svg viewBox="0 0 120 76" fill="none" aria-hidden="true"><rect x="1" y="1" width="118" height="74" rx="6" fill="#FAF8F4" stroke="#D6D3CD"/><rect x="10" y="9" width="66" height="6" rx="2" fill="#181A1E"/><rect x="10" y="19" width="100" height="11" rx="2" fill="#EFECE4"/><rect x="10" y="19" width="3" height="11" fill="#1D3E8A"/><rect x="10" y="35" width="20" height="4" rx="1" fill="#1D3E8A"/><rect x="34" y="35" width="72" height="4" rx="1" fill="#181A1E"/><rect x="10" y="44" width="100" height="5" rx="1" fill="#F1EFEA"/><rect x="10" y="53" width="20" height="4" rx="1" fill="#1D3E8A"/><rect x="34" y="53" width="68" height="4" rx="1" fill="#181A1E"/><rect x="10" y="62" width="20" height="4" rx="1" fill="#1D3E8A"/><rect x="34" y="62" width="60" height="4" rx="1" fill="#181A1E"/></svg>`,
  },
  {
    id: 'solo-series',
    title: '1인 여러 날 연속 강연',
    fit: '동일 연사가 며칠에 걸쳐 회차별 주제로 진행하는 연속 강연 시리즈에 잘 맞습니다.',
    diffNote: '시리즈 전체 개요와 회차·날짜 선택 필터, 회차별 주제·자료를 2열 원장으로 정돈합니다.',
    modifiers: { speaker_scale: 'solo', day_scale: 'multi-day', small_scale: false, international: false },
    body_mode: 'series-axis',
    lang_default: 'ko',
    thumbSvg: `<svg viewBox="0 0 120 76" fill="none" aria-hidden="true"><rect x="1" y="1" width="118" height="74" rx="6" fill="#FAF8F4" stroke="#D6D3CD"/><rect x="10" y="9" width="74" height="6" rx="2" fill="#181A1E"/><rect x="10" y="19" width="18" height="6" rx="3" fill="#181A1E"/><rect x="31" y="19" width="18" height="6" rx="3" fill="#E6E2D8"/><rect x="52" y="19" width="18" height="6" rx="3" fill="#E6E2D8"/><rect x="10" y="30" width="47" height="17" rx="2" fill="#FFFFFF" stroke="#CFCAC0"/><rect x="63" y="30" width="47" height="17" rx="2" fill="#FFFFFF" stroke="#CFCAC0"/><rect x="10" y="51" width="47" height="17" rx="2" fill="#FFFFFF" stroke="#CFCAC0"/><rect x="63" y="51" width="47" height="17" rx="2" fill="#FFFFFF" stroke="#CFCAC0"/></svg>`,
  },
  {
    id: 'multi-single-day',
    title: '다인 하루 행사',
    fit: '여러 연사가 하루에 모여 발표하는 심포지엄·학술 발표회에 잘 맞습니다.',
    diffNote: '불필요한 날짜 탭을 생략하고 하루 시간표와 발표별 연사·초록을 바로 연결합니다.',
    modifiers: { speaker_scale: 'multi', day_scale: 'single-day', small_scale: false, international: false },
    body_mode: 'timetable',
    lang_default: 'ko',
    thumbSvg: `<svg viewBox="0 0 120 76" fill="none" aria-hidden="true"><rect x="1" y="1" width="118" height="74" rx="6" fill="#FAF8F4" stroke="#D6D3CD"/><rect x="10" y="9" width="68" height="6" rx="2" fill="#181A1E"/><line x1="10" y1="20" x2="110" y2="20" stroke="#181A1E" stroke-width="1.2"/><rect x="10" y="25" width="18" height="4" rx="1" fill="#70757F"/><rect x="32" y="25" width="24" height="4" rx="1" fill="#181A1E"/><rect x="60" y="25" width="48" height="4" rx="1" fill="#49505A"/><rect x="10" y="34" width="18" height="4" rx="1" fill="#70757F"/><rect x="32" y="34" width="24" height="4" rx="1" fill="#181A1E"/><rect x="60" y="34" width="44" height="4" rx="1" fill="#49505A"/><rect x="10" y="43" width="18" height="4" rx="1" fill="#70757F"/><rect x="32" y="43" width="24" height="4" rx="1" fill="#181A1E"/><rect x="60" y="43" width="50" height="4" rx="1" fill="#49505A"/><rect x="10" y="54" width="46" height="13" rx="2" fill="#EFECE4"/><rect x="62" y="54" width="46" height="13" rx="2" fill="#EFECE4"/></svg>`,
  },
  {
    id: 'multi-multi-day',
    title: '다인 여러 날 행사',
    fit: '이틀 이상 여러 세션과 초청 연사가 이어지는 정기 학술대회·연구회에 잘 맞습니다.',
    diffNote: '일자별 세션과 전체 일정 탭, 세션·연사 검색 및 분과 필터를 한눈에 제공합니다.',
    modifiers: { speaker_scale: 'multi', day_scale: 'multi-day', small_scale: false, international: false },
    body_mode: 'multiday-monograph',
    lang_default: 'ko',
    thumbSvg: `<svg viewBox="0 0 120 76" fill="none" aria-hidden="true"><rect x="1" y="1" width="118" height="74" rx="6" fill="#FAF8F4" stroke="#D6D3CD"/><rect x="10" y="8" width="64" height="6" rx="2" fill="#181A1E"/><rect x="10" y="18" width="22" height="7" rx="2" fill="#181A1E"/><rect x="35" y="18" width="22" height="7" rx="2" fill="#E6E2D8"/><rect x="60" y="18" width="22" height="7" rx="2" fill="#E6E2D8"/><rect x="85" y="18" width="25" height="7" rx="2" fill="#FFFFFF" stroke="#CFCAC0"/><rect x="10" y="29" width="100" height="8" rx="1.5" fill="#EFECE4"/><rect x="10" y="40" width="20" height="4" rx="1" fill="#70757F"/><rect x="34" y="40" width="74" height="4" rx="1" fill="#181A1E"/><rect x="10" y="48" width="20" height="4" rx="1" fill="#70757F"/><rect x="34" y="48" width="68" height="4" rx="1" fill="#181A1E"/><rect x="10" y="58" width="100" height="9" rx="1.5" fill="#EFECE4"/></svg>`,
  },
  {
    id: 'small-workshop',
    title: '소규모 모임·워크숍',
    fit: '실습 준비물, 장소, 참여 방법이 중요한 세미나·연구실 워크숍에 잘 맞습니다.',
    diffNote: '짧은 소개와 장소·준비물·참여 방법을 맨 앞에 두고 비어 있는 구역은 깔끔하게 숨깁니다.',
    modifiers: { speaker_scale: 'multi', day_scale: 'single-day', small_scale: true, international: false },
    body_mode: 'workshop-compact',
    lang_default: 'ko',
    thumbSvg: `<svg viewBox="0 0 120 76" fill="none" aria-hidden="true"><rect x="1" y="1" width="118" height="74" rx="6" fill="#FAF8F4" stroke="#D6D3CD"/><rect x="10" y="9" width="58" height="6" rx="2" fill="#181A1E"/><rect x="10" y="20" width="100" height="22" rx="3" fill="#FFFFFF" stroke="#181A1E" stroke-width="1.3"/><rect x="16" y="25" width="38" height="4" rx="1" fill="#AD3014"/><rect x="16" y="32" width="84" height="4" rx="1" fill="#49505A"/><rect x="10" y="48" width="22" height="4" rx="1" fill="#70757F"/><rect x="36" y="48" width="72" height="4" rx="1" fill="#181A1E"/><rect x="10" y="57" width="22" height="4" rx="1" fill="#70757F"/><rect x="36" y="57" width="64" height="4" rx="1" fill="#181A1E"/></svg>`,
  },
  {
    id: 'intl-conference',
    title: '국제학회',
    fit: '해외 연사와 방문자를 위해 한영 전환, 시간대, 교통·등록 안내가 중요한 학회에 잘 맞습니다.',
    diffNote: '영문 장제목과 국문 병기, 현지 시간대(UTC+9), 다트랙 일정, 공항·캠퍼스 교통 안내를 강조합니다.',
    modifiers: { speaker_scale: 'multi', day_scale: 'multi-day', small_scale: false, international: true },
    body_mode: 'congress-roles',
    lang_default: 'en',
    thumbSvg: `<svg viewBox="0 0 120 76" fill="none" aria-hidden="true"><rect x="1" y="1" width="118" height="74" rx="6" fill="#FAF8F4" stroke="#D6D3CD"/><rect x="10" y="8" width="76" height="6" rx="2" fill="#181A1E"/><rect x="90" y="7" width="20" height="8" rx="4" fill="#1D3E8A"/><rect x="10" y="17" width="54" height="4" rx="1" fill="#1D3E8A"/><line x1="10" y1="25" x2="110" y2="25" stroke="#181A1E" stroke-width="1.2"/><rect x="10" y="29" width="24" height="6" rx="2" fill="#181A1E"/><rect x="37" y="29" width="24" height="6" rx="2" fill="#E6E2D8"/><rect x="64" y="29" width="24" height="6" rx="2" fill="#E6E2D8"/><rect x="10" y="39" width="48" height="14" rx="2" fill="#FFFFFF" stroke="#CFCAC0"/><rect x="62" y="39" width="48" height="14" rx="2" fill="#FFFFFF" stroke="#CFCAC0"/><rect x="10" y="57" width="100" height="10" rx="2" fill="#EFECE4"/></svg>`,
  },
];


export const EVENT_TYPE_GROUPS_3 = [
  {
    id: 'solo-group',
    title: '연사 한 명',
    desc: '초청 강연·집중 강좌·연속 특강',
    typeIds: ['solo-single', 'solo-intensive', 'solo-series'],
  },
  {
    id: 'multi-group',
    title: '여러 연사',
    desc: '하루 심포지엄·여러 날 학술대회',
    typeIds: ['multi-single-day', 'multi-multi-day'],
  },
  {
    id: 'other-group',
    title: '그 밖의 구성',
    desc: '실습 워크숍·한영 국제학회',
    typeIds: ['small-workshop', 'intl-conference'],
  },
];

export const OVERALL_DESIGNS_3 = [
  {
    id: 'photo-focus',
    title: '사진 중심',
    desc: '캠퍼스나 행사 분위기를 크게 보여 줍니다.',
    layoutNote: '넓은 가로 사진, 사진과 분리된 제목, 바로 아래 일시·장소',
    composition: 'band-architecture',
    thumbSvg: `<svg viewBox="0 0 180 116" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="178" height="114" rx="8" fill="#FAF8F4" stroke="#D6D3CD"/>
      <rect x="14" y="10" width="112" height="8" rx="2" fill="#181A1E"/>
      <rect x="144" y="11" width="22" height="6" rx="1.5" fill="#8A8F99"/>
      <line x1="14" y1="23" x2="166" y2="23" stroke="#181A1E" stroke-width="1"/>
      <rect x="14" y="26" width="96" height="4" rx="1.5" fill="#5D6470"/>
      <rect x="136" y="25" width="30" height="6" rx="2" fill="#181A1E"/>
      <rect x="1" y="36" width="178" height="44" fill="#C9D6E3"/>
      <path d="M1 72 L48 50 L86 66 L128 45 L179 70 L179 80 L1 80 Z" fill="#6D859E"/>
      <circle cx="146" cy="48" r="6" fill="#F6E7C1"/>
      <rect x="14" y="88" width="26" height="4.5" rx="1.5" fill="#9E5610"/>
      <rect x="46" y="88" width="88" height="4.5" rx="1.5" fill="#181A1E"/>
      <rect x="14" y="98" width="26" height="4.5" rx="1.5" fill="#70757F"/>
      <rect x="46" y="98" width="76" height="4.5" rx="1.5" fill="#49505A"/>
    </svg>`,
  },
  {
    id: 'lecture-focus',
    title: '강연 중심',
    desc: '연사와 강연 제목을 먼저 읽게 합니다.',
    layoutNote: '제목과 연사 소개가 큰 영역, 옆에 보조 사진, 아래 초록',
    composition: 'split-panorama',
    thumbSvg: `<svg viewBox="0 0 180 116" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="178" height="114" rx="8" fill="#FAF8F4" stroke="#D6D3CD"/>
      <rect x="14" y="12" width="86" height="8" rx="2" fill="#181A1E"/>
      <rect x="14" y="24" width="66" height="4.5" rx="1.5" fill="#70757F"/>
      <rect x="14" y="33" width="86" height="24" rx="3" fill="#EFECE4"/>
      <rect x="14" y="33" width="3" height="24" fill="#9E5610"/>
      <rect x="21" y="37" width="44" height="4.5" rx="1.5" fill="#9E5610"/>
      <rect x="21" y="45" width="72" height="5" rx="1.5" fill="#181A1E"/>
      <rect x="14" y="63" width="76" height="4" rx="1.5" fill="#5D6470"/>
      <rect x="108" y="13" width="58" height="54" rx="4" fill="#C9D6E3" stroke="#B5C2D0"/>
      <path d="M108 58 L128 42 L145 52 L166 37 L166 67 L108 67 Z" fill="#6D859E"/>
      <line x1="14" y1="76" x2="166" y2="76" stroke="#181A1E" stroke-width="1"/>
      <rect x="14" y="83" width="42" height="5" rx="1.5" fill="#181A1E"/>
      <rect x="14" y="92" width="146" height="3.8" rx="1.5" fill="#6B707B"/>
      <rect x="14" y="99" width="132" height="3.8" rx="1.5" fill="#6B707B"/>
    </svg>`,
  },
  {
    id: 'schedule-focus',
    title: '일정 중심',
    desc: '여러 발표와 날짜를 빠르게 찾을 수 있습니다.',
    layoutNote: '얕은 사진 띠, 간결한 제목, 일자별 시간표로 바로 진입',
    composition: 'schedule-strip',
    thumbSvg: `<svg viewBox="0 0 180 116" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="178" height="114" rx="8" fill="#FAF8F4" stroke="#D6D3CD"/>
      <rect x="1" y="8" width="178" height="20" fill="#C9D6E3"/>
      <path d="M1 25 L54 14 L106 23 L148 13 L179 24 L179 28 L1 28 Z" fill="#6D859E"/>
      <rect x="14" y="34" width="96" height="7" rx="2" fill="#181A1E"/>
      <rect x="132" y="34" width="34" height="7" rx="2" fill="#181A1E"/>
      <line x1="14" y1="46" x2="166" y2="46" stroke="#181A1E" stroke-width="1.2"/>
      <rect x="14" y="52" width="28" height="7" rx="2" fill="#9E5610"/>
      <rect x="46" y="52" width="28" height="7" rx="2" fill="#E6E2D8"/>
      <rect x="78" y="52" width="28" height="7" rx="2" fill="#E6E2D8"/>
      <rect x="14" y="65" width="24" height="4.5" rx="1.5" fill="#181A1E"/>
      <rect x="44" y="65" width="34" height="4.5" rx="1.5" fill="#49505A"/>
      <rect x="84" y="65" width="80" height="4.5" rx="1.5" fill="#181A1E"/>
      <rect x="14" y="76" width="24" height="4.5" rx="1.5" fill="#181A1E"/>
      <rect x="44" y="76" width="34" height="4.5" rx="1.5" fill="#49505A"/>
      <rect x="84" y="76" width="72" height="4.5" rx="1.5" fill="#181A1E"/>
      <rect x="14" y="87" width="24" height="4.5" rx="1.5" fill="#70757F"/>
      <rect x="44" y="87" width="110" height="4.5" rx="1.5" fill="#70757F"/>
      <rect x="14" y="98" width="24" height="4.5" rx="1.5" fill="#181A1E"/>
      <rect x="44" y="98" width="34" height="4.5" rx="1.5" fill="#49505A"/>
      <rect x="84" y="98" width="76" height="4.5" rx="1.5" fill="#181A1E"/>
    </svg>`,
  },
];

// 각 행사 유형마다 딱 1개의 전체 디자인 카드에만 '추천' 배지를 부착 (§5)
export const RECOMMENDED_DESIGN_BY_EVENT_TYPE = {
  'solo-single': 'lecture-focus',
  'solo-intensive': 'lecture-focus',
  'solo-series': 'lecture-focus',
  'multi-single-day': 'schedule-focus',
  'multi-multi-day': 'photo-focus',
  'small-workshop': 'schedule-focus',
  'intl-conference': 'photo-focus',
};

export function getSampleScheduleSummaryForType(typeId) {
  const fix = VIRTUAL_SAMPLE_FIXTURES[typeId] || VIRTUAL_SAMPLE_FIXTURES['multi-multi-day'];
  const spMap = new Map(((fix && fix.speakers) || []).map((s) => [s.id, (s.name && (s.name.ko || s.name.en)) || '']));
  const days = (fix && fix.program) || [];
  const rows = [];
  for (const d of days.slice(0, 2)) {
    const dayLbl = (d.label && (d.label.ko || d.label.en)) || d.date || '';
    for (const it of (d.items || []).slice(0, 3)) {
      const who = it.speaker_id ? (spMap.get(it.speaker_id) || '') : ((it.speaker && (it.speaker.ko || it.speaker.en)) || '');
      const title = (it.title && (it.title.ko || it.title.en)) || '';
      rows.push({
        day: days.length > 1 ? dayLbl : '',
        time: it.time || '',
        title: who ? `${title} (${who})` : title,
      });
      if (rows.length >= 4) break;
    }
    if (rows.length >= 4) break;
  }
  return rows;
}

export const EVENT_TYPE_BY_ID = Object.fromEntries(EVENT_TYPES_7.map((t) => [t.id, t]));

// 원고가 비어 있는지 확인 (예시 데이터는 절대 원고로 세지 않음)
export function isUserManuscriptBlank(d) {
  if (!d || typeof d !== 'object') return true;
  const tl = (o) => (o && typeof o === 'object' ? ((o.ko || '').trim() || (o.en || '').trim()) : String(o || '').trim());
  const hasTitle = Boolean(tl(d.title));
  const hasVenue = Boolean(d.venue && tl(d.venue.name));
  const hasSpeakers = Array.isArray(d.speakers) && d.speakers.some((s) => s && tl(s.name));
  const hasProgram = Array.isArray(d.program) && d.program.some((p) => p && (p.date || (Array.isArray(p.items) && p.items.length)));
  return !(hasTitle || hasVenue || hasSpeakers || hasProgram);
}

// 선택한 유형/수정자와 현재 사용자 원고 사이의 차이(충돌) 안내 (원고 삭제 금지)
export function detectManuscriptConflicts(d, modifiers, typeId) {
  if (!d || isUserManuscriptBlank(d)) return [];
  const tl = (o) => (o && typeof o === 'object' ? ((o.ko || '').trim() || (o.en || '').trim()) : String(o || '').trim());
  const spCount = (d.speakers || []).filter((s) => s && tl(s.name)).length;
  const dayCount = (d.program || []).length;
  const talkCount = (d.program || []).reduce((acc, day) => acc + ((day && day.items) || []).filter((it) => it && !['break', 'meal', 'registration', 'social'].includes(it.kind)).length, 0);
  const m = modifiers || (EVENT_TYPE_BY_ID[typeId] && EVENT_TYPE_BY_ID[typeId].modifiers) || {};
  const notes = [];
  if (m.speaker_scale === 'solo' && spCount > 1) {
    notes.push(`현재 원고에 연사 ${spCount}명이 등록되어 있습니다. 1인 강연 레이아웃을 선택해도 기존 연사 명단(${spCount}명)은 삭제하지 않고 보존합니다.`);
  }
  if (m.day_scale === 'single-talk' && (dayCount > 1 || talkCount > 1)) {
    notes.push(`현재 원고에 일정 ${dayCount}일(발표 ${talkCount}건)이 들어 있습니다. 단일 강연 구성을 시험해도 기존 날짜·시간표 데이터는 그대로 유지됩니다.`);
  } else if (m.day_scale === 'single-day' && dayCount > 1) {
    notes.push(`현재 원고에 ${dayCount}일 일정이 있습니다. 하루 행사 구성으로 전환해도 작성해 둔 ${dayCount}일 시간표는 삭제되지 않습니다.`);
  }
  if (m.international) {
    const missingEnTitle = tl(d.title) && !(d.title && (d.title.en || '').trim());
    if (missingEnTitle) {
      notes.push('국제학회(한영 안내) 모드가 켜졌습니다. 영문 행사명(title.en)을 함께 입력하면 해외 참가자 첫 화면이 더욱 자연스럽게 표시됩니다.');
    }
  }
  return notes;
}

// 조합된 수정자로부터 editorial_design.body_mode 와 event_archetype 결정
export function resolveEditorialFromModifiers(typeId, modifiers) {
  const m = modifiers || (EVENT_TYPE_BY_ID[typeId] && EVENT_TYPE_BY_ID[typeId].modifiers) || {};
  let body_mode = 'multiday-monograph';
  if (m.small_scale && m.day_scale !== 'multi-day') {
    body_mode = 'workshop-compact';
  } else if (m.speaker_scale === 'solo') {
    if (m.day_scale === 'single-talk') body_mode = 'single-lecture';
    else if (m.day_scale === 'single-day') body_mode = 'intensive-day';
    else body_mode = 'series-axis';
  } else if (m.international && m.day_scale === 'multi-day') {
    body_mode = 'congress-roles';
  } else if (m.day_scale === 'single-day' || m.day_scale === 'single-talk') {
    body_mode = 'timetable';
  } else {
    body_mode = 'multiday-monograph';
  }
  const archMap = { 'intl-conference': 'international-conf' };
  return {
    event_archetype: archMap[typeId] || typeId || 'multi-multi-day',
    body_mode,
    small_scale: Boolean(m.small_scale),
    international: Boolean(m.international),
    speaker_scale: m.speaker_scale || 'multi',
    day_scale: m.day_scale || 'multi-day',
  };
}

// 미리보기 전용 가상 예시 7종 (모두 가상 인물·가상 행사, _virtual_sample: true 표식)
export const VIRTUAL_SAMPLE_FIXTURES = {
  'solo-single': {
    _virtual_sample: true,
    slug: 'sample-solo-single-2027',
    web_style: 'editorial',
    lang_default: 'ko',
    title: { ko: '기후 모형과 확률 편미분방정식 초청 강연 2027', en: 'Invited Lecture on Climate Models & Stochastic PDEs 2027' },
    short_title: { ko: '확률 편미분 특강', en: 'SPDE Lecture' },
    subtitle: { ko: '수리과학 콜로퀴움 특별 초청 강연', en: 'Special Colloquium in Mathematical Sciences' },
    host: { ko: '예시대학교 수리과학연구소', en: 'Institute of Mathematical Sciences, Example University' },
    dates: { start: '2027-04-15', end: '2027-04-15', display: { ko: '2027년 4월 15일(목) 16:00–17:20', en: 'Thu, Apr 15, 2027 · 16:00–17:20' } },
    venue: {
      name: { ko: '예시대학교 자연과학관', en: 'Natural Sciences Building, Example University' },
      room: { ko: '301호 세미나실', en: 'Seminar Room 301' },
      address: { ko: '서울특별시 관악구 예시로 1 (가상 주소)', en: '1 Example-ro, Gwanak-gu, Seoul (Sample)' },
      directions: { ko: '2호선 예시역 3번 출구에서 캠퍼스 순환버스 이용 후 자연과학관 정류장 하차.', en: 'Take the campus shuttle from Exit 3 of Example Station and get off at Natural Sciences Bldg.' },
    },
    about: {
      ko: '대기·해양 결합 모형에서 나타나는 비선형 확률 편미분방정식의 장시간 거동과 수치 근사 안정성을 최신 연구 결과와 함께 소개합니다.',
      en: 'An overview of long-time behavior and numerical stability of nonlinear stochastic PDEs arising in coupled atmosphere-ocean models.',
    },
    registration: { status: 'not_required', timezone: 'Asia/Seoul', fee: { ko: '무료 · 별도 사전등록 없이 현장 참석', en: 'Free · Walk-in attendance welcome' } },
    speakers: [
      {
        id: 'jisoo-han',
        name: { ko: '한지수', en: 'Jisoo Han' },
        affiliation: { ko: '북유럽기후수리연구소 선임연구원 (가상)', en: 'Nordic Institute for Climate Mathematics (Sample)' },
        title: { ko: '해양 난류 경계층에서의 확률적 에너지 보존과 특이 극한', en: 'Stochastic Energy Conservation and Singular Limits in Ocean Boundary Turbulence' },
        abstract: {
          ko: '본 강연에서는 회전 유체 방정식에 곱셈형 확률 섭동이 더해졌을 때 불변 측도의 존재성과 격자 세분화 극한을 다룹니다. 학부 고학년과 대학원생도 따라올 수 있도록 물리적 배경부터 차례대로 설명합니다.',
          en: 'We examine invariant measures and grid-refinement limits for rotating fluid equations under multiplicative stochastic forcing, starting from physical intuition.',
        },
      },
    ],
    program: [
      {
        date: '2027-04-15',
        label: { ko: '4월 15일(목)', en: 'Apr 15 (Thu)' },
        items: [
          { time: '16:00–17:00', kind: 'talk', speaker_id: 'jisoo-han', title: { ko: '초청 강연', en: 'Invited Lecture' } },
          { time: '17:00–17:20', kind: 'other', title: { ko: '질의응답 및 다과 교류', en: 'Q&A and Refreshments' } },
        ],
      },
    ],
    editorial_design: { composition: 'monograph-ledger', body_mode: 'single-lecture', event_archetype: 'solo-single', title_font: 'serif', paper_tone: 'warm-paper' },
  },

  'solo-intensive': {
    _virtual_sample: true,
    slug: 'sample-solo-intensive-2027',
    web_style: 'editorial',
    lang_default: 'ko',
    title: { ko: '고문헌 디지털 판독 하루 집중 강좌 2027', en: 'One-Day Intensive Course on Digital Paleography 2027' },
    short_title: { ko: '고문헌 판독 강좌', en: 'Paleography Intensive' },
    subtitle: { ko: '오전 기초 원리부터 오후 전산 전사 실습까지 하루 완결 강의', en: 'Morning fundamentals to afternoon transcription methods' },
    host: { ko: '예시대학교 인문데이터센터', en: 'Center for Humanities Data, Example University' },
    dates: { start: '2027-05-08', end: '2027-05-08', display: { ko: '2027년 5월 8일(토) 10:00–17:00', en: 'Sat, May 8, 2027 · 10:00–17:00' } },
    venue: {
      name: { ko: '예시대학교 인문관', en: 'Humanities Hall, Example University' },
      room: { ko: '204호 디지털 아카이브실', en: 'Room 204, Digital Archive Lab' },
      address: { ko: '서울특별시 관악구 예시로 1 인문관', en: 'Humanities Hall, 1 Example-ro, Seoul' },
    },
    registration: { status: 'open', deadline: '2027-05-03', timezone: 'Asia/Seoul', fee: { ko: '무료 (정원 35명 선착순)', en: 'Free (35 seats)' }, form_url: 'https://example.org/register-sample' },
    speakers: [
      {
        id: 'minseok-ryu',
        name: { ko: '류민석', en: 'Minseok Ryu' },
        affiliation: { ko: '예시대학교 국사학과 교수 (가상)', en: 'Dept. of Korean History, Example University (Sample)' },
        title: { ko: '초서·행서 사료의 광학 분할과 문맥 교정 방법론', en: 'Optical Segmentation and Contextual Verification of Cursive Manuscripts' },
        abstract: { ko: '오전 2강과 오후 2강에 걸쳐 필사본 사료의 이미지 전처리, 자형 비교, 오독 검증 절차를 단계별로 강의합니다.', en: 'Four consecutive lectures covering image preprocessing, glyph comparison, and error verification.' },
      },
    ],
    program: [
      {
        date: '2027-05-08',
        label: { ko: '5월 8일(토) · 전일 집중 강의', en: 'May 8 (Sat) · Full-Day Intensive' },
        items: [
          { time: '10:00–11:15', kind: 'talk', speaker_id: 'minseok-ryu', title: { ko: '1강 · 필사본 스캔 규격과 행간 기준선 추출', en: 'Lecture 1 · Archival Scan Standards & Baseline Extraction' } },
          { time: '11:15–11:30', kind: 'break', title: { ko: '오전 휴식', en: 'Morning Break' } },
          { time: '11:30–12:45', kind: 'talk', speaker_id: 'minseok-ryu', title: { ko: '2강 · 이체자 사전 연동과 판독 불확실성 표기', en: 'Lecture 2 · Variant Character Lexicons & Uncertainty Markup' } },
          { time: '12:45–14:00', kind: 'meal', title: { ko: '점심 식사', en: 'Lunch Break' } },
          { time: '14:00–15:20', kind: 'talk', speaker_id: 'minseok-ryu', title: { ko: '3강 · 전사 원고와 원문 좌표의 양방향 색인 구축', en: 'Lecture 3 · Bidirectional Coordinates Between Image & Transcript' } },
          { time: '15:20–15:40', kind: 'break', title: { ko: '오후 휴식 및 다과', en: 'Afternoon Tea Break' } },
          { time: '15:40–17:00', kind: 'talk', speaker_id: 'minseok-ryu', title: { ko: '4강 · 공개 사료집 검증 사례와 질의응답', en: 'Lecture 4 · Public Corpus Audit Cases & Open Q&A' } },
        ],
      },
    ],
    editorial_design: { composition: 'monograph-ledger', body_mode: 'intensive-day', event_archetype: 'solo-intensive', title_font: 'serif', paper_tone: 'warm-paper' },
  },

  'solo-series': {
    _virtual_sample: true,
    slug: 'sample-solo-series-2027',
    web_style: 'editorial',
    lang_default: 'ko',
    title: { ko: '대수기하학과 모듈라이 공간 3일 연속 강연 2027', en: 'Three-Day Lecture Series on Moduli Spaces in Algebraic Geometry 2027' },
    short_title: { ko: '모듈라이 연속 강연', en: 'Moduli Series' },
    subtitle: { ko: '석학 초청 3회차 연속 강연 시리즈 · 회차별 강의록 제공', en: 'Distinguished 3-Part Lecture Series with Lecture Notes' },
    host: { ko: '예시대학교 기하학연구센터', en: 'Geometry Research Center, Example University' },
    dates: { start: '2027-06-09', end: '2027-06-11', display: { ko: '2027년 6월 9일(수) – 6월 11일(금) 매일 15:00', en: 'Jun 9–11, 2027 · Daily at 15:00' } },
    venue: {
      name: { ko: '예시대학교 상산수리관', en: 'Mathematical Sciences Bldg., Example University' },
      room: { ko: '101호 대형강의실', en: 'Lecture Hall 101' },
    },
    about: {
      ko: '3일에 걸쳐 곡선과 층의 모듈라이 공간의 안정성 조건부터 쌍유리 기하학적 응용까지 체계적으로 다루는 연속 강연입니다.',
      en: 'A systematic three-day series tracing stability conditions on moduli spaces of curves and sheaves through birational applications.',
    },
    registration: { status: 'open', deadline: '2027-06-04', timezone: 'Asia/Seoul', fee: { ko: '무료', en: 'Free' }, form_url: 'https://example.org/series-register' },
    speakers: [
      {
        id: 'claire-moreau',
        name: { ko: '클레어 모로', en: 'Claire Moreau' },
        affiliation: { ko: '파리고등수리원 교수 (가상)', en: 'Institut des Hautes Études Mathématiques (Sample)' },
        title: { ko: '안정성 벽 교차와 모듈라이 공간의 쌍유리 변환', en: 'Wall-Crossing of Stability Conditions and Birational Geometry of Moduli' },
        abstract: { ko: '1회차에서는 기초 구성과 고전적 불변량을, 2회차에서는 브리지랜드 안정성 벽 교차를, 3회차에서는 최근 미해결 문제와의 연결을 다룹니다.', en: 'Part I covers classical invariants; Part II develops Bridgeland wall-crossing; Part III connects to open conjectures.' },
      },
    ],
    program: [
      {
        date: '2027-06-09',
        label: { ko: '1회차 · 6월 9일(수)', en: 'Lecture I · Jun 9 (Wed)' },
        items: [{ time: '15:00–16:30', kind: 'talk', speaker_id: 'claire-moreau', title: { ko: '제1회 · 모듈라이 공간의 국소 구조와 변형 이론', en: 'Part I · Local Structure & Deformation Theory of Moduli' }, note: { ko: '강의록 1장 배포', en: 'Lecture Notes Ch. 1' } }],
      },
      {
        date: '2027-06-10',
        label: { ko: '2회차 · 6월 10일(목)', en: 'Lecture II · Jun 10 (Thu)' },
        items: [{ time: '15:00–16:30', kind: 'talk', speaker_id: 'claire-moreau', title: { ko: '제2회 · 안정성 조건의 공간과 벽 교차 공식', en: 'Part II · Spaces of Stability Conditions & Wall-Crossing Formulas' }, note: { ko: '강의록 2장 배포', en: 'Lecture Notes Ch. 2' } }],
      },
      {
        date: '2027-06-11',
        label: { ko: '3회차 · 6월 11일(금)', en: 'Lecture III · Jun 11 (Fri)' },
        items: [{ time: '15:00–16:30', kind: 'talk', speaker_id: 'claire-moreau', title: { ko: '제3회 · 쌍유리 모형 복원과 열린 문제들', en: 'Part III · Birational Model Reconstruction & Open Problems' }, note: { ko: '강의록 3장 및 종합 질의', en: 'Lecture Notes Ch. 3 & Discussion' } }],
      },
    ],
    editorial_design: { composition: 'monograph-ledger', body_mode: 'series-axis', event_archetype: 'solo-series', title_font: 'serif', paper_tone: 'warm-paper' },
  },

  'multi-single-day': {
    _virtual_sample: true,
    slug: 'sample-multi-day1-2027',
    web_style: 'editorial',
    lang_default: 'ko',
    title: { ko: '도시 생태와 미시기후 관측 봄 심포지엄 2027', en: 'Spring Symposium on Urban Ecology & Microclimate Observation 2027' },
    short_title: { ko: '도시생태 심포지엄', en: 'Urban Ecology 2027' },
    subtitle: { ko: '관측망·토양 수분·녹지 열환경 분야 4인 초청 발표와 종합 토론', en: 'Four invited talks and panel discussion on urban microclimate' },
    host: { ko: '예시대학교 환경생태연구소', en: 'Institute of Environmental Ecology, Example University' },
    dates: { start: '2027-04-23', end: '2027-04-23', display: { ko: '2027년 4월 23일(금) 13:00–18:00', en: 'Fri, Apr 23, 2027 · 13:00–18:00' } },
    venue: {
      name: { ko: '예시대학교 환경대학원', en: 'Graduate School of Environmental Studies' },
      room: { ko: '글로컬홀 (102호)', en: 'Glocal Hall (Room 102)' },
    },
    registration: { status: 'open', deadline: '2027-04-19', timezone: 'Asia/Seoul', fee: { ko: '무료 (사전등록 시 자료집 제공)', en: 'Free (Proceedings book with registration)' }, form_url: 'https://example.org/urban-ecology-reg' },
    speakers: [
      { id: 'soyeon-park', name: { ko: '박소연', en: 'Soyeon Park' }, affiliation: { ko: '예시대학교 환경계획학과 (가상)', en: 'Example Univ.' }, title: { ko: '고밀도 도심 가로수의 증산 냉각 효과 실측', en: 'Measured Transpiration Cooling of Street Canopies' }, abstract: { ko: '3년간 42개 미시기상 센서에서 수집한 여름철 열섬 완화 데이터를 분석합니다.', en: 'Analysis of 3-year sensor observations across 42 street canyons.' } },
      { id: 'donghyun-cho', name: { ko: '조동현', en: 'Donghyun Cho' }, affiliation: { ko: '국립기후관측원 (가상)', en: 'National Climate Observatory' }, title: { ko: '야간 복사 냉각과 골목 바람길의 고해상도 모사', en: 'High-Resolution Simulation of Nocturnal Radiative Cooling' }, abstract: { ko: '건물 형상과 지표 재질에 따른 야간 바람길 형성을 격자 모형으로 검증합니다.', en: 'Grid validation of nocturnal ventilation corridors.' } },
      { id: 'haein-jung', name: { ko: '정해인', en: 'Haein Jung' }, affiliation: { ko: '한강생태연구원 (가상)', en: 'River Ecology Institute' }, title: { ko: '투수성 토양 복원이 집중호우 유출에 미치는 영향', en: 'Permeable Soil Restoration and Stormwater Runoff' }, abstract: { ko: '도시 소하천 유역의 토양 수분 보유력과 첨두 유량 저감 효과를 비교합니다.', en: 'Comparison of soil moisture retention and peak runoff reduction.' } },
    ],
    program: [
      {
        date: '2027-04-23',
        label: { ko: '4월 23일(금)', en: 'Apr 23 (Fri)' },
        items: [
          { time: '13:00–13:30', kind: 'registration', title: { ko: '등록 및 자료집 배부', en: 'Registration' } },
          { time: '13:30–14:20', kind: 'talk', speaker_id: 'soyeon-park', title: { ko: '초청 발표 1', en: 'Invited Talk 1' } },
          { time: '14:20–15:10', kind: 'talk', speaker_id: 'donghyun-cho', title: { ko: '초청 발표 2', en: 'Invited Talk 2' } },
          { time: '15:10–15:30', kind: 'break', title: { ko: '휴식', en: 'Coffee Break' } },
          { time: '15:30–16:20', kind: 'talk', speaker_id: 'haein-jung', title: { ko: '초청 발표 3', en: 'Invited Talk 3' } },
          { time: '16:20–17:30', kind: 'other', title: { ko: '종합 패널 토론', en: 'General Panel Discussion' }, speaker: { ko: '좌장: 김태윤 (예시대학교)', en: 'Chair: Taeyoon Kim' } },
        ],
      },
    ],
    editorial_design: { composition: 'monograph-ledger', body_mode: 'timetable', event_archetype: 'multi-single-day', title_font: 'serif', paper_tone: 'warm-paper' },
  },

  'multi-multi-day': {
    _virtual_sample: true,
    slug: 'sample-multi-days-2027',
    web_style: 'editorial',
    lang_default: 'ko',
    title: { ko: '한국 수리물리·양자정보 공동 학술대회 2027', en: 'Joint Conference on Mathematical Physics & Quantum Information 2027' },
    short_title: { ko: '수리물리 학술대회', en: 'MPQI 2027' },
    subtitle: { ko: '양자 다체계, 위상 물질, 양자 오류 정정의 교차 연구', en: 'Intersections of Quantum Many-Body Systems, Topological Matter & Error Correction' },
    host: { ko: '예시대학교 물리천문학과 · 수리과학부 공동 주관', en: 'Depts. of Physics & Mathematical Sciences, Example University' },
    dates: { start: '2027-07-14', end: '2027-07-16', display: { ko: '2027년 7월 14일(수) – 7월 16일(금)', en: 'Jul 14–16, 2027' } },
    venue: {
      name: { ko: '예시대학교 문화관', en: 'Culture Hall, Example University' },
      room: { ko: '중강당 및 세미나실 A·B', en: 'Main Auditorium & Rooms A·B' },
    },
    registration: { status: 'open', deadline: '2027-07-05', timezone: 'Asia/Seoul', fee: { ko: '일반 50,000원 · 학생 무료', en: 'Regular KRW 50,000 · Students Free' }, form_url: 'https://example.org/mpqi-2027' },
    speakers: [
      { id: 'seojun-lee', name: { ko: '이서준', en: 'Seojun Lee' }, affiliation: { ko: '예시대학교 (가상)', en: 'Example Univ.' }, title: { ko: '위상 양자 부호의 열역학적 임계점', en: 'Thermodynamic Thresholds of Topological Quantum Codes' }, abstract: { ko: '격자 게이지 모형과 연결된 양자 오류 정정 부호의 유한 온도 복원 한계를 규명합니다.', en: 'Finite-temperature recovery thresholds via lattice gauge dualities.' } },
      { id: 'yuna-choi', name: { ko: '최유나', en: 'Yuna Choi' }, affiliation: { ko: '고등양자연구원 (가상)', en: 'Institute for Advanced Quantum Studies' }, title: { ko: '열린 양자 다체계의 린드블라드 스펙트럼 간극', en: 'Lindbladian Spectral Gaps in Open Many-Body Systems' }, abstract: { ko: '비평형 정상 상태로의 수렴 속도와 공간 상관 함수 감쇠 사이의 엄밀한 부등식을 증명합니다.', en: 'Rigorous bounds linking relaxation rates and spatial decay of correlations.' } },
      { id: 'hyunwoo-kang', name: { ko: '강현우', en: 'Hyunwoo Kang' }, affiliation: { ko: '동아시아수리원 (가상)', en: 'East Asia Mathematical Institute' }, title: { ko: '텐서 네트워크 표현과 얽힘 엔트로피 면적 법칙', en: 'Tensor Network Representations and Entanglement Area Laws' }, abstract: { ko: '2차원 스핀 격자 바닥 상태의 근사 복잡도와 텐서 수축 알고리즘을 소개합니다.', en: 'Approximation complexity and contraction algorithms for 2D spin ground states.' } },
      { id: 'nari-shin', name: { ko: '신나리', en: 'Nari Shin' }, affiliation: { ko: '표준양자측정연구소 (가상)', en: 'Quantum Metrology Lab' }, title: { ko: '양자 센서 배열에서의 하이젠베르크 한계 달성 조건', en: 'Achieving the Heisenberg Limit in Distributed Quantum Sensor Arrays' }, abstract: { ko: '상관 잡음 환경에서 다중 파라미터 추정의 피셔 정보 행렬 최적화를 다룹니다.', en: 'Fisher information matrix optimization under correlated noise.' } },
      { id: 'junho-baek', name: { ko: '백준호', en: 'Junho Baek' }, affiliation: { ko: '예시과학기술원 (가상)', en: 'Example Tech' }, title: { ko: '양자 회로 깊이와 고전 시뮬레이션 경계', en: 'Quantum Circuit Depth and Classical Simulation Boundaries' }, abstract: { ko: '얕은 깊이 양자 회로의 출력 분포 샘플링 난이도를 최근 결과와 함께 검토합니다.', en: 'Sampling hardness transitions in shallow-depth quantum circuits.' } },
    ],
    program: [
      {
        date: '2027-07-14',
        label: { ko: '7월 14일(수) · 1일차', en: 'Jul 14 (Wed) · Day 1' },
        items: [
          { time: '09:30–10:00', kind: 'registration', title: { ko: '등록 및 개회', en: 'Registration & Opening' } },
          { time: '10:00–11:00', kind: 'talk', speaker_id: 'seojun-lee', title: { ko: '기조강연 1', en: 'Keynote 1' }, track: { ko: '본회의장', en: 'Main Hall' } },
          { time: '11:15–12:15', kind: 'talk', speaker_id: 'yuna-choi', title: { ko: '초청강연 A1', en: 'Invited A1' }, track: { ko: '분과 A · 다체계', en: 'Track A · Many-Body' } },
        ],
      },
      {
        date: '2027-07-15',
        label: { ko: '7월 15일(목) · 2일차', en: 'Jul 15 (Thu) · Day 2' },
        items: [
          { time: '10:00–11:00', kind: 'talk', speaker_id: 'hyunwoo-kang', title: { ko: '기조강연 2', en: 'Keynote 2' }, track: { ko: '본회의장', en: 'Main Hall' } },
          { time: '14:00–15:00', kind: 'talk', speaker_id: 'nari-shin', title: { ko: '초청강연 B1', en: 'Invited B1' }, track: { ko: '분과 B · 양자측정', en: 'Track B · Metrology' } },
        ],
      },
      {
        date: '2027-07-16',
        label: { ko: '7월 16일(금) · 3일차', en: 'Jul 16 (Fri) · Day 3' },
        items: [
          { time: '10:00–11:00', kind: 'talk', speaker_id: 'junho-baek', title: { ko: '초청강연 A2', en: 'Invited A2' }, track: { ko: '분과 A · 다체계', en: 'Track A · Many-Body' } },
          { time: '11:15–12:00', kind: 'other', title: { ko: '폐회 및 신진연구자 포스터 시상', en: 'Closing & Poster Awards' } },
        ],
      },
    ],
    editorial_design: { composition: 'monograph-ledger', body_mode: 'multiday-monograph', event_archetype: 'multi-multi-day', title_font: 'serif', paper_tone: 'warm-paper' },
  },

  'small-workshop': {
    _virtual_sample: true,
    slug: 'sample-small-workshop-2027',
    web_style: 'editorial',
    lang_default: 'ko',
    title: { ko: '오픈소스 공간통계 R·Python 실습 워크숍 2027', en: 'Hands-On Workshop on Open-Source Spatial Statistics 2027' },
    short_title: { ko: '공간통계 실습', en: 'Spatial Stats Lab' },
    subtitle: { ko: '노트북 지참 소규모 실습 · 데이터 전처리부터 공간 회귀 시각화까지', en: 'Bring-your-own-laptop lab from spatial preprocessing to regression mapping' },
    host: { ko: '예시대학교 지리공간분석실', en: 'Geospatial Analysis Lab, Example University' },
    dates: { start: '2027-05-21', end: '2027-05-21', display: { ko: '2027년 5월 21일(금) 13:30–17:30', en: 'Fri, May 21, 2027 · 13:30–17:30' } },
    venue: {
      name: { ko: '예시대학교 사회과학관', en: 'Social Sciences Bldg., Example University' },
      room: { ko: '412호 전산실습실 (콘센트 좌석 24석)', en: 'Computer Lab 412 (24 seats with power outlets)' },
    },
    about: {
      ko: '준비물: 개인 노트북(Python 3.11+ 또는 R 4.3+ 사전 설치, 충전기 필수). 실습용 공개 행정구역 예제 데이터는 시작 10분 전에 로컬 폴더로 배포합니다.',
      en: 'Prerequisites: Personal laptop with Python 3.11+ or R 4.3+ installed and charger. Sample spatial datasets are distributed on-site.',
    },
    registration: {
      status: 'open',
      deadline: '2027-05-18',
      timezone: 'Asia/Seoul',
      fee: { ko: '무료 · 정원 24명 소규모 실습', en: 'Free · Limited to 24 participants' },
      note: { ko: '개인 노트북과 충전기를 꼭 지참해 주세요. 설치 안내서는 신청 확인 메일로 발송됩니다.', en: 'Please bring a laptop and charger. Setup guide will be sent upon registration.' },
      form_url: 'https://example.org/spatial-workshop',
    },
    speakers: [
      { id: 'jiwon-oh', name: { ko: '오지원', en: 'Jiwon Oh' }, affiliation: { ko: '예시대학교 지리학과 조교수 (가상)', en: 'Dept. of Geography, Example Univ.' }, title: { ko: '공간 자기상관 검정과 국지 회귀 모형 실습', en: 'Spatial Autocorrelation Tests & Local Regression Hands-On' } },
    ],
    program: [
      {
        date: '2027-05-21',
        label: { ko: '5월 21일(금) 실습 일정', en: 'May 21 (Fri) Lab Schedule' },
        items: [
          { time: '13:30–13:50', kind: 'other', title: { ko: '환경 점검 및 예제 데이터 복사', en: 'Environment Check & Dataset Setup' } },
          { time: '13:50–15:20', kind: 'talk', speaker_id: 'jiwon-oh', title: { ko: '실습 1부 · 좌표계 정합과 공간 가중치 행렬 만들기', en: 'Lab Part 1 · CRS Alignment & Spatial Weight Matrices' } },
          { time: '15:20–15:40', kind: 'break', title: { ko: '휴식 및 개별 오류 점검', en: 'Break & Troubleshooting' } },
          { time: '15:40–17:30', kind: 'talk', speaker_id: 'jiwon-oh', title: { ko: '실습 2부 · 공간 오차 모형 적합과 지도 도판 출력', en: 'Lab Part 2 · Spatial Error Models & Publication Maps' } },
        ],
      },
    ],
    workshop_prep: { bring: { ko: '개인 노트북(Python 3.11+ 또는 R 4.3+ 설치) · 전원 어댑터', en: 'Laptop (Python 3.11+ or R 4.3+) & power adapter' }, participation: { ko: '현장 대면 코드 실습 (예제 데이터 USB 배포)', en: 'In-person coding lab' }, capacity: { ko: '선착순 24명 소규모 정원', en: '24 seats max' } },
    editorial_design: { composition: 'monograph-ledger', body_mode: 'workshop-compact', event_archetype: 'small-workshop', small_scale: true, title_font: 'sans', paper_tone: 'warm-paper' },
  },

  'intl-conference': {
    _virtual_sample: true,
    slug: 'sample-intl-congress-2027',
    web_style: 'editorial',
    lang_default: 'en',
    title: { ko: '2027 동아시아 계산언어학·코퍼스 국제학술대회', en: 'East Asian Conference on Computational Linguistics & Corpora 2027' },
    short_title: { ko: 'EACLC 2027', en: 'EACLC 2027' },
    subtitle: { ko: '다국어 말뭉치 구축, 저자원 언어 처리 및 해석 가능한 언어 모형', en: 'Multilingual Corpora, Low-Resource Processing & Interpretable Language Models' },
    host: { ko: '예시대학교 언어정보연구원', en: 'Institute for Language & Information, Example University' },
    dates: { start: '2027-10-20', end: '2027-10-22', display: { ko: '2027년 10월 20일(수) – 22일(금) (한국 표준시 UTC+9)', en: 'Oct 20–22, 2027 (KST, UTC+9)' } },
    venue: {
      name: { ko: '예시대학교 국제회의동', en: 'International Conference Hall, Example University' },
      room: { ko: '컨벤션홀 101 · 분과실 201–203', en: 'Main Hall 101 & Breakout Rooms 201–203' },
      address: { ko: '서울특별시 관악구 예시로 1 국제회의동', en: '1 Example-ro, Gwanak-gu, Seoul 08826, Republic of Korea' },
      directions: { ko: '인천국제공항 제1·2터미널에서 6017번 리무진 버스 탑승 후 예시대학교 정문 정류장 하차(약 75분).', en: 'From Incheon International Airport (T1/T2), take Airport Limousine Bus 6017 directly to Example University Main Gate (~75 min).' },
    },
    registration: {
      status: 'open',
      deadline: '2027-09-30',
      timezone: 'Asia/Seoul',
      fee: { ko: '사전등록 USD 180 (국내 220,000원) · 학생 USD 60', en: 'Early Bird USD 180 · Student USD 60 (All times KST / UTC+9)' },
      form_url: 'https://example.org/eaclc2027-registration',
    },
    speakers: [
      { id: 'elena-vance', name: { ko: '엘레나 밴스', en: 'Elena Vance' }, affiliation: { ko: '에든버러대학교 (가상)', en: 'University of Edinburgh (Sample)' }, title: { ko: '문법 주석 말뭉치와 신경망 구문 표상의 정합성', en: 'Aligning Treebank Grammars with Neural Syntactic Representations' }, abstract: { ko: '38개 언어 말뭉치에서 관찰되는 구문 전이 현상을 비교 분석합니다.', en: 'Cross-linguistic analysis of syntactic transfer across 38 treebanks.' } },
      { id: 'kenji-takahashi', name: { ko: '다카하시 겐지', en: 'Kenji Takahashi' }, affiliation: { ko: '교토언어과학원 (가상)', en: 'Kyoto Institute of Language Sciences (Sample)' }, title: { ko: '역사 문헌 코퍼스의 시대별 어휘 의미 변화 추적', en: 'Diachronic Semantic Shift Detection in Historical East Asian Corpora' }, abstract: { ko: '한자·가나·한글 병기 고문헌 말뭉치의 의미 변화 정량 지표를 제안합니다.', en: 'Quantitative metrics for semantic drift in mixed-script historical texts.' } },
      { id: 'mina-seo', name: { ko: '서미나', en: 'Mina Seo' }, affiliation: { ko: '예시대학교 언어학과 (가상)', en: 'Example University (Sample)' }, title: { ko: '방언 음성 코퍼스의 비지도 음소 경계 학습', en: 'Unsupervised Phoneme Boundary Discovery in Regional Speech Corpora' }, abstract: { ko: '소규모 전사 자료만으로 방언 변이형을 보존하는 음성 분할 기법을 발표합니다.', en: ' Variant-preserving speech segmentation under minimal transcription.' } },
    ],
    program: [
      {
        date: '2027-10-20',
        label: { ko: '10월 20일(수) · Day 1', en: 'Oct 20 (Wed) · Day 1' },
        items: [
          { time: '09:00–09:30', kind: 'registration', title: { ko: '현장 등록 및 명찰 수령', en: 'On-Site Registration & Badge Pickup' } },
          { time: '09:30–10:30', kind: 'talk', speaker_id: 'elena-vance', title: { ko: '기조강연 I', en: 'Keynote Lecture I' }, track: { ko: '컨벤션홀 101', en: 'Main Hall 101' } },
          { time: '11:00–12:00', kind: 'talk', speaker_id: 'kenji-takahashi', title: { ko: '초청 세션 · 역사 코퍼스', en: 'Invited Session · Historical Corpora' }, track: { ko: '201호', en: 'Room 201' } },
        ],
      },
      {
        date: '2027-10-21',
        label: { ko: '10월 21일(목) · Day 2', en: 'Oct 21 (Thu) · Day 2' },
        items: [
          { time: '10:00–11:00', kind: 'talk', speaker_id: 'mina-seo', title: { ko: '초청 세션 · 음성 말뭉치', en: 'Invited Session · Speech Corpora' }, track: { ko: '202호', en: 'Room 202' } },
          { time: '14:00–16:00', kind: 'other', title: { ko: '다국어 포스터 및 데모 세션', en: 'Multilingual Poster & System Demo Session' }, track: { ko: '로비 전시홀', en: 'Lobby Hall' } },
        ],
      },
    ],
    editorial_design: { composition: 'monograph-ledger', body_mode: 'congress-roles', event_archetype: 'international-conf', international: true, title_font: 'sans', paper_tone: 'cool-ash' },
  },
};

// 미리보기 렌더링용 데이터 조립:
// - previewSampleMode === 'sample' 이면 가상 예시 위에 사용자가 선택한 디자인/표지/이미지/색상/수정자만 덮어씌운 복사본을 반환 (state.data 는 절대 건드리지 않음!)
// - previewSampleMode === 'manuscript' 이면 실제 사용자 원고(state.data) 사본에 최소 빈칸 안내 플레이스홀더(저장 안 됨)만 안전하게 보완해 반환
export function buildEffectivePreviewData(userData, studioState, opts = {}) {
  const typeId = (studioState && studioState.eventType) || 'multi-multi-day';
  const mods = (studioState && studioState.modifiers) || (EVENT_TYPE_BY_ID[typeId] && EVENT_TYPE_BY_ID[typeId].modifiers) || {};
  const edResolved = resolveEditorialFromModifiers(typeId, mods);
  const publicOnly = Boolean(opts && opts.publicDeployView);
  const TEMPLATE_BY_ID = (opts && opts.templateFixtures) || {};
  const tl = (o) => (o && typeof o === 'object' ? ((o.ko || '').trim() || (o.en || '').trim()) : String(o || '').trim());

  const applyUserDesignOverrides = (baseSample, u) => {
    if (!u || typeof u !== 'object') return;
    if (u.web_style) baseSample.web_style = u.web_style;
    if (u.theme) baseSample.theme = JSON.parse(JSON.stringify(u.theme));
    if (u.hero && (u.hero.image || (u.hero.credit && (u.hero.credit.ko || u.hero.credit.en)))) {
      baseSample.hero = JSON.parse(JSON.stringify(u.hero));
    }
    if (u.logo && u.logo.src) baseSample.logo = JSON.parse(JSON.stringify(u.logo));
    if (u.photo_rights) baseSample.photo_rights = JSON.parse(JSON.stringify(u.photo_rights));
    if (u._asset_rights) baseSample._asset_rights = JSON.parse(JSON.stringify(u._asset_rights));
    if (u.artwork_manifest) baseSample.artwork_manifest = JSON.parse(JSON.stringify(u.artwork_manifest));
    if (u.scene_design) baseSample.scene_design = JSON.parse(JSON.stringify(u.scene_design));
    if (u.motion) baseSample.motion = JSON.parse(JSON.stringify(u.motion));
    if (u.editorial_design && typeof u.editorial_design === 'object') {
      baseSample.editorial_design = Object.assign({}, baseSample.editorial_design || {}, JSON.parse(JSON.stringify(u.editorial_design)));
    }
    if (u.program_default_view) {
      baseSample.program_default_view = u.program_default_view;
    }
    if (u.lifecycle && typeof u.lifecycle === 'object') {
      baseSample.lifecycle = JSON.parse(JSON.stringify(u.lifecycle));
    }
    if (u.registration && Array.isArray(u.registration.categories) && u.registration.categories.length) {
      baseSample.registration = Object.assign({}, baseSample.registration || {}, JSON.parse(JSON.stringify(u.registration)));
    }
    if (u.international_guide && typeof u.international_guide === 'object') {
      baseSample.international_guide = Object.assign({}, baseSample.international_guide || {}, JSON.parse(JSON.stringify(u.international_guide)));
    }
    if (u.general_assembly && typeof u.general_assembly === 'object') {
      baseSample.general_assembly = Object.assign({}, baseSample.general_assembly || {}, JSON.parse(JSON.stringify(u.general_assembly)));
    }
    if (Array.isArray(u.past_events) && u.past_events.length) {
      baseSample.past_events = JSON.parse(JSON.stringify(u.past_events));
    }
  };

  const activeTplId = (userData && userData.web_style && TEMPLATE_BY_ID[userData.web_style])
    ? userData.web_style
    : ((studioState && studioState.activeTemplateId && TEMPLATE_BY_ID[studioState.activeTemplateId] && (!userData || !userData.web_style)) ? studioState.activeTemplateId : '');

  // 1) 완전 예시 모드 (아직 사용자 입력이 없거나 '예시 미리보기' 상태)
  if (!publicOnly && studioState && studioState.previewSampleMode === 'sample') {
    if (activeTplId && TEMPLATE_BY_ID[activeTplId]) {
      const tplSpec = TEMPLATE_BY_ID[activeTplId];
      const baseSample = JSON.parse(JSON.stringify(tplSpec.sample));
      baseSample.web_style = activeTplId;
      applyUserDesignOverrides(baseSample, userData);
      if (userData && userData.editorial_design && userData.editorial_design._explicit_no_photo) {
        baseSample.hero = { image: '', credit: { ko: '', en: '' } };
        baseSample.editorial_design = Object.assign({}, baseSample.editorial_design || {}, { _explicit_no_photo: true, visual_mode: 'typographic' });
      }
      if (userData && userData.lifecycle) {
        baseSample.lifecycle = JSON.parse(JSON.stringify(userData.lifecycle));
      }
      return baseSample;
    }
    const baseSample = JSON.parse(JSON.stringify(VIRTUAL_SAMPLE_FIXTURES[typeId] || VIRTUAL_SAMPLE_FIXTURES['multi-multi-day']));
    applyUserDesignOverrides(baseSample, userData);
    baseSample.editorial_design = Object.assign({}, baseSample.editorial_design || {}, edResolved);
    if (userData && userData.editorial_design && userData.editorial_design._explicit_no_photo) {
      baseSample.hero = { image: '', credit: { ko: '', en: '' } };
      baseSample.editorial_design._explicit_no_photo = true;
      baseSample.editorial_design.composition = 'monograph-ledger';
    }
    if (mods.international && !(userData && userData.lang_default)) {
      baseSample.lang_default = 'en';
    } else if (!mods.international) {
      baseSample.lang_default = 'ko';
    }
    return baseSample;
  }

  // 2) 필드별 점진적 예시 보완 모드 ('hybrid'):
  // 첫 화면이나 초기 편집에서 행사명 한 줄만 입력했을 때 나머지 영역(연사·시간표·장소)이 갑자기 비어 보이지 않도록
  // 사용자가 아직 건드리지 않은 빈 구역만 가상 예시로 미리보기에 보완한다 (state.data 및 공개본에는 절대 섞이지 않음!)
  if (!publicOnly && studioState && studioState.previewSampleMode === 'hybrid') {
    const baseSample = (activeTplId && TEMPLATE_BY_ID[activeTplId])
      ? JSON.parse(JSON.stringify(TEMPLATE_BY_ID[activeTplId].sample))
      : JSON.parse(JSON.stringify(VIRTUAL_SAMPLE_FIXTURES[typeId] || VIRTUAL_SAMPLE_FIXTURES['multi-multi-day']));
    if (activeTplId) baseSample.web_style = activeTplId;
    const u = userData || {};
    const cleared = new Set((studioState && studioState.clearedSections) || []);
    applyUserDesignOverrides(baseSample, u);
    if (tl(u.title)) baseSample.title = JSON.parse(JSON.stringify(u.title));
    if (tl(u.short_title)) baseSample.short_title = JSON.parse(JSON.stringify(u.short_title));
    else if (tl(u.title)) baseSample.short_title = JSON.parse(JSON.stringify(u.title));
    if (tl(u.subtitle)) baseSample.subtitle = JSON.parse(JSON.stringify(u.subtitle));
    if (tl(u.kicker)) baseSample.kicker = JSON.parse(JSON.stringify(u.kicker));
    if (tl(u.host)) baseSample.host = JSON.parse(JSON.stringify(u.host));
    if (tl(u.about)) baseSample.about = JSON.parse(JSON.stringify(u.about));
    if (u.dates && (u.dates.start || u.dates.end || tl(u.dates.display))) {
      baseSample.dates = Object.assign({}, baseSample.dates || {}, JSON.parse(JSON.stringify(u.dates)));
    }
    if (u.venue && (tl(u.venue.name) || tl(u.venue.room) || tl(u.venue.address))) {
      baseSample.venue = Object.assign({}, baseSample.venue || {}, JSON.parse(JSON.stringify(u.venue)));
    }
    if (Array.isArray(u.speakers) && u.speakers.some((s) => s && tl(s.name))) {
      baseSample.speakers = JSON.parse(JSON.stringify(u.speakers));
    } else if (cleared.has('speakers')) {
      baseSample.speakers = [];
    }
    if (Array.isArray(u.program) && u.program.some((p) => p && (p.date || (Array.isArray(p.items) && p.items.length)))) {
      baseSample.program = JSON.parse(JSON.stringify(u.program));
    } else if (cleared.has('program')) {
      baseSample.program = [];
    }
    if (u.registration && (u.registration.form_url || u.registration.endpoint || u.registration.deadline || tl(u.registration.fee) || (Array.isArray(u.registration.categories) && u.registration.categories.length))) {
      baseSample.registration = Object.assign({}, baseSample.registration || {}, JSON.parse(JSON.stringify(u.registration)));
    }
    if (u.co_hosts && Array.isArray(u.co_hosts) && u.co_hosts.length) baseSample.co_hosts = JSON.parse(JSON.stringify(u.co_hosts));
    if (u.workshop_prep && typeof u.workshop_prep === 'object') baseSample.workshop_prep = Object.assign({}, baseSample.workshop_prep || {}, JSON.parse(JSON.stringify(u.workshop_prep)));
    if (u.general_assembly && typeof u.general_assembly === 'object') baseSample.general_assembly = Object.assign({}, baseSample.general_assembly || {}, JSON.parse(JSON.stringify(u.general_assembly)));
    if (u.international_guide && typeof u.international_guide === 'object') baseSample.international_guide = Object.assign({}, baseSample.international_guide || {}, JSON.parse(JSON.stringify(u.international_guide)));
    if (u.lifecycle && typeof u.lifecycle === 'object') baseSample.lifecycle = JSON.parse(JSON.stringify(u.lifecycle));
    baseSample.editorial_design = Object.assign({}, baseSample.editorial_design || {}, edResolved, (u.editorial_design || {}));
    baseSample._hybrid_sample_overlay = true;
    return baseSample;
  }

  // 3) 순수 사용자 원고 모드 ('manuscript' 또는 공개본 점검 'publicDeployView')
  const copy = JSON.parse(JSON.stringify(userData || {}));
  delete copy._virtual_sample;
  delete copy._hybrid_sample_overlay;
  if (!tl(copy.title)) {
    copy.title = { ko: '(행사명을 입력해 주세요)', en: '(Enter official event title)' };
  }
  if (!copy.venue || !tl(copy.venue.name)) {
    copy.venue = Object.assign({}, copy.venue || {}, {
      name: { ko: '(장소·기관명을 입력해 주세요)', en: '(Enter venue)' },
    });
  }
  if (!copy.web_style) copy.web_style = activeTplId || 'editorial';
  if (copy.web_style === 'editorial') {
    copy.editorial_design = Object.assign({}, copy.editorial_design || {}, edResolved, (copy.editorial_design || {}));
  }
  return copy;
}
