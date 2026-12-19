import { qualityPresets, type QualityId } from '../config/quality';
import { saveSettings, settings } from '../core/settings';
import type { EnvironmentConfig } from '../environments/types';
import type { VehicleConfig } from '../vehicle/types';
import { environmentArt, vehicleArt } from './cardArt';
import { icons } from './icons';
import { onTap } from './onTap';

export interface PauseMenuHooks {
  environments: EnvironmentConfig[];
  onOpenChange(open: boolean): void;
  vehicles: VehicleConfig[];
  onEnvironment(env: EnvironmentConfig): void;
  onVehicle(vehicle: VehicleConfig): void;
  onTitle(): void;
  onRestart(): void;
  onHeadlights(on: boolean): void;
  onSettings(): void;
}

const VOLUMES = [
  ['master', 'Volume', 'volume'], ['music', 'Music', 'music'], ['effects', 'Car', 'wheel'], ['ambience', 'Nature', 'wind'],
] as const;
const SWITCHES = [
  ['dayNight', 'Day and night', 'dayNight'], ['rain', 'Soft rain', 'wiper'], ['muted', 'Mute', 'mute'], ['miniature', 'Miniature blur', 'miniature'],
  ['stickRight', 'Joystick right', 'stickRight'],
] as const;

/** Esc menu: resume, change place, sound and graphics. */
export class PauseMenu {
  open = false;
  private readonly root: HTMLElement;
  private readonly button: HTMLButtonElement;

  constructor(parent: HTMLElement, private readonly hooks: PauseMenuHooks) {
    this.button = document.createElement('button');
    this.button.className = 'menu-button';
    this.button.setAttribute('aria-label', 'Menu');
    this.button.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';
    onTap(this.button, () => this.setOpen(true));

    this.root = document.createElement('section');
    this.root.className = 'pause';
    this.root.inert = true;
    this.root.setAttribute('aria-label', 'Paused');
    this.root.innerHTML = `
      <div class="pause-card">
        <header>
          <h1>Paused</h1>
          <button data-action="resume" class="primary">${icons.play}Resume</button>
          <button data-action="restart">${icons.flag}Back to the start</button>
          <button data-action="title">${icons.home}Title screen</button>
        </header>
        <div class="columns"><div>
          <h2>Where to drive</h2>
          <div class="cards places">${hooks.environments.map((e) => `<button class="card" data-env="${e.id}">${environmentArt(e)}<b>${e.name}</b></button>`).join('')}</div>
          <h2>Car</h2>
          <div class="cards cars">${hooks.vehicles.map((v) => `<button class="card" data-vehicle="${v.id}">${vehicleArt(v)}<b>${v.name}</b></button>`).join('')}</div>
        </div><div>
          <h2>Sound</h2>
          ${VOLUMES.map(([key, label, icon]) => `<label class="slider">${icons[icon]}<span>${label}</span><input type="range" min="0" max="1" step="0.01" data-volume="${key}"></label>`).join('')}
          <h2>Graphics</h2>
          <div class="segments">${Object.keys(qualityPresets).map((q) => `<button data-quality="${q}">${q[0].toUpperCase()}${q.slice(1)}</button>`).join('')}</div>
        </div></div>
        <h2>Switches</h2>
        <div class="switches">
          <label class="switch lamp"><input type="checkbox" data-lights>${icons.lowBeam}<span>Headlights</span></label>
          ${SWITCHES.map(([key, label, icon]) => `<label class="switch${key === 'stickRight' ? ' touch-only' : ''}"${key === 'rain' ? ' data-rain' : ''}><input type="checkbox" data-check="${key}">${icons[icon]}<span>${label}</span></label>`).join('')}
        </div>
      </div>`;
    parent.append(this.button, this.root);

    this.root.addEventListener('click', (e) => this.click(e.target as HTMLElement));
    this.root.addEventListener('input', (e) => this.change(e.target as HTMLInputElement));
    this.refresh();
  }

  setOpen(open: boolean): void {
    if (open === this.open) return;
    this.open = open;
    this.root.inert = !open;
    this.root.classList.toggle('shown', open);
    this.button.classList.toggle('faded', open);
    if (open) this.root.querySelector<HTMLElement>('[data-action=resume]')!.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
    this.hooks.onOpenChange(open);
  }

  setVisible(visible: boolean): void {
    this.button.classList.toggle('faded', !visible);
    this.button.inert = !visible;
  }

  setHeadlights(on: boolean): void {
    this.root.querySelector<HTMLInputElement>('[data-lights]')!.checked = on;
  }

  /** Match the controls to the current settings. */
  refresh(env?: EnvironmentConfig, vehicle?: VehicleConfig): void {
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-volume]')) {
      const value = settings[input.dataset.volume as 'master'];
      input.value = String(value);
      input.style.setProperty('--fill', `${value * 100}%`);
    }
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-check]')) {
      input.checked = settings[input.dataset.check as 'muted'];
    }
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-quality]')) {
      b.setAttribute('aria-pressed', String(b.dataset.quality === settings.quality));
    }
    if (!env || !vehicle) return;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-env], [data-vehicle]')) {
      b.setAttribute('aria-pressed', String(b.dataset.env === env.id || b.dataset.vehicle === vehicle.id));
    }
    this.root.querySelector<HTMLElement>('[data-rain]')!.hidden = !env.canRain;
  }

  private click(target: HTMLElement): void {
    // Clicks can land on the picture or icon inside a button.
    const { action, env, vehicle, quality } = target.closest('button')?.dataset ?? {};
    if (target === this.root || action === 'resume') this.setOpen(false);
    else if (action === 'restart') {
      this.setOpen(false);
      this.hooks.onRestart();
    } else if (action === 'title') {
      this.setOpen(false);
      this.hooks.onTitle();
    } else if (vehicle) {
      this.setOpen(false);
      this.hooks.onVehicle(this.hooks.vehicles.find((v) => v.id === vehicle)!);
    } else if (env) {
      this.setOpen(false);
      this.hooks.onEnvironment(this.hooks.environments.find((e) => e.id === env)!);
    } else if (quality) {
      settings.quality = quality as QualityId;
      this.commit();
    }
  }

  private change(input: HTMLInputElement): void {
    if ('lights' in input.dataset) {
      this.hooks.onHeadlights(input.checked);
      return;
    }
    if (input.dataset.volume) settings[input.dataset.volume as 'master'] = Number(input.value);
    if (input.dataset.check) settings[input.dataset.check as 'muted'] = input.checked;
    this.commit();
  }

  private commit(): void {
    saveSettings();
    this.refresh();
    this.hooks.onSettings();
  }
}
