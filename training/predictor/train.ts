/**
 * Teaches the win predictor by watching practice races between two, three or four cars: what a race looked like every two
 * seconds, and who won.
 *
 *   npx rolldown training/predictor/train.ts --platform node -f esm -o training/models/predictor.mjs
 *   node training/models/predictor.mjs watch 14000    races to disk
 *   node training/models/predictor.mjs learn          trains, tests, and writes src/race/odds.json
 *   node training/models/predictor.mjs learn blind    the same without knowing who steers, to compare. Writes nothing
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { raceConfig } from '../../src/config/race';
import type { RaceDriver } from '../../src/core/settings';
import { chances, HIDDEN, INPUTS, ODDS_WEIGHTS, type Snapshot, snapshot, strength, versus } from '../../src/race/Odds';
import rivals from '../../src/race/rival.json';
import { type Driver, drivers, hold, randomFrom, trained, TRAILS } from '../rival/practice';

const WORKERS = 12;
const FILE = 'training/models/predictor-races.json';
const EVERY = 4;
/** Where a car's facts say that the AI driver steers it. */
const STEERS = 2;

/** One race: who picked the moves, which cars the AI driver steered, who won, and every moment that was noted. */
interface Seen { who: RaceDriver[]; ai: boolean[]; trail: number; won: number; moments: Snapshot[] }

/** A stand-in for a person: a way of racing, and a speed that changes now and then. */
function person(random: () => number): { driver: Driver; pace: number } {
  const roll = random();
  const plan = roll < 0.05 ? drivers.steady : roll < 0.35 ? drivers.random : roll < 0.8 ? drivers.saver : roll < 0.9 ? drivers.eager : drivers.copycat;
  const { fast, fastest } = raceConfig.speeds;
  const speed = () => { const r = random(); return r < 0.4 ? fast : r < 0.85 ? fastest : Math.round(6 + random() * 20); };
  return {
    pace: speed(),
    driver: (race, i, terrain, luck) => {
      if (random() < 0.02) race.racers[i].pilot.cruise = speed();
      return plan(race, i, terrain, luck);
    },
  };
}

function watch(seed: number): Seen {
  const random = randomFrom(seed);
  const levels: RaceDriver[] = ['you', 'easy', 'hard'];
  // As many races of each size.
  const count = 2 + (seed % 3);
  const pick = Math.floor(seed / 3);
  const who = Array.from({ length: count }, (_, i) => (i < 2 ? levels[Math.floor(pick / 3 ** i) % 3] : levels[Math.floor(random() * 3)]));
  const duel = !who.includes('you');
  const { rivalPace, duelPace, duelLuck } = raceConfig;
  const racers = who.map((level) => (level === 'you' ? person(random) : {
    driver: trained(rivals[level]), pace: duel ? duelPace + (random() * 2 - 1) * duelLuck : rivalPace[level],
  }));
  const moments: Snapshot[] = [];
  let looks = 0;
  const first: Driver = (race, i, terrain, luck) => {
    if (looks++ % EVERY === 0) {
      const { cars, at, ...rest } = snapshot(race, who, terrain);
      moments.push({ cars: cars.map((facts) => facts.map((v) => +v.toFixed(3))), at: at.map((z) => +z.toFixed(1)), ...rest });
    }
    return racers[0].driver(race, i, terrain, luck);
  };
  const shuffled = who.map((_, i) => ({ i, at: random() })).sort((a, b) => a.at - b.at).map(({ i }) => i);
  const trail = Math.floor(random() * TRAILS);
  const ai = who.map(() => random() < 0.5);
  const race = hold({
    trail, ai, seed, paces: racers.map(({ pace }) => pace), cars: who.map(() => Math.floor(random() * 3)),
    // Two cars start side by side, so there is nothing to shuffle.
    grid: count > 2 ? shuffled : undefined,
  }, racers.map(({ driver }, i) => (i ? driver : first)));
  return { who, ai, trail, won: race.racers.indexOf(race.leader), moments };
}

interface Row extends Snapshot { won: number }

function learn(blind: boolean): void {
  const races: Seen[] = JSON.parse(readFileSync(FILE, 'utf8'));
  if (blind) for (const { moments } of races) for (const { cars } of moments) for (const facts of cars) facts[STEERS] = 0;
  // Whole races are kept apart, never moments of the same race.
  const part = (from: number, to: number) => races.slice(Math.floor(races.length * from), Math.floor(races.length * to));
  const [practice, check, exam] = [part(0, 0.7), part(0.7, 0.8), part(0.8, 1)];
  const random = randomFrom(7);
  const flat = (list: Seen[]): Row[] => list.flatMap(({ won, moments }) => moments.map((m) => ({ ...m, won })));
  // Every other moment is plenty to check on.
  const rows = flat(practice), checks = flat(check).filter((_, i) => i % 2 === 0);
  const loss = (w: ArrayLike<number>, list: Row[]) => list.reduce((sum, r) => sum - Math.log(Math.max(chances(w, r)[r.won], 1e-9)), 0) / list.length;

  const w = Float64Array.from({ length: ODDS_WEIGHTS }, () => (random() - 0.5) * 0.4);
  const m = new Float64Array(ODDS_WEIGHTS), v = new Float64Array(ODDS_WEIGHTS), slope = new Float64Array(ODDS_WEIGHTS);
  const hidden = new Float64Array(HIDDEN);
  const OUT = HIDDEN * (INPUTS + 1);
  let best = { loss: Infinity, weights: w.slice(), epoch: 0 };
  let step = 0;
  const EPOCHS = 20, BATCH = 128;
  for (let epoch = 1; epoch <= EPOCHS; epoch++) {
    for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
    for (let at = 0; at + BATCH <= rows.length; at += BATCH) {
      slope.fill(0);
      for (let k = at; k < at + BATCH; k++) {
        const row = rows[k];
        const chance = chances(w, row);
        // A car's score is a sum over the others, so each comparison takes the blame for that car's whole mistake.
        for (let me = 0; me < chance.length; me++) {
          const wrong = chance[me] - (me === row.won ? 1 : 0);
          for (let other = 0; other < chance.length; other++) {
            if (other === me) continue;
            const seen = versus(row, me, other);
            strength(w, seen, hidden);
            for (let h = 0; h < HIDDEN; h++) {
              slope[OUT + h] += wrong * hidden[h];
              const back = wrong * w[OUT + h] * (1 - hidden[h] ** 2);
              const node = h * (INPUTS + 1);
              slope[node] += back;
              for (let i = 0; i < INPUTS; i++) slope[node + 1 + i] += back * seen[i];
            }
          }
        }
      }
      step++;
      const rate = 0.004 * (1 - (epoch - 1) / EPOCHS);
      for (let k = 0; k < ODDS_WEIGHTS; k++) {
        const g = slope[k] / BATCH + 1e-5 * w[k];
        m[k] = 0.9 * m[k] + 0.1 * g;
        v[k] = 0.999 * v[k] + 0.001 * g * g;
        w[k] -= (rate * (m[k] / (1 - 0.9 ** step))) / (Math.sqrt(v[k] / (1 - 0.999 ** step)) + 1e-8);
      }
    }
    const now = loss(w, checks);
    if (now < best.loss) best = { loss: now, weights: w.slice(), epoch };
    if (epoch % 4 === 0) console.log(`epoch ${epoch}: practice ${loss(w, rows.slice(0, 20000)).toFixed(4)}, check ${now.toFixed(4)}`);
  }
  const weights = [...best.weights].map((x) => +x.toFixed(4));
  if (!blind) writeFileSync('src/race/odds.json', JSON.stringify(weights) + '\n');
  console.log(`${practice.length}/${check.length}/${exam.length} races, best epoch ${best.epoch}`);
  test(weights, exam);
}

/** The exam: races it has never seen. */
function test(weights: number[], exam: Seen[]): void {
  const tests = exam.flatMap(({ won, moments, who, ai, trail }) => moments.map((x, i) => {
    const done = Math.max(...x.at) / x.length;
    return { won, who, ai, trail, i, done, at: x.at, p: chances(weights, x) };
  }));
  type Case = (typeof tests)[0];
  const top = (list: number[]) => list.indexOf(Math.max(...list));
  /** Picks the winner, next to "whoever leads" and the mean squared mistake. Then: when it says 60%, how often is that right? Every car counts. */
  const report = (name: string, list: Case[]) => {
    const share = (right: (t: Case) => boolean) => `${((list.filter(right).length / list.length) * 100).toFixed(1)}%`;
    const brier = list.reduce((s, t) => s + t.p.reduce((sum, p, i) => sum + (p - (i === t.won ? 1 : 0)) ** 2, 0), 0) / list.length;
    const calls = list.flatMap((t) => t.p.map((p, i) => ({ p, won: i === t.won })));
    const honest = [0, 0.1, 0.25, 0.4, 0.6, 0.75, 0.9].map((from, i, all) => {
      const inside = calls.filter(({ p }) => p >= from && p < (all[i + 1] ?? 1.01));
      if (inside.length < 60) return 'few';
      return `${((inside.reduce((s, x) => s + x.p, 0) / inside.length) * 100).toFixed(0)}>${((inside.filter((x) => x.won).length / inside.length) * 100).toFixed(0)}`;
    });
    console.log(name.padEnd(24), `n ${list.length}`.padEnd(9), `picks ${share((t) => top(t.p) === t.won)} leader ${share((t) => top(t.at) === t.won)} brier ${brier.toFixed(3)} | says>wins ${honest.join('  ')}`);
  };
  report('all', tests);
  for (const n of [2, 3, 4]) {
    const list = tests.filter((t) => t.who.length === n);
    report(`${n} cars`, list);
    report(`${n} cars, start`, list.filter((t) => t.i === 0));
    for (const [name, from, to] of [['first half', 0, 0.5], ['second half', 0.5, 2]] as const) report(`${n} cars, ${name}`, list.filter((t) => t.done >= from && t.done < to));
  }
  report('nobody commanded', tests.filter((t) => !t.who.includes('you')));
  report('with a player', tests.filter((t) => t.who.includes('you')));
  report('desert', tests.filter((t) => t.trail === 2));
  for (const [name, fits] of [['no AI driver', (n: number) => n === 0], ['some AI drivers', (n: number, of: number) => n > 0 && n < of], ['all AI drivers', (n: number, of: number) => n === of]] as const) {
    report(name, tests.filter((t) => fits(t.ai.filter(Boolean).length, t.ai.length)));
  }
  // Does it lean toward one kind of driver? Races with both, counting the AI drivers' share together.
  const mixed = tests.filter((t) => t.ai.includes(true) && t.ai.includes(false));
  for (const [name, list] of [['at the start', mixed.filter((t) => t.i === 0)], ['all moments', mixed]] as const) {
    const says = list.reduce((s, t) => s + t.p.reduce((sum, p, i) => sum + (t.ai[i] ? p : 0), 0), 0) / list.length;
    console.log(`an AI driver wins, ${name}: says ${(says * 100).toFixed(1)}%, happens ${((list.filter((t) => t.ai[t.won]).length / list.length) * 100).toFixed(1)}%`);
  }
}

if (!isMainThread) {
  const { from, to } = workerData as { from: number; to: number };
  const out: Seen[] = [];
  for (let seed = from; seed < to; seed++) out.push(watch(seed));
  parentPort!.postMessage(out);
} else if (process.argv[2] === 'watch') {
  const share = Math.ceil(Number(process.argv[3]) / WORKERS);
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, i) => new Promise<Seen[]>((done, fail) => {
    new Worker(new URL(import.meta.url), { workerData: { from: i * share, to: (i + 1) * share } }).on('message', done).on('error', fail);
  })));
  const mix = randomFrom(3);
  const all = parts.flat().map((race) => ({ race, at: mix() })).sort((a, b) => a.at - b.at).map(({ race }) => race);
  writeFileSync(FILE, JSON.stringify(all));
  console.log(`${all.length} races, ${all.reduce((n, r) => n + r.moments.length, 0)} moments`);
} else learn(process.argv[3] === 'blind');
