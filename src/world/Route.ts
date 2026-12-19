import { clamp, smoothstep } from '../core/math';
import type { EnvironmentConfig } from '../environments/types';

const STEP = 2;
/** Level metres at each end. */
const CLEARING = 50;

export interface RouteSample {
  /** Signed metres to the side of the trail centre. */
  side: number;
  /** Metres past either end of the trail. Negative while alongside it. */
  past: number;
}

/**
 * The trail from A (z = 0) to B (z = length). It always heads roughly +Z and
 * wanders in x, so finding the nearest point is a table lookup.
 */
export class Route {
  private readonly xs: Float32Array;
  private readonly heights: Float32Array;
  readonly length: number;

  constructor(
    { length, offset, wander, bend, twist }: EnvironmentConfig['trail'],
    noise: (x: number, y: number) => number,
  ) {
    this.length = length;
    const count = Math.ceil(length / STEP) + 1;
    this.xs = new Float32Array(count);
    this.heights = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const z = i * STEP;
      // Straighten out near both ends for a clean start and finish.
      const ease = smoothstep(0, 260, z) * smoothstep(0, 220, length - z);
      this.xs[i] = ease * wander * (noise(z / bend, 71.3) + twist * noise(z / 190, 12.9)) + offset * smoothstep(60, length - 60, z);
    }
  }

  /**
   * Set trail heights by averaging the ground along the way, like a real graded
   * road. The ends are held level to meet the flat clearings.
   */
  grade(groundAt: (x: number, z: number) => number): void {
    const count = this.xs.length;
    const level = CLEARING / STEP;
    let grade = Float32Array.from(this.xs, (_, i) => {
      const k = i < level ? 0 : i > count - 1 - level ? count - 1 : i;
      return groundAt(this.xs[k], k * STEP);
    });
    for (let pass = 0; pass < 3; pass++) grade = boxBlur(grade, 17);
    this.heights.set(grade);
  }

  xAt(z: number): number {
    return this.lookup(this.xs, z);
  }

  heightAt(z: number): number {
    return this.lookup(this.heights, z);
  }

  sample(x: number, z: number, out: RouteSample): RouteSample {
    const slope = (this.xAt(z + STEP) - this.xAt(z - STEP)) / (2 * STEP);
    out.side = (x - this.xAt(z)) / Math.sqrt(1 + slope * slope);
    out.past = Math.max(-z, z - this.length);
    return out;
  }

  /** Smooth (Catmull-Rom) table lookup, held constant past the ends. */
  private lookup(table: Float32Array, z: number): number {
    const last = table.length - 1;
    const f = clamp(z / STEP, 0, last);
    const i = Math.min(Math.floor(f), last - 1);
    const t = f - i;
    const b = table[i];
    const c = table[i + 1];
    const a = table[Math.max(i - 1, 0)];
    const d = table[Math.min(i + 2, last)];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }
}

export const routeDistance = (s: RouteSample) => Math.hypot(s.side, Math.max(s.past, 0));

function boxBlur(values: Float32Array<ArrayBuffer>, radius: number): Float32Array<ArrayBuffer> {
  const last = values.length - 1;
  return values.map((_, i) => {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += values[clamp(i + k, 0, last)];
    return sum / (radius * 2 + 1);
  });
}
