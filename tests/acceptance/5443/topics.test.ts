import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, fiveAsks, fiveWorld, ID, MIN, PLANT, REFERENCE, topicFailures, windowAt } from './helpers.ts';

afterAll(cleanup, MIN);

describe(`#5443 AC1 ${ID.topics} the five Needs you rows draw five topics`, () => {
  it(`${ID.topics}: at the reference window, before any row is chosen, each of the five fixture rows draws a topic that leads to its own full question alone, and its accessible name holds that question`, async () => {
    const w = await fiveWorld();
    const seen = await windowAt(w, REFERENCE);
    expect(topicFailures(seen.snapshot, fiveAsks(w))).toEqual([]);
  }, 30 * MIN);

  it(`${ID.topics} planted twin: rows that draw their question's first 8 characters (${PLANT.topics}) fail, naming every one of the five rows`, async () => {
    const w = await fiveWorld();
    const asks = fiveAsks(w);
    const failures = topicFailures((await windowAt(w, REFERENCE, PLANT.topics)).snapshot, asks);
    for (const a of asks) expect(failures.some((f) => f.includes(`${a.handle} ("${a.question}") draws "Which st…", which leads to`)), `the plant's rows are named: ${failures.join('\n')}`).toBe(true);
  }, 30 * MIN);
});
