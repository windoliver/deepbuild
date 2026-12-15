import { describe, expect, it } from 'vitest';
import { App, binaryFor, closedWindowFailures, plantedEnv, realWorld, settled, sleep, t26, TASTE_ASK, useCleanup } from '../1809/helpers.ts';
import { ID, MIN } from './helpers.ts';

useCleanup();

async function bannersForAskWhileUnfocused(): Promise<{ ask: string; lines: string[] }> {
  const real = await realWorld([TASTE_ASK]);
  const app = await App.launch(real.world.home, await binaryFor(null), plantedEnv(null, 'allowed'));
  try {
    const closing = await closedWindowFailures(app);
    if (closing.length) throw Error(`${closing.join('; ')}, so the app can't be left unfocused`);
    const question = 'Which footer colour for the cart page?';
    void t26.pending(t26.callTool(real.world.agent, 'deep_ask', { kind: 'taste', question, options: [{ id: 'grey', label: 'Grey footer' }, { id: 'white', label: 'White footer' }], recommended: 'grey' }));
    const created = await t26.eventMatching(real.world.hub, (e) => e.kind === 'ask.created' && e.data?.question === question, 30_000);
    if (!created) throw Error(`deep_ask "${question}" filed nothing in 30 s`);
    const notified = (): string[] => app.stderr().match(new RegExp(`^deep-app: notified \\S+ ask:${created.id}$`, 'gm')) ?? [];
    await settled(async () => (notified().length ? [] : ['not yet']), 30_000);
    await sleep(10_000);
    return { ask: `ask:${created.id}`, lines: notified() };
  } finally {
    await app.stop();
  }
}

describe(`AC4 ${ID.interrupt} With the DeepBuild window unfocused, a new ask interrupts on at most one route`, () => {
  it(`${ID.interrupt} the real app with its window closed and no phone paired: a new ask posts exactly one OS banner in 10 s after the first`, async () => {
    const { ask, lines } = await bannersForAskWhileUnfocused();
    expect(lines, `the app's "notified" lines for ${ask}`).toHaveLength(1);
  }, 30 * MIN);
});
