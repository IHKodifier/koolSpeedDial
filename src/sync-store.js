import {
  SCHEMA_VERSION,
  DEFAULT_SETTINGS,
  createDefaultState,
  generateId,
  isSafeHttpUrl,
  normalizeUrl
} from './defaults.js';

export const SYNC_QUOTA_BYTES = 102400;
export const CHUNK_BYTE_LIMIT = 6200;
export const META_KEY = 'ksd_meta';
export const CHUNK_PREFIX = 'ksd_c_';
export const LOCAL_KEY = 'ksd_local_state';
export const INSTALL_NOTICE_KEY = 'ksd_install_notice';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function fnv1a(str) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function splitUtf8Chunks(text, maxBytes = CHUNK_BYTE_LIMIT) {
  const bytes = encoder.encode(text);
  const chunks = [];
  let offset = 0;
  while (offset < bytes.length) {
    let end = Math.min(offset + maxBytes, bytes.length);
    // Avoid splitting a multi-byte UTF-8 sequence (continuation bytes are 10xxxxxx)
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) {
      end--;
    }
    if (end === offset) {
      end = Math.min(offset + maxBytes, bytes.length);
    }
    chunks.push(decoder.decode(bytes.subarray(offset, end)));
    offset = end;
  }
  return chunks.length ? chunks : [''];
}

export function validateAndNormalizeState(raw) {
  const base = createDefaultState();
  if (!raw || typeof raw !== 'object') return base;

  const rawSettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const theme = rawSettings.theme === 'retro' ? 'retro' : 'modern';
  const dialSize = ['small', 'medium', 'large', 'compact'].includes(rawSettings.dialSize)
    ? rawSettings.dialSize
    : DEFAULT_SETTINGS.dialSize;
  const presetMap = { large: [3, 2], medium: [4, 3], small: [5, 4], compact: [6, 4] };
  const [presetCols, presetRows] = presetMap[dialSize] || [4, 3];
  const clamp = (val, min, max, fallback) => {
    const n = Number.parseInt(val, 10);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const columns = clamp(rawSettings.columns, 2, 8, presetCols);
  const rows = clamp(rawSettings.rows, 1, 6, presetRows);
  const wallScale = clamp(rawSettings.wallScale, 60, 100, DEFAULT_SETTINGS.wallScale);
  const curveIntensity = clamp(rawSettings.curveIntensity, 0, 200, DEFAULT_SETTINGS.curveIntensity);
  const alwaysShowLabels =
    typeof rawSettings.alwaysShowLabels === 'boolean'
      ? rawSettings.alwaysShowLabels
      : DEFAULT_SETTINGS.alwaysShowLabels;
  const hoverEffect = ['spotlight', 'glint', 'veil', 'none'].includes(rawSettings.hoverEffect)
    ? rawSettings.hoverEffect
    : DEFAULT_SETTINGS.hoverEffect;
  const searchMode = ['both', 'name', 'url'].includes(rawSettings.searchMode)
    ? rawSettings.searchMode
    : DEFAULT_SETTINGS.searchMode;
  const showReflection =
    typeof rawSettings.showReflection === 'boolean'
      ? rawSettings.showReflection
      : DEFAULT_SETTINGS.showReflection;
  const backgroundId =
    typeof rawSettings.backgroundId === 'string' && rawSettings.backgroundId.trim()
      ? rawSettings.backgroundId.trim()
      : DEFAULT_SETTINGS.backgroundId;
  const customBackgroundUrl = isSafeHttpUrl(rawSettings.customBackgroundUrl)
    ? rawSettings.customBackgroundUrl.trim()
    : '';

  const rawFolders = Array.isArray(raw.folders) ? raw.folders : [];
  const seenFolderIds = new Set();
  const folders = [];
  for (let i = 0; i < rawFolders.length; i++) {
    const f = rawFolders[i];
    if (!f || typeof f !== 'object') continue;
    const id = typeof f.id === 'string' && f.id.trim() ? f.id.trim() : generateId('f');
    if (seenFolderIds.has(id)) continue;
    seenFolderIds.add(id);
    const name = typeof f.name === 'string' && f.name.trim() ? f.name.trim().slice(0, 40) : 'Folder';
    folders.push({
      id,
      name,
      order: Number.isFinite(f.order) ? f.order : i
    });
  }
  folders.sort((a, b) => a.order - b.order);
  folders.forEach((f, idx) => {
    f.order = idx;
  });

  const activeFolderId =
    rawSettings.activeFolderId === 'all' || seenFolderIds.has(rawSettings.activeFolderId)
      ? rawSettings.activeFolderId
      : 'all';

  const rawDials = Array.isArray(raw.dials) ? raw.dials : [];
  const seenDialIds = new Set();
  const dials = [];
  for (let i = 0; i < rawDials.length; i++) {
    const d = rawDials[i];
    if (!d || typeof d !== 'object') continue;
    const url = normalizeUrl(d.url);
    if (!url) continue;
    const id = typeof d.id === 'string' && d.id.trim() ? d.id.trim() : generateId('d');
    if (seenDialIds.has(id)) continue;
    seenDialIds.add(id);
    const title =
      typeof d.title === 'string' && d.title.trim()
        ? d.title.trim().slice(0, 80)
        : new URL(url).hostname.replace(/^www\./, '');
    const thumbnailUrl = isSafeHttpUrl(d.thumbnailUrl) ? d.thumbnailUrl.trim() : '';
    const folderId =
      typeof d.folderId === 'string' && seenFolderIds.has(d.folderId) ? d.folderId : '';
    dials.push({
      id,
      title,
      url,
      thumbnailUrl,
      folderId,
      order: Number.isFinite(d.order) ? d.order : i
    });
  }
  dials.sort((a, b) => a.order - b.order);
  dials.forEach((d, idx) => {
    d.order = idx;
  });

  return {
    version: SCHEMA_VERSION,
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
    settings: {
      theme,
      dialSize,
      columns,
      rows,
      wallScale,
      curveIntensity,
      alwaysShowLabels,
      hoverEffect,
      searchMode,
      showReflection,
      backgroundId,
      customBackgroundUrl,
      activeFolderId
    },
    folders,
    dials
  };
}

function callChrome(fn, ...args) {
  return new Promise((resolve, reject) => {
    try {
      const maybePromise = fn(...args, (result) => {
        const err = globalThis.chrome?.runtime?.lastError;
        if (err) reject(new Error(err.message));
        else resolve(result);
      });
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

function getStorageArea(chromeApi, areaName) {
  return chromeApi?.storage?.[areaName] || null;
}

export async function getChromeSyncStatus(chromeApi = globalThis.chrome) {
  const syncArea = getStorageArea(chromeApi, 'sync');
  if (!syncArea) {
    return { status: 'preview', email: '', canSync: false };
  }
  const getProfileUserInfo = chromeApi?.identity?.getProfileUserInfo;
  if (typeof getProfileUserInfo !== 'function') {
    return { status: 'synced', email: '', canSync: true };
  }
  try {
    const syncInfo = await callChrome(getProfileUserInfo.bind(chromeApi.identity), {
      accountStatus: 'SYNC'
    });
    if (syncInfo && (syncInfo.id || syncInfo.email)) {
      return { status: 'synced', email: syncInfo.email || '', canSync: true };
    }
    const anyInfo = await callChrome(getProfileUserInfo.bind(chromeApi.identity), {
      accountStatus: 'ANY'
    });
    if (anyInfo && (anyInfo.id || anyInfo.email)) {
      return { status: 'signed_in_no_sync', email: anyInfo.email || '', canSync: false };
    }
    return { status: 'not_signed_in', email: '', canSync: false };
  } catch {
    return { status: 'synced', email: '', canSync: true };
  }
}

export async function loadFromSync(chromeApi = globalThis.chrome) {
  const syncArea = getStorageArea(chromeApi, 'sync');
  if (!syncArea) return null;

  const metaRes = await callChrome(syncArea.get.bind(syncArea), [META_KEY]);
  const meta = metaRes?.[META_KEY];
  if (!meta || !Number.isInteger(meta.chunks) || meta.chunks <= 0) {
    return null;
  }

  const chunkKeys = Array.from({ length: meta.chunks }, (_, i) => `${CHUNK_PREFIX}${i}`);
  const chunkRes = await callChrome(syncArea.get.bind(syncArea), chunkKeys);
  const parts = [];
  for (const key of chunkKeys) {
    if (typeof chunkRes?.[key] !== 'string') {
      throw new Error(`Missing sync chunk: ${key}`);
    }
    parts.push(chunkRes[key]);
  }
  const json = parts.join('');
  if (meta.checksum && fnv1a(json) !== meta.checksum) {
    throw new Error('Synced data checksum mismatch');
  }
  const parsed = JSON.parse(json);
  const state = validateAndNormalizeState(parsed);
  return { state, meta };
}

export async function saveToSync(state, chromeApi = globalThis.chrome) {
  const syncArea = getStorageArea(chromeApi, 'sync');
  if (!syncArea) {
    throw new Error('Chrome sync storage is unavailable in this environment.');
  }

  const normalized = validateAndNormalizeState(state);
  const json = JSON.stringify(normalized);
  const byteSize = encoder.encode(json).length;
  const maxSafeBytes = SYNC_QUOTA_BYTES - 1024;
  if (byteSize > maxSafeBytes) {
    throw new Error(
      `Sync quota exceeded (${(byteSize / 1024).toFixed(1)} KB / ${(maxSafeBytes / 1024).toFixed(0)} KB limit). Remove unused dials or shorten URLs.`
    );
  }

  const chunks = splitUtf8Chunks(json, CHUNK_BYTE_LIMIT);
  const meta = {
    v: SCHEMA_VERSION,
    chunks: chunks.length,
    updatedAt: normalized.updatedAt,
    byteSize,
    checksum: fnv1a(json)
  };

  const prevRes = await callChrome(syncArea.get.bind(syncArea), [META_KEY]);
  const prevChunks = Number.isInteger(prevRes?.[META_KEY]?.chunks) ? prevRes[META_KEY].chunks : 0;

  const payload = { [META_KEY]: meta };
  chunks.forEach((chunkText, i) => {
    payload[`${CHUNK_PREFIX}${i}`] = chunkText;
  });

  await callChrome(syncArea.set.bind(syncArea), payload);

  if (prevChunks > chunks.length) {
    const staleKeys = [];
    for (let i = chunks.length; i < prevChunks; i++) {
      staleKeys.push(`${CHUNK_PREFIX}${i}`);
    }
    await callChrome(syncArea.remove.bind(syncArea), staleKeys);
  }

  return { meta, byteSize, quotaBytes: SYNC_QUOTA_BYTES };
}

export async function saveToLocal(state, chromeApi = globalThis.chrome) {
  const localArea = getStorageArea(chromeApi, 'local');
  const normalized = validateAndNormalizeState(state);
  if (localArea) {
    await callChrome(localArea.set.bind(localArea), { [LOCAL_KEY]: normalized });
  } else if (typeof globalThis.localStorage !== 'undefined') {
    globalThis.localStorage.setItem(LOCAL_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

export async function loadFromLocal(chromeApi = globalThis.chrome) {
  const localArea = getStorageArea(chromeApi, 'local');
  if (localArea) {
    const res = await callChrome(localArea.get.bind(localArea), [LOCAL_KEY]);
    if (res?.[LOCAL_KEY]) {
      return validateAndNormalizeState(res[LOCAL_KEY]);
    }
    return null;
  }
  if (typeof globalThis.localStorage !== 'undefined') {
    const raw = globalThis.localStorage.getItem(LOCAL_KEY);
    if (raw) {
      try {
        return validateAndNormalizeState(JSON.parse(raw));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function consumeInstallNotice(chromeApi = globalThis.chrome) {
  const localArea = getStorageArea(chromeApi, 'local');
  if (!localArea) return null;
  const res = await callChrome(localArea.get.bind(localArea), [INSTALL_NOTICE_KEY]);
  const notice = res?.[INSTALL_NOTICE_KEY] || null;
  if (notice) {
    await callChrome(localArea.remove.bind(localArea), [INSTALL_NOTICE_KEY]);
  }
  return notice;
}

export async function handleInstallSync(chromeApi = globalThis.chrome) {
  try {
    const synced = await loadFromSync(chromeApi);
    if (synced?.state) {
      await saveToLocal(synced.state, chromeApi);
      const localArea = getStorageArea(chromeApi, 'local');
      if (localArea) {
        await callChrome(localArea.set.bind(localArea), {
          [INSTALL_NOTICE_KEY]: {
            type: 'restored',
            dialCount: synced.state.dials.length,
            folderCount: synced.state.folders.length,
            updatedAt: synced.state.updatedAt
          }
        });
      }
      return { restored: true, state: synced.state };
    }
  } catch {
    // Fall back to seeding local defaults if sync read fails on install
  }

  const existingLocal = await loadFromLocal(chromeApi);
  if (!existingLocal) {
    const defaults = createDefaultState();
    await saveToLocal(defaults, chromeApi);
    return { restored: false, state: defaults };
  }
  return { restored: false, state: existingLocal };
}

export async function loadInitialState(chromeApi = globalThis.chrome) {
  const local = await loadFromLocal(chromeApi);
  let synced = null;
  try {
    synced = await loadFromSync(chromeApi);
  } catch {
    synced = null;
  }

  if (synced?.state && (!local || synced.state.updatedAt > local.updatedAt)) {
    const hydrated = await saveToLocal(synced.state, chromeApi);
    return { state: hydrated, source: 'sync', meta: synced.meta };
  }

  if (local) {
    return { state: local, source: 'local', meta: synced?.meta || null };
  }

  const defaults = await saveToLocal(createDefaultState(), chromeApi);
  const status = await getChromeSyncStatus(chromeApi);
  if (status.canSync && !synced) {
    try {
      const res = await saveToSync(defaults, chromeApi);
      return { state: defaults, source: 'default', meta: res.meta };
    } catch {
      // Ignore initial sync push failure
    }
  }
  return { state: defaults, source: 'default', meta: null };
}

export function estimateStateBytes(state) {
  return encoder.encode(JSON.stringify(validateAndNormalizeState(state))).length;
}

export function exportStateToJson(state) {
  const normalized = validateAndNormalizeState(state);
  return JSON.stringify(
    {
      app: 'Kool Speed Dial',
      exportedAt: new Date().toISOString(),
      data: normalized
    },
    null,
    2
  );
}

export function parseImportedJson(jsonText) {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    throw new Error('Empty JSON file.');
  }
  const parsed = JSON.parse(jsonText);
  const payload = parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed;
  const normalized = validateAndNormalizeState(payload);
  normalized.updatedAt = Date.now();
  return normalized;
}
