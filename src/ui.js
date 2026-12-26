import { getBackgroundById } from './backgrounds.js';
import { getBrandGradient, getFaviconUrl, getHostname, getThumbnailCandidates } from './thumbnails.js';
import { computeColumnTransform, paginateDials } from './wall-layout.js';
import { playDialClickSound } from './sound.js';

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

export function applyThemeAndBackground(settings) {
  const theme = settings.theme === 'retro' ? 'retro' : 'modern';
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-hover-effect', settings.hoverEffect || 'spotlight');
  document.documentElement.setAttribute('data-animations', settings.animationsEnabled === false ? 'off' : 'on');

  const toggleLabel = document.getElementById('theme-toggle-label');
  if (toggleLabel) {
    toggleLabel.textContent = theme === 'retro' ? 'Retro Classic' : 'Modern Glass';
  }

  const bgLayer = document.getElementById('bg-layer');
  if (!bgLayer) return;

  if (settings.customBackgroundUrl) {
    document.documentElement.removeAttribute('data-book-mode');
    bgLayer.style.backgroundColor = '#0c0e12';
    bgLayer.style.backgroundImage = `url("${settings.customBackgroundUrl.replace(/"/g, '%22')}")`;
    return;
  }

  const bg = getBackgroundById(settings.backgroundId);
  if (bg.bookMode && !settings.customBackgroundUrl) {
    document.documentElement.setAttribute('data-book-mode', bg.bookMode);
  } else {
    document.documentElement.removeAttribute('data-book-mode');
  }
  bgLayer.style.backgroundColor = bg.fallbackColor || '#0c0e12';
  if (bg.type === 'image') {
    bgLayer.style.backgroundImage = `url("${bg.url}")`;
  } else {
    bgLayer.style.backgroundImage = bg.value;
  }
}

export function renderFolderBar(folders, activeFolderId, handlers, searchMeta = null) {
  const bar = document.getElementById('folder-bar');
  if (!bar) return;
  bar.replaceChildren();

  const isSearching = Boolean(searchMeta?.active);

  const makeTab = (id, label, isActive, onClick, isFolder = false) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `folder-tab${isActive ? ' active' : ''}`;
    btn.textContent = label;
    btn.dataset.folderId = id;
    btn.addEventListener('click', onClick);
    if (isFolder) {
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        handlers.onFolderContextMenu(e, id);
      });
    }
    return btn;
  };

  bar.appendChild(
    makeTab('all', 'All', !isSearching && activeFolderId === 'all', () =>
      handlers.onSelectFolder('all')
    )
  );

  for (const folder of folders) {
    const tab = makeTab(
      folder.id,
      folder.name,
      !isSearching && activeFolderId === folder.id,
      () => handlers.onSelectFolder(folder.id),
      true
    );
    tab.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      tab.classList.add('drag-over-folder');
    });
    tab.addEventListener('dragleave', () => {
      tab.classList.remove('drag-over-folder');
    });
    tab.addEventListener('drop', (e) => {
      e.preventDefault();
      tab.classList.remove('drag-over-folder');
      const draggedDialId = e.dataTransfer.getData('text/plain');
      if (draggedDialId && handlers.onDropDialOnFolder) {
        handlers.onDropDialOnFolder(draggedDialId, folder.id);
      }
    });
    bar.appendChild(tab);
  }

  if (isSearching) {
    const searchTab = document.createElement('button');
    searchTab.type = 'button';
    searchTab.className = 'folder-tab folder-tab-search active';
    searchTab.title = 'Temporary Search Results';

    const labelSpan = document.createElement('span');
    labelSpan.textContent = 'Search Results';

    const countSpan = document.createElement('span');
    countSpan.className = 'folder-tab-count';
    countSpan.textContent = String(searchMeta.count ?? 0);

    const modeLabels = { both: 'All', name: 'Name', url: 'URL' };
    const modeSpan = document.createElement('span');
    modeSpan.className = 'folder-tab-mode';
    modeSpan.setAttribute('role', 'button');
    modeSpan.title = 'Click to switch search mode (All / Name / URL)';
    modeSpan.textContent = modeLabels[searchMeta.mode] || 'All';
    modeSpan.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onCycleSearchMode?.();
    });

    const closeSpan = document.createElement('span');
    closeSpan.className = 'folder-tab-clear';
    closeSpan.setAttribute('role', 'button');
    closeSpan.setAttribute('aria-label', 'Exit search');
    closeSpan.title = 'Clear search';
    closeSpan.textContent = '✕';
    closeSpan.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onClearSearch?.();
    });

    searchTab.append(labelSpan, modeSpan, countSpan, closeSpan);
    bar.appendChild(searchTab);
  }

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'folder-tab folder-tab-add';
  addBtn.textContent = '+';
  addBtn.title = 'Manage & Add Folders';
  addBtn.setAttribute('aria-label', 'Manage & Add Folders');
  addBtn.addEventListener('click', handlers.onCreateFolderQuick);
  bar.appendChild(addBtn);
}

function createFallbackElement(dial) {
  const fallback = document.createElement('div');
  fallback.className = 'dial-fallback';
  const brand = getBrandGradient(dial.url, dial.title);
  fallback.style.background = `linear-gradient(145deg, ${brand.from} 0%, ${brand.to} 100%)`;

  const faviconUrl = getFaviconUrl(dial.url);
  if (faviconUrl) {
    const icon = document.createElement('img');
    icon.className = 'dial-favicon';
    icon.alt = '';
    icon.src = faviconUrl;
    icon.addEventListener('error', () => {
      icon.remove();
      const mono = document.createElement('span');
      mono.className = 'dial-monogram';
      mono.textContent = brand.monogram;
      fallback.prepend(mono);
    });
    fallback.appendChild(icon);
  } else {
    const mono = document.createElement('span');
    mono.className = 'dial-monogram';
    mono.textContent = brand.monogram;
    fallback.appendChild(mono);
  }

  const host = document.createElement('span');
  host.className = 'dial-fallback-host';
  host.textContent = getHostname(dial.url) || dial.title;
  fallback.appendChild(host);
  return fallback;
}

export function mountDialThumbnail(container, dial, onFallback) {
  const candidates = getThumbnailCandidates(dial);
  if (!candidates.length) {
    container.appendChild(createFallbackElement(dial));
    onFallback?.(true);
    return;
  }

  let idx = 0;
  const img = document.createElement('img');
  img.className = 'dial-thumb';
  img.alt = dial.title;
  img.loading = 'eager';
  img.draggable = false;

  const tryNext = () => {
    if (idx < candidates.length) {
      img.src = candidates[idx++];
    } else {
      img.remove();
      container.appendChild(createFallbackElement(dial));
      onFallback?.(true);
    }
  };

  img.addEventListener('error', tryNext);
  img.addEventListener('load', () => {
    onFallback?.(false, img.src);
  });
  container.appendChild(img);
  tryNext();
}

export function renderWall(dials, settings, uiState, handlers) {
  const grid = document.getElementById('wall-grid');
  const reflection = document.getElementById('wall-reflection');
  const prevBtn = document.getElementById('page-prev');
  const nextBtn = document.getElementById('page-next');
  const dotsEl = document.getElementById('pagination-dots');
  if (!grid || !reflection) return { page: 0, totalPages: 1 };

  const stageEl = document.getElementById('stage');
  if (stageEl) {
    const scale = Math.max(60, Math.min(100, Number(settings.wallScale) || 92)) / 100;
    stageEl.style.setProperty('--wall-scale', String(scale));
    const tileWidth = Math.max(100, Math.min(640, Number(settings.dialWidth) || 240));
    const ratioMap = { '4:3': '4 / 3', '16:9': '16 / 9', '16:10': '16 / 10' };
    const ratioCss = ratioMap[settings.dialAspectRatio] || '4 / 3';
    const ratioNumMap = { '4:3': 4 / 3, '16:9': 16 / 9, '16:10': 16 / 10 };
    const ratioNum = ratioNumMap[settings.dialAspectRatio] || 4 / 3;
    stageEl.style.setProperty('--dial-width', `${tileWidth}px`);
    stageEl.style.setProperty('--dial-aspect', ratioCss);
    stageEl.dataset.aspectRatio = String(ratioNum);
  }

  const showQuickAddTile = !uiState.searchQuery && !uiState.isEditing;
  const renderList = showQuickAddTile ? [...dials, { __isAddTile: true }] : dials;

  const isBookMode = document.documentElement.hasAttribute('data-book-mode');
  const layoutSettings = isBookMode
    ? { ...settings, rows: Math.min(4, Number(settings.rows) || 3) }
    : settings;
  const { items, page, totalPages, cols, rows, perspective, gap } = paginateDials(
    renderList,
    layoutSettings,
    uiState.pageIndex
  );

  if (stageEl && perspective) {
    stageEl.style.setProperty('--stage-perspective', `${perspective}px`);
  }
  if (stageEl) {
    const dialAspect = Number(stageEl.dataset.aspectRatio) || 4 / 3;
    const reflectionRows = settings.showReflection ? 0.36 : 0.04;
    const wallAspect = (cols * dialAspect) / (rows + reflectionRows);
    stageEl.style.setProperty('--wall-aspect', wallAspect.toFixed(3));
  }

  grid.classList.toggle('is-editing', uiState.isEditing);
  grid.classList.toggle('always-show-labels', Boolean(settings.alwaysShowLabels));
  // As dialWidth increases, eat up the inter-dial gap smoothly down to 0px
  const tileWidthPx = Math.max(100, Math.min(640, Number(settings.dialWidth) || 240));
  const gapShrink = Math.max(0, Math.min(1, (tileWidthPx - 200) / 160));
  const effectiveGap = Math.round(gap * (1 - gapShrink));
  const desiredWallWidth = cols * tileWidthPx + Math.max(0, cols - 1) * effectiveGap;
  if (stageEl) {
    stageEl.style.setProperty('--stage-desired-width', `${desiredWallWidth}px`);
  }

  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.style.gap = `${effectiveGap}px`;
  reflection.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  reflection.style.gap = `${effectiveGap}px`;

  grid.replaceChildren();
  reflection.replaceChildren();

  if (items.length === 0 && !uiState.isEditing) {
    reflection.classList.add('hidden');
    const empty = document.createElement('div');
    empty.className = 'empty-wall-state';
    const h3 = document.createElement('h3');
    h3.textContent = uiState.searchQuery ? 'No matching speed dials' : 'This folder is empty';
    const p = document.createElement('p');
    p.textContent = uiState.searchQuery
      ? 'Try a different search term or clear the search box.'
      : 'Add your favorite sites to build your 3D Top Sites wall.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn pill-primary';
    btn.textContent = uiState.searchQuery ? 'Clear Search' : '+ Add Speed Dial';
    btn.addEventListener('click', () => {
      if (uiState.searchQuery) handlers.onClearSearch();
      else handlers.onOpenAddDial();
    });
    empty.append(h3, p, btn);
    grid.appendChild(empty);
  } else {
    const showReflection = settings.showReflection && items.length > 0;
    reflection.classList.toggle('hidden', !showReflection);

    const totalSlots = uiState.isEditing ? cols * rows : items.length;
    const columnNodes = [];
    const reflectionCols = [];

    // Sync live 3D open-book backdrop vars with curvature & remaining pages
    if (stageEl) {
      let bookBg = stageEl.querySelector('.book-backdrop');
      const bookMode = document.documentElement.getAttribute('data-book-mode');
      if (bookMode) {
        if (!bookBg) {
          bookBg = document.createElement('div');
          bookBg.className = 'book-backdrop';
          bookBg.setAttribute('aria-hidden', 'true');
          const leftStack = document.createElement('div');
          leftStack.className = 'book-page-stack book-page-stack-left';
          const rightStack = document.createElement('div');
          rightStack.className = 'book-page-stack book-page-stack-right';
          const pages = document.createElement('div');
          pages.className = 'book-pages';
          const gutter = document.createElement('div');
          gutter.className = 'book-gutter';
          pages.appendChild(gutter);
          bookBg.append(leftStack, pages, rightStack);
          stageEl.prepend(bookBg);
        }
        const curveRatio = Math.max(0, Math.min(2, (Number(settings.curveIntensity) ?? 100) / 100));
        const gutterAlpha = (0.14 + curveRatio * 0.24).toFixed(3);
        const pageCurveShade = (0.04 + curveRatio * 0.08).toFixed(3);
        const hasMoreLeft = page > 0;
        const hasMoreRight = page < totalPages - 1;
        const leftThickness = hasMoreLeft ? Math.max(8, Math.min(24, 6 + page * 6)) : 2;
        const rightThickness = hasMoreRight
          ? Math.max(8, Math.min(24, 6 + (totalPages - 1 - page) * 6))
          : 2;
        bookBg.classList.toggle('has-more-left', hasMoreLeft);
        bookBg.classList.toggle('has-more-right', hasMoreRight);
        bookBg.style.setProperty('--book-gutter-alpha', gutterAlpha);
        bookBg.style.setProperty('--book-curve-shade', pageCurveShade);
        bookBg.style.setProperty('--book-stack-left', `${leftThickness}px`);
        bookBg.style.setProperty('--book-stack-right', `${rightThickness}px`);
        bookBg.classList.remove('hidden');
      } else if (bookBg) {
        bookBg.classList.add('hidden');
      }
    }

    for (let c = 0; c < cols; c++) {
      const { rotateY, translateZ, translateX = 0 } = computeColumnTransform(c, cols, settings);
      const colEl = document.createElement('div');
      colEl.className = 'wall-column';
      colEl.style.gap = `${effectiveGap}px`;
      colEl.style.setProperty('--col-z', `${translateZ}px`);
      colEl.style.transform = `translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg)`;
      columnNodes.push(colEl);
      grid.appendChild(colEl);

      if (showReflection) {
        const refCol = document.createElement('div');
        refCol.className = 'reflection-col';
        refCol.style.transform = `translateX(${translateX}px) translateZ(${translateZ}px) rotateY(${rotateY}deg)`;
        reflectionCols.push(refCol);
        reflection.appendChild(refCol);
      }
    }

    const bottomCardsByCol = new Array(cols).fill(null);

    for (let slot = 0; slot < totalSlots; slot++) {
      const r = Math.floor(slot / cols);
      const c = slot % cols;
      if (r >= rows) break;

      const dial = items[slot];
      if (!dial) {
        const emptySlot = document.createElement('button');
        emptySlot.type = 'button';
        emptySlot.className = 'dial-empty-slot';
        emptySlot.textContent = '+';
        emptySlot.title = 'Add Speed Dial here';
        emptySlot.addEventListener('click', handlers.onOpenAddDial);
        columnNodes[c].appendChild(emptySlot);
        continue;
      }

      if (dial.__isAddTile) {
        const addCard = document.createElement('button');
        addCard.type = 'button';
        addCard.className = 'dial-card dial-add-card';
        addCard.setAttribute('role', 'listitem');
        addCard.title = 'Add Speed Dial';
        addCard.setAttribute('aria-label', 'Add Speed Dial');

        const plusWrap = document.createElement('span');
        plusWrap.className = 'dial-add-plus';
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('width', '20');
        svg.setAttribute('height', '20');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2.2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const l1 = document.createElementNS(svgNS, 'line');
        l1.setAttribute('x1', '12'); l1.setAttribute('y1', '5');
        l1.setAttribute('x2', '12'); l1.setAttribute('y2', '19');
        const l2 = document.createElementNS(svgNS, 'line');
        l2.setAttribute('x1', '5'); l2.setAttribute('y1', '12');
        l2.setAttribute('x2', '19'); l2.setAttribute('y2', '12');
        svg.append(l1, l2);
        plusWrap.appendChild(svg);

        const caption = document.createElement('span');
        caption.className = 'dial-add-caption';
        caption.textContent = 'Add Dial';

        addCard.append(plusWrap, caption);
        addCard.addEventListener('click', handlers.onOpenAddDial);
        columnNodes[c].appendChild(addCard);

        if (showReflection) {
          bottomCardsByCol[c] = { isAddTile: true, refImg: null };
        }
        continue;
      }

      const card = document.createElement('a');
      card.className = 'dial-card';
      card.href = dial.url;
      card.dataset.dialId = dial.id;
      card.setAttribute('role', 'listitem');
      card.draggable = true;

      let resolvedSrc = '';
      mountDialThumbnail(card, dial, (isFallback, src) => {
        if (isFallback) {
          card.classList.add('is-fallback');
        } else if (src) {
          resolvedSrc = src;
          const refImg = bottomCardsByCol[c]?.refImg;
          if (refImg) refImg.src = src;
        }
      });

      const label = document.createElement('span');
      label.className = 'dial-label';
      label.textContent = dial.title;
      card.appendChild(label);

      if (uiState.isEditing) {
        const overlay = document.createElement('div');
        overlay.className = 'dial-edit-overlay';

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'dial-action-btn dial-action-delete';
        delBtn.textContent = '✕';
        delBtn.title = 'Delete dial';
        delBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          handlers.onDeleteDial(dial.id);
        });

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'dial-action-btn';
        editBtn.textContent = '✎';
        editBtn.title = 'Edit dial';
        editBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          handlers.onEditDial(dial.id);
        });

        overlay.append(delBtn, editBtn);
        card.appendChild(overlay);

        card.addEventListener('click', (e) => {
          e.preventDefault();
          handlers.onEditDial(dial.id);
        });
      } else {
        card.addEventListener('click', (e) => {
          const animOn = settings.animationsEnabled !== false;
          const soundOn = settings.clickSound !== false;
          if (!animOn && !soundOn) return;

          if (soundOn) {
            playDialClickSound();
          }
          if (animOn) {
            card.classList.remove('is-swinging');
            void card.offsetWidth;
            card.classList.add('is-swinging');
            card.addEventListener('animationend', () => {
              card.classList.remove('is-swinging');
            }, { once: true });
          }

          const isPlainLeftClick =
            e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
          if (isPlainLeftClick) {
            e.preventDefault();
            if (card.dataset.navigating === '1') return;
            card.dataset.navigating = '1';
            const delayMs = animOn ? 240 : 110;
            const targetUrl = dial.url;
            setTimeout(() => {
              card.dataset.navigating = '';
              window.location.assign(targetUrl);
            }, delayMs);
          }
        });
      }

      card.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        handlers.onDialContextMenu(e, dial.id);
      });

      // Drag and drop reordering with clear visual drop indicators
      card.addEventListener('dragstart', (e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dial.id);

        // Build a 0.5x scaled drag ghost so the tile under the cursor shrinks too
        if (typeof e.dataTransfer.setDragImage === 'function') {
          const rect = card.getBoundingClientRect();
          const ghostW = Math.max(40, Math.round(rect.width * 0.5));
          const ghostH = Math.max(30, Math.round(rect.height * 0.5));
          const ghost = card.cloneNode(true);
          ghost.style.position = 'fixed';
          ghost.style.top = '-9999px';
          ghost.style.left = '-9999px';
          ghost.style.width = `${ghostW}px`;
          ghost.style.height = `${ghostH}px`;
          ghost.style.maxWidth = 'none';
          ghost.style.margin = '0';
          ghost.style.transform = 'none';
          ghost.style.opacity = '0.9';
          ghost.style.pointerEvents = 'none';
          ghost.style.zIndex = '-1';
          document.body.appendChild(ghost);
          e.dataTransfer.setDragImage(ghost, Math.round(ghostW / 2), Math.round(ghostH / 2));
          setTimeout(() => ghost.remove(), 0);
        }

        card.classList.add('dragging');
        grid.classList.add('is-dragging-dial');
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        grid.classList.remove('is-dragging-dial');
        grid
          .querySelectorAll('.drag-over, .drag-over-before, .drag-over-after')
          .forEach((el) => el.classList.remove('drag-over', 'drag-over-before', 'drag-over-after'));
      });
      card.addEventListener('dragover', (e) => {
        if (card.classList.contains('dragging')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = card.getBoundingClientRect();
        const isBefore = e.clientY < rect.top + rect.height / 2;
        card.classList.add('drag-over');
        card.classList.toggle('drag-over-before', isBefore);
        card.classList.toggle('drag-over-after', !isBefore);
      });
      card.addEventListener('dragleave', (e) => {
        if (e.relatedTarget && card.contains(e.relatedTarget)) return;
        card.classList.remove('drag-over', 'drag-over-before', 'drag-over-after');
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over', 'drag-over-before', 'drag-over-after');
        grid.classList.remove('is-dragging-dial');
        const draggedId = e.dataTransfer.getData('text/plain');
        if (draggedId && draggedId !== dial.id) {
          handlers.onReorderDials(draggedId, dial.id);
        }
      });

      columnNodes[c].appendChild(card);

      if (showReflection) {
        bottomCardsByCol[c] = { dial, resolvedSrc, refImg: null };
      }
    }

    if (showReflection) {
      for (let c = 0; c < cols; c++) {
        const info = bottomCardsByCol[c];
        if (!info) continue;
        const refCard = document.createElement('div');
        refCard.className = 'reflection-card';
        if (info.isAddTile) {
          refCard.style.background = 'rgba(255, 255, 255, 0.06)';
          reflectionCols[c].appendChild(refCard);
          continue;
        }
        const brand = getBrandGradient(info.dial.url, info.dial.title);
        refCard.style.background = `linear-gradient(145deg, ${brand.from} 0%, ${brand.to} 100%)`;
        const refImg = document.createElement('img');
        refImg.alt = '';
        if (info.resolvedSrc) refImg.src = info.resolvedSrc;
        refImg.addEventListener('error', () => refImg.remove());
        info.refImg = refImg;
        refCard.appendChild(refImg);
        reflectionCols[c].appendChild(refCard);
      }
    }
  }

  // Pagination controls
  const showPages = totalPages > 1;
  prevBtn?.classList.toggle('hidden', !showPages || page === 0);
  nextBtn?.classList.toggle('hidden', !showPages || page >= totalPages - 1);
  if (dotsEl) {
    dotsEl.classList.toggle('hidden', !showPages);
    dotsEl.replaceChildren();
    if (showPages) {
      for (let i = 0; i < totalPages; i++) {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = `page-dot${i === page ? ' active' : ''}`;
        dot.setAttribute('aria-label', `Page ${i + 1}`);
        dot.addEventListener('click', () => handlers.onSelectPage(i));
        dotsEl.appendChild(dot);
      }
    }
  }

  return { page, totalPages };
}

export function renderSyncStatus(syncStatus, meta) {
  const dot = document.getElementById('sync-dot');
  const text = document.getElementById('sync-status-text');
  const banner = document.getElementById('profile-banner');
  const modalDot = document.getElementById('modal-sync-dot');
  const modalTitle = document.getElementById('modal-sync-title');
  const modalSub = document.getElementById('modal-sync-sub');
  const guide = document.getElementById('sync-setup-guide');

  if (!dot || !text) return;

  dot.className = 'status-dot';
  if (modalDot) modalDot.className = 'status-dot';

  if (syncStatus.status === 'synced') {
    dot.classList.add('synced');
    modalDot?.classList.add('synced');
    text.textContent = syncStatus.email ? 'Synced' : 'Chrome Sync';
    if (modalTitle) modalTitle.textContent = 'Chrome Profile Sync Active';
    if (modalSub) {
      modalSub.textContent = syncStatus.email
        ? `Signed in as ${syncStatus.email}`
        : 'Synced via your active Chrome profile';
    }
    banner?.classList.add('hidden');
    guide?.classList.add('hidden');
  } else if (syncStatus.status === 'signed_in_no_sync' || syncStatus.status === 'not_signed_in') {
    dot.classList.add('warn');
    modalDot?.classList.add('warn');
    text.textContent = 'Sync Off';
    if (modalTitle) {
      modalTitle.textContent =
        syncStatus.status === 'signed_in_no_sync'
          ? 'Chrome Sync is Turned Off'
          : 'No Chrome Profile Signed In';
    }
    if (modalSub) {
      modalSub.textContent = syncStatus.email
        ? `Signed in as ${syncStatus.email}, but Chrome Sync is disabled.`
        : 'Sign into a Chrome profile to enable automatic cloud backup & restore.';
    }
    if (!sessionStorage.getItem('ksd_banner_dismissed')) {
      banner?.classList.remove('hidden');
    }
    guide?.classList.remove('hidden');
  } else {
    text.textContent = 'Local Preview';
    if (modalTitle) modalTitle.textContent = 'Local Preview Mode';
    if (modalSub) modalSub.textContent = 'Load as a Chrome extension to enable Chrome Profile Sync.';
    banner?.classList.add('hidden');
    guide?.classList.add('hidden');
  }

  const lastUpdatedEl = document.getElementById('sync-last-updated');
  if (lastUpdatedEl) {
    lastUpdatedEl.textContent = meta?.updatedAt
      ? `Last synced: ${new Date(meta.updatedAt).toLocaleString()}`
      : 'Last synced: Not yet synced';
  }
}
