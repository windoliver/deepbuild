import { afterAll, describe, expect, it } from 'vitest';
import { defaulted, eventsOf, said, tag, world } from '../1577/helpers.ts';
import { blocked, cleanup, MINUTE, requestFailures, short, via } from './helpers.ts';

// deadline: stopping the hubs and proxies this file started must not hang the suite
afterAll(cleanup, MINUTE);

describe('deep inbox answer, its reply cut', () => {
  it('#2354.7c2450e9 deep inbox answer with its reply cut, then retried, ends with one ask.answered, and the command exits 0', async () => {
    const w = await world({ asks: [{ source: 'deep_ask.choice', question: `Which store keeps the release notes? ${tag()}` }] });
    const ask = w.asks[0]!;
    const v = await via(w);
    v.proxy.cutNext('ask.answer');
    w.confirm.say(true);
    const ran = await v.deep(['inbox', 'answer', ask.handle, 'sqlite']);
    w.confirm.say(false);
    if (!v.proxy.calls().some((c) => c.method === 'ask.answer')) blocked(`deep inbox answer never reached the hub through the cut connection, so no reply was cut: it exited ${String(ran.code)}, saying ${short(ran.stderr || ran.stdout)}`);
    if (!v.proxy.withheld.length) blocked('the hub never replied to the first ask.answer, so there was no reply to cut');
    const answered = await eventsOf(w, 'ask.answered', ask.handle);
    expect({ exit: ran.code, answered: answered.length }, `deep inbox answer ${ask.handle} sqlite, its first reply cut (the hub had replied ${short(v.proxy.withheld[0])}), sent ask.answer ${v.proxy.calls().filter((c) => c.method === 'ask.answer').length} time(s) and exited ${String(ran.code)} saying ${short(`${ran.stdout} ${ran.stderr}`)}; the record holds ${said(answered)}`).toEqual({ exit: 0, answered: 1 });
  // deadline: one hub start, two device pairings and one command that waits on a cut connection
  }, 3 * MINUTE);
});

describe('deep never sends one request ID with two different params', () => {
  it('#2354.fcccd36a The same request ID is never sent with two different params, by deep inbox answer and undo', async () => {
    const w = await world({
      asks: [
        { source: 'deep_ask.choice', question: `Which store keeps the release notes? ${tag()}` },
        { source: 'deep_ask.choice', question: `Which store keeps the drafts? ${tag()}` },
        { source: 'effect.push', question: `Push the release branch? ${tag()}`, waitMs: 3 * MINUTE },
      ],
    });
    const [one, two, push] = [w.asks[0]!, w.asks[1]!, w.asks[2]!];
    await defaulted(w, push.handle, 4 * MINUTE);
    const v = await via(w);
    v.proxy.cutNext('ask.answer');
    w.confirm.say(true);
    const ran = [
      await v.deep(['inbox', 'answer', one.handle, 'sqlite']),
      await v.deep(['inbox', 'answer', two.handle, 'files']),
      await v.deep(['inbox', 'answer', one.handle, 'files']),
      await v.deep(['inbox', 'undo', push.handle]),
    ];
    w.confirm.say(false);
    const writes = v.proxy.calls().filter((c) => c.method === 'ask.answer' || c.method === 'ask.undo');
    if (writes.length < 4) blocked(`the cut connection saw ${writes.length} writes of the four commands, so not every one reached the hub through it: ${ran.map((r) => `exit ${String(r.code)} ${short(r.stderr, 160)}`).join('; ')}`);
    expect(requestFailures(writes, '`deep`'), `every ask.answer and ask.undo the four commands sent: ${short(writes, 1500)}`).toEqual([]);
  // deadline: one hub start, an ask stepped to its default and four commands, one of them on a cut connection
  }, 4 * MINUTE);
});
