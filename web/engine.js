// 브라우저 안 파이썬(Pyodide) 또는 로컬 루프백 서버(scripts/studio_server.py) 준비와 저장소 스크립트 호출,
// 현재 행사에 참조된 파일(assets) 보관.
// 공용 로컬 사진 갤러리(conf-studio-shared-gallery-v2)와는 별도 DB(conf-builder)로 분리되어 있다.

export const PYODIDE_VERSION = '0.29.5';
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

let py = null;
let bridge = null;
let nativeSessionToken = '';
let useNativeServer = false;
let manifest = null;
let booting = null;

// ---------- 현재 행사 자산(assets): 메모리 + IndexedDB(conf-builder) ----------
export const assets = new Map(); // 'assets/hero.jpg' -> { bytes: Uint8Array, type, name }

const DB_NAME = 'conf-builder';
function idb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('assets');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (e) { reject(e); }
  });
}
async function idbDo(mode, fn) {
  try {
    const db = await idb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('assets', mode);
      const store = tx.objectStore('assets');
      const r = fn(store);
      tx.oncomplete = () => resolve(r && r.result);
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) { return undefined; }
}

function uint8ToBase64(u8) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function syncNativeAsset(action, path, bytes = null) {
  if (!useNativeServer || !nativeSessionToken) return;
  const payload = { action, path };
  if (action === 'put' && bytes) payload.bytes_b64 = uint8ToBase64(bytes);
  const r = await fetch('/api/bridge/asset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Studio-Session': nativeSessionToken },
    body: JSON.stringify(payload),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({}));
    throw new Error(err.error || `자산 동기화 실패 (${r.status})`);
  }
}

export async function loadSavedAssets() {
  try {
    const db = await idb();
    await new Promise((resolve) => {
      const tx = db.transaction('assets', 'readonly');
      const req = tx.objectStore('assets').openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) { assets.set(c.key, c.value); c.continue(); } else resolve();
      };
      req.onerror = () => resolve();
    });
  } catch (e) { /* 저장소를 쓸 수 없으면 비어 있는 채로 시작 */ }
  return assets;
}

export async function putAsset(path, bytes, type, name) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const rec = { bytes: u8, type: type || '', name: name || path.split('/').pop() };
  assets.set(path, rec);
  if (py) writeAssetToFs(path, u8);
  if (useNativeServer) await syncNativeAsset('put', path, u8);
  await idbDo('readwrite', (s) => s.put(rec, path));
}

export async function deleteAsset(path) {
  const prev = assets.get(path);
  if (prev && prev._url) {
    try { URL.revokeObjectURL(prev._url); } catch (e) { /* ignore */ }
  }
  assets.delete(path);
  if (py) { try { py.FS.unlink('/work/' + path); } catch (e) { /* 없으면 무시 */ } }
  if (useNativeServer) { try { await syncNativeAsset('delete', path); } catch (e) { /* ignore */ } }
  await idbDo('readwrite', (s) => s.delete(path));
}

export async function clearAssets() {
  for (const p of Array.from(assets.keys())) await deleteAsset(p);
}

export function assetUrl(path) {
  const a = assets.get(path);
  if (!a) return '';
  if (!a._url) a._url = URL.createObjectURL(new Blob([a.bytes], { type: a.type || 'application/octet-stream' }));
  return a._url;
}

function writeAssetToFs(path, bytes) {
  const full = '/work/' + path;
  py.FS.mkdirTree(full.slice(0, full.lastIndexOf('/')));
  py.FS.writeFile(full, bytes);
}

// ---------- 엔진 준비 (로컬 루프백 서버 우선 → 정적 호스팅 시 Pyodide 폴백) ----------
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('스크립트를 불러오지 못했습니다: ' + src));
    document.head.appendChild(s);
  });
}

export function getManifest() { return manifest; }
export function isReady() { return Boolean(useNativeServer || bridge); }
export function isNativeServerMode() { return useNativeServer; }
export function getNativeSessionToken() { return nativeSessionToken; }

export function start(onStatus) {
  if (!booting) booting = boot(onStatus || (() => {})).catch((e) => { booting = null; throw e; });
  return booting;
}

async function tryBootNativeServer() {
  try {
    const ctl = new AbortController();
    const tid = setTimeout(() => ctl.abort(), 650);
    const r = await fetch('/api/session', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(tid);
    if (!r.ok) return false;
    const info = await r.json();
    if (!info || !info.native_bridge || !info.session_token) return false;
    nativeSessionToken = info.session_token;
    useNativeServer = true;
    for (const [p, a] of assets) {
      await syncNativeAsset('put', p, a.bytes);
    }
    return true;
  } catch (e) {
    return false;
  }
}

async function boot(onStatus) {
  onStatus('도구 목록 확인 중…');
  manifest = await (await fetch('web/manifest.json?t=' + Date.now(), { cache: 'no-store' })).json();
  if (await tryBootNativeServer()) {
    onStatus('ready');
    return true;
  }
  onStatus('파이썬 엔진 내려받는 중… (처음 한 번 수십 초 걸릴 수 있습니다)');
  if (!window.loadPyodide) await loadScript(PYODIDE_URL + 'pyodide.js');
  py = await window.loadPyodide({ indexURL: PYODIDE_URL });
  onStatus('도구 파일 준비 중…');
  const v = manifest.version;
  await Promise.all(manifest.files.map(async (f) => {
    const r = await fetch(f + '?v=' + v);
    if (!r.ok) throw new Error(`${f} 를 불러오지 못했습니다 (${r.status})`);
    const full = '/repo/' + f;
    py.FS.mkdirTree(full.slice(0, full.lastIndexOf('/')));
    py.FS.writeFile(full, new Uint8Array(await r.arrayBuffer()));
  }));
  try {
    const r = await fetch(manifest.vendor.segno + '?v=' + v);
    if (r.ok) {
      py.FS.mkdirTree('/work/vendor');
      py.FS.writeFile('/work/vendor/segno.whl', new Uint8Array(await r.arrayBuffer()));
      py.runPython("import zipfile, sys\nzipfile.ZipFile('/work/vendor/segno.whl').extractall('/work/vendor/site')\nsys.path.insert(0, '/work/vendor/site')");
    }
  } catch (e) { console.warn('segno 준비 실패 — QR 없이 진행', e); }
  py.FS.mkdirTree('/work/assets');
  for (const [p, a] of assets) writeAssetToFs(p, a.bytes);
  py.runPython("import sys\nsys.path.insert(0, '/repo/web')\nimport bridge");
  bridge = py.pyimport('bridge');
  onStatus('ready');
  return true;
}

function pyMessage(e) {
  const s = String((e && e.message) || e);
  const lines = s.trim().split('\n').filter(Boolean);
  const last = lines[lines.length - 1] || s;
  return last.replace(/^(\w+Error|SystemExit|Exception):\s*/, '');
}

export async function call(name, ...args) {
  await start();
  if (useNativeServer) {
    const r = await fetch('/api/bridge/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Studio-Session': nativeSessionToken },
      body: JSON.stringify({ name, args }),
    });
    const payload = await r.json().catch(() => ({ ok: false, error: `서버 응답 해석 실패 (${r.status})` }));
    if (!r.ok || !payload.ok) throw new Error(pyMessage(payload.error || `호출 실패 (${r.status})`));
    if (payload.kind === 'bytes') return base64ToUint8(payload.bytes_b64 || '');
    return payload.result;
  }
  let r;
  try { r = bridge[name](...args); } catch (e) { throw new Error(pyMessage(e)); }
  if (r && typeof r.toJs === 'function') { const v = r.toJs(); if (r.destroy) r.destroy(); return v; }
  return r;
}

export async function callJson(name, ...args) {
  return JSON.parse(await call(name, ...args));
}

export async function writeTemp(name, bytes) {
  await start();
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (useNativeServer) {
    return await call('_write_temp', name, uint8ToBase64(u8));
  }
  const safe = name.replace(/[^A-Za-z0-9._-]/g, '_');
  const p = '/work/upload/' + Date.now() + '-' + safe;
  py.FS.mkdirTree('/work/upload');
  py.FS.writeFile(p, u8);
  return p;
}

export async function syncAssetFromFs(path) {
  const bytes = useNativeServer ? await call('_read_asset', path) : py.FS.readFile('/work/' + path);
  const ext = path.split('.').pop().toLowerCase();
  const type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', pdf: 'application/pdf' }[ext] || '';
  await putAsset(path, new Uint8Array(bytes), type);
}

export async function readStagedAssetBytes(path) {
  const bytes = useNativeServer ? await call('_read_staged_asset', path) : py.FS.readFile('/work/_import_stage/' + path);
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}

export function snapshotCurrentAssets() {
  const snap = [];
  for (const [path, rec] of assets.entries()) {
    snap.push({
      path,
      bytes: new Uint8Array(rec.bytes),
      type: rec.type || '',
      name: rec.name || path.split('/').pop(),
    });
  }
  return snap;
}

export async function replaceAllAssetsAtomically(entriesList) {
  await clearAssets();
  for (const item of (entriesList || [])) {
    if (!item || !item.path || !item.bytes) continue;
    const ext = item.path.split('.').pop().toLowerCase();
    const fallbackType = {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
      gif: 'image/gif', svg: 'image/svg+xml', pdf: 'application/pdf', ics: 'text/calendar',
    }[ext] || '';
    await putAsset(item.path, item.bytes, item.type || fallbackType, item.name || item.path.split('/').pop());
  }
}
