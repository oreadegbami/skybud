import {
  isFeatureEnabledForMode,
  type AnimationTimelineSpec,
  type NormBox,
  type TokenActorAction,
  type TokenKind,
  type TokenSpec,
} from './types.js';
import { clampNum } from './camera.js';
import { clamp01, easeInOutCubic, easeOutBack, easeOutCubic, lerp } from './easing.js';

export interface TokenRenderState extends TokenSpec {
  rotationRad: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  isHeld: boolean;
  isHighlighted: boolean;
  impactIntensity: number;
}

export interface ActorPhysicsAnchor {
  x: number;
  y: number;
  action: TokenActorAction | 'idle';
  progress: number;
  heldTokenId: string | null;
  handX: number;
  handY: number;
  targetX: number;
  targetY: number;
}

export interface TokenWorldSnapshot {
  tokens: TokenRenderState[];
  bounds: NormBox[];
  actor: ActorPhysicsAnchor | null;
}

const TOKEN_HALF_HEIGHT = 0.055;

function classifyToken(raw: string): { kind: TokenKind; color: string } {
  const t = raw.trim();
  if (t === '=') return { kind: 'equals', color: '#34d399' };
  if (/^[+\-*/^·×÷]$/.test(t)) return { kind: 'operator', color: '#fb923c' };
  if (/^(d\/dx|d\/dt|sin|cos|tan|log|ln|sqrt|∫|lim)/i.test(t) || t.includes('(')) {
    return { kind: 'function', color: '#38bdf8' };
  }
  if (/[a-zA-Z]/.test(t)) return { kind: 'variable', color: '#f7f5ee' };
  return { kind: 'number', color: '#f7f5ee' };
}

/**
 * Splits any mathematical or scientific expression (e.g. "2x + 4 = 8", "1 + 1 = 2",
 * "d/dx(x^2) = 2x") into individual physical tokens arranged neatly on the floor plane.
 */
export function tokenizeExpression(
  expression: string,
  options?: {
    floorY?: number;
    centerX?: number;
    spacing?: number;
    idPrefix?: string;
    scale?: number;
  },
): TokenSpec[] {
  const floorY = clampNum(options?.floorY ?? 0.82, 0.55, 0.92);
  const centerX = clampNum(options?.centerX ?? 0.5, 0.15, 0.85);
  const scale = clampNum(options?.scale ?? 1, 0.5, 2);
  const prefix = options?.idPrefix ?? 'tok';

  // Match function blocks like d/dx(x^2), terms like 2x, 3x^2, numbers, or operators
  const regex = /(?:d\/d[a-zA-Z]\([^)]+\)|[a-zA-Z]+\([^)]+\)|\d+(?:\.\d+)?[a-zA-Z](?:\^\d+)?|[a-zA-Z](?:\^\d+)?|\d+(?:\.\d+)?|[=+\-*/^·×÷])/g;
  const matches = expression.match(regex) ?? [];
  const rawTokens = matches.length > 0 ? matches.slice(0, 20) : [expression.trim().slice(0, 24) || 'x'];

  const total = rawTokens.length;
  const autoSpacing = Math.min(options?.spacing ?? 0.088, 0.78 / Math.max(1, total - 1));
  const totalSpan = autoSpacing * (total - 1);
  const startX = clampNum(centerX - totalSpan / 2, 0.08, 0.92);
  const restingY = clampNum(floorY - TOKEN_HALF_HEIGHT * scale, 0.15, 0.88);

  return rawTokens.map((text, idx) => {
    const { kind, color } = classifyToken(text);
    return {
      id: `${prefix}_${idx}`,
      text,
      kind,
      x: clampNum(startX + idx * autoSpacing, 0.05, 0.95),
      y: restingY,
      color,
      scale,
    };
  });
}

/**
 * Reflows an array of tokens horizontally across the floor plane so chains that
 * grow or shrink stay centered and never overlap.
 */
export function reflowTokensOnFloor(
  tokens: TokenSpec[],
  floorY = 0.82,
  centerX = 0.5,
): TokenSpec[] {
  if (tokens.length === 0) return [];
  const step = Math.min(0.088, 0.78 / Math.max(1, tokens.length - 1));
  const startX = clampNum(centerX - (step * (tokens.length - 1)) / 2, 0.08, 0.92);

  return tokens.map((tok, idx) => ({
    ...tok,
    x: clampNum(startX + idx * step, 0.05, 0.95),
    y: clampNum(floorY - TOKEN_HALF_HEIGHT * tok.scale, 0.15, 0.88),
  }));
}

/**
 * Estimates normalized bounding boxes around every active token so
 * `computeAutoFrameCamera()` zooms out smoothly as equations widen.
 */
export function computeTokenBounds(tokens: Array<Pick<TokenSpec, 'x' | 'y' | 'text' | 'scale'>>): NormBox[] {
  return tokens.map((tok) => {
    const halfW = Math.max(0.028, (0.016 + tok.text.length * 0.013) * tok.scale);
    const halfH = TOKEN_HALF_HEIGHT * tok.scale;
    const bx = clampNum(tok.x - halfW, 0, 0.99);
    const by = clampNum(tok.y - halfH, 0, 0.99);
    const bw = clampNum(halfW * 2, 0.01, 1 - bx);
    const bh = clampNum(halfH * 2, 0.01, 1 - by);
    return [bx, by, bw, bh];
  });
}

function easeOutBounce(t: number): number {
  const x = clamp01(t);
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) {
    const u = x - 1.5 / d1;
    return n1 * u * u + 0.75;
  }
  if (x < 2.5 / d1) {
    const u = x - 2.25 / d1;
    return n1 * u * u + 0.9375;
  }
  const u = x - 2.625 / d1;
  return n1 * u * u + 0.984375;
}

/**
 * Pure, deterministic evaluator for Milestone 3 Token Physics:
 * Computes exact positions, parabolic swing/kick arcs, squash-and-stretch impact,
 * split spawns, and stickman IK hand anchors at any `timeMs` (scrubbable forward & backward).
 */
export function evaluateTokenWorldAt(
  spec: AnimationTimelineSpec,
  rawTimeMs: number,
): TokenWorldSnapshot {
  if (!isFeatureEnabledForMode(spec.mode, 'token_physics')) {
    return { tokens: [], bounds: [], actor: null };
  }

  const total = Math.max(1, spec.totalDurationMs);
  const timeMs = clampNum(rawTimeMs, 0, total);
  const floorY = spec.floorY ?? 0.82;

  let activeBeatIndex = 0;
  for (let i = 0; i < spec.beats.length; i++) {
    if (timeMs >= spec.beats[i].startMs) activeBeatIndex = i;
    else break;
  }

  // Working token map
  const tokenMap = new Map<string, TokenSpec>();
  for (const t of spec.initialTokens) {
    tokenMap.set(t.id, { ...t });
  }

  let actorX = 0.14;
  let actorY = floorY;

  // 1. Apply all completed beats strictly before `activeBeatIndex`
  for (let i = 0; i < activeBeatIndex; i++) {
    const act = spec.beats[i].action;
    if (act.type !== 'token_physics') continue;

    if (act.removeTokenIds) {
      for (const remId of act.removeTokenIds) tokenMap.delete(remId);
    }

    if (act.targetTokenId && tokenMap.has(act.targetTokenId)) {
      const tok = tokenMap.get(act.targetTokenId)!;
      if (act.actorAction === 'split' && act.spawnTokens && act.spawnTokens.length > 0) {
        tokenMap.delete(act.targetTokenId);
      } else {
        const nextX = act.toX !== undefined ? act.toX : tok.x;
        const nextY = act.toY !== undefined ? act.toY : tok.y;
        tokenMap.set(tok.id, {
          ...tok,
          x: nextX,
          y: nextY,
          text: act.replaceText ?? tok.text,
        });
        actorX = clampNum(nextX - 0.04, 0.06, 0.94);
        actorY = floorY;
      }
    } else if (act.toX !== undefined) {
      actorX = act.toX;
      actorY = act.toY ?? floorY;
    }

    if (act.spawnTokens) {
      for (const sp of act.spawnTokens) {
        tokenMap.set(sp.id, { ...sp });
      }
    }

    if (act.reflowOnFloor) {
      const reflowed = reflowTokensOnFloor(Array.from(tokenMap.values()), floorY);
      tokenMap.clear();
      for (const r of reflowed) tokenMap.set(r.id, r);
    }
  }

  // 2. Interpolate the active beat at `localT`
  const curBeat = spec.beats[activeBeatIndex];
  const localT = clamp01((timeMs - curBeat.startMs) / Math.max(1, curBeat.durationMs));
  const curAct = curBeat.action;

  const renderTokens: TokenRenderState[] = [];
  let actor: ActorPhysicsAnchor | null = {
    x: actorX,
    y: actorY,
    action: 'idle',
    progress: localT,
    heldTokenId: null,
    handX: actorX + 0.03,
    handY: floorY - 0.06,
    targetX: actorX,
    targetY: floorY,
  };

  if (curAct.type === 'token_physics') {
    const target = curAct.targetTokenId ? tokenMap.get(curAct.targetTokenId) ?? null : null;
    const destX = curAct.toX ?? (target ? target.x : actorX);
    const destY = curAct.toY ?? (target ? target.y : floorY);

    if (curAct.actorAction === 'walk') {
      const moveT = easeInOutCubic(localT);
      const curX = lerp(actorX, destX, moveT);
      const curY = lerp(actorY, destY, moveT);
      actor = {
        x: curX,
        y: curY,
        action: 'walk',
        progress: localT,
        heldTokenId: null,
        handX: curX + 0.025,
        handY: curY - 0.055,
        targetX: destX,
        targetY: destY,
      };
    } else if (curAct.actorAction === 'celebrate') {
      const jump = Math.abs(Math.sin(localT * Math.PI * 3)) * 0.06;
      actor = {
        x: actorX,
        y: floorY - jump,
        action: 'celebrate',
        progress: localT,
        heldTokenId: null,
        handX: actorX + 0.03,
        handY: floorY - jump - 0.1,
        targetX: actorX,
        targetY: floorY,
      };
    }

    // Build token render states for existing tokens
    for (const tok of tokenMap.values()) {
      const isTarget = target !== null && tok.id === target.id;
      const isRemoved = curAct.removeTokenIds?.includes(tok.id) ?? false;

      if (isRemoved) {
        const fade = 1 - easeOutCubic(localT);
        if (fade > 0.02) {
          renderTokens.push({
            ...tok,
            rotationRad: 0,
            scaleX: tok.scale * (0.6 + 0.4 * fade),
            scaleY: tok.scale * (0.6 + 0.4 * fade),
            opacity: fade,
            isHeld: false,
            isHighlighted: false,
            impactIntensity: 0,
          });
        }
        continue;
      }

      if (!isTarget) {
        const waveY =
          curAct.actorAction === 'celebrate'
            ? -Math.abs(Math.sin(localT * Math.PI * 2 + tok.x * 8)) * 0.025
            : 0;
        renderTokens.push({
          ...tok,
          y: tok.y + waveY,
          rotationRad: 0,
          scaleX: tok.scale,
          scaleY: tok.scale,
          opacity: 1,
          isHeld: false,
          isHighlighted: false,
          impactIntensity: 0,
        });
        continue;
      }

      // Target token physics!
      if (curAct.actorAction === 'grab') {
        const moveT = easeInOutCubic(localT);
        const lift = Math.sin(localT * Math.PI) * 0.065;
        const nx = lerp(tok.x, destX, moveT);
        const ny = lerp(tok.y, destY, moveT) - lift;
        const rot = Math.sin(localT * Math.PI) * 0.16;

        actor = {
          x: clampNum(nx - 0.04, 0.06, 0.94),
          y: floorY,
          action: 'grab',
          progress: localT,
          heldTokenId: tok.id,
          handX: nx,
          handY: ny,
          targetX: destX,
          targetY: destY,
        };

        renderTokens.push({
          ...tok,
          x: nx,
          y: ny,
          text: localT > 0.7 && curAct.replaceText ? curAct.replaceText : tok.text,
          rotationRad: rot,
          scaleX: tok.scale * 1.06,
          scaleY: tok.scale * 1.06,
          opacity: 1,
          isHeld: true,
          isHighlighted: true,
          impactIntensity: 0,
        });
      } else if (curAct.actorAction === 'swing') {
        const arcT = easeInOutCubic(localT);
        const arcH = curAct.arcHeight ?? 0.22;
        const spin = ((curAct.spinDeg ?? 360) * Math.PI) / 180;
        const nx = lerp(tok.x, destX, arcT);
        const baseLineY = lerp(tok.y, destY, arcT);
        const ny = baseLineY - Math.sin(arcT * Math.PI) * arcH;
        const landingHit = localT > 0.85 ? Math.sin(((localT - 0.85) / 0.15) * Math.PI) : 0;

        actor = {
          x: clampNum(lerp(actorX, destX - 0.045, arcT), 0.06, 0.94),
          y: floorY,
          action: 'swing',
          progress: localT,
          heldTokenId: localT < 0.82 ? tok.id : null,
          handX: nx,
          handY: ny,
          targetX: destX,
          targetY: destY,
        };

        renderTokens.push({
          ...tok,
          x: nx,
          y: ny,
          text: localT > 0.82 && curAct.replaceText ? curAct.replaceText : tok.text,
          rotationRad: spin * arcT,
          scaleX: tok.scale * (1 + landingHit * 0.22),
          scaleY: tok.scale * (1 - landingHit * 0.18),
          opacity: 1,
          isHeld: localT < 0.82,
          isHighlighted: true,
          impactIntensity: landingHit,
        });
      } else if (curAct.actorAction === 'kick' || curAct.actorAction === 'push') {
        const flightT = easeOutCubic(localT);
        const bounceT = easeOutBounce(localT);
        const arcH = curAct.actorAction === 'kick' ? (curAct.arcHeight ?? 0.16) : 0.02;
        const nx = lerp(tok.x, destX, flightT);
        const ny = lerp(tok.y, destY, bounceT) - Math.sin(flightT * Math.PI) * arcH;
        const launchSquash = localT < 0.18 ? Math.sin((localT / 0.18) * Math.PI) : 0;
        const landSquash = localT > 0.82 ? Math.sin(((localT - 0.82) / 0.18) * Math.PI) : 0;

        actor = {
          x: clampNum(tok.x - 0.045, 0.06, 0.94),
          y: floorY,
          action: curAct.actorAction,
          progress: localT,
          heldTokenId: null,
          handX: tok.x - 0.01,
          handY: tok.y,
          targetX: destX,
          targetY: destY,
        };

        renderTokens.push({
          ...tok,
          x: nx,
          y: ny,
          text: localT > 0.75 && curAct.replaceText ? curAct.replaceText : tok.text,
          rotationRad: curAct.actorAction === 'kick' ? flightT * Math.PI * 2 : 0,
          scaleX: tok.scale * (1 - launchSquash * 0.16 + landSquash * 0.2),
          scaleY: tok.scale * (1 + launchSquash * 0.18 - landSquash * 0.16),
          opacity: 1,
          isHeld: false,
          isHighlighted: true,
          impactIntensity: Math.max(launchSquash, landSquash),
        });
      } else if (curAct.actorAction === 'split') {
        const pop = easeOutBack(localT);
        const fadeOrig = curAct.spawnTokens && curAct.spawnTokens.length > 0 ? 1 - easeOutCubic(localT) : 1;

        actor = {
          x: clampNum(tok.x - 0.05, 0.06, 0.94),
          y: floorY,
          action: 'split',
          progress: localT,
          heldTokenId: null,
          handX: tok.x,
          handY: tok.y,
          targetX: tok.x,
          targetY: tok.y,
        };

        if (fadeOrig > 0.03) {
          renderTokens.push({
            ...tok,
            text: curAct.replaceText ?? tok.text,
            rotationRad: 0,
            scaleX: tok.scale * pop,
            scaleY: tok.scale * pop,
            opacity: fadeOrig,
            isHeld: false,
            isHighlighted: true,
            impactIntensity: localT < 0.35 ? 1 - localT / 0.35 : 0,
          });
        }
      } else {
        renderTokens.push({
          ...tok,
          rotationRad: 0,
          scaleX: tok.scale,
          scaleY: tok.scale,
          opacity: 1,
          isHeld: false,
          isHighlighted: true,
          impactIntensity: 0,
        });
      }
    }

    // Spawned tokens during active beat (spring outward from target origin)
    if (curAct.spawnTokens && curAct.spawnTokens.length > 0) {
      const pop = easeOutBack(localT);
      const originX = target ? target.x : destX;
      const originY = target ? target.y : destY;
      for (const sp of curAct.spawnTokens) {
        renderTokens.push({
          ...sp,
          x: lerp(originX, sp.x, easeOutCubic(localT)),
          y: lerp(originY, sp.y, easeOutCubic(localT)),
          rotationRad: 0,
          scaleX: sp.scale * Math.max(0.05, pop),
          scaleY: sp.scale * Math.max(0.05, pop),
          opacity: clamp01(localT * 2.5),
          isHeld: false,
          isHighlighted: true,
          impactIntensity: localT < 0.3 ? 1 - localT / 0.3 : 0,
        });
      }
    }
  } else {
    // Non-physics beat in Ultra mode: render existing tokens resting cleanly on the floor
    for (const tok of tokenMap.values()) {
      renderTokens.push({
        ...tok,
        rotationRad: 0,
        scaleX: tok.scale,
        scaleY: tok.scale,
        opacity: 1,
        isHeld: false,
        isHighlighted: false,
        impactIntensity: 0,
      });
    }
  }

  return {
    tokens: renderTokens,
    bounds: computeTokenBounds(renderTokens),
    actor,
  };
}
