import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, KEPT, REPO, changedRecordFailures, git, keptBytesFailures } from './helpers.ts';

function mainBase(): string {
  const base = git(['merge-base', 'HEAD', 'origin/main']);
  expect(base.status, `git merge-base HEAD origin/main: ${base.stderr}`).toBe(0);
  return base.stdout.trim();
}

function changedSince(base: string): string[] {
  const tracked = git(['diff', '--name-only', base]);
  const untracked = git(['ls-files', '--others', '--exclude-standard']);
  expect(tracked.status, `git diff --name-only ${base}: ${tracked.stderr}`).toBe(0);
  expect(untracked.status, `git ls-files --others: ${untracked.stderr}`).toBe(0);
  return [...tracked.stdout.split('\n'), ...untracked.stdout.split('\n')].filter(Boolean);
}

describe(`AC5 ${AC.castleKept} the castle example and every other suite's tests and records stay as main has them`, () => {
  it(`AC5 ${AC.castleKept} castle.json and castle.look.json are byte-identical to main's, and no acceptance test or record outside this issue's suite changes`, () => {
    const base = mainBase();
    expect(keptBytesFailures(base, new Map(KEPT.map((p) => [p, readFileSync(join(REPO, p))]))), 'castle files that differ from main').toEqual([]);
    expect(changedRecordFailures(changedSince(base)), 'acceptance tests and records changed').toEqual([]);
  });

  it(`AC5 ${AC.castleKept} planted: a castle.json one byte longer, an edited castle suite and a re-recorded taste call are each named`, () => {
    const base = mainBase();
    const grown = new Map(KEPT.map((p) => [p, Buffer.concat([readFileSync(join(REPO, p)), Buffer.from(p.endsWith('castle.json') ? ' ' : '')])]));
    expect(keptBytesFailures(base, grown).join('\n'), 'a castle.json one byte longer').toMatch(/packs\/examples\/castle\.json is not byte-identical/);
    const changed = ['packs/examples/storybook-castle.json', 'tests/acceptance/6093/TASTE.json', 'tests/acceptance/422/castle.test.ts', 'tests/acceptance/2516/TASTE.json', 'tests/goldens/422/castle-t0.png'];
    expect(changedRecordFailures(changed), 'the planted changes named').toEqual([
      'tests/acceptance/422/castle.test.ts changed: an acceptance test or record outside this issue\'s own suite',
      'tests/acceptance/2516/TASTE.json changed: an acceptance test or record outside this issue\'s own suite',
      'tests/goldens/422/castle-t0.png changed: an acceptance test or record outside this issue\'s own suite',
    ]);
  });
});
