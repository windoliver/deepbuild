import { afterAll, beforeAll, expect, it, type TestContext } from 'vitest';
import {
  BUILD_MS, CORES, PLANTED_LOAD, benchmark, buildShow, fitness, oneMinuteLoad, readRows, removeDir, requirements, runShow, scenarioOf, tempDir,
  trianglesOf, type Benchmark, type Built, type Load, type Timed, type Verdict,
} from './helpers.ts';

const RUNS = 5;
const REPEATS = 5;
const READING_MS = 50;
const SECTION_MS = 10;
const TEST_MS = 420_000;

let binDir = '';
let built: Built = { bin: '', error: 'not built' };
let machine: Verdict = { status: 'INCONCLUSIVE', reason: 'not asked' };

beforeAll(async () => {
  const { fingerprint } = await benchmark();
  machine = await fitness(fingerprint());
  if (machine.status !== 'PASS') return;
  binDir = tempDir('deep-1700-redraft-bin-');
  built = buildShow(binDir);
},
// deadline: the release build's own bound plus a minute, inside the lane's 20-minute cap
BUILD_MS + 60_000);

afterAll(() => removeDir(binDir));

interface Run { value: number; idle: number | null; load: Load }

function oneRun(bin: string, pick: (timed: Timed[]) => number, geometry: boolean, bench: Benchmark): Run {
  const evidence = tempDir('deep-1700-redraft-');
  try {
    const reqs = requirements(REPEATS);
    const start = oneMinuteLoad();
    const mark = bench.idleMark();
    const answer = runShow(bin, scenarioOf(evidence, reqs, geometry));
    const idle = bench.idleSince(mark);
    const end = oneMinuteLoad();
    expect(answer.failures, 'deep-show run answers the scenario').toEqual([]);
    const { timed, failures } = readRows(answer.replies, reqs);
    if (geometry) failures.push(...trianglesOf(answer.replies[2]));
    expect(failures, 'every geometry.shape row of the torus is read, compared and timed').toEqual([]);
    return { value: pick(timed), idle, load: { start, end } };
  } finally {
    removeDir(evidence);
  }
}

const cores = (idle: number | null): string => (idle === null ? 'unread' : (idle / 1000).toFixed(2));

async function budget(ctx: TestContext, what: string, limit: number, pick: (timed: Timed[]) => number): Promise<void> {
  if (machine.status !== 'PASS') ctx.skip(`INCONCLUSIVE: ${what} not timed: this machine can't judge a timing: ${String(machine.reason)}`);
  expect(built.error, 'deep-show builds in release').toBe('');
  const bench = await benchmark();
  oneRun(built.bin, pick, true, bench);
  const runs: Run[] = [];
  for (let k = 0; k < RUNS; k++) runs.push(oneRun(built.bin, pick, false, bench));
  const fp = bench.fingerprint();
  const fit = await fitness(fp);
  const idle = runs.map((r) => r.idle);
  const loads = runs.map((r) => r.load);
  const values = runs.map((r) => r.value);
  const verdict = bench.judgeLimit({ limit, runs: values, fingerprint: fp, loads, idle });
  const told = `${what}: five runs ${values.map((v) => v.toFixed(3)).join(', ')} ms against ${limit} ms, cores idle over each run ${idle.map(cores).join(', ')} of ${CORES}, one-minute load planted at ${PLANTED_LOAD}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, told).not.toBe('FAIL');
  if (verdict.status === 'PASS') return;
  if (fit.status === 'PASS' && idle.every((n) => n !== null && n >= 1000)) {
    expect(verdict.reason ?? '', `the judge read the planted load, not the idle cores, on a fit reference Mac with a core or more idle over every run: ${told}`).not.toMatch(/off the reference Macs/);
  }
  ctx.skip(`INCONCLUSIVE ${told}`);
}

const worst = (timed: Timed[]): number => Math.max(...timed.map((t) => t.ms));

it('#1700.b24f5071 every reading on a closed 100,000-triangle part takes under 50 ms on the reference Mac: the slowest timing.check_ms of 40 one-reading checks per run, five release runs after a warm-up', async (ctx) => {
  await budget(ctx, 'every reading on the 100,000-triangle torus, its slowest check', READING_MS, worst);
},
// deadline: a warm-up and five deep-show runs, each bounded on its own, inside the lane's 20-minute cap
TEST_MS);

it('#1700.b24f5071 one section of a closed 100,000-triangle part takes under 10 ms on the reference Mac: the slowest timing.check_ms of 5 section-only checks per run, five release runs after a warm-up', async (ctx) => {
  await budget(ctx, 'one section of the 100,000-triangle torus, its slowest check', SECTION_MS, (timed) => worst(timed.filter((t) => t.name === 'section')));
},
// deadline: a warm-up and five deep-show runs, each bounded on its own, inside the lane's 20-minute cap
TEST_MS);
