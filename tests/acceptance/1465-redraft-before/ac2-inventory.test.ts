import { afterEach, expect, test } from 'vitest';
import { AC, checkAfterRegenerating, copyApp, normalName, removeTempRoots, tableWithDecided, writeTable } from './helpers.ts';

afterEach(removeTempRoots);

test(`${AC[2]} a page whose file stays but whose row leaves the table fails --check, naming it`, () => {
  const root = copyApp();
  const table = tableWithDecided(root);
  writeTable(root, { ...table, pages: table.pages.filter((row) => normalName(row.name) !== 'decided') });
  const check = checkAfterRegenerating(root);
  expect(check.status, check.out).toBe(1);
  expect(check.fails.some((line) => /decided/i.test(line)), check.out).toBe(true);
});
