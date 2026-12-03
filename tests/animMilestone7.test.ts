import { describe, it, expect } from 'vitest';
import {
  buildTimelineSpec,
  computeTimelineSyncedParams,
  evaluateSimulationMetrics,
  getDefaultSimParams,
  isFeatureEnabledForMode,
  solveSeriesRlcTransient,
} from '../src/anim';

describe('Animation Engine Milestone 7 — Side-by-Side Live Simulation Layer (Ultra Interactive)', () => {
  it('computes exact analytic derivative and definite integral metrics in Calculus Lab', () => {
    const m = evaluateSimulationMetrics('calculus_tangent', { x0: 2.0, coeff: 1.5, bins: 8 });
    // f(x) = 1.5 * x^2 -> f(2) = 6, f'(2) = 6, integral_0^2 = 1.5 * 8 / 3 = 4
    expect(m.values.fx).toBeCloseTo(6.0, 5);
    expect(m.values.derivative).toBeCloseTo(6.0, 5);
    expect(m.values.integral).toBeCloseTo(4.0, 5);
  });

  it('solves Series RLC MNA transient with exact KCL conservation and classifies damping regimes', () => {
    const under = solveSeriesRlcTransient({
      voltage: 12,
      resistance: 0.8,
      inductance: 1.0,
      capacitance: 1.0,
    });
    expect(under.regime).toBe('Underdamped');
    expect(under.dampingRatio).toBeCloseTo(0.4, 4);
    expect(under.maxKclResidual).toBeLessThan(1e-12);

    const over = solveSeriesRlcTransient({
      voltage: 12,
      resistance: 5.0,
      inductance: 1.0,
      capacitance: 1.0,
    });
    expect(over.regime).toBe('Overdamped');
    expect(over.dampingRatio).toBeCloseTo(2.5, 4);
    expect(over.maxKclResidual).toBeLessThan(1e-12);
  });

  it('transitions Cell ATP Flux from aerobic (36 ATP) to anaerobic (2 ATP) when oxygen drops', () => {
    const aerobic = evaluateSimulationMetrics('cell_atp_cycle', { glucose: 2.0, oxygen: 1.0 });
    expect(aerobic.values.atpPerGlucose).toBeCloseTo(36, 2);
    expect(String(aerobic.values.pathway)).toContain('Aerobic');

    const anaerobic = evaluateSimulationMetrics('cell_atp_cycle', { glucose: 2.0, oxygen: 0.1 });
    expect(anaerobic.values.atpPerGlucose).toBe(2);
    expect(String(anaerobic.values.pathway)).toContain('Anaerobic');
  });

  it('detects constructive (0 deg) vs destructive (180 deg) interference in Wave Superposition', () => {
    const constructive = evaluateSimulationMetrics('wave_interference', { freqRatio: 1.0, phaseDeg: 0 });
    expect(constructive.values.interferenceType).toBe('Constructive');
    expect(Number(constructive.values.peakAmplitude)).toBeGreaterThan(1.9);

    const destructive = evaluateSimulationMetrics('wave_interference', { freqRatio: 1.0, phaseDeg: 180 });
    expect(destructive.values.interferenceType).toBe('Destructive');
    expect(Number(destructive.values.peakAmplitude)).toBeLessThan(0.05);
  });

  it('couples simulation sweeps to timeline progress and gates live_sim strictly to Ultra mode', () => {
    expect(isFeatureEnabledForMode('ultra', 'live_sim')).toBe(true);
    expect(isFeatureEnabledForMode('pro', 'live_sim')).toBe(false);
    expect(isFeatureEnabledForMode('plus', 'live_sim')).toBe(false);

    const base = getDefaultSimParams('calculus_tangent');
    const early = computeTimelineSyncedParams('calculus_tangent', base, 0.0);
    const late = computeTimelineSyncedParams('calculus_tangent', base, 1.0);
    expect(late.x0).toBeGreaterThan(early.x0);

    const spec = buildTimelineSpec({
      mode: 'ultra',
      title: 'Ultra Calculus + Split Sim',
      simulation: {
        preset: 'calculus_tangent',
        dockedSideBySide: true,
        syncWithTimeline: true,
        initialParams: { coeff: 1.2 },
      },
      beats: [
        {
          durationMs: 1200,
          action: { type: 'equation_step', expression: "f'(x) = 2.4x", isFinal: true },
        },
      ],
    });
    expect(spec.simulation.preset).toBe('calculus_tangent');
    expect(spec.simulation.initialParams?.coeff).toBe(1.2);
  });
});
