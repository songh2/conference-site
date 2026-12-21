// conference.json 입력 양식 정의 — 항목 이름·뜻은 references/schema.md 와 같다.
// type: text, textarea, number, date, select, check, bi(한/영 한 줄), bitext(한/영 여러 줄),
//       group(하위 항목), list(반복 항목), bilist(한/영 문구 목록), asset(파일 올리기),
//       speakerRef(연사 연결), days(참석일 선택), slides(발표자료), theme(배색)

const KIND = [
  ['keynote', '기조강연 (Keynote)'],
  ['invited', '초청강연 (Invited Talk)'],
  ['talk', '연구발표 (Research Talk)'],
  ['poster', '포스터 발표 (Poster Session)'],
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
  ['session', '주제 세션 표제 (픽토그램 자동 연결)'],
  ['part', '부(Part) 표제 (보조 삽화 연결)'],
  ['meal', '식사 (호환)'],
  ['social', '만찬·친교 (호환)'],
  ['meeting', '회의 (호환)'],
  ['other', '기타 (호환)'],
];
const ROUTE_ICONS = [['subway', '지하철'], ['bus', '버스'], ['taxi', '택시'], ['plane', '공항·비행기'], ['walk', '도보'], ['pin', '기타 (위치 핀)']];
const ROUTE_ICON_LABEL = Object.fromEntries(ROUTE_ICONS);
export const ACADEMIC_12_WEB_STYLES = [
  ['tpl-01-invited-lecture', '학회 템플릿 01 · 초청강연형 (단일 석학 · 비대칭 명조)'],
  ['tpl-02-intensive-course', '학회 템플릿 02 · 하루 집중 강의형 (강의 개요 · 준비물 · 모듈)'],
  ['tpl-03-lecture-series', '학회 템플릿 03 · 연속 특강형 (다회차 시리즈 원장)'],
  ['tpl-04-dept-seminar', '학회 템플릿 04 · 연구실·학과 세미나형 (스위스 브로드시트)'],
  ['tpl-05-speaker-workshop', '학회 템플릿 05 · 연사 중심 워크숍형 (추천 · 연사·주제 우선)'],
  ['tpl-06-joint-symposium', '학회 템플릿 06 · 대학 간 공동 심포지엄형 (추천 · 양교 동등 마스트헤드)'],
  ['tpl-07-timetable-conference', '학회 템플릿 07 · 시간표 중심 학술대회형 (추천 · 시간표 즉시 진입)'],
  ['tpl-08-registration-workshop', '학회 템플릿 08 · 참가 신청 중심 워크숍형 (신청 조건 · 준비물 우선)'],
  ['tpl-09-annual-meeting', '학회 템플릿 09 · 정기학술대회 및 정기총회형 (부문 기한 · 총회 분리)'],
  ['tpl-10-bilateral-conference', '학회 템플릿 10 · 국제 교류 학회형 (한·영 병기 · 기준 시간대)'],
  ['tpl-11-large-congress', '학회 템플릿 11 · 대규모 국제학술대회형 (다트랙 컨벤션 · 기한 보드)'],
  ['tpl-12-premium-international', '학회 템플릿 12 · 프리미엄 국제 콘퍼런스형 (플래그십 국제학회)'],
];

export const NEW_WEB_STYLES = [
  ['editorial', '편집 디자인 3.0 · 실사진/활자 독립 조판 (권장)'],
  ['scene', '행사 맞춤 대표 장면 · 편집 조판 (v2 기본)'],
  ['form-study', '호환 A · 연구의 형태 (시간축 · 규칙 선 작도)'],
  ['editorial-index', '호환 B · 학술지 표지 (목차형 · 명조 표지)'],
  ['field-forum', '호환 C · 현장 중심 (날짜 탐색 · 대표 사진)'],
];

export const LEGACY_WEB_SAMPLE_IDS = [
  'kias-symposia', 'fomas-editorial', 'fepw-international',
  'qisk-society', 'husnu-monograph', 'dgt-modern', 'icbbs-congress',
];

export const WEB_STYLES = [
  ...ACADEMIC_12_WEB_STYLES,
  ...NEW_WEB_STYLES,
  ['default', '기본 4탭 표준형 (홈·프로그램·등록·오시는 길)'],
  ['kias-symposia', '기존 샘플 1 · KIAS 심포지엄 다크 배너형'],
  ['fomas-editorial', '기존 샘플 2 · FoMAS 에디토리얼 매거진형'],
  ['fepw-international', '기존 샘플 3 · 국제 워크숍 스플릿 히어로형'],
  ['qisk-society', '기존 샘플 4 · 정기학술대회 포털·트랙형'],
  ['husnu-monograph', '기존 샘플 5 · 공동 심포지엄 모노그래프형'],
  ['dgt-modern', '기존 샘플 6 · 현대 기하·역학 테셀레이션형'],
  ['icbbs-congress', '기존 샘플 7 · ICBBS 국제 학술대회 컨벤션형'],
];

export const POSTER_LAYOUTS = [
  ['auto', '자동 추천 (홈페이지 장면과 통일)'],
  ['editorial', '편집 디자인 3.0 · 매체별 A2 교정본 포스터'],
  ['scene', '행사 맞춤 장면 포스터 (세로 인쇄 재조판)'],
  ['qisk-landmark', '학술 샘플 1 · 정기학술대회 랜드마크형'],
  ['husnu-watercolor', '학술 샘플 2 · 공동 심포지엄 수채 일러스트형'],
  ['cm2la-colloquium', '학술 샘플 3 · 4강 콜로키움 카드 그리드형'],
  ['kias-blueprint', '학술 샘플 4 · 대중강연 가로형 블루프린트'],
  ['minds-orbit', '학술 샘플 5 · 다크 궤도 & 신청·안내 이중 QR형'],
  ['society-plenary', '학술 샘플 6 · 기조·수상 강연 인물 그리드형'],
  ['dgt-tessellation', '학술 샘플 7 · 테셀레이션 아트워크 명단형'],
  ['program', '기본 · 일정표형'],
  ['speakers', '기본 · 연사형'],
  ['lecture', '기본 · 강연형 (1인)'],
  ['photo', '기본 · 사진형'],
  ['classic', '기본 · 명단형 (흰 바탕·국제 워크숍)'],
];

export const POSTER_SIZES = [
  ['A2', 'A2 (420×594mm · 학회 표준)'],
  ['A1', 'A1 (594×841mm · 대형 현수막/입간판)'],
  ['A3', 'A3 (297×420mm · 게시판용)'],
  ['A4', 'A4 (210×297mm · 공문 첨부용)'],
  ['WIDE_PRINT', '가로형 와이드 인쇄 (420×221mm · 대중강연 4번 권장)'],
  ['WIDE_WEB', '가로형 웹 배너 (1600×840px 비율)'],
];

const tl = (o) => (o && typeof o === 'object' ? (o.ko || o.en || '') : (o || ''));

export const TABS = [
  { id: 'start', title: '시작하기', icon: '①', custom: 'start' },
  {
    id: 'basic', title: '기본 정보', icon: '②', fields: [
      { type: 'bi', key: 'title', label: '행사명', required: true, multiline: true, help: '줄을 바꾸면 화면에서도 줄이 바뀝니다.' },
      { type: 'text', key: 'slug', label: '주소용 이름 (slug)', required: true, placeholder: '예: ntc2027', help: '영문 소문자·숫자·하이픈만. GitHub 저장소 이름과 홈페이지 주소가 됩니다.' },
      { type: 'bi', key: 'short_title', label: '짧은 이름', help: '화면 왼쪽 위에 나옵니다. 비우면 행사명.' },
      { type: 'bi', key: 'subtitle', label: '부제', help: '제목 아래 한 줄' },
      { type: 'bi', key: 'kicker', label: '제목 위 작은 문구', placeholder: '서울대학교 · 2027년 2월' },
      {
        type: 'group', key: 'dates', label: '일시', fields: [
          { type: 'date', key: 'start', label: '시작일', required: true },
          { type: 'date', key: 'end', label: '종료일' },
          { type: 'bi', key: 'display', label: '화면에 보일 일시 문구', placeholder: '2027년 2월 11일(목) 오후 2시 – 12일(금) 낮 12시 30분', help: '비우면 날짜만 표시됩니다(시각이 중요하면 채우세요).' },
        ],
      },
      {
        type: 'group', key: 'venue', label: '장소 및 오시는 길', fields: [
          { type: 'bi', key: 'name', label: '기관명', required: true, placeholder: '서울대학교' },
          { type: 'bi', key: 'room', label: '건물·호실', placeholder: '129동(상산수리과학관) 101호' },
          { type: 'bi', key: 'address', label: '주소' },
          { type: 'text', key: 'map_query', label: '지도 검색어 (좌표 없이 지도 넣기)', placeholder: '예: 서울대학교 상산수리과학관', help: '장소 이름을 적으면 위도·경도를 찾지 않아도 오시는 길 탭에 구글 지도가 바로 삽입됩니다.' },
          { type: 'text', key: 'map_url', label: '지도 바로가기 링크 (선택)', placeholder: '네이버 지도 또는 구글 지도 공유 주소' },
          { type: 'text', key: 'campus_map_url', label: '캠퍼스 배치도 링크 (선택)', placeholder: '공식 캠퍼스 지도 페이지나 PDF 주소', help: '넣으면 장소 안내 카드에 "캠퍼스 지도 (PDF)" 버튼이 생깁니다.' },
          { type: 'bitext', key: 'directions', label: '오시는 길 머리말 (교통·주차 안내)', help: '빈 줄로 문단을 나눕니다. 경로 카드가 있으면 카드 위 안내 문단으로 표시됩니다.' },
          {
            type: 'list', key: 'routes', label: '오시는 방법 경로 카드 (교통수단별 단계 안내)', addLabel: '경로 카드 추가',
            help: '지하철·버스·택시·공항버스 등 이동 경로를 단계별 카드로 보여 줍니다. 공식 안내에서 확인한 사실만 적으세요.',
            summary: (r) => [ROUTE_ICON_LABEL[r.icon], tl(r.title)].filter(Boolean).join(' · ') || '새 경로 카드',
            newItem: () => ({
              icon: 'subway', title: { ko: '', en: '' }, subtitle: { ko: '', en: '' },
              steps: [{ ko: '', en: '' }], note: { ko: '', en: '' },
              source: '', source_label: { ko: '', en: '' },
              card: { label: { ko: '', en: '' }, text: { ko: '', en: '' } },
            }),
            item: [
              { type: 'select', key: 'icon', label: '교통수단 아이콘', options: ROUTE_ICONS },
              { type: 'bi', key: 'title', label: '경로 제목', required: true, placeholder: '지하철 2호선 서울대입구역에서' },
              { type: 'bi', key: 'subtitle', label: '소요 시간·요약 (선택)', placeholder: '약 20분 · 3번 출구 시내버스 환승' },
              { type: 'bilist', key: 'steps', label: '이동 순서 (단계별 안내)', addLabel: '단계 추가', placeholder: '3번 출구로 나와 관악02·5511번 버스 승차', help: '한 단계씩 순서대로 적습니다 (최소 1단계 필수).' },
              { type: 'bi', key: 'note', label: '보충 안내 (선택)', placeholder: '출퇴근 시간대에는 배차 간격이 달라질 수 있습니다.' },
              { type: 'text', key: 'source', label: '출처 링크 (권장)', placeholder: '학교·운송사 공식 안내 웹 주소', help: '학교·운송사 공식 안내 페이지 주소를 적으면 방문자가 직접 확인할 수 있습니다.' },
              { type: 'bi', key: 'source_label', label: '출처 표시 이름 (선택)', placeholder: '서울대학교 관악캠퍼스 찾아오시는 길' },
              {
                type: 'group', key: 'card', label: '택시 기사님께 보여 드릴 안내 칸 (선택)', collapsible: true, fields: [
                  { type: 'bi', key: 'label', label: '안내 칸 제목', placeholder: '택시 기사님께 / Show to taxi driver' },
                  { type: 'bitext', key: 'text', label: '보여 드릴 문구', placeholder: '서울대학교 129동(상산수리과학관) 앞에 세워 주세요.' },
                ],
              },
            ],
          },
          {
            type: 'group', key: 'campus_map', label: '캠퍼스 안 길 안내 그림·범례 (선택)', collapsible: true, fields: [
              { type: 'asset', key: 'src', label: '캠퍼스 안내 그림', accept: 'image/*', dir: '', fixedName: 'campus-map', help: '직접 그린 경로 그림이나 사용 권한이 확인된 배치도만 올리세요.' },
              { type: 'bi', key: 'caption', label: '그림 설명 (선택)', placeholder: '순환버스 정류장에서 129동 입구까지 도보 약 5분' },
              {
                type: 'list', key: 'legend', label: '색상 범례 (선택)', addLabel: '범례 추가',
                summary: (l) => [l.color, tl(l.label)].filter(Boolean).join(' · ') || '새 범례',
                newItem: () => ({ color: '#1b3b86', label: { ko: '', en: '' } }),
                item: [
                  { type: 'color', key: 'color', label: '표시 색' },
                  { type: 'bi', key: 'label', label: '범례 설명', placeholder: '도보 이동 경로 / Walking route' },
                ],
              },
            ],
          },
          {
            type: 'group', key: null, id: 'coords', label: '위도·경도 좌표로 지도 넣기 (선택 — 위 지도 검색어를 쓰면 비워 두세요)', collapsible: true, fields: [
              { type: 'number', key: 'lat', label: '위도 (선택)', help: '구글 지도에서 건물을 오른쪽 클릭하면 맨 위에 나오는 두 숫자 중 앞의 값입니다. 넣으면 OpenStreetMap 지도가 삽입됩니다.' },
              { type: 'number', key: 'lng', label: '경도 (선택)', help: '위도와 경도는 둘 다 넣거나 둘 다 비워야 합니다.' },
            ],
          },
        ],
      },
      { type: 'bi', key: 'host', label: '주최·주관' },
      { type: 'bitext', key: 'about', label: '소개글', help: '빈 줄로 문단을 나눕니다. 자료에 없으면 비워 두세요(지어내지 않기).' },
      { type: 'select', key: 'lang_default', label: '처음 열 때 언어', options: [['ko', '한국어'], ['en', 'English']] },
      { type: 'text', key: 'site_url', label: '공개된 홈페이지 주소', placeholder: 'https://아이디.github.io/저장소이름/', help: 'GitHub Pages에 올린 뒤 생기는 주소. 포스터 QR 코드에 쓰입니다.' },
      { type: 'date', key: 'updated', label: '최종 수정일', help: '화면 맨 아래 "최종 수정"에 표시' },
    ],
  },
  {
    id: 'program', title: '프로그램', icon: '③', fields: [
      {
        type: 'list', key: 'program', label: '날짜별 일정', addLabel: '날짜 추가',
        summary: (d) => [d.date, tl(d.label)].filter(Boolean).join(' · ') || '새 날짜',
        newItem: () => ({ date: '', label: { ko: '', en: '' }, tentative: false, note: { ko: '', en: '' }, items: [] }),
        item: [
          { type: 'date', key: 'date', label: '날짜' },
          { type: 'bi', key: 'label', label: '날짜 제목', placeholder: '2월 11일(목) · 1일차', help: '비우면 날짜로 자동' },
          { type: 'check', key: 'tentative', label: '이 날은 예정(미확정)입니다' },
          { type: 'bi', key: 'note', label: '날짜 안내 문구' },
          {
            type: 'list', key: 'items', label: '시간표', addLabel: '항목 추가',
            summary: (it) => [it.time, tl(it.title)].filter(Boolean).join('  ') || '새 항목',
            newItem: () => ({ time: '', title: { ko: '', en: '' }, speaker_id: '', speaker: { ko: '', en: '' }, kind: 'talk', tentative: false }),
            item: [
              { type: 'text', key: 'time', label: '시간', placeholder: '14:00–15:00' },
              { type: 'bi', key: 'title', label: '내용', placeholder: '강연' },
              { type: 'select', key: 'kind', label: '종류', options: KIND, help: '등록·휴식·식사·만찬은 표에서 연하게 보입니다.' },
              { type: 'speakerRef', key: 'speaker_id', label: '연사 연결', help: '연결하면 강연 제목과 초록 카드가 자동으로 이어집니다.' },
              { type: 'bi', key: 'speaker', label: '발표자 (직접 입력)', help: '연사 연결이 없을 때만 보입니다.' },
              { type: 'bi', key: 'note', label: '비고' },
              { type: 'check', key: 'tentative', label: '예정(미확정)' },
            ],
          },
        ],
      },
    ],
  },
  {
    id: 'speakers', title: '연사·초록', icon: '④', custom: 'speakers', fields: [
      {
        type: 'list', key: 'speakers', label: '연사', addLabel: '연사 추가',
        summary: (s) => [tl(s.name), tl(s.affiliation)].filter(Boolean).join(' · ') || '새 연사',
        newItem: () => ({ id: '', name: { ko: '', en: '' }, affiliation: { ko: '', en: '' }, title: { ko: '', en: '' }, abstract: { ko: '', en: '' }, slides: '', url: '', email: '' }),
        item: [
          { type: 'text', key: 'id', label: '연사 id', required: true, placeholder: 'gildong-hong', help: '영문 소문자·숫자·하이픈만 씁니다. 프로그램 표에서 이 연사를 연결할 때 씁니다.' },
          { type: 'bi', key: 'name', label: '이름', required: true, help: '영문 이름은 본인 홈페이지 등에서 확인한 표기만 적으세요.' },
          { type: 'bi', key: 'affiliation', label: '소속' },
          { type: 'bi', key: 'group', label: '구분 (포스터 연사형)', placeholder: '기조강연 / Plenary Lecture' },
          { type: 'bi', key: 'title', label: '강연 제목', help: '수식은 $...$ 로 씁니다.' },
          { type: 'bitext', key: 'abstract', label: '초록', help: '요약하지 말고 원문 그대로 적으세요. 수식은 $...$, $$...$$' },
          { type: 'text', key: 'url', label: '홈페이지', placeholder: 'https://' },
          { type: 'text', key: 'email', label: '이메일', help: '공개 홈페이지에서는 자동으로 수집 방지 처리됩니다.' },
          { type: 'asset', key: 'photo', label: '사진 (포스터 3:4 크롭 미리보기)', accept: 'image/*', dir: 'speakers', nameFrom: 'id', crop34: true, help: '본인 동의를 받은 사진만 올리세요. 위치 메타데이터(EXIF/GPS)는 공개 배포 시 자동 제거됩니다.' },
          { type: 'select', key: 'photo_focus', label: '사진 3:4 크롭 위치 조정', options: [['center', '가운데 맞춤 (기본)'], ['top', '위쪽 맞춤 (인물 머리 여백)'], ['bottom', '아래쪽 맞춤']] },
          { type: 'check', key: 'portrait_consent', label: '본인 초상권(웹·인쇄 포스터) 이용 동의를 확인했습니다' },
          { type: 'text', key: 'photo_credit', label: '촬영자·출처 이용 허락 기록 (권리 대장용)', placeholder: '예: 본인 제공 (2026-12 확인)' },
          { type: 'slides', key: 'slides', label: '발표자료' },
        ],
      },
      {
        type: 'group', key: 'abstract_book', label: '초록집 게시 (프로그램 탭 상단 카드)', fields: [
          { type: 'asset', key: 'file', label: '홈페이지에 올릴 초록집 PDF', accept: '.pdf,application/pdf,*/*', dir: '', fixedName: 'abstract-book', help: '아래 "초록집 자동 만들기"로 PDF를 저장해 여기에 올리면 프로그램 탭 맨 위에 "초록집" 카드가 생깁니다.' },
          { type: 'bi', key: 'note', label: '초록집 안내 문구 (선택)', placeholder: '강연 제목과 초록을 한 권으로 묶은 파일입니다.', help: '비우면 기본 설명 문구가 표시됩니다.' },
        ],
      },
    ],
  },
  {
    id: 'people', title: '위원회·문의', icon: '⑤', fields: [
      {
        type: 'list', key: 'committees', label: '위원회', addLabel: '위원회 추가',
        summary: (c) => tl(c.name) || '새 위원회',
        newItem: () => ({ name: { ko: '', en: '' }, members: [] }),
        item: [
          { type: 'bi', key: 'name', label: '위원회 이름', placeholder: '조직위원회 / Organizing Committee' },
          {
            type: 'list', key: 'members', label: '위원', addLabel: '위원 추가',
            summary: (m) => [tl(m.name), tl(m.affiliation)].filter(Boolean).join(' · ') || '새 위원',
            newItem: () => ({ name: { ko: '', en: '' }, affiliation: { ko: '', en: '' }, url: '', email: '' }),
            item: [
              { type: 'bi', key: 'name', label: '이름' },
              { type: 'bi', key: 'affiliation', label: '소속' },
              { type: 'bi', key: 'role', label: '역할 (선택)', placeholder: '위원장' },
              { type: 'text', key: 'url', label: '홈페이지' },
              { type: 'text', key: 'email', label: '이메일', help: '공개 페이지에서 확인된 것만. 자동으로 수집 방지 처리됩니다.' },
            ],
          },
        ],
      },
      {
        type: 'list', key: 'contact', label: '문의처', addLabel: '문의처 추가',
        summary: (c) => [tl(c.name), tl(c.role)].filter(Boolean).join(' · ') || '새 문의처',
        newItem: () => ({ name: { ko: '', en: '' }, role: { ko: '', en: '' }, email: '', phone: '' }),
        item: [
          { type: 'bi', key: 'name', label: '이름·부서' },
          { type: 'bi', key: 'role', label: '역할', placeholder: '행사 문의' },
          { type: 'text', key: 'email', label: '이메일' },
          { type: 'text', key: 'phone', label: '전화' },
        ],
      },
    ],
  },
  {
    id: 'registration', title: '등록', icon: '⑥', custom: 'registration', fields: [
      {
        type: 'group', key: 'registration', label: '사전등록', fields: [
          { type: 'select', key: 'status', label: '접수 상태', options: [['auto', '자동 (마감일·행사일로 판단)'], ['open', '접수 중'], ['soon', '준비 중'], ['closed', '마감'], ['not_required', '별도 사전등록 없음 (현장 참석)']] },
          { type: 'date', key: 'deadline', label: '마감일', help: '접수 상태가 "자동"일 때 행사 시간대(기본 Asia/Seoul) 기준 해당 날짜가 지나면 마감으로 표시됩니다.' },
          { type: 'select', key: 'timezone', label: '마감·종료 판정 시간대', options: [['Asia/Seoul', 'Asia/Seoul (한국 표준시 · 기본)'], ['UTC', 'UTC'], ['Asia/Tokyo', 'Asia/Tokyo'], ['America/New_York', 'America/New_York'], ['Europe/London', 'Europe/London']], help: '한국 행사는 Asia/Seoul 자정 경계를 기준으로 날짜를 판정합니다.' },
          { type: 'bi', key: 'deadline_display', label: '마감 표시 문구 (선택)', placeholder: '1월 31일(일) 오후 6시', help: '화면에 보여 줄 안내 문구입니다. 특정 시각을 적어도 그 시각에 자동 실행되지는 않으며, 자동 상태 전환은 위 마감일(날짜) 기준입니다.' },
          { type: 'bi', key: 'fee', label: '등록비', placeholder: '무료 / Free' },
          { type: 'bitext', key: 'note', label: '안내 문구' },
          { type: 'text', key: 'form_url', label: '외부 신청서 링크 (구글폼 등, 선택)', placeholder: 'https://forms.gle/...' },
          { type: 'check', key: 'embed', label: '외부 신청서를 페이지 안에 넣어 보여 주기' },
          { type: 'text', key: 'endpoint', label: '홈페이지 안 등록 양식 접수 주소', placeholder: 'https://script.google.com/macros/s/…/exec', help: '아래 "구글 시트 연결"을 마치면 받는 주소. 넣으면 홈페이지에 등록 양식이 나타납니다.' },
          {
            type: 'list', key: 'attendance_options', label: '참석 구분 (등록 양식 선택지)', addLabel: '선택지 추가',
            summary: (o) => tl(o.label) || o.id || '새 선택지',
            newItem: () => ({ id: '', label: { ko: '', en: '' }, days: [] }),
            item: [
              { type: 'text', key: 'id', label: 'id', placeholder: 'all3', help: '영문 소문자·숫자·하이픈' },
              { type: 'bi', key: 'label', label: '보이는 문구', placeholder: '3일 모두 참석 / All 3 days' },
              { type: 'bi', key: 'note', label: '보충 설명 (선택)' },
              { type: 'days', key: 'days', label: '참석하는 날' },
            ],
          },
          { type: 'bitext', key: 'privacy_notice', label: '개인정보 수집·이용 안내문', help: '홈페이지 안 등록 양식을 쓰면 필수. 보유 기간 등은 기관(개인정보 담당 부서)과 확인 후 확정하세요.' },
        ],
      },
      { type: 'bi', key: 'participants_note', label: '참가자 명단 위 안내 문구', placeholder: '명단 게시에 동의하신 분만 표시됩니다.' },
    ],
  },
  {
    id: 'design', title: '디자인', icon: '⑦', custom: 'designFull',
  },
  {
    id: 'more', title: '기타 항목', icon: '⑧', fields: [
      {
        type: 'list', key: 'notices', label: '공지', addLabel: '공지 추가',
        summary: (n) => [n.date, tl(n.text).slice(0, 30)].filter(Boolean).join(' · ') || '새 공지',
        newItem: () => ({ date: '', text: { ko: '', en: '' } }),
        item: [{ type: 'date', key: 'date', label: '날짜' }, { type: 'bitext', key: 'text', label: '내용' }],
      },
      {
        type: 'list', key: 'downloads', label: '자료 내려받기', addLabel: '자료 추가',
        summary: (x) => tl(x.label) || x.url || '새 자료',
        newItem: () => ({ label: { ko: '', en: '' }, url: '' }),
        item: [{ type: 'bi', key: 'label', label: '이름', placeholder: '포스터 (PDF)' }, { type: 'asset', key: 'url', label: '파일 또는 링크', accept: '*/*', dir: '' }],
      },
      {
        type: 'list', key: 'gallery', label: '사진', addLabel: '사진 추가',
        summary: (x) => tl(x.caption) || x.src || '새 사진',
        newItem: () => ({ src: '', caption: { ko: '', en: '' } }),
        item: [{ type: 'asset', key: 'src', label: '사진', accept: 'image/*', dir: 'gallery' }, { type: 'bi', key: 'caption', label: '설명' }],
      },
      {
        type: 'list', key: 'sponsors', label: '지원·후원 기관', addLabel: '지원 기관 추가',
        help: '로고는 각 기관 공식 웹사이트가 제공하는 공식 CI/BI 파일만 사용하세요.',
        summary: (x) => tl(x.name) || '새 기관',
        newItem: () => ({ name: { ko: '', en: '' }, logo: '', url: '' }),
        item: [{ type: 'bi', key: 'name', label: '기관명' }, { type: 'asset', key: 'logo', label: '공식 로고 (사용 권한이 있는 파일만)', accept: 'image/*', dir: 'sponsors' }, { type: 'text', key: 'url', label: '홈페이지' }],
      },
      { type: 'bi', key: 'sponsors_note', label: '지원 기관 미확정 안내 문구 (선택)', placeholder: '지원 기관은 확정되는 대로 안내드립니다.', help: '기관이 확정되기 전에 적어 두면 홈 화면 "지원 기관" 칸에 안내 문구로 표시됩니다.' },
      { type: 'bitext', key: 'accommodation', label: '숙박 안내', help: '오시는 길 탭 아래쪽에 표시됩니다.' },
      { type: 'bi', key: 'footer', label: '맨 아래 문구', help: '비우면 행사명이 표시됩니다.' },
      { type: 'text', key: 'footer_url', label: '맨 아래 링크', placeholder: '학과 홈페이지 주소' },
    ],
  },
  {
    id: 'poster', title: '포스터', icon: '⑨', custom: 'poster', fields: [
      {
        type: 'group', key: 'poster', label: '포스터 기본 설정 (conference.json 에 저장)', fields: [
          { type: 'select', key: 'layout', label: '기본 배치', options: POSTER_LAYOUTS, help: '명단형(classic)은 흰 바탕에 큰 제목과 연사 명단을 담는 국제 워크숍 스타일입니다.' },
          { type: 'select', key: 'size', label: '기본 크기', options: POSTER_SIZES },
          { type: 'select', key: 'bleed_mm', label: '인쇄소 재단 여백(도련 · Crop Marks)', options: [[0, '없음 (가정·사무실 프린터/웹 게시용)'], [3, '+3mm 도련 및 재단선 표시 (인쇄소 발주용)']] },
          { type: 'select', key: 'overflow_mode', label: '연사·강연 수 슬롯 초과 처리', options: [['hold', '권장 슬롯 초과 시 인쇄 보류 경고'], ['curated_with_full_qr', '대표 연사만 인쇄 + 전체 일정 QR 안내 문구 표시']] },
          { type: 'text', key: 'registration_url', label: '사전등록 신청 전용 QR 주소 (안내 QR과 분리 시)', help: '비워 두면 등록 탭의 외부 신청서 링크(구글폼 viewform 등)를 신청 QR로 쓰고, 홈페이지 주소(site_url)를 안내 QR로 분리합니다.' },
          { type: 'select', key: 'lang', label: '언어', options: [['both', '한국어 + 영어'], ['ko', '한국어'], ['en', 'English']] },
          { type: 'bi', key: 'headline', label: '포스터 제목 (선택)', multiline: true, help: '행사명과 다르게 쓰거나 줄을 직접 나눌 때 적습니다. 짝수 줄은 강조색으로 표시됩니다.' },
          { type: 'bi', key: 'kicker', label: '제목 위 문구 (선택)' },
          { type: 'bi', key: 'note', label: '강조 안내 한 줄', placeholder: '누구나 참석 가능 · 사전등록 권장' },
          { type: 'bilist', key: 'highlights', label: '사진형: 주요 행사 목록', addLabel: '행사 문구 추가' },
          { type: 'asset', key: 'image', label: '포스터 전용 대표 사진 (없으면 첫 화면 사진)', accept: 'image/*', fixedName: 'poster-photo' },
          { type: 'speakerRef', key: 'speaker_id', label: '강연형에 쓸 연사' },
          { type: 'check', key: 'qr', label: '홈페이지 QR 코드 넣기' },
          { type: 'check', key: 'show_contact', label: '문의처(이름·전화번호) 표시' },
          { type: 'check', key: 'show_talk_titles', label: '연사형에 강연 제목 표시' },
          { type: 'check', key: 'show_day_notes', label: '일정표형에 날짜 안내 문구 표시' },
          { type: 'check', key: 'hide_breaks', label: '일정표형에서 휴식(break) 항목 숨기기 (권장)' },
          { type: 'check', key: 'show_notices', label: '공지 사항을 포스터 별도 공지 칸으로 표시' },
          { type: 'text', key: 'url', label: 'QR 주소를 따로 쓸 때 (선택)', help: '비우면 기본 정보의 "공개된 홈페이지 주소"가 쓰입니다.' },
          {
            type: 'list', key: 'credits', label: '주최·주관·후원 문구 직접 지정 (선택)', addLabel: '기관 줄 추가',
            help: '비워 두면 기본 정보의 "주최·주관"이 자동으로 들어갑니다.',
            summary: (c) => [tl(c.label), tl(c.text)].filter(Boolean).join(': ') || '새 기관 줄',
            newItem: () => ({ label: { ko: '', en: '' }, text: { ko: '', en: '' } }),
            item: [
              { type: 'bi', key: 'label', label: '구분', placeholder: '주최 / Hosted by' },
              { type: 'bi', key: 'text', label: '표기 문구', placeholder: '예시대학교 수리과학부' },
            ],
          },
        ],
      },
      {
        type: 'group', key: 'published_poster', label: '홈페이지 하단에 완성된 포스터 게시 (선택)', fields: [
          { type: 'asset', key: 'image', label: '홈 화면 표시용 포스터 이미지', accept: 'image/*', dir: '', fixedName: 'poster', help: '포스터 미리보기 이미지(JPG·PNG, 가로 1200px 안팎 권장)를 올리면 홈 탭 맨 아래에 포스터가 크게 표시됩니다. 일정이 바뀌면 다시 만들어 교체하세요.' },
          { type: 'asset', key: 'pdf', label: '인쇄용 포스터 PDF (선택)', accept: '.pdf,application/pdf', dir: '', fixedName: 'poster', help: '함께 올리면 포스터 아래에 "PDF 내려받기" 버튼이 생깁니다.' },
          { type: 'bi', key: 'caption', label: '포스터 대체 설명 (화면 낭독용, 선택)', placeholder: '행사 공식 포스터' },
        ],
      },
    ],
  },
  { id: 'signage', title: '현장 인쇄물', icon: '⑩', custom: 'signage' },
  { id: 'export', title: '검사·내려받기', icon: '⑪', custom: 'export' },
  { id: 'deploy', title: 'GitHub에 올리기', icon: '⑫', custom: 'deploy' },
  { id: 'json', title: 'JSON 직접 편집', icon: '{ }', custom: 'json' },
];

// 신입 직원·일반인용 5단계 마법사 모드 정의 — 동일한 conference.json 데이터를 공유하고 기술 용어를 숨긴다.
export const WIZARD_BASIC_FIELDS = [
      { type: 'bi', key: 'title', label: '행사명', required: true, multiline: true, help: '행사 이름을 적으면 홈페이지 영문 주소 이름이 자동으로 만들어집니다. 줄을 바꾸면 화면에서도 줄이 나뉩니다.' },
      { type: 'bi', key: 'subtitle', label: '부제 (선택)', placeholder: '학회 주제나 영문 부제 한 줄' },
      {
        type: 'group', key: 'dates', label: '행사 일시', fields: [
          { type: 'date', key: 'start', label: '시작일', required: true },
          { type: 'date', key: 'end', label: '종료일 (당일 행사면 비워 두세요)' },
          { type: 'bi', key: 'display', label: '화면에 보일 일시 문구 (선택)', placeholder: '2027년 2월 11일(목) 오후 2시 – 12일(금) 낮 12시 30분', help: '시작·종료 시각까지 알리고 싶을 때 적습니다. 비우면 날짜로 자동 표시됩니다.' },
        ],
      },
      {
        type: 'group', key: 'venue', label: '장소 및 찾아오시는 길', fields: [
          { type: 'bi', key: 'name', label: '기관명', required: true, placeholder: '서울대학교' },
          { type: 'bi', key: 'room', label: '건물·호실', placeholder: '129동(상산수리과학관) 101호' },
          { type: 'bi', key: 'address', label: '도로명 주소 (선택)' },
          { type: 'text', key: 'map_query', label: '지도 검색어 (건물 이름만 적으면 지도 자동 표시)', placeholder: '예: 서울대학교 상산수리과학관', help: '좌표를 찾을 필요 없이 건물 이름을 적으면 오시는 길 화면에 구글 지도가 바로 들어갑니다.' },
          { type: 'bitext', key: 'directions', label: '교통·주차 요약 안내 (선택)', help: '빈 줄로 문단을 나눕니다.' },
          {
            type: 'group', key: null, id: 'wiz-routes', label: '지하철·버스·택시 단계별 경로 카드 추가 (선택)', collapsible: true, fields: [
              {
                type: 'list', key: 'routes', label: '오시는 방법 경로 카드', addLabel: '경로 카드 추가',
                help: '학교·운송사 공식 안내에서 확인한 사실만 적으세요.',
                summary: (r) => [ROUTE_ICON_LABEL[r.icon], tl(r.title)].filter(Boolean).join(' · ') || '새 경로 카드',
                newItem: () => ({
                  icon: 'subway', title: { ko: '', en: '' }, subtitle: { ko: '', en: '' },
                  steps: [{ ko: '', en: '' }], note: { ko: '', en: '' },
                  source: '', source_label: { ko: '', en: '' },
                  card: { label: { ko: '', en: '' }, text: { ko: '', en: '' } },
                }),
                item: [
                  { type: 'select', key: 'icon', label: '교통수단 아이콘', options: ROUTE_ICONS },
                  { type: 'bi', key: 'title', label: '경로 제목', required: true, placeholder: '지하철 2호선 서울대입구역에서' },
                  { type: 'bi', key: 'subtitle', label: '소요 시간·요약 (선택)', placeholder: '약 20분 · 3번 출구 시내버스 환승' },
                  { type: 'bilist', key: 'steps', label: '이동 순서 (단계별 안내)', addLabel: '단계 추가', placeholder: '3번 출구로 나와 관악02·5511번 버스 승차' },
                  { type: 'text', key: 'source', label: '공식 안내 출처 웹 주소 (권장)', placeholder: '학교·운송사 공식 안내 웹 주소' },
                  {
                    type: 'group', key: 'card', label: '택시 기사님께 보여 드릴 안내 칸 (선택)', collapsible: true, fields: [
                      { type: 'bi', key: 'label', label: '안내 칸 제목', placeholder: '택시 기사님께 / Show to taxi driver' },
                      { type: 'bitext', key: 'text', label: '보여 드릴 문구', placeholder: '서울대학교 129동(상산수리과학관) 앞에 세워 주세요.' },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      { type: 'bi', key: 'host', label: '주최·주관 기관 (선택)', placeholder: '서울대학교 수리과학부' },
      { type: 'bitext', key: 'about', label: '행사 소개글 (선택)', help: '공문이나 초청장에 있는 소개 문구를 적습니다. 자료에 없으면 비워 두세요.' },
      {
        type: 'list', key: 'contact', label: '행사 문의처 (선택)', addLabel: '문의처 추가',
        help: '여기에 적은 이메일은 공개 홈페이지를 만들 때 스팸 수집 방지 숫자로 자동 보호됩니다.',
        summary: (c) => [tl(c.name), tl(c.role)].filter(Boolean).join(' · ') || '새 문의처',
        newItem: () => ({ name: { ko: '', en: '' }, role: { ko: '', en: '' }, email: '', phone: '' }),
        item: [
          { type: 'bi', key: 'name', label: '부서 또는 담당자 이름', placeholder: '수리과학부 행정실' },
          { type: 'bi', key: 'role', label: '담당 업무 (선택)', placeholder: '행사·등록 문의' },
          { type: 'text', key: 'email', label: '이메일', help: '공개 시 확인 숫자 입력 창으로 자동 보호됩니다.' },
          { type: 'text', key: 'phone', label: '전화번호 (선택)', placeholder: '02-880-0000' },
        ],
      },
      {
        type: 'group', key: null, id: 'wiz-committees', label: '조직위원회·운영위원회 명단 추가 (선택)', collapsible: true, fields: [
          {
            type: 'list', key: 'committees', label: '위원회', addLabel: '위원회 추가',
            summary: (c) => tl(c.name) || '새 위원회',
            newItem: () => ({ name: { ko: '조직위원회', en: 'Organizing Committee' }, members: [] }),
            item: [
              { type: 'bi', key: 'name', label: '위원회 이름', required: true, placeholder: '조직위원회 / Organizing Committee' },
              {
                type: 'list', key: 'members', label: '위원 명단', addLabel: '위원 추가',
                summary: (m) => [tl(m.name), tl(m.affiliation)].filter(Boolean).join(' · ') || '새 위원',
                newItem: () => ({ name: { ko: '', en: '' }, affiliation: { ko: '', en: '' }, url: '', email: '' }),
                item: [
                  { type: 'bi', key: 'name', label: '이름', required: true },
                  { type: 'bi', key: 'affiliation', label: '소속' },
                  { type: 'bi', key: 'role', label: '역할 (선택)', placeholder: '위원장' },
                  { type: 'text', key: 'email', label: '이메일 (선택 — 자동 보호됨)' },
                ],
              },
            ],
          },
        ],
      },
      {
        type: 'group', key: 'registration', label: '사전등록 안내 추가 (선택 — 마감일·등록비·외부 신청 링크)', collapsible: true, fields: [
          { type: 'select', key: 'status', label: '접수 상태', options: [['auto', '자동 (마감일·행사일로 판단)'], ['open', '접수 중'], ['soon', '준비 중'], ['closed', '마감'], ['not_required', '별도 사전등록 없음 (현장 참석)']] },
          { type: 'date', key: 'deadline', label: '사전등록 마감일', help: '접수 상태가 "자동"일 때 한국 시간(Asia/Seoul) 기준 이 날짜가 지나면 마감으로 전환됩니다.' },
          { type: 'bi', key: 'fee', label: '등록비 안내', placeholder: '무료 / Free' },
          { type: 'text', key: 'form_url', label: '외부 신청 양식 주소 (구글폼 등, 선택)', placeholder: '온라인 신청서 웹 주소', help: '외부 구글폼 대신 홈페이지 안에서 바로 접수받아 구글 시트에 자동 기록하려면 ④ 검사·내보내기의 "구글 시트 자동 접수 연결 가이드"를 이용하세요.' },
          { type: 'bitext', key: 'note', label: '등록 안내 문구 (선택)' },
        ],
      },
      {
        type: 'group', key: null, id: 'wiz-slug', label: '홈페이지 영문 주소 이름 확인·직접 변경 (자동 생성됨)', collapsible: true, ignoreFilled: true, liveSlug: true, fields: [
          { type: 'text', key: 'slug', label: '홈페이지 영문 주소 이름', required: true, placeholder: '예: ntc2027', help: '인터넷 주소 맨 뒤에 붙는 짧은 영문 이름입니다(영문 소문자·숫자·하이픈만 사용). 행사명을 적으면 자동으로 만들어지며, 원하는 짧은 이름으로 직접 고쳐도 됩니다.' },
        ],
      },
    ];

export const WIZARD_SCHEDULE_FIELDS = [
      {
        type: 'list', key: 'speakers', label: '연사 및 강연 목록', addLabel: '연사 추가',
        help: '강연 제목이나 초록이 아직 미정이면 이름과 소속만 먼저 적어 두셔도 됩니다.',
        summary: (s) => [tl(s.name), tl(s.affiliation)].filter(Boolean).join(' · ') || '새 연사',
        newItem: () => ({ id: '', name: { ko: '', en: '' }, affiliation: { ko: '', en: '' }, title: { ko: '', en: '' }, abstract: { ko: '', en: '' }, slides: '', url: '', email: '' }),
        item: [
          { type: 'bi', key: 'name', label: '연사 이름', required: true, help: '영문 이름은 본인 홈페이지 등에서 확인한 정확한 표기만 적으세요.' },
          { type: 'bi', key: 'affiliation', label: '소속 기관', placeholder: '서울대학교 수리과학부' },
          { type: 'bi', key: 'title', label: '강연 제목 (미정이면 비워 두세요)', help: '수학 수식은 $...$ 사이에 적으면 수식으로 깔끔하게 표시됩니다.' },
          { type: 'bitext', key: 'abstract', label: '초록 (선택)', help: '요약하지 말고 원문 그대로 붙여 넣으세요. 수식은 $...$, $$...$$ 로 적습니다.' },
          {
            type: 'group', key: null, id: 'sp-extra', label: '발표자료·사진·연락처·연결기호 (선택)', collapsible: true, ignoreFilled: true, fields: [
              { type: 'bi', key: 'group', label: '강연 구분 (포스터 연사형용, 선택)', placeholder: '기조강연 / Plenary Lecture' },
              { type: 'slides', key: 'slides', label: '발표자료 파일 (PDF 등)' },
              { type: 'asset', key: 'photo', label: '연사 사진 (3:4 크롭 미리보기 · 본인 동의 필수)', accept: 'image/*', dir: 'speakers', nameFrom: 'id', crop34: true },
              { type: 'select', key: 'photo_focus', label: '사진 3:4 크롭 초점 위치', options: [['center', '가운데 맞춤 (기본)'], ['top', '위쪽 맞춤 (머리 여백)'], ['bottom', '아래쪽 맞춤']] },
              { type: 'check', key: 'portrait_consent', label: '본인 초상 이용 동의 확인됨' },
              { type: 'text', key: 'photo_credit', label: '촬영자·출처 허락 기록 (비공개 권리 대장용)' },
              { type: 'text', key: 'url', label: '개인 홈페이지 주소 (선택)' },
              { type: 'text', key: 'email', label: '이메일 (공개 시 자동 보호됨, 선택)' },
              { type: 'text', key: 'id', label: '연사 고유 기호 (자동 생성됨)', required: true, help: '연사 이름을 적으면 자동으로 채워지므로 보통 고칠 필요가 없습니다(영문 소문자·숫자·하이픈).' },
            ],
          },
        ],
      },
      {
        type: 'list', key: 'program', label: '날짜별 시간표', addLabel: '날짜 직접 추가',
        help: '위쪽의 "1단계 일시로 날짜 칸 자동 만들기" 버튼을 누르면 시작일~종료일 날짜가 한 번에 만들어집니다.',
        summary: (d) => [d.date, tl(d.label)].filter(Boolean).join(' · ') || '새 날짜',
        newItem: () => ({ date: '', label: { ko: '', en: '' }, tentative: false, note: { ko: '', en: '' }, items: [] }),
        item: [
          { type: 'date', key: 'date', label: '날짜', required: true },
          { type: 'bi', key: 'label', label: '날짜 제목 (비우면 자동 표시)', placeholder: '2월 11일(목) · 1일차' },
          { type: 'check', key: 'tentative', label: '이 날짜 일정은 아직 예정(미확정)입니다' },
          {
            type: 'list', key: 'items', label: '세부 시간표', addLabel: '시간표 줄 추가',
            summary: (it) => [it.time, tl(it.title)].filter(Boolean).join('  ') || '새 시간표 항목',
            newItem: () => ({ time: '', title: { ko: '강연', en: 'Talk' }, speaker_id: '', speaker: { ko: '', en: '' }, track: { ko: '', en: '' }, kind: 'talk', tentative: false }),
            item: [
              { type: 'text', key: 'time', label: '시간', placeholder: '14:00–15:00' },
              { type: 'select', key: 'kind', label: '구분', options: KIND, help: '구분을 바꾸면 아래 내용 칸에 기본 문구(휴식·식사·등록 등)가 자동으로 채워집니다.' },
              { type: 'speakerRef', key: 'speaker_id', label: '강연 연사 선택', help: '위에서 등록한 연사를 고르면 강연 제목과 초록이 시간표에 자동으로 연결됩니다.' },
              { type: 'bi', key: 'title', label: '시간표 표시 내용', required: true, placeholder: '강연 / 개회사 / 휴식', help: '연사를 선택한 강연은 연사의 강연 제목이 우선 표시됩니다.' },
              { type: 'bi', key: 'track', label: '장소 · 분과 · 트랙 (선택)', placeholder: 'A홀 (101호) / Room A', help: '같은 시간대에 여러 강의실·홀에서 동시 진행 세션이 열릴 때 적으면 장소별 일정과 동시 진행 세션 시간표가 자동으로 구성됩니다.' },
              { type: 'bi', key: 'speaker', label: '발표자·사회자 직접 입력 (선택)', help: '위 연사 목록에 없는 사회자·축사자 이름을 적을 때만 씁니다.' },
              { type: 'check', key: 'tentative', label: '예정(미확정) 표시' },
            ],
          },
        ],
      },
    ];

// 제작 4 기본 정보 전용 필드 (신청서 설정은 제작 5로 분리하고 제작 4에서는 요약만 표시 — §4 제작 4)
export const WIZARD_STEP4_CORE_FIELDS = WIZARD_BASIC_FIELDS.filter((f) => f.key !== 'registration');
export const WIZARD_REGISTRATION_FIELDS = WIZARD_BASIC_FIELDS.filter((f) => f.key === 'registration');

// §7 기존 진입점 -> 새 3영역 단계 호환 매핑
export const LEGACY_WIZARD_STEP_ALIASES = {
  'wiz-type': 'create-2',
  'wiz-theme': 'create-3',
  'wiz-photo': 'create-3',
  'wiz-basic': 'create-4',
  'wiz-schedule': 'create-4',
  'wiz-reg': 'create-5',
  'wiz-finish': 'create-6',
  'wiz-deploy': 'ops-1',
};

export const WIZARD_STEPS = [
  {
    id: 'create-1',
    step: 1,
    icon: '1',
    title: '업무용 계정 준비',
    sub: '누가 관리할지 정하기',
    lead: 'GitHub 기관 공간, Google 업무용 계정, 선택형 FactChat 연결 여부를 확인합니다. 아직 없어도 [나중에]로 진행할 수 있습니다.',
    custom: 'createStep1Prep',
  },
  {
    id: 'create-2',
    step: 2,
    icon: '2',
    title: '행사 형태',
    sub: '어떤 행사를 준비하시나요?',
    lead: '7가지 행사 형태 중 하나를 고르면 오른쪽 화면에 연사 배치와 일정표 구조 예시가 즉시 나타납니다.',
    custom: 'createStep2Type',
  },
  {
    id: 'create-3',
    step: 3,
    icon: '3',
    title: '대표 이미지와 디자인',
    sub: '사진 · AI 그림 · 활자 선택',
    lead: '사진 사용 · AI로 그림 만들기 · 이미지 없이 시작 중 하나를 고르면 어울리는 전체 디자인이 자동 추천됩니다.',
    custom: 'createStep3MediaDesign',
  },
  {
    id: 'create-4',
    step: 4,
    icon: '4',
    title: '행사 기본 정보와 프로그램',
    sub: '행사명·장소 · 연사·일정 · 공지',
    lead: '행사명·일시·장소·문의처 → 연사·일정 → 공지·교통·자료 순서로 필요한 항목부터 채웁니다.',
    custom: 'createStep4Content',
    fields: [...WIZARD_STEP4_CORE_FIELDS, ...WIZARD_SCHEDULE_FIELDS],
  },
  {
    id: 'create-5',
    step: 5,
    icon: '5',
    title: '참가 신청과 만찬·명단 관리',
    sub: '자체 내장 신청·관리 · Google 연동',
    lead: '구글 폼·시트 없이 홈페이지 안에서 바로 신청·뱅큇(만찬) 조사를 받고 학회별 비밀번호로 관리하거나, 외부 Google Forms를 연결합니다.',
    custom: 'createStep5Registration',
    fields: WIZARD_REGISTRATION_FIELDS,
  },
  {
    id: 'create-6',
    step: 6,
    icon: '6',
    title: '최종 확인과 ZIP 저장',
    sub: 'PC·휴대폰 대조 · 게시용 ZIP',
    lead: '실제 공개될 화면을 PC와 휴대폰으로 대조하고 게시용 ZIP을 저장한 뒤 곧바로 GitHub 운영 단계로 넘깁니다.',
    custom: 'createStep6Finish',
  },
];
