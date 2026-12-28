import { describe, expect, it } from 'vitest';
import { one, topoPositions, topojson, topologyAsGeojson } from './fixtures.ts';
import { AC, TIMEOUT, importShapes, none, shapeImport, shapesOf } from './helpers.ts';
import { decodeLayer, pointText } from './shapes.ts';

describe(`${AC[3]} a quantized TopoJSON and the GeoJSON of the same regions`, () => {
  it(`${AC[3]} give the same geo.shapes@1 bytes, and every decoded position is a dequantized one within 1e-9°`, () => {
    const fromTopo = shapesOf(importShapes(shapeImport('topojson', one(topojson()), { key: 'name' })), 'the TopoJSON');
    const fromGeo = shapesOf(importShapes(shapeImport('geojson', one(topologyAsGeojson()), { key: 'name' })), 'the GeoJSON');
    expect(fromTopo.equals(fromGeo), `the TopoJSON's asset (${fromTopo.length} bytes) is byte for byte the GeoJSON's (${fromGeo.length} bytes)`).toBe(true);
    const layer = decodeLayer(fromTopo, 'the TopoJSON');
    expect(layer.regions.map((r) => r.key).sort(), 'the TopoJSON\'s keys').toEqual(['Eastby', 'Midby', 'Westby']);
    const wanted = topoPositions();
    const decoded = layer.arcs.flat();
    none(decoded.flatMap((p) => (wanted.some((w) => Math.abs(w[0] - p[0]) <= 1e-9 && Math.abs(w[1] - p[1]) <= 1e-9) ? [] : [`${pointText(p)} is no dequantized position within 1e-9°`])), 'the decoded positions');
    none(wanted.flatMap((w) => (decoded.some((p) => Math.abs(w[0] - p[0]) <= 1e-9 && Math.abs(w[1] - p[1]) <= 1e-9) ? [] : [`the dequantized ${pointText(w)} is in no arc`])), 'the dequantized positions');
  }, TIMEOUT);
});
