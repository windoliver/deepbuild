import { describe, expect, it } from 'vitest';
import { arabicRunFailures, noteDocument, PLANT_NO_ARABIC_FALLBACK, Replica, TAG, thirdLineRegions, useDrive } from './helpers.ts';

useDrive();

async function arabicRunFailuresOnReplica(plant?: string): Promise<string[]> {
  const r = await Replica.launch(plant);
  await r.showNoteOnItsPage();
  const regions = await thirdLineRegions(r, noteDocument());
  const picture = await r.windowScreenshot();
  return arabicRunFailures(picture, regions);
}

describe(`${TAG.ac1} AC1: the note's Arabic run draws in Noto Sans Arabic glyphs, with no missing-glyph box`, () => {
  it('the replica\'s screenshot of #1498\'s note shows ريال سعودي in "Paid in ريال سعودي and USD by March" as Arabic ink with no missing-glyph box', async () => {
    expect(await arabicRunFailuresOnReplica()).toEqual([]);
  });
});

describe(`${TAG.ac2} AC2: the same check fails on a program whose fallback list leaves out the Arabic face`, () => {
  it(`the Arabic-run check fails on the planted replica ${PLANT_NO_ARABIC_FALLBACK}`, async () => {
    const failures = await arabicRunFailuresOnReplica(PLANT_NO_ARABIC_FALLBACK);
    expect(failures.length, `the check passed the planted replica: ${JSON.stringify(failures)}`).toBeGreaterThan(0);
  });
});
