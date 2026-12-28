import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BUILD_TIMEOUT, TIMEOUT, binOf } from '../535/helpers.ts';
import { AC1, BASE, STEPS, buildMainShow, buildShowUnderTest, mainShow, openBoard, timedReadOfEveryTime, type Board, type Reading } from './helpers.ts';

const boards: Board[] = [];
beforeAll(() => { buildShowUnderTest(); buildMainShow(); }, 2 * BUILD_TIMEOUT);
afterAll(() => { for (const b of boards.splice(0)) b.core.close(); });

const told = (r: Reading): string => `${r.ms.toFixed(1)} ms, 1-minute load ${r.load.start.toFixed(1)} to ${r.load.end.toFixed(1)}`;

describe(`${AC1} a read at many times frames only what its paths need`, () => {
  it(`${AC1} a deep_query read of every state and arrow field of the 128-part board at its 101 times takes under a third of main's time, in one reading with its load`, async () => {
    const before = await openBoard(mainShow(), `main (${BASE.slice(0, 10)})`);
    boards.push(before);
    const after = await openBoard(binOf(), 'the build under test');
    boards.push(after);
    expect([STEPS.length, after.paths.length > 0, after.paths], 'both builds read the same state and arrow fields at 101 times').toEqual([101, true, before.paths]);
    const main = await timedReadOfEveryTime(before, 'main');
    const now = await timedReadOfEveryTime(after, 'the build under test');
    const read = `${AC1} ${after.paths.length} fields at ${STEPS.length} times: main ${told(main)}; this build ${told(now)}; ratio ${(now.ms / main.ms).toFixed(3)} against 0.333`;
    console.log(read);
    expect(now.ms, read).toBeLessThan(main.ms / 3);
  }, TIMEOUT);
});
