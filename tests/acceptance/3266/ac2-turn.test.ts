import { describe, it } from 'vitest';
import { TURN, band, growDoc, grows, turnDoc, turns } from './fixtures.ts';
import {
  TIMEOUT, claimId, claimOf, docId, motion, none, presented, reqId, run, scenarioOf, show, showBin, useFolders, verdict,
} from './helpers.ts';
import { amount, heldFailures, missedFailures, rowOf } from './judges.ts';

const ID = 'AC2 #3266.170ffeb7';
const folder = useFolders();
const OVER: [string, string] = ['0s', '2s'];
const DEG = band(TURN.deg, 1e-3);
const [CW, MIRROR, GROW] = [docId(1), docId(2), docId(3)];
const claims = {
  [claimId(1)]: claimOf(CW, [
    { id: reqId(1), check: motion('sq', OVER, [turns('cw', DEG)]) },
    { id: reqId(2), check: motion('sq', OVER, [turns('ccw', DEG)]) },
  ]),
  [claimId(2)]: claimOf(MIRROR, [
    { id: reqId(3), check: motion('sq', OVER, [turns('ccw', DEG)]) },
    { id: reqId(4), check: motion('sq', OVER, [turns('cw', DEG)]) },
  ]),
  [claimId(3)]: claimOf(GROW, [{ id: reqId(5), check: motion('sq', OVER, [grows(band(TURN.scale, 1e-6))]) }]),
};

describe(`${ID} turns read their direction as drawn, and a scale reads grows`, () => {
  it(`${ID} a turn from 0° to 90° clockwise as drawn reads turns cw 90, its mirror reads ccw, and a scale from 1 to 1.5 reads grows by 1.5`, () => {
    const calls = [show(CW, turnDoc(TURN.deg)), show(MIRROR, turnDoc(-TURN.deg)), show(GROW, growDoc()), verdict(claimId(1)), verdict(claimId(2)), verdict(claimId(3))];
    const [a, b, c, cw, mirror, grown] = run(showBin(), scenarioOf(folder(), [CW, MIRROR, GROW], claims, calls));
    presented(a!, 'the square turned 90° clockwise');
    presented(b!, 'the square turned 90° counterclockwise');
    presented(c!, 'the square grown to 1.5');
    const ninety = amount(TURN.deg, 'the 90° it turned', 1e-3);
    none(heldFailures(rowOf(cw!, reqId(1)), 1, 'the clockwise turn, turns cw 90'), 'the clockwise turn reads turns cw 90');
    none(missedFailures(rowOf(cw!, reqId(2)), { ids: ['sq'], words: ['cw'], numbers: [ninety] }, 'the clockwise turn, turns ccw'), 'the clockwise turn misses ccw, naming cw and 90');
    none(heldFailures(rowOf(mirror!, reqId(3)), 1, 'the mirrored turn, turns ccw 90'), 'the mirrored turn reads turns ccw 90');
    none(missedFailures(rowOf(mirror!, reqId(4)), { ids: ['sq'], words: ['ccw'], numbers: [ninety] }, 'the mirrored turn, turns cw'), 'the mirrored turn misses cw, naming ccw and 90');
    none(heldFailures(rowOf(grown!, reqId(5)), 1, 'the scale from 1 to 1.5, grows by 1.5'), 'a scale from 1 to 1.5 reads grows by 1.5');
  }, TIMEOUT);
});
