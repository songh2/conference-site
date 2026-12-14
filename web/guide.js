// conference-site 웹 도구 — 배포·구글 시트 화면 내장 가이드 및 대화형 학회 준비 점검표
// 외부 매뉴얼을 따로 열지 않아도 초보자·신입 직원이 화면 안내만 따라가며 업무를 마칠 수 있게 돕는다.
// 핵심 계산(등록 스크립트 생성·홈페이지 빌드·검증)은 scripts/*.py 에만 두고, 여기서는 화면 안내·날짜 역산 표시·체크 상태 저장만 담당한다.
import { h, setPath } from './form.js';

const WK_KO = ['일', '월', '화', '수', '목', '금', '토'];
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const tl = (o) => (o && typeof o === 'object' ? (o.ko || o.en || '') : (o || ''));

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseIsoUtc(iso) {
  const m = ISO_RE.exec(String(iso || '').trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt;
}

function addDaysIso(baseIso, offsetDays) {
  const dt = parseIsoUtc(baseIso);
  if (!dt) return null;
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const wk = WK_KO[dt.getUTCDay()];
  return { iso: `${y}-${m}-${d}`, label: `${y}-${m}-${d} (${wk})`, utcMs: dt.getTime() };
}

function loadCheckMap(prefix, slug) {
  const key = `conf-builder:${prefix}:${slug || 'draft'}`;
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveCheckMap(prefix, slug, map) {
  const key = `conf-builder:${prefix}:${slug || 'draft'}`;
  try { localStorage.setItem(key, JSON.stringify(map)); } catch (e) { /* 저장 공간 부족 시 무시 */ }
}

// ---------------------------------------------------------------- 1. 학회 준비 점검표 (references/checklist.md 기준)
export const PREP_PHASES = [
  { id: 'pre', title: '사전 준비 (행사 시작일 기준 권장 목표일)', sub: '시작일을 입력하면 각 단계의 권장 마감 날짜가 자동 계산됩니다.' },
  { id: 'day', title: '행사 당일 현장 운영', sub: '당일 등록 데스크와 강연장 운영 시 확인할 항목입니다.' },
  { id: 'post', title: '행사 종료 후 (기록용 홈페이지로 전환)', sub: '사후 정산 증빙 유지와 발표자료·사진 정리를 위한 마무리 단계입니다.' },
];

export const PREP_ITEMS = [
  {
    id: 'pre-d90', phase: 'pre', offset: -90, tag: 'D-90',
    title: '홈페이지 제작 및 사전등록 양식 생성·탑재',
    output: '공개 홈페이지 주소',
    desc: '약 3개월 전: 배포용 ZIP을 받아 GitHub Pages에 공개하고, 홈페이지 안 등록 양식(구글 시트) 또는 외부 신청 링크(구글폼)를 연결합니다.',
    jump: { path: 'registration.status', label: '등록 설정 열기 →' },
  },
  {
    id: 'pre-d37', phase: 'pre', offset: -37, tag: 'D-37',
    title: '사전등록 결과 취합 및 예상 참석 인원 파악',
    output: '인원표 (총원·일자별·만찬)',
    desc: '구글 시트의 집계 탭에서 전체 등록 인원, 일자별 참석 인원, 만찬 참석 인원을 확인합니다.',
  },
  {
    id: 'pre-d32', phase: 'pre', offset: -32, tag: 'D-32',
    title: '행사 중 현장 업무 담당자 섭외',
    output: '담당자 분장 명단',
    desc: '등록 데스크, 단체·현장 사진, 현수막 거치, 케이터링 관리, 참가자 민원 담당 인력을 배정합니다.',
    jump: { path: 'contact', label: '문의처·위원 열기 →' },
  },
  {
    id: 'pre-d27', phase: 'pre', offset: -27, tag: 'D-27',
    title: '인쇄용 포스터 제작 및 홈페이지 게시',
    output: '인쇄용 PDF',
    desc: '포스터 만들기 기능으로 인쇄용 PDF를 저장해 홈 하단 포스터 또는 자료실에 올립니다. 과제 예산(예: 기초연구실) 집행 시 인쇄 발주 전 담당자와 협의합니다.',
    jump: { path: 'published_poster', label: '포스터 게시 칸 →' },
  },
  {
    id: 'pre-d22', phase: 'pre', offset: -22, tag: 'D-22',
    title: '만찬(뱅큇)·점심 쿠폰·다과 케이터링 예약',
    output: '예약 확정서',
    desc: '사전등록 집계 인원을 기준으로 식당, 점심 쿠폰, 다과 케이터링 수량을 예약합니다.',
  },
  {
    id: 'pre-d7', phase: 'pre', offset: -7, tag: 'D-7',
    title: '사전등록자 명찰 및 현수막 제작',
    output: '명찰·현수막',
    desc: '구글 시트 등록 탭에서 참석자 명단을 추출해 명찰과 강연장 현수막을 제작합니다.',
  },
  {
    id: 'day-desk', phase: 'day', offset: 0, tag: 'D-Day',
    title: '등록 데스크 운영 및 명찰·점심 쿠폰 배부',
    output: '현장 접수 확인',
    desc: '사전등록 명단 대조, 현장 등록 안내, 명찰 및 식사 쿠폰 배부를 진행합니다.',
  },
  {
    id: 'day-photo', phase: 'day', offset: 0, tag: 'D-Day',
    title: '단체 사진 및 주요 장면 촬영',
    output: '사진 원본 (사진첩용)',
    desc: '행사 종료 후 홈페이지 사진첩(gallery) 게시 및 결과 보고서에 쓸 단체 사진을 촬영합니다.',
  },
  {
    id: 'day-banner', phase: 'day', offset: 0, tag: 'D-Day',
    title: '강연장·로비 현수막 및 안내판 거치 확인',
    output: '현장 설치 완료',
    desc: '강연장 정면 현수막과 건물 입구 동선 안내판 위치를 점검합니다.',
  },
  {
    id: 'day-catering', phase: 'day', offset: 0, tag: 'D-Day',
    title: '다과·케이터링 수발 및 잔여 수량 관리',
    output: '휴식 시간 다과 운영',
    desc: '휴식 시간 전 다과 세팅 시각과 소모품·음료 보충 상태를 확인합니다.',
  },
  {
    id: 'day-help', phase: 'day', offset: 0, tag: 'D-Day',
    title: '참가자 돌발 민원 대응',
    output: '현장 지원',
    desc: '명찰 재발급, 좌석·전원 안내, 참석 확인서·영수증 문의 등에 대응합니다.',
  },
  {
    id: 'post-gallery', phase: 'post', offset: 1, tag: '종료 직후',
    title: '단체 사진 게시',
    output: '사진첩(gallery) 반영',
    desc: '촬영한 단체 사진을 홈페이지 사진첩 항목에 올려 행사 기록으로 남깁니다.',
    jump: { path: 'gallery', label: '사진첩 열기 →' },
  },
  {
    id: 'post-slides', phase: 'post', offset: 3, tag: '종료 후',
    title: '발표자료 게시 (연사 공개 허락분만)',
    output: '발표자료 PDF 연결',
    desc: '연사에게 공개 동의를 받은 발표자료만 연사별 발표자료 칸 또는 자료실에 올립니다.',
    jump: { path: 'speakers', label: '연사 목록 열기 →' },
  },
  {
    id: 'post-program', phase: 'post', offset: 3, tag: '종료 후',
    title: '최종 프로그램 확정본 반영 (예정 표시 해제)',
    output: '확정 시간표',
    desc: '실제 진행된 시간표와 대조하고 프로그램의 예정(미확정) 체크를 모두 해제합니다.',
    jump: { path: 'program', label: '프로그램 열기 →' },
  },
  {
    id: 'post-keep', phase: 'post', offset: null, tag: '상시 유지',
    title: '홈페이지 영구 유지 (삭제 금지) 및 시트 개인정보 파기 점검',
    output: '여비 정산 증빙 유지',
    desc: '참가자가 홈페이지 주소와 프로그램을 출장·여비 정산 증빙으로 제출하므로 사이트를 절대 삭제하지 않습니다. 구글 시트 개인정보만 보유 기간 경과 후 삭제합니다.',
  },
  {
    id: 'post-updated', phase: 'post', offset: 3, tag: '마무리',
    title: '최종 수정일 갱신 후 재배포',
    output: '바닥글 수정일 갱신',
    desc: '기본 정보의 최종 수정일을 갱신한 뒤 새 배포용 ZIP을 받아 GitHub 저장소에 덮어 올립니다.',
    jump: { path: 'updated', label: '수정일 열기 →' },
  },
];

export function computePrepSchedule(startIso, endIso, refTodayIso) {
  const hasStart = !!parseIsoUtc(startIso);
  const validEnd = (endIso && parseIsoUtc(endIso) && endIso >= startIso) ? endIso : startIso;
  const nowDt = parseIsoUtc(refTodayIso || todayIso());
  return PREP_ITEMS.map((item) => {
    if (!hasStart || item.offset === null) {
      return {
        ...item,
        targetIso: '',
        dateLabel: item.offset === null ? '행사 후 계속 유지' : '시작일 입력 시 자동 계산',
        relLabel: '',
        relState: 'none',
      };
    }
    const anchor = item.phase === 'post' ? validEnd : startIso;
    const target = addDaysIso(anchor, item.offset);
    if (!target) {
      return { ...item, targetIso: '', dateLabel: '날짜 미정', relLabel: '', relState: 'none' };
    }
    let relLabel = '';
    let relState = 'future';
    if (nowDt) {
      const diff = Math.round((target.utcMs - nowDt.getTime()) / 86400000);
      if (diff === 0) { relLabel = '오늘'; relState = 'due'; }
      else if (diff > 0) { relLabel = `${diff}일 남음`; relState = diff <= 14 ? 'soon' : 'future'; }
      else { relLabel = `${Math.abs(diff)}일 지남`; relState = 'past'; }
    }
    return { ...item, targetIso: target.iso, dateLabel: target.label, relLabel, relState };
  });
}

export function formatPrepChecklistText(data, checks) {
  const d = data || {};
  const dates = d.dates || {};
  const rows = computePrepSchedule(dates.start, dates.end);
  const title = tl(d.title).replace(/\s+/g, ' ').trim() || '학회·워크숍';
  const range = dates.start ? (dates.end && dates.end !== dates.start ? `${dates.start} ~ ${dates.end}` : dates.start) : '일시 미입력';
  const lines = [`[${title}] 학회 준비 점검표 (행사일: ${range})`, ''];
  for (const ph of PREP_PHASES) {
    lines.push(`■ ${ph.title}`);
    for (const r of rows.filter((x) => x.phase === ph.id)) {
      const mark = checks && checks[r.id] ? '[완료]' : '[ ]';
      lines.push(`${mark} ${r.tag} (${r.dateLabel}) ${r.title} — 산출물: ${r.output}`);
    }
    lines.push('');
  }
  return lines.join('\n').trim() + '\n';
}

export function renderPrepChecklist({ getRoot, onJump, toast }) {
  const data = getRoot() || {};
  const slug = data.slug || 'draft';
  const dates = data.dates || {};
  let checks = loadCheckMap('prep', slug);
  const wrap = h('div', { class: 'box guide-box', id: 'prep-checklist' });

  function redraw() {
    wrap.innerHTML = '';
    const curData = getRoot() || {};
    const curDates = curData.dates || {};
    const rows = computePrepSchedule(curDates.start, curDates.end);
    const doneCount = rows.filter((r) => !!checks[r.id]).length;
    const pct = Math.round((doneCount / rows.length) * 100);

    wrap.appendChild(h('div', { class: 'guide-head' }, [
      h('div', {}, [
        h('h3', { text: '학회 준비 점검표 (행사일 기준 날짜 자동 계산)' }),
        h('p', { class: 'f-help', text: '행사 시작일을 기준으로 사전 준비(D-90 ~ D-7), 당일 운영, 종료 후 기록 전환 일정을 자동 계산합니다. 체크한 내역은 이 브라우저에 자동 저장됩니다.' }),
      ]),
      h('div', { class: 'guide-stat' }, [
        h('span', { class: 'guide-count', text: `완료 ${doneCount} / ${rows.length}` }),
        h('div', { class: 'guide-bar', 'aria-hidden': 'true' }, [h('i', { style: `width:${pct}%` })]),
      ]),
    ]));

    if (!curDates.start) {
      wrap.appendChild(h('div', { class: 'msg warn check-item' }, [
        h('span', { class: 'check-txt', text: '아직 행사 시작일이 입력되지 않았습니다. 시작일을 선택하면 D-90부터 D-7까지 구체적인 목표 날짜가 자동으로 채워집니다.' }),
        onJump ? h('button', { type: 'button', class: 'btn-sm ghost jump-btn', text: '시작일 입력하러 이동 →', onclick: () => onJump('dates.start') }) : null,
      ]));
    } else {
      const rangeStr = curDates.end && curDates.end !== curDates.start ? `${curDates.start} ~ ${curDates.end}` : curDates.start;
      wrap.appendChild(h('div', { class: 'guide-meta-bar' }, [
        h('span', {}, ['기준 행사일: ', h('b', { text: rangeStr })]),
        h('div', { class: 'row' }, [
          h('button', {
            type: 'button', class: 'mini', text: '일정표 텍스트 복사',
            onclick: async () => {
              const txt = formatPrepChecklistText(curData, checks);
              try { await navigator.clipboard.writeText(txt); toast('점검표 일정을 복사했습니다. 메일이나 메모장에 붙여 넣어 공유하세요.'); }
              catch (e) { toast('복사 권한이 없습니다. 브라우저 설정을 확인해 주세요.', 'bad'); }
            },
          }),
          doneCount ? h('button', {
            type: 'button', class: 'mini danger', text: '체크 초기화',
            onclick: () => {
              if (!confirm('체크한 준비 완료 표시를 모두 지울까요?')) return;
              checks = {};
              saveCheckMap('prep', slug, checks);
              redraw();
            },
          }) : null,
        ]),
      ]));
    }

    for (const ph of PREP_PHASES) {
      const phRows = rows.filter((r) => r.phase === ph.id);
      const phDone = phRows.filter((r) => !!checks[r.id]).length;
      const det = h('details', { class: 'f-group f-collapse prep-phase', open: ph.id === 'pre' || phDone < phRows.length }, [
        h('summary', { class: 'f-collapse-sum' }, [
          h('span', { class: 'f-collapse-title', text: ph.title }),
          h('span', { class: 'badge ' + (phDone === phRows.length ? 'ok' : 'warn'), text: `${phDone} / ${phRows.length}` }),
        ]),
      ]);
      const list = h('div', { class: 'prep-list' });
      for (const item of phRows) {
        const checked = !!checks[item.id];
        const cid = `prep-chk-${item.id}`;
        const cb = h('input', {
          type: 'checkbox', id: cid, class: 'prep-cb',
          onchange: () => {
            if (cb.checked) checks[item.id] = true;
            else delete checks[item.id];
            saveCheckMap('prep', slug, checks);
            redraw();
          },
        });
        cb.checked = checked;

        const relBadgeCls = checked ? 'ok' : (item.relState === 'past' ? 'warn' : (item.relState === 'due' || item.relState === 'soon' ? 'ok' : ''));
        const row = h('div', { class: 'prep-item' + (checked ? ' is-done' : '') }, [
          cb,
          h('div', { class: 'prep-main' }, [
            h('div', { class: 'prep-top' }, [
              h('span', { class: 'prep-tag', text: item.tag }),
              h('span', { class: 'prep-date', text: item.dateLabel }),
              item.relLabel && !checked ? h('span', { class: 'prep-rel ' + relBadgeCls, text: item.relLabel }) : null,
              h('span', { class: 'prep-out', text: '산출물: ' + item.output }),
            ]),
            h('label', { for: cid, class: 'prep-title', text: item.title }),
            item.desc ? h('div', { class: 'f-help', text: item.desc }) : null,
          ]),
          item.jump && onJump ? h('button', {
            type: 'button', class: 'mini jump-btn', text: item.jump.label,
            onclick: () => onJump(item.jump.path),
          }) : null,
        ]);
        list.appendChild(row);
      }
      det.appendChild(list);
      wrap.appendChild(det);
    }
  }

  redraw();
  return wrap;
}

// ---------------------------------------------------------------- 2. 구글 시트 연동 화면 내장 가이드 (docs/manual-google-sheet.md 기준)
export function validateExecEndpoint(raw) {
  const s = String(raw || '').trim();
  if (!s) return { ok: false, empty: true, level: 'muted', text: '아직 접수 주소가 입력되지 않았습니다. 아래 4단계에서 복사한 웹 앱 주소를 붙여 넣으세요.' };
  let u;
  try { u = new URL(s); } catch (e) {
    return { ok: false, level: 'bad', text: '올바른 웹 주소 형식이 아닙니다. Apps Script 배포 화면에서 복사한 전체 주소를 붙여 넣어 주세요.' };
  }
  if (u.protocol !== 'https:') {
    return { ok: false, level: 'bad', text: '보안 연결(https) 주소만 사용할 수 있습니다.' };
  }
  if (u.hostname === 'docs.google.com' || u.hostname === 'forms.gle') {
    return { ok: false, level: 'bad', text: '구글 시트나 구글폼 주소가 들어갔습니다. 시트 주소가 아니라 Apps Script에서 "새 배포 → 웹 앱"으로 받은 주소(/exec로 끝남)를 넣어야 합니다(외부 구글폼 링크는 "외부 신청서 링크" 칸에 넣으세요).' };
  }
  if (u.pathname.endsWith('/dev')) {
    return { ok: false, level: 'warn', text: '끝이 /dev 인 시험용 주소입니다. 본인 외의 참가자는 접속할 수 없으니 "새 배포"에서 끝이 /exec 로 끝나는 웹 앱 URL을 복사해 넣으세요.' };
  }
  if ((u.hostname === 'script.google.com' || u.hostname === 'script.googleusercontent.com') && u.pathname.endsWith('/exec')) {
    return { ok: true, level: 'ok', text: '✓ Apps Script 웹 앱 주소(/exec) 형식이 확인되었습니다. 오른쪽 미리보기 등록 탭에 입력 양식이 표시됩니다.' };
  }
  if (!u.pathname.endsWith('/exec')) {
    return { ok: false, level: 'warn', text: '보통 Apps Script 웹 앱 주소는 끝이 /exec 로 끝납니다. 복사한 주소를 다시 한 번 확인해 주세요.' };
  }
  return { ok: true, level: 'ok', text: '✓ 접수 주소가 입력되었습니다.' };
}

export function buildStarterRegistrationDefaults(data) {
  const d = data || {};
  const dates = d.dates || {};
  const progDays = (d.program || []).map((p) => p && p.date).filter((x) => ISO_RE.test(String(x || '')));
  let dayList = Array.from(new Set(progDays)).sort();
  if (!dayList.length && ISO_RE.test(String(dates.start || ''))) {
    const end = (dates.end && ISO_RE.test(dates.end) && dates.end >= dates.start) ? dates.end : dates.start;
    const sDt = parseIsoUtc(dates.start);
    const eDt = parseIsoUtc(end);
    const cnt = sDt && eDt ? Math.min(14, Math.max(1, Math.round((eDt.getTime() - sDt.getTime()) / 86400000) + 1)) : 1;
    dayList = [];
    for (let i = 0; i < cnt; i++) {
      const nxt = addDaysIso(dates.start, i);
      if (nxt) dayList.push(nxt.iso);
    }
  }
  const options = [];
  if (dayList.length <= 1) {
    options.push({ id: 'attend', label: { ko: '참석', en: 'Attend' }, note: { ko: '', en: '' }, days: dayList });
  } else {
    options.push({
      id: `all${dayList.length}`,
      label: { ko: `${dayList.length}일 전 일정 참석`, en: `All ${dayList.length} days` },
      note: { ko: '', en: '' },
      days: dayList.slice(),
    });
    dayList.forEach((iso, idx) => {
      const m = ISO_RE.exec(iso);
      const md = m ? `${Number(m[2])}월 ${Number(m[3])}일` : iso;
      options.push({
        id: `day${idx + 1}`,
        label: { ko: `${idx + 1}일차만 참석 (${md})`, en: `Day ${idx + 1} only (${iso})` },
        note: { ko: '', en: '' },
        days: [iso],
      });
    });
  }
  const privacy = {
    ko: '[초안 — 기관 개인정보 담당 부서 확인 후 확정하세요]\n수집 항목: 성명, 소속 기관, 이메일, 참석 구분(참석 일자)\n이용 목적: 사전등록 확인, 행사 운영 및 안내 연락, 참석 인원 집계, 행사 후 정산 증빙 업무\n보유·이용 기간: [기관 규정에 따라 기재 — 예: 행사 종료 및 정산 완료 후 지체 없이 파기]\n동의를 거부할 수 있으나 거부 시 사전등록이 제한됩니다. 참가자 명단 게시는 별도 선택 동의이며, 동의 시 성명과 소속만 홈페이지에 표시됩니다(이메일 비공개).',
    en: '[DRAFT — confirm with your institutional privacy office before publishing]\nItems collected: full name, affiliation, e-mail, attendance option\nPurpose: registration confirmation, event operations and notices, headcounts, and post-event settlement\nRetention period: [per institutional policy — e.g. deleted without delay after event settlement]\nListing on the public participant list is optional; if agreed, only name and affiliation are shown (e-mail is never shown).',
  };
  return { options, privacy };
}

export function renderSheetGuide({ getRoot, onChanged, makeScript, saveFile, onJump, toast }) {
  const data = getRoot() || {};
  const slug = data.slug || 'draft';
  let stepChecks = loadCheckMap('sheet-steps', slug);
  let lastCode = '';
  let lastMeta = '';

  const wrap = h('div', { class: 'box guide-box', id: 'sheet-guide' });

  function redraw() {
    wrap.innerHTML = '';
    const cur = getRoot() || {};
    const reg = cur.registration || {};
    const optCount = (reg.attendance_options || []).length;
    const hasPrivacy = !!tl(reg.privacy_notice).trim();

    const stepDefs = [
      { id: 's1', title: '1. 참석 구분·개인정보 안내문 확인 및 스크립트 코드 복사', body: '아래 버튼으로 접수 스크립트 코드를 만들어 복사합니다. 개인정보 보유 기간과 국외 저장 고지 문구는 기관 개인정보 담당 부서 기준을 확인하세요.' },
      { id: 's2', title: '2. 부서 공용 구글 시트 생성 후 Apps Script에 붙여넣기', body: '구글 드라이브 → 새로 만들기 → Google 스프레드시트 생성 → 상단 메뉴 "확장 프로그램 → Apps Script" 클릭 → 기존 코드 전체 삭제(Ctrl+A / Cmd+A 후 Delete) → 복사한 코드 붙여넣기 → 저장(Ctrl+S / Cmd+S).' },
      { id: 's3', title: '3. setup 함수 1회 실행 및 권한 허용 ("등록"·"집계" 탭 자동 생성)', body: 'Apps Script 상단 함수 목록에서 setup 선택 → "▶ 실행" 클릭 → 권한 검토 → "Google에서 확인하지 않은 앱" 화면이 뜨면 "고급 → (프로젝트 이름)(안전하지 않음)으로 이동 → 허용" 클릭 → 시트 하단에 "등록", "집계" 탭이 생겼는지 확인.' },
      { id: 's4', title: '4. 웹 앱으로 새 배포 후 웹 앱 URL(.../exec) 복사', body: '오른쪽 위 "배포 → 새 배포" → 톱니바퀴 아이콘에서 "웹 앱" 선택 → 다음 사용자로 실행: "나", 액세스 권한이 있는 사용자: "모든 사용자(Anyone)" → 배포 → 끝이 /exec 로 끝나는 웹 앱 URL 복사 (새 창에서 열었을 때 {"ok":true,...} 가 보이면 정상).' },
      { id: 's5', title: '5. 복사한 웹 앱 주소(.../exec)를 바로 아래 칸에 붙여넣기', body: '주소를 넣으면 오른쪽 홈페이지 미리보기의 등록 탭에 참가 신청 양식이 즉시 나타납니다.' },
      { id: 's6', title: '6. 홈페이지 공개 후 본인 이름으로 시험 등록 1회 및 시험 줄 삭제', body: '공개된 홈페이지에서 시험 등록을 제출해 구글 시트 "등록" 탭 기록과 "집계" 탭 인원수 반영을 확인한 뒤, 시트에서 시험 줄 번호를 우클릭해 행 삭제합니다.' },
    ];
    const doneSteps = stepDefs.filter((s) => !!stepChecks[s.id]).length;

    wrap.appendChild(h('div', { class: 'guide-head' }, [
      h('div', {}, [
        h('h3', { text: '구글 시트 자동 접수 연결 가이드 (외부 매뉴얼 없이 6단계 완료)' }),
        h('p', { class: 'f-help', text: '참가자가 홈페이지에서 신청하면 부서 구글 시트에 한 줄씩 자동 기록되고 공개 동의자 명단만 홈페이지에 표시됩니다(처음 1회 약 15~20분 소요).' }),
      ]),
      h('span', { class: 'guide-count', text: `진행 ${doneSteps} / ${stepDefs.length}` }),
    ]));

    wrap.appendChild(h('div', { class: 'guide-callout' }, [
      h('b', { text: '시작 전 인수인계·보안 기준: ' }),
      '담당자 개인 드라이브 단독 보관은 인사이동 시 권한 단절 위험이 큽니다. ',
      h('b', { text: '학과·기관 Google 공유 드라이브(Shared Drive)' }),
      '에 신청 폼(Google Forms)과 연결된 응답 시트(Google Sheets) 두 파일을 함께 두고 정·부 담당자 2인 이상에게 편집 권한을 부여하세요. 배포 직후 반드시 ',
      h('b', { text: '시크릿(사생활 보호) 창' }),
      '에서 신청 링크를 열어 외부 비로그인 참석자가 바로 열람·제출할 수 있는지 확인하세요.',
    ]));

    if (!optCount || !hasPrivacy) {
      wrap.appendChild(h('div', { class: 'msg warn check-item' }, [
        h('span', { class: 'check-txt', text: `현재 참석 구분(${optCount}개) 또는 개인정보 수집 안내문(${hasPrivacy ? '입력됨' : '미입력'})이 비어 있습니다. 초안을 자동 생성하거나 직접 입력한 뒤 코드를 만드세요.` }),
        h('div', { class: 'row' }, [
          h('button', {
            type: 'button', class: 'btn-sm', text: '일정에 맞춰 기본 초안 자동 채우기',
            onclick: () => {
              const starter = buildStarterRegistrationDefaults(cur);
              if (!cur.registration) cur.registration = {};
              if (!optCount) cur.registration.attendance_options = starter.options;
              if (!hasPrivacy) cur.registration.privacy_notice = starter.privacy;
              if (!Array.isArray(cur._todo)) cur._todo = [];
              const memo = '개인정보 수집·이용 안내문(privacy_notice) 초안의 보유 기간 등을 기관 담당 부서와 확인하세요.';
              if (!cur._todo.includes(memo)) cur._todo.push(memo);
              if (onChanged) onChanged(['registration'], { structure: true });
              toast('참석 구분과 개인정보 안내문 초안을 채웠습니다. 내용을 확인한 뒤 아래 코드 만들기 버튼을 누르세요.');
              redraw();
            },
          }),
          onJump ? h('button', { type: 'button', class: 'btn-sm ghost', text: '직접 입력칸으로 이동 →', onclick: () => onJump('registration.attendance_options') }) : null,
        ]),
      ]));
    }

    const codeArea = h('div', { class: 'guide-code-box' });
    const renderCodeArea = () => {
      codeArea.innerHTML = '';
      if (!lastCode) return;
      const ta = h('textarea', { class: 'code', rows: 8, readonly: true });
      ta.value = lastCode;
      codeArea.append(
        h('div', { class: 'f-help', text: lastMeta }),
        h('div', { class: 'row' }, [
          h('button', {
            type: 'button', class: 'btn-sm', text: '코드 전체 복사',
            onclick: async () => {
              try {
                await navigator.clipboard.writeText(lastCode);
                stepChecks.s1 = true;
                saveCheckMap('sheet-steps', slug, stepChecks);
                toast('접수 스크립트 코드를 복사했습니다. 구글 시트의 Apps Script 편집기에 붙여 넣으세요.');
                redraw();
              } catch (e) {
                ta.select();
                toast('자동 복사가 차단되어 코드를 선택해 두었습니다. Ctrl+C(Mac은 Cmd+C)를 누르세요.');
              }
            },
          }),
          h('button', {
            type: 'button', class: 'btn-sm ghost', text: '파일로 받기 (.gs)',
            onclick: () => saveFile(lastCode, `${cur.slug || 'site'}-registration-sheet.gs`, 'text/plain'),
          }),
        ]),
        h('details', { class: 'guide-sub-det' }, [
          h('summary', { text: '생성된 Apps Script 코드 눈으로 확인하기 (펼치기)' }),
          ta,
        ]),
      );
    };

    const genBtn = h('button', {
      type: 'button', class: 'btn', text: lastCode ? '접수 스크립트 다시 만들기 · 복사' : '1단계: 접수 스크립트 만들고 코드 복사',
      onclick: async () => {
        genBtn.disabled = true;
        try {
          const r = await makeScript();
          if (!r) return;
          lastCode = r.code;
          lastMeta = `생성 완료: 참석 구분 ${r.options}개 · 날짜 열 ${r.days.length}개 · 마감일 ${r.deadline || '미설정'}` + (r.options ? '' : ' (참석 구분이 비어 있습니다)');
          let copied = false;
          try { await navigator.clipboard.writeText(r.code); copied = true; } catch (e) { copied = false; }
          stepChecks.s1 = true;
          saveCheckMap('sheet-steps', slug, stepChecks);
          redraw();
          toast(copied ? '접수 스크립트를 만들고 클립보드에 바로 복사했습니다. 이제 2단계(구글 시트 Apps Script 붙여넣기)로 진행하세요.' : '접수 스크립트를 만들었습니다. 아래 "코드 전체 복사" 버튼을 눌러 복사하세요.');
        } catch (e) {
          toast('스크립트를 만들지 못했습니다: ' + e.message, 'bad');
        } finally {
          genBtn.disabled = false;
        }
      },
    });

    wrap.appendChild(h('div', { class: 'row' }, [genBtn]));
    renderCodeArea();
    wrap.appendChild(codeArea);

    const stepsList = h('div', { class: 'guide-steps' });
    for (const st of stepDefs) {
      const cid = `sheet-st-${st.id}`;
      const cb = h('input', {
        type: 'checkbox', id: cid, class: 'prep-cb',
        onchange: () => {
          if (cb.checked) stepChecks[st.id] = true;
          else delete stepChecks[st.id];
          saveCheckMap('sheet-steps', slug, stepChecks);
          redraw();
        },
      });
      cb.checked = !!stepChecks[st.id];
      const itemNode = h('div', { class: 'guide-step' + (cb.checked ? ' is-done' : '') }, [
        cb,
        h('div', { class: 'prep-main' }, [
          h('label', { for: cid, class: 'prep-title', text: st.title }),
          h('div', { class: 'f-help', text: st.body }),
        ]),
      ]);
      if (st.id === 's5') {
        const epStatus = h('div', { class: 'f-help' });
        const epInput = h('input', {
          type: 'url', class: 'f-input f-mono', spellcheck: 'false',
          value: (cur.registration && cur.registration.endpoint) || '',
          placeholder: 'Apps Script 웹 앱 URL 붙여넣기 (끝이 /exec 로 끝나는 주소)',
        });
        const syncEpStatus = () => {
          const v = validateExecEndpoint(epInput.value);
          epStatus.textContent = v.text;
          epStatus.className = 'f-help ep-status ' + v.level;
        };
        epInput.addEventListener('input', () => {
          setPath(cur, ['registration', 'endpoint'], epInput.value.trim());
          syncEpStatus();
          if (validateExecEndpoint(epInput.value).ok && !stepChecks.s5) {
            stepChecks.s5 = true;
            saveCheckMap('sheet-steps', slug, stepChecks);
          }
          if (onChanged) onChanged(['registration', 'endpoint']);
        });
        syncEpStatus();
        itemNode.querySelector('.prep-main').appendChild(h('div', { class: 'guide-inline-field', 'data-path': 'registration.endpoint' }, [epInput, epStatus]));
      }
      stepsList.appendChild(itemNode);
    }
    wrap.appendChild(stepsList);

    wrap.appendChild(h('details', { class: 'f-group f-collapse guide-trouble' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '접수 마감·취소 처리 요령 및 자주 막히는 증상 해결' }),
        h('span', { class: 'f-collapse-hint', text: '펼치기' }),
      ]),
      h('div', { class: 'f-collapse-body' }, [
        h('ul', { class: 'guide-ul' }, [
          h('li', {}, [h('b', { text: '"웹에 게시" 절대 금지: ' }), '구글 시트 메뉴의 "파일 → 공유 → 웹에 게시"를 켜면 이메일·소속 등 개인정보 전체가 인터넷에 공개됩니다. 절대 켜지 마세요(위 4단계 웹 앱은 공개 동의자의 이름·소속만 안전하게 내보냅니다).']),
          h('li', {}, [h('b', { text: '홈페이지 수정 없이 즉시 마감: ' }), '구글 시트 "집계" 탭의 B1 칸 값을 "자동"에서 "마감"으로 바꾸면 그 즉시 홈페이지 접수가 닫힙니다.']),
          h('li', {}, [h('b', { text: '취소·중복 정리: ' }), '"등록" 탭을 임의로 정렬하지 말고, 취소 요청 건은 오른쪽 "상태" 열에 "취소"라고 적으면 집계와 참가자 명단에서 자동 제외됩니다.']),
          h('li', {}, [h('b', { text: '참석 구분·마감일을 나중에 바꿨을 때: ' }), '위 버튼으로 스크립트를 다시 만들어 Apps Script에 덮어쓴 뒤 "배포 → 배포 관리 → 연필 아이콘(편집) → 버전: 새 버전 → 배포"를 눌러야 반영됩니다(웹 앱 주소는 그대로 유지됨).']),
          h('li', {}, [h('b', { text: '주소를 열었을 때 구글 로그인 창이 뜸: ' }), '4단계에서 액세스 권한이 "모든 사용자"가 아닌 "나만"이나 "조직 내"로 되어 있습니다. 배포 관리에서 "모든 사용자"로 고치고 새 버전으로 배포하세요.']),
          h('li', {}, [h('b', { text: '"서버에 연결하지 못했습니다" 오류: ' }), '① 주소 끝이 /exec 인지(/dev 시험 주소 아님) 확인, ② 브라우저 광고 차단 확장 프로그램 일시 해제 후 재시도하세요.']),
        ]),
      ]),
    ]));
  }

  redraw();
  return wrap;
}

// ---------------------------------------------------------------- 3. GitHub Pages 공개·수정 내장 가이드 (docs/manual-github-pages.md 기준)
export function renderDeployGuide({
  getRoot, onChanged, downloadZip, downloadHandover, downloadOriginal,
  getZipAudit, refreshZipAudit, toast,
}) {
  const data = getRoot() || {};
  const slug = data.slug || 'draft';
  let stepChecks = loadCheckMap('deploy-steps', slug);
  const wrap = h('div', { class: 'box guide-box', id: 'deploy-guide' });

  function redraw() {
    wrap.innerHTML = '';
    const cur = getRoot() || {};
    const curSlug = cur.slug || 'geometry-2027';
    const audit = getZipAudit ? getZipAudit() : null;

    const stepDefs = [
      { id: 'd1', title: '1. 내려받기 전 파일 목록 확인 후 게시용 ZIP 압축 풀기', body: '아래 실제 ZIP 포함 파일 목록을 먼저 확인한 뒤 게시용 ZIP을 받아 새 폴더에 압축을 풉니다. index.html, 공개 conference.json, .nojekyll, 필요한 assets 폴더가 있는지 눈으로 확인합니다(.zip 파일 자체나 바깥 폴더 통째로 올리면 첫 화면을 찾지 못합니다).' },
      { id: 'd2', title: `2. 행사용 GitHub 공개 저장소(${curSlug}) 새로 만들기`, body: '제작 도구 저장소(songh2/conference-site)와 별개로 이 행사용 새 저장소를 만듭니다. GitHub 로그인 → New repository → Owner(학회·학과 Organization 권장) → Repository name 입력 → 공개 승인 행사면 Public 선택 → Add README 켜기 → Create repository.' },
      { id: 'd3', title: '3. 압축 푼 폴더 안쪽 파일과 assets 폴더 끌어다 올리기', body: '행사용 저장소 Code 탭 → "Add file → Upload files" → 압축 푼 폴더 안의 index.html, 공개 conference.json, .nojekyll, assets 폴더를 한꺼번에 끌어다 놓기 → Commit changes (파일당 25 MiB · 한 번에 최대 100개 한도).' },
      { id: 'd4', title: '4. 저장소 Settings → Pages 에서 홈페이지 켜기', body: '행사 저장소 상단 Settings(개인 프로필 설정 아님) → 왼쪽 Pages → Source에서 "Deploy from a branch" → Branch에서 main 과 /(root) 선택 → Save 클릭.' },
      { id: 'd5', title: '5. Actions 배포 확인(최대 10분) 후 공개 주소 복사·새 창 열기', body: 'Actions 탭에서 Pages 배포 작업이 끝난 뒤 Settings → Pages → Visit site 주소를 확인합니다. 반영에는 최대 10분이 걸릴 수 있으니 반복 업로드 전에 배포 상태를 먼저 보세요. 확인한 주소를 아래 칸에 붙여 넣으면 포스터 안내 QR에 반영됩니다.' },
      { id: 'd6', title: '6. 내부 원본 별도 보관 및 로그아웃 창·휴대폰 점검', body: '내부 인수인계용 ZIP과 원본 JSON은 담당자 전용 폴더에 따로 보관하고(공개 저장소 업로드 절대 금지), 로그아웃 창과 휴대폰에서 실제 참가자 주소·신청서·QR을 각각 열어 확인합니다.' },
    ];
    const doneSteps = stepDefs.filter((s) => !!stepChecks[s.id]).length;

    wrap.appendChild(h('div', { class: 'guide-head' }, [
      h('div', {}, [
        h('h3', { text: 'GitHub Pages 게시 및 운영 안내 (브라우저 업로드 · 토큰 불필요)' }),
        h('p', { class: 'f-help', text: '이 도구는 GitHub 비밀번호나 개인 액세스 토큰을 절대 입력받지 않습니다. 내려받은 게시용 파일만 행사용 저장소에 직접 올립니다.' }),
      ]),
      h('div', { class: 'row', style: 'margin:0' }, [
        h('a', {
          class: 'btn-sm ghost',
          href: 'docs/manual-github-pages.html',
          target: '_blank',
          rel: 'noopener',
          text: '운영 매뉴얼 전문 열기 ↗',
        }),
        h('span', { class: 'guide-count', text: `진행 ${doneSteps} / ${stepDefs.length}` }),
      ]),
    ]));

    // 내려받기 전 배포용·내부용 구분 및 실제 게시용 ZIP 파일 목록 표시 (5.7절)
    const sepBox = h('div', { class: 'guide-callout', style: 'border:1px solid var(--line);background:#fff' }, [
      h('div', { style: 'font-weight:700;margin-bottom:6px', text: '내려받는 세 종류의 파일 구분 — 파일 이름만으로 안전을 확정하지 마세요' }),
      h('ul', { class: 'guide-ul', style: 'margin:0 0 10px' }, [
        h('li', {}, [h('b', { text: '홈페이지 게시용 ZIP (*-public-homepage.zip): ' }), '공개 저장소에 올리는 유일한 묶음입니다. 이메일 난독화·내부 메모 제거·허용된 assets 파일만 포함됩니다.']),
        h('li', {}, [h('b', { text: '내부 인수인계용 패키지 (*-INTERNAL-HANDOVER-DO-NOT-PUBLISH.zip): ' }), '내부 보관 전용입니다. 원본 JSON, 권리 대장(ASSET_RIGHTS.json), HANDOVER.md, 미동의/보관 자산이 들어 있으므로 절대 공개 저장소에 올리지 마세요.']),
        h('li', {}, [h('b', { text: '수정용 원본 저장 (*-internal-conference.json): ' }), '내부 보관 전용입니다. 파일명이 conference.json 이어도 평문 연락처·내부 메모가 들어 있으니 게시용 ZIP 안의 공개 conference.json 과 반드시 구분하세요.']),
      ]),
    ]);

    const auditWrap = h('div', { class: 'zip-preview-box' });
    if (audit && Array.isArray(audit.files)) {
      auditWrap.appendChild(h('div', { class: 'msg ' + (audit.ok ? 'ok-box' : 'bad'), style: 'margin:6px 0' }, [
        h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [
          h('b', { text: audit.ok ? `게시용 ZIP 실제 포함 예정 파일 ${audit.file_count}개 (${(audit.total_bytes / 1024).toFixed(1)} KB)` : `게시용 ZIP 점검 보류 (${(audit.errors || []).length}건)` }),
          refreshZipAudit ? h('button', { type: 'button', class: 'mini', text: '파일 목록 새로고침', onclick: refreshZipAudit }) : null,
        ]),
        ...(audit.errors || []).map((err) => h('div', { style: 'margin-top:4px;font-weight:600', text: '• ' + err })),
        h('ul', { class: 'zip-file-list' }, audit.files.map((f) => h('li', {}, [
          h('code', { text: f.path }),
          h('span', { class: 'muted', text: ` ${(f.bytes / 1024).toFixed(1)} KB` }),
        ]))),
      ]));
    } else {
      auditWrap.appendChild(h('div', { class: 'row', style: 'margin:6px 0 0' }, [
        h('span', { class: 'f-help', style: 'margin:0', text: '필수 항목을 채우면 내려받기 전에 실제 ZIP 포함 파일 목록과 크기가 여기에 표시됩니다.' }),
        refreshZipAudit ? h('button', { type: 'button', class: 'mini', text: '실제 ZIP 포함 파일 미리 확인', onclick: refreshZipAudit }) : null,
      ]));
    }
    sepBox.appendChild(auditWrap);
    wrap.appendChild(sepBox);

    const stepsList = h('div', { class: 'guide-steps' });
    for (const st of stepDefs) {
      const cid = `dep-st-${st.id}`;
      const cb = h('input', {
        type: 'checkbox', id: cid, class: 'prep-cb',
        onchange: () => {
          if (cb.checked) stepChecks[st.id] = true;
          else delete stepChecks[st.id];
          saveCheckMap('deploy-steps', slug, stepChecks);
          redraw();
        },
      });
      cb.checked = !!stepChecks[st.id];
      const mainCol = h('div', { class: 'prep-main' }, [
        h('label', { for: cid, class: 'prep-title', text: st.title }),
        h('div', { class: 'f-help', text: st.body }),
      ]);

      if (st.id === 'd1' && downloadZip) {
        mainCol.appendChild(h('div', { class: 'row' }, [
          h('button', { type: 'button', class: 'btn-sm', text: '홈페이지 게시용 ZIP 받기', onclick: downloadZip }),
        ]));
      }
      if (st.id === 'd2') {
        mainCol.appendChild(h('div', { class: 'row' }, [
          h('code', { text: curSlug }),
          h('button', {
            type: 'button', class: 'mini', text: '저장소 이름 복사',
            onclick: async () => {
              try { await navigator.clipboard.writeText(curSlug); toast(`저장소 이름(${curSlug})을 복사했습니다.`); }
              catch (e) { toast('직접 선택해 복사해 주세요.'); }
            },
          }),
        ]));
      }
      if (st.id === 'd5') {
        const siteInput = h('input', {
          type: 'url', class: 'f-input f-mono', spellcheck: 'false',
          value: cur.site_url || '',
          placeholder: `공개된 홈페이지 주소 붙여넣기 (예: .../${curSlug}/)`,
        });
        const openBtn = h('button', {
          type: 'button', class: 'btn-sm ghost', text: '새 창에서 열기 ↗',
          disabled: !/^https?:\/\//i.test(String(cur.site_url || '').trim()) ? true : null,
          onclick: () => {
            const u = String(siteInput.value || '').trim();
            if (!/^https?:\/\//i.test(u)) return toast('먼저 http:// 또는 https:// 로 시작하는 공개 주소를 입력해 주세요.', 'bad');
            window.open(u, '_blank', 'noopener');
          },
        });
        const copyBtn = h('button', {
          type: 'button', class: 'btn-sm ghost', text: '주소 복사',
          onclick: async () => {
            const u = String(siteInput.value || '').trim();
            if (!u) return toast('복사할 공개 홈페이지 주소가 아직 비어 있습니다.', 'bad');
            try { await navigator.clipboard.writeText(u); toast('공개 홈페이지 주소를 복사했습니다.'); }
            catch (e) { siteInput.select(); toast('주소를 선택해 두었습니다. Ctrl+C(Mac은 Cmd+C)로 복사하세요.'); }
          },
        });
        siteInput.addEventListener('input', () => {
          const val = siteInput.value.trim();
          setPath(cur, ['site_url'], val);
          openBtn.disabled = !/^https?:\/\//i.test(val);
          if (val && !stepChecks.d5) {
            stepChecks.d5 = true;
            saveCheckMap('deploy-steps', slug, stepChecks);
          }
          if (onChanged) onChanged(['site_url']);
        });
        mainCol.appendChild(h('div', { class: 'guide-inline-field', 'data-path': 'site_url' }, [
          siteInput,
          h('div', { class: 'row', style: 'margin-top:8px' }, [copyBtn, openBtn]),
        ]));
      }
      if (st.id === 'd6') {
        mainCol.appendChild(h('div', { class: 'row' }, [
          downloadHandover ? h('button', { type: 'button', class: 'btn-sm ghost', text: '내부 인수인계용 패키지(ZIP) 받기', onclick: downloadHandover }) : null,
          downloadOriginal ? h('button', { type: 'button', class: 'btn-sm ghost', text: '원본 JSON만 저장', onclick: downloadOriginal }) : null,
        ].filter(Boolean)));
      }

      stepsList.appendChild(h('div', { class: 'guide-step' + (cb.checked ? ' is-done' : '') }, [cb, mainCol]));
    }
    wrap.appendChild(stepsList);

    wrap.appendChild(h('details', { class: 'f-group f-collapse guide-trouble' }, [
      h('summary', { class: 'f-collapse-sum' }, [
        h('span', { class: 'f-collapse-title', text: '내용 수정 · 두 사람 검토(PR) · 404 및 잘못 올린 파일 복구 요약' }),
        h('span', { class: 'f-collapse-hint', text: '펼치기' }),
      ]),
      h('div', { class: 'f-collapse-body' }, [
        h('ul', { class: 'guide-ul' }, [
          h('li', {}, [h('b', { text: '나중에 강의실·일정을 고칠 때: ' }), '직전 공개본(Code → Download ZIP)을 먼저 백업한 뒤, 내부 인수인계 ZIP을 불러와 수정하고 새 게시용 ZIP을 받아 같은 저장소에 덮어 올립니다. 새 ZIP에서 빠진 옛 파일은 GitHub에서 직접 Delete file 로 삭제해야 남지 않습니다.']),
          h('li', {}, [h('b', { text: '학회 조직(Organization) 소유자 2인 이상 원칙: ' }), '개인 비밀번호를 돌려 쓰지 말고 학회 Organization에 주 담당·대체 담당 2인 이상을 등록하세요. 매년 새 저장소를 만들어 작년 포스터 QR이 바뀌지 않게 합니다.']),
          h('li', {}, [h('b', { text: '게시 반영 시간 및 404 점검: ' }), 'Pages 설정 저장 후 실제 반영에는 최대 10분이 걸릴 수 있습니다. 10분 뒤에도 404가 뜨면 ① 최상위에 index.html(소문자)이 있는지, ② Settings → Pages가 main / /(root)인지, ③ Actions 탭에 실패 표시가 없는지 확인하세요.']),
          h('li', {}, [h('b', { text: '내부 원본·비공개 사진을 잘못 올렸을 때: ' }), '즉시 Settings → Pages에서 Unpublish site로 게시를 내리고 관리자에게 알린 뒤 운영 매뉴얼 11장(민감정보 이력 제거 및 키 폐기) 절차를 따르세요.']),
        ]),
        h('div', { class: 'row' }, [
          h('a', { class: 'btn-sm ghost', href: 'docs/manual-github-pages.html', target: '_blank', rel: 'noopener', text: '1~12장 전체 운영 매뉴얼 · 운영대장 · 확인표 보기 ↗' }),
        ]),
      ]),
    ]));
  }

  if (refreshZipAudit && !(getZipAudit && getZipAudit())) {
    setTimeout(() => refreshZipAudit(true), 0);
  }
  redraw();
  return wrap;
}
