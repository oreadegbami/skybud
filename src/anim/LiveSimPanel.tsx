import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeTimelineSyncedParams,
  getDefaultSimParams,
  LIVE_SIM_PRESETS,
  renderLiveSimulationCanvas,
  type ActiveSimPreset,
} from './liveSimulators';

export interface LiveSimPanelProps {
  preset: ActiveSimPreset;
  initialParams?: Record<string, number>;
  timelineProgress?: number;
  defaultSyncWithTimeline?: boolean;
  allowPresetSwitch?: boolean;
  onPresetChange?: (next: ActiveSimPreset) => void;
}

/**
 * Flicker-free 60 FPS Side-by-Side Live Simulation Panel:
 * Reads slider values and timeline progress via refs so dragging sliders never
 * tears down the requestAnimationFrame loop.
 */
export const LiveSimPanel: React.FC<LiveSimPanelProps> = ({
  preset,
  initialParams,
  timelineProgress = 0,
  defaultSyncWithTimeline = true,
  allowPresetSwitch = true,
  onPresetChange,
}) => {
  const [activePreset, setActivePreset] = useState<ActiveSimPreset>(preset);
  const [syncWithTimeline, setSyncWithTimeline] = useState<boolean>(defaultSyncWithTimeline);
  const [params, setParams] = useState<Record<string, number>>(() =>
    getDefaultSimParams(preset, initialParams),
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync local preset when parent spec changes
  useEffect(() => {
    setActivePreset(preset);
    setParams(getDefaultSimParams(preset, initialParams));
    setSyncWithTimeline(defaultSyncWithTimeline);
  }, [preset, initialParams, defaultSyncWithTimeline]);

  const effectiveParams = useMemo(
    () =>
      syncWithTimeline
        ? computeTimelineSyncedParams(activePreset, params, timelineProgress)
        : params,
    [activePreset, params, syncWithTimeline, timelineProgress],
  );

  // Stable refs for 60 FPS loop
  const stateRef = useRef({
    preset: activePreset,
    params: effectiveParams,
    timelineProgress,
  });

  useEffect(() => {
    stateRef.current = {
      preset: activePreset,
      params: effectiveParams,
      timelineProgress,
    };
  }, [activePreset, effectiveParams, timelineProgress]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const draw = (now: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const W = Math.max(260, Math.round(rect.width));
      const H = Math.max(210, Math.round(rect.height));
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cur = stateRef.current;
      renderLiveSimulationCanvas(ctx, W, H, cur.preset, cur.params, now / 1000, cur.timelineProgress);

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const meta = LIVE_SIM_PRESETS[activePreset];

  const handleSelectPreset = (next: ActiveSimPreset) => {
    setActivePreset(next);
    setParams(getDefaultSimParams(next));
    onPresetChange?.(next);
  };

  return (
    <div className="stage-shell sim-live-panel">
      <div className="stage-region-bar">
        <span className="stage-region-label">
          Live Sim · {meta.label}
        </span>
        <button
          type="button"
          className={`ghost-btn ${syncWithTimeline ? 'is-active' : ''}`}
          onClick={() => setSyncWithTimeline((s) => !s)}
          title="Lock simulation sweep to main animation timeline or control manually"
        >
          {syncWithTimeline ? 'Synced' : 'Manual'}
        </button>
      </div>

      {allowPresetSwitch && (
        <div className="stage-transport" style={{ flexWrap: 'wrap', gap: 6 }}>
          {(Object.keys(LIVE_SIM_PRESETS) as ActiveSimPreset[]).map((id) => (
            <button
              key={id}
              type="button"
              className={`ghost-btn ${activePreset === id ? 'is-active' : ''}`}
              onClick={() => handleSelectPreset(id)}
            >
              {LIVE_SIM_PRESETS[id].label}
            </button>
          ))}
        </div>
      )}

      <div className="stage-canvas-wrap">
        <canvas ref={canvasRef} className="stage-canvas" aria-label={meta.subtitle} />
      </div>

      <div className="stage-controls">
        {meta.params.map((p) => {
          const val = effectiveParams[p.id] ?? p.defaultValue;
          return (
            <label key={p.id} className="stage-slider-row">
              <span className="stage-slider-label">
                {p.label}:{' '}
                <strong>
                  {p.step >= 1 ? Math.round(val) : val.toFixed(2)}
                  {p.unit}
                </strong>
              </span>
              <input
                type="range"
                min={p.min}
                max={p.max}
                step={p.step}
                value={val}
                onChange={(e) => {
                  const nextVal = Number(e.target.value);
                  setSyncWithTimeline(false);
                  setParams((prev) => ({ ...prev, [p.id]: nextVal }));
                }}
              />
            </label>
          );
        })}
      </div>
    </div>
  );
};
