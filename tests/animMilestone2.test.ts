import { describe, it, expect } from 'vitest';
import {
  AnimationTimelineClock,
  buildTimelineSpec,
  computeArrowLabelLayout,
  computeStaggeredProgress,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  rectsOverlap,
  type RectBox,
} from '../src/anim';

describe('Animation Engine Milestone 2 — Plus Mode Whiteboard Renderer & Layout', () => {
  it('computes sequential staggered progress windows within a multi-element beat', () => {
    // At beatProgress = 0.1, element 0 has started while element 3 has not
    const p0Early = computeStaggeredProgress(0.1, 0, 4);
    const p3Early = computeStaggeredProgress(0.1, 3, 4);
    expect(p0Early).toBeGreaterThan(0);
    expect(p3Early).toBe(0);

    // At beatProgress = 1.0, every element finishes cleanly at 1.0
    for (let i = 0; i < 4; i++) {
      expect(computeStaggeredProgress(1, i, 4)).toBe(1);
    }
  });

  it('keeps easing functions bounded and produces overshoot on easeOutBack', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 5);
    expect(easeOutBack(0)).toBeCloseTo(0, 5);
    expect(easeOutBack(0.65)).toBeGreaterThan(1); // overshoot bounce
    expect(easeOutBack(1)).toBeCloseTo(1, 5);
  });

  it('avoids node bounding-box collisions when placing arrow label pills', () => {
    const bounds: RectBox = { x: 12, y: 42, w: 360, h: 240 };
    // Arrow from (200, 90) to (120, 175) -> natural upward-left normal lands near (148, 121)
    // Place a node obstacle directly on that primary candidate to force collision avoidance!
    const blockingNode: RectBox = { x: 110, y: 98, w: 76, h: 36 };

    const { cx, cy } = computeArrowLabelLayout(
      200,
      90,
      120,
      175,
      68,
      19,
      [blockingNode],
      bounds,
      17,
    );

    const placedPill: RectBox = { x: cx - 34, y: cy - 9.5, w: 68, h: 19 };
    expect(rectsOverlap(placedPill, blockingNode, 2)).toBe(false);
    expect(placedPill.x).toBeGreaterThanOrEqual(bounds.x);
    expect(placedPill.x + placedPill.w).toBeLessThanOrEqual(bounds.x + bounds.w);
  });

  it('builds and scrubs a Plus Mode calculus + diagram + equation_step timeline cleanly', () => {
    const spec = buildTimelineSpec({
      mode: 'plus',
      title: 'Calculus Derivative Walkthrough',
      beats: [
        {
          durationMs: 1200,
          caption: 'Plot f(x) = x² on clean axes.',
          action: {
            type: 'whiteboard',
            clearPrevious: true,
            elements: [
              { kind: 'axes', xLabel: 'x', yLabel: 'f(x)', origin: [0.16, 0.78], width: 0.68, height: 0.5 },
              {
                kind: 'curve',
                points: [
                  [0.16, 0.78],
                  [0.5, 0.56],
                  [0.84, 0.28],
                ],
                color: '#60a5fa',
                label: 'f(x)=x²',
              },
            ],
          },
        },
        {
          durationMs: 1500,
          caption: 'Apply the power rule to find the slope.',
          action: {
            type: 'equation_step',
            label: 'Derivative',
            expression: "f'(x) = 2x",
            morphFrom: 'x²',
            morphTo: '2x',
            note: 'Slope doubles as x increases.',
            isFinal: true,
          },
        },
      ],
    });

    expect(spec.mode).toBe('plus');
    expect(spec.creditCost).toBe(1);

    const clock = new AnimationTimelineClock(spec, true);
    const mid = clock.tick(1600);
    expect(mid.frame.activeBeatIndex).toBe(1);
    expect(mid.frame.whiteboardLayers.length).toBe(1);
    expect(mid.frame.activeEquation?.expression).toBe("f'(x) = 2x");
    expect(mid.frame.activeCaption).toBe('Apply the power rule to find the slope.');

    // Rewind to beat 0 and confirm equation clears while axes + curve remain
    const back = clock.seek(500);
    expect(back.activeBeatIndex).toBe(0);
    expect(back.activeEquation).toBeNull();
    expect(back.whiteboardLayers[0].elements.length).toBe(2);
  });
});
