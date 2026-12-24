import { raceConfig } from '../config/race';
import { type RaceDriver, settings, type Wheel } from '../core/settings';
import type { EnvironmentConfig } from '../environments/types';
import { lineup } from '../vehicle';
import type { VehicleConfig } from '../vehicle/types';
import { environmentArt, vehicleArt, vehicleClose } from './cardArt';
import { icons } from './icons';

export interface TitleHooks {
  environments: EnvironmentConfig[];
  vehicles: VehicleConfig[];
  onEnvironment(env: EnvironmentConfig): void;
  onVehicle(vehicle: VehicleConfig): void;
  /** One of the cars in a race, counted from 0. */
  onRacer(i: number, vehicle: VehicleConfig): void;
  onSettings(): void;
  onDrive(): void;
}

type Mode = 'single' | 'ai';
/** What to do in AI mode, named after the setting each one turns on. */
type AiDrive = 'talk' | 'race';

const TAGLINES: Record<Mode, string> = {
  single: 'Nowhere to be. Take the long way.',
  ai: 'You type, the AI drives.',
};

/** Said after "Car 1", so the short buttons below it are clear. */
const DRIVERS: Record<RaceDriver, string> = { you: 'you give orders', easy: 'easy rival', hard: 'hard rival' };

/** First screen: pick a mode, a place and a car, with the last two shown live behind it. */
export class TitleScreen {
  private readonly root = document.createElement('section');
  private readonly drive: HTMLButtonElement;
  /** Remembered while the player looks at the other mode. */
  private aiDrive: AiDrive = settings.race ? 'race' : 'talk';

  private shown: { env: EnvironmentConfig; vehicle: VehicleConfig } | null = null;

  constructor(parent: HTMLElement, private readonly hooks: TitleHooks) {
    this.root.className = 'title';
    this.root.setAttribute('aria-label', 'Cozy Drive');
    this.root.innerHTML = `
      <div class="title-panel">
        <header><h1>Cozy Drive</h1><p></p></header>
        <div class="modes" role="group" aria-label="Mode">
          <button data-mode="single">${icons.wheel}Single player</button>
          <button data-mode="ai">${icons.ai}AI mode</button>
        </div>
        <div class="ai-drives" role="group" aria-label="Kind of drive">
          <button class="card" data-ai="talk"><b>Single drive</b><small>Tell one car where to go</small></button>
          <button class="card" data-ai="race"><b>AI race</b><small>2 to ${raceConfig.cars} cars, one trail</small></button>
        </div>
        <div class="racers">${Array.from({ length: raceConfig.cars }, (_, car) => `
          <div class="racer" role="group" aria-label="Car ${car + 1}">
            <h2>Car ${car + 1}<small data-driver="${car}"></small>${car > 1 ? `<button data-car="${car}" data-remove aria-label="Take car ${car + 1} out">×</button>` : ''}</h2>
            <div>${hooks.vehicles.map((v) => `
              <button data-car="${car}" data-pick="${v.id}"><i></i>${v.name}</button>`).join('')}</div>
            <div>
              <button data-car="${car}" data-level="you">You</button>
              <button data-car="${car}" data-level="easy" aria-label="Easy rival">Easy</button>
              <button data-car="${car}" data-level="hard" aria-label="Hard rival">Hard</button>
            </div>
            <div class="wheels" role="group" aria-label="Who steers">
              <button data-car="${car}" data-wheel="autopilot">Autopilot</button>
              <button data-car="${car}" data-wheel="ai">AI driver</button>
            </div>
          </div>`).join('')}
          <button class="add">+ Add a car</button>
        </div>
        <h2>Where to?</h2>
        <div class="cards places">${hooks.environments.map((e) => `
          <button class="card" data-env="${e.id}">${environmentArt(e)}<b>${e.name}</b><small>${e.tagline}</small></button>`).join('')}</div>
        <h2 class="which-car">Which car?</h2>
        <div class="cards cars">${hooks.vehicles.map((v) => `
          <button class="card" data-vehicle="${v.id}">${vehicleArt(v)}<b>${v.name}</b><small>${v.tagline}</small></button>`).join('')}</div>
        <footer>
          <button class="drive">Drive</button>
          <label class="bet-switch"><input type="checkbox"><span>Bet BUX on the race<small></small></span></label>
        </footer>
      </div>`;
    parent.append(this.root);
    this.drive = this.root.querySelector('.drive')!;
    this.root.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.card, [data-mode], [data-level], [data-wheel], [data-pick], [data-remove], .add');
      const picked = (id: string) => hooks.vehicles.find((v) => v.id === id)!;
      const racer = Number(card?.dataset.car);
      if (card?.dataset.mode) this.choose(card.dataset.mode as Mode);
      if (card?.dataset.ai) this.choose('ai', card.dataset.ai as AiDrive);
      if (card?.dataset.level) {
        settings.racers[racer].level = card.dataset.level as RaceDriver;
        this.choose('ai', 'race');
      }
      if (card?.dataset.wheel) {
        settings.racers[racer].wheel = card.dataset.wheel as Wheel;
        this.choose('ai', 'race');
      }
      if (card?.dataset.env) hooks.onEnvironment(hooks.environments.find((v) => v.id === card.dataset.env)!);
      if (card?.dataset.vehicle) hooks.onVehicle(picked(card.dataset.vehicle));
      if (card?.dataset.pick) hooks.onRacer(racer, picked(card.dataset.pick));
      if (card?.dataset.remove !== undefined) this.removeRacer(racer);
      if (card?.classList.contains('add')) this.addRacer();
    });
    const bets = this.root.querySelector<HTMLInputElement>('.bet-switch input')!;
    bets.checked = settings.bets;
    bets.addEventListener('change', () => {
      settings.bets = bets.checked;
      hooks.onSettings();
    });
    this.drive.addEventListener('click', () => hooks.onDrive());
  }

  show(shown: boolean): void {
    this.root.classList.toggle('shown', shown);
    this.root.inert = !shown;
    if (shown) this.drive.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  /** One more rival, in the car that is raced least so far. */
  private addRacer(): void {
    if (!this.shown || settings.racers.length >= raceConfig.cars) return;
    const cars = lineup(this.shown.vehicle).map(({ id }) => id);
    const times = (id: string) => cars.filter((other) => other === id).length;
    const vehicle = this.hooks.vehicles.map(({ id }) => id).reduce((a, b) => (times(b) < times(a) ? b : a));
    settings.racers.push({ vehicle, level: 'easy', wheel: 'autopilot' });
    this.changedRacers();
  }

  private removeRacer(i: number): void {
    settings.racers.splice(i, 1);
    this.changedRacers();
  }

  private changedRacers(): void {
    this.hooks.onSettings();
    if (this.shown) this.refresh(this.shown.env, this.shown.vehicle);
  }

  private choose(mode: Mode, aiDrive = this.aiDrive): void {
    this.aiDrive = aiDrive;
    settings.talk = mode === 'ai' && aiDrive === 'talk';
    settings.race = mode === 'ai' && aiDrive === 'race';
    this.hooks.onSettings();
    this.showMode();
  }

  refresh(env: EnvironmentConfig, vehicle: VehicleConfig): void {
    this.shown = { env, vehicle };
    const cars = lineup(vehicle);
    this.root.querySelectorAll<HTMLElement>('.racer').forEach((panel, i) => (panel.hidden = i >= cars.length));
    const add = this.root.querySelector<HTMLElement>('.add')!;
    add.hidden = cars.length >= raceConfig.cars;
    for (const button of this.root.querySelectorAll<HTMLElement>('[data-pick]')) {
      const { car, pick } = button.dataset;
      const racing = cars[Number(car)];
      button.setAttribute('aria-pressed', String(pick === racing?.id));
      // One more of the same car shows the paint it will race in.
      button.firstElementChild!.innerHTML = vehicleClose(pick === racing?.id ? racing : this.hooks.vehicles.find((v) => v.id === pick)!);
    }
    for (const card of this.root.querySelectorAll<HTMLElement>('[data-env], [data-vehicle]')) {
      const on = card.dataset.env === env.id || card.dataset.vehicle === vehicle.id;
      card.setAttribute('aria-pressed', String(on));
    }
    this.showMode();
  }

  private showMode(): void {
    const mode: Mode = settings.talk || settings.race ? 'ai' : 'single';
    this.root.classList.toggle('ai', mode === 'ai');
    this.root.classList.toggle('race', settings.race);
    for (const button of this.root.querySelectorAll<HTMLElement>('[data-mode], [data-ai], [data-level], [data-wheel]')) {
      const { mode: own, ai, level, wheel, car } = button.dataset;
      const racer = settings.racers[Number(car)];
      button.setAttribute('aria-pressed', String(own ? own === mode : wheel ? wheel === racer?.wheel : level ? level === racer?.level : ai === this.aiDrive));
    }
    this.root.querySelector('header p')!.textContent = TAGLINES[mode];
    for (const label of this.root.querySelectorAll<HTMLElement>('[data-driver]')) {
      const racer = settings.racers[Number(label.dataset.driver)];
      if (racer) label.textContent = DRIVERS[racer.level];
    }
    this.root.querySelector('.bet-switch small')!.textContent = settings.bestWin > 0 ? `Your best win: +${settings.bestWin} BUX` : '';
    const watching = settings.racers.every(({ level }) => level !== 'you');
    this.drive.textContent = settings.race ? (watching ? 'Watch the race' : 'Race') : 'Drive';
  }
}
