import { describe, expect, it } from 'vitest';
import { FAR_EAST, HOLM_HOLE, HOLM_OUTER, INLY, KNOT_CROSSING, THREE, TWAIN, knotted, one, pastTheAntimeridian, threeRegions } from './fixtures.ts';
import { AC, TIMEOUT, importShapes, none, num, pairPattern, refusalOf, reportOf, shapeImport, shapesOf } from './helpers.ts';
import { cell, decodeLayer, regionAt, ringPoints, sameRing, type LonLat } from './shapes.ts';

const WANT_RINGS: Record<string, LonLat[][][]> = { Holm: [[HOLM_OUTER, HOLM_HOLE]], Inly: [[INLY]], Twain: [[TWAIN[0]!], [TWAIN[1]!]] };
const TYPED: Record<string, 'str' | 'i64' | 'f64' | 'bool'> = { name: 'str', founded: 'i64', share: 'f64', coastal: 'bool' };

describe(`${AC[1]} GeoJSON regions in, and the refusals that name a feature and a position`, () => {
  it(`${AC[1]} three regions, one a MultiPolygon and one with a hole, import with their keys and their str, i64, f64 and bool columns`, () => {
    const answer = importShapes(shapeImport('geojson', one(threeRegions()), { key: 'code' }));
    const layer = decodeLayer(shapesOf(answer, 'the three regions'), 'the three regions');
    expect(num(reportOf(answer, 'the three regions')['regions'], 'the report\'s regions'), 'the report counts three regions').toBe(3);
    expect(layer.regions.map((r) => r.key).sort(), 'the layer\'s keys').toEqual(['Holm', 'Inly', 'Twain']);
    const failures: string[] = [];
    for (const want of THREE) {
      const region = regionAt(layer, want.code, 2000, 'the three regions');
      const wantPolygons = WANT_RINGS[want.code]!;
      const got = region.polygons.map((p) => p.map((ring) => ringPoints(layer, ring)));
      if (got.length !== wantPolygons.length) failures.push(`${want.code} has ${got.length} polygons, not ${wantPolygons.length}`);
      for (const polygon of wantPolygons) {
        const matched = got.some((g) => g.length === polygon.length && polygon.every((ring, k) => sameRing(g[k]!, ring)));
        if (!matched) failures.push(`${want.code} has no polygon whose outer ring and holes are ${JSON.stringify(polygon)}; it has ${JSON.stringify(got)}`);
      }
      const row = region.rows[0]!;
      for (const [column, type] of Object.entries(TYPED)) {
        const value = cell(layer, column, row, `${want.code}'s ${column}`);
        const wanted = want[column as keyof typeof want];
        const stored = layer.types.get(column);
        if (stored !== type || value !== wanted) failures.push(`${want.code}'s ${column} is ${JSON.stringify(value)} in a ${stored} column, not ${JSON.stringify(wanted)} in a ${type} one`);
      }
    }
    none(failures, 'the three imported regions');
  }, TIMEOUT);

  it(`${AC[1]} a self-crossing ring is refused, naming its feature and the position where it crosses, and a longitude of 181 is refused, naming its position`, () => {
    const knot = refusalOf(importShapes(shapeImport('geojson', one(knotted()), { key: 'code' })), 'the file with a self-crossing ring');
    expect(knot, 'the refusal names the feature Knot').toContain('Knot');
    expect(knot, `the refusal names the crossing at ${KNOT_CROSSING.join(', ')}`).toMatch(pairPattern(...KNOT_CROSSING));
    const far = refusalOf(importShapes(shapeImport('geojson', one(pastTheAntimeridian()), { key: 'code' })), 'the file with a longitude of 181');
    expect(far, `the refusal names the position ${FAR_EAST.join(', ')}`).toMatch(pairPattern(...FAR_EAST));
  }, TIMEOUT);
});
