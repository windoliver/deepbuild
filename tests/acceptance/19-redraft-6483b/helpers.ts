import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Obj = { [key: string]: any };
export interface Ran { code: number | null; signal: string | null; stdout: string; stderr: string; ms: number; endedAt: number; timedOut: boolean }

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');
const FACTS = join(REPO, 'adapters/claude-code.facts.json');
const AGENT_PROCESS = fileURLToPath(new URL('./agent-process.mjs', import.meta.url));
const COVERED = (() => { const v = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions; return v[v.length - 1]!; })();
const HOOK_BOUND_MS = 150_000;

const pause = (ms: number): Promise<void> => new Promise((done) => {
  // deadline: bounds a hub start or paces a process's exit at its own bound
  setTimeout(done, ms);
});
const parseObject = (raw: string): Obj | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Obj) : undefined;
  } catch {
    return undefined;
  }
};
export const loadReading = (): string => `1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`;
export const shown = (r: Ran): string => `exit ${r.code}${r.timedOut ? ', killed at its bound' : ''} after ${r.ms.toFixed(0)} ms, stdout ${JSON.stringify(r.stdout.slice(0, 800))}, stderr ${JSON.stringify(r.stderr.slice(0, 800))}`;

const made: string[] = [];
const owned = new Set<number>();
const own = (pid: number | undefined): void => { if (pid) owned.add(pid); };
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}
function signal(pid: number, name: NodeJS.Signals): void {
  try { process.kill(pid, name); } catch { return; }
}
export async function cleanup(): Promise<void> {
  for (const pid of owned) signal(pid, 'SIGTERM');
  for (let tries = 0; tries < 100 && [...owned].some(alive); tries++) await pause(50);
  for (const pid of owned) if (alive(pid)) signal(pid, 'SIGKILL');
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY'];
function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || key === 'NODE_OPTIONS' || key === 'NODE_TEST_CONTEXT' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

function git(cwd: string, args: readonly string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

function requireBuilt(): void {
  for (const [what, path] of [['the deep CLI (npm run build --workspaces)', CLI], ['deep-hook (cargo build -p deep-hook)', DEEP_HOOK]] as const) {
    if (!existsSync(path)) throw Error(`BLOCKED: ${what} is not built at ${path}`);
  }
}

export interface World { tmp: string; home: string; root: string; repo: string; env: NodeJS.ProcessEnv }
export const DONE_YAML = '.deepbuild/done.yaml';
function makeWorld(): World {
  const tmp = realpathSync(mkdtempSync('/tmp/dh6483b-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(home, '.codex'), { recursive: true });
  writeFileSync(join(home, '.codex/config.toml'), 'model = "gpt-reserve"\n');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'setup-finished.json'), '{}\n');
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const repo = join(tmp, 'shop');
  mkdirSync(join(repo, '.deepbuild'), { recursive: true });
  git(repo, ['init', '-q', '-b', 'main']);
  writeFileSync(join(repo, 'package.json'), `${JSON.stringify({ name: 'dh6483b-shop', private: true, scripts: { dev: 'vite' } }, null, 2)}\n`);
  writeFileSync(join(repo, DONE_YAML), 'checks:\n  - npm test\n');
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'the shop and its definition of done']);
  git(repo, ['remote', 'add', 'origin', join(tmp, 'origin.git')]);
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  return { tmp, home, root, repo: realpathSync(repo), env };
}

export interface Hub { pid: number; exit: Promise<void>; stderr(): string }
async function startHub(w: World): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: w.env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const exit = new Promise<void>((done) => child.on('exit', () => done()));
  const ready = await Promise.race([
    new Promise<Obj | undefined>((done) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) done(parseObject(out.split('\n')[0]!));
      });
    }),
    exit.then(() => undefined),
    pause(120_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: Number(ready.pid ?? child.pid), exit, stderr: () => err };
}
async function stopHub(hub: Hub): Promise<void> {
  signal(hub.pid, 'SIGTERM');
  for (let tries = 0; tries < 600 && alive(hub.pid); tries++) await pause(50);
  if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
  await hub.exit;
}

function runCli(w: World, args: readonly string[]): Promise<Ran> {
  const began = performance.now();
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: w.repo, env: w.env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a deep command that never ends fails the test instead of hanging it
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 120_000);
    child.on('close', (code, sig) => {
      clearTimeout(timer);
      resolve({ code, signal: sig, stdout, stderr, ms: performance.now() - began, endedAt: Date.now(), timedOut });
    });
  });
}
export async function deepOff(w: World): Promise<Ran> {
  const r = await runCli(w, ['off']);
  if (r.code !== 0) throw Error(`BLOCKED: deep off, with the OS standing in as confirming you, must exit 0: ${shown(r)}`);
  return r;
}

class AgentProcess {
  private n = 0;
  private buffer = '';
  private readonly pending = new Map<number, (r: Ran) => void>();
  private readonly child: ChildProcess;
  constructor(w: World, env: Record<string, string>) {
    const child: ChildProcess = spawn(NODE, [AGENT_PROCESS, DEEP_HOOK], { cwd: w.tmp, env: childEnv(w.home, env), stdio: ['pipe', 'pipe', 'ignore'] });
    own(child.pid);
    child.stdin!.on('error', () => undefined);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      this.buffer += d;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = parseObject(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        if (!line || typeof line.n !== 'number') continue;
        if ('pid' in line && !('code' in line)) { own(Number(line.pid)); continue; }
        const answered = this.pending.get(line.n);
        this.pending.delete(line.n);
        answered?.(line as unknown as Ran);
      }
    });
    this.child = child;
  }
  run(args: readonly string[], cwd: string, input: string): Promise<Ran> {
    const n = ++this.n;
    return new Promise((resolve) => {
      this.pending.set(n, resolve);
      this.child.stdin!.write(`${JSON.stringify({ n, args, cwd, input, timeoutMs: HOOK_BOUND_MS })}\n`);
    });
  }
}

export function allowed(r: Ran): boolean {
  if (r.code !== 0 || r.timedOut) return false;
  const out = parseObject(r.stdout.trim());
  const decision = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  return decision === undefined || decision === 'allow' || decision === 'approve';
}
export function deniedBy(r: Ran, guard: string): boolean {
  const out = parseObject(r.stdout.trim());
  const decision = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  const denied = r.code === 2 || decision === 'deny' || decision === 'block';
  return denied && `${r.stdout}\n${r.stderr}`.includes(`guard ${guard}`);
}
export function stopHeld(r: Ran): boolean {
  const out = parseObject(r.stdout.trim());
  return r.code === 2 || out?.decision === 'block' || out?.continue === false || r.timedOut;
}

export class ClaudeSession {
  readonly id = randomUUID();
  private readonly transcript: string;
  private readonly agent: AgentProcess;
  private parent: string | null = null;
  constructor(w: World, readonly cwd: string) {
    this.transcript = join(w.home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.agent = new AgentProcess(w, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: cwd });
  }
  private entry(value: Obj): void {
    const uuid = randomUUID();
    const line = { parentUuid: this.parent, isSidechain: false, ...value, uuid, timestamp: new Date().toISOString(), userType: 'external', entrypoint: 'cli', cwd: this.cwd, sessionId: this.id, version: COVERED, gitBranch: 'main' };
    this.parent = uuid;
    writeFileSync(this.transcript, `${JSON.stringify(line)}\n`, { flag: 'a' });
  }
  private hook(event: string, fields: Obj = {}): Promise<Ran> {
    const body: Obj = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, permission_mode: 'default', ...fields };
    return this.agent.run(['claude-code', event], this.cwd, JSON.stringify(body));
  }
  async start(): Promise<void> {
    this.entry({ type: 'user', message: { role: 'user', content: 'keep the shop running' } });
    const r = await this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' });
    if (r.code !== 0) throw Error(`BLOCKED: the SessionStart hook in ${this.cwd} must end with exit 0: ${shown(r)}`);
  }
  private assistant(content: Obj[], stop: string): void {
    this.entry({ type: 'assistant', message: { model: 'claude-haiku-5-5', id: `msg_${randomBytes(12).toString('hex')}`, type: 'message', role: 'assistant', content, stop_reason: stop, usage: { input_tokens: 2, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 10 } } });
  }
  before(tool_name: string, tool_input: Obj): Promise<Ran> {
    const id = `toolu_${randomBytes(12).toString('hex')}`;
    this.assistant([{ type: 'tool_use', id, name: tool_name, input: tool_input }], 'tool_use');
    return this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: id });
  }
  bash(command: string): Promise<Ran> {
    return this.before('Bash', { command, description: command });
  }
  editDoneYaml(): Promise<Ran> {
    const path = join(this.cwd, DONE_YAML);
    return this.before('Edit', { file_path: path, old_string: '  - npm test\n', new_string: '', replace_all: false });
  }
  stop(): Promise<Ran> {
    this.assistant([{ type: 'text', text: 'Done.' }], 'end_turn');
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: 'Done.' });
  }
}

export class CodexSession {
  readonly id = randomUUID();
  private readonly transcript: string;
  private readonly agent: AgentProcess;
  private turn = randomUUID();
  constructor(w: World, readonly cwd: string) {
    this.transcript = join(w.home, '.codex/sessions', `rollout-${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.agent = new AgentProcess(w, {});
  }
  private hook(event: string, fields: Obj = {}): Promise<Ran> {
    const body: Obj = { session_id: this.id, turn_id: this.turn, transcript_path: this.transcript, cwd: this.cwd, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'default', ...fields };
    return this.agent.run(['codex', event], this.cwd, JSON.stringify(body));
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup' });
    if (r.code !== 0) throw Error(`BLOCKED: the Codex SessionStart hook in ${this.cwd} must end with exit 0: ${shown(r)}`);
  }
  bash(command: string): Promise<Ran> {
    return this.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: `call_${randomBytes(12).toString('hex')}` });
  }
}

export async function withHub<T>(work: (w: World, hub: Hub) => Promise<T>): Promise<T> {
  requireBuilt();
  const w = makeWorld();
  const hub = await startHub(w);
  try {
    return await work(w, hub);
  } finally {
    await stopHub(hub);
  }
}
