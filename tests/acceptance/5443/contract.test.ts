import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, contractFailures, fiveAsks, fiveWorld, ID, MIN, NARROWEST, PLANT, REFERENCE, windowAt } from './helpers.ts';

afterAll(cleanup, MIN);

describe(`#5443 AC3 ${ID.contract} the five rows keep #1808's row contract and #1461's row geometry`, () => {
  it(`${ID.contract}: at the reference window and with the list at its narrowest, each of the five rows is 32 tall with its mark, title, state word and time in #1461's places, draws its title on one line inside its slot clear of its word and time, the title slot's text whole or its start cut at an ellipsis, keeps its time, and holds that text and the full question in its accessible name`, async () => {
    const w = await fiveWorld();
    const asks = fiveAsks(w);
    const out: string[] = [];
    for (const size of [REFERENCE, NARROWEST]) out.push(...contractFailures((await windowAt(w, size)).snapshot, asks).map((f) => `at ${size.width}×${size.height}: ${f}`));
    expect(out).toEqual([]);
  }, 30 * MIN);

  it(`${ID.contract} planted twin: rows 24 tall (${PLANT.contract}) fail, naming every one of the five rows`, async () => {
    const w = await fiveWorld();
    const asks = fiveAsks(w);
    const failures = contractFailures((await windowAt(w, REFERENCE, PLANT.contract)).snapshot, asks);
    for (const a of asks) expect(failures, `the plant's rows are named: ${failures.join('\n')}`).toContain(`row ${a.handle} is 24 tall, not 32`);
  }, 30 * MIN);
});
