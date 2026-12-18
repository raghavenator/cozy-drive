/**
 * Sound levels and, if you like, your own recordings. Put files in /public and
 * set the path here (for example './music.mp3'). Anything left null is
 * synthesized.
 */
export const audioConfig = {
  files: {
    music: null as string | null,
    ambience: null as string | null,
  },
  engine: {
    level: 0.16,
    /** Pitch in Hz at idle and at the top of each gear. */
    idle: 34,
    high: 92,
    gears: 4,
  },
  tyres: { level: 0.3 },
  wind: { level: 0.34 },
  nature: { waves: 0.4, birds: 0.1, gulls: 0.05, crickets: 0.03, rain: 0.16 },
  music: {
    level: 0.5,
    /** Seconds per chord. */
    chordSeconds: 9,
    /** 0..1, how often soft piano notes play. */
    melody: 0.55,
  },
};
