// 5단계 ⑤ 홈페이지 공개·운영 (GitHub 저장소 생성 · 파일 검사 · 버전 확인 · 수정/복구 · 종료/인계)
// - 초보자 웹 안내형 기본 경로(터미널·토큰·유료 서비스 불필요), GitHub는 항상 새 탭으로 열며 iframe 로그인 삽입 금지.
// - 잘못된 자동 완료(siteInput 입력 시 완료 처리) 전면 제거: 임시 입력과 확정된 site_url 분리, 8개 확인 상태 엄격 구분.
// - 행사·소유자·저장소·브랜치·게시 경로별 진행 상태 격리 및 이전 공개 버전 vs 수정 중인 새 버전 자동 비교.

import { h } from './form.js';
import { loadOrgReadiness, saveOrgReadiness } from './readiness_panel.js';

export const GITHUB_OPS_STORAGE_KEY = 'conf-builder:github-ops-v1';

export const DEPLOY_VERIFY_STATES = {
  preparing: {
    code: 'preparing',
    label: '준비 중',
    badgeClass: 'warn',
    desc: '저장소 주소 확인과 게시용 ZIP 파일 준비를 진행하고 있습니다.',
  },
  upload_user_confirmed: {
    code: 'upload_user_confirmed',
    label: '업로드 사용자 확인',
    badgeClass: 'warn',
    desc: '담당자가 GitHub 저장소에 파일 업로드(Commit changes)를 마쳤다고 표시했습니다. 이제 Pages 설정과 실제 배포를 확인하세요.',
  },
  deploy_waiting: {
    code: 'deploy_waiting',
    label: '배포 대기',
    badgeClass: 'warn',
    desc: 'GitHub Pages 설정 후 반영을 기다리는 중입니다(공식 안내 기준 최대 10분 소요 가능 · 시간 경과만으로 완료 처리하지 않음).',
  },
  live_reachable: {
    code: 'live_reachable',
    label: '실제 접속 확인',
    badgeClass: 'ok',
    desc: '공개 주소 접속 응답은 확인되었으나, 현재 편집 중인 최신 버전 식별값과 일치하는지 아직 확정되지 않았습니다.',
  },
  latest_version_verified: {
    code: 'latest_version_verified',
    label: '최신 버전 확인',
    badgeClass: 'ok',
    desc: '게시된 홈페이지의 행사 식별자·버전 번호가 현재 편집본과 일치합니다. 마지막으로 시크릿 창·휴대폰 눈검수를 마쳐 주세요.',
  },
  user_inspection_done: {
    code: 'user_inspection_done',
    label: '사용자 점검 완료',
    badgeClass: 'ok',
    desc: '최신 버전 일치와 참가자 화면(시크릿 창·휴대폰·QR) 사람 점검까지 모두 확인되었습니다.',
  },
  redeploy_needed: {
    code: 'redeploy_needed',
    label: '재배포 필요',
    badgeClass: 'bad',
    desc: '마지막 게시 확인 이후 원고·승인 이미지·초점 또는 공개 주소가 변경되었습니다. 새 게시용 ZIP을 받아 다시 올려 주세요.',
  },
  unverifiable: {
    code: 'unverifiable',
    label: '확인 불가',
    badgeClass: 'warn',
    desc: '브라우저 교차 출처(CORS) 제한 또는 네트워크 차단으로 원격 페이지를 직접 읽지 못했습니다. 새 탭에서 연 화면의 제목·하단 버전 번호를 아래 칸에 입력해 대조하세요.',
  },
};

const RESERVED_GITHUB_TOP_PATHS = new Set([
  'login', 'signup', 'join', 'new', 'settings', 'organizations', 'orgs',
  'notifications', 'explore', 'marketplace', 'topics', 'trending', 'collections',
  'events', 'sponsors', 'pricing', 'features', 'security', 'enterprise', 'about',
  'contact', 'search', 'pulls', 'issues', 'codespaces', 'gist', 'apps',
]);

const RESERVED_REPO_SUBPATHS = new Set([
  'issues', 'pulls', 'actions', 'projects', 'wiki', 'security', 'pulse',
  'settings', ' upload', 'upload', 'new', 'edit', 'blob', 'commits', 'branches', 'tags', 'releases',
]);

const MAX_GITHUB_SINGLE_FILE_BYTES = 25 * 1024 * 1024; // 25 MiB (GitHub 웹 업로드 파일당 한도)
const MAX_GITHUB_BATCH_FILE_COUNT = 100;               // 한 번에 100개 (GitHub 웹 업로드 동시 개수 한도)

export const githubOpsUiState = {
  subMode: 'first-publish',   // 'first-publish' | 'update-site' | 'troubleshoot' | 'retire-handover'
  rightView: 'public-preview', // 'public-preview' | 'github-guide' | 'publish-result'
  activeStep: 1,              // 1..10
  osTab: 'mac',               // 'mac' | 'win'
  draftRepoInput: '',
  draftPublicUrlInput: '',
  manualObservedTitle: '',
  manualObservedVersion: '',
  folderCheckReport: null,
  remoteCheckBusy: false,
  remoteCheckNote: '',
  drillBackupRoom: null,      // '301호 → 302호' 실습 전 원래 호실 백업
  drillActive: false,
};

if (typeof window !== 'undefined') {
  window.__confStudioGithubOpsState = githubOpsUiState;
}

export function suggestRepoSlugFromEvent(data) {
  const d = data || {};
  const rawSlug = String(d.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (rawSlug && !rawSlug.startsWith('sample-')) return rawSlug;
  const enTitle = String((d.title && d.title.en) || '').toLowerCase();
  const yr = String((d.dates && d.dates.start) || '2027').slice(0, 4).replace(/[^0-9]/g, '') || '2027';
  const words = enTitle.replace(/[^a-z0-9\s]+/g, ' ').trim().split(/\s+/).filter((w) => w.length >= 3 && !['the', 'and', 'for', 'with', 'conference', 'symposium', 'workshop'].includes(w)).slice(0, 2);
  if (words.length) return `${words.join('-')}-${yr}`;
  return `spring-${yr}`;
}

// 엄격한 GitHub 저장소 관리 URL 파서 (§7.3)
export function parseGithubRepoUrl(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) {
    return {
      ok: false,
      empty: true,
      errorKo: 'GitHub 저장소 주소를 붙여 넣어 주세요. (예: https://github.com/example-lab/spring-2027)',
    };
  }
  let u;
  try {
    u = new URL(s);
  } catch (e) {
    return {
      ok: false,
      errorKo: '올바른 웹 주소(URL) 형식이 아닙니다. https://github.com/조직이름/저장소이름 형태로 입력해 주세요.',
    };
  }
  if (u.protocol !== 'https:') {
    return {
      ok: false,
      errorKo: '보안 연결(https://)로 시작하는 GitHub 저장소 주소만 허용됩니다.',
    };
  }
  if (u.username || u.password) {
    return {
      ok: false,
      errorKo: '비밀번호·토큰·로그인 정보가 포함된 주소는 사용할 수 없습니다. 순수 저장소 주소만 붙여 넣으세요.',
    };
  }
  if (u.hostname.toLowerCase() !== 'github.com') {
    if (u.hostname.toLowerCase().endsWith('.github.io')) {
      return {
        ok: false,
        errorKo: '입력하신 주소는 참가자용 공개 주소(*.github.io)입니다. 여기에는 관리용 저장소 주소(https://github.com/소유자/저장소)를 입력해 주세요.',
      };
    }
    return {
      ok: false,
      errorKo: `정확한 github.com 호스트가 아닙니다(${u.hostname}). 유사 도메인이나 외부 주소는 거부됩니다.`,
    };
  }

  const segs = u.pathname.split('/').filter(Boolean);
  if (segs.length < 2) {
    return {
      ok: false,
      errorKo: '소유자(조직)와 저장소 이름이 모두 포함되어야 합니다. 정상 예시: https://github.com/example-lab/spring-2027',
    };
  }
  const owner = segs[0];
  const repo = segs[1].replace(/\.git$/i, '');
  if (RESERVED_GITHUB_TOP_PATHS.has(owner.toLowerCase())) {
    return {
      ok: false,
      errorKo: `저장소 화면이 아닌 GitHub 기능 화면(/${owner}) 주소입니다. 정상 예시: https://github.com/example-lab/spring-2027`,
    };
  }
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner) || !/^[A-Za-z0-9._-]{1,100}$/.test(repo) || repo === '.' || repo === '..') {
    return {
      ok: false,
      errorKo: '소유자 또는 저장소 이름 형식이 올바르지 않습니다. 정상 예시: https://github.com/example-lab/spring-2027',
    };
  }
  if (segs.length > 2) {
    const sub = segs[2].toLowerCase();
    if (!(sub === 'tree' && segs.length === 4)) {
      return {
        ok: false,
        errorKo: `저장소 하위 관리/이슈 화면(/${segs.slice(2).join('/')}) 대신 저장소 기본 주소(https://github.com/${owner}/${repo})를 넣어 주세요.`,
      };
    }
  }
  if (owner.toLowerCase() === 'songh2' && repo.toLowerCase() === 'conference-site') {
    return {
      ok: false,
      isToolRepo: true,
      errorKo: '이 주소(songh2/conference-site)는 제작 도구 자체의 저장소입니다! 덮어쓰기 사고를 막기 위해 행사 전용 새 저장소 주소를 입력해 주세요.',
    };
  }

  const detectedBranch = (segs[2] && segs[2].toLowerCase() === 'tree' && segs[3]) ? segs[3] : '';
  const isOrgRootSite = repo.toLowerCase() === `${owner.toLowerCase()}.github.io`;
  const expectedPublicUrl = isOrgRootSite
    ? `https://${owner.toLowerCase()}.github.io/`
    : `https://${owner.toLowerCase()}.github.io/${repo}/`;
  const adminUrl = `https://github.com/${owner}/${repo}`;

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

// 참가자 공유용 공개 홈페이지 URL 파서 (§7.3: https 유지, 대소문자·하위 경로 보존, 관리 주소·localhost·파일 경로·위험 URL 거부)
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
      errorKo: 'GitHub 코드 관리 화면 주소(github.com)는 참가자용 홈페이지 주소가 아닙니다! Settings → Pages → [Visit site]로 열린 공개 주소(예: https://조직.github.io/행사명/ 또는 기관 도메인)를 넣어 주세요.',
    };
  }
  // 호스트와 대소문자·하위 경로 그대로 보존 (루트나 디렉터리 끝 슬래시만 안전 보정)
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

// 공개 ZIP 감사 결과에 대한 GitHub 웹 업로드 한도(파일당 25 MiB, 동시 100개, 필수 파일) 정밀 판정 (§7.3, §7.5)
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
    // 상대경로를 유지하며 100개 이하 묶음으로 분할 (핵심 루트 파일은 가장 마지막 묶음 또는 첫 묶음에 일관 배치)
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

// 사용자가 압축을 푼 로컬 폴더(webkitdirectory 파일 목록) 대조 검사 (§7.2 5번, §7.3, §8.2 장애 대응)
export function inspectUnzippedFolderFiles(fileList, expectedZipAudit) {
  const arr = Array.from(fileList || []);
  if (!arr.length) {
    return { ok: false, errorKo: '선택된 폴더에 파일이 없습니다.' };
  }
  // webkitRelativePath 예: "spring-2027-site/index.html" -> 최상위 선택한 폴더 이름 1단계 제거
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
    fixes.push('게시용 ZIP의 압축을 제대로 풀었는지 확인하세요(내부 인수인계 ZIP이 아닌 홈페이지 게시용 ZIP이어야 합니다).');
  }
  if (zipInside) {
    issues.push(`폴더 안에 압축 파일(${zipInside.relPath})이 함께 들어 있습니다.`);
    fixes.push('ZIP 파일 자체는 GitHub에 올리지 마세요.');
  }
  if (!hasNojekyll) {
    issues.push('숨김 파일인 .nojekyll 이 보이지 않거나 누락되었습니다.');
    fixes.push('Mac은 Finder에서 Command+Shift+.(마침표), Windows는 탐색기 [보기 → 표시 → 숨긴 항목]을 켜서 .nojekyll 을 함께 올리거나, 업로드 후 GitHub [Add file → Create new file]에서 파일 이름에 .nojekyll 만 적고 저장하세요.');
  }
  if (!hasConfJson) {
    issues.push('공개용 conference.json 파일이 누락되었습니다.');
  }

  const missingAssets = [];
  if (expectedZipAudit && Array.isArray(expectedZipAudit.files)) {
    for (const ef of expectedZipAudit.files) {
      if (ef.path.startsWith('assets/') && !pathMap.has(ef.path)) {
        missingAssets.push(ef.path);
      }
    }
  }
  if (missingAssets.length) {
    issues.push(`필수 이미지·자료 파일 ${missingAssets.length}개가 누락되었습니다: ${missingAssets.slice(0, 4).join(', ')}`);
    fixes.push('assets 폴더 전체를 빠짐없이 함께 끌어넣어야 사진과 PDF가 깨지지 않습니다.');
  }

  return {
    ok: issues.length === 0,
    fileCount: relPaths.length,
    hasRootIndex,
    hasNojekyll,
    missingAssets,
    issues,
    fixes,
  };
}

// 추가·교체·삭제 후보 분리 (소유 불명 파일·CNAME·기존 설정 보호, 자동 삭제 금지 — §7.4 3번)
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
    if (PROTECTED.has(p) || PROTECTED.has(base) || !p.startsWith('assets/')) {
      preservedExternal.push(p);
    } else {
      removedCandidates.push(p);
    }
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
    const raw = localStorage.getItem(GITHUB_OPS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : { byEventRepo: {}, activeTargetByEvent: {} };
  } catch (e) {
    return { byEventRepo: {}, activeTargetByEvent: {} };
  }
}

function saveAllOpsRecords(store) {
  try {
    localStorage.setItem(GITHUB_OPS_STORAGE_KEY, JSON.stringify(store));
  } catch (e) { /* ignore */ }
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
    adminUrl: activeMeta.owner && activeMeta.repo ? `https://github.com/${activeMeta.owner}/${activeMeta.repo}` : '',
    expectedPublicUrl: '',
    confirmedPublicUrl: '',
    verifyState: 'preparing',
    uploadConfirmedAt: '',
    pagesConfiguredAt: '',
    lastVerifiedVersion: '',
    lastVerifiedTitle: '',
    lastVerifiedAt: '',
    lastExportedZipVersion: '',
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
    lastExportedZipFiles: [],
    roleOwnerDesc: '학회 홍보·행정 담당 (GitHub Organization 저장소 관리자)',
    backupLocationDesc: '기관 Google Workspace 공유 드라이브 / 학회 내부원본 보관 폴더 (비공개)',
  };
  const next = Object.assign({}, prev, patch);
  store.byEventRepo[key] = next;
  saveAllOpsRecords(store);
  return next;
}

// 현재 편집본의 버전과 마지막 게시 확인 버전을 비교해 실효 상태(8종 중 하나)를 계산한다 (§6.3, §7.3)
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

// 원격 HTML을 절대 실행하지 않고(스크립트 미실행 텍스트 파싱) 제목·버전 메타만 안전하게 대조 (§7.3)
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
      reasonKo: `게시된 페이지의 버전 식별값(${observedVer})과 행사명이 현재 편집본과 정확히 일치합니다.`,
    };
  }
  if (observedVer && expectedVersion && observedVer !== expectedVersion) {
    return {
      state: 'redeploy_needed',
      observedVersion: observedVer,
      observedTitle,
      reasonKo: `게시된 페이지가 이전 버전(${observedVer})입니다. 현재 편집본(${expectedVersion})이 아직 반영되지 않았거나 새 ZIP 업로드가 필요합니다(반영에 최대 10분 소요 가능).`,
    };
  }
  if (titleMatches) {
    return {
      state: 'live_reachable',
      observedVersion: observedVer || '(버전 표식 없음)',
      observedTitle,
      reasonKo: '홈페이지 접속과 행사명은 확인되었으나 최신 버전 식별값이 확인되지 않았습니다(예전 배포본일 수 있음).',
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

const TROUBLESHOOTING_6_ROWS = [
  {
    id: 'no-settings-pages',
    symptom: 'Settings 또는 Pages가 보이지 않음',
    guide: '현재 주소가 저장소 화면(github.com/조직/저장소)인지 먼저 확인하세요. 화면 폭이 좁아 상단 메뉴가 ⋯ 안에 접혀 있는지, 본인 계정에 해당 저장소 Admin(관리) 권한이 있는지, 기관 조직(Organization) 정책·요금제와 공개 범위(Public)를 확인합니다. 기관 승인 없이 비공개 행사를 임의로 Public으로 전환하지 마세요.',
    actionLabel: '내 조직 권한 확인 열기 ↗',
    actionHref: 'https://github.com/settings/organizations',
  },
  {
    id: 'no-branch',
    symptom: '브랜치가 없음',
    guide: '빈 저장소에는 기본 브랜치(main)가 아직 없습니다. 저장소 Code 탭에서 파일이 실제로 커밋(Commit changes)됐는지 확인하거나 Add README로 첫 파일을 저장한 뒤 Settings → Pages에서 해당 브랜치(보통 main)를 선택하세요.',
    actionLabel: '6번 파일 올리기로 이동',
    jumpStep: 6,
  },
  {
    id: '404-or-readme',
    symptom: '404 또는 README만 보임',
    guide: '① Actions 탭의 최신 Pages 배포 완료 여부(최대 10분) → ② Code 최상위(루트)에 index.html 이 바로 있는지 → ③ 바깥 폴더를 통째로 올려 폴더가 중첩(spring-2027/index.html)되지 않았는지 → ④ Settings → Pages의 브랜치(main)·폴더(/(root)) 선택값 → ⑤ 대소문자를 포함한 실제 Visit site URL 순으로 대조하세요.',
    actionLabel: '5번 압축 풀기·폴더 검사 열기',
    jumpStep: 5,
  },
  {
    id: 'broken-images-assets',
    symptom: '사진·자료만 깨짐',
    guide: 'Code 탭에 assets/ 폴더와 하위 파일이 함께 올라갔는지, 파일명 대소문자, 경로 첫 슬래시(/assets/... 대신 상대경로 assets/...), 저장소 하위 경로(/저장소명/) 및 대표 이미지의 "공개 승인" 체크 여부를 확인하세요(미승인 후보와 모의 시안은 공개 ZIP에서 자동 제외됩니다).',
    actionLabel: '4번 공개본 미리보기·파일 대조',
    jumpStep: 4,
  },
  {
    id: 'old-content-cached',
    symptom: '예전 내용이 보임',
    guide: '저장소 최신 커밋 시각과 Actions의 pages-build-deployment 완료 표시를 먼저 확인한 뒤, 시크릿 창(사생활 보호 창)에서 열고 화면 맨 아래 배포 버전 번호(v1-...)가 편집기 표시 버전과 같은지 대조하세요.',
    actionLabel: '8번 배포·버전 대조로 이동',
    jumpStep: 8,
  },
  {
    id: 'registration-broken',
    symptom: '등록이 작동하지 않음',
    guide: 'GitHub Pages는 정적 홈페이지를 공개하는 기능이며, 참가 신청 접수는 외부 신청 링크(Google Forms 등) 또는 별도 등록 연동(Google Sheets Apps Script /exec)에서 처리됩니다. 홈페이지 공개와 신청 접수 링크·권한을 따로 점검하세요(시험 중 실제 신청서를 전송하지 마세요).',
    actionLabel: '등록 설정 확인하러 이동',
    jumpPath: 'registration.form_url',
  },
];

const HUMAN_CHECKLIST_ITEMS = [
  ['incognito_title_dates', '로그아웃 또는 시크릿 창에서 정확한 행사명·날짜·장소가 보입니다.'],
  ['mobile_program_speakers', '휴대폰 화면에서 세션 시간표와 연사 소개가 가로 잘림 없이 읽힙니다.'],
  ['images_pdfs_loaded', '승인한 대표 이미지와 안내 PDF·내려받기 자료가 깨지지 않고 열립니다.'],
  ['reg_link_no_submit', '참가 신청 버튼(외부 신청 링크)이 정상 연결되는지 확인했습니다(실제 시험 신청은 전송하지 않음).'],
  ['ko_en_toggle', '한국어/영문(KO/EN) 전환 버튼이 정상 동작합니다.'],
  ['qr_phone_scan', '휴대폰 카메라로 QR 코드를 스캔했을 때 관리 화면이 아닌 같은 행사 공개 화면이 열립니다.'],
];

// 오른쪽 'GitHub 따라하기' 안내 예시 카드 (§7.1: '안내 예시' 명시, 개인 계정 캡처 미사용, 영어 버튼명+한국어 뜻 병기)
function renderGithubStepVisualDiagram(stepNo, ctx) {
  const owner = ctx.owner || 'example-lab';
  const repo = ctx.repo || 'spring-2027';
  const branch = ctx.branch || 'main';
  const pubUrl = ctx.confirmedPublicUrl || ctx.expectedPublicUrl || `https://${owner}.github.io/${repo}/`;

  const diagrams = {
    1: {
      title: '1단계 화면 안내 · GitHub 로그인 및 기관 조직 확인',
      bar: 'https://github.com/settings/organizations',
      rows: [
        ['우측 상단 Sign in (로그인) / Sign up (회원가입)', '담당자 개인 업무 이메일로 본인 계정에 로그인하고 이메일 인증을 마칩니다.'],
        ['Settings (설정) → Organizations (조직 목록)', `'${owner}' 조직이 보이고 저장소 생성·관리 권한(Member/Owner)이 있는지 확인합니다.`],
      ],
    },
    2: {
      title: '2단계 화면 안내 · 새 행사 저장소 만들기 (New repository)',
      bar: 'https://github.com/new',
      rows: [
        ['Owner (소유자) 드롭다운', `반드시 개인 계정이 아닌 학회·기관 조직 '${owner}' 를 선택합니다.`],
        ['Repository name (저장소 이름)', `'${repo}' 입력 (짧은 영문 소문자·숫자·하이픈)`],
        ['Public (공개) + Add a README file (기본 안내 파일 추가: 켜기)', '기관이 공개를 허용한 행사만 Public 선택 후 Add README를 켜서 main 브랜치를 함께 만듭니다.'],
        ['하단 초록색 Create repository (저장소 만들기)', '클릭하면 빈 행사 저장소가 생성됩니다.'],
      ],
    },
    3: {
      title: '3단계 화면 안내 · 대상 저장소 주소 확인 (Code 탭)',
      bar: `https://github.com/${owner}/${repo}`,
      rows: [
        ['브라우저 주소창 복사', `https://github.com/${owner}/${repo} 주소를 복사해 왼쪽 3번 칸에 붙여 넣습니다.`],
        ['상단 좌측 소유자 / 저장소 이름 확인', `제작 도구 저장소(songh2/conference-site)나 다른 학회 저장소가 아닌지 확인합니다.`],
      ],
    },
    4: {
      title: '4단계 화면 안내 · 공개 주소 확정 및 게시용 ZIP 준비',
      bar: `예상 참가자 주소: ${pubUrl}`,
      rows: [
        ['관리 주소 vs 참가자 공개 주소 구분', `관리용(github.com/${owner}/${repo})과 참가자 공유용(${pubUrl})은 다릅니다.`],
        ['홈페이지 게시용 ZIP 받기', `현재 배포 버전(${ctx.buildVersion || '계산 중'})이 찍힌 공개 전용 ZIP만 내려받습니다(내부 인계용 ZIP은 절대 업로드 금지).`],
      ],
    },
    5: {
      title: '5단계 화면 안내 · 압축 풀기 후 폴더 최상위 모습',
      bar: `내 컴퓨터 다운로드 폴더 / ${repo}-site/`,
      rows: [
        ['올바른 폴더 안 모습 (최상위)', 'index.html · conference.json · .nojekyll · README.md · assets/ 폴더가 바로 보입니다.'],
        ['절대 올리면 안 되는 것', '압축 파일(.zip) 자체나 한 겹 더 감싼 바깥 폴더를 통째로 올리면 404 오류가 납니다.'],
      ],
    },
    6: {
      title: '6단계 화면 안내 · GitHub 웹 화면으로 파일 올리기 (Upload files)',
      bar: `https://github.com/${owner}/${repo}/upload/${branch}`,
      rows: [
        ['Code (코드) 탭 → Add file (파일 추가) → Upload files (파일 업로드)', '압축을 푼 폴더 안의 모든 파일과 assets 폴더를 함께 끌어다 놓습니다.'],
        ['숨김 파일 .nojekyll 확인', '빠졌다면 업로드 후 Add file → Create new file 에서 이름에 .nojekyll 을 적어 저장합니다.'],
        ['하단 Commit changes (변경사항 저장·커밋)', '복사한 커밋 문구를 넣고 초록색 Commit changes 버튼을 누릅니다.'],
      ],
    },
    7: {
      title: '7단계 화면 안내 · GitHub Pages 홈페이지 공개 켜기',
      bar: `https://github.com/${owner}/${repo}/settings/pages`,
      rows: [
        ['상단 Settings (설정) → 왼쪽 메뉴 Pages (인터넷 공개 설정)', 'Build and deployment (빌드 및 배포) 항목을 찾습니다.'],
        ['Source (배포 방식)', 'Deploy from a branch (브랜치에서 배포) 선택'],
        ['Branch (브랜치 및 폴더)', `브랜치 '${branch}' · 폴더 '/ (root)' 선택 후 옆의 Save (저장) 클릭!`],
      ],
    },
    8: {
      title: '8단계 화면 안내 · 배포 완료 및 실제 공개 주소(Visit site) 복사',
      bar: `https://github.com/${owner}/${repo}/actions`,
      rows: [
        ['Actions (배포 작업 기록) 탭', 'pages build and deployment 옆에 초록색 체크(✓)가 뜰 때까지 기다립니다(최대 10분).'],
        ['Settings → Pages → Visit site (게시된 사이트 열기)', `상단 'Your site is live at ...' 옆의 [Visit site] 버튼을 눌러 열린 주소를 복사해 왼쪽 8번 칸에 붙여 넣습니다.`],
      ],
    },
    9: {
      title: '9단계 화면 안내 · 참가자 시선(시크릿 창·휴대폰) 최종 검수',
      bar: pubUrl,
      rows: [
        ['시크릿 창 + 휴대폰 확인', '행사명·날짜·장소·시간표·승인 이미지·한영 전환·하단 배포 버전 번호를 대조합니다.'],
        ['신청 링크 주의', '신청 버튼이 열리는지만 보고 실제 시험 신청서는 제출하지 마세요.'],
      ],
    },
    10: {
      title: '10단계 화면 안내 · 참가자 공유 및 수정용 내부 백업 보관',
      bar: pubUrl,
      rows: [
        ['참가자 공지용', `반드시 공개 홈페이지 주소(${pubUrl})와 스캔 검증된 QR 코드만 안내문에 넣습니다.`],
        ['담당자 내부 보관용', '내부 인수인계 패키지(ZIP)는 기관 공유 드라이브 비공개 폴더에 따로 보관합니다(API 키·비밀번호 미포함).'],
      ],
    },
  };

  const info = diagrams[stepNo] || diagrams[1];
  return h('div', { class: 'gh-visual-guide-card', id: 'gh-visual-guide-card' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:center;margin-bottom:8px' }, [
      h('span', { class: 'badge warn', text: '안내 예시 (개인 계정 정보가 없는 모식도)' }),
      h('span', { class: 'f-help', style: 'margin:0', text: `현재 선택 절차: ${stepNo} / 10` }),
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


function syncRightPaneOverlayForGithubOps(isStep5Active, viewMode, contentBuilder) {
  if (typeof document === 'undefined') return;
  const wrap = document.getElementById('frame-wrap');
  const stage = document.getElementById('frame-stage');
  if (!wrap || !stage) return;
  let ov = document.getElementById('gh-right-pane-overlay');
  if (!isStep5Active || viewMode === 'public-preview') {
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
    downloadOriginal,
    jumpToPath,
    openAccountReadiness,
    verifyRemoteUrlViaServer,
    toast,
  } = hooks;

  const st = getState();
  const d = st.data || {};
  const orgReadiness = loadOrgReadiness();
  const { rec } = getIsolatedDeployRecord(d);
  const audit = st.lastZipAudit;
  const zipCheck = analyzeZipForGithubUpload(audit);
  const currentBuildVersion = zipCheck.buildVersion || (st.lastPublicBuildVersion || '');
  const effStateCode = resolveEffectiveDeployState(rec, currentBuildVersion);
  const effMeta = DEPLOY_VERIFY_STATES[effStateCode] || DEPLOY_VERIFY_STATES.preparing;

  // 아직 ZIP 감사가 안 돌았고 필수 오류가 없으면 백그라운드 감사 요청
  if (!audit && st.check && st.check.errors.length === 0 && !st.zipAuditLoading && typeof refreshZipAudit === 'function') {
    setTimeout(() => refreshZipAudit(true), 0);
  }

  if (!githubOpsUiState.draftRepoInput && rec.adminUrl) {
    githubOpsUiState.draftRepoInput = rec.adminUrl;
  }
  if (!githubOpsUiState.draftPublicUrlInput && (rec.confirmedPublicUrl || d.site_url)) {
    githubOpsUiState.draftPublicUrlInput = rec.confirmedPublicUrl || d.site_url || '';
  }

  const parsedRepo = parseGithubRepoUrl(githubOpsUiState.draftRepoInput || rec.adminUrl);
  const activeOwner = (parsedRepo.ok ? parsedRepo.owner : rec.owner) || orgReadiness.orgName || 'example-lab';
  const suggestedRepo = suggestRepoSlugFromEvent(d);
  const activeRepo = (parsedRepo.ok ? parsedRepo.repo : rec.repo) || suggestedRepo || 'spring-2027';
  const activeBranch = rec.branch || (parsedRepo.ok && parsedRepo.detectedBranch) || 'main';
  const activeFolder = rec.folder || '/(root)';
  const expectedPubUrl = parsedRepo.ok
    ? parsedRepo.expectedPublicUrl
    : (activeRepo.toLowerCase() === `${activeOwner.toLowerCase()}.github.io`
      ? `https://${activeOwner.toLowerCase()}.github.io/`
      : `https://${activeOwner.toLowerCase()}.github.io/${activeRepo}/`);

  const confirmedPubParsed = parseParticipantPublicUrl(rec.confirmedPublicUrl || d.site_url || '');
  const shareablePublicUrl = confirmedPubParsed.ok ? confirmedPubParsed.url : '';

  // ZIP/QR 신선도(유효성) 재판정 (§6.3: 승인 이미지, 초점, 행사 정보, 공개 주소 변경 시 재생성 필요 표시)
  const zipNeedsRegen = Boolean(
    rec.lastExportedZipVersion
    && currentBuildVersion
    && rec.lastExportedZipVersion !== currentBuildVersion
  );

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

  const root = h('section', { class: 'github-ops-studio', id: 'github-ops-studio', 'aria-label': '5단계 홈페이지 공개 및 GitHub 운영' });

  // 모바일 상단 고정 진행·복귀 막대 (§7.1: 좁은 화면에 '편집기로 돌아와 다음 단계' 안내와 현재 위치 고정)
  root.appendChild(h('div', { class: 'gh-mobile-sticky-bar', id: 'gh-mobile-sticky-bar' }, [
    h('span', {
      class: 'gh-mobile-pos',
      text: `⑤ 공개·운영 (${githubOpsUiState.subMode === 'first-publish' ? `절차 ${githubOpsUiState.activeStep}/10` : '운영 관리'}) · ${effMeta.label}`,
    }),
    h('span', { class: 'gh-mobile-return-tip', text: '새 탭에서 GitHub 작업 후 이 편집기로 돌아와 다음 단계를 누르세요' }),
  ]));

  // 상단 요약 헤더 + 처음 등장 용어 풀이(저장소·커밋·Pages) + 원고 수정 복귀 버튼
  root.appendChild(h('div', { class: 'box gh-ops-header-box' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap' }, [
      h('div', { style: 'flex:1;min-width:220px' }, [
        h('div', { class: 'row', style: 'gap:6px;margin:0 0 6px' }, [
          h('span', { class: 'badge ' + effMeta.badgeClass, id: 'gh-deploy-status-badge', 'data-deploy-state': effStateCode, text: `배포 상태: ${effMeta.label}` }),
          currentBuildVersion ? h('span', { class: 'badge ok', id: 'gh-current-version-badge', text: `현재 공개본 버전: ${currentBuildVersion}` }) : null,
          rec.lastVerifiedVersion ? h('span', {
            class: 'badge ' + (rec.lastVerifiedVersion === currentBuildVersion ? 'ok' : 'warn'),
            text: `마지막 게시 확인 버전: ${rec.lastVerifiedVersion}`,
          }) : null,
        ]),
        h('h3', { style: 'margin:0 0 4px', text: '⑤ 홈페이지 공개·운영 — 코딩·터미널·토큰 없이 GitHub 웹 화면으로 공개하기' }),
        h('p', { class: 'f-help', style: 'margin:0', text: effMeta.desc + (rec.lastVerifiedAt ? ` (마지막 확인: ${rec.lastVerifiedAt})` : '') }),
      ]),
      h('div', { class: 'row', style: 'gap:6px;margin:0;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-gh-return-design',
          text: '← 디자인·원고 고치고 재검사',
          onclick: () => {
            st.tab = st.mode === 'wizard' ? 'wiz-theme' : 'design';
            renderNav();
            renderTab();
          },
        }),
        typeof openAccountReadiness === 'function' ? h('button', {
          type: 'button',
          class: 'mini',
          text: '첫 화면 기관·조직 준비 카드 열기',
          onclick: () => openAccountReadiness(),
        }) : null,
      ]),
    ]),
    // 첫 등장 초보자 용어 설명 3종 (§7.1 필수)
    h('div', { class: 'gh-glossary-strip', role: 'note' }, [
      h('span', {}, [h('b', { text: '저장소(Repository)' }), ': 홈페이지 파일을 보관하는 인터넷 공간']),
      h('span', {}, [h('b', { text: '커밋(Commit)' }), ': 올린 파일의 변경사항을 저장하는 버튼']),
      h('span', {}, [h('b', { text: 'Pages(페이지스)' }), ': 저장소에 올린 홈페이지를 인터넷 주소로 공개하는 기능']),
    ]),
    st.check && st.check.errors.length > 0 ? h('div', { class: 'msg bad', style: 'margin-top:10px' }, [
      h('b', { text: `필수 입력 보완 항목이 ${st.check.errors.length}건 남아 있습니다.` }),
      ' 먼저 ④ 검사·내보내기에서 필수 항목을 채워야 게시용 ZIP을 만들 수 있습니다. ',
      h('button', {
        type: 'button',
        class: 'mini',
        text: '④ 검사·내보내기로 이동 →',
        onclick: () => {
          st.tab = st.mode === 'wizard' ? 'wiz-finish' : 'export';
          renderNav();
          renderTab();
        },
      }),
    ]) : null,
    zipNeedsRegen ? h('div', { class: 'msg warn', id: 'gh-zip-regen-banner', style: 'margin-top:10px' }, [
      h('b', { text: '재생성 필요: ' }),
      `직전 ZIP 생성(${rec.lastExportedZipVersion}) 이후 원고·승인 이미지·초점 또는 공개 주소(site_url)가 변경되어 현재 버전(${currentBuildVersion})과 달라졌습니다. 이미 저장한 기존 운영본 백업은 유지하고 아래에서 새 게시용 ZIP을 다시 받아 올려 주세요.`,
      h('div', { class: 'row', style: 'margin-top:6px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-gh-quick-regen-zip',
          text: '이 자리에서 재검사 및 새 게시용 ZIP 받기',
          onclick: async () => {
            await refreshCheck();
            await refreshZipAudit(false);
            await handleExportPublicZip();
          },
        }),
      ]),
    ]) : null,
  ]));

  // 좌측 4개 운영 하위 모드 전환 × 우측 3개 보기 전환 막대 (§7.1 필수)
  const subModes = [
    ['first-publish', '처음 공개 (1~10단계)'],
    ['update-site', '기존 홈페이지 수정'],
    ['troubleshoot', '문제 해결'],
    ['retire-handover', '행사 종료·인계'],
  ];
  const rightViews = [
    ['public-preview', '공개될 화면'],
    ['github-guide', 'GitHub 따라하기'],
    ['publish-result', '게시 결과'],
  ];

  root.appendChild(h('div', { class: 'gh-mode-switch-bar' }, [
    h('div', { class: 'seg', role: 'tablist', 'aria-label': '홈페이지 운영 작업 선택' },
      subModes.map(([mid, mlabel]) => h('button', {
        type: 'button',
        id: `btn-gh-submode-${mid}`,
        'aria-pressed': githubOpsUiState.subMode === mid ? 'true' : 'false',
        text: mlabel,
        onclick: () => {
          githubOpsUiState.subMode = mid;
          rerenderKeepScroll();
        },
      }))
    ),
    h('div', { class: 'seg', role: 'tablist', 'aria-label': '보조 확인 화면 전환' },
      rightViews.map(([vid, vlabel]) => h('button', {
        type: 'button',
        id: `btn-gh-rightview-${vid}`,
        'aria-pressed': githubOpsUiState.rightView === vid ? 'true' : 'false',
        text: `우측/보조: ${vlabel}`,
        onclick: () => setRightView(vid),
      }))
    ),
  ]));

  // 공개용 ZIP 내려받기 + 현재 버전/파일 목록 기록 래퍼
  const handleExportPublicZip = async () => {
    await downloadZip();
    const freshAudit = st.lastZipAudit;
    const ver = (freshAudit && freshAudit.build_version) || currentBuildVersion || '';
    const files = (freshAudit && freshAudit.files) ? freshAudit.files.map((f) => ({ path: f.path, sha256: f.sha256 || '' })) : [];
    updateIsolatedDeployRecord(d, {
      lastExportedZipVersion: ver,
      lastExportedZipFiles: files,
      lastExportedAt: new Date().toLocaleString('ko-KR'),
    });
    rerenderKeepScroll();
  };

  // 원격 공개 페이지 버전·행사명 안전 대조 실행기 (사용자 요청 시에만 1회 실행, 무한 재시도 없음, 원격 스크립트 실행 금지)
  const runSafeRemoteVerification = async () => {
    const pubCheck = parseParticipantPublicUrl(githubOpsUiState.draftPublicUrlInput || rec.confirmedPublicUrl || d.site_url);
    if (!pubCheck.ok) {
      toast(pubCheck.errorKo, 'bad');
      return;
    }
    githubOpsUiState.remoteCheckBusy = true;
    githubOpsUiState.remoteCheckNote = '게시된 주소에 안전하게 연결해 버전 표식(meta)을 확인하고 있습니다(최대 1회 요청)…';
    rerenderKeepScroll();

    const expTitle = String((d.title && (d.title.ko || d.title.en)) || '').split('\n')[0].trim();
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
            githubOpsUiState.remoteCheckNote = `HTTP ${resp.status} 응답이 반환되었습니다(아직 배포 중이거나 404 상태). 최대 10분 기다린 뒤 다시 확인하거나 [문제 해결]의 404 안내를 대조하세요.`;
            githubOpsUiState.rightView = 'publish-result';
            return;
          }
          htmlText = await resp.text();
        } finally {
          clearTimeout(timer);
        }
      }
      const verdict = verifyFetchedPublicHtmlString(htmlText, currentBuildVersion, expTitle);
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
      githubOpsUiState.remoteCheckNote = '브라우저 보안 정책(CORS) 또는 네트워크 제한으로 페이지를 자동 열람할 수 없습니다(실패로 단정하지 않음). 새 탭에서 열린 홈페이지 맨 아래 버전 번호(v1-...)와 제목을 아래 직접 대조 칸에 입력해 확인하세요.';
      githubOpsUiState.rightView = 'publish-result';
    } finally {
      githubOpsUiState.remoteCheckBusy = false;
      rerenderKeepScroll();
    }
  };

  const buildRightAuxCard = () => {
    const auxHolder = h('div', { class: 'gh-right-aux-wrap' });
  // 우측 전환 보기('GitHub 따라하기' / '게시 결과' / '공개될 화면' 요약 카드)를 편집기 상단·오른쪽과 유기적으로 표시
  if (githubOpsUiState.rightView === 'github-guide') {
    auxHolder.appendChild(renderGithubStepVisualDiagram(githubOpsUiState.activeStep, {
      owner: activeOwner,
      repo: activeRepo,
      branch: activeBranch,
      expectedPublicUrl: expectedPubUrl,
      confirmedPublicUrl: shareablePublicUrl,
      buildVersion: currentBuildVersion,
    }));
  } else if (githubOpsUiState.rightView === 'publish-result') {
    const manualTitleIn = h('input', {
      type: 'text',
      class: 'f-input',
      id: 'gh-manual-observed-title',
      value: githubOpsUiState.manualObservedTitle,
      placeholder: '새 탭에서 직접 본 홈페이지 큰 제목 붙여 넣기',
      oninput: (ev) => { githubOpsUiState.manualObservedTitle = ev.target.value; },
    });
    const manualVerIn = h('input', {
      type: 'text',
      class: 'f-input f-mono',
      id: 'gh-manual-observed-version',
      value: githubOpsUiState.manualObservedVersion,
      placeholder: `화면 맨 아래 배포 버전 (예: ${currentBuildVersion || 'v1-xxxxxxxxxx'})`,
      oninput: (ev) => { githubOpsUiState.manualObservedVersion = ev.target.value; },
    });

    auxHolder.appendChild(h('div', { class: 'box gh-result-stage-box', id: 'gh-publish-result-card' }, [
      h('h4', { style: 'margin:0 0 8px', text: '게시 결과 및 버전 일치 정밀 판정 (8단계 상태 구분)' }),
      h('div', { class: 'gh-8state-pills' }, Object.values(DEPLOY_VERIFY_STATES).map((stObj) =>
        h('span', {
          class: 'gh-state-chip' + (stObj.code === effStateCode ? ' is-current ' + stObj.badgeClass : ''),
          text: stObj.label + (stObj.code === effStateCode ? ' ●' : ''),
        })
      )),
      h('div', { class: 'kv-summary', style: 'margin:10px 0;font-size:13px;line-height:1.6' }, [
        h('div', {}, [h('b', { text: '관리 저장소 주소(내부용): ' }), rec.adminUrl ? h('code', { text: rec.adminUrl }) : '미연결']),
        h('div', {}, [h('b', { text: '예상 공개 주소: ' }), h('code', { text: expectedPubUrl })]),
        h('div', {}, [h('b', { text: '확정된 참가자 공개 주소(Visit site): ' }), shareablePublicUrl ? h('code', { text: shareablePublicUrl }) : '미확정']),
        h('div', {}, [h('b', { text: '편집기 현재 버전 / 마지막 확인 버전: ' }), `${currentBuildVersion || '계산 중'} / ${rec.lastVerifiedVersion || '미확인'}`]),
      ]),
      githubOpsUiState.remoteCheckNote ? h('div', { class: 'msg ' + (effStateCode === 'latest_version_verified' || effStateCode === 'user_inspection_done' ? 'ok-box' : 'warn'), text: githubOpsUiState.remoteCheckNote }) : null,
      h('div', { class: 'gh-manual-verify-box' }, [
        h('b', { style: 'font-size:13px', text: '자동 읽기가 차단되었을 때(확인 불가) 직접 눈으로 본 제목·버전 대조하기' }),
        h('p', { class: 'f-help', style: 'margin:4px 0 8px', text: '새 탭에서 열린 실제 홈페이지 맨 아래에 적힌 "배포 버전 v1-..." 값을 복사해 넣으면 최신 버전 일치 여부를 정확히 판정합니다.' }),
        h('div', { class: 'grid2' }, [
          h('label', { class: 'f-label' }, ['화면에서 확인한 행사 제목', manualTitleIn]),
          h('label', { class: 'f-label' }, ['화면 하단에서 확인한 배포 버전 번호', manualVerIn]),
        ]),
        h('div', { class: 'row', style: 'margin-top:8px' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-manual-version-compare',
            text: '직접 확인한 제목·버전으로 대조 판정',
            onclick: () => {
              const vIn = String(githubOpsUiState.manualObservedVersion || '').trim();
              const tIn = String(githubOpsUiState.manualObservedTitle || '').trim();
              if (!vIn && !tIn) return toast('새 탭에서 확인한 제목이나 배포 버전 번호를 입력해 주세요.', 'bad');
              if (currentBuildVersion && vIn === currentBuildVersion) {
                const allHumanDone = HUMAN_CHECKLIST_ITEMS.every(([hk]) => Boolean(rec.humanChecks && rec.humanChecks[hk]));
                updateIsolatedDeployRecord(d, {
                  verifyState: allHumanDone ? 'user_inspection_done' : 'latest_version_verified',
                  lastVerifiedVersion: vIn,
                  lastVerifiedTitle: tIn,
                  lastVerifiedAt: new Date().toLocaleString('ko-KR'),
                });
                toast(`배포 버전(${vIn}) 일치가 확인되었습니다!`, 'ok');
              } else if (vIn && currentBuildVersion && vIn !== currentBuildVersion) {
                updateIsolatedDeployRecord(d, {
                  verifyState: 'redeploy_needed',
                  lastVerifiedVersion: vIn,
                  lastVerifiedTitle: tIn,
                  lastVerifiedAt: new Date().toLocaleString('ko-KR'),
                });
                toast(`화면의 버전(${vIn})이 현재 편집본(${currentBuildVersion})과 다릅니다. 새 ZIP 재배포가 필요합니다.`, 'bad');
              } else {
                updateIsolatedDeployRecord(d, {
                  verifyState: 'live_reachable',
                  lastVerifiedTitle: tIn,
                  lastVerifiedAt: new Date().toLocaleString('ko-KR'),
                });
                toast('실제 접속을 기록했습니다. 정확한 최신본 확인을 위해 하단 버전 번호(v1-...)도 대조해 주세요.');
              }
              rerenderKeepScroll();
            },
          }),
        ]),
      ]),
    ]));
  }

    return auxHolder;
  };
  syncRightPaneOverlayForGithubOps(true, githubOpsUiState.rightView, buildRightAuxCard);
  if (typeof window !== 'undefined' && window.innerWidth <= 1128 && githubOpsUiState.rightView !== 'public-preview') {
    syncRightPaneOverlayForGithubOps(false, 'public-preview', null);
    const mobCopy = buildRightAuxCard();
    mobCopy.classList.add('gh-aux-mobile-inline');
    root.appendChild(mobCopy);
  }

  // =========================================================================
  // 하위 모드 1: 처음 공개 (§7.2 본문 10단계 초보자 흐름 전체 구현)
  // =========================================================================
  if (githubOpsUiState.subMode === 'first-publish') {
    // 1~10단계 빠른 점프 숫자 바
    const stepPills = h('div', { class: 'gh-10step-pills', role: 'navigation', 'aria-label': '처음 공개 10단계 이동' });
    const stepTitles = [
      '1. 계정 준비', '2. 저장소 만들기', '3. 대상 확인', '4. 공개 주소·파일 준비', '5. 압축 풀기',
      '6. 파일 올리기', '7. 홈페이지 켜기', '8. 배포 확인', '9. 참가자 화면 확인', '10. 공유 및 보관',
    ];
    stepTitles.forEach((stLabel, idx) => {
      const n = idx + 1;
      stepPills.appendChild(h('button', {
        type: 'button',
        class: 'gh-step-pill' + (githubOpsUiState.activeStep === n ? ' is-active' : ''),
        id: `btn-gh-step-pill-${n}`,
        'aria-current': githubOpsUiState.activeStep === n ? 'step' : null,
        text: stLabel,
        onclick: () => {
          githubOpsUiState.activeStep = n;
          rerenderKeepScroll();
        },
      }));
    });
    root.appendChild(stepPills);

    const makeStructuredStepCard = ({ stepNo, title, whereToClick, inputExample, successLook, ifFailed, controls, nextStep }) => {
      const isOpen = githubOpsUiState.activeStep === stepNo;
      return h('article', {
        class: 'box gh-step-card' + (isOpen ? ' is-active' : ''),
        id: `gh-step-card-${stepNo}`,
      }, [
        h('div', {
          class: 'gh-step-card-head',
          onclick: () => {
            githubOpsUiState.activeStep = stepNo;
            rerenderKeepScroll();
          },
        }, [
          h('b', { class: 'gh-step-card-title', text: title }),
          h('span', { class: 'mini', text: isOpen ? '현재 진행 중' : '이 단계 열기' }),
        ]),
        isOpen ? h('div', { class: 'gh-step-card-body' }, [
          h('dl', { class: 'gh-5part-guide' }, [
            h('dt', { text: '① 누를 곳' }),
            h('dd', { text: whereToClick }),
            h('dt', { text: '② 입력 예시' }),
            h('dd', { text: inputExample }),
            h('dt', { text: '③ 성공 모습' }),
            h('dd', { text: successLook }),
            h('dt', { text: '④ 실패했다면' }),
            h('dd', { text: ifFailed }),
          ]),
          controls ? h('div', { class: 'gh-step-controls' }, controls) : null,
          h('div', { class: 'row', style: 'justify-content:space-between;margin-top:12px;padding-top:10px;border-top:1px solid var(--line-soft)' }, [
            stepNo > 1 ? h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              text: `← 이전 (${stepNo - 1}단계)`,
              onclick: () => { githubOpsUiState.activeStep = stepNo - 1; rerenderKeepScroll(); },
            }) : h('span'),
            h('div', { class: 'row', style: 'gap:6px;margin:0' }, [
              h('button', {
                type: 'button',
                class: 'mini',
                text: '우측에 이 단계 그림 안내 보기',
                onclick: () => { githubOpsUiState.activeStep = stepNo; setRightView('github-guide'); },
              }),
              nextStep ? h('button', {
                type: 'button',
                class: 'btn-sm',
                id: `btn-gh-next-${stepNo}`,
                text: `다음: ${nextStep} →`,
                onclick: () => { githubOpsUiState.activeStep = stepNo + 1; rerenderKeepScroll(); },
              }) : null,
            ]),
          ]),
        ]) : null,
      ]);
    };

    // --- 1. 계정 준비 ---
    const orgSyncIn = h('input', {
      type: 'text',
      class: 'f-input',
      id: 'gh-step1-org-input',
      value: orgReadiness.orgName || '',
      placeholder: '예: example-lab (학회·연구실·부서 GitHub 조직 영문 이름)',
      onchange: (ev) => {
        const clean = String(ev.target.value || '').trim().replace(/^@+/, '').replace(/[^A-Za-z0-9-]/g, '');
        ev.target.value = clean;
        saveOrgReadiness({ orgName: clean });
        toast(clean ? `공유 조직 이름(${clean})을 저장했습니다.` : '조직 이름을 비웠습니다.');
        rerenderKeepScroll();
      },
    });

    root.appendChild(makeStructuredStepCard({
      stepNo: 1,
      title: '1. 계정 준비 — 담당자 본인 로그인 및 기관 조직(Organization) 권한 분리 확인',
      whereToClick: '아래 [GitHub 가입], [로그인], [내 조직 확인], [저장소 만들기] 버튼 중 필요한 버튼을 눌러 새 탭에서 GitHub를 엽니다(새 탭을 연 사실만으로 완료 처리하지 않습니다).',
      inputExample: `담당자 개인 업무 이메일로 본인 계정에 로그인한 뒤 '${activeOwner}' 조직에 참여되어 있는지 확인합니다(비밀번호·인증 정보는 이 제작 도구에 절대 입력하지 마세요).`,
      successLook: 'GitHub 우측 상단에 본인 프로필이 보이고, 소속 학회·부서 조직에서 새 저장소를 만들고 Settings → Pages를 관리할 권한이 있습니다.',
      ifFailed: '조직이 보이지 않으면 조직 관리자에게 초대를 요청하고, 임의로 개인 계정 소유 저장소로 바꾸지 마세요.',
      nextStep: '2. 저장소 만들기',
      controls: [
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
          h('a', { class: 'btn-sm ghost', href: 'https://github.com/signup', target: '_blank', rel: 'noopener noreferrer', text: 'GitHub 가입 (Sign up) ↗' }),
          h('a', { class: 'btn-sm ghost', href: 'https://github.com/login', target: '_blank', rel: 'noopener noreferrer', text: '로그인 (Sign in) ↗' }),
          h('a', { class: 'btn-sm ghost', href: 'https://github.com/settings/organizations', target: '_blank', rel: 'noopener noreferrer', text: '내 조직 확인 (Organizations) ↗' }),
          h('a', { class: 'btn-sm', href: 'https://github.com/new', target: '_blank', rel: 'noopener noreferrer', text: '저장소 만들기 (New repository) ↗' }),
        ]),
        h('label', { class: 'f-label', style: 'margin-top:8px' }, [
          '학회·기관 조직 이름 (첫 화면 ①번 준비 카드와 자동 연동)',
          orgSyncIn,
        ]),
        h('div', { style: 'display:grid;gap:6px;margin-top:8px' }, [
          h('label', { class: 'readiness-check-row' }, [
            h('input', {
              type: 'checkbox',
              id: 'gh-chk-org-member',
              checked: orgReadiness.githubOrgMemberReady ? 'checked' : null,
              onchange: (ev) => { saveOrgReadiness({ githubOrgMemberReady: Boolean(ev.target.checked) }); rerenderKeepScroll(); },
            }),
            h('span', { text: '1) 조직 가입 확인: 본인 GitHub 계정으로 로그인해 학회·부서 조직 구성원임을 확인했습니다.' }),
          ]),
          h('label', { class: 'readiness-check-row' }, [
            h('input', {
              type: 'checkbox',
              id: 'gh-chk-repo-admin',
              checked: orgReadiness.githubRepoAdminReady ? 'checked' : null,
              onchange: (ev) => { saveOrgReadiness({ githubRepoAdminReady: Boolean(ev.target.checked) }); rerenderKeepScroll(); },
            }),
            h('span', { text: '2) 저장소 관리 권한 확인: 해당 조직에서 저장소 생성 및 Settings → Pages 설정 권한을 별도로 확인했습니다.' }),
          ]),
        ]),
      ],
    }));

    // --- 2. 저장소 만들기 ---
    root.appendChild(makeStructuredStepCard({
      stepNo: 2,
      title: '2. 저장소 만들기 — 기관 조직 소유(Owner) · Public · Add README 켜기',
      whereToClick: 'GitHub의 New repository(새 저장소 만들기) 화면에서 Owner(소유자) → Repository name(저장소 이름) → Public(공개) → Add a README file(기본 안내 파일 추가: 켜기) → Create repository(저장소 만들기) 순서로 누릅니다.',
      inputExample: `Owner(소유자): ${activeOwner} / Repository name(저장소 이름): ${suggestedRepo} / 공개 범위: Public / Add README: 켜기(On)`,
      successLook: `https://github.com/${activeOwner}/${suggestedRepo} 주소의 Code(코드) 화면이 열리고 기본 브랜치(main)와 README.md가 생성되어 있습니다.`,
      ifFailed: 'Owner 목록에 학회 조직이 안 보이면 관리자에게 저장소 생성 권한을 요청하세요(개인 계정 소유로 임의 전환 금지). 기관이 일반 공개를 허용하지 않은 비공개 행사는 이 무료 공개 경로에서 즉시 중단하세요.',
      nextStep: '3. 대상 확인',
      controls: [
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, [
          h('span', { style: 'font-size:13px' }, ['제안 영문 저장소 이름: ', h('code', { id: 'gh-suggested-repo-name', text: suggestedRepo })]),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-copy-repo-name',
            text: '이름 복사',
            onclick: async () => {
              await navigator.clipboard.writeText(suggestedRepo);
              toast(`저장소 이름('${suggestedRepo}')을 복사했습니다. GitHub의 Repository name 칸에 붙여 넣으세요.`);
            },
          }),
          h('a', { class: 'btn-sm ghost', href: 'https://github.com/new', target: '_blank', rel: 'noopener noreferrer', text: 'GitHub 새 저장소 화면 열기 ↗' }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-gh-use-existing-repo',
            text: '기존 저장소 연결 (3단계로 바로 이동)',
            onclick: () => { githubOpsUiState.activeStep = 3; rerenderKeepScroll(); },
          }),
        ]),
      ],
    }));

    // --- 3. 대상 확인 ---
    const repoUrlInput = h('input', {
      type: 'url',
      class: 'f-input f-mono',
      id: 'gh-repo-url-input',
      value: githubOpsUiState.draftRepoInput,
      placeholder: `예: https://github.com/${activeOwner}/${suggestedRepo}`,
      oninput: (ev) => { githubOpsUiState.draftRepoInput = ev.target.value; },
    });
    const branchInput = h('input', {
      type: 'text',
      class: 'f-input f-short f-mono',
      id: 'gh-repo-branch-input',
      style: 'width:110px',
      value: activeBranch,
      onchange: (ev) => {
        const br = String(ev.target.value || 'main').trim() || 'main';
        updateIsolatedDeployRecord(d, { branch: br }, { owner: rec.owner, repo: rec.repo, branch: br, folder: activeFolder });
        rerenderKeepScroll();
      },
    });
    const orgMismatch = Boolean(parsedRepo.ok && orgReadiness.orgName && parsedRepo.owner.toLowerCase() !== orgReadiness.orgName.toLowerCase());

    root.appendChild(makeStructuredStepCard({
      stepNo: 3,
      title: '3. 대상 확인 — 저장소 주소 붙여넣기 및 소유자·브랜치 검증',
      whereToClick: '방금 만든 GitHub 저장소 Code 화면의 브라우저 주소창을 복사해 아래 [저장소 주소 붙여넣기] 칸에 넣고 [저장소 대상 확정]을 누릅니다.',
      inputExample: `https://github.com/${activeOwner}/${activeRepo}`,
      successLook: '정확한 소유자(조직)와 저장소 이름이 읽히고 [저장소 열기 / 파일 업로드 위치 / Pages 설정 / Actions 열기] 전용 링크 4개가 생성됩니다.',
      ifFailed: '제작 도구 저장소(songh2/conference-site)나 다른 행사 저장소 주소면 경고가 뜹니다. 이미 운영 중인 기존 행사 사이트라면 상단 [기존 홈페이지 수정]으로 이동해 백업부터 받으세요.',
      nextStep: '4. 공개 주소와 파일 준비',
      controls: [
        h('label', { class: 'f-label' }, ['저장소 주소 붙여넣기 (관리용 https://github.com/소유자/저장소)', repoUrlInput]),
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-confirm-repo-url',
            text: '저장소 대상 확정',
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
              toast(`대상 저장소(${res.owner}/${res.repo})를 연결했습니다.`);
              rerenderKeepScroll();
            },
          }),
          h('label', { style: 'font-size:12.5px;display:inline-flex;align-items:center;gap:6px' }, ['기본 브랜치:', branchInput]),
          h('button', {
            type: 'button',
            class: 'mini',
            text: '기존 사이트가 있다면 → 백업·수정 모드로 전환',
            onclick: () => { githubOpsUiState.subMode = 'update-site'; rerenderKeepScroll(); },
          }),
        ]),
        !parsedRepo.ok && !parsedRepo.empty ? h('div', { class: 'msg bad', id: 'gh-repo-parse-error', text: parsedRepo.errorKo }) : null,
        orgMismatch ? h('div', {
          class: 'msg warn',
          id: 'gh-owner-mismatch-warn',
          text: `소유자 대조 주의: 첫 화면 준비 카드에 입력한 조직('${orgReadiness.orgName}')과 저장소 소유자('${parsedRepo.owner}')가 다릅니다. 개인 계정에 잘못 만든 저장소가 아닌지 반드시 확인하세요!`,
        }) : null,
        parsedRepo.ok ? h('div', { class: 'gh-target-links-box', id: 'gh-target-links-box' }, [
          h('div', { style: 'font-size:12.5px;margin-bottom:6px' }, [
            h('b', { text: `확인된 대상: 소유자 ${parsedRepo.owner} / 저장소 ${parsedRepo.repo} / 브랜치 ${activeBranch}` }),
            parsedRepo.isOrgRootSite ? ' (조직 대표 루트 저장소 <owner>.github.io 규칙 적용)' : '',
          ]),
          h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin:0' }, [
            h('a', { class: 'btn-sm ghost', href: parsedRepo.adminUrl, target: '_blank', rel: 'noopener noreferrer', text: '저장소 열기 (Code) ↗' }),
            h('a', { class: 'btn-sm ghost', href: `${parsedRepo.uploadUrl}/${encodeURIComponent(activeBranch)}`, target: '_blank', rel: 'noopener noreferrer', text: '파일 업로드 위치 ↗' }),
            h('a', { class: 'btn-sm ghost', href: parsedRepo.pagesSettingsUrl, target: '_blank', rel: 'noopener noreferrer', text: 'Pages 설정 ↗' }),
            h('a', { class: 'btn-sm ghost', href: parsedRepo.actionsUrl, target: '_blank', rel: 'noopener noreferrer', text: 'Actions 열기 ↗' }),
          ]),
        ]) : null,
      ],
    }));

    // --- 4. 공개 주소와 파일 준비 ---
    const existingSiteUrl = String(d.site_url || '').trim();
    const existingCustomParsed = parseParticipantPublicUrl(existingSiteUrl);
    const hasExistingCustomDomain = Boolean(existingCustomParsed.ok && existingCustomParsed.isCustomDomain);

    root.appendChild(makeStructuredStepCard({
      stepNo: 4,
      title: '4. 공개 주소와 파일 준비 — 관리 주소/참가자 주소 분리 및 게시용 ZIP 받기',
      whereToClick: '예상 공개 주소를 확인해 [예상 공개 주소를 홈페이지·QR 주소(site_url)에 반영]을 누른 뒤, 공개본 미리보기를 확인하고 [홈페이지 게시용 ZIP 받기]를 누릅니다.',
      inputExample: `관리 주소(담당자 전용): https://github.com/${activeOwner}/${activeRepo}  ≠  참가자용 예상 공개 주소: ${expectedPubUrl}`,
      successLook: `index.html, 공개용 conference.json, .nojekyll, README.md, 승인된 assets/ 파일만 담긴 게시용 ZIP(버전 ${currentBuildVersion || '확인됨'})을 내려받았습니다.`,
      ifFailed: '사진이 빠졌다면 ③단계 대표 이미지의 "공개 승인" 체크 여부를 확인하세요(미승인·모의 생성물은 자동 제외됨). 사용자 고유 도메인이 이미 있다면 예상 주소로 덮어쓰지 마세요.',
      nextStep: '5. 압축 풀기',
      controls: [
        h('div', { class: 'grid2', style: 'margin-bottom:8px' }, [
          h('div', { class: 'gh-url-sep-card' }, [
            h('b', { style: 'font-size:12.5px;color:var(--warn)', text: '관리 주소 (담당자 전용 · 참가자 공유 금지)' }),
            h('code', { id: 'gh-admin-url-display', style: 'display:block;margin:4px 0;word-break:break-all', text: parsedRepo.ok ? parsedRepo.adminUrl : `https://github.com/${activeOwner}/${activeRepo}` }),
            h('button', {
              type: 'button',
              class: 'mini',
              text: '관리 화면 주소 복사 (내부 기록용)',
              onclick: async () => {
                const u = parsedRepo.ok ? parsedRepo.adminUrl : `https://github.com/${activeOwner}/${activeRepo}`;
                await navigator.clipboard.writeText(u);
                toast('관리용 GitHub 저장소 주소를 복사했습니다(참가자 안내문에는 넣지 마세요).');
              },
            }),
          ]),
          h('div', { class: 'gh-url-sep-card is-public' }, [
            h('b', { style: 'font-size:12.5px;color:var(--ok)', text: '참가자용 예상 공개 주소 (포스터 QR · 공유용)' }),
            h('code', { id: 'gh-expected-pub-url-display', style: 'display:block;margin:4px 0;word-break:break-all', text: hasExistingCustomDomain ? `${existingSiteUrl} (기존 사용자 도메인 유지됨)` : expectedPubUrl }),
            h('div', { class: 'row', style: 'gap:6px;margin:0' }, [
              h('button', {
                type: 'button',
                class: 'mini',
                id: 'btn-gh-apply-expected-site-url',
                text: hasExistingCustomDomain ? '예상 GitHub 주소로 교체(확인 후)' : '이 예상 주소로 site_url 설정 및 QR·ZIP 갱신',
                onclick: async () => {
                  if (hasExistingCustomDomain && !confirm(`현재 사용자/기관 도메인(${existingSiteUrl})이 설정되어 있습니다. 정말 ${expectedPubUrl} 주소로 덮어쓸까요?`)) {
                    return;
                  }
                  d.site_url = expectedPubUrl;
                  saveNow();
                  if (typeof onChanged === 'function') onChanged('site_url');
                  await refreshCheck();
                  await refreshZipAudit(true);
                  toast(`홈페이지 공개 주소(site_url)를 ${expectedPubUrl} 로 반영하고 ZIP·QR 상태를 갱신했습니다.`);
                  rerenderKeepScroll();
                },
              }),
            ]),
          ]),
        ]),
        // 업로드 전 즉시 공개 경고 (§7.3 필수)
        h('div', { class: 'msg warn', id: 'gh-preupload-public-warning' }, [
          h('b', { text: '업로드 전 필수 보안 안내: ' }),
          'Public(공개) 저장소에 파일을 올리는 즉시, Pages를 켜기 전이라도 인터넷의 누구나 파일 내용과 이력을 볼 수 있습니다! 내부 원본(원본 저장 JSON), 내부 인수인계 패키지(HANDOVER), 브로슈어 원본 묶음, 미승인 사진, 참가자 명단·시트, API 키·토큰은 절대 올리지 마세요.',
        ]),
        zipCheck.totalFiles > 0 ? h('div', { class: 'msg ' + (zipCheck.ready ? 'ok-box' : 'bad') }, [
          h('b', { text: `게시용 ZIP 실제 목록 대조: 총 ${zipCheck.totalFiles}개 파일 (${(zipCheck.totalBytes / 1024).toFixed(1)} KB) · 배포 버전 ${currentBuildVersion || '확인 중'}` }),
          zipCheck.missingRequired.length ? h('div', { text: `• 누락된 필수 파일: ${zipCheck.missingRequired.join(', ')}` }) : null,
          zipCheck.oversizeFiles.length ? h('div', {
            text: `• GitHub 웹 업로드 한도(파일당 25 MiB) 초과 파일 ${zipCheck.oversizeFiles.length}개: ${zipCheck.oversizeFiles.map((x) => `${x.path} (${(x.bytes / 1048576).toFixed(1)} MiB)`).join(', ')} — 이미지를 최적화하거나 PDF 용량을 줄인 뒤 다시 생성하세요!`,
          }) : null,
          zipCheck.exceeds100Files ? h('div', {
            text: `• 파일 수 ${zipCheck.totalFiles}개: GitHub 웹 화면은 한 번에 100개까지만 올라갑니다. 6단계의 묶음별 나눠 올리기 체크리스트를 사용하세요.`,
          }) : null,
        ]) : null,
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
          h('button', { type: 'button', class: 'btn-sm ghost', text: '오른쪽 공개될 화면 미리보기 확인', onclick: () => setRightView('public-preview') }),
          h('button', { type: 'button', class: 'btn', id: 'btn-gh-download-public-zip', text: '홈페이지 게시용 ZIP 받기', onclick: handleExportPublicZip }),
          h('button', { type: 'button', class: 'btn-sm ghost', text: '내부 인수인계용 백업 따로 받기 (비공개 보관)', onclick: downloadHandover }),
        ]),
      ],
    }));

    // --- 5. 압축 풀기 ---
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
    root.appendChild(makeStructuredStepCard({
      stepNo: 5,
      title: '5. 압축 풀기 — Mac·Windows 안내 및 압축을 푼 폴더 검사',
      whereToClick: githubOpsUiState.osTab === 'mac'
        ? 'Mac Finder(파인더) 다운로드 폴더에서 내려받은 ZIP 파일을 더블클릭해 압축을 풀고, 풀린 폴더를 엽니다.'
        : 'Windows 파일 탐색기 다운로드 폴더에서 ZIP 파일을 마우스 오른쪽 클릭 → [모두 추출(Extract All)]을 누릅니다.',
      inputExample: '압축을 푼 폴더를 열었을 때 그 안에 index.html, conference.json, .nojekyll, README.md, assets 폴더가 바로 보여야 합니다.',
      successLook: '아래 [압축을 푼 폴더 검사]로 폴더를 선택했을 때 "폴더 구조 정상"이 표시됩니다(폴더 선택이 안 되는 브라우저면 아래 실제 ZIP 파일 트리와 눈으로 대조합니다).',
      ifFailed: 'ZIP 파일 자체를 올리거나 바깥 폴더를 한 겹째 올리면 홈페이지가 열리지 않습니다(404). 숨김 파일(.nojekyll)이 안 보이면 숨김 파일 표시 단축키를 켜세요.',
      nextStep: '6. 파일 올리기',
      controls: [
        h('div', { class: 'row', style: 'gap:6px;margin-bottom:8px' }, [
          h('div', { class: 'seg' }, [
            h('button', {
              type: 'button',
              id: 'btn-gh-os-mac',
              'aria-pressed': githubOpsUiState.osTab === 'mac' ? 'true' : 'false',
              text: 'Mac 안내',
              onclick: () => { githubOpsUiState.osTab = 'mac'; rerenderKeepScroll(); },
            }),
            h('button', {
              type: 'button',
              id: 'btn-gh-os-win',
              'aria-pressed': githubOpsUiState.osTab === 'win' ? 'true' : 'false',
              text: 'Windows 안내',
              onclick: () => { githubOpsUiState.osTab = 'win'; rerenderKeepScroll(); },
            }),
          ]),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-check-unzipped-folder',
            text: '압축을 푼 폴더 검사',
            onclick: () => folderPicker.click(),
          }),
          folderPicker,
        ]),
        h('div', { class: 'note', style: 'margin:6px 0' }, [
          githubOpsUiState.osTab === 'mac'
            ? 'Mac 숨김 파일(.nojekyll) 보기: 압축을 푼 Finder 창에서 키보드 Command(⌘) + Shift + .(마침표) 를 누르면 흐릿한 .nojekyll 파일이 나타납니다.'
            : 'Windows 숨김 파일(.nojekyll) 보기: 파일 탐색기 상단 [보기] → [표시] → [숨긴 항목]에 체크하면 .nojekyll 파일이 보입니다.',
        ]),
        fRep ? h('div', { class: 'msg ' + (fRep.ok ? 'ok-box' : 'bad'), id: 'gh-folder-check-result' }, [
          h('b', { text: fRep.ok ? `✓ 압축 해제 폴더 구조 정상 (${fRep.fileCount}개 파일 · 최상위 index.html 및 .nojekyll 확인)` : '폴더 구조 보완 필요' }),
          ...(fRep.issues || []).map((iss) => h('div', { style: 'margin-top:4px', text: '• ' + iss })),
          ...(fRep.fixes || []).map((fx) => h('div', { style: 'margin-top:4px;font-weight:600', text: '→ 해결: ' + fx })),
        ]) : null,
        audit && Array.isArray(audit.files) ? h('details', { class: 'guide-sub-det', open: true }, [
          h('summary', { text: `수동 대조용 실제 게시 ZIP 파일 트리 (${audit.files.length}개 — 이 목록만 올려야 함)` }),
          h('ul', { class: 'zip-file-list' }, audit.files.map((f) => h('li', {}, [
            h('code', { text: f.path }),
            h('span', { class: 'muted', text: ` (${(f.bytes / 1024).toFixed(1)} KB)` }),
          ]))),
        ]) : null,
      ],
    }));

    // --- 6. 파일 올리기 ---
    const commitMsg = `홈페이지 게시 (${(d.title && d.title.ko) ? String(d.title.ko).split('\n')[0].slice(0, 28) : activeRepo} · ${currentBuildVersion || '최신본'})`;
    root.appendChild(makeStructuredStepCard({
      stepNo: 6,
      title: '6. 파일 올리기 — Add file → Upload files 및 Commit changes',
      whereToClick: 'GitHub 저장소 Code(코드) 화면에서 [Add file(파일 추가) → Upload files(파일 업로드)] (빈 저장소라면 파란 링크 uploading an existing file)를 누른 뒤, 폴더 안 파일들과 assets 폴더를 함께 끌어넣고 하단 초록색 [Commit changes(변경사항 저장)]를 누릅니다.',
      inputExample: `커밋 설명(Commit changes 입력칸): "${commitMsg}"`,
      successLook: `저장소 Code 최상위에 index.html, conference.json, .nojekyll, README.md와 assets 폴더가 나란히 보입니다.`,
      ifFailed: '.nojekyll 숨김 파일만 빠졌다면 Code 화면 [Add file → Create new file(새 파일 만들기)]을 누르고 파일 이름 칸에 정확히 .nojekyll 만 적은 뒤 내용 없이 [Commit changes]로 저장하면 즉시 복구됩니다.',
      nextStep: '7. 홈페이지 켜기',
      controls: [
        zipCheck.oversizeFiles.length > 0 ? h('div', { class: 'msg bad' }, [
          h('b', { text: '업로드 중단 필요 (25 MiB 초과): ' }),
          `${zipCheck.oversizeFiles.map((f) => f.path).join(', ')} 파일이 GitHub 웹 업로드 파일당 한도(25 MiB)를 넘습니다. 이미지 해상도를 줄이거나 PDF를 압축한 뒤 4단계에서 ZIP을 다시 생성하세요.`,
        ]) : null,
        zipCheck.exceeds100Files ? h('div', { class: 'msg warn', id: 'gh-100files-batch-guide' }, [
          h('b', { text: `100개 초과 분할 업로드 안내 (총 ${zipCheck.totalFiles}개 → ${zipCheck.batches.length}묶음):` }),
          h('p', { style: 'margin:4px 0', text: 'GitHub 웹 화면은 한 번에 100개까지만 올라갑니다. 폴더 상대경로(assets/...)를 그대로 유지한 채 아래 묶음 순서대로 나눠 올리세요. 이미 공개 중인 사이트라면 업로드 도중 불완전한 화면이 보이지 않도록 새 브랜치(예: update-preview)에 모두 올린 뒤 main으로 한 번에 병합(Pull request → Merge)하는 방법을 권장합니다.' }),
          h('ul', { style: 'margin:4px 0 0;padding-left:18px' }, zipCheck.batches.map((b) =>
            h('li', { text: `${b.batchNo}묶음 (${b.count}개): ${b.firstPath} ~ ${b.lastPath}` })
          )),
        ]) : null,
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
          h('a', {
            class: 'btn-sm',
            href: parsedRepo.ok ? `${parsedRepo.uploadUrl}/${encodeURIComponent(activeBranch)}` : `https://github.com/${activeOwner}/${activeRepo}`,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: 'GitHub 파일 업로드 화면 열기 (Upload files) ↗',
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-gh-copy-commit-msg',
            text: '커밋 문구 복사',
            onclick: async () => {
              await navigator.clipboard.writeText(commitMsg);
              toast('커밋 저장 문구를 복사했습니다.');
            },
          }),
          parsedRepo.ok ? h('a', {
            class: 'mini',
            href: `${parsedRepo.adminUrl}/new/${encodeURIComponent(activeBranch)}?filename=.nojekyll`,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: '.nojekyll 빠졌을 때 바로 만들기 (Create new file) ↗',
          }) : null,
        ]),
        h('label', { class: 'readiness-check-row', style: 'margin-top:8px' }, [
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
          h('span', { text: 'GitHub에서 Commit changes를 눌러 Code 최상위에 index.html이 올라간 것을 직접 확인했습니다(업로드 사용자 확인 — 아직 홈페이지 게시 완료는 아닙니다).' }),
        ]),
      ],
    }));

    // --- 7. 홈페이지 켜기 ---
    root.appendChild(makeStructuredStepCard({
      stepNo: 7,
      title: '7. 홈페이지 켜기 — Settings → Pages 배포 브랜치 및 /(root) 저장',
      whereToClick: '저장소 상단 [Settings(설정)] → 왼쪽 메뉴 [Pages(페이지스)] → Build and deployment 아래 [Source(배포 방식)]을 Deploy from a branch(브랜치에서 배포)로 두고, Branch에서 업로드한 브랜치와 /(root) 폴더를 고른 뒤 [Save(저장)]를 누릅니다.',
      inputExample: `Source: Deploy from a branch  /  Branch: ${activeBranch}  /  Folder: /(root)  →  [Save]`,
      successLook: 'Saved 알림이 뜨고 몇 분 뒤 페이지 상단에 "Your site is live at ..." 상자와 [Visit site] 버튼이 나타납니다.',
      ifFailed: '이미 GitHub Actions 커스텀 워크플로나 /docs 폴더 방식으로 운영 중인 기존 기관 저장소라면 설정을 임의로 바꾸지 말고 기존 배포 경로를 유지하세요.',
      nextStep: '8. 배포 확인',
      controls: [
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
          h('a', {
            class: 'btn-sm',
            href: parsedRepo.ok ? parsedRepo.pagesSettingsUrl : `https://github.com/${activeOwner}/${activeRepo}/settings/pages`,
            target: '_blank',
            rel: 'noopener noreferrer',
            id: 'btn-gh-open-pages-settings',
            text: '이 행사 Pages 설정 열기 ↗',
          }),
          h('span', { class: 'badge ok', text: `정확한 선택값: Deploy from a branch · ${activeBranch} · / (root)` }),
        ]),
        h('label', { class: 'readiness-check-row', style: 'margin-top:8px' }, [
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
          h('span', { text: 'Pages 설정에서 Save(저장)를 눌렀습니다 (상태: 배포 대기 — 반영에 최대 10분 걸릴 수 있음).' }),
        ]),
      ],
    }));

    // --- 8. 배포 확인 ---
    const pubUrlIn = h('input', {
      type: 'url',
      class: 'f-input f-mono',
      id: 'gh-public-url-input',
      value: githubOpsUiState.draftPublicUrlInput,
      placeholder: `Settings → Pages → [Visit site]로 열린 주소 붙여 넣기 (예: ${expectedPubUrl})`,
      oninput: (ev) => {
        // 주의 (§7.1): 임시 입력값을 타이핑한 것만으로 절대 step 완료나 site_url 저장을 수행하지 않는다!
        githubOpsUiState.draftPublicUrlInput = ev.target.value;
      },
    });
    const draftPubParsed = parseParticipantPublicUrl(githubOpsUiState.draftPublicUrlInput);

    root.appendChild(makeStructuredStepCard({
      stepNo: 8,
      title: '8. 배포 확인 — Actions 결과 확인 후 Visit site 공개 주소 붙여넣기·버전 검증',
      whereToClick: '[배포 기록 열기(Actions)]에서 최신 작업이 초록색(✓)인지 본 뒤, Settings → Pages 상단 [Visit site(사이트 열기)]를 눌러 열린 주소를 아래 칸에 붙여 넣고 [공개 주소 확정 및 최신 버전 확인]을 누릅니다.',
      inputExample: expectedPubUrl,
      successLook: `편집기가 공개 주소 형식(https)을 검증해 확정하고, 게시된 페이지의 버전 식별값(${currentBuildVersion || 'v1-...'}) 일치를 확인합니다(시간 경과나 주소 입력만으로 자동 완료 처리하지 않음).`,
      ifFailed: '반영에 최대 10분이 걸릴 수 있습니다. github.com 관리 주소를 잘못 넣으면 즉시 차단하고 안내합니다. CORS로 자동 읽기가 막히면 우측 [게시 결과]에서 화면 하단 버전 번호를 직접 입력해 대조하세요.',
      nextStep: '9. 참가자 화면 확인',
      controls: [
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin-bottom:8px' }, [
          h('a', {
            class: 'btn-sm ghost',
            href: parsedRepo.ok ? parsedRepo.actionsUrl : `https://github.com/${activeOwner}/${activeRepo}/actions`,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: '배포 기록 열기 (Actions) ↗',
          }),
          shareablePublicUrl ? h('a', {
            class: 'btn-sm ghost',
            href: shareablePublicUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: '게시된 사이트 열기 ↗',
          }) : null,
        ]),
        h('label', { class: 'f-label' }, ['공개 주소 붙여넣기 (Settings → Pages → Visit site 결과 우선)', pubUrlIn]),
        !draftPubParsed.ok && !draftPubParsed.empty ? h('div', { class: 'msg bad', id: 'gh-pub-url-error', text: draftPubParsed.errorKo }) : null,
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-verify-live-site',
            disabled: githubOpsUiState.remoteCheckBusy ? true : null,
            text: githubOpsUiState.remoteCheckBusy ? '버전 확인 중…' : '공개 주소 확정 및 최신 버전 확인 (1회 요청)',
            onclick: async () => {
              const pRes = parseParticipantPublicUrl(githubOpsUiState.draftPublicUrlInput);
              if (!pRes.ok) {
                toast(pRes.errorKo, 'bad');
                rerenderKeepScroll();
                return;
              }
              const prevSiteUrl = String(d.site_url || '').trim();
              d.site_url = pRes.url;
              saveNow();
              if (prevSiteUrl !== pRes.url && typeof onChanged === 'function') {
                onChanged('site_url');
                await refreshCheck();
                await refreshZipAudit(true);
              }
              await runSafeRemoteVerification();
            },
          }),
          h('button', {
            type: 'button',
            class: 'mini',
            text: '게시 결과·수동 버전 대조 열기',
            onclick: () => setRightView('publish-result'),
          }),
        ]),
      ],
    }));

    // --- 9. 참가자 화면 확인 ---
    const urlDiffersFromExpected = Boolean(shareablePublicUrl && shareablePublicUrl !== expectedPubUrl);
    root.appendChild(makeStructuredStepCard({
      stepNo: 9,
      title: '9. 참가자 화면 확인 — 기계 버전 확인과 사람의 시크릿 창·휴대폰 점검 분리',
      whereToClick: '로그아웃된 브라우저(시크릿 창)와 휴대폰에서 게시된 공개 주소를 직접 열어 아래 6가지 참가자 점검 항목을 눈으로 확인하고 체크합니다.',
      inputExample: `확인할 참가자 주소: ${shareablePublicUrl || expectedPubUrl} (실제 참가 신청서는 시험 전송하지 마세요!)`,
      successLook: '기계 최신 버전 확인과 사람의 6개 화면 검수가 모두 충족되어 [사용자 점검 완료] 상태가 됩니다.',
      ifFailed: 'Visit site 실제 주소가 처음 예상 주소와 달라졌다면(사용자 도메인·조직 도메인 등) 10단계 안내에 따라 site_url을 맞추고 포스터·QR·ZIP을 다시 생성해 재배포하세요.',
      nextStep: '10. 공유 및 보관',
      controls: [
        urlDiffersFromExpected ? h('div', { class: 'msg warn' }, [
          h('b', { text: '실제 공개 주소와 초기 예상 주소 차이 감지: ' }),
          `예상 주소(${expectedPubUrl}) 대신 실제 Visit site 주소(${shareablePublicUrl})가 확정되었습니다. 포스터 QR과 공유 메타 태그가 실제 주소와 일치하도록 재검사를 확인하세요.`,
        ]) : null,
        h('div', { style: 'display:grid;gap:6px' }, HUMAN_CHECKLIST_ITEMS.map(([hk, hlabel]) =>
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
      ],
    }));

    // --- 10. 공유 및 보관 ---
    const titleForNotice = String((d.title && (d.title.ko || d.title.en)) || '학술행사').replace(/\s+/g, ' ').trim();
    const datesForNotice = String((d.dates && ((d.dates.display && d.dates.display.ko) || d.dates.start)) || '').trim();
    const venueForNotice = [d.venue && d.venue.name && d.venue.name.ko, d.venue && d.venue.room && d.venue.room.ko].filter(Boolean).join(' ');
    const noticeTemplate = `[행사 홈페이지 안내] ${titleForNotice}\n• 일시: ${datesForNotice || '홈페이지 참조'}\n• 장소: ${venueForNotice || '홈페이지 참조'}\n• 공식 홈페이지: ${shareablePublicUrl || expectedPubUrl}\n세부 프로그램과 참가 안내는 위 공식 홈페이지에서 확인하실 수 있습니다.`;

    root.appendChild(makeStructuredStepCard({
      stepNo: 10,
      title: '10. 공유 및 보관 — 참가자용 주소·QR·공지 복사 및 수정용 백업 분리 보관',
      whereToClick: '휴대폰으로 QR을 스캔해 같은 행사가 열리는지 확인한 뒤 [참가자용 주소 복사]와 [공지 문구 복사]로 안내하고, [수정용 백업 받기]로 내부 원본을 비공개 폴더에 보관합니다.',
      inputExample: `참가자 공지 주소: ${shareablePublicUrl || '(8단계에서 공개 주소를 먼저 확정하세요)'}`,
      successLook: '참가자에게는 안전한 공개 홈페이지 주소만 전달되고, 담당자 공유 드라이브에는 API 키가 제거된 수정용 내부 백업이 보관됩니다.',
      ifFailed: '스캔한 QR 주소가 실제 공개 주소와 다르면 즉시 site_url을 고치고 홈페이지·포스터·QR을 다시 만들어 재배포한 뒤 공유하세요.',
      nextStep: '',
      controls: [
        h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn',
            id: 'btn-gh-copy-participant-url',
            disabled: !shareablePublicUrl ? true : null,
            title: shareablePublicUrl ? '검증된 참가자용 공개 주소를 복사합니다' : '먼저 8단계에서 참가자용 공개 주소를 확정해 주세요(관리 주소 오공유 방지)',
            text: '참가자용 주소 복사',
            onclick: async () => {
              await navigator.clipboard.writeText(shareablePublicUrl);
              toast(`참가자 공유용 공개 주소(${shareablePublicUrl})를 복사했습니다.`);
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-gh-open-poster-qr',
            text: 'QR 확인·저장 (포스터/인쇄물 탭)',
            onclick: () => {
              st.tab = st.mode === 'wizard' ? 'wiz-finish' : 'poster';
              renderNav();
              renderTab();
              toast('포스터·QR 생성 영역으로 이동했습니다. 휴대폰 카메라로 QR을 직접 스캔해 확인하세요.');
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-gh-copy-notice-text',
            disabled: !shareablePublicUrl ? true : null,
            text: '공지 문구 복사',
            onclick: async () => {
              await navigator.clipboard.writeText(noticeTemplate);
              toast('참가자 안내 메일·공지용 문구를 복사했습니다.');
            },
          }),
          h('a', {
            class: 'btn-sm ghost',
            href: parsedRepo.ok ? parsedRepo.adminUrl : `https://github.com/${activeOwner}/${activeRepo}`,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: '관리 화면 열기 (내부용) ↗',
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-download-backup-handover',
            text: '수정용 백업 받기 (내부 인수인계 ZIP)',
            onclick: downloadHandover,
          }),
        ]),
      ],
    }));
  }

  // =========================================================================
  // 하위 모드 2: 기존 홈페이지 수정 (§7.4 1~3번: 원본 복원 · 301호→302호 실습 · 삭제 후보 분리)
  // =========================================================================
  if (githubOpsUiState.subMode === 'update-site') {
    const curFiles = (audit && audit.files) || [];
    const prevFiles = (rec.lastExportedZipFiles && rec.lastExportedZipFiles.length)
      ? rec.lastExportedZipFiles
      : (st.baselinePublicAssets || []).map((p) => ({ path: p, sha256: '' }));
    const diff = computeRemovedGithubFilesJS(prevFiles, curFiles);
    const curRoomKo = String((d.venue && d.venue.room && d.venue.room.ko) || '').trim();

    root.appendChild(h('div', { class: 'box', id: 'gh-update-site-box' }, [
      h('h3', { text: '기존 홈페이지 수정 및 안전한 재배포 (이미 켜진 Pages는 다시 설정할 필요 없음)' }),
      h('p', {
        class: 'f-help',
        text: '1) 먼저 보관해 둔 내부 원본(conference.json 또는 내부 인수인계 ZIP 안의 internal/conference.json)을 상단 [열기]로 불러오세요. 공개 저장소의 conference.json 에는 이메일 원문과 내부 편집 메모(_todo·권리 대장)가 빠져 있으므로 반드시 내부 백업본에서 출발하고, 수정 전 현재 공개본도 별도 백업해 두세요.',
      }),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;margin-bottom:12px' }, [
        parsedRepo.ok ? h('a', {
          class: 'btn-sm ghost',
          href: parsedRepo.downloadBranchZipUrl(activeBranch),
          target: '_blank',
          rel: 'noopener noreferrer',
          text: `현재 GitHub 공개본 백업 내려받기 (Code → Download ZIP · ${activeBranch}) ↗`,
        }) : null,
        h('button', { type: 'button', class: 'btn-sm ghost', text: '현재 편집 원본 JSON 저장', onclick: downloadOriginal }),
      ]),

      // 301호 → 302호 작은 실습 카드 (§7.4 2번 필수)
      h('div', { class: 'gh-drill-card', id: 'gh-room-301-302-drill' }, [
        h('b', { text: '작은 수정 실습: 강의실 "301호 → 302호" 변경 후 새 버전 반영 연습하기' }),
        h('p', {
          class: 'f-help',
          style: 'margin:4px 0 8px',
          text: `현재 호실: "${curRoomKo || '(미입력)'}" — 아래 연습 버튼으로 302호로 바꾼 뒤 ① 오른쪽 미리보기 반영 확인 → ② 새 게시용 ZIP 받기(버전 번호 변경 확인) → ③ 같은 저장소(${activeOwner}/${activeRepo}) 같은 경로(${activeBranch} · ${activeFolder})에 덮어쓰기 업로드 순서만 따라 하면 됩니다. 이미 켜 둔 Settings → Pages는 다시 만질 필요가 없습니다!`,
        }),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-gh-drill-301-to-302',
            text: '연습 1: 강의실을 301호 → 302호로 바꾸기',
            onclick: async () => {
              if (!d.venue) d.venue = {};
              if (!d.venue.room || typeof d.venue.room !== 'object') d.venue.room = { ko: '301호', en: 'Room 301' };
              if (!githubOpsUiState.drillActive) {
                githubOpsUiState.drillBackupRoom = JSON.parse(JSON.stringify(d.venue.room));
                githubOpsUiState.drillActive = true;
              }
              const baseKo = d.venue.room.ko || '301호';
              d.venue.room.ko = baseKo.includes('301') ? baseKo.replace('301', '302') : '302호';
              d.venue.room.en = (d.venue.room.en || 'Room 301').includes('301') ? d.venue.room.en.replace('301', '302') : 'Room 302';
              saveNow();
              if (typeof onChanged === 'function') onChanged('venue.room');
              await refreshPreview({ immediate: true });
              await refreshCheck();
              await refreshZipAudit(true);
              toast('강의실을 302호로 변경했습니다! 배포 상태가 [재배포 필요]로 전환되고 새 배포 버전 번호가 부여되었습니다.');
              rerenderKeepScroll();
            },
          }),
          githubOpsUiState.drillActive ? h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-gh-drill-restore-301',
            text: '연습 복원: 원래 호실(301호)로 되돌리기',
            onclick: async () => {
              if (githubOpsUiState.drillBackupRoom && d.venue) {
                d.venue.room = JSON.parse(JSON.stringify(githubOpsUiState.drillBackupRoom));
              }
              githubOpsUiState.drillActive = false;
              githubOpsUiState.drillBackupRoom = null;
              saveNow();
              if (typeof onChanged === 'function') onChanged('venue.room');
              await refreshPreview({ immediate: true });
              await refreshCheck();
              await refreshZipAudit(true);
              toast('원래 호실로 복원했습니다.');
              rerenderKeepScroll();
            },
          }) : null,
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '새 게시용 ZIP 받기',
            onclick: handleExportPublicZip,
          }),
        ]),
      ]),

      // 추가·교체·삭제 후보 분리 표 (§7.4 3번: CNAME·소유 불명 파일 보호, 자동 삭제 금지)
      h('div', { class: 'gh-diff-box', id: 'gh-file-diff-box', style: 'margin-top:14px' }, [
        h('h4', { style: 'margin:0 0 6px', text: '직전 게시본 대비 파일 변경 및 잔여 파일 정리 목록 (자동 삭제 안 함)' }),
        h('p', {
          class: 'f-help',
          style: 'margin:0 0 8px',
          text: '주의: GitHub에 새 파일을 끌어다 덮어써도 이름이 바뀐 예전 사진이나 PDF는 저장소에 그대로 남습니다. 아래 "수동 삭제 후보"만 백업 확인 후 GitHub에서 지우고, CNAME(사용자 도메인 설정)이나 소유가 불명확한 기존 파일은 절대 건드리지 마세요.',
        }),
        h('div', { class: 'grid2' }, [
          h('div', { class: 'note', style: 'margin:0' }, [
            h('b', { text: `새로 추가·교체될 파일 (${diff.added.length + diff.replaced.length}개)` }),
            h('div', { style: 'margin-top:4px' }, `• 신규 추가(${diff.added.length}): ${diff.added.join(', ') || '없음'}`),
            h('div', { style: 'margin-top:2px' }, `• 덮어쓰기 교체(${diff.replaced.length}): ${diff.replaced.join(', ') || '없음'}`),
          ]),
          h('div', { class: 'note', style: 'margin:0' }, [
            h('b', { text: `이전 assets 삭제 후보 (${diff.removedCandidates.length}개) · 보호 대상 분리됨` }),
            diff.removedCandidates.length
              ? h('ul', { style: 'margin:4px 0 0;padding-left:18px' }, diff.removedCandidates.map((p) => h('li', {}, [h('code', { text: p })])))
              : h('div', { style: 'margin-top:4px', text: '정리할 이전 assets 잔여 파일이 없습니다.' }),
            h('div', { class: 'f-help', style: 'margin-top:6px' }, '보호됨(건드리지 않음): CNAME, .nojekyll, README.md 및 스튜디오가 생성하지 않은 외부 파일'),
          ]),
        ]),
      ]),
    ]));
  }

  // =========================================================================
  // 하위 모드 3: 문제 해결 (§7.4 4번 잘못된 배포 복원·민감자료 사고 대응 + 6대 증상 표)
  // =========================================================================
  if (githubOpsUiState.subMode === 'troubleshoot') {
    root.appendChild(h('div', { class: 'box', id: 'gh-troubleshoot-box' }, [
      h('h3', { text: '자주 겪는 6가지 증상별 즉시 해결표' }),
      h('table', { class: 'readiness-steps-table', id: 'gh-6symptom-table' }, [
        h('thead', {}, [
          h('tr', {}, [
            h('th', { style: 'width:26%', text: '증상' }),
            h('th', { text: '원인 점검 순서 및 해결 안내' }),
            h('th', { style: 'width:22%', text: '바로가기' }),
          ]),
        ]),
        h('tbody', {}, TROUBLESHOOTING_6_ROWS.map((row) => h('tr', { 'data-symptom-id': row.id }, [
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
                    if (row.jumpStep) {
                      githubOpsUiState.subMode = 'first-publish';
                      githubOpsUiState.activeStep = row.jumpStep;
                      rerenderKeepScroll();
                    } else if (row.jumpPath && typeof jumpToPath === 'function') {
                      jumpToPath(row.jumpPath);
                    }
                  },
                }),
          ]),
        ]))),
      ]),

      h('div', { class: 'msg warn', style: 'margin-top:14px' }, [
        h('b', { text: '잘못된 버전을 올렸을 때의 정상 복원 절차' }),
        h('p', {
          style: 'margin:4px 0 0',
          text: '직전에 보관해 둔 정상 게시용 ZIP의 압축을 풀어 같은 저장소에 다시 덮어쓰기 업로드(Commit changes)한 뒤, 잘못된 배포 때 새로 추가됐던 불필요한 assets 파일만 따로 대조해 삭제하세요.',
        }),
      ]),

      h('div', { class: 'msg bad', id: 'gh-sensitive-incident-guide', style: 'margin-top:10px' }, [
        h('b', { text: '긴급 대응: 비공개 명단·내부 원본·API 비밀키가 실수로 올라갔다면' }),
        h('ol', { style: 'margin:6px 0 0;padding-left:20px;line-height:1.6' }, [
          h('li', { text: '즉시 게시 중단 및 링크 공유 중지: 저장소 Settings → Pages에서 사이트 게시를 중단(Unpublish site)하고 공지 링크 공유를 멈춥니다.' }),
          h('li', { text: '비밀키 즉시 폐기·교체: 노출된 FactChat·OpenAI·Google API 키는 로컬 해제만으로 막을 수 없으므로 발급 포털(스누챗 API Gateway 등)에서 즉시 영구 폐기(Revoke)하고 새 키를 발급받으세요.' }),
          h('li', { text: '중요 경고 — Pages 게시 중단이나 새 파일 덮어쓰기만으로는 Public 저장소의 과거 커밋 기록(History)에서 파일이 사라지지 않습니다! 기관 보안·정보화 담당자와 상의해 저장소 비공개 전환·커밋 이력 영구 제거 또는 저장소 삭제 후 재생성을 점검하세요.' }),
        ]),
      ]),
    ]));
  }

  // =========================================================================
  // 하위 모드 4: 행사 종료·인계 (§7.4 5~6번: 종료 후 3경로 · Unpublish site · 비밀번호 없는 인수인계 카드)
  // =========================================================================
  if (githubOpsUiState.subMode === 'retire-handover') {
    const roleIn = h('input', {
      type: 'text',
      class: 'f-input',
      id: 'gh-handover-role-input',
      value: rec.roleOwnerDesc || '',
      onchange: (ev) => { updateIsolatedDeployRecord(d, { roleOwnerDesc: ev.target.value }); rerenderKeepScroll(); },
    });
    const backupLocIn = h('input', {
      type: 'text',
      class: 'f-input',
      id: 'gh-handover-backup-loc-input',
      value: rec.backupLocationDesc || '',
      placeholder: '예: 학과 Google 공유 드라이브 > 2027 학술대회 > 00_내부원본_비공개 (비밀번호·토큰 기재 금지)',
      onchange: (ev) => {
        const val = String(ev.target.value || '');
        if (/sk-[A-Za-z0-9_-]{10,}|ghp_[A-Za-z0-9]{15,}|AIzaSy/i.test(val)) {
          toast('보안 차단: 인수인계 카드에는 API 키나 GitHub 토큰을 적을 수 없습니다!', 'bad');
          ev.target.value = rec.backupLocationDesc || '';
          return;
        }
        updateIsolatedDeployRecord(d, { backupLocationDesc: val });
        rerenderKeepScroll();
      },
    });

    const handoverText = [
      `[학술행사 홈페이지 운영 인수인계 카드]`,
      `1. 행사명: ${String((d.title && (d.title.ko || d.title.en)) || d.slug || '미입력').replace(/\s+/g, ' ').trim()}`,
      `2. 참가자용 공개 주소: ${shareablePublicUrl || expectedPubUrl}`,
      `3. GitHub 관리 저장소 주소: ${rec.adminUrl || `https://github.com/${activeOwner}/${activeRepo}`}`,
      `4. 저장소 소유 조직(Owner): ${activeOwner}`,
      `5. 담당 역할: ${rec.roleOwnerDesc || '학회 행정·홍보 담당'}`,
      `6. 배포 브랜치 및 폴더: ${activeBranch} / ${activeFolder}`,
      `7. 마지막 확인 배포 버전 및 시각: ${rec.lastVerifiedVersion || currentBuildVersion || '미확인'} (${rec.lastVerifiedAt || '시각 미기록'})`,
      `8. 비공개 내부 원본 백업 위치: ${rec.backupLocationDesc || '기관 공유 드라이브 내부원본 폴더'}`,
      ``,
      `[보안 원칙] 비밀번호·API 키·개인 토큰은 절대 인계 문서에 적거나 전달하지 않습니다.`,
      `후임 담당자는 본인 업무용 Google 계정과 본인 GitHub 계정으로 조직(${activeOwner}) 저장소 권한 및 공유 드라이브 권한을 부여받고, AI 이미지 생성이 필요하면 본인 스누챗 계정에서 새 키를 연결해 사용합니다.`,
    ].join('\n');

    root.appendChild(h('div', { class: 'box', id: 'gh-retire-handover-box' }, [
      h('h3', { text: '행사 종료 후 운영 방식 3가지 구분 및 홈페이지 게시 중단(Unpublish site)' }),
      h('div', { class: 'grid2', style: 'margin-bottom:12px' }, [
        h('div', { class: 'note', style: 'margin:0' }, [
          h('b', { text: '① 자료 보존 / ② 신청 종료 및 발표자료 공개 (권장)' }),
          h('p', { style: 'margin:4px 0 0', text: '학술 기록 보존을 위해 홈페이지는 유지하되, 등록 상태(registration.status)만 "마감(closed)"으로 바꾸고 초록집·발표 슬라이드 PDF를 올려 아카이브로 전환합니다.' }),
        ]),
        h('div', { class: 'note', style: 'margin:0' }, [
          h('b', { text: '③ 홈페이지 게시 중단 (Unpublish site — 저장소 삭제와 다름)' }),
          h('p', {
            style: 'margin:4px 0 0',
            text: '저장소 파일과 이력은 지우지 않고 인터넷 웹 게시만 내리려면: GitHub 저장소 [Settings → Pages] 상단 "Your site is live at ..." 오른쪽의 [⋯] 메뉴 → [Unpublish site(사이트 게시 중단)]를 누릅니다. (주의: 저장소 삭제와 다르며, 이후 같은 배포 브랜치에 새 커밋을 푸시하면 다시 자동 게시될 수 있습니다.)',
          }),
          parsedRepo.ok ? h('a', {
            class: 'mini',
            style: 'display:inline-block;margin-top:6px',
            href: parsedRepo.pagesSettingsUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: 'Settings → Pages (Unpublish site 위치) 열기 ↗',
          }) : null,
        ]),
      ]),

      h('h3', { style: 'margin-top:16px', text: '후임 담당자 인수인계 카드 (비밀번호·API 키·토큰 저장 금지)' }),
      h('div', { class: 'grid2' }, [
        h('label', { class: 'f-label' }, ['담당 역할 설명', roleIn]),
        h('label', { class: 'f-label' }, ['비공개 내부 백업 보관 위치 (공유 드라이브 경로 등)', backupLocIn]),
      ]),
      h('pre', { class: 'gh-handover-preview', id: 'gh-handover-card-preview', text: handoverText }),
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn',
          id: 'btn-gh-copy-handover-card',
          text: '인수인계 카드 복사',
          onclick: async () => {
            await navigator.clipboard.writeText(handoverText);
            toast('비밀번호·토큰이 제외된 인수인계 카드를 복사했습니다.');
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          text: '내부 인수인계 패키지(ZIP) 함께 받기',
          onclick: downloadHandover,
        }),
      ]),
    ]));
  }

  return root;
}
