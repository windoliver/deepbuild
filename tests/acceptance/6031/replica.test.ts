import { describe, expect, it } from 'vitest';
import { AC1, TIMEOUT, deepest, firstModalStep, hashFailures, none, replica } from './helpers.ts';
import { asWrittenShell, reorderedShell } from './shell.ts';

describe(`${AC1} the replica plays a shell and its copy with reordered controls to the same hashes`, () => {
  it(`${AC1} the same keys journey through two modal layers gives the same full-state hash at every step whatever order the controls are written in`, async () => {
    const play = await replica();
    const asWritten = await play(asWrittenShell());
    const reordered = await play(reorderedShell());
    expect([firstModalStep(asWritten) !== undefined, deepest(asWritten)], 'the journey opens the deep modal and a second layer of it').toEqual([true, 3]);
    none(hashFailures(asWritten, reordered), 'the replica, controls as written against reordered');
  }, TIMEOUT);
});
