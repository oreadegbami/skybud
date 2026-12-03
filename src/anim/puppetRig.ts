import type { SafeViewport } from './camera.js';
import type { NormPoint, PuppetCue } from './types.js';
import { clamp01, easeOutBack } from './easing.js';

export type MouthShape = 'closed' | 'small_o' | 'wide_ah' | 'smile' | 'flat_line' | 'shocked_o';

export interface PuppetStyleConfig {
  id: string;
  name: string;
  headFill: string;
  outlineColor: string;
  capColor: string;
  shirtColor: string;
  accentColor: string;
  hasCap: boolean;
  hasCrown?: boolean;
  hasShades?: boolean;
}

export const PUPPET_STYLE_PRESETS: Record<string, PuppetStyleConfig> = {
  sky: {
    id: 'sky',
    name: 'Sky',
    headFill: '#f7f5ee',
    outlineColor: '#141311',
    capColor: '#ef4444',
    shirtColor: '#dc2626',
    accentColor: '#d97757',
    hasCap: true,
  },
  gojo: {
    id: 'gojo',
    name: 'Satoru Gojo',
    headFill: '#f7f5ee',
    outlineColor: '#0f172a',
    capColor: '#38bdf8',
    shirtColor: '#1e293b',
    accentColor: '#38bdf8',
    hasCap: false,
    hasShades: true,
  },
  charlotte: {
    id: 'charlotte',
    name: 'Queen Charlotte',
    headFill: '#fdf2f8',
    outlineColor: '#1f121d',
    capColor: '#f472b6',
    shirtColor: '#be185d',
    accentColor: '#f472b6',
    hasCap: false,
    hasCrown: true,
  },
  thor: {
    id: 'thor',
    name: 'Thor',
    headFill: '#f7f5ee',
    outlineColor: '#141311',
    capColor: '#eab308',
    shirtColor: '#334155',
    accentColor: '#fbbf24',
    hasCap: true,
  },
};

export function getPuppetStyleForPersona(
  personaId?: string,
  customAccent?: string,
  customName?: string,
): PuppetStyleConfig {
  const key = (personaId || 'sky').toLowerCase();
  if (PUPPET_STYLE_PRESETS[key]) {
    return PUPPET_STYLE_PRESETS[key];
  }
  const accent = customAccent || '#d97757';
  return {
    id: key,
    name: customName || 'Sky',
    headFill: '#f7f5ee',
    outlineColor: '#141311',
    capColor: accent,
    shirtColor: accent,
    accentColor: accent,
    hasCap: true,
  };
}

/**
 * Deterministic lip-sync mouth selector:
 * Uses real audio RMS amplitude when available, or synthesizes a natural syllable
 * cadence directly from `speechText` + `timeMs` so muted/scrubbed playback still
 * animates crisp, believable mouth shapes.
 */
export function computeLipSyncShape(
  expression: PuppetCue['expression'],
  speechText: string | null | undefined,
  timeMs: number,
  audioAmplitude?: number,
): MouthShape {
  if (expression === 'shocked' && (!speechText || speechText.trim().length === 0)) {
    return 'shocked_o';
  }

  const hasSpeech = Boolean(speechText && speechText.trim().length > 0);
  if (!hasSpeech && (audioAmplitude === undefined || audioAmplitude <= 0.04)) {
    if (expression === 'deadpan') return 'flat_line';
    if (expression === 'smug' || expression === 'hype') return 'smile';
    return 'closed';
  }

  let openness = 0;
  if (typeof audioAmplitude === 'number' && Number.isFinite(audioAmplitude) && audioAmplitude > 0.02) {
    openness = clamp01(audioAmplitude * 1.45);
  } else if (hasSpeech) {
    // Syllable pulse (~6.8 syllables/sec) modulated by character punctuation pauses
    const sec = Math.max(0, timeMs) / 1000;
    const wave = Math.abs(Math.sin(sec * Math.PI * 6.8));
    const mod = 0.65 + 0.35 * Math.cos(sec * 4.1);
    openness = wave * mod;
  }

  if (openness < 0.18) {
    return expression === 'deadpan' ? 'flat_line' : 'closed';
  }
  if (openness < 0.48) {
    return 'small_o';
  }
  return expression === 'shocked' ? 'shocked_o' : 'wide_ah';
}

/**
 * Computes clamped 2D pupil displacement inside the eye sclera so the puppet's
 * eyes actively track any `lookAt` target on the stage.
 */
export function computePupilOffset(
  headScreenX: number,
  headScreenY: number,
  lookAt: NormPoint | undefined,
  vp: SafeViewport,
  maxRadiusPx = 3.2,
): { dx: number; dy: number } {
  if (!lookAt) {
    return { dx: 0.6, dy: -0.3 };
  }
  const targetX = vp.x + lookAt[0] * vp.width;
  const targetY = vp.y + lookAt[1] * vp.height;
  const vx = targetX - headScreenX;
  const vy = targetY - headScreenY;
  const dist = Math.hypot(vx, vy);
  if (dist < 1e-3) {
    return { dx: 0, dy: 0 };
  }
  const scale = Math.min(maxRadiusPx, dist * 0.025) / dist;
  return {
    dx: vx * scale,
    dy: vy * scale,
  };
}

export function isBlinkFrame(timeSec: number): boolean {
  const cycle = ((timeSec % 3.7) + 3.7) % 3.7;
  return cycle > 3.54;
}

export interface PuppetRenderOptions {
  cue: PuppetCue;
  vp: SafeViewport;
  timeMs: number;
  beatLocalProgress: number;
  speechText?: string | null;
  audioAmplitude?: number;
  style?: PuppetStyleConfig;
}

/**
 * Renders the Pro/Ultra Mode 2D Narrator Puppet (inspired by @TrustMeBroOfficial):
 * High-contrast flat circular head, backwards cap / persona headgear, expressive
 * brow & eye-tracking rig, lip-synced mouth sprites, and reactive arm gestures
 * (`point`, `shrug`, `facepalm`, `magnify`, `idle`).
 */
export function renderNarratorPuppet(
  ctx: CanvasRenderingContext2D,
  opts: PuppetRenderOptions,
): void {
  const { cue, vp, timeMs, beatLocalProgress, speechText, audioAmplitude } = opts;
  if (!cue.visible) return;

  const style = opts.style ?? PUPPET_STYLE_PRESETS.sky;
  const timeSec = timeMs / 1000;
  const pop = easeOutBack(clamp01(beatLocalProgress * 2.2));
  const scale = Math.min(1.18, Math.max(0.76, vp.width / 460)) * (0.85 + 0.15 * pop);

  // Anchor coordinates inside safe viewport
  const anchorX =
    cue.anchor === 'bottom_left'
      ? vp.x + 56 * scale
      : cue.anchor === 'bottom_right'
        ? vp.x + vp.width - 56 * scale
        : vp.x + vp.width * 0.5;
  const baseBottomY = vp.y + vp.height - 6;

  // Subtle idle breathing + enthusiastic bounce when speaking or hyped
  const mouth = computeLipSyncShape(cue.expression, speechText, timeMs, audioAmplitude);
  const isTalking = mouth === 'small_o' || mouth === 'wide_ah' || mouth === 'shocked_o';
  const talkBob = isTalking ? Math.abs(Math.sin(timeSec * 14)) * 2.4 * scale : 0;
  const breathY = Math.sin(timeSec * 2.8) * 1.8 * scale;
  const hypeHop = cue.expression === 'hype' ? Math.abs(Math.sin(timeSec * 7.5)) * 5 * scale : 0;

  const torsoBottomY = baseBottomY - hypeHop;
  const shoulderY = torsoBottomY - 36 * scale;
  const headR = 23 * scale;
  const headCenterX = anchorX;
  const headCenterY = shoulderY - headR - 3 * scale - breathY - talkBob;
  const facing = cue.anchor === 'bottom_right' ? -1 : 1;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Torso / Shirt (clean rounded trapezoid)
  ctx.fillStyle = style.shirtColor;
  ctx.strokeStyle = style.outlineColor;
  ctx.lineWidth = 2.4 * scale;
  ctx.beginPath();
  ctx.moveTo(anchorX - 20 * scale, torsoBottomY);
  ctx.lineTo(anchorX - 14 * scale, shoulderY);
  ctx.quadraticCurveTo(anchorX, shoulderY - 4 * scale, anchorX + 14 * scale, shoulderY);
  ctx.lineTo(anchorX + 20 * scale, torsoBottomY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Subtle collar V-line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1.4 * scale;
  ctx.beginPath();
  ctx.moveTo(anchorX - 6 * scale, shoulderY + 1 * scale);
  ctx.lineTo(anchorX, shoulderY + 8 * scale);
  ctx.lineTo(anchorX + 6 * scale, shoulderY + 1 * scale);
  ctx.stroke();

  // 2. Back Arm (behind head/torso for depth)
  const backShoulderX = anchorX - 13 * scale * facing;
  const backShoulderY = shoulderY + 5 * scale;
  ctx.strokeStyle = '#f3f1ea';
  ctx.lineWidth = 3.2 * scale;
  ctx.beginPath();
  if (cue.gesture === 'shrug') {
    const raise = Math.sin(timeSec * 5) * 2 * scale;
    ctx.moveTo(backShoulderX, backShoulderY);
    ctx.lineTo(backShoulderX - 12 * scale * facing, backShoulderY + 6 * scale);
    ctx.lineTo(backShoulderX - 17 * scale * facing, backShoulderY - 6 * scale - raise);
  } else {
    ctx.moveTo(backShoulderX, backShoulderY);
    ctx.lineTo(backShoulderX - 7 * scale * facing, torsoBottomY - 6 * scale);
  }
  ctx.stroke();

  // 3. Head Circle
  const headTilt =
    cue.expression === 'curious'
      ? 0.11 * facing
      : cue.gesture === 'facepalm'
        ? -0.09 * facing
        : Math.sin(timeSec * 2.1) * 0.025;

  ctx.save();
  ctx.translate(headCenterX, headCenterY);
  ctx.rotate(headTilt);

  ctx.fillStyle = style.headFill;
  ctx.strokeStyle = style.outlineColor;
  ctx.lineWidth = 2.6 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 4. Headgear: Iconic Backwards Cap (TrustMeBro look), Crown, or Shades
  if (style.hasCap) {
    ctx.fillStyle = style.capColor;
    ctx.strokeStyle = style.outlineColor;
    ctx.lineWidth = 2.2 * scale;
    // Crown dome
    ctx.beginPath();
    ctx.arc(0, -2 * scale, headR * 0.96, Math.PI * 1.06, Math.PI * 1.94);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Backwards brim pointing opposite to facing direction
    ctx.beginPath();
    ctx.moveTo(-headR * 0.85 * facing, -5 * scale);
    ctx.quadraticCurveTo(
      -headR * 1.48 * facing,
      -3 * scale,
      -headR * 1.38 * facing,
      3 * scale,
    );
    ctx.lineTo(-headR * 0.72 * facing, 1 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (style.hasCrown) {
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = style.outlineColor;
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.moveTo(-11 * scale, -headR + 2 * scale);
    ctx.lineTo(-13 * scale, -headR - 10 * scale);
    ctx.lineTo(-4 * scale, -headR - 4 * scale);
    ctx.lineTo(0, -headR - 12 * scale);
    ctx.lineTo(4 * scale, -headR - 4 * scale);
    ctx.lineTo(13 * scale, -headR - 10 * scale);
    ctx.lineTo(11 * scale, -headR + 2 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 5. Expressive Eyes + Live Pupil Tracking
  const pupil = computePupilOffset(headCenterX, headCenterY, cue.lookAt, vp, 2.8 * scale);
  const blinking = isBlinkFrame(timeSec);
  const eyeScaleY =
    cue.expression === 'shocked'
      ? 1.24
      : cue.expression === 'deadpan' || cue.expression === 'smug'
        ? 0.72
        : 1.0;

  const leftEyeX = -6.5 * scale + 2 * scale * facing;
  const rightEyeX = 6.5 * scale + 2 * scale * facing;
  const eyeY = -1.5 * scale;
  const eyeRx = 5.4 * scale;
  const eyeRy = 6.0 * scale * eyeScaleY;

  if (style.hasShades) {
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.roundRect(-16 * scale, eyeY - 6 * scale, 32 * scale, 11 * scale, 4 * scale);
    ctx.fill();
  } else {
    for (const ex of [leftEyeX, rightEyeX]) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#141311';
      ctx.lineWidth = 1.8 * scale;
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, eyeRx, blinking ? 1.1 * scale : eyeRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (!blinking) {
        ctx.fillStyle = '#141311';
        ctx.beginPath();
        ctx.arc(ex + pupil.dx, eyeY + pupil.dy, 2.2 * scale, 0, Math.PI * 2);
        ctx.fill();

        // Crisp eye catchlight
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(ex + pupil.dx - 0.7 * scale, eyeY + pupil.dy - 0.8 * scale, 0.8 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 6. Eyebrows (Emotion Signifiers)
  ctx.strokeStyle = '#141311';
  ctx.lineWidth = 2.1 * scale;
  const browBaseY = eyeY - eyeRy - 3.2 * scale;
  if (cue.expression === 'shocked' || cue.expression === 'hype') {
    ctx.beginPath();
    ctx.arc(leftEyeX, browBaseY - 1.5 * scale, 4.5 * scale, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rightEyeX, browBaseY - 1.5 * scale, 4.5 * scale, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (cue.expression === 'curious') {
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 4 * scale, browBaseY + 1 * scale);
    ctx.lineTo(leftEyeX + 4 * scale, browBaseY - 1 * scale);
    ctx.moveTo(rightEyeX - 4 * scale, browBaseY - 3.5 * scale);
    ctx.lineTo(rightEyeX + 4 * scale, browBaseY - 1.5 * scale);
    ctx.stroke();
  } else if (cue.expression === 'smug') {
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 4 * scale, browBaseY - 2 * scale);
    ctx.lineTo(leftEyeX + 4 * scale, browBaseY + 1.5 * scale);
    ctx.moveTo(rightEyeX - 4 * scale, browBaseY + 1.5 * scale);
    ctx.lineTo(rightEyeX + 4 * scale, browBaseY - 2 * scale);
    ctx.stroke();
  } else if (cue.expression === 'deadpan') {
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 4.5 * scale, browBaseY + 1.5 * scale);
    ctx.lineTo(leftEyeX + 4.5 * scale, browBaseY + 1.5 * scale);
    ctx.moveTo(rightEyeX - 4.5 * scale, browBaseY + 1.5 * scale);
    ctx.lineTo(rightEyeX + 4.5 * scale, browBaseY + 1.5 * scale);
    ctx.stroke();
  }

  // 7. Lip-Synced Mouth Sprite
  const mouthX = 1.8 * scale * facing;
  const mouthY = 10.2 * scale;
  ctx.strokeStyle = '#141311';
  ctx.fillStyle = '#141311';
  ctx.lineWidth = 2.1 * scale;

  if (mouth === 'closed') {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY - 1 * scale, 4.5 * scale, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (mouth === 'smile') {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY - 2 * scale, 6.2 * scale, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  } else if (mouth === 'flat_line') {
    ctx.beginPath();
    ctx.moveTo(mouthX - 5 * scale, mouthY);
    ctx.lineTo(mouthX + 5 * scale, mouthY);
    ctx.stroke();
  } else if (mouth === 'small_o') {
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY, 3.2 * scale, 3.8 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mouth === 'wide_ah') {
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 0.5 * scale, 5.2 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    // Subtle tongue highlight
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 2.5 * scale, 3 * scale, 1.8 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mouth === 'shocked_o') {
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 0.5 * scale, 4.4 * scale, 5.8 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore(); // end rotated head space

  // 8. Front Gesture Arm (rendered in front for crisp silhouette)
  const frontShoulderX = anchorX + 12 * scale * facing;
  const frontShoulderY = shoulderY + 5 * scale;
  ctx.strokeStyle = '#f3f1ea';
  ctx.lineWidth = 3.3 * scale;

  if (cue.gesture === 'point') {
    const targetScreenX = cue.lookAt
      ? vp.x + cue.lookAt[0] * vp.width
      : frontShoulderX + 36 * scale * facing;
    const targetScreenY = cue.lookAt
      ? vp.y + cue.lookAt[1] * vp.height
      : frontShoulderY - 18 * scale;
    const ang = Math.atan2(targetScreenY - frontShoulderY, targetScreenX - frontShoulderX);
    const armLen = 28 * scale + Math.sin(timeSec * 9) * 2 * scale;
    const handX = frontShoulderX + Math.cos(ang) * armLen;
    const handY = frontShoulderY + Math.sin(ang) * armLen;

    ctx.beginPath();
    ctx.moveTo(frontShoulderX, frontShoulderY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    // Pointing fingertip highlight
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(handX, handY, 3.2 * scale, 0, Math.PI * 2);
    ctx.fill();
  } else if (cue.gesture === 'shrug') {
    const raise = Math.sin(timeSec * 5) * 2 * scale;
    ctx.beginPath();
    ctx.moveTo(frontShoulderX, frontShoulderY);
    ctx.lineTo(frontShoulderX + 12 * scale * facing, frontShoulderY + 6 * scale);
    ctx.lineTo(frontShoulderX + 17 * scale * facing, frontShoulderY - 6 * scale - raise);
    ctx.stroke();
  } else if (cue.gesture === 'facepalm') {
    const palmX = headCenterX + 4 * scale * facing;
    const palmY = headCenterY - 2 * scale;
    ctx.beginPath();
    ctx.moveTo(frontShoulderX, frontShoulderY);
    ctx.lineTo(frontShoulderX + 14 * scale * facing, frontShoulderY - 12 * scale);
    ctx.lineTo(palmX, palmY);
    ctx.stroke();

    ctx.fillStyle = '#f3f1ea';
    ctx.beginPath();
    ctx.ellipse(palmX, palmY, 4.5 * scale, 6 * scale, 0.2 * facing, 0, Math.PI * 2);
    ctx.fill();
  } else if (cue.gesture === 'magnify') {
    const lensX = headCenterX + 26 * scale * facing;
    const lensY = headCenterY - 4 * scale + Math.sin(timeSec * 3.5) * 2 * scale;
    ctx.beginPath();
    ctx.moveTo(frontShoulderX, frontShoulderY);
    ctx.lineTo(lensX - 6 * scale * facing, lensY + 8 * scale);
    ctx.stroke();

    // Magnifying glass ring + glass tint
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.arc(lensX, lensY, 10 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    const sway = Math.sin(timeSec * 3.2) * 2 * scale;
    ctx.beginPath();
    ctx.moveTo(frontShoulderX, frontShoulderY);
    ctx.lineTo(frontShoulderX + 7 * scale * facing, torsoBottomY - 5 * scale + sway);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Helper to derive a PuppetCue automatically from any active whiteboard/equation
 * frame when a beat didn't specify a custom `puppet_beat` override.
 */
export function inferPuppetCueFromFrame(params: {
  baseCue: PuppetCue | null;
  activeSpeech: string | null;
  isFinalEquation: boolean;
  focusPoint?: NormPoint;
}): PuppetCue | null {
  if (!params.baseCue) return null;
  if (params.isFinalEquation) {
    return {
      ...params.baseCue,
      expression: 'hype',
      gesture: 'point',
      lookAt: params.focusPoint ?? [0.5, 0.45],
    };
  }
  if (params.activeSpeech && params.baseCue.gesture === 'idle' && params.focusPoint) {
    return {
      ...params.baseCue,
      gesture: 'point',
      lookAt: params.focusPoint,
    };
  }
  return {
    ...params.baseCue,
    lookAt: params.baseCue.lookAt ?? params.focusPoint,
  };
}
