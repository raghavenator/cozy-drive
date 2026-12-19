import { describe, expect, it } from 'vitest';
import { clamp, wrapAngle } from '../src/core/math';
import { environments } from '../src/environments';
import { vehicles } from '../src/vehicle';
import { DriveInput } from '../src/vehicle/DriveInput';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { Terrain } from '../src/world/Terrain';

const RANDOM_SEEDS = [1, 12, 99, 4242, 777777];
const DT = 1 / 120;

/** Which way the trail points at evenly spaced spots, ignoring how long or wide it is. */
function headings(t: Terrain): number[] {
  const step = t.env.trail.length / 60;
  const turns = Array.from({ length: 60 }, (_, i) => t.route.xAt((i + 1) * step) - t.route.xAt(i * step));
  const size = Math.hypot(...turns);
  return turns.map((v) => v / size);
}

it('gives every place a trail of its own', () => {
  const trails = environments.map((env) => headings(new Terrain(env, env.trail.seed)));
  for (let a = 0; a < trails.length; a++) {
    for (let b = 0; b < a; b++) {
      // 1 = the same bends in the same order, 0 = nothing in common.
      const likeness = trails[a].reduce((sum, v, i) => sum + v * trails[b][i], 0);
      expect(likeness, `${environments[a].id} and ${environments[b].id}`).toBeLessThan(0.3);
    }
  }
});

describe.each(environments)('$id', (env) => {
  const SEEDS = [env.trail.seed, ...RANDOM_SEEDS];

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
    // The climb is steep on purpose, but any car should manage it.
    expect(steepest).toBeLessThan(env.trail.climb ? 0.8 : 0.35);
  });

  it.each(SEEDS)('seed %i: the land has no cliffs or steps', (seed) => {
    const t = new Terrain(env, seed);
    let steepest = 0;
    for (let z = -200; z < env.trail.length + 200; z += 7) {
      for (let x = -300; x <= 300; x += 11) {
        // Sea cliffs are steep on purpose, and fenced off.
        if (t.coastDistance(x, z) > -2) continue;
        steepest = Math.max(steepest, Math.abs(t.heightAt(x + 0.5, z) - t.heightAt(x, z)) / 0.5);
      }
    }
    expect(steepest).toBeLessThan(0.95);
  });

  it.runIf(env.terrain.coast).each(SEEDS)('seed %i: the cliff edge turns cars back', (seed) => {
    const t = new Terrain(env, seed);
    const { side } = env.terrain.coast!;
    for (const config of vehicles) {
      for (const z of [40, 420, 900, 1400]) {
        const car = new VehiclePhysics(config, t.ground);
        const input = new DriveInput();
        car.placeAt(t.route.xAt(z), z, (side * Math.PI) / 2);
        let furthest = -Infinity;
        for (let i = 0; i < 12 / DT; i++) {
          input.update({ pedal: 1, steer: 0, handbrake: 0 }, car.forwardSpeed, DT);
          car.step(DT, input);
          const edge = t.edgeSolid(car.position.x, car.position.z);
          if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
          furthest = Math.max(furthest, t.coastDistance(car.position.x, car.position.z));
          expect(t.heightAt(car.position.x, car.position.z)).toBeGreaterThan(t.seaLevel! + 3);
        }
        expect(furthest).toBeGreaterThan(-12);
        expect(furthest).toBeLessThan(0);
      }
    }
  });

  it.runIf(env.trail.climb).each(SEEDS)('seed %i: no car is ever stranded on the climb', (seed) => {
    const t = new Terrain(env, seed);
    for (const config of vehicles) {
      for (let start = 70; start < env.trail.length - 70; start += 23) {
        const car = new VehiclePhysics(config, t.ground);
        const input = new DriveInput();
        const line = (z: number) => t.route.xAt(z) + t.climb!.lineAt(z);
        car.placeAt(line(start), start, Math.atan2(line(start + 3) - line(start), 3));
        for (let i = 0; i < 12 / DT && car.position.z - start < 9; i++) {
          const z = car.position.z + 8;
          const error = wrapAngle(Math.atan2(line(z) - car.position.x, z - car.position.z) - Math.atan2(car.forward.x, car.forward.z));
          input.update({ pedal: car.forwardSpeed < 7 ? 1 : 0, steer: clamp(-error * 3, -1, 1), handbrake: 0 }, car.forwardSpeed, DT);
          car.step(DT, input);
          for (const b of t.climb!.boulders) car.pushFrom(b.x, b.z, b.radius);
        }
        expect(car.position.z - start, `${config.id} from ${start}`).toBeGreaterThan(8);
      }
    }
  }, 30000);

  it.each(SEEDS)('seed %i: every car can follow the trail from A to B', (seed) => {
    const t = new Terrain(env, seed);
    for (const config of vehicles) {
      const car = new VehiclePhysics(config, t.ground);
      const input = new DriveInput();
      let time = 0;
      let minUp = 1;
      let left = Infinity;
      while (time < (t.climb ? 420 : 300) && left > 16) {
        // A simple driver: look ahead on the trail and steer for it.
        const z = car.position.z + 12 + car.forwardSpeed * 0.6;
        const want = Math.atan2(t.route.xAt(z) + (t.climb?.lineAt(z) ?? 0) - car.position.x, z - car.position.z);
        const error = wrapAngle(want - Math.atan2(car.forward.x, car.forward.z));
        // Ease off for bends, as a person would.
        const cruise = t.climb ? 11 : 22;
        const pedal = car.forwardSpeed < cruise - cruise * 1.1 * Math.min(Math.abs(error), 0.5) ? 1 : 0;
        input.update({ pedal, steer: clamp(-error * 3, -1, 1), handbrake: 0 }, car.forwardSpeed, DT);
        car.step(DT, input);
        for (const b of t.climb?.boulders ?? []) car.pushFrom(b.x, b.z, b.radius);
        time += DT;
        minUp = Math.min(minUp, car.up.y);
        left = Math.hypot(t.goal.x - car.position.x, t.goal.z - car.position.z);
      }
      expect(left).toBeLessThanOrEqual(16);
      // Ledges on a steep pitch tip the car further than a smooth trail does.
      expect(minUp).toBeGreaterThan(env.trail.climb ? 0.6 : 0.75);
    }
  });
});
