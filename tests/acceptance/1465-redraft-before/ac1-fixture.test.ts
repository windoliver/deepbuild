import { afterEach, expect, test } from 'vitest';
import { AC, addPlantedLikeDecided, copyApp, inventory, inventoryRows, removeTempRoots } from './helpers.ts';

afterEach(removeTempRoots);

test(`${AC[1]} a page added with one table row and one file is picked up by the inventory with no other source edit`, () => {
  const root = copyApp();
  addPlantedLikeDecided(root);
  const stale = inventory(root, '--check');
  expect(stale.status, stale.out).toBe(1);
  expect(stale.fails.some((line) => line.includes('planted')), stale.out).toBe(true);
  const written = inventory(root);
  expect(written.status, written.out).toBe(0);
  expect(inventoryRows(root).filter((row) => row.page === 'planted')).toHaveLength(1);
});
