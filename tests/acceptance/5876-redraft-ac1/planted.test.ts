import { describe, expect, it } from 'vitest';
import {
  PLANTED_PASS, PLANTED_READ, coefficientsPricingPassNearNothing, expectInconclusiveNamingReferenceMac, expectMeasuredOnReferenceMac,
  onReferenceMac, rankingFailures, readFrameCost, sceneWithVeil, useDeepShow, useScratch,
} from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

describe('#5876 AC1 planted twin: a frame_cost read that ranks by the estimate alone fails, naming the row', () => {
  it('on the reference Mac, with coefficients that price the planted pass near nothing so estimate and measurement disagree, the planted read ranks by estimate and the ranking check fails naming the planted pass\'s row; off it the planted read is INCONCLUSIVE naming the reference Mac with no number', async () => {
    const machine = await onReferenceMac();
    const dir = scratch();
    const costs = coefficientsPricingPassNearNothing(dir, PLANTED_PASS);
    const read = readFrameCost(bin(), dir, sceneWithVeil(true), { costs, planted: PLANTED_READ }).read;
    if (!machine.yes) {
      expectInconclusiveNamingReferenceMac(read, 'the planted read');
      return;
    }
    expectMeasuredOnReferenceMac(read, 'the planted read');
    const failures = rankingFailures(read, 'the planted read');
    expect(failures.length, 'the ranking check fails the read that ranks by estimate alone').toBeGreaterThan(0);
    expect(failures.some((f) => f.includes(`row ${PLANTED_PASS} `)), `a failure names the row ${PLANTED_PASS}:\n  ${failures.join('\n  ')}`).toBe(true);
  }, 3_600_000);
});
