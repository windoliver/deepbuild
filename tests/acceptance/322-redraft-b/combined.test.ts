import { afterEach, expect, it } from 'vitest';
import { cleanup } from '../322/helpers.ts';
import { BREAK, FIX, FLAG, R1_CHECK, change, claimOnce, ended, inShop, inconclusive, startLocked, stop } from './world.ts';

afterEach(cleanup, 60_000);

const CLAIMS = [
  { work: "the spec's unit check fails and the definition's check passes", edits: [BREAK, FLAG], names: 'unit', outcome: 'FAIL' },
  { work: "the definition's check fails and the spec's unit check passes", edits: [FIX], names: R1_CHECK, outcome: 'FAIL' },
  { work: "the spec's unit check and the definition's check pass", edits: [FIX, FLAG], names: 'legacy', outcome: 'BLOCKED' },
];

it("#322.141e3358 a claim is judged on the repo's spec plus the task's definition, and the one order FAIL, then BLOCKED, then PASS decides, whichever half a result comes from", async () => {
  for (const { work, edits, names, outcome } of CLAIMS) {
    await inShop({ legacy: true }, async (shop) => {
      const { s, task } = await startLocked(shop);
      await change(shop, s, ...edits);
      const { since } = await stop(shop, s);
      const claim = await claimOnce(shop, task, since, (c) => ended(c, 'legacy') && ended(c, names) && c.reasons.includes('legacy') && c.reasons.includes(names) && (outcome === 'FAIL' || ended(c, 'unit') && ended(c, R1_CHECK)));
      if (claim.outcome === 'FAIL' && !ended(claim, 'legacy')) throw inconclusive(`the FAIL ended the claim before legacy ran, so no BLOCKED stands beside it: ${claim.text}`);
      expect(claim.reasons, `where ${work}, the verdict names ${names}: ${claim.text}`).toContain(names);
      expect(claim.outcome, `where ${work} and legacy, which fails on the base too, is BLOCKED, the claim is ${outcome}: ${claim.text}`).toBe(outcome);
      if (outcome === 'BLOCKED') expect(claim.runs.filter((r) => r.outcome === 'passed').map((r) => r.check).sort(), `the claim ran the spec's check and the definition's: ${claim.text}`).toEqual([R1_CHECK, 'unit'].sort());
    });
  }
});
