import { NoToneMapping, PCFShadowMap, Scene, Vector3, WebGLRenderer } from 'three';
import { AudioSystem } from './audio/AudioSystem';
import { CameraRig } from './camera/CameraRig';
import { type Quality, qualityPresets } from './config/quality';
import { dayNightConfig } from './config/dayNight';
import { FixedStep } from './core/FixedStep';
import { Input } from './core/Input';
import { clamp, damp, wrapAngle } from './core/math';
import { saveSettings, settings } from './core/settings';
import { DebugPanel } from './debug/DebugPanel';
import { Atmosphere } from './effects/Atmosphere';
import { PostFx } from './effects/PostFx';
import { TyreSpray } from './effects/TyreSpray';
import { TyreTracks } from './effects/TyreTracks';
import { environments } from './environments';
import type { EnvironmentConfig } from './environments/types';
import { LightState, resolveLight } from './sky/DayNight';
import { Sky } from './sky/Sky';
import { RaceMode } from './race/RaceMode';
import { ModelBrain } from './talk/ModelBrain';
import { TalkMode } from './talk/TalkMode';
import { wordMatcher } from './talk/wordMatcher';
import { ArrivalCard, type NextDrive } from './ui/ArrivalCard';
import { Hud } from './ui/Hud';
import { PauseMenu } from './ui/PauseMenu';
import { TitleScreen } from './ui/TitleScreen';
import { TouchControls } from './ui/TouchControls';
import { lineup, vehicles } from './vehicle';
import { DriveInput, type DriveKeys } from './vehicle/DriveInput';
import type { VehicleConfig } from './vehicle/types';
import { VehicleModel } from './vehicle/VehicleModel';
import { VehiclePhysics } from './vehicle/VehiclePhysics';
import type { Solid } from './world/Foliage';
import type { Ground } from './world/Ground';
import { World } from './world/World';

/** Metres from B that count as arriving. */
const ARRIVE_RADIUS = 16;
/** After choosing to keep exploring, drive this far away to arrive again. */
const REARM_RADIUS = 90;

const PARKED: DriveKeys = { pedal: 0, steer: 0, handbrake: 1 };

/** title: choosing. driving: heading to B. arrived: cinematic. exploring: been to B, free roaming. */
type Journey = 'title' | 'driving' | 'arrived' | 'exploring';

/** Wires the modules together and runs the frame loop. */
export class Game {
  readonly physics: VehiclePhysics;
  world: World;
  journey: Journey = 'title';
  private env = environments.find((e) => e.id === settings.environment) ?? environments[0];
  private vehicle = vehicles.find((v) => v.id === settings.vehicle) ?? vehicles[0];
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private sky: Sky;
  private atmosphere: Atmosphere;
  private readonly light = new LightState();
  private rain = 0;
  private wasDark = false;
  private readonly spray = new TyreSpray();
  private readonly tracks = new TyreTracks();
  private readonly post: PostFx;
  private readonly rig: CameraRig;
  private model: VehicleModel;
  private readonly input = new Input();
  private readonly drive = new DriveInput();
  private readonly clock = new FixedStep();
  private readonly audio = new AudioSystem(this.env.ambience);
  private readonly hud: Hud;
  private readonly card: ArrivalCard;
  private readonly menu: PauseMenu;
  private readonly title: TitleScreen;
  private readonly touch: TouchControls;
  private readonly talk: TalkMode;
  private readonly race: RaceMode;
  /** An AI race is on, or its result is showing. */
  private racing = false;
  private debug: DebugPanel;
  private readonly view = new Vector3();
  private headlights = false;
  private lastTime = 0;
  private time = 0;
  /** Hour of day, used while the day/night cycle is on. Typing one in the tuning panel turns it on. */
  private hourNow = this.env.hour;
  /** An hour the player asked for. The clock runs forward to it, then waits. */
  private hourAsked: number | null = null;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // Tone mapping happens at the end of post-processing.
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.world = new World(this.env, this.env.trail.seed, this.quality.density);
    this.sky = new Sky(this.scene, this.env, this.quality);
    this.atmosphere = new Atmosphere(this.env, this.world.terrain, this.quality.density);
    this.scene.add(this.atmosphere.group, this.world.group, this.spray.points, this.tracks.mesh);

    // Looks up the current world each time, so worlds can be swapped freely.
    const ground: Ground = { raycast: (...args) => this.world.terrain.ground.raycast(...args) };
    this.physics = new VehiclePhysics(this.vehicle, ground);
    this.model = new VehicleModel(this.vehicle);
    this.scene.add(this.model.root);
    this.rig = new CameraRig(canvas, ground);
    this.post = new PostFx(this.renderer, this.scene, this.rig.camera, this.quality.multisampling);

    const hudRoot = document.createElement('div');
    hudRoot.id = 'hud';
    ui.append(hudRoot);
    this.hud = new Hud(hudRoot);
    this.touch = new TouchControls(ui, {
      onCamera: () => this.canDrive() && this.rig.cycle(),
      onPhoto: () => this.photoPressed(),
      onReset: () => this.canDrive() && this.physics.resetUpright(),
      onHeadlights: () => this.setHeadlights(!this.headlights),
    });
    const shared = {
      car: this.physics,
      world: () => this.world,
      setHour: (hour: number) => void (this.hourAsked = hour),
      setRain: (on: boolean) => this.setRain(on),
    };
    // One model reads for every car.
    const brain = new ModelBrain(wordMatcher);
    this.talk = new TalkMode(ui, brain, {
      ...shared,
      setHeadlights: (on) => this.setHeadlights(on),
      tactic: () => "but there's nobody to race here, so try an AI race",
      nextCamera: () => {
        this.rig.cycle();
        return true;
      },
    });
    this.race = new RaceMode(ui, brain, { ...shared, scene: this.scene, ground, model: () => this.model });
    this.card = new ArrivalCard(ui, (choice) => this.chooseNext(choice));
    this.menu = new PauseMenu(ui, {
      environments,
      vehicles,
      onOpenChange: (open) => this.audio.setQuiet(open || this.rig.photoMode),
      onEnvironment: (env) => this.changeEnvironment(env),
      onVehicle: (vehicle) => this.changeVehicle(vehicle),
      onTitle: () => this.showTitle(),
      onRestart: () => this.startDrive(),
      onHeadlights: (on) => this.setHeadlights(on),
      onSettings: () => this.applySettings(),
    });
    this.title = new TitleScreen(ui, {
      environments,
      vehicles,
      onEnvironment: (env) => this.changeEnvironment(env),
      onVehicle: (vehicle) => this.changeVehicle(vehicle),
      onRacer: (i, vehicle) => this.changeRacer(i, vehicle),
      onSettings: () => {
        saveSettings();
        this.applySettings();
      },
      onDrive: () => this.leaveTitle(),
    });
    this.touch.setStickRight(settings.stickRight);
    document.body.classList.toggle('talking', settings.talk);
    this.debug = this.createDebugPanel();
    this.applyEnvironment();
    this.showTitle();

    this.input.onPress('KeyR', () => this.canDrive() && this.physics.resetUpright());
    this.input.onPress('KeyC', () => {
      if (this.canDrive()) this.rig.cycle();
      else if (this.racing && this.canAct()) this.race.nextView();
    });
    this.input.onPress('KeyP', () => this.photoPressed());
    this.input.onPress('KeyH', () => this.setHeadlights(!this.headlights));
    this.input.onPress('KeyM', () => this.toggleMute());
    this.input.onPress('Enter', () => {
      if (this.canAct() && this.racing) this.race.focus();
      else if (this.canAct() && settings.talk) this.talk.focus();
    });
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
    // Boulders are for people to weave through. In AI mode they only hold the cars up.
    this.world.clearTrail(settings.talk || settings.race);
    let alpha = 1;
    if (moving) {
      alpha = this.clock.advance(dt, (step) => this.simulate(step));
      this.model.update(this.physics, alpha, dt);
      this.checkArrival();
    }
    const { height } = this.renderer.domElement;
    const light = this.effectLight;
    if (this.racing) this.race.draw(alpha, dt, moving, this.time, height, light);
    this.rig.race = this.racing ? this.race.view : null;
    // Everything that follows the car follows the leader of a race.
    const car = this.rig.race?.cars[0] ?? this.model.root;
    const { camera } = this.rig;
    // On phones the message boxes are at the top, in front of the view.
    const touch = document.body.classList.contains('touch');
    this.rig.covered = touch ? Math.max(this.talk.bottom, this.race.bottom) / window.innerHeight : 0;
    const below = !this.racing ? 0 : touch ? this.race.betsHeight : this.race.wideOpen ? window.innerHeight - this.race.top : 0;
    this.rig.coveredBelow = below / window.innerHeight;
    this.rig.coveredLeft = this.racing ? this.race.side / window.innerWidth : 0;
    if (!this.menu.open) this.rig.update(car, this.physics, dt);
    this.updateLight(dt);
    this.sky.update(this.renderer, this.time, dt, camera.position, car.position);
    this.atmosphere.update({
      time: this.time, camera: camera.position, car: this.model, pixelHeight: height, light: this.light, brightness: light, rain: this.rain,
    });
    this.spray.update(this.physics, moving ? dt : 0, height, light);
    if (moving) this.tracks.update(this.physics, this.time);
    this.audio.update(this.physics, this.drive.pedal, { night: this.light.night, rain: this.rain }, dt);
    this.world.update(this.time, dt, car.position, camera.position);
    this.hud.update(this.physics.forwardSpeed, this.physics.flippedTime > 1, dt);
    this.pointCompass();
    this.touch.setMode(this.rig.photoMode ? 'photo' : this.canDrive() ? 'drive' : 'hidden');
    this.talk.setVisible(settings.talk && this.canAct());
    this.race.setVisible(this.racing && this.canAct());
    this.debug.update(dt);
    this.post.render(dt);
  }

  private simulate(dt: number): void {
    if (this.racing) {
      this.race.step(dt);
      return;
    }
    this.drive.update(this.driverKeys(dt), this.physics.forwardSpeed, dt);
    this.physics.step(dt, this.drive);
    // Ease off speed on arrival, whichever way the car is moving.
    if (this.journey === 'arrived') this.physics.velocity.multiplyScalar(Math.exp(-1.1 * dt));
    const { x, z } = this.physics.position;
    this.world.forEachSolid(x, z, this.pushCar);
  }

  private readonly pushCar = (solid: Solid) => this.physics.pushFrom(solid.x, solid.z, solid.radius);

  private driverKeys(dt: number): DriveKeys {
    if (this.journey === 'title') return PARKED;
    if (this.journey === 'arrived') return this.parkingKeys();
    return settings.talk ? this.talk.keys(this.playerKeys(), dt) : this.playerKeys();
  }

  private playerKeys(): DriveKeys {
    const touch = this.touch.read();
    return {
      pedal: clamp(this.input.axis('ArrowDown', 'ArrowUp') + touch.pedal, -1, 1),
      steer: clamp(this.input.axis('ArrowLeft', 'ArrowRight') + touch.steer, -1, 1),
      handbrake: Math.max(Number(this.input.isDown('Space')), touch.handbrake),
    };
  }

  /** Brakes gently to a stop without tipping over into reverse. */
  private parkingKeys(): DriveKeys {
    return { pedal: this.physics.forwardSpeed > 1.5 ? -0.55 : 0, steer: 0, handbrake: 0 };
  }

  private checkArrival(): void {
    if (this.racing) {
      if (this.journey === 'driving' && this.race.race.over) this.arrive();
      return;
    }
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
    this.rig.setArrival(goal.clone().lerp(lookout, 0.5), this.world.arrivalView);
    this.hud.setVisible(false);
    this.menu.setVisible(false);
    if (this.racing) this.card.showRace(...this.race.result);
    else this.card.show(this.env.destination);
    this.audio.arrive();
  }

  private chooseNext(choice: NextDrive): void {
    this.audio.leave();
    if (choice === 'explore') {
      this.leaveArrival();
      this.journey = 'exploring';
      this.rig.snap(this.model.root);
    } else if (choice === 'title') this.showTitle();
    else if (choice === 'again') this.startDrive();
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
    this.rebuildAtmosphere();
    if (this.journey === 'title') this.showTitle();
    else this.startDrive();
  }

  /** The car waits at A while the player picks a place and a car. */
  private showTitle(): void {
    if (this.hourAsked !== null) {
      this.hourAsked = null;
      this.hourNow = this.env.hour;
    }
    this.startDrive(0, false);
    this.journey = 'title';
    this.rig.title = true;
    this.hud.setVisible(false);
    this.menu.setVisible(false);
    this.audio.setQuiet(true);
    this.title.refresh(this.env, this.vehicle);
    this.title.show(true);
  }

  private leaveTitle(): void {
    if (this.journey !== 'title') return;
    this.title.show(false);
    this.rig.title = false;
    this.audio.setQuiet(false);
    this.startDrive();
  }

  /** Pick one of the cars in a race. The first is the player's own. */
  private changeRacer(i: number, vehicle: VehicleConfig): void {
    if (!i) return this.changeVehicle(vehicle);
    settings.racers[i].vehicle = vehicle.id;
    saveSettings();
    this.title.refresh(this.env, this.vehicle);
  }

  private changeVehicle(vehicle: VehicleConfig): void {
    if (vehicle === this.vehicle) return;
    // The other racers stay the same cars.
    lineup(this.vehicle).forEach(({ id }, i) => (settings.racers[i].vehicle = i ? id : vehicle.id));
    this.vehicle = vehicle;
    settings.vehicle = vehicle.id;
    saveSettings();
    this.model.dispose();
    this.model = new VehicleModel(vehicle);
    this.model.setHeadlights(this.headlights);
    this.scene.add(this.model.root);
    this.physics.config = vehicle;
    // Swap on the spot, so changing cars does not restart the drive.
    const { x, z } = this.physics.position;
    this.physics.placeAt(x, z, Math.atan2(this.physics.forward.x, this.physics.forward.z));
    this.model.update(this.physics, 1, 0);
    this.refreshDebug();
    this.menu.refresh(this.env, vehicle);
    this.title.refresh(this.env, vehicle);
    // A different car cannot join halfway through a race.
    if (this.racing) this.startDrive();
  }

  /** Rebuild the tuning panel for the current car and place. */
  private refreshDebug(): void {
    const open = this.debug.isVisible;
    this.debug.dispose();
    this.debug = this.createDebugPanel();
    if (open) this.debug.toggle();
  }

  private rebuildAtmosphere(): void {
    this.atmosphere.dispose();
    this.atmosphere = new Atmosphere(this.env, this.world.terrain, this.quality.density);
    this.scene.add(this.atmosphere.group);
  }

  /** Move the clock and weather along and light the scene to match. */
  private updateLight(dt: number): void {
    if (this.hourAsked !== null) {
      const left = (this.hourAsked - this.hourNow + 24) % 24;
      this.hourNow = (this.hourNow + Math.min(left, dt * dayNightConfig.skipSpeed)) % 24;
    } else if (settings.dayNight) this.hourNow = (this.hourNow + (dt * 24) / (dayNightConfig.minutes * 60)) % 24;
    const clock = settings.dayNight || this.hourAsked !== null;
    this.rain = damp(this.rain, settings.rain && this.env.canRain ? 1 : 0, 0.8, dt);
    resolveLight(this.env, clock ? this.hourNow : null, this.rain, this.light);
    this.sky.light(this.light, clock);
    // Lamps come on at dusk and go off at dawn. H still works in between.
    const dark = this.light.night > 0.45;
    if (dark !== this.wasDark) {
      this.wasDark = dark;
      this.setHeadlights(dark);
    }
  }

  /** Park the car on the trail, at A unless told otherwise, facing along it. */
  private startDrive(z = 0, race = settings.race): void {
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
    if (this.racing && !race) this.race.stop();
    this.racing = race;
    document.body.classList.toggle('racing', race);
    this.physics.config = this.vehicle;
    if (race) this.race.start(this.vehicle, z, this.headlights);
    this.model.update(this.physics, 1, 0);
    this.world.prepare(this.model.root.position);
    this.rig.snap(this.model.root);
    this.talk.reset();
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
    return !this.rig.photoMode && !this.menu.open && this.journey !== 'arrived' && this.journey !== 'title';
  }

  /** The player's own hands are on the wheel. */
  private canDrive(): boolean {
    return this.canAct() && !this.racing;
  }

  private photoPressed(): void {
    if (this.canAct() || this.rig.photoMode) this.togglePhotoMode();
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
    this.menu.refresh();
    this.audio.applySettings();
  }

  private setHeadlights(on: boolean): void {
    this.headlights = on;
    this.menu.setHeadlights(on);
    this.touch.setHeadlights(on);
    this.model.setHeadlights(on);
    this.race.setHeadlights(on);
  }

  private setRain(on: boolean): boolean {
    if (!this.env.canRain) return false;
    settings.rain = on;
    saveSettings();
    this.menu.refresh();
    return true;
  }

  private get quality(): Quality {
    return qualityPresets[settings.quality];
  }

  /** How bright unlit effects such as dust should be, judged from the scene's light. */
  private get effectLight(): number {
    const { sunIntensity, ambientIntensity } = this.light;
    return Math.min(0.12 + sunIntensity * 0.16 + ambientIntensity * 0.2, 1);
  }

  private pressEscape(): void {
    if (this.rig.photoMode) this.togglePhotoMode();
    else if (this.menu.open || this.canAct()) this.menu.setOpen(!this.menu.open);
  }

  private changeEnvironment(env: EnvironmentConfig): void {
    if (env === this.env) return;
    this.env = env;
    settings.environment = env.id;
    saveSettings();
    this.hourNow = env.hour;
    this.hourAsked = null;
    this.rebuildSky();
    this.refreshDebug();
    this.loadWorld(this.env.trail.seed);
  }

  private rebuildSky(): void {
    this.sky.dispose();
    this.sky = new Sky(this.scene, this.env, this.quality);
    this.applyEnvironment();
  }

  /** Everything outside the world mesh that depends on the environment. */
  private applyEnvironment(): void {
    this.post.apply(this.env.grade);
    this.post.setMiniature(settings.miniature);
    this.rig.framing = this.env.framing;
    this.audio.setAmbience(this.env.ambience);
    this.menu.refresh(this.env, this.vehicle);
  }

  private appliedQuality = settings.quality;

  private applySettings(): void {
    this.audio.applySettings();
    this.post.setMiniature(settings.miniature);
    this.touch.setStickRight(settings.stickRight);
    document.body.classList.toggle('talking', settings.talk);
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
    this.rebuildAtmosphere();
  }

  private createDebugPanel(): DebugPanel {
    const game = this;
    return new DebugPanel({
      physics: this.physics,
      env: this.env,
      clock: {
        get hour() {
          return game.hourNow;
        },
        set hour(value) {
          if (value === game.hourNow) return;
          game.hourNow = value;
          settings.dayNight = true;
          game.menu.refresh();
        },
      },
      applyLook: () => {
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
    this.rig.setAspect(w / Math.max(h, 1));
  }
}
