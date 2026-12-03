import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CharacterRig,
  ChoreographyStep,
  LivingScene,
  MoodTheme,
  MotionStyle,
  ParticleKind,
} from '../core/schema';
import { BUILTIN_PERSONAS, type PersonaProfile } from '../core/personas';
import { solveSeriesRlcMna } from '../sim/circuitMna';
import { primeAudioContext, sendChatTurn, speakCompanion } from '../ai/client';

interface Props {
  scene: LivingScene;
  companion: CharacterRig;
  persona?: PersonaProfile;
  rawPhotoUrl: string;
  cutoutUrl: string;
  memories: string[];
  online: boolean;
  onBack: () => void;
}

type InteractAction = 'tap' | 'push' | 'sit' | 'pull' | 'celebrate';

interface StageVisualState {
  theme: MoodTheme;
  particles: ParticleKind;
  camera: { zoom: number; panX: number; panY: number };
  targetCamera: { zoom: number; panX: number; panY: number };
  animTargetId: string | null;
  animMotion: MotionStyle;
  animIntensity: number;
  animDx: number;
  animDy: number;
  interact: { action: InteractAction; x: number; y: number; untilMs: number } | null;
  math: {
    expression: string;
    morphFrom?: string;
    morphTo?: string;
    focusX: number;
    strike?: string;
    highlight?: string;
    note?: string;
    isFinal?: boolean;
    startedAtMs: number;
  } | null;
  spotlight: { targetId: string; label?: string; dimBackdrop: number } | null;
  callout: { targetId: string; text: string; color: string } | null;
  flow: { path: Array<[number, number]>; color: string; label?: string; speed: number } | null;
  circuitActive: boolean;
}

function getMoodGradient(theme: MoodTheme): [string, string] {
  switch (theme) {
    case 'warm_bloom':
      return ['rgba(254, 83, 187, 0.22)', 'rgba(251, 146, 60, 0.05)'];
    case 'soft_rain':
      return ['rgba(56, 189, 248, 0.18)', 'rgba(15, 23, 42, 0.12)'];
    case 'neon_lab':
      return ['rgba(0, 245, 160, 0.16)', 'rgba(8, 247, 254, 0.05)'];
    case 'twilight':
      return ['rgba(139, 92, 246, 0.20)', 'rgba(15, 23, 42, 0.10)'];
    case 'starlight':
      return ['rgba(96, 165, 250, 0.20)', 'rgba(30, 27, 75, 0.12)'];
    default:
      return ['rgba(8, 247, 254, 0.10)', 'rgba(6, 10, 22, 0)'];
  }
}

function getParticleColor(kind: ParticleKind): string {
  switch (kind) {
    case 'hearts':
      return 'rgba(254, 83, 187, 0.70)';
    case 'sparks':
      return 'rgba(0, 245, 160, 0.72)';
    case 'rain':
      return 'rgba(56, 189, 248, 0.58)';
    case 'stars':
      return 'rgba(250, 204, 21, 0.75)';
    case 'fireflies':
      return 'rgba(163, 230, 53, 0.70)';
    default:
      return 'rgba(8, 247, 254, 0.45)';
  }
}

export function LivingStage({ scene, companion, persona = BUILTIN_PERSONAS[0], rawPhotoUrl, cutoutUrl, memories, online, onBack }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const voiceName = persona.voiceName;
  const [stepIdx, setStepIdx] = useState(0);
  const [speech, setSpeech] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [recording, setRecording] = useState(false);

  // Interactive sliders (RLC Circuit controls)
  const [ctrlVals, setCtrlVals] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {
      voltage: 9,
      resistance: 2.5,
      inductance: 0.65,
      capacitance: 1.2,
    };
    for (const c of scene.controls || []) init[c.id] = c.value;
    for (const st of scene.steps) {
      if (st.op === 'pulseCircuit') {
        init.voltage = st.voltage;
        init.resistance = st.resistance;
        init.inductance = st.inductance;
        init.capacitance = st.capacitance;
      }
    }
    return init;
  });

  const hasMathSteps = useMemo(() => scene.steps.some((s) => s.op === 'mathStep'), [scene.steps]);
  const hasCircuit = useMemo(
    () => scene.simulation === 'rlc_mna' || scene.steps.some((s) => s.op === 'pulseCircuit'),
    [scene.simulation, scene.steps],
  );

  const charState = useRef({
    x: 0.22,
    y: 0.76,
    targetX: 0.24,
    targetY: 0.76,
    mood: 'happy',
  });

  const stageState = useRef<StageVisualState>({
    theme: 'default',
    particles: 'none',
    camera: { zoom: 1, panX: 0, panY: 0 },
    targetCamera: { zoom: 1, panX: 0, panY: 0 },
    animTargetId: null,
    animMotion: 'breathe',
    animIntensity: 1,
    animDx: 0,
    animDy: 0,
    interact: null,
    math: null,
    spotlight: null,
    callout: null,
    flow: null,
    circuitActive: false,
  });

  // Live deterministic MNA circuit solution (recomputed instantly when sliders move)
  const rlcTrace = useMemo(() => {
    if (!hasCircuit) return null;
    return solveSeriesRlcMna({
      voltage: ctrlVals.voltage ?? 9,
      resistance: ctrlVals.resistance ?? 2.5,
      inductance: ctrlVals.inductance ?? 0.65,
      capacitance: ctrlVals.capacitance ?? 1.2,
      durationSec: 6,
      dt: 0.03,
    });
  }, [hasCircuit, ctrlVals]);

  // Reset stage state when scene changes (anti-sticky)
  useEffect(() => {
    setStepIdx(0);
    setSpeech('');
    charState.current = { x: 0.22, y: 0.76, targetX: 0.24, targetY: 0.76, mood: 'happy' };
    stageState.current = {
      theme: 'default',
      particles: 'none',
      camera: { zoom: 1, panX: 0, panY: 0 },
      targetCamera: { zoom: 1, panX: 0, panY: 0 },
      animTargetId: null,
      animMotion: 'breathe',
      animIntensity: 1,
      animDx: 0,
      animDy: 0,
      interact: null,
      math: null,
      spotlight: null,
      callout: null,
      flow: null,
      circuitActive: hasCircuit,
    };

    const nextCtrls: Record<string, number> = {
      voltage: 9,
      resistance: 2.5,
      inductance: 0.65,
      capacitance: 1.2,
    };
    for (const c of scene.controls || []) nextCtrls[c.id] = c.value;
    for (const st of scene.steps) {
      if (st.op === 'pulseCircuit') {
        nextCtrls.voltage = st.voltage;
        nextCtrls.resistance = st.resistance;
        nextCtrls.inductance = st.inductance;
        nextCtrls.capacitance = st.capacitance;
      }
    }
    setCtrlVals(nextCtrls);

    const timers: number[] = [];
    let acc = 350;
    scene.steps.forEach((st, i) => {
      timers.push(window.setTimeout(() => setStepIdx(i), acc));
      acc += st.op === 'speak' ? 3200 : st.op === 'mathStep' ? 1800 : 1000;
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [scene, hasCircuit]);

  // Apply current choreography step deterministically across all 12 v1.1 ops
  useEffect(() => {
    const step: ChoreographyStep | undefined = scene.steps[stepIdx];
    if (!step) return;
    const st = stageState.current;

    switch (step.op) {
      case 'setMood':
        st.theme = step.theme;
        st.particles = step.particles;
        break;
      case 'camera':
        st.targetCamera = { zoom: step.zoom, panX: step.panX, panY: step.panY };
        break;
      case 'speak':
        setSpeech(step.caption || step.text);
        speakCompanion(step.text, online, voiceName);
        break;
      case 'animateObject':
        st.animTargetId = step.targetId;
        st.animMotion = step.motion;
        st.animIntensity = step.intensity;
        st.animDx = step.dx ?? 0;
        st.animDy = step.dy ?? 0;
        break;
      case 'walkTo':
        charState.current.targetX = step.x;
        charState.current.targetY = step.y;
        break;
      case 'interact':
        charState.current.targetX = step.x;
        charState.current.targetY = step.y;
        st.interact = {
          action: step.action,
          x: step.x,
          y: step.y,
          untilMs: performance.now() + step.durationMs,
        };
        break;
      case 'emote':
        charState.current.mood = step.mood;
        break;
      case 'spotlight':
        st.spotlight = {
          targetId: step.targetId,
          label: step.label,
          dimBackdrop: step.dimBackdrop,
        };
        break;
      case 'flow':
        st.flow = {
          path: step.path,
          color: step.color,
          label: step.label,
          speed: step.speed,
        };
        break;
      case 'mathStep':
        st.math = {
          expression: step.expression,
          morphFrom: step.morphFrom,
          morphTo: step.morphTo,
          focusX: step.focusX ?? 0.5,
          strike: step.strike,
          highlight: step.highlight,
          note: step.note,
          isFinal: step.isFinal,
          startedAtMs: performance.now(),
        };
        break;
      case 'drawCallout':
        st.callout = {
          targetId: step.targetId,
          text: step.text,
          color: step.color,
        };
        break;
      case 'pulseCircuit':
        st.circuitActive = step.active;
        setCtrlVals((prev) => ({
          ...prev,
          voltage: step.voltage,
          resistance: step.resistance,
          inductance: step.inductance,
          capacitance: step.capacitance,
        }));
        break;
    }
  }, [scene, stepIdx, online, voiceName]);

  // Per-frame values the canvas loop reads through a ref, so step changes and slider
  // drags do not tear down the RAF loop or reload the stage images (avoids flicker).
  const liveRef = useRef({ stepIdx, rlcTrace, ctrlVals });
  liveRef.current = { stepIdx, rlcTrace, ctrlVals };

  // Main 60 FPS Living Canvas Loop (Canvas 2D)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;

    const bgImg = new Image();
    bgImg.src = rawPhotoUrl;
    const cutImg = new Image();
    cutImg.src = cutoutUrl;
    const compImg = new Image();
    compImg.src = companion.textureDataUrl || cutoutUrl;

    const particles = Array.from({ length: 26 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vy: 0.14 + Math.random() * 0.28,
      size: 3 + Math.random() * 5,
      phase: Math.random() * Math.PI * 2,
    }));

    let raf = 0;
    let lastT = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const { stepIdx, rlcTrace, ctrlVals } = liveRef.current;
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const tSec = now / 1000;
      const W = canvas.width;
      const H = canvas.height;
      const st = stageState.current;

      // Smooth camera interpolation
      const camLerp = Math.min(1, dt * 4.5);
      st.camera.zoom += (st.targetCamera.zoom - st.camera.zoom) * camLerp;
      st.camera.panX += (st.targetCamera.panX - st.camera.panX) * camLerp;
      st.camera.panY += (st.targetCamera.panY - st.camera.panY) * camLerp;

      // 1. Backdrop: pure #000000 for Animation vs. Math mode; obsidian + faint paper otherwise
      ctx.fillStyle = hasMathSteps ? '#000000' : '#060a16';
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.translate(W / 2 - st.camera.panX * W, H / 2 - st.camera.panY * H);
      ctx.scale(st.camera.zoom, st.camera.zoom);
      ctx.translate(-W / 2, -H / 2);

      if (!hasMathSteps && bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = scene.intent === 'story_scene' ? 0.28 : 0.34;
        ctx.drawImage(bgImg, 0, 0, W, H);
        ctx.restore();
      }

      // 2. Mood glow overlay
      if (st.theme !== 'default' && !hasMathSteps) {
        const [c0, c1] = getMoodGradient(st.theme);
        const grad = ctx.createRadialGradient(W * 0.5, H * 0.45, 24, W * 0.5, H * 0.45, W * 0.65);
        grad.addColorStop(0, c0);
        grad.addColorStop(1, c1);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }

      // 3. Lifted user ink cutout (omitted on pure #000000 math stage)
      if (!hasMathSteps && cutImg.complete && cutImg.naturalWidth > 0) {
        ctx.save();
        const k = st.animIntensity;
        if (scene.intent === 'character') {
          const breathe = 1 + 0.028 * Math.sin(tSec * 2.1);
          const swayA = 0.035 * Math.sin(tSec * 1.25);
          const lift = 2.5 * Math.sin(tSec * 2.1);
          ctx.translate(W / 2, H * 0.92);
          ctx.rotate(swayA);
          ctx.scale(1 / Math.sqrt(breathe), breathe);
          ctx.translate(-W / 2, -H * 0.92 - lift);
        } else if (st.animTargetId) {
          const tx = st.animDx * W * Math.sin(tSec * 1.8);
          const ty = st.animDy * H * Math.sin(tSec * 1.8);
          ctx.translate(W / 2 + tx, H / 2 + ty);
          switch (st.animMotion) {
            case 'bounce':
              ctx.translate(0, -Math.abs(Math.sin(tSec * 3.4)) * 12 * k);
              break;
            case 'sway':
              ctx.rotate(0.05 * k * Math.sin(tSec * 2.1));
              break;
            case 'spin':
              ctx.rotate((tSec * 1.2 * k) % (Math.PI * 2));
              break;
            case 'pulse': {
              const p = 1 + 0.06 * k * Math.sin(tSec * 3.6);
              ctx.scale(p, p);
              break;
            }
            case 'float':
              ctx.translate(0, Math.sin(tSec * 1.8) * 8 * k);
              break;
            case 'glide':
              ctx.translate(Math.sin(tSec * 1.4) * 18 * k, 0);
              break;
            default: {
              const b = 1 + 0.025 * k * Math.sin(tSec * 2.2);
              ctx.scale(b, b);
              break;
            }
          }
          ctx.translate(-W / 2, -H / 2);
        }

        ctx.shadowColor = scene.intent === 'story_scene' ? '#FE53BB' : '#08F7FE';
        ctx.shadowBlur = 12;
        ctx.drawImage(cutImg, 0, 0, W, H);
        ctx.restore();
      }

      // 4. Spotlight dim + illuminated object
      if (st.spotlight) {
        const obj = scene.objects.find((o) => o.id === st.spotlight?.targetId);
        if (obj) {
          const [bx, by, bw, bh] = obj.bbox;
          ctx.save();
          ctx.fillStyle = `rgba(2, 6, 18, ${st.spotlight.dimBackdrop})`;
          ctx.fillRect(0, 0, W, H);
          ctx.clearRect(bx * W, by * H, bw * W, bh * H);
          if (cutImg.complete && cutImg.naturalWidth > 0 && !hasMathSteps) {
            ctx.drawImage(
              cutImg,
              bx * cutImg.naturalWidth,
              by * cutImg.naturalHeight,
              bw * cutImg.naturalWidth,
              bh * cutImg.naturalHeight,
              bx * W,
              by * H,
              bw * W,
              bh * H,
            );
          }
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.strokeRect(bx * W, by * H, bw * W, bh * H);
          if (st.spotlight.label) {
            ctx.fillStyle = 'rgba(4, 8, 20, 0.9)';
            ctx.fillRect(bx * W, Math.max(4, by * H - 22), Math.min(240, st.spotlight.label.length * 7 + 16), 19);
            ctx.fillStyle = '#38bdf8';
            ctx.font = '600 11px sans-serif';
            ctx.fillText(st.spotlight.label, bx * W + 6, Math.max(17, by * H - 9));
          }
          ctx.restore();
        }
      }

      // 5. Flow pulses along polyline path
      const activeFlow =
        st.flow ||
        (hasCircuit && st.circuitActive
          ? {
              path: [
                [0.23, 0.26],
                [0.76, 0.26],
                [0.76, 0.76],
                [0.23, 0.76],
                [0.23, 0.26],
              ] as Array<[number, number]>,
              color: '#00F5A0',
              label: undefined,
              speed: 0.25 + ((ctrlVals.voltage ?? 9) / Math.max(1, ctrlVals.resistance ?? 2.5)) * 0.14,
            }
          : null);

      if (activeFlow && activeFlow.path.length >= 2) {
        const pts = activeFlow.path;
        const segCount = pts.length - 1;
        ctx.save();
        ctx.strokeStyle = activeFlow.color;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * W, pts[i][1] * H);
        ctx.stroke();

        ctx.globalAlpha = 1;
        for (let p = 0; p < 8; p++) {
          const u = ((tSec * activeFlow.speed + p / 8) % 1) * segCount;
          const seg = Math.min(segCount - 1, Math.floor(u));
          const f = u - Math.floor(u);
          const a = pts[seg];
          const b = pts[seg + 1];
          const px = (a[0] + (b[0] - a[0]) * f) * W;
          const py = (a[1] + (b[1] - a[1]) * f) * H;
          ctx.fillStyle = activeFlow.color;
          ctx.shadowColor = activeFlow.color;
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. Live MNA Oscilloscope when RLC simulation is active
      if (hasCircuit && rlcTrace) {
        const peakI = Math.max(0.2, ...rlcTrace.currentA.map(Math.abs));
        const ow = 156;
        const oh = 58;
        const ox = W - ow - 10;
        const oy = H - oh - 10;
        ctx.save();
        ctx.fillStyle = 'rgba(4, 8, 20, 0.88)';
        ctx.strokeStyle = 'rgba(8, 247, 254, 0.45)';
        ctx.lineWidth = 1;
        ctx.fillRect(ox, oy, ow, oh);
        ctx.strokeRect(ox, oy, ow, oh);
        ctx.strokeStyle = '#00F5A0';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        rlcTrace.currentA.forEach((iv, i) => {
          const x = ox + (i / (rlcTrace.currentA.length - 1)) * ow;
          const y = oy + oh - 8 - (iv / (peakI * 1.25)) * (oh - 18);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.fillStyle = '#9aa9c4';
        ctx.font = '10px monospace';
        ctx.fillText(`I_peak ${peakI.toFixed(2)}A (MNA)`, ox + 6, oy + 12);
        ctx.restore();
      }

      // 7. Animation vs. Math centered equation & in-place morph
      if (hasMathSteps && st.math) {
        const m = st.math;
        const elapsed = (now - m.startedAtMs) / 1000;
        const morphAlpha = m.morphFrom && m.morphTo ? Math.min(1, elapsed / 0.85) : 1;
        const displayExpr = morphAlpha < 0.45 && m.morphFrom ? m.morphFrom : m.morphTo || m.expression;

        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = m.isFinal ? '700 32px "JetBrains Mono", monospace' : '600 28px "JetBrains Mono", monospace';
        ctx.fillStyle = m.isFinal ? '#00F5A0' : '#F8FAFC';
        ctx.shadowColor = m.isFinal ? '#00F5A0' : '#38bdf8';
        ctx.shadowBlur = m.isFinal ? 16 : 8;
        ctx.globalAlpha = 0.35 + 0.65 * Math.abs(morphAlpha * 2 - 1);
        ctx.fillText(displayExpr, W * m.focusX, H * 0.44);
        ctx.globalAlpha = 1;

        if (m.note) {
          ctx.font = '500 13px sans-serif';
          ctx.fillStyle = '#94a3b8';
          ctx.shadowBlur = 0;
          ctx.fillText(m.note, W * 0.5, H * 0.56);
        }
        ctx.restore();
      }

      // 8. Draw Callout & Speak highlight bounding box
      const activeStep = scene.steps[stepIdx];
      const hlId =
        st.callout?.targetId ||
        (activeStep?.op === 'speak' ? activeStep.highlightTargetId : undefined);
      if (hlId) {
        const obj = scene.objects.find((o) => o.id === hlId);
        if (obj) {
          const [bx, by, bw, bh] = obj.bbox;
          const tagText = st.callout?.targetId === hlId ? st.callout.text : obj.label;
          const tagColor = st.callout?.targetId === hlId ? st.callout.color : '#08F7FE';
          ctx.save();
          ctx.strokeStyle = tagColor;
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 2;
          ctx.strokeRect(bx * W, by * H, bw * W, bh * H);
          ctx.fillStyle = 'rgba(4, 8, 20, 0.88)';
          ctx.fillRect(bx * W, Math.max(4, by * H - 22), Math.min(240, tagText.length * 7 + 16), 19);
          ctx.fillStyle = tagColor;
          ctx.font = '600 11px sans-serif';
          ctx.fillText(tagText, bx * W + 6, Math.max(17, by * H - 9));
          ctx.restore();
        }
      }

      // 9. Mood particles
      if (st.particles !== 'none') {
        ctx.save();
        ctx.fillStyle = getParticleColor(st.particles);
        for (const pt of particles) {
          pt.y += (st.particles === 'rain' ? pt.vy : -pt.vy) * dt * 0.4;
          if (pt.y < -0.05) {
            pt.y = 1.05;
            pt.x = Math.random();
          } else if (pt.y > 1.05) {
            pt.y = -0.05;
            pt.x = Math.random();
          }
          const px = (pt.x + Math.sin(tSec * 2 + pt.phase) * 0.015) * W;
          const py = pt.y * H;
          ctx.beginPath();
          ctx.arc(px, py, pt.size * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 10. Animated Drawn Companion Rig (walks & performs interact poses)
      const cs = charState.current;
      cs.x += (cs.targetX - cs.x) * Math.min(1, dt * 4);
      cs.y += (cs.targetY - cs.y) * Math.min(1, dt * 4);
      const interacting = st.interact && now < st.interact.untilMs;
      const interactLift = interacting && st.interact?.action === 'celebrate' ? -Math.abs(Math.sin(tSec * 8)) * 12 : 0;
      const bob = Math.sin(tSec * 5.2) * 4 + interactLift;
      const sway = interacting && st.interact?.action === 'push' ? 0.18 : Math.sin(tSec * 3.1) * 0.07;

      if (scene.intent !== 'character' && compImg.complete && compImg.naturalWidth > 0) {
        const cx = cs.x * W;
        const cy = cs.y * H + bob;
        const size = 92;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(sway);
        ctx.shadowColor = '#08F7FE';
        ctx.shadowBlur = 10;
        ctx.drawImage(compImg, -size / 2, -size / 2, size, size);
        ctx.restore();

        if (interacting && st.interact) {
          ctx.save();
          ctx.strokeStyle = '#00F5A0';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(st.interact.x * W, st.interact.y * H, 14 + Math.sin(tSec * 12) * 4, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [scene, companion, rawPhotoUrl, cutoutUrl, hasMathSteps, hasCircuit]);

  const recordClip = () => {
    const canvas = canvasRef.current;
    if (!canvas || recording || !('MediaRecorder' in window)) return;
    try {
      const stream = canvas.captureStream(30);
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        setRecording(false);
        const blob = new Blob(chunks, { type: 'video/webm' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `skymate-${scene.intent}.webm`;
        a.click();
      };
      setRecording(true);
      rec.start();
      window.setTimeout(() => rec.stop(), 6000);
    } catch {
      setRecording(false);
    }
  };

  const askFriend = async () => {
    const msg = chatInput.trim();
    if (!msg || chatBusy) return;
    primeAudioContext();
    setChatInput('');
    setChatBusy(true);
    const { reply, mood } = await sendChatTurn({
      message: msg,
      scene,
      memories,
      companionName: companion.name,
      online,
    });
    charState.current.mood = mood;
    setSpeech(reply);
    speakCompanion(reply, online, voiceName);
    setChatBusy(false);
  };

  return (
    <section className="panel stage-panel">
      <div className="row between">
        <div>
          <h2>{scene.title}</h2>
          <small className="muted">
            Companion: <b>{companion.name}</b> · Voice: <b>{persona.name}</b> ({voiceName}) · {online ? 'Online AI' : 'Offline Engine'}
          </small>
        </div>
        <div className="row">
          <button className={`btn small ${recording ? 'danger' : ''}`} onClick={recordClip}>
            {recording ? 'Recording 6s…' : 'Record Clip'}
          </button>
          <button className="btn ghost small" onClick={onBack}>
            Shelf
          </button>
        </div>
      </div>

      <div className="canvas-wrap">
        <canvas ref={canvasRef} width={480} height={320} />
      </div>

      {speech && (
        <div className="speech-bubble">
          <b>{companion.name}:</b> {speech}
        </div>
      )}

      {scene.controls && scene.controls.length > 0 && (
        <div className="sliders-box">
          {scene.controls.map((c) => (
            <label key={c.id} className="slider-row">
              <span>
                {c.label}: <b>{(ctrlVals[c.id] ?? c.value).toFixed(1)} {c.unit}</b>
              </span>
              <input
                type="range"
                min={c.min}
                max={c.max}
                step={(c.max - c.min) / 40}
                value={ctrlVals[c.id] ?? c.value}
                onChange={(e) => setCtrlVals((prev) => ({ ...prev, [c.id]: Number(e.target.value) }))}
              />
            </label>
          ))}
        </div>
      )}

      {/* Step Scrubber */}
      <div className="row between small muted">
        <span>
          Beat {stepIdx + 1} / {scene.steps.length}
        </span>
        <div className="row">
          <button className="btn small ghost" disabled={stepIdx <= 0} onClick={() => setStepIdx((i) => Math.max(0, i - 1))}>
            Prev
          </button>
          <button
            className="btn small ghost"
            disabled={stepIdx >= scene.steps.length - 1}
            onClick={() => setStepIdx((i) => Math.min(scene.steps.length - 1, i + 1))}
          >
            Next
          </button>
        </div>
      </div>

      {/* Talk to Your Companion */}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void askFriend();
        }}
      >
        <input
          className="text-input grow"
          placeholder={`Talk to ${companion.name} about this page…`}
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
        />
        <button className="btn primary" type="submit" disabled={!chatInput.trim() || chatBusy}>
          {chatBusy ? '…' : 'Ask'}
        </button>
      </form>
    </section>
  );
}
