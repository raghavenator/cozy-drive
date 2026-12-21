/**
 * What makes the rival act? Races it against the stand-ins and counts the main reason behind each kind of decision.
 * Also prints the average of everything it sees, the "typical moment" that reasons are measured against.
 *
 *   npx rolldown training/rival/reasons.ts --platform node -f esm -o training/models/rival-reasons.mjs
 *   node training/models/rival-reasons.mjs <easy|hard>
 */
import { CHOICES, look, ponder } from '../../src/race/RivalBrain';
import rivals from '../../src/race/rival.json';
import { type Driver, drivers, raceOnce, trailName, TRAILS } from './practice';

const level = process.argv[2] as 'easy' | 'hard';
const weights = rivals[level];
const names = ['random', 'eager', 'saver', 'copycat'];

function races(me: Driver) {
  for (let trail = 0; trail < TRAILS; trail++) {
    if (trailName(trail) === 'desert-mesas') continue;
    // Once from each lane.
    names.forEach((name, i) => [0, 1].forEach((k) =>
      raceOnce({ trail, paces: [21, 21], cars: [(i + k) % 3, (i + k + 1) % 3], seed: 700_000 + trail * 10 + i * 2 + k }, k ? [drivers[name], me] : [me, drivers[name]])));
  }
}

const sums: number[] = Array(14).fill(0);
let looks = 0;
races((race, i, terrain) => {
  look(race, race.racers[i], terrain).forEach((value, k) => (sums[k] += value));
  looks++;
  return ponder(weights, sums, race, race.racers[i], terrain).choice;
});
const typical = sums.map((sum) => +(sum / looks).toFixed(3));

const counts: Record<string, Record<string, number>> = {};
const boostsAt: number[] = [];
const spans = CHOICES.map(() => [Infinity, -Infinity]);
races((race, i, terrain) => {
  const me = race.racers[i];
  const { choice, instead, reason, scores } = ponder(weights, typical, race, me, terrain);
  scores.forEach((s, k) => (spans[k] = [Math.min(spans[k][0], s), Math.max(spans[k][1], s)]));
  if (choice === 'boost') boostsAt.push(Math.round(terrain.goal.z - me.car.position.z));
  const what = choice === 'wait' ? (instead ? `wait, not ${instead}` : 'nothing to choose') : choice;
  counts[what] ??= {};
  counts[what][reason ?? '-'] = (counts[what][reason ?? '-'] ?? 0) + 1;
  return choice;
});
console.log(level, JSON.stringify({ typical }));
for (const [what, by] of Object.entries(counts)) {
  const total = Object.values(by).reduce((a, b) => a + b);
  console.log(`${what} (${total}): ${Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([r, n]) => `${r} ${Math.round((n / total) * 100)}%`).join(', ')}`);
}
boostsAt.sort((a, b) => a - b);
console.log('metres left at a boost: min', boostsAt[0], 'median', boostsAt[boostsAt.length >> 1], 'max', boostsAt[boostsAt.length - 1], '| score ranges', JSON.stringify(spans.map((s) => s.map((x) => +x.toFixed(1)))));
