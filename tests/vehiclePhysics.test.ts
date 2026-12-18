import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { SurfaceId } from '../src/config/surfaces';
import { vehicles } from '../src/vehicle';
import { DriveInput, type DriveKeys } from '../src/vehicle/DriveInput';
import { VehiclePhysics } from '../src/vehicle/VehiclePhysics';
import { HeightGround } from '../src/world/HeightGround';

const DT = 1 / 120;
const keys = (pedal = 0, steer = 0, handbrake = 0): DriveKeys => ({ pedal, steer, handbrake });

describe.each(vehicles)('$id', (config) => {
  const setup = (height: (x: number, z: number) => number = () => 0, surface: SurfaceId = 'grass') => {
    const car = new VehiclePhysics(config, new HeightGround(height, () => surface));
    const input = new DriveInput();
    let minUp = 1;
    const run = (seconds: number, k: DriveKeys, each?: () => void) => {
      for (let i = 0; i < seconds / DT; i++) {
        input.update(k, car.forwardSpeed, DT);
        car.step(DT, input);
        minUp = Math.min(minUp, car.up.y);
        each?.();
      }
    };
    return { car, run, minUp: () => minUp };
  };

  it('rests level at its ride height', () => {
    const { car, run } = setup();
    run(3, keys());
    expect(car.position.y).toBeCloseTo(config.suspension.rideHeight, 2);
    expect(car.up.y).toBeGreaterThan(0.9999);
    expect(car.velocity.length()).toBeLessThan(0.01);
    expect(car.groundedWheels).toBe(4);
  });

  it('settles softly after a drop', () => {
    const { car, run } = setup();
    car.position.y += 2;
    run(4, keys());
    expect(car.position.y).toBeCloseTo(config.suspension.rideHeight, 1);
    expect(car.velocity.length()).toBeLessThan(0.05);
  });

  it('reaches roughly its top speed in a straight line', () => {
    const { car, run } = setup(undefined, 'gravel');
    run(40, keys(1));
    expect(car.forwardSpeed).toBeGreaterThan(config.engine.topSpeed * 0.93);
    expect(car.forwardSpeed).toBeLessThan(config.engine.topSpeed * 1.02);
    expect(Math.abs(car.position.x)).toBeLessThan(0.5);
  });

  it('turns left with the left key and right with the right key', () => {
    for (const steer of [-1, 1]) {
      const { car, run } = setup();
      run(2, keys(1));
      run(1, keys(1, steer));
      // +X is left when facing +Z.
      expect(Math.sign(car.forward.x)).toBe(-steer);
    }
  });

  it('holds full lock at top speed without tipping or spinning', () => {
    const { car, run, minUp } = setup();
    run(15, keys(1));
    let worstSlide = 0;
    run(8, keys(1, 1), () => {
      worstSlide = Math.max(worstSlide, Math.abs(Math.atan2(car.velocity.dot(car.left), car.forwardSpeed)));
    });
    expect(minUp()).toBeGreaterThan(0.96);
    expect(worstSlide).toBeLessThan(0.3);
  });

  it('survives hard left-right flicks at speed', () => {
    const { car, run, minUp } = setup();
    run(12, keys(1));
    for (let i = 0; i < 8; i++) run(0.6, keys(1, i % 2 ? 1 : -1));
    run(2, keys(1));
    expect(minUp()).toBeGreaterThan(0.95);
    expect(Math.abs(car.angularVelocity.y)).toBeLessThan(0.1);
  });

  it('brakes to a stop, then reverses', () => {
    const { car, run } = setup();
    run(6, keys(1));
    const speed = car.forwardSpeed;
    let stopped = 0;
    let t = 0;
    run(8, keys(-1), () => {
      t += DT;
      if (!stopped && car.forwardSpeed < 0.1) stopped = t;
    });
    expect(stopped).toBeGreaterThan(0.5);
    expect(stopped).toBeLessThan(speed / config.engine.braking + 1);
    expect(car.forwardSpeed).toBeLessThan(-config.engine.reverseSpeed * 0.85);
  });

  it('slides on the handbrake, then recovers', () => {
    const { car, run, minUp } = setup();
    run(5, keys(1));
    let slide = 0;
    run(1.1, keys(0, 1, 1), () => {
      slide = Math.max(slide, Math.abs(Math.atan2(car.velocity.dot(car.left), car.forwardSpeed)));
    });
    run(3, keys(1));
    expect(slide).toBeGreaterThan(0.25);
    expect(slide).toBeLessThan(1.5);
    expect(minUp()).toBeGreaterThan(0.9);
    expect(Math.abs(car.velocity.dot(car.left))).toBeLessThan(0.5);
    expect(car.forwardSpeed).toBeGreaterThan(4);
  });

  it('stays parked on a slope', () => {
    const { car, run } = setup((x, z) => z * 0.25 + x * 0.1);
    run(2, keys());
    const start = car.position.clone();
    run(10, keys());
    expect(car.position.distanceTo(start)).toBeLessThan(0.1);
  });

  it('climbs a steep hill', () => {
    const { car, run } = setup((_x, z) => Math.max(0, z - 20) * 0.45);
    run(12, keys(1));
    expect(car.position.y).toBeGreaterThan(20);
    expect(car.forwardSpeed).toBeGreaterThan(6);
  });

  it('carries speed over ordinary bumps', () => {
    const { car, run, minUp } = setup((x, z) => 0.12 * Math.sin(z * 0.45) + 0.06 * Math.sin(x * 0.7 + z * 0.2));
    run(20, keys(1));
    expect(minUp()).toBeGreaterThan(0.95);
    expect(car.forwardSpeed).toBeGreaterThan(config.engine.topSpeed * 0.75);
  });

  it('stays upright over huge whoops at full throttle', () => {
    const { car, run, minUp } = setup((x, z) => 0.35 * Math.sin(z * 0.45) + 0.15 * Math.sin(x * 0.7 + z * 0.2));
    run(20, keys(1));
    expect(minUp()).toBeGreaterThan(0.8);
    expect(car.forwardSpeed).toBeGreaterThan(8);
  });

  it('keeps some control on ice', () => {
    const { car, run, minUp } = setup(undefined, 'ice');
    run(8, keys(1));
    run(4, keys(1, 1));
    expect(minUp()).toBeGreaterThan(0.97);
    expect(car.forwardSpeed).toBeGreaterThan(5);
  });

  it('rests on its roof without sinking, then R puts it back on its wheels', () => {
    const { car, run } = setup();
    car.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI));
    car.position.y = 1.5;
    run(4, keys());
    expect(car.position.y).toBeGreaterThan(0.3);
    if (car.up.y < 0.35) expect(car.flippedTime).toBeGreaterThan(0.5);
    car.resetUpright();
    run(4, keys());
    expect(car.up.y).toBeGreaterThan(0.999);
    expect(car.position.y).toBeCloseTo(config.suspension.rideHeight, 1);
  });
});
