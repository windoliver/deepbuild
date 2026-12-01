import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, type TestContext } from 'vitest';
import {
  Agent, archived, cleanup, filler, jobsOf, makeWorld, NODE, readAfterTen, REPO, reportWindow, sessionThatEnds, startHub, stopHub, tagOf, type Ended, type Hub,
} from './helpers.ts';

afterAll(cleanup, 120_000);

const AC8 = tagOf('Budgets, on the reference Mac in the local preflight, compared with the merge base: deciding whether to start a read adds nothing to the hook path, and costs the hub under 5 ms per ended session');
const BASE = '6f374693ab64326d9355c29f2d13f951956cf1d3';
const COST_LIMIT_MS = 5;
const HOOK_LIMIT_MS = 1;
const RUNS = 5;
const MEASURED = 8;
const BASE_DIR = join(REPO, 'target', 'base-1567');

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  validateBudgets(current: unknown, base: unknown): void;
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Judged;
}
const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

function cpuMs(pid: number): number {
  const t = execFileSync('/bin/ps', ['-o', 'time=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/.exec(t);
  if (!m) throw Error(`BLOCKED: ps gave the hub's CPU time as ${JSON.stringify(t)}`);
  return (((Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0)) * 60 + Number(m[3])) * 60 + Number(m[4])) * 1000;
}

function buildBase(): string {
  const cli = join(BASE_DIR, 'packages/cli/dist/main.js');
  if (existsSync(cli) && existsSync(join(BASE_DIR, 'target/debug/deep-hook'))) return cli;
  rmSync(BASE_DIR, { recursive: true, force: true });
  mkdirSync(BASE_DIR, { recursive: true });
  const tar = spawnSync('/bin/sh', ['-c', `/usr/bin/git -C "${REPO}" archive --format=tar ${BASE} -- . ':(exclude)tests' | /usr/bin/tar -x -C "${BASE_DIR}"`], { env: gitEnv(), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (tar.status !== 0) expect.fail(`BLOCKED: the merge base ${BASE} couldn't be unpacked: ${tar.stderr}`);
  const clone = spawnSync('/bin/cp', ['-cR', join(REPO, 'node_modules'), join(BASE_DIR, 'node_modules')], { encoding: 'utf8' });
  if (clone.status !== 0) expect.fail(`BLOCKED: node_modules couldn't be cloned for the merge base: ${clone.stderr}`);
  const build = spawnSync('npm', ['run', 'build', '--workspaces'], { cwd: BASE_DIR, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1_800_000 });
  if (build.status !== 0) expect.fail(`BLOCKED: the merge base ${BASE} didn't build: ${build.stderr.slice(-2000)}`);
  mkdirSync(join(BASE_DIR, 'target/debug'), { recursive: true });
  copyFileSync(join(REPO, 'target/debug/deep-hook'), join(BASE_DIR, 'target/debug/deep-hook'));
  return cli;
}

interface Reading { cpuMs: number; hookMs: number }
async function endings(cli?: string): Promise<Reading> {
  const w = makeWorld();
  const hub = await startHub(w, undefined, cli);
  try {
    await reportWindow(hub, 5);
    const agent = Agent.start(w.home, w.api);
    await sessionThatEnds(agent, hub, w.api, filler(100));
    await new Promise((r) => setTimeout(r, 2000));
    const before = cpuMs(hub.pid);
    const hooks: number[] = [];
    const ended: Ended[] = [];
    for (let n = 0; n < MEASURED; n++) {
      const s = agent.session(n % 2 ? w.web : w.api);
      await agent.hook(hub, s, 'SessionStart');
      const t0 = performance.now();
      await agent.hook(hub, s, 'SessionEnd');
      hooks.push(performance.now() - t0);
      ended.push({ id: s.id, handle: `session:${s.id.replace(/[^0-9A-Za-z]/g, '')}`, at: (m) => m });
    }
    await archived(hub, ended);
    await new Promise((r) => setTimeout(r, 2000));
    return { cpuMs: cpuMs(hub.pid) - before, hookMs: median(hooks) };
  } finally {
    await stopHub(hub);
  }
}
async function decides(): Promise<string[]> {
  const w = makeWorld();
  const hub: Hub = await startHub(w);
  try {
    await reportWindow(hub, 5);
    const agent = Agent.start(w.home, w.api);
    const before = new Set((await jobsOf(hub)).map((j) => j.job));
    for (let n = 0; n < 10; n++) await sessionThatEnds(agent, hub, n % 2 ? w.web : w.api, filler(n));
    const ran = await readAfterTen({ w, hub, agent, setupJobs: before, setupSessions: [] }, before);
    return ran ? [] : ['no read started after 10 sessions ended, so this build decides nothing whose cost could be timed'];
  } finally {
    await stopHub(hub);
  }
}

describe(`AC8 ${AC8} deciding whether to start a read stays off the hook path and cheap`, () => {
  it(`AC8 ${AC8} the perf lane has a task naming #1567, valid against the merge base's budgets, and it runs`, async () => {
    const { validateBudgets } = await benchmark();
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks/budgets.json'), 'utf8')) as { tasks: { id: string; command: string[]; initialReason?: string }[] };
    validateBudgets(current, JSON.parse(execFileSync('/usr/bin/git', ['-C', REPO, 'show', `${BASE}:benchmarks/budgets.json`], { encoding: 'utf8', env: gitEnv() })));
    const tasks = current.tasks.filter((t) => /#1567\b/.test(String(t.initialReason)));
    expect(tasks.map((t) => t.id), 'benchmarks/budgets.json holds a task whose first measurement names #1567, timing the read decision against the merge base').not.toEqual([]);
    for (const task of tasks) {
      const [command, ...args] = task.command;
      const ran = spawnSync(command === 'node' ? NODE : command!, args, { cwd: REPO, encoding: 'utf8', timeout: 900_000 });
      expect(ran.status, `${task.id} (${task.command.join(' ')}): ${ran.stderr}`).toBe(0);
    }
  }, 1_800_000);

  it(`AC8 ${AC8} against the merge base, a SessionEnd's round trip gains under ${HOOK_LIMIT_MS} ms and the hub spends under ${COST_LIMIT_MS} ms of CPU more per ended session`, async (ctx: TestContext) => {
    const problems = await decides();
    expect(problems, problems.join('; ')).toEqual([]);
    const { fingerprint, judgeLimit } = await benchmark();
    const machine = fingerprint();
    const probe = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: Array.from({ length: 5 }, () => ({ start: 0, end: 0 })) });
    if (probe.status === 'INCONCLUSIVE') {
      console.log(`AC8 read decision: not measured: ${probe.reason}`);
      ctx.skip(`INCONCLUSIVE (not measured: ${probe.reason})`);
    }
    const baseCli = buildBase();
    const cost: number[] = [];
    const hook: number[] = [];
    const loads: Load[] = [];
    for (let run = 0; run < RUNS; run++) {
      const start = loadavg()[0]!;
      const pair = run % 2 ? [await endings(baseCli), await endings()] : [await endings(), await endings(baseCli)];
      const [head, base] = run % 2 ? [pair[1]!, pair[0]!] : [pair[0]!, pair[1]!];
      loads.push({ start, end: loadavg()[0]! });
      cost.push(Math.max(0, (head.cpuMs - base.cpuMs) / MEASURED));
      hook.push(Math.max(0, head.hookMs - base.hookMs));
    }
    const judgedCost = judgeLimit({ limit: COST_LIMIT_MS, runs: cost, fingerprint: machine, loads });
    const judgedHook = judgeLimit({ limit: HOOK_LIMIT_MS, runs: hook, fingerprint: machine, loads });
    const shown = `cost per ended session over the merge base (ms) ${cost.map((x) => x.toFixed(2)).join(', ')}: ${judgedCost.status}${judgedCost.reason ? ` (${judgedCost.reason})` : ''}; SessionEnd round trip added (ms) ${hook.map((x) => x.toFixed(2)).join(', ')}: ${judgedHook.status}${judgedHook.reason ? ` (${judgedHook.reason})` : ''}; one-minute load ${loads.map((l) => `${l.start.toFixed(1)}/${l.end.toFixed(1)}`).join(', ')} on ${String(machine.model)}`;
    console.log(`AC8 ${shown}`);
    expect([judgedCost.status, judgedHook.status], shown).not.toContain('FAIL');
    expect([judgedCost.status, judgedHook.status], shown).not.toContain('BLOCKED');
    if (judgedCost.status !== 'PASS' || judgedHook.status !== 'PASS') ctx.skip(`INCONCLUSIVE: ${shown}`);
  }, 4 * 3_600_000);
});
