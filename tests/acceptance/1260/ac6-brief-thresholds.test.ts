import { describe, expect, it } from 'vitest';
import {
  AC, PASSES, brief, docId, judge, none, numberAt, overlayCheck, passesFailures, planDoc, refusedNaming, resultOf, useBins, useFolders,
} from './helpers.ts';

const ID = AC.ac6;
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} a brief may tighten share_min, never loosen it`, () => {
  it(`${ID} a brief that sets share_min 0.5 is refused, naming share_min; one that sets 0.8 is used`, () => {
    const [loose, tight] = judge(bin('deep-show'), folder(), [
      { doc: docId(9), document: planDoc(), check: overlayCheck(undefined, { share_min: 0.5 }), right: true },
      { doc: docId(10), document: planDoc(), check: overlayCheck(undefined, { share_min: 0.8 }), right: true },
    ]);
    none(refusedNaming(loose!, (s) => s === 'share_min' || s.endsWith('/share_min'), 'share_min'), 'the brief with share_min 0.5');
    none(passesFailures(tight!), 'the brief with share_min 0.8');
    for (const pass of PASSES) expect(numberAt(resultOf(tight!, pass), 'share_min'), `the ${pass} pass judges by the brief's share_min: ${brief(tight!.raw)}`).toBe(0.8);
  });
});
