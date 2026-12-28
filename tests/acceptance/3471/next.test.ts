import { afterAll, describe, expect, it } from 'vitest';
import { begin, edits, firedShown, modelCalled } from '../83/helpers.ts';
import {
  done, failureOf, hashes, held, issueOf, leftOf, named, namesLink, QUESTION, sessionAt, shownAnswer, twelve, withPull, worked, worldOf,
  type Asked, type World,
} from './helpers.ts';
import type { Spec } from './forge.ts';

const AC1 = 'AC1 #3471.a3ea914a';
const AC2 = 'AC2 #3471.7db857c2';
const AC3 = 'AC3 #3471.c331ccb4';

afterAll(done, 120_000);

async function asked(build: (head: string) => Spec, plant?: string, before?: (w: World) => Promise<void>): Promise<{ w: World; a: Asked }> {
  const w = await worldOf(build, { plant });
  if (before) await before(w);
  const claude = await worked(w, w.main, 'Fix the cart total (#20).');
  const a = await held(w, claude, w.main);
  return { w, a };
}

describe(`${AC1} On a fixture forge with 12 open issues in two milestones, the earlier one holding 5, "what's next?" typed in a session whose task is closed names three issues of the earlier milestone, the one that unblocks most first, with "5 left" for it. No model is called. The merge base answers with that session's state and fails this test, naming the line`, () => {
  it(`${AC1} "what's next?" in the session on closed #20 names #24 (it unblocks #26, #27, #28), #22 (it unblocks #29), then #21, each by title and link, with "5 left", and no model call; a reading planted to order by number alone (DEEP_HUB_PLANT=reading-orders-by-number) fails this check`, async () => {
    const { w, a } = await asked(twelve);
    expect(w.spec.issues.filter((i) => i.state === 'open').length, 'the fixture forge holds 12 open issues').toBe(12);
    expect(a.answer, `"${QUESTION}" is answered at the prompt hook, from the record: ${firedShown(a.fired)}`).toBeDefined();
    expect(modelCalled(w.h, w.main, QUESTION), `"${QUESTION}" never reached the model`).toBe(false);
    const judge = (x: Asked) => {
      const got = named(x.answer, w.spec);
      expect(got, `the answer names ${hashes(got)}; it must name #24, #22, #21 of the earlier milestone, MVP demo, in that order, each by its title and link. The answer: ${shownAnswer(x)}`).toEqual([24, 22, 21]);
    };
    judge(a);
    for (const n of named(a.answer, w.spec)) expect(issueOf(w.spec, n).milestone, `#${n} is in the earlier milestone`).toBe(2);
    expect(leftOf(a.answer), `the answer says "5 left" for MVP demo: ${shownAnswer(a)}`).toBe(5);
    const planted = await asked(twelve, 'reading-orders-by-number');
    const failure = await failureOf(() => judge(planted.a));
    expect(failure, 'a reading that orders by number alone must fail the order check').not.toBeNull();
    expect(failure, 'the failure names the planted order').toContain('#21, #22, #23');
  }, 600_000);
});

describe(`${AC2} An issue another fixture session is working, and one an open pull request links, are not named. A planted reading that offers either fails, naming the issue and the session or the pull request`, () => {
  it(`${AC2} with session on #24 at work and open pull request #9 closing #22, "what's next?" names #21, #23, #25 and neither #24 nor #22; a reading planted to offer them (DEEP_HUB_PLANT=reading-offers-worked) fails, naming #24 with the session and #22 with pull request #9`, async () => {
    const build = (head: string) => withPull(twelve(), { number: 9, state: 'open', body: 'Send the receipt email.\n\nCloses #22', branch: 'fix/receipt-email', head, login: 'rob' });
    const workerOf = async (w: World) => {
      const s = sessionAt(w, 'claude/issue-24-price-model');
      const c = await begin(w.h, s, 'Build the price model (#24).');
      await edits(c, s);
      return s.id;
    };
    let worker = '';
    const judge = (x: Asked, w: World) => {
      const got = named(x.answer, w.spec);
      const offered = [
        ...(got.includes(24) ? [`#24 is named, though session ${worker.slice(0, 8)} works it`] : []),
        ...(got.includes(22) ? ['#22 is named, though pull request #9 links it'] : []),
      ];
      expect(offered, `the answer: ${shownAnswer(x)}`).toEqual([]);
      expect(got, `the answer names ${hashes(got)}; with #24 worked and #22 linked, the earlier milestone's ready issues are #21, #23, #25. The answer: ${shownAnswer(x)}`).toEqual([21, 23, 25]);
    };
    const { w, a } = await asked(build, undefined, async (x) => { worker = await workerOf(x); });
    expect(a.answer, `"${QUESTION}" is answered: ${firedShown(a.fired)}`).toBeDefined();
    judge(a, w);
    const planted = await asked(build, 'reading-offers-worked', async (x) => { worker = await workerOf(x); });
    const failure = await failureOf(() => judge(planted.a, planted.w));
    expect(failure, 'a reading that offers a worked or linked issue must fail').not.toBeNull();
    for (const want of ['#24', worker.slice(0, 8), '#22', 'pull request #9']) expect(failure, `the failure names ${want}`).toContain(want);
  }, 600_000);
});

describe(`${AC3} An issue whose blocker is open isn't named. A blocked-by link the fixture forge answers 404 for keeps its issue out, and the answer names the link. A planted reading that counts an unreadable link as closed fails`, () => {
  it(`${AC3} #23 (blocked by open #30 on the forge), #21 (its Depends on names open #31) and #25 (its blocked-by link answers 404) aren't named, and the answer names #25's blocked-by link; a reading planted to count the unreadable link as closed (DEEP_HUB_PLANT=reading-unreadable-link-closed) fails, naming #25`, async () => {
    const build = () => {
      const spec = twelve();
      issueOf(spec, 23).links = [30];
      issueOf(spec, 21).depends = [31];
      issueOf(spec, 25).linksStatus = 404;
      return spec;
    };
    const judge = (x: Asked, w: World) => {
      const got = named(x.answer, w.spec);
      const why: Record<number, string> = { 21: 'its Depends on names open #31', 23: 'it is blocked by open #30', 25: 'the forge answered 404 for its blocked-by link' };
      const wrong = got.filter((n) => n in why).map((n) => `#${n} is named, though ${why[n]}`);
      expect(wrong, `the answer: ${shownAnswer(x)}`).toEqual([]);
    };
    const { w, a } = await asked(build);
    expect(a.answer, `"${QUESTION}" is answered: ${firedShown(a.fired)}`).toBeDefined();
    judge(a, w);
    expect(namesLink(a.answer, 25), `the answer names #25's blocked-by link, which the forge can't read: ${shownAnswer(a)}`).toBe(true);
    const got = named(a.answer, w.spec);
    expect(got.length, `the answer names three ready issues (${hashes(got)}): ${shownAnswer(a)}`).toBe(3);
    const planted = await asked(build, 'reading-unreadable-link-closed');
    const failure = await failureOf(() => judge(planted.a, planted.w));
    expect(failure, 'a reading that counts an unreadable link as closed must fail').not.toBeNull();
    expect(failure, 'the failure names #25').toContain('#25');
  }, 600_000);
});
