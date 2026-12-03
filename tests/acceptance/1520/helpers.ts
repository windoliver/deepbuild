// Test-side tools for the #1520 acceptance tests: temp homes, the hub as a process (`deep hub run`), its line
// protocol (the cli role and the control token), the record through `events.read`, `deep` commands from your terminal,
// and the machine's power assertions and settings read through `pmset -g assertions` and `pmset -g custom` only.
// Parts are adapted from tests/acceptance/996/helpers.ts and 352/helpers.ts (same repo, same license); this suite keeps
// its own copy so a redraft of theirs never moves these tests. Nothing here stands in for the hub or its supervisor,
// and nothing imports code under test: every reading goes through a process, a socket or a file the hub writes.
//
// Safety: every folder is under /tmp/dh1520-* (a socket path must fit in 104 bytes on macOS) and removed after the
// file; HOME is a temp folder for every child; a child never inherits this process's DEEP_*, CLAUDE*, XDG_* or billing
// settings. pmset is only ever run as `pmset -g assertions` and `pmset -g custom`: it reads, never sets. A process is
// stopped only by PID, and only one this suite started or one the suite's own hub started (seen in its process tree,
// or named by a `process.tracked` event in its record), each only while it still has the start time first seen for
// it. Never by name or port. Other sessions' caffeinate assertions on this Mac are never counted or touched: an
// assertion is the hub's only when its owning process is a descendant of the hub's PID, or a `caffeinate` whose
// arguments wait on the hub's PID (`-w <hub pid>`).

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

/** Each criterion's tag: `#1520.` and the first 8 hex of SHA-256 of its text, as scripts/proof-change.mjs computes it. */
export const AC1 = 'AC1 #1520.14eb37c8';
export const AC2 = 'AC2 #1520.2f9bf4f3';
export const AC3 = 'AC3 #1520.2a47c7e1';
export const AC4 = 'AC4 #1520.3723b73b';
export const AC5 = 'AC5 #1520.ff0ab501';
export const AC6 = 'AC6 #1520.a3bd04e2';
export const AC7 = 'AC7 #1520.9d58db06';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const tag = (n = 4) => randomBytes(n).toString('hex');
export const load = (): string => `1-minute load ${loadavg()[0]!.toFixed(0)} on ${availableParallelism()} cores`;
export function must(ok: boolean, message: string): asserts ok {
  if (!ok) throw Error(message);
}

// ---- Temp folders, all removed after the file.
const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1520-'));
  made.push(dir);
  return dir;
}

// ---- Processes, read with ps. One counts as running only while its start time is the one first seen and it isn't a
// zombie; every PID this suite owns is remembered so the file can stop it by PID.
interface Proc { pid: number; ppid: number; args: string }
function look(pid: number): { start: string; zombie: boolean } | null {
  const r = spawnSync('/bin/ps', ['-o', 'pid=,stat=,lstart=', '-p', String(pid)], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' } });
  const line = (r.stdout ?? '').split('\n').find((l) => l.trim());
  const m = line ? /^\s*(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line) : null;
  return m ? { start: m[3]!, zombie: m[2]!.startsWith('Z') } : null;
}
const owned = new Map<number, string>();
/** Remembers the PID with the start time it has now, so the file can stop it later. */
export function own(pid: number | undefined): void {
  if (!pid || owned.has(pid)) return;
  const now = look(pid);
  if (now && !now.zombie) owned.set(pid, now.start);
}
/** The PID still runs, with the start time first seen for it when the suite owns it. */
export function alive(pid: number): boolean {
  const now = look(pid);
  if (!now || now.zombie) return false;
  const first = owned.get(pid);
  return first === undefined || first === now.start;
}
/** Every process on the machine: PID, parent PID and arguments. */
export function processes(): Proc[] {
  const out = execFileSync('/bin/ps', ['-A', '-o', 'pid=,ppid=,args='], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' }, maxBuffer: 64 << 20 });
  return out.split('\n').flatMap((l) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l);
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), args: m[3]! }] : [];
  });
}
/** The PIDs under `root` (itself excluded) in a ps snapshot. */
export function descendants(root: number, all: Proc[] = processes()): Set<number> {
  const found = new Set<number>();
  for (let grew = true; grew;) {
    grew = false;
    for (const p of all) if (!found.has(p.pid) && (p.ppid === root || found.has(p.ppid))) { found.add(p.pid); grew = true; }
  }
  return found;
}
/** Owns every process the hub has started that runs now, so the file can stop what a killed hub left behind. */
export function ownTree(hubPid: number): void {
  for (const pid of descendants(hubPid)) own(pid);
}
async function stopOwned(): Promise<void> {
  for (const [pid, start] of owned) {
    const now = look(pid);
    if (now && !now.zombie && now.start === start) try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ }
  }
  const deadline = Date.now() + 5000;
  while ([...owned.keys()].some((pid) => alive(pid)) && Date.now() < deadline) await sleep(100);
  for (const [pid, start] of owned) {
    const now = look(pid);
    if (now && !now.zombie && now.start === start) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ }
  }
  owned.clear();
}

// ---- The environment a child gets: this one with HOME moved and none of this process's DEEP_, CLAUDE, XDG_ or
// billing settings.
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
/** Runs a command to its end without blocking this process's event loop. */
export function run(command: string, args: readonly string[], o: { env?: NodeJS.ProcessEnv; cwd?: string; timeoutMs?: number } = {}): Promise<Ran> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn(command, args, { cwd: o.cwd ?? REPO, env: o.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? 120_000);
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: stderr + e.message, ms: Date.now() - t0 }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr, ms: Date.now() - t0 }); });
  });
}
export const shown = (r: Ran) => `exit ${r.code} after ${r.ms} ms, stdout ${JSON.stringify(r.stdout.slice(0, 800))}, stderr ${JSON.stringify(r.stderr.slice(0, 800))}`;

// ---- A home: `<tmp>/h` is HOME for the hub and every `deep` command, its root `<home>/.deepbuild`.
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

// ---- The hub as a process: `deep hub run`, HOME the home's.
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
    sleep(300_000).then(() => undefined),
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
  while (alive(hub.pid) && Date.now() < deadline) await sleep(100);
  if (alive(hub.pid)) try { process.kill(hub.pid, 'SIGKILL'); } catch { /* gone */ }
  await Promise.race([hub.exit, sleep(5000)]);
}

// ---- The line protocol: one call on a fresh cli connection with the control token.
export function control(hub: Hub, method: string, params: Line, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(hub.root, 'control.token'), 'utf8').trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(hub.socket);
    let buffer = '';
    let step = 0;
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
/** One event as `events.read` returns it. */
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
/** Reads the log until `done` holds or `timeoutMs` passes; resolves with the last read either way. */
export async function settle(hub: Hub, done: (events: Ev[]) => boolean, timeoutMs = 60_000): Promise<Ev[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const events = await allEvents(hub);
    if (done(events) || Date.now() > deadline) return events;
    await sleep(500);
  }
}
export const said = (e: Ev | undefined): string => (e ? `${e.kind} at log_pos ${e.log_pos} ${JSON.stringify(e.data).slice(0, 500)}` : 'no event');
export const listed = (events: readonly Ev[]): string => events.map(said).join('; ') || 'none';
export const runOf = (e: Ev): string => String(e.data?.run ?? e.subject ?? '');

// ---- A fixture check: a run the supervisor starts through run.start, as a claim's check runs (#27).
export interface Started { run: string; check: string; at: number }
export async function startCheck(hub: Hub, cwd: string, check: string, seconds: number, extra: Line = {}): Promise<Started> {
  const reply = await control(hub, 'run.start', { check, claim: `claim:${ulid()}`, commit: COMMIT, argv: ['/bin/sleep', String(seconds)], cwd, ...extra });
  must(typeof reply.run === 'string', `BLOCKED: run.start gave no run handle: ${JSON.stringify(reply)}`);
  return { run: reply.run as string, check, at: Date.now() };
}
export const startedOf = (events: readonly Ev[], run: string): Ev | undefined => events.find((e) => e.kind === 'run.started' && runOf(e) === run);
export const finishedOf = (events: readonly Ev[], run: string): Ev | undefined => events.find((e) => e.kind === 'run.finished' && runOf(e) === run);
/** Owns the run's process as the record names it (process.tracked), so the file can stop it if a killed hub left it. */
export function ownRun(events: readonly Ev[], run: string): void {
  for (const e of events) {
    if (e.kind !== 'process.tracked' || runOf(e) !== run || typeof e.data.pid !== 'number') continue;
    const now = look(e.data.pid as number);
    if (now && !now.zombie && (typeof e.data.start !== 'string' || now.start === e.data.start)) owned.set(e.data.pid as number, now.start);
  }
}

// ---- IDs.
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function base32(value: bigint, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++) { s = CROCKFORD[Number(value & 31n)] + s; value >>= 5n; }
  return s;
}
export const ulid = (ms = Date.now()): string => base32(BigInt(ms), 10) + base32(BigInt(`0x${randomBytes(10).toString('hex')}`), 16);

// ---- Power assertions, read through `pmset -g assertions` only.
export interface Held { pid: number; name: string; type: string; line: string; args: string }
export interface Sample { at: number; took: number; held: Held[]; all: number }
/** Every assertion `pmset -g assertions` lists by owning process. */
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
/**
 * The idle-sleep assertions the hub holds now: PreventUserIdleSystemSleep rows whose owning process is a descendant
 * of the hub, or a caffeinate waiting on the hub's PID (`-w <pid>`), which outlives a killed hub only if it is wrong.
 * `extra` PIDs (one seen earlier as the hub's) count too.
 */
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

/** Samples the hub's assertions every `everyMs` until `until()` holds; each sample is kept with its time. */
export async function sampleUntil(hubPid: number, until: () => Promise<boolean>, everyMs = 2000, maxMs = 900_000): Promise<Sample[]> {
  const samples: Sample[] = [];
  const deadline = Date.now() + maxMs;
  for (;;) {
    samples.push(hubHeld(hubPid));
    if (await until() || Date.now() > deadline) return samples;
    await sleep(everyMs);
  }
}

// ---- Power settings, read through `pmset -g custom` only.
export function customSettings(): string {
  return execFileSync('/usr/bin/pmset', ['-g', 'custom'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' }, timeout: 60_000 });
}

// ---- `deep <args…>` from your terminal: the test process, outside every session's process tree.
export function deep(h: { home: string; tmp: string }, args: string[], extra: Record<string, string> = {}): Promise<Ran> {
  return run(NODE, [CLI, ...args], { env: childEnv(h.home, extra), cwd: h.tmp, timeoutMs: 180_000 });
}

/**
 * An open ask with nothing running: `deep start approve` raises one authority ask and starts nothing until you answer
 * (#1330). Its login PATH holds a stand-in `claude` that only prints a version Claude Code's facts cover.
 */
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
