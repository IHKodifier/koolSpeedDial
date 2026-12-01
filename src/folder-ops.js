import { generateId } from './defaults.js';

export function createFolderInState(state, rawName) {
  const clean = typeof rawName === 'string' ? rawName.trim().slice(0, 40) : '';
  if (!clean) return null;
  const folder = { id: generateId('f'), name: clean, order: state.folders.length };
  state.folders.push(folder);
  return folder;
}

export function renameFolderInState(state, folderId, rawName) {
  const clean = typeof rawName === 'string' ? rawName.trim().slice(0, 40) : '';
  if (!clean) return false;
  const folder = state.folders.find((f) => f.id === folderId);
  if (!folder) return false;
  folder.name = clean;
  return true;
}

export function moveFolderInState(state, index, delta) {
  const targetIdx = index + delta;
  if (index < 0 || index >= state.folders.length) return false;
  if (targetIdx < 0 || targetIdx >= state.folders.length || targetIdx === index) return false;
  const [item] = state.folders.splice(index, 1);
  state.folders.splice(targetIdx, 0, item);
  state.folders.forEach((f, idx) => {
    f.order = idx;
  });
  return true;
}

export function deleteFolderInState(state, folderId, reassignFolderId = '') {
  const exists = state.folders.some((f) => f.id === folderId);
  if (!exists) return { deleted: false, movedCount: 0 };

  state.folders = state.folders.filter((f) => f.id !== folderId);
  state.folders.forEach((f, idx) => {
    f.order = idx;
  });

  const validReassign =
    reassignFolderId && state.folders.some((f) => f.id === reassignFolderId)
      ? reassignFolderId
      : '';

  let movedCount = 0;
  state.dials.forEach((d) => {
    if (d.folderId === folderId) {
      d.folderId = validReassign;
      movedCount += 1;
    }
  });

  if (state.settings.activeFolderId === folderId) {
    state.settings.activeFolderId = 'all';
  }
  return { deleted: true, movedCount };
}

export function assignDialsToFolder(state, dialIds, targetFolderId = '') {
  const targetValid =
    targetFolderId === '' || state.folders.some((f) => f.id === targetFolderId);
  if (!targetValid) return { movedCount: 0 };

  const idSet = new Set(Array.isArray(dialIds) ? dialIds : []);
  if (idSet.size === 0) return { movedCount: 0 };

  let movedCount = 0;
  state.dials.forEach((d) => {
    if (idSet.has(d.id) && d.folderId !== targetFolderId) {
      d.folderId = targetFolderId;
      movedCount += 1;
    }
  });
  return { movedCount };
}

export function filterDials(dials, folders, activeFolderId = 'all', searchQuery = '', options = {}) {
  const list = Array.isArray(dials) ? dials : [];
  const query = typeof searchQuery === 'string' ? searchQuery.trim().toLowerCase() : '';
  if (query) {
    let { searchInName = true, searchInUrl = true, mode } = options || {};
    if (mode === 'name') {
      searchInName = true;
      searchInUrl = false;
    } else if (mode === 'url') {
      searchInName = false;
      searchInUrl = true;
    } else if (mode === 'both') {
      searchInName = true;
      searchInUrl = true;
    } else if (!searchInName && !searchInUrl) {
      searchInName = true;
      searchInUrl = true;
    }
    return list.filter((dial) => {
      const titleMatch = searchInName && (dial.title || '').toLowerCase().includes(query);
      const urlMatch = searchInUrl && (dial.url || '').toLowerCase().includes(query);
      return titleMatch || urlMatch;
    });
  }

  if (activeFolderId === 'unassigned') {
    return list.filter((dial) => !dial.folderId);
  }
  if (activeFolderId && activeFolderId !== 'all') {
    return list.filter((dial) => dial.folderId === activeFolderId);
  }
  return list.slice();
}
