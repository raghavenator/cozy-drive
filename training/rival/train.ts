/**
 * Teaches the rival when to boost, overtake and block, by racing. No examples and no right answers, only who won.
 *
 * Every round makes small random changes to the network, races each changed copy, and moves the network toward the
 * changes that did better (an "evolution strategy").
 *
 *   npx rolldown training/rival/train.ts --platform node -f esm -o training/models/rival-train.mjs
 *   node training/models/rival-train.mjs <run number> <rounds> [more]
 *
 * With `more` it carries on from the game's hard rival instead of starting from nothing, in smaller steps.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import rivals from '../../src/race/rival.json';
import { WEIGHTS } from '../../src/race/RivalBrain';
import { type Driver, drivers, raceOnce, randomFrom, type Setup, trained, trailName, TRAILS } from './practice';

const WORKERS = 8;
/** Changed copies per round, half of them the exact opposite of the other half. */
const COPIES = 48;
const RACES = 12;
const MORE = process.argv[4] === 'more';
const CHANGE = MORE ? 0.1 : 0.15;
const LEARN = MORE ? 0.03 : 0.06;

/** The desert climb is kept out, to see how the rival copes with a trail it has never raced. */
const PRACTICE = Array.from({ length: TRAILS }, (_, i) => i).filter((i) => trailName(i) !== 'desert-mesas');
/** `copycat` is kept out too, as an opponent it has never met. */
const SPARRING = ['steady', 'random', 'random', 'eager', 'saver', 'saver', 'self', 'self', 'self'];

interface Race { setup: Setup; first: string; second: string }
interface Job { id: number; races: Race[]; brains: Record<string, Float32Array> }

const driver = (name: string, brains: Record<string, Float32Array>): Driver => drivers[name] ?? trained(brains[name]);

if (!isMainThread) {
  parentPort!.on('message', ({ id, races, brains }: Job) => {
    const gaps = races.map((r) => raceOnce(r.setup, [driver(r.first, brains), driver(r.second, brains)]));
    parentPort!.postMessage({ id, gaps });
  });
} else {
  const run = Number(process.argv[2]);
  const rounds = Number(process.argv[3]);
  const random = randomFrom(1000 + run);
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];

  const workers = Array.from({ length: WORKERS }, () => new Worker(new URL(import.meta.url)));
  const waiting = new Map<number, (gaps: number[]) => void>();
  for (const worker of workers) {
    worker.on('message', ({ id, gaps }) => { waiting.get(id)!(gaps); waiting.delete(id); });
    worker.on('error', (e) => { throw e; });
  }
  let nextId = 0;
  const hold = (races: Race[], brains: Record<string, Float32Array>, worker: Worker) => new Promise<number[]>((done) => {
    const id = nextId++;
    waiting.set(id, done);
    worker.postMessage({ id, races, brains } satisfies Job);
  });

  /** Win rate against each stand-in over full races it does not practise on. The same races every time. */
  const check = async (brain: Float32Array) => {
    const names = ['steady', 'random', 'eager', 'saver'];
    const results = await Promise.all(names.flatMap((name, n) => [0, 1].map(async (half) => {
      const races = Array.from({ length: 20 }, (_, k): Race => {
        const i = k + half * 20;
        const setup: Setup = { trail: PRACTICE[i % PRACTICE.length], paces: [24, 23.5 + (i % 3) * 0.5], cars: [i % 3, (i + 1 + (i >> 3) % 2) % 3], seed: 50_000 + i };
        return i % 2 ? { setup, first: 'me', second: name } : { setup: { ...setup, paces: [setup.paces[1], setup.paces[0]] }, first: name, second: 'me' };
      });
      const gaps = await hold(races, { me: brain }, workers[n * 2 + half]);
      return gaps.filter((gap, i) => ((i + half * 20) % 2 ? gap > 0 : gap < 0)).length;
    })));
    return names.map((_, n) => (results[n * 2] + results[n * 2 + 1]) / 40);
  };

  const mean = new Float32Array(WEIGHTS).map((_, k) => (MORE ? rivals.hard[k] : normal() * 0.1));
  const m = new Float32Array(WEIGHTS), v = new Float32Array(WEIGHTS);
  const past: Float32Array[] = [mean.slice()];
  const saved: { round: number; races: number; wins: number[]; weights: number[] }[] = [];
  mkdirSync('training/models', { recursive: true });
  const started = performance.now();

  for (let round = 0; round <= rounds; round++) {
    if (round % 10 === 0) {
      past.push(mean.slice());
      const wins = await check(mean);
      saved.push({ round, races: round * COPIES * RACES, wins, weights: [...mean].map((w) => +w.toFixed(4)) });
      writeFileSync(`training/models/rival-${run}.json`, JSON.stringify(saved));
      console.log(`run ${run} round ${round} races ${round * COPIES * RACES} steady/random/eager/saver ${wins.map((w) => `${Math.round(w * 100)}%`).join(' ')} ${((performance.now() - started) / 1000).toFixed(0)} s`);
      if (round === rounds) break;
    }
    // Every copy gets the same races, so luck does not decide which change looks good.
    const opponents: Record<string, Float32Array> = {};
    const plan = Array.from({ length: RACES }, (_, i) => {
      const pace = 22 + random() * 4;
      let name = pick(SPARRING);
      if (name === 'self') opponents[(name = `past${i}`)] = random() < 0.5 ? mean.slice() : pick(past);
      const a = Math.floor(random() * 3);
      return {
        name, left: random() < 0.5,
        setup: { trail: pick(PRACTICE), paces: [pace, pace + (random() - 0.5) * 3], cars: [a, (a + 1 + Math.floor(random() * 2)) % 3], seed: Math.floor(random() * 1e9), from: Math.floor(random() * 5) * 200 } as Setup,
      };
    });
    const changes = Array.from({ length: COPIES / 2 }, () => Float32Array.from({ length: WEIGHTS }, normal));
    const scores = await Promise.all(Array.from({ length: COPIES }, async (_, c) => {
      const sign = c % 2 ? -1 : 1;
      const me = mean.map((w, k) => w + sign * CHANGE * changes[c >> 1][k]);
      const races = plan.map(({ name, left, setup }): Race => left
        ? { setup, first: 'me', second: name }
        : { setup: { ...setup, paces: [setup.paces[1], setup.paces[0]] }, first: name, second: 'me' });
      const gaps = await hold(races, { ...opponents, me }, workers[c % WORKERS]);
      // Winning is what counts. The size of the gap only helps while it is still losing badly.
      return gaps.reduce((sum, gap, i) => sum + Math.tanh((plan[i].left ? gap : -gap) * 1.5), 0);
    }));
    // Use the order of the scores, so one freak race cannot drag the network away.
    const order = scores.map((_, i) => i).sort((a, b) => scores[a] - scores[b]);
    const rank = new Float32Array(COPIES);
    order.forEach((c, place) => (rank[c] = place / (COPIES - 1) - 0.5));
    for (let k = 0; k < WEIGHTS; k++) {
      let slope = 0;
      for (let p = 0; p < COPIES / 2; p++) slope += (rank[p * 2] - rank[p * 2 + 1]) * changes[p][k];
      slope = slope / COPIES / CHANGE - 0.002 * mean[k];
      m[k] = 0.9 * m[k] + 0.1 * slope;
      v[k] = 0.99 * v[k] + 0.01 * slope * slope;
      mean[k] += (LEARN * (m[k] / (1 - 0.9 ** (round + 1)))) / (Math.sqrt(v[k] / (1 - 0.99 ** (round + 1))) + 1e-8);
    }
  }
  await Promise.all(workers.map((w) => w.terminate()));
}
