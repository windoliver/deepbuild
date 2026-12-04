import { afterEach, expect, it } from 'vitest';
import { appTokenOf, openAs, startHub, stopHub, type Line } from '../16/helpers.ts';
import { cleanup, closed, describeItem, MINUTE, ofKind, ok, rpc, sleep, waitFor, world, YOU, type World } from '../65/helpers.ts';
import { signNew } from '../1579/helpers.ts';
import type { Item, Provider } from '../65/fixtures/providers.ts';

const AC = 'AC4 #4469.6f1c16ea';
const CHOICE = { source: 'deep_ask.choice', question: 'Keep the cache in SQLite or in plain files?' } as const;
const FETCH_TIMEOUT_PAST_MS = 6000;
afterEach(cleanup, 180_000);

async function restartHub(w: World): Promise<number> {
  await stopHub(w.hub);
  const at = Date.now();
  w.hub = await startHub({ home: w.home, env: { DEEP_HUB_TEST_CONFIRM: w.confirmer.path, DEEP_HUB_TEST_CLOCK_STEPS: '1', TZ: 'UTC' } }, 120_000);
  return at;
}
async function appAnswerSignedForThisHub(w: World, ask: string, option: string): Promise<Line> {
  if (!w.app.id) throw Error('BLOCKED: the world paired no app device (world({app: true}))');
  const app = await openAs(w.hub.socket, 'app', appTokenOf(w.hub.root));
  const hub = app.hello?.hub;
  app.close();
  if (typeof hub !== 'string' || !hub) throw Error(`BLOCKED: the restarted hub's hello names no hub ID: ${JSON.stringify(app.hello)}`);
  const at = (await ok(w, 'test.clock', { advance_ms: 0 })).now;
  if (typeof at !== 'number') throw Error(`BLOCKED: the restarted hub's test.clock gave no time: ${String(at)}`);
  return rpc(w, 'ask.answer', signNew('ask.answer', { ask, option }, w.app, { hub, at }), 'app');
}
const sameCard = (a: Item, b: Item): boolean => JSON.stringify({ ...a, refused: null }) === JSON.stringify({ ...b, refused: null });
const acceptedAfter = (p: Provider, thread: string, at: number): Item[] => p.posts.filter((x) => x.item.thread_key === thread && x.status === 200 && x.at >= at).map((x) => x.item);

it(`${AC} a chat send that timed out and then landed, then a hub restart: chat never accepts that card a second time, and the ask's close still reaches the thread`, async () => {
  const w = await world({ channels: ['chat'], link: true, app: true, seed: [CHOICE], beforeInstall: (x) => x.providers.chat!.holds.set(x.asks[0]!, FETCH_TIMEOUT_PAST_MS) });
  const [ask] = w.asks as [string];
  const chat = w.providers.chat!;
  const landed = await waitFor(() => chat.posts.find((p) => p.item.thread_key === ask && p.status === 200), MINUTE, `${ask}'s held card landing on chat`, 10);
  chat.silent(10 * MINUTE);
  const timedOut = await waitFor(async () => (await ofKind(w, 'channel.delivered', ask)).find((e) => e.data.channel === 'chat' && e.data.outcome === 'timed_out'), 30_000, `channel.delivered timed_out for ${ask} on chat`)
    .catch((e: Error) => { throw Error(`BLOCKED: the held send never read as timed out: ${e.message}`); });
  expect(timedOut.data.outcome).toBe('timed_out');
  const restartedAt = await restartHub(w);
  chat.silent(0);
  await waitFor(() => chat.calls.some((c) => c.at > restartedAt + 1000), MINUTE, 'the restarted hub calling chat again');
  await sleep(20_000);
  const again = acceptedAfter(chat, ask, restartedAt).filter((item) => sameCard(item, landed.item));
  expect(again.map(describeItem), `chat: the restarted hub sent ${ask}'s timed-out card again, a duplicate of the one that landed`).toEqual([]);
  const lower = acceptedAfter(chat, ask, restartedAt).filter((item) => item.revision < landed.item.revision);
  expect(lower.map((i) => i.revision), `chat: a card for ${ask} after the restart went back below revision ${landed.item.revision}`).toEqual([]);
  expect((await appAnswerSignedForThisHub(w, ask, 'files')).error, 'the app answers the ask after the restart').toBeUndefined();
  await waitFor(() => closed(chat.latest(ask)), MINUTE, `chat's card for ${ask} closed after the app's answer`)
    .catch(() => { throw Error(`chat: the restarted hub forgot ${ask}'s send was tried, so the thread was never told it closed: ${describeItem(chat.latest(ask))}`); });
}, 600_000);

it(`${AC} a chat card whose revision rose before a hub restart is neither sent again nor sent at a lower revision after it`, async () => {
  const w = await world({ channels: ['chat'], seed: [CHOICE] });
  const [ask] = w.asks as [string];
  const chat = w.providers.chat!;
  const first = await waitFor(() => chat.latest(ask), MINUTE, `${ask}'s first card on chat`);
  await ok(w, 'channel.link', { channel: 'chat', account: YOU });
  const risen = await waitFor(() => { const now = chat.latest(ask); return now && now.revision > first.revision ? now : undefined; }, MINUTE, `${ask}'s card on chat rising past revision ${first.revision} once your account is linked`)
    .catch((e: Error) => { throw Error(`BLOCKED: ${e.message}: it is ${describeItem(chat.latest(ask))} at revision ${chat.latest(ask)?.revision}`); });
  const restartedAt = await restartHub(w);
  await waitFor(() => chat.calls.some((c) => c.at > restartedAt + 1000), MINUTE, 'the restarted hub calling chat again');
  await sleep(20_000);
  const after = acceptedAfter(chat, ask, restartedAt);
  expect(after.filter((i) => i.revision < risen.revision).map((i) => i.revision), `chat: ${ask}'s card went back below revision ${risen.revision} after the restart`).toEqual([]);
  expect(after.filter((i) => sameCard(i, risen)).map(describeItem), `chat: the restarted hub sent ${ask}'s delivered card again`).toEqual([]);
}, 600_000);
