import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { CharacterRigSchema, LivingSceneSchema, defaultStickmanRig, parseLivingScene } from '../src/core/schema';

const unit = fc.double({ min: 0, max: 1, noNaN: true });
const sized = fc.double({ min: 0.01, max: 1, noNaN: true });
const id = fc.stringMatching(/^[a-z][a-z0-9_]{0,15}$/);
const text = (max: number) => fc.string({ minLength: 1, maxLength: max }).filter((s) => s.trim().length > 0);

const sceneArb = fc
  .record({
    intent: fc.constantFrom('character', 'study_note', 'circuit', 'toybox', 'journal_card'),
    title: text(80),
    objects: fc.array(
      fc.record({
        id,
        label: text(40),
        bbox: fc.tuple(unit, unit, sized, sized),
        role: fc.constantFrom('solid', 'vehicle', 'wheel', 'circuit_node', 'heart', 'annotation_target'),
      }),
      { maxLength: 6 },
    ),
    steps: fc.array(
      fc.oneof(
        fc.record({ op: fc.constant('walkTo'), x: unit, y: unit, durationMs: fc.integer({ min: 100, max: 3000 }) }),
        fc.record({ op: fc.constant('speak'), text: text(200) }),
        fc.record({ op: fc.constant('setMood'), theme: fc.constantFrom('default', 'warm_bloom', 'soft_rain', 'neon_lab') }),
      ),
      { minLength: 1, maxLength: 10 },
    ),
    memorySummary: text(200),
  })
  .map((s) => ({ version: 1 as const, ...s }));

describe('Contract round-trips (PBT)', () => {
  it('every generated valid LivingScene parses, survives a JSON round-trip, and is not replaced by the fallback', () => {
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

  it('every generated CharacterRig with in-range joints validates and round-trips through JSON', () => {
    const pt = fc.tuple(unit, unit);
    const rigArb = fc.record({
      id,
      name: text(32),
      textureDataUrl: fc.constant(''),
      rigType: fc.constantFrom('biped_10pt', 'squash_blob'),
      joints: fc.record({
        head: pt, neck: pt, hip: pt, leftShoulder: pt, leftHand: pt,
        rightShoulder: pt, rightHand: pt, leftFoot: pt, rightFoot: pt,
      }),
      personality: fc.record({ voiceStyle: text(40), greeting: text(120), traits: fc.array(text(16), { maxLength: 4 }) }),
      createdAt: fc.integer({ min: 0, max: 4_102_444_800_000 }),
    });
    fc.assert(
      fc.property(rigArb, (rig) => {
        const parsed = CharacterRigSchema.safeParse(JSON.parse(JSON.stringify(rig)));
        expect(parsed.success).toBe(true);
        if (parsed.success) expect(parsed.data).toEqual(rig);
      }),
      { numRuns: 150 },
    );
  });

  it('rejects rigs whose joints leave the [0,1] image bounds', () => {
    fc.assert(
      fc.property(fc.double({ min: 1.0001, max: 50, noNaN: true }), (bad) => {
        const rig = defaultStickmanRig('', 'Sky');
        const broken = { ...rig, joints: { ...rig.joints!, head: [bad, 0.5] } };
        expect(CharacterRigSchema.safeParse(broken).success).toBe(false);
      }),
      { numRuns: 50 },
    );
  });

  it('the offline default stickman rig always validates', () => {
    expect(CharacterRigSchema.safeParse(defaultStickmanRig('data:x', 'Sky')).success).toBe(true);
  });
});
