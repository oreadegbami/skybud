import { describe, it, expect } from 'vitest';
import {
  addCredits,
  AnimationTimelineSpecSchema,
  buildShowcaseSpec,
  buildTimelineSpec,
  canAffordMode,
  chargeAnimationMode,
  computeRmsFromSamples,
  createCreditWallet,
  estimateSpeechDurationMs,
  getTierOptionsForWallet,
  refundTransaction,
  retimeSpecToAudioDurations,
  SHOWCASE_TOPICS,
  type AnimationMode,
} from '../src/anim';

describe('Animation Engine Milestone 8 — Audio-Beat Sync, Credit Metering & Mode Switcher Lab', () => {
  it('retimes beats strictly to measured audio durations and speech estimates with zero overlap', () => {
    const base = buildTimelineSpec({
      mode: 'pro',
      title: 'Audio Retime Check',
      beats: [
        {
          id: 'b1',
          durationMs: 1000,
          speechText: 'Watch closely as the tangent slope locks onto this point.',
          action: { type: 'equation_step', expression: 'f(x) = x²', isFinal: false },
        },
        {
          id: 'b2',
          durationMs: 1000,
          speechText: 'And now the derivative drops straight out.',
          action: { type: 'equation_step', expression: "f'(x) = 2x", isFinal: true },
        },
      ],
    });

    const retimed = retimeSpecToAudioDurations(base, { b1: 2400 }, { padAfterAudioMs: 200 });
    expect(retimed.beats[0].startMs).toBe(0);
    expect(retimed.beats[0].durationMs).toBe(2600);
    expect(retimed.beats[1].startMs).toBe(2600);
    expect(retimed.beats[1].durationMs).toBeGreaterThanOrEqual(estimateSpeechDurationMs(base.beats[1].speechText));
    expect(retimed.totalDurationMs).toBe(retimed.beats[1].startMs + retimed.beats[1].durationMs);
  });

  it('computes bounded normalized RMS loudness from PCM samples for live lip-sync', () => {
    expect(computeRmsFromSamples([])).toBe(0);
    expect(computeRmsFromSamples([0, 0, 0, 0])).toBe(0);

    const sineWave = Array.from({ length: 128 }, (_, i) => Math.sin((i / 128) * Math.PI * 8) * 0.5);
    const rms = computeRmsFromSamples(sineWave, 1.0);
    // RMS of amplitude 0.5 sine wave is 0.5 / sqrt(2) ~= 0.3535
    expect(rms).toBeCloseTo(0.3535, 2);
    expect(computeRmsFromSamples([1, -1, 1, -1], 2.0)).toBe(1);
  });

  it('meters Plus (1cr), Pro (3cr), and Ultra (7cr) credits accurately with atomic failure & refund', () => {
    let wallet = createCreditWallet(8);
    expect(canAffordMode(wallet, 'ultra')).toBe(true);

    const r1 = chargeAnimationMode(wallet, 'ultra', 'Calculus Ultra');
    expect(r1.ok).toBe(true);
    expect(r1.wallet.balance).toBe(1);
    expect(r1.wallet.totalSpent).toBe(7);

    // Remaining 1 credit can afford Plus (1cr) but NOT Pro (3cr)
    expect(canAffordMode(r1.wallet, 'plus')).toBe(true);
    expect(canAffordMode(r1.wallet, 'pro')).toBe(false);
    const blocked = chargeAnimationMode(r1.wallet, 'pro', 'Blocked Pro');
    expect(blocked.ok).toBe(false);
    expect(blocked.wallet.balance).toBe(1);

    // Refund restores exact balance and marks transaction refunded
    const refunded = refundTransaction(r1.wallet, r1.transaction!.id);
    expect(refunded.balance).toBe(8);
    expect(refunded.totalSpent).toBe(0);
    expect(refunded.history[0].status).toBe('refunded');

    wallet = addCredits(refunded, 12);
    expect(wallet.balance).toBe(20);
    const tiers = getTierOptionsForWallet(wallet);
    expect(tiers.every((t) => t.affordable)).toBe(true);
  });

  it('validates all 9 multi-tier showcase specs (3 topics x Plus/Pro/Ultra) against schema v1', () => {
    const modes: AnimationMode[] = ['plus', 'pro', 'ultra'];
    const expectedCost: Record<AnimationMode, number> = { plus: 1, pro: 3, ultra: 7 };

    for (const topic of SHOWCASE_TOPICS) {
      for (const mode of modes) {
        const spec = buildShowcaseSpec(topic.id, mode);
        const parsed = AnimationTimelineSpecSchema.safeParse(spec);
        expect(parsed.success).toBe(true);
        expect(spec.version).toBe(1);
        expect(spec.mode).toBe(mode);
        expect(spec.creditCost).toBe(expectedCost[mode]);
        expect(spec.beats.length).toBeGreaterThanOrEqual(2);
        if (mode === 'ultra') {
          expect(spec.initialTokens.length).toBeGreaterThan(0);
          expect(spec.simulation.preset).not.toBe('none');
        }
      }
    }
  });
});
