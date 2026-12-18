import { drivingConfig } from '../config/driving';
import { approach, clamp01, lerp } from '../core/math';

export interface DriveKeys {
  /** +1 accelerate, -1 brake or reverse. */
  pedal: number;
  /** +1 right, -1 left. */
  steer: number;
  /** 0..1 */
  handbrake: number;
}

/** Turns on/off key presses into smooth pedal and wheel movement. */
export class DriveInput implements DriveKeys {
  pedal = 0;
  steer = 0;
  handbrake = 0;

  update(keys: DriveKeys, speed: number, dt: number): void {
    const c = drivingConfig.input;

    // Let go of the old pedal quickly, press the new one gently.
    const releasing = keys.pedal === 0 || keys.pedal * this.pedal < 0;
    this.pedal = approach(this.pedal, keys.pedal, (releasing ? c.throttleRelease : c.throttleAttack) * dt);

    const attack = lerp(c.steerAttack, c.steerAttackFast, clamp01(Math.abs(speed) / c.steerFastSpeed));
    const centring = keys.steer === 0 || keys.steer * this.steer < 0;
    this.steer = approach(this.steer, keys.steer, (centring ? Math.max(c.steerRelease, attack) : attack) * dt);

    this.handbrake = approach(
      this.handbrake, keys.handbrake, (keys.handbrake ? c.handbrakeAttack : c.handbrakeRelease) * dt,
    );
  }

  clear(): void {
    this.pedal = this.steer = this.handbrake = 0;
  }
}
