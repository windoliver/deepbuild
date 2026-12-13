import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, events, ofKind, said, waitFor } from '../65/helpers.ts';
import { hubOf, phoneOf } from '../65/redraft-1579/helpers.ts';
import { cleanup, world } from '../65-redraft-1582a/helpers.ts';
import { signedAppAnswer } from './helpers.ts';

afterEach(cleanup, 120_000); // deadline: stopping the hub and the providers

const OPTIONS = [{ id: 'A', label: 'Retry once' }, { id: 'B', label: 'Retry three times' }, { id: 'C', label: 'Never retry' }];

describe('#5230.b4dc39b7 A second answer that arrives while the first is being recorded is refused naming the first answer\'s channel', () => {
  it('#5230.b4dc39b7 C from the app, sent the moment the phone\'s B is in the record, is refused naming B and the paseo channel, never "in the app"', async () => {
    const w = await world({ channels: ['paseo'], phone: true, app: true, seed: [{ source: 'deep_ask.choice', question: 'How often should the upload retry?', options: OPTIONS }] });
    const [ask] = w.asks as [string];
    const phone = await phoneOf(w);
    const hub = await hubOf(w);
    const relay = w.providers.paseo!;
    await waitFor(() => relay.latest(ask), MINUTE, `${ask} on the phone`); // deadline: the paseo channel's send within its poll
    phone.answer(relay, ask, 'B');
    const seen = await waitFor(async () => { const all = await events(w); return all.some((e) => e.kind === 'ask.answered' && e.subject === ask) ? all : undefined; }, MINUTE, `the phone's B recorded as ${ask}'s answer`, 5); // deadline: the phone's answer reaches the record within a minute or never
    const c = await signedAppAnswer(w, hub, ask, 'C');
    const channelAnsweredYet = seen.some((e) => e.kind === 'channel.answered' && e.subject === ask);
    const recorded = (await ofKind(w, 'ask.answered', ask)).map((e) => String(e.data.answer));
    expect(recorded, `one answer, the phone's B; the hub's refusals: ${said(await ofKind(w, 'channel.refused', ask))}`).toEqual(['B']);
    expect(c.error, `the app's C is refused: ${JSON.stringify(c)}`).toBeDefined();
    const why = JSON.stringify(c.error);
    const when = `C was sent ${channelAnsweredYet ? 'after' : 'before'} channel.answered was in the record; the refusal: ${why}`;
    expect(why, `the refusal names B: ${when}`).toMatch(/\bB\b/);
    expect(why, `the refusal names the paseo channel B came by: ${when}`).toMatch(/paseo/);
    expect(why, `the refusal doesn't say B came in the app: ${when}`).not.toMatch(/in the app/);
  });
});
