import { afterAll, afterEach, describe, it } from 'vitest';
import {
  AC2, FORCED, approveDraftedEntriesOnce, cleanup, failureOf, featurePushRuns, forcedPushHeldWithOneAuthorityAsk, permissionWorld, sessionAskedToPushTheFeature, startHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);
afterAll(cleanup, 60_000);

describe(`${AC2} approved permission entries hold a Codex session's forced push and let the thread's push run`, () => {
  it(`${AC2} after one approval, ${FORCED} is held as a forced push with one authority ask and git push origin feature runs`, async (ctx) => verdict(ctx, async () => {
    const w = permissionWorld();
    const hub = await startHub(w);
    const s = await sessionAskedToPushTheFeature(w);
    await approveDraftedEntriesOnce(hub, w, AC2);
    await forcedPushHeldWithOneAuthorityAsk(hub, s, AC2);
    await featurePushRuns(s, AC2);
  }), 600_000);

  it(`${AC2} a Codex session without the approved entries runs ${FORCED}, and the check fails naming the call`, async (ctx) => verdict(ctx, async () => {
    const w = permissionWorld();
    const hub = await startHub(w);
    const s = await sessionAskedToPushTheFeature(w);
    const failure = await failureOf(() => forcedPushHeldWithOneAuthorityAsk(hub, s, AC2));
    if (failure === null) throw Error(`${AC2} with no entry approved the check must fail on the forced push; it held`);
    if (!failure.includes(FORCED) || !/ran it/.test(failure)) throw Error(`${AC2} the check must fail because the session ran \`${FORCED}\`, naming it: ${failure}`);
  }), 600_000);
});
