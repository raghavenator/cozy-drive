import type { Object3D, Scene } from 'three';
import { raceConfig } from '../config/race';
import { saveSettings, settings } from '../core/settings';
import { TyreSpray } from '../effects/TyreSpray';
import { TyreTracks } from '../effects/TyreTracks';
import { type Command, isEmpty, summarise } from '../talk/commands';
import { RACE_EXAMPLES, START_EXAMPLES } from '../talk/examples';
import type { ModelBrain } from '../talk/ModelBrain';
import { type CarHooks, obey } from '../talk/obey';
import { vehicleTile } from '../ui/cardArt';
import { JACKPOT } from '../ui/jackpot';
import { TalkBox } from '../ui/TalkBox';
import type { BetResult } from '../ui/Winnings';
import { rivalOf, vehicles } from '../vehicle';
import type { VehicleConfig } from '../vehicle/types';
import type { VehicleModel } from '../vehicle/VehicleModel';
import { VehicleModel as Model } from '../vehicle/VehicleModel';
import { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Ground } from '../world/Ground';
import { BetPanel } from './BetPanel';
import driving from './driver.json';
import { AiDriver } from './DriverBrain';
import { DriverView } from './DriverView';
import { chance } from './Odds';
import odds from './odds.json';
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

const LEVELS = { you: '', easy: 'easy', hard: 'hard' };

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
  /** Makes each car's moves, or null for a car the player commands. */
  private minds: (Rival | null)[] = [null, null];
  private readonly thinking: RivalView[];
  private readonly wheels: DriverView[];
  private readonly bets: BetPanel;
  /** Betting is on for this race. */
  private betting = false;
  /** Milliseconds, when the odds are next due. */
  private nextOdds = 0;
  /** Races started so far, so an answer that arrives late is dropped. */
  private round = 0;

  constructor(parent: HTMLElement, private readonly brain: ModelBrain, private readonly hooks: RaceHooks) {
    this.rival = vehicles[1];
    this.rivalCar = new VehiclePhysics(this.rival, hooks.ground);
    this.rivalModel = new Model(this.rival);
    this.race = new Race([hooks.car, this.rivalCar]);
    this.strip = new RaceStrip(parent, () => this.nextView());
    this.bets = new BetPanel(parent, () => (this.race.held = false));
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
    this.thinking = this.boxes.map((box) => {
      const view = new RivalView(() => {
        settings.thoughts = !settings.thoughts;
        saveSettings();
        for (const each of this.thinking) each.showOpen();
      });
      box.append(view.root);
      return view;
    });
    this.wheels = this.thinking.map(({ root }) => {
      const view = new DriverView();
      root.before(view.root);
      return view;
    });
    this.boxes.forEach((box, i) => (box.onTab = () => this.boxes[this.minds[1 - i] ? i : 1 - i].focus()));
    brain.watch(() => this.showNote());
  }

  /** Line both cars up. */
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
    const { racers } = this.race;
    const levels = [settings.own, settings.rival];
    this.minds = levels.map((level) => (level === 'you' ? null : new Rival(trained[level], trained.typical[level])));
    racers.forEach((racer, i) => {
      racer.self = this.minds[i] !== null;
      racer.driver = (i ? settings.rivalWheel : settings.ownWheel) === 'ai' ? new AiDriver(driving) : null;
      this.wheels[i].start(racer.driver, racer.car.config.colors.body);
    });
    this.race.start(terrain, z);
    for (const { driver, car: it, pilot } of racers) driver?.glance(it, pilot, terrain);
    levels.forEach((level, i) => {
      const mind = this.minds[i];
      this.boxes[i].setListening(!mind);
      this.thinking[i].start(mind, racers[i].car.config.colors.body);
      if (level === 'you' || !mind) return;
      const { rivalPace, duelPace, duelLuck } = raceConfig;
      racers[i].pilot.cruise = this.duel ? duelPace + (Math.random() * 2 - 1) * duelLuck : rivalPace[level];
      this.thinking[i].show(mind.look(this.race, racers[i], terrain), true);
    });
    this.row.classList.toggle('duel', this.duel);
    this.betting = settings.bets;
    // Nobody has to say anything to two rivals, so give the player time to bet.
    this.race.held = this.duel && this.betting;
    this.nextOdds = 0;
    this.bets.start(racers.map(({ car: { config } }) => config));
    this.showNote();
    this.hooks.model().update(car, 1, 0);
    this.rivalModel.update(this.rivalCar, 1, 0);
    this.strip.start(this.race);
    this.showWatching();
    this.heads.forEach((head, i) => (head.innerHTML = `${vehicleTile(racers[i].car.config)}<span></span>`));
    for (const racer of this.race.racers) this.say(racer, `${racer.car.config.name} here. How should I race?`);
    racers.forEach((racer, i) => {
      const { name } = racer.car.config;
      if (!this.minds[i]) return;
      if (this.duel) this.say(racer, `${name} here, the ${levels[i]} rival.`);
      else this.say(racer, `${name} here. ${levels[i] === 'hard' ? 'I race flat out, so ask your car to go faster!' : 'I make my own moves. Ready when you are!'}`);
    });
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
    this.minds.forEach((mind, i) => {
      if (!mind) return;
      const move = mind.step(this.race, this.race.racers[i], world.terrain);
      if (mind.thought) this.thinking[i].show(mind.thought);
      if (move !== 'wait') this.say(this.race.racers[i], CALLS[move]);
    });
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
    if (this.betting) this.showOdds();
    for (const view of this.wheels) view.draw();
    const { leader, clock } = this.race;
    this.race.racers.forEach((racer, i) => {
      const { car, time: done } = racer;
      const place = done !== null ? `finished in ${done.toFixed(1)} s` : clock < 0 ? '' : racer === leader ? '1st' : '2nd';
      const speed = clock < 0 ? (racer.ready ? 'ready' : 'waiting for you') : `${Math.round(Math.abs(car.forwardSpeed) * 3.6)} km/h`;
      const boosts = racer.boosts === 1 ? '1 boost' : `${racer.boosts || 'no'} boosts`;
      const text = [car.config.name, this.duel && done === null ? LEVELS[i ? settings.rival : settings.own] : '', place, done === null ? speed : '', done === null ? boosts : ''].filter(Boolean).join(' · ');
      const head = this.heads[i].lastElementChild!;
      if (head.textContent !== text) head.textContent = text;
    });
  }

  private showOdds(): void {
    const { race } = this;
    const [first] = race.finished;
    if (first) {
      if (this.bets.bets.winner === null) this.bets.finish(race.racers.indexOf(first));
      return;
    }
    const now = performance.now();
    if (now < this.nextOdds) return;
    this.nextOdds = now + 250;
    const { terrain } = this.hooks.world();
    const at = race.clock < 0 ? null : race.leader.car.position.z / terrain.goal.z;
    this.bets.update(chance(odds, race, [settings.own, settings.rival], terrain), race.held, at);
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

  /** Winner's name, both times, and how the bets went. */
  get result(): [winner: string, details: string, bets: BetResult | null] {
    const [first, second] = this.race.finished;
    const other = this.race.racers.find((r) => r !== first)!;
    const { goal } = this.hooks.world().terrain;
    const left = Math.max(goal.z - other.car.position.z, 0);
    const behind = second
      ? `${second.car.config.name} came in ${(second.time! - first.time!).toFixed(1)} s later.`
      : `${other.car.config.name} still had ${Math.round(left / 10) * 10} m to go.`;
    if (this.betting) this.showOdds();
    return [first.car.config.name, `Finished in ${first.time!.toFixed(1)} s. ${behind}`, this.betting ? this.bets.outcome : null];
  }

  setVisible(visible: boolean): void {
    // Two rivals never read anything, so they need no download.
    if (visible && !this.duel) this.brain.load();
    this.row.classList.toggle('shown', visible);
    this.strip.setVisible(visible);
    this.bets.setVisible(visible && this.betting);
    for (const box of this.boxes) box.setVisible(visible);
  }

  setHeadlights(on: boolean): void {
    this.rivalModel.setHeadlights(on);
  }

  get bottom(): number {
    return Math.max(...this.boxes.map((box) => box.bottom));
  }

  get top(): number {
    return Math.min(...this.boxes.map((box) => box.top));
  }

  /** Pixels the bets take from the bottom of a phone's screen. */
  get betsHeight(): number {
    return this.bets.height;
  }

  /** Two rivals, and the player just watches. */
  private get duel(): boolean {
    return this.minds.every((mind) => mind !== null);
  }

  /** Both networks are on show, which fills the bottom of a computer's screen. */
  get wideOpen(): boolean {
    return this.duel && settings.thoughts;
  }

  /** One download serves both cars, so one box is enough to report it. */
  private showNote(): void {
    const reader = this.minds.indexOf(null);
    this.boxes.forEach((box, i) => box.note(i === reader ? this.brain.note : ''));
  }

  focus(): void {
    if (this.duel || this.boxes.some((box) => box.focused)) return;
    this.boxes[this.minds.indexOf(null)].focus();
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
