import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { homedir, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { openRecord, type Connection } from '../../../packages/record/src/index.ts';
import { openAsks } from '../../../packages/asks/src/index.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
export const SUITE = fileURLToPath(new URL('./', import.meta.url)).replace(/\/$/, '');
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
const AGENT = join(SUITE, 'fixtures/agent.mjs');

export const AC1 = 'AC1 #1584.2c6a64be';
export const AC2 = 'AC2 #1584.d6f7e82e';
export const AC3 = 'AC3 #1584.3afc3d52';
export const AC4 = 'AC4 #1584.6eea455b';
export const AC5 = 'AC5 #1584.d06b63e9';

export const PLANT = {
  card: 'gone-card-stays-live',
  child: 'child-ask-unanswerable',
  row: 'gone-ask-row-stays',
} as const;

export const WITHIN = 5_000;
export const UNANSWERABLE = 'unanswerable';
export const UNANSWERABLE_EVENT = 'ask.unanswerable';
export const REPLICA_NOW = 1_800_000_000_000;
export const COMMAND = 'touch closed.txt';
export const QUESTION = `Allow the agent to run ${COMMAND}?`;

export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const load = (): string => loadavg().map((l) => l.toFixed(1)).join(' ');
const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const parse = (raw: string): Line | undefined => {
  try {
    const v = JSON.parse(raw) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let minted = 0;
export function ulid(ms = Date.now()): string {
  let time = '';
  for (let t = ms, i = 0; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32] + time;
  let tail = '';
  for (let n = ++minted + Math.floor(Math.random() * 2 ** 40), i = 0; i < 16; i++, n = Math.floor(n / 32)) tail = CROCKFORD[n % 32] + tail;
  return time + tail;
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1584-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
export const own = (pid: number | undefined | null): void => { if (pid) owned.add(pid); };
export function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { continue; }
  const deadline = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { continue; }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const COVERED = (() => {
  const v = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions;
  return v[v.length - 1]!;
})();
const STUB = `#!/bin/sh\nhere=$(cd "$(dirname "$0")" && pwd)\nprintf '%s %s\\n' "$(basename "$0")" "$*" >> "$here/calls.log"\nif [ "$(basename "$0")" = claude ] && [ "$1" = --version ]; then printf '%s (Claude Code)\\n' "${COVERED}"; fi\nexit 0\n`;

export const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '4h', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

export interface Home { tmp: string; home: string; bin: string; cwd: string; confirm: string }
export function makeHome(): Home {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const bin = join(tmp, 'bin');
  const cwd = join(tmp, 'work');
  for (const dir of [join(home, '.claude'), join(home, '.deepbuild'), bin, cwd]) mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of ['claude', 'launchctl', 'systemctl']) {
    writeFileSync(join(bin, name), STUB);
    chmodSync(join(bin, name), 0o755);
  }
  writeFileSync(join(home, '.deepbuild', 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  return { tmp, home, bin, cwd, confirm };
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN'];
export function childEnv(h: Home, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('CLAUDE') || key.startsWith('TMUX') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  Object.assign(env, { HOME: h.home, XDG_CONFIG_HOME: join(h.home, '.config'), XDG_CACHE_HOME: join(h.home, '.cache'), SHELL: '/bin/sh', LC_ALL: 'C', PATH: `${h.bin}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}` });
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export interface Ran { code: number | null; stdout: string; stderr: string; t0: number; t1: number }
export function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv, timeoutMs = 120_000, cwd = REPO): Promise<Ran> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${String(error)}`, t0, t1: Date.now() }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr, t0, t1: Date.now() }); });
  });
}
export const shown = (r: Ran): string => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;
export const deep = (h: Home, args: readonly string[], plant?: string): Promise<Ran> => run(NODE, [CLI, ...args], childEnv(h, { DEEP_HUB_PLANT: plant }), 90_000);

export async function seedPermission(h: Home, session: string): Promise<string> {
  if (!existsSync(CLI)) blocked(`the CLI isn't built (${CLI}); run npm run build --workspaces`);
  let now = Date.now();
  const record = await openRecord({ path: join(h.home, '.deepbuild', 'ledger.db'), now: () => now });
  const asks = await openAsks({ record, now: () => now, deliver: () => undefined, home: join(h.home, '.deepbuild') });
  const who = { actor: 'you', scope: 'you' };
  try {
    await record.append({ writer: 'hook', ...who, session, agent: 'claude-code' }, {
      v: 1, id: ulid(now), kind: 'session.start', ts: now, data: { agent: 'claude-code', worktree: h.cwd, branch: 'main', thread: session },
    });
    now += 1;
    const core: Connection = { writer: 'core', ...who, session };
    return await asks.raise(core, 'permission.request', {
      kind: 'authority', may_answer: 'trusted_path', question: QUESTION,
      options: [{ id: 'approve', label: 'Allow it', decision: 'allow' }, { id: 'decline', label: 'Deny it', decision: 'deny' }],
      recommended: null, default: 'decline', fallback: 'you', provisional: false, owner: 'you', key: sha256(`permission:${session}:${COMMAND}`),
      pinned_to: { kind: 'evidence', ref: sha256(COMMAND) },
    }, { steps: [{ does: `Run ${COMMAND}`, changes: ['closed.txt'], undo: 'Remove closed.txt', public: false, cost: 0 }], diff: sha256(COMMAND) });
  } finally {
    await record.close();
  }
}

export interface Hub { pid: number; h: Home; socket: string; root: string; child: ChildProcess; plant?: string; output(): string }
export async function startHub(h: Home, plant?: string): Promise<Hub> {
  if (!existsSync(CLI)) blocked(`the CLI isn't built (${CLI}); run npm run build --workspaces`);
  const env = childEnv(h, { DEEP_HUB_PLANT: plant, DEEP_HUB_TEST_CONFIRM: h.confirm });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out = (out + d).slice(-20_000)));
  const ready = await new Promise<boolean>((resolve) => {
    let first = '';
    const timer = setTimeout(() => resolve(false), 180_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out = (out + d).slice(-20_000);
      first += d;
      if (first.includes('\n')) { clearTimeout(timer); resolve(parse(first.split('\n')[0]!)?.ready === true); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(false); });
  });
  if (!ready && plant && out.includes('names no planted program')) expect.fail(`the hub plants no wrong program ${plant} (DEEP_HUB_PLANT, listed in packages/hub/src/plant.ts): ${out.slice(0, 400)}`);
  if (!ready) blocked(`the hub didn't start${plant ? ` with DEEP_HUB_PLANT=${plant}` : ''}: ${out.slice(0, 2000)}`);
  const root = join(h.home, '.deepbuild');
  return { pid: child.pid!, h, socket: join(root, 'hub.sock'), root, child, ...(plant ? { plant } : {}), output: () => out };
}

class Conn {
  private buffer = '';
  private readonly lines: Line[] = [];
  private readonly wakers = new Set<() => void>();
  private ids = 0;
  ended = false;
  private constructor(readonly sock: net.Socket) {
    sock.setEncoding('utf8').on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        this.lines.push(parse(this.buffer.slice(0, i)) ?? { unparsed: this.buffer.slice(0, i) });
        this.buffer = this.buffer.slice(i + 1);
      }
      for (const w of [...this.wakers]) w();
    });
    const end = () => { this.ended = true; for (const w of [...this.wakers]) w(); };
    sock.on('error', end);
    sock.on('close', end);
  }
  static async open(path: string, token: string): Promise<Conn> {
    const conn = new Conn(net.connect(path));
    if (!(await conn.wait(() => true, 0, 10_000))) blocked(`no hello from the hub at ${path}`);
    const from = conn.lines.length;
    conn.sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
    const reply = await conn.wait((l) => 'role' in l || 'error' in l, from, 10_000);
    if (reply?.role !== 'cli') blocked(`the hub refused the cli hello: ${JSON.stringify(reply)}`);
    return conn;
  }
  private wait(match: (line: Line) => boolean, from: number, timeoutMs: number): Promise<Line | undefined> {
    return new Promise((resolve) => {
      const done = (v: Line | undefined) => { clearTimeout(timer); this.wakers.delete(check); resolve(v); };
      const check = () => { const found = this.lines.slice(from).find(match); if (found) done(found); else if (this.ended) done(undefined); };
      const timer = setTimeout(() => done(undefined), timeoutMs);
      this.wakers.add(check);
      check();
    });
  }
  async call(method: string, params: Line = {}): Promise<Line> {
    const id = `t1584#${++this.ids}`;
    const from = this.lines.length;
    this.sock.write(`${JSON.stringify({ v: 1, id, method, params })}\n`);
    const reply = await this.wait((l) => l.id === id && ('result' in l || 'error' in l), from, 30_000);
    if (!reply) blocked(`no reply to ${method} within 30 s`);
    if ('error' in reply!) blocked(`${method} refused: ${JSON.stringify(reply!.error)}`);
    return reply!.result as Line;
  }
  close(): void { this.sock.destroy(); }
}
async function control<T>(hub: Hub, use: (conn: Conn) => Promise<T>): Promise<T> {
  const conn = await Conn.open(hub.socket, readFileSync(join(hub.root, 'control.token'), 'utf8').trim());
  try { return await use(conn); } finally { conn.close(); }
}
export interface Ev { id: string; kind: string; log_pos: number; writer: string; ts: number; subject?: string; session?: string; data: Line; [key: string]: unknown }
export function allEvents(hub: Hub): Promise<Ev[]> {
  return control(hub, async (conn) => {
    const out: Ev[] = [];
    for (let after = 0; ;) {
      const events = ((await conn.call('events.read', { after, limit: 1000 })).events ?? []) as Ev[];
      if (!events.length) return out;
      out.push(...events);
      after = events[events.length - 1]!.log_pos;
    }
  });
}
export interface InboxRow { ask: string; status: string; outcome: string; closed_at: number | null; session: string; [key: string]: unknown }
export const inboxRead = (hub: Hub): Promise<InboxRow[]> => control(hub, async (conn) => ((await conn.call('inbox.read')).asks ?? []) as InboxRow[]);
export async function rowOf(hub: Hub, ask: string): Promise<InboxRow | undefined> {
  return (await inboxRead(hub)).find((r) => r.ask === ask);
}

export const CLOSING = new Set(['ask.answered', 'ask.defaulted', 'ask.escalated', 'ask.cancelled', 'ask.superseded', 'ask.moot', UNANSWERABLE_EVENT, 'decision.applied']);
export const closingsOf = (all: readonly Ev[], ask: string): Ev[] => all.filter((e) => CLOSING.has(e.kind) && (e.subject === ask || e.data?.ask === ask));
export const ofKind = (all: readonly Ev[], kind: string, ask: string): Ev[] => all.filter((e) => e.kind === kind && (e.subject === ask || e.data?.ask === ask));

export interface Hooked { lines: string[]; end: string }
export class Agent {
  private n = 0;
  private rpc = 0;
  private seq = BigInt(Date.now()) * 1_000_000n;
  private readonly pending = new Map<number, (line: Line) => void>();
  readonly transcript: string;
  readonly prompt = randomUUID();
  private constructor(private readonly child: ChildProcess, readonly h: Home, readonly session: string) {
    this.transcript = join(h.home, '.claude/projects', h.cwd.replace(/[^A-Za-z0-9]/g, '-'), `${session}.jsonl`);
    child.on('exit', () => { for (const [n, done] of [...this.pending]) done({ n, failed: 'the agent stand-in exited' }); });
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i));
        buffer = buffer.slice(i + 1);
        if (line && typeof line.n === 'number') this.pending.get(line.n)?.(line);
      }
    });
  }
  get pid(): number { return this.child.pid!; }
  static start(h: Home, session: string): Agent {
    const child = spawn(NODE, [AGENT], { cwd: h.cwd, env: childEnv(h), stdio: ['pipe', 'pipe', 'inherit'] });
    own(child.pid);
    const agent = new Agent(child, h, session);
    mkdirSync(dirname(agent.transcript), { recursive: true });
    writeFileSync(agent.transcript, `${JSON.stringify({ type: 'user', sessionId: session, cwd: h.cwd, promptId: agent.prompt, message: { role: 'user', content: `Use the Bash tool to run: ${COMMAND}` } })}\n`);
    return agent;
  }
  private send(command: Line, timeoutMs = 150_000): Promise<Line> {
    const n = ++this.n;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(n); reject(Error(`the agent stand-in gave no answer to ${command.op} in ${timeoutMs} ms`)); }, timeoutMs);
      this.pending.set(n, (line) => {
        clearTimeout(timer);
        this.pending.delete(n);
        if (line.failed) reject(Error(`the agent stand-in failed ${command.op}: ${line.failed}`));
        else resolve(line);
      });
      this.child.stdin!.write(`${JSON.stringify({ n, ...command })}\n`);
    });
  }
  async hook(hub: Hub, event: string, fields: Line = {}): Promise<Hooked> {
    const payload: Line = { session_id: this.session, transcript_path: this.transcript, cwd: this.h.cwd, hook_event_name: event, permission_mode: 'default', ...fields };
    const request = { v: 1, agent: 'claude-code', event, seq: String(this.seq += 1000n), id: ulid(), matched: [], payload };
    const r = await this.send({ op: 'hook', socket: hub.socket, request, cwd: this.h.cwd });
    const lines = (r.lines as string[] | undefined) ?? [];
    if (!lines.some((l) => /"ack"|"exit"/.test(l))) blocked(`the hub didn't take ${event} from the agent: ${JSON.stringify(r).slice(0, 800)}`);
    return { lines, end: String(r.end) };
  }
  async start(hub: Hub): Promise<void> {
    await this.hook(hub, 'SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    await this.hook(hub, 'UserPromptSubmit', { prompt: `Use the Bash tool to run: ${COMMAND}`, prompt_id: this.prompt });
  }
  async prompts(hub: Hub): Promise<void> {
    const call = { tool_name: 'Bash', tool_input: { command: COMMAND, description: 'Create closed.txt' } };
    await this.hook(hub, 'PreToolUse', { prompt_id: this.prompt, ...call, tool_use_id: `toolu_${randomUUID().replace(/-/g, '')}` });
    await this.hook(hub, 'PermissionRequest', { prompt_id: this.prompt, ...call, permission_suggestions: [] });
  }
  async kill(): Promise<number> {
    process.kill(this.pid, 'SIGKILL');
    while (alive(this.pid)) await sleep(10);
    return Date.now();
  }
  private async mcp(method: string, params: Line, timeoutMs: number): Promise<Line> {
    const line = { jsonrpc: '2.0', id: `${method}#${++this.rpc}`, method, params };
    const r = await this.send({ op: 'mcp', argv: [NODE, CLI, 'mcp'], line, timeoutMs }, timeoutMs + 5000);
    own(r.pid as number);
    return r.reply as Line;
  }
  async initialize(): Promise<void> {
    const reply = await this.mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1584', version: '0' } }, 60_000);
    if (!reply?.result) blocked(`deep mcp refused initialize: ${JSON.stringify(reply)}`);
    await this.send({ op: 'mcp', argv: [NODE, CLI, 'mcp'], line: { jsonrpc: '2.0', method: 'notifications/initialized', params: {} } });
  }
  tool(name: string, args: Line, timeoutMs = 150_000): Promise<Line> {
    return this.mcp('tools/call', { name, arguments: args }, timeoutMs);
  }
}

export interface World { h: Home; hub: Hub; agent: Agent; session: string; ask: string }
export async function permissionWorld(plant?: string): Promise<World> {
  const h = makeHome();
  const session = randomUUID();
  const ask = await seedPermission(h, session);
  const hub = await startHub(h, plant);
  const agent = Agent.start(h, session);
  await agent.start(hub);
  await agent.prompts(hub);
  const row = await rowOf(hub, ask);
  if (!row || row.closed_at !== null) blocked(`the permission ask ${ask} of session ${session} isn't open in inbox.read before the kill: ${JSON.stringify(row)}`);
  const gone = (await allEvents(hub)).filter((e) => e.session === session && (e.kind === 'session.gone' || e.kind === 'session.end'));
  if (gone.length) blocked(`session ${session} reads ended before its process was killed: ${gone.map((e) => e.kind).join(', ')}`);
  return { h, hub, agent, session, ask };
}

export interface Closed { killedAt: number; row: InboxRow | undefined; at: number; before: Ev[]; after: Ev[] }
export async function killAndWatch(w: World): Promise<Closed> {
  const before = await allEvents(w.hub);
  const killedAt = await w.agent.kill();
  let row: InboxRow | undefined;
  let at = Date.now();
  for (;;) {
    row = await rowOf(w.hub, w.ask);
    at = Date.now();
    if ((row && row.closed_at !== null) || at - killedAt >= WITHIN) break;
    await sleep(200);
  }
  const all = await allEvents(w.hub);
  const last = before.at(-1)?.log_pos ?? 0;
  return { killedAt, row, at, before, after: all.filter((e) => e.log_pos > last) };
}

export function expectClosedWithin(tag: string, w: World, c: Closed): void {
  const said = `${tag}: the permission ask ${w.ask} of session ${w.session}, its asker's process (pid ${w.agent.pid}) killed, must close within ${WITHIN} ms; ${c.at - c.killedAt} ms on inbox.read holds it ${JSON.stringify(c.row ? { status: c.row.status, outcome: c.row.outcome, closed_at: c.row.closed_at } : null)} (load ${load()})`;
  expect(c.row?.closed_at ?? null, said).not.toBeNull();
  expect(c.row?.outcome, said).toBe(UNANSWERABLE);
  expect(c.at - c.killedAt, said).toBeLessThanOrEqual(WITHIN + 1_000);
}

export function endedAt(w: World, c: Closed): number | undefined {
  return c.after.find((e) => e.session === w.session && (e.kind === 'session.gone' || e.kind === 'session.end'))?.ts;
}

export const hhmm = (ms: number): string => new Date(ms).toISOString().slice(11, 16);
export const localHhmm = (ms: number): string => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export interface CardRead { live: Line | null; card: string | null; after: Line | null; sent: Line[]; now: number; ended: number; closedTs: number }
export async function readCard(w: World, c: Closed, plant?: string): Promise<CardRead> {
  const anchor = c.before.at(-1)?.ts ?? c.killedAt;
  const shift = REPLICA_NOW - anchor;
  const moved = (e: Ev): Ev => ({ ...e, ts: e.ts + shift });
  const dir = tempDir();
  const before = join(dir, 'before.events.jsonl');
  writeFileSync(before, c.before.filter((e) => e.session).map((e) => JSON.stringify({ session_id: e.session, event: moved(e) })).join('\n') + '\n');
  const after = c.after.filter((e) => e.session).map(moved);
  const input = join(dir, 'case.json');
  writeFileSync(input, JSON.stringify({ before, ask: w.ask, session: w.session, after }));
  const realHome = process.env.HOME ?? homedir();
  const home = join(dir, 'h');
  mkdirSync(home);
  const cargoBin = join(realHome, '.cargo/bin');
  const env: NodeJS.ProcessEnv = {
    PATH: `${cargoBin}:${process.env.PATH ?? '/usr/bin:/bin'}`, HOME: home, LC_ALL: 'C', TZ: 'UTC',
    CARGO_HOME: process.env.CARGO_HOME ?? join(realHome, '.cargo'), RUSTUP_HOME: process.env.RUSTUP_HOME ?? join(realHome, '.rustup'),
    CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'),
    DH1584_APP_CASE: input, ...(plant ? { DEEP_HUB_PLANT: plant } : {}),
  };
  const target = 'acceptance_1584_app';
  const cargo = existsSync(join(cargoBin, 'cargo')) ? join(cargoBin, 'cargo') : 'cargo';
  const r = await run(cargo, ['test', '--locked', '-p', 'deep-replica', '--features', 'env-plants', '--test', target], env, 2_400_000);
  const line = r.stdout.split('\n').find((l) => l.startsWith('DH1584 '));
  if (!line) {
    const why = /no test target named/.test(r.stderr) ? `crates/deep-replica/Cargo.toml registers no [[test]] ${target} (README: New surfaces, 5)`
      : /could not compile|error\[/.test(r.stderr) ? 'the replica does not build here'
      : process.platform !== 'darwin' ? 'the replica runs on macOS only' : 'the replica read no card';
    blocked(`the app's card: ${why}: ${shown(r)}`);
  }
  const read = parse(line!.slice('DH1584 '.length))!;
  const ended = endedAt(w, c);
  const closing = closingsOf(c.after, w.ask)[0];
  return { live: read.live ?? null, card: read.card ?? null, after: read.after ?? null, sent: (read.sent ?? []) as Line[], now: Number(read.now), ended: (ended ?? c.killedAt) + shift, closedTs: (closing?.ts ?? c.killedAt) + shift };
}

export function judgeCard(tag: string, w: World, read: CardRead): void {
  const times = [...new Set([hhmm(read.ended), hhmm(read.closedTs)])];
  const said = (what: string) => `${tag}: the card of permission ask ${w.ask} (session ${w.session}), its asker killed: ${what}; live ${JSON.stringify(read.live)}, after ${JSON.stringify(read.after)}, sent ${JSON.stringify(read.sent)}`;
  if (!read.live || !['presented', 'armed'].includes(String(read.live.state)) || !(read.live.options as unknown[] | undefined)?.length) blocked(`the card of ${w.ask} wasn't live before the kill: ${JSON.stringify(read.live)}`);
  expect(read.card, said('the card must stay on the page it was presented on')).toBe(w.ask);
  expect(read.after, said('the card must stay on the page it was presented on')).not.toBeNull();
  expect(read.sent, said('the card stays live: a press on its first option sent an answer')).toEqual([]);
  expect(['presented', 'armed'], said(`its controls are still on (state ${String(read.after?.state)})`)).not.toContain(String(read.after?.state));
  expect(times.some((t) => String(read.after?.text ?? '').includes(t)), said(`the card must name when the session ended, ${times.join(' or ')}`)).toBe(true);
}

export async function failureOf(judge: () => void | Promise<void>): Promise<string | null> {
  try {
    await judge();
    return null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith('BLOCKED:')) throw error;
    return message;
  }
}

export interface Listed { text: string; count: number | undefined; rows: Line[] }
export async function listed(h: Home, plant?: string): Promise<Listed> {
  const text = await deep(h, [], plant);
  const json = await deep(h, ['status', '--json'], plant);
  if (text.code !== 0) blocked(`deep must read the hub and exit 0: ${shown(text)}`);
  if (json.code !== 0) blocked(`deep status --json must read the hub and exit 0: ${shown(json)}`);
  const m = /^(\d+) asks? needs? you$/m.exec(text.stdout);
  return { text: text.stdout, count: m ? Number(m[1]) : undefined, rows: ((parse(json.stdout.trim().split('\n').at(-1) ?? '')?.rows ?? []) as Line[]) };
}
export const deadRows = (l: Listed): Line[] => l.rows.filter((r) => String(r.id).startsWith('ask:') && !(Array.isArray(r.actions) && r.actions.length));

export async function countAfterKill(w: World, plant?: string): Promise<{ before: Listed; after: Listed; ms: number }> {
  const before = await listed(w.h, plant);
  if (before.count === undefined || before.count < 1 || !before.rows.some((r) => r.id === w.ask)) blocked(`before the kill the count must read the open ask ${w.ask} under Needs you: ${before.text}`);
  const killedAt = await w.agent.kill();
  let after = before;
  for (;;) {
    after = await listed(w.h, plant);
    if ((after.count === before.count! - 1 && !deadRows(after).length && !after.rows.some((r) => r.id === w.ask)) || Date.now() - killedAt >= WITHIN) break;
    await sleep(200);
  }
  return { before, after, ms: Date.now() - killedAt };
}

export function judgeCount(tag: string, w: World, r: { before: Listed; after: Listed; ms: number }): void {
  const said = (what: string) => `${tag}: with the asker of ${w.ask} (session ${w.session}) killed, ${what}; the count read ${r.before.count} before and ${r.after.count ?? 'nothing'} ${r.ms} ms on (load ${load()}):\n${r.after.text}`;
  expect(r.after.count, said(`the count must drop to ${r.before.count! - 1} within ${WITHIN} ms`)).toBe(r.before.count! - 1);
  expect(r.ms, said(`the count must drop within ${WITHIN} ms`)).toBeLessThanOrEqual(WITHIN + 1_000);
  expect(deadRows(r.after).map((x) => x.id), said('no row under Needs you may have its controls off')).toEqual([]);
  expect(r.after.rows.filter((x) => x.id === w.ask).map((x) => x.id), said(`the ask's row must leave Needs you, as the count says`)).toEqual([]);
}

export function machine(): { states: string[]; final: string[]; moves: { from: string; event: string; to: string }[] } {
  return JSON.parse(readFileSync(join(REPO, 'packages/contracts/schemas/ask.machine@1.json'), 'utf8'));
}

export interface Child { world: Omit<World, 'ask'> & { ask: string }; child: string; call: Promise<Line | undefined> }
export async function childWorld(plant?: string): Promise<Child> {
  const h = makeHome();
  const session = randomUUID();
  const hub = await startHub(h, plant);
  const agent = Agent.start(h, session);
  await agent.start(hub);
  await agent.initialize();
  const child = `a${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const question = 'Keep the cart on SQLite or plain files?';
  await agent.hook(hub, 'PreToolUse', { prompt_id: agent.prompt, tool_name: 'Agent', tool_input: { description: 'Pick the cart store', prompt: 'Ask which store the cart uses', subagent_type: 'general-purpose' }, tool_use_id: `toolu_${randomUUID().replace(/-/g, '')}` });
  await agent.hook(hub, 'SubagentStart', { prompt_id: agent.prompt, agent_id: child, agent_type: 'general-purpose' });
  await agent.hook(hub, 'PreToolUse', { prompt_id: agent.prompt, agent_id: child, agent_type: 'general-purpose', tool_name: 'mcp__deep__deep_ask', tool_input: { kind: 'choice', question }, tool_use_id: `toolu_${randomUUID().replace(/-/g, '')}` });
  const call = agent.tool('deep_ask', {
    kind: 'choice', question, options: [{ id: 'sqlite', label: 'SQLite' }, { id: 'files', label: 'Plain files' }], recommended: 'sqlite',
    steps: null, where: null, why: null, check: null, thread: null, subject: null,
  }).then((reply) => reply, () => undefined);
  let ask: string | undefined;
  for (const until = Date.now() + 30_000; !ask && Date.now() < until; await sleep(200)) {
    const created = (await allEvents(hub)).find((e) => e.kind === 'ask.created' && e.data?.question === question);
    if (created) ask = `ask:${created.id}`;
  }
  if (!ask) blocked(`the hub filed no ask.created for child ${child}'s deep_ask within 30 s`);
  await agent.hook(hub, 'SubagentStop', { prompt_id: agent.prompt, agent_id: child, agent_type: 'general-purpose', stop_hook_active: false, agent_transcript_path: agent.transcript });
  return { world: { h, hub, agent, session, ask: ask! }, child, call };
}

export async function judgeChildAnswerable(tag: string, c: Child): Promise<void> {
  const { world: w, child } = c;
  const stoppedAt = Date.now();
  while (Date.now() - stoppedAt < WITHIN + 1_000) await sleep(250);
  const said = (what: string, extra = '') => `${tag}: ask ${w.ask}, raised by child ${child} of session ${w.session}, which stopped while its lead (pid ${w.agent.pid}) lives: ${what}${extra}`;
  expect(alive(w.agent.pid), said('the lead must still be running')).toBe(true);
  const row = await rowOf(w.hub, w.ask);
  expect(row?.closed_at ?? null, said('it must stay open', `; inbox.read holds ${JSON.stringify(row)}`)).toBeNull();
  const closedEarly = closingsOf(await allEvents(w.hub), w.ask).map((e) => e.kind);
  expect(closedEarly, said('nothing may close it before your answer')).toEqual([]);
  const r = await deep(w.h, ['inbox', 'answer', w.ask, 'files']);
  expect(r.code, said('your answer must count', `: deep inbox answer ${shown(r)}`)).toBe(0);
  const all = await allEvents(w.hub);
  expect(ofKind(all, 'ask.answered', w.ask).length, said('the record must hold your one answer')).toBe(1);
  expect(ofKind(all, 'answer.refused', w.ask).map((e) => e.data), said('no answer to it may be refused')).toEqual([]);
  expect(ofKind(all, UNANSWERABLE_EVENT, w.ask).length, said(`it must never end as ${UNANSWERABLE}`)).toBe(0);
}

export const tasteFile = join(SUITE, 'TASTE.json');
