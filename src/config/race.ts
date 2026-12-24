/** "AI race mode". Speeds are in m/s, distances in metres. */
export const raceConfig = {
  /** Seconds counted down, once both cars know how to race. */
  countdown: 3,
  /** How far each car keeps from the middle of the trail. */
  lane: 1.7,
  /** The most cars in one race. They start in rows of two, this far apart. */
  cars: 4,
  row: 8,
  /**
   * With more than two cars there is traffic: a car stuck behind another looks this far ahead, moves over if the other side
   * is free for `gap` metres, and then stays there for `stay` seconds.
   */
  traffic: { ahead: 14, gap: 9, stay: 2.5 },
  /** Every car races with this engine, so the driver matters more than the car. */
  engine: { topSpeed: 30, reverseSpeed: 7.5, acceleration: 6, braking: 9.5, coasting: 1.1 },
  /**
   * "Go fast" and the most a car can be asked for. Slower than this, a free overtake beats any speed. Faster, the engine
   * has too little left to pass with, and whoever leads halfway tends to win.
   */
  speeds: { fast: 23, fastest: 26 },
  /** 0..1, how well every car copes with rock and sand. */
  allTerrain: 1,
  /** Boosts per race, seconds each, and what one adds to the car's speed and push. */
  boosts: 2,
  boostFor: 3,
  boostSpeed: 8,
  boostPush: 5,
  /** Overtaking: how much faster, how far ahead the other car may be, when it is done, and when it gives up. */
  passSpeed: 4,
  passReach: 60,
  passClear: 9,
  passFor: 14,
  /** Seconds of keeping in front of the other car. */
  blockFor: 8,
  /** Sideways metres per second when changing lanes. */
  laneChange: 2.5,
  /** Metres apart that still count as side by side. */
  level: 3,
  /** Metres from the landmark that count as finished. */
  finish: 16,
  /** How fast the rival cruises. */
  rivalPace: { easy: 21, hard: 26 },
  /** Two rivals race at one speed, so only their thinking differs. The luck of the day changes it by up to `duelLuck`. */
  duelPace: 24,
  duelLuck: 0.4,
  /** Seconds the second car gets to finish after the first. */
  graceTime: 15,
};
