import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, type TestContext } from 'vitest';

const ID = '#3218.776b3d1a';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CHILD = fileURLToPath(new URL('./budget.mjs', import.meta.url));
const PIN = new URL('./pin-load.mjs', import.meta.url).href;

interface Load { start: number; end: number }
interface Reading {
  which: string;
  limit: number;
  runs: number[];
  idle: (number | null)[];
  loads: Load[];
  cores: number;
  fit: boolean;
  machine: Record<string, unknown>;
  verdict: { status: string; reason: string | null; margin: number | null };
  means: number[][];
  decided: number[];
  slowest: number[];
  wallMs: number[];
}

const cleanEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DEEP_') && !key.startsWith('CLAUDE') && key !== 'NODE_OPTIONS'));

function measured(which: 'grant' | 'ask'): Reading {
  const ran = spawnSync(process.execPath, ['--import', PIN, CHILD, which], {
    cwd: REPO,
    env: cleanEnv(),
    encoding: 'utf8',
    maxBuffer: 16 << 20,
    // deadline: one child that holds 1,000 leases and times a warm-up and five runs of at least 300 ms each
    timeout: 480_000,
  });
  const line = (ran.stdout ?? '').trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
  if (ran.status !== 0 || line === undefined) throw Error(`${ID} BLOCKED: node --import pin-load.mjs budget.mjs ${which} exited ${ran.status ?? ran.signal}: ${(ran.stderr ?? '').slice(-3000)}`);
  return JSON.parse(line) as Reading;
}

const cores = (idle: number | null): string => (idle === null ? 'unread' : (idle / 1000).toFixed(2));

function decide(ctx: TestContext, what: string, r: Reading): void {
  const shown = `${what}: five runs ${r.runs.map((x) => x.toFixed(4)).join(', ')} ms against ${r.limit} ms (each run's decisions ${r.decided.join(', ')}, slowest ${r.slowest.map((x) => x.toFixed(3)).join(', ')} ms, wall ${r.wallMs.map((x) => x.toFixed(0)).join(', ')} ms), cores idle over each run ${r.idle.map(cores).join(', ')}, pinned one-minute loads ${r.loads.map((l) => `${l.start}/${l.end}`).join(', ')} on ${r.cores} cores, reference Mac fit to judge: ${r.fit}, ${JSON.stringify(r.machine)}: ${r.verdict.status}${r.verdict.reason ? ` (${r.verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  expect(r.loads.every((l) => l.start > r.cores && l.end > r.cores), `${ID} the one-minute load the judge could read is pinned above the ${r.cores} cores in the process that judges: ${shown}`).toBe(true);
  expect(r.verdict.status, `${ID} FAIL ${shown}`).not.toBe('FAIL');
  expect(r.verdict.status, `${ID} BLOCKED ${shown}`).not.toBe('BLOCKED');
  const unloaded = r.idle.every((idle) => idle !== null && idle >= 1000);
  if (r.verdict.status === 'INCONCLUSIVE' && !(r.fit && unloaded)) {
    ctx.skip(`INCONCLUSIVE ${ID} ${shown}`);
    return;
  }
  expect(r.verdict.status, `${ID} on a fit reference Mac with a core or more idle over every run, the judge decides on the runs and not on the one-minute load: ${shown}`).toBe('PASS');
}

describe(`${ID} Budgets, on the reference Mac in the local preflight: a lease with units is granted in under 50 ms, and an ask for four resources is decided in under 1 ms with 1,000 leases held`, () => {
  it(`${ID} a lease of 3 units on a pool is granted in under 50 ms: the mean grant of each of five runs after a warm-up, with 1,000 leases held, judged by judgeLimit on each run's idle cores`, (ctx) => {
    decide(ctx, 'ms per lease of 3 units on a pool(1000000), granted', measured('grant'));
  },
  // deadline: one child process that times a warm-up and five runs of lease grants
  600_000);

  it(`${ID} an ask for four resources is decided in under 1 ms with 1,000 leases held: the slower of the mean granted ask and the mean refused ask of each of five runs after a warm-up, judged by judgeLimit on each run's idle cores`, (ctx) => {
    decide(ctx, 'ms per ask for four resources (cpu.slot, two pools with units, a port), the slower of granted and refused', measured('ask'));
  },
  // deadline: one child process that times a warm-up and five runs of asks for four resources
  600_000);
});
