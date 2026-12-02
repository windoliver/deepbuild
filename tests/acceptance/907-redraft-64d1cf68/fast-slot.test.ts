import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, failureOf, PLANT, TAG, typecheckAtAStopBesideSlowWork, TYPECHECK } from './helpers.ts';

afterEach(cleanup, 60_000);

describe(`${TAG} a held stop's quick check takes the check slot slow work never takes`, () => {
  it(`${TAG} with check slots at 2, two slow journeys and an agent's e2e waiting for a cpu.slot lease, a stop's 3 s typecheck is admitted to the fast lane and starts within 1 s of the stop`, async () => {
    await typecheckAtAStopBesideSlowWork();
  }, 600_000);

  it(`${TAG} (wrong program) a pool that lets slow runs and agents' commands fill every slot (DEEP_HUB_PLANT=${PLANT}) fails, naming the typecheck`, async () => {
    const failure = await failureOf(() => typecheckAtAStopBesideSlowWork(PLANT));
    expect(failure, 'a pool that lets slow work fill every check slot must fail this test').not.toBeNull();
    expect(failure, 'the failure names the check').toContain(TYPECHECK);
  }, 600_000);
});
