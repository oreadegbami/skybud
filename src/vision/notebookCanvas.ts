import type { Stroke } from './strokeCutout';

export const NOTEBOOK_WIDTH = 720;
export const NOTEBOOK_INITIAL_HEIGHT = 640;
export const NOTEBOOK_GROW_STEP = 380;
export const NOTEBOOK_MAX_HEIGHT = 3200;

export interface InkBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Computes the next expanded height when the user taps "+ More Space" or writes near the bottom.
 */
export function growNotebookHeight(currentHeight: number, step = NOTEBOOK_GROW_STEP): number {
  const safeCurrent = Math.max(NOTEBOOK_INITIAL_HEIGHT, Math.round(currentHeight));
  return Math.min(NOTEBOOK_MAX_HEIGHT, safeCurrent + Math.max(120, Math.round(step)));
}

/**
 * Computes a padded crop box around all non-erased pen strokes so handwriting/drawings
 * fill the uploaded <= 1024px JPEG crisply instead of getting shrunk by giant blank margins.
 */
export function computeStrokeCropBounds(
  strokes: Stroke[],
  canvasW: number,
  canvasH: number,
  padding = 44,
): InkBounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasPen = false;

  for (const st of strokes) {
    if (st.erase || st.points.length === 0) continue;
    const half = Math.max(2, st.size / 2);
    for (const p of st.points) {
      hasPen = true;
      if (p.x - half < minX) minX = p.x - half;
      if (p.y - half < minY) minY = p.y - half;
      if (p.x + half > maxX) maxX = p.x + half;
      if (p.y + half > maxY) maxY = p.y + half;
    }
  }

  if (!hasPen || !Number.isFinite(minX)) return null;

  const pad = Math.max(16, padding);
  let x = Math.max(0, Math.floor(minX - pad));
  let y = Math.max(0, Math.floor(minY - pad));
  let x2 = Math.min(canvasW, Math.ceil(maxX + pad));
  let y2 = Math.min(canvasH, Math.ceil(maxY + pad));

  // Enforce a sensible minimum box so tiny single words still look balanced
  const minW = Math.min(canvasW, 320);
  const minH = Math.min(canvasH, 200);
  if (x2 - x < minW) {
    const cx = (x + x2) / 2;
    x = Math.max(0, Math.floor(cx - minW / 2));
    x2 = Math.min(canvasW, x + minW);
    x = Math.max(0, x2 - minW);
  }
  if (y2 - y < minH) {
    const cy = (y + y2) / 2;
    y = Math.max(0, Math.floor(cy - minH / 2));
    y2 = Math.min(canvasH, y + minH);
    y = Math.max(0, y2 - minH);
  }

  return {
    x,
    y,
    w: Math.max(32, x2 - x),
    h: Math.max(32, y2 - y),
  };
}

/**
 * Scales a crop box to fit within Vercel/Gemini's <= 1024px max dimension without distorting aspect ratio.
 */
export function fitWithinMaxEdge(w: number, h: number, maxEdge = 1024): { w: number; h: number } {
  const safeW = Math.max(1, w);
  const safeH = Math.max(1, h);
  const scale = Math.min(1, maxEdge / Math.max(safeW, safeH));
  return {
    w: Math.max(32, Math.round(safeW * scale)),
    h: Math.max(32, Math.round(safeH * scale)),
  };
}
