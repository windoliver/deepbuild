import { describe, expect, it } from 'vitest';
import { App, askAt, binaryFor, CHOICE_ASK, closedWindowFailures, doorFailure, plantedEnv, realWorld, settled, TASTE_ASK, titleFailures, useCleanup, type Plant } from '../1809/helpers.ts';
import { ID, MIN, PLANT } from './helpers.ts';

useCleanup();

async function deniedCountAndClickFailures(plant: Plant | null): Promise<{ title: string[]; click: string[] }> {
  const real = await realWorld([TASTE_ASK, CHOICE_ASK]);
  const app = await App.launch(real.world.home, await binaryFor(plant), plantedEnv(plant, 'denied'));
  try {
    const title = await settled(async () => titleFailures(await app.item(), 2), 30_000);
    const closing = await closedWindowFailures(app);
    if (closing.length) return { title, click: closing };
    const opened = await doorFailure(app, 'a click on the count', askAt(real.asks[0]!.handle));
    return { title, click: opened ? [opened] : [] };
  } finally {
    await app.stop();
  }
}

describe(`AC3 ${ID.menubar} With macOS notifications disabled the menu bar shows the exact open ask count, and a click on it opens the window on the first open ask`, () => {
  it(`${ID.menubar} with notifications denied and two asks open, the status item's title holds 2, and pressing it with the window closed opens the window on the first open ask`, async () => {
    expect(await deniedCountAndClickFailures(null)).toEqual({ title: [], click: [] });
  }, 30 * MIN);

  it(`${ID.menubar} wrong program: a menu bar whose notifications notice takes the count's place (${PLANT.countGivesWayToNotice}) fails on the title`, async () => {
    const { title } = await deniedCountAndClickFailures(PLANT.countGivesWayToNotice as Plant);
    expect(title, 'the planted title must fail the count judge').toEqual([expect.stringMatching(/status item's title reads .* doesn't hold the count 2/)]);
  }, 30 * MIN);
});
