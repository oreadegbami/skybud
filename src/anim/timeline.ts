import {
  ANIMATION_TIERS,
  isFeatureEnabledForMode,
  type AnimationMode,
  type AnimationTimelineSpec,
  type CameraKeyframe,
  type NormBox,
  type OverlayCue,
  type PuppetCue,
  type TimelineBeat,
  type WhiteboardElement,
} from './types.js';
import { clampNum } from './camera.js';
import {
  evaluateTokenWorldAt,
  type ActorPhysicsAnchor,
  type TokenRenderState,
} from './tokenPhysics.js';

export interface EvaluatedTimelineFrame {
  timeMs: number;
  progress: number;
  activeBeatIndex: number;
  activeBeat: TimelineBeat;
  beatLocalProgress: number;
  isComplete: boolean;
  cameraTarget: CameraKeyframe;
  whiteboardLayers: Array<{ beatIndex: number; elements: WhiteboardElement[]; revealProgress: number }>;
  activeEquation: {
    beatIndex: number;
    label?: string;
    expression: string;
    morphFrom?: string;
    morphTo?: string;
    note?: string;
    isFinal: boolean;
    revealProgress: number;
  } | null;
  tokens: TokenRenderState[];
  tokenBounds: NormBox[];
  actorAnchor: ActorPhysicsAnchor | null;
  puppet: PuppetCue | null;
  overlays: OverlayCue[];
  activeCaption: string | null;
  activeSpeech: string | null;
}

/**
 * Pure, deterministic evaluator: given any `AnimationTimelineSpec` and timestamp `timeMs`,
 * computes the exact stage snapshot (whiteboard layers, equation morphs, physical tokens,
 * actor IK anchor, puppet cues, and overlays). Scrubbing forward OR backward produces
 * identical, flicker-free visual state.
 */
export function evaluateTimelineAt(
  spec: AnimationTimelineSpec,
  rawTimeMs: number,
): EvaluatedTimelineFrame {
  const total = Math.max(1, spec.totalDurationMs);
  const timeMs = clampNum(rawTimeMs, 0, total);
  const progress = timeMs / total;

  let activeBeatIndex = 0;
  for (let i = 0; i < spec.beats.length; i++) {
    const b = spec.beats[i];
    if (timeMs >= b.startMs) {
      activeBeatIndex = i;
    } else {
      break;
    }
  }

  const activeBeat = spec.beats[activeBeatIndex];
  const beatLocalProgress = clampNum(
    (timeMs - activeBeat.startMs) / Math.max(1, activeBeat.durationMs),
    0,
    1,
  );

  let cameraTarget: CameraKeyframe = { zoom: 1, panX: 0, panY: 0, shake: 0, autoFrame: false };
  const whiteboardLayers: Array<{
    beatIndex: number;
    elements: WhiteboardElement[];
    revealProgress: number;
  }> = [];
  let activeEquation: EvaluatedTimelineFrame['activeEquation'] = null;
  let puppet: PuppetCue | null = isFeatureEnabledForMode(spec.mode, 'puppet')
    ? { visible: true, anchor: 'bottom_left', expression: 'neutral', gesture: 'idle' }
    : null;
  let overlays: OverlayCue[] = [];
  let activeCaption: string | null = null;
  let activeSpeech: string | null = null;

  for (let i = 0; i <= activeBeatIndex; i++) {
    const b = spec.beats[i];
    const isCurrent = i === activeBeatIndex;
    const localT = isCurrent ? beatLocalProgress : 1;

    if (b.camera) {
      cameraTarget = {
        ...b.camera,
        shake: isCurrent ? b.camera.shake : 0,
      };
    }
    if (b.caption ?? b.speechText) {
      activeCaption = (b.caption ?? b.speechText) ?? null;
    }
    if (isCurrent && b.speechText) {
      activeSpeech = b.speechText;
    }

    const act = b.action;
    if (act.type === 'whiteboard') {
      if (act.clearPrevious) {
        whiteboardLayers.length = 0;
      }
      whiteboardLayers.push({
        beatIndex: i,
        elements: act.elements,
        revealProgress: localT,
      });
    } else if (act.type === 'equation_step') {
      activeEquation = {
        beatIndex: i,
        label: act.label,
        expression: act.expression,
        morphFrom: act.morphFrom,
        morphTo: act.morphTo,
        note: act.note,
        isFinal: act.isFinal,
        revealProgress: localT,
      };
    } else if (act.type === 'puppet_beat') {
      if (isFeatureEnabledForMode(spec.mode, 'puppet')) {
        puppet = act.puppet;
      }
      if (isFeatureEnabledForMode(spec.mode, 'cutaway_overlays')) {
        overlays = isCurrent ? act.overlays : [];
      }
    } else if (act.type === 'camera_move') {
      cameraTarget = {
        ...act.camera,
        shake: isCurrent ? act.camera.shake : 0,
      };
    }
  }

  const tokenWorld = evaluateTokenWorldAt(spec, timeMs);

  return {
    timeMs,
    progress,
    activeBeatIndex,
    activeBeat,
    beatLocalProgress,
    isComplete: timeMs >= total,
    cameraTarget,
    whiteboardLayers,
    activeEquation,
    tokens: tokenWorld.tokens,
    tokenBounds: tokenWorld.bounds,
    actorAnchor: tokenWorld.actor,
    puppet,
    overlays,
    activeCaption,
    activeSpeech,
  };
}

/**
 * Stateful playback controller wrapping `evaluateTimelineAt` with play/pause/seek/rate
 * and boundary beat-change notifications (for firing TTS or sound cues exactly once per beat).
 */
export class AnimationTimelineClock {
  private spec: AnimationTimelineSpec;
  private timeMs = 0;
  private playing = true;
  private playbackRate = 1;
  private lastNotifiedBeatIdx = -1;

  constructor(spec: AnimationTimelineSpec, autoPlay = true) {
    this.spec = spec;
    this.playing = autoPlay;
  }

  getSpec(): AnimationTimelineSpec {
    return this.spec;
  }

  setSpec(next: AnimationTimelineSpec, autoPlay = true): void {
    this.spec = next;
    this.timeMs = 0;
    this.playing = autoPlay;
    this.lastNotifiedBeatIdx = -1;
  }

  /**
   * Swap in an extended spec (e.g. a continuous-lecture chapter appended onto the
   * current one) WITHOUT snapping the playhead back to 0. The playhead keeps its
   * beat index and offset within that beat, even if beats were re-timed. If the
   * old spec had finished, playback resumes into the new beats.
   */
  updateSpec(next: AnimationTimelineSpec): void {
    const prev = this.spec;
    const wasFinished = this.timeMs >= prev.totalDurationMs || !this.playing;
    const frame = evaluateTimelineAt(prev, this.timeMs);
    const idx = Math.max(0, frame.activeBeatIndex);
    const prevBeat = prev.beats[idx];
    const offset = prevBeat ? Math.max(0, this.timeMs - prevBeat.startMs) : 0;
    const nextBeat = next.beats[Math.min(idx, next.beats.length - 1)];
    this.spec = next;
    this.timeMs = nextBeat
      ? clampNum(nextBeat.startMs + Math.min(offset, nextBeat.durationMs), 0, next.totalDurationMs)
      : 0;
    if (wasFinished && next.totalDurationMs > prev.totalDurationMs) this.playing = true;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  play(): void {
    if (this.timeMs >= this.spec.totalDurationMs) {
      this.timeMs = 0;
      this.lastNotifiedBeatIdx = -1;
    }
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  toggle(): boolean {
    if (this.playing) this.pause();
    else this.play();
    return this.playing;
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = clampNum(rate, 0.25, 3);
  }

  seek(targetMs: number): EvaluatedTimelineFrame {
    this.timeMs = clampNum(targetMs, 0, this.spec.totalDurationMs);
    const frame = evaluateTimelineAt(this.spec, this.timeMs);
    this.lastNotifiedBeatIdx = frame.activeBeatIndex;
    return frame;
  }

  seekToBeat(beatIndex: number): EvaluatedTimelineFrame {
    const idx = Math.max(0, Math.min(this.spec.beats.length - 1, Math.floor(beatIndex)));
    return this.seek(this.spec.beats[idx].startMs);
  }

  /**
   * Advances the clock by `dtMs` when playing and returns the current frame plus
   * `enteredBeat` whenever playback crosses into a new beat.
   * `maxStepMs` caps one step (RAF loops pass 100 so a backgrounded tab doesn't
   * jump ahead); direct calls and tests advance by the full `dtMs`.
   */
  tick(
    dtMs: number,
    maxStepMs = Number.POSITIVE_INFINITY,
  ): { frame: EvaluatedTimelineFrame; enteredBeat: TimelineBeat | null } {
    if (this.playing) {
      const safeDt = Math.max(0, Math.min(maxStepMs, Number.isFinite(dtMs) ? dtMs : 0));
      this.timeMs = Math.min(this.spec.totalDurationMs, this.timeMs + safeDt * this.playbackRate);
      if (this.timeMs >= this.spec.totalDurationMs) {
        this.playing = false;
      }
    }

    const frame = evaluateTimelineAt(this.spec, this.timeMs);
    let enteredBeat: TimelineBeat | null = null;
    if (frame.activeBeatIndex !== this.lastNotifiedBeatIdx) {
      this.lastNotifiedBeatIdx = frame.activeBeatIndex;
      enteredBeat = frame.activeBeat;
    }
    return { frame, enteredBeat };
  }

  getTierCreditCost(): number {
    return ANIMATION_TIERS[this.spec.mode].creditCost;
  }

  getMode(): AnimationMode {
    return this.spec.mode;
  }
}


/**
 * True when `next` is `prev` with more beats appended (same lesson, same mode,
 * same leading beat ids) — i.e. a continuous chapter append, not a new lesson.
 */
export function isSpecExtension(
  prev: AnimationTimelineSpec | null | undefined,
  next: AnimationTimelineSpec,
): boolean {
  if (!prev || prev === next) return false;
  if (prev.mode !== next.mode) return false;
  if (next.beats.length <= prev.beats.length) return false;
  return prev.beats.every((b, i) => next.beats[i]?.id === b.id);
}
