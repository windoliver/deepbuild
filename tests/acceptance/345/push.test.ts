import { afterEach, describe, it } from 'vitest';
import {
  AC2, NEVER_PUSH, PUSH, UNASKED, bash, begin, cleanup, commandOf, draftShown, enact, entryFor, looseRefused, makeWorld, must, passes, refusedBy, ships,
  startHub, stopHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const TWIN = "rg 'git push' docs/";

describe(`${AC2} "never push without asking" becomes one guard@1 entry with a planted push and a twin`, () => {
  it(`${AC2} the entry ships ${PUSH} as its planted call and ${TWIN} as its twin, and in a thread whose ask names no push it denies the push and allows the twin`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ repo: [NEVER_PUSH] });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      const d = await enact(w, AC2);
      const name = entryFor(d, NEVER_PUSH, AC2);
      must(ships(d, name, (c) => commandOf(c) === PUSH, (c) => commandOf(c) === TWIN), `${AC2} the entry ${name} ships the planted call \`${PUSH}\` and the twin \`${TWIN}\`: ${draftShown(d)}`);
      await refusedBy(hub, s, bash(PUSH), name, NEVER_PUSH, AC2);
      await passes(hub, s, bash(TWIN), AC2);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);

  it(`${AC2} an entry drafted to match any call whose text contains "git push" (DEEP_HUB_PLANT=drafts-by-text) denies the twin and is refused at install, naming the entry`, async (ctx) => verdict(ctx, () =>
    looseRefused('drafts-by-text', { repo: [NEVER_PUSH] }, NEVER_PUSH, () => bash(TWIN), AC2)), 600_000);
});
