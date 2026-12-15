import { describe, expect, it } from 'vitest';
import { AC, everyLook, installPack, pairFailures, pairRefusals, plantPackPair, statesNamedIn } from './helpers.ts';

const T = 60 * 60_000;

describe('#5294 every two states min_distance apart in every look', () => {
  it(`${AC.pairs}: every shipped look and every pack's look keeps every two states min_distance apart in each theme`, () => {
    const failures = everyLook().flatMap(pairFailures);
    expect(failures, 'each pair of states in each theme of every shipped and pack look').toEqual([]);
  }, T);

  it(`${AC.pairs}: a planted pack look with two states' dark values under min_distance is refused at pack check, naming the pair`, () => {
    const plant = plantPackPair();
    if (typeof plant === 'string') expect.fail(`the plant can't be made: ${plant}`);
    const reply = installPack(plant);
    const what = `packs/math-1.0.0 with look ${plant.look}'s ${plant.theme} ${plant.pair[0]} at ${plant.color}, ${plant.apart.toFixed(3)} from ${plant.pair[1]}: outcome ${reply.outcome}, issues ${JSON.stringify((reply.issues ?? []).map((i: Record<string, unknown>) => ({ path: i.path, what: i.what, names: statesNamedIn(i.what) }))).slice(0, 1500)}`;
    expect({ outcome: reply.outcome, namesThePair: pairRefusals(reply, plant).length > 0 }, what).toEqual({ outcome: 'refused', namesThePair: true });
  }, T);
});
