import { settings } from '../core/settings';
import type { EnvironmentConfig } from '../environments/types';
import type { VehicleConfig } from '../vehicle/types';
import { environmentArt, vehicleArt } from './cardArt';

export interface TitleHooks {
  environments: EnvironmentConfig[];
  vehicles: VehicleConfig[];
  onEnvironment(env: EnvironmentConfig): void;
  onVehicle(vehicle: VehicleConfig): void;
  onSettings(): void;
  onDrive(): void;
}

/** First screen: pick a place and a car, with both shown live behind it. */
export class TitleScreen {
  private readonly root = document.createElement('section');
  private readonly drive: HTMLButtonElement;

  constructor(parent: HTMLElement, hooks: TitleHooks) {
    this.root.className = 'title';
    this.root.setAttribute('aria-label', 'Cozy Drive');
    this.root.innerHTML = `
      <div class="title-panel">
        <header><h1>Cozy Drive</h1><p>Nowhere to be. Take the long way.</p></header>
        <h2>Where to?</h2>
        <div class="cards places">${hooks.environments.map((e) => `
          <button class="card" data-env="${e.id}">${environmentArt(e)}<b>${e.name}</b><small>${e.tagline}</small></button>`).join('')}</div>
        <h2>Which car?</h2>
        <div class="cards cars">${hooks.vehicles.map((v) => `
          <button class="card" data-vehicle="${v.id}">${vehicleArt(v)}<b>${v.name}</b><small>${v.tagline}</small></button>`).join('')}</div>
        <footer>
          <button class="drive">Drive</button>
          <label><input type="checkbox" data-check="dayNight">Day and night</label>
          <label data-rain><input type="checkbox" data-check="rain">Soft rain</label>
          <label><input type="checkbox" data-check="talk">Talk to the car</label>
          <label><input type="checkbox" data-check="race">AI race mode</label>
        </footer>
      </div>`;
    parent.append(this.root);
    this.drive = this.root.querySelector('.drive')!;
    this.root.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.card');
      if (card?.dataset.env) hooks.onEnvironment(hooks.environments.find((v) => v.id === card.dataset.env)!);
      if (card?.dataset.vehicle) hooks.onVehicle(hooks.vehicles.find((v) => v.id === card.dataset.vehicle)!);
    });
    this.root.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      const { check } = input.dataset;
      settings[check as 'rain'] = input.checked;
      // Two ways of driving by typing, so only one at a time.
      const other = check === 'race' ? 'talk' : check === 'talk' ? 'race' : null;
      if (other && input.checked) {
        settings[other] = false;
        this.root.querySelector<HTMLInputElement>(`[data-check=${other}]`)!.checked = false;
      }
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

  refresh(env: EnvironmentConfig, vehicle: VehicleConfig): void {
    for (const card of this.root.querySelectorAll<HTMLElement>('.card')) {
      const on = card.dataset.env === env.id || card.dataset.vehicle === vehicle.id;
      card.setAttribute('aria-pressed', String(on));
    }
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-check]')) {
      input.checked = settings[input.dataset.check as 'rain'];
    }
    this.root.querySelector<HTMLElement>('[data-rain]')!.hidden = !env.canRain;
  }
}
