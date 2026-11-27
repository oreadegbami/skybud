import * as Matter from 'matter-js';

/**
 * Toybox vehicle physics on matter-js (Canvas 2D renders it; no Pixi).
 * World units are canvas pixels. A chassis box rides on two circular wheels joined by
 * soft axle springs, over a ground strip with a small ramp. Gas / Reverse spin the wheels.
 */
export interface VehicleState {
  x: number;
  y: number;
  angle: number;
  wheels: Array<{ x: number; y: number; angle: number; r: number }>;
  speed: number;
}

export interface VehicleWorld {
  engine: Matter.Engine;
  chassis: Matter.Body;
  wheels: Matter.Body[];
  width: number;
  height: number;
  chassisW: number;
  chassisH: number;
  anchors: Array<{ x: number; y: number }>;
}

export interface VehicleOptions {
  /** Wheel axle points in px relative to the chassis centre; defaults to two wheels under the box. */
  wheelAnchors?: Array<{ x: number; y: number }>;
  chassisW?: number;
  chassisH?: number;
  wheelR?: number;
  withRamp?: boolean;
}

const { Engine, Bodies, Body, Composite, Constraint } = Matter;

export function createVehicleWorld(width = 480, height = 320, opts: VehicleOptions = {}): VehicleWorld {
  const engine = Engine.create({ gravity: { x: 0, y: 1, scale: 0.001 } });
  const chassisW = opts.chassisW ?? 150;
  const chassisH = opts.chassisH ?? 44;
  const wheelR = opts.wheelR ?? 17;
  const groundY = height - 22;

  const ground = Bodies.rectangle(width / 2, groundY + 20, width * 3, 40, { isStatic: true, friction: 1 });
  const leftWall = Bodies.rectangle(-20, height / 2, 40, height * 2, { isStatic: true });
  const rightWall = Bodies.rectangle(width + 20, height / 2, 40, height * 2, { isStatic: true });
  const statics: Matter.Body[] = [ground, leftWall, rightWall];
  if (opts.withRamp !== false) {
    // Gentle wedge on the right third so Gas launches a little hop
    const ramp = Bodies.fromVertices(
      width * 0.74,
      groundY - 9,
      [[{ x: 0, y: 0 }, { x: 90, y: 0 }, { x: 90, y: -18 }]],
      { isStatic: true, friction: 0.9 },
    );
    statics.push(ramp);
  }

  const startX = width * 0.3;
  const startY = groundY - wheelR * 2 - chassisH - 6;
  const group = Body.nextGroup(true);
  const chassis = Bodies.rectangle(startX, startY, chassisW, chassisH, {
    collisionFilter: { group },
    density: 0.002,
    friction: 0.6,
    chamfer: { radius: 8 },
  });

  const anchors = (
    opts.wheelAnchors && opts.wheelAnchors.length >= 2
      ? opts.wheelAnchors.slice(0, 2)
      : [
          { x: -0.32 * chassisW, y: chassisH / 2 + wheelR * 0.6 },
          { x: 0.32 * chassisW, y: chassisH / 2 + wheelR * 0.6 },
        ]
  ).sort((a, b) => a.x - b.x);
  const wheels = anchors.map((a) =>
    Bodies.circle(startX + a.x, startY + a.y, wheelR, {
      collisionFilter: { group },
      friction: 0.95,
      frictionStatic: 1.2,
      restitution: 0.15,
      density: 0.003,
    }),
  );
  const axles = wheels.map((w, i) =>
    Constraint.create({
      bodyA: chassis,
      pointA: { x: anchors[i].x, y: anchors[i].y },
      bodyB: w,
      stiffness: 0.35,
      damping: 0.12,
      length: 0,
    }),
  );

  Composite.add(engine.world, [...statics, chassis, ...wheels, ...axles]);
  return { engine, chassis, wheels, width, height, chassisW, chassisH, anchors };
}

/** Advance the world. pedal: -1 reverse, 0 coast, 1 gas. dtMs is clamped for stability. */
export function stepVehicle(world: VehicleWorld, pedal: -1 | 0 | 1, dtMs: number): VehicleState {
  const dt = Math.max(1, Math.min(1000 / 30, dtMs));
  const maxSpin = 0.42;
  for (const w of world.wheels) {
    if (pedal !== 0) {
      const target = pedal * maxSpin;
      Body.setAngularVelocity(w, w.angularVelocity + (target - w.angularVelocity) * 0.18);
    } else {
      Body.setAngularVelocity(w, w.angularVelocity * 0.985);
    }
  }
  Engine.update(world.engine, dt);
  // Respawn if it flips off-screen or tumbles out of the world
  const c = world.chassis;
  if (c.position.y > world.height * 2 || c.position.x < -world.width || c.position.x > world.width * 2) {
    resetVehicle(world);
  }
  return readVehicle(world);
}

export function readVehicle(world: VehicleWorld): VehicleState {
  const c = world.chassis;
  return {
    x: c.position.x,
    y: c.position.y,
    angle: c.angle,
    speed: c.velocity.x,
    wheels: world.wheels.map((w) => ({ x: w.position.x, y: w.position.y, angle: w.angle, r: w.circleRadius ?? 17 })),
  };
}

export function resetVehicle(world: VehicleWorld): void {
  const x = world.width * 0.3;
  const y = world.height * 0.4;
  Body.setPosition(world.chassis, { x, y });
  Body.setAngle(world.chassis, 0);
  Body.setVelocity(world.chassis, { x: 0, y: 0 });
  Body.setAngularVelocity(world.chassis, 0);
  world.wheels.forEach((w, i) => {
    Body.setPosition(w, { x: x + world.anchors[i].x, y: y + world.anchors[i].y });
    Body.setVelocity(w, { x: 0, y: 0 });
    Body.setAngularVelocity(w, 0);
  });
}

export function disposeVehicleWorld(world: VehicleWorld): void {
  Composite.clear(world.engine.world, false);
  Engine.clear(world.engine);
}

/** Geometry of a drawn vehicle, in canvas px (image drawn full-frame onto a W x H canvas). */
export interface VehicleGeometry {
  scale: number;
  chassis: { cx: number; cy: number; w: number; h: number };
  wheels: Array<{ cx: number; cy: number; r: number }>;
  sprite: { x: number; y: number; w: number; h: number };
}

type Obj = { role: string; bbox: [number, number, number, number] };

/**
 * Derive physics geometry from a LivingScene's vehicle + wheel objects (normalized bboxes).
 * Chassis = vehicle bbox from its top down to the wheel axle line; wheels = wheel bbox circles.
 * Falls back to a generic box with two wheels. Scales so the vehicle spans at most 45% of W.
 */
export function vehicleGeometryFromObjects(objects: Obj[], W: number, H: number): VehicleGeometry {
  const veh = objects.find((o) => o.role === 'vehicle');
  const wheelObjs = objects.filter((o) => o.role === 'wheel').slice(0, 2);
  const vb = veh ? veh.bbox : ([0.2, 0.35, 0.6, 0.4] as [number, number, number, number]);
  let wheels =
    wheelObjs.length >= 2
      ? wheelObjs.map((w) => ({
          cx: (w.bbox[0] + w.bbox[2] / 2) * W,
          cy: (w.bbox[1] + w.bbox[3] / 2) * H,
          r: Math.max(6, (Math.min(w.bbox[2] * W, w.bbox[3] * H) / 2) * 0.95),
        }))
      : [];
  const vx = vb[0] * W;
  const vy = vb[1] * H;
  const vw = vb[2] * W;
  const vh = vb[3] * H;
  if (wheels.length < 2) {
    const r = Math.max(8, Math.min(vh * 0.22, vw * 0.12));
    wheels = [
      { cx: vx + vw * 0.2, cy: vy + vh - r * 0.4, r },
      { cx: vx + vw * 0.8, cy: vy + vh - r * 0.4, r },
    ];
  }
  const axleY = (wheels[0].cy + wheels[1].cy) / 2;
  const chassisTop = vy;
  const chassisBottom = Math.max(chassisTop + 12, axleY);
  const chassis = { cx: vx + vw / 2, cy: (chassisTop + chassisBottom) / 2, w: vw, h: chassisBottom - chassisTop };
  const minX = Math.min(vx, ...wheels.map((w) => w.cx - w.r));
  const maxX = Math.max(vx + vw, ...wheels.map((w) => w.cx + w.r));
  const minY = Math.min(vy, ...wheels.map((w) => w.cy - w.r));
  const maxY = Math.max(vy + vh, ...wheels.map((w) => w.cy + w.r));
  const sprite = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  const scale = Math.min(1, (0.45 * W) / Math.max(1, sprite.w));
  return { scale, chassis, wheels, sprite };
}
