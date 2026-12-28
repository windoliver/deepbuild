import { afterAll, describe, expect, it } from 'vitest';
import { replicaOf } from '../1808/helpers.ts';
import { cardFailures, cleanup, clickedCard, fiveAsks, fiveWorld, ID, keyedCard, MIN, NARROWEST, narrowRowFailures, PLANT, windowAt } from './helpers.ts';

afterAll(cleanup, MIN);

describe(`#5443 AC2 ${ID.narrow} at the list's narrowest the rows stay legible and open the same card by key and by pointer`, () => {
  it(`${ID.narrow}: with the list at its narrowest, 208, each of the five rows draws its topic, kind and due time clear of each other inside the row, its topic still leads to its own question, and its accessible name holds the full question`, async () => {
    const w = await fiveWorld();
    expect(narrowRowFailures((await windowAt(w, NARROWEST)).snapshot, fiveAsks(w))).toEqual([]);
  }, 30 * MIN);

  it(`${ID.narrow}: with the list at its narrowest, the arrows and Return on each of the five rows open the same card, saying its full question, as a click on it`, async () => {
    const w = await fiveWorld();
    const r = await replicaOf(w, NARROWEST);
    const out: string[] = [];
    try {
      for (const a of fiveAsks(w)) {
        const keyed = await keyedCard(r, a);
        if (typeof keyed === 'string') { out.push(keyed); continue; }
        out.push(...cardFailures(keyed, a, 'the arrows and Return'));
        const clicked = await clickedCard(r, a);
        out.push(...cardFailures(clicked, a, 'a click'));
        if (keyed.address !== clicked.address) out.push(`the keyboard opens ${String(keyed.address)} and a click opens ${String(clicked.address)} from the row ${a.handle}`);
      }
    } finally {
      await r.stop();
    }
    expect(out).toEqual([]);
  }, 30 * MIN);

  it(`${ID.narrow} planted twin: rows that draw their title whole over the slots to its right (${PLANT.narrow}) fail at the list's narrowest, naming the row`, async () => {
    const w = await fiveWorld();
    const asks = fiveAsks(w);
    const failures = narrowRowFailures((await windowAt(w, NARROWEST, PLANT.narrow)).snapshot, asks);
    expect(asks.filter((a) => failures.some((f) => f.startsWith(`the row ${a.handle} ("${a.question}") draws its topic `))).length, `the plant's overlapping rows are named: ${failures.join('\n')}`).toBeGreaterThan(0);
  }, 30 * MIN);
});
