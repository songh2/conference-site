import { scopedDbName, applyInstanceOrSessionMeta } from './storage_ns.js';
// 공용 로컬 사진 갤러리 · 사용자 업로드(EXIF 제거) · AI 생성 후보 보관함 (IndexedDB 영구 분리 저장소)
// 행사별 초안(localStorage / conf-builder)과 완전히 분리되어 '새 행사', '예시 불러오기', '선택 해제', 새로고침 후에도 유지된다.

export const SHARED_GALLERY_DB = 'conf-studio-shared-gallery-v2';
const SHARED_GALLERY_VER = 1;
const MAX_ZIP_TOTAL_BYTES = 64 * 1024 * 1024;
const MAX_ZIP_ENTRY_BYTES = 16 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_UPLOAD_PIXELS = 80_000_000;

// 2026-12-15 검증된 브로슈어 8장 공식 명세 (4번 없음, 3번은 괄호 파일명, S01~S10 과 절대 혼합 금지)
export const BROCHURE_B8_CATALOG = [
  {
    id: 'B01',
    filename: '1.webp',
    width: 2048,
    height: 1432,
    sha256: '97d599f8e56bdd01a61a3b5d10094dbcd0775fc38aada3927c82c1a5b2260f99',
    sceneKo: '구름과 관악캠퍼스 전경',
    sceneEn: 'Aerial view of SNU Gwanak campus beneath clouds',
    preserveNoteKo: '하늘과 건물을 함께 남김',
    desktopCrop: [0.0, 0.24, 1.0, 0.96],
    mobileCrop: [0.08, 0.30, 0.92, 0.96],
    preserveBox: [0.05, 0.48, 0.95, 0.95],
    darkUpperSky: false,
  },
  {
    id: 'B02',
    filename: '2.webp',
    width: 2048,
    height: 1366,
    sha256: '410cbab283ec5cdd8d82226dc3f14a080f92035e14996878513ed00e66b4d0f4',
    sceneKo: '해 질 녘 건물과 산책로',
    sceneEn: 'Dusk campus facade and illuminated windows',
    preserveNoteKo: '건물의 가로선을 살림 (미확인 건물명 특정 금지)',
    desktopCrop: [0.0, 0.20, 1.0, 0.89],
    mobileCrop: [0.10, 0.22, 0.78, 0.90],
    preserveBox: [0.14, 0.30, 0.96, 0.82],
    darkUpperSky: false,
  },
  {
    id: 'B03',
    filename: '3 (1).webp',
    width: 2048,
    height: 1152,
    sha256: '8e52f310bee3c0c3366fe71b243a5b0e26b84646d699fc1e8904222e62d969b2',
    sceneKo: '온실의 연구자',
    sceneEn: 'Researchers examining plants inside a glasshouse',
    preserveNoteKo: '인물과 식물을 모두 보존 · 초청 연사로 표시 금지',
    desktopCrop: [0.0, 0.06, 1.0, 0.92],
    mobileCrop: [0.14, 0.08, 0.88, 0.94],
    preserveBox: [0.22, 0.14, 0.82, 0.88],
    darkUpperSky: false,
    forbidSpeakerSlot: true,
  },
  {
    id: 'B05',
    filename: '5.webp',
    width: 2048,
    height: 1378,
    sha256: '6ec287b5091e5e771af2c629c4fc6d6e4c0d9a4726cd9d0925f5a345291d23f7',
    sceneKo: '흰 조형물과 퍼포먼스',
    sceneEn: 'Performers reaching toward white suspended sculpture',
    preserveNoteKo: '손끝과 작품을 보존',
    desktopCrop: [0.0, 0.08, 1.0, 0.92],
    mobileCrop: [0.16, 0.08, 0.84, 0.94],
    preserveBox: [0.20, 0.14, 0.80, 0.86],
    darkUpperSky: false,
  },
  {
    id: 'B06',
    filename: '6.webp',
    width: 2048,
    height: 1021,
    sha256: '7f91ea3c8b42126bbe1060a2d35260f121e40d31c09ca09ba8bf403373346f57',
    sceneKo: '미디어아트 전시장',
    sceneEn: 'Immersive media-art exhibition space',
    preserveNoteKo: '영상 위 글자 겹침 방지',
    desktopCrop: [0.0, 0.0, 1.0, 1.0],
    mobileCrop: [0.04, 0.0, 0.84, 1.0],
    preserveBox: [0.05, 0.10, 0.88, 0.90],
    darkUpperSky: false,
  },
  {
    id: 'B07',
    filename: '7.webp',
    width: 2048,
    height: 1367,
    sha256: '4a9129b963af02443f7d6b31499486c353534871e0d0400861856c2b47831e4b',
    sceneKo: '깃발과 야외 공연',
    sceneEn: 'Outdoor stage performance with university flag',
    preserveNoteKo: '행사 참가자 사진으로 오인 금지',
    desktopCrop: [0.0, 0.10, 1.0, 0.94],
    mobileCrop: [0.08, 0.12, 0.86, 0.94],
    preserveBox: [0.10, 0.18, 0.90, 0.90],
    darkUpperSky: false,
    forbidAttendeeUse: true,
  },
  {
    id: 'B08',
    filename: '8.webp',
    width: 2048,
    height: 1367,
    sha256: 'cb07e4af9b352bb23f89e9e062bc70056d9ab08f989d67a5deeec9b7dcd787bb',
    sceneKo: '별하늘과 관측 돔',
    sceneEn: 'White observatory dome beneath starry night sky',
    preserveNoteKo: '아래쪽 흰색 관측 돔을 보존',
    desktopCrop: [0.0, 0.18, 1.0, 1.0],
    mobileCrop: [0.06, 0.24, 0.88, 1.0],
    preserveBox: [0.17, 0.75, 0.64, 0.99],
    darkUpperSky: true,
  },
  {
    id: 'B09',
    filename: '9.webp',
    width: 2048,
    height: 1322,
    sha256: 'c4b199ccf9f3579b4a4b7f91496e3f4d50b9220e339075e201890e931844b460',
    sceneKo: '정문과 관악산 야경',
    sceneEn: 'Illuminated SNU main gate and Gwanaksan at night',
    preserveNoteKo: '정문과 산의 윤곽을 보존',
    desktopCrop: [0.0, 0.0, 1.0, 0.99],
    mobileCrop: [0.04, 0.04, 0.96, 0.98],
    preserveBox: [0.04, 0.34, 0.96, 0.98],
    darkUpperSky: true,
  },
];

const CATALOG_BY_HASH = new Map(BROCHURE_B8_CATALOG.map((c) => [c.sha256, c]));
const CATALOG_BY_FILE = new Map(BROCHURE_B8_CATALOG.map((c) => [c.filename.toLowerCase(), c]));
const CATALOG_BY_ID = new Map(BROCHURE_B8_CATALOG.map((c) => [c.id, c]));

// 메모리 폴백 (IndexedDB 비활성 사생활 보호 창 대비)
const memItems = new Map();
const memThumbs = new Map();
const memPrefs = new Map();
const memCandidates = new Map();
const thumbUrlCache = new Map();
const fullUrlCache = new Map();

function openGalleryDb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(scopedDbName(SHARED_GALLERY_DB), SHARED_GALLERY_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('thumbs')) db.createObjectStore('thumbs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('prefs')) db.createObjectStore('prefs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('ai_candidates')) db.createObjectStore('ai_candidates', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (e) {
      reject(e);
    }
  });
}

async function dbGetAll(storeName, fallbackMap) {
  try {
    const db = await openGalleryDb();
    return await new Promise((resolve) => {
      const out = [];
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) {
          out.push(c.value);
          c.continue();
        } else {
          resolve(out);
        }
      };
      req.onerror = () => resolve(Array.from(fallbackMap.values()));
    });
  } catch (e) {
    return Array.from(fallbackMap.values());
  }
}

async function dbGetOne(storeName, key, fallbackMap) {
  try {
    const db = await openGalleryDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || fallbackMap.get(key) || null);
      req.onerror = () => resolve(fallbackMap.get(key) || null);
    });
  } catch (e) {
    return fallbackMap.get(key) || null;
  }
}

async function dbPutOne(storeName, obj, fallbackMap) {
  fallbackMap.set(obj.id, obj);
  try {
    const db = await openGalleryDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(obj);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) {
    if (e && e.name === 'QuotaExceededError') {
      throw new Error('브라우저 저장 공간이 부족합니다. 불필요한 업로드 원본이나 오래된 후보 이미지를 정리한 뒤 다시 시도해 주세요.');
    }
  }
}

async function dbDeleteOne(storeName, key, fallbackMap) {
  fallbackMap.delete(key);
  try {
    const db = await openGalleryDb();
    await new Promise((resolve) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (e) { /* ignore */ }
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256HexPureJs(inputBytes) {
  const msg = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
  const len = msg.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const padLen = ((len + 9 + 63) & ~63);
  const buf = new Uint8Array(padLen);
  buf.set(msg, 0);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, bitLenHi, false);
  dv.setUint32(padLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15], y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ ((~e) & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
}

export async function sha256Hex(uint8) {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    const buf = await globalThis.crypto.subtle.digest('SHA-256', uint8);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return sha256HexPureJs(uint8);
}

export function defaultPhotoPrefFor(idOrMeta) {
  const spec = typeof idOrMeta === 'string' ? CATALOG_BY_ID.get(idOrMeta) : idOrMeta;
  const dc = (spec && spec.desktopCrop) ? spec.desktopCrop.slice() : [0.0, 0.14, 1.0, 0.90];
  const mc = (spec && spec.mobileCrop) ? spec.mobileCrop.slice() : [0.08, 0.16, 0.88, 0.92];
  const bottom = Boolean(spec && spec.preserveBox && spec.preserveBox[1] >= 0.65);
  return {
    id: (spec && spec.id) || String(idOrMeta || 'custom'),
    title_align: 'left',
    photo_fit: 'cover',
    photo_brightness: 1.0,
    photo_contrast: 1.0,
    contrast_scrim: 0.0,
    desktop_crop: dc,
    mobile_crop: mc,
    focal_point: [Number(((dc[0] + dc[2]) / 2).toFixed(3)), bottom ? 0.96 : Number(((dc[1] + dc[3]) / 2).toFixed(3))],
    mobile_focal_point: [Number(((mc[0] + mc[2]) / 2).toFixed(3)), bottom ? 0.96 : Number(((mc[1] + mc[3]) / 2).toFixed(3))],
    event_web_approved: false,
    gallery_redistribution_approved: false,
  };
}

export function checkPreserveWarningForPref(itemMeta, pref, target = 'desktop') {
  const pbox = itemMeta && itemMeta.preserveBox;
  if (!Array.isArray(pbox) || pbox.length !== 4) return '';
  const crop = target === 'mobile' ? (pref.mobile_crop || [0, 0, 1, 1]) : (pref.desktop_crop || [0, 0, 1, 1]);
  const [px0, py0, px1, py1] = pbox;
  const [cx0, cy0, cx1, cy1] = crop;
  if (cx0 > px0 + 0.03 || cy0 > py0 + 0.03 || cx1 < px1 - 0.03 || cy1 < py1 - 0.03) {
    return `${target === 'mobile' ? '휴대폰' : 'PC'} 크롭 경고: 핵심 피사체(${itemMeta.preserveNoteKo || '보호 영역'}) 일부가 잘릴 수 있습니다.`;
  }
  return '';
}

// 원본 2048px 를 한꺼번에 띄우지 않기 위해 1장씩 디코딩 후 360px 경량 썸네일만 만들고 즉시 해제한다.
async function buildCleanImageAndThumb(bytes, mime, opts = {}) {
  const maxEdge = opts.maxEdge || 0; // 0 이면 원본 바이트 유지(브로슈어 WebP), 양수면 Canvas 재인코딩(EXIF/GPS 완전 제거)
  const thumbWidth = opts.thumbWidth || 360;
  const blob = new Blob([bytes], { type: mime || 'image/webp' });
  const bmp = await createImageBitmap(blob);
  try {
    const ow = bmp.width;
    const oh = bmp.height;
    if (!ow || !oh) throw new Error('이미지 가로·세로 크기를 읽을 수 없습니다.');
    if (ow * oh > MAX_UPLOAD_PIXELS) {
      throw new Error(`이미지 화소 수가 너무 큽니다 (${ow}×${oh}). 8,000만 화소 이하 파일로 줄여 올려 주세요.`);
    }

    // 1) 경량 썸네일 생성 (첫 화면 갤러리 격자 전용)
    const tw = Math.min(thumbWidth, ow);
    const th = Math.max(1, Math.round(oh * (tw / ow)));
    const tCanvas = document.createElement('canvas');
    tCanvas.width = tw;
    tCanvas.height = th;
    const tCtx = tCanvas.getContext('2d');
    tCtx.drawImage(bmp, 0, 0, tw, th);
    const thumbBlob = await new Promise((res) => tCanvas.toBlob((b) => res(b), 'image/webp', 0.80));
    const finalThumbBlob = thumbBlob || await new Promise((res) => tCanvas.toBlob((b) => res(b), 'image/jpeg', 0.82));
    const thumbBytes = new Uint8Array(await finalThumbBlob.arrayBuffer());
    const thumbMime = finalThumbBlob.type || 'image/webp';

    // 2) 사용자 업로드의 경우 EXIF/GPS 제거 및 방향 정규화를 위해 Canvas 파생본 생성
    let outBytes = bytes;
    let outMime = mime || 'image/webp';
    let outW = ow;
    let outH = oh;
    if (maxEdge > 0) {
      const scale = Math.min(1, maxEdge / Math.max(ow, oh));
      outW = Math.max(1, Math.round(ow * scale));
      outH = Math.max(1, Math.round(oh * scale));
      const cCanvas = document.createElement('canvas');
      cCanvas.width = outW;
      cCanvas.height = outH;
      const cCtx = cCanvas.getContext('2d');
      cCtx.drawImage(bmp, 0, 0, outW, outH);
      let cleanBlob = await new Promise((res) => cCanvas.toBlob((b) => res(b), 'image/webp', 0.88));
      if (!cleanBlob) cleanBlob = await new Promise((res) => cCanvas.toBlob((b) => res(b), 'image/jpeg', 0.90));
      outBytes = new Uint8Array(await cleanBlob.arrayBuffer());
      outMime = cleanBlob.type || 'image/webp';
    }
    return {
      origWidth: ow,
      origHeight: oh,
      width: outW,
      height: outH,
      cleanBytes: outBytes,
      cleanMime: outMime,
      thumbBytes,
      thumbMime,
    };
  } finally {
    if (typeof bmp.close === 'function') bmp.close();
  }
}

// 안전한 브라우저 내 ZIP 리더 (경로 이탈·심볼릭 링크·압축 폭탄 방어 + deflate-raw 해제)
async function inflateRawBytes(compBytes, expectedSize) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('이 브라우저는 ZIP 압축 해제(DecompressionStream)를 지원하지 않습니다.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compBytes);
  writer.close();
  const reader = ds.readable.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_ZIP_ENTRY_BYTES || (expectedSize && total > expectedSize + 1024)) {
      try { await reader.cancel(); } catch (e) { /* ignore */ }
      throw new Error('단일 파일 압축 해제 크기가 허용 한도(16MB)를 초과했습니다.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const ch of chunks) {
    out.set(ch, off);
    off += ch.byteLength;
  }
  return out;
}

export async function parseSafeZipEntries(zipUint8) {
  if (!(zipUint8 instanceof Uint8Array) || zipUint8.byteLength < 22) {
    throw new Error('올바른 ZIP 파일이 아닙니다.');
  }
  if (zipUint8.byteLength > MAX_ZIP_TOTAL_BYTES) {
    throw new Error('ZIP 파일 크기가 허용 한도(64MB)를 초과했습니다.');
  }
  const dv = new DataView(zipUint8.buffer, zipUint8.byteOffset, zipUint8.byteLength);
  let eocdPos = -1;
  const minSearch = Math.max(0, zipUint8.byteLength - 65558);
  for (let i = zipUint8.byteLength - 22; i >= minSearch; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) throw new Error('ZIP 중앙 디렉터리(EOCD)를 찾을 수 없습니다.');
  const entryCount = dv.getUint16(eocdPos + 10, true);
  const cdSize = dv.getUint32(eocdPos + 12, true);
  const cdOffset = dv.getUint32(eocdPos + 16, true);
  if (entryCount > 80) throw new Error(`ZIP 내부 항목 수가 너무 많습니다 (${entryCount}개). 공식 갤러리 ZIP 인지 확인해 주세요.`);
  if (cdOffset + cdSize > zipUint8.byteLength) throw new Error('손상된 ZIP 디렉터리 구조입니다.');

  const dec = new TextDecoder('utf-8');
  const entries = [];
  const rejected = [];
  let ptr = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < entryCount; idx++) {
    if (ptr + 46 > zipUint8.byteLength || dv.getUint32(ptr, true) !== 0x02014b50) {
      throw new Error('손상된 ZIP 중앙 헤더입니다.');
    }
    const flags = dv.getUint16(ptr + 8, true);
    const method = dv.getUint16(ptr + 10, true);
    const compSize = dv.getUint32(ptr + 20, true);
    const uncompSize = dv.getUint32(ptr + 24, true);
    const nameLen = dv.getUint16(ptr + 28, true);
    const extraLen = dv.getUint16(ptr + 30, true);
    const commentLen = dv.getUint16(ptr + 32, true);
    const extAttr = dv.getUint32(ptr + 38, true);
    const localOffset = dv.getUint32(ptr + 42, true);

    const rawName = dec.decode(zipUint8.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue;
    if (rawName.includes('__MACOSX/') || rawName.split('/').pop().startsWith('._')) continue;

    // 경로 이탈 및 심볼릭 링크 검사
    if (rawName.startsWith('/') || rawName.includes('\\') || rawName.split('/').includes('..')) {
      rejected.push({ name: rawName, reason: '경로 이탈(..) 또는 절대 경로 차단' });
      continue;
    }
    const unixMode = (extAttr >>> 16) & 0o170000;
    if (unixMode === 0o120000) {
      rejected.push({ name: rawName, reason: '심볼릭 링크 항목 차단' });
      continue;
    }
    if (flags & 0x01) {
      rejected.push({ name: rawName, reason: '암호화된 ZIP 항목 미지원' });
      continue;
    }
    if (uncompSize > MAX_ZIP_ENTRY_BYTES) {
      rejected.push({ name: rawName, reason: '단일 파일 크기 한도(16MB) 초과' });
      continue;
    }
    totalUncompressed += uncompSize;
    if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) {
      throw new Error('ZIP 압축 해제 전체 용량이 허용 한도(64MB)를 초과했습니다.');
    }

    // Local File Header
    if (localOffset + 30 > zipUint8.byteLength || dv.getUint32(localOffset, true) !== 0x04034b50) {
      rejected.push({ name: rawName, reason: '손상된 로컬 파일 헤더' });
      continue;
    }
    const lNameLen = dv.getUint16(localOffset + 26, true);
    const lExtraLen = dv.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > zipUint8.byteLength) {
      rejected.push({ name: rawName, reason: '파일 데이터 범위 손상' });
      continue;
    }
    const compSlice = zipUint8.subarray(dataStart, dataEnd);
    let dataBytes;
    try {
      if (method === 0) {
        dataBytes = new Uint8Array(compSlice);
      } else if (method === 8) {
        dataBytes = await inflateRawBytes(compSlice, uncompSize);
      } else {
        rejected.push({ name: rawName, reason: `지원하지 않는 압축 방식(${method})` });
        continue;
      }
    } catch (err) {
      rejected.push({ name: rawName, reason: '압축 해제 실패: ' + err.message });
      continue;
    }
    entries.push({
      rawName,
      basename: rawName.split('/').pop(),
      bytes: dataBytes,
    });
  }
  return { entries, rejected };
}

export async function importBrochureGalleryZip(zipBytes) {
  const uint8 = zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes);
  const { entries, rejected } = await parseSafeZipEntries(uint8);

  // gallery.json 확인 (있으면 함께 대조)
  let zipManifestCount = 0;
  const manifestEntry = entries.find((e) => e.basename.toLowerCase() === 'gallery.json');
  if (manifestEntry) {
    try {
      const parsed = JSON.parse(new TextDecoder('utf-8').decode(manifestEntry.bytes));
      const arr = Array.isArray(parsed) ? parsed : (parsed.photos || parsed.items || []);
      zipManifestCount = Array.isArray(arr) ? arr.length : 0;
    } catch (err) {
      rejected.push({ name: 'gallery.json', reason: 'gallery.json 문법 손상 — 내장 8장 공식 해시 목록으로 대조합니다.' });
    }
  }

  const existingItems = await listGalleryItemsMeta();
  const existingUserIds = new Set(existingItems.filter((x) => x.source === 'user_upload').map((x) => x.id));

  const seenIds = new Set();
  const importedIds = [];
  const duplicates = [];
  const hashMismatches = [];
  const corrupted = [];
  const ignoredUnlisted = [];

  for (const ent of entries) {
    if (ent.basename.toLowerCase() === 'gallery.json') continue;
    const lower = ent.basename.toLowerCase();
    const specByFile = CATALOG_BY_FILE.get(lower);
    const digest = await sha256Hex(ent.bytes);
    const specByHash = CATALOG_BY_HASH.get(digest);
    const spec = specByHash || specByFile;

    // 목록에 지정된 8장 파일만 처리 (S01~S10 등 기타 파일 혼입 차단)
    if (!spec) {
      ignoredUnlisted.push(ent.basename);
      continue;
    }
    if (seenIds.has(spec.id)) {
      duplicates.push(`${spec.id} (${ent.basename})`);
      continue;
    }
    if (digest !== spec.sha256) {
      hashMismatches.push(`${spec.id} (${ent.basename}): 예상 SHA-256 앞 12자 ${spec.sha256.slice(0, 12)} ≠ 실제 ${digest.slice(0, 12)}`);
      continue;
    }
    if (existingUserIds.has(spec.id)) {
      continue; // 사용자 보관 사진을 덮어쓰지 않음
    }

    try {
      const decoded = await buildCleanImageAndThumb(ent.bytes, 'image/webp', { maxEdge: 0, thumbWidth: 360 });
      if (decoded.origWidth !== spec.width || decoded.origHeight !== spec.height) {
        hashMismatches.push(`${spec.id} 해상도 불일치 (${decoded.origWidth}×${decoded.origHeight})`);
        continue;
      }
      seenIds.add(spec.id);
      const record = {
        id: spec.id,
        source: 'brochure_b8',
        filename: spec.filename,
        mime: 'image/webp',
        width: spec.width,
        height: spec.height,
        byteLength: ent.bytes.byteLength,
        sha256: digest,
        sceneKo: spec.sceneKo,
        sceneEn: spec.sceneEn,
        preserveNoteKo: spec.preserveNoteKo,
        desktopCrop: spec.desktopCrop,
        mobileCrop: spec.mobileCrop,
        preserveBox: spec.preserveBox,
        darkUpperSky: Boolean(spec.darkUpperSky),
        forbidSpeakerSlot: Boolean(spec.forbidSpeakerSlot),
        forbidAttendeeUse: Boolean(spec.forbidAttendeeUse),
        rightsStatus: 'review_pending',
        galleryRedistribution: 'unverified_local_only',
        importedAt: new Date().toISOString(),
        bytes: ent.bytes,
      };
      await dbPutOne('items', record, memItems);
      await dbPutOne('thumbs', {
        id: spec.id,
        mime: decoded.thumbMime,
        bytes: decoded.thumbBytes,
      }, memThumbs);
      thumbUrlCache.delete(spec.id);
      fullUrlCache.delete(spec.id);

      const prevPref = await dbGetOne('prefs', spec.id, memPrefs);
      if (!prevPref) {
        await dbPutOne('prefs', defaultPhotoPrefFor(spec), memPrefs);
      }
      importedIds.push(spec.id);
    } catch (err) {
      corrupted.push(`${ent.basename}: ${err.message}`);
    }
  }

  const missing = BROCHURE_B8_CATALOG.filter((c) => !seenIds.has(c.id)).map((c) => `${c.id} (${c.filename})`);
  const recoverySteps = [];
  if (missing.length || hashMismatches.length || corrupted.length) {
    recoverySteps.push('원본 conference-site_Gallery_B_8.zip(8장 + gallery.json, 3.52MB)을 다시 내려받아 "ZIP 일괄 등록" 버튼으로 재가져오기 하세요.');
    if (hashMismatches.length) recoverySteps.push('메신저 등으로 전송되며 재압축된 파일은 해시가 달라집니다. 압축이 풀리지 않은 원본 ZIP을 그대로 선택하세요.');
  }

  return {
    ok: importedIds.length === 8 && hashMismatches.length === 0 && corrupted.length === 0,
    totalExpected: 8,
    zipManifestCount,
    importedCount: importedIds.length,
    importedIds,
    missing,
    duplicates,
    hashMismatches,
    corrupted,
    rejectedSecurity: rejected,
    ignoredUnlisted,
    recoverySteps,
  };
}

export async function checkLocalServerGallery() {
  try {
    const ctl = new AbortController();
    const tid = setTimeout(() => ctl.abort(), 700);
    const res = await fetch('/api/session', { cache: 'no-store', signal: ctl.signal });
    clearTimeout(tid);
    if (!res.ok) return { connected: false };
    const info = await res.json();
    applyInstanceOrSessionMeta(info);
    return {
      connected: true,
      sessionToken: info.session_token || '',
      localGalleryAvailable: Boolean(info.local_gallery_available),
      localGalleryName: info.local_gallery_name || 'conference-site_Gallery_B_8.zip',
      hasGeminiApiKey: Boolean(info.has_gemini_api_key),
      model: info.model || 'gemini-nano-banana-3',
      budgetLimitUsd: typeof info.budget_limit_usd === 'number' ? info.budget_limit_usd : 0,
      spentUsd: typeof info.spent_usd === 'number' ? info.spent_usd : 0,
      defaultImageProvider: info.default_image_provider || 'factchat',
      factchat: info.factchat || null,
      rawPayload: info,
    };
  } catch (e) {
    return { connected: false };
  }
}

export async function importFromLocalServerGallery() {
  const status = await checkLocalServerGallery();
  if (!status.connected || !status.localGalleryAvailable) {
    throw new Error('로컬 스튜디오 서버에 연결된 Gallery_B_8.zip 파일을 찾지 못했습니다. "ZIP 파일 직접 선택"으로 가져와 주세요.');
  }
  const r = await fetch('/api/local-gallery/bundle.zip', {
    headers: status.sessionToken ? { 'X-Studio-Session': status.sessionToken } : {},
    cache: 'no-store',
  });
  if (!r.ok) throw new Error(`로컬 갤러리 ZIP 응답 오류 (${r.status})`);
  const buf = new Uint8Array(await r.arrayBuffer());
  return await importBrochureGalleryZip(buf);
}

// 사용자 내 사진 직접 업로드 (JPEG/PNG/WebP 검증, HEIC 변환 안내, EXIF/GPS 제거 파생본 저장)
export async function importUserPhotoFile(file) {
  if (!file) throw new Error('선택된 파일이 없습니다.');
  const rawName = String(file.name || 'photo');
  const ext = (rawName.split('.').pop() || '').toLowerCase();
  const mime = String(file.type || '').toLowerCase();

  if (ext === 'heic' || ext === 'heif' || mime.includes('heic') || mime.includes('heif')) {
    const err = new Error(
      '아이폰 HEIC/HEIF 형식은 웹 브라우저 호환을 위해 JPEG 또는 WebP 로 변환한 뒤 올려 주세요. ' +
      '변환 방법: ① Mac Finder 에서 사진 우클릭 → [빠른 동작] → [이미지 변환] → JPEG 선택, ' +
      '또는 ② 아이폰 [파일/사진] 앱 → 공유 → JPEG 로 저장 후 다시 끌어놓으세요.'
    );
    err.code = 'UNSUPPORTED_HEIC';
    throw err;
  }

  const allowedExt = new Set(['jpg', 'jpeg', 'png', 'webp']);
  const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!allowedExt.has(ext) && !allowedMime.has(mime)) {
    throw new Error(`지원하지 않는 이미지 형식(${ext || mime || '알 수 없음'})입니다. JPEG, PNG, WebP 파일만 올릴 수 있습니다.`);
  }
  if (file.size <= 0) throw new Error('빈 파일(0 바이트)입니다.');
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`파일 용량(${(file.size / (1024 * 1024)).toFixed(1)}MB)이 허용 한도(25MB)를 넘습니다. 해상도를 줄인 뒤 올려 주세요.`);
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  let processed;
  try {
    processed = await buildCleanImageAndThumb(rawBytes, mime || 'image/jpeg', { maxEdge: 1920, thumbWidth: 360 });
  } catch (decodeErr) {
    throw new Error('이미지 파일을 해석할 수 없습니다(손상되었거나 확장자와 실제 형식이 다름): ' + decodeErr.message);
  }

  const digest = await sha256Hex(processed.cleanBytes);
  const id = 'U_' + digest.slice(0, 10).toUpperCase();
  const safeStem = rawName.replace(/\.[^.]+$/, '').replace(/[^\w가-힣\s.-]/g, '').trim().slice(0, 36) || '내 업로드 사진';
  const lowResWarn = (processed.origWidth < 960 || processed.origHeight < 540)
    ? `원본 해상도(${processed.origWidth}×${processed.origHeight})가 낮아 큰 PC 화면에서 흐려 보일 수 있습니다(가로 1280px 이상 권장).`
    : '';

  const record = {
    id,
    source: 'user_upload',
    filename: `${id.toLowerCase()}.${processed.cleanMime === 'image/jpeg' ? 'jpg' : 'webp'}`,
    originalLabel: safeStem,
    mime: processed.cleanMime,
    width: processed.width,
    height: processed.height,
    origWidth: processed.origWidth,
    origHeight: processed.origHeight,
    byteLength: processed.cleanBytes.byteLength,
    sha256: digest,
    sceneKo: safeStem,
    sceneEn: safeStem,
    preserveNoteKo: '위치(GPS)·카메라 EXIF 메타데이터 자동 제거 완료',
    desktopCrop: [0.0, 0.08, 1.0, 0.92],
    mobileCrop: [0.08, 0.08, 0.92, 0.92],
    preserveBox: null,
    darkUpperSky: false,
    rightsStatus: 'review_pending',
    exifStripped: true,
    lowResWarn,
    importedAt: new Date().toISOString(),
    bytes: processed.cleanBytes,
  };

  await dbPutOne('items', record, memItems);
  await dbPutOne('thumbs', { id, mime: processed.thumbMime, bytes: processed.thumbBytes }, memThumbs);
  thumbUrlCache.delete(id);
  fullUrlCache.delete(id); fastDataUrlCache.delete(id);

  const prevPref = await dbGetOne('prefs', id, memPrefs);
  if (!prevPref) {
    await dbPutOne('prefs', defaultPhotoPrefFor(record), memPrefs);
  }
  return { item: record, lowResWarn };
}

let publicSamplesManifestCache = null;
let autoSeedInFlight = null;

export async function fetchPublicSamplesManifest() {
  if (publicSamplesManifestCache) return publicSamplesManifestCache;
  try {
    const r = await fetch('web/samples/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return [];
    const j = await r.json();
    publicSamplesManifestCache = Array.isArray(j && j.items) ? j.items : [];
    return publicSamplesManifestCache;
  } catch (e) {
    return [];
  }
}

export async function importPublicRedistributableSamples() {
  const specs = await fetchPublicSamplesManifest();
  if (!specs.length) return { ok: false, importedCount: 0 };
  const existing = await dbGetAll('items', memItems);
  const existingIds = new Set(existing.map((x) => x.id));
  let importedCount = 0;
  for (const sp of specs) {
    if (existingIds.has(sp.id)) {
      importedCount++;
      continue;
    }
    try {
      const r = await fetch(sp.relUrl, { cache: 'force-cache' });
      if (!r.ok) continue;
      const bytes = new Uint8Array(await r.arrayBuffer());
      let thumbBytes = bytes;
      let thumbMime = 'image/webp';
      try {
        const dec = await buildCleanImageAndThumb(bytes, 'image/webp', { maxEdge: 0, thumbWidth: 360 });
        thumbBytes = dec.thumbBytes || bytes;
        thumbMime = dec.thumbMime || 'image/webp';
      } catch (e) { /* headless/non-canvas fallback */ }
      const record = {
        id: sp.id,
        source: 'public_sample_p8',
        filename: sp.fileName,
        mime: 'image/webp',
        width: sp.width || 1600,
        height: sp.height || 1100,
        byteLength: bytes.byteLength,
        sha256: sp.sha256 || (await sha256Hex(bytes)),
        sceneKo: sp.labelKo,
        sceneEn: sp.labelEn,
        preserveNoteKo: `재배포 허용 기본 샘플 (${sp.license} · ${sp.author})`,
        desktopCrop: [0.0, 0.08, 1.0, 0.92],
        mobileCrop: [0.08, 0.08, 0.92, 0.92],
        preserveBox: null,
        darkUpperSky: Boolean(sp.darkUpperSky),
        rightsStatus: 'approved',
        galleryRedistribution: 'public_allowed',
        license: sp.license || '',
        licenseUrl: sp.licenseUrl || '',
        author: sp.author || '',
        sourceUrl: sp.sourceUrl || '',
        creditKo: sp.creditKo || `${sp.labelKo} (${sp.license})`,
        creditEn: sp.creditEn || `${sp.labelEn} (${sp.license})`,
        importedAt: new Date().toISOString(),
        bytes,
      };
      await dbPutOne('items', record, memItems);
      await dbPutOne('thumbs', { id: sp.id, mime: thumbMime, bytes: thumbBytes }, memThumbs);
      const prevPref = await dbGetOne('prefs', sp.id, memPrefs);
      if (!prevPref) {
        const baseP = defaultPhotoPrefFor(record);
        baseP.event_web_approved = true;
        baseP.credit_ko = record.creditKo;
        baseP.credit_en = record.creditEn;
        await dbPutOne('prefs', baseP, memPrefs);
      }
      importedCount++;
    } catch (e) { /* ignore single failure */ }
  }
  return { ok: importedCount === 8, importedCount };
}

// 첫 방문 시 빈 갤러리를 만나지 않도록 로컬 서버 Gallery_B_8.zip 및 재배포 허용 기본 샘플 8장을 자동 준비 (§7.1)
export async function ensureDefaultSamplesReady(serverInfo = null) {
  if (autoSeedInFlight) return autoSeedInFlight;
  autoSeedInFlight = (async () => {
    try {
      const srv = serverInfo || (await checkLocalServerGallery());
      const cur = await listGalleryItemsMeta();
      const hasB8 = cur.filter((x) => x.source === 'brochure_b8').length === 8;
      const hasP8 = cur.filter((x) => x.source === 'public_sample_p8').length === 8;
      if (!hasB8 && srv && srv.connected && srv.localGalleryAvailable) {
        try { await importFromLocalServerGallery(); } catch (e) { /* fallback to P8 */ }
      }
      if (!hasP8) {
        try { await importPublicRedistributableSamples(); } catch (e) { /* offline fallback */ }
      }
    } finally {
      autoSeedInFlight = null;
    }
    return await listGalleryItemsMeta();
  })();
  return autoSeedInFlight;
}

// 첫 화면에서는 바이트 배열을 제외한 가벼운 메타데이터 + 360px 썸네일 URL 만 읽어 온다.
export async function listGalleryItemsMeta() {
  const all = await dbGetAll('items', memItems);
  const orderIndex = new Map([
    ...BROCHURE_B8_CATALOG.map((c, idx) => [c.id, idx]),
    ...['P01','P02','P03','P04','P05','P06','P07','P08'].map((id, idx) => [id, 20 + idx]),
  ]);
  return all
    .map((it) => {
      const copy = Object.assign({}, it);
      delete copy.bytes;
      return copy;
    })
    .sort((a, b) => {
      const ia = orderIndex.has(a.id) ? orderIndex.get(a.id) : 100;
      const ib = orderIndex.has(b.id) ? orderIndex.get(b.id) : 100;
      if (ia !== ib) return ia - ib;
      return String(b.importedAt || '').localeCompare(String(a.importedAt || ''));
    });
}

export async function getGalleryThumbUrl(id) {
  if (thumbUrlCache.has(id)) return thumbUrlCache.get(id);
  const rec = await dbGetOne('thumbs', id, memThumbs);
  if (!rec || !rec.bytes) return '';
  const url = URL.createObjectURL(new Blob([rec.bytes], { type: rec.mime || 'image/webp' }));
  thumbUrlCache.set(id, url);
  return url;
}

export async function getGalleryFullRecord(id) {
  return await dbGetOne('items', id, memItems);
}

const fastDataUrlCache = new Map();

export async function getGalleryFullBlobUrl(id) {
  if (fullUrlCache.has(id)) return fullUrlCache.get(id);
  const rec = await getGalleryFullRecord(id);
  if (!rec || !rec.bytes) return '';
  const url = URL.createObjectURL(new Blob([rec.bytes], { type: rec.mime || 'image/webp' }));
  fullUrlCache.set(id, url);
  return url;
}

export async function getGalleryFastDataUrl(id) {
  if (fastDataUrlCache.has(id)) return fastDataUrlCache.get(id);
  const rec = await getGalleryFullRecord(id);
  if (!rec || !rec.bytes) return '';
  const blob = new Blob([rec.bytes], { type: rec.mime || 'image/webp' });
  const dataUrl = await new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : '');
    fr.onerror = () => resolve('');
    fr.readAsDataURL(blob);
  });
  if (dataUrl) {
    if (fastDataUrlCache.size > 24) {
      const firstK = fastDataUrlCache.keys().next().value;
      fastDataUrlCache.delete(firstK);
    }
    fastDataUrlCache.set(id, dataUrl);
  }
  return dataUrl;
}

export async function getPhotoPref(id) {
  const saved = await dbGetOne('prefs', id, memPrefs);
  const base = defaultPhotoPrefFor(id);
  return saved ? Object.assign(base, saved) : base;
}

export async function savePhotoPref(id, patch) {
  const cur = await getPhotoPref(id);
  const next = Object.assign({}, cur, patch, { id });
  await dbPutOne('prefs', next, memPrefs);
  return next;
}

export async function deleteGalleryItemPermanently(id) {
  if (thumbUrlCache.has(id)) {
    URL.revokeObjectURL(thumbUrlCache.get(id));
    thumbUrlCache.delete(id);
  }
  if (fullUrlCache.has(id)) {
    URL.revokeObjectURL(fullUrlCache.get(id));
    fullUrlCache.delete(id); fastDataUrlCache.delete(id);
  }
  await dbDeleteOne('items', id, memItems);
  await dbDeleteOne('thumbs', id, memThumbs);
  await dbDeleteOne('prefs', id, memPrefs);
}

// ---------- AI 생성 후보 보관함 (Nano Banana 3) ----------
export async function saveAiCandidateRecord(cand) {
  let cleanBytes = cand.bytes;
  let cleanMime = cand.mime || 'image/png';
  let thumbBytes = cand.thumbBytes;
  let thumbMime = cand.thumbMime || 'image/webp';
  const isExtImport = cand.provider === 'external_import';
  if (cand.bytes && (!thumbBytes || isExtImport)) {
    try {
      const built = await buildCleanImageAndThumb(cand.bytes, cleanMime, {
        maxEdge: isExtImport ? 2560 : 0,
        thumbWidth: 360,
      });
      thumbBytes = thumbBytes || built.thumbBytes;
      thumbMime = cand.thumbMime || built.thumbMime;
      if (isExtImport && built.cleanBytes) {
        cleanBytes = built.cleanBytes;
        cleanMime = built.cleanMime || cleanMime;
      }
    } catch (e) { /* Node/비브라우저 폴백 시 원본 바이트 유지 */ }
  }
  const provider = cand.provider || 'factchat';
  const defaultModel = provider === 'gemini_direct'
    ? 'gemini-nano-banana-3'
    : (provider === 'external_import' ? 'external-imported-image' : 'factchat-image');
  const rec = Object.assign({
    id: cand.id || ('AI_' + Date.now()),
    provider,
    eventSlug: String(cand.eventSlug || ''),
    createdAt: cand.createdAt || new Date().toISOString(),
    model: cand.model || defaultModel,
    resolution: cand.resolution || '1K',
    aspectRatio: cand.aspectRatio || '16:9',
    directionId: cand.directionId || 'engraved-plate',
    prompt: '',
    isMock: Boolean(cand.isMock),
    costUsd: Number(cand.costUsd || 0),
    creditsCharged: typeof cand.creditsCharged === 'number' ? cand.creditsCharged : null,
    publicApproved: Boolean(cand.publicApproved),
    altKo: '행사 주제 일러스트레이션 시안',
    altEn: 'Conference thematic illustration candidate',
    mime: cleanMime,
  }, cand, { bytes: cleanBytes, mime: cleanMime, thumbBytes, thumbMime });
  await dbPutOne('ai_candidates', rec, memCandidates);
  return rec;
}

export async function listAiCandidates() {
  const list = await dbGetAll('ai_candidates', memCandidates);
  return list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

export async function getAiCandidate(id) {
  return await dbGetOne('ai_candidates', id, memCandidates);
}

export async function deleteAiCandidate(id) {
  await dbDeleteOne('ai_candidates', id, memCandidates);
}

export async function exportGallerySettingsBackupJson() {
  const prefs = await dbGetAll('prefs', memPrefs);
  const items = await listGalleryItemsMeta();
  return JSON.stringify({
    schema: 'conf-studio-gallery-prefs-v2',
    exportedAt: new Date().toISOString(),
    itemSummary: items.map((x) => ({ id: x.id, source: x.source, filename: x.filename, sha256: x.sha256 })),
    prefs,
  }, null, 2);
}

export async function importGallerySettingsBackupJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || !Array.isArray(parsed.prefs)) throw new Error('유효한 갤러리 설정 백업 JSON 이 아닙니다.');
  let count = 0;
  for (const p of parsed.prefs) {
    if (p && typeof p.id === 'string') {
      await savePhotoPref(p.id, p);
      count++;
    }
  }
  return count;
}

function crc32Bytes(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) {
    c ^= u8[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoreZipBytes(entries) {
  const localParts = [], centralParts = [];
  let offset = 0;
  const enc = new TextEncoder();
  for (const ent of entries) {
    const nameBytes = enc.encode(ent.name);
    const data = ent.bytes instanceof Uint8Array ? ent.bytes : enc.encode(String(ent.bytes || ''));
    const crc = crc32Bytes(data);
    const lh = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(lh.buffer);
    ldv.setUint32(0, 0x04034b50, true); ldv.setUint16(4, 20, true); ldv.setUint16(8, 0, true);
    ldv.setUint32(14, crc, true); ldv.setUint32(18, data.length, true); ldv.setUint32(22, data.length, true);
    ldv.setUint16(26, nameBytes.length, true); lh.set(nameBytes, 30);
    localParts.push(lh, data);
    const ch = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(ch.buffer);
    cdv.setUint32(0, 0x02014b50, true); cdv.setUint16(4, 20, true); cdv.setUint16(6, 20, true);
    cdv.setUint32(16, crc, true); cdv.setUint32(20, data.length, true); cdv.setUint32(24, data.length, true);
    cdv.setUint16(28, nameBytes.length, true); cdv.setUint32(42, offset, true); ch.set(nameBytes, 46);
    centralParts.push(ch);
    offset += lh.length + data.length;
  }
  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true); edv.setUint16(8, entries.length, true); edv.setUint16(10, entries.length, true);
  edv.setUint32(12, centralSize, true); edv.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + 22);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) { out.set(p, pos); pos += p.length; }
  return out;
}

export async function exportMyPhotosPrivateBackupZip() {
  const all = await dbGetAll('items', memItems);
  const myItems = all.filter((x) => x.source === 'user_upload' && x.bytes);
  const allPrefs = await dbGetAll('prefs', memPrefs);
  const myIds = new Set(myItems.map((x) => x.id));
  const prefs = allPrefs.filter((p) => p && myIds.has(p.id));
  const entries = [], manifestItems = [];
  for (const it of myItems) {
    const ext = it.mime === 'image/jpeg' ? 'jpg' : (it.mime === 'image/png' ? 'png' : 'webp');
    const rel = `photos/${it.id}.${ext}`;
    entries.push({ name: rel, bytes: it.bytes });
    const metaCopy = Object.assign({}, it);
    delete metaCopy.bytes;
    metaCopy.zipPath = rel;
    manifestItems.push(metaCopy);
  }
  const manifest = {
    schema: 'conf-studio-my-photos-private-zip-v1',
    backupKind: 'private_my_photos_with_bytes',
    exportedAt: new Date().toISOString(),
    photoCount: manifestItems.length,
    items: manifestItems,
    prefs,
  };
  entries.unshift({ name: 'my-photos-manifest.json', bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
  return { zipBytes: buildStoreZipBytes(entries), photoCount: manifestItems.length };
}

export async function importMyPhotosPrivateBackupZip(zipUint8) {
  const entries = await unpackZipEntriesInBrowser(zipUint8);
  const byName = new Map(entries.map((e) => [e.name.replace(/^\/+/, ''), e.bytes]));
  const mfBytes = byName.get('my-photos-manifest.json');
  if (!mfBytes) throw new Error('내 사진 백업 ZIP(my-photos-manifest.json) 형식이 아닙니다.');
  const mf = JSON.parse(new TextDecoder().decode(mfBytes));
  if (!mf || mf.schema !== 'conf-studio-my-photos-private-zip-v1' || !Array.isArray(mf.items)) {
    throw new Error('올바른 내 사진 보관함 백업 매니페스트가 아닙니다.');
  }
  let restored = 0;
  for (const meta of mf.items) {
    const imgBytes = byName.get(meta.zipPath);
    if (!imgBytes || !imgBytes.byteLength) continue;
    const digest = await sha256Hex(imgBytes);
    const id = meta.id || ('U_' + digest.slice(0, 10).toUpperCase());
    let thumbBytes = imgBytes, thumbMime = meta.mime || 'image/webp';
    try {
      const dec = await buildCleanImageAndThumb(imgBytes, thumbMime, { maxEdge: 0, thumbWidth: 360 });
      thumbBytes = dec.thumbBytes || imgBytes; thumbMime = dec.thumbMime || thumbMime;
    } catch (e) {}
    const rec = Object.assign({}, meta, { id, source: 'user_upload', sha256: digest, bytes: imgBytes, byteLength: imgBytes.byteLength });
    delete rec.zipPath;
    await dbPutOne('items', rec, memItems);
    await dbPutOne('thumbs', { id, mime: thumbMime, bytes: thumbBytes }, memThumbs);
    const verify = await dbGetOne('items', id, memItems);
    if (verify && verify.bytes) restored++;
  }
  for (const p of (mf.prefs || [])) {
    if (p && typeof p.id === 'string') await savePhotoPref(p.id, p);
  }
  return { ok: true, restoredCount: restored };
}


export async function connectCustomLocalGalleryZipFile(file, sessionToken = '') {
  if (!file) throw new Error('연결할 사진 ZIP 파일을 선택해 주세요.');
  const buf = new Uint8Array(await file.arrayBuffer());
  if (sessionToken) {
    try {
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      }
      await fetch('/api/local-gallery/connect-zip', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Studio-Session': sessionToken,
        },
        body: JSON.stringify({
          filename: file.name || 'custom-gallery.zip',
          bytes_b64: btoa(bin),
        }),
      });
    } catch (e) { /* 로컬 서버 미연결 시에도 브라우저 갤러리에 즉시 가져옴 */ }
  }
  return await importBrochureGalleryZip(buf);
}
