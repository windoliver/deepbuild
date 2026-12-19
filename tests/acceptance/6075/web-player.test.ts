import { describe, expect, it } from 'vitest';
import { AC1, TIMEOUT, exported, games, hashFailures, none, onPage, pressedByInputs } from './helpers.ts';
import { KEYS, LAST_LEVEL_STEP, PRESSES } from './game.ts';

describe(`${AC1} the web player plays a logic level and its copy with reordered actions to the same hashes`, () => {
  it(`${AC1} the copy given the keys the level's page took, at the same steps, gives the same full-state hash at every step`, async () => {
    const { asWritten, reordered } = games();
    const asWrittenBundle = exported(asWritten, 'the game with its actions as written');
    const reorderedBundle = exported(reordered, 'the game with its actions reordered');
    const played = await onPage(asWrittenBundle, (page) => page.journey());
    const copy = await onPage(reorderedBundle, (page) => page.replay(played.inputs, played.rows.length));
    const actionKeys = played.inputs.map((i) => String(i['key'])).filter((k) => Object.values(KEYS).includes(k));
    expect([actionKeys, Math.max(...played.rows.map((r) => r.level_step)) > LAST_LEVEL_STEP], 'the page pressed each action in the level and played past its last press').toEqual([PRESSES.map(([a]) => KEYS[a]), true]);
    expect(copy.inputs, 'the reordered page took the same keys at the same steps').toEqual(played.inputs);
    none(hashFailures(played.rows, copy.rows.slice(0, played.rows.length), pressedByInputs(played.inputs)), 'the web player, actions as written against reordered');
  }, TIMEOUT);
});
