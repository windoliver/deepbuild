import { afterEach, expect, test } from 'vitest';
import { AC, addPlantedLikeDecided, checkAfterRegenerating, copyApp, decidedRow, removeTempRoots, tableWithDecided, writeTable } from './helpers.ts';

afterEach(removeTempRoots);

test(`${AC[5]} a planted eleventh row with no issue that requires it fails --check, naming it`, () => {
  const root = copyApp();
  addPlantedLikeDecided(root, ({ issue: _issue, ...row }) => row);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => line.includes('planted')), check.out).toBe(true);
});

test(`${AC[5]} a row with two empties fails --check, naming the page and the missing empty`, () => {
  const root = copyApp();
  const table = tableWithDecided(root);
  expect(decidedRow(table).empties?.unreachable, `decided's unreachable empty before it is taken out`).toBeTruthy();
  delete decidedRow(table).empties?.unreachable;
  writeTable(root, table);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line) && /unreachable|couldn't check/i.test(line)), check.out).toBe(true);
});

test(`${AC[5]} a page listed in neither the View menu nor ⌘K fails --check, naming it`, () => {
  const root = copyApp();
  const table = tableWithDecided(root);
  decidedRow(table).reach = [];
  writeTable(root, table);
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line)), check.out).toBe(true);
});
