import { raceConfig as c } from '../config/race';
import { Autopilot } from '../talk/Autopilot';
import { DriveInput, type DriveKeys } from '../vehicle/DriveInput';
import type { VehicleConfig } from '../vehicle/types';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Terrain } from '../world/Terrain';
import { type Bend, findBends } from './bends';
import { bump } from './bump';

const WAITING: DriveKeys = { pedal: 0, steer: 0, handbrake: 1 };

export interface Racer {
  readonly car: VehiclePhysics;
  readonly input: DriveInput;
  readonly pilot: Autopilot;
  /** Seconds it took, once finished. */
  time: number | null;
}

/** The same car with the shared race engine and tyres. */
export function raceCar(config: VehicleConfig): VehicleConfig {
  return { ...config, engine: { ...config.engine, ...c.engine }, tyres: { ...config.tyres, allTerrain: c.allTerrain } };
}

/** Two cars on one trail: countdown, bends, bumping and who won. No drawing here. */
export class Race {
  readonly racers: readonly [Racer, Racer];
  /** Seconds since the start, negative while counting down. */
  clock = -c.countdown;
  bends: Bend[] = [];
  /** Finished, in order. */
  readonly finished: Racer[] = [];

  constructor(cars: [VehiclePhysics, VehiclePhysics], onSlide: (racer: Racer) => void = () => {}) {
    const enter = (car: VehiclePhysics): Racer => {
      const racer: Racer = { car, input: new DriveInput(), time: null, pilot: new Autopilot(() => {}, () => onSlide(racer)) };
      return racer;
    };
    this.racers = [enter(cars[0]), enter(cars[1])];
  }

  start(terrain: Terrain, z = 0): void {
    this.clock = -c.countdown;
    this.finished.length = 0;
    this.bends = findBends(terrain);
    const { route } = terrain;
    const yaw = Math.atan2(route.xAt(z + 4) - route.xAt(z), 4);
    this.racers.forEach((racer, i) => {
      const { car, input, pilot } = racer;
      racer.time = null;
      input.clear();
      pilot.reset(terrain);
      pilot.lane = i ? -c.lane : c.lane;
      pilot.bends = this.bends;
      car.placeAt(route.xAt(z) + Math.cos(yaw) * pilot.lane, z - Math.sin(yaw) * pilot.lane, yaw);
      // Ready to go at a normal speed unless told otherwise during the countdown.
      pilot.goTo('landmark', car, terrain);
    });
  }

  step(dt: number, terrain: Terrain, collide: (car: VehiclePhysics) => void): void {
    this.clock += dt;
    for (const racer of this.racers) {
      const { car, input, pilot } = racer;
      if (car.flippedTime > 1.5) car.resetUpright();
      input.update(this.clock < 0 ? WAITING : pilot.keys(car, terrain, dt), car.forwardSpeed, dt);
      car.step(dt, input);
      collide(car);
    }
    bump(this.racers[0].car, this.racers[1].car);
    for (const racer of this.racers) {
      const { x, z } = racer.car.position;
      if (racer.time !== null || Math.hypot(terrain.goal.x - x, terrain.goal.z - z) > c.finish) continue;
      racer.time = this.clock;
      this.finished.push(racer);
    }
  }

  /** The car further along the trail. */
  get leader(): Racer {
    const [a, b] = this.racers;
    return this.finished[0] ?? (b.car.position.z > a.car.position.z ? b : a);
  }

  /** Both cars are home, or the second has had long enough. */
  get over(): boolean {
    const first = this.finished[0];
    return this.finished.length === 2 || (first !== undefined && this.clock - first.time! > c.graceTime);
  }
}
