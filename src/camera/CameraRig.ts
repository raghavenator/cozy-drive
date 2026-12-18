import { type Object3D, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cameraConfig } from '../config/camera';
import { clamp, clamp01, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../core/math';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Ground } from '../world/Ground';
import { createGroundHit } from '../world/HeightGround';

export type CameraMode = 'chase' | 'hood';

/** Owns the camera: chase, hood and free-orbit photo mode. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(cameraConfig.chase.fov, 1, 0.1, 1500);
  mode: CameraMode = 'chase';

  private orbit: OrbitControls | null = null;
  private yaw = 0;
  private focusY = 0;
  private pull = 0;
  private slope = 0;
  private readonly forward = new Vector3();
  private readonly focus = new Vector3();
  private readonly look = new Vector3();
  private readonly smoothRotation = new Quaternion();
  private readonly level = new Quaternion();
  private readonly probe = new Vector3();
  private readonly down = new Vector3(0, -1, 0);
  private readonly hit = createGroundHit();

  constructor(
    private readonly dom: HTMLElement,
    private readonly ground: Ground,
  ) {}

  get photoMode(): boolean {
    return this.orbit !== null;
  }

  cycle(): void {
    this.mode = this.mode === 'chase' ? 'hood' : 'chase';
  }

  /** Jump straight to the car, with no swoop. */
  snap(car: Object3D): void {
    this.forward.set(0, 0, 1).applyQuaternion(car.quaternion);
    this.yaw = Math.atan2(this.forward.x, this.forward.z);
    this.focusY = car.position.y;
    this.pull = this.slope = 0;
    this.smoothRotation.copy(car.quaternion);
  }

  setPhotoMode(on: boolean, car: Object3D): void {
    if (!on) {
      this.orbit?.dispose();
      this.orbit = null;
      return;
    }
    if (this.mode === 'hood') {
      // Step outside, otherwise the orbit starts inside the car.
      this.forward.set(0, 0, 1).applyQuaternion(car.quaternion);
      this.camera.position.copy(car.position).addScaledVector(this.forward, -5);
      this.camera.position.y += 2;
    }
    this.orbit = new OrbitControls(this.camera, this.dom);
    this.orbit.target.copy(car.position);
    this.orbit.enableDamping = true;
    this.orbit.minDistance = 2;
    this.orbit.maxDistance = 60;
    this.orbit.maxPolarAngle = Math.PI * 0.56;
  }

  update(car: Object3D, physics: VehiclePhysics, dt: number): void {
    if (this.orbit) {
      this.orbit.update();
      this.keepAboveGround(0.3);
      return;
    }
    // Keep both cameras warm so switching never swoops.
    this.trackChase(car, physics, dt);
    this.smoothRotation.slerp(car.quaternion, 1 - Math.exp(-cameraConfig.hood.smoothing * dt));

    const fast = clamp01(Math.abs(physics.forwardSpeed) / cameraConfig.speedRef);
    const view = cameraConfig[this.mode];
    if (this.mode === 'chase') this.placeChase(car, fast);
    else this.placeHood(car, physics);

    this.camera.fov = damp(this.camera.fov, lerp(view.fov, view.fovAtSpeed, fast), cameraConfig.fovFollow, dt);
    this.camera.updateProjectionMatrix();
  }

  private trackChase(car: Object3D, physics: VehiclePhysics, dt: number): void {
    const c = cameraConfig.chase;
    this.forward.set(0, 0, 1).applyQuaternion(car.quaternion);
    // While tumbling the heading is meaningless, so hold still.
    if (physics.up.y > 0.3) {
      const heading = Math.atan2(this.forward.x, this.forward.z);
      const travel = Math.atan2(physics.velocity.x, physics.velocity.z);
      const slide = clamp(wrapAngle(travel - heading), -1, 1);
      const amount = c.driftFollow * smoothstep(4, 9, physics.forwardSpeed);
      this.yaw = dampAngle(this.yaw, heading + slide * amount, c.yawFollow, dt);
    }
    this.focusY = damp(this.focusY, car.position.y, c.heightFollow, dt);
    this.pull = damp(this.pull, clamp(physics.localAcceleration.z, -8, 8) * c.accelPull, 2.5, dt);
    this.slope = damp(this.slope, clamp(this.forward.y, -0.4, 0.4), 2, dt);
  }

  private placeChase(car: Object3D, fast: number): void {
    const c = cameraConfig.chase;
    const distance = c.distance + c.distanceAtSpeed * fast + this.pull;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.focus.set(car.position.x, this.focusY, car.position.z);
    // Follow about half the slope, so climbs show the hill and descents show the view.
    this.camera.position.set(
      this.focus.x - sin * distance,
      this.focus.y + c.height - this.slope * distance * 0.6,
      this.focus.z - cos * distance,
    );
    this.keepAboveGround(c.clearance);
    this.look.set(
      this.focus.x + sin * c.lookAhead,
      this.focus.y + c.lookHeight + this.slope * c.lookAhead,
      this.focus.z + cos * c.lookAhead,
    );
    this.camera.lookAt(this.look);
  }

  private placeHood(car: Object3D, physics: VehiclePhysics): void {
    const { shape, suspension } = physics.config;
    const [x, y, z] = shape.hoodCamera;
    this.camera.position.set(x, y - suspension.rideHeight, z).applyQuaternion(car.quaternion).add(car.position);

    // Blend toward a level view so bumps do not shake the horizon too much.
    this.forward.set(0, 0, 1).applyQuaternion(this.smoothRotation);
    this.level.setFromAxisAngle(UP, Math.atan2(this.forward.x, this.forward.z));
    this.camera.quaternion.slerpQuaternions(this.level, this.smoothRotation, cameraConfig.hood.tilt);
    // Cameras look down -Z and the car faces +Z.
    this.camera.quaternion.multiply(HALF_TURN);
  }

  private keepAboveGround(clearance: number): void {
    const p = this.camera.position;
    this.probe.set(p.x, p.y + 100, p.z);
    if (this.ground.raycast(this.probe, this.down, 400, this.hit)) {
      p.y = Math.max(p.y, this.hit.point.y + clearance);
    }
  }
}

const UP = new Vector3(0, 1, 0);
const HALF_TURN = new Quaternion().setFromAxisAngle(UP, Math.PI);
