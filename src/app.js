import { BACKGROUNDS, BACKGROUND_CATEGORIES } from './backgrounds.js';
import { createDefaultState, generateId, isSafeHttpUrl, normalizeUrl } from './defaults.js';
import {
  SYNC_QUOTA_BYTES,
  consumeInstallNotice,
  estimateStateBytes,
  exportStateToJson,
  getChromeSyncStatus,
  loadFromSync,
  loadInitialState,
  parseImportedJson,
  saveToLocal,
  saveToSync,
  validateAndNormalizeState
} from './sync-store.js';
import { getBrandGradient } from './thumbnails.js';
import { SIZE_CONFIG } from './wall-layout.js';
import {
  applyThemeAndBackground,
  mountDialThumbnail,
  renderFolderBar,
  renderSyncStatus,
  renderWall,
  showToast
} from './ui.js';

let appState = createDefaultState();
let syncStatus = { status: 'preview', email: '', canSync: false };
let lastSyncMeta = null;
let syncTimer = null;

const uiState = {
  isEditing: false,
  searchQuery: '',
  pageIndex: 0,
  editingDialId: null,
  activeBgCategory: 'Classic'
};

const chromeApi = globalThis.chrome;

function getFilteredDials() {
  const folderId = appState.settings.activeFolderId;
  const query = uiState.searchQuery.trim().toLowerCase();
  const folderMap = new Map(appState.folders.map((f) => [f.id, f.name.toLowerCase()]));

  return appState.dials.filter((dial) => {
    if (folderId !== 'all' && dial.folderId !== folderId) return false;
    if (!query) return true;
    const folderName = folderMap.get(dial.folderId) || '';
    return (
      dial.title.toLowerCase().includes(query) ||
      dial.url.toLowerCase().includes(query) ||
      folderName.includes(query)
    );
  });
}

function renderAll() {
  applyThemeAndBackground(appState.settings);

  renderFolderBar(appState.folders, appState.settings.activeFolderId, {
    onSelectFolder: (folderId) => {
      appState.settings.activeFolderId = folderId;
      uiState.pageIndex = 0;
      persistState({ sync: true });
      renderAll();
    },
    onCreateFolderQuick: () => {
      openFolderModal();
      document.getElementById('folder-new-name')?.focus();
    },
    onFolderContextMenu: (e, folderId) => openFolderContextMenu(e, folderId)
  });

  const editToolbar = document.getElementById('edit-toolbar');
  editToolbar?.classList.toggle('hidden', !uiState.isEditing);
  const btnEdit = document.getElementById('btn-edit');
  if (btnEdit) {
    btnEdit.textContent = uiState.isEditing ? 'Done' : 'Edit';
    btnEdit.classList.toggle('pill-primary', uiState.isEditing);
  }

  document.querySelectorAll('#size-selector button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.size === appState.settings.dialSize);
  });

  const filtered = getFilteredDials();
  const pageInfo = renderWall(filtered, appState.settings, uiState, {
    onSelectPage: (page) => {
      uiState.pageIndex = page;
      renderAll();
    },
    onOpenAddDial: () => openDialModal(null),
    onEditDial: (id) => openDialModal(id),
    onDeleteDial: (id) => deleteDial(id),
    onReorderDials: (draggedId, targetId) => reorderDials(draggedId, targetId),
    onDialContextMenu: (e, id) => openDialContextMenu(e, id),
    onClearSearch: () => clearSearch()
  });
  uiState.pageIndex = pageInfo.page;

  renderSyncStatus(syncStatus, lastSyncMeta);
  updateQuotaDisplay();
  syncSettingsModalControls();
}

function syncSettingsModalControls() {
  const s = appState.settings;
  document.querySelectorAll('#settings-theme-selector button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === s.theme);
  });
  document.querySelectorAll('#settings-preset-selector button').forEach((btn) => {
    const cfg = SIZE_CONFIG[btn.dataset.size];
    const isMatch = cfg && cfg.cols === s.columns && cfg.rows === s.rows;
    btn.classList.toggle('active', Boolean(isMatch));
  });

  const colsInput = document.getElementById('setting-columns');
  const rowsInput = document.getElementById('setting-rows');
  const scaleInput = document.getElementById('setting-wall-scale');
  const curveInput = document.getElementById('setting-curve');
  const reflInput = document.getElementById('setting-reflection');
  const labelsInput = document.getElementById('setting-always-labels');

  if (colsInput) colsInput.value = String(s.columns);
  if (rowsInput) rowsInput.value = String(s.rows);
  if (scaleInput) scaleInput.value = String(s.wallScale);
  if (curveInput) curveInput.value = String(s.curveIntensity);
  if (reflInput) reflInput.checked = Boolean(s.showReflection);
  if (labelsInput) labelsInput.checked = Boolean(s.alwaysShowLabels);

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText('val-columns', String(s.columns));
  setText('val-rows', String(s.rows));
  setText('val-wall-scale', `${s.wallScale}%`);
  setText('val-curve', `${s.curveIntensity}%`);
}

function applySizePreset(sizeKey) {
  const cfg = SIZE_CONFIG[sizeKey];
  if (!cfg) return;
  appState.settings.dialSize = sizeKey;
  appState.settings.columns = cfg.cols;
  appState.settings.rows = cfg.rows;
  uiState.pageIndex = 0;
  persistState({ sync: true });
  renderAll();
}

function updateQuotaDisplay() {
  const bytes = estimateStateBytes(appState);
  const kb = (bytes / 1024).toFixed(1);
  const maxKb = (SYNC_QUOTA_BYTES / 1024).toFixed(0);
  const pct = Math.min(100, (bytes / SYNC_QUOTA_BYTES) * 100);

  const label = document.getElementById('quota-label');
  const fill = document.getElementById('quota-fill');
  if (label) label.textContent = `${kb} KB / ${maxKb} KB`;
  if (fill) fill.style.width = `${pct.toFixed(1)}%`;
}

async function persistState({ sync = true } = {}) {
  appState.updatedAt = Date.now();
  appState = await saveToLocal(appState, chromeApi);
  updateQuotaDisplay();

  if (!sync || !syncStatus.canSync) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    try {
      const res = await saveToSync(appState, chromeApi);
      lastSyncMeta = res.meta;
      renderSyncStatus(syncStatus, lastSyncMeta);
    } catch (err) {
      showToast(err.message || 'Failed to sync to Chrome account.', 'error');
    }
  }, 400);
}

// ============================================================
// Dial CRUD & Drag Reorder
// ============================================================
function openDialModal(dialId) {
  uiState.editingDialId = dialId;
  const modal = document.getElementById('dial-modal');
  const titleEl = document.getElementById('dial-modal-title');
  const urlInput = document.getElementById('dial-url-input');
  const nameInput = document.getElementById('dial-title-input');
  const thumbInput = document.getElementById('dial-thumb-input');
  const folderSelect = document.getElementById('dial-folder-select');
  const delBtn = document.getElementById('btn-delete-dial');

  populateFolderSelect(folderSelect);

  const existing = dialId ? appState.dials.find((d) => d.id === dialId) : null;
  if (existing) {
    titleEl.textContent = 'Edit Speed Dial';
    urlInput.value = existing.url;
    nameInput.value = existing.title;
    thumbInput.value = existing.thumbnailUrl || '';
    folderSelect.value = existing.folderId || '';
    delBtn.classList.remove('hidden');
  } else {
    titleEl.textContent = 'Add Speed Dial';
    urlInput.value = '';
    nameInput.value = '';
    thumbInput.value = '';
    folderSelect.value =
      appState.settings.activeFolderId !== 'all' ? appState.settings.activeFolderId : '';
    delBtn.classList.add('hidden');
  }

  refreshDialModalPreview();
  modal.classList.remove('hidden');
  urlInput.focus();
}

function populateFolderSelect(selectEl) {
  if (!selectEl) return;
  const current = selectEl.value;
  selectEl.replaceChildren();
  const noneOpt = document.createElement('option');
  noneOpt.value = '';
  noneOpt.textContent = 'None (All only)';
  selectEl.appendChild(noneOpt);

  for (const f of appState.folders) {
    const opt = document.createElement('option');
    opt.value = f.id;
    opt.textContent = f.name;
    selectEl.appendChild(opt);
  }
  if (current) selectEl.value = current;
}

function refreshDialModalPreview() {
  const box = document.getElementById('dial-preview-box');
  if (!box) return;
  box.replaceChildren();

  const rawUrl = document.getElementById('dial-url-input')?.value || '';
  const normUrl = normalizeUrl(rawUrl);
  const title = document.getElementById('dial-title-input')?.value.trim() || 'Preview';
  const thumb = document.getElementById('dial-thumb-input')?.value.trim() || '';

  if (!normUrl && !isSafeHttpUrl(thumb)) {
    const fallback = document.createElement('div');
    fallback.className = 'dial-fallback';
    const brand = getBrandGradient('https://apple.com', title);
    fallback.style.background = `linear-gradient(145deg, ${brand.from}, ${brand.to})`;
    const mono = document.createElement('span');
    mono.className = 'dial-monogram';
    mono.textContent = brand.monogram;
    fallback.appendChild(mono);
    box.appendChild(fallback);
    return;
  }

  mountDialThumbnail(box, {
    url: normUrl || 'https://example.com',
    title,
    thumbnailUrl: thumb
  });
}

function saveDialFromModal(e) {
  e.preventDefault();
  const rawUrl = document.getElementById('dial-url-input').value;
  const url = normalizeUrl(rawUrl);
  if (!url) {
    showToast('Please enter a valid http(s) URL.', 'error');
    return;
  }

  const rawTitle = document.getElementById('dial-title-input').value.trim();
  const title = rawTitle || new URL(url).hostname.replace(/^www\./, '');
  const folderId = document.getElementById('dial-folder-select').value;
  const rawThumb = document.getElementById('dial-thumb-input').value.trim();
  if (rawThumb && !isSafeHttpUrl(rawThumb)) {
    showToast('Thumbnail URL must start with http:// or https://', 'error');
    return;
  }

  if (uiState.editingDialId) {
    const target = appState.dials.find((d) => d.id === uiState.editingDialId);
    if (target) {
      target.url = url;
      target.title = title;
      target.folderId = folderId;
      target.thumbnailUrl = rawThumb;
    }
    showToast('Speed dial updated.');
  } else {
    appState.dials.push({
      id: generateId('d'),
      title,
      url,
      thumbnailUrl: rawThumb,
      folderId,
      order: appState.dials.length
    });
    showToast('Speed dial added.');
  }

  closeAllModals();
  persistState({ sync: true });
  renderAll();
}

function deleteDial(dialId) {
  appState.dials = appState.dials.filter((d) => d.id !== dialId);
  appState.dials.forEach((d, idx) => {
    d.order = idx;
  });
  closeAllModals();
  persistState({ sync: true });
  renderAll();
  showToast('Speed dial removed.');
}

function reorderDials(draggedId, targetId) {
  const fromIdx = appState.dials.findIndex((d) => d.id === draggedId);
  const toIdx = appState.dials.findIndex((d) => d.id === targetId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
  const [moved] = appState.dials.splice(fromIdx, 1);
  appState.dials.splice(toIdx, 0, moved);
  appState.dials.forEach((d, idx) => {
    d.order = idx;
  });
  persistState({ sync: true });
  renderAll();
}

// ============================================================
// Folder CRUD
// ============================================================
function openFolderModal() {
  renderFolderManageList();
  document.getElementById('folder-modal')?.classList.remove('hidden');
}

function renderFolderManageList() {
  const list = document.getElementById('folder-manage-list');
  if (!list) return;
  list.replaceChildren();

  appState.folders.forEach((folder, idx) => {
    const li = document.createElement('li');
    li.className = 'folder-manage-item';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'folder-manage-name';
    nameSpan.textContent = folder.name;

    const actions = document.createElement('div');
    actions.className = 'folder-manage-actions';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'pill-btn pill-compact';
    upBtn.textContent = '↑';
    upBtn.disabled = idx === 0;
    upBtn.addEventListener('click', () => moveFolder(idx, -1));

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'pill-btn pill-compact';
    downBtn.textContent = '↓';
    downBtn.disabled = idx === appState.folders.length - 1;
    downBtn.addEventListener('click', () => moveFolder(idx, 1));

    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'pill-btn pill-compact';
    renameBtn.textContent = 'Rename';
    renameBtn.addEventListener('click', () => renameFolder(folder.id));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'pill-btn pill-compact pill-danger';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => deleteFolder(folder.id));

    actions.append(upBtn, downBtn, renameBtn, delBtn);
    li.append(nameSpan, actions);
    list.appendChild(li);
  });
}

function createFolder(name) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return null;
  const folder = { id: generateId('f'), name: clean, order: appState.folders.length };
  appState.folders.push(folder);
  persistState({ sync: true });
  renderFolderManageList();
  renderAll();
  return folder;
}

function renameFolder(folderId) {
  const folder = appState.folders.find((f) => f.id === folderId);
  if (!folder) return;
  const nextName = prompt('Rename folder:', folder.name);
  if (nextName && nextName.trim()) {
    folder.name = nextName.trim().slice(0, 40);
    persistState({ sync: true });
    renderFolderManageList();
    renderAll();
  }
}

function moveFolder(index, delta) {
  const targetIdx = index + delta;
  if (targetIdx < 0 || targetIdx >= appState.folders.length) return;
  const [item] = appState.folders.splice(index, 1);
  appState.folders.splice(targetIdx, 0, item);
  appState.folders.forEach((f, idx) => {
    f.order = idx;
  });
  persistState({ sync: true });
  renderFolderManageList();
  renderAll();
}

function deleteFolder(folderId) {
  appState.folders = appState.folders.filter((f) => f.id !== folderId);
  appState.folders.forEach((f, idx) => {
    f.order = idx;
  });
  appState.dials.forEach((d) => {
    if (d.folderId === folderId) d.folderId = '';
  });
  if (appState.settings.activeFolderId === folderId) {
    appState.settings.activeFolderId = 'all';
  }
  persistState({ sync: true });
  renderFolderManageList();
  renderAll();
  showToast('Folder deleted. Dials remain in All.');
}

// ============================================================
// Curated Backgrounds Modal
// ============================================================
function openBgModal() {
  renderBgModal();
  document.getElementById('bg-modal')?.classList.remove('hidden');
}

function renderBgModal() {
  const tabsEl = document.getElementById('bg-category-tabs');
  const gridEl = document.getElementById('bg-grid');
  const reflToggle = document.getElementById('toggle-reflection');
  const customInput = document.getElementById('bg-custom-url');
  if (!tabsEl || !gridEl) return;

  if (reflToggle) reflToggle.checked = appState.settings.showReflection;
  if (customInput) customInput.value = appState.settings.customBackgroundUrl || '';

  tabsEl.replaceChildren();
  for (const cat of BACKGROUND_CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pill-btn pill-compact${uiState.activeBgCategory === cat ? ' pill-primary' : ''}`;
    btn.textContent = cat;
    btn.addEventListener('click', () => {
      uiState.activeBgCategory = cat;
      renderBgModal();
    });
    tabsEl.appendChild(btn);
  }

  gridEl.replaceChildren();
  const list = BACKGROUNDS.filter((b) => b.category === uiState.activeBgCategory);
  for (const bg of list) {
    const card = document.createElement('button');
    card.type = 'button';
    const isActive = !appState.settings.customBackgroundUrl && appState.settings.backgroundId === bg.id;
    card.className = `bg-card${isActive ? ' active' : ''}`;

    const thumb = document.createElement('div');
    thumb.className = 'bg-card-thumb';
    thumb.style.backgroundColor = bg.fallbackColor;
    if (bg.type === 'image') {
      thumb.style.backgroundImage = `url("${bg.thumbUrl}")`;
    } else {
      thumb.style.backgroundImage = bg.previewStyle || bg.value;
    }

    const name = document.createElement('div');
    name.className = 'bg-card-name';
    name.textContent = bg.name;

    card.append(thumb, name);
    card.addEventListener('click', () => {
      appState.settings.backgroundId = bg.id;
      appState.settings.customBackgroundUrl = '';
      persistState({ sync: true });
      renderBgModal();
      renderAll();
    });
    gridEl.appendChild(card);
  }
}

// ============================================================
// Context Menus
// ============================================================
function closeContextMenu() {
  document.getElementById('context-menu')?.classList.add('hidden');
}

function positionContextMenu(menu, x, y) {
  menu.classList.remove('hidden');
  const rect = menu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 10);
  const top = Math.min(y, window.innerHeight - rect.height - 10);
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;
}

function openDialContextMenu(e, dialId) {
  const dial = appState.dials.find((d) => d.id === dialId);
  const menu = document.getElementById('context-menu');
  if (!dial || !menu) return;
  menu.replaceChildren();

  const addItem = (label, onClick, isDanger = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    if (isDanger) btn.className = 'danger';
    btn.addEventListener('click', () => {
      closeContextMenu();
      onClick();
    });
    menu.appendChild(btn);
  };

  addItem('Open in New Tab', () => window.open(dial.url, '_blank', 'noopener'));
  addItem('Edit Speed Dial', () => openDialModal(dial.id));

  if (appState.folders.length) {
    const sep = document.createElement('div');
    sep.className = 'context-sep';
    menu.appendChild(sep);
    for (const f of appState.folders) {
      const prefix = dial.folderId === f.id ? '✓ ' : 'Move to: ';
      addItem(`${prefix}${f.name}`, () => {
        dial.folderId = f.id;
        persistState({ sync: true });
        renderAll();
      });
    }
  }

  const sep2 = document.createElement('div');
  sep2.className = 'context-sep';
  menu.appendChild(sep2);
  addItem('Delete Dial', () => deleteDial(dial.id), true);

  positionContextMenu(menu, e.clientX, e.clientY);
}

function openFolderContextMenu(e, folderId) {
  const menu = document.getElementById('context-menu');
  if (!menu) return;
  menu.replaceChildren();

  const addItem = (label, onClick, isDanger = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    if (isDanger) btn.className = 'danger';
    btn.addEventListener('click', () => {
      closeContextMenu();
      onClick();
    });
    menu.appendChild(btn);
  };

  addItem('Rename Folder', () => renameFolder(folderId));
  addItem('Delete Folder', () => deleteFolder(folderId), true);
  positionContextMenu(menu, e.clientX, e.clientY);
}

// ============================================================
// Search & Modals
// ============================================================
function clearSearch() {
  uiState.searchQuery = '';
  const input = document.getElementById('search-input');
  if (input) input.value = '';
  document.getElementById('search-clear')?.classList.add('hidden');
  uiState.pageIndex = 0;
  renderAll();
}

function closeAllModals() {
  document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
  closeContextMenu();
}

// ============================================================
// Sync & Backup Actions
// ============================================================
async function handleExplicitBackup() {
  syncStatus = await getChromeSyncStatus(chromeApi);
  if (!syncStatus.canSync) {
    renderSyncStatus(syncStatus, lastSyncMeta);
    showToast('Sign into Chrome and enable Sync first.', 'error');
    return;
  }
  try {
    appState.updatedAt = Date.now();
    await saveToLocal(appState, chromeApi);
    const res = await saveToSync(appState, chromeApi);
    lastSyncMeta = res.meta;
    renderSyncStatus(syncStatus, lastSyncMeta);
    showToast('Backed up to your Chrome account!');
  } catch (err) {
    showToast(err.message || 'Backup failed.', 'error');
  }
}

async function handleExplicitRestore() {
  syncStatus = await getChromeSyncStatus(chromeApi);
  if (!syncStatus.canSync) {
    renderSyncStatus(syncStatus, lastSyncMeta);
    showToast('Sign into Chrome and enable Sync first.', 'error');
    return;
  }
  try {
    const synced = await loadFromSync(chromeApi);
    if (!synced?.state) {
      showToast('No saved Kool Speed Dial backup found in this Chrome account.', 'error');
      return;
    }
    appState = await saveToLocal(synced.state, chromeApi);
    lastSyncMeta = synced.meta;
    uiState.pageIndex = 0;
    renderAll();
    showToast(`Restored ${appState.dials.length} dials from your Chrome account!`);
  } catch (err) {
    showToast(err.message || 'Restore failed.', 'error');
  }
}

function bindEvents() {
  // Close modals
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal)?.classList.add('hidden');
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) backdrop.classList.add('hidden');
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#context-menu')) closeContextMenu();
  });

  // Bottom & Toolbar controls
  document.getElementById('btn-edit')?.addEventListener('click', () => {
    uiState.isEditing = !uiState.isEditing;
    renderAll();
  });
  document.getElementById('toolbar-done')?.addEventListener('click', () => {
    uiState.isEditing = false;
    renderAll();
  });
  document.getElementById('btn-add-dial')?.addEventListener('click', () => openDialModal(null));
  document.getElementById('toolbar-add-dial')?.addEventListener('click', () => openDialModal(null));
  document.getElementById('toolbar-manage-folders')?.addEventListener('click', openFolderModal);
  document.getElementById('btn-backgrounds')?.addEventListener('click', openBgModal);

  document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
    appState.settings.theme = appState.settings.theme === 'modern' ? 'retro' : 'modern';
    persistState({ sync: true });
    renderAll();
  });

  const openSyncModal = async () => {
    syncStatus = await getChromeSyncStatus(chromeApi);
    renderSyncStatus(syncStatus, lastSyncMeta);
    updateQuotaDisplay();
    document.getElementById('sync-modal')?.classList.remove('hidden');
  };
  document.getElementById('btn-sync')?.addEventListener('click', openSyncModal);
  document.getElementById('sync-status-pill')?.addEventListener('click', openSyncModal);
  document.getElementById('profile-banner-setup')?.addEventListener('click', openSyncModal);
  document.getElementById('profile-banner-dismiss')?.addEventListener('click', () => {
    sessionStorage.setItem('ksd_banner_dismissed', '1');
    document.getElementById('profile-banner')?.classList.add('hidden');
  });

  // Dial size selector (Edit mode)
  document.querySelectorAll('#size-selector button').forEach((btn) => {
    btn.addEventListener('click', () => applySizePreset(btn.dataset.size));
  });

  // Settings cog & modal controls
  document.getElementById('btn-settings')?.addEventListener('click', () => {
    syncSettingsModalControls();
    document.getElementById('settings-modal')?.classList.remove('hidden');
  });
  document.querySelectorAll('#settings-theme-selector button').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.settings.theme = btn.dataset.theme === 'retro' ? 'retro' : 'modern';
      persistState({ sync: true });
      renderAll();
    });
  });
  document.querySelectorAll('#settings-preset-selector button').forEach((btn) => {
    btn.addEventListener('click', () => applySizePreset(btn.dataset.size));
  });

  const bindRangeSetting = (id, key, onBeforeRender) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      appState.settings[key] = Number.parseInt(e.target.value, 10);
      onBeforeRender?.();
      persistState({ sync: true });
      renderAll();
    });
  };
  bindRangeSetting('setting-columns', 'columns', () => {
    uiState.pageIndex = 0;
  });
  bindRangeSetting('setting-rows', 'rows', () => {
    uiState.pageIndex = 0;
  });
  bindRangeSetting('setting-wall-scale', 'wallScale');
  bindRangeSetting('setting-curve', 'curveIntensity');

  document.getElementById('setting-reflection')?.addEventListener('change', (e) => {
    appState.settings.showReflection = e.target.checked;
    persistState({ sync: true });
    renderAll();
  });
  document.getElementById('setting-always-labels')?.addEventListener('change', (e) => {
    appState.settings.alwaysShowLabels = e.target.checked;
    persistState({ sync: true });
    renderAll();
  });
  document.getElementById('settings-open-bg')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.add('hidden');
    openBgModal();
  });
  document.getElementById('settings-open-sync')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.add('hidden');
    openSyncModal();
  });

  // Pagination
  document.getElementById('page-prev')?.addEventListener('click', () => {
    uiState.pageIndex = Math.max(0, uiState.pageIndex - 1);
    renderAll();
  });
  document.getElementById('page-next')?.addEventListener('click', () => {
    uiState.pageIndex += 1;
    renderAll();
  });

  // Search
  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  searchInput?.addEventListener('input', () => {
    uiState.searchQuery = searchInput.value;
    uiState.pageIndex = 0;
    searchClear?.classList.toggle('hidden', !uiState.searchQuery);
    renderAll();
  });
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && uiState.searchQuery.trim()) {
      const first = getFilteredDials()[0];
      if (first) window.location.href = first.url;
    }
  });
  searchClear?.addEventListener('click', clearSearch);

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if ((e.key === '/' && !isTyping) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      searchInput?.focus();
      searchInput?.select();
    } else if (e.key === 'Escape') {
      const anyModalOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some(
        (m) => !m.classList.contains('hidden')
      );
      if (anyModalOpen) {
        closeAllModals();
      } else if (uiState.searchQuery) {
        clearSearch();
      } else if (uiState.isEditing) {
        uiState.isEditing = false;
        renderAll();
      }
    }
  });

  // Dial form
  document.getElementById('dial-form')?.addEventListener('submit', saveDialFromModal);
  document.getElementById('btn-refresh-preview')?.addEventListener('click', refreshDialModalPreview);
  document.getElementById('dial-url-input')?.addEventListener('blur', refreshDialModalPreview);
  document.getElementById('dial-thumb-input')?.addEventListener('blur', refreshDialModalPreview);
  document.getElementById('btn-delete-dial')?.addEventListener('click', () => {
    if (uiState.editingDialId) deleteDial(uiState.editingDialId);
  });
  document.getElementById('btn-inline-new-folder')?.addEventListener('click', () => {
    const name = prompt('New folder name:');
    if (name && name.trim()) {
      const created = createFolder(name);
      if (created) {
        const sel = document.getElementById('dial-folder-select');
        populateFolderSelect(sel);
        sel.value = created.id;
      }
    }
  });

  // Folder create form
  document.getElementById('folder-create-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('folder-new-name');
    if (input?.value.trim()) {
      createFolder(input.value);
      input.value = '';
    }
  });

  // Background modal controls
  document.getElementById('toggle-reflection')?.addEventListener('change', (e) => {
    appState.settings.showReflection = e.target.checked;
    persistState({ sync: true });
    renderAll();
  });
  document.getElementById('bg-custom-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = document.getElementById('bg-custom-url')?.value.trim() || '';
    if (!isSafeHttpUrl(val)) {
      showToast('Enter a valid http(s) image URL.', 'error');
      return;
    }
    appState.settings.customBackgroundUrl = val;
    persistState({ sync: true });
    renderBgModal();
    renderAll();
    showToast('Custom background applied.');
  });
  document.getElementById('bg-clear-custom')?.addEventListener('click', () => {
    appState.settings.customBackgroundUrl = '';
    const input = document.getElementById('bg-custom-url');
    if (input) input.value = '';
    persistState({ sync: true });
    renderBgModal();
    renderAll();
  });

  // Sync modal controls
  document.getElementById('btn-backup-now')?.addEventListener('click', handleExplicitBackup);
  document.getElementById('btn-restore-now')?.addEventListener('click', handleExplicitRestore);
  document.getElementById('btn-copy-sync-url')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('chrome://settings/syncSetup');
      showToast('Copied chrome://settings/syncSetup to clipboard.');
    } catch {
      showToast('Open chrome://settings/syncSetup in a new tab.');
    }
  });
  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const json = exportStateToJson(appState);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kool-speed-dial-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSON backup downloaded.');
  });
  document.getElementById('input-import-json')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      appState = parseImportedJson(text);
      await persistState({ sync: true });
      renderAll();
      showToast(`Imported ${appState.dials.length} dials!`);
    } catch (err) {
      showToast(err.message || 'Invalid JSON backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  });
  document.getElementById('btn-reset-defaults')?.addEventListener('click', async () => {
    if (!confirm('Reset all dials, folders, and settings to defaults?')) return;
    appState = createDefaultState();
    await persistState({ sync: true });
    renderAll();
    showToast('Reset to default dials.');
  });

  // Live sync updates from other devices
  chromeApi?.storage?.onChanged?.addListener(async (changes, areaName) => {
    if (areaName !== 'sync' || !changes.ksd_meta) return;
    const incomingMeta = changes.ksd_meta.newValue;
    if (!incomingMeta || incomingMeta.updatedAt <= appState.updatedAt) return;
    try {
      const synced = await loadFromSync(chromeApi);
      if (synced?.state && synced.state.updatedAt > appState.updatedAt) {
        appState = validateAndNormalizeState(synced.state);
        await saveToLocal(appState, chromeApi);
        lastSyncMeta = synced.meta;
        renderAll();
      }
    } catch {
      // Ignore partial chunk updates mid-write
    }
  });
}

async function init() {
  bindEvents();
  syncStatus = await getChromeSyncStatus(chromeApi);
  const initial = await loadInitialState(chromeApi);
  appState = initial.state;
  lastSyncMeta = initial.meta;
  renderAll();

  const notice = await consumeInstallNotice(chromeApi);
  if (notice?.type === 'restored') {
    showToast(
      `Welcome back! Restored ${notice.dialCount} speed dials & ${notice.folderCount} folders from your Chrome account.`
    );
  }
}

init();
