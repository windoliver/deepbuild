import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, answered, assetsOf, checkCall, errorsOf, requireGpu, runGpu, shown, sourceCompute, useBin, useDir, writeAsset, type JsonObject } from './helpers.ts';
import { F32_MUL_LINE, F32_MUL_WGSL, INTEGER_WGSL, SCALE_INPUT, U32_OUT } from './fixtures.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();

describe(`${AC[4]} class and cost come from the lowered steps`, () => {
  it(`${AC[4]} a source declared exact that multiplies two f32 values at line 12 is refused with not_exact naming line 12, the same source declared same_machine checks, an all-integer source computes as exact, and a declared cost 30% under the lowered estimate is refused with cost_understated`, () => {
    requireGpu();
    const out = dir();
    const f32 = writeAsset(out, F32_MUL_WGSL, 'wgsl');
    const integer = writeAsset(out, INTEGER_WGSL, 'wgsl');
    const assets = { assets: assetsOf(f32, integer) };
    const op = (id: string, extra: JsonObject): JsonObject => sourceCompute(id, { scale: SCALE_INPUT }, id === 'all-integer' ? integer : f32, U32_OUT, extra);
    const [exact, same, whole] = runGpu(gpu(), out, [
      checkCall(op('f32-declared-exact', { determinism: 'exact' }), assets),
      checkCall(op('f32-same-machine', { determinism: 'same_machine' }), assets),
      checkCall(op('all-integer', {}), assets),
    ]).map((r, k) => answered(r, ['the f32 source declared exact', 'the f32 source declared same_machine', 'the all-integer source'][k]!));

    expect(exact!['outcome'], `the f32 source declared exact is refused: ${shown(exact)}`).toBe('refused');
    expect(errorsOf(exact, 'not_exact').map((i) => i['line']), `its not_exact names line ${F32_MUL_LINE}: ${shown(exact!['issues'])}`).toContain(F32_MUL_LINE);
    expect(same!['outcome'], `the same source declared same_machine checks: ${shown(same!['issues'])}`).toBe('accepted');
    expect(same!['class'], 'its computed class is same_machine').toBe('same_machine');
    expect(whole!['outcome'], `the all-integer source checks: ${shown(whole!['issues'])}`).toBe('accepted');
    expect(whole!['class'], 'the all-integer source computes as exact').toBe('exact');

    const estimate = same!['estimate_ns'];
    expect(typeof estimate === 'number' && estimate > 0, `the check estimates the lowered steps' cost: ${shown(estimate)}`).toBe(true);
    const under = answered(runGpu(gpu(), out, [checkCall(op('f32-understated', { determinism: 'same_machine', cost: { ns_per_element: (estimate as number) * 0.7 } }), assets)])[0], 'the source declared 30% under its estimate');
    expect(under['outcome'], `a declaration 30% under the estimate of ${String(estimate)} ns is refused: ${shown(under)}`).toBe('refused');
    expect(errorsOf(under, 'cost_understated').length, `it is refused with cost_understated: ${shown(under['issues'])}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
