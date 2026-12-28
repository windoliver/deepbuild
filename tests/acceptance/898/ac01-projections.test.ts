import { describe, expect, it } from 'vitest';
import { kitOf, registryRow } from '../222/helpers.ts';
import { scenario } from '../490/helpers.ts';
import { binOf, prebuild, runShow, useTemp } from '../900/helpers.ts';
import { R_KM, arcBetween, cellAreaKm2, destination, lonApart, seeded, shoelace, type LonLat, type Xy } from './closed-forms.ts';
import { AC, LOOK, TIMEOUT, accepted, answers, figure, none, plantedFails, projection, show, useRender, withId, type JsonObject, type Projection } from './helpers.ts';

prebuild();
const render = useRender();
const temp = useTemp();
const POINTS = 10_000;
const TOLERANCE_DEG = 1e-9;
const AT: Xy = [480, 300];
const FIVE: Projection[] = [
  { kind: 'equirectangular', center: [0, 0], scale: 0.1, at: AT },
  { kind: 'mercator', center: [0, 0], scale: 0.1, at: AT },
  { kind: 'albers', center: [105, 36], parallels: [25, 47], scale: 0.1, at: AT },
  { kind: 'lambert_conic', center: [105, 36], parallels: [25, 47], scale: 0.1, at: AT },
  { kind: 'orthographic', center: [105, 36], scale: 0.1, at: AT },
];
const named = (kind: string): Projection => FIVE.find((p) => p.kind === kind)!;

function ask(p: Projection, fields: JsonObject): JsonObject {
  const [answer] = answers(render(), 'geometry', [{ doc: withId('doc-898-projection', figure('A projection', [960, 600], [projection(p)])), item: 'map', t: 0, look: LOOK, ...fields }]);
  return accepted(answer, `${p.kind}'s geometry`);
}
const forward = (p: Projection, points: LonLat[]): (Xy | null)[] => ask(p, { forward: points })['forward'] as (Xy | null)[];
const inverse = (p: Projection, points: Xy[]): (LonLat | null)[] => ask(p, { inverse: points })['inverse'] as (LonLat | null)[];
function drawn(p: Projection, points: LonLat[]): Xy[] {
  const out = forward(p, points);
  expect(out.length, `${p.kind} answers one position per point`).toBe(points.length);
  return out.map((v, i) => {
    expect(v, `${p.kind} maps ${show(points[i])}, which is in its domain`).not.toBeNull();
    return v!;
  });
}
function pointsIn(kind: string, random: () => number): LonLat {
  const u = random(), v = random();
  if (kind === 'orthographic') return destination([105, 36], 360 * u, 85 * Math.sqrt(v));
  const [south, north] = kind === 'lambert_conic' ? [-60, 85] : kind === 'mercator' ? [-84, 84] : [-85, 85];
  return [-179.9 + 359.8 * u, south! + (north! - south!) * v];
}

describe(`${AC[1]} projections hold their closed forms on the sphere`, () => {
  it(`${AC[1]} Mercator gives y = 1.3169579 R at 60°N`, () => {
    const [at] = drawn(named('mercator'), [[0, 60]]);
    expect(at![0], 'a place on the center\'s meridian keeps the center\'s x').toBeCloseTo(AT[0], 9);
    expect(Math.abs((AT[1] - at![1]) / 0.1 / R_KM - 1.3169579), 'Mercator\'s y at 60°N, in R').toBeLessThanOrEqual(5e-8);
  }, TIMEOUT);

  it(`${AC[1]} Albers maps the cell 110–111°E, 30–31°N to an area within 1e-6 of 10,653.35 km²`, () => {
    const want = cellAreaKm2(1, 30, 31);
    expect(want, 'the cell\'s area on the sphere').toBeCloseTo(10_653.35, 2);
    const n = 1000;
    const side = (from: LonLat, to: LonLat): LonLat[] => Array.from({ length: n }, (_, k) => [from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n]);
    const corners: LonLat[] = [[110, 30], [111, 30], [111, 31], [110, 31]];
    const area = shoelace(drawn(named('albers'), corners.flatMap((c, i) => side(c, corners[(i + 1) % 4]!)))) / 0.1 ** 2;
    expect(Math.abs(area / want - 1), `Albers maps the cell to ${area} km², want ${want}`).toBeLessThanOrEqual(1e-6);
  }, TIMEOUT);

  it(`${AC[1]} Lambert's two scale factors agree within 1e-9 at four points`, () => {
    const p = named('lambert_conic');
    const at: LonLat[] = [[100, 25], [112, 47], [90, 10], [125, 60]];
    const step = 0.05;
    const weights = [1, -8, 8, -1].map((w) => w / 12);
    const offsets = [-2, -1, 1, 2];
    const out = drawn(p, at.flatMap(([lon, lat]): LonLat[] => [...offsets.map((k): LonLat => [lon + k * step, lat]), ...offsets.map((k): LonLat => [lon, lat + k * step])]));
    const speed = (run: Xy[]): number => Math.hypot(...[0, 1].map((axis) => run.reduce((s, q, i) => s + weights[i]! * q[axis]!, 0))) / (0.1 * R_KM * ((step * Math.PI) / 180));
    const failures: string[] = [];
    at.forEach(([lon, lat], i) => {
      const along = speed(out.slice(8 * i, 8 * i + 4)) / Math.cos((lat * Math.PI) / 180);
      const up = speed(out.slice(8 * i + 4, 8 * i + 8));
      if (!(Math.abs(along - up) <= 1e-9)) failures.push(`at ${lon}°E ${lat}°N the parallel's scale factor is ${along}, the meridian's ${up}`);
      if ((lat === 25 || lat === 47) && !(Math.abs(up - 1) <= 1e-9)) failures.push(`on the standard parallel ${lat}° the scale factor is ${up}, want 1`);
    });
    none(failures, 'Lambert is conformal');
  }, TIMEOUT);

  it(`${AC[1]} orthographic hides a point 91° from its center and draws one at 89°`, () => {
    const p = named('orthographic');
    const bearings = [0, 75, 200, 310];
    const out = forward(p, [...bearings.map((b) => destination(p.center, b, 91)), ...bearings.map((b) => destination(p.center, b, 89))]);
    expect(out.slice(0, 4), 'points 91° away are hidden').toEqual([null, null, null, null]);
    expect(out.slice(4).filter((v) => v === null), 'points 89° away are drawn').toEqual([]);
    out.slice(4).forEach((v) => expect(Math.hypot(v![0] - AT[0], v![1] - AT[1]) / 0.1 / R_KM, 'a point 89° away lands sin 89° radii from the center').toBeCloseTo(Math.sin((89 * Math.PI) / 180), 9));
  }, TIMEOUT);

  it(`${AC[1]} each entry's inverse returns 10,000 seeded points within 1e-9°`, () => {
    const failures: string[] = [];
    for (const p of FIVE) {
      const random = seeded(898);
      const points = Array.from({ length: POINTS }, () => pointsIn(p.kind, random));
      const there = drawn(p, points);
      expect(new Set(there.map((v) => v.join())).size, `${p.kind} maps the seeded points apart`).toBeGreaterThan(POINTS * 0.99);
      const back = inverse(p, there);
      expect(back.length, `${p.kind}'s inverse answers one place per position`).toBe(POINTS);
      let worst = 0, where = 0;
      back.forEach((b, i) => {
        const off = b === null ? Infinity : Math.max(lonApart(b[0], points[i]![0]), Math.abs(b[1] - points[i]![1]));
        if (!(off <= worst)) { worst = off; where = i; }
      });
      if (!(worst <= TOLERANCE_DEG)) failures.push(`${p.kind}'s round trip is off by ${worst}° at ${show(points[where])}, ${arcBetween(p.center, points[where]!).toFixed(1)}° from its center`);
    }
    none(failures, 'round trips');
  }, TIMEOUT);

  it(`${AC[1]} every entry passes the registry's kit, and a planted entry whose inverse is off by 1e-6° fails it, named`, () => {
    const [registries] = runShow(binOf(), scenario(temp(), [{ call: 'registries' }]), 'AC1 registries');
    const row = registryRow(registries!, 'geo.projection@1');
    const entries = (row['entries'] as JsonObject[]).map((e) => ({ name: String(e['name']), kit: kitOf(e['kit']!, `${String(e['name'])}'s kit result`) }));
    none(FIVE.flatMap(({ kind }) => {
      const found = entries.find((e) => e.name === kind);
      if (!found) return [`geo.projection@1 doesn't list ${kind}`];
      const trips = found.kit.rules.find((r) => r.rule === 'round_trips');
      return found.kit.verdict === 'PASS' && trips?.verdict === 'PASS' ? [] : [`${kind}'s kit result is ${found.kit.verdict}, its round_trips ${trips?.verdict ?? 'missing'}`];
    }), 'the five entries pass the kit');
    const off = (row['planted'] as JsonObject[] | undefined)?.find((e) => e['name'] === 'inverse_off');
    expect(off, 'the registry lists its planted entry inverse_off').toBeDefined();
    const kit = kitOf(off!['result']!, 'inverse_off\'s kit result');
    const failed = kit.rules.filter((r) => r.verdict !== 'PASS');
    expect([kit.verdict, failed.map((r) => r.rule)], 'the planted entry fails the kit by its round trips alone').toEqual(['FAIL', ['round_trips']]);
    plantedFails(failed.map((r) => String(r.message)), 'inverse_off', 'inverse_off');
  }, TIMEOUT);
});
