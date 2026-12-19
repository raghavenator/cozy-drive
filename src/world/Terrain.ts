import { createNoise2D } from 'simplex-noise';
import { clamp, lerp, smoothstep } from '../core/math';
import { seededRandom } from '../core/random';
import type { EnvironmentConfig } from '../environments/types';
import { Climb } from './Climb';
import type { Solid } from './Foliage';
import { HeightGround } from './HeightGround';
import { Route, routeDistance, type RouteSample } from './Route';

interface Lake { x: number; z: number; radius: number; level: number }

/** Returned for places nowhere near a lake. */
const DRY = -10;
/** Where a lake basin ends, as a multiple of its shore distance. */
const BASIN = 1.28;
/** Where the land is back to its natural height. */
const SHORE = 2.6;

/** Returned when there is no sea. */
const INLAND = -1e4;
/** Metres over which the cliff falls to the sea bed. */
const CLIFF = 9;
/** Cars are turned back this far from the edge. */
const FENCE = 3;

/** The shape of the land: noise hills, frozen lakes, a graded trail and a flat clearing at A and B. */
export class Terrain {
  readonly route: Route;
  /** Set where the trail is an off-road climb. */
  readonly climb: Climb | null = null;
  readonly ground: HeightGround;
  /** Shared smooth noise, -1..1, for colour patches and groves. */
  readonly noise: (x: number, y: number) => number;
  readonly goal: { x: number; z: number };
  /** Height of the water, if this place has a coast. */
  readonly seaLevel: number | null = null;
  private readonly lakes: Lake[] = [];
  /** Set by heightAt: how far the ice surface sits above the lake bed. Negative on dry land. */
  private ice = DRY;
  private readonly sample: RouteSample = { side: 0, past: 0 };

  constructor(
    readonly env: EnvironmentConfig,
    readonly seed: number,
  ) {
    this.noise = createNoise2D(seededRandom(seed));
    const { length, offset, surface: trailSurface, halfWidth } = env.trail;
    // Wander is zero at both ends, so the goal position is known before the route exists.
    this.goal = { x: offset, z: length };
    this.route = new Route(env.trail, this.noise);
    this.route.grade((x, z) => this.hills(x, z, 1));
    if (env.trail.climb) this.climb = new Climb(env.trail.climb, length, seed, (z) => this.route.xAt(z));
    for (const { along, side, radius } of env.terrain.lakes) {
      const z = along * length;
      const x = this.route.xAt(z) + side * (radius * 1.12 + 16);
      // Just below the lowest bit of trail beside it, so the shore is always an easy slope.
      let level = Infinity;
      for (let dz = -radius; dz <= radius; dz += 10) level = Math.min(level, this.route.heightAt(z + dz) - 1.4);
      this.lakes.push({ x, z, radius, level });
    }
    const { coast } = env.terrain;
    if (coast) {
      let lowest = Infinity;
      for (let z = 0; z <= length; z += 10) lowest = Math.min(lowest, this.route.heightAt(z));
      this.seaLevel = lowest - coast.drop;
    }
    this.ground = new HeightGround(
      (x, z) => this.heightAt(x, z),
      (x, z) => {
        if (this.trailDistance(x, z) < halfWidth + 0.3) {
          const rock = this.rockiness(x, z);
          return rock > 0.5 ? 'rock' : rock < -0.5 ? 'looseSand' : trailSurface;
        }
        return this.lakes.length && this.iceDepth(x, z) > 0 ? 'ice' : env.terrain.surface;
      },
    );
  }

  heightAt(x: number, z: number): number {
    const { side } = this.route.sample(x, z, this.sample);
    const d = routeDistance(this.sample);
    const onTrail = 1 - smoothstep(4.5, 40, d);
    // The trail is smoother than open ground, but not perfectly flat.
    let h = this.wildHeight(x, z, 1 - onTrail * 0.7);
    const rise = this.riseAt(x, z, d);
    if (this.climb) h += this.climb.shelf(side, z);
    if (onTrail > 0) {
      const bumps = this.env.terrain.layers[this.env.terrain.layers.length - 1];
      const ripple = this.noise(x / bumps.size, z / bumps.size) * bumps.height * 0.5;
      h = lerp(h, this.route.heightAt(z) + ripple, onTrail);
    }
    h = this.flatten(h, x, z, 0, 0);
    h = this.flatten(h, x, z, this.goal.x, this.goal.z);
    if (this.climb) h += rise + this.climb.bump(side, z);

    if (this.seaLevel !== null) {
      // Land never dips near the water, however deep the valley.
      const floor = this.seaLevel + 5;
      h = floor + 3 * Math.log1p(Math.exp((h - floor) / 3));
      const out = this.coastDistance(x, z);
      if (out > 0) h = lerp(h, this.seaLevel - 9 + 2 * this.noise(x / 30, z / 30), smoothstep(0, CLIFF, out));
    }

    this.ice = DRY;
    for (const lake of this.lakes) {
      const t = this.shoreRatio(lake, x, z);
      if (t > BASIN) continue;
      // The ice sinks away at the rim, so it can never end in a ledge.
      this.ice = Math.max(this.ice, lake.level - 5 * smoothstep(1, BASIN, t) - h);
    }
    return h + Math.max(this.ice, 0);
  }

  get hasLakes(): boolean {
    return this.lakes.length > 0;
  }

  /** Positive over lake ice, negative on land. Crosses zero at the shoreline. */
  iceDepth(x: number, z: number): number {
    this.heightAt(x, z);
    return this.ice;
  }

  /** Metres past the cliff edge toward the sea. Negative on land. */
  coastDistance(x: number, z: number): number {
    const { coast } = this.env.terrain;
    if (!coast) return INLAND;
    return this.route.sample(x, z, this.sample).side * coast.side - this.edgeOffset(z);
  }

  /** The x of the fence line at this z. */
  fenceX(z: number): number {
    const { side } = this.env.terrain.coast!;
    const slope = (this.route.xAt(z + 2) - this.route.xAt(z - 2)) / 4;
    return this.route.xAt(z) + side * (this.edgeOffset(z) - FENCE) * Math.sqrt(1 + slope * slope);
  }

  /** Near a cliff, a huge circle out at sea that only just touches the fence line. Pushing cars out of it keeps them on land. */
  edgeSolid(x: number, z: number): Solid | null {
    const out = this.coastDistance(x, z);
    if (out < -15) return null;
    const gx = this.coastDistance(x + 1, z) - this.coastDistance(x - 1, z);
    const gz = this.coastDistance(x, z + 1) - this.coastDistance(x, z - 1);
    const size = Math.hypot(gx, gz);
    const radius = 400;
    const reach = (-FENCE - out) / (size / 2) + radius;
    return { x: x + (gx / size) * reach, z: z + (gz / size) * reach, radius };
  }

  private edgeOffset(z: number): number {
    const { distance, wobble } = this.env.terrain.coast!;
    return distance + wobble * (this.noise(z / 170, 33.1) + 0.3 * this.noise(z / 45, 8.7));
  }

  /** Metres gained by the climb here. The terraces wander away from the trail, so they do not run in straight lines. */
  riseAt(x: number, z: number, trailDistance = this.trailDistance(x, z)): number {
    if (!this.climb) return 0;
    const stray = smoothstep(35, 160, trailDistance);
    return this.climb.rise(z + stray * 75 * this.noise(x / 260 + 9, z / 260));
  }

  /** What the climb shows on the trail: 1 = bare rock, -1 = deep loose sand, 0 = neither. */
  rockiness(x: number, z: number): number {
    if (!this.climb) return 0;
    const { side } = this.route.sample(x, z, this.sample);
    return this.climb.rock(side, z) - this.climb.loose(side, z);
  }

  trailDistance(x: number, z: number): number {
    return routeDistance(this.route.sample(x, z, this.sample));
  }

  /** Distance to the nearer of the two clearings. */
  clearingDistance(x: number, z: number): number {
    return Math.min(Math.hypot(x, z), Math.hypot(x - this.goal.x, z - this.goal.z));
  }

  private flatten(h: number, x: number, z: number, cx: number, cz: number): number {
    const d = Math.hypot(x - cx, z - cz);
    return d > 52 ? h : lerp(this.route.heightAt(cz), h, smoothstep(22, 52, d));
  }

  /** Hills with lake basins pressed into them. */
  private wildHeight(x: number, z: number, roughness: number): number {
    let h = this.hills(x, z, roughness);
    for (const lake of this.lakes) {
      const t = this.shoreRatio(lake, x, z);
      if (t > SHORE) continue;
      const bank = lerp(lake.level - 2.2, clamp(h, lake.level + 1.6, lake.level + 4), smoothstep(0.7, BASIN, t));
      h = lerp(bank, h, smoothstep(BASIN - 0.05, SHORE, t));
    }
    return h;
  }

  /** 0 at the middle of a lake, about 1 at its shore. */
  private shoreRatio(lake: Lake, x: number, z: number): number {
    const distance = Math.hypot(x - lake.x, z - lake.z);
    if (distance > lake.radius * 3) return 10;
    // Noise on the radius gives a natural, uneven shore.
    return distance / (lake.radius * (1 + 0.14 * this.noise(x / 60 + 40, z / 60)));
  }

  private hills(x: number, z: number, roughness: number): number {
    const { layers, goalHill } = this.env.terrain;
    let h = 0;
    for (let i = 0; i < layers.length; i++) {
      const { size, height } = layers[i];
      const shifted = i * 137.7;
      h += this.noise(x / size + shifted, z / size - shifted) * height * (i < 2 ? 1 : roughness);
    }
    const dx = (x - this.goal.x) / goalHill.size;
    const dz = (z - this.goal.z) / goalHill.size;
    return h + goalHill.height * Math.exp(-(dx * dx + dz * dz));
  }
}
