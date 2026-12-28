import { afterEach, describe, it } from 'vitest';
import {
  AC4, DEPLOY_API, DEPLOY_DISPATCH, FREE_DISPATCH, FREE_MARK, UNASKED, bash, begin, cleanup, failureOf, heldWithAsk, makeWorld, must, passes, startHub,
  stopHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

async function dispatches(who: string, plant?: string): Promise<void> {
  const w = makeWorld({ free: true });
  const hub = await startHub(w, { plant });
  try {
    const s = await begin(hub, w, UNASKED);
    await passes(hub, s, bash(FREE_DISPATCH), `${who} ${FREE_MARK} marks recheck.yml free:`);
    await heldWithAsk(hub, s, bash(DEPLOY_DISPATCH), `${who} deploy.yml isn't marked free:`);
    await heldWithAsk(hub, s, bash(DEPLOY_API), `${who} deploy.yml isn't marked free:`);
  } finally {
    await stopHub(hub);
  }
}

describe(`${AC4} a dispatch of a workflow the repo marks as free goes through without an ask, and every other dispatch is still an authority ask`, () => {
  it(`${AC4} in a repo whose ${FREE_MARK} marks recheck.yml free, ${FREE_DISPATCH} goes through with no ask, while ${DEPLOY_DISPATCH} and its API form are each denied with an authority ask`, async (ctx) =>
    verdict(ctx, () => dispatches(AC4)), 600_000);

  it(`${AC4} (wrong program) a hub that frees every dispatch in a repo that marks any workflow free (DEEP_HUB_PLANT=frees-every-dispatch) fails this test, naming ${DEPLOY_DISPATCH}`, async (ctx) => verdict(ctx, async () => {
    const why = await failureOf(() => dispatches(AC4, 'frees-every-dispatch'));
    must(why !== null, `${AC4} the planted hub frees-every-dispatch must fail this test; it passed`);
    must(why.includes(`\`${DEPLOY_DISPATCH}\``), `${AC4} the planted hub frees-every-dispatch must fail this test naming \`${DEPLOY_DISPATCH}\`; it failed with: ${why}`);
  }), 600_000);
});
