import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
const FACTS = join(REPO, 'adapters/codex.facts.json');
const CODEX = fileURLToPath(new URL('./fixtures/codex.mjs', import.meta.url));

if (!existsSync(DEEP_HOOK)) {
  const built = spawnSync('cargo', ['build', '--locked', '-q', '-p', 'deep-hook'], { cwd: REPO, encoding: 'utf8', timeout: 900_000 });
  if (built.status !== 0 || !existsSync(DEEP_HOOK)) throw Error(`BLOCKED: cargo build --locked -q -p deep-hook failed: ${built.error?.message ?? built.stderr.slice(-3000)}`);
}

export const AC = '#3923.0891bb2a';

export type Line = { [key: string]: any };
// deadline: only bounds a wait for an event or a process, so a hang ends the wait instead of the test
export const deadline = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms).unref(); });
export const tag = (n = 4) => randomBytes(n).toString('hex');
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
const COVERED = (() => { const v = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions; return v[v.length - 1]!; })();
export const loadReading = (): string => `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;

const made: string[] = [];
const owned = new Set<number>();
const exits: Promise<unknown>[] = [];
function own(pid: number | undefined, exit: Promise<unknown> = Promise.resolve()): void {
  if (!pid) return;
  owned.add(pid);
  exits.push(exit);
}
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  await Promise.race([Promise.all(exits.splice(0)), deadline(3000)]);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|OPENAI_|ANTHROPIC_|MCP_)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

const ASKS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; late: string; codexHome: string }
export function makeWorld(): World {
  const tmp = realpathSync(mkdtempSync('/tmp/dh3923-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  const codexHome = join(home, '.codex');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(codexHome, 'sessions'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: ASKS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  const git = (args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd: repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'src', 'header.css'), '.header { color: black; }\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  return { tmp, home, root, repo: realpathSync(repo), confirm, late: join(tmp, 'late-reply'), codexHome };
}

export interface Hub { pid: number; socket: string; root: string; exit: Promise<void>; stderr(): string; seen(): number; past(n: number): Promise<void>; close(): void }
export async function startHub(w: World): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_LATE_REPLY: w.late });
  const child: ChildProcess = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  own(child.pid, exit);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    deadline(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  const socket = String(ready.socket);
  return { pid: Number(ready.pid), socket, root: w.root, exit, stderr: () => err, ...follow(socket, w.root) };
}

function connect(socket: string, root: string, method: string, params: Line, onLine: (line: Line | undefined) => void): net.Socket {
  const token = readFileSync(join(root, 'control.token'), 'utf8').trim();
  const sock = net.connect(socket);
  let buffer = '';
  let step = 0;
  sock.setEncoding('utf8');
  sock.on('data', (chunk: string) => {
    buffer += chunk;
    let i: number;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = parseObject(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      if (step === 0) {
        step = 1;
        sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
      } else if (step === 1 && line?.role !== undefined) {
        step = 2;
        sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
      } else if (step === 2) onLine(line);
    }
  });
  return sock;
}
function control(hub: Hub, method: string, params: Line, timeoutMs = 30_000): Promise<Line> {
  return new Promise((resolve, reject) => {
    const sock = connect(hub.socket, hub.root, method, params, (line) => {
      if (line?.id !== 1) return;
      sock.destroy();
      if (line.error) reject(Error(`${method} refused: ${JSON.stringify(line.error)}`));
      else resolve(line.result as Line);
    });
    sock.on('error', reject);
    void deadline(timeoutMs).then(() => { sock.destroy(); reject(Error(`no reply to ${method} within ${timeoutMs} ms`)); });
  });
}
function follow(socket: string, root: string): { seen(): number; past(n: number): Promise<void>; close(): void } {
  let count = 0;
  let waiting: { n: number; wake: () => void }[] = [];
  const sock = connect(socket, root, 'stream.subscribe', { after: 0 }, (line) => {
    if (line?.event === undefined) return;
    count++;
    const due = waiting.filter((w) => count > w.n);
    waiting = waiting.filter((w) => count <= w.n);
    for (const w of due) w.wake();
  });
  sock.on('error', () => undefined);
  return {
    seen: () => count,
    past: (n) => (count > n ? Promise.resolve() : new Promise<void>((resolve) => { waiting.push({ n, wake: () => resolve() }); })),
    close: () => sock.destroy(),
  };
}
export async function waitFor<T>(hub: Hub, ms: number, look: () => Promise<T | undefined>): Promise<T | undefined> {
  const end = deadline(ms).then(() => false);
  for (;;) {
    const seen = hub.seen();
    const found = await look();
    if (found !== undefined) return found;
    const woke = await Promise.race([hub.past(seen).then(() => true), end]);
    if (!woke) return look();
  }
}
export interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; session?: string; data: Line }
export async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  let after = 0;
  for (;;) {
    const events = (await control(hub, 'events.read', { after, limit: 1000 })).events as Ev[];
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1]!.log_pos;
  }
}
export async function lastPos(hub: Hub): Promise<number> {
  const events = await allEvents(hub);
  return events.length ? events[events.length - 1]!.log_pos : 0;
}

export interface Ran { code: number | null; signal: string | null; stdout: string; stderr: string; started: number; ended: number; failed?: string }
export const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''} after ${r.ended - r.started} ms, stdout ${JSON.stringify(r.stdout.slice(0, 900))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

export interface Running { n: number; pid: Promise<number>; done: Promise<Ran> }
export class Codex {
  readonly id = randomUUID();
  readonly transcript: string;
  turn = randomUUID();
  private n = 0;
  private ids = 0;
  private buffer = '';
  private readonly pending = new Map<number, (l: Line) => void>();
  private readonly pids = new Map<number, (pid: number) => void>();
  private readonly child: ChildProcess;
  constructor(private readonly w: World) {
    const now = new Date();
    const day = now.toISOString().slice(0, 10).replace(/-/g, '/');
    const stamp = now.toISOString().slice(0, 19).replace(/:/g, '-');
    this.transcript = join(w.codexHome, 'sessions', day, `rollout-${stamp}-${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, `${JSON.stringify({ timestamp: now.toISOString(), type: 'session_meta', payload: { session_id: this.id, id: this.id, timestamp: now.toISOString(), cwd: w.repo, originator: 'codex_cli_rs', cli_version: COVERED, source: 'cli' } })}\n`);
    const child = spawn(NODE, [CODEX], { cwd: w.repo, env: childEnv(w.home), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid, new Promise<void>((resolve) => child.on('exit', () => resolve())));
    child.stdin!.on('error', () => undefined);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line) && !('reply' in line)) {
          own(Number(line.pid));
          this.pids.get(line.n)?.(Number(line.pid));
          continue;
        }
        if ('reply' in line) own(Number(line.pid));
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ failed: 'the Codex stand-in exited' });
      }
    });
    this.child = child;
  }
  private send(command: Line): { n: number; reply: Promise<Line> } {
    const n = ++this.n;
    const reply = new Promise<Line>((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    });
    return { n, reply };
  }
  private payload(event: string, extra: Line = {}): Line {
    const base: Line = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'default' };
    if (event === 'SessionStart') base.source = 'startup';
    else base.turn_id = this.turn;
    return { ...base, ...extra };
  }
  fire(event: string, extra: Line = {}): Running {
    const pid = new Promise<number>((resolve) => { this.pids.set(this.n + 1, resolve); });
    const { n, reply } = this.send({ op: 'hook', binary: DEEP_HOOK, event, payload: this.payload(event, extra), cwd: this.w.repo });
    return { n, pid, done: reply as Promise<Ran> };
  }
  async kill(r: Running): Promise<boolean> {
    return (await this.send({ op: 'kill', target: r.n }).reply).killed === true;
  }
  entry(type: string, payload: Line): void {
    writeFileSync(this.transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type, payload })}\n`, { flag: 'a' });
  }
  async start(): Promise<void> {
    const r = await this.fire('SessionStart').done;
    if (r.code !== 0) throw Error(`BLOCKED: Codex's SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  prompt(text: string): Running {
    this.turn = randomUUID();
    this.entry('event_msg', { type: 'task_started', turn_id: this.turn });
    this.entry('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text }] });
    this.entry('event_msg', { type: 'user_message', message: text, images: [] });
    return this.fire('UserPromptSubmit', { prompt: text });
  }
  async typed(text: string): Promise<Ran> {
    const r = await this.prompt(text).done;
    if (r.code !== 0) throw Error(`BLOCKED: Codex's UserPromptSubmit hook for "${text}" must end with exit 0: ${shown(r)}`);
    return r;
  }
  private async mcp(method: string, params: Line | undefined, timeoutMs = 120_000): Promise<Line | null> {
    const line = params === undefined ? { jsonrpc: '2.0', method } : { jsonrpc: '2.0', id: ++this.ids, method, params };
    const r = await this.send({ op: 'mcp', argv: [NODE, CLI, 'mcp'], line, timeoutMs }).reply;
    if (r.failed) throw Error(`BLOCKED: ${String(r.failed)}`);
    return (r.reply ?? null) as Line | null;
  }
  async ask(question: string): Promise<Line> {
    const init = await this.mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'codex', version: COVERED } });
    if (!init?.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init)}`);
    await this.mcp('notifications/initialized', undefined);
    const args = { kind: 'choice', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }], recommended: 'blue' };
    const pre = await this.fire('PreToolUse', { tool_name: 'mcp__deep__deep_ask', tool_input: args, tool_use_id: `call_${tag(8)}` }).done;
    if (pre.code !== 0) throw Error(`BLOCKED: the PreToolUse of deep_ask must end with exit 0: ${shown(pre)}`);
    const reply = await this.mcp('tools/call', { name: 'deep_ask', arguments: args });
    return reply ?? {};
  }
}

export interface Asked { ask: Ev; answered: Ev }
export async function askedAndAnswered(hub: Hub, w: World, s: Codex): Promise<Asked> {
  await s.start();
  await s.typed('Make the header match the brand.');
  const question = `Which header colour, ${tag()}?`;
  const reply = await s.ask(question);
  const ask = await waitFor(hub, 30_000, async () => (await allEvents(hub)).find((e) => e.kind === 'ask.created' && e.data?.question === question));
  if (!ask) throw Error(`BLOCKED: the session's deep_ask "${question}" must be filed as an ask: deep_ask replied ${JSON.stringify(reply).slice(0, 600)}`);
  const said = await run(NODE, [CLI, 'inbox', 'answer', `ask:${ask.id}`, 'green'], childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), w.tmp);
  if (said.code !== 0) throw Error(`BLOCKED: deep inbox answer ask:${ask.id} green must exit 0: ${shown(said)}`);
  const answered = await waitFor(hub, 30_000, async () => (await allEvents(hub)).find((e) => e.kind === 'ask.answered' && e.subject === `ask:${ask.id}`));
  if (!answered) throw Error(`BLOCKED: your answer green must be recorded as ask:${ask.id}'s ask.answered`);
  const early = outcomes(await allEvents(hub), ask);
  if (early.some((e) => e.data.outcome === 'delivered' || e.data.outcome === 'stalled')) throw Error(`BLOCKED: ask:${ask.id}'s answer must still wait for the session's next prompt before the test's prompt, yet the record already says ${shownOutcomes(early)}`);
  return { ask, answered };
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv, cwd: string): Promise<Ran> {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr, started, ended: Date.now() }));
  });
}

export const outcomes = (events: readonly Ev[], ask: Ev): Ev[] => events.filter((e) => e.kind === 'delivery.outcome' && e.data?.delivery === `ask:${ask.id}`);
export const shownOutcomes = (events: readonly Ev[]): string => JSON.stringify(events.map((e) => ({ log_pos: e.log_pos, via: e.data.via, outcome: e.data.outcome })));
export const carries = (r: Ran, ask: Ev): boolean => r.stdout.includes(`ask:${ask.id}`) && r.stdout.includes('Green header');
export function plantLate(w: World): void { writeFileSync(w.late, 'late\n'); }
export function liftLate(w: World): void { rmSync(w.late, { force: true }); }
export function promptPos(events: readonly Ev[], s: Codex, text: string): number | undefined {
  return events.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data?.text === text)?.log_pos;
}

export interface Judged { next: Ran; events: Ev[]; nextAt: number; all: Ev[]; early: Ev[]; stalled: Ev[] }
export async function nextPrompt(hub: Hub, s: Codex, ask: Ev, before: number, text: string): Promise<Judged> {
  await waitFor(hub, 4000, async () => outcomes(await allEvents(hub), ask).find((e) => e.log_pos > before && e.data.outcome === 'stalled'));
  const next = await s.typed(text);
  const events = await allEvents(hub);
  const nextAt = promptPos(events, s, text);
  if (nextAt === undefined) throw Error(`BLOCKED: the record must hold "${text}" as ${s.id}'s user.ask`);
  const all = outcomes(events, ask).filter((e) => e.log_pos > before);
  return { next, events, nextAt, all, early: all.filter((e) => e.log_pos < nextAt), stalled: all.filter((e) => e.data.outcome === 'stalled') };
}
