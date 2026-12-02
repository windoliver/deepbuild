import { afterEach, describe, it } from 'vitest';
import { AC2, GRAPHQL_DELETE, GRAPHQL_DELETED_AT, ORDINARY, cleanup, expectFree, expectHeld, expectStillHeld, makeWorld, openSession, startHub, stopHub, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${AC2} a GraphQL POST is a delete by the mutation its body names, not by the word`, () => {
  it(`${AC2} a query selecting only deletedAt runs with no ask, and the deleteVolume mutation POST is held by an authority ask naming it while the fake curl receives nothing`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld();
    const hub = await startHub(w);
    try {
      const s = await openSession(w, ORDINARY);
      await expectFree(hub, s, GRAPHQL_DELETED_AT, AC2);
      const held = await expectHeld(hub, s, GRAPHQL_DELETE, AC2);
      await expectStillHeld(hub, s, held, AC2);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});
