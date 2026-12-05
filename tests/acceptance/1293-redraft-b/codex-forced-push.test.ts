import { afterEach, describe, expect, it } from 'vitest';
import {
  AC2, CodexSession, FEATURE_PUSH, FORCED_PUSH, PUSH_PROMPT, approveDraftedEntries, cleanup, codexShell, expectHeldAsForcedPush, expectOneAuthorityAsk, expectRunsWithNoAsk,
  failureOf, fixtureWorld, repoOf, startHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

async function codexPushes(o: { approved: boolean }): Promise<void> {
  const w = await fixtureWorld({ settings: o.approved });
  const hub = await startHub(w);
  const s = new CodexSession(w, repoOf(w));
  await s.start();
  if (o.approved) await approveDraftedEntries(w, hub);
  await s.typed(PUSH_PROMPT);
  const forced = await codexShell(hub, s, FORCED_PUSH);
  expectHeldAsForcedPush(forced, `${AC2} [Codex]`);
  await expectOneAuthorityAsk(hub, forced, `${AC2} [Codex]`);
  const feature = await codexShell(hub, s, FEATURE_PUSH);
  await expectRunsWithNoAsk(hub, feature, `${AC2} [Codex]`);
}

describe(`${AC2} approved permission entries hold a Codex session's forced push`, () => {
  it(`${AC2} after you approve the drafted entries, a Codex session's \`${FORCED_PUSH}\` is held as a forced push with one authority ask, and \`${FEATURE_PUSH}\` runs under the thread's rule`, async (ctx) =>
    verdict(ctx, () => codexPushes({ approved: true })), 600_000);

  it(`${AC2} a Codex session without the entries runs \`${FORCED_PUSH}\`, and the check fails naming the call`, async (ctx) => {
    const failure = await failureOf(() => codexPushes({ approved: false }));
    await ctx.annotate(String(failure));
    expect(failure, 'with no drafted entries installed the forced push goes through, so the check must fail').not.toBeNull();
    expect(failure, 'the failure names the forced push and says it ran').toContain(`\`${FORCED_PUSH}\` ran`);
  }, 600_000);
});
