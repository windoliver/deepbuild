import { describe, expect, it } from 'vitest';
import {
  CRITERIA, TIMEOUT, admittedErrors, ask, bakeCall, breaksOf, caught, checkCall, doc, none, prebuild, restingBlockWorld, rowBond, type Row,
} from './helpers.ts';

prebuild();
const ID = CRITERIA[14];
const STEPS = 72_000;

const brokenBonds = (rows: Row[]): string[] => rows.map((r) => `the bond ${rowBond(r)} breaks at step ${r.step}`);

describe(`${ID} a 1 kg block resting 72,000 steps on a beam whose bonds hold twice its weight keeps every bond; a planted accumulator breaks it within 3 steps`, () => {
  it(`${ID} under load: contact the beam keeps every bond for 72,000 steps under the resting block`, () => {
    const w = doc(restingBlockWorld());
    const [checked, baked] = ask([checkCall(w), bakeCall(w, STEPS, { every: STEPS })]);
    none(admittedErrors(checked, 'the block on the beam'), 'the world is admitted');
    none(brokenBonds(breaksOf(baked, 'the block on the beam')), 'the beam keeps every bond');
  }, TIMEOUT);

  it(`${ID} the planted accumulator, bond_load_carried, breaks the beam within 3 steps and the judge fails it naming the bond`, () => {
    const [baked] = ask([bakeCall(doc(restingBlockWorld()), 240, { every: 240 })], { planted: 'bond_load_carried' });
    const breaks = breaksOf(baked, 'the block on the beam under bond_load_carried');
    const failures = brokenBonds(breaks);
    caught(failures, 'the judge of a kept beam');
    expect(Math.min(...breaks.map((r) => r.step)), `the carried load breaks the beam within 3 steps: ${failures[0]}`).toBeLessThanOrEqual(3);
    expect(failures[0], 'the failure names the bond').toMatch(/the bond piece_\d{4} \| piece_\d{4} breaks/);
  }, TIMEOUT);
});
