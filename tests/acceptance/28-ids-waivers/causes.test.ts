import { describe, expect, it } from 'vitest';
import { verdict, type BaseResult, type ClaimCheck, type Failure } from '../../../packages/verdicts/src/index.ts';
import { claim, check, COMMIT, failure, requirement, reqId, run } from '../28/helpers.ts';

const TAX = 'cart.test.ts › rounds tax';
const COUPON = 'checkout.test.ts › applies coupon';
const DATES = 'legacy.test.ts › parses dates';

const redBase = (...failed_tests: string[]): BaseResult => ({ outcome: 'failed', on_assertion: true, failed_tests });
const ended = (id: string, over: Partial<ClaimCheck> = {}): ClaimCheck => check(id, { state: 'ended', ...over });
const everyRun = (c: ClaimCheck, failures: () => Failure[]) =>
  [1, 2, 3].map(() => run(c, COMMIT, 'failed', { failures: failures() }));
const resultOf = (v: ReturnType<typeof verdict>, id: string) => v.checks.find((c) => c.check === id);

describe('#28.edc29d93 three failures with one cause make one send-back', () => {
  it('three checks failing on every real run, all traced to one change, make one send-back naming all three', () => {
    const checks = ['unit', 'integration', 'lint'].map((id) => ended(id));
    const runs = checks.flatMap((c) => everyRun(c, () => [failure(`${c.check}.test.ts › totals`, { cause: 'change:c1', case: `${c.check} with total 18.00` })]));
    const v = verdict(claim({ checks, runs }));
    expect(v.outcome).toBe('FAIL');
    expect(v.send_backs.length).toBe(1);
    expect(v.send_backs[0]?.cause).toBe('change:c1');
    expect([...(v.send_backs[0]?.checks ?? [])].sort()).toEqual(['integration', 'lint', 'unit']);
    expect(['unit with total 18.00', 'integration with total 18.00', 'lint with total 18.00']).toContain(v.send_backs[0]?.smallest);
  });

  it('three failing tests of one check with one cause make one send-back', () => {
    const unit = ended('unit');
    const runs = everyRun(unit, () => ['a', 'b', 'c'].map((t) => failure(`total.test.ts › ${t}`, { cause: 'change:c1' })));
    const v = verdict(claim({ checks: [unit], runs }));
    expect(v.outcome).toBe('FAIL');
    expect(v.send_backs.map((b) => b.cause)).toEqual(['change:c1']);
  });

  it('a fourth failure with another cause makes a second send-back, not a fourth', () => {
    const checks = ['unit', 'integration', 'lint', 'journey'].map((id) => ended(id));
    const runs = checks.flatMap((c) => everyRun(c, () => [failure(`${c.check}.test.ts › totals`, { cause: c.check === 'journey' ? 'change:c2' : 'change:c1' })]));
    const v = verdict(claim({ checks, runs }));
    expect(v.send_backs.map((b) => b.cause).sort()).toEqual(['change:c1', 'change:c2']);
  });
});

describe('#28.798e9bff a fix check proven to fail on the base that still fails is FAIL, never BLOCKED as inherited', () => {
  const fixReq = requirement(1, { on_base: 'fails' });
  const keepReq = requirement(2);
  const repro = ended('repro', { covers: [reqId(1)], base: redBase(TAX) });
  const reproRuns = () => everyRun(repro, () => [failure(TAX, { cause: 'change:c1', case: 'rounds tax with total 18.005' })]);

  it('fails on every real run of the claim\'s commit: FAIL with its smallest failing case', () => {
    const v = verdict(claim({ requirements: [fixReq], checks: [repro], runs: reproRuns() }));
    expect(v.outcome).toBe('FAIL');
    expect(resultOf(v, 'repro')?.outcome).toBe('FAIL');
    expect(resultOf(v, 'repro')?.inherited).toBe(false);
    expect(v.smallest).toBe('rounds tax with total 18.005');
    expect(v.fix_tasks).toEqual([]);
  });

  it('with npm test also red on the base for another cause, still FAIL, and that failure is one inherited fix task, not in the send-back', () => {
    const npm = ended('npm test', { covers: [reqId(2)], base: redBase(DATES) });
    const npmRuns = everyRun(npm, () => [failure(DATES, { cause: 'change:main1', case: 'parses 2026-02-30' })]);
    const v = verdict(claim({ requirements: [fixReq, keepReq], checks: [repro, npm], runs: [...reproRuns(), ...npmRuns] }));
    expect(v.outcome).toBe('FAIL');
    expect(resultOf(v, 'repro')?.outcome).toBe('FAIL');
    expect(v.smallest).toBe('rounds tax with total 18.005');
    expect(v.fix_tasks.length).toBe(1);
    expect(v.fix_tasks[0]?.cause).toBe('change:main1');
    expect(v.fix_tasks[0]?.checks).toEqual(['npm test']);
    expect(v.send_backs.map((b) => b.cause)).toEqual(['change:c1']);
    expect(v.send_backs.flatMap((b) => b.checks)).not.toContain('npm test');
  });
});

describe('#28.6774a7c4 on a red main a claim whose only failures are inherited is BLOCKED with one fix task per cause', () => {
  it('two checks failing only on tests the base fails, from two causes: BLOCKED, two fix tasks, no send-back', () => {
    const npm = ended('npm test', { base: redBase(TAX, DATES) });
    const e2e = ended('e2e', { base: redBase('checkout.e2e.ts › pays') });
    const runs = [
      ...everyRun(npm, () => [failure(TAX, { cause: 'change:main1' }), failure(DATES, { cause: 'change:main2' })]),
      ...everyRun(e2e, () => [failure('checkout.e2e.ts › pays', { cause: 'change:main1' })]),
    ];
    const v = verdict(claim({ checks: [npm, e2e], runs }));
    expect(v.outcome).toBe('BLOCKED');
    expect(resultOf(v, 'npm test')?.inherited).toBe(true);
    expect(resultOf(v, 'e2e')?.inherited).toBe(true);
    expect(v.fix_tasks.map((t) => t.cause).sort()).toEqual(['change:main1', 'change:main2']);
    expect(v.send_backs).toEqual([]);
    const main1 = v.fix_tasks.find((t) => t.cause === 'change:main1');
    expect([...(main1?.checks ?? [])].sort()).toEqual(['e2e', 'npm test']);
    expect([...(main1?.tests ?? [])].sort()).toEqual([TAX, 'checkout.e2e.ts › pays']);
  });
});

describe('#28.dc28526f inheritance is judged per test: a test that fails only on the claim\'s commit makes it FAIL', () => {
  const npm = ended('npm test', { base: redBase(TAX) });

  it('failing the tax test and the coupon test, which passes on the base, is FAIL naming the coupon test', () => {
    const runs = everyRun(npm, () => [failure(TAX, { cause: 'change:main1' }), failure(COUPON, { cause: 'change:c1', case: 'coupon SAVE10 on 18.00' })]);
    const v = verdict(claim({ checks: [npm], runs }));
    expect(v.outcome).toBe('FAIL');
    expect(resultOf(v, 'npm test')?.outcome).toBe('FAIL');
    expect(resultOf(v, 'npm test')?.inherited).toBe(false);
    expect(v.reasons.join('\n')).toContain(COUPON);
    expect(v.send_backs.map((b) => b.cause)).toEqual(['change:c1']);
  });

  it('failing only the tax test is BLOCKED as inherited', () => {
    const runs = everyRun(npm, () => [failure(TAX, { cause: 'change:main1' })]);
    const v = verdict(claim({ checks: [npm], runs }));
    expect(v.outcome).toBe('BLOCKED');
    expect(resultOf(v, 'npm test')?.inherited).toBe(true);
    expect(v.send_backs).toEqual([]);
  });
});
