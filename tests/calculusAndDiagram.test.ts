import { describe, it, expect } from 'vitest';
import { trySolveMathOffline } from '../src/core/mathSolver';
import { LivingSceneSchema } from '../src/core/schema';

describe('Universal Calculus & Diagram Offline Engine (v1.2)', () => {
  it('handles "teach me calculus" with drawDiagram parabola + tangent + mathStep morphs', () => {
    const res = trySolveMathOffline('teach me calculus');
    expect(res).not.toBeNull();
    expect(res!.scene.intent).toBe('explainer');
    expect(LivingSceneSchema.safeParse(res!.scene).success).toBe(true);
    expect(res!.scene.steps.some((s) => s.op === 'drawDiagram')).toBe(true);
    expect(res!.scene.steps.some((s) => s.op === 'interact')).toBe(true);
    expect(res!.answerText.toLowerCase()).toContain('slope');
  });

  it('differentiates polynomials accurately without eval (differentiate 3x^3 + 2x -> 9x^2 + 2)', () => {
    const res = trySolveMathOffline('differentiate 3x^3 + 2x');
    expect(res).not.toBeNull();
    expect(LivingSceneSchema.safeParse(res!.scene).success).toBe(true);
    expect(res!.answerText).toContain('9x^2 + 2');
    const diagrams = res!.scene.steps.filter((s) => s.op === 'drawDiagram');
    expect(diagrams.length).toBeGreaterThanOrEqual(2);
  });

  it('integrates polynomials with shaded area curve (integrate 3x^2 -> x^3 + C)', () => {
    const res = trySolveMathOffline('integrate 3x^2');
    expect(res).not.toBeNull();
    expect(LivingSceneSchema.safeParse(res!.scene).success).toBe(true);
    expect(res!.answerText).toContain('x^3 + C');
    const diag = res!.scene.steps.find((s) => s.op === 'drawDiagram');
    expect(diag && diag.op === 'drawDiagram' && diag.elements.some((e) => e.kind === 'curve' && e.fillUnder)).toBe(true);
  });
});
