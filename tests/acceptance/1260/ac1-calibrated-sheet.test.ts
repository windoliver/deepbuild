import { describe, expect, it } from 'vitest';
import {
  AC, FARTHEST_WALL, M_PER_PX, PASSES, PLANTED, brief, docId, failsNaming, farthest, fitOf, isId, judge, none, numberAt, overlayCheck, passesFailures,
  planDoc, resultOf, useBins, useFolders,
} from './helpers.ts';

const ID = AC.ac1;
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} a plan sheet drawn at 1:100 and 300 dpi, calibrated from its printed 5.000 m dimension line`, () => {
  it(`${ID} the scale reads within 0.1% of 1:100 and the plan built from the known numbers passes both passes with a share of at least 0.95 and a fit within 0.01 m`, () => {
    const [row] = judge(bin('deep-show'), folder(), [{ doc: docId(1), document: planDoc(), check: overlayCheck(), right: true }]);
    none(passesFailures(row!), 'the right build passes plan.overlay');
    none(PASSES.flatMap((pass) => {
      const r = resultOf(row!, pass);
      const scale = numberAt(r, 'm_per_px');
      const [share, fit] = [numberAt(r, 'share'), fitOf(r)];
      return [
        ...(Math.abs(scale / M_PER_PX - 1) <= 0.001 ? [] : [`the ${pass} pass reads the sheet at ${scale} m a px, not within 0.1% of 1:100 at 300 dpi (${M_PER_PX})`]),
        ...(share >= 0.95 ? [] : [`the ${pass} pass's share is ${share}, under 0.95`]),
        ...(fit <= 0.01 ? [] : [`the ${pass} pass's fit is ${fit} m, past 0.01 m`]),
      ];
    }), 'the scale, share and fit of each pass');
  });

  it(`${ID} a read calibrated 5% off fails, naming the wall farthest from ink, ${FARTHEST_WALL}`, () => {
    const [row] = judge(bin('deep-show'), folder(), [{ doc: docId(2), document: planDoc(), check: overlayCheck() }], PLANTED.scaleOff);
    none(failsNaming(row!, isId(FARTHEST_WALL), FARTHEST_WALL), `plan.overlay under ${PLANTED.scaleOff}`);
    const failing = row!.results.filter((r) => r['holds'] === false);
    expect(failing.length, `a pass fails under ${PLANTED.scaleOff}: ${brief(row!.results)}`).toBeGreaterThan(0);
    for (const r of failing) expect(farthest(r)?.item, `the ${String(r['pass'])} pass's worst item: ${brief(r['worst'])}`).toBe(FARTHEST_WALL);
  });
});
