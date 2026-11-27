import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  CharacterRigSchema,
  LivingSceneSchema,
  defaultStickmanRig,
  parseLivingScene,
  resolveNextScene,
} from '../src/core/schema';
import { SAMPLE_FIXTURES } from '../src/core/sampleFixtures';

const unit = fc.double({ min: 0, max: 1, noNaN: true });
const sized = fc.double({ min: 0.01, max: 1, noNaN: true });
const id = fc.stringMatching(/^[a-z][a-z0-9_]{0,15}$/);
const text = (max: number) => fc.string({ minLength: 1, maxLength: max }).filter((s) => s.trim().length > 0);

const sceneArb = fc
  .record({
    intent: fc.constantFrom('character', 'explainer', 'story_scene'),
    title: text(80),
    objects: fc.array(
      fc.record({
        id,
        label: text(40),
        bbox: fc.tuple(unit, unit, sized, sized),
        role: fc.constantFrom('subject', 'character', 'diagram_part', 'circuit_node', 'equation', 'prop', 'heart'),
      }),
      { maxLength: 6 },
    ),
    steps: fc.array(
      fc.oneof(
        fc.record({ op: fc.constant('setMood'), theme: fc.constantFrom('default', 'warm_bloom', 'soft_rain', 'neon_lab', 'twilight', 'starlight'), particles: fc.constantFrom('none', 'hearts', 'sparks', 'rain', 'stars', 'fireflies') }),
        fc.record({ op: fc.constant('animateObject'), targetId: id, motion: fc.constantFrom('breathe', 'bounce', 'sway', 'glide', 'pulse', 'spin', 'float'), intensity: fc.double({ min: 0.1, max: 2, noNaN: true }), durationMs: fc.integer({ min: 250, max: 8000 }) }),
        fc.record({ op: fc.constant('spotlight'), targetId: id, dimBackdrop: fc.double({ min: 0, max: 0.9, noNaN: true }) }),
        fc.record({ op: fc.constant('speak'), text: text(200) }),
      ),
      { minLength: 1, maxLength: 10 },
    ),
    memorySummary: text(200),
  })
  .map((s) => ({ version: 1 as const, ...s }));

describe('Frozen v1.0 LivingScene & CharacterRig Contracts (PBT)', () => {
  it('validates all built-in offline sample fixtures strictly across the 3 intents', () => {
    const intents = new Set<string>();
    for (const fx of SAMPLE_FIXTURES) {
      const res = LivingSceneSchema.safeParse(fx.scene);
      expect(res.success).toBe(true);
      intents.add(fx.intent);
    }
    expect(intents).toEqual(new Set(['character', 'explainer', 'story_scene']));
  });

  it('never throws on arbitrary malformed AI JSON payloads', () => {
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

  it('round-trips every valid generated LivingScene through JSON without fallback', () => {
    fc.assert(
      fc.property(sceneArb, (scene) => {
        const first = LivingSceneSchema.safeParse(scene);
        expect(first.success).toBe(true);
        if (!first.success) return;
        const again = parseLivingScene(JSON.parse(JSON.stringify(first.data)));
        expect(again.usedFallback).toBe(false);
        expect(again.scene).toEqual(first.data);
      }),
      { numRuns: 150 },
    );
  });

  it('enforces anti-sticky stage resolution cleanly (replace / clear / keep)', () => {
    const first = SAMPLE_FIXTURES[0].scene;
    const second = SAMPLE_FIXTURES[1].scene;
    expect(resolveNextScene(first, null, 'clear')).toBeNull();
    expect(resolveNextScene(first, null, 'keep')).toBe(first);
    expect(resolveNextScene(first, second, 'replace')).toBe(second);
  });

  it('validates default stickman rig and rejects out-of-bounds joints', () => {
    expect(CharacterRigSchema.safeParse(defaultStickmanRig('data:x', 'Sky')).success).toBe(true);
    const broken = { ...defaultStickmanRig('', 'Sky'), joints: { ...defaultStickmanRig().joints!, head: [1.5, 0.5] } };
    expect(CharacterRigSchema.safeParse(broken).success).toBe(false);
  });
});
