import type { MotionAnim, MotionScene } from '../core/visualSchema';

export interface EvaluatedMotion {
  tx: number;
  ty: number;
  rotateDeg: number;
  scale: number;
  /** 0..1 stroke draw-on progress (1 when drawOn is false/omitted) */
  drawProgress: number;
  /** 0..1 entrance fade-in alpha multiplier */
  entranceAlpha: number;
}

export interface PaletteStops {
  bgTop: string;
  bgBottom: string;
  glow: string;
}

export const MOTION_PALETTES: Record<MotionScene['palette'], PaletteStops> = {
  obsidian: { bgTop: '#0b0d13', bgBottom: '#111622', glow: 'rgba(96, 165, 250, 0.14)' },
  midnight: { bgTop: '#080c18', bgBottom: '#121d36', glow: 'rgba(56, 189, 248, 0.16)' },
  emerald: { bgTop: '#071210', bgBottom: '#0d2420', glow: 'rgba(52, 211, 153, 0.16)' },
  amber: { bgTop: '#141008', bgBottom: '#261b0c', glow: 'rgba(251, 191, 36, 0.16)' },
  rose: { bgTop: '#160a12', bgBottom: '#291222', glow: 'rgba(244, 114, 182, 0.16)' },
  cobalt: { bgTop: '#090e1f', bgBottom: '#141e42', glow: 'rgba(129, 140, 248, 0.18)' },
};

/** Smooth cubic ease-out for draw-on and non-looping entrance animations. */
export function easeOutCubic(u: number): number {
  const c = Math.max(0, Math.min(1, Number.isFinite(u) ? u : 0));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Evaluates an element's transform and draw-on progress at `elapsedMs` since scene start.
 * Guaranteed finite outputs with zero NaN across any input.
 */
export function evalMotionAnim(anim: MotionAnim | undefined, elapsedMs: number): EvaluatedMotion {
  if (!anim) {
    return { tx: 0, ty: 0, rotateDeg: 0, scale: 1, drawProgress: 1, entranceAlpha: 1 };
  }

  const safeElapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  const delay = Math.max(0, anim.delayMs ?? 0);
  const dur = Math.max(200, anim.durationMs ?? 1600);

  if (safeElapsed < delay) {
    return {
      tx: 0,
      ty: 0,
      rotateDeg: 0,
      scale: 1,
      drawProgress: anim.drawOn ? 0 : 1,
      entranceAlpha: anim.drawOn ? 0 : 0.25,
    };
  }

  const localMs = safeElapsed - delay;
  const rawPhase = localMs / dur;
  const loopPhase = anim.loop ? rawPhase % 1 : Math.min(1, rawPhase);
  const wave = Math.sin(rawPhase * Math.PI * 2);

  const tx = anim.driftX
    ? anim.loop
      ? wave * anim.driftX * 0.5
      : easeOutCubic(loopPhase) * anim.driftX
    : 0;

  const ty = anim.bobY ? wave * anim.bobY : 0;

  const rotateDeg = anim.spinDeg
    ? anim.loop
      ? rawPhase * anim.spinDeg
      : easeOutCubic(loopPhase) * anim.spinDeg
    : 0;

  const scale = anim.pulseScale ? 1 + wave * anim.pulseScale : 1;

  const drawProgress = anim.drawOn ? easeOutCubic(Math.min(1, rawPhase)) : 1;
  const entranceAlpha = Math.min(1, localMs / 240);

  return { tx, ty, rotateDeg, scale, drawProgress, entranceAlpha };
}

/** Sanitizes harsh pure-white strokes that make dark-mode vector art look boxy/cheap. */
export function softenStrokeColor(stroke: string | undefined, fallbackAccent: string): string | undefined {
  if (!stroke) return undefined;
  const norm = stroke.trim().toLowerCase();
  if (norm === '#fff' || norm === '#ffffff' || norm === 'white' || norm === '#f8fafc') {
    return fallbackAccent;
  }
  return stroke;
}
