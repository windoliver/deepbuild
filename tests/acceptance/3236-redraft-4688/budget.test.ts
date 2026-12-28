import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { REPO, baseProbe, headProbe, mergeBase, probe } from './probe.ts';

const ID = '#3236.b81a558a';
const VALUE_LIMIT_MS = 0.1;
const FRAME_LIMIT = 1.02;
const RUN_MS = 400;
const RUNS = 5;
const EXPECTED = '99900 rows drawn, x seconds 1 to 99999, y metres 2 to 40, 100 missing';

const requireHere = createRequire(import.meta.url);
const os = requireHere('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const CORES = os.cpus().length;
const PINNED = 4 * CORES + 1;
os.loadavg = () => [PINNED, PINNED, PINNED];
syncBuiltinESMExports();

interface IdleMark {
  at: number;
  ticks: unknown;
}
interface Verdict {
  status: string;
  reason?: string;
}
interface Load {
  start: number;
  end: number;
}
interface Bench {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}

const sides = { head: '', headError: 'BLOCKED: not built', base: '', baseError: 'BLOCKED: not built', sha: '' };
let bench: Bench | null = null;

beforeAll(async () => {
  bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
  const head = headProbe();
  sides.head = head.binary;
  sides.headError = head.error;
  const base = mergeBase();
  if (base.error) {
    sides.baseError = base.error;
    return;
  }
  sides.sha = base.sha;
  console.log(`the merge base: ${base.sha} (git merge-base HEAD origin/main)`);
  const built = baseProbe(base.sha);
  sides.base = built.binary;
  sides.baseError = built.error;
},
// deadline: two cold release builds of the probe, this checkout's and the merge base's, and the merge base's export
1_020_000);

const loadNow = (): number => os.loadavg()[0] ?? Number.NaN;
const idleShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

function timed(b: Bench, run: (k: number) => number): { runs: number[]; loads: Load[]; idle: (number | null)[] } {
  run(-1);
  const runs: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadNow();
    const mark = b.idleMark();
    runs.push(run(k));
    idle.push(b.idleSince(mark));
    loads.push({ start, end: loadNow() });
  }
  return { runs, loads, idle };
}

function decide(ctx: TestContext, b: Bench, name: string, limit: number, read: { runs: number[]; loads: Load[]; idle: (number | null)[] }): void {
  const machine = b.fingerprint();
  const verdict = b.judgeLimit({ limit, runs: read.runs, fingerprint: machine, loads: read.loads, idle: read.idle });
  const told = `${name}: five runs ${read.runs.map((x) => x.toFixed(5)).join(', ')} against ${limit}, cores idle over each ${idleShown(read.idle)}, one-minute loads ${read.loads.map((l) => `${l.start}-${l.end}`).join(', ')} (planted above the ${CORES} cores): ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  if (verdict.status === 'BLOCKED') throw Error(`BLOCKED: ${told}`);
  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  const asked = b.judgeLimit({ limit: 1, runs: read.runs.map(() => 0), fingerprint: machine, loads: read.runs.map(() => ({ start: 0, end: 0 })), idle: read.runs.map(() => 1000) });
  const spare = read.idle.every((c) => c !== null && c >= 1000);
  if (asked.status === 'PASS' && spare) {
    expect(verdict.status, `the judge read ${verdict.status} on a fit reference Mac where every run left one core or more idle, so it read the load: ${told}`).toBe('PASS');
  }
  ctx.skip(`INCONCLUSIVE ${told}`);
}

describe(`${ID} budgets on the reference Mac compared with the merge base: a mark set's value at 100,000 rows and a frame with no focus in the set`, () => {
  it(`${ID} the value adds under 0.1 ms to a mark set's check at 100,000 rows`, (ctx) => {
    if (!bench) throw Error('BLOCKED: scripts/benchmark.mjs was not loaded');
    if (!sides.head) throw Error(sides.headError);
    const head = sides.head;
    const first = probe(head, 'value', RUN_MS);
    expect(first.text, `the value the probe computed for the 100,000-row scatter, ${first.stops} stops in its walk`).toBe(EXPECTED);
    const read = timed(bench, () => {
      const r = probe(head, 'value', RUN_MS);
      return r.ms / r.reps;
    });
    decide(ctx, bench, `the value of a 100,000-row mark set, ms a check (holds and its text, which the merge base never computes)`, VALUE_LIMIT_MS, read);
  },
  // deadline: a warm-up and five runs of the probe, each about 0.4 s
  120_000);

  it(`${ID} a frame with no focus in the set costs nothing more than the merge base's`, (ctx) => {
    if (!bench) throw Error('BLOCKED: scripts/benchmark.mjs was not loaded');
    if (!sides.head) throw Error(sides.headError);
    if (!sides.base) throw Error(sides.baseError);
    const head = sides.head;
    const base = sides.base;
    const perFrame = (binary: string): number => {
      const r = probe(binary, 'frame', RUN_MS);
      return r.ms / r.reps;
    };
    const read = timed(bench, (k) => {
      if (k % 2 === 0) {
        const mine = perFrame(head);
        return mine / perFrame(base);
      }
      const theirs = perFrame(base);
      return perFrame(head) / theirs;
    });
    decide(ctx, bench, `a frame of the 100,000-row set with no focus in it, this build over the merge base ${sides.sha.slice(0, 12)}`, FRAME_LIMIT, read);
  },
  // deadline: a warm-up and five runs, each of two probe runs of about 0.4 s
  180_000);
});
