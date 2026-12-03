export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Overshoot spring curve for snappy whiteboard node pop-ins.
 */
export function easeOutBack(t: number, overshoot = 1.70158): number {
  const x = clamp01(t);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

/**
 * Computes a staggered `[0, 1]` reveal window for element `index` of `total`
 * inside a single beat so elements draw sequentially instead of popping in together.
 */
export function computeStaggeredProgress(
  beatProgress: number,
  index: number,
  total: number,
  maxStaggerSpan = 0.45,
): number {
  const p = clamp01(beatProgress);
  if (total <= 1) return p;
  const clampedIdx = Math.max(0, Math.min(total - 1, index));
  const stepDelay = Math.min(0.14, maxStaggerSpan / Math.max(1, total - 1));
  const start = clampedIdx * stepDelay;
  const duration = Math.max(0.25, 1 - stepDelay * (total - 1));
  return clamp01((p - start) / duration);
}

export function rectsOverlap(a: RectBox, b: RectBox, padding = 4): boolean {
  return (
    a.x - padding < b.x + b.w &&
    a.x + a.w + padding > b.x &&
    a.y - padding < b.y + b.h &&
    a.y + a.h + padding > b.y
  );
}

/**
 * Places an arrow label pill perpendicular to the arrow shaft and automatically
 * flips or shifts away from nearby diagram nodes and viewport boundaries.
 */
export function computeArrowLabelLayout(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pillWidth: number,
  pillHeight: number,
  obstacles: RectBox[],
  bounds: RectBox,
  offsetPx = 17,
): { cx: number; cy: number } {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;

  // Unit perpendicular normal
  let nx = -dy / len;
  let ny = dx / len;
  if (ny > 0.25) {
    nx = -nx;
    ny = -ny;
  }

  const candidates = [
    { cx: mx + nx * offsetPx, cy: my + ny * offsetPx },
    { cx: mx - nx * offsetPx, cy: my - ny * offsetPx },
    { cx: mx + nx * (offsetPx + 14), cy: my + ny * (offsetPx + 14) },
    { cx: mx - nx * (offsetPx + 14), cy: my - ny * (offsetPx + 14) },
  ];

  const clampInside = (pt: { cx: number; cy: number }) => ({
    cx: Math.max(bounds.x + pillWidth / 2 + 4, Math.min(bounds.x + bounds.w - pillWidth / 2 - 4, pt.cx)),
    cy: Math.max(bounds.y + pillHeight / 2 + 4, Math.min(bounds.y + bounds.h - pillHeight / 2 - 4, pt.cy)),
  });

  for (const raw of candidates) {
    const pt = clampInside(raw);
    const box: RectBox = {
      x: pt.cx - pillWidth / 2,
      y: pt.cy - pillHeight / 2,
      w: pillWidth,
      h: pillHeight,
    };
    const collides = obstacles.some((obs) => rectsOverlap(box, obs, 5));
    if (!collides) {
      return pt;
    }
  }

  return clampInside(candidates[0]);
}
