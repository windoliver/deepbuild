import { describe, expect, it } from 'vitest';
import {
  CRITERIA, TIMEOUT, WASM32, answered, ask, before, fromBeforeTheChange, none, pileAndFlyer, prebuild, recordHere, referenceMac, shift,
  verifyGolden,
} from './helpers.ts';

prebuild();

const ID = CRITERIA[3];
const STEPS = 240;
const SHIFTED_AT = 120;

describe(`${ID} #2012's pile of twelve boxes and a ball keeps every one of its ${STEPS + 1} step hashes from before the change`, () => {
  it(`${ID} the pile's golden recorded on this Mac holds, step for step, the ${STEPS + 1} step hashes recorded on the build before the change, and a replay shifted one ulp at step ${SHIFTED_AT} is named by that first step`, () => {
    referenceMac();
    const was = before();
    const pile = pileAndFlyer();
    expect(was.pile.world, 'the hashes from before the change are of #2012\'s pile, document for document').toEqual(pile);
    expect([was.pile.steps, was.pile.step_hashes.length], `they are the ${STEPS + 1} step hashes of its ${STEPS} steps`).toEqual([STEPS, STEPS + 1]);
    const golden = recordHere(pile, STEPS, [WASM32]);
    none(fromBeforeTheChange(golden['step_hashes'], was.pile.step_hashes, '#2012\'s pile'), 'the pile keeps every step hash from before the change');
    const [shifted] = ask([verifyGolden(golden, pile, STEPS, { shift: shift(SHIFTED_AT, 'ball', 'linear.x') })], { where: 'this Mac' });
    const named = fromBeforeTheChange(answered(shifted, 'the shifted replay')['step_hashes'], was.pile.step_hashes, 'the pile shifted one ulp');
    expect(named[0] ?? '', `a difference fails, naming the first step: a replay shifted at step ${SHIFTED_AT} is named there`).toContain(`step ${SHIFTED_AT} hashes`);
  }, TIMEOUT);
});
