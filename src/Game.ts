import { NoToneMapping, PCFShadowMap, Scene, Vector3, WebGLRenderer } from 'three';
import { AudioSystem } from './audio/AudioSystem';
import { CameraRig } from './camera/CameraRig';
import { type Quality, qualityPresets } from './config/quality';
import { FixedStep } from './core/FixedStep';
import { Input } from './core/Input';
import { wrapAngle } from './core/math';
import { saveSettings, settings } from './core/settings';
import { DebugPanel } from './debug/DebugPanel';
import { PostFx } from './effects/PostFx';
import { Snowfall } from './effects/Snowfall';
import { TyreSpray } from './effects/TyreSpray';
import { TyreTracks } from './effects/TyreTracks';
import { environments } from './environments';
import type { EnvironmentConfig } from './environments/types';
import { Sky } from './sky/Sky';
import { ArrivalCard, type NextDrive } from './ui/ArrivalCard';
import { Hud } from './ui/Hud';
import { PauseMenu } from './ui/PauseMenu';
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
  private env = environments[0];
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private sky: Sky;
  private snowfall: Snowfall | null = null;
  private readonly spray = new TyreSpray();
  private readonly tracks = new TyreTracks();
  private readonly post: PostFx;
  private readonly rig: CameraRig;
  private readonly model: VehicleModel;
  private readonly input = new Input();
  private readonly drive = new DriveInput();
  private readonly clock = new FixedStep();
  private readonly audio = new AudioSystem(this.env.ambience);
  private readonly hud: Hud;
  private readonly card: ArrivalCard;
  private readonly menu: PauseMenu;
  private debug: DebugPanel;
  private readonly view = new Vector3();
  private headlights = false;
  private lastTime = 0;
  private time = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // Tone mapping happens at the end of post-processing.
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.world = new World(this.env, FIRST_SEED, this.quality.density);
    this.sky = new Sky(this.scene, this.env, this.quality);
    this.scene.add(this.world.group, this.spray.points, this.tracks.mesh);

    // Looks up the current world each time, so worlds can be swapped freely.
    const ground: Ground = { raycast: (...args) => this.world.terrain.ground.raycast(...args) };
    this.physics = new VehiclePhysics(vehicles[0], ground);
    this.model = new VehicleModel(vehicles[0]);
    this.scene.add(this.model.root);
    this.rig = new CameraRig(canvas, ground);
    this.post = new PostFx(this.renderer, this.scene, this.rig.camera, this.quality.multisampling);

    const hudRoot = document.createElement('div');
    hudRoot.id = 'hud';
    ui.append(hudRoot);
    this.hud = new Hud(hudRoot);
    this.card = new ArrivalCard(ui, (choice) => this.chooseNext(choice));
    this.menu = new PauseMenu(ui, {
      environments,
      onOpenChange: (open) => this.audio.setQuiet(open || this.rig.photoMode),
      onEnvironment: (env) => this.changeEnvironment(env),
      onRestart: () => this.startDrive(),
      onSettings: () => this.applySettings(),
    });
    this.debug = this.createDebugPanel();
    this.applyEnvironment();
    this.startDrive();

    this.input.onPress('KeyR', () => this.canAct() && this.physics.resetUpright());
    this.input.onPress('KeyC', () => this.canAct() && this.rig.cycle());
    this.input.onPress('KeyP', () => this.journey !== 'arrived' && !this.menu.open && this.togglePhotoMode());
    this.input.onPress('KeyH', () => this.setHeadlights(!this.headlights));
    this.input.onPress('KeyM', () => this.toggleMute());
    this.input.onPress('Escape', () => this.pressEscape());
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

    // Photo mode and the menu freeze the car but not the sky or the wind.
    const moving = !this.rig.photoMode && !this.menu.open;
    if (moving) {
      const alpha = this.clock.advance(dt, (step) => this.simulate(step));
      this.model.update(this.physics, alpha, dt);
      this.checkArrival();
    }
    const car = this.model.root;
    const { camera } = this.rig;
    if (!this.menu.open) this.rig.update(car, this.physics, dt);
    this.sky.update(this.renderer, this.time, dt, camera.position, car.position);
    const { height } = this.renderer.domElement;
    const light = this.effectLight;
    this.snowfall?.update(this.time, camera.position, this.model, height);
    this.spray.update(this.physics, moving ? dt : 0, height, light);
    if (moving) this.tracks.update(this.physics, this.time);
    this.audio.update(this.physics, this.drive.pedal, dt);
    this.world.update(this.time, dt, car.position, camera.position);
    this.hud.update(this.physics.forwardSpeed, this.physics.flippedTime > 1, dt);
    this.pointCompass();
    this.debug.update(dt);
    this.post.render(dt);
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
    this.menu.setVisible(false);
    this.card.show(this.env.destination);
    this.audio.arrive();
  }

  private chooseNext(choice: NextDrive): void {
    this.audio.leave();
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
    this.menu.setVisible(true);
  }

  private loadWorld(seed: number): void {
    this.world.dispose();
    this.world = new World(this.env, seed, this.quality.density);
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
    this.spray.clear();
    this.tracks.clear();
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
    return !this.rig.photoMode && !this.menu.open && this.journey !== 'arrived';
  }

  private togglePhotoMode(): void {
    const on = !this.rig.photoMode;
    this.rig.setPhotoMode(on, this.model.root);
    this.hud.setVisible(!on);
    this.menu.setVisible(!on);
    this.audio.setQuiet(on);
  }

  private toggleMute(): void {
    settings.muted = !settings.muted;
    saveSettings();
    this.menu.refresh(this.env.id);
    this.audio.applySettings();
  }

  private setHeadlights(on: boolean): void {
    this.headlights = on;
    this.model.setHeadlights(on);
  }

  private setNight(on: boolean): void {
    if (on && this.env.nightLighting) this.sky.light(this.env.nightLighting);
    else this.sky.light(this.env.lighting);
    this.setHeadlights(on || this.env.headlights);
  }

  private get quality(): Quality {
    return qualityPresets[settings.quality];
  }

  /** How bright unlit effects such as dust should be, judged from the scene's light. */
  private get effectLight(): number {
    const { sunIntensity, ambientIntensity } = this.env.lighting;
    return Math.min(0.12 + sunIntensity * 0.16 + ambientIntensity * 0.2, 1);
  }

  private pressEscape(): void {
    if (this.rig.photoMode) this.togglePhotoMode();
    else if (this.menu.open || this.journey !== 'arrived') this.menu.setOpen(!this.menu.open);
  }

  private changeEnvironment(env: EnvironmentConfig): void {
    if (env === this.env) return;
    this.env = env;
    this.rebuildSky();
    const tuning = this.debug.isVisible;
    this.debug.dispose();
    this.debug = this.createDebugPanel();
    if (tuning) this.debug.toggle();
    this.loadWorld(FIRST_SEED);
  }

  private rebuildSky(): void {
    this.sky.dispose();
    this.sky = new Sky(this.scene, this.env, this.quality);
    this.applyEnvironment();
  }

  /** Everything outside the world mesh that depends on the environment. */
  private applyEnvironment(): void {
    this.snowfall?.dispose();
    this.snowfall = this.env.snowfall
      ? new Snowfall(this.env.snowfall, this.env.wind, this.quality.density) : null;
    if (this.snowfall) this.scene.add(this.snowfall.points);
    this.post.apply(this.env.grade);
    this.post.setMiniature(settings.miniature);
    this.rig.framing = this.env.framing;
    this.audio.setAmbience(this.env.ambience);
    this.setHeadlights(this.env.headlights);
    this.menu.refresh(this.env.id);
  }

  private appliedQuality = settings.quality;

  private applySettings(): void {
    this.audio.applySettings();
    this.post.setMiniature(settings.miniature);
    if (settings.quality === this.appliedQuality) return;
    this.appliedQuality = settings.quality;
    this.post.setMultisampling(this.quality.multisampling);
    this.rebuildSky();
    this.resize();
    // Plant density changed, so regrow the same place without moving the car.
    this.world.dispose();
    this.world = new World(this.env, this.world.seed, this.quality.density);
    this.world.prepare(this.model.root.position);
    this.scene.add(this.world.group);
  }

  private createDebugPanel(): DebugPanel {
    return new DebugPanel({
      physics: this.physics,
      env: this.env,
      setNight: (on) => this.setNight(on),
      applyLook: () => {
        this.sky.light(this.env.lighting);
        this.sky.aurora?.applyConfig();
        this.post.apply(this.env.grade);
      },
      goHome: () => this.startDrive(),
      nearGoal: () => this.startDrive(this.world.goal.z - 160),
      rebuild: () => this.loadWorld(this.world.seed),
    });
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: h } = window;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality.pixelRatio));
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h);
    this.rig.camera.aspect = w / Math.max(h, 1);
    this.rig.camera.updateProjectionMatrix();
  }
}
