/**
 * Teaches a small network to drive all six trails by copying the autopilot. The student drives, the autopilot says what it
 * would have done, and half of the drives start off the trail and get shoved sideways.
 *
 *   npx rolldown training/driver/train.ts --platform node -f esm -o training/models/driver-train.mjs
 *   node training/models/driver-train.mjs learn     trains every way, about a minute
 *   node training/models/driver-train.mjs exam      tests them, and writes the best to training/driver/driver.json
 *
 * Three ways are compared, from three random starts each, all at the same time:
 *   blind   the game's six trails, without being told which one is a climb
 *   sees    the same trails, and it is told
 *   roads   it is told, and half of the drives are on roads the game has not got
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { randomFrom, TRAILS, trailName } from '../rival/practice';
import { createNodes, LAYERS, run, WEIGHTS } from './brain';
import { createStudent, createTeacher, drive, type Hands, type Start, view } from './track';

const WAYS = ['blind', 'sees', 'roads'] as const;
type Way = (typeof WAYS)[number];
interface Lesson { way: Way; run: number }
interface Student extends Lesson { weights: number[] }
/** Drives for one student, or for the autopilot. */
interface Test { student: Student | null; starts: Start[] }
interface Row { seen: Float64Array; steer: number; pedal: number }

const ROUNDS = 8;
/** Drives recorded per round: every car on every trail. */
const DRIVES = TRAILS * 3;
/** Lessons per round, each on this many remembered moments. A fixed number keeps later rounds as quick as the first. */
const LESSONS = 8000;
const BATCH = 64;
const FILE = 'training/models/driver.json';
/** New roads for each trail while practising. The tests use others. */
const PRACTICE_ROADS = 4;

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

/** The same number of drives on every trail, with every car, from starts made from `seed` on. */
const starts = (count: number, seed: number, more: Partial<Start> = {}): Start[] =>
  Array.from({ length: TRAILS * count }, (_, i) => ({ trail: i % TRAILS, car: Math.floor(i / TRAILS) % 3, seed: seed + i, ...more }));

function check(hands: () => Hands, list: Start[]) {
  const results = list.map((start) => drive(start, hands()));
  const home = results.filter((r) => r.finished);
  const mean = (value: (r: (typeof results)[0]) => number, of = results) => of.reduce((s, r) => s + value(r), 0) / (of.length || 1);
  return { finished: home.length, of: list.length, time: mean((r) => r.time, home), off: mean((r) => r.off) * 100, worst: Math.max(...results.map((r) => r.worst)) };
}
type Marks = ReturnType<typeof check>;
const show = (r: Marks) => `${r.finished}/${r.of} ${r.time.toFixed(1)} s off ${r.off.toFixed(1)}% worst ${r.worst.toFixed(1)}`;

function learn({ way, run: number }: Lesson): Student {
  const random = randomFrom(100 + number);
  const weights = Float64Array.from({ length: WEIGHTS }, () => (random() * 2 - 1) * 0.3);
  const improve = createLearner(weights);
  const teacher = createTeacher();
  const blind = way === 'blind';
  const rows: Row[] = [];
  const batch: Row[] = new Array(BATCH);
  const started = performance.now();

  for (let round = 0; round < ROUNDS; round++) {
    // The autopilot drives first, then the student. Either way, the autopilot's answer is what gets remembered.
    const hands = round === 0 ? createTeacher() : createStudent(weights.slice(), blind);
    for (let i = 0; i < DRIVES; i++) {
      const trail = i % TRAILS;
      const lap = Math.floor(i / TRAILS);
      const road = way === 'roads' && (i + lap + round) % 2 ? 1000 + (round * 3 + lap) % PRACTICE_ROADS : undefined;
      drive({ trail, road, car: (lap + round) % 3, seed: number * 10_000 + round * 100 + i, rough: (round * 3 + lap) % 2 === 1 }, hands, (car, terrain) => {
        const { steer, pedal } = teacher(car, terrain);
        rows.push({ seen: Float64Array.from(view(car, terrain, blind)), steer, pedal });
      });
    }
    for (let n = 0; n < LESSONS; n++) {
      for (let k = 0; k < BATCH; k++) batch[k] = rows[Math.floor(random() * rows.length)];
      improve(batch, 0, 0.002 * (1 - 0.95 * (round * LESSONS + n) / (ROUNDS * LESSONS)));
    }
    if (round % 3 === 1) parentPort!.postMessage(`${way} ${number} round ${round + 1}, ${rows.length} moments: ${show(check(() => createStudent(weights, blind), starts(1, 500_000)))}, ${((performance.now() - started) / 1000).toFixed(0)} s`);
  }
  return { way, run: number, weights: [...weights].map((w) => +w.toFixed(4)) };
}

/** Hands every job to its own processor, or to the next one that is free. */
async function together<T>(jobs: (Lesson | Test)[]): Promise<T[]> {
  const results: T[] = [];
  let next = 0;
  const lane = async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await new Promise<T>((resolve, fail) => {
        new Worker(new URL(import.meta.url), { workerData: jobs[i] }).on('error', fail).on('message', (m: T | string) => (typeof m === 'string' ? console.log(m) : resolve(m)));
      });
    }
  };
  await Promise.all(Array.from({ length: Math.max(availableParallelism() - 4, 2) }, lane));
  return results;
}

async function exam(): Promise<void> {
  const students: Student[] = JSON.parse(readFileSync(FILE, 'utf8'));
  const drivers = [null, ...students];
  const roads = (list: Start[], first: number) => list.map((s, i) => ({ ...s, road: first + Math.floor(i / TRAILS) }));
  const parts = {
    // Starts and roads used for nothing else, on the game's exact ground.
    plain: starts(6, 900_000, { exact: true }),
    shoved: starts(6, 910_000, { exact: true, rough: true }),
    'new roads': roads(starts(6, 920_000, { exact: true }), 9000),
    // The one to keep is chosen on other drives than those.
    choose: [...starts(3, 510_000), ...starts(3, 520_000, { rough: true }), ...roads(starts(3, 530_000, { exact: true }), 8000)],
  };
  const names = Object.keys(parts) as (keyof typeof parts)[];
  // One job per driver, test and trail, so no processor waits long for another.
  const jobs = drivers.flatMap((student, d) => names.flatMap((name) => Array.from({ length: TRAILS }, (_, trail) => ({ d, name, trail, student, starts: parts[name].filter((s) => s.trail === trail) }))));
  const marks = await together<Marks>(jobs.map(({ student, starts }) => ({ student, starts })));
  const of = (d: number, name: string, trail?: number): Marks => {
    const list = marks.filter((_, i) => jobs[i].d === d && jobs[i].name === name && (trail === undefined || jobs[i].trail === trail));
    const sum = (value: (m: Marks) => number) => list.reduce((s, m) => s + value(m), 0);
    return { finished: sum((m) => m.finished), of: sum((m) => m.of), time: sum((m) => m.time) / list.length, off: sum((m) => m.off) / list.length, worst: Math.max(...list.map((m) => m.worst)) };
  };
  /** Seconds slower or faster than the autopilot, trail by trail. One average would let too fast here hide too slow there. */
  const apart = (d: number, name: string) => Array.from({ length: TRAILS }, (_, t) => Math.abs(of(d, name, t).time - of(0, name, t).time)).reduce((a, b) => a + b) / TRAILS;
  const slips = (d: number) => { const r = of(d, 'choose'); return apart(d, 'choose') + r.off + (r.of - r.finished) * 10; };
  drivers.forEach((s, d) => console.log((s ? `${s.way} ${s.run}` : 'autopilot').padEnd(10), names.slice(0, 3).map((name) => `${name}: ${show(of(d, name))} apart ${apart(d, name).toFixed(1)}`).join(' | '), `| choose ${slips(d).toFixed(2)}`));

  const best = students.map((_, k) => k + 1).sort((a, b) => slips(a) - slips(b))[0];
  writeFileSync('training/driver/driver.json', JSON.stringify(drivers[best]!.weights) + '\n');
  console.log(`kept ${drivers[best]!.way} ${drivers[best]!.run}`);
  for (const name of names.slice(0, 3)) for (let t = 0; t < TRAILS; t++) console.log(name.padEnd(10), trailName(t).padEnd(16), show(of(best, name, t)).padEnd(42), '| autopilot', show(of(0, name, t)));
}

if (!isMainThread) {
  const job = workerData as Lesson | Test;
  parentPort!.postMessage('way' in job ? learn(job) : check(() => (job.student ? createStudent(job.student.weights, job.student.way === 'blind') : createTeacher()), job.starts));
} else if (process.argv[2] === 'exam') await exam();
else {
  console.log(`${WEIGHTS} numbers`);
  const done = await together<Student>([0, 1, 2].flatMap((run) => WAYS.map((way): Lesson => ({ way, run }))));
  mkdirSync('training/models', { recursive: true });
  writeFileSync(FILE, JSON.stringify(done));
}
