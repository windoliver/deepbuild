import { afterEach, describe, expect, it } from 'vitest';
import { baseRuns, CHECK, cleanup, fiveSessions, LIMIT, mustFail, PLANT, SESSIONS, shownReading, TAG, VERDICTS_WITHIN_MS, type Reading } from './helpers.ts';

afterEach(cleanup, 120_000);

function oneBaseRunServesFive(r: Reading): void {
  const base = baseRuns(r);
  const second = base[1];
  expect(base.slice(1).map((x) => x.run), `one base run of ${CHECK} serves the ${SESSIONS} claims, yet a second base run ran: ${second ? `${second.run} for ${second.claim}` : 'none'}; ${shownReading(r)}`).toEqual([]);
  expect(base.length, `one base run of ${CHECK} runs for the ${SESSIONS} claims: ${shownReading(r)}`).toBe(1);
  const source = base[0]!;
  const readers = r.claims.filter((c) => c.claim !== source.claim);
  expect(readers.length, `the base run ${source.run} is one of the ${SESSIONS} claims' own: ${shownReading(r)}`).toBe(SESSIONS - 1);
  for (const c of readers) {
    expect(c.said.some((s) => /\bcarried\b/i.test(s) && s.includes(source.run)), `${c.claim} reads the base run ${source.run} as carried, naming it: ${shownReading(r)}`).toBe(true);
  }
  for (const c of r.claims) {
    expect(c.verdict, `${c.claim} has a verdict: ${shownReading(r)}`).toBeDefined();
    const after = c.verdict!.ts - r.lastClaim;
    expect(after, `${c.claim}'s verdict lands within ${VERDICTS_WITHIN_MS} ms of the last claim, not ${after} ms after it: ${shownReading(r)}`).toBeLessThanOrEqual(VERDICTS_WITHIN_MS);
  }
}

describe(`${TAG} One base run serves five sessions`, () => {
  it(`${TAG} five sessions in five worktrees from one commit claim fixes with a 60 s base run of the same check: one base run runs, four claims read it as carried naming it, and every verdict lands within 70 s of the last claim`, async () => {
    oneBaseRunServesFive(await fiveSessions());
  }, LIMIT);

  it(`${TAG} (wrong program ${PLANT}) a runner that keys runs by session runs five base runs and fails, naming the second`, async () => {
    const r = await fiveSessions(PLANT);
    const base = baseRuns(r);
    expect(base.length, `${PLANT}: the planted runner runs a base run for each of the ${SESSIONS} sessions: ${shownReading(r)}`).toBe(SESSIONS);
    await mustFail(`${PLANT} on ${TAG}`, () => oneBaseRunServesFive(r), [base[1]!.run]);
  }, LIMIT);
});
