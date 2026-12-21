import { describe, expect, it } from 'vitest';
import { environments } from '../src/environments';
import { bump } from '../src/race/bump';
import { Race, raceCar, type Racer } from '../src/race/Race';
import { vehicles } from '../src/vehicle';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { Terrain } from '../src/world/Terrain';

const DT = 1 / 120;

describe.each(environments.map((env) => [env.id, env] as const))('race in %s', (_, env) => {
  const terrain = new Terrain(env, env.trail.seed);

  /** Runs a race where a careful driver slows for bends and a wild one never does. */
  function run(careful: number, wild: number) {
    const slides = new Map<Racer, number>();
    const cars = [careful, wild].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground));
    const race = new Race([cars[0], cars[1]], (racer) => slides.set(racer, (slides.get(racer) ?? 0) + 1));
    race.start(terrain);
    for (const { pilot } of race.racers) pilot.setSpeed('fast');
    const [first] = race.racers;
    let slowed = false;
    while (race.finished.length < 2 && race.clock < 300) {
      race.step(DT, terrain, (car) => {
        for (const b of terrain.climb?.boulders ?? []) car.pushFrom(b.x, b.z, b.radius);
        const edge = terrain.edgeSolid(car.position.x, car.position.z);
        if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
      });
      const { z } = first.car.position;
      const away = first.pilot.danger(first.car, terrain);
      if (!slowed && away !== null && away < 3) {
        first.pilot.setSpeed('slower');
        slowed = true;
      } else if (slowed && !race.bends.some((b) => z > b.from - 70 && z < b.to)) {
        first.pilot.setSpeed('fast');
        slowed = false;
      }
    }
    return { race, slides: race.racers.map((r) => slides.get(r) ?? 0) };
  }

  it.each([[0, 1], [1, 2], [2, 0]])('car %i slows for bends and car %i does not', (careful, wild) => {
    const { race, slides } = run(careful, wild);
    expect(race.bends.length).toBeGreaterThanOrEqual(4);
    expect(race.finished.length).toBe(2);
    expect(slides[0]).toBe(0);
    expect(slides[1]).toBeGreaterThan(1);
    // Boulder jams can decide the climb, but everywhere else good driving wins.
    if (!terrain.climb) expect(race.finished[0]).toBe(race.racers[0]);
  });
});

it('keeps two cars from driving through each other', () => {
  const terrain = new Terrain(environments[5], environments[5].trail.seed);
  const [a, b] = vehicles.map((v) => new VehiclePhysics(raceCar(v), terrain.ground));
  a.placeAt(0, 30, 0);
  b.placeAt(0, 38, 0);
  const go = { pedal: 1, steer: 0, handbrake: 0 };
  const wait = { pedal: 0, steer: 0, handbrake: 0 };
  let closest = Infinity;
  for (let t = 0; t < 4; t += DT) {
    a.step(DT, go);
    b.step(DT, wait);
    bump(a, b);
    closest = Math.min(closest, a.position.distanceTo(b.position));
  }
  // It shoves the parked car along instead of passing through or stopping dead.
  expect(closest).toBeGreaterThan(2.5);
  expect(b.position.z).toBeGreaterThan(42);
});
