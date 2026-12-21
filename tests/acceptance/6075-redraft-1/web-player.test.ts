import { describe, expect, test } from 'vitest';
import {
  AC1, TIMEOUT, exported, hashFailures, inputsJourney, levelFailures, none, onPage, pressedByInputs, replica,
} from './helpers.ts';
import { KEYS, PRESSES, asWritten, reordered } from './level.ts';

describe('the web player plays a logic level the same whatever order its actions control writes its actions in', () => {
  test(`${AC1} the web player gives the same full-state hash at every step for the level as written and its reordered copy`, async () => {
    const writtenBundle = exported(asWritten(), 'the level as written');
    const copiedBundle = exported(reordered(), 'the level reordered');
    const written = await onPage(writtenBundle, (page) => page.journey());
    const actionKeys: string[] = Object.values(KEYS);
    expect(written.inputs.map((i) => String(i['key'])).filter((k) => actionKeys.includes(k)), 'the page takes each action key pressed in the level, in order')
      .toEqual(PRESSES.map(([a]) => KEYS[a]));
    const copied = await onPage(copiedBundle, (page) => page.replay(written.inputs, written.rows.length));
    expect(copied.inputs, 'the copy takes the same inputs at the same steps').toEqual(written.inputs);
    none(hashFailures(written.rows, copied.rows, pressedByInputs(written.inputs)), 'the web player\'s full-state hashes, step by step');
    const { play } = await replica();
    const replayed = await play(asWritten(), inputsJourney(written.inputs, written.rows.length));
    none(levelFailures(replayed, 'the replica on the page\'s inputs'), 'the page\'s inputs press each action, counted by its index by name');
    none(hashFailures(written.rows, replayed, pressedByInputs(written.inputs), ['on the web player', 'on the replica']), 'the web player\'s hashes against the replica\'s on the same inputs');
  }, TIMEOUT);
});
