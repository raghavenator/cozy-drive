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
import { onTap } from '../ui/onTap';
import { TalkBox } from '../ui/TalkBox';
import type { BetResult } from '../ui/Winnings';
import { lineup } from '../vehicle';
import type { VehicleConfig } from '../vehicle/types';
import { VehicleModel } from '../vehicle/VehicleModel';
import { VehiclePhysics } from '../vehicle/VehiclePhysics';
import type { Ground } from '../world/Ground';
import { BetPanel } from './BetPanel';
import driving from './driver.json';
import { AiDriver } from './DriverBrain';
import { DriverView } from './DriverView';
import { chances, snapshot } from './Odds';
import odds from './odds.json';
import { Race, raceCar, type Racer } from './Race';
import { list, RaceStrip } from './RaceStrip';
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

const HINTS = ['Go fast', 'Slow down a bit', 'Overtake them', 'Boost'];

const PLACES = ['1st', '2nd', '3rd', '4th'];

/** A car besides the player's own, with everything that is drawn for it. */
interface Extra { car: VehiclePhysics; model: VehicleModel; spray: TyreSpray; tracks: TyreTracks }

/** Only touches the page when something changed. */
function put(element: Element, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** "AI race mode": two to four cars, a message box for each, and one model that reads for all of them. */
export class RaceMode {
  race: Race;
  private extras: Extra[] = [];
  private readonly strip: RaceStrip;
  private readonly boxes: TalkBox[];
  private readonly heads: HTMLElement[] = [];
  private readonly row = document.createElement('div');
  /** On small screens, with too many cars for every box: a button for each, and the box on show. */
  private readonly tabs = document.createElement('nav');
  private picked = 0;
  /** The car the camera stays with, or null to frame them all. */
  private watching: number | null = null;
  /** Makes each car's moves, or null for a car the player commands. */
  private minds: (Rival | null)[] = [null];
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
    this.race = new Race([hooks.car]);
    this.strip = new RaceStrip(parent, () => this.nextView());
    this.bets = new BetPanel(parent, () => (this.race.held = false));
    this.row.className = 'race-boxes';
    parent.append(this.row);
    this.row.append(this.tabs);
    this.tabs.setAttribute('aria-label', 'Cars');
    this.boxes = ['the first car', 'the second car', 'the third car', 'the fourth car'].map((label, i) => {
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
    this.boxes.forEach((box, i) => (box.onTab = () => {
      // On to the next car that listens.
      const next = [...this.minds.keys()].map((_, k) => (i + 1 + k) % this.minds.length).find((k) => !this.minds[k])!;
      this.pick(next);
      this.boxes[next].focus();
    }));
    brain.watch(() => this.showNote());
  }

  /** Line the cars up. */
  start(vehicle: VehicleConfig, z: number, headlights: boolean): void {
    const { car, scene, world } = this.hooks;
    this.round++;
    const cars = lineup(vehicle);
    const many = cars.length > 2;
    this.stopShowing();
    for (const { model } of this.extras) model.dispose();
    car.config = raceCar(vehicle);
    this.extras = cars.slice(1).map((config, i) => {
      const { spray, tracks, car: old } = this.extras[i] ?? {};
      const extra = {
        car: old ?? new VehiclePhysics(config, this.hooks.ground),
        model: new VehicleModel(config, many ? 1 : 2), spray: spray ?? new TyreSpray(), tracks: tracks ?? new TyreTracks(),
      };
      extra.car.config = raceCar(config);
      extra.model.setHeadlights(headlights);
      extra.spray.clear();
      extra.tracks.clear();
      scene.add(extra.model.root, extra.spray.points, extra.tracks.mesh);
      return extra;
    });
    this.race = new Race([car, ...this.extras.map((extra) => extra.car)]);
    const { terrain } = world();
    const { racers } = this.race;
    const levels = settings.racers.map(({ level }) => level);
    this.minds = levels.map((level) => (level === 'you' ? null : new Rival(trained[level], trained.typical[level])));
    racers.forEach((racer, i) => {
      racer.self = this.minds[i] !== null;
      racer.driver = settings.racers[i].wheel === 'ai' ? new AiDriver(driving) : null;
      this.wheels[i].start(racer.driver, racer.car.config.colors.body);
    });
    // Nobody gets the front row by right: with two rows, the places are drawn.
    const grid = racers.map((_, i) => i);
    if (many) grid.forEach((place, i) => {
      const j = i + Math.floor(Math.random() * (grid.length - i));
      [grid[i], grid[j]] = [grid[j], place];
    });
    this.race.start(terrain, z, grid);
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
    this.row.classList.toggle('many', many);
    this.boxes.forEach((box, i) => box.setUsed(i < racers.length));
    this.showTabs();
    this.watching = this.watching !== null && this.watching < racers.length ? this.watching : null;
    this.betting = settings.bets;
    // Nobody has to say anything to two rivals, so give the player time to bet.
    this.race.held = this.duel && this.betting;
    this.nextOdds = 0;
    this.bets.start(racers.map(({ car: { config } }) => config));
    this.showNote();
    this.hooks.model().update(car, 1, 0);
    for (const extra of this.extras) extra.model.update(extra.car, 1, 0);
    this.strip.start(this.race);
    this.showWatching();
    racers.forEach((racer, i) => (this.heads[i].innerHTML = `${vehicleTile(racer.car.config)}<div><span></span><small></small></div><b></b>`));
    for (const racer of this.race.racers) this.say(racer, `${racer.car.config.name} here. How should I race?`);
    racers.forEach((racer, i) => {
      const { name } = racer.car.config;
      if (!this.minds[i]) return;
      if (this.duel) this.say(racer, `${name} here, the ${levels[i]} rival.`);
      else this.say(racer, `${name} here. ${levels[i] === 'hard' ? (many ? 'I race flat out!' : 'I race flat out, so ask your car to go faster!') : 'I make my own moves. Ready when you are!'}`);
    });
    for (const box of this.boxes) box.offer(START_EXAMPLES, START_EXAMPLES.length, !many);
  }

  /** Take the other cars away again. */
  stop(): void {
    this.round++;
    this.stopShowing();
  }

  private stopShowing(): void {
    for (const { model, spray, tracks } of this.extras) {
      for (const thing of [model.root, spray.points, tracks.mesh]) thing.removeFromParent();
    }
  }

  /** The buttons that switch between cars, for screens with room for one box. */
  private showTabs(): void {
    this.tabs.replaceChildren(...this.race.racers.map(({ car }, i) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.setAttribute('aria-label', car.config.name);
      tab.innerHTML = `${vehicleTile(car.config)}<div><small></small><em></em></div>`;
      tab.addEventListener('mousedown', (e) => e.preventDefault());
      onTap(tab, () => this.pick(i));
      return tab;
    }));
    this.pick(Math.max(this.minds.indexOf(null), 0));
  }

  private pick(car: number): void {
    this.picked = car;
    [...this.tabs.children].forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === car)));
    this.boxes.forEach((box, i) => box.setPicked(i === car));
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
    for (const { car, model, spray, tracks } of this.extras) {
      if (moving) {
        model.update(car, alpha, dt);
        tracks.update(car, time);
      }
      spray.update(car, moving ? dt : 0, pixelHeight, light);
    }
    this.strip.update(this.race, this.hooks.world().terrain.goal.z, this.bottom, this.side);
    if (this.betting) this.showOdds();
    for (const view of this.wheels) view.draw();
    const { standings, clock } = this.race;
    // On small screens the speed is on the car's button instead, just above its box.
    const tabbed = this.row.classList.contains('tabbed');
    const many = this.race.racers.length > 2 && !tabbed;
    this.race.racers.forEach((racer, i) => {
      const { car, time: done } = racer;
      const place = PLACES[standings.indexOf(racer)];
      const racing = clock >= 0 && done === null;
      const state = done !== null ? `finished in ${done.toFixed(1)} s` : racing ? place : racer.ready ? 'ready' : 'waiting for you';
      const speed = racing ? `${Math.round(Math.abs(car.forwardSpeed) * 3.6)} km/h` : '';
      const boosts = racer.boosts === 1 ? '1 boost' : `${racer.boosts || 'no'} boosts`;
      const facts = done === null ? [this.duel ? LEVELS[settings.racers[i].level] : '', boosts] : [];
      const [first, second, fast] = this.heads[i].querySelectorAll('div > span, small, b');
      // Narrow boxes have two short lines, wide ones a single long one.
      put(first, (many ? [car.config.name, state] : [car.config.name, state, ...facts]).filter(Boolean).join(' · '));
      put(second, many ? facts.filter(Boolean).join(' · ') : '');
      put(fast, tabbed ? '' : speed);
      const [short, small] = this.tabs.children[i].querySelectorAll('small, em');
      put(short, clock < 0 ? (racer.ready ? 'ready' : 'waiting') : place);
      put(small, speed);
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
    this.bets.update(chances(odds, snapshot(race, settings.racers.map(({ level }) => level), terrain)), race.held, at);
  }

  /** All the cars, then each on its own. */
  nextView(): void {
    this.watching = this.watching === null ? 0 : this.watching + 1 < this.race.racers.length ? this.watching + 1 : null;
    this.showWatching();
  }

  private showWatching(): void {
    this.strip.setWatching(this.watching === null ? null : this.race.racers[this.watching].car.config.name);
  }

  private model(i: number): VehicleModel {
    return i ? this.extras[i - 1].model : this.hooks.model();
  }

  /** The car to follow first, and the direction of the trail there. `solo` keeps the camera on that car alone. */
  get view(): { cars: Object3D[]; yaw: number; solo: boolean } {
    const { racers, leader } = this.race;
    const cars = racers.map((_, i) => this.model(i).root);
    const [first] = cars.splice(this.watching ?? racers.indexOf(leader), 1);
    const { route } = this.hooks.world().terrain;
    const { z } = first.position;
    return { cars: [first, ...cars], solo: this.watching !== null, yaw: Math.atan2(route.xAt(z + 18) - route.xAt(z - 14), 32) };
  }

  /** Winner's name, how far behind the others were, and how the bets went. */
  get result(): [winner: string, details: string, bets: BetResult | null] {
    const [first, ...others] = this.race.standings;
    const { goal } = this.hooks.world().terrain;
    const left = ({ car }: Racer) => `${Math.round(Math.max(goal.z - car.position.z, 0) / 10) * 10} m to go`;
    const after = ({ time }: Racer) => `${(time! - first.time!).toFixed(1)} s`;
    const [second] = others;
    const behind = others.length > 1
      ? `Then came ${list(others.map((racer) => `${racer.car.config.name} (${racer.time === null ? left(racer) : `+${after(racer)}`})`))}.`
      : second.time === null ? `${second.car.config.name} still had ${left(second)}.` : `${second.car.config.name} came in ${after(second)} later.`;
    if (this.betting) this.showOdds();
    return [first.car.config.name, `Finished in ${first.time!.toFixed(1)} s. ${behind}`, this.betting ? this.bets.outcome : null];
  }

  setVisible(visible: boolean): void {
    // Two rivals never read anything, so they need no download.
    if (visible && !this.duel) this.brain.load();
    this.row.classList.toggle('shown', visible);
    this.strip.setVisible(visible);
    this.bets.setVisible(visible && this.betting);
    this.boxes.forEach((box, i) => box.setVisible(visible && i < this.race.racers.length));
    const small = document.body.classList.contains('touch') || window.innerWidth < 960;
    const tabbed = small && this.race.racers.length > 2;
    this.row.classList.toggle('tabbed', tabbed);
    this.row.classList.toggle('beside', tabbed && window.innerHeight <= 500);
  }

  setHeadlights(on: boolean): void {
    for (const { model } of this.extras) model.setHeadlights(on);
  }

  /** Pixels covered from the left on a phone held sideways, where the cars are beside the one box instead of below it. */
  get side(): number {
    return this.beside ? this.row.getBoundingClientRect().right : 0;
  }

  private get beside(): boolean {
    return this.row.classList.contains('beside') && this.row.classList.contains('shown');
  }

  get bottom(): number {
    if (this.beside) return this.tabs.getBoundingClientRect().bottom;
    return Math.max(...this.boxes.map((box) => box.bottom));
  }

  get top(): number {
    return this.row.getBoundingClientRect().top;
  }

  /** Pixels the bets take from the bottom of a phone's screen. */
  get betsHeight(): number {
    return this.bets.height;
  }

  /** Only rivals, and the player just watches. */
  private get duel(): boolean {
    return this.minds.every((mind) => mind !== null);
  }

  /** The boxes fill the bottom of a computer's screen: both networks are on show, or there are more than two cars. */
  get wideOpen(): boolean {
    return this.race.racers.length > 2 || (this.duel && settings.thoughts);
  }

  /** One download serves every car, so one box is enough to report it. */
  private showNote(): void {
    const reader = this.minds.indexOf(null);
    this.boxes.forEach((box, i) => box.note(i === reader ? this.brain.note : ''));
  }

  focus(): void {
    if (this.duel || this.boxes.some((box) => box.focused)) return;
    const next = this.minds[this.picked] ? this.minds.indexOf(null) : this.picked;
    this.pick(next);
    this.boxes[next].focus();
  }

  private say(racer: Racer, text: string, heard = '', understood: string[] = []): void {
    this.boxes[this.race.racers.indexOf(racer)].say(text, heard, understood);
  }

  /** Before the start: check that the car knows how to race, and get going once they all do. */
  private prepare(racer: Racer, command: Command, reply: string): string {
    if (!this.race.prepare(racer, command, this.hooks.world().terrain)) return "That won't get me to the finish. How should I race?";
    if (!racer.ready) return `${reply} And how should I race?`;
    // The box of the next car that has to be told, once its lights are done.
    const next = this.race.racers.findIndex((other) => !other.ready);
    const { round } = this;
    if (next >= 0) setTimeout(() => round === this.round && !this.boxes.some((box) => box.focused) && this.pick(next), JACKPOT);
    if (!this.race.waiting) {
      // Let the lights round a tapped suggestion finish first. The countdown leaves time for that.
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
    const model = this.model(i);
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
