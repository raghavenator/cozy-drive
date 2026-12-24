import { vehicleClose } from '../ui/cardArt';
import type { VehicleConfig } from '../vehicle/types';

const WIDTH = 304;
/** Room on the right for the cars' pictures. */
const GUTTER = 58;
const TOP = 6;
const INK = '#fff6e6';
const SURFACE = '#201a26';
/** Some paints look alike, so every car after the first has its own dashes too. */
const DASHES = [[], [6, 3], [2, 3], [10, 3, 2, 3]];

/** Every car's price at one moment of the race. */
interface Point { at: number; prices: number[] }

/** The cars' prices over the race, like a stock chart. Left is the start, right the finish. For computers only. */
export class OddsChart {
  readonly canvas = document.createElement('canvas');
  private points: Point[] = [];
  private deals: { at: number; price: number; car: number; sold: boolean }[] = [];
  private names: string[] = [];
  private paints: string[] = [];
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
    this.canvas.style.height = `${this.height}px`;
  }

  /** `at` runs 0..1 from the start to the finish. */
  add(at: number, prices: number[]): void {
    // A car knocked backwards must not make the line double back.
    const x = Math.max(Math.min(Math.max(at, 0), 1), this.points.at(-1)?.at ?? 0);
    this.points.push({ at: x, prices });
    this.canvas.hidden = this.points.length < 2;
    this.draw();
  }

  /** Mark a bet, or a sale, where it was made. */
  mark(car: number, sold: boolean, price: number): void {
    this.deals.push({ at: this.points.at(-1)?.at ?? 0, price, car, sold });
    this.draw();
  }

  /** Tall enough for a picture of every car. */
  private get height(): number {
    return this.names.length > 3 ? 92 : 74;
  }

  /** Where each car's label goes: beside its line, but never on top of another. */
  private labels(wanted: number[], gap: number): number[] {
    const order = wanted.map((_, car) => car).sort((a, b) => wanted[a] - wanted[b] || a - b);
    const places: number[] = [];
    order.forEach((car, i) => (places[car] = Math.max(wanted[car], gap / 2, i ? places[order[i - 1]] + gap : 0)));
    // Push back up from the bottom.
    order.reverse().forEach((car, i) => (places[car] = Math.min(places[car], this.height - gap / 2, i ? places[order[i - 1]] - gap : Infinity)));
    return places;
  }

  private draw(): void {
    const { canvas, points, names, paints, pictures, height } = this;
    if (canvas.hidden) return;
    const scale = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== WIDTH * scale || canvas.height !== height * scale) [canvas.width, canvas.height] = [WIDTH * scale, height * scale];
    const g = canvas.getContext('2d')!;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, WIDTH, height);
    const right = WIDTH - GUTTER;
    const X = (at: number) => 4 + at * (right - 8);
    const Y = (chance: number) => TOP + (1 - chance) * (height - 2 * TOP);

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
    names.forEach((_, car) => {
      g.strokeStyle = paints[car];
      g.setLineDash(DASHES[car]);
      g.beginPath();
      points.forEach(({ at, prices }, i) => g[i ? 'lineTo' : 'moveTo'](X(at), Y(prices[car])));
      g.stroke();
    });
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
    for (const { at, price, car, sold } of this.deals) dot(X(at), Y(price), paints[car], sold);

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
      g.lineTo(X(shown.at), height);
      g.stroke();
      g.globalAlpha = 1;
    }
    g.font = '800 12px "Nunito Variable", sans-serif';
    g.textBaseline = 'middle';
    // One size of label for up to three cars, and a slightly lower one for four.
    const gap = height / Math.max(names.length, 3);
    this.labels(shown.prices.map(Y), gap).forEach((y, car) => {
      g.strokeStyle = paints[car];
      g.setLineDash(DASHES[car].map((length) => length / 2));
      g.beginPath();
      g.moveTo(right, y);
      g.lineTo(right + 9, y);
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = INK;
      if (hover !== null) {
        g.fillText(`${Math.round(shown.prices[car] * 100)}%`, right + 14, y);
        return;
      }
      const h = gap - 2;
      g.beginPath();
      g.roundRect(right + 13, y - h / 2, 44, h, 6);
      g.fill();
      const w = Math.min(2 * (h - 2), 42);
      if (pictures[car].complete) g.drawImage(pictures[car], right + 35 - w / 2, y - w / 4, w, w / 2);
    });
    const change = names.map((name, car) => `${name} went from ${Math.round(points[0].prices[car] * 100)}% to ${Math.round(last.prices[car] * 100)}%`);
    canvas.setAttribute('aria-label', `Chance of winning so far. ${change.join(', ')}.`);
  }
}
