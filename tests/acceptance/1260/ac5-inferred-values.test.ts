import { describe, expect, it } from 'vitest';
import {
  AC, CEILING, CEILING_PATH, LEVEL, PLANTED, brief, docId, isObject, judge, none, overlayCheck, planDoc, refusedNaming, useBins, useFolders,
} from './helpers.ts';

const ID = AC.ac5;
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} the ceiling height the sheet doesn't give`, () => {
  it(`${ID} the level's height carries inferred and is listed with the result`, () => {
    const [row] = judge(bin('deep-show'), folder(), [{ doc: docId(7), document: planDoc(), check: overlayCheck(), right: true }]);
    const listed = row!.results.some((r) => (Array.isArray(r['inferred']) ? r['inferred'] : []).filter(isObject)
      .some((v) => v['item'] === LEVEL && v['path'] === 'params/height' && typeof v['value'] === 'number' && Math.abs(v['value'] - CEILING) <= 1e-9));
    expect(listed, `a result lists ${LEVEL}'s params/height, ${CEILING} m, as inferred: ${brief(row!.raw)}`).toBe(true);
  });

  it(`${ID} a planted read that marks the ceiling height documented is refused, naming ${CEILING_PATH}`, () => {
    const [row] = judge(bin('deep-show'), folder(), [{ doc: docId(8), document: planDoc(), check: overlayCheck() }], PLANTED.inferredDocumented);
    none(refusedNaming(row!, (s) => s === CEILING_PATH, CEILING_PATH), `plan.overlay under ${PLANTED.inferredDocumented}`);
  });
});
