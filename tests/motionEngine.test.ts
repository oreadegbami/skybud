import { describe, it, expect } from 'vitest';
import { easeOutCubic, evalMotionAnim, softenStrokeColor } from '../src/stage/motionEngine';

describe('Batch 3: Declarative Vector Motion Engine', () => {
  it('evaluates drawOn progress smoothly from 0 to 1 respecting delayMs', () => {
    const anim = { drawOn: true, delayMs: 200, durationMs: 1000, loop: false };
    expect(evalMotionAnim(anim, 100).drawProgress).toBe(0);
    const mid = evalMotionAnim(anim, 700).drawProgress;
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(1);
    expect(evalMotionAnim(anim, 1500).drawProgress).toBe(1);
  });

  it('produces continuous finite spin, bob, and pulse values without NaN', () => {
    const anim = { bobY: -4, spinDeg: 360, pulseScale: 0.1, delayMs: 0, durationMs: 1000, loop: true };
    const m = evalMotionAnim(anim, 250);
    expect(Number.isFinite(m.ty)).toBe(true);
    expect(m.rotateDeg).toBeCloseTo(90, 4);
    expect(m.scale).toBeGreaterThan(1);
    expect(easeOutCubic(NaN)).toBe(0);
  });

  it('softens harsh pure-white strokes into the persona accent color', () => {
    expect(softenStrokeColor('#ffffff', '#38bdf8')).toBe('#38bdf8');
    expect(softenStrokeColor('#f8fafc', '#38bdf8')).toBe('#38bdf8');
    expect(softenStrokeColor('#34d399', '#38bdf8')).toBe('#34d399');
  });
});
