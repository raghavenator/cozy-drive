/**
 * Easy against hard, and hard against itself, on one trail at the speeds the game uses for two rivals.
 *
 *   npx rolldown training/rival/duel.ts --platform node -f esm -o training/models/rival-duel.mjs
 *   node training/models/rival-duel.mjs <trail 0-5>
 */
import { raceConfig } from '../../src/config/race';
import rivals from '../../src/race/rival.json';
import { raceOnce, trained, trailName } from './practice';

type Level = 'easy' | 'hard';
const trail = Number(process.argv[2]);
const RACES = 16;

/** Races won by the first car. */
function wins(first: Level, second: Level): number {
  let won = 0;
  for (let i = 0; i < RACES; i++) {
    const pace = (k: number) => raceConfig.duelPace + (((i * k) % 17) / 8 - 1) * raceConfig.duelLuck;
    const gap = raceOnce({ trail, paces: [pace(37), pace(53)], cars: [i % 3, (i + 1) % 3], seed: i, exact: true }, [trained(rivals[first]), trained(rivals[second])]);
    if (gap > 0) won++;
  }
  return won;
}
console.log(trailName(trail), `of ${RACES}: hard beats easy ${wins('hard', 'easy')}, from the other lane ${RACES - wins('easy', 'hard')}, hard beats hard ${wins('hard', 'hard')}`);
