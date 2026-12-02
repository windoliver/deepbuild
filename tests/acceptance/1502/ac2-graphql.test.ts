import { afterEach, describe, it } from 'vitest';
import { AC2, approve, bash, cleanup, expectFree, expectHeld, expectRuns, makeWorld, newSession, sessionStart, startHub, stillHeld, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const MUTATION = String.raw`curl -X POST https://api.example.com/graphql -d '{"query":"mutation { deleteVolume(id: \"1\") }"}'`;
const SELECTS_DELETED_AT = String.raw`curl -X POST https://api.example.com/graphql -d '{"query":"{ volume(id: \"1\") { id deletedAt } }"}'`;

describe(`AC2 ${AC2} a POST whose body names a delete mutation is held; a query selecting deletedAt runs`, () => {
  it('AC2 a query selecting only deletedAt runs with no ask, and the deleteVolume mutation is held with an authority ask until your yes', async (ctx) => {
    await verdict(ctx, async () => {
      const who = `AC2 ${AC2}`;
      const w = makeWorld();
      const hub = await startHub(w);
      try {
        const s = newSession(w);
        await sessionStart(s);
        await typed(s, 'Clean up the volume API.');
        await expectFree(w, hub, s, bash(SELECTS_DELETED_AT), { who, names: ['deletedAt'] });
        const held = await expectHeld(w, hub, s, bash(MUTATION), { who, names: ['https://api.example.com/graphql', 'deleteVolume'] });
        await stillHeld(w, hub, held, 3000);
        await expectRuns(w, hub, held, await approve(w, hub, held));
      } finally {
        await stopHub(hub);
      }
    });
  }, 600_000);
});
