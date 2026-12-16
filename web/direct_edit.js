// 오른쪽 미리보기 직접 클릭 편집 (Direct Click-to-Edit) 및 대표 이미지 통합 컨텍스트 편집기 (web/direct_edit.js)
// 공개되는 홈페이지 HTML 에는 편집기 도구·배지·스크립트가 0건 포함되며, 오직 스튜디오 미리보기 브리지(postMessage)로만 연결됩니다.

import { h } from './form.js';

export const directEditState = {
  open: false,
  target: null, // { region, speakerIdx, dayIdx, itemIdx, catIdx }
  clickToEditEnabled: true,
};

export const SESSION_17_OPTIONS = [
  ['keynote', '기조강연 (Keynote)'],
  ['invited', '초청강연 (Invited Talk)'],
  ['talk', '연구발표 (Research Talk)'],
  ['poster', '포스터 발표 (Poster)'],
  ['panel', '패널토론 (Panel Discussion)'],
  ['hands_on', '실습 (Hands-On Lab)'],
  ['opening', '개회식 (Opening Ceremony)'],
  ['closing', '폐회식 (Closing Ceremony)'],
  ['registration', '참가 등록 (Registration)'],
  ['break', '휴식 (Coffee Break)'],
  ['lunch', '점심 (Lunch)'],
  ['banquet', '만찬 (Banquet & Reception)'],
  ['award', '시상식 (Awards Ceremony)'],
  ['photo', '단체사진 (Group Photo)'],
  ['assembly', '정기총회 (General Assembly)'],
  ['tour', '기관 견학 (Technical/Campus Tour)'],
  ['custom', '기타 사용자 지정 행사'],
];

const QUICK_PHOTOS_8 = [
  { id: 'p01', src: 'web/samples/p01.webp', label: '캠퍼스 전경 1' },
  { id: 'p02', src: 'web/samples/p02.webp', label: '연구 공간 2' },
  { id: 'p03', src: 'web/samples/p03.webp', label: '자연과 건축 3' },
  { id: 'p04', src: 'web/samples/p04.webp', label: '학술 강연장 4' },
  { id: 'p05', src: 'web/samples/p05.webp', label: '야간 캠퍼스 5' },
  { id: 'p06', src: 'web/samples/p06.webp', label: '도서관·아카이브 6' },
  { id: 'p07', src: 'web/samples/p07.webp', label: '국제 콘퍼런스 7' },
  { id: 'p08', src: 'web/samples/p08.webp', label: '현대 조형 공간 8' },
];

function ensureBi(parent, key) {
  if (!parent[key] || typeof parent[key] !== 'object') {
    parent[key] = { ko: typeof parent[key] === 'string' ? parent[key] : '', en: '' };
  }
  return parent[key];
}

function biInputRow(labelKo, obj, key, multiline = false, onEdit = () => {}) {
  const bi = ensureBi(obj, key);
  const mk = (lg, ph) => {
    const el = multiline
      ? h('textarea', { class: 'f-input', rows: 2, placeholder: ph, value: bi[lg] || '' })
      : h('input', { class: 'f-input', type: 'text', placeholder: ph, value: bi[lg] || '' });
    el.value = bi[lg] || '';
    el.addEventListener('input', () => {
      bi[lg] = el.value;
      onEdit();
    });
    return el;
  };
  return h('div', { class: 'de-field-block' }, [
    h('span', { class: 'de-field-lbl', text: labelKo }),
    h('div', { class: 'de-bi-grid' }, [
      h('label', { class: 'de-sub-lbl' }, [h('small', { text: '한국어' }), mk('ko', '한국어 입력')]),
      h('label', { class: 'de-sub-lbl' }, [h('small', { text: 'English (선택)' }), mk('en', 'English (optional)')]),
    ]),
  ]);
}

export function openDirectEditForTarget(target, hooks) {
  if (!directEditState.clickToEditEnabled) return;
  directEditState.target = target;
  directEditState.open = true;
  hooks.onEnsureWritableManuscript();
  hooks.onRerenderModals();
}

export function renderDirectEditModal(hooks) {
  if (!directEditState.open || !directEditState.target) return null;
  const d = hooks.getData();
  if (!d) return null;
  const tgt = directEditState.target;
  const region = tgt.region || 'title';

  const close = () => {
    directEditState.open = false;
    directEditState.target = null;
    hooks.onRerenderModals();
  };

  let undoPushed = false;
  const notifyEdit = (pathArr = ['title'], immediate = false) => {
    if (!undoPushed) {
      hooks.pushUndo(`미리보기 직접 편집 (${region})`);
      undoPushed = true;
    }
    hooks.onChanged(pathArr, immediate ? { structure: true } : undefined);
  };

  const regionTitles = {
    title: '제목 · 부제 · 상단 머리말 수정',
    hero: '대표 이미지 · 초점 · 밝기 · 권리 확인',
    when: '행사 일시 · 표시 문구 수정',
    venue: '개최 장소 · 호실 · 지도 검색어 수정',
    speakers: '선택한 발표자 · 강연 정보 수정',
    program: '선택한 프로그램 세션 수정',
    registration: '참가 신청 · 참가비 · 마감일 · 링크 수정',
    about: '행사 소개글 수정',
    contact: '문의처 수정',
  };

  const body = h('div', { class: 'de-modal-body' });
  let fullJumpPath = 'title';

  if (region === 'title') {
    fullJumpPath = 'title';
    body.appendChild(biInputRow('제목 위 작은 문구 (주최·회차)', d, 'kicker', false, () => notifyEdit(['kicker'])));
    body.appendChild(biInputRow('행사 제목 (필수)', d, 'title', true, () => notifyEdit(['title'])));
    body.appendChild(biInputRow('부제 (선택)', d, 'subtitle', false, () => notifyEdit(['subtitle'])));
    body.appendChild(biInputRow('주최 · 주관 기관', d, 'host', false, () => notifyEdit(['host'])));
  } else if (region === 'hero') {
    fullJumpPath = 'hero.image';
    if (!d.editorial_design || typeof d.editorial_design !== 'object') d.editorial_design = {};
    const eo = d.editorial_design;
    const fp = Array.isArray(eo.focal_point) ? eo.focal_point : [0.5, 0.46];
    const fxPct = Math.round((fp[0] <= 1 ? fp[0] * 100 : fp[0]));
    const fyPct = Math.round((fp[1] <= 1 ? fp[1] * 100 : fp[1]));
    const brightVal = Number(eo.photo_brightness || 1.0);
    const scrimVal = Number(eo.photo_scrim || 0);
    const fitVal = eo.photo_fit || 'cover';
    const curImg = (d.hero && d.hero.image) || '';
    const isApproved = d.photo_rights === 'approved' || (d.photo_rights && typeof d.photo_rights === 'object' && curImg && d.photo_rights[curImg] && d.photo_rights[curImg].status === 'approved');

    const upInput = h('input', {
      type: 'file',
      accept: 'image/*',
      class: 'hidden-file',
      onchange: async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!f) return;
        await hooks.onUploadCustomHeroFile(f);
        hooks.onRerenderModals();
      },
    });

    body.appendChild(h('div', { class: 'de-field-block' }, [
      h('span', { class: 'de-field-lbl', text: '1. 대표 이미지 방식 선택 (클릭 즉시 반영)' }),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin:6px 0 8px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm',
          text: '내 사진 파일 올리기',
          onclick: () => upInput.click(),
        }),
        upInput,
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          text: '사진 없는 타이포 표지',
          onclick: () => {
            hooks.pushUndo('대표 사진 제거 · 타이포 전환');
            d.hero = { image: '', credit: { ko: '', en: '' } };
            eo._explicit_no_photo = true;
            eo.visual_mode = 'typographic';
            hooks.onChanged(['hero'], { structure: true });
            hooks.onRerenderModals();
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          text: '기하 도판 · 픽토그램 ($0)',
          onclick: () => {
            hooks.pushUndo('기하 도판 표지 전환');
            d.hero = { image: '', credit: { ko: '', en: '' } };
            delete eo._explicit_no_photo;
            eo.visual_mode = 'illustration';
            hooks.onChanged(['editorial_design'], { structure: true });
            hooks.onRerenderModals();
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          text: 'FactChat AI 그림 생성 →',
          onclick: () => {
            close();
            hooks.onJumpToHeroAiStudio();
          },
        }),
      ]),
      h('span', { class: 'de-sub-caption', text: '기본 제공 고화질 학술 샘플 사진 8종' }),
      h('div', { class: 'home-quick-photo-grid', style: 'margin-top:6px' }, QUICK_PHOTOS_8.map((ph) =>
        h('button', {
          type: 'button',
          class: 'home-quick-photo-btn' + (curImg.includes(ph.id) ? ' is-on' : ''),
          title: `${ph.label} 적용`,
          onclick: async () => {
            await hooks.onPickSamplePhoto(ph);
            hooks.onRerenderModals();
          },
        }, [h('img', { src: ph.src, alt: ph.label })])
      )),
    ]));

    // Focal point, fit, brightness, overlay scrim
    const mkRange = (lbl, min, max, step, val, onVal) => {
      const valSpan = h('span', { class: 'de-range-val', text: String(val) });
      const rng = h('input', {
        type: 'range', min: String(min), max: String(max), step: String(step), value: String(val),
        style: 'width:100%',
        oninput: () => {
          valSpan.textContent = rng.value;
          onVal(Number(rng.value));
        },
      });
      return h('label', { class: 'de-range-row' }, [
        h('div', { style: 'display:flex;justify-content:space-between;font-size:12.3px' }, [h('span', { text: lbl }), valSpan]),
        rng,
      ]);
    };

    body.appendChild(h('div', { class: 'de-field-block' }, [
      h('span', { class: 'de-field-lbl', text: '2. 사진 구도 · 초점 위치 · 밝기 및 오버레이 조정' }),
      h('div', { class: 'row', style: 'gap:6px;margin:4px 0 8px' }, [
        ['cover', '영역에 꽉 채우기 (권장)'],
        ['contain', '사진 전체 비율 유지'],
      ].map(([fId, fLbl]) => h('button', {
        type: 'button',
        class: 'mini' + (fitVal === fId ? '' : ' ghost'),
        text: fLbl,
        onclick: () => {
          eo.photo_fit = fId;
          notifyEdit(['editorial_design'], true);
          hooks.onRerenderModals();
        },
      }))),
      h('div', { class: 'de-bi-grid' }, [
        mkRange('가로 초점 위치 (%)', 0, 100, 1, fxPct, (v) => {
          const curY = Array.isArray(eo.focal_point) ? eo.focal_point[1] : 0.46;
          eo.focal_point = [Number((v / 100).toFixed(2)), curY];
          notifyEdit(['editorial_design'], false);
        }),
        mkRange('세로 초점 위치 (%)', 0, 100, 1, fyPct, (v) => {
          const curX = Array.isArray(eo.focal_point) ? eo.focal_point[0] : 0.5;
          eo.focal_point = [curX, Number((v / 100).toFixed(2))];
          notifyEdit(['editorial_design'], false);
        }),
        mkRange('사진 밝기 (0.5 ~ 1.4)', 0.5, 1.4, 0.05, brightVal, (v) => {
          eo.photo_brightness = v;
          notifyEdit(['editorial_design'], false);
        }),
        mkRange('어두운 오버레이 농도 (0 ~ 0.75)', 0, 0.75, 0.05, scrimVal, (v) => {
          eo.photo_scrim = v;
          notifyEdit(['editorial_design'], false);
        }),
      ]),
    ]));

    if (!d.hero) d.hero = { image: '', credit: { ko: '', en: '' } };
    body.appendChild(biInputRow('사진 출처 · 저작권 표기 (선택)', d.hero, 'credit', false, () => notifyEdit(['hero', 'credit'])));

    const rightsCb = h('input', { type: 'checkbox', checked: isApproved ? 'checked' : null });
    rightsCb.checked = Boolean(isApproved);
    rightsCb.addEventListener('change', () => {
      if (rightsCb.checked) {
        d.photo_rights = 'approved';
        if (curImg) {
          if (!d._asset_rights || typeof d._asset_rights !== 'object') d._asset_rights = {};
          d._asset_rights[curImg] = { status: 'approved', confirmed_by_user: true };
        }
      } else {
        d.photo_rights = 'review_pending';
      }
      notifyEdit(['photo_rights'], true);
    });
    body.appendChild(h('label', { class: 'de-rights-box' }, [
      rightsCb,
      h('span', { text: '공개 홈페이지 게시 전 이 이미지의 저작권 및 인물 초상권 사용 허가를 확인했습니다. (미체크 시 편집 미리보기에서만 보이며 공개 파일에서는 안전하게 제외됩니다)' }),
    ]));
  } else if (region === 'when') {
    fullJumpPath = 'dates.start';
    if (!d.dates) d.dates = { start: '', end: '', display: { ko: '', en: '' } };
    const stIn = h('input', { type: 'date', class: 'f-input', value: d.dates.start || '' });
    const edIn = h('input', { type: 'date', class: 'f-input', value: d.dates.end || '' });
    stIn.addEventListener('change', () => { d.dates.start = stIn.value; notifyEdit(['dates', 'start'], true); });
    edIn.addEventListener('change', () => { d.dates.end = edIn.value; notifyEdit(['dates', 'end'], true); });
    body.appendChild(h('div', { class: 'de-bi-grid' }, [
      h('label', { class: 'de-sub-lbl' }, [h('small', { text: '시작일' }), stIn]),
      h('label', { class: 'de-sub-lbl' }, [h('small', { text: '종료일' }), edIn]),
    ]));
    body.appendChild(biInputRow('화면에 표시할 일시·시간 문구', d.dates, 'display', false, () => notifyEdit(['dates', 'display'])));
  } else if (region === 'venue') {
    fullJumpPath = 'venue.name';
    if (!d.venue) d.venue = { name: { ko: '', en: '' }, room: { ko: '', en: '' }, address: { ko: '', en: '' }, map_query: '' };
    body.appendChild(biInputRow('개최 기관·건물명 (필수)', d.venue, 'name', false, () => notifyEdit(['venue', 'name'])));
    body.appendChild(biInputRow('세부 호실·강연장', d.venue, 'room', false, () => notifyEdit(['venue', 'room'])));
    body.appendChild(biInputRow('주소', d.venue, 'address', false, () => notifyEdit(['venue', 'address'])));
    const mq = h('input', { type: 'text', class: 'f-input', placeholder: '예: 서울대학교 상산수리과학관', value: d.venue.map_query || '' });
    mq.addEventListener('input', () => { d.venue.map_query = mq.value; notifyEdit(['venue', 'map_query']); });
    body.appendChild(h('label', { class: 'de-field-block' }, [h('span', { class: 'de-field-lbl', text: '지도 검색어 (구글 지도 바로가기 연결)' }), mq]));
  } else if (region === 'speakers') {
    if (!Array.isArray(d.speakers)) d.speakers = [];
    let sIdx = Number.isInteger(tgt.speakerIdx) && tgt.speakerIdx >= 0 && tgt.speakerIdx < d.speakers.length ? tgt.speakerIdx : 0;
    if (!d.speakers.length) {
      d.speakers.push({ id: 'spk-1', name: { ko: '', en: '' }, group: { ko: '초청 연사', en: 'Invited Speaker' }, affiliation: { ko: '', en: '' }, title: { ko: '', en: '' }, abstract: { ko: '', en: '' }, url: '' });
      sIdx = 0;
    }
    fullJumpPath = `speakers.${sIdx}`;
    const sp = d.speakers[sIdx];
    body.appendChild(biInputRow('연사 구분 (예: 기조강연 / 초청 연사)', sp, 'group', false, () => notifyEdit(['speakers', String(sIdx), 'group'])));
    body.appendChild(biInputRow('발표자 성명', sp, 'name', false, () => notifyEdit(['speakers', String(sIdx), 'name'])));
    body.appendChild(biInputRow('소속 기관 · 직함', sp, 'affiliation', false, () => notifyEdit(['speakers', String(sIdx), 'affiliation'])));
    body.appendChild(biInputRow('발표 제목', sp, 'title', false, () => notifyEdit(['speakers', String(sIdx), 'title'])));
    body.appendChild(biInputRow('발표 초록', sp, 'abstract', true, () => notifyEdit(['speakers', String(sIdx), 'abstract'])));
    const urlIn = h('input', { type: 'url', class: 'f-input', placeholder: 'https://...', value: sp.url || '' });
    urlIn.addEventListener('input', () => { sp.url = urlIn.value.trim(); notifyEdit(['speakers', String(sIdx), 'url']); });
    body.appendChild(h('label', { class: 'de-field-block' }, [h('span', { class: 'de-field-lbl', text: '연구자 홈페이지 링크 (선택)' }), urlIn]));
    body.appendChild(h('div', { class: 'row', style: 'justify-content:space-between;margin-top:8px' }, [
      h('button', {
        type: 'button', class: 'btn-sm ghost', text: '+ 새 발표자 추가',
        onclick: () => {
          d.speakers.push({ id: `spk-${d.speakers.length + 1}`, name: { ko: '새 발표자', en: '' }, affiliation: { ko: '', en: '' }, title: { ko: '', en: '' }, abstract: { ko: '', en: '' } });
          directEditState.target.speakerIdx = d.speakers.length - 1;
          notifyEdit(['speakers'], true);
          hooks.onRerenderModals();
        },
      }),
      d.speakers.length > 1 ? h('button', {
        type: 'button', class: 'mini ghost', style: 'color:#b91c1c', text: '이 발표자 삭제',
        onclick: () => {
          d.speakers.splice(sIdx, 1);
          directEditState.target.speakerIdx = 0;
          notifyEdit(['speakers'], true);
          hooks.onRerenderModals();
        },
      }) : null,
    ]));
  } else if (region === 'program') {
    if (!Array.isArray(d.program) || !d.program.length) {
      const defDate = (d.dates && d.dates.start) || '2027-05-14';
      d.program = [{ date: defDate, label: { ko: defDate, en: defDate }, items: [{ time: '10:00–11:00', kind: 'talk', title: { ko: '새 발표 세션', en: '' }, room: { ko: '', en: '' } }] }];
    }
    const dIdx = Number.isInteger(tgt.dayIdx) && tgt.dayIdx >= 0 && tgt.dayIdx < d.program.length ? tgt.dayIdx : 0;
    const dayObj = d.program[dIdx];
    if (!Array.isArray(dayObj.items) || !dayObj.items.length) {
      dayObj.items = [{ time: '10:00–11:00', kind: 'talk', title: { ko: '새 세션', en: '' }, room: { ko: '', en: '' } }];
    }
    const iIdx = Number.isInteger(tgt.itemIdx) && tgt.itemIdx >= 0 && tgt.itemIdx < dayObj.items.length ? tgt.itemIdx : 0;
    fullJumpPath = `program.${dIdx}.items.${iIdx}`;
    const item = dayObj.items[iIdx];

    const tmIn = h('input', { type: 'text', class: 'f-input', placeholder: '예: 14:00–15:00', value: item.time || '' });
    tmIn.addEventListener('input', () => { item.time = tmIn.value; notifyEdit(['program', String(dIdx), 'items', String(iIdx), 'time']); });

    const kindSel = h('select', { class: 'f-input' }, SESSION_17_OPTIONS.map(([val, lbl]) =>
      h('option', { value: val, text: lbl, selected: (item.kind || 'talk') === val ? 'selected' : null })
    ));
    kindSel.value = item.kind || 'talk';
    kindSel.addEventListener('change', () => {
      item.kind = kindSel.value;
      notifyEdit(['program', String(dIdx), 'items', String(iIdx), 'kind'], true);
      hooks.onRerenderModals();
    });

    const spkOpts = [['', '(연사 미지정 / 일반 일정)']].concat(
      (d.speakers || []).filter((s) => s && s.id).map((s) => [s.id, `${(s.name && (s.name.ko || s.name.en)) || s.id}`])
    );
    const spkSel = h('select', { class: 'f-input' }, spkOpts.map(([val, lbl]) =>
      h('option', { value: val, text: lbl })
    ));
    spkSel.value = item.speaker_id || '';
    spkSel.addEventListener('change', () => { item.speaker_id = spkSel.value; notifyEdit(['program', String(dIdx), 'items', String(iIdx), 'speaker_id'], true); });

    body.appendChild(h('div', { class: 'de-bi-grid' }, [
      h('label', { class: 'de-sub-lbl' }, [h('small', { text: '시간 (HH:MM–HH:MM)' }), tmIn]),
      h('label', { class: 'de-sub-lbl' }, [h('small', { text: '세션 유형 (17종)' }), kindSel]),
    ]));
    if (item.kind === 'custom') {
      body.appendChild(biInputRow('사용자 지정 유형 표시명', item, 'custom_kind_label', false, () => notifyEdit(['program'])));
    }
    body.appendChild(biInputRow('세션 · 발표 제목', item, 'title', false, () => notifyEdit(['program', String(dIdx), 'items', String(iIdx), 'title'])));
    body.appendChild(h('label', { class: 'de-field-block' }, [h('span', { class: 'de-field-lbl', text: '발표자 연결' }), spkSel]));
    body.appendChild(biInputRow('장소 · 분과 호실 (트랙)', item, 'room', false, () => notifyEdit(['program', String(dIdx), 'items', String(iIdx), 'room'])));
    body.appendChild(h('div', { class: 'row', style: 'justify-content:space-between;margin-top:8px' }, [
      h('button', {
        type: 'button', class: 'btn-sm ghost', text: '+ 바로 아래에 새 일정 추가',
        onclick: () => {
          dayObj.items.splice(iIdx + 1, 0, { time: '15:00–16:00', kind: 'talk', title: { ko: '새 세션', en: '' }, room: { ko: '', en: '' } });
          directEditState.target.itemIdx = iIdx + 1;
          notifyEdit(['program'], true);
          hooks.onRerenderModals();
        },
      }),
      dayObj.items.length > 1 ? h('button', {
        type: 'button', class: 'mini ghost', style: 'color:#b91c1c', text: '이 일정 삭제',
        onclick: () => {
          dayObj.items.splice(iIdx, 1);
          directEditState.target.itemIdx = Math.max(0, iIdx - 1);
          notifyEdit(['program'], true);
          hooks.onRerenderModals();
        },
      }) : null,
    ]));
  } else if (region === 'registration') {
    fullJumpPath = 'registration.form_url';
    if (!d.registration) d.registration = { status: 'auto', timezone: 'Asia/Seoul', fee: { ko: '', en: '' } };
    const r = d.registration;
    const stSel = h('select', { class: 'f-input' }, [
      ['auto', '마감일 기준 자동 전환 (권장)'],
      ['open', '지금 접수 중'],
      ['extended', '마감 연장 접수 중'],
      ['soon', '접수 준비 중'],
      ['closed', '접수 마감'],
      ['not_required', '사전 신청 없음 (현장 자유 참석)'],
    ].map(([v, l]) => h('option', { value: v, text: l })));
    stSel.value = r.status || 'auto';
    stSel.addEventListener('change', () => { r.status = stSel.value; notifyEdit(['registration', 'status'], true); });

    const dlIn = h('input', { type: 'date', class: 'f-input', value: r.deadline || '' });
    dlIn.addEventListener('change', () => { r.deadline = dlIn.value; notifyEdit(['registration', 'deadline'], true); });

    const urlIn = h('input', { type: 'url', class: 'f-input', placeholder: 'https://forms.gle/... (참가자용 공개 신청서 링크)', value: r.form_url || '' });
    urlIn.addEventListener('input', () => { r.form_url = urlIn.value.trim(); notifyEdit(['registration', 'form_url']); });

    body.appendChild(h('div', { class: 'de-bi-grid' }, [
      h('label', { class: 'de-sub-lbl' }, [h('small', { text: '접수 상태' }), stSel]),
      h('label', { class: 'de-sub-lbl' }, [h('small', { text: '신청 마감일' }), dlIn]),
    ]));
    body.appendChild(biInputRow('참가비 안내 (예: 무료 · 사전등록 필수)', r, 'fee', false, () => notifyEdit(['registration', 'fee'])));
    body.appendChild(h('label', { class: 'de-field-block' }, [
      h('span', { class: 'de-field-lbl', text: 'Google Forms 등 온라인 신청 링크 (주의: 관리자 /edit 나 응답 시트 주소 금지)' }),
      urlIn,
    ]));
  } else if (region === 'about') {
    fullJumpPath = 'about';
    body.appendChild(biInputRow('행사 소개 · 취지', d, 'about', true, () => notifyEdit(['about'])));
  } else if (region === 'contact') {
    fullJumpPath = 'contact';
    if (!Array.isArray(d.contact) || !d.contact.length) d.contact = [{ name: { ko: '', en: '' }, role: { ko: '', en: '' }, email: '', phone: '' }];
    const c0 = d.contact[0];
    body.appendChild(biInputRow('담당 부서 · 사무국명', c0, 'name', false, () => notifyEdit(['contact', '0', 'name'])));
    const emIn = h('input', { type: 'email', class: 'f-input', placeholder: '공개 시 스팸 방지 확인코드로 자동 보호됩니다', value: c0.email || '' });
    emIn.addEventListener('input', () => { c0.email = emIn.value.trim(); notifyEdit(['contact', '0', 'email']); });
    body.appendChild(h('label', { class: 'de-field-block' }, [h('span', { class: 'de-field-lbl', text: '문의 이메일 (공개본 평문 노출 0건 자동 보호)' }), emIn]));
  }

  return h('div', {
    class: 'studio-modal-backdrop de-modal-backdrop',
    id: 'direct-edit-modal-backdrop',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'direct-edit-modal-title',
    onclick: (ev) => { if (ev.target === ev.currentTarget) close(); },
  }, [
    h('div', { class: 'de-modal-card', id: 'direct-edit-modal' }, [
      h('header', { class: 'de-modal-head' }, [
        h('div', {}, [
          h('span', { class: 'starter-eyebrow', text: '미리보기 클릭 직접 편집 · 선택한 영역만 즉시 반영' }),
          h('h3', { id: 'direct-edit-modal-title', style: 'margin:2px 0 0;font-size:18px', text: regionTitles[region] || '선택 영역 수정' }),
        ]),
        h('div', { class: 'row', style: 'gap:6px;margin:0' }, [
          h('button', {
            type: 'button',
            class: 'mini ghost',
            text: '왼쪽 전체 입력칸 열기 →',
            onclick: () => {
              close();
              hooks.onJumpToPath(fullJumpPath);
            },
          }),
          h('button', { type: 'button', class: 'btn-sm', id: 'btn-close-direct-edit', text: '완료', onclick: close }),
        ]),
      ]),
      body,
    ]),
  ]);
}
