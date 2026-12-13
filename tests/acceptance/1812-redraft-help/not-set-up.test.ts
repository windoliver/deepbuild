import { afterAll, describe, expect, it } from 'vitest';
import { answeringLines, ASIDE, cleanup, ID, listedCommands, notSetUpHome, ROWS, runRow, shown } from './helpers.ts';

afterAll(cleanup, 120_000);

describe(`${ID.notSetUp} every deep command in a home that isn't set up`, () => {
  it(`${ID.notSetUp} every command deep --help lists, run in a home that isn't set up, says the hub isn't answering with deep setup as the fix, never deep hub start`, async () => {
    const listed = await listedCommands();
    expect(listed.filter((command) => !(command in ROWS) && !(command in ASIDE)), 'commands deep --help lists that the table neither runs nor sets aside').toEqual([]);
    const failures: string[] = [];
    for (const command of listed.filter((name) => name in ROWS)) {
      const row = await runRow(command, notSetUpHome);
      const named = `deep ${row.args.join(' ')}`;
      const sentences = answeringLines(row.said);
      if (!sentences.some((line) => line.includes('deep setup'))) failures.push(`${named}: no sentence that the hub isn't answering with deep setup as its fix: ${shown(row.ran)}`);
      if (sentences.some((line) => line.includes('deep hub start'))) failures.push(`${named}: its sentence that the hub isn't answering names deep hub start as the fix in a home that isn't set up: ${shown(row.ran)}`);
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, 1_800_000);
});
