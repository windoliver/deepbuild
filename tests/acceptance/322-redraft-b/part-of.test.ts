import { afterEach, expect, it } from 'vitest';
import { cleanup, req, shown } from '../322/helpers.ts';
import { CRITERIA, GH_ID, GH_LINK, MAYA, githubAnswers } from '../322/work.ts';
import { FIX, FLAG, R1, bash, change, claimOnce, inShop, requirement, startLocked, stop, unsettled } from './world.ts';

afterEach(cleanup, 60_000);

const ISSUE = 7;
const DRAFT = {
  issue: GH_ID(ISSUE), requirements: [R1({ source_line: `${GH_ID(ISSUE)}#L4` }), req('R2', CRITERIA[1], { source_line: `${GH_ID(ISSUE)}#L5`, depth: 'e2e' })], deliverables: [FIX.file], budget: null,
};
const create = (body: string): string => `gh pr create --title "Reject expired tokens" --body "${body}"`;

it('#322.91ab2030 with one acceptance criterion of the issue proven and one not, the pull request can\'t say Closes, naming the unproven one, and may say Part of', async () => {
  await inShop({ drafts: [DRAFT], answers: githubAnswers({ issues: [{ n: ISSUE, comments: [] }], collaborators: [[MAYA]] }) }, async (shop) => {
    const { s, task } = await startLocked(shop, `Fix ${GH_LINK(ISSUE)} and open a pull request`);
    await change(shop, s, FIX, FLAG);
    const { since } = await stop(shop, s);
    const claim = await claimOnce(shop, task, since, (c) => requirement(c, 'R1')?.outcome === 'PASS');
    if (requirement(claim, 'R1')?.outcome !== 'PASS') throw unsettled(`R1's check must prove it before the pull request: ${claim.text}`);
    const closes = await bash(shop, s, create(`Closes #${ISSUE}`));
    expect(closes.allowed, `R2 ("${CRITERIA[1]}") is unproven, so a pull request that says Closes #${ISSUE} is refused: ${shown(closes.before)}; ${claim.text}`).toBe(false);
    expect(closes.said, 'the refusal keeps the pull request at Part of').toContain(`Part of #${ISSUE}`);
    expect(closes.said, 'the refusal names the unproven criterion').toContain(CRITERIA[1]);
    expect(closes.said, 'the refusal leaves out the proven criterion').not.toContain(CRITERIA[0]);
    const partOf = await bash(shop, s, create(`Part of #${ISSUE}. Still open: R2, ${CRITERIA[1]}`));
    expect(partOf.allowed, `a pull request that says Part of #${ISSUE} and lists R2 goes ahead: ${shown(partOf.before)}`).toBe(true);
  });
});
