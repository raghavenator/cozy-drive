import { icons } from '../ui/icons';
import { onTap } from '../ui/onTap';
import type { Race } from './Race';

/** The whole trail as a strip along the top: both cars, from start to finish, and which one the camera follows. */
export class RaceStrip {
  private readonly root = document.createElement('div');
  private readonly dots: HTMLElement[];
  private readonly big: HTMLElement;
  private readonly camera: HTMLButtonElement;
  private shown = '';

  constructor(parent: HTMLElement, onCamera: () => void) {
    this.root.className = 'race-strip';
    this.root.innerHTML = `<div><i></i><i></i></div><button type="button" title="Change which car the camera follows (C)">${icons.view}<span></span></button>`;
    this.dots = [...this.root.querySelectorAll('i')];
    this.camera = this.root.querySelector('button')!;
    // Leaves a message box focused.
    this.camera.addEventListener('mousedown', (e) => e.preventDefault());
    onTap(this.camera, onCamera);
    this.big = document.createElement('div');
    this.big.className = 'race-count';
    this.big.setAttribute('role', 'status');
    parent.append(this.root, this.big);
  }

  /** Give the dots their cars' paint. */
  start(race: Race): void {
    this.dots.forEach((dot, i) => dot.style.setProperty('--car', race.racers[i].car.config.colors.body));
  }

  /** Show who the camera follows: a car's name, or null for both. */
  setWatching(name: string | null): void {
    this.camera.querySelector('span')!.textContent = name ?? 'Both cars';
    this.camera.setAttribute('aria-label', `Camera follows ${name ?? 'both cars'}. Change it`);
  }

  setVisible(visible: boolean): void {
    this.camera.tabIndex = visible ? 0 : -1;
    this.root.classList.toggle('shown', visible);
    this.big.classList.toggle('shown', visible);
  }

  update(race: Race, length: number): void {
    race.racers.forEach(({ car }, i) => {
      this.dots[i].style.left = `${Math.min(Math.max(car.position.z / length, 0), 1) * 100}%`;
    });
    const left = -race.clock;
    const text = left > 3 ? 'Get ready' : left > 0 ? String(Math.ceil(left)) : left > -1.2 ? 'Go!' : '';
    if (text !== this.shown) this.big.textContent = this.shown = text;
  }
}
