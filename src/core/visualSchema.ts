import { z } from 'zod';

export const VisualKindSchema = z.enum([
  'math_board',
  'vector_vehicle',
  'circuit_lab',
  'diagram_sketch',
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
  expression: z.string().min(1).max(120),
  strike: z.string().max(48).optional(),
  highlight: z.string().max(48).optional(),
  note: z.string().max(110).optional(),
  isFinal: z.boolean().optional(),
});
export type MathStep = z.infer<typeof MathStepSchema>;

export const VectorVehicleSchema = z.object({
  style: z.enum(['sedan', 'truck', 'sports', 'offroad']).default('sedan'),
  color: z.string().max(24).default('#38bdf8'),
  terrain: z.enum(['flat', 'hills', 'ramp', 'city']).default('hills'),
  speed: z.enum(['slow', 'cruise', 'fast', 'stunt']).default('cruise'),
  label: z.string().max(48).optional(),
  caption: z.string().max(120).optional(),
});
export type VectorVehicle = z.infer<typeof VectorVehicleSchema>;

export const CircuitLabVisualSchema = z.object({
  voltage: z.number().finite().min(1).max(48).default(9),
  resistance: z.number().finite().min(0.2).max(50).default(2.5),
  inductance: z.number().finite().min(0.05).max(5).default(0.65),
  capacitance: z.number().finite().min(0.1).max(10).default(1.2),
  highlightNode: z.enum(['battery', 'resistor', 'inductor', 'capacitor', 'none']).default('none'),
  caption: z.string().max(140).optional(),
});
export type CircuitLabVisual = z.infer<typeof CircuitLabVisualSchema>;

export const DiagramShapeSchema = z.object({
  type: z.enum(['box', 'circle', 'arrow', 'label']),
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
  w: z.number().finite().min(0.02).max(1).optional(),
  h: z.number().finite().min(0.02).max(1).optional(),
  tx: z.number().finite().min(0).max(1).optional(),
  ty: z.number().finite().min(0).max(1).optional(),
  text: z.string().max(64).optional(),
  color: z.string().max(24).optional(),
});
export type DiagramShape = z.infer<typeof DiagramShapeSchema>;

export const DiagramSketchSchema = z.object({
  shapes: z.array(DiagramShapeSchema).min(1).max(20),
  caption: z.string().max(140).optional(),
});

export const MoodAmbientSchema = z.object({
  theme: z.enum(['calm', 'warm', 'storm', 'electric']).default('calm'),
  headline: z.string().max(80).optional(),
  caption: z.string().max(140).optional(),
});


export const StoryBeatSchema = z.object({
  sceneLabel: z.string().min(1).max(40),
  narration: z.string().min(1).max(160),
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

export const VisualStagePayloadSchema = z.object({
  kind: VisualKindSchema,
  title: z.string().min(1).max(80),
  mood: CompanionMoodSchema.default('confident'),
  mathSteps: z.array(MathStepSchema).min(1).max(10).optional(),
  vehicle: VectorVehicleSchema.optional(),
  circuit: CircuitLabVisualSchema.optional(),
  diagram: DiagramSketchSchema.optional(),
  story: StoryBoardVisualSchema.optional(),
  ambient: MoodAmbientSchema.optional(),
});
export type VisualStagePayload = z.infer<typeof VisualStagePayloadSchema>;

export const ChatTurnResponseSchema = z.object({
  reply: z.string().min(1).max(1200),
  feeling: z.string().min(1).max(80).default('locked in'),
  mood: CompanionMoodSchema.default('confident'),
  visual: VisualStagePayloadSchema.nullable().optional(),
  notebookTitle: z.string().max(60).optional(),
  memorySummary: z.string().max(240).optional(),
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
