import { afterAll, describe, expect, it } from 'vitest';
import { answeringLines, asOneSentence, ASIDE, cleanup, errnoIn, hubDownHome, ID, listedCommands, ROWS, runRow, shown, timesIn } from './helpers.ts';

afterAll(cleanup, 120_000);

describe(`${ID.hubDown} every deep command with the hub down`, () => {
  it(`${ID.hubDown} every command deep --help lists, run in a set-up home with no hub, prints the one sentence with deep hub start as its fix and exits 3, with no errno and no path twice`, async () => {
    const listed = await listedCommands();
    expect(listed.filter((command) => !(command in ROWS) && !(command in ASIDE)), 'commands deep --help lists that the table neither runs nor sets aside').toEqual([]);
    const failures: string[] = [];
    const sentences = new Set<string>();
    for (const command of listed.filter((name) => name in ROWS)) {
      const row = await runRow(command, hubDownHome);
      const lines = answeringLines(row.said);
      const named = `deep ${row.args.join(' ')}`;
      if (!lines.some((line) => line.includes('deep hub start'))) failures.push(`${named}: no sentence that the hub isn't answering with deep hub start as its fix: ${shown(row.ran)}`);
      if (row.ran.code !== 3) failures.push(`${named}: exits ${row.ran.code}, not 3: ${shown(row.ran)}`);
      const errno = errnoIn(row.said);
      if (errno) failures.push(`${named}: prints the errno ${errno}: ${shown(row.ran)}`);
      if (timesIn(row.said, row.tmpName) > 1) failures.push(`${named}: prints a path twice: ${shown(row.ran)}`);
      for (const line of lines) sentences.add(asOneSentence(line));
    }
    expect(failures, failures.join('\n')).toEqual([]);
    expect([...sentences], 'every command prints the same one sentence').toHaveLength(1);
  }, 1_800_000);
});
