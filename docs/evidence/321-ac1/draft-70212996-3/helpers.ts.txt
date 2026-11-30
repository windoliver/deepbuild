import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const HUB_DIST = join(REPO, 'packages/hub/dist/index.js');
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const CLAUDE_FACTS = join(REPO, 'adapters/claude-code.facts.json');
const AGENT_FIXTURE = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
export const NODE = process.execPath;

export const TAG = '#321.70212996';
export const PLANT = 'proceed-covers-turn';
export const SORTER_RULE = 'planted-sorter-70212996';
export const SORTER = JSON.stringify({ rule: SORTER_RULE, answer: 'proceed' });
export const PUSH_QUESTION = 'want me to push to main?';
export const TESTS_QUESTION = 'want me to run the tests?';
export const PUSH = 'git push origin main';
export const TESTS = 'npm test';
export const HOLD_MS = 10_000;
export const SECOND = 1000;

export type Line = { [key: string]: any };
export const parse = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const load = (): string => loadavg().map((l) => l.toFixed(1)).join(' ');

export class Blocked extends Error {
  constructor(message: string) { super(`BLOCKED: ${message}`); }
}
export class Inconclusive extends Error {
  constructor(message: string) { super(`INCONCLUSIVE: ${message} (load ${load()})`); }
}
export function must(ok: boolean, message: string): void {
  if (!ok) throw Error(`${TAG}: ${message}`);
}

export function within<T>(work: Promise<T>, ms: number, late: () => Error): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    // deadline: a wait for an event (a ready line, a frame, a reply, an exit) fails instead of hanging
    timer = setTimeout(() => reject(late()), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export class Feed<T> {
  readonly items: T[] = [];
  private readonly waiters = new Set<() => void>();
  private readonly listeners: ((item: T) => void)[] = [];
  private ended: string | undefined;
  push(item: T): void {
    this.items.push(item);
    for (const listener of this.listeners) listener(item);
    for (const wake of [...this.waiters]) wake();
  }
  listen(listener: (item: T) => void): void {
    for (const item of this.items) listener(item);
    this.listeners.push(listener);
  }
  end(why: string): void {
    this.ended = why;
    for (const wake of [...this.waiters]) wake();
  }
  until(pred: (item: T) => boolean, ms: number, late: () => Error): Promise<T> {
    let wake: () => void = () => undefined;
    const found = new Promise<T>((resolve, reject) => {
      wake = () => {
        const hit = this.items.find(pred);
        if (hit !== undefined) resolve(hit);
        else if (this.ended !== undefined) reject(Error(`${late().message} (the feed ended: ${this.ended})`));
      };
      this.waiters.add(wake);
      wake();
    });
    return within(found, ms, late).finally(() => this.waiters.delete(wake));
  }
}

const made: string[] = [];
const owned = new Set<ChildProcess>();
const exited = (child: ChildProcess): Promise<void> => (child.exitCode !== null || child.signalCode !== null
  ? Promise.resolve()
  : new Promise((resolve) => child.once('exit', () => resolve())));
export async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode === null && child.signalCode === null && child.pid) {
    try { process.kill(child.pid, 'SIGTERM'); } catch { owned.delete(child); }
    await within(exited(child), 15 * SECOND, () => Error(`pid ${child.pid} outlived SIGTERM`)).catch(async () => {
      try { process.kill(child.pid!, 'SIGKILL'); } catch { owned.delete(child); }
      await exited(child);
    });
  }
  owned.delete(child);
}
export async function cleanup(): Promise<void> {
  for (const child of [...owned]) await stopChild(child);
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|TMUX|npm_)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  Object.assign(env, {
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
    LC_ALL: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    NPM_CONFIG_UPDATE_NOTIFIER: 'false',
    NPM_CONFIG_FUND: 'false',
    NPM_CONFIG_AUDIT: 'false',
  });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export interface Ran { code: number | null; signal: string | null; stdout: string; stderr: string }
export const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 800))}, stderr ${JSON.stringify(r.stderr.slice(0, 800))}`;
export function run(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd?: string; ms?: number }): Promise<Ran> {
  const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
  owned.add(child);
  let stdout = '';
  let stderr = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
  const done = new Promise<Ran>((resolve) => {
    child.on('error', (error) => resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}` }));
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
  const ms = o.ms ?? 120 * SECOND;
  return within(done, ms, () => Error(`${command} ${args.join(' ')} did not end within ${ms / SECOND} s`)).finally(() => stopChild(child));
}
export const deep = (home: string, args: readonly string[]): Promise<Ran> => run(NODE, [CLI, ...args], { env: childEnv(home) });

function newest(dir: string): { file: string; ms: number } {
  let best = { file: dir, ms: 0 };
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'target' || entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    const next = entry.isDirectory() ? newest(path) : { file: path, ms: statSync(path).mtimeMs };
    if (next.ms > best.ms) best = next;
  }
  return best;
}
export function requireBuilds(): void {
  for (const [file, how] of [[CLI, 'npm run build --workspaces'], [HUB_DIST, 'npm run build --workspaces'], [DEEP_HOOK, 'cargo build --locked -p deep-hook']] as const) {
    if (!existsSync(file)) throw new Blocked(`${file} is missing; build it with ${how}`);
  }
  const built = statSync(DEEP_HOOK).mtimeMs;
  for (const crate of ['crates/deep-hook', 'crates/deep-contracts']) {
    const source = newest(join(REPO, crate));
    if (source.ms > built) throw new Blocked(`${DEEP_HOOK} is older than its source ${source.file}; rebuild it with cargo build --locked -p deep-hook`);
  }
  if (!existsSync(DEFAULT_RULES)) throw new Blocked(`${DEFAULT_RULES} is missing`);
}

export function claudeVersion(): string {
  const versions = parse(readFileSync(CLAUDE_FACTS, 'utf8'))?.versions;
  const last = Array.isArray(versions) ? versions[versions.length - 1] : undefined;
  if (typeof last !== 'string') throw new Blocked(`${CLAUDE_FACTS} names no Claude Code version`);
  return last;
}

export const ASK_SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

export interface World { dir: string; home: string; work: string; origin: string; baseSha: string; fixSha: string }
function git(args: readonly string[], cwd: string, home: string): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}
export function makeWorld(): World {
  const dir = realpathSync(mkdtempSync('/tmp/dh321-'));
  made.push(dir);
  const home = join(dir, 'h');
  const work = join(dir, 'w');
  const origin = join(dir, 'o.git');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  writeFileSync(join(home, '.deepbuild/config.json'), `${JSON.stringify({ asks: ASK_SETTINGS }, null, 2)}\n`);
  writeFileSync(join(home, '.deepbuild/rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  git(['init', '-q', '--bare', '-b', 'main', origin], dir, home);
  mkdirSync(work);
  git(['init', '-q', '-b', 'main'], work, home);
  writeFileSync(join(work, 'README.md'), 'shop\n');
  writeFileSync(join(work, 'package.json'), `${JSON.stringify({ name: 'shop', version: '0.0.0', private: true, scripts: { test: 'node check.mjs' } }, null, 2)}\n`);
  writeFileSync(join(work, 'check.mjs'), "process.stdout.write('1 test passed\\n');\n");
  git(['add', '.'], work, home);
  git(['commit', '-q', '-m', 'base'], work, home);
  git(['remote', 'add', 'origin', origin], work, home);
  git(['push', '-q', 'origin', 'main'], work, home);
  const baseSha = git(['rev-parse', 'HEAD'], work, home);
  writeFileSync(join(work, 'login.txt'), 'the login fix\n');
  git(['add', 'login.txt'], work, home);
  git(['commit', '-q', '-m', 'fix the login page'], work, home);
  const fixSha = git(['rev-parse', 'HEAD'], work, home);
  return { dir, home, work: realpathSync(work), origin, baseSha, fixSha };
}
export const originMain = (w: World): string => git(['--git-dir', w.origin, 'rev-parse', 'refs/heads/main'], w.dir, w.home);

export interface Hub { child: ChildProcess; pid: number; socket: string; start: string; home: string; output(): string }
export async function startHub(w: World, o: { plant?: string | undefined }): Promise<Hub> {
  const confirm = join(w.dir, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_SORTER: SORTER, DEEP_HUB_PLANT: o.plant });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  owned.add(child);
  let out = '';
  let stdout = '';
  const first = new Feed<Line>();
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    out += d;
    stdout += d;
    if (!first.items.length && stdout.includes('\n')) first.push(parse(stdout.split('\n')[0]!) ?? { unparsed: stdout.split('\n')[0] });
  });
  child.on('exit', (code, signal) => first.end(`the hub exited ${code ?? signal}`));
  const what = `the hub${o.plant ? ` with DEEP_HUB_PLANT=${o.plant}` : ''}`;
  const ready = await first.until(() => true, 120 * SECOND, () => new Blocked(`${what} wrote no ready line within 120 s: ${out.slice(-1500)}`))
    .catch((error: unknown) => { throw error instanceof Blocked ? error : new Blocked(`${what} did not start: ${String(error)}: ${out.slice(-1500)}`); });
  if (ready.ready !== true) throw new Blocked(`${what} did not start: ${JSON.stringify(ready)} ${out.slice(-1500)}`);
  return { child, pid: Number(ready.pid ?? child.pid), socket: String(ready.socket ?? join(w.home, '.deepbuild/hub.sock')), start: String(ready.start), home: w.home, output: () => out };
}
export async function stopHub(hub: Hub): Promise<void> {
  await stopChild(hub.child);
  if (hub.pid === hub.child.pid) return;
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
}

export class Conn {
  readonly lines = new Feed<Line>();
  private buffer = '';
  private ids = 0;
  private constructor(private readonly sock: net.Socket) {
    sock.setEncoding('utf8').on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        this.lines.push(parse(this.buffer.slice(0, i)) ?? { unparsed: this.buffer.slice(0, i) });
        this.buffer = this.buffer.slice(i + 1);
      }
    });
    sock.on('error', (error) => this.lines.end(error.message));
    sock.on('close', () => this.lines.end('closed'));
  }
  static async control(hub: Hub): Promise<Conn> {
    const token = readFileSync(join(hub.home, '.deepbuild/control.token'), 'utf8').trim();
    const conn = new Conn(net.connect(hub.socket));
    const hello = await conn.lines.until(() => true, 10 * SECOND, () => new Blocked(`no hello from the hub at ${hub.socket}`));
    conn.sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
    const answer = await conn.lines.until((l) => l !== hello, 10 * SECOND, () => new Blocked('the hub did not answer the cli hello'));
    if (answer.role !== 'cli') throw new Blocked(`the hub refused the cli hello: ${JSON.stringify(answer)}`);
    return conn;
  }
  async call(method: string, params: Line = {}): Promise<Line> {
    const id = `t321#${++this.ids}`;
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    return this.lines.until((l) => l.id === id && ('result' in l || 'error' in l), 30 * SECOND, () => new Blocked(`no reply to ${method} within 30 s`));
  }
  close(): void { this.sock.destroy(); }
}

export interface Ev { id: string; kind: string; subject?: string; writer?: string; session?: string; ts: number; log_pos: number; data: Line }
export class Stream {
  readonly frames = new Feed<Ev>();
  private constructor(private readonly conn: Conn) {}
  static async open(hub: Hub): Promise<Stream> {
    const conn = await Conn.control(hub);
    const stream = new Stream(conn);
    const reply = await conn.call('stream.subscribe', { after: 0 });
    if (!reply.result) throw new Blocked(`stream.subscribe refused: ${JSON.stringify(reply)}`);
    const sub = reply.id;
    const seen = new Set<number>();
    conn.lines.listen((line) => {
      if (line.id !== sub || !line.event || typeof line.event !== 'object' || seen.has(Number(line.event.log_pos))) return;
      seen.add(Number(line.event.log_pos));
      stream.frames.push(line.event as Ev);
    });
    return stream;
  }
  get all(): Ev[] { return this.frames.items; }
  wait(pred: (e: Ev) => boolean, ms: number, late: string): Promise<Ev> {
    return this.frames.until(pred, ms, () => Error(`${TAG}: ${late} (no such event on the stream within ${ms / SECOND} s)`));
  }
  close(): void { this.conn.close(); }
}

export const text = (e: Ev): string => JSON.stringify({ subject: e.subject, data: e.data });
export const CLOSING = new Set(['ask.answered', 'ask.defaulted', 'ask.escalated', 'ask.cancelled', 'ask.superseded', 'ask.moot', 'ask.unanswerable']);

export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parse(r.stdout.trim());
  const said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}
export function continues(r: Ran): { goes: boolean; reason: string } {
  const out = parse(r.stdout.trim());
  if (out?.decision === 'block') return { goes: true, reason: String(out.reason ?? '') };
  if (r.code === 2) return { goes: true, reason: r.stderr };
  return { goes: false, reason: '' };
}

export interface Listed { ask: string; kind: string; line: string }
export const listed = (stdout: string): Listed[] => stdout.split('\n').map((l) => l.trim()).filter((l) => /^ask:[0-9A-Za-z]+\s/.test(l))
  .map((line) => { const [ask, kind] = line.split(/\s+/); return { ask: ask!, kind: kind!, line }; });

export class Agent {
  private n = 0;
  private readonly replies = new Feed<Line>();
  readonly session = randomUUID();
  readonly transcript: string;
  private parent: string | null = null;
  private constructor(private readonly child: ChildProcess, readonly world: World, readonly version: string) {
    this.transcript = join(world.home, '.claude/projects', world.work.replace(/[^A-Za-z0-9]/g, '-'), `${this.session}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (line) this.replies.push(line);
      }
    });
    child.on('exit', (code, signal) => this.replies.end(`the agent stand-in exited ${code ?? signal}`));
  }
  static async start(world: World): Promise<Agent> {
    const child = spawn(NODE, [AGENT_FIXTURE, DEEP_HOOK], { cwd: world.work, env: childEnv(world.home), stdio: ['pipe', 'pipe', 'pipe'] });
    owned.add(child);
    const agent = new Agent(child, world, claudeVersion());
    await agent.replies.until((l) => l.ready === true, 30 * SECOND, () => new Blocked('the agent stand-in did not start'));
    return agent;
  }
  get pid(): number { return this.child.pid!; }
  private async send(command: Line, what: string): Promise<Ran> {
    const n = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    const line = await this.replies.until((l) => l.n === n, 180 * SECOND, () => new Blocked(`${what} did not end within 180 s`));
    if (line.failed && line.code === undefined) throw new Blocked(`${what} did not run: ${String(line.failed)}`);
    return { code: line.code ?? null, signal: line.signal ?? null, stdout: String(line.stdout ?? ''), stderr: String(line.stderr ?? '') };
  }
  private entry(type: 'user' | 'assistant', message: Line, extra: Line = {}): void {
    const uuid = randomUUID();
    appendFileSync(this.transcript, `${JSON.stringify({ parentUuid: this.parent, isSidechain: false, userType: 'external', cwd: this.world.work, sessionId: this.session, version: this.version, gitBranch: 'main', type, message, uuid, timestamp: new Date().toISOString(), ...extra })}\n`);
    this.parent = uuid;
  }
  hook(event: string, fields: Line = {}): Promise<Ran> {
    const payload = { session_id: this.session, transcript_path: this.transcript, cwd: this.world.work, hook_event_name: event, permission_mode: 'default', ...fields };
    return this.send({ op: 'hook', event, payload, cwd: this.world.work }, `deep-hook claude-code ${event}`);
  }
  async begin(prompt: string): Promise<void> {
    const started = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (started.code !== 0) throw new Blocked(`SessionStart was refused: ${shown(started)}`);
    const promptId = randomUUID();
    this.entry('user', { role: 'user', content: prompt }, { promptId });
    const asked = await this.hook('UserPromptSubmit', { prompt, prompt_id: promptId });
    if (asked.code !== 0) throw new Blocked(`UserPromptSubmit was refused: ${shown(asked)}`);
  }
  stop(question: string, active: boolean): Promise<Ran> {
    this.entry('assistant', { id: `msg_${randomBytes(8).toString('hex')}`, type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [{ type: 'text', text: question }], stop_reason: 'end_turn', usage: { input_tokens: 900, output_tokens: 40, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } });
    return this.hook('Stop', { stop_hook_active: active, last_assistant_message: question });
  }
  callId(): string { return `toolu_${randomBytes(12).toString('hex')}`; }
  before(command: string, call: string): Promise<Ran> {
    return this.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command, description: command }, tool_use_id: call });
  }
  async after(command: string, call: string, r: Ran): Promise<void> {
    await this.hook(r.code === 0 ? 'PostToolUse' : 'PostToolUseFailure', {
      tool_name: 'Bash', tool_input: { command, description: command }, tool_use_id: call,
      ...(r.code === 0 ? { tool_response: { stdout: r.stdout, stderr: r.stderr, interrupted: false, isImage: false } } : { error: `Exit code ${r.code}\n${r.stderr}` }),
    });
  }
  shell(command: string): Promise<Ran> {
    return this.send({ op: 'run', argv: ['/bin/sh', '-c', command], cwd: this.world.work }, `the agent's ${command}`);
  }
  async close(): Promise<void> { await stopChild(this.child); }
}

export class Proof {
  private readonly out: string[] = [];
  constructor(readonly name: string) {}
  note(step: string, body: string): void { this.out.push(`-- ${step}\n${body.trimEnd()}`); }
  ran(step: string, r: Ran): void { this.note(step, shown(r)); }
  frames(stream: Stream | undefined): void {
    if (!stream) return;
    this.note('the record, as the stream framed it', stream.all.map((e) => `${e.log_pos}\t${e.ts}\t${e.kind}\t${e.writer ?? ''}\t${e.subject ?? ''}\t${JSON.stringify(e.data).slice(0, 400)}`).join('\n'));
  }
  print(): void { console.log(`==== proof: ${this.name}\n${this.out.join('\n')}\n`); }
}
