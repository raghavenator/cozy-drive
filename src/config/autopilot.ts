/** How the car drives itself in "Talk to the car". Speeds are in m/s. */
export const autopilotConfig = {
  slow: 6,
  normal: 12,
  fast: 19,
  /** "Slower" and "faster" multiply the current speed by these. */
  slower: 0.7,
  faster: 1.35,
  slowest: 4,
  fastest: 23,
  /** Top speed on a rocky climb, where going flat out can tip the car over. */
  climbLimit: 13,
  /** Metres it looks ahead, plus this many seconds of travel. */
  lookAhead: 10,
  lookAheadTime: 0.6,
  /** Metres from the target that count as there. */
  arrive: 5,
  /** Seconds without moving before it backs up, and how long it reverses. */
  stuckAfter: 1.4,
  reverseFor: 1.7,
};
