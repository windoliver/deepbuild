import { describe, expect, it } from 'vitest';
import { CONE, PLATE, coneTiff, geotiffImport, readGray16, type Gray16 } from './fixtures.ts';
import { AC, TIMEOUT, arr, num, outputOf, pairPattern, refusalOf, reportOf, runGeoTool, type Answer } from './helpers.ts';

const importCone = (tiff: Buffer, nodata?: 'sea_level'): Answer => {
  const { params, inputs } = geotiffImport(tiff, nodata);
  return runGeoTool(params, inputs);
};
function heights(answer: Answer, what: string): { at: (col: number, row: number) => number; map: Gray16 } {
  const map = readGray16(outputOf(answer, 'heightmap', what));
  const [lo, hi] = arr(reportOf(answer, what)['range'], `${what}: the report's range`).map((v, i) => num(v, `${what}: range[${i}]`)) as [number, number];
  const side = PLATE.size.map((s) => s / PLATE.spacing + 1);
  expect([map.width, map.height], `${what}: the heightmap has a sample at every plate point`).toEqual(side);
  return { map, at: (col, row) => lo + (map.samples[row * map.width + col]! * (hi - lo)) / 65535 };
}
const centre = (PLATE.size[0] / PLATE.spacing) / 2;
const SAMPLES: { name: string; col: number; row: number; want: number }[] = [
  { name: 'the apex', col: centre, row: centre, want: CONE.apex },
  { name: '100 km east', col: centre + 100 / PLATE.spacing, row: centre, want: CONE.apex - 100 * CONE.perKm },
  { name: '100 km north', col: centre, row: centre - 100 / PLATE.spacing, want: CONE.apex - 100 * CONE.perKm },
];

describe(`${AC[6]} an elevation GeoTIFF of a cone onto a plate`, () => {
  it(`${AC[6]} the plate's heightmap is 2,000 m at the apex and 1,000 m at 100 km, each within 2 m`, () => {
    const cone = heights(importCone(coneTiff(false)), 'the cone');
    for (const s of SAMPLES) expect(Math.abs(cone.at(s.col, s.row) - s.want), `the plate at ${s.name} (sample ${s.col}, ${s.row}) is ${cone.at(s.col, s.row).toFixed(2)} m, want ${s.want} m within 2 m`).toBeLessThanOrEqual(2);
  }, TIMEOUT);

  it(`${AC[6]} one nodata cell is refused, naming the cell, and imports with nodata: sea_level`, () => {
    const tiff = coneTiff(true);
    const refusal = refusalOf(importCone(tiff), 'the cone with a nodata cell');
    expect(refusal, `the refusal names the cell ${CONE.nodataCell.join(', ')}`).toMatch(pairPattern(...CONE.nodataCell));
    const sea = heights(importCone(tiff, 'sea_level'), 'the cone with a nodata cell at sea level');
    const apex = SAMPLES[0]!;
    expect(Math.abs(sea.at(apex.col, apex.row) - apex.want), `with nodata: sea_level the apex is ${sea.at(apex.col, apex.row).toFixed(2)} m, want ${apex.want} m within 2 m`).toBeLessThanOrEqual(2);
  }, TIMEOUT);
});
