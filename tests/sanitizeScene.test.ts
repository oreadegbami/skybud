import { describe, it, expect } from 'vitest';
import { sanitizeLivingScene } from '../api/_lib/sanitizeScene';
import { LivingSceneSchema } from '../src/core/schema';

describe('api/_lib/sanitizeScene (v1.2 Universal Diagram & Null Guard)', () => {
  it('strips null optional fields, clamps out-of-range coords, and preserves drawDiagram + interact', () => {
    const messyGeminiJson = {
      version: 1,
      intent: 'explainer',
      visualAction: 'replace',
      title: 'Mitochondria & ATP',
      controls: null,
      objects: [
        { id: 'mito', label: 'Mitochondria', bbox: [-0.2, 0.1, 1.4, 0.5], role: 'diagram_part', params: null },
      ],
      steps: [
        {
          op: 'drawDiagram',
          title: 'Cellular Respiration',
          elements: [
            { kind: 'node', x: 0.25, y: 0.5, label: 'Glucose', shape: 'box', color: null },
            { kind: 'arrow', from: [0.35, 0.5], to: [0.65, 0.5], label: 'Glycolysis' },
            { kind: 'node', x: 0.75, y: 0.5, label: 'ATP Output', shape: 'pill' },
          ],
        },
        { op: 'interact', action: 'tap', x: 1.5, y: -0.2, durationMs: 50 },
        { op: 'mathStep', expression: 'C6H12O6 -> 36 ATP', morphFrom: null, morphTo: null, note: null },
        { op: 'bogus_hallucinated_op', foo: 'bar' },
        { op: 'speak', text: 'Mitochondria convert chemical energy into ATP.', caption: null },
      ],
      memorySummary: 'Explained cellular ATP production.',
    };

    const { scene, usedFallback } = sanitizeLivingScene(messyGeminiJson);
    expect(usedFallback).toBe(false);
    expect(LivingSceneSchema.safeParse(scene).success).toBe(true);
    // Bogus op filtered out while valid steps preserved
    expect(scene.steps.length).toBe(4);
    expect(scene.steps[0].op).toBe('drawDiagram');
    expect(scene.objects[0].bbox[0]).toBe(0);
    expect(scene.objects[0].bbox[2]).toBe(1);
  });

  it('returns usedFallback: true cleanly when steps are completely unusable', () => {
    const { scene, usedFallback } = sanitizeLivingScene({ title: 'Broken', steps: [{ op: 'nope' }] });
    expect(usedFallback).toBe(true);
    expect(LivingSceneSchema.safeParse(scene).success).toBe(true);
  });
});
