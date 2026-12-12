import { describe, expect, it } from 'vitest';
import { bestShare, opaqueCount, resultOf, tenthTaller } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, failsNaming, none, ranEdit, refusal, show } from './helpers.ts';

async function lost(plant?: string): Promise<string[]> {
  const e = tenthTaller();
  expect([bestShare(e.source, resultOf(e), e.room, e.key), opaqueCount(e.source)], "the fixture: the figure redrawn a tenth taller, 62% of the source's cells equal at the best place").toEqual([0.62, 608]);
  const ran = await ranEdit(e, { plant, asked: { change: 'raise the sword over the head' } });
  console.log(`${AC[2]}: ${show(ran.r.value, 600)}`);
  return refusal(ran, 'drawing.edit_lost', /(?<![\d.])0\.62(?!\d)/);
}

describe(`${AC[2]} a result whose figure came back a tenth taller is refused as lost`, () => {
  it(`${AC[2]} the recorded result whose figure came back a tenth taller, with 62% of the source's cells equal, is refused with drawing.edit_lost naming 0.62, and no asset is stored that an item can name`, async () => {
    none(await lost(), 'the lost edit');
  }, TIMEOUT);

  it(`${AC[2]} planted ${PLANTS.takesLost} takes the lost result anyway, stores a frame and fails the fixture`, async () => {
    const failures = await lost(PLANTS.takesLost);
    failsNaming(failures, /^the edit isn't refused/, PLANTS.takesLost);
    failsNaming(failures, /^the run stores frame\.0/, PLANTS.takesLost);
  }, TIMEOUT);
});
