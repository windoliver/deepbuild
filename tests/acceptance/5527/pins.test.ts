import { describe, it } from 'vitest';
import { none, refusalProblems, useDir, useShow } from '../433/helpers.ts';
import {
  AC, PACK_NEXT, PACKS_PINNED, SLOW, UNMAPPED_ID, UNMAPPED_SOURCE, itemsOf, pinnedCase, referenceDisagreements, showDocs, spotProblems,
  spotStatement, statementProblems,
} from './helpers.ts';
import { pinnedSpot } from './reference.ts';

const bin = useShow();
const dir = useDir();

describe(`${AC[3]} the rule is stated, every published version keeps its expansion, and an unmapped source unit is refused by name`, () => {
  it(`${AC[3]} the spot recipe of lights_cm 1.2.0 states how its two angles interact, naming InnerConeAngle, OuterConeAngle and the 0.001 rad gap`, () => {
    none(statementProblems(spotStatement(PACK_NEXT)), 'the spot recipe\'s statement of its angles');
  }, SLOW);

  it(`${AC[3]} documents pinned to lights_cm 1.0.0 and 1.1.0 still expand 100 lm at 40°/20° to 20°, 20° and 3,316.34 lm, and IntensityUnits Unitless in 1.2.0 is refused at items/<id>/params/IntensityUnits with nothing drawn`, () => {
    const pins = PACKS_PINNED.map((pack) => ({ pack, case: pinnedCase(pack) }));
    none(referenceDisagreements(pins.map((p) => p.case), pinnedSpot), 'the cone\'s solid angle against the issue\'s figures for the published versions');
    const [unmapped, ...pinned] = showDocs(bin, dir(), [
      { title: 'A spot in a unit outside the mapped set', pack: PACK_NEXT, items: { [UNMAPPED_ID]: UNMAPPED_SOURCE } },
      ...pins.map((p) => ({ title: `A spot pinned to ${p.pack.version}`, pack: p.pack, items: itemsOf([p.case]) })),
    ]);
    none([
      ...pins.flatMap((p, i) => spotProblems(pinned[i]!, [p.case], pinnedSpot)),
      ...refusalProblems(unmapped!, UNMAPPED_ID, 'IntensityUnits'),
    ], 'the spots pinned to the published versions and the unmapped unit');
  }, SLOW);
});
