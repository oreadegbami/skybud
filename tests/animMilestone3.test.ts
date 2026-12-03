import { describe, it, expect } from 'vitest';
import {
  AnimationTimelineClock,
  buildTimelineSpec,
  computeAutoFrameCamera,
  evaluateTimelineAt,
  reflowTokensOnFloor,
  tokenizeExpression,
} from '../src/anim';

describe('Animation Engine Milestone 3 — Tokenized Equation & Symbol Physics Engine', () => {
  it('tokenizes expressions into typed floor-resting symbols (2x + 4 = 8)', () => {
    const tokens = tokenizeExpression('2x + 4 = 8', { floorY: 0.82 });
    expect(tokens.map((t) => t.text)).toEqual(['2x', '+', '4', '=', '8']);
    expect(tokens[0].kind).toBe('variable');
    expect(tokens[1].kind).toBe('operator');
    expect(tokens[3].kind).toBe('equals');

    // Every token rests cleanly on the floor plane in left-to-right order
    for (let i = 1; i < tokens.length; i++) {
      expect(tokens[i].x).toBeGreaterThan(tokens[i - 1].x);
      expect(tokens[i].y).toBeCloseTo(tokens[0].y, 4);
    }
  });

  it('simulates parabolic swing, split spawning, and deterministic backward scrubbing', () => {
    const initial = tokenizeExpression('1 + 1 = 2', { floorY: 0.82, idPrefix: 'eq' });
    // eq_0='1', eq_1='+', eq_2='1', eq_3='=', eq_4='2'
    const plusTok = initial[1];

    const spec = buildTimelineSpec({
      mode: 'ultra',
      title: 'Animation vs. Math — Token Swing & Split',
      initialTokens: initial,
      beats: [
        {
          durationMs: 1000,
          caption: 'Grab and swing the + operator overhead!',
          action: {
            type: 'token_physics',
            actorAction: 'swing',
            targetTokenId: plusTok.id,
            toX: 0.16,
            toY: plusTok.y,
            arcHeight: 0.24,
            spinDeg: 360,
          },
        },
        {
          durationMs: 1000,
          caption: 'Split 2 into 1 + 1 and auto-frame the wider chain.',
          camera: { zoom: 1, panX: 0, panY: 0, shake: 0, autoFrame: true },
          action: {
            type: 'token_physics',
            actorAction: 'split',
            targetTokenId: 'eq_4',
            spawnTokens: [
              { id: 'sp_1', text: '1', kind: 'number', x: 0.72, y: plusTok.y, color: '#f7f5ee', scale: 1 },
              { id: 'sp_plus', text: '+', kind: 'operator', x: 0.82, y: plusTok.y, color: '#fb923c', scale: 1 },
              { id: 'sp_2', text: '1', kind: 'number', x: 0.92, y: plusTok.y, color: '#f7f5ee', scale: 1 },
            ],
          },
        },
      ],
    });

    const clock = new AnimationTimelineClock(spec, true);

    // Mid-swing (500ms): '+' token should be lifted high above the floor and rotated ~180 deg
    const midSwing = clock.tick(500).frame;
    const swungPlus = midSwing.tokens.find((t) => t.id === plusTok.id)!;
    expect(swungPlus.y).toBeLessThan(plusTok.y - 0.15);
    expect(Math.abs(swungPlus.rotationRad)).toBeCloseTo(Math.PI, 1);
    expect(midSwing.actorAnchor?.heldTokenId).toBe(plusTok.id);

    // Mid-split (1500ms): original '2' fades out while 3 spawned tokens appear and widen bounds
    const midSplit = clock.tick(1000).frame;
    expect(midSplit.tokens.some((t) => t.id === 'sp_1')).toBe(true);
    expect(midSplit.tokens.some((t) => t.id === 'sp_2')).toBe(true);
    const autoCam = computeAutoFrameCamera(midSplit.tokenBounds);
    expect(autoCam.zoom).toBeLessThan(1.1);

    // Scrub backward to 500ms: spawned tokens vanish and state matches evaluateTimelineAt
    const rewound = clock.seek(500);
    expect(rewound.tokens.some((t) => t.id === 'sp_1')).toBe(false);
    expect(rewound).toEqual(evaluateTimelineAt(spec, 500));
  });

  it('keeps token physics gated off in Plus mode while reflowing cleanly when enabled', () => {
    const base = tokenizeExpression('x + y = z');
    const reflowed = reflowTokensOnFloor(base.slice(0, 3), 0.82);
    expect(reflowed[1].x).toBeCloseTo(0.5, 2);

    const plusSpec = buildTimelineSpec({
      mode: 'plus',
      title: 'Plus Mode Gate Check',
      initialTokens: base,
      beats: [
        {
          durationMs: 800,
          action: { type: 'token_physics', actorAction: 'kick', targetTokenId: base[0].id, toX: 0.8 },
        },
      ],
    });
    const frame = evaluateTimelineAt(plusSpec, 400);
    expect(frame.tokens.length).toBe(0);
    expect(frame.actorAnchor).toBeNull();
  });
});
