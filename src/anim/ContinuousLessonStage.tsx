import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AudioBeatSyncDriver } from './audioSync';
import { PlusStageCanvas } from './PlusStageCanvas';
import { ProStageCanvas } from './ProStageCanvas';
import type { AnimationTimelineSpec, TimelineBeat } from './types';
import { UltraSplitStage } from './UltraSplitStage';

export interface ContinuousLessonStageProps {
  spec: AnimationTimelineSpec;
  personaId?: string;
  personaAccent?: string;
  personaName?: string;
  cutoutDataUrl?: string;
  grayscaleCutout?: boolean;
  stickmanColor?: string;
  voiceEnabled: boolean;
  autoContinue: boolean;
  hasMoreChapters: boolean;
  isFetchingNextChapter?: boolean;
  chapterIndex?: number;
  /**
   * Optional async Gemini TTS player: when provided and `voiceEnabled` is true,
   * plays high-craft Gemini voice audio for each beat and falls back to browser
   * SpeechSynthesis if offline or rate-limited.
   */
  onSpeakBeat?: (text: string, onAudioReady?: (ctx: AudioContext, node: AudioNode) => void) => Promise<void>;
  onStopAudio?: () => void;
  onRequestNextChapter?: () => void;
}

/**
 * Continuous Narrated Lesson Stage:
 *  - Syncs each visual beat with its spoken voice note (`speechText`) so the
 *    animation never freezes mid-sentence or cuts off narration prematurely.
 *  - Triggers `onRequestNextChapter()` automatically when approaching the final
 *    beat if `autoContinue && hasMoreChapters`, delivering a continuous lecture.
 */
export const ContinuousLessonStage: React.FC<ContinuousLessonStageProps> = ({
  spec,
  personaId = 'sky',
  personaAccent,
  personaName,
  cutoutDataUrl,
  grayscaleCutout = false,
  stickmanColor = '#fb923c',
  voiceEnabled,
  autoContinue,
  hasMoreChapters,
  isFetchingNextChapter = false,
  chapterIndex = 1,
  onSpeakBeat,
  onStopAudio,
  onRequestNextChapter,
}) => {
  const audioDriverRef = useRef<AudioBeatSyncDriver>(new AudioBeatSyncDriver());
  const [liveAmplitude, setLiveAmplitude] = useState<number>(0);
  const [currentBeatText, setCurrentBeatText] = useState<string | null>(
    spec.beats[0]?.speechText ?? spec.beats[0]?.caption ?? null,
  );
  const [activeBeatNumber, setActiveBeatNumber] = useState<number>(1);
  const triggeredChapterForSpecRef = useRef<string | null>(null);

  useEffect(() => {
    setCurrentBeatText(spec.beats[0]?.speechText ?? spec.beats[0]?.caption ?? null);
    setActiveBeatNumber(1);
    triggeredChapterForSpecRef.current = null;
  }, [spec.title, spec.mode]);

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
      onStopAudio?.();
    };
  }, [onStopAudio]);

  useEffect(() => {
    if (!voiceEnabled) {
      audioDriverRef.current.stopPreview();
      onStopAudio?.();
    }
  }, [voiceEnabled, onStopAudio]);

  const handleBeatEnter = useCallback(
    (beat: TimelineBeat) => {
      const idx = spec.beats.findIndex((b) => b.id === beat.id);
      const humanBeat = idx >= 0 ? idx + 1 : 1;
      setActiveBeatNumber(humanBeat);
      setCurrentBeatText(beat.speechText ?? beat.caption ?? null);

      // Play voice note for this beat
      if (voiceEnabled && beat.speechText) {
        if (onSpeakBeat) {
          void onSpeakBeat(beat.speechText, (ctx, node) => {
            audioDriverRef.current.attachAudioNode(ctx, node);
          }).catch(() => {
            audioDriverRef.current.speakBeatPreview(beat.speechText!);
          });
        } else {
          audioDriverRef.current.speakBeatPreview(beat.speechText);
        }
      }

      // Prefetch next chapter automatically when entering the second-to-last (or last) beat
      const thresholdIdx = Math.max(0, spec.beats.length - 2);
      const specKey = `${spec.title}::${spec.beats.length}`;
      if (
        autoContinue &&
        hasMoreChapters &&
        !isFetchingNextChapter &&
        idx >= thresholdIdx &&
        triggeredChapterForSpecRef.current !== specKey
      ) {
        triggeredChapterForSpecRef.current = specKey;
        onRequestNextChapter?.();
      }
    },
    [
      spec,
      voiceEnabled,
      onSpeakBeat,
      autoContinue,
      hasMoreChapters,
      isFetchingNextChapter,
      onRequestNextChapter,
    ],
  );

  return (
    <div className="continuous-stage-wrap">
      {spec.mode === 'plus' && (
        <PlusStageCanvas spec={spec} onBeatEnter={handleBeatEnter} />
      )}

      {spec.mode === 'pro' && (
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
      )}

      {spec.mode === 'ultra' && (
        <UltraSplitStage
          spec={spec}
          stickmanColor={stickmanColor}
          onBeatEnter={handleBeatEnter}
        />
      )}

      {/* Live Synchronized Voice-Note Teleprompter Strip */}
      <div className="voice-teleprompter">
        <div className="teleprompter-meta">
          <span className={`voice-pulse-dot ${voiceEnabled ? 'is-live' : ''}`} />
          <span>
            Chapter {chapterIndex} · Beat {activeBeatNumber}/{spec.beats.length}
          </span>
          {isFetchingNextChapter && (
            <span className="chapter-loading-pill">Generating next chapter…</span>
          )}
          {!isFetchingNextChapter && hasMoreChapters && (
            <button
              type="button"
              className="ghost-btn teleprompter-next-btn"
              onClick={onRequestNextChapter}
            >
              Continue Now →
            </button>
          )}
        </div>
        {currentBeatText && <p className="teleprompter-line">{currentBeatText}</p>}
      </div>
    </div>
  );
};
