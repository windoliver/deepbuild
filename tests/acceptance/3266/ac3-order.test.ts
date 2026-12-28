import { describe, it } from 'vitest';
import { ORDER, band, moves, of, order, ordersDoc } from './fixtures.ts';
import {
  TIMEOUT, claimId, claimOf, docId, motion, none, presented, reqId, run, scenarioOf, show, showBin, useFolders, verdict,
} from './helpers.ts';
import { heldFailures, missedFailures, rowOf, seconds } from './judges.ts';

const ID = 'AC3 #3266.c83b4f10';
const folder = useFolders();
const OVER: [string, string] = ['0s', '3s'];
const RIGHT = moves('right', band(200, 1e-3));
const squareThen = (rel: string) => motion('sq', OVER, [order(of('sq', RIGHT), of('ci', RIGHT), rel)]);
const [APART, EARLY] = [docId(1), docId(2)];
const claims = {
  [claimId(1)]: claimOf(APART, [{ id: reqId(1), check: squareThen('after') }]),
  [claimId(2)]: claimOf(EARLY, [{ id: reqId(2), check: squareThen('after') }, { id: reqId(3), check: squareThen('while') }]),
};

describe(`${ID} order reads each motion's stretch from its first change to its last`, () => {
  it(`${ID} with a circle moving over 0 s to 1 s and a square over 1 s to 2 s, square after circle holds; with the square starting at 0.8 s it fails naming an overlap of 0.2 s, and while holds`, () => {
    const calls = [show(APART, ordersDoc(ORDER.square)), show(EARLY, ordersDoc(ORDER.early)), verdict(claimId(1)), verdict(claimId(2))];
    const [a, b, apart, early] = run(showBin(), scenarioOf(folder(), [APART, EARLY], claims, calls));
    presented(a!, 'the circle then the square at 1 s');
    presented(b!, 'the circle then the square at 0.8 s');
    none(heldFailures(rowOf(apart!, reqId(1)), 1, 'the square from 1 s, square after circle'), 'square after circle holds');
    none(
      missedFailures(rowOf(early!, reqId(2)), { ids: ['sq'], words: [], numbers: [seconds(ORDER.overlap, 'an overlap of 0.2 s')] }, 'the square from 0.8 s, square after circle'),
      'with the square starting at 0.8 s, square after circle fails naming an overlap of 0.2 s',
    );
    none(heldFailures(rowOf(early!, reqId(3)), 1, 'the square from 0.8 s, square while circle'), 'with the square starting at 0.8 s, square while circle holds');
  }, TIMEOUT);
});
