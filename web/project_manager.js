// 홈페이지 관리 — 바뀐 부분만 고치는 4단계 & 프로필 격리 프로젝트 보관함 (§2A-5, §6, §7)
// - 관리 1. 홈페이지 열기 (최근 행사 / 수정용 백업 / JSON·공개 ZIP·GitHub ZIP / 공개 주소 — 임시 검증 후 원자 전환, 전임자 키 미승계)
// - 관리 2. 수정할 곳 선택 (장소·일시, 프로그램·연사, 신청·마감, 공지·자료, 사진·디자인, 담당자 정보 + '그 밖의 관리')
// - 관리 3. 변경점 확인 (값 변경 + 파일 추가·교체·삭제 후보 diff, 되돌리기, 수정본 저장, 다른 행사로 복제)
// - 관리 4. 저장 또는 다시 게시 ('수정본 저장' vs '같은 주소에 다시 게시' → 운영 재게시 경로로 직행해 저장소 생성·Pages 설정 생략)
// - 포트 변경 시 로컬 프로필 볼트(/api/profile-vault/projects)에서 비비밀 초안을 자동 복원해 자료가 삭제된 것처럼 오인되지 않게 한다.

import { h } from './form.js';
import * as E from './engine.js';
import { sha256Hex } from './gallery_store.js';
import { readinessUiState } from './readiness_panel.js';
import { scopedDbName, scopedLsKey, studioProfileState } from './storage_ns.js';
import {
  getIsolatedDeployRecord,
  updateIsolatedDeployRecord,
  clearDeployRecordForEvent,
  resolveEffectiveDeployState,
  computeRemovedGithubFilesJS,
  DEPLOY_VERIFY_STATES,
  parseGithubRepoUrl,
} from './github_ops.js';

export const PROJECTS_DB_NAME = 'conf_studio_projects_v1';
const PROJECTS_DB_VER = 1;
const STORE_PROJECTS = 'projects';
const STORE_PROJECT_ASSETS = 'project_assets';
const ACTIVE_PROJECT_META_KEY = 'conf-builder:active-project-v1';
const HTTPS = 'https' + '://';

export const MANAGE_4_STEPS = [
  { id: 'manage-1', step: 1, icon: '1', title: '홈페이지 열기', sub: '최근 행사 · 백업 ZIP · 공개 주소' },
  { id: 'manage-2', step: 2, icon: '2', title: '수정할 곳 선택', sub: '장소·일정·신청·공지·사진·담당자' },
  { id: 'manage-3', step: 3, icon: '3', title: '변경점 확인', sub: '달라진 값·파일 비교 · 되돌리기·복제' },
  { id: 'manage-4', step: 4, icon: '4', title: '저장 또는 다시 게시', sub: '수정본 저장 · 같은 주소 재게시' },
];

export const MANAGE_6_SECTIONS = [
  ['venue', '장소·일시', '강의실 호수(301호→302호), 날짜, 기관명, 오시는 길 수정', '#venue'],
  ['schedule', '프로그램·연사', '시간표 시각, 연사, 강연 제목·초록, 발표자료 수정', '#program'],
  ['registration', '신청·마감', '접수 상태, 마감일, Google Forms·신청 링크 변경', '#registration'],
  ['notices', '공지·자료', '장소 변경 등 상단 공지사항 및 내려받기 자료 추가', '#home'],
  ['design', '사진·디자인', '기존 대표 사진 유지·교체 또는 전체 디자인·배색 변경', '#home'],
  ['contact', '담당자 정보', '문의처 이메일·전화번호, 주최 기관, 위원회 수정', '#home'],
];

export const projectUiState = {
  entryTrack: 'new',
  editHubActive: false,
  manageStep: 1,                  // 1..4 (관리 1 ~ 관리 4)
  editSection: 'venue',           // 'venue' | 'schedule' | 'registration' | 'notices' | 'design' | 'contact' | 'other'
  comparingBeforeEdit: false,
  editBaselineData: null,
  editBaselineAssets: [],         // [{ path, sha256 }]
  editBaselineSavedLocally: false,
  lastImportNotice: null,
  pendingMultiZip: null,
  lastSaveError: '',
  recentProjectsCache: [],
  migratedOnce: false,
  vaultRestoreCheckedOnce: false,
};

function cloneJson(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function tl(o) {
  return (o && typeof o === 'object') ? (o.ko || o.en || '') : String(o || '');
}

// 인수인계·불러오기 시 혹시 섞여 있을 수 있는 비밀키·세션·유료 승인 흔적을 원천 제거한다 (§2A-5 #5)
function stripAnyAccidentalSecretsOnImport(dataObj) {
  if (!dataObj || typeof dataObj !== 'object') return dataObj;
  const FORBIDDEN_KEYS = new Set([
    'api_key', 'apiKey', 'factchat_api_key', 'gemini_api_key', 'openai_api_key',
    'session_token', 'sessionToken', 'paid_approved', '_factchat_session', '_api_key',
  ]);
  const walk = (node) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
    } else if (node && typeof node === 'object') {
      for (const k of Object.keys(node)) {
        if (FORBIDDEN_KEYS.has(k)) {
          delete node[k];
        } else {
          walk(node[k]);
        }
      }
    }
  };
  walk(dataObj);
  return dataObj;
}

export function mintProjectId() {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 10);
  return `prj_${ts}_${rnd}`;
}

export function ensureProjectId(data) {
  if (!data || typeof data !== 'object') return mintProjectId();
  if (!data._project_id || typeof data._project_id !== 'string' || !data._project_id.startsWith('prj_')) {
    data._project_id = mintProjectId();
  }
  return data._project_id;
}

function openProjectsDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('이 브라우저에서는 IndexedDB 로컬 저장소를 사용할 수 없습니다.'));
      return;
    }
    const req = indexedDB.open(scopedDbName(PROJECTS_DB_NAME), PROJECTS_DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'projectId' });
      }
      if (!db.objectStoreNames.contains(STORE_PROJECT_ASSETS)) {
        const st = db.createObjectStore(STORE_PROJECT_ASSETS, { keyPath: 'key' });
        st.createIndex('byProject', 'projectId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('프로젝트 보관함 DB 열기 실패'));
  });
}

export function collectReferencedAssetPaths(data) {
  const refs = new Set();
  const walk = (o, keyName = '') => {
    if (keyName === 'photo_rights' || keyName === '_asset_rights' || keyName === '_todo') return;
    if (typeof o === 'string') {
      const s = o.trim();
      if (s.startsWith('assets/') && !s.split('/').includes('..') && s !== 'assets/conference.ics') {
        refs.add(s);
      }
    } else if (Array.isArray(o)) {
      o.forEach((item) => walk(item, keyName));
    } else if (o && typeof o === 'object') {
      for (const [k, v] of Object.entries(o)) walk(v, k);
    }
  };
  walk(data);
  return Array.from(refs).sort();
}

export function detectMissingReferencedAssets(data, assetMapOrPaths) {
  const have = assetMapOrPaths instanceof Map
    ? new Set(assetMapOrPaths.keys())
    : new Set(Array.isArray(assetMapOrPaths) ? assetMapOrPaths : []);
  return collectReferencedAssetPaths(data).filter((p) => !have.has(p));
}

function buildThumbDataUrlFromAssets(data, assetsEntries) {
  const heroPath = String((data && data.hero && data.hero.image) || '').trim();
  if (!heroPath) return '';
  const hit = (assetsEntries || []).find((a) => a.path === heroPath);
  if (!hit || !hit.bytes || hit.bytes.length > 900 * 1024) return '';
  const ext = heroPath.split('.').pop().toLowerCase();
  const mime = hit.type || ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' }[ext] || 'image/png');
  let bin = '';
  const u8 = hit.bytes;
  for (let i = 0; i < u8.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  }
  return `data:${mime};base64,${btoa(bin)}`;
}

// §7 통합 프로젝트 생애주기 상태: '작성 중 → 게시 파일 준비 → 배포 확인 중 → 공개 확인' / 이후 변경 시 '수정본 저장됨 · 재게시 필요'
// 공개본이 없는 행사에는 절대 '재게시'를 표시하지 않으며, ZIP 다운로드를 공개 완료로 처리하지 않는다!
export function summarizeDeployBadgeForProject(data, currentBuildVersion = '', locallyModifiedFlag = false) {
  try {
    const { rec } = getIsolatedDeployRecord(data);
    const eff = resolveEffectiveDeployState(rec, currentBuildVersion);
    const hasPublishedOnce = Boolean(rec && (rec.lastVerifiedVersion || rec.confirmedPublicUrl));
    const hasTargetRepo = Boolean(rec && (rec.owner || rec.adminUrl));

    if (hasPublishedOnce && (eff === 'redeploy_needed' || locallyModifiedFlag)) {
      return {
        code: 'modified_republish_needed',
        label: '수정본 저장됨 · 재게시 필요',
        cls: 'warn',
        nextActionLabel: '같은 주소에 다시 게시',
        nextActionArea: 'ops-republish',
        publicUrl: rec.confirmedPublicUrl || rec.expectedPublicUrl || '',
        adminUrl: rec.adminUrl || '',
        hasPublishedOnce: true,
      };
    }
    if (hasPublishedOnce && ['latest_version_verified', 'user_inspection_done'].includes(eff)) {
      return {
        code: 'published_verified',
        label: '공개 확인',
        cls: 'ok',
        nextActionLabel: '기존 내용 고치기',
        nextActionArea: 'manage',
        publicUrl: rec.confirmedPublicUrl || '',
        adminUrl: rec.adminUrl || '',
        hasPublishedOnce: true,
      };
    }
    if (rec && ['upload_user_confirmed', 'deploy_waiting', 'live_reachable', 'unverifiable'].includes(eff)) {
      return {
        code: 'deploy_checking',
        label: '배포 확인 중',
        cls: 'warn',
        nextActionLabel: '실제 공개 확인하기',
        nextActionArea: 'ops-check',
        publicUrl: rec.confirmedPublicUrl || rec.expectedPublicUrl || '',
        adminUrl: rec.adminUrl || '',
        hasPublishedOnce,
      };
    }
    if (rec && rec.lastExportedZipVersion) {
      return {
        code: 'zip_ready',
        label: '게시 파일 준비 (미공개)',
        cls: 'warn',
        nextActionLabel: 'GitHub에 공개하기',
        nextActionArea: 'ops-first',
        publicUrl: (data && data.site_url) || '',
        adminUrl: hasTargetRepo ? rec.adminUrl : '',
        hasPublishedOnce: false,
      };
    }
  } catch (e) { /* ignore */ }
  return {
    code: 'drafting',
    label: locallyModifiedFlag ? '수정본 저장됨 (미게시)' : '작성 중',
    cls: 'muted',
    nextActionLabel: '제작 이어하기',
    nextActionArea: 'create',
    publicUrl: (data && data.site_url) || '',
    adminUrl: '',
    hasPublishedOnce: false,
  };
}

async function mirrorProjectsToLocalServerProfileVault(rows) {
  if (!readinessUiState.serverConnected || !readinessUiState.sessionToken) return;
  try {
    const compact = (rows || []).slice(0, 12).map((r) => ({
      projectId: r.projectId,
      titleKo: r.titleKo,
      slug: r.slug,
      datesText: r.datesText,
      venueText: r.venueText,
      savedAt: r.savedAt,
      deployLabel: r.deployLabel,
      deployClass: r.deployClass,
      publicUrl: r.publicUrl,
      adminUrl: r.adminUrl,
      data: stripAnyAccidentalSecretsOnImport(cloneJson(r.data)),
    }));
    await fetch('/api/profile-vault/projects', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Studio-Session': readinessUiState.sessionToken,
      },
      body: JSON.stringify({ projects: compact }),
    });
  } catch (e) { /* 보조 미러링 실패 시에도 브라우저 저장본 유지 */ }
}

export async function saveProjectToVault(data, assetsSnapshot = null, opts = {}) {
  if (typeof window !== 'undefined' && window.__CONF_TEST_FORCE_SAVE_FAIL === true) {
    const err = new Error('브라우저 저장 공간이 부족하거나 비공개 창 제한으로 로컬 저장이 차단되었습니다.');
    projectUiState.lastSaveError = err.message;
    throw err;
  }
  if (!data || typeof data !== 'object' || data._virtual_sample) return null;

  const pid = ensureProjectId(data);
  const snapAssets = assetsSnapshot || E.snapshotCurrentAssets();
  const cleanCopy = stripAnyAccidentalSecretsOnImport(cloneJson(data));
  delete cleanCopy._virtual_sample;
  const nowIso = opts.savedAt || new Date().toISOString();
  const titleKo = (tl(cleanCopy.title) || '').split('\n')[0].trim();
  const slug = String(cleanCopy.slug || '').trim();
  const isBlank = !titleKo && !slug && !(cleanCopy.speakers && cleanCopy.speakers.length) && !(cleanCopy.program && cleanCopy.program.length);
  if (isBlank && !opts.forceEvenIfBlank) return null;

  const dep = summarizeDeployBadgeForProject(cleanCopy, '', Boolean(opts.locallyModified));
  const record = {
    projectId: pid,
    titleKo: titleKo || slug || '제목 미입력 행사',
    slug: slug || '',
    datesText: (cleanCopy.dates && (tl(cleanCopy.dates.display) || [cleanCopy.dates.start, cleanCopy.dates.end].filter(Boolean).join(' ~ '))) || '',
    venueText: [tl(cleanCopy.venue && cleanCopy.venue.name), tl(cleanCopy.venue && cleanCopy.venue.room)].filter(Boolean).join(' · '),
    savedAt: nowIso,
    thumbDataUrl: buildThumbDataUrlFromAssets(cleanCopy, snapAssets),
    deployLabel: dep.label,
    deployClass: dep.cls,
    nextActionLabel: dep.nextActionLabel,
    nextActionArea: dep.nextActionArea,
    hasPublishedOnce: dep.hasPublishedOnce,
    publicUrl: dep.publicUrl,
    adminUrl: dep.adminUrl,
    assetCount: snapAssets.length,
    locallyModified: Boolean(opts.locallyModified),
    data: cleanCopy,
  };

  const assetRows = [];
  for (const a of snapAssets) {
    const sha = await sha256Hex(a.bytes);
    assetRows.push({
      key: `${pid}::${a.path}`,
      projectId: pid,
      path: a.path,
      bytes: new Uint8Array(a.bytes),
      type: a.type || '',
      name: a.name || a.path.split('/').pop(),
      sha256: sha,
    });
  }

  const db = await openProjectsDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_PROJECT_ASSETS], 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(record);
    const astStore = tx.objectStore(STORE_PROJECT_ASSETS);
    const idx = astStore.index('byProject');
    const curReq = idx.openKeyCursor(IDBKeyRange.only(pid));
    curReq.onsuccess = () => {
      const cursor = curReq.result;
      if (cursor) {
        astStore.delete(cursor.primaryKey);
        cursor.continue();
      } else {
        for (const row of assetRows) astStore.put(row);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB 프로젝트 저장 실패'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB 저장 트랜잭션 중단(용량 초과 가능)'));
  });
  db.close();

  try {
    localStorage.setItem(scopedLsKey(ACTIVE_PROJECT_META_KEY), JSON.stringify({ projectId: pid, savedAt: nowIso }));
  } catch (storageErr) {
    projectUiState.lastSaveError = '브라우저 localStorage 저장 공간이 가득 찼습니다.';
    throw storageErr;
  }

  projectUiState.lastSaveError = '';
  await refreshRecentProjectsList({ syncMirror: true });
  return record;
}


function computeLifecycleBadgeKo(d) {
  if (!d || typeof d !== 'object') return '행사 준비 단계';
  const lc = (d.lifecycle && typeof d.lifecycle === 'object') ? d.lifecycle : {};
  const map = {
    preparing: '행사 준비 단계',
    registration_open: '접수 단계',
    upcoming: '행사 임박 단계',
    live_today: '행사 당일',
    post_event: '행사 종료 후',
  };
  if (lc.mode === 'manual' && map[lc.stage]) return map[lc.stage];
  const todayIso = new Date().toISOString().slice(0, 10);
  const st = (d.dates && d.dates.start) || '';
  const ed = (d.dates && d.dates.end) || st;
  const reg = d.registration || {};
  const hasReg = Boolean(reg.form_url || reg.endpoint);
  if (ed && todayIso > ed) return '행사 종료 후';
  if (st && ed && st <= todayIso && todayIso <= ed) return '행사 당일';
  if ((reg.status === 'open' || reg.status === 'extended' || (reg.status !== 'closed' && hasReg)) && (!reg.deadline || todayIso <= reg.deadline)) return '접수 단계';
  if (st && st > todayIso) return '행사 임박 단계';
  return '행사 준비 단계';
}

export async function refreshRecentProjectsList(opts = {}) {
  try {
    const db = await openProjectsDb();
    let rows = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    // 포트 충돌로 새 포트에서 열렸을 때 비공개 프로필 볼트(/api/profile-vault/projects)에서 원고 복원 (§2A-5 #3)
    if (rows.length === 0 && !projectUiState.vaultRestoreCheckedOnce && readinessUiState.serverConnected && readinessUiState.sessionToken) {
      projectUiState.vaultRestoreCheckedOnce = true;
      try {
        const vr = await fetch('/api/profile-vault/projects', {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { 'X-Studio-Session': readinessUiState.sessionToken },
        });
        if (vr.ok) {
          const vj = await vr.json();
          if (vj && vj.ok && Array.isArray(vj.projects) && vj.projects.length > 0) {
            const db2 = await openProjectsDb();
            await new Promise((res2) => {
              const tx2 = db2.transaction(STORE_PROJECTS, 'readwrite');
              for (const p of vj.projects) {
                if (p && p.projectId && p.data) tx2.objectStore(STORE_PROJECTS).put(p);
              }
              tx2.oncomplete = () => res2();
              tx2.onerror = () => res2();
            });
            db2.close();
            rows = vj.projects;
            studioProfileState.restoredFromVaultOnPortChange = true;
          }
        }
      } catch (e) { /* ignore */ }
    }

    rows.sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    if (opts.syncMirror && rows.length > 0) {
      mirrorProjectsToLocalServerProfileVault(rows);
    }

    projectUiState.recentProjectsCache = rows.map((r) => {
      const dep = summarizeDeployBadgeForProject(r.data, '', Boolean(r.locallyModified));
      return {
        projectId: r.projectId,
        titleKo: r.titleKo,
        slug: r.slug,
        datesText: r.datesText,
        venueText: r.venueText,
        savedAt: r.savedAt,
        thumbDataUrl: r.thumbDataUrl || '',
        deployCode: dep.code,
        deployLabel: dep.label,
        deployClass: dep.cls,
        nextActionLabel: dep.nextActionLabel,
        nextActionArea: dep.nextActionArea,
        hasPublishedOnce: dep.hasPublishedOnce,
        publicUrl: dep.publicUrl,
        adminUrl: dep.adminUrl,
        assetCount: r.assetCount || 0,
        lifecycleLabel: computeLifecycleBadgeKo(r.data),
      };
    });
  } catch (e) {
    projectUiState.recentProjectsCache = [];
  }
  return projectUiState.recentProjectsCache;
}

export async function loadProjectWithAssetsFromVault(projectId) {
  const db = await openProjectsDb();
  const result = await new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_PROJECTS, STORE_PROJECT_ASSETS], 'readonly');
    let proj = null;
    const assets = [];
    const pReq = tx.objectStore(STORE_PROJECTS).get(projectId);
    pReq.onsuccess = () => { proj = pReq.result || null; };
    const idx = tx.objectStore(STORE_PROJECT_ASSETS).index('byProject');
    const aReq = idx.openCursor(IDBKeyRange.only(projectId));
    aReq.onsuccess = () => {
      const c = aReq.result;
      if (c) {
        assets.push({
          path: c.value.path,
          bytes: new Uint8Array(c.value.bytes),
          type: c.value.type || '',
          name: c.value.name || c.value.path.split('/').pop(),
          sha256: c.value.sha256 || '',
        });
        c.continue();
      }
    };
    tx.oncomplete = () => resolve({ proj, assets });
    tx.onerror = () => reject(tx.error || new Error('프로젝트 읽기 실패'));
  });
  db.close();
  if (!result.proj || !result.proj.data) {
    throw new Error('선택한 최근 작업을 저장소에서 찾지 못했습니다.');
  }
  return result;
}

export async function migrateSingleDraftOnBoot(currentData, savedAtIso) {
  if (projectUiState.migratedOnce) return;
  projectUiState.migratedOnce = true;
  await refreshRecentProjectsList();
  if (!currentData || typeof currentData !== 'object') return;
  const titleKo = (tl(currentData.title) || '').trim();
  const slug = String(currentData.slug || '').trim();
  const hasContent = Boolean(titleKo || slug || (currentData.speakers && currentData.speakers.length) || (currentData.program && currentData.program.length));
  if (!hasContent) return;
  ensureProjectId(currentData);
  const exists = projectUiState.recentProjectsCache.some((p) => p.projectId === currentData._project_id);
  if (!exists) {
    try {
      await saveProjectToVault(currentData, E.snapshotCurrentAssets(), { savedAt: savedAtIso || new Date().toISOString() });
    } catch (e) { /* keep memory draft alive */ }
  }
}

export function computeManuscriptDiffSummary(beforeData, afterData) {
  if (!beforeData || !afterData) return [];
  const diffs = [];
  const bTitle = tl(beforeData.title).trim();
  const aTitle = tl(afterData.title).trim();
  if (bTitle !== aTitle) diffs.push(`행사명 (${bTitle || '비어 있음'} → ${aTitle || '비어 있음'})`);

  const bDates = JSON.stringify(beforeData.dates || {});
  const aDates = JSON.stringify(afterData.dates || {});
  if (bDates !== aDates) {
    diffs.push(`행사 일시 (${(beforeData.dates && beforeData.dates.start) || '미정'} → ${(afterData.dates && afterData.dates.start) || '미정'})`);
  }

  const bVenueName = tl(beforeData.venue && beforeData.venue.name).trim();
  const aVenueName = tl(afterData.venue && afterData.venue.name).trim();
  const bRoom = tl(beforeData.venue && beforeData.venue.room).trim();
  const aRoom = tl(afterData.venue && afterData.venue.room).trim();
  if (bVenueName !== aVenueName || bRoom !== aRoom) {
    diffs.push(`장소·호실 (${[bVenueName, bRoom].filter(Boolean).join(' ') || '미정'} → ${[aVenueName, aRoom].filter(Boolean).join(' ') || '미정'})`);
  }
  if (JSON.stringify((beforeData.venue && beforeData.venue.routes) || []) !== JSON.stringify((afterData.venue && afterData.venue.routes) || [])) {
    diffs.push('오시는 길 안내');
  }
  if (JSON.stringify(beforeData.speakers || []) !== JSON.stringify(afterData.speakers || [])) {
    diffs.push(`연사·초록 (${(beforeData.speakers || []).length}명 → ${(afterData.speakers || []).length}명)`);
  }
  if (JSON.stringify(beforeData.program || []) !== JSON.stringify(afterData.program || [])) {
    diffs.push('날짜별 시간표');
  }
  if (JSON.stringify(beforeData.registration || {}) !== JSON.stringify(afterData.registration || {})) {
    diffs.push('참가 신청·마감 설정');
  }
  if (JSON.stringify(beforeData.notices || []) !== JSON.stringify(afterData.notices || [])) {
    diffs.push(`공지사항 (${(beforeData.notices || []).length}건 → ${(afterData.notices || []).length}건)`);
  }
  if (JSON.stringify(beforeData.downloads || []) !== JSON.stringify(afterData.downloads || [])) {
    diffs.push(`내려받기 자료 (${(beforeData.downloads || []).length}건 → ${(afterData.downloads || []).length}건)`);
  }
  if (JSON.stringify([beforeData.contact || [], beforeData.committees || [], beforeData.host || '']) !== JSON.stringify([afterData.contact || [], afterData.committees || [], afterData.host || ''])) {
    diffs.push('담당자·문의처·주최 정보');
  }
  const bHero = (beforeData.hero && beforeData.hero.image) || '';
  const aHero = (afterData.hero && afterData.hero.image) || '';
  const bStyle = JSON.stringify([beforeData.web_style, beforeData.editorial_design, beforeData.theme]);
  const aStyle = JSON.stringify([afterData.web_style, afterData.editorial_design, afterData.theme]);
  if (bHero !== aHero || bStyle !== aStyle) {
    diffs.push('대표 사진·디자인');
  }
  return diffs;
}

export async function snapshotAssetDigests(assetsArr) {
  const out = [];
  for (const a of (assetsArr || [])) {
    const sha = a.sha256 || await sha256Hex(a.bytes);
    out.push({ path: a.path, sha256: sha });
  }
  return out;
}

export async function executeAtomicProjectSwitch(hooks, loaderFn) {
  const { getCurrentData, applyLoadedProject, toast, onEnterManageStep } = hooks;
  const prevDataSnapshot = cloneJson(getCurrentData());
  const prevAssetsSnapshot = E.snapshotCurrentAssets();

  try {
    const loaded = await loaderFn();
    if (!loaded || loaded.cancelled || loaded.pendingMultiChoice) return loaded;

    const nextData = stripAnyAccidentalSecretsOnImport(cloneJson(loaded.data));
    delete nextData._virtual_sample;
    if (loaded.forceNewProjectId || !nextData._project_id) {
      nextData._project_id = mintProjectId();
    } else {
      ensureProjectId(nextData);
    }
    const nextAssets = Array.isArray(loaded.assets) ? loaded.assets : [];

    await saveProjectToVault(nextData, nextAssets, { forceEvenIfBlank: true });
    await E.replaceAllAssetsAtomically(nextAssets);
    if (loaded.usedBridgeStage) {
      try { await E.callJson('commit_staged_zip'); } catch (e) { /* stage already in E.assets */ }
    }

    projectUiState.editBaselineData = cloneJson(nextData);
    projectUiState.editBaselineAssets = await snapshotAssetDigests(nextAssets);
    projectUiState.comparingBeforeEdit = false;
    projectUiState.editBaselineSavedLocally = false;
    projectUiState.entryTrack = 'edit';
    projectUiState.editHubActive = true;
    projectUiState.manageStep = 2;
    projectUiState.editSection = 'venue';
    projectUiState.pendingMultiZip = null;

    const missingAssets = detectMissingReferencedAssets(nextData, new Map(nextAssets.map((a) => [a.path, a])));
    const recheck = [...(loaded.recheckItems || [])];
    if (!loaded.isLocalRecent) {
      recheck.push('보안 격리 확인: 전임 담당자의 API 키·세션·유료 승인 상태는 승계되지 않으며 현재 PC의 설정만 사용합니다.');
    }

    projectUiState.lastImportNotice = {
      title: (tl(nextData.title) || nextData.slug || '불러온 행사').split('\n')[0],
      kindKo: loaded.kindKo || '기존 행사 원본',
      restoredItems: loaded.restoredItems || [],
      recheckItems: recheck,
      missingAssets,
      isClone: Boolean(loaded.isClone),
      needsRegUrlRecheck: Boolean(loaded.needsRegUrlRecheck),
    };

    applyLoadedProject(nextData, loaded.toastMsg || '기존 홈페이지를 열었습니다. 수정할 곳을 선택해 주세요.');
    if (typeof onEnterManageStep === 'function') onEnterManageStep(2);
    return { ok: true, projectId: nextData._project_id };
  } catch (err) {
    try { await E.callJson('discard_staged_zip'); } catch (e) { /* ignore */ }
    const curAssetsNow = E.snapshotCurrentAssets();
    const sameLen = curAssetsNow.length === prevAssetsSnapshot.length
      && curAssetsNow.every((a, i) => a.path === prevAssetsSnapshot[i].path && a.bytes.length === prevAssetsSnapshot[i].bytes.length);
    if (!sameLen) await E.replaceAllAssetsAtomically(prevAssetsSnapshot);
    if (JSON.stringify(getCurrentData()) !== JSON.stringify(prevDataSnapshot)) {
      applyLoadedProject(prevDataSnapshot, '', { silentRestore: true });
    }
    if (toast) toast('불러오지 못했습니다(원래 작업과 사진은 안전하게 보존됨): ' + (err.message || err), 'bad');
    return { ok: false, error: err.message || String(err) };
  }
}

export async function importProjectFromFileAtomically(file, hooks, chosenEntry = '') {
  const low = String(file.name || '').toLowerCase();
  if (!low.endsWith('.zip') && !low.endsWith('.json')) {
    hooks.toast('수정용 백업 ZIP(.zip) 또는 conference.json(.json) 파일을 선택해 주세요.', 'bad');
    return { ok: false, error: 'unsupported_ext' };
  }

  if (low.endsWith('.json')) {
    const rawText = await file.text();
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      hooks.toast('JSON 파일이 손상되었습니다(원래 작업은 그대로 유지됨): ' + e.message, 'bad');
      return { ok: false, error: 'invalid_json' };
    }
    if (parsed && parsed.kind === 'conf_gallery_settings_only') {
      hooks.toast('이 파일은 내 사진 갤러리 설정 백업입니다. [대표 이미지 → 사진 사용 → 내 사진 백업·복원]을 이용해 주세요.', 'bad');
      return { ok: false, error: 'gallery_settings_json' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !('title' in parsed || 'slug' in parsed)) {
      hooks.toast('유효한 학회 원고(conference.json) 형식이 아닙니다. 원래 작업은 보존됩니다.', 'bad');
      return { ok: false, error: 'not_conference_json' };
    }
    const isObfuscated = rawText.includes('"email_enc"') && !rawText.includes('@');
    return executeAtomicProjectSwitch(hooks, async () => {
      const missing = detectMissingReferencedAssets(parsed, []);
      const restored = ['행사 기본 정보', '연사·시간표 구조', '디자인 설정'];
      const recheck = [];
      if (isObfuscated) recheck.push('공개본 JSON이므로 평문 이메일·비공개 메모(_todo)·담당자용 시트 주소는 복구되지 않습니다(기존 암호화 이메일은 유지됨).');
      if (missing.length > 0) recheck.push(`JSON 파일에는 이미지·PDF 바이트가 없으므로 참조 파일(${missing.join(', ')})을 추가로 연결해 주세요.`);
      return {
        data: parsed,
        assets: [],
        kindKo: isObfuscated ? '공개본 conference.json' : '원본 conference.json',
        restoredItems: restored,
        recheckItems: recheck,
        toastMsg: `conference.json을 열었습니다.${missing.length ? ` (추가 연결 가능한 파일 ${missing.length}개)` : ''}`,
      };
    });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const tempPath = await E.writeTemp(file.name, bytes);
  let inspectRes;
  try {
    inspectRes = JSON.parse(await E.call('inspect_zip_for_import', tempPath, chosenEntry || ''));
  } catch (err) {
    try { await E.callJson('discard_staged_zip'); } catch (e) { /* ignore */ }
    hooks.toast('ZIP을 열지 못했습니다(원래 작업과 사진은 그대로 보존됨): ' + (err.message || err), 'bad');
    return { ok: false, error: err.message || String(err) };
  }

  if (!inspectRes.ok) {
    if (inspectRes.code === 'MULTIPLE_MANUSCRIPTS') {
      projectUiState.pendingMultiZip = {
        fileRef: file,
        fileName: file.name,
        tempPath,
        candidates: inspectRes.candidates || [],
      };
      hooks.rerender();
      hooks.toast(`ZIP 안에 행사 원고가 ${inspectRes.candidates.length}개 들어 있습니다. 열 행사를 선택해 주세요.`, 'warn');
      return { pendingMultiChoice: true };
    }
    try { await E.callJson('discard_staged_zip'); } catch (e) { /* ignore */ }
    hooks.toast(inspectRes.error || 'ZIP 파일을 확인해 주세요.', 'bad');
    return { ok: false, error: inspectRes.error || 'zip_check_failed' };
  }

  return executeAtomicProjectSwitch(hooks, async () => {
    const parsedData = JSON.parse(inspectRes.json);
    const stagedAssets = [];
    for (const item of (inspectRes.staged_assets || [])) {
      const b = await E.readStagedAssetBytes(item.path);
      const ext = item.path.split('.').pop().toLowerCase();
      const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'application/pdf', ics: 'text/calendar' }[ext] || '';
      stagedAssets.push({ path: item.path, bytes: b, type: mime, name: item.path.split('/').pop() });
    }
    if (parsedData.site_url) {
      const mGhIo = /^https:\/\/([A-Za-z0-9-]+)\.github\.io\/([A-Za-z0-9._-]+)\/?/i.exec(String(parsedData.site_url).trim());
      if (mGhIo) {
        const curRec = getIsolatedDeployRecord(parsedData).rec;
        if (!curRec.owner && !curRec.repo) {
          updateIsolatedDeployRecord(parsedData, {
            owner: mGhIo[1],
            repo: mGhIo[2],
            branch: 'main',
            adminUrl: `${HTTPS}github.com/${mGhIo[1]}/${mGhIo[2]}`,
            expectedPublicUrl: `${HTTPS}${mGhIo[1]}.github.io/${mGhIo[2]}/`,
            confirmedPublicUrl: parsedData.site_url,
            pagesConfiguredAt: '기존 공개본 복원',
          }, { owner: mGhIo[1], repo: mGhIo[2], branch: 'main' });
        }
      }
    }
    return {
      data: parsedData,
      assets: stagedAssets,
      usedBridgeStage: true,
      kindKo: inspectRes.zip_kind_ko,
      restoredItems: inspectRes.restored_items || [],
      recheckItems: inspectRes.recheck_items || [],
      toastMsg: `${inspectRes.zip_kind_ko}에서 행사와 파일 ${stagedAssets.length}개를 복원했습니다.`,
    };
  });
}

export async function importProjectFromPublicUrlAtomically(rawUrl, hooks) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    hooks.toast('공개된 행사 홈페이지 주소를 입력해 주세요.', 'bad');
    return { ok: false, error: 'empty_url' };
  }

  const repoTry = parseGithubRepoUrl(trimmed);
  if (repoTry.ok || /^https?:\/\/(?:www\.)?github\.com\//i.test(trimmed)) {
    const hintPub = repoTry.ok ? repoTry.expectedPublicUrl : `${HTTPS}조직이름.github.io/저장소명/`;
    hooks.toast(`GitHub 관리 주소(github.com) 대신 참가자용 공개 주소(예: ${hintPub})를 넣거나 [Code → Download ZIP]을 파일로 열어 주세요.`, 'bad');
    return { ok: false, code: 'ADMIN_REPO_URL_REJECTED', suggestedPublicUrl: repoTry.ok ? repoTry.expectedPublicUrl : '' };
  }

  let base;
  try {
    const withProto = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : HTTPS + trimmed;
    const u = new URL(withProto);
    const isLocalTest = ['localhost', '127.0.0.1', '[::1]', 'studio.localtest', 'pages.localtest'].includes(u.hostname);
    if (u.protocol !== 'https:' && !(isLocalTest && u.protocol === 'http:')) {
      throw new Error('참가자용 공개 홈페이지 주소는 https:// 로 시작해야 합니다.');
    }
    u.hash = '';
    u.search = '';
    if (!u.pathname.endsWith('/')) {
      const last = u.pathname.split('/').pop() || '';
      u.pathname = last.includes('.') ? u.pathname.slice(0, -last.length) : u.pathname + '/';
    }
    base = u;
  } catch (e) {
    hooks.toast('주소 형식을 확인해 주세요: ' + (e.message || e), 'bad');
    return { ok: false, error: 'bad_url' };
  }

  let fetchedData = null;
  let sourceKind = '';
  try {
    try {
      const rJson = await fetch(new URL('conference.json', base).href, { credentials: 'omit', cache: 'no-cache' });
      if (rJson.ok) {
        const cand = await rJson.json();
        if (cand && typeof cand === 'object' && ('title' in cand || 'slug' in cand)) {
          fetchedData = cand;
          sourceKind = '공개본 conference.json';
        }
      }
    } catch (e) { /* fallback to index.html */ }

    if (!fetchedData) {
      const rHtml = await fetch(base.href, { credentials: 'omit', cache: 'no-cache' });
      if (!rHtml.ok) throw new Error(`HTTP ${rHtml.status}`);
      const htmlText = await rHtml.text();
      const doc = new DOMParser().parseFromString(htmlText, 'text/html');
      const emb = doc.getElementById('site-data');
      if (emb && emb.textContent) {
        const cand = JSON.parse(emb.textContent);
        if (cand && typeof cand === 'object' && ('title' in cand || 'slug' in cand)) {
          fetchedData = cand;
          sourceKind = '공개 페이지 내장 원고(#site-data)';
        }
      }
      if (!fetchedData) {
        return {
          ok: false,
          code: 'NOT_STUDIO_SITE',
          error: '이 주소에서는 스튜디오 원고(conference.json)를 찾지 못했습니다. 수정용 백업 ZIP으로 열어 주세요.',
        };
      }
    }
  } catch (netErr) {
    return {
      ok: false,
      code: 'CORS_OR_NETWORK_BLOCKED',
      error: '원격 사이트의 보안 정책(CORS) 또는 네트워크 제한으로 직접 읽지 못했습니다(기존 작업 유지됨). [파일에서 열기]에서 백업 ZIP이나 GitHub Download ZIP으로 열어 주세요.',
    };
  }

  const assetRefs = collectReferencedAssetPaths(fetchedData);
  const downloadedAssets = [];
  const skippedAssets = [];
  let totalBytes = 0;
  for (const ref of assetRefs) {
    try {
      const ar = await fetch(new URL(ref, base).href, { credentials: 'omit', cache: 'no-cache' });
      if (!ar.ok) { skippedAssets.push(ref); continue; }
      const u8 = new Uint8Array(await ar.arrayBuffer());
      if (u8.length > 25 * 1024 * 1024 || totalBytes + u8.length > 120 * 1024 * 1024) {
        skippedAssets.push(ref);
        continue;
      }
      totalBytes += u8.length;
      downloadedAssets.push({ path: ref, bytes: u8, type: ar.headers.get('content-type') || '', name: ref.split('/').pop() });
    } catch (e) {
      skippedAssets.push(ref);
    }
  }

  return executeAtomicProjectSwitch(hooks, async () => {
    if (!fetchedData.site_url) fetchedData.site_url = base.href;
    const mGhIo = /^https:\/\/([A-Za-z0-9-]+)\.github\.io\/([A-Za-z0-9._-]+)\/?/i.exec(base.href);
    if (mGhIo) {
      updateIsolatedDeployRecord(fetchedData, {
        owner: mGhIo[1],
        repo: mGhIo[2],
        branch: 'main',
        adminUrl: `${HTTPS}github.com/${mGhIo[1]}/${mGhIo[2]}`,
        expectedPublicUrl: `${HTTPS}${mGhIo[1]}.github.io/${mGhIo[2]}/`,
        confirmedPublicUrl: base.href,
        pagesConfiguredAt: '공개 사이트 확인됨',
      }, { owner: mGhIo[1], repo: mGhIo[2], branch: 'main' });
    }
    const restored = [
      `원고 출처: ${sourceKind}`,
      `행사명·일시·장소 및 일정 ${(fetchedData.program || []).length}일`,
      `공개 자산 ${downloadedAssets.length}개 복원`,
    ];
    const recheck = [
      '공개본에서 복구할 수 없는 내부 정보: 평문 이메일(암호화 상태 유지), 비공개 메모(_todo), 담당자용 응답 관리 시트 URL, 미승인 후보 이미지는 공개본에 들어 있지 않습니다.',
    ];
    if (skippedAssets.length > 0) recheck.push(`원격에서 가져오지 못한 파일 ${skippedAssets.length}개(${skippedAssets.join(', ')})는 필요 시 직접 연결해 주세요.`);
    return {
      data: fetchedData,
      assets: downloadedAssets,
      kindKo: `공개 사이트 주소 복원 (${base.host})`,
      restoredItems: restored,
      recheckItems: recheck,
      toastMsg: `공개 사이트 주소에서 홈페이지와 자산 ${downloadedAssets.length}개를 열었습니다.`,
    };
  });
}

// 다른 행사로 복제 (§6 #3: 새 ID 부여, 배포 대상·승인 초기화, 신청 설정 재확인)
export async function duplicateAsNewEventProject(hooks) {
  const curData = cloneJson(hooks.getCurrentData());
  const curAssets = E.snapshotCurrentAssets();
  const oldTitleKo = tl(curData.title).trim() || curData.slug || '기존 행사';
  const oldRegUrl = String((curData.registration && (curData.registration.form_url || curData.registration.endpoint)) || '').trim();

  try { await saveProjectToVault(curData, curAssets); } catch (e) { /* keep going */ }

  const cloned = cloneJson(curData);
  cloned._project_id = mintProjectId();
  if (cloned.title && typeof cloned.title === 'object') cloned.title.ko = `${oldTitleKo} (복사본)`;
  else cloned.title = { ko: `${oldTitleKo} (복사본)`, en: '' };
  if (cloned.slug) cloned.slug = `${cloned.slug}-copy`.replace(/[^a-z0-9-]/g, '').slice(0, 48);

  cloned.site_url = '';
  cloned.participants = [];
  if (cloned.registration && typeof cloned.registration === 'object') {
    delete cloned.registration._admin_sheet_url;
  }
  if (cloned.poster && typeof cloned.poster === 'object') delete cloned.poster.qr_verified_hash;
  if (cloned.artwork_manifest && typeof cloned.artwork_manifest === 'object') {
    cloned.artwork_manifest.design_approval_status = 'pending';
  }
  clearDeployRecordForEvent(cloned);
  if (oldRegUrl) cloned._reg_url_recheck_needed = oldRegUrl;

  return executeAtomicProjectSwitch(hooks, async () => ({
    data: cloned,
    assets: curAssets,
    forceNewProjectId: false,
    isClone: true,
    needsRegUrlRecheck: Boolean(oldRegUrl),
    kindKo: '다른 행사로 복제한 새 프로젝트',
    restoredItems: ['원본 행사는 그대로 보존됨', `새 프로젝트 ID(${cloned._project_id}) 발급`, '기존 GitHub 배포 대상 및 공개 승인 상태 초기화'],
    recheckItems: oldRegUrl
      ? [`이전 행사의 신청 주소(${oldRegUrl})가 남아 있습니다. 신청 시트가 섞이지 않도록 반드시 새 설문 주소로 바꾸거나 재확인해 주세요.`]
      : ['새 행사의 날짜·장소·사진 권리 승인과 신청 방식을 확인해 주세요.'],
    toastMsg: '원본을 보존하고 다른 행사로 복제했습니다(새 ID 발급 · 배포 대상 초기화).',
  }));
}

export function formatSavedTimeKo(iso) {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return '';
  }
}

function renderManageHelp(whatText, successText, failText) {
  return h('details', { class: 'step-structured-help', style: 'margin-top:12px' }, [
    h('summary', { text: '도움말 · 무엇을 하나요 / 성공하면 어떻게 보이나요 / 안 될 때' }),
    h('div', { class: 'step-structured-help-body' }, [
      h('p', {}, [h('b', { text: '무엇을 하나요: ' }), whatText]),
      h('p', {}, [h('b', { text: '성공하면 어떻게 보이나요: ' }), successText]),
      h('p', {}, [h('b', { text: '안 될 때: ' }), failText]),
    ]),
  ]);
}

// =========================================================================
// 관리 1. 홈페이지 열기 (최근 행사 / 수정용 백업 / JSON·공개 ZIP·GitHub ZIP / 공개 주소 — §6 #1)
// =========================================================================
export function renderExistingSiteOpenPanel(hooks) {
  const { onOpenExternalAiUrlModal, rerender, toast } = hooks;
  const box = h('section', { class: 'reedit-open-panel', id: 'reedit-open-panel', 'aria-label': '관리 1. 홈페이지 열기' });

  box.appendChild(h('div', { style: 'margin-bottom:12px' }, [
    h('h3', { class: 'wiz-question-heading', text: '관리 1. 고칠 기존 홈페이지를 어디서 열까요?' }),
    h('p', { class: 'f-help', style: 'margin:4px 0 0', text: '가져오기 전에 원고와 자산을 임시 검증하며 실패나 취소 시 현재 작업을 그대로 보존합니다. 다른 담당자의 인수인계 파일을 열어도 전임자의 API 키와 크레딧은 따라오지 않습니다.' }),
  ]));

  if (studioProfileState.restoredFromVaultOnPortChange) {
    box.appendChild(h('div', { class: 'msg ok-box', id: 'port-change-vault-restored-banner', style: 'margin-bottom:10px' }, [
      `포트 변경 안내: 기본 포트 대신 현재 주소로 열렸으나, 이 PC의 설치 프로필 보관함에서 이전 행사 원고를 자동 복원했습니다(자료가 삭제되지 않았습니다).`,
    ]));
  }

  // 1) 최근 행사
  const recents = projectUiState.recentProjectsCache || [];
  const recentSec = h('div', { class: 'box reedit-subbox', id: 'reedit-recent-box' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, [
      h('h4', { style: 'margin:0;font-size:15px', text: `1. 최근 행사 (${recents.length}건)` }),
      projectUiState.editBaselineData ? h('button', {
        type: 'button',
        class: 'mini',
        id: 'btn-return-active-reedit-hub',
        text: '열려 있는 수정 화면으로 돌아가기 →',
        onclick: () => {
          projectUiState.editHubActive = true;
          projectUiState.manageStep = 2;
          if (hooks.onEnterManageStep) hooks.onEnterManageStep(2);
          else rerender();
        },
      }) : null,
    ]),
    h('p', { class: 'f-help', style: 'margin:4px 0 10px', text: '현재 프로필에서 작업한 행사입니다. 누르면 대표 사진과 원고를 그대로 열고 수정할 곳으로 이동합니다.' }),
  ]);

  if (recents.length === 0) {
    recentSec.appendChild(h('div', { class: 'reedit-empty-note', text: '저장된 최근 행사가 아직 없습니다. 아래 [2. 수정용 백업·파일에서 열기] 또는 [3. 공개 사이트 주소로 열기]를 이용해 주세요.' }));
  } else {
    const listEl = h('div', { class: 'reedit-recent-grid', id: 'reedit-recent-list' });
    recents.slice(0, 8).forEach((item) => {
      listEl.appendChild(h('div', { class: 'reedit-recent-card', 'data-project-id': item.projectId }, [
        h('div', { class: 'reedit-recent-thumb' }, [
          item.thumbDataUrl
            ? h('img', { src: item.thumbDataUrl, alt: '' })
            : h('span', { class: 'reedit-thumb-monogram', text: (item.titleKo || '학회').slice(0, 2) }),
        ]),
        h('div', { class: 'reedit-recent-body' }, [
          h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
            h('b', { class: 'reedit-recent-title', text: item.titleKo }),
            h('span', { class: `badge ${item.deployClass === 'ok' ? 'ok' : (item.deployClass === 'warn' ? 'warn' : '')}`, text: item.deployLabel }),
            item.lifecycleLabel ? h('span', { class: 'badge', text: item.lifecycleLabel }) : null,
          ]),
          h('div', { class: 'reedit-recent-meta', text: [item.datesText, item.venueText, formatSavedTimeKo(item.savedAt) && `${formatSavedTimeKo(item.savedAt)} 수정`].filter(Boolean).join(' · ') }),
          item.publicUrl ? h('div', { style: 'font-size:11.8px;margin-top:2px' }, [
            h('a', { href: item.publicUrl, target: '_blank', rel: 'noopener', text: `공개 주소: ${item.publicUrl} ↗` }),
          ]) : null,
        ]),
        h('div', { class: 'row', style: 'gap:6px;margin:0;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            'data-open-recent-id': item.projectId,
            text: '열기',
            onclick: async () => {
              await executeAtomicProjectSwitch(hooks, async () => {
                const { proj, assets } = await loadProjectWithAssetsFromVault(item.projectId);
                return {
                  data: proj.data,
                  assets,
                  isLocalRecent: true,
                  kindKo: '최근 작업 행사',
                  restoredItems: [`행사명(${proj.titleKo})`, `사진·첨부 ${assets.length}개`],
                  recheckItems: [],
                  toastMsg: `"${proj.titleKo}" 행사를 열었습니다.`,
                };
              });
            },
          }),
          hooks.onCloneNextEditionById ? h('button', {
            type: 'button',
            class: 'mini ghost',
            'data-clone-next-id': item.projectId,
            title: '기존 공개 사이트를 덮어쓰지 않도록 새 프로젝트 ID와 새 차년도 주소(slug)로 안전하게 복제합니다',
            text: '다음 회차 복제',
            onclick: () => hooks.onCloneNextEditionById(item.projectId),
          }) : null,
        ]),
      ]));
    });
    recentSec.appendChild(listEl);
  }
  box.appendChild(recentSec);

  // 2) 수정용 백업 ZIP / JSON / 공개 ZIP / GitHub ZIP
  const fileInput = h('input', {
    type: 'file',
    id: 'input-reedit-file',
    accept: '.zip,.json,application/zip,application/json',
    class: 'hidden-file',
    onchange: async (ev) => {
      const f = ev.target.files && ev.target.files[0];
      ev.target.value = '';
      if (f) await importProjectFromFileAtomically(f, hooks);
    },
  });

  const fileSec = h('div', { class: 'box reedit-subbox', id: 'reedit-file-box' }, [
    h('div', { class: 'row', style: 'gap:8px;align-items:center;flex-wrap:wrap' }, [
      h('h4', { style: 'margin:0;font-size:15px', text: '2. 수정용 백업 ZIP · JSON · 공개 ZIP · GitHub ZIP에서 열기' }),
      h('span', { class: 'badge ok', text: '수정용 백업 ZIP 권장' }),
    ]),
    h('p', { class: 'f-help', style: 'margin:4px 0 10px', text: '수정용 백업(인수인계) ZIP을 열면 비공개 메모·담당자 연락처·권리 대장까지 모두 복원됩니다. 원본 conference.json, 게시용 ZIP, GitHub [Code → Download ZIP]도 자동 판별해 엽니다.' }),
    h('div', {
      class: 'reedit-dropzone',
      id: 'reedit-file-dropzone',
      ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('is-dragover'); },
      ondragleave: (e) => { e.currentTarget.classList.remove('is-dragover'); },
      ondrop: async (e) => {
        e.preventDefault();
        e.currentTarget.classList.remove('is-dragover');
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) await importProjectFromFileAtomically(f, hooks);
      },
    }, [
      h('button', {
        type: 'button',
        class: 'btn',
        id: 'btn-reedit-pick-file',
        text: '수정용 백업 ZIP 또는 JSON 파일 선택',
        onclick: () => fileInput.click(),
      }),
      h('span', { class: 'f-help', text: '또는 여기에 파일을 끌어다 놓으세요 (검증 완료 전까지 원래 작업 보존)' }),
      fileInput,
    ]),
  ]);

  if (projectUiState.pendingMultiZip) {
    const pm = projectUiState.pendingMultiZip;
    fileSec.appendChild(h('div', { class: 'msg warn', id: 'reedit-multi-zip-chooser', style: 'margin-top:10px' }, [
      h('b', { text: `"${pm.fileName}" 안에 행사 원고가 ${pm.candidates.length}개 있습니다. 열 행사를 골라 주세요:` }),
      h('div', { style: 'display:flex;flex-direction:column;gap:6px;margin-top:8px' },
        pm.candidates.map((cand) => h('div', { class: 'row', style: 'justify-content:space-between;background:#fff;padding:6px 10px;border-radius:8px;border:1px solid var(--line)' }, [
          h('span', { style: 'font-size:13px', text: `${cand.title_ko} (${cand.entry})` }),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            'data-multi-entry': cand.entry,
            text: '이 행사 열기',
            onclick: async () => { if (pm.fileRef) await importProjectFromFileAtomically(pm.fileRef, hooks, cand.entry); },
          }),
        ]))
      ),
      h('div', { style: 'margin-top:8px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-cancel-multi-zip',
          text: '취소 (원래 작업 유지)',
          onclick: async () => {
            projectUiState.pendingMultiZip = null;
            try { await E.callJson('discard_staged_zip'); } catch (e) { /* ignore */ }
            rerender();
            toast('불러오기를 취소했습니다. 원래 작업이 그대로 유지됩니다.');
          },
        }),
      ]),
    ]));
  }
  box.appendChild(fileSec);

  // 3) 공개 사이트 주소로 열기
  const urlInp = h('input', {
    type: 'url',
    class: 'f-input',
    id: 'input-reedit-public-url',
    placeholder: `${HTTPS}조직이름.github.io/행사명/`,
    inputmode: 'url',
    spellcheck: 'false',
  });
  const urlFeedback = h('div', { id: 'reedit-url-feedback', style: 'margin-top:8px' });
  const urlBtn = h('button', {
    type: 'button',
    class: 'btn ghost',
    id: 'btn-reedit-load-url',
    text: '공개 주소로 열기',
    onclick: async () => {
      urlBtn.disabled = true;
      urlFeedback.innerHTML = '';
      try {
        const res = await importProjectFromPublicUrlAtomically(urlInp.value, hooks);
        if (res && !res.ok && res.error) {
          urlFeedback.appendChild(h('div', { class: 'msg warn' }, [
            h('div', { text: res.error }),
            h('div', { class: 'row', style: 'gap:6px;margin-top:8px;flex-wrap:wrap' }, [
              res.suggestedPublicUrl ? h('button', {
                type: 'button',
                class: 'btn-sm',
                text: `예상 공개 주소(${res.suggestedPublicUrl})로 다시 시도`,
                onclick: () => { urlInp.value = res.suggestedPublicUrl; urlBtn.click(); },
              }) : null,
              h('button', { type: 'button', class: 'btn-sm ghost', text: '백업·ZIP 파일로 열기 ↑', onclick: () => fileInput.click() }),
            ]),
          ]));
        }
      } finally {
        urlBtn.disabled = false;
      }
    },
  });
  urlInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); urlBtn.click(); } });

  box.appendChild(h('div', { class: 'box reedit-subbox', id: 'reedit-url-box' }, [
    h('h4', { style: 'margin:0;font-size:15px', text: '3. 공개 사이트 주소로 열기' }),
    h('p', { class: 'f-help', style: 'margin:4px 0 10px', text: '인터넷에 게시된 참가자용 홈페이지 주소(*.github.io 등)에서 공개 원고와 사진을 가져옵니다. 공개본에는 없는 내부 메모·담당자 시트 주소는 안내해 드립니다.' }),
    h('div', { class: 'key-row' }, [urlInp, urlBtn]),
    urlFeedback,
    onOpenExternalAiUrlModal ? h('details', { style: 'margin-top:10px' }, [
      h('summary', { style: 'font-size:12.5px;color:var(--muted);cursor:pointer', text: '다른 도구로 만든 외부 웹사이트 글을 AI로 읽어 초안 만들기 (선택 · 본인 키 필요)' }),
      h('div', { style: 'margin-top:8px' }, [onOpenExternalAiUrlModal()]),
    ]) : null,
  ]));

  box.appendChild(renderManageHelp(
    '최근 작업, 수정용 백업 ZIP, 공개 ZIP/JSON, 공개 웹사이트 주소 중 하나에서 고칠 행사를 안전하게 불러옵니다.',
    '기존 내용과 사진이 임시 검증을 통과한 뒤 열리고 곧바로 [관리 2. 수정할 곳 선택]으로 이동합니다.',
    '손상된 파일이거나 불러오기를 취소해도 현재 열려 있던 원고와 사진은 단 1바이트도 지워지지 않습니다.',
  ));
  return box;
}

// =========================================================================
// 관리 2~4 통합 렌더러 (`renderManageStepPanel` — §6 #2, #3, #4 + 그 밖의 관리)
// =========================================================================
export function renderManageStepPanel(stepNo, hooks) {
  if (stepNo === 1 || (!projectUiState.editHubActive && hooks.isBlankFn && hooks.isBlankFn(hooks.getCurrentData()))) {
    return renderExistingSiteOpenPanel(hooks);
  }

  const {
    getCurrentData,
    rerender,
    toast,
    onRevertToBaseline,
    onSaveModifiedLocalAndBackupZip,
    onSaveModifiedLocalOnly,
    onToggleCompareBefore,
    renderSectionEditor,
    onConnectMissingAssetFiles,
    onNavigateManageStep = () => {},
    onHandoverRepublishToOps = null,
    onNavigatePreviewHash = null,
  } = hooks;

  const cur = getCurrentData() || {};
  if (!projectUiState.editBaselineData) {
    projectUiState.editBaselineData = cloneJson(cur);
  }
  const base = projectUiState.editBaselineData || cur;
  const diffs = computeManuscriptDiffSummary(base, cur);
  const { rec } = getIsolatedDeployRecord(cur);
  const hasPublishedTarget = Boolean(rec && (rec.owner || rec.confirmedPublicUrl || cur.site_url));
  const titleKo = (tl(cur.title) || cur.slug || '기존 홈페이지').split('\n')[0].trim();

  // 파일 추가·교체·삭제 후보 계산 (§6 #3)
  const curAssetsSnap = E.snapshotCurrentAssets().map((a) => ({ path: a.path, sha256: '' }));
  const prevAssetsSnap = (projectUiState.editBaselineAssets && projectUiState.editBaselineAssets.length)
    ? projectUiState.editBaselineAssets
    : (rec.lastExportedZipFiles || []);
  const fileDiff = computeRemovedGithubFilesJS(prevAssetsSnap, curAssetsSnap);
  const hasAnyChange = diffs.length > 0 || fileDiff.added.length > 0 || fileDiff.removedCandidates.length > 0;

  let statusBadgeText = '원본과 동일';
  let statusBadgeCls = 'ok';
  if (projectUiState.editBaselineSavedLocally && hasAnyChange) {
    statusBadgeText = hasPublishedTarget ? '수정본 저장됨 · 재게시 필요' : '수정본 저장됨';
    statusBadgeCls = 'warn';
  } else if (hasAnyChange) {
    statusBadgeText = `수정 중 (${diffs.length || 1}개 항목 변경)`;
    statusBadgeCls = 'warn';
  }

  const wrap = h('section', { class: 'reedit-hub-panel', id: 'reedit-hub-panel', 'aria-label': `홈페이지 관리 ${stepNo}단계` });

  // 상단 공통 요약 카드 + 수정 전/후 화면 비교 토글
  wrap.appendChild(h('div', { class: 'box reedit-hub-top' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap' }, [
      h('div', {}, [
        h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
          h('span', { class: 'entry-resume-tag', text: '홈페이지 관리 · 기존 내용 고치기' }),
          h('span', { class: `badge ${statusBadgeCls}`, id: 'reedit-status-badge', text: statusBadgeText }),
        ]),
        h('h2', { style: 'margin:6px 0 2px;font-size:18px', text: titleKo }),
        hasPublishedTarget
          ? h('div', { class: 'f-help', style: 'margin:0', text: `연결된 공개 주소: ${rec.confirmedPublicUrl || rec.expectedPublicUrl || cur.site_url || `${rec.owner}/${rec.repo}`}` })
          : h('div', { class: 'f-help', style: 'margin:0', text: '아직 연결된 인터넷 공개 주소가 없는 원고입니다.' }),
      ]),
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm' + (projectUiState.comparingBeforeEdit ? '' : ' ghost'),
          id: 'btn-reedit-compare',
          'aria-pressed': projectUiState.comparingBeforeEdit ? 'true' : 'false',
          disabled: (!hasAnyChange && !projectUiState.comparingBeforeEdit) ? 'disabled' : null,
          text: projectUiState.comparingBeforeEdit ? '✓ 오른쪽: 수정 전 화면 보는 중 (클릭 시 수정본)' : '오른쪽: 수정 전과 비교',
          onclick: () => onToggleCompareBefore && onToggleCompareBefore(),
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-reedit-open-another',
          text: '다른 홈페이지 열기',
          onclick: () => onNavigateManageStep(1),
        }),
      ]),
    ]),
    diffs.length > 0 ? h('div', { class: 'reedit-diff-chips', id: 'reedit-diff-summary' }, [
      h('b', { text: '현재 달라진 항목: ' }),
      h('span', { text: diffs.join(' · ') }),
    ]) : null,
  ]));

  // 불러오기 복원·재확인 요약 배너 (공개본 미복구 내부 정보 명시 / 누락 자산 연결 / 복제 신청 주소 재확인)
  const notice = projectUiState.lastImportNotice;
  const liveMissing = detectMissingReferencedAssets(cur, E.assets);
  if (notice || liveMissing.length > 0 || cur._reg_url_recheck_needed) {
    const missingInput = h('input', {
      type: 'file',
      multiple: 'multiple',
      accept: 'image/*,.pdf,.svg',
      class: 'hidden-file',
      id: 'input-connect-missing-assets',
      onchange: async (ev) => {
        const files = Array.from(ev.target.files || []);
        ev.target.value = '';
        if (files.length && onConnectMissingAssetFiles) await onConnectMissingAssetFiles(files, liveMissing);
      },
    });

    wrap.appendChild(h('div', { class: 'box reedit-restore-report', id: 'reedit-restore-report' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, [
        h('b', { style: 'font-size:13.5px', text: `불러오기 검증 결과 (${(notice && notice.kindKo) || '기존 홈페이지'})` }),
        notice ? h('button', {
          type: 'button',
          class: 'mini',
          text: '안내 접기',
          onclick: () => { projectUiState.lastImportNotice = null; rerender(); },
        }) : null,
      ]),
      notice?.restoredItems?.length ? h('div', { style: 'font-size:12.5px;margin-top:6px;color:#0f5132' }, [
        h('b', { text: '복원 완료: ' }), notice.restoredItems.join(' · '),
      ]) : null,
      notice?.recheckItems?.length ? h('div', { style: 'font-size:12.5px;margin-top:4px;color:#7c2d12' }, [
        h('b', { text: '확인 안내: ' }), notice.recheckItems.join(' '),
      ]) : null,
      liveMissing.length > 0 ? h('div', { class: 'msg warn', style: 'margin-top:8px' }, [
        h('div', { text: `참조된 파일 중 아직 연결되지 않은 파일 ${liveMissing.length}개(${liveMissing.join(', ')})가 있습니다.` }),
        h('div', { style: 'margin-top:6px' }, [
          h('button', { type: 'button', class: 'btn-sm', id: 'btn-connect-missing-assets', text: '누락된 사진·파일 연결하기', onclick: () => missingInput.click() }),
          missingInput,
        ]),
      ]) : null,
      cur._reg_url_recheck_needed ? h('div', { class: 'msg warn', id: 'clone-reg-recheck-banner', style: 'margin-top:8px' }, [
        h('div', { text: `복제한 이전 행사의 신청 주소(${cur._reg_url_recheck_needed})가 남아 있습니다. 새 행사 시트와 섞이지 않도록 확인해 주세요.` }),
        h('div', { class: 'row', style: 'gap:6px;margin-top:6px' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-clone-clear-old-reg',
            text: '이전 신청 주소 비우고 새로 설정',
            onclick: () => {
              if (cur.registration) { cur.registration.form_url = ''; cur.registration.endpoint = ''; }
              delete cur._reg_url_recheck_needed;
              projectUiState.editSection = 'registration';
              onNavigateManageStep(2);
              hooks.onMutateData && hooks.onMutateData('이전 신청 주소를 비웠습니다.');
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '이 신청 주소 유지 확인',
            onclick: () => {
              delete cur._reg_url_recheck_needed;
              hooks.onMutateData && hooks.onMutateData('신청 주소 유지가 확인되었습니다.');
            },
          }),
        ]),
      ]) : null,
    ]));
  }

  // -------------------------------------------------------------------------
  // 관리 2. 수정할 곳 선택 (6대 항목 + 그 밖의 관리 — §6 #2)
  // -------------------------------------------------------------------------
  if (stepNo === 2) {
    if (!MANAGE_6_SECTIONS.some(([id]) => id === projectUiState.editSection) && projectUiState.editSection !== 'other') {
      projectUiState.editSection = 'venue';
    }
    wrap.appendChild(h('div', { class: 'box reedit-section-picker' }, [
      h('h3', { class: 'wiz-question-heading', style: 'margin:0 0 8px', text: '관리 2. 어디를 고치시겠어요?' }),
      h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '신규 제작의 계정 준비나 행사 형태 선택을 거치지 않고, 고른 항목과 오른쪽 해당 위치만 바로 엽니다.' }),
      h('div', { class: 'reedit-sec-grid', role: 'tablist', 'aria-label': '수정할 곳 6가지 선택' },
        MANAGE_6_SECTIONS.map(([sid, stitle, sdesc, pvHash]) => {
          const on = projectUiState.editSection === sid;
          return h('button', {
            type: 'button',
            role: 'tab',
            'data-reedit-sec': sid,
            id: `btn-reedit-sec-${sid}`,
            class: 'reedit-sec-card' + (on ? ' is-active' : ''),
            'aria-selected': on ? 'true' : 'false',
            onclick: () => {
              projectUiState.editSection = sid;
              if (onNavigatePreviewHash && pvHash) onNavigatePreviewHash(pvHash);
              rerender();
            },
          }, [
            h('b', { text: stitle }),
            h('span', { text: sdesc }),
          ]);
        })
      ),
      h('div', { style: 'margin-top:8px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm' + (projectUiState.editSection === 'other' ? '' : ' ghost'),
          id: 'btn-reedit-sec-other',
          text: '그 밖의 관리 (행사 종료 전환 · 백업 · 인수인계 · 직전 정상본 복원)',
          onclick: () => {
            projectUiState.editSection = 'other';
            rerender();
          },
        }),
      ]),
    ]));

    const editorContainer = h('div', { class: 'reedit-active-editor', id: `reedit-editor-${projectUiState.editSection}` });
    if (projectUiState.editSection === 'other') {
      editorContainer.appendChild(h('div', { class: 'box', id: 'manage-other-panel' }, [
        h('h4', { style: 'margin:0 0 8px', text: '그 밖의 관리 — 행사 종료 · 백업 · 인수인계 · 정상본 복원' }),
        h('div', { class: 'grid2', style: 'gap:10px' }, [
          h('div', { class: 'note', style: 'margin:0' }, [
            h('b', { text: '1) 행사 종료(기록용 아카이브 전환)' }),
            h('p', { style: 'margin:4px 0 8px;font-size:12.5px', text: '참가자의 출장·여비 증빙을 위해 저장소 삭제는 권하지 않습니다. 참가 신청만 "마감"으로 전환하고 발표자료를 남겨 보존하세요.' }),
            h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-manage-close-registration',
              text: '참가 신청을 "마감" 상태로 바로 전환',
              onclick: () => {
                if (!cur.registration) cur.registration = {};
                cur.registration.status = 'closed';
                hooks.onMutateData && hooks.onMutateData('참가 신청 상태를 "마감"으로 전환했습니다. [변경점 확인] 후 재게시하세요.');
              },
            }),
          ]),
          h('div', { class: 'note', style: 'margin:0' }, [
            h('b', { text: '2) 수정용 백업 및 후임 담당자 인수인계' }),
            h('p', { style: 'margin:4px 0 8px;font-size:12.5px', text: '원고·사진·권리 대장이 담긴 비공개 수정용 백업 ZIP을 내려받습니다. 내 API 키와 세션은 절대 포함되지 않습니다.' }),
            h('button', {
              type: 'button',
              class: 'btn-sm',
              id: 'btn-manage-export-handover',
              text: '수정용 백업(인수인계) ZIP 내려받기',
              onclick: () => onSaveModifiedLocalAndBackupZip && onSaveModifiedLocalAndBackupZip(),
            }),
          ]),
          h('div', { class: 'note', style: 'margin:0' }, [
            h('b', { text: '3) 직전 기준본으로 복원' }),
            h('p', { style: 'margin:4px 0 8px;font-size:12.5px', text: '이번 수정 중 잘못 바꾼 내용을 처음 열었을 때의 기준 상태로 되돌리거나 백업 ZIP에서 다시 엽니다.' }),
            h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
              h('button', {
                type: 'button',
                class: 'btn-sm ghost',
                disabled: !hasAnyChange ? 'disabled' : null,
                text: '열었을 때 상태로 되돌리기',
                onclick: () => onRevertToBaseline && onRevertToBaseline(),
              }),
              h('button', {
                type: 'button',
                class: 'btn-sm ghost',
                text: '백업 파일에서 다시 열기',
                onclick: () => onNavigateManageStep(1),
              }),
            ]),
          ]),
          h('div', { class: 'note', style: 'margin:0' }, [
            h('b', { text: '4) 인터넷 게시 상태 확인·중단 (홈페이지 운영 연결)' }),
            h('p', { style: 'margin:4px 0 8px;font-size:12.5px', text: '인터넷 공개 상태를 확인하거나 부득이하게 게시를 내려야 할 때(Unpublish site)는 홈페이지 운영 화면으로 이동합니다.' }),
            hooks.onOpenOpsStatus ? h('button', {
              type: 'button',
              class: 'btn-sm ghost',
              id: 'btn-manage-go-ops-status',
              text: '홈페이지 운영(게시 상태·중단 안내) 열기 →',
              onclick: () => hooks.onOpenOpsStatus(),
            }) : null,
          ]),
        ]),
      ]));
    } else if (typeof renderSectionEditor === 'function') {
      renderSectionEditor(projectUiState.editSection, editorContainer);
    }
    wrap.appendChild(editorContainer);

    wrap.appendChild(h('div', { class: 'row', style: 'justify-content:space-between;margin-top:14px' }, [
      h('button', { type: 'button', class: 'btn ghost', text: '← 관리 1. 다른 홈페이지 열기', onclick: () => onNavigateManageStep(1) }),
      h('button', { type: 'button', class: 'btn', id: 'btn-manage2-next', text: '다음: 관리 3. 변경점 확인 →', onclick: () => onNavigateManageStep(3) }),
    ]));

    wrap.appendChild(renderManageHelp(
      '바뀐 항목(장소·일시, 프로그램·연사, 신청·마감 등) 카드만 골라 해당 값만 고칩니다.',
      '입력 즉시 오른쪽 미리보기의 해당 구역이 바뀌고 다른 항목과 디자인은 그대로 보존됩니다.',
      '잘못 입력했다면 다음 단계(변경점 확인)나 상단 비교 버튼에서 언제든 수정 전으로 되돌릴 수 있습니다.',
    ));
    return wrap;
  }

  // -------------------------------------------------------------------------
  // 관리 3. 변경점 확인 (§6 #3: 값 diff + 추가·교체·삭제 후보 파일 + 되돌리기 + 수정본 저장 + 다른 행사로 복제)
  // -------------------------------------------------------------------------
  if (stepNo === 3) {
    wrap.appendChild(h('div', { class: 'box', id: 'manage-step-3-diff-box' }, [
      h('h3', { class: 'wiz-question-heading', text: '관리 3. 수정 전과 달라진 내용을 확인해 주세요' }),
      h('p', { class: 'f-help', style: 'margin:4px 0 12px', text: '오른쪽 [수정 전과 비교] 버튼을 눌러 실제 화면 차이를 대조하고, 파일 교체에 따른 잔여 파일 후보를 확인합니다.' }),

      h('div', { class: 'box', style: 'margin-bottom:10px' }, [
        h('b', { style: 'font-size:14px', text: `1) 원고 내용 변경점 (${diffs.length}건)` }),
        diffs.length > 0
          ? h('ul', { style: 'margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.6' }, diffs.map((dStr) => h('li', { text: dStr })))
          : h('p', { class: 'f-help', style: 'margin:6px 0 0', text: '아직 변경된 텍스트·설정 값이 없습니다.' }),
      ]),

      h('div', { class: 'box', style: 'margin-bottom:12px' }, [
        h('b', { style: 'font-size:14px', text: '2) 사진·첨부 파일 추가 · 교체 · 삭제 후보' }),
        h('div', { style: 'font-size:12.5px;margin-top:6px;line-height:1.6' }, [
          h('div', { text: `• 추가된 파일(${fileDiff.added.length}): ${fileDiff.added.join(', ') || '없음'}` }),
          h('div', { text: `• 유지·교체 대상 파일(${fileDiff.replaced.length}): ${fileDiff.replaced.length}개` }),
          h('div', { style: fileDiff.removedCandidates.length ? 'color:#b45309;font-weight:600' : '' },
            `• 이전 파일 중 삭제 후보(${fileDiff.removedCandidates.length}): ${fileDiff.removedCandidates.join(', ') || '없음'}`),
        ]),
        h('p', { class: 'f-help', style: 'margin:6px 0 0', text: '주의: 새 사진으로 교체해도 GitHub 저장소에 이미 올라간 다른 이름의 예전 사진 파일이 자동으로 사라지지는 않습니다. 재게시 시 삭제 후보 목록을 함께 보여 드립니다.' }),
      ]),

      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-reedit-revert',
          disabled: !hasAnyChange ? 'disabled' : null,
          text: '수정 전으로 되돌리기',
          onclick: () => onRevertToBaseline && onRevertToBaseline(),
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm',
          id: 'btn-manage3-save-draft',
          text: '수정본 저장 (이 PC 보관함 + 백업 ZIP)',
          onclick: () => onSaveModifiedLocalAndBackupZip && onSaveModifiedLocalAndBackupZip(),
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-reedit-duplicate',
          text: '다른 행사로 복제 (새 ID 부여)',
          onclick: () => duplicateAsNewEventProject(hooks),
        }),
      ]),

      h('div', { class: 'row', style: 'justify-content:space-between;margin-top:14px' }, [
        h('button', { type: 'button', class: 'btn ghost', text: '← 관리 2. 계속 수정하기', onclick: () => onNavigateManageStep(2) }),
        h('button', { type: 'button', class: 'btn', id: 'btn-manage3-next', text: '다음: 관리 4. 저장 또는 다시 게시 →', onclick: () => onNavigateManageStep(4) }),
      ]),
    ]));

    wrap.appendChild(renderManageHelp(
      '바뀐 글자·설정과 추가·교체·삭제 후보 파일을 최종 점검합니다.',
      '의도한 항목(예: 강의실 301호 → 302호)만 정확히 바뀌고 나머지 일정·사진은 그대로 유지됩니다.',
      '내년 학회처럼 새 행사로 쓰려면 기존 행사를 덮어쓰지 말고 [다른 행사로 복제]를 누르세요.',
    ));
    return wrap;
  }

  // -------------------------------------------------------------------------
  // 관리 4. 저장 또는 다시 게시 (§6 #4: '수정본 저장' vs '같은 주소에 다시 게시' → 운영 업로드 단계 직행)
  // -------------------------------------------------------------------------
  wrap.appendChild(h('div', { class: 'box', id: 'manage-step-4-finish-box' }, [
    h('h3', { class: 'wiz-question-heading', text: '관리 4. 수정본을 저장하거나 인터넷에 다시 게시해 주세요' }),
    h('p', { class: 'f-help', style: 'margin:4px 0 12px', text: '내 컴퓨터에 수정본만 저장해 두는 것과 실제 참가자가 보는 GitHub 공개 주소를 갱신하는 것을 구분합니다.' }),

    !hasAnyChange ? h('div', { class: 'msg ok-box', id: 'manage4-no-change-notice', style: 'margin-bottom:12px' }, [
      h('b', { text: '현재 열었을 때와 비교해 변경된 자료가 없습니다.' }),
      ' 수정한 내용이 없다면 불필요하게 다시 게시하지 않아도 됩니다.',
    ]) : null,

    h('div', { class: 'grid2', style: 'gap:12px' }, [
      h('div', { class: 'box', style: 'margin:0' }, [
        h('h4', { style: 'margin:0 0 6px;font-size:15.5px', text: '① 수정본 저장 (비공개 보관)' }),
        h('p', { class: 'f-help', style: 'margin:0 0 10px', text: '이 PC의 최근 작업에 수정본을 저장하고 비공개 수정용 백업 ZIP을 내려받습니다. 아직 인터넷 공개 홈페이지는 바뀌지 않습니다.' }),
        h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-reedit-save',
            text: '수정본 저장 + 백업 ZIP 받기',
            onclick: () => onSaveModifiedLocalAndBackupZip && onSaveModifiedLocalAndBackupZip(),
          }),
          onSaveModifiedLocalOnly ? h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            id: 'btn-manage4-save-local-only',
            text: '이 브라우저에만 수정본 저장',
            onclick: () => onSaveModifiedLocalOnly(),
          }) : null,
        ]),
      ]),

      h('div', { class: 'box', style: 'margin:0;border-color:var(--ink)' }, [
        h('h4', { style: 'margin:0 0 6px;font-size:15.5px', text: hasPublishedTarget ? '② 같은 주소에 다시 게시' : '② GitHub에 공개하러 가기' }),
        h('p', {
          class: 'f-help',
          style: 'margin:0 0 10px',
          text: hasPublishedTarget
            ? `기존 저장소(${rec.owner ? `${rec.owner}/${rec.repo}` : cur.site_url})와 브랜치·폴더·변경 목록을 그대로 불러와 [운영 3. 파일 올리기] 단계로 바로 이동합니다(최초 저장소 생성과 Pages 설정 생략).`
            : '아직 공개된 적이 없는 행사입니다. 홈페이지 운영으로 이동해 첫 공개 절차를 진행합니다.',
        }),
        h('button', {
          type: 'button',
          class: 'btn',
          id: 'btn-reedit-republish',
          disabled: (!hasAnyChange && hasPublishedTarget) ? null : null,
          text: hasPublishedTarget
            ? (hasAnyChange ? '같은 주소에 다시 게시 (운영 업로드로 이동) →' : '게시 상태 확인하러 이동 (변경점 없음) →')
            : '홈페이지 운영(처음 공개)으로 이동 →',
          onclick: () => {
            if (typeof onHandoverRepublishToOps === 'function') {
              onHandoverRepublishToOps({ hasPublishedTarget, hasAnyChange, fileDiff, diffs });
            }
          },
        }),
      ]),
    ]),

    h('div', { class: 'row', style: 'justify-content:space-between;margin-top:14px' }, [
      h('button', { type: 'button', class: 'btn ghost', text: '← 관리 3. 변경점 확인', onclick: () => onNavigateManageStep(3) }),
    ]),
  ]));

  wrap.appendChild(renderManageHelp(
    '수정한 내용을 내 컴퓨터에 저장하거나 기존 GitHub 주소에 덮어올려 인터넷 공개본을 갱신합니다.',
    '[같은 주소에 다시 게시]를 누르면 저장소 만들기와 Pages 설정을 건너뛰고 바로 파일 업로드 단계가 열립니다.',
    '변경된 내용이 없다면 다시 게시할 필요 없이 그대로 닫으셔도 현재 공개 사이트는 유지됩니다.',
  ));
  return wrap;
}

// 호환 별칭 유지
export function renderReeditHubPanel(hooks) {
  return renderManageStepPanel(projectUiState.manageStep || 2, hooks);
}

export function renderEntryModeHeader(hooks) {
  return h('div', { id: 'entry-track-header', hidden: 'hidden' });
}

export function refreshReeditToolbarLive(currentData) {
  if (!projectUiState.editHubActive) return;
  const base = projectUiState.editBaselineData || currentData;
  const diffs = computeManuscriptDiffSummary(base, currentData);
  const badge = document.getElementById('reedit-status-badge');
  if (badge) {
    if (projectUiState.editBaselineSavedLocally && diffs.length > 0) {
      badge.className = 'badge warn';
      badge.textContent = '수정본 저장됨 · 재게시 필요';
    } else if (diffs.length > 0) {
      badge.className = 'badge warn';
      badge.textContent = `수정 중 (${diffs.length}개 항목 변경)`;
    } else {
      badge.className = 'badge ok';
      badge.textContent = '원본과 동일';
    }
  }
  const cmpBtn = document.getElementById('btn-reedit-compare');
  if (cmpBtn) cmpBtn.disabled = (diffs.length === 0 && !projectUiState.comparingBeforeEdit);
}
