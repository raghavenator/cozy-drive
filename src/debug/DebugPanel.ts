import GUI from 'lil-gui';
import { cameraConfig } from '../config/camera';
import { drivingConfig } from '../config/driving';
import { surfaces } from '../config/surfaces';
import type { EnvironmentConfig } from '../environments/types';
import type { VehicleConfig } from '../vehicle/types';
import type { VehiclePhysics } from '../vehicle/VehiclePhysics';

export interface DebugHooks {
  physics: VehiclePhysics;
  /** Hour of day while the cycle runs. Setting it starts the cycle. */
  clock: { hour: number };
  goHome(): void;
  nearGoal(): void;
  rebuild(): void;
  applyLook(): void;
  env: EnvironmentConfig;
}

/** Live tuning panel. It edits the config objects directly, so changes apply at once. */
export class DebugPanel {
  private readonly gui = new GUI({ title: 'Tuning', width: 320 });
  private readonly readout = { fps: 60, wheelsDown: 4, slideDegrees: 0 };
  private visible = false;

  constructor(private readonly hooks: DebugHooks) {
    const { gui } = this;
    const cfg = hooks.physics.config;

    const live = gui.addFolder('Readout');
    for (const key of ['fps', 'wheelsDown', 'slideDegrees'] as const) live.add(this.readout, key).listen().disable();

    this.addVehicle(cfg);

    const input = gui.addFolder('Input smoothing').close();
    const i = drivingConfig.input;
    input.add(i, 'steerAttack', 0.5, 12);
    input.add(i, 'steerAttackFast', 0.5, 12);
    input.add(i, 'steerRelease', 0.5, 12);
    input.add(i, 'throttleAttack', 0.5, 10);
    input.add(i, 'throttleRelease', 0.5, 10);
    input.add(i, 'handbrakeRelease', 0.5, 10);

    const assists = gui.addFolder('Assists and gravity').close();
    const a = drivingConfig.assists;
    assists.add(drivingConfig, 'gravity', 3, 15);
    assists.add(a, 'hill', 0, 1);
    assists.add(a, 'stability', 0, 10);
    assists.add(a, 'counterSteer', 0, 1.5);
    assists.add(a, 'handbrakeSteer', 0, 4);
    assists.add(a, 'airUpright', 0, 15);
    assists.add(a, 'airDamping', 0, 6);

    const camera = gui.addFolder('Chase camera').close();
    const c = cameraConfig.chase;
    camera.add(c, 'distance', 3, 30);
    camera.add(c, 'distanceAtSpeed', 0, 6);
    camera.add(c, 'height', 0.8, 15);
    camera.add(c, 'lookAhead', 0, 10);
    camera.add(c, 'yawFollow', 0.5, 12);
    camera.add(c, 'heightFollow', 0.5, 15);
    camera.add(c, 'driftFollow', 0, 1);
    camera.add(c, 'accelPull', 0, 0.5);
    camera.add(c, 'fov', 20, 90);
    camera.add(c, 'fovAtSpeed', 30, 110);

    const grip = gui.addFolder('Surface grip').close();
    for (const [name, surface] of Object.entries(surfaces)) grip.add(surface, 'grip', 0.1, 1.5).name(name);

    const land = gui.addFolder('World').close();
    const { terrain, trail, framing } = hooks.env;
    land.add(framing, 'height', -4, 6).name('camera height +');
    land.add(framing, 'lookHeight', -2, 8).name('camera look up +');
    land.add(hooks.env, 'wind', 0, 3);
    // These reshape the land, so they rebuild it when you let go.
    const rebuild = () => hooks.rebuild();
    land.add(terrain.layers[0], 'height', 0, 60).name('big hills').onFinishChange(rebuild);
    land.add(terrain.layers[1], 'height', 0, 20).name('small hills').onFinishChange(rebuild);
    land.add(terrain.layers[2], 'height', 0, 3).name('lumps').onFinishChange(rebuild);
    land.add(trail, 'wander', 0, 300).name('trail wander').onFinishChange(rebuild);
    land.add(trail, 'length', 600, 4000, 50).name('trail length').onFinishChange(rebuild);

    this.addLook(hooks);
    gui.add(hooks.clock, 'hour', 0, 24, 0.1).name('Time of day').listen();
    gui.add({ home: () => hooks.goHome() }, 'home').name('Back to start');
    gui.add({ goal: () => hooks.nearGoal() }, 'goal').name('Skip to near the destination');
    gui.add({ copy: () => void this.copyConfig() }, 'copy').name('Copy settings as JSON');
    gui.add({ reset: () => gui.reset() }, 'reset').name('Undo all changes');

    // Hand the keyboard back to the car after typing a value.
    gui.onFinishChange(() => (document.activeElement as HTMLElement | null)?.blur());
    gui.hide();
  }

  /** Colours, light, aurora and the finished picture. */
  private addLook({ env, applyLook }: DebugHooks): void {
    const light = this.gui.addFolder('Sky and light').close();
    const l = env.lighting;
    for (const key of ['skyTop', 'skyHorizon', 'sun', 'ambientSky', 'ambientGround'] as const) light.addColor(l, key);
    light.add(l, 'sunIntensity', 0, 6);
    light.add(l, 'ambientIntensity', 0, 4);
    light.add(l, 'fogDensity', 0.0003, 0.006, 0.0001);
    light.add(env, 'clouds', 0, 1);
    light.onChange(applyLook);

    if (env.aurora) {
      const aurora = this.gui.addFolder('Aurora').close();
      const a = env.aurora;
      for (const key of ['low', 'mid', 'high'] as const) aurora.addColor(a, key);
      aurora.add(a, 'brightness', 0, 3);
      aurora.add(a, 'coverage', 0, 1);
      aurora.add(a, 'width', 0.3, 3);
      aurora.add(a, 'height', 0.3, 2.5);
      aurora.add(a, 'folds', 0, 2.5);
      aurora.add(a, 'streaks', 0, 1);
      aurora.add(a, 'speed', 0, 5);
      aurora.add(a, 'snowGlow', 0, 3);
      aurora.add(a, 'iceGlow', 0, 3);
      aurora.onChange(applyLook);
    }

    const picture = this.gui.addFolder('Picture').close();
    const g = env.grade;
    picture.add(g, 'bloom', 0, 3);
    picture.add(g, 'bloomThreshold', 0, 1.5);
    picture.add(g, 'vignette', 0, 1);
    picture.add(g, 'warmth', -0.3, 0.3);
    picture.add(g, 'saturation', -1, 1);
    picture.add(g, 'contrast', -0.3, 0.5);
    picture.add(g, 'grain', 0, 0.5);
    picture.onChange(applyLook);
  }

  dispose(): void {
    this.gui.destroy();
  }

  get isVisible(): boolean {
    return this.visible;
  }

  toggle(): void {
    this.visible = !this.visible;
    this.gui.show(this.visible);
  }

  update(dt: number): void {
    if (!this.visible || dt <= 0) return;
    const { physics } = this.hooks;
    this.readout.fps = Math.round(this.readout.fps * 0.95 + (1 / dt) * 0.05);
    this.readout.wheelsDown = physics.groundedWheels;
    const side = physics.velocity.dot(physics.left);
    const slide = physics.velocity.lengthSq() > 4 ? Math.atan2(side, Math.abs(physics.forwardSpeed)) : 0;
    this.readout.slideDegrees = Math.round((slide * 180) / Math.PI);
  }

  private addVehicle(cfg: VehicleConfig): void {
    const car = this.gui.addFolder(`Car: ${cfg.name}`);
    car.add(cfg, 'mass', 400, 3000, 10);
    car.add(cfg.engine, 'topSpeed', 5, 60);
    car.add(cfg.engine, 'acceleration', 1, 15);
    car.add(cfg.engine, 'braking', 2, 20);
    car.add(cfg.engine, 'coasting', 0, 5);
    car.add(cfg.suspension, 'stiffness', 0.8, 4);
    car.add(cfg.suspension, 'damping', 0.05, 1);
    car.add(cfg.suspension, 'travel', 0.05, 0.5);
    car.add(cfg.suspension, 'rideHeight', 0.4, 1.2);
    car.add(cfg.tyres, 'gripFront', 0.2, 2.5);
    car.add(cfg.tyres, 'gripRear', 0.2, 2.5);
    car.add(cfg.tyres, 'response', 2, 30);
    car.add(cfg.tyres, 'handbrakeGrip', 0, 1);
    car.add(cfg.steering, 'maxAngle', 10, 50);
    car.add(cfg.steering, 'cornering', 2, 15);
    car.add(cfg.body, 'rollInfluence', 0, 1);
    car.add(cfg.body, 'visualRoll', 0, 0.03);
    car.add(cfg.body, 'visualPitch', 0, 0.03);
  }

  private async copyConfig(): Promise<void> {
    const vehicle = this.hooks.physics.config;
    const text = JSON.stringify({ vehicle, driving: drivingConfig, camera: cameraConfig, surfaces, environment: this.hooks.env }, null, 2);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      console.log(text);
    }
  }
}
