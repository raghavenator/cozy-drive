import { raceConfig as c } from '../config/race';
import { clamp } from '../core/math';
import type { Tactic } from '../talk/commands';
import type { Terrain } from '../world/Terrain';
import type { Race, Racer } from './Race';

/** What the rival can decide, in the order of the network's outputs. */
export const CHOICES = ['wait', 'boost', 'overtake', 'block'] as const;
export type Choice = (typeof CHOICES)[number];

const INPUTS = 14;
const HIDDEN = 12;
/** Every number the training may change. */
export const WEIGHTS = (INPUTS + 1) * HIDDEN + (HIDDEN + 1) * CHOICES.length;

/** Seconds between decisions. */
export const THINK = 0.5;

/** What the rival sees: only things the player can see too, each scaled to about -1..1. */
export function look(race: Race, me: Racer, terrain: Terrain): number[] {
  const other = race.rivalOf(me);
  const ahead = me.car.position.z - other.car.position.z;
  const left = terrain.goal.z - me.car.position.z;
  const across = me.car.position.x - terrain.route.xAt(me.car.position.z) - other.car.position.x + terrain.route.xAt(other.car.position.z);
  return [
    clamp(ahead / 60, -1, 1),
    clamp(ahead / 10, -1, 1),
    clamp((me.car.forwardSpeed - other.car.forwardSpeed) / 10, -1, 1),
    me.car.forwardSpeed / 30,
    clamp(left / terrain.goal.z, 0, 1),
    clamp(left / 200, 0, 1),
    me.boosts / c.boosts,
    other.boosts / c.boosts,
    me.boosting / c.boostFor,
    other.boosting / c.boostFor,
    me.passing > 0 ? 1 : 0,
    other.passing > 0 ? 1 : 0,
    other.blocking > 0 ? 1 : 0,
    clamp(across / (2 * c.lane), -1, 1),
  ];
}

/** Moves that would do something right now. */
export function allowed(race: Race, me: Racer): Record<Choice, boolean> {
  const ahead = me.car.position.z - race.rivalOf(me).car.position.z;
  return {
    wait: true,
    boost: me.boosts > 0 && me.boosting <= 0,
    overtake: me.passing <= 0 && ahead <= c.level && ahead >= -c.passReach,
    block: me.blocking <= 0 && ahead >= -c.level,
  };
}

/** A tiny neural network: what the rival sees in, a score for every choice out. The best allowed one wins. */
export function decide(weights: ArrayLike<number>, race: Race, me: Racer, terrain: Terrain): Choice {
  const seen = look(race, me, terrain);
  let at = 0;
  const layer = (inputs: number[], size: number) =>
    Array.from({ length: size }, () => inputs.reduce((sum, value) => sum + value * weights[at++], weights[at++]));
  const scores = layer(layer(seen, HIDDEN).map(Math.tanh), CHOICES.length);
  const can = allowed(race, me);
  let best: Choice = 'wait';
  CHOICES.forEach((choice, i) => {
    if (can[choice] && scores[i] > scores[CHOICES.indexOf(best)]) best = choice;
  });
  return best;
}

/** Drives one car's racing moves, a decision every half second. */
export class Rival {
  private next = 0;

  constructor(private readonly weights: ArrayLike<number>) {}

  /** Returns the move it has just made, if any. */
  step(race: Race, me: Racer, terrain: Terrain): Choice {
    if (race.clock < this.next || me.time !== null) return 'wait';
    this.next += THINK;
    const choice = decide(this.weights, race, me, terrain);
    play(choice, race, me, terrain);
    return choice;
  }
}

/** Carry out a choice. */
export function play(choice: Choice, race: Race, me: Racer, terrain: Terrain): void {
  if (choice !== 'wait') race.use(choice satisfies Tactic, me, terrain);
}
