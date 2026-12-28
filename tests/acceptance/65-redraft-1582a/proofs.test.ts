import { afterEach, describe, expect, it } from 'vitest';
import { AC, MINUTE, events, inboxRow, ofKind, openInNeedsYou, said, waitFor, within, type Ev, type World } from '../65/helpers.ts';
import { answerCounted, cleanup, world } from './helpers.ts';

const CHOICE = { source: 'deep_ask.choice', question: 'Keep the cache in SQLite or in plain files?' } as const;
const refused = async (w: World, thread: string): Promise<Ev[]> => (await events(w)).filter((e) => e.kind === 'channel.refused' && (e.subject === thread || e.data.thread_key === thread));
async function countedNothing(w: World, ask: string): Promise<void> {
  expect(await ofKind(w, 'ask.answered', ask), `the answer counted: ${said(await ofKind(w, 'ask.answered', ask))}`).toEqual([]);
  expect((await ofKind(w, 'decision.created')).filter((e) => e.data.ask === ask), 'no decision saved').toEqual([]);
  expect(openInNeedsYou(await inboxRow(w, ask)), `${ask} is still open in Needs you: ${JSON.stringify(await inboxRow(w, ask))}`).toBe(true);
}
const firstRefusal = (w: World, ask: string, what: string): Promise<Ev> => waitFor(async () => (await refused(w, ask))[0], 30_000, `the hub's channel.refused for ${what}`);

describe(`${AC[5]} A planted channel that returns an answer marked as signed by the paired device but carrying no valid signature, or naming an account link the hub doesn't hold, is refused, naming the device key or the link, and the answer counts as nothing; a hub that takes the channel's word for its proof accepts it and fails this test`, () => {
  afterEach(cleanup, 120_000);

  it(`${AC[5]} a chat answer naming an account the hub holds no link for is refused naming that account, and counts as nothing`, async () => {
    const w = await world({ channels: ['chat'], link: true, seed: [CHOICE] });
    const [ask] = w.asks as [string];
    const chat = w.providers.chat!;
    await waitFor(() => chat.latest(ask), MINUTE, `${ask} on chat`);
    chat.give({ thread_key: ask, answer: 'sqlite', account: 'U-stranger' });
    const r = await firstRefusal(w, ask, 'the unlinked account');
    expect(r.data.field, `the refusal names the account link: ${said([r])}`).toBe('account_link_id');
    expect(String(r.data.reason), 'the refusal names the link the hub doesn\'t hold').toContain('U-stranger');
    await within(3000, () => answerCounted(w, ask));
    await countedNothing(w, ask);
  });
});

describe(`${AC[8]} A text message carries only a link, and an "I did it" from a channel that hasn't proven a device key or a verified account link is refused`, () => {
  afterEach(cleanup, 120_000);
  it(`${AC[8]} "I did it" by email, with no device key and no account link, is refused and the task stays open`, async () => {
    const w = await world({ channels: ['email'], seed: [{ source: 'deep_ask.unblock', question: 'Sign in to the registry in your own terminal?' }] });
    const [task] = w.asks as [string];
    const email = w.providers.email!;
    await waitFor(() => email.latest(task), MINUTE, `${task} in email`);
    email.give({ thread_key: task, answer: 'done' });
    await firstRefusal(w, task, 'the unproven "I did it"');
    await within(3000, () => answerCounted(w, task));
    await countedNothing(w, task);
  });
});
