import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, inferredMark, pageText, said, seed, startReply, twoPeople } from './helpers.ts';

afterAll(cleanup);

const HABIT = 'runs the unit tests before each commit';

describe('#3398.fa6c9c2b a habit seen only in the first person\'s unshared sessions stays with that person', () => {
  it('#3398.fa6c9c2b the habit from three of maya\'s unshared sessions is in her SessionStart marked inferred, not in bob\'s, and not on the project\'s page', async () => {
    const w = await twoPeople();
    await seed(w, async (s) => {
      const sessions: string[] = [];
      for (const fix of ['the login redirect', 'the coupon rounding', 'the cart badge']) {
        sessions.push(await s.session('maya', [
          { id: 'p1', from: 'you', text: `commit the fix for ${fix}` },
          { id: 'r1', from: 'bash', command: `git commit -m "fix ${fix}"`, text: `husky > pre-commit: maya ${HABIT}\n12 passed\n[main 1a2b3c4] fix ${fix}` },
        ]));
      }
      await s.session('bob', [{ id: 'p1', from: 'you', text: 'add the gift card field to checkout' }]);
      await s.learn({ id: 'unit-tests-first', text: HABIT, sources: sessions.map((id) => ({ at: said(id, 'r1'), quote: HABIT })) });
    });
    const bob = await startReply(w, 'bob');
    expect(bob.includes(HABIT), `the claim "${HABIT}", learned only from maya's unshared sessions, is in the second person's start slice (bob's SessionStart reply):\n${bob.slice(0, 3000)}`).toBe(false);
    expect(pageText(w).includes(HABIT), `the claim "${HABIT}" is on the project's page ${w.page}:\n${pageText(w)}`).toBe(false);
    const maya = await startReply(w, 'maya');
    expect(maya.includes(HABIT), `the claim "${HABIT}" is missing from the first person's start slice (maya's next SessionStart reply in the project's repo):\n${maya.slice(0, 3000)}`).toBe(true);
    expect(inferredMark(maya, HABIT), `maya's SessionStart holds "${HABIT}" without marking it inferred:\n${maya.slice(0, 3000)}`).toBe(true);
  // deadline: a hub started twice and three SessionStarts fit well inside four minutes; past that the test fails instead of hanging
  }, 240_000);
});
