import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, useDir } from '../425/helpers.ts';
import {
  AC3, BEFORE_THE_FIX, REPO, REPORT, TASTE_425, TASTE_425_PICTURES, git, readReport, tasteChangesSince, tasteOf425BeforeTheFix, wrongTasteChanges, type Taste,
} from './helpers.ts';

const dir = useDir();
const PLAIN_GIT = {
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'planted', GIT_AUTHOR_EMAIL: 'planted@example.invalid', GIT_COMMITTER_NAME: 'planted', GIT_COMMITTER_EMAIL: 'planted@example.invalid',
};

const onOtherPictures = (taste: Taste, digit: string): Taste => ({ ...taste, screenshots: Object.fromEntries(Object.keys(taste.screenshots).map((name) => [name, digit.repeat(64)])) });

function write(root: string, taste: Taste): void {
  mkdirSync(dirname(join(root, TASTE_425)), { recursive: true });
  writeFileSync(join(root, TASTE_425), JSON.stringify(taste));
}

function commit(root: string, taste: Taste, message: string): void {
  write(root, taste);
  git(root, ['add', TASTE_425], PLAIN_GIT);
  git(root, ['commit', '-q', '-m', message], PLAIN_GIT);
}

describe(`${AC3} #425's taste record`, () => {
  it(`${AC3} ${TASTE_425} is left for its owner: the report holds #425's hashes as its call held them before #1297, and since then they change only by a later call that isn't #1297's`, () => {
    const left = tasteOf425BeforeTheFix();
    const { hashes } = readReport();
    const rebased = TASTE_425_PICTURES.filter((name) => hashes[`425/taste/${name}`]?.recorded !== left.screenshots[name]);
    none(rebased.map((name) => `${name}: #425's call before #1297 held ${left.screenshots[name]}, the report says ${hashes[`425/taste/${name}`]?.recorded}`), `${REPORT} holds #425's own record`);
    none(wrongTasteChanges(tasteChangesSince(REPO, BEFORE_THE_FIX)), `${TASTE_425} changes only by #425's own call`);

    const root = dir();
    git(root, ['init', '-q'], PLAIN_GIT);
    commit(root, left, '#425 AC6: the taste call');
    const start = String(git(root, ['rev-parse', 'HEAD'])).trim();
    commit(root, { ...onOtherPictures(left, '1'), when: '2026-11-22T00:00:00Z' }, 'The sun\'s shadow on smooth-shaded faces, with its pictures judged (#1297)');
    commit(root, { ...onOtherPictures(left, '2'), when: '2026-12-01T00:00:00Z' }, '#425 AC6: the call made again on the pictures #1297 moved');
    write(root, { ...onOtherPictures(left, '3'), when: '2026-12-01T00:00:00Z' });
    expect(wrongTasteChanges(tasteChangesSince(root, start)), 'the planted change for #1297 and the planted edit of the hashes fail, and the owner\'s later call doesn\'t').toEqual([
      expect.stringMatching(/^commit [0-9a-f]{10}, a change for #1297, re-records /),
      expect.stringMatching(/^the working tree re-records .* under a call made at 2026-12-01T00:00:00Z, no later than/),
    ]);
  }, 60_000);
});
