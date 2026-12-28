import { spawnSync } from 'node:child_process';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const ID = '#365.db4ac3e6';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const DRIVER = fileURLToPath(new URL('./blocks.mjs', import.meta.url));

const os = createRequire(import.meta.url)('node:os') as { cpus(): unknown[]; loadavg(): number[] };
const CORES = os.cpus().length;
const PLANTED_LOAD = CORES + 8;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

type Machine = Record<string, unknown>;
interface Load { start: number; end: number }
interface Verdict { status: string; margin?: number; reason?: string }
interface Reference { model: string; chip: string; memoryBytes: number }
interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  references: Reference[];
}
interface Driven {
  task: string;
  runs: number[];
  idle: (number | null)[];
  detail: string[];
  loads: Load[];
  quota?: { declared: number; items: number; bytes: number; refused: string };
}

const benchmark = () => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const cleanEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && !key.startsWith('CLAUDE') && key !== 'NODE_OPTIONS' && key !== 'AI_AGENT'));

function drive(task: string): Driven {
  const start = os.loadavg()[0]!;
  const ran = spawnSync(process.execPath, [DRIVER, task], { cwd: REPO, env: cleanEnv(), encoding: 'utf8', timeout: 600_000, maxBuffer: 64 << 20 }); // deadline: the longest task fills 100,000 store rows and times six runs; ten minutes is far past it
  const end = os.loadavg()[0]!;
  const line = (ran.stdout ?? '').trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
  if (ran.status !== 0 || !line) throw Error(`${ID} BLOCKED: node ${DRIVER} ${task} exited ${ran.status ?? ran.signal}: ${(ran.stderr ?? '').slice(-3000)}`);
  const out = JSON.parse(line) as Omit<Driven, 'loads'>;
  console.log(`${ID} ${task}: ${line}`);
  return { ...out, loads: out.runs.map(() => ({ start, end })) };
}

function fit(machine: Machine, references: Reference[]): boolean {
  return references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)
    && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && typeof machine.macosBuild === 'string' && machine.macosBuild !== '';
}

async function judged(ctx: TestContext, what: string, limit: number, driven: Driven): Promise<void> {
  const { fingerprint, judgeLimit, references } = await benchmark();
  const machine = fingerprint();
  const verdict = judgeLimit({ limit, runs: driven.runs, fingerprint: machine, loads: driven.loads, idle: driven.idle });
  const unloaded = driven.idle.length === 5 && driven.idle.every((cores) => typeof cores === 'number' && cores >= 1000);
  const onFitMac = fit(machine, references);
  const shown = `${what}: five runs ${driven.runs.map((r) => r.toFixed(3)).join(', ')} ms against ${limit} ms (${driven.detail.join('; ')}), idle cores over each run ${JSON.stringify(driven.idle)} thousandths, planted one-minute load ${PLANTED_LOAD} on ${CORES} cores, on ${JSON.stringify(machine)}: ${verdict?.status}${verdict?.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  expect(['PASS', 'FAIL', 'INCONCLUSIVE', 'BLOCKED'], `${ID} judgeLimit must give a verdict: ${shown}`).toContain(verdict?.status);
  if (verdict.status === 'BLOCKED') throw Error(`${ID} BLOCKED ${shown}`);
  expect(verdict.status, `${ID} FAIL ${shown}`).not.toBe('FAIL');
  if (verdict.status === 'INCONCLUSIVE') {
    expect(onFitMac && unloaded, `${ID} INCONCLUSIVE on a fit reference Mac whose every run left a core or more idle: the judge read the one-minute load, not the idle cores: ${shown}`).toBe(false);
    ctx.skip(`INCONCLUSIVE ${ID} ${onFitMac ? 'a run left under one core idle or its cores weren\'t read' : 'not a fit reference Mac'}: ${shown}`);
  }
  expect(verdict.status, `${ID} ${shown}`).toBe('PASS');
}

describe('#365.db4ac3e6 Budgets, on the reference Mac in the local preflight, compared with the merge base: a source call adds under 5 ms beyond the network; a store query over 100,000 rows takes under 10 ms at p95; schedules fire within 1 s; each plug-in\'s store stays within its declared quota', () => {
  it('#365.db4ac3e6 a polled source call adds under 5 ms beyond the network, judged on five runs of 100 calls', async (ctx: TestContext) => {
    const driven = drive('source-call');
    expect(driven.runs.every((ms) => Number.isFinite(ms) && ms >= 0), `${ID} each run reads a time beyond the network: ${JSON.stringify(driven.runs)}`).toBe(true);
    await judged(ctx, 'a source call\'s time beyond the network, mean of 100 calls per run', 5, driven);
  }, 900_000); // deadline: six runs of 100 source calls each, after one package install, take well under a minute

  it('#365.db4ac3e6 a store query over 100,000 rows takes under 10 ms at p95, and the store holds within its declared quota and refuses the put past it', async (ctx: TestContext) => {
    const driven = drive('store-query');
    const quota = driven.quota!;
    expect(quota.items, `${ID} the store holds the 100,000 rows put in it: ${JSON.stringify(quota)}`).toBe(100_000);
    expect(quota.bytes, `${ID} the store holds no more than its declared quota of ${quota.declared} bytes: ${JSON.stringify(quota)}`).toBeLessThanOrEqual(quota.declared);
    expect(quota.refused, `${ID} a put past the store's declared quota is refused: ${JSON.stringify(quota)}`).not.toBe('');
    await judged(ctx, 'a store lookup by key over 100,000 rows, p95 per run', 10, driven);
  }, 900_000); // deadline: filling 100,000 rows one put at a time, then six runs of at least 2,000 lookups, inside fifteen minutes

  it('#365.db4ac3e6 a schedule on a 1 s cadence starts its job within 1 s of each slot, judged on five runs of three firings', async (ctx: TestContext) => {
    const driven = drive('schedule-fire');
    expect(driven.runs.every((ms) => Number.isFinite(ms) && ms >= 0), `${ID} each run reads how late its firings started: ${JSON.stringify(driven.runs)}`).toBe(true);
    await judged(ctx, 'the latest of three firings per run, from its slot to its job\'s start', 1000, driven);
  }, 900_000); // deadline: six runs of three firings of a 1 s schedule take about twenty seconds
});
