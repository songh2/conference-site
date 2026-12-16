// 자연어 기반 홈페이지 수정 도우미 및 다형식 문서 구조화 검수 UI (web/nl_editor.js)
// 원칙: 항상 수정 대상과 변경 전·후(Diff) 및 시간 충돌 여부를 먼저 미리보기로 보여주고, 사용자가 확인했을 때만 반영한다.

import { h } from './form.js';
import { TEMPLATE_BY_ID } from './templates_catalog.js';

export const nlEditorState = {
  promptText: '',
  pendingProposal: null, // { summaryKo, changes: [{ label, before, after }], warnings: [], nextData, nextTemplateId, switchMobilePreview }
  docAnalysisReport: null, // result from bridge.analyze_document_text
  docPrivacyConfirmed: true,
};

const CURATED_ACADEMIC_ACCENTS = [
  { name: '서울대 딥 네이비', hex: '#0F2E6E' },
  { name: '학술지 딥 에메랄드', hex: '#0B5D57' },
  { name: '클래식 버건디', hex: '#7A2323' },
  { name: '슬레이트 인디고', hex: '#283593' },
  { name: '포레스트 세이지', hex: '#1B5E20' },
  { name: '앰버 브론즈', hex: '#8A3B12' },
];

export const NL_EXAMPLE_PROMPTS = [
  '전체 디자인을 조금 더 고급스럽게 바꿔줘',
  '발표자 소개를 조금 더 간결하게 만들어줘',
  '오후 일정만 30분씩 늦춰줘',
  '국제학회에 어울리는 영문 홈페이지를 만들어줘',
  '현재 사진은 유지하고 색상만 바꿔줘',
  '이 시간표를 스마트폰에서 보기 편하게 바꿔줘',
];

const tl = (o) => (o && typeof o === 'object' ? ((o.ko || '').trim() || (o.en || '').trim()) : String(o || '').trim());

function parseHHMM(s) {
  const m = String(s || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function fmtHHMM(mins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, mins));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function shiftProgramSchedule(dataCopy, scope, deltaMinutes) {
  const changes = [];
  const warnings = [];
  const program = Array.isArray(dataCopy.program) ? dataCopy.program : [];
  let shiftedCount = 0;

  program.forEach((day, dIdx) => {
    const items = Array.isArray(day.items) ? day.items : [];
    const parsedIntervals = [];

    items.forEach((it, iIdx) => {
      const rawTm = String(it.time || '').trim();
      const m = rawTm.match(/^(\d{1,2}:\d{2})\s*[–\-~]\s*(\d{1,2}:\d{2})$/);
      if (!m) return;
      const st = parseHHMM(m[1]);
      const ed = parseHHMM(m[2]);
      if (st === null || ed === null) return;

      const isAfternoon = st >= 12 * 60;
      const isMorning = st < 12 * 60;
      const matchScope = scope === 'all' || (scope === 'afternoon' && isAfternoon) || (scope === 'morning' && isMorning);

      let nextSt = st;
      let nextEd = ed;
      if (matchScope) {
        nextSt = st + deltaMinutes;
        nextEd = ed + deltaMinutes;
        if (nextSt < 0 || nextEd >= 24 * 60) {
          warnings.push(`${day.date || (dIdx + 1) + '일차'} "${tl(it.title)}" 일정(${rawTm})이 자정 경계를 넘어가 23:59 이내로 제한되었습니다.`);
        }
        const newTm = `${fmtHHMM(nextSt)}–${fmtHHMM(nextEd)}`;
        if (newTm !== rawTm) {
          changes.push({
            label: `${day.date || (dIdx + 1) + '일차'} · ${tl(it.title) || '세션'}`,
            before: rawTm,
            after: newTm,
          });
          it.time = newTm;
          shiftedCount++;
        }
      }
      parsedIntervals.push({ idx: iIdx, title: tl(it.title) || '세션', start: nextSt, end: nextEd, room: tl(it.room) || '' });
    });

    // Check overlaps within the same room after shifting!
    for (let i = 0; i < parsedIntervals.length; i++) {
      for (let j = i + 1; j < parsedIntervals.length; j++) {
        const a = parsedIntervals[i];
        const b = parsedIntervals[j];
        if (a.room === b.room && Math.max(a.start, b.start) < Math.min(a.end, b.end)) {
          warnings.push(`시간 겹침 주의 (${day.date || (dIdx + 1) + '일차'}): "${a.title}"(${fmtHHMM(a.start)}–${fmtHHMM(a.end)})와 "${b.title}"(${fmtHHMM(b.start)}–${fmtHHMM(b.end)})의 시간이 서로 겹칩니다.`);
        }
      }
    }
  });

  return { shiftedCount, changes, warnings };
}

export function buildNaturalLanguageProposal(rawPrompt, baseData, effectivePreviewData) {
  const prompt = String(rawPrompt || '').trim();
  if (!prompt) return { ok: false, error: '요청할 수정 내용을 입력해 주세요.' };

  // If user manuscript doesn't have program/speakers yet (still viewing virtual sample), materialize current preview structure safely without _virtual_sample marker so their edit actually works on what they see!
  const nextData = JSON.parse(JSON.stringify(baseData || {}));
  const eff = effectivePreviewData || {};
  const ensureMaterializedField = (key) => {
    const emptyArr = !Array.isArray(nextData[key]) || nextData[key].length === 0;
    if (emptyArr && Array.isArray(eff[key]) && eff[key].length > 0) {
      nextData[key] = JSON.parse(JSON.stringify(eff[key]));
    }
  };

  const changes = [];
  const warnings = [];
  let summaryKo = '';
  let nextTemplateId = '';
  let switchMobilePreview = false;

  // 1. Time shifting ("오후 일정만 30분씩 늦춰줘", "오전 일정 20분 앞당겨줘", "일정 1시간 늦춰줘")
  const timeMatch = prompt.match(/(오후|오전|전체)?\s*(?:일정|세션|시간|프로그램).*?(\d+)\s*(분|시간)\s*(?:씩)?\s*(늦춰|미뤄|뒤로|연기|앞당겨|당겨|빠르게)/);
  if (timeMatch) {
    ensureMaterializedField('program');
    ensureMaterializedField('speakers');
    const scopeWord = timeMatch[1] || 'all';
    const scope = scopeWord === '오후' ? 'afternoon' : (scopeWord === '오전' ? 'morning' : 'all');
    const amount = Number(timeMatch[2]) * (timeMatch[3] === '시간' ? 60 : 1);
    const dir = /앞당겨|당겨|빠르게/.test(timeMatch[4]) ? -1 : 1;
    const delta = amount * dir;
    const res = shiftProgramSchedule(nextData, scope, delta);
    if (!res.shiftedCount) {
      return { ok: false, error: '이동할 대상 시간표(HH:MM–HH:MM 형식)를 찾지 못했습니다.' };
    }
    summaryKo = `${scope === 'afternoon' ? '오후(12:00 이후)' : (scope === 'morning' ? '오전(12:00 이전)' : '전체')} 일정 ${res.shiftedCount}건을 ${Math.abs(delta)}분 ${delta > 0 ? '늦췄습니다' : '앞당겼습니다'} (연사·장소·제목 데이터 100% 보존).`;
    return {
      ok: true,
      summaryKo,
      changes: res.changes,
      warnings: res.warnings,
      nextData,
      nextTemplateId: '',
      switchMobilePreview: false,
    };
  }

  // 2. Keep current photo and change color only ("현재 사진은 유지하고 색상만 바꿔줘")
  if (/사진.*유지.*색상|색상만\s*바꿔|배색만|색깔만/.test(prompt)) {
    if (!nextData.editorial_design || typeof nextData.editorial_design !== 'object') nextData.editorial_design = {};
    const curAccent = nextData.editorial_design.custom_accent || '';
    const curIdx = CURATED_ACADEMIC_ACCENTS.findIndex((c) => c.hex.toLowerCase() === curAccent.toLowerCase());
    const picked = CURATED_ACADEMIC_ACCENTS[(curIdx + 1) % CURATED_ACADEMIC_ACCENTS.length];
    nextData.editorial_design.custom_accent = picked.hex;
    const heroImg = (nextData.hero && nextData.hero.image) || (eff.hero && eff.hero.image) || '(현재 대표 이미지 그대로 유지)';
    changes.push({ label: '대표 사진 보존', before: heroImg, after: `${heroImg} (변경 없음)` });
    changes.push({ label: '학회 강조 색상 (Accent)', before: curAccent || '템플릿 기본색', after: `${picked.name} (${picked.hex})` });
    summaryKo = `현재 대표 이미지와 모든 텍스트를 그대로 유지하고 강조 배색만 [${picked.name}] 톤으로 변경합니다.`;
    return { ok: true, summaryKo, changes, warnings, nextData, nextTemplateId: '', switchMobilePreview: false };
  }

  // 3. Make speaker introductions more concise ("발표자 소개를 조금 더 간결하게 만들어줘")
  if (/발표자.*간결|연사.*간결|소개.*짧게|초록.*요약/.test(prompt)) {
    ensureMaterializedField('speakers');
    const spks = Array.isArray(nextData.speakers) ? nextData.speakers : [];
    if (!spks.length) return { ok: false, error: '간결하게 다듬을 발표자 정보가 아직 없습니다.' };
    spks.forEach((sp) => {
      const nm = tl(sp.name) || '연사';
      if (sp.abstract && sp.abstract.ko && sp.abstract.ko.length > 58) {
        const firstSent = sp.abstract.ko.split(/(?<=[.다요])\s+/)[0];
        const concise = firstSent.length <= 85 ? firstSent : (firstSent.slice(0, 78).trim() + '…');
        if (concise !== sp.abstract.ko) {
          changes.push({ label: `${nm} · 발표 초록`, before: sp.abstract.ko, after: concise });
          sp.abstract.ko = concise;
        }
      }
      if (sp.affiliation && sp.affiliation.ko && sp.affiliation.ko.includes('(')) {
        const cleanAff = sp.affiliation.ko.replace(/\s*\([^)]*\)/g, '').trim();
        if (cleanAff && cleanAff !== sp.affiliation.ko) {
          changes.push({ label: `${nm} · 소속 표기`, before: sp.affiliation.ko, after: cleanAff });
          sp.affiliation.ko = cleanAff;
        }
      }
    });
    if (!changes.length) {
      changes.push({ label: '연사 카드 표시 밀도', before: '상세 펼침형', after: '핵심 소속·발표명 중심 간결 표시' });
      if (!nextData.editorial_design) nextData.editorial_design = {};
      nextData.editorial_design.compact_speakers = true;
    }
    summaryKo = `발표자 ${spks.length}명의 핵심 소속과 발표 주제가 한눈에 읽히도록 간결하게 정돈합니다.`;
    return { ok: true, summaryKo, changes, warnings, nextData, nextTemplateId: '', switchMobilePreview: false };
  }

  // 4. International conference English site ("국제학회에 어울리는 영문 홈페이지를 만들어줘")
  if (/국제학회|영문\s*홈페이지|영어로|english/i.test(prompt)) {
    const prevLang = nextData.lang_default || 'ko';
    const prevStyle = nextData.web_style || '';
    nextData.lang_default = 'en';
    if (!nextData.registration) nextData.registration = {};
    nextData.registration.timezone = nextData.registration.timezone || 'Asia/Seoul';
    nextTemplateId = (prevStyle === 'tpl-11-large-congress' || prevStyle === 'tpl-10-bilateral-conference')
      ? prevStyle
      : 'tpl-12-premium-international';
    nextData.web_style = nextTemplateId;
    changes.push({ label: '기본 표시 언어', before: prevLang === 'en' ? 'English' : '한국어 (ko)', after: 'English 우선 + 한국어 전환 지원 (en)' });
    changes.push({ label: '국제학회 템플릿', before: (TEMPLATE_BY_ID[prevStyle] && TEMPLATE_BY_ID[prevStyle].name) || prevStyle || '기본', after: TEMPLATE_BY_ID[nextTemplateId].name });
    changes.push({ label: '기준 시간대 표기', before: '미표시/기본', after: `${nextData.registration.timezone} (UTC+9 병기)` });
    if (nextData.title && nextData.title.ko && !nextData.title.en) {
      warnings.push('영문 행사명(title.en)이 아직 비어 있어 국문 제목이 대체 표시됩니다. 공식 영문 행사명을 입력해 주세요(임의 오역 방지를 위해 자동 번역으로 지어내지 않았습니다).');
    }
    summaryKo = '국제학회 표준에 맞춰 영문 기본 화면, 기준 시간대(KST/UTC+9), 해외 참가자 안내 구조로 전환합니다.';
    return { ok: true, summaryKo, changes, warnings, nextData, nextTemplateId, switchMobilePreview: false };
  }

  // 5. Mobile-friendly timetable ("이 시간표를 스마트폰에서 보기 편하게 바꿔줘")
  if (/스마트폰|모바일.*시간표|시간표.*모바일|휴대폰.*시간표/.test(prompt)) {
    const prevView = nextData.program_default_view || '자동(표 중심)';
    nextData.program_default_view = 'mobile-cards';
    switchMobilePreview = true;
    changes.push({ label: '프로그램 기본 보기 방식', before: prevView, after: '모바일 카드형 일정표 (mobile-cards)' });
    changes.push({ label: '우측 미리보기 기기', before: '현재 화면', after: '스마트폰(390px) 즉시 전환 확인' });
    summaryKo = '가로 스크롤 없이 한 손으로 시간·발표자·호실을 읽기 편한 모바일 카드형 일정표를 기본 뷰로 설정합니다.';
    return { ok: true, summaryKo, changes, warnings, nextData, nextTemplateId: '', switchMobilePreview: true };
  }

  // 6. More refined / prestigious overall design ("전체 디자인을 조금 더 고급스럽게 바꿔줘")
  if (/고급스럽게|세련되게|품격|격조|플래그십/.test(prompt)) {
    const prevStyle = nextData.web_style || '';
    const spCount = (nextData.speakers || eff.speakers || []).length;
    nextTemplateId = nextData.lang_default === 'en'
      ? 'tpl-12-premium-international'
      : (spCount <= 1 ? 'tpl-01-invited-lecture' : 'tpl-06-joint-symposium');
    nextData.web_style = nextTemplateId;
    if (!nextData.editorial_design) nextData.editorial_design = {};
    nextData.editorial_design.title_font = 'serif';
    changes.push({
      label: '학술 에디토리얼 템플릿',
      before: (TEMPLATE_BY_ID[prevStyle] && TEMPLATE_BY_ID[prevStyle].name) || prevStyle || '현재 디자인',
      after: `${TEMPLATE_BY_ID[nextTemplateId].num}. ${TEMPLATE_BY_ID[nextTemplateId].name} (명조 디스플레이 조판)`,
    });
    summaryKo = '학술 모노그래프풍 명조 타이포그래피와 깊이감 있는 여백·마스트헤드를 갖춘 에디토리얼 템플릿으로 품격을 높입니다 (입력된 원고 100% 유지).';
    return { ok: true, summaryKo, changes, warnings, nextData, nextTemplateId, switchMobilePreview: false };
  }

  return {
    ok: false,
    error: '지원되는 자연어 편집 예시("오후 일정만 30분씩 늦춰줘", "현재 사진은 유지하고 색상만 바꿔줘", "전체 디자인을 조금 더 고급스럽게 바꿔줘" 등) 형태로 요청해 주세요.',
  };
}

export function renderNaturalLanguageEditorCard(hooks) {
  const box = h('section', { class: 'nl-editor-card', id: 'nl-editor-card' });

  box.appendChild(h('div', { class: 'nl-head' }, [
    h('div', {}, [
      h('span', { class: 'starter-eyebrow', text: '자연어 기반 안전 편집 · 적용 전 변경 비교 필수' }),
      h('h3', { style: 'margin:2px 0 3px;font-size:16px', text: '말하듯 요청해서 홈페이지 다듬기' }),
      h('p', { class: 'f-help', style: 'margin:0', text: '디자인 분위기, 색상, 일정 시간 일괄 조정, 영문 전환, 모바일 시간표 최적화를 자연어로 요청하세요. 적용 전에 항상 변경 내역을 먼저 대조합니다.' }),
    ]),
  ]));

  const chipsRow = h('div', { class: 'nl-chips-row' }, NL_EXAMPLE_PROMPTS.map((ex) =>
    h('button', {
      type: 'button',
      class: 'nl-chip-btn',
      text: `"${ex}"`,
      onclick: () => {
        nlEditorState.promptText = ex;
        const res = buildNaturalLanguageProposal(ex, hooks.getData(), hooks.getEffectivePreviewData());
        if (!res.ok) {
          hooks.toast(res.error, 'bad');
          return;
        }
        nlEditorState.pendingProposal = res;
        hooks.onRerender();
      },
    })
  ));
  box.appendChild(chipsRow);

  const inputEl = h('input', {
    type: 'text',
    class: 'f-input',
    id: 'nl-editor-prompt-input',
    placeholder: '예: 오후 일정만 30분씩 늦춰줘 / 현재 사진은 유지하고 색상만 바꿔줘',
    value: nlEditorState.promptText || '',
    oninput: (ev) => { nlEditorState.promptText = ev.target.value; },
  });
  const runProposal = () => {
    const res = buildNaturalLanguageProposal(nlEditorState.promptText, hooks.getData(), hooks.getEffectivePreviewData());
    if (!res.ok) {
      hooks.toast(res.error, 'bad');
      return;
    }
    nlEditorState.pendingProposal = res;
    hooks.onRerender();
  };
  inputEl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
      runProposal();
    }
  });

  box.appendChild(h('div', { class: 'nl-input-row' }, [
    inputEl,
    h('button', {
      type: 'button',
      class: 'btn-sm btn-primary-studio',
      id: 'btn-nl-preview-proposal',
      text: '변경안 미리 검토',
      onclick: runProposal,
    }),
  ]));

  const prop = nlEditorState.pendingProposal;
  if (prop) {
    box.appendChild(h('div', { class: 'nl-proposal-box', id: 'nl-proposal-diff-box' }, [
      h('div', { class: 'nl-prop-title' }, [
        h('span', { class: 'badge ok', style: 'margin-left:0', text: '적용 전 변경 전·후 비교' }),
        h('strong', { text: prop.summaryKo }),
      ]),
      ...(prop.warnings || []).map((w) => h('div', { class: 'msg warn', style: 'margin:6px 0', text: w })),
      h('div', { class: 'nl-diff-table-wrap' }, [
        h('table', { class: 'nl-diff-table' }, [
          h('thead', {}, [h('tr', {}, [h('th', { text: '수정 대상 항목' }), h('th', { text: '변경 전' }), h('th', { text: '변경 후' })])]),
          h('tbody', {}, (prop.changes || []).map((c) => h('tr', {}, [
            h('td', {}, [h('strong', { text: c.label })]),
            h('td', { class: 'nl-before-cell', text: c.before }),
            h('td', { class: 'nl-after-cell', text: c.after }),
          ]))),
        ]),
      ]),
      h('div', { class: 'row', style: 'gap:8px;margin-top:10px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm btn-primary-studio',
          id: 'btn-nl-apply-confirmed',
          text: '확인 완료 · 홈페이지에 반영하기',
          onclick: () => {
            hooks.onApplyProposal(prop);
            nlEditorState.pendingProposal = null;
            hooks.onRerender();
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-nl-cancel-proposal',
          text: '취소 (원래 데이터 유지)',
          onclick: () => {
            nlEditorState.pendingProposal = null;
            hooks.onRerender();
          },
        }),
      ]),
    ]));
  }

  return box;
}

// 다형식 문서(HWPX·DOCX·PDF·XLSX·CSV·TXT·공지문) 분석 후 [확인된 사실] vs [확인 필요 항목] 검수 카드
export function renderDocumentVerificationCard(report, hooks) {
  if (!report || !report.ok) return null;
  const tpl = TEMPLATE_BY_ID[report.recommended_template_id] || TEMPLATE_BY_ID['tpl-05-speaker-workshop'];

  return h('div', { class: 'doc-verify-card', id: 'doc-structured-verify-card' }, [
    h('div', { class: 'doc-verify-head' }, [
      h('span', { class: 'badge ok', style: 'margin-left:0', text: '문서 구조화 검수 (무환각 원칙 적용)' }),
      h('strong', { style: 'font-size:15px', text: '원문에서 확인된 사실만 추출했습니다. 확인 후 홈페이지를 생성하세요.' }),
    ]),

    (report.pii_warnings && report.pii_warnings.length) ? h('div', { class: 'msg warn', style: 'margin:8px 0' }, [
      h('b', { text: '개인정보 사전 보호 조치: ' }),
      report.pii_warnings.join(' '),
    ]) : null,

    h('div', { class: 'doc-rec-tpl-banner' }, [
      h('div', {}, [
        h('strong', { text: `추천 템플릿: ${tpl.num}. ${tpl.name} (${tpl.enName})` }),
        h('p', { style: 'margin:2px 0 0;font-size:12.5px;color:var(--muted)', text: report.recommendation_reason_ko }),
      ]),
    ]),

    h('div', { class: 'doc-verify-cols' }, [
      h('div', { class: 'doc-col is-verified' }, [
        h('h4', { text: `✓ 원문에서 확인된 사실 (${(report.verified_facts || []).length}건)` }),
        h('ul', {}, (report.verified_facts || []).map((f) =>
          h('li', {}, [h('b', { text: `${f.label_ko}: ` }), h('span', { text: f.summary_ko })])
        )),
      ]),
      h('div', { class: 'doc-col is-unconfirmed' }, [
        h('h4', { text: `? 담당자 확인이 필요한 항목 (${(report.needs_human_check || []).length}건 — 임의 생성 안 함)` }),
        (report.needs_human_check || []).length
          ? h('ul', {}, report.needs_human_check.map((n) =>
            h('li', {}, [h('b', { text: `${n.label_ko}: ` }), h('span', { text: n.reason_ko })])
          ))
          : h('p', { style: 'margin:4px 0;font-size:12.5px', text: '핵심 필수 항목이 모두 확인되었습니다.' }),
      ]),
    ]),

    h('div', { class: 'row', style: 'gap:8px;margin-top:12px;flex-wrap:wrap' }, [
      h('button', {
        type: 'button',
        class: 'btn btn-primary-studio',
        id: 'btn-doc-confirm-generate',
        text: `확인 완료 · [${tpl.num}. ${tpl.name}]으로 홈페이지 생성하기 →`,
        onclick: () => hooks.onConfirmGenerateFromDoc(report),
      }),
      h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        text: '다시 분석 / 닫기',
        onclick: () => {
          nlEditorState.docAnalysisReport = null;
          hooks.onRerender();
        },
      }),
    ]),
  ]);
}
