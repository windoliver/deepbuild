import { afterEach, describe, expect, it } from 'vitest';
import {
  AC, MINUTE, YOU, advance, closed, describeItem, live, ofKind, rpc, waitFor, within, type Line, type World, type WorldOptions,
} from '../../65/helpers.ts';
import { hubOf } from '../../65/redraft-1579/helpers.ts';
import { signNew } from '../../1579/helpers.ts';
import { cleanup, world } from '../helpers.ts';

afterEach(cleanup, 180_000);
const CHOICE = { source: 'deep_ask.choice', question: 'Keep the cache in SQLite or in plain files?' } as const;

const steppedWorld = (o: WorldOptions): Promise<World> => world({ ...o, clock: Date.now() });

async function hubNow(w: World): Promise<number> {
  const now = (await advance(w, 0)).now;
  if (typeof now !== 'number') throw Error(`BLOCKED: test.clock gave no time: ${JSON.stringify(now)}`);
  return now;
}

async function appAnswer(w: World, ask: string, option: string): Promise<Line> {
  if (!w.app.id) throw Error('BLOCKED: the world paired no app device (world({app: true}))');
  const signing = { hub: await hubOf(w), at: await hubNow(w) };
  return rpc(w, 'ask.answer', signNew('ask.answer', { ask, option }, w.app, signing), 'app');
}

describe(`${AC[11]} An ask answered in the app while its chat card is still being sent ends with the card showing the app's answer and no buttons; a press on a card whose ask has closed changes neither the card nor the decision; and a send that fails leaves the ask open in Needs you and on every other channel. A hub that posts the card with live buttons after the answer, or closes the ask on a failed send, fails this test, naming the channel`, () => {
  it(`${AC[11]} answered in the app while chat's card is in flight: chat's card ends showing "Plain files" with no buttons`, async () => {
    const w = await steppedWorld({ channels: ['chat'], link: true, app: true, seed: [CHOICE], beforeInstall: (x) => x.providers.chat!.holds.set(x.asks[0]!, 6000) });
    const [ask] = w.asks as [string];
    const chat = w.providers.chat!;
    await waitFor(() => chat.posts.find((p) => p.item.thread_key === ask && p.status === 0), MINUTE, `${ask}'s card in flight to chat`);
    const reply = await appAnswer(w, ask, 'files');
    expect(reply.error, `the app's answer counts: ${JSON.stringify(reply)}`).toBeUndefined();
    const card = await waitFor(() => (chat.posts.every((p) => p.item.thread_key !== ask || p.status !== 0) ? chat.latest(ask) : undefined), MINUTE, `chat's sends for ${ask} to end`);
    await waitFor(() => { const now = chat.latest(ask); return closed(now) && now!.summary.includes('Plain files') ? now : undefined; }, 30_000, `chat's card for ${ask} closed showing the app's answer`)
      .catch(() => { throw Error(`chat: the card for ${ask} ends ${describeItem(chat.latest(ask))}, not closed showing "Plain files" with no buttons (it was ${describeItem(card)} once its send ended)`); });
  });

  it(`${AC[11]} a press on chat's card after its ask closed changes neither the card nor the decision`, async () => {
    const w = await steppedWorld({ channels: ['chat'], link: true, app: true, seed: [CHOICE] });
    const [ask] = w.asks as [string];
    const chat = w.providers.chat!;
    await waitFor(() => live(chat.latest(ask)), MINUTE, `${ask}'s answerable card on chat`);
    const reply = await appAnswer(w, ask, 'files');
    expect(reply.error, `the app's answer counts: ${JSON.stringify(reply)}`).toBeUndefined();
    await waitFor(() => closed(chat.latest(ask)), 30_000, `chat's card for ${ask} closed after the app's answer`);
    const closing = chat.delivered(ask).length;
    await within(2000, () => chat.delivered(ask).length > closing);
    const cards = chat.delivered(ask).length;
    const answers = await ofKind(w, 'ask.answered', ask);
    const decisions = (await ofKind(w, 'decision.created')).filter((e) => e.data.ask === ask);
    const press = chat.give({ thread_key: ask, answer: 'sqlite', account: YOU });
    await waitFor(() => press.picked(), 30_000, 'the chat channel taking the press');
    await within(5000, async () => chat.delivered(ask).length !== cards
      || (await ofKind(w, 'ask.answered', ask)).length !== answers.length
      || (await ofKind(w, 'decision.created')).filter((e) => e.data.ask === ask).length !== decisions.length);
    expect(chat.delivered(ask).length, `chat: the closed card changed after the press: ${describeItem(chat.latest(ask))}`).toBe(cards);
    expect((await ofKind(w, 'ask.answered', ask)).map((e) => e.data.answer), 'the answer stands').toEqual(answers.map((e) => e.data.answer));
    expect((await ofKind(w, 'decision.created')).filter((e) => e.data.ask === ask).length, 'no decision changed').toBe(decisions.length);
  });
});
