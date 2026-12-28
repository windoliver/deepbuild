import { afterAll, describe, expect, it } from 'vitest';
import { ID, SECOND, SHELLS, cleanup, completions, run, shown } from './helpers.ts';

afterAll(cleanup, 60 * SECOND);

describe(`${ID.exits} deep completions exits by the shell it is given`, () => {
  it.each(SHELLS)(`${ID.exits} deep completions %s exits 0 with a script on stdout and nothing on stderr`, async (shell) => {
    const r = await completions(shell);
    expect({ code: r.code, stderr: r.stderr }, `deep completions ${shell} must exit 0 and write nothing to stderr: ${shown(r)}`).toEqual({ code: 0, stderr: '' });
    expect(r.stdout.trim().length, `deep completions ${shell} must print a script that isn't empty: ${shown(r)}`).toBeGreaterThan(0);
  }, 120 * SECOND);

  it.each([['with no shell', []], ['bogus', ['bogus']]] as const)(`${ID.exits} deep completions %s exits 2 with its usage on stderr`, async (_shown, rest) => {
    const r = await run(['completions', ...rest]);
    expect(r.code, `deep completions ${rest.join(' ')} must exit 2: ${shown(r)}`).toBe(2);
    expect(r.stderr, `stderr must hold the usage of deep completions, naming zsh, bash and fish: ${shown(r)}`).toMatch(/Usage: deep completions\b[^\n]*\bzsh\b[^\n]*\bbash\b[^\n]*\bfish\b/);
  }, 120 * SECOND);
});
