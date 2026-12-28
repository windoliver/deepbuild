import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { AC, INVENTORY, PAGES_DIR, TABLE, type Row, addPageLike, copyApp, fileOf, git, inventory, inventoryRowsForPage, mergeBase, removeTempRoots, tableHoldingPage, writeTable } from './helpers.ts';

afterEach(removeTempRoots);

test(`${AC[1]} a page added with one table row and one file is picked up by the inventory with no other source edit`, () => {
  const root = copyApp();
  addPageLike(root, tableHoldingPage(root, 'decided'), 'decided', 'planted');
  const stale = inventory(root, '--check');
  expect(stale.status, stale.out).toBe(1);
  expect(stale.fails.some((line) => line.includes('planted')), stale.out).toBe(true);
  const written = inventory(root);
  expect(written.status, written.out).toBe(0);
  expect(inventoryRowsForPage(root, 'planted')).toHaveLength(1);
});

test(`${AC[1]} the fixture page's commit changes only the table, its one new file and the regenerated inventory, and its row and file alone add the page to this checkout's inventory`, () => {
  const base = mergeBase();
  const commits = git('log', '--format=%H', `${base}..HEAD`).split('\n').filter(Boolean)
    .map((sha) => ({ sha, name: /^Fixture page: (\S+)\s*$/m.exec(git('show', '-s', '--format=%B', sha))?.[1] }))
    .filter((commit) => commit.name);
  expect(commits.map((c) => c.sha), `no commit since ${base} has a line "Fixture page: <name>"`).toHaveLength(1);
  const { sha, name } = commits[0] as { sha: string; name: string };
  const files = git('show', '--format=', '--name-status', '--no-renames', sha).split('\n').filter(Boolean).map((line) => line.split('\t').join(' '));
  const allowed = [`A ${fileOf(name)}`, `M ${TABLE}`, `M ${INVENTORY}`];
  expect(files.filter((file) => !allowed.includes(file)), `files outside the table, ${PAGES_DIR}/ and the inventory`).toEqual([]);
  expect(files).toContain(`A ${fileOf(name)}`);
  expect(files).toContain(`M ${TABLE}`);
  const fixtureRows = (JSON.parse(git('show', `${sha}:${TABLE}`)) as { pages: Row[] }).pages.filter((row) => row.name === name);
  expect(fixtureRows).toHaveLength(1);
  const root = copyApp();
  const table = tableHoldingPage(root, 'decided');
  writeTable(root, { pages: [...table.pages.filter((row) => row.name !== name), ...fixtureRows] });
  writeFileSync(join(root, fileOf(name)), git('show', `${sha}:${fileOf(name)}`));
  const written = inventory(root);
  expect(written.status, written.out).toBe(0);
  expect(inventoryRowsForPage(root, name), `${name}'s inventory row from its fixture row and file`).toHaveLength(1);
});
