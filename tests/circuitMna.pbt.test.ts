import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { solveSeriesRlcMna } from '../src/sim/circuitMna';

describe('Series RLC MNA Circuit Solver Invariants (PBT)', () => {
  it('conserves Kirchhoff Current & Voltage Laws (< 1e-10) with zero NaN across 150 random circuits', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 48, noNaN: true }),
        fc.double({ min: 0.1, max: 100, noNaN: true }),
        fc.double({ min: 0.05, max: 5, noNaN: true }),
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        (voltage, resistance, inductance, capacitance) => {
          const trace = solveSeriesRlcMna({ voltage, resistance, inductance, capacitance, durationSec: 3, dt: 0.025 });
          expect(trace.maxKclResidual).toBeLessThan(1e-10);
          expect(trace.currentA.every(Number.isFinite)).toBe(true);
          expect(trace.vCap.every(Number.isFinite)).toBe(true);
        },
      ),
      { numRuns: 150 },
    );
  });
});
