import { describe, it } from 'vitest';
import { checksFailures, docId, endDoc, endFailures, judgesFailTheirPlants, none, run, scenarioOf, show, useDeepShow, useFolders } from './helpers.ts';

const bin = useDeepShow();
const folder = useFolders();
const [NEAR, CLEAR] = [docId(21), docId(22)];

describe('#1825.8942284c an opening clears both ends of its wall by 0.05 m', () => {
  it('#1825.8942284c an opening whose edge is 0.02 m from its wall\'s end is refused, naming the opening and the end; at 0.05 m it checks', () => {
    judgesFailTheirPlants();
    const [near, clear] = run(bin(), scenarioOf(folder(), [NEAR, CLEAR], {}, [show(NEAR, endDoc(0.52)), show(CLEAR, endDoc(0.55))]));
    none(endFailures(near!), 'the window whose edge is 0.02 m from end a is refused, naming win and end a');
    none(checksFailures(clear!, 'the window whose edge is 0.05 m from end a'), 'the window 0.05 m from end a checks');
  });
});
