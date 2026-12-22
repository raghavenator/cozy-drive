/**
 * Is a newly trained rival better than the hard one in the game? One trail, the game's speeds, and races never used while
 * training. Small differences need many races, so this uses the practice ground, which is several times faster.
 *
 *   npx rolldown training/rival/compare.ts --platform node -f esm -o training/models/rival-compare.mjs
 *   node training/models/rival-compare.mjs <trail 0-5> <file:round> [races]
 */
import { readFileSync } from 'node:fs';
import { raceConfig } from '../../src/config/race';
import rivals from '../../src/race/rival.json';
import { type Driver, drivers, raceOnce, randomFrom, trained, trailName } from './practice';

const [trail, which, count = '200'] = process.argv.slice(2);
const [file, round] = which.split(/:(?=\d+$)/);
const saved: { round: number; weights: number[] }[] = JSON.parse(readFileSync(file, 'utf8'));
const fresh = trained(saved.find((s) => s.round === Number(round))!.weights);
const now = trained(rivals.hard);
const RACES = Number(count);

/** Races won by `me`, half of them from each lane. */
function wins(me: Driver, other: Driver, pace: number): number {
  let won = 0;
  for (let i = 0; i < RACES; i++) {
    // The luck and the cars stay with the lane, and every pair of races swaps the drivers.
    const pair = i >> 1;
    const random = randomFrom(800_000 + pair);
    const luck = () => (random() * 2 - 1) * raceConfig.duelLuck;
    const setup = { trail: Number(trail), paces: [pace + luck(), pace + luck()] as [number, number], cars: [pair % 3, (pair + 1) % 3] as [number, number], seed: 800_000 + pair };
    if (i % 2 ? raceOnce(setup, [other, me]) < 0 : raceOnce(setup, [me, other]) > 0) won++;
  }
  return won;
}
const { duelPace, rivalPace } = raceConfig;
const both = (name: string) => [wins(fresh, drivers[name], rivalPace.hard), wins(now, drivers[name], rivalPace.hard)];
console.log(JSON.stringify({ trail: trailName(Number(trail)), of: RACES, freshBeatsNow: wins(fresh, now, duelPace), 'fresh,now': { saver: both('saver') } }));
