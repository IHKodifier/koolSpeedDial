export const SIZE_CONFIG = Object.freeze({
  large: { cols: 3, rows: 2, perPage: 6, maxAngleY: 28, curveDepth: 125, gap: 22 },
  medium: { cols: 4, rows: 3, perPage: 12, maxAngleY: 32, curveDepth: 155, gap: 18 },
  small: { cols: 5, rows: 4, perPage: 20, maxAngleY: 35, curveDepth: 175, gap: 14 },
  compact: { cols: 6, rows: 4, perPage: 24, maxAngleY: 37, curveDepth: 185, gap: 12 }
});

export function getSizeConfig(sizeKey) {
  return SIZE_CONFIG[sizeKey] || SIZE_CONFIG.medium;
}

function clampInt(val, min, max, fallback) {
  const n = Number.parseInt(val, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function resolveLayoutOptions(sizeOrSettings) {
  if (typeof sizeOrSettings === 'string' || !sizeOrSettings) {
    return { ...getSizeConfig(sizeOrSettings), perspective: 780 };
  }
  const base = getSizeConfig(sizeOrSettings.dialSize);
  const cols = clampInt(sizeOrSettings.columns, 2, 8, base.cols);
  const rows = clampInt(sizeOrSettings.rows, 1, 6, base.rows);
  const curvePct = clampInt(sizeOrSettings.curveIntensity, 0, 200, 100);
  const factor = curvePct / 100;
  const gap = cols >= 6 ? 12 : cols === 5 ? 14 : cols === 4 ? 18 : 24;
  const maxAngleY =
    curvePct === 0 ? 0 : Math.min(52, Number((base.maxAngleY * Math.pow(factor, 0.85)).toFixed(3)));
  const curveDepth = Number((base.curveDepth * factor).toFixed(3));
  const perspective = Math.round(
    1380 - Math.min(100, curvePct) * 6.0 - Math.max(0, curvePct - 100) * 2.2
  );
  return {
    cols,
    rows,
    perPage: cols * rows,
    maxAngleY,
    curveDepth,
    perspective,
    gap
  };
}

export function computeColumnTransform(colIndex, totalCols, sizeOrSettings = 'medium') {
  const cfg = resolveLayoutOptions(sizeOrSettings);
  const t = totalCols <= 1 ? 0 : (colIndex - (totalCols - 1) / 2) / ((totalCols - 1) / 2);
  // Left columns rotate +Y (left edge closer to camera), right columns rotate -Y (right edge closer)
  // Center columns recede along -Z to form a concave Safari-style cylindrical wall.
  const rotateY = Number((-t * cfg.maxAngleY).toFixed(3)) || 0;
  const translateZ = Number((-cfg.curveDepth * (1 - t * t)).toFixed(3)) || 0;
  return { rotateY, translateZ, t };
}

export function paginateDials(dials, sizeOrSettings = 'medium', pageIndex = 0) {
  const cfg = resolveLayoutOptions(sizeOrSettings);
  const list = Array.isArray(dials) ? dials : [];
  const totalPages = Math.max(1, Math.ceil(list.length / cfg.perPage));
  const page = Math.max(0, Math.min(pageIndex, totalPages - 1));
  const start = page * cfg.perPage;
  const items = list.slice(start, start + cfg.perPage);
  return {
    items,
    page,
    totalPages,
    perPage: cfg.perPage,
    cols: cfg.cols,
    rows: cfg.rows,
    perspective: cfg.perspective,
    gap: cfg.gap
  };
}
