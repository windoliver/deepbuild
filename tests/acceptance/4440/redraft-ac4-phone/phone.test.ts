import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, paseoAgent, permission, rpc, sleep, turnStarts, waitFor, world, type World } from '../../65/helpers.ts';
import { ID, MIN, PLANT } from '../helpers.ts';

afterEach(cleanup, 2 * MIN);

const WINDOW = 30_000;

const phoneWorld = (): Promise<World> => world({ channels: ['paseo'], phone: true, app: true });

async function askRaisedBySession(w: World): Promise<string> {
  const agent = paseoAgent(w.repo);
  await turnStarts(w, agent);
  return (await permission(w, agent, 'git push origin main')).ask;
}

const phonePostsFor = (w: World, ask: string): number => w.providers.paseo!.posts.filter((p) => p.item.thread_key === ask).length;

interface FocusRun { focusError: unknown; whileFocused: number; unfocusError: unknown; afterUnfocus: number }

async function phonePostsAcrossFocus(plant?: string): Promise<FocusRun> {
  if (plant) process.env.DEEP_HUB_PLANT = plant;
  try {
    const w = await phoneWorld();
    const focus = await rpc(w, 'app.focus', { focused: true }, 'app');
    const ask = await askRaisedBySession(w);
    await sleep(WINDOW);
    const whileFocused = phonePostsFor(w, ask);
    const unfocus = await rpc(w, 'app.focus', { focused: false }, 'app');
    await sleep(WINDOW);
    return { focusError: focus.error ?? null, whileFocused, unfocusError: unfocus.error ?? null, afterUnfocus: phonePostsFor(w, ask) - whileFocused };
  } finally {
    if (plant) delete process.env.DEEP_HUB_PLANT;
  }
}

describe(`AC4 ${ID.interrupt} While the app says it is focused the hub sends a new ask to no phone; once it says unfocused, to at most one route`, () => {
  it(`${ID.interrupt} with no app.focus sent, a new ask raised by a session reaches the paired phone on the paseo channel within 30 s`, async () => {
    const w = await phoneWorld();
    const ask = await askRaisedBySession(w);
    const since = Date.now();
    await waitFor(() => phonePostsFor(w, ask) > 0, WINDOW, `${ask} posted to the paseo provider`);
    console.log(`guard: ${ask} reached the paseo provider ${Date.now() - since} ms after it opened`);
  }, 10 * MIN);

  it(`${ID.interrupt} a new ask raised while the app reports focus posts 0 times to the paired phone in 30 s, and at most once in 30 s after the app reports unfocused`, async () => {
    const run = await phonePostsAcrossFocus();
    expect(run, 'app.focus taken both times, and no phone post while focused').toEqual({ focusError: null, whileFocused: 0, unfocusError: null, afterUnfocus: run.afterUnfocus });
    expect(run.afterUnfocus, 'phone posts for the ask in 30 s after the app reported unfocused').toBeLessThanOrEqual(1);
  }, 10 * MIN);

  it(`${ID.interrupt} wrong program: a hub that posts to the phone while the app reports focus (${PLANT.phoneWhileFocused}) fails`, async () => {
    const run = await phonePostsAcrossFocus(PLANT.phoneWhileFocused);
    expect(run.focusError, 'the planted hub takes app.focus').toBeNull();
    expect(run.whileFocused, 'the planted hub must post the phone an alert while focused, which the judge refuses').toBeGreaterThan(0);
  }, 10 * MIN);
});
