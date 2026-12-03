import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { CharacterRigSchema, LivingSceneSchema, defaultStickmanRig, parseLivingScene } from '../src/core/schema';

const noNegZero = (n: number) => (Object.is(n, -0) ? 0 : n);
const unit = fc.double({ min: 0, max: 1, noNaN: true }).map(noNegZero);
const sized = fc.double({ min: 0.01, max: 1, noNaN: true }).map(noNegZero);
const panCoord = fc.double({ min: -0.4, max: 0.4, noNaN: true }).map(noNegZero);
const id = fc.stringMatching(/^[a-z][a-z0-9_]{0,15}$/);
const text = (max: number) => fc.string({ minLength: 1, maxLength: max }).filter((s) => s.trim().length > 0);

const stepArb = fc.oneof(
  fc.record({
    op: fc.constant('setMood' as const),
    theme: fc.constantFrom('default', 'warm_bloom', 'soft_rain', 'neon_lab', 'twilight', 'starlight'),
    particles: fc.constantFrom('none', 'hearts', 'sparks', 'rain', 'stars', 'fireflies'),
  }),
  fc.record({
    op: fc.constant('camera' as const),
    zoom: fc.double({ min: 0.75, max: 2.2, noNaN: true }).map(noNegZero),
    panX: panCoord,
    panY: panCoord,
    durationMs: fc.integer({ min: 200, max: 6000 }),
  }),
  fc.record({ op: fc.constant('speak' as const), text: text(200) }),
  fc.record({
    op: fc.constant('animateObject' as const),
    targetId: id,
    motion: fc.constantFrom('breathe', 'bounce', 'sway', 'glide', 'pulse', 'spin', 'float'),
    intensity: fc.double({ min: 0.1, max: 2, noNaN: true }),
    durationMs: fc.integer({ min: 250, max: 8000 }),
  }),
  fc.record({
    op: fc.constant('walkTo' as const),
    x: unit,
    y: unit,
    durationMs: fc.integer({ min: 100, max: 10000 }),
  }),
  fc.record({
    op: fc.constant('interact' as const),
    action: fc.constantFrom('tap', 'push', 'sit', 'pull', 'celebrate'),
    x: unit,
    y: unit,
    durationMs: fc.integer({ min: 150, max: 6000 }),
  }),
  fc.record({
    op: fc.constant('emote' as const),
    mood: fc.constantFrom('happy', 'curious', 'hype', 'calm', 'comfort', 'blunt'),
    durationMs: fc.integer({ min: 200, max: 10000 }),
  }),
  fc.record({
    op: fc.constant('spotlight' as const),
    targetId: id,
    dimBackdrop: fc.double({ min: 0, max: 0.9, noNaN: true }),
  }),
  fc.record({
    op: fc.constant('flow' as const),
    path: fc.array(fc.tuple(unit, unit), { minLength: 2, maxLength: 12 }),
    color: fc.constant('#34d399'),
    speed: fc.double({ min: 0.2, max: 3, noNaN: true }),
  }),
  fc.record({
    op: fc.constant('mathStep' as const),
    expression: text(80),
    morphFrom: text(40),
    morphTo: text(40),
    focusX: unit,
  }),
  fc.record({
    op: fc.constant('drawCallout' as const),
    targetId: id,
    text: text(80),
    color: fc.constant('#38bdf8'),
  }),
  fc.record({
    op: fc.constant('pulseCircuit' as const),
    active: fc.boolean(),
    voltage: fc.double({ min: 0.5, max: 48, noNaN: true }),
    resistance: fc.double({ min: 0.2, max: 100, noNaN: true }),
    inductance: fc.double({ min: 0.05, max: 5, noNaN: true }),
    capacitance: fc.double({ min: 0.1, max: 10, noNaN: true }),
  }),
);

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
    steps: fc.array(stepArb, { minLength: 1, maxLength: 36 }),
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

  it('rejects obsolete legacy intents, roles, and operations', () => {
    const base = {
      version: 1,
      intent: 'explainer',
      title: 'Test',
      objects: [{ id: 'o1', label: 'Obj', bbox: [0.1, 0.1, 0.5, 0.5], role: 'subject' }],
      steps: [{ op: 'speak', text: 'Hello' }],
      memorySummary: 'Summary',
    };

    for (const legacyIntent of ['circuit', 'toybox', 'journal_card', 'study_note']) {
      expect(LivingSceneSchema.safeParse({ ...base, intent: legacyIntent }).success).toBe(false);
    }

    for (const legacyRole of ['solid', 'vehicle', 'wheel', 'annotation_target', 'ragdoll']) {
      expect(
        LivingSceneSchema.safeParse({
          ...base,
          objects: [{ id: 'o1', label: 'Obj', bbox: [0.1, 0.1, 0.5, 0.5], role: legacyRole }],
        }).success,
      ).toBe(false);
    }

    expect(
      LivingSceneSchema.safeParse({
        ...base,
        steps: [{ op: 'mountVehicle', vehicleId: 'o1' }],
      }).success,
    ).toBe(false);

    expect(
      LivingSceneSchema.safeParse({
        ...base,
        steps: [{ op: 'pointAt', targetId: 'o1', label: 'Look' }],
      }).success,
    ).toBe(false);
  });

  it('allows up to 36 steps and rejects 37 steps', () => {
    const base = {
      version: 1,
      intent: 'explainer',
      title: 'Step Limit',
      objects: [],
      memorySummary: 'Summary',
    };
    const step = { op: 'speak', text: 'Beat' };
    expect(LivingSceneSchema.safeParse({ ...base, steps: Array.from({ length: 36 }, () => step) }).success).toBe(true);
    expect(LivingSceneSchema.safeParse({ ...base, steps: Array.from({ length: 37 }, () => step) }).success).toBe(false);
  });
});
