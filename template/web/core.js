/* ------------------------------------------------------------------
   conference-site — Shared Functional Core (template/web/core.js)
   Powers form-study (A), editorial-index (B), and field-forum (C)
   from a single codebase without duplicating business logic.
------------------------------------------------------------------- */
(function () {
  'use strict';

  var UI = {
    ko: {
      nav_about: '소개', nav_notices: '공지', nav_program: '프로그램',
      nav_speakers: '연사·초록', nav_registration: '등록', nav_venue: '오시는 길',
      nav_materials: '공개 자료', nav_committee: '위원회', nav_contact: '문의',
      hero_register: '사전등록', hero_register_ext: '사전등록 신청하기',
      hero_program: '프로그램 보기', hero_schedule_first: '전체 일정 보기',
      hero_materials_first: '발표자료·기록 보기', hero_ics: '캘린더 저장 (.ics)',
      status_soon: '사전등록 준비 중', status_closed: '사전등록 마감',
      status_not_required: '사전등록 없이 현장 참석', status_ended: '행사 종료',
      dates: '일시', venue: '장소', host: '주최·주관', room: '강의실',
      venue_tba: '장소 추후 공지', tentative: '예정',
      ended_banner: '본 행사는 종료되었습니다. 공개된 발표자료와 기록을 확인하실 수 있습니다.',
      ended_no_mat: '본 행사는 종료되었습니다.',
      time: '시간', session: '발표 및 일정', track_all: '전체 트랙', day_all: '전체 날짜',
      index_board_title: '일정 색인', index_sessions: '{n}개 일정',
      photo_full: '전체 사진 보기', photo_crop: '프레임 맞춤',
      abstract_open: '초록 보기', abstract_close: '초록 닫기',
      slides: '발표자료', website: '홈페이지', talk_tba: '강연 제목 추후 공지',
      ab_title: '초록집', ab_desc: '강연 제목과 초록을 한 권으로 묶은 문서입니다.',
      ab_open: '새 창에서 보기', ab_download: 'PDF 내려받기',
      materials_title: '공개 발표자료 및 기록',
      reg_title: '사전등록', reg_open_ext: '외부 신청 양식 열기',
      reg_closed: '사전등록이 마감되었습니다. 아래 프로그램과 오시는 길 안내를 확인해 주세요.',
      reg_soon: '사전등록 양식을 준비하고 있습니다. 신청 주소가 확정되면 이 자리에 공개됩니다.',
      reg_ended: '행사가 종료되어 사전등록을 받지 않습니다.',
      reg_not_required: '별도 사전등록 없이 행사 당일 현장에 참석하실 수 있습니다.',
      reg_deadline: '등록 마감', reg_fee: '등록비', reg_tz_note: '기준 시간대',
      tba: '추후 공지',
      reg_form_title: '참석 등록', reg_required_note: '* 표시는 필수 입력 항목입니다.',
      reg_name: '성명', reg_name_ph: '예) 홍길동',
      reg_aff: '소속 기관', reg_aff_ph: '예) 서울대학교 수리과학부',
      reg_email: '이메일', reg_email_ph: '본인 이메일 주소',
      reg_email_help: '행사 안내 연락에만 사용하며 공개 홈페이지에는 표시되지 않습니다.',
      reg_attend: '참석 구분', reg_attend_help: '참석하실 일정을 하나 선택해 주세요.',
      reg_consent_public: '참가자 명단에 성명과 소속을 게시하는 것에 동의합니다. (선택)',
      reg_consent_privacy: '개인정보 수집·이용에 동의합니다. (필수)',
      reg_privacy_view: '개인정보 수집·이용 안내 전문 보기',
      reg_submit: '등록 신청하기', reg_sending: '접수 중…',
      reg_compare_blocked: '디자인 비교용 작은 미리보기에서는 실제 신청이 전송되지 않습니다.',
      reg_err_name: '성명을 입력해 주세요.', reg_err_affiliation: '소속 기관을 입력해 주세요.',
      reg_err_email: '올바른 이메일 주소를 입력해 주세요.', reg_err_option: '참석 구분을 선택해 주세요.',
      reg_err_privacy: '개인정보 수집·이용에 동의하셔야 등록할 수 있습니다.',
      reg_err_check: '입력 항목을 다시 확인해 주세요.',
      reg_err_network: '접수 서버에 연결하지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.',
      reg_err_send: '등록을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
      reg_err_closed: '사전등록이 마감되어 접수할 수 없습니다.',
      reg_err_fast: '너무 빠르게 제출되었습니다. 잠시 후 다시 눌러 주세요.',
      reg_err_busy: '접수 요청이 많아 지연되고 있습니다. 잠시 후 다시 시도해 주세요.',
      reg_err_full: '접수 정원이 마감되었습니다. 문의처로 연락해 주세요.',
      reg_done_title: '사전등록이 접수되었습니다.',
      reg_done_dup: '같은 이메일과 참석 구분으로 이미 접수되어 중복 기록하지 않았습니다.',
      reg_done_again: '이전 접수 내역이 있어 이번 신청을 추가로 기록했습니다. 변경·취소는 문의처로 알려 주세요.',
      reg_done_note: '자동 확인 메일은 발송되지 않습니다. 변경이나 취소는 문의처로 연락해 주세요.',
      reg_receipt: '접수 요약', reg_list_yes: '명단 게시 동의', reg_list_no: '명단 미게시',
      reg_another: '다른 참가자 추가 등록',
      reg_fallback: '내장 양식이 열리지 않으면', reg_fallback_link: '외부 신청서로 등록하기',
      participants_title: '참가자 명단', participants_count: '공개 동의 참가자 {n}명',
      participants_none: '참가자 명단은 추후 게시됩니다.',
      map: '지도 열기', address: '주소', directions: '교통·찾아오시는 길',
      routes_title: '교통수단별 오시는 방법', campus_map_title: '캠퍼스 안내도',
      campus_map_open: '캠퍼스 지도 보기', accommodation: '숙박 안내', map_embed: '행사장 지도',
      source: '출처', downloads_title: '자료 내려받기', gallery_title: '행사 사진',
      sponsors_title: '주최·후원', poster_title: '공식 포스터',
      poster_view: '포스터 크게 보기', poster_pdf: '포스터 PDF',
      contact_tba: '문의처는 추후 공지됩니다.', email_check: '이메일 주소 보기',
      email_to: '이메일 보내기', email_modal_title: '이메일 주소 확인',
      email_instruction: '자동 수집 방지를 위해 아래 다섯 자리 숫자를 입력해 주세요.',
      email_code_alt: '확인 숫자 이미지', email_refresh: '새 코드', email_audio: '음성 안내',
      email_audio_unsupported: '이 브라우저에서는 음성 읽기를 지원하지 않습니다.',
      email_confirm: '확인', email_wrong: '숫자가 일치하지 않습니다. 새 숫자를 입력해 주세요.',
      email_policy: '개인정보 보호를 위해 스팸 수집기를 차단하고 있습니다.',
      email_revealed: '확인된 이메일 주소', email_send: '메일 앱 열기',
      email_copy: '주소 복사', email_copied: '복사됨', email_close: '닫기',
      email_hint: '메일 앱이 열리지 않으면 주소를 복사해 사용해 주세요.',
      email_copy_blocked: '주소를 선택해 두었습니다. Ctrl+C(Mac은 Cmd+C)로 복사하세요.',
      updated: '최종 수정', top: '맨 위로'
    },
    en: {
      nav_about: 'About', nav_notices: 'Notices', nav_program: 'Program',
      nav_speakers: 'Speakers', nav_registration: 'Registration', nav_venue: 'Venue',
      nav_materials: 'Materials', nav_committee: 'Committees', nav_contact: 'Contact',
      hero_register: 'Register', hero_register_ext: 'Open registration form',
      hero_program: 'View program', hero_schedule_first: 'View full schedule',
      hero_materials_first: 'Slides & records', hero_ics: 'Add to calendar (.ics)',
      status_soon: 'Registration opening soon', status_closed: 'Registration closed',
      status_not_required: 'Open attendance (no registration)', status_ended: 'Event concluded',
      dates: 'Dates', venue: 'Venue', host: 'Organized by', room: 'Room',
      venue_tba: 'Venue to be announced', tentative: 'Tentative',
      ended_banner: 'This event has concluded. Published slides and records remain available below.',
      ended_no_mat: 'This event has concluded.',
      time: 'Time', session: 'Session', track_all: 'All tracks', day_all: 'All days',
      index_board_title: 'Program Index', index_sessions: '{n} items',
      photo_full: 'Show full photo', photo_crop: 'Fit frame',
      abstract_open: 'Abstract', abstract_close: 'Hide abstract',
      slides: 'Slides', website: 'Website', talk_tba: 'Title to be announced',
      ab_title: 'Book of Abstracts', ab_desc: 'All talk titles and abstracts in a single PDF.',
      ab_open: 'Open PDF', ab_download: 'Download PDF',
      materials_title: 'Published Slides & Materials',
      reg_title: 'Registration', reg_open_ext: 'Go to registration form',
      reg_closed: 'Registration is closed. Please see the program and venue details below.',
      reg_soon: 'The registration link is being prepared and will be posted here once confirmed.',
      reg_ended: 'Registration is closed because the event has concluded.',
      reg_not_required: 'No advance registration is required to attend.',
      reg_deadline: 'Deadline', reg_fee: 'Fee', reg_tz_note: 'Time zone',
      tba: 'To be announced',
      reg_form_title: 'Register to Attend', reg_required_note: 'Fields marked * are required.',
      reg_name: 'Full name', reg_name_ph: 'e.g. Gildong Hong',
      reg_aff: 'Affiliation', reg_aff_ph: 'e.g. Seoul National University',
      reg_email: 'Email', reg_email_ph: 'you' + '\x40example.org',
      reg_email_help: 'Used only for event updates and never shown publicly on this website.',
      reg_attend: 'Attendance option', reg_attend_help: 'Please select one attendance option.',
      reg_consent_public: 'List my name and affiliation on the public participant list. (optional)',
      reg_consent_privacy: 'I agree to the collection and use of personal information. (required)',
      reg_privacy_view: 'Read full privacy notice',
      reg_submit: 'Submit registration', reg_sending: 'Submitting…',
      reg_compare_blocked: 'Live submission is disabled inside small design-comparison previews.',
      reg_err_name: 'Please enter your full name.', reg_err_affiliation: 'Please enter your affiliation.',
      reg_err_email: 'Please enter a valid email address.', reg_err_option: 'Please choose an attendance option.',
      reg_err_privacy: 'You must agree to the privacy notice to register.',
      reg_err_check: 'Please review the highlighted fields.',
      reg_err_network: 'Could not connect to the registration endpoint. Please try again.',
      reg_err_send: 'Could not complete registration. Please try again later.',
      reg_err_closed: 'Registration is closed.',
      reg_err_fast: 'Submitted too quickly. Please wait a moment and try again.',
      reg_err_busy: 'Server is busy. Please try again shortly.',
      reg_err_full: 'Registration capacity has been reached. Please contact the organizers.',
      reg_done_title: 'Your registration has been recorded.',
      reg_done_dup: 'An identical registration already exists, so no duplicate row was added.',
      reg_done_again: 'An earlier entry existed for this email; your new entry was recorded as well.',
      reg_done_note: 'No automated confirmation email is sent. Contact the organizers for changes.',
      reg_receipt: 'Submitted details', reg_list_yes: 'Listed publicly', reg_list_no: 'Not listed publicly',
      reg_another: 'Register another participant',
      reg_fallback: 'Having trouble with the embedded form?', reg_fallback_link: 'Open external registration form',
      participants_title: 'Participants', participants_count: '{n} participants (consented)',
      participants_none: 'The participant list will be posted later.',
      map: 'Open map', address: 'Address', directions: 'Directions',
      routes_title: 'Step-by-Step Directions', campus_map_title: 'Campus Map',
      campus_map_open: 'Campus map', accommodation: 'Accommodation', map_embed: 'Venue map',
      source: 'Source', downloads_title: 'Downloads', gallery_title: 'Photos',
      sponsors_title: 'Supported by', poster_title: 'Poster',
      poster_view: 'View full size', poster_pdf: 'Download PDF',
      contact_tba: 'Contact details will be announced.', email_check: 'Reveal email',
      email_to: 'Send email', email_modal_title: 'Confirm email address',
      email_instruction: 'Enter the 5-digit verification code shown below.',
      email_code_alt: 'Verification code image', email_refresh: 'New code', email_audio: 'Play audio',
      email_audio_unsupported: 'Speech playback is not supported in this browser.',
      email_confirm: 'Verify', email_wrong: 'Code did not match. Please try the new code.',
      email_policy: 'Email addresses are protected against automated harvesting.',
      email_revealed: 'Email address', email_send: 'Open mail app',
      email_copy: 'Copy', email_copied: 'Copied', email_close: 'Close',
      email_hint: 'If no mail client opens, copy the address above.',
      email_copy_blocked: 'Address selected. Press Ctrl+C (Cmd+C on Mac) to copy.',
      updated: 'Last updated', top: 'Back to top'
    }
  };

  var ICONS = {
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11 12 3l9 8"/><path d="M5 10v10h14V10"/></svg>',
    plane: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 16l8-3V6a2 2 0 1 1 4 0v7l8 3v2l-8-1.5V20l2 1.5V23l-4-1-4 1v-1.5l2-1.5v-5.5L2 18z"/></svg>',
    subway: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 21l2-4M15 21l-2-4"/><circle cx="9" cy="14" r=".8"/><circle cx="15" cy="14" r=".8"/></svg>',
    bus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M7 21v-3M17 21v-3"/><circle cx="8" cy="14.5" r=".8"/><circle cx="16" cy="14.5" r=".8"/></svg>',
    taxi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l1.5-5a2 2 0 0 1 2-1.5h7a2 2 0 0 1 2 1.5L19 13M3 13h18v5H3zM7 18v2M17 18v2M10 4h4"/></svg>',
    walk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4" r="1.8"/><path d="M10 21l2-6-2-3 1-4 3 2 3 1M12 15l3 2v4M8 12l-2 1"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 11l5 5 5-5M4 21h16"/></svg>'
  };

  var state = {
    data: null,
    art: {},
    styleId: document.documentElement.getAttribute('data-web-style') || 'form-study',
    lang: 'ko',
    comparePreview: false,
    embeddedOnly: false,
    activeDay: 'all',
    activeTrack: 'all',
    photoFull: false,
    reg: null
  };

  function t(key) {
    return (UI[state.lang] && UI[state.lang][key]) || UI.ko[key] || key;
  }
  function tx(obj) {
    if (obj == null) return '';
    if (typeof obj === 'string') return obj;
    var v = obj[state.lang];
    if (v == null || v === '') v = (obj.ko != null && obj.ko !== '') ? obj.ko : (obj.en || '');
    return v || '';
  }
  function has(obj) {
    return tx(obj).trim() !== '';
  }

  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    (children || []).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  function icon(name) {
    return h('span', { class: 'icon', 'aria-hidden': 'true', html: ICONS[name] || ICONS.pin });
  }

  function paragraphs(text, cls) {
    var box = h('div', { class: cls || 'prose' });
    String(text || '').split(/\n\s*\n/).forEach(function (p) {
      p = p.trim();
      if (p) box.appendChild(h('p', { text: p }));
    });
    return box;
  }

  /* ---------- Timezone-aware ISO date comparison (default Asia/Seoul) ---------- */
  function eventTimezone(d) {
    var r = (d && d.registration) || {};
    return r.timezone || (d && d.timezone) || 'Asia/Seoul';
  }

  function nowReferenceDate() {
    if (window.__confSiteNow) {
      var custom = new Date(window.__confSiteNow);
      if (!isNaN(custom.getTime())) return custom;
    }
    return new Date();
  }

  function todayIsoInTz(tz) {
    var now = nowReferenceDate();
    try {
      var parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz || 'Asia/Seoul',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).formatToParts(now);
      var y = '', m = '', d = '';
      parts.forEach(function (p) {
        if (p.type === 'year') y = p.value;
        else if (p.type === 'month') m = p.value;
        else if (p.type === 'day') d = p.value;
      });
      if (y && m && d) return y + '-' + m + '-' + d;
    } catch (e) { /* fallback below */ }
    var kst = new Date(now.getTime() + 9 * 3600 * 1000);
    return kst.getUTCFullYear() + '-' +
      String(kst.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(kst.getUTCDate()).padStart(2, '0');
  }

  function isValidIso(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  }

  function parseIsoLocal(s) {
    if (!isValidIso(s)) return null;
    var p = s.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0);
  }

  function fmtDate(iso, opts) {
    var dt = parseIsoLocal(iso);
    if (!dt) return iso || '';
    var locale = state.lang === 'ko' ? 'ko-KR' : 'en-US';
    try {
      return new Intl.DateTimeFormat(locale, opts || {
        year: 'numeric', month: 'long', day: 'numeric', weekday: 'short'
      }).format(dt);
    } catch (e) {
      return iso;
    }
  }

  function dateRange(dates) {
    if (!dates) return '';
    if (has(dates.display)) return tx(dates.display);
    if (!dates.start) return '';
    if (!dates.end || dates.end === dates.start) return fmtDate(dates.start);
    return fmtDate(dates.start) + ' – ' + fmtDate(dates.end);
  }

  function compactDateHeadline(dates) {
    if (!dates || !isValidIso(dates.start)) return dateRange(dates);
    var s = dates.start.split('-');
    var e = isValidIso(dates.end) ? dates.end.split('-') : null;
    if (!e || dates.end === dates.start) {
      return s[0] + '.' + s[1] + '.' + s[2];
    }
    if (s[0] === e[0] && s[1] === e[1]) {
      return s[0] + '.' + s[1] + '.' + s[2] + '–' + e[2];
    }
    if (s[0] === e[0]) {
      return s[0] + '.' + s[1] + '.' + s[2] + '–' + e[1] + '.' + e[2];
    }
    return s[0] + '.' + s[1] + '.' + s[2] + '–' + e[0] + '.' + e[1] + '.' + e[2];
  }

  function eventEnded(d) {
    var dates = (d && d.dates) || {};
    var endIso = isValidIso(dates.end) ? dates.end : (isValidIso(dates.start) ? dates.start : '');
    if (!endIso) return false;
    return todayIsoInTz(eventTimezone(d)) > endIso;
  }

  function hasRegistrationTarget(d) {
    var r = (d && d.registration) || {};
    return Boolean((r.endpoint && String(r.endpoint).trim()) || (r.form_url && String(r.form_url).trim()) || (r.d1 && r.d1.enabled));
  }

  /* 5 distinct states: open | soon | closed | not_required | ended.
     Never returns 'open' when no real registration target (endpoint or form_url) exists. */
  function registrationStatus(d) {
    var r = (d && d.registration) || {};
    var raw = String(r.status || 'auto').trim();
    var ended = eventEnded(d);
    var hasTarget = hasRegistrationTarget(d);
    if (ended) return 'ended';
    if (raw === 'not_required') return 'not_required';
    if (raw === 'closed') return 'closed';
    if (raw === 'soon') return 'soon';
    if (raw === 'open') return hasTarget ? 'open' : 'soon';
    if (isValidIso(r.deadline) && todayIsoInTz(eventTimezone(d)) > r.deadline) {
      return 'closed';
    }
    return hasTarget ? 'open' : 'soon';
  }

  function collectPublishedMaterials(d) {
    var items = [];
    if (d.abstract_book && d.abstract_book.file) {
      items.push({
        label: t('ab_title'),
        sub: has(d.abstract_book.note) ? tx(d.abstract_book.note) : t('ab_desc'),
        url: d.abstract_book.file
      });
    }
    (d.downloads || []).forEach(function (dl) {
      if (dl && dl.url) {
        items.push({ label: tx(dl.label) || dl.url, sub: '', url: dl.url });
      }
    });
    (d.speakers || []).forEach(function (s) {
      var slides = Array.isArray(s.slides) ? s.slides : (s.slides ? [{ url: s.slides }] : []);
      slides.forEach(function (sl, idx) {
        if (!sl || !sl.url) return;
        var spkName = tx(s.name);
        var talk = has(s.title) ? tx(s.title) : '';
        var lbl = has(sl.label) ? tx(sl.label) : (t('slides') + (slides.length > 1 ? ' ' + (idx + 1) : ''));
        items.push({
          label: (spkName ? spkName + ' — ' : '') + lbl,
          sub: talk,
          url: sl.url
        });
      });
    });
    return items;
  }

  function venueSummaryText(d) {
    var v = (d && d.venue) || {};
    var parts = [tx(v.name), tx(v.room)].map(function (x) { return x.trim(); }).filter(Boolean);
    return parts.join(' · ');
  }

  /* ---------- ICS Calendar Export (static file or on-the-fly Blob fallback) ---------- */
  function buildClientIcs(d) {
    var dates = d.dates || {};
    if (!isValidIso(dates.start)) return '';
    var startCompact = dates.start.replace(/-/g, '');
    var endDt = parseIsoLocal(isValidIso(dates.end) ? dates.end : dates.start);
    endDt.setDate(endDt.getDate() + 1);
    var endCompact = endDt.getFullYear() +
      String(endDt.getMonth() + 1).padStart(2, '0') +
      String(endDt.getDate()).padStart(2, '0');
    var esc = function (s) {
      return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
    };
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//conference-site//academic-event//KO',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:' + (d.slug || 'event') + '-' + startCompact + '@conference-site',
      'DTSTAMP:' + startCompact + 'T000000Z',
      'DTSTART;VALUE=DATE:' + startCompact,
      'DTEND;VALUE=DATE:' + endCompact,
      'SUMMARY:' + esc(tx(d.title).replace(/\s+/g, ' ').trim()),
      'LOCATION:' + esc(venueSummaryText(d)),
      'END:VEVENT',
      'END:VCALENDAR'
    ];
    return lines.join('\r\n') + '\r\n';
  }

  function makeIcsButton(d, cls) {
    var wantIcs = Boolean(d.calendar_ics) || Boolean(state.art && state.art.has_static_ics);
    if (!wantIcs || !d.dates || !isValidIso(d.dates.start)) return null;
    if (state.art && state.art.has_static_ics && !state.embeddedOnly) {
      return h('a', {
        class: cls || 'c-btn c-btn-outline',
        href: 'assets/conference.ics',
        download: (d.slug || 'conference') + '.ics'
      }, [icon('calendar'), document.createTextNode(t('hero_ics'))]);
    }
    var btn = h('button', { type: 'button', class: cls || 'c-btn c-btn-outline' }, [
      icon('calendar'), document.createTextNode(t('hero_ics'))
    ]);
    btn.addEventListener('click', function () {
      if (state.comparePreview) return;
      var body = buildClientIcs(d);
      if (!body) return;
      var blob = new Blob([body], { type: 'text/calendar;charset=utf-8' });
      var a = h('a', { href: URL.createObjectURL(blob), download: (d.slug || 'conference') + '.ics' });
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
    return btn;
  }

  /* ---------- Honest Hero Action Builder (Section 5.6) ---------- */
  function buildHeroActions(d, containerClass) {
    var box = h('div', { class: containerClass });
    var rs = registrationStatus(d);
    var r = d.registration || {};
    var hasProg = Boolean((d.program && d.program.length) || (d.speakers && d.speakers.length));
    var mats = collectPublishedMaterials(d);
    var hasGallery = Boolean((d.gallery || []).some(function (g) { return g && g.src; }));

    if (rs === 'open') {
      if ((r.endpoint && String(r.endpoint).trim()) || (r.d1 && r.d1.enabled)) {
        box.appendChild(h('a', { class: 'c-btn c-btn-primary', href: '#registration', text: t('hero_register') }));
      } else if (r.form_url && String(r.form_url).trim()) {
        var extBtn = h('a', {
          class: 'c-btn c-btn-primary',
          href: r.form_url,
          target: '_blank',
          rel: 'noopener',
          text: t('hero_register_ext') + ' ↗'
        });
        if (state.comparePreview) {
          extBtn.addEventListener('click', function (ev) { ev.preventDefault(); });
        }
        box.appendChild(extBtn);
      }
      if (hasProg) {
        box.appendChild(h('a', { class: 'c-btn c-btn-outline', href: '#program', text: t('hero_program') }));
      }
    } else if (rs === 'closed') {
      /* After deadline: foreground the schedule first */
      if (hasProg) {
        box.appendChild(h('a', { class: 'c-btn c-btn-primary', href: '#program', text: t('hero_schedule_first') }));
      }
      box.appendChild(h('span', { class: 'c-status-pill', text: t('status_closed') }));
    } else if (rs === 'ended') {
      /* After event conclusion: foreground published slides/materials or gallery */
      if (mats.length) {
        box.appendChild(h('a', { class: 'c-btn c-btn-primary', href: '#materials', text: t('hero_materials_first') }));
      } else if (hasGallery) {
        box.appendChild(h('a', { class: 'c-btn c-btn-primary', href: '#gallery', text: t('hero_materials_first') }));
      }
      if (hasProg) {
        box.appendChild(h('a', {
          class: mats.length || hasGallery ? 'c-btn c-btn-outline' : 'c-btn c-btn-primary',
          href: '#program',
          text: t('hero_program')
        }));
      }
      box.appendChild(h('span', { class: 'c-status-pill', text: t('status_ended') }));
    } else if (rs === 'not_required') {
      if (hasProg) {
        box.appendChild(h('a', { class: 'c-btn c-btn-primary', href: '#program', text: t('hero_program') }));
      }
      box.appendChild(h('span', { class: 'c-status-pill', text: t('status_not_required') }));
    } else {
      /* soon (or unconfirmed registration URL): never render a fake active register button */
      if (hasProg) {
        box.appendChild(h('a', { class: 'c-btn c-btn-primary', href: '#program', text: t('hero_program') }));
      }
      box.appendChild(h('span', { class: 'c-status-pill', text: t('status_soon') }));
    }

    var icsBtn = makeIcsButton(d, 'c-btn c-btn-outline');
    if (icsBtn && rs !== 'ended') box.appendChild(icsBtn);
    return box;
  }

  function focalObjectPosition() {
    var fp = (state.art && Array.isArray(state.art.focal_point)) ? state.art.focal_point : null;
    var wd = (state.data && state.data.web_design) || {};
    if (Array.isArray(wd.focal_point) && wd.focal_point.length === 2) fp = wd.focal_point;
    var x = fp ? Math.max(0, Math.min(1, Number(fp[0]))) : 0.5;
    var y = fp ? Math.max(0, Math.min(1, Number(fp[1]))) : 0.42;
    if (isNaN(x)) x = 0.5;
    if (isNaN(y)) y = 0.42;
    return Math.round(x * 100) + '% ' + Math.round(y * 100) + '%';
  }

  /* ==================================================================
     HERO RENDERERS — Three Distinct First-Screen Compositions
  ================================================================== */
  function renderHeroFormStudy(d) {
    var wrap = h('div', { class: 'comp-wrap' });
    var shell = h('div', { class: 'fs-hero-shell' });
    var copy = h('div', { class: 'fs-copy-col' });

    var kickerText = has(d.kicker) ? tx(d.kicker) : (has(d.host) ? tx(d.host) : '');
    if (kickerText) copy.appendChild(h('div', { class: 'fs-kicker', text: kickerText }));
    copy.appendChild(h('h1', { class: 'fs-title', id: 'hero-title', text: tx(d.title) }));
    if (has(d.subtitle)) copy.appendChild(h('p', { class: 'fs-subtitle', text: tx(d.subtitle) }));

    var meta = h('div', { class: 'fs-meta-bar' });
    var dr = dateRange(d.dates);
    if (dr) {
      meta.appendChild(h('span', { class: 'fs-meta-item' }, [icon('calendar'), h('span', { text: dr })]));
    }
    var vtxt = venueSummaryText(d);
    if (vtxt) {
      if (dr) meta.appendChild(h('span', { class: 'fs-meta-dot', 'aria-hidden': 'true', text: '·' }));
      meta.appendChild(h('span', { class: 'fs-meta-item' }, [icon('pin'), h('span', { text: vtxt })]));
    }
    if (meta.childNodes.length) copy.appendChild(meta);
    copy.appendChild(buildHeroActions(d, 'fs-actions'));
    shell.appendChild(copy);

    var artCol = h('div', { class: 'fs-art-col' });
    if (d.hero && d.hero.image) {
      var frame = h('figure', { class: 'fs-photo-frame', style: 'margin:0' });
      frame.appendChild(h('img', {
        src: d.hero.image,
        alt: has(d.hero.alt) ? tx(d.hero.alt) : (has(d.hero.credit) ? tx(d.hero.credit) : tx(d.title)),
        style: 'object-position:' + focalObjectPosition()
      }));
      if (has(d.hero.credit)) {
        frame.appendChild(h('figcaption', { class: 'fs-photo-credit', text: tx(d.hero.credit) }));
      }
      artCol.appendChild(frame);
    } else {
      if (state.art && state.art.desktop_svg) {
        artCol.appendChild(h('div', {
          class: 'fs-curve-desktop',
          'aria-hidden': 'true',
          html: state.art.desktop_svg
        }));
      }
      if (state.art && state.art.mobile_svg) {
        artCol.appendChild(h('div', {
          class: 'fs-curve-mobile',
          'aria-hidden': 'true',
          html: state.art.mobile_svg
        }));
      }
    }
    shell.appendChild(artCol);
    wrap.appendChild(shell);
    return wrap;
  }

  function renderHeroEditorialIndex(d) {
    var wrap = h('div', { class: 'comp-wrap ei-cover' });
    var hostLabel = has(d.host) ? tx(d.host) : (has(d.short_title) ? tx(d.short_title) : '');
    var dr = dateRange(d.dates);
    if (hostLabel || dr) {
      wrap.appendChild(h('div', { class: 'ei-masthead-rule' }, [
        h('span', { text: hostLabel }),
        h('span', { class: 'ei-masthead-dates', text: dr })
      ]));
    }

    var grid = h('div', { class: 'ei-cover-grid' });
    var mainCol = h('div', { class: 'ei-main-col' });
    var topGroup = h('div');
    if (has(d.kicker)) topGroup.appendChild(h('p', { class: 'ei-kicker', text: tx(d.kicker) }));
    topGroup.appendChild(h('h1', { class: 'ei-title', id: 'hero-title', text: tx(d.title) }));
    if (has(d.subtitle)) topGroup.appendChild(h('p', { class: 'ei-subtitle', text: tx(d.subtitle) }));
    mainCol.appendChild(topGroup);

    var facts = h('div', { class: 'ei-facts-block' });
    var factsLine = h('div', { class: 'ei-facts-line' });
    if (dr) factsLine.appendChild(h('span', null, [h('b', { text: t('dates') }), document.createTextNode(dr)]));
    var vtxt = venueSummaryText(d);
    if (vtxt) factsLine.appendChild(h('span', null, [h('b', { text: t('venue') }), document.createTextNode(vtxt)]));
    if (factsLine.childNodes.length) facts.appendChild(factsLine);
    facts.appendChild(buildHeroActions(d, 'ei-actions'));
    mainCol.appendChild(facts);
    grid.appendChild(mainCol);

    var plateCol = h('div', { class: 'ei-plate-col' });
    if (d.hero && d.hero.image) {
      var fig = h('figure', { class: 'ei-photo-plate' });
      var crop = h('div', { class: 'ei-photo-crop' });
      crop.appendChild(h('img', {
        src: d.hero.image,
        alt: has(d.hero.alt) ? tx(d.hero.alt) : (has(d.hero.credit) ? tx(d.hero.credit) : tx(d.title)),
        style: 'object-position:' + focalObjectPosition()
      }));
      fig.appendChild(crop);
      if (has(d.hero.credit)) fig.appendChild(h('figcaption', { class: 'ei-photo-cap', text: tx(d.hero.credit) }));
      plateCol.appendChild(fig);
    } else {
      var glyph = pickDisplayGlyph(tx(d.title)) || (state.art && state.art.glyph) || '學';
      var plate = h('div', { class: 'ei-glyph-plate', 'aria-hidden': 'true' }, [
        h('span', { class: 'ei-glyph-char', text: glyph })
      ]);
      plateCol.appendChild(plate);
    }
    grid.appendChild(plateCol);
    wrap.appendChild(grid);
    return wrap;
  }

  function pickDisplayGlyph(titleStr) {
    var clean = String(titleStr || '').replace(/[\s\d\-–—·:;,.!?()[\]{}'"“”‘’/\\|<>+#*_~`]+/g, '');
    if (!clean) return '';
    return Array.from(clean)[0] || '';
  }

  function renderHeroFieldForum(d) {
    var wrap = h('div', { class: 'comp-wrap' });
    var grid = h('div', { class: 'ff-hero-grid' });

    var left = h('div', { class: 'ff-left-col' });
    var compactDate = compactDateHeadline(d.dates);
    if (compactDate) left.appendChild(h('div', { class: 'ff-date-giant', text: compactDate }));
    if (has(d.kicker)) left.appendChild(h('div', { class: 'c-badge', style: 'align-self:flex-start', text: tx(d.kicker) }));
    left.appendChild(h('h1', { class: 'ff-title', id: 'hero-title', text: tx(d.title) }));
    if (has(d.subtitle)) left.appendChild(h('p', { class: 'ff-subtitle', text: tx(d.subtitle) }));

    var dr = dateRange(d.dates);
    var vtxt = venueSummaryText(d);
    if (dr || vtxt || has(d.host)) {
      var place = h('div', { class: 'ff-place-box' });
      if (dr && has(d.dates && d.dates.display)) place.appendChild(h('div', { text: dr }));
      if (vtxt) place.appendChild(h('div', { style: 'font-weight:700', text: vtxt }));
      if (has(d.host)) place.appendChild(h('div', { class: 'muted', text: tx(d.host) }));
      left.appendChild(place);
    }
    left.appendChild(buildHeroActions(d, 'ff-actions'));
    grid.appendChild(left);

    var right = h('div', { class: 'ff-right-col' });
    if (d.hero && d.hero.image) {
      var fig = h('figure', { class: 'ff-photo-figure' });
      var stage = h('div', { class: 'ff-photo-stage' + (state.photoFull ? ' is-contain' : '') });
      stage.appendChild(h('img', {
        src: d.hero.image,
        alt: has(d.hero.alt) ? tx(d.hero.alt) : (has(d.hero.credit) ? tx(d.hero.credit) : tx(d.title)),
        style: 'object-position:' + focalObjectPosition()
      }));
      fig.appendChild(stage);
      var bar = h('div', { class: 'ff-photo-bar' });
      bar.appendChild(h('span', { text: has(d.hero.credit) ? tx(d.hero.credit) : '' }));
      var fitBtn = h('button', {
        type: 'button',
        class: 'photo-fit-btn',
        'aria-pressed': state.photoFull ? 'true' : 'false',
        text: state.photoFull ? t('photo_crop') : t('photo_full')
      });
      fitBtn.addEventListener('click', function () {
        state.photoFull = !state.photoFull;
        stage.classList.toggle('is-contain', state.photoFull);
        fitBtn.setAttribute('aria-pressed', state.photoFull ? 'true' : 'false');
        fitBtn.textContent = state.photoFull ? t('photo_crop') : t('photo_full');
      });
      bar.appendChild(fitBtn);
      fig.appendChild(bar);
      right.appendChild(fig);
    } else {
      /* Photo absent/deleted: recompose with bold typographic date & live session index board */
      right.appendChild(renderFieldForumIndexBoard(d));
    }
    grid.appendChild(right);
    wrap.appendChild(grid);
    return wrap;
  }

  function renderFieldForumIndexBoard(d) {
    var board = h('div', { class: 'ff-index-board' });
    var yearStr = (d.dates && isValidIso(d.dates.start)) ? d.dates.start.slice(0, 4) : '';
    board.appendChild(h('div', { class: 'ff-index-board-head' }, [
      h('strong', { text: t('index_board_title') }),
      yearStr ? h('span', { class: 'ff-index-year', text: yearStr }) : null
    ]));

    var rows = h('ul', { class: 'ff-index-rows' });
    var days = d.program || [];
    if (days.length) {
      days.forEach(function (day, idx) {
        var lbl = has(day.label) ? tx(day.label) : fmtDate(day.date);
        var count = (day.items || []).length;
        var a = h('a', { href: '#prog-day-' + idx }, [
          h('span', { text: lbl }),
          h('span', { class: 'muted', text: t('index_sessions').replace('{n}', String(count)) })
        ]);
        a.addEventListener('click', function () {
          if (state.activeDay !== 'all' && state.activeDay !== String(idx)) {
            state.activeDay = String(idx);
            renderAll();
          }
        });
        rows.appendChild(h('li', null, [a]));
      });
    } else if ((d.speakers || []).length) {
      (d.speakers || []).slice(0, 5).forEach(function (s) {
        if (!has(s.name)) return;
        rows.appendChild(h('li', null, [
          h('a', { href: s.id ? '#spk-' + s.id : '#speakers' }, [
            h('span', { text: tx(s.name) }),
            h('span', { class: 'muted', text: has(s.title) ? tx(s.title) : tx(s.affiliation) })
          ])
        ]));
      });
    } else {
      var vtxt = venueSummaryText(d);
      if (vtxt) {
        rows.appendChild(h('li', null, [
          h('a', { href: '#venue' }, [h('span', { text: t('venue') }), h('span', { class: 'muted', text: vtxt })])
        ]));
      }
    }
    board.appendChild(rows);
    return board;
  }

  /* ==================================================================
     SPEAKER, ABSTRACT & SLIDES HELPERS
  ================================================================== */
  function speakerMap(d) {
    var m = {};
    (d.speakers || []).forEach(function (s) {
      if (s && s.id) m[s.id] = s;
    });
    return m;
  }

  function buildSlideLinks(s) {
    if (!s || !s.slides) return null;
    var slides = Array.isArray(s.slides) ? s.slides : [{ url: s.slides }];
    var valid = slides.filter(function (x) { return x && x.url; });
    if (!valid.length) return null;
    var wrap = h('div', { class: 'talk-links' });
    valid.forEach(function (sl, i) {
      var label = has(sl.label) ? tx(sl.label) : (t('slides') + (valid.length > 1 ? ' ' + (i + 1) : ''));
      wrap.appendChild(h('a', { href: sl.url, target: '_blank', rel: 'noopener' }, [
        icon('file'), document.createTextNode(label)
      ]));
    });
    return wrap;
  }

  function buildAbstractDrawer(s, uid) {
    if (!s || !has(s.abstract)) return null;
    var wrap = h('div', { class: 'abs-drawer' });
    var panelId = 'abs-' + uid;
    var btn = h('button', {
      type: 'button',
      class: 'abs-btn',
      'aria-expanded': 'false',
      'aria-controls': panelId,
      text: t('abstract_open')
    });
    var panel = h('div', { class: 'abs-panel', id: panelId, hidden: true }, [
      paragraphs(tx(s.abstract), 'prose')
    ]);
    btn.addEventListener('click', function () {
      var open = panel.hidden;
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? t('abstract_close') : t('abstract_open');
    });
    wrap.appendChild(btn);
    wrap.appendChild(panel);
    return wrap;
  }

  /* ==================================================================
     EMAIL PROTECTION & CAPTCHA MODAL (Shared)
  ================================================================== */
  function emailRef(p) {
    if (!p) return null;
    if (p.email_enc) return { enc: p.email_enc };
    if (p.email) return { plain: p.email };
    return null;
  }

  function decodeEmail(ref) {
    if (!ref) return '';
    if (ref.plain) return ref.plain;
    try {
      var key = String((state.data && state.data.slug) || 'site');
      var raw = atob(String(ref.enc).replace(/^v1:/, ''));
      var out = '';
      for (var i = 0; i < raw.length; i++) {
        out += String.fromCharCode(raw.charCodeAt(i) ^ key.charCodeAt(i % key.length));
      }
      return out.split('').reverse().join('');
    } catch (e) {
      return '';
    }
  }

  function protectionOn() {
    return ((state.data && state.data.email_protection) || 'captcha') !== 'none';
  }

  function personLinks(p) {
    if (!p) return null;
    var box = h('span', { class: 'person-links' });
    if (p.url) {
      box.appendChild(h('a', {
        class: 'icon-link', href: p.url, target: '_blank', rel: 'noopener',
        title: t('website'), 'aria-label': t('website')
      }, [icon('home')]));
    }
    var em = emailRef(p);
    if (em) box.appendChild(emailControl(em, 'icon'));
    return box.childNodes.length ? box : null;
  }

  function emailControl(ref, mode) {
    if (!protectionOn()) {
      var addr = decodeEmail(ref);
      return mode === 'icon'
        ? h('a', { class: 'icon-link', href: 'mailto:' + addr, title: t('email_to'), 'aria-label': t('email_to') }, [icon('mail')])
        : h('a', { href: 'mailto:' + addr, text: addr });
    }
    var btn = mode === 'icon'
      ? h('button', { type: 'button', class: 'icon-link', title: t('email_check'), 'aria-label': t('email_check') }, [icon('mail')])
      : h('button', { type: 'button', class: 'c-btn c-btn-outline c-btn-sm' }, [icon('mail'), document.createTextNode(t('email_check'))]);
    btn.addEventListener('click', function () {
      if (state.comparePreview) return;
      openEmailModal(ref, btn);
    });
    return btn;
  }

  var modal = null, modalCode = '', modalRef = null, modalOpener = null;
  function randomCode() {
    var c = '';
    for (var i = 0; i < 5; i++) c += Math.floor(Math.random() * 10);
    return c;
  }

  function drawCode(canvas, code) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, W, H);
    for (var n = 0; n < 45; n++) {
      ctx.fillStyle = 'rgba(15,23,42,' + (0.12 + Math.random() * 0.2) + ')';
      ctx.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    var step = W / (code.length + 1);
    for (var i = 0; i < code.length; i++) {
      ctx.save();
      ctx.translate(step * (i + 1), H / 2 + (Math.random() * 8 - 4));
      ctx.rotate((Math.random() - 0.5) * 0.34);
      ctx.font = '700 ' + Math.round(H * 0.6) + 'px ui-monospace, Menlo, monospace';
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code[i], 0, 0);
      ctx.restore();
    }
  }

  function copyText(text, onOk, onFail) {
    var ok = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ok = Boolean(document.execCommand && document.execCommand('copy'));
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
    if (ok) { onOk(); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onOk, onFail);
    } else {
      onFail();
    }
  }

  function ensureModal() {
    if (modal) return modal;
    var overlay = h('div', { class: 'modal-overlay', id: 'email-modal', hidden: true });
    var dlg = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'email-modal-title' });
    dlg.appendChild(h('button', { type: 'button', class: 'modal-close', text: '×' }));
    dlg.appendChild(h('h2', { id: 'email-modal-title', class: 'modal-title' }));
    var body = h('div', { class: 'modal-body' });
    body.appendChild(h('p', { class: 'modal-instruction', style: 'margin:0' }));
    var row = h('div', { class: 'captcha-row' }, [
      h('canvas', { class: 'captcha', width: '220', height: '68', role: 'img' }),
      h('button', { type: 'button', class: 'captcha-btn captcha-refresh', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 1-15.5 6.2M3 12a9 9 0 0 1 15.5-6.2"/><path d="M21 3v6h-6M3 21v-6h6"/></svg>' }),
      h('button', { type: 'button', class: 'captcha-btn captcha-audio', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>' })
    ]);
    body.appendChild(row);
    var form = h('div', { class: 'captcha-form' }, [
      h('input', { type: 'text', class: 'captcha-input', inputmode: 'numeric', maxlength: '5', autocomplete: 'off' }),
      h('button', { type: 'button', class: 'c-btn c-btn-primary captcha-confirm' })
    ]);
    body.appendChild(form);
    body.appendChild(h('p', { class: 'captcha-msg', role: 'alert' }));
    var res = h('div', { class: 'email-result', hidden: true }, [
      h('div', { class: 'muted', style: 'font-size:0.82rem;font-weight:700' }),
      h('div', { class: 'email-text' }),
      h('div', { class: 'email-actions' }),
      h('p', { class: 'email-hint' })
    ]);
    body.appendChild(res);
    body.appendChild(h('p', { class: 'modal-policy' }));
    dlg.appendChild(body);
    overlay.appendChild(dlg);
    document.body.appendChild(overlay);

    function regen() {
      modalCode = randomCode();
      drawCode(overlay.querySelector('.captcha'), modalCode);
      overlay.querySelector('.captcha-input').value = '';
    }
    overlay.querySelector('.captcha-refresh').addEventListener('click', function () {
      regen();
      overlay.querySelector('.captcha-msg').textContent = '';
      overlay.querySelector('.captcha-input').focus();
    });
    overlay.querySelector('.captcha-audio').addEventListener('click', function () {
      var msg = overlay.querySelector('.captcha-msg');
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
        msg.textContent = t('email_audio_unsupported');
        return;
      }
      try {
        window.speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(modalCode.split('').join(', '));
        u.lang = state.lang === 'ko' ? 'ko-KR' : 'en-US';
        u.rate = 0.78;
        window.speechSynthesis.speak(u);
      } catch (e) {
        msg.textContent = t('email_audio_unsupported');
      }
    });
    function verify() {
      var inp = overlay.querySelector('.captcha-input');
      var msg = overlay.querySelector('.captcha-msg');
      if (inp.value.trim() === modalCode) {
        var addr = decodeEmail(modalRef);
        row.hidden = true;
        form.hidden = true;
        overlay.querySelector('.modal-instruction').hidden = true;
        msg.textContent = '';
        res.hidden = false;
        res.firstChild.textContent = t('email_revealed');
        var textEl = res.querySelector('.email-text');
        textEl.textContent = addr;
        var acts = res.querySelector('.email-actions');
        acts.innerHTML = '';
        acts.appendChild(h('a', { class: 'c-btn c-btn-primary c-btn-sm', href: 'mailto:' + addr, text: t('email_send') }));
        var copyBtn = h('button', { type: 'button', class: 'c-btn c-btn-outline c-btn-sm', text: t('email_copy') });
        var hint = res.querySelector('.email-hint');
        hint.textContent = t('email_hint');
        copyBtn.addEventListener('click', function () {
          copyText(addr, function () { copyBtn.textContent = t('email_copied'); }, function () { hint.textContent = t('email_copy_blocked'); });
        });
        acts.appendChild(copyBtn);
      } else {
        msg.textContent = t('email_wrong');
        regen();
        inp.focus();
      }
    }
    overlay.querySelector('.captcha-confirm').addEventListener('click', verify);
    overlay.querySelector('.captcha-input').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); verify(); }
    });
    overlay.querySelector('.modal-close').addEventListener('click', closeEmailModal);
    overlay.addEventListener('click', function (ev) { if (ev.target === overlay) closeEmailModal(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !overlay.hidden) closeEmailModal(); });
    overlay._regen = regen;
    modal = overlay;
    return overlay;
  }

  function openEmailModal(ref, opener) {
    var m = ensureModal();
    modalRef = ref;
    modalOpener = opener || null;
    m.querySelector('.modal-title').textContent = t('email_modal_title');
    m.querySelector('.modal-instruction').textContent = t('email_instruction');
    m.querySelector('.modal-instruction').hidden = false;
    m.querySelector('.captcha').setAttribute('aria-label', t('email_code_alt'));
    m.querySelector('.captcha-refresh').setAttribute('aria-label', t('email_refresh'));
    m.querySelector('.captcha-audio').setAttribute('aria-label', t('email_audio'));
    m.querySelector('.captcha-input').setAttribute('aria-label', t('email_instruction'));
    m.querySelector('.captcha-confirm').textContent = t('email_confirm');
    m.querySelector('.modal-close').setAttribute('aria-label', t('email_close'));
    m.querySelector('.modal-policy').textContent = t('email_policy');
    m.querySelector('.captcha-msg').textContent = '';
    m.querySelector('.captcha-row').hidden = false;
    m.querySelector('.captcha-form').hidden = false;
    m.querySelector('.email-result').hidden = true;
    m._regen();
    m.hidden = false;
    document.body.classList.add('modal-open');
    m.querySelector('.captcha-input').focus();
  }

  function closeEmailModal() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    if (modalOpener && modalOpener.focus) modalOpener.focus();
  }

  /* ==================================================================
     BODY RHYTHM RENDERERS — Distinct Program & Speaker Layouts
  ================================================================== */
  function makeSection(id, titleText, children, extraClass) {
    var valid = (children || []).filter(Boolean);
    if (!valid.length) return null;
    var sec = h('section', { class: 'comp-sec' + (extraClass ? ' ' + extraClass : ''), id: id });
    var wrap = h('div', { class: 'comp-wrap' });
    if (titleText) {
      wrap.appendChild(h('div', { class: 'comp-sec-head' }, [
        h('h2', { class: 'comp-sec-title', text: titleText })
      ]));
    }
    valid.forEach(function (c) { wrap.appendChild(c); });
    sec.appendChild(wrap);
    return sec;
  }

  function renderAbstractBookBanner(d) {
    var ab = d.abstract_book;
    if (!ab || !ab.file) return null;
    return h('div', { class: 'ab-banner', id: 'abstract-book' }, [
      h('div', null, [
        h('div', { class: 'ab-banner-title', text: t('ab_title') }),
        h('div', { class: 'ab-banner-desc', text: has(ab.note) ? tx(ab.note) : t('ab_desc') })
      ]),
      h('div', { class: 'ab-banner-acts' }, [
        h('a', { class: 'c-btn c-btn-outline c-btn-sm', href: ab.file, target: '_blank', rel: 'noopener', text: t('ab_open') }),
        h('a', { class: 'c-btn c-btn-primary c-btn-sm', href: ab.file, download: '' }, [icon('download'), document.createTextNode(t('ab_download'))])
      ])
    ]);
  }

  /* ---------- A. form-study: Left-Margin Date Timeline & Right Time Axis ---------- */
  function renderProgramFormStudy(d) {
    var days = d.program || [];
    var sMap = speakerMap(d);
    var linkedIds = {};
    var children = [];
    var abBanner = renderAbstractBookBanner(d);
    if (abBanner) children.push(abBanner);

    days.forEach(function (day, dIdx) {
      var row = h('div', { class: 'fs-timeline-day', id: 'prog-day-' + dIdx });
      var margin = h('div', { class: 'fs-day-margin' });
      if (day.date) margin.appendChild(h('div', { class: 'fs-day-iso', text: day.date }));
      margin.appendChild(h('h3', { class: 'fs-day-label', text: has(day.label) ? tx(day.label) : fmtDate(day.date) }));
      if (day.tentative) margin.appendChild(h('span', { class: 'c-badge c-badge-tentative', text: t('tentative') }));
      if (state.art && state.art.divider_svg) {
        margin.appendChild(h('div', { class: 'fs-day-curve', 'aria-hidden': 'true', html: state.art.divider_svg }));
      }
      if (has(day.note)) margin.appendChild(h('p', { class: 'fs-day-note', text: tx(day.note) }));
      row.appendChild(margin);

      var axis = h('div', { class: 'fs-axis-list' });
      (day.items || []).forEach(function (it, iIdx) {
        var soft = ['break', 'meal', 'social', 'registration'].indexOf(it.kind) >= 0;
        var spk = it.speaker_id ? sMap[it.speaker_id] : null;
        if (spk && spk.id) linkedIds[spk.id] = true;
        var talkTitle = (spk && has(spk.title)) ? tx(spk.title) : tx(it.title);

        var itemEl = h('article', {
          class: 'fs-axis-row' + (soft ? ' is-soft' : ''),
          id: (spk && spk.id && !document.getElementById('spk-' + spk.id)) ? 'spk-' + spk.id : null
        });
        var head = h('div', { class: 'fs-axis-head' });
        head.appendChild(h('div', { class: 'fs-axis-time', text: it.time || '' }));
        var right = h('div');
        var titleNode = h('div', { class: 'fs-axis-title', text: talkTitle });
        if (it.tentative) {
          titleNode.appendChild(document.createTextNode(' '));
          titleNode.appendChild(h('span', { class: 'c-badge c-badge-tentative', text: t('tentative') }));
        }
        right.appendChild(titleNode);

        if (spk) {
          var who = h('div', { class: 'fs-axis-who' });
          who.appendChild(h('strong', { text: tx(spk.name) }));
          if (has(spk.affiliation)) who.appendChild(document.createTextNode(' · ' + tx(spk.affiliation)));
          var pl = personLinks(spk);
          if (pl) who.appendChild(pl);
          right.appendChild(who);
        } else if (has(it.speaker)) {
          right.appendChild(h('div', { class: 'fs-axis-who', text: tx(it.speaker) }));
        }
        if (has(it.note)) right.appendChild(h('div', { class: 'muted', style: 'font-size:0.88rem;margin-top:4px', text: tx(it.note) }));
        if (spk) {
          var sl = buildSlideLinks(spk);
          if (sl) right.appendChild(sl);
          var abs = buildAbstractDrawer(spk, 'fs-' + dIdx + '-' + iIdx);
          if (abs) right.appendChild(abs);
        }
        head.appendChild(right);
        itemEl.appendChild(head);
        axis.appendChild(itemEl);
      });
      row.appendChild(axis);
      children.push(row);
    });

    var unlinked = (d.speakers || []).filter(function (s) { return has(s.name) && !(s.id && linkedIds[s.id]); });
    if (unlinked.length) {
      if (days.length) children.push(h('h3', { style: 'margin:28px 0 14px;font-size:1.15rem', text: t('nav_speakers') }));
      var dir = h('div', { class: 'fs-spk-directory', id: 'speakers' });
      unlinked.forEach(function (s, idx) {
        var card = h('div', { class: 'fs-spk-card', id: s.id ? 'spk-' + s.id : null });
        var top = h('div', { style: 'font-weight:800;font-size:1.04rem' }, [document.createTextNode(tx(s.name))]);
        var pl = personLinks(s);
        if (pl) top.appendChild(pl);
        card.appendChild(top);
        if (has(s.affiliation)) card.appendChild(h('div', { class: 'muted', style: 'font-size:0.9rem', text: tx(s.affiliation) }));
        card.appendChild(h('div', {
          class: has(s.title) ? '' : 'tba',
          style: 'margin-top:6px;font-weight:650',
          text: has(s.title) ? tx(s.title) : t('talk_tba')
        }));
        var sl = buildSlideLinks(s);
        if (sl) card.appendChild(sl);
        var abs = buildAbstractDrawer(s, 'fs-u-' + idx);
        if (abs) card.appendChild(abs);
        dir.appendChild(card);
      });
      children.push(dir);
    }

    return makeSection('program', days.length ? t('nav_program') : t('nav_speakers'), children);
  }

  /* ---------- B. editorial-index: Journal Table-of-Contents (목차형) ---------- */
  function renderProgramEditorialIndex(d) {
    var days = d.program || [];
    var sMap = speakerMap(d);
    var linkedIds = {};
    var children = [];
    var abBanner = renderAbstractBookBanner(d);
    if (abBanner) children.push(abBanner);

    if (days.length) {
      var tocWrap = h('div', { class: 'ei-toc-wrap' });
      var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV'];
      days.forEach(function (day, dIdx) {
        var chap = h('div', { class: 'ei-toc-chapter', id: 'prog-day-' + dIdx });
        var head = h('div', { class: 'ei-toc-chapter-head' });
        var titleLeft = h('div', { style: 'display:flex;align-items:baseline;flex-wrap:wrap;gap:6px' }, [
          h('span', { class: 'ei-toc-num', text: ROMAN[dIdx] || String(dIdx + 1) }),
          h('h3', { class: 'ei-toc-day-title', text: has(day.label) ? tx(day.label) : fmtDate(day.date) })
        ]);
        if (day.tentative) titleLeft.appendChild(h('span', { class: 'c-badge c-badge-tentative', text: t('tentative') }));
        head.appendChild(titleLeft);
        if (day.date && has(day.label)) head.appendChild(h('span', { class: 'muted', style: 'font-size:0.88rem', text: day.date }));
        chap.appendChild(head);
        if (has(day.note)) chap.appendChild(h('p', { class: 'muted', style: 'margin:0 0 12px;font-size:0.92rem', text: tx(day.note) }));

        var ul = h('ul', { class: 'ei-toc-list' });
        (day.items || []).forEach(function (it, iIdx) {
          var soft = ['break', 'meal', 'social', 'registration'].indexOf(it.kind) >= 0;
          var spk = it.speaker_id ? sMap[it.speaker_id] : null;
          if (spk && spk.id) linkedIds[spk.id] = true;
          var talkTitle = (spk && has(spk.title)) ? tx(spk.title) : tx(it.title);

          var li = h('li', {
            class: 'ei-toc-item' + (soft ? ' is-soft' : ''),
            id: (spk && spk.id) ? 'spk-' + spk.id : null
          });
          var left = h('div');
          var tNode = h('div', { class: 'ei-toc-talk', text: talkTitle });
          if (it.tentative) {
            tNode.appendChild(document.createTextNode(' '));
            tNode.appendChild(h('span', { class: 'c-badge c-badge-tentative', text: t('tentative') }));
          }
          left.appendChild(tNode);

          if (spk) {
            var auth = h('div', { class: 'ei-toc-author' });
            auth.appendChild(h('span', { style: 'font-weight:700', text: tx(spk.name) }));
            if (has(spk.affiliation)) auth.appendChild(document.createTextNode(' · ' + tx(spk.affiliation)));
            var pl = personLinks(spk);
            if (pl) auth.appendChild(pl);
            left.appendChild(auth);
          } else if (has(it.speaker)) {
            left.appendChild(h('div', { class: 'ei-toc-author', text: tx(it.speaker) }));
          }
          if (has(it.note)) left.appendChild(h('div', { class: 'muted', style: 'font-size:0.86rem;margin-top:3px', text: tx(it.note) }));
          li.appendChild(left);
          li.appendChild(h('div', { class: 'ei-toc-time', text: it.time || '' }));

          if (spk) {
            var sl = buildSlideLinks(spk);
            var abs = buildAbstractDrawer(spk, 'ei-' + dIdx + '-' + iIdx);
            if (sl || abs) {
              li.appendChild(h('div', { class: 'ei-toc-extra' }, [sl, abs]));
            }
          }
          ul.appendChild(li);
        });
        chap.appendChild(ul);
        tocWrap.appendChild(chap);
      });
      children.push(tocWrap);
    }

    var unlinked = (d.speakers || []).filter(function (s) { return has(s.name) && !(s.id && linkedIds[s.id]); });
    if (unlinked.length) {
      if (days.length) children.push(h('h3', { style: 'margin:28px 0 14px;font-family:var(--font-serif)', text: t('nav_speakers') }));
      var mono = h('div', { class: 'ei-monograph-speakers', id: 'speakers' });
      unlinked.forEach(function (s, idx) {
        var entry = h('div', { class: 'ei-spk-entry', id: s.id ? 'spk-' + s.id : null });
        var head = h('div', null, [h('span', { class: 'name', text: tx(s.name) })]);
        var pl = personLinks(s);
        if (pl) head.appendChild(pl);
        entry.appendChild(head);
        if (has(s.affiliation)) entry.appendChild(h('div', { class: 'muted', style: 'font-size:0.9rem', text: tx(s.affiliation) }));
        entry.appendChild(h('div', {
          class: has(s.title) ? '' : 'tba',
          style: 'margin-top:6px;font-family:var(--font-serif);font-weight:700',
          text: has(s.title) ? tx(s.title) : t('talk_tba')
        }));
        var sl = buildSlideLinks(s);
        if (sl) entry.appendChild(sl);
        var abs = buildAbstractDrawer(s, 'ei-u-' + idx);
        if (abs) entry.appendChild(abs);
        mono.appendChild(entry);
      });
      children.push(mono);
    }

    return makeSection('program', days.length ? t('nav_program') : t('nav_speakers'), children);
  }

  /* ---------- C. field-forum: Sticky Day Navigator + Adaptive Speaker Layout ---------- */
  function collectDistinctTracks(days) {
    var tracks = [];
    (days || []).forEach(function (day) {
      (day.items || []).forEach(function (it) {
        var tr = has(it.track) ? tx(it.track).trim() : '';
        if (tr && tracks.indexOf(tr) < 0) tracks.push(tr);
      });
    });
    return tracks;
  }

  function renderProgramFieldForum(d) {
    var days = d.program || [];
    var sMap = speakerMap(d);
    var tracks = collectDistinctTracks(days);
    if (state.activeDay !== 'all' && Number(state.activeDay) >= days.length) state.activeDay = 'all';
    if (state.activeTrack !== 'all' && tracks.indexOf(state.activeTrack) < 0) state.activeTrack = 'all';

    var sec = h('section', { class: 'comp-sec', id: 'program' });
    var hasAnyProgram = Boolean(days.length || (d.speakers || []).length || (d.abstract_book && d.abstract_book.file));
    if (!hasAnyProgram) return null;

    /* Sticky Day & Track Navigator (track selector omitted automatically when <= 1 track) */
    if (days.length > 1 || tracks.length > 1) {
      var navBar = h('div', { class: 'day-nav-bar', role: 'region', 'aria-label': t('nav_program') });
      var navInner = h('div', { class: 'comp-wrap day-nav-inner' });

      if (days.length > 1) {
        var dayTabs = h('div', { class: 'day-tabs', role: 'group' });
        var mkDayBtn = function (val, label) {
          var on = state.activeDay === val;
          var b = h('button', {
            type: 'button',
            class: 'ff-pill-btn',
            'aria-pressed': on ? 'true' : 'false',
            text: label
          });
          b.addEventListener('click', function () {
            state.activeDay = val;
            renderAll();
          });
          return b;
        };
        dayTabs.appendChild(mkDayBtn('all', t('day_all')));
        days.forEach(function (day, idx) {
          var shortLbl = has(day.label) ? tx(day.label) : (day.date || ('Day ' + (idx + 1)));
          dayTabs.appendChild(mkDayBtn(String(idx), shortLbl));
        });
        navInner.appendChild(dayTabs);
      }

      if (tracks.length > 1) {
        var trackTabs = h('div', { class: 'track-tabs', role: 'group' });
        var mkTrackBtn = function (val, label) {
          var on = state.activeTrack === val;
          var b = h('button', {
            type: 'button',
            class: 'ff-pill-btn',
            'aria-pressed': on ? 'true' : 'false',
            text: label
          });
          b.addEventListener('click', function () {
            state.activeTrack = val;
            renderAll();
          });
          return b;
        };
        trackTabs.appendChild(mkTrackBtn('all', t('track_all')));
        tracks.forEach(function (tr) { trackTabs.appendChild(mkTrackBtn(tr, tr)); });
        navInner.appendChild(trackTabs);
      }

      navBar.appendChild(navInner);
      sec.appendChild(navBar);
    }

    var wrap = h('div', { class: 'comp-wrap', style: (days.length > 1 || tracks.length > 1) ? 'padding-top:26px' : '' });
    wrap.appendChild(h('div', { class: 'comp-sec-head' }, [
      h('h2', { class: 'comp-sec-title', text: days.length ? t('nav_program') : t('nav_speakers') })
    ]));

    var abBanner = renderAbstractBookBanner(d);
    if (abBanner) wrap.appendChild(abBanner);

    days.forEach(function (day, dIdx) {
      var hiddenDay = state.activeDay !== 'all' && state.activeDay !== String(dIdx);
      var panel = h('div', { class: 'ff-day-panel', id: 'prog-day-' + dIdx, 'data-day-panel': String(dIdx), hidden: hiddenDay });
      var head = h('div', { class: 'ff-day-heading' }, [
        h('span', { text: has(day.label) ? tx(day.label) : fmtDate(day.date) }),
        day.tentative ? h('span', { class: 'c-badge c-badge-tentative', text: t('tentative') }) : (day.date ? h('span', { style: 'font-size:0.86rem;opacity:0.82', text: day.date }) : null)
      ]);
      panel.appendChild(head);
      if (has(day.note)) panel.appendChild(h('p', { class: 'muted', style: 'margin:8px 0', text: tx(day.note) }));

      var scroll = h('div', { class: 'ff-table-scroll' });
      var table = h('table', { class: 'ff-sched-grid' });
      var tbody = h('tbody');
      (day.items || []).forEach(function (it, iIdx) {
        var trName = has(it.track) ? tx(it.track).trim() : '';
        var hiddenTrack = state.activeTrack !== 'all' && trName && trName !== state.activeTrack;
        var soft = ['break', 'meal', 'social', 'registration'].indexOf(it.kind) >= 0;
        var spk = it.speaker_id ? sMap[it.speaker_id] : null;
        var talkTitle = (spk && has(spk.title)) ? tx(spk.title) : tx(it.title);

        var cellDesc = h('td');
        var titleRow = h('div', { style: 'font-weight:750;font-size:1.02rem' });
        if (trName && tracks.length > 1) {
          titleRow.appendChild(h('span', { class: 'ff-track-chip', text: trName }));
        }
        titleRow.appendChild(document.createTextNode(talkTitle));
        if (it.tentative) {
          titleRow.appendChild(document.createTextNode(' '));
          titleRow.appendChild(h('span', { class: 'c-badge c-badge-tentative', text: t('tentative') }));
        }
        cellDesc.appendChild(titleRow);

        if (spk) {
          var who = h('div', { style: 'margin-top:4px;font-size:0.93rem;color:var(--ink-soft)' });
          who.appendChild(h('a', { href: '#spk-' + spk.id, style: 'font-weight:700', text: tx(spk.name) }));
          if (has(spk.affiliation)) who.appendChild(document.createTextNode(' (' + tx(spk.affiliation) + ')'));
          cellDesc.appendChild(who);
        } else if (has(it.speaker)) {
          cellDesc.appendChild(h('div', { style: 'margin-top:4px;font-size:0.92rem;color:var(--ink-soft)', text: tx(it.speaker) }));
        }
        if (has(it.room)) {
          cellDesc.appendChild(h('div', { class: 'muted', style: 'font-size:0.84rem;margin-top:2px', text: tx(it.room) }));
        }
        if (has(it.note)) {
          cellDesc.appendChild(h('div', { class: 'muted', style: 'font-size:0.86rem;margin-top:3px', text: tx(it.note) }));
        }
        if (spk) {
          var sl = buildSlideLinks(spk);
          if (sl) cellDesc.appendChild(sl);
          var abs = buildAbstractDrawer(spk, 'ff-t-' + dIdx + '-' + iIdx);
          if (abs) cellDesc.appendChild(abs);
        }

        tbody.appendChild(h('tr', {
          class: soft ? 'is-soft' : null,
          'data-track-row': trName || '',
          hidden: hiddenTrack
        }, [
          h('td', { class: 'ff-cell-time', text: it.time || '' }),
          cellDesc
        ]));
      });
      table.appendChild(tbody);
      scroll.appendChild(table);
      panel.appendChild(scroll);
      wrap.appendChild(panel);
    });

    /* Speakers section in field-forum:
       Only show photo cards when speakers actually have consented photos;
       if few or none have photos, unify cleanly around names & talk titles (zero empty frames!). */
    var spkList = (d.speakers || []).filter(function (s) { return has(s.name); });
    if (spkList.length) {
      var withPhoto = spkList.filter(function (s) { return Boolean(s.photo); }).length;
      var usePhotoCards = withPhoto > 0 && (withPhoto === spkList.length || (withPhoto >= 2 && withPhoto / spkList.length >= 0.6));
      if (days.length) wrap.appendChild(h('h3', { id: 'speakers', style: 'margin:32px 0 16px;font-size:1.26rem', text: t('nav_speakers') }));

      var spkGrid = h('div', { class: usePhotoCards ? 'ff-spk-photo-grid' : 'ff-spk-list-unified', id: days.length ? null : 'speakers' });
      spkList.forEach(function (s, idx) {
        var focusPos = s.photo_focus === 'top' ? '50% 18%' : (s.photo_focus === 'bottom' ? '50% 82%' : '50% 35%');
        if (usePhotoCards && s.photo) {
          var pCard = h('div', { class: 'ff-spk-photo-card', id: s.id ? 'spk-' + s.id : null });
          pCard.appendChild(h('img', {
            class: 'ff-spk-thumb',
            src: s.photo,
            alt: tx(s.name),
            loading: 'lazy',
            style: 'object-position:' + focusPos
          }));
          var pBody = h('div');
          var pName = h('div', { style: 'font-weight:800;font-size:1.04rem' }, [document.createTextNode(tx(s.name))]);
          var pl = personLinks(s);
          if (pl) pName.appendChild(pl);
          pBody.appendChild(pName);
          if (has(s.affiliation)) pBody.appendChild(h('div', { class: 'muted', style: 'font-size:0.88rem', text: tx(s.affiliation) }));
          pBody.appendChild(h('div', {
            class: has(s.title) ? '' : 'tba',
            style: 'margin-top:6px;font-weight:700;font-size:0.95rem',
            text: has(s.title) ? tx(s.title) : t('talk_tba')
          }));
          var sl = buildSlideLinks(s);
          if (sl) pBody.appendChild(sl);
          var abs = buildAbstractDrawer(s, 'ff-s-' + idx);
          if (abs) pBody.appendChild(abs);
          pCard.appendChild(pBody);
          spkGrid.appendChild(pCard);
        } else {
          var tCard = h('div', { class: 'ff-spk-text-card', id: s.id ? 'spk-' + s.id : null });
          var tName = h('div', { style: 'font-weight:800;font-size:1.05rem' }, [document.createTextNode(tx(s.name))]);
          var pl2 = personLinks(s);
          if (pl2) tName.appendChild(pl2);
          tCard.appendChild(tName);
          if (has(s.affiliation)) tCard.appendChild(h('div', { class: 'muted', style: 'font-size:0.9rem', text: tx(s.affiliation) }));
          tCard.appendChild(h('div', {
            class: has(s.title) ? '' : 'tba',
            style: 'margin-top:6px;font-weight:700',
            text: has(s.title) ? tx(s.title) : t('talk_tba')
          }));
          var sl2 = buildSlideLinks(s);
          if (sl2) tCard.appendChild(sl2);
          var abs2 = buildAbstractDrawer(s, 'ff-st-' + idx);
          if (abs2) tCard.appendChild(abs2);
          spkGrid.appendChild(tCard);
        }
      });
      wrap.appendChild(spkGrid);
    }

    sec.appendChild(wrap);
    return sec;
  }

  /* ==================================================================
     SHARED CONTENT SECTIONS (Notices, About, Materials, Registration, Venue, etc.)
  ================================================================== */
  function renderEndedMaterialsLead(d) {
    if (!eventEnded(d)) return null;
    var mats = collectPublishedMaterials(d);
    if (!mats.length) return null;
    var ul = h('ul', { class: 'clean-ul' });
    mats.forEach(function (m) {
      var li = h('li', {
        style: 'padding:12px 16px;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-sm);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap'
      });
      var left = h('div');
      left.appendChild(h('div', { style: 'font-weight:750', text: m.label }));
      if (m.sub) left.appendChild(h('div', { class: 'muted', style: 'font-size:0.88rem', text: m.sub }));
      li.appendChild(left);
      li.appendChild(h('a', { class: 'c-btn c-btn-outline c-btn-sm', href: m.url, target: '_blank', rel: 'noopener' }, [
        icon('file'), document.createTextNode(t('ab_open'))
      ]));
      ul.appendChild(li);
    });
    return makeSection('materials', t('materials_title'), [
      h('p', { class: 'muted', style: 'margin:0 0 14px', text: t('ended_banner') }),
      ul
    ]);
  }

  function renderNotices(d) {
    var list = (d.notices || []).filter(function (n) { return n && has(n.text); });
    if (!list.length) return null;
    var ul = h('ul', { class: 'notice-strip' });
    list.forEach(function (n) {
      ul.appendChild(h('li', null, [
        n.date ? h('span', { class: 'notice-date', text: fmtDate(n.date, { year: 'numeric', month: 'short', day: 'numeric' }) }) : null,
        h('span', { text: tx(n.text) })
      ]));
    });
    return makeSection('notices', t('nav_notices'), [ul]);
  }

  function renderAbout(d) {
    if (!has(d.about)) return null;
    return makeSection('about', t('nav_about'), [paragraphs(tx(d.about), 'prose')]);
  }

  /* ---------- Embedded Google Sheet Registration + External Form ---------- */
  function jsonp(base, params, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var cbName = '__confcb' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
      var script = document.createElement('script');
      var finished = false;
      var timer = setTimeout(function () { finish(new Error('timeout')); }, timeoutMs || 25000);
      function finish(err, data) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        window[cbName] = function () {};
        if (script.parentNode) script.parentNode.removeChild(script);
        if (err) reject(err); else resolve(data);
      }
      window[cbName] = function (data) { finish(null, data); };
      script.onerror = function () { finish(new Error('network')); };
      var qs = Object.keys(params).map(function (k) {
        return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
      });
      qs.push('cb=' + encodeURIComponent(cbName));
      script.src = base + (base.indexOf('?') >= 0 ? '&' : '?') + qs.join('&');
      script.async = true;
      document.head.appendChild(script);
    });
  }

  function transport(url, params) {
    if (typeof window.__confSiteTransport === 'function') {
      return Promise.resolve(window.__confSiteTransport(url, params));
    }
    return jsonp(url, params, 25000);
  }

  var REG_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function regState() {
    if (!state.reg) {
      state.reg = {
        values: { name: '', affiliation: '', email: '', option: '', consent_public: false, consent_privacy: false },
        errors: {}, status: 'idle', message: '', result: '', receipt: null, shownAt: 0, hp: '', paint: null
      };
    }
    return state.reg;
  }

  function regOptions(d) {
    return ((d.registration && d.registration.attendance_options) || []).filter(function (o) { return o && o.id; });
  }

  function findRegOption(d, id) {
    var list = regOptions(d);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function validateRegValues(d, v) {
    var e = {};
    if (!v.name.trim()) e.name = t('reg_err_name');
    if (!v.affiliation.trim()) e.affiliation = t('reg_err_affiliation');
    if (!REG_EMAIL_RE.test(v.email.trim())) e.email = t('reg_err_email');
    if (regOptions(d).length && !findRegOption(d, v.option)) e.option = t('reg_err_option');
    if (!v.consent_privacy) e.privacy = t('reg_err_privacy');
    return e;
  }

  function regServerMessage(res, st) {
    var code = res && res.error;
    if (code === 'closed') return t('reg_err_closed');
    if (code === 'toofast') return t('reg_err_fast');
    if (code === 'busy') return t('reg_err_busy');
    if (code === 'full') return t('reg_err_full');
    if (code === 'invalid') {
      var f = res.field;
      if (f === 'name' || f === 'affiliation' || f === 'email' || f === 'option' || f === 'privacy') {
        st.errors[f] = t(f === 'privacy' ? 'reg_err_privacy' : 'reg_err_' + f);
      }
      return t('reg_err_check');
    }
    return t('reg_err_send');
  }

  function submitReg(d) {
    var st = regState(), v = st.values;
    if (st.status === 'sending') return;
    if (state.comparePreview) {
      st.message = t('reg_compare_blocked');
      if (st.paint) st.paint();
      return;
    }
    st.errors = validateRegValues(d, v);
    st.message = '';
    if (Object.keys(st.errors).length) {
      st.status = 'idle';
      if (st.paint) st.paint();
      var firstInvalid = document.querySelector('.reg-form [aria-invalid="true"]');
      if (firstInvalid && firstInvalid.focus) firstInvalid.focus();
      return;
    }
    st.status = 'sending';
    if (st.paint) st.paint();
    var params = {
      action: 'register',
      name: v.name.trim(),
      affiliation: v.affiliation.trim(),
      email: v.email.trim(),
      option: v.option || '',
      consent_public: v.consent_public ? 'Y' : 'N',
      consent_privacy: 'Y',
      lang: state.lang,
      hp: st.hp || '',
      elapsed: String(Date.now() - (st.shownAt || Date.now()))
    };
    transport(d.registration.endpoint, params).then(function (res) {
      if (res && res.ok) {
        st.receipt = {
          name: params.name,
          affiliation: params.affiliation,
          email: params.email,
          option: params.option,
          listed: v.consent_public
        };
        st.result = res.status || 'created';
        st.status = 'done';
        st.values = { name: '', affiliation: '', email: '', option: '', consent_public: false, consent_privacy: false };
        st.errors = {};
        if (st.paint) st.paint();
        loadLiveParticipants(true);
      } else {
        st.status = 'idle';
        st.message = regServerMessage(res, st);
        if (st.paint) st.paint();
      }
    }, function () {
      st.status = 'idle';
      st.message = t('reg_err_network');
      if (st.paint) st.paint();
    });
  }

  function regField(id, key, label, attrs, help) {
    var st = regState();
    var input = h('input', Object.assign({
      id: id,
      class: 'reg-input',
      value: st.values[key],
      'aria-required': 'true',
      'aria-describedby': id + '-err'
    }, attrs));
    input.value = st.values[key];
    if (st.errors[key]) input.setAttribute('aria-invalid', 'true');
    input.addEventListener('input', function () { st.values[key] = input.value; });
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); input.blur(); submitReg(state.data); }
    });
    var box = h('div', { class: 'reg-field' }, [
      h('label', { for: id }, [document.createTextNode(label + ' '), h('span', { class: 'req', 'aria-hidden': 'true', text: '*' })]),
      input
    ]);
    if (help) box.appendChild(h('p', { class: 'reg-help', text: help }));
    box.appendChild(h('p', { class: 'field-error', id: id + '-err', role: 'alert', text: st.errors[key] || '' }));
    return box;
  }

  function buildRegFormDom(d) {
    var r = d.registration || {}, st = regState();
    if (!st.shownAt) st.shownAt = Date.now();
    var sending = st.status === 'sending';
    var wrap = h('div', { class: 'reg-form', role: 'group', 'aria-label': t('reg_form_title') });
    wrap.appendChild(h('h3', { class: 'reg-form-title', text: t('reg_form_title') }));
    wrap.appendChild(h('p', { class: 'reg-help', text: t('reg_required_note') }));

    wrap.appendChild(regField('reg-name', 'name', t('reg_name'), { type: 'text', maxlength: '60', autocomplete: 'name', placeholder: t('reg_name_ph') }));
    wrap.appendChild(regField('reg-aff', 'affiliation', t('reg_aff'), { type: 'text', maxlength: '100', autocomplete: 'organization', placeholder: t('reg_aff_ph') }));
    wrap.appendChild(regField('reg-email', 'email', t('reg_email'), { type: 'email', maxlength: '100', autocomplete: 'email', inputmode: 'email', placeholder: t('reg_email_ph') }, t('reg_email_help')));

    var opts = regOptions(d);
    if (opts.length) {
      var fs = h('fieldset', { class: 'reg-attend' + (st.errors.option ? ' invalid' : '') }, [
        h('legend', null, [document.createTextNode(t('reg_attend') + ' '), h('span', { class: 'req', 'aria-hidden': 'true', text: '*' })]),
        h('p', { class: 'reg-help', text: t('reg_attend_help') })
      ]);
      opts.forEach(function (o, i) {
        var radio = h('input', { type: 'radio', name: 'reg-option', value: o.id, id: 'reg-opt-' + i });
        if (st.values.option === o.id) radio.checked = true;
        if (i === 0 && st.errors.option) radio.setAttribute('aria-invalid', 'true');
        radio.addEventListener('change', function () {
          st.values.option = o.id;
          st.errors.option = '';
          var er = document.getElementById('reg-option-err');
          if (er) er.textContent = '';
          fs.classList.remove('invalid');
        });
        var text = h('span', { class: 'opt-text' }, [h('span', { class: 'opt-label', text: tx(o.label) })]);
        if (has(o.note)) text.appendChild(h('span', { class: 'opt-note', text: tx(o.note) }));
        fs.appendChild(h('label', { class: 'reg-opt', for: 'reg-opt-' + i }, [radio, text]));
      });
      fs.appendChild(h('p', { class: 'field-error', id: 'reg-option-err', role: 'alert', text: st.errors.option || '' }));
      wrap.appendChild(fs);
    }

    var cbList = h('input', { type: 'checkbox', id: 'reg-consent-public' });
    cbList.checked = Boolean(st.values.consent_public);
    cbList.addEventListener('change', function () { st.values.consent_public = cbList.checked; });
    wrap.appendChild(h('label', { class: 'reg-check', for: 'reg-consent-public' }, [cbList, h('span', { text: t('reg_consent_public') })]));

    if (has(r.privacy_notice)) {
      wrap.appendChild(h('details', { class: 'reg-privacy' }, [
        h('summary', { text: t('reg_privacy_view') }),
        paragraphs(tx(r.privacy_notice), 'prose')
      ]));
    }
    var cbPriv = h('input', { type: 'checkbox', id: 'reg-consent-privacy', 'aria-describedby': 'reg-privacy-err' });
    cbPriv.checked = Boolean(st.values.consent_privacy);
    if (st.errors.privacy) cbPriv.setAttribute('aria-invalid', 'true');
    cbPriv.addEventListener('change', function () {
      st.values.consent_privacy = cbPriv.checked;
      if (cbPriv.checked) {
        st.errors.privacy = '';
        var er = document.getElementById('reg-privacy-err');
        if (er) er.textContent = '';
        cbPriv.removeAttribute('aria-invalid');
      }
    });
    wrap.appendChild(h('label', { class: 'reg-check', for: 'reg-consent-privacy' }, [cbPriv, h('span', { text: t('reg_consent_privacy') })]));
    wrap.appendChild(h('p', { class: 'field-error', id: 'reg-privacy-err', role: 'alert', text: st.errors.privacy || '' }));

    var hp = h('input', { type: 'text', name: 'reg_hp_x', id: 'reg-hp', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
    hp.value = st.hp || '';
    hp.addEventListener('input', function () { st.hp = hp.value; });
    wrap.appendChild(h('div', { class: 'reg-hp', 'aria-hidden': 'true' }, [hp]));

    var btn = h('button', {
      type: 'button',
      class: 'c-btn c-btn-primary reg-submit',
      id: 'reg-submit',
      text: sending ? t('reg_sending') : t('reg_submit')
    });
    if (sending) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
    btn.addEventListener('click', function () { submitReg(state.data); });
    wrap.appendChild(h('div', { class: 'reg-actions' }, [btn]));
    wrap.appendChild(h('p', { class: 'reg-message' + (st.message ? ' error' : ''), id: 'reg-message', role: 'alert', text: st.message || '' }));
    return wrap;
  }

  function buildRegDoneDom(d) {
    var st = regState(), rc = st.receipt || {};
    var opt = findRegOption(d, rc.option);
    var box = h('div', { class: 'reg-done', role: 'status' });
    box.appendChild(h('h3', { class: 'reg-form-title', text: t('reg_done_title') }));
    if (st.result === 'duplicate') box.appendChild(h('p', { text: t('reg_done_dup') }));
    else if (st.result === 'added_again') box.appendChild(h('p', { text: t('reg_done_again') }));
    var dl = h('dl', { class: 'kv reg-receipt' });
    var addRow = function (k, val) {
      dl.appendChild(h('dt', { text: k }));
      dl.appendChild(h('dd', { text: val }));
    };
    addRow(t('reg_name'), rc.name || '');
    addRow(t('reg_aff'), rc.affiliation || '');
    addRow(t('reg_email'), rc.email || '');
    if (opt) addRow(t('reg_attend'), tx(opt.label));
    addRow(t('participants_title'), rc.listed ? t('reg_list_yes') : t('reg_list_no'));
    box.appendChild(h('p', { class: 'reg-help', text: t('reg_receipt') }));
    box.appendChild(dl);
    box.appendChild(h('p', { class: 'reg-help', text: t('reg_done_note') }));
    var again = h('button', { type: 'button', class: 'c-btn c-btn-outline c-btn-sm', text: t('reg_another') });
    again.addEventListener('click', function () {
      st.status = 'idle';
      st.receipt = null;
      st.result = '';
      st.message = '';
      st.errors = {};
      st.shownAt = Date.now();
      if (st.paint) st.paint();
    });
    box.appendChild(h('div', { class: 'reg-actions' }, [again]));
    return box;
  }

  function mountRegForm(d) {
    var st = regState();
    var mount = h('div', { class: 'reg-form-mount' });
    st.paint = function () {
      mount.innerHTML = '';
      mount.appendChild(st.status === 'done' ? buildRegDoneDom(d) : buildRegFormDom(d));
    };
    st.paint();
    return mount;
  }

  function renderRegistrationSection(d) {
    var r = d.registration;
    if (!r) return null;
    var rs = registrationStatus(d);
    /* Omit empty registration box on minimal events when nothing was configured at all */
    var hasAnyRegInfo = Boolean(
      hasRegistrationTarget(d) || r.deadline || has(r.deadline_display) ||
      has(r.fee) || has(r.note) || (r.status && r.status !== 'auto')
    );
    if (!hasAnyRegInfo && (d.participants || []).length === 0 && !has(d.participants_note)) {
      return null;
    }

    var box = h('div', { class: 'reg-box' });
    var facts = h('div', { class: 'reg-facts' });
    if (r.deadline || has(r.deadline_display)) {
      var dlText = has(r.deadline_display) ? tx(r.deadline_display) : fmtDate(r.deadline);
      facts.appendChild(h('div', null, [
        h('strong', { text: t('reg_deadline') + ': ' }),
        h('span', { text: dlText })
      ]));
      if (r.deadline) {
        facts.appendChild(h('div', null, [
          h('strong', { text: t('reg_tz_note') + ': ' }),
          h('span', { text: eventTimezone(d) })
        ]));
      }
    }
    if (has(r.fee)) {
      facts.appendChild(h('div', null, [
        h('strong', { text: t('reg_fee') + ': ' }),
        h('span', { text: tx(r.fee) })
      ]));
    }
    if (facts.childNodes.length) box.appendChild(facts);
    if (has(r.note)) box.appendChild(paragraphs(tx(r.note)));

    if (rs === 'open' && r.endpoint && String(r.endpoint).trim()) {
      box.appendChild(mountRegForm(d));
      if (r.form_url && String(r.form_url).trim()) {
        var fbLink = h('a', { href: r.form_url, target: '_blank', rel: 'noopener', text: t('reg_fallback_link') + ' ↗' });
        if (state.comparePreview) fbLink.addEventListener('click', function (ev) { ev.preventDefault(); });
        box.appendChild(h('p', { class: 'reg-fallback' }, [
          document.createTextNode(t('reg_fallback') + ' '),
          fbLink
        ]));
      }
    } else if (rs === 'open' && r.form_url && String(r.form_url).trim()) {
      var openBtn = h('a', {
        class: 'c-btn c-btn-primary',
        href: r.form_url,
        target: '_blank',
        rel: 'noopener',
        text: t('reg_open_ext') + ' ↗'
      });
      if (state.comparePreview) openBtn.addEventListener('click', function (ev) { ev.preventDefault(); });
      box.appendChild(h('div', null, [openBtn]));
      if (r.embed && !state.comparePreview) {
        box.appendChild(h('iframe', { class: 'reg-embed', src: r.form_url, title: t('reg_title'), loading: 'lazy' }));
      }
    } else if (rs === 'closed') {
      box.appendChild(h('p', { class: 'reg-status-line closed', text: t('reg_closed') }));
    } else if (rs === 'not_required') {
      box.appendChild(h('p', { class: 'reg-status-line', text: t('reg_not_required') }));
    } else if (rs === 'ended') {
      box.appendChild(h('p', { class: 'reg-status-line closed', text: t('reg_ended') }));
    } else {
      box.appendChild(h('p', { class: 'reg-status-line muted', text: t('reg_soon') }));
    }

    var children = [box];
    var partNode = buildParticipantsNode(d);
    if (partNode) children.push(partNode);
    return makeSection('registration', t('reg_title'), children);
  }

  function buildParticipantsNode(d) {
    var list = (d.participants || []).filter(function (p) { return p && has(p.name); });
    var hasLive = Boolean(d.participants_url || (d.registration && d.registration.endpoint));
    if (!list.length && !hasLive && !has(d.participants_note)) return null;
    var box = h('div', { class: 'participant-box', id: 'participants' });
    box.appendChild(h('h3', { style: 'margin:0 0 8px;font-size:1.12rem', text: t('participants_title') }));
    if (has(d.participants_note)) box.appendChild(h('p', { class: 'muted', style: 'margin:0 0 10px', text: tx(d.participants_note) }));
    if (!list.length) {
      box.appendChild(h('p', { class: 'tba', style: 'margin:0', text: t('participants_none') }));
    } else {
      box.appendChild(h('p', { class: 'participants-count', text: t('participants_count').replace('{n}', String(list.length)) }));
      var ol = h('ol', { class: 'participant-list' });
      list.forEach(function (p) {
        ol.appendChild(h('li', null, [
          h('span', { class: 'p-name', text: tx(p.name) }),
          has(p.affiliation) ? h('span', { class: 'p-aff', text: tx(p.affiliation) }) : null
        ]));
      });
      box.appendChild(ol);
    }
    return box;
  }

  var liveParticipantsLoaded = false;
  function loadLiveParticipants(force) {
    if (state.comparePreview || state.embeddedOnly) return;
    var d = state.data;
    var reg = (d && d.registration) || {};
    if (reg.endpoint) {
      if (liveParticipantsLoaded && !force) return;
      liveParticipantsLoaded = true;
      transport(reg.endpoint, { action: 'participants' }).then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.participants)) return;
        state.data.participants = res.participants.map(function (p) {
          return { name: { ko: p.name, en: p.name }, affiliation: { ko: p.affiliation || '', en: p.affiliation || '' } };
        });
        var existing = document.getElementById('participants');
        var fresh = buildParticipantsNode(state.data);
        if (existing && fresh && existing.parentNode) existing.parentNode.replaceChild(fresh, existing);
      }, function () {});
    }
  }

  function renderVenueSection(d) {
    var v = d.venue;
    if (!v) return null;
    var hasVenueCore = Boolean(has(v.name) || has(v.room) || has(v.address) || v.map_query || (v.lat != null && v.lng != null));
    var routes = (v.routes || []).filter(function (r) { return r && has(r.title) && (r.steps || []).length; });
    var hasCm = Boolean(v.campus_map && v.campus_map.src);
    if (!hasVenueCore && !routes.length && !hasCm && !has(v.directions) && !has(d.accommodation)) return null;

    var nodes = [];
    if (hasVenueCore) {
      var layout = h('div', { class: 'venue-layout' });
      var card = h('div', { class: 'venue-card' });
      card.appendChild(h('h3', { text: has(v.name) ? tx(v.name) : t('venue_tba') }));
      var dl = h('dl', { class: 'kv' });
      if (has(v.room)) { dl.appendChild(h('dt', { text: t('room') })); dl.appendChild(h('dd', { text: tx(v.room) })); }
      if (has(v.address)) { dl.appendChild(h('dt', { text: t('address') })); dl.appendChild(h('dd', { text: tx(v.address) })); }
      if (dl.childNodes.length) card.appendChild(dl);
      var acts = h('div', { class: 'venue-actions' });
      if (v.map_url) acts.appendChild(h('a', { class: 'c-btn c-btn-outline c-btn-sm', href: v.map_url, target: '_blank', rel: 'noopener', text: t('map') + ' ↗' }));
      if (v.campus_map_url) acts.appendChild(h('a', { class: 'c-btn c-btn-outline c-btn-sm', href: v.campus_map_url, target: '_blank', rel: 'noopener', text: t('campus_map_open') + ' ↗' }));
      if (acts.childNodes.length) card.appendChild(acts);
      layout.appendChild(card);

      if (!state.comparePreview) {
        var mapFrame = null;
        if (v.map_query) {
          mapFrame = h('iframe', {
            class: 'map-embed', loading: 'lazy', title: t('map_embed'), referrerpolicy: 'no-referrer-when-downgrade',
            src: 'https://maps.google.com/maps?hl=' + state.lang + '&q=' + encodeURIComponent(v.map_query) + '&z=16&output=embed'
          });
        } else if (v.lat != null && v.lng != null && v.lat !== '' && v.lng !== '') {
          var lat = Number(v.lat), lng = Number(v.lng);
          if (!isNaN(lat) && !isNaN(lng)) {
            var bbox = [lng - 0.006, lat - 0.004, lng + 0.006, lat + 0.004].join(',');
            mapFrame = h('iframe', {
              class: 'map-embed', loading: 'lazy', title: t('map_embed'),
              src: 'https://www.openstreetmap.org/export/embed.html?bbox=' + encodeURIComponent(bbox) + '&layer=mapnik&marker=' + lat + ',' + lng
            });
          }
        }
        if (mapFrame) layout.appendChild(mapFrame);
      }
      nodes.push(layout);
    }

    if (has(v.directions)) {
      nodes.push(h('div', { style: 'margin-top:20px' }, [
        !routes.length ? h('h3', { style: 'font-size:1.1rem;margin:0 0 8px', text: t('directions') }) : null,
        paragraphs(tx(v.directions))
      ]));
    }

    if (routes.length) {
      nodes.push(h('h3', { style: 'margin:24px 0 4px;font-size:1.12rem', text: t('routes_title') }));
      var rg = h('div', { class: 'route-grid' });
      routes.forEach(function (r) {
        var rc = h('div', { class: 'route-card' });
        rc.appendChild(h('div', { class: 'route-head' }, [icon(r.icon || 'pin'), h('h4', { text: tx(r.title) })]));
        if (has(r.subtitle)) rc.appendChild(h('p', { class: 'route-sub', text: tx(r.subtitle) }));
        var ol = h('ol', { class: 'route-steps' });
        (r.steps || []).forEach(function (st) { if (has(st)) ol.appendChild(h('li', { text: tx(st) })); });
        rc.appendChild(ol);
        if (r.card && has(r.card.text)) {
          rc.appendChild(h('div', { class: 'driver-card' }, [
            has(r.card.label) ? h('div', { class: 'driver-label', text: tx(r.card.label) }) : null,
            h('div', { class: 'driver-text', text: tx(r.card.text) })
          ]));
        }
        if (has(r.note)) rc.appendChild(h('p', { class: 'route-note', text: tx(r.note) }));
        if (r.source) {
          rc.appendChild(h('p', { class: 'route-source' }, [
            document.createTextNode(t('source') + ': '),
            h('a', { href: r.source, target: '_blank', rel: 'noopener', text: has(r.source_label) ? tx(r.source_label) : r.source })
          ]));
        }
        rg.appendChild(rc);
      });
      nodes.push(rg);
    }

    if (hasCm) {
      var cm = v.campus_map;
      var fig = h('figure', { class: 'campus-map' });
      fig.appendChild(h('img', { src: cm.src, alt: has(cm.caption) ? tx(cm.caption) : t('campus_map_title'), loading: 'lazy' }));
      if (has(cm.caption)) fig.appendChild(h('figcaption', { text: tx(cm.caption) }));
      var lg = (cm.legend || []).filter(function (l) { return l && has(l.label); });
      if (lg.length) {
        var ul = h('ul', { class: 'legend' });
        lg.forEach(function (l) {
          var col = /^#[0-9a-fA-F]{3,8}$/.test(l.color || '') ? l.color : '#666666';
          ul.appendChild(h('li', null, [
            h('span', { class: 'swatch', style: 'background:' + col }),
            document.createTextNode(tx(l.label))
          ]));
        });
        fig.appendChild(ul);
      }
      nodes.push(fig);
    }

    if (has(d.accommodation)) {
      nodes.push(h('div', { style: 'margin-top:22px' }, [
        h('h3', { style: 'font-size:1.1rem;margin:0 0 8px', text: t('accommodation') }),
        paragraphs(tx(d.accommodation))
      ]));
    }
    return makeSection('venue', t('nav_venue'), nodes);
  }

  function renderDownloadsSection(d) {
    if (eventEnded(d)) return null; /* already surfaced at top in #materials */
    var list = (d.downloads || []).filter(function (x) { return x && x.url; });
    if (!list.length) return null;
    var ul = h('ul', { class: 'clean-ul' });
    list.forEach(function (x) {
      ul.appendChild(h('li', null, [
        h('a', { href: x.url, target: '_blank', rel: 'noopener', style: 'display:inline-flex;align-items:center;gap:6px;font-weight:700' }, [
          icon('file'), document.createTextNode(tx(x.label) || x.url)
        ])
      ]));
    });
    return makeSection('downloads', t('downloads_title'), [ul]);
  }

  function renderGallerySection(d) {
    var list = (d.gallery || []).filter(function (x) { return x && x.src; });
    if (!list.length) return null;
    var grid = h('div', { class: 'gallery-grid' + (list.length === 1 ? ' single' : '') });
    list.forEach(function (x) {
      var fig = h('figure');
      fig.appendChild(h('img', { src: x.src, alt: has(x.caption) ? tx(x.caption) : tx(d.title), loading: 'lazy' }));
      if (has(x.caption)) fig.appendChild(h('figcaption', { text: tx(x.caption) }));
      grid.appendChild(fig);
    });
    return makeSection('gallery', t('gallery_title'), [grid]);
  }

  function renderCommitteesAndContact(d) {
    var groups = (d.committees || []).filter(function (g) {
      return g && (g.members || []).some(function (m) { return m && has(m.name); });
    });
    var contacts = (d.contact || []).filter(function (c) {
      return c && (has(c.name) || c.email || c.email_enc || c.phone);
    });
    if (!groups.length && !contacts.length) return null;

    var cols = h('div', { class: 'meta-columns' });
    groups.forEach(function (g, idx) {
      var box = h('div', { id: idx === 0 ? 'committee' : null });
      box.appendChild(h('h3', { style: 'margin:0 0 10px;font-size:1.12rem', text: tx(g.name) }));
      var ul = h('ul', { class: 'clean-ul' });
      (g.members || []).forEach(function (m) {
        if (!has(m.name)) return;
        var li = h('li');
        li.appendChild(m.url
          ? h('a', { href: m.url, target: '_blank', rel: 'noopener', style: 'font-weight:700', text: tx(m.name) })
          : h('strong', { text: tx(m.name) }));
        if (has(m.affiliation)) li.appendChild(h('span', { class: 'muted', text: ' · ' + tx(m.affiliation) }));
        if (has(m.role)) li.appendChild(h('span', { class: 'c-badge', style: 'margin-left:6px', text: tx(m.role) }));
        var pl = personLinks({ email: m.email, email_enc: m.email_enc });
        if (pl) li.appendChild(pl);
        ul.appendChild(li);
      });
      box.appendChild(ul);
      cols.appendChild(box);
    });

    if (contacts.length) {
      var cBox = h('div', { id: 'contact' });
      cBox.appendChild(h('h3', { style: 'margin:0 0 10px;font-size:1.12rem', text: t('nav_contact') }));
      var cUl = h('ul', { class: 'clean-ul' });
      contacts.forEach(function (c) {
        var li = h('li', { style: 'display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px' });
        if (has(c.name)) li.appendChild(h('strong', { text: tx(c.name) }));
        if (has(c.role)) li.appendChild(h('span', { class: 'muted', text: tx(c.role) }));
        var em = emailRef(c);
        if (em) li.appendChild(emailControl(em, 'text'));
        if (c.phone) li.appendChild(h('span', { text: c.phone }));
        cUl.appendChild(li);
      });
      cBox.appendChild(cUl);
      cols.appendChild(cBox);
    }

    var secId = groups.length ? 'people' : 'contact-sec';
    var secTitle = (groups.length && contacts.length)
      ? (t('nav_committee') + ' · ' + t('nav_contact'))
      : (groups.length ? t('nav_committee') : t('nav_contact'));
    return makeSection(secId, secTitle, [cols]);
  }

  function renderSponsorsAndPoster(d) {
    var sponsors = (d.sponsors || []).filter(function (s) { return s && (has(s.name) || s.logo); });
    var pp = d.published_poster;
    var hasPoster = Boolean(pp && pp.image);
    if (!sponsors.length && !has(d.sponsors_note) && !hasPoster) return null;

    var nodes = [];
    if (sponsors.length || has(d.sponsors_note)) {
      var sBox = h('div', { id: 'sponsors' });
      if (sponsors.length) {
        var row = h('div', { class: 'sponsors-row' });
        sponsors.forEach(function (s) {
          var el = h(s.url ? 'a' : 'div', {
            class: 'sponsor-item',
            href: s.url || null,
            target: s.url ? '_blank' : null,
            rel: s.url ? 'noopener' : null
          });
          if (s.logo) el.appendChild(h('img', { src: s.logo, alt: tx(s.name) || '', loading: 'lazy' }));
          if (has(s.name)) el.appendChild(h('span', { text: tx(s.name) }));
          row.appendChild(el);
        });
        sBox.appendChild(row);
      }
      if (has(d.sponsors_note)) sBox.appendChild(h('p', { class: 'muted', text: tx(d.sponsors_note) }));
      nodes.push(sBox);
    }

    if (hasPoster) {
      var pBox = h('div', { class: 'poster-showcase', id: 'poster', style: nodes.length ? 'margin-top:28px' : '' });
      pBox.appendChild(h('img', { src: pp.image, alt: has(pp.caption) ? tx(pp.caption) : t('poster_title'), loading: 'lazy' }));
      var pActs = h('div', { style: 'display:flex;flex-direction:column;gap:10px' }, [
        h('h3', { style: 'margin:0;font-size:1.12rem', text: t('poster_title') }),
        has(pp.caption) ? h('p', { class: 'muted', style: 'margin:0', text: tx(pp.caption) }) : null,
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, [
          h('a', { class: 'c-btn c-btn-outline c-btn-sm', href: pp.image, target: '_blank', rel: 'noopener', text: t('poster_view') }),
          pp.pdf ? h('a', { class: 'c-btn c-btn-primary c-btn-sm', href: pp.pdf, target: '_blank', rel: 'noopener', text: t('poster_pdf') }) : null
        ])
      ]);
      pBox.appendChild(pActs);
      nodes.push(pBox);
    }

    return makeSection(hasPoster && !sponsors.length ? 'poster-sec' : 'sponsors-sec', sponsors.length ? t('sponsors_title') : t('poster_title'), nodes);
  }

  /* ==================================================================
     TOP BAR, FOOTER, MATH & FULL PAGE ASSEMBLY
  ================================================================== */
  function renderTopbar(d, navTargets) {
    var brand = document.getElementById('comp-brand');
    if (brand) {
      brand.innerHTML = '';
      brand.classList.remove('logo-only');
      var logo = (d.logo && typeof d.logo === 'object') ? d.logo : null;
      if (logo && logo.src) {
        brand.appendChild(h('img', {
          class: 'comp-brand-logo',
          src: logo.src,
          alt: has(logo.alt) ? tx(logo.alt) : tx(d.short_title || d.title)
        }));
        if (logo.hide_text) brand.classList.add('logo-only');
      }
      var brandLabel = has(d.short_title) ? tx(d.short_title) : tx(d.title).split('\n')[0];
      brand.appendChild(h('span', { class: 'comp-brand-text', text: brandLabel }));
    }

    var nav = document.getElementById('comp-nav');
    if (nav) {
      nav.innerHTML = '';
      navTargets.forEach(function (item) {
        nav.appendChild(h('a', { href: '#' + item.id, text: item.label }));
      });
    }

    Array.prototype.forEach.call(document.querySelectorAll('.comp-lang-btn'), function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-lang') === state.lang ? 'true' : 'false');
    });
  }

  function renderFooter(d) {
    var foot = document.getElementById('comp-footer');
    if (!foot) return;
    foot.innerHTML = '';
    var inner = h('div', { class: 'comp-wrap comp-footer-inner' });
    var left = h('div');
    left.appendChild(h('div', { text: has(d.footer) ? tx(d.footer) : tx(d.title).replace(/\s+/g, ' ') }));
    if (d.footer_url) {
      left.appendChild(h('a', { href: d.footer_url, target: '_blank', rel: 'noopener', text: d.footer_url }));
    }
    inner.appendChild(left);
    var right = h('div');
    if (d.updated) right.appendChild(h('span', { text: t('updated') + ': ' + fmtDate(d.updated) + ' · ' }));
    right.appendChild(h('a', { href: '#top', text: t('top') + ' ↑' }));
    inner.appendChild(right);
    foot.appendChild(inner);
  }

  var MATH_RE = /\$[^$\n]+\$|\\\(|\\\[|\$\$/;
  var katexPromise = null;
  function hasMathText(d) {
    var chunks = [tx(d.about), tx(d.subtitle)];
    (d.speakers || []).forEach(function (s) { chunks.push(tx(s.title), tx(s.abstract)); });
    (d.program || []).forEach(function (day) {
      (day.items || []).forEach(function (it) { chunks.push(tx(it.title)); });
    });
    return MATH_RE.test(chunks.join('\n'));
  }

  function renderMathIfNeeded() {
    if (!state.data || !hasMathText(state.data)) return;
    if (!katexPromise) {
      var base = 'https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/';
      katexPromise = new Promise(function (resolve, reject) {
        if (window.renderMathInElement) { resolve(); return; }
        var css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = base + 'katex.min.css';
        document.head.appendChild(css);
        var s1 = document.createElement('script');
        s1.src = base + 'katex.min.js';
        s1.defer = true;
        s1.onload = function () {
          var s2 = document.createElement('script');
          s2.src = base + 'contrib/auto-render.min.js';
          s2.defer = true;
          s2.onload = resolve;
          s2.onerror = reject;
          document.head.appendChild(s2);
        };
        s1.onerror = reject;
        document.head.appendChild(s1);
      });
    }
    katexPromise.then(function () {
      var root = document.getElementById('comp-app');
      if (!root || !window.renderMathInElement) return;
      window.renderMathInElement(root, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
          { left: '\\[', right: '\\]', display: true }
        ],
        throwOnError: false
      });
    }).catch(function () {});
  }

  function renderAll() {
    var d = state.data;
    if (!d) return;
    document.documentElement.lang = state.lang;
    document.title = tx(d.title).replace(/\s+/g, ' ').trim() || 'Conference';

    var heroMount = document.getElementById('comp-hero-mount');
    if (heroMount) {
      heroMount.innerHTML = '';
      if (state.styleId === 'editorial-index') heroMount.appendChild(renderHeroEditorialIndex(d));
      else if (state.styleId === 'field-forum') heroMount.appendChild(renderHeroFieldForum(d));
      else heroMount.appendChild(renderHeroFormStudy(d));
    }

    var app = document.getElementById('comp-app');
    app.innerHTML = '';

    var endedLead = renderEndedMaterialsLead(d);
    var noticesSec = renderNotices(d);
    var aboutSec = renderAbout(d);
    var progSec = state.styleId === 'editorial-index'
      ? renderProgramEditorialIndex(d)
      : (state.styleId === 'field-forum' ? renderProgramFieldForum(d) : renderProgramFormStudy(d));
    var regSec = renderRegistrationSection(d);
    var venueSec = renderVenueSection(d);
    var dlSec = renderDownloadsSection(d);
    var galSec = renderGallerySection(d);
    var peopleSec = renderCommitteesAndContact(d);
    var sponsorSec = renderSponsorsAndPoster(d);

    /* Lifecycle-aware section order:
       - Ended: published materials/gallery lead first, then program, then closed registration.
       - Editorial-index: if `about` is empty, program follows cover immediately. */
    var ordered = [];
    if (endedLead) ordered.push(endedLead);
    if (eventEnded(d) && galSec) ordered.push(galSec);
    if (noticesSec) ordered.push(noticesSec);
    if (state.styleId === 'editorial-index') {
      if (aboutSec) ordered.push(aboutSec);
      if (progSec) ordered.push(progSec);
    } else {
      if (aboutSec) ordered.push(aboutSec);
      if (progSec) ordered.push(progSec);
    }
    if (regSec) ordered.push(regSec);
    if (venueSec) ordered.push(venueSec);
    if (dlSec) ordered.push(dlSec);
    if (!eventEnded(d) && galSec) ordered.push(galSec);
    if (peopleSec) ordered.push(peopleSec);
    if (sponsorSec) ordered.push(sponsorSec);

    ordered.forEach(function (sec) {
      if (sec) app.appendChild(sec);
    });

    var navTargets = [];
    if (endedLead) navTargets.push({ id: 'materials', label: t('nav_materials') });
    if (aboutSec) navTargets.push({ id: 'about', label: t('nav_about') });
    if (progSec) navTargets.push({ id: 'program', label: t('nav_program') });
    if (regSec) navTargets.push({ id: 'registration', label: t('nav_registration') });
    if (venueSec) navTargets.push({ id: 'venue', label: t('nav_venue') });
    if (peopleSec) navTargets.push({ id: peopleSec.id, label: document.getElementById('contact') ? t('nav_contact') : t('nav_committee') });

    renderTopbar(d, navTargets);
    renderFooter(d);
    renderMathIfNeeded();
  }

  function initialLang(d) {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q === 'ko' || q === 'en') return q;
    } catch (e) {}
    try {
      var saved = localStorage.getItem('conf-lang');
      if (saved === 'ko' || saved === 'en') return saved;
    } catch (e) {}
    if (d && (d.lang_default === 'ko' || d.lang_default === 'en')) return d.lang_default;
    return ((navigator.language || '').toLowerCase().indexOf('ko') === 0) ? 'ko' : 'en';
  }

  function setLang(next) {
    if (next !== 'ko' && next !== 'en') return;
    state.lang = next;
    try {
      var u = new URL(location.href);
      u.searchParams.set('lang', next);
      history.replaceState(null, '', u.toString());
    } catch (e) {}
    try { localStorage.setItem('conf-lang', next); } catch (e) {}
    renderAll();
  }

  function jumpToPreviewHash(rawHash) {
    var id = String(rawHash || '').replace(/^#/, '');
    if (!id || id === 'home' || id === 'top') {
      window.scrollTo(0, 0);
      return;
    }
    var target = document.getElementById(id);
    if (!target && id === 'contact') target = document.getElementById('people') || document.getElementById('contact-sec');
    if (!target && id === 'committee') target = document.getElementById('people');
    if (!target && id === 'poster') target = document.getElementById('poster-sec');
    if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'auto', block: 'start' });
  }

  function loadData() {
    var artNode = document.getElementById('site-art');
    if (artNode) {
      try { state.art = JSON.parse(artNode.textContent) || {}; } catch (e) { state.art = {}; }
    }
    var emb = document.getElementById('site-data');
    var data = null;
    try { data = emb ? JSON.parse(emb.textContent) : null; } catch (e) { data = null; }
    state.embeddedOnly = Boolean(emb && emb.hasAttribute('data-embedded-only'));
    state.comparePreview = Boolean(emb && emb.hasAttribute('data-compare-preview'));
    if (state.embeddedOnly || state.comparePreview || location.protocol === 'file:' || typeof fetch !== 'function') {
      return Promise.resolve(data);
    }
    return fetch('conference.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : data; })
      .then(function (j) { return (j && j.title) ? j : data; })
      .catch(function () { return data; });
  }

  function wireGlobalEvents() {
    Array.prototype.forEach.call(document.querySelectorAll('.comp-lang-btn'), function (b) {
      b.addEventListener('click', function () { setLang(b.getAttribute('data-lang')); });
    });
    window.addEventListener('message', function (ev) {
      if (ev.data && ev.data.type === 'conf-preview-nav' && typeof ev.data.hash === 'string') {
        jumpToPreviewHash(ev.data.hash);
      }
    });
  }

  /* Expose lightweight test helpers so automated Node/browser checks can verify states */
  window.__confSiteCore = {
    registrationStatus: function () { return state.data ? registrationStatus(state.data) : ''; },
    todayIso: function () { return state.data ? todayIsoInTz(eventTimezone(state.data)) : ''; },
    setLang: setLang,
    rerender: renderAll
  };

  loadData().then(function (data) {
    if (!data) {
      var app = document.getElementById('comp-app');
      if (app) app.textContent = 'conference.json could not be loaded.';
      return;
    }
    state.data = data;
    state.lang = initialLang(data);
    wireGlobalEvents();
    renderAll();
    if (location.hash && location.hash !== '#home') jumpToPreviewHash(location.hash);
    loadLiveParticipants(false);
  });
})();
