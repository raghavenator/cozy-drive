/**
 * Teaches a small network to drive one trail by copying the autopilot.
 *
 *   npx rolldown training/driver/train.ts --platform node -f esm -o training/models/driver-train.mjs
 *   node training/models/driver-train.mjs learn [rounds]     trains every way, about a minute
 *   node training/models/driver-train.mjs exam               tests them, and writes the best to training/driver/driver.json
 *
 * Three ways are compared, from three random starts each, all at the same time:
 *   watch   the autopilot always drives, and the student only watches
 *   coach   after the first round the student drives, and the autopilot says what it would have done
 *   shoved  like coach, but half of the drives start off the trail and get shoved sideways
 * All see the same number of drives.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { randomFrom, TRAILS, trailName } from '../rival/practice';
import { createNodes, LAYERS, look, run, WEIGHTS } from './brain';
import { createStudent, createTeacher, drive, type Hands } from './track';

const WAYS = ['watch', 'coach', 'shoved'] as const;
type Way = (typeof WAYS)[number];
interface Job { way: Way; run: number; rounds: number; trail: number }
type Version = ReturnType<typeof check> & { round: number; mistake: number; rows: number; weights: number[] };
interface Student { way: Way; run: number; history: Version[] }
interface Row { seen: Float64Array; steer: number; pedal: number }

const TRAIL = Array.from({ length: TRAILS }, (_, i) => i).find((i) => trailName(i) === 'autumn-maples')!;
/** Drives recorded per round. */
const DRIVES = 12;
/** Times through everything recorded so far, per round. */
const PASSES = 5;
const BATCH = 64;
const FILE = 'training/models/driver.json';

/** Adam, one small step after another against the squared mistake. */
function createLearner(weights: Float64Array) {
  const m = new Float64Array(WEIGHTS), v = new Float64Array(WEIGHTS), slope = new Float64Array(WEIGHTS);
  const nodes = createNodes(), blame = createNodes();
  const starts = LAYERS.slice(1).reduce<number[]>((list, size, i) => [...list, list[i] + size * (LAYERS[i] + 1)], [0]);
  let step = 0;
  return (rows: Row[], from: number, rate: number) => {
    slope.fill(0);
    for (let k = from; k < from + BATCH; k++) {
      const row = rows[k];
      const out = run(weights, row.seen, nodes);
      const last = LAYERS.length - 1;
      blame[last][0] = (out[0] - row.steer) * (1 - out[0] ** 2);
      blame[last][1] = (out[1] - row.pedal) * (1 - out[1] ** 2);
      // Work backwards: how much did each node, then each weight, add to the mistake?
      for (let l = last; l > 0; l--) {
        const before = nodes[l - 1], to = blame[l], back = blame[l - 1];
        back.fill(0);
        let at = starts[l - 1];
        for (let j = 0; j < to.length; j++) {
          slope[at++] += to[j];
          for (let i = 0; i < before.length; i++) {
            back[i] += to[j] * weights[at];
            slope[at++] += to[j] * before[i];
          }
        }
        for (let i = 0; i < before.length; i++) back[i] *= 1 - before[i] ** 2;
      }
    }
    step++;
    const early = 1 - 0.9 ** step, late = 1 - 0.999 ** step;
    for (let k = 0; k < WEIGHTS; k++) {
      const g = slope[k] / BATCH;
      m[k] = 0.9 * m[k] + 0.1 * g;
      v[k] = 0.999 * v[k] + 0.001 * g * g;
      weights[k] -= (rate * (m[k] / early)) / (Math.sqrt(v[k] / late) + 1e-8);
    }
  };
}

/** Drives from starts that are never practised, the same ones for every version. */
function check(hands: () => Hands, trail: number, { count = 12, from = 500_000, exact = false, rough = false } = {}) {
  const results = Array.from({ length: count }, (_, i) => drive({ trail, car: i % 3, seed: from + i, exact, rough }, hands()));
  const home = results.filter((r) => r.finished);
  const mean = (value: (r: (typeof results)[0]) => number, list = results) => list.reduce((s, r) => s + value(r), 0) / (list.length || 1);
  return {
    finished: home.length, of: count, time: +mean((r) => r.time, home).toFixed(2), off: +(mean((r) => r.off) * 100).toFixed(2),
    usual: +mean((r) => r.usual).toFixed(2), worst: +Math.max(...results.map((r) => r.worst)).toFixed(1), busy: +mean((r) => r.busy).toFixed(2),
  };
}

function learn({ way, run: number, rounds, trail }: Job) {
  const random = randomFrom(100 + number);
  const weights = Float64Array.from({ length: WEIGHTS }, () => (random() * 2 - 1) * 0.3);
  const improve = createLearner(weights);
  const teacher = createTeacher();
  const rows: Row[] = [];
  const started = performance.now();
  const history: Version[] = [];

  /** Records what the teacher would do at every moment, whoever is driving. */
  const record = (seed: number, car: number, hands: Hands, into: Row[], rough = false) => drive({ trail, car, seed, rough }, hands, (it, terrain) => {
    const { steer, pedal } = teacher(it, terrain);
    into.push({ seen: Float64Array.from(look(it, terrain)), steer, pedal });
  });
  // The teacher's own drives, kept apart, to measure how closely the student copies.
  const apart: Row[] = [];
  for (let i = 0; i < 3; i++) record(600_000 + i, i, createTeacher(), apart);
  const nodes = createNodes();

  for (let round = 1; round <= rounds; round++) {
    const hands = way === 'watch' || round === 1 ? createTeacher() : createStudent(weights.slice());
    for (let i = 0; i < DRIVES; i++) record(number * 10_000 + round * 100 + i, i % 3, hands, rows, way === 'shoved' && i % 2 === 1);
    const rate = 0.002 * (1 - 0.9 * (round - 1) / rounds);
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
      for (let at = 0; at + BATCH <= rows.length; at += BATCH) improve(rows, at, rate);
    }
    const mistake = Math.sqrt(apart.reduce((s, r) => s + (run(weights, r.seen, nodes)[0] - r.steer) ** 2, 0) / apart.length);
    const now = check(() => createStudent(weights), trail);
    history.push({ round, rows: rows.length, mistake: +mistake.toFixed(4), ...now, weights: [...weights].map((w) => +w.toFixed(4)) });
    parentPort!.postMessage(`${way} ${number} round ${round} rows ${rows.length} steering mistake ${mistake.toFixed(3)} finished ${now.finished}/${now.of} time ${now.time} off ${now.off}% usual ${now.usual} worst ${now.worst} ${((performance.now() - started) / 1000).toFixed(0)} s`);
  }
  parentPort!.postMessage({ way, run: number, history });
}

/** Drives for one set of weights, or for the autopilot. */
interface Test { weights: number[] | null; check: Parameters<typeof check>[2]; trail: number }
type Marks = ReturnType<typeof check>;

/** Hands every job to its own processor, or to the next one that is free. */
async function together<T>(jobs: (Job | Test)[]): Promise<T[]> {
  const results: T[] = [];
  let next = 0;
  const lane = async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await new Promise<T>((resolve, fail) => {
        new Worker(new URL(import.meta.url), { workerData: jobs[i] }).on('error', fail).on('message', (m) => (typeof m === 'string' ? console.log(m) : resolve(m)));
      });
    }
  };
  await Promise.all(Array.from({ length: Math.max(availableParallelism() - 4, 2) }, lane));
  return results;
}

/** The last version of every run, on starts used for nothing else and the game's exact ground. */
async function exam(): Promise<void> {
  const students: Student[] = JSON.parse(readFileSync(FILE, 'utf8'));
  const names = ['autopilot', ...students.map((s) => `${s.way} ${s.run}`)];
  const brains = [null, ...students.map(({ history }) => history[history.length - 1].weights)];
  const parts = [
    { count: 60, from: 900_000, exact: true }, { count: 60, from: 910_000, exact: true, rough: true },
    // The one to keep is chosen on other drives than the exam's.
    { count: 36 }, { count: 36, rough: true },
  ];
  const marks = await together<Marks>(brains.flatMap((weights) => parts.map((part): Test => ({ weights, check: part, trail: TRAIL }))));
  const line = (r: Marks) => `${r.finished}/${r.of} ${r.time} s off ${r.off}% usual ${r.usual} worst ${r.worst} wheel ${r.busy}`;
  const of = (i: number, part: number) => marks[i * parts.length + part];
  names.forEach((name, i) => console.log(name.padEnd(10), 'plain', line(of(i, 0)), '| shoved', line(of(i, 1))));

  const slips = (i: number) => [of(i, 2), of(i, 3)].reduce((sum, r) => sum + r.off + (r.of - r.finished) * 100, 0);
  const best = students.map((_, k) => k + 1).sort((a, b) => slips(a) - slips(b))[0];
  writeFileSync('training/driver/driver.json', JSON.stringify(brains[best]) + '\n');
  console.log(`kept ${names[best]}. On every trail, 12 drives each, against the autopilot:`);
  const trips = await together<Marks>(Array.from({ length: TRAILS * 2 }, (_, k): Test => ({ weights: k % 2 ? null : brains[best], check: { from: 920_000, exact: true }, trail: k >> 1 })));
  for (let t = 0; t < TRAILS; t++) console.log(trailName(t).padEnd(16), line(trips[t * 2]), '| autopilot', line(trips[t * 2 + 1]));
}

if (!isMainThread) {
  const job = workerData as Job | Test;
  if ('way' in job) learn(job);
  else parentPort!.postMessage(check(() => (job.weights ? createStudent(job.weights) : createTeacher()), job.trail, job.check));
} else if (process.argv[2] === 'exam') await exam();
else {
  const rounds = Number(process.argv[3] ?? 8);
  console.log(`${WEIGHTS} numbers, trail ${trailName(TRAIL)}`);
  console.log('autopilot', JSON.stringify(check(createTeacher, TRAIL)));
  const done = await together<Student>([0, 1, 2].flatMap((n) => WAYS.map((way): Job => ({ way, run: n, rounds, trail: TRAIL }))));
  mkdirSync('training/models', { recursive: true });
  writeFileSync(FILE, JSON.stringify(done));
}
