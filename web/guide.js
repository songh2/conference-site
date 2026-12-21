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
          /* §7.1: 주소 입력만으로 게시 완료(d5) 자동 처리 금지 */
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


// ---------------------------------------------------------------- 4. 제작 5 — 참가 신청과 Google 연동 (§4 제작 5)
const HTTPS_PROTO = 'https' + '://';

export function validateFormsResponderUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) {
    return { ok: false, empty: true, level: 'muted', text: '참가자에게 보여 줄 신청서 응답자 링크를 붙여 넣어 주세요.' };
  }
  let u;
  try {
    u = new URL(s);
  } catch (e) {
    return { ok: false, level: 'bad', text: '올바른 웹 주소(https://...) 형식이 아닙니다.' };
  }
  if (u.protocol !== 'https:') {
    return { ok: false, level: 'bad', text: '참가 신청 링크는 https:// 보안 주소여야 합니다.' };
  }
  const low = s.toLowerCase();
  if (low.includes('docs.google.com/spreadsheets')) {
    return {
      ok: false,
      isSpreadsheet: true,
      level: 'bad',
      text: '입력하신 주소는 Google Sheets(응답 스프레드시트) 주소입니다! 시트 주소를 신청 버튼에 넣으면 참가자 개인정보가 노출될 수 있으므로 차단했습니다. 설문지의 [응답자 링크 복사] 주소를 넣어 주세요(시트 주소는 아래 담당자 전용 칸에만 보관하세요).',
    };
  }
  if ((low.includes('docs.google.com/forms') && /\/(?:edit|responses)(?:[/?#]|$)/.test(low)) || (low.includes('docs.google.com/') && low.includes('/edit'))) {
    return {
      ok: false,
      isEditLink: true,
      level: 'bad',
      text: '입력하신 주소는 담당자 편집용(/edit) 링크입니다! 외부 참가자는 열 수 없거나 설문이 훼손될 수 있습니다. Google Forms 우측 상단 게시/링크 아이콘의 [응답자 링크 복사]로 얻은 주소(forms.gle/... 또는 .../viewform)를 넣어 주세요.',
    };
  }
  if ((u.hostname === 'script.google.com' || u.hostname === 'script.googleusercontent.com') && u.pathname.endsWith('/exec')) {
    return {
      ok: false,
      isAppsScript: true,
      level: 'bad',
      text: '이 주소는 Apps Script 웹 앱 실행 주소(/exec)입니다. 외부 설문 링크 칸이 아니라 [나. 홈페이지에서 직접 신청] 방식의 접수 주소 칸에 넣어야 합니다.',
    };
  }
  if (u.hostname === 'forms.gle' || (low.includes('docs.google.com/forms') && low.includes('viewform'))) {
    return { ok: true, isGoogleForms: true, level: 'ok', text: '✓ Google Forms 참가자 응답용 링크(viewform / forms.gle)가 확인되었습니다. 오른쪽 미리보기의 [참가 신청] 버튼에 즉시 반영되었습니다.' };
  }
  return { ok: true, isExternalUrl: true, level: 'ok', text: '✓ 외부 참가 신청 웹 주소가 연결되었습니다. 오른쪽 미리보기의 [참가 신청] 버튼을 확인해 주세요.' };
}

const d1SetupUiState = {
  busy: false,
  feedback: '',
  feedbackKind: 'ok',
};

function buildDefaultD1Config(data, prevD1 = null) {
  const base = (prevD1 && typeof prevD1 === 'object') ? prevD1 : {};
  const progDays = [];
  for (const day of ((data && data.program) || [])) {
    if (day && day.date && !progDays.includes(String(day.date).trim())) {
      progDays.push(String(day.date).trim());
    }
  }
  const st = data && data.dates && String(data.dates.start || '').trim();
  const en = data && data.dates && String(data.dates.end || '').trim();
  if (!progDays.length && st) {
    progDays.push(st);
    if (en && en !== st) progDays.push(en);
  }
  let defaultAtt = Array.isArray(base.attendance_options) && base.attendance_options.length ? base.attendance_options : null;
  if (!defaultAtt) {
    if (progDays.length <= 1) {
      defaultAtt = [{ id: 'attend-all', label: { ko: '행사 참석', en: 'Attend Event' }, days: progDays }];
    } else {
      defaultAtt = [
        { id: 'all-days', label: { ko: `전 일정 참석 (${progDays.length}일)`, en: `All Days (${progDays.length} days)` }, days: progDays.slice() },
        ...progDays.map((dt, idx) => ({
          id: `day-${idx + 1}`,
          label: { ko: `${idx + 1}일차만 참석 (${dt})`, en: `Day ${idx + 1} Only (${dt})` },
          days: [dt],
        })),
      ];
    }
  }
  const defaultBq = Array.isArray(base.banquet_options) && base.banquet_options.length ? base.banquet_options : [
    { id: 'banquet-yes', attending: true, label: { ko: '뱅큇(공식 만찬) 참석', en: 'Attend Official Banquet' } },
    { id: 'banquet-no', attending: false, label: { ko: '뱅큇(공식 만찬) 불참', en: 'Will Not Attend Banquet' } },
  ];
  return {
    enabled: true,
    api_base: String(base.api_base || '').trim().replace(/\/+$/, ''),
    capacity: Math.max(0, Number(base.capacity || 0)),
    banquet_enabled: base.banquet_enabled !== false,
    dietary_enabled: base.dietary_enabled !== false,
    role_enabled: base.role_enabled !== false,
    phone_enabled: Boolean(base.phone_enabled),
    memo_enabled: Boolean(base.memo_enabled),
    public_roster_enabled: base.public_roster_enabled !== false,
    attendance_options: defaultAtt,
    banquet_options: defaultBq,
  };
}

export function inferRegistrationMode(regObj) {
  const reg = regObj || {};
  if (reg._selected_mode && ['d1', 'forms', 'builtin', 'none'].includes(reg._selected_mode)) {
    return reg._selected_mode;
  }
  if (reg.d1 && reg.d1.enabled) return 'd1';
  if (reg.status === 'not_required' || reg.status === 'soon' || reg.status === 'closed') {
    if (!reg.form_url && !reg.endpoint) return 'none';
  }
  if (reg.endpoint && !reg.form_url) return 'builtin';
  if (reg.form_url) return 'forms';
  return 'd1';
}

export function switchRegistrationModeCleanly(data, nextMode) {
  if (!data.registration || typeof data.registration !== 'object') {
    data.registration = { status: 'auto', deadline: '', fee: { ko: '', en: '' }, note: { ko: '', en: '' }, form_url: '', endpoint: '' };
  }
  const reg = data.registration;
  if (!reg._saved_modes || typeof reg._saved_modes !== 'object') {
    reg._saved_modes = {};
  }
  if (reg.form_url) reg._saved_modes.form_url = reg.form_url;
  if (reg.endpoint) reg._saved_modes.endpoint = reg.endpoint;
  if (reg.d1 && typeof reg.d1 === 'object') reg._saved_modes.d1 = JSON.parse(JSON.stringify(reg.d1));
  if (reg.status) reg._saved_modes.last_status = reg.status;

  reg._selected_mode = nextMode;
  if (nextMode === 'd1') {
    reg.form_url = '';
    reg.endpoint = '';
    reg.embed = false;
    reg.d1 = buildDefaultD1Config(data, reg.d1 || reg._saved_modes.d1);
    reg.d1.enabled = true;
    if (['not_required', 'soon', 'closed'].includes(reg.status)) reg.status = 'open';
  } else if (nextMode === 'forms') {
    reg.endpoint = '';
    if (reg.d1) reg.d1.enabled = false;
    if (!reg.form_url && reg._saved_modes.form_url) reg.form_url = reg._saved_modes.form_url;
    if (['not_required', 'soon', 'closed'].includes(reg.status)) reg.status = 'open';
  } else if (nextMode === 'builtin') {
    reg.form_url = '';
    reg.embed = false;
    if (reg.d1) reg.d1.enabled = false;
    if (!reg.endpoint && reg._saved_modes.endpoint) reg.endpoint = reg._saved_modes.endpoint;
    if (['not_required', 'soon', 'closed'].includes(reg.status)) reg.status = 'open';
  } else if (nextMode === 'none') {
    reg.form_url = '';
    reg.endpoint = '';
    reg.embed = false;
    if (reg.d1) reg.d1.enabled = false;
    if (!['not_required', 'soon', 'closed'].includes(reg.status)) {
      reg.status = 'not_required';
    }
  }
}

export function renderRegistrationStep5Panel({ getRoot, onChanged, makeScript, saveFile, onJump, toast, rerender }) {
  const wrap = h('section', { class: 'reg-step5-panel', id: 'reg-step5-panel', 'aria-label': '제작 5. 참가 신청과 Google 연동' });
  const data = getRoot() || {};
  if (!data.registration || typeof data.registration !== 'object') {
    data.registration = { status: 'auto', deadline: '', fee: { ko: '', en: '' }, note: { ko: '', en: '' }, form_url: '', endpoint: '' };
  }
  const reg = data.registration;
  const activeMode = inferRegistrationMode(reg);
  const eventTitle = tl(data.title).split('\n')[0].trim() || '학술행사';

  const commitRegChange = (path = 'registration') => {
    if (typeof onChanged === 'function') onChanged(path);
    if (typeof rerender === 'function') rerender();
  };

  wrap.appendChild(h('div', { style: 'margin-bottom:12px' }, [
    h('h3', { class: 'wiz-question-heading', text: '참가 신청을 받으시나요?' }),
    h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '받지 않으면 바로 완료로 처리되며, 신청을 받으면 초보자 추천 방식(Google Forms) 또는 홈페이지 내장 신청서 중 하나만 활성화합니다.' }),
  ]));

  if (activeMode === 'd1' && (!reg.d1 || !reg.d1.enabled)) {
    reg.d1 = buildDefaultD1Config(data, reg.d1);
    if (typeof onChanged === 'function') onChanged('registration.d1');
  }

  // 4가지 방식 선택 카드 (가. 자체 내장 신청·관리(Google 불필요) / 나. Google Forms / 다. Google Sheets Apps Script / 라. 신청 없음)
  const modeCards = [
    ['d1', '가. 홈페이지 자체 신청 · 뱅큇 조사 · 내장 관리자 (초보자 추천 · Google 불필요)', '구글 폼·시트 없이 홈페이지 안에서 바로 신청·만찬 조사를 받고 학회별 비밀번호로 마감·엑셀·파기까지 관리합니다.'],
    ['forms', '나. Google Forms 설문 링크 + Sheets 관리', '기존 Google 설문지의 참가자 응답 링크(viewform / forms.gle)를 연결합니다.'],
    ['builtin', '다. 홈페이지 내장 신청서 + Google Sheets (Apps Script)', 'Google Apps Script 웹 앱(/exec)을 배포해 구글 시트로 직접 저장합니다.'],
    ['none', '라. 신청 없음 · 준비 중 · 마감', '별도 신청을 받지 않거나 추후 오픈·마감 상태만 안내합니다.'],
  ];

  wrap.appendChild(h('div', { class: 'reg-mode-grid', role: 'tablist', 'aria-label': '참가 신청 방식 선택' },
    modeCards.map(([mid, mtitle, mdesc]) => {
      const on = activeMode === mid;
      return h('button', {
        type: 'button',
        role: 'tab',
        id: `btn-reg-mode-${mid}`,
        'data-reg-mode': mid,
        class: 'reedit-sec-card' + (on ? ' is-active' : ''),
        'aria-selected': on ? 'true' : 'false',
        onclick: () => {
          switchRegistrationModeCleanly(data, mid);
          commitRegChange('registration');
        },
      }, [
        h('b', { text: mtitle }),
        h('span', { text: mdesc }),
      ]);
    })
  ));

  // 공통 마감일·등록비·안내 문구 편집기 (신청을 받거나 준비 중/마감일 때 표시)
  const renderCommonRegMetaFields = () => {
    const deadlineIn = h('input', {
      type: 'date',
      class: 'f-input',
      id: 'reg5-deadline-input',
      value: reg.deadline || '',
      onchange: (ev) => { reg.deadline = ev.target.value; commitRegChange('registration.deadline'); },
    });
    const feeKoIn = h('input', {
      type: 'text',
      class: 'f-input',
      id: 'reg5-fee-ko-input',
      value: (reg.fee && reg.fee.ko) || '',
      placeholder: '예: 무료 (중식 제공)',
      oninput: (ev) => {
        if (!reg.fee || typeof reg.fee !== 'object') reg.fee = { ko: '', en: '' };
        reg.fee.ko = ev.target.value;
        if (typeof onChanged === 'function') onChanged('registration.fee');
      },
    });
    const noteKoIn = h('textarea', {
      class: 'f-input',
      id: 'reg5-note-ko-input',
      rows: 2,
      placeholder: '예: 좌석 및 다과 준비를 위해 사전 신청을 부탁드립니다.',
      oninput: (ev) => {
        if (!reg.note || typeof reg.note !== 'object') reg.note = { ko: '', en: '' };
        reg.note.ko = ev.target.value;
        if (typeof onChanged === 'function') onChanged('registration.note');
      },
    });
    noteKoIn.value = (reg.note && reg.note.ko) || '';

    return h('div', { class: 'box', style: 'margin-top:12px' }, [
      h('b', { style: 'font-size:14px', text: '마감일 · 참가비 · 안내 문구 (선택)' }),
      h('div', { class: 'grid2', style: 'margin-top:8px;gap:10px' }, [
        h('label', { class: 'f-label' }, ['신청 마감일', deadlineIn]),
        h('label', { class: 'f-label' }, ['참가비 안내 (한글)', feeKoIn]),
      ]),
      h('label', { class: 'f-label', style: 'margin-top:8px' }, ['신청 안내 문구', noteKoIn]),
    ]);
  };

  // =========================================================================
  // 가. 구글 폼·시트 없는 학회 홈페이지 자체 참가 신청 · 뱅큇 조사 · 내장 관리자 (Cloudflare Workers + D1)
  // =========================================================================
  if (activeMode === 'd1') {
    const d1 = reg.d1 || (reg.d1 = buildDefaultD1Config(data));
    const curSlug = String(data.slug || 'snu-conf-2027').trim();
    const isLocalHost = typeof window !== 'undefined' && /^(127\.0\.0\.1|localhost|studio\.localtest)$/i.test(window.location.hostname || '');

    const makeToggleRow = (id, checked, labelTxt, onToggle) => h('label', { class: 'readiness-check-row', for: id }, [
      h('input', {
        type: 'checkbox',
        id,
        checked: checked ? 'checked' : null,
        onchange: (ev) => {
          onToggle(Boolean(ev.target.checked));
          commitRegChange('registration.d1');
        },
      }),
      h('span', { text: labelTxt }),
    ]);

    const capInput = h('input', {
      type: 'number',
      min: '0',
      class: 'f-input',
      id: 'reg5-d1-capacity-input',
      value: String(d1.capacity || 0),
      onchange: (ev) => {
        d1.capacity = Math.max(0, parseInt(ev.target.value, 10) || 0);
        commitRegChange('registration.d1');
      },
    });

    const bqListWrap = h('div', { style: 'display:grid;gap:6px;margin-top:8px' });
    (d1.banquet_options || []).forEach((bo, idx) => {
      const koIn = h('input', {
        type: 'text',
        class: 'f-input',
        value: (bo.label && bo.label.ko) || '',
        placeholder: '한글 선택지 (예: 공식 만찬 참석)',
        onchange: (ev) => {
          if (!bo.label) bo.label = { ko: '', en: '' };
          bo.label.ko = ev.target.value.trim() || `선택지 ${idx + 1}`;
          bo.attending = !/불참|없음|안 함/i.test(bo.label.ko);
          commitRegChange('registration.d1');
        },
      });
      const enIn = h('input', {
        type: 'text',
        class: 'f-input',
        value: (bo.label && bo.label.en) || '',
        placeholder: 'English label (e.g. Attend Official Banquet)',
        onchange: (ev) => {
          if (!bo.label) bo.label = { ko: '', en: '' };
          bo.label.en = ev.target.value.trim() || bo.label.ko;
          commitRegChange('registration.d1');
        },
      });
      bqListWrap.appendChild(h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:nowrap;margin:0' }, [
        koIn,
        enIn,
        (d1.banquet_options.length > 2) ? h('button', {
          type: 'button',
          class: 'mini ghost',
          text: '삭제',
          onclick: () => {
            d1.banquet_options.splice(idx, 1);
            commitRegChange('registration.d1');
          },
        }) : null,
      ]));
    });

    const apiBaseIn = h('input', {
      type: 'url',
      class: 'f-input',
      id: 'reg5-d1-api-base',
      value: d1.api_base || '',
      placeholder: `${HTTPS_PROTO}conference-site-registration.<기관계정>.workers.dev`,
      onchange: (ev) => {
        d1.api_base = ev.target.value.trim().replace(/\/+$/, '');
        commitRegChange('registration.d1');
      },
    });

    const adminPwIn = h('input', {
      type: 'password',
      class: 'f-input',
      id: 'reg5-d1-admin-pw',
      autocomplete: 'new-password',
      spellcheck: 'false',
      placeholder: `'${curSlug}' 학회 전용 관리자 비밀번호 (8자 이상 · 파일에 저장되지 않음)`,
    });

    const handleInitD1EventSpace = async () => {
      const targetApi = (apiBaseIn.value || d1.api_base || '').trim().replace(/\/+$/, '');
      const rawPw = String(adminPwIn.value || '').trim();
      adminPwIn.value = ''; // 전송 즉시 입력칸에서 비움 (비밀번호 무저장 원칙)

      if (!targetApi) {
        toast('먼저 접수 서버 주소(Cloudflare Worker URL)를 입력하거나 [내 PC 로컬 시험 서버 연결]을 눌러 주세요.', 'bad');
        return;
      }
      if (rawPw.length < 8) {
        toast('학회 전용 관리자 비밀번호를 8자 이상으로 입력해 주세요.', 'bad');
        return;
      }
      d1.api_base = targetApi;
      d1SetupUiState.busy = true;
      if (typeof rerender === 'function') rerender();

      try {
        const res = await fetch(`${targetApi}/api/events/${encodeURIComponent(curSlug)}/init`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            admin_password: rawPw,
            title_ko: (data.title && data.title.ko) || curSlug,
            title_en: (data.title && data.title.en) || '',
            capacity: Number(d1.capacity || 0),
            deadline_iso: reg.deadline || '',
            config: {
              banquet_enabled: d1.banquet_enabled !== false,
              dietary_enabled: d1.dietary_enabled !== false,
              public_roster_enabled: d1.public_roster_enabled !== false,
              attendance_options: d1.attendance_options || [],
              banquet_options: d1.banquet_options || [],
            },
          }),
        });
        const j = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        if (!res.ok || !j.ok) {
          throw new Error(j.error || `학회 공간 개설 실패 (${res.status})`);
        }
        d1SetupUiState.feedback = `✓ ${j.message_ko || `'${curSlug}' 학회 전용 접수·관리 공간 준비 완료`} — 오른쪽 미리보기 홈페이지 하단 [담당자 관리]에서 방금 정한 비밀번호로 로그인해 보세요.`;
        d1SetupUiState.feedbackKind = 'ok';
        toast(d1SetupUiState.feedback);
        commitRegChange('registration.d1');
      } catch (err) {
        d1SetupUiState.feedback = `오류: ${err.message}`;
        d1SetupUiState.feedbackKind = 'bad';
        toast(err.message, 'bad');
      } finally {
        d1SetupUiState.busy = false;
        if (typeof rerender === 'function') rerender();
      }
    };

    wrap.appendChild(h('div', { class: 'box', id: 'reg5-d1-builtin-box', style: 'margin-top:12px' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px' }, [
        h('div', {}, [
          h('h4', { style: 'margin:0;font-size:15.5px', text: '가. 학회 홈페이지 자체 신청 · 뱅큇 조사 · 내장 관리자' }),
          h('p', { class: 'f-help', style: 'margin:3px 0 0', text: `구글 폼·시트 없이 홈페이지 안에서 신청을 받고, '${curSlug}' 학회 전용 비밀번호로 명단·만찬 집계·마감·엑셀(.xlsx)·개인정보 파기까지 직접 관리합니다.` }),
        ]),
        h('span', {
          class: 'badge ' + (d1.api_base ? 'ok' : 'warn'),
          id: 'reg5-d1-conn-badge',
          text: d1.api_base ? '접수 서버 주소 입력됨' : '미리보기 체험 모드 (서버 연결 전)',
        }),
      ]),

      // 1단계: 조사 항목 & 뱅큇 옵션
      h('div', { class: 'box', style: 'background:#f8fafc;margin-top:10px' }, [
        h('b', { style: 'font-size:14px', text: '1. 신청 항목 및 뱅큇(만찬) 조사 설정 (오른쪽 미리보기에 즉시 반영)' }),
        h('div', { style: 'display:grid;gap:6px;margin-top:8px' }, [
          makeToggleRow('reg5-d1-banquet-chk', d1.banquet_enabled !== false, '뱅큇(만찬) 참석 여부 조사 포함', (v) => { d1.banquet_enabled = v; }),
          d1.banquet_enabled !== false ? makeToggleRow('reg5-d1-dietary-chk', d1.dietary_enabled !== false, '식사 제한 · 알레르기 메모 받기 (채식 · 할랄 · 알레르기 등 식당 전달용)', (v) => { d1.dietary_enabled = v; }) : null,
          makeToggleRow('reg5-d1-role-chk', d1.role_enabled !== false, '직위 · 구분 선택 받기 (교수 / 연구원 / 대학원생 / 학부생 등)', (v) => { d1.role_enabled = v; }),
          makeToggleRow('reg5-d1-phone-chk', Boolean(d1.phone_enabled), '연락처(전화번호) 추가 수집 (꼭 필요한 행사만 켜세요)', (v) => { d1.phone_enabled = v; }),
          makeToggleRow('reg5-d1-roster-chk', d1.public_roster_enabled !== false, '공개 동의자의 참가자 명단(성명·소속만, 이메일 비공개) 홈페이지 자동 표시', (v) => { d1.public_roster_enabled = v; }),
        ]),

        d1.banquet_enabled !== false ? h('div', { style: 'margin-top:12px;padding-top:10px;border-top:1px solid #e2e8f0' }, [
          h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin:0' }, [
            h('b', { style: 'font-size:13px', text: '뱅큇(만찬) 선택지 문구' }),
            h('div', { class: 'row', style: 'gap:6px;margin:0;flex-wrap:wrap' }, [
              h('button', {
                type: 'button',
                class: 'mini ghost',
                text: '기본(참석/불참)',
                onclick: () => {
                  d1.banquet_options = [
                    { id: 'banquet-yes', attending: true, label: { ko: '뱅큇(공식 만찬) 참석', en: 'Attend Official Banquet' } },
                    { id: 'banquet-no', attending: false, label: { ko: '뱅큇(공식 만찬) 불참', en: 'Will Not Attend Banquet' } },
                  ];
                  commitRegChange('registration.d1');
                },
              }),
              h('button', {
                type: 'button',
                class: 'mini ghost',
                text: '리셉션+만찬 분리형',
                onclick: () => {
                  d1.banquet_options = [
                    { id: 'reception-and-banquet', attending: true, label: { ko: '환영 리셉션 + 공식 만찬 모두 참석', en: 'Both Welcome Reception & Banquet' } },
                    { id: 'banquet-only', attending: true, label: { ko: '공식 만찬만 참석', en: 'Official Banquet Only' } },
                    { id: 'banquet-no', attending: false, label: { ko: '만찬 행사 불참', en: 'Will Not Attend Social Dinners' } },
                  ];
                  commitRegChange('registration.d1');
                },
              }),
              h('button', {
                type: 'button',
                class: 'mini ghost',
                text: '+ 선택지 추가',
                onclick: () => {
                  d1.banquet_options.push({
                    id: `banquet-opt-${Date.now().toString(36).slice(-4)}`,
                    attending: true,
                    label: { ko: '추가 만찬 참석', en: 'Additional Dinner' },
                  });
                  commitRegChange('registration.d1');
                },
              }),
            ]),
          ]),
          bqListWrap,
        ]) : null,

        h('div', { class: 'grid2', style: 'margin-top:12px;gap:10px;align-items:end' }, [
          h('label', { class: 'f-label' }, ['신청 정원 (0이면 제한 없음)', capInput]),
          h('div', {}, [
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-reg5-d1-sync-days',
              text: '행사 날짜 기준으로 참석 일정 선택지 자동 맞추기',
              onclick: () => {
                const refreshed = buildDefaultD1Config(data, { ...d1, attendance_options: [] });
                d1.attendance_options = refreshed.attendance_options;
                toast(`행사 일정에 맞춰 참석 구분(${d1.attendance_options.length}종)을 갱신했습니다.`);
                commitRegChange('registration.d1');
              },
            }),
          ]),
        ]),
      ]),

      // 2단계: 학회별 고유 공간 개설 및 비밀번호 설정
      h('div', { class: 'box', style: 'margin-top:12px' }, [
        h('b', { style: 'font-size:14px', text: `2. '${curSlug}' 학회 전용 접수 공간 연결 및 관리자 비밀번호 설정` }),
        h('p', { class: 'f-help', style: 'margin:4px 0 10px', text: '기관 공용 Cloudflare Worker 주소를 한 번 연결하고 이 학회 전용 비밀번호를 등록합니다. 비밀번호는 암호화 해시로만 서버에 보관되며 홈페이지 파일이나 GitHub에는 절대 포함되지 않습니다.' }),
        h('label', { class: 'f-label', for: 'reg5-d1-api-base' }, [
          '접수 서버 주소 (Cloudflare Worker URL)',
          apiBaseIn,
        ]),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin:6px 0 10px' }, [
          isLocalHost ? h('button', {
            type: 'button',
            class: 'mini',
            id: 'btn-reg5-d1-use-local-mirror',
            text: '내 PC 로컬 시험 서버로 바로 연결해 테스트하기',
            onclick: () => {
              d1.api_base = `${window.location.origin}/api/d1-reg`;
              toast('내 PC 로컬 D1 호환 시험 서버를 연결했습니다. 아래에 이 학회 비밀번호를 입력하고 [공간 개설]을 눌러 보세요.');
              commitRegChange('registration.d1');
            },
          }) : null,
          d1.api_base ? h('button', {
            type: 'button',
            class: 'mini ghost',
            text: '서버 연결 비우기 (미리보기 체험 모드로 전환)',
            onclick: () => {
              d1.api_base = '';
              commitRegChange('registration.d1');
            },
          }) : null,
          h('button', {
            type: 'button',
            class: 'mini ghost',
            id: 'btn-reg5-d1-open-preview-admin',
            text: '오른쪽 미리보기에서 [참가 신청 · 담당자 관리] 바로 보기 →',
            onclick: () => {
              const fr = document.getElementById('preview-frame');
              const doc = fr && fr.contentDocument;
              if (doc) {
                const regEl = doc.getElementById('registration');
                if (regEl) regEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
                const admBtn = doc.getElementById('btn-open-d1-admin');
                if (admBtn) admBtn.click();
              }
            },
          }),
        ]),
        h('label', { class: 'f-label', for: 'reg5-d1-admin-pw' }, [
          `이 학회('${curSlug}') 전용 관리자 비밀번호 (명단 확인 · 마감 · 엑셀 · 개인정보 파기용)`,
          adminPwIn,
        ]),
        h('div', { class: 'row', style: 'margin-top:10px;gap:8px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn',
            id: 'btn-reg5-d1-init-space',
            disabled: d1SetupUiState.busy ? 'disabled' : null,
            text: d1SetupUiState.busy ? '학회 공간 확인 중…' : `'${curSlug}' 학회 접수 공간 개설 · 옵션 동기화`,
            onclick: handleInitD1EventSpace,
          }),
        ]),
        d1SetupUiState.feedback ? h('div', {
          class: 'msg ' + (d1SetupUiState.feedbackKind === 'bad' ? 'bad' : 'ok-box'),
          id: 'reg5-d1-init-feedback',
          style: 'margin-top:10px;margin-bottom:0',
          text: d1SetupUiState.feedback,
        }) : null,
      ]),

      // 기관 최초 1회 Cloudflare 무료 서버 배포 안내 & 코드 1클릭 복사
      h('details', { class: 'step-structured-help', id: 'reg5-d1-deploy-guide', style: 'margin-top:12px' }, [
        h('summary', { text: '기관(학과·연구단) 최초 1회 Cloudflare Workers + D1 무료 서버 만드는 법 (5분 · 코드 복사 제공)' }),
        h('div', { class: 'step-structured-help-body' }, [
          h('p', { text: '학과나 연구단에서 무료 Cloudflare Worker + D1 서버를 최초 한 번만 배포해 두면, 이후 모든 학회 홈페이지가 각자의 고유 주소(slug)와 비밀번호로 안전하게 격리되어 영구 재사용할 수 있습니다.' }),
          h('ol', { style: 'margin:6px 0 10px;padding-left:18px;font-size:12.5px;line-height:1.6' }, [
            h('li', { text: 'Cloudflare 대시보드 → Storage & Databases → D1 SQL Database → [Create]로 conference-reg-db 생성' }),
            h('li', { text: 'Workers & Pages → [Create] → Hello World 워커 생성 후 [Edit code]에 아래 [worker.js 서버 코드 복사] 내용을 붙여넣고 Deploy (테이블 자동 생성)' }),
            h('li', { text: '워커 Settings → Bindings 에서 D1 database 바인딩 이름을 DB 로 연결하고, Variables and Secrets 에 TOKEN_SIGNING_SECRET 시크릿 문자열 등록' }),
          ]),
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:0' }, [
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-copy-cloudflare-worker-js',
              text: 'worker.js 서버 코드 복사',
              onclick: async () => {
                try {
                  const txt = await fetch('cloudflare-d1-registration/worker.js').then((r) => r.text());
                  await navigator.clipboard.writeText(txt);
                  toast('Cloudflare Worker 서버 코드(worker.js)를 복사했습니다.');
                } catch (e) {
                  toast('cloudflare-d1-registration/worker.js 파일을 폴더에서 직접 확인해 주세요.', 'bad');
                }
              },
            }),
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-copy-cloudflare-schema-sql',
              text: 'schema.sql 스키마 복사',
              onclick: async () => {
                try {
                  const txt = await fetch('cloudflare-d1-registration/schema.sql').then((r) => r.text());
                  await navigator.clipboard.writeText(txt);
                  toast('Cloudflare D1 테이블 스키마(schema.sql)를 복사했습니다.');
                } catch (e) {
                  toast('cloudflare-d1-registration/schema.sql 파일을 폴더에서 직접 확인해 주세요.', 'bad');
                }
              },
            }),
            h('a', {
              class: 'btn-sm ghost',
              href: 'docs/manual-builtin-d1-registration.md',
              target: '_blank',
              rel: 'noopener noreferrer',
              text: '상세 배포·운영 매뉴얼 보기 ↗',
            }),
          ]),
        ]),
      ]),
    ]));

    wrap.appendChild(renderCommonRegMetaFields());
  }

  // =========================================================================
  // 가. Google Forms 신청서와 Google Sheets 응답 관리 (5단계 안내 — Apps Script 비노출!)
  // =========================================================================
  if (activeMode === 'forms') {
    const formCheck = validateFormsResponderUrl(reg.form_url);
    const sampleQuestionsTemplate = `[${eventTitle} 참가 신청서 예시 문항]
1. 성명 (필수)
2. 소속 기관·학과 / 직급 (필수)
3. 연락 받을 이메일 (필수)
4. 참석 일자 선택 (필수)
5. 개인정보 수집·이용 동의: 행사 안내 및 참석 인원 집계를 위해 행사 종료·정산 시까지 보관 후 파기합니다.`;

    const formUrlIn = h('input', {
      type: 'url',
      class: 'f-input',
      id: 'reg5-forms-responder-url',
      value: reg.form_url || '',
      placeholder: `${HTTPS_PROTO}forms.gle/... 또는 ${HTTPS_PROTO}docs.google.com/forms/d/e/.../viewform`,
      oninput: (ev) => {
        const val = ev.target.value.trim();
        const chk = validateFormsResponderUrl(val);
        // 편집용 링크나 시트 주소는 공개 원고에 저장해 버튼이 깨지지 않도록 즉시 경고·차단 표시
        reg.form_url = val;
        if (typeof onChanged === 'function') onChanged('registration.form_url');
        const msgBox = document.getElementById('reg5-forms-url-verdict');
        if (msgBox) {
          msgBox.className = 'msg ' + (chk.level === 'ok' ? 'ok-box' : (chk.level === 'bad' ? 'bad' : 'warn'));
          msgBox.textContent = chk.text;
        }
      },
      onchange: () => commitRegChange('registration.form_url'),
    });

    const adminSheetIn = h('input', {
      type: 'url',
      class: 'f-input',
      id: 'reg5-internal-admin-sheet-url',
      value: reg._admin_sheet_url || '',
      placeholder: `담당자 전용(비공개): ${HTTPS_PROTO}docs.google.com/spreadsheets/d/...`,
      onchange: (ev) => {
        reg._admin_sheet_url = ev.target.value.trim();
        commitRegChange('registration._admin_sheet_url');
      },
    });

    const chkLinkVerified = h('input', {
      type: 'checkbox',
      id: 'reg5-chk-forms-link-verified',
      checked: reg._forms_link_checked ? 'checked' : null,
      onchange: (ev) => { reg._forms_link_checked = Boolean(ev.target.checked); commitRegChange('registration'); },
    });
    const chkSheetVerified = h('input', {
      type: 'checkbox',
      id: 'reg5-chk-forms-sheet-verified',
      checked: reg._forms_sheet_checked ? 'checked' : null,
      onchange: (ev) => { reg._forms_sheet_checked = Boolean(ev.target.checked); commitRegChange('registration'); },
    });

    wrap.appendChild(h('div', { class: 'box', id: 'reg5-forms-5steps-box', style: 'margin-top:12px' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px' }, [
        h('h4', { style: 'margin:0;font-size:15.5px', text: '가. Google Forms 신청서 + Sheets 응답 관리 5단계' }),
        h('a', {
          class: 'btn-sm',
          href: `${HTTPS_PROTO}forms.google.com/`,
          target: '_blank',
          rel: 'noopener noreferrer',
          id: 'link-open-google-forms',
          text: '1. Google Forms 열기 ↗',
        }),
      ]),

      h('ol', { style: 'margin:6px 0 12px;padding-left:20px;font-size:13px;line-height:1.65' }, [
        h('li', {}, [
          h('b', { text: '설문지 준비: ' }),
          '업무용 Google 계정인지 확인한 뒤 새 설문지를 만듭니다. 이름·소속·연락처·참석일 중 꼭 필요한 항목만 넣으세요. ',
          h('button', {
            type: 'button',
            class: 'mini ghost',
            id: 'btn-copy-forms-sample-questions',
            text: '추천 항목·동의 문구 예시 복사',
            onclick: async () => {
              await navigator.clipboard.writeText(sampleQuestionsTemplate);
              toast('설문지 문항 및 개인정보 안내 예시를 복사했습니다.');
            },
          }),
        ]),
        h('li', {}, [
          h('b', { text: 'Google Sheets 응답 시트 연결: ' }),
          '설문지 상단 [응답(Responses)] 탭 → [Sheets에 연결(Link to Sheets)]을 눌러 새 스프레드시트(또는 기존 시트)를 지정합니다. 응답 시트 공유 권한은 담당자만 갖도록 제한하세요.',
        ]),
        h('li', {}, [
          h('b', { text: '게시 상태 확인 및 응답자 링크 복사: ' }),
          '응답 대상(외부 참가자 허용 여부)과 게시 상태를 확인한 뒤 우측 상단 링크 아이콘의 [응답자 링크 복사(Copy responder link)]로 참가자용 주소를 복사합니다(주소창의 /edit 주소나 스프레드시트 주소는 복사하지 마세요).',
        ]),
        h('li', {}, [
          h('b', { text: '스튜디오 신청 링크 연결: ' }),
          '아래 [참가자용 신청 링크] 칸에 붙여 넣으면 오른쪽 미리보기의 [참가 신청] 버튼에 즉시 반영됩니다.',
        ]),
        h('li', {}, [
          h('b', { text: '외부 접근 확인: ' }),
          '외부 참가자가 있는 행사는 시크릿(로그아웃) 창에서 신청 화면이 열리는지 확인하세요(내부 전용 행사는 기관 로그인 제한 유지 · 운영 중인 설문에 가짜 시험 신청을 제출하지 마세요).',
        ]),
      ]),

      h('label', { class: 'f-label', for: 'reg5-forms-responder-url' }, [
        '4-1. 참가자용 신청 링크 (공개 홈페이지 [참가 신청] 버튼에 연결됨)',
        formUrlIn,
      ]),
      h('div', {
        class: 'msg ' + (formCheck.level === 'ok' ? 'ok-box' : (formCheck.level === 'bad' ? 'bad' : 'warn')),
        id: 'reg5-forms-url-verdict',
        style: 'margin-top:8px',
        text: formCheck.text,
      }),

      // '응답자 화면 열기'와 내부 전용 '응답 관리 화면 열기' 엄격 분리 (§4 제작 5 가-4)
      h('div', { class: 'grid2', style: 'margin-top:12px;gap:10px' }, [
        h('div', { class: 'gh-url-sep-card is-public' }, [
          h('b', { style: 'font-size:12.5px;color:var(--ok)', text: '참가자용 (홈페이지 공개됨)' }),
          h('p', { class: 'f-help', style: 'margin:4px 0 8px', text: '참가자가 신청서를 작성하는 화면입니다.' }),
          formCheck.ok ? h('a', {
            class: 'btn-sm',
            href: reg.form_url,
            target: '_blank',
            rel: 'noopener noreferrer',
            id: 'btn-open-responder-form-view',
            text: '응답자 화면 열기 ↗',
          }) : h('span', { class: 'f-help', text: '유효한 응답자 링크를 입력하면 버튼이 활성화됩니다.' }),
        ]),
        h('div', { class: 'gh-url-sep-card' }, [
          h('b', { style: 'font-size:12.5px;color:var(--warn)', text: '담당자 전용 내부 보관 (공개 홈페이지·게시용 ZIP 완전 제외)' }),
          adminSheetIn,
          reg._admin_sheet_url && reg._admin_sheet_url.startsWith(HTTPS_PROTO) ? h('div', { style: 'margin-top:6px' }, [
            h('a', {
              class: 'btn-sm ghost',
              href: reg._admin_sheet_url,
              target: '_blank',
              rel: 'noopener noreferrer',
              id: 'btn-open-internal-admin-sheet',
              text: '응답 관리 화면 열기 (내부 전용) ↗',
            }),
          ]) : null,
        ]),
      ]),

      // 링크 연결과 응답 저장 확인을 별도 상태로 분리 (§4 제작 5 가-5)
      h('div', { style: 'display:grid;gap:6px;margin-top:12px;padding-top:10px;border-top:1px solid var(--line)' }, [
        h('label', { class: 'readiness-check-row', for: 'reg5-chk-forms-link-verified' }, [
          chkLinkVerified,
          h('span', { text: '상태 1 (링크 연결 확인): 로그아웃 창(또는 대상 권한 계정)에서 신청 화면이 정상 열리는 것을 확인했습니다.' }),
        ]),
        h('label', { class: 'readiness-check-row', for: 'reg5-chk-forms-sheet-verified' }, [
          chkSheetVerified,
          h('span', { text: '상태 2 (응답 저장 확인): 설문지 [응답] 탭에 담당자 전용 Google Sheets가 연결된 것을 확인했습니다(운영 설문에 임의 제출 금지).' }),
        ]),
      ]),
    ]));

    wrap.appendChild(renderCommonRegMetaFields());
  }

  // =========================================================================
  // 나. 홈페이지에서 직접 신청하고 Google Sheets에 저장 (Apps Script /exec)
  // =========================================================================
  if (activeMode === 'builtin') {
    wrap.appendChild(h('div', { style: 'margin-top:12px' }, [
      renderSheetGuide({ getRoot, onChanged, makeScript, saveFile, onJump, toast }),
    ]));
    wrap.appendChild(renderCommonRegMetaFields());
  }

  // =========================================================================
  // 다. 신청 없음 · 준비 중 · 마감 (작동하지 않는 가짜 버튼 미생성 — §4 제작 5 다)
  // =========================================================================
  if (activeMode === 'none') {
    const subChoices = [
      ['not_required', '별도 사전 신청 없음 (현장 자유 참석)', '신청 버튼을 만들지 않고 현장 참석 안내만 깔끔하게 표시합니다.'],
      ['soon', '참가 신청 준비 중', '작동하지 않는 빈 버튼 없이 "사전등록 준비 중" 상태만 안내합니다.'],
      ['closed', '참가 신청 마감', '접수가 마감되었음을 명확히 안내합니다.'],
    ];
    const curSt = ['not_required', 'soon', 'closed'].includes(reg.status) ? reg.status : 'not_required';

    wrap.appendChild(h('div', { class: 'box', id: 'reg5-none-status-box', style: 'margin-top:12px' }, [
      h('b', { style: 'font-size:14.5px', text: '신청을 받지 않는 상태 선택 (Google 연동 생략 완료)' }),
      h('div', { style: 'display:grid;gap:8px;margin-top:10px' }, subChoices.map(([val, title, desc]) =>
        h('label', { class: 'fc-radio-card' }, [
          h('input', {
            type: 'radio',
            name: 'reg5-none-substatus',
            id: `reg5-status-${val}`,
            value: val,
            checked: curSt === val ? 'checked' : null,
            onchange: () => {
              reg.status = val;
              reg.form_url = '';
              reg.endpoint = '';
              commitRegChange('registration.status');
            },
          }),
          h('div', {}, [
            h('b', { text: title }),
            h('div', { class: 'f-help', style: 'margin:2px 0 0', text: desc }),
          ]),
        ])
      )),
    ]));
    if (curSt !== 'not_required') {
      wrap.appendChild(renderCommonRegMetaFields());
    }
  }

  wrap.appendChild(h('details', { class: 'step-structured-help', style: 'margin-top:12px' }, [
    h('summary', { text: '도움말 · 무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' }),
    h('div', { class: 'step-structured-help-body' }, [
      h('p', {}, [h('b', { text: '무엇을 하나요: ' }), '참가 신청 접수 여부와 방식(Google Forms 외부 링크 / 홈페이지 내장 신청서 / 신청 없음)을 하나만 고릅니다.']),
      h('p', {}, [h('b', { text: '성공하면 어떻게 보이나요: ' }), '오른쪽 미리보기의 [등록] 구역에 선택한 신청 버튼이나 상태 안내가 즉시 반영되며, 담당자용 시트 주소는 공개본에서 완전히 숨겨집니다.']),
      h('p', {}, [h('b', { text: '안 될 때: ' }), '편집용(/edit) 주소나 스프레드시트 주소 경고가 뜨면 Google Forms의 [응답자 링크 복사] 주소를 다시 복사해 붙여 넣으세요.']),
    ]),
  ]));

  return wrap;
}
