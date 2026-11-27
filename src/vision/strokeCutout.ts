import type { InkCutout } from '../core/schema';

/**
 * Digital Scribble Pad → InkCutout.
 * Strokes live on a transparent layer, separate from the faint lined-paper backdrop, so they never
 * go through the lined-paper stripper (a drawn horizontal line must not be mistaken for a ruled line).
 */

export interface StrokePoint {
  x: number;
  y: number;
}

export interface Stroke {
  points: StrokePoint[];
  color: string;
  size: number;
  erase: boolean;
}

export const MIN_INK_PIXELS = 40;
export const NEON_RGB: [number, number, number] = [0x08, 0xf7, 0xfe]; // #08F7FE electric cyan

/** Count stroke pixels with meaningful alpha. */
export function countInkPixels(rgba: Uint8ClampedArray, alphaThreshold = 24): number {
  let n = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > alphaThreshold) n++;
  return n;
}

/** Recolor every stroke pixel to neon cyan, preserving alpha (and anti-aliased edges). */
export function recolorNeon(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a === 0) continue;
    out[i] = NEON_RGB[0];
    out[i + 1] = NEON_RGB[1];
    out[i + 2] = NEON_RGB[2];
    out[i + 3] = a;
  }
  return out;
}

/**
 * Find closed, roughly circular pen strokes (wheels, heads, coins).
 * Returns normalized circles matching extractInk's convention: cx / w, cy / h, r / max(w, h).
 */
export function detectCircleStrokes(strokes: Stroke[], w: number, h: number): Array<{ cx: number; cy: number; r: number }> {
  const found: Array<{ cx: number; cy: number; r: number }> = [];
  for (const st of strokes) {
    if (st.erase || st.points.length < 8) continue;
    const xs = st.points.map((p) => p.x);
    const ys = st.points.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const bw = maxX - minX;
    const bh = maxY - minY;
    if (bw < 10 || bh < 10) continue;
    const aspect = bw / bh;
    if (aspect < 0.6 || aspect > 1.65) continue;
    const first = st.points[0];
    const last = st.points[st.points.length - 1];
    const diag = Math.hypot(bw, bh);
    if (Math.hypot(last.x - first.x, last.y - first.y) > diag * 0.3) continue; // not closed
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const radii = st.points.map((p) => Math.hypot(p.x - cx, p.y - cy));
    const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    if (mean <= 0) continue;
    const sd = Math.sqrt(radii.reduce((a, r) => a + (r - mean) ** 2, 0) / radii.length);
    if (sd / mean > 0.28) continue; // too lumpy to be a circle
    found.push({ cx: cx / w, cy: cy / h, r: mean / Math.max(w, h) });
  }
  return found;
}

export interface CutoutEncoders {
  /** Encode RGBA pixels (w x h) to a PNG data URL. */
  png: (rgba: Uint8ClampedArray, w: number, h: number) => string;
  /** Lined-paper backdrop + strokes composited as a JPEG data URL (<= 1024px). */
  compositeJpeg: () => string;
}

/**
 * Build a clean InkCutout from the transparent stroke layer.
 * Returns null for a blank / near-blank pad (fewer than MIN_INK_PIXELS stroke pixels).
 */
export function buildStrokeCutout(
  strokeRgba: Uint8ClampedArray,
  w: number,
  h: number,
  strokes: Stroke[],
  enc: CutoutEncoders,
): { cutout: InkCutout; rawCropDataUrl: string } | null {
  if (strokeRgba.length !== w * h * 4) throw new Error('strokeRgba size mismatch');
  const inkPixels = countInkPixels(strokeRgba);
  if (inkPixels < MIN_INK_PIXELS) return null;
  const jpeg = enc.compositeJpeg();
  return {
    rawCropDataUrl: jpeg,
    cutout: {
      width: w,
      height: h,
      tiltDeg: 0,
      inkPixels,
      rgbaDataUrl: enc.png(strokeRgba, w, h),
      neonDataUrl: enc.png(recolorNeon(strokeRgba), w, h),
      uploadJpegDataUrl: jpeg,
      uploadBytes: Math.round((jpeg.length * 3) / 4),
      detectedCircles: detectCircleStrokes(strokes, w, h),
    },
  };
}
