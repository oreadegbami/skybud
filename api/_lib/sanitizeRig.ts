import {
  CharacterRigSchema,
  clamp01,
  defaultStickmanRig,
  type CharacterRig,
} from '../../src/core/schema.js';

const JOINT_KEYS = [
  'head',
  'neck',
  'hip',
  'leftShoulder',
  'leftHand',
  'rightShoulder',
  'rightHand',
  'leftFoot',
  'rightFoot',
] as const;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Clamps all character rig joint coordinates to `[0, 1]`, validates against
 * `CharacterRigSchema`, and falls back cleanly to `defaultStickmanRig()` when
 * the model response has missing joints or malformed structure.
 */
export function sanitizeCharacterRig(
  raw: unknown,
  charName: string,
): { rig: Omit<CharacterRig, 'id' | 'textureDataUrl'>; usedFallback: boolean } {
  const safeName = charName.trim().slice(0, 32) || 'Sky';

  if (isRecord(raw)) {
    const candidate: Record<string, unknown> = {
      ...raw,
      id: 'rig_ai',
      name: safeName,
      textureDataUrl: '',
    };

    if (isRecord(raw.joints)) {
      const clampedJoints: Record<string, unknown> = {};
      for (const key of JOINT_KEYS) {
        const pt = raw.joints[key];
        if (
          Array.isArray(pt) &&
          pt.length === 2 &&
          typeof pt[0] === 'number' &&
          typeof pt[1] === 'number' &&
          Number.isFinite(pt[0]) &&
          Number.isFinite(pt[1])
        ) {
          clampedJoints[key] = [clamp01(pt[0]), clamp01(pt[1])];
        }
      }
      candidate.joints = clampedJoints;
    }

    const parsed = CharacterRigSchema.safeParse(candidate);
    if (parsed.success) {
      const { id: _id, textureDataUrl: _tex, ...rig } = parsed.data;
      return { rig, usedFallback: false };
    }
  }

  const { id: _id, textureDataUrl: _tex, ...fallbackRig } = defaultStickmanRig('', safeName);
  return { rig: fallbackRig, usedFallback: true };
}
