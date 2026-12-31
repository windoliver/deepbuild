import { describe, expect, it } from 'vitest';
import { HERO, JUMP, PUSH, TIMEOUT, brief, readOnePress, rowOf, useDeepShow, useScratch, whyOf } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

const PRESS_STEP = 30;

describe('#6519.9eb502f4: one entry deriving a jump on a body in the air and a push on the same body reads each input on its own', () => {
  it('#6519.9eb502f4 the fixture holds the body in the air at the press: the same press deriving only the jump reads it applied false with not_grounded', () => {
    const read = readOnePress(bin(), scratch(), false, PRESS_STEP);
    const jump = rowOf(read, JUMP);
    expect(jump, `the press derives the jump on ${HERO}: ${brief(read.inputs, 600)}`).toBeDefined();
    expect(jump!['applied'], `the jump alone on ${HERO} in the air is not applied: ${brief(jump, 400)}`).toBe(false);
    expect(whyOf(jump!), `the jump alone reads not_grounded: ${brief(jump, 400)}`).toBe('not_grounded');
  }, TIMEOUT);

  it('#6519.9eb502f4 the press deriving a jump and a push on the airborne body reads the jump applied false with not_grounded and the push applied true', () => {
    const read = readOnePress(bin(), scratch(), true, PRESS_STEP);
    const jump = rowOf(read, JUMP);
    const push = rowOf(read, PUSH);
    expect(jump, `the press derives the jump on ${HERO}: ${brief(read.inputs, 600)}`).toBeDefined();
    expect(push, `the press derives the push on ${HERO}: ${brief(read.inputs, 600)}`).toBeDefined();
    expect(push!['applied'], `the push on ${HERO} applies: ${brief(push, 400)}`).toBe(true);
    expect(read.changed.some((c) => typeof c['path'] === 'string' && c['path'].includes(HERO)), `what changed names ${HERO}: ${brief(read.changed, 600)}`).toBe(true);
    expect(jump!['applied'], `the jump on ${HERO} in the air is not applied though the push from the same entry moved it: ${brief(jump, 400)}`).toBe(false);
    expect(whyOf(jump!), `the jump reads not_grounded: ${brief(jump, 400)}`).toBe('not_grounded');
  }, TIMEOUT);
});
