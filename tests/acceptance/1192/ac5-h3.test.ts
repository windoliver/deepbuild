import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { LOOK, R_KM, h3Doc, unitAt } from './fixtures.ts';
import { AC, REPO, TIMEOUT, arr, none, num, obj, removeTemps, render, show, str, strings } from './helpers.ts';
import { H3_RESOLUTION, h3Rows, type LonLat } from './points.ts';

afterAll(removeTemps);

interface Reference { resolution: number; rows: { key: string; lon: number; lat: number; cell: string }[]; boundaries: Record<string, LonLat[]> }
const REFERENCE = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '1192', 'h3-cells.json'), 'utf8')) as Reference;

const dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: number[], b: number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
function sphericalAreaKm2(boundary: LonLat[]): number {
  const corners = boundary.map(([lon, lat]) => unitAt(lon, lat));
  const first = corners[0]!;
  const angle = corners.slice(1, -1).reduce((sum, b, i) => {
    const c = corners[i + 2]!;
    return sum + 2 * Math.atan2(dot(first, cross(b, c)), 1 + dot(first, b) + dot(b, c) + dot(first, c));
  }, 0);
  return Math.abs(angle) * R_KM * R_KM;
}

describe(`${AC[5]} a thousand seeded points in H3 cells of resolution 4`, () => {
  it(`${AC[5]} every point falls in the cell the H3 reference assigns it, cell by cell, and with per_area a cell's value is its count over its spherical area in km² within 1e-6`, () => {
    const rows = h3Rows();
    expect(REFERENCE.rows.map(({ key, lon, lat }) => ({ key, lon, lat })), 'the reference holds this suite\'s points').toEqual(rows);
    expect(REFERENCE.resolution, 'the reference\'s resolution').toBe(H3_RESOLUTION);
    const want = new Map<string, string[]>();
    for (const { key, cell } of REFERENCE.rows) want.set(cell, [...(want.get(cell) ?? []), key]);

    const [answer] = render('geometry', [{ doc: h3Doc(rows, H3_RESOLUTION), item: 'cells', t: 0, look: LOOK, view: { zoom: 1 } }]);
    const bins = new Map(arr(answer!['bins'], 'the set\'s bins').map((v) => { const b = obj(v, 'a bin'); return [str(b['cell'], 'a bin\'s cell'), b] as const; }));
    const failures = [...want].flatMap(([cell, keys]) => {
      const bin = bins.get(cell);
      if (!bin) return [`cell ${cell} isn't drawn; it holds ${show(keys)}`];
      const [members, count, value] = [strings(bin['members'], `${cell}: members`).slice().sort(), num(bin['count'], `${cell}: count`), num(bin['value'], `${cell}: value`)];
      const perKm2 = keys.length / sphericalAreaKm2(REFERENCE.boundaries[cell]!);
      return [
        ...(show(members, 1e5) === show(keys.slice().sort(), 1e5) && count === keys.length ? [] : [`cell ${cell} counts ${count} and holds ${show(members)}, want ${show(keys)}`]),
        ...(Math.abs(value / perKm2 - 1) <= 1e-6 ? [] : [`cell ${cell} reads ${value} per km², want ${perKm2}`]),
      ];
    });
    none([...failures, ...[...bins.keys()].filter((cell) => !want.has(cell)).map((cell) => `cell ${cell} is drawn and holds none of the points`)], 'the H3 cells');
  }, TIMEOUT);
});
