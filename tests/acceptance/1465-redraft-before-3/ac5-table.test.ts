import { afterEach, expect, test } from 'vitest';
import { AC, addPageLike, checkAfterRegenerating, copyApp, removeTempRoots, rowNamed, tableHoldingPage, writeTable } from './helpers.ts';

afterEach(removeTempRoots);

test(`${AC[5]} a planted eleventh row with no issue that requires it fails --check, naming it`, () => {
  const root = copyApp();
  addPageLike(root, tableHoldingPage(root, 'decided'), 'decided', 'planted', ({ issue: _issue, ...row }) => row);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => line.includes('planted')), check.out).toBe(true);
});

test(`${AC[5]} a row with two empties fails --check, naming the page and the missing empty`, () => {
  const root = copyApp();
  const table = tableHoldingPage(root, 'decided');
  delete rowNamed(table, 'decided').empties?.unreachable;
  writeTable(root, table);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line) && /unreachable|couldn't check/i.test(line)), check.out).toBe(true);
});

test(`${AC[5]} a page listed in neither the View menu nor ⌘K fails --check, naming it`, () => {
  const root = copyApp();
  const table = tableHoldingPage(root, 'decided');
  rowNamed(table, 'decided').reach = [];
  writeTable(root, table);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line)), check.out).toBe(true);
});
