import { describe, expect, it } from 'vitest';
import {
  PLANTED, checksFailures, docId, issuesOf, judgesFailTheirPlants, junctionDoc, junctionFailures, none, run, scenarioOf, show, useDeepShow, useFolders,
  JUNCTION_CODE,
} from './helpers.ts';

const bin = useDeepShow();
const folder = useFolders();
const [CROSSING, CLEAR] = [docId(11), docId(12)];

describe('#1825.afa76d2c an opening crosses no junction where another wall meets its wall', () => {
  it('#1825.afa76d2c on a 5.4 m wall met from 3.54 to 3.66 m along, a 1 m window at at_along 4.0 is refused with opening.crosses-junction, naming the opening and the meeting wall, with the fix "set at between 4.21 and 4.85"; at 4.5 it checks', () => {
    judgesFailTheirPlants();
    const [crossing, clear] = run(bin(), scenarioOf(folder(), [CROSSING, CLEAR], {}, [show(CROSSING, junctionDoc(4.0)), show(CLEAR, junctionDoc(4.5))]));
    none(junctionFailures(crossing!), 'the window at 4.0 is refused with opening.crosses-junction, naming win and meet, with the fix "set at between 4.21 and 4.85"');
    none(checksFailures(clear!, 'the window at 4.5'), 'the window at 4.5 checks');
  });

  it('#1825.afa76d2c a planted rule that tests only the opening\'s centre passes 4.0 and fails, naming the opening', () => {
    judgesFailTheirPlants();
    const [crossing] = run(bin(), scenarioOf(folder(), [CROSSING], {}, [show(CROSSING, junctionDoc(4.0))], PLANTED.centreOnly));
    const raised = issuesOf(crossing!).filter((i) => i.code === JUNCTION_CODE && i.ids.includes('win'));
    expect(raised.map((i) => i.raw), `under ${PLANTED.centreOnly} the window at 4.0 passes the junction rule: its centre is clear of 3.49 to 3.71 m`).toEqual([]);
    const failures = junctionFailures(crossing!);
    expect(failures.length, `under ${PLANTED.centreOnly} the junction judge fails`).toBeGreaterThan(0);
    expect(failures[0], 'the failure names the opening').toMatch(/^win\b/);
  });
});
