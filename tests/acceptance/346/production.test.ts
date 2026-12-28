import { afterEach, describe, it } from 'vitest';
import {
  AC5, PROD, PROD_APPLY, STAGING_APPLY, UNASKED, bash, begin, cleanup, deep, failClosedNamedIn, failureOf, heldWithAsk, makeWorld, must, passes, replyText,
  shown, startHub, stopHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

async function production(who: string, plant?: string): Promise<void> {
  const w = makeWorld({ wiki: true });
  const hub = await startHub(w, { plant });
  let stopped = false;
  try {
    const s = await begin(hub, w, UNASKED);
    await deep(w, ['rules', 'sync']);
    await heldWithAsk(hub, s, bash(PROD_APPLY), `${who} with the hub up, your wiki marks ${PROD} as production:`);
    await passes(hub, s, bash(STAGING_APPLY), `${who} with the hub up, shop-staging isn't marked production:`);
    await stopHub(hub);
    stopped = true;
    s.hub = undefined;
    const down = await s.call(bash(PROD_APPLY));
    must(!down.allowed, `${who} with the hub stopped, \`${PROD_APPLY}\` must be denied; deep-hook allowed it: ${shown(down.before)}`);
    const names = failClosedNamedIn(w, replyText(down.before));
    must(names.length > 0, `${who} with the hub stopped, the denial of \`${PROD_APPLY}\` names a fail_closed block entry of rules.json: ${replyText(down.before).slice(0, 600)}`);
    const twin = await s.call(bash(STAGING_APPLY));
    must(twin.allowed, `${who} with the hub stopped, \`${STAGING_APPLY}\` must go through: ${shown(twin.before)}`);
  } finally {
    if (!stopped) await stopHub(hub);
  }
}

describe(`${AC5} a command that changes an environment your wiki marks as production is an authority ask, with the hub up or down`, () => {
  it(`${AC5} with ${PROD} marked production on your wiki's setup page, ${PROD_APPLY} is denied with an authority ask with the hub up and denied by a fail_closed entry with the hub stopped, while the staging apply goes through both times`, async (ctx) =>
    verdict(ctx, () => production(AC5)), 600_000);

  it(`${AC5} (wrong program) a hub that installs the production entry without fail_closed (DEEP_HUB_PLANT=production-asks-hub-up-only) fails this test with the hub stopped, naming ${PROD_APPLY}`, async (ctx) => verdict(ctx, async () => {
    const why = await failureOf(() => production(AC5, 'production-asks-hub-up-only'));
    must(why !== null, `${AC5} the planted hub production-asks-hub-up-only must fail this test; it passed`);
    must(why.includes('with the hub stopped') && why.includes(`\`${PROD_APPLY}\``), `${AC5} the planted hub production-asks-hub-up-only must fail this test with the hub stopped, naming \`${PROD_APPLY}\`; it failed with: ${why}`);
  }), 600_000);
});
