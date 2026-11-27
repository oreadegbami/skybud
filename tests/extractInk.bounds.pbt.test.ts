import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { extractInkFromRgba } from '../src/vision/extractInk';

describe('Ink extractor bounds across random sizes and lighting (PBT)', () => {
  it('keeps every output in range for any dimensions, paper brightness, and clean strength', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 16, max: 96 }),
        fc.integer({ min: 16, max: 96 }),
        fc.integer({ min: 40, max: 250 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.integer({ min: 0, max: 2 ** 31 - 1 }),
        (w, h, paper, cleanStrength, seed) => {
          const px = new Uint8ClampedArray(w * h * 4);
          let s = seed || 1;
          const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
          for (let i = 0; i < w * h; i++) {
            const ink = rnd() < 0.06;
            const v = ink ? paper * 0.25 : paper - rnd() * 20;
            px[i * 4] = ink ? v : v * 0.95;
            px[i * 4 + 1] = ink ? v : v;
            px[i * 4 + 2] = ink ? Math.min(255, v + 60) : v;
            px[i * 4 + 3] = 255;
          }
          const out = extractInkFromRgba(px, w, h, { cleanStrength });
          expect(out.inkPixels).toBeGreaterThanOrEqual(0);
          expect(out.inkPixels).toBeLessThanOrEqual(w * h);
          expect(Number.isFinite(out.tiltDeg)).toBe(true);
          expect(Math.abs(out.tiltDeg)).toBeLessThanOrEqual(45);
          expect(out.rgba.length).toBe(out.width * out.height * 4);
          expect(out.neon.length).toBe(out.width * out.height * 4);
          for (const c of out.detectedCircles) {
            for (const v of [c.cx, c.cy, c.r]) {
              expect(v).toBeGreaterThanOrEqual(0);
              expect(v).toBeLessThanOrEqual(1);
            }
          }
        },
      ),
      { numRuns: 60 },
    );
  });
});
