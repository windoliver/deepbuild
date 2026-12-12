import { describe, it } from 'vitest';
import { none, refusalProblems, useDir, useShow } from '../433/helpers.ts';
import {
  AC, PACK_NEXT, PACK_PINNED, PINNED_CASE, SLOW, UNMAPPED_ID, UNMAPPED_SOURCE, itemsOf, referenceDisagreements, showDocs, spotProblems,
  spotStatement, statementProblems,
} from './helpers.ts';
import { pinnedSpot } from './reference.ts';

const bin = useShow();
const dir = useDir();

describe(`${AC[3]} the rule is stated, 1.0.0 keeps its expansion, and an unmapped source unit is refused by name`, () => {
  it(`${AC[3]} the spot recipe of lights_cm 1.1.0 states how its two angles interact, naming InnerConeAngle, OuterConeAngle and the 0.001 rad gap`, () => {
    none(statementProblems(spotStatement(PACK_NEXT)), 'the spot recipe\'s statement of its angles');
  }, SLOW);

  it(`${AC[3]} a document pinned to lights_cm 1.0.0 still expands 100 lm at 40°/20° to 20°, 20° and 3,316.34 lm, and IntensityUnits Unitless in 1.1.0 is refused at items/<id>/params/IntensityUnits with nothing drawn`, () => {
    none(referenceDisagreements([PINNED_CASE], pinnedSpot), 'the cone\'s solid angle against the issue\'s 1.0.0 figures');
    const [pinned, unmapped] = showDocs(bin, dir(), [
      { title: 'A spot pinned to 1.0.0', pack: PACK_PINNED, items: itemsOf([PINNED_CASE]) },
      { title: 'A spot in a unit outside the mapped set', pack: PACK_NEXT, items: { [UNMAPPED_ID]: UNMAPPED_SOURCE } },
    ]);
    none([...spotProblems(pinned!, [PINNED_CASE], pinnedSpot), ...refusalProblems(unmapped!, UNMAPPED_ID, 'IntensityUnits')], 'the 1.0.0 spot and the unmapped unit');
  }, SLOW);
});
