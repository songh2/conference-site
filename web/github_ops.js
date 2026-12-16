// 홈페이지 운영 — GitHub에 올리고 확인하는 5단계 (§2A-5, §5, §7)
// - 처음 공개 / 같은 주소에 다시 게시 / 게시 상태 확인을 구분하고 게시용 ZIP 단독 진입을 지원한다.
// - 내부 수정용 백업 ZIP을 올리려 하면 업로드를 즉시 중단하고 '관리에서 열기'로 연결한다.
// - 원본 songh2/conference-site 뿐 아니라 현재 포크·이름을 바꾼 제작 도구 저장소도 게시 대상에서 보호한다.
// - ZIP을 먼저 만들고 저장소를 나중에 정했을 때 예상 공개 주소와 site_url을 대조해 '이 주소로 게시 파일 갱신'을 제공하고
//   오래된 ZIP은 '이전 파일'로 표시하며 현재 올릴 파일명과 버전을 크게 보여 준다.

import { h } from './form.js';
import { GITHUB_10_STEPS, renderGithub10StepWizardPanel, evaluate10StepTruthStatuses } from './github_10step_wizard.js';
export { GITHUB_10_STEPS, evaluate10StepTruthStatuses };
import { loadOrgReadiness, saveOrgReadiness } from './readiness_panel.js';
import { scopedLsKey, isProtectedToolRepository, studioProfileState } from './storage_ns.js';

export const GITHUB_OPS_STORAGE_KEY = 'conf-builder:github-ops-v1';
const HTTPS = 'https' + '://';

export const DEPLOY_VERIFY_STATES = {
  preparing: {
    code: 'preparing',
    label: '준비 중',
    badgeClass: 'warn',
    desc: '게시 대상 확인과 저장소·게시용 ZIP 준비를 진행하고 있습니다.',
  },
  upload_user_confirmed: {
    code: 'upload_user_confirmed',
    label: '업로드 사용자 확인',
    badgeClass: 'warn',
    desc: '담당자가 GitHub 저장소에 파일 업로드(Commit changes)를 마쳤다고 표시했습니다. 이제 Pages 설정과 실제 공개를 확인하세요.',
  },
  deploy_waiting: {
    code: 'deploy_waiting',
    label: '배포 확인 중',
    badgeClass: 'warn',
    desc: 'GitHub Pages 설정 후 반영을 기다리는 중입니다(최대 10분 소요 가능 · 시간 경과나 주소 입력만으로 완료 처리하지 않음).',
  },
  live_reachable: {
    code: 'live_reachable',
    label: '실제 접속 확인(버전 미확인)',
    badgeClass: 'warn',
    desc: '공개 주소 접속(HTTP 200)은 확인되었으나 현재 최신 버전 식별값(conf-site-version)과 일치하는지 아직 확정되지 않았습니다.',
  },
  latest_version_verified: {
    code: 'latest_version_verified',
    label: '공개 확인 (최신 버전 일치)',
    badgeClass: 'ok',
    desc: '게시된 홈페이지의 행사명과 버전 번호(conf-site-version)가 현재 게시 파일과 일치합니다.',
  },
  user_inspection_done: {
    code: 'user_inspection_done',
    label: '공개 확인 완료',
    badgeClass: 'ok',
    desc: '최신 버전 일치와 참가자 화면(시크릿 창·휴대폰·QR) 점검까지 모두 확인되었습니다.',
  },
  redeploy_needed: {
    code: 'redeploy_needed',
    label: '재게시 필요',
    badgeClass: 'bad',
    desc: '마지막 공개 확인 이후 원고·승인 이미지 또는 공개 주소(site_url)가 변경되었습니다. 새 게시용 ZIP을 다시 올려 주세요.',
  },
  unverifiable: {
    code: 'unverifiable',
    label: '직접 확인 필요',
    badgeClass: 'warn',
    desc: '브라우저 교차 출처(CORS) 또는 네트워크 제한으로 자동 확인이 막혔습니다. 아래 [직접 확인] 칸에서 새 탭의 제목과 하단 버전 번호를 대조해 주세요.',
  },
};

const RESERVED_GITHUB_TOP_PATHS = new Set([
  'login', 'signup', 'join', 'new', 'settings', 'organizations', 'orgs',
  'notifications', 'explore', 'marketplace', 'topics', 'trending', 'collections',
  'events', 'sponsors', 'pricing', 'features', 'security', 'enterprise', 'about',
  'contact', 'search', 'pulls', 'issues', 'codespaces', 'gist', 'apps',
]);

const MAX_GITHUB_SINGLE_FILE_BYTES = 25 * 1024 * 1024;
const MAX_GITHUB_BATCH_FILE_COUNT = 100;

export const OPS_5_STEPS = [
  { id: 'ops-1', step: 1, icon: '1', title: '게시 대상 선택', sub: '제작 완료 행사 · 게시용 ZIP 확인' },
  { id: 'ops-2', step: 2, icon: '2', title: '저장소 준비', sub: '기관 소유자·이름 · 주소 대조' },
  { id: 'ops-3', step: 3, icon: '3', title: '파일 올리기', sub: '압축 해제 · Upload files · Commit' },
  { id: 'ops-4', step: 4, icon: '4', title: 'Pages 켜기', sub: 'Settings → Pages 배포 원본 설정' },
  { id: 'ops-5', step: 5, icon: '5', title: '실제 공개 확인', sub: 'Actions · Visit site · 버전 확인' },
];

export const githubOpsUiState = {
  subMode: 'first-publish',    // 'first-publish' | 'update-site' | 'check-status' | 'troubleshoot' | 'retire-handover'
  rightView: 'github-guide',   // 'github-guide' | 'public-preview' | 'publish-result'
  activeStep: 1,               // 1..5 (운영 1 ~ 운영 5)
  active10Step: 1,             // 1..10 (초보자용 10단계 공개 마법사)
  cachedQrUrl: '',
  cachedQrSvg: '',
  qrLoading: false,
  osTab: 'mac',                // 'mac' | 'win'
  draftRepoInput: '',
  draftPublicUrlInput: '',
  manualObservedTitle: '',
  manualObservedVersion: '',
  folderCheckReport: null,
  remoteCheckBusy: false,
  remoteCheckNote: '',
  standaloneZipReport: null,   // { fileName, audit, blockedBackupFile }
  staleZipHistory: [],         // [{ fileName, version, siteUrl, markedAt }]
  handoverBannerText: '',      // 제작 6 또는 관리 4에서 인계된 안내 문구
  drillBackupRoom: null,
  drillActive: false,
};

if (typeof window !== 'undefined') {
  window.__confStudioGithubOpsState = githubOpsUiState;
}

export function suggestRepoSlugFromEvent(data) {
  const d = data || {};
  const toolRepoTail = String(studioProfileState.primaryToolRepo || '').split('/')[1]?.toLowerCase() || '';
  const rawSlug = String(d.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (rawSlug && !rawSlug.startsWith('sample-') && rawSlug !== 'conference-site' && rawSlug !== toolRepoTail) {
    return rawSlug;
  }
  const enTitle = String((d.title && d.title.en) || '').toLowerCase();
  const yr = String((d.dates && d.dates.start) || '2027').slice(0, 4).replace(/[^0-9]/g, '') || '2027';
  const words = enTitle.replace(/[^a-z0-9\s]+/g, ' ').trim().split(/\s+/).filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'conference', 'symposium', 'workshop'].includes(w)).slice(0, 2);
  if (words.length) {
    const candidate = `${words.join('-')}-${yr}`;
    if (candidate !== toolRepoTail && candidate !== 'conference-site') return candidate;
  }
  return `spring-${yr}`;
}

// 엄격한 GitHub 저장소 관리 URL 파서 (§2A-5 #2: 원본 + 현재 포크·이름 변경된 제작 도구 저장소까지 모두 보호)
export function parseGithubRepoUrl(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) {
    return {
      ok: false,
      empty: true,
      errorKo: `GitHub 저장소 주소를 붙여 넣어 주세요. (예: ${HTTPS}github.com/example-lab/spring-2027)`,
    };
  }
  let u;
  try {
    u = new URL(s);
  } catch (e) {
    return {
      ok: false,
      errorKo: `올바른 웹 주소(URL) 형식이 아닙니다. ${HTTPS}github.com/조직이름/저장소이름 형태로 입력해 주세요.`,
    };
  }
  if (u.protocol !== 'https:') {
    return { ok: false, errorKo: '보안 연결(https://)로 시작하는 GitHub 저장소 주소만 허용됩니다.' };
  }
  if (u.username || u.password) {
    return { ok: false, errorKo: '비밀번호·토큰·로그인 정보가 포함된 주소는 사용할 수 없습니다. 순수 저장소 주소만 붙여 넣으세요.' };
  }
  if (u.hostname.toLowerCase() !== 'github.com') {
    if (u.hostname.toLowerCase().endsWith('.github.io')) {
      return {
        ok: false,
        errorKo: `입력하신 주소는 참가자용 공개 주소(*.github.io)입니다. 여기에는 관리용 저장소 주소(${HTTPS}github.com/소유자/저장소)를 입력해 주세요.`,
      };
    }
    return { ok: false, errorKo: `정확한 github.com 호스트가 아닙니다(${u.hostname}). 유사 도메인이나 외부 주소는 거부됩니다.` };
  }

  const segs = u.pathname.split('/').filter(Boolean);
  if (segs.length < 2) {
    return { ok: false, errorKo: `소유자(조직)와 저장소 이름이 모두 포함되어야 합니다. 정상 예시: ${HTTPS}github.com/example-lab/spring-2027` };
  }
  const owner = segs[0];
  const repo = segs[1].replace(/\.git$/i, '');
  if (RESERVED_GITHUB_TOP_PATHS.has(owner.toLowerCase())) {
    return { ok: false, errorKo: `저장소 화면이 아닌 GitHub 기능 화면(/${owner}) 주소입니다. 정상 예시: ${HTTPS}github.com/example-lab/spring-2027` };
  }
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner) || !/^[A-Za-z0-9._-]{1,100}$/.test(repo) || repo === '.' || repo === '..') {
    return { ok: false, errorKo: `소유자 또는 저장소 이름 형식이 올바르지 않습니다. 정상 예시: ${HTTPS}github.com/example-lab/spring-2027` };
  }
  if (segs.length > 2) {
    const sub = segs[2].toLowerCase();
    if (!(sub === 'tree' && segs.length === 4)) {
      return {
        ok: false,
        errorKo: `저장소 하위 관리/이슈 화면(/${segs.slice(2).join('/')}) 대신 저장소 기본 주소(${HTTPS}github.com/${owner}/${repo})를 넣어 주세요.`,
      };
    }
  }
  if ((owner.toLowerCase() === 'songh2' && repo.toLowerCase() === 'conference-site') || isProtectedToolRepository(owner, repo)) {
    return {
      ok: false,
      isToolRepo: true,
      errorKo: `이 주소(${owner}/${repo})는 홈페이지 제작 스튜디오 도구(원본 또는 포크) 저장소입니다! 제작 도구를 행사 파일로 덮어쓰지 않도록 행사 전용 별도 저장소 주소를 입력해 주세요.`,
    };
  }

  const detectedBranch = (segs[2] && segs[2].toLowerCase() === 'tree' && segs[3]) ? segs[3] : '';
  const isOrgRootSite = repo.toLowerCase() === `${owner.toLowerCase()}.github.io`;
  const expectedPublicUrl = isOrgRootSite
    ? `${HTTPS}${owner.toLowerCase()}.github.io/`
    : `${HTTPS}${owner.toLowerCase()}.github.io/${repo}/`;
  const adminUrl = `${HTTPS}github.com/${owner}/${repo}`;

  return {
    ok: true,
    owner,
    repo,
    detectedBranch,
    isOrgRootSite,
    adminUrl,
    expectedPublicUrl,
    uploadUrl: `${adminUrl}/upload`,
    pagesSettingsUrl: `${adminUrl}/settings/pages`,
    actionsUrl: `${adminUrl}/actions`,
    downloadBranchZipUrl: (br = 'main') => `${adminUrl}/archive/refs/heads/${encodeURIComponent(br)}.zip`,
  };
}

export function parseParticipantPublicUrl(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) {
    return { ok: false, empty: true, errorKo: '게시된 참가자용 홈페이지 주소(Visit site 결과)를 붙여 넣어 주세요.' };
  }
  let u;
  try {
    u = new URL(s);
  } catch (e) {
    return { ok: false, errorKo: '올바른 https:// 웹 주소 형식이 아닙니다.' };
  }
  if (u.protocol !== 'https:') {
    return { ok: false, errorKo: '참가자 공유용 주소는 반드시 https:// 보안 주소여야 합니다(file://, http://, javascript: 등 거부).' };
  }
  if (u.username || u.password) {
    return { ok: false, errorKo: '인증 정보가 포함된 URL은 참가자 공유용으로 사용할 수 없습니다.' };
  }
  const hostLower = u.hostname.toLowerCase();
  if (
    hostLower === 'localhost'
    || hostLower === '127.0.0.1'
    || hostLower === '0.0.0.0'
    || hostLower.endsWith('.local')
    || hostLower.endsWith('.localtest')
    || /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(hostLower)
  ) {
    return { ok: false, errorKo: '로컬 시험 주소(localhost·내부망 IP)는 외부 참가자가 열 수 없으므로 공유용 주소로 저장할 수 없습니다.' };
  }
  if (hostLower === 'github.com' || hostLower === 'www.github.com' || hostLower === 'raw.githubusercontent.com') {
    return {
      ok: false,
      isAdminRepoUrl: true,
      errorKo: 'GitHub 코드 관리 화면 주소(github.com)는 참가자용 홈페이지 주소가 아닙니다! Settings → Pages → [Visit site]로 열린 공개 주소(예: https://조직.github.io/행사명/)를 넣어 주세요.',
    };
  }
  if (isProtectedToolRepository(hostLower.replace(/\.github\.io$/, ''), (u.pathname.split('/').filter(Boolean)[0] || ''))) {
    return {
      ok: false,
      isToolRepoUrl: true,
      errorKo: '제작 도구(스튜디오) 자체의 GitHub Pages 주소입니다. 행사 전용 공개 주소를 입력해 주세요.',
    };
  }
  let normalized = u.toString();
  if (!u.pathname || u.pathname === '/') {
    normalized = `${u.origin}/${u.search}${u.hash}`;
  } else if (!/\.[A-Za-z0-9]{2,5}$/.test(u.pathname) && !u.pathname.endsWith('/')) {
    normalized = `${u.origin}${u.pathname}/${u.search}${u.hash}`;
  }
  return {
    ok: true,
    url: normalized,
    host: u.hostname,
    pathname: u.pathname,
    isGithubIo: hostLower.endsWith('.github.io'),
    isCustomDomain: !hostLower.endsWith('.github.io'),
  };
}

export function analyzeZipForGithubUpload(audit) {
  if (!audit || !Array.isArray(audit.files)) {
    return {
      ready: false,
      reasonKo: '아직 게시용 ZIP 파일 목록 검사가 실행되지 않았습니다.',
      missingRequired: ['index.html', 'conference.json', '.nojekyll', 'README.md'],
      oversizeFiles: [],
      exceeds100Files: false,
      batches: [],
      totalFiles: 0,
      totalBytes: 0,
      buildVersion: '',
    };
  }
  const files = audit.files;
  const pathSet = new Set(files.map((f) => f.path));
  const required = ['index.html', 'conference.json', '.nojekyll', 'README.md'];
  const missingRequired = required.filter((req) => !pathSet.has(req));
  const unwantedFiles = files.filter((f) => f.path.endsWith('.DS_Store') || f.path.startsWith('internal/') || f.path.includes('HANDOVER'));
  const oversizeFiles = files.filter((f) => Number(f.bytes || 0) > MAX_GITHUB_SINGLE_FILE_BYTES);
  const exceeds100Files = files.length > MAX_GITHUB_BATCH_FILE_COUNT;

  const batches = [];
  if (exceeds100Files) {
    const sorted = files.slice().sort((a, b) => a.path.localeCompare(b.path));
    for (let i = 0; i < sorted.length; i += MAX_GITHUB_BATCH_FILE_COUNT) {
      const slice = sorted.slice(i, i + MAX_GITHUB_BATCH_FILE_COUNT);
      batches.push({
        batchNo: batches.length + 1,
        count: slice.length,
        firstPath: slice[0].path,
        lastPath: slice[slice.length - 1].path,
        paths: slice.map((x) => x.path),
      });
    }
  }

  return {
    ready: Boolean(audit.ok && missingRequired.length === 0 && oversizeFiles.length === 0 && unwantedFiles.length === 0),
    missingRequired,
    unwantedFiles,
    oversizeFiles,
    exceeds100Files,
    batches,
    totalFiles: files.length,
    totalBytes: Number(audit.total_bytes || 0),
    buildVersion: audit.build_version || '',
  };
}

export function inspectUnzippedFolderFiles(fileList, expectedZipAudit) {
  const arr = Array.from(fileList || []);
  if (!arr.length) return { ok: false, errorKo: '선택된 폴더에 파일이 없습니다.' };
  const relPaths = arr.map((f) => {
    const rel = String(f.webkitRelativePath || f.name || '').replace(/\\/g, '/');
    const parts = rel.split('/').filter(Boolean);
    return {
      relPath: parts.length > 1 ? parts.slice(1).join('/') : parts[0],
      rawPath: rel,
      size: Number(f.size || 0),
    };
  }).filter((x) => x.relPath && !x.relPath.endsWith('.DS_Store'));

  const pathMap = new Map(relPaths.map((x) => [x.relPath, x.size]));
  const hasRootIndex = pathMap.has('index.html');
  const nestedIndex = relPaths.find((x) => x.relPath !== 'index.html' && x.relPath.endsWith('/index.html'));
  const zipInside = relPaths.find((x) => x.relPath.toLowerCase().endsWith('.zip'));
  const hasNojekyll = pathMap.has('.nojekyll');
  const hasConfJson = pathMap.has('conference.json');

  const issues = [];
  const fixes = [];
  if (!hasRootIndex && nestedIndex) {
    const outerDir = nestedIndex.relPath.slice(0, -'/index.html'.length);
    issues.push(`폴더 중첩 감지: 최상위에 index.html 이 없고 '${outerDir}/index.html' 안에 한 겹 더 들어 있습니다.`);
    fixes.push(`바깥 폴더를 통째로 올리면 404가 납니다. 안쪽 '${outerDir}' 폴더를 열어 index.html 과 assets 폴더가 바로 보이는 상태에서 안쪽 항목만 끌어넣으세요.`);
  } else if (!hasRootIndex) {
    issues.push('선택한 폴더 최상위에서 index.html 을 찾지 못했습니다.');
    fixes.push('게시용 ZIP의 압축을 제대로 풀었는지 확인하세요(수정용 백업 ZIP이 아닌 홈페이지 게시용 ZIP이어야 합니다).');
  }
  if (zipInside) {
    issues.push(`폴더 안에 압축 파일(${zipInside.relPath})이 함께 들어 있습니다.`);
    fixes.push('ZIP 파일 자체는 GitHub에 올리지 마세요.');
  }
  if (!hasNojekyll) {
    issues.push('숨김 파일인 .nojekyll 이 보이지 않거나 누락되었습니다.');
    fixes.push('Mac은 Command+Shift+.(마침표), Windows는 탐색기 [보기 → 표시 → 숨긴 항목]을 켜서 .nojekyll 을 함께 올리거나, 업로드 후 GitHub [Add file → Create new file]에서 이름에 .nojekyll 을 적어 저장하세요.');
  }
  if (!hasConfJson) issues.push('공개용 conference.json 파일이 누락되었습니다.');

  const missingAssets = [];
  if (expectedZipAudit && Array.isArray(expectedZipAudit.files)) {
    for (const ef of expectedZipAudit.files) {
      if (ef.path.startsWith('assets/') && !pathMap.has(ef.path)) missingAssets.push(ef.path);
    }
  }
  if (missingAssets.length) {
    issues.push(`필수 이미지·자료 파일 ${missingAssets.length}개가 누락되었습니다: ${missingAssets.slice(0, 4).join(', ')}`);
    fixes.push('assets 폴더 전체를 빠짐없이 함께 끌어넣어야 사진과 PDF가 깨지지 않습니다.');
  }

  return { ok: issues.length === 0, fileCount: relPaths.length, hasRootIndex, hasNojekyll, missingAssets, issues, fixes };
}

export function computeRemovedGithubFilesJS(previousFiles, currentFiles) {
  const PROTECTED = new Set(['CNAME', '.nojekyll', 'README.md', 'LICENSE', '.gitignore']);
  const prevMap = new Map();
  for (const f of (previousFiles || [])) {
    const p = typeof f === 'string' ? f : f.path;
    if (p) prevMap.set(p, f.sha256 || '');
  }
  const curMap = new Map();
  for (const f of (currentFiles || [])) {
    const p = typeof f === 'string' ? f : f.path;
    if (p) curMap.set(p, f.sha256 || '');
  }
  const added = [];
  const replaced = [];
  const removedCandidates = [];
  const preservedExternal = [];

  for (const [p, sha] of curMap.entries()) {
    if (!prevMap.has(p)) added.push(p);
    else if (!sha || !prevMap.get(p) || sha !== prevMap.get(p)) replaced.push(p);
  }
  for (const [p] of prevMap.entries()) {
    if (curMap.has(p)) continue;
    const base = p.split('/').pop() || p;
    if (PROTECTED.has(p) || PROTECTED.has(base) || !p.startsWith('assets/')) preservedExternal.push(p);
    else removedCandidates.push(p);
  }
  return { added, replaced, removedCandidates, preservedExternal };
}

function makeTargetIsolationKey(eventSlug, owner, repo, branch = 'main', folder = '/(root)') {
  const s = String(eventSlug || 'draft').trim() || 'draft';
  const o = String(owner || '_unlinked').trim().toLowerCase() || '_unlinked';
  const r = String(repo || '_unlinked').trim().toLowerCase() || '_unlinked';
  const b = String(branch || 'main').trim() || 'main';
  const f = String(folder || '/(root)').trim() || '/(root)';
  return `${s}::${o}/${r}::${b}::${f}`;
}

function loadAllOpsRecords() {
  try {
    const raw = localStorage.getItem(scopedLsKey(GITHUB_OPS_STORAGE_KEY));
    return raw ? JSON.parse(raw) : { byEventRepo: {}, activeTargetByEvent: {} };
  } catch (e) {
    return { byEventRepo: {}, activeTargetByEvent: {} };
  }
}

function saveAllOpsRecords(store) {
  try {
    localStorage.setItem(scopedLsKey(GITHUB_OPS_STORAGE_KEY), JSON.stringify(store));
  } catch (e) { /* ignore */ }
}

export function clearDeployRecordForEvent(data) {
  if (!data) return;
  const store = loadAllOpsRecords();
  const slug = String(data.slug || 'draft').trim() || 'draft';
  delete store.activeTargetByEvent[slug];
  saveAllOpsRecords(store);
}

export function getIsolatedDeployRecord(data) {
  const store = loadAllOpsRecords();
  const slug = String((data && data.slug) || 'draft').trim() || 'draft';
  const activeMeta = store.activeTargetByEvent[slug] || { owner: '', repo: '', branch: 'main', folder: '/(root)' };
  const key = makeTargetIsolationKey(slug, activeMeta.owner, activeMeta.repo, activeMeta.branch, activeMeta.folder);
  const rec = store.byEventRepo[key] || {
    eventSlug: slug,
    owner: activeMeta.owner || '',
    repo: activeMeta.repo || '',
    branch: activeMeta.branch || 'main',
    folder: activeMeta.folder || '/(root)',
    adminUrl: activeMeta.owner && activeMeta.repo ? `${HTTPS}github.com/${activeMeta.owner}/${activeMeta.repo}` : '',
    expectedPublicUrl: '',
    confirmedPublicUrl: '',
    verifyState: 'preparing',
    uploadConfirmedAt: '',
    pagesConfiguredAt: '',
    lastVerifiedVersion: '',
    lastVerifiedTitle: '',
    lastVerifiedAt: '',
    lastExportedZipVersion: '',
    lastExportedZipName: '',
    lastExportedZipFiles: [],
    lastExportedAt: '',
    humanChecks: {},
    roleOwnerDesc: '학회 홍보·행정 담당 (GitHub Organization 저장소 관리자)',
    backupLocationDesc: '기관 Google Workspace 공유 드라이브 / 학회 내부원본 보관 폴더 (비공개)',
  };
  return { key, rec, store };
}

export function updateIsolatedDeployRecord(data, patch, newTargetMeta = null) {
  const store = loadAllOpsRecords();
  const slug = String((data && data.slug) || 'draft').trim() || 'draft';
  const priorMeta = store.activeTargetByEvent[slug] || { owner: '', repo: '', branch: 'main', folder: '/(root)' };
  const priorKey = makeTargetIsolationKey(slug, priorMeta.owner, priorMeta.repo, priorMeta.branch, priorMeta.folder);
  const priorRec = store.byEventRepo[priorKey] || store.byEventRepo[makeTargetIsolationKey(slug, '', '', 'main', '/(root)')] || null;
  if (newTargetMeta) {
    store.activeTargetByEvent[slug] = {
      owner: newTargetMeta.owner || '',
      repo: newTargetMeta.repo || '',
      branch: newTargetMeta.branch || 'main',
      folder: newTargetMeta.folder || '/(root)',
    };
  }
  const activeMeta = store.activeTargetByEvent[slug] || { owner: '', repo: '', branch: 'main', folder: '/(root)' };
  const key = makeTargetIsolationKey(slug, activeMeta.owner, activeMeta.repo, activeMeta.branch, activeMeta.folder);
  const prev = store.byEventRepo[key] || {
    eventSlug: slug,
    owner: activeMeta.owner || '',
    repo: activeMeta.repo || '',
    branch: activeMeta.branch || 'main',
    folder: activeMeta.folder || '/(root)',
    verifyState: 'preparing',
    humanChecks: {},
    lastExportedZipVersion: (priorRec && priorRec.lastExportedZipVersion) || '',
    lastExportedZipName: (priorRec && priorRec.lastExportedZipName) || '',
    lastExportedZipFiles: (priorRec && Array.isArray(priorRec.lastExportedZipFiles)) ? priorRec.lastExportedZipFiles : [],
    lastExportedAt: (priorRec && priorRec.lastExportedAt) || '',
    roleOwnerDesc: '학회 홍보·행정 담당 (GitHub Organization 저장소 관리자)',
    backupLocationDesc: '기관 Google Workspace 공유 드라이브 / 학회 내부원본 보관 폴더 (비공개)',
  };
  const next = Object.assign({}, prev, patch);
  store.byEventRepo[key] = next;
  saveAllOpsRecords(store);
  return next;
}

export function resolveEffectiveDeployState(rec, currentBuildVersion) {
  const base = (rec && rec.verifyState) || 'preparing';
  if (
    rec
    && rec.lastVerifiedVersion
    && currentBuildVersion
    && rec.lastVerifiedVersion !== currentBuildVersion
    && ['latest_version_verified', 'user_inspection_done', 'live_reachable'].includes(base)
  ) {
    return 'redeploy_needed';
  }
  return DEPLOY_VERIFY_STATES[base] ? base : 'preparing';
}

export function verifyFetchedPublicHtmlString(htmlText, expectedVersion, expectedTitleKo) {
  const raw = String(htmlText || '');
  if (!raw.trim()) {
    return { state: 'unverifiable', reasonKo: '응답 본문이 비어 있습니다.' };
  }
  const metaMatch = /<meta\s+name=["']conf-site-version["']\s+content=["']([^"']+)["']/i.exec(raw);
  const footMatch = /data-conf-version=["']([^"']+)["']/i.exec(raw);
  let observedVer = (metaMatch && metaMatch[1].trim()) || (footMatch && footMatch[1].trim()) || '';
  let observedTitle = '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    observedVer = observedVer
      || (doc.querySelector('meta[name="conf-site-version"]')?.getAttribute('content') || '').trim()
      || (doc.querySelector('[data-conf-version]')?.getAttribute('data-conf-version') || '').trim();
    const h1Text = (doc.querySelector('h1')?.textContent || '').replace(/\s+/g, ' ').trim();
    const docTitle = (doc.querySelector('title')?.textContent || '').replace(/\s+/g, ' ').trim();
    observedTitle = h1Text || docTitle;
  } else {
    const h1m = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(raw);
    const tm = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
    observedTitle = ((h1m && h1m[1]) || (tm && tm[1]) || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  const normExpTitle = String(expectedTitleKo || '').replace(/\s+/g, ' ').trim();
  const titleMatches = Boolean(normExpTitle && (raw.includes(normExpTitle) || (observedTitle && observedTitle.includes(normExpTitle.slice(0, 8)))));

  if (expectedVersion && observedVer === expectedVersion) {
    return {
      state: 'latest_version_verified',
      observedVersion: observedVer,
      observedTitle,
      reasonKo: `게시된 페이지의 버전 식별값(${observedVer})과 행사명이 현재 게시 파일과 정확히 일치합니다.`,
    };
  }
  if (observedVer && expectedVersion && observedVer !== expectedVersion) {
    return {
      state: 'redeploy_needed',
      observedVersion: observedVer,
      observedTitle,
      reasonKo: `게시된 페이지가 이전 버전(${observedVer})입니다. 현재 게시 파일(${expectedVersion})이 아직 반영되지 않았거나 새 파일 업로드가 필요합니다(최대 10분 소요 가능).`,
    };
  }
  if (titleMatches) {
    return {
      state: 'live_reachable',
      observedVersion: observedVer || '(버전 표식 없음)',
      observedTitle,
      reasonKo: '홈페이지 접속과 행사명은 확인되었으나 최신 버전 번호(conf-site-version)가 확인되지 않았습니다. 최신 파일로 완료 처리하지 않습니다.',
    };
  }
  return {
    state: 'live_reachable',
    wrongSiteWarning: true,
    observedVersion: observedVer || '(미확인)',
    observedTitle: observedTitle || '(제목 미상)',
    reasonKo: `HTTP 200 응답은 열렸으나 다른 사이트이거나 README 초기 화면('${observedTitle || '제목 없음'}')입니다. 최신 행사 홈페이지로 완료 처리하지 않습니다!`,
  };
}

const HUMAN_CHECKLIST_ITEMS = [
  ['incognito_title_dates', '로그아웃 또는 시크릿 창에서 정확한 행사명·날짜·장소가 보입니다.'],
  ['mobile_program_speakers', '휴대폰 화면에서 시간표와 연사 소개가 가로 잘림 없이 읽힙니다.'],
  ['images_pdfs_loaded', '승인한 대표 이미지와 안내 PDF·자료가 깨지지 않고 열립니다.'],
  ['reg_link_no_submit', '참가 신청 버튼이 정상 열리는지 확인했습니다(실제 시험 제출은 하지 않음).'],
  ['ko_en_toggle', '한국어/영문(KO/EN) 전환과 QR 코드가 실제 공개 주소와 일치합니다.'],
];

const TROUBLESHOOTING_6_ROWS = [
  {
    id: 'no-settings-pages',
    symptom: 'Settings 또는 Pages가 안 보임',
    guide: '저장소 기본 주소(github.com/조직/저장소)인지, 본인 계정에 저장소 Admin 권한이 있는지, 기관 조직(Organization) 공개 범위 정책을 확인하세요.',
    actionLabel: '내 조직 확인 ↗',
    actionHref: `${HTTPS}github.com/settings/organizations`,
  },
  {
    id: 'no-branch',
    symptom: '브랜치가 없음',
    guide: '빈 저장소에는 브랜치가 없습니다. 운영 3에서 파일을 Commit changes로 먼저 저장하거나 Add README를 추가한 뒤 Pages에서 main을 고르세요.',
    actionLabel: '운영 3. 파일 올리기',
    jumpOpsStep: 3,
  },
  {
    id: '404-or-readme',
    symptom: '404 또는 README만 보임',
    guide: 'Actions 배포 완료(최대 10분) 여부, Code 최상위 루트에 index.html이 바로 있는지(바깥 폴더 중첩 여부), Settings → Pages의 main · /(root) 설정을 대조하세요.',
    actionLabel: '운영 3. 폴더 검사',
    jumpOpsStep: 3,
  },
  {
    id: 'broken-images-assets',
    symptom: '사진·자료만 깨짐',
    guide: 'assets/ 폴더가 함께 올라갔는지, 대표 이미지의 공개 승인 여부(미승인·모의 이미지는 공개본에서 자동 제외됨)를 확인하세요.',
    actionLabel: '운영 1. 게시 대상 확인',
    jumpOpsStep: 1,
  },
  {
    id: 'old-content-cached',
    symptom: '예전 내용이 보임',
    guide: 'Actions의 pages-build-deployment 완료 표시를 확인한 뒤 시크릿 창에서 열고 하단 버전 번호(v1-...)가 현재 버전과 같은지 대조하세요.',
    actionLabel: '운영 5. 실제 공개 확인',
    jumpOpsStep: 5,
  },
  {
    id: 'registration-broken',
    symptom: '참가 신청이 작동 안 함',
    guide: '홈페이지 공개(GitHub Pages)와 신청 접수 링크(Google Forms 응답자 링크 / Apps Script /exec)를 따로 확인하세요.',
    actionLabel: '신청 설정 확인 →',
    jumpPath: 'registration.form_url',
  },
];

function renderOpsVisualGuideCard(stepNo, ctx) {
  const owner = ctx.owner || 'example-lab';
  const repo = ctx.repo || 'spring-2027';
  const branch = ctx.branch || 'main';
  const pubUrl = ctx.confirmedPublicUrl || ctx.expectedPublicUrl || `${HTTPS}${owner}.github.io/${repo}/`;

  const diagrams = {
    1: {
      title: '운영 1 안내 · 게시 대상 및 공개 허용 파일 확인',
      bar: `게시 대상: ${ctx.eventTitle || repo} · 버전 ${ctx.buildVersion || '확인 중'}`,
      rows: [
        ['홈페이지 게시용 ZIP만 업로드 대상입니다', 'index.html · 공개용 conference.json · .nojekyll · README.md · 승인된 assets/ 만 포함됩니다.'],
        ['수정용 백업 ZIP은 업로드 금지', 'HANDOVER.md나 internal/ 폴더가 든 백업 ZIP은 공개 저장소에 올리지 않고 [홈페이지 관리]에서만 엽니다.'],
      ],
    },
    2: {
      title: '운영 2 안내 · GitHub 새 저장소 만들기 및 주소 대조',
      bar: `${HTTPS}github.com/new  →  ${HTTPS}github.com/${owner}/${repo}`,
      rows: [
        ['Owner (소유자) 선택', `개인 계정이 아닌 학회·기관 조직 '${owner}' 를 선택합니다.`],
        ['Repository name (저장소 이름)', `'${repo}' 를 붙여 넣고 Public + Add a README file 켜기 → [Create repository]`],
        ['관리 주소 vs 참가자 공개 주소 구분', `관리용(github.com/${owner}/${repo})과 참가자용(${pubUrl})을 구분해 대조합니다.`],
      ],
    },
    3: {
      title: '운영 3 안내 · 압축 해제 후 브라우저에서 파일 올리기',
      bar: `${HTTPS}github.com/${owner}/${repo}/upload/${branch}`,
      rows: [
        ['ZIP 압축을 먼저 풉니다', 'ZIP 파일 자체나 바깥 폴더 한 겹을 통째로 올리지 말고, 안쪽 index.html 과 assets/ 폴더를 함께 선택합니다.'],
        ['Code → Add file → Upload files', '파일들을 끌어다 놓은 뒤 아래 초록색 [Commit changes (변경사항 저장)] 버튼을 누릅니다.'],
      ],
    },
    4: {
      title: '운영 4 안내 · Settings → Pages 홈페이지 공개 켜기',
      bar: `${HTTPS}github.com/${owner}/${repo}/settings/pages`,
      rows: [
        ['Source (배포 원본)', '새 정적 사이트는 [Deploy from a branch (브랜치에서 배포)]를 고릅니다(기존 Actions·도메인 설정은 임의 변경 금지).'],
        ['Branch & Folder', `브랜치 '${branch}' · 폴더 '/ (root)' 를 선택하고 옆의 [Save (저장)] 클릭!`],
      ],
    },
    5: {
      title: '운영 5 안내 · Actions 배포 완료 및 Visit site 버전 대조',
      bar: pubUrl,
      rows: [
        ['Actions → 최신 배포 초록색(✓) 확인', '반영에 최대 10분 걸릴 수 있습니다.'],
        ['Settings → Pages → Visit site', `열린 참가자 주소(${pubUrl})를 복사해 왼쪽 확인 칸에 붙여 넣고 버전 번호(conf-site-version)를 확인합니다.`],
      ],
    },
  };

  const info = diagrams[stepNo] || diagrams[1];
  return h('div', { class: 'gh-visual-guide-card', id: 'gh-visual-guide-card' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;margin-bottom:8px' }, [
      h('span', { class: 'badge warn', text: 'GitHub 화면 따라하기 모식도 (개인 계정 미포함)' }),
      h('span', { class: 'f-help', style: 'margin:0', text: `운영 ${stepNo} / 5 단계` }),
    ]),
    h('h4', { style: 'margin:0 0 8px;font-size:15px', text: info.title }),
    h('div', { class: 'gh-mock-browser-bar' }, [
      h('span', { class: 'gh-mock-dots', text: '● ● ●' }),
      h('code', { style: 'font-size:12px;word-break:break-all', text: info.bar }),
    ]),
    h('div', { class: 'gh-mock-callouts' }, info.rows.map(([btnName, desc], i) =>
      h('div', { class: 'gh-mock-callout-row' }, [
        h('div', { class: 'gh-mock-btn-pill', text: `${i + 1}. ${btnName}` }),
        h('div', { class: 'f-help', style: 'margin:3px 0 0;color:var(--ink-2)', text: desc }),
      ])
    )),
  ]);
}

export function clearGithubRightPaneOverlay() {
  if (typeof document === 'undefined') return;
  const ov = document.getElementById('gh-right-pane-overlay');
  const stage = document.getElementById('frame-stage');
  if (ov) ov.hidden = true;
  if (stage) stage.style.display = '';
}

function syncRightPaneOverlayForGithubOps(isOpsActive, viewMode, contentBuilder) {
  if (typeof document === 'undefined') return;
  const wrap = document.getElementById('frame-wrap');
  const stage = document.getElementById('frame-stage');
  if (!wrap || !stage) return;
  let ov = document.getElementById('gh-right-pane-overlay');
  if (!isOpsActive || viewMode === 'public-preview') {
    if (ov) ov.hidden = true;
    stage.style.display = '';
    return;
  }
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'gh-right-pane-overlay';
    ov.className = 'gh-right-pane-overlay';
    wrap.appendChild(ov);
  }
  ov.hidden = false;
  stage.style.display = 'none';
  ov.innerHTML = '';
  const built = contentBuilder();
  if (built) ov.appendChild(built);
}

function renderStructuredHelpDrawer(whatText, successText, failText) {
  return h('details', { class: 'step-structured-help', style: 'margin-top:12px' }, [
    h('summary', { text: '도움말 · 무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' }),
    h('div', { class: 'step-structured-help-body' }, [
      h('p', {}, [h('b', { text: '무엇을 하나요: ' }), whatText]),
      h('p', {}, [h('b', { text: '성공하면 어떻게 보이나요: ' }), successText]),
      h('p', {}, [h('b', { text: '안 될 때: ' }), failText]),
    ]),
  ]);
}

export function renderGithubOpsStudio(hooks) {
  const {
    getState,
    onChanged,
    saveNow,
    renderNav,
    renderTab,
    setPreviewBuildMode,
    refreshPreview,
    refreshCheck,
    refreshZipAudit,
    downloadZip,
    downloadHandover,
    jumpToPath,
    onNavigateOpsStep = null,
    onAuditStandaloneZip = null,
    onRouteBackupZipToManage = null,
    onOpenManageFromBackup = null,
    recentProjects = [],
    onSelectRecentProjectForOps = null,
    verifyRemoteUrlViaServer,
    makeQrSvg = null,
    onBackToCreate6 = null,
    toast,
  } = hooks;

  const st = getState();
  const d = st.data || {};
  const standalone = githubOpsUiState.standaloneZipReport;
  const isStandalonePublicZip = Boolean(standalone && standalone.audit && standalone.audit.ok && standalone.audit.zip_kind === 'public_site');

  const orgReadiness = loadOrgReadiness();
  const { rec } = getIsolatedDeployRecord(d);
  const audit = isStandalonePublicZip ? standalone.audit : st.lastZipAudit;
  const zipCheck = analyzeZipForGithubUpload(audit);
  const currentBuildVersion = zipCheck.buildVersion || (st.lastPublicBuildVersion || '');
  const effStateCode = resolveEffectiveDeployState(rec, currentBuildVersion);
  const effMeta = DEPLOY_VERIFY_STATES[effStateCode] || DEPLOY_VERIFY_STATES.preparing;

  const eventTitleKo = isStandalonePublicZip
    ? (standalone.audit.title_ko || standalone.audit.slug || standalone.fileName)
    : (String((d.title && (d.title.ko || d.title.en)) || d.slug || '').split('\n')[0].trim());

  if (!audit && !isStandalonePublicZip && st.check && st.check.errors.length === 0 && !st.zipAuditLoading && typeof refreshZipAudit === 'function') {
    setTimeout(() => refreshZipAudit(true), 0);
  }

  if (!githubOpsUiState.draftRepoInput && rec.adminUrl) {
    githubOpsUiState.draftRepoInput = rec.adminUrl;
  }
  if (!githubOpsUiState.draftPublicUrlInput && (rec.confirmedPublicUrl || (isStandalonePublicZip ? standalone.audit.site_url : d.site_url))) {
    githubOpsUiState.draftPublicUrlInput = rec.confirmedPublicUrl || (isStandalonePublicZip ? standalone.audit.site_url : d.site_url) || '';
  }

  const parsedRepo = parseGithubRepoUrl(githubOpsUiState.draftRepoInput || rec.adminUrl);
  const activeOwner = (parsedRepo.ok ? parsedRepo.owner : rec.owner) || orgReadiness.orgName || 'example-lab';
  const suggestedRepo = isStandalonePublicZip
    ? (standalone.audit.slug || 'spring-2027')
    : suggestRepoSlugFromEvent(d);
  const activeRepo = (parsedRepo.ok ? parsedRepo.repo : rec.repo) || suggestedRepo || 'spring-2027';
  const activeBranch = rec.branch || (parsedRepo.ok && parsedRepo.detectedBranch) || 'main';
  const activeFolder = rec.folder || '/(root)';
  const expectedPubUrl = parsedRepo.ok
    ? parsedRepo.expectedPublicUrl
    : (activeRepo.toLowerCase() === `${activeOwner.toLowerCase()}.github.io`
      ? `${HTTPS}${activeOwner.toLowerCase()}.github.io/`
      : `${HTTPS}${activeOwner.toLowerCase()}.github.io/${activeRepo}/`);

  const currentRecordedSiteUrl = String(isStandalonePublicZip ? (standalone.audit.site_url || '') : (d.site_url || '')).trim();
  const confirmedPubParsed = parseParticipantPublicUrl(rec.confirmedPublicUrl || currentRecordedSiteUrl || '');
  const shareablePublicUrl = confirmedPubParsed.ok ? confirmedPubParsed.url : '';
  const stepNo = Math.min(5, Math.max(1, Number(githubOpsUiState.activeStep || 1)));

  const OPS5_TO_DEFAULT_10 = { 1: 1, 2: 2, 3: 6, 4: 7, 5: 9 };
  const goStep = (n, opts = {}) => {
    const clamped = Math.min(5, Math.max(1, Number(n || 1)));
    githubOpsUiState.activeStep = clamped;
    if (!opts || !opts.from10Step) {
      const curSpec = GITHUB_10_STEPS[(githubOpsUiState.active10Step || 1) - 1];
      if (!curSpec || curSpec.opsStep !== clamped) {
        githubOpsUiState.active10Step = OPS5_TO_DEFAULT_10[clamped] || 1;
      }
    }
    if (typeof onNavigateOpsStep === 'function') {
      onNavigateOpsStep(clamped);
    } else {
      renderNav();
      renderTab();
    }
  };

  const rerenderKeepScroll = () => {
    const p = document.getElementById('panel');
    const top = p ? p.scrollTop : 0;
    renderNav();
    renderTab();
    if (p) p.scrollTop = top;
  };

  const setRightView = (v) => {
    githubOpsUiState.rightView = v;
    if (v === 'public-preview' && typeof setPreviewBuildMode === 'function') {
      setPreviewBuildMode('public');
    }
    rerenderKeepScroll();
  };

  const currentZipFileName = isStandalonePublicZip
    ? standalone.fileName
    : `${d.slug || suggestedRepo || 'conference'}-public-site.zip`;

  const handleExportPublicZip = async (recordStaleBefore = false, prevSiteUrlForHistory = '', explicitPrevVersion = '') => {
    const staleVer = explicitPrevVersion || rec.lastExportedZipVersion || '';
    if (recordStaleBefore && staleVer) {
      const prevEntry = {
        fileName: rec.lastExportedZipName || currentZipFileName,
        version: staleVer,
        siteUrl: prevSiteUrlForHistory,
        markedAt: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }),
      };
      githubOpsUiState.staleZipHistory = [
        prevEntry,
        ...githubOpsUiState.staleZipHistory.filter((x) => x.version !== prevEntry.version),
      ].slice(0, 5);
    }
    await downloadZip();
    const freshAudit = st.lastZipAudit;
    const ver = (freshAudit && freshAudit.build_version) || currentBuildVersion || '';
    const files = (freshAudit && freshAudit.files) ? freshAudit.files.map((f) => ({ path: f.path, sha256: f.sha256 || '' })) : [];
    updateIsolatedDeployRecord(d, {
      lastExportedZipVersion: ver,
      lastExportedZipName: `${d.slug || suggestedRepo || 'conference'}-public-site.zip`,
      lastExportedZipFiles: files,
      lastExportedAt: new Date().toLocaleString('ko-KR'),
    });
    rerenderKeepScroll();
  };

  const runSafeRemoteVerification = async () => {
    const pubCheck = parseParticipantPublicUrl(githubOpsUiState.draftPublicUrlInput || rec.confirmedPublicUrl || currentRecordedSiteUrl);
    if (!pubCheck.ok) {
      toast(pubCheck.errorKo, 'bad');
      return;
    }
    githubOpsUiState.remoteCheckBusy = true;
    githubOpsUiState.remoteCheckNote = '공개 홈페이지에 연결해 행사명과 버전 표식(conf-site-version)을 확인하고 있습니다…';
    rerenderKeepScroll();

    const nowStr = new Date().toLocaleString('ko-KR');
    try {
      let htmlText = '';
      if (typeof verifyRemoteUrlViaServer === 'function') {
        htmlText = await verifyRemoteUrlViaServer(pubCheck.url);
      }
      if (!htmlText) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
          const resp = await fetch(pubCheck.url, { method: 'GET', credentials: 'omit', cache: 'no-store', signal: ctrl.signal });
          if (!resp.ok) {
            updateIsolatedDeployRecord(d, {
              confirmedPublicUrl: pubCheck.url,
              verifyState: 'deploy_waiting',
              lastVerifiedAt: nowStr,
            });
            githubOpsUiState.remoteCheckNote = `HTTP ${resp.status} 응답이 반환되었습니다(아직 배포 중이거나 404 상태). 최대 10분 기다린 뒤 다시 확인하거나 아래 [문제 해결]을 확인하세요.`;
            githubOpsUiState.rightView = 'publish-result';
            return;
          }
          htmlText = await resp.text();
        } finally {
          clearTimeout(timer);
        }
      }
      const verdict = verifyFetchedPublicHtmlString(htmlText, currentBuildVersion, eventTitleKo);
      const allHumanDone = HUMAN_CHECKLIST_ITEMS.every(([hk]) => Boolean(rec.humanChecks && rec.humanChecks[hk]));
      const nextState = (verdict.state === 'latest_version_verified' && allHumanDone)
        ? 'user_inspection_done'
        : verdict.state;
      updateIsolatedDeployRecord(d, {
        confirmedPublicUrl: pubCheck.url,
        verifyState: nextState,
        lastVerifiedVersion: verdict.observedVersion && !verdict.observedVersion.startsWith('(') ? verdict.observedVersion : rec.lastVerifiedVersion,
        lastVerifiedTitle: verdict.observedTitle || '',
        lastVerifiedAt: nowStr,
      });
      githubOpsUiState.remoteCheckNote = verdict.reasonKo;
      githubOpsUiState.rightView = 'publish-result';
      toast(verdict.reasonKo, verdict.wrongSiteWarning || verdict.state === 'redeploy_needed' ? 'bad' : 'ok');
    } catch (err) {
      updateIsolatedDeployRecord(d, {
        confirmedPublicUrl: pubCheck.url,
        verifyState: 'unverifiable',
        lastVerifiedAt: nowStr,
      });
      githubOpsUiState.remoteCheckNote = '브라우저 보안 정책(CORS) 또는 네트워크 제한으로 자동 확인이 막혔습니다. 실패로 단정하지 않고 [직접 확인]으로 분리했습니다. 새 탭에서 열린 화면 맨 아래의 배포 버전 번호(v1-...)를 아래 직접 확인 칸에 넣어 대조하세요.';
      githubOpsUiState.rightView = 'publish-result';
    } finally {
      githubOpsUiState.remoteCheckBusy = false;
      rerenderKeepScroll();
    }
  };

  // 오른쪽 보조 화면 (운영에서는 업로드 안내/실제 공개본 확인이 기본이며 시안도 언제든 열 수 있음 — §3)
  const buildRightAuxCard = () => {
    const auxHolder = h('div', { class: 'gh-right-aux-wrap' });
    if (githubOpsUiState.rightView === 'github-guide') {
      auxHolder.appendChild(renderOpsVisualGuideCard(stepNo, {
        owner: activeOwner,
        repo: activeRepo,
        branch: activeBranch,
        expectedPublicUrl: expectedPubUrl,
        confirmedPublicUrl: shareablePublicUrl,
        buildVersion: currentBuildVersion,
        eventTitle: eventTitleKo,
      }));
    } else if (githubOpsUiState.rightView === 'publish-result') {
      auxHolder.appendChild(h('div', { class: 'box gh-result-stage-box', id: 'gh-publish-result-card' }, [
        h('h4', { style: 'margin:0 0 8px', text: '게시 상태 및 버전 일치 판정 요약' }),
        h('div', { class: 'kv-summary', style: 'margin:8px 0;font-size:13px;line-height:1.65' }, [
          h('div', {}, [h('b', { text: '현재 상태: ' }), h('span', { class: 'badge ' + effMeta.badgeClass, text: effMeta.label })]),
          h('div', {}, [h('b', { text: '참가자용 공개 주소: ' }), shareablePublicUrl ? h('code', { text: shareablePublicUrl }) : `미확정 (예상: ${expectedPubUrl})`]),
          h('div', {}, [h('b', { text: '담당자용 저장소 링크(내부용): ' }), rec.adminUrl ? h('code', { text: rec.adminUrl }) : '미연결']),
          h('div', {}, [h('b', { text: '현재 게시 파일 버전 / 확인된 공개 버전: ' }), `${currentBuildVersion || '미생성'} / ${rec.lastVerifiedVersion || '미확인'}`]),
        ]),
        githubOpsUiState.remoteCheckNote ? h('div', {
          class: 'msg ' + (['latest_version_verified', 'user_inspection_done'].includes(effStateCode) ? 'ok-box' : 'warn'),
          text: githubOpsUiState.remoteCheckNote,
        }) : null,
      ]));
    }
    return auxHolder;
  };

  syncRightPaneOverlayForGithubOps(true, githubOpsUiState.rightView, buildRightAuxCard);
  if (typeof window !== 'undefined' && window.innerWidth <= 1128 && githubOpsUiState.rightView !== 'public-preview') {
    syncRightPaneOverlayForGithubOps(false, 'public-preview', null);
  }

  const root = h('section', { class: 'github-ops-studio', id: 'github-ops-studio', 'aria-label': '홈페이지 운영 · GitHub에 올리기 5단계' });

  // 상단 목적 선택 (처음 공개 / 같은 주소에 다시 게시 / 게시 상태 확인) + 오른쪽 화면 전환 ('시안·공개될 화면 열기' 지원 — §3, §5)
  const purposeModes = [
    ['first-publish', '처음 공개'],
    ['update-site', '같은 주소에 다시 게시'],
    ['check-status', '게시 상태 확인'],
  ];
  const rightViews = [
    ['github-guide', '업로드 안내'],
    ['public-preview', '시안·공개본 보기'],
    ['publish-result', '공개 확인 결과'],
  ];

  root.appendChild(h('div', { class: 'box gh-ops-header-box' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [
      h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
        h('span', { class: 'badge ' + effMeta.badgeClass, id: 'gh-deploy-status-badge', 'data-deploy-state': effStateCode, text: `게시 상태: ${effMeta.label}` }),
        currentBuildVersion ? h('span', { class: 'badge ok', id: 'gh-current-version-badge', text: `파일 버전: ${currentBuildVersion}` }) : null,
        eventTitleKo ? h('b', { style: 'font-size:14px', text: eventTitleKo }) : null,
      ]),
      h('div', { class: 'seg', role: 'group', 'aria-label': '오른쪽 화면 전환' },
        rightViews.map(([vid, vlabel]) => h('button', {
          type: 'button',
          id: `btn-gh-rightview-${vid}`,
          'aria-pressed': githubOpsUiState.rightView === vid ? 'true' : 'false',
          text: vlabel,
          onclick: () => setRightView(vid),
        }))
      ),
    ]),
    h('div', { class: 'row', style: 'margin-top:10px;justify-content:space-between;gap:8px;flex-wrap:wrap' }, [
      h('div', { class: 'seg', role: 'tablist', 'aria-label': '운영 목적 선택' },
        purposeModes.map(([mid, mlabel]) => h('button', {
          type: 'button',
          id: `btn-gh-submode-${mid}`,
          'aria-pressed': githubOpsUiState.subMode === mid ? 'true' : 'false',
          text: mlabel,
          onclick: () => {
            githubOpsUiState.subMode = mid;
            if (mid === 'check-status') goStep(5);
            else if (mid === 'update-site' && (rec.owner || rec.adminUrl)) goStep(3);
            else rerenderKeepScroll();
          },
        }))
      ),
      h('div', { class: 'gh-5step-mini-pills', role: 'navigation', 'aria-label': '운영 5단계 바로가기' },
        OPS_5_STEPS.map((s) => h('button', {
          type: 'button',
          class: 'gh-step-pill' + (stepNo === s.step ? ' is-active' : ''),
          id: `btn-ops-pill-${s.step}`,
          text: `${s.step}. ${s.title}`,
          onclick: () => goStep(s.step),
        }))
      ),
    ]),
    githubOpsUiState.handoverBannerText ? h('div', { class: 'msg ok-box', id: 'ops-handover-banner', style: 'margin-top:10px;margin-bottom:0' }, [
      githubOpsUiState.handoverBannerText,
    ]) : null,
  ]));

  root.appendChild(renderGithub10StepWizardPanel({
    uiState: githubOpsUiState,
    data: d,
    orgReadiness,
    parsedRepo,
    rec,
    zipCheck,
    isStandalonePublicZip,
    currentBuildVersion,
    effStateCode,
    expectedPubUrl,
    shareablePublicUrl,
    activeSlug: activeRepo || suggestedRepo || d.slug || 'conference',
    goOps5Step: goStep,
    onUpdateRecord: (patch) => updateIsolatedDeployRecord(d, patch),
    onBackToCreate6,
    makeQrSvg,
    rerender: rerenderKeepScroll,
    toast,
  }));

  // =========================================================================
  // 운영 1. 게시 대상 선택
  // =========================================================================
  if (stepNo === 1) {
    const standaloneInput = h('input', {
      type: 'file',
      id: 'input-ops-standalone-zip',
      accept: '.zip,application/zip',
      class: 'hidden-file',
      onchange: async (ev) => {
        const f = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!f || typeof onAuditStandaloneZip !== 'function') return;
        const rep = await onAuditStandaloneZip(f);
        githubOpsUiState.standaloneZipReport = { fileName: f.name, fileObj: f, audit: rep };
        rerenderKeepScroll();
      },
    });

    const hasActiveReadyManuscript = Boolean(!isStandalonePublicZip && eventTitleKo && (!st.check || st.check.errors.length === 0));

    const card = h('article', { class: 'box ops-step-panel', id: 'ops-step-1-panel' }, [
      h('h3', { class: 'wiz-question-heading', text: '운영 1. 어떤 홈페이지를 GitHub에 올리시겠어요?' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 12px', text: '방금 제작을 마친 행사를 그대로 이어 올리거나, 전달받은 홈페이지 게시용 ZIP 파일을 직접 선택해 검사를 거쳐 시작합니다.' }),
    ]);

    // 1) 내부 수정용 백업 ZIP 업로드 차단 배너 (§5, §8 필수 시연 'ZIP으로 시작')
    if (standalone && standalone.audit && standalone.audit.is_internal_backup) {
      card.appendChild(h('div', { class: 'msg bad', id: 'ops-backup-zip-blocked-banner', role: 'alert' }, [
        h('b', { text: `업로드 중단: "${standalone.fileName}" 파일은 비공개 수정용 백업 ZIP입니다!` }),
        h('p', { style: 'margin:6px 0 10px;font-size:13px', text: standalone.audit.errors?.[0] || '이 파일 안에는 비공개 원고(internal/conference.json), 권리 대장(ASSET_RIGHTS.json), 인수인계서(HANDOVER.md)가 들어 있어 공개 GitHub 저장소에 올리면 안 됩니다.' }),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
          onRouteBackupZipToManage ? h('button', {
            type: 'button',
            class: 'btn',
            id: 'btn-route-backup-zip-to-manage',
            text: '관리에서 열기 (기존 내용 고치기) →',
            onclick: () => {
              const fObj = standalone.fileObj;
              githubOpsUiState.standaloneZipReport = null;
              onRouteBackupZipToManage(fObj);
            },
          }) : null,
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '다른 게시용 ZIP 다시 선택',
            onclick: () => standaloneInput.click(),
          }),
        ]),
      ]));
    } else if (standalone && standalone.audit && !standalone.audit.ok) {
      card.appendChild(h('div', { class: 'msg bad', id: 'ops-bad-zip-banner', role: 'alert' }, [
        h('b', { text: `"${standalone.fileName}" 게시용 파일 검사 실패` }),
        ...(standalone.audit.errors || []).map((err) => h('div', { style: 'margin-top:4px', text: '• ' + err })),
      ]));
    }

    // 2) 현재 선택된 게시 대상 요약 (제작 인계 또는 단독 게시용 ZIP)
    if (isStandalonePublicZip) {
      const sa = standalone.audit;
      card.appendChild(h('div', { class: 'box', id: 'ops-selected-standalone-zip-card', style: 'border-color:var(--ok)' }, [
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px' }, [
          h('div', {}, [
            h('span', { class: 'badge ok', text: '단독 게시용 ZIP 검사 통과' }),
            h('h4', { style: 'margin:6px 0 2px;font-size:17px', text: sa.title_ko || standalone.fileName }),
            h('div', { class: 'f-help', style: 'margin:0', text: `파일명: ${standalone.fileName} · 버전: ${sa.build_version || '미표시'} · 포함 파일 ${sa.file_count}개 (${(sa.total_bytes / 1024).toFixed(1)} KB) · 공개 범위: 정적 공개 허용본` }),
          ]),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '단독 ZIP 선택 해제',
            onclick: () => { githubOpsUiState.standaloneZipReport = null; rerenderKeepScroll(); },
          }),
        ]),
        h('div', { class: 'row', style: 'margin-top:10px;gap:8px' }, [
          h('button', { type: 'button', class: 'btn', id: 'btn-ops1-proceed-standalone', text: '이 게시용 ZIP으로 다음: 운영 2. 저장소 준비 →', onclick: () => goStep(2) }),
        ]),
      ]));
    } else if (hasActiveReadyManuscript) {
      card.appendChild(h('div', { class: 'box', id: 'ops-selected-active-project-card', style: 'border-color:var(--ink)' }, [
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap' }, [
          h('div', {}, [
            h('span', { class: 'badge ok', text: '현재 작업 행사 자동 선택됨 (재선택 불필요)' }),
            h('h4', { style: 'margin:6px 0 4px;font-size:17px', text: eventTitleKo }),
            h('div', {
              class: 'f-help',
              style: 'margin:0',
              text: `파일 버전: ${currentBuildVersion || '생성 준비됨'} · 포함 파일: ${zipCheck.totalFiles || '계산 중'}개 · 공개 범위: 이메일 수집방지 적용 · 비공개 메모/관리 시트 주소 제외`,
            }),
          ]),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '오른쪽에 첫 화면 시안 보기',
            onclick: () => setRightView('public-preview'),
          }),
        ]),
        h('div', { class: 'row', style: 'margin-top:12px;gap:8px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn',
            id: 'btn-ops1-proceed-active',
            text: '다음: 운영 2. 저장소 준비 →',
            onclick: () => goStep(2),
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-ops1-download-zip-now',
            text: '홈페이지 게시용 ZIP 지금 받기',
            onclick: () => handleExportPublicZip(false),
          }),
        ]),
      ]));
    } else if (st.check && st.check.errors.length > 0) {
      card.appendChild(h('div', { class: 'msg warn', id: 'ops-manuscript-incomplete-box' }, [
        h('b', { text: `현재 작성 중인 원고에 필수 입력 미완료 항목이 ${st.check.errors.length}건 있습니다.` }),
        h('p', { style: 'margin:4px 0 8px;font-size:13px', text: '이미 완성된 게시용 ZIP 파일이 있다면 아래 [게시용 ZIP 파일로 바로 시작]으로 올리고, 작성 중이던 행사를 마무리하려면 제작 화면으로 이동해 채워 주세요.' }),
        typeof jumpToPath === 'function' ? h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-ops-fix-in-create',
          text: '필수 항목 채우러 이동 (수정 후 운영으로 복귀) →',
          onclick: () => jumpToPath('title'),
        }) : null,
      ]));
    }

    // 3) 게시용 ZIP 파일 단독 진입 상자
    card.appendChild(h('div', { class: 'box', id: 'ops-standalone-zip-entry-box', style: 'margin-top:12px' }, [
      h('b', { style: 'font-size:14.5px', text: '게시용 ZIP 파일만 가지고 계신가요?' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 10px', text: '다른 PC나 담당자에게서 받은 홈페이지 게시용 ZIP을 선택하면 파일 안전성과 버전을 먼저 검사한 뒤 바로 업로드 안내를 시작합니다.' }),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-ops-pick-standalone-zip',
          text: '홈페이지 게시용 ZIP 파일 선택·검사',
          onclick: () => standaloneInput.click(),
        }),
        standaloneInput,
      ]),
    ]));

    // 4) 최근 행사에서 고르기 (있을 때)
    if (recentProjects && recentProjects.length > 0 && typeof onSelectRecentProjectForOps === 'function') {
      card.appendChild(h('details', { style: 'margin-top:10px' }, [
        h('summary', { style: 'font-size:13px;font-weight:600;cursor:pointer', text: `최근 작업 행사에서 다른 대상 고르기 (${recentProjects.length}건)` }),
        h('div', { style: 'display:grid;gap:6px;margin-top:8px' }, recentProjects.slice(0, 5).map((rp) =>
          h('div', { class: 'row', style: 'justify-content:space-between;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:#fff' }, [
            h('span', { style: 'font-size:13px' }, [h('b', { text: rp.titleKo }), ` · ${rp.deployLabel}`]),
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              text: '이 행사 선택',
              onclick: () => onSelectRecentProjectForOps(rp.projectId),
            }),
          ])
        )),
      ]));
    }

    card.appendChild(renderStructuredHelpDrawer(
      '인터넷에 공개할 완성 행사나 게시용 ZIP 파일을 고릅니다.',
      '행사명, 파일 버전(v1-...), 공개 포함 파일 수가 표시되고 내부 백업 파일이 아님이 확인됩니다.',
      '수정용 백업 ZIP을 고르면 업로드가 자동 차단되며 [관리에서 열기] 버튼으로 안전하게 이동할 수 있습니다.',
    ));
    root.appendChild(card);
  }

  // =========================================================================
  // 운영 2. 저장소 준비 (ZIP 선제작 후 저장소 후확정 시 '이 주소로 게시 파일 갱신' 및 '이전 파일' 표시 포함 — §5)
  // =========================================================================
  if (stepNo === 2) {
    const repoUrlInput = h('input', {
      type: 'url',
      class: 'f-input f-mono',
      id: 'gh-repo-url-input',
      value: githubOpsUiState.draftRepoInput,
      placeholder: `예: ${HTTPS}github.com/${activeOwner}/${suggestedRepo}`,
      oninput: (ev) => { githubOpsUiState.draftRepoInput = ev.target.value; },
    });

    const existingCustomParsed = parseParticipantPublicUrl(currentRecordedSiteUrl);
    const hasExistingCustomDomain = Boolean(existingCustomParsed.ok && existingCustomParsed.isCustomDomain);
    const urlDiffers = Boolean(!hasExistingCustomDomain && expectedPubUrl && currentRecordedSiteUrl !== expectedPubUrl);
    const urlAndZipAlreadyFresh = Boolean(
      !urlDiffers
      && currentRecordedSiteUrl === expectedPubUrl
      && rec.lastExportedZipVersion
      && rec.lastExportedZipVersion === currentBuildVersion
    );

    const card = h('article', { class: 'box ops-step-panel', id: 'ops-step-2-panel' }, [
      h('h3', { class: 'wiz-question-heading', text: '운영 2. GitHub 행사 저장소를 준비해 주세요' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 12px', text: '새 저장소에서 기관 소유자(Owner)와 이름을 고르거나 기존 행사 저장소 주소를 입력합니다. 제작 도구 저장소(원본·포크)는 덮어쓰기 방지를 위해 자동 차단됩니다.' }),

      h('div', { class: 'box', style: 'margin-bottom:12px' }, [
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between' }, [
          h('div', { style: 'font-size:13px' }, [
            '추천 소유자(조직): ', h('code', { text: activeOwner }),
            ' · 추천 저장소 이름: ', h('code', { id: 'gh-suggested-repo-name', text: suggestedRepo }),
          ]),
          h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-gh-copy-repo-name',
              text: '추천 이름 복사',
              onclick: async () => {
                await navigator.clipboard.writeText(suggestedRepo);
                toast(`저장소 이름('${suggestedRepo}')을 복사했습니다.`);
              },
            }),
            h('a', {
              class: 'btn-sm',
              href: `${HTTPS}github.com/new`,
              target: '_blank',
              rel: 'noopener noreferrer',
              id: 'link-gh-new-repo',
              text: '새 저장소 만들기 (github.com/new) ↗',
            }),
          ]),
        ]),
        h('p', { class: 'f-help', style: 'margin:6px 0 0', text: '새 저장소를 만들 때는 Owner에서 소속 기관 조직을 고르고, 공개 승인된 행사는 Public · Add a README file 켜기를 선택한 뒤 [Create repository]를 누르세요.' }),
      ]),

      h('label', { class: 'f-label', for: 'gh-repo-url-input' }, [
        '행사 저장소 관리 주소 입력 (https://github.com/조직이름/저장소이름)',
        repoUrlInput,
      ]),
      h('div', { class: 'row', style: 'gap:8px;margin-top:8px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn',
          id: 'btn-gh-confirm-repo-url',
          text: '저장소 주소 확인 및 예상 공개 주소 대조',
          onclick: () => {
            const res = parseGithubRepoUrl(githubOpsUiState.draftRepoInput);
            if (!res.ok) {
              toast(res.errorKo, 'bad');
              rerenderKeepScroll();
              return;
            }
            const br = res.detectedBranch || activeBranch || 'main';
            updateIsolatedDeployRecord(d, {
              owner: res.owner,
              repo: res.repo,
              branch: br,
              folder: activeFolder,
              adminUrl: res.adminUrl,
              expectedPublicUrl: res.expectedPublicUrl,
            }, { owner: res.owner, repo: res.repo, branch: br, folder: activeFolder });
            toast(`행사 저장소(${res.owner}/${res.repo})를 확인했습니다.`);
            rerenderKeepScroll();
          },
        }),
        parsedRepo.ok ? h('a', {
          class: 'btn-sm ghost',
          href: parsedRepo.downloadBranchZipUrl(activeBranch),
          target: '_blank',
          rel: 'noopener noreferrer',
          text: '기존 저장소 사이트 백업 받기 (Download ZIP) ↗',
        }) : null,
      ]),

      !parsedRepo.ok && !parsedRepo.empty ? h('div', { class: 'msg bad', id: 'gh-repo-parse-error', style: 'margin-top:10px', text: parsedRepo.errorKo }) : null,

      // 관리 주소 vs 참가자 예상 공개 주소 대조 카드
      h('div', { class: 'grid2', style: 'margin-top:12px' }, [
        h('div', { class: 'gh-url-sep-card' }, [
          h('b', { style: 'font-size:12.5px;color:var(--warn)', text: '담당자용 관리 저장소 주소 (참가자 공지 금지)' }),
          h('code', { id: 'gh-admin-url-display', style: 'display:block;margin:4px 0;word-break:break-all', text: parsedRepo.ok ? parsedRepo.adminUrl : `${HTTPS}github.com/${activeOwner}/${activeRepo}` }),
        ]),
        h('div', { class: 'gh-url-sep-card is-public' }, [
          h('b', { style: 'font-size:12.5px;color:var(--ok)', text: '참가자용 예상 공개 주소' }),
          h('code', { id: 'gh-expected-pub-url-display', style: 'display:block;margin:4px 0;word-break:break-all', text: hasExistingCustomDomain ? `${currentRecordedSiteUrl} (사용자 지정 도메인 유지됨)` : expectedPubUrl }),
        ]),
      ]),
    ]);

    // ZIP을 먼저 만들고 저장소를 나중에 정했거나 이름을 바꿨을 때의 처리 (§5 필수)
    if (hasExistingCustomDomain) {
      card.appendChild(h('div', { class: 'msg ok-box', id: 'ops-custom-domain-preserved', style: 'margin-top:12px' }, [
        `사용자가 직접 지정한 도메인(${currentRecordedSiteUrl})을 그대로 유지합니다. GitHub 기본 주소(${expectedPubUrl})로 바꾸려면 아래 버튼을 누르세요.`,
        h('div', { style: 'margin-top:6px' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: `GitHub 기본 주소(${expectedPubUrl})로 변경`,
            onclick: async () => {
              const prevUrl = d.site_url || '';
              d.site_url = expectedPubUrl;
              saveNow();
              if (typeof onChanged === 'function') onChanged('site_url');
              await refreshCheck();
              await refreshZipAudit(true);
              await handleExportPublicZip(true, prevUrl);
            },
          }),
        ]),
      ]));
    } else if (urlDiffers) {
      if (isStandalonePublicZip) {
        card.appendChild(h('div', { class: 'msg warn', id: 'ops-standalone-url-mismatch-box', style: 'margin-top:12px' }, [
          h('b', { text: '단독 ZIP 파일의 공개 주소와 현재 저장소 예상 주소가 다릅니다' }),
          h('p', {
            style: 'margin:4px 0 8px;font-size:13px',
            text: `현재 ZIP에 기록된 주소(${currentRecordedSiteUrl || '비어 있음'})와 예상 공개 주소(${expectedPubUrl})가 다릅니다. 공유 메타데이터(canonical/OG)와 인쇄 포스터 QR 코드를 새 주소로 다시 만들려면 원본 원고가 필요합니다.`,
          }),
          onOpenManageFromBackup ? h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-ops-open-backup-for-url',
            text: '수정용 백업에서 열기 (관리) →',
            onclick: () => onOpenManageFromBackup(),
          }) : null,
        ]));
      } else {
        card.appendChild(h('div', { class: 'msg warn', id: 'ops-late-site-url-refresh-box', style: 'margin-top:12px' }, [
          h('b', { text: '저장소 주소 확정으로 게시 파일의 공개 주소·QR 갱신이 필요합니다' }),
          h('p', {
            style: 'margin:4px 0 8px;font-size:13px',
            text: `현재 원고 주소(${currentRecordedSiteUrl || '미입력'}) → 확정 예상 주소(${expectedPubUrl})로 변경하면 홈페이지 공유 메타데이터, 캘린더(.ics), 포스터 안내 QR 코드가 이 주소에 맞춰 정확히 갱신됩니다(기존 공개본 백업은 보존됨).`,
          }),
          h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
            h('button', {
              type: 'button',
              class: 'btn',
              id: 'btn-ops-refresh-zip-for-url',
              text: '이 주소로 게시 파일 갱신 (최신 ZIP 다시 생성)',
              onclick: async () => {
                const prevUrl = String(d.site_url || '');
                const prevVer = rec.lastExportedZipVersion || currentBuildVersion || '';
                d.site_url = expectedPubUrl;
                saveNow();
                if (typeof onChanged === 'function') onChanged('site_url');
                await refreshCheck();
                await refreshZipAudit(false);
                await handleExportPublicZip(true, prevUrl, prevVer);
                toast(`공개 주소를 ${expectedPubUrl} 로 반영하고 최신 게시용 ZIP(영향받은 QR 포함)을 새로 생성했습니다.`);
              },
            }),
          ]),
        ]));
      }
    } else if (urlAndZipAlreadyFresh) {
      card.appendChild(h('div', { class: 'msg ok-box', id: 'ops-zip-already-fresh-box', style: 'margin-top:12px' }, [
        h('b', { text: `주소(${expectedPubUrl})와 내용이 이미 최신 게시 파일(${currentBuildVersion})과 일치합니다 — 파일을 다시 받지 않아도 됩니다.` }),
      ]));
    }

    // 현재 올릴 최신 파일 & 구버전 '이전 파일' 대비 카드 (§5 필수: 오래된 ZIP은 '이전 파일'로 표시하고 현재 올릴 파일명과 버전을 크게 표시)
    if (rec.lastExportedZipVersion || isStandalonePublicZip || githubOpsUiState.staleZipHistory.length > 0) {
      card.appendChild(h('div', { class: 'box ops-active-zip-callout', id: 'ops-active-zip-callout', style: 'margin-top:12px;border-width:2px;border-color:var(--ink)' }, [
        h('div', { style: 'font-size:12px;font-weight:700;color:var(--ok);text-transform:uppercase', text: '현재 GitHub에 올릴 최신 파일' }),
        h('div', { style: 'font-size:17px;font-weight:800;margin:4px 0', id: 'ops-current-zip-prominent' }, [
          `${rec.lastExportedZipName || currentZipFileName}  `,
          h('span', { class: 'badge ok', style: 'font-size:13px', text: `버전 ${currentBuildVersion || rec.lastExportedZipVersion}` }),
        ]),
        githubOpsUiState.staleZipHistory.length > 0 ? h('div', { class: 'ops-stale-zip-list', id: 'ops-stale-zip-list', style: 'margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)' }, [
          h('div', { style: 'font-size:12.5px;font-weight:700;color:#b91c1c;margin-bottom:4px', text: '업로드 금지 · 구버전 파일 구분:' }),
          ...githubOpsUiState.staleZipHistory.map((old) => h('div', { class: 'ops-stale-zip-row', style: 'font-size:12.5px;color:var(--muted);display:flex;gap:6px;align-items:center;flex-wrap:wrap' }, [
            h('span', { class: 'badge bad', text: '이전 파일' }),
            h('span', { style: 'text-decoration:line-through', text: `${old.fileName} (구버전 ${old.version})` }),
            h('span', { text: `— 주소 변경 전(${old.siteUrl || '주소 미입력'}) 생성본이므로 올리지 마세요.` }),
          ])),
        ]) : null,
      ]));
    }

    card.appendChild(h('div', { class: 'row', style: 'justify-content:space-between;margin-top:14px' }, [
      h('button', { type: 'button', class: 'btn ghost', text: '← 이전: 운영 1. 게시 대상', onclick: () => goStep(1) }),
      h('button', { type: 'button', class: 'btn', id: 'btn-ops2-next', text: '다음: 운영 3. 파일 올리기 →', onclick: () => goStep(3) }),
    ]));

    card.appendChild(renderStructuredHelpDrawer(
      'GitHub에서 기관 조직 소유로 새 행사 저장소를 만들거나 기존 저장소 주소를 연결하고 공개 주소를 대조합니다.',
      '관리 주소(github.com/...)와 참가자 예상 공개 주소(*.github.io/...)가 나란히 확인되고 최신 게시 파일 버전이 준비됩니다.',
      '제작 도구 저장소(원본이나 포크) 주소를 넣으면 경고가 뜨니 행사 전용 새 저장소 이름을 사용해 주세요.',
    ));
    root.appendChild(card);
  }

  // =========================================================================
  // 운영 3. 파일 올리기
  // =========================================================================
  if (stepNo === 3) {
    const folderPicker = h('input', {
      type: 'file',
      id: 'gh-folder-verify-input',
      class: 'hidden-file',
      multiple: 'multiple',
      onchange: (ev) => {
        if (!ev.target.files || !ev.target.files.length) return;
        githubOpsUiState.folderCheckReport = inspectUnzippedFolderFiles(ev.target.files, audit);
        ev.target.value = '';
        rerenderKeepScroll();
      },
    });
    folderPicker.setAttribute('webkitdirectory', '');
    folderPicker.setAttribute('directory', '');

    const fRep = githubOpsUiState.folderCheckReport;
    const commitMsg = githubOpsUiState.subMode === 'update-site'
      ? `홈페이지 내용 수정 반영 (${eventTitleKo || activeRepo} · ${currentBuildVersion || '최신본'})`
      : `홈페이지 첫 게시 (${eventTitleKo || activeRepo} · ${currentBuildVersion || '최신본'})`;

    const curFiles = (audit && audit.files) || [];
    const prevFiles = (rec.lastExportedZipFiles && rec.lastExportedZipFiles.length)
      ? rec.lastExportedZipFiles
      : (st.baselinePublicAssets || []).map((p) => ({ path: p, sha256: '' }));
    const fileDiff = computeRemovedGithubFilesJS(prevFiles, curFiles);

    const card = h('article', { class: 'box ops-step-panel', id: 'ops-step-3-panel' }, [
      h('h3', { class: 'wiz-question-heading', text: '운영 3. 압축을 풀고 GitHub에 파일을 올려 주세요' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 12px', text: 'ZIP의 압축을 푼 뒤 안쪽 index.html과 assets/ 폴더를 GitHub [Code → Add file → Upload files]에 끌어넣고 [Commit changes]로 저장합니다.' }),

      (!rec.lastExportedZipVersion && !isStandalonePublicZip) ? h('div', { class: 'msg warn', style: 'margin-bottom:10px' }, [
        h('b', { text: '아직 최신 게시용 ZIP을 내려받지 않으셨다면 먼저 받아 압축을 풀어 주세요.' }),
        h('div', { style: 'margin-top:6px' }, [
          h('button', { type: 'button', class: 'btn-sm', id: 'btn-gh-download-public-zip', text: '홈페이지 게시용 ZIP 받기', onclick: () => handleExportPublicZip(false) }),
        ]),
      ]) : h('div', { class: 'row', style: 'gap:8px;margin-bottom:10px;flex-wrap:wrap;align-items:center' }, [
        h('span', { class: 'badge ok', text: `올릴 파일: ${rec.lastExportedZipName || currentZipFileName} (${currentBuildVersion || '확인됨'})` }),
        !isStandalonePublicZip ? h('button', { type: 'button', class: 'mini ghost', id: 'btn-gh-download-public-zip', text: '게시용 ZIP 다시 받기', onclick: () => handleExportPublicZip(false) }) : null,
      ]),

      // 재게시일 때 변경 파일 & 삭제 후보 안내 (§5, §6)
      (githubOpsUiState.subMode === 'update-site' || prevFiles.length > 0) ? h('div', { class: 'box', id: 'gh-file-diff-box', style: 'margin-bottom:10px' }, [
        h('b', { style: 'font-size:13.5px', text: '재게시 변경 파일 요약' }),
        h('div', { style: 'font-size:12.5px;margin-top:4px' }, `• 새로 추가·덮어쓸 파일: ${fileDiff.added.length + fileDiff.replaced.length}개`),
        fileDiff.removedCandidates.length > 0 ? h('div', { style: 'font-size:12.5px;color:#b45309;margin-top:4px' }, [
          `• 수동 정리 후보(이전 assets 잔여 파일 ${fileDiff.removedCandidates.length}개): `,
          h('code', { text: fileDiff.removedCandidates.join(', ') }),
          ' (새 파일을 덮어써도 예전 이름 사진은 자동 삭제되지 않으므로 백업 확인 후 정리하세요 · CNAME 등은 건드리지 마세요)',
        ]) : null,
      ]) : null,

      // 루트 위치·숨김 파일·용량 검사
      zipCheck.oversizeFiles.length > 0 ? h('div', { class: 'msg bad', text: `파일당 25 MiB 한도 초과 파일이 있습니다: ${zipCheck.oversizeFiles.map((x) => x.path).join(', ')}` }) : null,
      zipCheck.exceeds100Files ? h('div', { class: 'msg warn', text: `파일이 총 ${zipCheck.totalFiles}개입니다. GitHub 웹 업로드는 한 번에 100개까지 가능하므로 ${zipCheck.batches.length}번에 나누어 폴더 구조 그대로 올려 주세요.` }) : null,

      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin:10px 0' }, [
        h('a', {
          class: 'btn',
          href: parsedRepo.ok ? `${parsedRepo.uploadUrl}/${encodeURIComponent(activeBranch)}` : `${HTTPS}github.com/${activeOwner}/${activeRepo}`,
          target: '_blank',
          rel: 'noopener noreferrer',
          id: 'link-gh-upload-files',
          text: '1. GitHub 파일 업로드 화면 열기 (Upload files) ↗',
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-gh-copy-commit-msg',
          text: '2. 커밋 저장 문구 복사',
          onclick: async () => {
            await navigator.clipboard.writeText(commitMsg);
            toast('Commit changes에 넣을 저장 문구를 복사했습니다.');
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-gh-check-unzipped-folder',
          text: '압축을 푼 내 폴더 구조 검사',
          onclick: () => folderPicker.click(),
        }),
        folderPicker,
      ]),

      h('div', { class: 'note', style: 'font-size:12.5px' }, [
        '숨김 파일(.nojekyll) 확인: Mac은 Finder에서 ', h('b', { text: '⌘ + Shift + .' }), ', Windows는 탐색기 ', h('b', { text: '[보기 → 표시 → 숨긴 항목]' }), '을 켜면 보입니다. 빠졌더라도 업로드 후 GitHub [Add file → Create new file]에서 이름에 ', h('code', { text: '.nojekyll' }), '만 적어 저장하면 됩니다.',
      ]),

      fRep ? h('div', { class: 'msg ' + (fRep.ok ? 'ok-box' : 'bad'), id: 'gh-folder-check-result', style: 'margin-top:8px' }, [
        h('b', { text: fRep.ok ? `✓ 압축 해제 폴더 구조 정상 (${fRep.fileCount}개 파일 · 루트 index.html 및 .nojekyll 확인)` : '폴더 구조 보완 필요' }),
        ...(fRep.issues || []).map((iss) => h('div', { style: 'margin-top:4px', text: '• ' + iss })),
        ...(fRep.fixes || []).map((fx) => h('div', { style: 'margin-top:4px;font-weight:600', text: '→ ' + fx })),
      ]) : null,

      h('label', { class: 'readiness-check-row', style: 'margin-top:10px' }, [
        h('input', {
          type: 'checkbox',
          id: 'gh-chk-upload-done',
          checked: Boolean(rec.uploadConfirmedAt) ? 'checked' : null,
          onchange: (ev) => {
            const on = Boolean(ev.target.checked);
            updateIsolatedDeployRecord(d, {
              uploadConfirmedAt: on ? new Date().toLocaleString('ko-KR') : '',
              verifyState: on ? (rec.verifyState === 'preparing' ? 'upload_user_confirmed' : rec.verifyState) : 'preparing',
            });
            rerenderKeepScroll();
          },
        }),
        h('span', { text: 'GitHub에서 Commit changes를 눌러 저장소 최상위에 index.html이 올라간 것을 확인했습니다 (아직 공개 확인 완료는 아닙니다).' }),
      ]),

      // Git 사용자는 별도 push 안내 펼침 (§5 운영 3)
      h('details', { style: 'margin-top:10px' }, [
        h('summary', { style: 'font-size:12.5px;color:var(--muted);cursor:pointer', text: '고급 · Git 명령어로 올리려는 사용자를 위한 push 안내 펼치기' }),
        h('pre', {
          class: 'gh-handover-preview',
          style: 'margin-top:6px;font-size:12px',
          text: `# 압축을 푼 게시용 폴더 안에서 실행 (제작 도구 저장소가 아닌 행사 저장소!)\ngit init -b ${activeBranch}\ngit remote add origin ${HTTPS}github.com/${activeOwner}/${activeRepo}.git\ngit add .\ngit commit -m "${commitMsg}"\ngit push -u origin ${activeBranch}`,
        }),
      ]),

      h('div', { class: 'row', style: 'justify-content:space-between;margin-top:14px' }, [
        h('button', { type: 'button', class: 'btn ghost', text: '← 이전: 운영 2. 저장소 준비', onclick: () => goStep(2) }),
        h('button', {
          type: 'button',
          class: 'btn',
          id: 'btn-ops3-next',
          text: (githubOpsUiState.subMode === 'update-site' && (rec.pagesConfiguredAt || rec.lastVerifiedVersion || shareablePublicUrl))
            ? '이미 Pages가 켜진 사이트 → 운영 5. 실제 공개 확인으로 이동 →'
            : '다음: 운영 4. Pages 켜기 →',
          onclick: () => {
            if (githubOpsUiState.subMode === 'update-site' && (rec.pagesConfiguredAt || rec.lastVerifiedVersion || shareablePublicUrl)) {
              goStep(5);
            } else {
              goStep(4);
            }
          },
        }),
      ]),
    ]);

    card.appendChild(renderStructuredHelpDrawer(
      '압축을 푼 게시용 파일들을 GitHub 저장소 루트 위치에 올리고 Commit changes로 저장합니다.',
      '저장소 Code 화면 맨 위에 index.html, conference.json, .nojekyll, assets/ 폴더가 나란히 보입니다.',
      'ZIP 파일 통째로 올렸거나 바깥 폴더 한 겹이 더 씌워졌다면 안쪽 파일들만 다시 끌어다 덮어쓰세요.',
    ));
    root.appendChild(card);
  }

  // =========================================================================
  // 운영 4. Pages 켜기
  // =========================================================================
  if (stepNo === 4) {
    const alreadyConfigured = Boolean(githubOpsUiState.subMode === 'update-site' || rec.pagesConfiguredAt || rec.lastVerifiedVersion || shareablePublicUrl);

    const card = h('article', { class: 'box ops-step-panel', id: 'ops-step-4-panel' }, [
      h('h3', { class: 'wiz-question-heading', text: '운영 4. 저장소 Settings → Pages에서 홈페이지를 켜 주세요' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 12px', text: '새 일반 정적 사이트는 [Deploy from a branch → 실제 브랜치(main) → /(root) → Save] 순서로 진행합니다. 기존 Actions·/docs·사용자 도메인 설정이 있는 저장소는 무단 변경하지 않습니다.' }),

      alreadyConfigured ? h('div', { class: 'msg ok-box', id: 'ops-pages-already-on-banner', style: 'margin-bottom:12px' }, [
        h('b', { text: '이미 Pages가 설정된 사이트입니다!' }),
        h('p', { style: 'margin:4px 0 8px;font-size:13px', text: '같은 저장소에 파일을 다시 올린 경우에는 Settings → Pages를 다시 설정할 필요가 없습니다. 바로 최신 배포 확인으로 이동하세요.' }),
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-ops4-skip-to-5',
          text: '최신 배포 확인(운영 5)으로 바로 이동 →',
          onclick: () => goStep(5),
        }),
      ]) : null,

      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, [
        h('a', {
          class: 'btn',
          href: parsedRepo.ok ? parsedRepo.pagesSettingsUrl : `${HTTPS}github.com/${activeOwner}/${activeRepo}/settings/pages`,
          target: '_blank',
          rel: 'noopener noreferrer',
          id: 'btn-gh-open-pages-settings',
          text: 'GitHub Pages 설정 화면 열기 ↗',
        }),
        h('span', { class: 'badge ok', text: `표준 설정값: Deploy from a branch · ${activeBranch} · / (root) → Save` }),
      ]),

      h('label', { class: 'readiness-check-row', style: 'margin-top:12px' }, [
        h('input', {
          type: 'checkbox',
          id: 'gh-chk-pages-saved',
          checked: Boolean(rec.pagesConfiguredAt) ? 'checked' : null,
          onchange: (ev) => {
            const on = Boolean(ev.target.checked);
            updateIsolatedDeployRecord(d, {
              pagesConfiguredAt: on ? new Date().toLocaleString('ko-KR') : '',
              verifyState: on && ['preparing', 'upload_user_confirmed'].includes(rec.verifyState) ? 'deploy_waiting' : rec.verifyState,
            });
            rerenderKeepScroll();
          },
        }),
        h('span', { text: 'Settings → Pages 배포 원본을 확인하고 Save(저장)를 눌렀습니다 (배포 반영까지 최대 10분 소요 가능).' }),
      ]),

      h('div', { class: 'row', style: 'justify-content:space-between;margin-top:14px' }, [
        h('button', { type: 'button', class: 'btn ghost', text: '← 이전: 운영 3. 파일 올리기', onclick: () => goStep(3) }),
        h('button', { type: 'button', class: 'btn', id: 'btn-ops4-next', text: '다음: 운영 5. 실제 공개 확인 →', onclick: () => goStep(5) }),
      ]),
    ]);

    card.appendChild(renderStructuredHelpDrawer(
      '저장소 Settings → Pages에서 올린 파일이 인터넷 웹사이트로 배포되도록 켭니다.',
      'Save 클릭 후 몇 분 뒤 상단에 "Your site is live at ..." 문구와 [Visit site] 버튼이 나타납니다.',
      'Pages 메뉴가 보이지 않으면 저장소 공개 범위(Public)와 본인 계정의 저장소 Admin 권한을 확인하세요.',
    ));
    root.appendChild(card);
  }

  // =========================================================================
  // 운영 5. 실제 공개 확인
  // =========================================================================
  if (stepNo === 5) {
    const pubUrlIn = h('input', {
      type: 'url',
      class: 'f-input f-mono',
      id: 'gh-public-url-input',
      value: githubOpsUiState.draftPublicUrlInput,
      placeholder: `Pages → [Visit site]로 열린 참가자용 주소 붙여넣기 (예: ${expectedPubUrl})`,
      oninput: (ev) => {
        // 주의 (§5): 주소 입력만으로 완료 처리하지 않는다!
        githubOpsUiState.draftPublicUrlInput = ev.target.value;
      },
    });
    const draftPubParsed = parseParticipantPublicUrl(githubOpsUiState.draftPublicUrlInput);
    const actualDiffersFromSiteUrl = Boolean(
      shareablePublicUrl
      && currentRecordedSiteUrl
      && shareablePublicUrl !== currentRecordedSiteUrl
    );

    const manualTitleIn = h('input', {
      type: 'text',
      class: 'f-input',
      id: 'gh-manual-observed-title',
      value: githubOpsUiState.manualObservedTitle,
      placeholder: '열린 홈페이지의 행사명',
      oninput: (ev) => { githubOpsUiState.manualObservedTitle = ev.target.value; },
    });
    const manualVerIn = h('input', {
      type: 'text',
      class: 'f-input f-mono',
      id: 'gh-manual-observed-version',
      value: githubOpsUiState.manualObservedVersion,
      placeholder: `화면 맨 아래 배포 버전 (예: ${currentBuildVersion || 'v1-...'})`,
      oninput: (ev) => { githubOpsUiState.manualObservedVersion = ev.target.value; },
    });

    const card = h('article', { class: 'box ops-step-panel', id: 'ops-step-5-panel' }, [
      h('h3', { class: 'wiz-question-heading', text: '운영 5. 실제 공개된 홈페이지를 확인하고 주소를 저장하세요' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 12px', text: 'Actions에서 최신 배포 완료를 확인한 뒤 Pages → [Visit site] 주소를 붙여 넣어 실제 공개 버전을 대조합니다. 단순 체크나 HTTP 200만으로는 최신 버전 확인을 완료하지 않습니다.' }),

      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-bottom:10px' }, [
        h('a', {
          class: 'btn-sm ghost',
          href: parsedRepo.ok ? parsedRepo.actionsUrl : `${HTTPS}github.com/${activeOwner}/${activeRepo}/actions`,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: '1. Actions 최신 배포 상태 열기 ↗',
        }),
        h('a', {
          class: 'btn-sm ghost',
          href: parsedRepo.ok ? parsedRepo.pagesSettingsUrl : `${HTTPS}github.com/${activeOwner}/${activeRepo}/settings/pages`,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: '2. Pages → Visit site 위치 열기 ↗',
        }),
        shareablePublicUrl ? h('a', {
          class: 'btn-sm ghost',
          href: shareablePublicUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: '현재 공개 사이트 새 탭 열기 ↗',
        }) : null,
      ]),

      h('label', { class: 'f-label', for: 'gh-public-url-input' }, [
        '3. 참가자용 실제 공개 주소 (Visit site 결과 붙여넣기)',
        pubUrlIn,
      ]),
      !draftPubParsed.ok && !draftPubParsed.empty ? h('div', { class: 'msg bad', id: 'gh-pub-url-error', style: 'margin-top:6px', text: draftPubParsed.errorKo }) : null,

      h('div', { class: 'row', style: 'gap:8px;margin-top:8px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn',
          id: 'btn-gh-verify-live-site',
          disabled: githubOpsUiState.remoteCheckBusy ? 'disabled' : null,
          text: githubOpsUiState.remoteCheckBusy ? '공개 버전 확인 중…' : '실제 공개 버전 자동 확인',
          onclick: async () => {
            const pRes = parseParticipantPublicUrl(githubOpsUiState.draftPublicUrlInput);
            if (!pRes.ok) {
              toast(pRes.errorKo, 'bad');
              rerenderKeepScroll();
              return;
            }
            updateIsolatedDeployRecord(d, { confirmedPublicUrl: pRes.url });
            await runSafeRemoteVerification();
          },
        }),
      ]),

      githubOpsUiState.remoteCheckNote ? h('div', {
        class: 'msg ' + (['latest_version_verified', 'user_inspection_done'].includes(effStateCode) ? 'ok-box' : 'warn'),
        id: 'ops5-verify-verdict-msg',
        style: 'margin-top:10px',
        text: githubOpsUiState.remoteCheckNote,
      }) : null,

      // Visit site 주소가 기존 site_url 과 다를 때 같은 절차로 수정 후 재게시 (§5 필수)
      actualDiffersFromSiteUrl && !isStandalonePublicZip ? h('div', { class: 'msg warn', id: 'ops5-visit-url-mismatch-box', style: 'margin-top:10px' }, [
        h('b', { text: 'Visit site 실제 주소가 게시 파일에 적힌 주소와 다릅니다' }),
        h('p', { style: 'margin:4px 0 8px;font-size:13px', text: `파일에 기록된 주소(${currentRecordedSiteUrl}) ≠ 실제 열린 주소(${shareablePublicUrl}). QR 코드와 공유 링크가 실제 주소와 일치하도록 아래 버튼으로 파일을 갱신한 뒤 다시 올려 주세요.` }),
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-ops5-update-url-and-republish',
          text: '실제 Visit site 주소로 게시 파일 갱신 후 재게시 →',
          onclick: async () => {
            const prevUrl = String(d.site_url || '');
            d.site_url = shareablePublicUrl;
            saveNow();
            if (typeof onChanged === 'function') onChanged('site_url');
            await refreshCheck();
            await refreshZipAudit(false);
            await handleExportPublicZip(true, prevUrl);
            githubOpsUiState.subMode = 'update-site';
            goStep(3);
          },
        }),
      ]) : null,

      // 자동 확인이 막혔을 때 '직접 확인' 분리 상자 (§5 필수)
      h('div', { class: 'box gh-manual-verify-box', id: 'gh-direct-verify-box', style: 'margin-top:12px' }, [
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;flex-wrap:wrap' }, [
          h('b', { style: 'font-size:13.5px', text: '직접 확인 (자동 조회가 CORS·네트워크로 차단되었을 때)' }),
          h('span', { class: 'badge warn', text: `비교할 현재 파일 버전: ${currentBuildVersion || '미생성'}` }),
        ]),
        h('p', { class: 'f-help', style: 'margin:4px 0 8px', text: '새 탭으로 연 실제 홈페이지 맨 아래의 "배포 버전 v1-..." 번호와 큰 제목을 붙여 넣어 대조합니다.' }),
        h('div', { class: 'grid2' }, [
          h('label', { class: 'f-label' }, ['열린 화면의 행사명', manualTitleIn]),
          h('label', { class: 'f-label' }, ['열린 화면 맨 아래 버전 번호', manualVerIn]),
        ]),
        h('div', { class: 'row', style: 'margin-top:8px' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-manual-version-compare',
            text: '직접 확인한 버전으로 판정 기록',
            onclick: () => {
              const vIn = String(githubOpsUiState.manualObservedVersion || '').trim();
              const tIn = String(githubOpsUiState.manualObservedTitle || '').trim();
              const pRes = parseParticipantPublicUrl(githubOpsUiState.draftPublicUrlInput || shareablePublicUrl);
              if (!vIn) {
                toast('실제 홈페이지 하단에서 확인한 배포 버전 번호(v1-...)를 입력해 주세요(단순 체크만으로 완료하지 않음).', 'bad');
                return;
              }
              if (currentBuildVersion && vIn === currentBuildVersion) {
                const allHumanDone = HUMAN_CHECKLIST_ITEMS.every(([hk]) => Boolean(rec.humanChecks && rec.humanChecks[hk]));
                updateIsolatedDeployRecord(d, {
                  confirmedPublicUrl: pRes.ok ? pRes.url : rec.confirmedPublicUrl,
                  verifyState: allHumanDone ? 'user_inspection_done' : 'latest_version_verified',
                  lastVerifiedVersion: vIn,
                  lastVerifiedTitle: tIn,
                  lastVerifiedAt: new Date().toLocaleString('ko-KR'),
                });
                githubOpsUiState.remoteCheckNote = `직접 확인 완료: 화면 버전(${vIn})이 현재 게시 파일과 일치합니다.`;
                toast(githubOpsUiState.remoteCheckNote, 'ok');
              } else {
                updateIsolatedDeployRecord(d, {
                  verifyState: 'redeploy_needed',
                  lastVerifiedVersion: vIn,
                  lastVerifiedTitle: tIn,
                  lastVerifiedAt: new Date().toLocaleString('ko-KR'),
                });
                githubOpsUiState.remoteCheckNote = `화면 버전(${vIn})이 현재 게시 파일(${currentBuildVersion})과 다릅니다. 최신 파일을 다시 올리거나 배포 반영(최대 10분) 후 다시 대조하세요.`;
                toast(githubOpsUiState.remoteCheckNote, 'bad');
              }
              rerenderKeepScroll();
            },
          }),
        ]),
      ]),

      // 참가자 시선 점검 체크리스트
      h('div', { class: 'box', style: 'margin-top:12px' }, [
        h('b', { style: 'font-size:13.5px', text: '참가자 화면 최종 점검 (이미지 · 신청 · 자료 · 한영 · QR)' }),
        h('div', { style: 'display:grid;gap:6px;margin-top:8px' }, HUMAN_CHECKLIST_ITEMS.map(([hk, hlabel]) =>
          h('label', { class: 'readiness-check-row' }, [
            h('input', {
              type: 'checkbox',
              id: `gh-human-chk-${hk}`,
              checked: Boolean(rec.humanChecks && rec.humanChecks[hk]) ? 'checked' : null,
              onchange: (ev) => {
                const nextChecks = Object.assign({}, rec.humanChecks || {}, { [hk]: Boolean(ev.target.checked) });
                const allDone = HUMAN_CHECKLIST_ITEMS.every(([k]) => Boolean(nextChecks[k]));
                let nextVerify = rec.verifyState;
                if (allDone && rec.verifyState === 'latest_version_verified') nextVerify = 'user_inspection_done';
                else if (!allDone && rec.verifyState === 'user_inspection_done') nextVerify = 'latest_version_verified';
                updateIsolatedDeployRecord(d, { humanChecks: nextChecks, verifyState: nextVerify });
                rerenderKeepScroll();
              },
            }),
            h('span', { text: hlabel }),
          ])
        )),
      ]),

      // 참가자용 주소 복사와 담당자용 저장소 링크 엄격 분리 (§5 운영 5 필수)
      h('div', { class: 'grid2', style: 'margin-top:12px' }, [
        h('div', { class: 'gh-url-sep-card is-public' }, [
          h('b', { style: 'font-size:13px;color:var(--ok)', text: '참가자 공지·공유용 홈페이지 주소' }),
          h('code', { style: 'display:block;margin:6px 0;word-break:break-all', text: shareablePublicUrl || '(위에서 공개 주소를 먼저 확인해 주세요)' }),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-copy-participant-url',
            disabled: !shareablePublicUrl ? 'disabled' : null,
            text: '참가자용 공개 주소 복사',
            onclick: async () => {
              await navigator.clipboard.writeText(shareablePublicUrl);
              toast(`참가자 공유용 주소(${shareablePublicUrl})를 복사했습니다.`);
            },
          }),
        ]),
        h('div', { class: 'gh-url-sep-card' }, [
          h('b', { style: 'font-size:13px;color:var(--warn)', text: '담당자 내부 관리용 GitHub 저장소' }),
          h('code', { style: 'display:block;margin:6px 0;word-break:break-all', text: parsedRepo.ok ? parsedRepo.adminUrl : `${HTTPS}github.com/${activeOwner}/${activeRepo}` }),
          h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
            h('a', {
              class: 'btn-sm ghost',
              href: parsedRepo.ok ? parsedRepo.adminUrl : `${HTTPS}github.com/${activeOwner}/${activeRepo}`,
              target: '_blank',
              rel: 'noopener noreferrer',
              text: '담당자용 저장소 열기 ↗',
            }),
            !isStandalonePublicZip && typeof downloadHandover === 'function' ? h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-gh-download-backup-handover',
              text: '수정용 백업 ZIP 보관',
              onclick: downloadHandover,
            }) : null,
          ]),
        ]),
      ]),

      h('div', { class: 'row', style: 'justify-content:space-between;margin-top:14px' }, [
        h('button', { type: 'button', class: 'btn ghost', text: '← 이전: 운영 4. Pages 켜기', onclick: () => goStep(4) }),
      ]),
    ]);

    card.appendChild(renderStructuredHelpDrawer(
      '실제 인터넷에 열린 참가자용 주소를 확인하고 현재 게시 파일 버전과 일치하는지 검증합니다.',
      '최신 버전 번호(v1-...) 일치가 확인되고 참가자용 공개 주소 복사 버튼이 활성화됩니다.',
      '404나 예전 버전이 보이면 최대 10분 배포 대기를 확인하거나 아래 [문제 해결 · 자주 겪는 6가지 증상]을 펼쳐 점검하세요.',
    ));
    root.appendChild(card);
  }

  // 보조 운영 도구: 자주 겪는 6대 문제 해결 & 사이트 게시 중단(Unpublish) 안내 (§5, §6)
  root.appendChild(h('details', { class: 'f-group f-collapse', id: 'ops-troubleshoot-drawer', style: 'margin-top:12px' }, [
    h('summary', { class: 'f-collapse-sum' }, [
      h('span', { class: 'f-collapse-title', text: '안 될 때의 해결법(6가지 증상) 및 인터넷 게시 중단(Unpublish site) 안내' }),
      h('span', { class: 'f-collapse-hint', text: '펼치기' }),
    ]),
    h('div', { class: 'f-collapse-body' }, [
      h('table', { class: 'readiness-steps-table', id: 'gh-6symptom-table' }, [
        h('thead', {}, [h('tr', {}, [h('th', { text: '증상' }), h('th', { text: '해결 순서' }), h('th', { text: '이동' })])]),
        h('tbody', {}, TROUBLESHOOTING_6_ROWS.map((row) => h('tr', {}, [
          h('td', {}, [h('b', { text: row.symptom })]),
          h('td', { text: row.guide }),
          h('td', {}, [
            row.actionHref
              ? h('a', { class: 'mini', href: row.actionHref, target: '_blank', rel: 'noopener noreferrer', text: row.actionLabel })
              : h('button', {
                type: 'button',
                class: 'mini',
                text: row.actionLabel,
                onclick: () => {
                  if (row.jumpOpsStep) goStep(row.jumpOpsStep);
                  else if (row.jumpPath && typeof jumpToPath === 'function') jumpToPath(row.jumpPath);
                },
              }),
          ]),
        ]))),
      ]),
      h('div', { class: 'note', style: 'margin-top:10px;font-size:12.5px' }, [
        h('b', { text: '인터넷 게시 중단(Unpublish site) 안내: ' }),
        '학술 기록과 출장 증빙을 위해 행사 종료 후에도 저장소 삭제는 권하지 않습니다. 부득이하게 인터넷 공개만 내려야 할 때는 저장소 [Settings → Pages] 상단 [⋯ → Unpublish site]를 사용하세요(민감정보가 잘못 올라간 경우 커밋 이력 제거 및 발급처 키 즉시 폐기가 필요합니다).',
      ]),
    ]),
  ]));

  return root;
}
