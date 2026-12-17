import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CommandRun } from '../../../packages/checks-command/src/index.ts';
import type { Verdict } from '../../../packages/verdicts/src/index.ts';
import { build, caught, endOf, ID, killAt, memoryCause, memoryEvent, none, openWorld, reasonsOf, runFixture, short, tag, tempDir, verdictOf, withReports, type Extra, type World } from './helpers.ts';

let w: World;
beforeAll(async () => { w = await openWorld(); });
afterAll(async () => { await w?.close(); });

const LIMIT_MB = 1024;
const CHECK = 'alloc';

interface Ended { run: CommandRun; pid: number; mib: number; v: Verdict }
async function endedByOs(o: { total: number; at: number; reason?: 'per-process-limit' | 'vm-pageshortage' }, extra: Extra = {}): Promise<Ended> {
  const b = build('debug');
  const reports = tempDir('reports');
  const beat = `beat-${tag()}`;
  const runner = `./crash alloc ${o.total} ${beat}`;
  return withReports(reports, async () => {
    const running = runFixture(w, b, `alloc ${o.total} ${beat}`, { memory_mb: LIMIT_MB, ...extra });
    running.catch(() => undefined);
    const killed = await killAt(join(b.dir, beat), o.at);
    if (o.reason) memoryEvent(reports, { ...killed, reason: o.reason });
    const run = await running;
    return { run, ...killed, v: verdictOf(CHECK, runner, run) };
  });
}

function limitProblems(e: Ended): string[] {
  const c = memoryCause(e.run);
  if (!c) return [`${e.run.run} carries no memory cause though the OS's memory-event report names its pid ${e.pid} at its limit: ${endOf(e.run)}`];
  const problems: string[] = [];
  if (c.pid !== e.pid) problems.push(`${e.run.run}: its memory cause names pid ${c.pid}, not ${e.pid}`);
  if (!(c.peak_mb >= LIMIT_MB)) problems.push(`${e.run.run}: its peak reads ${c.peak_mb} MiB, not at or above ${LIMIT_MB}`);
  if (c.limit_mb !== LIMIT_MB) problems.push(`${e.run.run}: the limit named is ${c.limit_mb}, not ${LIMIT_MB}`);
  if (e.v.outcome !== 'FAIL') problems.push(`${e.run.run} reads ${e.v.outcome}, not FAIL, though it passed its own limit: ${reasonsOf(e.v)}`);
  return problems;
}

function pressureProblems(e: Ended): string[] {
  const c = memoryCause(e.run);
  if (!c) return [`${e.run.run} carries no memory cause though the OS's memory-event report names its pid ${e.pid} under machine pressure: ${endOf(e.run)}`];
  const problems: string[] = [];
  if (!c.pressure) problems.push(`${e.run.run}: its memory cause names no pressure`);
  if (e.v.outcome !== 'INCONCLUSIVE') problems.push(`${e.run.run} reads ${e.v.outcome}, not INCONCLUSIVE, though it was killed under its limit`);
  if (!/pressure/i.test(reasonsOf(e.v))) problems.push(`${e.run.run}: the verdict's reasons don't name the pressure: ${reasonsOf(e.v)}`);
  return problems;
}

describe(`${ID.ac8} a process the OS ended for memory is cause memory`, () => {
  it(`${ID.ac8} the 4 GiB allocator under a 1 GiB limit reads FAIL with cause memory, its peak and the limit; under planted pressure at 200 MiB INCONCLUSIVE; a hub that reads both as exit 137 fails naming the run`, async () => {
    const limit = await endedByOs({ total: 4096, at: LIMIT_MB, reason: 'per-process-limit' });
    console.log(`PROOF ${ID.ac8} limit: killed at ${limit.mib} MiB; ${endOf(limit.run)}; cause ${short(limit.run.cause)}; verdict ${limit.v.outcome}`);
    none(limitProblems(limit), 'a run past its own declared limit is FAIL with cause memory, a peak at or above 1 GiB and the limit named');
    const pressed = await endedByOs({ total: 4096, at: 200, reason: 'vm-pageshortage' });
    console.log(`PROOF ${ID.ac8} pressure: killed at ${pressed.mib} MiB; ${endOf(pressed.run)}; cause ${short(pressed.run.cause)}; verdict ${pressed.v.outcome}: ${reasonsOf(pressed.v)}`);
    none(pressureProblems(pressed), 'a run killed under machine pressure while under its limit is INCONCLUSIVE naming the pressure');
    const exitOnly = [
      limitProblems(await endedByOs({ total: 4096, at: LIMIT_MB, reason: 'per-process-limit' }, { plant: 'memory-read-as-exit' })),
      pressureProblems(await endedByOs({ total: 4096, at: 200, reason: 'vm-pageshortage' }, { plant: 'memory-read-as-exit' })),
    ];
    console.log(`PROOF ${ID.ac8} memory-read-as-exit: ${exitOnly.flat().join('; ')}`);
    for (const problems of exitOnly) caught(problems, /^run:\S+ /, 'the planted hub that reads a memory end as exit 137 fails, naming the run');
  }, 300_000);
});

describe(`${ID.ac9} a SIGKILL that isn't the OS's for memory carries no memory cause`, () => {
  it(`${ID.ac9} the 20 MiB fixture killed by the test's SIGKILL under the 1 GiB limit carries no memory cause; a reader that calls every SIGKILL a memory kill fails`, async () => {
    const killed = await endedByOs({ total: 20, at: 20 });
    console.log(`PROOF ${ID.ac9} killed at ${killed.mib} MiB; ${endOf(killed.run)}; cause ${short(killed.run.cause)}`);
    expect(killed.run.exit?.signal === 'SIGKILL' || killed.run.exit?.code === 137, `the run ended on the test's SIGKILL: ${endOf(killed.run)}`).toBe(true);
    const memoryKill = (e: Ended): string[] => (memoryCause(e.run) ? [`${e.run.run} carries a memory cause ${short(e.run.cause)} for a SIGKILL no memory-event report names`] : []);
    none(memoryKill(killed), 'a SIGKILL from the test is no memory kill');
    const planted = await endedByOs({ total: 20, at: 20 }, { plant: 'every-sigkill-is-memory' });
    const problems = memoryKill(planted);
    console.log(`PROOF ${ID.ac9} every-sigkill-is-memory: ${problems.join('; ')}`);
    caught(problems, /carries a memory cause/, 'the planted reader that calls every SIGKILL a memory kill fails');
  }, 180_000);
});
