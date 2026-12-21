import type { Object3D, Scene } from 'three';
import { raceConfig } from '../config/race';
import { settings } from '../core/settings';
import { TyreSpray } from '../effects/TyreSpray';
import { TyreTracks } from '../effects/TyreTracks';
import { type Command, isEmpty, summarise } from '../talk/commands';
import { RACE_EXAMPLES, START_EXAMPLES } from '../talk/examples';
import type { ModelBrain } from '../talk/ModelBrain';
import { type CarHooks, obey } from '../talk/obey';
import { JACKPOT } from '../ui/jackpot';
import { TalkBox } from '../ui/TalkBox';
import { rivalOf, vehicles } from '../vehicle';
import type { VehicleConfig } from '../vehicle/types';
import type { VehicleModel } from '../vehicle/VehicleModel';
import { VehicleModel as Model } from '../vehicle/VehicleModel';
import { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Ground } from '../world/Ground';
import { Race, raceCar, type Racer } from './Race';
import { RaceStrip } from './RaceStrip';
import trained from './rival.json';
import { type Choice, Rival } from './RivalBrain';
import { RivalView } from './RivalView';

export interface RaceHooks extends Omit<CarHooks, 'car' | 'setHeadlights' | 'nextCamera' | 'tactic'> {
  scene: Scene;
  ground: Ground;
  /** The player's own car, which races first. */
  car: VehiclePhysics;
  model(): VehicleModel;
}

/** What the rival calls out as it makes a move. */
const CALLS: Record<Exclude<Choice, 'wait'>, string> = { boost: 'Boosting!', overtake: 'Coming past!', block: "You're not getting past me." };

const HINTS = ['Go fast', 'Slow down a bit'];

/** "AI race mode": two cars, two message boxes and one model that reads for both. */
export class RaceMode {
  readonly race: Race;
  private rival: VehicleConfig;
  private readonly rivalCar: VehiclePhysics;
  private rivalModel: VehicleModel;
  private readonly spray = new TyreSpray();
  private readonly tracks = new TyreTracks();
  private readonly strip: RaceStrip;
  private readonly boxes: TalkBox[];
  private readonly heads: HTMLElement[] = [];
  private readonly row = document.createElement('div');
  /** The car the camera stays with, or null to frame both. */
  private watching: number | null = null;
  /** Makes the second car's moves, unless the player commands both. */
  private mind: Rival | null = null;
  private readonly thinking: RivalView;
  /** Races started so far, so an answer that arrives late is dropped. */
  private round = 0;

  constructor(parent: HTMLElement, private readonly brain: ModelBrain, private readonly hooks: RaceHooks) {
    this.rival = vehicles[1];
    this.rivalCar = new VehiclePhysics(this.rival, hooks.ground);
    this.rivalModel = new Model(this.rival);
    this.race = new Race([hooks.car, this.rivalCar]);
    this.strip = new RaceStrip(parent, () => this.nextView());
    this.row.className = 'race-boxes';
    parent.append(this.row);
    this.boxes = ['the first car', 'the second car'].map((label, i) => {
      const box = new TalkBox(this.row, (text) => void this.hear(i, text), label);
      const head = document.createElement('header');
      box.prepend(head);
      box.setPlaceholder(HINTS[i]);
      this.heads.push(head);
      return box;
    });
    this.thinking = new RivalView();
    this.boxes[1].append(this.thinking.root);
    this.boxes.forEach((box, i) => (box.onTab = () => this.boxes[this.mind ? i : 1 - i].focus()));
    // One download serves both cars, so one box is enough to report it.
    brain.watch(() => this.boxes[0].note(brain.note));
  }

  /** Line both cars up. The rival is always a different car. */
  start(vehicle: VehicleConfig, z: number, headlights: boolean): void {
    const { car, scene, world } = this.hooks;
    this.round++;
    const rival = rivalOf(vehicle);
    if (rival !== this.rival) {
      this.rival = rival;
      this.rivalModel.dispose();
      this.rivalModel = new Model(rival);
    }
    car.config = raceCar(vehicle);
    this.rivalCar.config = raceCar(rival);
    this.rivalModel.setHeadlights(headlights);
    scene.add(this.rivalModel.root, this.spray.points, this.tracks.mesh);
    this.spray.clear();
    this.tracks.clear();
    const { terrain } = world();
    const level = settings.rival;
    const second = this.race.racers[1];
    this.mind = level === 'you' ? null : new Rival(trained[level], trained.typical[level]);
    second.self = this.mind !== null;
    this.race.start(terrain, z);
    if (level !== 'you') second.pilot.cruise = raceConfig.rivalPace[level];
    this.boxes[1].setListening(!this.mind);
    this.thinking.start(this.mind, rival.colors.body);
    if (this.mind) this.thinking.show(this.mind.look(this.race, second, terrain), true);
    this.hooks.model().update(car, 1, 0);
    this.rivalModel.update(this.rivalCar, 1, 0);
    this.strip.start(this.race);
    this.showWatching();
    // Each car's box and dot wear its paint.
    this.heads.forEach((head, i) => head.style.setProperty('--car', this.race.racers[i].car.config.colors.body));
    for (const racer of this.race.racers) this.say(racer, `${racer.car.config.name} here. How should I race?`);
    if (this.mind) this.say(second, `${this.rival.name} here. ${level === 'hard' ? 'I race flat out, so ask your car to go faster!' : 'I make my own moves. Ready when you are!'}`);
    for (const box of this.boxes) box.offer(START_EXAMPLES, START_EXAMPLES.length, true);
  }

  /** Take the second car away again. */
  stop(): void {
    this.round++;
    this.rivalModel.root.removeFromParent();
    this.spray.points.removeFromParent();
    this.tracks.mesh.removeFromParent();
  }

  step(dt: number): void {
    const world = this.hooks.world();
    if (this.mind) {
      const move = this.mind.step(this.race, this.race.racers[1], world.terrain);
      if (this.mind.thought) this.thinking.show(this.mind.thought);
      if (move !== 'wait') this.say(this.race.racers[1], CALLS[move]);
    }
    this.race.step(dt, world.terrain, (car) => {
      world.forEachSolid(car.position.x, car.position.z, (solid) => car.pushFrom(solid.x, solid.z, solid.radius));
    });
  }

  /** Bring everything the player sees up to date. */
  draw(alpha: number, dt: number, moving: boolean, time: number, pixelHeight: number, light: number): void {
    if (moving) {
      this.rivalModel.update(this.rivalCar, alpha, dt);
      this.tracks.update(this.rivalCar, time);
    }
    this.spray.update(this.rivalCar, moving ? dt : 0, pixelHeight, light);
    this.strip.update(this.race, this.hooks.world().terrain.goal.z, this.bottom);
    const { leader, clock } = this.race;
    this.race.racers.forEach((racer, i) => {
      const { car, time: done } = racer;
      const place = done !== null ? `finished in ${done.toFixed(1)} s` : clock < 0 ? '' : racer === leader ? '1st' : '2nd';
      const speed = clock < 0 ? (racer.ready ? 'ready' : 'waiting for you') : `${Math.round(Math.abs(car.forwardSpeed) * 3.6)} km/h`;
      const boosts = racer.boosts === 1 ? '1 boost' : `${racer.boosts || 'no'} boosts`;
      const text = [car.config.name, place, done === null ? speed : '', done === null ? boosts : ''].filter(Boolean).join(' · ');
      if (this.heads[i].textContent !== text) this.heads[i].textContent = text;
    });
  }

  /** Both cars, then each car on its own. */
  nextView(): void {
    this.watching = this.watching === null ? 0 : this.watching === 0 ? 1 : null;
    this.showWatching();
  }

  private showWatching(): void {
    this.strip.setWatching(this.watching === null ? null : this.race.racers[this.watching].car.config.name);
  }

  /** The car to follow first, and the direction of the trail there. `solo` keeps the camera on that car alone. */
  get view(): { cars: [Object3D, Object3D]; yaw: number; solo: boolean } {
    const own = this.hooks.model().root;
    const other = this.rivalModel.root;
    const rivalFirst = this.watching === null ? this.race.leader.car === this.rivalCar : this.watching === 1;
    const [first, second] = rivalFirst ? [other, own] : [own, other];
    const { route } = this.hooks.world().terrain;
    const { z } = first.position;
    return { cars: [first, second], solo: this.watching !== null, yaw: Math.atan2(route.xAt(z + 18) - route.xAt(z - 14), 32) };
  }

  /** Winner's name, and both times. */
  get result(): [winner: string, details: string] {
    const [first, second] = this.race.finished;
    const other = this.race.racers.find((r) => r !== first)!;
    const { goal } = this.hooks.world().terrain;
    const left = Math.max(goal.z - other.car.position.z, 0);
    const behind = second
      ? `${second.car.config.name} came in ${(second.time! - first.time!).toFixed(1)} s later.`
      : `${other.car.config.name} still had ${Math.round(left / 10) * 10} m to go.`;
    return [first.car.config.name, `Finished in ${first.time!.toFixed(1)} s. ${behind}`];
  }

  setVisible(visible: boolean): void {
    if (visible) this.brain.load();
    this.row.classList.toggle('shown', visible);
    this.strip.setVisible(visible);
    for (const box of this.boxes) box.setVisible(visible);
  }

  setHeadlights(on: boolean): void {
    this.rivalModel.setHeadlights(on);
  }

  get bottom(): number {
    return Math.max(...this.boxes.map((box) => box.bottom));
  }

  focus(): void {
    if (!this.boxes[1].focused) this.boxes[0].focus();
  }

  private say(racer: Racer, text: string, heard = '', understood: string[] = []): void {
    this.boxes[this.race.racers.indexOf(racer)].say(text, heard, understood);
  }

  /** Before the start: check that the car knows how to race, and get going once both do. */
  private prepare(racer: Racer, command: Command, reply: string): string {
    if (!this.race.prepare(racer, command, this.hooks.world().terrain)) return "That won't get me to the finish. How should I race?";
    if (!racer.ready) return `${reply} And how should I race?`;
    if (!this.race.waiting) {
      // Let the lights round a tapped suggestion finish first. The countdown leaves time for that.
      const { round } = this;
      setTimeout(() => {
        if (round === this.round) for (const box of this.boxes) box.offer(RACE_EXAMPLES);
      }, JACKPOT);
    }
    return `${reply} I'm ready!`;
  }

  private async hear(i: number, text: string): Promise<void> {
    const { round } = this;
    const meanings = await this.brain.read(text);
    if (round !== this.round) return;
    if (meanings.length > 1) this.boxes[i].ask(text, meanings, (command) => this.act(i, text, command));
    else this.act(i, text, meanings[0]);
  }

  private act(i: number, text: string, command: Command): void {
    const racer = this.race.racers[i];
    if (isEmpty(command)) {
      this.say(racer, 'Sorry, I didn\'t get that. Try "go fast", "boost" or "overtake them".', text);
      return;
    }
    if (racer.time !== null) {
      this.say(racer, 'I\'ve already finished!', text, summarise(command));
      return;
    }
    const model = i ? this.rivalModel : this.hooks.model();
    const reply = obey(command, racer.pilot, {
      ...this.hooks, car: racer.car, setHeadlights: (on) => model.setHeadlights(on), nextCamera: () => {
        this.nextView();
        return true;
      },
      tactic: (tactic) => this.race.use(tactic, racer, this.hooks.world().terrain),
    });
    this.say(racer, this.race.waiting ? this.prepare(racer, command, reply) : reply, text, summarise(command));
  }
}
