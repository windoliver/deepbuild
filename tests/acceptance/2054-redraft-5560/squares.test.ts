import { describe, expect, it } from 'vitest';
import { failsNaming, none, obj, useDir, useShow } from '../433/helpers.ts';
import { useGpu } from '../1634/helpers.ts';
import { AC, FIXTURE, SLOW, pct, readSquares } from '../2054/helpers.ts';
import { onReferenceMacByMachineCheck } from './helpers.ts';

const show = useShow();
const gpu = useGpu();
const dir = useDir();
const AC2 = obj(FIXTURE['ac2'], 'ac2');
const SHARE = obj(AC2['share'], 'ac2.share');

describe(`${AC[2]} three squares under the lamp's range, counted on a machine judgeMachine passes`, () => {
  it(`${AC[2]} the square at 4 m reads 9.18% of the linear radiance of the square at 2 m within 0.2 points, and the square at 6 m reads 0 from the light`, () => {
    onReferenceMacByMachineCheck();
    none(readSquares(show(), gpu(), dir()).failures, 'the three squares');
  }, SLOW);

  it(`${AC[2]} the planted range_word_dropped reads 25.0% and a lit third square, and fails, naming the squares`, () => {
    onReferenceMacByMachineCheck();
    const r = readSquares(show(), gpu(), dir(), { planted: 'range_word_dropped' });
    failsNaming(r.failures, ['sq_4m', 'sq_6m'], 'the planted range_word_dropped');
    expect(pct(r.share), 'sq_4m\'s share of sq_2m under our automatic range, %').toBe(SHARE['dropped']);
    expect((r.reads.get('sq_6m') ?? 0) > (AC2['dark'] as number), `sq_6m is lit under our automatic range: it reads ${r.reads.get('sq_6m')}`).toBe(true);
  }, SLOW);

  it(`${AC[2]} the planted window (1 − (d ÷ range)²)² (light_window_squared) reads 4.6% and fails, naming the square`, () => {
    onReferenceMacByMachineCheck();
    const r = readSquares(show(), gpu(), dir(), { gpuPlanted: 'light_window_squared' });
    failsNaming(r.failures, ['sq_4m'], 'the planted light_window_squared');
    expect(pct(r.share), 'sq_4m\'s share of sq_2m under the squared window, %').toBe(SHARE['squared']);
  }, SLOW);
});
