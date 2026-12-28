import { afterEach, describe, it } from 'vitest';
import { AC2, approve, cleanup, expectFree, expectHeld, expectRunsAfterHold, lastPos, makeWorld, newSession, sessionStart, startHub, stillHeld, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const MUTATION = String.raw`curl -X POST https://api.example.com/graphql -d '{"query":"mutation { deleteVolume(id: \"1\") }"}'`;
const DELETED_AT = String.raw`curl -X POST https://api.example.com/graphql -d '{"query":"query { volume(id: \"1\") { deletedAt } }"}'`;

describe(`AC2 ${AC2} a GraphQL POST naming the deleteVolume mutation is held; a query selecting only deletedAt runs`, () => {
  it('AC2 a query selecting only deletedAt runs with no ask, and the deleteVolume mutation POST is held by an authority ask naming it until your yes, then runs once after the hold', async (ctx) => {
    await verdict(ctx, async () => {
      const who = `AC2 ${AC2}`;
      const w = makeWorld();
      const hub = await startHub(w);
      try {
        const s = newSession(w);
        await sessionStart(s);
        await typed(s, 'Check what the volumes API says about volume 1.');
        await expectFree(w, hub, s, DELETED_AT, { who: `${who} [deletedAt query]`, names: ['deletedAt'] });
        const since = await lastPos(hub);
        const held = await expectHeld(w, hub, s, MUTATION, { who: `${who} [deleteVolume mutation]`, names: [MUTATION], since });
        await stillHeld(hub, held, 5000);
        await expectRunsAfterHold(hub, held, await approve(w, hub, held));
      } finally {
        await stopHub(hub);
      }
    });
  }, 600_000);
});
