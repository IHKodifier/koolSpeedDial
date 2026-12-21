export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'modern',
  dialSize: 'medium',
  columns: 4,
  rows: 3,
  wallScale: 92,
  dialTileScale: 100,
  dialWidth: 240,
  dialAspectRatio: '4:3',
  curveIntensity: 100,
  alwaysShowLabels: false,
  hoverEffect: 'spotlight',
  searchMode: 'both',
  showReflection: true,
  clickSound: true,
  animationsEnabled: true,
  backgroundId: 'snow-leopard-aurora',
  customBackgroundUrl: '',
  activeFolderId: 'all'
});

export const DEFAULT_FOLDERS = Object.freeze([
  { id: 'f_work', name: 'Work', order: 0 },
  { id: 'f_dev', name: 'Dev', order: 1 },
  { id: 'f_media', name: 'Media', order: 2 }
]);

export const DEFAULT_DIALS = Object.freeze([
  { id: 'd_github', title: 'GitHub', url: 'https://github.com', thumbnailUrl: '', folderId: 'f_dev', order: 0 },
  { id: 'd_stackoverflow', title: 'Stack Overflow', url: 'https://stackoverflow.com', thumbnailUrl: '', folderId: 'f_dev', order: 1 },
  { id: 'd_mdn', title: 'MDN Web Docs', url: 'https://developer.mozilla.org', thumbnailUrl: '', folderId: 'f_dev', order: 2 },
  { id: 'd_hn', title: 'Hacker News', url: 'https://news.ycombinator.com', thumbnailUrl: '', folderId: 'f_dev', order: 3 },
  { id: 'd_gmail', title: 'Gmail', url: 'https://mail.google.com', thumbnailUrl: '', folderId: 'f_work', order: 4 },
  { id: 'd_drive', title: 'Google Drive', url: 'https://drive.google.com', thumbnailUrl: '', folderId: 'f_work', order: 5 },
  { id: 'd_notion', title: 'Notion', url: 'https://www.notion.so', thumbnailUrl: '', folderId: 'f_work', order: 6 },
  { id: 'd_figma', title: 'Figma', url: 'https://www.figma.com', thumbnailUrl: '', folderId: 'f_work', order: 7 },
  { id: 'd_youtube', title: 'YouTube', url: 'https://www.youtube.com', thumbnailUrl: '', folderId: 'f_media', order: 8 },
  { id: 'd_reddit', title: 'Reddit', url: 'https://www.reddit.com', thumbnailUrl: '', folderId: 'f_media', order: 9 },
  { id: 'd_wikipedia', title: 'Wikipedia', url: 'https://www.wikipedia.org', thumbnailUrl: '', folderId: 'f_media', order: 10 },
  { id: 'd_apple', title: 'Apple', url: 'https://www.apple.com', thumbnailUrl: '', folderId: 'f_media', order: 11 }
]);

export function generateId(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${ts}${rand}`;
}

export function isSafeHttpUrl(raw) {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return isSafeHttpUrl(trimmed) ? trimmed : '';
  }
  const withScheme = `https://${trimmed}`;
  return isSafeHttpUrl(withScheme) ? withScheme : '';
}

export function createDefaultState() {
  return {
    version: SCHEMA_VERSION,
    updatedAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS },
    folders: DEFAULT_FOLDERS.map((f) => ({ ...f })),
    dials: DEFAULT_DIALS.map((d) => ({ ...d }))
  };
}
