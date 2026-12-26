// The verdict engine (#28): a claim's checks, runs, coverage and definition in, one verdict out. Every rule
// that applies is a row; the highest by precedence wins. Pure: every input, the time included, is an argument.
import { createHash } from 'node:crypto';
import { stableText } from '@deepbuild/contracts';
import { moreRuns, runsNeeded } from './runs.js';
import type {
  CheckResult, ClaimCheck, ClaimInput, Contradiction, Depth, Failure, FixTask, OpenItem, OpenItemScope, PointsTo, Prediction,
  Requirement, RequirementOutcome, Result, Run, RunOutcome, SendBack, Verdict, VerdictAsk, VerdictKey, Waiver,
} from './types.js';

/** A sha256 as evidence records it: only captured evidence with one supports a PASS. */
const HEX64 = /^[0-9a-f]{64}$/;
/** The evidence states, the closed set. */
const SLOT_STATES: ReadonlySet<string> = new Set(['captured', 'not_requested', 'missing', 'truncated']);

const RANK: Readonly<Record<Result, number>> = { PASS: 0, pending: 1, INCONCLUSIVE: 2, BLOCKED: 3, INVALID: 4, FAIL: 5 };
const DEPTH: Readonly<Record<Depth, number>> = { unit: 0, integration: 1, journey: 2, live: 3 };
const highest = (results: Iterable<Result>): Result => {
  let top: Result = 'PASS';
  for (const r of results) if (RANK[r] > RANK[top]) top = r;
  return top;
};
const unique = <T>(items: Iterable<T>): T[] => [...new Set(items)];
const sorted = (items: Iterable<string>): string[] => unique(items).sort();

/** Case folded, Unicode NFC, white space collapsed and trailing punctuation dropped. */
const normalize = (text: string): string =>
  text.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').replace(/[\s.,;:!?]+$/, '').trim();
const canonical = stableText;
const sha256 =(text: string): string => createHash('sha256').update(text).digest('hex');

/** An open item's ID: a hash of its normalized text and its scope. */
export function openItemId(text: string, scope: OpenItemScope): string {
  return sha256(canonical({ text: normalize(text), repo: scope.repo, task: scope.task, req: scope.req }));
}

// ---- Which runs count, and which carry from an earlier commit.

const globs = new Map<string, string[] | null>();
/** Glob syntax beyond `**` and `*`: braces, classes, `?`, `!`, escapes and a leading `./`. */
const UNKNOWN = /[{}[\]?!\\]|^\.\//;
/**
 * A glob is read by segments, as the acceptance reference reads it: `**` as a whole segment matches any number of
 * non-empty folders, none included, and as the last segment everything under the folder before it; `*` matches
 * anything within one segment, and a run of stars glued to text is one `*`. Matched by tables over the segments
 * and their characters, so the cost is their product and no glob can make it backtrack. A glob in syntax beyond
 * that matches every path, so a check whose inputs can't be read always runs again.
 */
export function globMatch(glob: string, path: string): boolean {
  let segments = globs.get(glob);
  if (segments === undefined) {
    segments = UNKNOWN.test(glob) ? null : glob.split('/');
    if (globs.size >= 1024) globs.clear();
    globs.set(glob, segments);
  }
  if (segments === null) return true;
  if (glob === '**') return true;
  const parts = path.split('/');
  const G = segments.length, P = parts.length;
  // next[p]: the segments after the one in hand match the path's segments from p.
  let next = new Uint8Array(P + 1);
  let here = new Uint8Array(P + 1);
  next[P] = 1;
  for (let g = G - 1; g >= 0; g--) {
    const segment = segments[g]!;
    for (let p = P; p >= 0; p--) {
      if (segment === '**') here[p] = g === G - 1 ? (p < P ? 1 : 0) : next[p] || (p < P && parts[p] !== '' && here[p + 1]) ? 1 : 0;
      else here[p] = p < P && segmentMatch(segment, parts[p]!) && next[p + 1] ? 1 : 0;
    }
    [next, here] = [here, next];
  }
  return next[0] === 1;
}
/** One glob segment against one path segment: `*` (or any run of stars) matches any characters. */
function segmentMatch(segment: string, part: string): boolean {
  if (!segment.includes('*')) return segment === part;
  const n = part.length;
  let next = new Uint8Array(n + 1);
  let here = new Uint8Array(n + 1);
  next[n] = 1;
  let star = false;
  for (let i = segment.length - 1; i >= 0; i--) {
    const c = segment[i];
    if (c === '*') {
      if (star) continue;
      star = true;
      for (let j = n; j >= 0; j--) here[j] = next[j] || (j < n && here[j + 1]) ? 1 : 0;
    } else {
      star = false;
      for (let j = n; j >= 0; j--) here[j] = j < n && part[j] === c && next[j + 1] ? 1 : 0;
    }
    [next, here] = [here, next];
  }
  return next[0] === 1;
}
const declared = (c: ClaimCheck): readonly string[] => c.inputs ?? [];
const SHARED = /(?:^|\/)(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-(?:lock|workspace)\.yaml|bun\.lockb?|Cargo\.(?:lock|toml)|go\.(?:mod|sum)|Gemfile(?:\.lock)?|poetry\.lock|uv\.lock|Pipfile(?:\.lock)?|pyproject\.toml|requirements[^/]*\.txt|tsconfig[^/]*\.json|\.npmrc|\.yarnrc(?:\.yml)?|\.nvmrc|\.node-version|\.tool-versions|rust-toolchain(?:\.toml)?)$|^\.deepbuild\//;
const sameMap = (a: Record<string, string>, b: Record<string, string>): boolean => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.hasOwn(b, k) && a[k] === b[k]);
};
const byEnd = (a: Run, b: Run): number => a.ended - b.ended || (a.run < b.run ? -1 : a.run > b.run ? 1 : 0);

class Selection {
  private readonly byCheck = new Map<string, Run[]>();
  private readonly changes = new Map<string, string[]>();
  /** The paths a check's runs read on a commit, by `${check}\0${commit}`. */
  private readonly reads = new Map<string, Set<string>>();
  /** Whether some check on the claim declares a glob that matches a path. */
  private readonly covered = new Map<string, boolean>();
  /** Run IDs whose records differ, by check: none of those records counts, whichever arrived first. */
  readonly conflicts = new Map<string, Map<string, Set<RunOutcome>>>();
  constructor(private readonly claim: ClaimInput) {
    const byId = new Map<string, Run[]>();
    for (const r of claim.runs) {
      const records = byId.get(r.run);
      if (records) records.push(r);
      else byId.set(r.run, [r]);
    }
    for (const [id, records] of byId) {
      // Only a run ID with more than one record is compared, by content: identical copies are one record.
      const copies = records.length === 1 ? records : [...new Map(records.map((r) => [canonical(r), r])).values()];
      if (copies.length === 1) {
        const run = copies[0]!;
        const group = this.byCheck.get(run.check);
        if (group) group.push(run);
        else this.byCheck.set(run.check, [run]);
        continue;
      }
      for (const r of copies) {
        const byCheck = this.conflicts.get(r.check) ?? new Map<string, Set<RunOutcome>>();
        byCheck.set(id, (byCheck.get(id) ?? new Set<RunOutcome>()).add(r.outcome));
        this.conflicts.set(r.check, byCheck);
      }
    }
    for (const runs of this.byCheck.values()) runs.sort(byEnd);
    // Reads count from every record of the check on a commit, a conflicting one included.
    for (const r of claim.runs) {
      if (!r.reads.length) continue;
      const at = `${r.check}\0${r.commit}`;
      const reads = this.reads.get(at) ?? new Set<string>();
      for (const path of r.reads) reads.add(path);
      this.reads.set(at, reads);
    }
    for (const { from, paths } of claim.changes) {
      const changed = this.changes.get(from) ?? [];
      for (const path of paths) changed.push(path);
      this.changes.set(from, changed);
    }
  }
  /** The change from `from` is named and touches no declared input of the check, nor a path no check declares. */
  private declaredCarry(c: ClaimCheck, from: string): boolean {
    const paths = this.changes.get(from);
    return paths !== undefined && !paths.some((p) =>
      declared(c).length === 0 || SHARED.test(p) || declared(c).some((g) => globMatch(g, p)) || !this.isCovered(p));
  }
  /** The changed paths, in order, that runs of the check on `from` read. */
  private readChanged(c: ClaimCheck, from: string): string[] {
    const reads = this.reads.get(`${c.check}\0${from}`);
    return reads ? sorted((this.changes.get(from) ?? []).filter((p) => reads.has(p))) : [];
  }
  private isCovered(path: string): boolean {
    let covered = this.covered.get(path);
    if (covered === undefined) {
      covered = this.claim.checks.some((o) => declared(o).some((g) => !UNKNOWN.test(g) && globMatch(g, path)));
      this.covered.set(path, covered);
    }
    return covered;
  }
  select(c: ClaimCheck): { runs: Run[]; rejected: Run[]; stale: string | null } {
    const runs: Run[] = [];
    const rejected: Run[] = [];
    const carries = new Map<string, boolean>();
    const withdrawn = new Map<string, { runs: string[]; paths: string[] }>();
    for (const r of this.byCheck.get(c.check) ?? []) {
      if (r.digest !== c.digest) continue;
      if (r.outcome === 'uncounted' || (r.timing && r.timing.outcome !== 'counts')) {
        if (r.commit === this.claim.commit) rejected.push(r);
        continue;
      }
      if (!r.kept || !sameMap(r.environment, c.environment) || !sameMap(r.tools, c.tools)) continue;
      if (r.commit === this.claim.commit) {
        runs.push(r);
        continue;
      }
      if (!carries.has(r.commit)) {
        const declared = this.declaredCarry(c, r.commit);
        const paths = declared ? this.readChanged(c, r.commit) : [];
        carries.set(r.commit, declared && !paths.length);
        if (paths.length) withdrawn.set(r.commit, { runs: [], paths });
      }
      if (carries.get(r.commit)) runs.push(r);
      else withdrawn.get(r.commit)?.runs.push(r.run);
    }

    if (!withdrawn.size || runs.some((r) => r.commit === this.claim.commit)) return { runs, rejected, stale: null };
    const why = [...withdrawn].sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([commit, w]) => `its runs on ${commit} read ${w.paths.join(', ')}, which changed, so ${w.runs.join(', ')} no longer carry`);
    return { runs, rejected, stale: `stale: ${why.join('; ')}; it runs again on ${this.claim.commit}` };
  }
  /** The newest passed run of a check with journey steps, on any commit. */
  lastPass(check: string): Run | undefined {
    return this.byCheck.get(check)?.findLast((r) => r.outcome === 'passed' && r.steps);
  }
}

/**
 * Which checks run again on the claim's commit: those with no counted run there or carried to it, and those whose
 * carried result was withdrawn (stale).
 */
export function selectReruns(claim: ClaimInput): { rerun: string[]; kept: Record<string, string[]> } {
  const sel = new Selection(claim);
  const rerun: string[] = [];
  const kept: Record<string, string[]> = {};
  for (const c of claim.checks) {
    const { runs, stale } = sel.select(c);
    if (runs.length) kept[c.check] = runs.map((r) => r.run);
    if (!runs.length || stale !== null) rerun.push(c.check);
  }
  return { rerun, kept };
}

// ---- One check.

/** One rule that applies: its result, the reason (which may name runs), and the open item's words (which don't). */
interface Row { result: Result; reason: string; item: string; closes: string; unblock?: string }
interface Judged {
  check: ClaimCheck;
  result: CheckResult;
  rows: Row[];
  runs: Run[];
  /** The failing runs no live waiver accepts. */
  fails: Run[];
  /** Clean runs still to come on this commit: none once a run is flaky or stopped. */
  short: number;
  /** Every failure is one the merge base shares, whatever rule decides the check. */
  inherits: boolean;
  /** The tests the merge base fails, when this check can inherit them. */
  base: Set<string> | null;
  /** What its deciding rows need you to provide: each missing thing you own, when that decides it. */
  unblocks: string[];
}

export const approvedByYou = (w: Waiver): boolean => w.approved_by === 'you';
/** A failure a live waiver accepts by its exact error text, in the test it names: approved by you, not ended. */
function waivedFailure(claim: ClaimInput, check: string, f: Failure): boolean {
  return claim.waivers.some((w) => w.check === check && approvedByYou(w) && (w.test === undefined || w.test === f.test)
    && ('date' in w.ends ? w.ends.date > claim.now : !w.ends.met) && normalize(w.error) === normalize(f.message));
}
const waived = (claim: ClaimInput, r: Run): boolean =>
  r.outcome === 'failed' && r.failures.length > 0 && r.failures.every((f) => waivedFailure(claim, r.check, f));
const isFix = (claim: ClaimInput, c: ClaimCheck): boolean =>
  c.covers.some((req) => claim.requirements.some((q) => q.req === req && q.on_base === 'fails'));
/** The tests the merge base fails, for a check that isn't a fix check; null when none can be inherited. */
const baseFailed = (claim: ClaimInput, c: ClaimCheck): Set<string> | null =>
  !isFix(claim, c) && c.base?.outcome === 'failed' ? new Set(c.base.failed_tests) : null;
/** A failure the merge base also shows. */
const onBase = (base: Set<string> | null, f: Failure): boolean => base?.has(f.test) ?? false;
const stood = (r: Run): string => (r.reading ? `, where it stood: ${r.reading.quote ?? 'none of its own frames or handles read'} (evidence ${r.reading.sha256})` : '');

function judge(claim: ClaimInput, sel: Selection, c: ClaimCheck): Judged {
  const id = c.check;
  const { runs, rejected, stale } = sel.select(c);
  const need = runsNeeded(c);
  const needed = need.ok ? need.needed : 0;
  const base = baseFailed(claim, c);
  const passes = runs.filter((r) => r.outcome === 'passed' && r.tests_run > 0);
  const rows: Row[] = [];
  const row = (result: Result, reason: string, item = reason, closes = item, unblock?: string): void => {
    rows.push({ result, reason: `${id}: ${reason}`, item, closes, ...(unblock === undefined ? {} : { unblock }) });
  };
  let fails: Run[] = [];
  let flaky = false;
  let short = 0;
  let inherited = false;

  if (c.state === 'never_started') {
    row('pending', `never started on this snapshot (${c.never_started ?? 'unknown'})`);
  } else {
    if (!need.ok) row('BLOCKED', need.reason);
    if (c.cant_fail) row('INVALID', `can't fail: ${c.cant_fail}`);
    // Ended as the hub counts it, from every counted run: a waived failure ends runs as a failure does.
    const state = c.state ?? (moreRuns(c, runs.map((r) => r.outcome)) > 0 ? 'running' : 'ended');
    // A fix is judged on its base run once the check's runs have ended: while they are still to come, so is that run (#31).
    if (isFix(claim, c) && state !== 'running') {
      const proves = 'a run of it on the merge base that fails on an assertion it names';
      // A check a stop or a restart cut short before its base run is INCONCLUSIVE for its stopped run (below), not
      // unproved: the base run it never got is a run still needed (#669).
      if (!c.base) { if (!runs.some((r) => r.outcome === 'stopped' || r.outcome === 'missing')) row('INVALID', 'has no run on the merge base, so nothing proves the fix', undefined, proves); }
      else if (c.base.outcome === 'passed') row('INVALID', 'passes on the merge base, so it can\'t prove the fix', undefined, proves);
      else if (!c.base.on_assertion) row('INVALID', 'failed on the merge base only off its named assertions, so it proves nothing', undefined, proves);
    }
    const causes = new Set<string>();
    for (const r of runs) {
      if (r.outcome !== 'missing') continue;
      const cause = r.missing?.cause ?? 'unknown cause';
      if (causes.has(cause)) continue;
      causes.add(cause);
      row('BLOCKED', `missing ${cause}, owner ${r.missing?.owner ?? 'unknown'}`, `missing ${cause}`, cause, r.missing?.owner === 'you' ? cause : undefined);
    }
    if (runs.some((r) => r.outcome === 'ran_nothing' || (r.outcome === 'passed' && r.tests_run === 0))) row('INVALID', 'ran nothing');
    // A pass that counted fewer tests than the check's `min_tests` names both counts (#2218); none at all ran nothing, above.
    const least = c.min_tests ?? 0;
    for (const ran of unique(runs.flatMap((r) => (r.outcome === 'passed' && r.tests_run > 0 && r.tests_run < least ? [r.tests_run] : []))).sort((a, b) => a - b)) {
      row('INVALID', `ran ${ran} ${ran === 1 ? 'test' : 'tests'}, fewer than the ${least} its min_tests names`, `ran fewer tests than the ${least} its min_tests names`, `a run that counts ${least} tests or more`);
    }
    for (const [run, outcomes] of [...(sel.conflicts.get(id) ?? [])].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      row('INVALID', `two records of ${run} differ (${sorted(outcomes).join(', ')}), so neither counts`, 'two records of one run ID differ', 'one record per run ID');
    }
    for (const reason of unique(runs.flatMap((r) => (r.contract?.outcome === 'INVALID' ? r.contract.reasons : [])))) row('INVALID', reason);
    const uncounted = new Set<string>();
    for (const r of rejected) {
      if (!runs.length && r.outcome === 'uncounted' && r.uncounted_because) uncounted.add(r.uncounted_because);
      const timing = r.timing;
      if (!timing || timing.outcome === 'counts') continue;
      const reasons = timing.reasons.length ? timing.reasons : [`timing report ${timing.outcome} with no reasons from ${r.run}`];
      const result = timing.outcome === 'INVALID' ? 'INVALID' : 'INCONCLUSIVE';
      for (const reason of reasons) {
        const detail = result === 'INVALID' ? reason : `a reading, not a timing: ${reason}`;
        if (timing.reasons.length) row(result, `${r.run}: ${detail}`, detail);
        else row(result, detail, 'a timing report gave no reason');
      }
    }
    for (const why of uncounted) row('INCONCLUSIVE', `uncounted: ${why}`);
    // An INVALID report makes its check INVALID whether or not it gives reasons.
    const silent = runs.filter((r) => r.contract?.outcome === 'INVALID' && !r.contract.reasons.length).map((r) => r.run);
    if (silent.length) row('INVALID', `contract report INVALID with no reasons from ${silent.join(', ')}`, 'a contract report is INVALID with no reasons');
    // A contract's run reports its twin and its compared counts; without that report nothing shows the twin ran.
    const unreported = c.contract ? runs.filter((r) => (r.outcome === 'passed' || r.outcome === 'failed') && !r.contract) : [];
    if (unreported.length) row('INVALID', `no contract report from ${unreported.map((r) => r.run).join(', ')}`, 'a run has no contract report');
    if (state === 'running') {
      row('pending', 'runs still to come');
    } else {
      // A run that isn't wholly waived still fails, on its failures no waiver accepts.
      fails = runs.filter((r) => (r.outcome === 'failed' || r.outcome === 'overran') && !waived(claim, r))
        .map((r) => ({ ...r, failures: r.failures.filter((f) => !waivedFailure(claim, r.check, f)) }));
      const overran = fails.some((r) => r.outcome === 'overran') ? [`overran its deadline ${c.deadline ?? '(none stated)'}`] : [];
      if (fails.length && !passes.length) {
        // With no failed merge base (or for a fix), no failure is on the base, so none is inherited.
        inherited = fails.every((r) => r.failures.length > 0 && r.failures.every((f) => onBase(base, f)));
        const tests = sorted(fails.flatMap((r) => r.failures).filter((f) => inherited || !onBase(base, f)).map((f) => f.test));
        const what = [...tests, ...overran].join(', ') || 'failed';
        if (inherited) row('BLOCKED', `inherited: also fails on the merge base: ${what}`, undefined, 'a fix on the default branch for each cause');
        else row('FAIL', `failed on every real run: ${what}`, undefined, 'a commit whose runs pass');
      } else if (fails.length) {
        flaky = true;
        const tests = sorted(fails.flatMap((r) => r.failures.map((f) => f.test)));
        row('INCONCLUSIVE', `passed and failed on real runs of one commit; failing runs ${fails.map((r) => r.run).join(', ')}${tests.length ? ` (failing tests: ${tests.join(', ')})` : ''}`,
          'passed and failed on real runs of one commit', 'a waiver, a quarantine, your answer or a commit that changes its inputs');
      }
      // A test that failed and passed on its attempts within one run is a pass and a fail on the commit (#30): the
      // tool's own retry hid nothing. The item names the test, never the run.
      for (const r of runs) {
        const outcomes = new Map<string, Set<string>>();
        for (const a of r.attempts ?? []) outcomes.set(a.test, (outcomes.get(a.test) ?? new Set<string>()).add(a.outcome));
        for (const test of sorted([...outcomes].filter(([, o]) => o.size > 1).map(([t]) => t))) {
          row('INCONCLUSIVE', `${test} failed and passed on its attempts within ${r.run}`, `${test} failed and passed on its attempts within one run`,
            'a waiver, a quarantine, your answer or a commit that changes its inputs');
        }
      }
      const stopped = runs.some((r) => r.outcome === 'stopped');
      const because = unique(runs.flatMap((r) => (r.outcome === 'stopped' && r.stopped_because ? [r.stopped_because] : [])));
      if (stopped) row('INCONCLUSIVE', `a run was stopped before it ended${because.length ? `: ${because.join('; ')}` : ''}`, 'a run was stopped before it ended', 'a run that ends');
      // Every real run failed only on waived errors: the check is unwatched while the waivers last, and no
      // number of clean runs is owed, since each would fail the same way.
      const waivedRuns = runs.filter((r) => waived(claim, r));
      const unwatched = waivedRuns.length > 0 && !passes.length && !fails.length;
      if (unwatched) {
        const errors = unique(waivedRuns.flatMap((r) => r.failures.map((f) => f.message))).join(', ');
        row('INCONCLUSIVE', `every failure of its runs is waived: ${errors}`, 'every failure of its runs is waived', 'the waived error gone from its runs, or the waiver\'s end');
      }
      if (need.ok && !flaky && !stopped && !unwatched && passes.length < needed) {
        short = needed - passes.length;
        row('INCONCLUSIVE', `${passes.length} of ${needed} clean runs`, `fewer clean runs than the ${needed} it needs`, `${needed - passes.length} more clean runs`);
      }
      const slots = new Set<string>();
      for (const r of runs) for (const s of r.evidence) {
        const key = `${s.state} ${s.outside_code === true} ${s.slot}`;
        const uncaptured = (s.state === 'captured' && !(s.sha256 && HEX64.test(s.sha256))) || !SLOT_STATES.has(s.state);
        if (slots.has(key) || (s.state !== 'missing' && s.state !== 'truncated' && !uncaptured)) continue;
        slots.add(key);
        // The open item's words leave out what one run said, so the item is the same whichever run came first.
        if (s.state === 'missing' && s.outside_code) row('BLOCKED', `evidence ${s.slot} missing for a cause outside the code: ${s.reason ?? 'unknown'}`, `evidence ${s.slot} missing for a cause outside the code`, `evidence ${s.slot} captured`);
        else if (!SLOT_STATES.has(s.state)) row('INCONCLUSIVE', `evidence ${s.slot} in an unknown state ${s.state}`, `evidence ${s.slot} in an unknown state`, `evidence ${s.slot} captured`);
        else if (uncaptured) row('INCONCLUSIVE', `evidence ${s.slot} captured with no digest of what it holds`, `evidence ${s.slot} with no digest`, `evidence ${s.slot} captured`);
        else if (s.state === 'missing') row('INCONCLUSIVE', `evidence ${s.slot} missing: ${s.reason ?? 'unknown'}`, `evidence ${s.slot} missing`, `evidence ${s.slot} captured`);
        else row('INCONCLUSIVE', `evidence ${s.slot} truncated${s.counts ? `: ${s.counts.kept} of ${s.counts.expected}` : ''}`, `evidence ${s.slot} truncated`, `evidence ${s.slot} captured complete`);
      }
    }
  }
  const outcome = highest(rows.map((r) => r.result));
  const reasons = outcome === 'PASS'
    ? [`${id}: PASS on ${passes.length} clean run${passes.length === 1 ? '' : 's'}`]
    : rows.filter((r) => r.result === outcome).map((r) => r.reason);
  return {
    check: c, rows, runs, fails, short, inherits: inherited, base, unblocks: rows.flatMap((r) => (r.result === outcome && r.unblock !== undefined ? [r.unblock] : [])),
    result: {
      check: id, outcome, reasons, counted: runs.map((r) => r.run), clean: passes.length, needed,
      inherited: inherited && outcome === 'BLOCKED', never_started: c.state === 'never_started', stale: c.state === 'never_started' ? null : stale,
    },
  };
}

// ---- Where a FAIL points.

interface Pointer { smallest: string; points_to: PointsTo }
/** A FAIL check's smallest failing case and where it points, from its first failure the merge base doesn't share. */
function pointer(sel: Selection, j: Judged): Pointer | null {
  if (j.result.outcome !== 'FAIL') return null;
  // A failure the base doesn't share, from any failing run, then an overrun, before one the base shares.
  const own = j.fails.find((r) => r.failures.some((x) => !onBase(j.base, x))) ?? j.fails.find((r) => !r.failures.length);
  for (const r of own ? [own] : j.fails) {
    const f = r.failures.find((x) => !onBase(j.base, x)) ?? r.failures[0];
    let step: string | null = null;
    const passed = r.steps ? sel.lastPass(j.check.check)?.steps : undefined;
    if (passed && r.steps) {
      const n = Math.max(r.steps.length, passed.length);
      for (let i = 0; i < n; i++) {
        const a = r.steps[i], b = passed[i];
        if (a?.id !== b?.id || a?.digest !== b?.digest) { step = (a ?? b)!.id; break; }
      }
    }
    if (!f) {
      const what = r.outcome === 'overran' ? `overran its deadline ${j.check.deadline ?? '(none stated)'}` : 'failed';
      return { smallest: `${j.check.check} ${what}${stood(r)}`, points_to: { frames: [], covers: [], step } };
    }
    return {
      smallest: `${f.case ?? `${f.test}: ${f.message}`}${stood(r)}`,
      points_to: { frames: f.frames.map((x) => `${x.file}:${x.line}`), covers: [...f.covers], step },
    };
  }
  return null;
}
const pointsText = (p: PointsTo): string =>
  [...p.frames, ...p.covers.map((c) => `covers ${c}`), ...(p.step ? [`step ${p.step}`] : [])].join(', ');

// ---- The claim.

export function verdict(claim: ClaimInput): Verdict {
  const sel = new Selection(claim);
  const judged = claim.checks.map((c) => judge(claim, sel, c));
  const blocked = new Map<string, string[]>();
  for (const j of judged) for (const cause of j.unblocks) blocked.set(cause, [...(blocked.get(cause) ?? []), j.check.check]);
  const asks: VerdictAsk[] = [...blocked].map(([cause, checks]) => ({
    kind: 'unblock', question: `${checks.join(', ')} ${checks.length === 1 ? 'is' : 'are'} missing ${cause}. Can you provide it?`,
    req: null, check: checks.length === 1 ? checks[0]! : null,
  }));
  const approvals = new Map<string, string[]>();
  const items: OpenItem[] = [];
  const reasons: string[] = [];
  const pointers = new Map(judged.map((j) => [j.check.check, pointer(sel, j)]));

  const calls: string[] = [];
  const requirements = claim.requirements.map((q) => requirementOutcome(claim, q, judged.filter((j) => j.check.covers.includes(q.req)), pointers, approvals, calls, items, reasons));
  // One approve ask per own check, naming every requirement its approval closes.
  for (const [approve, reqs] of approvals) {
    asks.push({ kind: 'authority', question: `Approve ${approve} as the check for ${reqs.join(', ')}?`, req: reqs.length === 1 ? reqs[0]! : null, check: approve });
  }
  // One ask per requirement only a model's judgment speaks to, once its checks found nothing against it (#87).
  for (const req of calls) asks.push({ kind: 'taste', question: `${req} rests on a model's judgment alone: is it met?`, req, check: null });
  const outcomes: Result[] = [...judged.map((j) => j.result.outcome), ...requirements.map((r) => r.outcome)];
  /** The claim itself is INVALID: its reason goes first, with an open item naming what closes it. */
  const invalid = (why: string, evidence: string): void => {
    outcomes.push('INVALID');
    reasons.unshift(why);
    const scope = { repo: claim.repo, task: claim.task, req: null };
    const text = `INVALID: ${why}`;
    items.push({ id: openItemId(text, scope), text, scope, check: null, closes_with: { evidence, depth: null, environment: null, runs_needed: 0 }, needs_you: false, count: 1 });
  };
  const badState = (claim.state ?? []).filter((d) => !HEX64.test(d));
  if (badState.length) {
    invalid(`state digest${badState.length === 1 ? '' : 's'} ${sorted(badState).join(', ')} ${badState.length === 1 ? 'isn\'t' : 'aren\'t'} a sha256, so the verdict can't pin to the workspace's state`,
      'state digests as sha256 hex from the workspace\'s state sources');
  }
  // A cell grid or a captured screen shows what a terminal drew, never an agent's state, so a
  // claim that cites them and nothing that counts goes back naming each (#402).
  const cites = claim.cites ?? [];
  const screens = cites.filter((c) => c.kind === 'cell_grid' || c.kind === 'screen');
  if (screens.length && screens.length === cites.length) {
    invalid(`the claim cites only ${sorted(screens.map((c) => `${c.kind === 'screen' ? 'the captured screen' : 'the cell grid'} ${c.handle}`)).join(' and ')}, and what a screen shows is never evidence of an agent's state`,
      'a check run or a file the claim can cite instead');
  }
  if (!claim.checks.length) {
    const reqs = claim.requirements.map((q) => q.req);
    invalid(`no check was selected for the claim${reqs.length ? `, so nothing checks ${reqs.join(', ')}` : ''}`, 'a check selected for the claim');
  } else if (!claim.requirements.length && claim.checks.every((c) => c.source === 'own')) {
    // With no requirement to cover, the claim itself is what its checks cover, and the agent's own never pass it.
    const passed = judged.find((j) => j.result.outcome === 'PASS');
    const approve = (passed ?? judged[0]!).check.check;
    outcomes.push('INCONCLUSIVE');
    reasons.unshift(`${claim.claim} is covered only by the agent's own checks: approve ${approve}`);
    if (passed && highest(judged.map((j) => j.result.outcome)) === 'PASS') {
      asks.push({ kind: 'authority', question: `Approve ${approve} as a check for this claim?`, req: null, check: approve });
    }
  }
  const outcome = highest(outcomes);

  for (const j of judged) {
    const r = j.result;
    if (r.outcome !== 'PASS' || outcome === 'PASS') reasons.push(...r.reasons);
    if (r.outcome === 'PASS' || r.outcome === 'pending') continue;
    const winning = j.rows.filter((x) => x.result === r.outcome);
    const scope = { repo: claim.repo, task: claim.task, req: j.check.covers[0] ?? null };
    const closes_with = {
      evidence: sorted(winning.map((x) => x.closes)).join('; '), depth: j.check.depth, environment: canonical(j.check.environment),
      runs_needed: r.outcome === 'INCONCLUSIVE' ? j.short : 0,
    };
    const crashes = r.outcome === 'FAIL' && j.fails.every((f) => f.crash !== undefined) ? j.fails : [];
    for (const f of crashes) {
      const id = openItemId(`crash ${f.crash}`, scope);
      const known = items.find((i) => i.id === id);
      if (known) known.count += 1;
      else items.push({ id, text: `crash ${f.crash!.slice(0, 12)}: ${f.failures[0]?.message ?? 'failed'}`, scope, check: j.check.check, closes_with, needs_you: j.unblocks.length > 0, count: 1 });
    }
    if (crashes.length) continue;
    const text = `${j.check.check} ${r.outcome}: ${sorted(winning.map((x) => x.item)).join('; ')}`;
    items.push({ id: openItemId(text, scope), text, scope, check: j.check.check, closes_with, needs_you: j.unblocks.length > 0, count: 1 });
  }

  // One send-back per cause of the FAIL checks' failures the base doesn't share; one fix task per inherited cause.
  const sendBacks = new Map<string, { cause: string; checks: Set<string>; smallest: string | null }>();
  const fixTasks = new Map<string, { cause: string; checks: Set<string>; tests: Set<string> }>();
  for (const j of judged) {
    const { outcome: o } = j.result;
    const inherited = j.inherits;
    if (o !== 'FAIL' && !inherited) continue;
    for (const r of j.fails) {
      const failures = r.failures.length ? r.failures : [null];
      for (const f of failures) {
        if (f && (inherited || onBase(j.base, f))) {
          const task = fixTasks.get(f.cause) ?? { cause: f.cause, checks: new Set<string>(), tests: new Set<string>() };
          task.checks.add(j.check.check);
          task.tests.add(f.test);
          fixTasks.set(f.cause, task);
        } else if (o === 'FAIL') {
          const cause = f?.cause ?? j.check.check;
          // Its smallest case comes from its own cause: the failure's case, or the overrun itself.
          const own = `${f ? f.case ?? `${f.test}: ${f.message}` : `${j.check.check} ${r.outcome === 'overran' ? `overran its deadline ${j.check.deadline ?? '(none stated)'}` : 'failed'}`}${stood(r)}`;
          const back = sendBacks.get(cause) ?? { cause, checks: new Set<string>(), smallest: own };
          back.smallest ??= own;
          back.checks.add(j.check.check);
          sendBacks.set(cause, back);
        }
      }
    }
  }

  const first = judged.map((j) => pointers.get(j.check.check)).find((p) => p);
  const contra = contradictions(claim, judged);
  for (const x of contra) {
    reasons.push(x.late
      ? `${x.check}: the agent's prediction (${x.predicted}) was recorded after ${x.run} started, so it predicts nothing`
      : `${x.check}: the agent predicted ${x.predicted}, and ${x.run} ${x.outcome}`);
  }
  return {
    claim: claim.claim, commit: claim.commit, outcome,
    stale: claim.checks.some((c) => c.state === 'never_started' && c.never_started === 'newer_claim'),
    reasons: unique(reasons),
    checks: judged.map((j) => j.result),
    requirements,
    smallest: first?.smallest ?? null,
    points_to: first?.points_to ?? null,
    open_items: items,
    send_backs: [...sendBacks.values()].map((b): SendBack => ({ cause: b.cause, checks: [...b.checks], smallest: b.smallest })),
    fix_tasks: [...fixTasks.values()].map((t): FixTask => ({ cause: t.cause, checks: [...t.checks], tests: [...t.tests] })),
    asks: unique(asks.map((a) => canonical(a))).map((a) => JSON.parse(a) as VerdictAsk),
    key: key(claim),
    contradictions: contra,
  };
}

function requirementOutcome(
  claim: ClaimInput, q: Requirement, covering: Judged[], pointers: Map<string, Pointer | null>,
  approvals: Map<string, string[]>, calls: string[], items: OpenItem[], reasons: string[],
): RequirementOutcome {
  let asked = false;
  let own: Result;
  let why: string | null = null;
  // The open item's words, when they differ from the reason's: the item leaves out what runs decide.
  let item: string | null = null;
  let closes = '';
  // A model's opinion is a reading, never a verdict (#68): a model's check covers nothing alone.
  const atDepth = covering.filter((j) => j.check.oracle !== 'model' && DEPTH[j.check.depth] >= DEPTH[q.depth] && (!q.numbers || j.check.contract !== undefined));
  if (q.oracle === 'model') {
    own = 'INCONCLUSIVE';
    why = `${q.req} rests on a model's judgment, which is a reading, never a verdict: it needs your call`;
    closes = 'your call, beside the checked facts';
    if (highest(covering.map((j) => j.result.outcome)) === 'PASS') {
      calls.push(q.req);
      asked = true;
    }
  } else if (q.oracle === 'person') {
    own = q.answer === undefined ? 'pending' : q.answer === 'unanswered' ? 'INCONCLUSIVE' : q.answer;
    if (own === 'pending') why = `${q.req} waits on your answer to ${q.ask ?? 'its ask'}`;
    else if (own === 'INCONCLUSIVE') why = `${q.req}: ${q.ask ?? 'its ask'} ended unanswered`;
    else if (own === 'FAIL') why = `${q.req}: your answer to ${q.ask ?? 'its ask'} is FAIL`;
    closes = `your answer to ${q.ask ?? 'its ask'}`;
  } else if (atDepth.length === 0 && covering.some((j) => j.check.oracle === 'model')) {
    own = 'INCONCLUSIVE';
    why = `${q.req} is covered only by a model's check, whose opinion is a reading, never a verdict: it needs a check whose oracle is code, or your call`;
    closes = `a check at depth ${q.depth} whose oracle is code, or your call`;
  } else if (atDepth.length === 0) {
    own = 'INVALID';
    const kind = q.numbers ? `check with a numeric contract at depth ${q.depth}` : `check at depth ${q.depth}`;
    why = `${q.req} is covered by no ${kind}: it needs a ${kind}`;
    closes = `a ${kind}`;
  } else if (atDepth.every((j) => j.check.source === 'own')) {
    own = 'INCONCLUSIVE';
    // You're asked to approve only an own check that passed, and only while that approval is what's left.
    const passed = atDepth.find((j) => j.result.outcome === 'PASS');
    const approve = (passed ?? atDepth[0]!).check.check;
    why = `${q.req} is covered at depth ${q.depth} only by the agent's own checks: approve ${approve}`;
    item = `${q.req} is covered at depth ${q.depth} only by the agent's own checks`;
    closes = `your approval of ${approve}, or a check at depth ${q.depth} that isn't the agent's own`;
    if (passed && highest(covering.map((j) => j.result.outcome)) === 'PASS') {
      approvals.set(approve, [...(approvals.get(approve) ?? []), q.req]);
      asked = true;
    }
  } else {
    // A requirement about what real users get isn't met by a stand-in (#30): a counted run whose setup seeded a
    // table nothing outside the test, fixture and script folders writes leaves it INCONCLUSIVE, naming the table.
    const standIns = q.real_users === true
      ? sorted(atDepth.flatMap((j) => j.runs.flatMap((r) => (r.stand_ins ?? []).map((s) => `${j.check.check}'s run seeded \`${s.table}\` from \`${s.by}\` as a stand-in`))))
      : [];
    if (standIns.length) {
      own = 'INCONCLUSIVE';
      why = `${q.req} is about what real users get, and ${standIns.join(', ')}`;
      closes = 'a run whose setup writes nothing the code outside the test, fixture and script folders doesn\'t, or your answer';
    } else own = 'PASS';
  }
  const unscored = q.score && own === 'PASS' && covering.every((j) => j.result.outcome !== 'pending') ? scoreWhy(q, atDepth) : null;
  if (unscored) {
    own = 'INVALID';
    why = unscored;
    closes = 'a run of its score check that reports one score its honest bound allows';
  }

  const outcome = highest([own, ...covering.map((j) => j.result.outcome)]);
  if (why && own !== 'PASS') {
    reasons.push(why);
    if (own !== 'pending') {
      const scope = { repo: claim.repo, task: claim.task, req: q.req };
      const text = `${q.req} ${own}: ${(item ?? why).slice(q.req.length).replace(/^:?\s*/, '')}`;
      items.push({
        id: openItemId(text, scope), text, scope, check: null,
        closes_with: { evidence: closes, depth: q.depth, environment: null, runs_needed: 0 },
        needs_you: asked, count: 1,
      });
    }
  }
  const decider = atDepth.find((j) => j.check.source !== 'own') ?? atDepth[0] ?? covering[0];
  const failing = covering.map((j) => pointers.get(j.check.check)).find((p) => p);
  const counted = covering.flatMap((j) => j.runs);
  const outcomeRow: RequirementOutcome = {
    req: q.req, outcome,
    check: covering.map((j) => j.check.check).join(', ') || 'none',
    depth: q.depth, oracle: q.oracle,
    runs: { clean: decider?.result.clean ?? 0, needed: decider?.result.needed ?? 0, counted: sorted(counted.map((r) => r.run)) },
    smallest: failing?.smallest ?? null,
    points_to: failing ? pointsText(failing.points_to) : null,
    evidence: sorted(counted.flatMap((r) => r.evidence).filter((s) => s.state === 'captured' && s.sha256 && HEX64.test(s.sha256)).map((s) => s.sha256!)),
    proof: q.oracle === 'person' ? 'decision' : decider?.check.proof ?? 'statement',
  };
  if (q.oracle === 'person' && q.ask) outcomeRow.ask = q.ask;
  return outcomeRow;
}

export function scoreOf(scores: readonly number[]): number | undefined {
  const s = [...scores].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)];
}

function scoreWhy(q: Requirement, judged: Judged[]): string | null {
  const runs = judged.flatMap((j) => j.runs).filter((r) => r.outcome === 'passed' || r.outcome === 'failed');
  if (!runs.length) return null;
  const silent = runs.filter((r) => typeof r.score !== 'number');
  if (silent.length) return `${q.req}'s score check reported no score in ${sorted(silent.map((r) => r.run)).join(', ')}`;
  const { unit, better, honest_bound: bound } = q.score!;
  const reading = scoreOf(runs.map((r) => r.score as number))!;
  const past = bound !== null && (better === 'lower' ? reading < bound : reading > bound);
  return past ? `${q.req}'s score ${reading} ${unit} is past its honest bound of ${bound} ${unit}` : null;
}

function key(claim: ClaimInput): VerdictKey {
  return {
    commit: claim.commit,
    doc_revisions: [],
    check_digests: sorted(claim.checks.map((c) => c.digest)),
    state_digests: sorted((claim.state ?? []).filter((d) => HEX64.test(d))),
    environment: sorted(claim.checks.map((c) => canonical(c.environment))).join(' | ') || 'none',
    tools: sorted(claim.checks.flatMap((c) => Object.entries(c.tools).map(([k, v]) => `${k}@${v}`))),
  };
}

/**
 * Why the verdict is stale on `commit`, or null while it still covers it. On a workspace, `state` is what its state
 * sources read now: a digest that differs from the ones the verdict pinned makes it stale too.
 */
export function staleReason(v: Verdict, commit: string, state?: readonly string[]): string | null {
  if (commit !== v.commit) return `the verdict covers commit ${v.commit}, and the claim is now at ${commit}`;
  if (state === undefined) return null;
  // An entry that isn't a digest was judged once, as INVALID; it is never drift.
  const now = new Set(state.filter((d) => HEX64.test(d))), was = new Set(v.key.state_digests);
  const drifted = sorted([...[...now].filter((d) => !was.has(d)), ...[...was].filter((d) => !now.has(d))]);
  return drifted.length ? `the state the verdict read changed: ${drifted.join(', ')}` : null;
}

/**
 * Each counted run a prediction disagrees with, and each a prediction was recorded only after it started. Only the
 * earliest and latest prediction of each outcome can change what a run shows, so one pass over the predictions and
 * one over the counted runs decide it, whatever the agent's count of predictions. A run with no start, or a start
 * past its end, can't be shown to follow any prediction.
 */
function contradictions(claim: ClaimInput, judged: readonly Judged[]): Contradiction[] {
  return predictionContradictions(claim.predictions ?? [], judged.map((j) => ({ check: j.check.check, runs: j.runs })));
}
/** The same rule over a claim's predictions and each check's counted runs, for a reader without a verdict, as deep_status. */
export function predictionContradictions(
  predictions: readonly Prediction[],
  checks: readonly { check: string; runs: readonly Pick<Run, 'run' | 'outcome' | 'started' | 'ended'>[] }[],
): Contradiction[] {
  const span = new Map<string, { first: number; last: number }>();
  for (const p of predictions) {
    // A prediction with no time can't be placed before or after anything; it hides nothing the others show.
    if (!Number.isFinite(p.at)) continue;
    const key = `${p.check}\0${p.expects}`;
    const at = span.get(key);
    if (!at) span.set(key, { first: p.at, last: p.at });
    else { at.first = Math.min(at.first, p.at); at.last = Math.max(at.last, p.at); }
  }
  const out: Contradiction[] = [];
  for (const j of checks) {
    const expected = (['passed', 'failed'] as const).flatMap((expects) => {
      const at = span.get(`${j.check}\0${expects}`);
      return at ? [{ expects, ...at }] : [];
    });
    if (!expected.length) continue;
    for (const r of j.runs) {
      if (r.outcome !== 'passed' && r.outcome !== 'failed' && r.outcome !== 'overran') continue;
      const began = r.started === undefined ? undefined : Math.min(r.started, r.ended);
      for (const { expects, first, last } of expected) {
        if (began === undefined || last >= began) out.push({ check: j.check, run: r.run, predicted: expects, outcome: r.outcome, late: true });
        if (began !== undefined && first < began && (r.outcome === 'passed') !== (expects === 'passed')) {
          out.push({ check: j.check, run: r.run, predicted: expects, outcome: r.outcome, late: false });
        }
      }
    }
  }
  const order = (x: Contradiction): string => `${x.run}\0${x.predicted}\0${x.late}`;
  return out.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

/** The verdict record's hash, leaving out display fields: reasons, their codes, open item words, ask questions and contradictions. */
export function verdictHash(v: Verdict): string {
  return sha256(canonical({
    ...v,
    reasons: undefined,
    why: undefined,
    contradictions: undefined,
    checks: v.checks.map((c) => ({ ...c, reasons: undefined })),
    open_items: v.open_items.map((i) => ({ ...i, text: undefined })),
    asks: v.asks.map((a) => ({ ...a, question: undefined })),
  }));
}
