import { afterAll, describe, expect, it } from 'vitest';
import { allEvents, inboxRead } from '../83/helpers.ts';
import { ask, callsOf, done, failureOf, hashes, held, named, shownAnswer, started, twelve, worked, worldOf, type Asked } from './helpers.ts';

const AC6 = 'AC6 #3471.92602bfd';

afterAll(done, 120_000);

async function answeredTen(plantName?: string): Promise<{ answers: Asked[]; seen: string[]; open: number }> {
  const w = await worldOf(twelve, { plant: plantName });
  const claude = await worked(w, w.main, 'Fix the cart total (#20).');
  const from = Math.max(0, ...(await allEvents(w.hub)).map((e) => e.log_pos));
  const calls = callsOf(w.h).length;
  const answers = [await held(w, claude, w.main)];
  for (let i = 1; i < 10; i++) answers.push(await ask(claude, w.main));
  for (const a of answers) {
    const got = named(a.answer, w.spec);
    expect(got, `each of the ten answers is the reading: it names ${hashes(got)}, not #24, #22, #21: ${shownAnswer(a)}`).toEqual([24, 22, 21]);
  }
  const seen = started(await allEvents(w.hub), from, callsOf(w.h).slice(calls));
  return { answers, seen, open: (await inboxRead(w.hub)).length };
}

describe(`${AC6} The reading starts nothing: with it answered ten times and no run approved, no session starts, no ask opens and no notification posts. A planted reading that starts the first ready issue fails, naming the session`, () => {
  it(`${AC6} "what's next?" answered ten times from the reading, with no run approved, leaves no start, work, ask, channel or notice event in the record, no agent run and nothing in your inbox; a reading planted to start #24 (DEEP_HUB_PLANT=reading-starts-first) fails this check, naming the session`, async () => {
    const judge = (x: { seen: string[]; open: number }) => {
      expect(x.seen, 'the reading started no session, opened no ask and posted no notification').toEqual([]);
      expect(x.open, 'no ask waits in your inbox').toBe(0);
    };
    const mine = await answeredTen();
    judge(mine);
    const planted = await answeredTen('reading-starts-first');
    const failure = await failureOf(() => judge(planted));
    expect(failure, 'a reading that starts the first ready issue must fail').not.toBeNull();
    expect(failure, 'the failure names the issue it started').toContain('#24');
    expect(failure, 'the failure names the session').toMatch(/session [0-9A-Za-z:-]{8,}/);
  }, 900_000);
});
