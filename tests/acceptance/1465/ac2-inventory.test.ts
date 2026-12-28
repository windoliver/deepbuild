import { afterEach, expect, test } from 'vitest';
import { AC, REPO, copyApp, inventory, normalName, readTable, removeTempRoots, run, writeTable } from './helpers.ts';

afterEach(removeTempRoots);

test(`${AC[2]} app-inventory.mjs --check passes on this branch`, () => {
  const check = run(['scripts/app-inventory.mjs', '--check'], REPO);
  expect([check.status, check.fails], check.out).toEqual([0, []]);
});

test(`${AC[2]} a page whose file stays but whose row leaves the table fails --check, naming it`, () => {
  const root = copyApp();
  const table = readTable(root);
  writeTable(root, { ...table, pages: table.pages.filter((row) => normalName(row.name) !== 'decided') });
  inventory(root);
  const check = inventory(root, '--check');
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line)), check.out).toBe(true);
});
