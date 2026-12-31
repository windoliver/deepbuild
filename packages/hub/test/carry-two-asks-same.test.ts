import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, stopHub } from '../../../tests/acceptance/29/h-d.ts';
import { PASSING, secondAskOnTheSameTree } from './carry-two-asks.js';

afterEach(cleanup);

describe("a session's second ask whose definition locked the same check path with the same bytes, on the same tree (#29)", () => {
  it("carries the first ask's pass to the second ask's claim with no run of its own", async () => {
    const r = await secondAskOnTheSameTree(PASSING);
    try {
      expect([r.runs, r.outcome], `the same check on the same tree carries its pass; the first ask's claim on that tree read ${String(r.firstOutcome)}`).toEqual([0, 'PASS']);
    } finally { await stopHub(r.hub); }
  }, 8 * 60_000);
});
