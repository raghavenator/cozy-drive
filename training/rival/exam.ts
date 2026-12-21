/**
 * Races a trained rival on one trail, on the game's exact ground, in races never used while training.
 *
 *   npx rolldown training/rival/exam.ts --platform node -f esm -o training/models/rival-exam.mjs
 *   node training/models/rival-exam.mjs <trail 0-5> <file:round> [races per opponent] [rival pace] [opponent pace]
 *
 * Round -1 means the last one. Prints JSON: wins against each opponent, and the moves used per race.
 */
import { readFileSync } from 'node:fs';
import { drivers, raceOnce, type Setup, trained, trailName } from './practice';

const [trail, which, count = '12', mine = '21', theirs = '21'] = process.argv.slice(2);
const [file, round] = which.split(/:(?=-?\d+$)/);
const saved: { round: number; weights: number[] }[] = JSON.parse(readFileSync(file, 'utf8'));
const { weights } = round === '-1' ? saved[saved.length - 1] : saved.find((s) => s.round === Number(round))!;
const me = trained(weights);
const used = [0, 0, 0];
const wins: Record<string, number> = {};
for (const [name, driver] of Object.entries(drivers)) {
  wins[name] = 0;
  for (let i = 0; i < Number(count); i++) {
    // Slightly uneven paces, as in real races. Every pair of races swaps who gets which lane.
    const paces: [number, number] = [Number(mine), Number(theirs) + ((i >> 1) % 3 - 1) * 0.4];
    const cars: [number, number] = [(i >> 1) % 3, ((i >> 1) + 1 + ((i >> 2) % 2)) % 3];
    const setup: Setup = { trail: Number(trail), paces, cars, seed: 900_000 + i, exact: true };
    const swap = i % 2 === 1;
    const gap = swap
      ? -raceOnce({ ...setup, paces: [paces[1], paces[0]], cars: [cars[1], cars[0]] }, [driver, me])
      : raceOnce(setup, [me, driver], used);
    if (gap > 0) wins[name]++;
  }
}
const measured = Math.ceil(Number(count) / 2) * Object.keys(drivers).length;
console.log(JSON.stringify({ trail: trailName(Number(trail)), of: Number(count), wins, perRace: used.map((n) => +(n / measured).toFixed(1)) }));
