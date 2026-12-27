import { describe, expect, it } from 'vitest';
import { gridOperator } from './fixtures.ts';
import { AC, TIMEOUT, fmt, none, num, runGpu, shown, useDir, useGpu, type JsonObject } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[9]} what the check estimates for an operator at a ray's hit`, () => {
  it(`${AC[9]} the grid operator, which takes a derivative, costs more at a hit than its steps once and at most three times them`, () => {
    const operator: JsonObject = { id: 'grid', kind: 'material', ...(gridOperator()['params'] as JsonObject) };
    const [reply] = runGpu(gpu(), dir(), [{ call: 'check_operator', operator }]);
    expect(reply!['outcome'], `the check accepts the operator: ${shown(reply)}`).toBe('accepted');
    const once = num(reply!['estimate_ns'], 'estimate_ns'); const atAHit = num(reply!['estimate_hit_ns'], 'estimate_hit_ns');
    none([
      ...(atAHit > once ? [] : [`the operator grid is estimated at ${fmt(atAHit)} ns at a hit, no more than its ${fmt(once)} ns at a pixel, so the runs a derivative adds are not counted`]),
      ...(atAHit <= 3 * once ? [] : [`the operator grid is estimated at ${fmt(atAHit)} ns at a hit, over three times its ${fmt(once)} ns`]),
    ], 'the estimate at a hit');
  }, TIMEOUT);
});
