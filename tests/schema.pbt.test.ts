import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parseLivingScene, LivingSceneSchema } from '../src/core/schema';
import { SAMPLE_FIXTURES } from '../src/core/sampleFixtures';

describe('LivingScene Schema Safety Invariants (PBT)', () => {
  it('validates all built-in sample notebook fixtures strictly', () => {
    for (const fx of SAMPLE_FIXTURES) {
      const res = LivingSceneSchema.safeParse(fx.scene);
      expect(res.success).toBe(true);
    }
  });

  it('never throws on arbitrary fuzzed/malformed AI JSON payloads', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const { scene } = parseLivingScene(raw);
        expect(scene.version).toBe(1);
        expect(scene.steps.length).toBeGreaterThan(0);
        expect(LivingSceneSchema.safeParse(scene).success).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
});
