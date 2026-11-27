import { describe, it, expect } from 'vitest';
import { extractInkFromRgba } from '../src/vision/extractInk';

describe('On-Device Lined-Paper Ink Extractor', () => {
  it('strips horizontal pale cyan ruled lines while lifting dark blue pen strokes', () => {
    const w = 120;
    const h = 90;
    const px = new Uint8ClampedArray(w * h * 4);

    // Fill warm off-white paper with a diagonal shadow gradient
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const shade = Math.round(210 - (x / w) * 45);
        const i = (y * w + x) * 4;
        px[i] = shade;
        px[i + 1] = shade;
        px[i + 2] = shade;
        px[i + 3] = 255;
      }
    }

    // Draw pale cyan horizontal notebook lines every 18 px
    for (const ry of [18, 36, 54, 72]) {
      for (let x = 0; x < w; x++) {
        const i = (ry * w + x) * 4;
        px[i] = Math.max(0, px[i] - 32);     // absorbs R
        px[i + 1] = Math.max(0, px[i + 1] - 24);
        px[i + 2] = Math.max(0, px[i + 2] - 10); // barely absorbs B
      }
    }

    // Draw a dark blue pen vertical stickman torso + head in center
    for (let y = 20; y < 70; y++) {
      for (let x = 58; x <= 61; x++) {
        const i = (y * w + x) * 4;
        px[i] = 35;
        px[i + 1] = 48;
        px[i + 2] = 115;
      }
    }

    const res = extractInkFromRgba(px, w, h, { cleanStrength: 0.55, deskew: false });
    // Center pen stroke MUST be detected
    expect(res.inkPixels).toBeGreaterThan(120);
    // Ruled-line-only area on far left (x=10, y=18) MUST be cleanly suppressed
    expect(res.mask[18 * w + 10]).toBe(0);
    // Pen torso pixel MUST survive
    expect(res.mask[45 * w + 59]).toBe(255);
  });
});
