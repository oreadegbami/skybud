import {
  ANIMATION_TIERS,
  buildTimelineSpec,
  type AnimationMode,
  type AnimationTimelineSpec,
  type BeatAction,
  type OverlayCue,
  type RawBeatInput,
  type SimPresetId,
  type TokenSpec,
  type WhiteboardElement,
} from '../../src/anim/types.js';
import { tokenizeExpression } from '../../src/anim/tokenPhysics.js';
import { retimeSpecToAudioDurations } from '../../src/anim/audioSync.js';

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function trimStr(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  return s ? s.slice(0, max) : undefined;
}

function clampPt(raw: unknown): [number, number] | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  return [clamp(raw[0], 0, 1, 0.5), clamp(raw[1], 0, 1, 0.5)];
}

function sanitizeWhiteboardEl(raw: unknown): WhiteboardElement | null {
  if (!raw || typeof raw !== 'object') return null;
  const el = raw as Record<string, unknown>;
  if (el.kind === 'axes') {
    return {
      kind: 'axes',
      xLabel: trimStr(el.xLabel, 24) ?? 'x',
      yLabel: trimStr(el.yLabel, 24) ?? 'y',
      origin: clampPt(el.origin) ?? [0.16, 0.78],
      width: clamp(el.width, 0.2, 0.85, 0.68),
      height: clamp(el.height, 0.2, 0.75, 0.54),
    };
  }
  if (el.kind === 'curve' && Array.isArray(el.points)) {
    const pts = el.points.map(clampPt).filter((p): p is [number, number] => p !== null).slice(0, 48);
    if (pts.length < 2) return null;
    return {
      kind: 'curve',
      points: pts,
      color: trimStr(el.color, 24) ?? '#60a5fa',
      label: trimStr(el.label, 48),
      fillUnder: typeof el.fillUnder === 'boolean' ? el.fillUnder : undefined,
      dashed: typeof el.dashed === 'boolean' ? el.dashed : undefined,
    };
  }
  if (el.kind === 'node') {
    const label = trimStr(el.label, 60);
    if (!label) return null;
    const shape = el.shape === 'circle' || el.shape === 'pill' ? el.shape : 'box';
    return {
      kind: 'node',
      id: trimStr(el.id, 40),
      x: clamp(el.x, 0.05, 0.95, 0.5),
      y: clamp(el.y, 0.08, 0.92, 0.5),
      w: clamp(el.w, 0.06, 0.45, 0.22),
      h: clamp(el.h, 0.05, 0.35, 0.12),
      shape,
      label,
      color: trimStr(el.color, 24) ?? '#d97757',
    };
  }
  if (el.kind === 'arrow') {
    const from = clampPt(el.from);
    const to = clampPt(el.to);
    if (!from || !to) return null;
    return {
      kind: 'arrow',
      from,
      to,
      label: trimStr(el.label, 40),
      color: trimStr(el.color, 24) ?? '#e5e2d9',
    };
  }
  return null;
}

function sanitizeOverlay(raw: unknown): OverlayCue | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.kind === 'glow_zone') {
    return {
      kind: 'glow_zone',
      x: clamp(o.x, 0, 1, 0.5),
      y: clamp(o.y, 0, 1, 0.5),
      radius: clamp(o.radius, 0.02, 0.45, 0.08),
      color: trimStr(o.color, 24) ?? '#ef4444',
      pulse: o.pulse !== false,
    };
  }
  if (o.kind === 'vibration_arcs') {
    return {
      kind: 'vibration_arcs',
      x: clamp(o.x, 0, 1, 0.5),
      y: clamp(o.y, 0, 1, 0.5),
      color: trimStr(o.color, 24) ?? '#4ade80',
      intensity: clamp(o.intensity, 0.2, 2, 1.2),
    };
  }
  if (o.kind === 'scan_reticle' && Array.isArray(o.box) && o.box.length >= 4) {
    const bx = clamp(o.box[0], 0, 0.98, 0.3);
    const by = clamp(o.box[1], 0, 0.98, 0.3);
    const bw = clamp(o.box[2], 0.01, 1 - bx, 0.3);
    const bh = clamp(o.box[3], 0.01, 1 - by, 0.2);
    return {
      kind: 'scan_reticle',
      box: [bx, by, bw, bh],
      label: trimStr(o.label, 48),
      color: trimStr(o.color, 24) ?? '#ef4444',
    };
  }
  return null;
}

function sanitizeToken(raw: unknown, idx: number): TokenSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const text = trimStr(t.text, 32);
  if (!text) return null;
  const validKinds = ['number', 'variable', 'operator', 'equals', 'function', 'group'] as const;
  const kind = validKinds.includes(t.kind as (typeof validKinds)[number])
    ? (t.kind as (typeof validKinds)[number])
    : 'number';
  return {
    id: trimStr(t.id, 40) ?? `tok_${idx}`,
    text,
    kind,
    x: clamp(t.x, 0, 1, 0.5),
    y: clamp(t.y, 0, 1, 0.76),
    color: trimStr(t.color, 24) ?? '#f7f5ee',
    scale: clamp(t.scale, 0.5, 2, 1),
  };
}

function sanitizeBeatAction(raw: unknown): BeatAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;

  if (a.type === 'whiteboard' && Array.isArray(a.elements)) {
    const elements = a.elements
      .map(sanitizeWhiteboardEl)
      .filter((e): e is WhiteboardElement => e !== null)
      .slice(0, 20);
    if (elements.length === 0) return null;
    return {
      type: 'whiteboard',
      clearPrevious: Boolean(a.clearPrevious),
      elements,
    };
  }

  if (a.type === 'equation_step') {
    const expression = trimStr(a.expression, 140);
    if (!expression) return null;
    return {
      type: 'equation_step',
      label: trimStr(a.label, 48),
      expression,
      morphFrom: trimStr(a.morphFrom, 140),
      morphTo: trimStr(a.morphTo, 140),
      note: trimStr(a.note, 140),
      isFinal: Boolean(a.isFinal),
    };
  }

  if (a.type === 'puppet_beat') {
    const p = (a.puppet && typeof a.puppet === 'object' ? a.puppet : {}) as Record<string, unknown>;
    const validAnchors = ['bottom_left', 'bottom_right', 'center_stage'] as const;
    const validExpr = ['neutral', 'curious', 'shocked', 'smug', 'deadpan', 'hype'] as const;
    const validGest = ['idle', 'point', 'shrug', 'facepalm', 'magnify'] as const;
    const overlays = Array.isArray(a.overlays)
      ? a.overlays.map(sanitizeOverlay).filter((o): o is OverlayCue => o !== null).slice(0, 6)
      : [];
    return {
      type: 'puppet_beat',
      puppet: {
        visible: p.visible !== false,
        anchor: validAnchors.includes(p.anchor as (typeof validAnchors)[number])
          ? (p.anchor as (typeof validAnchors)[number])
          : 'bottom_left',
        expression: validExpr.includes(p.expression as (typeof validExpr)[number])
          ? (p.expression as (typeof validExpr)[number])
          : 'curious',
        gesture: validGest.includes(p.gesture as (typeof validGest)[number])
          ? (p.gesture as (typeof validGest)[number])
          : 'point',
        lookAt: clampPt(p.lookAt) ?? undefined,
      },
      overlays,
    };
  }

  if (a.type === 'token_physics') {
    const validActs = ['walk', 'grab', 'swing', 'kick', 'push', 'split', 'celebrate'] as const;
    const actorAction = validActs.includes(a.actorAction as (typeof validActs)[number])
      ? (a.actorAction as (typeof validActs)[number])
      : 'grab';
    const spawnTokens = Array.isArray(a.spawnTokens)
      ? a.spawnTokens.map((t, i) => sanitizeToken(t, i)).filter((t): t is TokenSpec => t !== null).slice(0, 12)
      : undefined;
    const removeTokenIds = Array.isArray(a.removeTokenIds)
      ? a.removeTokenIds.map((id) => trimStr(id, 40)).filter((id): id is string => Boolean(id)).slice(0, 12)
      : undefined;
    return {
      type: 'token_physics',
      actorAction,
      targetTokenId: trimStr(a.targetTokenId, 40),
      toX: a.toX !== undefined ? clamp(a.toX, 0, 1, 0.5) : undefined,
      toY: a.toY !== undefined ? clamp(a.toY, 0, 1, 0.76) : undefined,
      spawnTokens,
      removeTokenIds,
      replaceText: trimStr(a.replaceText, 32),
      arcHeight: a.arcHeight !== undefined ? clamp(a.arcHeight, 0, 0.45, 0.22) : undefined,
      spinDeg: a.spinDeg !== undefined ? clamp(a.spinDeg, -720, 720, 360) : undefined,
      reflowOnFloor: typeof a.reflowOnFloor === 'boolean' ? a.reflowOnFloor : undefined,
    };
  }

  if (a.type === 'camera_move' && a.camera && typeof a.camera === 'object') {
    const c = a.camera as Record<string, unknown>;
    return {
      type: 'camera_move',
      camera: {
        zoom: clamp(c.zoom, 0.55, 2.4, 1),
        panX: clamp(c.panX, -0.5, 0.5, 0),
        panY: clamp(c.panY, -0.5, 0.5, 0),
        shake: clamp(c.shake, 0, 1, 0),
        autoFrame: Boolean(c.autoFrame),
      },
    };
  }

  return null;
}

export function sanitizeTimelineResponse(
  raw: unknown,
  requestedMode: AnimationMode,
  fallbackTitle = 'Visual Lesson',
): {
  spec: AnimationTimelineSpec | null;
  usedFallback: boolean;
} {
  if (!raw || typeof raw !== 'object') {
    return { spec: null, usedFallback: true };
  }
  const obj = raw as Record<string, unknown>;
  const rawBeats = Array.isArray(obj.beats) ? obj.beats : [];

  const sanitizedBeats: RawBeatInput[] = [];
  for (let i = 0; i < rawBeats.length; i++) {
    const b = rawBeats[i];
    if (!b || typeof b !== 'object') continue;
    const beatObj = b as Record<string, unknown>;
    const action = sanitizeBeatAction(beatObj.action);
    if (!action) continue;

    let camera: RawBeatInput['camera'] = undefined;
    if (beatObj.camera && typeof beatObj.camera === 'object') {
      const c = beatObj.camera as Record<string, unknown>;
      camera = {
        zoom: clamp(c.zoom, 0.55, 2.4, 1),
        panX: clamp(c.panX, -0.5, 0.5, 0),
        panY: clamp(c.panY, -0.5, 0.5, 0),
        shake: clamp(c.shake, 0, 1, 0),
        autoFrame: Boolean(c.autoFrame),
      };
    }

    sanitizedBeats.push({
      id: trimStr(beatObj.id, 48) ?? `beat_${i + 1}`,
      durationMs: clamp(beatObj.durationMs, 400, 12_000, 2000),
      action,
      camera,
      speechText: trimStr(beatObj.speechText, 400),
      caption: trimStr(beatObj.caption, 140),
    });
  }

  if (sanitizedBeats.length === 0) {
    return { spec: null, usedFallback: true };
  }

  const validPresets: SimPresetId[] = [
    'none',
    'calculus_tangent',
    'cell_atp_cycle',
    'rlc_oscillator',
    'wave_interference',
  ];
  const rawSim = (obj.simulation && typeof obj.simulation === 'object' ? obj.simulation : {}) as Record<string, unknown>;
  const simPreset: SimPresetId = validPresets.includes(rawSim.preset as SimPresetId)
    ? (rawSim.preset as SimPresetId)
    : ANIMATION_TIERS[requestedMode].supportsLiveSim
      ? 'calculus_tangent'
      : 'none';

  let initialTokens: TokenSpec[] = Array.isArray(obj.initialTokens)
    ? obj.initialTokens.map((t, i) => sanitizeToken(t, i)).filter((t): t is TokenSpec => t !== null).slice(0, 24)
    : [];

  // If Ultra mode has token_physics beats but initialTokens was omitted, auto-tokenize the title/expression
  if (requestedMode === 'ultra' && initialTokens.length === 0) {
    const seedExpr = trimStr(obj.seedExpression, 60) ?? trimStr(obj.title, 40) ?? 'f(x) = x^2';
    initialTokens = tokenizeExpression(seedExpr, { floorY: 0.82, idPrefix: 'tok' });
  }

  const built = buildTimelineSpec({
    mode: requestedMode,
    title: trimStr(obj.title, 80) ?? fallbackTitle,
    beats: sanitizedBeats,
    floorEnabled: requestedMode === 'ultra',
    floorY: 0.82,
    initialTokens: requestedMode === 'ultra' ? initialTokens : [],
    simulation: {
      preset: ANIMATION_TIERS[requestedMode].supportsLiveSim ? simPreset : 'none',
      dockedSideBySide: ANIMATION_TIERS[requestedMode].supportsLiveSim,
      syncWithTimeline: rawSim.syncWithTimeline !== false,
    },
  });

  // Retime beat durations to speechText word count so voice notes never cut off mid-sentence
  const retimed = retimeSpecToAudioDurations(built, {}, { autoEstimateSpeech: true });
  return { spec: retimed, usedFallback: false };
}
