import { describe, it } from 'vitest';
import { LAYOUT_SIZES, layoutFailuresOf, playStack, restoreFailures } from './criteria.ts';
import { AC, DEVICES, TIMEOUT, hubOnce, none } from './helpers.ts';

const hub = hubOnce();

describe(`${AC[2]} closing a modal layer restores the control that opened it, and every modal layer is laid out`, () => {
  it(`${AC[2]} closing Confirm Drop focuses drop_button and closing Item Inspect focuses slot_37, not slot 0, with keys, a pad and touches`, async () => {
    const run = await playStack(await hub(), 'moves', DEVICES);
    none(restoreFailures(run, DEVICES), 'focus on the rows where Confirm Drop and Item Inspect close');
  }, TIMEOUT);

  it(`${AC[2]} the layout journey passes Inventory, Item Inspect and Confirm Drop at 1512 × 982 and 2400 × 1080 with each labelled control's contrast at least 4.5:1`, async () => {
    none(await layoutFailuresOf(await hub(), LAYOUT_SIZES), 'every modal layer under the layout journey');
  }, TIMEOUT);
});
