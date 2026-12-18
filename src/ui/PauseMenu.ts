import { qualityPresets, type QualityId } from '../config/quality';
import { saveSettings, settings } from '../core/settings';
import type { EnvironmentConfig } from '../environments/types';

export interface PauseMenuHooks {
  environments: EnvironmentConfig[];
  onOpenChange(open: boolean): void;
  onEnvironment(env: EnvironmentConfig): void;
  onRestart(): void;
  onSettings(): void;
}

const VOLUMES = [['master', 'Volume'], ['music', 'Music'], ['effects', 'Car'], ['ambience', 'Wind and nature']] as const;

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
    this.button.addEventListener('click', () => this.setOpen(true));

    this.root = document.createElement('section');
    this.root.className = 'pause';
    this.root.inert = true;
    this.root.setAttribute('aria-label', 'Paused');
    this.root.innerHTML = `
      <div class="pause-card">
        <h1>Paused</h1>
        <div class="row">
          <button data-action="resume" class="primary">Resume</button>
          <button data-action="restart">Back to the start</button>
        </div>
        <h2>Where to drive</h2>
        <div class="row">${hooks.environments.map((e) => `<button data-env="${e.id}">${e.name}</button>`).join('')}</div>
        <h2>Sound</h2>
        ${VOLUMES.map(([key, label]) => `<label>${label}<input type="range" min="0" max="1" step="0.01" data-volume="${key}"></label>`).join('')}
        <label>Mute<input type="checkbox" data-check="muted"></label>
        <h2>Graphics</h2>
        <div class="row">${Object.keys(qualityPresets).map((q) => `<button data-quality="${q}">${q[0].toUpperCase()}${q.slice(1)}</button>`).join('')}</div>
        <label>Miniature blur<input type="checkbox" data-check="miniature"></label>
      </div>`;
    parent.append(this.button, this.root);

    this.root.addEventListener('click', (e) => this.click(e.target as HTMLElement));
    this.root.addEventListener('input', (e) => this.change(e.target as HTMLInputElement));
    this.refresh('');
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

  /** Match the controls to the current settings. */
  refresh(environment: string): void {
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-volume]')) {
      input.value = String(settings[input.dataset.volume as 'master']);
    }
    for (const input of this.root.querySelectorAll<HTMLInputElement>('[data-check]')) {
      input.checked = settings[input.dataset.check as 'muted'];
    }
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-quality]')) {
      b.setAttribute('aria-pressed', String(b.dataset.quality === settings.quality));
    }
    if (!environment) return;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-env]')) {
      b.setAttribute('aria-pressed', String(b.dataset.env === environment));
    }
  }

  private click(target: HTMLElement): void {
    const { action, env, quality } = target.dataset;
    if (target === this.root || action === 'resume') this.setOpen(false);
    else if (action === 'restart') {
      this.setOpen(false);
      this.hooks.onRestart();
    } else if (env) {
      this.setOpen(false);
      this.hooks.onEnvironment(this.hooks.environments.find((e) => e.id === env)!);
    } else if (quality) {
      settings.quality = quality as QualityId;
      this.commit();
    }
  }

  private change(input: HTMLInputElement): void {
    if (input.dataset.volume) settings[input.dataset.volume as 'master'] = Number(input.value);
    if (input.dataset.check) settings[input.dataset.check as 'muted'] = input.checked;
    this.commit();
  }

  private commit(): void {
    saveSettings();
    this.refresh('');
    this.hooks.onSettings();
  }
}
