import { describe, it } from 'vitest';
import { checksFailures, docId, gapFailures, judgesFailTheirPlants, none, run, scenarioOf, show, useDeepShow, useFolders, zoneDoc } from './helpers.ts';

const bin = useDeepShow();
const folder = useFolders();
const [OPEN, CLOSED] = [docId(41), docId(42)];

describe('#1825.96b9f9d7 every zone closes', () => {
  it('#1825.96b9f9d7 a zone whose walls leave a 0.1 m gap is refused, naming the zone and the gap; with the gap closed it checks', () => {
    judgesFailTheirPlants();
    const [open, closed] = run(bin(), scenarioOf(folder(), [OPEN, CLOSED], {}, [show(OPEN, zoneDoc(true)), show(CLOSED, zoneDoc(false))]));
    none(gapFailures(open!), 'the room whose south walls leave a 0.1 m gap is refused, naming room and the gap');
    none(checksFailures(closed!, 'the room with the gap closed'), 'the room with the gap closed checks');
  });
});
