import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AC4, CHECK, CHECK_WAIT_MS, KEPT, LIST, MERGE_BASE, REPO, atMergeBase, check, list, planted, unchangedSince } from './helpers.ts';

const PLANTED_WORD = 'handoff';
const failsNaming = (output: string, word: string): string[] => output.split('\n').filter((line) => line.includes('FAIL') && line.includes(`"${word}"`));

describe("the list's check holds every entry to a plain word or what to say instead", () => {
  it(`${AC4}: issue, landed, verdict and session keep their plain words, #1348's suite is unchanged, and a planted entry with neither fails the list's check, naming the word`, async () => {
    const shipped = check(join(REPO, LIST));
    expect(shipped.status, `${CHECK} doesn't pass the shipped list\n${shipped.output}`).toBe(0);
    const read = list();
    const base = (JSON.parse(atMergeBase(LIST)) as { words: Record<string, string> }).words;
    for (const word of KEPT) {
      expect(read.words[word], `"${word}" no longer reads as its plain word at the merge base ${MERGE_BASE}`).toBe(base[word]);
    }
    expect(Object.entries(read.words).filter(([, plain]) => typeof plain !== 'string' || !plain.trim()).map(([word]) => word), `"words" holds an entry with no plain word, which #1348's suite fails`).toEqual([]);
    expect(unchangedSince('tests/acceptance/1348'), "#1348's suite differs from the merge base's").toBe('');

    const { checks } = (await import(pathToFileURL(join(REPO, 'scripts/lanes.mjs')).href)) as { checks: { name: string; commands: string[][] }[] };
    const lint = checks.find((entry) => entry.name === 'lint')?.commands ?? [];
    expect(lint.some((command) => command.length === 2 && command[0] === process.execPath && command[1] === CHECK), `the lint lane doesn't run ${CHECK}`).toBe(true);

    for (const [where, edit] of [
      ['words', (copy: Record<string, Record<string, unknown>>) => { copy.words![PLANTED_WORD] = ''; }],
      ['detail_only', (copy: Record<string, Record<string, unknown>>) => { copy.detail_only![PLANTED_WORD] = ''; }],
    ] as const) {
      const plant = planted(edit);
      try {
        const ran = check(plant.file);
        expect(ran.status, `the check passed a list whose "${where}" holds "${PLANTED_WORD}" with neither a plain word nor what to say instead\n${ran.output}`).toBe(1);
        expect(failsNaming(ran.output, PLANTED_WORD), `no FAIL line names "${PLANTED_WORD}"\n${ran.output}`).not.toEqual([]);
      } finally {
        plant.done();
      }
    }
  }, 6 * CHECK_WAIT_MS); // deadline: three runs of the list's check and two git reads, each bounded, and a hang fails here
});
