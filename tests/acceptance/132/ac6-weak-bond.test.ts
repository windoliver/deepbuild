import { describe, expect, it } from 'vitest';
import {
  BEAM_PIECES, CRITERIA, TIMEOUT, admittedErrors, ask, bakeCall, bondKey, bondsBroken, breaksOf, checkCall, doc, firstBreak, none, notchedBeamAsset, pieceName,
  prebuild, rowBond, struckBeamWorld,
} from './helpers.ts';

prebuild();
const ID = CRITERIA[6];
const STEPS = 240;
const FIFTH = bondKey(pieceName(4), pieceName(5));
const STRUCK = pieceName(BEAM_PIECES - 1);

describe(`${ID} a 10-piece beam struck at its free end snaps first at its weak fifth bond under stress loading, and only where the strike loads under contact loading`, () => {
  it(`${ID} under load: stress the fifth bond, a third of the others' strength, breaks first and alone`, () => {
    const f = notchedBeamAsset();
    expect([f.pieces.length, f.bonds.length], 'the fracture job cuts the beam into 10 pieces joined by 9 bonds').toEqual([10, 9]);
    expect(f.bonds.map(([a, b]) => bondKey(a, b))[4], 'the asset\'s fifth bond joins pieces 4 and 5').toBe(FIFTH);
    const w = doc(struckBeamWorld('stress'));
    const [checked, baked] = ask([checkCall(w), bakeCall(w, STEPS, { every: STEPS })]);
    none(admittedErrors(checked, 'the stress-loaded beam'), 'the world is admitted');
    const breaks = breaksOf(baked, 'the stress-loaded beam');
    none(bondsBroken(breaks, f, 'beam', 'the stress-loaded beam'), 'each break names a bond of the beam, once');
    const first = firstBreak(breaks, 'the struck beam under stress loading');
    expect(breaks.filter((r) => r.step === first).map(rowBond), `at step ${first}, the first break, only the fifth bond breaks`).toEqual([FIFTH]);
  }, TIMEOUT);

  it(`${ID} under load: contact no bond breaks except those of the struck end piece`, () => {
    const f = notchedBeamAsset();
    const w = doc(struckBeamWorld('contact'));
    const [baked] = ask([bakeCall(w, STEPS, { every: STEPS })]);
    const breaks = breaksOf(baked, 'the contact-loaded beam');
    none(bondsBroken(breaks, f, 'beam', 'the contact-loaded beam'), 'each break names a bond of the beam, once');
    none(breaks.filter((r) => !rowBond(r).split(' | ').includes(STRUCK)).map((r) => `step ${r.step}: ${rowBond(r)} breaks`), `only bonds of ${STRUCK}, the struck piece, break`);
  }, TIMEOUT);
});
