import { createRequire, syncBuiltinESMExports } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  ID, TEST_MS, bench, brief, checkMs, digestOf, film, none, resultProblems, rowOf, run, scenarioOf, shapeProblems, unfit, useFolders, useRelease,
  type JsonObject, type Load,
} from './helpers.ts';

const os = createRequire(import.meta.url)('node:os') as typeof import('node:os');
const PLANTED_LOAD = os.cpus().length + 8;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const release = useRelease();
const folder = useFolders();
const LIMIT_MS = 50;
const RUNS = 5;

interface Reading { ms: number; idle: number | null; load: Load; digest: string; failures: string[] }

describe(`${ID} film.layout at 60 cue ends`, () => {
  it(`${ID} film.layout's results on 60 cue ends × 40 texts × 200 strokes of 64 segments are the film's own on this platform, the same in every run, and check in under 50 ms on the reference Mac`, async (ctx) => {
    const b = await bench();
    const doc = film();
    none(shapeProblems(doc), 'the film is the criterion\'s size');
    const bin = release();

    const once = (): Reading => {
      const start = os.loadavg()[0]!;
      const mark = b.idleMark();
      const { replies, wallMs } = run(bin, scenarioOf(folder(), doc));
      const idle = b.idleSince(mark);
      const end = os.loadavg()[0]!;
      const failures: string[] = [];
      if (replies[0]!['outcome'] !== 'presented') failures.push(`the agent's deep_show of the film is ${brief(replies[0]!['outcome'])}, not presented: ${brief(replies[0], 3000)}`);
      const row = rowOf(replies[1]!);
      if (!row) return { ms: NaN, idle, load: { start, end }, digest: '', failures: [...failures, `the verdict has no row for film.layout's requirement: ${brief(replies[1], 3000)}`] };
      failures.push(...resultProblems(row));
      const ms = checkMs(row);
      if (ms === null) failures.push(`film.layout's row reports no timing.check_ms, its own time in ms: ${brief(row['timing'])}`);
      else if (ms > wallMs) failures.push(`film.layout's timing.check_ms, ${ms} ms, is longer than its whole process, ${wallMs.toFixed(1)} ms`);
      return { ms: ms ?? NaN, idle, load: { start, end }, digest: digestOf(row), failures };
    };

    const warm = once();
    none(warm.failures, 'the warm-up run');
    const readings: Reading[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const r = once();
      none(r.failures, `run ${k}`);
      readings.push(r);
    }
    expect(readings.map((r) => r.digest), `every run gives the same film.layout results, byte for byte (${process.platform})`).toEqual(readings.map(() => warm.digest));
    console.log(`${ID} ${process.platform} results sha256 ${warm.digest}; check_ms ${readings.map((r) => r.ms).join(', ')}; idle ${readings.map((r) => r.idle).join(', ')}`);

    const machine = b.fingerprint();
    const runs = readings.map((r) => r.ms);
    const idle = readings.map((r) => r.idle);
    const loads = readings.map((r) => r.load);
    expect(loads.every((l) => l.start > os.cpus().length && l.end > os.cpus().length), `the loads beside the runs are the planted ${PLANTED_LOAD}, above the ${os.cpus().length} cores`).toBe(true);
    const verdict = b.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const shown = `${verdict['status']}: ${brief(verdict['reason'] ?? '')}; runs ${runs.join(', ')} ms; idle ${idle.join(', ')}; loads planted at ${PLANTED_LOAD}`;
    if (verdict['status'] === 'BLOCKED') throw Error(`BLOCKED ${shown}`);
    expect(verdict['status'], `judgeLimit FAILs film.layout's 50 ms: ${shown}`).not.toBe('FAIL');
    if (verdict['status'] === 'PASS') return;
    expect(verdict['status'], `judgeLimit's verdict: ${shown}`).toBe('INCONCLUSIVE');
    const why = unfit(machine as JsonObject, b.references);
    const idleRead = idle.every((v) => typeof v === 'number' && v >= 1000);
    if (why === null && idleRead) expect.fail(`judgeLimit reads INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle: it read the load: ${shown}`);
    ctx.skip(`INCONCLUSIVE ${why ?? 'a run left under one core idle, or its idle cores were not read'}: ${shown}`);
  // deadline: TEST_MS for the six deep-show processes after the build
  }, TEST_MS);
});
