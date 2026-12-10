import { afterAll, describe, expect, it } from 'vitest';
import { App, asksOpen, cleanup, finishWorld, ID, inconclusive, MINUTE, overlapsWhileTheListSettles, PLANT, realWindowAccess, world, type World } from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function overlapsOn(w: World, plant?: string): Promise<string[]> {
  const app = await App.launch(w, { theme: 'light', ...(plant ? { plant } : {}) });
  try {
    return await overlapsWhileTheListSettles(app, w);
  } finally {
    await app.stop();
  }
}

describe(`#5213 AC1 ${ID.overlap} planted twin`, () => {
  it(`${ID.overlap} planted twin: a sidebar that places the projects at a fixed height (${PLANT}) fails the overlap check, naming the overlapping row`, async () => {
    await realWindowAccess();
    const w = await world(asksOpen(8));
    worlds.push(w);
    const clean = await overlapsOn(w);
    if (clean.length) inconclusive(`the app without the plant already lays a Needs you row under the project label, so the plant can't be told from it:\n${clean.join('\n')}`);
    const planted = await overlapsOn(w, PLANT);
    expect(planted.length, `the plant ${PLANT} took effect: with eight asks in Needs you some row overlaps the project label`).toBeGreaterThan(0);
    expect(planted.filter((said) => !/the row "[^"]+" \(ask:[0-9A-Z]{26}\)/.test(said)), `each overlap names its Needs you row: ${planted.join('\n')}`).toEqual([]);
  }, 120 * MINUTE);
});
