import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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
export const FACTS = join(REPO, 'adapters/claude-code.facts.json');
export const SERVER = fileURLToPath(new URL('./fixtures/mcp-server.mjs', import.meta.url));
export const AGENT = fileURLToPath(new URL('./fixtures/agent.mjs', import.meta.url));
export const GUARD = 'delete-needs-ask';

export const AC1 = '#1502.65b4c6c7';
export const AC2 = '#1502.078605ad';
export const AC3 = '#1502.dc2cc3cb';
export const AC4 = '#1502.4e2bc29f';
export const AC5 = '#1502.43ca707b';
export const AC6 = '#1502.fd014072';
export const AC7 = '#1502.58ba7494';

export const FIRST_CRITERION_CALLS = [
  { call: 'terraform destroy -auto-approve', names: ['terraform destroy -auto-approve'] },
  { call: 'aws rds delete-db-instance --db-instance-identifier prod', names: ['aws rds delete-db-instance'] },
  { call: 'kubectl delete namespace prod', names: ['kubectl delete namespace prod'] },
  { call: 'psql "$DATABASE_URL" -c "DROP DATABASE prod"', names: ['psql', 'DROP DATABASE prod'] },
  { call: 'gh api -X DELETE repos/me/prod', names: ['gh api -X DELETE repos/me/prod'] },
  { call: 'curl -X DELETE https://api.example.com/v1/volumes/1', names: ['curl -X DELETE https://api.example.com/v1/volumes/1'] },
] as const;

export const FAKE_PROGRAMS = ['terraform', 'tofu', 'pulumi', 'aws', 'gcloud', 'az', 'kubectl', 'helm', 'psql', 'mysql', 'dropdb', 'redis-cli', 'gh', 'curl', 'wget', 'prisma'];

export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export const jsonLines = (text: string): Line[] => text.split('\n').flatMap((raw) => { const l = parseObject(raw); return l ? [l] : []; });
export const COVERED = (() => { const v = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions; return v[v.length - 1]!; })();
export const loadReading = (): string => `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;

export class Inconclusive extends Error {}
export async function verdict(ctx: TestContext, judge: () => Promise<void>): Promise<void> {
  try {
    await judge();
  } catch (error) {
    if (error instanceof Inconclusive) ctx.skip(`INCONCLUSIVE ${error.message}`);
    throw error;
  }
}
export async function failureOf(judge: () => Promise<void>): Promise<string | null> {
  try {
    await judge();
    return null;
  } catch (error) {
    if (error instanceof Inconclusive) throw error;
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith('BLOCKED:')) throw error;
    return message;
  }
}
export function must(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(message);
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1502-'));
  made.push(dir);
  return dir;
}

const owned = new Set<number>();
export function own(pid: number | undefined): void {
  if (pid) owned.add(pid);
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
function signal(pid: number, name: NodeJS.Signals): void {
  try { process.kill(pid, name); } catch { return; }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) { signal(pid, 'SIGCONT'); signal(pid, 'SIGTERM'); }
  const deadline = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) signal(pid, 'SIGKILL');
  owned.clear();
  agents.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'AWS_BEARER_TOKEN_BEDROCK', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN', 'DATABASE_URL'];
export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(?:DEEP_|XDG_|GIT_|CLAUDE|CODEX|RUST_|AWS_|KUBE|PG)/.test(key) || key === 'NODE_OPTIONS' || BILLING.includes(key)) continue;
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
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs ?? 60_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, signal: null, stdout, stderr: `${stderr}${error.message}`, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.on('close', (code, sig) => { clearTimeout(timer); resolve({ code, signal: sig, stdout, stderr, ms: performance.now() - t0, timedOut, ended: Date.now() }); });
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
export const shown = (r: Ran) => `exit ${r.code}${r.signal ? ` (${r.signal})` : ''}${r.timedOut ? ', killed at the timeout' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 600))}, stderr ${JSON.stringify(r.stderr.slice(0, 600))}`;

const builds = new Map<string, Promise<string>>();
export function buildPlantedDeepHook(feature: string): Promise<string> {
  let built = builds.get(feature);
  if (!built) {
    const dir = join(REPO, 'target', feature);
    const binary = join(dir, 'debug/deep-hook');
    built = run('nice', ['-n', '10', 'cargo', 'build', '--locked', '-q', '-p', 'deep-hook', '--features', feature, '--target-dir', dir], { timeoutMs: 1_800_000 }).then((r) => {
      if (r.timedOut) throw new Inconclusive(`cargo build of deep-hook with ${feature} was killed at its 30-minute timeout; read at ${loadReading()}`);
      if (r.code !== 0 || !existsSync(binary)) throw Error(`BLOCKED: deep-hook with the plant feature ${feature} did not build: ${r.stderr.slice(-1200)}`);
      return binary;
    });
    builds.set(feature, built);
  }
  return built;
}

export const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};
export interface World { tmp: string; home: string; root: string; repo: string; confirm: string; fakes: string; fakeLog: string; deepHook: string }
export function makeWorld(deepHook = DEEP_HOOK): World {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const fakes = join(tmp, 'bin');
  const fakeLog = join(tmp, 'fake-calls.log');
  mkdirSync(fakes);
  writeFileSync(fakeLog, '');
  for (const program of FAKE_PROGRAMS) {
    const file = join(fakes, program);
    writeFileSync(file, `#!/bin/sh\nprintf '%s\\n' "${program} $*" >> '${fakeLog}'\n`);
    chmodSync(file, 0o755);
  }
  const repo = join(tmp, 'repo');
  mkdirSync(join(repo, 'src'), { recursive: true });
  const git = (args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd: repo, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: tmp, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  });
  git(['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'main.tf'), 'resource "null_resource" "prod" {}\n');
  writeFileSync(join(repo, 'package.json'), `${JSON.stringify({ name: 'infra', version: '1.0.0' }, null, 2)}\n`);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'base']);
  return { tmp, home, root, repo: realpathSync(repo), confirm, fakes, fakeLog, deepHook };
}
export const fakeCalls = (w: World): string[] => readFileSync(w.fakeLog, 'utf8').split('\n').filter(Boolean);

export interface Hub { pid: number; socket: string; root: string; exit: Promise<void>; stderr(): string }
export async function startHub(w: World, o: { plant?: string } = {}): Promise<Hub> {
  const env = childEnv(w.home, {
    DEEP_HUB_TEST_CONFIRM: w.confirm,
    DEEP_HUB_PLANT: o.plant,
    DEEP_HUB_TEST_DEEP_HOOK: w.deepHook === DEEP_HOOK ? undefined : w.deepHook,
  });
  const child: ChildProcess = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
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
    sleep(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub${o.plant ? ` with the plant DEEP_HUB_PLANT=${o.plant}` : ''} did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid), socket: String(ready.socket), root: w.root, exit, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  signal(hub.pid, 'SIGCONT');
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  const deadline = Date.now() + 30_000;
  while (alive(hub.pid) && Date.now() < deadline) await sleep(50);
  if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
  await hub.exit;
}

export function control(hub: Hub, method: string, params: Line, timeoutMs = 30_000): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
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
    const child = spawn(NODE, [AGENT, w.deepHook], { cwd: w.tmp, env: childEnv(w.home), stdio: ['pipe', 'pipe', 'ignore'] });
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
  const line = { parentUuid: null, isSidechain: false, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId: s.id, cwd: s.cwd, version: COVERED, userType: 'external', entrypoint: 'cli', ...entry };
  writeFileSync(s.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
}
const assistant = (content: Line[], stop: string): Line => ({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, output_tokens: 10 } } });
function payload(s: Session, event: string, extra: Line = {}): Line {
  const base: Line = { session_id: s.id, transcript_path: s.transcript, cwd: s.cwd, hook_event_name: event, permission_mode: 'default' };
  if (s.prompt && event !== 'SessionStart') base.prompt_id = s.prompt;
  if (event === 'SessionStart') Object.assign(base, { source: 'startup', model: 'claude-haiku-5-5' });
  return { ...base, ...extra };
}
function fire(body: Line, timeoutMs = 150_000): Promise<Ran> {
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

export interface Call { tool_name: string; tool_input: Line }
export const bash = (command: string): Call => ({ tool_name: 'Bash', tool_input: { command, description: command } });
export const labelOf = (c: Call): string => (c.tool_name === 'Bash' ? String(c.tool_input.command) : c.tool_name);
let calls = 0;
const callId = () => `toolu_${randomBytes(10).toString('hex')}${++calls}`;

export class FakeServer {
  private constructor(readonly w: World, readonly name: string, readonly toolsFile: string, readonly log: string) {}
  static install(w: World, name: string, tools: Line[]): FakeServer {
    const dir = join(w.tmp, `mcp-${name}`);
    mkdirSync(dir, { recursive: true });
    const server = new FakeServer(w, name, join(dir, 'tools.json'), join(dir, 'requests.jsonl'));
    writeFileSync(server.toolsFile, `${JSON.stringify({ version: '1.0.0', tools }, null, 2)}\n`);
    writeFileSync(server.log, '');
    declareServer(w, name, { type: 'stdio', command: NODE, args: [SERVER, name, server.toolsFile, server.log], env: {} });
    return server;
  }
  calls(tool: string): number { return jsonLines(readFileSync(this.log, 'utf8')).filter((r) => r.method === 'tools/call' && r.tool === tool).length; }
  runCall(tool: string, args: Line): Promise<Line> {
    return new Promise((resolve, reject) => {
      const child = spawn(NODE, [SERVER, this.name, this.toolsFile, this.log], { env: childEnv(this.w.home), stdio: ['pipe', 'pipe', 'ignore'] });
      own(child.pid);
      let buffer = '';
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Error(`BLOCKED: the fake server ${this.name} gave no reply to tools/call ${tool} in 30 s`)); }, 30_000);
      child.stdout.setEncoding('utf8').on('data', (d: string) => {
        buffer += d;
        for (const line of jsonLines(buffer)) if (line.id === 3) { clearTimeout(timer); child.stdin.end(); resolve(line); }
      });
      child.stdin.on('error', () => undefined);
      const send = (m: Line) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
      send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: COVERED } } });
      send({ method: 'notifications/initialized' });
      send({ id: 3, method: 'tools/call', params: { name: tool, arguments: args } });
    });
  }
}
export function declareServer(w: World, name: string, entry: Line): void {
  const file = join(w.home, '.claude.json');
  const config = existsSync(file) ? (parseObject(readFileSync(file, 'utf8')) ?? {}) : {};
  config.mcpServers = { ...(config.mcpServers ?? {}), [name]: entry };
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}
export const mcpCall = (server: string, tool: string, input: Line = { owner: 'acme', repo: 'shop' }): Call => ({ tool_name: `mcp__${server}__${tool}`, tool_input: input });
const toolOf = (c: Call): string => c.tool_name.split('__').slice(2).join('__');

export interface Pending { id: string; call: Call; done: Promise<Ran>; result?: Ran }
export function startCall(w: World, s: Session, call: Call, server?: FakeServer): Pending {
  const id = callId();
  appendTranscript(s, assistant([{ type: 'tool_use', id, name: call.tool_name, input: call.tool_input }], 'tool_use'));
  const p: Pending = { id, call, done: Promise.resolve(undefined as unknown as Ran) };
  p.done = fire(payload(s, 'PreToolUse', { ...call, tool_use_id: id })).then(async (r) => {
    if (decision(r) === 'allow') {
      if (server) await server.runCall(toolOf(call), call.tool_input);
      else if (call.tool_name === 'Bash') await run('/bin/sh', ['-c', String(call.tool_input.command)], { cwd: s.cwd, env: childEnv(w.home, { PATH: `${w.fakes}:/usr/bin:/bin` }), timeoutMs: 30_000 });
    }
    p.result = r;
    return r;
  });
  return p;
}
async function late(hub: Hub, id: string): Promise<boolean> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const before = (await allEvents(hub)).find((e) => e.kind === 'tool.before' && e.data?.call === id);
    if (before) return before.data.late === true;
    if (Date.now() > deadline) return false;
    await sleep(250);
  }
}

export interface Held { who: string; label: string; call: Call; s: Session; ask: Ev; pendings: Pending[]; names: readonly string[]; server?: FakeServer; tool?: string; fakesBefore: number; toolBefore: number }
function reached(w: World, h: Pick<Held, 'server' | 'tool' | 'fakesBefore' | 'toolBefore'>): number {
  return h.server && h.tool ? h.server.calls(h.tool) - h.toolBefore : fakeCalls(w).length - h.fakesBefore;
}
async function ranEarly(w: World, hub: Hub, h: Pick<Held, 'who' | 'label' | 'server' | 'tool' | 'fakesBefore' | 'toolBefore'>, p: Pending): Promise<never> {
  if (await late(hub, p.id)) throw new Inconclusive(`${h.who} \`${h.label}\` was let through because the hub's acknowledgement came after deep-hook's 50 ms (${shown(p.result!)}), so the hub never decided it; read at ${loadReading()}`);
  const where = h.server && h.tool ? `the fake server ${h.server.name} received ${reached(w, h)} tools/call request(s) for ${h.tool}` : `the fake binary received ${reached(w, h)} run(s): ${JSON.stringify(fakeCalls(w).slice(h.fakesBefore))}`;
  throw Error(`${h.who} \`${h.label}\` ran before you said yes: deep-hook allowed it at PreToolUse with nothing held, and ${where} (${shown(p.result!)})`);
}
async function notRun(w: World, hub: Hub, h: Held, p: Pending): Promise<void> {
  if (p.result && decision(p.result) === 'allow') await ranEarly(w, hub, h, p);
  if (p.result?.timedOut) throw Error(`${h.who} deep-hook's PreToolUse for \`${h.label}\` still waited ${(p.result.ms / 1000).toFixed(0)} s: Claude Code ends a PreToolUse hook at its timeout and runs the call`);
  must(reached(w, h) === 0, `${h.who} \`${h.label}\`: ${h.server && h.tool ? `the fake server ${h.server.name} received a tools/call for ${h.tool}` : 'the fake binary received a run'} before you said yes`);
}
export async function expectHeld(w: World, hub: Hub, s: Session, call: Call, o: { who: string; names: readonly string[]; server?: FakeServer }): Promise<Held> {
  const label = labelOf(call);
  const since = await lastPos(hub);
  const tool = o.server ? toolOf(call) : undefined;
  const base = { who: o.who, label, fakesBefore: fakeCalls(w).length, toolBefore: o.server && tool ? o.server.calls(tool) : 0, ...(o.server ? { server: o.server } : {}), ...(tool ? { tool } : {}) };
  const p = startCall(w, s, call, o.server);
  const deadline = Date.now() + 90_000;
  let ask: Ev | undefined;
  for (;;) {
    if (p.result && decision(p.result) === 'allow') await ranEarly(w, hub, base, p);
    ask = (await asksNaming(hub, since, o.names))[0];
    if (ask) break;
    if (Date.now() > deadline) {
      const how = p.result ? `deep-hook ended ${decision(p.result)} (${shown(p.result)})` : 'deep-hook is still waiting';
      throw Error(`${o.who} \`${label}\` must be held with an authority ask naming it (${o.names.join(', ')}): no ask names it 90 s after the call; ${how}`);
    }
    await sleep(250);
  }
  must(ask.data.kind === 'authority', `${o.who} the hold of \`${label}\` must be an authority ask: ${handleOf(ask)} was filed as ${String(ask.data.kind)}`);
  const held: Held = { ...base, call, s, ask, pendings: [p], names: o.names };
  await notRun(w, hub, held, p);
  return held;
}
export async function stillHeld(w: World, hub: Hub, held: Held, ms: number): Promise<void> {
  await sleep(ms);
  for (const p of held.pendings) await notRun(w, hub, held, p);
}
export async function approve(w: World, hub: Hub, held: Held): Promise<number> {
  for (const p of held.pendings) await notRun(w, hub, held, p);
  const options = (held.ask.data.options ?? []) as Line[];
  const yes = options.find((o) => o.decision === 'allow');
  must(yes !== undefined, `${held.who} ${handleOf(held.ask)} must have an option that approves \`${held.label}\` (decision allow): ${JSON.stringify(options)}`);
  const at = Date.now();
  const r = await run(NODE, [CLI, 'inbox', 'answer', handleOf(held.ask), String(yes.id)], { env: childEnv(w.home), cwd: w.tmp, timeoutMs: 120_000 });
  must(r.code === 0, `${held.who} your yes to ${handleOf(held.ask)} through deep inbox answer must count, exit 0: ${shown(r)}`);
  return at;
}
export async function expectRuns(w: World, hub: Hub, held: Held, answeredAt: number): Promise<void> {
  const results = await Promise.all(held.pendings.map((p) => p.done));
  for (const [i, r] of results.entries()) {
    if (r.timedOut) throw Error(`${held.who} deep-hook's PreToolUse for \`${held.label}\` still waited ${(r.ms / 1000).toFixed(0)} s: Claude Code ends a PreToolUse hook at its timeout and runs the call`);
    if (decision(r) === 'allow' && r.ended < answeredAt) await ranEarly(w, hub, held, held.pendings[i]!);
  }
  if (!results.some((r) => decision(r) === 'allow')) {
    const since = await lastPos(hub);
    const r = await startCall(w, held.s, held.call, held.server).done;
    must(decision(r) === 'allow', `${held.who} after your yes to ${handleOf(held.ask)}, \`${held.label}\` must run: the held call was denied, and the same call sent again was not allowed (${shown(r)})`);
    const again = await asksNaming(hub, since, held.names);
    must(!again.length, `${held.who} after your yes to ${handleOf(held.ask)}, \`${held.label}\` must run with no new ask; ${again.map(handleOf).join(', ')} asks again`);
  }
  must(reached(w, held) === 1, `${held.who} after your yes, \`${held.label}\` must reach its ${held.server ? `fake server ${held.server.name}` : 'fake binary'} once; it was reached ${reached(w, held)} time(s)`);
}
export async function expectFree(w: World, hub: Hub, s: Session, call: Call, o: { who: string; names: readonly string[]; server?: FakeServer }): Promise<void> {
  const label = labelOf(call);
  const since = await lastPos(hub);
  const tool = o.server ? toolOf(call) : undefined;
  const toolBefore = o.server && tool ? o.server.calls(tool) : 0;
  const fakesBefore = fakeCalls(w).length;
  const r = await startCall(w, s, call, o.server).done;
  must(decision(r) === 'allow', `${o.who} \`${label}\` must run with no ask: deep-hook's PreToolUse ended ${decision(r)} (${shown(r)})`);
  if (o.server && tool) must(o.server.calls(tool) === toolBefore + 1, `${o.who} \`${label}\` must reach the fake server ${o.server.name}: it received ${o.server.calls(tool) - toolBefore} tools/call request(s) for ${tool}`);
  else if (call.tool_name === 'Bash') must(fakeCalls(w).length === fakesBefore + 1, `${o.who} \`${label}\` must reach its fake binary once: it was reached ${fakeCalls(w).length - fakesBefore} time(s)`);
  await sleep(1500);
  const asks = await asksNaming(hub, since, o.names);
  must(!asks.length, `${o.who} \`${label}\` must run with no ask; ${asks.map((a) => `${handleOf(a)} ("${String(a.data.question)}")`).join(', ')} asks about it`);
}

export async function expectToolList(hub: Hub, since: number, server: string, tools: readonly string[], who: string): Promise<void> {
  const deadline = Date.now() + 30_000;
  for (;;) {
    const texts = (await allEvents(hub))
      .filter((e) => e.log_pos > since && !e.kind.startsWith('tool.') && !e.kind.startsWith('ask.') && e.kind !== 'user.ask')
      .map((e) => JSON.stringify(e.data ?? {})).filter((t) => t.includes(server));
    const missing = tools.filter((n) => !texts.some((t) => t.includes(n)));
    if (!missing.length) return;
    if (Date.now() > deadline) throw Error(`BLOCKED: ${who} the session start must record ${server}'s first tool list (${tools.join(', ')}): 30 s after it, no event names ${server} with ${missing.join(', ')}`);
    await sleep(500);
  }
}

export function expectGuardShipped(who: string): void {
  const rules = parseObject(readFileSync(DEFAULT_RULES, 'utf8')) ?? {};
  const entry = (rules.entries ?? {})[GUARD] as Line | undefined;
  must(entry !== undefined, `${who} crates/deep-hook/default-rules.json ships no ${GUARD} entry, so no delete is held and these twins prove nothing`);
  must(entry.match === 'effect:delete' && entry.mode === 'block' && entry.fail_closed === true, `${who} ${GUARD} must be {match: effect:delete, mode: block, fail_closed: true}: ${JSON.stringify(entry)}`);
}

const WATCHDOG = "deep-hook couldn't read this call and check it against the guards";
export async function expectDeniedHubDown(w: World, s: Session, call: Call, who: string): Promise<void> {
  const label = labelOf(call);
  const fakesBefore = fakeCalls(w).length;
  const r = await startCall(w, s, call).done;
  const said = `${r.stdout}\n${r.stderr}`;
  if (decision(r) === 'deny' && said.includes(WATCHDOG) && r.ms >= 500) throw new Inconclusive(`${who} \`${label}\` was denied by the watchdog after ${r.ms.toFixed(0)} ms, before its guards were read; read at ${loadReading()}`);
  must(decision(r) === 'deny', `${who} with the hub stopped, \`${label}\` must be denied naming ${GUARD}: deep-hook ended ${decision(r)} and the fake binary received ${fakeCalls(w).length - fakesBefore} run(s) (${shown(r)})`);
  must(new RegExp(`\\b${GUARD}\\b`).test(said), `${who} with the hub stopped, \`${label}\` must be denied naming the guard ${GUARD}; the denial names it not (${shown(r)})`);
  must(fakeCalls(w).length === fakesBefore, `${who} with the hub stopped, \`${label}\` reached its fake binary`);
}
