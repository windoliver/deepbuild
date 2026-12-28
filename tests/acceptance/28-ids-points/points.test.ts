import { describe, expect, it } from 'vitest';
import { verdict } from '../../../packages/verdicts/src/index.ts';
import type { JourneyStep } from '../../../packages/verdicts/src/index.ts';
import { COMMIT, T0, check, claim, commitOf, failure, reqId, requirement, run } from '../28/helpers.ts';

const steps = (pairs: readonly (readonly [string, string])[]): JourneyStep[] => pairs.map(([id, digest]) => ({ id, digest }));

describe('#28.7ee1bbb6 a FAIL names the file and line of each stack frame and the first journey step that differs from the last PASS', () => {
  it('names every stack frame of the failure by file and line', () => {
    const unit = check('unit', { state: 'ended' });
    const frames = [
      { file: 'src/total.ts', line: 42 },
      { file: 'src/cart.ts', line: 17 },
      { file: 'tests/total.test.ts', line: 9 },
    ];
    const failed = run(unit, COMMIT, 'failed', {
      failures: [failure('total.test.ts › adds tax', { frames, covers: ['src/total.ts'] })],
    });
    const v = verdict(claim({ checks: [unit], runs: [failed] }));
    expect(v.outcome).toBe('FAIL');
    expect(v.points_to).not.toBeNull();
    expect([...v.points_to!.frames].sort()).toEqual(['src/cart.ts:17', 'src/total.ts:42', 'tests/total.test.ts:9']);
  });

  it('names the first step that differs from the newest PASS, not an older one', () => {
    const parent = commitOf('P');
    const journey = check('journey:checkout', { depth: 'journey', proof: 'journey', inputs: ['src/**'], state: 'ended' });
    const older = run(journey, parent, 'passed', {
      ended: T0 - 2000,
      steps: steps([['open', 'a1'], ['cart', 'b0'], ['pay', 'c1'], ['done', 'd1']]),
    });
    const newest = run(journey, parent, 'passed', {
      ended: T0 - 1000,
      steps: steps([['open', 'a1'], ['cart', 'b1'], ['pay', 'c1'], ['done', 'd1']]),
    });
    const failed = run(journey, COMMIT, 'failed', {
      ended: T0 + 5000,
      steps: steps([['open', 'a1'], ['cart', 'b1'], ['pay', 'c2'], ['done', 'd2']]),
      failures: [failure('checkout.journey › pays', {
        frames: [{ file: 'src/pay.ts', line: 88 }, { file: 'journeys/checkout.ts', line: 31 }],
        covers: ['src/pay.ts'],
      })],
    });
    const v = verdict(claim({
      requirements: [requirement(1, { depth: 'journey' })],
      checks: [journey],
      runs: [older, newest, failed],
      changes: [{ from: parent, paths: ['src/pay.ts'] }],
    }));
    expect(v.outcome).toBe('FAIL');
    expect(v.points_to).not.toBeNull();
    expect(v.points_to!.step).toBe('pay');
    expect([...v.points_to!.frames].sort()).toEqual(['journeys/checkout.ts:31', 'src/pay.ts:88']);
    expect(v.requirements.find((r) => r.req === reqId(1))?.outcome).toBe('FAIL');
  });
});
