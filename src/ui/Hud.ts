const HINTS: [keys: string, label: string][] = [
  ['↑ ↓ ← →', 'drive'],
  ['Space', 'handbrake'],
  ['R', 'reset'],
  ['C', 'camera'],
  ['H', 'headlights'],
  ['P', 'photo'],
  ['`', 'tuning'],
];

/** Speedometer and soft on-screen hints. Fades away when there is nothing to say. */
export class Hud {
  private readonly speed: HTMLElement;
  private readonly speedValue: HTMLElement;
  private readonly hints: HTMLElement;
  private readonly message: HTMLElement;
  private idleTime = 0;
  private drivenTime = 0;
  private shownSpeed = -1;

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="hud-message faded" role="status"></div>
      <div class="hud-hints">${HINTS.map(([k, l]) => `<span><kbd>${k}</kbd>${l}</span>`).join('')}</div>
      <div class="hud-speed"><b>0</b><small>km/h</small></div>`;
    this.speed = root.querySelector('.hud-speed')!;
    this.speedValue = root.querySelector('.hud-speed b')!;
    this.hints = root.querySelector('.hud-hints')!;
    this.message = root.querySelector('.hud-message')!;
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  update(forwardSpeed: number, flipped: boolean, dt: number): void {
    const kmh = Math.round(Math.abs(forwardSpeed) * 3.6);
    if (kmh !== this.shownSpeed) {
      this.shownSpeed = kmh;
      this.speedValue.textContent = String(kmh);
    }
    const moving = kmh > 1;
    this.idleTime = moving ? 0 : this.idleTime + dt;
    if (moving) this.drivenTime += dt;

    this.speed.classList.toggle('faded', this.idleTime > 2.5);
    // Hints leave once you are driving and return after a long rest.
    this.hints.classList.toggle('faded', this.drivenTime > 6 && this.idleTime < 12);
    this.message.textContent = flipped ? 'Press R to roll back over' : this.message.textContent;
    this.message.classList.toggle('faded', !flipped);
  }
}
