import type { Vector3 } from 'three';
import type { SurfaceId } from '../config/surfaces';

export interface GroundHit {
  distance: number;
  point: Vector3;
  normal: Vector3;
  surface: SurfaceId;
}

/**
 * The only thing vehicle physics knows about the world. A height function
 * implements it today. A Rapier world can implement it later with castRay,
 * with no change to the vehicle code.
 */
export interface Ground {
  /** Fills `out` and returns true if the ray meets the ground within maxDistance. */
  raycast(origin: Vector3, direction: Vector3, maxDistance: number, out: GroundHit): boolean;
}
