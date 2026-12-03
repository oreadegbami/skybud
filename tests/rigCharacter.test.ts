import { describe, it, expect } from 'vitest';
import { CharacterRigSchema } from '../src/core/schema';
import { ALLOWED_VOICE_NAMES, BUILTIN_PERSONAS } from '../src/core/personas';
import { sanitizeCharacterRig } from '../api/_lib/sanitizeRig';

describe('sanitizeCharacterRig (F2)', () => {
  it('clamps out-of-range joint coordinates to [0, 1] and validates cleanly', () => {
    const raw = {
      rigType: 'biped_10pt',
      joints: {
        head: [-0.2, 1.5],
        neck: [0.5, 0.28],
        hip: [0.5, 0.62],
        leftShoulder: [0.38, 0.34],
        leftHand: [-0.1, 0.48],
        rightShoulder: [0.62, 0.34],
        rightHand: [1.3, 0.48],
        leftFoot: [0.36, 1.15],
        rightFoot: [0.64, 0.92],
      },
      personality: {
        voiceStyle: 'sharp friend',
        greeting: 'Hey!',
        traits: ['curious'],
      },
    };
    const { rig, usedFallback } = sanitizeCharacterRig(raw, 'Sky');
    expect(usedFallback).toBe(false);
    expect(rig.joints?.head).toEqual([0, 1]);
    expect(rig.joints?.leftHand).toEqual([0, 0.48]);
    expect(rig.joints?.rightHand).toEqual([1, 0.48]);
    expect(rig.joints?.leftFoot).toEqual([0.36, 1]);
    expect(CharacterRigSchema.safeParse({ ...rig, id: 'r1', textureDataUrl: '' }).success).toBe(true);
  });

  it('falls back to defaultStickmanRig when joints are missing or non-numeric', () => {
    const missingJoints = {
      rigType: 'biped_10pt',
      joints: { head: [0.5, 0.2] },
      personality: { voiceStyle: 'warm', greeting: 'Hi', traits: [] },
    };
    const res1 = sanitizeCharacterRig(missingJoints, 'Luna');
    expect(res1.usedFallback).toBe(true);
    expect(res1.rig.name).toBe('Luna');
    expect(res1.rig.joints).toBeDefined();
    expect(CharacterRigSchema.safeParse({ ...res1.rig, id: 'r2', textureDataUrl: '' }).success).toBe(true);

    const nanJoints = {
      rigType: 'biped_10pt',
      joints: {
        head: [Number.NaN, 0.2],
        neck: [0.5, 0.3],
        hip: [0.5, 0.6],
        leftShoulder: [0.4, 0.35],
        leftHand: [0.2, 0.5],
        rightShoulder: [0.6, 0.35],
        rightHand: [0.8, 0.5],
        leftFoot: [0.35, 0.9],
        rightFoot: [0.65, 0.9],
      },
      personality: { voiceStyle: 'warm', greeting: 'Hi', traits: [] },
    };
    const res2 = sanitizeCharacterRig(nanJoints, 'Sky');
    expect(res2.usedFallback).toBe(true);
  });

  it('falls back to defaultStickmanRig on malformed root payloads', () => {
    for (const bad of [null, undefined, 'broken', 123, []]) {
      const { rig, usedFallback } = sanitizeCharacterRig(bad, 'Nova');
      expect(usedFallback).toBe(true);
      expect(rig.name).toBe('Nova');
      expect(CharacterRigSchema.safeParse({ ...rig, id: 'r3', textureDataUrl: '' }).success).toBe(true);
    }
  });
});

describe('Persona voice whitelist & distinct voices (E2/F1)', () => {
  it('exposes multiple distinct whitelisted voices across BUILTIN_PERSONAS and rejects unknown voices', () => {
    const sky = BUILTIN_PERSONAS.find((p) => p.id === 'sky');
    const gojo = BUILTIN_PERSONAS.find((p) => p.id === 'gojo');
    const charlotte = BUILTIN_PERSONAS.find((p) => p.id === 'charlotte');
    expect(sky?.voiceName).toBe('Puck');
    expect(gojo?.voiceName).toBe('Fenrir');
    expect(charlotte?.voiceName).toBe('Kore');
    expect(new Set([sky?.voiceName, gojo?.voiceName, charlotte?.voiceName]).size).toBe(3);

    for (const p of BUILTIN_PERSONAS) {
      expect(ALLOWED_VOICE_NAMES.has(p.voiceName)).toBe(true);
    }
    expect(ALLOWED_VOICE_NAMES.has('InvalidVoiceName')).toBe(false);
  });
});
