import { Quaternion, Vector3 } from 'three';
import { drivingConfig } from '../config/driving';
import { surfaces, type SurfaceId } from '../config/surfaces';
import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import type { Ground } from '../world/Ground';
import { createGroundHit } from '../world/HeightGround';
import type { DriveKeys } from './DriveInput';
import type { VehicleConfig } from './types';

export interface WheelState {
  readonly front: boolean;
  /** +1 left, -1 right. */
  readonly side: number;
  grounded: boolean;
  /** Wheel centre relative to the centre of mass, along body up. */
  hubY: number;
  prevHubY: number;
  spin: number;
  prevSpin: number;
  spinRate: number;
  /** Sideways sliding speed in m/s. Drives dust, tracks and tyre sound later. */
  slip: number;
  surface: SurfaceId;
  /** Where the tyre meets the ground, and which way that ground faces. */
  readonly contact: Vector3;
  readonly normal: Vector3;
}

interface ResetMove {
  time: number;
  from: Vector3;
  to: Vector3;
  qFrom: Quaternion;
  qTo: Quaternion;
}

const WORLD_UP = new Vector3(0, 1, 0);

/**
 * Arcade car: one rigid body on four suspension rays. Axes are +Z forward,
 * +X left, +Y up, with the origin at the centre of mass. Config is read every
 * step, so debug panel edits apply immediately.
 */
export class VehiclePhysics {
  readonly position = new Vector3();
  readonly quaternion = new Quaternion();
  readonly velocity = new Vector3();
  readonly angularVelocity = new Vector3();
  readonly prevPosition = new Vector3();
  readonly prevQuaternion = new Quaternion();

  readonly forward = new Vector3(0, 0, 1);
  readonly left = new Vector3(1, 0, 0);
  readonly up = new Vector3(0, 1, 0);

  readonly wheels: WheelState[] = [
    { front: true, side: 1 },
    { front: true, side: -1 },
    { front: false, side: 1 },
    { front: false, side: -1 },
  ].map((w) => ({
    ...w,
    grounded: false,
    hubY: 0,
    prevHubY: 0,
    spin: 0,
    prevSpin: 0,
    spinRate: 0,
    slip: 0,
    surface: 'grass' as SurfaceId,
    contact: new Vector3(),
    normal: new Vector3(0, 1, 0),
  }));

  /** Signed m/s along the car's nose. */
  forwardSpeed = 0;
  /** Front wheel angle in radians, positive = left. */
  steerAngle = 0;
  /** Acceleration in car axes (left, up, forward), m/s². */
  readonly localAcceleration = new Vector3();
  braking = false;
  reversing = false;
  groundedWheels = 0;
  /** Seconds spent tipped over. The UI uses this to suggest R. */
  flippedTime = 0;

  private reset: ResetMove | null = null;

  // Scratch values, reused to avoid per-step garbage.
  private readonly force = new Vector3();
  private readonly torque = new Vector3();
  private readonly hit = createGroundHit();
  private readonly v1 = new Vector3();
  private readonly v2 = new Vector3();
  private readonly v3 = new Vector3();
  private readonly down = new Vector3();
  private readonly arm = new Vector3();
  private readonly pointVelocity = new Vector3();
  private readonly wheelForward = new Vector3();
  private readonly wheelLeft = new Vector3();
  private readonly lastVelocity = new Vector3();
  private readonly groundNormal = new Vector3(0, 1, 0);
  private readonly qTemp = new Quaternion();

  constructor(
    public config: VehicleConfig,
    private readonly ground: Ground,
  ) {
    this.placeAt(0, 0, 0);
  }

  get isResetting(): boolean {
    return this.reset !== null;
  }

  /** Put the car at rest on the ground. Yaw 0 faces +Z. */
  placeAt(x: number, z: number, yaw: number): void {
    this.reset = null;
    this.restPose(x, z, yaw, 0, this.position, this.quaternion);
    this.settle();
    this.prevPosition.copy(this.position);
    this.prevQuaternion.copy(this.quaternion);
    for (const w of this.wheels) {
      w.hubY = w.prevHubY = this.config.shape.wheelRadius - this.config.suspension.rideHeight;
      w.spinRate = 0;
    }
  }

  /** Gently lift the car, turn it upright and set it back down. */
  resetUpright(): void {
    if (this.reset) return;
    this.updateAxes();
    // On its nose the forward vector has no heading, so use the roof direction instead.
    const heading = Math.abs(this.forward.y) < 0.95 ? this.forward : this.up;
    const yaw = Math.atan2(heading.x, heading.z);
    const { x, z } = this.position;
    const to = new Vector3();
    const qTo = new Quaternion();
    this.restPose(x, z, yaw, drivingConfig.reset.dropHeight, to, qTo);
    this.reset = { time: 0, from: this.position.clone(), to, qFrom: this.quaternion.clone(), qTo };
    this.settle();
  }

  /** Softly push the car away from a solid circle, such as a tree trunk. Never damages or stops it dead. */
  pushFrom(x: number, z: number, radius: number): void {
    if (this.reset) return;
    const { shape } = this.config;
    const half = shape.width / 2;
    for (const end of [1, -1]) {
      const armX = this.forward.x * end * (shape.wheelbase / 2 + 0.1);
      const armZ = this.forward.z * end * (shape.wheelbase / 2 + 0.1);
      const dx = this.position.x + armX - x;
      const dz = this.position.z + armZ - z;
      const distance = Math.hypot(dx, dz);
      const overlap = radius + half - distance;
      if (overlap <= 0 || distance < 1e-3) continue;

      const nx = dx / distance;
      const nz = dz / distance;
      this.position.x += nx * overlap * 0.4;
      this.position.z += nz * overlap * 0.4;
      const closing = -(this.velocity.x * nx + this.velocity.z * nz);
      if (closing <= 0) continue;
      this.velocity.x += nx * closing * 0.4;
      this.velocity.z += nz * closing * 0.4;
      // Glance off: turn the nose away from the trunk.
      this.angularVelocity.y += (armZ * nx - armX * nz) * closing * 0.12;
    }
  }

  step(dt: number, drive: DriveKeys): void {
    this.prevPosition.copy(this.position);
    this.prevQuaternion.copy(this.quaternion);
    for (const w of this.wheels) {
      w.prevHubY = w.hubY;
      w.prevSpin = w.spin;
    }
    if (this.reset) {
      this.stepReset(this.reset, dt);
      return;
    }

    const { mass, engine } = this.config;
    const { gravity, assists } = drivingConfig;
    this.updateAxes();
    this.lastVelocity.copy(this.velocity);
    this.force.set(0, -gravity * mass, 0);
    this.torque.set(0, 0, 0);

    const speed = this.velocity.dot(this.forward);
    this.forwardSpeed = speed;
    this.updateSteering(drive.steer, speed, drive.handbrake);

    // The pedal brakes while moving the other way, then drives.
    const pedal = drive.pedal;
    const opposing = pedal > 0 ? speed < -0.6 : speed > 0.6;
    this.braking = pedal !== 0 && opposing;
    this.reversing = pedal < 0 && !opposing;
    const brake = this.braking ? Math.abs(pedal) * engine.braking : 0;
    const driveAccel = this.braking ? 0 : this.engineAcceleration(pedal, speed);

    this.groundedWheels = 0;
    this.groundNormal.set(0, 0, 0);
    for (const wheel of this.wheels) this.stepWheel(wheel, driveAccel, brake, drive.handbrake, dt);

    if (this.groundedWheels > 0) {
      this.groundNormal.normalize();
      this.applyGroundAssists(pedal, speed, drive.handbrake);
    } else {
      // Airborne: ease back to level so landings are soft.
      this.v1.crossVectors(this.up, WORLD_UP).multiplyScalar(assists.airUpright);
      this.v1.addScaledVector(this.angularVelocity, -assists.airDamping);
      this.addAngularAcceleration(this.v1);
    }

    this.collideBody();
    this.integrate(dt);

    this.v1.subVectors(this.velocity, this.lastVelocity).divideScalar(dt);
    this.localAcceleration.set(this.v1.dot(this.left), this.v1.dot(this.up), this.v1.dot(this.forward));
    this.flippedTime = this.up.y < 0.35 && this.velocity.lengthSq() < 4 ? this.flippedTime + dt : 0;
  }

  /** Where the car sits at rest, tilted to match the ground. */
  private restPose(x: number, z: number, yaw: number, lift: number, pos: Vector3, quat: Quaternion): void {
    pos.set(x, lift + this.config.suspension.rideHeight, z);
    quat.setFromAxisAngle(WORLD_UP, yaw);
    if (!this.ground.raycast(this.v1.set(x, 1000, z), this.v2.set(0, -1, 0), 2000, this.hit)) return;
    const { point, normal } = this.hit;
    pos.copy(point).addScaledVector(normal, lift + this.config.suspension.rideHeight);
    quat.premultiply(this.qTemp.setFromUnitVectors(WORLD_UP, normal));
  }

  private settle(): void {
    this.velocity.set(0, 0, 0);
    this.angularVelocity.set(0, 0, 0);
    this.localAcceleration.set(0, 0, 0);
    this.forwardSpeed = this.steerAngle = this.flippedTime = 0;
    this.braking = this.reversing = false;
    this.updateAxes();
  }

  private updateAxes(): void {
    this.forward.set(0, 0, 1).applyQuaternion(this.quaternion);
    this.left.set(1, 0, 0).applyQuaternion(this.quaternion);
    this.up.set(0, 1, 0).applyQuaternion(this.quaternion);
  }

  private stepReset(r: ResetMove, dt: number): void {
    r.time += dt;
    const t = clamp01(r.time / drivingConfig.reset.duration);
    const ease = smoothstep(0, 1, t);
    this.position.lerpVectors(r.from, r.to, ease);
    // Arc upward, higher for bigger flips, so the roof clears the ground.
    this.position.y += Math.sin(Math.PI * t) * (0.3 + 0.4 * r.qFrom.angleTo(r.qTo));
    this.quaternion.slerpQuaternions(r.qFrom, r.qTo, ease);
    if (t >= 1) this.reset = null;
    this.updateAxes();
  }

  private updateSteering(steer: number, speed: number, handbrake: number): void {
    const { steering, shape } = this.config;
    const { assists } = drivingConfig;
    const lock = (steering.maxAngle * Math.PI) / 180;
    // The angle that gives the requested cornering force at this speed.
    const fast = Math.atan((shape.wheelbase * steering.cornering) / Math.max(speed * speed, 0.01));
    // The handbrake allows more lock, so a tap swings the tail out promptly.
    let angle = -steer * Math.min(lock, fast * (1 + handbrake * assists.handbrakeSteer));

    if (speed > 4) {
      const slide = Math.atan2(this.velocity.dot(this.left), speed);
      const past = Math.sign(slide) * Math.max(0, Math.abs(slide) - assists.counterSteerDeadzone);
      angle += past * assists.counterSteer;
    }
    this.steerAngle = clamp(angle, -lock, lock);
  }

  private engineAcceleration(pedal: number, speed: number): number {
    const { engine } = this.config;
    const coast = -engine.coasting * clamp(speed, -1, 1);
    if (pedal === 0) return coast;
    const top = pedal > 0 ? engine.topSpeed : engine.reverseSpeed;
    const ratio = clamp(Math.abs(speed) / top, 0, 1.5);
    const push = pedal * engine.acceleration * (1 - ratio * ratio);
    return push + coast * (1 - Math.abs(pedal));
  }

  private stepWheel(w: WheelState, driveAccel: number, brake: number, handbrake: number, dt: number): void {
    const { suspension: sus, tyres, shape, mass, body } = this.config;
    const { gravity } = drivingConfig;
    const share = mass / 4;

    const omega = 2 * Math.PI * sus.stiffness;
    const spring = share * omega * omega;
    const damper = 2 * sus.damping * share * omega;
    const droop = gravity / (omega * omega);
    const maxLength = sus.travel + droop;
    // The anchor is where the hub sits with the suspension fully compressed.
    const anchorY = shape.wheelRadius - sus.rideHeight + sus.travel;

    // Start well above the anchor so a wheel never begins under the ground.
    const lift = 1;
    this.v1
      .set((w.side * shape.track) / 2, anchorY + lift, (w.front ? 0.5 : -0.5) * shape.wheelbase)
      .applyQuaternion(this.quaternion)
      .add(this.position);
    this.down.copy(this.up).negate();
    w.grounded = this.ground.raycast(this.v1, this.down, lift + maxLength + shape.wheelRadius, this.hit);

    if (!w.grounded) {
      w.hubY = lerp(w.hubY, anchorY - maxLength, 1 - Math.exp(-12 * dt));
      w.spinRate += (driveAccel * 0.6 * dt) / shape.wheelRadius;
      w.spinRate *= Math.exp(-(0.4 + handbrake * 12) * dt);
      w.spin += w.spinRate * dt;
      w.slip = 0;
      return;
    }

    this.groundedWheels++;
    const normal = this.hit.normal;
    this.groundNormal.add(normal);
    w.surface = this.hit.surface;
    w.contact.copy(this.hit.point);
    w.normal.copy(normal);
    const surface = surfaces[w.surface];
    const { allTerrain } = this.config.tyres;

    const length = this.hit.distance - lift - shape.wheelRadius;
    w.hubY = anchorY - Math.max(length, -0.04);

    this.arm.subVectors(this.hit.point, this.position);
    this.pointVelocity.crossVectors(this.angularVelocity, this.arm).add(this.velocity);

    // Suspension
    let load = spring * (maxLength - length) - damper * this.pointVelocity.dot(normal);
    if (length < 0) load += spring * 5 * -length;
    load = clamp(load, 0, share * gravity * 8);
    this.applyForceAt(this.v1.copy(normal).multiplyScalar(load), this.arm);

    // Tyre axes on the ground plane
    const steer = w.front ? this.steerAngle : 0;
    this.wheelForward
      .copy(this.forward)
      .multiplyScalar(Math.cos(steer))
      .addScaledVector(this.left, Math.sin(steer));
    this.wheelForward.addScaledVector(normal, -this.wheelForward.dot(normal)).normalize();
    this.wheelLeft.crossVectors(normal, this.wheelForward);
    const along = this.pointVelocity.dot(this.wheelForward);
    const across = this.pointVelocity.dot(this.wheelLeft);

    // Blending in the resting load keeps grip steady over bumps.
    const gripLoad = lerp(load, share * gravity, 0.5) * this.surfaceGrip(w.surface);

    let grip = w.front ? tyres.gripFront : tyres.gripRear;
    if (!w.front) grip *= lerp(1, tyres.handbrakeGrip, handbrake);
    const maxSide = Math.max(grip * gripLoad, 1);
    const side = -maxSide * Math.tanh((across * tyres.response * share) / maxSide);

    // Brakes fade to nothing at zero speed so stops are soft.
    const slowing = brake + (w.front ? 0 : handbrake * tyres.handbrakeBraking * 2) + surface.drag * (1 - allTerrain);
    const push = driveAccel * (1 - handbrake * 0.7) - clamp(along * 6, -1, 1) * slowing;
    const maxPush = Math.max(1.3 * gripLoad, 1);
    const lengthwise = clamp(push * share, -maxPush, maxPush);

    // Raising the point where tyre forces act limits roll and prevents tipping.
    this.arm.addScaledVector(this.up, -this.arm.dot(this.up) * (1 - body.rollInfluence));
    this.v1.copy(this.wheelForward).multiplyScalar(lengthwise).addScaledVector(this.wheelLeft, side);
    this.applyForceAt(this.v1, this.arm);

    const locked = w.front ? 0 : clamp01(handbrake * 1.4 - 0.3);
    w.spinRate = (along / shape.wheelRadius) * (1 - locked);
    w.spin += w.spinRate * dt;
    w.slip = across;
  }

  private applyGroundAssists(pedal: number, speed: number, handbrake: number): void {
    const { mass, shape, tyres } = this.config;
    const { gravity, assists } = drivingConfig;
    const contact = this.groundedWheels / 4;
    let surfaceGrip = 0;
    for (const w of this.wheels) surfaceGrip += this.surfaceGrip(w.surface) / 4;

    const climb = pedal * this.forward.y;
    if (climb > 0) {
      const push = climb * assists.hill * gravity * mass * contact * Math.sign(pedal);
      this.force.addScaledVector(this.forward, push);
    }

    // Parked: cancel gravity along the slope so the car never creeps.
    const still = this.velocity.lengthSq() < 0.25;
    if (pedal === 0 && still && this.groundedWheels >= 3 && this.groundNormal.y > 0.8) {
      this.v1.set(0, gravity, 0);
      this.v1.addScaledVector(this.groundNormal, -this.v1.dot(this.groundNormal));
      this.force.addScaledVector(this.v1, mass);
      this.force.addScaledVector(this.velocity, -mass * 4);
    }

    // Rotate at the rate the steering asks for, within what the surface can give.
    const limit = (gravity * tyres.gripFront * surfaceGrip) / Math.max(Math.abs(speed), 1);
    const wanted = clamp((speed * Math.tan(this.steerAngle)) / shape.wheelbase, -limit, limit);
    const error = wanted - this.angularVelocity.dot(this.up);
    const strength = assists.stability * contact * surfaceGrip * (1 - handbrake * 0.8);
    this.addAngularAcceleration(this.v1.copy(this.up).multiplyScalar(error * strength));
  }

  /** Springy contact at the corners of the body, for rollovers and hard landings. */
  private collideBody(): void {
    const { shape, suspension, mass } = this.config;
    const front = shape.bodyProfile[0][0];
    const rear = shape.bodyProfile[shape.bodyProfile.length - 1][0];
    let roof = 0;
    for (const point of shape.cabinProfile) roof = Math.max(roof, point[1]);

    for (let i = 0; i < 8; i++) {
      const top = (i & 4) !== 0;
      const halfWidth = top ? shape.cabinWidth / 2 - shape.cabinTaper : shape.width / 2;
      this.arm
        .set(
          i & 1 ? halfWidth : -halfWidth,
          (top ? roof : shape.sillHeight) - suspension.rideHeight,
          (i & 2 ? front : rear) * (top ? 0.5 : 1),
        )
        .applyQuaternion(this.quaternion);
      const probe = 3;
      this.v1.copy(this.arm).add(this.position);
      this.v1.y += probe;
      if (!this.ground.raycast(this.v1, this.v2.set(0, -1, 0), probe, this.hit)) continue;

      const normal = this.hit.normal;
      const depth = (probe - this.hit.distance) * normal.y;
      this.pointVelocity.crossVectors(this.angularVelocity, this.arm).add(this.velocity);
      const closing = this.pointVelocity.dot(normal);
      const press = clamp(mass * (220 * depth - 9 * closing), 0, mass * 40);
      this.v3.copy(this.pointVelocity).addScaledVector(normal, -closing);
      const slide = this.v3.length();
      const friction = Math.min(press * 0.35, slide * mass * 4);
      this.v1.copy(normal).multiplyScalar(press);
      if (slide > 1e-4) this.v1.addScaledVector(this.v3, -friction / slide);
      this.applyForceAt(this.v1, this.arm);
    }
  }

  private applyForceAt(force: Vector3, arm: Vector3): void {
    this.force.add(force);
    this.torque.add(this.v2.crossVectors(arm, force));
  }

  /** Surface grip, with part of any loss made up by all-terrain tyres. */
  private surfaceGrip(id: SurfaceId): number {
    const { grip } = surfaces[id];
    return grip + Math.max(1 - grip, 0) * this.config.tyres.allTerrain;
  }

  /** Inertia of a box the size of the car, in car axes. */
  private inertia(out: Vector3): Vector3 {
    const { mass, shape } = this.config;
    const length = shape.wheelbase * 1.5;
    const w2 = shape.width * shape.width;
    const l2 = length * length;
    return out.set(1.4 + l2, w2 + l2, 1.4 + w2).multiplyScalar(mass / 12);
  }

  /** Adds torque that produces the given world-space angular acceleration. Overwrites `accel`. */
  private addAngularAcceleration(accel: Vector3): void {
    this.qTemp.copy(this.quaternion).invert();
    accel.applyQuaternion(this.qTemp).multiply(this.inertia(this.v2)).applyQuaternion(this.quaternion);
    this.torque.add(accel);
  }

  private integrate(dt: number): void {
    this.velocity.addScaledVector(this.force, dt / this.config.mass);
    this.position.addScaledVector(this.velocity, dt);

    this.qTemp.copy(this.quaternion).invert();
    this.v1
      .copy(this.torque)
      .applyQuaternion(this.qTemp)
      .divide(this.inertia(this.v2))
      .applyQuaternion(this.quaternion);
    this.angularVelocity
      .addScaledVector(this.v1, dt)
      .multiplyScalar(Math.exp(-0.25 * dt))
      .clampLength(0, 6);

    const rate = this.angularVelocity.length();
    if (rate > 1e-6) {
      this.v1.copy(this.angularVelocity).divideScalar(rate);
      this.quaternion.premultiply(this.qTemp.setFromAxisAngle(this.v1, rate * dt)).normalize();
    }
    this.updateAxes();
  }
}
