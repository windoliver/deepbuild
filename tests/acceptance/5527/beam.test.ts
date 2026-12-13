import { describe, it } from 'vitest';
import { failsNaming, none, useDir, useShow } from '../433/helpers.ts';
import { AC, AC2_CASES, PACK_NEXT, SLOW, itemsOf, referenceDisagreements, showDocs, spotProblems, type ShowPlanted } from './helpers.ts';
import { oneConeSpot, pinnedSpot } from './reference.ts';

const bin = useShow();
const dir = useDir();
const CD_40_20 = AC2_CASES.filter((c) => c.id === 'cd_40_20');

function read(planted?: ShowPlanted) {
  const [reply] = showDocs(bin, dir(), [{ title: 'Spots with a wide outer angle, in lumens and in candela', pack: PACK_NEXT, items: itemsOf(AC2_CASES) }], planted);
  return { reply: reply!, problems: spotProblems(reply!, AC2_CASES, oneConeSpot) };
}

describe(`${AC[2]} an outer angle past the inner is kept, and candela keep 4π per candela on the effective beam`, () => {
  it(`${AC[2]} 100 lm at inner 10° and outer 60° gives 10°, 60° and 400 lm, and 10 cd at 40°/20° and at 10°/60° gives 40π lm on the effective beams 40°/40.057296° and 10°/60°, within 0.0001° and 0.02 lm`, () => {
    none(referenceDisagreements(AC2_CASES, oneConeSpot), 'the cone\'s solid angle against the issue\'s figures');
    none(read().problems, 'the expanded spots');
  }, SLOW);

  it(`${AC[2]} the planted spot_inner_shrunk keeps 40π lm for 10 cd at 40°/20° but narrows the beam to 20°, and fails, naming cd_40_20 inner`, () => {
    const r = read('spot_inner_shrunk');
    none(spotProblems(r.reply, CD_40_20, pinnedSpot), 'the twin expands cd_40_20 as 1.0.0 and 1.1.0 do: inner 20°, outer 20°, 40π lm');
    failsNaming(r.problems, ['cd_40_20 inner'], 'the planted spot_inner_shrunk');
  }, SLOW);
});
