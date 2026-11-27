import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { solveSeriesRlcMna } from '../src/sim/circuitMna';

const peak = (a: number[]) => Math.max(...a.map(Math.abs));

describe('Series RLC MNA physics properties (PBT)', () => {
  it('peak current never rises when resistance increases (monotonic damping)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 24, noNaN: true }),
        fc.double({ min: 0.3, max: 20, noNaN: true }),
        fc.double({ min: 1.05, max: 4, noNaN: true }),
        fc.double({ min: 0.2, max: 3, noNaN: true }),
        (voltage, r1, factor, capacitance) => {
          const base = { voltage, inductance: 0.65, capacitance, durationSec: 4, dt: 0.01 };
          const lo = solveSeriesRlcMna({ ...base, resistance: r1 });
          const hi = solveSeriesRlcMna({ ...base, resistance: r1 * factor });
          expect(peak(hi.currentA)).toBeLessThanOrEqual(peak(lo.currentA) * (1 + 1e-9) + 1e-12);
        },
      ),
      { numRuns: 80 },
    );
  });

  it('capacitor voltage converges to the source voltage at steady state', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 24, noNaN: true }),
        fc.double({ min: 0.5, max: 8, noNaN: true }),
        fc.double({ min: 0.2, max: 2, noNaN: true }),
        (voltage, resistance, capacitance) => {
          const L = 0.65;
          const tau = Math.max(resistance * capacitance, (2 * L) / resistance);
          const trace = solveSeriesRlcMna({
            voltage,
            resistance,
            inductance: L,
            capacitance,
            durationSec: Math.min(400, tau * 14 + 4),
            dt: 0.02,
          });
          const vEnd = trace.vCap[trace.vCap.length - 1];
          const iEnd = trace.currentA[trace.currentA.length - 1];
          expect(Math.abs(vEnd - voltage)).toBeLessThan(voltage * 0.01 + 1e-6);
          expect(Math.abs(iEnd)).toBeLessThan(0.01 * (voltage / resistance) + 1e-6);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('is linear in the source voltage (doubling V doubles every current sample)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 20, noNaN: true }),
        fc.double({ min: 0.2, max: 50, noNaN: true }),
        fc.double({ min: 0.1, max: 5, noNaN: true }),
        (voltage, resistance, capacitance) => {
          const base = { resistance, inductance: 0.65, capacitance, durationSec: 2, dt: 0.02 };
          const a = solveSeriesRlcMna({ ...base, voltage });
          const b = solveSeriesRlcMna({ ...base, voltage: voltage * 2 });
          a.currentA.forEach((ia, i) => expect(Math.abs(b.currentA[i] - 2 * ia)).toBeLessThan(1e-9 * (1 + Math.abs(ia))));
        },
      ),
      { numRuns: 60 },
    );
  });
});
