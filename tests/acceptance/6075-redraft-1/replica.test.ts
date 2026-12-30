import { describe, expect, test } from 'vitest';
import { AC1, TIMEOUT, hashFailures, levelFailures, movesJourney, none, pressedByPolicy, replica } from './helpers.ts';
import { asWritten, canonical, reordered } from './level.ts';

describe('the replica plays a logic level the same whatever order its actions control writes its actions in', () => {
  test(`${AC1} the replica gives the same full-state hash at every step for the level as written and its reordered copy`, async () => {
    expect(canonical(reordered().document), 'the copy is the level as written, equal as canonical JSON').toBe(canonical(asWritten().document));
    const { play } = await replica();
    const written = await play(asWritten(), movesJourney);
    const copied = await play(reordered(), movesJourney);
    none([...levelFailures(written, 'the actions as written'), ...levelFailures(copied, 'the actions reordered')], 'the level counts each action by its index by name');
    none(hashFailures(written, copied, pressedByPolicy), 'the full-state hashes, step by step');
  }, TIMEOUT);
});
