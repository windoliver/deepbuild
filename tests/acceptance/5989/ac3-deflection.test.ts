import { describe, expect, it } from 'vitest';
import { AC, IGNORES_DEFLECT, TAIL_TURN, TIMEOUT, caughtNaming, fmt, prebuild, tailFailures, tailTurn } from './helpers.ts';

prebuild();

const ID = AC[3];

describe(`${ID} a tail wing 4 m behind the centre of a body free only to turn about X`, () => {
  it(`${ID} deflected 10° by a set entry it turns the body at 0.817°/s about X after one step, within 1%`, () => {
    expect(fmt(TAIL_TURN, 3), 'the issue\'s number').toBe('0.817');
    expect(tailFailures(tailTurn()), 'the tail\'s turn').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted wing that ignores deflect (${IGNORES_DEFLECT}) reads 0 and fails, naming the input`, () => {
    const turn = tailTurn(IGNORES_DEFLECT);
    expect(Math.abs(turn), 'the planted wing\'s turn, °/s').toBeLessThan(1e-6);
    caughtNaming(tailFailures(turn), /^elevator: a set of tail's deflect/, IGNORES_DEFLECT);
  }, TIMEOUT);
});
