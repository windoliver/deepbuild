import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll } from 'vitest';

export const AC8 = 'AC8 #1015.6118ebcf';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const NODE = process.execPath;
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const MATCHED = 'cargo test --workspace';
export const FOCUSED = 'cargo test -p cart';
export const FAIL_OPEN_MS = 50;
export const MATCHING_MS = 1;

export type Obj = { [key: string]: any };

const made: string[] = [];
const owned = new Set<ChildProcess>();
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1015r-'));
  made.push(dir);
  return dir;
}
const running = (child: ChildProcess): boolean => child.exitCode === null && child.signalCode === null;
function ended(child: ChildProcess, graceMs: number): Promise<void> {
  if (!running(child)) return Promise.resolve();
  return new Promise((done) => {
    const kill = setTimeout(() => { if (running(child)) child.kill('SIGKILL'); }, graceMs); // deadline: a hub that hasn't stopped by then is killed by its PID
    child.once('exit', () => { clearTimeout(kill); done(); });
    child.kill('SIGTERM');
  });
}
afterAll(async () => {
  await Promise.all([...owned].map((child) => ended(child, 3000)));
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const MARKERS = /^(CLAUDE|CURSOR|GROK|CODEX|ANTHROPIC|OPENAI|AWS_BEARER|DEEP_|XDG_|GIT_)/;
export function cleanEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!MARKERS.test(key) && key !== 'NODE_OPTIONS' && key !== 'AI_AGENT') env[key] = value;
  return { ...env, HOME: home, PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

let built: string | undefined;
export function deepHook(): string {
  if (built) return built;
  const r = spawnSync(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--', 'cargo', 'build', '--locked', '-q', '-p', 'deep-hook'], { cwd: REPO, encoding: 'utf8', timeout: 900_000 }); // deadline: one deep-hook build, queued behind the machine's build slot
  if (r.status !== 0 || !existsSync(DEEP_HOOK)) throw Error(`BLOCKED: cargo build -p deep-hook failed: ${(r.stderr ?? '').slice(-2000)}`);
  built = DEEP_HOOK;
  return built;
}

beforeAll(() => { deepHook(); }, 1_200_000); // deadline: the build waits for the machine's one build slot, which other sessions may hold for minutes

export function makeHome(): string {
  const home = join(tempDir(), 'h');
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  copyFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), join(home, '.deepbuild/rules.json'));
  return home;
}

export function sampleRepo(home: string): string {
  const work = join(tempDir(), 'shop');
  mkdirSync(work);
  writeFileSync(join(work, 'Cargo.toml'), '[workspace]\nmembers = []\n');
  const env = cleanEnv(home, { GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' });
  for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start']]) execFileSync('git', args, { cwd: work, env, timeout: 30_000 }); // deadline: a local git step in a fresh repo
  return work;
}

export interface Hub { home: string; root: string; socket: string; pid: number; child: ChildProcess; stderr(): string }
export async function startHub(home: string): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: cleanEnv(home), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  owned.add(child);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err += d));
  const ready = await new Promise<Obj | undefined>((done) => {
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) try { done(JSON.parse(out.split('\n')[0]!) as Obj); } catch { done(undefined); }
    });
    child.on('exit', () => done(undefined));
    setTimeout(() => done(undefined), 60_000); // deadline: the hub's first start in a fresh home
  });
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub didn't start: ${err.slice(0, 1500)}`);
  return { home, root: join(home, '.deepbuild'), socket: String(ready.socket), pid: child.pid!, child, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  await ended(hub.child, 15_000);
  owned.delete(hub.child);
}

export function callHub(hub: Hub, method: string, params: Obj = {}): Promise<Obj> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((done, fail) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let said = false;
    const timer = setTimeout(() => { sock.destroy(); fail(Error(`no reply to ${method} within 60 s`)); }, 60_000); // deadline: status.read replays the spool before it answers
    sock.setEncoding('utf8');
    sock.on('error', (e) => { clearTimeout(timer); fail(e); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = JSON.parse(buffer.slice(0, i)) as Obj;
        buffer = buffer.slice(i + 1);
        if (!said) { said = true; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`); continue; }
        if ('role' in line) { sock.write(`${JSON.stringify({ v: 1, id: 'r1', method, params })}\n`); continue; }
        if (line.id === 'r1' || 'error' in line) {
          clearTimeout(timer);
          sock.destroy();
          if ('result' in line) done(line.result as Obj); else fail(Error(`${method} refused: ${JSON.stringify(line.error ?? line)}`));
        }
      }
    });
  });
}
export async function rowOf(hub: Hub, session: string): Promise<Obj | undefined> {
  return ((await callHub(hub, 'status.read')).rows as Obj[]).find((r) => r.id === session);
}
export const readsUnleased = (row: Obj | undefined): boolean => Boolean(row) && /ran unleased/i.test(JSON.stringify(row));

export interface Ran { code: number | null; stdout: string; stderr: string; ms: number }
export class Session {
  readonly id = randomUUID();
  readonly transcript: string;
  readonly env: NodeJS.ProcessEnv;
  constructor(readonly home: string, readonly cwd: string) {
    this.transcript = join(home, '.claude/projects', cwd.replace(/[^A-Za-z0-9]/g, '-'), `${this.id}.jsonl`);
    mkdirSync(dirname(this.transcript), { recursive: true });
    writeFileSync(this.transcript, '');
    this.env = cleanEnv(home, { CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_PROJECT_DIR: cwd });
  }
  hook(event: string, fields: Obj = {}, binary = deepHook()): Ran {
    const payload = { session_id: this.id, transcript_path: this.transcript, cwd: this.cwd, permission_mode: 'default', hook_event_name: event, ...fields };
    const t0 = performance.now();
    const r = spawnSync(binary, ['claude-code', event], { cwd: this.cwd, env: this.env, input: JSON.stringify(payload), encoding: 'utf8', timeout: 30_000 }); // deadline: one hook call; deep-hook's own deadlines are far shorter
    return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', ms: performance.now() - t0 };
  }
  start(): Ran { return this.hook('SessionStart', { source: 'startup', model: 'claude-haiku-5-5' }); }
  prompt(text: string): Ran { return this.hook('UserPromptSubmit', { prompt_id: randomUUID(), prompt: text }); }
  bash(command: string, binary?: string): { ran: Ran; id: string } {
    const id = `toolu_${randomUUID().replaceAll('-', '')}`;
    return { ran: this.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command, description: 'Run the tests' }, tool_use_id: id }, binary), id };
  }
  after(command: string, id: string): Ran {
    return this.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command, description: 'Run the tests' }, tool_response: { stdout: 'test result: ok', stderr: '', interrupted: false, isImage: false }, tool_use_id: id, duration_ms: 900 });
  }
}

export function reply(ran: Ran): Obj | undefined {
  try { return JSON.parse(ran.stdout.trim()) as Obj; } catch { return undefined; }
}
export function asWritten(ran: Ran, command: string): string | null {
  const out = reply(ran)?.hookSpecificOutput as Obj | undefined;
  if (ran.code !== 0) return `deep-hook exited ${ran.code} (stderr ${JSON.stringify(ran.stderr.slice(0, 300))})`;
  if (out?.permissionDecision === 'deny' || out?.permissionDecision === 'ask') return `deep-hook answered ${out.permissionDecision}: ${ran.stdout.slice(0, 300)}`;
  const changed = (out?.updatedInput as Obj | undefined)?.command;
  if (changed !== undefined && changed !== command) return `deep-hook rewrote it to ${JSON.stringify(changed)}`;
  return null;
}
export function leasedForm(ran: Ran): string | undefined {
  const changed = ((reply(ran)?.hookSpecificOutput as Obj | undefined)?.updatedInput as Obj | undefined)?.command;
  return typeof changed === 'string' ? changed : undefined;
}

export const p95 = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!; };

type Judge = { status: string; reason?: string; runs: number[]; limit: number; margin?: number };
type Bench = { fingerprint(): Obj; judgeLimit(o: { limit: number; runs: number[]; fingerprint: Obj }): Judge };
const bench = (): Promise<Bench> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Bench>;
export async function machineProblem(): Promise<{ why: string | null; fingerprint: Obj }> {
  const b = await bench();
  const fingerprint = b.fingerprint();
  const probe = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint });
  if (probe.status !== 'PASS') return { why: probe.reason ?? probe.status, fingerprint };
  const [one] = loadavg();
  if (one! >= availableParallelism()) return { why: `1-minute load ${one!.toFixed(1)} is at or above the machine's ${availableParallelism()} cores`, fingerprint };
  return { why: null, fingerprint };
}
export async function judge(limit: number, runs: number[], fingerprint: Obj): Promise<Judge> {
  return (await bench()).judgeLimit({ limit, runs, fingerprint });
}

export function mergeBase(): { sha: string; how: string } | { why: string } {
  const git = (...args: string[]) => spawnSync('git', args, { cwd: REPO, encoding: 'utf8', timeout: 30_000 }); // deadline: a local git read
  const head = git('rev-parse', 'HEAD');
  if (head.status !== 0) return { why: `${REPO} is not a git checkout, so the merge base can't be resolved: ${head.stderr.trim()}` };
  const base = git('merge-base', 'HEAD', 'origin/main');
  if (base.status !== 0) return { why: `git merge-base HEAD origin/main failed: ${base.stderr.trim()}` };
  if (base.stdout.trim() !== head.stdout.trim()) return { sha: base.stdout.trim(), how: 'git merge-base HEAD origin/main' };
  const parent = git('rev-parse', 'HEAD^1');
  if (parent.status !== 0) return { why: `HEAD is origin/main and has no first parent: ${parent.stderr.trim()}` };
  return { sha: parent.stdout.trim(), how: 'HEAD^1 (HEAD is on origin/main)' };
}
export function baseHook(sha: string): string {
  const dir = tempDir();
  const src = join(dir, 'src');
  const binary = join(dir, 'target/debug/deep-hook');
  mkdirSync(src);
  const tar = spawnSync('bash', ['-c', 'set -o pipefail; git -C "$1" archive --format=tar "$2" | tar -x -C "$3"', 'bash', REPO, sha, src], { encoding: 'utf8', timeout: 300_000 }); // deadline: exporting the merge base's whole tree
  if (tar.status !== 0) throw Error(`BLOCKED: exporting the merge base ${sha} failed: ${tar.stderr.slice(-1500)}`);
  const r = spawnSync(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--', 'cargo', 'build', '--locked', '-q', '-p', 'deep-hook'], { cwd: src, env: { ...process.env, CARGO_TARGET_DIR: join(dir, 'target') }, encoding: 'utf8', timeout: 600_000 }); // deadline: one deep-hook build at the merge base, queued behind the machine's build slot
  if (r.status !== 0 || !existsSync(binary)) throw Error(`BLOCKED: building deep-hook at the merge base ${sha} failed: ${(r.stderr ?? '').slice(-2000)}`);
  return binary;
}
