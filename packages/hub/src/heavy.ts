// Heavy commands share the machine (#1015; design: Lease). An agent's full build or test suite runs as
// `deep lease [kind...] -- <command>`: the calling session's command, holding one `cpu.slot` under the `slow` key
// (#907) and a lease on each kind it names, at a lower CPU priority, and only while the system's memory pressure isn't
// critical. Its leases end once the command's whole process group has ended, released on the proof that each is gone
// (#237). While it waits, the hub keeps its place in one queue and the command prints a line a minute naming what it
// waits for and who holds it; a waiter its caller kills leaves no lease and no place behind.
//
// deep-hook matches each shell call against the heavy.command@1 entries at PreToolUse and writes its `deep lease`
// form; the hub's reply rewrites a matched call into it, or denies it once with it where the adapter can't rewrite
// (heavyDenial, which deep-hook words the same when the hub is late). A call that ran while the hub was away reads
// "ran unleased" in its session's row.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { shellQuote } from './shell.js';
import { createHash, randomBytes } from 'node:crypto';
import { accessSync, closeSync, constants, lstatSync, openSync, readdirSync, readSync, rmSync, statSync, writeSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Socket } from 'node:net';
import { availableParallelism, homedir, loadavg, setPriority, totalmem } from 'node:os';
import { basename, delimiter, dirname, extname, isAbsolute, join, sep } from 'node:path';
import type { Caller, Lease, LeaseTable, Mode, Resource } from '@deepbuild/leases';
import { HELPER, memoryPressure as readMemoryPressure, mkfifo, type Supervisor, type Used } from '@deepbuild/supervisor';
import { admitOn, CLASS_MB, type Admission } from './admission.js';
import { call, failure, type Reply } from './client.js';
import { DISK_FLOOR, freeBytes } from './disk.js';
import { controlToken, deepHook, hubAddress } from './paths.js';
import { startOf, ulidTime } from './wire.js';

type Obj = Record<string, unknown>;
const WINDOWS = process.platform === 'win32';
const pooled = (...args: (string | number)[]): string => execFileSync(HELPER, args.map(String), { encoding: 'utf8', windowsHide: true }).trim();

/** The deny an agent whose calls can't be rewritten gets once: the leased command to run instead, in backticks. */
export function heavyDenial(command: string, form: string, entry: string): string {
  return `DeepBuild runs heavy commands under one lease, so builds and test suites share the machine: \`${command.trim()}\` is one (heavy command ${entry}). Run \`${form}\` instead; it waits for a free slot and runs at a lower priority.`;
}

// ---- Memory pressure.

type Pressure = 'normal' | 'warn' | 'critical';
/**
 * The system's memory-pressure level: macOS's (kern.memorystatus_vm_pressure_level: 1 normal, 2 warn, 4 critical),
 * or Linux's pressure stall information (/proc/pressure/memory: full stalls over 10% of the last 10 s are critical,
 * some over 10% a warning). DEEP_TEST_MEMORY_PRESSURE_FILE names a file holding the level instead (tests only).
 */
/**
 * macOS's own reading, kept a second: the hub's tick reads it while builds run (#1411) and every waiting `deep lease`
 * asks four times a second, so at most one sysctl runs a second, and the core never waits on its process or a file (#4578).
 */
let macRead: { at: number; level: Pressure } | undefined;
let macReading: Promise<Pressure> | undefined;
const macLevel = (level: number): Pressure => (level >= 4 ? 'critical' : level >= 2 ? 'warn' : 'normal');
async function memoryPressure(sync = false): Promise<Pressure> {
  const file = process.env.DEEP_TEST_MEMORY_PRESSURE_FILE;
  if (file) {
    try {
      const word = (await readFile(file, 'utf8')).trim();
      return word === 'critical' || word === 'warn' ? word : 'normal';
    } catch { return 'normal'; }
  }
  try {
    if (process.platform === 'darwin' && sync) return macLevel(Number(execFileSync('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], { encoding: 'utf8', timeout: 2000 }).trim()));
    if (process.platform === 'darwin' || process.platform === 'linux') {
      if (macRead && Date.now() - macRead.at < 1000) return macRead.level;
      macReading ??= readMemoryPressure().then((level) => {
        macReading = undefined;
        macRead = { at: Date.now(), level };
        return level;
      }, () => {
        macReading = undefined;
        return 'normal';
      });
      return await macReading;
    }
  } catch { return 'normal'; }
  return 'normal';
}

// ---- Pools drafted from the machine.

/**
 * The shipped kinds' pools, drafted from the machine's cores and memory, proposals until the dogfood week measures
 * them (#43): a browser for each 16 GB, a stack for each 3 cores. On the reference Mac (12 cores, 36 GB) that is
 * browsers 2 and stacks 4.
 */
export function draftedPools(cores = availableParallelism(), memoryGb = totalmem() / 2 ** 30): { browser: number; stack: number } {
  return { browser: Math.min(8, Math.max(1, Math.floor(memoryGb / 16))), stack: Math.min(16, Math.max(1, Math.floor(cores / 3))) };
}

// ---- The job pool (#1016).

interface Lent { path: string; fd: number; lent: number; share: number; left: number; reader?: Socket }
const ALL = 4096;
const fifoOf = (path: string): Promise<void> => new Promise((resolve, reject) => execFile(HELPER, ['mkfifo', '600', path], (error) => (error ? reject(error) : resolve())));

/**
 * One compile job pool per host, a token per core less one kept for the app and the hub (#43), its free tokens in one
 * named pipe. Each build `deep lease` runs gets a jobserver pipe of its own (`--jobserver-auth=fifo:<path>`), lent
 * tokens from the pool, plus the one the hub takes for its first job; once its group is proven gone, all of them come
 * back, whatever other builds still run (#4578). On Windows every build shares the pool's named semaphore.
 */
export class JobPool {
  private readonly fd: number;
  private closed = false;
  private readonly name: string;
  private readonly kept: string = '';
  private readonly builds = new Map<string, Lent>();
  private out = 0;
  private reserve = 0;
  constructor(readonly path: string, readonly tokens: number) {
    this.fd = -1;
    this.name = `deepbuild-jobserver-${createHash('sha256').update(path.toLowerCase()).digest('hex').slice(0, 16)}`;
    if (WINDOWS) {
      this.kept = pooled('semaphore', this.name, tokens, process.pid);
      return;
    }
    let fifo = false;
    try { fifo = lstatSync(path).isFIFO(); } catch { /* none yet */ }
    if (!fifo) {
      rmSync(path, { force: true });
      mkfifo(path, 0o600);
    }
    // Held open for reading and writing, so the pipe never reads as closed, and never blocking the hub.
    this.fd = openSync(path, constants.O_RDWR | constants.O_NONBLOCK);
  }
  sweep(keep: ReadonlySet<string>): void {
    if (WINDOWS || this.closed) return;
    const [dir, base] = [dirname(this.path), `${basename(this.path)}-`];
    for (const name of readdirSync(dir)) if (name.startsWith(base) && !keep.has(name.slice(base.length))) rmSync(join(dir, name), { force: true });
  }
  /** The MAKEFLAGS a build joins the pool's own pipe by: on Windows every build's, elsewhere a planted program's. */
  get makeflags(): string { return `-j${this.tokens} --jobserver-auth=${WINDOWS ? this.name : `fifo:${this.path}`}`; }
  async open(run: string): Promise<string | undefined> {
    if (WINDOWS || this.closed) return undefined;
    const path = `${this.path}-${run}`;
    rmSync(path, { force: true });
    await fifoOf(path);
    if (this.closed) {
      rmSync(path, { force: true });
      return undefined;
    }
    this.builds.set(run, { path, fd: openSync(path, constants.O_RDWR | constants.O_NONBLOCK), lent: 0, share: 0, left: 0 });
    return `-j${this.tokens} --jobserver-auth=fifo:${path}`;
  }
  drop(run: string): number {
    const b = this.builds.get(run);
    rmSync(`${this.path}-${run}`, { force: true });
    if (!b) return 0;
    this.builds.delete(run);
    b.reader?.destroy();
    try { closeSync(b.fd); } catch { /* closed */ }
    return Math.max(0, b.lent);
  }
  private read(fd: number, max: number): number {
    let got = 0;
    const buf = Buffer.alloc(Math.max(1, Math.min(max, ALL)));
    while (got < max) {
      try {
        const n = readSync(fd, buf, 0, Math.min(buf.length, max - got), null);
        if (n <= 0) break;
        got += n;
      } catch { break; } // EAGAIN: the pipe is empty
    }
    return got;
  }
  private put(fd: number, n: number): void {
    if (n > 0) writeSync(fd, Buffer.alloc(n, '+'));
  }
  private unread(): number {
    let spare = 0;
    for (const b of this.builds.values()) {
      const u = Math.min(this.read(b.fd, ALL), Math.max(0, b.lent));
      b.lent -= u;
      b.left += u;
      spare += u;
    }
    return spare;
  }
  /** Takes up to `max` free tokens without waiting, those builds left unread among them; how many it took. */
  take(max: number): number {
    if (this.closed || max <= 0) return 0;
    if (WINDOWS) return Number(pooled('take', this.name, max));
    const got = this.read(this.fd, max);
    if (got >= max || !this.builds.size) return got;
    const spare = this.unread();
    const more = Math.min(spare, max - got);
    this.put(this.fd, spare - more);
    return got + more;
  }
  give(n: number): void {
    if (n <= 0 || this.closed) return;
    if (WINDOWS) {
      pooled('give', this.name, n);
      return;
    }
    const keep = Math.min(n, Math.max(0, this.want - this.held));
    this.held += keep;
    n -= keep;
    for (const b of this.builds.values()) {
      const k = Math.min(n, b.share - b.lent);
      if (k <= 0) continue;
      this.put(b.fd, k);
      b.lent += k;
      n -= k;
    }
    this.put(this.fd, n);
  }
  /** The tokens the hub holds back for memory pressure (#1411): out of every pipe, and never one a job holds. */
  private held = 0;
  /** How many it means to hold back; it takes the rest as jobs give them back past their build's share. */
  want = 0;
  /** Holds back `n` tokens in all: those free now at once, the rest as jobs give theirs back; any over `n` go back now. */
  holdBack(n: number): void {
    if (this.closed) return;
    this.want = n;
    if (!WINDOWS) return this.balance();
    if (n > this.held) this.held += this.take(n - this.held);
    else if (n < this.held) {
      this.give(this.held - n);
      this.held = n;
    }
  }
  balance(out = this.out, reserve = this.reserve): void {
    if (this.closed || WINDOWS) return;
    this.out = out;
    this.reserve = reserve;
    let spare = this.unread();
    if (this.held > this.want) {
      spare += this.held - this.want;
      this.held = this.want;
    }
    const keep = Math.min(spare, this.want - this.held);
    spare -= keep;
    this.held += keep;
    this.held += this.read(this.fd, this.want - this.held);
    const room = Math.max(0, this.tokens - this.want - out - reserve);
    let i = 0;
    for (const b of this.builds.values()) {
      b.share = Math.floor(room / this.builds.size) + (i++ < room % this.builds.size ? 1 : 0);
      const k = Math.max(0, Math.min(b.share - b.lent, b.left || Infinity));
      const from = Math.min(k, spare);
      spare -= from;
      const got = from + this.read(this.fd, k - from);
      this.put(b.fd, got);
      b.lent += got;
      b.left = 0;
      this.watch(b);
    }
    this.put(this.fd, spare);
  }
  private watch(b: Lent): void {
    if (b.lent <= b.share) {
      b.reader?.pause();
      return;
    }
    b.reader ??= new Socket({
      fd: openSync(b.path, constants.O_RDONLY | constants.O_NONBLOCK), readable: true, writable: false,
      onread: {
        buffer: () => Buffer.alloc(Math.max(1, b.lent - b.share)),
        callback: (n: number) => {
          b.lent -= n;
          this.give(n);
          return b.lent > b.share;
        },
      },
    }).on('error', () => undefined).unref();
    b.reader.resume();
  }
  /** The pipe filled to its count again, less those held back, whatever was lost in it; only while no leased command runs. */
  refill(): void {
    this.take(this.tokens * 4 + 64);
    this.held = this.want;
    this.give(this.tokens - this.held);
  }
  /**
   * Once only, and nothing read, written or opened after: a hub's stop may reach it twice, and a build's release or a
   * heavy tick may come after it (#2732); a second `closeSync`, a read or a write would reach whatever file has since
   * reused the fd's number.
   */
  close(remove = false): void {
    if (this.closed) return;
    for (const run of [...this.builds.keys()]) this.drop(run);
    this.closed = true;
    try { if (WINDOWS) pooled('drop', process.pid, this.kept); else closeSync(this.fd); } catch { /* closed */ }
    if (remove) rmSync(this.path, { force: true });
  }
}

/** The pool's count on a host of `cores`: one token per core, less one for the app and the hub. */
export const poolTokens = (cores: number): number => Math.max(1, cores - 1);

/** The tokens a pool of `tokens` holds back at a pressure level: half at warn, all but one at critical (#1411). */
const heldBack = (level: Pressure, tokens: number): number => (level === 'critical' ? tokens - 1 : level === 'warn' ? Math.floor(tokens / 2) : 0);
/** How long a lower level must hold before the pool gives tokens back, so a flapping level moves it once (#1411). */
const PRESSURE_WINDOW_MS = 30_000;

/**
 * How a command takes jobs, from its heavy.command@1 entry: from the pool, as a worker count `deep lease` sets, none,
 * or a fixed count of its own, which the pool never reaches (#1411).
 */
type Jobs = 'jobserver' | 'n' | 'none' | number;

// ---- The hub's queue.

/**
 * One kind a `deep lease` names: its lease kind and mode, `gpu:exclusive` for an export or a timing check, and on a pool
 * the units the hub reads for it (#3218), never the call's.
 */
interface Need { kind: string; mode: Mode; units?: number }
const KIND = /^([a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)*)(?::(shared|exclusive))?$/;
function needsOf(kinds: unknown): Need[] {
  if (!Array.isArray(kinds)) throw Error('name the kinds as a list');
  return kinds.map((k) => {
    const m = KIND.exec(String(k));
    if (!m) throw Error(`${String(k)} is no lease kind: name one such as browser, stack, gpu:shared or gpu:exclusive`);
    // The GPU is shared by functional work unless the command asks for it exclusive.
    return { kind: m[1]!, mode: (m[2] ?? (m[1] === 'gpu' ? 'shared' : 'exclusive')) as Mode };
  });
}
/** A `deep lease`'s jobs: `jobserver` (the default), `n`, `none` or a fixed count. */
function jobsOf(jobs: unknown): Jobs {
  if (jobs === undefined) return 'jobserver';
  if (jobs === 'jobserver' || jobs === 'n' || jobs === 'none') return jobs;
  if (Number.isInteger(jobs) && (jobs as number) >= 1 && (jobs as number) <= 9999) return jobs as number;
  throw Error(`${String(jobs)} names no jobs: name jobserver, n, none or a count`);
}
/** The host's memory pool (#3218): every command takes its admission's MB of it (#3220). */
const MEM = 'mem';
/** Every lease of a kind a `deep lease` takes is on one key, so its modes decide who runs beside whom. */
const resourceOf = (kind: string, slow: string): Resource => (kind === 'cpu.slot' ? { host: 'local', kind, key: slow } : { host: 'local', kind, key: kind });

interface Waiter {
  ticket: string; secret: string; holder: string; session?: string; command: string; cwd: string; needs: Need[]; jobs: Jobs;
  peer: { pid: number; start: string }; queued: number; seen: number; blockedOn?: string;
  /** What a command is admitted on (#3220): its entry's memory number, or its class's constant; never its own last run. None for a process that draws. */
  memory?: Admission;
  /** How long it waited for each reason, in ms, and when it last read one. */
  waits: Record<string, number>; last?: { reason: string; at: number };
  /** A process that holds the GPU lease itself while it draws (`lease.gpu`, #3219). */
  draws?: boolean;
  nested?: boolean;
  outside?: boolean; passed?: number;
}
interface Held {
  ticket: string; secret: string; holder: string; session?: string; command: string; cwd: string; run: string; leases: Lease[]; granted: number; peer: { pid: number; start: string }; group?: number; leader?: number; started?: number; load?: number; waits: Record<string, number>;
  /** A drawing process's lease (#3219): when it asked, which its reply and an export's receipt name. */
  draws?: boolean; asked?: number;
  /** The pool's tokens the hub took on its behalf, given back once its group is proven gone; and the pool it joined. */
  tokens: number; pool?: JobPool; workers?: number;
  makeflags?: string;
  /** A command's own fixed job count, which the pool never holds back (#1411). */
  fixed?: number;
  /** What it was admitted on (#3220). */
  memory?: Admission;
}

export interface HeavyOptions {
  table: LeaseTable;
  /** The cpu.slot key slow work leases (SLOW_SLOT, #907), which keeps the pool's last slot for a held stop's quick checks. */
  slow: string;
  now: () => number;
  /** Appends one core event (process.tracked, process.ended, session.reading). */
  append: (kind: string, v: number, data: Obj, subject?: string, session?: string) => Promise<string>;
  /** A session's worktree folder, to name who holds a lease. */
  worktreeOf: (session: string) => string | undefined;
  /** A session's agent process, so its leases end with it. */
  agentOf: (session: string) => { pid: number; start: string } | undefined;
  /** The host's job pool (#1016), which every build `deep lease` runs joins. */
  pool?: JobPool;
  /**
   * The planted wrong programs: `ignores-memory-pressure`, `exclusive-beside-shared`, `releases-on-parent-exit`;
   * #1016's `jobserver-per-build`, `refills-while-running` and `share-ignores-running-build`; #4578's
   * `reclaims-only-when-idle`, `runner-takes-every-token` and `reads-pressure-sync`; #1411's
   * `restores-only-when-idle`, `no-hysteresis`, `holds-back-every-token` and `pool-holds-fixed-count`; #3218's
   * `serves-whichever-fits`; and #3219's `shared-passes-waiting-exclusive` and `serves-most-asks`.
   */
  plant?: string;
  pressure?: () => Pressure;
  /** Free bytes on the volume holding a folder; statfs unless a test says. */
  free?: (path: string) => number;
  /** A command joined the queue: the beat that ticks it starts again if it had stopped (#2648). */
  wake?: () => void;
  /** The supervisor whose scan reads each command's process group as its run's tree, for what it used (#3220). */
  supervisor?: Pick<Supervisor, 'follow' | 'unfollow'>;
  /** The memory a command's heavy.command entry names, in MB, as deep-hook matches it in its folder (#3220). */
  entryMemory?: (command: string, cwd: string) => Promise<number | undefined>;
  /**
   * The host's memory as a command's start reads it (#3220): the `mem` pool's units free, and the memory the kernel
   * reads available, in MB. A command starts only while both hold its admission.
   */
  memory?: { free(): Promise<number>; available(): Promise<number | undefined> };
  /**
   * The units of a pool kind a queued command takes, read by the hub (its heavy.command@1 entry or a reading, #3220),
   * never from the call's params; undefined, or no `unitsOf`, is 1. Asked as it joins, for each kind it names (#3218).
   */
  unitsOf?: (need: { kind: string; command: string; cwd: string }) => number | undefined;
  reused?: (session: string, command: string, cwd: string) => Promise<{ verdict: string; outcome: string; exit: number } | undefined>;
}

const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
const groupAlive = (pgid: number): boolean => { try { process.kill(WINDOWS ? pgid : -pgid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
const span = (ms: number): string => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);
const letters = (s: string): string => s.replace(/[^0-9A-Za-z]/g, '');
/** A `deep lease` run's ID starts so, which tells its leases from the gate runner's and the supervisor's after a restart. */
const RUN_PREFIX = 'run:LEASE';

/**
 * The queue `deep lease` waits in: a waiter is granted only when no waiter before it is held up by a kind it needs, or
 * by memory, so a freed slot goes to the first in line. A waiter whose process is gone loses its place at once.
 */
const PASSES = 4;

export class HeavyQueue {
  private readonly waiting: Waiter[] = [];
  private readonly held = new Map<string, Held>();
  /** Each command's last peak, kept only for the planted wrong program that admits by it (#3220). */
  private readonly lastPeak = new Map<string, number>();
  constructor(private readonly o: HeavyOptions) {}

  waits(session: string): boolean { return this.waiting.some((w) => w.session === session); }

  /** `lease.wait`: one place in the queue, granted or still waiting with the line to show; `session` is the caller's. */
  async wait(params: Obj, peer: { pid: number; start: string } | undefined, session: () => Promise<string | undefined>, ancestors?: () => Promise<number[]>): Promise<Obj> {
    const now = this.o.now();
    this.expire();
    let w = typeof params.ticket === 'string' ? this.waiting.find((x) => x.ticket === params.ticket && x.secret === params.secret) : undefined;
    const granted = typeof params.ticket === 'string' ? this.held.get(params.ticket) : undefined;
    if (granted && granted.secret === params.secret) return this.grant(granted);
    if (!w) {
      if (typeof params.ticket === 'string') throw Error('this deep lease lost its place in the queue; run it again');
      if (!peer) throw Error('deep lease names no process, so whose session it runs for is unknown; run the deep command itself');
      const id = await session();
      const [command, cwd] = [String(params.command ?? '').slice(0, 2000), String(params.cwd ?? '')];
      const reused = id ? await this.o.reused?.(id, command, cwd).catch(() => undefined) : undefined;
      if (reused) return { status: 'reused', exit: reused.exit, line: `deep lease: \`${command}\` didn't run again: its inputs haven't changed since ${reused.verdict}, ${reused.outcome}` };
      // Its entry's number, looked up here, never taken from the call (#3220); the planted wrong program for AC7 takes
      // the same command's last run's peak instead.
      const last = this.o.plant === 'admits-heavy-on-last-peak' ? this.lastPeak.get(command) : undefined;
      const memory = admitOn(last !== undefined ? [last, last, last] : [], last !== undefined ? undefined : await this.o.entryMemory?.(command, cwd).catch(() => undefined), CLASS_MB.heavy);
      const needs: Need[] = [{ kind: 'cpu.slot', mode: 'exclusive' }, ...needsOf(params.kinds ?? []).map((n) => {
        const units = this.o.unitsOf?.({ kind: n.kind, command, cwd });
        return units === undefined ? n : { ...n, units };
      }), { kind: MEM, mode: 'exclusive', units: memory.mb }];
      const nested = params.nested === true;
      const above = nested && ancestors ? await this.above(ancestors) : undefined;
      const outer = (n: Need): boolean => n.kind === 'cpu.slot' || n.kind === MEM || (above?.leases.some((l) => l.resource.kind === n.kind) ?? false);
      const asked = nested ? needs.filter((n) => !outer(n)) : needs;
      if (!asked.length) return { status: 'nested' };
      w = {
        ticket: `lease-wait:${randomBytes(6).toString('hex')}`, secret: randomBytes(16).toString('hex'), holder: id ? `session:${letters(id)}` : 'cli', ...(id ? { session: id } : {}),
        command, cwd, needs: asked, jobs: jobsOf(params.jobs), peer, queued: now, seen: now, waits: {}, ...(nested ? { nested } : { memory }),
      };
      this.waiting.push(w);
      this.o.wake?.();
    }
    return this.poll(w, now);
  }

  /** One try of a waiter's place: granted, or still waiting with the line to show. */
  private async poll(w: Waiter, now: number): Promise<Obj> {
    w.seen = now;
    const reason = await this.attempt(w);
    if (reason === undefined) return this.grant(this.held.get(w.ticket)!);
    if (w.last) w.waits[w.last.reason] = (w.waits[w.last.reason] ?? 0) + (now - w.last.at);
    w.last = { reason: reason.kind, at: now };
    return { status: 'waiting', ticket: w.ticket, secret: w.secret, line: reason.line };
  }

  /**
   * `lease.gpu` (#3219): a place in the same queue for a process that holds the `gpu` lease itself while it draws,
   * deep-show's kit and render-back shared, its export and timing reading exclusive. It takes no cpu.slot and no job
   * token, and waits for no memory or disk: it draws, it doesn't build. A process under a `deep lease` whose command
   * holds the GPU draws under that lease, in the mode the command asked for, since it can never take one beside its own
   * command's; that is read here from the process table and the queue, never from its environment. One under a command
   * that holds no GPU lease asks like any other.
   */
  async gpu(params: Obj, peer: { pid: number; start: string } | undefined, session: () => Promise<string | undefined>, ancestors: () => Promise<number[]>): Promise<Obj> {
    const now = this.o.now();
    this.expire();
    if (typeof params.ticket === 'string') {
      const granted = this.held.get(params.ticket);
      if (granted && granted.secret === params.secret) return this.grant(granted);
      const w = this.waiting.find((x) => x.ticket === params.ticket && x.secret === params.secret);
      if (!w) throw Error('this GPU lease lost its place in the queue; ask again');
      return this.poll(w, now);
    }
    if (params.mode !== 'shared' && params.mode !== 'exclusive') throw Error(`${String(params.mode)} is no mode of the gpu lease: name shared or exclusive`);
    if (!peer) throw Error('lease.gpu names no process, so whose session draws is unknown');
    const mode: Mode = params.mode;
    const above = await this.above(ancestors);
    const gpu = above?.leases.find((l) => l.resource.kind === 'gpu');
    if (above && gpu) {
      return { status: 'granted', lease: { id: gpu.id, resource: gpu.resource, mode: gpu.mode, holder: gpu.holder, granted: ulidTime(gpu.id.slice('lease:'.length)) }, above: { run: above.run, command: above.command } };
    }
    const id = await session();
    const w: Waiter = {
      ticket: `lease-wait:${randomBytes(6).toString('hex')}`, secret: randomBytes(16).toString('hex'), holder: id ? `session:${letters(id)}` : 'cli', ...(id ? { session: id } : {}),
      command: String(params.what ?? 'deep-show').slice(0, 2000), cwd: String(params.cwd ?? ''), needs: [{ kind: 'gpu', mode }], jobs: 'none', peer, queued: now, seen: now, waits: {},
      draws: true,
    };
    this.waiting.push(w);
    this.o.wake?.();
    return this.poll(w, now);
  }
  /** The held `deep lease` command nearest above the caller in the process table, or none; the table is read only when one runs. */
  private async above(ancestors: () => Promise<number[]>): Promise<Held | undefined> {
    const commands = [...this.held.values()].filter((h) => !h.draws);
    if (!commands.length) return undefined;
    for (const pid of await ancestors()) {
      const h = commands.find((c) => c.leader === pid || c.peer.pid === pid);
      if (h) return h;
    }
    return undefined;
  }

  /** A granted command's reply: its run and leases, and how it takes jobs from the pool. */
  private grant(h: Held): Obj {
    const pool = this.o.pool;
    // A drawing process's lease: its ID and its times as the table holds them, the grant being its lease.acquired's.
    if (h.draws) {
      const l = h.leases[0]!;
      return { status: 'granted', ticket: h.ticket, secret: h.secret, lease: { id: l.id, resource: l.resource, mode: l.mode, holder: l.holder, asked: h.asked, granted: ulidTime(l.id.slice('lease:'.length)) } };
    }
    return {
      status: 'granted', ticket: h.ticket, secret: h.secret, run: h.run, leases: h.leases.map((l) => l.id),
      ...(h.pool ? { makeflags: h.pool.makeflags } : h.makeflags !== undefined ? { makeflags: h.makeflags } : {}), ...(h.workers !== undefined ? { workers: h.workers } : {}),
      // A command with a fixed job count runs as it is while the pool holds back for memory pressure, and says so.
      ...(h.fixed !== undefined && pool?.want ? { line: `deep lease: the job pool holds back ${pool.want} of its ${pool.tokens} tokens for ${this.followed} memory pressure; \`${h.command}\` runs its own ${h.fixed} jobs, outside the pool, so it runs as it is` } : {}),
    };
  }

  /** Drops each waiter whose process is gone, so its place goes to the next. */
  private expire(): void {
    for (let i = this.waiting.length - 1; i >= 0; i--) if (!alive(this.waiting[i]!.peer.pid)) this.waiting.splice(i, 1);
  }

  /** Tries the waiter's leases, all or none; undefined once they are its, else what it waits for. */
  private async attempt(w: Waiter): Promise<{ kind: string; line: string } | undefined> {
    const before = this.waiting.slice(0, this.waiting.indexOf(w));
    const pressure = await this.level();
    // The pool holds back for the level before a build joins it, so a build granted at warn finds half the pool.
    this.follow(pressure);
    if (pressure === 'critical' && this.o.plant !== 'ignores-memory-pressure' && !w.draws) {
      w.blockedOn = 'memory';
      w.outside = false;
      return { kind: 'memory', line: `deep lease: waiting for memory: the system reports critical memory pressure, so \`${w.command}\` starts once it eases` };
    }
    // One disk floor per machine (#1017): no leased build starts while the volume it runs on is under it.
    let free = Infinity;
    try { if (!w.draws) free = (this.o.free ?? freeBytes)(w.cwd || homedir()); } catch { /* no reading: nothing to wait for */ }
    if (free < DISK_FLOOR) {
      w.blockedOn = 'disk';
      return { kind: 'disk', line: `deep lease: waiting for disk: the volume has ${(free / 1e9).toFixed(1)} GB free, under the ${(DISK_FLOOR / 1e9).toFixed(1)} GB disk floor, so \`${w.command}\` starts once there is room` };
    }
    // A freed slot or kind goes to the first in line that waits for it, however little a later one needs of it (#3218).
    // The GPU goes in the order its waiters asked, whatever each waits for (#3219): a later shared request never passes an
    // exclusive one, nor the other way. The planted wrong programs: #3218's AC8 serves whichever fits; #3219's AC3 keeps no
    // order, so a freed GPU goes to whichever waiter asks first once it is free, and its AC2 lets a later shared request
    // pass a waiting exclusive one.
    const gpu = (x: Waiter) => x.needs.some((n) => n.kind === 'gpu');
    const fits = this.o.plant === 'serves-whichever-fits';
    const passes = fits || this.o.plant === 'serves-most-asks' || (this.o.plant === 'shared-passes-waiting-exclusive' && w.needs.some((n) => n.kind === 'gpu' && n.mode === 'shared'));
    const inOrder = gpu(w) && !passes && !w.nested ? before.find(gpu) : undefined;
    const passable = before.filter((x) => ((x.blockedOn === 'memory' && x.outside) || x.blockedOn === MEM) && x.memory && (x.passed ?? 0) < PASSES);
    const room = passable.length && this.o.memory ? Math.min((await this.o.memory.available()) ?? Infinity, await this.o.memory.free()) : Infinity;
    const passed = passable.filter((x) => room < x.memory!.mb);
    const ahead = inOrder ?? (w.draws || w.nested || fits ? undefined : before.find((x) => !passed.includes(x) && (x.blockedOn === 'memory' || x.blockedOn === 'disk' || w.needs.some((n) => n.kind === x.blockedOn) || (x.blockedOn === 'jobs' && this.takes(w)))));
    if (ahead && (inOrder || ahead.blockedOn)) {
      const kind = inOrder ? 'gpu' : ahead.blockedOn!;
      w.blockedOn = kind;
      w.outside = false;
      const holders = kind === 'memory' || kind === 'disk' ? [] : kind === 'jobs' ? [...this.held.values()].filter((h) => h.tokens > 0).map((h) => h.holder) : (await this.o.table.leases()).filter((v) => v.lease.resource.kind === kind).map((v) => v.lease.holder);
      const by = [...new Set(holders.map((h) => this.who(h)))].join(', ');
      return { kind: kind === 'cpu.slot' ? 'slot' : kind, line: await this.line(w, kind, `${by ? `held by ${by}; ` : ''}${this.who(ahead.holder)} is ahead of it in the queue`) };
    }
    // The pool counts only what DeepBuild started: with room in it, a command still waits while the kernel reads less
    // memory available than it is admitted on, in use outside DeepBuild's runs (#3220). The planted wrong program reads the pool alone.
    if (this.o.memory && w.memory && this.o.plant !== 'admits-on-pool-only' && (await this.o.memory.free()) >= w.memory.mb) {
      const available = await this.o.memory.available();
      if (available !== undefined && available < w.memory.mb) {
        w.blockedOn = 'memory';
        w.outside = true;
        return { kind: 'memory', line: `deep lease: waiting ${span(this.o.now() - w.queued)} for memory: \`${w.command}\` is admitted on ${w.memory.mb} MB and the kernel reads ${available} MB available on local, in use outside DeepBuild's runs` };
      }
    }
    const run = `${RUN_PREFIX}${letters(w.ticket.slice('lease-wait:'.length)).toUpperCase()}${Date.now().toString(36).toUpperCase()}`;
    const agent = w.session ? this.o.agentOf(w.session) : undefined;
    const caller: Caller = { holder: w.holder, run, asked: w.queued, ...(agent ? { agent } : {}), ...(!passes && this.o.plant !== 'shared-passes-waiting-exclusive' && w.needs.some((n) => n.kind === 'gpu' && n.mode === 'exclusive') ? { waits: w.queued } : {}) };
    // Every kind in one ask, granted whole or refused whole, so a refusal appends nothing (#3218).
    const asks = w.needs.map((n) => ({
      resource: resourceOf(n.kind, this.o.slow),
      // The planted wrong program for AC6 grants an exclusive GPU lease beside shared ones.
      mode: this.o.plant === 'exclusive-beside-shared' && n.kind === 'gpu' ? 'shared' as Mode : n.mode,
      ...(n.units !== undefined ? { units: n.units } : {}),
    }));
    const r = await this.o.table.ask(caller, asks).catch((e: Error) => ({ status: 'error' as const, message: e.message }));
    // An ask past its pool's size never fits, so it never waits: it loses its place and says why.
    if (r.status === 'error' || (r.status === 'BLOCKED' && r.reason === 'size')) {
      const at = this.waiting.indexOf(w);
      if (at >= 0) this.waiting.splice(at, 1);
      throw Error(`deep lease can't lease ${w.needs.map((n) => n.kind).join(', ')}: ${r.message}`);
    }
    if (r.status !== 'granted') {
      const kind = r.resource.kind;
      w.blockedOn = kind;
      const by = [...new Set(r.holders.map((l) => this.who(l.holder)))].join(', ');
      return { kind: kind === 'cpu.slot' ? 'slot' : kind, line: await this.line(w, kind, by ? `held by ${by}` : r.message) };
    }
    const got = r.leases;
    // The pool's tokens: one backing a build's first job, or a runner's share of those free as its worker count.
    const jobs = await this.jobs(w, run);
    if (!jobs) {
      for (const l of got) await this.o.table.release(l.id, []).catch(() => undefined);
      w.blockedOn = 'jobs';
      this.balance();
      const by = [...new Set([...this.held.values()].filter((h) => h.tokens > 0).map((h) => this.who(h.holder)))].join(', ');
      return { kind: 'jobs', line: await this.line(w, 'jobs', by ? `held by ${by}` : 'all in use') };
    }
    const at = this.waiting.indexOf(w);
    if (at >= 0) this.waiting.splice(at, 1);
    if (!w.draws) for (const x of passed) x.passed = (x.passed ?? 0) + 1;
    const now = this.o.now();
    const waits = { ...w.waits };
    if (w.last) waits[w.last.reason] = (waits[w.last.reason] ?? 0) + (now - w.last.at);
    this.held.set(w.ticket, { ticket: w.ticket, secret: w.secret, holder: w.holder, ...(w.session ? { session: w.session } : {}), command: w.command, cwd: w.cwd, run, leases: got, granted: now, peer: w.peer, waits, ...(w.memory ? { memory: w.memory } : {}), ...jobs, ...(w.draws ? { draws: true, asked: w.queued } : {}) });
    if (jobs.makeflags !== undefined || jobs.tokens) this.balance();
    return undefined;
  }
  private level(): Promise<Pressure> {
    return this.o.pressure ? Promise.resolve(this.o.pressure()) : memoryPressure(this.o.plant === 'reads-pressure-sync');
  }
  /** When the pool last read each level above normal, and the level it follows (#1411). */
  private readonly lastRead: Partial<Record<Pressure, number>> = {};
  private followed: Pressure = 'normal';
  /**
   * The pool follows the highest level read within the window (#1411): it holds back more as soon as the level rises,
   * taking tokens as they come back, never one a job in flight holds, and gives them back only once a lower level has
   * held for the whole window. Each change is a line on the hub's stderr, naming the commands outside the pool.
   */
  private follow(level: Pressure): void {
    const pool = this.o.pool;
    if (!pool) return;
    const now = this.o.now();
    if (level !== 'normal') this.lastRead[level] = now;
    // The planted wrong programs: for AC2 a pool that follows each reading at once, or gives back only once no leased
    // command runs; for AC3 one that holds back the last token too.
    this.followed = this.o.plant === 'no-hysteresis' ? level : (['critical', 'warn'] as const).find((l) => now - (this.lastRead[l] ?? -Infinity) < PRESSURE_WINDOW_MS) ?? 'normal';
    let want = this.followed === 'critical' && this.o.plant === 'holds-back-every-token' ? pool.tokens : heldBack(this.followed, pool.tokens);
    if (this.o.plant === 'restores-only-when-idle' && this.held.size) want = Math.max(want, pool.want);
    if (want !== pool.want) {
      const fixed = [...this.held.values()].filter((h) => h.fixed !== undefined).map((h) => `\`${h.command}\` (${h.fixed} jobs)`);
      const how = want > pool.want ? 'each as a job gives it back' : `giving ${pool.want - want} back`;
      const outside = fixed.length ? `; outside the pool, with a fixed job count of its own, ${fixed.join(', ')} ${fixed.length > 1 ? 'run as they are' : 'runs as it is'}` : '';
      process.stderr.write(want
        ? `deep hub: the job pool holds back ${want} of its ${pool.tokens} tokens for ${this.followed} memory pressure, ${how}${outside}\n`
        : `deep hub: memory pressure is normal again, so the job pool gives back the ${pool.want} tokens it held back\n`);
    }
    pool.holdBack(want);
  }
  /** Whether a waiter takes tokens from the pool: a build, or a runner whose worker count is its share. */
  private takes(w: Waiter): boolean {
    return w.jobs === 'jobserver' || w.jobs === 'n' || (typeof w.jobs === 'number' && this.o.plant === 'pool-holds-fixed-count');
  }
  private runnerShare(pool: JobPool): number {
    return Math.min(pool.tokens, Math.max(2, Math.floor(pool.tokens / 2)));
  }
  private others(w: Waiter): boolean {
    return [...this.held.values()].some((h) => h.tokens > 0 || h.pool !== undefined) || this.waiting.some((x) => x !== w && this.takes(x));
  }
  private balance(): void {
    const pool = this.o.pool;
    if (!pool) return;
    const out = [...this.held.values()].reduce((n, h) => n + h.tokens, 0);
    const reserve = this.waiting.filter((x) => x.blockedOn === 'jobs' && this.takes(x)).reduce((n, x) => n + (x.jobs === 'n' ? this.runnerShare(pool) : 1), 0);
    pool.balance(out, reserve);
  }
  /** The tokens a granted command takes from the pool, or undefined while none is free for it. */
  private async jobs(w: Waiter, run: string): Promise<Pick<Held, 'tokens' | 'pool' | 'workers' | 'fixed' | 'makeflags'> | undefined> {
    const pool = this.o.pool;
    // A fixed job count is the command's own: it takes no token, so the pool never holds it back. The planted wrong
    // program for #1411's AC4 joins it to the pool as a build.
    if (typeof w.jobs === 'number' && !this.takes(w)) return { tokens: 0, fixed: w.jobs };
    if (!pool || !this.takes(w)) return { tokens: 0 };
    if (w.jobs !== 'n') {
      // The planted wrong program for #1016's AC2 gives each build a jobserver of its own, as full as the host's.
      if (this.o.plant === 'jobserver-per-build') {
        const own = new JobPool(`${pool.path}-${letters(run)}`, pool.tokens);
        own.give(pool.tokens);
        return { tokens: 0, pool: own };
      }
      if (pool.take(1) !== 1) return undefined;
      // The planted wrong program for #4578's AC2 joins every build to the pool's own pipe.
      const own = this.o.plant === 'reclaims-only-when-idle' ? undefined : await pool.open(letters(run));
      return { tokens: 1, makeflags: own ?? pool.makeflags };
    }
    // The planted wrong program for #4578's AC3 takes every free token, whatever else takes tokens or waits for them.
    const most = this.o.plant !== 'runner-takes-every-token' && this.others(w) ? this.runnerShare(pool) : pool.tokens;
    const free = pool.take(most);
    if (!free) return undefined;
    // The planted wrong program for #1016's AC4 sets the worker count to the whole pool, whatever the builds beside it hold.
    return { tokens: free, workers: this.o.plant === 'share-ignores-running-build' ? pool.tokens : free };
  }
  private who(holder: string): string {
    const session = holder.startsWith('session:') ? holder.slice('session:'.length) : undefined;
    const wt = session ? this.o.worktreeOf(session) : undefined;
    return `${holder}${wt ? ` (${wt.split('/').filter(Boolean).at(-1)})` : ''}`;
  }
  private async line(w: Waiter, kind: string, who: string): Promise<string> {
    const back = this.o.pool?.want ? `, ${this.o.pool.want} of them held back for ${this.followed} memory pressure` : '';
    const what = kind === 'cpu.slot' ? 'a cpu.slot (slow work holds all but the slot kept for a held stop\'s quick checks)' : kind === 'jobs' ? `a job token (the pool holds ${this.o.pool?.tokens ?? 0}${back})` : kind === MEM && w.memory ? `memory: ${w.memory.mb} MB of the mem pool, what \`${w.command}\` is admitted on` : `the ${kind} lease`;
    return `${w.draws ? 'deep-show' : 'deep lease'}: waiting ${span(this.o.now() - w.queued)} for ${what}: ${who}`;
  }

  /** `lease.started`: the command's process group, which holds its leases until every process in it has ended. */
  async started(params: Obj): Promise<Obj> {
    const h = this.mine(params);
    const pid = Number(params.pid);
    if (!Number.isInteger(pid) || pid < 2) throw Error('name the command\'s process by its ID');
    h.leader = pid;
    h.group = Number.isInteger(Number(params.pgid)) && Number(params.pgid) > 1 ? Number(params.pgid) : pid;
    h.started = this.o.now();
    h.load = loadavg()[0]!;
    // Its group is its run's tree: the supervisor's scan reads what it uses until it ends (#3220).
    this.o.supervisor?.follow(h.run, h.group);
    const start = (await startOf(pid)) ?? new Date(h.started).toUTCString();
    await this.o.append('process.tracked', 1, { run: h.run, pid, start, pgid: h.group, cwd: typeof params.cwd === 'string' && params.cwd ? params.cwd : h.cwd || '/', token: null }, h.run, h.session);
    return { tracked: true };
  }
  /**
   * Gives back the leases of a command that never started (#1017: an entry build the supervisor couldn't start), and
   * `lease.release`, a drawing process's (#3219): its lease once it is done drawing, with the time the table released it,
   * or its place in the queue when it stops waiting.
   */
  async release(params: Obj): Promise<Obj> {
    const at = this.waiting.findIndex((w) => w.ticket === params.ticket && w.secret === params.secret);
    if (at >= 0) {
      this.waiting.splice(at, 1);
      return { left: true };
    }
    const released = await this.end(this.mine(params), true);
    return released === undefined ? {} : { released };
  }
  /** `lease.exited`: the command's first process exited; its group may run on, and holds its leases while it does. */
  async exited(params: Obj): Promise<Obj> {
    const h = this.mine(params);
    // The planted wrong program for AC4 releases on the parent's exit, whatever its group still runs.
    if (this.o.plant === 'releases-on-parent-exit') await this.end(h, true);
    // A group that ended with its first process, proven gone, gives its leases and tokens back now; one that runs on keeps
    // them until the tick finds it gone (#1558).
    else if (h.group !== undefined && !groupAlive(h.group)) await this.end(h);
    return { ok: true };
  }
  private mine(params: Obj): Held {
    const h = typeof params.ticket === 'string' ? this.held.get(params.ticket) : undefined;
    if (!h || h.secret !== params.secret) throw Error('no lease this deep lease holds has that ticket');
    return h;
  }

  /**
   * After a restart, the leases an earlier hub granted to `deep lease` runs, from the record: each is held again for
   * its process group, and released once the group has ended; one whose command never started is released now.
   */
  async recover(raw: (sql: string, params?: readonly (string | number)[]) => Promise<unknown[]>): Promise<void> {
    const views = (await this.o.table.leases()).map((v) => v.lease);
    const rows = (await raw(`SELECT subject, json_extract(data, '$.run') AS run FROM events WHERE kind = 'lease.acquired' AND json_extract(data, '$.run') LIKE '${RUN_PREFIX}%'`)) as { subject: string; run: string }[];
    const byRun = new Map<string, Lease[]>();
    for (const r of rows) {
      const lease = views.find((l) => l.id === r.subject);
      if (lease) byRun.set(r.run, [...(byRun.get(r.run) ?? []), lease]);
    }
    for (const [run, leases] of byRun) {
      const [proc] = (await raw(`SELECT json_extract(data, '$.pid') AS pid, json_extract(data, '$.pgid') AS pgid FROM events WHERE kind = 'process.tracked' AND json_extract(data, '$.run') = ? ORDER BY log_pos LIMIT 1`, [run])) as { pid: number; pgid: number }[];
      const h: Held = { ticket: `lease-wait:${run}`, secret: randomBytes(16).toString('hex'), holder: leases[0]!.holder, command: '', cwd: '', run, leases, granted: this.o.now(), peer: { pid: 0, start: '' }, waits: {}, tokens: 0, ...(proc ? { leader: proc.pid, group: proc.pgid } : {}) };
      this.held.set(h.ticket, h);
      if (!proc) await this.end(h);
    }
    this.o.pool?.sweep(new Set([...this.held.values()].map((h) => letters(h.run))));
    // With no leased command running, nothing holds a token: the pipe starts at its full count, whatever the last hub left in it.
    if (!this.commands()) this.o.pool?.refill();
  }

  /**
   * Each tick: a waiter gone loses its place; a command whose group has ended, or that never started, gives its leases
   * back. True while it has more to do: a command waits or runs, or the pool holds tokens back (#2648).
   */
  async tick(): Promise<boolean> {
    this.expire();
    for (const h of [...this.held.values()]) {
      const over = h.group !== undefined ? !groupAlive(h.group) : !alive(h.peer.pid);
      if (over) await this.end(h);
    }
    // While builds run, or while it holds tokens back, the pool follows the machine's memory pressure (#1411).
    if (this.o.pool && (this.held.size || this.o.pool.want)) this.follow(await this.level());
    // While a leased command runs, no token is added beyond those given back on proof; the pipe goes back to its full
    // count when the last one ends (`end`), not on every tick with none running (#2648). The planted wrong program for
    // #1016's AC3 tops it up all the same.
    if (this.o.pool && this.o.plant === 'refills-while-running') this.o.pool.refill();
    if (this.held.size || this.waiting.length) this.balance();
    return this.waiting.length > 0 || this.held.size > 0 || Boolean(this.o.pool?.want);
  }
  /** Ends a held command or drawing process: its leases released, and the last release's time, as the table holds it. */
  private async end(h: Held, early = false): Promise<number | undefined> {
    if (!this.held.delete(h.ticket)) return undefined;
    // What it used, read off the supervisor's scan of its group (#3220): null where no scan read it, never 0.
    const used: Used | undefined = await this.o.supervisor?.unfollow(h.run);
    if (typeof used?.memory_peak_mb === 'number') this.lastPeak.set(h.command, used.memory_peak_mb);
    const proof: string[] = [];
    if (h.leader !== undefined) proof.push(await this.o.append('process.ended', 2, { run: h.run, pid: h.leader, used: used ?? { memory_peak_mb: null, cpu_s: null } }, h.run, h.session));
    let released: number | undefined;
    for (const l of h.leases) released = (await this.o.table.release(l.id, early ? [] : proof).catch(() => undefined)) ?? released;
    // The tokens the hub took for it go back on the same proof; a planted pool of its own goes with it.
    if (h.pool && h.pool !== this.o.pool) h.pool.close(true);
    else this.o.pool?.give(h.tokens + this.o.pool.drop(letters(h.run)));
    if (!this.commands()) this.o.pool?.refill();
    else this.balance();
    // The command's reading: how long it waited, by reason, how long it ran, and the load when it started.
    if (h.session && h.started !== undefined) {
      const waited = Object.entries(h.waits).filter(([, ms]) => ms > 0).map(([why, ms]) => `${span(ms)} for ${why}`).join(', ');
      const peak = used?.memory_peak_mb ?? null;
      const use = h.memory ? `; admitted on ${h.memory.mb} MB (${h.memory.on === 'declared' ? 'its entry' : 'its class'}), peaked at ${peak === null ? 'an unread' : `${peak} MB`}${used?.cpu_s != null ? ` with ${used.cpu_s} CPU s` : ''}` : '';
      const reading = `deep lease ran \`${h.command}\` for ${span(this.o.now() - h.started)}${waited ? ` after waiting ${waited}` : ' with no wait'}; load ${(h.load ?? 0).toFixed(1)} on ${availableParallelism()} cores when it started${use}`;
      await this.o.append('session.reading', 2, { reading, code: 'other' }, undefined, h.session).catch(() => undefined);
    }
    return released;
  }
  /** The leased commands held now: a drawing process holds no job token, so it never keeps the pipe from its count. */
  private commands(): number {
    return [...this.held.values()].filter((h) => !h.draws).length;
  }
}

/** The memory a command's heavy.command entry names, in MB, as deep-hook matches the command in its folder (#3220). */
export function entryMemory(command: string, cwd: string): Promise<number | undefined> {
  return new Promise((resolve) => {
    const child = execFile(deepHook(), ['heavy'], { ...(cwd ? { cwd } : {}), encoding: 'utf8', timeout: 5000 }, (error, out) => {
      if (error) return resolve(undefined);
      try {
        const memory = (JSON.parse(out) as { memory_mb?: unknown } | null)?.memory_mb;
        resolve(typeof memory === 'number' && memory > 0 ? memory : undefined);
      } catch { resolve(undefined); }
    });
    child.stdin?.on('error', () => undefined).end(command);
  });
}

// ---- `deep lease [kind...] -- <command>`.

const USAGE = 'Usage: deep lease [kind...] -- <command>   the command run under a cpu.slot and a lease on each kind (browser, stack, gpu:shared, gpu:exclusive), at a lower priority';
const LINE_EVERY_MS = 60_000;
const POLL_MS = 250;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Runs the command as it is when no hub can lease it, saying so. */
function unleased(argv: string[], why: string): Promise<number> {
  process.stderr.write(`${why} \`${argv.join(' ')}\` runs with no lease.\n`);
  return runGroup(argv, {}, () => undefined);
}
/**
 * How the command takes jobs, from the heavy.command@1 entry deep-hook's matcher finds for it here (#1016): `jobserver`
 * when none does, so a build typed by hand joins the pool; a fixed count is the runner's own, outside the pool as `none`
 * is, and the hub hears it, to name the command while the pool holds back (#1411).
 */
function jobsFor(argv: string[]): { jobs: Jobs; flag?: string } {
  const line = argv.map((w) => (/^[\w./=:,+@%^-]+$/.test(w) ? w : shellQuote(w))).join(' ');
  type Found = { jobs?: string; jobs_flag?: string | null } | null;
  const read = (): Found => {
    try { return JSON.parse(execFileSync(deepHook(), ['heavy'], { input: line, encoding: 'utf8', timeout: 5000 })) as Found; } catch { return null; } // no deep-hook here: the default
  };
  const entry = read();
  if (!entry) return { jobs: 'jobserver' };
  if (entry.jobs === 'jobserver') return { jobs: 'jobserver' };
  if (entry.jobs === 'n' && entry.jobs_flag) return { jobs: 'n', flag: entry.jobs_flag };
  if (/^[1-9][0-9]{0,3}$/.test(entry.jobs ?? '')) return { jobs: Number(entry.jobs) };
  return { jobs: 'none' };
}

function programOf(command: string): { at: string } | { missing: string } {
  const named = command.includes('/') || (WINDOWS && (command.includes(sep) || isAbsolute(command)));
  const bases = named ? [command] : (process.env.PATH ?? '').split(delimiter).filter(Boolean).map((dir) => join(dir, command));
  const endings = WINDOWS && !extname(command) ? (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  let code: string | undefined;
  for (const path of bases.flatMap((base) => endings.map((ending) => base + ending))) {
    try {
      accessSync(path, constants.X_OK);
      if (!WINDOWS || statSync(path).isFile()) return { at: path };
    } catch (error) { code ??= (error as NodeJS.ErrnoException).code; }
  }
  return { missing: code ?? 'ENOENT' };
}

/**
 * The command in a process group of its own at nice 10; resolves with its first process's status once that process has
 * ended and `exited` has told the hub, as a shell would. A child it leaves in the group runs on and keeps the command's
 * leases, which the hub's tick ends once the whole group has gone, but never keeps the caller waiting (#1558).
 */
function runGroup(argv: string[], env: NodeJS.ProcessEnv, started: (pid: number) => void, exited: () => Promise<unknown> = async () => undefined): Promise<number> {
  return new Promise((resolve) => {
    // A `deep lease` inside a leased command runs under its lease: no slot of its own, only the kinds it names that its outer lease lacks.
    if (WINDOWS) setPriority(10);
    const child = WINDOWS
      ? spawn(HELPER, ['job', `deepbuild-lease-${process.pid}`, '--', ...argv], { stdio: 'inherit', windowsHide: true, env: { ...process.env, ...env, DEEP_LEASED: '1' } })
      : spawn('/usr/bin/nice', ['-n', '10', ...argv], { stdio: 'inherit', detached: true, env: { ...process.env, ...env, DEEP_LEASED: '1' } });
    const forward = (signal: NodeJS.Signals) => { try { if (WINDOWS) child.kill(signal); else process.kill(-child.pid!, signal); } catch { /* gone */ } };
    const signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT', 'SIGHUP'];
    for (const s of signals) process.on(s, () => forward(s));
    if (child.pid) started(child.pid);
    child.on('error', (error) => { process.stderr.write(`deep lease: ${argv[0]}: ${error.message}\n`); resolve(127); });
    child.on('exit', async (code, signal) => {
      // The hub hears of the first process's exit once (#2328); the command's status is that process's.
      await exited();
      resolve(code ?? 128 + (signal ? ({ SIGHUP: 1, SIGINT: 2, SIGKILL: 9, SIGTERM: 15 } as Record<string, number>)[signal] ?? 1 : 1));
    });
  });
}

export async function leaseCommand(args: readonly string[]): Promise<number> {
  const dash = args.indexOf('--');
  const kinds = dash < 0 ? [] : args.slice(0, dash);
  const argv = dash < 0 ? [] : args.slice(dash + 1);
  if (!argv.length || kinds.some((k) => !KIND.test(k))) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const program = programOf(argv[0]!);
  if ('missing' in program) {
    process.stderr.write(`BLOCKED deep lease: ${argv[0]} could not start: spawn ${argv[0]} ${program.missing}\n`);
    return 127;
  }
  const spawned = WINDOWS ? [program.at, ...argv.slice(1)] : argv;
  const nested = Boolean(process.env.DEEP_LEASED);
  if (nested && !kinds.length) return runGroup(spawned, {}, () => undefined);
  const socket = hubAddress().path;
  let token: string;
  try { token = controlToken(socket); } catch (error) { return unleased(spawned, await failure(error)); }
  // Its own start is read while deep-hook heavy finds the command's entry: neither needs the other's result (#2328).
  const start = startOf(process.pid);
  const { jobs, flag }: { jobs: Jobs; flag?: string } = nested ? { jobs: 'none' } : jobsFor(argv);
  const peer = { pid: process.pid, start: (await start) ?? '' };
  const ask = async (method: string, params: Obj): Promise<Reply> => call(socket, token, method, params, peer);
  let reply: Reply;
  try { reply = await ask('lease.wait', { kinds, command: argv.join(' '), cwd: process.cwd(), jobs, ...(nested ? { nested } : {}) }); } catch (error) { return unleased(spawned, await failure(error, socket)); }
  let shown = -Infinity;
  for (;;) {
    if ('error' in reply) {
      process.stderr.write(`deep lease: ${reply.error.remediation}\n`);
      return 3;
    }
    const r = reply.result;
    if (r.status === 'granted') break;
    if (r.status === 'nested') return runGroup(spawned, {}, () => undefined);
    if (r.status === 'reused') {
      process.stderr.write(`${String(r.line)}\n`);
      return Number(r.exit);
    }
    if (Date.now() - shown >= LINE_EVERY_MS) {
      process.stderr.write(`${String(r.line)}\n`);
      shown = Date.now();
    }
    await sleep(POLL_MS);
    try { reply = await ask('lease.wait', { ticket: r.ticket, secret: r.secret }); } catch (error) {
      process.stderr.write(`deep lease: the hub stopped answering while it waited (${error instanceof Error ? error.message : String(error)})\n`);
      return 3;
    }
  }
  const granted = (reply as { result: Obj }).result;
  if (typeof granted.line === 'string') process.stderr.write(`${granted.line}\n`);
  const own = { ticket: granted.ticket, secret: granted.secret };
  const tell = (method: string, extra: Obj = {}) => ask(method, { ...own, ...extra }).catch(() => undefined);
  let told: Promise<unknown> = Promise.resolve();
  // A build joins the host's job pool; a runner starts with its share of the pool's free tokens as its worker count.
  const env: NodeJS.ProcessEnv = typeof granted.makeflags === 'string' ? { MAKEFLAGS: granted.makeflags, CARGO_MAKEFLAGS: granted.makeflags } : {};
  const run = flag && typeof granted.workers === 'number' ? [...spawned, `${flag}=${granted.workers}`] : spawned;
  return runGroup(run, env, (pid) => { told = tell('lease.started', { pid, pgid: pid, cwd: process.cwd() }); }, () => told.then(() => tell('lease.exited')));
}
