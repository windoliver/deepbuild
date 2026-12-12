import { describe, it } from 'vitest';
import {
  HOUSE_OPENING_IDS, HOUSE_WALL_IDS, checksFailures, claimId, claimOf, docId, evalCall, houseDoc, houseRuleFailures, judgesFailTheirPlants, nodesOf, none, rebuildFailures,
  reqId, rowOf, run, scenarioOf, show, useDeepShow, useFolders, verdict,
} from './helpers.ts';

const bin = useDeepShow();
const folder = useFolders();
const HOUSE = docId(51);
const claims = { [claimId(51)]: claimOf(HOUSE, reqId(51)) };

describe('#1825.dfdc92ff the kind rules read what the house built', () => {
  it('#1825.dfdc92ff checking a two-floor house of 13 walls and 22 openings runs the rules without rebuilding any item, read from the rebuild log', () => {
    judgesFailTheirPlants();
    const calls = [show(HOUSE, houseDoc()), evalCall(HOUSE), verdict(claimId(51)), evalCall(HOUSE)];
    const [shown, before, judged, after] = run(bin(), scenarioOf(folder(), [HOUSE], claims, calls));
    none(checksFailures(shown!, 'the house'), 'the house checks');
    none(houseRuleFailures(rowOf(judged!, reqId(51))), 'the check runs the kind rules on the house: opening.crosses-junction on each of the 22 openings and a rule on each zone and the stair, each holding');
    none(
      rebuildFailures(nodesOf(before!, 'the frame before the check'), nodesOf(after!, 'the frame after the check'), [...HOUSE_WALL_IDS, ...HOUSE_OPENING_IDS]),
      'the check rebuilds no item: every building.build node keeps its key and none ran again',
    );
  });
});
