export type SurfaceId = 'grass' | 'gravel' | 'snow' | 'ice' | 'sand';

export interface SurfaceConfig {
  /** Multiplies tyre grip. 1 = the vehicle's own grip value. */
  grip: number;
  /** Extra rolling drag in m/s². */
  drag: number;
}

export const surfaces: Record<SurfaceId, SurfaceConfig> = {
  grass: { grip: 1, drag: 0.1 },
  gravel: { grip: 0.92, drag: 0 },
  snow: { grip: 0.72, drag: 0.3 },
  ice: { grip: 0.35, drag: 0 },
  sand: { grip: 0.8, drag: 0.7 },
};
