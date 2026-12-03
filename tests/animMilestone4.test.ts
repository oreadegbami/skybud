import { describe, it, expect } from 'vitest';
import {
  AnimationTimelineClock,
  buildTimelineSpec,
  computeLipSyncShape,
  computePupilOffset,
  computeStageSafeViewport,
  evaluateTimelineAt,
  getPuppetStyleForPersona,
  inferPuppetCueFromFrame,
} from '../src/anim';

describe('Animation Engine Milestone 4 — Pro Mode 2D Narrator Puppet Rig', () => {
  it('computes deterministic lip-sync mouth shapes from speech text and audio amplitude', () => {
    // Silent neutral state keeps mouth closed
    expect(computeLipSyncShape('neutral', null, 500)).toBe('closed');
    expect(computeLipSyncShape('deadpan', '', 500)).toBe('flat_line');
    expect(computeLipSyncShape('shocked', '', 500)).toBe('shocked_o');

    // Active speech cycles through open mouth shapes deterministically
    const shapes = new Set([0, 75, 150, 225, 300].map((t) =>
      computeLipSyncShape('curious', 'Watch how the derivative changes slope!', t),
    ));
    expect(shapes.size).toBeGreaterThanOrEqual(2);

    // Explicit audio amplitude overrides cadence smoothly
    expect(computeLipSyncShape('neutral', 'hi', 0, 0.85)).toBe('wide_ah');
    expect(computeLipSyncShape('neutral', 'hi', 0, 0.01)).toBe('closed');
  });

  it('tracks stage focus points with clamped 2D pupil offsets', () => {
    const vp = computeStageSafeViewport(400, 260, true);
    const headX = vp.x + 56;
    const headY = vp.y + vp.height - 65;

    const lookTopRight = computePupilOffset(headX, headY, [0.9, 0.15], vp, 3.0);
    expect(lookTopRight.dx).toBeGreaterThan(0);
    expect(lookTopRight.dy).toBeLessThan(0);
    expect(Math.hypot(lookTopRight.dx, lookTopRight.dy)).toBeLessThanOrEqual(3.01);

    const lookBottomLeft = computePupilOffset(headX, headY, [0.02, 0.95], vp, 3.0);
    expect(lookBottomLeft.dx).toBeLessThan(0);
    expect(lookBottomLeft.dy).toBeGreaterThan(0);
    expect(Math.hypot(lookBottomLeft.dx, lookBottomLeft.dy)).toBeLessThanOrEqual(3.01);
  });

  it('maps persona styles (Sky backwards cap, Gojo shades, Charlotte crown) and infers pointing cues', () => {
    const sky = getPuppetStyleForPersona('sky');
    expect(sky.hasCap).toBe(true);

    const gojo = getPuppetStyleForPersona('gojo');
    expect(gojo.hasShades).toBe(true);

    const charlotte = getPuppetStyleForPersona('charlotte');
    expect(charlotte.hasCrown).toBe(true);

    const inferred = inferPuppetCueFromFrame({
      baseCue: { visible: true, anchor: 'bottom_left', expression: 'neutral', gesture: 'idle' },
      activeSpeech: 'Look at the VTA node.',
      isFinalEquation: false,
      focusPoint: [0.5, 0.25],
    });
    expect(inferred?.gesture).toBe('point');
    expect(inferred?.lookAt).toEqual([0.5, 0.25]);
  });

  it('transitions puppet emotions across Pro beats and rewinds deterministically', () => {
    const spec = buildTimelineSpec({
      mode: 'pro',
      title: 'Pro Mode Narrator Test',
      beats: [
        {
          durationMs: 900,
          speechText: 'Wait a second, look closely at this.',
          action: {
            type: 'puppet_beat',
            puppet: { visible: true, anchor: 'bottom_left', expression: 'curious', gesture: 'magnify', lookAt: [0.5, 0.3] },
            overlays: [],
          },
        },
        {
          durationMs: 900,
          speechText: 'Boom! That is why dopamine spikes.',
          action: {
            type: 'puppet_beat',
            puppet: { visible: true, anchor: 'bottom_left', expression: 'shocked', gesture: 'point', lookAt: [0.3, 0.6] },
            overlays: [],
          },
        },
      ],
    });

    const clock = new AnimationTimelineClock(spec, true);
    const beat2 = clock.tick(1200).frame;
    expect(beat2.puppet?.expression).toBe('shocked');
    expect(beat2.puppet?.gesture).toBe('point');

    const rewound = clock.seek(300);
    expect(rewound.puppet?.expression).toBe('curious');
    expect(rewound.puppet?.gesture).toBe('magnify');
    expect(rewound).toEqual(evaluateTimelineAt(spec, 300));
  });
});
