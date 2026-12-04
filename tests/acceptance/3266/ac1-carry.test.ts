import { describe, expect, it } from 'vitest';
import { CARRY, band, carryByChannel, carryByCue, carryByDriver, moves } from './fixtures.ts';
import {
  TIMEOUT, claimId, claimOf, docId, motion, none, presented, reqId, run, scenarioOf, show, showBin, useFolders, verdict,
} from './helpers.ts';
import { amount, heldFailures, missedFailures, resultsHash, rowOf } from './judges.ts';

const ID = 'AC1 #3266.1145fd97';
const folder = useFolders();
const OVER: [string, string] = ['0s', '2s'];
const WAYS = [['a cue', carryByCue()], ['a channel', carryByChannel()], ['a driver', carryByDriver()]] as const;
const RIGHT = (k: number): string => reqId(2 * k + 1);
const LEFT = (k: number): string => reqId(2 * k + 2);
const claims = Object.fromEntries(WAYS.map((_, k) => [claimId(k + 1), claimOf(docId(k + 1), [
  { id: RIGHT(k), check: motion('sq', OVER, [moves('right', band(CARRY.by, 1e-3))]) },
  { id: LEFT(k), check: motion('sq', OVER, [moves('left', band(CARRY.by, 1e-3))]) },
])]));

describe(`${ID} a square carried right reads moves right by 400 whatever wrote the motion`, () => {
  it(`${ID} a square carried from x = 200 to 600 over 1 s reads moves right by 400, an expectation of left fails film.motion_missed naming right and 400, and a cue, a channel and a driver give results equal by hash`, () => {
    const calls = [...WAYS.map(([, d], k) => show(docId(k + 1), d)), ...WAYS.map((_, k) => verdict(claimId(k + 1)))];
    const replies = run(showBin(), scenarioOf(folder(), WAYS.map((_, k) => docId(k + 1)), claims, calls));
    const hashes: (string | null)[] = [];
    WAYS.forEach(([way], k) => {
      presented(replies[k]!, `the square carried by ${way}`);
      const judged = replies[WAYS.length + k]!;
      const right = rowOf(judged, RIGHT(k));
      none(heldFailures(right, 1, `carried by ${way}, moves right by 400`), `carried by ${way}, the square reads moves right by 400`);
      none(
        missedFailures(rowOf(judged, LEFT(k)), { ids: ['sq'], words: ['right'], numbers: [amount(CARRY.by, 'the 400 it moved', 1e-3)] }, `carried by ${way}, moves left`),
        `carried by ${way}, an expectation of left fails film.motion_missed naming right and 400`,
      );
      hashes.push(resultsHash(right));
    });
    expect(hashes[0], 'the cue\'s results are there to hash').not.toBeNull();
    expect(new Set(hashes).size, `the cue, the channel and the driver give equal results by hash: ${hashes.join(', ')}`).toBe(1);
  }, TIMEOUT);
});
