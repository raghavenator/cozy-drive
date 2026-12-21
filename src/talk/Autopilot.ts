import { autopilotConfig as c } from '../config/autopilot';
import { clamp, wrapAngle } from '../core/math';
import type { DriveKeys } from '../vehicle/DriveInput';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Terrain } from '../world/Terrain';
import type { Command, Destination } from './commands';
import { nextViewpoint } from './viewpoints';

type Mode = 'parked' | 'driving' | 'manual';

/** Follows the trail to a target, pressing the same pedals and wheel a player would. */
export class Autopilot {
  mode: Mode = 'parked';
  destination: Destination = 'landmark';
  /** Speed to aim for on a straight, m/s. */
  cruise = c.normal;
  private targetZ = 0;
  private stuck = 0;
  private reversing = 0;

  constructor(private readonly onArrive: (at: Destination) => void) {}

  reset(terrain: Terrain): void {
    this.mode = 'parked';
    this.destination = 'landmark';
    this.targetZ = terrain.goal.z;
    this.cruise = c.normal;
    this.stuck = this.reversing = 0;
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

  /** Carry on to the last target. False if the car is already there. */
  resume(car: VehiclePhysics, terrain: Terrain): boolean {
    if (this.distance(car, terrain) < c.arrive * 2) return false;
    this.setOff();
    return true;
  }

  private setOff(): void {
    this.mode = 'driving';
    this.stuck = this.reversing = 0;
  }

  setSpeed(speed: Command['speed']): void {
    if (speed === 'none') return;
    const next = speed === 'slower' || speed === 'faster' ? this.cruise * c[speed] : c[speed];
    this.cruise = clamp(next, c.slowest, c.fastest);
  }

  keys(car: VehiclePhysics, terrain: Terrain, dt: number): DriveKeys {
    const speed = car.forwardSpeed;
    if (this.mode === 'manual') return { pedal: 0, steer: 0, handbrake: 0 };
    if (this.mode === 'parked') return { pedal: speed > 1.5 ? -0.6 : 0, steer: 0, handbrake: Math.abs(speed) > 1.5 ? 0 : 1 };

    const distance = this.distance(car, terrain);
    const { x, z } = car.position;
    const toGo = this.targetZ - z;
    if (distance < c.arrive || (Math.abs(toGo) < 3 && distance < 12)) {
      this.mode = 'parked';
      this.onArrive(this.destination);
      return { pedal: 0, steer: 0, handbrake: 0 };
    }

    // Aim at a point on the trail a little way ahead.
    const reach = c.lookAhead + Math.max(speed, 0) * c.lookAheadTime;
    const aimZ = z + clamp(toGo, -reach, reach);
    const aimX = terrain.route.xAt(aimZ) + (terrain.climb?.lineAt(aimZ) ?? 0);
    const error = wrapAngle(Math.atan2(aimX - x, aimZ - z) - Math.atan2(car.forward.x, car.forward.z));
    const steer = clamp(-error * 3, -1, 1);

    if (this.reversing > 0) {
      this.reversing -= dt;
      // Backwards, the wheel has to go the other way to swing the nose round.
      return { pedal: -1, steer: -steer, handbrake: 0 };
    }

    // Ease off for bends, for turning round and for the last few metres.
    const top = Math.min(this.cruise, terrain.climb ? c.climbLimit : Infinity);
    const bend = Math.max(top * (1 - 1.1 * Math.min(Math.abs(error), 0.5)), 4);
    const want = Math.min(Math.abs(error) > 1.2 ? 5 : bend, Math.sqrt(5 * distance));

    this.stuck = Math.abs(speed) < 0.7 ? this.stuck + dt : 0;
    if (this.stuck > c.stuckAfter) {
      this.stuck = 0;
      this.reversing = c.reverseFor;
    }
    const short = want - speed;
    const pedal = short > 0 ? Math.min(short * 0.6, 1) : short < -1.5 && speed > 2 ? Math.max(short * 0.15, -0.6) : 0;
    return { pedal, steer, handbrake: 0 };
  }

  private distance(car: VehiclePhysics, terrain: Terrain): number {
    return Math.hypot(terrain.route.xAt(this.targetZ) - car.position.x, this.targetZ - car.position.z);
  }
}
