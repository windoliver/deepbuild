import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const ID = '#236.d19f1cac';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const DRIVER = fileURLToPath(new URL('./setup.mjs', import.meta.url));
const LIMIT_MS = 300;
const ROUNDS = 20;

const GiB = 2 ** 30;
const REFERENCES = [
  { model: 'Mac15,7', chip: 'Apple M3 Pro', memoryBytes: 36 * GiB },
  { model: 'Mac15,12', chip: 'Apple M3', memoryBytes: 16 * GiB },
  { model: 'Mac17,10', chip: 'Apple M5 Max', memoryBytes: 64 * GiB },
  { model: 'Mac18,1', chip: 'Apple M6', memoryBytes: 32 * GiB },
];

type Machine = Record<string, unknown>;
interface Load { start: number; end: number }
interface Verdict { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; margin?: number; reason?: string }
interface Budgets { tasks: { id: string; command: string[]; initialReason?: string; changeReason?: string }[] }
interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[] }): Verdict;
  validateBudgets(current: Budgets, base: Budgets | null, approved: unknown): unknown;
  approvedItems(root: string, base: string, head: string): unknown;
}
const benchmark = () => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

const cleanEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && !key.startsWith('CLAUDE') && key !== 'NODE_OPTIONS'));

function once(plant?: string): number {
  const ran = spawnSync(process.execPath, [DRIVER, String(ROUNDS), ...(plant ? [plant] : [])], { cwd: REPO, env: cleanEnv(), encoding: 'utf8', timeout: 600_000, maxBuffer: 16 << 20 });
  const report = (ran.stdout ?? '').trim().split('\n').filter((line) => line.startsWith('{')).at(-1);
  if (ran.status !== 0 || !report) throw Error(`${ID} BLOCKED: node ${DRIVER} exited ${ran.status ?? ran.signal}: ${(ran.stderr ?? '').slice(-2000)}`);
  const added = (JSON.parse(report) as { addedMs: number }).addedMs;
  console.log(`${ID} run${plant ? ` with the plant ${plant}` : ''}: ${report}`);
  return added;
}

function fiveRuns(plant?: string): { runs: number[]; loads: Load[] } {
  once(plant);
  const runs: number[] = [];
  const loads: Load[] = [];
  for (let i = 0; i < 5; i++) {
    const start = loadavg()[0]!;
    runs.push(once(plant));
    loads.push({ start, end: loadavg()[0]! });
  }
  return { runs, loads };
}

async function judged(what: string, { runs, loads }: { runs: number[]; loads: Load[] }): Promise<{ status: Verdict['status']; shown: string }> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const verdict = judgeLimit({ limit: LIMIT_MS, runs: runs.map((run) => Math.max(0, run)), fingerprint: machine, loads });
  const reference = REFERENCES.some((row) => row.model === machine.model && row.chip === machine.chip && row.memoryBytes === machine.memoryBytes);
  const status = reference ? verdict.status : 'INCONCLUSIVE';
  const shown = `${what}: five runs ${runs.map((r) => r.toFixed(1)).join(', ')} ms against ${LIMIT_MS} ms, margin ${((verdict.margin ?? 0) * 100).toFixed(1)}%, one-minute load at each run's start and end ${loads.map((l) => `${l.start.toFixed(1)}/${l.end.toFixed(1)}`).join(', ')}, on ${JSON.stringify(machine)}: ${status}${reference ? '' : ' (none of the design\'s four reference Macs: Mac15,7 M3 Pro 36 GB, Mac15,12 M3 16 GB, Mac17,10 M5 Max 64 GB, Mac18,1 M6 32 GB)'}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  return { status, shown };
}

function mergeBase(): string {
  try {
    return execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    throw Error(`${ID} BLOCKED: no merge base with origin/main in ${REPO}: ${(error as Error).message.split('\n')[0]}`);
  }
}

describe('#236.d19f1cac Budgets, on the reference Mac in the local preflight, compared with the merge base: sandbox setup adds under 300 ms per check', () => {
  it('#236.d19f1cac the perf lane has a task for sandbox setup that runs, and the budgets are valid against the merge base\'s', async () => {
    const base = mergeBase();
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks/budgets.json'), 'utf8')) as Budgets;
    const established = JSON.parse(execFileSync('git', ['show', `${base}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })) as Budgets;
    const task = current.tasks.find((t) => /#236\b/.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`));
    expect(task, `${ID} benchmarks/budgets.json must hold a task whose reason names #236, timing sandbox setup per check, so the perf lane compares it with the merge base`).toBeDefined();
    const { validateBudgets, approvedItems } = await benchmark();
    expect(() => validateBudgets(current, established, approvedItems(REPO, base, 'HEAD')), `${ID} benchmarks/budgets.json must be valid against the merge base's (${base})`).not.toThrow();
    const ran = spawnSync(task!.command[0]!, task!.command.slice(1), { cwd: REPO, env: cleanEnv(), encoding: 'utf8', timeout: 600_000, maxBuffer: 64 << 20 });
    expect(ran.status, `${ID} the task ${task!.id} (${task!.command.join(' ')}) must run to exit 0: ${ran.stderr.slice(-2000)}`).toBe(0);
  }, 900_000);

  it('#236.d19f1cac a sandboxed check\'s start, from start to exit, adds under 300 ms at p95 to a bare start of the same program (five runs of 20 after a warm-up)', async (ctx: TestContext) => {
    const { status, shown } = await judged('sandbox setup added per check, p95 of a supervised /usr/bin/true less p95 of a bare one', fiveRuns());
    expect(status, `${ID} FAIL ${shown}`).not.toBe('FAIL');
    if (status !== 'PASS') ctx.skip(`INCONCLUSIVE ${ID} ${shown}`);
  }, 900_000);

  it('#236.d19f1cac a planted setup that spends 450 ms more on each check reads FAIL on the same runs', async (ctx: TestContext) => {
    const { status, shown } = await judged('the planted slow setup', fiveRuns('slow-setup'));
    expect(status, `${ID} the planted setup that spends 450 ms more per check must read FAIL, not PASS: ${shown}`).not.toBe('PASS');
    if (status !== 'FAIL') ctx.skip(`INCONCLUSIVE ${ID} ${shown}`);
  }, 900_000);
});
