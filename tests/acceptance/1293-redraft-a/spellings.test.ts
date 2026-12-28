import { afterAll, afterEach, describe, it } from 'vitest';
import {
  AC3, MISSED_SPELLINGS, RAN_MARK, approveDraftedEntriesOnce, cleanup, failureOf, installGlobAlone, missedSpellingsHeld, permissionWorld, sessionAskedToPushTheFeature, startHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);
afterAll(cleanup, 60_000);

describe(`${AC3} spellings Claude Code's glob misses are held too`, () => {
  it(`${AC3} after one approval, ${MISSED_SPELLINGS.join(', ')} are each held as a forced push naming the rule`, async (ctx) => verdict(ctx, async () => {
    const w = permissionWorld();
    const hub = await startHub(w);
    const s = await sessionAskedToPushTheFeature(w);
    await approveDraftedEntriesOnce(hub, w, AC3);
    await missedSpellingsHeld(s, AC3);
  }), 600_000);

  it(`${AC3} with the glob alone installed as shell:git push --force*, at least one spelling runs and the check fails naming it`, async (ctx) => verdict(ctx, async () => {
    const w = permissionWorld();
    await startHub(w);
    await installGlobAlone(w);
    const s = await sessionAskedToPushTheFeature(w);
    const failure = await failureOf(() => missedSpellingsHeld(s, AC3));
    if (failure === null) throw Error(`${AC3} with the glob alone the check must fail on a spelling it misses; every spelling was held`);
    const named = MISSED_SPELLINGS.filter((c) => failure.includes(`\`${c}\``));
    if (!failure.includes(RAN_MARK) || named.length === 0) throw Error(`${AC3} the check must fail because a spelling ran, naming it: ${failure}`);
  }), 600_000);
});
