import { BACKGROUNDS, BACKGROUND_CATEGORIES } from './backgrounds.js';
import { createDefaultState, generateId, isSafeHttpUrl, normalizeUrl } from './defaults.js';
import {
  backupStateToBookmarks,
  isBookmarksAvailable,
  restoreStateFromBookmarks
} from './bookmark-backup.js';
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
import {
  assignDialsToFolder,
  createFolderInState,
  deleteFolderInState,
  filterDials,
  moveFolderInState,
  renameFolderInState
} from './folder-ops.js';
import {
  getBrandGradient,
  getFaviconUrl,
  getGoogleImagesLogoSearchUrl,
  getHostname,
  getLogoCandidates
} from './thumbnails.js';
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
let bookmarkBackupTimer = null;
let localIsUntouchedDefault = false;
let logoDebounceTimer = null;
let lastLogoQueryKey = '';
let isPageTransitioning = false;
let wheelAccum = 0;
let wheelLockedUntil = 0;
let wheelResetTimer = null;

const uiState = {
  isEditing: false,
  searchQuery: '',
  pageIndex: 0,
  totalPages: 1,
  editingDialId: null,
  activeBgCategory: 'Classic',
  orgFilter: 'all',
  orgSearch: '',
  orgSelectedIds: new Set(),
  orgRenamingFolderId: null,
  orgDeletingFolderId: null
};

const chromeApi = globalThis.chrome;

function getFilteredDials() {
  return filterDials(
    appState.dials,
    appState.folders,
    appState.settings.activeFolderId,
    uiState.searchQuery,
    { mode: appState.settings.searchMode || 'both' }
  );
}

function syncSearchScopeButtons() {
  const mode = appState.settings.searchMode || 'both';
  document.querySelectorAll('.search-scope-btn[data-search-mode]').forEach((btn) => {
    const active = btn.dataset.searchMode === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
  });

  const input = document.getElementById('search-input');
  if (input) {
    if (mode === 'name') input.placeholder = 'Search Dial Name ( / )';
    else if (mode === 'url') input.placeholder = 'Search URL ( / )';
    else input.placeholder = 'Search Name & URL ( / )';
  }
}

function setSearchMode(mode) {
  if (!['both', 'name', 'url'].includes(mode)) return;
  appState.settings.searchMode = mode;
  uiState.pageIndex = 0;
  persistState({ sync: true });
  renderAll();
  document.getElementById('search-input')?.focus();
}

function cycleSearchMode() {
  const order = ['both', 'name', 'url'];
  const current = appState.settings.searchMode || 'both';
  const next = order[(order.indexOf(current) + 1) % order.length];
  setSearchMode(next);
}

function renderAll() {
  applyThemeAndBackground(appState.settings);
  syncSearchScopeButtons();

  const filtered = getFilteredDials();
  const isSearching = Boolean(uiState.searchQuery.trim());

  renderFolderBar(
    appState.folders,
    appState.settings.activeFolderId,
    {
      onSelectFolder: (folderId) => {
        if (uiState.searchQuery) {
          uiState.searchQuery = '';
          const input = document.getElementById('search-input');
          if (input) input.value = '';
          document.getElementById('search-clear')?.classList.add('hidden');
          collapseSearch();
        }
        appState.settings.activeFolderId = folderId;
        uiState.pageIndex = 0;
        persistState({ sync: true });
        renderAll();
      },
      onCreateFolderQuick: () => openFolderModal({ focusNew: true }),
      onFolderContextMenu: (e, folderId) => openFolderContextMenu(e, folderId),
      onClearSearch: () => clearSearch(),
      onCycleSearchMode: () => cycleSearchMode(),
      onDropDialOnFolder: (dialId, folderId) => {
        const { movedCount } = assignDialsToFolder(appState, [dialId], folderId);
        if (movedCount > 0) {
          const folder = appState.folders.find((f) => f.id === folderId);
          persistState({ sync: true });
          renderAll();
          showToast(`Moved dial to "${folder?.name || 'Folder'}".`);
        }
      }
    },
    { active: isSearching, count: filtered.length, mode: appState.settings.searchMode || 'both' }
  );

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

  const pageInfo = renderWall(filtered, appState.settings, uiState, {
    onSelectPage: (page) => {
      goToPage(page);
    },
    onOpenAddDial: () => openDialModal(null),
    onEditDial: (id) => openDialModal(id),
    onDeleteDial: (id) => deleteDial(id),
    onReorderDials: (draggedId, targetId) => reorderDials(draggedId, targetId),
    onDialContextMenu: (e, id) => openDialContextMenu(e, id),
    onClearSearch: () => clearSearch()
  });
  uiState.pageIndex = pageInfo.page;
  uiState.totalPages = pageInfo.totalPages;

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
  document.querySelectorAll('#settings-hover-selector button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.hover === (s.hoverEffect || 'spotlight'));
  });
  document.querySelectorAll('#settings-aspect-selector button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.aspect === (s.dialAspectRatio || '4:3'));
  });

  const rowsInput = document.getElementById('setting-rows');
  const dialWidthInput = document.getElementById('setting-dial-width');
  const scaleInput = document.getElementById('setting-wall-scale');
  const curveInput = document.getElementById('setting-curve');
  const reflInput = document.getElementById('setting-reflection');
  const labelsInput = document.getElementById('setting-always-labels');
  const soundInput = document.getElementById('setting-click-sound');
  const animInput = document.getElementById('setting-animations');

  const isBookMode = document.documentElement.hasAttribute('data-book-mode');
  const maxRows = isBookMode ? 4 : 6;
  const displayRows = Math.max(1, Math.min(maxRows, s.rows));
  if (rowsInput) {
    rowsInput.max = String(maxRows);
    rowsInput.value = String(displayRows);
  }
  const fillEl = document.getElementById('rows-stepper-fill');
  if (fillEl) {
    // Track spans 5 segments across 6 dots (0% at 1, 100% at 6)
    const pct = ((displayRows - 1) / 5) * 100;
    fillEl.style.width = `calc((100% - 22px) * ${(pct / 100).toFixed(4)})`;
  }
  document.querySelectorAll('#rows-stepper .stepper-dot').forEach((dot) => {
    const val = Number.parseInt(dot.dataset.row, 10);
    dot.disabled = val > maxRows;
    dot.classList.toggle('active', val === displayRows);
    dot.classList.toggle('filled', val < displayRows);
  });
  const decBtn = document.getElementById('rows-step-dec');
  const incBtn = document.getElementById('rows-step-inc');
  if (decBtn) decBtn.disabled = displayRows <= 1;
  if (incBtn) incBtn.disabled = displayRows >= maxRows;

  if (dialWidthInput) dialWidthInput.value = String(s.dialWidth ?? 240);
  if (scaleInput) scaleInput.value = String(s.wallScale);
  if (curveInput) curveInput.value = String(s.curveIntensity);
  if (reflInput) reflInput.checked = Boolean(s.showReflection);
  if (labelsInput) labelsInput.checked = Boolean(s.alwaysShowLabels);
  if (soundInput) soundInput.checked = s.clickSound !== false;
  if (animInput) animInput.checked = s.animationsEnabled !== false;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText('val-rows', `${displayRows} ${displayRows === 1 ? 'row' : 'rows'}`);
  setText('val-dial-width', `${s.dialWidth ?? 240}px`);
  setText('val-wall-scale', `${s.wallScale}%`);
  setText('val-curve', `${s.curveIntensity}%`);
}

function applySizePreset(sizeKey) {
  const cfg = SIZE_CONFIG[sizeKey];
  if (!cfg) return;
  appState.settings.dialSize = sizeKey;
  const presetWidths = {
    large: 300,
    medium: 240,
    small: 196,
    compact: 164
  };
  appState.settings.columns = cfg.cols;
  appState.settings.rows = cfg.rows;
  appState.settings.dialWidth = presetWidths[sizeKey] || 240;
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
  localIsUntouchedDefault = false;
  appState.updatedAt = Date.now();
  appState = await saveToLocal(appState, chromeApi, { markModified: true });
  updateQuotaDisplay();

  if (!sync) return;
  clearTimeout(syncTimer);
  if (isBookmarksAvailable(chromeApi)) {
    clearTimeout(bookmarkBackupTimer);
    bookmarkBackupTimer = setTimeout(() => {
      backupStateToBookmarks(appState, chromeApi).catch((err) => {
        console.warn('Kool Speed Dial bookmark backup failed:', err);
      });
    }, 1200);
  }

  if (!syncStatus.canSync) return;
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
  refreshLogoPicker({ force: true });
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

function syncLogoPickerSelection() {
  const thumbVal = (document.getElementById('dial-thumb-input')?.value || '').trim();
  document.querySelectorAll('#logo-picker-grid .logo-option').forEach((btn) => {
    btn.classList.toggle('active', Boolean(thumbVal) && btn.dataset.logoUrl === thumbVal);
  });
}

function refreshLogoPicker({ force = false } = {}) {
  const grid = document.getElementById('logo-picker-grid');
  const googleLink = document.getElementById('btn-google-logos');
  if (!grid) return;

  const rawUrl = document.getElementById('dial-url-input')?.value || '';
  const normUrl = normalizeUrl(rawUrl);
  const title = document.getElementById('dial-title-input')?.value.trim() || '';

  if (googleLink) {
    googleLink.href = getGoogleImagesLogoSearchUrl(normUrl || rawUrl, title);
  }

  if (!normUrl) {
    lastLogoQueryKey = '';
    grid.replaceChildren();
    const empty = document.createElement('div');
    empty.className = 'logo-picker-empty';
    empty.textContent = 'Type a website URL to see logo options.';
    grid.appendChild(empty);
    return;
  }

  const queryKey = normUrl;
  if (!force && queryKey === lastLogoQueryKey) {
    syncLogoPickerSelection();
    return;
  }
  lastLogoQueryKey = queryKey;

  const candidates = getLogoCandidates(normUrl);
  grid.replaceChildren();
  if (!candidates.length) {
    const empty = document.createElement('div');
    empty.className = 'logo-picker-empty';
    empty.textContent = 'No logo sources available for this URL.';
    grid.appendChild(empty);
    return;
  }

  const currentThumb = (document.getElementById('dial-thumb-input')?.value || '').trim();
  let loadedCount = 0;

  for (const cand of candidates) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'logo-option';
    btn.dataset.logoUrl = cand.url;
    if (currentThumb && currentThumb === cand.url) {
      btn.classList.add('active');
    }
    btn.title = `Use ${cand.label}`;

    const img = document.createElement('img');
    img.alt = cand.label;
    img.loading = 'eager';
    img.src = cand.url;

    const label = document.createElement('span');
    label.className = 'logo-option-label';
    label.textContent = cand.label;

    img.addEventListener('error', () => {
      btn.remove();
      if (grid.children.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'logo-picker-empty';
        empty.textContent = 'No direct logos found. Try "Search Google Images" below.';
        grid.appendChild(empty);
      }
    });
    img.addEventListener('load', () => {
      // Hide tiny broken 1x1 or 16x16 tracking images if a better option exists
      if (img.naturalWidth < 16 || img.naturalHeight < 16) {
        btn.remove();
        return;
      }
      loadedCount += 1;
    });

    btn.addEventListener('click', () => {
      const thumbInput = document.getElementById('dial-thumb-input');
      if (thumbInput) thumbInput.value = cand.url;
      syncLogoPickerSelection();
      refreshDialModalPreview();
    });

    btn.append(img, label);
    grid.appendChild(btn);
  }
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
// Folder CRUD & Dial Organizer
// ============================================================
function openFolderModal({ focusNew = false, renameFolderId = null, filter = null } = {}) {
  uiState.orgDeletingFolderId = null;
  uiState.orgRenamingFolderId = renameFolderId;
  if (filter !== null) {
    uiState.orgFilter = filter;
  } else if (
    uiState.orgFilter !== 'all' &&
    uiState.orgFilter !== 'unassigned' &&
    !appState.folders.some((f) => f.id === uiState.orgFilter)
  ) {
    uiState.orgFilter = 'all';
  }
  renderFolderOrganizer();
  document.getElementById('folder-modal')?.classList.remove('hidden');
  if (renameFolderId) {
    document.querySelector('.folder-inline-edit input')?.focus();
    document.querySelector('.folder-inline-edit input')?.select();
  } else if (focusNew) {
    document.getElementById('folder-new-name')?.focus();
  }
}

function getOrganizerFilteredDials() {
  return filterDials(appState.dials, appState.folders, uiState.orgFilter, uiState.orgSearch);
}

function handleOrganizerDrop(draggedDialId, targetFolderId) {
  const idsToMove =
    uiState.orgSelectedIds.has(draggedDialId) && uiState.orgSelectedIds.size > 1
      ? Array.from(uiState.orgSelectedIds)
      : [draggedDialId];
  const { movedCount } = assignDialsToFolder(appState, idsToMove, targetFolderId);
  if (movedCount > 0) {
    persistState({ sync: true });
    renderFolderOrganizer();
    renderAll();
    const targetName = targetFolderId
      ? appState.folders.find((f) => f.id === targetFolderId)?.name || 'Folder'
      : 'Unassigned';
    showToast(`Moved ${movedCount} dial${movedCount === 1 ? '' : 's'} to ${targetName}.`);
  }
}

function wireFolderDropTarget(el, targetFolderId) {
  el.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    el.classList.add('drag-over');
  });
  el.addEventListener('dragleave', () => {
    el.classList.remove('drag-over');
  });
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    el.classList.remove('drag-over');
    const dialId = e.dataTransfer.getData('text/plain');
    if (dialId) handleOrganizerDrop(dialId, targetFolderId);
  });
}

function renderFolderOrganizer() {
  const counts = new Map();
  let unassignedCount = 0;
  for (const d of appState.dials) {
    if (!d.folderId) unassignedCount += 1;
    else counts.set(d.folderId, (counts.get(d.folderId) || 0) + 1);
  }

  const allBtn = document.getElementById('org-filter-all');
  const unBtn = document.getElementById('org-filter-unassigned');
  const allCountEl = document.getElementById('org-count-all');
  const unCountEl = document.getElementById('org-count-unassigned');
  if (allCountEl) allCountEl.textContent = String(appState.dials.length);
  if (unCountEl) unCountEl.textContent = String(unassignedCount);
  allBtn?.classList.toggle('active', uiState.orgFilter === 'all');
  unBtn?.classList.toggle('active', uiState.orgFilter === 'unassigned');

  const list = document.getElementById('folder-manage-list');
  if (list) {
    list.replaceChildren();
    appState.folders.forEach((folder, idx) => {
      const li = document.createElement('li');
      li.className = `folder-manage-item${uiState.orgFilter === folder.id ? ' active' : ''}`;
      wireFolderDropTarget(li, folder.id);

      const row = document.createElement('div');
      row.className = 'folder-manage-row';

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'folder-select-btn';
      const nameSpan = document.createElement('span');
      nameSpan.className = 'folder-select-name';
      nameSpan.textContent = folder.name;
      const badge = document.createElement('span');
      badge.className = 'folder-count-badge';
      badge.textContent = String(counts.get(folder.id) || 0);
      selectBtn.append(nameSpan, badge);
      selectBtn.addEventListener('click', () => {
        uiState.orgFilter = folder.id;
        uiState.orgSelectedIds.clear();
        renderFolderOrganizer();
      });

      const actions = document.createElement('div');
      actions.className = 'folder-manage-actions';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'pill-btn folder-icon-btn';
      upBtn.textContent = '↑';
      upBtn.title = 'Move Up';
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => moveFolder(idx, -1));

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'pill-btn folder-icon-btn';
      downBtn.textContent = '↓';
      downBtn.title = 'Move Down';
      downBtn.disabled = idx === appState.folders.length - 1;
      downBtn.addEventListener('click', () => moveFolder(idx, 1));

      const renameBtn = document.createElement('button');
      renameBtn.type = 'button';
      renameBtn.className = 'pill-btn folder-icon-btn';
      renameBtn.textContent = '✎';
      renameBtn.title = 'Rename Folder';
      renameBtn.addEventListener('click', () => {
        uiState.orgDeletingFolderId = null;
        uiState.orgRenamingFolderId = folder.id;
        renderFolderOrganizer();
        document.querySelector('.folder-inline-edit input')?.focus();
        document.querySelector('.folder-inline-edit input')?.select();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'pill-btn pill-danger folder-icon-btn';
      delBtn.textContent = '✕';
      delBtn.title = 'Delete Folder';
      delBtn.addEventListener('click', () => {
        const folderDialCount = counts.get(folder.id) || 0;
        if (folderDialCount === 0) {
          deleteFolder(folder.id, '');
        } else {
          uiState.orgRenamingFolderId = null;
          uiState.orgDeletingFolderId =
            uiState.orgDeletingFolderId === folder.id ? null : folder.id;
          renderFolderOrganizer();
        }
      });

      actions.append(upBtn, downBtn, renameBtn, delBtn);
      row.append(selectBtn, actions);
      li.appendChild(row);

      if (uiState.orgRenamingFolderId === folder.id) {
        const editForm = document.createElement('form');
        editForm.className = 'folder-inline-edit';
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 40;
        input.value = folder.name;
        input.required = true;
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            uiState.orgRenamingFolderId = null;
            renderFolderOrganizer();
          }
        });
        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'pill-btn pill-primary folder-icon-btn';
        saveBtn.textContent = 'Save';
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'pill-btn folder-icon-btn';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
          uiState.orgRenamingFolderId = null;
          renderFolderOrganizer();
        });
        editForm.addEventListener('submit', (e) => {
          e.preventDefault();
          if (renameFolderInState(appState, folder.id, input.value)) {
            uiState.orgRenamingFolderId = null;
            persistState({ sync: true });
            renderFolderOrganizer();
            renderAll();
            showToast('Folder renamed.');
          }
        });
        editForm.append(input, saveBtn, cancelBtn);
        li.appendChild(editForm);
      }

      if (uiState.orgDeletingFolderId === folder.id) {
        const confirmBox = document.createElement('div');
        confirmBox.className = 'folder-delete-confirm';
        const msg = document.createElement('span');
        msg.className = 'folder-delete-msg';
        const n = counts.get(folder.id) || 0;
        msg.textContent = `Move ${n} dial${n === 1 ? '' : 's'} to:`;

        const destSelect = document.createElement('select');
        const unOpt = document.createElement('option');
        unOpt.value = '';
        unOpt.textContent = 'Unassigned (All only)';
        destSelect.appendChild(unOpt);
        for (const other of appState.folders) {
          if (other.id === folder.id) continue;
          const opt = document.createElement('option');
          opt.value = other.id;
          opt.textContent = other.name;
          destSelect.appendChild(opt);
        }

        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'pill-btn pill-danger folder-icon-btn';
        confirmBtn.textContent = 'Delete';
        confirmBtn.addEventListener('click', () => deleteFolder(folder.id, destSelect.value));

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'pill-btn folder-icon-btn';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
          uiState.orgDeletingFolderId = null;
          renderFolderOrganizer();
        });

        confirmBox.append(msg, destSelect, confirmBtn, cancelBtn);
        li.appendChild(confirmBox);
      }

      list.appendChild(li);
    });
  }

  // Right Pane: Dials list
  const paneTitle = document.getElementById('org-pane-title');
  if (paneTitle) {
    if (uiState.orgSearch.trim()) paneTitle.textContent = 'Search Results (All Folders)';
    else if (uiState.orgFilter === 'all') paneTitle.textContent = 'All Dials';
    else if (uiState.orgFilter === 'unassigned') paneTitle.textContent = 'Unassigned Dials';
    else {
      const f = appState.folders.find((item) => item.id === uiState.orgFilter);
      paneTitle.textContent = f ? f.name : 'All Dials';
    }
  }

  const bulkSelect = document.getElementById('org-bulk-folder');
  if (bulkSelect) {
    const prev = bulkSelect.value;
    bulkSelect.replaceChildren();
    const unOpt = document.createElement('option');
    unOpt.value = '';
    unOpt.textContent = 'Unassigned (All only)';
    bulkSelect.appendChild(unOpt);
    for (const f of appState.folders) {
      const opt = document.createElement('option');
      opt.value = f.id;
      opt.textContent = f.name;
      bulkSelect.appendChild(opt);
    }
    if (prev && (prev === '' || appState.folders.some((f) => f.id === prev))) {
      bulkSelect.value = prev;
    }
  }

  const filteredDials = getOrganizerFilteredDials();
  const visibleIds = new Set(filteredDials.map((d) => d.id));
  for (const id of Array.from(uiState.orgSelectedIds)) {
    if (!visibleIds.has(id)) uiState.orgSelectedIds.delete(id);
  }

  const selectAllEl = document.getElementById('org-select-all');
  const selectedCountEl = document.getElementById('org-selected-count');
  if (selectAllEl) {
    selectAllEl.checked =
      filteredDials.length > 0 && uiState.orgSelectedIds.size === filteredDials.length;
    selectAllEl.indeterminate =
      uiState.orgSelectedIds.size > 0 && uiState.orgSelectedIds.size < filteredDials.length;
  }
  if (selectedCountEl) {
    selectedCountEl.textContent = `${uiState.orgSelectedIds.size} selected`;
  }

  const dialListEl = document.getElementById('org-dial-list');
  if (dialListEl) {
    dialListEl.replaceChildren();
    if (filteredDials.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'org-empty-msg';
      empty.textContent = 'No dials match this folder or filter.';
      dialListEl.appendChild(empty);
    } else {
      for (const dial of filteredDials) {
        const row = document.createElement('div');
        row.className = 'org-dial-row';
        row.draggable = true;
        row.addEventListener('dragstart', (e) => {
          row.classList.add('dragging');
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', dial.id);
        });
        row.addEventListener('dragend', () => row.classList.remove('dragging'));

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = uiState.orgSelectedIds.has(dial.id);
        cb.addEventListener('change', () => {
          if (cb.checked) uiState.orgSelectedIds.add(dial.id);
          else uiState.orgSelectedIds.delete(dial.id);
          renderFolderOrganizer();
        });

        const grip = document.createElement('span');
        grip.className = 'org-dial-grip';
        grip.textContent = '⋮⋮';

        const iconUrl = getFaviconUrl(dial.url);
        const icon = document.createElement('img');
        icon.className = 'org-dial-favicon';
        icon.alt = '';
        if (iconUrl) icon.src = iconUrl;
        icon.addEventListener('error', () => {
          icon.style.visibility = 'hidden';
        });

        const info = document.createElement('div');
        info.className = 'org-dial-info';
        const t = document.createElement('span');
        t.className = 'org-dial-title';
        t.textContent = dial.title;
        const h = document.createElement('span');
        h.className = 'org-dial-host';
        h.textContent = getHostname(dial.url) || dial.url;
        info.append(t, h);

        const sel = document.createElement('select');
        sel.className = 'org-dial-folder-select';
        sel.setAttribute('aria-label', `Folder for ${dial.title}`);
        const unOpt = document.createElement('option');
        unOpt.value = '';
        unOpt.textContent = 'Unassigned';
        sel.appendChild(unOpt);
        for (const f of appState.folders) {
          const opt = document.createElement('option');
          opt.value = f.id;
          opt.textContent = f.name;
          sel.appendChild(opt);
        }
        sel.value = dial.folderId || '';
        sel.addEventListener('change', () => {
          assignDialsToFolder(appState, [dial.id], sel.value);
          persistState({ sync: true });
          renderFolderOrganizer();
          renderAll();
        });

        row.append(cb, grip, icon, info, sel);
        dialListEl.appendChild(row);
      }
    }
  }
}

function createFolder(name) {
  const folder = createFolderInState(appState, name);
  if (!folder) return null;
  persistState({ sync: true });
  renderFolderOrganizer();
  renderAll();
  return folder;
}

function moveFolder(index, delta) {
  if (!moveFolderInState(appState, index, delta)) return;
  persistState({ sync: true });
  renderFolderOrganizer();
  renderAll();
}

function deleteFolder(folderId, reassignFolderId = '') {
  const { deleted, movedCount } = deleteFolderInState(appState, folderId, reassignFolderId);
  if (!deleted) return;
  uiState.orgDeletingFolderId = null;
  if (uiState.orgFilter === folderId) uiState.orgFilter = 'all';
  persistState({ sync: true });
  renderFolderOrganizer();
  renderAll();
  const destName = reassignFolderId
    ? appState.folders.find((f) => f.id === reassignFolderId)?.name || 'folder'
    : 'All';
  showToast(
    movedCount > 0
      ? `Folder deleted. ${movedCount} dial${movedCount === 1 ? '' : 's'} moved to ${destName}.`
      : 'Folder deleted.'
  );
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

  addItem('Manage & Reorganize', () => openFolderModal({ filter: folderId }));
  addItem('Rename Folder', () => openFolderModal({ renameFolderId: folderId }));
  addItem('Delete Folder', () => openFolderModal({ filter: folderId }), true);
  positionContextMenu(menu, e.clientX, e.clientY);
}

// ============================================================
// Search & Modals
// ============================================================
function openSearch() {
  const pill = document.getElementById('search-pill');
  const input = document.getElementById('search-input');
  pill?.classList.add('expanded');
  input?.focus();
  input?.select();
}

function collapseSearch() {
  const pill = document.getElementById('search-pill');
  const input = document.getElementById('search-input');
  pill?.classList.remove('expanded');
  input?.blur();
}

function clearSearch() {
  uiState.searchQuery = '';
  const input = document.getElementById('search-input');
  if (input) input.value = '';
  document.getElementById('search-clear')?.classList.add('hidden');
  collapseSearch();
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
  localIsUntouchedDefault = false;
  appState.updatedAt = Date.now();
  await saveToLocal(appState, chromeApi, { markModified: true });

  let syncedOk = false;
  let bookmarksOk = false;
  let bmError = '';
  let syncError = '';

  if (syncStatus.canSync) {
    try {
      const res = await saveToSync(appState, chromeApi);
      lastSyncMeta = res.meta;
      syncedOk = true;
    } catch (err) {
      syncError = err?.message || String(err);
      console.warn('Chrome sync backup failed:', err);
    }
  }

  if (isBookmarksAvailable(chromeApi)) {
    try {
      await backupStateToBookmarks(appState, chromeApi);
      bookmarksOk = true;
    } catch (err) {
      bmError = err?.message || String(err);
      console.warn('Bookmark backup failed:', err);
    }
  } else {
    bmError = 'Bookmarks permission missing — reload extension.';
  }

  renderSyncStatus(syncStatus, lastSyncMeta);
  if (syncedOk && bookmarksOk) {
    showToast(`Backed up ${appState.dials.length} dials & ${appState.folders.length} folders to Sync + Bookmarks!`);
  } else if (bookmarksOk) {
    showToast(`Backed up ${appState.dials.length} dials & ${appState.folders.length} folders to Chrome Bookmarks!`);
  } else if (syncedOk) {
    showToast(`Backed up to Chrome Sync only (Bookmarks: ${bmError || 'unavailable'}).`, 'error');
  } else {
    showToast(`Backup failed: ${bmError || syncError || 'Unknown error'}`, 'error');
  }
}

async function handleExplicitRestore() {
  syncStatus = await getChromeSyncStatus(chromeApi);
  try {
    let synced = null;
    try {
      synced = await loadFromSync(chromeApi);
    } catch {
      synced = null;
    }
    if (synced?.state) {
      localIsUntouchedDefault = false;
      appState = await saveToLocal(synced.state, chromeApi, { markModified: true });
      lastSyncMeta = synced.meta;
      uiState.pageIndex = 0;
      renderAll();
      showToast(`Restored ${appState.dials.length} dials & ${appState.folders.length} folders from Chrome Sync!`);
      return;
    }

    if (isBookmarksAvailable(chromeApi)) {
      const bmBackup = await restoreStateFromBookmarks(chromeApi);
      if (bmBackup?.state) {
        localIsUntouchedDefault = false;
        appState = await saveToLocal(bmBackup.state, chromeApi, { markModified: true });
        uiState.pageIndex = 0;
        renderAll();
        showToast(`Restored ${appState.dials.length} dials & ${appState.folders.length} folders from Chrome Bookmarks!`);
        return;
      }
    }

    renderSyncStatus(syncStatus, lastSyncMeta);
    showToast('No saved Kool Speed Dial backup found in Chrome Sync or Bookmarks.', 'error');
  } catch (err) {
    showToast(err.message || 'Restore failed.', 'error');
  }
}

function cloneBookHalf(gridEl, reflEl, side) {
  const half = document.createElement('div');
  half.className = `book-half book-half-${side}`;
  const gridClone = gridEl.cloneNode(true);
  gridClone.removeAttribute('id');
  gridClone.style.pointerEvents = 'none';
  half.appendChild(gridClone);

  if (reflEl && !reflEl.classList.contains('hidden')) {
    const reflClone = reflEl.cloneNode(true);
    reflClone.removeAttribute('id');
    reflClone.style.pointerEvents = 'none';
    half.appendChild(reflClone);
  }
  return half;
}

function goToPage(targetPage) {
  const maxPage = Math.max(0, (uiState.totalPages || 1) - 1);
  const clamped = Math.max(0, Math.min(targetPage, maxPage));
  if (clamped === uiState.pageIndex || isPageTransitioning) return;

  const dir = clamped > uiState.pageIndex ? 'next' : 'prev';
  const stageEl = document.getElementById('stage');
  const gridEl = document.getElementById('wall-grid');
  const reflEl = document.getElementById('wall-reflection');
  const animate =
    appState.settings.animationsEnabled !== false &&
    Boolean(stageEl && gridEl && stageEl.offsetWidth > 0);

  if (!animate) {
    uiState.pageIndex = clamped;
    renderAll();
    return;
  }

  isPageTransitioning = true;

  // 1. Snapshot outgoing page halves
  const outLeft = cloneBookHalf(gridEl, reflEl, 'left');
  const outRight = cloneBookHalf(gridEl, reflEl, 'right');

  // 2. Render incoming page immediately (kept hidden behind book spread during flip)
  stageEl.classList.add('is-book-turning');
  uiState.pageIndex = clamped;
  renderAll();

  // 3. Snapshot incoming page halves
  const inLeft = cloneBookHalf(gridEl, reflEl, 'left');
  const inRight = cloneBookHalf(gridEl, reflEl, 'right');

  // 4. Assemble open-book spread with turning leaf hinged at the center spine
  const overlay = document.createElement('div');
  overlay.className = 'book-overlay';

  const spread = document.createElement('div');
  spread.className = 'book-spread';

  const leaf = document.createElement('div');
  leaf.className = 'book-leaf';

  const frontFace = document.createElement('div');
  frontFace.className = 'book-leaf-face';
  const backFace = document.createElement('div');
  backFace.className = 'book-leaf-face book-leaf-back';

  if (dir === 'next') {
    // Under-layers: current left + incoming right
    spread.append(outLeft, inRight);
    // Turning leaf: current right on front, incoming left on back
    frontFace.appendChild(outRight);
    backFace.appendChild(inLeft);
  } else {
    // Under-layers: incoming left + current right
    spread.append(inLeft, outRight);
    // Turning leaf: current left on front, incoming right on back
    frontFace.appendChild(outLeft);
    backFace.appendChild(inRight);
  }

  leaf.append(frontFace, backFace);
  spread.appendChild(leaf);

  const spineShadow = document.createElement('div');
  spineShadow.className = 'book-spine-shadow';
  overlay.append(spread, spineShadow);
  stageEl.appendChild(overlay);

  // Force reflow so flip always starts cleanly at 0deg
  void leaf.offsetWidth;
  leaf.classList.add(`flip-${dir}`);

  setTimeout(() => {
    overlay.remove();
    stageEl.classList.remove('is-book-turning');
    isPageTransitioning = false;
  }, 800);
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
  document.getElementById('btn-folders')?.addEventListener('click', () => openFolderModal());
  document.getElementById('toolbar-add-dial')?.addEventListener('click', () => openDialModal(null));
  document.getElementById('toolbar-manage-folders')?.addEventListener('click', () => openFolderModal());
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
  document.querySelectorAll('#settings-hover-selector button').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.settings.hoverEffect = btn.dataset.hover || 'spotlight';
      persistState({ sync: true });
      renderAll();
    });
  });
  document.querySelectorAll('#settings-aspect-selector button').forEach((btn) => {
    btn.addEventListener('click', () => {
      appState.settings.dialAspectRatio = ['4:3', '16:9', '16:10'].includes(btn.dataset.aspect)
        ? btn.dataset.aspect
        : '4:3';
      persistState({ sync: true });
      renderAll();
    });
  });

  // Delegated cursor tracking for Spotlight hover animation
  document.getElementById('wall-grid')?.addEventListener('pointermove', (e) => {
    if (appState.settings.hoverEffect !== 'spotlight') return;
    const card = e.target.closest('.dial-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const mx = (((e.clientX - rect.left) / rect.width) * 100).toFixed(1);
    const my = (((e.clientY - rect.top) / rect.height) * 100).toFixed(1);
    card.style.setProperty('--mx', `${mx}%`);
    card.style.setProperty('--my', `${my}%`);
  });

  const bindRangeSetting = (id, key, onBeforeRender) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      appState.settings[key] = Number.parseInt(e.target.value, 10);
      onBeforeRender?.();
      persistState({ sync: true });
      renderAll();
    });
  };
  const setRowsStep = (val) => {
    const isBookMode = document.documentElement.hasAttribute('data-book-mode');
    const maxRows = isBookMode ? 4 : 6;
    const clamped = Math.max(1, Math.min(maxRows, val));
    if (clamped === appState.settings.rows) return;
    appState.settings.rows = clamped;
    uiState.pageIndex = 0;
    persistState({ sync: true });
    renderAll();
  };
  bindRangeSetting('setting-rows', 'rows', () => {
    uiState.pageIndex = 0;
  });
  document.querySelectorAll('#rows-stepper .stepper-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      setRowsStep(Number.parseInt(dot.dataset.row, 10));
    });
  });
  document.getElementById('rows-step-dec')?.addEventListener('click', () => {
    setRowsStep((Number(appState.settings.rows) || 3) - 1);
  });
  document.getElementById('rows-step-inc')?.addEventListener('click', () => {
    setRowsStep((Number(appState.settings.rows) || 3) + 1);
  });
  bindRangeSetting('setting-dial-width', 'dialWidth');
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
  document.getElementById('setting-click-sound')?.addEventListener('change', (e) => {
    appState.settings.clickSound = e.target.checked;
    persistState({ sync: true });
    renderAll();
  });
  document.getElementById('setting-animations')?.addEventListener('change', (e) => {
    appState.settings.animationsEnabled = e.target.checked;
    persistState({ sync: true });
    renderAll();
  });
  document.getElementById('settings-open-folders')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.add('hidden');
    openFolderModal();
  });
  document.getElementById('settings-open-bg')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.add('hidden');
    openBgModal();
  });
  document.getElementById('settings-open-sync')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.add('hidden');
    openSyncModal();
  });

  // Pagination (buttons + wheel / trackpad swipe with 1 flick = 1 page, no wrap-around)
  document.getElementById('page-prev')?.addEventListener('click', () => {
    goToPage(uiState.pageIndex - 1);
  });
  document.getElementById('page-next')?.addEventListener('click', () => {
    goToPage(uiState.pageIndex + 1);
  });

  window.addEventListener(
    'wheel',
    (e) => {
      if (uiState.totalPages <= 1) return;
      if (e.ctrlKey || e.metaKey) return;
      const anyModalOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some(
        (m) => !m.classList.contains('hidden')
      );
      if (anyModalOpen) return;

      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (delta === 0) return;

      e.preventDefault();
      const now = Date.now();
      clearTimeout(wheelResetTimer);
      wheelResetTimer = setTimeout(() => {
        wheelAccum = 0;
      }, 180);

      if (now < wheelLockedUntil || isPageTransitioning) return;

      wheelAccum += delta;
      if (Math.abs(wheelAccum) < 28) return;

      const direction = wheelAccum > 0 ? 1 : -1;
      wheelAccum = 0;
      const target = uiState.pageIndex + direction;
      if (target < 0 || target >= uiState.totalPages) return;

      wheelLockedUntil = now + 840;
      goToPage(target);
    },
    { passive: false }
  );

  // Search
  const searchPill = document.getElementById('search-pill');
  const searchToggle = document.getElementById('search-toggle');
  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');

  searchToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isExpanded = searchPill?.classList.contains('expanded');
    if (isExpanded && !searchInput?.value.trim()) {
      collapseSearch();
    } else {
      openSearch();
    }
  });
  searchPill?.addEventListener('click', () => {
    if (!searchPill.classList.contains('expanded')) openSearch();
  });
  searchInput?.addEventListener('blur', () => {
    setTimeout(() => {
      if (!searchInput.value.trim() && !searchPill?.contains(document.activeElement)) {
        collapseSearch();
      }
    }, 120);
  });
  searchInput?.addEventListener('input', () => {
    uiState.searchQuery = searchInput.value;
    uiState.pageIndex = 0;
    searchClear?.classList.toggle('hidden', !uiState.searchQuery);
    renderAll();
  });

  document.querySelectorAll('.search-scope-btn[data-search-mode]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setSearchMode(btn.dataset.searchMode);
    });
  });
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && searchPill?.classList.contains('expanded')) {
      e.preventDefault();
      cycleSearchMode();
      return;
    }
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
      openSearch();
    } else if (e.key === 'Escape') {
      const anyModalOpen = Array.from(document.querySelectorAll('.modal-backdrop')).some(
        (m) => !m.classList.contains('hidden')
      );
      if (anyModalOpen) {
        closeAllModals();
      } else if (uiState.searchQuery) {
        clearSearch();
      } else if (searchPill?.classList.contains('expanded')) {
        collapseSearch();
      } else if (uiState.isEditing) {
        uiState.isEditing = false;
        renderAll();
      }
    }
  });

  // Dial form
  document.getElementById('dial-form')?.addEventListener('submit', saveDialFromModal);
  document.getElementById('btn-refresh-preview')?.addEventListener('click', () => {
    refreshDialModalPreview();
    refreshLogoPicker({ force: true });
  });
  document.getElementById('btn-refresh-logos')?.addEventListener('click', () => {
    refreshLogoPicker({ force: true });
  });
  document.getElementById('btn-use-screenshot')?.addEventListener('click', () => {
    const thumbInput = document.getElementById('dial-thumb-input');
    if (thumbInput) thumbInput.value = '';
    syncLogoPickerSelection();
    refreshDialModalPreview();
  });
  document.getElementById('dial-url-input')?.addEventListener('input', () => {
    clearTimeout(logoDebounceTimer);
    logoDebounceTimer = setTimeout(() => {
      refreshLogoPicker();
      refreshDialModalPreview();
    }, 320);
  });
  document.getElementById('dial-url-input')?.addEventListener('blur', () => {
    refreshDialModalPreview();
    refreshLogoPicker();
  });
  document.getElementById('dial-title-input')?.addEventListener('input', () => {
    const googleLink = document.getElementById('btn-google-logos');
    if (googleLink) {
      const rawUrl = document.getElementById('dial-url-input')?.value || '';
      const title = document.getElementById('dial-title-input')?.value.trim() || '';
      googleLink.href = getGoogleImagesLogoSearchUrl(normalizeUrl(rawUrl) || rawUrl, title);
    }
  });
  document.getElementById('dial-thumb-input')?.addEventListener('blur', () => {
    syncLogoPickerSelection();
    refreshDialModalPreview();
  });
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

  // Folder create & organizer controls
  document.getElementById('folder-create-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('folder-new-name');
    if (input?.value.trim()) {
      createFolder(input.value);
      input.value = '';
    }
  });
  document.getElementById('org-filter-all')?.addEventListener('click', () => {
    uiState.orgFilter = 'all';
    uiState.orgSelectedIds.clear();
    renderFolderOrganizer();
  });
  const unFilterBtn = document.getElementById('org-filter-unassigned');
  if (unFilterBtn) {
    unFilterBtn.addEventListener('click', () => {
      uiState.orgFilter = 'unassigned';
      uiState.orgSelectedIds.clear();
      renderFolderOrganizer();
    });
    wireFolderDropTarget(unFilterBtn, '');
  }
  document.getElementById('org-dial-search')?.addEventListener('input', (e) => {
    uiState.orgSearch = e.target.value;
    renderFolderOrganizer();
  });
  document.getElementById('org-select-all')?.addEventListener('change', (e) => {
    const filtered = getOrganizerFilteredDials();
    if (e.target.checked) filtered.forEach((d) => uiState.orgSelectedIds.add(d.id));
    else uiState.orgSelectedIds.clear();
    renderFolderOrganizer();
  });
  document.getElementById('org-bulk-move')?.addEventListener('click', () => {
    const ids = Array.from(uiState.orgSelectedIds);
    if (!ids.length) {
      showToast('Select at least one dial first.', 'error');
      return;
    }
    const targetFolderId = document.getElementById('org-bulk-folder')?.value || '';
    const { movedCount } = assignDialsToFolder(appState, ids, targetFolderId);
    uiState.orgSelectedIds.clear();
    persistState({ sync: true });
    renderFolderOrganizer();
    renderAll();
    const targetName = targetFolderId
      ? appState.folders.find((f) => f.id === targetFolderId)?.name || 'Folder'
      : 'Unassigned';
    showToast(`Moved ${movedCount} dial${movedCount === 1 ? '' : 's'} to ${targetName}.`);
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

  // Live sync updates from other devices & quick-add context menu saves
  chromeApi?.storage?.onChanged?.addListener(async (changes, areaName) => {
    if (areaName === 'local' && changes.ksd_local_state?.newValue) {
      const incoming = validateAndNormalizeState(changes.ksd_local_state.newValue);
      if (incoming.updatedAt > appState.updatedAt) {
        appState = incoming;
        localIsUntouchedDefault = false;
        renderAll();
      }
      return;
    }
    if (areaName !== 'sync' || !changes.ksd_meta) return;
    const incomingMeta = changes.ksd_meta.newValue;
    if (!incomingMeta) return;
    if (!localIsUntouchedDefault && incomingMeta.updatedAt <= appState.updatedAt) return;
    try {
      const synced = await loadFromSync(chromeApi);
      if (
        synced?.state &&
        (localIsUntouchedDefault || synced.state.updatedAt > appState.updatedAt)
      ) {
        appState = validateAndNormalizeState(synced.state);
        localIsUntouchedDefault = false;
        await saveToLocal(appState, chromeApi, { markModified: true });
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
  localIsUntouchedDefault = Boolean(initial.isDefault);
  renderAll();

  const notice = await consumeInstallNotice(chromeApi);
  if (notice?.type === 'restored') {
    const fromLabel = notice.source === 'bookmarks' ? 'Chrome Bookmarks backup' : 'your Chrome account';
    showToast(
      `Welcome back! Restored ${notice.dialCount} speed dials & ${notice.folderCount} folders from ${fromLabel}.`
    );
  }
}

init();
