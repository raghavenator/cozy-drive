import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import { seededRandom } from '../core/random';
import type { ClimbConfig } from '../environments/types';
import type { Solid } from './Foliage';

/**
 * steps: rock ledges. twist: humps that lift one side at a time. slabs: big
 * rounded rock waves. gully: two sandy dips. camber: the trail leans over.
 * boulders: rocks to weave between. loose: deep rippled sand that drags at road tyres.
 */
export type ObstacleKind = 'steps' | 'twist' | 'slabs' | 'gully' | 'camber' | 'boulders' | 'loose';

interface Obstacle { kind: ObstacleKind; z: number; size: number; lean: number }
export interface Boulder extends Solid { side: number }

/** Easy ones first, so there is time to get a feel for it. */
const WARM_UP: ObstacleKind[] = ['gully', 'twist', 'boulders'];
const REST: ObstacleKind[] = ['steps', 'loose', 'slabs', 'camber', 'twist', 'boulders', 'gully'];
/** Level metres at each end. */
const LEVEL = 65;
/** Half the length of an obstacle, and where it starts to fade out. */
const REACH = 22;
const FULL = 15;
const BOULDER_GAP = 13;

/** An uphill trail of steep pitches and rests, with an obstacle every so often. */
export class Climb {
  readonly obstacles: Obstacle[] = [];
  /** True takes the boulders off the trail, for cars that drive themselves. */
  cleared = false;
  private readonly placed: Boulder[] = [];

  constructor(
    private readonly config: ClimbConfig,
    private readonly length: number,
    seed: number,
    xAt: (z: number) => number,
  ) {
    const random = seededRandom(seed * 31 + 7);
    const first = 115;
    const count = Math.floor((length - 95 - first) / config.spacing) + 1;
    let bag: ObstacleKind[] = [];
    for (let i = 0; i < count; i++) {
      if (!bag.length) {
        bag = shuffled(REST, random);
        // Never the same obstacle twice in a row.
        const last = this.obstacles.at(-1)?.kind ?? WARM_UP.at(-1);
        if (bag.at(-1) === last) bag.reverse();
      }
      const kind = WARM_UP[i] ?? bag.pop()!;
      const z = first + i * config.spacing;
      const size = config.toughness * lerp(0.7, 1, i / Math.max(count - 1, 1));
      this.obstacles.push({ kind, z, size, lean: random() < 0.5 ? -1 : 1 });
      if (kind !== 'boulders' || size <= 0) continue;
      for (let k = -1; k <= 1; k++) {
        const at = z + k * BOULDER_GAP;
        const side = (k % 2 === 0 ? 1 : -1) * this.obstacles[i].lean * (1.55 + random() * 0.3);
        const slope = (xAt(at + 2) - xAt(at - 2)) / 4;
        const across = Math.sqrt(1 + slope * slope);
        // Step square to the trail, not along x.
        this.placed.push({ x: xAt(at) + side / across, z: at - (side * slope) / across, radius: 0.8 + random() * 0.25, side });
      }
    }
  }

  /** The boulders on the trail now. */
  get boulders(): readonly Boulder[] {
    return this.cleared ? [] : this.placed;
  }

  /** Metres climbed by this point. */
  rise(z: number): number {
    const { height, pitches, steepShare } = this.config;
    const f = clamp01((z - LEVEL) / (this.length - 2 * LEVEL)) * pitches;
    const pitch = Math.min(Math.floor(f), pitches - 1);
    return (height / pitches) * (pitch + smoothstep(0.5 - steepShare / 2, 0.5 + steepShare / 2, f - pitch));
  }

  /** Hillside beside the trail: up on one side, a view down on the other, swapping over now and then. */
  shelf(side: number, z: number): number {
    const ends = smoothstep(40, 170, z) * smoothstep(40, 170, this.length - z);
    const facing = Math.sin((z / this.length) * Math.PI * 3);
    const lean = clamp(facing * 2.5, -1, 1) * Math.sign(side);
    return this.config.shelf * ends * lean * smoothstep(2, 62, Math.abs(side));
  }

  /** Height the obstacles add to the trail. */
  bump(side: number, z: number): number {
    const o = this.near(z);
    if (!o) return 0;
    const t = z - o.z;
    const fade = this.fade(side, t) * o.size;
    switch (o.kind) {
      case 'steps': {
        const p = (t + REACH) / 11;
        const f = p - Math.floor(p);
        return fade * 0.5 * (f < 0.19 ? smoothstep(0, 0.19, f) : 1 - smoothstep(0.19, 1, f));
      }
      case 'twist': return fade * 0.34 * Math.sin((t / 8) * 2 * Math.PI) * Math.tanh(side);
      case 'slabs': return fade * 0.75 * Math.cos((t / 15) * 2 * Math.PI);
      case 'gully': return fade * -1.3 * (Math.exp(-(((t - 9) / 4) ** 2)) + Math.exp(-(((t + 9) / 4) ** 2)));
      case 'camber': return fade * 0.2 * o.lean * clamp(side, -6, 6);
      case 'loose': return fade * 0.07 * Math.sin((t / 4.5) * 2 * Math.PI);
      case 'boulders': return 0;
    }
  }

  /** 0..1, how much bare rock shows. */
  rock(side: number, z: number): number {
    const o = this.near(z);
    if (!o || o.kind === 'gully' || o.kind === 'boulders' || o.kind === 'loose') return 0;
    return this.fade(side, z - o.z) * this.painted(side) * Math.min(o.size * 2, 1);
  }

  /** 0..1, how deep the loose sand is. */
  loose(side: number, z: number): number {
    const o = this.near(z);
    return o?.kind === 'loose' && o.size > 0 ? this.fade(side, z - o.z) * this.painted(side) : 0;
  }

  /** The easiest line through, as metres to the side of the trail centre. */
  lineAt(z: number): number {
    let line = 0;
    for (const b of this.boulders) line -= Math.sign(b.side) * 0.95 * Math.exp(-(((z - b.z) / 5) ** 2));
    return line;
  }

  /** Keeps the rock and sand colours to the trail, while the bumps ease out wider. */
  private painted(side: number): number {
    return 1 - smoothstep(4.2, 6.5, Math.abs(side));
  }

  private near(z: number): Obstacle | null {
    const { spacing } = this.config;
    const o = this.obstacles[Math.round((z - this.obstacles[0].z) / spacing)];
    return o && Math.abs(z - o.z) < REACH ? o : null;
  }

  private fade(side: number, t: number): number {
    return (1 - smoothstep(FULL, REACH, Math.abs(t))) * (1 - smoothstep(5, 10, Math.abs(side)));
  }
}

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
