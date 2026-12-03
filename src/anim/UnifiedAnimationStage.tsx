import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioBeatSyncDriver } from './audioSync';
import { PlusStageCanvas } from './PlusStageCanvas';
import { ProStageCanvas } from './ProStageCanvas';
import type { AnimationTimelineSpec, TimelineBeat } from './types';
import { UltraSplitStage } from './UltraSplitStage';

export interface UnifiedAnimationStageProps {
  spec: AnimationTimelineSpec;
  personaId?: string;
  personaAccent?: string;
  personaName?: string;
  cutoutDataUrl?: string;
  grayscaleCutout?: boolean;
  stickmanColor?: string;
  voicePreviewEnabled?: boolean;
  onBeatEnter?: (beat: TimelineBeat) => void;
}

/**
 * Drop-in universal stage router:
 * Automatically renders Plus (Whiteboard), Pro (Puppet + Cutaways), or Ultra
 * (2-Bone IK Stickman + Token Physics + Side-by-Side Live Simulation) from a
 * single `AnimationTimelineSpec`, with live audio-amplitude lip-sync wiring.
 */
export const UnifiedAnimationStage: React.FC<UnifiedAnimationStageProps> = ({
  spec,
  personaId = 'sky',
  personaAccent,
  personaName,
  cutoutDataUrl,
  grayscaleCutout = false,
  stickmanColor = '#fb923c',
  voicePreviewEnabled = false,
  onBeatEnter,
}) => {
  const audioDriverRef = useRef<AudioBeatSyncDriver>(new AudioBeatSyncDriver());
  const [liveAmplitude, setLiveAmplitude] = useState<number>(0);

  useEffect(() => {
    let rafId = 0;
    const poll = (now: number) => {
      const amp = audioDriverRef.current.sampleAmplitude(now);
      setLiveAmplitude((prev) => (Math.abs(prev - amp) >= 0.03 ? amp : prev));
      rafId = window.requestAnimationFrame(poll);
    };
    rafId = window.requestAnimationFrame(poll);
    return () => {
      window.cancelAnimationFrame(rafId);
      audioDriverRef.current.stopPreview();
    };
  }, []);

  useEffect(() => {
    if (!voicePreviewEnabled) {
      audioDriverRef.current.stopPreview();
    }
  }, [voicePreviewEnabled, spec]);

  const handleBeatEnter = useCallback(
    (beat: TimelineBeat) => {
      if (voicePreviewEnabled && beat.speechText) {
        audioDriverRef.current.speakBeatPreview(beat.speechText);
      }
      onBeatEnter?.(beat);
    },
    [voicePreviewEnabled, onBeatEnter],
  );

  if (spec.mode === 'plus') {
    return <PlusStageCanvas spec={spec} onBeatEnter={handleBeatEnter} />;
  }

  if (spec.mode === 'pro') {
    return (
      <ProStageCanvas
        spec={spec}
        personaId={personaId}
        personaAccent={personaAccent}
        personaName={personaName}
        cutoutDataUrl={cutoutDataUrl}
        grayscaleCutout={grayscaleCutout}
        audioAmplitude={liveAmplitude > 0.02 ? liveAmplitude : undefined}
        onBeatEnter={handleBeatEnter}
      />
    );
  }

  return (
    <UltraSplitStage
      spec={spec}
      stickmanColor={stickmanColor}
      onBeatEnter={handleBeatEnter}
    />
  );
};
