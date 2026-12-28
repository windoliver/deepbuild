import { test } from 'vitest';
import { mustFail } from '../1332/helpers.ts';
import { claimWaitingForChecks, letWait, MIN, must, named, openShop, PLANT, plantListed, startsNothingPastTheBound, takeBothCheckSlots, WAITED_MIN } from './helpers.ts';

test(named(2), async () => {
  const unplanted = await openShop();
  const freeTheSlots = await takeBothCheckSlots(unplanted);
  await letWait(unplanted, (await claimWaitingForChecks(unplanted)).heldAt, WAITED_MIN * MIN);
  freeTheSlots();
  must(plantListed(), `packages/hub/src/plant.ts lists no planted work run ${PLANT}, so no hub starts with DEEP_HUB_PLANT=${PLANT}`);
  const w = await openShop(PLANT);
  await takeBothCheckSlots(w);
  const waiting = await claimWaitingForChecks(w);
  await mustFail(`the planted work run (DEEP_HUB_PLANT=${PLANT})`, () => startsNothingPastTheBound(w, waiting), [waiting.claim, `${WAITED_MIN} min`]);
}, 40 * MIN);
