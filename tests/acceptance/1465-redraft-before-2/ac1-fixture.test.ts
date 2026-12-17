import { afterEach, expect, test } from 'vitest';
import { AC1, INVENTORY, PAGES_DIR, REPO, TABLE, addPageLike, copyApp, expectTable, fileOf, git, inventory, inventoryRows, mergeBase, removeTempRoots } from './helpers.ts';

afterEach(removeTempRoots);

test(`${AC1} a page added with one table row and one file is picked up by the inventory with no other source edit`, () => {
  const root = copyApp();
  addPageLike(root, 'decided', 'planted');
  const stale = inventory(root, '--check');
  expect(stale.status, stale.out).toBe(1);
  expect(stale.fails.some((line) => line.includes('planted')), stale.out).toBe(true);
  const written = inventory(root);
  expect(written.status, written.out).toBe(0);
  expect(inventoryRows(root).filter((row) => row.page === 'planted')).toHaveLength(1);
});

test(`${AC1} the fixture page's commit changes only the table, its one new file and the regenerated inventory`, () => {
  expectTable(REPO);
  const base = mergeBase();
  const commits = git('log', '--format=%H', `${base}..HEAD`).split('\n').filter(Boolean)
    .map((sha) => ({ sha, name: /^Fixture page: (\S+)\s*$/m.exec(git('show', '-s', '--format=%B', sha))?.[1] }))
    .filter((commit) => commit.name);
  expect(commits.map((c) => c.sha), `no commit since ${base} has a line "Fixture page: <name>"`).toHaveLength(1);
  const { sha, name } = commits[0] as { sha: string; name: string };
  expect(git('log', '--format=%H', 'HEAD', '--', TABLE).split('\n'), `${sha} is in the history of this tree's ${TABLE}`).toContain(sha);
  const files = git('show', '--format=', '--name-status', '--no-renames', sha).split('\n').filter(Boolean).map((line) => line.split('\t').join(' '));
  const allowed = [`A ${fileOf(name)}`, `M ${TABLE}`, `M ${INVENTORY}`];
  expect(files.filter((file) => !allowed.includes(file)), `files outside the table, ${PAGES_DIR}/ and the inventory`).toEqual([]);
  expect(files).toContain(`A ${fileOf(name)}`);
  expect(files).toContain(`M ${TABLE}`);
  const table = JSON.parse(git('show', `${sha}:${TABLE}`));
  expect(table.pages.filter((row: { name: string }) => row.name === name)).toHaveLength(1);
});
