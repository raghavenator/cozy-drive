import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { CameraRig } from '../src/camera/CameraRig';
import { autopilotConfig } from '../src/config/autopilot';
import { raceConfig } from '../src/config/race';
import { settings } from '../src/core/settings';
import { environments } from '../src/environments';
import { bump } from '../src/race/bump';
import driving from '../src/race/driver.json';
import { AiDriver, WEIGHTS as DRIVING } from '../src/race/DriverBrain';
import { Race, raceCar } from '../src/race/Race';
import rivals from '../src/race/rival.json';
import { decide, ponder, Rival, WEIGHTS } from '../src/race/RivalBrain';
import { Autopilot } from '../src/talk/Autopilot';
import { NOTHING } from '../src/talk/commands';
import { lineup, vehicles } from '../src/vehicle';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { Terrain } from '../src/world/Terrain';

const DT = 1 / 120;

describe.each(environments.map((env) => [env.id, env] as const))('race in %s', (_, env) => {
  const terrain = new Terrain(env, env.trail.seed);
  if (terrain.climb) terrain.climb.cleared = true;

  it.each([[0, 1], [1, 2], [2, 0]])('cars %i and %i both finish flat out, close together', (a, b) => {
    const cars = [a, b].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground));
    const race = new Race([cars[0], cars[1]]);
    race.start(terrain);
    for (const racer of race.racers) {
      const { pilot } = racer;
      race.prepare(racer, { ...NOTHING, speed: 'fast' }, terrain);
      pilot.setSpeed('fast');
      pilot.setSpeed('faster');
    }
    while (race.finished.length < 2 && race.clock < 300) {
      race.step(DT, terrain, (car) => {
        const edge = terrain.edgeSolid(car.position.x, car.position.z);
        if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
      });
    }
    const [first, second] = race.finished;
    expect(race.finished.length).toBe(2);
    expect(second.time! - first.time!).toBeLessThan(terrain.climb ? 8 : 4);
  });
});

describe.each(environments.map((env) => [env.id, env] as const))('racing moves in %s', (_, env) => {
  const terrain = new Terrain(env, env.trail.seed);
  if (terrain.climb) terrain.climb.cleared = true;

  /** Both cars rolling at the same pace, the second one `gap` metres behind. */
  function setUp(gap: number) {
    const cars = [0, 1].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground));
    const race = new Race([cars[0], cars[1]]);
    race.start(terrain);
    race.clock = 0;
    race.racers.forEach(({ car }, i) => {
      const z = 45 - i * gap;
      car.placeAt(terrain.route.xAt(z) + (i ? -1.7 : 1.7), z, Math.atan2(terrain.route.xAt(z + 4) - terrain.route.xAt(z), 4));
    });
    const run = (seconds: number, until = () => false) => {
      let t = 0;
      for (; t < seconds && !until(); t += DT) race.step(DT, terrain, (car) => {
        const edge = terrain.edgeSolid(car.position.x, car.position.z);
        if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
      });
      return t;
    };
    const lead = () => cars[0].position.z - cars[1].position.z;
    return { race, front: race.racers[0], back: race.racers[1], run, lead };
  }

  it('boosts twice, and no more', () => {
    const { race, back, run, lead } = setUp(20);
    run(3);
    const before = lead();
    expect(race.use('boost', back, terrain)).toContain('1 left');
    run(4);
    expect(before - lead()).toBeGreaterThan(5);
    expect(back.car.up.y).toBeGreaterThan(0.8);
    race.use('boost', back, terrain);
    expect(race.use('boost', back, terrain)).toContain('no boosts');
  });

  it('overtakes a car at the same pace, but a block holds it up', () => {
    const free = setUp(15);
    free.run(1);
    expect(free.race.use('overtake', free.front, terrain)).toContain('already in front');
    expect(free.race.use('block', free.back, terrain)).toContain('from in front');
    free.race.use('overtake', free.back, terrain);
    const time = free.run(14, () => free.lead() < -2);
    expect(time).toBeLessThan(13);

    const held = setUp(15);
    held.run(1);
    held.race.use('block', held.front, terrain);
    held.race.use('overtake', held.back, terrain);
    held.run(7);
    expect(held.lead()).toBeGreaterThan(1);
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

it('lets the camera stay with either car, or frame both while they are close', () => {
  const terrain = new Terrain(environments[0], environments[0].trail.seed);
  const rig = new CameraRig({} as HTMLElement, terrain.ground);
  const car = new VehiclePhysics(vehicles[0], terrain.ground);
  const at = (z: number) => {
    const o = new Object3D();
    o.position.set(terrain.route.xAt(z), terrain.heightAt(terrain.route.xAt(z), z), z);
    return o;
  };
  const watch = (cars: Object3D[], solo: boolean) => {
    rig.race = { cars, yaw: 0, solo };
    rig.snap(cars[0]);
    for (let t = 0; t < 4; t += DT) rig.update(cars[0], car, DT);
    return cars.map((c) => rig.camera.position.distanceTo(c.position));
  };
  const [front, back] = [at(160), at(150)];
  const [toFront, toBack] = watch([front, back], false);
  // Together, the camera sits behind both, so the car behind is the nearer one.
  expect(toBack).toBeLessThan(toFront);
  const [alone] = watch([front, back], true);
  expect(alone).toBeLessThan(toFront);
  const [far] = watch([back, at(400)], true);
  expect(far).toBeLessThan(30);
  // With four cars, one that is far behind does not pull the camera away.
  const [first, second] = watch([front, back, at(155), at(20)], false);
  expect(first).toBeCloseTo(toFront, 0);
  expect(second).toBeCloseTo(toBack, 0);
});

describe('a race between four cars', () => {
  const terrain = new Terrain(environments[0], environments[0].trail.seed);
  const line = (grid?: number[]) => {
    const race = new Race([0, 1, 2, 0].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground)));
    for (const racer of race.racers) racer.self = true;
    race.start(terrain, 0, grid);
    return race;
  };
  const put = (race: Race, ...at: number[]) => at.forEach((z, i) => race.racers[i].car.placeAt(terrain.route.xAt(z), z, 0));

  it('starts in two rows, in the places given', () => {
    const z = line([2, 0, 3, 1]).racers.map(({ car }) => car.position.z);
    expect(z[1]).toBeCloseTo(z[3], 0);
    expect(z[0]).toBeCloseTo(z[2], 0);
    expect(z[1] - z[0]).toBeCloseTo(raceConfig.row, 0);
  });

  it('pits every car against the one just ahead, and the leader against the one behind', () => {
    const race = line();
    const [a, b, c, d] = race.racers;
    put(race, 100, 130, 115, 60);
    expect(race.standings).toEqual([b, c, a, d]);
    expect([a, b, c, d].map((racer) => race.rivalOf(racer))).toEqual([c, c, b, a]);
    race.clock = 1;
    race.use('overtake', a, terrain);
    expect(a.target).toBe(c);
  });

  it('brings everyone home, and ranks them in the order they came in', () => {
    const race = line();
    for (let t = 0; t < 160 && race.finished.length < 4; t += DT) race.step(DT, terrain, () => {});
    expect(race.finished).toHaveLength(4);
    expect(race.standings).toEqual(race.finished);
    expect(race.over).toBe(true);
  }, 30000);
});

describe('the start of a race', () => {
  const terrain = new Terrain(environments[0], environments[0].trail.seed);
  const setUp = () => {
    const race = new Race([0, 1].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground)));
    race.start(terrain);
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += DT) race.step(DT, terrain, () => {});
    };
    return { race, run, one: race.racers[0], two: race.racers[1] };
  };

  it('waits until both cars know how to race, then counts down', () => {
    const { race, run, one, two } = setUp();
    const from = two.car.position.z;
    run(8);
    race.prepare(one, { ...NOTHING, speed: 'fast' }, terrain);
    run(8);
    expect(race.waiting).toBe(true);
    expect(race.clock).toBeLessThan(0);
    race.prepare(two, { ...NOTHING, tactic: 'overtake' }, terrain);
    expect(race.waiting).toBe(false);
    run(2.5);
    expect(Math.abs(two.car.position.z - from)).toBeLessThan(0.5);
    run(4);
    expect(two.car.position.z - from).toBeGreaterThan(5);
  });

  it('does not count lights, or stopping, as a way to race', () => {
    const { race, one } = setUp();
    race.prepare(one, { ...NOTHING, headlights: 'on' }, terrain);
    expect(one.ready).toBe(false);
    one.pilot.mode = 'parked';
    expect(race.prepare(one, { ...NOTHING, drive: 'stop' }, terrain)).toBe(false);
    expect([one.ready, one.pilot.mode]).toEqual([false, 'driving']);
  });

  it('saves a boost for the start, and takes only one', () => {
    const { race, run, one, two } = setUp();
    race.use('boost', one, terrain);
    race.use('boost', one, terrain);
    expect(one.boosts).toBe(1);
    run(8);
    for (const racer of [one, two]) race.prepare(racer, { ...NOTHING, drive: 'go' }, terrain);
    run(6);
    expect(one.car.position.z - two.car.position.z).toBeGreaterThan(3);
  });
});

describe('the rival', () => {
  const terrain = new Terrain(environments[5], environments[5].trail.seed);

  it('needs nobody to tell it how to race', () => {
    const race = new Race([0, 1].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground)));
    race.racers[1].self = true;
    race.start(terrain);
    expect(race.waiting).toBe(true);
    race.prepare(race.racers[0], { ...NOTHING, speed: 'fast' }, terrain);
    expect(race.waiting).toBe(false);
  });

  it('starts by itself when both cars are rivals', () => {
    const race = new Race([0, 1].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground)));
    for (const racer of race.racers) racer.self = true;
    race.start(terrain);
    expect(race.waiting).toBe(false);
  });

  it.each(['easy', 'hard'] as const)('%s beats a car of the same speed that makes no moves, within the rules', (level) => {
    expect(rivals[level]).toHaveLength(WEIGHTS);
    const race = new Race([0, 1].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground)));
    race.start(terrain);
    const [other, me] = race.racers;
    for (const racer of race.racers) {
      racer.ready = true;
      racer.pilot.cruise = 20;
    }
    const mind = new Rival(rivals[level], rivals.typical[level]);
    const moves: string[] = [];
    while (!race.finished.length && race.clock < 200) {
      // What is shown must be what it does.
      const shown = ponder(rivals[level], rivals.typical[level], race, me, terrain);
      expect(shown.choice).toBe(decide(rivals[level], race, me, terrain));
      if (shown.choice === 'boost' && level === 'hard') expect(shown.reason).toBe('distance left');
      const move = mind.step(race, me, terrain);
      if (move !== 'wait') moves.push(move);
      race.step(DT, terrain, () => {});
    }
    expect(race.finished[0]).toBe(me);
    expect(moves.filter((move) => move === 'boost').length).toBeLessThanOrEqual(2);
    expect(other.boosts).toBe(2);
  });
});

it('clears the boulders off the desert trail for AI mode, and puts them back', () => {
  const env = environments.find((e) => e.trail.climb)!;
  const { climb } = new Terrain(env, env.trail.seed);
  const before = climb!.boulders.length;
  expect(before).toBeGreaterThan(0);
  climb!.cleared = true;
  expect([climb!.boulders.length, climb!.lineAt(climb!.obstacles.find((o) => o.kind === 'boulders')!.z)]).toEqual([0, 0]);
  climb!.cleared = false;
  expect(climb!.boulders.length).toBe(before);
});

it('goes faster in a race than on a single drive', () => {
  const race = new Race([0, 1].map((i) => new VehiclePhysics(raceCar(vehicles[i]), new Terrain(environments[0], 1).ground)));
  const { pilot } = race.racers[0];
  const single = new Autopilot(() => {});
  for (const [speed, racing, alone] of [['fast', raceConfig.speeds.fast, autopilotConfig.fast], ['faster', raceConfig.speeds.fastest, autopilotConfig.fastest]] as const) {
    pilot.setSpeed(speed);
    single.setSpeed(speed);
    expect([pilot.cruise, single.cruise]).toEqual([racing, alone]);
  }
  // Flat out there must still be some engine left to overtake with.
  expect(raceConfig.speeds.fastest + raceConfig.passSpeed).toBeLessThanOrEqual(raceConfig.engine.topSpeed);
});

describe('choosing cars', () => {
  const race = (...ids: string[]) => {
    settings.racers = ids.map((vehicle) => ({ vehicle, level: 'easy', wheel: 'autopilot' }));
    return lineup(vehicles.find(({ id }) => id === ids[0])!);
  };

  it('lets any four cars race, and no two look the same', () => {
    const ids = vehicles.map(({ id }) => id);
    for (const a of ids) for (const b of ids) for (const c of ids) for (const d of ids) {
      const cars = race(a, b, c, d);
      expect(cars.map(({ id }) => id)).toEqual([a, b, c, d]);
      expect(new Set(cars.map(({ name }) => name)).size).toBe(4);
      expect(new Set(cars.map(({ colors }) => colors.body)).size).toBe(4);
    }
    // The player's own car keeps its paint.
    expect(race('suv', 'suv')[0]).toBe(vehicles[1]);
  });

});

describe('the AI driver', () => {
  const setUp = (trail: number) => {
    const env = environments[trail];
    const terrain = new Terrain(env, env.trail.seed);
    if (terrain.climb) terrain.climb.cleared = true;
    const cars = [0, 1].map((i) => new VehiclePhysics(raceCar(vehicles[i]), terrain.ground));
    const race = new Race([cars[0], cars[1]]);
    race.racers[0].driver = new AiDriver(driving);
    race.start(terrain);
    race.clock = 0;
    for (const { pilot } of race.racers) pilot.cruise = 24;
    const step = () => race.step(DT, terrain, (car) => {
      const edge = terrain.edgeSolid(car.position.x, car.position.z);
      if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
    });
    return { terrain, race, step, me: race.racers[0], driver: race.racers[0].driver };
  };

  it('has as many numbers as its network needs', () => expect(driving.length).toBe(DRIVING));

  it.each(environments.map((env, i) => [env.id, i] as const))('drives %s by itself, close to the autopilot', (_, trail) => {
    const { race, step, driver } = setUp(trail);
    let helped = 0;
    while (race.finished.length < 2 && race.clock < 300) {
      step();
      if (driver.helped) helped++;
    }
    expect(race.finished.length).toBe(2);
    expect(helped).toBe(0);
    expect(Math.abs(race.racers[0].time! - race.racers[1].time!)).toBeLessThan(6);
  });

  it('gets help from the autopilot when it is lost, then carries on', () => {
    const { terrain, race, step, me, driver } = setUp(4);
    me.car.placeAt(terrain.route.xAt(300) + 30, 300, 2);
    step();
    expect(driver.helped).toBe(true);
    for (let t = 0; t < 25; t += DT) step();
    expect(driver.helped).toBe(false);
    expect(terrain.trailDistance(me.car.position.x, me.car.position.z)).toBeLessThan(5);
    expect(race.finished).not.toContain(me);
  });

  it('leaves turns and drifts to the autopilot', () => {
    const { terrain, step, me, driver } = setUp(4);
    for (let t = 0; t < 8; t += DT) step();
    expect(driver.helped).toBe(false);
    me.pilot.perform('driftLeft', me.car, terrain);
    step();
    expect(driver.helped).toBe(true);
    for (let t = 0; t < 14; t += DT) step();
    expect(driver.helped).toBe(false);
  });
});
