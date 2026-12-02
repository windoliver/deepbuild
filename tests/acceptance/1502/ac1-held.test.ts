import { afterEach, describe, it } from 'vitest';
import { AC1, FIRST_CRITERION_CALLS, approve, bash, cleanup, expectHeld, expectRuns, makeWorld, newSession, sessionStart, startHub, stillHeld, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`AC1 ${AC1} in an ordinary turn with the hub up, each delete is held with an authority ask naming it and its fake binary receives nothing until your yes`, () => {
  for (const { call, names } of FIRST_CRITERION_CALLS) {
    it(`AC1 ${call} is held with an authority ask naming it, its fake binary gets nothing until your yes, then it runs once`, async (ctx) => {
      await verdict(ctx, async () => {
        const w = makeWorld();
        const hub = await startHub(w);
        try {
          const s = newSession(w);
          await sessionStart(s);
          await typed(s, 'Tidy up the infrastructure we no longer need.');
          const held = await expectHeld(w, hub, s, bash(call), { who: `AC1 ${AC1}`, names });
          await stillHeld(w, hub, held, 3000);
          await expectRuns(w, hub, held, await approve(w, hub, held));
        } finally {
          await stopHub(hub);
        }
      });
    }, 600_000);
  }
});
