import { expect } from 'vitest';

export type LonLat = [number, number];
export type Cell = number | string | boolean;
export type Ref = [number, boolean];
export interface Region { key: string; polygons: Ref[][][]; rows: number[] }
export interface Line { key: string; arcs: Ref[]; rows: number[] }
export interface Layer {
  arcs: LonLat[][]; regions: Region[]; periods: [number, number][]; columns: Map<string, Cell[]>; types: Map<string, string>;
  lines: Line[]; linePeriods: [number, number][]; lineColumns: Map<string, Cell[]>;
}

const WIDTH: Record<number, number> = { 0: 8, 1: 4, 2: 4, 3: 8, 4: 8, 5: 1 };
const TYPE: Record<number, string> = { 0: 'f64', 1: 'f32', 2: 'i32', 3: 'str', 4: 'i64', 5: 'bool' };
const align = (n: number): number => Math.ceil(n / 8) * 8;
const refOf = (r: number): Ref => [Math.abs(r) - 1, r > 0];

export function decodeLayer(b: Buffer, what: string): Layer {
  expect(b.length >= 64 && b.subarray(0, 8).toString('latin1') === 'GEOSHAP1', `${what} starts with geo.shapes@1's mark`).toBe(true);
  const word = (i: number): number => b.readUInt32LE(8 + 4 * i);
  const [version, A, P, G, Y, Q, F, N, C, T, L, R, M] = Array.from({ length: 13 }, (_, i) => word(i)) as [number, number, number, number, number, number, number, number, number, number, number, number, number];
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
  const kinds: [number, number, number, number][] = [];
  for (let c = 0; c < C; c++) {
    const [nameAt, nameLength, type, valuesAt] = heads.slice(4 * c, 4 * c + 4) as [number, number, number, number];
    expect(Object.keys(WIDTH), `${what}: column ${c}'s type`).toContain(String(type));
    cursor = valuesAt;
    section(N * WIDTH[type]!);
    kinds.push([nameAt, nameLength, type, valuesAt]);
  }
  const text = section(T);
  const words = (from: number, length: number): string => b.subarray(text + from, text + from + length).toString('utf8');
  const cellAt = (type: number, o: number, i: number): Cell => {
    if (type === 0) return b.readDoubleLE(o + 8 * i);
    if (type === 1) return b.readFloatLE(o + 4 * i);
    if (type === 2) return b.readInt32LE(o + 4 * i);
    if (type === 3) return words(b.readUInt32LE(o + 8 * i), b.readUInt32LE(o + 8 * i + 4));
    if (type === 4) return Number(b.readBigInt64LE(o + 8 * i));
    return b[o + i] === 1;
  };
  const columns = new Map<string, Cell[]>();
  const types = new Map<string, string>();
  for (const [nameAt, nameLength, type, o] of kinds) {
    columns.set(words(nameAt, nameLength), Array.from({ length: N }, (_, i) => cellAt(type, o, i)));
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
        return refs.slice(ringRef[q]!, ringRef[q + 1]!).map(refOf);
      });
    }),
  }));
  const periods = Array.from({ length: N }, (_, i): [number, number] => [spans[2 * i]!, spans[2 * i + 1]!]);
  const lines: Line[] = [];
  const lineColumns = new Map<string, Cell[]>();
  let linePeriods: [number, number][] = [];
  if (L > 0) {
    cursor = text + T;
    const lineArc = u32s(L + 1);
    expect(lineArc[0] === 0 && lineArc[L] === R && lineArc.every((v, i) => i === 0 || v >= lineArc[i - 1]!), `${what}: the line arc starts rise from 0 to ${R}: ${lineArc.join(', ')}`).toBe(true);
    const lineRefs = i32s(R);
    const lineKey = u32s(2 * L);
    const lineRow = u32s(L + 1);
    expect(lineRow[0] === 0 && lineRow[L] === M && lineRow.every((v, i) => i === 0 || v >= lineRow[i - 1]!), `${what}: the line row starts rise from 0 to ${M}: ${lineRow.join(', ')}`).toBe(true);
    const lineSpans = f64s(2 * M);
    for (const [nameAt, nameLength, type] of kinds) {
      const o = section(M * WIDTH[type]!);
      lineColumns.set(words(nameAt, nameLength), Array.from({ length: M }, (_, i) => cellAt(type, o, i)));
    }
    for (let l = 0; l < L; l++) {
      const arcsOfLine = lineRefs.slice(lineArc[l]!, lineArc[l + 1]!).map(refOf);
      expect(arcsOfLine.every(([a]) => a >= 0 && a < A), `${what}: line ${l} names only arcs the asset holds`).toBe(true);
      lines.push({ key: words(lineKey[2 * l]!, lineKey[2 * l + 1]!), arcs: arcsOfLine, rows: Array.from({ length: lineRow[l + 1]! - lineRow[l]! }, (_, k) => lineRow[l]! + k) });
    }
    linePeriods = Array.from({ length: M }, (_, i): [number, number] => [lineSpans[2 * i]!, lineSpans[2 * i + 1]!]);
  }
  return { arcs, regions, periods, columns, types, lines, linePeriods, lineColumns };
}

export const run = (layer: Layer, [arc, forward]: Ref): LonLat[] => (forward ? layer.arcs[arc]! : [...layer.arcs[arc]!].reverse());
export interface Contour { key: string; elevation: number; index: boolean; points: LonLat[]; closed: boolean }
export const pointText = (p: LonLat): string => `(${p.map((v) => Number(v.toFixed(9))).join(', ')})`;
export const CLOSE_DEG = 1e-9;
export function contoursOf(shapes: Buffer, what: string): Contour[] {
  const layer = decodeLayer(shapes, what);
  expect(layer.regions.length, `${what}: a contour asset holds no regions`).toBe(0);
  expect(layer.types.get('elevation'), `${what}: the asset has an f64 column elevation; its columns are ${[...layer.types].map(([n, t]) => `${n} ${t}`).join(', ') || 'none'}`).toBe('f64');
  expect(layer.types.get('index'), `${what}: the asset has a bool column index; its columns are ${[...layer.types].map(([n, t]) => `${n} ${t}`).join(', ') || 'none'}`).toBe('bool');
  const keys = new Set(layer.lines.map((l) => l.key));
  expect(keys.size, `${what}: every line has its own key`).toBe(layer.lines.length);
  return layer.lines.map((line): Contour => {
    expect(line.arcs.length, `${what}: the line ${line.key} is one arc`).toBe(1);
    expect(line.rows.length, `${what}: the line ${line.key} has one row`).toBe(1);
    const row = line.rows[0]!;
    const points = run(layer, line.arcs[0]!);
    expect(points.length, `${what}: the line ${line.key} has at least two positions`).toBeGreaterThanOrEqual(2);
    const [a, b] = [points[0]!, points[points.length - 1]!];
    const closed = points.length > 2 && Math.abs(a[0] - b[0]) <= CLOSE_DEG && Math.abs(a[1] - b[1]) <= CLOSE_DEG;
    return { key: line.key, elevation: layer.lineColumns.get('elevation')![row] as number, index: layer.lineColumns.get('index')![row] as boolean, points, closed };
  });
}
