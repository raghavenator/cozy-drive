export type QualityId = 'low' | 'medium' | 'high';

export interface Quality {
  /** Highest screen pixel density to render at. */
  pixelRatio: number;
  /** Edge smoothing samples. */
  multisampling: number;
  shadowSize: number;
  aurora: { width: number; height: number; slices: number };
  /** 0..1, share of grass, flowers and snowflakes drawn. */
  density: number;
}

export const qualityPresets: Record<QualityId, Quality> = {
  low: { pixelRatio: 1, multisampling: 0, shadowSize: 1024, aurora: { width: 768, height: 192, slices: 26 }, density: 0.4 },
  medium: { pixelRatio: 1.25, multisampling: 2, shadowSize: 2048, aurora: { width: 1280, height: 288, slices: 36 }, density: 0.75 },
  high: { pixelRatio: 1.75, multisampling: 4, shadowSize: 2048, aurora: { width: 2048, height: 448, slices: 52 }, density: 1 },
};
