import { z } from 'zod';

/**
 * Three credit-tiered animation modes:
 *  - `plus`  (1 credit)  : Clean Whiteboard — crisp self-drawing diagrams, curves,
 *                          step-by-step math morphs, spotlights, and flow arrows.
 *  - `pro`   (3 credits) : Narrator Cutaway (TrustMeBro style) — 2D expressive puppet
 *                          with lip-sync, eye-tracking, glowing masks, pulse arcs,
 *                          and rapid visual cutaways synced to spoken beats.
 *  - `ultra` (7 credits) : Physics Story + Live Sim (Alan Becker style) — 2-bone IK
 *                          stickman physically grabbing/swinging/pushing individual
 *                          equation tokens on a floor-lit void + side-by-side 60 FPS
 *                          interactive simulation.
 */
export const AnimationModeSchema = z.enum(['plus', 'pro', 'ultra']);
export type AnimationMode = z.infer<typeof AnimationModeSchema>;

export interface AnimationTierSpec {
  mode: AnimationMode;
  label: string;
  subtitle: string;
  creditCost: number;
  maxBeats: number;
  supportsPuppet: boolean;
  supportsCutawayOverlays: boolean;
  supportsTokenPhysics: boolean;
  supportsIkStickman: boolean;
  supportsLiveSim: boolean;
}

export const ANIMATION_TIERS: Record<AnimationMode, AnimationTierSpec> = {
  plus: {
    mode: 'plus',
    label: 'Plus',
    subtitle: 'Clean Whiteboard',
    creditCost: 1,
    maxBeats: 14,
    supportsPuppet: false,
    supportsCutawayOverlays: false,
    supportsTokenPhysics: false,
    supportsIkStickman: false,
    supportsLiveSim: false,
  },
  pro: {
    mode: 'pro',
    label: 'Pro',
    subtitle: 'Narrator Cutaway',
    creditCost: 3,
    maxBeats: 24,
    supportsPuppet: true,
    supportsCutawayOverlays: true,
    supportsTokenPhysics: false,
    supportsIkStickman: false,
    supportsLiveSim: false,
  },
  ultra: {
    mode: 'ultra',
    label: 'Ultra',
    subtitle: 'Physics Story + Live Sim',
    creditCost: 7,
    maxBeats: 36,
    supportsPuppet: true,
    supportsCutawayOverlays: true,
    supportsTokenPhysics: true,
    supportsIkStickman: true,
    supportsLiveSim: true,
  },
};

export type TierFeature =
  | 'puppet'
  | 'cutaway_overlays'
  | 'token_physics'
  | 'ik_stickman'
  | 'live_sim';

export function isFeatureEnabledForMode(mode: AnimationMode, feature: TierFeature): boolean {
  const tier = ANIMATION_TIERS[mode];
  switch (feature) {
    case 'puppet':
      return tier.supportsPuppet;
    case 'cutaway_overlays':
      return tier.supportsCutawayOverlays;
    case 'token_physics':
      return tier.supportsTokenPhysics;
    case 'ik_stickman':
      return tier.supportsIkStickman;
    case 'live_sim':
      return tier.supportsLiveSim;
  }
}

export const NormPointSchema = z.tuple([
  z.number().finite().min(0).max(1),
  z.number().finite().min(0).max(1),
]);
export type NormPoint = z.infer<typeof NormPointSchema>;

export const NormBoxSchema = z.tuple([
  z.number().finite().min(0).max(1),
  z.number().finite().min(0).max(1),
  z.number().finite().min(0.01).max(1),
  z.number().finite().min(0.01).max(1),
]);
export type NormBox = z.infer<typeof NormBoxSchema>;

export const CameraKeyframeSchema = z.object({
  zoom: z.number().finite().min(0.55).max(2.4).default(1),
  panX: z.number().finite().min(-0.5).max(0.5).default(0),
  panY: z.number().finite().min(-0.5).max(0.5).default(0),
  shake: z.number().finite().min(0).max(1).default(0),
  autoFrame: z.boolean().default(false),
});
export type CameraKeyframe = z.infer<typeof CameraKeyframeSchema>;

/**
 * Individual physical symbol/term for Token Physics (`ultra` mode).
 */
export const TokenKindSchema = z.enum(['number', 'variable', 'operator', 'equals', 'function', 'group']);
export type TokenKind = z.infer<typeof TokenKindSchema>;

export const TokenSpecSchema = z.object({
  id: z.string().min(1).max(40),
  text: z.string().min(1).max(32),
  kind: TokenKindSchema.default('number'),
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
  color: z.string().max(24).default('#f7f5ee'),
  scale: z.number().finite().min(0.5).max(2).default(1),
});
export type TokenSpec = z.infer<typeof TokenSpecSchema>;

/**
 * Pro/Ultra 2D Narrator Puppet Cue (TrustMeBro-style corner/scene host).
 */
export const PuppetCueSchema = z.object({
  visible: z.boolean().default(true),
  anchor: z.enum(['bottom_left', 'bottom_right', 'center_stage']).default('bottom_left'),
  expression: z.enum(['neutral', 'curious', 'shocked', 'smug', 'deadpan', 'hype']).default('neutral'),
  gesture: z.enum(['idle', 'point', 'shrug', 'facepalm', 'magnify']).default('idle'),
  lookAt: NormPointSchema.optional(),
});
export type PuppetCue = z.infer<typeof PuppetCueSchema>;

/**
 * Pro/Ultra Cutaway Overlay Cue (glowing masks, signal arcs, scan reticles).
 */
export const OverlayCueSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('glow_zone'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    radius: z.number().finite().min(0.02).max(0.45).default(0.08),
    color: z.string().max(24).default('#ef4444'),
    pulse: z.boolean().default(true),
  }),
  z.object({
    kind: z.literal('vibration_arcs'),
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
    color: z.string().max(24).default('#4ade80'),
    intensity: z.number().finite().min(0.2).max(2).default(1),
  }),
  z.object({
    kind: z.literal('scan_reticle'),
    box: NormBoxSchema,
    label: z.string().max(48).optional(),
    color: z.string().max(24).default('#ef4444'),
  }),
]);
export type OverlayCue = z.infer<typeof OverlayCueSchema>;

export const WhiteboardElementSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('axes'),
    xLabel: z.string().max(24).default('x'),
    yLabel: z.string().max(24).default('y'),
    origin: NormPointSchema.default([0.16, 0.78]),
    width: z.number().finite().min(0.2).max(0.85).default(0.68),
    height: z.number().finite().min(0.2).max(0.75).default(0.54),
  }),
  z.object({
    kind: z.literal('curve'),
    points: z.array(NormPointSchema).min(2).max(48),
    color: z.string().max(24).default('#60a5fa'),
    label: z.string().max(48).optional(),
    fillUnder: z.boolean().optional(),
    dashed: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('node'),
    id: z.string().min(1).max(40).optional(),
    x: z.number().finite().min(0.05).max(0.95),
    y: z.number().finite().min(0.08).max(0.92),
    w: z.number().finite().min(0.06).max(0.45).default(0.18),
    h: z.number().finite().min(0.05).max(0.35).default(0.1),
    shape: z.enum(['box', 'circle', 'pill']).default('box'),
    label: z.string().min(1).max(60),
    color: z.string().max(24).default('#d97757'),
  }),
  z.object({
    kind: z.literal('arrow'),
    from: NormPointSchema,
    to: NormPointSchema,
    label: z.string().max(40).optional(),
    color: z.string().max(24).default('#e5e2d9'),
  }),
]);
export type WhiteboardElement = z.infer<typeof WhiteboardElementSchema>;

export const TokenActorActionSchema = z.enum([
  'walk',
  'grab',
  'swing',
  'kick',
  'push',
  'split',
  'celebrate',
]);
export type TokenActorAction = z.infer<typeof TokenActorActionSchema>;

export const BeatActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('whiteboard'),
    clearPrevious: z.boolean().default(false),
    elements: z.array(WhiteboardElementSchema).min(1).max(20),
  }),
  z.object({
    type: z.literal('equation_step'),
    label: z.string().max(48).optional(),
    expression: z.string().min(1).max(140),
    morphFrom: z.string().max(140).optional(),
    morphTo: z.string().max(140).optional(),
    note: z.string().max(140).optional(),
    isFinal: z.boolean().default(false),
  }),
  z.object({
    type: z.literal('puppet_beat'),
    puppet: PuppetCueSchema,
    overlays: z.array(OverlayCueSchema).max(6).default([]),
  }),
  z.object({
    type: z.literal('token_physics'),
    actorAction: TokenActorActionSchema,
    targetTokenId: z.string().min(1).max(40).optional(),
    toX: z.number().finite().min(0).max(1).optional(),
    toY: z.number().finite().min(0).max(1).optional(),
    spawnTokens: z.array(TokenSpecSchema).max(12).optional(),
    removeTokenIds: z.array(z.string().min(1).max(40)).max(12).optional(),
    replaceText: z.string().min(1).max(32).optional(),
    arcHeight: z.number().finite().min(0).max(0.45).optional(),
    spinDeg: z.number().finite().min(-720).max(720).optional(),
    reflowOnFloor: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('camera_move'),
    camera: CameraKeyframeSchema,
  }),
]);
export type BeatAction = z.infer<typeof BeatActionSchema>;

export const TimelineBeatSchema = z.object({
  id: z.string().min(1).max(48),
  startMs: z.number().finite().min(0),
  durationMs: z.number().finite().min(200).max(12_000),
  action: BeatActionSchema,
  camera: CameraKeyframeSchema.optional(),
  speechText: z.string().max(400).optional(),
  caption: z.string().max(140).optional(),
});
export type TimelineBeat = z.infer<typeof TimelineBeatSchema>;

export const SimPresetIdSchema = z.enum([
  'none',
  'calculus_tangent',
  'cell_atp_cycle',
  'rlc_oscillator',
  'wave_interference',
]);
export type SimPresetId = z.infer<typeof SimPresetIdSchema>;

export const LiveSimConfigSchema = z.object({
  preset: SimPresetIdSchema.default('none'),
  dockedSideBySide: z.boolean().default(true),
  syncWithTimeline: z.boolean().default(true).optional(),
  initialParams: z.record(z.number().finite()).optional(),
});
export type LiveSimConfig = z.infer<typeof LiveSimConfigSchema>;

export const AnimationTimelineSpecSchema = z.object({
  version: z.literal(1).default(1),
  mode: AnimationModeSchema,
  title: z.string().min(1).max(80),
  creditCost: z.number().int().min(1).max(20),
  totalDurationMs: z.number().finite().min(200),
  floorEnabled: z.boolean().default(true),
  floorY: z.number().finite().min(0.55).max(0.92).default(0.82),
  initialTokens: z.array(TokenSpecSchema).max(24).default([]),
  simulation: LiveSimConfigSchema.default({ preset: 'none', dockedSideBySide: true }),
  beats: z.array(TimelineBeatSchema).min(1).max(36),
});
export type AnimationTimelineSpec = z.infer<typeof AnimationTimelineSpecSchema>;

export interface RawBeatInput {
  id?: string;
  durationMs?: number;
  action: BeatAction;
  camera?: CameraKeyframe;
  speechText?: string;
  caption?: string;
}

/**
 * Normalizes an ordered list of beats into a deterministic, non-overlapping
 * `AnimationTimelineSpec` stamped with the mode's exact credit cost.
 */
export function buildTimelineSpec(params: {
  mode: AnimationMode;
  title: string;
  beats: RawBeatInput[];
  floorEnabled?: boolean;
  floorY?: number;
  initialTokens?: TokenSpec[];
  simulation?: LiveSimConfig;
}): AnimationTimelineSpec {
  const tier = ANIMATION_TIERS[params.mode];
  const capped = params.beats.slice(0, tier.maxBeats);
  let cursorMs = 0;

  const normalizedBeats: TimelineBeat[] = capped.map((b, idx) => {
    const dur = Math.max(250, Math.min(12_000, Math.round(b.durationMs ?? 1400)));
    const beat: TimelineBeat = {
      id: b.id || `beat_${idx + 1}`,
      startMs: cursorMs,
      durationMs: dur,
      action: b.action,
      camera: b.camera,
      speechText: b.speechText,
      caption: b.caption,
    };
    cursorMs += dur;
    return beat;
  });

  return AnimationTimelineSpecSchema.parse({
    version: 1,
    mode: params.mode,
    title: params.title.slice(0, 80) || 'Untitled Animation',
    creditCost: tier.creditCost,
    totalDurationMs: Math.max(250, cursorMs),
    floorEnabled: params.floorEnabled ?? params.mode === 'ultra',
    floorY: params.floorY ?? 0.82,
    initialTokens: params.initialTokens ?? [],
    simulation: params.simulation ?? {
      preset: tier.supportsLiveSim ? 'calculus_tangent' : 'none',
      dockedSideBySide: tier.supportsLiveSim,
    },
    beats: normalizedBeats,
  });
}
