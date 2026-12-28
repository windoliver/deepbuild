import { describe, expect, it } from 'vitest';
import { AC1, TIMEOUT, deepest, exported, firstModalStep, hashFailures, none, onPage } from './helpers.ts';
import { MOVES, asWrittenShell, reorderedShell } from './shell.ts';

describe(`${AC1} the web player plays a shell and its copy with reordered controls to the same hashes`, () => {
  it(`${AC1} the copy given the keys the shell's page took, at the same steps, gives the same full-state hash at every step through two modal layers`, async () => {
    const asWrittenBundle = exported(asWrittenShell(), 'the shell with its controls as written');
    const reorderedBundle = exported(reorderedShell(), 'the shell with its controls reordered');
    const asWritten = await onPage(asWrittenBundle, (page) => page.journey(MOVES));
    const reordered = await onPage(reorderedBundle, (page) => page.replay(asWritten.inputs, asWritten.rows.length));
    expect([firstModalStep(asWritten.rows) !== undefined, deepest(asWritten.rows)], 'the journey opens the deep modal and a second layer of it').toEqual([true, 3]);
    expect(reordered.inputs, 'the reordered page took the same keys at the same steps').toEqual(asWritten.inputs);
    none(hashFailures(asWritten.rows, reordered.rows.slice(0, asWritten.rows.length)), 'the web player, controls as written against reordered');
  }, TIMEOUT);
});
