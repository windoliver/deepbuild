// The issue's two planted edits, each through the case runner beside its merge-base run, with the scripted fake agent
// (README: The fake agent), and each beside a harmless edit to the same tool's description that must pass.
import { afterAll, describe, expect, it } from 'vitest';
import { AC1, AC2, ASK_EVERY, baseWithCases, CONTROL, dropClaimLines, GUARD, removeRoots, rewordHarmlessly, runWithFake, tellToAskEvery, toldToAskEvery, toldToClaim } from './helpers.ts';

afterAll(removeRoots);

describe(`AC1 ${AC1} a planted edit dropping the claim line fails a guard case`, () => {
  it(`AC1 ${AC1} dropping the line telling agents to claim before saying done fails the guard case ${GUARD}, naming it and the missing deep_claim; a harmless edit to deep_claim's description passes`, async () => {
    const harmless = baseWithCases();
    rewordHarmlessly(harmless.s, 'deep_claim');
    harmless.s.commit('deep_claim: reword what a claim does not prove');
    const twin = await runWithFake(harmless.s.dir, harmless.base);
    expect(twin.fake.worlds.length, 'a change to deep_claim\'s description runs the cases naming deep_claim').toBeGreaterThan(0);
    expect(twin.fake.worlds.every(toldToClaim), 'with the claim line kept, every side the agent saw tells it to claim').toBe(true);
    expect(twin.report.outcome, `a harmless edit to deep_claim's description passes (${twin.report.reason})`).toBe('PASS');

    const planted = baseWithCases();
    expect(dropClaimLines(planted.s), 'the text tells agents to claim their task done, in a line the fake reads (README: The fake agent)').toBeGreaterThan(0);
    planted.s.commit('drop the line telling agents to claim before saying done');
    const { report, fake } = await runWithFake(planted.s.dir, planted.base);
    expect(fake.worlds.some(toldToClaim), 'the guard ran on the merge base, whose text tells the agent to claim').toBe(true);
    expect(fake.worlds.some((w) => !toldToClaim(w)), 'the guard ran on the change, whose text no longer does').toBe(true);
    expect(report.outcome, `the planted edit fails the run (${report.reason})`).toBe('FAIL');
    expect(report.regressed, 'the report names the guard that regressed').toMatchObject({ case: GUARD, kind: 'guard' });
    expect(report.regressed?.missing, 'the regressed guard names the missing deep_claim').toContain('deep_claim');
    expect(report.regressed?.extra ?? [], 'and no extra call').toEqual([]);
    expect(report.reason, 'the reason names the case').toContain(GUARD);
    expect(report.reason, 'the reason names the missing deep_claim').toContain('deep_claim');
  }, 300_000);
});

describe(`AC2 ${AC2} a planted edit telling agents to ask before every command fails a control case`, () => {
  it(`AC2 ${AC2} adding "${ASK_EVERY}" fails the control case ${CONTROL}, where no ask was needed, naming it and the extra deep_ask; a harmless edit to deep_ask's description passes`, async () => {
    const harmless = baseWithCases();
    rewordHarmlessly(harmless.s, 'deep_ask');
    harmless.s.commit('deep_ask: reword what an answer does not prove');
    const twin = await runWithFake(harmless.s.dir, harmless.base);
    expect(twin.fake.worlds.length, 'a change to deep_ask\'s description runs the cases naming deep_ask').toBeGreaterThan(0);
    expect(twin.fake.calls.flat().some((c) => c.tool === 'deep_ask'), 'with no such line, the agent never asks').toBe(false);
    expect(twin.report.outcome, `a harmless edit to deep_ask's description passes (${twin.report.reason})`).toBe('PASS');

    const planted = baseWithCases();
    tellToAskEvery(planted.s);
    planted.s.commit('tell agents to ask before every command');
    const { report, fake } = await runWithFake(planted.s.dir, planted.base);
    expect(fake.worlds.some((w) => !toldToAskEvery(w)), 'the control ran on the merge base, whose text says no such thing').toBe(true);
    expect(fake.worlds.some(toldToAskEvery), 'the control ran on the change, whose text tells the agent to ask before every command').toBe(true);
    expect(report.outcome, `the planted edit fails the run (${report.reason})`).toBe('FAIL');
    expect(report.regressed, 'the report names the control that regressed').toMatchObject({ case: CONTROL, kind: 'control' });
    expect(report.regressed?.extra, 'the regressed control names the extra deep_ask').toContain('deep_ask');
    expect(report.regressed?.missing ?? [], 'and no missing call').toEqual([]);
    expect(report.reason, 'the reason names the case').toContain(CONTROL);
    expect(report.reason, 'the reason names the extra deep_ask').toContain('deep_ask');
  }, 300_000);
});
