import { type AiDriver, LOOKS } from './DriverBrain';

const WIDTH = 232;
const HEIGHT = 74;
const INK = '#fff6e6';
const GAS = '#6fe0df';
const BRAKE = '#ff7d8c';

/** The AI driver at work: the road as it sees it, its steering wheel and its pedals. */
export class DriverView {
  readonly root = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly status: HTMLElement;
  private driver: AiDriver | null = null;
  private paint = '#ffffff';
  /** Shown a little behind the network, so 20 decisions a second do not flicker. */
  private steer = 0;
  private pedal = 0;

  constructor() {
    this.root.className = 'driving';
    this.root.innerHTML = '<p><b></b><small>Sees the road, steers and works the pedals</small></p>';
    this.status = this.root.querySelector('b')!;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'The road ahead, the steering wheel, and the gas and brake');
    this.root.prepend(this.canvas);
  }

  start(driver: AiDriver | null, paint: string): void {
    this.driver = driver;
    this.paint = paint;
    this.steer = this.pedal = 0;
    this.root.classList.toggle('shown', driver !== null);
  }

  draw(): void {
    const { driver, canvas } = this;
    if (!driver) return;
    const status = driver.helped ? 'Autopilot helping' : 'AI driver';
    if (this.status.textContent !== status) {
      this.status.textContent = status;
      this.root.classList.toggle('helped', driver.helped);
    }
    this.steer += (driver.keys.steer - this.steer) * 0.3;
    this.pedal += (driver.keys.pedal - this.pedal) * 0.3;

    const scale = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== WIDTH * scale) [canvas.width, canvas.height] = [WIDTH * scale, HEIGHT * scale];
    const g = canvas.getContext('2d')!;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, WIDTH, HEIGHT);
    g.globalAlpha = driver.helped ? 0.35 : 1;

    // The seven points of road it is given, near ones at the bottom, as angles to the left or right of the bonnet.
    g.save();
    g.beginPath();
    g.roundRect(0, 0, 116, HEIGHT, 10);
    g.fillStyle = 'rgba(255, 246, 230, 0.12)';
    g.fill();
    g.clip();
    const road = LOOKS.map((_, i) => ({ x: 58 - (driver.seen[i] ?? 0) * 62, y: HEIGHT - 21 - i * 7.2, size: 5 - i * 0.5 }));
    g.strokeStyle = 'rgba(255, 246, 230, 0.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(58, HEIGHT - 8);
    for (const { x, y } of road) g.lineTo(x, y);
    g.stroke();
    g.fillStyle = '#ffd98a';
    for (const { x, y, size } of road) {
      g.beginPath();
      g.arc(x, y, size, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = this.paint;
    g.strokeStyle = INK;
    g.beginPath();
    g.roundRect(47, HEIGHT - 12, 22, 20, 6);
    g.fill();
    g.stroke();
    g.restore();

    g.save();
    g.translate(156, HEIGHT / 2);
    g.rotate(this.steer * 2);
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(0, 0, 25, 0, Math.PI * 2);
    g.moveTo(-24, 0);
    g.lineTo(24, 0);
    g.moveTo(0, 0);
    g.lineTo(0, 24);
    g.stroke();
    // A mark at the top, so turning shows.
    g.strokeStyle = '#ffd98a';
    g.beginPath();
    g.arc(0, 0, 25, -Math.PI / 2 - 0.3, -Math.PI / 2 + 0.3);
    g.stroke();
    g.restore();

    [[Math.max(-this.pedal, 0), BRAKE], [Math.max(this.pedal, 0), GAS]].forEach(([amount, colour], i) => {
      const x = 196 + i * 20;
      g.beginPath();
      g.roundRect(x, 6, 14, HEIGHT - 12, 5);
      g.fillStyle = 'rgba(255, 246, 230, 0.18)';
      g.fill();
      const full = (HEIGHT - 12) * (amount as number);
      g.beginPath();
      g.roundRect(x, HEIGHT - 6 - full, 14, full, Math.min(5, full / 2));
      g.fillStyle = colour as string;
      g.fill();
    });
    g.globalAlpha = 1;
  }
}
