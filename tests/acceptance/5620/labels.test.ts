import { describe, expect, it } from 'vitest';
import { TIMEOUT, type JsonObject } from '../190/helpers.ts';
import { brokenOut, derivedOf } from '../3607-redraft-a/helpers.ts';
import { once, useTemp } from '../535/helpers.ts';
import {
  AC, DOC, OPEN, SWITCH, SWITCH_LABEL, circuit3Ref, expectCircuit3OnDisk, lampDoc, lampProgram, misread, reboundAsCurrentTimesResistance, showLabels,
} from './helpers.ts';

const temp = useTemp();
const built = once(() => ({ ...circuit3Ref(), program: lampProgram() }));
const lamp = (id: string): JsonObject => lampDoc(id, built().program, built().ref);
const shownOnCircuit3 = (doc: JsonObject, what: string) => showLabels(doc, [built().program.bytes, built().library], temp(), what);
const clean = once(() => shownOnCircuit3(lamp(DOC(1)), 'the lamp circuit\'s diagram on circuit@3'));

describe(`${AC[1]} ${AC[2]} the v labels of the lamp circuit's switch and source`, () => {
  it(`${AC[1]} on the lamp circuit at 100 steps a second, the switch's v label reads 230 V while it is open and 0 V once it is closed, and the source's reads 230 V throughout`, () => {
    expectCircuit3OnDisk();
    expect(misread(clean().texts), 'each v label beside the switch and the source that reads other than 230 V open, 0 V across the closed switch and 230 V across the source').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} the switch's v label rebound as i_rms × r of its part fails the first criterion's assertion, reading 0 V across the open switch`, () => {
    expectCircuit3OnDisk();
    const plant = brokenOut(lamp(DOC(2)), derivedOf(clean().shown, 'the lamp circuit\'s diagram'), { [SWITCH_LABEL]: reboundAsCurrentTimesResistance(SWITCH) });
    const { texts } = shownOnCircuit3(plant, 'the diagram with the switch\'s v label rebound as i_rms × r');
    expect(misread(texts), 'the first criterion\'s assertion lists the switch\'s label reading 0 V at each step it is open').toEqual(expect.arrayContaining(OPEN.map((k) => [SWITCH_LABEL, k, '0 V'])));
  }, TIMEOUT);
});
