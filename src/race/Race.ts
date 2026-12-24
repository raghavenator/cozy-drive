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
  /** The car it is trying to pass. */
  target: Racer | null;
  /** Seconds before it may change sides again because of traffic. */
  settled: number;
}

/** The same car with the shared race engine and tyres. */
export function raceCar(config: VehicleConfig): VehicleConfig {
  return { ...config, engine: { ...config.engine, ...c.engine }, tyres: { ...config.tyres, allTerrain: c.allTerrain } };
}

/** Two to four cars on one trail: waiting for instructions, countdown, racing moves, bumping and who won. No drawing here. */
export class Race {
  readonly racers: readonly Racer[];
  /** Seconds since the start, negative before it. Stands still until both cars are ready. */
  clock = -c.countdown;
  /** Stands at the start until this is cleared, so there is time to place bets. */
  held = false;
  /** Finished, in order. */
  readonly finished: Racer[] = [];

  constructor(cars: VehiclePhysics[]) {
    this.racers = cars.map((car) => ({
      car, input: new DriveInput(), driver: null, ready: false, self: false, time: null, boosts: 0, boosting: 0, passing: 0, blocking: 0, home: 0, lane: 0,
      target: null, settled: 0, pilot: new Autopilot(() => {}, c.speeds),
    }));
  }

  /** `grid` gives each car its place at the start: 0 and 1 in the front row, 2 and 3 behind them. */
  start(terrain: Terrain, z = 0, grid = this.racers.map((_, i) => i)): void {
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
      racer.target = null;
      racer.settled = 0;
      racer.home = racer.lane = pilot.lane = grid[i] % 2 ? -c.lane : c.lane;
      const at = z - Math.floor(grid[i] / 2) * c.row;
      car.placeAt(route.xAt(at) + Math.cos(yaw) * pilot.lane, at - Math.sin(yaw) * pilot.lane, yaw);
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
    this.racers.forEach(({ car }, i) => {
      for (let j = i + 1; j < this.racers.length; j++) bump(car, this.racers[j].car);
    });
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
    const passed = this.toPass(racer);
    const early = this.clock < 0;
    if (tactic === 'boost' && early && racer.boosting > 0) return "but I'm already set to boost";
    if (tactic === 'boost' && racer.boosts < 1) return 'but I have no boosts left';
    if (tactic === 'overtake' && !passed) return "but I'm already in front";
    if (tactic === 'overtake' && this.lead(racer, passed!) < -c.passReach) return "but they're too far ahead to pass, so catch up first";
    const chaser = this.toBlock(racer);
    if (tactic === 'block' && !chaser) return 'but I can only block from in front';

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
    if (tactic === 'block') return this.lead(racer, chaser!) > c.level ? 'blocking the way' : "blocking once I'm in front";
    // Go for whichever side the other car leaves open.
    racer.target = passed;
    racer.lane = side(passed!.car, terrain) > 0 ? -c.lane : c.lane;
    return 'going for the overtake';
  }

  /** The car that matters most to this one: the one just ahead or, for the leader, the one just behind. */
  rivalOf(racer: Racer): Racer {
    return (this.nearest(racer, (lead) => lead < 0) ?? this.nearest(racer, () => true))!;
  }

  /** Metres in front of another car, negative when behind. */
  lead(racer: Racer, other: Racer): number {
    return racer.car.position.z - other.car.position.z;
  }

  /** The closest car of those that fit. Cars that are home only count when nobody else is left. */
  private nearest(racer: Racer, fits: (lead: number) => boolean): Racer | null {
    let best: Racer | null = null;
    const far = (other: Racer) => Math.abs(this.lead(racer, other)) + (other.time === null ? 0 : 1e6);
    for (const other of this.racers) {
      if (other !== racer && fits(this.lead(racer, other)) && (!best || far(other) < far(best))) best = other;
    }
    return best;
  }

  /** Whom an overtake would be about: the car just ahead, or else one alongside. */
  private toPass(racer: Racer): Racer | null {
    return this.nearest(racer, (lead) => lead < 0) ?? this.nearest(racer, (lead) => lead <= c.level);
  }

  /** Whom a block would be about: the car just behind, or else one alongside. */
  private toBlock(racer: Racer): Racer | null {
    return this.nearest(racer, (lead) => lead > 0) ?? this.nearest(racer, (lead) => lead >= -c.level);
  }

  /** Stuck behind another car with the other side free: move over. */
  private avoidTraffic(racer: Racer, terrain: Terrain): void {
    const inLane = (other: Racer, lane: number) => Math.abs(side(other.car, terrain) - lane) < c.lane;
    const others = this.racers.filter((other) => other !== racer);
    const stuck = others.some((other) => {
      const gap = -this.lead(racer, other);
      return gap > 0 && gap < c.traffic.ahead && inLane(other, racer.home) && other.car.forwardSpeed < racer.car.forwardSpeed + 0.5;
    });
    if (!stuck || others.some((other) => Math.abs(this.lead(racer, other)) < c.traffic.gap && inLane(other, -racer.home))) return;
    racer.home = -racer.home;
    racer.settled = c.traffic.stay;
  }

  private manoeuvre(racer: Racer, terrain: Terrain, dt: number): void {
    const { pilot } = racer;
    racer.boosting = Math.max(racer.boosting - dt, 0);
    racer.settled = Math.max(racer.settled - dt, 0);
    if (this.racers.length > 2 && !racer.settled && racer.passing <= 0 && racer.blocking <= 0) this.avoidTraffic(racer, terrain);
    racer.passing = this.lead(racer, racer.target ?? this.rivalOf(racer)) > c.passClear ? 0 : Math.max(racer.passing - dt, 0);
    // Side by side there is nothing to block yet, and moving over would only ram the other car.
    const chaser = this.toBlock(racer);
    const inFront = chaser !== null && this.lead(racer, chaser) > c.level;
    racer.blocking = !chaser ? 0 : Math.max(racer.blocking - (inFront ? dt : 0), 0);
    if (racer.blocking > 0 && inFront) racer.lane = clamp(side(chaser.car, terrain), -c.lane, c.lane);
    else if (racer.passing <= 0) racer.lane = racer.home;
    pilot.rush = (racer.boosting > 0 ? c.boostSpeed : 0) + (racer.passing > 0 ? c.passSpeed : 0);
    pilot.lane += clamp(racer.lane - pilot.lane, -c.laneChange * dt, c.laneChange * dt);
  }

  /** The car further along the trail. */
  get leader(): Racer {
    return this.standings[0];
  }

  /** From first to last: those that are home, then the rest by how far they are. */
  get standings(): Racer[] {
    const left = this.racers.filter(({ time }) => time === null).sort((a, b) => b.car.position.z - a.car.position.z);
    return [...this.finished, ...left];
  }

  /** Everyone is home, or the rest have had long enough. */
  get over(): boolean {
    const first = this.finished[0];
    return this.finished.length === this.racers.length || (first !== undefined && this.clock - first.time! > c.graceTime);
  }
}
