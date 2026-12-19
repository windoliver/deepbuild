import { describe, expect, it } from 'vitest';
import { AC1, TIMEOUT, actionsRead, firstActionRead, games, hashFailures, none, numbersRead, pressedByPolicy, replica } from './helpers.ts';
import { PRESSES } from './game.ts';

describe(`${AC1} the replica plays a logic level and its copy with reordered actions to the same hashes`, () => {
  it(`${AC1} the same keys journey into the level and its presses give the same full-state hash at every step whatever order the actions are written in`, async () => {
    const { asWritten, reordered } = games();
    const play = await replica();
    const asWrittenRows = await play(asWritten);
    const reorderedRows = await play(reordered);
    expect([firstActionRead(asWrittenRows) !== undefined, actionsRead(asWrittenRows), numbersRead(asWrittenRows).length], 'the level reads every press and two different action numbers').toEqual([true, PRESSES.length, 2]);
    expect(actionsRead(reorderedRows), 'the copy reads every press').toBe(PRESSES.length);
    none(hashFailures(asWrittenRows, reorderedRows, pressedByPolicy), 'the replica, actions as written against reordered');
  }, TIMEOUT);
});
