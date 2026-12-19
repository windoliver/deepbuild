import { describe, expect, it } from 'vitest';
import { AC1, PLANT, TIMEOUT, failsNaming, firstActionRead, games, hashFailures, pressedByPolicy, replica } from './helpers.ts';
import { FIRST_PRESSED } from './game.ts';

describe(`${AC1} a logic module that numbers actions as written fails the comparison`, () => {
  it(`${AC1} planted ${PLANT}: the replica comparison fails naming the step the level reads the first press and ${FIRST_PRESSED}`, async () => {
    const { asWritten, reordered } = games();
    const play = await replica(PLANT);
    const asWrittenRows = await play(asWritten);
    const reorderedRows = await play(reordered);
    const read = firstActionRead(asWrittenRows);
    expect(read, 'the planted level reads the first press').toBeDefined();
    failsNaming(hashFailures(asWrittenRows, reorderedRows, pressedByPolicy), [`step ${read}`, FIRST_PRESSED], `planted ${PLANT}`);
  }, TIMEOUT);
});
