import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { ChatTurnResponseSchema, parseVisualPayload, VisualStagePayloadSchema } from '../src/core/visualSchema';

describe('v0.3 Split-Stage Visual Contract (PBT)', () => {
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

  it('validates math_board and vector_vehicle chat turn responses cleanly', () => {
    const mathTurn = {
      reply: 'Easy. Move 4 across, divide by 2, x is 2.',
      feeling: 'effortlessly sharp',
      mood: 'confident',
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

    const carTurn = {
      reply: 'Cleaned up your sketch and dropped it on the hills.',
      feeling: 'hyped',
      mood: 'hype',
      visual: {
        kind: 'vector_vehicle',
        title: 'Redrawn Sports Car',
        mood: 'hype',
        vehicle: { style: 'sports', color: '#38bdf8', terrain: 'hills', speed: 'fast' },
      },
    };
    expect(ChatTurnResponseSchema.safeParse(carTurn).success).toBe(true);
  });
});
