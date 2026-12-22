import { raceConfig as c } from '../config/race';
import type { RaceDriver } from '../core/settings';
import { clamp } from '../core/math';
import type { Terrain } from '../world/Terrain';
import type { Race, Racer } from './Race';

export const INPUTS = 24;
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

/** The race as one car's supporter sees it. */
export function view(race: Race, me: Racer, drivers: RaceDriver[], terrain: Terrain): number[] {
  const other = race.rivalOf(me);
  const about = (racer: Racer) => {
    const driver = drivers[race.racers.indexOf(racer)];
    return [
      driver === 'easy' ? 1 : 0,
      driver === 'hard' ? 1 : 0,
      pace(racer) / 26,
      racer.car.forwardSpeed / 30,
      racer.boosts / c.boosts,
      racer.boosting / c.boostFor,
      racer.passing > 0 ? 1 : 0,
      racer.blocking > 0 ? 1 : 0,
      Math.sign(racer.home),
    ];
  };
  const lead = me.car.position.z - other.car.position.z;
  const left = Math.max(terrain.goal.z - Math.max(me.car.position.z, other.car.position.z), 0);
  return [
    ...about(me), ...about(other),
    clamp(lead / 100, -2, 2), clamp(lead / 10, -1, 1), clamp((3 * lead) / (left + 20), -2, 2),
    left / 1500, clamp(left / 200, 0, 1), terrain.climb ? 1 : 0,
  ];
}

/** How good one side of the race looks. Fills `hidden` for the training. */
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

/**
 * The first car's chance of winning, 0..1. The same network looks at the race from both sides and the two answers are
 * compared, so the two cars' chances always add up to 1.
 */
export function chance(weights: ArrayLike<number>, race: Race, drivers: RaceDriver[], terrain: Terrain): number {
  const [a, b] = race.racers;
  return 1 / (1 + Math.exp(strength(weights, view(race, b, drivers, terrain)) - strength(weights, view(race, a, drivers, terrain))));
}
