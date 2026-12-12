import { rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { EXPORT_LIMIT_S, ID, benchmark, buildRelease, exportWalkthrough, scratchDir, unfit } from './helpers.ts';

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const realLoadavg = os.loadavg;
const PLANTED_LOAD = os.cpus().length * 4 + 4;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const RUNS = 5;

interface Run { wallS: number; load: { start: number; end: number }; realLoad: { start: number; end: number }; idle: number | null }

let why: string | null = null;
let scratch = '';
let built: { bin: string } | { error: string } = { error: 'not built' };

beforeAll(async () => {
  const b = await benchmark();
  why = unfit(b.fingerprint(), b.references);
  if (why) return;
  scratch = scratchDir('timing');
  built = await buildRelease(scratch);
},
// deadline: the release build of deep-show under the throttle's build grant, warm from earlier runs, waiting at most 15 minutes for the grant
1_500_000);

afterAll(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe(`${ID} the 24-state walkthrough exports at 1080p30 in under 4 minutes on a reference Mac`, () => {
  it(`${ID} five exports of the 24-state walkthrough at 1080p30 after a warm-up each take under 4 minutes, judged on each run's idle cores`, async (ctx: TestContext) => {
    if (why) return ctx.skip(`INCONCLUSIVE: off a reference Mac fit to time (${why}); the budget counts only on one`);
    if ('error' in built) throw Error(`BLOCKED: ${built.error}`);
    const b = await benchmark();
    const bin = built.bin;
    exportWalkthrough(bin, scratch);
    const runs: Run[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = os.loadavg()[0] ?? NaN;
      const realStart = realLoadavg()[0] ?? NaN;
      const mark = b.idleMark();
      const page = exportWalkthrough(bin, scratch);
      const idle = b.idleSince(mark);
      runs.push({ wallS: page.wallS, load: { start, end: os.loadavg()[0] ?? NaN }, realLoad: { start: realStart, end: realLoadavg()[0] ?? NaN }, idle });
      rmSync(page.out, { recursive: true, force: true });
    }
    const machine = b.fingerprint();
    const idle = runs.map((r) => r.idle);
    const verdict = b.judgeLimit({ limit: EXPORT_LIMIT_S, runs: runs.map((r) => r.wallS), fingerprint: machine, loads: runs.map((r) => r.load), idle });
    const told = [
      `${ID} on ${String(machine.model)} macOS ${String(machine.macosBuild)}, the walkthrough's export against ${EXPORT_LIMIT_S} s:`,
      ...runs.map((r, k) => `run ${k + 1}: ${r.wallS.toFixed(1)} s, ${r.idle === null ? 'idle cores unread' : `${r.idle} thousandths of a core idle`}, real one-minute load ${r.realLoad.start.toFixed(1)} to ${r.realLoad.end.toFixed(1)} (planted ${PLANTED_LOAD})`),
      `${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`,
    ].join('\n');
    console.log(told);
    expect(verdict.status, told).not.toBe('FAIL');
    expect(verdict.status, told).not.toBe('BLOCKED');
    if (verdict.status !== 'PASS') {
      const settled = unfit(machine, b.references) === null && idle.every((c) => c !== null && c >= 1000);
      expect(verdict.status, `on a fit reference Mac with every run leaving a core or more idle, INCONCLUSIVE is no pass: the judge read something other than the runs and their idle cores\n${told}`).toBe(settled ? 'PASS' : verdict.status);
      return ctx.skip(`INCONCLUSIVE ${told}`);
    }
    expect(verdict.status, told).toBe('PASS');
  },
  // deadline: a warm-up and five exports of the walkthrough, each budgeted at 4 minutes, fitting the lane's 20-minute cap only when the budget holds with room
  1_200_000);
});
