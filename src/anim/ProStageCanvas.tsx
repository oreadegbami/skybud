import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  applyCameraTransform,
  computeAutoFrameCamera,
  computeStageSafeViewport,
  createCameraRigState,
  renderFloorStageBackdrop,
  stepSpringCamera,
} from './camera';
import {
  getPrimaryOverlayFocus,
  inferOverlayCuesFromFrame,
  renderCutawayImageBackdrop,
  renderCutawayOverlays,
} from './cutawayRenderer';
import {
  getPuppetStyleForPersona,
  inferPuppetCueFromFrame,
  renderNarratorPuppet,
} from './puppetRig';
import { AnimationTimelineClock, isSpecExtension } from './timeline';
import {
  ANIMATION_TIERS,
  isFeatureEnabledForMode,
  type AnimationTimelineSpec,
  type NormBox,
  type NormPoint,
  type TimelineBeat,
} from './types';
import {
  renderBottomCaption,
  renderEquationStep,
  renderWhiteboardLayers,
} from './whiteboardRenderer';

export interface ProStageCanvasProps {
  spec: AnimationTimelineSpec;
  personaId?: string;
  personaAccent?: string;
  personaName?: string;
  cutoutDataUrl?: string;
  grayscaleCutout?: boolean;
  audioAmplitude?: number;
  onBeatEnter?: (beat: TimelineBeat) => void;
}

/**
 * Pro Mode (3 Credits) 60 FPS Stage Host:
 * Composites high-contrast cutaway imagery, self-drawing whiteboard layers,
 * equation morphs, glowing masks/vibration arcs/scan reticles (Milestone 5),
 * and the lip-synced, eye-tracking 2D Narrator Puppet (Milestone 4).
 */
export const ProStageCanvas: React.FC<ProStageCanvasProps> = ({
  spec,
  personaId = 'sky',
  personaAccent,
  personaName,
  cutoutDataUrl,
  grayscaleCutout = false,
  audioAmplitude,
  onBeatEnter,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clockRef = useRef<AnimationTimelineClock>(new AnimationTimelineClock(spec, true));
  const camRef = useRef(createCameraRigState());
  const onBeatEnterRef = useRef(onBeatEnter);
  const audioAmpRef = useRef<number | undefined>(audioAmplitude);
  const grayscaleRef = useRef<boolean>(grayscaleCutout);
  const cutoutImgRef = useRef<HTMLImageElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [timeMs, setTimeMs] = useState(0);
  const [activeBeatIdx, setActiveBeatIdx] = useState(0);
  const [rate, setRate] = useState<1 | 1.5>(1);

  const puppetStyle = useMemo(
    () => getPuppetStyleForPersona(personaId, personaAccent, personaName),
    [personaId, personaAccent, personaName],
  );
  const puppetStyleRef = useRef(puppetStyle);

  useEffect(() => {
    onBeatEnterRef.current = onBeatEnter;
  }, [onBeatEnter]);

  useEffect(() => {
    audioAmpRef.current = audioAmplitude;
  }, [audioAmplitude]);

  useEffect(() => {
    grayscaleRef.current = grayscaleCutout;
  }, [grayscaleCutout]);

  useEffect(() => {
    puppetStyleRef.current = puppetStyle;
  }, [puppetStyle]);

  useEffect(() => {
    if (!cutoutDataUrl) {
      cutoutImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      cutoutImgRef.current = img;
    };
    img.src = cutoutDataUrl;
  }, [cutoutDataUrl]);

  useEffect(() => {
    const clock = clockRef.current;
    if (isSpecExtension(clock.getSpec(), spec)) {
      // Continuous chapter appended: keep the playhead where it is.
      clock.updateSpec(spec);
      setIsPlaying(clock.isPlaying());
      return;
    }
    clock.setSpec(spec, true);
    camRef.current = createCameraRigState();
    setIsPlaying(true);
    setTimeMs(0);
    setActiveBeatIdx(0);
  }, [spec]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastNow = performance.now();

    const draw = (now: number) => {
      const dtMs = now - lastNow;
      lastNow = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(300, Math.round(rect.width));
      const H = Math.max(230, Math.round(rect.height));
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }

      const { frame, enteredBeat } = clockRef.current.tick(dtMs, 100);
      if (enteredBeat && onBeatEnterRef.current) {
        onBeatEnterRef.current(enteredBeat);
      }

      setTimeMs((prev) => (Math.abs(prev - frame.timeMs) >= 30 ? frame.timeMs : prev));
      setActiveBeatIdx((prev) => (prev !== frame.activeBeatIndex ? frame.activeBeatIndex : prev));
      setIsPlaying((prev) => (prev !== clockRef.current.isPlaying() ? clockRef.current.isPlaying() : prev));

      const activeOverlays = isFeatureEnabledForMode(spec.mode, 'cutaway_overlays')
        ? inferOverlayCuesFromFrame(frame)
        : [];

      // Determine latest focus point on stage so the puppet tracks & points at it
      let latestFocus: NormPoint | undefined = getPrimaryOverlayFocus(activeOverlays);
      const boxes: NormBox[] = [];
      for (const layer of frame.whiteboardLayers) {
        for (const el of layer.elements) {
          if (el.kind === 'node') {
            boxes.push([el.x - el.w / 2, el.y - el.h / 2, el.w, el.h]);
            if (!latestFocus) latestFocus = [el.x, el.y];
          } else if (el.kind === 'curve' && el.points.length > 0 && !latestFocus) {
            const mid = el.points[Math.floor(el.points.length / 2)];
            latestFocus = [mid[0], mid[1]];
          }
        }
      }
      if (!latestFocus && frame.activeEquation) {
        latestFocus = [0.5, frame.whiteboardLayers.length > 0 ? 0.18 : 0.45];
      }

      let camTarget = frame.cameraTarget;
      if (camTarget.autoFrame && boxes.length > 0) {
        camTarget = computeAutoFrameCamera(boxes);
      }
      camRef.current = stepSpringCamera(camRef.current, camTarget, dtMs / 1000);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const tSec = now / 1000;
      const vp = computeStageSafeViewport(W, H, Boolean(frame.activeCaption));

      renderFloorStageBackdrop(ctx, W, H, {
        floorEnabled: spec.floorEnabled,
        floorYNorm: spec.floorY,
        accentGlow: 'rgba(217, 119, 87, 0.08)',
      });

      ctx.save();
      applyCameraTransform(ctx, camRef.current, W, H, tSec);

      renderCutawayImageBackdrop(ctx, cutoutImgRef.current, vp, tSec, {
        grayscale: grayscaleRef.current,
        dimFactor: activeOverlays.length > 0 ? 0.25 : 0,
      });

      renderWhiteboardLayers(ctx, frame.whiteboardLayers, vp, tSec);

      if (frame.activeEquation) {
        renderEquationStep(
          ctx,
          frame.activeEquation,
          frame.whiteboardLayers.length > 0,
          vp,
        );
      }

      if (activeOverlays.length > 0) {
        renderCutawayOverlays(ctx, activeOverlays, vp, tSec, frame.beatLocalProgress);
      }

      ctx.restore();

      // Render 2D Narrator Puppet in screen-space corner so it stays sharp & grounded
      const resolvedPuppet = inferPuppetCueFromFrame({
        baseCue: frame.puppet,
        activeSpeech: frame.activeSpeech,
        isFinalEquation: Boolean(frame.activeEquation?.isFinal),
        focusPoint: latestFocus,
      });

      if (resolvedPuppet) {
        renderNarratorPuppet(ctx, {
          cue: resolvedPuppet,
          vp,
          timeMs: frame.timeMs,
          beatLocalProgress: frame.beatLocalProgress,
          speechText: frame.activeSpeech,
          audioAmplitude: audioAmpRef.current,
          style: puppetStyleRef.current,
        });
      }

      renderBottomCaption(ctx, frame.activeCaption, W, H, vp.bottomCaptionReservePx);

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [spec]);

  const tier = ANIMATION_TIERS[spec.mode];

  return (
    <div className="stage-shell">
      <div className="stage-canvas-wrap">
        <canvas ref={canvasRef} className="stage-canvas" aria-label={spec.title} />
        <div className="stage-hud-top">
          <span className="stage-title-pill">{spec.title}</span>
          <span className="stage-step-pill">
            {tier.label} · {tier.creditCost}cr · {activeBeatIdx + 1}/{spec.beats.length}
          </span>
        </div>
      </div>

      <div className="stage-transport">
        <button
          type="button"
          className="ghost-btn"
          onClick={() => {
            const next = clockRef.current.toggle();
            setIsPlaying(next);
          }}
        >
          {isPlaying ? 'Pause' : 'Play'}
        </button>

        <input
          type="range"
          min={0}
          max={spec.totalDurationMs}
          step={16}
          value={Math.round(timeMs)}
          className="stage-scrubber"
          aria-label="Animation timeline scrubber"
          onChange={(e) => {
            clockRef.current.pause();
            const frame = clockRef.current.seek(Number(e.target.value));
            setIsPlaying(false);
            setTimeMs(frame.timeMs);
            setActiveBeatIdx(frame.activeBeatIndex);
          }}
        />

        <button
          type="button"
          className="ghost-btn"
          onClick={() => {
            const nextRate = rate === 1 ? 1.5 : 1;
            clockRef.current.setPlaybackRate(nextRate);
            setRate(nextRate);
          }}
          title="Toggle playback speed"
        >
          {rate}x
        </button>

        <button
          type="button"
          className="ghost-btn"
          onClick={() => {
            clockRef.current.seek(0);
            clockRef.current.play();
            setTimeMs(0);
            setActiveBeatIdx(0);
            setIsPlaying(true);
          }}
        >
          Replay
        </button>
      </div>
    </div>
  );
};
