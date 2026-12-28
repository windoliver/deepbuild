// @deepbuild/leases (#237): the kernel's one lease table. Every lease, for a port, an account, a screen, a GPU, a
// path or a document ID, is granted or refused here, through `deep.lease(resource, mode)`; env-local, the gate
// runner, parallel sessions, document patches and hosts all lease through it. Resource kinds are `lease.kind@1`
// data: the core declares its own and any plug-in adds one, and the match forms are closed, so the kernel computes
// overlap from them alone.
//
// Its state is a function of the record: each call first reads what the log gained, then decides on what it read
// and appends, with no await between that decision and the append (design: Budget). Past its expiry a lease is only
// stale. It ends when its holder has ended (its SessionEnd, or its agent's process gone by ID and start time) and
// every process the supervisor recorded for its run is proven gone, and the release cites those events.
import { execFile, execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism, totalmem } from 'node:os';
import { validate } from '@deepbuild/contracts';
import type { Connection, Event, EventInput, RecordStore } from '@deepbuild/record';
import { ulid, ulidTime } from '@deepbuild/record/ids';
import { readSince } from '@deepbuild/record/read-since';

/** lease.kind@1: a resource kind, as data a plug-in's manifest (or the core) declares. */
export interface LeaseKind {
  name: string;
  /** Closed: 'exact' | 'glob' | 'prefix' | 'pool(<n>)'. */
  match: string;
  /** At most this many of the kind's leases held at once on a host; a request past it is BLOCKED. */
  cap: number;
  /** Milliseconds after a key's lease ended before that key is leased again. */
  cooldown: number;
  cost: number;
}
interface DeclaredKind extends LeaseKind { plugin: string }
/** `host` is 'local' in R1; leases on two hosts never overlap. */
export interface Resource { host: string; kind: string; key: string }
export type Mode = 'exclusive' | 'shared';
export interface Lease {
  id: string; resource: Resource; holder: string; mode: Mode; expires: number;
  /** On a pool(n) kind only: the units of its n the lease takes, fixed for its life; 1 unless its ask named more. */
  units?: number;
}
/** One resource an ask names, with its mode and, on a pool(n) kind, the units it takes: 1 unless named. */
export interface Need { resource: Resource; mode: Mode; units?: number }
/** Who asks: in the hub, `deep.lease(resource, mode)` fills this from the caller's connection and session. */
export interface Caller {
  holder: string;
  /** The run whose recorded processes hold the lease open until the supervisor proves them gone. */
  run?: string;
  /** The holder session's agent process, by ID and start time (`ps -o lstart=` under LC_ALL=C). */
  agent?: { pid: number; start: string };
  /** When the holder asked, in ms since the Unix epoch: its place in the hub's queue, recorded with the grant (#3219). */
  asked?: number;
  waits?: number;
}
/** A refusal: `free` is a pool's units left on the host; BLOCKED `size` is an ask for more units than its pool holds. */
type Refusal =
  | { status: 'refused'; reason: 'held' | 'pool' | 'cooldown' | 'taken'; holders: Lease[]; message: string; free?: number }
  | { status: 'BLOCKED'; reason: 'cap' | 'size'; holders: Lease[]; message: string };
export type LeaseResult = { status: 'granted'; lease: Lease } | Refusal;
/** An ask for several resources: every lease granted, or the first resource that couldn't be, and why. */
export type AskResult = { status: 'granted'; leases: Lease[] } | (Refusal & { resource: Resource });
/** A lease held now. `reading` is set while stale, and names each process recorded for it that still runs. */
export interface LeaseView { lease: Lease; state: 'held' | 'stale'; reading?: string }

export type Overlap = (form: 'glob' | 'prefix', a: string, b: string) => boolean;

/** The planted wrong programs the acceptance tests select; tests only. */
export type Plant =
  | 'ignores-mode' | 'pool-as-exact-key' | 'pool-ignores-n' | 'any-match-form' | 'redeclare-replaces' | 'fixed-kinds'
  | 'releases-at-expiry' | 'ignores-cooldown' | 'ignores-cap' | 'checks-held-mode-only' | 'await-before-append'
  | 'pid-only-liveness' | 'host-blind' | 'pool-across-hosts' | 'fills-every-slot'
  | 'counts-holders' | 'queues-past-size' | 'one-kind-at-a-time' | 'fold-drops-units' | 'lease-grants-one-session-every-replica' | 'replica-lease-grants-one-session-every-replica';
export interface LeasesOptions {
  /** Grants, stale marks and releases are appended here as `core`; holders' ends and the supervisor's proofs are read from it. */
  record: RecordStore;
  /** The clock of grants, expiries and cooldowns. */
  now: () => number;
  /** The cores `cpu.slot` is half of, on each host; this machine's unless given. */
  cores?: number;
  /** The memory `mem` is counted from, in bytes, on each host; this machine's unless given. */
  memory?: number;
  /** How long a lease is granted for; past it, a lease whose holder still runs is only stale. A day unless a test sets it. */
  lease_ms?: number;
  plant?: Plant;
}
export interface LeaseTable {
  /** Declares a kind; refuses, naming it, a match form outside the closed four, and a name another plug-in holds. */
  declare(plugin: string, kind: LeaseKind, free?: (key: string) => Promise<boolean>): Promise<void>;
  kinds(): Promise<DeclaredKind[]>;
  /** One grant or refusal, decided on the log state it read, with no await between that decision and its append. */
  lease(caller: Caller, resource: Resource, mode: Mode, units?: number): Promise<LeaseResult>;
  /**
   * Every resource a run needs, granted whole or refused whole: decided on one read of the log and appended together
   * or not at all. A refusal names the first resource that couldn't be granted. Units on a kind that isn't a pool are
   * refused, naming the kind.
   */
  ask(caller: Caller, needs: readonly Need[]): Promise<AskResult>;
  /** Marks leases past their expiry stale, and ends each whose holder has ended and whose processes are proven gone. */
  tick(): Promise<boolean>;
  /**
   * Ends a lease whose holder is no session, citing the events that prove it over: the supervisor's, for a run, once
   * every process recorded for the run is proven gone. A session's lease ends only on the table's own tick, unless it
   * was taken for one run (the gate runner's `cpu.slot`, #29): that one ends with its run, once no process recorded
   * for the run still runs. Resolves with the time of its `lease.released`, or undefined when it held no such lease.
   */
  release(lease: string, proof: string[]): Promise<number | undefined>;
  leases(): Promise<LeaseView[]>;
}

// ---- Overlap: one kernel function over the two match forms, symmetric by construction.

/** ID prefixes are `.`-separated parts: whether b's parts start a's. Two overlap when either starts the other. */
const prefixes = (a: string[], b: string[]): boolean => b.length <= a.length && b.every((part, i) => part === a[i]);
/**
 * Path globs are `/`-separated, each segment a name, `*` (one segment), `**` (zero or more) or a name with stars in
 * it, each star any run of the name's characters: two overlap when some path matches both. A walk over both globs at
 * once, each step either `**` matching nothing or one segment both can match.
 */
function meeting(a: readonly string[], b: readonly string[], both: (x: string, y: string) => boolean, run: string): boolean {
  const memo = new Map<number, boolean>();
  const walk = (i: number, j: number): boolean => {
    const at = i * (b.length + 1) + j;
    let shared = memo.get(at);
    if (shared !== undefined) return shared;
    const [x, y] = [a[i], b[j]];
    shared = (i === a.length && j === b.length)
      || (x === run && walk(i + 1, j))
      || (y === run && walk(i, j + 1))
      || (x !== undefined && y !== undefined && !(x === run && y === run) && (x === run || y === run || both(x, y))
        && walk(x === run ? i : i + 1, y === run ? j : j + 1));
    memo.set(at, shared);
    return shared;
  };
  return walk(0, 0);
}
const named = (x: string, y: string): boolean => x === y || (x.includes('*') || y.includes('*')) && meeting([...x], [...y], (c, d) => c === d, '*');
const globs = (a: string[], b: string[]): boolean => meeting(a, b, named, '**');
const STAR = 42;
function apart(a: string, b: string): boolean {
  const shorter = Math.min(a.length, b.length);
  for (const back of [false, true]) {
    for (let i = 0; i < shorter; i++) {
      const x = a.charCodeAt(back ? a.length - 1 - i : i);
      const y = b.charCodeAt(back ? b.length - 1 - i : i);
      if (x === STAR || y === STAR) break;
      if (x !== y) return true;
    }
  }
  return false;
}
export function settle(key: string): string {
  const refuse = (why: string): never => { throw Error(`the glob key ${key} ${why}`); };
  if (key.startsWith('/')) refuse('starts at /: a path key is relative to its repo root');
  const settled: string[] = [];
  for (const segment of key.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      const parent = settled.pop();
      if (parent === undefined) refuse('leaves its root with ..');
      if (parent?.includes('*')) refuse(`has .. after ${parent}, which names no one folder`);
    } else settled.push(segment);
  }
  if (!settled.length) refuse('names no path under its root');
  return settled.join('/');
}
export const overlap: Overlap = (form, a, b) => (form === 'prefix'
  ? prefixes(a.split('.'), b.split('.')) || prefixes(b.split('.'), a.split('.'))
  : !apart(a, b) && globs(a.split('/'), b.split('/')));
/** The planted wrong program of AC11; tests only: tests A against B but not B against A. */
export const plantedOverlap: { 'one-way': Overlap } = {
  'one-way': (form, a, b) => (form === 'prefix' ? prefixes(a.split('.'), b.split('.')) : globs(a.split('/'), b.split('/'))),
};

// ---- The table.

const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
/** How long a lease is granted for; past it, a lease whose holder still runs is only stale. */
const DAY = 86_400_000;
/** How many runs' processes, and how many holders' ends, stay in memory when no lease depends on them. */
const KEPT = 64;
const FORM = /^(?:exact|glob|prefix|pool\(([1-9][0-9]*)\))$/;
/**
 * The `cpu.slot` key slow-lane runs and agents' heavy commands lease (#907): of a pool of two or more, it holds at most
 * all but one slot, so the last is kept for a held stop's fast-lane checks.
 */
export const SLOW_SLOT = 'slow';
/** How many of a `cpu.slot` pool's `n` slots that key may hold at once. */
export const slowSlots = (n: number): number => (n > 1 ? n - 1 : n);
/** The MB of a host's memory `mem` leaves out of its pool: 4 GiB, drafted (#3218). */
export const MEM_KEPT_MB = 4096;
/** The kinds a table with a fixed list of resources leases: the planted wrong program of AC4. */
const FIXED = ['port', 'cpu.slot'];
/** The kinds the table's state is folded from. */
const FOLDED = ['lease.acquired', 'lease.stale', 'lease.released', 'move.refused', 'session.start', 'session.end', 'session.gone', 'process.starting', 'process.tracked', 'process.ended', 'run.cleaned'];

interface Kind extends DeclaredKind { n?: number; free?: (key: string) => Promise<boolean> }
interface Held { lease: Lease; run?: string; agent?: { pid: number; start: string }; stale: boolean }
const keyOf = (r: Resource): string => JSON.stringify([r.host, r.kind, r.key]);
const names = (leases: Lease[]): string => leases.map((l) => `${l.holder} (${l.id}, ${l.mode}${l.units !== undefined ? `, ${l.units} units` : ''})`).join(', ');
/** The units a pool's leases take: each 1 unless its ask named more. */
const sum = (leases: readonly Lease[]): number => leases.reduce((n, l) => n + (l.units ?? 1), 0);
/** A lease's units are a u32. */
const U32 = 4_294_967_295;

/**
 * A process's start time as `ps -o lstart=` prints it under LC_ALL=C; null when no process has the ID, which `ps`
 * says by exiting 1 with nothing printed; undefined when the table gave no answer, which proves nothing.
 */
const startOf = (pid: number): Promise<string | null | undefined> => new Promise((resolve) => {
  execFile('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' } }, (error, stdout) => {
    const start = stdout.trim();
    if (!error) resolve(start || undefined);
    else resolve(error.code === 1 && !error.signal && !start ? null : undefined);
  });
});

const REPLICA_MB = 500;

export function replicaLease(): LeaseKind {
  const freeMb = freeMbNow();
  const n = Math.max(1, Math.min(performanceCores() - 2, freeMb !== undefined && Number.isFinite(freeMb) ? Math.floor(freeMb / REPLICA_MB) : Infinity));
  return { name: 'replica', match: `pool(${n})`, cap: n, cooldown: 0, cost: 0 };
}

function performanceCores(): number {
  const given = Number(process.env.DEEP_HUB_TEST_CORES);
  if (given > 0) return Math.floor(given);
  if (process.platform !== 'darwin') return Math.min(availableParallelism(), fastestCores() || Infinity);
  try {
    const read = Number(execFileSync('sysctl', ['-n', 'hw.perflevel0.physicalcpu'], { encoding: 'utf8' }).trim());
    return read > 0 ? read : availableParallelism();
  } catch {
    return availableParallelism();
  }
}

const PERFORMANCE_CAPACITY = 0.85;

function fastestCores(): number {
  try {
    const capacities = readdirSync('/sys/devices/system/cpu').filter((d) => /^cpu\d+$/.test(d)).map((d) => Number(readFileSync(`/sys/devices/system/cpu/${d}/cpu_capacity`, 'utf8').trim()));
    const most = Math.max(...capacities);
    return capacities.filter((c) => c >= most * PERFORMANCE_CAPACITY).length;
  } catch {
    return 0;
  }
}

function freeMbNow(): number | undefined {
  const file = process.env.DEEP_TEST_MEMORY_AVAILABLE_FILE;
  try {
    if (file) return Number(readFileSync(file, 'utf8').trim());
    if (process.platform === 'darwin') return (totalmem() / 2 ** 20) * (Number(execFileSync('sysctl', ['-n', 'kern.memorystatus_level'], { encoding: 'utf8' }).trim()) / 100);
    if (process.platform === 'linux') return Number(/^MemAvailable:\s+(\d+) kB/m.exec(readFileSync('/proc/meminfo', 'utf8'))?.[1]) / 1024;
  } catch {
    return undefined;
  }
  return undefined;
}

const WAITER_MS = 2000;
const TURN_MS = 50;
const waiterOf = (caller: Caller, r: Resource): string => `${r.host}\u0000${r.kind}\u0000${caller.holder}\u0000${r.key}`;

const OWNER_IDLE_MS = 1000;
const owners = new Map<string, { holder: string; pending: number; at: number }>();

async function owned(table: LeaseTable, holder: string, kind: string): Promise<boolean> {
  const owner = owners.get(kind);
  if (owner && owner.holder !== holder && (owner.pending > 0 || Date.now() - owner.at < OWNER_IDLE_MS || (await table.leases()).some((v) => v.lease.resource.kind === kind && v.lease.holder === owner.holder))) return false;
  if (owner?.holder !== holder) owners.set(kind, { holder, pending: 1, at: Date.now() });
  return true;
}

export async function leaseInTurn(table: LeaseTable, caller: Caller, resource: Resource, mode: Mode, oneHolder = false, wanted: () => boolean = () => true): Promise<string> {
  const waits = Date.now();
  const mine = oneHolder ? owners.get(resource.kind) : undefined;
  if (oneHolder && (!mine || mine.holder === caller.holder)) owners.set(resource.kind, { holder: caller.holder, pending: (mine?.pending ?? 0) + 1, at: Date.now() });
  for (;;) {
    if (!wanted()) throw Error(`no turn on ${resource.kind}: ${caller.holder}'s ask is no longer wanted`);
    const other = oneHolder && !(await owned(table, caller.holder, resource.kind));
    const got = other ? undefined : await table.lease(oneHolder ? caller : { ...caller, waits }, resource, mode);
    if (got?.status === 'granted') {
      const owner = owners.get(resource.kind);
      if (oneHolder && owner?.holder === caller.holder) { owner.pending--; owner.at = Date.now(); }
      return got.lease.id;
    }
    if (got && got.status !== 'refused') throw Error(`no turn on ${resource.kind}: ${got.message}`);
    await new Promise((wake) => setTimeout(wake, TURN_MS));
  }
}

class Table implements LeaseTable {
  private readonly kindsByName = new Map<string, Kind>();
  private readonly held = new Map<string, Held>();
  private readonly waiters = new Map<string, { waits: number; arrived: number; seen: number; units: number; key: string; mode: Mode }>();
  private arrivals = 0;
  /** When each key's last lease ended, for its kind's cooldown. */
  private readonly endedAt = new Map<string, number>();
  /** Each holder that has ended: the event that says so. */
  private readonly ends = new Map<string, string>();
  private readonly ending = new Set<string>();
  /** Each run's recorded processes: by ID, the process.ended that proves it gone, once there is one. */
  private readonly procs = new Map<string, Map<number, string | undefined>>();
  private readonly startingUntracked = new Set<string>();
  private cursor = 0;
  private reading: Promise<void> = Promise.resolve();

  constructor(private readonly options: LeasesOptions) {}

  private get plant(): Plant | undefined { return this.options.plant; }

  private async append(kind: string, v: number, subject: string, data: Record<string, unknown>, ts = this.options.now(), id = ulid(ts)): Promise<void> {
    const event: EventInput = { v, id, kind, subject, ts, data: data as EventInput['data'] };
    await this.options.record.append(CORE, event);
  }

  /**
   * Folds what the log gained since the last read, only the kinds the table reads, so a hub's busy log costs it a
   * scan and never a decode; reads run one after another. The cursor moves to the head read first: what lands
   * after it is read next time.
   */
  sync(): Promise<void> {
    const next = this.reading.then(async () => {
      const holders = this.cursor ? undefined : (await this.options.record.raw("SELECT id FROM sessions WHERE 'session:' || replace(replace(replace(replace(replace(replace(replace(id, '-', ''), '_', ''), '.', ''), ':', ''), '/', ''), '+', ''), ' ', '') IN (SELECT json_extract(data, '$.holder') FROM events WHERE kind = 'lease.acquired')")) as { id: string }[];
      this.cursor = await readSince(this.options.record, this.cursor, FOLDED, (e) => this.fold(e), holders && [{ kinds: ['session.start', 'session.end', 'session.gone'], sessions: holders.map((h) => h.id) }]);
    });
    this.reading = next.catch(() => undefined);
    return next;
  }
  private fold(e: Event): void {
    const d = e.data as Record<string, unknown>;
    const resource = d.resource as Resource | undefined;
    // A lease another writer recorded (the supervisor's, for a run) is named by its event; the table's own by its subject,
    // and only by it: one already ended here never stands for another its holder holds on the same key.
    const find = (): Held | undefined => (e.subject?.startsWith('lease:') ? this.held.get(e.subject)
      : [...this.held.values()].find((h) => keyOf(h.lease.resource) === keyOf(resource!) && h.lease.holder === d.holder));
    switch (e.kind) {
      case 'lease.acquired': {
        const id = e.subject?.startsWith('lease:') ? e.subject : `lease:${e.id}`;
        if (this.held.has(id)) break;
        const run = (d.run as string | undefined) ?? (e.subject?.startsWith('run:') ? e.subject : undefined);
        const lease: Lease = { id, resource: { ...resource! }, holder: d.holder as string, mode: d.mode as Mode, expires: d.expires as number };
        // A pool lease's units, from lease.acquired@3; a lease recorded before them takes 1 once its kind is a pool.
        const units = typeof d.units === 'number' && this.plant !== 'fold-drops-units' ? d.units : this.kindsByName.get(lease.resource.kind)?.n !== undefined ? 1 : undefined;
        if (units !== undefined) lease.units = units;
        this.held.set(id, { lease, ...(run ? { run } : {}), ...(d.agent ? { agent: d.agent as { pid: number; start: string } } : {}), stale: false });
        break;
      }
      case 'lease.stale': {
        const h = find();
        if (h) h.stale = true;
        break;
      }
      case 'lease.released': {
        const h = find();
        if (h) this.held.delete(h.lease.id);
        this.endedAt.set(keyOf(resource!), e.ts);
        break;
      }
      case 'session.start':
      case 'session.end':
      case 'session.gone': {
        // A hook's event names its session by the agent's ID; a holder is that ID's letters and digits.
        const holder = e.subject?.startsWith('session:') ? e.subject : e.session ? `session:${e.session.replace(/[^0-9A-Za-z]/g, '')}` : undefined;
        // A session that starts again has not ended.
        if (e.kind === 'session.start') { if (holder) this.ends.delete(holder); break; }
        if (holder && !this.ends.has(holder)) this.ends.set(holder, e.id);
        if (this.ends.size > KEPT) {
          const holding = new Set([...this.held.values()].map((h) => h.lease.holder));
          for (const ended of this.ends.keys()) {
            if (this.ends.size <= KEPT) break;
            if (!holding.has(ended)) this.ends.delete(ended);
          }
        }
        break;
      }
      case 'move.refused':
        if (e.writer === 'core' && d.event === 'lease.acquired') this.held.delete(`lease:${String(d.event_id)}`);
        break;
      case 'process.starting':
        this.startingUntracked.add(d.run as string);
        break;
      case 'run.cleaned':
        this.startingUntracked.delete(d.run as string);
        break;
      case 'process.tracked':
      case 'process.ended': {
        const run = d.run as string;
        this.startingUntracked.delete(run);
        const procs = this.procs.get(run) ?? this.procs.set(run, new Map()).get(run)!;
        procs.set(d.pid as number, e.kind === 'process.ended' ? e.id : undefined);
        this.forgetRuns();
        break;
      }
    }
  }

  async declare(plugin: string, kind: LeaseKind, free?: (key: string) => Promise<boolean>): Promise<void> {
    const form = FORM.exec(String(kind.match));
    if (this.plant !== 'any-match-form') {
      if (!form) throw Error(`${plugin}'s kind ${kind.name} matches by ${String(kind.match)}, which is not a match form: one of exact, glob, prefix or pool(n)`);
      const checked = validate('lease.kind@1', kind);
      if (!checked.ok) throw Error(`${plugin}'s kind ${kind.name} is not lease.kind@1 data: ${checked.issues.map((i) => `${i.path || '/'}: ${i.remediation}`).join('; ')}`);
    }
    const holder = this.kindsByName.get(kind.name);
    if (holder && this.plant !== 'redeclare-replaces') throw Error(`the kind ${kind.name} is already declared by ${holder.plugin}`);
    if (this.plant === 'fixed-kinds' && !FIXED.includes(kind.name)) return;
    this.kindsByName.set(kind.name, { ...kind, plugin, ...(form?.[1] ? { n: Number(form[1]) } : {}), ...(free ? { free } : {}) });
    // Leases folded before their kind was declared: on a pool, each recorded with no units takes 1.
    if (form?.[1]) for (const h of this.held.values()) if (h.lease.resource.kind === kind.name && h.lease.units === undefined) h.lease.units = 1;
  }

  async kinds(): Promise<DeclaredKind[]> {
    return [...this.kindsByName.values()].map(({ name, match, cap, cooldown, cost, plugin }) => ({ name, match, cap, cooldown, cost, plugin }));
  }

  async lease(caller: Caller, resource: Resource, mode: Mode, units?: number): Promise<LeaseResult> {
    const r = await this.ask(caller, [{ resource, mode, ...(units !== undefined ? { units } : {}) }]);
    if (r.status === 'granted') return { status: 'granted', lease: r.leases[0]! };
    const { resource: _named, ...refusal } = r;
    return refusal;
  }

  async ask(caller: Caller, written: readonly Need[]): Promise<AskResult> {
    await this.sync();
    if (!written.length) throw Error('an ask names at least one resource');
    const kinds: Kind[] = [];
    const asks: Need[] = [];
    for (const need of written) {
      const glob = this.kindsByName.get(need.resource.kind)?.match === 'glob';
      const ask = glob ? { ...need, resource: { ...need.resource, key: settle(need.resource.key) } } : need;
      asks.push(ask);
      const kind = this.kindsByName.get(ask.resource.kind);
      if (!kind) {
        if (this.plant === 'fixed-kinds') return { status: 'refused', reason: 'taken', holders: [], message: `${ask.resource.kind} is not one of the resources this table knows`, resource: ask.resource };
        throw Error(`no lease.kind@1 named ${ask.resource.kind} is declared`);
      }
      if (ask.units !== undefined) {
        if (kind.n === undefined) throw Error(`${kind.name} matches by ${kind.match}, not a pool: only a lease on a pool(n) kind takes units`);
        if (!Number.isInteger(ask.units) || ask.units < 1 || ask.units > U32) throw Error(`${String(ask.units)} units of ${kind.name}: name a whole number from 1 to ${U32}`);
      }
      kinds.push(kind);
    }
    // The planted wrong program of #3218's AC4: one kind at a time, each granted and appended, and given back on a refusal.
    if (this.plant === 'one-kind-at-a-time') return this.oneAtATime(caller, asks, kinds);
    // The planted wrong program of #3218's AC3: an ask past its pool's size waits for room that never comes.
    while (this.plant === 'queues-past-size' && asks.some((ask, i) => (ask.units ?? 1) > (kinds[i]!.n ?? Infinity))) await new Promise((r) => setTimeout(r, 250).unref());
    const owner = (this.plant === 'lease-grants-one-session-every-replica' || this.plant === 'replica-lease-grants-one-session-every-replica') && asks.some((ask) => ask.resource.kind === 'replica')
      ? [...this.held.values()].find((h) => h.lease.resource.kind === 'replica' && h.lease.holder !== caller.holder) : undefined;
    if (owner) return { status: 'refused', reason: 'taken', holders: [owner.lease], message: `${owner.lease.holder} holds every replica`, resource: asks[0]!.resource };
    const now = this.options.now();
    for (const [i, ask] of asks.entries()) {
      const key = waiterOf(caller, ask.resource);
      const had = this.waiters.get(key);
      const alive = had && now - had.seen <= WAITER_MS ? had : undefined;
      if (caller.waits !== undefined && (kinds[i]!.n === undefined || caller.asked === undefined)) this.waiters.set(key, { waits: Math.min(alive?.waits ?? Infinity, caller.waits), arrived: alive?.arrived ?? this.arrivals++, seen: now, units: ask.units ?? 1, key: ask.resource.key, mode: ask.mode });
    }
    const r = await this.grant(caller, asks, kinds);
    for (const ask of asks) if (r.status !== 'refused' || waiterOf(caller, ask.resource) !== waiterOf(caller, r.resource)) this.waiters.delete(waiterOf(caller, ask.resource));
    return r;
  }
  private before(caller: Caller, kind: Kind, resource: Resource): { units: number; key: string; mode: Mode }[] {
    const own = waiterOf(caller, resource);
    const place = this.waiters.get(own);
    const prefix = `${resource.host}\u0000${kind.name}\u0000`;
    const found: { units: number; key: string; mode: Mode }[] = [];
    for (const [key, w] of this.waiters) {
      if (!key.startsWith(prefix) || key === own) continue;
      if (this.options.now() - w.seen > WAITER_MS) this.waiters.delete(key);
      else if (!place || w.waits < place.waits || (w.waits === place.waits && w.arrived < place.arrived)) found.push(w);
    }
    return found;
  }

  /** Decides the needs on what the table holds, asks the free checks, decides again, and holds and appends them all. */
  private async grant(caller: Caller, asks: readonly Need[], kinds: Kind[]): Promise<AskResult> {
    let refused = this.decideAll(caller, asks, kinds);
    if (refused) return refused;
    // A key nobody here holds is asked of its kind's free check: one something outside DeepBuild holds is refused.
    // Other requests go on while it is open, so the decision is taken again, on the record read again, once every check answers.
    const checks = asks.flatMap((ask, i) => (kinds[i]!.free && !this.overlapping(kinds[i]!, ask.resource).length ? [i] : []));
    if (checks.length) {
      const answers = await Promise.all(checks.map((i) => kinds[i]!.free!(asks[i]!.resource.key).catch(() => false)));
      const taken = checks.find((_, j) => !answers[j]);
      if (taken !== undefined) {
        const { resource } = asks[taken]!;
        return { status: 'refused', reason: 'taken', holders: [], message: `${resource.kind} ${resource.key} on ${resource.host} is taken outside DeepBuild: its free check said so`, resource };
      }
      await this.sync();
      refused = this.decideAll(caller, asks, kinds);
      if (refused) return refused;
    }
    if (this.plant === 'await-before-append') await Promise.resolve();
    // Held before the appends' first await, so every later decision sees them all; appended in one commit of the record.
    const leases = asks.map((ask, i) => this.hold(caller, kinds[i]!, ask));
    for (const ask of asks) this.waiters.delete(waiterOf(caller, ask.resource));
    try {
      await Promise.all(leases.map((lease) => this.appendGrant(caller, lease)));
    } catch (error) {
      for (const lease of leases) this.held.delete(lease.id);
      throw error;
    }
    await this.sync();
    const lost = leases.filter((l) => !this.held.has(l.id));
    if (lost.length) {
      for (const lease of leases) { const h = this.held.get(lease.id); if (h) await this.end(h, []); }
      return this.decideAll(caller, asks, kinds) ?? { status: 'refused', reason: 'held', holders: [], message: `the record refused ${names(lost)}: another holder's lease came first`, resource: lost[0]!.resource };
    }
    return { status: 'granted', leases: leases.map((l) => structuredClone(l)) };
  }

  /** A lease for the ask, held here now; its event is the caller's to append. */
  private hold(caller: Caller, kind: Kind, ask: Need): Lease {
    const now = this.options.now();
    const { host, kind: name, key } = ask.resource;
    const lease: Lease = { id: `lease:${ulid(now)}`, resource: { host, kind: name, key }, holder: caller.holder, mode: ask.mode, expires: now + (this.options.lease_ms ?? DAY), ...(kind.n !== undefined ? { units: ask.units ?? 1 } : {}) };
    this.held.set(lease.id, { lease, ...(caller.run ? { run: caller.run } : {}), ...(caller.agent ? { agent: caller.agent } : {}), stale: false });
    return lease;
  }
  /**
   * The grant's event, its time the lease's own, which its ID holds, so a reader finds either from the other (#3219). A
   * grant from the hub's queue says when its holder asked, as lease.acquired@4; any other is @3, as #3218 reads it.
   */
  private appendGrant(caller: Caller, lease: Lease): Promise<void> {
    const id = lease.id.slice('lease:'.length);
    return this.append('lease.acquired', caller.asked === undefined ? 3 : 4, lease.id, {
      resource: lease.resource, holder: lease.holder, mode: lease.mode, expires: lease.expires, ...(lease.units !== undefined ? { units: lease.units } : {}),
      ...(caller.run ? { run: caller.run } : {}), ...(caller.agent ? { agent: caller.agent } : {}), ...(caller.asked !== undefined ? { asked: caller.asked } : {}),
    }, ulidTime(id), id);
  }
  private async oneAtATime(caller: Caller, asks: readonly Need[], kinds: Kind[]): Promise<AskResult> {
    const got: Lease[] = [];
    for (const [i, ask] of asks.entries()) {
      const r = await this.grant(caller, [ask], [kinds[i]!]);
      if (r.status !== 'granted') {
        for (const lease of got) await this.end(this.held.get(lease.id)!, []);
        return r;
      }
      got.push(...r.leases);
    }
    return { status: 'granted', leases: got };
  }

  /** The kind's leases on the host, with those an ask being decided takes before them. */
  private onHost(kind: Kind, host: string, everyHost = false, taking: readonly Lease[] = []): Lease[] {
    return [...this.held.values()].map((h) => h.lease).concat(taking).filter((l) => l.resource.kind === kind.name && (everyHost || l.resource.host === host));
  }
  /** Leases whose key could match the resource's. */
  private overlapping(kind: Kind, resource: Resource): Lease[] {
    const form = kind.n !== undefined && this.plant === 'pool-as-exact-key' ? 'exact' : kind.match;
    return this.onHost(kind, resource.host, this.plant === 'host-blind').filter((l) => (form === 'glob' || form === 'prefix'
      ? overlap(form, l.resource.key, resource.key)
      : form === 'exact' && l.resource.key === resource.key));
  }
  /** The first refusal among an ask's resources, each decided beside those before it, or undefined. Never awaits. */
  private decideAll(caller: Caller, asks: readonly Need[], kinds: Kind[]): (Refusal & { resource: Resource }) | undefined {
    const taking: Lease[] = [];
    for (const [i, ask] of asks.entries()) {
      const refused = this.decide(caller, kinds[i]!, ask, taking);
      if (refused) return { ...refused, resource: ask.resource };
      taking.push({ id: '', resource: ask.resource, holder: caller.holder, mode: ask.mode, expires: 0, ...(kinds[i]!.n !== undefined ? { units: ask.units ?? 1 } : {}) });
    }
    return undefined;
  }
  /** A refusal on what the table holds now and what the ask takes before this resource, or undefined. Never awaits. */
  private decide(caller: Caller, kind: Kind, ask: Need, taking: readonly Lease[]): Refusal | undefined {
    const { resource, mode } = ask;
    const now = this.options.now();
    const where = `${kind.name} on ${resource.host}`;
    if (kind.n !== undefined && this.plant !== 'pool-as-exact-key') {
      const units = ask.units ?? 1;
      const pool = this.onHost(kind, resource.host, this.plant === 'pool-across-hosts', taking);
      // An ask past the pool's size can never fit, so it never waits.
      if (units > kind.n) {
        return { status: 'BLOCKED', reason: 'size', holders: [], message: `the pool ${where} holds ${kind.n} units in all, so an ask for ${units} can never be granted` };
      }
      const used = this.plant === 'counts-holders' ? pool.length : sum(pool);
      if (this.plant !== 'pool-ignores-n' && used + (this.plant === 'counts-holders' ? 1 : units) > kind.n) {
        const free = Math.max(0, kind.n - used);
        return { status: 'refused', reason: 'pool', holders: pool, free, message: `the pool ${where} is full for ${units}: ${used} of ${kind.n} held, ${free} free, by ${names(pool)}` };
      }
      const ahead = this.plant === 'lease-grants-one-session-every-replica' || this.plant === 'replica-lease-grants-one-session-every-replica' ? 0 : this.before(caller, kind, resource).reduce((n, w) => n + w.units, 0);
      if (used + units + ahead > kind.n) {
        return { status: 'refused', reason: 'pool', holders: pool, free: kind.n - used, message: `the pool ${where} keeps its ${kind.n - used} free for ${ahead} asked before it, which wait their turn` };
      }
      const slow = pool.filter((l) => l.resource.key === SLOW_SLOT);
      if (kind.name === 'cpu.slot' && resource.key === SLOW_SLOT && sum(slow) + units > slowSlots(kind.n) && this.plant !== 'fills-every-slot') {
        return { status: 'refused', reason: 'pool', holders: slow, free: Math.max(0, kind.n - used), message: `the pool ${where} keeps its last slot for a held stop's fast-lane checks: slow work holds ${sum(slow)} of ${kind.n}, by ${names(slow)}` };
      }
    } else {
      const conflicts = (held: Mode): boolean => (this.plant === 'ignores-mode' ? true
        : this.plant === 'checks-held-mode-only' ? held === 'exclusive'
          : held === 'exclusive' || mode === 'exclusive');
      // A holder's own lease blocks it only from another run of its own, whose process may still use the key.
      const other = (l: Lease): boolean => {
        const run = this.held.get(l.id)?.run;
        return l.holder !== caller.holder || (caller.run !== undefined && run !== undefined && run !== caller.run);
      };
      const blocking = this.overlapping(kind, resource).filter((l) => other(l) && conflicts(l.mode));
      if (blocking.length) return { status: 'refused', reason: 'held', holders: blocking, message: `${where} ${resource.key} is held by ${names(blocking)}` };
      if (kind.match === 'exact' && this.before(caller, kind, resource).some((w) => w.key === resource.key && (w.mode === 'exclusive' || mode === 'exclusive'))) {
        return { status: 'refused', reason: 'held', holders: [], message: `${where} ${resource.key} is kept for an ask before this one that waits its turn for it` };
      }
    }
    const all = this.onHost(kind, resource.host, false, taking);
    if (this.plant !== 'ignores-cap' && all.length >= kind.cap) {
      return { status: 'BLOCKED', reason: 'cap', holders: all, message: `${where} is at its cap of ${kind.cap} leases held at once` };
    }
    const ended = this.endedAt.get(keyOf(resource));
    if (this.plant !== 'ignores-cooldown' && ended !== undefined && now < ended + kind.cooldown) {
      return {
        status: 'refused', reason: 'cooldown', holders: [],
        message: `${where} ${resource.key} is in its kind's cooldown of ${kind.cooldown / 60_000} min: its last lease ended at ${new Date(ended).toISOString()}, so it can be leased again at ${new Date(ended + kind.cooldown).toISOString()}`,
      };
    }
    return undefined;
  }

  async tick(): Promise<boolean> {
    await this.sync();
    const now = this.options.now();
    // One read of the process table per agent a tick: a leased command holds several leases under one agent.
    const starts = new Map<number, ReturnType<typeof startOf>>();
    for (const h of [...this.held.values()]) {
      if (!this.held.has(h.lease.id) || this.ending.has(h.lease.id)) continue;
      if (now > h.lease.expires && this.plant === 'releases-at-expiry') {
        await this.end(h, []);
        continue;
      }
      // Past its expiry a lease is only stale: marked once, still its holder's.
      if (now > h.lease.expires && !h.stale) {
        h.stale = true;
        await this.append('lease.stale', 1, h.lease.id, { resource: h.lease.resource, holder: h.lease.holder, mode: h.lease.mode, expires: h.lease.expires });
      }
      const end = await this.ended(h, starts);
      const { running, proof } = this.processes(h.run);
      if (end && !running.length && !(h.run && this.startingUntracked.has(h.run))) await this.end(h, [end, ...proof]);
      // A package's lease on a run ends once the supervisor proved each process of the run gone; the supervisor ends
      // its own run's leases itself, after its kind's cleanup check.
      else if (h.lease.holder.startsWith('ext:') && proof.length && !running.length) await this.end(h, proof);
    }
    return this.held.size > 0;
  }
  /** The event that says the lease's holder session has ended, recording its agent's end when it is proven gone. */
  private async ended(h: Held, starts: Map<number, ReturnType<typeof startOf>>): Promise<string | undefined> {
    const holder = h.lease.holder;
    // Only a session ends on its own; a lease another writer holds (the supervisor's, for a run) is released by it.
    if (!holder.startsWith('session:')) return undefined;
    if (this.ends.has(holder) || !h.agent) return this.ends.get(holder);
    let read = starts.get(h.agent.pid);
    if (!read) starts.set(h.agent.pid, (read = startOf(h.agent.pid)));
    const start = await read;
    // A table that can't be read ends no holder: the next tick reads it again.
    if (start === undefined) return this.ends.get(holder);
    const gone = this.plant === 'pid-only-liveness' ? start === null : start !== h.agent.start;
    if (!gone || this.ends.has(holder)) return this.ends.get(holder);
    const ts = this.options.now();
    const id = ulid(ts);
    this.ends.set(holder, id);
    await this.append('session.gone', 1, holder, { pid: h.agent.pid, start: h.agent.start }, ts, id);
    return id;
  }
  /** Past the newest runs, each with nothing running and no lease held leaves memory. */
  private forgetRuns(): void {
    if (this.procs.size <= KEPT) return;
    const holding = new Set([...this.held.values()].map((h) => h.run));
    for (const [run, procs] of this.procs) {
      if (this.procs.size <= KEPT) return;
      if (!holding.has(run) && [...procs.values()].every(Boolean)) this.procs.delete(run);
    }
  }
  /** The run's recorded processes still running, and the process.ended events that prove the others gone. */
  private processes(run: string | undefined): { running: number[]; proof: string[] } {
    const procs = [...(run ? this.procs.get(run) ?? [] : [])];
    return { running: procs.filter(([, ended]) => !ended).map(([pid]) => pid), proof: procs.flatMap(([, ended]) => (ended ? [ended] : [])) };
  }
  async release(lease: string, proof: string[]): Promise<number | undefined> {
    await this.sync();
    const h = this.held.get(lease);
    if (!h) return undefined;
    if (h.lease.holder.startsWith('session:')) {
      if (!h.run) throw Error(`${lease} is ${h.lease.holder}'s: a session's lease ends only once the table reads it ended`);
      if (this.startingUntracked.has(h.run)) throw Error(`${lease} is held open by ${h.run}, whose process is starting and is not yet tracked`);
      const { running } = this.processes(h.run);
      if (running.length) throw Error(`${lease} is held open by ${h.run}'s processes still running: ${running.join(', ')}`);
    }
    return this.end(h, proof);
  }
  private async end(h: Held, proof: string[]): Promise<number | undefined> {
    // Held until the record takes its release (#3862); `ending` keeps a tick and its holder's release from ending it twice.
    const { id } = h.lease;
    if (!this.held.has(id) || this.ending.has(id)) return undefined;
    const now = this.options.now();
    this.ending.add(id);
    try {
      await this.append('lease.released', 2, id, { resource: h.lease.resource, holder: h.lease.holder, mode: h.lease.mode, expires: h.lease.expires, proof }, now);
    } finally {
      this.ending.delete(id);
    }
    this.held.delete(id);
    this.endedAt.set(keyOf(h.lease.resource), now);
    return now;
  }

  async leases(): Promise<LeaseView[]> {
    await this.sync();
    const now = this.options.now();
    return [...this.held.values()].map((h) => {
      const lease = structuredClone(h.lease);
      if (!h.stale && now <= h.lease.expires) return { lease, state: 'held' as const };
      const { running } = this.processes(h.run);
      const parts = [
        `past its expiry at ${new Date(h.lease.expires).toISOString()}`,
        this.ends.has(h.lease.holder) ? `${h.lease.holder} has ended` : `${h.lease.holder} still runs`,
        ...running.map((pid) => `pid ${pid} of ${h.run} still runs`),
      ];
      return { lease, state: 'stale' as const, reading: `stale: ${parts.join('; ')}` };
    });
  }
}

/** Opens the table on the record, its state folded from the log; the core declares `cpu.slot`, `mem` and `path` before it resolves. */
export async function openLeases(options: LeasesOptions): Promise<LeaseTable> {
  const table = new Table(options);
  await table.sync();
  // Half the cores are the gate runner's machine slots; the cap is the cores themselves, which the pool keeps clear of.
  const cores = Math.max(1, options.cores ?? availableParallelism());
  await table.declare('core', { name: 'cpu.slot', match: `pool(${Math.max(1, Math.floor(cores / 2))})`, cap: cores, cooldown: 0, cost: 0 });
  // Memory in MB, less 4 GiB (drafted), read when the kind is declared; a run takes its expected peak (#3220).
  const mb = Math.floor((options.memory ?? totalmem()) / 2 ** 20) - MEM_KEPT_MB;
  await table.declare('core', { name: 'mem', match: `pool(${Math.min(999_999, Math.max(1, mb))})`, cap: 1000, cooldown: 0, cost: 0 });
  await table.declare('core', { name: 'path', match: 'glob', cap: 1000, cooldown: 0, cost: 0 });
  return table;
}
