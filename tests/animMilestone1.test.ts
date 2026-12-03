import { describe, it, expect } from 'vitest';
import {
  ANIMATION_TIERS,
  AnimationTimelineClock,
  buildTimelineSpec,
  computeAutoFrameCamera,
  computeStageSafeViewport,
  createCameraRigState,
  evaluateTimelineAt,
  isFeatureEnabledForMode,
  stepSpringCamera,
} from '../src/anim';

describe('Animation Engine Milestone 1 — Core Clock, Spring Camera & Plus/Pro/Ultra Tiers', () => {
  it('defines distinct Plus (1), Pro (3), and Ultra (7) credit tiers and feature gates', () => {
    expect(ANIMATION_TIERS.plus.creditCost).toBe(1);
    expect(ANIMATION_TIERS.pro.creditCost).toBe(3);
    expect(ANIMATION_TIERS.ultra.creditCost).toBe(7);

    expect(isFeatureEnabledForMode('plus', 'puppet')).toBe(false);
    expect(isFeatureEnabledForMode('plus', 'token_physics')).toBe(false);

    expect(isFeatureEnabledForMode('pro', 'puppet')).toBe(true);
    expect(isFeatureEnabledForMode('pro', 'cutaway_overlays')).toBe(true);
    expect(isFeatureEnabledForMode('pro', 'token_physics')).toBe(false);

    expect(isFeatureEnabledForMode('ultra', 'puppet')).toBe(true);
    expect(isFeatureEnabledForMode('ultra', 'token_physics')).toBe(true);
    expect(isFeatureEnabledForMode('ultra', 'ik_stickman')).toBe(true);
    expect(isFeatureEnabledForMode('ultra', 'live_sim')).toBe(true);
  });

  it('evaluates timeline beats deterministically when scrubbing forward and backward', () => {
    const spec = buildTimelineSpec({
      mode: 'pro',
      title: 'Neurochemistry Cutaway',
      beats: [
        {
          durationMs: 1000,
          speechText: 'First, the VTA fires a reward signal.',
          action: {
            type: 'whiteboard',
            clearPrevious: true,
            elements: [{ kind: 'node', x: 0.5, y: 0.3, w: 0.3, h: 0.12, shape: 'pill', label: 'VTA', color: '#f472b6' }],
          },
        },
        {
          durationMs: 1200,
          speechText: 'Dopamine spikes across the pathway.',
          action: {
            type: 'puppet_beat',
            puppet: { visible: true, anchor: 'bottom_left', expression: 'shocked', gesture: 'point', lookAt: [0.5, 0.3] },
            overlays: [{ kind: 'glow_zone', x: 0.5, y: 0.3, radius: 0.1, color: '#ef4444', pulse: true }],
          },
        },
      ],
    });

    expect(spec.totalDurationMs).toBe(2200);
    expect(spec.creditCost).toBe(3);

    const clock = new AnimationTimelineClock(spec, true);
    const t1 = clock.tick(1500);
    expect(t1.frame.activeBeatIndex).toBe(1);
    expect(t1.frame.puppet?.expression).toBe('shocked');
    expect(t1.frame.overlays.length).toBe(1);

    // Scrub backward to beat 0 and verify overlays clear and state matches pure evaluator
    const rewound = clock.seek(400);
    expect(rewound.activeBeatIndex).toBe(0);
    expect(rewound.overlays.length).toBe(0);
    expect(rewound.puppet?.expression).toBe('neutral');
    expect(rewound).toEqual(evaluateTimelineAt(spec, 400));
  });

  it('converges spring camera smoothly and zooms out via computeAutoFrameCamera as equations widen', () => {
    let cam = createCameraRigState({ zoom: 1, panX: 0, panY: 0, shake: 0.8 });
    const wideEquation = computeAutoFrameCamera([
      [0.05, 0.45, 0.9, 0.15],
    ]);
    expect(wideEquation.zoom).toBeLessThan(1);

    for (let i = 0; i < 60; i++) {
      cam = stepSpringCamera(cam, { ...wideEquation, shake: 0 }, 1 / 60);
    }
    expect(cam.zoom).toBeCloseTo(wideEquation.zoom, 2);
    expect(cam.trauma).toBeLessThan(0.05);
  });

  it('reserves non-overlapping top HUD and bottom caption safe viewports', () => {
    const vp = computeStageSafeViewport(390, 260, true);
    expect(vp.y).toBeGreaterThanOrEqual(40);
    expect(vp.y + vp.height).toBeLessThanOrEqual(260 - 40);
  });
});
