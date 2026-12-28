import { describe, it } from 'vitest';
import { openActBackFailures, playStack } from './criteria.ts';
import { AC, DEVICES, TIMEOUT, hubOnce, none } from './helpers.ts';

const hub = hubOnce();

describe(`${AC[1]} a 3-deep modal stack over the HUD played with each device alone`, () => {
  it(`${AC[1]} keys, a pad and touches each open Inventory, Item Inspect from slot 37 and Confirm Drop, act, back out to the HUD and end on one full-state hash`, async () => {
    const run = await playStack(await hub(), 'moves', DEVICES);
    none(openActBackFailures(run, DEVICES), 'the open, act and back-out journey with keys, a pad and touches');
  }, TIMEOUT);
});
