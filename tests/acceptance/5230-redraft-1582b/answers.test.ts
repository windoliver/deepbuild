import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, cleanup, ofKind, said, waitFor, world, type Line } from '../65-redraft-1582b/helpers.ts';
import { hubOf, phoneOf } from '../65/redraft-1579/helpers.ts';
import { signedAppAnswer } from './helpers.ts';

afterEach(cleanup, 120_000); // deadline: stopping a hub and its providers

describe('#5230.b4dc39b7 A second answer that arrives while the first is being recorded is refused naming the first answer\'s channel', () => {
  it('#5230.b4dc39b7 the app\'s C, sent the moment the record holds the phone\'s B and again until B\'s channel is recorded, is refused every time naming B and the paseo channel', async () => {
    const options = [{ id: 'A', label: 'Retry once' }, { id: 'B', label: 'Retry three times' }, { id: 'C', label: 'Never retry' }];
    const w = await world({ channels: ['paseo'], phone: true, app: true, seed: [{ source: 'deep_ask.choice', question: 'How often should the upload retry?', options }] });
    const [ask] = w.asks as [string];
    const hub = await hubOf(w);
    const phone = await phoneOf(w);
    const relay = w.providers.paseo!;
    await waitFor(() => relay.latest(ask), MINUTE, `${ask} on the phone`); // deadline: the paseo channel polls its relay each second
    phone.answer(relay, ask, 'B');
    await waitFor(async () => (await ofKind(w, 'ask.answered', ask)).length > 0, MINUTE, `the record holding the phone's B for ${ask}`, 1); // deadline: the paseo channel takes B from its relay within a second or two

    const replies: Line[] = [];
    const until = Date.now() + MINUTE; // deadline: B's channel is recorded right after B
    for (;;) {
      const lastTry = (await ofKind(w, 'channel.answered', ask)).length > 0 || Date.now() > until;
      replies.push(await signedAppAnswer(w, hub, ask, 'C'));
      if (lastTry) break;
    }

    const recorded = (await ofKind(w, 'ask.answered', ask)).map((e) => String(e.data.answer));
    expect(recorded, `one answer, the phone's B; the hub's refusals: ${said(await ofKind(w, 'answer.refused'))}`).toEqual(['B']);
    for (const [i, reply] of replies.entries()) {
      expect(reply.error, `the app's C #${i + 1} of ${replies.length} is refused: ${JSON.stringify(reply)}`).toBeDefined();
      const why = JSON.stringify(reply.error);
      expect(why, `C #${i + 1} of ${replies.length}'s refusal names B`).toMatch(/\bB\b/);
      expect(why, `C #${i + 1} of ${replies.length}'s refusal names the paseo channel, which answered first`).toMatch(/paseo/);
    }
  });
});
