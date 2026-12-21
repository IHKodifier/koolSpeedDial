import { createDefaultState, isSafeHttpUrl } from './defaults.js';

export const BACKUP_FOLDER_TITLE = 'Kool Speed Dial Backup';
export const BACKUP_META_TITLE = '[KSD Settings & Thumbnails]';
const BACKUP_META_PREFIX = 'https://kool-speed-dial.invalid/#';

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

function encodeMeta(payload) {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary);
  return `${BACKUP_META_PREFIX}${encodeURIComponent(b64)}`;
}

function decodeMeta(url) {
  if (typeof url !== 'string' || !url.startsWith(BACKUP_META_PREFIX)) return null;
  try {
    const b64 = decodeURIComponent(url.slice(BACKUP_META_PREFIX.length));
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    return JSON.parse(json);
  } catch {
    return null;
  }
}


function normalizeUrlKey(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    const pathname = u.pathname === '/' ? '' : u.pathname;
    return `${u.protocol}//${u.hostname.toLowerCase()}${u.port ? ':' + u.port : ''}${pathname}${u.search}`;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

function pickOtherBookmarksNode(tree) {
  const root = tree?.[0];
  if (!root?.children?.length) return null;
  return (
    root.children.find((c) => c.folderType === 'other') ||
    root.children.find((c) => c.id === '2') ||
    root.children.find((c) => /other/i.test(c.title || '')) ||
    root.children[root.children.length - 1] ||
    root.children[0]
  );
}

function hasKsdMetaChild(folderNode) {
  return Boolean(
    folderNode?.children?.some((c) => c.title === BACKUP_META_TITLE && c.url)
  );
}

function findIsolatedBackupFolder(tree) {
  const root = tree?.[0];
  if (!root?.children?.length) return null;

  // 1. Primary: look strictly inside "Other Bookmarks"
  const otherBookmarks = pickOtherBookmarksNode(tree);
  if (otherBookmarks?.children) {
    const match = otherBookmarks.children.find(
      (c) => !c.url && c.title === BACKUP_FOLDER_TITLE
    );
    if (match) return match;
  }

  // 2. Fallback: look for a folder with the exact backup title AND our private marker bookmark
  //    (handles Chrome localized / account-synced root structures with zero cross-leakage)
  for (const topLevel of root.children) {
    if (!topLevel?.children) continue;
    const match = topLevel.children.find(
      (c) => !c.url && c.title === BACKUP_FOLDER_TITLE && hasKsdMetaChild(c)
    );
    if (match) return match;
  }

  return null;
}

function pickParentId(tree) {
  const other = pickOtherBookmarksNode(tree);
  return other?.id || '1';
}

export function isBookmarksAvailable(chromeApi = globalThis.chrome) {
  return Boolean(chromeApi?.bookmarks && typeof chromeApi.bookmarks.getTree === 'function');
}

export async function backupStateToBookmarks(state, chromeApi = globalThis.chrome) {
  if (!isBookmarksAvailable(chromeApi)) {
    throw new Error('Chrome bookmarks API is unavailable.');
  }
  const bm = chromeApi.bookmarks;
  const tree = await callChrome(bm.getTree.bind(bm));
  let rootFolder = findIsolatedBackupFolder(tree);

  if (!rootFolder) {
    const parentId = pickParentId(tree);
    rootFolder = await callChrome(bm.create.bind(bm), {
      parentId,
      title: BACKUP_FOLDER_TITLE
    });
  } else {
    // Clear existing children so backup always mirrors the exact current state cleanly
    const children = await callChrome(bm.getChildren.bind(bm), rootFolder.id);
    for (const child of children || []) {
      if (child.url) {
        await callChrome(bm.remove.bind(bm), child.id);
      } else {
        await callChrome(bm.removeTree.bind(bm), child.id);
      }
    }
  }

  const folderIdMap = new Map();
  const sortedFolders = [...(state.folders || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const folder of sortedFolders) {
    const created = await callChrome(bm.create.bind(bm), {
      parentId: rootFolder.id,
      title: folder.name || 'Folder'
    });
    folderIdMap.set(folder.id, created.id);
  }

  const sortedDials = [...(state.dials || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const thumbByUrl = {};
  for (const dial of sortedDials) {
    if (!isSafeHttpUrl(dial.url)) continue;
    const parentId = (dial.folderId && folderIdMap.get(dial.folderId)) || rootFolder.id;
    await callChrome(bm.create.bind(bm), {
      parentId,
      title: dial.title || dial.url,
      url: dial.url
    });
    if (dial.thumbnailUrl && isSafeHttpUrl(dial.thumbnailUrl)) {
      thumbByUrl[normalizeUrlKey(dial.url)] = dial.thumbnailUrl;
    }
  }

  const metaPayload = {
    v: 2,
    updatedAt: Number.isFinite(state.updatedAt) ? state.updatedAt : Date.now(),
    settings: state.settings || {},
    folders: sortedFolders.map((f, i) => ({ id: f.id, name: f.name, order: i })),
    thumbs: thumbByUrl,
    orders: sortedDials
      .filter((d) => isSafeHttpUrl(d.url))
      .map((d, i) => ({ k: normalizeUrlKey(d.url), f: d.folderId || '', o: i }))
  };
  let metaUrl = encodeMeta(metaPayload);
  if (metaUrl.length > 60000) {
    // Strip thumbs map if extremely large so settings + folder IDs still save reliably
    metaUrl = encodeMeta({ ...metaPayload, thumbs: {} });
  }
  if (metaUrl.length > 60000) {
    metaUrl = encodeMeta({ ...metaPayload, thumbs: {}, orders: [] });
  }
  await callChrome(bm.create.bind(bm), {
    parentId: rootFolder.id,
    title: BACKUP_META_TITLE,
    url: metaUrl
  });

  return {
    folderId: rootFolder.id,
    folderCount: sortedFolders.length,
    dialCount: sortedDials.length,
    updatedAt: metaPayload.updatedAt
  };
}

export async function restoreStateFromBookmarks(chromeApi = globalThis.chrome) {
  if (!isBookmarksAvailable(chromeApi)) return null;
  const bm = chromeApi.bookmarks;
  const tree = await callChrome(bm.getTree.bind(bm));
  const rootFolder = findIsolatedBackupFolder(tree);
  if (!rootFolder) return null;

  const children = rootFolder.children || (await callChrome(bm.getChildren.bind(bm), rootFolder.id)) || [];

  let meta = null;
  for (const child of children) {
    if (child.title === BACKUP_META_TITLE && child.url) {
      meta = decodeMeta(child.url);
      break;
    }
  }

  const base = createDefaultState();
  const metaFolderByName = new Map();
  if (Array.isArray(meta?.folders)) {
    for (const f of meta.folders) {
      if (f?.name && f?.id && !metaFolderByName.has(f.name)) {
        metaFolderByName.set(f.name, f.id);
      }
    }
  }

  const folders = [];
  const dials = [];
  const rawThumbs = meta?.thumbs && typeof meta.thumbs === 'object' ? meta.thumbs : {};
  const thumbs = {};
  for (const [k, v] of Object.entries(rawThumbs)) {
    if (isSafeHttpUrl(v)) {
      thumbs[k] = v;
      thumbs[normalizeUrlKey(k)] = v;
    }
  }
  const lookupThumb = (u) => thumbs[normalizeUrlKey(u)] || thumbs[u] || '';
  let dialOrder = 0;

  for (const child of children) {
    if (child.title === BACKUP_META_TITLE) continue;
    if (child.url) {
      if (isSafeHttpUrl(child.url)) {
        dials.push({
          id: `d_bm_${dialOrder}`,
          title: child.title || child.url,
          url: child.url,
          thumbnailUrl: lookupThumb(child.url),
          folderId: '',
          order: dialOrder++
        });
      }
    } else {
      const folderId = metaFolderByName.get(child.title) || `f_bm_${folders.length}`;
      folders.push({
        id: folderId,
        name: child.title || 'Folder',
        order: folders.length
      });
      const subChildren = child.children || (await callChrome(bm.getChildren.bind(bm), child.id)) || [];
      for (const item of subChildren) {
        if (item.url && isSafeHttpUrl(item.url)) {
          dials.push({
            id: `d_bm_${dialOrder}`,
            title: item.title || item.url,
            url: item.url,
            thumbnailUrl: lookupThumb(item.url),
            folderId,
            order: dialOrder++
          });
        }
      }
    }
  }

  if (folders.length === 0 && dials.length === 0) return null;

  // Restore exact saved sort order (within each folder AND globally across All view)
  if (Array.isArray(meta?.orders) && meta.orders.length > 0) {
    const orderByKeyAndFolder = new Map();
    const orderByKey = new Map();
    for (const entry of meta.orders) {
      if (!entry || typeof entry.k !== 'string' || !Number.isFinite(entry.o)) continue;
      const kf = `${entry.k}::${entry.f || ''}`;
      if (!orderByKeyAndFolder.has(kf)) orderByKeyAndFolder.set(kf, entry.o);
      if (!orderByKey.has(entry.k)) orderByKey.set(entry.k, entry.o);
    }
    dials.forEach((d, fallbackIdx) => {
      const k = normalizeUrlKey(d.url);
      const exact = orderByKeyAndFolder.get(`${k}::${d.folderId || ''}`);
      if (Number.isFinite(exact)) {
        d.order = exact;
      } else if (Number.isFinite(orderByKey.get(k))) {
        d.order = orderByKey.get(k);
      } else {
        d.order = meta.orders.length + fallbackIdx;
      }
    });
    dials.sort((a, b) => a.order - b.order);
    dials.forEach((d, idx) => {
      d.order = idx;
    });
  }

  return {
    state: {
      version: base.version,
      updatedAt: Number.isFinite(meta?.updatedAt) ? meta.updatedAt : Date.now(),
      settings: meta?.settings && typeof meta.settings === 'object' ? meta.settings : base.settings,
      folders,
      dials
    },
    source: 'bookmarks',
    folderCount: folders.length,
    dialCount: dials.length
  };
}