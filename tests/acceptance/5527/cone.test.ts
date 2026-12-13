import { describe, expect, it } from 'vitest';
import { failsNaming, none, useDir, useShow } from '../433/helpers.ts';
import { AC, AC1_CASES, PACK_NEXT, SLOW, itemsOf, problemsBesides, referenceDisagreements, showDocs, spotProblems, type ShowPlanted } from './helpers.ts';
import { oneConeSpot, pinnedSpot, rawOuterPowerSpot } from './reference.ts';

const bin = useShow();
const dir = useDir();
const LM_40_20 = AC1_CASES.filter((c) => c.id === 'lm_40_20');

function read(planted?: ShowPlanted) {
  const [reply] = showDocs(bin, dir(), [{ title: 'Spots of 100 lm whose inner angle meets or passes the outer', pack: PACK_NEXT, items: itemsOf(AC1_CASES) }], planted);
  return { reply: reply!, problems: spotProblems(reply!, AC1_CASES, oneConeSpot) };
}

describe(`${AC[1]} an inner angle at or past the outer keeps the inner and widens the outer, and the lumens follow that outer`, () => {
  it(`${AC[1]} 100 lm at inner 40° and outer 20°, and at 40° and 40°, each expand to a spot of inner 40°, outer 40.057296° and 852.52 lm, within 0.0001° and 0.02 lm`, () => {
    none(referenceDisagreements(AC1_CASES, oneConeSpot), 'the cone\'s solid angle against the issue\'s figures');
    none(read().problems, 'the expanded spots');
  }, SLOW);

  it(`${AC[1]} the planted spot_inner_shrunk narrows lm_40_20's inner angle to its 20° outer and fails, naming lm_40_20 inner`, () => {
    const r = read('spot_inner_shrunk');
    none(spotProblems(r.reply, LM_40_20, pinnedSpot), 'the twin expands lm_40_20 as 1.0.0 and 1.1.0 do: inner 20°, outer 20°, 3,316.34 lm');
    failsNaming(r.problems, ['lm_40_20 inner'], 'the planted spot_inner_shrunk');
  }, SLOW);

  it(`${AC[1]} the planted spot_power_raw_outer keeps lm_40_20 at 40° and 40.057296°, powers it from the 20° outer as written, and fails on power alone`, () => {
    const r = read('spot_power_raw_outer');
    none(spotProblems(r.reply, LM_40_20, rawOuterPowerSpot), 'the twin expands lm_40_20 to inner 40°, outer 40.057296° and 3,316.34 lm');
    failsNaming(r.problems, ['lm_40_20 power'], 'the planted spot_power_raw_outer');
    expect(problemsBesides(r.problems, 'power'), 'the twin\'s angles hold: no failure names inner or outer').toEqual([]);
  }, SLOW);
});
