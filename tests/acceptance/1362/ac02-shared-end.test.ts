import { describe, expect, it } from 'vitest';
import { EAST_ROAD, JUNCTION, NORTH_ROAD, meetingRoads } from './fixtures.ts';
import { AC, TIMEOUT, importGeojson, none, shapesOf } from './helpers.ts';
import { decodeLayer, lineAt, pointText, run, samePoint, type Layer, type LonLat } from './shapes.ts';

const TOLERANCE_DEG = 1e-9;

function positions(layer: Layer, key: string): LonLat[] {
  const line = lineAt(layer, key, 'the two roads');
  expect(line.arcs.length, `${key} is one LineString, so one arc`).toBe(1);
  return run(layer, line.arcs[0]!);
}

describe(`${AC[2]} an end point two lines share stays one f64 pair`, () => {
  it(`${AC[2]} North Road's last position and East Road's first, read from the asset, are both ${pointText(JUNCTION)} within 1e-9°; an importer that snaps each line alone moves it and fails, naming ${pointText(JUNCTION)}`, () => {
    const layer = decodeLayer(shapesOf(importGeojson(meetingRoads(), 'name'), 'the two roads'), 'the two roads');
    const north = positions(layer, 'North Road');
    const east = positions(layer, 'East Road');
    expect([north.length, east.length], 'each road keeps its three positions').toEqual([NORTH_ROAD.length, EAST_ROAD.length]);
    const ends: [string, LonLat][] = [['North Road\'s last position', north[north.length - 1]!], ['East Road\'s first position', east[0]!]];
    const failures = ends.flatMap(([what, at]) => (samePoint(at, JUNCTION, TOLERANCE_DEG) ? [] : [
      `${what} is ${pointText(at)}: the shared end point ${pointText(JUNCTION)} moved by (${Math.abs(at[0] - JUNCTION[0]).toExponential(2)}°, ${Math.abs(at[1] - JUNCTION[1]).toExponential(2)}°), past 1e-9°`,
    ]));
    const [[, a], [, b]] = ends as [[string, LonLat], [string, LonLat]];
    if (!samePoint(a, b, TOLERANCE_DEG)) failures.push(`the two roads no longer meet at ${pointText(JUNCTION)}: North Road ends at ${pointText(a)} and East Road starts at ${pointText(b)}`);
    none(failures, `the junction ${pointText(JUNCTION)}`);
  }, TIMEOUT);
});
