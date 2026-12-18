import { NeutralToneMapping, PCFShadowMap, Scene, Vector3, WebGLRenderer } from 'three';
import { ArrivalMusic } from './audio/ArrivalMusic';
import { CameraRig } from './camera/CameraRig';
import { FixedStep } from './core/FixedStep';
import { Input } from './core/Input';
import { wrapAngle } from './core/math';
import { DebugPanel } from './debug/DebugPanel';
import { environments } from './environments';
import { SimpleSky } from './sky/SimpleSky';
import { ArrivalCard, type NextDrive } from './ui/ArrivalCard';
import { Hud } from './ui/Hud';
import { vehicles } from './vehicle';
import { DriveInput, type DriveKeys } from './vehicle/DriveInput';
import { VehicleModel } from './vehicle/VehicleModel';
import { VehiclePhysics } from './vehicle/VehiclePhysics';
import type { Solid } from './world/Foliage';
import type { Ground } from './world/Ground';
import { World } from './world/World';

const FIRST_SEED = 12;
/** Metres from B that count as arriving. */
const ARRIVE_RADIUS = 16;
/** After choosing to keep exploring, drive this far away to arrive again. */
const REARM_RADIUS = 90;

/** driving: heading to B. arrived: cinematic. exploring: been to B, free roaming. */
type Journey = 'driving' | 'arrived' | 'exploring';

/** Wires the modules together and runs the frame loop. */
export class Game {
  readonly physics: VehiclePhysics;
  world: World;
  journey: Journey = 'driving';
  private readonly env = environments[0];
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly sky: SimpleSky;
  private readonly rig: CameraRig;
  private readonly model: VehicleModel;
  private readonly input = new Input();
  private readonly drive = new DriveInput();
  private readonly clock = new FixedStep();
  private readonly music = new ArrivalMusic();
  private readonly hud: Hud;
  private readonly card: ArrivalCard;
  private readonly debug: DebugPanel;
  private readonly view = new Vector3();
  private headlights = false;
  private lastTime = 0;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.world = new World(this.env, FIRST_SEED);
    this.scene.add(this.world.group);
    this.sky = new SimpleSky(this.scene);
    this.sky.apply(this.env.day);

    // Looks up the current world each time, so worlds can be swapped freely.
    const ground: Ground = { raycast: (...args) => this.world.terrain.ground.raycast(...args) };
    this.physics = new VehiclePhysics(vehicles[0], ground);
    this.model = new VehicleModel(vehicles[0]);
    this.scene.add(this.model.root);
    this.rig = new CameraRig(canvas, ground);

    const hudRoot = document.createElement('div');
    hudRoot.id = 'hud';
    ui.append(hudRoot);
    this.hud = new Hud(hudRoot);
    this.card = new ArrivalCard(ui, (choice) => this.chooseNext(choice));
    this.debug = new DebugPanel({
      physics: this.physics,
      env: this.env,
      setNight: (on) => this.setNight(on),
      setFog: (density) => this.sky.setFog(density),
      goHome: () => this.startDrive(),
      nearGoal: () => this.startDrive(this.world.goal.z - 160),
      rebuild: () => this.loadWorld(this.world.seed),
    });
    this.startDrive();

    this.input.onPress('KeyR', () => this.canAct() && this.physics.resetUpright());
    this.input.onPress('KeyC', () => this.canAct() && this.rig.cycle());
    this.input.onPress('KeyP', () => this.journey !== 'arrived' && this.togglePhotoMode());
    this.input.onPress('KeyH', () => this.setHeadlights(!this.headlights));
    this.input.onPress('KeyM', () => this.toggleMute());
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
    this.time += dt;

    // Photo mode freezes the car but not the wind.
    if (!this.rig.photoMode) {
      const alpha = this.clock.advance(dt, (step) => this.simulate(step));
      this.model.update(this.physics, alpha, dt);
      this.checkArrival();
    }
    const car = this.model.root;
    const { camera } = this.rig;
    this.rig.update(car, this.physics, dt);
    this.sky.update(camera.position, car.position);
    this.world.update(this.time, dt, car.position, camera.position);
    this.hud.update(this.physics.forwardSpeed, this.physics.flippedTime > 1, dt);
    this.pointCompass();
    this.debug.update(dt);
    this.renderer.render(this.scene, camera);
  }

  private simulate(dt: number): void {
    this.drive.update(this.journey === 'arrived' ? this.parkingKeys() : this.playerKeys(), this.physics.forwardSpeed, dt);
    this.physics.step(dt, this.drive);
    // Ease off speed on arrival, whichever way the car is moving.
    if (this.journey === 'arrived') this.physics.velocity.multiplyScalar(Math.exp(-1.1 * dt));
    const { x, z } = this.physics.position;
    this.world.forEachSolid(x, z, this.pushCar);
  }

  private readonly pushCar = (solid: Solid) => this.physics.pushFrom(solid.x, solid.z, solid.radius);

  private playerKeys(): DriveKeys {
    return {
      pedal: this.input.axis('ArrowDown', 'ArrowUp'),
      steer: this.input.axis('ArrowLeft', 'ArrowRight'),
      handbrake: Number(this.input.isDown('Space')),
    };
  }

  /** Brakes gently to a stop without tipping over into reverse. */
  private parkingKeys(): DriveKeys {
    return { pedal: this.physics.forwardSpeed > 1.5 ? -0.55 : 0, steer: 0, handbrake: 0 };
  }

  private checkArrival(): void {
    const distance = this.goalDistance();
    if (this.journey === 'driving' && distance < ARRIVE_RADIUS) this.arrive();
    else if (this.journey === 'exploring' && distance > REARM_RADIUS) {
      this.journey = 'driving';
      this.world.marker.active = true;
    }
  }

  private arrive(): void {
    this.journey = 'arrived';
    const { goal, lookout, marker } = this.world;
    marker.active = false;
    this.rig.setArrival(goal.clone().lerp(lookout, 0.5));
    this.hud.setVisible(false);
    this.card.show(this.env.destination);
    this.music.play();
  }

  private chooseNext(choice: NextDrive): void {
    this.music.stop();
    if (choice === 'explore') {
      this.leaveArrival();
      this.journey = 'exploring';
      this.rig.snap(this.model.root);
    } else if (choice === 'again') this.startDrive();
    else this.loadWorld(Math.floor(Math.random() * 1e6));
  }

  private leaveArrival(): void {
    this.rig.setArrival(null);
    this.card.hide();
    this.hud.setVisible(true);
  }

  private loadWorld(seed: number): void {
    this.world.dispose();
    this.world = new World(this.env, seed);
    this.scene.add(this.world.group);
    this.startDrive();
  }

  /** Park the car on the trail, at A unless told otherwise, facing along it. */
  private startDrive(z = 0): void {
    if (this.rig.photoMode) this.togglePhotoMode();
    this.leaveArrival();
    this.journey = 'driving';
    this.world.marker.active = true;
    this.drive.clear();
    const { route } = this.world.terrain;
    const x = route.xAt(z);
    this.physics.placeAt(x, z, Math.atan2(route.xAt(z + 4) - x, 4));
    this.model.update(this.physics, 1, 0);
    this.world.prepare(this.model.root.position);
    this.rig.snap(this.model.root);
  }

  private goalDistance(): number {
    const { x, z } = this.physics.position;
    return Math.hypot(this.world.goal.x - x, this.world.goal.z - z);
  }

  private pointCompass(): void {
    const { goal } = this.world;
    const { x, z } = this.physics.position;
    this.rig.camera.getWorldDirection(this.view);
    const bearing = Math.atan2(goal.x - x, goal.z - z);
    this.hud.pointTo(this.goalDistance(), wrapAngle(Math.atan2(this.view.x, this.view.z) - bearing));
  }

  private canAct(): boolean {
    return !this.rig.photoMode && this.journey !== 'arrived';
  }

  private togglePhotoMode(): void {
    const on = !this.rig.photoMode;
    this.rig.setPhotoMode(on, this.model.root);
    this.hud.setVisible(!on);
  }

  private toggleMute(): void {
    this.music.muted = !this.music.muted;
    if (this.music.muted) this.music.stop(0.4);
  }

  private setHeadlights(on: boolean): void {
    this.headlights = on;
    this.model.setHeadlights(on);
  }

  private setNight(on: boolean): void {
    this.sky.apply(on ? this.env.night : this.env.day);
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
