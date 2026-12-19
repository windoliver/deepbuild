import { describe, it } from 'vitest';
import { IN_THE_SEA, PLACE_ROWS, WRONG_REALM, placesTable, provinceFiles, thirtyPlaces, type Place } from './fixtures.ts';
import { AC, TIMEOUT, importShapes, none, plantedFails, shapeImport, shapesOf, within, type Planted, type Verdict } from './helpers.ts';

const provinces = (): Buffer => shapesOf(importShapes(shapeImport('geojson', provinceFiles(), { key: 'name' })), 'the four provinces');
const cleanFailures = (v: Verdict): string[] => (v.passed && v.failures.length === 0 ? [] : [`geo.within fails the clean table of 30 places: ${v.failures.join(' | ')}`]);
function plantedRowFailures(v: Verdict, row: number, expected: string, found: string): string[] {
  if (v.passed) return [`geo.within passes the table with a planted row ${row}`];
  const named = new RegExp(`\\brow\\W*${row}\\b[\\s\\S]*\\bexpected\\W*${expected}\\b[\\s\\S]*\\bfound\\W*${found}\\b`);
  return v.failures.some((m) => named.test(m)) ? [] : [`no failure names row ${row}, expected ${expected} and found ${found}: ${v.failures.join(' | ')}`];
}
const withRow = (planted: Place): Buffer => placesTable([...thirtyPlaces(), planted]);

describe(`${AC[8]} geo.within on a table of 30 places across 4 periods`, () => {
  it(`${AC[8]} passes the 30 places; the planted check that samples regions fails them`, async () => {
    const layer = provinces();
    const table = placesTable(thirtyPlaces());
    none(cleanFailures(await within(layer, table, PLACE_ROWS)), 'geo.within on the 30 places');
    const planted: Planted = 'check_samples_regions';
    plantedFails(cleanFailures(await within(layer, table, PLACE_ROWS, planted)), 'geo.within fails the clean table of 30 places', planted);
  }, TIMEOUT);

  it(`${AC[8]} fails a planted row that names the wrong realm, naming the row, the expected realm and the one found, and fails a point in the sea with none`, async () => {
    const layer = provinces();
    none(plantedRowFailures(await within(layer, withRow(WRONG_REALM), PLACE_ROWS), 31, WRONG_REALM.realm, 'Quessant'), 'geo.within on the wrong realm');
    none(plantedRowFailures(await within(layer, withRow(IN_THE_SEA), PLACE_ROWS), 31, IN_THE_SEA.realm, 'none'), 'geo.within on the point in the sea');
  }, TIMEOUT);
});
