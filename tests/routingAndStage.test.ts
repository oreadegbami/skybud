import { describe, it, expect } from 'vitest';
import { selectModelChain, MODELS } from '../api/_lib/gemini';
import { buildOfflineNotebookTurn, resolveNextStageVisual } from '../src/ai/client';
import { BUILTIN_PERSONAS } from '../src/core/personas';
import { buildSleekCarMotionScene } from '../src/core/motionPresets';

describe('Batch 1: Smart Routing, Anti-Sticky Stage & No False Cars', () => {
  it('routes deep/engineering prompts to deep/smart reasoning models before fast fallback', () => {
    const deepChain = selectModelChain({ message: 'explain this race condition', hasImage: false, reasoningMode: 'deep' });
    expect(deepChain[0]).toBe(MODELS.deep);
    expect(deepChain).toContain(MODELS.smart);

    const codeChain = selectModelChain({ message: 'refactor this async TypeScript circuit solver', hasImage: false, reasoningMode: 'auto' });
    expect(codeChain[0]).toBe(MODELS.smart);
    expect(codeChain[1]).toBe(MODELS.deep);
  });

  it('NEVER misclassifies a handwritten scribble ("I like it") as a car', () => {
    const res = buildOfflineNotebookTurn({
      message: 'I like it',
      persona: BUILTIN_PERSONAS[0],
      imageMode: 'doodle',
      hasImage: true,
    });
    expect(res.visual).toBeNull();
    expect(res.visualAction).toBe('clear');
  });

  it('clears a previous car visual instead of repeating it on unrelated follow-up turns', () => {
    const oldCar = buildSleekCarMotionScene('#38bdf8', 'coupe');
    const cleared = resolveNextStageVisual(oldCar, { visualAction: 'clear', visual: null });
    expect(cleared).toBeNull();

    const kept = resolveNextStageVisual(oldCar, { visualAction: 'keep', visual: null });
    expect(kept).toBe(oldCar);
  });
});
