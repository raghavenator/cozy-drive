export type SurfaceId = 'grass' | 'gravel' | 'snow' | 'packedSnow' | 'ice' | 'sand' | 'rock' | 'looseSand';

export interface SurfaceConfig {
  /** Multiplies tyre grip. 1 = the vehicle's own grip value. */
  grip: number;
  /** Extra rolling drag in m/s². */
  drag: number;
  /** What the tyres kick up. */
  spray: { color: string; amount: number };
  /**
   * Marks left behind. The ground is multiplied by this colour, so marks suit any
   * light. Strength 0..1, seconds until they fade. Gain above 1 brightens, for ice scratches.
   */
  track: { color: string; strength: number; fade: number; gain?: number };
  /** Rolling sound: noise tone in Hz, loudness, and how crunchy (0..1). */
  sound: { tone: number; level: number; crunch: number };
}

export const surfaces: Record<SurfaceId, SurfaceConfig> = {
  grass: {
    grip: 1, drag: 0.1,
    spray: { color: '#b5a67c', amount: 0.25 },
    track: { color: '#9c9878', strength: 0.4, fade: 14 },
    sound: { tone: 520, level: 0.5, crunch: 0.15 },
  },
  gravel: {
    grip: 0.92, drag: 0,
    spray: { color: '#d8bf98', amount: 0.8 },
    track: { color: '#a08468', strength: 0.45, fade: 12 },
    sound: { tone: 1250, level: 0.8, crunch: 0.7 },
  },
  snow: {
    grip: 0.78, drag: 0.3,
    spray: { color: '#bdd3f4', amount: 1 },
    track: { color: '#8299c4', strength: 0.85, fade: 45 },
    sound: { tone: 760, level: 0.85, crunch: 1 },
  },
  packedSnow: {
    grip: 0.88, drag: 0,
    spray: { color: '#b4c9ea', amount: 0.55 },
    track: { color: '#8b9fc6', strength: 0.6, fade: 30 },
    sound: { tone: 980, level: 0.7, crunch: 0.65 },
  },
  ice: {
    grip: 0.4, drag: 0,
    spray: { color: '#e6f3ff', amount: 0.2 },
    track: { color: '#ffffff', strength: 0.5, fade: 25, gain: 3 },
    sound: { tone: 2100, level: 0.35, crunch: 0.08 },
  },
  rock: {
    grip: 1, drag: 0,
    spray: { color: '#dcb090', amount: 0.3 },
    track: { color: '#8f7468', strength: 0.3, fade: 14 },
    sound: { tone: 900, level: 0.6, crunch: 0.25 },
  },
  looseSand: {
    grip: 0.62, drag: 3,
    spray: { color: '#e8c49c', amount: 1.3 },
    track: { color: '#a8825f', strength: 0.9, fade: 40 },
    sound: { tone: 560, level: 0.9, crunch: 0.5 },
  },
  sand: {
    grip: 0.8, drag: 0.7,
    spray: { color: '#e0b684', amount: 1 },
    track: { color: '#b08a64', strength: 0.7, fade: 30 },
    sound: { tone: 640, level: 0.75, crunch: 0.4 },
  },
};
