import { describe, it } from 'vitest';
import { focusTrapFailures, ninthLayerFailures } from './criteria.ts';
import { AC, TIMEOUT, hubOnce, none } from './helpers.ts';

const hub = hubOnce();

describe(`${AC[3]} the modal stack's refusals`, () => {
  it(`${AC[3]} an activation that would open a 9th nested modal layer is refused with ui.modal_depth and leaves 8 layers open`, async () => {
    none(await ninthLayerFailures(await hub()), 'a ninth layer of the deep modal');
  }, TIMEOUT);

  it(`${AC[3]} a modal screen with no control that can take focus and back none is refused at check with ui.focus_trap before any step`, async () => {
    none(await focusTrapFailures(await hub()), 'the stuck modal screen');
  }, TIMEOUT);
});
