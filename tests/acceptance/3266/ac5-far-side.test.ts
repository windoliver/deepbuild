import { describe, expect, it } from 'vitest';
import { CAR, carDoc, moves } from './fixtures.ts';
import {
  PLANTED, TIMEOUT, claimId, claimOf, docId, motion, none, presented, reqId, run, scenarioOf, show, showBin, useFolders, verdict,
} from './helpers.ts';
import { heldFailures, missedFailures, rowOf, type Row } from './judges.ts';

const ID = 'AC5 #3266.d7790cf1';
const folder = useFolders();
const [DOC, CLAIM, REQ] = [docId(1), claimId(1), reqId(1)];
const claims = { [CLAIM]: claimOf(DOC, [{ id: REQ, check: motion('car', ['0s', '2s'], [moves('left', [1e-6, 1e9])]) }]) };
const WHAT = `the car along +x in shot ${CAR.shot}, seen from z = −10 looking along +z`;

function judged(planted?: string): Row | null {
  const [shown, verdictOn] = run(showBin(), scenarioOf(folder(), [DOC], claims, [show(DOC, carDoc()), verdict(CLAIM)], planted));
  presented(shown!, WHAT);
  return rowOf(verdictOn!, REQ);
}

describe(`${ID} a move's direction is read as the shot's camera projects it`, () => {
  it(`${ID} a car driving along +x seen by a camera at z = −10 looking along +z reads moves left; a planted check that reads the world axis reads right and fails, naming the shot`, () => {
    none(heldFailures(judged(), 1, WHAT), 'the car reads moves left as the far-side camera sees it');
    const planted = judged(PLANTED.worldAxis);
    none(missedFailures(planted, { ids: ['car'], words: ['right'], numbers: [] }, `${PLANTED.worldAxis}: ${WHAT}`), `${PLANTED.worldAxis} reads right`);
    const failures = heldFailures(planted, 1, WHAT);
    expect(failures, `${PLANTED.worldAxis} fails this test`).not.toEqual([]);
    expect(failures.filter((f) => !f.includes(CAR.shot)), `each failure names the shot: ${failures.join('; ')}`).toEqual([]);
  }, TIMEOUT);
});
