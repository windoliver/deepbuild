import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO, bakedIn, drive, horizonCost, releaseGpu, sunsetCall, sunsetDoc, writeJson, type Cost } from './helpers.ts';

const nodeOs = createRequire(import.meta.url)('node:os') as { cpus: () => unknown[]; loadavg: () => number[] };
const CORES = nodeOs.cpus().length;
const PINNED_LOAD = 2 * CORES + 1;
nodeOs.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();

const LIMIT_MS = 0.1;
const RUNS = 5;
const ONE_CORE = 1000;

interface Load { start: number; end: number }
interface IdleMark { at: number; ticks: unknown }
interface Verdict { status: string; reason?: string; runs?: number[] }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Verdict;
}

const scratch = mkdtempSync(join(tmpdir(), 'deep-1381-redraft-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const loadNow = (): number => nodeOs.loadavg()[0]!;
const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

function fitReference(bench: Benchmark, machine: Record<string, unknown>): Verdict {
  const unloaded: Load[] = Array.from({ length: RUNS }, () => ({ start: 0, end: 0 }));
  const everyCoreIdle: (number | null)[] = Array.from({ length: RUNS }, () => CORES * ONE_CORE);
  return bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: unloaded, idle: everyCoreIdle });
}

describe('the horizon table at 1080p on the reference Mac', () => {
  it('#1381.82d06a5e a terrain plate reading its horizon table costs under 0.1 ms of GPU a frame at 1080p on the reference Mac, measured on the release deep-gpu in five runs after a warm-up and judged by judgeLimit on each run\'s idle cores with the one-minute load pinned above the cores', async (ctx) => {
    if (process.platform !== 'darwin') return ctx.skip(`INCONCLUSIVE: the GPU layer draws on macOS's Metal device and the budget counts on a reference Mac; this is ${process.platform}`);
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
    const before = fitReference(bench, bench.fingerprint());
    if (before.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: not timed, this machine is no fit reference Mac now: ${before.reason ?? before.status}`);

    const built = releaseGpu(scratch);
    expect(built.error, 'the release deep-gpu builds').toBe('');
    const docs = { horizon: writeJson(scratch, 'horizon', sunsetDoc(true)), plain: writeJson(scratch, 'plain', sunsetDoc(false)) };

    const checked = drive(built.bin, mkdtempSync(join(scratch, 'check-')), [
      sunsetCall(docs.horizon, { frames: 2, counts: true }), sunsetCall(docs.plain, { frames: 2, counts: true }),
    ]);
    expect(bakedIn(checked[0]!, 'the plate asking for a horizon'), 'the plate that asks for a horizon bakes its table, so the timed frames read it').toBeGreaterThan(0);
    expect(bakedIn(checked[1]!, 'the plate asking for none'), 'the plate that asks for none bakes no table').toBe(0);

    horizonCost(built.bin, mkdtempSync(join(scratch, 'warm-')), docs);

    const costs: Cost[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      const out = mkdtempSync(join(scratch, `run-${k}-`));
      const start = loadNow();
      const mark = bench.idleMark();
      costs.push(horizonCost(built.bin, out, docs));
      idle.push(bench.idleSince(mark));
      loads.push({ start, end: loadNow() });
    }
    const runs = costs.map((c) => c.cost);
    const machine = bench.fingerprint();
    const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
    const fit = fitReference(bench, machine).status === 'PASS';
    const counted = fit && idle.every((cores) => cores !== null && cores >= ONE_CORE);
    const said = `the horizon's GPU ms a frame at 1920 x 1080 (median with it less median without): ${costs.map((c) => `${c.cost.toFixed(4)} (${c.withMs.toFixed(4)} - ${c.withoutMs.toFixed(4)})`).join(', ')} against ${LIMIT_MS}; cores idle over each run ${coresShown(idle)}; one-minute load pinned at ${PINNED_LOAD} on ${CORES} cores (${loads.map((l) => `${l.start}-${l.end}`).join(', ')}); on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
    console.log(`#1381.82d06a5e ${said}`);

    expect(verdict.status, `FAIL ${said}`).not.toBe('FAIL');
    expect(['PASS', 'INCONCLUSIVE'], `the judge read the five runs: ${said}`).toContain(verdict.status);
    if (counted) expect(verdict.status, `on a fit reference Mac with every run leaving a core or more idle, the judge must decide; INCONCLUSIVE here read the load: ${said}`).toBe('PASS');
    if (verdict.status !== 'PASS') return ctx.skip(`INCONCLUSIVE ${said}`);
  },
  // deadline: the release build, a warm-up and five runs of 160 frames at 1080p, under the lane's 20-minute cap
  1_140_000);
});
