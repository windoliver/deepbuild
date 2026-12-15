import { describe, expect, it } from 'vitest';
import { App, askAt, binaryFor, CHOICE_ASK, closedWindowFailures, doorFailure, DOORS, ID, MIN, PLANT, plantedEnv, realWorld, TASTE_ASK, useCleanup, type Plant } from './helpers.ts';

useCleanup();

async function doorFailures(plant: Plant | null): Promise<string[]> {
  const real = await realWorld([TASTE_ASK, CHOICE_ASK]);
  const app = await App.launch(real.world.home, await binaryFor(plant), plantedEnv(plant, 'denied'));
  const first = askAt(real.asks[0]!.handle);
  const failures: string[] = [];
  try {
    for (const door of DOORS) {
      const closing = await closedWindowFailures(app);
      if (closing.length) throw Error(`before ${door}: ${closing.join('; ')}, so the door can't be tried on a closed window`);
      const failure = await doorFailure(app, door, first);
      if (failure) failures.push(failure);
    }
    return failures;
  } finally {
    await app.stop();
  }
}

describe(`AC2 ${ID.doors} After the window is closed, a click on the count, a Dock click and a second launch each open the window on the first open ask`, () => {
  it(`${ID.doors} on the real app, each of the three doors, tried with the window closed, opens it on the first open ask`, async () => {
    expect(await doorFailures(null)).toEqual([]);
  }, 30 * MIN);

  it(`${ID.doors} the planted app that stays windowless (${PLANT.staysWindowless}) fails, naming each door`, async () => {
    const failures = await doorFailures(PLANT.staysWindowless);
    expect(DOORS.filter((door) => !failures.some((f) => f.startsWith(`${door} left the app windowless`))), `the planted app's failures: ${JSON.stringify(failures)}`).toEqual([]);
  }, 30 * MIN);
});
