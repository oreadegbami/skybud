import { describe, it, expect } from 'vitest';
import { buildStoryFromPrompt } from '../src/core/storyBuilder';
import { VisualStagePayloadSchema } from '../src/core/visualSchema';

describe('Story Mode Animated Storyboard Builder', () => {
  it('builds a valid multi-beat story_board payload from a written story prompt', () => {
    const payload = buildStoryFromPrompt('A lone traveler walks through a rainy night city toward a glowing spark');
    expect(payload.kind).toBe('story_board');
    expect(payload.story?.beats.length).toBeGreaterThanOrEqual(3);
    expect(payload.story?.beats[0].setting).toBe('city');
    expect(payload.story?.beats[0].weather).toBe('rain');
    expect(VisualStagePayloadSchema.safeParse(payload).success).toBe(true);
  });
});
