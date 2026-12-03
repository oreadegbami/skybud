import type { CameraKeyframe, NormBox } from './types.js';

export interface CameraRigState {
  zoom: number;
  panX: number;
  panY: number;
  velZoom: number;
  velPanX: number;
  velPanY: number;
  trauma: number;
}

export interface SafeViewport {
  x: number;
  y: number;
  width: number;
  height: number;
  topHudReservePx: number;
  bottomCaptionReservePx: number;
}

export function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export function createCameraRigState(initial?: Partial<CameraKeyframe>): CameraRigState {
  return {
    zoom: clampNum(initial?.zoom ?? 1, 0.55, 2.4),
    panX: clampNum(initial?.panX ?? 0, -0.5, 0.5),
    panY: clampNum(initial?.panY ?? 0, -0.5, 0.5),
    velZoom: 0,
    velPanX: 0,
    velPanY: 0,
    trauma: clampNum(initial?.shake ?? 0, 0, 1),
  };
}

/**
 * Advances a damped harmonic spring camera by `dtSec` toward `target`.
 * Produces natural Alan-Becker-style zoom-outs and snappy focus pans without overshoot jitter.
 */
export function stepSpringCamera(
  current: CameraRigState,
  target: CameraKeyframe,
  dtSec: number,
  stiffness = 68,
  damping = 15,
): CameraRigState {
  const dt = clampNum(dtSec, 0.001, 0.05);

  const springStep = (pos: number, vel: number, goal: number): [number, number] => {
    const force = (goal - pos) * stiffness - vel * damping;
    const nextVel = vel + force * dt;
    const nextPos = pos + nextVel * dt;
    return [nextPos, nextVel];
  };

  const [zoom, velZoom] = springStep(current.zoom, current.velZoom, clampNum(target.zoom, 0.55, 2.4));
  const [panX, velPanX] = springStep(current.panX, current.velPanX, clampNum(target.panX, -0.5, 0.5));
  const [panY, velPanY] = springStep(current.panY, current.velPanY, clampNum(target.panY, -0.5, 0.5));

  const incomingTrauma = clampNum(target.shake ?? 0, 0, 1);
  const decayed = Math.max(0, current.trauma - dt * 1.9);
  const trauma = Math.max(decayed, incomingTrauma);

  return {
    zoom,
    panX,
    panY,
    velZoom,
    velPanX,
    velPanY,
    trauma,
  };
}

/**
 * Computes the camera zoom and pan needed so all normalized bounding boxes
 * stay comfortably inside the viewport (used when an equation chain grows wide).
 */
export function computeAutoFrameCamera(
  boxes: NormBox[],
  padding = 0.14,
  minZoom = 0.62,
  maxZoom = 1.25,
): CameraKeyframe {
  if (boxes.length === 0) {
    return { zoom: 1, panX: 0, panY: 0, shake: 0, autoFrame: true };
  }

  let minX = 1;
  let minY = 1;
  let maxX = 0;
  let maxY = 0;

  for (const [x, y, w, h] of boxes) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  }

  const spanW = Math.max(0.08, maxX - minX + padding * 2);
  const spanH = Math.max(0.08, maxY - minY + padding * 2);
  const fitZoom = Math.min(1 / spanW, 1 / spanH);
  const zoom = clampNum(fitZoom, minZoom, maxZoom);

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const panX = clampNum(0.5 - centerX, -0.45, 0.45);
  const panY = clampNum(0.5 - centerY, -0.45, 0.45);

  return { zoom, panX, panY, shake: 0, autoFrame: true };
}

/**
 * Reserves collision-free top HUD and bottom caption bands so diagram elements
 * never overlap the title pill or step counter.
 */
export function computeStageSafeViewport(
  canvasWidth: number,
  canvasHeight: number,
  hasCaption = false,
): SafeViewport {
  const topHudReservePx = 42;
  const bottomCaptionReservePx = hasCaption ? 46 : 16;
  const usableHeight = Math.max(120, canvasHeight - topHudReservePx - bottomCaptionReservePx);
  return {
    x: 12,
    y: topHudReservePx,
    width: Math.max(240, canvasWidth - 24),
    height: usableHeight,
    topHudReservePx,
    bottomCaptionReservePx,
  };
}

/**
 * Applies the virtual camera transform (including deterministic micro-shake) to a 2D context.
 */
export function applyCameraTransform(
  ctx: CanvasRenderingContext2D,
  cam: CameraRigState,
  width: number,
  height: number,
  timeSec: number,
): void {
  const shakeSq = cam.trauma * cam.trauma;
  const shakeX = shakeSq > 0 ? Math.sin(timeSec * 53.7) * 9 * shakeSq : 0;
  const shakeY = shakeSq > 0 ? Math.cos(timeSec * 47.3) * 7 * shakeSq : 0;

  ctx.translate(width / 2 + cam.panX * width + shakeX, height / 2 + cam.panY * height + shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-width / 2, -height / 2);
}

/**
 * Renders the pure #000000 void + subtle floor plane inspired by Animation vs. Math.
 */
export function renderFloorStageBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options?: {
    floorEnabled?: boolean;
    floorYNorm?: number;
    accentGlow?: string;
  },
): void {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  if (options?.accentGlow) {
    const glow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.46,
      16,
      width * 0.5,
      height * 0.5,
      width * 0.72,
    );
    glow.addColorStop(0, options.accentGlow);
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  if (options?.floorEnabled) {
    const fy = clampNum(options.floorYNorm ?? 0.82, 0.55, 0.92) * height;
    const floorGrad = ctx.createLinearGradient(0, fy, 0, height);
    floorGrad.addColorStop(0, 'rgba(243, 241, 234, 0.08)');
    floorGrad.addColorStop(0.25, 'rgba(243, 241, 234, 0.03)');
    floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, fy, width, height - fy);

    // Crisp subtle horizon line
    const lineGrad = ctx.createLinearGradient(width * 0.06, fy, width * 0.94, fy);
    lineGrad.addColorStop(0, 'rgba(243, 241, 234, 0)');
    lineGrad.addColorStop(0.2, 'rgba(243, 241, 234, 0.22)');
    lineGrad.addColorStop(0.8, 'rgba(243, 241, 234, 0.22)');
    lineGrad.addColorStop(1, 'rgba(243, 241, 234, 0)');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(width * 0.06, fy);
    ctx.lineTo(width * 0.94, fy);
    ctx.stroke();
  }
}
