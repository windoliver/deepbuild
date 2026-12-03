import { describe, expect, it } from 'vitest';
import { BACK, band, moves, thereAndBackDoc } from './fixtures.ts';
import {
  PLANTED, TIMEOUT, claimId, claimOf, docId, motion, none, presented, reqId, run, scenarioOf, show, showBin, useFolders, verdict,
} from './helpers.ts';
import { rowOf, thereAndBackFailures, type Row } from './judges.ts';

const ID = 'AC4 #3266.abd89e97';
const folder = useFolders();
const [DOC, CLAIM, REQ] = [docId(1), claimId(1), reqId(1)];
const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: motion('sq', ['0s', '2s'], [moves('right', band(BACK.peak, 1e-3))]) }]) };
const WHAT = 'the square that moves right 400 and back';

function judged(planted?: string): Row | null {
  const [shown, verdictOn] = run(showBin(), scenarioOf(folder(), [DOC], claims, [show(DOC, thereAndBackDoc()), verdict(CLAIM)], planted));
  presented(shown!, WHAT);
  return rowOf(verdictOn!, REQ);
}

describe(`${ID} a there-and-back move reads its net change, with the peak beside it`, () => {
  it(`${ID} an item that moves right 400 and back reads no net move and a peak of 400, and moves right fails; a planted check that reads the span's start and middle passes moves right and fails this test`, () => {
    none(thereAndBackFailures(judged(), BACK.peak, 'right', WHAT), 'the there-and-back move reads no net move, a peak of 400, and moves right fails');
    const planted = judged(PLANTED.startAndMiddle);
    expect(planted?.result, `${PLANTED.startAndMiddle} passes moves right`).toBe('PASS');
    expect(thereAndBackFailures(planted, BACK.peak, 'right', WHAT), `${PLANTED.startAndMiddle} fails this test`).not.toEqual([]);
  }, TIMEOUT);
});
