import { afterAll, describe, expect, it } from 'vitest';
import { ID, SECOND, cleanup, run, shown } from './helpers.ts';

afterAll(cleanup, 60 * SECOND);

describe(`${ID.unchanged} the new command keeps the help and exit-code rules every command has`, () => {
  it(`${ID.unchanged} deep completions --help prints its usage on stdout and exits 0, and deep --help still ends on the exit table`, async () => {
    const own = await run(['completions', '--help']);
    expect({ code: own.code, stderr: own.stderr }, `deep completions --help must exit 0 with nothing on stderr: ${shown(own)}`).toEqual({ code: 0, stderr: '' });
    expect(own.stdout, `deep completions --help must print the command's usage: ${shown(own)}`).toMatch(/^Usage: deep completions\b[^\n]*\bzsh\b[^\n]*\bbash\b[^\n]*\bfish\b/);
    const all = await run(['--help']);
    expect(all.code, `deep --help exits 0: ${shown(all)}`).toBe(0);
    expect(all.stdout, `deep --help must still end on the table of exit codes 0, 1, 2 and 3:\n${all.stdout}`).toMatch(/\n  0 done\n  1 failed or refused\n  2 not understood, nothing ran\n  3 not decided or not checked\s*$/);
  }, 120 * SECOND);
});
