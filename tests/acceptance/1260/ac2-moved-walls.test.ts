import { describe, expect, it } from 'vitest';
import {
  AC, MOVED_WALL, PASSES, brief, docId, failsNaming, fitOf, isId, judge, none, overlayCheck, passesFailures, planDoc, resultOf, useBins, useFolders, worstOf,
} from './helpers.ts';

const ID = AC.ac2;
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} the same plan with walls moved off the drawing`, () => {
  it(`${ID} one 4 m wall moved 0.30 m fails, naming ${MOVED_WALL} and its distance of 0.30 m`, () => {
    const document = planDoc({ moveOne: { wall: MOVED_WALL, by: [0.3, 0] } });
    const [row] = judge(bin('deep-show'), folder(), [{ doc: docId(3), document, check: overlayCheck() }]);
    none(failsNaming(row!, isId(MOVED_WALL), MOVED_WALL), 'plan.overlay on the moved wall');
    const named = row!.results.filter((r) => r['holds'] === false).flatMap((r) => worstOf(r).filter((w) => w.item === MOVED_WALL));
    expect(named.length, `a failing pass's worst lists ${MOVED_WALL}: ${brief(row!.results)}`).toBeGreaterThan(0);
    for (const w of named) expect(Math.abs(w.distance - 0.3), `${MOVED_WALL}'s distance ${w.distance} m is 0.30 m within 0.03 m`).toBeLessThanOrEqual(0.03);
  });

  it(`${ID} every wall moved 0.12 m together passes with the fit reading 0.12 m within 0.01 m`, () => {
    const [row] = judge(bin('deep-show'), folder(), [{ doc: docId(4), document: planDoc({ move: [0.12, 0] }), check: overlayCheck() }]);
    none(passesFailures(row!), 'plan.overlay on the plan moved 0.12 m');
    none(PASSES.flatMap((pass) => {
      const fit = fitOf(resultOf(row!, pass));
      return Math.abs(fit - 0.12) <= 0.01 ? [] : [`the ${pass} pass's fit reads ${fit} m, not 0.12 m within 0.01 m`];
    }), 'the fit of each pass');
  });
});
