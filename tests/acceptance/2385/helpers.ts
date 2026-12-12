import { expect } from 'vitest';
import { encodeRgbaPng, item, numbersIn, str } from '../467/helpers.ts';
import { check, describeErrors, fieldsOf, holdsArray, namesItem, putAssets, shown, tilesOf, type Issue, type JsonObject, type JsonValue } from '../536/helpers.ts';

export {
  check, describeErrors, failsNaming, fieldsOf, holdsArray, namesItem, namesWord, none, putAssets, shown, tilesOf, useDir, useRender,
  type Issue, type JsonObject, type JsonValue,
} from '../536/helpers.ts';
export { numbersIn } from '../467/helpers.ts';

export const AC = {
  1: 'AC1 #2385.e886dcf6',
  2: 'AC2 #2385.e0c7adad',
  3: 'AC3 #2385.496842dd',
  4: 'AC4 #2385.e4cda72a',
  5: 'AC5 #2385.19556b95',
  6: 'AC6 #2385.c207c065',
  7: 'AC7 #2385.7c39e356',
  8: 'AC8 #2385.d81cc81d',
} as const;
export const TIMEOUT = 1_800_000;

export type Rules = 'sides' | 'corners' | 'corners_and_sides';
export type Cell = [number, number, string];
export interface Tile { tile: number; terrain: string; labels?: string[] }
export type Planted =
  | 'terrain_labels_counterclockwise'
  | 'terrain_square_no_precedence'
  | 'terrain_square_any_tile'
  | 'terrain_square_every_corner'
  | 'terrain_square_keeps_unreachable_tile';

export const PLACES: Record<Rules, [number, number][]> = {
  sides: [[0, -1], [1, 0], [0, 1], [-1, 0]],
  corners: [[1, -1], [1, 1], [-1, 1], [-1, -1]],
  corners_and_sides: [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]],
};
export const COUNTERCLOCKWISE_FROM_RIGHT: Record<Rules, number[]> = {
  sides: [1, 0, 3, 2],
  corners: [0, 3, 2, 1],
  corners_and_sides: [2, 1, 0, 7, 6, 5, 4, 3],
};

export const keyOf = (cx: number, cy: number): string => `${cx},${cy}`;
export const mapOf = (cells: Cell[]): Map<string, string> => new Map(cells.map(([x, y, t]) => [keyOf(x, y), t]));

export function comesBefore(precedence: string[], neighbour: string | undefined, own: string): boolean {
  if (neighbour === undefined) return false;
  const [n, o] = [precedence.indexOf(neighbour), precedence.indexOf(own)];
  return n >= 0 && o >= 0 && n < o;
}

export function wanted(cells: Map<string, string>, cx: number, cy: number, rules: Rules, precedence: string[]): string[] {
  const own = cells.get(keyOf(cx, cy))!;
  const labels = PLACES[rules].map(([dx, dy]) => {
    const n = cells.get(keyOf(cx + dx, cy + dy));
    return comesBefore(precedence, n, own) ? n! : own;
  });
  if (rules !== 'corners_and_sides') return labels;
  return labels.map((l, i) => (i % 2 === 1 && (labels[i - 1] !== own || labels[(i + 1) % 8] !== own) ? own : l));
}

export const readCounterclockwise = (labels: string[], rules: Rules): string[] => COUNTERCLOCKWISE_FROM_RIGHT[rules].map((i) => labels[i]!);

export function tileList(sets: { terrain: string; labels: string[] }[], variants = 1, from = 0): Tile[] {
  const seen = new Map<string, { terrain: string; labels: string[] }>();
  for (const s of sets) seen.set(`${s.terrain}:${s.labels.join(',')}`, s);
  const out: Tile[] = [];
  for (const s of seen.values()) {
    const plain = s.labels.every((l) => l === s.terrain);
    for (let v = 0; v < (plain ? variants : 1); v++) out.push({ tile: from + out.length, terrain: s.terrain, labels: [...s.labels] });
  }
  return out;
}

export const sameLabels = (t: Tile, terrain: string, labels: string[]): boolean => t.terrain === terrain && (t.labels ?? []).join() === labels.join();
export const tileWith = (tiles: Tile[], terrain: string, labels: string[]): Tile => {
  const found = tiles.filter((t) => sameLabels(t, terrain, labels));
  expect(found.length, `the fixture lists one ${terrain} tile with labels [${labels.join(', ')}]`).toBe(1);
  return found[0]!;
};

export const CELL_PX = 16;
const PER_ROW = 16;
export function atlasPng(count: number): Buffer {
  const rows = Math.max(1, Math.ceil(count / PER_ROW));
  return encodeRgbaPng(CELL_PX * PER_ROW, CELL_PX * rows, (x, y) => {
    const k = Math.floor(y / CELL_PX) * PER_ROW + Math.floor(x / CELL_PX);
    return [(37 * k + 40) % 256, (91 * k + 60) % 256, (53 * k + 120) % 256, 255];
  });
}
export function atlasStore(dir: string, count: number): { store: string; asset: string } {
  const [asset] = putAssets(dir, [atlasPng(count)]);
  return { store: dir, asset: asset! };
}

export function doc(id: string, size: [number, number], items: JsonObject[]): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#2385 ${id}`, description: `The #2385 acceptance document ${id}.`, size,
    budget: { class: 'figure' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [str(i['id'], 'item id'), i])),
  };
}

export interface Recipe { cells: Cell[]; tiles: Tile[]; rules: Rules | 'edges_6'; precedence?: string[] }
export function squareDoc(id: string, asset: string, r: Recipe, atlas: JsonObject = {}): JsonObject {
  const xs = r.cells.map(([x]) => x);
  const ys = r.cells.map(([, y]) => y);
  const size: [number, number] = [(Math.max(...xs) - Math.min(...xs) + 3) * CELL_PX, (Math.max(...ys) - Math.min(...ys) + 3) * CELL_PX];
  const at = [(1 - Math.min(...xs)) * CELL_PX, (1 - Math.min(...ys)) * CELL_PX, 0];
  return doc(id, size, [item('floor', 'tiles.terrain@1', 'a1', {
    atlas: { asset, cell: [CELL_PX, CELL_PX], padding: 1, ...atlas },
    grid: { shape: 'square', cell: [CELL_PX, CELL_PX] },
    tiles: r.tiles.map((t) => ({ tile: t.tile, terrain: t.terrain, ...(t.labels ? { labels: t.labels } : {}) })),
    cells: r.cells,
    rules: r.rules,
    ...(r.precedence ? { precedence: r.precedence } : {}),
    seed: 2385,
  }, { at: { pos: at } })]);
}

export function passing(bin: string, d: JsonObject, store: string, what: string, planted?: Planted): Map<string, number> {
  const { answer, errors } = check(bin, d, { store, ...(planted ? { planted } : {}) });
  expect(answer['ok'], `${what} passes the check: ${describeErrors(errors)} ${answer['code'] ? shown(answer) : ''}`).toBe(true);
  return tilesOf(answer);
}
export function refused(bin: string, d: JsonObject, store: string, what: string, planted?: Planted): Issue[] {
  const { answer, errors } = check(bin, d, { store, ...(planted ? { planted } : {}) });
  expect(answer['ok'], `${what} is refused at check: ${shown(answer['expansions'])}`).toBe(false);
  expect(errors.length, `${what}: the refusal is an error issue: ${shown(answer)}`).toBeGreaterThan(0);
  return errors;
}
export const listed = (errors: Issue[]): string => errors.map((e) => shown(e.raw)).join('\n  ');

export function holdsEntry(v: JsonValue | undefined, key: string, value: JsonValue): boolean {
  if (Array.isArray(v)) return v.some((x) => holdsEntry(x, key, value));
  if (typeof v === 'object' && v !== null) return (key in v && JSON.stringify(v[key]) === JSON.stringify(value)) || Object.values(v).some((x) => holdsEntry(x, key, value));
  return false;
}
export const namesCell = (e: Issue, cells: Cell[], cx: number, cy: number): boolean =>
  holdsArray(fieldsOf(e), [cx, cy]) || e.path === `items/floor/params/cells/${cells.findIndex(([x, y]) => x === cx && y === cy)}`;
export const namesLabels = (e: Issue, labels: string[]): boolean => holdsArray(fieldsOf(e), labels);
export const namesTerrain = (e: Issue, terrain: string): boolean => holdsEntry(fieldsOf(e), 'terrain', terrain);
export const namesTile = (e: Issue, position: number, tile: number): boolean =>
  e.path === `items/floor/params/tiles/${position}` || e.path.startsWith(`items/floor/params/tiles/${position}/`) || holdsEntry(fieldsOf(e), 'tile', tile);
export const namesCount = (e: Issue, count: number): boolean => numbersIn(fieldsOf(e)).includes(count);
export const ofRecipe = (errors: Issue[]): Issue[] => errors.filter((e) => namesItem(e, 'floor'));

export function labelProblems(got: Map<string, number>, cells: Cell[], tiles: Tile[], want: (cx: number, cy: number) => string[]): string[] {
  return cells.flatMap(([cx, cy, own]) => {
    const index = got.get(keyOf(cx, cy));
    if (index === undefined) return [`cell (${cx}, ${cy}): no tile`];
    const t = tiles.find((x) => x.tile === index);
    if (!t) return [`cell (${cx}, ${cy}): tile ${index} is not one the recipe lists`];
    const labels = want(cx, cy);
    if (t.terrain !== own) return [`cell (${cx}, ${cy}): tile ${index} is ${t.terrain}, the cell ${own}`];
    return sameLabels(t, own, labels) ? [] : [`cell (${cx}, ${cy}): tile ${index}'s labels [${(t.labels ?? []).join(', ')}], wanted [${labels.join(', ')}]`];
  });
}

export function strip(left: string, right: string, rows = 64): Cell[] {
  return Array.from({ length: rows }, (_, k) => [[0, 2 * k, left], [1, 2 * k, right]] as Cell[]).flat();
}
