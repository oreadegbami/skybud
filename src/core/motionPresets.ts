import type { VisualStagePayload } from './visualSchema';

/**
 * Sleek, borderless editorial-style vector car animation for Offline Mode.
 * Uses smooth cubic bezier paths, layered dark surfaces, glowing accents,
 * and rotating spoked wheels — zero harsh white box outlines.
 */
export function buildSleekCarMotionScene(accent = '#38bdf8', style: 'coupe' | 'truck' = 'coupe'): VisualStagePayload {
  const isTruck = style === 'truck';
  const bodyPath = isTruck
    ? 'M 142 162 L 142 108 Q 142 98 152 98 L 266 98 Q 274 98 274 108 L 274 162 Z M 278 162 L 278 118 L 318 118 Q 332 118 338 134 L 344 162 Z'
    : 'M 134 162 Q 136 144 156 140 L 194 114 Q 214 104 256 106 L 304 134 Q 336 138 348 154 L 348 164 Q 348 170 338 170 L 146 170 Q 134 170 134 162 Z';
  const cabinPath = isTruck
    ? 'M 286 125 L 316 125 L 326 142 L 286 142 Z'
    : 'M 198 136 L 216 116 Q 238 112 260 116 L 292 136 Z';

  return {
    kind: 'motion_scene',
    title: isTruck ? 'Redrawn Cargo Truck' : 'Redrawn Sport Coupe',
    mood: 'hype',
    motionScene: {
      palette: 'midnight',
      particles: 'speedlines',
      caption: 'Smooth vector motion · ask in chat to change terrain or speed',
      elements: [
        // Horizon road curve
        {
          kind: 'path',
          d: 'M 0 184 Q 140 176 260 184 T 480 182',
          stroke: accent,
          strokeWidth: 2,
          opacity: 0.55,
          glow: true,
          anim: { delayMs: 0, drawOn: true, durationMs: 900, loop: false },
        },
        // Soft ground shadow
        {
          kind: 'ellipse',
          x: 242,
          y: 185,
          rx: 108,
          ry: 7,
          fill: '#02040a',
          opacity: 0.72,
          anim: { delayMs: 0, pulseScale: 0.04, durationMs: 700, loop: true },
        },
        // Soft headlight cone
        {
          kind: 'path',
          d: 'M 345 152 L 458 134 L 458 174 L 345 162 Z',
          fill: '#fde68a',
          opacity: 0.14,
          anim: { delayMs: 0, bobY: -2.5, durationMs: 650, loop: true },
        },
        // Main sculpted car body (NO harsh white border!)
        {
          kind: 'path',
          d: bodyPath,
          fill: accent,
          opacity: 0.92,
          glow: true,
          anim: { delayMs: 0, bobY: -3, durationMs: 650, loop: true },
        },
        // Tinted windshield glass
        {
          kind: 'path',
          d: cabinPath,
          fill: '#0b1220',
          opacity: 0.85,
          anim: { delayMs: 0, bobY: -3, durationMs: 650, loop: true },
        },
        // Tail light glow
        {
          kind: 'circle',
          x: 142,
          y: 150,
          r: 4,
          fill: '#fb7185',
          glow: true,
          anim: { delayMs: 0, bobY: -3, durationMs: 650, loop: true },
        },
        // Rear wheel tire + rotating rim spokes
        {
          kind: 'circle',
          x: 188,
          y: 170,
          r: 17,
          fill: '#090d16',
          stroke: '#334155',
          strokeWidth: 3.5,
        },
        {
          kind: 'path',
          d: 'M 176 170 L 200 170 M 188 158 L 188 182',
          stroke: accent,
          strokeWidth: 2,
          pivotX: 188,
          pivotY: 170,
          anim: { delayMs: 0, spinDeg: 360, durationMs: 620, loop: true },
        },
        // Front wheel tire + rotating rim spokes
        {
          kind: 'circle',
          x: 300,
          y: 170,
          r: 17,
          fill: '#090d16',
          stroke: '#334155',
          strokeWidth: 3.5,
        },
        {
          kind: 'path',
          d: 'M 288 170 L 312 170 M 300 158 L 300 182',
          stroke: accent,
          strokeWidth: 2,
          pivotX: 300,
          pivotY: 170,
          anim: { delayMs: 0, spinDeg: 360, durationMs: 620, loop: true },
        },
      ],
    },
  };
}
