import type { ClaimCheck, ClaimInput, ContractResult, EvidenceSlot, Requirement, Result, Run, RunOutcome } from '../../../packages/verdicts/src/index.ts';
import { check, claim, COMMIT, failure, reqId, requirement, run } from '../28/helpers.ts';
import { CONTRACT } from '../28/generate.ts';

export interface Frag { requirements: Requirement[]; checks: ClaimCheck[]; runs: Run[] }
type RunSpec = RunOutcome | (Partial<Run> & { outcome: RunOutcome });

export function frag(i: number, over: Partial<ClaimCheck>, specs: RunSpec[], req: Partial<Requirement> = {}): Frag {
  const c = check(`c${i}`, { covers: [reqId(i)], ...over });
  const runs = specs.map((s) => (typeof s === 'string' ? run(c, COMMIT, s) : run(c, COMMIT, s.outcome, s)));
  return { requirements: [requirement(i, req)], checks: [c], runs };
}

const conflicting = (f: Frag): Frag => ({ ...f, runs: [...f.runs, { ...f.runs[0]!, outcome: 'failed', ended: f.runs[0]!.ended + 1 }] });
const side = (outcome: 'passed' | 'failed', err: number): ContractResult['run'] =>
  ({ outcome, failed_at: outcome === 'failed' ? 'assert_close' : null, compared: { out: 4 }, largest_error: { out: err } });
const TWIN_PASSED: ContractResult = { run: side('passed', 0), twin: side('passed', 0.004), outcome: 'INVALID', reasons: ['the twin passed: largest error 0.004'] };
const TAX = 'cart.test.ts › rounds tax';

export const ROWS: readonly (readonly [string, Result, (i: number) => Frag])[] = [
  ['otherwise', 'PASS', (i) => frag(i, {}, ['passed'])],
  ['running', 'pending', (i) => frag(i, { state: 'running' }, [])],
  ['never started', 'pending', (i) => frag(i, { state: 'never_started', never_started: 'newer_claim' }, [])],
  ['your answer, PASS', 'PASS', (i) => frag(i, {}, ['passed'], { oracle: 'person', ask: `ask:P${i}`, answer: 'PASS' })],
  ['your answer, FAIL', 'FAIL', (i) => frag(i, {}, ['passed'], { oracle: 'person', ask: `ask:P${i}`, answer: 'FAIL' })],
  ['your answer, none yet', 'pending', (i) => frag(i, {}, ['passed'], { oracle: 'person', ask: `ask:P${i}` })],
  ['your answer, unanswered', 'INCONCLUSIVE', (i) => frag(i, {}, ['passed'], { oracle: 'person', ask: `ask:P${i}`, answer: 'unanswered' })],
  ['flaky', 'INCONCLUSIVE', (i) => frag(i, {}, ['passed', 'failed'])],
  ['stopped', 'INCONCLUSIVE', (i) => frag(i, {}, ['stopped'])],
  ['too few', 'INCONCLUSIVE', (i) => frag(i, { runs: 3, state: 'ended' }, ['passed'])],
  ['evidence gap', 'INCONCLUSIVE', (i) => frag(i, {}, [{ outcome: 'passed', evidence: [{ slot: 'video', state: 'truncated', counts: { kept: 3, expected: 5 } }] }])],
  ['own only', 'INCONCLUSIVE', (i) => frag(i, { source: 'own' }, ['passed'])],
  ['missing', 'BLOCKED', (i) => frag(i, {}, ['missing'])],
  ['bad rate', 'BLOCKED', (i) => frag(i, { accept: '0%' }, ['passed'])],
  ['evidence outside the code', 'BLOCKED', (i) => frag(i, {}, [{ outcome: 'passed', evidence: [{ slot: 'screenshot', state: 'missing', reason: 'simulator unavailable', outside_code: true }] }])],
  ['inherited', 'BLOCKED', (i) => frag(i, { source: 'spec', base: { outcome: 'failed', on_assertion: true, failed_tests: [TAX] } }, [{ outcome: 'failed', failures: [failure(TAX)] }])],
  ["can't fail", 'INVALID', (i) => frag(i, { cant_fail: 'exit status masked by `|| true`' }, ['passed'])],
  ['ran nothing', 'INVALID', (i) => frag(i, {}, ['ran_nothing'])],
  ['two records of one run differ', 'INVALID', (i) => conflicting(frag(i, {}, ['passed']))],
  ['timing report INVALID', 'INVALID', (i) => frag(i, {}, [{ outcome: 'passed', timing: { outcome: 'INVALID', reasons: ['the timing check names no baseline'], warm: false } }])],
  ['timing a reading', 'INCONCLUSIVE', (i) => frag(i, {}, [{ outcome: 'passed', timing: { outcome: 'reading', reasons: ['the baseline side ran on another machine'], warm: false } }])],
  ['model check alone', 'INCONCLUSIVE', (i) => frag(i, { oracle: 'model' }, ['passed'])],
  ['contract report INVALID with no reasons', 'INVALID', (i) => frag(i, { contract: CONTRACT }, [{ outcome: 'passed', contract: { ...TWIN_PASSED, reasons: [] } }])],
  ['passed with 0 tests run', 'INVALID', (i) => frag(i, {}, [{ outcome: 'passed', tests_run: 0 }])],
  ['fix base failed only off its assertions', 'INVALID', (i) => frag(i, { base: { outcome: 'failed', on_assertion: false, failed_tests: [TAX] } }, ['passed'], { on_base: 'fails' })],
  ['fix with no base run', 'INVALID', (i) => frag(i, {}, ['passed'], { on_base: 'fails' })],
  ['numbers requirement, no contract', 'INVALID', (i) => frag(i, {}, ['passed'], { numbers: true })],
  ['evidence missing inside the code', 'INCONCLUSIVE', (i) => frag(i, {}, [{ outcome: 'passed', evidence: [{ slot: 'screenshot', state: 'missing', reason: 'the page never rendered' }] }])],
  ['overran and passed', 'INCONCLUSIVE', (i) => frag(i, { deadline: '90 s' }, ['overran', 'passed'])],
  ['uncounted only', 'pending', (i) => frag(i, {}, ['uncounted'])],
  ['running, a run missing', 'BLOCKED', (i) => frag(i, { state: 'running' }, ['missing'])],
  ['evidence captured with no digest', 'INCONCLUSIVE', (i) => frag(i, {}, [{ outcome: 'passed', evidence: [{ slot: 'report', state: 'captured' }] }])],
  ['evidence in an unknown state', 'INCONCLUSIVE', (i) => frag(i, {}, [{ outcome: 'passed', evidence: [{ slot: 'report', state: 'lost' as unknown as EvidenceSlot['state'] }] }])],
  ['contract run with no contract report', 'INVALID', (i) => frag(i, { contract: CONTRACT }, ['passed'])],
  ['fix passes on base', 'INVALID', (i) => frag(i, { base: { outcome: 'passed', on_assertion: false, failed_tests: [] } }, ['passed'], { on_base: 'fails' })],
  ['contract', 'INVALID', (i) => frag(i, { contract: CONTRACT }, [{ outcome: 'passed', contract: TWIN_PASSED }])],
  ['uncovered', 'INVALID', (i) => frag(i, {}, ['passed'], { depth: 'journey' })],
  ['all failed', 'FAIL', (i) => frag(i, {}, ['failed'])],
  ['overran', 'FAIL', (i) => frag(i, { deadline: '90 s' }, ['overran'])],
];

export const rowOf = (name: string) => {
  const found = ROWS.find(([n]) => n === name);
  if (!found) throw new Error(`no row ${name}`);
  return found;
};

export function combine(...frags: Frag[]): ClaimInput {
  return claim({
    requirements: frags.flatMap((f) => f.requirements),
    checks: frags.flatMap((f) => f.checks),
    runs: frags.flatMap((f) => f.runs),
  });
}
