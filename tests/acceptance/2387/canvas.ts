import { expect } from 'vitest';
import { col, doc, item, rasterLine, rasterLines, rgbOff, rowPixel } from '../1653/helpers.ts';
import { columnValues, type Issue, type JsonObject, type JsonValue } from '../467/helpers.ts';
import { signature } from '../195/jobs/fixtures.ts';
import { CELL, P, spriteOf } from './fixtures.ts';

export const SET = 'tiles';
export interface SetSpec { asset: string; index?: string; tiles: (number | string)[] }
export const cellOfRow = (r: number): [number, number] => [1 + 2 * r, 1];
const isObj = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export function tileSetDoc(id: string, s: SetSpec): JsonObject {
  const named = s.tiles.some((t) => typeof t === 'string');
  const tile: JsonObject = named ? { dtype: 'str', len: s.tiles.length, data: s.tiles.map(String) } : col('u16', s.tiles as number[]);
  return doc(id, [16 * (2 * s.tiles.length + 1), 48], [item(SET, 'marks@1', 'a1', {
    mark: 'image', n: s.tiles.length,
    atlas: { asset: s.asset, ...(s.index ? { index: s.index } : {}), cell: CELL, margin: [P, P], separation: [2 * P, 2 * P], padding: P },
    grid: { shape: 'square', cell: CELL },
    columns: { cx: col('i32', s.tiles.map((_, r) => cellOfRow(r)[0])), cy: col('i32', s.tiles.map((_, r) => cellOfRow(r)[1])), tile },
  })]);
}

export function drawnSprites(bin: string, dir: string, store: string, d: JsonObject, rows: number, candidates: string[], what: string): string[] {
  const [drawn] = rasterLines(bin, [rasterLine(dir, d, 0, { store })], what);
  return Array.from({ length: rows }, (_, r) => {
    const [x, y] = rowPixel(...cellOfRow(r));
    const near = candidates.map((n) => ({ n, off: rgbOff(drawn!.image, x, y, signature(spriteOf(n))) })).sort((a, b) => a.off - b.off)[0]!;
    return near.off <= 3 ? near.n : `no fixture sprite at (${x}, ${y})`;
  });
}

export function loweredTiles(answer: JsonObject, what: string): number[] {
  const lowered = answer['lowered'];
  const set = isObj(lowered) && isObj(lowered['items']) ? lowered['items'][SET] : undefined;
  const params = isObj(set) ? set['params'] : undefined;
  expect(isObj(params) && isObj(params['columns']), `${what}: the check's lowered form holds the set ${SET} with its columns`).toBe(true);
  const p = params as JsonObject;
  return columnValues((p['columns'] as JsonObject)['tile'], Number(p['n']), `${what}: the lowered tile column`);
}

export const fieldOf = (e: Issue, k: string): JsonValue | undefined => e.raw[k] ?? (isObj(e.raw['actual']) ? e.raw['actual'][k] : undefined);
export const names = (e: Issue, w: string): boolean => new RegExp(`(^|[^A-Za-z0-9_])${w}([^A-Za-z0-9_]|$)`).test(JSON.stringify(e.raw));
export const namesRow = (e: Issue, row: number): boolean => fieldOf(e, 'row') === row || e.path.endsWith(`/columns/tile/${row}`);
export const said = (errors: Issue[]): string => errors.map((e) => JSON.stringify(e.raw).slice(0, 600)).join('\n  ') || 'none';
