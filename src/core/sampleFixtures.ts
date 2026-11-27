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
    <!-- Top wire + inductor coils -->
    <path d="M 110 85 L 180 85 C 188 60, 200 60, 206 85 C 212 60, 224 60, 230 85 C 236 60, 248 60, 254 85 C 260 60, 272 60, 278 85 L 365 85"/>
    <!-- Right wire + battery -->
    <path d="M 365 85 L 365 148 M 342 148 L 388 148 M 353 160 L 377 160 M 342 172 L 388 172 M 353 184 L 377 184 M 365 184 L 365 245"/>
    <!-- Bottom wire + capacitor plates -->
    <path d="M 110 245 L 228 245 M 228 220 L 228 270 M 246 220 L 246 270 M 246 245 L 365 245"/>
    <!-- Left wire + resistor box -->
    <path d="M 110 85 L 110 130"/>
    <rect x="97" y="130" width="26" height="72" rx="8"/>
    <path d="M 110 202 L 110 245"/>
  </g>
`;

const TRUCK_PATHS = `
  <g fill="none" stroke="STROKE" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round">
    <rect x="115" y="122" width="165" height="96" rx="4"/>
    <path d="M 280 156 L 342 156 L 352 218 L 280 218 Z"/>
    <rect x="292" y="166" width="34" height="22" rx="2"/>
    <circle cx="165" cy="224" r="22"/>
    <circle cx="165" cy="224" r="6"/>
    <circle cx="305" cy="224" r="22"/>
    <circle cx="305" cy="224" r="6"/>
  </g>
`;

const HEART_PATHS = `
  <g fill="none" stroke="STROKE" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 240 232 C 165 182, 130 128, 168 92 C 194 68, 228 84, 240 112 C 252 84, 286 68, 312 92 C 350 128, 315 182, 240 232 Z"/>
  </g>
`;

// Handwritten caption lives ONLY on the paper layer, so the lifted cutout (heart) never double-draws it.
const HEART_CAPTION = `<text x="150" y="278" fill="STROKE" stroke="none" font-family="cursive, sans-serif" font-size="22">Rough day... needed a break</text>`;

export const SAMPLE_FIXTURES: SampleFixture[] = [
  {
    id: 'sample_stickman',
    label: '1. Wake Up Companion',
    subtitle: 'Blue-biro stickman on lined paper',
    intent: 'character',
    paperSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${RULED_BG}${STICKMAN_PATHS.replaceAll('STROKE', '#1e3a8a')}</svg>`),
    cutoutSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${STICKMAN_PATHS.replaceAll('STROKE', '#08F7FE')}</svg>`),
    scene: {
      version: 1,
      intent: 'character',
      title: 'Sky Awakens',
      objects: [{ id: 'hero', label: 'Your Drawn Companion', bbox: [0.36, 0.18, 0.28, 0.68], role: 'ragdoll' }],
      steps: [
        { op: 'emote', mood: 'hype', durationMs: 1000 },
        { op: 'walkTo', x: 0.5, y: 0.72, durationMs: 800 },
        { op: 'speak', text: "Whoa — I'm alive! You drew me with a blue pen and now I'm your living notebook mate. Snap any class note or doodle next!" },
      ],
      memorySummary: 'Awakened hand-drawn stickman companion named Sky.',
    },
  },
  {
    id: 'sample_circuit',
    label: '2. RLC Circuit Lab',
    subtitle: 'Series RLC schematic + live MNA solver',
    intent: 'circuit',
    paperSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${RULED_BG}${CIRCUIT_PATHS.replaceAll('STROKE', '#1e3a8a')}</svg>`),
    cutoutSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${CIRCUIT_PATHS.replaceAll('STROKE', '#08F7FE')}</svg>`),
    scene: {
      version: 1,
      intent: 'circuit',
      title: 'Series RLC Circuit (Live MNA)',
      objects: [
        { id: 'inductor', label: 'Inductor L (Resists rapid current changes)', bbox: [0.36, 0.18, 0.24, 0.14], role: 'circuit_node' },
        { id: 'battery', label: 'DC Voltage Source V', bbox: [0.7, 0.42, 0.14, 0.2], role: 'circuit_node' },
        { id: 'capacitor', label: 'Capacitor C (Stores electric charge)', bbox: [0.44, 0.66, 0.12, 0.2], role: 'circuit_node' },
        { id: 'resistor', label: 'Resistor R (Limits current & dissipates heat)', bbox: [0.18, 0.38, 0.1, 0.28], role: 'circuit_node' },
      ],
      steps: [
        { op: 'setMood', theme: 'neon_lab', particles: 'sparks' },
        { op: 'pulseCircuit', active: true, voltage: 9, resistance: 2.5 },
        { op: 'walkTo', x: 0.78, y: 0.74, durationMs: 800 },
        { op: 'pointAt', targetId: 'battery', label: 'Battery pushes current' },
        { op: 'speak', text: 'Your battery pushes current around the loop. Watch the glowing pulses flow through your actual drawn wires!', highlightTargetId: 'battery' },
        { op: 'walkTo', x: 0.48, y: 0.45, durationMs: 900 },
        { op: 'pointAt', targetId: 'inductor', label: 'Inductor inertia (L)' },
        { op: 'speak', text: 'The inductor resists sudden current surges while the capacitor below charges up — drag the Voltage and Resistance sliders below to watch the real MNA waveform bend!', highlightTargetId: 'inductor' },
      ],
      controls: [
        { id: 'voltage', label: 'Source Voltage', min: 1, max: 24, value: 9, unit: 'V' },
        { id: 'resistance', label: 'Resistance R', min: 0.5, max: 15, value: 2.5, unit: 'Ω' },
        { id: 'capacitance', label: 'Capacitance C', min: 0.2, max: 5, value: 1.2, unit: 'F' },
      ],
      memorySummary: 'Studied a hand-drawn series RLC circuit with live MNA voltage/current simulation.',
    },
  },
  {
    id: 'sample_truck',
    label: '3. Driveable Truck',
    subtitle: 'Auto-pinned wheels + drive pedals',
    intent: 'toybox',
    paperSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${RULED_BG}${TRUCK_PATHS.replaceAll('STROKE', '#1e3a8a')}</svg>`),
    cutoutSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${TRUCK_PATHS.replaceAll('STROKE', '#00F5A0')}</svg>`),
    scene: {
      version: 1,
      intent: 'toybox',
      title: 'Notebook Cargo Truck',
      objects: [
        { id: 'truck_body', label: 'Hand-Drawn Truck', bbox: [0.22, 0.36, 0.54, 0.38], role: 'vehicle' },
        { id: 'wheel_l', label: 'Rear Wheel', bbox: [0.3, 0.64, 0.1, 0.14], role: 'wheel' },
        { id: 'wheel_r', label: 'Front Wheel', bbox: [0.59, 0.64, 0.1, 0.14], role: 'wheel' },
      ],
      steps: [
        { op: 'emote', mood: 'hype', durationMs: 800 },
        { op: 'mountVehicle', vehicleId: 'truck_body' },
        { op: 'speak', text: "I jumped in your truck! Hold Gas or Reverse below to drive your notebook drawing across the page.", highlightTargetId: 'truck_body' },
      ],
      memorySummary: 'Drove a hand-drawn notebook truck across the living canvas.',
    },
  },
  {
    id: 'sample_heart',
    label: '4. Living Journal Note',
    subtitle: 'Mood-reactive heart + calm response',
    intent: 'journal_card',
    paperSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${RULED_BG}${HEART_PATHS.replaceAll('STROKE', '#1e3a8a')}${HEART_CAPTION.replaceAll('STROKE', '#1e3a8a')}</svg>`),
    cutoutSvgDataUrl: svgToDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320">${HEART_PATHS.replaceAll('STROKE', '#FE53BB')}</svg>`),
    scene: {
      version: 1,
      intent: 'journal_card',
      title: 'Quiet Margin Check-In',
      objects: [{ id: 'heart_main', label: 'Drawn Heart', bbox: [0.28, 0.22, 0.44, 0.52], role: 'heart' }],
      steps: [
        { op: 'setMood', theme: 'warm_bloom', particles: 'hearts' },
        { op: 'walkTo', x: 0.2, y: 0.72, durationMs: 900 },
        { op: 'emote', mood: 'comfort', durationMs: 1200 },
        { op: 'speak', text: "Hey — sounds like today drained you. Take one slow breath with me right here on the page. You don't have to solve everything tonight.", highlightTargetId: 'heart_main' },
      ],
      memorySummary: 'User wrote about having a rough day and needing a quiet breather.',
    },
  },
];
