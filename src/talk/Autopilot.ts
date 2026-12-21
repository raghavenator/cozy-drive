import { autopilotConfig as c } from '../config/autopilot';
import { raceConfig } from '../config/race';
import { clamp, wrapAngle } from '../core/math';
import type { Bend } from '../race/bends';
import type { DriveKeys } from '../vehicle/DriveInput';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Terrain } from '../world/Terrain';
import type { Command, Destination, Move } from './commands';
import { nextViewpoint } from './viewpoints';

type Mode = 'parked' | 'driving' | 'manual';
/** `run` counts the run-up to a drift, `time` the turn or slide itself. */
interface Manoeuvre { drift: boolean; side: number; time: number; run: number }

/** Follows the trail to a target, pressing the same pedals and wheel a player would. */
export class Autopilot {
  mode: Mode = 'parked';
  destination: Destination = 'landmark';
  /** Speed to aim for on a straight, m/s. */
  cruise = c.normal;
  /** Driving tail first. */
  backwards = false;
  /** Metres to keep to the left of the trail's middle. */
  lane = 0;
  /** Racing: bends that make the car slide if it enters them too fast. */
  bends: Bend[] = [];
  /** Seconds left of such a slide. */
  sliding = 0;
  private bend: Bend | undefined;
  private targetZ = 0;
  private stuck = 0;
  private recovering = 0;
  private moves: Manoeuvre[] = [];

  constructor(private readonly onArrive: (at: Destination) => void, private readonly onSlide: () => void = () => {}) {}

  reset(terrain: Terrain): void {
    this.mode = 'parked';
    this.destination = 'landmark';
    this.targetZ = terrain.goal.z;
    this.cruise = c.normal;
    this.backwards = false;
    this.bend = undefined;
    this.sliding = 0;
    this.moves = [];
    this.stuck = this.recovering = 0;
  }

  /** Set off for a place. False if the car is already there. */
  goTo(destination: Destination, car: VehiclePhysics, terrain: Terrain): boolean {
    this.destination = destination;
    this.targetZ = destination === 'start' ? 0 : destination === 'landmark' ? terrain.goal.z : nextViewpoint(terrain, car.position.z);
    if (this.distance(car, terrain) < c.arrive * 2) return false;
    this.setOff();
    return true;
  }

  /** Head for whichever end of the trail is behind the car. */
  turnBack(car: VehiclePhysics, terrain: Terrain): boolean {
    return this.goTo(car.forward.z > 0 ? 'start' : 'landmark', car, terrain);
  }

  /** Drive nose first or tail first, toward the end of the trail that lies that way. */
  drive(backwards: boolean, car: VehiclePhysics, terrain: Terrain): void {
    this.backwards = backwards;
    const ahead = car.forward.z > 0 !== backwards;
    // With no trail left that way, go to the other end instead.
    if (!this.goTo(ahead ? 'landmark' : 'start', car, terrain)) this.goTo(ahead ? 'start' : 'landmark', car, terrain);
  }

  /** Turn or drift, then carry on along the trail. */
  perform(move: Move, car: VehiclePhysics, terrain: Terrain): void {
    // Too close to where it was going: head for the far end, so there is room.
    if (this.distance(car, terrain) < c.moveRoom) this.goTo(car.position.z < terrain.goal.z / 2 ? 'landmark' : 'start', car, terrain);
    const side = move === 'left' || move === 'driftLeft' ? -1 : 1;
    this.moves = [];
    if (move === 'left' || move === 'right') this.moves.push({ drift: false, side, time: 0, run: 0 });
    else {
      this.backwards = false;
      const swings = move === 'drift' ? c.driftSwings : 1;
      for (let i = 0; i < swings; i++) this.moves.push({ drift: true, side: i % 2 ? -side : side, time: 0, run: 0 });
    }
    this.mode = 'driving';
    this.stuck = this.recovering = 0;
  }

  /** Carry on to the last target. False if the car is already there. */
  resume(car: VehiclePhysics, terrain: Terrain): boolean {
    if (this.distance(car, terrain) < c.arrive * 2) return false;
    this.setOff();
    return true;
  }

  private setOff(): void {
    this.mode = 'driving';
    this.moves = [];
    this.stuck = this.recovering = 0;
  }

  setSpeed(speed: Command['speed']): void {
    if (speed === 'none') return;
    const next = speed === 'slower' || speed === 'faster' ? this.cruise * c[speed] : c[speed];
    this.cruise = clamp(next, c.slowest, c.fastest);
  }

  keys(car: VehiclePhysics, terrain: Terrain, dt: number): DriveKeys {
    if (this.mode === 'manual') return { pedal: 0, steer: 0, handbrake: 0 };
    if (this.mode === 'parked') {
      const rolling = Math.abs(car.forwardSpeed) > 1.5;
      return { pedal: rolling ? -0.6 * Math.sign(car.forwardSpeed) : 0, steer: 0, handbrake: rolling ? 0 : 1 };
    }

    // Tail first, the same driver works with the pedals and the wheel swapped over.
    const way = this.backwards ? -1 : 1;
    const speed = car.forwardSpeed * way;
    const distance = this.distance(car, terrain);
    const { x, z } = car.position;
    const toGo = this.targetZ - z;
    const move = this.moves[0];
    if (!move && (distance < c.arrive || (Math.abs(toGo) < 3 && distance < 12))) {
      this.mode = 'parked';
      this.onArrive(this.destination);
      return { pedal: 0, steer: 0, handbrake: 0 };
    }

    // Aim at a point on the trail a little way ahead.
    const reach = c.lookAhead + Math.max(speed, 0) * c.lookAheadTime;
    const aimZ = z + clamp(toGo, -reach, reach);
    const aimX = terrain.route.xAt(aimZ) + (terrain.climb?.lineAt(aimZ) ?? 0) + this.laneAt(aimZ, terrain);
    const error = wrapAngle(Math.atan2(aimX - x, aimZ - z) - Math.atan2(car.forward.x * way, car.forward.z * way));
    const steer = clamp(-error * 3, -1, 1) * way;

    if (this.recovering > 0) {
      this.recovering -= dt;
      // Going the other way, the wheel has to turn the other way to swing the car round.
      return { pedal: -way, steer: -steer, handbrake: 0 };
    }

    if (this.slides(car, terrain, dt)) return { pedal: 0, steer: this.bend!.side * Math.sign(car.forward.z), handbrake: 1 };

    // Ease off for bends, for turning round and for the last few metres.
    const pace = this.bends.length ? racePace(this.cruise, terrain) : this.cruise;
    const top = Math.min(pace, terrain.climb ? c.climbLimit : Infinity, this.backwards ? c.reverseLimit : Infinity);
    const bend = Math.max(top * (1 - 1.1 * Math.min(Math.abs(error), 0.5)), 4);
    let want = Math.min(Math.abs(error) > 1.2 ? 5 : bend, Math.sqrt(5 * distance));

    this.stuck = Math.abs(speed) < 0.7 ? this.stuck + dt : 0;
    if (this.stuck > c.stuckAfter) {
      this.stuck = 0;
      this.recovering = c.reverseFor;
    }

    if (move) {
      if (this.step(move, speed, error, dt)) this.moves.shift();
      else if (!move.drift) return { pedal: this.pedalFor(c.turnSpeed, speed) * way, steer: move.side * c.turnWheel, handbrake: 0 };
      else if (move.time > 0) return { pedal: 1, steer: move.side, handbrake: 1 };
      else if (Math.abs(error) < 0.8) want = c.driftSpeed + 1.5;
    }
    return { pedal: this.pedalFor(want, speed) * way, steer, handbrake: 0 };
  }

  /** The next bend ahead, and how many seconds away it is, while the car is too fast for it. */
  danger(car: VehiclePhysics, terrain: Terrain): number | null {
    if (this.mode !== 'driving' || this.backwards || this.moves.length || car.forward.z < 0) return null;
    const limit = racePace(raceConfig.bendSpeed, terrain);
    if (Math.min(racePace(this.cruise, terrain), terrain.climb ? c.climbLimit : Infinity) <= limit) return null;
    const next = this.bends.find((b) => b.from > car.position.z);
    const away = next && (next.from - car.position.z) / Math.max(car.forwardSpeed, 1);
    return away !== undefined && away < raceConfig.warnAhead ? away : null;
  }

  /** True while the car slides out of a bend it took too fast. A drift or turn on purpose is safe. */
  private slides(car: VehiclePhysics, terrain: Terrain, dt: number): boolean {
    if (this.sliding > 0) {
      this.sliding -= dt;
      return true;
    }
    const { z } = car.position;
    const bend = this.bends.find((b) => z > b.from && z < b.to);
    if (bend === this.bend) return false;
    this.bend = bend;
    const tooFast = car.forwardSpeed > racePace(raceConfig.bendSpeed, terrain);
    if (!bend || !tooFast || this.moves.length) return false;
    this.sliding = terrain.climb ? raceConfig.slideForClimb : raceConfig.slideFor;
    this.onSlide();
    return true;
  }

  /** Move a turn or drift along. True once it is over. */
  private step(move: Manoeuvre, speed: number, error: number, dt: number): boolean {
    if (!move.drift) return (move.time += dt) > c.turnFor;
    // A drift needs speed and a straight car first. Start anyway if that takes too long.
    move.run += dt;
    if (move.time > 0 || (speed > c.driftSpeed && Math.abs(error) < 0.3) || move.run > 7) move.time += dt;
    return move.time > c.driftFor;
  }

  private pedalFor(want: number, speed: number): number {
    const short = want - speed;
    // Racing cars brake hard, so "slow down" works in time for the bend.
    if (this.bends.length && short < -0.3 && speed > 2) return Math.max(short * 0.5, -0.9);
    return short > 0 ? Math.min(short * 0.6, 1) : short < -1.5 && speed > 2 ? Math.max(short * 0.15, -0.6) : 0;
  }

  /** Boulders leave room for one car, so lanes close up beside them. */
  private laneAt(z: number, terrain: Terrain): number {
    let open = 1;
    for (const b of terrain.climb?.boulders ?? []) open = Math.min(open, clamp((Math.abs(z - b.z) - 8) / 14, 0, 1));
    return this.lane * open;
  }

  private distance(car: VehiclePhysics, terrain: Terrain): number {
    return Math.hypot(terrain.route.xAt(this.targetZ) + this.lane - car.position.x, this.targetZ - car.position.z);
  }
}

/** On a rocky climb race speeds are squeezed under the limit, so "fast" and "slower" still differ. */
function racePace(speed: number, terrain: Terrain): number {
  return terrain.climb ? c.climbLimit * Math.sqrt(speed / c.fast) : speed;
}
