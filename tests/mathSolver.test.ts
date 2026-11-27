import { describe, it, expect } from 'vitest';
import { trySolveMathOffline } from '../src/core/mathSolver';

describe('Offline Animated Math Solver', () => {
  it('solves 2x + 4 = 8 into animated whiteboard steps with final answer x = 2', () => {
    const res = trySolveMathOffline('solve 2x + 4 = 8');
    expect(res).not.toBeNull();
    expect(res!.visual.kind).toBe('math_board');
    const steps = res!.visual.mathSteps!;
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps[steps.length - 1].expression).toBe('x = 2');
    expect(steps[steps.length - 1].isFinal).toBe(true);
  });

  it('handles variables on both sides (4x + 2 = 2x + 10 -> x = 4)', () => {
    const res = trySolveMathOffline('4x + 2 = 2x + 10');
    expect(res).not.toBeNull();
    const last = res!.visual.mathSteps![res!.visual.mathSteps!.length - 1];
    expect(last.expression).toBe('x = 4');
  });

  it('evaluates safe arithmetic without eval (25 * 4 + 12 = 112)', () => {
    const res = trySolveMathOffline('what is 25 * 4 + 12?');
    expect(res).not.toBeNull();
    expect(res!.answerText).toContain('112');
  });

  it('returns null cleanly on non-math chat text', () => {
    expect(trySolveMathOffline('tell me how you feel today')).toBeNull();
  });
});
