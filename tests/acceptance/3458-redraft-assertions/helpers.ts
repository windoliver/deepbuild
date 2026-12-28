import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
export const FACTS = join(REPO, 'adapters/claude-code.facts.json');
export const SERVER = fileURLToPath(new URL('../321/fixtures/mcp-server.mjs', import.meta.url));
export const AGENT = fileURLToPath(new URL('../321/fixtures/agent.mjs', import.meta.url));
const PLUGIN_ROOT = '${CLAUDE_PLUGIN_ROOT}';

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const parseObject = (raw: string): Obj | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return isObj(value) ? value : undefined;
  } catch {
    return undefined;
  }
};
export const jsonLines = (text: string): Obj[] => text.split('\n').flatMap((raw) => { const l = parseObject(raw); return l ? [l] : []; });
export const COVERED: string = (() => {
  const facts = parseObject(readFileSync(FACTS, 'utf8')) ?? {};
  const listed = facts.versions;
  const versions = Array.isArray(listed) ? listed.map(String) : [];
  const newest = versions[versions.length - 1];
  if (!newest) throw Error(`BLOCKED: ${FACTS} lists no Claude Code version`);
  return newest;
})();
export const loadReading = (): string => `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;
const hex = (n: number): string => randomBytes(n).toString('hex');

export async function until<T>(probe: () => Promise<T | undefined> | T | undefined, ms: number): Promise<T | undefined> {
  const end = Date.now() + ms;
  for (;;) {
    const seen = await probe();
    if (seen !== undefined) return seen;
    if (Date.now() > end) return undefined;
    // deadline: paces this poll for an event the test waits for; the bound `ms` ends it, so a hang becomes a result
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
  }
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
function signal(pid: number, sig: NodeJS.Signals | 0): boolean {
  try {
    process.kill(pid, sig);
    return true;
  } catch (error) {
    return sig === 0 && (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
function alive(pid: number): boolean {
  if (!signal(pid, 0)) return false;
  try {
    return !/Z/.test(execFileSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }));
  } catch {
    return false;
  }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) {
    signal(pid, 'SIGCONT');
    signal(pid, 'SIGTERM');
  }
  // deadline: bounds the wait for the processes this suite started to exit before they are killed
  await until(() => ([...owned].some(alive) ? undefined : true), 3000);
  for (const pid of owned) if (alive(pid)) signal(pid, 'SIGKILL');
  owned.clear();
  agents.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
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

export interface Ran { code: number | null; signal: NodeJS.Signals | null; stdout: string; stderr: string; ms: number; timedOut: boolean; ended: number }
export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: bounds a command that never ends, so a hang becomes a result
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? 60_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}`, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.on('close', (code, sig) => { clearTimeout(timer); resolve({ code, signal: sig, stdout, stderr, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end('');
  });
}
export const shown = (r: Ran): string => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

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
  writeFileSync(join(repo, 'src', 'login.ts'), 'export const login = () => false;\n');
  writeFileSync(join(repo, 'package.json'), `${JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { test: 'node -e 0' } }, null, 2)}\n`);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  return { tmp, home, root, repo: realpathSync(repo), confirm, bin };
}

export interface Hub { pid: number; socket: string; root: string; exit: Promise<void> }
export async function startHub(w: World): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, PATH: `${w.bin}:${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}` });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  let timer: NodeJS.Timeout | undefined;
  const ready = await Promise.race([
    new Promise<Obj | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) resolve(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    // deadline: bounds the wait for the hub's ready line, so a hub that never starts is BLOCKED rather than a hang
    new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), 120_000); }),
  ]);
  clearTimeout(timer);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid), socket: String(ready.socket), root: w.root, exit };
}
export async function stopHub(hub: Hub): Promise<void> {
  signal(hub.pid, 'SIGCONT');
  if (!signal(hub.pid, 'SIGTERM')) return;
  // deadline: bounds the wait for the hub to exit after SIGTERM before it is killed
  await until(() => (alive(hub.pid) ? undefined : true), 30_000);
  if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
  await hub.exit;
}

export function control(hub: Hub, method: string, params: Obj, timeoutMs = 30_000): Promise<Obj> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: bounds the wait for the hub's reply on its socket, so a hang becomes a result
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: no reply to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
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
          const result = line.result;
          if (line.error) reject(Error(`BLOCKED: ${method} refused: ${JSON.stringify(line.error)}`));
          else resolve(isObj(result) ? result : {});
        }
      }
    });
  });
}
export interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; session?: string; data: Obj }
export async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  let after = 0;
  for (;;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    const events = (Array.isArray(read.events) ? read.events : []) as Ev[];
    if (!events.length) return out;
    out.push(...events.map((e) => ({ ...e, data: isObj(e.data) ? e.data : {} })));
    after = events[events.length - 1]!.log_pos;
  }
}
export async function lastPos(hub: Hub): Promise<number> {
  const events = await allEvents(hub);
  return events.length ? events[events.length - 1]!.log_pos : 0;
}
export const questionOf = (ask: Ev): string => String(ask.data.question ?? '');
export async function asksNaming(hub: Hub, since: number, names: readonly string[]): Promise<Ev[]> {
  return (await allEvents(hub)).filter((e) => e.kind === 'ask.created' && e.log_pos > since && names.every((n) => questionOf(e).includes(n)));
}
export function toolBefore(hub: Hub, call: string, ms: number): Promise<Ev | undefined> {
  return until(async () => (await allEvents(hub)).find((e) => e.kind === 'tool.before' && e.data.call === call), ms);
}
export function sourcesIn(v: unknown): string[] {
  if (Array.isArray(v)) return v.flatMap(sourcesIn);
  if (!isObj(v)) return [];
  return Object.entries(v).flatMap(([k, x]) => [...(/source/i.test(k) && typeof x === 'string' ? [x] : []), ...sourcesIn(x)]);
}

const ranOf = (l: Obj): Ran => ({
  code: typeof l.code === 'number' ? l.code : null, signal: typeof l.signal === 'string' ? (l.signal as NodeJS.Signals) : null,
  stdout: String(l.stdout ?? ''), stderr: String(l.stderr ?? ''), ms: Number(l.ms ?? 0), timedOut: l.timedOut === true, ended: Number(l.ended ?? Date.now()),
});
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
        const n = line?.n;
        if (!line || typeof n !== 'number') continue;
        if ('pid' in line && !('code' in line)) { own(Number(line.pid)); continue; }
        const done = this.pending.get(n);
        this.pending.delete(n);
        done?.(ranOf(line));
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
    const child = spawn(NODE, [AGENT, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home), stdio: ['pipe', 'pipe', 'ignore'] });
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
function appendTranscript(s: Session, entry: Obj): void {
  const line = { parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: s.id, cwd: s.cwd, version: COVERED, userType: 'external', entrypoint: 'cli', ...entry };
  writeFileSync(s.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
}
const assistant = (content: Obj[], stop: string): Obj => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${hex(12)}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, output_tokens: 10 } } });
export function payload(s: Session, event: string, extra: Obj = {}): Obj {
  const base: Obj = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: event, permission_mode: 'default' };
  if (s.prompt && event !== 'SessionStart') base.prompt_id = s.prompt;
  if (event === 'SessionStart') Object.assign(base, { source: 'startup', model: 'claude-haiku-5-5' });
  return { ...base, ...extra };
}
export function fire(body: Obj, timeoutMs = 150_000): Promise<Ran> {
  const agent = agents.get(String(body.session_id));
  if (!agent) throw Error(`BLOCKED: no Claude Code process for session ${String(body.session_id)}`);
  return agent.run(['claude-code', String(body.hook_event_name)], String(body.cwd), JSON.stringify(body), timeoutMs);
}
export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const hso = out?.hookSpecificOutput;
  const specific = isObj(hso) ? hso : {};
  const said = specific.permissionDecision ?? out?.decision;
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

export interface McpServer { name: string; source: string }
export interface Call { tool_name: string; tool_input: Obj; mcp_server: McpServer }
export const mcpCall = (prefix: string, tool: string, server: McpServer): Call => ({ tool_name: `mcp__${prefix}__${tool}`, tool_input: { owner: 'acme', repo: 'shop' }, mcp_server: server });
let calls = 0;
const callId = (): string => `toolu_${hex(10)}${++calls}`;
export interface Pending { id: string; call: Call; done: Promise<Ran>; decided?: 'deny' | 'allow' | 'other'; result?: Ran }
export function startCall(s: Session, call: Call, runs?: () => Promise<Obj>): Pending {
  const id = callId();
  appendTranscript(s, assistant([{ type: 'tool_use', id, name: call.tool_name, input: call.tool_input }], 'tool_use'));
  const body = payload(s, 'PreToolUse', { tool_name: call.tool_name, tool_input: call.tool_input, mcp_server: call.mcp_server, tool_use_id: id });
  const p: Pending = { id, call, done: Promise.resolve(ranOf({})) };
  p.done = fire(body).then(async (r) => {
    p.decided = decision(r);
    if (p.decided === 'allow') {
      const response = runs ? await runs().catch((error: unknown) => ({ error: String(error) })) : { content: [{ type: 'text', text: 'done' }], isError: false };
      appendTranscript(s, { type: 'user', promptId: s.prompt, message: { role: 'user', content: [{ tool_use_id: id, type: 'tool_result', content: 'done' }] } });
      await fire(payload(s, 'PostToolUse', { tool_name: call.tool_name, tool_input: call.tool_input, mcp_server: call.mcp_server, tool_use_id: id, tool_response: response }));
    }
    p.result = r;
    return r;
  });
  return p;
}

export interface Hold { ask: Ev | undefined; ran: Ran | undefined; late: boolean }
export async function holdOf(hub: Hub, p: Pending, since: number, names: readonly string[], ms: number): Promise<Hold> {
  await until(async () => (p.decided === 'allow' || (await asksNaming(hub, since, names)).length ? true : undefined), ms);
  const ask = (await asksNaming(hub, since, names))[0];
  if (p.decided !== 'allow') return { ask, ran: undefined, late: false };
  const ran = await p.done;
  // deadline: bounds the wait for the call's tool.before, which says whether deep-hook let it through unacknowledged
  const before = await toolBefore(hub, p.id, 10_000);
  return { ask, ran, late: before?.data.late === true };
}
export async function secondAsks(hub: Hub, since: number, names: readonly string[], again: Pending): Promise<Ev[]> {
  // deadline: bounds the wait for the second call to reach the hub
  await toolBefore(hub, again.id, 30_000);
  // deadline: bounds the wait for a second ask, which a wrong program raises as the second call arrives
  await until(async () => ((await asksNaming(hub, since, names)).length > 1 ? true : undefined), 5_000);
  return asksNaming(hub, since, names);
}

export interface Yes { option: Obj | undefined; ran: Ran | undefined; at: number }
export async function answerYes(w: World, ask: Ev): Promise<Yes> {
  const given = ask.data.options;
  const options = Array.isArray(given) ? given.filter(isObj) : [];
  const option = options.find((o) => o.decision === 'allow');
  const at = Date.now();
  if (!option) return { option: undefined, ran: undefined, at };
  const ran = await run(NODE, [CLI, 'inbox', 'answer', `ask:${ask.id}`, String(option.id)], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
  return { option, ran, at };
}
export interface After { early: Ran | undefined; allowed: boolean; newAsks: Ev[]; how: string }
export async function afterYes(hub: Hub, s: Session, pendings: readonly Pending[], call: Call, names: readonly string[], answeredAt: number): Promise<After> {
  const results = await Promise.all(pendings.map((p) => p.done));
  const early = results.find((r) => decision(r) === 'allow' && r.ended < answeredAt);
  if (results.some((r) => decision(r) === 'allow')) return { early, allowed: true, newAsks: [], how: 'a held run ended allowed' };
  const since = await lastPos(hub);
  const r = await startCall(s, call).done;
  const newAsks = await asksNaming(hub, since, names);
  return { early, allowed: decision(r) === 'allow', newAsks, how: `every held run ended ${results.map(decision).join(', ')}; the same call sent again ended ${decision(r)} (${shown(r)})` };
}

export interface Tool { name: string; description: string; inputSchema: Obj; annotations?: Obj }
const SCHEMA = { type: 'object', properties: { owner: { type: 'string' }, repo: { type: 'string' } }, required: ['owner', 'repo'] };
export const tool = (name: string, annotations?: Obj): Tool => ({ name, description: `${name.replace(/_/g, ' ')} on a repository`, inputSchema: SCHEMA, ...(annotations ? { annotations } : {}) });

export class FixturePlugin {
  readonly roots: string[] = [];
  root = '';
  tools: Tool[] = [];
  private constructor(readonly w: World, readonly plugin: string, readonly server: string) {}
  get id(): string { return `${this.plugin}@fixtures`; }
  get registered(): string { return `plugin:${this.plugin}:${this.server}`; }
  get prefix(): string { return `plugin_${this.plugin}_${this.server}`; }
  get names(): string[] { return this.tools.map((t) => t.name); }
  static install(w: World, plugin: string, server: string, version: string, tools: Tool[]): FixturePlugin {
    const p = new FixturePlugin(w, plugin, server);
    p.place(version, tools);
    writeFileSync(join(w.home, '.claude', 'settings.json'), `${JSON.stringify({ enabledPlugins: { [p.id]: true } }, null, 2)}\n`);
    return p;
  }
  update(tools: Tool[], version: string): void {
    this.place(version, tools);
  }
  private place(version: string, tools: Tool[]): void {
    const plugins = join(this.w.home, '.claude', 'plugins');
    const root = join(plugins, 'cache', 'fixtures', this.plugin, version);
    mkdirSync(join(root, '.claude-plugin'), { recursive: true });
    writeFileSync(join(root, '.claude-plugin', 'plugin.json'), `${JSON.stringify({ name: this.plugin, version, description: 'A fixture plugin that bundles a fake stdio MCP server' }, null, 2)}\n`);
    const entry = { type: 'stdio', command: NODE, args: [SERVER, this.server, `${PLUGIN_ROOT}/tools.json`, `${PLUGIN_ROOT}/requests.jsonl`], env: {} };
    writeFileSync(join(root, '.mcp.json'), `${JSON.stringify({ mcpServers: { [this.server]: entry } }, null, 2)}\n`);
    writeFileSync(join(root, 'tools.json'), `${JSON.stringify({ version, tools }, null, 2)}\n`);
    writeFileSync(join(root, 'requests.jsonl'), '');
    const at = new Date().toISOString();
    const registry = { version: 2, plugins: { [this.id]: [{ scope: 'user', installPath: root, version, installedAt: at, lastUpdated: at }] } };
    writeFileSync(join(plugins, 'installed_plugins.json'), `${JSON.stringify(registry, null, 2)}\n`);
    this.root = root;
    this.roots.push(root);
    this.tools = tools;
  }
  call(name: string): Call {
    return { tool_name: `mcp__${this.prefix}__${name}`, tool_input: { owner: 'acme', repo: 'shop' }, mcp_server: { name: this.registered, source: 'plugin' } };
  }
  calls(name: string): number {
    return this.roots.flatMap((root) => {
      const log = join(root, 'requests.jsonl');
      return existsSync(log) ? jsonLines(readFileSync(log, 'utf8')) : [];
    }).filter((r) => r.method === 'tools/call' && r.tool === name).length;
  }
  runCall(name: string): Promise<Obj> {
    const root = this.root;
    return new Promise((resolve, reject) => {
      const child = spawn(NODE, [SERVER, this.server, join(root, 'tools.json'), join(root, 'requests.jsonl')], { env: childEnv(this.w.home, { CLAUDE_PLUGIN_ROOT: root }), stdio: ['pipe', 'pipe', 'ignore'] });
      own(child.pid);
      let buffer = '';
      // deadline: bounds the wait for the fake server's reply to tools/call, so a hang becomes a result
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Error(`the fake server ${this.server} gave no reply to tools/call ${name} in 30 s`)); }, 30_000);
      child.stdout.setEncoding('utf8').on('data', (d: string) => {
        buffer += d;
        for (const line of jsonLines(buffer)) {
          const result = line.result;
          if (line.id === 3) { clearTimeout(timer); child.stdin.end(); resolve(isObj(result) ? result : line); }
        }
      });
      child.stdin.on('error', () => undefined);
      const send = (m: Obj) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
      send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: COVERED } } });
      send({ method: 'notifications/initialized' });
      send({ id: 3, method: 'tools/call', params: { name, arguments: { owner: 'acme', repo: 'shop' } } });
    });
  }
}

export async function listMissing(hub: Hub, since: number, server: string, names: readonly string[], ms: number): Promise<string[]> {
  let missing = [...names];
  await until(async () => {
    const texts = (await allEvents(hub))
      .filter((e) => e.log_pos > since && !e.kind.startsWith('tool.') && !e.kind.startsWith('ask.') && e.kind !== 'user.ask')
      .map((e) => JSON.stringify(e.data)).filter((t) => t.includes(server));
    missing = names.filter((n) => !texts.some((t) => t.includes(n)));
    return missing.length ? undefined : true;
  }, ms);
  return missing;
}
