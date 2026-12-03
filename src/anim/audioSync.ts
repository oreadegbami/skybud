import { clampNum } from './camera.js';
import type { AnimationTimelineSpec, TimelineBeat } from './types.js';

/**
 * Estimates natural spoken narration duration (ms) from word count so
 * speech-heavy beats never cut off mid-sentence even before TTS audio arrives.
 */
export function estimateSpeechDurationMs(
  speechText: string | undefined,
  wordsPerMinute = 155,
  minMs = 900,
  maxMs = 11_500,
): number {
  const clean = (speechText ?? '').trim();
  if (!clean) return minMs;
  const words = clean.split(/\s+/).filter(Boolean).length;
  const wpm = clampNum(wordsPerMinute, 90, 240);
  const rawMs = Math.round((words / wpm) * 60_000) + 380; // brief breath buffer
  return Math.round(clampNum(rawMs, minMs, maxMs));
}

/**
 * Pure retiming pass: locks beat `durationMs` and sequential `startMs` offsets
 * to measured TTS audio clip durations (or speech length estimates when `autoEstimateSpeech`
 * is enabled). Guarantees zero drift and preserves `version: 1` compatibility.
 */
export function retimeSpecToAudioDurations(
  spec: AnimationTimelineSpec,
  measuredDurationsByBeatId: Record<string, number>,
  options?: {
    autoEstimateSpeech?: boolean;
    padAfterAudioMs?: number;
  },
): AnimationTimelineSpec {
  const autoEstimate = options?.autoEstimateSpeech ?? true;
  const padMs = clampNum(options?.padAfterAudioMs ?? 240, 0, 1200);

  let cursorMs = 0;
  const retimedBeats: TimelineBeat[] = spec.beats.map((beat) => {
    const measured = measuredDurationsByBeatId[beat.id];
    let nextDur = beat.durationMs;

    if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) {
      nextDur = Math.round(clampNum(measured + padMs, 300, 12_000));
    } else if (autoEstimate && beat.speechText) {
      const est = estimateSpeechDurationMs(beat.speechText);
      nextDur = Math.round(clampNum(Math.max(beat.durationMs, est), 300, 12_000));
    }

    const updated: TimelineBeat = {
      ...beat,
      startMs: cursorMs,
      durationMs: nextDur,
    };
    cursorMs += nextDur;
    return updated;
  });

  return {
    ...spec,
    totalDurationMs: Math.max(250, cursorMs),
    beats: retimedBeats,
  };
}

/**
 * Computes normalized RMS loudness `[0, 1]` from time-domain PCM float samples
 * (`[-1, 1]`) for responsive 60 FPS puppet lip-sync.
 */
export function computeRmsFromSamples(samples: ArrayLike<number>, gain = 1.6): number {
  const len = samples.length;
  if (len === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const v = samples[i];
    if (Number.isFinite(v)) {
      sumSq += v * v;
    }
  }
  const rms = Math.sqrt(sumSq / len);
  return clampNum(rms * gain, 0, 1);
}

/**
 * Browser-safe real-time audio envelope & Web Speech / Web Audio beat bridge.
 * Attaches cleanly to an `AudioNode` via `AnalyserNode` when playing Gemini TTS
 * buffers, or falls back to lightweight browser `speechSynthesis` previewing.
 */
export class AudioBeatSyncDriver {
  private analyser: AnalyserNode | null = null;
  private buffer: Float32Array | null = null;
  private syntheticActive = false;
  private syntheticStartMs = 0;

  attachAudioNode(audioCtx: AudioContext, sourceNode: AudioNode): void {
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    sourceNode.connect(analyser);
    this.analyser = analyser;
    this.buffer = new Float32Array(analyser.fftSize);
  }

  detachAudioNode(): void {
    this.analyser = null;
    this.buffer = null;
  }

  /**
   * Speaks a beat's narration via browser SpeechSynthesis (zero API cost preview)
   * and fires `onDone` when utterance finishes.
   */
  speakBeatPreview(text: string, onDone?: () => void): void {
    this.stopPreview();
    const clean = text.trim();
    if (!clean) {
      onDone?.();
      return;
    }
    this.syntheticActive = true;
    this.syntheticStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.rate = 1.04;
        utter.onend = () => {
          this.syntheticActive = false;
          onDone?.();
        };
        utter.onerror = () => {
          this.syntheticActive = false;
          onDone?.();
        };
        window.speechSynthesis.speak(utter);
      } catch {
        this.syntheticActive = false;
      }
    }
  }

  stopPreview(): void {
    this.syntheticActive = false;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech synthesis cancellation errors in restricted browsers
      }
    }
  }

  /**
   * Samples live normalized amplitude `[0, 1]` every animation frame for puppet lip-sync.
   */
  sampleAmplitude(nowMs?: number): number {
    if (this.analyser && this.buffer) {
      this.analyser.getFloatTimeDomainData(this.buffer as Float32Array<ArrayBuffer>);
      return computeRmsFromSamples(this.buffer);
    }
    if (this.syntheticActive) {
      const t = ((nowMs ?? Date.now()) - this.syntheticStartMs) / 1000;
      return clampNum(0.32 + 0.34 * Math.abs(Math.sin(t * Math.PI * 6.5)), 0, 1);
    }
    return 0;
  }
}
