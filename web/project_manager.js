// 1차 기존 홈페이지 수정 · 다중 프로젝트 내부 ID(_project_id) · 원자적 복원 · 수정 전후 비교 및 재게시 허브
// - 제목·슬러그를 바꿔도 프로젝트가 갈라지거나 동명 행사가 섞이지 않도록 안정적인 _project_id로 격리한다 (§4.2).
// - 불러오기가 완전히 검증·저장되기 전에는 현재 원고와 사진(E.assets)을 절대 지우지 않는다 (§2, §4.5).
// - 저장 실패 시 거짓 '저장됨' 표시를 금지하고 현재 편집 유지 + 복구용 백업 다운로드를 즉시 제공한다 (§4.2, §7.2).

import { h } from './form.js';
import * as E from './engine.js';
import { sha256Hex } from './gallery_store.js';
import {
  getIsolatedDeployRecord,
  updateIsolatedDeployRecord,
  resolveEffectiveDeployState,
  DEPLOY_VERIFY_STATES,
  parseGithubRepoUrl,
  parseParticipantPublicUrl,
} from './github_ops.js';

export const PROJECTS_DB_NAME = 'conf_studio_projects_v1';
const PROJECTS_DB_VER = 1;
const STORE_PROJECTS = 'projects';
const STORE_PROJECT_ASSETS = 'project_assets';
const ACTIVE_PROJECT_META_KEY = 'conf-builder:active-project-v1';

export const projectUiState = {
  entryTrack: 'new',              // 'new' | 'edit'  (첫 화면 좌측 상단: 새 홈페이지 만들기 vs 기존 홈페이지 수정)
  editHubActive: false,           // 기존 행사를 열어 '어디를 수정하시겠어요?' 허브가 열린 상태
  editSection: 'basic',           // 'basic' | 'schedule' | 'registration' | 'notices' | 'design' | 'republish'
  comparingBeforeEdit: false,     // '수정 전과 비교' 토글 활성 여부
  editBaselineData: null,         // 열었을 당시의 기준 원고 스냅샷
  editBaselineSavedLocally: false,// 편집기에서 '수정본 저장'을 누른 상태 ('수정본 저장됨 · 재게시 필요')
  lastImportNotice: null,         // { title, kindKo, restoredItems, recheckItems, missingAssets, isClone }
  pendingMultiZip: null,          // { fileName, tempPath, candidates: [{entry, slug, title_ko}] }
  lastSaveError: '',              // 저장소 쓰기 실패 시 오류 메시지
  recentProjectsCache: [],        // [{ projectId, titleKo, slug, savedAt, thumbDataUrl, deployBadge, deployClass }]
  migratedOnce: false,
};

function cloneJson(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function tl(o) {
  return (o && typeof o === 'object') ? (o.ko || o.en || '') : String(o || '');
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
    const req = indexedDB.open(PROJECTS_DB_NAME, PROJECTS_DB_VER);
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

function summarizeDeployBadgeForProject(data) {
  try {
    const { rec } = getIsolatedDeployRecord(data);
    const eff = resolveEffectiveDeployState(rec, '');
    const meta = DEPLOY_VERIFY_STATES[eff] || DEPLOY_VERIFY_STATES.preparing;
    if (rec && rec.confirmedPublicUrl && ['latest_version_verified', 'user_inspection_done', 'live_reachable'].includes(eff)) {
      return { label: `게시 확인됨 (${meta.label})`, cls: 'ok', publicUrl: rec.confirmedPublicUrl, adminUrl: rec.adminUrl || '' };
    }
    if (rec && (rec.adminUrl || rec.expectedPublicUrl)) {
      return { label: eff === 'redeploy_needed' ? '재게시 필요' : meta.label, cls: 'warn', publicUrl: rec.confirmedPublicUrl || rec.expectedPublicUrl || '', adminUrl: rec.adminUrl || '' };
    }
  } catch (e) { /* ignore */ }
  return { label: '미게시 초안', cls: 'muted', publicUrl: (data && data.site_url) || '', adminUrl: '' };
}

export async function saveProjectToVault(data, assetsSnapshot = null, opts = {}) {
  // 저장 실패 시나리오 검증 훅 (§4.2, §4.5, §7.2)
  if (typeof window !== 'undefined' && window.__CONF_TEST_FORCE_SAVE_FAIL === true) {
    const err = new Error('브라우저 저장 공간이 부족하거나 비공개 창 제한으로 로컬 저장이 차단되었습니다.');
    projectUiState.lastSaveError = err.message;
    throw err;
  }
  if (!data || typeof data !== 'object' || data._virtual_sample) {
    return null;
  }
  const pid = ensureProjectId(data);
  const snapAssets = assetsSnapshot || E.snapshotCurrentAssets();
  const cleanCopy = cloneJson(data);
  delete cleanCopy._virtual_sample;
  const nowIso = opts.savedAt || new Date().toISOString();
  const titleKo = (tl(cleanCopy.title) || '').split('\n')[0].trim();
  const slug = String(cleanCopy.slug || '').trim();
  const isBlank = !titleKo && !slug && !(cleanCopy.speakers && cleanCopy.speakers.length) && !(cleanCopy.program && cleanCopy.program.length);
  if (isBlank && !opts.forceEvenIfBlank) {
    return null;
  }

  const dep = summarizeDeployBadgeForProject(cleanCopy);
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
    publicUrl: dep.publicUrl,
    adminUrl: dep.adminUrl,
    assetCount: snapAssets.length,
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
    localStorage.setItem(ACTIVE_PROJECT_META_KEY, JSON.stringify({ projectId: pid, savedAt: nowIso }));
  } catch (storageErr) {
    projectUiState.lastSaveError = '브라우저 localStorage 저장 공간이 가득 찼습니다.';
    throw storageErr;
  }

  projectUiState.lastSaveError = '';
  await refreshRecentProjectsList();
  return record;
}

export async function refreshRecentProjectsList() {
  try {
    const db = await openProjectsDb();
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    rows.sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    projectUiState.recentProjectsCache = rows.map((r) => {
      const dep = summarizeDeployBadgeForProject(r.data);
      return {
        projectId: r.projectId,
        titleKo: r.titleKo,
        slug: r.slug,
        datesText: r.datesText,
        venueText: r.venueText,
        savedAt: r.savedAt,
        thumbDataUrl: r.thumbDataUrl || '',
        deployLabel: dep.label,
        deployClass: dep.cls,
        publicUrl: dep.publicUrl,
        adminUrl: dep.adminUrl,
        assetCount: r.assetCount || 0,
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
    } catch (e) { /* keep memory draft alive even if quota restricted */ }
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
    diffs.push('참가 신청 설정');
  }
  if (JSON.stringify(beforeData.notices || []) !== JSON.stringify(afterData.notices || [])) {
    diffs.push(`공지사항 (${(beforeData.notices || []).length}건 → ${(afterData.notices || []).length}건)`);
  }
  const bHero = (beforeData.hero && beforeData.hero.image) || '';
  const aHero = (afterData.hero && afterData.hero.image) || '';
  const bStyle = JSON.stringify([beforeData.web_style, beforeData.editorial_design]);
  const aStyle = JSON.stringify([afterData.web_style, afterData.editorial_design]);
  if (bHero !== aHero || bStyle !== aStyle) {
    diffs.push('대표 사진·전체 디자인');
  }
  return diffs;
}

// 원자적 불러오기 실행기: 새 데이터와 자산이 완전히 검증되고 저장소 기록까지 성공하기 전에는 기존 원고·자산을 단 1바이트도 훼손하지 않는다 (§2, §4.5)
export async function executeAtomicProjectSwitch(hooks, loaderFn) {
  const { getCurrentData, applyLoadedProject, toast } = hooks;
  const prevDataSnapshot = cloneJson(getCurrentData());
  const prevAssetsSnapshot = E.snapshotCurrentAssets();

  try {
    const loaded = await loaderFn();
    if (!loaded || loaded.cancelled || loaded.pendingMultiChoice) {
      return loaded;
    }
    const nextData = cloneJson(loaded.data);
    delete nextData._virtual_sample;
    if (loaded.forceNewProjectId || !nextData._project_id) {
      nextData._project_id = mintProjectId();
    } else {
      ensureProjectId(nextData);
    }
    const nextAssets = Array.isArray(loaded.assets) ? loaded.assets : [];

    // 1) 먼저 새 프로젝트를 IndexedDB 보관함에 저장해 디스크/쿼터 이상 유무를 사전 검증한다!
    await saveProjectToVault(nextData, nextAssets, { forceEvenIfBlank: true });

    // 2) 저장이 완전히 성공한 뒤에만 엔진 작업 자산(E.assets)과 현재 화면 상태를 원자적으로 교체한다!
    await E.replaceAllAssetsAtomically(nextAssets);
    if (loaded.usedBridgeStage) {
      try { await E.callJson('commit_staged_zip'); } catch (e) { /* stage already read into E.assets */ }
    }

    projectUiState.editBaselineData = cloneJson(nextData);
    projectUiState.comparingBeforeEdit = false;
    projectUiState.editBaselineSavedLocally = false;
    projectUiState.entryTrack = 'edit';
    projectUiState.editHubActive = true;
    projectUiState.editSection = 'basic';
    projectUiState.pendingMultiZip = null;

    const missingAssets = detectMissingReferencedAssets(nextData, new Map(nextAssets.map((a) => [a.path, a])));
    projectUiState.lastImportNotice = {
      title: (tl(nextData.title) || nextData.slug || '불러온 행사').split('\n')[0],
      kindKo: loaded.kindKo || '기존 행사 원본',
      restoredItems: loaded.restoredItems || [],
      recheckItems: loaded.recheckItems || [],
      missingAssets,
      isClone: Boolean(loaded.isClone),
      needsRegUrlRecheck: Boolean(loaded.needsRegUrlRecheck),
    };

    applyLoadedProject(nextData, loaded.toastMsg || '기존 홈페이지를 안전하게 불러왔습니다. 수정할 항목을 골라 주세요.');
    return { ok: true, projectId: nextData._project_id };
  } catch (err) {
    // 중단·손상·저장 실패 시 임시 스테이징을 버리고 기존 원고와 자산 해시를 100% 복원한다
    try { await E.callJson('discard_staged_zip'); } catch (e) { /* ignore */ }
    const curAssetsNow = E.snapshotCurrentAssets();
    const sameLen = curAssetsNow.length === prevAssetsSnapshot.length
      && curAssetsNow.every((a, i) => a.path === prevAssetsSnapshot[i].path && a.bytes.length === prevAssetsSnapshot[i].bytes.length);
    if (!sameLen) {
      await E.replaceAllAssetsAtomically(prevAssetsSnapshot);
    }
    if (JSON.stringify(getCurrentData()) !== JSON.stringify(prevDataSnapshot)) {
      applyLoadedProject(prevDataSnapshot, '', { silentRestore: true });
    }
    if (toast) toast('불러오지 못했습니다(기존 작업과 사진은 안전하게 보존됨): ' + (err.message || err), 'bad');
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
      hooks.toast('JSON 파일 형식이 손상되었습니다(기존 작업은 그대로 유지됩니다): ' + e.message, 'bad');
      return { ok: false, error: 'invalid_json' };
    }
    if (parsed && parsed.kind === 'conf_gallery_settings_only') {
      hooks.toast('이 파일은 행사 원고가 아니라 "내 사진 설정만 백업(사진 파일 미포함)" JSON입니다. [대표 사진 → 내 사진 → 백업·복원]을 이용해 주세요.', 'bad');
      return { ok: false, error: 'gallery_settings_json' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !('title' in parsed || 'slug' in parsed)) {
      hooks.toast('유효한 학회 원고(conference.json) 형식이 아닙니다. 기존 작업은 그대로 보존됩니다.', 'bad');
      return { ok: false, error: 'not_conference_json' };
    }
    const isObfuscated = rawText.includes('"email_enc"') && !rawText.includes('@');
    return executeAtomicProjectSwitch(hooks, async () => {
      // 중요 (§4.3): JSON 단독 불러오기 시 다른 행사의 동명 사진을 임의로 채우지 않도록 빈 자산 배열로 시작하고 추가 연결을 안내한다!
      const missing = detectMissingReferencedAssets(parsed, []);
      const restored = ['행사 기본 정보', '연사·시간표 구조', '디자인 설정'];
      const recheck = [];
      if (isObfuscated) recheck.push('공개본 JSON이므로 이메일이 암호화(email_enc)되어 있습니다.');
      if (missing.length > 0) recheck.push(`JSON 파일에는 사진·PDF 바이트가 들어 있지 않습니다. 참조된 파일(${missing.join(', ')})을 아래에서 추가로 연결해 주세요.`);
      return {
        data: parsed,
        assets: [],
        kindKo: isObfuscated ? '공개본 conference.json (사진 별도 연결 가능)' : '원본 conference.json (사진 별도 연결 가능)',
        restoredItems: restored,
        recheckItems: recheck,
        toastMsg: `conference.json을 불러왔습니다.${missing.length ? ` (연결 가능한 사진·파일 ${missing.length}개 안내 표시)` : ''}`,
      };
    });
  }

  // .zip 파일: 현재 E.assets 를 절대 먼저 비우지 않고 임시 경로에서 inspect_zip_for_import 먼저 수행!
  const bytes = new Uint8Array(await file.arrayBuffer());
  const tempPath = await E.writeTemp(file.name, bytes);
  let inspectRes;
  try {
    inspectRes = JSON.parse(await E.call('inspect_zip_for_import', tempPath, chosenEntry || ''));
  } catch (err) {
    try { await E.callJson('discard_staged_zip'); } catch (e) { /* ignore */ }
    hooks.toast('불러오지 못했습니다(기존 작업과 사진은 그대로 보존됨): ' + (err.message || err), 'bad');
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
      hooks.toast(`ZIP 안에 행사 원고가 ${inspectRes.candidates.length}개 있어 임의로 고르지 않았습니다. 목록에서 열 행사를 선택해 주세요.`, 'warn');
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
    // site_url 로부터 배포 대상 저장소 추론 보조(기존 기록이 없을 때만)
    if (parsedData.site_url) {
      const mGhIo = /^https:\/\/([A-Za-z0-9-]+)\.github\.io\/([A-Za-z0-9._-]+)\/?/i.exec(String(parsedData.site_url).trim());
      if (mGhIo) {
        const curRec = getIsolatedDeployRecord(parsedData).rec;
        if (!curRec.owner && !curRec.repo) {
          updateIsolatedDeployRecord(parsedData, {
            owner: mGhIo[1],
            repo: mGhIo[2],
            branch: 'main',
            adminUrl: `https://github.com/${mGhIo[1]}/${mGhIo[2]}`,
            expectedPublicUrl: `https://${mGhIo[1]}.github.io/${mGhIo[2]}/`,
            confirmedPublicUrl: parsedData.site_url,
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
      toastMsg: `${inspectRes.zip_kind_ko}에서 행사와 파일 ${stagedAssets.length}개를 안전하게 복원했습니다.`,
    };
  });
}

// 공개 주소로 열기 (§4.4: 관리 주소 vs 공개 주소 엄격 구분, 스튜디오 제작 사이트만 기본 복원, 복원/재확인 항목 요약, 차단 시 ZIP 안내)
export async function importProjectFromPublicUrlAtomically(rawUrl, hooks) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    hooks.toast('공개된 행사 홈페이지 주소를 입력해 주세요 (예: https://조직이름.github.io/행사명/).', 'bad');
    return { ok: false, error: 'empty_url' };
  }

  // GitHub 관리 주소(github.com/owner/repo) 구분 및 친절한 전환 안내!
  const repoTry = parseGithubRepoUrl(trimmed);
  if (repoTry.ok || /^https?:\/\/(?:www\.)?github\.com\//i.test(trimmed)) {
    const hintPub = repoTry.ok ? repoTry.expectedPublicUrl : 'https://조직이름.github.io/저장소명/';
    hooks.toast(
      `입력하신 주소는 GitHub 코드 관리 주소(github.com)입니다. 참가자용 공개 주소(예: ${hintPub})를 넣거나, GitHub 화면의 [Code → Download ZIP]을 받아 [파일에서 열기]로 올려 주세요.`,
      'bad'
    );
    return { ok: false, code: 'ADMIN_REPO_URL_REJECTED', suggestedPublicUrl: repoTry.ok ? repoTry.expectedPublicUrl : '' };
  }

  let base;
  try {
    const withProto = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : 'https://' + trimmed;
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

  // 기존 원고를 건드리지 않고 먼저 원격 conference.json / index.html#site-data 와 assets 를 메모리로 수집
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
    } catch (e) { /* try index.html next */ }

    if (!fetchedData) {
      const rHtml = await fetch(base.href, { credentials: 'omit', cache: 'no-cache' });
      if (!rHtml.ok) {
        throw new Error(`해당 주소에서 HTTP ${rHtml.status} 응답이 반환되었습니다. 주소 대소문자와 게시 상태를 확인하거나 보관해 둔 ZIP 파일로 열어 주세요.`);
      }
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
          error: '이 주소에서는 학회 디자인 스튜디오 원고(conference.json)를 찾지 못했습니다. 수정용 백업 ZIP으로 열거나, 다른 도구로 만든 사이트라면 아래 [외부 사이트 AI 분석(선택)]을 이용해 주세요.',
        };
      }
    }
  } catch (netErr) {
    return {
      ok: false,
      code: 'CORS_OR_NETWORK_BLOCKED',
      error: '원격 사이트의 보안 정책(CORS) 또는 연결 문제로 주소를 직접 읽지 못했습니다. 기존 작업은 그대로 유지되며, [파일에서 열기]에서 수정용 백업 ZIP 또는 GitHub Download ZIP으로 바로 열 수 있습니다.',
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
      downloadedAssets.push({
        path: ref,
        bytes: u8,
        type: ar.headers.get('content-type') || '',
        name: ref.split('/').pop(),
      });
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
        adminUrl: `https://github.com/${mGhIo[1]}/${mGhIo[2]}`,
        expectedPublicUrl: `https://${mGhIo[1]}.github.io/${mGhIo[2]}/`,
        confirmedPublicUrl: base.href,
      }, { owner: mGhIo[1], repo: mGhIo[2], branch: 'main' });
    }
    const restored = [
      `원고 출처: ${sourceKind}`,
      `행사명·일시·장소 및 일정 ${(fetchedData.program || []).length}일`,
      `접근 가능한 사진·첨부 ${downloadedAssets.length}개 복원`,
    ];
    const recheck = [
      '공개 페이지에는 평문 이메일·비공개 메모(_todo)·미승인 시안 사진이 들어 있지 않습니다(기존 보호 이메일은 건드리지 않으면 그대로 유지됨).',
    ];
    if (skippedAssets.length > 0) {
      recheck.push(`원격에서 가져오지 못한 파일 ${skippedAssets.length}개(${skippedAssets.join(', ')})는 필요 시 파일을 다시 연결해 주세요.`);
    }
    return {
      data: fetchedData,
      assets: downloadedAssets,
      kindKo: `공개 홈페이지 주소 복원 (${base.host})`,
      restoredItems: restored,
      recheckItems: recheck,
      toastMsg: `공개 주소에서 홈페이지와 자산 ${downloadedAssets.length}개를 복원했습니다.`,
    };
  });
}

// '복사해서 새 행사 만들기' (§4.7: 원본 보존, 새 내부 ID 발급, 배포 대상·게시 승인·진행 기록 초기화, 기존 신청 주소 재확인 표시)
export async function duplicateAsNewEventProject(hooks) {
  const curData = cloneJson(hooks.getCurrentData());
  const curAssets = E.snapshotCurrentAssets();
  const oldTitleKo = tl(curData.title).trim() || curData.slug || '기존 행사';
  const oldRegUrl = String((curData.registration && (curData.registration.form_url || curData.registration.endpoint)) || '').trim();

  // 원본을 먼저 현재 상태로 안전하게 저장해 보존
  try { await saveProjectToVault(curData, curAssets); } catch (e) { /* keep going */ }

  const cloned = cloneJson(curData);
  cloned._project_id = mintProjectId();
  if (cloned.title && typeof cloned.title === 'object') {
    cloned.title.ko = `${oldTitleKo} (복사본)`;
  } else {
    cloned.title = { ko: `${oldTitleKo} (복사본)`, en: '' };
  }
  if (cloned.slug) {
    cloned.slug = `${cloned.slug}-copy`.replace(/[^a-z0-9-]/g, '').slice(0, 48);
  }
  // 원래 배포 주소·포스터 QR 검증 해시·현장 인쇄물 발주 승인·참가자 명단 초기화
  cloned.site_url = '';
  cloned.participants = [];
  if (cloned.poster && typeof cloned.poster === 'object') {
    delete cloned.poster.qr_verified_hash;
  }
  if (cloned.signage && Array.isArray(cloned.signage.items)) {
    cloned.signage.items.forEach((it) => {
      it.sizeSource = 'example';
      it.approval = { content: false, rights: false, venue: false, proof: false };
    });
  }
  if (cloned.artwork_manifest && typeof cloned.artwork_manifest === 'object') {
    cloned.artwork_manifest.design_approval_status = 'pending';
  }
  if (oldRegUrl) {
    cloned._reg_url_recheck_needed = oldRegUrl;
  }

  return executeAtomicProjectSwitch(hooks, async () => ({
    data: cloned,
    assets: curAssets,
    forceNewProjectId: false, // already minted above
    isClone: true,
    needsRegUrlRecheck: Boolean(oldRegUrl),
    kindKo: '기존 행사에서 복사한 새 행사',
    restoredItems: ['원본 행사는 [최근 작업]에 그대로 보존됨', '새 프로젝트 고유 ID 발급 완료', '원래 GitHub 배포 대상·게시 승인 상태 초기화 완료'],
    recheckItems: oldRegUrl
      ? [`기존 행사의 신청 주소(${oldRegUrl})가 남아 있습니다. 예전 응답 시트로 신청이 섞이지 않도록 새 설문 주소로 바꾸거나 확인해 주세요.`]
      : ['새 행사의 날짜·장소와 공개 주소를 확인해 주세요.'],
    toastMsg: '원본 행사를 보존하고 새 행사 사본을 만들었습니다(배포 대상 초기화됨).',
  }));
}

function formatSavedTimeKo(iso) {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return '';
  }
}

export function renderEntryModeHeader(hooks) {
  const { getCurrentData, isBlankFn, onSwitchTrack, onResumeLatest, onDownloadRecoveryBackup } = hooks;
  const cur = getCurrentData() || {};
  const blank = isBlankFn(cur);
  const latest = projectUiState.recentProjectsCache[0] || null;
  const curTitle = (tl(cur.title) || cur.slug || '').split('\n')[0].trim();

  const wrap = h('div', { class: 'entry-track-header', id: 'entry-track-header' });

  // 저장 실패 시 절대 '저장됨'이라 속이지 않고 복구용 다운로드를 즉시 노출 (§4.2, §7.2)
  if (projectUiState.lastSaveError) {
    wrap.appendChild(h('div', { class: 'msg bad', id: 'save-failure-recovery-banner', role: 'alert', style: 'margin-bottom:10px' }, [
      h('div', { style: 'font-weight:700;margin-bottom:4px', text: `브라우저 자동 저장 실패: ${projectUiState.lastSaveError}` }),
      h('div', { style: 'font-size:12.5px;margin-bottom:6px', text: '현재 편집 중인 화면과 원고는 메모리에 그대로 유지되고 있습니다. 작업 손실을 막기 위해 아래 버튼으로 수정용 백업 파일을 컴퓨터에 내려받아 두세요.' }),
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-download-recovery-backup',
        text: '복구용 수정 백업 ZIP 내려받기',
        onclick: () => onDownloadRecoveryBackup && onDownloadRecoveryBackup(),
      }),
    ]));
  }

  // 좌측 맨 위: '새 홈페이지 만들기'와 '기존 홈페이지 수정'을 같은 크기와 비중(1:1 그리드)으로 나란히 배치 (§3.1)
  const isNew = projectUiState.entryTrack !== 'edit';
  wrap.appendChild(h('div', { class: 'entry-two-cards', role: 'tablist', 'aria-label': '작업 시작 방식 선택' }, [
    h('button', {
      type: 'button',
      role: 'tab',
      id: 'btn-entry-new-site',
      class: 'entry-track-btn' + (isNew ? ' is-active' : ''),
      'aria-selected': isNew ? 'true' : 'false',
      onclick: () => onSwitchTrack('new'),
    }, [
      h('span', { class: 'entry-track-title', text: '새 홈페이지 만들기' }),
      h('span', { class: 'entry-track-desc', text: '행사 형태 → 전체 디자인 → 대표 사진 순으로 바로 만듭니다' }),
    ]),
    h('button', {
      type: 'button',
      role: 'tab',
      id: 'btn-entry-edit-site',
      class: 'entry-track-btn' + (!isNew ? ' is-active' : ''),
      'aria-selected': !isNew ? 'true' : 'false',
      onclick: () => onSwitchTrack('edit'),
    }, [
      h('span', { class: 'entry-track-title', text: '기존 홈페이지 수정' }),
      h('span', { class: 'entry-track-desc', text: '최근 작업·백업 ZIP·공개 주소에서 열어 바뀐 곳만 고칩니다' }),
    ]),
  ]));

  // 최근 초안이 있으면 '마지막 작업 이어서'에 행사명과 저장 시각 표시 (§3.1; 이미 수정 허브가 열려 있을 때는 중복 배너 생략)
  const resumeTargetTitle = !blank ? curTitle : (latest ? latest.titleKo : '');
  const resumeTargetTime = !blank ? formatSavedTimeKo(hooks.getSavedAt && hooks.getSavedAt()) : (latest ? formatSavedTimeKo(latest.savedAt) : '');
  const hideRedundantResume = (projectUiState.entryTrack === 'edit' && projectUiState.editHubActive);
  if (resumeTargetTitle && !hideRedundantResume) {
    wrap.appendChild(h('div', { class: 'entry-resume-bar', id: 'entry-resume-bar' }, [
      h('div', { class: 'entry-resume-meta' }, [
        h('span', { class: 'entry-resume-tag', text: '마지막 작업 이어서' }),
        h('b', { class: 'entry-resume-title', text: resumeTargetTitle }),
        resumeTargetTime ? h('span', { class: 'entry-resume-time', text: `· ${resumeTargetTime} 저장` }) : null,
      ]),
      h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        id: 'btn-resume-latest-draft',
        text: projectUiState.editHubActive ? '현재 작업 계속 수정' : '이어서 수정하기 →',
        onclick: () => onResumeLatest && onResumeLatest(latest),
      }),
    ]));
  }

  return wrap;
}

export function renderExistingSiteOpenPanel(hooks) {
  const { toast, rerender, onOpenExternalAiUrlModal } = hooks;
  const box = h('section', { class: 'reedit-open-panel', id: 'reedit-open-panel', 'aria-label': '기존 홈페이지 불러오기' });

  // 1) 최근 작업 목록 (§4.1: 행사명·대표 썸네일·마지막 저장일·게시 상태)
  const recents = projectUiState.recentProjectsCache || [];
  const recentSec = h('div', { class: 'box reedit-subbox', id: 'reedit-recent-box' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, [
      h('h3', { style: 'margin:0;font-size:15px', text: `1. 최근 작업 (${recents.length}건)` }),
      projectUiState.editBaselineData ? h('button', {
        type: 'button',
        class: 'mini',
        id: 'btn-return-active-reedit-hub',
        text: '방금 열었던 수정 화면으로 돌아가기 →',
        onclick: () => {
          projectUiState.editHubActive = true;
          rerender();
        },
      }) : null,
    ]),
    h('p', { class: 'f-help', style: 'margin:4px 0 10px', text: '이 브라우저에서 작업했던 행사입니다. 누르면 원래 표지와 사진을 그대로 유지한 채 수정 화면을 엽니다.' }),
  ]);

  if (recents.length === 0) {
    recentSec.appendChild(h('div', { class: 'reedit-empty-note', text: '이 브라우저에 저장된 최근 행사가 아직 없습니다. 아래 [2. 파일에서 열기] 또는 [3. 공개 주소로 열기]를 이용해 주세요.' }));
  } else {
    const listEl = h('div', { class: 'reedit-recent-grid', id: 'reedit-recent-list' });
    recents.slice(0, 8).forEach((item) => {
      const card = h('div', { class: 'reedit-recent-card', 'data-project-id': item.projectId }, [
        h('div', { class: 'reedit-recent-thumb' }, [
          item.thumbDataUrl
            ? h('img', { src: item.thumbDataUrl, alt: '' })
            : h('span', { class: 'reedit-thumb-monogram', text: (item.titleKo || '학회').slice(0, 2) }),
        ]),
        h('div', { class: 'reedit-recent-body' }, [
          h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
            h('b', { class: 'reedit-recent-title', text: item.titleKo }),
            h('span', { class: `badge ${item.deployClass === 'ok' ? 'ok' : (item.deployClass === 'warn' ? 'warn' : '')}`, text: item.deployLabel }),
          ]),
          h('div', { class: 'reedit-recent-meta', text: [item.datesText, item.venueText, formatSavedTimeKo(item.savedAt) && `${formatSavedTimeKo(item.savedAt)} 저장`].filter(Boolean).join(' · ') }),
        ]),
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
                kindKo: '이 브라우저의 최근 작업',
                restoredItems: [`행사명(${proj.titleKo})`, `사진·첨부 ${assets.length}개`],
                recheckItems: [],
                toastMsg: `"${proj.titleKo}" 작업을 열었습니다. 바뀐 항목만 바로 수정하세요.`,
              };
            });
          },
        }),
      ]);
      listEl.appendChild(card);
    });
    recentSec.appendChild(listEl);
  }
  box.appendChild(recentSec);

  // 2) 파일에서 열기 (§4.3: 수정용 백업 ZIP 최우선 추천 + 인수인계 ZIP·원본 JSON·게시용 ZIP·GitHub Download ZIP 자동 구분)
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
      h('h3', { style: 'margin:0;font-size:15px', text: '2. 파일에서 열기' }),
      h('span', { class: 'badge ok', text: '수정용 백업 ZIP 권장' }),
    ]),
    h('p', { class: 'f-help', style: 'margin:4px 0 10px', text: '보관해 둔 수정용 백업(내부 인수인계) ZIP을 올리면 사진·이메일·메모까지 한 번에 복원됩니다. 원본 conference.json, 게시용 ZIP, GitHub [Code → Download ZIP]도 자동으로 구분해 엽니다.' }),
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
      h('span', { class: 'f-help', text: '또는 여기에 ZIP / conference.json 파일을 끌어다 놓으세요 (불러오기 성공 전까지 현재 작업은 지워지지 않습니다)' }),
      fileInput,
    ]),
  ]);

  // 복수 원고 ZIP 감지 시 임의 선택하지 않고 사용자에게 선택 목록 표시 (§4.5)
  if (projectUiState.pendingMultiZip) {
    const pm = projectUiState.pendingMultiZip;
    const chooser = h('div', { class: 'msg warn', id: 'reedit-multi-zip-chooser', style: 'margin-top:10px' }, [
      h('b', { text: `"${pm.fileName}" 안에 행사 원고가 ${pm.candidates.length}개 들어 있습니다. 열 행사를 선택해 주세요:` }),
      h('div', { style: 'display:flex;flex-direction:column;gap:6px;margin-top:8px' },
        pm.candidates.map((cand) => h('div', { class: 'row', style: 'justify-content:space-between;background:#fff;padding:6px 10px;border-radius:8px;border:1px solid var(--line)' }, [
          h('span', { style: 'font-size:13px', text: `${cand.title_ko} (${cand.entry})` }),
          h('button', {
            type: 'button',
            class: 'btn-sm',
            'data-multi-entry': cand.entry,
            text: '이 행사 열기',
            onclick: async () => {
              if (pm.fileRef) {
                await importProjectFromFileAtomically(pm.fileRef, hooks, cand.entry);
              }
            },
          }),
        ]))
      ),
      h('div', { style: 'margin-top:8px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-cancel-multi-zip',
          text: '취소 (기존 작업 그대로 유지)',
          onclick: async () => {
            projectUiState.pendingMultiZip = null;
            try { await E.callJson('discard_staged_zip'); } catch (e) { /* ignore */ }
            rerender();
            toast('ZIP 불러오기를 취소했습니다. 기존 작업과 사진은 그대로 유지됩니다.');
          },
        }),
      ]),
    ]);
    fileSec.appendChild(chooser);
  }
  box.appendChild(fileSec);

  // 3) 공개 주소로 열기 (§4.4: 스튜디오 제작 공개 페이지 복원, 관리 주소 차단, 차단 시 ZIP 유도, 외부 사이트 AI 분석 별도 분리)
  const urlInp = h('input', {
    type: 'url',
    class: 'f-input',
    id: 'input-reedit-public-url',
    placeholder: 'https://조직이름.github.io/행사명/',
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
          const fb = h('div', { class: 'msg warn' }, [
            h('div', { text: res.error }),
            h('div', { class: 'row', style: 'gap:6px;margin-top:8px;flex-wrap:wrap' }, [
              res.suggestedPublicUrl ? h('button', {
                type: 'button',
                class: 'btn-sm',
                text: `예상 공개 주소(${res.suggestedPublicUrl})로 다시 시도`,
                onclick: () => { urlInp.value = res.suggestedPublicUrl; urlBtn.click(); },
              }) : null,
              h('button', {
                type: 'button',
                class: 'btn-sm ghost',
                text: '파일에서 열기(ZIP 업로드)로 이동 ↑',
                onclick: () => fileInput.click(),
              }),
            ]),
          ]);
          urlFeedback.appendChild(fb);
        }
      } finally {
        urlBtn.disabled = false;
      }
    },
  });
  urlInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); urlBtn.click(); }
  });

  const urlSec = h('div', { class: 'box reedit-subbox', id: 'reedit-url-box' }, [
    h('h3', { style: 'margin:0;font-size:15px', text: '3. 공개 주소로 열기' }),
    h('p', { class: 'f-help', style: 'margin:4px 0 10px', text: '이미 인터넷에 공개된 학회 홈페이지 주소(github.io 등)에서 공개 원고와 사진을 가져옵니다. GitHub 코드 관리 주소(github.com)가 아닌 참가자용 주소를 넣어 주세요.' }),
    h('div', { class: 'key-row' }, [urlInp, urlBtn]),
    urlFeedback,
    onOpenExternalAiUrlModal ? h('details', { style: 'margin-top:10px' }, [
      h('summary', { style: 'font-size:12.5px;color:var(--muted);cursor:pointer', text: '이 스튜디오로 만들지 않은 외부 웹사이트 글을 AI로 읽어 초안 만들기 (선택 · API 키 필요)' }),
      h('div', { style: 'margin-top:8px' }, [onOpenExternalAiUrlModal()]),
    ]) : null,
  ]);
  box.appendChild(urlSec);

  return box;
}

export function renderReeditHubPanel(hooks) {
  const {
    getCurrentData,
    rerender,
    toast,
    onRevertToBaseline,
    onSaveModifiedBackupZip,
    onToggleCompareBefore,
    renderSectionEditor,
    onConnectMissingAssetFiles,
  } = hooks;

  const cur = getCurrentData() || {};
  const base = projectUiState.editBaselineData || cur;
  const diffs = computeManuscriptDiffSummary(base, cur);
  const { rec } = getIsolatedDeployRecord(cur);
  const hasPublishedTarget = Boolean(rec && (rec.owner || rec.confirmedPublicUrl || cur.site_url));
  const titleKo = (tl(cur.title) || cur.slug || '불러온 홈페이지').split('\n')[0].trim();

  const wrap = h('section', { class: 'reedit-hub-panel', id: 'reedit-hub-panel', 'aria-label': '기존 홈페이지 수정 허브' });

  // 상단 현재 상태 + 다른 행사 열기 전환
  let statusBadgeText = '불러온 원본과 동일';
  let statusBadgeCls = 'ok';
  if (projectUiState.editBaselineSavedLocally) {
    statusBadgeText = '수정본 저장됨 · 재게시 필요';
    statusBadgeCls = 'warn';
  } else if (diffs.length > 0) {
    statusBadgeText = `수정 중 (${diffs.length}개 변경 · 재게시 필요)`;
    statusBadgeCls = 'warn';
  }

  wrap.appendChild(h('div', { class: 'box reedit-hub-top' }, [
    h('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap' }, [
      h('div', {}, [
        h('div', { class: 'row', style: 'gap:6px;align-items:center;flex-wrap:wrap' }, [
          h('span', { class: 'entry-resume-tag', text: '기존 홈페이지 수정 중' }),
          h('span', { class: `badge ${statusBadgeCls}`, id: 'reedit-status-badge', text: statusBadgeText }),
        ]),
        h('h2', { style: 'margin:6px 0 2px;font-size:19px', text: titleKo }),
        hasPublishedTarget
          ? h('div', { class: 'f-help', style: 'margin:0', text: `연결된 게시 주소: ${rec.confirmedPublicUrl || rec.expectedPublicUrl || cur.site_url || `${rec.owner}/${rec.repo}`} (편집기 저장만으로는 인터넷 공개본이 바뀌지 않으며, 재게시 후 반영됩니다)` })
          : h('div', { class: 'f-help', style: 'margin:0', text: '수정을 마친 뒤 백업 ZIP으로 저장하거나 GitHub 주소에 게시할 수 있습니다.' }),
      ]),
      h('div', { class: 'row', style: 'gap:6px' }, [
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-reedit-open-another',
          text: '다른 기존 홈페이지 열기',
          onclick: () => {
            projectUiState.editHubActive = false;
            projectUiState.entryTrack = 'edit';
            rerender();
          },
        }),
        h('button', {
          type: 'button',
          class: 'btn-sm ghost',
          id: 'btn-reedit-switch-new',
          text: '새 홈페이지 만들기',
          onclick: () => hooks.onSwitchTrack && hooks.onSwitchTrack('new'),
        }),
      ]),
    ]),

    // 수정 작업 5대 실행 막대 (§4.7, §4.8: 수정 전과 비교 · 되돌리기 · 수정본 저장 · 복사해서 새 행사 만들기 · 같은 주소에 다시 게시)
    h('div', { class: 'reedit-toolbar', id: 'reedit-action-bar' }, [
      h('button', {
        type: 'button',
        class: 'btn-sm' + (projectUiState.comparingBeforeEdit ? '' : ' ghost'),
        id: 'btn-reedit-compare',
        'aria-pressed': projectUiState.comparingBeforeEdit ? 'true' : 'false',
        disabled: diffs.length === 0 && !projectUiState.comparingBeforeEdit ? true : null,
        text: projectUiState.comparingBeforeEdit ? '✓ 수정 전 화면 보는 중 (클릭 시 수정본 보기)' : '수정 전과 비교',
        onclick: () => onToggleCompareBefore && onToggleCompareBefore(),
      }),
      h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        id: 'btn-reedit-revert',
        disabled: diffs.length === 0 ? true : null,
        text: '되돌리기',
        onclick: () => onRevertToBaseline && onRevertToBaseline(),
      }),
      h('button', {
        type: 'button',
        class: 'btn-sm',
        id: 'btn-reedit-save',
        text: '수정본 저장 (백업 ZIP)',
        onclick: () => onSaveModifiedBackupZip && onSaveModifiedBackupZip(),
      }),
      h('button', {
        type: 'button',
        class: 'btn-sm ghost',
        id: 'btn-reedit-duplicate',
        text: '복사해서 새 행사 만들기',
        onclick: () => duplicateAsNewEventProject(hooks),
      }),
      h('button', {
        type: 'button',
        class: 'btn',
        id: 'btn-reedit-republish',
        style: 'background:var(--ink);border-color:var(--ink)',
        text: '같은 주소에 다시 게시 →',
        onclick: () => {
          projectUiState.editSection = 'republish';
          rerender();
        },
      }),
    ]),

    diffs.length > 0 ? h('div', { class: 'reedit-diff-chips', id: 'reedit-diff-summary' }, [
      h('b', { text: '변경된 항목: ' }),
      h('span', { text: diffs.join(' · ') }),
    ]) : null,
  ]));

  // 복원 요약 / 다시 확인할 항목 / JSON 누락 사진 추가 연결 / 복제 행사 신청 주소 재확인 안내 (§4.3, §4.4, §4.7)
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
        if (files.length && onConnectMissingAssetFiles) {
          await onConnectMissingAssetFiles(files, liveMissing);
        }
      },
    });

    wrap.appendChild(h('div', { class: 'box reedit-restore-report', id: 'reedit-restore-report' }, [
      h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, [
        h('b', { style: 'font-size:13.5px', text: `불러오기 점검 요약 (${(notice && notice.kindKo) || '기존 원고'})` }),
        notice ? h('button', {
          type: 'button',
          class: 'mini',
          text: '안내 접기',
          onclick: () => { projectUiState.lastImportNotice = null; rerender(); },
        }) : null,
      ]),
      notice && notice.restoredItems && notice.restoredItems.length ? h('div', { style: 'font-size:12.5px;margin-top:6px;color:#0f5132' }, [
        h('b', { text: '복원된 항목: ' }),
        notice.restoredItems.join(' · '),
      ]) : null,
      notice && notice.recheckItems && notice.recheckItems.length ? h('div', { style: 'font-size:12.5px;margin-top:4px;color:#7c2d12' }, [
        h('b', { text: '다시 확인할 항목: ' }),
        notice.recheckItems.join(' '),
      ]) : null,
      liveMissing.length > 0 ? h('div', { class: 'msg warn', style: 'margin-top:8px' }, [
        h('div', { text: `원고에 적힌 사진·첨부 파일 중 아직 연결되지 않은 파일 ${liveMissing.length}개(${liveMissing.join(', ')})가 있습니다. 다른 행사의 사진을 임의로 넣지 않았으니 해당 원본 파일을 선택해 연결해 주세요.` }),
        h('div', { style: 'margin-top:6px' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-connect-missing-assets',
            text: '누락된 사진·파일 추가로 연결하기',
            onclick: () => missingInput.click(),
          }),
          missingInput,
        ]),
      ]) : null,
      cur._reg_url_recheck_needed ? h('div', { class: 'msg warn', id: 'clone-reg-recheck-banner', style: 'margin-top:8px' }, [
        h('div', { text: `복사한 이전 행사의 신청 주소(${cur._reg_url_recheck_needed})가 그대로 들어 있습니다. 새 행사 응답 시트와 섞이지 않도록 반드시 확인해 주세요.` }),
        h('div', { class: 'row', style: 'gap:6px;margin-top:6px' }, [
          h('button', {
            type: 'button',
            class: 'btn-sm',
            id: 'btn-clone-clear-old-reg',
            text: '이전 신청 주소 비우고 새로 입력하기',
            onclick: () => {
              if (cur.registration) {
                cur.registration.form_url = '';
                cur.registration.endpoint = '';
              }
              delete cur._reg_url_recheck_needed;
              projectUiState.editSection = 'registration';
              hooks.onMutateData && hooks.onMutateData('이전 신청 주소를 비웠습니다. 새 신청 주소를 입력해 주세요.');
            },
          }),
          h('button', {
            type: 'button',
            class: 'btn-sm ghost',
            text: '이 신청 주소 계속 사용 확인',
            onclick: () => {
              delete cur._reg_url_recheck_needed;
              hooks.onMutateData && hooks.onMutateData('신청 주소 유지가 확인되었습니다.');
            },
          }),
        ]),
      ]) : null,
    ]));
  }

  // '어디를 수정하시겠어요?' 5대 바로가기 선택 카드 + 같은 주소 재게시 탭 (§4.6)
  const sections = [
    ['basic', '행사명·일시·장소', '강의실 호수, 날짜, 기관명, 문의처 수정'],
    ['schedule', '일정·연사', '시간표 시각, 발표자, 초록, 발표자료 수정'],
    ['registration', '참가 신청', '접수 상태, 마감일, 신청 링크 변경'],
    ['notices', '공지', '장소 변경 등 상단 긴급·일반 공지 추가'],
    ['design', '사진·디자인', '기존 표지 유지 또는 대표 사진·배색 교체'],
    ['republish', '같은 주소에 다시 게시', '변경·삭제 파일 확인 및 기존 저장소 재업로드'],
  ];

  const pickerBox = h('div', { class: 'box reedit-section-picker' }, [
    h('h3', { style: 'margin:0 0 8px;font-size:15.5px', text: '어디를 수정하시겠어요?' }),
    h('div', { class: 'reedit-sec-grid', role: 'tablist', 'aria-label': '수정할 영역 선택' },
      sections.map(([sid, stitle, sdesc]) => {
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
            rerender();
          },
        }, [
          h('b', { text: stitle }),
          h('span', { text: sdesc }),
        ]);
      })
    ),
  ]);
  wrap.appendChild(pickerBox);

  // 선택된 영역의 실제 편집 폼 렌더링 (신규 제작 마법사 순서를 강제하지 않고 해당 섹션만 깔끔하게 표시)
  const editorContainer = h('div', { class: 'reedit-active-editor', id: `reedit-editor-${projectUiState.editSection}` });
  if (typeof renderSectionEditor === 'function') {
    renderSectionEditor(projectUiState.editSection, editorContainer);
  }
  wrap.appendChild(editorContainer);

  return wrap;
}

export function refreshReeditToolbarLive(currentData) {
  if (!projectUiState.editHubActive) return;
  const topBox = document.querySelector('.reedit-hub-top');
  if (!topBox) return;
  const base = projectUiState.editBaselineData || currentData;
  const diffs = computeManuscriptDiffSummary(base, currentData);
  const badge = document.getElementById('reedit-status-badge');
  if (badge) {
    if (projectUiState.editBaselineSavedLocally) {
      badge.className = 'badge warn';
      badge.textContent = '수정본 저장됨 · 재게시 필요';
    } else if (diffs.length > 0) {
      badge.className = 'badge warn';
      badge.textContent = `수정 중 (${diffs.length}개 변경 · 재게시 필요)`;
    } else {
      badge.className = 'badge ok';
      badge.textContent = '불러온 원본과 동일';
    }
  }
  const cmpBtn = document.getElementById('btn-reedit-compare');
  if (cmpBtn) cmpBtn.disabled = (diffs.length === 0 && !projectUiState.comparingBeforeEdit);
  const revBtn = document.getElementById('btn-reedit-revert');
  if (revBtn) revBtn.disabled = (diffs.length === 0);

  let diffEl = document.getElementById('reedit-diff-summary');
  if (diffs.length > 0) {
    if (!diffEl) {
      diffEl = h('div', { class: 'reedit-diff-chips', id: 'reedit-diff-summary' });
      topBox.appendChild(diffEl);
    }
    diffEl.innerHTML = '';
    diffEl.appendChild(h('b', { text: '변경된 항목: ' }));
    diffEl.appendChild(h('span', { text: diffs.join(' · ') }));
  } else if (diffEl) {
    diffEl.remove();
  }
}
