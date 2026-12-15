import { afterEach, describe, expect, it } from 'vitest';
import { MINUTE, cleanup, events, ofKind, said, waitFor, world, type Ev, type Line } from '../65/helpers.ts';
import { appAnswer, phoneOf } from '../65/redraft-1579/helpers.ts';
import { signedAppAnswer, Wire } from './helpers.ts';

const wires: Wire[] = [];
afterEach(async () => {
  for (const wire of wires.splice(0)) wire.close();
  await cleanup();
}, 120_000);

const SUB = 41;
const SECOND_ANSWER = 42;

describe('#5230.b4dc39b7 A second answer that arrives while the first is being recorded is refused naming the first answer\'s channel', () => {
  it('#5230.b4dc39b7 the app\'s C, sent the moment the record shows the phone\'s B answered, is refused naming B and the paseo channel, and only B is recorded', async () => {
    const options = [{ id: 'A', label: 'Retry once' }, { id: 'B', label: 'Retry three times' }, { id: 'C', label: 'Never retry' }];
    const w = await world({
      channels: ['paseo'], phone: true, app: true,
      seed: [{ source: 'deep_ask.choice', question: 'How often should the upload retry?', options }, { source: 'deep_ask.choice', question: 'Retry the download too?', options }],
    });
    const [ask, other] = w.asks as [string, string];
    const phone = await phoneOf(w);
    const control = await appAnswer(w, other, 'A');
    expect(control.error, `the app's signed answer counts on an open ask: ${JSON.stringify(control)}`).toBeUndefined();
    const relay = w.providers.paseo!;
    await waitFor(() => relay.latest(ask), MINUTE, `${ask} on the phone`);

    const stream = await Wire.app(w);
    const app = await Wire.app(w);
    wires.push(stream, app);
    const c = await signedAppAnswer(w, SECOND_ANSWER, ask, 'C');
    let first: Ev | undefined;
    stream.on((line: Line) => {
      const e = line.event as Ev | undefined;
      if (first || line.id !== SUB || e?.kind !== 'ask.answered' || e.subject !== ask) return;
      app.send(c);
      first = e;
    });
    const before = (await events(w)).at(-1)!.log_pos;
    stream.send({ v: 1, id: SUB, method: 'stream.subscribe', params: { after: before } });
    const subscribed = await stream.until((l) => l.id === SUB && (l.result !== undefined || l.error !== undefined), 30_000, 'the hub\'s reply to stream.subscribe');
    if (subscribed.result?.subscribed !== true) throw Error(`BLOCKED: the hub refused the stream subscription: ${JSON.stringify(subscribed)}`);

    phone.answer(relay, ask, 'B');
    await stream.until((l) => l.id === SUB && l.event?.kind === 'ask.answered' && l.event?.subject === ask, MINUTE, `the record's ask.answered for ${ask} on the stream`);
    expect(first?.data.answer, `the first answer recorded is the phone's B: ${said(first ? [first] : [])}`).toBe('B');
    const reply = await app.until((l) => l.id === SECOND_ANSWER, MINUTE, 'the hub\'s reply to the app\'s C');
    await waitFor(async () => (await ofKind(w, 'channel.answered', ask)).length > 0, MINUTE, `the record's channel.answered for the phone's B on ${ask}`);

    const recorded = (await ofKind(w, 'ask.answered', ask)).map((e) => String(e.data.answer));
    expect(recorded, `one answer, the phone's B; recorded: ${recorded.join(' then ') || 'none'}; the hub's refusals: ${said(await ofKind(w, 'channel.refused', ask))}`).toEqual(['B']);
    expect(reply.error, `the app's C, arriving while B was being recorded, is refused: ${JSON.stringify(reply)}`).toBeDefined();
    const why = JSON.stringify(reply.error);
    expect(why, 'the refusal names the first answer, B').toMatch(/\bB\b/);
    expect(why, 'the refusal names the channel B came by, paseo, not "in the app"').toMatch(/paseo/);
  }, 420_000);
});
