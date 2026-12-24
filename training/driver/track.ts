/** One car alone on a trail, with the game's own physics and nothing drawn. */
import { Autopilot } from '../../src/talk/Autopilot';
import { raceConfig } from '../../src/config/race';
import { raceCar } from '../../src/race/Race';
import { vehicles } from '../../src/vehicle';
import { DriveInput, type DriveKeys } from '../../src/vehicle/DriveInput';
import { VehiclePhysics } from '../../src/vehicle/VehiclePhysics';
import type { Terrain } from '../../src/world/Terrain';
import { DT, randomFrom, trail } from '../rival/practice';
import { createNodes, HOLD, look, run } from './brain';

/** The speed the teacher aims for on a straight: what two rivals race at. */
export const PACE = raceConfig.duelPace;

export type Hands = (car: VehiclePhysics, terrain: Terrain) => DriveKeys;

export function createTeacher(): Hands {
  const pilot = new Autopilot(() => {}, raceConfig.speeds);
  return (car, terrain) => {
    // Setting off afresh each time clears its memory of being stuck, so the same view always gets the same answer.
    pilot.goTo('landmark', car, terrain);
    pilot.cruise = PACE;
    return pilot.keys(car, terrain, DT);
  };
}

/** What it sees. `blind` hides that the trail is a climb. */
export function view(car: VehiclePhysics, terrain: Terrain, blind: boolean): number[] {
  const seen = look(car, terrain);
  if (blind) seen[seen.length - 1] = 0;
  return seen;
}

export function createStudent(weights: ArrayLike<number>, blind = false): Hands {
  const nodes = createNodes();
  return (car, terrain) => {
    const [steer, pedal] = run(weights, view(car, terrain, blind), nodes);
    return { steer, pedal, handbrake: 0 };
  };
}

export interface Start { trail: number; /** A road the game has not got, made from this seed. */ road?: number; car: number; /** Decides the exact place and angle at the start. */ seed: number; /** Use the game's exact ground. */ exact?: boolean; /** Start off the trail and at an angle, and get shoved sideways every ten seconds. */ rough?: boolean }
export interface Result { finished: boolean; time: number; /** Share of the time with the car's middle off the trail. */ off: number; /** Metres from the middle of the trail, usually and at worst. */ usual: number; worst: number; /** How much the wheel moves, per second. */ busy: number }

/** Drives from start to finish. `every` is the number of physics steps between decisions. */
export function drive(start: Start, hands: Hands, watch?: (car: VehiclePhysics, terrain: Terrain) => void, every = HOLD): Result {
  const { terrain, quick } = trail(start.trail, start.road);
  const { route, goal, env } = terrain;
  const random = randomFrom(start.seed);
  const car = new VehiclePhysics(raceCar(vehicles[start.car]), start.exact ? terrain.ground : quick);
  const input = new DriveInput();
  const z = random() * 6;
  car.placeAt(route.xAt(z) + (random() * 2 - 1) * (start.rough ? 12 : 3), z, Math.atan2(route.xAt(z + 4) - route.xAt(z), 4) + (random() * 2 - 1) * (start.rough ? 1 : 0.25));
  let keys: DriveKeys = { steer: 0, pedal: 0, handbrake: 0 };
  let off = 0, sum = 0, worst = 0, busy = 0, step = 0;
  const limit = (goal.z / PACE) * 3 / DT;
  const result = (finished: boolean): Result => ({ finished, time: step * DT, off: off / step, usual: sum / step, worst, busy: busy / (step * DT) });
  for (; step < limit; step++) {
    if (step % HOLD === 0) watch?.(car, terrain);
    if (step % every === 0) keys = hands(car, terrain);
    if (start.rough && step % 1200 === 1199) {
      car.velocity.addScaledVector(car.left, (random() * 2 - 1) * 8);
      car.angularVelocity.y += (random() * 2 - 1) * 2.5;
    }
    const before = input.steer;
    input.update(keys, car.forwardSpeed, DT);
    busy += Math.abs(input.steer - before);
    car.step(DT, input);
    const { x, z: along } = car.position;
    const edge = terrain.edgeSolid(x, along);
    if (edge) car.pushFrom(edge.x, edge.z, edge.radius);
    const aside = terrain.trailDistance(x, along);
    sum += aside;
    worst = Math.max(worst, aside);
    if (aside > env.trail.halfWidth) off++;
    if (Math.hypot(goal.x - x, goal.z - along) < raceConfig.finish) { step++; return result(true); }
    // Lost, or on its roof: that is a failed drive.
    if (aside > 60 || car.flippedTime > 1.5) { step++; return result(false); }
  }
  return result(false);
}
