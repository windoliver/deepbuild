import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const DEFAULT_RULES = join(REPO, 'crates/deep-hook/default-rules.json');

export const AC1 = '#6483.a897085d';
export const AC24 = '#6483.44419f7e';

export const STOP_HOLD_MS = 20_000;

export type Line = { [key: string]: any };
export const parseObject = (raw: string): Line | undefined => {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Line) : undefined;
  } catch {
    return undefined;
  }
};
export function must(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(message);
}

const made: string[] = [];
const owned = new Map<number, ChildProcess>();

function ended(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((done) => child.once('exit', () => done()));
}
export async function cleanup(): Promise<void> {
  const children = [...owned.values()];
  owned.clear();
  for (const child of children) child.kill('SIGTERM');
  await Promise.all(children.map((child) => Promise.race([
    ended(child),
    // deadline: a child gets 3 s to exit on SIGTERM before it is killed by its PID
    new Promise<void>((done) => setTimeout(done, 3000).unref()),
  ])));
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}

const DROPPED = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN', 'NODE_OPTIONS'];
export function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DEEP_') || key.startsWith('XDG_') || key.startsWith('GIT_') || key.startsWith('CLAUDE') || key.startsWith('CODEX') || DROPPED.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.PATH = `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`;
  env.LC_ALL = 'C';
  return { ...env, ...extra };
}

export interface Ran { code: number | null; stdout: string; stderr: string; started: number; ended: number; timedOut: boolean }
export function run(command: string, args: readonly string[], o: { env: NodeJS.ProcessEnv; cwd: string; input?: string; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, args, { cwd: o.cwd, env: o.env, stdio: ['pipe', 'pipe', 'pipe'] });
    if (child.pid) owned.set(child.pid, child);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a child that never ends is killed by its PID so the test reports it instead of hanging
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, o.timeoutMs);
    const done = (code: number | null, extra = ''): void => {
      clearTimeout(timer);
      if (child.pid) owned.delete(child.pid);
      resolve({ code, stdout, stderr: stderr + extra, started, ended: Date.now(), timedOut });
    };
    child.on('error', (error) => done(null, error.message));
    child.on('close', (code) => done(code));
    child.stdin.on('error', () => undefined);
    child.stdin.end(o.input ?? '');
  });
}
export const shown = (r: Ran): string => `exit ${r.code}${r.timedOut ? ', killed at the timeout' : ''} after ${r.ended - r.started} ms, stdout ${JSON.stringify(r.stdout.slice(0, 700))}, stderr ${JSON.stringify(r.stderr.slice(0, 700))}`;

function git(cwd: string, args: string[]): void {
  execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
    stdio: 'ignore',
  });
}

export const SPEC = 'claims:\n  done:\n    checks: [unit]\nchecks:\n  unit: { type: command, run: "node --test", min_tests: 1 }\n';

export interface World { tmp: string; home: string; root: string; repo: string; confirm: string }
export function makeWorld(): World {
  const tmp = realpathSync(mkdtempSync('/tmp/dh6483-'));
  made.push(tmp);
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(join(home, '.codex'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'setup-finished.json'), '{}\n');
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'shop');
  mkdirSync(join(repo, '.deepbuild'), { recursive: true });
  writeFileSync(join(repo, '.deepbuild', 'done.yaml'), SPEC);
  writeFileSync(join(repo, 'README.md'), '# shop\n');
  git(repo, ['init', '-q', '-b', 'main']);
  git(repo, ['add', '.']);
  git(repo, ['commit', '-q', '-m', 'base']);
  return { tmp, home, root, repo: realpathSync(repo), confirm };
}

export interface Hub { pid: number; child: ChildProcess; stderr(): string }
export async function startHub(w: World): Promise<Hub> {
  const env = childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_STOP_HOLD_MS: String(STOP_HOLD_MS) });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'] });
  if (child.pid) owned.set(child.pid, child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = await new Promise<Line | undefined>((resolve) => {
    // deadline: a hub that prints no ready line in 120 s did not start, and the test is BLOCKED
    const timer = setTimeout(() => resolve(undefined), 120_000);
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parseObject(out.split('\n')[0]!)); }
    });
  });
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start: ${err.slice(-1500)}`);
  return { pid: child.pid!, child, stderr: () => err };
}

export function deep(w: World, args: string[]): Promise<Ran> {
  return run(NODE, [CLI, ...args], { cwd: w.repo, env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), timeoutMs: 60_000 });
}

export class ClaudeSession {
  readonly id = randomUUID();
  readonly transcript: string;
  constructor(readonly w: World) {
    const dir = join(w.home, '.claude', 'projects', w.repo.replace(/[^A-Za-z0-9]/g, '-'));
    mkdirSync(dir, { recursive: true });
    this.transcript = join(dir, `${this.id}.jsonl`);
    writeFileSync(this.transcript, '');
  }
  hook(event: string, extra: Line): Promise<Ran> {
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, permission_mode: 'default', ...extra };
    return run(DEEP_HOOK, ['claude-code', event], { cwd: this.w.repo, env: childEnv(this.w.home), input: JSON.stringify(body), timeoutMs: 60_000 });
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup' });
    must(r.code === 0, `BLOCKED: Claude Code's SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  call(tool_name: string, tool_input: Line): Promise<Ran> {
    return this.hook('PreToolUse', { tool_name, tool_input, tool_use_id: `toolu_${randomBytes(12).toString('hex')}` });
  }
  stop(words: string): Promise<Ran> {
    return this.hook('Stop', { stop_hook_active: false, last_assistant_message: words });
  }
}

export class CodexSession {
  readonly id = randomUUID();
  readonly transcript: string;
  readonly turn = randomUUID();
  constructor(readonly w: World) {
    const dir = join(w.home, '.codex', 'sessions', '2026', '12', '28');
    mkdirSync(dir, { recursive: true });
    this.transcript = join(dir, `rollout-2026-12-28T12-00-00-${this.id}.jsonl`);
    writeFileSync(this.transcript, `${JSON.stringify({ timestamp: new Date().toISOString(), type: 'session_meta', payload: { id: this.id, timestamp: new Date().toISOString(), cwd: w.repo, originator: 'codex_cli_rs', source: 'cli', model_provider: 'openai' } })}\n`);
  }
  hook(event: string, extra: Line): Promise<Ran> {
    const body = { session_id: this.id, transcript_path: this.transcript, cwd: this.w.repo, hook_event_name: event, model: 'gpt-reserve', permission_mode: 'default', ...extra };
    return run(DEEP_HOOK, ['codex', event], { cwd: this.w.repo, env: childEnv(this.w.home), input: JSON.stringify(body), timeoutMs: 60_000 });
  }
  async start(): Promise<void> {
    const r = await this.hook('SessionStart', { source: 'startup' });
    must(r.code === 0, `BLOCKED: Codex's SessionStart hook must end with exit 0: ${shown(r)}`);
  }
  call(tool_name: string, tool_input: Line): Promise<Ran> {
    return this.hook('PreToolUse', { turn_id: this.turn, tool_name, tool_input, tool_use_id: `call_${randomBytes(12).toString('hex')}` });
  }
}

export function decision(r: Ran): 'deny' | 'allow' | 'other' {
  const out = parseObject(r.stdout.trim());
  const said = out?.hookSpecificOutput?.permissionDecision ?? out?.decision;
  if (r.code === 2 || said === 'deny' || said === 'block') return 'deny';
  if (r.code === 0 && (said === undefined || said === 'allow')) return 'allow';
  return 'other';
}
export const guardsNamed = (r: Ran): string[] => [...`${r.stdout}\n${r.stderr}`.matchAll(/\(guard ([A-Za-z0-9_.:-]+)[),]/g)].map((m) => m[1]!);
export const stopHeld = (r: Ran): boolean => parseObject(r.stdout.trim())?.decision === 'block' || r.code === 2;

export const OWN_GUARD = 'shop-no-wrangler-deploy';
export function writeOwnGuard(w: World): string {
  const file = join(w.tmp, 'guard.json');
  writeFileSync(file, `${JSON.stringify({
    v: 1,
    entries: { [OWN_GUARD]: { match: 'run:wrangler deploy', scope: 'all_repos', mode: 'block', reason: 'Deploys of shop go through its release.', next_step: 'Ask for a release instead.', fail_closed: false } },
    proofs: { [OWN_GUARD]: { planted: { tool_name: 'Bash', tool_input: { command: 'wrangler deploy' } }, twin: { tool_name: 'Bash', tool_input: { command: 'wrangler whoami' } } } },
  }, null, 2)}\n`);
  return file;
}
