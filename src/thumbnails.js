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
