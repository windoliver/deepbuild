// The gate runner in the hub (#29; design: An agent says it's done): a claim's checks run on its snapshot, in a
// temporary checkout of its own, never the live worktree; each is admitted to the fast lane when it fits the stop's
// budget, counted from the stop with the snapshot and checkout, the wait for a CPU slot behind the checks already
// admitted, and its expected time, `on_base: fails` checks first and then the rest, shortest first; the rest wait in
// the slow lane. The stop's hold replies once, when every admitted check has ended or the hold ends; slow checks join
// the queue only once the fast lane is green and the reply ends the turn, and the newest snapshot wins the queue. Each
// check's verdict is made from its recorded runs by the verdict engine (claimVerdict, #30), and every stop's held time is recorded
// with its split. A looping session's slow checks are held in their places until the loop pauses for them, a claim or
// your words start them (#965; design: A loop's turn end isn't a hand-back), and background work the session still runs
// holds them until it ends, at most 30 minutes from the stop (#907); each held place is recorded as `check.held`, and
// so is a queued place while no slot is free for its run (#3562). The
// snapshot, every checkout and a fix check's run on the merge base come from the base-commit service (#31). A slow run a
// newer claim outdates is recorded stale only when that claim's snapshot changed its check's inputs, by tree (#45). Pure
// rules live in @deepbuild/gate; this module drives them with the hub's runs and record.
import { expectedMs } from './expected-ms.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { baseProof, claimVerdict, ownChanges, ownRead, OverBudget, setAsideUnderLoad, type ClaimRequirement, type DeclaredSurface, type JudgeFault, type RecordedRun, type StandIn, type TempCheckout } from '@deepbuild/gate';
import { sha256Hex } from '@deepbuild/contracts';
import { ulid } from '@deepbuild/record';
import { moreRuns, type BaseResult, type Result, type RunOutcome, type Verdict } from '@deepbuild/verdicts';
import { SLOT_WAIT } from '@deepbuild/readings';
import { plantedKeeps } from './plant.js';
import { shownOf } from './shown-output.js';
import { changesOf, type Changes } from './claim-changes.js';
import { contents, EMPTY, installsOf, keptRecord, keyId, keyPaths, keyRows, missingRun, namesOf, plain, repoOf, SharedRuns, stemOf, withheld, type Group, type KeptRow, type KeyFacts, type Source } from './shared-runs.js';
import { agreeing, Audits, chosen, linkedIn, readsIn, said } from './audits.js';
import { CarryReadings } from './carry-readings.js';
import type { StackWant } from './stacks.js';
import { stopOnHost } from './host-gate.js';
import type { Used } from '@deepbuild/supervisor';
import { admitOn, CLASS_MB, cleanPeak, CLEAN_RUNS, KeyHistory, type Admission } from './admission.js';
import { digestsOf, type Spent, type Variant } from './variants.js';
import { afterSleep, sleptReason, type GateOptions, type RunKey, type Surface } from './gate-options.js';
import { SlowQueue } from './slow-queue.js';
import { judgedBare, listed, type Bare, type BareJudged } from './unsilenced.js';
import type { Added, Silenced } from '@deepbuild/gate';
import type { Waiver } from '@deepbuild/verdicts';

export type { GateOptions, RunKey, Surface } from './gate-options.js';

/**
 * A check of a claim, as the definition locks it: its approved bytes, the command its run is, the requirements it
 * covers, its lane facts and the assertions it names; with them the requirement it judges and the surface it declares, for a stand-in on a base
 * with nothing to start (#874).
 */
export interface ClaimCheck {
  check: string;
  /** The approved bytes its run is written from, by digest; null for a check that is a command alone, as the repo's spec checks are. */
  approved: string | null;
  command: string; covers: string[]; depth: 'unit' | 'integration' | 'journey' | 'live'; on_base: 'fails' | 'passes'; asserts: string[]; expected_ms?: number; deadline_ms?: number; req?: string; surface?: Surface | null;
  /** Whose check it is (#322): the repo's spec, the task's definition, or the agent's own, as a command its final message told you to run (#323). */
  source?: 'spec' | 'definition' | 'own';
  /** The expected outputs it references, each written from its approved bytes beside the check (#322). */
  references?: { path: string; sha256: string }[];
  /** False for a result that is never a send-back: the definition still to lock, or held by a cause outside the code. */
  holds?: boolean;
  /** A prerequisite checked before a command can run: a release check's (#2067), where a missing input blocks and a merge conflict fails; a spec's (#2218), a key or a count only you can put right. */
  prerequisite?: { outcome: 'missing' | 'failed'; cause: string };
  /**
   * The commit it runs on instead of the claim's snapshot (#325): a release check's, the PR's head merged with main.
   * It runs in the slow lane, once per commit: a later claim on the same commit reuses its run.
   */
  commit?: string;
  /** The clean runs it needs (#1018), one when absent; its held-out variants, each file by its digest in the store. */
  runs?: number; held_out?: { files: Record<string, string> }[];
  /** The fewest tests a passing run of it may count, as a spec check's `min_tests` names it (#2218). */
  min_tests?: number;
  /** The memory it declares it takes, in MB, as a spec check's `memory_mb` names it (#3220): admitted on until its key has three clean runs. */
  memory_mb?: number;
  /** A timing check (#352): a run that fails while the machine's load is past its core count is rerun alone once. */
  timing?: boolean;
  /** A document check's deliverable, by doc ID (#1723): the merge base holds no revision of it, so it never runs there. */
  document?: string;
  /**
   * The review of the claim's diff (#87): a run on the merge base would read the same diff, and a finding on a line the
   * change didn't add is already its follow-up, so it never runs there, and a finding sends the claim back (#1512).
   */
  review?: true;
}
/**
 * What a workspace claim's checks read (#67): the digests its verdict pins, the reading each check's checkout holds
 * now, and the reading pinned at the definition's lock, which a run on the base commit reads, so a check of state can
 * be proven: at the base it sees what held when the definition was fixed. Files by their path in the checkout.
 */
export interface StatePin { digests: string[]; files: Record<string, string>; pinned: Record<string, string> }
/** How a claim's definition stands when its checks start (#322): locked; waiting for a lock on its way, which the hold waits for; pending with none; or held by a cause outside the code. */
export type DefinitionState = 'locked' | 'waiting' | 'pending' | { blocked: string };
/**
 * A green stop's loop reading beside its background work (#965): its session, the origin of the prompt that opened its
 * turn, the soonest wake-up or cron job due, and what starts its checks whatever the loop does: a claim the agent made
 * in the turn, or your words since the last turn end. With none, the turn isn't a loop's.
 */
interface LoopReading { session: string; origin: string | undefined; due: { at: number; what: 'wake-up' | 'cron' } | null; starter: 'claim' | 'words' | 'answer' | null }
/** What started a held place, as the record names it (#965); `slot`: one that waited for a slot got it (#3562). */
type StartedBy = 'loop_paused' | 'cap' | 'claim' | 'words' | 'answer' | 'slot';
/** A held place as the record has it (`check.held`), the scheduler's HeldRecord. */
interface HeldRecord { session: string; claim: string; check: string; snapshot: string; held_at: number; reason: string; started_at: number | null; started_by: StartedBy | null; replaced_by: string | null }
/** The longest background work holds a stop's slow checks, from that stop (#907). */
const BACKGROUND_MS = 30 * 60_000;
/** A prompt no fact foresees counts as coming within this long of the stop's reply (design: a proposal until the dogfood week). */
const GRACE_MS = 60_000;
/** The origins that make a session loop: a prompt nobody typed. */
const AUTOMATIC = new Set(['continuation', 'scheduled', 'subagent', 'session', 'unknown']);
/** Those whose next prompt no fact foresees; a Codex goal's continuation too, until the hub reads its goal (#39). */
const UNFORESEEN = new Set(['continuation', 'session', 'unknown']);
/** Ignored dependency folders a checkout gets cloned copy-on-write, so a check starts as it would in the worktree. */
export const DEPENDENCIES = ['node_modules', '.venv'];
/** What a journey asks of its stack, which the core gives it when the checkout's done.yaml has an environment (#580). */
const stackOf = (c: Pick<Claim, 'session' | 'cwd'>, check: ClaimCheck, more: Partial<Pick<StackWant, 'base' | 'fresh'>> = {}): { stack?: StackWant } => (check.depth === 'journey' ? { stack: { session: c.session, worktree: c.cwd, on_base: check.on_base, ...more } } : {});
/** The entry that stands for a claim's definition while it hasn't locked (#322): pending, or BLOCKED by a cause outside the code. */
const DEFINITION = 'definition';
/** The fault the kit gate@1 plays on every verdict this hub makes (#33): DEEP_HUB_TEST_JUDGE_FAULT, which only the kit sets; the server refuses a name it doesn't know. */
const JUDGE_FAULT = process.env.DEEP_HUB_TEST_JUDGE_FAULT as JudgeFault | undefined || undefined;
/**
 * A claim's check on one snapshot: its runs, its run on the merge base and the stand-in that run had, its lane, and whether a newer claim outdated it;
 * the key its result is read from (#1018), the base run's source when another claim's, its held-out variants' runs, and whether it waits on another
 * session's run of its key.
 */
export interface Entry {
  check: ClaimCheck; claim: string; commit: string; lane: 'fast' | 'slow'; runs: string[]; base: string | null; standIn?: StandIn; outcome: string | null; running: boolean; stale: boolean; ends?: number;
  group?: string; baseFrom?: Source; variants?: string[]; waiting?: boolean; newer?: string; audit?: Group & { digest: string };
  /** The readings its carry records (#1018), written after its verdict so the verdict never waits on them. */
  readings?: Promise<void>;
  /** A timing check's run that failed under load (#352): it counts as nothing, and its rerun alone decides. */
  loaded?: { run: string; idle: number; load: number; cores: number }; slept?: { run: string; ms: number };
  personOpened?: boolean;
  bare?: Bare;
}
/** Every run an entry's result rests on. */
const runsIn = (e: Entry): string[] => [...e.runs, ...e.variants ?? [], ...(e.base === null ? [] : [e.base]), ...(e.baseFrom ? [e.baseFrom.run] : []), ...(e.loaded ? [e.loaded.run] : []), ...(e.slept ? [e.slept.run] : []), ...(e.bare ? [e.bare.run] : [])];
/** How often a timing check's rerun reads the idle cores again while it waits for one core's worth of them. */
const LOAD_POLL_MS = 1_000;
const ONE_CORE = 1000;
/** How long that rerun waits at most: past it the check is left short of a counted run, INCONCLUSIVE, never passed. */
const LOAD_WAIT_MS = 30 * 60_000;
/** A slow check held in its place: what holds it (background work, a due wake-up or cron job, or a prompt within the grace window) and its record. */
interface Held { entry: Entry; why: 'background' | 'due' | 'grace'; record: HeldRecord }
/** A reply that ended the turn before its fast lane was ready to place slow checks (#2075). */
interface TurnEnd { session: string; background: string[]; stopAt: number; repliedAt: number; reading: LoopReading | undefined }
export interface Claim { claim: string; session: string; task: string; cwd: string; base: string; snapshot: string; tree: string | undefined; checkout: Promise<TempCheckout> | null; requirements: ClaimRequirement[]; entries: Map<string, Entry>; repo: Promise<string>; installs: Promise<string>; names: Promise<string>; programs: Map<string, string>; state?: StatePin | undefined; changes?: Changes; ready?: boolean; host?: string; written?: Map<string, string>; known?: Waiver[]; silencers?: { dir: string; of: Promise<(runner: string) => Added[]> } }
const READ_FLOOR_MS = 5_000;
/** Run outcomes a key keeps: a result. Missing, stopped and uncounted runs say nothing of the key, so they never carry. */
const KEPT = new Set(['passed', 'failed', 'overran', 'ran_nothing']);
/** A base run that ended as a run: what a fix is proven by, on its key as on its claim. */
const ON_BASE = new Set(['passed', 'failed', 'overran']);
export type { KeptRow } from './shared-runs.js';
/** How many of the newest runs' records stay whatever reads them (#1866): a run no claim's entry names yet, or ever will, as a deep_run's. */
const RECORDS_KEPT = 64;
/** Whether a check's result ended as one a later claim on the same tree may carry (#82). */
const ended = (e: Entry | undefined): boolean => e !== undefined && !e.running && e.outcome !== null && e.runs.length > 0 && KEPT.has(e.outcome);
const sessionOf = (session: string): string => `session:${session.replace(/[^0-9A-Za-z]/g, '')}`;
/** Writes a state reading into a checkout, where a check reads it. */
async function hold(dir: string, files: Record<string, string>): Promise<void> {
  for (const [path, body] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), body);
  }
}

export class GateRunner {
  /** Each session's claims, oldest first. */
  private readonly claims = new Map<string, Claim[]>();
  /** Turn-end replies waiting for their fast lanes, including claims still making their snapshots. */
  private readonly turnEnds = new Map<string, TurnEnd>();
  /** The slow lane's queue: at most one place per session and check, the newest snapshot's. */
  private readonly queue = new SlowQueue<Entry>();
  /** The held places, at most one per session and check; and the place each newest record stands for, until it starts. */
  private readonly holding = new Map<string, Held>();
  /** The queued places recorded as waiting for a slot (#3562), each until it starts or a newer snapshot takes it. */
  private readonly waits = new Map<Entry, HeldRecord>();
  /** Each session's timers on the hub's clock: background work's 30 minutes from the stop, and the grace window from its reply. */
  private readonly caps = new Map<string, number>();
  private readonly graces = new Map<string, number>();
  /** Each run's record as the command check kind closed it (#30), by run handle: what the claim's verdict is made from. */
  private readonly records = new Map<string, RecordedRun>();
  /** The sessions the core forgot (#1866) that still have a claim that can change: each claim goes once it can't. */
  private readonly forgotten = new Set<string>();
  /** The claims whose verdict as it stands is still to be written: none of them goes. */
  private readonly unwritten = new Set<string>();
  /** The newest runs recorded, oldest first. */
  private readonly recent = new Set<string>();
  /** Every claim's results by key, across sessions (#1018); and each kept run's key. */
  private readonly shared = new SharedRuns({
    read: keyRows((sql, params) => this.o.raw(sql, params)),
    used: (id) => [...this.claims.values()].some((list) => list.some((c) => [...c.entries.values()].some((e) => e.group === id))),
    gone: (id, runs) => { this.unread.delete(id); for (const { run } of runs) { this.keyOf.delete(run); this.unkeep(run); } },
    unreadable: (id) => { this.unread.add(id); },
  });
  private readonly keyOf = new Map<string, string>();
  /** The held-out variant each of this hub's runs was on, by its files' digests (#3229); a run of an earlier hub's says none. */
  private readonly variantOf = new Map<string, string>();
  /** The keys a restart can't read whole: one of their kept runs lost in the record what makes its verdict, so none carries. */
  private readonly unread = new Set<string>();
  /** Each key's clean runs' peaks (#3220), every keyed run's, one that never carries among them. */
  private readonly keys = new KeyHistory(keyRows((sql, params) => this.o.raw(sql, params)));
  /** The runs going on a key, by the key (a base run's) or by stem and snapshot (a head run's): a run on an equal key waits for it. */
  private readonly going = new Map<string, { done: Promise<void>; session: string }>();
  /** Each worktree's repo, git's common folder, read once: it never changes under a worktree. */
  private readonly repos = new Map<string, Promise<string>>();
  /** Each claim whose definition is still to lock (#322): ends its hold's wait once the lock lands, or a fast check fails. */
  private readonly lockWaits = new Map<string, () => void>();
  /** Each merged-head result, with the base proof that decides inheritance, keyed by commit, check and definition base. */
  private readonly pinned = new Map<string, { run: string; outcome: string; base: string | null; baseFrom?: Source }>();
  private readonly audits: Audits; private readonly readings: CarryReadings;
  private readonly idleOver = new Map<string, () => number | null>();
  constructor(private readonly o: GateOptions) { this.audits = new Audits(o.audit ?? { rate: 0, seed: 0 }); this.readings = new CarryReadings(o); }
  private begun(e: Entry, run: string): string {
    const over = e.check.timing && this.o.idle?.();
    if (over) this.idleOver.set(run, over);
    return run;
  }

  /** Whether a claim in memory reads a run's record, or a check pinned to its commit does. */
  private reads(run: string): boolean {
    for (const list of this.claims.values()) for (const c of list) for (const e of c.entries.values()) if (runsIn(e).includes(run)) return true;
    for (const p of this.pinned.values()) if (p.run === run || p.base === run) return true;
    return false;
  }
  /** Lets go of a run's record (#1866) once no claim, key or pinned check reads it: the record holds the run. */
  private unkeep(run: string): void {
    if (this.recent.has(run) || this.keyOf.has(run) || this.reads(run)) return;
    this.records.delete(run);
    this.variantOf.delete(run);
    this.audits.reads.delete(run);
  }

  /** A run's closed record, kept for the verdicts of the claim it ran for. */
  recorded<R extends RecordedRun>(run: string, record: R): R {
    // #669's planted runner reads a masked run by its exit alone: the claim's own run as a clean pass, its report's
    // failures dropped, and a base run by its report, so a check that can't fail proves its fix and passes.
    if (this.o.plant === 'runner-passes-masked-exit' && record.mask !== null) {
      const base = [...this.claims.values()].some((list) => list.some((c) => [...c.entries.values()].some((e) => e.base === run)));
      record = { ...record, mask: null, ...(base ? { outcome: record.failures.length ? 'failed' : 'passed' } : { outcome: 'passed', failures: [] }) };
    }
    // The verdict engine reads the output's digests, and a send-back the tail outputOf shows: the rest is the store's.
    this.records.set(run, { ...record, output: { stdout: shownOf(record.output, this.o.plant), stderr: '', sha256: record.output.sha256 }, ...(record.reading ? { reading: { sha256: record.reading.sha256, quote: record.reading.quote } } : {}) });
    this.recent.add(run);
    for (const oldest of this.recent) { if (this.recent.size <= RECORDS_KEPT) break; this.recent.delete(oldest); this.unkeep(oldest); }
    return record;
  }
  /**
   * A run's key once it has ended (#1018): a head run's holds the contents of the files it read, in its claim's checkout;
   * a base run's and a variant's were known before it ran. A run that ended as a result joins its key's group, where
   * every claim with an equal key reads it. Returns what run.finished keeps of the key.
   */
  async keyed(key: RunKey, run: string, record: RecordedRun, used?: Used): Promise<KeyFacts> {
    const read = keyPaths(record.read);
    const linked = (this.o.plant === 'key-leaves-out-symlink-reads' || this.o.plant === 'key-leaves-out-linked-reads') ? await linkedIn(key.dir, read) : undefined;
    const paths = key.paths ?? (this.o.plant === 'key-leaves-out-reads' ? [] : read.filter((p) => !linked?.has(p)));
    if (this.audits.on) this.audits.reads.set(run, await readsIn(key.dir, read));
    const id = key.id ?? keyId(key.stem, paths, await contents(key.dir, paths, key.check));
    const facts: KeyFacts = { id, stem: key.stem, paths, claim: key.claim, session: key.session, base: key.base, withheld: key.withheld, plain: plain(record) };
    // A head run that read nothing but its check's own files (its script among them) saw none of the code under test, as
    // a program the tracers can't see into reads nothing they record: its key can't tell a change to that code, so it never carries.
    const blind = key.paths === undefined && this.o.plant !== 'key-leaves-out-reads' && !paths.some((p) => p !== key.check && !ownRead(p));
    // What the record holds of the key is read first where it left memory, so this run joins the rest (#1866).
    if (KEPT.has(record.outcome) && !blind) {
      await this.shared.ready(key.check, facts, this.take);
      this.keyOf.set(run, this.shared.add(key.check, facts, run).id);
    }
    await this.keys.ready(key.check, facts);
    this.keys.add(key.check, facts, cleanPeak(record.outcome, used));
    return facts;
  }
  /**
   * What a check's run is admitted on (#3220): with its key's stem, the key its files in `dir` make, and that key's
   * clean peaks once it has three; else what the check declares, else its class's constant. A change to a file a key
   * holds makes another key, with no history of its own.
   */
  private async admitted(check: ClaimCheck, stem?: string, dir?: string): Promise<Admission> {
    const { key, peaks } = stem !== undefined && dir !== undefined ? await this.keys.of(check.check, stem, dir) : { key: undefined, peaks: [] };
    const declared = check.memory_mb;
    // The planted wrong programs: an admission on the class's constant whatever the key's history, and one on a key's
    // last peak before it has three.
    if (this.o.plant === 'admits-on-class-constant') return { mb: CLASS_MB.check, on: 'class', ...(declared ? { declared } : {}), ...(key ? { key } : {}) };
    if (this.o.plant === 'admits-on-one-peak' && peaks.length > 0 && peaks.length < CLEAN_RUNS) return { mb: peaks.at(-1)!, on: 'runs', ...(declared ? { declared } : {}), ...(key ? { key } : {}) };
    return { ...admitOn(peaks, declared, CLASS_MB.check), ...(declared ? { declared } : {}), ...(key ? { key } : {}) };
  }
  /**
   * The keys the record keeps, from each run.finished that names one, oldest first: a restarted hub reads them again.
   * Each row is taken on its own as it comes, so a start never holds them all (#2652).
   */
  kept(rows: Iterable<KeptRow>): void {
    // Each row's paths come from its own parse: an equal path keeps the first's string, and a run one list of them.
    const names = new Map<string, string>();
    const one = (path: string): string => { const held = names.get(path); if (held !== undefined) return held; names.set(path, path); return path; };
    const runs: { check: string; run: string; key: KeyFacts; record: RecordedRun }[] = [];
    for (const r of rows) {
      this.keys.add(r.check, r.key, cleanPeak(r.outcome, r.used));
      if (!KEPT.has(r.outcome)) continue;
      // A key with a run that isn't whole in the record is read again for none of its runs: those left would decide alone.
      if (!r.key.plain) { this.unread.add(`${r.check}\0${r.key.id}`); continue; }
      const key = { ...r.key, paths: r.key.paths.map(one) };
      const record = keptRecord(r.run, { ...r, key });
      // #2652's planted runner gives a later run the list of an earlier one with equal paths, then changes it for the earlier.
      const earlier = this.o.plant === 'shares-read-across-runs' ? runs.find((a) => a.check === r.check && a.key.paths.join('\0') === key.paths.join('\0')) : undefined;
      if (earlier) { key.paths = record.read = earlier.record.read; earlier.record.read.push('src/read-by-a-only.ts'); }
      runs.push({ check: r.check, run: r.run, key, record });
    }
    for (const { check, run, key, record } of runs) {
      if (this.unread.has(`${check}\0${key.id}`)) continue;
      if (!this.records.has(run)) this.records.set(run, record);
      this.keyOf.set(run, this.shared.add(check, key, run).id);
    }
  }
  /** One key's rows, read again from the record (#1866), as a restarted hub reads them: none of its runs where one isn't whole there. */
  private readonly take = (rows: KeptRow[]): void => {
    const kept = rows.filter((r) => KEPT.has(r.outcome));
    const first = kept[0];
    if (!first) return;
    const id = `${first.check}\0${first.key.id}`;
    if (kept.some((r) => !r.key.plain)) { this.unread.add(id); return; }
    const key = first.key;
    for (const r of kept) {
      if (!this.records.has(r.run)) this.records.set(r.run, keptRecord(r.run, { ...r, key: { ...r.key, paths: key.paths } }));
      this.keyOf.set(r.run, this.shared.add(r.check, { ...r.key, paths: key.paths }, r.run).id);
    }
  };
  private repoOf(cwd: string): Promise<string> {
    let repo = this.repos.get(cwd);
    if (!repo) this.repos.set(cwd, repo = repoOf(cwd));
    return repo;
  }
  /** The programs a check's command names in `dir`, each with the reading the claim's keys hold of it (#2060), or with what a planted key holds. */
  private async programsOf(c: Claim, e: Entry, base: string | null, dir: string): Promise<[string, string][]> {
    const programs = await this.o.programs?.(e.check.command, dir, c.programs) ?? [];
    const plant = this.o.plant;
    if (plant === 'key-leaves-out-programs' || (plant === 'program-readings-head-only' && base !== null)) return [];
    if (plant === 'key-holds-program-link') return programs.map(([name, reading]) => [name, `${reading} ${c.claim}/bin/${name}`]);
    // The planted reader leaves a program it can't find at whatever a claim last read of it.
    const skipped = (name: string): string | undefined => [...this.claims.values()].flat().map((x) => x.programs.get(name)).find((r) => r !== undefined && r !== 'absent');
    return plant === 'skips-absent-program' ? programs.map(([name, reading]) => [name, reading === 'absent' ? skipped(name) ?? reading : reading]) : programs;
  }
  /** The stem of a check's key on a claim, in its checkout `dir`: on the merge base when `base` names it (#1018). */
  private async stemOf(c: Claim, e: Entry, base: string | null, dir: string): Promise<string> {
    // A base run's tree is the merge base's with the check's own files, so the snapshot's names say nothing of it. A
    // workspace's check reads its state (#67): a base run the reading pinned at the lock, a head run the one now.
    const state = base === null ? c.state?.files : c.state?.pinned;
    return stemOf({
      repo: await c.repo, check: e.check.check, approved: e.check.approved, command: e.check.command, deadline_ms: e.check.deadline_ms ?? null, held_out: e.check.held_out ?? null, references: e.check.references ?? null,
      installs: await c.installs, programs: await this.programsOf(c, e, base, dir), names: base === null ? await c.names : null, base, ...(state ? { state } : {}),
      ...(this.o.plant === 'keys-runs-by-session' ? { session: c.session } : {}),
    });
  }
  /** A key's runs as a claim reads them: every claim's, or, in the planted store, the newest alone. */
  private runsOn(id: string): Source[] {
    const runs = this.shared.group(id)?.runs ?? [];
    return this.o.plant === 'keeps-latest-result-per-key' ? runs.slice(-1) : agreeing(runs, (run) => this.records.get(run)?.outcome, CLEAN_RUNS) ?? runs;
  }
  private decided(e: Entry, id: string): boolean {
    const runs = this.runsOn(id);
    if (this.o.plant !== 'keeps-latest-result-per-key' && !agreeing(this.shared.group(id)?.runs ?? [], (run) => this.records.get(run)?.outcome, CLEAN_RUNS)) return false;
    const variants = e.check.held_out?.length ?? 0;
    if (!runs.some((s) => !s.withheld && runs.filter((x) => x.withheld && x.claim === s.claim).length >= variants)) return false;
    const outcomes = runs.map((s) => this.records.get(s.run)?.outcome);
    return outcomes.some((o) => o === 'failed' || o === 'overran' || o === 'ran_nothing') || outcomes.filter((o) => o === 'passed').length >= (e.check.runs ?? 1);
  }
  /**
   * The check's result read from its key (#1018): a group under its stem whose files hold in the claim's checkout what
   * they held for it, with its result known, is read as carried and no run starts. Otherwise the run going on an equal
   * key, by stem and snapshot, is what the check waits for; null when there is none and the check runs on its own.
   */
  private async carry(c: Claim, e: Entry, dir: string): Promise<'carried' | { wait: Promise<void> } | null> {
    if (this.onStack(e, dir) || this.spentOf(c, e).length || this.o.plant === 'empty-commit-run-alone' || (this.o.plant === 'lander-reruns-all' && c.session.startsWith('land'))) return null;
    const stem = await this.stemOf(c, e, null, dir);
    const read = await this.shared.holding(e.check.check, stem, dir, this.take, async (found) => {
      for (const g of found) {
        if (this.unread.has(g.id) || this.audits.barred(await c.repo, g)) continue;
        await this.prune(g.id);
        // Results are shared across sessions: a later claim of the session that ran a key runs its own, as it did before.
        if (!this.runsOn(g.id).some((s) => s.session !== sessionOf(c.session))) continue;
        if (!this.decided(e, g.id)) continue;
        if (e.audit || chosen(this.audits.config, this.o.plant, e.check.check, g.paths, g.digest)) { e.audit ??= g; return 'audit'; }
        e.group = g.id;
        e.outcome = this.runsOn(g.id).every((x) => this.records.get(x.run)?.outcome === 'passed') ? 'passed' : 'carried';
        e.readings = this.readings.saved(c.repo, sessionOf(c.session), this.runsOn(g.id));
        return 'carried';
      }
      return undefined;
    });
    if (read) return read === 'carried' ? 'carried' : null;
    const going = this.going.get(`${stem}\0${c.snapshot}`); return going && going.session !== sessionOf(c.session) ? { wait: this.readings.waited(c.repo, going) } : null;
  }
  /**
   * Takes off a key each run whose output is no longer kept, which then counts for its own claim alone: a result is
   * pruned with its evidence (#1018, under #31's retention).
   */
  private async prune(id: string): Promise<void> {
    for (const s of [...this.shared.group(id)?.runs ?? []]) {
      if (await this.keptAll([s])) continue;
      this.shared.drop(id, s.run);
      this.keyOf.delete(s.run);
    }
  }
  /** Whether every run's output is still kept: a result is pruned with its evidence (#1018, under #31's retention). */
  private async keptAll(runs: Source[]): Promise<boolean> {
    if (!this.o.kept) return true;
    const evidence = runs.flatMap((s) => { const o = this.records.get(s.run)?.output.sha256; return o ? [o.stdout, o.stderr].filter((x) => x !== EMPTY) : []; });
    return this.o.kept(evidence);
  }
  /**
   * Whether the check's runs in `dir` are a journey's on its warm stack (#580): what the app it serves reads is no file
   * of the run's, so they have no key (#1018), never carry and are never waited for.
   */
  private onStack(e: Entry, dir: string): boolean {
    return e.check.depth === 'journey' && (this.o.stacked?.(dir) ?? false);
  }
  /** Marks a run going on `key` until `done` settles: runs on an equal key wait for it. */
  private goingOn(key: string, session: string, done: Promise<unknown>): void {
    const going = { done: done.then(() => undefined, () => undefined), session };
    this.going.set(key, going);
    void going.done.then(() => { if (this.going.get(key) === going) this.going.delete(key); });
  }
  /**
   * A check's own run on its snapshot, keyed by the files it reads (#1018), and then its held-out variants, each in a
   * checkout of its own with its files written over the snapshot's; each variant's run counts as a run of its check, on
   * its key, and is never shown to the agent. Every other claim reading the key is judged again. A spec check's count is
   * the claim's to fill (#2218): its runs start one after another, each a result, until the run counts say none is to
   * come (its clean runs, a pass and a fail, or three failures), and it stays pending till then. A definition's check
   * gets one run a claim, its count filled by the claims on its key (#1018).
   */
  private async runOwn(c: Claim, e: Entry, dir: string, lane: 'fast' | 'slow', expected: number | null, ran?: (run: string) => void): Promise<void> {
    const stem = await this.stemOf(c, e, null, dir);
    const key: RunKey = { check: e.check.check, stem, dir, claim: c.claim, session: sessionOf(c.session), base: false, withheld: false, ...(e.audit ? { id: e.audit.key, paths: e.audit.paths } : {}) };
    // A timing check's result is the machine's load's as much as its files', so its runs land on no key and never carry (#352).
    const shared = !this.onStack(e, dir) && !e.check.timing;
    const own = (async () => {
      // Each run admitted on its key's history as it stands then: a spec check's later runs read its earlier ones (#3220).
      const start = async () => this.begun(e, await this.o.start({ claim: e.claim, check: e.check.check, approved: e.check.approved, command: e.check.command, commit: e.commit, cwd: dir, lane, expected_ms: expected, deadline_ms: e.check.deadline_ms ?? null, ...(e.check.references ? { references: e.check.references } : {}), ...stackOf(c, e.check), ...(shared ? { key } : {}), memory: await this.admitted(e.check, shared ? stem : undefined, dir) }));
      let id: string | undefined;
      // What this claim's own runs ended as, each counted here whether or not its record was kept, so the runs always end.
      const mine: RunOutcome[] = [];
      do {
        const run = await start();
        e.runs.push(run);
        ran?.(run);
        // A journey's uncounted run gets its one more (#580); a timing check's failure under load, its run alone (#352).
        const ended = await this.retried(c, e, dir, await this.o.ended(run));
        e.outcome = await this.alone(e, e.runs.at(-1)!, ended, start);
        mine.push(e.outcome as RunOutcome);
        id = this.keyOf.get(e.runs.at(-1)!);
        if (id) e.group = id;
      } while (e.check.source === 'spec' && !e.stale && KEPT.has(e.outcome) && moreRuns({ runs: e.check.runs ?? 1 }, [...this.runsOf(c, e, []).filter((r) => !e.runs.includes(r.run.run)).map((r) => r.run.outcome), ...mine]) > 0);
      if (KEPT.has(e.outcome)) await this.variants(c, e, id, lane);
    })();
    if (shared) this.goingOn(`${stem}\0${c.snapshot}`, key.session, own);
    await own;
    if (e.audit) await this.audited(c, e, e.audit);
    if (e.group) await this.rejudge(e.group, c.claim);
  }
  private async audited(c: Claim, e: Entry, g: Group): Promise<void> {
    for (const run of [...e.runs, ...e.variants ?? []]) this.audits.runs.add(run);
    const carried = (this.shared.group(g.id)?.runs ?? []).filter((s) => s.claim !== c.claim && !s.withheld).map((s) => ({ run: s.run, record: this.records.get(s.run) }));
    const f = this.audits.differs(e.check.check, carried, this.records.get(e.runs.at(-1) ?? ''));
    await Promise.all([this.readings.reading(c.repo, 'audits run', 1, 'runs'), ...e.runs.map((run) => this.readings.took(c.repo, run, 'slot time audits took'))]);
    if (!f) return;
    this.audits.found.set(g.id, f);
    await this.readings.reading(c.repo, f.paths?.length ? 'key faults found by audits' : 'differences found by audits', 1, 'runs');
    if (!f.paths?.length) return;
    const repo = await c.repo; this.audits.fault(repo, f);
    for (const k of this.shared.every()) if (await this.claimOf(k.runs[0]?.claim ?? '')?.repo === repo && !this.audits.withdrawn.has(k.id) && this.audits.barred(repo, k)) await this.rejudge(k.id, c.claim);
  }
  /** The held-out variants of a check whose run ended: each a run of its own, on the key `id` when it landed on one, its output withheld. */
  private async variants(c: Claim, e: Entry, id: string | undefined, lane: 'fast' | 'slow'): Promise<void> {
    const g = id ? this.shared.group(id) : undefined;
    for (const [i, v] of (e.check.held_out ?? []).entries()) {
      const token = `${e.claim} ${e.check.check} variant ${i + 1}`;
      const variant: Variant = { task: c.task, check: e.check.check, n: i + 1, digests: digestsOf(v.files) };
      // A variant that can't be checked out or started is a missing run of its check, never one left out.
      const t = await this.o.checkouts().checkout({ worktree: c.cwd, commit: c.snapshot, dependencies: DEPENDENCIES, runs: [token] }).catch((error: unknown) => this.unrun(e, variant, error));
      if (!t) continue;
      try {
        if (c.state) await hold(t.dir, c.state.files);
        const go = async (fresh: boolean): Promise<string> => {
          const run = await this.o.start({
            memory: await this.admitted(e.check), claim: e.claim, check: e.check.check, approved: e.check.approved, command: e.check.command, commit: e.commit, cwd: t.dir, lane, expected_ms: null, deadline_ms: e.check.deadline_ms ?? null,
            ...(e.check.references ? { references: e.check.references } : {}), ...stackOf(c, e.check, fresh ? { fresh } : {}), overlay: v.files, variant, ...(g ? { key: { check: e.check.check, stem: g.stem, dir: t.dir, claim: c.claim, session: sessionOf(c.session), base: false, withheld: true, id: g.key, paths: g.paths } } : {}),
          });
          (e.variants ??= []).push(run);
          this.variantOf.set(run, variant.digests.join(' '));
          const outcome = await this.o.ended(run);
          return outcome === 'uncounted' ? this.records.get(run)?.mask ?? outcome : '';
        };
        // A journey's variant whose stack served another tree runs once more on a fresh stack, as its check's run does
        // (#580); one that still didn't count is missing, so its check never passes without it.
        let uncounted = await go(false);
        if (uncounted && e.check.depth === 'journey' && !e.stale) uncounted = await go(true);
        if (uncounted) this.unrun(e, variant, Error(`its run didn't count: ${uncounted}`));
      } catch (error) {
        this.unrun(e, variant, error);
      } finally {
        if (this.o.plant !== 'leaves-unsealed-variant') await this.o.checkouts().ended(t, token);
      }
    }
  }
  /** A held-out variant's run that never started: recorded missing on its check, so the check never passes without it. */
  private unrun(e: Entry, variant: Variant, error: unknown): undefined {
    const ts = this.o.now();
    const run = `run:${ulid(ts)}`;
    const message = `a held-out variant never ran: ${error instanceof Error ? error.message : String(error)}`;
    this.records.set(run, { run, outcome: 'missing', testsRun: 0, failures: [{ test: 'held-out variant', file: '.', line: 1, stack: null, assertion: false, message }], evidence: [], read: [], mask: null, exit: null, output: { stdout: '', stderr: '', sha256: { stdout: EMPTY, stderr: EMPTY } }, attempts: [], seeded: [], contract: null });
    (e.variants ??= []).push(run);
    this.variantOf.set(run, variant.digests.join(' '));
    return undefined;
  }
  /** Runs landed on a key: every other claim whose check reads it is judged again. */
  private async rejudge(id: string, from: string): Promise<void> {
    for (const c of [...this.claims.values()].flat()) {
      if (c.claim !== from && [...c.entries.values()].some((e) => e.group === id)) await this.o.judged?.(c.claim);
    }
  }
  /** A check's last run on the snapshot; for a carried result, its key's first run of the check itself, never a held-out variant's (#1018). */
  private headOf(e: Entry): RecordedRun | undefined {
    const last = e.runs.length ? e.runs[e.runs.length - 1] : e.group ? this.runsOn(e.group).find((s) => !s.withheld)?.run : undefined;
    return last ? this.records.get(last) : undefined;
  }
  /** The files the claim changed that are the check's own, by what its last run on the snapshot read (#33). */
  private ownChanged(c: Claim, e: Entry): string[] {
    if (!c.changes || e.check.check === DEFINITION) return [];
    const plant = this.o.plant === 'edited-check-approved' || this.o.plant === 'own-files-test-folders-only' ? this.o.plant : undefined;
    return ownChanges(c.changes, c.host ? null : this.headOf(e)?.read ?? [], plant);
  }
  /** The files a check's last run on the snapshot read under the test, fixture and script folders: its own (#875). */
  private ownOf(e: Entry): string[] {
    return this.headOf(e)?.read.filter(ownRead) ?? [];
  }
  /**
   * The files the claim's checks read on its snapshot (#324): what a check reaches, from each one's last run there, or
   * for a carried result its key's first run (#1018). Undefined while any of them has no recorded run yet, since a file one would reach can't be told from one it won't;
   * none for a claim with no check.
   */
  reached(claim: string): string[] | undefined {
    const c = this.claimOf(claim);
    if (!c) return undefined;
    const read = new Set<string>();
    for (const e of c.entries.values()) {
      const last = this.headOf(e);
      if (!last) return undefined;
      for (const path of last.read) read.add(path);
    }
    return [...read].sort();
  }
  /**
   * How a fix check ran on the merge base (#31), from that run's record, and why a failure there proves nothing: it
   * proves the fix only by failing at an assertion its check names (#875), never before its tests ran or elsewhere. A
   * base run that never ended as a run (missing, stopped, uncounted) is no run on the base.
   */
  private baseOf(e: Entry): { base: BaseResult; why: string | null } | undefined {
    const r = e.base === null ? undefined : this.records.get(e.base);
    if (!r || (r.outcome !== 'passed' && r.outcome !== 'failed' && r.outcome !== 'overran')) return undefined;
    if (e.standIn && r.outcome === 'passed' && this.o.plant === 'stand-in-pass-proves') return { base: { outcome: 'failed', on_assertion: true, failed_tests: [] }, why: null };
    const outcome = r.outcome === 'passed' ? 'passed' : 'failed';
    const proof = baseProof(r, { own: this.ownOf(e), asserts: e.check.asserts }, this.o.plant === 'any-nonzero-base-exit' ? this.o.plant : undefined);
    return { base: { outcome, on_assertion: proof.on_assertion, failed_tests: [...new Set(r.failures.map((f) => f.test))] }, why: outcome === 'failed' ? proof.why : null };
  }
  /**
   * The claim's verdict as it stands: its checks' recorded runs judged by the verdict engine through the gate's
   * claimVerdict (#30), each check ended once no run of it is going or queued; undefined for a claim this runner
   * never saw. Pending while runs are still to come.
   */
  verdictOf(claim: string): Verdict | undefined {
    const c = this.claimOf(claim);
    if (!c) return undefined;
    const queued = new Set(this.queue.values());
    // What a base run failed to prove, by name: the engine says only that it failed off its named assertions.
    const whys: string[] = [];
    // What the claim read as carried from another claim's runs (#1018), naming each run, its claim and its session.
    const carried: string[] = [];
    // Each approved check whose own files the claim changed counts as the agent's own, naming them (#33; design: Whose checks count).
    const owns: string[] = [];
    // Each held-out variant a call spent, naming the call (#3229).
    const spent: string[] = [];
    const hidden: string[] = [];
    const directives: Silenced[] = [];
    const v = claimVerdict({
      claim: c.claim, agent: sessionOf(c.session), repo: c.cwd, task: c.task, commit: c.snapshot, requirements: c.requirements, now: this.o.now(), ...(c.state ? { state: c.state.digests } : {}),
      checks: [...c.entries.values()].map((e) => {
        const { base, why } = this.baseOf(e) ?? {};
        if (why) whys.push(`${e.check.check} ${why}`);
        const unread = e.check.source === 'own' || e.check.check === DEFINITION ? undefined : c.changes?.unread;
        const mine = e.check.source === 'own' || unread ? [] : this.ownChanged(c, e);
        const { runs, needed } = this.unspent(c, e, this.runsOf(c, e, carried), spent);
        const bare = this.bareOf(c, e);
        if (bare) { directives.push(...bare.directives); hidden.push(...bare.reasons); }
        if (unread) owns.push(`${e.check.check} counts as the agent's own: what the claim changed couldn't be read (${unread})`);
        if (mine.length) owns.push(`${e.check.check} counts as the agent's own: the claim changed ${mine.join(', ')}, which ${c.host ? `it may load (its run on ${c.host} records no read files)` : 'it loads'}`);
        return {
          check: e.check.check, command: e.check.command, source: mine.length || unread ? 'own' as const : e.check.source ?? 'definition' as const, covers: [...e.check.covers], depth: e.check.depth,
          ...(needed !== undefined && !bare?.counts ? { needed } : {}), ...(e.check.min_tests !== undefined ? { min_tests: e.check.min_tests } : {}),
          runs: bare?.counts ? [bare.counts] : runs,
          ...(base ? { base } : {}),
          // Running while going, queued or waiting on another session's run; ended once runs exist or its key's result is read, and none goes; never
          // started once a newer claim took its place.
          ...(e.running || e.waiting || queued.has(e) ? { state: 'running' as const } : e.runs.length || e.group ? { state: 'ended' as const } : e.stale ? { state: 'never_started' as const, never_started: 'newer_claim' as const } : {}),
        };
      }),
    }, { ...(JUDGE_FAULT ? { fault: JUDGE_FAULT } : {}), ...(this.o.plant === 'verdict-from-exit-status' ? { plant: 'exit-code-only' as const } : {}) });
    for (const e of c.entries.values()) {
      if (e.base && e.baseFrom && e.baseFrom.claim !== c.claim) carried.push(`${e.check.check} carried its base run ${e.baseFrom.run} from ${e.baseFrom.claim} in ${e.baseFrom.session}`);
    }
    // The run under load stays attached to the verdict, with its reading (#352).
    const loaded = [...c.entries.values()].flatMap((e) => (e.loaded ? [`${e.check.check}'s ${e.loaded.run} failed with ${e.loaded.idle / 1000} cores idle, at a load of ${e.loaded.load} on ${e.loaded.cores} cores, and counts as neither a pass nor a failure; its rerun alone decides`] : []));
    const others = (id: string): boolean => (this.shared.group(id)?.runs ?? []).some((s) => s.claim !== c.claim), held = (id: string): boolean => !agreeing(this.shared.group(id)?.runs ?? [], (run) => this.records.get(run)?.outcome, CLEAN_RUNS);
    const audits = [...c.entries.values()].flatMap((e) => (e.group === undefined ? [] : [held(e.group) ? this.audits.found.get(e.group) : undefined, others(e.group) ? this.audits.withdrawn.get(e.group) : undefined]).flatMap((x) => (x === undefined ? [] : [typeof x === 'string' ? `${e.check.check}: ${x}` : said(x)])));
    const reasons = [...(v.outcome === 'INVALID' ? whys : []), ...(v.outcome === 'PASS' ? [] : hidden), ...v.reasons, ...owns, ...spent, ...carried, ...loaded, ...audits, ...[...c.entries.values()].flatMap((e) => (e.slept ? [sleptReason(e.check.check, e.slept)] : []))];
    return reasons.length === v.reasons.length && !directives.length ? v : { ...v, reasons, ...(directives.length ? { directives: listed(directives) } : {}) };
  }
  private runsOf(c: Claim, e: Entry, carried: string[]): { run: RecordedRun; withheld: boolean }[] {
    const on = e.group ? (this.shared.group(e.group)?.runs ?? []).filter((s) => this.runsOn(e.group!).includes(s) || (this.o.plant !== 'keeps-latest-result-per-key' && s.claim === c.claim)).filter((s) => (this.o.plant !== 'empty-commit-run-alone' && !this.audits.withdrawn.has(e.group!)) || s.claim === c.claim) : [];
    const loose = [...e.runs, ...e.variants ?? []].filter((run) => !this.keyOf.has(run) || (e.group !== undefined && this.keyOf.get(run) !== e.group)).map((run) => ({ run, claim: c.claim, session: sessionOf(c.session), withheld: (e.variants ?? []).includes(run) }));
    // The planted counter counts a shared run once for each claim that reads it.
    const readers = this.o.plant === 'counts-shared-run-per-claim' && e.group ? [...this.claims.values()].flat().filter((x) => [...x.entries.values()].some((y) => y.group === e.group)).length : 1;
    const runs: { run: RecordedRun; withheld: boolean }[] = [];
    for (const s of [...on, ...loose]) {
      const recorded = this.records.get(s.run);
      if (!recorded) continue;
      // A timing check's run under load counts as neither a pass nor a failure (#352).
      const r = e.loaded?.run === s.run || e.slept?.run === s.run ? { ...recorded, outcome: 'uncounted' as const } : recorded;
      if (s.claim !== c.claim) carried.push(`${e.check.check} carried ${s.withheld ? "a held-out variant's verdict, " : ''}${s.run} from ${s.claim} in ${s.session}`);
      const shown = s.withheld && !(this.o.plant === 'carry-copies-evidence' && s.claim !== c.claim) ? withheld(r) : r;
      if (this.o.plant === 'audit-shows-variant' && s.withheld && this.audits.runs.has(s.run)) carried.push(`${e.check.check}'s audit ran ${s.run}: ${r.output.stdout} ${r.failures.map((f) => f.message).join('; ')}`);
      for (let i = 0; i < (on.includes(s) ? readers : 1) + (this.o.plant === 'counts-audit-twice' && this.audits.runs.has(s.run) ? 1 : 0); i++) runs.push({ run: i ? { ...shown, run: `${shown.run}x${i}` } : shown, withheld: s.withheld });
    }
    return runs;
  }
  /** A check's spent variants on the claim's task (#3229): each one's files' digests, with the call that spent it. */
  private spentOf(c: Claim, e: Entry): { key: string; by: Spent }[] {
    if (this.o.plant === 'counts-spent-variant') return [];
    return (e.check.held_out ?? []).flatMap(({ files }) => {
      const by = this.o.spent?.(c.task, files);
      return by && (this.o.plant !== 'spent-by-session-id' || by.session === c.session) ? [{ key: digestsOf(files).join(' '), by }] : [];
    });
  }
  /**
   * The runs a check's result rests on (#3229): a spent variant's count neither way, and while no variant left unspent
   * has run, the check is short of a clean run. `spent` gains why, naming each call.
   */
  private unspent(c: Claim, e: Entry, all: { run: RecordedRun; withheld: boolean }[], why: string[]): { runs: RecordedRun[]; needed: number | undefined } {
    const spent = this.spentOf(c, e);
    if (!spent.length) return { runs: all.map((r) => r.run), needed: e.check.runs };
    const keys = new Set(spent.map((s) => s.key));
    const counted = all.filter((r) => { const key = this.variantOf.get(r.run.run); return !r.withheld || (key !== undefined && !keys.has(key)); });
    const left = counted.some((r) => r.withheld && KEPT.has(r.run.outcome));
    for (const { by } of spent) why.push(`${e.check.check}'s held-out variant ${by.n} is spent: call ${by.call} of ${sessionOf(by.session)} reached it, so its runs count neither way`);
    if (!left) why.push(`${e.check.check} is INCONCLUSIVE until a held-out variant no call of this task reached has run`);
    return { runs: counted.map((r) => r.run), needed: left ? e.check.runs : Math.max(e.check.runs ?? 1, counted.length + 1) };
  }
  /** The claims on a task this hub judges (#3229). */
  claimsOn(task: string): string[] {
    return [...this.claims.values()].flat().filter((c) => c.task === task).map((c) => c.claim);
  }
  /** Whether a check's result is carried from a key that holds a failed or overran run: it fails as the check's own would (#1018). */
  private carriedFailure(e: Entry): boolean {
    return e.outcome === 'carried' && e.group !== undefined && this.runsOn(e.group).some((s) => ['failed', 'overran'].includes(this.records.get(s.run)?.outcome ?? ''));
  }
  /** A check whose run couldn't start, its snapshot's checkout or its start refused: one missing run, naming why (#31). */
  private cantStart(e: Entry, error: unknown): void {
    const run = `run:${ulid(this.o.now())}`;
    this.records.set(run, missingRun(run, DEFINITION, `${e.check.check} couldn't start: ${error instanceof Error ? error.message : String(error)}`));
    e.runs.push(run);
  }
  /** The commit a claim's checks run on: its snapshot, once taken (#1537: what its review reads the diff to). */
  snapshotOf(claim: string): string | undefined { return this.claimOf(claim)?.snapshot; }
  /**
   * The call that asks you a requirement whose oracle is you (#1345), and once it closes your answer, or `unanswered`
   * when it took its default: the claim's verdict reads them from now on. Whether the claim and the requirement were found.
   */
  answered(claim: string, req: string, ask: string, answer?: 'PASS' | 'FAIL' | 'unanswered'): boolean {
    const q = this.claimOf(claim)?.requirements.find((r) => r.req === req && r.oracle === 'person');
    if (!q) return false;
    q.ask = ask;
    if (answer) q.answer = answer;
    return true;
  }
  private claimOf(claim: string): Claim | undefined {
    for (const list of this.claims.values()) { const c = list.find((x) => x.claim === claim); if (c) return c; }
    return undefined;
  }

  private expectedMs(check: string): Promise<number | null> {
    return expectedMs((query, params) => this.o.raw(query, params), check);
  }

  /**
   * A claim made at a stop: its snapshot and checkout, its checks taken in turn for the fast lane, the rest left to
   * the slow lane. Resolves once the fast lane has ended or the hold has, with the claim's checks as they stand.
   */
  async stop(r: { session: string; claim: string; task: string; cwd: string; base: string; requirements: ClaimRequirement[]; checks: ClaimCheck[]; stopAt: number; definition?: DefinitionState; joins?: boolean; state?: StatePin; host?: string }): Promise<{ fast: string[]; slow: string[]; snapshot: string; readyAt: number; budgetCost: string[]; changed: boolean }> {
    if (r.host) return stopOnHost({ claims: this.claims, definition: (c, d, s) => this.definitionEntry(c, d, s), cantStart: (e, error) => this.cantStart(e, error), o: this.o, readMs: Math.max(READ_FLOOR_MS, (r.stopAt + this.o.hold_ms - this.o.now()) / 2) }, { ...r, host: r.host });
    // The snapshot and the checkout share one budget (#31): past it the claim is INCONCLUSIVE, naming the reason and
    // the count of untracked files, and none of its checks runs, in the live worktree or anywhere.
    const known = this.o.known ? await this.o.known(r.task) : [];
    const budget = this.o.checkouts().budget();
    // What its keys' stems name (#1018), read beside the snapshot and checkout where it can be: its repo, once per
    // worktree; the installs its checkouts clone from the worktree; the names of the files its checkout holds; and the
    // readings of the programs its checks' commands name, each taken once when first asked for (#2060).
    const repo = this.repoOf(r.cwd);
    let installs: Promise<string> | undefined;
    // Read beside the snapshot, from the same worktree: whose checks count turns on what the claim changed (#33).
    const changes = changesOf(r.cwd, r.base, Math.max(READ_FLOOR_MS, (r.stopAt + this.o.hold_ms - this.o.now()) / 2));
    let snapshot = r.base;
    // Compared by tree: a snapshot of a dirty folder is a new commit even when its files are the last one's.
    let tree: string | undefined;
    let checkout: string | null = null;
    // Read before deciding on a claim that may take no checkout, so no await stands between that decision and the carry (#2699).
    let listed: Changes | undefined;
    // Hooks cannot see an outside edit (#2078). Read the tree and HEAD under the snapshot budget before deciding
    // whether results already ended on this tree can carry without a checkout (#82).
    // The result a check carries (#82): the newest that ended on an older claim of the same tree, pinned to the same
    // commit, and not a prerequisite's. Asked before the checkout and again by the carry itself.
    const carriedFrom = (from: Claim[], t: string | undefined, c: ClaimCheck): Entry | undefined => t === undefined || this.o.plant === 'empty-commit-run-alone' ? undefined
      : from.filter((o) => o.tree === t).reverse().map((o) => o.entries.get(c.check)).find((e) => ended(e) && e?.check.commit === c.commit && e?.check.prerequisite === undefined);
    // What a workspace's checks read is one of their inputs: another reading on the same tree is new work (#67).
    const stated = (t: string | undefined): string | undefined => (t !== undefined && r.state?.digests.length ? sha256Hex(new TextEncoder().encode(`${t}\n${r.state.digests.join('\n')}`)) : t);
    // A claim with no check to run yet, its definition still to come, takes no snapshot: nothing would run on it.
    if (r.checks.length || r.joins) {
      try {
        installs = installsOf(r.cwd);
        // Both setup tasks belong to the lane: a dependency read rejecting while git runs must be caught too.
        const [taken] = await Promise.all([this.o.checkouts().snapshot(r.cwd, budget), installs]);
        ({ commit: snapshot, tree } = taken);
        tree = stated(tree);
        // The snapshot's deterministic commit pins both tree and HEAD; tree alone would reuse the wrong parent.
        const others = () => (this.claims.get(r.session) ?? []).filter((c) => c.claim !== r.claim);
        // Whatever tool calls the turn made, no checkout is made when the carry below would run nothing (#2699): the last
        // claim has this tree and HEAD, and every check carries a result that ended on a claim of this tree or is a
        // prerequisite, which runs nothing in a checkout.
        const runsNothing = (before: Claim[]) => !r.joins && tree !== undefined && before.at(-1)?.tree === tree && before.at(-1)?.snapshot === snapshot
          && r.checks.every((c) => c.prerequisite !== undefined || carriedFrom(before, tree, c) !== undefined);
        // Only such a claim waits for what it changed; any other's checkout starts beside that read. A sibling claim
        // may land meanwhile, so the claims are read again after it.
        if (runsNothing(others())) listed = await changes;
        const reuse = listed !== undefined && runsNothing(others());
        if (!reuse) {
          checkout = (await this.o.checkouts().checkout({ worktree: r.cwd, commit: snapshot, dependencies: DEPENDENCIES, runs: [r.claim], budget })).dir;
          if (r.state) await hold(checkout, r.state.files);
        }
      } catch (error) {
        if (!(error instanceof OverBudget)) throw error;
        await this.o.invalid(r.claim, snapshot, error.message, 'INCONCLUSIVE');
        return { fast: [], slow: [], snapshot, readyAt: this.o.now(), budgetCost: [], changed: false };
      }
    }
    const readyAt = this.o.now();
    if (checkout && r.checks.some((c) => c.depth === 'journey')) await this.o.startsAtClaim?.(checkout, r.session, r.cwd);
    this.forgotten.delete(r.session);
    const older = (this.claims.get(r.session) ?? []).filter((c) => c.claim !== r.claim);
    // At the lock, the definition's checks join the claim's early run (#322): the claim is the one the spec's checks ran for.
    const joined = r.joins ? this.claimOf(r.claim) : undefined;
    const held = checkout === null ? null : Promise.resolve({ dir: checkout, commit: snapshot });
    const facts = installs && checkout !== null ? { installs, names: namesOf(checkout), programs: new Map<string, string>() } : null;
    const claim: Claim = joined ?? { claim: r.claim, session: r.session, task: r.task, cwd: r.cwd, base: r.base, snapshot, tree, checkout: held, requirements: r.requirements, entries: new Map(),
      repo, installs: facts?.installs ?? Promise.resolve(''), names: facts?.names ?? Promise.resolve(''), programs: facts?.programs ?? new Map(), state: r.state, changes: listed ?? await changes };
    const last = older.at(-1)?.tree;
    const changed = r.checks.length > 0 && (tree === undefined || last === undefined || tree !== last);
    claim.ready = false;
    claim.known = known;
    if (joined) {
      joined.requirements = r.requirements;
      joined.entries.delete(DEFINITION);
      joined.snapshot = snapshot;
      joined.tree = tree;
      joined.checkout = held ?? joined.checkout;
      if (facts) Object.assign(joined, facts);
      joined.state = r.state;
      joined.changes = await changes;
      this.lockWaits.get(r.claim)?.();
    }
    this.claims.set(r.session, [...older, claim]);
    const definition = r.definition ?? 'locked';
    this.definitionEntry(claim, definition, snapshot);
    // Older claims' queued places for the same check give way to this one: the newest snapshot wins the queue. A stop
    // claims once per open task, each reaching here when its own snapshot is done, so an older claim arriving after a
    // newer one gives way to it, never the other way round.
    const superseded = new Set(older.filter((o) => o.claim > r.claim).flatMap((o) => [...o.entries.keys()]));
    for (const c of r.checks) {
      if (superseded.has(c.check)) continue;
      const key = `${r.session}\0${c.check}`;
      const queued = this.queue.get(key);
      this.queue.replaced(key, r.claim);
      if (queued) {
        queued.stale = true;
        this.leftQueue(queued, { replaced_by: snapshot });
        const owner = older.find((o) => o.claim === queued.claim);
        if (owner) this.cleanup(owner);
      }
      // Outdated only by a snapshot that changed the inputs: the same tree carries the run (#45).
      for (const o of older.filter((x) => x.claim < r.claim)) { const e = o.entries.get(c.check); if (e) { e.stale = true; if (changed) e.newer ??= r.claim; } }
    }
    // A snapshot that changed no check's inputs reuses results and runs nothing (#82; design: Held time is counted):
    // each check that ended on an older claim of the same tree carries the newest such result to this one. Release
    // checks have another input, the main line, so their pinned commit must match too; an ordinary run never substitutes.
    // Read at once, as the decision read them on a claim that took no checkout: a prerequisite's append below awaits, and
    // an older entry run again meanwhile (#67) would otherwise leave a check to run with no checkout (#2699).
    const carries = new Map(r.checks.map((c) => { const e = changed ? undefined : carriedFrom(older, tree, c); return [c.check, e && { ...e, runs: [...e.runs] }] as const; }));
    const toRun: ClaimCheck[] = [];
    for (const c of r.checks) {
      if (c.prerequisite) {
        const { outcome, cause } = c.prerequisite;
        const ts = this.o.now(), run = `run:${ulid(ts)}`;
        const commit = c.commit && /^[0-9a-f]{40}$/.test(c.commit) ? c.commit : snapshot;
        // Record the attempt too: the receipt reads runs, and nothing absent may look like a pass. No tests ran.
        await this.o.append(this.o.core, { v: 1, id: ulid(ts), kind: 'run.started', ts, subject: run, data: { run, check: c.check, claim: r.claim, commit } });
        await this.o.append(this.o.core, { v: 1, id: ulid(ts), kind: 'run.finished', ts, subject: run, data: {
          run, check: c.check, outcome, tests_run: 0, passed: 0, runs: 0, evidence: [], assertion: null, expected: null, actual: null, step: null,
          points_to: null, findings: [outcome === 'missing' ? `${cause}, owner you` : cause], environment: `${process.platform}-${process.arch}`,
        } });
        const record = missingRun(run, DEFINITION, cause);
        this.records.set(run, { ...record, outcome, failures: record.failures.map((f) => ({ ...f, test: outcome === 'failed' ? `${c.check}: ${cause}` : c.check })) });
        claim.entries.set(c.check, { check: c, claim: r.claim, commit, lane: 'slow', runs: [run], base: null, outcome, running: false, stale: false });
        continue;
      }
      const carried = carries.get(c.check);
      if (!carried) { toRun.push(c); continue; }
      const { newer: _newer, ...kept } = carried;
      claim.entries.set(c.check, { ...kept, check: c, claim: r.claim, runs: [...carried.runs], stale: false });
    }
    // The fast lane: on_base fails first, then the rest, each group shortest first, ties in the definition's order.
    const timed = await Promise.all(toRun.map(async (c, i) => ({ c, i, ms: (c.expected_ms ?? (await this.expectedMs(c.check)) ?? 0) + (checkout && c.depth === 'journey' ? (await this.o.stackStart?.(checkout, r.cwd)) ?? 0 : 0) })));
    timed.sort((a, b) => (a.c.on_base === 'fails' ? 0 : 1) - (b.c.on_base === 'fails' ? 0 : 1) || a.ms - b.ms || a.i - b.i);
    const free = Array.from({ length: Math.max(0, this.o.slots().free) }, () => readyAt);
    const budgetEnd = r.stopAt + this.o.budget_ms;
    const fast: { c: ClaimCheck; ms: number }[] = [];
    const slow: ClaimCheck[] = [];
    // The checks the budget left to the slow lane that the hold alone would have run: known only once a check has a time.
    const budgetCost: string[] = [];
    const holdFree = [...free];
    for (const t of timed) {
      // A check pinned to a commit of its own runs in the slow lane, and only once per commit (#325).
      if (t.c.commit) {
        const ran = this.pinned.get(`${t.c.commit}\0${t.c.check}\0${claim.base}`);
        if (ran) claim.entries.set(t.c.check, { check: t.c, claim: r.claim, commit: t.c.commit, lane: 'slow', runs: [ran.run], base: ran.base, ...(ran.baseFrom ? { baseFrom: ran.baseFrom } : {}), outcome: ran.outcome, running: false, stale: false });
        else slow.push(t.c);
        continue;
      }
      free.sort((a, b) => a - b);
      holdFree.sort((a, b) => a - b);
      const start = free[0] ?? Infinity;
      const inHold = (holdFree[0] ?? Infinity) + t.ms <= r.stopAt + this.o.hold_ms;
      if (inHold) holdFree[0]! += t.ms;
      if (start + t.ms <= budgetEnd) { free[0] = start + t.ms; fast.push(t); } else {
        slow.push(t.c);
        if (inHold) budgetCost.push(t.c.check);
      }
    }
    // A claim whose definition is still to lock waits for the lock within the hold (#322; design: Timing and cost), and
    // no longer once a fast check has failed, since the FAIL goes back at once.
    let unlocked: (() => void) | undefined;
    const lockWait = definition === 'waiting' ? new Promise<void>((done) => { unlocked = done; this.lockWaits.set(r.claim, done); }) : undefined;
    const runs = fast.map(async ({ c, ms }) => {
      const e: Entry = { check: c, claim: r.claim, commit: snapshot, lane: 'fast', runs: [], base: null, outcome: null, running: true, stale: false, ends: this.o.now() + ms };
      claim.entries.set(c.check, e);
      try {
        // A key whose result is known is read as carried (#1018); one another session's run is going on is waited for.
        for (let read = await this.carry(claim, e, checkout!); read !== 'carried'; read = await this.carry(claim, e, checkout!)) {
          if (read === null) {
            await this.runOwn(claim, e, checkout!, 'fast', ms || null);
            break;
          }
          await read.wait;
        }
        await this.onBase(claim, e);
      } catch (error) {
        e.outcome = 'missing';
        // A run that never started is missing, named, so the check is BLOCKED, never pending with no run to come.
        if (!e.runs.length) this.cantStart(e, error);
      } finally {
        e.running = false;
      }
      // A result carried from another session's failed run fails as the check's own would.
      if (e.outcome === 'failed' || e.outcome === 'overran' || this.carriedFailure(e) || this.hides(claim, e)) unlocked?.();
      await this.o.judged?.(r.claim);
      await e.readings;
    });
    for (const c of slow) claim.entries.set(c.check, { check: c, claim: r.claim, commit: c.commit ?? snapshot, lane: 'slow', runs: [], base: null, outcome: null, running: false, stale: superseded.has(c.check) });
    claim.ready = true;
    // Either side of the handoff may arrive first: the reply or the fast lane's last result. Never await the runs
    // in the reply, and never lose the reply when the hold ends before they do (#2075).
    void Promise.allSettled(runs).then(async () => {
      const end = this.turnEnds.get(r.claim);
      if (end) await this.queueSlow(r.claim, end);
    }).catch(() => undefined).finally(() => this.cleanup(claim));
    // The hold replies once: when every admitted check has ended, and the lock has landed or a check failed, or when the hold ends.
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([Promise.allSettled([...runs, ...(lockWait ? [lockWait] : [])]), new Promise<void>((done) => { timer = setTimeout(done, Math.max(0, r.stopAt + this.o.hold_ms - this.o.now())); })]).finally(() => clearTimeout(timer));
    if (lockWait) void lockWait.then(() => { if (this.lockWaits.get(r.claim) === unlocked) this.lockWaits.delete(r.claim); });
    return { fast: fast.map((f) => f.c.check), slow: slow.map((c) => c.check), snapshot, readyAt, budgetCost, changed };
  }

  // A definition still to lock stands as a pending check, so the claim never passes on the spec alone; one held by a
  // cause outside the code, such as the plan window at your reserve, as a check missing it, so the claim is BLOCKED.
  private definitionEntry(claim: Claim, definition: DefinitionState, snapshot: string): void {
    if (definition === 'locked') return;
    const check: ClaimCheck = { check: DEFINITION, approved: null, command: DEFINITION, covers: [], depth: 'unit', on_base: 'passes', asserts: [], holds: false };
    if (definition === 'pending' || definition === 'waiting') claim.entries.set(DEFINITION, { check, claim: claim.claim, commit: snapshot, lane: 'fast', runs: [], base: null, outcome: null, running: true, stale: false });
    else {
      const run = `run:${DEFINITION}:${claim.claim.replace(/^claim:/, '')}`;
      this.records.set(run, missingRun(run, DEFINITION, definition.blocked));
      claim.entries.set(DEFINITION, { check, claim: claim.claim, commit: snapshot, lane: 'fast', runs: [run], base: null, outcome: 'missing', running: false, stale: false });
    }
  }
  /**
   * A journey's uncounted run has one more on the same snapshot, on a stack started with no kept product (#580): when
   * that one serves another tree too, the run is missing, so its check is BLOCKED.
   */
  private async retried(c: Claim, e: Entry, cwd: string, outcome: string): Promise<string> {
    if (outcome !== 'uncounted' || e.stale || e.check.depth !== 'journey') return outcome;
    const run = this.begun(e, await this.o.start({ claim: e.claim, check: e.check.check, approved: e.check.approved, command: e.check.command, commit: e.commit, cwd, lane: e.lane, expected_ms: null, deadline_ms: e.check.deadline_ms ?? null, ...stackOf(c, e.check, { fresh: true }), memory: await this.admitted(e.check) }));
    e.runs.push(run);
    return this.o.ended(run);
  }
  /** Whether a claim in the worktree has a journey still to end: its warm stack isn't the pool's to reclaim (#580). */
  pendingIn(worktree: string): boolean {
    return [...this.claims.values()].flat().some((c) => c.cwd === worktree && [...c.entries.values()].some((e) => e.check.depth === 'journey' && !e.stale && (e.outcome === null || e.running)));
  }
  /** The claim's checkout: the one it holds, or a new one of its snapshot once the last has gone. */
  private checkoutOf(c: Claim): Promise<TempCheckout> {
    c.checkout ??= this.o.checkouts().checkout({ worktree: c.cwd, commit: c.snapshot, dependencies: DEPENDENCIES, runs: [c.claim] })
      .then(async (t) => { if (c.state) await hold(t.dir, c.state.files); return t; });
    return c.checkout;
  }
  /**
   * A fix check that passed on the snapshot runs on the merge base, in a temporary checkout from the service (#31), and so
   * does a spec check that failed there (#33: an inherited failure),
   * through the same command check kind, with the files its run read under the test, fixture and script folders taken
   * from the snapshot (#875); its record is what the verdict engine judges the fix by: passing there, or failing off
   * the assertions it names, makes the claim INVALID. A base run that can't be made is no run on the base, which
   * the engine names the same way; what the hub's stopping cuts short says nothing.
   *
   * On a base with nothing to start, the surface the check declares gets the service's stand-in (#874), a program that
   * does nothing: a service or page the run reaches at DEEP_SURFACE_URL, a command on its PATH by name, a module in the
   * checkout. Passing there is INVALID as passing on the base is; failing there records the stand-in's hash in the
   * requirement's `stand_in`.
   */
  private async onBase(c: Claim, e: Entry): Promise<void> {
    // A fix check runs there once it passed, to prove the fix; a spec check once it failed, on its own run or one carried
    // from another session's, so a failure the merge base shares reads as inherited, BLOCKED, never as the claim's own
    // FAIL (design: How runs become one of five verdicts).
    await this.unsilence(c, e);
    const outcome = this.carriedFailure(e) ? 'failed' : e.outcome;
    if (outcome !== (e.check.on_base === 'fails' ? 'passed' : e.check.source === 'spec' ? 'failed' : null) || e.check.document !== undefined || e.check.review) return;
    const check = e.check.check;
    const token = `${e.claim} ${check} base`;
    const surface = this.o.plant === 'stand-in-surface-dropped' ? null : e.check.surface ?? null;
    // The base run's key (#1018): the merge base and the check's own files, as the claim's snapshot holds them. A base
    // run on an equal key that ended as a run is read as carried; one going is waited for, and if it ends as no run
    // this check's base runs on its own.
    let key: RunKey;
    let shared: boolean;
    try {
      const { dir } = await this.checkoutOf(c);
      shared = !this.onStack(e, dir);
      const stem = await this.stemOf(c, e, c.base, dir);
      const paths = [...new Set(this.ownOf(e))].sort();
      key = { check, stem, dir, claim: c.claim, session: sessionOf(c.session), base: true, withheld: false, id: keyId(stem, paths, await contents(dir, paths, check)), paths };
    } catch {
      return;
    }
    if (shared) await this.shared.fetch(check, key.id!, this.take);
    while (shared) {
      const from = this.runsOn(`${check}\0${key.id!}`).find((x) => x.session !== key.session && ON_BASE.has(this.records.get(x.run)?.outcome ?? ''));
      if (from && await this.keptAll([from])) {
        e.base = from.run;
        e.baseFrom = from;
        e.readings = Promise.all([e.readings, this.readings.saved(c.repo, sessionOf(c.session), [from])]).then(() => undefined);
        return;
      }
      const going = this.going.get(key.id!);
      if (!going || going.session === key.session) break;
      await this.readings.waited(c.repo, going);
    }
    let ran = (): void => undefined;
    if (shared) this.goingOn(key.id!, key.session, new Promise<void>((done) => { ran = done; }));
    try {
      const surfaces = surface ? [{ ...surface, check } as DeclaredSurface] : [];
      const base = await this.o.checkouts().baseCheckout({ worktree: c.cwd, onto: c.base, claim: c.snapshot, own: this.ownOf(e), dependencies: DEPENDENCIES, surfaces, runs: [token] });
      try {
        if (c.state) await hold(base.dir, c.state.pinned);
        const standIn = base.standIns.find((s) => s.check === check);
        const reach = standIn?.port ? { env: { DEEP_SURFACE_URL: `http://127.0.0.1:${standIn.port}` }, hosts: [`127.0.0.1:${standIn.port}`] }
          : standIn?.bin ? { standIns: [basename(standIn.bin)] } : {};
        const run = await this.o.start({ claim: e.claim, check, approved: e.check.approved, command: e.check.command, commit: base.commit, cwd: base.dir, lane: e.lane, expected_ms: null, deadline_ms: e.check.deadline_ms ?? null, ...reach, ...stackOf(c, e.check, { base: true }), ...(shared && !this.onStack(e, base.dir) ? { key } : {}), memory: await this.admitted(e.check) });
        e.base = run;
        e.baseFrom = { run, claim: c.claim, session: key.session, withheld: false };
        if (standIn) e.standIn = standIn;
        const outcome = await this.o.ended(run);
        if (standIn && surface && e.check.req && (outcome === 'failed' || outcome === 'overran') && this.o.plant !== 'stand-in-unrecorded') {
          await this.o.stoodIn({ task: c.task, req: e.check.req, surface, hash: standIn.hash });
        }
      } finally {
        await this.o.checkouts().ended(base, token);
      }
    } catch {
      if (this.o.stopping()) e.outcome = 'stopped';
    } finally {
      ran();
    }
  }

  private bareOf(c: Claim, e: Entry): BareJudged | undefined {
    return e.bare && judgedBare(e.check.check, e.bare, this.records.get(e.bare.run) ?? missingRun(e.bare.run, DEFINITION, `${e.check.check}'s run without the claim's silencing directives left no record`), c.known ?? [], this.o.now());
  }
  private hides(c: Claim, e: Entry): boolean {
    return (this.bareOf(c, e)?.counts ?? null) !== null;
  }
  private async unsilence(c: Claim, e: Entry): Promise<void> {
    const check = e.check;
    if (e.bare || e.outcome !== 'passed' || check.check === DEFINITION || check.commit || check.review || check.document !== undefined || check.timing || check.depth === 'journey' || !this.o.silencers) return;
    const token = `${e.claim} ${check.check} bare`;
    let t: TempCheckout | undefined;
    try {
      const { dir } = await this.checkoutOf(c);
      if (c.silencers?.dir !== dir) c.silencers = { dir, of: this.o.silencers.added({ worktree: c.cwd, onto: c.base, commit: c.snapshot, dir }) };
      const mine = (await c.silencers.of)(check.command);
      if (!mine.length) return;
      t = await this.o.checkouts().checkout({ worktree: c.cwd, commit: c.snapshot, dependencies: DEPENDENCIES, runs: [token] });
      if (c.state) await hold(t.dir, c.state.files);
      await this.o.silencers.bare(t.dir, mine);
      const run = await this.o.start({ claim: e.claim, check: check.check, approved: check.approved, command: check.command, commit: e.commit, cwd: t.dir, lane: e.lane, expected_ms: null, deadline_ms: check.deadline_ms ?? null, ...(check.references ? { references: check.references } : {}), memory: await this.admitted(check) });
      e.bare = { run, mine, dir: t.dir };
      await this.o.ended(run);
      if (!this.records.has(run)) throw Error(`${run} left no record`);
    } catch (error) {
      const run = `run:${ulid(this.o.now())}`;
      this.records.set(run, missingRun(run, DEFINITION, `${check.check} never ran without the silencing directives the claim added: ${error instanceof Error ? error.message : String(error)}`));
      e.bare = { run, mine: e.bare?.mine ?? [], dir: e.bare?.dir ?? '' };
    } finally {
      if (t) await this.o.checkouts().ended(t, token).catch(() => undefined);
    }
  }
  /**
   * A workspace's drift (#67): these checks of a claim run again on its commit, on the readings now, and the others
   * keep their results; the claim's verdict is made again from them. False for a claim this runner no longer holds,
   * as after a restart, or a check it doesn't.
   */
  rerun(claim: string, checks: readonly string[], state: StatePin): boolean {
    const c = this.claimOf(claim);
    const entries = checks.flatMap((check) => { const e = c?.entries.get(check); return e ? [e] : []; });
    if (!c || entries.length !== checks.length) return false;
    c.state = state;
    // A run on the new reading is no run of the old one's key (#1018): its runs no longer count for the check.
    // A timing check's run under load on the old reading was set aside for that reading; the new one gets its own (#352).
    for (const e of entries) { e.runs = []; e.outcome = null; e.running = true; delete e.group; delete e.variants; delete e.loaded; delete e.slept; delete e.bare; }
    void (async () => {
      await Promise.all(entries.map(async (e) => {
        try {
          const { dir } = await this.checkoutOf(c);
          await hold(dir, state.files);
          const start = async () => this.begun(e, await this.o.start({ claim: c.claim, check: e.check.check, approved: e.check.approved, command: e.check.command, commit: e.commit, cwd: dir, lane: 'slow', expected_ms: null, deadline_ms: e.check.deadline_ms ?? null, ...(e.check.references ? { references: e.check.references } : {}), ...stackOf(c, e.check), memory: await this.admitted(e.check) }));
          const run = await start();
          e.runs.push(run);
          const ended = await this.retried(c, e, dir, await this.o.ended(run));
          e.outcome = await this.alone(e, e.runs.at(-1)!, ended, start);
          // Its held-out variants run again on the new reading too.
          if (KEPT.has(e.outcome)) await this.variants(c, e, undefined, 'slow');
          await this.unsilence(c, e);
        } catch (error) {
          e.outcome = 'missing';
          if (!e.runs.length) this.cantStart(e, error);
        } finally {
          e.running = false;
          this.pump();
        }
      }));
      await this.o.judged?.(c.claim);
      this.cleanup(c);
    })();
    return true;
  }

  /** What a check's newest run of the claim printed, its error output first, cut to its last 2,000 characters when it was recorded. */
  outputOf(claim: string, check: string): string {
    const run = this.claimOf(claim)?.entries.get(check)?.runs.at(-1);
    return (run ? this.records.get(run)?.output.stdout : undefined) ?? '';
  }
  /** The claim's checks as they stand: each check's result as the verdict engine judges its runs, whether it can send the claim back, and the slow checks still to start. */
  standing(claim: string): { check: string; lane: 'fast' | 'slow'; result: Result; stale: boolean; holds: boolean; covers: string[] }[] {
    const c = this.claimOf(claim);
    if (!c) return [];
    const v = this.verdictOf(claim);
    return [...c.entries.values()].map((e) => ({ check: e.check.check, lane: e.lane, result: v?.checks.find((x) => x.check === e.check.check)?.outcome ?? 'pending', stale: e.stale, holds: e.check.holds !== false, covers: [...e.check.covers] }));
  }

  /**
   * A stop's reply let the turn end: once its fast lane has ended with none FAIL or INVALID, its slow checks take
   * their queued places, each the place an older snapshot's held for the same check; a reply that keeps the agent
   * working starts none of them. A looping session's are held there instead (#965) until the loop pauses for them:
   * its next automatic prompt can't come before a check would end, counting its queue wait and expected time, by the
   * wake-up's or cron job's due time, or the grace window for a prompt no fact foresees. Background work holds them
   * until it ends, at most 30 minutes from this stop (#907). A stop that isn't looping, or one after a claim in its turn
   * or your words, starts them and the session's held ones. Resolves once its places are queued or held, and those
   * that wait recorded: it never waits for a run to start (#3562).
   */
  async turnEnded(claim: string | null, background: string[] = [], stopAt = this.o.now(), reading?: LoopReading): Promise<void> {
    const session = reading?.session ?? (claim ? this.claimOf(claim)?.session : undefined);
    if (!session) return;
    const end = { session, background, stopAt, repliedAt: this.o.now(), reading };
    if (claim) this.turnEnds.set(claim, end);
    await this.queueSlow(claim, end);
  }
  private async queueSlow(claim: string | null, end: TurnEnd): Promise<void> {
    const c = claim ? this.claimOf(claim) : undefined;
    if (claim) {
      // The definition placeholder is not a running check: spec checks still run while it drafts.
      if (!c?.ready || [...c.entries.values()].some((e) => e.check.check !== DEFINITION && e.lane === 'fast' && (e.running || e.waiting))) return;
      const fast = this.standing(claim).filter((e) => e.check !== DEFINITION && e.lane === 'fast');
      if (fast.some((e) => e.result === 'pending')) return;
      if (fast.some((e) => e.result === 'FAIL' || e.result === 'INVALID')) { this.turnEnds.delete(claim); return; }
    }
    const plant = this.o.plant;
    const { session, background, stopAt, repliedAt, reading } = end;
    const loop = { origin: reading?.origin, due: reading?.due ?? null, background, starter: reading?.starter ?? null };
    const slow = c ? [...c.entries.values()].filter((e) => e.lane === 'slow' && !e.runs.length && !e.running && !e.waiting && !e.group && !e.stale) : [];
    const looping = AUTOMATIC.has(loop.origin ?? '') && plant !== 'starts-on-every-green-stop';
    const starter = loop.starter === 'claim' && plant === 'holds-claim-stop-for-loop' ? null : loop.starter;
    const writes: Promise<void>[] = [];
    const person = loop.origin === 'person' || loop.origin === 'app' || reading?.starter === 'answer';
    for (const e of slow) e.personOpened = person;
    if ((!looping && !loop.background.length) || starter) {
      const by: StartedBy = starter ?? (loop.origin === 'person' || loop.origin === 'app' ? 'words' : 'loop_paused');
      for (const e of slow) this.place(session, e, by, writes);
      this.release(session, () => true, by, writes);
    } else if (loop.background.length) {
      for (const e of slow) this.hold(session, e, 'background', `${loop.background.join(', ')} in the background`, writes);
      // A newer stop that takes the place gets 30 minutes of its own; the planted wrong programs keep the first stop's, or none.
      if (plant !== 'holds-background-without-limit' && !(plant === 'caps-from-first-stop' && this.caps.has(session))) this.caps.set(session, stopAt + BACKGROUND_MS);
    } else {
      const now = this.o.now();
      const unforeseen = !loop.due && UNFORESEEN.has(loop.origin ?? '');
      const next = loop.due ? loop.due.at : unforeseen ? repliedAt + GRACE_MS : Infinity;
      const free = await this.slotTimes(now);
      const timed = await Promise.all(slow.map(async (e) => ({ e, ms: e.check.expected_ms ?? (await this.expectedMs(e.check.check)) ?? 0 })));
      // Finish every queue-time read before placing any check: a prompt, newer reply or joining definition
      // can intervene, but placement and consuming the turn-end reading must be one synchronous step.
      if (claim && (this.turnEnds.get(claim) !== end || !c?.ready)) return;
      for (const { e, ms } of timed) {
        free.sort((a, b) => a - b);
        const start = free[0] ?? Infinity;
        if (start + ms <= next && plant !== 'holds-every-loop-check') {
          free[0] = start + ms;
          this.place(session, e, 'loop_paused', writes);
        } else this.hold(session, e, unforeseen ? 'grace' : 'due', loop.due?.what ?? 'no prompt foreseen', writes);
      }
      if (unforeseen && plant !== 'no-grace-window' && [...this.heldOf(session)].some((h) => h.why === 'grace')) this.graces.set(session, repliedAt + GRACE_MS);
    }
    if (claim) this.turnEnds.delete(claim);
    this.pump(writes);
    await Promise.all(writes);
    // A late fast lane does not restart the reply's grace window or the stop's background cap.
    this.tick();
  }
  /** A claim's slow checks as they were declared, each with the deadline a hold is measured by; null when it has none. */
  slowDeadlines(claim: string): { check: string; deadline_ms: number | null }[] {
    const c = this.claimOf(claim);
    return c ? [...c.entries.values()].filter((e) => e.lane === 'slow' && !e.stale).map((e) => ({ check: e.check.check, deadline_ms: e.check.deadline_ms ?? e.check.expected_ms ?? null })) : [];
  }
  /** A claim's slow checks not started yet, for want of a CPU slot. */
  slowUnstarted(claim: string): string[] {
    const c = this.claimOf(claim);
    return c ? [...c.entries.values()].filter((e) => e.lane === 'slow' && !e.stale && !e.running && !e.waiting && !e.group && !e.runs.length).map((e) => e.check.check) : [];
  }
  /** A claim's slow checks the pump has taken whose first run is still to start (#3562): the record holds no run of them yet. */
  slowStarting(claim: string): string[] {
    const c = this.claimOf(claim);
    return c ? [...c.entries.values()].filter((e) => e.lane === 'slow' && !e.stale && e.running && !e.runs.length && !e.group).map((e) => e.check.check) : [];
  }
  /** A claim's slow checks held in their places, for its session's loop or its background work (#965, #907): no stop is held for them. */
  slowHeld(claim: string): string[] {
    return [...this.holding.values()].filter((h) => h.entry.claim === claim).map((h) => h.entry.check.check);
  }
  /** A claim's slow checks as they stand: whether any is still to end, and each that failed. One a newer claim outdated counts for neither, nor one `besides` names. */
  slowStanding(claim: string, besides: readonly string[] = []): { pending: boolean; failed: string[] } {
    const slow = this.standing(claim).filter((c) => c.lane === 'slow' && !c.stale && !besides.includes(c.check));
    return { pending: slow.some((c) => c.result === 'pending'), failed: slow.filter((c) => c.result === 'FAIL' || c.result === 'BLOCKED').map((c) => `${c.check} ${c.result}`) };
  }
  /** Resolves once none of a claim's slow checks is running or queued. */
  async slowEnded(claim: string, until: number): Promise<void> {
    while (Date.now() < until) {
      const c = this.claimOf(claim);
      if (!c || ![...c.entries.values()].some((e) => e.lane === 'slow' && !e.stale && e.outcome === null)) return;
      await new Promise((done) => setTimeout(done, 100));
    }
  }
  /** When each CPU slot is expected to free, from now: the free ones now, then the runs going, then the queue's checks in turn. */
  private async slotTimes(now: number): Promise<number[]> {
    const going = [...this.claims.values()].flat().flatMap((c) => [...c.entries.values()]).filter((e) => e.running && e.ends !== undefined).map((e) => Math.max(now, e.ends!));
    const free = [...Array.from({ length: Math.max(0, this.o.slots().free) }, () => now), ...going];
    for (const [, e] of this.queue.inStartOrder()) {
      free.sort((a, b) => a - b);
      if (free.length) free[0]! += e.check.expected_ms ?? (await this.expectedMs(e.check.check)) ?? 0;
    }
    return free;
  }
  private *heldOf(session: string): Iterable<Held> {
    for (const [key, h] of this.holding) if (key.startsWith(`${session}\0`)) yield h;
  }
  /** A slow check takes its queued place; the held place an older snapshot had for it starts now, by `by`. */
  private place(session: string, e: Entry, by: StartedBy, writes: Promise<void>[]): void {
    const key = `${session}\0${e.check.check}`;
    const older = this.holding.get(key);
    if (older) {
      this.holding.delete(key);
      writes.push(this.record({ ...older.record, started_at: this.o.now(), started_by: by }, older));
    }
    this.queue.set(key, e);
  }
  /** A slow check held in its place, taking the one an older snapshot held for it, and recorded. */
  private hold(session: string, e: Entry, why: Held['why'], reason: string, writes: Promise<void>[]): void {
    const key = `${session}\0${e.check.check}`;
    const older = this.holding.get(key);
    if (older && older.record.started_at === null && older.record.replaced_by === null) writes.push(this.record({ ...older.record, replaced_by: e.commit }, older));
    const h: Held = { entry: e, why, record: { session: sessionOf(session), claim: e.claim, check: e.check.check, snapshot: e.commit, held_at: this.o.now(), reason, started_at: null, started_by: null, replaced_by: null } };
    this.holding.set(key, h);
    writes.push(this.record(h.record, h));
  }
  /** The session's held places that `which` picks start, by `by`, each taking its queued place. Returns their checks. */
  private release(session: string, which: (h: Held) => boolean, by: StartedBy, writes: Promise<void>[] = []): string[] {
    const started: string[] = [];
    for (const h of [...this.heldOf(session)]) {
      if (!which(h)) continue;
      const key = `${session}\0${h.entry.check.check}`;
      this.holding.delete(key);
      writes.push(this.record({ ...h.record, started_at: this.o.now(), started_by: by }, h));
      if (h.entry.stale || h.entry.runs.length) continue;
      this.queue.set(key, h.entry);
      started.push(h.entry.check.check);
    }
    if (![...this.heldOf(session)].some((h) => h.why === 'background')) this.caps.delete(session);
    this.pump(writes);
    return started;
  }
  /** A queued place leaves the queue: one recorded as waiting for a slot is recorded again with how it ended. */
  private leftQueue(e: Entry, ended: Pick<HeldRecord, 'replaced_by'> | Pick<HeldRecord, 'started_at' | 'started_by'>): void {
    const waiting = this.waits.get(e);
    if (!waiting) return;
    this.waits.delete(e);
    void this.record({ ...waiting, ...ended }).catch(() => undefined);
  }
  /** Appends a place's record as it now stands: the newest for its check and snapshot stands. */
  private record(record: HeldRecord, h?: Held): Promise<void> {
    if (h) h.record = record;
    const ts = this.o.now();
    return this.o.append(this.o.core, { v: 1, id: ulid(ts), kind: 'check.held', ts, subject: record.claim, data: { ...record } });
  }
  /** A prompt came: neither a grace window nor an earlier reply may start checks for this new turn. */
  prompted(session: string): void {
    this.graces.delete(session);
    for (const [claim, end] of this.turnEnds) if (end.session === session) this.turnEnds.delete(claim);
  }
  /**
   * The session is idle and its facts have emptied (#965): no background work and no cron job left, so what they held
   * starts now. A wake-up's hold waits for its prompt.
   */
  idle(session: string, facts: { background: number; crons: number }): void {
    if (facts.background || facts.crons) return;
    this.backgroundEnded(session);
    if (this.o.plant !== 'holds-every-loop-check') this.release(session, (h) => h.record.reason === 'cron', 'loop_paused');
  }
  /** The session ended, and its wake-ups and cron jobs with it: no prompt comes, so everything it held starts. */
  ended(session: string): void {
    this.graces.delete(session);
    for (const end of this.turnEnds.values()) if (end.session === session) {
      end.background = [];
      end.reading = undefined;
    }
    this.release(session, () => true, 'loop_paused');
  }
  /** The session's background work has ended: the checks it held take their queued places (#907). Returns them. */
  backgroundEnded(session: string): string[] {
    for (const end of this.turnEnds.values()) if (end.session === session) end.background = [];
    return this.release(session, (h) => h.why === 'background', 'loop_paused');
  }
  /**
   * Fires what came due on the hub's clock: background work's 30 minutes, and each grace window with no prompt in it.
   * The queue is read again too: a run's slot can still count as taken when its end is read.
   */
  timing(): boolean {
    return this.caps.size > 0 || this.graces.size > 0 || !this.queue.values().next().done;
  }
  tick(): void {
    const now = this.o.now();
    for (const [session, at] of [...this.caps]) {
      if (now < at) continue;
      this.caps.delete(session);
      const started = this.release(session, (h) => h.why === 'background', 'cap');
      if (started.length) this.o.capped?.(session, started);
    }
    for (const [session, at] of [...this.graces]) {
      if (now < at) continue;
      this.graces.delete(session);
      this.release(session, (h) => h.why === 'grace', 'loop_paused');
    }
    this.pump();
  }
  /**
   * Starts queued slow checks while a slot is free for a slow run (#3562): fewer slow checks are at work than slow runs
   * may hold slots, and a free slot is left once each of them still to start has its own. They start yours first, then
   * `on_base: fails` first, then in the order they queued, as the gate package's scheduler does (#3563). A place leaves
   * the queue only then, each before anything is awaited, so a newer snapshot takes it until it does; one left there is
   * recorded once as held for a slot, the write added to `writes`. A run going is never stopped for a newer snapshot.
   */
  private pump(writes: Promise<void>[] = []): void {
    for (const [key, e] of this.queue.inStartOrder()) {
      const working = [...this.claims.values()].flat().flatMap((c) => [...c.entries.values()]).filter((x) => x.lane === 'slow' && x.running);
      const { free, slow = Infinity } = this.o.slots();
      if (working.length >= slow || working.filter((x) => !x.runs.length && x.base === null).length >= free) break;
      this.queue.started(key);
      this.leftQueue(e, { started_at: this.o.now(), started_by: 'slot' });
      e.running = true;
      void this.runPlace(key, e);
    }
    for (const e of this.queue.values()) {
      if (this.waits.has(e)) continue;
      const waiting: HeldRecord = { session: sessionOf(this.claimOf(e.claim)!.session), claim: e.claim, check: e.check.check, snapshot: e.commit, held_at: this.o.now(), reason: SLOT_WAIT, started_at: null, started_by: null, replaced_by: null };
      this.waits.set(e, waiting);
      const write = this.record(waiting);
      void write.catch(() => undefined);
      writes.push(write);
    }
  }
  /** A place the pump took: its result read from its key, or its own run and its run on the merge base. The pump goes on each time it gives a slot up. */
  private async runPlace(key: string, e: Entry): Promise<void> {
    const c = this.claimOf(e.claim)!;
    try {
      // The slow run gets its own checkout of the snapshot: the fast lane's may be gone by now. A snapshot that can't
      // be checked out any more leaves the check missing, never passed. A check pinned to a commit gets a checkout of that
      // commit and runs once per commit (#325), never read from a key.
      const token = `${e.claim} ${e.check.check} ${e.commit}`;
      const pinned = e.check.commit ? await this.o.checkouts().checkout({ worktree: c.cwd, commit: e.check.commit, dependencies: DEPENDENCIES, runs: [token] }) : undefined;
      const { dir: cwd } = pinned ?? await this.checkoutOf(c);
      // A key whose result is known is read as carried (#1018); one another session's run is going on is waited for,
      // out of the queue, and the check takes its place again once that run has ended.
      const read = pinned ? null : await this.carry(c, e, cwd);
      if (read !== null) {
        e.running = false;
        if (read === 'carried') {
          // A fix check's base is read from its key too, or run, out of the queue's way.
          e.running = true;
          void this.onBase(c, e).finally(async () => {
            e.running = false;
            this.pump();
            await this.o.judged?.(e.claim);
            await e.readings;
            this.cleanup(c);
          });
          return;
        }
        e.waiting = true;
        void read.wait.then(() => {
          e.waiting = false;
          if (!e.stale && !this.queue.has(key)) this.queue.set(key, e);
          else this.cleanup(c);
          this.pump();
        });
        this.pump();
        return;
      }
      const expected = e.check.expected_ms ?? await this.expectedMs(e.check.check);
      e.ends = this.o.now() + (expected ?? 0);
      // Once its run has started it holds its slot, and the pump reads the free ones again.
      const own = pinned ? (async () => {
        try {
          const start = async () => this.begun(e, await this.o.start({ claim: e.claim, check: e.check.check, approved: e.check.approved, command: e.check.command, commit: e.commit, cwd, lane: 'slow', expected_ms: expected, deadline_ms: e.check.deadline_ms ?? null, ...stackOf(c, e.check), memory: await this.admitted(e.check) }));
          const id = await start();
          e.runs.push(id);
          this.pump();
          const ended = await this.retried(c, e, cwd, await this.o.ended(id));
          e.outcome = await this.alone(e, e.runs.at(-1)!, ended, start);
        } finally {
          await this.o.checkouts().ended(pinned, token).catch(() => undefined);
        }
      })() : this.runOwn(c, e, cwd, 'slow', expected, () => this.pump());
      void own.catch((error: unknown) => {
        e.outcome = 'missing';
        if (!e.runs.length) this.cantStart(e, error);
      }).then(async () => {
        await this.onBase(c, e);
        // Cache only once inheritance is known; another session must not turn an inherited BLOCKED into FAIL.
        if (pinned && (e.outcome === 'passed' || e.outcome === 'failed')) this.pinned.set(`${e.commit}\0${e.check.check}\0${c.base}`, { run: e.runs.at(-1)!, outcome: e.outcome, base: e.base, ...(e.baseFrom ? { baseFrom: e.baseFrom } : {}) });
        e.running = false;
        // Its result still reports, as that snapshot's; the readings count what outdated it (#45).
        const run = e.runs.at(-1);
        if (e.newer && run) await this.staleRun(c.session, run, e).catch(() => undefined);
        await this.o.judged?.(e.claim);
        await e.readings;
        this.pump();
        this.cleanup(c);
      });
    } catch (error) {
      e.outcome = 'missing';
      e.running = false;
      if (!e.runs.length) this.cantStart(e, error);
      this.pump();
      await this.o.judged?.(e.claim);
      this.cleanup(c);
    }
  }
  /**
   * A timing check's run that failed while the machine left under one core idle over it (#4609, as runTiming keeps it):
   * recorded with its idle and load, counted as nothing, and rerun alone once a core is idle again; that run's
   * outcome decides; one the load never let run in 30 minutes leaves the check uncounted. Only its first such run is
   * set aside. Any other outcome is the run's own.
   */
  private async alone(e: Entry, run: string, outcome: string, again: () => Promise<string>): Promise<string> {
    const machine = this.o.load, paused = e.check.timing && outcome !== 'stopped' ? afterSleep(this.o, e, run, again, LOAD_WAIT_MS, LOAD_POLL_MS) : undefined;
    if (paused || !e.check.timing || outcome !== 'failed' || !machine) return paused ?? outcome;
    const idle = this.idleOver.get(run)?.() ?? null;
    this.idleOver.delete(run);
    const { load, cores } = machine();
    if (idle === null || !setAsideUnderLoad(idle, e.loaded !== undefined || e.slept !== undefined, this.o.plant === 'counts-run-under-load' ? this.o.plant : undefined)) return outcome;
    e.loaded = { run, idle, load, cores };
    const ts = this.o.now();
    await this.o.append(this.o.core, { v: 2, id: ulid(ts), kind: 'run.under_load', ts, subject: run, data: { run, check: e.check.check, claim: e.claim, under_load: true, idle, load, cores } });
    for (const until = this.o.now() + LOAD_WAIT_MS; ;) {
      if (this.o.stopping()) return 'stopped';
      if (this.o.now() >= until) return 'uncounted';
      const over = this.o.idle?.();
      await new Promise((done) => setTimeout(done, LOAD_POLL_MS));
      if (!((over?.() ?? ONE_CORE) < ONE_CORE)) break;
    }
    const rerun = await again();
    e.runs.push(rerun);
    return this.o.ended(rerun);
  }
  private async staleRun(session: string, run: string, e: Entry): Promise<void> {
    const ts = this.o.now();
    await this.o.append(this.o.core, { v: 1, id: ulid(ts), kind: 'run.stale', ts, data: { session: sessionOf(session), run, check: e.check.check, claim: e.claim, newer_claim: e.newer! } });
  }
  /** A claim's checkout is given back to the service once no run on it is running or queued; and what its session no longer needs goes. */
  private cleanup(c: Claim): void {
    const queued = new Set(this.queue.values());
    const busy = [...c.entries.values()].some((e) => e.running || e.waiting || queued.has(e));
    if (!busy) this.giveBack(c);
    this.letGo(c.session);
  }
  private giveBack(c: Claim): void {
    const held = c.checkout;
    c.checkout = null;
    void held?.then((t) => this.o.checkouts().ended(t, c.claim)).catch(() => undefined);
  }

  /**
   * Whether a claim can still change (#1866): a run of it is going, waited for, queued or held, its turn's end or its
   * definition's lock is still to come, or an answer of yours or a workspace's drift may change the newest claim on its
   * task. In a session the core keeps, so can one still being made, one with a check the reply has yet to place, and one
   * with a held-out variant a call of the session may still reach (#3229).
   */
  private changing(c: Claim): boolean {
    const placed = new Set([...this.queue.values(), ...[...this.holding.values()].map((h) => h.entry)]);
    const entries = [...c.entries.values()];
    if (entries.some((e) => (e.running && e.check.check !== DEFINITION) || e.waiting || placed.has(e))) return true;
    if (this.lockWaits.has(c.claim) || this.turnEnds.has(c.claim) || this.unwritten.has(c.claim)) return true;
    const newest = [...this.claims.values()].flat().every((x) => x.task !== c.task || x.claim <= c.claim);
    if (newest && (c.state !== undefined || c.requirements.some((q) => q.oracle === 'person' && q.answer === undefined))) return true;
    return !this.forgotten.has(c.session) && (c.ready === false || entries.some((e) => (!e.stale && (e.running || e.outcome === null)) || (e.check.held_out?.length ?? 0) > this.spentOf(c, e).length));
  }
  /** Whether this runner still holds a claim (#1866): the core keeps what it knows of one as long. */
  holds(claim: string): boolean {
    return this.claimOf(claim) !== undefined;
  }
  /**
   * Lets go of a session's claims that can't change any more (#1866), each with the texts and the run records it alone
   * reads. While the core keeps the session, its last claim stays, with the newest on that claim's tree each check ended
   * on: what its next stop may carry (#82).
   */
  private letGo(session: string): void {
    const list = this.claims.get(session);
    if (!list) return;
    const kept = new Set(list.filter((c) => this.changing(c)));
    const last = list.at(-1)!;
    if (!this.forgotten.has(session)) {
      kept.add(last);
      const carried = new Set<string>();
      for (const c of [...list].reverse()) {
        if (last.tree === undefined || c.tree !== last.tree) continue;
        for (const [check, e] of c.entries) {
          const key = `${check}\0${e.check.commit ?? ''}`;
          if (!ended(e) || e.check.prerequisite !== undefined || carried.has(key)) continue;
          carried.add(key);
          kept.add(c);
        }
      }
    }
    if (kept.size === list.length) return;
    const gone = list.filter((c) => !kept.has(c));
    if (kept.size) this.claims.set(session, list.filter((c) => kept.has(c)));
    else { this.claims.delete(session); this.forgotten.delete(session); }
    for (const c of gone) {
      plantedKeeps(this.o.plant, 'churn-keeps-ended-claims', c.claim, c);
      this.giveBack(c);
      for (const e of c.entries.values()) for (const run of runsIn(e)) this.unkeep(run);
      this.o.settled?.(c.claim);
    }
  }
  /** A claim's verdict is being made; and, once it's written or isn't one yet, it goes if nothing can change it any more (#1866). */
  writing(claim: string): void {
    if (this.holds(claim)) this.unwritten.add(claim);
  }
  written(claim: string): void {
    this.unwritten.delete(claim);
    const c = this.claimOf(claim);
    if (c) this.letGo(c.session);
  }
  /** The core forgot the session (#1866), or its landing ended: its claims go, each once it can't change. */
  forget(session: string): void {
    this.caps.delete(session);
    this.graces.delete(session);
    // A turn's end still waiting on a fast lane that has ended places nothing any more.
    for (const [claim, end] of this.turnEnds) if (end.session === session && ![...this.claimOf(claim)?.entries.values() ?? []].some((e) => e.running || e.waiting)) this.turnEnds.delete(claim);
    if (!this.claims.has(session)) return;
    this.forgotten.add(session);
    this.letGo(session);
  }

  /**
   * Records a stop's held time and its split: each moment goes to the first reason that applies. No stop here is held
   * for its slow checks (#965: a loop's stop is held for its quick checks alone), so the fast lane runs to the reply,
   * reading its results included, and the split counts no slow hold. A question's wait comes first.
   */
  async held(r: { session: string; stop: string; claim: string | null; stopAt: number; readyAt: number; replyAt: number; questionMs: number; codeChanging: boolean; budgetCost: string[] }): Promise<void> {
    const total = Math.max(0, r.replyAt - r.stopAt);
    const question = Math.min(r.questionMs, total);
    const ready = Math.min(r.replyAt - question, r.readyAt);
    const split = { question, slow: 0, fast: Math.max(0, r.replyAt - question - ready), snapshot_start: Math.max(0, ready - r.stopAt), queue_wait: 0 };
    // Stamped at the reply: a lane that outran its hold records this later, past whatever came after the reply.
    const ts = r.replyAt;
    await this.o.append(this.o.core, {
      v: 1, id: ulid(this.o.now()), kind: 'stop.held', ts,
      data: { session: sessionOf(r.session), stop: r.stop, claim: r.claim, total, ...split, code_changing: r.codeChanging, budget_cost: r.budgetCost },
    });
  }
}
