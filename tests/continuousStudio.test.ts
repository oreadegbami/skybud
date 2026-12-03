import { describe, it, expect } from 'vitest';
import {
  AnimationTimelineSpecSchema,
  appendTimelineChapter,
  buildLocalContinuousLesson,
} from '../src/anim';

describe('Continuous Voice-Synced Lesson Director (v2 Studio)', () => {
  it('builds a multi-beat local continuous lesson with deep explanation and chapter continuation metadata', () => {
    const res = buildLocalContinuousLesson('Teach me calculus visually', 'ultra');
    expect(AnimationTimelineSpecSchema.safeParse(res.spec).success).toBe(true);
    expect(res.spec.mode).toBe('ultra');
    expect(res.spec.beats.length).toBeGreaterThanOrEqual(3);
    expect(res.deepExplanation.length).toBeGreaterThan(250);
    expect(res.chapterMeta.hasMoreChapters).toBe(true);
    expect(res.chapterMeta.nextChapterPrompt).toBeTruthy();
  });

  it('appends Chapter 2 beats onto an active timeline with monotonic non-overlapping timestamps', () => {
    const ch1 = buildLocalContinuousLesson('Series RLC circuit transient', 'pro').spec;
    const ch1End = ch1.totalDurationMs;
    const ch1Count = ch1.beats.length;

    const merged = appendTimelineChapter(ch1, [
      {
        durationMs: 1800,
        speechText: 'In Part 2, resonance peaks when inductive and capacitive reactances cancel.',
        caption: 'Resonance: X_L = X_C',
        action: {
          type: 'equation_step',
          label: 'Resonance',
          expression: 'ω₀ = 1 / √(LC)',
          isFinal: true,
        },
      },
    ]);

    expect(AnimationTimelineSpecSchema.safeParse(merged).success).toBe(true);
    expect(merged.beats.length).toBe(ch1Count + 1);
    expect(merged.beats[ch1Count].startMs).toBe(ch1End);
    expect(merged.totalDurationMs).toBeGreaterThan(ch1End);
  });
});
