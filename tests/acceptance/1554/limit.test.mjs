import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REGION, TEN_M, benchCommand, benchSides, benchmark, macOnly, shown } from './helpers.mjs';

const OFF_REFERENCE = () => ({ model: 'Fixture1,1', chip: 'Fixture', memoryBytes: 1, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: 'fixture' });
const CASES = [
  { reads: 'PASS', base: {}, current: {} },
  { reads: 'FAIL', base: {}, current: { iterations: Math.ceil(TEN_M * 1.01) } },
  { reads: 'INCONCLUSIVE', base: { reader: 'missing' }, current: {} },
];

test('#1554.a7178304 an absolute ms limit stays INCONCLUSIVE whatever the count reads', { timeout: 1_800_000 }, async (t) => {
  macOnly();
  const { judgeTask } = await benchmark('judgeTask');
  for (const { reads, base, current } of CASES) {
    const sides = benchSides(base, current);
    const budget = { id: `region-limit-${reads.toLowerCase()}`, command: benchCommand('.'), margin: 1000, limits: { p50Ms: 600_000 }, region: REGION, initialReason: 'Fixture task.' };
    const judged = judgeTask(budget, structuredClone(budget), sides.current, sides.base, OFF_REFERENCE);
    t.diagnostic(`region read ${judged?.region?.status}; p50Ms read ${judged?.limits?.p50Ms?.status}`);
    assert.equal(judged?.region?.status, reads, `the region's count reads ${reads} here: ${shown(judged?.region ?? null)}`);
    assert.equal(judged?.limits?.p50Ms?.status, 'INCONCLUSIVE', `a ms limit judged on a machine that can't count it, beside a region that reads ${reads}: ${shown(judged?.limits ?? null)}`);
  }
});
