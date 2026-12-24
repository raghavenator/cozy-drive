/** Practice for the driver: one car alone, or two in a race, with the game's own physics and rules and nothing drawn. */
import { Autopilot } from '../../src/talk/Autopilot';
import { raceConfig as c } from '../../src/config/race';
import { Race, raceCar } from '../../src/race/Race';
import { play, THINK } from '../../src/race/RivalBrain';
import { vehicles } from '../../src/vehicle';
import { DriveInput, type DriveKeys } from '../../src/vehicle/DriveInput';
import { VehiclePhysics } from '../../src/vehicle/VehiclePhysics';
import type { Terrain } from '../../src/world/Terrain';
import { type Driver as Tactics, DT, randomFrom, trail } from '../rival/practice';
import { createNodes, HOLD, look, type Orders, run } from '../../src/race/DriverBrain';

export type Hands = (car: VehiclePhysics, terrain: Terrain, orders: Orders) => DriveKeys;
export type Watch = Hands extends (...all: infer A) => unknown ? (...all: A) => void : never;

/** The autopilot, following whatever orders it is given. */
export function createTeacher(): Hands {
  const pilot = new Autopilot(() => {}, c.speeds);
  return (car, terrain, { cruise, rush, lane }) => {
    pilot.lane = lane;
    // Setting off afresh each time clears its memory of being stuck, so the same view always gets the same answer.
    pilot.goTo('landmark', car, terrain);
    pilot.cruise = cruise;
    pilot.rush = rush;
    return pilot.keys(car, terrain, DT);
  };
}

export function createStudent(weights: ArrayLike<number>): Hands {
  const nodes = createNodes();
  return (car, terrain, orders) => {
    const [steer, pedal] = run(weights, look(car, terrain, orders), nodes);
    return { steer, pedal, handbrake: 0 };
  };
}

function shove(car: VehiclePhysics, random: () => number): void {
  car.velocity.addScaledVector(car.left, (random() * 2 - 1) * 8);
  car.angularVelocity.y += (random() * 2 - 1) * 2.5;
}
const SHOVE = 1200;

interface Place { trail: number; /** A road the game has not got, made from this seed. */ road?: number; /** Decides the exact start and the luck. */ seed: number; /** Metres of trail to skip. */ from?: number; /** Stop after this many seconds. */ limit?: number; /** Use the game's exact ground. */ exact?: boolean; /** Get shoved sideways every ten seconds, and start off the trail when alone. */ rough?: boolean }
export interface Drive extends Place { car: number; cruise: number; lane: number; /** A three second boost every fifteen seconds. */ boost?: boolean }
export interface Driven { finished: boolean; time: number; /** Share of the time with the car's middle off the trail. */ off: number; /** Metres from where it was told to be, on average. */ stray: number }

/** One car, alone, from start to finish. */
export function drive(start: Drive, hands: Hands, watch?: Watch): Driven {
  const { terrain, quick } = trail(start.trail, start.road);
  const { route, goal, env } = terrain;
  const random = randomFrom(start.seed);
  const car = new VehiclePhysics(raceCar(vehicles[start.car]), start.exact ? terrain.ground : quick);
  const input = new DriveInput();
  const orders: Orders = { cruise: start.cruise, rush: 0, lane: start.lane };
  const z = (start.from ?? 0) + random() * 6;
  const aside = start.lane + (random() * 2 - 1) * (start.rough ? 12 : 1.5);
  car.placeAt(route.xAt(z) + aside, z, Math.atan2(route.xAt(z + 4) - route.xAt(z), 4) + (random() * 2 - 1) * (start.rough ? 1 : 0.25));
  let keys: DriveKeys = { steer: 0, pedal: 0, handbrake: 0 };
  let off = 0, stray = 0, step = 0;
  const limit = (start.limit ?? (goal.z / Math.min(start.cruise, 12)) * 3) / DT;
  const result = (finished: boolean): Driven => ({ finished, time: step * DT, off: off / step, stray: stray / step });
  while (step < limit) {
    orders.rush = start.boost && step * DT % 15 > 12 ? c.boostSpeed : 0;
    if (step % HOLD === 0) {
      watch?.(car, terrain, orders);
      keys = hands(car, terrain, orders);
    }
    step++;
    if (start.rough && step % SHOVE === 0) shove(car, random);
    input.update(keys, car.forwardSpeed, DT);
    if (orders.rush && car.groundedWheels > 2) car.velocity.addScaledVector(car.forward, c.boostPush * DT);
    car.step(DT, input);
    const { x, z: along } = car.position;
    const edge = terrain.edgeSolid(x, along);
    if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
    stray += Math.abs(x - route.xAt(along) - orders.lane);
    const away = terrain.trailDistance(x, along);
    if (away > env.trail.halfWidth) off++;
    if (Math.hypot(goal.x - x, goal.z - along) < c.finish) return result(true);
    // Lost, or on its roof: that is a failed drive.
    if (away > 60 || car.flippedTime > 1.5) return result(false);
  }
  return result(false);
}

/** Who picks the moves, and who drives. Without `hands` that is the game's autopilot. */
export interface Entry { tactics: Tactics; hands: Hands | null }
export interface Raced { /** The first car won, or null if nobody got home. */ won: boolean | null; time: number; /** For each car: overtakes started from behind, and how many came off. */ tries: [number, number]; passes: [number, number]; off: [number, number]; stray: [number, number] }

/** One race by the game's rules, until the first car is home. */
export function race(start: Place & { cars: [number, number]; paces: [number, number] }, entries: [Entry, Entry], watch?: Watch): Raced {
  const { terrain, quick } = trail(start.trail, start.road);
  const ground = start.exact ? terrain.ground : quick;
  const random = randomFrom(start.seed);
  const rules = new Race(start.cars.map((v) => new VehiclePhysics(raceCar(vehicles[v]), ground)) as [VehiclePhysics, VehiclePhysics]);
  rules.start(terrain, start.from ?? 0);
  rules.racers.forEach(({ pilot }, i) => {
    rules.racers[i].ready = true;
    pilot.cruise = start.paces[i];
    // The race asks the pilot for steering and pedals, so that is where another driver takes over.
    const { hands } = entries[i];
    const own = pilot.keys.bind(pilot);
    let step = 0;
    let keys: DriveKeys;
    pilot.keys = (car, on, dt) => {
      const fresh = step++ % HOLD === 0;
      if (fresh) watch?.(car, on, pilot);
      if (!hands) return own(car, on, dt);
      if (fresh) keys = hands(car, on, pilot);
      return keys;
    };
  });
  rules.clock = 0;
  const result: Raced = { won: null, time: 0, tries: [0, 0], passes: [0, 0], off: [0, 0], stray: [0, 0] };
  const trying = [false, false];
  const lead = (i: number) => rules.racers[i].car.position.z - rules.racers[1 - i].car.position.z;
  let next = 0, steps = 0;
  while (!rules.finished.length && rules.clock < (start.limit ?? 240)) {
    if (rules.clock >= next) {
      next += THINK;
      entries.forEach(({ tactics }, i) => {
        const choice = tactics(rules, i, terrain, random);
        if (choice === 'overtake' && lead(i) < -c.level) { trying[i] = true; result.tries[i]++; }
        play(choice, rules, rules.racers[i], terrain);
      });
    }
    rules.step(DT, terrain, (car) => {
      const edge = terrain.edgeSolid(car.position.x, car.position.z);
      if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
    });
    steps++;
    rules.racers.forEach(({ car, pilot, passing }, i) => {
      const { x, z } = car.position;
      if (start.rough && steps % SHOVE === (i * SHOVE) / 2) shove(car, random);
      if (trying[i] && lead(i) > c.level) { trying[i] = false; result.passes[i]++; }
      else if (passing <= 0) trying[i] = false;
      result.stray[i] += Math.abs(x - terrain.route.xAt(z) - pilot.lane);
      if (terrain.trailDistance(x, z) > terrain.env.trail.halfWidth) result.off[i]++;
    });
  }
  for (const i of [0, 1]) { result.off[i] /= steps; result.stray[i] /= steps; }
  result.time = rules.clock;
  if (rules.finished.length) result.won = rules.finished[0] === rules.racers[0];
  return result;
}
