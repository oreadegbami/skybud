import { retimeSpecToAudioDurations } from './audioSync.js';
import { tokenizeExpression } from './tokenPhysics.js';
import {
  buildTimelineSpec,
  type AnimationMode,
  type AnimationTimelineSpec,
  type NormPoint,
} from './types.js';

export type ShowcaseTopicId = 'calculus' | 'neurochemistry' | 'rlc_algebra';

export interface ShowcaseTopicMeta {
  id: ShowcaseTopicId;
  label: string;
  tagline: string;
}

export const SHOWCASE_TOPICS: ShowcaseTopicMeta[] = [
  {
    id: 'calculus',
    label: 'Calculus: Slope & Area',
    tagline: 'Compare f(x) = x² across Whiteboard, Puppet Cutaway, and IK Physics + Live Lab',
  },
  {
    id: 'neurochemistry',
    label: 'Neurochemistry of Attachment',
    tagline: 'VTA -> Dopamine & Oxytocin with TrustMeBro glow masks, scan reticles & ATP sim',
  },
  {
    id: 'rlc_algebra',
    label: 'Equation Physics & RLC Transient',
    tagline: 'Alan Becker token swing/split paired with real-time Backward-Euler MNA circuit solver',
  },
];

function sampleParabolaPoints(steps = 18): NormPoint[] {
  const pts: NormPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = 0.16 + t * 0.68;
    const y = 0.78 - t * t * 0.5;
    pts.push([Number(x.toFixed(4)), Number(y.toFixed(4))]);
  }
  return pts;
}

function sampleTangentPoints(): NormPoint[] {
  // Tangent to y = x^2 at midpoint t = 0.5
  const pts: NormPoint[] = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    const t = 0.25 + u * 0.55;
    const x = 0.16 + t * 0.68;
    const yVal = 0.25 + (t - 0.5) * 1.0; // slope = 2 * 0.5 = 1
    const y = Math.max(0.14, Math.min(0.84, 0.78 - yVal * 0.5));
    pts.push([Number(x.toFixed(4)), Number(y.toFixed(4))]);
  }
  return pts;
}

export function buildShowcaseSpec(
  topic: ShowcaseTopicId,
  mode: AnimationMode,
): AnimationTimelineSpec {
  const parabola = sampleParabolaPoints();
  const tangent = sampleTangentPoints();

  if (topic === 'calculus') {
    if (mode === 'plus') {
      return retimeSpecToAudioDurations(
        buildTimelineSpec({
          mode: 'plus',
          title: 'Calculus: Power Rule & Slope',
          floorEnabled: false,
          beats: [
            {
              durationMs: 1600,
              caption: 'Start with the parabola f(x) = x².',
              speechText: 'Start with the parabola f of x equals x squared.',
              action: {
                type: 'whiteboard',
                clearPrevious: true,
                elements: [
                  { kind: 'axes', xLabel: 'x', yLabel: 'f(x)', origin: [0.16, 0.78], width: 0.68, height: 0.5 },
                  { kind: 'curve', points: parabola, color: '#60a5fa', label: 'f(x) = x²' },
                ],
              },
            },
            {
              durationMs: 1800,
              caption: 'A tangent line captures instantaneous slope at one point.',
              speechText: 'A tangent line captures the exact slope at a single point on the curve.',
              action: {
                type: 'whiteboard',
                clearPrevious: false,
                elements: [
                  { kind: 'curve', points: tangent, color: '#d97757', label: 'tangent', dashed: true },
                ],
              },
            },
            {
              durationMs: 2000,
              caption: 'Drop the exponent forward: f′(x) = 2x.',
              speechText: 'Drop the exponent in front and subtract one. The derivative is two x.',
              action: {
                type: 'equation_step',
                label: 'Power Rule',
                expression: "f'(x) = 2x",
                morphFrom: 'd/dx (x²)',
                morphTo: '2 · x^(2-1)',
                note: 'Instantaneous slope doubles as x grows.',
                isFinal: true,
              },
            },
          ],
        }),
        {},
      );
    }

    if (mode === 'pro') {
      return retimeSpecToAudioDurations(
        buildTimelineSpec({
          mode: 'pro',
          title: 'Calculus: Instantaneous Slope',
          floorEnabled: false,
          beats: [
            {
              durationMs: 1700,
              speechText: 'Hold up — how do you find the slope of a curve when it bends at every single point?',
              caption: 'How do you measure slope on a bending curve?',
              action: {
                type: 'whiteboard',
                clearPrevious: true,
                elements: [
                  { kind: 'axes', xLabel: 'x', yLabel: 'f(x)', origin: [0.16, 0.78], width: 0.68, height: 0.5 },
                  { kind: 'curve', points: parabola, color: '#60a5fa', label: 'f(x) = x²' },
                ],
              },
            },
            {
              durationMs: 1900,
              speechText: 'Zoom right into one glowing point and lock a tangent line onto the curve.',
              caption: 'Locking a tangent line onto one hotspot',
              camera: { zoom: 1.18, panX: -0.02, panY: 0.02, shake: 0, autoFrame: false },
              action: {
                type: 'puppet_beat',
                puppet: { visible: true, anchor: 'bottom_left', expression: 'curious', gesture: 'magnify', lookAt: [0.5, 0.65] },
                overlays: [
                  { kind: 'glow_zone', x: 0.5, y: 0.65, radius: 0.08, color: '#ef4444', pulse: true },
                  { kind: 'scan_reticle', box: [0.4, 0.54, 0.2, 0.2], label: 'SLOPE = 2x', color: '#ef4444' },
                ],
              },
            },
            {
              durationMs: 2000,
              speechText: 'Boom! The power rule drops the two in front, giving f prime of x equals two x.',
              caption: 'Power Rule: d/dx(x²) = 2x',
              camera: { zoom: 1.0, panX: 0, panY: 0, shake: 0.2, autoFrame: false },
              action: {
                type: 'equation_step',
                label: 'Derivative',
                expression: "f'(x) = 2x",
                morphFrom: 'x²',
                morphTo: '2x',
                note: 'Plug in any x for exact steepness.',
                isFinal: true,
              },
            },
          ],
        }),
        {},
      );
    }

    // Ultra mode: IK Stickman + Token Physics + Side-by-Side Live Calculus Lab
    const calcTokens = tokenizeExpression('d/dx(x^2) = 2x', { floorY: 0.82, idPrefix: 'calc' });
    return retimeSpecToAudioDurations(
      buildTimelineSpec({
        mode: 'ultra',
        title: 'Calculus Physics + Live Lab',
        floorEnabled: true,
        floorY: 0.82,
        initialTokens: calcTokens,
        simulation: {
          preset: 'calculus_tangent',
          dockedSideBySide: true,
          syncWithTimeline: true,
          initialParams: { coeff: 1.0, bins: 6 },
        },
        beats: [
          {
            durationMs: 1300,
            speechText: 'Walk up to the derivative operator and watch the live tangent sweep beside us.',
            caption: 'Approaching d/dx(x²) on the physics floor',
            action: {
              type: 'token_physics',
              actorAction: 'walk',
              toX: Math.max(0.12, calcTokens[0].x - 0.06),
              toY: 0.82,
            },
          },
          {
            durationMs: 1600,
            speechText: 'Swing the derivative operator overhead to pull the exponent down!',
            caption: 'Swinging d/dx(x²) -> extracting exponent 2',
            camera: { zoom: 1.0, panX: 0, panY: 0, shake: 0.25, autoFrame: true },
            action: {
              type: 'token_physics',
              actorAction: 'swing',
              targetTokenId: calcTokens[0].id,
              toX: 0.34,
              toY: calcTokens[0].y,
              arcHeight: 0.22,
              spinDeg: 360,
              replaceText: '2·x^1',
            },
          },
          {
            durationMs: 1500,
            speechText: 'Split the result cleanly into 2 and x — drag the x₀ slider in the live lab to test any slope!',
            caption: 'Derivative resolved: f′(x) = 2x',
            camera: { zoom: 1.0, panX: 0, panY: 0, shake: 0.15, autoFrame: true },
            action: {
              type: 'token_physics',
              actorAction: 'celebrate',
            },
          },
        ],
      }),
      {},
    );
  }

  if (topic === 'neurochemistry') {
    if (mode === 'plus') {
      return retimeSpecToAudioDurations(
        buildTimelineSpec({
          mode: 'plus',
          title: 'Chemistry of Attachment',
          floorEnabled: false,
          beats: [
            {
              durationMs: 1500,
              caption: 'The VTA initiates the brain reward cascade.',
              speechText: 'The ventral tegmental area starts the attachment cascade.',
              action: {
                type: 'whiteboard',
                clearPrevious: true,
                elements: [
                  { kind: 'node', x: 0.5, y: 0.26, w: 0.44, h: 0.14, shape: 'pill', label: 'Ventral Tegmental Area (VTA)', color: '#f472b6' },
                ],
              },
            },
            {
              durationMs: 2100,
              caption: 'Dopamine drives reward; Oxytocin builds long-term bonding.',
              speechText: 'It triggers both a dopamine reward spike and oxytocin bonding release.',
              action: {
                type: 'whiteboard',
                clearPrevious: false,
                elements: [
                  { kind: 'arrow', from: [0.44, 0.34], to: [0.26, 0.62], label: 'Reward Spike', color: '#f472b6' },
                  { kind: 'arrow', from: [0.56, 0.34], to: [0.74, 0.62], label: 'Bonding Release', color: '#fb7185' },
                  { kind: 'node', x: 0.25, y: 0.72, w: 0.36, h: 0.14, shape: 'pill', label: 'Dopamine (Motivation)', color: '#f472b6' },
                  { kind: 'node', x: 0.75, y: 0.72, w: 0.36, h: 0.14, shape: 'pill', label: 'Oxytocin (Trust)', color: '#fb7185' },
                ],
              },
            },
          ],
        }),
        {},
      );
    }

    if (mode === 'pro') {
      return retimeSpecToAudioDurations(
        buildTimelineSpec({
          mode: 'pro',
          title: 'Attachment Neurochemistry (Cutaway)',
          floorEnabled: false,
          beats: [
            {
              durationMs: 1600,
              speechText: 'Your brain treats attachment like a high-voltage circuit starting right here in the VTA.',
              caption: 'VTA fires reward signals across the midbrain',
              action: {
                type: 'whiteboard',
                clearPrevious: true,
                elements: [
                  { kind: 'node', x: 0.5, y: 0.25, w: 0.44, h: 0.13, shape: 'pill', label: 'Ventral Tegmental Area (VTA)', color: '#f472b6' },
                  { kind: 'arrow', from: [0.44, 0.33], to: [0.27, 0.6], label: 'Reward Spike', color: '#f472b6' },
                  { kind: 'arrow', from: [0.56, 0.33], to: [0.73, 0.6], label: 'Bonding Release', color: '#fb7185' },
                  { kind: 'node', x: 0.26, y: 0.7, w: 0.35, h: 0.13, shape: 'pill', label: 'Dopamine', color: '#f472b6' },
                  { kind: 'node', x: 0.74, y: 0.7, w: 0.35, h: 0.13, shape: 'pill', label: 'Oxytocin', color: '#fb7185' },
                ],
              },
            },
            {
              durationMs: 1900,
              speechText: 'First, dopamine lights up your motivation center with rapid green signal bursts.',
              caption: 'Dopamine surge: intense motivation & focus',
              camera: { zoom: 1.16, panX: 0.12, panY: -0.06, shake: 0, autoFrame: false },
              action: {
                type: 'puppet_beat',
                puppet: { visible: true, anchor: 'bottom_left', expression: 'shocked', gesture: 'point', lookAt: [0.26, 0.7] },
                overlays: [
                  { kind: 'glow_zone', x: 0.26, y: 0.7, radius: 0.09, color: '#ef4444', pulse: true },
                  { kind: 'vibration_arcs', x: 0.26, y: 0.7, color: '#4ade80', intensity: 1.3 },
                ],
              },
            },
            {
              durationMs: 1900,
              speechText: 'Then oxytocin locks in trust so the bond survives long after the initial rush fades.',
              caption: 'Oxytocin locks in long-term trust',
              camera: { zoom: 1.14, panX: -0.1, panY: -0.06, shake: 0, autoFrame: false },
              action: {
                type: 'puppet_beat',
                puppet: { visible: true, anchor: 'bottom_left', expression: 'smug', gesture: 'point', lookAt: [0.74, 0.7] },
                overlays: [
                  { kind: 'scan_reticle', box: [0.54, 0.6, 0.4, 0.2], label: 'BOND LOCKED', color: '#fb7185' },
                ],
              },
            },
          ],
        }),
        {},
      );
    }

    // Ultra mode: Cellular Bioenergetics Token Physics + Side-by-Side Cell ATP Flux Simulator
    const bioTokens = tokenizeExpression('Glucose + O2 = 36ATP', { floorY: 0.82, idPrefix: 'bio' });
    return retimeSpecToAudioDurations(
      buildTimelineSpec({
        mode: 'ultra',
        title: 'Cellular Energy + Live ATP Flux',
        floorEnabled: true,
        floorY: 0.82,
        initialTokens: bioTokens,
        simulation: {
          preset: 'cell_atp_cycle',
          dockedSideBySide: true,
          syncWithTimeline: false,
          initialParams: { glucose: 1.6, oxygen: 0.9 },
        },
        beats: [
          {
            durationMs: 1500,
            speechText: 'Watch what happens when oxygen fuels mitochondrial respiration — push O2 into the reaction!',
            caption: 'Pushing O₂ into aerobic respiration',
            action: {
              type: 'token_physics',
              actorAction: 'push',
              targetTokenId: bioTokens[2].id,
              toX: bioTokens[2].x + 0.04,
              toY: bioTokens[2].y,
            },
          },
          {
            durationMs: 1800,
            speechText: 'Try dropping the O2 saturation slider below 25 percent in the live panel to watch ATP collapse to 2!',
            caption: 'Aerobic yield: 36 ATP (scrub O₂ to test anaerobic drop)',
            camera: { zoom: 1.0, panX: 0, panY: 0, shake: 0.15, autoFrame: true },
            action: {
              type: 'token_physics',
              actorAction: 'celebrate',
            },
          },
        ],
      }),
      {},
    );
  }

  // rlc_algebra topic
  if (mode === 'plus') {
    return retimeSpecToAudioDurations(
      buildTimelineSpec({
        mode: 'plus',
        title: 'Solving 2x + 4 = 8',
        floorEnabled: false,
        beats: [
          {
            durationMs: 1400,
            caption: 'Start with 2x + 4 = 8.',
            speechText: 'Start with two x plus four equals eight.',
            action: {
              type: 'equation_step',
              label: 'Start',
              expression: '2x + 4 = 8',
              note: 'Goal: isolate x cleanly.',
              isFinal: false,
            },
          },
          {
            durationMs: 1600,
            caption: 'Subtract 4 from both sides -> 2x = 4.',
            speechText: 'Move four across the equals sign to get two x equals four.',
            action: {
              type: 'equation_step',
              label: 'Move Constant',
              expression: '2x = 4',
              morphFrom: '+ 4',
              morphTo: '8 - 4',
              note: 'Subtract 4 from both sides.',
              isFinal: false,
            },
          },
          {
            durationMs: 1700,
            caption: 'Divide both sides by 2 -> x = 2.',
            speechText: 'Divide both sides by two and you land on x equals two.',
            action: {
              type: 'equation_step',
              label: 'Answer',
              expression: 'x = 2',
              morphFrom: '4 / 2',
              morphTo: '2',
              note: 'Both sides balance cleanly.',
              isFinal: true,
            },
          },
        ],
      }),
      {},
    );
  }

  if (mode === 'pro') {
    return retimeSpecToAudioDurations(
      buildTimelineSpec({
        mode: 'pro',
        title: 'RLC Resonance Cutaway',
        floorEnabled: false,
        beats: [
          {
            durationMs: 1700,
            speechText: 'In a series RLC loop, the inductor resists sudden current changes while the capacitor stores voltage.',
            caption: 'Series RLC: V_src -> R -> L -> C',
            action: {
              type: 'whiteboard',
              clearPrevious: true,
              elements: [
                { kind: 'node', x: 0.22, y: 0.5, w: 0.2, h: 0.14, shape: 'box', label: 'R (Damping)', color: '#d97757' },
                { kind: 'node', x: 0.52, y: 0.5, w: 0.2, h: 0.14, shape: 'box', label: 'L (Inertia)', color: '#60a5fa' },
                { kind: 'node', x: 0.82, y: 0.5, w: 0.2, h: 0.14, shape: 'box', label: 'C (Spring)', color: '#34d399' },
                { kind: 'arrow', from: [0.32, 0.5], to: [0.42, 0.5], label: 'i(t)', color: '#e5e2d9' },
                { kind: 'arrow', from: [0.62, 0.5], to: [0.72, 0.5], label: 'i(t)', color: '#e5e2d9' },
              ],
            },
          },
          {
            durationMs: 1900,
            speechText: 'Lower the resistance and energy bounces back and forth between L and C as an underdamped oscillation!',
            caption: 'Low R -> Underdamped ringing between L and C',
            action: {
              type: 'puppet_beat',
              puppet: { visible: true, anchor: 'bottom_left', expression: 'hype', gesture: 'point', lookAt: [0.52, 0.5] },
              overlays: [
                { kind: 'vibration_arcs', x: 0.52, y: 0.5, color: '#4ade80', intensity: 1.5 },
                { kind: 'scan_reticle', box: [0.4, 0.39, 0.54, 0.22], label: 'LC OSCILLATOR', color: '#34d399' },
              ],
            },
          },
        ],
      }),
      {},
    );
  }

  // Ultra mode: Alan Becker Token Physics (`2x + 4 = 8`) + Side-by-Side Live RLC MNA Circuit Lab
  const eqTokens = tokenizeExpression('2x + 4 = 8', { floorY: 0.82, idPrefix: 'alg' });
  // alg_0='2x', alg_1='+', alg_2='4', alg_3='=', alg_4='8'
  return retimeSpecToAudioDurations(
    buildTimelineSpec({
      mode: 'ultra',
      title: 'Animation vs. Math + RLC MNA Lab',
      floorEnabled: true,
      floorY: 0.82,
      initialTokens: eqTokens,
      simulation: {
        preset: 'rlc_oscillator',
        dockedSideBySide: true,
        syncWithTimeline: false,
        initialParams: { voltage: 12, resistance: 1.2, inductance: 0.65, capacitance: 1.0 },
      },
      beats: [
        {
          durationMs: 1100,
          speechText: 'Walk over to the plus four term — we are throwing it across the equals sign.',
          caption: 'Walking up to + 4',
          action: {
            type: 'token_physics',
            actorAction: 'walk',
            toX: eqTokens[2].x - 0.05,
            toY: 0.82,
          },
        },
        {
          durationMs: 1500,
          speechText: 'Grab and swing 4 across the equals sign so it flips into minus 4!',
          caption: 'Swinging +4 across = -> -4',
          camera: { zoom: 1.0, panX: 0, panY: 0, shake: 0.3, autoFrame: true },
          action: {
            type: 'token_physics',
            actorAction: 'swing',
            targetTokenId: eqTokens[2].id,
            toX: 0.86,
            toY: eqTokens[2].y,
            arcHeight: 0.25,
            spinDeg: 360,
            replaceText: '-4',
            removeTokenIds: [eqTokens[1].id],
          },
        },
        {
          durationMs: 1400,
          speechText: 'Kick 8 and minus 4 together into 4, then cleave 2x to land on x equals 2!',
          caption: '2x = 4 -> splitting to x = 2',
          camera: { zoom: 1.0, panX: 0, panY: 0, shake: 0.25, autoFrame: true },
          action: {
            type: 'token_physics',
            actorAction: 'split',
            targetTokenId: eqTokens[0].id,
            removeTokenIds: [eqTokens[2].id, eqTokens[4].id],
            spawnTokens: [
              { id: 'res_x', text: 'x', kind: 'variable', x: 0.36, y: eqTokens[0].y, color: '#f7f5ee', scale: 1.15 },
              { id: 'res_2', text: '2', kind: 'number', x: 0.64, y: eqTokens[0].y, color: '#34d399', scale: 1.2 },
            ],
            reflowOnFloor: true,
          },
        },
        {
          durationMs: 1300,
          speechText: 'Done! Now drag Resistance R in the live RLC MNA circuit beside me to shift from underdamped to overdamped.',
          caption: 'Solved: x = 2 · Live MNA Circuit Active',
          action: {
            type: 'token_physics',
            actorAction: 'celebrate',
          },
        },
      ],
    }),
    {},
  );
}
