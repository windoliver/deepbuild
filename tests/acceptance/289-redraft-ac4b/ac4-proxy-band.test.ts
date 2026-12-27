import { describe, it } from 'vitest';
import { BENDING } from './fixtures.ts';
import { AC4, PLANT, TIMEOUT, drawnBandProblems, failsNaming, none, requireMetal, shownBandProblems, useBin, useDir } from './helpers.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();

describe(`${AC4} a proxy band on an item that bends`, () => {
  it(`${AC4} a proxy band on a skinned item and one on a morphed item are each refused by view3d and by deep_show, naming the item, and the same items without the band are drawn and presented`, () => {
    requireMetal();
    none(BENDING.flatMap((b) => [...drawnBandProblems(gpu(), dir(), b), ...shownBandProblems(show(), dir(), b)]), 'the proxy bands on the skinned and the morphed item');
  }, TIMEOUT);

  it(`${AC4} the planted twin ${PLANT} draws the skinned and the morphed item's posed proxy the same straight and bent and fails, naming each item`, () => {
    requireMetal();
    failsNaming(BENDING.flatMap((b) => drawnBandProblems(gpu(), dir(), b, PLANT)), BENDING.map((b) => `${b.item}: view3d admits the proxy band and draws a posed proxy that doesn't bend`), `--planted ${PLANT}`);
  }, TIMEOUT);
});
