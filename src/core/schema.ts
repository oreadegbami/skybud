import { z } from 'zod';

/**
 * FROZEN v1.0 CONTRACT — Role 1 owns this file; Role 2 (Stage) & Role 3 (AI/API) build against it.
 *
 * Three unified intents:
 *  - `character`: Wake Up Companion (lifted ink + 10-pt rig + idle breathing/sway)
 *  - `explainer`: YouTube-style visual teaching (notes, math, physics, circuits + optional MNA sim hook)
 *  - `story_scene`: Living doodle / short 3-5 beat animated vignette (friendship, love, vehicles, journal)
 */
export const SceneIntentSchema = z.enum([
  'character',
  'explainer',
  'story_scene',
]);
export type SceneIntent = z.infer<typeof SceneIntentSchema>;

export const VisualActionSchema = z.enum(['replace', 'clear', 'keep']).default('replace');
export type VisualAction = z.infer<typeof VisualActionSchema>;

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
    voiceStyle: z.string().default('warm, honest, witty friend'),
    greeting: z.string().default('Yo! You actually drew me into existence!'),
    traits: z.array(z.string()).default(['curious', 'honest', 'sharp']),
  }),
  createdAt: z.number().default(() => Date.now()),
});
export type CharacterRig = z.infer<typeof CharacterRigSchema>;

export const PageObjectRoleSchema = z.enum([
  'subject',
  'character',
  'diagram_part',
  'circuit_node',
  'equation',
  'prop',
  'heart',
]);
export type PageObjectRole = z.infer<typeof PageObjectRoleSchema>;

export const PageObjectSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(80),
  bbox: BBoxSchema,
  role: PageObjectRoleSchema,
  params: z.record(z.union([z.number(), z.string(), z.boolean()])).optional(),
});
export type PageObject = z.infer<typeof PageObjectSchema>;

export const MotionStyleSchema = z.enum([
  'breathe',
  'bounce',
  'sway',
  'glide',
  'pulse',
  'spin',
  'float',
]);
export type MotionStyle = z.infer<typeof MotionStyleSchema>;

export const MoodThemeSchema = z.enum([
  'default',
  'warm_bloom',
  'soft_rain',
  'neon_lab',
  'twilight',
  'starlight',
]);
export type MoodTheme = z.infer<typeof MoodThemeSchema>;

export const ParticleKindSchema = z.enum([
  'none',
  'hearts',
  'sparks',
  'rain',
  'stars',
  'fireflies',
]);
export type ParticleKind = z.infer<typeof ParticleKindSchema>;

/**
 * Deterministic choreography primitives — Role 2 renders every op reliably at 60 FPS,
 * and Role 3's Gemini director composes scenes strictly from these primitives.
 */
export const ChoreographyStepSchema = z.discriminatedUnion('op', [
  // --- Shared Narrative & Atmosphere ---
  z.object({
    op: z.literal('setMood'),
    theme: MoodThemeSchema,
    particles: ParticleKindSchema.default('none'),
  }),
  z.object({
    op: z.literal('interact'),
    action: z.enum(['tap', 'push', 'sit', 'pull', 'celebrate']),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    targetId: z.string().min(1).optional(),
    durationMs: z.number().finite().min(150).max(6000).default(900),
  }),
  z.object({
    op: z.literal('camera'),
    zoom: z.number().finite().min(0.75).max(2.2).default(1),
    panX: z.number().finite().min(-0.4).max(0.4).default(0),
    panY: z.number().finite().min(-0.4).max(0.4).default(0),
    durationMs: z.number().finite().min(200).max(6000).default(1200),
  }),
  z.object({
    op: z.literal('speak'),
    text: z.string().min(1).max(400),
    caption: z.string().max(140).optional(),
    highlightTargetId: z.string().optional(),
  }),

  // --- Living Doodle & Story Vignette (`story_scene` & `character`) ---
  z.object({
    op: z.literal('animateObject'),
    targetId: z.string().min(1),
    motion: MotionStyleSchema,
    intensity: z.number().finite().min(0.1).max(2).default(1),
    dx: z.number().finite().min(-0.6).max(0.6).optional(),
    dy: z.number().finite().min(-0.6).max(0.6).optional(),
    durationMs: z.number().finite().min(250).max(8000).default(1800),
  }),
  z.object({
    op: z.literal('walkTo'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    durationMs: z.number().finite().min(100).max(10000).default(900),
  }),
  z.object({
    op: z.literal('emote'),
    mood: z.enum(['happy', 'curious', 'hype', 'calm', 'comfort', 'blunt']),
    durationMs: z.number().finite().min(200).max(10000).default(1200),
  }),

  // --- YouTube-Style Explainer (`explainer`: Notes, Math, Diagrams, Circuits) ---
  z.object({
    op: z.literal('spotlight'),
    targetId: z.string().min(1),
    label: z.string().max(120).optional(),
    dimBackdrop: z.number().finite().min(0).max(0.9).default(0.55),
  }),
  z.object({
    op: z.literal('flow'),
    path: z.array(Point2DSchema).min(2).max(12),
    color: z.string().max(24).default('#34d399'),
    label: z.string().max(80).optional(),
    speed: z.number().finite().min(0.2).max(3).default(1),
  }),
  z.object({
    op: z.literal('mathStep'),
    label: z.string().max(48).optional(),
    expression: z.string().min(1).max(140),
    strike: z.string().max(48).optional(),
    highlight: z.string().max(48).optional(),
    note: z.string().max(130).optional(),
    isFinal: z.boolean().optional(),
    // Optional morph fields per v1.1 contract
    morphFrom: z.string().max(140).optional(),
    morphTo: z.string().max(140).optional(),
    focusX: z.number().finite().min(0).max(1).optional(),
  }),
  z.object({
    op: z.literal('drawCallout'),
    targetId: z.string().min(1),
    text: z.string().min(1).max(160),
    color: z.string().max(24).default('#38bdf8'),
  }),
  z.object({
    op: z.literal('pulseCircuit'),
    active: z.boolean(),
    voltage: z.number().finite().min(0.5).max(48).default(9),
    resistance: z.number().finite().min(0.2).max(100).default(2.5),
    inductance: z.number().finite().min(0.05).max(5).default(0.65),
    capacitance: z.number().finite().min(0.1).max(10).default(1.2),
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
export type SceneControl = z.infer<typeof SceneControlSchema>;

export const LivingSceneSchema = z.object({
  version: z.literal(1).default(1),
  intent: SceneIntentSchema,
  visualAction: VisualActionSchema.optional(),
  title: z.string().min(1).max(80),
  objects: z.array(PageObjectSchema).max(32),
  steps: z.array(ChoreographyStepSchema).min(1).max(36),
  controls: z.array(SceneControlSchema).max(6).optional(),
  /** Optional deterministic simulation hook (e.g. 'rlc_mna' attaches src/sim/circuitMna.ts) */
  simulation: z.enum(['none', 'rlc_mna']).default('none').optional(),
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

/**
 * Pure anti-sticky resolver: determines whether the stage keeps, replaces, or clears its scene.
 */
export function resolveNextScene(
  current: LivingScene | null,
  incoming: LivingScene | null | undefined,
  action: VisualAction = incoming ? 'replace' : 'clear',
): LivingScene | null {
  if (action === 'keep') return current ?? incoming ?? null;
  if (action === 'clear') return null;
  return incoming ?? null;
}

export function fallbackLivingScene(intent: SceneIntent = 'explainer', title = 'Living Notebook Page'): LivingScene {
  if (intent === 'story_scene') {
    return {
      version: 1,
      intent: 'story_scene',
      visualAction: 'replace',
      title,
      objects: [{ id: 'sketch_main', label: 'Your Drawing', bbox: [0.18, 0.18, 0.64, 0.64], role: 'subject' }],
      steps: [
        { op: 'setMood', theme: 'warm_bloom', particles: 'stars' },
        { op: 'animateObject', targetId: 'sketch_main', motion: 'breathe', intensity: 1, durationMs: 2200 },
        { op: 'speak', text: 'Your sketch is live on the stage. Tell me what story you want to play out next.', highlightTargetId: 'sketch_main' },
      ],
      simulation: 'none',
      memorySummary: `Animated a notebook sketch titled "${title}".`,
    };
  }
  return {
    version: 1,
    intent,
    visualAction: 'replace',
    title,
    objects: [{ id: 'main_sketch', label: 'Your Sketch', bbox: [0.15, 0.15, 0.7, 0.65], role: 'diagram_part' }],
    steps: [
      { op: 'spotlight', targetId: 'main_sketch', label: 'Lifted off your notebook', dimBackdrop: 0.45 },
      { op: 'speak', text: 'I lifted your ink off the page. Ask me to break down any part step-by-step.', highlightTargetId: 'main_sketch' },
    ],
    simulation: 'none',
    memorySummary: `Scanned a notebook page titled "${title}".`,
  };
}

/**
 * Guaranteed-safe parser for AI or stored LivingScene payloads.
 * Never throws — degrades malformed objects cleanly to a valid LivingScene.
 */
export function parseLivingScene(
  raw: unknown,
  fallbackIntent: SceneIntent = 'explainer',
): { scene: LivingScene; usedFallback: boolean } {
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
      voiceStyle: 'warm, sharp, honest friend',
      greeting: `Hey! I'm ${name} — fresh off your lined paper. Show me what we're working on today.`,
      traits: ['curious', 'honest', 'playful'],
    },
    createdAt: Date.now(),
  };
}
