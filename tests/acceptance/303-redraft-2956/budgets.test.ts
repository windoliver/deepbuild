import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { constants, cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { AGENT, COVERED, DEEP_HOOK, NODE, REPO, childEnv, cleanup, makeWorld, own, parseObject, settle, tempDir, type Ev, type Hub, type Line, type World } from '../303/helpers.ts';

const ID = '#303.447eb97a';
const LIMIT_MS = 5;
const PROMPTS = 100;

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

function mergeBase(): string {
  try {
    return git(['merge-base', 'HEAD', 'origin/main']);
  } catch (error) {
    throw Error(`${ID} BLOCKED: no merge base with origin/main in ${REPO}: ${(error as Error).message.split('\n')[0]}`);
  }
}

function buildMergeBase(): { root: string; commit: string } {
  const commit = mergeBase();
  const unchanged = spawnSync('git', ['diff', '--quiet', commit, '--', '.', ':(exclude)tests'], { cwd: REPO }).status === 0
    && git(['ls-files', '--others', '--exclude-standard', '--', '.', ':(exclude)tests']) === '';
  if (unchanged) return { root: REPO, commit };
  const root = join(tempDir(), 'base');
  mkdirSync(root);
  execFileSync('/bin/sh', ['-c', 'git archive "$1" | tar -xf - -C "$2"', 'sh', commit, root], { cwd: REPO, stdio: 'pipe', maxBuffer: 64 << 20 });
  for (const dir of ['.', ...readdirSync(join(REPO, 'packages')).map((name) => join('packages', name))]) {
    if (existsSync(join(REPO, dir, 'node_modules')) && existsSync(join(root, dir))) {
      cpSync(join(REPO, dir, 'node_modules'), join(root, dir, 'node_modules'), { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
    }
  }
  execFileSync('npm', ['run', 'build', '--workspaces'], { cwd: root, env: cleanEnv(), stdio: 'pipe', timeout: 1_200_000, maxBuffer: 256 << 20 });
  execFileSync('cargo', ['build', '--locked', '-q', '-p', 'deep-hook'], { cwd: root, env: { ...cleanEnv(), RUSTC_WRAPPER: '', CARGO_TARGET_DIR: join(root, 'target') }, stdio: 'pipe', timeout: 1_200_000, maxBuffer: 64 << 20 });
  return { root, commit };
}

async function startAt(root: string, w: World): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DRAFTS: w.drafts, DEEP_HUB_TEST_WORK: w.work });
  const child = spawn(NODE, [join(root, 'packages/cli/dist/main.js'), 'hub', 'run'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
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
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket), home: w.home, root: w.root, child, exit, readyAt: Date.now(), clock: undefined, plant: undefined, stderr: () => err };
}

async function stopHub(hub: Hub): Promise<void> {
  try {
    process.kill(hub.pid, 'SIGTERM');
  } catch {
    return;
  }
  await hub.exit;
}

class Prompter {
  readonly id = randomUUID();
  readonly texts: string[] = [];
  private readonly w: World;
  private readonly child: ChildProcess;
  private readonly transcript: string;
  private readonly pending = new Map<number, (line: Line) => void>();
  private parent: string | null = null;
  private buffer = '';
  private n = 0;

  constructor(w: World, hook: string) {
    this.w = w;
    this.transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.child = spawn(NODE, [AGENT, hook], { cwd: w.tmp, env: childEnv(w.home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: w.repo }), stdio: ['pipe', 'pipe', 'ignore'] });
    own(this.child.pid);
    this.child.stdin!.on('error', () => undefined);
    this.child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line)) {
          own(Number(line.pid));
          continue;
        }
        this.pending.get(line.n)?.(line);
        this.pending.delete(line.n);
      }
    });
  }

  private hook(event: string, fields: Line): Promise<Line> {
    const n = ++this.n;
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, permission_mode: 'default', ...fields };
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, args: ['claude-code', event], cwd: this.w.repo, input: JSON.stringify(body), timeoutMs: 120_000 })}\n`);
    });
  }

  async start(): Promise<void> {
    const ran = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (ran.code !== 0) throw Error(`${ID} BLOCKED: SessionStart must end with exit 0: ${JSON.stringify(ran).slice(0, 1500)}`);
  }

  async typed(text: string): Promise<number> {
    const prompt = randomUUID();
    const uuid = randomUUID();
    const entry = { parentUuid: this.parent, isSidechain: false, promptId: prompt, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.texts.length + 1 }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human', uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.w.repo, sessionId: this.id, version: COVERED, gitBranch: 'main' };
    writeFileSync(this.transcript, `${JSON.stringify(entry)}\n`, { flag: 'a' });
    this.parent = uuid;
    this.texts.push(text);
    const ran = await this.hook('UserPromptSubmit', { prompt_id: prompt, prompt: text });
    if (ran.code !== 0) throw Error(`${ID} BLOCKED: the prompt hook for "${text}" must end with exit 0: ${JSON.stringify(ran).slice(0, 1500)}`);
    return Number(ran.ms);
  }

  end(): void {
    this.child.stdin!.end();
  }
}

const asksOf = (events: Ev[], p: Prompter): Ev[] => events.filter((e) => e.kind === 'user.ask' && e.session === p.id && p.texts.includes(String(e.data.text)));
const threadOf = (events: Ev[], p: Prompter): unknown => events.find((e) => e.kind === 'session.start' && e.session === p.id)?.data.thread;
const tasksOf = (events: Ev[], p: Prompter): Ev[] => {
  const thread = threadOf(events, p);
  return thread === undefined ? [] : events.filter((e) => e.kind === 'task.created' && e.data.thread === thread);
};
const opened = (ask: Ev): unknown[] => (Array.isArray(ask.data.tasks) ? ask.data.tasks : []);

async function turnedIntoTasks(hub: Hub, p: Prompter): Promise<void> {
  const each = (events: Ev[]) => {
    const asks = asksOf(events, p);
    const refs = new Set(tasksOf(events, p).map((e) => String(e.data.task_ref)));
    return asks.length === p.texts.length && asks.every((ask) => opened(ask).length === 1 && refs.has(String(opened(ask)[0])));
  };
  const events = await settle(hub, each);
  if (!each(events)) {
    const asks = asksOf(events, p);
    throw Error(`${ID} each timed prompt must be turned into a task (its user.ask naming the one task.created under the session's thread), or its time is not the criterion's: ${asks.length} of ${p.texts.length} prompts recorded, ${asks.filter((ask) => opened(ask).length === 1).length} naming one task, ${tasksOf(events, p).length} task.created under the thread`);
  }
}

async function turnedIntoNone(hub: Hub, p: Prompter): Promise<void> {
  const events = await settle(hub, (all) => asksOf(all, p).length === p.texts.length);
  const asks = asksOf(events, p);
  const tasks = asks.filter((ask) => opened(ask).length).length + tasksOf(events, p).length;
  if (asks.length !== p.texts.length || tasks) throw Error(`${ID} BLOCKED: the merge base's prompt hook must record each question and turn none into a task: ${asks.length} of ${p.texts.length} recorded, ${tasks} tasks`);
}

interface Sides { head: { w: World; hub: Hub }; base: { w: World; hub: Hub } }

async function oneRun(sides: Sides, run: number, headHook: string): Promise<number> {
  const head = new Prompter(sides.head.w, headHook);
  const base = new Prompter(sides.base.w, DEEP_HOOK);
  await head.start();
  await base.start();
  const changes: number[] = [];
  const questions: number[] = [];
  for (let i = 0; i < PROMPTS; i++) {
    const change = `make the auth middleware reject expired tokens in the r${run}p${i} handler`;
    const question = `explain how the auth middleware checks expiry in the r${run}p${i} handler`;
    if (i % 2) {
      questions.push(await base.typed(question));
      changes.push(await head.typed(change));
    } else {
      changes.push(await head.typed(change));
      questions.push(await base.typed(question));
    }
  }
  head.end();
  base.end();
  await turnedIntoTasks(sides.head.hub, head);
  await turnedIntoNone(sides.base.hub, base);
  const added = p95(changes) - p95(questions);
  console.log(`${ID} run ${run}${headHook === DEEP_HOOK ? '' : ' through the planted slow hook'}: p95 of ${PROMPTS} change prompts turned into tasks ${p95(changes).toFixed(2)} ms, p95 of ${PROMPTS} questions on the merge base ${p95(questions).toFixed(2)} ms, added ${added.toFixed(2)} ms`);
  return added;
}

async function fiveRuns(root: string, headHook: string): Promise<{ runs: number[]; loads: Load[] }> {
  const head = makeWorld();
  const base = makeWorld();
  const sides: Sides = { head: { w: head, hub: await startAt(REPO, head) }, base: { w: base, hub: await startAt(root, base) } };
  try {
    await oneRun(sides, 0, headHook);
    const runs: number[] = [];
    const loads: Load[] = [];
    for (let run = 1; run <= 5; run++) {
      const start = loadavg()[0]!;
      runs.push(await oneRun(sides, run, headHook));
      loads.push({ start, end: loadavg()[0]! });
    }
    return { runs, loads };
  } finally {
    await stopHub(sides.head.hub);
    await stopHub(sides.base.hub);
  }
}

async function judged(what: string, { runs, loads }: { runs: number[]; loads: Load[] }): Promise<{ status: Verdict['status']; shown: string }> {
  const { fingerprint, judgeLimit } = await benchmark();
  const machine = fingerprint();
  const verdict = judgeLimit({ limit: LIMIT_MS, runs: runs.map((run) => Math.max(0, run)), fingerprint: machine, loads });
  const reference = REFERENCES.some((row) => row.model === machine.model && row.chip === machine.chip && row.memoryBytes === machine.memoryBytes);
  const status = reference ? verdict.status : 'INCONCLUSIVE';
  const shown = `${what}: five runs ${runs.map((r) => r.toFixed(2)).join(', ')} ms against ${LIMIT_MS} ms, margin ${((verdict.margin ?? 0) * 100).toFixed(1)}%, one-minute load at each run's start and end ${loads.map((l) => `${l.start.toFixed(1)}/${l.end.toFixed(1)}`).join(', ')}, merge base ${base?.commit ?? 'unbuilt'}${base?.root === REPO ? ' (this checkout\'s tree outside tests/)' : ''}, on ${JSON.stringify(machine)}: ${status}${reference ? '' : ' (none of the design\'s four reference Macs: Mac15,7 M3 Pro 36 GB, Mac15,12 M3 16 GB, Mac17,10 M5 Max 64 GB, Mac18,1 M6 32 GB)'}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  return { status, shown };
}

let base: { root: string; commit: string } | undefined;
let blocked: string | undefined;

beforeAll(() => {
  try {
    execFileSync('cargo', ['build', '--locked', '-q', '-p', 'deep-hook'], { cwd: REPO, env: { ...cleanEnv(), RUSTC_WRAPPER: '' }, stdio: 'pipe', timeout: 1_200_000, maxBuffer: 64 << 20 });
    base = buildMergeBase();
  } catch (error) {
    blocked = `BLOCKED ${ID} the merge base or this checkout's deep-hook could not be built: ${(error as Error).message.slice(0, 2000)}`;
  }
}, 2_400_000);
afterAll(cleanup, 120_000);

function slowHook(): string {
  const file = join(tempDir(), 'slow-hook');
  writeFileSync(file, `#!/bin/sh\n'${NODE}' -e '' </dev/null\nexec '${DEEP_HOOK}' "$@"\n`, { mode: 0o755 });
  return file;
}

describe('#303.447eb97a Budgets, on the reference Mac in the local preflight, compared with the merge base: turning a message into a task adds under 5 ms to the prompt hook', () => {
  it('#303.447eb97a the perf lane has a task for the prompt hook that runs, and the budgets are valid against the merge base\'s', async () => {
    const commit = mergeBase();
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks/budgets.json'))) as Budgets;
    const established = JSON.parse(budgetsTextAt(REPO, commit)) as Budgets;
    const task = current.tasks.find((t) => /#303\b/.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`));
    expect(task, `${ID} benchmarks/budgets.json must hold a task whose reason names #303, timing the prompt hook, so the perf lane compares it with the merge base`).toBeDefined();
    const { validateBudgets, approvedItems } = await benchmark();
    expect(() => validateBudgets(current, established, approvedItems(REPO, commit, 'HEAD')), `${ID} benchmarks/budgets.json must be valid against the merge base's (${commit})`).not.toThrow();
    const ran = spawnSync(task!.command[0]!, task!.command.slice(1), { cwd: REPO, env: cleanEnv(), encoding: 'utf8', timeout: 900_000, maxBuffer: 64 << 20 });
    expect(ran.status, `${ID} the task ${task!.id} (${task!.command.join(' ')}) must run to exit 0: ${ran.stderr.slice(-2000)}`).toBe(0);
  }, 1_200_000);

  it('#303.447eb97a a typed prompt turned into a task adds under 5 ms at p95 to the prompt hook, over a typed question on the merge base (five runs of 100 each after a warm-up)', async (ctx: TestContext) => {
    if (blocked || !base) return ctx.skip(blocked ?? `BLOCKED ${ID} no merge base build`);
    const { status, shown } = await judged('p95 of the prompt hook for a change prompt turned into a task, less p95 of the merge base\'s for a question', await fiveRuns(base.root, DEEP_HOOK));
    expect(status, `${ID} FAIL ${shown}`).not.toBe('FAIL');
    if (status !== 'PASS') ctx.skip(`INCONCLUSIVE ${ID} ${shown}`);
  }, 2_400_000);

  it('#303.447eb97a a planted prompt hook that starts Node before deep-hook reads FAIL on the same runs', async (ctx: TestContext) => {
    if (blocked || !base) return ctx.skip(blocked ?? `BLOCKED ${ID} no merge base build`);
    const { status, shown } = await judged('the planted slow prompt hook', await fiveRuns(base.root, slowHook()));
    expect(status, `${ID} the planted prompt hook that starts Node first must read FAIL, not PASS: ${shown}`).not.toBe('PASS');
    if (status !== 'FAIL') ctx.skip(`INCONCLUSIVE ${ID} ${shown}`);
  }, 2_400_000);
});
