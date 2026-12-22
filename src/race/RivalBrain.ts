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

/** The numbers inside the network for one look at the race. */
export interface Signals { seen: number[]; hidden: number[]; scores: number[] }

/**
 * A tiny neural network: what the rival sees in, a score for every choice out. In `weights`, each hidden node has its
 * own starting value and then one weight per input, and each choice the same with one per hidden node.
 */
export function run(weights: ArrayLike<number>, seen: number[]): Signals {
  let at = 0;
  const layer = (inputs: number[], size: number) =>
    Array.from({ length: size }, () => inputs.reduce((sum, value) => sum + value * weights[at++], weights[at++]));
  const hidden = layer(seen, HIDDEN).map(Math.tanh);
  return { seen, hidden, scores: layer(hidden, CHOICES.length) };
}

/** The allowed choice with the best score. */
function best(scores: number[], can: Record<Choice, boolean>): Choice {
  return CHOICES.reduce((top, choice, i) => (can[choice] && scores[i] > scores[CHOICES.indexOf(top)] ? choice : top), 'wait');
}

export function decide(weights: ArrayLike<number>, race: Race, me: Racer, terrain: Terrain): Choice {
  return best(run(weights, look(race, me, terrain)).scores, allowed(race, me));
}

/** The inputs in plain words. Two inputs can describe the same thing, once from afar and once close up. */
export const SENSES: { name: string; inputs: number[] }[] = [
  { name: 'gap', inputs: [0, 1] },
  { name: 'speed difference', inputs: [2] },
  { name: 'own speed', inputs: [3] },
  { name: 'distance left', inputs: [4, 5] },
  { name: 'own boosts left', inputs: [6] },
  { name: 'their boosts left', inputs: [7] },
  { name: 'own boost running', inputs: [8] },
  { name: 'their boost running', inputs: [9] },
  { name: 'whether it is passing already', inputs: [10] },
  { name: 'their overtake', inputs: [11] },
  { name: 'their block', inputs: [12] },
  { name: 'who is on which side', inputs: [13] },
];

export interface Thought extends Signals {
  choice: Choice;
  can: Record<Choice, boolean>;
  /** The allowed choice it liked next best, or null if there was nothing to choose. */
  instead: Choice | null;
  /** The sense that did most to put `choice` ahead of `instead`. */
  reason: string | null;
}

/**
 * Decide, and find out why: swap one sense at a time for its value at a typical moment, and see how much of the lead
 * over the next best choice goes away. The sense that takes the most away is the main reason.
 */
export function ponder(weights: ArrayLike<number>, typical: number[], race: Race, me: Racer, terrain: Terrain): Thought {
  const signals = run(weights, look(race, me, terrain));
  const can = allowed(race, me);
  const choice = best(signals.scores, can);
  const others = CHOICES.filter((other) => can[other] && other !== choice);
  if (!others.length) return { ...signals, can, choice, instead: null, reason: null };
  const score = (scores: number[], of: Choice) => scores[CHOICES.indexOf(of)];
  const instead = others.reduce((a, b) => (score(signals.scores, b) > score(signals.scores, a) ? b : a));
  const lead = (scores: number[]) => score(scores, choice) - score(scores, instead);
  let reason: string | null = null;
  let most = 0;
  for (const { name, inputs } of SENSES) {
    const usual = signals.seen.map((value, i) => (inputs.includes(i) ? typical[i] : value));
    const lost = lead(signals.scores) - lead(run(weights, usual).scores);
    if (lost > most) [most, reason] = [lost, name];
  }
  return { ...signals, can, choice, instead, reason };
}

/** Drives one car's racing moves, a decision every half second. */
export class Rival {
  private next = 0;

  /** What went through its head at the last decision, for showing. */
  thought: Thought | null = null;

  constructor(readonly weights: number[], private readonly typical: number[]) {}

  /** Look at the race without doing anything. */
  look(race: Race, me: Racer, terrain: Terrain): Thought {
    return (this.thought = ponder(this.weights, this.typical, race, me, terrain));
  }

  /** Returns the move it has just made, if any. */
  step(race: Race, me: Racer, terrain: Terrain): Choice {
    if (race.clock < this.next || me.time !== null) return 'wait';
    this.next += THINK;
    const { choice } = this.look(race, me, terrain);
    play(choice, race, me, terrain);
    return choice;
  }
}

/** Carry out a choice. */
export function play(choice: Choice, race: Race, me: Racer, terrain: Terrain): void {
  if (choice !== 'wait') race.use(choice satisfies Tactic, me, terrain);
}
