import { useEffect, useMemo, useRef, useState } from 'react';
import type { VisualStagePayload } from '../core/visualSchema';
import { solveSeriesRlcMna } from '../sim/circuitMna';

interface Props {
  visual: VisualStagePayload | null;
  attachmentUrl?: string;
  attachmentKind?: 'doodle' | 'photo';
  personaName: string;
  accentColor: string;
  speaking: boolean;
  onCollapse?: () => void;
}

export function SplitVisualStage({
  visual,
  attachmentUrl,
  attachmentKind,
  personaName,
  accentColor,
  speaking,
  onCollapse,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [storyBeatIdx, setStoryBeatIdx] = useState(0);
  const [boostUntil, setBoostUntil] = useState(0);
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
      timers.push(window.setTimeout(() => setStepIdx(i), i * 1700));
    }
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [visual]);

  // Auto-advance story beats smoothly
  useEffect(() => {
    const beats = visual?.kind === 'story_board' ? visual.story?.beats : undefined;
    if (!beats || beats.length <= 1) return;
    const timers: number[] = [];
    for (let i = 1; i < beats.length; i++) {
      timers.push(window.setTimeout(() => setStoryBeatIdx(i), i * 3400));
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const attImg = new Image();
    if (attachmentUrl) attImg.src = attachmentUrl;

    const particles = Array.from({ length: 28 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vx: -0.05 + Math.random() * 0.1,
      vy: 0.1 + Math.random() * 0.25,
      r: 1.5 + Math.random() * 2.5,
      phase: Math.random() * Math.PI * 2,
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
      const boosted = now < boostUntil;
      const ink = visual?.vehicle?.color || accentColor || '#60a5fa';

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#0c0e14';
      ctx.fillRect(0, 0, W, H);

      // Subtle living-ink spark trace in corner (presence without weird floating stickman)
      const sparkX = W - 26 + Math.cos(t * 2.2) * 8;
      const sparkY = 20 + Math.sin(t * 3.1) * 5;
      ctx.save();
      ctx.globalAlpha = speaking ? 0.95 : 0.55;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(sparkX, sparkY, speaking ? 4.5 + Math.sin(t * 14) * 1.5 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Mode 1: Auto-Redrawn Self-Driving Vector Vehicle (no Gas/Reverse buttons!)
      if (visual?.kind === 'vector_vehicle' && visual.vehicle) {
        const v = visual.vehicle;
        const speedMul =
          v.speed === 'stunt' ? 1.85 : v.speed === 'fast' ? 1.45 : v.speed === 'slow' ? 0.65 : 1.0;
        const effSpeed = speedMul * (boosted ? 1.9 : 1.0);
        const roadY = H * 0.74;

        // Sky & distant horizon
        const skyGrad = ctx.createLinearGradient(0, 0, 0, roadY);
        skyGrad.addColorStop(0, '#0e1320');
        skyGrad.addColorStop(1, '#182238');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, W, roadY);

        // Faint source sketch ghost in top-left if user drew one
        if (attImg.complete && attImg.naturalWidth > 0) {
          ctx.save();
          ctx.globalAlpha = 0.16;
          ctx.drawImage(attImg, 10, 10, 68, 46);
          ctx.restore();
        }

        const terrainAt = (xPx: number) => {
          const scroll = t * 95 * effSpeed;
          if (v.terrain === 'flat') return roadY;
          if (v.terrain === 'city') return roadY + Math.sin((xPx + scroll) * 0.025) * 3;
          if (v.terrain === 'ramp') {
            const cycle = ((xPx + scroll) % 240 + 240) % 240;
            return cycle > 140 && cycle < 210 ? roadY - ((cycle - 140) / 70) * 28 : roadY;
          }
          // hills
          return roadY + Math.sin((xPx + scroll) * 0.022) * 14;
        };

        // Draw terrain strip
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 8) ctx.lineTo(x, terrainAt(x));
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fillStyle = '#151924';
        ctx.fill();

        ctx.beginPath();
        for (let x = 0; x <= W; x += 6) {
          const y = terrainAt(x);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Car position & slope angle
        const carX = W * 0.46;
        const yL = terrainAt(carX - 28);
        const yR = terrainAt(carX + 28);
        const yMid = terrainAt(carX);
        const slope = Math.atan2(yR - yL, 56);
        const hop = boosted ? -Math.abs(Math.sin((boostUntil - now) * 0.012)) * 18 : 0;

        ctx.save();
        ctx.translate(carX, yMid - 18 + hop);
        ctx.rotate(slope);

        // Redrawn clean vector vehicle body
        ctx.fillStyle = ink;
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.6;
        if (v.style === 'truck' || v.style === 'offroad') {
          ctx.beginPath();
          ctx.roundRect(-42, -24, 54, 22, 4);
          ctx.roundRect(12, -16, 30, 14, 3);
          ctx.fill();
          ctx.stroke();
        } else if (v.style === 'sports') {
          ctx.beginPath();
          ctx.moveTo(-46, -4);
          ctx.lineTo(-22, -18);
          ctx.lineTo(14, -18);
          ctx.lineTo(46, -7);
          ctx.lineTo(44, 0);
          ctx.lineTo(-46, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.roundRect(-42, -13, 84, 13, 4);
          ctx.roundRect(-22, -25, 42, 13, 5);
          ctx.fill();
          ctx.stroke();
        }

        // Headlight beam
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.moveTo(46, -8);
        ctx.lineTo(125, -24);
        ctx.lineTo(125, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Spinning wheels with spokes
        const wheelSpin = t * 9 * effSpeed;
        for (const wx of [-24, 24]) {
          ctx.save();
          ctx.translate(wx, 2);
          ctx.rotate(wheelSpin);
          ctx.fillStyle = '#0b0e14';
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-7, 0);
          ctx.lineTo(7, 0);
          ctx.moveTo(0, -7);
          ctx.lineTo(0, 7);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();

        ctx.fillStyle = '#9aa4b8';
        ctx.font = '11px system-ui, sans-serif';
        ctx.fillText(
          `${v.label || v.style.toUpperCase()} · ${boosted ? 'BOOST!' : v.caption || 'tap canvas to boost'}`,
          12,
          H - 8,
        );
        return;
      }

      // Mode 2: Circuit Lab with live MNA waveform & current pulses
      if (visual?.kind === 'circuit_lab' && rlcTrace) {
        if (attImg.complete && attImg.naturalWidth > 0) {
          ctx.save();
          ctx.globalAlpha = 0.22;
          ctx.drawImage(attImg, 0, 0, W, H);
          ctx.restore();
        }
        const peakI = Math.max(0.2, ...rlcTrace.currentA.map(Math.abs));
        const speed = 0.28 + (voltage / Math.max(0.5, resistance)) * 0.14;
        const loop: Array<[number, number]> = [
          [56, 46],
          [W - 56, 46],
          [W - 56, H - 48],
          [56, H - 48],
        ];
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(56, 46, W - 112, H - 94);

        for (let i = 0; i < 10; i++) {
          const u = ((t * speed + i / 10) % 1) * 4;
          const seg = Math.floor(u) % 4;
          const f = u - Math.floor(u);
          const a = loop[seg];
          const b = loop[(seg + 1) % 4];
          ctx.fillStyle = '#34d399';
          ctx.beginPath();
          ctx.arc(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Mini MNA oscilloscope
        const ow = 148;
        const oh = 56;
        const ox = W - ow - 14;
        const oy = H - oh - 14;
        ctx.fillStyle = 'rgba(10, 13, 20, 0.9)';
        ctx.fillRect(ox, oy, ow, oh);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
        ctx.strokeRect(ox, oy, ow, oh);
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        rlcTrace.currentA.forEach((iv, idx) => {
          const x = ox + (idx / (rlcTrace.currentA.length - 1)) * ow;
          const y = oy + oh - 8 - (iv / (peakI * 1.25)) * (oh - 16);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '10px monospace';
        ctx.fillText(`I_peak ${peakI.toFixed(2)}A · ${voltage}V/${resistance}Ω`, ox + 6, oy + 12);
        return;
      }

      // Mode 3: Animated Storyboard
      if (visual?.kind === 'story_board' && visual.story?.beats.length) {
        const beat = visual.story.beats[storyBeatIdx % visual.story.beats.length];
        const skyColors: Record<string, [string, string]> = {
          night: ['#070b16', '#16213e'],
          twilight: ['#1e1433', '#5c2a4d'],
          dawn: ['#1f2942', '#b45309'],
          day: ['#1e3a5f', '#3b82f6'],
          storm: ['#0b0f17', '#1f2937'],
        };
        const [topC, botC] = skyColors[beat.sky] || skyColors.night;
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, topC);
        grad.addColorStop(1, botC);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Setting silhouette
        const ground = H * 0.76;
        ctx.fillStyle = 'rgba(9, 12, 20, 0.72)';
        if (beat.setting === 'city') {
          for (let bx = 12; bx < W; bx += 42) {
            const bh = 38 + ((bx * 17) % 52);
            ctx.fillRect(bx, ground - bh, 30, bh + (H - ground));
          }
        } else if (beat.setting === 'mountains') {
          ctx.beginPath();
          ctx.moveTo(0, H);
          ctx.lineTo(W * 0.22, ground - 68);
          ctx.lineTo(W * 0.48, ground - 26);
          ctx.lineTo(W * 0.74, ground - 84);
          ctx.lineTo(W, ground - 32);
          ctx.lineTo(W, H);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(0, ground, W, H - ground);
        }

        // Subject motion
        const sx = W * (0.2 + ((t * 0.14 + storyBeatIdx * 0.2) % 0.6));
        const sy = beat.subjectMotion === 'float' ? ground - 36 + Math.sin(t * 3) * 8 : ground - 14;
        ctx.fillStyle = beat.accent || ink;
        ctx.beginPath();
        ctx.arc(sx, sy, beat.subjectRole === 'spark' ? 9 + Math.sin(t * 8) * 2 : 8, 0, Math.PI * 2);
        ctx.fill();

        // Weather particles
        for (const p of particles) {
          p.x = (p.x + p.vx * dt + 1) % 1;
          p.y = (p.y + p.vy * dt * (beat.weather === 'rain' ? 2.4 : 0.6)) % 1;
          ctx.fillStyle = beat.weather === 'rain' ? 'rgba(147, 197, 253, 0.5)' : 'rgba(253, 230, 138, 0.65)';
          if (beat.weather === 'rain') {
            ctx.fillRect(p.x * W, p.y * H, 1.5, 8);
          } else {
            ctx.beginPath();
            ctx.arc(p.x * W, p.y * H, p.r * 0.7, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.fillStyle = '#f1f5f9';
        ctx.font = '600 12px system-ui, sans-serif';
        {
          // Wrap narration to at most 2 lines so it never clips on narrow phones
          const words = `${beat.sceneLabel}: ${beat.narration}`.split(' ');
          const maxW = W - 24;
          const lines: string[] = [''];
          for (const w of words) {
            const t = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${w}` : w;
            if (ctx.measureText(t).width <= maxW) lines[lines.length - 1] = t;
            else if (lines.length < 2) lines.push(w);
            else { lines[1] = `${lines[1].replace(/\s*\S*$/, '')}…`; break; }
          }
          lines.forEach((ln, i) => ctx.fillText(ln, 12, H - 10 - (lines.length - 1 - i) * 15));
        }
        return;
      }

      // Mode 4: Diagram Sketch
      if (visual?.kind === 'diagram_sketch' && visual.diagram?.shapes.length) {
        for (const sh of visual.diagram.shapes) {
          const x = sh.x * W;
          const y = sh.y * H;
          const col = sh.color || ink;
          ctx.strokeStyle = col;
          ctx.fillStyle = col;
          ctx.lineWidth = 2;
          if (sh.type === 'box') {
            ctx.strokeRect(x, y, (sh.w ?? 0.24) * W, (sh.h ?? 0.18) * H);
          } else if (sh.type === 'circle') {
            ctx.beginPath();
            ctx.arc(x, y, Math.max(10, ((sh.w ?? 0.12) * W) / 2), 0, Math.PI * 2);
            ctx.stroke();
          } else if (sh.type === 'arrow') {
            const tx = (sh.tx ?? sh.x + 0.2) * W;
            const ty = (sh.ty ?? sh.y) * H;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
          if (sh.text) {
            ctx.font = '12px system-ui, sans-serif';
            ctx.fillText(sh.text, x + 6, y - 5);
          }
        }
        return;
      }

      // Mode 5: Ambient / Attachment backdrop when not showing math or vehicle
      if (attImg.complete && attImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = 0.42;
        const scale = Math.min(W / attImg.naturalWidth, H / attImg.naturalHeight);
        const dw = attImg.naturalWidth * scale;
        const dh = attImg.naturalHeight * scale;
        ctx.drawImage(attImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
        ctx.restore();
      }
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
      const rad = ctx.createRadialGradient(W * 0.5, H * 0.5, 10, W * 0.5, H * 0.5, W * 0.45);
      rad.addColorStop(0, `${ink}24`);
      rad.addColorStop(1, 'rgba(12, 14, 20, 0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillText(visual?.ambient?.headline || visual?.title || `${personaName} is here`, 14, H - 24);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(
        visual?.ambient?.caption || (attachmentKind === 'doodle' ? 'Live sketch stage' : 'Ask anything to animate on top'),
        14,
        H - 9 + pulse * 0,
      );
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [visual, attachmentUrl, attachmentKind, personaName, accentColor, speaking, boostUntil, storyBeatIdx, rlcTrace, voltage, resistance]);

  if (!visual && !attachmentUrl) return null;

  const mathSteps = visual?.kind === 'math_board' ? visual.mathSteps ?? [] : [];
  const storyBeats = visual?.kind === 'story_board' ? visual.story?.beats ?? [] : [];

  return (
    <div className="split-top" style={{ borderBottomColor: `${accentColor}44` }}>
      <div className="stage-bar">
        <span className="stage-title">
          <i style={{ background: accentColor }} />
          {visual?.title || 'Visual Stage'}
        </span>
        <div className="row gap-6">
          {visual?.kind === 'circuit_lab' && (
            <button
              type="button"
              className="mini-btn"
              onClick={() => setShowCircuitTuning((v) => !v)}
            >
              {showCircuitTuning ? 'Hide Sliders' : 'Tune RLC'}
            </button>
          )}
          {onCollapse && (
            <button type="button" className="mini-btn" onClick={onCollapse} title="Hide top stage">
              Hide
            </button>
          )}
        </div>
      </div>

      {/* Animated Math Whiteboard Overlay */}
      {visual?.kind === 'math_board' && mathSteps.length > 0 && (
        <div className="math-board">
          {mathSteps.slice(0, stepIdx + 1).map((st, idx) => {
            const isCurrent = idx === stepIdx;
            return (
              <div
                key={idx}
                className={`math-row ${st.isFinal ? 'final' : ''} ${isCurrent ? 'current' : ''}`}
                style={st.isFinal ? { borderColor: accentColor } : undefined}
              >
                <span className="math-badge">{st.label || `Step ${idx + 1}`}</span>
                <span className="math-expr">{st.expression}</span>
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
                ◀ Prev Step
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
                Next Step ▶
              </button>
            </div>
          )}
        </div>
      )}

      {/* Canvas Stage for Vehicles, Circuits, Storyboards, Diagrams & Ambient */}
      {visual?.kind !== 'math_board' && (
        <div
          className="stage-canvas-box"
          onClick={() => {
            if (visual?.kind === 'vector_vehicle') setBoostUntil(performance.now() + 1400);
            else if (visual?.kind === 'story_board' && storyBeats.length > 0) {
              setStoryBeatIdx((i) => (i + 1) % storyBeats.length);
            }
          }}
        >
          <canvas ref={canvasRef} width={480} height={220} />
          {visual?.kind === 'story_board' && storyBeats.length > 1 && (
            <div className="beat-pills">
              {storyBeats.map((_b, i) => (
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

      {showCircuitTuning && visual?.kind === 'circuit_lab' && (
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
