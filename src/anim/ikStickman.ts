import type { SafeViewport } from './camera.js';
import type { ActorPhysicsAnchor } from './tokenPhysics.js';
import { clamp01 } from './easing.js';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TwoBoneIkSolution {
  root: Vec2;
  joint: Vec2;
  endEffector: Vec2;
  wasClamped: boolean;
}

export interface IkStickmanPose {
  scale: number;
  facing: 1 | -1;
  floorPxY: number;
  shadowX: number;
  shadowScale: number;
  headCenter: Vec2;
  headRadius: number;
  neck: Vec2;
  hip: Vec2;
  leftShoulder: Vec2;
  leftElbow: Vec2;
  leftHand: Vec2;
  rightShoulder: Vec2;
  rightElbow: Vec2;
  rightHand: Vec2;
  leftHip: Vec2;
  leftKnee: Vec2;
  leftFoot: Vec2;
  rightHip: Vec2;
  rightKnee: Vec2;
  rightFoot: Vec2;
  action: ActorPhysicsAnchor['action'];
  actionProgress: number;
  strikePoint: Vec2 | null;
}

/**
 * Analytical 2-Bone Inverse Kinematics solver using the Law of Cosines.
 * Guarantees exact bone lengths `lenA` and `lenB` across all reachable targets,
 * clamps gracefully when targets are out of reach (zero NaN/div-by-zero), and
 * controls elbow/knee bend orientation via `bendDir` (+1 or -1).
 */
export function solveTwoBoneIk(
  root: Vec2,
  target: Vec2,
  lenA: number,
  lenB: number,
  bendDir: 1 | -1 = 1,
): TwoBoneIkSolution {
  const l1 = Math.max(1, lenA);
  const l2 = Math.max(1, lenB);
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);

  const minReach = Math.abs(l1 - l2) + 0.5;
  const maxReach = l1 + l2 - 0.5;
  const clampedDist = Math.max(minReach, Math.min(maxReach, rawDist));
  const wasClamped = Math.abs(clampedDist - rawDist) > 0.75;

  const baseAngle = rawDist > 1e-4 ? Math.atan2(dy, dx) : 0;
  const cosAlpha = Math.max(
    -1,
    Math.min(1, (l1 * l1 + clampedDist * clampedDist - l2 * l2) / (2 * l1 * clampedDist)),
  );
  const alpha = Math.acos(cosAlpha);
  const jointAngle = baseAngle + bendDir * alpha;

  const joint: Vec2 = {
    x: root.x + Math.cos(jointAngle) * l1,
    y: root.y + Math.sin(jointAngle) * l1,
  };

  const endEffector: Vec2 = wasClamped
    ? {
        x: root.x + Math.cos(baseAngle) * clampedDist,
        y: root.y + Math.sin(baseAngle) * clampedDist,
      }
    : { x: target.x, y: target.y };

  return { root, joint, endEffector, wasClamped };
}

/**
 * Computes the complete articulated 2-bone IK skeleton pose for the Ultra Mode
 * stickman actor from the deterministic `ActorPhysicsAnchor`.
 */
export function computeIkStickmanPose(
  actor: ActorPhysicsAnchor,
  vp: SafeViewport,
  floorYNorm = 0.82,
  canvasHeight = 320,
  timeSec = 0,
  facingHint?: 1 | -1,
): IkStickmanPose {
  const scale = Math.min(1.22, Math.max(0.75, vp.width / 520));
  const floorPxY = floorYNorm * canvasHeight;

  const actorScreenX = vp.x + actor.x * vp.width;
  const actorScreenY = vp.y + actor.y * vp.height;
  const handTargetX = vp.x + actor.handX * vp.width;
  const handTargetY = vp.y + actor.handY * vp.height;
  const destScreenX = vp.x + actor.targetX * vp.width;

  const deltaX =
    actor.action === 'walk'
      ? destScreenX - actorScreenX
      : handTargetX - actorScreenX;
  const facing: 1 | -1 =
    facingHint ?? (Math.abs(deltaX) > 2 ? (deltaX >= 0 ? 1 : -1) : 1);

  // Limb segment lengths (scaled cleanly to viewport)
  const torsoLen = 24 * scale;
  const upperArmLen = 14 * scale;
  const forearmLen = 14 * scale;
  const thighLen = 15 * scale;
  const shinLen = 15 * scale;
  const headRadius = 9.5 * scale;

  // Height above floor (positive when jumping / celebrating)
  const liftAboveFloor = Math.max(0, floorPxY - actorScreenY);
  const p = clamp01(actor.progress);

  // Torso crouch & lean by physical action
  let crouch = 0;
  let torsoLeanRad = 0.04 * facing;
  let verticalBob = Math.sin(timeSec * 3.4) * 1.8 * scale;

  if (actor.action === 'walk') {
    verticalBob = -Math.abs(Math.sin(timeSec * 12)) * 3.5 * scale;
    torsoLeanRad = 0.16 * facing;
  } else if (actor.action === 'push') {
    crouch = 6.5 * scale;
    torsoLeanRad = 0.34 * facing;
    verticalBob = Math.sin(timeSec * 14) * 1.2 * scale;
  } else if (actor.action === 'grab') {
    crouch = 2.5 * scale;
    torsoLeanRad = 0.14 * facing;
  } else if (actor.action === 'swing') {
    crouch = 4 * scale;
    torsoLeanRad = Math.sin(p * Math.PI) * 0.28 * facing;
  } else if (actor.action === 'kick') {
    crouch = 2 * scale;
    torsoLeanRad = -0.32 * facing; // lean back to counterbalance high kick
  } else if (actor.action === 'split') {
    crouch = p > 0.45 ? 7 * scale : 0;
    torsoLeanRad = (p > 0.45 ? 0.28 : -0.14) * facing;
  } else if (actor.action === 'celebrate') {
    verticalBob = 0;
    torsoLeanRad = Math.sin(timeSec * 10) * 0.08;
  }

  const standingHipHeight = (thighLen + shinLen) * 0.94;
  const hip: Vec2 = {
    x: actorScreenX,
    y: floorPxY - liftAboveFloor - standingHipHeight + crouch + verticalBob,
  };

  const neck: Vec2 = {
    x: hip.x + Math.sin(torsoLeanRad) * torsoLen,
    y: hip.y - Math.cos(torsoLeanRad) * torsoLen,
  };

  const headCenter: Vec2 = {
    x: neck.x + Math.sin(torsoLeanRad * 1.15) * (headRadius + 2 * scale),
    y: neck.y - Math.cos(torsoLeanRad * 1.15) * (headRadius + 2 * scale),
  };

  const shoulderOffset = 2.5 * scale * facing;
  const leftShoulder: Vec2 = { x: neck.x - shoulderOffset, y: neck.y + 3 * scale };
  const rightShoulder: Vec2 = { x: neck.x + shoulderOffset, y: neck.y + 3 * scale };

  const hipOffset = 2.2 * scale * facing;
  const leftHip: Vec2 = { x: hip.x - hipOffset, y: hip.y };
  const rightHip: Vec2 = { x: hip.x + hipOffset, y: hip.y };

  // --- 1. Solve Leg Targets + 2-Bone IK ---
  let leftFootTarget: Vec2;
  let rightFootTarget: Vec2;

  if (actor.action === 'walk') {
    const cycle = timeSec * 12;
    const strideX = 11 * scale;
    const stepLift = 8 * scale;
    const phaseL = Math.sin(cycle);
    const phaseR = Math.sin(cycle + Math.PI);

    leftFootTarget = {
      x: hip.x + phaseL * strideX * facing,
      y: floorPxY - Math.max(0, Math.cos(cycle)) * stepLift,
    };
    rightFootTarget = {
      x: hip.x + phaseR * strideX * facing,
      y: floorPxY - Math.max(0, Math.cos(cycle + Math.PI)) * stepLift,
    };
  } else if (actor.action === 'kick') {
    // Support leg stays planted on floor; front leg whips up to strike the token!
    const kickExtend = Math.sin(p * Math.PI);
    leftFootTarget = {
      x: hip.x - 7 * scale * facing,
      y: floorPxY,
    };
    rightFootTarget = {
      x: hip.x + (9 * scale + kickExtend * (handTargetX - hip.x - 6 * scale)) * (facing === 1 ? 1 : -1) * facing,
      y: floorPxY - kickExtend * Math.max(12 * scale, floorPxY - handTargetY),
    };
    if (facing === -1) {
      rightFootTarget.x = hip.x - 9 * scale + kickExtend * (handTargetX - (hip.x - 9 * scale));
    } else {
      rightFootTarget.x = hip.x + 9 * scale + kickExtend * (handTargetX - (hip.x + 9 * scale));
    }
  } else if (actor.action === 'celebrate' && liftAboveFloor > 2) {
    // Mid-air celebratory knee tuck
    leftFootTarget = { x: hip.x - 8 * scale, y: hip.y + 20 * scale };
    rightFootTarget = { x: hip.x + 8 * scale, y: hip.y + 18 * scale };
  } else {
    // Grounded athletic stance
    const stanceSpread = actor.action === 'push' ? 11 * scale : 8 * scale;
    leftFootTarget = { x: hip.x - stanceSpread * facing, y: floorPxY };
    rightFootTarget = { x: hip.x + stanceSpread * facing, y: floorPxY };
  }

  // Knees bend forward in facing direction (`bendDir = facing`)
  const leftLegIk = solveTwoBoneIk(leftHip, leftFootTarget, thighLen, shinLen, facing);
  const rightLegIk = solveTwoBoneIk(rightHip, rightFootTarget, thighLen, shinLen, facing);

  // --- 2. Solve Arm Targets + 2-Bone IK ---
  let leftHandTarget: Vec2;
  let rightHandTarget: Vec2;
  let strikePoint: Vec2 | null = null;

  if (actor.action === 'grab' || actor.action === 'swing' || actor.action === 'push') {
    // Both hands physically lock onto the target token coordinates!
    const gripOffset = actor.action === 'push' ? 3 * scale * facing : 2 * scale * facing;
    leftHandTarget = { x: handTargetX - gripOffset, y: handTargetY - 2 * scale };
    rightHandTarget = { x: handTargetX + gripOffset, y: handTargetY + 2 * scale };
    if (actor.action === 'swing' && p > 0.78) {
      strikePoint = { x: handTargetX, y: handTargetY };
    }
  } else if (actor.action === 'split') {
    // Raise chopping hand high, then cleave straight down onto the token
    const chopDown = p < 0.4 ? 0 : Math.min(1, (p - 0.4) / 0.35);
    const windupY = neck.y - 22 * scale;
    rightHandTarget = {
      x: handTargetX,
      y: windupY + (handTargetY - windupY) * chopDown,
    };
    leftHandTarget = {
      x: leftShoulder.x - 9 * scale * facing,
      y: leftShoulder.y + 12 * scale,
    };
    if (p >= 0.45 && p <= 0.85) {
      strikePoint = { x: handTargetX, y: handTargetY };
    }
  } else if (actor.action === 'kick') {
    // Counterbalance arms during high kick
    leftHandTarget = { x: leftShoulder.x - 14 * scale * facing, y: leftShoulder.y - 4 * scale };
    rightHandTarget = { x: rightShoulder.x + 10 * scale * facing, y: rightShoulder.y - 8 * scale };
    if (p > 0.25 && p < 0.75) {
      strikePoint = { x: rightLegIk.endEffector.x, y: rightLegIk.endEffector.y };
    }
  } else if (actor.action === 'celebrate') {
    const wave = Math.sin(timeSec * 13) * 4 * scale;
    leftHandTarget = { x: neck.x - 16 * scale, y: headCenter.y - 16 * scale + wave };
    rightHandTarget = { x: neck.x + 16 * scale, y: headCenter.y - 16 * scale - wave };
  } else if (actor.action === 'walk') {
    const swing = Math.sin(timeSec * 12) * 11 * scale;
    leftHandTarget = { x: leftShoulder.x - swing * facing, y: hip.y + 2 * scale };
    rightHandTarget = { x: rightShoulder.x + swing * facing, y: hip.y + 2 * scale };
  } else {
    const idleSway = Math.sin(timeSec * 3.1) * 2.2 * scale;
    leftHandTarget = { x: leftShoulder.x - 6 * scale * facing + idleSway, y: hip.y + 4 * scale };
    rightHandTarget = { x: rightShoulder.x + 7 * scale * facing - idleSway, y: hip.y + 4 * scale };
  }

  // Elbows bend backward/downward opposite to facing (`bendDir = -facing`)
  const elbowBend: 1 | -1 = facing === 1 ? -1 : 1;
  const leftArmIk = solveTwoBoneIk(leftShoulder, leftHandTarget, upperArmLen, forearmLen, elbowBend);
  const rightArmIk = solveTwoBoneIk(rightShoulder, rightHandTarget, upperArmLen, forearmLen, elbowBend);

  const shadowScale = Math.max(0.35, 1 - liftAboveFloor / 110);

  return {
    scale,
    facing,
    floorPxY,
    shadowX: hip.x,
    shadowScale,
    headCenter,
    headRadius,
    neck,
    hip,
    leftShoulder,
    leftElbow: leftArmIk.joint,
    leftHand: leftArmIk.endEffector,
    rightShoulder,
    rightElbow: rightArmIk.joint,
    rightHand: rightArmIk.endEffector,
    leftHip,
    leftKnee: leftLegIk.joint,
    leftFoot: leftLegIk.endEffector,
    rightHip,
    rightKnee: rightLegIk.joint,
    rightFoot: rightLegIk.endEffector,
    action: actor.action,
    actionProgress: p,
    strikePoint,
  };
}

function drawSkeletonLimbs(
  ctx: CanvasRenderingContext2D,
  pose: IkStickmanPose,
  color: string,
  lineWidth: number,
  fillHead: boolean,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Torso
  ctx.beginPath();
  ctx.moveTo(pose.neck.x, pose.neck.y);
  ctx.lineTo(pose.hip.x, pose.hip.y);
  ctx.stroke();

  // Left & Right 2-Bone Arms
  ctx.beginPath();
  ctx.moveTo(pose.leftShoulder.x, pose.leftShoulder.y);
  ctx.lineTo(pose.leftElbow.x, pose.leftElbow.y);
  ctx.lineTo(pose.leftHand.x, pose.leftHand.y);

  ctx.moveTo(pose.rightShoulder.x, pose.rightShoulder.y);
  ctx.lineTo(pose.rightElbow.x, pose.rightElbow.y);
  ctx.lineTo(pose.rightHand.x, pose.rightHand.y);
  ctx.stroke();

  // Left & Right 2-Bone Legs
  ctx.beginPath();
  ctx.moveTo(pose.leftHip.x, pose.leftHip.y);
  ctx.lineTo(pose.leftKnee.x, pose.leftKnee.y);
  ctx.lineTo(pose.leftFoot.x, pose.leftFoot.y);

  ctx.moveTo(pose.rightHip.x, pose.rightHip.y);
  ctx.lineTo(pose.rightKnee.x, pose.rightKnee.y);
  ctx.lineTo(pose.rightFoot.x, pose.rightFoot.y);
  ctx.stroke();

  // Head
  ctx.beginPath();
  ctx.arc(pose.headCenter.x, pose.headCenter.y, pose.headRadius, 0, Math.PI * 2);
  if (fillHead) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.stroke();
}

/**
 * Renders the Ultra Mode 2-Bone IK Stickman Actor (`@AlanBecker` Animation vs. Math style)
 * with floor shadow, subtle mirror reflection, solid orange silhouette, and impact slash trails.
 */
export function renderIkStickman(
  ctx: CanvasRenderingContext2D,
  pose: IkStickmanPose,
  accentColor = '#fb923c',
): void {
  const limbW = Math.max(2.6, 3.1 * pose.scale);

  ctx.save();

  // 1. Floor contact shadow
  ctx.fillStyle = `rgba(251, 146, 60, ${0.22 * pose.shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(
    pose.shadowX,
    pose.floorPxY + 2,
    15 * pose.scale * pose.shadowScale,
    3.5 * pose.scale * pose.shadowScale,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // 2. Subtle mirror reflection beneath the floor horizon
  ctx.save();
  ctx.translate(0, pose.floorPxY * 2 + 4);
  ctx.scale(1, -0.52);
  ctx.globalAlpha = 0.13 * pose.shadowScale;
  drawSkeletonLimbs(ctx, pose, accentColor, limbW, true);
  ctx.restore();

  // 3. Action motion trail / cleave slash
  if (pose.strikePoint) {
    ctx.save();
    ctx.strokeStyle = 'rgba(253, 230, 138, 0.8)';
    ctx.lineWidth = 2.2 * pose.scale;
    if (pose.action === 'split') {
      ctx.beginPath();
      ctx.moveTo(pose.strikePoint.x, pose.strikePoint.y - 24 * pose.scale);
      ctx.lineTo(pose.strikePoint.x, pose.strikePoint.y + 18 * pose.scale);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(pose.strikePoint.x, pose.strikePoint.y, 14 * pose.scale, -0.4 * Math.PI, 0.6 * Math.PI);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Primary glowing orange stickman figure
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 10;
  drawSkeletonLimbs(ctx, pose, accentColor, limbW, true);
  ctx.shadowBlur = 0;

  // 5. Crisp hand grip nodes when holding a token
  if (pose.action === 'grab' || pose.action === 'swing' || pose.action === 'push') {
    ctx.fillStyle = '#fde68a';
    for (const h of [pose.leftHand, pose.rightHand]) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, 2.5 * pose.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}
