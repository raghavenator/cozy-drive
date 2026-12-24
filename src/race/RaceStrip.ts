import { icons } from '../ui/icons';
import { onTap } from '../ui/onTap';
import type { Race } from './Race';

/** "Pip, Juniper and Biscuit" */
export function list(names: string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
}

/** The whole trail as a strip along the top: every car, from start to finish, and which one the camera follows. */
export class RaceStrip {
  private readonly root = document.createElement('div');
  private dots: HTMLElement[] = [];
  private readonly line: HTMLElement;
  private readonly big: HTMLElement;
  private readonly camera: HTMLButtonElement;
  private shown = '';

  constructor(parent: HTMLElement, onCamera: () => void) {
    this.root.className = 'race-strip';
    this.root.innerHTML = `<div></div><button type="button" title="Change which car the camera follows (C)">${icons.view}<span></span></button>`;
    this.line = this.root.querySelector('div')!;
    this.camera = this.root.querySelector('button')!;
    // Leaves a message box focused.
    this.camera.addEventListener('mousedown', (e) => e.preventDefault());
    onTap(this.camera, onCamera);
    this.big = document.createElement('div');
    this.big.className = 'race-count';
    this.big.setAttribute('role', 'status');
    parent.append(this.root, this.big);
  }

  /** A dot in each car's paint. */
  start(race: Race): void {
    this.dots = race.racers.map(({ car }) => {
      const dot = document.createElement('i');
      dot.style.setProperty('--car', car.config.colors.body);
      return dot;
    });
    // The first car's dot is on top.
    this.line.replaceChildren(...[...this.dots].reverse());
  }

  /** Show who the camera follows: a car's name, or null for all of them. */
  setWatching(name: string | null): void {
    const all = this.dots.length > 2 ? 'All cars' : 'Both cars';
    this.camera.querySelector('span')!.textContent = name ?? all;
    this.camera.setAttribute('aria-label', `Camera follows ${name ?? all.toLowerCase()}. Change it`);
  }

  setVisible(visible: boolean): void {
    this.camera.tabIndex = visible ? 0 : -1;
    this.root.classList.toggle('shown', visible);
    this.big.classList.toggle('shown', visible);
  }

  private ask({ racers, held }: Race): string {
    if (held) return 'Place your bets';
    const left = racers.filter((racer) => !racer.ready);
    if (left.length > 1 && left.length === racers.length) return `Tell ${left.length === 2 ? 'both' : `all ${left.length}`} cars how to race`;
    const told = racers.some((racer) => racer.ready && !racer.self);
    return `${told ? 'Now tell' : 'Tell'} ${list(left.map(({ car }) => car.config.name))} how to race`;
  }

  /** `boxes` is where the message boxes end, in pixels from the top. On phones the big text goes below them, or right of `side`. */
  update(race: Race, length: number, boxes: number, side: number): void {
    this.big.style.setProperty('--side', `${Math.round(side)}px`);
    this.big.style.setProperty('--boxes', `${Math.round(boxes)}px`);
    race.racers.forEach(({ car }, i) => {
      this.dots[i].style.left = `${Math.min(Math.max(car.position.z / length, 0), 1) * 100}%`;
    });
    const left = -race.clock;
    const text = race.waiting ? this.ask(race) : left > 0 ? String(Math.ceil(left)) : left > -1.2 ? 'Go!' : '';
    if (text === this.shown) return;
    this.big.textContent = this.shown = text;
    this.big.classList.toggle('asking', race.waiting);
  }
}
