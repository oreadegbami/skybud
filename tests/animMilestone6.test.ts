import { describe, it, expect } from 'vitest';
import {
  AnimationTimelineClock,
  buildTimelineSpec,
  computeIkStickmanPose,
  computeStageSafeViewport,
  evaluateTimelineAt,
  solveTwoBoneIk,
  tokenizeExpression,
} from '../src/anim';

describe('Animation Engine Milestone 6 — Ultra Mode 2-Bone IK Stickman Actor', () => {
  it('solves 2-bone IK with exact bone lengths across reachable targets and clamps gracefully when out of reach', () => {
    const root = { x: 100, y: 120 };
    const target = { x: 118, y: 132 };
    const lenA = 16;
    const lenB = 16;

    const solPos = solveTwoBoneIk(root, target, lenA, lenB, 1);
    expect(solPos.wasClamped).toBe(false);
    expect(Math.hypot(solPos.joint.x - root.x, solPos.joint.y - root.y)).toBeCloseTo(lenA, 4);
    expect(Math.hypot(solPos.endEffector.x - solPos.joint.x, solPos.endEffector.y - solPos.joint.y)).toBeCloseTo(lenB, 4);
    expect(solPos.endEffector.x).toBeCloseTo(target.x, 4);
    expect(solPos.endEffector.y).toBeCloseTo(target.y, 4);

    // Opposite bendDir flips the elbow/knee onto the opposite side of the root->target axis
    const solNeg = solveTwoBoneIk(root, target, lenA, lenB, -1);
    expect(solNeg.joint.x).not.toBeCloseTo(solPos.joint.x, 1);

    // Out-of-reach target clamps smoothly to maxReach without NaN
    const farSol = solveTwoBoneIk(root, { x: 400, y: 120 }, lenA, lenB, 1);
    expect(farSol.wasClamped).toBe(true);
    expect(Number.isFinite(farSol.joint.x)).toBe(true);
    expect(Math.hypot(farSol.endEffector.x - root.x, farSol.endEffector.y - root.y)).toBeCloseTo(lenA + lenB - 0.5, 3);
  });

  it('locks both IK hands onto the held token during grab/swing and elevates feet during celebrate', () => {
    const vp = computeStageSafeViewport(480, 300, true);
    const tokens = tokenizeExpression('1 + 1 = 2', { floorY: 0.82, idPrefix: 'm' });
    const plusTok = tokens[1];

    const spec = buildTimelineSpec({
      mode: 'ultra',
      title: 'IK Stickman Grab & Celebrate',
      floorY: 0.82,
      initialTokens: tokens,
      beats: [
        {
          durationMs: 1000,
          action: {
            type: 'token_physics',
            actorAction: 'grab',
            targetTokenId: plusTok.id,
            toX: 0.35,
            toY: plusTok.y,
          },
        },
        {
          durationMs: 1000,
          action: {
            type: 'token_physics',
            actorAction: 'celebrate',
          },
        },
      ],
    });

    const clock = new AnimationTimelineClock(spec, true);

    // During grab (500ms), both leftHand and rightHand lock closely around the held token screen coordinates
    const grabFrame = clock.tick(500).frame;
    const grabPose = computeIkStickmanPose(grabFrame.actorAnchor!, vp, 0.82, 300, 0.5);
    const heldTok = grabFrame.tokens.find((t) => t.id === plusTok.id)!;
    const tokScreenX = vp.x + heldTok.x * vp.width;
    const tokScreenY = vp.y + heldTok.y * vp.height;

    expect(Math.hypot(grabPose.leftHand.x - tokScreenX, grabPose.leftHand.y - tokScreenY)).toBeLessThan(12);
    expect(Math.hypot(grabPose.rightHand.x - tokScreenX, grabPose.rightHand.y - tokScreenY)).toBeLessThan(12);

    // During celebrate peak (1166ms -> sin(0.166 * 3 * PI) = 1.0), stickman jumps above the floor
    const celebFrame = evaluateTimelineAt(spec, 1166);
    const celebPose = computeIkStickmanPose(celebFrame.actorAnchor!, vp, 0.82, 300, 1.166);
    expect(celebPose.leftFoot.y).toBeLessThan(celebPose.floorPxY - 4);
    expect(celebPose.rightFoot.y).toBeLessThan(celebPose.floorPxY - 4);
  });
});
