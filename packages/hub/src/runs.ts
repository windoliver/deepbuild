// The supervisor's runs (#27, #29, #30): run.start and deep_run's runs, each started through the host with the hub's
// run token, under a `cpu.slot` lease, its output kept as scrubbed evidence; a claim's check through the command check
// kind, or the kind a package installed in its place; a run that needs its folder's stack brings it up first. A
// journal keeps each run until its finish is durable, so a start after a cut finishes or reruns it.
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute } from 'node:path';
import { availableMb, CLASS_MB, type Admission } from './admission.js';
import type { ChecksProvider, CommandRun } from './checks-port.js';
import { isRecord as isObj, sha256Hex, type JsonValue } from '@deepbuild/contracts';
import { scrubText, type Evidence, type EvidenceStore, type PutResult } from '@deepbuild/evidence';
import type { CheckResult } from '@deepbuild/conformance';
import type { ExtensionHost } from '@deepbuild/extension-host';
import { admit, type MemoryWait } from '@deepbuild/gate';
import type { LeaseTable } from '@deepbuild/leases';
import { after, type Grant, type Host, type Started, type Supervisor, type Used } from '@deepbuild/supervisor';
import type { Up } from './environment-port.js';
import type { TimingReport } from '@deepbuild/verdicts';
import { isRoot, type Declared, type Hosts } from './hosts.js';
import { words } from './claude-settings.js';
import { inCheckout, isUnder, letters, sql } from './hub-shared.js';
import type { RunKey } from './gate-runner.js';
import { FINDINGS, findingOf, type KeyFacts } from './shared-runs.js';
import type { StackWant, Stacks } from './stacks.js';
import { HELD_OUT, type Variant, type Variants } from './variants.js';
import { COLLECTOR, collects } from './settle.js';
import { keepAside, writeSynced } from './vfs.js';
import { refusal, Refused, ulid, type Plant } from './wire.js';

type Obj = Record<string, unknown>;
/** A run the supervisor started, as the journal keeps it until its finish is durable; `environment`: it needs its folder's stack running. */
interface Run { run: string; check: string; claim: string; commit: string; argv: string[]; env: Record<string, string>; cwd: string; grant: Grant; environment?: boolean; /** A claim's check that needs the app: it runs on the worktree's warm stack (#580). */ stack?: StackWant; lane?: 'fast' | 'slow'; expected_ms?: number | null; deadline?: number;
  /** A claim's check (#30): the command line the command check kind runs in `cwd`, hermetically through host@1; `argv` is what it would be as a shell line. */
  command?: string;
  /** A check your repo's spec runs outside the sandbox (#33). */
  outside?: boolean;
  /** Named command stand-ins in base runs (#874). */
  stand_ins?: string[];
  /** What its key is made of (#1018): a gate run's, kept with its finish so any claim with an equal key reads it. */
  key?: RunKey;
  /** Recovered runs with withheld environment values cannot run again unchanged (#996). */
  withheld?: string[];
  /** A claim's check of a kind other than command (#1537): check@1's spec, run through the kinds the hub holds. */
  spec?: Obj;
  definition?: string;
  /** It outlives the hub (#70): a hub's stop leaves it running, and the next hub adopts it rather than running it again. */
  keep?: boolean;
  /** A host your SSH config names, where it runs as the user service named by its run token (#1942), which the journal keeps so a later hub follows it again. */
  host?: string; token?: string;
  /** The held-out variant whose files lie in its checkout while it runs (#3229). */
  variant?: Variant;
  /** The changes a run on a host declares it makes, each with its undo as you, recorded once it ends (#1946). */
  changes?: Declared[];
  /** What it is admitted on (#3220): its expected peak memory, taken as units of the host's `mem` pool. */
  memory?: Admission }
/**
 * A held-out variant's run (#3229): which variant, its files' plain bytes, held in memory until the run starts, and the
 * build its checkout needs once they lie there.
 */
export interface HeldOutRun { variant: Variant; files: Record<string, Uint8Array>; build?: () => Promise<void> }
/**
 * How long a claim's check runs when its definition names no deadline: a day, so a run no tool ends is still stopped and
 * recorded overran. Spec-draft sets a check's own deadline from the time it took when drafted (#30); until it does, this stands.
 */
const CHECK_DEADLINE_MS = 24 * 3_600_000;
/** What a run gets when run.start names no grant: your files and programs, as you, in the sandbox all the same (Access: run-as-you). */
export const RUN_AS_YOU: Grant = { run_as_you: true };
const GRANT_LISTS = ['read', 'write', 'hosts', 'sockets'] as const;
/** How long a run stopped at its deadline gets to end on SIGTERM before SIGKILL. */
const RUN_KILL_GRACE_MS = 10_000;

interface RunsOptions {
  command: ChecksProvider['command'];
  /** The journal file: each run started and not yet durably finished. */
  journalFile: string;
  point(): void;
  /** The folder the base-commit service keeps its checkouts in; a run there isn't rerun after a cut. */
  checkouts: string;
  now: () => number;
  plant: Plant | undefined;
  held: string[];
  raw(query: string, params?: readonly (string | number | bigint | null)[]): Promise<unknown[]>;
  sync(): Promise<void>;
  appendAsCore(input: { v: number; id: string; kind: string; ts: number; subject?: string; data: Obj }): Promise<void>;
  appendCore(kind: string, data: Obj, extra?: { subject?: string; v?: number }): Promise<void>;
  stored(put: PutResult, what: string): Promise<Evidence>;
  invalid(claim: string, commit: string, reason: string, outcome?: 'INVALID' | 'INCONCLUSIVE'): Promise<void>;
  /** The gate runner keeps a claim's check run's closed record for its verdict. */
  recorded(run: string, record: CommandRun): CommandRun;
  /** A lease holder as a waiting run's line names it (#3220). */
  who(holder: string): string;
  /** The gate runner keys a run once it has ended (#1018): what run.finished keeps of its key. */
  keyed(key: RunKey, run: string, record: CommandRun, used?: Used): Promise<KeyFacts>;
  stopping: () => boolean;
  stacks: Stacks;
  /** Told when a held-out variant's files lie in a checkout, and when they are gone from it (#3229). */
  variants: () => Pick<Variants, 'lies' | 'gone'>;
  store: () => EvidenceStore;
  host: () => Host;
  supervisor: () => Supervisor;
  leases: () => LeaseTable;
  extensions: () => ExtensionHost | undefined;
  /** One run of a held kind's check (#1537): its result as check.kind@1's, for the run's claim, ended by `stop`; a document check's issues as its stdout (#1723); a stated speed's timing report (#1863). */
  kind(run: Run, checkout: string, deadline: number, stop: AbortSignal): Promise<CheckResult & { stdout?: string; speed?: TimingReport }>;
  hosts: () => Hosts;
}

/**
 * What the record keeps of a run's spec in its run.started@3 (#996): each text as the evidence store would scrub it and
 * within the read cap, each list within its bound. What that changed is named in `withheld` ($NAME for a variable), and
 * a run rebuilt from the record with any of it withheld can't run again as it was.
 */
function recordable(run: Run, held: string[]): { spec: Obj; withheld: string[] } {
  const CAP = 8192;
  const MANY = 65536;
  const withheld: string[] = [];
  const clean = (v: string): string => scrubText(v, { env: run.env, held }).slice(0, CAP);
  const list = (name: string, values: string[], max: number, empty = true): string[] => {
    const kept = values.slice(0, max).map(clean).filter((v) => empty || v);
    if (kept.length !== values.length || kept.some((v, i) => v !== values[i])) withheld.push(name);
    return kept;
  };
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(run.env)) {
    if (/^[^=]+$/.test(k) && k.length <= CAP && clean(v) === v) env[k] = v;
    else withheld.push(`${k.slice(0, CAP - 1)}`);
  }
  const argv = list('argv', run.argv, MANY);
  const cwd = clean(run.cwd);
  if (cwd !== run.cwd) withheld.push('cwd');
  const grant = Object.fromEntries(Object.entries(run.grant).map(([k, v]) => [k, Array.isArray(v) ? list(`grant.${k}`, v, MANY) : v]));
  const command = run.command === undefined ? undefined : clean(run.command);
  if (run.command !== undefined && command !== run.command) withheld.push('command');
  const stand_ins = run.stand_ins && list('stand_ins', run.stand_ins, 1024, false);
  const deadline = run.deadline !== undefined && Number.isFinite(run.deadline) && run.deadline >= 0 ? run.deadline : null;
  if (run.deadline !== undefined && deadline === null) withheld.push('deadline');
  // A check of another kind (#1537) and one your spec runs outside the sandbox (#33) aren't kept: rebuilt from the
  // record, either would run as a plain command inside it.
  if (run.spec) withheld.push('spec');
  if (run.outside) withheld.push('outside');
  return {
    spec: {
      argv: argv.length ? argv : ['-'], cwd: cwd || '/', env, grant: grant as JsonValue, deadline_ms: deadline,
      ...(command ? { command } : {}), ...(stand_ins ? { stand_ins } : {}),
    },
    withheld: [...new Set(withheld)].slice(0, MANY),
  };
}


/** What the gate reads of a check's run on a host (#999): passed on a clean exit, failed on any other, missing when it never started there. */
function hostRecord(run: Run, end: { code: number | null; failed?: string | undefined }, cut: 'stopped' | 'overran' | undefined): CommandRun {
  const empty = sha256Hex(new Uint8Array());
  const outcome = cut ?? (end.code === 0 ? 'passed' : end.code === null ? 'missing' : 'failed');
  const message = outcome === 'missing' ? end.failed ?? `it never started on ${run.host!}` : `the command exited ${String(end.code)} on ${run.host!}`;
  return {
    run: run.run, outcome, testsRun: outcome === 'passed' ? 1 : 0, tested: false, failures: outcome === 'failed' || outcome === 'missing' ? [{ test: '(run)', file: run.check, line: 1, stack: null, assertion: false, message }] : [],
    evidence: [], read: [], mask: null, exit: end.code === null ? null : { code: end.code, signal: null, cause: 'exit' }, output: { stdout: '', stderr: '', sha256: { stdout: empty, stderr: empty } },
    env: [], attempts: [], retries: null, seeded: [], contract: null, timing: null, clock: 0,
  } as CommandRun;
}

export class Runs {
  /** The journal read at start, updated and durably written as a whole. */
  private journal: Record<string, Run> = {};
  /** Each run in flight, by its handle: what it is, its end, and how to stop it. */
  private readonly live = new Map<string, { run: Run; done: Promise<void>; stop(): void }>();
  /** The held-out variants' runs still to finish (#1018), whose findings their finish withholds, keyed or not. */
  private readonly heldOut = new Map<string, HeldOutRun>();
  /** The memory reserved and used on this host by the runs that ended with a reading since the hub started, in MB (#3220). */
  private readonly memory = { reserved: 0, used: 0, runs: 0 };
  /** Each run on a host's stdout as it came, for `deep run follow` (#1942), kept a minute past its end; and who waits for more. */
  private readonly tails = new Map<string, { chunks: Buffer[]; size: number; ended: boolean; wake: (() => void)[] }>();
  constructor(private readonly o: RunsOptions) {}

  /** How many runs are in flight. */
  get size(): number { return this.live.size; }
  get working(): number { return [...this.live.values()].filter((r) => !r.run.keep).length; }
  /** Resolves once the run has finished and its finish is recorded; at once for a run not in flight. */
  async ended(run: string): Promise<void> { await this.live.get(run)?.done.catch(() => undefined); }
  /** Asks every run in flight to stop. */
  stopAll(): void {
    // A run on a host outlives the hub as a kept one does: a later hub follows it again by its token.
    for (const { run, stop } of this.live.values()) if (!run.keep && !run.host) stop();
  }
  /** Waits up to five seconds for every run in flight but the kept ones to record its finish. */
  async settled(): Promise<void> {
    await Promise.race([Promise.allSettled([...this.live.values()].filter((r) => !r.run.keep && !r.run.host).map((r) => r.done)), new Promise((done) => setTimeout(done, 5000))]);
  }

  /**
   * The journal as this start finds it (#996). One it can't read is kept aside under a name with its time, never read
   * as empty: its runs in flight are rebuilt from their run.started, and one reading names the file.
   */
  async open(): Promise<void> {
    if (!collects()) {
      const now = this.o.now();
      await this.o.appendCore('reading.recorded', { reading: `reading:${ulid(now)}`, value: 0, unit: 'collections', as_of: now, source: `the hub's start-up garbage was not shed: its process was launched without ${COLLECTOR}, so no thread has a collector`, n: 1, outside: false })
        .catch((error: unknown) => process.stderr.write(`deep hub: the reading of its unshed start-up garbage wasn't recorded: ${error instanceof Error ? error.message : String(error)}\n`));
    }
    let bytes: Buffer;
    try {
      bytes = readFileSync(this.o.journalFile);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    try {
      const runs = JSON.parse(bytes.toString('utf8')) as unknown;
      if (isObj(runs)) {
        this.journal = runs as Record<string, Run>;
        return;
      }
    } catch {
      // Damaged: kept aside below.
    }
    const aside = keepAside(this.o.journalFile, bytes, this.o.now());
    // The core's run.started@3 carries what a run runs; an earlier one can't be run again from the record, and no
    // other writer's start or finish counts. A root plan's run (#1945) is never the hub's to run.
    const rows = (await this.o.raw(`SELECT s.data FROM events s WHERE s.kind = 'run.started' AND s.writer = 'core' AND s.v >= 3 AND json_extract(s.data, '$.ask') IS NULL AND NOT EXISTS
      (SELECT 1 FROM events f WHERE f.kind = 'run.finished' AND f.writer = 'core' AND json_extract(f.data, '$.run') = json_extract(s.data, '$.run')) ORDER BY s.log_pos`)) as { data: string }[];
    // The reading first, then the journal written again: a cut in between finds it damaged and rebuilds it again.
    const now = this.o.now();
    await this.o.appendCore('reading.recorded', {
      reading: `reading:${ulid(now)}`, value: rows.length, unit: 'runs rebuilt from the record', as_of: now,
      source: `${basename(this.o.journalFile)} couldn't be read, so it was kept aside as ${basename(aside)}`, n: 1, outside: false,
    });
    this.writeJournal((runs) => {
      for (const row of rows) {
        const d = JSON.parse(row.data) as Obj;
        const needs = (isObj(d.needs) ? d.needs : {}) as Obj;
        runs[String(d.run)] = {
          run: String(d.run), check: String(d.check), claim: String(d.claim), commit: String(d.commit), argv: d.argv as string[], env: d.env as Record<string, string>,
          cwd: String(d.cwd), grant: d.grant as Grant, lane: d.lane === 'fast' ? 'fast' : 'slow', expected_ms: typeof needs.expected_ms === 'number' ? needs.expected_ms : null,
          ...(typeof d.deadline_ms === 'number' ? { deadline: d.deadline_ms } : {}), ...(d.environment === true ? { environment: true } : {}),
          ...(typeof d.command === 'string' ? { command: d.command } : {}), ...(Array.isArray(d.stand_ins) ? { stand_ins: d.stand_ins as string[] } : {}),
          ...(Array.isArray(d.withheld) && d.withheld.length ? { withheld: d.withheld as string[] } : {}),
        };
      }
    });
  }
  /** Changes the journal and writes it whole: a temp file, synced, renamed and its folder synced, one numbered point. */
  private writeJournal(update: (runs: Record<string, Run>) => void): void {
    update(this.journal);
    writeSynced(this.o.journalFile, Buffer.from(JSON.stringify(this.journal)));
    this.o.point();
  }

  /** run.start, and deep_run's runs with the deadline their spec gives, in ms; a gate run's with its key, and its held-out variant's files (#1018); a claim's check that needs the app with its stack (#580). */
  async start(params: Obj, deadline?: number, id?: string, key?: RunKey, heldOut?: HeldOutRun, stack?: StackWant, memory?: Admission, definition?: string, wanted?: () => Promise<boolean>): Promise<Obj> {
    const { check, claim, commit, argv, env = {}, host, cwd = host === undefined ? process.cwd() : '', grant = RUN_AS_YOU, environment = false, lane, expected_ms, deadline_ms, command, stand_ins, spec, outside, keep = false, changes } = params;
    const limit = deadline ?? (typeof deadline_ms === 'number' ? deadline_ms : undefined);
    if (typeof check !== 'string' || !check) throw new Refused(refusal('required', '/params/check', 'Name the check the run is for.', check));
    if (typeof claim !== 'string' || !/^claim:[0-9A-Za-z]+$/.test(claim)) throw new Refused(refusal('pattern', '/params/claim', 'Name the claim as claim:<id>.', claim));
    if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) throw new Refused(refusal('pattern', '/params/commit', 'Name the commit by its 40-character SHA.', commit));
    if (!Array.isArray(argv) || !argv.length || argv.some((a) => typeof a !== 'string')) throw new Refused(refusal('type', '/params/argv', 'Give the run its program and arguments as strings.', argv));
    if (!isObj(env) || Object.values(env).some((v) => typeof v !== 'string')) throw new Refused(refusal('type', '/params/env', 'Give env as names to string values.', env));
    if (typeof cwd !== 'string' || (!isAbsolute(cwd) && !(host !== undefined && cwd === ''))) throw new Refused(refusal('type', '/params/cwd', 'Give the run its folder as an absolute path.', cwd));
    if (!isObj(grant) || Object.keys(grant).some((k) => k !== 'run_as_you' && !(GRANT_LISTS as readonly string[]).includes(k))) {
      throw new Refused(refusal('type', '/params/grant', 'Give the grant as read, write, hosts and sockets lists, or run_as_you.', grant));
    }
    for (const k of GRANT_LISTS) {
      const list = grant[k];
      if (list !== undefined && (!Array.isArray(list) || list.some((v) => typeof v !== 'string' || (k !== 'hosts' && !isAbsolute(v))))) {
        throw new Refused(refusal('type', `/params/grant/${k}`, k === 'hosts' ? 'List hosts as host:port strings.' : 'List absolute paths.', list));
      }
    }
    if (grant.run_as_you !== undefined && typeof grant.run_as_you !== 'boolean') throw new Refused(refusal('type', '/params/grant/run_as_you', 'Give run_as_you as true or false.', grant.run_as_you));
    if (typeof keep !== 'boolean') throw new Refused(refusal('type', '/params/keep', 'Give keep as true when the run should outlive the hub.', keep));
    if (typeof environment !== 'boolean') throw new Refused(refusal('type', '/params/environment', 'Give environment as true when the run needs its folder\'s stack running.', environment));
    // A run on a host (#1942): one your SSH config names, never as root, once you let runs change things as you there.
    if (host !== undefined) {
      this.o.hosts().named(host);
      if (isRoot(argv as string[])) throw new Refused(refusal('denied', '/params/argv', `Root on ${String(host)} is never a run's: it comes only as a root plan you approve.`, argv));
      await this.o.hosts().granted(host as string);
    }
    const declared = changes === undefined || changes === null ? undefined : changes;
    if (declared !== undefined && (host === undefined || !Array.isArray(declared) || declared.some((c) => !isObj(c) || typeof c.does !== 'string' || !c.does || !Array.isArray(c.changes) || c.changes.some((t) => typeof t !== 'string' || !t) || (c.undo !== null && (typeof c.undo !== 'string' || !c.undo))))) {
      throw new Refused(refusal('type', '/params/changes', 'Give changes only with host: a list of {does, changes, undo}, each what the run does, what it touches (files by absolute path) and its undo as you there, or null when it has none.', changes));
    }
    const handle = id ?? `run:${ulid(this.o.now())}`;
    if (heldOut) this.heldOut.set(handle, heldOut);
    const run = await this.launch({
      run: handle, check, claim, commit, argv: argv as string[], env: env as Record<string, string>, cwd, grant: grant as Grant, ...(environment || stack ? { environment: true } : {}), ...(stack ? { stack } : {}),
      ...(keep ? { keep } : {}), ...(host !== undefined ? { host: host as string } : {}), ...(declared?.length ? { changes: declared as Declared[] } : {}),
      ...(lane === 'fast' || lane === 'slow' ? { lane } : {}), ...(typeof expected_ms === 'number' ? { expected_ms } : {}),
      ...(limit ? { deadline: limit } : {}), ...(typeof command === 'string' ? { command } : {}),
      ...(Array.isArray(stand_ins) && stand_ins.every((n) => typeof n === 'string') ? { stand_ins: stand_ins as string[] } : {}),
      ...(key ? { key } : {}), ...(heldOut ? { variant: heldOut.variant } : {}), ...(isObj(spec) && typeof command === 'string' ? { spec } : {}), ...(outside === true ? { outside: true } : {}),
      ...(memory ? { memory } : {}), ...(definition ? { definition } : {}),
    }, false, wanted).catch((error: unknown) => { this.heldOut.delete(handle); throw error; });
    return { run };
  }

  /**
   * A held-out variant's files (#1018), over the snapshot's in its own checkout, from the moment its run starts. Each
   * one's folder is resolved through any link the snapshot holds and must still lie in the checkout, and a link in the
   * file's place is removed, never written through.
   */
  private lay(run: Run, held: HeldOutRun): void {
    this.o.variants().lies(run.run, held.variant, run.cwd);
    for (const [path, bytes] of Object.entries(held.files)) {
      const file = inCheckout(run.cwd, path, "a held-out variant's file");
      mkdirSync(dirname(file), { recursive: true });
      rmSync(file, { force: true });
      writeFileSync(file, bytes, { flag: 'wx' });
    }
  }
  /** They go as the run ends, before its finish is recorded (#3229); a path the run led out of the checkout isn't followed. */
  private lift(run: Run, held: HeldOutRun): void {
    if (this.o.plant === 'leaves-unsealed-variant') return;
    for (const path of Object.keys(held.files)) {
      try { rmSync(inCheckout(run.cwd, path, "a held-out variant's file"), { recursive: true, force: true }); } catch { /* it lies outside the checkout, or the checkout is gone */ }
    }
    this.o.variants().gone(run.run);
  }
  /** The held-out variants whose runs the last hub left in flight, each with the checkout it lay in (#3229). */
  leftVariants(): { run: string; variant: Variant; dir: string }[] {
    return Object.values(this.journal).flatMap((r) => (r.variant ? [{ run: r.run, variant: r.variant, dir: r.cwd }] : []));
  }

  /** The session a claim was made in, as a lease holder; the core's own for a claim the record doesn't hold. */
  private async claimSession(claim: string): Promise<string> {
    const [row] = (await this.o.raw(`SELECT session_id FROM events WHERE kind = 'claim.made' AND id = ? LIMIT 1`, [claim.slice(6)])) as { session_id: string | null }[];
    return row?.session_id ? `session:${letters(row.session_id)}` : 'core';
  }
  /**
   * Starts a run through the host, sandboxed, with the hub's run token injected; its output becomes scrubbed evidence.
   * `adopt`: a run on a host a hub before this one started, followed again by its token, never started again.
   */
  private async launch(run: Run, adopt = false, wanted?: () => Promise<boolean>): Promise<string> {
    if (run.host) run.token ??= randomBytes(24).toString('base64url');
    if (!adopt) this.writeJournal((runs) => { runs[run.run] = run; });
    // Every check run takes a `cpu.slot` from the kernel's lease table first, held for the claim's session (#29):
    // at most half the cores run checks, and the slot shows in the lease table under that session. A fast-lane run
    // may take the slot the pool keeps for a held stop's quick checks (#907). A run on a host takes none of this machine's.
    const holder = await this.claimSession(run.claim);
    // Its expected peak as units of `mem` in the same ask (#3220): what the gate admitted it on, or a check's class's
    // constant; and only while the kernel reads that much available. The planted wrong programs read no number, or the pool alone.
    const memory = this.o.plant === 'admits-on-nothing' ? undefined : run.memory ?? { mb: CLASS_MB.check, on: 'class' as const };
    const leases = run.host ? [] : await admit(this.o.leases(), holder, run.run, run.lane === 'fast' ? 'fast' : 'slow', memory && {
      mb: memory.mb, ...(this.o.plant === 'admits-on-pool-only' ? {} : { available: availableMb }), waiting: (why) => this.waiting(run, memory.mb, why),
    });
    const held = this.heldOut.get(run.run);
    // A start that fails never ran: it leaves neither its slot, its variant's files nor the journal, and the failure is what's thrown.
    const neverRan = async (error: unknown): Promise<never> => {
      if (held) this.lift(run, held);
      for (const lease of leases) await this.o.leases().release(lease.id, []).catch(() => undefined);
      try { this.writeJournal((runs) => { delete runs[run.run]; }); } catch { /* the restart's recovery finds no start for it */ }
      throw error;
    };
    if (held) await (async () => { this.lay(run, held); await held.build?.(); })().catch(neverRan);
    if (wanted && !(await wanted().catch(() => true))) await neverRan(Error('a newer snapshot of its task came while it waited for its slot'));
    // Where it runs and what it needs (#29), so a later placement can pick any host from the same record.
    const ts = this.o.now();
    const { spec, withheld } = recordable(run, this.o.held);
    if (!adopt) await this.o.appendAsCore({
      v: 3, id: ulid(ts), kind: 'run.started', ts, subject: run.run,
      data: {
        run: run.run, check: run.check, claim: run.claim, commit: run.commit, host: run.host ?? 'local', needs: { cores: 1, memory_mb: memory && !run.host ? memory.mb : 0, stack_slot: run.environment ? 1 : 0, gpus: 0, expected_ms: run.expected_ms ?? null }, lane: run.lane ?? 'slow',
        // What it runs (#996): a journal that can't be read is rebuilt from it.
        ...spec, withheld, ...(run.environment ? { environment: true } : {}),
      },
    }).catch(neverRan);
    const token = run.token ?? randomBytes(24).toString('base64url');
    const env = { ...run.env, DEEP_RUN_TOKEN: token };
    const values = this.o.plant === 'no-run-values' ? undefined : { env, held: [token, ...this.o.held] };
    const writer = this.o.store().connect({ role: 'deepbuild', via: 'job' });
    const label = { source: run.run, redaction: 'complete' as const, license: { name: 'local', allows: [] }, ...(values ? { run: values } : {}) };
    // What a held-out variant's run prints can hold the variant, so its output is sealed as its files are (#3229).
    const sinks = ['run.stdout', 'run.stderr'].map((kind) => writer.text({ kind: held ? HELD_OUT : kind, ...label, ...(held ? { sealed: true as const } : {}) }));
    let writes = Promise.resolve();
    const tail = run.host ? { chunks: [] as Buffer[], size: 0, ended: false, wake: [] as (() => void)[] } : undefined;
    if (tail) this.tails.set(run.run, tail);
    const output = {
      stdout: (chunk: Buffer) => {
        writes = writes.then(() => sinks[0]!.write(chunk));
        if (!tail) return;
        tail.chunks.push(chunk);
        tail.size += chunk.length;
        for (const wake of tail.wake.splice(0)) wake();
      },
      stderr: (chunk: Buffer) => { writes = writes.then(() => sinks[1]!.write(chunk)); },
    };
    let stop: () => void;
    let ended: Promise<{ code: number | null; failed?: string; missing?: string; record?: CommandRun }>;
    let readout: string[] | undefined;
    if (run.host) {
      // On a host your SSH config names (#1942): a user service there named by its token, followed to its end.
      const remote = this.o.hosts().run({ host: run.host, run: run.run, token, argv: run.argv, ...(run.changes ? { changes: run.changes } : {}), ...(run.cwd ? { cwd: run.cwd } : {}), env: run.env, output, ...(adopt ? { adopt } : {}) });
      ended = remote.ended;
      stop = remote.stop;
    } else if (run.command !== undefined) {
      // A claim's check runs through the command check kind (#30): hermetic, through host@1, with its deadline and the
      // hub going down stopping it; its output, counts, failures, attempts and stand-ins come back as one closed record.
      // A kind a loaded package installed in place of the shipped one (`replaces`, #349) runs it instead, through the
      // extension host, which hands it host@1: its result is check.kind@1's, with no exit, output, attempts or stand-ins.
      const spec = { kind: 'command', runner: run.command, inputs: [run.check], depth: 'unit', oracle: 'code' as const, contract: null };
      const deadline = run.deadline ?? CHECK_DEADLINE_MS;
      const controller = new AbortController();
      stop = () => controller.abort();
      const empty = { stdout: '', stderr: '', sha256: { stdout: sha256Hex(new Uint8Array()), stderr: sha256Hex(new Uint8Array()) } };
      const replaced = async (): Promise<boolean> => (await this.o.extensions()?.checks().catch(() => []) ?? []).some((c) => c.kind === 'command');
      // A check of another kind runs through the table of kinds the hub holds (#1537), within its deadline: its result
      // is check.kind@1's, with no exit, output, attempts or stand-ins, as a replacing package's is.
      if (run.spec) {
        ended = this.o.kind(run, run.cwd, deadline, controller.signal)
          .then(({ stdout = '', readout: lines, ...result }) => { readout = lines; return { code: null, record: { run: run.run, ...result, exit: null, output: { ...empty, stdout }, env: [], attempts: [], retries: null, seeded: [], contract: null, timing: null, clock: 0, score: null } as CommandRun }; })
          .catch((error: Error) => ({ code: null, failed: error.message }));
      } else ended = replaced().then(async (byPackage): Promise<{ code: number | null; record: CommandRun } | { code: null; missing: string }> => {
        if (!byPackage) {
          // #669's planted runner judges the run by its exit code alone, whatever masks it.
          // #33's planted gate reads every command check's result from its exit status alone.
          const exitOnly = this.o.plant === 'runner-passes-masked-exit' || this.o.plant === 'verdict-from-exit-status' ? { plant: 'exit-code-only' as const } : {};
          // A check that needs the app runs on its stack, started from its checkout once the run may start (#580). What
          // it served is read while it lasts, so a run on another tree, or on an environment that broke its rules, is uncounted.
          const serving = run.stack ? await this.o.stacks.serve({ ...run.stack, run: run.run, claim: run.claim, check: run.check, folder: run.cwd, expected_ms: run.expected_ms ?? null }) : undefined;
          // A stack that never came up is a missing run the gate reads, naming why, so the check is BLOCKED (#33), never left
          // with no run; one the hub's stop cut short is stopped.
          if (serving && 'cause' in serving) {
            const failures = [{ test: '(stack)', file: '.', line: 1, stack: null, assertion: false, message: `its stack never came up: ${serving.cause}` }];
            return { code: null, record: { run: run.run, outcome: this.o.stopping() ? 'stopped' : 'missing', testsRun: 0, failures, evidence: [], read: [], mask: null, exit: null, output: empty, env: [], attempts: [], retries: null, seeded: [], contract: null, timing: null, clock: 0, score: null } as CommandRun };
          }
          const hosts = [...(run.grant.hosts ?? []), ...(serving?.hosts ?? [])];
          let record: CommandRun;
          try {
            record = await this.o.command({ host: this.o.host(), run: run.run, spec, checkout: run.cwd, deadline, env: { ...env, ...serving?.env }, ...(hosts.length ? { hosts } : {}), ...(run.stand_ins ? { standIns: run.stand_ins } : {}), stop: controller.signal, ...exitOnly, ...(run.outside ? { outside: true } : {}), ...(run.memory?.declared ? { memory_mb: run.memory.declared } : {}) });
          } catch (error) {
            await this.o.stacks.finish(run.run);
            throw error;
          }
          const { uncounted } = await this.o.stacks.finish(run.run);
          // Its retry had no kept product, so a stack that served another tree again leaves the run missing.
          if (uncounted && !this.o.stopping()) record = run.stack?.fresh ? { ...record, outcome: 'missing', mask: `its stack served another tree again: ${uncounted}` } : { ...record, outcome: 'uncounted', mask: uncounted };
          if (record.outcome === 'missing' && record.mask !== null && run.stack?.fresh) {
            const named = { test: '(stack)', file: '.', line: 1, stack: null, assertion: false, message: record.mask };
            record = { ...record, failures: [named, ...record.failures] };
          }
          return { code: record.exit?.code ?? null, record };
        }
        const result = await this.o.extensions()!.runCheck('command', spec, { checkout: run.cwd, deadline });
        return { code: null, record: { run: run.run, ...result, exit: null, output: empty, env: [], attempts: [], retries: null, seeded: [], contract: null, timing: null, clock: 0 } };
      }).catch((error: Error) => ({ code: null, failed: error.message }));
    } else if (this.o.plant === 'run-spawns-itself') {
      // The planted wrong program: the hub spawns the run itself, past the host and its sandbox.
      const child = spawn(run.argv[0]!, run.argv.slice(1), { cwd: run.cwd, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout!.on('data', output.stdout);
      child.stderr!.on('data', output.stderr);
      ended = new Promise((done) => {
        child.on('error', (error) => done({ code: null, failed: error.message }));
        child.on('close', (code) => done({ code }));
      });
      stop = () => { try { process.kill(-child.pid!, 'SIGTERM'); } catch { /* gone */ } };
    } else {
      // A run that needs the app has its stack brought up from its own folder first, its check's checkout; a stack
      // that isn't ready makes the run missing, and its own process never starts.
      const forRun = run.environment ? this.o.stacks.forRun(run.cwd, values?.held) : undefined;
      const stackRun = forRun?.run;
      const stack: Promise<Up | undefined> = forRun ? forRun.up : Promise.resolve(undefined);
      const started = stack.then<Started | { run: string; status: 'missing'; cause: string }>(async (up) => {
        if (up?.status === 'BLOCKED') return { run: run.run, status: 'missing', cause: up.cause };
        if (up) {
          // Its database's clone is recorded (#332).
          await this.o.stacks.cloned(run.run, up.stack);
        }
        const ports = Object.entries(up?.stack.ports ?? {});
        const hosts = ports.map(([, port]) => `127.0.0.1:${port}`);
        return this.o.host().start({
          run: run.run, argv: run.argv, cwd: run.cwd, env: { ...env, ...Object.fromEntries(ports.map(([name, port]) => [name, String(port)])) },
          grant: hosts.length ? { ...run.grant, hosts: [...(run.grant.hosts ?? []), ...hosts] } : run.grant, output, ...(run.keep ? { keep: true } : { awake: true }),
        });
      });
      ended = started.then(async (s) => {
        if (s.status === 'missing') return { code: null, missing: s.cause };
        if (s.status === 'BLOCKED') return { code: null, failed: `BLOCKED: no ${s.kind} free` };
        const exit = await this.o.host().wait(run.run);
        return { code: exit.code };
      }, (error: Error) => ({ code: null, failed: error.message }));
      // The stack goes down once the run has ended, its leases released by its cleanup.
      if (stackRun) ended = ended.then(async (end) => { await this.o.stacks.takeDown(stackRun).catch(() => undefined); return end; });
      stop = () => {
        void started.then(() => this.o.host().signal(run.run, 'SIGTERM')).catch(() => undefined);
        // A run still held on a resource never starts: given up on, its start resolves BLOCKED.
        void this.o.supervisor().status(run.run).then((s) => (s.state === 'held' ? this.o.supervisor().cleanup(run.run) : undefined)).catch(() => undefined);
      };
    }
    // A run still going at its spec's deadline is stopped and ends overran (#27), never passed or failed; the command
    // check kind holds its own runs to theirs.
    let overran = false;
    const disarm = run.deadline && (run.command === undefined || run.host) ? after(run.deadline, () => { overran = true; stop(); setTimeout(() => void this.o.host().signal(run.run, 'SIGKILL').catch(() => undefined), RUN_KILL_GRACE_MS).unref(); }) : undefined;
    const done = ended.then(async ({ code, failed, missing, record }) => {
      disarm?.();
      // A claim's check on a host (#999) has one result, its exit status there, as a command that starts no test tool has here.
      if (run.host && run.command !== undefined) record = hostRecord(run, { code, failed }, this.o.stopping() ? 'stopped' : overran ? 'overran' : undefined);
      // What the run left behind is stopped and its leases released before its finish is recorded.
      if (this.o.plant !== 'run-spawns-itself' && !run.host) await this.o.supervisor().cleanup(run.run).catch(() => undefined);
      if (held) this.lift(run, held);
      // What it used, read only off the supervisor's scan of its tree (#3220); a run on a host has no reading here.
      const used = run.host ? undefined : this.o.supervisor().used(run.run);
      // The kind's record holds the run's output, scrubbed by value: it goes to the store as the sinks' would.
      if (record) { output.stdout(Buffer.from(record.output.stdout)); output.stderr(Buffer.from(record.output.stderr)); }
      await writes;
      const evidence: string[] = [];
      for (const sink of sinks) {
        const put = await sink.close();
        if (put.status === 'stored') evidence.push((await this.o.stored(put, `${run.run}'s output`)).sha256);
      }
      if (record) {
        // The output's digests are the store's, the same text scrubbed once more by what the hub holds, so the verdict's
        // evidence names what run.finished names.
        const [stdout, stderr] = evidence;
        if (stdout !== undefined && stderr !== undefined) record = { ...record, output: { ...record.output, sha256: { stdout, stderr } } };
        if (readout?.length && !held) {
          const sink = writer.text({ kind: 'check.readout', ...label });
          await sink.write(`${readout.join('\n')}\n`);
          const put = await sink.close();
          if (put.status === 'stored') evidence.push((await this.o.stored(put, `${run.run}'s readout`)).sha256);
        }
        const keep = async (kind: string, text: string, what: string): Promise<string | undefined> => {
          const sink = writer.text({ kind: held ? HELD_OUT : kind, ...label, ...(held ? { sealed: true as const } : {}) });
          await sink.write(text);
          const put = await sink.close();
          const sha = put.status === 'stored' ? (await this.o.stored(put, `${run.run}'s ${what}`)).sha256 : undefined;
          if (sha !== undefined) evidence.push(sha);
          return sha;
        };
        if (record.reading?.text) {
          const sha = await keep('run.reading', record.reading.text, 'reading');
          if (sha !== undefined) {
            const was = `reading ${record.reading.sha256}`;
            record = { ...record, reading: { ...record.reading, sha256: sha }, evidence: record.evidence.map((e) => (e === was ? `reading ${sha}` : e)) };
          }
        }
        const crashed = record.cause?.cause === 'signal' ? record.cause : undefined;
        if (crashed?.report) {
          const sha = await keep('run.crash_report', crashed.report.text, 'crash report');
          if (sha !== undefined) {
            const handle = (text: string): string => text.replaceAll(`ev:${crashed.report!.sha256}`, `ev:${sha}`);
            record = { ...record, cause: { ...crashed, report: { ...crashed.report, sha256: sha } }, evidence: record.evidence.map(handle), failures: record.failures.map((f) => ({ ...f, message: handle(f.message) })) };
          }
        }
        record = this.o.recorded(run.run, record);
        // Its key (#1018), once it has ended: kept with its finish, so any claim with an equal key reads it, after a restart too.
        const key = run.key ? await this.o.keyed(run.key, run.run, record, used) : undefined;
        const outcome = record.outcome;
        const findings = outcome === 'stopped' ? ['hub stopped'] : record.mask !== null ? [`uncounted: ${record.mask}`] : record.failures.slice(0, FINDINGS).map(findingOf);
        // What the kind's result names as its evidence beyond the output (a replacing kind's content keys) is kept with the findings.
        findings.push(...record.evidence.filter((e) => !/^(stdout|stderr) [0-9a-f]{64}$/.test(e)).slice(0, 20));
        const first = record.failures[0];
        // A held-out variant's run keeps its outcome and counts in the record, never what it failed on: its fixture is unseen.
        const hidden = this.heldOut.delete(run.run) || key?.withheld === true;
        await this.finish(run, outcome, hidden ? (record.failures.length ? ['failed on a held-out variant of its fixtures'] : []) : findings, evidence, {
          tests_run: record.testsRun, passed: Math.max(0, record.testsRun - new Set(record.failures.map((f) => f.test)).size),
          assertion: first?.assertion && !hidden ? first.test : null, points_to: first && !hidden ? `${first.file}:${first.line}` : null, score: record.score ?? null,
        }, key, used);
        return;
      }
      const hidden = this.heldOut.delete(run.run);
      const outcome = this.o.stopping() ? 'stopped' : overran ? 'overran' : missing ? 'missing' : code === 0 ? 'passed' : 'failed';
      const findings = this.o.stopping() ? ['hub stopped'] : overran ? [`still running at its deadline of ${words(run.deadline!)}, so it was stopped`] : missing ? [`its stack never came up: ${missing}`] : failed ? [hidden ? 'failed on a held-out variant of its fixtures' : failed] : [];
      await this.finish(run, outcome, findings, evidence, undefined, undefined, used);
    });
    this.live.set(run.run, { run, done, stop });
    void done.finally(() => Promise.all(leases.map((lease) => this.o.leases().release(lease.id, []).catch(() => undefined)))).finally(() => {
      this.live.delete(run.run);
      if (!tail) return;
      tail.ended = true;
      for (const wake of tail.wake.splice(0)) wake();
      setTimeout(() => this.tails.delete(run.run), 60_000).unref();
    })
      // The journal still holds the run, so the next start recovers it.
      .catch((error: unknown) => process.stderr.write(`deep hub: ${run.run}'s finish wasn't recorded: ${error instanceof Error ? error.message : String(error)}\n`));
    return run.run;
  }
  /**
   * A check run's line on the hub's stderr while it waits for memory (#3220), once each time why changes: DeepBuild's
   * runs hold the `mem` pool, named by holder, or the kernel reads less available than it expects, in use outside them.
   */
  private waiting(run: Run, mb: number, why: MemoryWait): void {
    const what = `deep hub: ${run.run} (${run.check}) waits for memory: it is admitted on ${mb} MB, and`;
    process.stderr.write(why.on === 'pool'
      ? `${what} the mem pool on local has ${why.free} MB free, held by ${[...new Set(why.holders.map((l) => `${this.o.who(l.holder)} with ${l.units ?? 1} MB`))].join(', ')}\n`
      : `${what} the kernel reads ${why.available} MB available on local: the memory is in use outside DeepBuild's runs\n`);
  }
  /** run.output (#1942): a run's stdout from byte `from`, once there is some or it has ended, base64; `deep run follow` reads it. */
  async output(params: Obj): Promise<Obj> {
    const run = String(params.run);
    const from = Number.isSafeInteger(params.from) && (params.from as number) >= 0 ? (params.from as number) : 0;
    const tail = this.tails.get(run);
    if (!tail) {
      // One this hub no longer holds: its stdout evidence, whole, once it has ended.
      const [row] = (await this.o.raw(`SELECT data FROM events WHERE kind = 'run.finished' AND subject = ? LIMIT 1`, [run])) as { data: string }[];
      if (!row) throw new Refused(refusal('not_found', '/params/run', this.live.has(run) ? `${run} runs on this machine: its output is in its evidence once it ends; deep run follow follows runs on hosts.` : `${run} isn't a run this hub holds.`, run));
      const sha = (JSON.parse(row.data) as { evidence: string[] }).evidence[0];
      const bytes = sha ? Buffer.from(await this.o.store().read(sha).catch(() => new Uint8Array())) : Buffer.alloc(0);
      return { text: bytes.subarray(from).toString('base64'), next: Math.max(from, bytes.length), ended: true };
    }
    if (tail.size <= from && !tail.ended) await new Promise<void>((done) => { tail.wake.push(done); setTimeout(done, 10_000).unref(); });
    if (tail.chunks.length > 1) tail.chunks = [Buffer.concat(tail.chunks)];
    const bytes = (tail.chunks[0] ?? Buffer.alloc(0)).subarray(from);
    return { text: bytes.toString('base64'), next: from + bytes.length, ended: tail.ended && from + bytes.length >= tail.size };
  }
  private async finish(run: Run, outcome: string, findings: string[], evidence: string[], counts: { tests_run: number; passed: number; assertion: string | null; points_to: string | null; score: number | null } = { tests_run: 0, passed: 0, assertion: null, points_to: null, score: null }, key?: KeyFacts, used?: Used): Promise<void> {
    await this.o.appendCore('run.finished', {
      run: run.run, outcome, tests_run: counts.tests_run, passed: counts.passed, runs: 1, evidence, check: run.check, assertion: counts.assertion, expected: null, actual: null, step: null,
      points_to: counts.points_to, findings, environment: `${process.platform}-${process.arch}`, ...(key ? { key: { ...key } } : {}), score: counts.score,
      // What it used beside what it needed (#3220): null where no scan read its tree, never 0. The planted wrong program writes 0.
      used: this.o.plant === 'unread-peak-recorded-zero' ? { memory_peak_mb: used?.memory_peak_mb ?? 0, cpu_s: used?.cpu_s ?? 0 } : used ?? { memory_peak_mb: null, cpu_s: null },
    }, { subject: run.run, v: 5 });
    await this.readings(run, used, key);
    // The journal keeps the run until its finish is durable, so a cut before then reruns it.
    await this.o.sync();
    this.writeJournal((runs) => { delete runs[run.run]; });
  }
  /**
   * The readings a run's end adds (#3220): what its key declared, what it was admitted on and what it used; and this
   * host's memory reserved against memory used, over every run that ended with a reading, so the share reserved and
   * never used shows. A run no scan read adds nothing to compare.
   */
  private async readings(run: Run, used: Used | undefined, key: KeyFacts | undefined): Promise<void> {
    const peak = used?.memory_peak_mb;
    if (run.host || typeof peak !== 'number') return;
    const memory = this.o.plant === 'admits-on-nothing' ? undefined : run.memory ?? { mb: CLASS_MB.check, on: 'class' as const };
    const admitted = memory?.mb ?? 0;
    this.memory.reserved += admitted;
    this.memory.used += peak;
    this.memory.runs += 1;
    const n = this.memory.runs;
    const read = (value: number, source: string): Promise<void> => {
      const now = this.o.now();
      return this.o.appendCore('reading.recorded', { reading: `reading:${ulid(now)}`, value, unit: 'MB', as_of: now, source, n, outside: false });
    };
    const on = memory?.on === 'runs' ? 'its key\'s clean runs' : memory?.on === 'declared' ? 'what its check declares' : memory ? 'its class\'s constant' : 'nothing';
    if (key) await read(peak, `memory of check ${run.check} on key ${key.id.slice(0, 12)}: declared ${run.memory?.declared ?? 'nothing'}${run.memory?.declared ? ' MB' : ''}, admitted on ${admitted} MB from ${on}, used ${peak} MB at its peak (${run.run})`);
    await read(this.memory.reserved, `memory reserved on local by the ${n} runs that ended with a reading since the hub started, each what it was admitted on`);
    await read(this.memory.used, `memory used on local by the same ${n} runs, each its peak: ${this.memory.reserved ? Math.round((100 * this.memory.used) / this.memory.reserved) : 0}% of what was reserved`);
  }
  /** A kept run this hub found running: looked at until it's gone. */
  private adopt(run: Run): void {
    const look = setInterval(() => void this.o.supervisor().lives(run.run).then(async (lives) => {
      if (lives) return;
      clearInterval(look);
      await this.keptEnded(run);
    }).catch((error: unknown) => process.stderr.write(`deep hub: ${run.run}'s finish wasn't recorded: ${error instanceof Error ? error.message : String(error)}\n`)), 1000);
    look.unref();
  }
  /** No hub read a kept run's exit, so it finishes unjudged, as stopped: never passed on an exit nobody saw. */
  private async keptEnded(run: Run): Promise<void> {
    await this.o.supervisor().cleanup(run.run).catch(() => undefined);
    await this.finish(run, 'stopped', ['it ended with no hub to read its exit'], []);
    this.writeJournal((runs) => { delete runs[run.run]; });
  }
  /** After a start with runs still in the journal: each was in flight when the hub stopped without a clean stop. */
  async recover(): Promise<void> {
    const recorded = async (kind: string, run: string) => (await this.o.raw(`SELECT 1 FROM events WHERE kind = ? AND json_extract(data, '$.run') = ? LIMIT 1`, [kind, run.replace(/'/g, "''")])).length > 0;
    for (const run of Object.values({ ...this.journal })) {
      if (await recorded('run.finished', run.run)) {
        this.writeJournal((runs) => { delete runs[run.run]; });
        continue;
      }
      // A run on a host runs on there: it is followed again by its token.
      if (run.host && run.token) {
        await this.launch(run, true);
        continue;
      }
      // A kept run is never run again: it runs on, or it ended between the hubs. One rebuilt from the record doesn't say
      // it was kept (run.started@3 has no keep), so any run the supervisor still holds alive is one: the others were
      // reaped when it opened.
      const lives = await this.o.supervisor().lives(run.run);
      if (run.keep || lives) {
        if (lives) this.adopt(run);
        else await this.keptEnded(run);
        continue;
      }
      // Its processes were reaped when the supervisor opened.
      if (await recorded('run.started', run.run)) await this.finish(run, 'stopped', ['hub restarted'], []);
      else this.writeJournal((runs) => { delete runs[run.run]; });
      // Its checkout went as the service opened, so it isn't run again where nothing is left: what it would have shown stays unknown.
      // One rebuilt without values its environment had can't run again as it was either (#996).
      if (run.withheld?.length || (run.cwd && isUnder(run.cwd, realpathSync(this.o.checkouts)))) {
        const [claim] = (await this.o.raw(`SELECT commit_sha, verdict_id FROM claims WHERE id = '${sql(run.claim.slice(6))}'`)) as { commit_sha: string | null; verdict_id: string | null }[];
        // A verdict it already has stands.
        if (!claim?.verdict_id) await this.o.invalid(run.claim, claim?.commit_sha ?? run.commit, `${run.check} was cut short by a hub restart${run.withheld?.length ? `, and the record doesn't keep its ${run.withheld.join(', ')}` : ''}`, 'INCONCLUSIVE');
        continue;
      }
      // Its claim's check runs again.
      await this.launch({ ...run, run: `run:${ulid(this.o.now())}`, cwd: run.cwd ?? process.cwd(), grant: run.grant ?? RUN_AS_YOU });
    }
  }
}
