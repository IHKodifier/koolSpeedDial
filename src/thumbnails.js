import { isSafeHttpUrl } from './defaults.js';

const BRAND_PALETTES = [
  ['#1f3b73', '#3b82f6'],
  ['#3b1d5e', '#8b5cf6'],
  ['#134e4a', '#14b8a6'],
  ['#7c2d12', '#f97316'],
  ['#1e293b', '#64748b'],
  ['#4c1d95', '#ec4899'],
  ['#14532d', '#22c55e'],
  ['#7f1d1d', '#ef4444']
];

export function getHostname(rawUrl) {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function getOrigin(rawUrl) {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return '';
  }
}

export function getThumbnailCandidates(dial) {
  const candidates = [];
  if (dial?.thumbnailUrl && isSafeHttpUrl(dial.thumbnailUrl)) {
    candidates.push(dial.thumbnailUrl.trim());
  }
  if (dial?.url && isSafeHttpUrl(dial.url)) {
    const cleanUrl = dial.url.trim();
    candidates.push(`https://s0.wordpress.com/mshots/v1/${encodeURIComponent(cleanUrl)}?w=640`);
    candidates.push(`https://image.thum.io/get/width/640/crop/800/noanimate/${cleanUrl}`);
  }
  return candidates;
}

export function getFaviconUrl(rawUrl) {
  const host = getHostname(rawUrl);
  if (!host) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`;
}

export function getLogoCandidates(rawUrl) {
  const host = getHostname(rawUrl);
  const origin = getOrigin(rawUrl);
  if (!host) return [];
  const encHost = encodeURIComponent(host);
  const candidates = [
    { id: 'clearbit', label: 'Brand Logo', url: `https://logo.clearbit.com/${encHost}?size=256` },
    { id: 'google-256', label: 'HD Icon', url: `https://www.google.com/s2/favicons?domain=${encHost}&sz=256` },
    { id: 'iconhorse', label: 'Icon Horse', url: `https://icon.horse/icon/${encHost}` },
    { id: 'ddg', label: 'DuckDuckGo', url: `https://icons.duckduckgo.com/ip3/${encHost}.ico` }
  ];
  if (origin && isSafeHttpUrl(origin)) {
    candidates.push(
      { id: 'apple-touch', label: 'Touch Icon', url: `${origin}/apple-touch-icon.png` },
      { id: 'apple-pre', label: 'Apple Icon', url: `${origin}/apple-touch-icon-precomposed.png` },
      { id: 'favicon-svg', label: 'SVG Icon', url: `${origin}/favicon.svg` },
      { id: 'favicon-ico', label: 'Site Favicon', url: `${origin}/favicon.ico` }
    );
  }
  const seen = new Set();
  return candidates.filter((item) => {
    if (!isSafeHttpUrl(item.url) || seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });
}

export function getGoogleImagesLogoSearchUrl(rawUrl, title = '') {
  const host = getHostname(rawUrl);
  const baseName = (title || '').trim() || (host ? host.split('.')[0] : '');
  if (!baseName) return 'https://www.google.com/imghp';
  const query = `${baseName} logo icon transparent png`;
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(query)}`;
}

export function getBrandGradient(rawUrl, title = '') {
  const seedStr = `${getHostname(rawUrl)}:${title}`;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = ((hash << 5) - hash + seedStr.charCodeAt(i)) | 0;
  }
  const palette = BRAND_PALETTES[Math.abs(hash) % BRAND_PALETTES.length];
  const label = (title || getHostname(rawUrl) || '?').trim();
  const monogram = label.slice(0, 2).toUpperCase();
  return {
    from: palette[0],
    to: palette[1],
    monogram
  };
}