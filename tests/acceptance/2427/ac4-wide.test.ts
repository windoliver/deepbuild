import { describe, expect, it } from 'vitest';
import { SMALL_BOX, bestShare, mostlyChanged, opaqueCount, resultOf } from './fixtures.ts';
import { AC, PLANTS, TIMEOUT, failsNaming, none, ranEdit, refusal, show } from './helpers.ts';

async function wide(plant?: string): Promise<string[]> {
  const e = mostlyChanged();
  const changed = e.source.cells.reduce((n, c, i) => n + (c !== -1 && e.drawn.cells[i] !== c ? 1 : 0), 0);
  expect([bestShare(e.source, resultOf(e), e.room, e.key), changed / opaqueCount(e.source)], "the fixture: 97% of the source's cells come back equal, and 60% of its opaque cells changed").toEqual([0.97, 0.6]);
  const ran = await ranEdit(e, { plant, asked: { change: 'give the figure a new coat', region: SMALL_BOX } });
  console.log(`${AC[4]}: ${show(ran.r.value, 600)}`);
  return refusal(ran, 'drawing.edit_wide', /(?<![\d.])0\.60?(?!\d)/);
}

describe(`${AC[4]} an edit that changes more than half the source is refused as wide`, () => {
  it(`${AC[4]} the recorded result that changed 60% of the source's opaque cells is refused with drawing.edit_wide naming the share, and stores nothing`, async () => {
    none(await wide(), 'the wide edit');
  }, TIMEOUT);

  it(`${AC[4]} planted ${PLANTS.takesWide} stores the region that changes 60% of the source anyway and fails the fixture`, async () => {
    const failures = await wide(PLANTS.takesWide);
    failsNaming(failures, /^the edit isn't refused/, PLANTS.takesWide);
    failsNaming(failures, /^the run stores frame\.0/, PLANTS.takesWide);
  }, TIMEOUT);
});
