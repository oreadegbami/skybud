import { describe, it, expect } from 'vitest';
import { buildStoryVignette } from '../src/core/storyBuilder';
import { LivingSceneSchema } from '../src/core/schema';

describe('Offline Story Vignette Builder (LivingScene v1)', () => {
  it('builds a valid story_scene LivingScene for two friends holding hands', () => {
    const scene = buildStoryVignette('two friends holding hands in the rain');
    expect(scene.intent).toBe('story_scene');
    expect(LivingSceneSchema.safeParse(scene).success).toBe(true);
    expect(scene.steps.some((s) => s.op === 'animateObject')).toBe(true);
    expect(scene.steps.some((s) => s.op === 'camera')).toBe(true);
    expect(scene.steps.some((s) => s.op === 'setMood')).toBe(true);
  });
});
