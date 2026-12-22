import { vehicleClose } from '../ui/cardArt';
import type { VehicleConfig } from '../vehicle/types';

const WIDTH = 304;
const HEIGHT = 74;
/** Room on the right for the cars' pictures, and the size of those. */
const GUTTER = 58;
const TILE = [44, 23];
const TOP = 6;
const INK = '#fff6e6';
const SURFACE = '#201a26';

interface Point { at: number; first: number }

/** Both cars' prices over the race, like a stock chart. Left is the start, right the finish. For computers only. */
export class OddsChart {
  readonly canvas = document.createElement('canvas');
  private points: Point[] = [];
  private deals: (Point & { car: number; sold: boolean })[] = [];
  private names = ['', ''];
  private paints = ['', ''];
  private pictures: HTMLImageElement[] = [];
  /** Where the mouse is, as a share of the race. */
  private hover: number | null = null;

  constructor() {
    this.canvas.setAttribute('role', 'img');
    this.canvas.hidden = true;
    this.canvas.addEventListener('pointermove', (e) => {
      const { left, width } = this.canvas.getBoundingClientRect();
      this.hover = Math.min(Math.max((((e.clientX - left) / width) * WIDTH) / (WIDTH - GUTTER), 0), 1);
      this.draw();
    });
    this.canvas.addEventListener('pointerleave', () => {
      this.hover = null;
      this.draw();
    });
  }

  start(cars: VehicleConfig[]): void {
    this.names = cars.map(({ name }) => name);
    this.paints = cars.map(({ colors }) => colors.body);
    this.pictures = cars.map((car) => {
      const picture = new Image();
      picture.onload = () => this.draw();
      picture.src = `data:image/svg+xml,${encodeURIComponent(vehicleClose(car).replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="244" height="122"'))}`;
      return picture;
    });
    this.points = [];
    this.deals = [];
    this.canvas.hidden = true;
  }

  /** `at` runs 0..1 from the start to the finish, `first` is the first car's chance. */
  add(at: number, first: number): void {
    // A car knocked backwards must not make the line double back.
    const x = Math.max(Math.min(Math.max(at, 0), 1), this.points.at(-1)?.at ?? 0);
    this.points.push({ at: x, first });
    this.canvas.hidden = this.points.length < 2;
    this.draw();
  }

  /** Mark a bet, or a sale, where it was made. */
  mark(car: number, sold: boolean, first: number): void {
    this.deals.push({ at: this.points.at(-1)?.at ?? 0, first, car, sold });
    this.draw();
  }

  private draw(): void {
    const { canvas, points, names, paints, pictures } = this;
    if (canvas.hidden) return;
    const scale = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== WIDTH * scale) [canvas.width, canvas.height] = [WIDTH * scale, HEIGHT * scale];
    const g = canvas.getContext('2d')!;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, WIDTH, HEIGHT);
    const right = WIDTH - GUTTER;
    const X = (at: number) => 4 + at * (right - 8);
    const Y = (chance: number) => TOP + (1 - chance) * (HEIGHT - 2 * TOP);
    const of = (car: number, first: number) => (car ? 1 - first : first);

    g.strokeStyle = g.fillStyle = INK;
    g.lineWidth = 1;
    for (const level of [0, 0.5, 1]) {
      g.globalAlpha = level === 0.5 ? 0.3 : 0.14;
      g.beginPath();
      g.moveTo(0, Y(level));
      g.lineTo(right, Y(level));
      g.stroke();
    }

    g.globalAlpha = 1;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    for (const car of [0, 1]) {
      g.strokeStyle = paints[car];
      // Some paints look alike, so the second car's line is dashed too.
      g.setLineDash(car ? [6, 3] : []);
      g.beginPath();
      points.forEach(({ at, first }, i) => g[i ? 'lineTo' : 'moveTo'](X(at), Y(of(car, first))));
      g.stroke();
    }
    g.setLineDash([]);
    const dot = (x: number, y: number, paint: string, hollow = false) => {
      g.beginPath();
      g.arc(x, y, 4, 0, Math.PI * 2);
      g.lineWidth = 4;
      g.strokeStyle = SURFACE;
      g.stroke();
      g.fillStyle = hollow ? SURFACE : paint;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = hollow ? paint : INK;
      g.stroke();
    };
    for (const { at, first, car, sold } of this.deals) dot(X(at), Y(of(car, first)), paints[car], sold);

    // With the mouse on the chart, percentages show that moment's prices instead of the pictures.
    const { hover } = this;
    const last = points[points.length - 1];
    const shown = hover === null ? last : points.reduce((a, b) => (Math.abs(b.at - hover) < Math.abs(a.at - hover) ? b : a));
    if (hover !== null) {
      g.globalAlpha = 0.6;
      g.lineWidth = 1;
      g.strokeStyle = INK;
      g.beginPath();
      g.moveTo(X(shown.at), 0);
      g.lineTo(X(shown.at), HEIGHT);
      g.stroke();
      g.globalAlpha = 1;
    }
    // Far enough apart to read when the race is even.
    const top = shown.first >= 0.5 ? 0 : 1;
    const middle = HEIGHT / 2;
    g.font = '800 12px "Nunito Variable", sans-serif';
    g.textBaseline = 'middle';
    for (const car of [0, 1]) {
      const y = Y(of(car, shown.first));
      const label = car === top ? Math.max(Math.min(y, middle - 12), 11) : Math.min(Math.max(y, middle + 12), HEIGHT - 11);
      g.fillStyle = paints[car];
      if (car) {
        g.fillRect(right, label - 1, 3, 2);
        g.fillRect(right + 5, label - 1, 3, 2);
      } else g.fillRect(right, label - 1, 8, 2);
      g.fillStyle = INK;
      if (hover !== null) {
        g.fillText(`${Math.round(of(car, shown.first) * 100)}%`, right + 14, label);
        continue;
      }
      const [w, h] = TILE;
      g.beginPath();
      g.roundRect(right + 13, label - h / 2, w, h, 6);
      g.fill();
      if (pictures[car].complete) g.drawImage(pictures[car], right + 14, label - 10.5, 42, 21);
    }
    canvas.setAttribute('aria-label', `Chance of winning so far. ${names[0]} went from ${Math.round(points[0].first * 100)}% to ${Math.round(last.first * 100)}%, ${names[1]} the opposite.`);
  }
}
