import { describe, it, expect } from 'vitest';
import { resolveNextScene, type LivingScene } from '../src/core/schema';
import { SAMPLE_FIXTURES } from '../src/core/sampleFixtures';

const sceneA: LivingScene = { ...SAMPLE_FIXTURES[0].scene, title: 'Scene A', visualAction: 'replace' };
const sceneB: LivingScene = { ...SAMPLE_FIXTURES[1].scene, title: 'Scene B', visualAction: 'replace' };

describe('resolveNextScene visualAction semantics', () => {
  it('replace: replaces current active scene with non-null incoming scene', () => {
    expect(resolveNextScene(sceneA, sceneB, 'replace')).toBe(sceneB);
    expect(resolveNextScene(null, sceneB, 'replace')).toBe(sceneB);
  });

  it('clear: removes active scene even when incoming scene is provided', () => {
    expect(resolveNextScene(sceneA, null, 'clear')).toBeNull();
    expect(resolveNextScene(sceneA, { ...sceneB, visualAction: 'clear' }, 'clear')).toBeNull();
  });

  it('keep: preserves current scene when both current and incoming are non-null', () => {
    const incomingKeep: LivingScene = { ...sceneB, visualAction: 'keep' };
    expect(resolveNextScene(sceneA, incomingKeep, incomingKeep.visualAction)).toBe(sceneA);
  });

  it('keep: uses incoming scene when current scene is null', () => {
    const incomingKeep: LivingScene = { ...sceneB, visualAction: 'keep' };
    expect(resolveNextScene(null, incomingKeep, incomingKeep.visualAction)).toBe(incomingKeep);
  });

  it('keep: preserves current scene when incoming scene is null', () => {
    expect(resolveNextScene(sceneA, null, 'keep')).toBe(sceneA);
    expect(resolveNextScene(null, null, 'keep')).toBeNull();
  });
});
