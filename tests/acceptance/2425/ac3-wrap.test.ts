import { describe, it } from 'vitest';
import { AC, PLANTS, TIMEOUT, failsNaming, loopRun, none } from './helpers.ts';

describe(`${AC[3]} a looping flipbook's wrap is held like any other pair`, () => {
  it(`${AC[3]} the looping 12-frame clip, a glint running down the legs and each shirt band flashing past the hold once, changes from frame.11 to frame.0 within the range of the other pairs, and made_by.hold counts the wrap among fewer changes held than alone`, async () => {
    none((await loopRun()).problems, 'the looping clip');
  }, TIMEOUT);

  it(`${AC[3]} planted ${PLANTS.cold} snaps frame.0 on its own with no warm-up run, shows more changes at the wrap than at any other pair and fails naming the wrap`, async () => {
    failsNaming((await loopRun(PLANTS.cold)).problems, /^the wrap from frame\.11 to frame\.0 changes \d+ pixels, more than any other pair/, `the looping clip under ${PLANTS.cold}`);
  }, TIMEOUT);
});
