import { afterAll, describe, expect, it } from 'vitest';
import { SECOND, cleanup, deepInFreshHome, listsGlobalCommands, needBuild, shown } from './helpers.ts';

afterAll(cleanup, 60 * SECOND);

const ID = '#5444.f74ba2f7';

describe(`${ID} deep help <command> prints that command's usage`, () => {
  it.each(['inbox', 'status'])(`${ID} deep help %s and deep %s --help print the same command-specific usage and exit 0`, async (command) => {
    needBuild();
    const flag = await deepInFreshHome([command, '--help']);
    const word = await deepInFreshHome(['help', command]);
    expect(flag.r.code, `deep ${command} --help: ${shown(flag.r)}`).toBe(0);
    expect(listsGlobalCommands(flag.r.stdout), `deep ${command} --help printed the global command list: ${shown(flag.r)}`).toBe(false);
    expect(flag.r.stdout, `deep ${command} --help printed no usage naming deep ${command}: ${shown(flag.r)}`).toMatch(new RegExp(`\\bdeep ${command}\\b`));
    expect(word.r.code, `deep help ${command}: ${shown(word.r)}`).toBe(0);
    expect(word.r.stdout, `deep help ${command} must print what deep ${command} --help prints: ${shown(word.r)}`).toBe(flag.r.stdout);
    expect(word.r.stderr, `deep help ${command} must print on stderr what deep ${command} --help prints there`).toBe(flag.r.stderr);
    expect(word.created, `deep help ${command} created files in a home with no hub`).toEqual(flag.created);
  }, 150 * SECOND);
});
