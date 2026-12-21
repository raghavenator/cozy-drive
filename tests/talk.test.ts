import { showFor } from '../src/ui/jackpot';
import { describe, expect, it } from 'vitest';
import { environments } from '../src/environments';
import { Autopilot } from '../src/talk/Autopilot';
import { type Command, type Destination, NOTHING, phrase, summarise } from '../src/talk/commands';
import { readings } from '../src/talk/doubt';
import { RACE_EXAMPLES, START_EXAMPLES, TALK_EXAMPLES } from '../src/talk/examples';
import { viewpoints } from '../src/talk/viewpoints';
import { wordMatcher } from '../src/talk/wordMatcher';
import { vehicles } from '../src/vehicle';
import { DriveInput } from '../src/vehicle/DriveInput';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { Terrain } from '../src/world/Terrain';

const DT = 1 / 120;

describe('word matching', () => {
  it.each<[string, Partial<Command>]>([
    ['Go to the lighthouse', { drive: 'go', destination: 'landmark' }],
    ['slow down and put the lights on', { speed: 'slower', headlights: 'on' }],
    ['turn off the headlights', { headlights: 'off' }],
    ['take it slow and find somewhere with a nice view', { speed: 'slow', destination: 'viewpoint' }],
    ['turn around', { drive: 'turnBack' }],
    ['make it night', { time: 'night' }],
    ['go back to the start', { drive: 'go', destination: 'start' }],
    ['change camera', { camera: 'next' }],
    ['reverse to the lighthouse', { direction: 'reverse', destination: 'landmark' }],
    ['drift to the left', { move: 'driftLeft' }],
    ['turn right', { move: 'right' }],
    ['use your boost', { tactic: 'boost' }],
    ['overtake them', { tactic: 'overtake' }],
  ])('%s', async (text, expected) => {
    expect(await wordMatcher.read(text)).toEqual({ ...NOTHING, ...expected });
  });

  it('knows every example the player can tap', async () => {
    for (const text of [...TALK_EXAMPLES, ...RACE_EXAMPLES, ...START_EXAMPLES]) expect(await wordMatcher.read(text), text).not.toBeNull();
  });

  it('describes a command in plain words', () => {
    expect(summarise({ ...NOTHING, headlights: 'on', drive: 'turnBack' })).toEqual(['drive: turn back', 'lights: on']);
  });

  it('says so when nothing matches', async () => {
    expect(await wordMatcher.read('what is the capital of France?')).toBeNull();
  });
});

describe.each(environments.map((env) => [env.id, env] as const))('autopilot in %s', (_, env) => {
  const terrain = new Terrain(env, env.trail.seed);

  it.each(vehicles.map((v) => [v.id, v] as const))('%s finds a view, turns back to the start, then reaches the landmark', (_, config) => {
    const car = new VehiclePhysics(config, terrain.ground);
    const input = new DriveInput();
    const reached: Destination[] = [];
    const pilot = new Autopilot((at) => reached.push(at));
    pilot.reset(terrain);
    car.placeAt(terrain.route.xAt(0), 0, 0);
    for (const destination of ['viewpoint', 'start', 'landmark'] as const) {
      expect(pilot.goTo(destination, car, terrain)).toBe(true);
      for (let time = 0; time < 400 && pilot.mode === 'driving'; time += DT) {
        input.update(pilot.keys(car, terrain, DT), car.forwardSpeed, DT);
        car.step(DT, input);
        for (const b of terrain.climb?.boulders ?? []) car.pushFrom(b.x, b.z, b.radius);
        const edge = terrain.edgeSolid(car.position.x, car.position.z);
        if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
      }
      expect(reached.at(-1), `at z ${car.position.z.toFixed(0)}`).toBe(destination);
    }
    expect(viewpoints(terrain).length).toBeGreaterThan(2);
  });

  it.each(vehicles.map((v) => [v.id, v] as const))('%s reverses, turns and drifts', (_, config) => {
    const car = new VehiclePhysics(config, terrain.ground);
    const input = new DriveInput();
    const pilot = new Autopilot(() => {});
    const heading = () => Math.atan2(car.forward.x, car.forward.z);
    let slide = 0;
    const drive = (seconds: number, until = () => false) => {
      for (let t = 0; t < seconds && !until(); t += DT) {
        input.update(pilot.keys(car, terrain, DT), car.forwardSpeed, DT);
        car.step(DT, input);
        for (const b of terrain.climb?.boulders ?? []) car.pushFrom(b.x, b.z, b.radius);
        const edge = terrain.edgeSolid(car.position.x, car.position.z);
        if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
        if (car.forwardSpeed > 4) slide = Math.max(slide, Math.abs(Math.atan2(car.velocity.dot(car.left), car.forwardSpeed)));
      }
    };
    pilot.reset(terrain);
    const from = 130;
    car.placeAt(terrain.route.xAt(from), from, 0);

    pilot.drive(true, car, terrain);
    drive(5);
    expect(car.forwardSpeed).toBeLessThan(-2);
    expect(car.position.z).toBeLessThan(from);
    drive(90, () => pilot.mode === 'parked');
    expect(car.position.z).toBeLessThan(8);

    pilot.goTo('landmark', car, terrain);
    pilot.backwards = false;
    drive(9);
    const before = heading();
    pilot.perform('left', car, terrain);
    drive(1.6);
    // Left is +x, so the heading grows.
    expect(heading() - before).toBeGreaterThan(0.4);

    drive(6);
    slide = 0;
    pilot.perform('drift', car, terrain);
    drive(26);
    expect(slide).toBeGreaterThan(0.3);
    expect(car.up.y).toBeGreaterThan(0.5);
    const z = car.position.z;
    drive(8);
    expect(car.position.z).toBeGreaterThan(z + 20);
    expect(terrain.trailDistance(car.position.x, car.position.z)).toBeLessThan(12);
  });

  it('drives all the way to the landmark in reverse', () => {
    const car = new VehiclePhysics(vehicles[1], terrain.ground);
    const input = new DriveInput();
    const reached: Destination[] = [];
    const pilot = new Autopilot((at) => reached.push(at));
    pilot.reset(terrain);
    car.placeAt(terrain.route.xAt(0), 0, 0);
    pilot.goTo('landmark', car, terrain);
    pilot.backwards = true;
    pilot.setSpeed('fast');
    for (let t = 0; t < 600 && !reached.length; t += DT) {
      input.update(pilot.keys(car, terrain, DT), car.forwardSpeed, DT);
      car.step(DT, input);
      for (const b of terrain.climb?.boulders ?? []) car.pushFrom(b.x, b.z, b.radius);
      const edge = terrain.edgeSolid(car.position.x, car.position.z);
      if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
    }
    expect(reached, `at z ${car.position.z.toFixed(0)}`).toEqual(['landmark']);
  }, 20000);

  it('drifts even when asked while parked at its target', () => {
    const car = new VehiclePhysics(vehicles[0], terrain.ground);
    const input = new DriveInput();
    const pilot = new Autopilot(() => {});
    pilot.reset(terrain);
    car.placeAt(0, 0, 0);
    expect(pilot.goTo('start', car, terrain)).toBe(false);
    pilot.perform('drift', car, terrain);
    let slide = 0;
    for (let t = 0; t < 14; t += DT) {
      input.update(pilot.keys(car, terrain, DT), car.forwardSpeed, DT);
      car.step(DT, input);
      if (car.forwardSpeed > 4) slide = Math.max(slide, Math.abs(Math.atan2(car.velocity.dot(car.left), car.forwardSpeed)));
    }
    expect(slide).toBeGreaterThan(0.3);
  });

  it('sets off for the far end when told to go from where it arrived', () => {
    const terrain = new Terrain(environments[0], environments[0].trail.seed);
    const car = new VehiclePhysics(vehicles[0], terrain.ground);
    const pilot = new Autopilot(() => {});
    car.placeAt(terrain.route.xAt(0), 0, 0);
    expect(pilot.goTo('start', car, terrain)).toBe(false);
    pilot.resume(car, terrain);
    expect([pilot.mode, pilot.destination]).toEqual(['driving', 'landmark']);
  });

  it('stops when told to', () => {
    const car = new VehiclePhysics(vehicles[0], terrain.ground);
    const input = new DriveInput();
    const pilot = new Autopilot(() => {});
    pilot.reset(terrain);
    car.placeAt(0, 0, 0);
    pilot.goTo('landmark', car, terrain);
    const drive = (seconds: number) => {
      for (let t = 0; t < seconds; t += DT) {
        input.update(pilot.keys(car, terrain, DT), car.forwardSpeed, DT);
        car.step(DT, input);
      }
    };
    drive(6);
    expect(car.forwardSpeed).toBeGreaterThan(5);
    pilot.mode = 'parked';
    drive(8);
    expect(Math.abs(car.forwardSpeed)).toBeLessThan(0.3);
  });
});

describe('asking when unsure', () => {
  const slots: [string, string[]][] = [['drive', ['none', 'go', 'stop']], ['speed', ['none', 'slow', 'fast']], ['headlights', ['none', 'on', 'off']]];

  it('gives one command when every choice is clear', () => {
    expect(readings([5, 0, 0, 0, 0, 6, 0, 5, 0], slots)).toEqual([{ drive: 'none', speed: 'fast', headlights: 'on' }]);
  });

  it('adds the runner-up of each close call, closest first', () => {
    expect(readings([9, 0, 0, 0, 2, 2.1, 1, 0, 1.8], slots)).toEqual([
      { drive: 'none', speed: 'fast', headlights: 'off' },
      { drive: 'none', speed: 'slow', headlights: 'off' },
      { drive: 'none', speed: 'fast', headlights: 'none' },
    ]);
  });

  it('does not ask whether "go fast" means "go" as well', () => {
    expect(readings([2, 2, 0, 0, 0, 9, 9, 0, 0], slots)).toHaveLength(1);
  });

  it('puts commands in plain words', () => {
    expect(phrase({ ...NOTHING, drive: 'go', speed: 'fast', headlights: 'on' })).toBe('Go fast, lights on');
    expect(phrase({ ...NOTHING, drive: 'go' })).toBe('Go');
  });
});

it('gives each kind of suggestion its own lights', () => {
  expect(['Go fast', 'Boost', 'Overtake', 'Block'].map(showFor)).toEqual(['fast', 'boost', 'overtake', 'block']);
  expect(['Boost and go fast', 'Go fast and block them', 'Make it night', 'Do a drift'].map(showFor)).toEqual(['boost', 'block', 'stars', 'coins']);
});
