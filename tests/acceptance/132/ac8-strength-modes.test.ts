import { describe, expect, it } from 'vitest';
import { CRITERIA, MPA, TIMEOUT, admittedErrors, ask, bakeCall, barAsset, barWorld, bondKey, breaksOf, checkCall, doc, none, pieceName, prebuild, rowBond } from './helpers.ts';

prebuild();
const ID = CRITERIA[8];
const STEPS = 240;
const MODES = { tension: 1 * MPA, compression: 10 * MPA, shear: 10 * MPA };
const BOND = bondKey(pieceName(0), pieceName(1));

describe(`${ID} under stress loading a bond breaks past its own mode's strength, and one number sets all three modes`, () => {
  it(`${ID} a bond of tension 1 MPa and compression 10 MPa breaks pulled at 1.1 MPa and holds pushed at 5 MPa; one strength of 1 MPa breaks pushed at 5 MPa`, () => {
    expect(barAsset().bonds.map(([a, b]) => bondKey(a, b)), 'the bar is two pieces joined by one bond').toEqual([BOND]);
    const cases = [
      { name: 'pulled at 1.1 MPa against tension 1 MPa', world: barWorld(true, 1.1 * MPA, MODES), breaks: true },
      { name: 'pushed at 5 MPa against compression 10 MPa', world: barWorld(false, 5 * MPA, MODES), breaks: false },
      { name: 'pushed at 5 MPa against one strength of 1 MPa', world: barWorld(false, 5 * MPA, 1 * MPA), breaks: true },
    ];
    const replies = ask(cases.flatMap((c) => [checkCall(doc(c.world)), bakeCall(doc(c.world), STEPS, { every: STEPS })]));
    const failures = cases.flatMap((c, i) => {
      const errors = admittedErrors(replies[2 * i], c.name);
      if (errors.length) return [`${c.name}: refused: ${errors.join('; ')}`];
      const broke = breaksOf(replies[2 * i + 1], c.name).map(rowBond);
      return JSON.stringify(broke) === JSON.stringify(c.breaks ? [BOND] : []) ? [] : [`${c.name}: the bond ${c.breaks ? 'should break once' : 'should hold'}, breaks ${JSON.stringify(broke)}`];
    });
    none(failures, 'each bond breaks or holds by its mode\'s strength');
  }, TIMEOUT);
});
