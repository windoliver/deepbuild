import { describe, expect, it } from 'vitest';
import { RINGED_HOLE, SEAM_AREA_KM2, ringedBox, seamBox } from './fixtures.ts';
import { AC, TIMEOUT, importGeojson, none, show, shapesOf } from './helpers.ts';
import { boxAreaKm2, decodeLayer, polygonAreaKm2, regionAt, ringPoints, sameRing, type Layer, type LonLat } from './shapes.ts';

const AREA_TOLERANCE = 0.001;
const BOUNDS_DEG = 1e-9;

interface Piece { rings: LonLat[][]; west: number; east: number; area: number }
function piecesOf(layer: Layer, key: string): Piece[] {
  return regionAt(layer, key, `the ${key} box`).polygons.map((p) => {
    const rings = p.map((ring) => ringPoints(layer, ring));
    const lons = rings.flat().map((q) => q[0]);
    return { rings, west: Math.min(...lons), east: Math.max(...lons), area: polygonAreaKm2(rings) };
  }).sort((a, b) => a.west - b.west);
}
function splitFailures(key: string, pieces: Piece[], bounds: [number, number][], wantKm2: number): string[] {
  const failures: string[] = [];
  const total = pieces.reduce((s, p) => s + p.area, 0);
  if (pieces.length !== 2) failures.push(`${key} is ${pieces.length} piece${pieces.length === 1 ? '' : 's'}, spanning ${show(pieces.map((p) => [p.west, p.east]))}, not two split at ±180°`);
  pieces.forEach((p, i) => {
    const want = bounds[i];
    if (!want || Math.abs(p.west - want[0]) > BOUNDS_DEG || Math.abs(p.east - want[1]) > BOUNDS_DEG) failures.push(`${key}'s piece ${i + 1} spans ${p.west}° to ${p.east}°, not ${show(want)}`);
  });
  if (!(Math.abs(total / wantKm2 - 1) <= AREA_TOLERANCE)) failures.push(`${key}'s pieces add up to ${total.toFixed(1)} km², not ${wantKm2.toFixed(1)} km² within 0.1%`);
  return failures;
}

describe(`${AC[4]} a ring across the date line is split at ±180°, never filled around the world`, () => {
  it(`${AC[4]} the box from 179°E to 179°W between 1°S and 1°N gives two pieces with a total area of 49,455 km² within 0.1% on the 6,371.0088 km sphere; an importer that fills the world band fails`, () => {
    expect(boxAreaKm2(2, -1, 1), 'the box\'s area on the sphere').toBeCloseTo(SEAM_AREA_KM2, -1);
    const layer = decodeLayer(shapesOf(importGeojson(seamBox(), 'name'), 'the date-line box'), 'the date-line box');
    none(splitFailures('Seam', piecesOf(layer, 'Seam'), [[-180, -179], [179, 180]], SEAM_AREA_KM2), 'the date-line box');
  }, TIMEOUT);

  it(`${AC[4]} a box across the date line with a hole east of it is split into two pieces, and the hole stays in the piece that holds it`, () => {
    const want = boxAreaKm2(4, -2, 2) - boxAreaKm2(1, -0.5, 0.5);
    const layer = decodeLayer(shapesOf(importGeojson(ringedBox(), 'name'), 'the holed date-line box'), 'the holed date-line box');
    const pieces = piecesOf(layer, 'Ringed');
    const failures = splitFailures('Ringed', pieces, [[-180, -178], [178, 180]], want);
    const east = pieces.find((p) => p.west >= 0);
    const holes = east ? east.rings.slice(1) : [];
    if (holes.length !== 1 || !sameRing(holes[0]!, RINGED_HOLE)) failures.push(`Ringed's piece east of the date line has holes ${show(holes)}, not the one hole ${show(RINGED_HOLE)}`);
    const west = pieces.find((p) => p.west < 0);
    if (west && west.rings.length !== 1) failures.push(`Ringed's piece west of the date line has ${west.rings.length - 1} holes, not none`);
    none(failures, 'the holed date-line box');
  }, TIMEOUT);
});
