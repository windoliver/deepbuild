// Regressions the acceptance suite (tests/acceptance/28) doesn't reach: exact run counts at the edges of a
// decimal rate, claims with no requirements, waived runs, open item IDs, where a FAIL points, and `**/` globs.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { openRecord } from '@deepbuild/record';
import { conductRun, markStale, openItemId, recordVerdict, runContract, runsNeeded, selectReruns, staleReason, verdict, verdictHash } from '../src/index.js';
import type { ClaimCheck, ClaimInput, Failure, Run } from '../src/index.js';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const D = 'd'.repeat(40), C = 'c'.repeat(40);
const REQ = 'req:DEF#R1';
function check(id: string, over: Partial<ClaimCheck> = {}): ClaimCheck {
  return { check: id, digest: `d1:${'0'.repeat(64)}`, source: 'definition', depth: 'unit', proof: 'test_run', covers: [REQ], inputs: ['src/**'], environment: {}, tools: {}, ...over };
}
let n = 0;
function run(c: ClaimCheck, outcome: Run['outcome'], over: Partial<Run> = {}): Run {
  n++;
  return {
    run: `run:R${n}`, check: c.check, claim: 'claim:X', commit: D, digest: c.digest, environment: {}, tools: {}, outcome, ended: n,
    tests_run: outcome === 'passed' || outcome === 'failed' ? 1 : 0, reads: [], failures: [], evidence: [], kept: true, ...over,
  };
}
const failure = (test: string, over: Partial<Failure> = {}): Failure =>
  ({ test, message: `${test} broke`, cause: 'change:mine', frames: [{ file: `src/${test}.ts`, line: 1 }], covers: [`src/${test}.ts`], case: `${test} case`, ...over });
function claim(over: Partial<ClaimInput>): ClaimInput {
  return {
    claim: 'claim:X', agent: 'session:A', repo: 'shop', task: 'task:T', commit: D,
    requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes' }], checks: [], runs: [], changes: [], waivers: [], now: 0, ...over,
  };
}

describe('runsNeeded at the edges of a decimal rate', () => {
  it('a rate whose 1 − p rounds to 1 in floating point is BLOCKED at once, never a hang', () => {
    const started = performance.now();
    expect(runsNeeded({ accept: '0.0000000000000001%' }).ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  it('a rate written with 400 trailing zeros is still exactly 10%', () => {
    expect(runsNeeded({ accept: `10.${'0'.repeat(400)}%` })).toEqual({ ok: true, needed: 29 });
  });
  it('a rate that needs tens of thousands of runs is counted in well under a verdict budget', () => {
    const started = performance.now();
    const r = runsNeeded({ accept: '0.0046%' });
    expect(r.ok && r.needed > 60_000).toBe(true);
    expect(performance.now() - started).toBeLessThan(10);
  });
});

describe('runsNeeded on a long rate whose estimate lands near a whole number', () => {
  it('is counted exactly and fast', () => {
    const p = 1 - Math.pow(0.05, 1 / 50000);
    const accept = `${(p * 100).toPrecision(17)}${'0'.repeat(200)}1%`;
    const started = performance.now();
    expect(runsNeeded({ accept })).toEqual({ ok: true, needed: 50000 });
    expect(performance.now() - started).toBeLessThan(50);
  });
});

describe('needs you', () => {
  it('a flaky own check\'s item stays out of it, and so does its requirement\'s, with no approval asked for a check that didn\'t pass', () => {
    const own = check('own', { source: 'own', runs: 3 });
    const v = verdict(claim({ checks: [own], runs: [run(own, 'passed'), run(own, 'failed', { failures: [failure('t')] })] }));
    expect(v.open_items.find((i) => i.check === 'own')?.needs_you).toBe(false);
    expect(v.open_items.find((i) => i.check === null)?.needs_you).toBe(false);
  });
  it('a passing own check\'s requirement item is in it, with the approval ask', () => {
    const own = check('own', { source: 'own' });
    const v = verdict(claim({ checks: [own], runs: [run(own, 'passed')] }));
    expect(v.open_items.find((i) => i.check === null)?.needs_you).toBe(true);
    expect(v.asks.map((a) => a.kind)).toEqual(['authority']);
  });
  it('a FAIL check raises no unblock ask for a missing run its FAIL outranks', () => {
    const c = check('u', { runs: 2 });
    const v = verdict(claim({ checks: [c], runs: [run(c, 'failed', { failures: [failure('t')] }), run(c, 'missing', { missing: { cause: 'secret K', owner: 'you', since: 0 } })] }));
    expect(v.outcome).toBe('FAIL');
    expect(v.asks).toEqual([]);
    expect(v.open_items.map((i) => i.needs_you)).toEqual([false]);
  });
});

describe('runContract', () => {
  it('keeps a NaN as the largest error', () => {
    const contract = { reference: { precision: 'fp64' as const }, accumulate: 'fp32' as const, tolerances: [{ output: 'y', size: 2, atol: 1e-3, rtol: 0, unit: 'value' }], twin: { accumulate: 'fp16' as const }, assert: 'assert_close' };
    const r = runContract(contract, { reference: () => ({ y: [1, 1] }), underTest: () => ({ y: [Number.NaN, 1.0002] }) });
    expect(r.run.largest_error.y).toBeNaN();
  });
  it('fails the run when the code under test returns more elements than the reference', () => {
    const contract = { reference: { precision: 'fp64' as const }, accumulate: 'fp32' as const, tolerances: [{ output: 'y', size: 2, atol: 1e-3, rtol: 0, unit: 'value' }], twin: { accumulate: 'fp16' as const }, assert: 'assert_close' };
    const r = runContract(contract, { reference: () => ({ y: [1, 2] }), underTest: () => ({ y: [1, 2, 999, Number.NaN] }) });
    expect(r.run.outcome).toBe('failed');
    expect(r.run.failed_at).toBe('assert_close');
  });
});

describe('predictions first', () => {
  const c = check('unit', { runs: 2 });
  it('a run that disagrees with a prediction recorded before it is a contradiction, and the verdict is the runs\' alone', () => {
    const runs = [run(c, 'passed', { started: 10, ended: 11 }), run(c, 'failed', { started: 12, ended: 13, failures: [failure('t')] })];
    const v = verdict(claim({ checks: [c], runs, predictions: [{ check: 'unit', expects: 'passed', at: 5 }] }));
    expect(v.outcome).toBe('INCONCLUSIVE');
    expect(v.contradictions).toEqual([{ check: 'unit', run: runs[1]!.run, predicted: 'passed', outcome: 'failed', late: false }]);
    expect(v.reasons.join(' ')).toContain('predicted');
  });
  it('a prediction recorded after a run started predicts nothing, and is shown as late', () => {
    const runs = [run(c, 'failed', { started: 10, ended: 20, failures: [failure('t')] }), run(c, 'failed', { started: 21, ended: 22, failures: [failure('t')] })];
    const v = verdict(claim({ checks: [c], runs, predictions: [{ check: 'unit', expects: 'failed', at: 15 }] }));
    expect(v.contradictions).toEqual([{ check: 'unit', run: runs[0]!.run, predicted: 'failed', outcome: 'failed', late: true }]);
  });
  it('a prediction never moves a verdict or its hash: a passing claim predicted to fail still passes', () => {
    const runs = [run(c, 'passed', { started: 10, ended: 11 }), run(c, 'passed', { started: 12, ended: 13 })];
    const v = verdict(claim({ checks: [c], runs, predictions: [{ check: 'unit', expects: 'failed', at: 1 }, { check: 'unit', expects: 'failed', at: 1 }] }));
    expect(v.outcome).toBe('PASS');
    expect(v.contradictions.map((x) => x.run)).toEqual(runs.map((r) => r.run));
    expect(verdictHash(v)).toBe(verdictHash(verdict(claim({ checks: [c], runs }))));
  });
  it('a run whose start is recorded after its end can\'t be shown to follow its prediction either', () => {
    const runs = [run(c, 'failed', { started: 100, ended: 50, failures: [failure('t')] }), run(c, 'failed', { started: 100, ended: 51, failures: [failure('t')] })];
    const v = verdict(claim({ checks: [c], runs, predictions: [{ check: 'unit', expects: 'failed', at: 75 }] }));
    expect(v.contradictions.map((x) => x.late)).toEqual([true, true]);
  });
  it('ten thousand predictions, each at its own time, on a thousand runs are judged in well under a verdict budget', () => {
    const wide = check('unit', { runs: 1000 });
    const runs = Array.from({ length: 1000 }, (_, i) => run(wide, 'passed', { started: 20_000, ended: i + 20_001 }));
    const predictions = Array.from({ length: 10_000 }, (_, i) => ({ check: 'unit', expects: 'failed' as const, at: i }));
    const started = performance.now();
    const v = verdict(claim({ checks: [wide], runs, predictions }));
    expect(performance.now() - started).toBeLessThan(100);
    expect(v.outcome).toBe('PASS');
    expect(v.contradictions).toHaveLength(1000);
  });
  it('a prediction with no time hides nothing another prediction shows', () => {
    const runs = [run(c, 'failed', { started: 10, ended: 11, failures: [failure('t')] }), run(c, 'failed', { started: 12, ended: 13, failures: [failure('t')] })];
    const malformed = { check: 'unit', expects: 'passed' } as unknown as { check: string; expects: 'passed'; at: number };
    const v = verdict(claim({ checks: [c], runs, predictions: [{ check: 'unit', expects: 'passed', at: 1 }, malformed] }));
    expect(v.contradictions.map((x) => x.late)).toEqual([false, false]);
  });
  it('a run with no start time can\'t be shown to follow its prediction, so the prediction reads late', () => {
    const runs = [run(c, 'failed', { ended: 20, failures: [failure('t')] }), run(c, 'failed', { ended: 22, failures: [failure('t')] })];
    const v = verdict(claim({ checks: [c], runs, predictions: [{ check: 'unit', expects: 'failed', at: 1 }] }));
    expect(v.contradictions.map((x) => x.late)).toEqual([true, true]);
  });
});

describe('a verdict on a workspace', () => {
  const c = check('unit');
  const state = ['1'.repeat(64), '2'.repeat(64)];
  it('pins to the digests of what its state sources read, and reads stale when one drifts', () => {
    const v = verdict(claim({ checks: [c], runs: [run(c, 'passed')], state }));
    expect(v.key.state_digests).toEqual(state);
    expect(staleReason(v, D, [...state].reverse())).toBeNull();
    expect(staleReason(v, D, [state[0]!, '3'.repeat(64)])).toContain('3'.repeat(64));
  });
  it('a state digest that isn\'t a sha256 makes the claim INVALID naming it, never a verdict that can\'t be recorded', () => {
    const v = verdict(claim({ checks: [c], runs: [run(c, 'passed')], state: ['host:gpu-box sha256:' + '1'.repeat(64)] }));
    expect(v.outcome).toBe('INVALID');
    expect(v.reasons.join(' ')).toContain('host:gpu-box');
    expect(v.open_items).toHaveLength(1);
    expect(v.open_items[0]!.closes_with.evidence).toContain('sha256');
  });
  it('a state entry that isn\'t a sha256 is judged once as INVALID, never again as drift', () => {
    const odd = ['host:gpu-box', '1'.repeat(64)];
    const v = verdict(claim({ checks: [c], runs: [run(c, 'passed')], state: odd }));
    expect(staleReason(v, D, odd)).toBeNull();
    expect(staleReason(v, D, ['host:gpu-box', '2'.repeat(64)])).toContain('2'.repeat(64));
  });
  it('is recorded, and marked stale on drift, through the record', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-verdicts-'));
    try {
      const record = await openRecord({ path: join(dir, 'record.db'), now: () => 1 });
      const v = verdict(claim({ claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9K', checks: [c], runs: [run(c, 'passed')], state }));
      const recorded = await recordVerdict(record, v, 2);
      await expect(markStale(record, recorded, v, D, 3, state)).resolves.toBe(false);
      await expect(markStale(record, recorded, v, D, 4, [state[0]!, '3'.repeat(64)])).resolves.toBe(true);
      await record.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('names each reason the core gave of its own by its code (#2029), as verdict.made@2', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-verdicts-'));
    try {
      const record = await openRecord({ path: join(dir, 'record.db'), now: () => 1 });
      const left = 'open items: 1 still open, each closed only by evidence, your answer or a rule: “add the retry test”';
      const v = verdict(claim({ claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9M', checks: [c], runs: [run(c, 'passed')], state }));
      await recordVerdict(record, { ...v, outcome: 'BLOCKED', reasons: [...v.reasons, left], why: [{ reason: 'open_items', text: left }] }, 2);
      const [made] = (await record.raw(`SELECT v, data FROM events WHERE kind = 'verdict.made'`, [])) as { v: number; data: string }[];
      expect(made!.v).toBe(2);
      expect(JSON.parse(made!.data).why).toEqual([{ reason: 'open_items', text: left }]);
      await record.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('evidence that isn\'t captured and complete', () => {
  it.each<[string, Run['evidence'][number], string]>([
    ['captured with no digest', { slot: 'screenshot', state: 'captured' }, 'no digest'],
    ['captured with a digest that isn\'t one', { slot: 'screenshot', state: 'captured', sha256: 'nope' }, 'no digest'],
    ['in a state outside the closed set', { slot: 'screenshot', state: 'weird' as 'captured' }, 'unknown state weird'],
  ])('%s never supports a PASS', (_, slot, words) => {
    const c = check('unit');
    const v = verdict(claim({ checks: [c], runs: [run(c, 'passed', { evidence: [slot] })] }));
    expect(v.outcome).toBe('INCONCLUSIVE');
    expect(v.open_items[0]!.closes_with.evidence).toContain('screenshot');
    expect(v.reasons.join(' ')).toContain(words);
  });
});

describe('the engine is pure', () => {
  it('judges a claim object changed between calls from what it holds now, not from what it held', () => {
    const c = check('unit', { runs: 1, base: { outcome: 'failed', on_assertion: true, failed_tests: ['tax'] } });
    const input = claim({ checks: [c], runs: [run(c, 'failed', { failures: [failure('tax', { cause: 'red-main' })] })] });
    expect(verdict(input).outcome).toBe('BLOCKED');
    input.requirements[0]!.on_base = 'fails';
    const again = verdict(input);
    expect(again.outcome).toBe('FAIL');
    expect(again.send_backs.map((b) => b.cause)).toEqual(['red-main']);
    expect(again.fix_tasks).toEqual([]);
  });
});

describe('a requirement ID listed twice (#3860)', () => {
  it('as unchanged behavior and then as new behavior, its check passing on the merge base is INVALID, never PASS', () => {
    const c = check('unit', { base: { outcome: 'passed', on_assertion: false, failed_tests: [] } });
    const v = verdict(claim({
      requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes' }, { req: REQ, depth: 'unit', oracle: 'code', on_base: 'fails' }],
      checks: [c], runs: [run(c, 'passed')],
    }));
    expect(v.outcome).toBe('INVALID');
  });
});

describe('a claim with no requirements', () => {
  it('covered only by its own agent\'s checks never passes', () => {
    const own = check('own', { source: 'own', covers: [] });
    const v = verdict(claim({ requirements: [], checks: [own], runs: [run(own, 'passed')] }));
    expect(v.outcome).toBe('INCONCLUSIVE');
    expect(v.asks.map((a) => a.check)).toEqual(['own']);
  });
});

describe('a waived failure', () => {
  it('ends a check\'s runs as the hub\'s count does, so a check whose only failures are waived is never left pending', () => {
    const c = check('a');
    const waived = run(c, 'failed', { failures: [failure('tax', { message: 'known' })] });
    const v = verdict(claim({ checks: [c], runs: [waived], waivers: [{ check: 'a', error: 'known', owner: 'you', approved_by: 'you', ends: { condition: 'upstream', met: false } }] }));
    expect(v.outcome).toBe('INCONCLUSIVE');
  });
});

describe('a run with one waived failure and one new one', () => {
  it('fails on the new one alone: one send-back, the new failure the smallest case, the waived test unnamed', () => {
    const c = check('unit', { runs: 1 });
    const runs = [run(c, 'failed', { failures: [failure('upstream', { message: 'ECONNRESET upstream', cause: 'change:upstream', case: 'known reset' }), failure('total', { cause: 'change:c1' })] })];
    const v = verdict(claim({ checks: [c], runs, waivers: [{ check: 'unit', error: 'ECONNRESET upstream', owner: 'you', approved_by: 'you', ends: { condition: 'upstream', met: false } }] }));
    expect(v.outcome).toBe('FAIL');
    expect(v.send_backs.map((b) => b.cause)).toEqual(['change:c1']);
    expect(v.smallest).toBe('total case');
    expect(v.reasons.join(' ')).not.toContain('upstream');
  });
});

describe('a check with a numeric contract', () => {
  it('whose passed run has no contract report never passes', () => {
    const c = check('kernel', { contract: { reference: { precision: 'fp64' }, accumulate: 'fp32', tolerances: [{ output: 'o', size: 1, atol: 1e-3, rtol: 1e-3, unit: 'value' }], twin: { accumulate: 'fp16' }, assert: 'assert_close' } });
    const v = verdict(claim({ requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes', numbers: true }], checks: [c], runs: [run(c, 'passed')] }));
    expect(v.outcome).toBe('INVALID');
  });
});

describe('recording a verdict', () => {
  it('holds a clean count past 65535 within verdict.made\'s u16 field', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-verdicts-'));
    try {
      const record = await openRecord({ path: join(dir, 'record.db'), now: () => 1 });
      const c = check('unit', { runs: 65535 });
      const runs = Array.from({ length: 65536 }, (_, i) => run(c, 'passed', { run: `run:B${i}` }));
      const v = verdict(claim({ claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9H', checks: [c], runs }));
      expect(v.outcome).toBe('PASS');
      await expect(recordVerdict(record, v, 2)).resolves.toMatchObject({ handle: expect.stringMatching(/^verdict:/) });
      // Sixty checks, each with its own environment profile, make a key longer than one field holds.
      const many = Array.from({ length: 60 }, (_, i) => check(`c${i}`, { environment: { browser: `chromium-140.0.${i}`, viewport: '1440x900', locale: 'en-US', tz: 'UTC', ua: 'x'.repeat(120) } }));
      const wide = verdict(claim({ claim: 'claim:01K74G1Z3X5V7T9R1P3N5M7K9J', checks: many, runs: many.map((k) => run(k, 'passed', { environment: k.environment })) }));
      expect(wide.outcome).toBe('PASS');
      const recorded = await recordVerdict(record, wide, 3);
      expect(recorded.handle).toMatch(/^verdict:/);
      // A stale reason past verdict.stale's field still lands, cut to fit.
      await expect(markStale(record, recorded, wide, 'x'.repeat(9000), 4)).resolves.toBe(true);
      await record.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a send-back\'s smallest case', () => {
  it('comes from its own cause: an overrun beside an inherited failure points at the overrun', () => {
    const c = check('unit', { runs: 2, deadline: '90 s', base: { outcome: 'failed', on_assertion: true, failed_tests: ['tax'] } });
    const v = verdict(claim({ checks: [c], runs: [run(c, 'failed', { failures: [failure('tax', { cause: 'red-main' })] }), run(c, 'overran')] }));
    expect(v.outcome).toBe('FAIL');
    expect(v.send_backs).toEqual([{ cause: 'unit', checks: ['unit'], smallest: 'unit overran its deadline 90 s' }]);
    expect(v.smallest).toBe('unit overran its deadline 90 s');
  });
});

describe('an open item\'s ID', () => {
  it('doesn\'t depend on the order its runs ended', () => {
    const c = check('a');
    const missing = (cause: string, ended: number) => run(c, 'missing', { ended, missing: { cause, owner: 'ops', since: 0 } });
    const one = verdict(claim({ checks: [c], runs: [missing('secret X', 1), missing('secret Y', 2)] }));
    const two = verdict(claim({ checks: [c], runs: [missing('secret X', 2), missing('secret Y', 1)] }));
    expect(two.open_items.map((i) => i.id)).toEqual(one.open_items.map((i) => i.id));
  });
  it('is one ID for one question in either case, a capital with no single code point included', () => {
    const scope = { repo: 'r', task: 't', req: REQ };
    expect(openItemId('J\u030cura passes', scope)).toBe(openItemId('\u01f0ura passes', scope));
    const text = fc.array(fc.constantFrom('J', 'j', '\u01f0', '\u030c', 'A', '\u00c5', '\u030a', '\u0130', '\u0307', ' '), { maxLength: 8 }).map((c) => c.join(''));
    fc.assert(fc.property(text, (t) => openItemId(t.toLowerCase(), scope) === openItemId(t, scope)), { numRuns: 2000 });
  });
});

describe('where a FAIL points', () => {
  it('at a failure the merge base doesn\'t share, even when an earlier run failed only on inherited tests', () => {
    const c = check('npm test', { runs: 3, base: { outcome: 'failed', on_assertion: true, failed_tests: ['tax'] } });
    const v = verdict(claim({
      checks: [c],
      runs: [run(c, 'failed', { failures: [failure('tax')] }), run(c, 'failed', { failures: [failure('tax'), failure('coupon')] }), run(c, 'failed', { failures: [failure('coupon')] })],
    }));
    expect(v.outcome).toBe('FAIL');
    expect(v.smallest).toBe('coupon case');
    expect(v.points_to?.frames).toEqual(['src/coupon.ts:1']);
  });
});

describe('a glob that a backtracking matcher takes exponential time on', () => {
  it('is matched in linear time, so no check\'s inputs can stall a verdict', () => {
    const a = check('A'), b = check('B', { source: 'own', inputs: [`${'**/'.repeat(8)}z`] });
    const started = performance.now();
    const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C })], changes: [{ from: C, paths: [`${'a/'.repeat(40)}y`] }] }));
    expect(performance.now() - started).toBeLessThan(100);
    expect(sel.rerun).toEqual(['A', 'B']);
  });
});

describe('approving the agent\'s own check', () => {
  const own = check('own', { source: 'own' });
  it.each<[string, Run[], Partial<ClaimCheck>]>([
    ['failed', [run(own, 'failed', { failures: [failure('t')] })], {}],
    ['ran nothing', [run(own, 'passed', { tests_run: 0 })], {}],
    ['still running', [], { state: 'running' }],
  ])('isn\'t asked while it %s', (_, runs, over) => {
    const v = verdict(claim({ checks: [{ ...own, ...over }], runs }));
    expect(v.asks).toEqual([]);
    expect(v.open_items.every((i) => !i.needs_you)).toBe(true);
  });
});

describe('never the same question twice', () => {
  it('one missing secret two checks need is one unblock ask, and both checks\' items need you', () => {
    const unit = check('unit'), journey = check('journey', { depth: 'journey' });
    const missing = (c: ClaimCheck) => run(c, 'missing', { missing: { cause: 'secret STRIPE_KEY not set', owner: 'you', since: 0 } });
    const v = verdict(claim({ checks: [unit, journey], runs: [missing(unit), missing(journey)] }));
    expect(v.outcome).toBe('BLOCKED');
    expect(v.asks).toHaveLength(1);
    expect(v.asks[0]!.question).toContain('STRIPE_KEY');
    expect(v.open_items.map((i) => i.needs_you)).toEqual([true, true]);
  });
  it('one passing own check covering two requirements is one approve ask, and both requirements\' items need you', () => {
    const own = check('own', { source: 'own', covers: ['req:DEF#R1', 'req:DEF#R2'] });
    const reqs = ['req:DEF#R1', 'req:DEF#R2'].map((req) => ({ req, depth: 'unit' as const, oracle: 'code' as const, on_base: 'passes' as const }));
    const v = verdict(claim({ requirements: reqs, checks: [own], runs: [run(own, 'passed')] }));
    expect(v.asks).toHaveLength(1);
    expect(v.asks[0]!.question).toContain('req:DEF#R2');
    expect(v.open_items.filter((i) => i.check === null).map((i) => i.needs_you)).toEqual([true, true]);
  });
});

describe('a flaky or stopped check\'s open item', () => {
  it.each<[string, Partial<ClaimCheck>, (c: ClaimCheck) => Run[]]>([
    ['flaky', { accept: '10%' }, (c) => [run(c, 'failed', { failures: [failure('t')] }), run(c, 'passed')]],
    ['stopped', { runs: 3 }, (c) => [run(c, 'passed'), run(c, 'stopped')]],
  ])('%s: names no clean runs still needed, since no more start on this commit', (_, over, runs) => {
    const c = check('unit', over);
    const v = verdict(claim({ checks: [c], runs: runs(c) }));
    const item = v.open_items.find((i) => i.check === 'unit')!;
    expect(item.closes_with.runs_needed).toBe(0);
    expect(item.text).not.toMatch(/clean runs/);
    expect(item.closes_with.evidence).not.toMatch(/clean runs/);
  });
});

describe('an own-only requirement\'s open item', () => {
  it('keeps one ID as its own checks\' runs land', () => {
    const a = check('A', { source: 'own' }), b = check('B', { source: 'own' });
    const id = (runs: Run[]) => verdict(claim({ checks: [a, b], runs })).open_items.find((i) => i.check === null)?.id;
    expect(id([run(b, 'passed')])).toBe(id([]));
  });
});

describe('a check with many missing causes', () => {
  it('judges twenty thousand of them in well under a second', () => {
    const c = check('unit');
    const runs = Array.from({ length: 20_000 }, (_, i) => run(c, 'missing', { missing: { cause: `secret K${i}`, owner: 'ops', since: 0 } }));
    const started = performance.now();
    expect(verdict(claim({ checks: [c], runs })).outcome).toBe('BLOCKED');
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('a timing report that cannot count', () => {
  it.each([{ reasons: ['other machine'] }, { reasons: [] }])(
    'names each rejected run without changing the open item for the same reading ($reasons)', ({ reasons }) => {
      const c = check('speed');
      const clean = run(c, 'passed');
      const reading = () => run(c, 'uncounted', { timing: { outcome: 'reading', reasons, warm: false } });
      const first = reading(), second = reading();
      const one = verdict(claim({ checks: [c], runs: [clean, first] }));
      const both = verdict(claim({ checks: [c], runs: [clean, first, second] }));
      for (const r of [first, second]) expect(both.reasons.join(' ')).toContain(r.run);
      expect(both.open_items[0]!.id).toBe(one.open_items[0]!.id);
    },
  );
  it.each([['INVALID', 'INVALID'], ['reading', 'INCONCLUSIVE']] as const)(
    'keeps a %s report visible beside a clean run even when it gives no reasons', (outcome, expected) => {
      const c = check('speed');
      const rejected = run(c, 'uncounted', { timing: { outcome, reasons: [], warm: false } });
      const v = verdict(claim({ checks: [c], runs: [run(c, 'passed'), rejected] }));
      expect(v.outcome).toBe(expected);
      expect(v.reasons.join(' ')).toContain(rejected.run);
    },
  );
  it('never counts or carries a reported reading even if the runner marked it passed', () => {
    const c = check('speed');
    const reading = run(c, 'passed', { timing: { outcome: 'reading', reasons: ['other machine'], warm: false } });
    const input = claim({ checks: [c], runs: [reading] });
    expect(verdict(input).checks[0]).toMatchObject({ outcome: 'INCONCLUSIVE', clean: 0, counted: [] });
    expect(selectReruns({ ...input, commit: C, changes: [{ from: D, paths: [] }] })).toEqual({ rerun: ['speed'], kept: {} });
  });
});

describe('a claim with no checks', () => {
  it('is INVALID with an open item, and its reason names each requirement', () => {
    const v = verdict(claim({ requirements: [{ req: 'req:DEF#R9', depth: 'unit', oracle: 'person', on_base: 'passes', ask: 'ask:A', answer: 'PASS' }] }));
    expect(v.outcome).toBe('INVALID');
    expect(v.open_items).toHaveLength(1);
    expect(v.reasons.join(' ')).toContain('req:DEF#R9');
  });
});

describe('a glob in syntax the matcher doesn\'t know', () => {
  it.each(['src/**/*.{ts,tsx}', './src/**', 'src/[ab].ts', 'src/?.ts'])('%s matches every path, so its check runs again rather than keep a stale PASS', (glob) => {
    const a = check('A', { inputs: [glob] }), b = check('B', { inputs: ['src/**'] });
    const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C }), run(b, 'passed', { commit: C }), run(b, 'passed')], changes: [{ from: C, paths: ['src/a.ts'] }] }));
    expect(sel.rerun).toEqual(['A']);
  });
});

describe('a glob the matcher can\'t read covers nothing for the other checks', () => {
  it('so a change no readable glob covers still reruns every check', () => {
    const a = check('A', { inputs: ['src/{a,b}.ts'] }), b = check('B', { inputs: ['docs/**'] });
    const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C }), run(b, 'passed', { commit: C })], changes: [{ from: C, paths: ['scripts/build.sh'] }] }));
    expect(sel.rerun).toEqual(['A', 'B']);
  });
});

describe('carrying from an earlier commit', () => {
  it('reads every Change named for that commit, so a later empty one hides no changed path', () => {
    const a = check('A', { inputs: ['src/**'] });
    const sel = selectReruns(claim({ checks: [a], runs: [run(a, 'passed', { commit: C })], changes: [{ from: C, paths: ['src/a.ts'] }, { from: C, paths: [] }] }));
    expect(sel.rerun).toEqual(['A']);
  });
  it('`src/**` doesn\'t cover the bare path `src`, so a change to it reruns every check', () => {
    const a = check('A', { inputs: ['src/**'] }), b = check('B', { inputs: ['docs/**'] });
    const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C }), run(b, 'passed', { commit: C })], changes: [{ from: C, paths: ['src'] }] }));
    expect(sel.rerun).toEqual(['A', 'B']);
  });
});

describe('a send-back for a failure with no shrunk case', () => {
  it('names the failing test as the verdict does', () => {
    const c = check('unit', { runs: 1 });
    const v = verdict(claim({ checks: [c], runs: [run(c, 'failed', { failures: [failure('t2', { case: null, message: 'm' })] })] }));
    expect(v.smallest).toBe('t2: m');
    expect(v.send_backs.map((b) => b.smallest)).toEqual(['t2: m']);
  });
});

describe('an inherited failure on a check another rule decides', () => {
  it('still gets its fix task', () => {
    const c = check('unit', { runs: 2, base: { outcome: 'failed', on_assertion: true, failed_tests: ['tax'] } });
    const v = verdict(claim({ checks: [c], runs: [run(c, 'failed', { failures: [failure('tax', { cause: 'red-main' })] }), run(c, 'ran_nothing')] }));
    expect(v.outcome).toBe('INVALID');
    expect(v.fix_tasks).toEqual([{ cause: 'red-main', checks: ['unit'], tests: ['tax'] }]);
  });
});

describe('selecting reruns on a wide change', () => {
  it('ten checks and a thousand changed paths take well under a verdict budget', () => {
    const checks = Array.from({ length: 10 }, (_, i) => check(`c${i}`, { inputs: [`pkg${i}/**`, `pkg${i}/**/*.ts`] }));
    const paths = Array.from({ length: 1000 }, (_, i) => `pkg9/deep/folder/file${i}.ts`);
    const started = performance.now();
    const sel = selectReruns(claim({ checks, runs: checks.map((c) => run(c, 'passed', { commit: C })), changes: [{ from: C, paths }] }));
    expect(performance.now() - started).toBeLessThan(200);
    expect(sel.rerun).toEqual(['c9']);
  });
});

describe('runs carried from many earlier commits', () => {
  it('four thousand, each on its own commit, are selected in well under a verdict budget', () => {
    const a = check('a', { inputs: ['src/**'] }), b = check('b', { inputs: ['docs/**'] });
    const runs = Array.from({ length: 4000 }, (_, i) => run(a, 'passed', { commit: `${i}`.padStart(40, 'e') }));
    const changes = runs.map((r) => ({ from: r.commit, paths: ['docs/x.md'] }));
    const started = performance.now();
    const sel = selectReruns(claim({ checks: [a, b], runs, changes }));
    expect(performance.now() - started).toBeLessThan(100);
    expect(sel.rerun).toEqual(['b']);
  });
});

describe('a red main with a large suite', () => {
  it('three runs each failing the three thousand tests the base fails are judged in well under a second', () => {
    const tests = Array.from({ length: 3000 }, (_, i) => `t${i}`);
    const c = check('unit', { runs: 3, base: { outcome: 'failed', on_assertion: true, failed_tests: tests } });
    const runs = [0, 1, 2].map(() => run(c, 'failed', { failures: tests.map((t) => failure(t, { cause: 'red-main' })) }));
    const started = performance.now();
    const v = verdict(claim({ checks: [c], runs }));
    expect(performance.now() - started).toBeLessThan(150);
    expect(v.outcome).toBe('BLOCKED');
    expect(v.fix_tasks.map((t) => t.tests.length)).toEqual([3000]);
  });
});

describe('a glob literal outside the BMP', () => {
  it('matches its path, so only its own check runs again', () => {
    const a = check('a', { inputs: ['docs/😀.md'] }), b = check('b', { inputs: ['src/**'] });
    const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C }), run(b, 'passed', { commit: C })], changes: [{ from: C, paths: ['docs/😀.md'] }] }));
    expect(sel.rerun).toEqual(['a']);
  });
});

describe('conductRun', () => {
  it('fails conformance when the value a runner returns can\'t be read', async () => {
    const bad = { get outcome(): never { throw new Error('getter'); }, toJSON(): never { throw new Error('x'); }, [Symbol.toPrimitive](): never { throw new Error('x'); } };
    await expect(conductRun(async () => bad)).resolves.toMatchObject({ outcome: null, conforms: false });
  });
  it('leaves a run stopped when a runner throws a value that can\'t be printed', async () => {
    const odd = Object.create(null) as object;
    await expect(conductRun(async () => { throw odd; })).resolves.toMatchObject({ outcome: 'stopped', conforms: true });
    const error = new Error('x');
    Object.defineProperty(error, 'message', { get(): never { throw new Error('getter'); } });
    await expect(conductRun(async () => { throw error; })).resolves.toMatchObject({ outcome: 'stopped', conforms: true });
  });
});

describe('a waiver\'s error', () => {
  it('matches a failure that differs only by a space before its trailing full stop', () => {
    const c = check('a', { runs: 2 });
    const v = verdict(claim({ checks: [c], runs: [run(c, 'passed'), run(c, 'failed', { failures: [failure('t', { message: 'Expected 1 to be 2 .' })] }), run(c, 'passed')],
      waivers: [{ check: 'a', error: 'expected 1 to be 2', owner: 'you', approved_by: 'you', ends: { condition: 'upstream', met: false } }] }));
    expect(v.outcome).toBe('PASS');
  });
});

describe('who may approve a waiver, and what it names', () => {
  const c = check('unit');
  const timedOut = (test: string): Run => run(c, 'failed', { failures: [failure(test, { message: 'timeout' })] });
  const waiver = (over: object = {}) => ({ check: 'unit', error: 'timeout', owner: 'you', approved_by: 'you', ends: { condition: 'upstream', met: false }, ...over });
  it.each(['codex', 'ext:helper', 'session:B', 'claude-code'])('a waiver %s approved for a claude-code claim accepts nothing', (approver) => {
    const v = verdict(claim({ agent: 'claude-code', checks: [c], runs: [timedOut('test_A')], waivers: [waiver({ approved_by: approver })] }));
    expect(v.outcome).toBe('FAIL');
  });
  it('a waiver you approved for test_A accepts its timeout', () => {
    const v = verdict(claim({ agent: 'claude-code', checks: [c], runs: [timedOut('test_A')], waivers: [waiver({ test: 'test_A' })] }));
    expect(v.outcome).not.toBe('FAIL');
  });
  it('a waiver for test_A\'s timeout leaves the same timeout in test_B failing', () => {
    const v = verdict(claim({ agent: 'claude-code', checks: [c], runs: [timedOut('test_B')], waivers: [waiver({ test: 'test_A' })] }));
    expect(v.outcome).toBe('FAIL');
  });
});

describe('a check whose runs recorded no reads', () => {
  it.each(['package-lock.json', 'Cargo.lock', 'packages/app/package.json', 'tsconfig.json', '.deepbuild/checks.json'])('runs again when %s changes, though another check declares it', (path) => {
    const a = check('A', { inputs: ['src/**'] }), b = check('B', { inputs: [path, 'src/**'] });
    const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C, reads: [] }), run(b, 'passed', { commit: C })], changes: [{ from: C, paths: [path] }] }));
    expect(sel.rerun).toEqual(['A', 'B']);
  });
  it('keeps its PASS from an earlier commit when only another check\'s own file changed', () => {
    const a = check('A', { inputs: ['src/**'] }), b = check('B', { inputs: ['docs/**'] });
    const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C, reads: [] }), run(b, 'passed', { commit: C })], changes: [{ from: C, paths: ['docs/guide.md'] }] }));
    expect(sel.rerun).toEqual(['B']);
  });
});

describe('wording a person reads', () => {
  const fixReq = { req: REQ, depth: 'unit' as const, oracle: 'code' as const, on_base: 'fails' as const };
  it('a fix check with no base result never passes, and names what closes it, not its reason', () => {
    const c = check('fix');
    const v = verdict(claim({ requirements: [fixReq], checks: [c], runs: [run(c, 'passed')] }));
    expect(v.outcome).toBe('INVALID');
    const item = v.open_items.find((i) => i.check === 'fix');
    expect(item?.closes_with.evidence).toBe('a run of it on the merge base that fails on an assertion it names');
  });
  it('a fix check whose runs are still to come is pending, not INVALID for the base run it has yet to get (#31)', () => {
    const c = check('fix', { state: 'running' });
    const v = verdict(claim({ requirements: [fixReq], checks: [c], runs: [run(c, 'passed')] }));
    expect(v.outcome).toBe('pending');
    expect(v.reasons.join('\n')).not.toMatch(/merge base/);
  });
  it('a requirement no check covers at its depth reads as a sentence', () => {
    const c = check('unit');
    const deep = verdict(claim({ requirements: [{ req: REQ, depth: 'journey', oracle: 'code', on_base: 'passes' }], checks: [c], runs: [run(c, 'passed')] }));
    expect(deep.reasons).toContain(`${REQ} is covered by no check at depth journey: it needs a check at depth journey`);
    const numbers = verdict(claim({ requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes', numbers: true }], checks: [c], runs: [run(c, 'passed')] }));
    expect(numbers.reasons).toContain(`${REQ} is covered by no check with a numeric contract at depth unit: it needs a check with a numeric contract at depth unit`);
    expect(numbers.open_items[0]?.closes_with.evidence).toBe('a check with a numeric contract at depth unit');
  });
  it('a check whose every failure is waived is unwatched, and its item does not ask for clean runs', () => {
    const c = check('unit');
    const v = verdict(claim({
      checks: [c], runs: [run(c, 'failed', { failures: [failure('t1')] })],
      waivers: [{ check: 'unit', error: 't1 broke', owner: 'you', approved_by: 'you', ends: { date: 10 } }],
    }));
    expect(v.checks[0]?.outcome).toBe('INCONCLUSIVE');
    const item = v.open_items.find((i) => i.check === 'unit');
    expect(item?.text).not.toContain('clean runs');
    expect(item?.text).toContain('waived');
    expect(item?.closes_with.evidence).toContain('waiver');
  });
});

describe('the perf lane\'s verdict task', () => {
  // AC22's merge-base comparison runs in the perf lane, which measures the task benchmarks/budgets.json
  // declares; this keeps the manifest's command and the benchmark it names from drifting apart. The benchmark
  // runs the built dist, as the lane does, so after editing src rebuild before reading a failure here.
  it('verdict-1000-runs, as budgets.json declares it, runs and exits 0', () => {
    const root = join(import.meta.dirname, '..', '..', '..');
    const budgets = JSON.parse(budgetsText(join(root, 'benchmarks', 'budgets.json'))) as { tasks: { id: string; command: string[] }[] };
    const task = budgets.tasks.find(({ id }) => id === 'verdict-1000-runs');
    expect(task, 'budgets.json declares verdict-1000-runs').toBeDefined();
    const [command, ...args] = task!.command;
    const result = spawnSync(command === 'node' ? process.execPath : command!, args, { cwd: root, encoding: 'utf8' });
    expect(result.status, `${task!.command.join(' ')} wrote: ${result.stdout}${result.stderr}`).toBe(0);
  });
});

describe('`**/` matches zero folders', () => {
  it('a change to src/a.ts is an input of src/**/*.ts, so that check runs again', () => {
    const a = check('A', { inputs: ['src/**/*.ts'] }), b = check('B', { inputs: ['src/*.ts'] });
    const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C }), run(b, 'passed', { commit: C })], changes: [{ from: C, paths: ['src/a.ts'] }] }));
    expect(sel.rerun.sort()).toEqual(['A', 'B']);
  });
  // `**` is special only as a whole segment, and skips whole segments, as the acceptance reference reads it.
  it('`**` glued to text, or a `**/` over an empty segment, is no input of a path', () => {
    for (const [glob, path] of [['a**b', 'a/b'], ['a**', 'a/b'], ['**a', 'x/a'], ['a/***/b', 'a/x/y/b'], ['**/x', '/x'], ['a/**/b', 'a//b']]) {
      const a = check('A', { inputs: [glob!] }), b = check('B', { inputs: ['**'] });
      const sel = selectReruns(claim({ checks: [a, b], runs: [run(a, 'passed', { commit: C }), run(b, 'passed', { commit: C })], changes: [{ from: C, paths: [path!] }] }));
      expect(sel.rerun, `${glob} against ${path}`).toEqual(['B']);
    }
  });
});

// ---- #30: command runs' attempts, stand-ins and the flaky row's named tests.

describe('a test that failed and passed on its attempts within one run (#30)', () => {
  it('makes its check INCONCLUSIVE, naming the test, though the run passed', () => {
    const c = check('retry');
    const r = run(c, 'passed', { attempts: [{ test: 'settles the order', outcome: 'failed' }, { test: 'settles the order', outcome: 'passed' }, { test: 'adds up', outcome: 'passed' }] });
    const v = verdict(claim({ checks: [c], runs: [r] }));
    expect(v.outcome).toBe('INCONCLUSIVE');
    expect(v.reasons.join('\n')).toMatch(/settles the order failed and passed on its attempts within run:R/);
    expect(v.reasons.join('\n')).not.toMatch(/adds up/);
    const item = v.open_items.find((i) => i.check === 'retry')!;
    expect(item.text, 'the item names the test, never the run').toMatch(/settles the order failed and passed on its attempts within one run/);
    expect(item.text).not.toMatch(/run:R/);
  });
  it('a run whose attempts list one outcome per test changes nothing', () => {
    const c = check('retry');
    const v = verdict(claim({ checks: [c], runs: [run(c, 'passed', { attempts: [{ test: 'settles the order', outcome: 'passed' }] })] }));
    expect(v.outcome).toBe('PASS');
  });
});

describe('a stand-in against a requirement about what real users get (#30)', () => {
  const real = { req: REQ, depth: 'unit' as const, oracle: 'code' as const, on_base: 'passes' as const, real_users: true };
  it('leaves the requirement INCONCLUSIVE, naming the table and the file that seeded it', () => {
    const c = check('policies');
    const v = verdict(claim({ requirements: [real], checks: [c], runs: [run(c, 'passed', { stand_ins: [{ table: 'policies', by: 'scripts/seed.ts' }] })] }));
    expect(v.outcome).toBe('INCONCLUSIVE');
    expect(v.requirements[0]!.outcome).toBe('INCONCLUSIVE');
    expect(v.checks[0]!.outcome, 'the check itself passed; the requirement is what the stand-in can\'t meet').toBe('PASS');
    expect(v.reasons.join('\n')).toMatch(/req:DEF#R1 is about what real users get, and policies's run seeded `policies` from `scripts\/seed\.ts` as a stand-in/);
    expect(v.open_items.find((i) => i.scope.req === REQ)?.text).toMatch(/stand-in/);
  });
  it('two stand-ins are both named, in one order whatever the runs\' order, so the item is one item', () => {
    const c = check('policies');
    const seeded = [{ table: 'users', by: 'test/db.ts' }, { table: 'policies', by: 'scripts/seed.ts' }];
    const a = verdict(claim({ requirements: [real], checks: [c], runs: [run(c, 'passed', { stand_ins: seeded })] }));
    const b = verdict(claim({ requirements: [real], checks: [c], runs: [run(c, 'passed', { stand_ins: [...seeded].reverse() })] }));
    expect(a.reasons.join('\n')).toMatch(/`policies` from `scripts\/seed\.ts` as a stand-in, policies's run seeded `users` from `test\/db\.ts` as a stand-in/);
    expect(b.open_items.find((i) => i.scope.req === REQ)?.id).toBe(a.open_items.find((i) => i.scope.req === REQ)?.id);
  });
  it('the same run passes a requirement that isn\'t about real users, and a run with no stand-in passes the one that is', () => {
    const c = check('policies');
    const seeded = run(c, 'passed', { stand_ins: [{ table: 'policies', by: 'scripts/seed.ts' }] });
    expect(verdict(claim({ checks: [c], runs: [seeded] })).outcome).toBe('PASS');
    expect(verdict(claim({ requirements: [real], checks: [c], runs: [run(c, 'passed')] })).outcome).toBe('PASS');
  });
});

describe('the flaky row names the tests that failed (#30)', () => {
  it('a check that passed and failed on one commit names its failing tests in the reason, and the item\'s words stay the same', () => {
    const c = check('trial');
    const v = verdict(claim({ checks: [c], runs: [run(c, 'passed'), run(c, 'failed', { failures: [failure('the trial is still open')] })] }));
    expect(v.outcome).toBe('INCONCLUSIVE');
    expect(v.reasons.join('\n')).toMatch(/passed and failed on real runs of one commit; failing runs run:R\d+ \(failing tests: the trial is still open\)/);
    expect(v.open_items.find((i) => i.check === 'trial')?.text).toBe('trial INCONCLUSIVE: passed and failed on real runs of one commit');
  });
});

describe('a score check', () => {
  const scored = (scores: (number | null)[], better: 'lower' | 'higher', bound: number | null) => {
    const c = check('score');
    return verdict(claim({ requirements: [{ req: REQ, depth: 'unit', oracle: 'code', on_base: 'passes', score: { unit: 'ms', better, honest_bound: bound } }], checks: [c], runs: scores.map((score) => run(c, 'passed', { score })) }));
  };
  it('reads INVALID past its honest bound, naming the requirement, the reading and the bound', () => {
    const v = scored([2], 'lower', 5);
    expect(v.outcome).toBe('INVALID');
    expect(v.reasons).toContain(`${REQ}'s score 2 ms is past its honest bound of 5 ms`);
    expect(scored([9], 'higher', 5).outcome).toBe('INVALID');
  });
  it('passes on the bound and inside it, and with no bound at all', () => {
    expect(scored([5], 'lower', 5).outcome).toBe('PASS');
    expect(scored([7], 'lower', 5).outcome).toBe('PASS');
    expect(scored([3], 'higher', 5).outcome).toBe('PASS');
    expect(scored([1], 'lower', null).outcome).toBe('PASS');
  });
  it('reads INVALID when a counted run reported no score', () => {
    const v = scored([7, null], 'lower', 5);
    expect(v.outcome).toBe('INVALID');
    expect(v.reasons.join(' ')).toContain(`${REQ}'s score check reported no score`);
  });
});
