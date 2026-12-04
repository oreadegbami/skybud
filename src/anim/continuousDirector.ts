import { retimeSpecToAudioDurations } from './audioSync.js';
import { buildShowcaseSpec } from './showcaseSpecs.js';
import { tokenizeExpression } from './tokenPhysics.js';
import {
  ANIMATION_TIERS,
  buildTimelineSpec,
  type AnimationMode,
  type AnimationTimelineSpec,
  type RawBeatInput,
  type SimPresetId,
} from './types.js';

export interface ContinuousChapterMetadata {
  chapterIndex: number;
  chapterTitle: string;
  hasMoreChapters: boolean;
  nextChapterPrompt?: string;
}

/**
 * Appends a newly fetched chapter's beats seamlessly onto an active
 * `AnimationTimelineSpec`, shifting `startMs` offsets so playback continues
 * uninterrupted without resetting the user's current position.
 */
export function appendTimelineChapter(
  baseSpec: AnimationTimelineSpec,
  incomingBeats: RawBeatInput[],
  options?: {
    chapterIndex?: number;
    chapterTitle?: string;
    extraTokens?: AnimationTimelineSpec['initialTokens'];
  },
): AnimationTimelineSpec {
  if (incomingBeats.length === 0) return baseSpec;

  const existingCount = baseSpec.beats.length;
  const chapterNo = (options?.chapterIndex ?? 0) || existingCount;
  let cursorMs = baseSpec.totalDurationMs;

  const appended = incomingBeats.slice(0, 18).map((b, idx) => {
    const dur = Math.max(400, Math.min(12_000, Math.round(b.durationMs ?? 1800)));
    const beat = {
      // Always unique: chapter beats from the model reuse ids like "b1", which
      // made findIndex() resolve to Chapter 1 beats (frozen caption, stalled chaining).
      id: `ch${chapterNo}_${existingCount + idx + 1}_${String(b.id || 'beat').slice(0, 16)}`,
      startMs: cursorMs,
      durationMs: dur,
      action: b.action,
      camera: b.camera,
      speechText: b.speechText,
      caption: b.caption,
    };
    cursorMs += dur;
    return beat;
  });

  const mergedTokens = [...baseSpec.initialTokens];
  if (options?.extraTokens) {
    const seen = new Set(mergedTokens.map((t) => t.id));
    for (const tok of options.extraTokens) {
      if (!seen.has(tok.id)) {
        mergedTokens.push(tok);
        seen.add(tok.id);
      }
    }
  }

  return retimeSpecToAudioDurations(
    {
      ...baseSpec,
      title: options?.chapterTitle ? `${baseSpec.title} · ${options.chapterTitle}` : baseSpec.title,
      initialTokens: mergedTokens.slice(0, 24),
      totalDurationMs: Math.max(250, cursorMs),
      beats: [...baseSpec.beats, ...appended],
    },
    {},
    { autoEstimateSpeech: true },
  );
}

/**
 * Builds an intelligent, multi-beat local `AnimationTimelineSpec` + full university-grade
 * written breakdown when offline or before cloud AI completes, tailored to the user's
 * selected `Plus` (1cr), `Pro` (3cr), or `Ultra` (7cr) mode.
 */
export function buildLocalContinuousLesson(
  prompt: string,
  mode: AnimationMode,
): {
  spec: AnimationTimelineSpec;
  deepExplanation: string;
  chapterMeta: ContinuousChapterMetadata;
} {
  const lower = prompt.toLowerCase();

  // Route known rich topics to multi-beat showcase specs
  if (/\b(calculus|derivative|differentiate|tangent|integral|slope)\b/.test(lower)) {
    const spec = buildShowcaseSpec('calculus', mode);
    return {
      spec,
      deepExplanation: [
        '### 1. Geometric Intuition: Instantaneous Rate of Change',
        'A secant line connects two points $(x, f(x))$ and $(x + h, f(x + h))$ with average slope $\\frac{f(x+h) - f(x)}{h}$. Taking the limit as $h \\to 0$ collapses the secant into the **tangent line**, whose slope is the derivative:',
        '$$f\'(x) = \\lim_{h \\to 0} \\frac{f(x + h) - f(x)}{h}$$',
        '### 2. Power Rule Derivation for $f(x) = x^2$',
        'Expanding $(x + h)^2 = x^2 + 2xh + h^2$ gives:',
        '$$f\'(x) = \\lim_{h \\to 0} \\frac{(x^2 + 2xh + h^2) - x^2}{h} = \\lim_{h \\to 0} (2x + h) = 2x$$',
        '### 3. Fundamental Theorem Connection (Integrals)',
        'While differentiation measures **local slope**, definite integration $\\int_a^b f(x)\\,dx$ accumulates **signed area under the curve**—and the two operations are exact inverses: $\\frac{d}{dx} \\int_a^x f(t)\\,dt = f(x)$.',
      ].join('\n\n'),
      chapterMeta: {
        chapterIndex: 1,
        chapterTitle: 'Part 1: Slope, Tangent & Power Rule',
        hasMoreChapters: true,
        nextChapterPrompt: `Continue teaching ${prompt} — Part 2: Chain Rule, Product Rule, and Physical Applications with worked examples`,
      },
    };
  }

  if (/\b(rlc|circuit|voltage|current|inductor|capacitor|resistor|mna|impedance)\b/.test(lower)) {
    const spec = buildShowcaseSpec('rlc_algebra', mode);
    return {
      spec,
      deepExplanation: [
        '### 1. Series RLC Governing Differential Equation',
        'Applying Kirchhoff’s Voltage Law around a series $V_{\\text{src}} \\to R \\to L \\to C$ loop yields:',
        '$$L \\frac{di}{dt} + R i(t) + \\frac{1}{C} \\int_0^t i(\\tau)\\,d\\tau = V_{\\text{src}}$$',
        '### 2. Damping Ratio $\\zeta$ & Natural Frequency $\\omega_0$',
        '- **Undamped Natural Frequency:** $\\omega_0 = \\frac{1}{\\sqrt{LC}}$',
        '- **Damping Ratio:** $\\zeta = \\frac{R}{2}\\sqrt{\\frac{C}{L}}$',
        '- When $\\zeta < 1$ (**Underdamped**), energy oscillates back and forth between the inductor’s magnetic field ($\\frac{1}{2}Li^2$) and capacitor’s electric field ($\\frac{1}{2}Cv_C^2$). When $\\zeta > 1$ (**Overdamped**), $R$ dissipates energy before any overshoot occurs.',
      ].join('\n\n'),
      chapterMeta: {
        chapterIndex: 1,
        chapterTitle: 'Part 1: Transient Dynamics & MNA',
        hasMoreChapters: true,
        nextChapterPrompt: `Continue teaching ${prompt} — Part 2: Phasor Impedance, Resonance Bandwidth, and Quality Factor Q`,
      },
    };
  }

  if (/\b(cell|atp|mitochondria|biology|dopamine|oxytocin|brain|love|attachment)\b/.test(lower)) {
    const spec = buildShowcaseSpec('neurochemistry', mode);
    return {
      spec,
      deepExplanation: [
        '### 1. Signal Cascade & Pathway Dynamics',
        'Biological systems convert chemical gradients into targeted action through tightly regulated cascades—whether dopaminergic reward signaling from the **Ventral Tegmental Area (VTA)** or **ATP synthesis** across the inner mitochondrial membrane.',
        '### 2. Aerobic vs. Anaerobic Yield',
        '- **Aerobic Respiration (with $O_2$):** Complete oxidation of glucose via Glycolysis, the Krebs Cycle, and Oxidative Phosphorylation yields **~36 ATP** per glucose molecule.',
        '- **Anaerobic Glycolysis (low $O_2$):** Without oxygen as the final electron acceptor, pyruvate reduces to lactate, yielding only **2 ATP** per glucose.',
      ].join('\n\n'),
      chapterMeta: {
        chapterIndex: 1,
        chapterTitle: 'Part 1: Pathway Cascade',
        hasMoreChapters: true,
        nextChapterPrompt: `Continue teaching ${prompt} — Part 2: Feedback Regulation and Rate-Limiting Steps`,
      },
    };
  }

  // General multi-beat visual breakdown for any topic or equation
  const cleanTitle = prompt.trim().slice(0, 58) || 'Visual Concept Breakdown';
  const isEquation = /[=+\-*/^]/.test(prompt);
  const tokens = isEquation ? tokenizeExpression(prompt, { floorY: 0.82, idPrefix: 'gen' }) : [];
  const simPreset: SimPresetId = isEquation ? 'calculus_tangent' : 'wave_interference';

  const beats: RawBeatInput[] = [
    {
      durationMs: 2200,
      speechText: `Let’s break down ${cleanTitle} visually from first principles.`,
      caption: `1. Core Structure: ${cleanTitle}`,
      action: {
        type: 'whiteboard',
        clearPrevious: true,
        elements: [
          { kind: 'node', x: 0.24, y: 0.48, w: 0.24, h: 0.14, shape: 'pill', label: 'Inputs / State', color: '#60a5fa' },
          { kind: 'arrow', from: [0.37, 0.48], to: [0.62, 0.48], label: 'Transform', color: '#e5e2d9' },
          { kind: 'node', x: 0.76, y: 0.48, w: 0.26, h: 0.14, shape: 'pill', label: cleanTitle.slice(0, 24), color: '#d97757' },
        ],
      },
    },
    ...(mode !== 'plus'
      ? [
          {
            durationMs: 2400,
            speechText: 'Watch the critical mechanism right here — this is where the system changes behavior.',
            caption: '2. Spotlight on the active mechanism',
            action: {
              type: 'puppet_beat' as const,
              puppet: { visible: true, anchor: 'bottom_left' as const, expression: 'curious' as const, gesture: 'point' as const, lookAt: [0.76, 0.48] as [number, number] },
              overlays: [
                { kind: 'glow_zone' as const, x: 0.76, y: 0.48, radius: 0.09, color: '#ef4444', pulse: true },
                { kind: 'scan_reticle' as const, box: [0.61, 0.38, 0.3, 0.2] as [number, number, number, number], label: 'KEY MECHANISM', color: '#ef4444' },
              ],
            },
          },
        ]
      : []),
    ...(mode === 'ultra' && tokens.length > 0
      ? [
          {
            durationMs: 2200,
            speechText: 'Now watch each symbol interact physically on the stage floor.',
            caption: '3. Physical symbol interaction',
            action: {
              type: 'token_physics' as const,
              actorAction: 'grab' as const,
              targetTokenId: tokens[0].id,
              toX: Math.min(0.82, tokens[0].x + 0.08),
              toY: tokens[0].y,
            },
          },
        ]
      : []),
    {
      durationMs: 2200,
      speechText: 'Ask again in a moment for the full live lecture with deeper derivations and custom diagrams.',
      caption: 'Ready for next chapter or follow-up question',
      action: {
        type: 'equation_step',
        label: 'Summary',
        expression: cleanTitle.slice(0, 42),
        note: 'Ask a deeper follow-up or toggle Auto-Continue for Chapter 2.',
        isFinal: true,
      },
    },
  ];

  const spec = retimeSpecToAudioDurations(
    buildTimelineSpec({
      mode,
      title: cleanTitle,
      floorEnabled: mode === 'ultra',
      initialTokens: mode === 'ultra' ? tokens : [],
      simulation: {
        preset: ANIMATION_TIERS[mode].supportsLiveSim ? simPreset : 'none',
        dockedSideBySide: ANIMATION_TIERS[mode].supportsLiveSim,
        syncWithTimeline: true,
      },
      beats,
    }),
    {},
  );

  return {
    spec,
    deepExplanation: `### ${cleanTitle}\n\nThis is SkyBud's quick local preview. The full multi-chapter derivation, custom curves and beat-by-beat narration come from Live AI. Ask again in a minute and SkyBud will try Live AI first.`,
    chapterMeta: {
      chapterIndex: 1,
      chapterTitle: 'Part 1: Overview',
      hasMoreChapters: false,
    },
  };
}
