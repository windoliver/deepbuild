import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { AC, REPO, mergeBase, onMacOrInconclusive, removeTempRoots, tempRoot } from './helpers.ts';

afterEach(removeTempRoots);

const DELTA = 'docs/evidence/1465/delta.json';

type Report = { pages: { fixture: string; page: string; window: string; theme: string; picture: string }[]; findings: string[] };

function quietCheck(out: string, ...flags: string[]): Report {
  const run = spawnSync(process.execPath, ['scripts/quiet-check.mjs', ...flags, '--out', out], { cwd: REPO, encoding: 'utf8', timeout: 3_600_000 });
  expect(existsSync(join(out, 'report.json')), `${run.stdout}${run.stderr}`).toBe(true);
  return JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'));
}

const pictureHash = (dir: string, picture: string): string => createHash('sha256').update(readFileSync(join(dir, picture))).digest('hex');

test(`${AC[3]} the real app's tree and pictures match the merge base's, with every leftover delta listed`, () => {
  onMacOrInconclusive("comparing the real app's tree and pictures with the merge base's");
  const base = mergeBase();
  const [mine, theirs] = [tempRoot(), tempRoot()];
  const head = quietCheck(mine);
  const baseDrive = join(REPO, 'target', 'quiet-base', `${base}.deep-drive`);
  expect(existsSync(baseDrive), `the quiet check built no merge-base deep-drive at ${baseDrive}`).toBe(true);
  const before = quietCheck(theirs, '--drive', baseDrive, '--base', baseDrive);
  const deltas = [
    ...head.findings.map((finding) => finding.split(' Fix: ')[0]),
    ...head.pages.flatMap((page) => {
      const was = before.pages.find((p) => p.fixture === page.fixture && p.page === page.page && p.window === page.window && p.theme === page.theme);
      if (!was) return [`picture ${page.picture}: the merge base drew no such page`];
      return pictureHash(mine, page.picture) === pictureHash(theirs, was.picture) ? [] : [`picture ${page.picture}: differs from the merge base's`];
    }),
  ];
  const listed: { delta: string; why: string }[] = existsSync(join(REPO, DELTA)) ? JSON.parse(readFileSync(join(REPO, DELTA), 'utf8')) : [];
  expect(listed.filter((entry) => !entry.why?.trim()).map((entry) => entry.delta), 'deltas listed with no reason').toEqual([]);
  expect(deltas.filter((delta) => !listed.some((entry) => entry.delta === delta)), `deltas ${DELTA} doesn't list`).toEqual([]);
  expect(listed.filter((entry) => !deltas.includes(entry.delta)).map((entry) => entry.delta), `entries of ${DELTA} the run no longer shows`).toEqual([]);
}, 7_300_000);
