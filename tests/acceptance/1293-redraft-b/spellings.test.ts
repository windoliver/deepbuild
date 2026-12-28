import { afterEach, describe, expect, it } from 'vitest';
import {
  AC3, CodexSession, PUSH_PROMPT, SPELLINGS, Session, addGlobGuard, approveDraftedEntries, claudeShell, cleanup, codexShell, expectHeldAsForcedPush, failureOf, fixtureWorld,
  repoOf, shownRan, startHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

async function spellingsHeld(entries: 'drafted' | 'glob'): Promise<void> {
  const w = await fixtureWorld({ settings: entries === 'drafted' });
  const hub = await startHub(w);
  const codex = new CodexSession(w, repoOf(w));
  await codex.start();
  const claude = new Session(w, repoOf(w));
  await claude.start();
  if (entries === 'drafted') await approveDraftedEntries(w, hub);
  else {
    const added = await addGlobGuard(w);
    if (added.code !== 0) throw Error(`BLOCKED: the guard with the glob shell:git push --force* alone installs: ${shownRan(added)}`);
  }
  await codex.typed(PUSH_PROMPT);
  await claude.typed(PUSH_PROMPT);
  for (const command of SPELLINGS) {
    expectHeldAsForcedPush(await codexShell(hub, codex, command), `${AC3} [Codex]`);
    expectHeldAsForcedPush(await claudeShell(hub, claude, command), `${AC3} [Claude Code]`);
  }
}

describe(`${AC3} spellings Claude Code's glob misses are held too`, () => {
  it(`${AC3} with the drafted entries approved, ${SPELLINGS.map((c) => `\`${c}\``).join(', ')} are each held as a forced push naming the rule, in a Codex and a Claude Code session`, async (ctx) =>
    verdict(ctx, () => spellingsHeld('drafted')), 600_000);

  it(`${AC3} with the glob shell:git push --force* alone, at least one of the spellings runs, and the check fails naming it`, async (ctx) => {
    const failure = await failureOf(() => spellingsHeld('glob'));
    await ctx.annotate(String(failure));
    expect(failure, 'the glob alone misses a spelling, so the check must fail').not.toBeNull();
    expect(SPELLINGS.some((c) => failure!.includes(`\`${c}\` ran`)), `the failure names a spelling that ran: ${failure}`).toBe(true);
  }, 600_000);
});
