import React, { useState } from 'react';
import { LiveSimPanel } from './LiveSimPanel';
import type { ActiveSimPreset } from './liveSimulators';
import {
  isFeatureEnabledForMode,
  type AnimationTimelineSpec,
  type TimelineBeat,
} from './types';
import { UltraStageCanvas } from './UltraStageCanvas';

export interface UltraSplitStageProps {
  spec: AnimationTimelineSpec;
  stickmanColor?: string;
  onBeatEnter?: (beat: TimelineBeat) => void;
}

/**
 * Milestone 7 Ultra Interactive Split Stage:
 * Docks the 2-bone IK Stickman & Token Physics stage side-by-side with the
 * 60 FPS Live Interactive Simulation (auto-stacking cleanly on mobile viewports).
 */
export const UltraSplitStage: React.FC<UltraSplitStageProps> = ({
  spec,
  stickmanColor = '#fb923c',
  onBeatEnter,
}) => {
  const [timelineProgress, setTimelineProgress] = useState(0);
  const [showSim, setShowSim] = useState<boolean>(
    spec.simulation.dockedSideBySide && spec.simulation.preset !== 'none',
  );

  const simEnabled =
    isFeatureEnabledForMode(spec.mode, 'live_sim') && spec.simulation.preset !== 'none';
  const preset: ActiveSimPreset =
    spec.simulation.preset !== 'none' ? spec.simulation.preset : 'calculus_tangent';

  return (
    <div className="ultra-split-shell" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {simEnabled && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="ghost-btn"
            onClick={() => setShowSim((s) => !s)}
          >
            {showSim ? 'Hide Side-by-Side Sim' : 'Open Side-by-Side Sim'}
          </button>
        </div>
      )}

      <div
        className="ultra-split-grid"
        style={{
          display: 'grid',
          gridTemplateColumns:
            simEnabled && showSim ? 'repeat(auto-fit, minmax(300px, 1fr))' : '1fr',
          gap: 12,
          alignItems: 'start',
        }}
      >
        <UltraStageCanvas
          spec={spec}
          stickmanColor={stickmanColor}
          onBeatEnter={onBeatEnter}
          onProgressChange={setTimelineProgress}
        />

        {simEnabled && showSim && (
          <LiveSimPanel
            preset={preset}
            initialParams={spec.simulation.initialParams}
            timelineProgress={timelineProgress}
            defaultSyncWithTimeline={spec.simulation.syncWithTimeline ?? true}
          />
        )}
      </div>
    </div>
  );
};
