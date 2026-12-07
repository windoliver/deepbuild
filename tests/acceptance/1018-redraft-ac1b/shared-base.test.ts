import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, fiveSessionsClaimOneFix, SESSIONS, shownReading } from './helpers.ts';

const BASE_RUN_MS = 60_000;
const LANDING_MS = 70_000;

describe('#1018.a7bf0857 one base run serves five sessions', () => {
  afterAll(cleanup);

  it('#1018.a7bf0857 five sessions in five worktrees claiming one fix share its one 60 s base run, four read it as carried naming that run, and all five verdicts land within 70 s of the last claim', async () => {
    const r = await fiveSessionsClaimOneFix();
    const shown = shownReading(r);
    const [first, second] = r.baseRuns;

    expect(second?.run ?? 'no second base run', `the second base run ${second?.run} started for ${second?.claim}, though its key equals ${first?.run}'s: ${shown}`).toBe('no second base run');
    expect(first?.run ?? 'no base run', `the fix's check must run once on the merge base ${r.base}: ${shown}`).toMatch(/^run:/);
    const shared = first!;
    expect(shared.outcome, `the shared base run must fail on the merge base, the seeded bug still there: ${shown}`).toBe('failed');
    expect((shared.finishedAt ?? 0) - shared.startedAt, `the shared base run must take its 60 s: ${shown}`).toBeGreaterThanOrEqual(BASE_RUN_MS - 10_000);

    expect(r.claims.length, `each of the ${SESSIONS} sessions must make one claim: ${shown}`).toBe(SESSIONS);
    expect(r.claims.map((c) => c.claim), `the shared base run must be one of the five claims' own: ${shown}`).toContain(shared.claim);
    const readers = r.claims.filter((c) => c.claim !== shared.claim);
    for (const c of readers) {
      const reasons = c.verdicts.at(-1)?.reasons ?? [];
      expect(reasons.some((x) => x.includes('carried') && x.includes(shared.run)), `${c.claim} in ${c.worktree} must read its base run as carried, naming ${shared.run}; its verdict says ${JSON.stringify(c.verdicts.at(-1) ?? null)}: ${shown}`).toBe(true);
    }

    const lastClaim = Math.max(...r.claims.map((c) => c.madeAt));
    for (const c of r.claims) {
      const landed = c.verdicts.at(-1)?.ts ?? Number.POSITIVE_INFINITY;
      expect(landed - lastClaim, `${c.claim}'s verdict must land within 70 s of the last claim at ${lastClaim}, with ${r.load}: ${shown}`).toBeLessThanOrEqual(LANDING_MS);
    }
  }, 900_000);
});
