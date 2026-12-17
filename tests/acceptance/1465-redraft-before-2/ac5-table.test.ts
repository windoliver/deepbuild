import { afterEach, expect, test } from 'vitest';
import { AC5, addPageLike, checkAfterRegenerating, copyApp, expectPageFile, expectRow, expectTable, removeTempRoots, writeTable } from './helpers.ts';

afterEach(removeTempRoots);

test(`${AC5} a planted eleventh row with no issue that requires it fails --check, naming it`, () => {
  const root = copyApp();
  addPageLike(root, 'decided', 'planted', ({ issue: _issue, ...row }) => row);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => line.includes('planted')), check.out).toBe(true);
});

test(`${AC5} a row with two empties fails --check, naming the page and the missing empty`, () => {
  const root = copyApp();
  const table = expectTable(root);
  const decided = expectRow(table, 'decided');
  expectPageFile(root, 'decided');
  expect(typeof decided.empties?.unreachable, `decided's row holds its couldn't check empty before it is taken out`).toBe('string');
  delete decided.empties?.unreachable;
  writeTable(root, table);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line) && /unreachable|couldn't check/i.test(line)), check.out).toBe(true);
});

test(`${AC5} a page listed in neither the View menu nor ⌘K fails --check, naming it`, () => {
  const root = copyApp();
  const table = expectTable(root);
  const decided = expectRow(table, 'decided');
  expectPageFile(root, 'decided');
  expect(decided.reach?.length, `decided's row is reached from the View menu or ⌘K before its reach is emptied`).toBeGreaterThan(0);
  decided.reach = [];
  writeTable(root, table);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line)), check.out).toBe(true);
});
