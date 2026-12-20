import { createDefaultState } from './src/defaults.js';
import {
  LOCAL_KEY,
  META_KEY,
  handleInstallSync,
  loadFromLocal,
  loadFromSync,
  saveQuickDial
} from './src/sync-store.js';

const ROOT_MENU_ID = 'ksd_add_root';
const UNASSIGNED_MENU_ID = 'ksd_save_folder__unassigned';
const FOLDER_MENU_PREFIX = 'ksd_save_folder_';

let rebuildPromise = Promise.resolve();

function flashBadge(text, color = '#10b981') {
  try {
    if (!chrome?.action) return;
    chrome.action.setBadgeBackgroundColor({ color });
    chrome.action.setBadgeText({ text });
    setTimeout(() => {
      chrome.action.setBadgeText({ text: '' });
    }, 2000);
  } catch {
    // Ignore badge errors in restricted environments
  }
}

async function getFoldersForMenu() {
  try {
    const local = await loadFromLocal(chrome);
    if (local?.folders) return local.folders;
    const synced = await loadFromSync(chrome);
    if (synced?.state?.folders) return synced.state.folders;
  } catch (err) {
    console.warn('Kool Speed Dial menu folder read failed:', err);
  }
  return createDefaultState().folders;
}

function rebuildContextMenus() {
  if (!chrome?.contextMenus) return Promise.resolve();
  rebuildPromise = rebuildPromise
    .then(
      () =>
        new Promise((resolve) => {
          chrome.contextMenus.removeAll(async () => {
            const folders = await getFoldersForMenu();
            chrome.contextMenus.create({
              id: ROOT_MENU_ID,
              title: 'Add to Kool Speed Dial',
              contexts: ['page', 'link']
            });

            chrome.contextMenus.create({
              id: UNASSIGNED_MENU_ID,
              parentId: ROOT_MENU_ID,
              title: 'All (Unassigned)',
              contexts: ['page', 'link']
            });

            if (folders.length > 0) {
              chrome.contextMenus.create({
                id: 'ksd_save_sep',
                parentId: ROOT_MENU_ID,
                type: 'separator',
                contexts: ['page', 'link']
              });
            }

            for (const folder of folders) {
              chrome.contextMenus.create({
                id: `${FOLDER_MENU_PREFIX}${folder.id}`,
                parentId: ROOT_MENU_ID,
                title: folder.name,
                contexts: ['page', 'link']
              });
            }

            resolve();
          });
        })
    )
    .catch((err) => {
      console.warn('Kool Speed Dial context menu rebuild failed:', err);
    });
  return rebuildPromise;
}

chrome.runtime.onInstalled.addListener(() => {
  handleInstallSync(chrome)
    .catch((err) => {
      console.warn('Kool Speed Dial install sync check failed:', err);
    })
    .finally(() => {
      rebuildContextMenus();
    });
});

chrome.runtime.onStartup.addListener(() => {
  rebuildContextMenus();
});

chrome.storage?.onChanged?.addListener((changes, areaName) => {
  if (
    (areaName === 'local' && changes[LOCAL_KEY]) ||
    (areaName === 'sync' && changes[META_KEY])
  ) {
    rebuildContextMenus();
  }
});

chrome.contextMenus?.onClicked?.addListener(async (info, tab) => {
  if (!info.menuItemId || typeof info.menuItemId !== 'string') return;
  if (!info.menuItemId.startsWith(FOLDER_MENU_PREFIX)) return;

  const folderId =
    info.menuItemId === UNASSIGNED_MENU_ID
      ? ''
      : info.menuItemId.slice(FOLDER_MENU_PREFIX.length);

  const isLink = Boolean(info.linkUrl);
  const targetUrl = isLink ? info.linkUrl : info.pageUrl || tab?.url || '';
  let targetTitle = '';
  if (isLink) {
    targetTitle = (info.selectionText || '').trim();
  } else {
    targetTitle = (tab?.title || '').trim();
  }

  const res = await saveQuickDial({ url: targetUrl, title: targetTitle }, folderId, chrome);
  if (res.saved) {
    flashBadge('✓', '#10b981');
  } else {
    flashBadge('!', '#ef4444');
  }
});