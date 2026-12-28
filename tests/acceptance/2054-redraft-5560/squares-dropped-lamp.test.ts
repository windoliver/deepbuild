import { describe, expect, it } from 'vitest';
import { failsNaming, obj, paramOf, useDir, useShow } from '../433/helpers.ts';
import { useGpu } from '../1634/helpers.ts';
import { AC, FIXTURE, SLOW, drawSquares, expandLamp, lampLight, pct, refusedByFieldEffectNaming, twinInstalled, withoutRange, type JsonObject } from '../2054-redraft-planted-2/helpers.ts';
import { onReferenceMacByMachineCheck } from './helpers.ts';

const show = useShow();
const gpu = useGpu();
const dir = useDir();
const AC2 = obj(FIXTURE['ac2'], 'ac2');
const SHARE = obj(AC2['share'], 'ac2.share');

function lampTheDroppedRangeRecipeDraws(): JsonObject {
  const twin = expandLamp(show(), dir(), 'range_word_dropped');
  if (twinInstalled(twin.shown.row, 'the planted range_word_dropped')) {
    expect(twin.problem, 'the twin expands the lamp word to one light.point@1').toBeUndefined();
    expect(paramOf(twin.found!, 'range'), 'the twin passes no range on to the lamp').toBeUndefined();
    return lampLight(twin.found!);
  }
  refusedByFieldEffectNaming(twin.shown.row!, ['omni_range'], 'the planted range_word_dropped');
  const shipped = expandLamp(show(), dir());
  expect(shipped.problem, 'the lamp word expands through the pack\'s next minor to one light.point@1').toBeUndefined();
  return withoutRange(lampLight(shipped.found!));
}

describe(`${AC[2]} three squares under the lamp's range, counted on a machine judgeMachine passes`, () => {
  it(`${AC[2]} the lamp a planted recipe that drops the range draws reads 25.0% and a lit third square, and fails, naming the squares`, () => {
    onReferenceMacByMachineCheck();
    const r = drawSquares(gpu(), dir(), lampTheDroppedRangeRecipeDraws());
    failsNaming(r.failures, ['sq_4m', 'sq_6m'], 'the lamp with its range dropped');
    expect(pct(r.share), 'sq_4m\'s share of sq_2m under our automatic range, %').toBe(SHARE['dropped']);
    expect((r.reads.get('sq_6m') ?? 0) > (AC2['dark'] as number), `sq_6m is lit under our automatic range: it reads ${r.reads.get('sq_6m')}`).toBe(true);
  }, SLOW);
});
