import {
  ChoreographyStepSchema,
  LivingSceneSchema,
  PageObjectSchema,
  SceneControlSchema,
  SceneIntentSchema,
  VisualActionSchema,
  fallbackLivingScene,
  type ChoreographyStep,
  type LivingScene,
  type PageObject,
  type SceneControl,
  type SceneIntent,
} from '../../src/core/schema.js';

export interface SanitizeSceneResult {
  scene: LivingScene;
  usedFallback: boolean;
  droppedSteps: number;
}

const MAX_SCENE_STEPS = 36;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function clampFinite(v: unknown, min: number, max: number): unknown {
  if (typeof v !== 'number' || !Number.isFinite(v)) return v;
  return Math.max(min, Math.min(max, v));
}

function trimSlice(v: unknown, maxLen: number): unknown {
  if (typeof v !== 'string') return v;
  return v.trim().slice(0, maxLen);
}

/**
 * Recursively strip `null` and `undefined` keys/elements so Zod `.optional()`
 * and `.default()` fields do not fail when Gemini emits explicit `null`s.
 */
export function stripNullishDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== null && item !== undefined)
      .map((item) => stripNullishDeep(item));
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === null || v === undefined) continue;
      out[k] = stripNullishDeep(v);
    }
    return out;
  }
  return value;
}

function sanitizeStep(rawStep: unknown): ChoreographyStep | null {
  if (!isRecord(rawStep) || typeof rawStep.op !== 'string') return null;
  const s: Record<string, unknown> = { ...rawStep };

  switch (s.op) {
    case 'setMood':
      break;
    case 'camera':
      s.zoom = clampFinite(s.zoom, 0.75, 2.2);
      s.panX = clampFinite(s.panX, -0.4, 0.4);
      s.panY = clampFinite(s.panY, -0.4, 0.4);
      s.durationMs = clampFinite(s.durationMs, 200, 6000);
      break;
    case 'speak':
      s.text = trimSlice(s.text, 400);
      s.caption = trimSlice(s.caption, 140);
      break;
    case 'animateObject':
      s.intensity = clampFinite(s.intensity, 0.1, 2);
      s.dx = clampFinite(s.dx, -0.6, 0.6);
      s.dy = clampFinite(s.dy, -0.6, 0.6);
      s.durationMs = clampFinite(s.durationMs, 250, 8000);
      break;
    case 'walkTo':
      s.x = clampFinite(s.x, 0, 1);
      s.y = clampFinite(s.y, 0, 1);
      s.durationMs = clampFinite(s.durationMs, 100, 10000);
      break;
    case 'interact':
      s.x = clampFinite(s.x, 0, 1);
      s.y = clampFinite(s.y, 0, 1);
      s.durationMs = clampFinite(s.durationMs, 150, 6000);
      break;
    case 'emote':
      s.durationMs = clampFinite(s.durationMs, 200, 10000);
      break;
    case 'spotlight':
      s.label = trimSlice(s.label, 120);
      s.dimBackdrop = clampFinite(s.dimBackdrop, 0, 0.9);
      break;
    case 'flow':
      if (Array.isArray(s.path)) {
        s.path = s.path
          .slice(0, 12)
          .map((pt) =>
            Array.isArray(pt) && pt.length === 2
              ? [clampFinite(pt[0], 0, 1), clampFinite(pt[1], 0, 1)]
              : pt,
          );
      }
      s.color = trimSlice(s.color, 24);
      s.label = trimSlice(s.label, 80);
      s.speed = clampFinite(s.speed, 0.2, 3);
      break;
    case 'mathStep':
      s.label = trimSlice(s.label, 48);
      s.expression = trimSlice(s.expression, 140);
      s.strike = trimSlice(s.strike, 48);
      s.highlight = trimSlice(s.highlight, 48);
      s.note = trimSlice(s.note, 130);
      s.morphFrom = trimSlice(s.morphFrom, 140);
      s.morphTo = trimSlice(s.morphTo, 140);
      s.focusX = clampFinite(s.focusX, 0, 1);
      break;
    case 'drawCallout':
      s.text = trimSlice(s.text, 160);
      s.color = trimSlice(s.color, 24);
      break;
    case 'pulseCircuit':
      s.voltage = clampFinite(s.voltage, 0.5, 48);
      s.resistance = clampFinite(s.resistance, 0.2, 100);
      s.inductance = clampFinite(s.inductance, 0.05, 5);
      s.capacitance = clampFinite(s.capacitance, 0.1, 10);
      break;
    default:
      // Never silently convert unsupported or legacy operations.
      return null;
  }

  const parsed = ChoreographyStepSchema.safeParse(s);
  return parsed.success ? parsed.data : null;
}

function sanitizeObject(rawObj: unknown): PageObject | null {
  if (!isRecord(rawObj)) return null;
  const o: Record<string, unknown> = {
    ...rawObj,
    id: trimSlice(rawObj.id, 64),
    label: trimSlice(rawObj.label, 80),
  };
  if (Array.isArray(o.bbox) && o.bbox.length === 4) {
    o.bbox = [
      clampFinite(o.bbox[0], 0, 1),
      clampFinite(o.bbox[1], 0, 1),
      clampFinite(o.bbox[2], 0.01, 1),
      clampFinite(o.bbox[3], 0.01, 1),
    ];
  }
  const parsed = PageObjectSchema.safeParse(o);
  return parsed.success ? parsed.data : null;
}

function sanitizeControl(rawCtrl: unknown): SceneControl | null {
  if (!isRecord(rawCtrl)) return null;
  const min = rawCtrl.min;
  const max = rawCtrl.max;
  const c: Record<string, unknown> = {
    ...rawCtrl,
    id: trimSlice(rawCtrl.id, 32),
    label: trimSlice(rawCtrl.label, 40),
    unit: trimSlice(rawCtrl.unit, 12),
    value:
      typeof min === 'number' &&
      typeof max === 'number' &&
      Number.isFinite(min) &&
      Number.isFinite(max) &&
      min <= max
        ? clampFinite(rawCtrl.value, min, max)
        : rawCtrl.value,
  };
  const parsed = SceneControlSchema.safeParse(c);
  return parsed.success ? parsed.data : null;
}

/**
 * Pre-validation sanitizer executed immediately after `JSON.parse()` and before
 * final `LivingSceneSchema.safeParse()`. Strips nullish keys, clamps bounded
 * numeric fields, enforces string/step limits, discards malformed individual
 * steps without manufacturing unsupported ops, and guarantees a valid fallback.
 */
export function sanitizeScene(
  raw: unknown,
  fallbackIntent: SceneIntent = 'explainer',
): SanitizeSceneResult {
  const cleaned = stripNullishDeep(raw);
  if (!isRecord(cleaned)) {
    return { scene: fallbackLivingScene(fallbackIntent), usedFallback: true, droppedSteps: 0 };
  }

  const intentParsed = SceneIntentSchema.safeParse(cleaned.intent);
  if (!intentParsed.success) {
    return { scene: fallbackLivingScene(fallbackIntent), usedFallback: true, droppedSteps: 0 };
  }
  const intent = intentParsed.data;

  const rawSteps = Array.isArray(cleaned.steps) ? cleaned.steps : [];
  const validSteps: ChoreographyStep[] = [];
  let droppedSteps = 0;

  for (const rawStep of rawSteps) {
    if (validSteps.length >= MAX_SCENE_STEPS) {
      droppedSteps += 1;
      continue;
    }
    const step = sanitizeStep(rawStep);
    if (step) {
      validSteps.push(step);
    } else {
      droppedSteps += 1;
    }
  }

  if (validSteps.length === 0) {
    return {
      scene: fallbackLivingScene(intent),
      usedFallback: true,
      droppedSteps,
    };
  }

  const objects: PageObject[] = Array.isArray(cleaned.objects)
    ? cleaned.objects
        .map(sanitizeObject)
        .filter((o): o is PageObject => o !== null)
        .slice(0, 32)
    : [];

  const controls: SceneControl[] | undefined = Array.isArray(cleaned.controls)
    ? cleaned.controls
        .map(sanitizeControl)
        .filter((c): c is SceneControl => c !== null)
        .slice(0, 6)
    : undefined;

  const visualActionParsed = VisualActionSchema.safeParse(cleaned.visualAction);
  const titleStr = typeof cleaned.title === 'string' ? cleaned.title.trim().slice(0, 80) : '';
  const summaryStr =
    typeof cleaned.memorySummary === 'string' ? cleaned.memorySummary.trim().slice(0, 280) : '';

  const candidate: Record<string, unknown> = {
    version: 1,
    intent,
    visualAction: visualActionParsed.success ? visualActionParsed.data : 'replace',
    title: titleStr || 'Living Notebook Page',
    objects,
    steps: validSteps,
    memorySummary: summaryStr || titleStr || 'Animated a living notebook page.',
  };

  if (controls && controls.length > 0) {
    candidate.controls = controls;
  }
  if (cleaned.simulation === 'rlc_mna' || cleaned.simulation === 'none') {
    candidate.simulation = cleaned.simulation;
  }

  const finalCheck = LivingSceneSchema.safeParse(candidate);
  if (finalCheck.success) {
    return {
      scene: finalCheck.data,
      usedFallback: false,
      droppedSteps,
    };
  }

  return {
    scene: fallbackLivingScene(intent),
    usedFallback: true,
    droppedSteps,
  };
}
