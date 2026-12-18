import { Vector3 } from 'three';
import type { SurfaceId } from '../config/surfaces';
import type { Ground, GroundHit } from './Ground';

export const createGroundHit = (): GroundHit => ({
  distance: 0,
  point: new Vector3(),
  normal: new Vector3(0, 1, 0),
  surface: 'grass',
});

/** Ground defined by a smooth height function. Intended for mostly-downward rays. */
export class HeightGround implements Ground {
  constructor(
    readonly heightAt: (x: number, z: number) => number,
    readonly surfaceAt: (x: number, z: number) => SurfaceId = () => 'grass',
  ) {}

  raycast(origin: Vector3, direction: Vector3, maxDistance: number, out: GroundHit): boolean {
    // Sideways and upward rays (car on its side or roof) count as a miss.
    if (direction.y > -0.2) return false;

    let t = 0;
    for (let i = 0; i < 4; i++) {
      const h = this.heightAt(origin.x + direction.x * t, origin.z + direction.z * t);
      t = (h - origin.y) / direction.y;
    }
    if (t > maxDistance) return false;

    t = Math.max(0, t);
    out.distance = t;
    out.point.copy(direction).multiplyScalar(t).add(origin);
    this.normalAt(out.point.x, out.point.z, out.normal);
    out.surface = this.surfaceAt(out.point.x, out.point.z);
    return true;
  }

  normalAt(x: number, z: number, out: Vector3): Vector3 {
    const e = 0.15;
    return out
      .set(
        this.heightAt(x - e, z) - this.heightAt(x + e, z),
        2 * e,
        this.heightAt(x, z - e) - this.heightAt(x, z + e),
      )
      .normalize();
  }
}
