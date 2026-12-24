import { raceConfig as c } from '../config/race';
import type { RaceDriver } from '../core/settings';
import { clamp } from '../core/math';
import type { Terrain } from '../world/Terrain';
import type { Race, Racer } from './Race';

export const INPUTS = 27;
export const HIDDEN = 16;
/** A starting value and one weight per input for each hidden node, then one weight per hidden node. */
export const ODDS_WEIGHTS = (INPUTS + 1) * HIDDEN + HIDDEN;

/** The speed a car was asked for, as a spectator would know it. Hides the small luck two rivals get. */
function pace(racer: Racer): number {
  // Nobody has said anything yet, so expect the usual.
  if (!racer.ready) return c.speeds.fast;
  const { pilot } = racer;
  return pilot.mode === 'driving' && pilot.destination === 'landmark' && !pilot.backwards ? Math.round(pilot.cruise) : 4;
}

/** What a spectator can see at one moment. */
export interface Snapshot {
  /** Per car: who picks its moves, who steers it, and what it is doing. */
  cars: number[][];
  /** Per car: metres along the trail. */
  at: number[];
  /** Metres to the finish, from the start. */
  length: number;
  climb: boolean;
}

export function snapshot({ racers }: Race, drivers: RaceDriver[], terrain: Terrain): Snapshot {
  return {
    cars: racers.map((racer, i) => [
      drivers[i] === 'easy' ? 1 : 0,
      drivers[i] === 'hard' ? 1 : 0,
      // The AI driver at the wheel, instead of the autopilot.
      racer.driver ? 1 : 0,
      pace(racer) / 26,
      racer.car.forwardSpeed / 30,
      racer.boosts / c.boosts,
      racer.boosting / c.boostFor,
      racer.passing > 0 ? 1 : 0,
      racer.blocking > 0 ? 1 : 0,
      Math.sign(racer.home),
    ]),
    at: racers.map(({ car }) => car.position.z), length: terrain.goal.z, climb: terrain.climb !== null,
  };
}

/** Where one car stands against one other. */
export function versus({ cars, at, length, climb }: Snapshot, me: number, other: number): number[] {
  const lead = at[me] - at[other];
  const left = Math.max(length - Math.max(at[me], at[other]), 0);
  return [
    ...cars[me], ...cars[other],
    clamp(lead / 100, -2, 2), clamp(lead / 10, -1, 1), clamp((3 * lead) / (left + 20), -2, 2),
    left / 1500, clamp(left / 200, 0, 1), climb ? 1 : 0, (cars.length - 2) / 2,
  ];
}

/** How good a car looks against one other. Fills `hidden` for the training. */
export function strength(weights: ArrayLike<number>, seen: ArrayLike<number>, hidden = new Float64Array(HIDDEN)): number {
  let total = 0;
  for (let h = 0; h < HIDDEN; h++) {
    const at = h * (INPUTS + 1);
    let sum = weights[at];
    for (let i = 0; i < INPUTS; i++) sum += weights[at + 1 + i] * seen[i];
    hidden[h] = Math.tanh(sum);
    total += hidden[h] * weights[HIDDEN * (INPUTS + 1) + h];
  }
  return total;
}

/** Turns scores into chances that add up to 1. */
export function shares(scores: number[]): number[] {
  const top = Math.max(...scores);
  const sizes = scores.map((score) => Math.exp(score - top));
  const total = sizes.reduce((a, b) => a + b);
  return sizes.map((size) => size / total);
}

/**
 * Every car's chance of winning, for any number of cars. One small network compares two cars at a time. A car's score is
 * the sum of its comparisons with all the others.
 */
export function chances(weights: ArrayLike<number>, seen: Snapshot): number[] {
  return shares(seen.cars.map((_, me) => seen.cars.reduce((sum, _car, other) => (other === me ? sum : sum + strength(weights, versus(seen, me, other))), 0)));
}
