import { describe, expect, it } from 'vitest';
import { verdict, type ClaimCheck, type Waiver } from '../../../packages/verdicts/src/index.ts';
import { claim, check, COMMIT, DAY, failure, run, T0 } from '../28/helpers.ts';

const NOW = T0 + 10 * DAY;
const ACCEPTED = 'expected 1800 to be 1801';
const unit: ClaimCheck = check('unit', { state: 'ended' });

const failingWith = (message: string) =>
  [1, 2, 3].map(() => run(unit, COMMIT, 'failed', { failures: [failure('cart.test.ts › rounds tax', { message })] }));

const waiver = (ends: Waiver['ends'], error = ACCEPTED): Waiver =>
  ({ check: 'unit', error, owner: 'you', approved_by: 'you', ends });

const judge = (message: string, w: Waiver) => {
  const runs = failingWith(message);
  const v = verdict(claim({ checks: [unit], runs, waivers: [w], now: NOW }));
  return { v, runs, unitResult: v.checks.find((c) => c.check === 'unit') };
};

describe('#28.faddc9db a different error than the accepted one still fails', () => {
  const live = waiver({ date: NOW + 30 * DAY });

  it('the accepted error, word for word, is not a FAIL while its waiver lasts', () => {
    const { v, unitResult } = judge(ACCEPTED, live);
    expect(unitResult?.outcome).toBe('INCONCLUSIVE');
    expect(v.outcome).not.toBe('FAIL');
    expect(v.send_backs).toEqual([]);
  });

  it('a wholly different error on every real run fails', () => {
    const { v, unitResult } = judge('TypeError: cannot read properties of undefined (reading total)', live);
    expect(unitResult?.outcome).toBe('FAIL');
    expect(v.outcome).toBe('FAIL');
  });

  it('an error that starts with the accepted text but goes on is a different error and fails', () => {
    const { v, unitResult } = judge(`${ACCEPTED} after the coupon is applied`, live);
    expect(unitResult?.outcome).toBe('FAIL');
    expect(v.outcome).toBe('FAIL');
    expect(v.send_backs.length).toBe(1);
  });

  it('a near miss in one digit is a different error and fails', () => {
    const { v } = judge('expected 1800 to be 1802', live);
    expect(v.outcome).toBe('FAIL');
  });
});

describe('#28.390eb245 a known failure past its expiry date fails again', () => {
  it('before its end date the waived failure is not a FAIL, and every waived run stays counted', () => {
    const { v, runs, unitResult } = judge(ACCEPTED, waiver({ date: NOW + DAY }));
    expect(v.outcome).not.toBe('FAIL');
    expect(unitResult?.outcome).not.toBe('FAIL');
    expect([...(unitResult?.counted ?? [])].sort()).toEqual(runs.map((r) => r.run).sort());
  });

  it('past its end date the same error fails again', () => {
    const { v, unitResult } = judge(ACCEPTED, waiver({ date: NOW - DAY }));
    expect(unitResult?.outcome).toBe('FAIL');
    expect(v.outcome).toBe('FAIL');
    expect(v.send_backs.length).toBe(1);
  });

  it('a waiver that ended one millisecond ago no longer holds', () => {
    const { v } = judge(ACCEPTED, waiver({ date: NOW - 1 }));
    expect(v.outcome).toBe('FAIL');
  });

  it('a waiver that ends on a condition holds until the condition is met, then the failure fails again', () => {
    const open = judge(ACCEPTED, waiver({ condition: 'upstream fix for rounding lands', met: false }));
    expect(open.v.outcome).not.toBe('FAIL');
    const ended = judge(ACCEPTED, waiver({ condition: 'upstream fix for rounding lands', met: true }));
    expect(ended.unitResult?.outcome).toBe('FAIL');
    expect(ended.v.outcome).toBe('FAIL');
  });
});
