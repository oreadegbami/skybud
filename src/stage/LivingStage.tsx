import { useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterRig, LivingScene } from '../core/schema';
import { solveSeriesRlcMna } from '../sim/circuitMna';
import {
  createVehicleWorld,
  disposeVehicleWorld,
  stepVehicle,
  vehicleGeometryFromObjects,
  type VehicleGeometry,
  type VehicleWorld,
} from '../sim/vehiclePhysics';
import { primeAudioContext, sendChatTurn, speakCompanion } from '../ai/client';

interface Props {
  scene: LivingScene;
  companion: CharacterRig;
  rawPhotoUrl: string;
  cutoutUrl: string;
  memories: string[];
  online: boolean;
  onBack: () => void;
}

export function LivingStage({ scene, companion, rawPhotoUrl, cutoutUrl, memories, online, onBack }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [speech, setSpeech] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [recording, setRecording] = useState(false);

  // Interactive sliders (Circuit / Study controls)
  const [ctrlVals, setCtrlVals] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = { voltage: 9, resistance: 2.5, capacitance: 1.2 };
    for (const c of scene.controls || []) init[c.id] = c.value;
    return init;
  });

  // Vehicle pedal controls for Toybox mode
  const pedalRef = useRef<-1 | 0 | 1>(0);
  const truckState = useRef({ x: 0, y: 0, vx: 0, wheelAngle: 0 });
  const physRef = useRef<{
    world: VehicleWorld;
    geo: VehicleGeometry;
    body: HTMLCanvasElement | null;
    wheels: HTMLCanvasElement[];
  } | null>(null);
  const charState = useRef({ x: 0.2, y: 0.76, targetX: 0.25, targetY: 0.76, mood: 'happy', mounted: false });

  // Live deterministic MNA circuit solution (recomputed instantly when sliders move!)
  const rlcTrace = useMemo(() => {
    if (scene.intent !== 'circuit') return null;
    return solveSeriesRlcMna({
      voltage: ctrlVals.voltage ?? 9,
      resistance: ctrlVals.resistance ?? 2.5,
      inductance: 0.65,
      capacitance: ctrlVals.capacitance ?? 1.2,
      durationSec: 6,
      dt: 0.03,
    });
  }, [scene.intent, ctrlVals]);

  // Apply current choreography step
  useEffect(() => {
    const step = scene.steps[stepIdx];
    if (!step) return;
    if (step.op === 'walkTo') {
      charState.current.targetX = step.x;
      charState.current.targetY = step.y;
    } else if (step.op === 'emote') {
      charState.current.mood = step.mood;
    } else if (step.op === 'mountVehicle') {
      charState.current.mounted = true;
    } else if (step.op === 'speak') {
      setSpeech(step.text);
      speakCompanion(step.text, online);
    }
  }, [scene, stepIdx, online]);

  // Auto-advance choreography beats smoothly
  useEffect(() => {
    setStepIdx(0);
    setSpeech('');
    charState.current.mounted = scene.intent === 'toybox';
    const timers: number[] = [];
    let acc = 400;
    scene.steps.forEach((st, i) => {
      timers.push(window.setTimeout(() => setStepIdx(i), acc));
      acc += st.op === 'speak' ? 3200 : 1000;
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [scene]);

  // Toybox: matter-js world (gravity, rolling momentum, ramp bounce, wheel spin) built from the drawn vehicle
  useEffect(() => {
    if (scene.intent !== 'toybox') {
      physRef.current = null;
      return;
    }
    const W = 480;
    const H = 320;
    const geo = vehicleGeometryFromObjects(scene.objects, W, H);
    const s = geo.scale;
    const avgR = (geo.wheels[0].r + geo.wheels[1].r) / 2;
    const world = createVehicleWorld(W, H, {
      chassisW: geo.chassis.w * s,
      chassisH: geo.chassis.h * s,
      wheelR: avgR * s,
      wheelAnchors: geo.wheels.map((w) => ({ x: (w.cx - geo.chassis.cx) * s, y: (w.cy - geo.chassis.cy) * s })),
    });
    const ph = { world, geo, body: null as HTMLCanvasElement | null, wheels: [] as HTMLCanvasElement[] };
    physRef.current = ph;

    // Pre-cut sprites: vehicle body with the drawn wheels erased, plus one sprite per wheel (they spin)
    const img = new Image();
    img.onload = () => {
      // Normalize to the stage frame first (SVG cutouts may report a default intrinsic size)
      const frame = document.createElement('canvas');
      frame.width = W;
      frame.height = H;
      frame.getContext('2d')!.drawImage(img, 0, 0, W, H);
      const ix = 1;
      const iy = 1;
      const src = frame;
      const sp = geo.sprite;
      const body = document.createElement('canvas');
      body.width = Math.max(1, Math.round(sp.w));
      body.height = Math.max(1, Math.round(sp.h));
      const bctx = body.getContext('2d')!;
      bctx.drawImage(src, sp.x * ix, sp.y * iy, sp.w * ix, sp.h * iy, 0, 0, sp.w, sp.h);
      bctx.globalCompositeOperation = 'destination-out';
      for (const w of geo.wheels) {
        bctx.beginPath();
        bctx.arc(w.cx - sp.x, w.cy - sp.y, w.r * 1.08, 0, Math.PI * 2);
        bctx.fill();
      }
      ph.body = body;
      ph.wheels = geo.wheels.map((w) => {
        const d = Math.max(2, Math.round(w.r * 2.2));
        const c = document.createElement('canvas');
        c.width = d;
        c.height = d;
        const wctx = c.getContext('2d')!;
        wctx.beginPath();
        wctx.arc(d / 2, d / 2, w.r * 1.08, 0, Math.PI * 2);
        wctx.clip();
        wctx.drawImage(src, (w.cx - d / 2) * ix, (w.cy - d / 2) * iy, d * ix, d * iy, 0, 0, d, d);
        return c;
      });
    };
    img.src = cutoutUrl;

    return () => {
      disposeVehicleWorld(world);
      if (physRef.current === ph) physRef.current = null;
    };
  }, [scene, cutoutUrl]);

  // Main 60 FPS Living Canvas Loop (Canvas 2D; toybox physics via matter-js)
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

    const particles = Array.from({ length: 24 }, () => ({
      x: Math.random(),
      y: Math.random(),
      vy: 0.12 + Math.random() * 0.25,
      size: 3 + Math.random() * 5,
      phase: Math.random() * Math.PI * 2,
    }));

    let raf = 0;
    let lastT = performance.now();

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const tSec = now / 1000;
      const W = canvas.width;
      const H = canvas.height;

      // 1. Dark obsidian + faint paper backdrop
      ctx.fillStyle = '#060a16';
      ctx.fillRect(0, 0, W, H);
      if (bgImg.complete && bgImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = scene.intent === 'journal_card' ? 0.24 : 0.34;
        ctx.drawImage(bgImg, 0, 0, W, H);
        ctx.restore();
      }

      // 2. Mood glow overlay
      if (scene.intent === 'journal_card') {
        const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.8);
        const grad = ctx.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.45, W * 0.55);
        grad.addColorStop(0, `rgba(254, 83, 187, ${0.14 + pulse * 0.1})`);
        grad.addColorStop(1, 'rgba(6, 10, 22, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }

      // 3. Lifted user ink cutout (animated by intent!)
      if (cutImg.complete && cutImg.naturalWidth > 0) {
        ctx.save();
        const ph = scene.intent === 'toybox' ? physRef.current : null;
        if (ph) {
          // Real rigid-body physics: gravity, momentum, ramp hops, spinning drawn wheels
          const st = stepVehicle(ph.world, pedalRef.current, dt * 1000);
          const { geo } = ph;
          const sc = geo.scale;
          ctx.shadowColor = '#00F5A0';
          ctx.shadowBlur = 12;
          // ground line + ramp hint
          ctx.save();
          ctx.strokeStyle = 'rgba(0, 245, 160, 0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, H - 22);
          ctx.lineTo(W * 0.74 - 45, H - 22);
          ctx.lineTo(W * 0.74 + 45, H - 40);
          ctx.lineTo(W * 0.74 + 45, H - 22);
          ctx.lineTo(W, H - 22);
          ctx.stroke();
          ctx.restore();
          if (ph.body) {
            ctx.save();
            ctx.translate(st.x, st.y);
            ctx.rotate(st.angle);
            ctx.scale(sc, sc);
            ctx.drawImage(ph.body, geo.sprite.x - geo.chassis.cx, geo.sprite.y - geo.chassis.cy, geo.sprite.w, geo.sprite.h);
            ctx.restore();
          }
          st.wheels.forEach((w, i) => {
            ctx.save();
            ctx.translate(w.x, w.y);
            ctx.rotate(w.angle);
            const spr = ph.wheels[i];
            if (spr) {
              const d = spr.width * sc;
              ctx.drawImage(spr, -d / 2, -d / 2, d, d);
            }
            // neon spoke so the spin reads even on a perfectly round drawn wheel
            ctx.strokeStyle = '#08F7FE';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-w.r * 0.7, 0);
            ctx.lineTo(w.r * 0.7, 0);
            ctx.stroke();
            ctx.restore();
          });
          truckState.current.x = st.x - W / 2;
          truckState.current.y = st.y - (geo.chassis.h * sc) / 2 - 34;
          truckState.current.vx = st.speed;
          truckState.current.wheelAngle = st.wheels[0]?.angle ?? 0;
        } else if (scene.intent === 'character') {
          // Idle breathing + gentle sway, pivoting at the feet so the drawing feels alive
          const breathe = 1 + 0.028 * Math.sin(tSec * 2.1);
          const swayA = 0.035 * Math.sin(tSec * 1.25);
          const lift = 2.5 * Math.sin(tSec * 2.1);
          ctx.translate(W / 2, H * 0.92);
          ctx.rotate(swayA);
          ctx.scale(1 / Math.sqrt(breathe), breathe);
          ctx.translate(-W / 2, -H * 0.92 - lift);
        } else if (scene.intent === 'journal_card') {
          const beat = 1 + 0.055 * Math.pow(Math.max(0, Math.sin(tSec * 3.6)), 4);
          ctx.translate(W / 2, H / 2);
          ctx.scale(beat, beat);
          ctx.translate(-W / 2, -H / 2);
        }
        if (!ph) {
          ctx.shadowColor = scene.intent === 'journal_card' ? '#FE53BB' : '#08F7FE';
          ctx.shadowBlur = 12;
          ctx.drawImage(cutImg, 0, 0, W, H);
        }
        ctx.restore();
      }

      // 4. Circuit mode: glowing current pulses flowing around the loop + mini live MNA oscilloscope!
      if (scene.intent === 'circuit' && rlcTrace) {
        const peakI = Math.max(0.2, ...rlcTrace.currentA.map(Math.abs));
        const speed = 0.25 + (ctrlVals.voltage ?? 9) / Math.max(1, ctrlVals.resistance ?? 2.5) * 0.14;
        // Loop path along normalized circuit box
        const pts: Array<[number, number]> = [
          [0.23 * W, 0.26 * H],
          [0.76 * W, 0.26 * H],
          [0.76 * W, 0.76 * H],
          [0.23 * W, 0.76 * H],
        ];
        ctx.save();
        for (let p = 0; p < 10; p++) {
          const u = ((tSec * speed + p / 10) % 1) * 4;
          const seg = Math.floor(u) % 4;
          const f = u - Math.floor(u);
          const a = pts[seg];
          const b = pts[(seg + 1) % 4];
          const px = a[0] + (b[0] - a[0]) * f;
          const py = a[1] + (b[1] - a[1]) * f;
          ctx.fillStyle = '#00F5A0';
          ctx.shadowColor = '#00F5A0';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        // Mini MNA oscilloscope in bottom-right corner
        const ow = 156;
        const oh = 58;
        const ox = W - ow - 10;
        const oy = H - oh - 10;
        ctx.fillStyle = 'rgba(4, 8, 20, 0.86)';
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

      // 5. Highlight target bounding box if current step points/speaks about an object
      const activeStep = scene.steps[stepIdx];
      const hlId =
        activeStep?.op === 'pointAt'
          ? activeStep.targetId
          : activeStep?.op === 'speak'
            ? activeStep.highlightTargetId
            : undefined;
      if (hlId) {
        const obj = scene.objects.find((o) => o.id === hlId);
        if (obj) {
          const [bx, by, bw, bh] = obj.bbox;
          ctx.save();
          ctx.strokeStyle = '#08F7FE';
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 2;
          ctx.strokeRect(bx * W, by * H, bw * W, bh * H);
          ctx.fillStyle = 'rgba(4, 8, 20, 0.85)';
          ctx.fillRect(bx * W, Math.max(4, by * H - 22), Math.min(200, obj.label.length * 7 + 14), 19);
          ctx.fillStyle = '#08F7FE';
          ctx.font = '600 11px sans-serif';
          ctx.fillText(obj.label, bx * W + 6, Math.max(17, by * H - 9));
          ctx.restore();
        }
      }

      // 6. Floating mood particles (hearts / sparks)
      if (scene.intent === 'journal_card' || scene.intent === 'circuit') {
        ctx.save();
        for (const pt of particles) {
          pt.y -= pt.vy * dt * 0.35;
          if (pt.y < -0.05) {
            pt.y = 1.05;
            pt.x = Math.random();
          }
          const px = (pt.x + Math.sin(tSec * 2 + pt.phase) * 0.015) * W;
          const py = pt.y * H;
          ctx.fillStyle = scene.intent === 'journal_card' ? 'rgba(254, 83, 187, 0.55)' : 'rgba(8, 247, 254, 0.45)';
          ctx.beginPath();
          ctx.arc(px, py, pt.size * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 7. Animated Drawn Companion Rig (smoothly walks, breathes, hops into vehicles!)
      const cs = charState.current;
      cs.x += (cs.targetX - cs.x) * Math.min(1, dt * 4);
      cs.y += (cs.targetY - cs.y) * Math.min(1, dt * 4);
      const bob = Math.sin(tSec * 5.2) * 4;
      const sway = Math.sin(tSec * 3.1) * 0.07;

      if (scene.intent !== 'character' && compImg.complete && compImg.naturalWidth > 0) {
        const cx = cs.mounted ? W * 0.5 + truckState.current.x : cs.x * W;
        const cy = cs.mounted ? (physRef.current ? truckState.current.y : H * 0.48) : cs.y * H + bob;
        const size = 96;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(sway);
        ctx.shadowColor = '#08F7FE';
        ctx.shadowBlur = 10;
        ctx.drawImage(compImg, -size / 2, -size / 2, size, size);
        ctx.restore();
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [scene, companion, rawPhotoUrl, cutoutUrl, rlcTrace, ctrlVals, stepIdx]);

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
    speakCompanion(reply, online);
    setChatBusy(false);
  };

  return (
    <section className="panel stage-panel">
      <div className="row between">
        <div>
          <h2>{scene.title}</h2>
          <small className="muted">
            Companion: <b>{companion.name}</b> · {online ? 'Online AI' : 'Offline Engine'}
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

      {/* Interactive Mode Controls */}
      {scene.intent === 'toybox' && (
        <div className="row">
          <button
            className="btn grow"
            onPointerDown={() => (pedalRef.current = -1)}
            onPointerUp={() => (pedalRef.current = 0)}
            onPointerLeave={() => (pedalRef.current = 0)}
          >
            ◀ Reverse
          </button>
          <button
            className="btn primary grow"
            onPointerDown={() => (pedalRef.current = 1)}
            onPointerUp={() => (pedalRef.current = 0)}
            onPointerLeave={() => (pedalRef.current = 0)}
          >
            Gas ▶
          </button>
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
