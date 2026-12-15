import { afterAll, describe, expect, it } from 'vitest';
import { SECOND, cleanup, deepInFreshHome, needBuild, shown } from './helpers.ts';

afterAll(cleanup, 60 * SECOND);

const ID = '#5444.728bd7bc';

describe(`${ID} help for setup performs no setup`, () => {
  it.each([['help', 'setup'], ['setup', '--help']].map((args) => ({ name: args.join(' '), args })))(`${ID} deep $name creates nothing in a home with no hub, calls no stand-in and exits 0`, async ({ args }) => {
    needBuild();
    const { r, created, called } = await deepInFreshHome(args);
    expect(created, `deep ${args.join(' ')} created files in the home: ${shown(r)}`).toEqual([]);
    expect(called, `deep ${args.join(' ')} called a service manager, installer or download stand-in`).toEqual([]);
    expect(r.code, shown(r)).toBe(0);
  }, 90 * SECOND);
});
