import { afterAll, describe, expect, it } from 'vitest';
import { ID, SECOND, cleanup, completions, groupsOf, run, shown, startHereFailures, syntax, topWords } from './helpers.ts';

afterAll(cleanup, 60 * SECOND);

describe(`${ID.syntax} the scripts parse, and Start here keeps its five`, () => {
  it.each(['bash', 'zsh'] as const)(`${ID.syntax} the %s script passes its shell's -n with exit 0`, async (shell) => {
    const r = await completions(shell);
    expect(r.code, `deep completions ${shell} must exit 0 before its script is checked: ${shown(r)}`).toBe(0);
    expect(r.stdout.trim().length, `deep completions ${shell} must print a script to check: ${shown(r)}`).toBeGreaterThan(0);
    const checked = syntax(shell, r.stdout);
    expect(checked, `${shell} -n must pass the script deep completions ${shell} prints`).toEqual({ status: 0, output: '' });
  }, 120 * SECOND);

  it(`${ID.syntax} deep --help lists deep completions, and its Start here is still the five lines of #1814`, async () => {
    const r = await run(['--help']);
    expect(r.code, `deep --help exits 0: ${shown(r)}`).toBe(0);
    const groups = groupsOf(r.stdout);
    expect(groups.flatMap((group) => group.lines.flatMap(topWords)), `deep --help must list deep completions:\n${r.stdout}`).toContain('completions');
    expect(startHereFailures(r.stdout), `the first group of deep --help must be the five lines:\n${r.stdout}`).toEqual([]);
  }, 120 * SECOND);
});
