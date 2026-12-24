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
  readonly camera = new PerspectiveCamera(cameraConfig.chase.fov, 1, 0.2, 2600);
  mode: CameraMode = 'chase';
  /** Added to the chase camera by the environment. */
  framing = { height: 0, lookHeight: 0 };

  private arrival: { center: Vector3; angle: number; ease: number; scale: number } | null = null;
  /** Slow beauty shot of the parked car behind the title screen. */
  title = false;
  /** The cars of a race, the one to follow first, and which way the trail runs. `solo` ignores the others. */
  race: { cars: Object3D[]; yaw: number; solo: boolean } | null = null;
  /** Share of the screen's height, from the top, that message boxes cover. The view moves down to clear them. */
  covered = 0;
  /** The same from the bottom, for bets on phones and two rivals' thoughts on computers. The view moves up. */
  coveredBelow = 0;
  /** Share of the screen's width, from the left, for a phone on its side. The view moves right. */
  coveredLeft = 0;
  private aside = 0;
  private lowered = 0;
  private readonly raceView = { gap: 0, x: 0, y: 0, z: 0, yaw: 0, fresh: true };
  private titleTime = 0;
  private orbit: OrbitControls | null = null;
  private yaw = 0;
  private focusY = 0;
  private pull = 0;
  private slope = 0;
  private readonly forward = new Vector3();
  private readonly focus = new Vector3();
  private readonly low = new Vector3();
  private readonly high = new Vector3();
  private readonly reach = new Vector3();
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

  /** Pull back into a slow orbit around a point, further for bigger landmarks. Pass null to return to the car. */
  setArrival(center: Vector3 | null, scale = 1): void {
    if (!center) {
      this.arrival = null;
      return;
    }
    const { position } = this.camera;
    this.camera.getWorldDirection(this.look).multiplyScalar(14).add(position);
    this.arrival = { center, angle: Math.atan2(position.x - center.x, position.z - center.z), ease: 0, scale };
  }

  /** Upright phones get a wider view, or the trail would leave the screen in every bend. */
  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.zoom = Math.min(1, Math.max(cameraConfig.minZoom, aspect ** 0.65));
    this.camera.updateProjectionMatrix();
  }

  cycle(): void {
    this.mode = this.mode === 'chase' ? 'hood' : 'chase';
  }

  /** Jump straight to the car, with no swoop. */
  snap(car: Object3D): void {
    this.forward.set(0, 0, 1).applyQuaternion(car.quaternion);
    this.yaw = Math.atan2(this.forward.x, this.forward.z);
    this.focusY = car.position.y;
    this.raceView.fresh = true;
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
    this.clearBoxes(dt);
    if (this.orbit) {
      this.orbit.update();
      this.keepAboveGround(0.3);
      return;
    }
    if (this.title) {
      this.placeTitle(car, dt);
      return;
    }
    if (this.arrival) {
      this.placeArrival(this.arrival, dt);
      return;
    }
    if (this.race) {
      this.placeRace(this.race, dt);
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

  /** Slide the picture down so the car sits in the middle of what is left below the boxes. */
  private clearBoxes(dt: number): void {
    const driving = !this.orbit && !this.title && !this.arrival;
    const usual = this.race ? cameraConfig.race.screenY : cameraConfig.chase.screenY;
    // Below the race strip and above the boxes.
    const up = this.coveredBelow > 0 ? clamp((1.1 - this.coveredBelow) / 2 - usual, -0.32, 0) : 0;
    const want = !driving ? 0 : this.covered > 0 ? clamp((1 + this.covered - this.coveredBelow) / 2 - usual, -0.2, 0.32) : up;
    this.lowered = damp(this.lowered, want, 4, dt);
    this.aside = damp(this.aside, driving ? this.coveredLeft / 2 : 0, 4, dt);
    const { camera } = this;
    if (Math.abs(this.lowered) < 0.002 && this.aside < 0.002) camera.clearViewOffset();
    else camera.setViewOffset(camera.aspect, 1, -this.aside * camera.aspect, -this.lowered, camera.aspect, 1);
  }

  private placeTitle(car: Object3D, dt: number): void {
    const c = cameraConfig.title;
    this.titleTime += dt;
    this.forward.set(0, 0, 1).applyQuaternion(car.quaternion);
    const angle = Math.atan2(this.forward.x, this.forward.z) + c.angle + Math.sin(this.titleTime * c.speed) * c.sway;
    const { position } = this.camera;
    const wide = this.camera.aspect > 1;
    const distance = wide ? c.distance : c.distance * 1.5;
    position.set(car.position.x + Math.sin(angle) * distance, car.position.y + c.height, car.position.z + Math.cos(angle) * distance);
    this.keepAboveGround(0.8);
    this.look.copy(car.position).y += wide ? c.lookHeight : c.lookHeight - 2.2 / this.camera.zoom ** 2;
    this.camera.lookAt(this.look);
    // Slide the car out from behind the menu: right on wide screens, up on tall ones.
    if (wide) this.camera.rotateY(c.shift);
    this.camera.fov = c.fov;
    this.camera.updateProjectionMatrix();
  }

  private placeRace({ cars: [first, ...others], yaw, solo }: NonNullable<CameraRig['race']>, dt: number): void {
    const c = cameraConfig.race;
    const v = this.raceView;
    // How far the group reaches from the car in front, and the box round it.
    let gap = 0;
    const { low, high } = this;
    low.copy(first.position);
    high.copy(first.position);
    for (const { position } of solo ? [] : others) {
      const apart = first.position.distanceTo(position);
      // 1 = part of the group, 0 = out of reach.
      const near = 1 - smoothstep(c.gapFrom, c.gapTo, apart);
      gap = Math.max(gap, Math.min(apart, c.gapTo) * near);
      this.reach.copy(first.position).lerp(position, near);
      low.min(this.reach);
      high.max(this.reach);
    }
    const follow = v.fresh ? 1e6 : c.follow;
    v.gap = damp(v.gap, gap, follow, dt);
    v.x = damp(v.x, (low.x + high.x) / 2, v.fresh ? 1e6 : 7, dt);
    v.y = damp(v.y, (low.y + high.y) / 2, follow, dt);
    v.z = damp(v.z, (low.z + high.z) / 2, v.fresh ? 1e6 : 7, dt);
    v.yaw = v.fresh ? yaw : dampAngle(v.yaw, yaw, 2, dt);
    v.fresh = false;

    const distance = c.distance + v.gap * c.distancePerGap;
    this.camera.position.set(
      v.x - Math.sin(v.yaw) * distance, v.y + c.height + v.gap * c.heightPerGap, v.z - Math.cos(v.yaw) * distance,
    );
    this.keepAboveGround(2.5);
    this.look.set(v.x + Math.sin(v.yaw) * 3, v.y + 1, v.z + Math.cos(v.yaw) * 3);
    this.camera.lookAt(this.look);
    this.camera.fov = c.fov;
    this.camera.updateProjectionMatrix();
  }

  private placeArrival(a: { center: Vector3; angle: number; ease: number; scale: number }, dt: number): void {
    const c = cameraConfig.arrival;
    const { position } = this.camera;
    // Ramp the easing itself, so the move starts without a jerk.
    a.ease = damp(a.ease, c.ease, 0.8, dt);
    a.angle += c.orbitSpeed * dt;
    position.x = damp(position.x, a.center.x + Math.sin(a.angle) * c.radius * a.scale, a.ease, dt);
    position.z = damp(position.z, a.center.z + Math.cos(a.angle) * c.radius * a.scale, a.ease, dt);
    position.y = damp(position.y, a.center.y + c.height * a.scale, a.ease, dt);
    this.keepAboveGround(2);
    this.look.x = damp(this.look.x, a.center.x, a.ease, dt);
    this.look.y = damp(this.look.y, a.center.y + c.lookHeight * a.scale ** 2, a.ease, dt);
    this.look.z = damp(this.look.z, a.center.z, a.ease, dt);
    this.camera.lookAt(this.look);
    this.camera.fov = damp(this.camera.fov, c.fov, 1, dt);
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
      this.focus.y + c.height + this.framing.height - this.slope * distance * 0.6,
      this.focus.z - cos * distance,
    );
    this.keepAboveGround(c.clearance);
    this.look.set(
      this.focus.x + sin * c.lookAhead,
      this.focus.y + c.lookHeight + this.framing.lookHeight + this.slope * c.lookAhead,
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
