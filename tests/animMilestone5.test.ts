import { describe, it, expect } from 'vitest';
import {
  AnimationTimelineClock,
  buildTimelineSpec,
  evaluateTimelineAt,
  getPrimaryOverlayFocus,
  inferOverlayCuesFromFrame,
  isFeatureEnabledForMode,
} from '../src/anim';

describe('Animation Engine Milestone 5 — Pro Mode Visual Cutaways, Masks & Overlays', () => {
  it('extracts normalized focal coordinates from glow_zone, vibration_arcs, and scan_reticle cues', () => {
    expect(
      getPrimaryOverlayFocus([
        { kind: 'glow_zone', x: 0.34, y: 0.42, radius: 0.08, color: '#ef4444', pulse: true },
      ]),
    ).toEqual([0.34, 0.42]);

    expect(
      getPrimaryOverlayFocus([
        { kind: 'scan_reticle', box: [0.2, 0.3, 0.4, 0.2], label: 'VTA Core', color: '#ef4444' },
      ]),
    ).toEqual([0.4, 0.4]);

    expect(getPrimaryOverlayFocus([])).toBeUndefined();
  });

  it('infers a scan_reticle automatically on active whiteboard nodes during speech when explicit overlays are empty', () => {
    const inferred = inferOverlayCuesFromFrame({
      overlays: [],
      activeSpeech: 'Look closely at how the Mitochondria drives ATP synthesis.',
      whiteboardLayers: [
        {
          beatIndex: 0,
          revealProgress: 1,
          elements: [
            { kind: 'node', x: 0.5, y: 0.45, w: 0.28, h: 0.12, shape: 'pill', label: 'Mitochondria', color: '#d97757' },
          ],
        },
      ],
    });

    expect(inferred.length).toBe(1);
    expect(inferred[0].kind).toBe('scan_reticle');
    if (inferred[0].kind === 'scan_reticle') {
      expect(inferred[0].label).toBe('Mitochondria');
    }

    // Preserves explicit overlays untouched when authored
    const explicit = inferOverlayCuesFromFrame({
      overlays: [{ kind: 'vibration_arcs', x: 0.6, y: 0.5, color: '#4ade80', intensity: 1.2 }],
      activeSpeech: 'Signal pulses outward.',
      whiteboardLayers: [],
    });
    expect(explicit.length).toBe(1);
    expect(explicit[0].kind).toBe('vibration_arcs');
  });

  it('switches cleanly across glow_zone, vibration_arcs, and scan_reticle cutaway beats and rewinds deterministically', () => {
    expect(isFeatureEnabledForMode('pro', 'cutaway_overlays')).toBe(true);
    expect(isFeatureEnabledForMode('plus', 'cutaway_overlays')).toBe(false);

    const spec = buildTimelineSpec({
      mode: 'pro',
      title: 'TrustMeBro Cutaway Sequence',
      beats: [
        {
          durationMs: 900,
          speechText: 'First, thermal energy spikes at the fingertips.',
          action: {
            type: 'puppet_beat',
            puppet: { visible: true, anchor: 'bottom_left', expression: 'curious', gesture: 'point', lookAt: [0.42, 0.36] },
            overlays: [{ kind: 'glow_zone', x: 0.42, y: 0.36, radius: 0.09, color: '#ef4444', pulse: true }],
          },
        },
        {
          durationMs: 900,
          speechText: 'Next, green tactile vibration waves propagate across the skin.',
          action: {
            type: 'puppet_beat',
            puppet: { visible: true, anchor: 'bottom_left', expression: 'shocked', gesture: 'magnify', lookAt: [0.55, 0.5] },
            overlays: [{ kind: 'vibration_arcs', x: 0.55, y: 0.5, color: '#4ade80', intensity: 1.4 }],
          },
        },
        {
          durationMs: 900,
          speechText: 'And the receptor locks onto the exact ridge pattern.',
          action: {
            type: 'puppet_beat',
            puppet: { visible: true, anchor: 'bottom_left', expression: 'smug', gesture: 'point', lookAt: [0.5, 0.45] },
            overlays: [{ kind: 'scan_reticle', box: [0.35, 0.3, 0.3, 0.3], label: 'RIDGE MATCH', color: '#ef4444' }],
          },
        },
      ],
    });

    const clock = new AnimationTimelineClock(spec, true);
    const beat2 = clock.tick(1100).frame;
    expect(beat2.overlays[0]?.kind).toBe('vibration_arcs');

    const beat3 = clock.tick(1000).frame;
    expect(beat3.overlays[0]?.kind).toBe('scan_reticle');

    // Rewind back to beat 1 and verify state matches pure evaluator
    const rewound = clock.seek(450);
    expect(rewound.overlays[0]?.kind).toBe('glow_zone');
    expect(rewound).toEqual(evaluateTimelineAt(spec, 450));
  });
});
