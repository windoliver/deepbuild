import { afterAll, describe, expect, it } from 'vitest';
import { answeringLines, ASIDE, cleanup, ID, listedCommands, notSetUpHome, ROWS, runRow, shown } from './helpers.ts';

afterAll(cleanup, 120_000);

describe(`${ID.notSetUp} every deep command in a home that isn't set up`, () => {
  it(`${ID.notSetUp} every command deep --help lists, run in a home that isn't set up, names deep setup as the fix and never deep hub start`, async () => {
    const listed = await listedCommands();
    expect(listed.filter((command) => !(command in ROWS) && !(command in ASIDE)), 'commands deep --help lists that the table neither runs nor sets aside').toEqual([]);
    const failures: string[] = [];
    for (const command of listed.filter((name) => name in ROWS)) {
      const row = await runRow(command, notSetUpHome);
      const named = `deep ${row.args.join(' ')}`;
      if (!answeringLines(row.said).some((line) => line.includes('deep setup'))) failures.push(`${named}: no sentence that the hub isn't answering with deep setup as its fix: ${shown(row.ran)}`);
      if (row.said.includes('deep hub start')) failures.push(`${named}: names deep hub start in a home that isn't set up: ${shown(row.ran)}`);
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, 1_800_000);
});
