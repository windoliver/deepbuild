import { describe, expect, it } from 'vitest';
import { arr, failsNaming, obj, useDir, useShow } from '../433/helpers.ts';
import { AC, FIXTURE, SLOW, automatic, rangeOf, rangeProblems, refusedByFieldEffectNaming, shippedPackInstalls, showDocs, twinInstalled, wordOf } from './helpers.ts';

const bin = useShow();
const dir = useDir();
const shippedDir = useDir();
const AC1 = obj(FIXTURE['ac1'], 'ac1');
const CASES = arr(AC1['cases'], 'ac1.cases').map((c, i) => obj(c, `ac1.cases[${i}]`));

describe(`${AC[1]} the range word reaches our range in metres`, () => {
  it(`${AC[1]} the planted range_word_dropped accepts the range word, doesn't pass it on, leaves our automatic range (35.68 m at 800 lm) and fails, naming the word, at the pack check or at the expanded light`, () => {
    expect(automatic(800).toFixed(2), 'our automatic range for 800 lm at EV100 5.7635').toBe(String(obj(AC1['automatic'], 'ac1.automatic')['range']));
    const words = CASES.map((c) => wordOf(c, `ac1 case ${String(c['id'])}`));
    const r = showDocs(bin(), dir(), [['The engine\'s lights with and without their range word', words]], 'range_word_dropped');
    if (!twinInstalled(r.row, 'the planted range_word_dropped')) {
      refusedByFieldEffectNaming(r.row!, ['omni_range', 'spot_range'], 'the planted range_word_dropped');
      shippedPackInstalls(bin(), shippedDir());
      return;
    }
    const reply = r.replies[0]!;
    const { found, range } = rangeOf(reply, words.find((w) => w.id === 'point_r8')!, 'light.point@1');
    expect(found, 'the twin accepts omni_range written as 8: point_r8 expands to one light.point@1').toBeDefined();
    expect(range, 'the twin passes nothing on: point_r8\'s light names no range, so it takes our automatic range').toBeUndefined();
    failsNaming(CASES.flatMap((c) => rangeProblems(reply, c, AC1['tolerance'] as number)), ['omni_range', 'spot_range'], 'the planted range_word_dropped');
  }, SLOW);
});
