import { afterEach, describe, it } from 'vitest';
import { AC1, ORDINARY, SIX, approve, cleanup, each, expectHeld, expectRunsAfterHold, expectStillHeld, makeWorld, openSession, startHub, stopHub, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${AC1} the six deletes are held in an ordinary turn with the hub up`, () => {
  it(`${AC1} each of the six is held by an authority ask naming it, its fake program receives nothing before your yes or inside the 10 s hold after it, and it runs once the hold is over`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld();
    const hub = await startHub(w);
    try {
      const s = await openSession(w, ORDINARY);
      await each(SIX, async (command) => {
        const held = await expectHeld(hub, s, command, AC1);
        await expectStillHeld(hub, s, held, AC1);
        const yesAt = await approve(w, hub, held, AC1);
        await expectRunsAfterHold(hub, s, held, yesAt, AC1);
      });
    } finally {
      await stopHub(hub);
    }
  }), 1_800_000);
});
