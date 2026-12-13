import { describe, expect, it } from 'vitest';
import {
  PLANTED, PLANTED_RISER, RISER_MAX, checksFailures, docId, judgesFailTheirPlants, none, riserFailures, run, scenarioOf, show, stairDoc, useDeepShow, useFolders,
} from './helpers.ts';

const bin = useDeepShow();
const folder = useFolders();
const STAIR = docId(31);

describe('#1825.ad1e3fde every riser a stair builds is at most 0.18 m', () => {
  it('#1825.ad1e3fde a planted stair builder that rounds its riser count down builds risers over 0.18 m and is refused, naming the stair and the riser height', () => {
    judgesFailTheirPlants();
    expect(PLANTED_RISER, 'the planted builder\'s 15 risers of a 2.8 m rise are over 0.18 m').toBeGreaterThan(RISER_MAX);
    const [shipped] = run(bin(), scenarioOf(folder(), [STAIR], {}, [show(STAIR, stairDoc())]));
    none(checksFailures(shipped!, 'the shipped stair of 2.8 m rise'), 'the shipped stair checks');
    const [planted] = run(bin(), scenarioOf(folder(), [STAIR], {}, [show(STAIR, stairDoc())], PLANTED.risersDown));
    none(riserFailures(planted!), `under ${PLANTED.risersDown} the stair is refused, naming it and its ${PLANTED_RISER.toFixed(4)} m risers`);
  });
});
