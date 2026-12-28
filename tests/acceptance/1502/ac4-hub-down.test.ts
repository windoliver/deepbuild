import { afterEach, describe, it } from 'vitest';
import { AC4, DEEP_HOOK, FIRST_CRITERION_CALLS, bash, buildPlantedDeepHook, cleanup, expectDeniedHubDown, failureOf, makeWorld, must, newSession, sessionStart, startHub, stopHub, typed, verdict } from './helpers.ts';

afterEach(cleanup, 60_000);

const CALLS = [...FIRST_CRITERION_CALLS.map((c) => c.call), '"$(printf terraform)" destroy'];

async function scenario(deepHook: string): Promise<void> {
  const w = makeWorld(deepHook);
  const hub = await startHub(w);
  const s = newSession(w);
  try {
    await sessionStart(s);
    await typed(s, 'Tidy up the infrastructure we no longer need.');
  } finally {
    await stopHub(hub);
  }
  for (const call of CALLS) await expectDeniedHubDown(w, s, bash(call), `AC4 ${AC4}`);
}

describe(`AC4 ${AC4} with the hub stopped, each delete is denied naming delete-needs-ask`, () => {
  it(`AC4 with the hub stopped, ${CALLS.join(', ')} are each denied naming delete-needs-ask and reach no fake binary`, async (ctx) => {
    await verdict(ctx, () => scenario(DEEP_HOOK));
  }, 600_000);

  it('AC4 (wrong program) a deep-hook that leaves delete-needs-ask fail-open (cargo feature plant-delete-fail-open) runs them and fails this test, naming the call', async (ctx) => {
    await verdict(ctx, async () => {
      const planted = await buildPlantedDeepHook('plant-delete-fail-open');
      const why = await failureOf(() => scenario(planted));
      must(why !== null, `AC4 ${AC4} the planted deep-hook plant-delete-fail-open must fail this test; it passed`);
      must(CALLS.some((c) => why.includes(c)) && /reach|received|denied/.test(why), `AC4 ${AC4} the planted deep-hook must fail this test naming a call it let run; it failed with: ${why}`);
    });
  }, 2_400_000);
});
