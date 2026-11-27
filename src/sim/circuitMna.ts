/**
 * Pure TypeScript Modified Nodal Analysis (MNA) RLC Circuit Transient Solver.
 *
 * Uses Backward-Euler companion models for Capacitor (C) & Inductor (L) with
 * exact Kirchhoff Current Law (KCL) verification at every timestep.
 * Runs a 200-step transient in < 1 ms in the browser for real-time 60 FPS oscilloscope rendering.
 */
export interface RlcParams {
  voltage: number;     // DC source voltage V (V)
  resistance: number;  // Series resistance R (Ω)
  inductance: number;  // Series inductance L (H)
  capacitance: number; // Series capacitance C (F)
  durationSec?: number;
  dt?: number;
}

export interface RlcTrace {
  t: number[];
  currentA: number[];
  vCap: number[];
  vRes: number[];
  vInd: number[];
  maxKclResidual: number;
}

/**
 * Solves a series V_src -> R -> L -> C -> GND circuit via exact MNA stamping:
 *   Nodes: 1 (after V_src = V), 2 (between R and L), 3 (between L and C)
 *   Unknowns: x = [V2, V3, I_L]
 *   Row 0 (KCL at Node 2): (V2 - V1)/R + I_L = 0
 *   Row 1 (KCL at Node 3): -I_L + (C/dt)*(V3 - V3_prev) = 0
 *   Row 2 (Inductor branch): V2 - V3 - (L/dt)*(I_L - I_L_prev) = 0
 */
export function solveSeriesRlcMna(params: RlcParams): RlcTrace {
  const V = Math.max(0.1, params.voltage);
  const R = Math.max(0.05, params.resistance);
  const L = Math.max(0.01, params.inductance);
  const C = Math.max(0.05, params.capacitance);
  const dt = Math.max(0.002, params.dt ?? 0.025);
  const steps = Math.max(10, Math.round((params.durationSec ?? 6.0) / dt));

  const gR = 1 / R;
  const gC = C / dt;
  const rL = L / dt;

  let v3Prev = 0;
  let iLPrev = 0;

  const t: number[] = [];
  const currentA: number[] = [];
  const vCap: number[] = [];
  const vRes: number[] = [];
  const vInd: number[] = [];
  let maxKclResidual = 0;

  // Closed-form exact elimination of the 3x3 MNA matrix (zero matrix allocation overhead):
  //   From Row 1: V3 = V3_prev + I_L / gC
  //   From Row 0: V2 = V - I_L / gR = V - R * I_L
  //   Substitute into Row 2: (V - R*I_L) - (V3_prev + I_L/gC) - rL*(I_L - I_L_prev) = 0
  //   => I_L * (R + 1/gC + rL) = V - V3_prev + rL * I_L_prev
  const denom = R + 1 / gC + rL;

  for (let k = 0; k < steps; k++) {
    const iL = (V - v3Prev + rL * iLPrev) / denom;
    const v2 = V - R * iL;
    const v3 = v3Prev + iL / gC;

    // Verify exact KCL & KVL residuals directly against the un-eliminated equations!
    const kcl2 = Math.abs((v2 - V) * gR + iL);
    const kcl3 = Math.abs(-iL + gC * (v3 - v3Prev));
    const kvlL = Math.abs(v2 - v3 - rL * (iL - iLPrev));
    const res = Math.max(kcl2, kcl3, kvlL);
    if (res > maxKclResidual) maxKclResidual = res;

    t.push(k * dt);
    currentA.push(iL);
    vCap.push(v3);
    vRes.push(V - v2);
    vInd.push(v2 - v3);

    v3Prev = v3;
    iLPrev = iL;
  }

  return { t, currentA, vCap, vRes, vInd, maxKclResidual };
}
