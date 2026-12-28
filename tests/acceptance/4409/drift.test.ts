import { afterAll, describe, expect, it } from 'vitest';
import { ID, MAIN, PLANTED_LINE, PLANTED_WORDS, SECOND, SHELLS, cleanup, completions, missing, shown, usageTable, wordsOf } from './helpers.ts';

afterAll(cleanup, 60 * SECOND);

async function missingFrom(lines: readonly string[]): Promise<string[]> {
  const words = wordsOf(lines);
  const out: string[] = [];
  for (const shell of SHELLS) {
    const r = await completions(shell);
    expect(r.code, `deep completions ${shell} must exit 0 before its script is read: ${shown(r)}`).toBe(0);
    out.push(...missing(r.stdout, shell, words));
  }
  return out;
}

describe(`${ID.drift} the three scripts hold the usage table's commands and flags`, () => {
  it(`${ID.drift} every command word and --flag of the usage table is in the zsh, bash and fish scripts`, async () => {
    const lines = usageTable();
    expect(wordsOf(lines).length, `${MAIN}'s usage table must read as more than 40 command words and flags: ${JSON.stringify(lines.slice(0, 3))}`).toBeGreaterThan(40);
    expect(wordsOf(lines), `${MAIN}'s usage table must list deep completions itself`).toContain('completions');
    expect(await missingFrom(lines), 'no command word or --flag of the usage table may be missing from a script').toEqual([]);
  }, 300 * SECOND);

  it(`${ID.drift} a command and a flag planted in the usage table alone fail the same check, each named for each shell`, async () => {
    const lines = usageTable();
    expect(await missingFrom(lines), 'the check passes on the real usage table before it is held to the plant').toEqual([]);
    expect(await missingFrom([...lines, PLANTED_LINE]), 'the check must name the planted command and flag for each shell, and nothing else').toEqual(SHELLS.flatMap((shell) => PLANTED_WORDS.map((word) => `${shell}: ${word}`)));
  }, 300 * SECOND);
});
