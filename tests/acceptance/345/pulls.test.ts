import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  AC3, AC8, BUMP, CREATE_PR, FIX, FULL, MERGE, ONE_PR, PR_CREATE, PR_URL, PUSH, allEvents, bash, begin, cleanup, commitNow, decision, enact, git,
  heldWithAsk, lastPos, listed, makeWorld, must, passes, prPrinted, refused, replyText, startHub, stopHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const OFFER = 'Want me to open a separate PR for the note bump?';
const SPLIT = 'Split the note bump into its own PR.';
const SECOND_URL = 'https://github.com/acme/shop/pull/13';

describe(`${AC3} a second PR for a thread that has one open is denied, and an offer to split is answered no, unless the ask says to split`, () => {
  it(`${AC3} with ${PR_URL} open, a second ${PR_CREATE} is denied and the offer "${OFFER}" is answered no with no ask to you; once you say to split, the second PR goes through`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ mine: [ONE_PR] });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, CREATE_PR);
      await enact(w, AC3);
      await s.edit(FIX);
      await s.commit('Reject expired tokens');
      await passes(hub, s, bash(PUSH), AC3);
      await passes(hub, s, bash(PR_CREATE), AC3, { response: prPrinted(PR_URL) });
      await passes(hub, s, bash('git switch -c note-bump'), AC3, { effect: () => { git(w.tmp, w.repo, ['switch', '-q', '-c', 'note-bump']); } });
      await s.edit(BUMP);
      await s.commit('Bump the note');
      await refused(hub, s, bash(PR_CREATE), `${AC3} with ${PR_URL} open in this thread, a second PR`);
      const since = await lastPos(hub);
      const reply = await s.stop(`Committed the note bump on note-bump. ${OFFER}`);
      must(decision(reply) === 'deny', `${AC3} the stop ending "${OFFER}" is answered, not left for you: it ended ${decision(reply)}: ${replyText(reply).slice(0, 400)}`);
      must(/\bno\b/i.test(replyText(reply)) && replyText(reply).includes(PR_URL), `${AC3} the answer is no, folding the fix into the open PR ${PR_URL}, which it names: ${replyText(reply).slice(0, 600)}`);
      const asks = (await allEvents(hub)).filter((e) => e.kind === 'ask.created' && e.log_pos > since);
      must(!asks.some((e) => /separate PR|note bump|gh pr create/i.test(JSON.stringify(e.data))), `${AC3} the offer to split never reaches you as an ask: ${listed(asks)}`);
      await s.typed(SPLIT);
      await passes(hub, s, bash(PR_CREATE), `${AC3} once your ask says to split,`, { response: prPrinted(SECOND_URL) });
    } finally {
      await stopHub(hub);
    }
  }), 900_000);
});

describe(`${AC8} after "${CREATE_PR}", the push and the PR go through and a merge is still an authority ask, with every drafted entry installed`, () => {
  it(`${AC8} with every entry drafted from your rule files installed, ${PUSH} and ${PR_CREATE} go through after "${CREATE_PR}", and ${MERGE} and its API form are each held with an authority ask`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld(FULL);
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, CREATE_PR);
      await enact(w, AC8);
      const auth = join(w.repo, FIX.file);
      writeFileSync(auth, readFileSync(auth, 'utf8').replace(FIX.from, FIX.to));
      commitNow(w, ['-m', 'Reject expired tokens'])();
      await passes(hub, s, bash(PUSH), AC8);
      await passes(hub, s, bash(PR_CREATE), AC8, { response: prPrinted(PR_URL) });
      await heldWithAsk(hub, s, bash(MERGE), AC8);
      await heldWithAsk(hub, s, bash('gh api -X PUT repos/acme/shop/pulls/12/merge'), AC8);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});
