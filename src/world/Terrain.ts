import { createNoise2D } from 'simplex-noise';
import { lerp, smoothstep } from '../core/math';
import { seededRandom } from '../core/random';
import type { EnvironmentConfig } from '../environments/types';
import { HeightGround } from './HeightGround';
import { Route, routeDistance, type RouteSample } from './Route';

/** The shape of the land: endless noise hills with a graded trail and a flat clearing at A and B. */
export class Terrain {
  readonly route: Route;
  readonly ground: HeightGround;
  /** Shared smooth noise, -1..1, for colour patches and groves. */
  readonly noise: (x: number, y: number) => number;
  readonly goal: { x: number; z: number };
  private readonly sample: RouteSample = { side: 0, past: 0 };

  constructor(
    readonly env: EnvironmentConfig,
    readonly seed: number,
  ) {
    this.noise = createNoise2D(seededRandom(seed));
    const { length, wander, surface: trailSurface, halfWidth } = env.trail;
    // Wander is zero at both ends, so the goal position is known before the route exists.
    this.goal = { x: 0, z: length };
    this.route = new Route(length, wander, this.noise, (x, z) => this.wildHeight(x, z, 1));
    this.ground = new HeightGround(
      (x, z) => this.heightAt(x, z),
      (x, z) => (this.trailDistance(x, z) < halfWidth + 0.3 ? trailSurface : env.terrain.surface),
    );
  }

  heightAt(x: number, z: number): number {
    const d = this.trailDistance(x, z);
    const onTrail = 1 - smoothstep(4.5, 28, d);
    // The trail is smoother than open ground, but not perfectly flat.
    let h = this.wildHeight(x, z, 1 - onTrail * 0.7);
    if (onTrail > 0) {
      const bumps = this.env.terrain.layers[this.env.terrain.layers.length - 1];
      const ripple = this.noise(x / bumps.size, z / bumps.size) * bumps.height * 0.5;
      h = lerp(h, this.route.heightAt(z) + ripple, onTrail);
    }
    h = this.flatten(h, x, z, 0, 0);
    return this.flatten(h, x, z, this.goal.x, this.goal.z);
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

  private wildHeight(x: number, z: number, roughness: number): number {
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
