import { describe, expect, it } from 'vitest';
import { ROADS, threeRoads, withDot, withStall } from './fixtures.ts';
import { AC, TIMEOUT, importGeojson, none, refusalOf, shapesOf } from './helpers.ts';
import { decodeLayer, lineAt, run, sameChain } from './shapes.ts';

const TYPED: Record<string, 'str' | 'i64' | 'f64' | 'bool'> = { ref: 'str', name: 'str', lanes: 'i64', width: 'f64', paved: 'bool' };

describe(`${AC[1]} GeoJSON lines in, each LineString one open arc and each MultiLineString part one arc under its feature's key`, () => {
  it(`${AC[1]} three lines, one a MultiLineString of two parts, import as 4 arcs with their str, i64, f64 and bool columns`, () => {
    const layer = decodeLayer(shapesOf(importGeojson(threeRoads(), 'ref'), 'the three roads'), 'the three roads');
    expect(layer.lines.map((l) => l.key).sort(), 'the asset\'s lines are the three roads, by key').toEqual(['A1', 'B2', 'C3']);
    expect(layer.arcs.length, 'the three roads import as 4 arcs').toBe(4);
    expect(layer.regions.length, 'no line becomes a region').toBe(0);
    const failures: string[] = [];
    for (const road of ROADS) {
      const line = lineAt(layer, road.ref, 'the three roads');
      if (line.arcs.length !== road.parts.length) failures.push(`${road.ref} names ${line.arcs.length} arcs, not ${road.parts.length}`);
      road.parts.forEach((part, k) => {
        const ref = line.arcs[k];
        const got = ref ? run(layer, ref) : [];
        if (!sameChain(got, part)) failures.push(`${road.ref}'s arc ${k + 1} runs ${JSON.stringify(got)}, not ${JSON.stringify(part)} in the feature's order`);
      });
      if (line.rows.length !== 1) failures.push(`${road.ref} has ${line.rows.length} rows, not one for the file's period`);
      const row = line.rows[0];
      if (row === undefined) continue;
      const period = layer.linePeriods[row];
      if (period?.[0] !== 2000 || period?.[1] !== 2010) failures.push(`${road.ref}'s row is in ${JSON.stringify(period)}, not the file's [2000, 2010]`);
      for (const [column, type] of Object.entries(TYPED)) {
        const value = layer.lineColumns.get(column)?.[row];
        const stored = layer.types.get(column);
        const wanted = road[column as keyof typeof road];
        if (stored !== type || value !== wanted) failures.push(`${road.ref}'s ${column} is ${JSON.stringify(value)} in a ${stored ?? 'missing'} column, not ${JSON.stringify(wanted)} in a ${type} one`);
      }
    }
    const named = layer.lines.flatMap((l) => l.arcs.map(([a]) => a)).sort();
    if (JSON.stringify(named) !== JSON.stringify([0, 1, 2, 3])) failures.push(`the lines name arcs ${JSON.stringify(named)}, not each of the 4 arcs once`);
    none(failures, 'the three imported roads');
  }, TIMEOUT);

  it(`${AC[1]} a line of one position is refused, naming it, and a line with a zero-length segment is refused, naming it`, () => {
    const dot = refusalOf(importGeojson(withDot(), 'ref'), 'the file with a one-position line');
    expect(dot, 'the refusal names the one-position line Dot').toContain('Dot');
    const stall = refusalOf(importGeojson(withStall(), 'ref'), 'the file with a zero-length segment');
    expect(stall, 'the refusal names the line Stall, whose segment has no length').toContain('Stall');
  }, TIMEOUT);
});
