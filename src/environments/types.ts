import type { SurfaceId } from '../config/surfaces';

export interface LightingPreset {
  sunDirection: [x: number, y: number, z: number];
  skyTop: string;
  skyHorizon: string;
  sun: string;
  sunIntensity: number;
  ambientSky: string;
  ambientGround: string;
  ambientIntensity: number;
  fogDensity: number;
}

/** One layer of rolling noise. */
export interface NoiseLayer {
  /** Metres between hills, roughly. */
  size: number;
  /** Metres up and down. */
  height: number;
}

export type PlantKind = 'pine' | 'roundTree' | 'bush' | 'rock' | 'grass' | 'flower';

export interface PlantConfig {
  kind: PlantKind;
  /** Most that can grow in one 96 m square. */
  density: number;
  scale: [min: number, max: number];
  tints: string[];
  /** 0 = spread evenly, 1 = only in groves. */
  clumping: number;
  /** Clear space beside the trail, in metres. */
  trailGap: number;
  /** Solid radius in metres at scale 1. 0 = drive straight through. */
  solid: number;
  /** Wind sway strength. 0 = stiff. */
  sway: number;
}

export interface EnvironmentConfig {
  id: string;
  name: string;
  destination: string;
  terrain: {
    layers: NoiseLayer[];
    /** Extra rise under the destination, so it shows from far away. */
    goalHill: NoiseLayer;
    surface: SurfaceId;
    colorLow: string;
    colorHigh: string;
    colorSteep: string;
  };
  trail: {
    /** Straight-line metres from A to B. */
    length: number;
    /** How far the trail wanders to each side. */
    wander: number;
    halfWidth: number;
    surface: SurfaceId;
    color: string;
    rutColor: string;
  };
  plants: PlantConfig[];
  /** 0..2, overall wind. */
  wind: number;
  markerColor: string;
  day: LightingPreset;
  night: LightingPreset;
}
