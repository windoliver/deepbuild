import { describe, expect, it } from 'vitest';
import { COMPILE_LIMIT_MS, ID, checkAndCompileMs, fiveReadingsAfterWarmUp, judgeOnReferenceMac, offUiThread, operatorCall, runGpu, tintOperator, useBinaries, useScratch } from './helpers.ts';

const bins = useBinaries();
const scratch = useScratch();
const tint = operatorCall('tint', tintOperator('half'), 'data_view');
const PROCESSES_PER_RUN = 4;
const OPERATORS_PER_PROCESS = 4;
const distinctTints = (process: number) => Array.from({ length: OPERATORS_PER_PROCESS }, (_, k) => {
  const params = tintOperator('half');
  const steps = params['steps'] as Record<string, Record<string, unknown>>;
  steps['red'] = { op: 'const@1', args: { value: [0.5 + (process * OPERATORS_PER_PROCESS + k) / 100, 0, 0, 0], type: 'vec4' } };
  return operatorCall(`tint${k}`, params, 'data_view');
});
const asWritten = operatorCall('tint', { ...tintOperator('half'), wgsl: '@fragment fn main() -> @location(0) vec4<f32> { return vec4<f32>(0.6, 0.0, 0.0, 1.0); }' }, 'data_view');

describe(`${ID} a composed operator checks and compiles in under 20 ms off the UI thread`, () => {
  it(`${ID} a composed pass is accepted, checked and compiled off the UI thread, and its reply times the check and the compile`, () => {
    const [reply] = runGpu(bins.gpu(), scratch(), [tint]);
    const { thread, ui } = offUiThread(reply!, 'the composed tint');
    expect(thread, 'the check and compile ran on a thread of their own').not.toBe(ui);
    expect(Number.isFinite(checkAndCompileMs(reply!, 'the composed tint')), 'the check and compile are timed').toBe(true);
  }, 7_200_000);

  it(`${ID} composed passes check and compile in under 20 ms each on a reference Mac: five runs after a warm-up one, each the slowest of 16 distinct passes in four fresh processes`, async () => {
    const gpu = bins.gpu();
    const readings = await fiveReadingsAfterWarmUp(() => {
      const each = Array.from({ length: PROCESSES_PER_RUN }, (_, p) => runGpu(gpu, scratch(), distinctTints(p)).map((reply, k) => {
        offUiThread(reply, `composed tint ${k} of process ${p}`);
        return checkAndCompileMs(reply, `composed tint ${k} of process ${p}`);
      })).flat();
      return Math.max(...each);
    }, false);
    await judgeOnReferenceMac(`${ID} check and compile of a composed pass (ms)`, COMPILE_LIMIT_MS, readings);
  }, 7_200_000);

  it(`${ID} planted skips_operator_check: the operator runs as written with no check, and the check-and-compile reading refuses it`, () => {
    const [checked] = runGpu(bins.gpu(), scratch(), [asWritten]);
    expect(checked!['outcome'], 'the real core refuses an operator carrying shader text').toBe('refused');
    const [planted] = runGpu(bins.gpu(), scratch(), [asWritten], 'skips_operator_check');
    expect(planted!['outcome'], 'the planted core accepts it unchecked').toBe('accepted');
    expect(() => checkAndCompileMs(planted!, 'the unchecked operator')).toThrow(/no timing of its check and compile/);
  }, 7_200_000);
});
