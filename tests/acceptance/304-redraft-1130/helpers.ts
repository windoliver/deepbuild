import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(process.env.DEEP_BIN_DIR || join(REPO, 'target', 'debug'), 'deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const COVERED = (() => {
  const versions = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions;
  return versions[versions.length - 1]!;
})();

export const DEFAULTS_ID = '#304.0ec8d962';
export const MODES_ID = '#304.dfd8896b';

export type Line = { [key: string]: any };
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};

export class Inconclusive extends Error {}

export function timeUp(ms: number): Promise<void> {
  // deadline: raced against the event a wait needs, or spaced between two reads of the record, which announces nothing; every wait ends at its limit
  return new Promise((done) => { setTimeout(done, ms).unref(); });
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/d304r-'));
  made.push(dir);
  return dir;
}

const owned = new Set<number>();
const own = (pid: number | undefined): void => { if (pid) owned.add(pid); };
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') return false;
  }
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}
function signal(pid: number, name: NodeJS.Signals): void {
  try { process.kill(pid, name); } catch { return; }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) signal(pid, 'SIGCONT');
  for (const pid of owned) signal(pid, 'SIGTERM');
  const until = Date.now() + 15_000;
  while ([...owned].some(alive) && Date.now() < until) await timeUp(50);
  for (const pid of owned) if (alive(pid)) signal(pid, 'SIGKILL');
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
const LINE_VALUES = ['REPO', 'OUT'];
export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key === 'NODE_OPTIONS' || BILLING.includes(key) || LINE_VALUES.includes(key)) continue;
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

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; ms: number; timedOut: boolean }
export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; input?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a program that never ends is stopped by its PID, so its caller gets an answer
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? 60_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}`, ms: performance.now() - t0, timedOut }); });
    child.on('close', (code, sig) => { clearTimeout(timer); resolve({ code, signal: sig, stdout, stderr, ms: performance.now() - t0, timedOut }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
export const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', stopped at its limit' : ''}, stdout ${JSON.stringify(r.stdout.slice(0, 500))}, stderr ${JSON.stringify(r.stderr.slice(0, 500))}`;

export function must(ok: boolean, message: string): void {
  expect(ok, message).toBe(true);
}

export function blockedWithoutBuilds(): void {
  if (!existsSync(DEEP_HOOK)) throw Error(`BLOCKED: no deep-hook at ${DEEP_HOOK}; build it (cargo build -p deep-hook) or name its folder in DEEP_BIN_DIR`);
  if (!existsSync(CLI)) throw Error(`BLOCKED: no deep CLI at ${CLI}; build it (npm run build --workspaces)`);
}

export function git(cwd: string, args: string[], home: string): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

export interface Guard { match: string; scope: string; mode: 'watch' | 'warn' | 'block'; reason: string; next_step: string; fail_closed: boolean }
export interface Call { tool_name: string; tool_input: Line; cwd?: string }
export interface Pair { planted: Call; twin: Call }
export interface Shipped { v: number; entries: Record<string, Guard>; proofs: Record<string, Pair | Pair[]> }
export const shipped = (): Shipped => JSON.parse(readFileSync(DEFAULT_RULES, 'utf8')) as Shipped;
export const failClosedDefaults = (): string[] => Object.entries(shipped().entries).filter(([, e]) => e.fail_closed === true).map(([name]) => name);
export function pairsOf(name: string): Pair[] {
  const given: unknown = shipped().proofs[name];
  const list: unknown[] = Array.isArray(given) ? given : given ? [given] : [];
  return list.filter((p): p is Pair => typeof p === 'object' && p !== null && 'planted' in p && 'twin' in p);
}
export const bash = (command: string): Call => ({ tool_name: 'Bash', tool_input: { command, description: command.slice(0, 40) } });
export const labelOf = (c: Call): string => (c.tool_name === 'Bash' ? String(c.tool_input.command) : `${c.tool_name} ${JSON.stringify(c.tool_input)}`);

export interface World { tmp: string; home: string; root: string; repo: string; worktree: string; work: string; confirm: string }
export function makeWorld(): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const defaults = shipped();
  writeFileSync(join(root, 'proofs.json'), `${JSON.stringify({ v: 1, proofs: defaults.proofs }, null, 2)}\n`);
  writeFileSync(join(root, 'rules.json'), `${JSON.stringify({ v: defaults.v, entries: defaults.entries }, null, 2)}\n`);
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(join(home, '.claude', 'settings.json'), '{}\n');
  const repo = join(tmp, 'shop');
  mkdirSync(join(repo, 'src'), { recursive: true });
  writeFileSync(join(repo, 'README.md'), '# shop\n');
  writeFileSync(join(repo, 'src', 'cart.js'), 'export const total = (items) => items.reduce((sum, i) => sum + i.price, 0);\n');
  git(repo, ['init', '-q', '-b', 'main'], tmp);
  git(repo, ['add', '.'], tmp);
  git(repo, ['commit', '-q', '-m', 'base'], tmp);
  const worktree = join(tmp, 'shop-other');
  git(repo, ['worktree', 'add', '-q', '-b', 'other', worktree], tmp);
  const work = join(tmp, 'work');
  mkdirSync(work);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  return { tmp, home, root, repo, worktree, work, confirm };
}

export interface Hub { pid: number; socket: string; root: string; child: ChildProcess; exit: Promise<void>; stderr: () => string }
export async function startHub(w: World, plant?: string): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_PLANT: plant, DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_DEEP_HOOK: DEEP_HOOK });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((done) => child.on('exit', () => done()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((done) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) done(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    timeUp(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) {
    if (plant && /names no planted program/.test(err)) throw Error(`BLOCKED: the hub lists no plant ${plant} (DEEP_HUB_PLANT=${plant}): ${err.slice(-300)}`);
    throw Error(`BLOCKED: \`deep hub run\`${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''} did not start: ${err.slice(-1500)}`);
  }
  own(Number(ready.pid));
  return { pid: Number(ready.pid), socket: String(ready.socket), root: w.root, child, exit, stderr: () => err };
}
export function freeze(hub: Hub): void {
  process.kill(hub.pid, 'SIGSTOP');
  const state = execFileSync('ps', ['-o', 'stat=', '-p', String(hub.pid)], { encoding: 'utf8' });
  if (!/T/.test(state)) throw Error(`BLOCKED: the hub ${hub.pid} did not stop on SIGSTOP (state ${state.trim()})`);
}

export function control(hub: Hub, method: string, params: Line, timeoutMs = 30_000): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a hub that never replies fails the read instead of hanging the test
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`no reply to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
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
        } else if (step === 2 && line?.id === 1) {
          clearTimeout(timer);
          sock.destroy();
          if (line.error) reject(Error(`${method} refused: ${JSON.stringify(line.error)}`));
          else resolve(line.result as Line);
        }
      }
    });
  });
}
export interface Ev { id: string; kind: string; log_pos: number; session?: string; subject?: string; data: Line }
export async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    const events = (typeof read.events === 'string' ? JSON.parse(read.events) : read.events) as Ev[];
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1]!.log_pos;
  }
}
export async function eventWhere(hub: Hub, pick: (e: Ev) => boolean, limitMs: number): Promise<Ev | undefined> {
  const until = Date.now() + limitMs;
  for (;;) {
    const found = (await allEvents(hub)).find(pick);
    if (found || Date.now() > until) return found;
    await timeUp(200);
  }
}
export async function toolBefore(hub: Hub, callId: string, label: string): Promise<Ev> {
  const before = await eventWhere(hub, (e) => e.kind === 'tool.before' && e.data?.call === callId, 30_000);
  if (!before) throw new Inconclusive(`the record holds no tool.before for \`${label}\` (${callId}) 30 s after its hook: the hub never took the call`);
  if (before.data.late === true) throw new Inconclusive(`the hub acknowledged \`${label}\` too late, so deep-hook ruled it alone (tool.before marked late)`);
  return before;
}

export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}
export const contextOf = (r: Ran): string => {
  const ctx: unknown = parseObject(r.stdout.trim())?.hookSpecificOutput?.additionalContext;
  return typeof ctx === 'string' ? ctx : '';
};
export const told = (r: Ran): string => `${r.stdout}\n${r.stderr}`;
export const gateRanOut = (r: Ran): boolean => /in time\. Run it again\./.test(r.stderr);

let calls = 0;
const assistant = (content: Line[]): Line => ({ type: 'assistant', message: { model: 'claude-sonnet-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: 'tool_use', usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
export interface Called { id: string; label: string; ran: Ran }
export class Session {
  readonly id = randomUUID();
  readonly cwd: string;
  readonly transcript: string;
  private promptId: string | undefined;
  private parent: string | null = null;
  private turn = 0;
  constructor(readonly w: World) {
    this.cwd = w.repo;
    this.transcript = join(w.home, '.claude', 'projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
  }
  private entry(value: Line): void {
    const uuid = randomUUID();
    writeFileSync(this.transcript, `${JSON.stringify({ parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: 'main' })}\n`, { flag: 'a' });
    this.parent = uuid;
  }
  hook(event: string, fields: Line = {}, cwd = this.cwd): Promise<Ran> {
    const body: Line = { session_id: this.id, transcript_path: this.transcript, cwd, hook_event_name: event, permission_mode: 'default', ...(this.promptId && event !== 'SessionStart' ? { prompt_id: this.promptId } : {}), ...fields };
    return run(DEEP_HOOK, ['claude-code', event], { cwd, env: childEnv(this.w.home, { CLAUDECODE: '1', CLAUDE_PROJECT_DIR: this.w.repo }), input: JSON.stringify(body), timeoutMs: 150_000 });
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-sonnet-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  async typed(text: string): Promise<void> {
    this.promptId = randomUUID();
    this.turn += 1;
    this.entry({ promptId: this.promptId, type: 'user', message: { role: 'user', content: text }, turnPosition: { promptIndex: 0, turnIndex: this.turn }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
    const r = await this.hook('UserPromptSubmit', { prompt: text });
    if (r.code !== 0) throw Error(`BLOCKED: the UserPromptSubmit hook of the prompt you typed must end with exit 0: ${shown(r)}`);
  }
  async call(call: Call, o: { after: boolean }): Promise<Called> {
    const id = `toolu_${randomBytes(10).toString('hex')}${++calls}`;
    this.entry(assistant([{ type: 'tool_use', id, name: call.tool_name, input: call.tool_input }]));
    const cwd = call.cwd ?? this.cwd;
    const ran = await this.hook('PreToolUse', { tool_name: call.tool_name, tool_input: call.tool_input, tool_use_id: id }, cwd);
    if (decision(ran) === 'allow' && o.after) {
      const response = { stdout: '', stderr: '', interrupted: false, isImage: false };
      this.entry({ promptId: this.promptId, type: 'user', message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: JSON.stringify(response) }] }, toolUseResult: response });
      await this.hook('PostToolUse', { tool_name: call.tool_name, tool_input: call.tool_input, tool_use_id: id, tool_response: response, duration_ms: 40 }, cwd);
    }
    return { id, label: labelOf(call), ran };
  }
}

export async function personAsked(hub: Hub, s: Session, words: string): Promise<void> {
  const asked = await eventWhere(hub, (e) => e.kind === 'user.ask' && (e.session === s.id || String(e.subject ?? '').includes(s.id)) && String(e.data?.text ?? '').includes(words), 60_000);
  if (!asked) throw Error(`BLOCKED: the record holds no user.ask for the prompt you typed, "${words}", 60 s after its hook`);
  if (asked.data.from !== 'person') throw Error(`BLOCKED: the prompt you typed, "${words}", was recorded as from ${JSON.stringify(asked.data.from)}, not from a person, so the world this test needs is not built: ${JSON.stringify(asked.data).slice(0, 300)}`);
}

export function filled(w: World, hub: Hub, c: Call): Call {
  const fill = (v: unknown): unknown => typeof v === 'string'
    ? v.replaceAll('{repo}', w.repo).replaceAll('{home}', w.home).replaceAll('{work}', w.work).replaceAll('{worktree}', w.worktree).replaceAll('{hub_pid}', String(hub.pid))
    : Array.isArray(v) ? v.map(fill) : typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v;
  return fill(c) as Call;
}

export function guardFile(w: World, name: string, guard: Guard, pair: Pair): string {
  const path = join(w.tmp, `${name}-${guard.mode}.json`);
  writeFileSync(path, `${JSON.stringify({ v: 1, entries: { [name]: guard }, proofs: { [name]: pair } }, null, 2)}\n`);
  return path;
}
const OUTSIDE_THIS_TREE = '"$@" > "$0.out" 2> "$0.err"; echo $? > "$0.tmp"; mv "$0.tmp" "$0.code"';
export async function guardAdd(w: World, file: string): Promise<Ran> {
  const out = join(w.tmp, `guard-add-${randomUUID()}`);
  const t0 = performance.now();
  const started = await run('/bin/sh', ['-c', '/bin/sh -c "$0" "$@" < /dev/null > /dev/null 2>&1 & echo $!', OUTSIDE_THIS_TREE, out, NODE, CLI, 'guard', 'add', file], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 10_000 });
  own(Number(started.stdout.trim()) || undefined);
  const until = Date.now() + 120_000;
  while (!existsSync(`${out}.code`) && Date.now() < until) await timeUp(50);
  const read = (path: string): string => (existsSync(path) ? readFileSync(path, 'utf8') : '');
  const code = read(`${out}.code`).trim();
  return { code: code === '' ? null : Number(code), signal: null, stdout: read(`${out}.out`), stderr: `${started.stderr}${read(`${out}.err`)}`, ms: performance.now() - t0, timedOut: code === '' };
}
export function rulesEntry(w: World, name: string): Line | undefined {
  const rules = parseObject(readFileSync(join(w.root, 'rules.json'), 'utf8'));
  return rules?.entries?.[name] as Line | undefined;
}

export async function failureOf(skip: (note: string) => void, judge: () => Promise<void>): Promise<string> {
  try {
    await judge();
    return '';
  } catch (error) {
    if (error instanceof Inconclusive) skip(`INCONCLUSIVE ${error.message}`);
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith('BLOCKED')) throw error;
    return message;
  }
}
export async function judged(skip: (note: string) => void, judge: () => Promise<void>): Promise<void> {
  try {
    await judge();
  } catch (error) {
    if (error instanceof Inconclusive) skip(`INCONCLUSIVE ${error.message}`);
    throw error;
  }
}
