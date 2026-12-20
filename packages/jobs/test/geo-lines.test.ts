import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { splitAtAntimeridian } from '../import/geo/antimeridian.mjs';
import { buildLayer } from '../import/geo/layer.mjs';
import { decodeShapes, encodeShapes, ringPoints } from '../import/geo/shapes.mjs';

type P = [number, number];
const R = 6371.0088;
const RAD = Math.PI / 180;

function ringKm2(ring: P[]): number {
  let s = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const dl = (b[0] - a[0]) * RAD, pa = a[1] * RAD, pb = b[1] * RAD;
    if (dl !== 0) s -= Math.abs(pb - pa) < 1e-12 ? dl * Math.sin(pa) : (dl * (Math.cos(pa) - Math.cos(pb))) / (pb - pa);
  });
  return s * R * R;
}
const open = (ring: P[]): P[] => ring.slice(0, -1);
const areaOf = (pieces: P[][][]): number => pieces.reduce((n, p) => n + p.reduce((m, r) => m + ringKm2(open(r)), 0), 0);
const boxKm2 = (dLon: number, s: number, n: number): number => R * R * dLon * RAD * (Math.sin(n * RAD) - Math.sin(s * RAD));
const closed = (ring: P[]): P[] => [...ring, ring[0]!];
const named = (k: number): string => `ring ${k}`;
const counts = () => ({ turned: 0 });

const grid = (lo: number, hi: number) => fc.integer({ min: lo * 1000, max: hi * 1000 }).map((v) => v / 1000);
const lat = grid(-80, 80);
const position = fc.tuple(grid(-179, 179), lat) as fc.Arbitrary<P>;
const part = fc.array(position, { minLength: 2, maxLength: 6 }).filter((ps) => ps.every((p, i) => i === 0 || p[0] !== ps[i - 1]![0] || p[1] !== ps[i - 1]![1]));
const props = fc.record({ lanes: fc.integer({ min: 0, max: 9 }), name: fc.string({ maxLength: 8 }), paved: fc.boolean() });

function encodedLines(features: { key: string; parts: P[][]; props: { lanes: number; name: string; paved: boolean } }[]) {
  const layer = buildLayer({
    periods: [{ from: 2000, to: 2010, features: features.map((f, index) => ({ index, file: 'file 1', type: f.parts.length > 1 ? 'MultiLineString' : 'LineString', coordinates: f.parts.length > 1 ? f.parts : f.parts[0], properties: { key: f.key, ...f.props } })) }],
    key: 'key', snap: 1e-7, groupBy: [],
  });
  const columns = layer.columns.map((c) => ({ name: c.name, type: c.type }));
  const lines = layer.lines.map((l) => ({ key: l.key, refs: l.refs, rows: l.rows.map((r) => ({ from: r.from, to: r.to, cells: layer.columns.map((c) => c.of(r.f)) })) }));
  return decodeShapes(encodeShapes({ arcs: layer.arcs, columns, regions: [], lines }));
}

describe('geo import lines', () => {
  it('every part of every line comes back as its own arc, positions in order and exact, with its columns (300 cases, seed 1362)', () => {
    const features = fc.uniqueArray(fc.record({ key: fc.string({ minLength: 1, maxLength: 6 }), parts: fc.array(part, { minLength: 1, maxLength: 3 }), props }), { minLength: 1, maxLength: 5, selector: (f) => f.key });
    fc.assert(fc.property(features, (fs) => {
      const out = encodedLines(fs);
      expect(out.arcs.length).toBe(fs.reduce((n, f) => n + f.parts.length, 0));
      for (const f of fs) {
        const line = out.lines.find((l) => l.key === f.key)!;
        expect(line.refs.length).toBe(f.parts.length);
        f.parts.forEach((ps, k) => expect(out.arcs[line.refs[k]! - 1]).toEqual(ps));
        const row = line.rows[0]!;
        for (const [name, value] of Object.entries({ key: f.key, ...f.props })) expect(out.columns.find((c) => c.name === name)!.lineCells[row]).toBe(value);
        expect(out.lineRows[row]).toEqual({ from: 2000, to: 2010 });
      }
    }), { seed: 1362, numRuns: 300 });
  });

  it('an end point two lines share comes back as one f64 pair, whatever its digits (300 cases, seed 1362)', () => {
    const anyLon = fc.double({ min: -179, max: 179, noNaN: true }), anyLat = fc.double({ min: -80, max: 80, noNaN: true });
    fc.assert(fc.property(fc.tuple(anyLon, anyLat), position, position, (at, a, b) => {
      fc.pre([a, b].every((p) => p[0] !== at[0] || p[1] !== at[1]));
      const out = encodedLines([{ key: 'a', parts: [[a, at as P]], props: { lanes: 1, name: '', paved: true } }, { key: 'b', parts: [[at as P, b]], props: { lanes: 1, name: '', paved: true } }]);
      const [x, y] = ['a', 'b'].map((k) => out.arcs[out.lines.find((l) => l.key === k)!.refs[0]! - 1]!) as [P[], P[]];
      expect(x[1]).toEqual(y[0]);
      expect(Math.abs(x[1]![0] - at[0]) <= 5e-8 && Math.abs(x[1]![1] - at[1]) <= 5e-8).toBe(true);
    }), { seed: 1362, numRuns: 300 });
  });
});

describe('geo import rings across the date line', () => {
  const across = fc.record({ west: grid(1, 179), east: grid(1, 179), s: grid(-80, 79), h: grid(0.5, 10) }).filter((b) => b.s + b.h <= 80 && b.west + b.east < 180);

  it('a box across ±180° splits into two pieces inside [−180, 180] with the box\'s area on the sphere (300 cases, seed 1362)', () => {
    fc.assert(fc.property(across, fc.boolean(), ({ west, east, s, h }, ccw) => {
      const w = 180 - west, e = -180 + east, n = s + h;
      const box: P[] = [[w, s], [e, s], [e, n], [w, n]];
      const pieces = splitAtAntimeridian([closed(ccw ? box : [...box].reverse())], named, counts()) as P[][][];
      expect(pieces.length).toBe(2);
      for (const p of pieces) for (const [x] of p.flat()) expect(x >= -180 && x <= 180).toBe(true);
      expect(Math.abs(areaOf(pieces) / boxKm2(west + east, s, n) - 1)).toBeLessThan(1e-9);
    }), { seed: 1362, numRuns: 300 });
  });

  it('a hole across ±180° is kept: the pieces hold the box less the hole (300 cases, seed 1362)', () => {
    fc.assert(fc.property(across, fc.double({ min: 0.1, max: 0.9, noNaN: true }), ({ west, east, s, h }, f) => {
      const w = 180 - west, e = -180 + east, n = s + h;
      const hw = 180 - west * f, he = -180 + east * f, hs = s + h * (1 - f) / 2, hn = n - h * (1 - f) / 2;
      const pieces = splitAtAntimeridian([closed([[w, s], [e, s], [e, n], [w, n]]), closed([[hw, hs], [hw, hn], [he, hn], [he, hs]])], named, counts()) as P[][][];
      const want = boxKm2(west + east, s, n) - boxKm2((west + east) * f, hs, hn);
      expect(Math.abs(areaOf(pieces) / want - 1)).toBeLessThan(1e-9);
    }), { seed: 1362, numRuns: 300 });
  });

  it('a hole on one side of ±180° stays in the piece that holds it (300 cases, seed 1362)', () => {
    fc.assert(fc.property(across, fc.boolean(), ({ west, east, s, h }, eastSide) => {
      const w = 180 - west, e = -180 + east, n = s + h;
      const [a, b] = eastSide ? [w + west / 4, w + (3 * west) / 4] : [e - (3 * east) / 4, e - east / 4];
      const hs = s + h / 4, hn = n - h / 4;
      const pieces = splitAtAntimeridian([closed([[w, s], [e, s], [e, n], [w, n]]), closed([[a, hs], [a, hn], [b, hn], [b, hs]])], named, counts()) as P[][][];
      const holder = pieces.find((p) => p[0]!.some(([x]) => (eastSide ? x > 0 : x < 0)))!;
      expect(holder.length).toBe(2);
      expect(Math.abs(areaOf(pieces) / (boxKm2(west + east, s, n) - boxKm2(b - a, hs, hn)) - 1)).toBeLessThan(1e-9);
    }), { seed: 1362, numRuns: 300 });
  });

  it('a ring with no edge past 180° of longitude is left as given (300 cases, seed 1362)', () => {
    fc.assert(fc.property(grid(-170, 160), lat, grid(0.5, 9), (w, s, d) => {
      const ring = closed([[w, s], [w + d, s], [w + d, s + d / 2], [w, s + d / 2]] as P[]);
      expect(splitAtAntimeridian([ring], named, counts())).toEqual([[ring]]);
    }), { seed: 1362, numRuns: 300 });
  });

  it('a ring walking more than 360° of longitude unwrapped is refused, naming it (200 cases, seed 1362)', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 179 }), (past) => {
      const walk: P[] = [];
      for (let lon = 0; lon <= 360 + past; lon += 90) walk.push([((lon + 180) % 360) - 180, 0]);
      walk.push([((360 + past + 180) % 360) - 180, 0], [((360 + past + 180) % 360) - 180, 5], [0, 5]);
      expect(() => splitAtAntimeridian([closed(walk)], named, counts())).toThrow(/ring 0 spans/);
    }), { seed: 1362, numRuns: 200 });
  });
});

it('a split region reads back as two polygons whose rings close on the asset\'s arcs', () => {
  const layer = buildLayer({
    periods: [{ from: 2000, to: 2010, features: [{ index: 0, file: 'file 1', type: 'Polygon', coordinates: [closed([[179, -1], [-179, -1], [-179, 1], [179, 1]])], properties: { key: 'Seam' } }] }],
    key: 'key', snap: 1e-7, groupBy: [],
  });
  const out = decodeShapes(encodeShapes({ arcs: layer.arcs, columns: [], regions: layer.entries.map((e) => ({ key: e.key, polygons: e.refs, rows: [] })) }));
  const rings = out.regions[0]!.polygons.map((p) => ringPoints(out.arcs, p[0]!));
  expect(rings.map((r) => [Math.min(...r.map((q) => q[0])), Math.max(...r.map((q) => q[0]))]).sort((a, b) => a[0]! - b[0]!)).toEqual([[-180, -179], [179, 180]]);
});

describe('geo import regressions', () => {
  const layerOf = (features: { type: string; coordinates: unknown; key: string }[], periods = [[2000, 2010]]) => buildLayer({
    periods: periods.map(([from, to]) => ({ from: from!, to: to!, features: features.map((f, index) => ({ index, file: 'file 1', type: f.type, coordinates: f.coordinates, properties: { key: f.key } })) })),
    key: 'key', snap: 1e-7, groupBy: [],
  });

  it('rings whose only long edges run along ±180° or a pole import as #899 imported them, unsplit', () => {
    const antarctica: P[] = [[-180, -90], [-180, -84], [-90, -75], [0, -70], [90, -72], [180, -84], [180, -90], [-180, -90]];
    const world: P[] = [[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]];
    const cap: P[] = [[-180, 66], [180, 66], [180, 90], [-180, 90], [-180, 66]];
    for (const ring of [antarctica, world, cap]) {
      expect(splitAtAntimeridian([ring], named, counts())).toEqual([[ring]]);
      expect(layerOf([{ type: 'Polygon', coordinates: [ring], key: 'k' }]).entries[0]!.refs.length).toBe(1);
    }
  });

  it('a split ring keeps every given vertex\'s exact f64 (200 cases, seed 1362)', () => {
    const off = fc.double({ min: 0.01, max: 0.99, noNaN: true });
    fc.assert(fc.property(off, off, off, (a, b, c) => {
      const ring: P[] = [[179 + a, -1 - b], [-180 + c, -1], [-180 + c, 1 + a], [179 + a, 1]];
      const given = new Set(ring.map((p) => p.join()));
      const pieces = splitAtAntimeridian([closed(ring)], named, counts());
      const kept = pieces.flat(2).filter((p) => Math.abs(p[0]) !== 180).map((p) => p.join());
      for (const p of kept) expect(given.has(p)).toBe(true);
    }), { seed: 1362, numRuns: 200 });
  });

  it('a line segment from 180° to −180° at one latitude, or along a pole, is refused as zero length, naming the feature', () => {
    for (const coordinates of [[[170, 5], [180, 5], [-180, 5]], [[0, 80], [0, 90], [40, 90]]]) {
      expect(() => layerOf([{ type: 'LineString', coordinates, key: 'Hop' }])).toThrow(/`Hop`.*has no length/);
    }
  });

  it('a line\'s rows run in order of from, whatever order its files are given in', () => {
    const layer = layerOf([{ type: 'LineString', coordinates: [[0, 0], [1, 1]], key: 'R' }], [[2010, 2020], [2000, 2010]]);
    expect(layer.lines[0]!.rows.map((r) => r.from)).toEqual([2000, 2010]);
  });

  it('a self-crossing piece of a split ring is named by the ring it was cut from and its piece', () => {
    const bow: P[] = [[170, -1], [-170, -1], [-170, 1], [170, 1], [175, -3], [170, -1]];
    expect(() => layerOf([{ type: 'Polygon', coordinates: [bow], key: 'Bow' }])).toThrow(/`Bow`.*ring 0, piece \d ring 0 crosses itself/);
  });
});
