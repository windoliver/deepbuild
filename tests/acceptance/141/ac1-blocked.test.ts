import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  AC, FAITHFUL, TIMEOUT, arr, comparisonsListed, installImporter, nameOf, obj, promote, reasonOf, rowOf, runImport, said, shippedImportFixtures,
  shippedLane, verdictOf, world, type JsonObject,
} from './helpers.ts';

const asksOf = (record: JsonObject): JsonObject[] => arr(record['asks'], "the import lane record's asks").map((a) => obj(a, 'an ask'));
const shippedPathIn = (home: string): string => join(home, '.deepbuild', 'import-oracle', 'importer');

function expectEveryRowAndComparisonBlocked(record: JsonObject, fixtures: JsonObject[]): void {
  const rows = arr(record['rows'], 'rows').map((r) => String(obj(r, 'a row')['fixture'])).sort();
  expect(rows, 'the lane has a row for each shipped import fixture').toEqual(fixtures.map(nameOf).sort());
  for (const fixture of fixtures) {
    const row = rowOf(record, nameOf(fixture));
    expect(verdictOf(row), `${nameOf(fixture)}: ${said(row)}`).toBe('BLOCKED');
    expect(reasonOf(row), `${nameOf(fixture)}'s reason`).toMatch(/^importer_missing/);
    const comparisons = arr(row['comparisons'], `${nameOf(fixture)}'s comparisons`).map((c) => obj(c, 'a comparison'));
    expect(comparisons.map((c) => String(c['name'])).sort(), `${nameOf(fixture)} reports each comparison it lists`).toEqual([...comparisonsListed(fixture)].sort());
    for (const c of comparisons) expect(verdictOf(c), `${nameOf(fixture)}'s ${String(c['name'])} comparison`).toBe('BLOCKED');
    for (const t of arr(row['twins'], `${nameOf(fixture)}'s twins`).map((x) => obj(x, 'a twin'))) expect(verdictOf(t), `${nameOf(fixture)}'s twin ${String(t['name'])}`).toBe('BLOCKED');
  }
}

it(`${AC[1]} with no importer at the shipped path, every row and every comparison of the shipped import lane is BLOCKED naming importer_missing, with one ask raised once`, () => {
  const lane = shippedLane();
  expect(lane['runner'], 'the import lane runs through our runner script').toEqual(['node', 'scripts/import-lane.mjs']);
  expect(lane['importer'], "the importer is looked for in the person's own install").toBe('~/.deepbuild/import-oracle/importer');
  const fixtures = shippedImportFixtures();
  const w = world(null);

  const first = runImport(w, { shipped: true });
  expectEveryRowAndComparisonBlocked(first, fixtures);
  expect(asksOf(first).map((a) => a['id']), 'one unblock ask for the missing importer').toEqual(['import:importer_missing']);

  const again = runImport(w, { shipped: true });
  expectEveryRowAndComparisonBlocked(again, fixtures);
  expect(asksOf(again), 'the same missing importer raises no second ask').toEqual([]);
}, TIMEOUT);

it(`${AC[1]} planted importer-absent against an importer installed at the shipped path: installed, the rows leave BLOCKED, and promote still refuses each import fixture with oracle_never_must_pass`, () => {
  const fixtures = shippedImportFixtures();
  const w = world(null);
  expect(verdictOf(rowOf(runImport(w, { shipped: true }), nameOf(fixtures[0]!))), 'absent, the importer blocks the lane').toBe('BLOCKED');

  installImporter(shippedPathIn(w.home), FAITHFUL);
  const present = runImport(w, { shipped: true });
  for (const fixture of fixtures) {
    const row = rowOf(present, nameOf(fixture));
    expect(verdictOf(row), `${nameOf(fixture)} runs once the importer is installed: ${said(row)}`).not.toBe('BLOCKED');
  }
  expect(asksOf(present), 'an installed importer raises no ask').toEqual([]);

  for (const fixture of fixtures) {
    expect(promote(w, nameOf(fixture), { shipped: true }), `promote ${nameOf(fixture)}`).toMatchObject({ outcome: 'refused', code: 'oracle_never_must_pass' });
  }
}, TIMEOUT);
