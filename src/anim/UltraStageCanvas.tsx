import React, { useEffect, useRef, useState } from 'react';
import {
  applyCameraTransform,
  computeAutoFrameCamera,
  computeStageSafeViewport,
  createCameraRigState,
  renderFloorStageBackdrop,
  stepSpringCamera,
} from './camera';
import { renderCutawayOverlays } from './cutawayRenderer';
import { computeIkStickmanPose, renderIkStickman } from './ikStickman';
import { AnimationTimelineClock, isSpecExtension } from './timeline';
import { renderPhysicsTokens } from './tokenRenderer';
import {
  ANIMATION_TIERS,
  isFeatureEnabledForMode,
  type AnimationTimelineSpec,
  type NormBox,
  type TimelineBeat,
} from './types';
import {
  renderBottomCaption,
  renderEquationStep,
  renderWhiteboardLayers,
} from './whiteboardRenderer';

export interface UltraStageCanvasProps {
  spec: AnimationTimelineSpec;
  stickmanColor?: string;
  onBeatEnter?: (beat: TimelineBeat) => void;
  onProgressChange?: (progress: number) => void;
}

/**
 * Ultra Mode (7 Credits) 60 FPS Stage Host (`@AlanBecker` Animation vs. Math style):
 * Combines the floor-lit #000000 void, damped-spring auto-framing camera,
 * individual rigid-body equation tokens, and the 2-bone IK Stickman Actor
 * physically grabbing, swinging, kicking, pushing, and splitting symbols.
 */
export const UltraStageCanvas: React.FC<UltraStageCanvasProps> = ({
  spec,
  stickmanColor = '#fb923c',
  onBeatEnter,
  onProgressChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clockRef = useRef<AnimationTimelineClock>(new AnimationTimelineClock(spec, true));
  const camRef = useRef(createCameraRigState());
  const onBeatEnterRef = useRef(onBeatEnter);
  const onProgressRef = useRef(onProgressChange);
  const colorRef = useRef(stickmanColor);

  const [isPlaying, setIsPlaying] = useState(true);
  const [timeMs, setTimeMs] = useState(0);
  const [activeBeatIdx, setActiveBeatIdx] = useState(0);
  const [rate, setRate] = useState<1 | 1.5>(1);

  useEffect(() => {
    onBeatEnterRef.current = onBeatEnter;
  }, [onBeatEnter]);

  useEffect(() => {
    onProgressRef.current = onProgressChange;
  }, [onProgressChange]);

  useEffect(() => {
    colorRef.current = stickmanColor;
  }, [stickmanColor]);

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

      setTimeMs((prev) => {
        if (Math.abs(prev - frame.timeMs) >= 30) {
          onProgressRef.current?.(frame.progress);
          return frame.timeMs;
        }
        return prev;
      });
      setActiveBeatIdx((prev) => (prev !== frame.activeBeatIndex ? frame.activeBeatIndex : prev));
      setIsPlaying((prev) => (prev !== clockRef.current.isPlaying() ? clockRef.current.isPlaying() : prev));

      // Auto-frame across both physical tokens and any whiteboard nodes
      let camTarget = frame.cameraTarget;
      if (camTarget.autoFrame || frame.tokenBounds.length > 0) {
        const allBoxes: NormBox[] = [...frame.tokenBounds];
        if (frame.actorAnchor) {
          allBoxes.push([
            Math.max(0, frame.actorAnchor.x - 0.05),
            Math.max(0, frame.actorAnchor.y - 0.18),
            0.1,
            0.18,
          ]);
        }
        for (const layer of frame.whiteboardLayers) {
          for (const el of layer.elements) {
            if (el.kind === 'node') {
              allBoxes.push([el.x - el.w / 2, el.y - el.h / 2, el.w, el.h]);
            }
          }
        }
        if (allBoxes.length > 0 && camTarget.autoFrame) {
          camTarget = computeAutoFrameCamera(allBoxes, 0.12, 0.62, 1.18);
        }
      }

      camRef.current = stepSpringCamera(camRef.current, camTarget, dtMs / 1000);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const tSec = now / 1000;
      const vp = computeStageSafeViewport(W, H, Boolean(frame.activeCaption));
      const floorY = spec.floorY ?? 0.82;

      renderFloorStageBackdrop(ctx, W, H, {
        floorEnabled: true,
        floorYNorm: floorY,
        accentGlow: 'rgba(251, 146, 60, 0.06)',
      });

      ctx.save();
      applyCameraTransform(ctx, camRef.current, W, H, tSec);

      renderWhiteboardLayers(ctx, frame.whiteboardLayers, vp, tSec);

      if (frame.activeEquation) {
        renderEquationStep(
          ctx,
          frame.activeEquation,
          frame.whiteboardLayers.length > 0 || frame.tokens.length > 0,
          vp,
        );
      }

      if (isFeatureEnabledForMode(spec.mode, 'token_physics') && frame.tokens.length > 0) {
        renderPhysicsTokens(ctx, frame.tokens, vp, floorY, H, tSec);
      }

      if (isFeatureEnabledForMode(spec.mode, 'ik_stickman') && frame.actorAnchor) {
        const ikPose = computeIkStickmanPose(frame.actorAnchor, vp, floorY, H, tSec);
        renderIkStickman(ctx, ikPose, colorRef.current);
      }

      if (isFeatureEnabledForMode(spec.mode, 'cutaway_overlays') && frame.overlays.length > 0) {
        renderCutawayOverlays(ctx, frame.overlays, vp, tSec, frame.beatLocalProgress);
      }

      ctx.restore();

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
            onProgressRef.current?.(frame.progress);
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
