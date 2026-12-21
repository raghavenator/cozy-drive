import type { Race } from './Race';

/** The whole trail as a strip along the top: both cars, the bends to slow down for, and the finish. */
export class RaceStrip {
  private readonly root = document.createElement('div');
  private readonly dots: HTMLElement[];
  private readonly big: HTMLElement;
  private shown = '';

  constructor(parent: HTMLElement) {
    this.root.className = 'race-strip';
    this.root.innerHTML = '<div><i></i><i></i></div><small>Slow down for the marked bends</small>';
    this.dots = [...this.root.querySelectorAll('i')];
    this.big = document.createElement('div');
    this.big.className = 'race-count';
    this.big.setAttribute('role', 'status');
    parent.append(this.root, this.big);
  }

  /** Mark the bends of a new trail. */
  start(race: Race, length: number): void {
    this.dots.forEach((dot, i) => dot.style.setProperty('--car', race.racers[i].car.config.colors.body));
    const line = this.root.firstElementChild!;
    line.querySelectorAll('span').forEach((mark) => mark.remove());
    for (const bend of race.bends) {
      const mark = document.createElement('span');
      mark.style.left = `${(bend.from / length) * 100}%`;
      mark.style.width = `${((bend.to - bend.from) / length) * 100}%`;
      line.prepend(mark);
    }
  }

  setVisible(visible: boolean): void {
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
