import { describe, it, expect } from 'vitest';
import {
  computeStrokeCropBounds,
  fitWithinMaxEdge,
  growNotebookHeight,
  NOTEBOOK_INITIAL_HEIGHT,
  NOTEBOOK_MAX_HEIGHT,
  NOTEBOOK_WIDTH,
} from '../src/vision/notebookCanvas';
import type { Stroke } from '../src/vision/strokeCutout';

describe('Batch 2: Expandable Notebook Canvas Geometry', () => {
  it('grows notebook height smoothly up to the max cap', () => {
    const h1 = growNotebookHeight(NOTEBOOK_INITIAL_HEIGHT);
    expect(h1).toBeGreaterThan(NOTEBOOK_INITIAL_HEIGHT);
    const capped = growNotebookHeight(NOTEBOOK_MAX_HEIGHT + 500);
    expect(capped).toBe(NOTEBOOK_MAX_HEIGHT);
  });

  it('tight-crops handwriting with padding so words stay sharp when scaled for Gemini', () => {
    const wordStroke: Stroke = {
      points: [
        { x: 100, y: 120 },
        { x: 260, y: 125 },
        { x: 280, y: 165 },
      ],
      color: '#1d4ed8',
      size: 4,
      erase: false,
    };
    const bounds = computeStrokeCropBounds([wordStroke], NOTEBOOK_WIDTH, 1600, 44);
    expect(bounds).not.toBeNull();
    expect(bounds!.h).toBeLessThan(400); // skips giant empty lower half of expanded page
    expect(bounds!.x).toBeLessThanOrEqual(100);
    expect(bounds!.x + bounds!.w).toBeGreaterThanOrEqual(280);

    const fitted = fitWithinMaxEdge(bounds!.w, bounds!.h, 1024);
    expect(Math.max(fitted.w, fitted.h)).toBeLessThanOrEqual(1024);
  });

  it('returns null when canvas only contains eraser strokes or is empty', () => {
    const erased: Stroke = { points: [{ x: 20, y: 20 }], color: '#000', size: 6, erase: true };
    expect(computeStrokeCropBounds([erased], NOTEBOOK_WIDTH, NOTEBOOK_INITIAL_HEIGHT)).toBeNull();
  });
});
