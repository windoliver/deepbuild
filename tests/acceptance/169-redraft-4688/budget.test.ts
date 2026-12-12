import { rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { expect, test } from 'vitest';
import {
  HOUR_MS, LIMIT_MS, MOST_BYTES, MOST_PLAYER_BYTES, benchmark, build, exportOnce, reading, shapeProblem, unfit, type Run,
} from './helpers.ts';

const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const CORES = kernel.cpus().length;
const PLANTED_LOAD = 2 * CORES + 0.5;
kernel.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

test('#169.e6c2fc38 budgets: the 24-state walkthrough, 3 s states and about 120 edges of 1 s, exports at 1080p30 in under 4 minutes and under 250 MB, and the player is under 100 KB, on a fit reference Mac', async (ctx) => {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: ${process.platform} is not macOS, so this is no reference Mac`);
  const b = await benchmark();
  const before = unfit(b.fingerprint(), b.references);
  if (before.length) ctx.skip(`INCONCLUSIVE: off a fit reference Mac before the runs: ${before.join('; ')}`);
  console.log(`the one-minute load is planted at ${PLANTED_LOAD} on ${CORES} cores; the cores' ticks are the machine's`);

  const { bin, dir } = build();
  try {
    const warm = exportOnce(bin, b, kernel.loadavg);
    console.log(reading('warm-up', warm));
    if (!warm.finished && !warm.timedOut) expect.fail(`FAIL: the walkthrough's warm-up export failed: ${warm.error}`);
    const shape = shapeProblem(warm);
    if (shape) throw Error(`BLOCKED: the export isn't the walkthrough the criterion times: ${shape}`);

    const runs: Run[] = [];
    for (let k = 1; k <= 5; k++) {
      const run = exportOnce(bin, b, kernel.loadavg);
      console.log(reading(`run ${k}`, run));
      runs.push(run);
    }
    for (const [k, run] of runs.entries()) {
      if (!run.finished && !run.timedOut) expect.fail(`FAIL: run ${k + 1}'s export failed: ${run.error}`);
      const problem = shapeProblem(run);
      if (problem) throw Error(`BLOCKED: run ${k + 1} isn't the walkthrough the criterion times: ${problem}`);
    }
    for (const [k, run] of runs.entries()) {
      if (!run.finished) continue;
      expect(run.bytes, `FAIL: run ${k + 1} wrote ${run.bytes} bytes, not under ${MOST_BYTES}`).toBeLessThan(MOST_BYTES);
      expect(run.playerBytes, `FAIL: run ${k + 1}'s player is ${run.playerBytes} bytes, not under ${MOST_PLAYER_BYTES}`).toBeLessThan(MOST_PLAYER_BYTES);
      expect(run.playerBytes, `FAIL: run ${k + 1}'s page holds no player`).toBeGreaterThan(0);
    }

    const machine = b.fingerprint();
    const after = unfit(machine, b.references);
    if (after.length) ctx.skip(`INCONCLUSIVE: off a fit reference Mac after the runs: ${after.join('; ')}`);
    const idle = runs.map((run) => run.idle);
    const busy = idle.flatMap((cores, k) => (cores === null || cores < 1000 ? [`run ${k + 1}: ${cores === null ? 'the cores were not read' : `${cores} thousandths of a core idle`}`] : []));
    if (busy.length) ctx.skip(`INCONCLUSIVE: under one core idle over a run, so it counts neither way: ${busy.join('; ')}`);

    const judged = b.judgeLimit({ limit: LIMIT_MS, runs: runs.map((run) => run.ms), fingerprint: machine, loads: runs.map((run) => run.load), idle });
    console.log(`judgeLimit: ${JSON.stringify(judged)}`);
    if (judged.status === 'BLOCKED') throw Error(`BLOCKED: ${judged.reason ?? JSON.stringify(judged)}`);
    expect(judged.status, `FAIL: on a fit reference Mac with a core or more idle over every run, the walkthrough's export reads ${judged.status} against ${LIMIT_MS} ms: ${judged.reason ?? ''}; runs ${JSON.stringify(judged.runs)}`).toBe('PASS');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
},
// deadline: a cold release build (up to two hours) and six exports of up to thirty minutes each fit in six hours
6 * HOUR_MS);
