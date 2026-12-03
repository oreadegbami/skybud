import { describe, it, expect } from 'vitest';
import { LivingSceneSchema } from '../src/core/schema';
import { sanitizeScene, stripNullishDeep } from '../api/_lib/sanitizeScene';

describe('sanitizeScene pre-validation pipeline', () => {
  it('passes valid v1.1 scenes untouched', () => {
    const valid = {
      version: 1,
      intent: 'explainer',
      visualAction: 'replace',
      title: 'Linear Equation',
      objects: [{ id: 'eq1', label: '2x + 4 = 8', bbox: [0.1, 0.2, 0.6, 0.2], role: 'equation' }],
      steps: [
        { op: 'walkTo', x: 0.3, y: 0.7, durationMs: 800 },
        { op: 'interact', action: 'push', x: 0.4, y: 0.5, targetId: 'eq1', durationMs: 600 },
        { op: 'mathStep', expression: '2x = 4', morphFrom: '2x + 4 = 8', morphTo: '2x = 4', focusX: 0.5 },
        { op: 'speak', text: 'Subtract 4 from both sides.' },
      ],
      simulation: 'none',
      memorySummary: 'Solved 2x + 4 = 8.',
    };
    const res = sanitizeScene(valid);
    expect(res.usedFallback).toBe(false);
    expect(res.droppedSteps).toBe(0);
    expect(LivingSceneSchema.safeParse(res.scene).success).toBe(true);
    expect(res.scene.steps).toHaveLength(4);
  });

  it('recursively strips null and undefined values so optional fields validate', () => {
    const stripped = stripNullishDeep({
      a: 1,
      b: null,
      c: undefined,
      nested: { x: 'ok', y: null, arr: [1, null, undefined, 2] },
    });
    expect(stripped).toEqual({ a: 1, nested: { x: 'ok', arr: [1, 2] } });

    const withNulls = {
      version: 1,
      intent: 'explainer',
      title: 'Nulls',
      objects: [],
      steps: [
        { op: 'mathStep', expression: 'x = 2', label: null, strike: undefined, morphFrom: null, focusX: 0.5 },
        { op: 'speak', text: 'Done', caption: null, highlightTargetId: null },
      ],
      controls: null,
      memorySummary: 'Handled nulls.',
    };
    const res = sanitizeScene(withNulls);
    expect(res.usedFallback).toBe(false);
    expect(res.scene.steps).toHaveLength(2);
  });

  it('rejects invalid and legacy intents via safe fallback without converting them', () => {
    for (const legacyIntent of ['circuit', 'toybox', 'journal_card', 'study_note', 'unknown_mode']) {
      const res = sanitizeScene(
        {
          version: 1,
          intent: legacyIntent,
          title: 'Legacy',
          objects: [],
          steps: [{ op: 'speak', text: 'Hi' }],
          memorySummary: 'Legacy',
        },
        'explainer',
      );
      expect(res.usedFallback).toBe(true);
      expect(res.scene.intent).toBe('explainer');
      expect(LivingSceneSchema.safeParse(res.scene).success).toBe(true);
    }
  });

  it('discards unsupported and legacy operations without silently converting them', () => {
    const res = sanitizeScene({
      version: 1,
      intent: 'story_scene',
      title: 'Mixed Steps',
      objects: [{ id: 'obj1', label: 'Stickman', bbox: [0.2, 0.2, 0.4, 0.4], role: 'character' }],
      steps: [
        { op: 'mountVehicle', vehicleId: 'veh_1' },
        { op: 'pointAt', targetId: 'obj1', label: 'Legacy' },
        { op: 'rawSvg', path: 'M0 0 L10 10' },
        { op: 'speak', text: 'Valid narration survives.' },
      ],
      memorySummary: 'Filtered unsupported ops.',
    });
    expect(res.usedFallback).toBe(false);
    expect(res.droppedSteps).toBe(3);
    expect(res.scene.steps).toHaveLength(1);
    expect(res.scene.steps[0].op).toBe('speak');
  });

  it('clamps out-of-range coordinates, bounding boxes, and durations to schema bounds', () => {
    const res = sanitizeScene({
      version: 1,
      intent: 'explainer',
      title: 'Clamped',
      objects: [{ id: 'o1', label: 'Box', bbox: [-0.5, 1.8, 0, 2.5], role: 'diagram_part' }],
      steps: [
        { op: 'camera', zoom: 5, panX: -2, panY: 2, durationMs: 50 },
        { op: 'walkTo', x: -0.3, y: 1.7, durationMs: 99999 },
        { op: 'interact', action: 'tap', x: 2, y: -1, durationMs: 10 },
        { op: 'mathStep', expression: 'x = 1', focusX: 1.4 },
      ],
      memorySummary: 'Clamped coords.',
    });
    expect(res.usedFallback).toBe(false);
    expect(res.scene.objects[0].bbox).toEqual([0, 1, 0.01, 1]);
    expect(res.scene.steps[0]).toMatchObject({ op: 'camera', zoom: 2.2, panX: -0.4, panY: 0.4, durationMs: 200 });
    expect(res.scene.steps[1]).toMatchObject({ op: 'walkTo', x: 0, y: 1, durationMs: 10000 });
    expect(res.scene.steps[2]).toMatchObject({ op: 'interact', x: 1, y: 0, durationMs: 150 });
    expect(res.scene.steps[3]).toMatchObject({ op: 'mathStep', focusX: 1 });
  });

  it('caps steps at 36 and drops excess steps', () => {
    const steps = Array.from({ length: 42 }, (_, i) => ({ op: 'speak', text: `Line ${i}` }));
    const res = sanitizeScene({
      version: 1,
      intent: 'explainer',
      title: 'Long Scene',
      objects: [],
      steps,
      memorySummary: 'Long scene.',
    });
    expect(res.usedFallback).toBe(false);
    expect(res.scene.steps).toHaveLength(36);
    expect(res.droppedSteps).toBe(6);
  });

  it('drops steps with invalid numeric types (NaN, Infinity, strings) and malformed nested objects', () => {
    const res = sanitizeScene({
      version: 1,
      intent: 'explainer',
      title: 'Malformed Numbers',
      objects: [
        null,
        { id: 'bad_role', label: 'Bad', bbox: [0.1, 0.1, 0.2, 0.2], role: 'vehicle' },
        { id: 'bad_bbox', label: 'BadBbox', bbox: ['x', 0.1, 0.2, 0.2], role: 'subject' },
        { id: 'good', label: 'Good', bbox: [0.1, 0.1, 0.2, 0.2], role: 'subject' },
      ],
      steps: [
        { op: 'walkTo', x: Number.NaN, y: 0.5 },
        { op: 'walkTo', x: 'left', y: 0.5 },
        { op: 'flow', path: [[0.1, 0.1]] }, // too short (< 2 points)
        { op: 'speak', text: 'Only valid step' },
      ],
      memorySummary: 'Dropped malformed.',
    });
    expect(res.usedFallback).toBe(false);
    expect(res.droppedSteps).toBe(3);
    expect(res.scene.objects).toHaveLength(1);
    expect(res.scene.objects[0].id).toBe('good');
    expect(res.scene.steps).toHaveLength(1);
  });

  it('truncates oversized strings to schema limits', () => {
    const longText = 'a'.repeat(500);
    const res = sanitizeScene({
      version: 1,
      intent: 'character',
      title: 't'.repeat(120),
      objects: [],
      steps: [{ op: 'speak', text: longText, caption: 'c'.repeat(200) }],
      memorySummary: 'm'.repeat(350),
    });
    expect(res.usedFallback).toBe(false);
    expect(res.scene.title.length).toBe(80);
    expect(res.scene.memorySummary.length).toBe(280);
    expect(res.scene.steps[0].op).toBe('speak');
    if (res.scene.steps[0].op === 'speak') {
      expect(res.scene.steps[0].text.length).toBe(400);
      expect(res.scene.steps[0].caption?.length).toBe(140);
    }
  });

  it('falls back safely when no valid steps remain or root payload is malformed', () => {
    const noSteps = sanitizeScene({
      version: 1,
      intent: 'story_scene',
      title: 'Empty',
      objects: [],
      steps: [{ op: 'pointAt', targetId: 'x' }],
      memorySummary: 'None',
    });
    expect(noSteps.usedFallback).toBe(true);
    expect(noSteps.scene.intent).toBe('story_scene');
    expect(noSteps.scene.steps.length).toBeGreaterThan(0);
    expect(LivingSceneSchema.safeParse(noSteps.scene).success).toBe(true);

    for (const badRoot of [null, undefined, 'string', 42, []]) {
      const res = sanitizeScene(badRoot, 'explainer');
      expect(res.usedFallback).toBe(true);
      expect(LivingSceneSchema.safeParse(res.scene).success).toBe(true);
    }
  });
});
