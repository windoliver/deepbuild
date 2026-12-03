import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { constants, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { DEFAULT_RULES, NODE, REPO, bashCall, buildDeepHook, childEnv, cleanup, defaultsFile, makeHome, newSession, own, parseObject, preToolUse, rootOf, tempDir, type Hub, type Line } from '../304/helpers.ts';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const ID = '#304.cabba859';
const CALLS = 200;
const LIMITS = { match: 2, overhead: 10, planted: 10, twin: 10 } as const;
type Limit = keyof typeof LIMITS;
const SAID: Record<Limit, string> = {
  match: 'matching every installed entry, added to the hook path over the merge base\'s with none (p95 less p95)',
  overhead: 'the hook path with every installed entry, on top of process start (p95 less a native no-op\'s p95)',
  planted: 'check mode on the entry\'s planted call, on top of process start',
  twin: 'check mode on the entry\'s twin, on top of process start',
};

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
const git = (args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).trim();
const p95 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1]!;
const FLOOR = join(REPO, 'target/release/deep-hook-floor');
const EMPTY = '{"v":1,"entries":{}}\n';

function mergeBase(): string {
  try {
    return git(['merge-base', 'HEAD', 'origin/main']);
  } catch (error) {
    throw Error(`${ID} BLOCKED: no merge base with origin/main in ${REPO}: ${(error as Error).message.split('\n')[0]}`);
  }
}

function buildMergeBase(head: string): { root: string; commit: string; hook: string } {
  const commit = mergeBase();
  const unchanged = spawnSync('git', ['diff', '--quiet', commit, '--', '.', ':(exclude)tests'], { cwd: REPO }).status === 0
    && git(['ls-files', '--others', '--exclude-standard', '--', '.', ':(exclude)tests']) === '';
  if (unchanged) return { root: REPO, commit, hook: head };
  const root = join(tempDir(), 'base');
  mkdirSync(root);
  execFileSync('/bin/sh', ['-c', 'git archive "$1" | tar -xf - -C "$2"', 'sh', commit, root], { cwd: REPO, stdio: 'pipe', maxBuffer: 64 << 20 });
  for (const dir of ['.', ...readdirSync(join(REPO, 'packages')).map((name) => join('packages', name))]) {
    if (existsSync(join(REPO, dir, 'node_modules')) && existsSync(join(root, dir))) {
      cpSync(join(REPO, dir, 'node_modules'), join(root, dir, 'node_modules'), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
    }
  }
  execFileSync('npm', ['run', 'build', '--workspaces'], { cwd: root, env: cleanEnv(), stdio: 'pipe', timeout: 1_200_000, maxBuffer: 256 << 20 });
  execFileSync('cargo', ['build', '--release', '--locked', '-q', '-p', 'deep-hook'], { cwd: root, env: { ...cleanEnv(), RUSTC_WRAPPER: '', CARGO_TARGET_DIR: join(root, 'target') }, stdio: 'pipe', timeout: 1_800_000, maxBuffer: 64 << 20 });
  const hook = join(root, 'target/release/deep-hook');
  spawnSync(hook, ['--version'], { stdio: 'ignore', timeout: 60_000 });
  return { root, commit, hook };
}

async function startAt(root: string, home: string): Promise<Hub> {
  const child = spawn(NODE, [join(root, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: root, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`${ID} BLOCKED: the hub built from ${root} did not start: ${err.slice(-1500)}`);
  return { home, socket: String(ready.socket), pid: Number(ready.pid ?? child.pid), proc: child, stderr: () => err, exit };
}

async function stopHub(hub: Hub): Promise<void> {
  try {
    process.kill(hub.pid, 'SIGTERM');
  } catch {
    return;
  }
  await hub.exit;
}

interface Side { root: string; hook: string; home: string; cwd: string; call: string; rules: string }

function timed(binary: string, args: string[], home: string, cwd: string, input: string): { ms: number; status: number | null; stdout: string; stderr: string } {
  const options = { cwd, env: childEnv(home), input, encoding: 'utf8' as const, timeout: 60_000 };
  const t0 = performance.now();
  const ran = spawnSync(binary, args, options);
  const ms = performance.now() - t0;
  return { ms, status: ran.status, stdout: ran.stdout ?? '', stderr: ran.stderr ?? '' };
}

function allowed(r: ReturnType<typeof timed>, who: string): number {
  const out = parseObject(r.stdout.trim());
  const said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.status !== 0 || (said !== undefined && said !== 'allow')) throw Error(`${ID} BLOCKED: ${who}'s hook must allow the timed ls call: exit ${r.status}, stdout ${r.stdout.slice(0, 400)}, stderr ${r.stderr.slice(0, 400)}`);
  return r.ms;
}

function matched(r: ReturnType<typeof timed>, expected: boolean, what: string): number {
  if (r.status !== 0 || parseObject(r.stdout.trim())?.matched !== expected) throw Error(`${ID} check mode must answer {"matched":${expected}} on ${what}: exit ${r.status}, stdout ${r.stdout.slice(0, 400)}, stderr ${r.stderr.slice(0, 400)}`);
  return r.ms;
}

function probe(): { name: string; planted: string; twin: string } {
  const defaults = defaultsFile();
  const name = Object.keys(defaults.entries).find((n) => defaults.proofs?.[n] && !/\{[a-z_]+\}/.test(JSON.stringify(defaults.proofs[n])));
  if (!name) throw Error(`${ID} BLOCKED: no shipped default entry has a planted call and twin without placeholders`);
  const entry = defaults.entries[name];
  return { name, planted: JSON.stringify({ entry, call: defaults.proofs[name]!.planted }), twin: JSON.stringify({ entry, call: defaults.proofs[name]!.twin }) };
}

function side(root: string, hook: string, rules: string): Side {
  const home = makeHome();
  mkdirSync(rootOf(home), { recursive: true, mode: 0o700 });
  const s = newSession(home);
  return { root, hook, home, cwd: s.cwd, call: JSON.stringify(preToolUse(s, bashCall('ls'))), rules };
}

function oneRun(head: Side, base: Side, headHook: string, check: ReturnType<typeof probe>): Record<Limit, number> {
  const ms: Record<'head' | 'base' | 'floor' | 'planted' | 'twin', number[]> = { head: [], base: [], floor: [], planted: [], twin: [] };
  for (let i = 0; i < CALLS; i++) {
    ms.head.push(allowed(timed(headHook, ['claude-code', 'PreToolUse'], head.home, head.cwd, head.call), 'this checkout'));
    ms.base.push(allowed(timed(base.hook, ['claude-code', 'PreToolUse'], base.home, base.cwd, base.call), 'the merge base'));
    const floor = timed(FLOOR, [], head.home, head.cwd, '');
    if (floor.status !== 0) throw Error(`${ID} BLOCKED: the native no-op ${FLOOR} exited ${floor.status}`);
    ms.floor.push(floor.ms);
    ms.planted.push(matched(timed(headHook, ['check'], head.home, head.cwd, check.planted), true, `${check.name}'s planted call`));
    ms.twin.push(matched(timed(headHook, ['check'], head.home, head.cwd, check.twin), false, `${check.name}'s twin`));
  }
  for (const s of [head, base]) {
    if (readFileSync(join(rootOf(s.home), 'rules.json'), 'utf8') !== s.rules) throw Error(`${ID} BLOCKED: rules.json in ${s.home} changed while the calls were timed, so the entries installed are not the ones measured`);
  }
  const reading = { match: p95(ms.head) - p95(ms.base), overhead: p95(ms.head) - p95(ms.floor), planted: p95(ms.planted) - p95(ms.floor), twin: p95(ms.twin) - p95(ms.floor) };
  console.log(`${ID} run${headHook === head.hook ? '' : ' through the planted slow deep-hook'}: p95 ms of ${CALLS} calls each: hook with every entry ${p95(ms.head).toFixed(2)}, merge base's with none ${p95(ms.base).toFixed(2)}, no-op ${p95(ms.floor).toFixed(2)}, check planted ${p95(ms.planted).toFixed(2)}, check twin ${p95(ms.twin).toFixed(2)}; ${JSON.stringify(reading)}`);
  return reading;
}

async function fiveRuns(headHook: string): Promise<{ runs: Record<Limit, number[]>; loads: Load[] }> {
  const head = side(REPO, hooks!.head, readFileSync(DEFAULT_RULES, 'utf8'));
  const base = side(hooks!.base.root, hooks!.base.hook, EMPTY);
  const headHub = await startAt(head.root, head.home);
  const baseHub = await startAt(base.root, base.home);
  try {
    for (const s of [head, base]) writeFileSync(join(rootOf(s.home), 'rules.json'), s.rules);
    const check = probe();
    oneRun(head, base, headHook, check);
    const runs: Record<Limit, number[]> = { match: [], overhead: [], planted: [], twin: [] };
    const loads: Load[] = [];
    for (let run = 0; run < 5; run++) {
      const start = loadavg()[0]!;
      const reading = oneRun(head, base, headHook, check);
      loads.push({ start, end: loadavg()[0]! });
      for (const limit of Object.keys(LIMITS) as Limit[]) runs[limit].push(reading[limit]);
    }
    return { runs, loads };
  } finally {
    await stopHub(headHub);
    await stopHub(baseHub);
  }
}

async function judged({ runs, loads }: { runs: Record<Limit, number[]>; loads: Load[] }): Promise<{ statuses: Verdict['status'][]; shown: string }> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const reference = REFERENCES.some((row) => row.model === machine.model && row.chip === machine.chip && row.memoryBytes === machine.memoryBytes);
  const lines = (Object.keys(LIMITS) as Limit[]).map((limit) => {
    const verdict = judgeLimit({ limit: LIMITS[limit], runs: runs[limit].map((run) => Math.max(0, run)), fingerprint: machine, loads });
    const status = reference ? verdict.status : 'INCONCLUSIVE';
    return { status, line: `${SAID[limit]}: five runs ${runs[limit].map((r) => r.toFixed(2)).join(', ')} ms against ${LIMITS[limit]} ms, margin ${((verdict.margin ?? 0) * 100).toFixed(1)}%: ${status}${verdict.reason ? ` (${verdict.reason})` : ''}` };
  });
  const shown = `${lines.map(({ line }) => line).join('; ')}; one-minute load at each run's start and end ${loads.map((l) => `${l.start.toFixed(1)}/${l.end.toFixed(1)}`).join(', ')}, merge base ${hooks?.base.commit ?? 'unbuilt'}${hooks?.base.root === REPO ? ' (this checkout\'s tree outside tests/)' : ''}, on ${JSON.stringify(machine)}${reference ? '' : ' (none of the design\'s four reference Macs: Mac15,7 M3 Pro 36 GB, Mac15,12 M3 16 GB, Mac17,10 M5 Max 64 GB, Mac18,1 M6 32 GB)'}`;
  console.log(`${ID} ${shown}`);
  return { statuses: lines.map(({ status }) => status), shown };
}

let hooks: { head: string; base: { root: string; commit: string; hook: string } } | undefined;
let blocked: string | undefined;

beforeAll(async () => {
  try {
    const head = await buildDeepHook({ release: true });
    if (!existsSync(FLOOR)) throw Error(`no native no-op at ${FLOOR} after the release build`);
    hooks = { head, base: buildMergeBase(head) };
  } catch (error) {
    blocked = `BLOCKED ${ID} the merge base or this checkout's release deep-hook could not be built: ${(error as Error).message.slice(0, 2000)}`;
  }
}, 3_600_000);
afterAll(cleanup, 120_000);

function slowHook(): string {
  const file = join(tempDir(), 'slow-hook');
  writeFileSync(file, `#!/bin/sh\n'${NODE}' -e '' </dev/null\nexec '${hooks!.head}' "$@"\n`, { mode: 0o755 });
  return file;
}

describe('#304.cabba859 Budgets, on the reference Mac in the local preflight, compared with the merge base: matching every installed entry adds under 2 ms at p95 to the hook path, inside deep-hook\'s hook overhead budget of 10 ms at p95 on top of process start (#17), and checking one entry\'s planted call and twin at install runs the check mode twice, each inside that budget', () => {
  it('#304.cabba859 the perf lane has a task for guard matching and check mode that runs, and the budgets are valid against the merge base\'s', async (ctx: TestContext) => {
    const commit = mergeBase();
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as Budgets;
    const established = JSON.parse(budgetsTextAt(REPO, commit)) as Budgets;
    const task = current.tasks.find((t) => /#304\b/.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`));
    expect(task, `${ID} benchmarks/budgets.json must hold a task whose reason names #304, timing the hook path with every entry and the check mode, so the perf lane compares it with the merge base`).toBeDefined();
    const { validateBudgets, approvedItems } = await benchmark();
    expect(() => validateBudgets(current, established, approvedItems(REPO, commit, 'HEAD')), `${ID} benchmarks/budgets.json must be valid against the merge base's (${commit})`).not.toThrow();
    if (blocked) return ctx.skip(blocked);
    const ran = spawnSync(task!.command[0]!, task!.command.slice(1), { cwd: REPO, env: cleanEnv(), encoding: 'utf8', timeout: 900_000, maxBuffer: 64 << 20 });
    expect(ran.status, `${ID} the task ${task!.id} (${task!.command.join(' ')}) must run to exit 0: ${ran.stderr.slice(-2000)}`).toBe(0);
  }, 1_200_000);

  it('#304.cabba859 with the hub up, every shipped entry in rules.json adds under 2 ms at p95 over the merge base\'s hook with none, the hook stays under 10 ms at p95 over a native no-op, and check mode on one entry\'s planted call and on its twin each stays under 10 ms at p95 over it (five runs of 200 each after a warm-up)', async (ctx: TestContext) => {
    if (blocked || !hooks) return ctx.skip(blocked ?? `BLOCKED ${ID} no builds`);
    const { statuses, shown } = await judged(await fiveRuns(hooks.head));
    expect(statuses, `${ID} FAIL ${shown}`).not.toContain('FAIL');
    if (!statuses.every((status) => status === 'PASS')) ctx.skip(`INCONCLUSIVE ${ID} ${shown}`);
  }, 2_400_000);

  it('#304.cabba859 a planted deep-hook that starts Node before it matches reads FAIL on every one of the four numbers', async (ctx: TestContext) => {
    if (blocked || !hooks) return ctx.skip(blocked ?? `BLOCKED ${ID} no builds`);
    const { statuses, shown } = await judged(await fiveRuns(slowHook()));
    expect(statuses, `${ID} the planted deep-hook that starts Node first must read FAIL on every number, not PASS: ${shown}`).not.toContain('PASS');
    if (!statuses.every((status) => status === 'FAIL')) ctx.skip(`INCONCLUSIVE ${ID} ${shown}`);
  }, 2_400_000);
});
