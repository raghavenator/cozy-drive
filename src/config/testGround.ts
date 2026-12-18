export interface LightingPreset {
  skyTop: string;
  skyHorizon: string;
  sun: string;
  sunIntensity: number;
  ambientSky: string;
  ambientGround: string;
  ambientIntensity: number;
  fogDensity: number;
}

/** Placeholder looks for the Phase 1 test ground. Real environments arrive in Phase 3. */
export const testGroundConfig: {
  sunDirection: [number, number, number];
  day: LightingPreset;
  night: LightingPreset;
  grassTufts: number;
} = {
  sunDirection: [0.6, 0.62, -0.5],
  day: {
    skyTop: '#7fb0c9',
    skyHorizon: '#f3dcc0',
    sun: '#ffe2b8',
    sunIntensity: 2.5,
    ambientSky: '#cfe3ee',
    ambientGround: '#b3a58c',
    ambientIntensity: 2.3,
    fogDensity: 0.0034,
  },
  night: {
    skyTop: '#141d38',
    skyHorizon: '#34456a',
    sun: '#8fb0e8',
    sunIntensity: 0.8,
    ambientSky: '#7c8fc0',
    ambientGround: '#4a5068',
    ambientIntensity: 0.9,
    fogDensity: 0.0055,
  },
  grassTufts: 7000,
};
