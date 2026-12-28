import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { AC, EMPTIES, REPO, TEN, addPageLike, copyApp, fileOf, inventory, normalName, readTable, removeTempRoots, rowNamed, writeTable } from './helpers.ts';

afterEach(removeTempRoots);

function checkAfterRegenerating(root: string) {
  inventory(root);
  return inventory(root, '--check');
}

test(`${AC[5]} the committed table holds the ten pages, each with its issue, its listing, its three empties' words and its one file`, () => {
  const { pages } = readTable(REPO);
  expect(pages.map((row) => normalName(row.name)).sort()).toEqual([...TEN].sort());
  for (const row of pages) {
    expect([row.title, row.area].every((field) => typeof field === 'string' && field.trim()), `${row.name}'s title and area`).toBe(true);
    expect(Number.isInteger(row.issue) && (row.issue as number) > 0, `${row.name}'s issue`).toBe(true);
    expect(row.reach?.length && row.reach.every((place) => ['view', 'commands'].includes(place)), `${row.name}'s reach`).toBeTruthy();
    expect(EMPTIES.filter((empty) => !(typeof row.empties?.[empty] === 'string' && row.empties[empty].trim())), `${row.name}'s empties`).toEqual([]);
    expect(existsSync(join(REPO, fileOf(row.name))), `${row.name}'s file ${fileOf(row.name)}`).toBe(true);
  }
});

test(`${AC[5]} a planted eleventh row with no issue that requires it fails --check, naming it`, () => {
  const root = copyApp();
  addPageLike(root, 'decided', 'planted', ({ issue: _issue, ...row }) => row);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => line.includes('planted')), check.out).toBe(true);
});

test(`${AC[5]} a row with two empties fails --check, naming the page and the missing empty`, () => {
  const root = copyApp();
  const table = readTable(root);
  delete rowNamed(table, 'decided').empties?.unreachable;
  writeTable(root, table);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line) && /unreachable|couldn't check/i.test(line)), check.out).toBe(true);
});

test(`${AC[5]} a page listed in neither the View menu nor ⌘K fails --check, naming it`, () => {
  const root = copyApp();
  const table = readTable(root);
  rowNamed(table, 'decided').reach = [];
  writeTable(root, table);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line)), check.out).toBe(true);
});
