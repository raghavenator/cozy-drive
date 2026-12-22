/**
 * Teaches the win predictor by watching practice races: what a race looked like every two seconds, and who won.
 *
 *   npx rolldown training/predictor/train.ts --platform node -f esm -o training/models/predictor.mjs
 *   node training/models/predictor.mjs watch 9000     races to disk
 *   node training/models/predictor.mjs learn          trains, tests, and writes src/race/odds.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { raceConfig } from '../../src/config/race';
import type { RaceDriver } from '../../src/core/settings';
import { HIDDEN, INPUTS, ODDS_WEIGHTS, strength, view } from '../../src/race/Odds';
import rivals from '../../src/race/rival.json';
import { type Driver, drivers, raceOnce, randomFrom, trained, TRAILS } from '../rival/practice';

const WORKERS = 8;
const FILE = 'training/models/predictor-races.json';
const EVERY = 4;

/** One race: who drove, whether the first car won, and both sides' view of each moment. */
interface Seen { who: RaceDriver[]; trail: number; won: number; moments: { left: number; ahead: number; a: number[]; b: number[] }[] }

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
  const who = [levels[seed % 3], levels[Math.floor(seed / 3) % 3]];
  const duel = !who.includes('you');
  const { rivalPace, duelPace, duelLuck } = raceConfig;
  const pair = who.map((level) => (level === 'you' ? person(random) : {
    driver: trained(rivals[level]), pace: duel ? duelPace + (random() * 2 - 1) * duelLuck : rivalPace[level],
  }));
  const moments: Seen['moments'] = [];
  let looks = 0;
  const first: Driver = (race, i, terrain, luck) => {
    if (looks++ % EVERY === 0) {
      const [a, b] = race.racers;
      const round = (list: number[]) => list.map((v) => +v.toFixed(3));
      moments.push({
        left: Math.round(terrain.goal.z - Math.max(a.car.position.z, b.car.position.z)), ahead: +(a.car.position.z - b.car.position.z).toFixed(1),
        a: round(view(race, a, who, terrain)), b: round(view(race, b, who, terrain)),
      });
    }
    return pair[0].driver(race, i, terrain, luck);
  };
  const car = Math.floor(random() * 3);
  const trail = Math.floor(random() * TRAILS);
  const gap = raceOnce({ trail, paces: [pair[0].pace, pair[1].pace], cars: [car, (car + 1 + Math.floor(random() * 2)) % 3], seed }, [first, pair[1].driver]);
  return { who, trail, won: gap > 0 ? 1 : 0, moments };
}

const chanceOf = (weights: ArrayLike<number>, a: number[], b: number[]) => 1 / (1 + Math.exp(strength(weights, b) - strength(weights, a)));

function learn(): void {
  const races: Seen[] = JSON.parse(readFileSync(FILE, 'utf8'));
  // Whole races are kept apart, never moments of the same race.
  const part = (from: number, to: number) => races.slice(Math.floor(races.length * from), Math.floor(races.length * to));
  const [practice, check, exam] = [part(0, 0.7), part(0.7, 0.8), part(0.8, 1)];
  const random = randomFrom(7);
  const flat = (list: Seen[]) => list.flatMap(({ won, moments }) => moments.map((m) => ({ ...m, won })));
  const rows = flat(practice), checks = flat(check);
  const loss = (w: ArrayLike<number>, list: typeof rows) => list.reduce((sum, r) => { const p = chanceOf(w, r.a, r.b); return sum - Math.log(Math.max(r.won ? p : 1 - p, 1e-9)); }, 0) / list.length;

  const w = Float64Array.from({ length: ODDS_WEIGHTS }, () => (random() - 0.5) * 0.4);
  const m = new Float64Array(ODDS_WEIGHTS), v = new Float64Array(ODDS_WEIGHTS), slope = new Float64Array(ODDS_WEIGHTS);
  const hidden = new Float64Array(HIDDEN);
  const OUT = HIDDEN * (INPUTS + 1);
  let best = { loss: Infinity, weights: w.slice(), epoch: 0 };
  let step = 0;
  const EPOCHS = 24, BATCH = 128;
  for (let epoch = 1; epoch <= EPOCHS; epoch++) {
    for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
    for (let at = 0; at + BATCH <= rows.length; at += BATCH) {
      slope.fill(0);
      for (let k = at; k < at + BATCH; k++) {
        const { a, b, won } = rows[k];
        const wrong = chanceOf(w, a, b) - won;
        for (const [seen, sign] of [[a, 1], [b, -1]] as const) {
          strength(w, seen, hidden);
          for (let h = 0; h < HIDDEN; h++) {
            slope[OUT + h] += wrong * sign * hidden[h];
            const back = wrong * sign * w[OUT + h] * (1 - hidden[h] ** 2);
            const node = h * (INPUTS + 1);
            slope[node] += back;
            for (let i = 0; i < INPUTS; i++) slope[node + 1 + i] += back * seen[i];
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
  writeFileSync('src/race/odds.json', JSON.stringify(weights) + '\n');
  console.log(`${practice.length}/${check.length}/${exam.length} races, best epoch ${best.epoch}`);

  // The exam: races it has never seen.
  const tests = exam.flatMap(({ won, moments, who, trail }) => moments.map((x, i) => ({ won, who, trail, i, ...x, start: moments[0].left, p: chanceOf(weights, x.a, x.b) })));
  const report = (name: string, list: typeof tests) => {
    const right = list.filter((t) => (t.p > 0.5) === (t.won === 1)).length / list.length;
    const leader = list.filter((t) => (t.ahead > 0) === (t.won === 1)).length / list.length;
    const brier = list.reduce((s, t) => s + (t.p - t.won) ** 2, 0) / list.length;
    console.log(name.padEnd(26), `n ${list.length}`.padEnd(9), `picks winner ${(right * 100).toFixed(1)}%  "whoever leads" ${(leader * 100).toFixed(1)}%  brier ${brier.toFixed(3)}`);
  };
  report('all moments', tests);
  for (const [name, from, to] of [['first quarter', 0.75, 1], ['second', 0.5, 0.75], ['third', 0.25, 0.5], ['last quarter', -1, 0.25]] as const) report(name, tests.filter((t) => t.left / t.start > from && t.left / t.start <= to));
  report('at the start', tests.filter((t) => t.i === 0));
  for (const pair of ['easy hard', 'hard hard', 'easy easy', 'easy you', 'hard you', 'you you']) report(pair, tests.filter((t) => [...t.who].sort().join(' ') === pair));
  report('desert', tests.filter((t) => t.trail === 2));
  // Does 70% mean 70%? Both cars are counted, so 30% for one is 70% for the other.
  const honest = (name: string, list: typeof tests) => {
    const line = [0.5, 0.6, 0.7, 0.8, 0.9].map((from) => {
      const inside = list.map((t) => ({ p: Math.max(t.p, 1 - t.p), right: (t.p > 0.5) === (t.won === 1) })).filter(({ p }) => p >= from && (p < from + 0.1 || from === 0.9));
      if (inside.length < 50) return `${from * 100}%+: few`;
      const share = (value: (x: { p: number; right: boolean }) => number) => ((inside.reduce((s, x) => s + value(x), 0) / inside.length) * 100).toFixed(0);
      return `says ${share((x) => x.p)} wins ${share((x) => +x.right)} (${inside.length})`;
    });
    console.log(name.padEnd(26), line.join('  '));
  };
  honest('all moments', tests);
  honest('hard hard', tests.filter((t) => t.who.join() === 'hard,hard'));
  honest('hard hard, first half', tests.filter((t) => t.who.join() === 'hard,hard' && t.left / t.start > 0.5));
  honest('with a player', tests.filter((t) => t.who.includes('you')));
  honest('desert', tests.filter((t) => t.trail === 2));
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
} else learn();
