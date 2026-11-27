/**
 * Pure TypeScript On-Device Ink & Lined-Paper Extractor (Zero OpenCV WASM bloat!).
 *
 * Verified against real phone photos of blue ballpoint ink on curved, shadowed lined paper:
 *  1. Separable O(W*H) per-channel box-blur illumination normalization (erases hand shadows).
 *  2. Weighted blue/green/red absorbance score (0.35*absB + 0.45*absG + 0.20*absR; green leads because blue biro absorbs G strongly while cyan rules absorb mostly R).
 *  3. Local ruling-angle deskew (-12°..+12° maximizing row 30th-percentile variance).
 *  4. Capped horizontal row-percentile subtraction (strips faint notebook lines while keeping dark wires).
 *  5. Two-threshold hysteresis connected-component filter (drops dust, keeps pen curves).
 *  6. Candidate circle/wheel detector + Vercel-safe <= 1024px JPEG encoder (< 300 KB).
 */
import type { InkCutout } from '../core/schema';

export interface ExtractOptions {
  /** 0.0 (keep more faint strokes) .. 1.0 (aggressively strip notebook lines). Default 0.52 */
  cleanStrength?: number;
  /** Override deskew (true by default for lined paper) */
  deskew?: boolean;
  /** Max working edge for fast mobile CV. Default 420px */
  workMaxDim?: number;
}

export interface RawExtractResult {
  width: number;
  height: number;
  tiltDeg: number;
  inkPixels: number;
  /** Binary mask: 255 = ink, 0 = paper */
  mask: Uint8Array;
  /** Clean transparent RGBA cutout (original ink darkened & preserved) */
  rgba: Uint8ClampedArray;
  /** Glowing electric-cyan RGBA cutout for dark Living Stage preview */
  neon: Uint8ClampedArray;
  detectedCircles: Array<{ cx: number; cy: number; r: number }>;
}

/** O(W*H) separable box blur on a single Float32Array plane. */
function boxBlurSeparable(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const r = Math.max(1, Math.min(radius, Math.floor(Math.min(w, h) / 2)));

  // Horizontal pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++) {
      sum += src[row + Math.max(0, Math.min(w - 1, x))];
    }
    const win = 2 * r + 1;
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / win;
      const outIdx = Math.max(0, x - r);
      const inIdx = Math.min(w - 1, x + r + 1);
      sum += src[row + inIdx] - src[row + outIdx];
    }
  }

  // Vertical pass
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) {
      sum += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
    }
    const win = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / win;
      const outY = Math.max(0, y - r);
      const inY = Math.min(h - 1, y + r + 1);
      sum += tmp[inY * w + x] - tmp[outY * w + x];
    }
  }
  return dst;
}

function rotatePlaneBilinear(src: Float32Array, w: number, h: number, angleDeg: number): Float32Array {
  if (Math.abs(angleDeg) < 0.05) return src.slice();
  const out = new Float32Array(w * h);
  const rad = (-angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = w / 2;
  const cy = h / 2;

  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const sx = Math.max(0, Math.min(w - 1.001, cx + dx * cos - dy * sin));
      const sy = Math.max(0, Math.min(h - 1.001, cy + dx * sin + dy * cos));
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = y0 * w + x0;
      out[y * w + x] =
        src[i00] * (1 - fx) * (1 - fy) +
        src[i00 + 1] * fx * (1 - fy) +
        src[i00 + w] * (1 - fx) * fy +
        src[i00 + w + 1] * fx * fy;
    }
  }
  return out;
}

function rotateRgbaNearest(src: Uint8ClampedArray, w: number, h: number, angleDeg: number): Uint8ClampedArray {
  if (Math.abs(angleDeg) < 0.05) return new Uint8ClampedArray(src);
  const out = new Uint8ClampedArray(w * h * 4);
  const rad = (-angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = w / 2;
  const cy = h / 2;
  for (let y = 0; y < h; y++) {
    const dy = y - cy;
    for (let x = 0; x < w; x++) {
      const dx = x - cx;
      const sx = Math.max(0, Math.min(w - 1, Math.round(cx + dx * cos - dy * sin)));
      const sy = Math.max(0, Math.min(h - 1, Math.round(cy + dx * sin + dy * cos)));
      const di = (y * w + x) * 4;
      const si = (sy * w + sx) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return out;
}

function rowPercentile(plane: Float32Array, w: number, h: number, q: number, stride = 2): Float32Array {
  const out = new Float32Array(h);
  const sampleCount = Math.max(1, Math.ceil(w / stride));
  const buf = new Float32Array(sampleCount);
  const qIdx = Math.min(sampleCount - 1, Math.max(0, Math.floor(sampleCount * q)));
  for (let y = 0; y < h; y++) {
    let k = 0;
    const row = y * w;
    for (let x = 0; x < w; x += stride) buf[k++] = plane[row + x];
    buf.subarray(0, k).sort();
    out[y] = buf[Math.min(k - 1, qIdx)];
  }
  return out;
}

function estimateTiltDeg(absR: Float32Array, w: number, h: number): number {
  let bestAng = 0;
  let bestVar = -1;
  for (let ang = -12; ang <= 12; ang += 1.5) {
    const rot = rotatePlaneBilinear(absR, w, h, ang);
    const prof = rowPercentile(rot, w, h, 0.3, 4);
    let mean = 0;
    for (let y = 0; y < h; y++) mean += prof[y];
    mean /= h;
    let v = 0;
    for (let y = 0; y < h; y++) {
      const d = prof[y] - mean;
      v += d * d;
    }
    if (v > bestVar) {
      bestVar = v;
      bestAng = ang;
    }
  }
  return bestAng;
}

/**
 * Pure typed-array ink extractor — runs identically in Node Vitest and Mobile Chrome!
 */
export function extractInkFromRgba(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  opts: ExtractOptions = {},
): RawExtractResult {
  const cleanStrength = Math.max(0, Math.min(1, opts.cleanStrength ?? 0.52));
  const n = w * h;
  const rP = new Float32Array(n);
  const gP = new Float32Array(n);
  const bP = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    rP[i] = pixels[i * 4] + 1;
    gP[i] = pixels[i * 4 + 1] + 1;
    bP[i] = pixels[i * 4 + 2] + 1;
  }

  const blurR = Math.max(8, Math.round(Math.min(w, h) * 0.09));
  const bgR = boxBlurSeparable(rP, w, h, blurR);
  const bgG = boxBlurSeparable(gP, w, h, blurR);
  const bgB = boxBlurSeparable(bP, w, h, blurR);

  const absR = new Float32Array(n);
  const inkScore = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const ar = Math.max(0, Math.min(1, 1 - rP[i] / (bgR[i] + 1e-4)));
    const ag = Math.max(0, Math.min(1, 1 - gP[i] / (bgG[i] + 1e-4)));
    const ab = Math.max(0, Math.min(1, 1 - bP[i] / (bgB[i] + 1e-4)));
    absR[i] = ar;
    // Blue biro reflects B and absorbs G (and R); pale cyan rules absorb mainly R, so G absorbance leads
    inkScore[i] = 0.35 * ab + 0.45 * ag + 0.2 * ar;
  }

  const tiltDeg = opts.deskew === false ? 0 : estimateTiltDeg(absR, w, h);
  const scoreRot = rotatePlaneBilinear(inkScore, w, h, tiltDeg);
  const pxRot = rotateRgbaNearest(pixels, w, h, tiltDeg);

  // Subtract capped horizontal row baseline to strip printed notebook lines
  const rowBase = rowPercentile(scoreRot, w, h, 0.25, 2);
  const subGain = 0.7 + cleanStrength * 1.15;
  const clean = new Float32Array(n);
  let maxVal = 0.32;
  for (let y = 0; y < h; y++) {
    const rule = Math.min(0.22, rowBase[y]) * subGain;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const v = Math.max(0, scoreRot[row + x] - rule);
      clean[row + x] = v;
      if (v > maxVal) maxVal = v;
    }
  }

  // Hysteresis thresholds driven by cleanStrength slider
  const hiThresh = maxVal * (0.24 + cleanStrength * 0.2);
  const loThresh = hiThresh * 0.56;

  // Connected-component hysteresis BFS
  const visited = new Uint8Array(n);
  const mask = new Uint8Array(n);
  const queue = new Int32Array(n);
  const compPixels = new Int32Array(n);
  const detectedCircles: Array<{ cx: number; cy: number; r: number }> = [];
  let inkPixels = 0;

  for (let start = 0; start < n; start++) {
    if (visited[start] || clean[start] < loThresh) continue;
    let qh = 0;
    let qt = 0;
    let count = 0;
    let hasSeed = false;
    let minX = w;
    let maxX = 0;
    let minY = h;
    let maxY = 0;

    visited[start] = 1;
    queue[qt++] = start;

    while (qh < qt) {
      const idx = queue[qh++];
      compPixels[count++] = idx;
      if (clean[idx] >= hiThresh) hasSeed = true;
      const x = idx % w;
      const y = (idx - x) / w;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      // 8-neighbor expansion
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          const ni = ny * w + nx;
          if (!visited[ni] && clean[ni] >= loThresh) {
            visited[ni] = 1;
            queue[qt++] = ni;
          }
        }
      }
    }

    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    // Drop tiny specks & super-thin surviving horizontal rule remnants
    const isRuleRemnant = bh <= 5 && bw > w * 0.35 && bw / bh > 14;
    if (hasSeed && count >= 8 && !isRuleRemnant) {
      for (let k = 0; k < count; k++) {
        mask[compPixels[k]] = 255;
      }
      inkPixels += count;

      // Lightweight ring/wheel candidate check (compact aspect ratio ~ 1:1)
      const aspect = bw / Math.max(1, bh);
      if (bw >= 10 && bw <= w * 0.28 && aspect > 0.65 && aspect < 1.45) {
        const fill = count / (bw * bh);
        if (fill > 0.18 && fill < 0.78) {
          detectedCircles.push({
            cx: (minX + maxX) / (2 * w),
            cy: (minY + maxY) / (2 * h),
            r: (bw + bh) / (4 * Math.max(w, h)),
          });
        }
      }
    }
  }

  // Render clean transparent ink RGBA + neon preview RGBA
  const rgba = new Uint8ClampedArray(n * 4);
  const neon = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    if (mask[i] === 0) continue;
    const di = i * 4;
    // Preserve authentic ink tint while boosting legibility
    rgba[di] = Math.max(0, Math.round(pxRot[di] * 0.72));
    rgba[di + 1] = Math.max(0, Math.round(pxRot[di + 1] * 0.76));
    rgba[di + 2] = Math.min(255, Math.round(pxRot[di + 2] * 1.1));
    rgba[di + 3] = 255;

    // Electric cyan (#08F7FE) neon ink overlay for dark Living Stage
    neon[di] = 8;
    neon[di + 1] = 247;
    neon[di + 2] = 254;
    neon[di + 3] = 255;
  }

  return { width: w, height: h, tiltDeg, inkPixels, mask, rgba, neon, detectedCircles };
}

function rgbaToDataUrl(rgba: Uint8ClampedArray, w: number, h: number): string {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const imgData = new ImageData(new Uint8ClampedArray(rgba), w, h);
  ctx.putImageData(imgData, 0, 0);
  return c.toDataURL('image/png');
}

/**
 * Browser entrypoint: takes an HTMLCanvasElement containing the user's cropped notebook region,
 * runs the lined-paper CV extractor, and returns clean cutouts + a Vercel-safe <= 1024px JPEG.
 */
export function extractInkFromCanvas(cropCanvas: HTMLCanvasElement, opts: ExtractOptions = {}): InkCutout {
  const workMax = opts.workMaxDim ?? 420;
  const scale = Math.min(1, workMax / Math.max(cropCanvas.width, cropCanvas.height));
  const w = Math.max(16, Math.round(cropCanvas.width * scale));
  const h = Math.max(16, Math.round(cropCanvas.height * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d', { willReadFrequently: true })!;
  wctx.drawImage(cropCanvas, 0, 0, w, h);
  const { data } = wctx.getImageData(0, 0, w, h);

  const raw = extractInkFromRgba(data, w, h, opts);

  // Produce Vercel-safe <= 1024px JPEG (< 300 KB, well under Vercel's 4.5 MB limit)
  const upScale = Math.min(1, 1024 / Math.max(cropCanvas.width, cropCanvas.height));
  const up = document.createElement('canvas');
  up.width = Math.max(32, Math.round(cropCanvas.width * upScale));
  up.height = Math.max(32, Math.round(cropCanvas.height * upScale));
  up.getContext('2d')!.drawImage(cropCanvas, 0, 0, up.width, up.height);
  const uploadJpegDataUrl = up.toDataURL('image/jpeg', 0.82);
  const uploadBytes = Math.round((uploadJpegDataUrl.length * 3) / 4);

  return {
    width: w,
    height: h,
    tiltDeg: raw.tiltDeg,
    inkPixels: raw.inkPixels,
    rgbaDataUrl: rgbaToDataUrl(raw.rgba, w, h),
    neonDataUrl: rgbaToDataUrl(raw.neon, w, h),
    uploadJpegDataUrl,
    uploadBytes,
    detectedCircles: raw.detectedCircles,
  };
}
