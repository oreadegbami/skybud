import { describe, it, expect } from 'vitest';
import { createVehicleWorld, stepVehicle, vehicleGeometryFromObjects, disposeVehicleWorld } from '../src/sim/vehiclePhysics';
import { SAMPLE_FIXTURES } from '../src/core/sampleFixtures';

describe('Toybox vehicle physics (matter-js)', () => {
  it('settles on the ground under gravity, drives forward on Gas and back on Reverse', () => {
    const world = createVehicleWorld(480, 320);
    let s = stepVehicle(world, 0, 16);
    for (let i = 0; i < 60; i++) s = stepVehicle(world, 0, 16);
    const restY = s.y;
    expect(restY).toBeLessThan(320);
    expect(Math.abs(s.angle)).toBeLessThan(0.2);
    const x0 = s.x;
    for (let i = 0; i < 45; i++) s = stepVehicle(world, 1, 16);
    expect(s.x).toBeGreaterThan(x0 + 20);
    expect(Math.abs(s.wheels[0].angle)).toBeGreaterThan(1);
    const x1 = s.x;
    for (let i = 0; i < 90; i++) s = stepVehicle(world, -1, 16);
    expect(s.x).toBeLessThan(x1);
    expect(s.y).toBeLessThan(320);
    disposeVehicleWorld(world);
  });

  it('derives chassis + wheel geometry from the sample truck drawing', () => {
    const truck = SAMPLE_FIXTURES.find((f) => f.intent === 'toybox')!;
    const g = vehicleGeometryFromObjects(truck.scene.objects, 480, 320);
    expect(g.wheels).toHaveLength(2);
    expect(g.wheels[0].cx).toBeLessThan(g.wheels[1].cx);
    expect(g.scale).toBeGreaterThan(0);
    expect(g.scale).toBeLessThanOrEqual(1);
    expect(g.sprite.w * g.scale).toBeLessThanOrEqual(480 * 0.45 + 1e-6);
    expect(g.chassis.h).toBeGreaterThan(0);
  });
});
