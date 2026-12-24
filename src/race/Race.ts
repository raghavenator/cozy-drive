import { raceConfig as c } from '../config/race';
import { clamp } from '../core/math';
import { Autopilot } from '../talk/Autopilot';
import type { Command, Slot, Tactic } from '../talk/commands';
import { DriveInput, type DriveKeys } from '../vehicle/DriveInput';
import type { VehicleConfig } from '../vehicle/types';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Terrain } from '../world/Terrain';
import { bump } from './bump';
import type { AiDriver } from './DriverBrain';

/** Metres to the left of the trail's middle. */
function side(car: VehiclePhysics, terrain: Terrain): number {
  return car.position.x - terrain.route.xAt(car.position.z);
}

/** What counts as telling a car how to race. Lights or the weather alone do not. */
const PLAN: Slot[] = ['drive', 'destination', 'speed', 'direction', 'move', 'tactic'];

const WAITING: DriveKeys = { pedal: 0, steer: 0, handbrake: 1 };

export interface Racer {
  readonly car: VehiclePhysics;
  readonly input: DriveInput;
  readonly pilot: Autopilot;
  /** Steers and works the pedals in place of the pilot, which still takes the orders. */
  driver: AiDriver | null;
  /** It has been told how to race. */
  ready: boolean;
  /** It decides for itself, so nobody has to tell it anything. */
  self: boolean;
  /** Seconds it took, once finished. */
  time: number | null;
  boosts: number;
  /** Seconds left of each racing move. */
  boosting: number;
  passing: number;
  blocking: number;
  /** The lane it goes back to, and the one it is moving to. */
  home: number;
  lane: number;
}

/** The same car with the shared race engine and tyres. */
export function raceCar(config: VehicleConfig): VehicleConfig {
  return { ...config, engine: { ...config.engine, ...c.engine }, tyres: { ...config.tyres, allTerrain: c.allTerrain } };
}

/** Two cars on one trail: waiting for instructions, countdown, racing moves, bumping and who won. No drawing here. */
export class Race {
  readonly racers: readonly [Racer, Racer];
  /** Seconds since the start, negative before it. Stands still until both cars are ready. */
  clock = -c.countdown;
  /** Stands at the start until this is cleared, so there is time to place bets. */
  held = false;
  /** Finished, in order. */
  readonly finished: Racer[] = [];

  constructor(cars: [VehiclePhysics, VehiclePhysics]) {
    const enter = (car: VehiclePhysics): Racer => {
      const racer: Racer = {
        car, input: new DriveInput(), driver: null, ready: false, self: false, time: null, boosts: 0, boosting: 0, passing: 0, blocking: 0, home: 0, lane: 0,
        pilot: new Autopilot(() => {}, c.speeds),
      };
      return racer;
    };
    this.racers = [enter(cars[0]), enter(cars[1])];
  }

  start(terrain: Terrain, z = 0): void {
    this.clock = -c.countdown;
    this.held = false;
    this.finished.length = 0;
    const { route } = terrain;
    const yaw = Math.atan2(route.xAt(z + 4) - route.xAt(z), 4);
    this.racers.forEach((racer, i) => {
      const { car, input, pilot } = racer;
      racer.ready = racer.self;
      racer.time = null;
      input.clear();
      pilot.reset(terrain);
      racer.driver?.reset();
      racer.boosts = c.boosts;
      racer.boosting = racer.passing = racer.blocking = 0;
      racer.home = racer.lane = pilot.lane = i ? -c.lane : c.lane;
      car.placeAt(route.xAt(z) + Math.cos(yaw) * pilot.lane, z - Math.sin(yaw) * pilot.lane, yaw);
      pilot.goTo('landmark', car, terrain);
    });
  }

  step(dt: number, terrain: Terrain, collide: (car: VehiclePhysics) => void): void {
    if (!this.waiting) this.clock += dt;
    for (const racer of this.racers) {
      const { car, input, pilot, driver } = racer;
      if (car.flippedTime > 1.5) car.resetUpright();
      if (this.clock >= 0) this.manoeuvre(racer, terrain, dt);
      input.update(this.clock < 0 ? WAITING : driver?.drive(car, pilot, terrain, dt) ?? pilot.keys(car, terrain, dt), car.forwardSpeed, dt);
      if (this.clock >= 0 && racer.boosting > 0 && car.groundedWheels > 2) car.velocity.addScaledVector(car.forward, c.boostPush * dt);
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

  /** Still waiting for the go-ahead, or for one of the cars to be told how to race. */
  get waiting(): boolean {
    return this.clock < 0 && (this.held || !this.racers.every((racer) => racer.ready));
  }

  /** Before the start, after a car has obeyed `command`: is that a way to race? Returns false if it would not head for the finish. */
  prepare(racer: Racer, command: Command, terrain: Terrain): boolean {
    const { car, pilot } = racer;
    if (pilot.mode === 'driving' && pilot.destination === 'landmark') {
      racer.ready ||= PLAN.some((slot) => command[slot] !== 'none');
      return true;
    }
    pilot.backwards = false;
    pilot.goTo('landmark', car, terrain);
    racer.ready = false;
    return false;
  }

  /** Try a racing move. Returns what the car says about it. */
  use(tactic: Tactic, racer: Racer, terrain: Terrain): string {
    const ahead = this.lead(racer);
    const early = this.clock < 0;
    if (tactic === 'boost' && early && racer.boosting > 0) return "but I'm already set to boost";
    if (tactic === 'boost' && racer.boosts < 1) return 'but I have no boosts left';
    if (tactic === 'overtake' && ahead > c.level) return "but I'm already in front";
    if (tactic === 'overtake' && ahead < -c.passReach) return "but they're too far ahead to pass, so catch up first";
    if (tactic === 'block' && ahead < -c.level) return 'but I can only block from in front';

    const { car, pilot } = racer;
    if (pilot.mode !== 'driving' || pilot.destination !== 'landmark' || pilot.backwards) {
      pilot.backwards = false;
      pilot.goTo('landmark', car, terrain);
    }
    if (tactic === 'boost') {
      racer.boosts--;
      racer.boosting = c.boostFor;
      return `boosting${early ? ' off the line' : ''}, ${racer.boosts || 'none'} left`;
    }
    racer.passing = tactic === 'overtake' ? c.passFor : 0;
    racer.blocking = tactic === 'block' ? c.blockFor : 0;
    if (tactic === 'block') return ahead > c.level ? 'blocking the way' : "blocking once I'm in front";
    // Go for whichever side the other car leaves open.
    const other = this.rivalOf(racer);
    racer.lane = side(other.car, terrain) > 0 ? -c.lane : c.lane;
    return 'going for the overtake';
  }

  rivalOf(racer: Racer): Racer {
    return this.racers[0] === racer ? this.racers[1] : this.racers[0];
  }

  /** Metres in front of the other car, negative when behind. */
  private lead(racer: Racer): number {
    return racer.car.position.z - this.rivalOf(racer).car.position.z;
  }

  private manoeuvre(racer: Racer, terrain: Terrain, dt: number): void {
    const { pilot } = racer;
    racer.boosting = Math.max(racer.boosting - dt, 0);
    racer.passing = this.lead(racer) > c.passClear ? 0 : Math.max(racer.passing - dt, 0);
    // Side by side there is nothing to block yet, and moving over would only ram the other car.
    const inFront = this.lead(racer) > c.level;
    racer.blocking = this.lead(racer) < -c.level ? 0 : Math.max(racer.blocking - (inFront ? dt : 0), 0);
    if (racer.blocking > 0 && inFront) racer.lane = clamp(side(this.rivalOf(racer).car, terrain), -c.lane, c.lane);
    else if (racer.passing <= 0) racer.lane = racer.home;
    pilot.rush = (racer.boosting > 0 ? c.boostSpeed : 0) + (racer.passing > 0 ? c.passSpeed : 0);
    pilot.lane += clamp(racer.lane - pilot.lane, -c.laneChange * dt, c.laneChange * dt);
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
