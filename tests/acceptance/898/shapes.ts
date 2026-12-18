import type { LonLat } from './closed-forms.ts';

export interface Region { key: string; polygons: number[][][]; rows: { from: number; to: number; values: string[] }[] }
export interface Shapes { arcs: LonLat[][]; regions: Region[]; columns: string[] }

const padded = (b: Buffer): Buffer => Buffer.concat([b, Buffer.alloc((8 - (b.length % 8)) % 8)]);
const u32s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
const i32s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeInt32LE(x, i * 4)); return b; };
const f64s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 8); v.forEach((x, i) => b.writeDoubleLE(x, i * 8)); return b; };
const runningStarts = (lengths: number[]): number[] => { const out = [0]; for (const n of lengths) out.push(out[out.length - 1]! + n); return out; };

export const forward = (arc: number): number => arc + 1;
export const backward = (arc: number): number => -(arc + 1);

export function shapeBytes(s: Shapes): Buffer {
  const text: Buffer[] = [];
  let textBytes = 0;
  const known = new Map<string, [number, number]>();
  const put = (word: string): [number, number] => {
    const at = known.get(word);
    if (at) return at;
    const bytes = Buffer.from(word, 'utf8');
    const placed: [number, number] = [textBytes, bytes.length];
    text.push(bytes);
    textBytes += bytes.length;
    known.set(word, placed);
    return placed;
  };
  const keyStarts = runningStarts(s.regions.map((r) => Buffer.byteLength(r.key, 'utf8')));
  text.push(...s.regions.map((r) => Buffer.from(r.key, 'utf8')));
  textBytes = keyStarts[s.regions.length]!;
  const rows = s.regions.flatMap((r) => r.rows);
  const names = s.columns.map(put);
  const values = s.columns.map((_, c) => rows.flatMap((row) => put(row.values[c]!)));
  const polygons = s.regions.flatMap((r) => r.polygons);
  const rings = polygons.flat();
  const refs = rings.flat();
  const points = s.arcs.flat();

  const before = [
    u32s(runningStarts(s.arcs.map((a) => a.length))), f64s(points.flat()), u32s(runningStarts(s.regions.map((r) => r.polygons.length))),
    u32s(runningStarts(polygons.map((p) => p.length))), u32s(runningStarts(rings.map((r) => r.length))), i32s(refs),
    u32s(keyStarts), u32s(runningStarts(s.regions.map((r) => r.rows.length))), f64s(rows.flatMap((r) => [r.from, r.to])),
  ].map(padded);
  const header = Buffer.alloc(64);
  header.write('GEOSHAP1', 0, 'latin1');
  [1, s.arcs.length, points.length, s.regions.length, polygons.length, rings.length, refs.length, rows.length, s.columns.length, textBytes].forEach((v, i) => header.writeUInt32LE(v, 8 + 4 * i));
  const columnsAt = 64 + before.reduce((n, b) => n + b.length, 0);
  const valueSections = values.map((v) => padded(u32s(v)));
  const valueStarts = runningStarts(valueSections.map((b) => b.length)).map((n) => columnsAt + 16 * s.columns.length + n);
  const columns = u32s(names.flatMap(([at, length], c) => [at, length, 3, valueStarts[c]!]));
  return Buffer.concat([header, ...before, columns, ...valueSections, ...text]);
}

export const ALWAYS = { from: 1, to: 2 };
const closed = (points: LonLat[]): LonLat[] => [...points, points[0]!];

export const SHARED_ARC = 0;
export function twoSquares({ wobble, realms = ['A', 'B'] }: { wobble: boolean; realms?: [string, string] }): Shapes {
  const steps = 64;
  const shared = Array.from({ length: steps + 1 }, (_, k): LonLat => [1 + (wobble && k > 0 && k < steps ? 0.02 * Math.sin(k * 2.399) : 0), k / steps]);
  return {
    arcs: [shared, [[1, 1], [0, 1], [0, 0], [1, 0]], [[1, 0], [2, 0], [2, 1], [1, 1]]],
    columns: ['realm'],
    regions: [
      { key: 'west', polygons: [[[forward(0), forward(1)]]], rows: [{ ...ALWAYS, values: [realms[0]] }] },
      { key: 'east', polygons: [[[backward(0), forward(2)]]], rows: [{ ...ALWAYS, values: [realms[1]] }] },
    ],
  };
}

export const across = (i: number, j: number): number => j * 3 + i;
export const upright = (i: number, j: number): number => 12 + i * 3 + j;
export const provinceKey = (column: number, row: number): string => `c${column}r${row}`;
export const realmOf = (column: number, row: number, period: number): 'A' | 'B' => (column === 0 || (period === 2 && column === 1 && row === 1) ? 'A' : 'B');
const cells = [0, 1, 2].flatMap((row) => [0, 1, 2].map((column) => [column, row] as [number, number]));
export function provinces(): Shapes {
  const arcs: LonLat[][] = [];
  for (let j = 0; j <= 3; j++) for (let i = 0; i < 3; i++) arcs[across(i, j)] = [[i, j], [i + 1, j]];
  for (let i = 0; i <= 3; i++) for (let j = 0; j < 3; j++) arcs[upright(i, j)] = [[i, j], [i, j + 1]];
  return {
    arcs, columns: ['realm'],
    regions: cells.map(([c, r]) => ({
      key: provinceKey(c, r),
      polygons: [[[forward(across(c, r)), forward(upright(c + 1, r)), backward(across(c, r + 1)), backward(upright(c, r))]]],
      rows: [1, 2].map((period) => ({ from: period, to: period + 1, values: [realmOf(c, r, period)] })),
    })),
  };
}
export const PROVINCES = cells;
export const arcMiddle = (arc: number): LonLat => {
  const [a, b] = provinces().arcs[arc]! as [LonLat, LonLat];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};
export const OUTER_ARCS = [...[0, 1, 2].flatMap((i) => [across(i, 0), across(i, 3)]), ...[0, 1, 2].flatMap((j) => [upright(0, j), upright(3, j)])].sort((a, b) => a - b);

export const enclave = (): Shapes => ({
  arcs: [closed([[0, 0], [3, 0], [3, 3], [0, 3]]), closed([[1, 1], [2, 1], [2, 2], [1, 2]])],
  columns: ['realm'],
  regions: [
    { key: 'outer', polygons: [[[forward(0)], [backward(1)]]], rows: [{ ...ALWAYS, values: ['A'] }] },
    { key: 'enclave', polygons: [[[forward(1)]]], rows: [{ ...ALWAYS, values: ['B'] }] },
  ],
});

export const onePolygon = (key: string, corners: LonLat[]): Shapes => ({
  arcs: [closed(corners)], columns: ['realm'], regions: [{ key, polygons: [[[forward(0)]]], rows: [{ ...ALWAYS, values: ['A'] }] }],
});

const spaced = (a: LonLat, b: LonLat, steps: number): LonLat[] => Array.from({ length: steps + 1 }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
export function mesh(o: { columns: number; rows: number; west: number; south: number; cell: number; steps: number; bend?: (arc: number, k: number) => number }): Shapes {
  const { columns, rows, west, south, cell, steps } = o;
  const arcs: LonLat[][] = [];
  const add = (a: LonLat, b: LonLat): number => {
    const id = arcs.length;
    const lengthwise = a[1] === b[1];
    arcs.push(spaced(a, b, steps).map(([x, y], k): LonLat => {
      const by = o.bend && k > 0 && k < steps ? o.bend(id, k) * cell : 0;
      return lengthwise ? [x, y + by] : [x + by, y];
    }));
    return id;
  };
  const at = (i: number, j: number): LonLat => [west + i * cell, south + j * cell];
  const flat = Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: columns }, (_, i) => add(at(i, j), at(i + 1, j))));
  const tall = Array.from({ length: columns + 1 }, (_, i) => Array.from({ length: rows }, (_, j) => add(at(i, j), at(i, j + 1))));
  const regions: Region[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    regions.push({
      key: `c${i}r${j}`, polygons: [[[forward(flat[j]![i]!), forward(tall[i + 1]![j]!), backward(flat[j + 1]![i]!), backward(tall[i]![j]!)]]],
      rows: [{ ...ALWAYS, values: [(i + j) % 2 === 0 ? 'A' : 'B'] }],
    });
  }
  return { arcs, columns: ['realm'], regions };
}
export const verticesOf = (s: Shapes): number => s.arcs.reduce((n, a) => n + a.length, 0);
