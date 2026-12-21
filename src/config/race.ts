/** "AI race mode". Speeds are in m/s, distances in metres. */
export const raceConfig = {
  /** Seconds before the start, the last three of them counted out loud. */
  countdown: 6,
  /** How far each car keeps from the middle of the trail. */
  lane: 1.7,
  /** Every car races with this engine, so the driver matters more than the car. */
  engine: { topSpeed: 30, reverseSpeed: 7.5, acceleration: 6, braking: 9.5, coasting: 1.1 },
  /** 0..1, how well every car copes with rock and sand. */
  allTerrain: 1,
  /** Entering a marked bend faster than this makes the car slide. "Slower" from "fast" is just under it. */
  bendSpeed: 14,
  /** Seconds of sliding. */
  slideFor: 1.3,
  /** Longer on a rocky climb, where everything is slower. */
  slideForClimb: 3.2,
  /** Seconds of warning before a bend it would slide in. */
  warnAhead: 5,
  maxBends: 5,
  /** Least change of direction, in radians over 50 m, that counts as a sharp bend. */
  bendSharpness: 0.2,
  bendSpacing: 170,
  /** No bends this close to either end. */
  bendMargin: 130,
  /** Metres from the landmark that count as finished. */
  finish: 16,
  /** Seconds the second car gets to finish after the first. */
  graceTime: 15,
};
