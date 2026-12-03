import type { SafeViewport } from './camera.js';
import type { EvaluatedTimelineFrame } from './timeline.js';
import type { NormPoint, OverlayCue } from './types.js';
import { clamp01, easeOutBack, easeOutCubic } from './easing.js';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Extracts the primary normalized focal point from active overlays so the
 * Pro Mode 2D Narrator Puppet automatically looks & points at the active cutaway cue.
 */
export function getPrimaryOverlayFocus(overlays: OverlayCue[]): NormPoint | undefined {
  if (overlays.length === 0) return undefined;
  const first = overlays[0];
  if (first.kind === 'scan_reticle') {
    const [bx, by, bw, bh] = first.box;
    return [bx + bw / 2, by + bh / 2];
  }
  return [first.x, first.y];
}

/**
 * Derives subtle automatic visual overlays when a Pro/Ultra timeline is speaking
 * about a whiteboard node or curve without explicit `puppet_beat` overlays.
 */
export function inferOverlayCuesFromFrame(
  frame: Pick<EvaluatedTimelineFrame, 'overlays' | 'whiteboardLayers' | 'activeSpeech'>,
): OverlayCue[] {
  if (frame.overlays.length > 0) {
    return frame.overlays;
  }
  if (!frame.activeSpeech || frame.whiteboardLayers.length === 0) {
    return [];
  }

  const latestLayer = frame.whiteboardLayers[frame.whiteboardLayers.length - 1];
  const latestNode = [...latestLayer.elements].reverse().find((el) => el.kind === 'node');
  if (latestNode && latestNode.kind === 'node') {
    return [
      {
        kind: 'scan_reticle',
        box: [
          Math.max(0, latestNode.x - latestNode.w / 2 - 0.015),
          Math.max(0, latestNode.y - latestNode.h / 2 - 0.02),
          Math.min(1, latestNode.w + 0.03),
          Math.min(1, latestNode.h + 0.04),
        ],
        label: latestNode.label,
        color: latestNode.color || '#ef4444',
      },
    ];
  }

  const latestCurve = [...latestLayer.elements].reverse().find((el) => el.kind === 'curve');
  if (latestCurve && latestCurve.kind === 'curve' && latestCurve.points.length > 0) {
    const mid = latestCurve.points[Math.floor(latestCurve.points.length / 2)];
    return [
      {
        kind: 'glow_zone',
        x: mid[0],
        y: mid[1],
        radius: 0.065,
        color: latestCurve.color || '#ef4444',
        pulse: true,
      },
    ];
  }

  return [];
}

/**
 * Renders an uploaded/sketched cutout image (`@TrustMeBroOfficial` high-contrast
 * cutaway style) inside the safe viewport with optional monochrome treatment
 * and backdrop dimming when an overlay spotlight is active.
 */
export function renderCutawayImageBackdrop(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  vp: SafeViewport,
  timeSec: number,
  options?: {
    grayscale?: boolean;
    dimFactor?: number;
  },
): void {
  if (!img || img.width <= 0 || img.height <= 0) return;

  const scaleFit = Math.min((vp.width * 0.78) / img.width, (vp.height * 0.78) / img.height);
  const dw = img.width * scaleFit;
  const dh = img.height * scaleFit;
  const floatY = Math.sin(timeSec * 2.1) * 3.5;
  const ox = vp.x + (vp.width - dw) / 2;
  const oy = vp.y + (vp.height - dh) / 2 + floatY;

  ctx.save();
  ctx.globalAlpha = clamp01(1 - (options?.dimFactor ?? 0));
  if (options?.grayscale && 'filter' in ctx) {
    ctx.filter = 'grayscale(100%) contrast(125%)';
  }
  ctx.drawImage(img, ox, oy, dw, dh);
  ctx.restore();
}

/**
 * Renders Pro/Ultra Mode Visual Cutaway Overlays (`@TrustMeBroOfficial` motion graphics):
 *  1. `glow_zone`      — Radial hotspot mask + expanding sonar pulse rings (e.g. glowing red fingertips)
 *  2. `vibration_arcs` — Concentric 3-arc signal/tingle waves radiating outward
 *  3. `scan_reticle`   — Corner-bracket targeting frame + sweeping laser line + tag pill
 */
export function renderCutawayOverlays(
  ctx: CanvasRenderingContext2D,
  overlays: OverlayCue[],
  vp: SafeViewport,
  timeSec: number,
  beatLocalProgress = 1,
): void {
  if (overlays.length === 0) return;

  const enterT = easeOutCubic(clamp01(beatLocalProgress * 2.4));
  const popT = easeOutBack(clamp01(beatLocalProgress * 2.2));

  for (let i = 0; i < overlays.length; i++) {
    const cue = overlays[i];

    if (cue.kind === 'glow_zone') {
      const cx = vp.x + cue.x * vp.width;
      const cy = vp.y + cue.y * vp.height;
      const baseR = cue.radius * Math.min(vp.width, vp.height) * (0.65 + 0.35 * popT);
      const pulseWave = cue.pulse ? 0.88 + 0.18 * Math.sin(timeSec * 5.2 + i) : 1;
      const r = Math.max(8, baseR * pulseWave);

      ctx.save();
      ctx.globalAlpha = enterT;

      // Soft radial glow mask
      const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 1.45);
      grad.addColorStop(0, `${cue.color}aa`);
      grad.addColorStop(0.55, `${cue.color}38`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Expanding sonar ring when pulsing
      if (cue.pulse) {
        const ringPhase = (timeSec * 0.9 + i * 0.3) % 1;
        const ringR = r * (0.55 + ringPhase * 1.05);
        ctx.strokeStyle = cue.color;
        ctx.globalAlpha = enterT * (1 - ringPhase) * 0.85;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Bright inner hotspot core
      ctx.globalAlpha = enterT * 0.92;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2.6, r * 0.14), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (cue.kind === 'vibration_arcs') {
      const cx = vp.x + cue.x * vp.width;
      const cy = vp.y + cue.y * vp.height;
      const spread = 14 + cue.intensity * 10;

      ctx.save();
      ctx.strokeStyle = cue.color;
      ctx.lineCap = 'round';

      // Draw 3 symmetric left & right concentric vibration/signal arcs
      for (let ring = 1; ring <= 3; ring++) {
        const phase = ((timeSec * 2.4 - ring * 0.22) % 1 + 1) % 1;
        const rad = ring * spread * 0.72 + phase * 5;
        const alpha = enterT * (0.95 - ring * 0.22) * (0.65 + 0.35 * Math.sin(timeSec * 10 - ring));
        ctx.globalAlpha = clamp01(alpha);
        ctx.lineWidth = Math.max(1.6, 2.8 - ring * 0.35);

        // Right-side arc
        ctx.beginPath();
        ctx.arc(cx, cy, rad, -0.34 * Math.PI, 0.34 * Math.PI);
        ctx.stroke();

        // Left-side arc
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0.66 * Math.PI, 1.34 * Math.PI);
        ctx.stroke();
      }
      ctx.restore();
    } else if (cue.kind === 'scan_reticle') {
      const [bx, by, bw, bh] = cue.box;
      const rx = vp.x + bx * vp.width;
      const ry = vp.y + by * vp.height;
      const rw = Math.max(24, bw * vp.width);
      const rh = Math.max(20, bh * vp.height);
      const bracketLen = Math.min(14, rw * 0.22, rh * 0.25);

      ctx.save();
      ctx.globalAlpha = enterT;

      // Subtle translucent target fill
      ctx.fillStyle = `${cue.color}16`;
      drawRoundedRect(ctx, rx, ry, rw, rh, 6);
      ctx.fill();

      // Corner targeting brackets (TrustMeBro / HUD scanner style)
      ctx.strokeStyle = cue.color;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      // Top-left
      ctx.moveTo(rx, ry + bracketLen);
      ctx.lineTo(rx, ry);
      ctx.lineTo(rx + bracketLen, ry);
      // Top-right
      ctx.moveTo(rx + rw - bracketLen, ry);
      ctx.lineTo(rx + rw, ry);
      ctx.lineTo(rx + rw, ry + bracketLen);
      // Bottom-right
      ctx.moveTo(rx + rw, ry + rh - bracketLen);
      ctx.lineTo(rx + rw, ry + rh);
      ctx.lineTo(rx + rw - bracketLen, ry + rh);
      // Bottom-left
      ctx.moveTo(rx + bracketLen, ry + rh);
      ctx.lineTo(rx, ry + rh);
      ctx.lineTo(rx, ry + rh - bracketLen);
      ctx.stroke();

      // Sweeping horizontal laser scanline inside the reticle
      const scanFrac = 0.5 + 0.5 * Math.sin(timeSec * 3.8 + i);
      const scanY = ry + 4 + scanFrac * Math.max(4, rh - 8);
      const lineGrad = ctx.createLinearGradient(rx, scanY, rx + rw, scanY);
      lineGrad.addColorStop(0, 'rgba(0,0,0,0)');
      lineGrad.addColorStop(0.5, cue.color);
      lineGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rx + 3, scanY);
      ctx.lineTo(rx + rw - 3, scanY);
      ctx.stroke();

      // Label badge positioned safely above (or below if near top HUD)
      if (cue.label) {
        ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        const pillW = Math.min(vp.width - 16, ctx.measureText(cue.label).width + 14);
        const pillH = 18;
        const pillX = Math.max(
          vp.x + 4,
          Math.min(vp.x + vp.width - pillW - 4, rx + rw / 2 - pillW / 2),
        );
        const placeAbove = ry - pillH - 6 >= vp.y + 4;
        const pillY = placeAbove ? ry - pillH - 5 : ry + rh + 5;

        drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 5);
        ctx.fillStyle = 'rgba(14, 13, 12, 0.92)';
        ctx.fill();
        ctx.strokeStyle = cue.color;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#f3f1ea';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cue.label, pillX + pillW / 2, pillY + pillH / 2, pillW - 10);
      }

      ctx.restore();
    }
  }
}
