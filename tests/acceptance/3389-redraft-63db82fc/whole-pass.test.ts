import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '../322/helpers.ts';
import { ID, PLANT, STEPS, TEST_MS, walk } from './helpers.ts';

afterEach(cleanup, 120_000);

describe(`${ID} every state and row is the one a whole pass gives`, () => {
  it(`${ID} after each append of no session or of another session, each session's newest session.state and the rows table equal those of a hub started afresh on a copy of the record`, async () => {
    const walked = await walk(undefined);
    expect(walked.problem, walked.problem).toBeUndefined();
    expect(walked.compared).toEqual([...STEPS]);
  }, TEST_MS);

  it(`${ID} a planted hub whose appends touch only the session they were made in fails, naming the first session and the append`, async () => {
    const walked = await walk(PLANT);
    expect(walked.problem, `the planted hub DEEP_HUB_PLANT=${PLANT} matched a fresh hub after ${walked.compared.join(', ')}`).toBeDefined();
    expect(walked.sessions.some((id) => walked.problem!.includes(` session ${id}`)), walked.problem).toBe(true);
    expect(STEPS.some((step) => walked.problem!.includes(`after ${step}:`)), walked.problem).toBe(true);
  }, TEST_MS);
});
