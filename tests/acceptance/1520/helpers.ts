
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const DEEP_HOOK = join(REPO, 'target/debug/deep-hook');
export const NODE = process.execPath;
export const COMMIT = '1520aaaa1520aaaa1520aaaa1520aaaa1520aaaa';
export const ASSERTION = 'PreventUserIdleSystemSleep';
export const HOUR = 3_600_000;

export const AC1 = 'AC1 #1520.14eb37c8';
export const AC2 = 'AC2 #1520.2f9bf4f3';
export const AC3 = 'AC3 #1520.2a47c7e1';
export const AC4 = 'AC4 #1520.3723b73b';
export const AC5 = 'AC5 #1520.ff0ab501';
export const AC6 = 'AC6 #1520.a3bd04e2';
export const AC7 = 'AC7 #1520.9d58db06';

export type Line = { [key: string]: any };
export function pause(ms: number): Promise<void> {
  // deadline: a pause between two reads of a poll that ends when its state holds, or as a failure at its caller's deadline
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}
export const sleep = pause;
export function bound(ms: number): Promise<void> {
  // deadline: only ever raced against the event a wait is for, so a hang becomes a result instead of hanging the file
  return new Promise<void>((resolve) => { setTimeout(resolve, ms).unref(); });
}
export function signal(pid: number, name: NodeJS.Signals): void {
  try { process.kill(pid, name); } catch { return; }
}
export const tag = (n = 4) => randomBytes(n).toString('hex');
export const load = (): string => `1-minute load ${loadavg()[0]!.toFixed(0)} on ${availableParallelism()} cores`;
export function must(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(message);
}

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1520-'));
  made.push(dir);
  return dir;
}

interface Proc { pid: number; ppid: number; args: string }
function look(pid: number): { start: string; zombie: boolean } | null {
  const r = spawnSync('/bin/ps', ['-o', 'pid=,stat=,lstart=', '-p', String(pid)], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' } });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim());
  const m = line ? /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line) : null;
  return m ? { start: m[3]!, zombie: m[2]!.startsWith('Z') } : null;
}
const owned = new Map<number, string>();
export function own(pid: number | undefined): void {
  if (!pid || owned.has(pid)) return;
  const now = look(pid);
  if (now && !now.zombie) owned.set(pid, now.start);
}
export function alive(pid: number): boolean {
  const now = look(pid);
  if (!now || now.zombie) return false;
  const first = owned.get(pid);
  return first === undefined || first === now.start;
}
export function processes(): Proc[] {
  const out = execFileSync('/bin/ps', ['-A', '-o', 'pid=,ppid=,args='], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' }, maxBuffer: 64 << 20 });
  return out.split('\n').flatMap((l) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l);
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), args: m[3]! }] : [];
  });
}
export function descendants(root: number, all: Proc[] = processes()): Set<number> {
  const found = new Set<number>();
  for (let grew = true; grew;) {
    grew = false;
    for (const p of all) if (!found.has(p.pid) && (p.ppid === root || found.has(p.ppid))) { found.add(p.pid); grew = true; }
  }
  return found;
}
export function ownTree(hubPid: number): void {
  for (const pid of descendants(hubPid)) own(pid);
}
async function stopOwned(): Promise<void> {
  for (const [pid, start] of owned) {
    const now = look(pid);
    if (now && !now.zombie && now.start === start) signal(pid, 'SIGTERM');
  }
  const deadline = Date.now() + 5000;
  while ([...owned.keys()].some((pid) => alive(pid)) && Date.now() < deadline) await pause(100);
  for (const [pid, start] of owned) {
    const now = look(pid);
    if (now && !now.zombie && now.start === start) signal(pid, 'SIGKILL');
  }
  owned.clear();
}

const BILLING = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GH_TOKEN', 'GITHUB_TOKEN', 'AWS_BEARER_TOKEN_BEDROCK'];
export function childEnv(home: string, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|OTEL_)/.test(key) || key === 'NODE_OPTIONS' || key === 'AI_AGENT' || BILLING.includes(key)) continue;
    env[key] = value;
  }
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, '.config');
  env.XDG_CACHE_HOME = join(home, '.cache');
  env.CODEX_HOME = join(home, '.codex');
  env.PATH = `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`;
  env.LC_ALL = 'C';
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

export interface Ran { code: number | null; stdout: string; stderr: string; ms: number }
export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    // deadline: a command that never ends is stopped at its timeout, so its caller gets an answer
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? 120_000);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: stderr + e.message, ms: Date.now() - t0 }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr, ms: Date.now() - t0 }); });
  });
}
export const shown = (r: Ran) => `exit ${r.code} after ${r.ms} ms, stdout ${JSON.stringify(r.stdout.slice(0, 800))}, stderr ${JSON.stringify(r.stderr.slice(0, 800))}`;

export interface Home { tmp: string; home: string; root: string; work: string }
export function makeHome(config: Line = {}): Home {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  mkdirSync(join(home, '.claude'), { recursive: true });
  if (Object.keys(config).length) writeFileSync(join(root, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);
  const work = join(tmp, 'work');
  mkdirSync(work);
  return { tmp, home, root, work };
}

export interface Hub { pid: number; socket: string; root: string; home: string; child: ChildProcess; exit: Promise<void>; stderr(): string }
export async function startHub(h: { home: string; root: string }, extra: Record<string, string> = {}): Promise<Hub> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: the deep CLI (npm run build --workspaces) is not built at ${CLI}`);
  if (!existsSync(DEEP_HOOK)) throw Error(`BLOCKED: deep-hook (cargo build -p deep-hook) is not built at ${DEEP_HOOK}`);
  const env = childEnv(h.home, { DEEP_HUB_TEST_CORES: '4', ...extra });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-20_000)));
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  const ready = await Promise.race([
    new Promise<Line | undefined>((resolve) => {
      child.stdout!.setEncoding('utf8').on('data', (d: string) => {
        out += d;
        if (out.includes('\n')) try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); }
      });
    }),
    exit.then(() => undefined),
    bound(300_000).then(() => undefined),
  ]);
  if (!ready || ready.ready !== true) throw Error(`BLOCKED: the hub did not start within 300 s (${load()}): ${err.slice(-1500)}`);
  const pid = Number(ready.pid ?? child.pid);
  own(pid);
  return { pid, socket: String(ready.socket), root: h.root, home: h.home, child, exit, stderr: () => err };
}
export async function stopHub(hub: Hub): Promise<void> {
  ownTree(hub.pid);
  try { process.kill(hub.pid, 'SIGTERM'); } catch { return; }
  const deadline = Date.now() + 60_000;
  while (alive(hub.pid) && Date.now() < deadline) await pause(100);
  if (alive(hub.pid)) signal(hub.pid, 'SIGKILL');
  await Promise.race([hub.exit, bound(5000)]);
}

export function control(hub: Hub, method: string, params: Line, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
    // deadline: a hub that never replies fails the call instead of hanging the test
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`no reply to ${method} within ${timeoutMs} ms (${load()})`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        let line: Line | undefined;
        try { line = JSON.parse(buffer.slice(0, i)) as Line; } catch { line = undefined; }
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
export interface Ev { id: string; kind: string; log_pos: number; ts: number; subject?: string; session?: string; data: Line; [key: string]: unknown }
export async function allEvents(hub: Hub): Promise<Ev[]> {
  const out: Ev[] = [];
  for (let after = 0; ;) {
    const read = await control(hub, 'events.read', { after, limit: 1000 });
    const events = (typeof read.events === 'string' ? JSON.parse(read.events) : read.events) as Ev[];
    if (!events.length) return out;
    out.push(...events);
    after = events[events.length - 1]!.log_pos;
  }
}
export async function settle(hub: Hub, done: (events: Ev[]) => boolean, timeoutMs = 60_000): Promise<Ev[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const events = await allEvents(hub);
    if (done(events) || Date.now() > deadline) return events;
    await pause(500);
  }
}
export const said = (e: Ev | undefined): string => (e ? `${e.kind} at log_pos ${e.log_pos} ${JSON.stringify(e.data).slice(0, 500)}` : 'no event');
export const listed = (events: readonly Ev[]): string => events.map(said).join('; ') || 'none';
export const runOf = (e: Ev): string => String(e.data?.run ?? e.subject ?? '');

export interface Started { run: string; check: string; at: number }
export async function startCheck(hub: Hub, cwd: string, check: string, seconds: number, extra: Line = {}): Promise<Started> {
  const reply = await control(hub, 'run.start', { check, claim: `claim:${ulid()}`, commit: COMMIT, argv: ['/bin/sleep', String(seconds)], cwd, ...extra });
  must(typeof reply.run === 'string', `BLOCKED: run.start gave no run handle: ${JSON.stringify(reply)}`);
  return { run: reply.run as string, check, at: Date.now() };
}
export const startedOf = (events: readonly Ev[], run: string): Ev | undefined => events.find((e) => e.kind === 'run.started' && runOf(e) === run);
export const finishedOf = (events: readonly Ev[], run: string): Ev | undefined => events.find((e) => e.kind === 'run.finished' && runOf(e) === run);
export function ownRun(events: readonly Ev[], run: string): void {
  for (const e of events) {
    if (e.kind !== 'process.tracked' || runOf(e) !== run || typeof e.data.pid !== 'number') continue;
    const now = look(e.data.pid as number);
    if (now && !now.zombie && (typeof e.data.start !== 'string' || now.start === e.data.start)) owned.set(e.data.pid as number, now.start);
  }
}

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function base32(value: bigint, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++) { s = CROCKFORD[Number(value & 31n)] + s; value >>= 5n; }
  return s;
}
export const ulid = (ms = Date.now()): string => base32(BigInt(ms), 10) + base32(BigInt(`0x${randomBytes(10).toString('hex')}`), 16);

export interface Held { pid: number; name: string; type: string; line: string; args: string }
export interface Sample { at: number; took: number; held: Held[]; all: number }
export function assertions(): { at: number; took: number; rows: Omit<Held, 'args'>[] } {
  const at = Date.now();
  const text = execFileSync('/usr/bin/pmset', ['-g', 'assertions'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' }, timeout: 60_000 });
  const rows: Omit<Held, 'args'>[] = [];
  let listed = false;
  for (const line of text.split('\n')) {
    if (/^Listed by owning process/.test(line)) { listed = true; continue; }
    if (/^\S/.test(line)) listed = false;
    const m = listed ? /^\s+pid (\d+)\(([^)]*)\):\s+\[[^\]]*\]\s+\S+\s+(\S+)\s+named:/.exec(line) : null;
    if (m) rows.push({ pid: Number(m[1]), name: m[2]!, type: m[3]!, line: line.trim() });
  }
  return { at, took: Date.now() - at, rows };
}
export function hubHeld(hubPid: number, extra: number[] = []): Sample {
  const { at, took, rows } = assertions();
  const all = processes();
  const under = descendants(hubPid, all);
  const argsOf = new Map(all.map((p) => [p.pid, p.args]));
  const waits = new RegExp(`(^|\\s)-w\\s*${hubPid}(\\s|$)`);
  const held = rows.filter((r) => r.type === ASSERTION && (under.has(r.pid) || extra.includes(r.pid) || (/caffeinate/.test(argsOf.get(r.pid) ?? '') && waits.test(argsOf.get(r.pid) ?? ''))))
    .map((r) => ({ ...r, args: argsOf.get(r.pid) ?? '(gone)' }));
  return { at, took, held, all: rows.length };
}
export const heldWords = (s: Sample): string => (s.held.length ? s.held.map((h) => `${h.line} [${h.args}]`).join('; ') : 'none');

export async function sampleUntil(hubPid: number, until: () => Promise<boolean>, everyMs = 2000, maxMs = 900_000): Promise<Sample[]> {
  const samples: Sample[] = [];
  const deadline = Date.now() + maxMs;
  for (;;) {
    samples.push(hubHeld(hubPid));
    if (await until() || Date.now() > deadline) return samples;
    await pause(everyMs);
  }
}

export function customSettings(): string {
  return execFileSync('/usr/bin/pmset', ['-g', 'custom'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' }, timeout: 60_000 });
}

export function deep(h: { home: string; tmp: string }, args: string[], extra: Record<string, string> = {}): Promise<Ran> {
  return run(NODE, [CLI, ...args], { env: childEnv(h.home, extra), cwd: h.tmp, timeoutMs: 180_000 });
}

export function askHome(): Home {
  const pre = tempDir();
  const bin = join(pre, 'bin');
  mkdirSync(bin);
  const versions = (JSON.parse(readFileSync(join(REPO, 'adapters/claude-code.facts.json'), 'utf8')) as { versions: string[] }).versions;
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\necho "${versions[versions.length - 1]} (Claude Code)"\n`, { mode: 0o755 });
  const loginPath = [bin, dirname(NODE), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');
  const h = makeHome({ runner: { login_path: loginPath } });
  for (const f of ['.zprofile', '.zshenv', '.bash_profile', '.profile']) writeFileSync(join(h.home, f), `export PATH="${loginPath}"\n`);
  const repo = join(h.tmp, 'repo');
  mkdirSync(repo);
  const git = (...args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=T', '-c', 'user.email=t@example.test', ...args], { cwd: repo, env: { PATH: '/usr/bin:/bin', HOME: h.home, GIT_CONFIG_NOSYSTEM: '1' } });
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'base');
  return h;
}
export async function raiseAsk(h: Home): Promise<string> {
  const r = await deep(h, ['start', 'approve', '--repo', realpathSync(join(h.tmp, 'repo')), '--issues', '1', '--agents', 'claude-code', '--at-once', '1', '--plan-share', '10', '--json']);
  let ask: unknown;
  try { ask = (JSON.parse(r.stdout) as Line).ask; } catch { ask = undefined; }
  must(r.code === 0 && typeof ask === 'string', `BLOCKED: deep start approve must raise its ask: ${shown(r)}`);
  return ask as string;
}

afterAll(async () => {
  await stopOwned();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);
