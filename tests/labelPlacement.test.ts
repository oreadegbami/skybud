import { describe, expect, it } from 'vitest';
import { placeLabelAvoiding } from '../src/anim/whiteboardRenderer';

const stage = { x: 0, y: 0, w: 400, h: 250 };

describe('canvas label de-overlap', () => {
  it('keeps the preferred spot when free', () => {
    const r = placeLabelAvoiding({ x: 50, y: 20, w: 60, h: 13 }, [], stage);
    expect(r).toEqual({ x: 50, y: 20, w: 60, h: 13 });
  });

  it('moves a label that would sit on another one at the top edge', () => {
    const first = placeLabelAvoiding({ x: 100, y: 0, w: 70, h: 13 }, [], stage);
    const second = placeLabelAvoiding({ x: 120, y: 0, w: 50, h: 13 }, [first], stage);
    const third = placeLabelAvoiding({ x: 110, y: 0, w: 30, h: 13 }, [first, second], stage);
    const overlap = (a: typeof first, b: typeof first) =>
      a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    expect(overlap(first, second)).toBe(false);
    expect(overlap(first, third)).toBe(false);
    expect(overlap(second, third)).toBe(false);
    for (const r of [first, second, third]) {
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.y + r.h).toBeLessThanOrEqual(stage.h);
    }
  });
});
