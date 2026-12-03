import {
  ChoreographyStepSchema,
  LivingSceneSchema,
  PageObjectSchema,
  SceneControlSchema,
  fallbackLivingScene,
  type ChoreographyStep,
  type LivingScene,
  type PageObject,
  type SceneControl,
  type SceneIntent,
} from '../../src/core/schema.js';

/**
 * Missing values take the fallback; present-but-invalid values (NaN, Infinity,
 * strings) become NaN so schema validation drops the step instead of silently
 * moving it to a made-up position (PR #1 contract).
 */
function clamp(n: unknown, min: number, max: number, fallback: number): number {
  if (n === undefined) return fallback;
  if (typeof n !== 'number' || !Number.isFinite(n)) return Number.NaN;
  return Math.max(min, Math.min(max, n));
}

function trimStr(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  if (!s) return undefined;
  return s.slice(0, max);
}

function clampPoint(raw: unknown): [number, number] | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  return [clamp(raw[0], 0, 1, 0.5), clamp(raw[1], 0, 1, 0.5)];
}

export function stripNullishDeep(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (Array.isArray(value)) {
    return value.map(stripNullishDeep).filter((v) => v !== undefined);
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const cleaned = stripNullishDeep(v);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
  }
  return value;
}

function sanitizeDiagramElement(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const el = raw as Record<string, unknown>;
  if (el.kind === 'axes') {
    const origin = clampPoint(el.origin) ?? [0.16, 0.78];
    return {
      kind: 'axes',
      xLabel: trimStr(el.xLabel, 24) ?? 'x',
      yLabel: trimStr(el.yLabel, 24) ?? 'y',
      origin,
      width: clamp(el.width, 0.2, 0.85, 0.68),
      height: clamp(el.height, 0.2, 0.75, 0.54),
    };
  }
  if (el.kind === 'curve' && Array.isArray(el.points)) {
    const pts = el.points.map(clampPoint).filter((p): p is [number, number] => p !== null).slice(0, 48);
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
      w: clamp(el.w, 0.06, 0.45, 0.18),
      h: clamp(el.h, 0.05, 0.35, 0.1),
      shape,
      label,
      color: trimStr(el.color, 24) ?? '#d97757',
    };
  }
  if (el.kind === 'arrow') {
    const from = clampPoint(el.from);
    const to = clampPoint(el.to);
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

function sanitizeStep(raw: unknown): ChoreographyStep | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = stripNullishDeep(raw) as Record<string, unknown>;
  const op = s.op;
  if (typeof op !== 'string') return null;

  const cand: Record<string, unknown> = { ...s };
  if (op === 'camera') {
    cand.zoom = clamp(s.zoom, 0.75, 2.2, 1);
    cand.panX = clamp(s.panX, -0.4, 0.4, 0);
    cand.panY = clamp(s.panY, -0.4, 0.4, 0);
    cand.durationMs = clamp(s.durationMs, 200, 6000, 1200);
  } else if (op === 'speak') {
    cand.text = trimStr(s.text, 400);
    cand.caption = trimStr(s.caption, 140);
    cand.highlightTargetId = trimStr(s.highlightTargetId, 64);
  } else if (op === 'animateObject') {
    cand.targetId = trimStr(s.targetId, 64);
    cand.intensity = clamp(s.intensity, 0.1, 2, 1);
    cand.durationMs = clamp(s.durationMs, 250, 8000, 1800);
    if (s.dx !== undefined) cand.dx = clamp(s.dx, -0.6, 0.6, 0);
    if (s.dy !== undefined) cand.dy = clamp(s.dy, -0.6, 0.6, 0);
  } else if (op === 'walkTo') {
    cand.x = clamp(s.x, 0, 1, 0.5);
    cand.y = clamp(s.y, 0, 1, 0.56);
    cand.durationMs = clamp(s.durationMs, 100, 10000, 900);
  } else if (op === 'interact') {
    cand.x = clamp(s.x, 0, 1, 0.5);
    cand.y = clamp(s.y, 0, 1, 0.56);
    cand.durationMs = clamp(s.durationMs, 150, 6000, 700);
    cand.targetId = trimStr(s.targetId, 64);
  } else if (op === 'emote') {
    cand.durationMs = clamp(s.durationMs, 200, 10000, 1200);
  } else if (op === 'drawDiagram' && Array.isArray(s.elements)) {
    const cleanedEls = s.elements
      .map(sanitizeDiagramElement)
      .filter((e): e is Record<string, unknown> => e !== null)
      .slice(0, 20);
    if (cleanedEls.length === 0) return null;
    cand.title = trimStr(s.title, 64);
    cand.elements = cleanedEls;
  } else if (op === 'spotlight') {
    cand.targetId = trimStr(s.targetId, 64);
    cand.label = trimStr(s.label, 120);
    cand.dimBackdrop = clamp(s.dimBackdrop, 0, 0.9, 0.55);
  } else if (op === 'flow' && Array.isArray(s.path)) {
    const pts = s.path.map(clampPoint).filter((p): p is [number, number] => p !== null).slice(0, 12);
    if (pts.length < 2) return null;
    cand.path = pts;
    cand.color = trimStr(s.color, 24) ?? '#34d399';
    cand.label = trimStr(s.label, 80);
    cand.speed = clamp(s.speed, 0.2, 3, 1);
  } else if (op === 'mathStep') {
    cand.expression = trimStr(s.expression, 140);
    cand.label = trimStr(s.label, 48);
    cand.morphFrom = trimStr(s.morphFrom, 140);
    cand.morphTo = trimStr(s.morphTo, 140);
    if (s.focusX !== undefined) cand.focusX = clamp(s.focusX, 0, 1, 0.5);
    cand.strike = trimStr(s.strike, 48);
    cand.highlight = trimStr(s.highlight, 48);
    cand.note = trimStr(s.note, 130);
  } else if (op === 'drawCallout') {
    cand.targetId = trimStr(s.targetId, 64);
    cand.text = trimStr(s.text, 160);
    cand.color = trimStr(s.color, 24) ?? '#38bdf8';
  } else if (op === 'pulseCircuit') {
    cand.active = Boolean(s.active);
    cand.voltage = clamp(s.voltage, 0.5, 48, 9);
    cand.resistance = clamp(s.resistance, 0.2, 100, 2.5);
    cand.inductance = clamp(s.inductance, 0.05, 5, 0.65);
    cand.capacitance = clamp(s.capacitance, 0.1, 10, 1.2);
  }

  const parsed = ChoreographyStepSchema.safeParse(stripNullishDeep(cand));
  return parsed.success ? parsed.data : null;
}

function sanitizeObjects(raw: unknown): PageObject[] {
  if (!Array.isArray(raw)) return [];
  const out: PageObject[] = [];
  for (const item of raw.slice(0, 32)) {
    if (!item || typeof item !== 'object') continue;
    const o = stripNullishDeep(item) as Record<string, unknown>;
    const bboxRaw = Array.isArray(o.bbox) ? o.bbox : [0.15, 0.2, 0.7, 0.6];
    const cand = {
      id: trimStr(o.id, 64) ?? `obj_${out.length + 1}`,
      label: trimStr(o.label, 80) ?? 'Diagram element',
      bbox: [
        clamp(bboxRaw[0], 0, 1, 0.15),
        clamp(bboxRaw[1], 0, 1, 0.2),
        clamp(bboxRaw[2], 0.01, 1, 0.5),
        clamp(bboxRaw[3], 0.01, 1, 0.5),
      ],
      role: o.role ?? 'diagram_part',
      params: o.params,
    };
    const parsed = PageObjectSchema.safeParse(cand);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

function sanitizeControls(raw: unknown): SceneControl[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: SceneControl[] = [];
  for (const c of raw.slice(0, 6)) {
    const parsed = SceneControlSchema.safeParse(stripNullishDeep(c));
    if (parsed.success) out.push(parsed.data);
  }
  return out.length > 0 ? out : undefined;
}

export function sanitizeLivingScene(
  raw: unknown,
  fallbackIntent: SceneIntent = 'explainer',
): { scene: LivingScene; usedFallback: boolean } {
  const cleaned = stripNullishDeep(raw);
  if (!cleaned || typeof cleaned !== 'object') {
    return { scene: fallbackLivingScene(fallbackIntent), usedFallback: true };
  }
  const obj = cleaned as Record<string, unknown>;
  // Legacy/unknown intents are never converted (PR #1 contract): use the safe fallback scene.
  if (obj.intent !== 'character' && obj.intent !== 'story_scene' && obj.intent !== 'explainer') {
    return { scene: fallbackLivingScene(fallbackIntent), usedFallback: true };
  }
  const intent: SceneIntent = obj.intent;

  const steps = Array.isArray(obj.steps)
    ? obj.steps.map(sanitizeStep).filter((s): s is ChoreographyStep => s !== null).slice(0, 36)
    : [];

  if (steps.length === 0) {
    return { scene: fallbackLivingScene(intent), usedFallback: true };
  }

  const candidate = {
    version: 1 as const,
    intent,
    visualAction:
      obj.visualAction === 'clear' || obj.visualAction === 'keep' || obj.visualAction === 'replace'
        ? obj.visualAction
        : 'replace',
    title: trimStr(obj.title, 80) ?? 'Visual Explanation',
    objects: sanitizeObjects(obj.objects),
    steps,
    controls: sanitizeControls(obj.controls),
    simulation: obj.simulation === 'rlc_mna' ? 'rlc_mna' : 'none',
    memorySummary: trimStr(obj.memorySummary, 280) ?? `Explored "${trimStr(obj.title, 60) ?? 'topic'}".`,
  };

  const parsed = LivingSceneSchema.safeParse(candidate);
  if (parsed.success) {
    return { scene: parsed.data, usedFallback: false };
  }
  return { scene: fallbackLivingScene(intent), usedFallback: true };
}

/**
 * v1.1 compatibility wrapper (PR #1 API): same as sanitizeLivingScene plus the
 * number of raw steps that were dropped or truncated.
 */
export function sanitizeScene(
  raw: unknown,
  fallbackIntent: SceneIntent = 'explainer',
): { scene: LivingScene; usedFallback: boolean; droppedSteps: number } {
  const res = sanitizeLivingScene(raw, fallbackIntent);
  const cleaned = stripNullishDeep(raw) as Record<string, unknown> | null;
  const rawCount = cleaned && Array.isArray(cleaned.steps) ? cleaned.steps.length : 0;
  const kept = res.usedFallback ? 0 : res.scene.steps.length;
  return { ...res, droppedSteps: Math.max(0, rawCount - kept) };
}
