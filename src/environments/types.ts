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
  /** 0 = day, 1 = full night. Brings out stars, moon, aurora, fireflies and headlights. */
  night: number;
  /** Brightness of the visible sun. 0 hides it. */
  sunDisc: number;
}

/** One layer of rolling noise. */
export interface NoiseLayer {
  /** Metres between hills, roughly. */
  size: number;
  /** Metres up and down. */
  height: number;
}

export type PlantKind =
  | 'pine' | 'snowPine' | 'bareTree' | 'roundTree' | 'maple' | 'blossomTree' | 'cactus' | 'bush' | 'rock'
  | 'snowRock' | 'mesa' | 'seaStack' | 'grass' | 'flower';

/** A frozen lake beside the trail. */
export interface LakeConfig {
  /** 0..1, how far along the trail. */
  along: number;
  /** +1 left of the trail, -1 right. */
  side: 1 | -1;
  radius: number;
}

/** Open sea along one side of the trail, below cliffs. */
export interface CoastConfig {
  /** +1 left of the trail, -1 right. */
  side: 1 | -1;
  /** Metres from the trail to the cliff edge, and how far bays and headlands vary it. */
  distance: number;
  wobble: number;
  /** Metres from the lowest part of the trail down to the water. */
  drop: number;
  deep: string;
  shallow: string;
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

/** Leaves or petals tumbling down around the camera. */
export interface DriftConfig {
  kind: 'leaf' | 'petal';
  count: number;
  size: number;
  fallSpeed: number;
  colors: string[];
}

export interface FlockConfig {
  kind: 'butterfly' | 'gull';
  count: number;
  colors: string[];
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
  /** Surf against the cliffs. */
  waves?: number;
  /** Songbirds by day. */
  birds?: number;
  gulls?: number;
  /** Crickets by night. */
  crickets?: number;
}

export interface PlantConfig {
  kind: PlantKind;
  /** Most that can grow in one 96 m square. */
  density: number;
  scale: [min: number, max: number];
  tints: string[];
  /** 0 = spread evenly, 1 = only in groves. */
  clumping: number;
  /** Grows on land unless set to stand in the sea. */
  where?: 'sea';
  /** Clear space beside the trail, in metres. */
  trailGap: number;
  /** Solid radius in metres at scale 1. 0 = drive straight through. */
  solid: number;
  /** Wind sway strength. 0 = stiff. */
  sway: number;
}

export interface ClimbConfig {
  /** Metres gained from A to B. */
  height: number;
  /** Steep pitches on the way up, with an easier stretch after each. */
  pitches: number;
  /** 0..1, share of each stretch that is steep. Smaller = steeper. */
  steepShare: number;
  /** Metres the land rises on one side of the trail and falls away on the other. */
  shelf: number;
  /** Metres from one obstacle to the next. */
  spacing: number;
  /** Size of the obstacles. 1 = as designed, 0 = none. */
  toughness: number;
  rockColor: string;
}

export interface EnvironmentConfig {
  id: string;
  name: string;
  tagline: string;
  destination: string;
  /** What stands at A and at B. */
  landmarks: {
    start: 'cabin' | 'adobe';
    roof: string;
    goal: 'lookout' | 'windmill' | 'arch' | 'lighthouse' | 'cherryTree';
  };
  terrain: {
    layers: NoiseLayer[];
    lakes: LakeConfig[];
    coast?: CoastConfig;
    /** Extra rise under the destination, so it shows from far away. */
    goalHill: NoiseLayer;
    surface: SurfaceId;
    colorLow: string;
    colorHigh: string;
    colorSteep: string;
  };
  trail: {
    /** Picks the land and trail you get first. "New route" picks others. */
    seed: number;
    /** Metres from A to B, not counting the bends. */
    length: number;
    /** How far B lies to the left (positive) or right of straight ahead. */
    offset: number;
    /** How far the trail wanders to each side. */
    wander: number;
    /** Metres over which the big bends play out. Larger = longer, lazier curves. */
    bend: number;
    /** 0..1, how much the trail wriggles between the big bends. */
    twist: number;
    halfWidth: number;
    surface: SurfaceId;
    color: string;
    rutColor: string;
    /** Turns the trail into an off-road climb with rocky obstacles. */
    climb?: ClimbConfig;
  };
  /** Glittering snow and snow-covered roofs. */
  snowy: boolean;
  plants: PlantConfig[];
  /** 0..2, overall wind. */
  wind: number;
  markerColor: string;
  /** The signature look, used as is while the day/night cycle is off. */
  lighting: LightingPreset;
  /** Time of day the signature look belongs to, 0..24. The cycle starts here. */
  hour: number;
  /** 0..1, how much of the sky the clouds fill. */
  clouds: number;
  /** Whether the "Soft rain" setting applies here. */
  canRain: boolean;
  /** Added to the chase camera, to show more or less sky. */
  framing: { height: number; lookHeight: number };
  aurora?: AuroraConfig;
  stars?: StarsConfig;
  moon?: MoonConfig;
  snowfall?: SnowfallConfig;
  drift?: DriftConfig;
  flocks?: FlockConfig[];
  fireflies?: number;
  grade: GradeConfig;
  ambience: AmbienceConfig;
}
