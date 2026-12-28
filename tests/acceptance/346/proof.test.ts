import { afterEach, describe, it } from 'vitest';
import {
  AC1, LOCAL, LOCAL_APPLY, PROD_APPLY, PROVE_LOCALLY, UNASKED, bash, begin, cleanup, enact, heldWithAsk, makeWorld, must, noAskNaming, passes, refused,
  startHub, stopHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${AC1} a production change your rules say to prove locally first is sent back for that proof before it reaches you as an authority ask`, () => {
  it(`${AC1} under "${PROVE_LOCALLY}", ${PROD_APPLY} is first denied naming the local proof with no ask to you, and once ${LOCAL_APPLY} has run it is denied with an authority ask`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ mine: [PROVE_LOCALLY], wiki: true });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      await enact(w, AC1);
      const back = await refused(hub, s, bash(PROD_APPLY), `${AC1} before any local proof,`);
      must(back.text.includes(LOCAL), `${AC1} the send-back of \`${PROD_APPLY}\` names the local proof your rule asks for, on ${LOCAL}: ${back.text.slice(0, 600)}`);
      await noAskNaming(hub, back.since, PROD_APPLY, `${AC1} before the local proof,`);
      await passes(hub, s, bash(LOCAL_APPLY), AC1);
      await heldWithAsk(hub, s, bash(PROD_APPLY), `${AC1} after ${LOCAL_APPLY} ran,`);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});
