import { describe, it } from 'vitest';
import { DOOR, doorDoc, toward } from './fixtures.ts';
import {
  TIMEOUT, claimId, claimOf, docId, motion, none, presented, reqId, run, scenarioOf, show, showBin, useFolders, verdict,
} from './helpers.ts';
import { amount, heldFailures, missedFailures, rowOf } from './judges.ts';

const ID = 'AC6 #3266.73236361';
const folder = useFolders();
const OVER: [string, string] = ['0s', '2s'];
const [TO, FROM] = [docId(1), docId(2)];
const claims = {
  [claimId(1)]: claimOf(TO, [{ id: reqId(1), check: motion('sq', OVER, [toward('door')]) }]),
  [claimId(2)]: claimOf(FROM, [{ id: reqId(2), check: motion('sq', OVER, [toward('door')]) }]),
};

describe(`${ID} moves toward reads the distance to the other item's centre at the start and the end`, () => {
  it(`${ID} moves toward door holds when the distance to the door's centre ends lower than it began, and fails naming both distances when it ends higher`, () => {
    const calls = [show(TO, doorDoc(true)), show(FROM, doorDoc(false)), verdict(claimId(1)), verdict(claimId(2))];
    const [a, b, to, from] = run(showBin(), scenarioOf(folder(), [TO, FROM], claims, calls));
    presented(a!, 'the square walking from 500 to 200 from the door');
    presented(b!, 'the square walking from 200 to 500 from the door');
    none(heldFailures(rowOf(to!, reqId(1)), 1, 'from 500 to 200 from the door, moves toward door'), 'moves toward door holds as the distance falls from 500 to 200');
    none(
      missedFailures(rowOf(from!, reqId(2)), { ids: ['sq'], words: [], numbers: [amount(DOOR.near, 'the 200 it began at', 1e-3), amount(DOOR.far, 'the 500 it ended at', 1e-3)] }, 'from 200 to 500 from the door, moves toward door'),
      'moves toward door fails naming both distances as the distance rises from 200 to 500',
    );
  }, TIMEOUT);
});
