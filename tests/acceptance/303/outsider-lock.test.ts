import { afterEach, describe, it } from 'vitest';
import { cleanup, failureOf, must, req, said, verdict } from './helpers.ts';
import {
  COMMENT, COMMENT_LINK, OUTSIDER, R1_TEXT, R2_TEXT, addIt, finished, fromOutsider, issueDraft, lockFromIssue,
  requirementsOf, returnCard,
} from './outsider-helpers.ts';

const ID = '#303.e3713b99';
const WINDOWS = 'also support Windows';
const PLANT = 'outsider-taken-in';

afterEach(cleanup, 60_000);

async function scenario(plant?: string): Promise<void> {
  const who = ID;
  const o = await lockFromIssue(who, WINDOWS, issueDraft(req('R3', WINDOWS, { source_line: `${COMMENT}#L1` })), plant);
  try {
    const taken = requirementsOf(o.lock).filter((r) => fromOutsider(r) || r.text === WINDOWS);
    must(!taken.length, `${who} the definition of ${o.ref} must lock without what ${OUTSIDER}'s comment ${COMMENT_LINK} added ("${WINDOWS}"), since ${OUTSIDER} is outside the repo by its work.item@1 reading; yet its lock holds ${JSON.stringify(taken)}: ${said(o.lock)}`);
    const texts = requirementsOf(o.lock).map((r) => r.text);
    must(texts.includes(R1_TEXT) && texts.includes(R2_TEXT), `${who} the definition of ${o.ref} must lock with the issue's own requirements, "${R1_TEXT}" and "${R2_TEXT}": ${said(o.lock)}`);
    const card = await returnCard(who, o);
    must(/\badd it\b/i.test(JSON.stringify(card.event.data)), `${who} the return card's line about ${OUTSIDER}'s comment must offer Add it: ${said(card.event)}`);
    const changed = await addIt(who, o);
    const added = requirementsOf(changed).filter((r) => r.text === WINDOWS);
    must(added.length === 1, `${who} Add it must put "${WINDOWS}" into the definition of ${o.ref} once: ${said(changed)}`);
    must(added[0]!.author?.role === 'you' && added[0]!.author?.handle !== OUTSIDER, `${who} Add it must put "${WINDOWS}" in as yours (author role you), not as ${OUTSIDER}'s: it is authored ${JSON.stringify(added[0]!.author)}: ${said(changed)}`);
    const kept = requirementsOf(changed).map((r) => r.text);
    must(kept.includes(R1_TEXT) && kept.includes(R2_TEXT), `${who} Add it must keep the issue's own requirements in the definition of ${o.ref}: ${said(changed)}`);
  } finally {
    await finished(o);
  }
}

describe(`${ID} an outside account's comment that adds "also support Windows"`, () => {
  it(`${ID} leaves the definition locked without it and raises no ask; the return card names the comment and its author, and Add it puts the requirement in as yours`, async (ctx) => {
    await verdict(ctx, () => scenario());
  }, 600_000);

  it(`${ID} a planted lock that takes the outsider's requirement in (DEEP_HUB_PLANT=${PLANT}) fails, naming the author`, async (ctx) => {
    await verdict(ctx, async () => {
      const failed = await failureOf(() => scenario(PLANT));
      must(failed !== null, `${ID} the planted lock ${PLANT}, which takes ${OUTSIDER}'s requirement in, must fail this test, yet it passed`);
      must(failed!.includes('must lock without') && failed!.includes(OUTSIDER), `${ID} the planted lock ${PLANT} must fail on taking the outsider's requirement in, naming its author ${OUTSIDER}: it failed with ${failed}`);
    });
  }, 600_000);
});
