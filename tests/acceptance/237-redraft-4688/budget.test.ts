import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { expect, it, type TestContext } from 'vitest';
import { openLeases, type LeaseTable, type Resource } from '@deepbuild/leases';
import { openRecord, ulid } from '@deepbuild/record';

const CRITERION = '#237.5459ad56';
const LIMIT_MS = 50;
const RUN_MS = 250;
const LEAST_GRANTS = 20;

interface Load { start: number; end: number }
interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Mark { at: number; ticks: unknown }
interface Reference { model: string; chip: string; memoryBytes: number }
interface Benchmark {
  references: Reference[];
  fingerprint(): Record<string, unknown>;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
const benchmark = async (): Promise<Benchmark> => (await import(new URL('../../../scripts/benchmark.mjs', import.meta.url).href)) as Benchmark;

const kernelOs = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };

function plantLoadAboveCores(): { planted: number; restore: () => void } {
  const real = kernelOs.loadavg;
  const planted = 2 * cpus().length + 1;
  kernelOs.loadavg = () => [planted, planted, planted];
  syncBuiltinESMExports();
  return { planted, restore: () => { kernelOs.loadavg = real; syncBuiltinESMExports(); } };
}

const median = (xs: number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

async function grantRun(table: LeaseTable, bench: Benchmark, next: () => Resource): Promise<{ ms: number; load: Load; idle: number | null; grants: number }> {
  const took: number[] = [];
  const start = loadavg()[0]!;
  const mark = bench.idleMark();
  const began = performance.now();
  while (took.length < LEAST_GRANTS || performance.now() - began < RUN_MS) { // deadline: each run grants leases for at least 250 ms, so its idle cores read over more than 100 ms
    const resource = next();
    const t0 = performance.now();
    const result = await table.lease({ holder: `session:${ulid(Date.now())}` }, resource, 'exclusive');
    took.push(performance.now() - t0);
    expect(result.status, `a lease on ${resource.kind} ${resource.key} is granted: ${JSON.stringify(result)}`).toBe('granted');
  }
  const idle = bench.idleSince(mark);
  return { ms: median(took), load: { start, end: loadavg()[0]! }, idle, grants: took.length };
}

function fitReference(bench: Benchmark, machine: Record<string, unknown>): boolean {
  const hardware = bench.references.some((r) => machine.model === r.model && machine.chip === r.chip && machine.memoryBytes === r.memoryBytes);
  return hardware && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
}

function decided(runs: number[]): boolean {
  const margin = Math.max(0.05, (Math.max(...runs) - Math.min(...runs)) / LIMIT_MS);
  return runs.every((run) => run <= LIMIT_MS) || runs.every((run) => run > LIMIT_MS * (1 + margin));
}

it(`${CRITERION} on the reference Mac a lease is granted in under 50 ms, judged by idle cores with the one-minute load planted above the cores`, async (ctx: TestContext) => {
  const bench = await benchmark();
  const root = mkdtempSync(join(tmpdir(), 'deep-237-budget-'));
  const plant = plantLoadAboveCores();
  try {
    expect(loadavg()[0], 'the one-minute load the judge could read is the planted one').toBe(plant.planted);
    const record = await openRecord({ path: join(root, 'record.db'), now: () => Date.now() });
    try {
      const table = await openLeases({ record, now: () => Date.now() });
      await table.declare('test-budget', { name: 'port', match: 'exact', cap: 1_000_000, cooldown: 0, cost: 0 });
      let key = 0;
      const next = (): Resource => ({ host: 'local', kind: 'port', key: String(10_000 + key++) });
      await grantRun(table, bench, next);
      const measured: Awaited<ReturnType<typeof grantRun>>[] = [];
      for (let i = 0; i < 5; i++) measured.push(await grantRun(table, bench, next));
      const runs = measured.map((m) => m.ms);
      const loads = measured.map((m) => m.load);
      const idle = measured.map((m) => m.idle);
      const machine = bench.fingerprint();
      const verdict = bench.judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
      const shown = `a lease granted, median ms per run ${runs.map((r) => r.toFixed(3)).join(', ')} over ${measured.map((m) => m.grants).join(', ')} grants against ${LIMIT_MS} ms; one-minute load planted at ${plant.planted} on ${cpus().length} cores; idle thousandths of a core ${idle.join(', ')}; on ${String(machine.model)} macOS ${String(machine.macosBuild)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
      console.log(`${CRITERION} ${shown}`);
      expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
      if (verdict.status === 'PASS') return;
      if (verdict.status === 'BLOCKED') expect.fail(`BLOCKED ${shown}`);
      const idleRuns = idle.every((cores) => cores !== null && cores >= 1000);
      if (fitReference(bench, machine) && idleRuns && decided(runs)) expect.fail(`the judge read the load: every run left a core or more idle on a fit reference Mac, yet ${shown}`);
      ctx.skip(`INCONCLUSIVE ${shown}`);
    } finally {
      await record.close();
    }
  } finally {
    plant.restore();
    rmSync(root, { recursive: true, force: true });
  }
}, 120_000); // deadline: six runs of at least 250 ms each, a record opened and closed, well inside two minutes
