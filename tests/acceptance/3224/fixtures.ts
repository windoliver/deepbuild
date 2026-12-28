import type { JsonObject, JsonValue } from './judges.ts';

type V3 = [number, number, number];
type Item = JsonObject;
type Items = Record<string, Item>;

const material = (color: V3, roughness: number): Item => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness } });
const box = (size: V3, pos: V3, paint?: string): Item => ({ kind: 'mark.box@1', params: { size }, at: { pos }, ...(paint ? { material: paint } : {}) });
const two = (n: number): string => String(n).padStart(2, '0');

export const DOOR = 'door';
export const WINDOW = 'window_2';
export const WALL_PAINT = 'wall_paint';
export const LAMP = 'lamp';
export const HANDLE = 'door_handle';
export const RUG = 'rug';
export const DRIVER = 'lamp_follows_door';
export const WALLS = Array.from({ length: 12 }, (_, k) => `wall_${two(k + 1)}`);

export const WINDOW_Y = 1.4;
export const LOWERED_BY = 0.04;
export const WINDOW_Y_LOWERED = 1.36;
export const DOOR_TURN = 75;
export const PAINT = { light: [0.8, 0.78, 0.7] as V3, dark: [0.4, 0.39, 0.35] as V3, roughness: 0.9 };
export const DOOR_PAINT = { since: 'oak', asked: 'red_paint' };
export const TWIN = { defaulted: 'metallic', written: 0, float: { item: 'window_3', short: 4.12, long: Math.fround(4.12) } } as const;

function parts(): Items {
  const long: V3 = [2, 2.6, 0.2];
  const short: V3 = [0.2, 2.6, 3];
  const walls: [V3, V3][] = [
    [long, [-3, 1.3, -3]], [long, [-1, 1.3, -3]], [long, [1, 1.3, -3]], [long, [3, 1.3, -3]],
    [short, [4, 1.3, -1.5]], [short, [4, 1.3, 1.5]],
    [long, [3, 1.3, 3]], [long, [1, 1.3, 3]], [long, [-1, 1.3, 3]], [long, [-3, 1.3, 3]],
    [short, [-4, 1.3, 1.5]], [short, [-4, 1.3, -1.5]],
  ];
  return {
    [WALL_PAINT]: material(PAINT.light, PAINT.roughness),
    oak: material([0.45, 0.3, 0.16], 0.7),
    red_paint: material([0.7, 0.06, 0.05], 0.6),
    glass: material([0.7, 0.85, 0.9], 0.1),
    slate: material([0.3, 0.32, 0.35], 0.8),
    brass: material([0.75, 0.6, 0.25], 0.3),
    floor: box([8, 0.2, 6], [0, -0.1, 0], 'slate'),
    ...Object.fromEntries(WALLS.map((id, k) => [id, box(walls[k]![0], walls[k]![1], WALL_PAINT)])),
    roof: box([8.4, 0.2, 6.4], [0, 2.7, 0], 'slate'),
    [DOOR]: box([0.9, 2, 0.06], [0, 1, 3.15], DOOR_PAINT.since),
    window_1: box([1, 1, 0.04], [-3, 1.4, -3.12], 'glass'),
    [WINDOW]: box([1, 1, 0.04], [1, WINDOW_Y, -3.12], 'glass'),
    [TWIN.float.item]: box([0.04, 1, 1], [TWIN.float.short, 1.4, -1.5], 'glass'),
    window_4: box([0.04, 1, 1], [-4.12, 1.4, 1.5], 'glass'),
    [LAMP]: box([0.3, 0.3, 0.3], [0, 2.3, 0], 'brass'),
    table: box([1.4, 0.75, 0.8], [1.5, 0.375, 0], 'oak'),
    chair_1: box([0.45, 0.9, 0.45], [1.1, 0.45, 0.8], 'oak'),
    chair_2: box([0.45, 0.9, 0.45], [1.9, 0.45, 0.8], 'oak'),
    chair_3: box([0.45, 0.9, 0.45], [1.1, 0.45, -0.8], 'oak'),
    chair_4: box([0.45, 0.9, 0.45], [1.9, 0.45, -0.8], 'oak'),
    shelf: box([1.2, 1.8, 0.35], [-2.5, 0.9, -2.7], 'oak'),
    [RUG]: box([1.6, 0.02, 1], [-1.5, 0.01, 1]),
    bed: box([1.4, 0.5, 2], [-3, 0.25, 0.5]),
    stove: box([0.6, 0.9, 0.6], [3.5, 0.45, 2.4], DOOR_PAINT.asked),
    sink: box([0.8, 0.9, 0.5], [2.6, 0.45, 2.6]),
    bench: box([1.2, 0.45, 0.4], [-2.2, 0.225, 2.6], 'oak'),
    chimney: box([0.5, 1.2, 0.5], [3.5, 3.4, 2.4], 'slate'),
    step: box([1.2, 0.15, 0.4], [0, 0.075, 3.5], 'slate'),
    doormat: box([0.9, 0.02, 0.5], [0, 0.01, 2.6]),
  };
}

function scene(title: string, items: Items, extra: JsonObject = {}): JsonObject {
  const out: Items = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #3224 acceptance fixture.`, size: [480, 360],
    requires: { modules: { scene3d: '^1', motion: '^1' } }, ...extra, items: out,
  };
}

const edited = (doc: JsonObject, edit: (items: Record<string, { [key: string]: JsonValue }>) => void): JsonObject => {
  const out = JSON.parse(JSON.stringify(doc)) as JsonObject;
  edit(out['items'] as Record<string, { [key: string]: JsonValue }>);
  return out;
};
const at = (item: { [key: string]: JsonValue }): { pos: V3; rot?: V3 } => item['at'] as unknown as { pos: V3; rot?: V3 };
const params = (item: { [key: string]: JsonValue }): JsonObject => item['params'] as JsonObject;

export const house = (): JsonObject => scene('A house of 40 items', parts());
export const HOUSE_IDS: readonly string[] = Object.keys(parts());

export const naming = (doc: JsonObject, paint: string): string[] =>
  Object.entries(doc['items'] as Record<string, { [key: string]: JsonValue }>).filter(([, item]) => item['material'] === paint).map(([id]) => id).sort();

export const doorRed = (doc: JsonObject = house()): JsonObject => edited(doc, (items) => { items[DOOR]!['material'] = DOOR_PAINT.asked; });
export const windowLowered = (doc: JsonObject): JsonObject => edited(doc, (items) => { at(items[WINDOW]!).pos[1] = WINDOW_Y_LOWERED; });
export const wallsDarker = (doc: JsonObject = house()): JsonObject =>
  edited(doc, (items) => { params(items[WALL_PAINT]!)['base_color'] = [...PAINT.dark, 1]; });
export const withoutRug = (doc: JsonObject = house()): JsonObject => edited(doc, (items) => { delete items[RUG]; });
export const withHandle = (doc: JsonObject = house()): JsonObject => edited(doc, (items) => {
  items[HANDLE] = { id: HANDLE, name: HANDLE, order: 'a040', ...box([0.12, 0.03, 0.06], [0.35, 0, 0.06], 'brass'), parent: DOOR };
});

export const LAMP_TURN = 'items/lamp/at/rot';
export const houseWithDriver = (): JsonObject => scene('A house whose lamp follows its door', parts(), {
  drivers: { [DRIVER]: { target: `${LAMP_TURN}/1`, expr: 'a * 0.5', vars: { a: 'items/door/at/rot/1' } } },
});
export const doorTurned = (doc: JsonObject = houseWithDriver()): JsonObject =>
  edited(doc, (items) => { at(items[DOOR]!).rot = [0, DOOR_TURN, 0]; });

function reversed(v: JsonValue): JsonValue {
  if (Array.isArray(v)) return v.map(reversed);
  if (typeof v !== 'object' || v === null) return v;
  return Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reversed(x)]));
}
export function twinOf(doc: JsonObject): JsonObject {
  const out = edited(doc, (items) => {
    params(items[WALL_PAINT]!)[TWIN.defaulted] = TWIN.written;
    at(items[TWIN.float.item]!).pos[0] = TWIN.float.long;
  });
  return reversed(out) as JsonObject;
}

export const BIG = { items: 10_000, bound: 'tile_00000', ms: 50 } as const;
const tile = (k: number): string => `tile_${String(k).padStart(5, '0')}`;
export const BIG_IDS: readonly string[] = Array.from({ length: BIG.items }, (_, k) => tile(k));
export function bigDoc(moved = false): JsonObject {
  const items: Items = {};
  for (let k = 0; k < BIG.items; k++) {
    const [x, y] = [(k % 100) * 10, Math.floor(k / 100) * 10];
    items[tile(k)] = {
      id: tile(k), name: tile(k), order: `a${String(k).padStart(5, '0')}`, kind: 'rect@1',
      params: { box: [k === 0 && moved ? x + 1 : x, y, 8, 8], paint: { fill: { role: 'ink' } } },
    };
  }
  return { format: 1, profile: 'board', title: 'A board of 10,000 tiles', description: 'A board of 10,000 tiles: a #3224 acceptance fixture.', size: [1000, 1000], items };
}
