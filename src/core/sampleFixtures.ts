import type { LivingScene, SceneIntent } from './schema';

export interface SampleFixture {
  id: string;
  label: string;
  subtitle: string;
  intent: SceneIntent;
  paperSvgDataUrl: string;
  cutoutSvgDataUrl: string;
  scene: LivingScene;
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

const RULED_BG = `
  <rect width="480" height="320" fill="#d9dfe8"/>
  <g stroke="#8da5c4" stroke-width="1" opacity="0.6">
    ${Array.from({ length: 11 }, (_, i) => `<line x1="0" y1="${34 + i * 28}" x2="480" y2="${34 + i * 28}"/>`).join('')}
  </g>
  <line x1="48" y1="0" x2="48" y2="320" stroke="#cf7f88" stroke-width="1.2" opacity="0.55"/>
`;

const STICKMAN_PATHS = `
  <g fill="none" stroke="STROKE" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="240" cy="86" r="26"/>
    <circle cx="231" cy="82" r="2.5" fill="STROKE"/>
    <circle cx="249" cy="82" r="2.5" fill="STROKE"/>
    <path d="M 232 95 Q 240 103 250 94"/>
    <line x1="240" y1="112" x2="240" y2="195"/>
    <path d="M 240 132 L 196 158 M 240 132 L 292 114"/>
    <path d="M 240 195 L 208 262 M 240 195 L 272 262"/>
  </g>
`;

const CIRCUIT_PATHS = `
  <g fill="none" stroke="STROKE" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 110 85 L 180 85 C 188 60, 200 60, 206 85 C 212 60, 224 60, 230 85 C 236 60, 248 60, 254 85 C 260 60, 272 60, 278 85 L 365 85"/>
    <path d="M 365 85 L 365 148 M 342 148 L 388 148 M 353 160 L 377 160 M 342 172 L 388 172 M 353 184 L 377 184 M 365 184 L 365 245"/>
    <path d="M 110 245 L 228 245 M 228 220 L 228 270 M 246 220 L 246 270 M 246 245 L 365 245"/>
    <path d="M 110 85 L 110 130"/>
    <rect x="97" y="130" width="26" height="72" rx="8"/>
    <path d="M 110 202 L 110 245"/>
  </g>
`;

const TWO_FRIENDS_PATHS = `
  <g fill="none" stroke="STROKE" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round">
    <!-- Smaller figure on left -->
    <circle cx="170" cy="118" r="18"/>
    <line x1="170" y1="136" x2="170" y2="202"/>
    <path d="M 170 152 L 144 176 M 170 152 L 238 164"/>
    <path d="M 170 202 L 150 250 M 170 202 L 190 250"/>
    <!-- Taller figure on right -->
    <circle cx="305" cy="96" r="21"/>
    <line x1="305" y1="117" x2="305" y2="202"/>
    <path d="M 305 140 L 238 164 M 305 140 L 336 172"/>
    <path d="M 305 202 L 282 254 M 305 202 L 328 254"/>
    <!-- Ground line -->
    <line x1="110" y1="262" x2="365" y2="262"/>
  </g>
`;

const ALGEBRA_PATHS = `
  <text x="115" y="170" fill="STROKE" font-family="ui-monospace, monospace" font-size="42" font-weight="700">2x + 4 = 8</text>
`;

export const SAMPLE_FIXTURES: SampleFixture[] = [
  {
    id: 'sample_stickman',
    label: '1. Wake Up Companion',
    subtitle: 'Blue-biro stickman lifted off lined paper',
    intent: 'character',
    paperSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${RULED_BG}${STICKMAN_PATHS.replaceAll('STROKE', '#1e3a8a')}</svg>`),
    cutoutSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${STICKMAN_PATHS.replaceAll('STROKE', '#38bdf8')}</svg>`),
    scene: {
      version: 1,
      intent: 'character',
      visualAction: 'replace',
      title: 'Sky Awakens',
      objects: [{ id: 'hero', label: 'Your Drawn Companion', bbox: [0.36, 0.18, 0.28, 0.68], role: 'character' }],
      steps: [
        { op: 'setMood', theme: 'starlight', particles: 'stars' },
        { op: 'animateObject', targetId: 'hero', motion: 'breathe', intensity: 1, durationMs: 2200 },
        { op: 'emote', mood: 'hype', durationMs: 1000 },
        { op: 'speak', text: "Alright, I'm up! You drew me with a blue pen — now snap any class note or doodle and let's bring it to life." },
      ],
      simulation: 'none',
      memorySummary: 'Awakened hand-drawn stickman companion named Sky.',
    },
  },
  {
    id: 'sample_circuit',
    label: '2. RLC Circuit Explainer',
    subtitle: 'YouTube-style walkthrough + live MNA solver',
    intent: 'explainer',
    paperSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${RULED_BG}${CIRCUIT_PATHS.replaceAll('STROKE', '#1e3a8a')}</svg>`),
    cutoutSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${CIRCUIT_PATHS.replaceAll('STROKE', '#38bdf8')}</svg>`),
    scene: {
      version: 1,
      intent: 'explainer',
      visualAction: 'replace',
      title: 'Series RLC Circuit (Live MNA)',
      objects: [
        { id: 'inductor', label: 'Inductor L (Resists current surges)', bbox: [0.36, 0.18, 0.24, 0.14], role: 'circuit_node' },
        { id: 'battery', label: 'DC Voltage Source V', bbox: [0.7, 0.42, 0.14, 0.2], role: 'circuit_node' },
        { id: 'capacitor', label: 'Capacitor C (Stores charge)', bbox: [0.44, 0.66, 0.12, 0.2], role: 'circuit_node' },
        { id: 'resistor', label: 'Resistor R (Limits current)', bbox: [0.18, 0.38, 0.1, 0.28], role: 'circuit_node' },
      ],
      steps: [
        { op: 'setMood', theme: 'neon_lab', particles: 'sparks' },
        { op: 'pulseCircuit', active: true, voltage: 9, resistance: 2.5, inductance: 0.65, capacitance: 1.2 },
        {
          op: 'flow',
          path: [[0.23, 0.26], [0.76, 0.26], [0.76, 0.76], [0.23, 0.76], [0.23, 0.26]],
          color: '#34d399',
          label: 'Current i(t)',
          speed: 1.2,
        },
        { op: 'spotlight', targetId: 'battery', label: 'Battery drives the loop', dimBackdrop: 0.5 },
        { op: 'speak', text: 'Your battery pushes current around the loop while the resistor damps it.', highlightTargetId: 'battery' },
        { op: 'spotlight', targetId: 'inductor', label: 'Inductor inertia (L)', dimBackdrop: 0.5 },
        { op: 'speak', text: 'The inductor resists sudden current spikes while the capacitor below charges up — slide V, R, or C to watch the live MNA waveform bend.', highlightTargetId: 'inductor' },
      ],
      controls: [
        { id: 'voltage', label: 'Source Voltage', min: 1, max: 24, value: 9, unit: 'V' },
        { id: 'resistance', label: 'Resistance R', min: 0.5, max: 15, value: 2.5, unit: 'Ω' },
        { id: 'capacitance', label: 'Capacitance C', min: 0.2, max: 5, value: 1.2, unit: 'F' },
      ],
      simulation: 'rlc_mna',
      memorySummary: 'Studied a hand-drawn series RLC circuit with live MNA transient simulation.',
    },
  },
  {
    id: 'sample_algebra',
    label: '3. Math Step Explainer',
    subtitle: '2x + 4 = 8 animated step-by-step',
    intent: 'explainer',
    paperSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${RULED_BG}${ALGEBRA_PATHS.replaceAll('STROKE', '#1e3a8a')}</svg>`),
    cutoutSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${ALGEBRA_PATHS.replaceAll('STROKE', '#38bdf8')}</svg>`),
    scene: {
      version: 1,
      intent: 'explainer',
      visualAction: 'replace',
      title: 'Solving 2x + 4 = 8',
      objects: [{ id: 'eq_main', label: 'Linear Equation', bbox: [0.2, 0.4, 0.6, 0.2], role: 'equation' }],
      steps: [
        { op: 'mathStep', label: 'Start', expression: '2x + 4 = 8', note: 'Isolate x on the left.' },
        { op: 'mathStep', label: 'Subtract 4', expression: '2x = 8 - 4', strike: '+ 4', note: 'Move 4 across to keep balance.' },
        { op: 'mathStep', label: 'Divide by 2', expression: 'x = 4 / 2', highlight: '2' },
        { op: 'mathStep', label: 'Answer', expression: 'x = 2', highlight: 'x = 2', isFinal: true },
        { op: 'speak', text: 'Subtract 4 from both sides, divide by 2, and x equals 2.', highlightTargetId: 'eq_main' },
      ],
      simulation: 'none',
      memorySummary: 'Walked through solving 2x + 4 = 8 step-by-step.',
    },
  },
  {
    id: 'sample_two_friends',
    label: '4. Two Friends Vignette',
    subtitle: 'Hand-drawn sketch → 3-beat animated story',
    intent: 'story_scene',
    paperSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${RULED_BG}${TWO_FRIENDS_PATHS.replaceAll('STROKE', '#1e3a8a')}</svg>`),
    cutoutSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${TWO_FRIENDS_PATHS.replaceAll('STROKE', '#f472b6')}</svg>`),
    scene: {
      version: 1,
      intent: 'story_scene',
      visualAction: 'replace',
      title: 'Holding On',
      objects: [
        { id: 'friends_pair', label: 'Two Friends Holding Hands', bbox: [0.24, 0.22, 0.52, 0.64], role: 'character' },
      ],
      steps: [
        { op: 'setMood', theme: 'soft_rain', particles: 'rain' },
        { op: 'camera', zoom: 1.05, panX: 0, panY: 0, durationMs: 1200 },
        { op: 'animateObject', targetId: 'friends_pair', motion: 'sway', intensity: 0.9, durationMs: 2400 },
        { op: 'speak', text: 'Even on a heavy evening, two people standing side by side change the weather.', caption: 'Beat 1 · Side by Side', highlightTargetId: 'friends_pair' },
        { op: 'setMood', theme: 'warm_bloom', particles: 'hearts' },
        { op: 'camera', zoom: 1.15, panX: 0, panY: -0.03, durationMs: 1400 },
        { op: 'animateObject', targetId: 'friends_pair', motion: 'pulse', intensity: 1.1, durationMs: 2000 },
        { op: 'speak', text: 'One linked hand is all it takes to keep both steady.', caption: 'Beat 2 · Warmth' },
      ],
      simulation: 'none',
      memorySummary: 'Animated a short friendship vignette from two hand-drawn stickmen holding hands.',
    },
  },
];
