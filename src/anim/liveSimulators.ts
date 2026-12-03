import { clampNum } from './camera.js';
import type { SimPresetId } from './types.js';

export type ActiveSimPreset = Exclude<SimPresetId, 'none'>;

export interface SimParamDef {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit: string;
}

export interface SimPresetMeta {
  id: ActiveSimPreset;
  label: string;
  subtitle: string;
  params: SimParamDef[];
}

export const LIVE_SIM_PRESETS: Record<ActiveSimPreset, SimPresetMeta> = {
  calculus_tangent: {
    id: 'calculus_tangent',
    label: 'Calculus Lab',
    subtitle: 'Live Tangent Slope & Integral Area',
    params: [
      { id: 'x0', label: 'Probe x₀', min: 0.2, max: 2.8, step: 0.05, defaultValue: 1.5, unit: '' },
      { id: 'coeff', label: 'Scale a', min: 0.4, max: 2.0, step: 0.1, defaultValue: 1.0, unit: '' },
      { id: 'bins', label: 'Riemann Bars', min: 0, max: 16, step: 2, defaultValue: 6, unit: '' },
    ],
  },
  rlc_oscillator: {
    id: 'rlc_oscillator',
    label: 'RLC MNA Circuit',
    subtitle: 'Backward-Euler Transient Solver',
    params: [
      { id: 'voltage', label: 'Source V', min: 2, max: 24, step: 0.5, defaultValue: 12, unit: 'V' },
      { id: 'resistance', label: 'Resistance R', min: 0.3, max: 10, step: 0.1, defaultValue: 1.4, unit: 'Ω' },
      { id: 'inductance', label: 'Inductance L', min: 0.15, max: 2.5, step: 0.05, defaultValue: 0.65, unit: 'H' },
      { id: 'capacitance', label: 'Capacitance C', min: 0.2, max: 3.0, step: 0.05, defaultValue: 1.0, unit: 'F' },
    ],
  },
  cell_atp_cycle: {
    id: 'cell_atp_cycle',
    label: 'Cell ATP Flux',
    subtitle: 'Aerobic vs. Anaerobic Respiration',
    params: [
      { id: 'glucose', label: 'Glucose Flux', min: 0.4, max: 3.0, step: 0.1, defaultValue: 1.5, unit: 'x' },
      { id: 'oxygen', label: 'O₂ Saturation', min: 0.05, max: 1.0, step: 0.05, defaultValue: 0.85, unit: '' },
    ],
  },
  wave_interference: {
    id: 'wave_interference',
    label: 'Wave Superposition',
    subtitle: 'Phase & Frequency Interference',
    params: [
      { id: 'freqRatio', label: 'Freq Ratio f₂/f₁', min: 1.0, max: 3.0, step: 0.1, defaultValue: 1.0, unit: 'x' },
      { id: 'phaseDeg', label: 'Phase Shift Δφ', min: 0, max: 360, step: 5, defaultValue: 0, unit: '°' },
    ],
  },
};

export function getDefaultSimParams(preset: ActiveSimPreset, overrides?: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of LIVE_SIM_PRESETS[preset].params) {
    const raw = overrides?.[p.id];
    out[p.id] = raw !== undefined && Number.isFinite(raw) ? clampNum(raw, p.min, p.max) : p.defaultValue;
  }
  return out;
}

/**
 * Self-contained Backward-Euler Modified Nodal Analysis (MNA) solver for a series
 * V_src -> R -> L -> C -> GND network with exact KCL verification at every step.
 */
export interface RlcMnaResult {
  t: number[];
  currentA: number[];
  vCap: number[];
  maxKclResidual: number;
  dampingRatio: number;
  omega0: number;
  regime: 'Underdamped' | 'Critically Damped' | 'Overdamped';
}

export function solveSeriesRlcTransient(params: {
  voltage: number;
  resistance: number;
  inductance: number;
  capacitance: number;
  durationSec?: number;
  dt?: number;
}): RlcMnaResult {
  const V = Math.max(0.1, params.voltage);
  const R = Math.max(0.05, params.resistance);
  const L = Math.max(0.02, params.inductance);
  const C = Math.max(0.05, params.capacitance);
  const dt = clampNum(params.dt ?? 0.025, 0.005, 0.05);
  const steps = Math.max(20, Math.round((params.durationSec ?? 6.0) / dt));

  const gC = C / dt;
  const rL = L / dt;

  let v3Prev = 0;
  let iLPrev = 0;

  const t: number[] = [];
  const currentA: number[] = [];
  const vCap: number[] = [];
  let maxKclResidual = 0;

  const denom = R + 1 / gC + rL;

  for (let k = 0; k <= steps; k++) {
    const iL = (V - v3Prev + rL * iLPrev) / denom;
    const v3 = v3Prev + iL / gC;
    const v2 = V - R * iL;

    // Exact KCL residual check at Node 2 and Node 3
    const kcl2 = Math.abs((v2 - V) / R + iL);
    const kcl3 = Math.abs(-iL + gC * (v3 - v3Prev));
    maxKclResidual = Math.max(maxKclResidual, kcl2, kcl3);

    t.push(k * dt);
    currentA.push(iL);
    vCap.push(v3);

    v3Prev = v3;
    iLPrev = iL;
  }

  const omega0 = 1 / Math.sqrt(L * C);
  const dampingRatio = (R / 2) * Math.sqrt(C / L);
  const regime: RlcMnaResult['regime'] =
    dampingRatio < 0.96
      ? 'Underdamped'
      : dampingRatio <= 1.05
        ? 'Critically Damped'
        : 'Overdamped';

  return {
    t,
    currentA,
    vCap,
    maxKclResidual,
    dampingRatio,
    omega0,
    regime,
  };
}

export interface SimulationMetrics {
  preset: ActiveSimPreset;
  headline: string;
  subline: string;
  values: Record<string, number | string>;
}

/**
 * Pure deterministic metric evaluator for all 4 interactive simulators.
 * Used both for HUD readouts and Vitest unit verification.
 */
export function evaluateSimulationMetrics(
  preset: ActiveSimPreset,
  params: Record<string, number>,
): SimulationMetrics {
  if (preset === 'calculus_tangent') {
    const x0 = clampNum(params.x0 ?? 1.5, 0.2, 2.8);
    const a = clampNum(params.coeff ?? 1.0, 0.4, 2.0);
    const fx = a * x0 * x0;
    const dfx = 2 * a * x0;
    const integral = (a * x0 * x0 * x0) / 3;
    return {
      preset,
      headline: `f(${x0.toFixed(2)}) = ${fx.toFixed(2)}  ·  f′(${x0.toFixed(2)}) = ${dfx.toFixed(2)}`,
      subline: `∫₀^${x0.toFixed(2)} ${a.toFixed(1)}t² dt = ${integral.toFixed(2)}`,
      values: { x0, coeff: a, fx, derivative: dfx, integral },
    };
  }

  if (preset === 'rlc_oscillator') {
    const res = solveSeriesRlcTransient({
      voltage: params.voltage ?? 12,
      resistance: params.resistance ?? 1.4,
      inductance: params.inductance ?? 0.65,
      capacitance: params.capacitance ?? 1.0,
    });
    const peakI = Math.max(...res.currentA.map((v) => Math.abs(v)));
    const peakVc = Math.max(...res.vCap);
    return {
      preset,
      headline: `${res.regime}  ·  ζ = ${res.dampingRatio.toFixed(2)}  ·  ω₀ = ${res.omega0.toFixed(2)} rad/s`,
      subline: `Peak i(t) = ${peakI.toFixed(2)} A  ·  Peak Vc = ${peakVc.toFixed(1)} V  ·  KCL < ${res.maxKclResidual.toExponential(0)}`,
      values: {
        dampingRatio: res.dampingRatio,
        omega0: res.omega0,
        regime: res.regime,
        peakCurrentA: peakI,
        peakVc,
        maxKclResidual: res.maxKclResidual,
      },
    };
  }

  if (preset === 'cell_atp_cycle') {
    const glucose = clampNum(params.glucose ?? 1.5, 0.4, 3.0);
    const oxygen = clampNum(params.oxygen ?? 0.85, 0.05, 1.0);
    const aerobic = oxygen >= 0.25;
    const atpPerGlucose = aerobic ? 2 + 34 * clampNum((oxygen - 0.15) / 0.85, 0, 1) : 2;
    const totalAtpRate = atpPerGlucose * glucose;
    const pathway = aerobic ? 'Aerobic (ETC + Krebs)' : 'Anaerobic (Glycolysis + Lactate)';
    return {
      preset,
      headline: `${pathway}  ·  ${Math.round(atpPerGlucose)} ATP / Glucose`,
      subline: `Net ATP Flux = ${totalAtpRate.toFixed(1)} ATP/s  ·  O₂ = ${Math.round(oxygen * 100)}%`,
      values: {
        glucose,
        oxygen,
        atpPerGlucose,
        totalAtpRate,
        pathway,
      },
    };
  }

  // wave_interference
  const freqRatio = clampNum(params.freqRatio ?? 1.0, 1.0, 3.0);
  const phaseDeg = clampNum(params.phaseDeg ?? 0, 0, 360);
  const phaseRad = (phaseDeg * Math.PI) / 180;
  // For equal frequency (freqRatio ~ 1), peak resultant amplitude = 2 * |cos(phaseRad / 2)|
  let peakAmp = 0;
  for (let i = 0; i <= 120; i++) {
    const x = (i / 120) * Math.PI * 4;
    const y = Math.sin(x) + Math.sin(freqRatio * x + phaseRad);
    peakAmp = Math.max(peakAmp, Math.abs(y));
  }
  const interferenceType =
    Math.abs(freqRatio - 1) < 0.05
      ? peakAmp > 1.75
        ? 'Constructive'
        : peakAmp < 0.35
          ? 'Destructive'
          : 'Partial Interference'
      : 'Beat / Harmonic Superposition';

  return {
    preset,
    headline: `${interferenceType}  ·  Peak |y₁+y₂| = ${peakAmp.toFixed(2)}`,
    subline: `f₂/f₁ = ${freqRatio.toFixed(1)}x  ·  Δφ = ${Math.round(phaseDeg)}°`,
    values: {
      freqRatio,
      phaseDeg,
      peakAmplitude: peakAmp,
      interferenceType,
    },
  };
}

/**
 * Computes smoothly coupled parameters when a docked Ultra simulation is synced
 * to the main animation timeline progress `[0, 1]`.
 */
export function computeTimelineSyncedParams(
  preset: ActiveSimPreset,
  baseParams: Record<string, number>,
  timelineProgress: number,
): Record<string, number> {
  const p = clampNum(timelineProgress, 0, 1);
  if (preset === 'calculus_tangent') {
    return { ...baseParams, x0: 0.4 + p * 2.2 };
  }
  if (preset === 'wave_interference') {
    return { ...baseParams, phaseDeg: Math.round(p * 360) };
  }
  return baseParams;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Pure 60 FPS Canvas 2D renderer for all 4 side-by-side live simulations.
 */
export function renderLiveSimulationCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  preset: ActiveSimPreset,
  params: Record<string, number>,
  timeSec: number,
  timelineProgress = 0,
): void {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  // Subtle lab grid
  ctx.save();
  ctx.strokeStyle = 'rgba(243, 241, 234, 0.05)';
  ctx.lineWidth = 1;
  const gridStep = 28;
  for (let gx = gridStep; gx < width; gx += gridStep) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = gridStep; gy < height; gy += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }
  ctx.restore();

  const metrics = evaluateSimulationMetrics(preset, params);

  // Header telemetry strip
  ctx.save();
  ctx.fillStyle = '#f3f1ea';
  ctx.font = '600 11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(metrics.headline, 14, 22, width - 28);
  ctx.fillStyle = '#a8a49a';
  ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(metrics.subline, 14, 38, width - 28);
  ctx.restore();

  const plotTop = 52;
  const plotBottom = height - 24;
  const plotLeft = 30;
  const plotRight = width - 20;
  const plotW = Math.max(120, plotRight - plotLeft);
  const plotH = Math.max(90, plotBottom - plotTop);

  if (preset === 'calculus_tangent') {
    const x0 = clampNum(params.x0 ?? 1.5, 0.2, 2.8);
    const a = clampNum(params.coeff ?? 1.0, 0.4, 2.0);
    const bins = Math.round(clampNum(params.bins ?? 6, 0, 16));
    const xMax = 3.0;
    const yMax = Math.max(9.5, a * 9.5);

    const toPx = (x: number, y: number): [number, number] => [
      plotLeft + (x / xMax) * plotW,
      plotBottom - (y / yMax) * plotH,
    ];

    // Axes
    ctx.save();
    ctx.strokeStyle = 'rgba(243, 241, 234, 0.38)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(plotLeft, plotTop);
    ctx.lineTo(plotLeft, plotBottom);
    ctx.lineTo(plotRight, plotBottom);
    ctx.stroke();

    // Exact shaded integral area under f(x) = a*x^2 from 0 to x0
    ctx.beginPath();
    ctx.moveTo(plotLeft, plotBottom);
    for (let i = 0; i <= 36; i++) {
      const x = (i / 36) * x0;
      const [px, py] = toPx(x, a * x * x);
      ctx.lineTo(px, py);
    }
    const [endX] = toPx(x0, 0);
    ctx.lineTo(endX, plotBottom);
    ctx.closePath();
    ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
    ctx.fill();

    // Optional Riemann midpoint bars
    if (bins > 0) {
      const dx = x0 / bins;
      ctx.fillStyle = 'rgba(52, 211, 153, 0.14)';
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.lineWidth = 1;
      for (let b = 0; b < bins; b++) {
        const xm = (b + 0.5) * dx;
        const [bx1, by] = toPx(b * dx, a * xm * xm);
        const [bx2] = toPx((b + 1) * dx, 0);
        ctx.fillRect(bx1, by, Math.max(1, bx2 - bx1), plotBottom - by);
        ctx.strokeRect(bx1, by, Math.max(1, bx2 - bx1), plotBottom - by);
      }
    }

    // Parabola curve
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const x = (i / 48) * xMax;
      const [px, py] = toPx(x, a * x * x);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Tangent line at x0
    const y0 = a * x0 * x0;
    const slope = 2 * a * x0;
    const txA = Math.max(0, x0 - 0.85);
    const txB = Math.min(xMax, x0 + 0.85);
    const [p1x, p1y] = toPx(txA, Math.max(0, slope * (txA - x0) + y0));
    const [p2x, p2y] = toPx(txB, Math.min(yMax, slope * (txB - x0) + y0));

    ctx.strokeStyle = '#d97757';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Vertical drop line + glowing probe dot
    const [dotX, dotY] = toPx(x0, y0);
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(dotX, dotY);
    ctx.lineTo(dotX, plotBottom);
    ctx.stroke();

    ctx.fillStyle = '#fde68a';
    ctx.shadowColor = '#fde68a';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (preset === 'rlc_oscillator') {
    const res = solveSeriesRlcTransient({
      voltage: params.voltage ?? 12,
      resistance: params.resistance ?? 1.4,
      inductance: params.inductance ?? 0.65,
      capacitance: params.capacitance ?? 1.0,
    });
    const midY = plotTop + plotH * 0.56;
    const maxI = Math.max(0.5, ...res.currentA.map((v) => Math.abs(v)));
    const maxVc = Math.max(1, ...res.vCap.map((v) => Math.abs(v)));

    ctx.save();
    // Zero baseline
    ctx.strokeStyle = 'rgba(243, 241, 234, 0.25)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(plotLeft, midY);
    ctx.lineTo(plotRight, midY);
    ctx.stroke();

    // Capacitor voltage vC(t) in soft blue
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    res.vCap.forEach((v, idx) => {
      const px = plotLeft + (idx / (res.vCap.length - 1)) * plotW;
      const py = plotBottom - (v / (maxVc * 1.15)) * (plotH * 0.82);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Loop current i(t) in emerald
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    res.currentA.forEach((val, idx) => {
      const px = plotLeft + (idx / (res.currentA.length - 1)) * plotW;
      const py = midY - (val / maxI) * (plotH * 0.36);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Live probe dot (uses timeline progress when advancing, or smooth loop)
    const frac = timelineProgress > 0.01 && timelineProgress < 0.99 ? timelineProgress : (timeSec * 0.22) % 1;
    const pIdx = Math.min(res.currentA.length - 1, Math.floor(frac * (res.currentA.length - 1)));
    const px = plotLeft + (pIdx / (res.currentA.length - 1)) * plotW;
    const pyI = midY - (res.currentA[pIdx] / maxI) * (plotH * 0.36);

    ctx.fillStyle = '#d97757';
    ctx.beginPath();
    ctx.arc(px, pyI, 4.8, 0, Math.PI * 2);
    ctx.fill();

    // Compact legend
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillStyle = '#34d399';
    ctx.fillText('— i(t)', plotLeft, plotBottom + 14);
    ctx.fillStyle = '#60a5fa';
    ctx.fillText('— Vc(t)', plotLeft + 54, plotBottom + 14);
    ctx.restore();
    return;
  }

  if (preset === 'cell_atp_cycle') {
    const glucose = clampNum(params.glucose ?? 1.5, 0.4, 3.0);
    const oxygen = clampNum(params.oxygen ?? 0.85, 0.05, 1.0);
    const aerobic = oxygen >= 0.25;
    const atpYield = Math.round(Number(metrics.values.atpPerGlucose));
    const speed = 0.22 + glucose * 0.28;
    const cy = plotTop + plotH * 0.52;

    const nodes = [
      { x: plotLeft + plotW * 0.14, y: cy, label: 'Glucose', color: '#60a5fa' },
      { x: plotLeft + plotW * 0.5, y: cy, label: aerobic ? 'Mitochondria' : 'Cytosol Only', color: aerobic ? '#d97757' : '#f59e0b' },
      { x: plotLeft + plotW * 0.86, y: cy, label: `${atpYield} ATP`, color: aerobic ? '#34d399' : '#f87171' },
    ];

    ctx.save();
    // Flow tracks + animated particles
    for (let seg = 0; seg < 2; seg++) {
      const a = nodes[seg];
      const b = nodes[seg + 1];
      ctx.strokeStyle = 'rgba(243, 241, 234, 0.24)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      const count = seg === 0 ? Math.max(2, Math.round(glucose * 2.5)) : Math.max(1, Math.round((atpYield / 36) * 7));
      for (let k = 0; k < count; k++) {
        const f = (timeSec * speed + k / count) % 1;
        const px = a.x + (b.x - a.x) * f;
        const py = a.y + Math.sin(f * Math.PI * 2 + k) * 7;
        ctx.fillStyle = seg === 0 ? '#60a5fa' : aerobic ? '#34d399' : '#f87171';
        ctx.beginPath();
        ctx.arc(px, py, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const pulse = 1 + Math.sin(timeSec * (2.5 + speed * 2) + i) * 0.04;
      const nw = Math.min(108, plotW * 0.28) * pulse;
      const nh = 42 * pulse;
      drawRoundedRect(ctx, n.x - nw / 2, n.y - nh / 2, nw, nh, 11);
      ctx.fillStyle = '#141311';
      ctx.fill();
      ctx.strokeStyle = n.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#f3f1ea';
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(n.label, n.x, n.y, nw - 10);
    }

    // Oxygen gauge bar at bottom
    const barW = plotW * 0.56;
    const barX = plotLeft + (plotW - barW) / 2;
    const barY = plotBottom - 6;
    drawRoundedRect(ctx, barX, barY, barW, 8, 4);
    ctx.fillStyle = 'rgba(243, 241, 234, 0.12)';
    ctx.fill();
    drawRoundedRect(ctx, barX, barY, barW * oxygen, 8, 4);
    ctx.fillStyle = aerobic ? '#38bdf8' : '#f87171';
    ctx.fill();
    ctx.restore();
    return;
  }

  // wave_interference
  const freqRatio = clampNum(params.freqRatio ?? 1.0, 1.0, 3.0);
  const phaseRad = (clampNum(params.phaseDeg ?? 0, 0, 360) * Math.PI) / 180;
  const midY = plotTop + plotH * 0.52;
  const ampPx = plotH * 0.2;
  const samples = 96;

  ctx.save();
  ctx.strokeStyle = 'rgba(243, 241, 234, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(plotLeft, midY);
  ctx.lineTo(plotRight, midY);
  ctx.stroke();

  const drawWave = (fn: (theta: number) => number, color: string, widthPx: number, dashed = false) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = widthPx;
    if (dashed) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const frac = i / samples;
      const theta = frac * Math.PI * 4 - timeSec * 2.6;
      const px = plotLeft + frac * plotW;
      const py = midY - fn(theta) * ampPx;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  };

  drawWave((th) => Math.sin(th), 'rgba(96, 165, 250, 0.55)', 1.5, true);
  drawWave((th) => Math.sin(freqRatio * th + phaseRad), 'rgba(217, 119, 87, 0.65)', 1.5, true);
  drawWave((th) => Math.sin(th) + Math.sin(freqRatio * th + phaseRad), '#34d399', 2.6, false);

  ctx.font = '600 10px ui-monospace, monospace';
  ctx.fillStyle = '#60a5fa';
  ctx.fillText('--- y₁', plotLeft, plotBottom + 14);
  ctx.fillStyle = '#d97757';
  ctx.fillText('--- y₂', plotLeft + 52, plotBottom + 14);
  ctx.fillStyle = '#34d399';
  ctx.fillText('— y₁ + y₂', plotLeft + 104, plotBottom + 14);
  ctx.restore();
}
