/**
 * Teaches a small network to drive in races by copying the autopilot. The student drives, the autopilot says what it would
 * have done, and some of the drives get shoved sideways.
 *
 *   npx rolldown training/driver/train.ts --platform node -f esm -o training/models/driver-train.mjs
 *   node training/models/driver-train.mjs learn     trains every way, about a minute
 *   node training/models/driver-train.mjs exam      tests them, and writes the best to src/race/driver.json
 *
 * Two ways are compared, from three random starts each, all at the same time:
 *   fresh   starts knowing nothing
 *   tuned   starts from the driver that learned to drive alone (alone.json)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { raceConfig } from '../../src/config/race';
import rivals from '../../src/race/rival.json';
import { allowed } from '../../src/race/RivalBrain';
import { drivers as plans, randomFrom, trained, TRAILS, trailName } from '../rival/practice';
import alone from './alone.json';
import { createNodes, LAYERS, look, run, WEIGHTS } from '../../src/race/DriverBrain';
import { createStudent, createTeacher, type Drive, drive, type Driven, type Entry, type Hands, race, type Raced, type Watch } from './track';

const WAYS = ['fresh', 'tuned'] as const;
type Way = (typeof WAYS)[number];
interface Lesson { way: Way; run: number }
interface Student extends Lesson { weights: number[] }
/** Drives for one student, or for the autopilot, or races between them. */
interface Test { weights: number[] | null; drives?: Drive[]; duels?: { trail: number; road?: number; seeds: number[] }; drill?: { kind: Drill; trail: number; seeds: number[] } }
/** pass: get by a steady car after falling behind it. block: stay ahead of a car that keeps trying to get by. */
type Drill = 'pass' | 'block';
interface Row { seen: Float64Array; steer: number; pedal: number }

const ROUNDS = 8;
/** Lessons per round, each on this many remembered moments. A fixed number keeps later rounds as quick as the first. */
const LESSONS = 8000;
const BATCH = 64;
const FILE = 'training/models/driver.json';
const { lane: LANE, speeds, duelPace, duelLuck } = raceConfig;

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

/** The step 2 driver, with the new orders added but ignored to begin with. */
function grown(): Float64Array {
  const weights = new Float64Array(WEIGHTS);
  const extra = LAYERS[0] - 13;
  let at = 0;
  for (let j = 0; j < LAYERS[1]; j++) {
    for (let i = 0; i < 14; i++) weights[j * (LAYERS[0] + 1) + i] = alone[at++];
  }
  for (; at < alone.length; at++) weights[at + LAYERS[1] * extra] = alone[at];
  return weights;
}

function learn({ way, run: number }: Lesson): Student {
  const random = randomFrom(100 + number);
  const weights = way === 'tuned' ? grown() : Float64Array.from({ length: WEIGHTS }, () => (random() * 2 - 1) * 0.3);
  const improve = createLearner(weights);
  const teacher = createTeacher();
  const rows: Row[] = [];
  const batch: Row[] = new Array(BATCH);
  const started = performance.now();
  // Whoever is driving, the autopilot's answer is what gets remembered.
  const watch: Watch = (car, terrain, orders) => {
    const { steer, pedal } = teacher(car, terrain, orders);
    rows.push({ seen: Float64Array.from(look(car, terrain, orders)), steer, pedal });
  };
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)];
  /** Mostly racing speeds, sometimes any speed a person might ask for. */
  const speed = () => { const r = random(); return r < 0.3 ? speeds.fast : r < 0.6 ? speeds.fastest : r < 0.8 ? duelPace : 4 + random() * 22; };
  const from = () => Math.floor(random() * 900);
  const plan = (): Entry['tactics'] => {
    const moves = pick([trained(rivals.hard), trained(rivals.easy), plans.random, plans.eager, plans.saver]);
    return (rules, i, terrain, luck) => {
      if (random() < 0.03) rules.racers[i].pilot.cruise = speed();
      return moves(rules, i, terrain, luck);
    };
  };

  for (let round = 0; round < ROUNDS; round++) {
    // The autopilot drives first, then the student.
    const hands = round === 0 && way === 'fresh' ? null : createStudent(weights.slice());
    for (let i = 0; i < TRAILS * 2; i++) {
      const seed = number * 10_000 + round * 100 + i;
      const at = { trail: i % TRAILS, seed, limit: 60, rough: i % 4 === round % 4 };
      race({ ...at, from: from(), cars: [pick([0, 1, 2]), pick([0, 1, 2])], paces: [speed(), speed()] }, [{ tactics: plan(), hands }, { tactics: plan(), hands }], watch);
      if (i % 2) drive({ ...at, from: from(), car: pick([0, 1, 2]), cruise: speed(), lane: (random() * 2 - 1) * LANE, boost: random() < 0.5 }, hands ?? createTeacher(), watch);
    }
    for (let n = 0; n < LESSONS; n++) {
      for (let k = 0; k < BATCH; k++) batch[k] = rows[Math.floor(random() * rows.length)];
      improve(batch, 0, 0.002 * (1 - 0.95 * (round * LESSONS + n) / (ROUNDS * LESSONS)));
    }
    if (round === 0 || round % 3 === 1) {
      const list = orders(500_000, [LANE, -LANE], [22]);
      const [mine, his] = [createStudent(weights), createTeacher()].map((h) => list.map((d) => drive(d, h)));
      parentPort!.postMessage(`${way} ${number} round ${round + 1}, ${rows.length} moments: ${show(compare(mine, his))}, ${((performance.now() - started) / 1000).toFixed(0)} s`);
    }
  }
  return { way, run: number, weights: [...weights].map((w) => +w.toFixed(4)) };
}

/** Every lane at every speed on every trail, taking turns with the cars. Boosts come with the highest speed. */
const orders = (seed: number, lanes: number[], paces: number[], more: Partial<Drive> = {}): Drive[] =>
  Array.from({ length: TRAILS }, (_, trail) => paces.flatMap((cruise, p) => lanes.map((lane, l): Drive => ({
    trail, cruise, lane, car: (trail + p + l) % 3, boost: cruise === speeds.fastest, seed: seed + trail * 100 + p * 10 + l, ...more,
  })))).flat();

/** How a driver did, next to the autopilot on exactly the same drives. */
function compare(mine: Driven[], his: Driven[]) {
  const mean = (value: (r: Driven, i: number) => number) => mine.reduce((s, r, i) => s + value(r, i), 0) / mine.length;
  return {
    finished: mine.filter((r) => r.finished).length, of: mine.length, off: mean((r) => r.off) * 100, stray: mean((r) => r.stray),
    /** Percent slower or faster, whichever way. */
    apart: mean((r, i) => (r.finished && his[i].finished ? Math.abs(r.time / his[i].time - 1) : 0)) * 100,
  };
}
const show = (r: ReturnType<typeof compare>) => `${r.finished}/${r.of} time apart ${r.apart.toFixed(2)}% stray ${r.stray.toFixed(2)} m off ${r.off.toFixed(1)}%`;

/** Races between this driver and the autopilot, with the same tactics and speeds. The driver under test comes first in the results. */
function duel(hands: Hands, { trail, road, seeds }: NonNullable<Test['duels']>): Raced[] {
  const tactics = trained(rivals.hard);
  return seeds.map((seed) => {
    // The luck and the cars stay with the lane, and every pair of races swaps the drivers.
    const pair = seed >> 1;
    const random = randomFrom(pair);
    const luck = () => (random() * 2 - 1) * duelLuck;
    const start = { trail, road, seed: pair, cars: [pair % 3, (pair + 1) % 3] as [number, number], paces: [duelPace + luck(), duelPace + luck()] as [number, number] };
    if (seed % 2 === 0) return race(start, [{ tactics, hands }, { tactics, hands: null }]);
    const r = race(start, [{ tactics, hands: null }, { tactics, hands }]);
    const turn = ([a, b]: [number, number]): [number, number] => [b, a];
    return { won: r.won === null ? null : !r.won, time: r.time, tries: turn(r.tries), passes: turn(r.passes), off: turn(r.off), stray: turn(r.stray) };
  });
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

/** One racing move at a time, against the autopilot. */
function drill(hands: Hands, { kind, trail, seeds }: NonNullable<Test['drill']>): Raced[] {
  const ahead: Entry['tactics'] = (rules, i) => (kind === 'block' && allowed(rules, rules.racers[i]).block && rules.racers[i].car.position.z - rules.racers[1 - i].car.position.z > 3 ? 'block' : 'wait');
  const behind: Entry['tactics'] = (rules, i) => {
    const gap = rules.racers[i].car.position.z - rules.racers[1 - i].car.position.z;
    // Wait until the slower start has opened a gap.
    return rules.clock > 12 && gap < -8 && allowed(rules, rules.racers[i]).overtake ? 'overtake' : 'wait';
  };
  return seeds.map((seed) => {
    const random = randomFrom(seed);
    const [slow, quick] = [21 + random(), 23 + random()];
    return race({ trail, seed, cars: [seed % 3, (seed + 1) % 3], paces: kind === 'pass' ? [slow, quick] : [quick, slow], from: Math.floor(random() * 500) }, kind === 'pass' ? [{ hands, tactics: behind }, { hands: null, tactics: ahead }] : [{ hands, tactics: ahead }, { hands: null, tactics: behind }]);
  });
}

async function exam(): Promise<void> {
  const students: Student[] = JSON.parse(readFileSync(FILE, 'utf8'));
  const drivers = [null, ...students];
  const roads = (list: Drive[], first: number) => list.map((d) => ({ ...d, road: first + d.seed % 100 }));
  const parts = {
    // Starts and roads used for nothing else, on the game's exact ground.
    orders: orders(900_000, [-LANE, 0, LANE], [10, 18, 26], { exact: true }),
    'new roads': roads(orders(910_000, [-LANE, LANE], [18, 26], { exact: true }), 9000),
    shoved: orders(920_000, [-LANE, 0, LANE], [18, 26], { exact: true, rough: true }),
    // The one to keep is chosen on other drives than those.
    choose: [...orders(510_000, [-1.4, 0.4, 1.4], [14, 23]), ...orders(520_000, [-1.4, 1.4], [23], { rough: true }), ...roads(orders(530_000, [-1.4, 1.4], [23]), 8000)],
  };
  const names = Object.keys(parts) as (keyof typeof parts)[];
  // One job per driver, test and trail, so no processor waits long for another.
  const jobs = drivers.flatMap((s, d) => names.flatMap((name) => Array.from({ length: TRAILS }, (_, trail) => ({ d, name, weights: s?.weights ?? null, drives: parts[name].filter((r) => r.trail === trail) }))));
  const driven = await together<Driven[]>(jobs.map(({ weights, drives }): Test => ({ weights, drives })));
  const of = (d: number, name: string) => driven.filter((_, i) => jobs[i].d === d && jobs[i].name === name).flat();
  const marks = (d: number, name: string) => compare(of(d, name), of(0, name));
  const slips = (d: number) => { const r = marks(d, 'choose'); return r.apart + r.off + r.stray * 5 + (r.of - r.finished) * 5; };
  drivers.forEach((s, d) => console.log((s ? `${s.way} ${s.run}` : 'autopilot').padEnd(10), names.slice(0, 3).map((name) => `${name}: ${show(marks(d, name))}`).join(' | '), `| choose ${slips(d).toFixed(2)}`));

  const best = students.map((_, k) => k + 1).sort((a, b) => slips(a) - slips(b))[0];
  const weights = drivers[best]!.weights;
  writeFileSync('src/race/driver.json', JSON.stringify(weights) + '\n');
  console.log(`kept ${drivers[best]!.way} ${drivers[best]!.run}. Against the game's autopilot, races with the same tactics, overtakes that came off, and overtakes held back:`);
  const seeds = (from: number, count: number) => Array.from({ length: count }, (_, n) => from + n);
  // The autopilot takes the same tests, deciding 20 times a second like the student. It should win half.
  const racers = ['AI driver', 'autopilot'];
  const PARTS = 4, EACH = 16;
  const tests = racers.flatMap((name, who) => [
    ...[undefined, 9500].flatMap((road) => Array.from({ length: TRAILS * PARTS }, (_, k) => ({ name, what: road ? 'races, new roads' : 'races', trail: k % TRAILS, test: { duels: { trail: k % TRAILS, road, seeds: seeds(700_000 + (road ?? 0) + k * EACH, EACH) } } }))),
    ...(['pass', 'block'] as const).flatMap((kind) => Array.from({ length: TRAILS }, (_, trail) => ({ name, what: kind, trail, test: { drill: { kind, trail, seeds: seeds(740_000 + trail * 100, 30) } } }))),
  ].map((t) => ({ ...t, weights: who ? null : weights })));
  const raced = await together<Raced[]>(tests.map(({ test, weights }): Test => ({ weights, ...test })));
  for (const name of racers) for (const what of ['races', 'races, new roads', 'pass', 'block']) {
    const find = (trail?: number) => raced.filter((_, i) => tests[i].name === name && tests[i].what === what && (trail === undefined || tests[i].trail === trail)).flat();
    const sum = (list: Raced[], value: (r: Raced) => number) => list.reduce((s, r) => s + value(r), 0);
    const mark = (list: Raced[]) => {
      if (what === 'pass') return `${sum(list, (r) => r.passes[0])}/${sum(list, (r) => r.tries[0])}`;
      if (what === 'block') return `${sum(list, (r) => r.tries[1] - r.passes[1])}/${sum(list, (r) => r.tries[1])}`;
      return `${sum(list, (r) => +(r.won === true))}/${list.length}${list.some((r) => r.won === null) ? '!' : ''}`;
    };
    console.log(name.padEnd(10), what.padEnd(17), mark(find()).padEnd(9), Array.from({ length: TRAILS }, (_, t) => `${trailName(t)} ${mark(find(t))}`).join(', '));
  }
}

if (!isMainThread) {
  const job = workerData as Lesson | Test;
  if ('way' in job) parentPort!.postMessage(learn(job));
  else {
    const hands = job.weights ? createStudent(job.weights) : createTeacher();
    parentPort!.postMessage(job.duels ? duel(hands, job.duels) : job.drill ? drill(hands, job.drill) : job.drives!.map((d) => drive(d, hands)));
  }
} else if (process.argv[2] === 'exam') await exam();
else {
  console.log(`${WEIGHTS} numbers`);
  const done = await together<Student>([0, 1, 2].flatMap((run) => WAYS.map((way): Lesson => ({ way, run }))));
  mkdirSync('training/models', { recursive: true });
  writeFileSync(FILE, JSON.stringify(done));
}
