import type { SafeViewport } from './camera.js';
import type { EvaluatedTimelineFrame } from './timeline.js';
import type { WhiteboardElement } from './types.js';
import {
  clamp01,
  computeArrowLabelLayout,
  computeStaggeredProgress,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  lerp,
  type RectBox,
} from './easing.js';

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

function mapStagePoint(
  nx: number,
  ny: number,
  vp: SafeViewport,
): { x: number; y: number } {
  return {
    x: vp.x + nx * vp.width,
    y: vp.y + ny * vp.height,
  };
}

/**
 * Renders all active whiteboard layers (axes, self-tracing curves with fractional tip
 * interpolation, spring pop-in nodes, and collision-free arrows with energy pulses).
 */
/**
 * Finds a spot for a free-floating text label that doesn't collide with labels
 * already drawn this frame. Tries the preferred spot, then steps down/up in
 * line-height increments, staying inside the stage. Pure, so it's unit-tested.
 */
export function placeLabelAvoiding(
  preferred: RectBox,
  placed: RectBox[],
  bounds: RectBox,
  step = 15,
): RectBox {
  const hits = (r: RectBox) =>
    placed.some(
      (o) => r.x < o.x + o.w + 4 && r.x + r.w + 4 > o.x && r.y < o.y + o.h + 2 && r.y + r.h + 2 > o.y,
    );
  const clampX = (x: number) => Math.min(Math.max(bounds.x + 2, x), bounds.x + bounds.w - preferred.w - 2);
  const clampY = (y: number) => Math.min(Math.max(bounds.y + 2, y), bounds.y + bounds.h - preferred.h - 2);
  const base = { ...preferred, x: clampX(preferred.x), y: clampY(preferred.y) };
  if (!hits(base)) return base;
  for (let i = 1; i <= 12; i += 1) {
    for (const dir of [1, -1]) {
      const cand = { ...base, y: clampY(base.y + dir * i * step) };
      if (!hits(cand)) return cand;
    }
  }
  return base;
}

export function renderWhiteboardLayers(
  ctx: CanvasRenderingContext2D,
  layers: EvaluatedTimelineFrame['whiteboardLayers'],
  vp: SafeViewport,
  timeSec: number,
): void {
  if (layers.length === 0) return;

  // Pre-collect node bounding boxes across all visible layers so arrow labels never overlap nodes
  const nodeObstacles: RectBox[] = [];
  for (const layer of layers) {
    for (const el of layer.elements) {
      if (el.kind === 'node') {
        const center = mapStagePoint(el.x, el.y, vp);
        const nw = el.w * vp.width;
        const nh = el.h * vp.height;
        nodeObstacles.push({
          x: center.x - nw / 2,
          y: center.y - nh / 2,
          w: nw,
          h: nh,
        });
      }
    }
  }

  const stageBounds: RectBox = {
    x: vp.x,
    y: vp.y,
    w: vp.width,
    h: vp.height,
  };
  /** Text labels drawn so far this frame (axis + curve labels), for de-overlapping. */
  const placedLabels: RectBox[] = [];
  const drawFreeLabel = (text: string, x: number, baselineY: number, align: 'left' | 'right') => {
    const w = ctx.measureText(text).width;
    const h = 13;
    const left = align === 'right' ? x - w : x;
    const box = placeLabelAvoiding({ x: left, y: baselineY - h + 2, w, h }, placedLabels, stageBounds);
    placedLabels.push(box);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, box.x, box.y + h - 2);
  };

  for (let layerIdx = 0; layerIdx < layers.length; layerIdx++) {
    const layer = layers[layerIdx];
    const isNewestLayer = layerIdx === layers.length - 1;
    const totalEls = layer.elements.length;

    for (let elIdx = 0; elIdx < totalEls; elIdx++) {
      const el: WhiteboardElement = layer.elements[elIdx];
      const rawStagger = isNewestLayer
        ? computeStaggeredProgress(layer.revealProgress, elIdx, totalEls)
        : 1;
      const drawT = easeOutCubic(rawStagger);
      const smoothT = easeInOutCubic(rawStagger);
      const popScale = isNewestLayer ? easeOutBack(rawStagger) : 1;

      if (el.kind === 'axes') {
        const origin = mapStagePoint(el.origin[0], el.origin[1], vp);
        const aw = el.width * vp.width * drawT;
        const ah = el.height * vp.height * drawT;

        ctx.save();
        ctx.strokeStyle = 'rgba(243, 241, 234, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y - ah);
        ctx.lineTo(origin.x, origin.y);
        ctx.lineTo(origin.x + aw, origin.y);
        ctx.stroke();

        // Subtle tick marks along both axes
        if (drawT > 0.45) {
          ctx.strokeStyle = 'rgba(243, 241, 234, 0.22)';
          ctx.lineWidth = 1;
          for (let t = 1; t <= 4; t++) {
            const frac = t / 4;
            const tx = origin.x + aw * frac;
            const ty = origin.y - ah * frac;
            ctx.beginPath();
            ctx.moveTo(tx, origin.y - 3);
            ctx.lineTo(tx, origin.y + 3);
            ctx.moveTo(origin.x - 3, ty);
            ctx.lineTo(origin.x + 3, ty);
            ctx.stroke();
          }
        }

        if (drawT > 0.65) {
          ctx.globalAlpha = clamp01((drawT - 0.65) / 0.35);
          ctx.fillStyle = 'rgba(243, 241, 234, 0.72)';
          ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
          drawFreeLabel(el.xLabel, origin.x + aw, origin.y + 16, 'right');
          drawFreeLabel(el.yLabel, origin.x - 6, origin.y - ah - 7, 'left');
        }
        ctx.restore();
      } else if (el.kind === 'curve' && el.points.length >= 2) {
        ctx.save();
        // Fractional segment interpolation so curve tip glides at 60 FPS without jumps
        const maxSeg = el.points.length - 1;
        const exactPos = maxSeg * Math.max(0.06, smoothT);
        const wholeIdx = Math.min(maxSeg - 1, Math.floor(exactPos));
        const frac = exactPos - wholeIdx;

        const pts: Array<{ x: number; y: number }> = [];
        for (let i = 0; i <= wholeIdx; i++) {
          pts.push(mapStagePoint(el.points[i][0], el.points[i][1], vp));
        }
        const pA = mapStagePoint(el.points[wholeIdx][0], el.points[wholeIdx][1], vp);
        const pB = mapStagePoint(el.points[wholeIdx + 1][0], el.points[wholeIdx + 1][1], vp);
        const tip = {
          x: lerp(pA.x, pB.x, frac),
          y: lerp(pA.y, pB.y, frac),
        };
        pts.push(tip);

        // Optional shaded area under curve (e.g., Riemann / integral area)
        if (el.fillUnder && pts.length >= 2) {
          const baselineY = mapStagePoint(0, 0.78, vp).y;
          const areaGrad = ctx.createLinearGradient(0, vp.y + vp.height * 0.2, 0, baselineY);
          areaGrad.addColorStop(0, `${el.color}44`);
          areaGrad.addColorStop(1, `${el.color}0a`);

          ctx.beginPath();
          ctx.moveTo(pts[0].x, baselineY);
          for (const pt of pts) ctx.lineTo(pt.x, pt.y);
          ctx.lineTo(pts[pts.length - 1].x, baselineY);
          ctx.closePath();
          ctx.fillStyle = areaGrad;
          ctx.fill();
        }

        ctx.beginPath();
        if (el.dashed) ctx.setLineDash([6, 5]);
        ctx.strokeStyle = el.color;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        pts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing tracer dot at curve tip while actively drawing
        if (isNewestLayer && smoothT < 0.98) {
          ctx.fillStyle = '#fde68a';
          ctx.beginPath();
          ctx.arc(tip.x, tip.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }

        if (el.label && smoothT > 0.65) {
          ctx.globalAlpha = clamp01((smoothT - 0.65) / 0.35);
          ctx.fillStyle = el.color;
          ctx.font = '600 11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          const lx = Math.min(vp.x + vp.width - 115, tip.x + 7);
          const ly = Math.max(vp.y + 14, tip.y - 7);
          drawFreeLabel(el.label, lx, ly, 'left');
        }
        ctx.restore();
      } else if (el.kind === 'arrow') {
        const p1 = mapStagePoint(el.from[0], el.from[1], vp);
        const fullP2 = mapStagePoint(el.to[0], el.to[1], vp);
        const curX2 = lerp(p1.x, fullP2.x, smoothT);
        const curY2 = lerp(p1.y, fullP2.y, smoothT);
        const angle = Math.atan2(fullP2.y - p1.y, fullP2.x - p1.x);

        ctx.save();
        ctx.strokeStyle = el.color;
        ctx.fillStyle = el.color;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(curX2, curY2);
        ctx.stroke();

        if (smoothT > 0.25) {
          ctx.beginPath();
          ctx.moveTo(curX2, curY2);
          ctx.lineTo(curX2 - 9 * Math.cos(angle - 0.42), curY2 - 9 * Math.sin(angle - 0.42));
          ctx.lineTo(curX2 - 9 * Math.cos(angle + 0.42), curY2 - 9 * Math.sin(angle + 0.42));
          ctx.closePath();
          ctx.fill();
        }

        // Traveling energy pulse along arrow shaft
        if (smoothT > 0.7) {
          const pulseFrac = (timeSec * 0.62 + elIdx * 0.31) % 1;
          const px = lerp(p1.x, fullP2.x, pulseFrac);
          const py = lerp(p1.y, fullP2.y, pulseFrac);
          ctx.fillStyle = '#fde68a';
          ctx.beginPath();
          ctx.arc(px, py, 3.1, 0, Math.PI * 2);
          ctx.fill();
        }

        // Collision-free offset label pill
        if (el.label && smoothT > 0.6) {
          ctx.globalAlpha = clamp01((smoothT - 0.6) / 0.4);
          ctx.font = '600 10.5px ui-sans-serif, system-ui, sans-serif';
          const pillW = ctx.measureText(el.label).width + 14;
          const pillH = 19;
          const { cx, cy } = computeArrowLabelLayout(
            p1.x,
            p1.y,
            fullP2.x,
            fullP2.y,
            pillW,
            pillH,
            nodeObstacles,
            stageBounds,
            17,
          );
          drawRoundedRect(ctx, cx - pillW / 2, cy - pillH / 2, pillW, pillH, 6);
          ctx.fillStyle = 'rgba(14, 13, 12, 0.92)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(243, 241, 234, 0.14)';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = el.color;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(el.label, cx, cy);
        }
        ctx.restore();
      } else if (el.kind === 'node') {
        const center = mapStagePoint(el.x, el.y, vp);
        const breath = 1 + Math.sin(timeSec * 2.6 + elIdx) * 0.018;
        const scale = Math.max(0.05, popScale) * breath;
        const nw = el.w * vp.width * scale;
        const nh = el.h * vp.height * scale;

        ctx.save();
        if (isNewestLayer) {
          ctx.shadowColor = el.color;
          ctx.shadowBlur = 14;
        }
        ctx.strokeStyle = el.color;
        ctx.fillStyle = 'rgba(20, 19, 17, 0.95)';
        ctx.lineWidth = 2;

        if (el.shape === 'circle') {
          ctx.beginPath();
          ctx.ellipse(center.x, center.y, nw / 2, nh / 2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          drawRoundedRect(
            ctx,
            center.x - nw / 2,
            center.y - nh / 2,
            nw,
            nh,
            el.shape === 'pill' ? nh / 2 : 10,
          );
          ctx.fill();
          ctx.stroke();
        }
        ctx.shadowBlur = 0;

        if (drawT > 0.35) {
          ctx.globalAlpha = clamp01((drawT - 0.35) / 0.65);
          ctx.fillStyle = '#f3f1ea';
          ctx.font = '600 11.5px ui-sans-serif, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(el.label, center.x, center.y, Math.max(24, nw - 14));
        }
        ctx.restore();
      }
    }
  }
}

/**
 * Renders in-place step-by-step equation morphs (`equation_step`).
 * Automatically sits in the upper safe band when a diagram is visible below,
 * or centers cleanly when standalone.
 */
export function renderEquationStep(
  ctx: CanvasRenderingContext2D,
  eq: NonNullable<EvaluatedTimelineFrame['activeEquation']>,
  hasDiagrams: boolean,
  vp: SafeViewport,
): void {
  const t = easeOutCubic(eq.revealProgress);
  const centerX = vp.x + vp.width / 2;
  const centerY = hasDiagrams ? vp.y + vp.height * 0.16 : vp.y + vp.height * 0.45;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (eq.label) {
    ctx.globalAlpha = t;
    ctx.fillStyle = '#d97757';
    ctx.font = '600 10.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(eq.label.toUpperCase(), centerX, centerY - 26);
  }

  const fontSize = Math.min(34, Math.max(19, Math.round(vp.width / 16)));
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = eq.isFinal ? '#34d399' : '#f7f5ee';
  ctx.globalAlpha = 0.25 + 0.75 * t;
  ctx.fillText(eq.expression, centerX, centerY + (1 - t) * 6, vp.width - 32);

  if (eq.morphFrom && eq.morphTo) {
    ctx.globalAlpha = 0.86 * t;
    ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#a8a49a';
    ctx.fillText(`${eq.morphFrom}  →  ${eq.morphTo}`, centerX, centerY + 25, vp.width - 32);
  }

  if (eq.note) {
    ctx.globalAlpha = 0.82 * t;
    ctx.font = '400 12px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = '#d6d3cb';
    ctx.fillText(eq.note, centerX, centerY + (eq.morphFrom ? 44 : 28), vp.width - 36);
  }

  ctx.restore();
}

/**
 * Renders the spoken beat caption inside the reserved bottom safe zone so it
 * never overlaps diagram curves or axes.
 */
export function renderBottomCaption(
  ctx: CanvasRenderingContext2D,
  caption: string | null,
  canvasWidth: number,
  canvasHeight: number,
  bottomReservePx: number,
): void {
  if (!caption) return;
  const clean = caption.trim();
  if (!clean) return;

  ctx.save();
  ctx.font = '500 12px ui-sans-serif, system-ui, sans-serif';
  const maxBoxW = canvasWidth - 28;
  let display = clean;
  while (display.length > 12 && ctx.measureText(display).width + 24 > maxBoxW) {
    display = `${display.slice(0, -4)}…`;
  }

  const boxW = Math.min(maxBoxW, ctx.measureText(display).width + 24);
  const boxH = 26;
  const bx = (canvasWidth - boxW) / 2;
  const by = canvasHeight - bottomReservePx + Math.max(6, (bottomReservePx - boxH) / 2);

  drawRoundedRect(ctx, bx, by, boxW, boxH, 9);
  ctx.fillStyle = 'rgba(20, 19, 17, 0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(243, 241, 234, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#f3f1ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(display, canvasWidth / 2, by + boxH / 2, boxW - 16);
  ctx.restore();
}
