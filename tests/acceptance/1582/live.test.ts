import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AC, CHANNELS, CHOICE, MINUTE, answersOf, cameWithin, cleanup, deliveriesOf, given, install, liveSettings, ofKind, ok, say, waitFor, waitMinutes, world, type Ev, type Line, type World } from './world.ts';

afterEach(cleanup, 120_000);

const delivered = (w: World, channel: string, ask: string): Promise<Ev> =>
  waitFor(async () => (await deliveriesOf(w, channel)).find((e) => e.data.thread_key === ask && e.data.outcome === 'delivered'), 2 * MINUTE, `the ${channel} channel's delivery of ${ask}, acknowledged by its provider`);

async function asked(url: string, headers: Record<string, string>): Promise<Line> {
  const reply = await fetch(url, { headers, redirect: 'manual' });
  const body = (await reply.json()) as Line;
  if (!reply.ok) throw Error(`${url} answered ${reply.status}: ${JSON.stringify(body).slice(0, 500)}`);
  return body;
}

describe(`${AC[5]} On a real account of each provider, an ask reaches the chat app, a mailbox and a phone number through the shipped channels; a choice answered in the chat app reaches the session once, and the text message carries only the link (from #1855)`, () => {
  it(`${AC[5]} on real Slack, Resend and Twilio accounts, the choice reaches all three, the text message is its link alone, and the answer in Slack's thread counts once`, async () => {
    const s = liveSettings();
    const w = await world({
      channels: [],
      extra: {
        chat: { api: 'https://slack.com', secret: s.DEEP_SLACK_TOKEN!, to: s.DEEP_SLACK_CHANNEL! },
        email: { api: 'https://api.resend.com', secret: s.DEEP_RESEND_KEY!, from: s.DEEP_RESEND_FROM!, to: s.DEEP_RESEND_TO! },
        text: { api: 'https://api.twilio.com', secret: s.DEEP_TWILIO_TOKEN!, auth: 'basic', user: s.DEEP_TWILIO_SID!, from: s.DEEP_TWILIO_FROM!, to: s.DEEP_TWILIO_TO! },
      },
      seed: [CHOICE],
    });
    const ask = w.asks[0]!;
    await ok(w, 'channel.link', { channel: 'chat', account: s.DEEP_SLACK_USER! });
    for (const channel of ['chat', 'email', 'text']) await install(w, join(CHANNELS, channel));

    const chat = await delivered(w, 'chat', ask);
    const thread = await asked(`https://slack.com/api/conversations.replies?channel=${encodeURIComponent(s.DEEP_SLACK_CHANNEL!)}&ts=${encodeURIComponent(String(chat.data.ack))}`, { authorization: `Bearer ${s.DEEP_SLACK_TOKEN}` });
    expect(thread.ok, `Slack holds the message ${String(chat.data.ack)}: ${JSON.stringify(thread).slice(0, 500)}`).toBe(true);
    expect(String((thread.messages as Line[])[0]?.text ?? ''), 'the Slack message carries the question').toContain('paseo cache');

    const email = await delivered(w, 'email', ask);
    const mail = await asked(`https://api.resend.com/emails/${encodeURIComponent(String(email.data.ack))}`, { authorization: `Bearer ${s.DEEP_RESEND_KEY}` });
    expect([mail.to].flat(), `Resend sent ${String(email.data.ack)} to the mailbox`).toContain(s.DEEP_RESEND_TO);

    const text = await delivered(w, 'text', ask);
    const basic = `Basic ${Buffer.from(`${s.DEEP_TWILIO_SID}:${s.DEEP_TWILIO_TOKEN}`).toString('base64')}`;
    const sms = await asked(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(s.DEEP_TWILIO_SID!)}/Messages/${encodeURIComponent(String(text.data.ack))}.json`, { authorization: basic });
    expect(sms.to, 'Twilio sent the text to the phone number').toBe(s.DEEP_TWILIO_TO);
    expect(String(sms.body).trim(), 'the text message carries only the ask\'s link').toBe(`deepbuild://ask/${ask.slice(4)}`);

    say(`reply in Slack's thread of "${CHOICE.question}" with: files. Waiting ${waitMinutes(given.liveWait, 15) / MINUTE} minutes.`);
    const answered = await waitFor(async () => (await answersOf(w, ask))[0], waitMinutes(given.liveWait, 15), `your reply to ${ask} in Slack's thread`).catch(() => undefined);
    expect(answered, `the reply in Slack's thread reached the record as ${ask}'s answer`).toBeDefined();
    const second = await cameWithin(10_000, async () => (await answersOf(w, ask))[1], `a second answer to ${ask}`);
    expect(second, `${ask} is answered once`).toBeUndefined();
    expect((await ofKind(w, 'channel.answered', ask)).filter((e) => e.data.channel === 'chat').map((e) => [e.data.answer, e.data.proof]), 'one answer through the chat channel, by your linked Slack account').toEqual([['files', 'account_link']]);
  }, 3_600_000);
});
