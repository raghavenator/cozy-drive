import { type RaceDriver, settings } from '../core/settings';
import type { EnvironmentConfig } from '../environments/types';
import { rivalOf } from '../vehicle';
import type { VehicleConfig } from '../vehicle/types';
import { environmentArt, vehicleArt } from './cardArt';
import { icons } from './icons';

export interface TitleHooks {
  environments: EnvironmentConfig[];
  vehicles: VehicleConfig[];
  onEnvironment(env: EnvironmentConfig): void;
  onVehicle(vehicle: VehicleConfig): void;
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

/** First screen: pick a mode, a place and a car, with the last two shown live behind it. */
export class TitleScreen {
  private readonly root = document.createElement('section');
  private readonly drive: HTMLButtonElement;
  private vehicle: VehicleConfig | null = null;
  /** Remembered while the player looks at the other mode. */
  private aiDrive: AiDrive = settings.race ? 'race' : 'talk';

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
          <button class="card" data-ai="race"><b>AI race</b><small>Two cars, one trail</small></button>
        </div>
        ${(['own', 'rival'] as const).map((car) => `
        <div class="rivals" role="group" data-driver="${car}">
          <span></span>
          <button data-car="${car}" data-level="you">You</button>
          <button data-car="${car}" data-level="easy">Easy rival</button>
          <button data-car="${car}" data-level="hard">Hard rival</button>
        </div>`).join('')}
        <h2>Where to?</h2>
        <div class="cards places">${hooks.environments.map((e) => `
          <button class="card" data-env="${e.id}">${environmentArt(e)}<b>${e.name}</b><small>${e.tagline}</small></button>`).join('')}</div>
        <h2 data-car-heading></h2>
        <div class="cards cars">${hooks.vehicles.map((v) => `
          <button class="card" data-vehicle="${v.id}">${vehicleArt(v)}<b>${v.name}</b><small>${v.tagline}</small></button>`).join('')}</div>
        <footer>
          <button class="drive">Drive</button>
          <label class="bet-switch"><input type="checkbox">Bet BUX on the race</label>
        </footer>
      </div>`;
    parent.append(this.root);
    this.drive = this.root.querySelector('.drive')!;
    this.root.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.card, [data-mode], [data-level]');
      if (card?.dataset.mode) this.choose(card.dataset.mode as Mode);
      if (card?.dataset.ai) this.choose('ai', card.dataset.ai as AiDrive);
      if (card?.dataset.level) {
        settings[card.dataset.car as 'own' | 'rival'] = card.dataset.level as RaceDriver;
        this.choose('ai', 'race');
      }
      if (card?.dataset.env) hooks.onEnvironment(hooks.environments.find((v) => v.id === card.dataset.env)!);
      if (card?.dataset.vehicle) hooks.onVehicle(hooks.vehicles.find((v) => v.id === card.dataset.vehicle)!);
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

  private choose(mode: Mode, aiDrive = this.aiDrive): void {
    this.aiDrive = aiDrive;
    settings.talk = mode === 'ai' && aiDrive === 'talk';
    settings.race = mode === 'ai' && aiDrive === 'race';
    this.hooks.onSettings();
    this.showMode();
  }

  refresh(env: EnvironmentConfig, vehicle: VehicleConfig): void {
    this.vehicle = vehicle;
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
    for (const button of this.root.querySelectorAll<HTMLElement>('[data-mode], [data-ai], [data-level]')) {
      const { mode: own, ai, level, car } = button.dataset;
      button.setAttribute('aria-pressed', String(own ? own === mode : level ? level === settings[car as 'own' | 'rival'] : ai === this.aiDrive));
    }
    this.root.querySelector('header p')!.textContent = TAGLINES[mode];
    this.root.querySelector('[data-car-heading]')!.textContent = settings.race && this.vehicle
      ? `Which car? It races ${rivalOf(this.vehicle).name}`
      : 'Which car?';
    if (this.vehicle) {
      const names = { own: this.vehicle.name, rival: rivalOf(this.vehicle).name };
      for (const row of this.root.querySelectorAll<HTMLElement>('.rivals')) {
        const name = names[row.dataset.driver as 'own' | 'rival'];
        row.querySelector('span')!.textContent = name;
        row.setAttribute('aria-label', `Who drives ${name}`);
      }
    }
    const watching = settings.own !== 'you' && settings.rival !== 'you';
    this.drive.textContent = settings.race ? (watching ? 'Watch the race' : 'Race') : 'Drive';
  }
}
