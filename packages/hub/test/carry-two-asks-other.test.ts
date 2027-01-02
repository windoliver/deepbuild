import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, stopHub } from '../../../tests/acceptance/29/h-d.ts';
import { FAILING, secondAskOnTheSameTree } from './carry-two-asks.js';

afterEach(cleanup);

describe("a session's second ask whose definition locked the same check path with other bytes, on the same tree (#29)", () => {
  it("runs the second ask's check, which fails on its own bytes, and carries nothing the first ask's bytes ran", async () => {
    const r = await secondAskOnTheSameTree(FAILING);
    try {
      expect([r.runs > 0, r.outcome], `the second ask's check is its own locked bytes, never the first ask's pass; the first ask's claim on that tree read ${String(r.firstOutcome)}`).toEqual([true, 'FAIL']);
    } finally { await stopHub(r.hub); }
  }, 8 * 60_000);
});
