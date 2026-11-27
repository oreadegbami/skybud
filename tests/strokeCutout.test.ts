import { describe, it, expect } from 'vitest';
import { buildStrokeCutout, detectCircleStrokes, MIN_INK_PIXELS, recolorNeon, type Stroke } from '../src/vision/strokeCutout';

const W = 48;
const H = 32;
const enc = {
  png: (rgba: Uint8ClampedArray, w: number, h: number) => `data:image/png;base64,${w}x${h}:${rgba[3]}`,
  compositeJpeg: () => 'data:image/jpeg;base64,/9j/AAAA',
};

function layerWithInk(count: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < count; i++) {
    px[i * 4] = 0x1e;
    px[i * 4 + 1] = 0x3a;
    px[i * 4 + 2] = 0x8a;
    px[i * 4 + 3] = 255;
  }
  return px;
}

const circle = (cx: number, cy: number, r: number, n = 24): Stroke => ({
  points: Array.from({ length: n + 1 }, (_, i) => ({
    x: cx + r * Math.cos((i / n) * Math.PI * 2),
    y: cy + r * Math.sin((i / n) * Math.PI * 2),
  })),
  color: '#1e3a8a',
  size: 3,
  erase: false,
});

describe('Scribble Pad stroke → InkCutout', () => {
  it('rejects a blank or near-blank pad', () => {
    expect(buildStrokeCutout(new Uint8ClampedArray(W * H * 4), W, H, [], enc)).toBeNull();
    expect(buildStrokeCutout(layerWithInk(MIN_INK_PIXELS - 1), W, H, [], enc)).toBeNull();
  });

  it('builds a clean cutout: neon + upload outputs, zero tilt, exact ink count', () => {
    const res = buildStrokeCutout(layerWithInk(200), W, H, [circle(20, 16, 10)], enc)!;
    expect(res).not.toBeNull();
    expect(res.cutout.inkPixels).toBe(200);
    expect(res.cutout.tiltDeg).toBe(0);
    expect(res.cutout.width).toBe(W);
    expect(res.cutout.neonDataUrl.startsWith('data:image/png')).toBe(true);
    expect(res.cutout.rgbaDataUrl.startsWith('data:image/png')).toBe(true);
    expect(res.cutout.uploadJpegDataUrl.startsWith('data:image/jpeg')).toBe(true);
    expect(res.rawCropDataUrl).toBe(res.cutout.uploadJpegDataUrl);
    expect(res.cutout.uploadBytes).toBeGreaterThan(0);
    expect(res.cutout.detectedCircles).toHaveLength(1);
  });

  it('recolors strokes to #08F7FE and keeps transparency', () => {
    const neon = recolorNeon(layerWithInk(3));
    expect(Array.from(neon.slice(0, 4))).toEqual([0x08, 0xf7, 0xfe, 255]);
    expect(neon[3 * 4 + 3]).toBe(0);
  });

  it('detects closed round strokes as wheels but not open lines or squiggles', () => {
    const line: Stroke = { points: Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: 100 })), color: '#111827', size: 3, erase: false };
    const found = detectCircleStrokes([circle(100, 100, 30), line, { ...circle(300, 100, 30), erase: true }], 480, 320);
    expect(found).toHaveLength(1);
    expect(found[0].cx).toBeCloseTo(100 / 480, 2);
    expect(found[0].r).toBeCloseTo(30 / 480, 2);
  });
});
