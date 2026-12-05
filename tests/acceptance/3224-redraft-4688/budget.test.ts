import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  BENCHMARK, DOOR, ITEMS, board, checkMs, claims, presented, releaseBin, revisions, run, show, sinceHash, unfitness, verdict,
  type Benchmark, type Load,
} from './helpers.ts';

const ID = '#3224.0a5393b3';
const LIMIT_MS = 50;
const CHECKS = 20;
const RUNS = 5;
const CORES = cpus().length;
const PLANTED_LOAD = 4 * CORES + 4;

const mutableOs = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
mutableOs.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const dir = mkdtempSync(join(tmpdir(), 'deep-3224-redraft-bin-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const cores = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

describe(`${ID} document.changes on a 10,000-item document, in release deep-show, judged by judgeLimit on each run's idle cores`, () => {
  it(`${ID} the check on a 10,000-item document takes under 50 ms: timing.check_ms of a revision changing only the door, a mean over 20 verdicts a run, five runs after a warm-up`, async (ctx) => {
    expect(mutableOs.loadavg()[0], `the one-minute load this process reads is planted above the ${CORES} cores`).toBe(PLANTED_LOAD);
    const bench = (await import(BENCHMARK)) as Benchmark;
    const before = unfitness(bench.fingerprint(), bench.references);
    if (before.length) {
      console.log(`${ID} INCONCLUSIVE: not timed, this machine is not a fit reference Mac: ${before.join('; ')}`);
      ctx.skip(`INCONCLUSIVE: not timed, this machine is not a fit reference Mac: ${before.join('; ')}`);
    }

    const bin = releaseBin(dir);
    const listed = run(bin, {}, [show(board(6)), revisions()]);
    presented(listed[0], `the ${ITEMS}-item board`);
    const claimed = claims(sinceHash(listed[1]));
    const calls = [show(board(6)), show(board(4)), ...Array.from({ length: CHECKS }, verdict)];
    const once = (): number => {
      const replies = run(bin, claimed, calls);
      presented(replies[0], `the ${ITEMS}-item board`);
      presented(replies[1], `the revision that changes only ${DOOR}`);
      const times = replies.slice(2).map(checkMs);
      return times.reduce((sum, ms) => sum + ms, 0) / times.length;
    };
    once();

    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      const start = mutableOs.loadavg()[0]!;
      const mark = bench.idleMark();
      runs.push(once());
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: mutableOs.loadavg()[0]! });
    }

    const machine = bench.fingerprint();
    const v = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const told = `document.changes on ${ITEMS} items, mean timing.check_ms of ${CHECKS} verdicts a run: ${runs.map((ms) => ms.toFixed(3)).join(', ')} against ${LIMIT_MS} ms; cores idle over each run ${cores(idle)}; planted one-minute load ${PLANTED_LOAD} on ${CORES} cores; ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(`${ID} ${told}`);
    expect(v.status, `FAIL ${told}`).not.toBe('FAIL');
    expect(v.status, `BLOCKED ${told}`).not.toBe('BLOCKED');
    if (v.status === 'PASS') return;
    const after = unfitness(machine, bench.references);
    const counted = after.length === 0 && idle.every((c) => c !== null && c >= 1000);
    expect(counted ? v.status : 'PASS', `on a fit reference Mac with a core or more idle over every run, judgeLimit must decide: an INCONCLUSIVE here read the planted load: ${told}`).toBe('PASS');
    ctx.skip(`INCONCLUSIVE ${told}`);
  },
  // deadline: a cold release build of deep-show plus seven runs of the 10,000-item scenario
  1_500_000);
});
