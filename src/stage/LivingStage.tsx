import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CharacterRig,
  ChoreographyStep,
  DiagramElement,
  LivingScene,
  MoodTheme,
  PageObject,
  ParticleKind,
} from '../core/schema';
import { solveSeriesRlcMna, type RlcTrace } from '../sim/circuitMna';

export interface LivingStageProps {
  scene: LivingScene;
  companion: CharacterRig | null;
  cutoutDataUrl?: string;
  rawPhotoDataUrl?: string;
  onSpeakStep?: (text: string) => void;
}

interface StageState {
  mood: MoodTheme;
  particles: ParticleKind;
  camZoom: number;
  camPanX: number;
  camPanY: number;
  stickX: number;
  stickY: number;
  interactAction: 'idle' | 'tap' | 'push' | 'sit' | 'pull' | 'celebrate';
  emote: string;
  spotlightId: string | null;
  spotlightLabel: string | null;
  spotlightDim: number;
  flows: Array<{ path: Array<[number, number]>; color: string; label?: string; speed: number }>;
  callouts: Array<{ targetId: string; text: string; color: string }>;
  diagrams: Array<{ title?: string; elements: DiagramElement[] }>;
  activeMath: Extract<ChoreographyStep, { op: 'mathStep' }> | null;
  caption: string | null;
  objectMotion: Record<string, { motion: string; intensity: number; dx: number; dy: number }>;
  circuitActive: boolean;
}

function reduceStageUpTo(steps: ChoreographyStep[], maxIdx: number): StageState {
  const st: StageState = {
    mood: 'default',
    particles: 'none',
    camZoom: 1,
    camPanX: 0,
    camPanY: 0,
    stickX: 0.18,
    stickY: 0.64,
    interactAction: 'idle',
    emote: 'calm',
    spotlightId: null,
    spotlightLabel: null,
    spotlightDim: 0,
    flows: [],
    callouts: [],
    diagrams: [],
    activeMath: null,
    caption: null,
    objectMotion: {},
    circuitActive: false,
  };

  const end = Math.min(maxIdx, steps.length - 1);
  for (let i = 0; i <= end; i++) {
    const step = steps[i];
    switch (step.op) {
      case 'setMood':
        st.mood = step.theme;
        st.particles = step.particles;
        break;
      case 'camera':
        st.camZoom = step.zoom;
        st.camPanX = step.panX;
        st.camPanY = step.panY;
        break;
      case 'walkTo':
        st.stickX = step.x;
        st.stickY = step.y;
        st.interactAction = 'idle';
        break;
      case 'interact':
        st.stickX = step.x;
        st.stickY = step.y;
        st.interactAction = step.action;
        break;
      case 'emote':
        st.emote = step.mood;
        break;
      case 'drawDiagram':
        if (step.clearPrevious) st.diagrams = [];
        st.diagrams.push({ title: step.title, elements: step.elements });
        break;
      case 'spotlight':
        st.spotlightId = step.targetId;
        st.spotlightLabel = step.label ?? null;
        st.spotlightDim = step.dimBackdrop;
        break;
      case 'flow':
        st.flows.push({
          path: step.path,
          color: step.color,
          label: step.label,
          speed: step.speed,
        });
        break;
      case 'mathStep':
        st.activeMath = step;
        break;
      case 'drawCallout':
        st.callouts.push({ targetId: step.targetId, text: step.text, color: step.color });
        break;
      case 'animateObject':
        st.objectMotion[step.targetId] = {
          motion: step.motion,
          intensity: step.intensity,
          dx: step.dx ?? 0,
          dy: step.dy ?? 0,
        };
        break;
      case 'pulseCircuit':
        st.circuitActive = step.active;
        break;
      case 'speak':
        st.caption = step.caption ?? step.text;
        if (step.highlightTargetId) st.spotlightId = step.highlightTargetId;
        break;
    }
  }
  return st;
}

function stepDurationMs(step: ChoreographyStep): number {
  switch (step.op) {
    case 'camera':
    case 'walkTo':
    case 'interact':
    case 'emote':
    case 'animateObject':
      return Math.min(2600, Math.max(450, step.durationMs));
    case 'mathStep':
      return step.isFinal ? 2600 : 1850;
    case 'drawDiagram':
      return 1400;
    case 'speak':
      return Math.min(4800, Math.max(2200, step.text.length * 42));
    default:
      return 950;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawStickman(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  action: StageState['interactAction'],
  tSec: number,
  accent = '#d97757',
) {
  const bob = action === 'celebrate' ? -Math.abs(Math.sin(tSec * 9)) * 12 : Math.sin(tSec * 3.2) * 2.5;
  const headR = 9 * scale;
  const x = cx;
  const y = cy + bob;

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.fillStyle = '#000000';
  ctx.lineWidth = Math.max(2.2, 2.6 * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Head
  ctx.beginPath();
  ctx.arc(x, y - 36 * scale, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Torso
  const lean = action === 'push' ? 8 * scale : action === 'pull' ? -7 * scale : 0;
  const neckY = y - 27 * scale;
  const hipY = action === 'sit' ? y - 6 * scale : y - 8 * scale;
  ctx.beginPath();
  ctx.moveTo(x + lean * 0.4, neckY);
  ctx.lineTo(x, hipY);
  ctx.stroke();

  // Arms
  const shX = x + lean * 0.3;
  const shY = y - 22 * scale;
  ctx.beginPath();
  if (action === 'tap') {
    const reach = Math.sin(tSec * 12) * 5 * scale;
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX - 10 * scale, shY + 10 * scale);
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX + 18 * scale + reach, shY - 12 * scale);
  } else if (action === 'push') {
    const shove = Math.sin(tSec * 10) * 4 * scale;
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX + 20 * scale + shove, shY - 2 * scale);
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX + 18 * scale + shove, shY + 5 * scale);
  } else if (action === 'pull') {
    const tug = Math.sin(tSec * 10) * 4 * scale;
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX - 18 * scale - tug, shY - 4 * scale);
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX + 12 * scale, shY + 8 * scale);
  } else if (action === 'celebrate') {
    const wave = Math.sin(tSec * 11) * 5 * scale;
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX - 14 * scale, shY - 18 * scale + wave);
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX + 14 * scale, shY - 18 * scale - wave);
  } else {
    const swing = Math.sin(tSec * 4) * 3 * scale;
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX - 11 * scale, shY + 12 * scale + swing);
    ctx.moveTo(shX, shY);
    ctx.lineTo(shX + 11 * scale, shY + 12 * scale - swing);
  }
  ctx.stroke();

  // Legs
  ctx.beginPath();
  if (action === 'sit') {
    ctx.moveTo(x, hipY);
    ctx.lineTo(x + 12 * scale, hipY + 4 * scale);
    ctx.lineTo(x + 14 * scale, hipY + 15 * scale);
    ctx.moveTo(x, hipY);
    ctx.lineTo(x + 7 * scale, hipY + 5 * scale);
    ctx.lineTo(x + 9 * scale, hipY + 15 * scale);
  } else {
    const stride = action === 'idle' ? Math.sin(tSec * 3.5) * 2.5 * scale : Math.sin(tSec * 8) * 5 * scale;
    ctx.moveTo(x, hipY);
    ctx.lineTo(x - 9 * scale - stride, y + 12 * scale);
    ctx.moveTo(x, hipY);
    ctx.lineTo(x + 9 * scale + stride, y + 12 * scale);
  }
  ctx.stroke();
  ctx.restore();
}

export const LivingStage: React.FC<LivingStageProps> = ({
  scene,
  companion,
  cutoutDataUrl,
  rawPhotoDataUrl,
  onSpeakStep,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  // Interactive sliders (RLC circuit or custom controls)
  const initialControls = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of scene.controls ?? []) map[c.id] = c.value;
    return map;
  }, [scene]);
  const [ctrlVals, setCtrlVals] = useState<Record<string, number>>(initialControls);

  useEffect(() => {
    setStepIdx(0);
    setIsPlaying(true);
    setCtrlVals(initialControls);
  }, [scene, initialControls]);

  // Deterministic MNA trace only when simulation === 'rlc_mna'
  const rlcTrace = useMemo<RlcTrace | null>(() => {
    if (scene.simulation !== 'rlc_mna') return null;
    const pulse = scene.steps.find((s) => s.op === 'pulseCircuit');
    const baseV = pulse && pulse.op === 'pulseCircuit' ? pulse.voltage : 9;
    const baseR = pulse && pulse.op === 'pulseCircuit' ? pulse.resistance : 2.5;
    const baseL = pulse && pulse.op === 'pulseCircuit' ? pulse.inductance : 0.65;
    const baseC = pulse && pulse.op === 'pulseCircuit' ? pulse.capacitance : 1.2;
    return solveSeriesRlcMna({
      voltage: ctrlVals.voltage ?? baseV,
      resistance: ctrlVals.resistance ?? baseR,
      inductance: ctrlVals.inductance ?? baseL,
      capacitance: ctrlVals.capacitance ?? baseC,
    });
  }, [scene, ctrlVals]);

  // --- FLICKER FIX (Hark PR #1 Bug #1) ---
  // Keep fast-changing stepIdx, rlcTrace, ctrlVals, and stepEnteredAt inside refs so the
  // 60 FPS requestAnimationFrame loop NEVER tears down or reloads images on step/slider updates!
  const stepIdxRef = useRef(stepIdx);
  const rlcTraceRef = useRef<RlcTrace | null>(rlcTrace);
  const ctrlValsRef = useRef(ctrlVals);
  const stepEnteredAtRef = useRef(performance.now());
  const smoothCamRef = useRef({ zoom: 1, panX: 0, panY: 0, stickX: 0.18, stickY: 0.64 });

  useEffect(() => {
    stepIdxRef.current = stepIdx;
    stepEnteredAtRef.current = performance.now();
    const cur = scene.steps[stepIdx];
    if (cur && cur.op === 'speak' && onSpeakStep) {
      onSpeakStep(cur.text);
    }
  }, [stepIdx, scene, onSpeakStep]);

  useEffect(() => {
    rlcTraceRef.current = rlcTrace;
  }, [rlcTrace]);

  useEffect(() => {
    ctrlValsRef.current = ctrlVals;
  }, [ctrlVals]);

  // Step timeline auto-advance
  useEffect(() => {
    if (!isPlaying || scene.steps.length <= 1) return;
    if (stepIdx >= scene.steps.length - 1) return;
    const currentStep = scene.steps[stepIdx];
    const timer = window.setTimeout(() => {
      setStepIdx((prev) => Math.min(scene.steps.length - 1, prev + 1));
    }, stepDurationMs(currentStep));
    return () => window.clearTimeout(timer);
  }, [isPlaying, stepIdx, scene]);

  // Preload images into stable refs (only changes when image URLs change)
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const cutImgRef = useRef<HTMLImageElement | null>(null);
  const compImgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const load = (url: string | undefined, target: React.MutableRefObject<HTMLImageElement | null>) => {
      if (!url) {
        target.current = null;
        return;
      }
      const img = new Image();
      img.onload = () => {
        target.current = img;
      };
      img.src = url;
    };
    load(rawPhotoDataUrl, bgImgRef);
    load(cutoutDataUrl, cutImgRef);
    load(companion?.textureDataUrl, compImgRef);
  }, [rawPhotoDataUrl, cutoutDataUrl, companion?.textureDataUrl]);

  // Stable 60 FPS render loop — ONLY restarts if `scene` itself changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const particles = Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      v: 0.04 + ((i * 19) % 10) * 0.012,
      s: 1.5 + (i % 3),
    }));

    const objMap = new Map<string, PageObject>();
    for (const o of scene.objects) objMap.set(o.id, o);

    let rafId = 0;

    const draw = (now: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(300, Math.round(rect.width));
      const H = Math.max(220, Math.round(rect.height));
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const tSec = now / 1000;
      const st = reduceStageUpTo(scene.steps, stepIdxRef.current);
      const stepProgress = Math.min(1, (now - stepEnteredAtRef.current) / 550);

      // Smooth camera & stickman interpolation
      const sc = smoothCamRef.current;
      sc.zoom += (st.camZoom - sc.zoom) * 0.08;
      sc.panX += (st.camPanX - sc.panX) * 0.08;
      sc.panY += (st.camPanY - sc.panY) * 0.08;
      sc.stickX += (st.stickX - sc.stickX) * 0.1;
      sc.stickY += (st.stickY - sc.stickY) * 0.1;

      // Pure #000000 Animation-vs-Math stage backdrop with subtle mood tint
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, H);
      if (st.mood !== 'default') {
        const grad = ctx.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.5, W * 0.72);
        const tint =
          st.mood === 'warm_bloom'
            ? 'rgba(217, 119, 87, 0.14)'
            : st.mood === 'soft_rain'
              ? 'rgba(56, 189, 248, 0.11)'
              : st.mood === 'neon_lab'
                ? 'rgba(16, 185, 129, 0.12)'
                : st.mood === 'twilight'
                  ? 'rgba(139, 92, 246, 0.14)'
                  : 'rgba(250, 204, 21, 0.10)';
        grad.addColorStop(0, tint);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }

      // World transform (camera zoom + pan)
      ctx.save();
      ctx.translate(W / 2 + sc.panX * W, H / 2 + sc.panY * H);
      ctx.scale(sc.zoom, sc.zoom);
      ctx.translate(-W / 2, -H / 2);

      // 1. Lifted ink cutout (if user uploaded/sketched a page)
      const cutImg = cutImgRef.current ?? bgImgRef.current;
      if (cutImg && st.diagrams.length === 0) {
        const scaleFit = Math.min((W * 0.84) / cutImg.width, (H * 0.72) / cutImg.height);
        const dw = cutImg.width * scaleFit;
        const dh = cutImg.height * scaleFit;
        let ox = (W - dw) / 2;
        let oy = (H - dh) / 2;
        const anyAnim = Object.values(st.objectMotion)[0];
        if (anyAnim) {
          if (anyAnim.motion === 'breathe') oy += Math.sin(tSec * 2.6) * 4 * anyAnim.intensity;
          if (anyAnim.motion === 'sway') ox += Math.sin(tSec * 2.1) * 7 * anyAnim.intensity;
          if (anyAnim.motion === 'bounce') oy -= Math.abs(Math.sin(tSec * 4.5)) * 12 * anyAnim.intensity;
          if (anyAnim.motion === 'float') oy += Math.sin(tSec * 1.8) * 8 * anyAnim.intensity;
        }
        ctx.save();
        ctx.globalAlpha = st.spotlightId ? 1 - st.spotlightDim * 0.45 : 0.96;
        ctx.drawImage(cutImg, ox, oy, dw, dh);
        ctx.restore();
      }

      // 2. Programmatic Diagrams (`drawDiagram` — calculus, biology, physics, CS, economics, etc.)
      for (const diag of st.diagrams) {
        if (diag.title) {
          ctx.fillStyle = 'rgba(243, 241, 234, 0.78)';
          ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(diag.title, 20, 26);
        }
        for (const el of diag.elements) {
          if (el.kind === 'axes') {
            const ox = el.origin[0] * W;
            const oy = el.origin[1] * H;
            const aw = el.width * W;
            const ah = el.height * H;
            ctx.save();
            ctx.strokeStyle = 'rgba(243, 241, 234, 0.42)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(ox, oy - ah);
            ctx.lineTo(ox, oy);
            ctx.lineTo(ox + aw, oy);
            ctx.stroke();
            ctx.fillStyle = 'rgba(243, 241, 234, 0.65)';
            ctx.font = '500 11px ui-monospace, monospace';
            ctx.textAlign = 'right';
            ctx.fillText(el.xLabel, ox + aw, oy + 16);
            ctx.textAlign = 'left';
            ctx.fillText(el.yLabel, ox - 6, oy - ah - 6);
            ctx.restore();
          } else if (el.kind === 'curve' && el.points.length >= 2) {
            ctx.save();
            const count = Math.max(2, Math.ceil(el.points.length * Math.max(0.25, stepProgress)));
            const pts = el.points.slice(0, count);
            if (el.fillUnder && pts.length >= 2) {
              ctx.beginPath();
              ctx.moveTo(pts[0][0] * W, 0.78 * H);
              for (const [px, py] of pts) ctx.lineTo(px * W, py * H);
              ctx.lineTo(pts[pts.length - 1][0] * W, 0.78 * H);
              ctx.closePath();
              ctx.fillStyle = `${el.color}33`;
              ctx.fill();
            }
            ctx.beginPath();
            if (el.dashed) ctx.setLineDash([6, 5]);
            ctx.strokeStyle = el.color;
            ctx.lineWidth = 2.6;
            pts.forEach(([px, py], idx) => {
              if (idx === 0) ctx.moveTo(px * W, py * H);
              else ctx.lineTo(px * W, py * H);
            });
            ctx.stroke();
            ctx.setLineDash([]);
            if (el.label) {
              const last = pts[pts.length - 1];
              ctx.fillStyle = el.color;
              ctx.font = '600 12px ui-monospace, monospace';
              ctx.textAlign = 'left';
              ctx.fillText(el.label, Math.min(W - 110, last[0] * W + 6), Math.max(22, last[1] * H - 6));
            }
            ctx.restore();
          } else if (el.kind === 'node') {
            const nx = el.x * W;
            const ny = el.y * H;
            const nw = el.w * W;
            const nh = el.h * H;
            ctx.save();
            ctx.strokeStyle = el.color;
            ctx.fillStyle = 'rgba(20, 19, 17, 0.92)';
            ctx.lineWidth = 1.8;
            if (el.shape === 'circle') {
              ctx.beginPath();
              ctx.ellipse(nx, ny, nw / 2, nh / 2, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            } else {
              drawRoundedRect(ctx, nx - nw / 2, ny - nh / 2, nw, nh, el.shape === 'pill' ? nh / 2 : 9);
              ctx.fill();
              ctx.stroke();
            }
            ctx.fillStyle = '#f3f1ea';
            ctx.font = '600 11.5px ui-sans-serif, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(el.label, nx, ny, nw - 12);
            ctx.restore();
          } else if (el.kind === 'arrow') {
            const x1 = el.from[0] * W;
            const y1 = el.from[1] * H;
            const x2 = el.to[0] * W;
            const y2 = el.to[1] * H;
            const angle = Math.atan2(y2 - y1, x2 - x1);
            ctx.save();
            ctx.strokeStyle = el.color;
            ctx.fillStyle = el.color;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x2, y2);
            ctx.lineTo(x2 - 9 * Math.cos(angle - 0.42), y2 - 9 * Math.sin(angle - 0.42));
            ctx.lineTo(x2 - 9 * Math.cos(angle + 0.42), y2 - 9 * Math.sin(angle + 0.42));
            ctx.closePath();
            ctx.fill();
            if (el.label) {
              ctx.font = '500 11px ui-sans-serif, system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(el.label, (x1 + x2) / 2, (y1 + y2) / 2 - 7);
            }
            ctx.restore();
          }
        }
      }

      // 3. Animated Flow Pulses (`flow`)
      for (const fl of st.flows) {
        if (fl.path.length < 2) continue;
        ctx.save();
        ctx.strokeStyle = `${fl.color}66`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        fl.path.forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(px * W, py * H);
          else ctx.lineTo(px * W, py * H);
        });
        ctx.stroke();

        const segCount = fl.path.length - 1;
        for (let d = 0; d < 4; d++) {
          const prog = ((tSec * 0.32 * fl.speed + d * 0.25) % 1) * segCount;
          const idx = Math.min(segCount - 1, Math.floor(prog));
          const frac = prog - idx;
          const [ax, ay] = fl.path[idx];
          const [bx, by] = fl.path[idx + 1];
          const px = (ax + (bx - ax) * frac) * W;
          const py = (ay + (by - ay) * frac) * H;
          ctx.fillStyle = fl.color;
          ctx.beginPath();
          ctx.arc(px, py, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 4. Spotlight box (`spotlight`)
      if (st.spotlightId) {
        const target = objMap.get(st.spotlightId);
        if (target) {
          const [bx, by, bw, bh] = target.bbox;
          const rx = bx * W;
          const ry = by * H;
          const rw = bw * W;
          const rh = bh * H;
          ctx.save();
          ctx.strokeStyle = '#d97757';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          drawRoundedRect(ctx, rx, ry, rw, rh, 10);
          ctx.stroke();
          ctx.setLineDash([]);
          if (st.spotlightLabel || target.label) {
            ctx.fillStyle = '#d97757';
            ctx.font = '600 11.5px ui-sans-serif, system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(st.spotlightLabel ?? target.label, rx + 4, Math.max(18, ry - 8));
          }
          ctx.restore();
        }
      }

      // 5. Callouts (`drawCallout`)
      for (const co of st.callouts.slice(-3)) {
        const target = objMap.get(co.targetId);
        const tx = target ? (target.bbox[0] + target.bbox[2] / 2) * W : W * 0.5;
        const ty = target ? Math.max(36, target.bbox[1] * H - 22) : H * 0.25;
        ctx.save();
        ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
        const tw = Math.min(W * 0.72, ctx.measureText(co.text).width + 20);
        const bx = Math.max(12, Math.min(W - tw - 12, tx - tw / 2));
        drawRoundedRect(ctx, bx, ty - 14, tw, 26, 8);
        ctx.fillStyle = 'rgba(20, 19, 17, 0.92)';
        ctx.fill();
        ctx.strokeStyle = co.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#f3f1ea';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(co.text, bx + tw / 2, ty - 1, tw - 14);
        ctx.restore();
      }

      // 6. In-Place Animation-vs-Math Equation Morph (`mathStep`)
      if (st.activeMath) {
        const m = st.activeMath;
        const mathY = st.diagrams.length > 0 ? H * 0.21 : H * 0.44;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (m.label) {
          ctx.fillStyle = '#d97757';
          ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif';
          ctx.fillText(m.label.toUpperCase(), W / 2, mathY - 28);
        }
        const fontSize = Math.min(34, Math.max(20, Math.round(W / 16)));
        ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillStyle = m.isFinal ? '#34d399' : '#f7f5ee';
        ctx.globalAlpha = 0.35 + 0.65 * stepProgress;
        ctx.fillText(m.expression, W / 2, mathY, W - 40);

        if (m.morphFrom && m.morphTo) {
          ctx.globalAlpha = 0.82;
          ctx.font = '500 12px ui-monospace, monospace';
          ctx.fillStyle = '#9ca3af';
          ctx.fillText(`${m.morphFrom}  →  ${m.morphTo}`, W / 2, mathY + 26);
        }
        if (m.note) {
          ctx.globalAlpha = 0.78;
          ctx.font = '400 12.5px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = '#d6d3cb';
          ctx.fillText(m.note, W / 2, mathY + (m.morphFrom ? 46 : 30), W - 48);
        }
        ctx.restore();
      }

      // 7. Physical Stickman Companion (`walkTo` + `interact`)
      if (scene.intent === 'explainer' || scene.intent === 'character') {
        drawStickman(ctx, sc.stickX * W, sc.stickY * H, Math.min(1.1, W / 560), st.interactAction, tSec, '#d97757');
      }

      ctx.restore(); // end camera transform

      // 8. Ambient Particles (`setMood`)
      if (st.particles !== 'none') {
        ctx.save();
        for (const p of particles) {
          const px = ((p.x + tSec * (st.particles === 'rain' ? 0.03 : 0.015)) % 1) * W;
          const py = ((p.y + tSec * (st.particles === 'rain' ? p.v * 6 : -p.v)) % 1 + 1) % 1 * H;
          if (st.particles === 'rain') {
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.38)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px - 2, py + 10);
            ctx.stroke();
          } else {
            ctx.fillStyle =
              st.particles === 'hearts'
                ? 'rgba(244, 114, 182, 0.55)'
                : st.particles === 'sparks'
                  ? 'rgba(52, 211, 153, 0.55)'
                  : 'rgba(250, 204, 21, 0.5)';
            ctx.beginPath();
            ctx.arc(px, py, p.s, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 9. Optional Live MNA Oscilloscope Overlay (reads rlcTraceRef without restarting loop!)
      const trace = rlcTraceRef.current;
      if (trace && trace.currentA.length > 2) {
        const ow = Math.min(200, W * 0.42);
        const oh = 68;
        const ox = W - ow - 14;
        const oy = 14;
        ctx.save();
        drawRoundedRect(ctx, ox, oy, ow, oh, 8);
        ctx.fillStyle = 'rgba(12, 12, 11, 0.88)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const maxI = Math.max(0.5, ...trace.currentA.map((v) => Math.abs(v)));
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        trace.currentA.forEach((val, idx) => {
          const px = ox + 8 + (idx / (trace.currentA.length - 1)) * (ow - 16);
          const py = oy + oh / 2 - (val / maxI) * (oh * 0.36);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.fillStyle = 'rgba(243, 241, 234, 0.72)';
        ctx.font = '500 10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`i(t) MNA · KCL < ${trace.maxKclResidual.toExponential(0)}`, ox + 8, oy + 12);
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [scene]);

  return (
    <div className="stage-shell">
      <div className="stage-canvas-wrap">
        <canvas ref={canvasRef} className="stage-canvas" aria-label={scene.title} />
        <div className="stage-hud-top">
          <span className="stage-title-pill">{scene.title}</span>
          <span className="stage-step-pill">
            {stepIdx + 1} / {scene.steps.length}
          </span>
        </div>
      </div>

      <div className="stage-transport">
        <button
          type="button"
          className="ghost-btn"
          onClick={() => setIsPlaying((p) => !p)}
          aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
        >
          {isPlaying ? 'Pause' : 'Play'}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, scene.steps.length - 1)}
          value={stepIdx}
          onChange={(e) => {
            setIsPlaying(false);
            setStepIdx(Number(e.target.value));
          }}
          className="stage-scrubber"
          aria-label="Animation timeline"
        />
        <button
          type="button"
          className="ghost-btn"
          onClick={() => {
            setStepIdx(0);
            setIsPlaying(true);
          }}
        >
          Replay
        </button>
      </div>

      {scene.controls && scene.controls.length > 0 && (
        <div className="stage-controls">
          {scene.controls.map((c) => (
            <label key={c.id} className="stage-slider-row">
              <span className="stage-slider-label">
                {c.label}: <strong>{(ctrlVals[c.id] ?? c.value).toFixed(1)}{c.unit}</strong>
              </span>
              <input
                type="range"
                min={c.min}
                max={c.max}
                step={(c.max - c.min) / 40}
                value={ctrlVals[c.id] ?? c.value}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setCtrlVals((prev) => ({ ...prev, [c.id]: val }));
                }}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
};
