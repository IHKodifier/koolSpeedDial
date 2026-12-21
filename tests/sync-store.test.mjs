import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CHUNK_PREFIX,
  META_KEY,
  exportStateToJson,
  getChromeSyncStatus,
  handleInstallSync,
  LOCAL_KEY,
  LOCAL_MODIFIED_KEY,
  loadFromSync,
  loadInitialState,
  saveQuickDial,
  saveToLocal,
  parseImportedJson,
  saveToSync,
  validateAndNormalizeState
} from '../src/sync-store.js';
import { computeColumnTransform, paginateDials } from '../src/wall-layout.js';
import { createDefaultState, normalizeUrl } from '../src/defaults.js';
import { getGoogleImagesLogoSearchUrl, getLogoCandidates } from '../src/thumbnails.js';
import { backupStateToBookmarks, restoreStateFromBookmarks } from '../src/bookmark-backup.js';
import {
  assignDialsToFolder,
  createFolderInState,
  deleteFolderInState,
  filterDials,
  moveFolderInState,
  renameFolderInState
} from '../src/folder-ops.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function createMockChrome({ syncAccount = true, anyAccount = true } = {}) {
  const stores = { sync: {}, local: {} };
  const makeArea = (name) => ({
    get(keys, cb) {
      const keyList = Array.isArray(keys) ? keys : [keys];
      const out = {};
      for (const k of keyList) {
        if (k in stores[name]) out[k] = structuredClone(stores[name][k]);
      }
      cb(out);
    },
    set(items, cb) {
      for (const [k, v] of Object.entries(items)) {
        stores[name][k] = structuredClone(v);
      }
      cb?.();
    },
    remove(keys, cb) {
      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const k of keyList) delete stores[name][k];
      cb?.();
    }
  });

  return {
    stores,
    storage: {
      sync: makeArea('sync'),
      local: makeArea('local')
    },
    identity: {
      getProfileUserInfo({ accountStatus }, cb) {
        if (accountStatus === 'SYNC') {
          cb(syncAccount ? { id: '123', email: 'user@gmail.com' } : { id: '', email: '' });
        } else {
          cb(anyAccount ? { id: '123', email: 'user@gmail.com' } : { id: '', email: '' });
        }
      }
    }
  };
}

test('chunked saveToSync and loadFromSync round-trips large payloads and cleans stale chunks', async () => {
  const mockChrome = createMockChrome();
  const state = createDefaultState();
  // Create > 15 KB payload to force 3+ chunks
  state.dials = Array.from({ length: 120 }, (_, i) => ({
    id: `d_${i}`,
    title: `Site ${i} — Speed Dial Entry`,
    url: `https://example${i}.com/workspace/dashboard/view`,
    thumbnailUrl: `https://cdn.example${i}.com/thumb-${i}.png`,
    folderId: 'f_work',
    order: i
  }));

  const res = await saveToSync(state, mockChrome);
  assert.ok(res.meta.chunks >= 3, `Expected >= 3 chunks, got ${res.meta.chunks}`);
  assert.ok(mockChrome.stores.sync[META_KEY]);

  const loaded = await loadFromSync(mockChrome);
  assert.equal(loaded.state.dials.length, 120);
  assert.equal(loaded.state.dials[42].title, 'Site 42 — Speed Dial Entry');

  // Shrink payload and verify stale chunks are removed
  state.dials = state.dials.slice(0, 2);
  const res2 = await saveToSync(state, mockChrome);
  assert.equal(res2.meta.chunks, 1);
  assert.equal(mockChrome.stores.sync[`${CHUNK_PREFIX}1`], undefined);
  assert.equal(mockChrome.stores.sync[`${CHUNK_PREFIX}2`], undefined);
});

test('saveToSync rejects payloads exceeding 100 KB quota', async () => {
  const mockChrome = createMockChrome();
  const state = createDefaultState();
  state.dials = Array.from({ length: 700 }, (_, i) => ({
    id: `d_${i}`,
    title: `Very Long Speed Dial Entry Name Number ${i}`,
    url: `https://example-${i}.com/very/long/path/to/exceed/sync/quota`,
    thumbnailUrl: `https://images.example-${i}.com/assets/preview/highres-${i}.jpg`,
    folderId: 'f_dev',
    order: i
  }));

  await assert.rejects(() => saveToSync(state, mockChrome), /Sync quota exceeded/);
});

test('loadFromSync detects checksum mismatch', async () => {
  const mockChrome = createMockChrome();
  const state = createDefaultState();
  await saveToSync(state, mockChrome);
  mockChrome.stores.sync[`${CHUNK_PREFIX}0`] += 'corrupted';
  await assert.rejects(() => loadFromSync(mockChrome), /checksum mismatch/);
});

test('handleInstallSync auto-restores existing sync data on fresh install', async () => {
  const mockChrome = createMockChrome();
  const existing = createDefaultState();
  existing.settings.theme = 'retro';
  existing.dials = [
    { id: 'd_custom', title: 'My Custom Site', url: 'https://my.site.dev', thumbnailUrl: '', folderId: 'f_dev', order: 0 }
  ];
  await saveToSync(existing, mockChrome);

  // Fresh install has empty local storage
  const result = await handleInstallSync(mockChrome);
  assert.equal(result.restored, true);
  assert.equal(result.state.settings.theme, 'retro');
  assert.equal(result.state.dials.length, 1);
  assert.equal(result.state.dials[0].title, 'My Custom Site');
  assert.equal(mockChrome.stores.local.ksd_install_notice.type, 'restored');
});

test('getChromeSyncStatus detects synced, signed_in_no_sync, not_signed_in, and preview', async () => {
  assert.equal((await getChromeSyncStatus(createMockChrome({ syncAccount: true }))).status, 'synced');
  assert.equal(
    (await getChromeSyncStatus(createMockChrome({ syncAccount: false, anyAccount: true }))).status,
    'signed_in_no_sync'
  );
  assert.equal(
    (await getChromeSyncStatus(createMockChrome({ syncAccount: false, anyAccount: false }))).status,
    'not_signed_in'
  );
  assert.equal((await getChromeSyncStatus(undefined)).status, 'preview');
});

test('URL normalization and JSON export/import reject unsafe schemes', () => {
  assert.equal(normalizeUrl('github.com'), 'https://github.com');
  assert.equal(normalizeUrl('javascript:alert(1)'), '');

  const state = createDefaultState();
  const json = exportStateToJson(state);
  const parsed = parseImportedJson(json);
  assert.equal(parsed.dials.length, state.dials.length);

  const sanitized = validateAndNormalizeState({
    dials: [{ id: 'bad', title: 'XSS', url: 'javascript:alert(1)' }]
  });
  assert.equal(sanitized.dials.length, 0);
});

test('wall-layout computes symmetric concave 3D curve and paginates accurately', () => {
  const left = computeColumnTransform(0, 4, 'medium');
  const midL = computeColumnTransform(1, 4, 'medium');
  const midR = computeColumnTransform(2, 4, 'medium');
  const right = computeColumnTransform(3, 4, 'medium');

  assert.ok(left.rotateY > 0);
  assert.equal(left.rotateY, -right.rotateY);
  assert.equal(midL.rotateY, -midR.rotateY);
  assert.ok(midL.translateZ < left.translateZ);

  const center = computeColumnTransform(1, 3, 'large');
  assert.equal(center.rotateY, 0);

  const page1 = paginateDials(Array.from({ length: 15 }, (_, i) => i), 'medium', 1);
  assert.equal(page1.totalPages, 2);
  assert.equal(page1.items.length, 3);

  const customFlat = computeColumnTransform(0, 6, { dialSize: 'compact', columns: 6, rows: 4, curveIntensity: 0 });
  assert.equal(customFlat.rotateY, 0);
  assert.equal(customFlat.translateZ, 0);

  const customPage = paginateDials(Array.from({ length: 30 }, (_, i) => i), { columns: 6, rows: 4 }, 0);
  assert.equal(customPage.perPage, 24);
  assert.equal(customPage.totalPages, 2);

  // Quick-add tile placement on partial page and exact page boundary
  const partialWithAdd = paginateDials([1, 2, 3, { __isAddTile: true }], { columns: 4, rows: 3 }, 0);
  assert.equal(partialWithAdd.totalPages, 1);
  assert.equal(partialWithAdd.items[3].__isAddTile, true);

  const exactFullWithAdd = paginateDials(
    [...Array.from({ length: 12 }, (_, i) => i), { __isAddTile: true }],
    { columns: 4, rows: 3 },
    1
  );
  assert.equal(exactFullWithAdd.totalPages, 2);
  assert.equal(exactFullWithAdd.items.length, 1);
  assert.equal(exactFullWithAdd.items[0].__isAddTile, true);

  // Deeper 3D curve at 200% vs 100%
  const curve100Outer = computeColumnTransform(0, 4, { dialSize: 'medium', columns: 4, rows: 3, curveIntensity: 100 });
  const curve200Outer = computeColumnTransform(0, 4, { dialSize: 'medium', columns: 4, rows: 3, curveIntensity: 200 });
  const curve100Inner = computeColumnTransform(1, 4, { dialSize: 'medium', columns: 4, rows: 3, curveIntensity: 100 });
  const curve200Inner = computeColumnTransform(1, 4, { dialSize: 'medium', columns: 4, rows: 3, curveIntensity: 200 });
  assert.ok(curve200Outer.rotateY > curve100Outer.rotateY);
  assert.ok(curve200Inner.translateZ < curve100Inner.translateZ);

  const page100 = paginateDials([1], { curveIntensity: 100 }, 0);
  const page200 = paginateDials([1], { curveIntensity: 200 }, 0);
  assert.ok(page200.perspective < page100.perspective);
});

test('validateAndNormalizeState clamps custom layout settings', () => {
  const normalized = validateAndNormalizeState({
    settings: {
      theme: 'modern',
      dialSize: 'compact',
      columns: 99,
      rows: 0,
      wallScale: 40,
      curveIntensity: 250,
      alwaysShowLabels: true,
      hoverEffect: 'glint'
    }
  });
  assert.equal(normalized.settings.columns, 8);
  assert.equal(normalized.settings.rows, 1);
  assert.equal(normalized.settings.wallScale, 60);
  assert.equal(normalized.settings.curveIntensity, 200);
  assert.equal(normalized.settings.alwaysShowLabels, true);
  assert.equal(normalized.settings.hoverEffect, 'glint');

  const negCurve = validateAndNormalizeState({ settings: { curveIntensity: -10, searchMode: 'url' } });
  assert.equal(negCurve.settings.curveIntensity, 0);
  assert.equal(negCurve.settings.searchMode, 'url');

  const invalidSearchMode = validateAndNormalizeState({ settings: { searchMode: 'invalid' } });
  assert.equal(invalidSearchMode.settings.searchMode, 'both');

  const invalidHover = validateAndNormalizeState({
    settings: { hoverEffect: 'unknown-mode' }
  });
  assert.equal(invalidHover.settings.hoverEffect, 'spotlight');
});

test('manifest.json, icons, and newtab.html references are valid', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.chrome_url_overrides.newtab, 'newtab.html');

  for (const iconRel of Object.values(manifest.icons)) {
    const buf = fs.readFileSync(path.join(ROOT, iconRel));
    assert.deepEqual([...buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  }

  assert.ok(fs.existsSync(path.join(ROOT, manifest.background.service_worker)));
  const html = fs.readFileSync(path.join(ROOT, 'newtab.html'), 'utf8');
  assert.ok(html.includes('src="src/app.js"'));
  assert.ok(html.includes('href="styles/main.css"'));
  assert.ok(html.includes('href="styles/themes.css"'));
  assert.ok(html.includes('href="about.html"'));

  const aboutHtml = fs.readFileSync(path.join(ROOT, 'about.html'), 'utf8');
  assert.ok(aboutHtml.includes('Enihmatek. Inc@Gmail.com'));
  assert.ok(
    aboutHtml.includes(
      'https://lh3.googleusercontent.com/a/ACg8ocKts2pNkRMweVCcXrkR6G0L9LOkY0Hz7seeiph7DHHXZDi7RUsX=s360-c-no'
    )
  );
  assert.ok(aboutHtml.includes('https://github.com/IHKodifier/koolSpeedDial'));
  assert.ok(aboutHtml.includes('src="src/about.js"'));
});

test('folder-ops supports full CRUD, safe deletion with reassignment, and bulk dial moves', () => {
  const state = createDefaultState();
  const initialCount = state.folders.length;

  // Create
  const created = createFolderInState(state, '  Reading  ');
  assert.ok(created);
  assert.equal(created.name, 'Reading');
  assert.equal(state.folders.length, initialCount + 1);

  // Rename
  assert.equal(renameFolderInState(state, created.id, 'Articles'), true);
  assert.equal(state.folders.find((f) => f.id === created.id).name, 'Articles');

  // Reorder
  const lastIdx = state.folders.length - 1;
  assert.equal(moveFolderInState(state, lastIdx, -1), true);
  assert.equal(state.folders[lastIdx - 1].id, created.id);

  // Bulk assign dials
  const targetDialIds = state.dials.slice(0, 2).map((d) => d.id);
  const moved = assignDialsToFolder(state, targetDialIds, created.id);
  assert.equal(moved.movedCount, 2);
  assert.equal(state.dials[0].folderId, created.id);
  assert.equal(state.dials[1].folderId, created.id);

  // Reject invalid folder id
  assert.equal(assignDialsToFolder(state, targetDialIds, 'f_nonexistent').movedCount, 0);

  // Delete with reassignment to f_work
  state.settings.activeFolderId = created.id;
  const delRes = deleteFolderInState(state, created.id, 'f_work');
  assert.equal(delRes.deleted, true);
  assert.equal(delRes.movedCount, 2);
  assert.equal(state.dials[0].folderId, 'f_work');
  assert.equal(state.settings.activeFolderId, 'all');
});

test('filterDials searches across all folders when query is non-empty', () => {
  const state = createDefaultState();
  state.dials.push({
    id: 'd_unassigned',
    title: 'My Unassigned Note',
    url: 'https://notes.example.com',
    thumbnailUrl: '',
    folderId: '',
    order: 99
  });

  // Empty query respects activeFolderId
  const workOnly = filterDials(state.dials, state.folders, 'f_work', '');
  assert.ok(workOnly.length > 0);
  assert.ok(workOnly.every((d) => d.folderId === 'f_work'));

  // Non-empty query searches across ALL folders even when activeFolderId is f_work
  const githubAcrossAll = filterDials(state.dials, state.folders, 'f_work', 'github');
  assert.equal(githubAcrossAll.length, 1);
  assert.equal(githubAcrossAll[0].folderId, 'f_dev');

  // Matches unassigned dials too
  const unassignedMatch = filterDials(state.dials, state.folders, 'f_work', 'unassigned note');
  assert.equal(unassignedMatch.length, 1);
  assert.equal(unassignedMatch[0].id, 'd_unassigned');

  // Name-only search ignores URL-only matches
  const nameOnlyUrlMiss = filterDials(state.dials, state.folders, 'f_work', 'notes.example.com', {
    searchInName: true,
    searchInUrl: false
  });
  assert.equal(nameOnlyUrlMiss.length, 0);

  const nameOnlyTitleHit = filterDials(state.dials, state.folders, 'f_work', 'unassigned note', {
    searchInName: true,
    searchInUrl: false
  });
  assert.equal(nameOnlyTitleHit.length, 1);

  // URL-only search matches URLs across all folders and ignores title-only matches
  const urlOnlyHit = filterDials(state.dials, state.folders, 'f_work', 'notes.example.com', {
    searchInName: false,
    searchInUrl: true
  });
  assert.equal(urlOnlyHit.length, 1);
  assert.equal(urlOnlyHit[0].id, 'd_unassigned');

  const urlOnlyTitleMiss = filterDials(state.dials, state.folders, 'f_work', 'My Unassigned Note', {
    searchInName: false,
    searchInUrl: true
  });
  assert.equal(urlOnlyTitleMiss.length, 0);

  // Explicit mode option ('name' | 'url' | 'both')
  assert.equal(filterDials(state.dials, state.folders, 'f_work', 'notes.example.com', { mode: 'name' }).length, 0);
  assert.equal(filterDials(state.dials, state.folders, 'f_work', 'notes.example.com', { mode: 'url' }).length, 1);
  assert.equal(filterDials(state.dials, state.folders, 'f_work', 'My Unassigned Note', { mode: 'url' }).length, 0);
  assert.equal(filterDials(state.dials, state.folders, 'f_work', 'notes.example.com', { mode: 'both' }).length, 1);

  // Unassigned filter with empty query
  const unassignedOnly = filterDials(state.dials, state.folders, 'unassigned', '');
  assert.equal(unassignedOnly.length, 1);
  assert.equal(unassignedOnly[0].id, 'd_unassigned');
});


test('handleInstallSync and loadInitialState never overwrite or shadow a delayed cloud backup', async () => {
  const mockChrome = createMockChrome();

  // Simulate fresh install while sync is still empty/hydrating
  const installRes = await handleInstallSync(mockChrome);
  assert.equal(installRes.restored, false);
  assert.equal(installRes.state, null);
  assert.equal(mockChrome.stores.local[LOCAL_KEY], undefined);

  // First New Tab open still sees empty sync: must NOT push defaults to sync!
  const firstOpen = await loadInitialState(mockChrome);
  assert.equal(firstOpen.source, 'default');
  assert.equal(firstOpen.isDefault, true);
  assert.equal(mockChrome.stores.sync[META_KEY], undefined);

  // Later, Chrome finishes hydrating an older cloud backup (updatedAt < default's updatedAt)
  const oldCloud = createDefaultState();
  oldCloud.updatedAt = 1000;
  oldCloud.dials = [
    { id: 'd_cloud', title: 'Cloud Dial', url: 'https://cloud.example.com', thumbnailUrl: '', folderId: 'f_work', order: 0 }
  ];
  await saveToSync(oldCloud, mockChrome);

  const secondOpen = await loadInitialState(mockChrome);
  assert.equal(secondOpen.source, 'sync');
  assert.equal(secondOpen.isDefault, false);
  assert.equal(secondOpen.state.dials.length, 1);
  assert.equal(secondOpen.state.dials[0].title, 'Cloud Dial');
  assert.equal(mockChrome.stores.local[LOCAL_MODIFIED_KEY], true);
});

test('saveQuickDial saves current tab into chosen folder with default info and syncs', async () => {
  const mockChrome = createMockChrome();
  const base = createDefaultState();
  await saveToLocal(base, mockChrome, { markModified: true });

  const res = await saveQuickDial(
    { url: 'https://www.facebook.com', title: 'Facebook' },
    'f_media',
    mockChrome
  );
  assert.equal(res.saved, true);
  assert.equal(res.folderName, 'Media');
  assert.equal(res.dial.title, 'Facebook');
  assert.equal(res.dial.url, 'https://www.facebook.com');
  assert.equal(res.dial.folderId, 'f_media');

  const synced = await loadFromSync(mockChrome);
  assert.equal(synced.state.dials.some((d) => d.url === 'https://www.facebook.com'), true);

  // Rejects unsafe / internal Chrome URLs
  const bad = await saveQuickDial({ url: 'chrome://settings', title: 'Settings' }, '', mockChrome);
  assert.equal(bad.saved, false);
});

test('validateAndNormalizeState clamps dialTileScale independently of grid size', () => {
  const small = validateAndNormalizeState({ settings: { columns: 4, rows: 4, dialTileScale: 20 } });
  assert.equal(small.settings.columns, 4);
  assert.equal(small.settings.rows, 4);
  assert.equal(small.settings.dialTileScale, 50);

  const big = validateAndNormalizeState({ settings: { columns: 4, rows: 4, dialTileScale: 180 } });
  assert.equal(big.settings.columns, 4);
  assert.equal(big.settings.rows, 4);
  assert.equal(big.settings.dialTileScale, 120);
});

test('getLogoCandidates and getGoogleImagesLogoSearchUrl return safe logo sources', () => {
  const logos = getLogoCandidates('https://claude.ai/chat');
  assert.ok(logos.length >= 4);
  assert.ok(logos.some((l) => l.url.includes('clearbit.com/claude.ai')));
  assert.ok(logos.some((l) => l.url.includes('google.com/s2/favicons')));

  const googleUrl = getGoogleImagesLogoSearchUrl('https://claude.ai', 'Claude');
  assert.ok(googleUrl.includes('tbm=isch'));
  assert.ok(googleUrl.includes('Claude'));

  assert.deepEqual(getLogoCandidates('javascript:alert(1)'), []);
});

test('manifest.json includes contextMenus permission for right-click submenu', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.ok(manifest.permissions.includes('contextMenus'));
});


function createMockBookmarks() {
  let nextId = 10;
  const nodes = new Map();
  const root = { id: '0', title: '', children: ['1', '2'] };
  const bar = { id: '1', parentId: '0', title: 'Bookmarks Bar', children: [] };
  const other = { id: '2', parentId: '0', title: 'Other Bookmarks', children: [] };
  nodes.set('0', root);
  nodes.set('1', bar);
  nodes.set('2', other);

  const materialize = (id) => {
    const n = nodes.get(id);
    if (!n) return null;
    if (n.url) return { ...n };
    return { ...n, children: (n.children || []).map(materialize).filter(Boolean) };
  };

  const removeRecursive = (id) => {
    const n = nodes.get(id);
    if (!n) return;
    if (n.children) {
      for (const cid of [...n.children]) removeRecursive(cid);
    }
    const parent = nodes.get(n.parentId);
    if (parent?.children) {
      parent.children = parent.children.filter((cid) => cid !== id);
    }
    nodes.delete(id);
  };

  return {
    getTree(cb) {
      cb([materialize('0')]);
    },
    getChildren(id, cb) {
      const n = nodes.get(id);
      cb((n?.children || []).map((cid) => ({ ...nodes.get(cid) })));
    },
    create({ parentId, title, url }, cb) {
      const id = String(nextId++);
      let storedUrl = url;
      if (storedUrl && /^https?:\/\/[^/]+$/.test(storedUrl)) storedUrl = storedUrl + '/';
      const node = storedUrl ? { id, parentId, title, url: storedUrl } : { id, parentId, title, children: [] };
      nodes.set(id, node);
      const parent = nodes.get(parentId);
      parent.children.push(id);
      cb({ ...node });
    },
    remove(id, cb) {
      removeRecursive(id);
      cb?.();
    },
    removeTree(id, cb) {
      removeRecursive(id);
      cb?.();
    }
  };
}

test('bookmark backup survives full uninstall/reinstall with empty local and sync storage', async () => {
  const bookmarks = createMockBookmarks();
  const originalChrome = { ...createMockChrome(), bookmarks };

  const state = createDefaultState();
  state.settings.dialWidth = 280;
  state.settings.dialAspectRatio = '16:9';
  state.settings.theme = 'retro';
  state.folders = [
    { id: 'f_ai', name: 'AI Tools', order: 0 },
    { id: 'f_social', name: 'Social', order: 1 }
  ];
  state.dials = [
    {
      id: 'd_claude',
      title: 'Claude',
      url: 'https://claude.ai',
      thumbnailUrl: 'https://logo.clearbit.com/claude.ai?size=256',
      folderId: 'f_ai',
      order: 0
    },
    {
      id: 'd_fb',
      title: 'Facebook',
      url: 'https://www.facebook.com',
      thumbnailUrl: '',
      folderId: 'f_social',
      order: 1
    }
  ];

  // Add a normal user bookmark in Bookmarks Bar (Ctrl+D style) — must NEVER leak into Speed Dial
  await new Promise((r) => bookmarks.create({ parentId: '1', title: 'Private Site', url: 'https://private.example.com' }, r));

  const backedUp = await backupStateToBookmarks(state, originalChrome);
  assert.equal(backedUp.folderCount, 2);
  assert.equal(backedUp.dialCount, 2);

  // Simulate uninstall + reinstall: brand new empty local & sync storage, same Chrome Bookmarks!
  const reinstalledChrome = { ...createMockChrome(), bookmarks };
  const installRes = await handleInstallSync(reinstalledChrome);
  assert.equal(installRes.restored, true);
  assert.equal(installRes.source, 'bookmarks');
  assert.equal(installRes.state.folders.length, 2);
  assert.equal(installRes.state.dials.length, 2);
  assert.equal(installRes.state.settings.dialWidth, 280);
  assert.equal(installRes.state.settings.dialAspectRatio, '16:9');
  assert.equal(installRes.state.settings.theme, 'retro');
  assert.equal(
    installRes.state.dials.find((d) => d.title === 'Claude').thumbnailUrl,
    'https://logo.clearbit.com/claude.ai?size=256'
  );
  assert.equal(
    installRes.state.dials.find((d) => d.title === 'Facebook').folderId,
    'f_social'
  );

  // Also test direct restoreStateFromBookmarks
  const direct = await restoreStateFromBookmarks(reinstalledChrome);
  assert.equal(direct.dialCount, 2);
  assert.equal(direct.state.dials.some((d) => d.url === 'https://private.example.com'), false);
});

test('validateAndNormalizeState clamps dialWidth and validates dialAspectRatio', () => {
  const low = validateAndNormalizeState({ settings: { dialWidth: 50, dialAspectRatio: '16:10' } });
  assert.equal(low.settings.dialWidth, 100);
  assert.equal(low.settings.dialAspectRatio, '16:10');

  const high = validateAndNormalizeState({ settings: { dialWidth: 999, dialAspectRatio: '21:9' } });
  assert.equal(high.settings.dialWidth, 640);
  assert.equal(high.settings.dialAspectRatio, '4:3');

  const wide = validateAndNormalizeState({ settings: { dialWidth: 320, dialAspectRatio: '16:9' } });
  assert.equal(wide.settings.dialWidth, 320);
  assert.equal(wide.settings.dialAspectRatio, '16:9');
});

test('manifest.json includes bookmarks permission for uninstall-proof backup', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.ok(manifest.permissions.includes('bookmarks'));
});


test('export/import and bookmark backup/restore preserve exact per-folder and global dial sort order', async () => {
  const bookmarks = createMockBookmarks();
  const chrome = { ...createMockChrome(), bookmarks };

  const state = createDefaultState();
  state.folders = [
    { id: 'f_a', name: 'Alpha', order: 0 },
    { id: 'f_b', name: 'Beta', order: 1 }
  ];
  // Intentionally interleaved custom order across folders
  state.dials = [
    { id: 'd1', title: 'B-First', url: 'https://b1.example.com', thumbnailUrl: '', folderId: 'f_b', order: 0 },
    { id: 'd2', title: 'A-First', url: 'https://a1.example.com', thumbnailUrl: '', folderId: 'f_a', order: 1 },
    { id: 'd3', title: 'B-Second', url: 'https://b2.example.com', thumbnailUrl: '', folderId: 'f_b', order: 2 },
    { id: 'd4', title: 'A-Second', url: 'https://a2.example.com', thumbnailUrl: '', folderId: 'f_a', order: 3 }
  ];

  // 1. JSON export / import
  const json = exportStateToJson(state);
  const imported = parseImportedJson(json);
  assert.deepEqual(
    imported.dials.map((d) => d.title),
    ['B-First', 'A-First', 'B-Second', 'A-Second']
  );
  assert.deepEqual(
    imported.dials.filter((d) => d.folderId === 'f_a').map((d) => d.title),
    ['A-First', 'A-Second']
  );
  assert.deepEqual(
    imported.dials.filter((d) => d.folderId === 'f_b').map((d) => d.title),
    ['B-First', 'B-Second']
  );

  // 2. Chrome Bookmarks backup / restore
  await backupStateToBookmarks(state, chrome);
  const restored = await restoreStateFromBookmarks(chrome);
  assert.deepEqual(
    restored.state.dials.map((d) => d.title),
    ['B-First', 'A-First', 'B-Second', 'A-Second']
  );
  assert.deepEqual(
    restored.state.dials.filter((d) => d.folderId === 'f_a').map((d) => d.title),
    ['A-First', 'A-Second']
  );
  assert.deepEqual(
    restored.state.dials.filter((d) => d.folderId === 'f_b').map((d) => d.title),
    ['B-First', 'B-Second']
  );
});


test('validateAndNormalizeState preserves clickSound and animationsEnabled booleans', () => {
  const defaults = validateAndNormalizeState({});
  assert.equal(defaults.settings.clickSound, true);
  assert.equal(defaults.settings.animationsEnabled, true);

  const disabled = validateAndNormalizeState({
    settings: { clickSound: false, animationsEnabled: false }
  });
  assert.equal(disabled.settings.clickSound, false);
  assert.equal(disabled.settings.animationsEnabled, false);

  const invalid = validateAndNormalizeState({
    settings: { clickSound: 'nope', animationsEnabled: 0 }
  });
  assert.equal(invalid.settings.clickSound, true);
  assert.equal(invalid.settings.animationsEnabled, true);
});
