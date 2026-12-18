const HINTS: [keys: string, label: string][] = [
  ['↑ ↓ ← →', 'drive'],
  ['Space', 'handbrake'],
  ['R', 'reset'],
  ['C', 'camera'],
  ['H', 'headlights'],
  ['P', 'photo'],
  ['M', 'mute'],
  ['Esc', 'menu'],
];

/** Speedometer and soft on-screen hints. Fades away when there is nothing to say. */
export class Hud {
  private readonly speed: HTMLElement;
  private readonly speedValue: HTMLElement;
  private readonly hints: NodeListOf<HTMLElement>;
  private readonly message: HTMLElement;
  private readonly compass: HTMLElement;
  private readonly arrow: SVGElement;
  private readonly distance: HTMLElement;
  private idleTime = 0;
  private drivenTime = 0;
  private shownSpeed = -1;

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = `
      <div class="hud-message faded" role="status"></div>
      <div class="hud-compass">
        <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
          <path d="M12 2.5 19 20a.8.8 0 0 1-1.1 1L12 17.6 6.1 21A.8.8 0 0 1 5 20Z" fill="currentColor"/>
        </svg><span></span>
      </div>
      <div class="hud-hints">${HINTS.map(([k, l]) => `<span><kbd>${k}</kbd>${l}</span>`).join('')}</div>
      <div class="hud-hints hud-touch-hint">Push the stick to drive</div>
      <div class="hud-speed"><b>0</b><small>km/h</small></div>`;
    this.speed = root.querySelector('.hud-speed')!;
    this.speedValue = root.querySelector('.hud-speed b')!;
    this.compass = root.querySelector('.hud-compass')!;
    this.arrow = root.querySelector('.hud-compass svg')!;
    this.distance = root.querySelector('.hud-compass span')!;
    this.hints = root.querySelectorAll('.hud-hints');
    this.message = root.querySelector('.hud-message')!;
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  /** `turn` is the angle from where the camera looks to the goal, positive = right. */
  pointTo(metres: number, turn: number): void {
    this.arrow.style.transform = `rotate(${turn.toFixed(3)}rad)`;
    const text = metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres / 10) * 10} m`;
    if (this.distance.textContent !== text) this.distance.textContent = text;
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
    this.compass.classList.toggle('faded', this.idleTime > 6 && this.drivenTime > 0);
    // Hints leave once you are driving and return after a long rest.
    for (const hint of this.hints) hint.classList.toggle('faded', this.drivenTime > 6 && this.idleTime < 12);
    if (flipped) {
      const touch = document.body.classList.contains('touch');
      this.message.textContent = touch ? 'Tap the round arrow to roll back over' : 'Press R to roll back over';
    }
    this.message.classList.toggle('faded', !flipped);
  }
}
