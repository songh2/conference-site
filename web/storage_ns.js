// 설치 프로필(profile_id) 및 포크별 브라우저 저장소(localStorage / IndexedDB) 격리·포트 변경 복원·도구 저장소 보호 모듈 (§2A-5)
// - 동일 PC의 동일 127.0.0.1:8765 주소에서 원본과 포크(또는 서로 다른 작업 폴더)를 번갈아 실행해도
//   초안·프로젝트 보관함·내 사진 갤러리·조직 준비 상태·GitHub 배포 대상이 절대 섞이거나 덮어써지지 않는다.
// - 정적 공개 웹(GitHub Pages)에서는 기존 키 이름('default')을 그대로 유지해 기존 사용자의 브라우저 초안을 100% 보존한다.
// - 레거시 비격리 초안이 감지되면 원본을 절대 지우지 않고 사용자 확인을 거쳐 현재 프로필로 1회만 복사할 수 있게 한다.

export const studioProfileState = {
  initialized: false,
  isLocalServer: false,
  profileId: 'default',
  installSlot: '',
  osFamily: 'web',
  port: 0,
  portChangedFromDefault: false,
  restoredFromVaultOnPortChange: false,
  isForkOrRenamed: false,
  primaryToolRepo: '',
  protectedRepos: ['songh2/conference-site'],
};

let initPromise = null;

export function applyInstanceOrSessionMeta(meta) {
  if (!meta || typeof meta !== 'object') return studioProfileState;
  if (meta.app === 'conference-site-studio' && meta.profile_id) {
    studioProfileState.isLocalServer = true;
    studioProfileState.profileId = String(meta.profile_id).trim() || 'default';
    studioProfileState.installSlot = String(meta.install_slot || '');
    studioProfileState.osFamily = String(meta.os_family || studioProfileState.osFamily || 'local');
    studioProfileState.port = Number(meta.port || 0);
    studioProfileState.portChangedFromDefault = Boolean(meta.port_changed_from_default);
  }
  if (meta.tool_repo && typeof meta.tool_repo === 'object') {
    const tr = meta.tool_repo;
    studioProfileState.isForkOrRenamed = Boolean(tr.is_fork_or_renamed);
    studioProfileState.primaryToolRepo = String(tr.primary_tool_repo || '');
    const merged = new Set(['songh2/conference-site']);
    for (const r of (tr.protected_repos || [])) {
      if (r) merged.add(String(r).trim().toLowerCase());
    }
    studioProfileState.protectedRepos = Array.from(merged);
  }
  studioProfileState.initialized = true;
  return studioProfileState;
}

export async function ensureStudioProfileInitialized() {
  if (studioProfileState.initialized) return studioProfileState;
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      if (typeof fetch === 'function') {
        const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const tid = ctl ? setTimeout(() => ctl.abort(), 550) : null;
        const r = await fetch('/api/instance', {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: ctl ? ctl.signal : undefined,
        });
        if (tid) clearTimeout(tid);
        if (r && r.ok) {
          const j = await r.json();
          if (j && j.ok && j.app === 'conference-site-studio') {
            applyInstanceOrSessionMeta(j);
            return studioProfileState;
          }
        }
      }
    } catch (e) {
      // 정적 GitHub Pages 또는 오프라인 파일 모드 -> 'default' 네임스페이스 유지
    }
    studioProfileState.initialized = true;
    return studioProfileState;
  })();
  return initPromise;
}

export function getActiveProfileId() {
  return studioProfileState.profileId || 'default';
}

export function scopedLsKey(baseKey) {
  const pid = getActiveProfileId();
  if (!pid || pid === 'default') return baseKey;
  return `${baseKey}::${pid}`;
}

export function scopedDbName(baseDbName) {
  const pid = getActiveProfileId();
  if (!pid || pid === 'default') return baseDbName;
  return `${baseDbName}__${pid}`;
}

export function isProtectedToolRepository(owner, repo) {
  const slug = `${String(owner || '').trim().toLowerCase()}/${String(repo || '').trim().toLowerCase()}`;
  return studioProfileState.protectedRepos.includes(slug);
}

const LEGACY_MIGRATION_DECISION_PREFIX = 'conf-builder:legacy-draft-decision';

export function inspectUnscopedLegacyDraftForCurrentProfile() {
  const pid = getActiveProfileId();
  if (!pid || pid === 'default' || typeof localStorage === 'undefined') {
    return { available: false };
  }
  try {
    const decision = localStorage.getItem(`${LEGACY_MIGRATION_DECISION_PREFIX}::${pid}`);
    if (decision === 'imported' || decision === 'dismissed') {
      return { available: false, decision };
    }
    // 이미 현재 프로필에 작업 중인 초안이 있으면 덮어쓰기 방지를 위해 제안하지 않음
    const curScopedRaw = localStorage.getItem(scopedLsKey('conf-builder:draft'));
    if (curScopedRaw) {
      const curParsed = JSON.parse(curScopedRaw);
      const d = curParsed && curParsed.data;
      const t = d && d.title && (d.title.ko || d.title.en || '');
      if (t || (d && d.slug)) return { available: false };
    }
    const rawLegacy = localStorage.getItem('conf-builder:draft');
    if (!rawLegacy) return { available: false };
    const parsed = JSON.parse(rawLegacy);
    const data = parsed && parsed.data;
    if (!data || typeof data !== 'object') return { available: false };
    const titleKo = String((data.title && (data.title.ko || data.title.en)) || data.slug || '').split('\n')[0].trim();
    if (!titleKo) return { available: false };
    return {
      available: true,
      titleKo,
      slug: String(data.slug || ''),
      savedAt: String(parsed.savedAt || ''),
      data,
    };
  } catch (e) {
    return { available: false };
  }
}

export function markLegacyDraftDecision(decision) {
  const pid = getActiveProfileId();
  if (!pid || pid === 'default' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${LEGACY_MIGRATION_DECISION_PREFIX}::${pid}`, decision);
  } catch (e) { /* ignore */ }
}
