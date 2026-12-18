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

export type PlantKind =
  | 'pine' | 'snowPine' | 'bareTree' | 'roundTree' | 'bush' | 'rock' | 'snowRock' | 'grass' | 'flower';

/** A frozen lake beside the trail. */
export interface LakeConfig {
  /** 0..1, how far along the trail. */
  along: number;
  /** +1 left of the trail, -1 right. */
  side: 1 | -1;
  radius: number;
}

export interface AuroraConfig {
  /** Overall brightness. */
  brightness: number;
  /** Bottom edge, middle and top colours of each curtain. */
  low: string;
  mid: string;
  high: string;
  /** Drift and wave speed. */
  speed: number;
  /** How strongly curtains fold and wander. */
  folds: number;
  /** Thickness of each ribbon. */
  width: number;
  /** 0..1, how much sky is filled. */
  coverage: number;
  /** 0..1, contrast of the fine vertical streaks. */
  streaks: number;
  /** How tall the curtains stand. */
  height: number;
  /** Light cast onto snow. */
  snowGlow: number;
  /** Mirror strength on lake ice. */
  iceGlow: number;
}

export interface StarsConfig {
  count: number;
  twinkle: number;
  /** Average seconds between shooting stars. */
  shootingEvery: number;
}

export interface MoonConfig {
  direction: [x: number, y: number, z: number];
  color: string;
  size: number;
}

export interface SnowfallConfig {
  /** Flakes on high quality. */
  count: number;
  size: number;
  fallSpeed: number;
}

/** The look applied to the finished picture. */
export interface GradeConfig {
  bloom: number;
  bloomThreshold: number;
  vignette: number;
  /** -1 cool .. 1 warm */
  warmth: number;
  saturation: number;
  contrast: number;
  grain: number;
}

/** Levels 0..1 for each ambient layer. */
export interface AmbienceConfig {
  wind: number;
  /** Cutoff of the wind's tone in Hz. Lower = deeper. */
  windTone: number;
}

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
    lakes: LakeConfig[];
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
  /** Glittering snow and snow-covered roofs. */
  snowy: boolean;
  plants: PlantConfig[];
  /** 0..2, overall wind. */
  wind: number;
  markerColor: string;
  lighting: LightingPreset;
  /** Optional second look, switched from the tuning panel. */
  nightLighting?: LightingPreset;
  headlights: boolean;
  /** Added to the chase camera, to show more or less sky. */
  framing: { height: number; lookHeight: number };
  aurora?: AuroraConfig;
  stars?: StarsConfig;
  moon?: MoonConfig;
  snowfall?: SnowfallConfig;
  grade: GradeConfig;
  ambience: AmbienceConfig;
}
