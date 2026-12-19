import { describe, expect, it } from 'vitest';
import { AC1, PLANT, TIMEOUT, failsNaming, firstModalStep, hashFailures, replica } from './helpers.ts';
import { OPENER, asWrittenShell, reorderedShell } from './shell.ts';

describe(`${AC1} a shell that numbers controls by key order fails the comparison`, () => {
  it(`${AC1} planted ${PLANT}: the replica comparison fails naming the step the deep modal opens and ${OPENER}`, async () => {
    const play = await replica(PLANT);
    const asWritten = await play(asWrittenShell());
    const reordered = await play(reorderedShell());
    const opened = firstModalStep(asWritten);
    expect(opened, 'the planted journey opens the deep modal').toBeDefined();
    failsNaming(hashFailures(asWritten, reordered), [`step ${opened}`, OPENER], `planted ${PLANT}`);
  }, TIMEOUT);
});
