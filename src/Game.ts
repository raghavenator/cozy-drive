import { NeutralToneMapping, PCFShadowMap, Scene, WebGLRenderer } from 'three';
import { CameraRig } from './camera/CameraRig';
import { testGroundConfig } from './config/testGround';
import { FixedStep } from './core/FixedStep';
import { Input } from './core/Input';
import { DebugPanel } from './debug/DebugPanel';
import { SimpleSky } from './sky/SimpleSky';
import { Hud } from './ui/Hud';
import { vehicles } from './vehicle';
import { DriveInput } from './vehicle/DriveInput';
import { VehicleModel } from './vehicle/VehicleModel';
import { VehiclePhysics } from './vehicle/VehiclePhysics';
import { TestGround } from './world/TestGround';

/** Wires the modules together and runs the frame loop. */
export class Game {
  readonly physics: VehiclePhysics;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly world = new TestGround();
  private readonly sky: SimpleSky;
  private readonly rig: CameraRig;
  private readonly model: VehicleModel;
  private readonly input = new Input();
  private readonly drive = new DriveInput();
  private readonly clock = new FixedStep();
  private readonly hud: Hud;
  private readonly debug: DebugPanel;
  private headlights = false;
  private lastTime = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.scene.add(this.world.group);
    this.sky = new SimpleSky(this.scene);
    this.sky.apply(testGroundConfig.day);

    this.physics = new VehiclePhysics(vehicles[0], this.world.ground);
    this.model = new VehicleModel(vehicles[0]);
    this.scene.add(this.model.root);
    this.rig = new CameraRig(canvas, this.world.ground);
    this.goHome();

    this.hud = new Hud(ui);
    this.debug = new DebugPanel({
      physics: this.physics,
      setNight: (on) => this.setNight(on),
      goHome: () => this.goHome(),
    });

    this.input.onPress('KeyR', () => !this.rig.photoMode && this.physics.resetUpright());
    this.input.onPress('KeyC', () => !this.rig.photoMode && this.rig.cycle());
    this.input.onPress('KeyP', () => this.togglePhotoMode());
    this.input.onPress('KeyH', () => this.setHeadlights(!this.headlights));
    this.input.onPress('Backquote', () => this.debug.toggle());

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  start(): void {
    this.renderer.setAnimationLoop((time) => this.frame(time));
  }

  private frame(time: number): void {
    const dt = this.lastTime ? Math.min((time - this.lastTime) / 1000, 0.1) : 1 / 60;
    this.lastTime = time;

    // Photo mode freezes the moment.
    if (!this.rig.photoMode) {
      const alpha = this.clock.advance(dt, (step) => this.simulate(step));
      this.model.update(this.physics, alpha, dt);
    }
    this.rig.update(this.model.root, this.physics, dt);
    this.sky.update(this.rig.camera.position, this.model.root.position);
    this.hud.update(this.physics.forwardSpeed, this.physics.flippedTime > 1, dt);
    this.debug.update(dt);
    this.renderer.render(this.scene, this.rig.camera);
  }

  private simulate(dt: number): void {
    const keys = {
      pedal: this.input.axis('ArrowDown', 'ArrowUp'),
      steer: this.input.axis('ArrowLeft', 'ArrowRight'),
      handbrake: Number(this.input.isDown('Space')),
    };
    this.drive.update(keys, this.physics.forwardSpeed, dt);
    this.physics.step(dt, this.drive);
    const { x, z } = this.physics.position;
    if (Math.hypot(x, z) > this.world.radius) this.goHome();
  }

  private goHome(): void {
    this.drive.clear();
    this.physics.placeAt(0, 0, 0);
    this.model.update(this.physics, 1, 0);
    this.rig.snap(this.model.root);
  }

  private togglePhotoMode(): void {
    const on = !this.rig.photoMode;
    this.rig.setPhotoMode(on, this.model.root);
    this.hud.setVisible(!on);
  }

  private setHeadlights(on: boolean): void {
    this.headlights = on;
    this.model.setHeadlights(on);
  }

  private setNight(on: boolean): void {
    this.sky.apply(on ? testGroundConfig.night : testGroundConfig.day);
    this.setHeadlights(on);
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(w, h, false);
    this.rig.camera.aspect = w / Math.max(h, 1);
    this.rig.camera.updateProjectionMatrix();
  }
}
