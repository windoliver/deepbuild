import { createHash } from 'node:crypto';
import { stableText } from '@deepbuild/contracts';
import { verdict } from '@deepbuild/verdicts';
import type { BaseResult, ClaimCheck, ClaimInput, ContractResult, ContractSide, Depth, EvidenceSlot, Failure, NumericContract, Proof, Requirement, Run, RunOutcome, Source, TimingReport, Verdict } from '@deepbuild/verdicts';
import { maskIn } from './mask.js';

/** One failed test as check.kind@1 reports it. */
interface RecordedFailure { test: string; file: string; line: number; stack: string | null; assertion: boolean; message: string }
/** A closed run as the command check kind records it: a run outcome and the record's fields the claim reads, never a verdict. */
export interface RecordedRun {
  run: string;
  outcome: RunOutcome;
  testsRun: number;
  /**
   * Whether a test tool's report counted its tests (#1861): false when its exit status was its one result, as a
   * typecheck's is; absent from a kind that doesn't say.
   */
  tested?: boolean;
  failures: RecordedFailure[];
  evidence: string[];
  read: string[];
  mask: string | null;
  exit: { code: number | null; signal: NodeJS.Signals | null; cause: 'exit' | 'deadline' | 'stop' | 'limit' } | null;
  /** Scrubbed by value, then digested: the digests are what the run's output evidence holds. */
  output: { stdout: string; stderr: string; sha256: { stdout: string; stderr: string } };
  attempts: { test: string; outcome: 'passed' | 'failed' }[];
  seeded: { name: string; by: string; standIn: boolean }[];
  /** Per output of the contract, from the tool's report; null without a contract. */
  contract: { output: string; size: number; compared: number | null; largest_error: number | null }[] | null;
  /** A stated speed's timing report (#1863), from the numbers check's timing check: why its timing counts or can't. */
  speed?: TimingReport;
  reading?: { sha256: string; quote: string | null };
  cause?: { cause: 'signal'; key: string | null } | { cause: 'memory' | 'deadline' };
  score?: number | null;
}
/** A check of the claim, as the definition locks it, with every run of it on the claim's commit, in order. */
export interface ClaimedCheck {
  check: string;
  /** The command line as locked; the core's masked-exit rule reads it. */
  command: string;
  source: Source;
  covers: string[];
  depth?: Depth;
  proof?: Proof;
  inputs?: string[];
  deadline?: string;
  contract?: NumericContract;
  /** The clean runs it needs, one when absent. */
  needed?: number;
  /** The fewest tests a passing run of it may count (#2218). */
  min_tests?: number;
  runs: RecordedRun[];
  /** How the check ran on the merge base (#31), for a fix check; absent while it hasn't, or couldn't. */
  base?: BaseResult;
  /** Absent: the engine reads it from the runs; running while more start; ended once the gate starts no more (an uncounted run alone leaves it short of clean runs, never pending). */
  state?: 'running' | 'ended' | 'never_started';
  never_started?: 'quick_check_failed' | 'kept_working' | 'loop' | 'newer_claim';
}
/** The definition's requirement, and whether it is about what real users get. */
export interface ClaimRequirement extends Requirement { real_users?: boolean }
export interface ClaimedRuns { claim: string; agent: string; repo: string; task: string; commit: string; requirements: ClaimRequirement[]; checks: ClaimedCheck[]; now: number; /** A workspace claim's digests of what its state sources read (#67), part of the verdict's key. */ state?: string[] }
/** The planted twin: a gate that judges only the exit code, with no masked-exit rule; tests only. */
type VerdictPlant = 'exit-code-only';
/**
 * A fault the kit gate@1 plays for a row of the verdict table no commit can reach (#33), named by
 * DEEP_HUB_TEST_JUDGE_FAULT, which only the kit sets: what a broken runner, evidence store or state source would hand
 * the engine (two records of one run that differ, a stdout slot missing, truncated or with no digest, a state digest
 * that isn't one), or what the hub doesn't gather from you yet (a waiver of every failure, a numeric contract, your
 * answer to a requirement whose oracle is you, a failure rate too wide to count, a quick check that failed so no
 * check started, a claim no requirement reaches, as a definition the hub refuses to lock empty would leave it). Each is applied to every check, run or requirement it names, and to nothing else.
 */
export type JudgeFault =
  | 'conflicting-record' | 'evidence-missing' | 'evidence-missing-outside' | 'evidence-no-digest' | 'evidence-truncated' | 'state-not-a-digest'
  | 'contract-unreported' | 'contract-short' | 'waived' | 'answered-pass' | 'answered-fail' | 'ask-unanswered' | 'rate-unreadable' | 'quick-check-failed' | 'no-requirements';
export const JUDGE_FAULTS: readonly JudgeFault[] = [
  'conflicting-record', 'evidence-missing', 'evidence-missing-outside', 'evidence-no-digest', 'evidence-truncated', 'state-not-a-digest',
  'contract-unreported', 'contract-short', 'waived', 'answered-pass', 'answered-fail', 'ask-unanswered', 'rate-unreadable', 'quick-check-failed', 'no-requirements',
];
/** The contract the contract faults declare: two outputs' worth of `total`, compared in FP32 against an FP64 reference. */
const KIT_CONTRACT: NumericContract = {
  reference: { precision: 'fp64' }, accumulate: 'fp32', tolerances: [{ output: 'total', size: 2, atol: 0, rtol: 0, unit: 'cents' }], twin: { accumulate: 'fp16' }, assert: 'the totals match the reference',
};
const DAY_MS = 86_400_000;
function faultedRuns(claim: ClaimedRuns, fault: JudgeFault): ClaimedRuns {
  if (fault !== 'contract-unreported' && fault !== 'contract-short') return claim;
  const counts = fault === 'contract-short' ? [{ output: 'total', size: 2, compared: 1, largest_error: 0 }] : null;
  return { ...claim, checks: claim.checks.map((c) => ({ ...c, contract: KIT_CONTRACT, runs: c.runs.map((r) => ({ ...r, contract: counts })) })) };
}
function faultedInput(input: ClaimInput, fault: JudgeFault): ClaimInput {
  const slot = (state: EvidenceSlot): ((r: Run) => Run) => (r) => ({ ...r, evidence: r.evidence.map((s) => (s.slot === 'stdout' ? state : s)) });
  const answered = (answer: 'PASS' | 'FAIL' | 'unanswered') => ({ ...input, requirements: input.requirements.map((q) => (q.oracle === 'person' ? { ...q, answer, ask: 'ask:gatekit' } : q)) });
  switch (fault) {
    case 'conflicting-record': {
      const first = input.runs[0];
      return first ? { ...input, runs: [...input.runs, { ...first, outcome: first.outcome === 'passed' ? 'failed' : 'passed' }] } : input;
    }
    case 'evidence-missing': return { ...input, runs: input.runs.map(slot({ slot: 'stdout', state: 'missing', reason: 'the capture never ended' })) };
    case 'evidence-missing-outside': return { ...input, runs: input.runs.map(slot({ slot: 'stdout', state: 'missing', outside_code: true, reason: 'the disk was full' })) };
    case 'evidence-no-digest': return { ...input, runs: input.runs.map(slot({ slot: 'stdout', state: 'captured' })) };
    case 'evidence-truncated': return { ...input, runs: input.runs.map(slot({ slot: 'stdout', state: 'truncated', counts: { kept: 1, expected: 2 } })) };
    case 'state-not-a-digest': return { ...input, state: [...(input.state ?? []), 'not-a-digest'] };
    case 'waived': return { ...input, waivers: input.runs.flatMap((r) => r.failures.map((f) => ({ check: r.check, error: f.message, owner: 'you', approved_by: 'you', ends: { date: input.now + DAY_MS } }))) };
    case 'answered-pass': return answered('PASS');
    case 'answered-fail': return answered('FAIL');
    case 'ask-unanswered': return answered('unanswered');
    case 'rate-unreadable': return { ...input, checks: input.checks.map(({ runs: _, ...c }) => ({ ...c, accept: '0%' })) };
    case 'quick-check-failed': return { ...input, checks: input.checks.map((c) => ({ ...c, state: 'never_started' as const, never_started: 'quick_check_failed' as const })) };
    case 'no-requirements': return { ...input, requirements: [] };
    default: return input;
  }
}

/** A check's digest, as the record names one (`d1:` and the sha256): the command and the contract, so a run of another counts for nothing. */
const digestOf = (c: ClaimedCheck): string => `d1:${createHash('sha256').update(stableText({ check: c.check, command: c.command, contract: c.contract ?? null })).digest('hex')}`;

/** The contract report the engine reads, from the counts the tool's report gave: a count below the size, or none, is INVALID naming the output. */
function contractOf(contract: NumericContract, r: RecordedRun): ContractResult | undefined {
  if (!r.contract) return undefined;
  const compared: Record<string, number> = {};
  const largest: Record<string, number> = {};
  const reasons: string[] = [];
  for (const t of contract.tolerances) {
    const count = r.contract.find((c) => c.output === t.output);
    if (count?.compared === null || count?.compared === undefined) { reasons.push(`output ${t.output}: no count in the report`); continue; }
    compared[t.output] = count.compared;
    if (count.largest_error !== null) largest[t.output] = count.largest_error;
    if (count.compared < t.size) reasons.push(`output ${t.output}: ${count.compared} of ${t.size} elements compared`);
  }
  const twin: ContractSide = { outcome: 'unrun', failed_at: null, compared: {}, largest_error: {} };
  return { run: { outcome: r.outcome === 'passed' ? 'passed' : 'failed', failed_at: null, compared, largest_error: largest }, twin, outcome: reasons.length ? 'INVALID' : 'counts', reasons };
}

function recordOf(claim: ClaimedRuns, c: ClaimedCheck, digest: string, r: RecordedRun, exitOnly: boolean): Run {
  const outcome: RunOutcome = exitOnly && r.exit ? (r.exit.code === 0 ? 'passed' : 'failed') : r.outcome;
  const failures: Failure[] = r.failures.map((f) => ({ test: f.test, message: f.message, cause: c.check, frames: [{ file: f.file, line: f.line }], covers: [], case: null }));
  const evidence: EvidenceSlot[] = [
    { slot: 'stdout', state: 'captured', sha256: r.output.sha256.stdout },
    { slot: 'stderr', state: 'captured', sha256: r.output.sha256.stderr },
    ...(r.reading ? [{ slot: 'reading', state: 'captured' as const, sha256: r.reading.sha256 }] : []),
  ];
  const standIns = r.seeded.filter((s) => s.standIn).map((s) => ({ table: s.name, by: s.by }));
  const contract = c.contract ? contractOf(c.contract, r) : undefined;
  return {
    run: r.run, check: c.check, claim: claim.claim, commit: claim.commit, digest, environment: {}, tools: {},
    outcome, ended: claim.now, tests_run: exitOnly && outcome === 'passed' ? Math.max(r.testsRun, 1) : r.testsRun, reads: [...r.read], failures, evidence, kept: true,
    ...(outcome === 'missing' ? { missing: { cause: r.failures[0]?.message ?? 'the run never started', owner: 'you', since: claim.now } } : {}),
    ...(contract ? { contract } : {}),
    ...(r.speed ? { timing: { ...r.speed, reasons: [...r.speed.reasons] } } : {}),
    ...(r.score !== undefined ? { score: r.score } : {}),
    ...(r.attempts.length ? { attempts: r.attempts.map((a) => ({ ...a })) } : {}),
    ...(standIns.length ? { stand_ins: standIns } : {}),
    ...(r.reading ? { reading: { sha256: r.reading.sha256, quote: r.reading.quote } } : {}),
    ...(r.cause?.cause === 'signal' && r.cause.key !== null ? { crash: r.cause.key } : {}),
    ...(outcome === 'stopped' && r.cause?.cause === 'memory' && r.mask !== null ? { stopped_because: r.mask } : {}),
  };
}

export function claimVerdict(given: ClaimedRuns, options: { plant?: VerdictPlant; fault?: JudgeFault } = {}): Verdict {
  const exitOnly = options.plant === 'exit-code-only';
  const claim = options.fault ? faultedRuns(given, options.fault) : given;
  const checks: ClaimCheck[] = [];
  const runs: Run[] = [];
  for (const c of claim.checks) {
    const digest = digestOf(c);
    const mask = exitOnly ? null : maskIn(c.command) ?? c.runs.map((r) => r.mask).find((m): m is string => m !== null && maskIn(m) !== null) ?? null;
    const unrecorded = exitOnly ? undefined : c.runs.map((r) => r.mask).find((m): m is string => m?.startsWith("the report can't record a failure") ?? false);
    const proof: Proof = c.proof ?? (c.runs.some((r) => r.tested === false) && !c.runs.some((r) => r.tested) ? 'static_check' : 'test_run');
    checks.push({
      check: c.check, digest, source: c.source, depth: c.depth ?? 'unit', proof, covers: [...c.covers],
      ...(c.inputs ? { inputs: [...c.inputs] } : {}), ...(c.deadline !== undefined ? { deadline: c.deadline } : {}), ...(c.needed !== undefined ? { runs: c.needed } : {}), ...(c.min_tests !== undefined ? { min_tests: c.min_tests } : {}),
      ...(mask !== null ? { cant_fail: `exit status masked by \`${mask}\`` } : unrecorded ? { cant_fail: unrecorded } : {}),
      ...(c.contract ? { contract: c.contract } : {}),
      ...(c.base ? { base: c.base } : {}),
      ...(c.state ? { state: c.state } : {}), ...(c.never_started ? { never_started: c.never_started } : {}),
      environment: {}, tools: {},
    });
    for (const r of c.runs) runs.push(recordOf(claim, c, digest, r, exitOnly));
  }
  const input: ClaimInput = {
    claim: claim.claim, agent: claim.agent, repo: claim.repo, task: claim.task, commit: claim.commit,
    requirements: claim.requirements, checks, runs, changes: [], waivers: [], now: claim.now, ...(claim.state ? { state: claim.state } : {}),
  };
  return verdict(options.fault ? faultedInput(input, options.fault) : input);
}
