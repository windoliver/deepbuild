import { test } from 'vitest';
import { MIN, mustFail, named, openWorld, PLANTS, started, startRun, tasteAsk, TOTAL, waitsFor, wrote, type World } from './helpers.ts';

const FILLER = 100;
const SEVEN = 101;
const EIGHT = 102;
const SCOPE = `work through #${FILLER}, #${SEVEN} and #${EIGHT} with Claude Code, two at a time`;

async function slotFreesOnceSevenChangedTheFile(plant?: string): Promise<World> {
  const w = await openWorld([
    { paths: 'docs/**', turn: { holds: true, asks: true } },
    { paths: 'src/api/**', turn: { holds: true, first: { [TOTAL]: 'export const total = 7;\n' } } },
    { paths: TOTAL, turn: { holds: true } },
  ], plant);
  const approval = await startRun(w, SCOPE);
  await started(w, FILLER);
  await started(w, SEVEN);
  await wrote(w, SEVEN, TOTAL);
  w.go(FILLER);
  await tasteAsk(w, approval);
  return w;
}
const eightWaitsForTheFile = (w: World): Promise<void> => waitsFor(w, EIGHT, SEVEN, { row: TOTAL, pair: `${TOTAL}, which #${SEVEN}'s session changed` });

test(named(2), async () => {
  await eightWaitsForTheFile(await slotFreesOnceSevenChangedTheFile());

  const planted = await slotFreesOnceSevenChangedTheFile(PLANTS.linesOnly);
  await mustFail('a run that compares only the two lines', () => eightWaitsForTheFile(planted), [`#${EIGHT}`, TOTAL]);
}, 60 * MIN);
