import { describe, it } from 'vitest';
import {
  ARENA, ARENA_BOUNDS, CRITERIA, SHOWPIECE, TIMEOUT, ac, arenaDoc, mapBytesBand, mapBytesOf, none, particlesCall, passed, run, useBins, useDir, writeJson,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();

describe(`${ac(7)} the arena's maps inside the showpiece's operator storage`, () => {
  it(`${ac(7)} (storage) 65,536 particles landing on a 94 × 62 m arena with five maps of two layers at 0.05 m check in a showpiece, their map bytes counted inside its 128 MB of operator storage and recorded as a reading`, () => {
    const call = particlesCall({ doc: writeJson(dir(), 'arena.json', arenaDoc()) });
    const [reply] = run(bins.bin('deep-gpu'), dir(), [call], { backend: 'noop' });
    const c = passed(reply!, call, 'the arena');
    const e = c.estimate!;
    const bytes = mapBytesOf(c, 'paint', 'the arena');
    const [low, high] = mapBytesBand(ARENA_BOUNDS, ARENA.maps, ARENA.layers);
    const scratch = ARENA.scratch * ARENA.count;
    console.log(`${CRITERIA[7]} reading: map bytes ${bytes} (five maps of two layers at 0.05 m over 94 × 62 m), operator storage ${e.storageBytes} B of ${SHOWPIECE.storageBytes}, estimated operator time ${e.operatorMs} ms of ${SHOWPIECE.operatorMs}`);
    const fails: string[] = [];
    if (e.cls !== 'showpiece') fails.push(`the estimate is of the class ${e.cls}, not a showpiece`);
    if (e.items.get('paint')?.elements !== ARENA.count) fails.push(`the estimate counts ${e.items.get('paint')?.elements} elements for paint, not ${ARENA.count}`);
    if (bytes < low || bytes > high) fails.push(`the estimate counts ${bytes} bytes of maps for paint, not ${low} to ${high} (4 B a cell, five maps of two layers)`);
    if (!(e.storageBytes >= bytes + scratch)) fails.push(`the document's operator storage ${e.storageBytes} B leaves out paint's ${bytes} B of maps or its ${scratch} B of scratch`);
    if (!(e.storageBytes <= SHOWPIECE.storageBytes)) fails.push(`the document's operator storage ${e.storageBytes} B passes the showpiece's ${SHOWPIECE.storageBytes}`);
    if (!(e.operatorMs > 0 && e.operatorMs <= SHOWPIECE.operatorMs)) fails.push(`the estimate's operator time ${e.operatorMs} ms is outside the showpiece's ${SHOWPIECE.operatorMs} ms`);
    none(fails, 'the arena\'s estimate');
  }, TIMEOUT);
});
