import { handleInstallSync } from './src/sync-store.js';

chrome.runtime.onInstalled.addListener(() => {
  handleInstallSync(chrome).catch((err) => {
    console.warn('Kool Speed Dial install sync check failed:', err);
  });
});
