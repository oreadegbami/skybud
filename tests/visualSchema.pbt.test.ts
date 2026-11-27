import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { ChatTurnResponseSchema, parseVisualPayload, VisualStagePayloadSchema } from '../src/core/visualSchema';
import { buildSleekCarMotionScene } from '../src/core/motionPresets';

describe('v0.4 Motion Scene & Split-Stage Visual Contract (PBT)', () => {
  it('never throws on arbitrary malformed visual payloads', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const res = parseVisualPayload(raw);
        if (res !== null) {
          expect(VisualStagePayloadSchema.safeParse(res).success).toBe(true);
        }
      }),
      { numRuns: 150 },
    );
  });

  it('validates math_board and bespoke borderless motion_scene chat responses', () => {
    const mathTurn = {
      reply: 'Move 4 across, divide by 2, x is 2.',
      feeling: 'effortlessly sharp',
      mood: 'confident',
      visualAction: 'replace',
      visual: {
        kind: 'math_board',
        title: 'Solving 2x + 4 = 8',
        mood: 'confident',
        mathSteps: [
          { label: 'Start', expression: '2x + 4 = 8' },
          { label: 'Answer', expression: 'x = 2', isFinal: true },
        ],
      },
    };
    expect(ChatTurnResponseSchema.safeParse(mathTurn).success).toBe(true);

    const motionCar = buildSleekCarMotionScene('#38bdf8', 'coupe');
    expect(VisualStagePayloadSchema.safeParse(motionCar).success).toBe(true);
    const carTurn = {
      reply: 'Redrew your coupe cleanly with smooth vector motion.',
      feeling: 'hyped',
      mood: 'hype',
      visualAction: 'replace',
      visual: motionCar,
    };
    expect(ChatTurnResponseSchema.safeParse(carTurn).success).toBe(true);
  });
});
