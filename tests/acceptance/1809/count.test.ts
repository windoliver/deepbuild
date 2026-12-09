import { describe, expect, it } from 'vitest';
import { App, binaryFor, CHOICE_ASK, ID, MIN, PLANT, plantedEnv, realWorld, settled, TASTE_ASK, titleFailures, useCleanup, type Plant } from './helpers.ts';

useCleanup();

async function deniedTitleFailures(plant: Plant | null): Promise<{ failures: string[]; title: string | null }> {
  const real = await realWorld([TASTE_ASK, CHOICE_ASK]);
  const app = await App.launch(real.world.home, await binaryFor(plant), plantedEnv(plant, 'denied'));
  try {
    const seen: { title: string | null } = { title: null };
    const failures = await settled(async () => {
      const item = await app.item();
      seen.title = item?.title ?? null;
      return titleFailures(item, 2);
    }, 30_000);
    return { failures, title: seen.title };
  } finally {
    await app.stop();
  }
}

describe(`AC1 ${ID.count} With notifications denied and two asks open, the item's title holds 2`, () => {
  it(`${ID.count} the status item's title, read through the accessibility tree with notifications denied and two asks open, holds 2`, async () => {
    const { failures } = await deniedTitleFailures(null);
    expect(failures).toEqual([]);
  }, 30 * MIN);

  it(`${ID.count} the planted app whose notice takes the count's place (${PLANT.countGivesWayToNotice}) fails, naming the title`, async () => {
    const { failures, title } = await deniedTitleFailures(PLANT.countGivesWayToNotice);
    expect(failures, `the planted app's title read ${JSON.stringify(title)} and passed`).toEqual([expect.stringMatching(/status item's title reads .* doesn't hold the count 2/)]);
  }, 30 * MIN);
});
