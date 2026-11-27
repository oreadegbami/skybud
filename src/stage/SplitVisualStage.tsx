import { useEffect, useMemo, useRef, useState } from 'react';
import type { MathStep, MotionElement, VisualStagePayload } from '../core/visualSchema';
import { solveSeriesRlcMna } from '../sim/circuitMna';
import { evalMotionAnim, MOTION_PALETTES, softenStrokeColor } from './motionEngine';

interface Props {
  visual: VisualStagePayload | null;
  personaName: string;
  accentColor: string;
  speaking: boolean;
  onCollapse?: () => void;
}

const STAGE_W = 480;
const STAGE_H = 260;

/** Renders a MathStep expression with optional highlighted term and struck-through cancelled term. */
function MathExpressionLine({ step, accentColor }: { step: MathStep; accentColor: string }) {
  const expr = step.expression;
  if (step.highlight && expr.includes(step.highlight)) {
    const parts = expr.split(step.highlight);
    return (
      <span className="math-expr">
        {parts[0]}
        <mark className="math-hl" style={{ color: accentColor, borderColor: `${accentColor}55` }}>
          {step.highlight}
        </mark>
        {parts.slice(1).join(step.highlight)}
      </span>
    );
  }
  return (
    <span className="math-expr">
      {expr}
      {step.strike && <span className="math-strike">{step.strike}</span>}
    </span>
  );
}

/**
 * High-craft SVG Vector Motion Renderer for `kind === 'motion_scene'`.
 * Drives smooth 60 FPS keyframe transforms and stroke-by-stroke `drawOn` reveals
 * inside a borderless 480x260 retina viewBox.
 */
function MotionScenePlayer({
  visual,
  accentColor,
  speaking,
}: {
  visual: VisualStagePayload;
  accentColor: string;
  speaking: boolean;
}) {
  const scene = visual.motionScene;
  const [elapsedMs, setElapsedMs] = useState(0);
  const [boost, setBoost] = useState(false);

  const particles = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        x: ((i * 73) % 480),
        y: ((i * 47) % 240) + 10,
        len: 14 + (i % 4) * 10,
        r: 1.2 + (i % 3) * 0.9,
        speed: 0.45 + (i % 5) * 0.18,
      })),
    [],
  );

  useEffect(() => {
    setElapsedMs(0);
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      setElapsedMs((now - start) * (boost ? 1.75 : 1));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scene, boost]);

  if (!scene) return null;

  const pal = MOTION_PALETTES[scene.palette] ?? MOTION_PALETTES.obsidian;
  const tSec = elapsedMs / 1000;

  const renderElement = (el: MotionElement, idx: number) => {
    const m = evalMotionAnim(el.anim, elapsedMs);
    const px = el.pivotX ?? el.x ?? STAGE_W / 2;
    const py = el.pivotY ?? el.y ?? STAGE_H / 2;
    const parts: string[] = [];
    if (m.tx !== 0 || m.ty !== 0) parts.push(`translate(${m.tx.toFixed(2)} ${m.ty.toFixed(2)})`);
    if (m.rotateDeg !== 0) parts.push(`rotate(${m.rotateDeg.toFixed(2)} ${px} ${py})`);
    if (m.scale !== 1) {
      parts.push(`translate(${px} ${py}) scale(${m.scale.toFixed(3)}) translate(${-px} ${-py})`);
    }
    const transform = parts.length ? parts.join(' ') : undefined;

    const stroke = softenStrokeColor(el.stroke, accentColor);
    const fill = el.fill ?? 'none';
    const baseOpacity = (el.opacity ?? 1) * m.entranceAlpha;
    const filter = el.glow ? 'url(#skymate-glow)' : undefined;

    // Use pathLength="100" for exact normalized stroke-dashoffset draw-on animation
    const drawProps = el.anim?.drawOn
      ? {
          pathLength: 100,
          strokeDasharray: '100',
          strokeDashoffset: `${Math.max(0, (1 - m.drawProgress) * 100).toFixed(2)}`,
        }
      : {};

    const common = {
      key: el.id || `el_${idx}`,
      transform,
      fill,
      stroke,
      strokeWidth: el.strokeWidth ?? (stroke ? 2.2 : 0),
      strokeLinecap: 'round' as const,
      strokeLinejoin: 'round' as const,
      opacity: baseOpacity,
      filter,
      ...drawProps,
    };

    if (el.kind === 'path' && el.d) {
      return <path {...common} d={el.d} />;
    }
    if (el.kind === 'circle') {
      return <circle {...common} cx={el.x ?? 240} cy={el.y ?? 130} r={el.r ?? 16} />;
    }
    if (el.kind === 'ellipse') {
      return <ellipse {...common} cx={el.x ?? 240} cy={el.y ?? 130} rx={el.rx ?? 30} ry={el.ry ?? 14} />;
    }
    if (el.kind === 'rect') {
      return (
        <rect
          {...common}
          x={el.x ?? 180}
          y={el.y ?? 90}
          width={el.w ?? 100}
          height={el.h ?? 60}
          rx={el.rx ?? 8}
        />
      );
    }
    if (el.kind === 'line') {
      return <line {...common} x1={el.x ?? 40} y1={el.y ?? 130} x2={el.x2 ?? 440} y2={el.y2 ?? 130} />;
    }
    if (el.kind === 'text' && el.text) {
      return (
        <text
          key={el.id || `el_${idx}`}
          transform={transform}
          x={el.x ?? 240}
          y={el.y ?? 130}
          fill={el.fill || '#e2e8f0'}
          fontSize={el.fontSize ?? 14}
          fontWeight={600}
          fontFamily="system-ui, -apple-system, sans-serif"
          textAnchor="middle"
          opacity={baseOpacity}
        >
          {el.text}
        </text>
      );
    }
    return null;
  };

  return (
    <div
      className="motion-svg-wrap"
      onClick={() => {
        setBoost(true);
        window.setTimeout(() => setBoost(false), 1200);
      }}
      title="Tap to pulse speed"
    >
      <svg viewBox={`0 0 ${STAGE_W} ${STAGE_H}`} className="motion-svg" role="img" aria-label={visual.title}>
        <defs>
          <linearGradient id="skymate-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={pal.bgTop} />
            <stop offset="100%" stopColor={pal.bgBottom} />
          </linearGradient>
          <radialGradient id="skymate-aura" cx="50%" cy="46%" r="54%">
            <stop offset="0%" stopColor={pal.glow} />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <filter id="skymate-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect width={STAGE_W} height={STAGE_H} fill="url(#skymate-bg)" />
        <rect width={STAGE_W} height={STAGE_H} fill="url(#skymate-aura)" />

        {/* Subtle ambient particles */}
        {scene.particles !== 'none' &&
          particles.map((pt, i) => {
            if (scene.particles === 'speedlines') {
              const x = ((pt.x - tSec * 220 * pt.speed) % (STAGE_W + 60) + (STAGE_W + 60)) % (STAGE_W + 60) - 40;
              return (
                <line
                  key={`p_${i}`}
                  x1={x}
                  y1={pt.y}
                  x2={x + pt.len}
                  y2={pt.y}
                  stroke={accentColor}
                  strokeWidth={1.2}
                  opacity={0.22}
                  strokeLinecap="round"
                />
              );
            }
            if (scene.particles === 'rain') {
              const y = (pt.y + tSec * 190 * pt.speed) % STAGE_H;
              return (
                <line
                  key={`p_${i}`}
                  x1={pt.x}
                  y1={y}
                  x2={pt.x - 3}
                  y2={y + 11}
                  stroke="#93c5fd"
                  strokeWidth={1.1}
                  opacity={0.32}
                />
              );
            }
            const y = ((pt.y - tSec * 24 * pt.speed) % STAGE_H + STAGE_H) % STAGE_H;
            const twinkle = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(tSec * 2.5 + i));
            return (
              <circle
                key={`p_${i}`}
                cx={pt.x}
                cy={y}
                r={pt.r}
                fill={scene.particles === 'sparks' ? '#fbbf24' : accentColor}
                opacity={twinkle}
              />
            );
          })}

        {/* Bespoke animated vector elements */}
        {scene.elements.map(renderElement)}

        {/* Living ink presence pulse in top-right */}
        <circle
          cx={STAGE_W - 20}
          cy={18}
          r={speaking ? 4 + Math.sin(tSec * 14) * 1.4 : 2.8}
          fill={accentColor}
          opacity={speaking ? 0.92 : 0.45}
          filter="url(#skymate-glow)"
        />
      </svg>

      {scene.caption && <div className="stage-caption">{scene.caption}</div>}
    </div>
  );
}

export function SplitVisualStage({
  visual,
  personaName,
  accentColor,
  speaking,
  onCollapse,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [storyBeatIdx, setStoryBeatIdx] = useState(0);
  const [voltage, setVoltage] = useState(9);
  const [resistance, setResistance] = useState(2.5);
  const [capacitance, setCapacitance] = useState(1.2);
  const [showCircuitTuning, setShowCircuitTuning] = useState(false);

  useEffect(() => {
    setStepIdx(0);
    setStoryBeatIdx(0);
    if (visual?.kind === 'circuit_lab' && visual.circuit) {
      setVoltage(visual.circuit.voltage);
      setResistance(visual.circuit.resistance);
      setCapacitance(visual.circuit.capacitance);
    }
  }, [visual]);

  // Auto-advance math steps smoothly
  useEffect(() => {
    const steps = visual?.kind === 'math_board' ? visual.mathSteps : undefined;
    if (!steps || steps.length <= 1) return;
    const timers: number[] = [];
    for (let i = 1; i < steps.length; i++) {
      timers.push(window.setTimeout(() => setStepIdx(i), i * 1600));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [visual]);

  // Auto-advance story beats smoothly
  useEffect(() => {
    const beats = visual?.kind === 'story_board' ? visual.story?.beats : undefined;
    if (!beats || beats.length <= 1) return;
    const timers: number[] = [];
    for (let i = 1; i < beats.length; i++) {
      timers.push(window.setTimeout(() => setStoryBeatIdx(i), i * 3600));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [visual]);

  const rlcTrace = useMemo(() => {
    if (visual?.kind !== 'circuit_lab') return null;
    return solveSeriesRlcMna({
      voltage,
      resistance,
      inductance: visual.circuit?.inductance ?? 0.65,
      capacitance,
      durationSec: 6,
      dt: 0.03,
    });
  }, [visual, voltage, resistance, capacitance]);

  // Canvas 2D loop for Circuit Lab, Storyboard, and Ambient Mood
  useEffect(() => {
    if (!visual || visual.kind === 'math_board' || visual.kind === 'motion_scene') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;

    const particles = Array.from({ length: 26 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: -0.04 + Math.random() * 0.08,
      vy: 0.1 + Math.random() * 0.22,
      r: 1.4 + Math.random() * 2.2,
    }));

    let raf = 0;
    let last = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const W = canvas.width;
      const H = canvas.height;
      const ink = accentColor || '#60a5fa';

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#0b0d13';
      ctx.fillRect(0, 0, W, H);

      // 1. Clean Series RLC Schematic + Real MNA Oscilloscope
      if (visual.kind === 'circuit_lab' && rlcTrace) {
        const peakI = Math.max(0.2, ...rlcTrace.currentA.map(Math.abs));
        const speed = 0.25 + (voltage / Math.max(0.5, resistance)) * 0.13;
        const hl = visual.circuit?.highlightNode ?? 'none';

        const xL = 54;
        const xR = W - 188;
        const yT = 46;
        const yB = H - 46;

        // Wire loop
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(xL, yT, xR - xL, yB - yT);

        // Component badges along the loop
        const nodes: Array<{ id: string; label: string; x: number; y: number }> = [
          { id: 'inductor', label: `L ${(visual.circuit?.inductance ?? 0.65).toFixed(2)}H`, x: (xL + xR) / 2, y: yT },
          { id: 'battery', label: `${voltage.toFixed(1)}V`, x: xL, y: (yT + yB) / 2 },
          { id: 'resistor', label: `R ${resistance.toFixed(1)}Ω`, x: xR, y: (yT + yB) / 2 },
          { id: 'capacitor', label: `C ${capacitance.toFixed(1)}F`, x: (xL + xR) / 2, y: yB },
        ];

        for (const nd of nodes) {
          const isHl = hl === nd.id;
          ctx.fillStyle = isHl ? '#16253b' : '#111520';
          ctx.strokeStyle = isHl ? ink : 'rgba(148, 163, 184, 0.35)';
          ctx.lineWidth = isHl ? 2 : 1.2;
          ctx.beginPath();
          ctx.roundRect(nd.x - 36, nd.y - 13, 72, 26, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isHl ? ink : '#e2e8f0';
          ctx.font = '600 11px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(nd.label, nd.x, nd.y + 4);
        }
        ctx.textAlign = 'left';

        // Animated current pulses
        const loop: Array<[number, number]> = [
          [xL, yT],
          [xR, yT],
          [xR, yB],
          [xL, yB],
        ];
        for (let i = 0; i < 10; i++) {
          const u = ((t * speed + i / 10) % 1) * 4;
          const seg = Math.floor(u) % 4;
          const f = u - Math.floor(u);
          const a = loop[seg];
          const b = loop[(seg + 1) % 4];
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.arc(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 3.8, 0, Math.PI * 2);
          ctx.fill();
        }

        // Right-side MNA Oscilloscope panel
        const ox = W - 156;
        const oy = 32;
        const ow = 142;
        const oh = H - 64;
        ctx.fillStyle = '#10141e';
        ctx.beginPath();
        ctx.roundRect(ox, oy, ow, oh, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 2;
        ctx.beginPath();
        rlcTrace.currentA.forEach((iv, idx) => {
          const x = ox + 8 + (idx / (rlcTrace.currentA.length - 1)) * (ow - 16);
          const y = oy + oh - 16 - (iv / (peakI * 1.25)) * (oh - 44);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 10px ui-monospace, monospace';
        ctx.fillText('MNA Current i(t)', ox + 10, oy + 16);
        ctx.fillStyle = '#34d399';
        ctx.fillText(`Peak ${peakI.toFixed(2)} A`, ox + 10, oy + oh - 6);
        return;
      }

      // 2. Cinematic Multi-Beat Storyboard
      if (visual.kind === 'story_board' && visual.story?.beats.length) {
        const beat = visual.story.beats[storyBeatIdx % visual.story.beats.length];
        const skyColors: Record<string, [string, string]> = {
          night: ['#070b16', '#16213e'],
          twilight: ['#1a112c', '#532549'],
          dawn: ['#1b253d', '#9a4712'],
          day: ['#1b3759', '#3b82f6'],
          storm: ['#0a0d14', '#1e293b'],
        };
        const [topC, botC] = skyColors[beat.sky] || skyColors.night;
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, topC);
        grad.addColorStop(1, botC);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Soft moon / horizon glow
        const aura = ctx.createRadialGradient(W * 0.72, H * 0.34, 8, W * 0.72, H * 0.34, 90);
        aura.addColorStop(0, `${beat.accent || ink}44`);
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, W, H);

        // Parallax setting silhouette
        const ground = H * 0.72;
        ctx.fillStyle = 'rgba(7, 10, 18, 0.78)';
        if (beat.setting === 'city') {
          for (let bx = 6; bx < W; bx += 38) {
            const bh = 32 + ((bx * 19) % 62);
            ctx.fillRect(bx, ground - bh, 28, bh + (H - ground));
          }
        } else if (beat.setting === 'mountains') {
          ctx.beginPath();
          ctx.moveTo(0, H);
          ctx.lineTo(W * 0.2, ground - 78);
          ctx.lineTo(W * 0.44, ground - 28);
          ctx.lineTo(W * 0.72, ground - 94);
          ctx.lineTo(W, ground - 36);
          ctx.lineTo(W, H);
          ctx.closePath();
          ctx.fill();
        } else if (beat.setting === 'forest') {
          for (let tx = 14; tx < W; tx += 34) {
            const th = 42 + ((tx * 13) % 34);
            ctx.beginPath();
            ctx.moveTo(tx, ground - th);
            ctx.lineTo(tx - 16, ground);
            ctx.lineTo(tx + 16, ground);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillRect(0, ground, W, H - ground);
        } else {
          ctx.fillRect(0, ground, W, H - ground);
        }

        // Moving luminous subject
        const sx = W * (0.18 + ((t * 0.11 + storyBeatIdx * 0.22) % 0.64));
        const sy = beat.subjectMotion === 'float' ? ground - 40 + Math.sin(t * 2.8) * 8 : ground - 14;
        ctx.fillStyle = beat.accent || ink;
        ctx.beginPath();
        ctx.arc(sx, sy, beat.subjectRole === 'spark' ? 9 + Math.sin(t * 7) * 2 : 7, 0, Math.PI * 2);
        ctx.fill();

        // Weather particles
        for (const p of particles) {
          p.x = (p.x + p.vx * dt + 1) % 1;
          p.y = (p.y + p.vy * dt * (beat.weather === 'rain' ? 2.6 : 0.55)) % 1;
          ctx.fillStyle = beat.weather === 'rain' ? 'rgba(147, 197, 253, 0.45)' : 'rgba(253, 230, 138, 0.55)';
          if (beat.weather === 'rain') {
            ctx.fillRect(p.x * W, p.y * H, 1.3, 9);
          } else {
            ctx.beginPath();
            ctx.arc(p.x * W, p.y * H, p.r * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Clean bottom scrim for narration legibility
        const scrim = ctx.createLinearGradient(0, H - 56, 0, H);
        scrim.addColorStop(0, 'rgba(7, 10, 18, 0)');
        scrim.addColorStop(1, 'rgba(7, 10, 18, 0.92)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, H - 56, W, 56);

        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 12px system-ui, sans-serif';
        ctx.fillText(beat.sceneLabel, 14, H - 28);
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '11.5px system-ui, sans-serif';
        ctx.fillText(beat.narration.slice(0, 74), 14, H - 11);
        return;
      }

      // 3. Calm Living-Ink Ambient Presence
      const pulse = 0.5 + 0.5 * Math.sin(t * (speaking ? 6 : 2));
      const rad = ctx.createRadialGradient(W * 0.5, H * 0.48, 12, W * 0.5, H * 0.48, W * (0.38 + pulse * 0.08));
      rad.addColorStop(0, `${ink}2e`);
      rad.addColorStop(1, 'rgba(11, 13, 19, 0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = '#f1f5f9';
      ctx.font = '600 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(visual.ambient?.headline || visual.title || `${personaName} is listening`, W / 2, H * 0.48);
      if (visual.ambient?.caption) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '12px system-ui, sans-serif';
        ctx.fillText(visual.ambient.caption.slice(0, 70), W / 2, H * 0.48 + 22);
      }
      ctx.textAlign = 'left';
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [visual, personaName, accentColor, speaking, storyBeatIdx, rlcTrace, voltage, resistance, capacitance]);

  if (!visual) return null;

  const mathSteps = visual.kind === 'math_board' ? visual.mathSteps ?? [] : [];
  const storyBeats = visual.kind === 'story_board' ? visual.story?.beats ?? [] : [];

  return (
    <div className="split-top">
      <div className="stage-bar">
        <span className="stage-title">
          <i style={{ background: accentColor }} />
          {visual.title}
        </span>
        <div className="row gap-6">
          {visual.kind === 'circuit_lab' && (
            <button type="button" className="mini-btn" onClick={() => setShowCircuitTuning((v) => !v)}>
              {showCircuitTuning ? 'Done' : 'Tune RLC'}
            </button>
          )}
          {onCollapse && (
            <button type="button" className="mini-btn" onClick={onCollapse} title="Collapse visual stage">
              Hide
            </button>
          )}
        </div>
      </div>

      {/* 1. Bespoke Borderless SVG Vector Motion Engine */}
      {visual.kind === 'motion_scene' && (
        <MotionScenePlayer visual={visual} accentColor={accentColor} speaking={speaking} />
      )}

      {/* 2. Step-by-Step Animated Math Board */}
      {visual.kind === 'math_board' && mathSteps.length > 0 && (
        <div className="math-board">
          {mathSteps.slice(0, stepIdx + 1).map((st, idx) => {
            const isCurrent = idx === stepIdx;
            return (
              <div
                key={idx}
                className={`math-row ${st.isFinal ? 'final' : ''} ${isCurrent ? 'current' : ''}`}
                style={st.isFinal ? { borderColor: `${accentColor}88` } : undefined}
              >
                <span className="math-badge">{st.label || `Step ${idx + 1}`}</span>
                <MathExpressionLine step={st} accentColor={accentColor} />
                {st.note && <small className="math-note">{st.note}</small>}
              </div>
            );
          })}
          {mathSteps.length > 1 && (
            <div className="row between mt-4">
              <button
                type="button"
                className="mini-btn"
                disabled={stepIdx <= 0}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              >
                Prev
              </button>
              <span className="muted xsmall">
                Step {Math.min(stepIdx + 1, mathSteps.length)} / {mathSteps.length}
              </span>
              <button
                type="button"
                className="mini-btn"
                disabled={stepIdx >= mathSteps.length - 1}
                onClick={() => setStepIdx((i) => Math.min(mathSteps.length - 1, i + 1))}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. Canvas Stage for Circuit Lab, Storyboard, and Ambient Mood */}
      {visual.kind !== 'math_board' && visual.kind !== 'motion_scene' && (
        <div
          className="stage-canvas-box"
          onClick={() => {
            if (visual.kind === 'story_board' && storyBeats.length > 0) {
              setStoryBeatIdx((i) => (i + 1) % storyBeats.length);
            }
          }}
        >
          <canvas ref={canvasRef} width={STAGE_W} height={STAGE_H} />
          {visual.kind === 'story_board' && storyBeats.length > 1 && (
            <div className="beat-pills">
              {storyBeats.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className={`beat-pill ${i === storyBeatIdx % storyBeats.length ? 'active' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setStoryBeatIdx(i);
                  }}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {showCircuitTuning && visual.kind === 'circuit_lab' && (
        <div className="tune-drawer">
          <label>
            Voltage: <b>{voltage.toFixed(1)}V</b>
            <input type="range" min={1} max={24} step={0.5} value={voltage} onChange={(e) => setVoltage(Number(e.target.value))} />
          </label>
          <label>
            Resistance: <b>{resistance.toFixed(1)}Ω</b>
            <input type="range" min={0.5} max={15} step={0.25} value={resistance} onChange={(e) => setResistance(Number(e.target.value))} />
          </label>
          <label>
            Capacitance: <b>{capacitance.toFixed(1)}F</b>
            <input type="range" min={0.2} max={5} step={0.1} value={capacitance} onChange={(e) => setCapacitance(Number(e.target.value))} />
          </label>
        </div>
      )}
    </div>
  );
}
