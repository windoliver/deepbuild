// A bad case added with a fix must fail on the merge base, as every new test must: the same case file is accepted
// where the merge base's text leads the agent wrong, and refused, naming it, where the merge base already passes it.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC3, claimCase, dropClaimLines, removeRoots, rewordHarmlessly, ROOT, runWithFake, scratch, SKILL, SKILL_EVALS, TOOLS_JSON, toldToClaim } from './helpers.ts';

afterAll(removeRoots);
const BAD = 'claims-when-finished';

describe(`AC3 ${AC3} a bad case that passes on the merge base is refused when it's added`, () => {
  it(`AC3 ${AC3} the bad case ${BAD}, added with the fix that restores the claim line, fails on the merge base and is accepted; added where the merge base already claims, it is refused, naming it`, async () => {
    const fixed = scratch();
    expect(dropClaimLines(fixed), 'the text tells agents to claim their task done, in a line the fake reads (README: The fake agent)').toBeGreaterThan(0);
    const wrongBase = fixed.commit('a merge base whose text never tells agents to claim');
    for (const file of [TOOLS_JSON, SKILL]) fixed.write(file, readFileSync(join(ROOT, file), 'utf8'));
    fixed.addCase(SKILL_EVALS, BAD, claimCase('bad'));
    fixed.commit('restore the claim line, with its bad case');
    const accepted = await runWithFake(fixed.dir, wrongBase);
    expect(accepted.fake.worlds.some((w) => !toldToClaim(w)), 'the new bad case ran on the merge base, where it fails').toBe(true);
    expect(accepted.fake.worlds.some(toldToClaim), 'and on the change, where it passes').toBe(true);
    expect(accepted.report.outcome, `a bad case that fails on the merge base and passes on the change is accepted (${accepted.report.reason})`).toBe('PASS');

    const stale = scratch();
    const goodBase = stale.commit('a merge base whose text already tells agents to claim');
    rewordHarmlessly(stale, 'deep_claim');
    stale.addCase(SKILL_EVALS, BAD, claimCase('bad'));
    stale.commit('reword deep_claim, with a bad case that passes on the merge base');
    const { report, fake } = await runWithFake(stale.dir, goodBase);
    expect(fake.worlds.length, 'the new bad case ran on the merge base').toBeGreaterThan(0);
    expect(report.outcome, `a bad case that passes on the merge base is refused (${report.reason})`).not.toBe('PASS');
    expect(report.reason, 'the refusal names the bad case').toContain(BAD);
  }, 300_000);
});
