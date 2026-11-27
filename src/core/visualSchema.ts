import { z } from 'zod';

export const VisualKindSchema = z.enum([
  'motion_scene',
  'math_board',
  'circuit_lab',
  'story_board',
  'mood_ambient',
]);
export type VisualKind = z.infer<typeof VisualKindSchema>;

export const CompanionMoodSchema = z.enum([
  'confident',
  'curious',
  'amused',
  'skeptical',
  'hype',
  'calm',
  'blunt',
  'comfort',
]);
export type CompanionMood = z.infer<typeof CompanionMoodSchema>;

export const MathStepSchema = z.object({
  label: z.string().max(48).optional(),
  expression: z.string().min(1).max(140),
  strike: z.string().max(48).optional(),
  highlight: z.string().max(48).optional(),
  note: z.string().max(130).optional(),
  isFinal: z.boolean().optional(),
});
export type MathStep = z.infer<typeof MathStepSchema>;

/**
 * Declarative Vector Motion Layer (Manim / editorial-grade Canvas/SVG animation).
 * Coordinates live in a clean normalized 480x260 viewBox so Gemini can draw ANYTHING
 * (custom cars, rockets, graphs, free-body diagrams, characters, hearts, waves, architecture)
 * with smooth draw-on paths, soft fills, and motion keyframes — zero raw code or eval().
 */
export const MotionAnimSchema = z.object({
  drawOn: z.boolean().optional(),
  bobY: z.number().finite().min(-40).max(40).optional(),
  driftX: z.number().finite().min(-240).max(240).optional(),
  spinDeg: z.number().finite().min(-720).max(720).optional(),
  pulseScale: z.number().finite().min(0).max(0.4).optional(),
  delayMs: z.number().finite().min(0).max(8000).default(0),
  durationMs: z.number().finite().min(200).max(8000).default(1600),
  loop: z.boolean().default(true),
});
export type MotionAnim = z.infer<typeof MotionAnimSchema>;

export const MotionElementSchema = z.object({
  id: z.string().min(1).max(40).optional(),
  kind: z.enum(['path', 'circle', 'ellipse', 'rect', 'line', 'text']),
  // Coordinates in 480x260 stage space
  d: z.string().max(900).optional(), // SVG path data for kind === 'path'
  x: z.number().finite().min(-100).max(600).optional(),
  y: z.number().finite().min(-100).max(400).optional(),
  w: z.number().finite().min(0).max(600).optional(),
  h: z.number().finite().min(0).max(400).optional(),
  r: z.number().finite().min(0).max(300).optional(),
  rx: z.number().finite().min(0).max(300).optional(),
  ry: z.number().finite().min(0).max(300).optional(),
  x2: z.number().finite().min(-100).max(600).optional(),
  y2: z.number().finite().min(-100).max(400).optional(),
  text: z.string().max(80).optional(),
  fontSize: z.number().finite().min(9).max(42).optional(),
  fill: z.string().max(32).optional(),
  stroke: z.string().max(32).optional(),
  strokeWidth: z.number().finite().min(0).max(16).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  glow: z.boolean().optional(),
  pivotX: z.number().finite().min(-100).max(600).optional(),
  pivotY: z.number().finite().min(-100).max(400).optional(),
  anim: MotionAnimSchema.optional(),
});
export type MotionElement = z.infer<typeof MotionElementSchema>;

export const MotionSceneSchema = z.object({
  palette: z.enum(['obsidian', 'midnight', 'emerald', 'amber', 'rose', 'cobalt']).default('obsidian'),
  particles: z.enum(['none', 'sparks', 'rain', 'stars', 'dust', 'speedlines']).default('none'),
  caption: z.string().max(140).optional(),
  elements: z.array(MotionElementSchema).min(1).max(42),
});
export type MotionScene = z.infer<typeof MotionSceneSchema>;

export const CircuitLabVisualSchema = z.object({
  voltage: z.number().finite().min(1).max(48).default(9),
  resistance: z.number().finite().min(0.2).max(50).default(2.5),
  inductance: z.number().finite().min(0.05).max(5).default(0.65),
  capacitance: z.number().finite().min(0.1).max(10).default(1.2),
  highlightNode: z.enum(['battery', 'resistor', 'inductor', 'capacitor', 'none']).default('none'),
  caption: z.string().max(140).optional(),
});
export type CircuitLabVisual = z.infer<typeof CircuitLabVisualSchema>;

export const StoryBeatSchema = z.object({
  sceneLabel: z.string().min(1).max(48),
  narration: z.string().min(1).max(180),
  setting: z.enum(['city', 'forest', 'mountains', 'ocean', 'space', 'room']).default('city'),
  sky: z.enum(['night', 'twilight', 'dawn', 'day', 'storm']).default('night'),
  weather: z.enum(['none', 'rain', 'sparks', 'stars', 'embers']).default('stars'),
  subjectRole: z.enum(['traveler', 'vehicle', 'spark', 'creature', 'none']).default('traveler'),
  subjectMotion: z.enum(['walk', 'drive', 'float', 'pulse', 'idle']).default('walk'),
  accent: z.string().max(24).default('#60a5fa'),
});
export type StoryBeat = z.infer<typeof StoryBeatSchema>;

export const StoryBoardVisualSchema = z.object({
  beats: z.array(StoryBeatSchema).min(1).max(6),
  caption: z.string().max(140).optional(),
});
export type StoryBoardVisual = z.infer<typeof StoryBoardVisualSchema>;

export const MoodAmbientSchema = z.object({
  theme: z.enum(['calm', 'warm', 'storm', 'electric']).default('calm'),
  headline: z.string().max(80).optional(),
  caption: z.string().max(140).optional(),
});

export const VisualStagePayloadSchema = z.object({
  kind: VisualKindSchema,
  title: z.string().min(1).max(80),
  mood: CompanionMoodSchema.default('confident'),
  motionScene: MotionSceneSchema.optional(),
  mathSteps: z.array(MathStepSchema).min(1).max(12).optional(),
  circuit: CircuitLabVisualSchema.optional(),
  story: StoryBoardVisualSchema.optional(),
  ambient: MoodAmbientSchema.optional(),
});
export type VisualStagePayload = z.infer<typeof VisualStagePayloadSchema>;

/**
 * Explicit visualAction prevents the "sticky car" bug:
 * - 'replace': show the newly returned `visual` on top
 * - 'clear': collapse/clear any stale animation (pure text conversation)
 * - 'keep': ONLY when user explicitly asked to tweak/continue the current visual
 */
export const VisualActionSchema = z.enum(['replace', 'clear', 'keep']).default('clear');
export type VisualAction = z.infer<typeof VisualActionSchema>;

export const ChatTurnResponseSchema = z.object({
  reply: z.string().min(1).max(1800),
  feeling: z.string().min(1).max(60).default('locked in'),
  mood: CompanionMoodSchema.default('confident'),
  visualAction: VisualActionSchema.optional(),
  visual: VisualStagePayloadSchema.nullable().optional(),
  notebookTitle: z.string().max(60).optional(),
  memorySummary: z.string().max(240).optional(),
  modelUsed: z.string().max(64).optional(),
});
export type ChatTurnResponse = z.infer<typeof ChatTurnResponseSchema>;

export function parseVisualPayload(raw: unknown): VisualStagePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = VisualStagePayloadSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function fallbackAmbientVisual(title = 'Living Notebook', caption?: string): VisualStagePayload {
  return {
    kind: 'mood_ambient',
    title,
    mood: 'calm',
    ambient: { theme: 'calm', headline: title, caption },
  };
}
