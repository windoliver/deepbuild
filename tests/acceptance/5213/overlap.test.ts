import { afterAll, describe, expect, it } from 'vitest';
import { App, asksOpen, cleanup, finishWorld, ID, MINUTE, overlapsWhileTheListSettles, realWindowAccess, world, type World } from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

describe(`#5213 AC1 ${ID.overlap}`, () => {
  it(`${ID.overlap} with 1 to 8 asks in Needs you, no Needs you row's frame overlaps the project label below it in the real app's accessibility tree at the reference window`, async () => {
    await realWindowAccess();
    const found: string[] = [];
    for (let n = 1; n <= 8; n++) {
      const w = await world(asksOpen(n));
      worlds.push(w);
      const app = await App.launch(w, { theme: 'light' });
      try {
        found.push(...(await overlapsWhileTheListSettles(app, w)));
      } finally {
        await app.stop();
        await finishWorld(w);
      }
    }
    expect(found, `Needs you rows under the project label:\n${found.join('\n')}`).toEqual([]);
  }, 180 * MINUTE);
});
