import { createDefaultState } from './defaults.js';
import { loadFromLocal } from './sync-store.js';
import { applyThemeAndBackground, showToast } from './ui.js';

const AUTHOR_EMAIL = 'Enihmatek. Inc@Gmail.com';

async function initAbout() {
  try {
    const saved = await loadFromLocal(globalThis.chrome);
    const settings = saved?.settings || createDefaultState().settings;
    applyThemeAndBackground(settings);
  } catch {
    applyThemeAndBackground(createDefaultState().settings);
  }

  const avatar = document.getElementById('about-avatar');
  const fallback = document.getElementById('about-avatar-fallback');
  avatar?.addEventListener('error', () => {
    avatar.classList.add('hidden');
    fallback?.classList.remove('hidden');
  });

  document.getElementById('btn-copy-email')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(AUTHOR_EMAIL);
      showToast(`Copied ${AUTHOR_EMAIL}`);
    } catch {
      showToast(AUTHOR_EMAIL);
    }
  });
}

initAbout();
