import { describe, it } from 'vitest';
import { openActBackFailures, playStack, restoreFailures } from './criteria.ts';
import { AC, DEVICES, TIMEOUT, failsNaming, hubOnce } from './helpers.ts';
import { HUD_CONTROLS } from './shell.ts';

const escapes = hubOnce({ plant: 'focus-escapes-modal' });
const resets = hubOnce({ plant: 'focus-resets-on-back' });

describe(`${AC[4]} the planted modal stacks fail their criteria`, () => {
  it(`${AC[4]} a stack whose first pad input on Inventory focuses the HUD behind it fails criterion 1 with the pad, naming inventory and the HUD control`, async () => {
    const run = await playStack(await escapes(), 'moves', ['pad']);
    failsNaming(openActBackFailures(run, ['pad']), 'shell.focus', [['inventory'], HUD_CONTROLS], 'focus-escapes-modal with the pad');
  }, TIMEOUT);

  it(`${AC[4]} a stack that leaves focus on the first control when a layer closes fails criterion 2, naming slot_37`, async () => {
    const run = await playStack(await resets(), 'moves', DEVICES);
    failsNaming(restoreFailures(run, DEVICES), 'shell.focus', [['slot_37']], 'focus-resets-on-back');
  }, TIMEOUT);
});
