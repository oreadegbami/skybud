import { z } from 'zod';

export const SceneIntentSchema = z.enum([
  'character',
  'study_note',
  'circuit',
  'toybox',
  'journal_card',
]);
export type SceneIntent = z.infer<typeof SceneIntentSchema>;

export const Point2DSchema = z.tuple([
  z.number().finite().min(0).max(1),
  z.number().finite().min(0).max(1),
]);
export type Point2D = z.infer<typeof Point2DSchema>;

export const BBoxSchema = z.tuple([
  z.number().finite().min(0).max(1),
  z.number().finite().min(0).max(1),
  z.number().finite().min(0.01).max(1),
  z.number().finite().min(0.01).max(1),
]);
export type BBox = z.infer<typeof BBoxSchema>;

export const CharacterJointsSchema = z.object({
  head: Point2DSchema,
  neck: Point2DSchema,
  hip: Point2DSchema,
  leftShoulder: Point2DSchema,
  leftHand: Point2DSchema,
  rightShoulder: Point2DSchema,
  rightHand: Point2DSchema,
  leftFoot: Point2DSchema,
  rightFoot: Point2DSchema,
});

export const CharacterRigSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(32),
  textureDataUrl: z.string().default(''),
  rigType: z.enum(['biped_10pt', 'squash_blob']).default('biped_10pt'),
  joints: CharacterJointsSchema.optional(),
  personality: z.object({
    voiceStyle: z.string().default('warm, witty, supportive friend'),
    greeting: z.string().default('Yo! You actually drew me into existence!'),
    traits: z.array(z.string()).default(['curious', 'loyal', 'sharp']),
  }),
  createdAt: z.number().default(() => Date.now()),
});
export type CharacterRig = z.infer<typeof CharacterRigSchema>;

export const PageObjectRoleSchema = z.enum([
  'solid',
  'vehicle',
  'wheel',
  'projectile_launcher',
  'ragdoll',
  'circuit_node',
  'heart',
  'annotation_target',
]);

export const PageObjectSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  bbox: BBoxSchema,
  role: PageObjectRoleSchema,
  params: z.record(z.union([z.number(), z.string(), z.boolean()])).optional(),
});
export type PageObject = z.infer<typeof PageObjectSchema>;

export const ChoreographyStepSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('walkTo'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    durationMs: z.number().finite().min(100).max(10000).default(900),
  }),
  z.object({
    op: z.literal('pointAt'),
    targetId: z.string().min(1),
    label: z.string().max(120).optional(),
  }),
  z.object({
    op: z.literal('emote'),
    mood: z.enum(['happy', 'curious', 'hype', 'calm', 'comfort']),
    durationMs: z.number().finite().min(200).max(10000).default(1200),
  }),
  z.object({
    op: z.literal('speak'),
    text: z.string().min(1).max(400),
    highlightTargetId: z.string().optional(),
  }),
  z.object({
    op: z.literal('drawCallout'),
    targetId: z.string().min(1),
    text: z.string().min(1).max(160),
    color: z.string().default('#08F7FE'),
  }),
  z.object({
    op: z.literal('pulseCircuit'),
    active: z.boolean(),
    voltage: z.number().finite().min(0.5).max(48).default(9),
    resistance: z.number().finite().min(0.2).max(100).default(2.5),
  }),
  z.object({
    op: z.literal('mountVehicle'),
    vehicleId: z.string().min(1),
  }),
  z.object({
    op: z.literal('setMood'),
    theme: z.enum(['default', 'warm_bloom', 'soft_rain', 'neon_lab']),
    particles: z.enum(['hearts', 'sparks', 'rain', 'stars']).optional(),
  }),
]);
export type ChoreographyStep = z.infer<typeof ChoreographyStepSchema>;

export const SceneControlSchema = z.object({
  id: z.string().min(1).max(32),
  label: z.string().min(1).max(40),
  min: z.number().finite(),
  max: z.number().finite(),
  value: z.number().finite(),
  unit: z.string().max(12),
});

export const LivingSceneSchema = z.object({
  version: z.literal(1).default(1),
  intent: SceneIntentSchema,
  title: z.string().min(1).max(80),
  objects: z.array(PageObjectSchema).max(32),
  steps: z.array(ChoreographyStepSchema).min(1).max(30),
  controls: z.array(SceneControlSchema).max(6).optional(),
  memorySummary: z.string().min(1).max(280),
});
export type LivingScene = z.infer<typeof LivingSceneSchema>;

export interface InkCutout {
  width: number;
  height: number;
  tiltDeg: number;
  inkPixels: number;
  rgbaDataUrl: string;
  neonDataUrl: string;
  uploadJpegDataUrl: string;
  uploadBytes: number;
  detectedCircles: Array<{ cx: number; cy: number; r: number }>;
}

export interface NotebookPage {
  id: string;
  title: string;
  intent: SceneIntent;
  rawPhotoDataUrl: string;
  cutoutDataUrl: string;
  scene: LivingScene;
  createdAt: number;
}

export interface MemoryEntry {
  id?: number;
  pageId: string;
  summary: string;
  mood: string;
  createdAt: number;
}

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0.5;
  return Math.max(0, Math.min(1, v));
}

export function fallbackLivingScene(intent: SceneIntent = 'study_note', title = 'Living Notebook Page'): LivingScene {
  return {
    version: 1,
    intent,
    title,
    objects: [
      { id: 'main_sketch', label: 'Your Sketch', bbox: [0.15, 0.15, 0.7, 0.65], role: 'annotation_target' },
    ],
    steps: [
      { op: 'emote', mood: 'curious', durationMs: 900 },
      { op: 'walkTo', x: 0.25, y: 0.78, durationMs: 800 },
      { op: 'pointAt', targetId: 'main_sketch', label: 'Lifted straight off your notebook!' },
      { op: 'speak', text: 'I pulled your ink off the page! Tap any mode or ask me to explain what you drew.', highlightTargetId: 'main_sketch' },
    ],
    memorySummary: `Scanned a notebook sketch titled "${title}".`,
  };
}

/**
 * Guaranteed-safe parser for AI or stored LivingScene payloads.
 * Never throws — degrades malformed objects cleanly to a valid LivingScene.
 */
export function parseLivingScene(raw: unknown, fallbackIntent: SceneIntent = 'study_note'): { scene: LivingScene; usedFallback: boolean } {
  const parsed = LivingSceneSchema.safeParse(raw);
  if (parsed.success) {
    return { scene: parsed.data, usedFallback: false };
  }
  return { scene: fallbackLivingScene(fallbackIntent), usedFallback: true };
}

export function defaultStickmanRig(textureDataUrl = '', name = 'Sky'): CharacterRig {
  return {
    id: `rig_${Date.now().toString(36)}`,
    name,
    textureDataUrl,
    rigType: 'biped_10pt',
    joints: {
      head: [0.5, 0.16],
      neck: [0.5, 0.28],
      hip: [0.5, 0.62],
      leftShoulder: [0.38, 0.34],
      leftHand: [0.22, 0.48],
      rightShoulder: [0.62, 0.34],
      rightHand: [0.78, 0.48],
      leftFoot: [0.36, 0.92],
      rightFoot: [0.64, 0.92],
    },
    personality: {
      voiceStyle: 'warm, sharp, supportive friend',
      greeting: `Hey! I'm ${name} — fresh off your lined paper. Show me what we're working on today.`,
      traits: ['curious', 'encouraging', 'playful'],
    },
    createdAt: Date.now(),
  };
}
