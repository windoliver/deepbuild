import { expect } from 'vitest';

export type LonLat = [number, number];
export type Cell = number | string | boolean;
export interface Region { key: string; polygons: [number, boolean][][][]; rows: number[] }
export interface Layer { arcs: LonLat[][]; regions: Region[]; periods: [number, number][]; columns: Map<string, Cell[]>; types: Map<string, string> }

const WIDTH: Record<number, number> = { 0: 8, 1: 4, 2: 4, 3: 8, 4: 8, 5: 1 };
const TYPE: Record<number, string> = { 0: 'f64', 1: 'f32', 2: 'i32', 3: 'str', 4: 'i64', 5: 'bool' };
const align = (n: number): number => Math.ceil(n / 8) * 8;

export function decodeLayer(b: Buffer, what: string): Layer {
  expect(b.subarray(0, 8).toString('latin1'), `${what} starts with geo.shapes@1's mark`).toBe('GEOSHAP1');
  const [version, A, P, G, Y, Q, F, N, C, T] = Array.from({ length: 10 }, (_, i) => b.readUInt32LE(8 + 4 * i)) as [number, number, number, number, number, number, number, number, number, number];
  expect(version, `${what}: geo.shapes@1 version`).toBe(1);
  let cursor = 64;
  const section = (bytes: number): number => {
    const from = align(cursor);
    cursor = from + bytes;
    expect(cursor <= b.length, `${what}: a section ends inside the file's ${b.length} bytes`).toBe(true);
    return from;
  };
  const u32s = (n: number): number[] => { const o = section(4 * n); return Array.from({ length: n }, (_, i) => b.readUInt32LE(o + 4 * i)); };
  const i32s = (n: number): number[] => { const o = section(4 * n); return Array.from({ length: n }, (_, i) => b.readInt32LE(o + 4 * i)); };
  const f64s = (n: number): number[] => { const o = section(8 * n); return Array.from({ length: n }, (_, i) => b.readDoubleLE(o + 8 * i)); };
  const arcStart = u32s(A + 1);
  const flat = f64s(2 * P);
  const regionPolygon = u32s(G + 1);
  const polygonRing = u32s(Y + 1);
  const ringRef = u32s(Q + 1);
  const refs = i32s(F);
  const regionKey = u32s(G + 1);
  const regionRow = u32s(G + 1);
  const spans = f64s(2 * N);
  const heads = u32s(4 * C);
  const raw: [number, number, number, number][] = [];
  for (let c = 0; c < C; c++) {
    const [nameAt, nameLength, type, valuesAt] = heads.slice(4 * c, 4 * c + 4) as [number, number, number, number];
    expect(Object.keys(WIDTH), `${what}: column ${c}'s type`).toContain(String(type));
    cursor = valuesAt;
    section(N * WIDTH[type]!);
    raw.push([nameAt, nameLength, type, valuesAt]);
  }
  const text = section(T);
  const words = (from: number, length: number): string => b.subarray(text + from, text + from + length).toString('utf8');
  const columns = new Map<string, Cell[]>();
  const types = new Map<string, string>();
  for (const [nameAt, nameLength, type, o] of raw) {
    const cells = Array.from({ length: N }, (_, i): Cell => {
      if (type === 0) return b.readDoubleLE(o + 8 * i);
      if (type === 1) return b.readFloatLE(o + 4 * i);
      if (type === 2) return b.readInt32LE(o + 4 * i);
      if (type === 3) return words(b.readUInt32LE(o + 8 * i), b.readUInt32LE(o + 8 * i + 4));
      if (type === 4) return Number(b.readBigInt64LE(o + 8 * i));
      return b[o + i] === 1;
    });
    columns.set(words(nameAt, nameLength), cells);
    types.set(words(nameAt, nameLength), TYPE[type]!);
  }
  const points = Array.from({ length: P }, (_, i): LonLat => [flat[2 * i]!, flat[2 * i + 1]!]);
  const arcs = Array.from({ length: A }, (_, a) => points.slice(arcStart[a]!, arcStart[a + 1]!));
  const regions = Array.from({ length: G }, (_, g): Region => ({
    key: words(regionKey[g]!, regionKey[g + 1]! - regionKey[g]!),
    rows: Array.from({ length: regionRow[g + 1]! - regionRow[g]! }, (_, k) => regionRow[g]! + k),
    polygons: Array.from({ length: regionPolygon[g + 1]! - regionPolygon[g]! }, (_, k) => {
      const y = regionPolygon[g]! + k;
      return Array.from({ length: polygonRing[y + 1]! - polygonRing[y]! }, (_, m) => {
        const q = polygonRing[y]! + m;
        return refs.slice(ringRef[q]!, ringRef[q + 1]!).map((r): [number, boolean] => [Math.abs(r) - 1, r > 0]);
      });
    }),
  }));
  const periods = Array.from({ length: N }, (_, i): [number, number] => [spans[2 * i]!, spans[2 * i + 1]!]);
  return { arcs, regions, periods, columns, types };
}

export function ringPoints(layer: Layer, ring: [number, boolean][]): LonLat[] {
  const out: LonLat[] = [];
  for (const [arc, forward] of ring) {
    const run = forward ? layer.arcs[arc]! : [...layer.arcs[arc]!].reverse();
    out.push(...(out.length ? run.slice(1) : run));
  }
  return out.slice(0, -1);
}
export const regionRings = (layer: Layer, region: Region): LonLat[][] => region.polygons.flat().map((ring) => ringPoints(layer, ring));
export const arcsOf = (region: Region): number[] => [...new Set(region.polygons.flat(2).map(([arc]) => arc))];

export function rowIn(layer: Layer, region: Region, from: number): number | undefined {
  return region.rows.find((r) => layer.periods[r]![0] === from);
}
export const regionsIn = (layer: Layer, from: number): Region[] => layer.regions.filter((r) => rowIn(layer, r, from) !== undefined);
export function regionAt(layer: Layer, key: string, from: number, what: string): Region {
  const found = regionsIn(layer, from).filter((r) => r.key === key);
  expect(found.length, `${what}: one region ${key} has a row for the period from ${from}; the layer's regions are ${layer.regions.map((r) => `${r.key} (${r.rows.map((i) => layer.periods[i]![0]).join(', ')})`).join('; ')}`).toBe(1);
  return found[0]!;
}
export function cell(layer: Layer, column: string, row: number, what: string): Cell {
  const cells = layer.columns.get(column);
  expect(cells, `${what}: the layer has a column ${column}; it has ${[...layer.columns.keys()].join(', ')}`).toBeDefined();
  return cells![row]!;
}
export const anchorOf = (layer: Layer, row: number, what: string, group?: string): LonLat => {
  const [lon, lat] = group === undefined ? ['anchor_lon', 'anchor_lat'] : [`anchor_lon:${group}`, `anchor_lat:${group}`];
  return [Number(cell(layer, lon, row, what)), Number(cell(layer, lat, row, what))];
};

export function inside(rings: LonLat[][], [x, y]: LonLat): boolean {
  let odd = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
    }
  }
  return odd;
}

const near = (a: LonLat, b: LonLat, tolerance: number): boolean => Math.abs(a[0] - b[0]) <= tolerance && Math.abs(a[1] - b[1]) <= tolerance;
export function sameRing(got: LonLat[], want: LonLat[], tolerance = 1e-9): boolean {
  if (got.length !== want.length) return false;
  const n = want.length;
  for (const step of [1, -1]) {
    for (let start = 0; start < n; start++) {
      if (want.every((p, k) => near(got[(start + step * k + n * 2) % n]!, p, tolerance))) return true;
    }
  }
  return false;
}
export function sameChain(got: LonLat[], want: LonLat[], tolerance = 1e-9): boolean {
  if (got.length !== want.length) return false;
  return want.every((p, k) => near(got[k]!, p, tolerance)) || want.every((p, k) => near(got[got.length - 1 - k]!, p, tolerance));
}
export const pointText = (p: LonLat): string => `(${p.map((v) => Number(v.toFixed(7))).join(', ')})`;
