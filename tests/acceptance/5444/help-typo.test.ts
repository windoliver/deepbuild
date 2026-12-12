import { afterAll, describe, expect, it } from 'vitest';
import { SECOND, cleanup, deepInFreshHome, listsGlobalCommands, needBuild, occurrences, shown } from './helpers.ts';

afterAll(cleanup, 60 * SECOND);

const ID = '#5444.9ad83b80';

describe(`${ID} deep help with a misspelled command`, () => {
  it(`${ID} deep help sttaus exits 2, suggests deep status once and omits the global command list`, async () => {
    needBuild();
    const { r } = await deepInFreshHome(['help', 'sttaus']);
    const printed = `${r.stdout}\n${r.stderr}`;
    expect(r.code, shown(r)).toBe(2);
    expect(occurrences(printed, 'deep status'), `deep help sttaus must suggest deep status exactly once: ${shown(r)}`).toBe(1);
    expect(listsGlobalCommands(printed), `deep help sttaus printed the global command list: ${shown(r)}`).toBe(false);
  }, 90 * SECOND);
});
