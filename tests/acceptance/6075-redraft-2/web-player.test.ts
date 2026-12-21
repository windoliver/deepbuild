import { describe, expect, it } from 'vitest';
import { AC1, TIMEOUT, exported, hashFailures, lastKeyBefore, leftLevel, none, onPage } from './helpers.ts';
import { asWrittenShell, reorderedShell } from './level.ts';

describe(`${AC1} the web player plays a logic level and its copy with reordered actions to the same hashes`, () => {
  it(`${AC1} the copy given the keys the level's page took, at the same steps, gives the same full-state hash at every step through the level`, async () => {
    const asWrittenBundle = exported(asWrittenShell(), 'the shell whose level writes its actions as written');
    const reorderedBundle = exported(reorderedShell(), 'the shell whose level writes its actions reordered');
    const asWritten = await onPage(asWrittenBundle, (page) => page.journey());
    const reordered = await onPage(reorderedBundle, (page) => page.replay(asWritten.inputs, asWritten.rows.length));
    expect(leftLevel(asWritten.rows), 'the level with its actions as written reads Finish by its index by name and is done').toBe(true);
    expect(reordered.inputs, 'the reordered page took the same keys at the same steps').toEqual(asWritten.inputs);
    none(hashFailures(asWritten.rows, reordered.rows.slice(0, asWritten.rows.length), lastKeyBefore(asWritten.inputs)), 'the web player, actions as written against reordered');
  }, TIMEOUT);
});
