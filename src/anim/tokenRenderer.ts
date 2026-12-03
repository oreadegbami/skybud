import type { SafeViewport } from './camera.js';
import type { TokenRenderState } from './tokenPhysics.js';

/**
 * Renders individual physical math/science tokens (`1`, `+`, `2x`, `=`, `d/dx`)
 * with contact shadows, subtle floor reflections, squash-and-stretch impact physics,
 * and radial impact sparks when tokens land or split.
 */
export function renderPhysicsTokens(
  ctx: CanvasRenderingContext2D,
  tokens: TokenRenderState[],
  vp: SafeViewport,
  floorYNorm = 0.82,
  canvasHeight = 320,
  timeSec = 0,
): void {
  if (tokens.length === 0) return;

  const floorPxY = floorYNorm * canvasHeight;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.opacity <= 0.01) continue;

    const px = vp.x + tok.x * vp.width;
    const py = vp.y + tok.y * vp.height;
    const fontSize = Math.round(Math.min(34, Math.max(20, vp.width / 16)));

    ctx.save();
    ctx.globalAlpha = tok.opacity;

    // 1. Floor contact shadow (shrinks & softens as token lifts higher into the air)
    const heightAboveFloor = Math.max(0, floorPxY - py);
    const shadowScale = Math.max(0.25, 1 - heightAboveFloor / 140);
    const estWidth = Math.max(18, tok.text.length * fontSize * 0.56) * tok.scaleX;
    ctx.fillStyle = `rgba(243, 241, 234, ${0.14 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(px, floorPxY + 2, (estWidth * 0.52) * shadowScale, 3.2 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Subtle vertical mirror reflection below floor line (Animation vs. Math signature look)
    if (heightAboveFloor < 36) {
      ctx.save();
      const reflectY = floorPxY + (floorPxY - py) + 6;
      ctx.translate(px, reflectY);
      ctx.scale(tok.scaleX, -tok.scaleY * 0.55);
      ctx.rotate(-tok.rotationRad);
      ctx.globalAlpha = tok.opacity * 0.14 * shadowScale;
      ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.fillStyle = tok.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tok.text, 0, 0);
      ctx.restore();
    }

    // 3. Main physical token body with squash-and-stretch & rotation
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tok.rotationRad);
    ctx.scale(tok.scaleX, tok.scaleY);

    if (tok.isHeld || tok.isHighlighted) {
      ctx.shadowColor = tok.isHeld ? '#fb923c' : tok.color;
      ctx.shadowBlur = tok.isHeld ? 18 : 11;
    }

    ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.fillStyle = tok.isHeld ? '#fde68a' : tok.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tok.text, 0, 0);
    ctx.restore();

    // 4. Radial impact sparks when a swung/kicked/split token hits
    if (tok.impactIntensity > 0.05) {
      const sparkCount = 6;
      const radius = 14 + (1 - tok.impactIntensity) * 22;
      ctx.strokeStyle = `rgba(253, 230, 138, ${tok.impactIntensity * 0.85})`;
      ctx.lineWidth = 1.6;
      for (let s = 0; s < sparkCount; s++) {
        const ang = (s / sparkCount) * Math.PI * 2 + timeSec * 2;
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(ang) * (radius * 0.55), py + Math.sin(ang) * (radius * 0.55));
        ctx.lineTo(px + Math.cos(ang) * radius, py + Math.sin(ang) * radius);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
