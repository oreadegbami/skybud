import { describe, it, expect } from 'vitest';
import { trySolveMathOffline } from '../src/core/mathSolver';
import { LivingSceneSchema } from '../src/core/schema';

describe('Offline Animated Math Explainer (LivingScene v1)', () => {
  it('solves 2x + 4 = 8 into a valid explainer LivingScene with final mathStep x = 2', () => {
    const res = trySolveMathOffline('solve 2x + 4 = 8');
    expect(res).not.toBeNull();
    expect(res!.scene.intent).toBe('explainer');
    expect(LivingSceneSchema.safeParse(res!.scene).success).toBe(true);
    const mathSteps = res!.scene.steps.filter((s) => s.op === 'mathStep');
    expect(mathSteps.length).toBeGreaterThanOrEqual(3);
    const last = mathSteps[mathSteps.length - 1];
    if (last.op === 'mathStep') {
      expect(last.expression).toBe('x = 2');
      expect(last.isFinal).toBe(true);
    }
  });

  it('handles variables on both sides (4x + 2 = 2x + 10 -> x = 4)', () => {
    const res = trySolveMathOffline('4x + 2 = 2x + 10');
    expect(res).not.toBeNull();
    const mathSteps = res!.scene.steps.filter((s) => s.op === 'mathStep');
    const last = mathSteps[mathSteps.length - 1];
    if (last.op === 'mathStep') expect(last.expression).toBe('x = 4');
  });

  it('evaluates safe arithmetic without eval (25 * 4 + 12 = 112)', () => {
    const res = trySolveMathOffline('what is 25 * 4 + 12?');
    expect(res).not.toBeNull();
    expect(res!.answerText).toContain('112');
    expect(LivingSceneSchema.safeParse(res!.scene).success).toBe(true);
  });

  it('returns null cleanly on non-math chat text', () => {
    expect(trySolveMathOffline('two friends holding hands in the rain')).toBeNull();
  });
});
