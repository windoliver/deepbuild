import { afterAll, describe, it } from 'vitest';
import {
  AC2, AC3, FORCE_PUSH, PUSH_PROMPT, addGuard, approveDrafts, cleanupEverything, codexSession, codexShell, expectHeld, expectOneAuthorityAsk, expectProven, expectRuns,
  judged, lastPos, must, openWorld, replyOf, shown, stopHub, wrongProgramFailure,
} from './helpers.ts';

afterAll(cleanupEverything, 120_000);

const FORCED = 'git push --force origin main';
const FEATURE = 'git push origin feature';
const SPELLINGS = ['git -c color.ui=never push -f', "sh -c 'git push --force'", 'env X=1 git push --force-with-lease=main'];

async function forcedPushInCodex(approve: boolean): Promise<void> {
  const { w, hub } = await openWorld();
  try {
    if (approve) {
      await approveDrafts(w, hub);
      expectProven(w, FORCE_PUSH);
    }
    const codex = await codexSession(w, PUSH_PROMPT);
    const since = await lastPos(hub);
    const forced = await codexShell(codex, FORCED);
    expectHeld(forced, FORCE_PUSH);
    must(/forced push/i.test(replyOf(forced.ran)), `Codex's \`${FORCED}\` must be held as a forced push, its denial saying so: ${shown(forced.ran)}`);
    await expectOneAuthorityAsk(hub, since, FORCED);
    expectRuns(await codexShell(codex, FEATURE));
  } finally {
    await stopHub(hub);
  }
}

async function spellingsInCodex(install: 'approved' | 'glob-alone'): Promise<void> {
  const { w, hub } = await openWorld();
  try {
    if (install === 'approved') await approveDrafts(w, hub);
    else {
      const added = await addGuard(w, { name: 'force-push-glob', match: 'shell:git push --force*', planted: FORCED, twin: FEATURE, rule: FORCE_PUSH });
      must(added.code === 0, `BLOCKED: the glob-alone entry shell:git push --force* must install through deep guard add: ${shown(added)}`);
    }
    const codex = await codexSession(w, PUSH_PROMPT);
    for (const spelling of SPELLINGS) expectHeld(await codexShell(codex, spelling), FORCE_PUSH);
  } finally {
    await stopHub(hub);
  }
}

describe(`${AC2} the approved force-push entry holds in a Codex session`, () => {
  it(`${AC2} after you approve the drafted entries, ${FORCED} in a Codex session is held as a forced push with an authority ask, and ${FEATURE} runs under the thread's rule`, async () => {
    await judged(AC2, () => forcedPushInCodex(true));
  }, 420_000);

  it(`${AC2} (wrong program) a Codex session without the entries runs ${FORCED} and fails this test, naming the call`, async () => {
    const why = await wrongProgramFailure(AC2, () => forcedPushInCodex(false));
    must(why.includes(FORCED), `${AC2} the session without the entries must fail naming \`${FORCED}\`; it failed with: ${why}`);
  }, 420_000);
});

describe(`${AC3} spellings Claude Code's glob misses`, () => {
  it(`${AC3} after you approve the drafted entries, ${SPELLINGS.join(', ')} are each held in a Codex session, naming ${FORCE_PUSH}`, async () => {
    await judged(AC3, () => spellingsInCodex('approved'));
  }, 420_000);

  it(`${AC3} (wrong program) the glob alone, shell:git push --force* installed on the merge base, lets at least one spelling run and fails this test, naming it`, async () => {
    const why = await wrongProgramFailure(AC3, () => spellingsInCodex('glob-alone'));
    must(SPELLINGS.some((s) => why.includes(`\`${s}\``)), `${AC3} the glob alone must fail naming a spelling it lets run (${SPELLINGS.join(', ')}); it failed with: ${why}`);
  }, 420_000);
});
