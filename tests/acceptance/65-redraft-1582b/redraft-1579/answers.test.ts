import { afterEach, describe, expect, it } from 'vitest';
import {
  AC, MINUTE, cleanup, closed, describeItem, inTime, inboxRow, ofKind, said, waitFor, within, world,
} from '../helpers.ts';
import { appAnswer, phoneOf } from '../../65/redraft-1579/helpers.ts';

afterEach(cleanup, 120_000);
const CHOICE = { source: 'deep_ask.choice', question: 'Keep the cache in SQLite or in plain files?' } as const;

describe(`${AC[1]} An ask answered on one channel is gone from every other channel and from Needs you within 10 seconds`, () => {
  it(`${AC[1]} a choice answered on the paired phone is closed on chat, email and text, and in Needs you, within 10 s`, async (ctx) => {
    const w = await world({ channels: ['paseo', 'chat', 'email', 'text'], link: true, phone: true, seed: [CHOICE] });
    const [ask] = w.asks as [string];
    const p = w.providers;
    const phone = await phoneOf(w);
    for (const k of ['paseo', 'chat', 'email', 'text'] as const) await waitFor(() => p[k]!.latest(ask), MINUTE, `${ask} on the ${k} channel`);
    const since = Date.now();
    phone.answer(p.paseo!, ask, 'sqlite');
    const still = async (): Promise<string[]> => [
      ...(['chat', 'email', 'text'] as const).filter((k) => !closed(p[k]!.latest(ask))).map((k) => `${k} still shows ${describeItem(p[k]!.latest(ask))}`),
      ...((await inboxRow(w, ask))?.status === 'closed' ? [] : [`Needs you still holds it: ${JSON.stringify(await inboxRow(w, ask))}`]),
      ...(await ofKind(w, 'channel.refused', ask)).map((e) => `the hub refused the phone's answer: ${said([e])}`),
    ];
    await inTime(ctx, `${ask}, answered on the phone, gone from chat, email, text and Needs you`, since, 10_000, async () => (await still()).length === 0, async () => (await still()).join('; '));
    expect((await ofKind(w, 'ask.answered', ask)).map((e) => e.data.answer), 'the phone\'s answer is the one recorded').toEqual(['sqlite']);
  });
});

describe(`${AC[10]} One choice ask answered B on the paired phone and C in the app 2 s later records B, the first appended, refuses C naming B and its channel, and delivers one answer; a last-writer-wins hub delivers C after B and fails this test, naming both channels`, () => {
  it(`${AC[10]} B on the phone, then C in the app 2 s later: B is the one answer, and C is refused naming B and the paseo channel`, async () => {
    const options = [{ id: 'A', label: 'Retry once' }, { id: 'B', label: 'Retry three times' }, { id: 'C', label: 'Never retry' }];
    const control = { source: 'deep_ask.choice', question: 'Retry the download too?', options } as const;
    const w = await world({ channels: ['paseo'], phone: true, app: true, seed: [{ source: 'deep_ask.choice', question: 'How often should the upload retry?', options }, control] });
    const [ask, other] = w.asks as [string, string];
    const phone = await phoneOf(w);
    const first = await appAnswer(w, other, 'A');
    expect(first.error, `the app's signed answer counts on an open ask: ${JSON.stringify(first)}`).toBeUndefined();
    const relay = w.providers.paseo!;
    await waitFor(() => relay.latest(ask), MINUTE, `${ask} on the phone`);
    const b = phone.answer(relay, ask, 'B');
    await waitFor(() => b.picked(), 30_000, 'the paseo channel taking B from the relay');
    await waitFor(async () => (await ofKind(w, 'channel.answered', ask)).some((e) => e.data.channel === 'paseo' && e.data.answer === 'B'), 30_000, 'the record holding B as the paseo channel\'s answer');
    const c = await appAnswer(w, ask, 'C');
    await within(5000, async () => (await ofKind(w, 'ask.answered', ask)).length > 1);
    const answered = await ofKind(w, 'ask.answered', ask);
    const recorded = answered.map((e) => String(e.data.answer));
    expect(recorded, `one answer, B from the phone (paseo); recorded: ${recorded.join(' then ') || 'none'}, so a hub that took the app's C after the phone's B fails here; the hub's refusals: ${said(await ofKind(w, 'channel.refused', ask))}`).toEqual(['B']);
    expect(c.error, `the app's C is refused: ${JSON.stringify(c)}`).toBeDefined();
    const why = JSON.stringify(c.error);
    expect(why, 'the refusal names B').toMatch(/\bB\b/);
    expect(why, 'the refusal names the channel B came by').toMatch(/paseo/);
  });
});
