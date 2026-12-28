import { describe, expect, it } from 'vitest';
import { arr, failsNaming, obj, oneOfKind, useDir, useShow } from '../433/helpers.ts';
import { AC, FIXTURE, SLOW, expansionText, refusedByFieldEffectNaming, shippedPackInstalls, refusedProblems, showDocs, twinInstalled, wordOf, type Word } from './helpers.ts';

const bin = useShow();
const dir = useDir();
const shippedDir = useDir();
const AC3 = obj(FIXTURE['ac3'], 'ac3');
const REFUSED = arr(AC3['refused'], 'ac3.refused').map((c, i) => obj(c, `ac3.refused[${i}]`));
const ONE = REFUSED.find((c) => c['id'] === 'point_falloff_1')!;
const UNWRITTEN = wordOf(obj(arr(AC3['same'], 'ac3.same')[0], 'ac3.same[0]')['unwritten'], 'ac3 point unwritten');

describe(`${AC[3]} the falloff exponent: 2 accepted, anything else refused with a fix that names 2`, () => {
  it(`${AC[3]} the planted falloff_one_drawn accepts 1, draws the inverse square, presents a light and fails, naming the word, at the pack check or at the revision`, () => {
    const one = wordOf(ONE, 'ac3 point_falloff_1');
    const words: Word[] = [one, UNWRITTEN];
    const r = showDocs(bin(), dir(), words.map((w): [string, Word[]] => [`A falloff word alone: ${w.id}`, [w]]), 'falloff_one_drawn');
    if (!twinInstalled(r.row, 'the planted falloff_one_drawn')) {
      refusedByFieldEffectNaming(r.row!, ['omni_attenuation'], 'the planted falloff_one_drawn');
      shippedPackInstalls(bin(), shippedDir());
      return;
    }
    const [oneReply, unwrittenReply] = r.replies;
    expect(oneReply!['outcome'], 'the twin presents the revision of omni_attenuation written as 1').toBe('presented');
    expect(oneOfKind(oneReply!, one.id, 'light.point@1').problem, 'the twin draws a light for omni_attenuation written as 1').toBeUndefined();
    expect(expansionText(oneReply!, one.id), 'the twin draws the inverse square: the light the unwritten word expands to, each alone in its revision')
      .toBe(expansionText(unwrittenReply!, UNWRITTEN.id));
    failsNaming(refusedProblems(oneReply!, ONE), ['omni_attenuation'], 'the planted falloff_one_drawn');
  }, SLOW);
});
