// The hub's own gate runner (packages/hub/src/gate-runner.ts), built as core.ts's wireGateServices builds it, with the
// options a controlled clock needs injected: `now` is this bench's clock, `start`/`ended` a runner whose runs end when
// the clock reaches their time, `slots` the hub's own rule (half the cores, `slowSlots` of them for slow runs), and the
// real base-commit service (`openCheckouts`, @deepbuild/gate's public entry) for every snapshot and checkout. A run's
// outcome is read from the files in the folder it was started in, when it ends: a run started in the live worktree
// reads the agent's later edits, one in the claim's checkout reads the snapshot. Nothing here decides a lane, a queue,
// a carry or a verdict: the gate runner does. The one rule played here is StopReply's (packages/hub/src/stop-reply.ts):
// `gate.turnEnded` is called only for a reply that lets the turn end (no block, no "proceed"), after `gate.stop` resolves.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { afterAll } from 'vitest';
import { GateRunner } from '../../../packages/hub/src/gate-runner.ts';
import type { ClaimCheck } from '../../../packages/hub/src/gate-runner.ts';
import { openCheckouts, type Checkouts, type RecordedRun } from '../../../packages/gate/src/index.ts';
import { slowSlots } from '../../../packages/leases/src/index.ts';

export const SECOND = 1000;
export const T0 = Date.UTC(2026, 9, 1, 12, 0, 0);
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** A ULID at `ms`: ids sort by time, as the record's do (the runner compares claims by id). */
export function ulidAt(ms: number): string {
  let t = BigInt(ms), r = BigInt(`0x${randomBytes(10).toString('hex')}`), s = '';
  for (let i = 0; i < 16; i++) { s = CROCKFORD[Number(r & 31n)] + s; r >>= 5n; }
  for (let i = 0; i < 10; i++) { s = CROCKFORD[Number(t & 31n)] + s; t >>= 5n; }
  return s;
}

const made: string[] = [];
afterAll(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true }); });
function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
    cwd, encoding: 'utf8',
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: cwd, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.test' },
  }).trim();
}

/** What a check's run does: how long it takes and, read in its folder when it ends, how it ends and what it read. */
export interface Behavior { ms: number; read: string[]; fails?: (files: (path: string) => string) => boolean }
/** One run as the bench's runner saw it: where it started, on which commit, and when (ms on the bench's clock, from T0). */
export interface BenchRun { run: string; check: string; claim: string; commit: string; cwd: string; lane: 'fast' | 'slow'; started: number; ends: number; ended: number | null; outcome: string | null }
/** One event the runner appended (check.held, run.stale, stop.held), its ts on the bench's clock. */
export interface BenchEvent { kind: string; at: number; data: Record<string, unknown> }
/** A stop's reply as StopReply gives it: one that ends the turn, a "proceed", or a send-back. */
export type Reply = 'ends_turn' | 'proceed' | 'sent_back';

const REQ = 'req:01K74G0A1B2C3D4E5F6G7H8J9K';
export const reqOf = (n: number): string => `${REQ}#R${n}`;
/** A definition's check as stop-judging hands it to the gate (`source: 'definition'`, `sh <file>`), covering requirement `n`. */
export function defCheck(check: string, expected_ms: number, n = 1, o: Partial<ClaimCheck> = {}): ClaimCheck {
  return { check, approved: sha(`approved ${check}`), command: `sh ${check}`, covers: [reqOf(n)], depth: 'unit', on_base: 'passes', asserts: [], source: 'definition', expected_ms, ...o };
}

export class Bench {
  /** The bench's clock, ms from T0. */
  t = 0;
  readonly now = (): number => T0 + this.t;
  readonly runs: BenchRun[] = [];
  readonly events: BenchEvent[] = [];
  readonly gate: GateRunner;
  readonly repo: string;
  readonly base: string;
  readonly session = ulidAt(T0);
  readonly task = `task:${ulidAt(T0)}`;
  /** Each claim made here, in order, with its stop's time and reply. */
  readonly claims: { claim: string; at: number; reply: Reply; snapshot: string }[] = [];
  private readonly done = new Map<string, (outcome: string) => void>();
  private readonly ending = new Map<string, Promise<string>>();
  private readonly checkouts: Checkouts;
  private inflight = 0;
  private changes = 0;

  private constructor(repo: string, base: string, checkouts: Checkouts, private readonly behave: Map<string, Behavior>, slots: number) {
    this.repo = repo;
    this.base = base;
    // Every git call of the base-commit service counted in flight, so the bench waits for it before moving the clock.
    const counted = <T>(p: Promise<T>): Promise<T> => { this.inflight++; this.changes++; return p.finally(() => { this.inflight--; this.changes++; }); };
    this.checkouts = new Proxy(checkouts, { get: (target, key) => { const v = (target as unknown as Record<string | symbol, unknown>)[key]; return typeof v === 'function' ? (...a: unknown[]) => { const out = (v as (...x: unknown[]) => unknown).apply(target, a); return out instanceof Promise ? counted(out) : out; } : v; } });
    const pool = slots;
    this.gate = new GateRunner({
      raw: async () => [], now: this.now,
      append: async (_c, input) => { this.changes++; this.events.push({ kind: input.kind, at: Number(input.ts) - T0, data: (input.data ?? {}) as Record<string, unknown> }); },
      core: { writer: 'core', actor: 'core', scope: 'core' },
      start: async (r) => this.start(r),
      ended: (run) => this.ending.get(run) ?? Promise.resolve('stopped'),
      // The hub's own rule (core.ts): the pool is half the cores, here `slots`; a run going holds one; slow runs at most slowSlots(pool).
      slots: () => ({ free: Math.max(0, pool - this.runs.filter((x) => x.ended === null).length), slow: slowSlots(pool) }),
      budget_ms: 10_000, hold_ms: 60_000,
      checkouts: () => this.checkouts,
      invalid: async (claim, commit, reason) => { this.events.push({ kind: 'claim.invalid', at: this.t, data: { claim, commit, reason } }); },
      stopping: () => false,
      stoodIn: async () => undefined,
      // As stop-judging's judged writes verdict.made: the claim's verdict and checks as they stand at each of its runs' ends,
      // which is what the record keeps of a claim once the runner lets it go (#1866).
      judged: async (claim) => { this.changes++; this.judgedAt.set(claim, { verdict: this.gate.verdictOf(claim), standing: this.gate.standing(claim) }); },
    });
  }

  /** A bench on a real git repository holding `files` at its base commit, with `slots` check slots. */
  static async open(files: Record<string, string>, behave: Record<string, Behavior>, slots = 2): Promise<Bench> {
    const tmp = realpathSync(mkdtempSync('/tmp/dh29q-'));
    made.push(tmp);
    const repo = join(tmp, 'repo');
    mkdirSync(repo, { recursive: true });
    git(repo, ['init', '-q', '-b', 'main']);
    for (const [p, b] of Object.entries(files)) { mkdirSync(dirname(join(repo, p)), { recursive: true }); writeFileSync(join(repo, p), b); }
    git(repo, ['add', '-A']);
    git(repo, ['commit', '-q', '-m', 'base']);
    const base = git(repo, ['rev-parse', 'HEAD']);
    // The service on the bench's clock; it needs no supervisor or lease table for a checkout with no stand-in.
    let bench: Bench | undefined;
    const checkouts = await openCheckouts({ store: join(tmp, 'objects'), root: join(tmp, 'checkouts'), kinds: [], host: {} as never, leases: {} as never, now: () => bench?.now() ?? T0 });
    bench = new Bench(repo, base, checkouts, new Map(Object.entries(behave)), slots);
    return bench;
  }

  private async start(r: { claim: string; check: string; commit: string; cwd: string; lane: 'fast' | 'slow'; key?: unknown }): Promise<string> {
    const b = this.behave.get(r.check);
    if (!b) throw Error(`the bench has no behavior for ${r.check}`);
    const run = `run:${ulidAt(this.now())}`;
    this.runs.push({ run, check: r.check, claim: r.claim, commit: r.commit, cwd: r.cwd, lane: r.lane, started: this.t, ends: this.t + b.ms, ended: null, outcome: null });
    this.ending.set(run, new Promise((done) => this.done.set(run, done)));
    if (r.key) this.keys.set(run, r.key);
    this.changes++;
    return run;
  }
  private readonly keys = new Map<string, unknown>();
  private readonly judgedAt = new Map<string, { verdict: ReturnType<GateRunner['verdictOf']>; standing: ReturnType<GateRunner['standing']> }>();

  /** Ends a run now: its outcome and reads from the files in its own folder, recorded and keyed as runs.ts does, then its end. */
  private async finish(x: BenchRun): Promise<void> {
    const b = this.behave.get(x.check)!;
    const file = (p: string): string => { try { return readFileSync(join(x.cwd, p), 'utf8'); } catch { return ''; } };
    const failed = b.fails?.(file) ?? false;
    const outcome = failed ? 'failed' : 'passed';
    const stdout = failed ? `${x.check}: expected the receipt to show $18.00, read ${JSON.stringify(file(b.read[0] ?? ''))}` : `${x.check}: 3 passed`;
    const record: RecordedRun = {
      run: x.run, outcome, testsRun: 3, tested: true,
      failures: failed ? [{ test: `${x.check} total`, file: b.read[0] ?? 'src/cart.ts', line: 1, stack: null, assertion: true, message: 'expected $18.00' }] : [],
      evidence: [], read: [...b.read], mask: null, exit: { code: failed ? 1 : 0, signal: null, cause: 'exit' },
      output: { stdout, stderr: '', sha256: { stdout: sha(stdout), stderr: sha('') } }, attempts: [], seeded: [], contract: null,
    };
    this.inflight++;
    try {
      this.gate.recorded(x.run, record);
      const key = this.keys.get(x.run);
      if (key) await this.gate.keyed(key as never, x.run, record);
    } finally { this.inflight--; }
    x.ended = this.t;
    x.outcome = outcome;
    this.changes++;
    this.done.get(x.run)!(outcome);
  }

  /** Waits, in real time, until the runner has settled: nothing in flight and nothing new for 800 ms (at most 30 s). */
  async quiet(): Promise<void> {
    const until = Date.now() + 30_000;
    let seen = -1, since = Date.now();
    while (Date.now() < until) {
      if (this.inflight > 0 || this.changes !== seen) { seen = this.changes; since = Date.now(); }
      else if (Date.now() - since >= 800) return;
      await new Promise((d) => setTimeout(d, 25));
    }
  }
  /** Waits in real time until `ok` holds (at most 30 s); the test's assertions then say what is missing. */
  async until(ok: () => boolean): Promise<void> {
    for (const until = Date.now() + 30_000; Date.now() < until && !ok();) await new Promise((d) => setTimeout(d, 25));
  }
  /** Moves the clock to `ms`, ending each run whose time comes first, in turn, as its time comes. */
  async to(ms: number): Promise<void> {
    for (;;) {
      await this.quiet();
      const due = this.runs.filter((x) => x.ended === null && x.ends <= ms).sort((a, b) => a.ends - b.ends)[0];
      if (!due) { this.t = Math.max(this.t, ms); await this.quiet(); return; }
      this.t = Math.max(this.t, due.ends);
      await this.finish(due);
    }
  }

  /** The agent's edit in its live worktree. */
  write(path: string, body: string): void { writeFileSync(join(this.repo, path), body); this.changes++; }
  /** A prompt starts the agent's next turn (core.ts calls gate.prompted at each UserPromptSubmit). */
  prompt(): void { this.gate.prompted(this.session); }

  /**
   * A stop at `at` (the clock moves there first): its claim through gate.stop, the clock run on until the stop's hold
   * replies, then, only for a reply that ends the turn, gate.turnEnded with a typed prompt's reading, as StopReply does.
   */
  async stop(at: number, reply: Reply, checks: ClaimCheck[]): Promise<string> {
    await this.to(at);
    const claim = `claim:${ulidAt(this.now())}`;
    const requirements = [...new Set(checks.flatMap((c) => c.covers))].map((req) => ({ req, depth: checks.find((c) => c.covers.includes(req))!.depth, oracle: 'code' as const, on_base: checks.find((c) => c.covers.includes(req))!.on_base }));
    const held = this.gate.stop({ session: this.session, claim, task: this.task, cwd: this.repo, base: this.base, requirements, checks, stopAt: this.now() });
    let replied = false;
    void held.then(() => { replied = true; }, () => { replied = true; });
    // The hold replies once its admitted checks end: the clock runs on to each of this claim's runs' ends in turn (ending
    // any other run due first) until it does; a stop with nothing admitted replies at once.
    for (let step = 0; !replied && step < 100; step++) {
      await this.quiet();
      if (replied) break;
      await this.until(() => replied || this.runs.some((x) => x.claim === claim && x.ended === null));
      if (replied) break;
      const next = this.runs.filter((x) => x.claim === claim && x.ended === null).sort((a, b) => a.ends - b.ends)[0];
      if (!next || next.ends > at + 60_000) break;
      await this.to(next.ends);
    }
    const ran = await held;
    this.claims.push({ claim, at, reply, snapshot: ran.snapshot });
    if (reply === 'ends_turn') await this.gate.turnEnded(claim, [], T0 + at, { session: this.session, origin: 'person', due: null, starter: null });
    await this.quiet();
    return claim;
  }

  runsOf(check: string, snapshot?: string): BenchRun[] { return this.runs.filter((x) => x.check === check && (snapshot === undefined || x.commit === snapshot)); }
  /** The check.held records (a place queued while it waits for a slot, or held for a loop) of a check on a snapshot. */
  heldOf(check: string, snapshot?: string): BenchEvent[] { return this.events.filter((e) => e.kind === 'check.held' && e.data.check === check && (snapshot === undefined || e.data.snapshot === snapshot)); }
  /** A claim's checks as they stand: the runner's while it holds the claim, else as its last judgement recorded them. */
  standingOf(claim: string, check: string) { return (this.gate.holds(claim) ? this.gate.standing(claim) : this.judgedAt.get(claim)?.standing)?.find((s) => s.check === check); }
  /** A claim's verdict as it stands: the runner's while it holds the claim, else its last recorded one. */
  verdictOf(claim: string) { return this.gate.holds(claim) ? this.gate.verdictOf(claim) : this.judgedAt.get(claim)?.verdict; }
  /** The snapshot a claim's checks ran on, as gate.stop returned it. */
  snap(claim: string): string { return this.claims.find((c) => c.claim === claim)?.snapshot ?? `no snapshot for ${claim}`; }
  short(snapshot: string): string { return snapshot.slice(0, 7); }
  shown(): string {
    return `runs: ${this.runs.map((x) => `${x.check} on ${this.short(x.commit)} ${x.lane} ${x.started / 1000}-${x.ended === null ? '…' : x.ended / 1000} s ${x.outcome ?? 'going'}${x.cwd === this.repo ? ' IN THE LIVE WORKTREE' : ''}`).join('; ') || 'none'}; held: ${this.events.filter((e) => e.kind === 'check.held').map((e) => `${e.data.check} on ${String(e.data.snapshot).slice(0, 7)} at ${(Number(e.data.held_at) - T0) / 1000} s (${e.data.reason})`).join('; ') || 'none'}`;
  }
}
