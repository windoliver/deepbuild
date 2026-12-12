import { describe, expect, it } from 'vitest';
import { App, binaryFor, closedWindowFailures, ID, MIN, PLANT, plantedEnv, realWorld, settled, t26, TASTE_ASK, titleFailures, useCleanup, type Plant } from './helpers.ts';

useCleanup();

async function closedWindowAskFailures(plant: Plant | null): Promise<string[]> {
  const real = await realWorld([TASTE_ASK]);
  const app = await App.launch(real.world.home, await binaryFor(plant), plantedEnv(plant, 'allowed'));
  try {
    const before = await settled(async () => titleFailures(await app.item(), 1), 30_000);
    if (before.length) throw Error(`with one ask open and the window open: ${before.join('; ')}`);
    const closing = await closedWindowFailures(app);
    if (closing.length) throw Error(`${closing.join('; ')}, so a new ask can't be raised with the window closed`);
    const question = 'Which footer colour for the cart page?';
    void t26.pending(t26.callTool(real.world.agent, 'deep_ask', { kind: 'taste', question, options: [{ id: 'grey', label: 'Grey footer' }, { id: 'white', label: 'White footer' }], recommended: 'grey' }));
    const created = await t26.eventMatching(real.world.hub, (e) => e.kind === 'ask.created' && e.data?.question === question, 30_000);
    if (!created) throw Error(`deep_ask "${question}" filed nothing in 30 s`);
    const failures: string[] = [];
    const count = await settled(async () => titleFailures(await app.item(), 2), 30_000);
    if (count.length) failures.push(`with the window closed, the new ask ask:${created.id} didn't raise the count in 30 s: ${count.join('; ')}`);
    const notified = new RegExp(`deep-app: notified \\S+ ask:${created.id}`);
    if ((await settled(async () => (notified.test(app.stderr()) ? [] : ['no']), 30_000)).length) failures.push(`with the window closed, the new ask ask:${created.id} wasn't notified in 30 s: the app's log reads ${JSON.stringify(app.stderr().slice(-400))}`);
    return failures;
  } finally {
    await app.stop();
  }
}

describe(`AC3 ${ID.closed} With the window closed, a new ask still raises the count and notifies`, () => {
  it(`${ID.closed} on the real app with its window closed, a new ask raises the status item's count from 1 to 2 and is notified`, async () => {
    expect(await closedWindowAskFailures(null)).toEqual([]);
  }, 30 * MIN);

  it(`${ID.closed} the planted app that stops with its window (${PLANT.closedWindowStops}) fails, naming the count and the notification`, async () => {
    const failures = await closedWindowAskFailures(PLANT.closedWindowStops);
    expect(failures, `the planted app's failures: ${JSON.stringify(failures)}`).toEqual(expect.arrayContaining([expect.stringMatching(/didn't raise the count/), expect.stringMatching(/wasn't notified/)]));
  }, 30 * MIN);
});
