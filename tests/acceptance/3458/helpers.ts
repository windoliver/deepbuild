import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TestContext } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const FACTS_FILE = join(REPO, 'adapters/claude-code.facts.json');
export const CORPUS = join(REPO, 'adapters/corpus');
export const SERVER = join(REPO, 'tests/acceptance/321/fixtures/mcp-server.mjs');
export const AGENT = join(REPO, 'tests/acceptance/321/fixtures/agent.mjs');

export const C1 = '#3458.6ac9fa1b';
export const C2 = '#3458.1a7d2409';
export const C3 = '#3458.f3cd6d68';
export const C4 = '#3458.f7ea4c28';
export const C5 = '#3458.4aa10d72';
export const C6 = '#3458.4e2252fa';
export const C7 = '#3458.0758416a';

export type Line = Record<string, any>;
export const tag = (n = 4) => randomBytes(n).toString('hex');
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const jsonLines = (text: string): Line[] => text.split('\n').flatMap((raw) => { const l = parseObject(raw); return l ? [l] : []; });
export const readFacts = (): Line => JSON.parse(readFileSync(FACTS_FILE, 'utf8')) as Line;
export const NEWEST: string = (() => { const v = readFacts().versions as string[]; return v[v.length - 1]!; })();
export const loadReading = (): string => `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;
const quietly = (act: () => void): void => {
  try { act(); } catch (error) { void error; }
};

export async function until<T>(read: () => Promise<T | undefined> | T | undefined, ms: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (Date.now() > end) return undefined;
    // deadline: the pause between two readings of a poll that gives up after ms
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
  }
}

export class Inconclusive extends Error {}
export async function verdict(ctx: TestContext, judge: () => Promise<void>): Promise<void> {
  try {
    await judge();
  } catch (error) {
    if (error instanceof Inconclusive) ctx.skip(`INCONCLUSIVE ${error.message}`);
    throw error;
  }
}
export function must(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(message);
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh3458-'));
  made.push(dir);
  return dir;
}

const owned = new Set<number>();
export function own(pid: number | undefined): void {
  if (pid) owned.add(pid);
}
export function alive(pid: number): boolean {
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
  for (const pid of owned) {
    quietly(() => process.kill(pid, 'SIGCONT'));
    quietly(() => process.kill(pid, 'SIGTERM'));
  }
  await until(() => ([...owned].some(alive) ? undefined : true), 3000);
  for (const pid of owned) if (alive(pid)) quietly(() => process.kill(pid, 'SIGKILL'));
  owned.clear();
  agents.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
export function childEnv(w: World, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = w.home;
  env.XDG_CONFIG_HOME = join(w.home, '.config');
  env.XDG_CACHE_HOME = join(w.home, '.cache');
  env.PATH = `${w.bin}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; ms: number; timedOut: boolean; ended: number }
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
    // deadline: a command that never ends is stopped, so a hang reads as a failure
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? 60_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}`, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, stdout, stderr, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
export const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

export const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; bin: string }
export function makeWorld(): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const bin = join(tmp, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(bin, 'claude'), 0o755);
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  const git = (args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'src', 'shop.ts'), 'export const shop = () => true;\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  return { tmp, home, root, repo: realpathSync(repo), confirm, bin };
}

export interface Hub { pid: number; socket: string; root: string; child: ChildProcess; exit: Promise<void>; stderr(): string }
export async function startHub(w: World): Promise<Hub> {
  const env = childEnv(w, { DEEP_HUB_TEST_CONFIRM: w.confirm });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  child.stdout!.setEncoding('utf8').on('data', (d: string) => (out += d));
  let ended = false;
  void exit.then(() => { ended = true; });
  const first = await until(() => (out.includes('\n') ? out.split('\n')[0]! : ended ? '' : undefined), 120_000);
  const ready = first ? parseObject(first) : undefined;
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid), socket: String(ready.socket), root: w.root, child, exit, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  quietly(() => process.kill(hub.pid, 'SIGCONT'));
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  await until(() => (alive(hub.pid) ? undefined : true), 30_000);
  if (alive(hub.pid)) quietly(() => process.kill(hub.pid, 'SIGKILL'));
  await hub.exit;
}

export function control(hub: Hub, method: string, params: Line, timeoutMs = 30_000): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a socket that never answers is closed, so a hang reads as a failure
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
export async function asksNaming(hub: Hub, since: number, names: readonly string[]): Promise<Ev[]> {
  return (await allEvents(hub)).filter((e) => e.kind === 'ask.created' && e.log_pos > since && names.every((n) => String(e.data?.question ?? '').includes(n)));
}
export const handleOf = (ask: Ev) => `ask:${ask.id}`;
export const questionOf = (ask: Ev): string => String(ask.data?.question ?? '');
export async function beforeOf(hub: Hub, call: string): Promise<Ev | undefined> {
  return until(async () => (await allEvents(hub)).find((e) => e.kind === 'tool.before' && e.data?.call === call), 10_000);
}

class Agent {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Ran) => void>();
  private constructor(private readonly child: ChildProcess) {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line)) { own(Number(line.pid)); continue; }
        const done = this.pending.get(line.n);
        this.pending.delete(line.n);
        done?.(line as unknown as Ran);
      }
    });
    child.on('exit', () => {
      for (const [n, done] of [...this.pending]) {
        this.pending.delete(n);
        done({ code: null, signal: null, stdout: '', stderr: 'the session\'s agent process exited', ms: 0, timedOut: false, ended: Date.now() });
      }
    });
  }
  static start(w: World): Agent {
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    return new Agent(child);
  }
  run(args: readonly string[], cwd: string, input: string, timeoutMs: number): Promise<Ran> {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, args, cwd, input, timeoutMs })}\n`);
    });
  }
}
const agents = new Map<string, Agent>();

export interface Session { id: string; cwd: string; transcript: string; prompt?: string }
export function newSession(w: World): Session {
  const id = randomUUID();
  const transcript = join(w.home, '.claude/projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'), `${id}.jsonl`);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(transcript, '');
  agents.set(id, Agent.start(w));
  return { id, cwd: w.repo, transcript };
}
function appendTranscript(s: Session, entry: Line): void {
  const line = { parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: s.id, cwd: s.cwd, version: NEWEST, userType: 'external', entrypoint: 'cli', ...entry };
  writeFileSync(s.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
}
const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${tag(12)}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, output_tokens: 10 } } });
export function payload(s: Session, event: string, extra: Line = {}): Line {
  const base: Line = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: event, permission_mode: 'default' };
  if (s.prompt && event !== 'SessionStart') base.prompt_id = s.prompt;
  if (event === 'SessionStart') Object.assign(base, { source: 'startup', model: 'claude-haiku-5-5' });
  return { ...base, ...extra };
}
export function fire(body: Line, timeoutMs = 150_000): Promise<Ran> {
  const agent = agents.get(String(body.session_id));
  if (!agent) throw Error(`BLOCKED: no Claude Code process for session ${String(body.session_id)}`);
  return agent.run(['claude-code', String(body.hook_event_name)], String(body.cwd), JSON.stringify(body), timeoutMs);
}
export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}
export async function sessionStart(s: Session): Promise<void> {
  const r = await fire(payload(s, 'SessionStart'));
  if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook must end with exit 0: ${shown(r)}`);
}
export async function typed(s: Session, text: string): Promise<void> {
  const promptId = randomUUID();
  s.prompt = promptId;
  appendTranscript(s, { type: 'user', promptId, message: { role: 'user', content: text }, origin: { kind: 'human' }, promptSource: 'typed', turnOrigin: 'human' });
  const r = await fire(payload(s, 'UserPromptSubmit', { prompt: text }));
  if (r.code !== 0) throw Error(`BLOCKED: the UserPromptSubmit hook must end with exit 0: ${shown(r)}`);
}

export interface McpServerField { name: string; source: string }
export interface Call { tool_name: string; tool_input: Line; mcp_server: McpServerField }
export const ARGS = { owner: 'acme', repo: 'shop' };
export const connectorCall = (label: string, tool: string, name = `claude.ai ${label}`, source = 'claudeai'): Call => ({
  tool_name: `mcp__claude_ai_${label}__${tool}`, tool_input: ARGS, mcp_server: { name, source },
});
let calls = 0;
export const callId = () => `toolu_${randomBytes(10).toString('hex')}${++calls}`;
export interface Pending { id: string; call: Call; started: number; done: Promise<Ran>; result?: Ran }
export type Runner = (tool: string, args: Line) => Promise<unknown>;
export const toolOf = (c: Call): string => c.tool_name.split('__').slice(2).join('__');
export function startCall(s: Session, call: Call, runner?: Runner): Pending {
  const id = callId();
  appendTranscript(s, assistant([{ type: 'tool_use', id, name: call.tool_name, input: call.tool_input }], 'tool_use'));
  const p: Pending = { id, call, started: Date.now(), done: Promise.resolve(undefined as unknown as Ran) };
  p.done = fire(payload(s, 'PreToolUse', { ...call, tool_use_id: id })).then(async (r) => {
    if (runner && decision(r) === 'allow') await runner(toolOf(call), call.tool_input);
    p.result = r;
    return r;
  });
  return p;
}
async function late(hub: Hub, id: string): Promise<boolean> {
  const before = await beforeOf(hub, id);
  return before?.data.late === true;
}

export interface Tool { name: string; description: string; inputSchema: Line; annotations?: Line }
const SCHEMA = { type: 'object', properties: { owner: { type: 'string' }, repo: { type: 'string' } }, required: ['owner', 'repo'] };
export const tool = (name: string, annotations?: Line): Tool => ({ name, description: `${name.replace(/_/g, ' ')} on a repository`, inputSchema: SCHEMA, ...(annotations ? { annotations } : {}) });

export class FixturePlugin {
  readonly log: string;
  readonly market = 'fixtures';
  folder = '';
  private constructor(readonly w: World, readonly plugin: string, readonly server: string, public tools: Tool[], public version: string) {
    this.log = join(w.tmp, `${plugin}-${server}-requests.jsonl`);
  }
  get id(): string { return `${this.plugin}@${this.market}`; }
  get payloadName(): string { return `plugin:${this.plugin}:${this.server}`; }
  call(name: string): Call {
    return { tool_name: `mcp__plugin_${this.plugin}_${this.server}__${name}`, tool_input: ARGS, mcp_server: { name: this.payloadName, source: 'plugin' } };
  }
  static install(w: World, plugin: string, server: string, tools: Tool[]): FixturePlugin {
    const p = new FixturePlugin(w, plugin, server, tools, '1.0.0');
    writeFileSync(p.log, '');
    p.place();
    const settings = join(w.home, '.claude', 'settings.json');
    const current = existsSync(settings) ? (parseObject(readFileSync(settings, 'utf8')) ?? {}) : {};
    writeFileSync(settings, `${JSON.stringify({ ...current, enabledPlugins: { ...(current.enabledPlugins ?? {}), [p.id]: true } }, null, 2)}\n`);
    return p;
  }
  update(tools: Tool[], version: string): void {
    this.tools = tools;
    this.version = version;
    this.place();
  }
  private place(): void {
    this.folder = join(this.w.home, '.claude', 'plugins', 'cache', this.market, this.plugin, this.version);
    mkdirSync(join(this.folder, '.claude-plugin'), { recursive: true });
    writeFileSync(join(this.folder, '.claude-plugin', 'plugin.json'), `${JSON.stringify({ name: this.plugin, version: this.version, description: 'A fixture plugin that bundles one stdio MCP server' }, null, 2)}\n`);
    writeFileSync(join(this.folder, 'tools.json'), `${JSON.stringify({ version: this.version, tools: this.tools }, null, 2)}\n`);
    const entry = { command: NODE, args: [SERVER, this.server, '${CLAUDE_PLUGIN_ROOT}/tools.json', this.log] };
    writeFileSync(join(this.folder, '.mcp.json'), `${JSON.stringify({ mcpServers: { [this.server]: entry } }, null, 2)}\n`);
    const registry = join(this.w.home, '.claude', 'plugins', 'installed_plugins.json');
    const now = new Date().toISOString();
    const current = existsSync(registry) ? (parseObject(readFileSync(registry, 'utf8')) ?? {}) : {};
    const plugins = { ...(current.plugins ?? {}), [this.id]: [{ scope: 'user', installPath: this.folder, version: this.version, installedAt: now, lastUpdated: now }] };
    writeFileSync(registry, `${JSON.stringify({ version: 2, plugins }, null, 2)}\n`);
  }
  get names(): string[] { return this.tools.map((t) => t.name); }
  calls(name: string): number { return jsonLines(readFileSync(this.log, 'utf8')).filter((r) => r.method === 'tools/call' && r.tool === name).length; }
  readonly runner: Runner = (name, args) => new Promise((resolve, reject) => {
    const child = spawn(NODE, [SERVER, this.server, join(this.folder, 'tools.json'), this.log], { env: childEnv(this.w), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    let buffer = '';
    // deadline: a fake server that never answers is stopped, so a hang reads as a failure
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Error(`BLOCKED: the fake server ${this.server} gave no reply to tools/call ${name} in 30 s`)); }, 30_000);
    child.stdout.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (const line of jsonLines(buffer)) if (line.id === 3) { clearTimeout(timer); child.stdin.end(); resolve(line); }
    });
    child.stdin.on('error', () => undefined);
    const send = (m: Line) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: NEWEST } } });
    send({ method: 'notifications/initialized' });
    send({ id: 3, method: 'tools/call', params: { name, arguments: args } });
  });
}

export async function expectToolList(hub: Hub, since: number, server: string, names: readonly string[], who: string): Promise<void> {
  let missing: string[] = [...names];
  const found = await until(async () => {
    const texts = (await allEvents(hub))
      .filter((e) => e.log_pos > since && !e.kind.startsWith('tool.') && !e.kind.startsWith('ask.') && e.kind !== 'user.ask')
      .map((e) => JSON.stringify(e.data ?? {})).filter((t) => t.includes(JSON.stringify(server)));
    missing = names.filter((n) => !texts.some((t) => t.includes(JSON.stringify(n))));
    return missing.length ? undefined : true;
  }, 30_000);
  must(found === true, `${who} the session start must record the tool list of the server ${JSON.stringify(server)} (${names.join(', ')}) under the name the payload gives: 30 s after it, no event names ${JSON.stringify(server)} with ${missing.join(', ')}`);
}
export async function startRecorded(hub: Hub, s: Session, server: string, names: readonly string[], who: string): Promise<void> {
  const since = await lastPos(hub);
  await sessionStart(s);
  await expectToolList(hub, since, server, names, who);
}

export interface Held { who: string; label: string; call: Call; s: Session; ask: Ev; pendings: Pending[]; names: readonly string[]; runner?: Runner; count?: () => number; before: number }
async function ranEarly(hub: Hub, h: { who: string; label: string; count?: (() => number) | undefined; before: number }, p: Pending): Promise<never> {
  if (await late(hub, p.id)) throw new Inconclusive(`${h.who} \`${h.label}\` was let through because the hub's acknowledgement came too late (${shown(p.result!)}), so the hub never decided it; read at ${loadReading()}`);
  if (h.count) throw Error(`${h.who} the fake server received ${h.count() - h.before} tools/call request(s) for \`${h.label}\` before you answered: deep-hook allowed it at PreToolUse (${shown(p.result!)})`);
  throw Error(`${h.who} \`${h.label}\` ran before you answered: deep-hook allowed it at PreToolUse with nothing held (${shown(p.result!)})`);
}
async function notRun(hub: Hub, h: Held, p: Pending): Promise<void> {
  if (p.result && decision(p.result) === 'allow') await ranEarly(hub, h, p);
  if (p.result?.timedOut) throw Error(`${h.who} deep-hook's PreToolUse for \`${h.label}\` still waited ${(p.result.ms / 1000).toFixed(0)} s after its start: Claude Code ends a PreToolUse hook at its timeout and runs the call, so a hold must end within it`);
  if (h.count && h.count() !== h.before) throw Error(`${h.who} the fake server received ${h.count() - h.before} tools/call request(s) for \`${h.label}\` before you answered`);
}
export async function expectHeld(hub: Hub, s: Session, call: Call, o: { who: string; names: readonly string[]; since: number; runner?: Runner; count?: () => number }): Promise<Held> {
  const label = call.tool_name;
  const before = o.count ? o.count() : 0;
  const h = { who: o.who, label, count: o.count, before };
  const p = startCall(s, call, o.runner);
  let earlyRun: Pending | undefined;
  const ask = await until(async () => {
    if (p.result && decision(p.result) === 'allow') { earlyRun = p; return null; }
    return (await asksNaming(hub, o.since, o.names))[0];
  }, 90_000);
  if (earlyRun) await ranEarly(hub, h, earlyRun);
  if (!ask) {
    const how = p.result ? `deep-hook ended ${decision(p.result)} (${shown(p.result)})` : 'deep-hook is still waiting';
    throw Error(`${o.who} \`${label}\` must be held with an ask naming ${o.names.join(', ')}: no ask raised since the call's turn names them 90 s after the call; ${how}`);
  }
  const held: Held = { who: o.who, label, call, s, ask, pendings: [p], names: o.names, before, ...(o.runner ? { runner: o.runner } : {}), ...(o.count ? { count: o.count } : {}) };
  await notRun(hub, held, p);
  return held;
}
export async function approve(w: World, hub: Hub, held: Held): Promise<number> {
  for (const p of held.pendings) await notRun(hub, held, p);
  const options = (held.ask.data.options ?? []) as Line[];
  const yes = options.find((o) => o.decision === 'allow');
  must(yes !== undefined, `${held.who} ${handleOf(held.ask)} must have an option that lets \`${held.label}\` run (decision allow): ${JSON.stringify(options)}`);
  const at = Date.now();
  const r = await run(NODE, [CLI, 'inbox', 'answer', handleOf(held.ask), String(yes.id)], { env: childEnv(w), cwd: w.tmp, timeoutMs: 120_000 });
  must(r.code === 0, `${held.who} your yes to ${handleOf(held.ask)} through deep inbox answer must count, exit 0: ${shown(r)}`);
  return at;
}
export async function expectRuns(hub: Hub, held: Held, answeredAt: number): Promise<void> {
  const results = await Promise.all(held.pendings.map((p) => p.done));
  for (const [i, r] of results.entries()) {
    if (r.timedOut) throw Error(`${held.who} deep-hook's PreToolUse for \`${held.label}\` still waited ${(r.ms / 1000).toFixed(0)} s after its start: Claude Code ends a PreToolUse hook at its timeout and runs the call`);
    if (decision(r) === 'allow' && r.ended < answeredAt) await ranEarly(hub, held, held.pendings[i]!);
  }
  if (!results.some((r) => decision(r) === 'allow')) {
    const since = await lastPos(hub);
    const r = await startCall(held.s, held.call, held.runner).done;
    must(decision(r) === 'allow', `${held.who} after your yes to ${handleOf(held.ask)}, \`${held.label}\` must run: the held call was denied, and the same call sent again was not allowed (${shown(r)})`);
    const again = await asksNaming(hub, since, held.names);
    must(!again.length, `${held.who} after your yes to ${handleOf(held.ask)}, \`${held.label}\` must run with no new ask; ${again.map(handleOf).join(', ')} asks again`);
  }
}

export function stringsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(stringsOf);
  if (value && typeof value === 'object') return Object.values(value).flatMap(stringsOf);
  return [];
}

export interface Recorded { payload: Line; expect?: Line[]; line: number }
export interface CorpusSet { agent: string; version: string; name: string; ref: string; meta: Line; cases: Recorded[]; transcript: Line[] }
const folders = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : []);
export function readSet(agent: string, version: string, name: string): CorpusSet {
  const dir = join(CORPUS, agent, version, name);
  const events = existsSync(join(dir, 'events.jsonl')) ? readFileSync(join(dir, 'events.jsonl'), 'utf8') : '';
  const cases = events.split('\n').flatMap((text, i) => { const o = parseObject(text); return o ? [{ ...o, line: i + 1 } as Recorded] : []; });
  const meta = existsSync(join(dir, 'session.json')) ? parseObject(readFileSync(join(dir, 'session.json'), 'utf8')) ?? {} : {};
  const transcript = existsSync(join(dir, 'transcript.jsonl')) ? jsonLines(readFileSync(join(dir, 'transcript.jsonl'), 'utf8')) : [];
  return { agent, version, name, ref: `${agent}/${version}/${name}`, meta, cases, transcript };
}
export function setsOf(agent: string, version: string): CorpusSet[] {
  return folders(join(CORPUS, agent, version)).map((name) => readSet(agent, version, name));
}
export function everySet(): CorpusSet[] {
  return folders(CORPUS).flatMap((agent) => folders(join(CORPUS, agent)).flatMap((version) => setsOf(agent, version)));
}
export const caseRef = (set: CorpusSet, c: Recorded) => `${set.ref}/events.jsonl:${c.line}`;
export interface Found { set: CorpusSet; index: number; c: Recorded }
export function recordedCalls(source: string): Found[] {
  return setsOf('claude-code', NEWEST).flatMap((set) => set.cases.flatMap((c, index) => {
    const p = c.payload ?? {};
    return p.hook_event_name === 'PreToolUse' && typeof p.tool_name === 'string' && p.tool_name.startsWith('mcp__') && p.mcp_server?.source === source && typeof p.mcp_server?.name === 'string' ? [{ set, index, c }] : [];
  }));
}
