import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, rpc, sleep, world, type World } from '../65/helpers.ts';
import { ID, MIN, PLANT } from './helpers.ts';

afterAll(cleanup, MIN);

const CHOICE = { source: 'deep_ask.choice', question: 'Keep the cache in SQLite or in plain files?' } as const;

interface PhoneRun { focusReply: unknown; whileFocused: number; unfocusReply: unknown; afterUnfocus: number }

const phonePostsFor = (w: World, ask: string): number => w.providers.paseo!.posts.filter((p) => p.item.thread_key === ask).length;

async function phoneAlertsAcrossFocus(plant?: string): Promise<PhoneRun> {
  if (plant) process.env.DEEP_HUB_PLANT = plant;
  let focusing: Promise<Record<string, unknown>> | undefined;
  try {
    const w = await world({ channels: ['paseo'], phone: true, app: true, seed: [CHOICE], beforeInstall: (x) => { focusing = rpc(x, 'app.focus', { focused: true }, 'app'); } });
    const focusReply = await focusing!;
    await sleep(10_000);
    const ask = w.asks[0]!;
    const whileFocused = phonePostsFor(w, ask);
    const unfocusReply = await rpc(w, 'app.focus', { focused: false }, 'app');
    await sleep(15_000);
    return { focusReply: focusReply.error ?? null, whileFocused, unfocusReply: unfocusReply.error ?? null, afterUnfocus: phonePostsFor(w, ask) - whileFocused };
  } finally {
    if (plant) delete process.env.DEEP_HUB_PLANT;
  }
}

describe(`AC4 ${ID.interrupt} While the app says it is focused the hub sends the ask to no phone; once it is unfocused, to at most one route`, () => {
  it(`${ID.interrupt} a paired phone on the paseo channel gets 0 alerts for an open ask while the app reports focus, and at most 1 in 15 s after it reports unfocused`, async () => {
    const run = await phoneAlertsAcrossFocus();
    expect(run, 'app.focus taken both times, and no phone alert while focused').toEqual({ focusReply: null, whileFocused: 0, unfocusReply: null, afterUnfocus: run.afterUnfocus });
    expect(run.afterUnfocus, 'phone alerts for the ask in 15 s after the app reported unfocused').toBeLessThanOrEqual(1);
  }, 30 * MIN);

  it(`${ID.interrupt} wrong program: a hub that pushes to the phone while the app reports focus (${PLANT.phoneWhileFocused}) fails`, async () => {
    const run = await phoneAlertsAcrossFocus(PLANT.phoneWhileFocused);
    expect(run.focusReply, 'the planted hub takes app.focus').toBeNull();
    expect(run.whileFocused, 'the planted hub must send the phone an alert the judge refuses').toBeGreaterThan(0);
  }, 30 * MIN);
});
