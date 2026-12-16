// 홈페이지 운영 — 초보자용 GitHub Pages 10단계 상세 마법사 (제5차 작업)
// 각 단계마다 필수 7요소(필요한 이유 · 지금 할 작업 · 누를 버튼 이름 · 입력 예시 · 정상 화면 상태 · 오류 해결 방법 · 이전 단계 돌아가기)를 제공하고,
// 실행하지 않은 단계를 절대 완료로 표시하지 않는다. 기존 운영 5단계(ops-1..ops-5)와 양방향으로 완전 호환된다.

import { h } from './form.js';

export const GITHUB_10_STEPS = [
  {
    no: 1,
    opsStep: 1,
    title: 'GitHub 계정과 기관 조직 준비',
    shortLabel: '1. 계정·기관 조직',
    reason: '개인 계정이 아닌 학과·연구소 공용 GitHub 조직(Organization)으로 만들어야 담당자가 바뀌어도 홈페이지 주소가 영구히 유지됩니다.',
    task: 'GitHub에 로그인한 뒤 학과·학회 공용 조직(Organization) 계정이 있는지 확인하거나 새로 만듭니다.',
    buttonName: 'GitHub 우측 상단 [+] → [New organization] → [Create a free organization]',
    inputExample: '조직 영문 ID 예: snu-math-conf, qisk-org (소문자·숫자·하이픈만 사용)',
    expectedState: '조직 대시보드(github.com/조직명) 화면이 열리고 상단에 [Repositories] 탭이 보입니다.',
    troubleshoot: '학교 이메일로 인증 메일이 늦게 오면 스팸함을 확인하고, 조직 생성이 막혀 있으면 먼저 개인 계정 이메일 인증(Verify email)을 완료하세요.',
  },
  {
    no: 2,
    opsStep: 2,
    title: '홈페이지용 저장소 만들기',
    shortLabel: '2. 저장소 만들기',
    reason: '학회 홈페이지 파일(HTML, 이미지, 일정 데이터)을 인터넷에 무료로 담아 둘 전용 공간(저장소)을 만드는 단계입니다. 제작 도구(conference-site) 저장소와는 반드시 분리해야 합니다.',
    task: '준비한 기관 조직 페이지에서 이번 학술행사 전용 새 저장소 생성 화면을 엽니다.',
    buttonName: '[Repositories] 탭 → 초록색 [New] (또는 [New repository]) 버튼',
    inputExample: 'Owner(소유자) 드롭다운에서 개인 아이디가 아닌 기관 조직(예: snu-math-conf) 선택',
    expectedState: 'Create a new repository 화면이 열리고 Owner 칸에 기관 조직 이름이 선택되어 있습니다.',
    troubleshoot: 'Owner 목록에 기관 조직이 안 보이면 조직 관리자에게 Member(Write 이상) 또는 Owner 초대를 요청하세요.',
  },
  {
    no: 3,
    opsStep: 2,
    title: '저장소 이름 결정',
    shortLabel: '3. 저장소 이름',
    reason: '저장소 이름이 곧 참가자들에게 안내할 공식 홈페이지 인터넷 주소의 마지막 이름(예: .../ntc2027/)이 됩니다.',
    task: '연도와 행사 약칭이 한눈에 드러나는 짧고 깔끔한 영문 소문자 이름을 입력합니다.',
    buttonName: '[Repository name] 입력칸 작성 후 초록색 `is available` 확인 표시 점검',
    inputExample: '예: pwk2026, seoul-tokyo-2027, qisk2027 (공백·한글 대신 영문 소문자와 하이픈 권장)',
    expectedState: '저장소 이름 아래에 초록색 체크와 함께 사용 가능(available) 안내가 표시됩니다.',
    troubleshoot: '`already exists`가 뜨면 뒤에 연도나 계절(예: `-2027`, `-fall`)을 붙이세요. `conference-site` 이름은 제작 도구와 혼동되므로 사용하지 마세요.',
  },
  {
    no: 4,
    opsStep: 2,
    title: '공개 범위 및 권한 확인',
    shortLabel: '4. 공개 범위·권한',
    reason: '무료 GitHub 조직 계정에서는 저장소가 Public(전체 공개)이어야 누구나 로그인 없이 학회 홈페이지에 접속할 수 있습니다.',
    task: '저장소 공개 범위를 Public으로 선택하고 [Add a README file]을 체크한 뒤 저장소를 생성합니다.',
    buttonName: '[Public] 라디오 버튼 선택 → [Add a README file] 체크 → 하단 초록색 [Create repository]',
    inputExample: 'Visibility: Public / Initialize this repository with: [v] Add a README file (나머지 .gitignore, license는 기본값 유지)',
    expectedState: '새 저장소 첫 화면(`github.com/조직명/저장소명`)이 열리고 `main` 브랜치와 `README.md` 파일 1개가 보입니다.',
    troubleshoot: '`Add a README file`을 체크하지 않아 빈 화면(Quick setup)이 떴다면 화면 중간의 `uploading an existing file` 파란 링크를 누르면 됩니다.',
  },
  {
    no: 5,
    opsStep: 1,
    title: '홈페이지 파일 준비',
    shortLabel: '5. 게시 파일 준비',
    reason: '편집 도구 코드, API 키, 비공개 메모, 미동의 사진을 100% 제거하고 참가자에게 공개해도 안전한 순수 홈페이지 파일만 묶어 내려받는 단계입니다.',
    task: '아래 [홈페이지 게시용 ZIP 내려받기] 버튼을 눌러 내 컴퓨터에 ZIP 파일을 저장한 뒤 반드시 압축을 풉니다.',
    buttonName: '스튜디오의 [홈페이지 게시용 ZIP 내려받기] → 내 PC 다운로드 폴더에서 [압축 풀기(전체 압축 해제)]',
    inputExample: '내려받는 파일 예: `qisk2027-public-site.zip` (주의: `handover-backup` 백업 ZIP은 업로드 금지!)',
    expectedState: '압축을 푼 폴더 안에 `index.html`, `conference.json`, `.nojekyll`, `assets/` 등이 바로 들어 있습니다.',
    troubleshoot: 'Windows 탐색기에서 압축을 풀지 않고 ZIP 파일을 더블클릭만 한 상태로 드래그하면 안 됩니다. 반드시 마우스 우클릭 → [전체 압축 풀기]를 실행하세요.',
  },
  {
    no: 6,
    opsStep: 3,
    title: '파일 업로드',
    shortLabel: '6. 파일 업로드',
    reason: '내 컴퓨터에서 완성한 홈페이지 파일들을 방금 만든 GitHub 저장소에 실제로 올려 반영하는 단계입니다.',
    task: 'GitHub 저장소에서 파일 업로드 화면을 열고, 압축을 푼 폴더 "안쪽"의 모든 파일과 폴더를 끌어다 놓은 뒤 커밋합니다.',
    buttonName: '[Add file] → [Upload files] → 파일 전체 드래그 앤 드롭 → 하단 초록색 [Commit changes]',
    inputExample: '커밋 메모 예: `학회 홈페이지 첫 게시` (바깥 폴더 통째가 아니라 `index.html`이 최상위에 보이도록 안쪽 내용물 전체 선택)',
    expectedState: '저장소 파일 목록 최상위에 `index.html`, `conference.json`, `.nojekyll`이 나란히 표시됩니다.',
    troubleshoot: '저장소 최상위에 `index.html` 대신 폴더 이름 하나만 보이면 바깥 폴더가 올라간 것입니다. 다시 안쪽 파일들을 최상위에 업로드하세요(1회 최대 100개·파일당 25MB 이내).',
  },
  {
    no: 7,
    opsStep: 4,
    title: 'GitHub Pages 설정',
    shortLabel: '7. Pages 켜기',
    reason: '저장소에 올린 HTML 파일들을 실제 웹서버처럼 전 세계 인터넷 주소(`https://...github.io/...`)로 송출하도록 스위치를 켜는 단계입니다.',
    task: '저장소 상단 [Settings] → 왼쪽 메뉴 [Pages]로 이동하여 배포 브랜치를 `main`과 `/(root)`로 지정하고 저장합니다.',
    buttonName: '상단 [Settings] 탭 → 좌측 [Pages] → Branch: [None ▼]을 [main]으로 변경 → [/(root)] 확인 → [Save]',
    inputExample: 'Source: `Deploy from a branch` / Branch: `main` / Folder: `/ (root)`',
    expectedState: '`GitHub Pages source saved` 알림이 뜨고 1~3분 뒤 상단에 `Your site is live at https://...` 박스가 나타납니다.',
    troubleshoot: 'Settings 탭 자체가 안 보이면 본인 계정에 저장소 Admin 권한이 없는 것입니다. 조직 Owner에게 Pages 설정 또는 Admin 권한을 요청하세요.',
  },
  {
    no: 8,
    opsStep: 5,
    title: '배포 상태 확인',
    shortLabel: '8. 배포 상태 확인',
    reason: '파일을 올리거나 Pages를 켠 직후 GitHub 서버가 전 세계 CDN에 홈페이지를 배치하는 데 보통 1~3분(최대 10분)이 걸립니다.',
    task: '저장소 상단 [Actions] 탭에서 `pages build and deployment` 작업이 초록색 체크 표시로 완료되었는지 확인합니다.',
    buttonName: '저장소 상단 [Actions] 탭 클릭 → 맨 위 `pages build and deployment` 항목 확인',
    inputExample: '진행 중: 노란색 회전 원(Queued / In progress) → 완료: 초록색 체크 아이콘(✓)',
    expectedState: '가장 최근 `pages build and deployment` 옆에 초록색 체크(✓)가 표시됩니다.',
    troubleshoot: '빨간색 X가 떴다면 `.nojekyll` 파일이 빠졌거나 폴더 구조가 잘못된 경우가 많습니다. 스튜디오가 만든 `.nojekyll` 파일을 함께 올렸는지 확인하세요.',
  },
  {
    no: 9,
    opsStep: 5,
    title: '실제 홈페이지 접속 확인',
    shortLabel: '9. 실제 접속 확인',
    reason: '단순히 주소를 적어 둔 것만으로는 공개 완료가 아닙니다. 참가자 입장에서 실제 접속이 되고 최신 수정본 버전과 일치하는지 검증해야 합니다.',
    task: '아래 [실제 공개 홈페이지 접속·버전 자동 대조] 버튼을 누르고, 브라우저 시크릿 창과 스마트폰에서도 화면을 열어 봅니다.',
    buttonName: '[Visit site] (GitHub Pages 화면) 및 스튜디오의 [공개 홈페이지 실제 접속·버전 확인] 버튼',
    inputExample: '참가자용 공개 주소 예: `https://snu-math-conf.github.io/qisk2027/` (`github.com/...`은 담당자 관리 주소이므로 공지 금지!)',
    expectedState: '스튜디오 게시 상태 배지가 초록색 `공개 확인 (최신 버전 일치)`로 바뀌고 대표 이미지·일정표·신청 버튼이 정상 작동합니다.',
    troubleshoot: '예전 내용이 보이면 브라우저 캐시 때문이므로 `Ctrl+Shift+R`(Mac은 `Cmd+Shift+R`)로 새로고침하거나 시크릿 창에서 확인하세요.',
  },
  {
    no: 10,
    opsStep: 5,
    title: '홈페이지 주소와 QR코드 제공',
    shortLabel: '10. 주소·QR코드',
    reason: '공문, 학과 게시판, 이메일 초청장, 포스터·현수막에 바로 넣을 수 있도록 검증된 공식 인터넷 주소와 고해상도 QR코드를 발급하는 마무리 단계입니다.',
    task: '검증된 참가자용 홈페이지 주소를 복사하고, 인쇄용(SVG) 또는 문서 첨부용(PNG) QR코드를 내려받아 홍보물과 공문에 활용합니다.',
    buttonName: '[참가자용 공개 주소 복사], [QR코드 PNG 내려받기], [인쇄용 QR코드 SVG 내려받기]',
    inputExample: '공문 표기 예: `공식 홈페이지: https://snu-math-conf.github.io/qisk2027/ (붙임 QR코드 참조)`',
    expectedState: '스마트폰 카메라로 화면의 QR코드를 비추었을 때 방금 공개한 학회 홈페이지가 즉시 열립니다.',
    troubleshoot: '나중에 저장소 이름을 바꾸면 홈페이지 주소와 QR코드도 바뀌므로, 포스터 인쇄 발주 후에는 저장소 이름을 절대 변경하지 마세요.',
  },
];

// 실행하지 않은 단계를 절대 완료로 표시하지 않는 정직한 10단계 상태 판정기
export function evaluate10StepTruthStatuses(ctx) {
  const {
    orgReadiness = {},
    parsedRepo = {},
    rec = {},
    zipCheck = {},
    isStandalonePublicZip = false,
    currentBuildVersion = '',
    effStateCode = 'preparing',
    shareablePublicUrl = '',
  } = ctx || {};

  const hasOrg = Boolean((orgReadiness && orgReadiness.orgName) || (parsedRepo && parsedRepo.ok && parsedRepo.owner) || rec.owner);
  const hasValidRepo = Boolean(parsedRepo && parsedRepo.ok && !parsedRepo.isProtectedTool);
  const hasPublicScopeConfirmed = Boolean(rec.step4PublicChecked || (hasValidRepo && effStateCode !== 'preparing'));
  const hasFreshZip = Boolean(
    isStandalonePublicZip ||
    (zipCheck && zipCheck.readyForUpload && rec.lastExportedZipVersion && (!currentBuildVersion || rec.lastExportedZipVersion === currentBuildVersion))
  );
  const hasUploaded = Boolean(
    ['upload_user_confirmed', 'deploy_waiting', 'live_reachable', 'latest_version_verified', 'user_inspection_done'].includes(effStateCode)
  );
  const hasPagesSet = Boolean(
    rec.step7PagesChecked ||
    ['deploy_waiting', 'live_reachable', 'latest_version_verified', 'user_inspection_done'].includes(effStateCode)
  );
  const hasDeployChecked = Boolean(
    ['live_reachable', 'latest_version_verified', 'user_inspection_done'].includes(effStateCode)
  );
  const hasLiveVerified = Boolean(
    ['latest_version_verified', 'user_inspection_done'].includes(effStateCode)
  );
  const hasQrDelivered = Boolean(hasLiveVerified && shareablePublicUrl && rec.step10QrGenerated);

  return {
    1: hasOrg,
    2: hasValidRepo,
    3: hasValidRepo,
    4: hasPublicScopeConfirmed,
    5: hasFreshZip,
    6: hasUploaded,
    7: hasPagesSet,
    8: hasDeployChecked,
    9: hasLiveVerified,
    10: hasQrDelivered,
  };
}

function downloadBlobFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function downloadSvgAsPng(svgMarkup, filename, px = 1024) {
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = px;
        canvas.height = px;
        const c2d = canvas.getContext('2d');
        c2d.fillStyle = '#ffffff';
        c2d.fillRect(0, 0, px, px);
        c2d.drawImage(img, 0, 0, px, px);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) downloadBlobFile(pngBlob, filename);
          resolve();
        }, 'image/png');
      };
      img.onerror = reject;
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function renderGithub10StepWizardPanel(wizCtx) {
  const {
    uiState,
    data,
    orgReadiness,
    parsedRepo,
    rec,
    zipCheck,
    isStandalonePublicZip,
    currentBuildVersion,
    effStateCode,
    expectedPubUrl,
    shareablePublicUrl,
    activeSlug,
    goOps5Step,
    onUpdateRecord,
    onBackToCreate6,
    makeQrSvg,
    rerender,
    toast,
  } = wizCtx;

  if (!uiState.active10Step || uiState.active10Step < 1 || uiState.active10Step > 10) {
    uiState.active10Step = 1;
  }
  const cur10 = uiState.active10Step;
  const spec = GITHUB_10_STEPS[cur10 - 1] || GITHUB_10_STEPS[0];
  const truthMap = evaluate10StepTruthStatuses({
    orgReadiness,
    parsedRepo,
    rec,
    zipCheck,
    isStandalonePublicZip,
    currentBuildVersion,
    effStateCode,
    shareablePublicUrl,
  });

  const select10Step = (n) => {
    const target = Math.min(10, Math.max(1, Number(n || 1)));
    uiState.active10Step = target;
    const targetSpec = GITHUB_10_STEPS[target - 1];
    if (targetSpec && typeof goOps5Step === 'function') {
      goOps5Step(targetSpec.opsStep, { from10Step: true });
    } else {
      rerender();
    }
  };

  const targetQrUrl = shareablePublicUrl || expectedPubUrl || '';
  if (cur10 === 10 && targetQrUrl && typeof makeQrSvg === 'function' && uiState.cachedQrUrl !== targetQrUrl && !uiState.qrLoading) {
    uiState.qrLoading = true;
    Promise.resolve(makeQrSvg(targetQrUrl)).then((res) => {
      uiState.qrLoading = false;
      uiState.cachedQrUrl = targetQrUrl;
      uiState.cachedQrSvg = (res && res.svg) ? res.svg : (typeof res === 'string' ? res : '');
      if (shareablePublicUrl && ['latest_version_verified', 'user_inspection_done'].includes(effStateCode) && uiState.cachedQrSvg) {
        onUpdateRecord({ step10QrGenerated: true });
      }
      rerender();
    }).catch(() => {
      uiState.qrLoading = false;
    });
  }

  const verifiedCount = Object.values(truthMap).filter(Boolean).length;

  // 10단계 스텝퍼 알약 바
  const pillsBar = h('div', { class: 'gh10-stepper-grid', role: 'tablist', 'aria-label': 'GitHub Pages 10단계 공개 마법사' },
    GITHUB_10_STEPS.map((s) => {
      const isVerified = Boolean(truthMap[s.no]);
      const isCurrent = s.no === cur10;
      const statusText = isVerified ? '확인됨' : (isCurrent ? '진행 중' : '미실행');
      return h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': isCurrent ? 'true' : 'false',
        id: `btn-gh10-step-${s.no}`,
        'data-gh10-step': String(s.no),
        'data-gh10-verified': isVerified ? 'true' : 'false',
        class: `gh10-pill${isCurrent ? ' is-active' : ''}${isVerified ? ' is-verified' : ''}`,
        onclick: () => select10Step(s.no),
      }, [
        h('span', { class: 'gh10-pill-num', text: isVerified ? `✓ ${s.no}` : String(s.no) }),
        h('span', { class: 'gh10-pill-lbl', text: s.title }),
        h('span', { class: 'gh10-pill-state', text: statusText }),
      ]);
    })
  );

  // 현재 단계의 필수 7요소 카드
  const curVerified = Boolean(truthMap[spec.no]);
  const detailRows = [
    ['1. 이 단계가 필요한 이유', spec.reason, 'reason'],
    ['2. 지금 해야 할 작업', spec.task, 'task'],
    ['3. 눌러야 할 버튼 이름', spec.buttonName, 'button'],
    ['4. 입력 예시', spec.inputExample, 'example'],
    ['5. 정상 진행 시 화면 상태', spec.expectedState, 'expected'],
    ['6. 오류 발생 시 해결 방법', spec.troubleshoot, 'troubleshoot'],
  ];

  // 단계별 정직한 직접 확인 보조 컨트롤 (4단계 Public 확인, 7단계 Pages 저장 확인, 10단계 주소·QR 발급)
  let stepExtraControl = null;
  if (spec.no === 4) {
    stepExtraControl = h('label', { class: 'readiness-check-row gh10-inline-confirm' }, [
      h('input', {
        type: 'checkbox',
        id: 'chk-gh10-step4-public',
        checked: rec.step4PublicChecked ? 'checked' : null,
        onchange: (e) => {
          onUpdateRecord({ step4PublicChecked: Boolean(e.target.checked) });
          rerender();
        },
      }),
      h('span', { text: 'GitHub에서 저장소 공개 범위를 [Public]으로 선택하고 [Add a README file]을 체크해 저장소를 만들었습니다.' }),
    ]);
  } else if (spec.no === 7) {
    stepExtraControl = h('label', { class: 'readiness-check-row gh10-inline-confirm' }, [
      h('input', {
        type: 'checkbox',
        id: 'chk-gh10-step7-pages',
        checked: rec.step7PagesChecked ? 'checked' : null,
        onchange: (e) => {
          onUpdateRecord({ step7PagesChecked: Boolean(e.target.checked) });
          rerender();
        },
      }),
      h('span', { text: '저장소 [Settings → Pages]에서 Branch를 [main] / [/(root)]로 맞추고 [Save]를 눌렀습니다.' }),
    ]);
  } else if (spec.no === 10) {
    const isLiveConfirmed = ['latest_version_verified', 'user_inspection_done'].includes(effStateCode) && Boolean(shareablePublicUrl);
    const qrBox = h('div', { class: 'gh10-qr-svg-holder', id: 'gh10-qr-svg-holder' });
    if (uiState.cachedQrSvg && uiState.cachedQrUrl === targetQrUrl) {
      qrBox.innerHTML = uiState.cachedQrSvg;
    } else {
      qrBox.textContent = targetQrUrl ? 'QR코드를 생성하고 있습니다…' : '2~3단계에서 저장소 이름을 정하면 QR코드가 자동 생성됩니다.';
    }

    stepExtraControl = h('div', { class: 'gh10-qr-delivery-card', id: 'gh10-step10-qr-card' }, [
      !isLiveConfirmed ? h('div', { class: 'msg warn', style: 'margin:0 0 10px' }, [
        '아직 9단계(실제 홈페이지 접속·최신 버전 확인)가 완료되지 않아 현재는 ',
        h('b', { text: '예상 주소 기준 시안 QR코드' }),
        '입니다. 포스터나 현수막을 인쇄소에 넘기기 전에는 반드시 9단계에서 실제 접속을 먼저 확인해 주세요.',
      ]) : h('div', { class: 'msg ok-box', style: 'margin:0 0 10px' }, [
        '9단계 실제 홈페이지 접속 확인이 완료된 ',
        h('b', { text: '공식 참가자 배포용 홈페이지 주소 및 QR코드' }),
        '입니다.',
      ]),
      h('div', { class: 'gh10-qr-flex' }, [
        qrBox,
        h('div', { class: 'gh10-qr-actions' }, [
          h('div', { class: 'gh10-url-readout' }, [
            h('small', { text: isLiveConfirmed ? '공식 참가자용 홈페이지 주소 (확인 완료)' : '예상 참가자용 홈페이지 주소 (접속 확인 전)' }),
            h('code', { id: 'gh10-final-url-code', text: targetQrUrl || '(저장소 주소 미입력)' }),
          ]),
          h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-top:8px' }, [
            h('button', {
              type: 'button',
              class: 'btn-sm primary',
              id: 'btn-gh10-copy-url',
              disabled: !targetQrUrl ? 'disabled' : null,
              text: '홈페이지 주소 복사',
              onclick: async () => {
                await navigator.clipboard.writeText(targetQrUrl);
                toast(`홈페이지 주소(${targetQrUrl})를 클립보드에 복사했습니다.`);
              },
            }),
            h('button', {
              type: 'button',
              class: 'btn-sm',
              id: 'btn-gh10-download-qr-png',
              disabled: !uiState.cachedQrSvg ? 'disabled' : null,
              text: 'QR코드 PNG 내려받기 (문서·공문용)',
              onclick: async () => {
                await downloadSvgAsPng(uiState.cachedQrSvg, `${activeSlug || 'conference'}-homepage-qr.png`, 1024);
                toast('고해상도 QR코드 PNG(1024×1024)를 내려받았습니다.');
              },
            }),
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-gh10-download-qr-svg',
              disabled: !uiState.cachedQrSvg ? 'disabled' : null,
              text: '인쇄용 QR코드 SVG 내려받기',
              onclick: () => {
                downloadBlobFile(new Blob([uiState.cachedQrSvg], { type: 'image/svg+xml;charset=utf-8' }), `${activeSlug || 'conference'}-homepage-qr.svg`);
                toast('벡터 인쇄용 QR코드 SVG(4모듈 보호 여백 포함)를 내려받았습니다.');
              },
            }),
          ]),
        ]),
      ]),
    ]);
  }

  return h('section', { class: 'box gh10-wizard-box', id: 'gh-10step-wizard-panel', 'aria-label': '초보자용 GitHub Pages 10단계 공개 마법사' }, [
    h('div', { class: 'gh10-head-row' }, [
      h('div', {}, [
        h('span', { class: 'starter-eyebrow', text: 'GitHub가 처음인 직원을 위한 단계별 공개 안내 · 미실행 단계 자동 완료 표시 금지' }),
        h('h3', { style: 'margin:2px 0 0;font-size:16.5px', text: `GitHub Pages 10단계 공개 마법사 (현재 ${cur10}/10단계 · 실제 확인 ${verifiedCount}/10)` }),
      ]),
      h('span', {
        class: `badge ${curVerified ? 'ok' : 'warn'}`,
        id: 'gh10-current-truth-badge',
        text: curVerified ? `${spec.no}단계 실제 확인됨` : `${spec.no}단계 진행 전·확인 대기`,
      }),
    ]),

    pillsBar,

    h('div', { class: 'gh10-step-card', id: `gh10-card-step-${spec.no}` }, [
      h('div', { class: 'gh10-card-title-row' }, [
        h('h4', { style: 'margin:0;font-size:15.5px', text: `${spec.no}단계. ${spec.title}` }),
        h('span', { class: 'f-help', style: 'margin:0', text: `아래 실행 화면(운영 ${spec.opsStep}단계)과 자동 연동됩니다` }),
      ]),
      h('dl', { class: 'gh10-7elements-grid' },
        detailRows.flatMap(([dtText, ddText, kind]) => [
          h('dt', { 'data-gh10-el': kind, text: dtText }),
          h('dd', { 'data-gh10-el-val': kind, text: ddText }),
        ])
      ),
      stepExtraControl,
      h('div', { class: 'gh10-nav-bar' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-gh10-prev',
          text: spec.no === 1 ? '← 이전 단계로 돌아가기 (제작 6. 최종 확인)' : `← 7. 이전 단계로 돌아가기 (${spec.no - 1}단계: ${GITHUB_10_STEPS[spec.no - 2].title})`,
          onclick: () => {
            if (spec.no === 1) {
              if (typeof onBackToCreate6 === 'function') onBackToCreate6();
            } else {
              select10Step(spec.no - 1);
            }
          },
        }),
        spec.no < 10 ? h('button', {
          type: 'button',
          class: 'btn-sm primary',
          id: 'btn-gh10-next',
          text: `다음 ${spec.no + 1}단계 안내 보기: ${GITHUB_10_STEPS[spec.no].title} →`,
          onclick: () => select10Step(spec.no + 1),
        }) : null,
      ]),
    ]),
  ]);
}
