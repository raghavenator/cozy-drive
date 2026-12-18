import { describe, expect, it } from 'vitest';
import { clamp, wrapAngle } from '../src/core/math';
import { environments } from '../src/environments';
import { vehicles } from '../src/vehicle';
import { DriveInput } from '../src/vehicle/DriveInput';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { Terrain } from '../src/world/Terrain';

const SEEDS = [1, 12, 99, 4242, 777777];
const DT = 1 / 120;

describe.each(environments)('$id', (env) => {
  it('is the same land for the same seed', () => {
    const a = new Terrain(env, 5);
    const b = new Terrain(env, 5);
    const c = new Terrain(env, 6);
    expect(a.heightAt(321, 654)).toBe(b.heightAt(321, 654));
    expect(a.heightAt(321, 654)).not.toBe(c.heightAt(321, 654));
  });

  it.each(SEEDS)('seed %i: the trail joins A to B with gentle slopes', (seed) => {
    const t = new Terrain(env, seed);
    expect(t.route.xAt(0)).toBeCloseTo(0, 3);
    expect(t.route.xAt(env.trail.length)).toBeCloseTo(t.goal.x, 3);
    let steepest = 0;
    for (let z = 0; z < env.trail.length; z += 4) {
      const rise = t.heightAt(t.route.xAt(z + 4), z + 4) - t.heightAt(t.route.xAt(z), z);
      steepest = Math.max(steepest, Math.abs(rise) / 4);
    }
    expect(steepest).toBeLessThan(0.35);
  });

  it.each(SEEDS)('seed %i: the land has no cliffs or steps', (seed) => {
    const t = new Terrain(env, seed);
    let steepest = 0;
    for (let z = -200; z < env.trail.length + 200; z += 7) {
      for (let x = -300; x <= 300; x += 11) {
        steepest = Math.max(steepest, Math.abs(t.heightAt(x + 0.5, z) - t.heightAt(x, z)) / 0.5);
      }
    }
    expect(steepest).toBeLessThan(0.95);
  });

  it.each(SEEDS)('seed %i: every car can follow the trail from A to B', (seed) => {
    const t = new Terrain(env, seed);
    for (const config of vehicles) {
      const car = new VehiclePhysics(config, t.ground);
      const input = new DriveInput();
      let time = 0;
      let minUp = 1;
      let left = Infinity;
      while (time < 300 && left > 16) {
        // A simple driver: look ahead on the trail and steer for it.
        const z = car.position.z + 12 + car.forwardSpeed * 0.6;
        const want = Math.atan2(t.route.xAt(z) - car.position.x, z - car.position.z);
        const error = wrapAngle(want - Math.atan2(car.forward.x, car.forward.z));
        // Ease off for bends, as a person would.
        const pedal = car.forwardSpeed < 22 - 24 * Math.min(Math.abs(error), 0.5) ? 1 : 0;
        input.update({ pedal, steer: clamp(-error * 3, -1, 1), handbrake: 0 }, car.forwardSpeed, DT);
        car.step(DT, input);
        time += DT;
        minUp = Math.min(minUp, car.up.y);
        left = Math.hypot(t.goal.x - car.position.x, t.goal.z - car.position.z);
      }
      expect(left).toBeLessThanOrEqual(16);
      expect(minUp).toBeGreaterThan(0.75);
    }
  });
});
