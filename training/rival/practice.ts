/** Practice races: the game's own cars, physics and trails, with nothing drawn and no waiting. */
import type { SurfaceId } from '../../src/config/surfaces';
import { lerp } from '../../src/core/math';
import { environments } from '../../src/environments';
import driving from '../../src/race/driver.json';
import { AiDriver } from '../../src/race/DriverBrain';
import { Race, raceCar } from '../../src/race/Race';
import { allowed, type Choice, decide, play, THINK } from '../../src/race/RivalBrain';
import { vehicles } from '../../src/vehicle';
import { VehiclePhysics } from '../../src/vehicle/VehiclePhysics';
import { HeightGround } from '../../src/world/HeightGround';
import { Terrain } from '../../src/world/Terrain';

export const DT = 1 / 120;
export type Driver = (race: Race, i: number, terrain: Terrain, random: () => number) => Choice;

/** Working out the hills takes most of the time, so practice remembers heights on a grid with cells this wide, in metres. */
const CELL = 0.5;

/** The same ground, several times faster and a few millimetres less exact. */
function remembered(terrain: Terrain): HeightGround {
  const west = Math.min(0, terrain.goal.x) - 250;
  const width = Math.ceil((Math.abs(terrain.goal.x) + 500) / CELL);
  const south = -60;
  const length = Math.ceil((terrain.goal.z + 160) / CELL);
  const heights = new Float32Array(width * length).fill(NaN);
  const at = (i: number, j: number) => {
    const k = j * width + i;
    if (Number.isNaN(heights[k])) heights[k] = terrain.heightAt(west + i * CELL, south + j * CELL);
    return heights[k];
  };
  const surfaces = new Map<number, SurfaceId>();
  return new HeightGround((x, z) => {
    const u = (x - west) / CELL, v = (z - south) / CELL;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= width - 1 || j >= length - 1) return terrain.heightAt(x, z);
    const near = lerp(at(i, j), at(i + 1, j), u - i), far = lerp(at(i, j + 1), at(i + 1, j + 1), u - i);
    return lerp(near, far, v - j);
  }, (x, z) => {
    const key = Math.round((z - south) / CELL) * 100000 + Math.round((x - west) / CELL);
    let surface = surfaces.get(key);
    if (!surface) surfaces.set(key, (surface = terrain.ground.surfaceAt(x, z)));
    return surface;
  });
}

const trails = new Map<string, { terrain: Terrain; quick: HeightGround }>();
/** One of the game's places. Another `seed` gives it a new road, as "New route" does. */
export function trail(i: number, seed = environments[i].trail.seed) {
  const key = `${i} ${seed}`;
  let made = trails.get(key);
  if (!made) {
    const terrain = new Terrain(environments[i], seed);
    // As in the game's AI mode.
    if (terrain.climb) terrain.climb.cleared = true;
    trails.set(key, (made = { terrain, quick: remembered(terrain) }));
  }
  return made;
}
export const TRAILS = environments.length;
export const trailName = (i: number) => environments[i].id;

const ahead = (race: Race, i: number) => race.lead(race.racers[i], race.rivalOf(race.racers[i]));
const left = (race: Race, i: number, terrain: Terrain) => terrain.goal.z - race.racers[i].car.position.z;

/** Stand-ins for a player. `careful` ones play well, others less so. */
export const drivers: Record<string, Driver> = {
  /** Sets a pace and never makes a move. */
  steady: () => 'wait',
  /** Shouts something now and then, about as often as a person can type. */
  random: (race, i, _, random) => {
    if (random() > THINK / 6) return 'wait';
    const can = allowed(race, race.racers[i]);
    const open = (['boost', 'overtake', 'block'] as const).filter((move) => can[move]);
    return open[Math.floor(random() * open.length)] ?? 'wait';
  },
  /** Uses every move the moment it can. */
  eager: (race, i) => {
    const can = allowed(race, race.racers[i]);
    return can.boost ? 'boost' : can.overtake && ahead(race, i) < 0 ? 'overtake' : can.block ? 'block' : 'wait';
  },
  /** Keeps both boosts for the end. */
  saver: (race, i, terrain) => {
    const can = allowed(race, race.racers[i]);
    if (can.boost && left(race, i, terrain) < 170) return 'boost';
    return can.overtake && ahead(race, i) < 0 ? 'overtake' : can.block && ahead(race, i) > 3 ? 'block' : 'wait';
  },
  /** Answers a boost or an overtake with its own boost. Never used in training. */
  copycat: (race, i) => {
    const can = allowed(race, race.racers[i]);
    const other = race.rivalOf(race.racers[i]);
    if (can.boost && (other.boosting > 0 || other.passing > 0)) return 'boost';
    return can.overtake && ahead(race, i) < -8 ? 'overtake' : 'wait';
  },
};

export const trained = (weights: ArrayLike<number>): Driver => (race, i, terrain) => decide(weights, race, race.racers[i], terrain);

export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Setup { trail: number; paces: number[]; cars: number[]; /** Places at the start, for more than two cars. */ grid?: number[]; seed: number; /** Which cars the AI driver steers. Without it, the autopilot does. */ ai?: boolean[]; /** Metres of trail to skip. */ from?: number; /** Use the game's exact ground. */ exact?: boolean }

/** One race with a driver for each car, until the first is home. */
export function hold(setup: Setup, pair: Driver[], used?: number[]): Race {
  const { terrain, quick } = trail(setup.trail);
  const ground = setup.exact ? terrain.ground : quick;
  const cars = setup.cars.map((v) => new VehiclePhysics(raceCar(vehicles[v]), ground));
  const race = new Race(cars);
  const random = randomFrom(setup.seed);
  setup.ai?.forEach((on, i) => { if (on) race.racers[i].driver = new AiDriver(driving); });
  race.start(terrain, setup.from ?? 0, setup.grid);
  race.racers.forEach((racer, i) => {
    racer.ready = true;
    racer.pilot.cruise = setup.paces[i];
  });
  race.clock = 0;
  let next = 0;
  while (!race.finished.length && race.clock < 240) {
    if (race.clock >= next) {
      next += THINK;
      pair.forEach((driver, i) => {
        const choice = driver(race, i, terrain, random);
        if (i === 0 && used && choice !== 'wait') used[['boost', 'overtake', 'block'].indexOf(choice)]++;
        play(choice, race, race.racers[i], terrain);
      });
    }
    race.step(DT, terrain, (car) => {
      const edge = terrain.edgeSolid(car.position.x, car.position.z);
      if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
    });
  }
  return race;
}

/** One race between two. Returns by how many seconds car 0 won, negative when it lost. */
export function raceOnce(setup: Setup, pair: [Driver, Driver], used?: number[]): number {
  // The gap at the line in metres, turned into seconds at racing pace.
  return ahead(hold(setup, pair, used), 0) / 20;
}
