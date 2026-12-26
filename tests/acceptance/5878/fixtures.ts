import { createHash } from 'node:crypto';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export interface Program { name: string; bytes: Buffer; sha: string }

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const FLICKS = 705_600_000;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const SEED = 5878;

export const SEAT = { empty: 0, seated: 1, absent: 2 } as const;
export const GIVEN_UP = SEAT.empty;
export const GRACE_STEPS = 10 * RATE;

export const ACTIONS = ['join', 'go'] as const;
export const JOIN = 0;
export const GO = 1;
const PLAYED_GO = 0;
export const STARTS = [-20, 20] as const;
export const PLATE = 5;
const SEATS = 4;
const BOT_EVERY = 30;

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = n | 0;
  for (;;) { const b = v & 0x7f; v >>= 7; if ((v === 0 && !(b & 0x40)) || (v === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const f64bytes = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [...b]; };
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const I = {
  get: (l: number): number[] => [0x20, ...uleb(l)],
  set: (l: number): number[] => [0x21, ...uleb(l)],
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  f64: (x: number): number[] => [0x44, ...f64bytes(x)],
  load: (offset: number): number[] => [0x28, 0x02, ...uleb(offset)],
  load8: (offset: number): number[] => [0x2d, 0x00, ...uleb(offset)],
  store: (offset: number): number[] => [0x36, 0x02, ...uleb(offset)],
  f64load: (offset: number): number[] => [0x2b, 0x03, ...uleb(offset)],
  f64store: (offset: number): number[] => [0x39, 0x03, ...uleb(offset)],
  if: [0x04, 0x40], end: [0x0b],
  eq: [0x46], ltU: [0x49], gtU: [0x4b], remU: [0x70], add: [0x6a], sub: [0x6b], mul: [0x6c], and: [0x71], shl: [0x74],
  fge: [0x66], fadd: [0xa0], fmin: [0xa4],
};
const code = (...parts: (readonly number[])[]): number[] => parts.flatMap((p) => [...p]);

type Type = 'i32' | 'f64' | 'bool' | 'vec3';
const WIDTH: Record<Type, number> = { i32: 4, f64: 8, bool: 4, vec3: 24 };
const WRITES = {
  at: ['f64', 2], bots: ['i32', SEATS], counts: ['i32', SEATS], legal: ['i32', 3], nlegal: ['i32', 1], open: ['i32', 1], order: ['i32', 1],
  rowgen: ['i32', 4], rowlive: ['bool', 4], rowpos: ['vec3', 4], rowseen: ['i32', 4], seats: ['i32', SEATS], was: ['i32', SEATS],
} as const satisfies Record<string, readonly [Type, number]>;
type Write = keyof typeof WRITES;
const WRITES_AT = 16_384;
const OFFSET = (() => {
  let at = WRITES_AT;
  return Object.fromEntries(Object.entries(WRITES).map(([k, [type, count]]) => {
    const here = at;
    at = Math.ceil((here + WIDTH[type] * count) / 8) * 8;
    return [k, here];
  })) as Record<Write, number>;
})();
export const LEVEL_WRITES: JsonObject = Object.fromEntries(Object.entries(WRITES).map(([k, [type, count]]) => [k, { type, count }]));

const ENTRIES = 16;
const ROW = 24;
const SEATS_AT = 8 + ENTRIES * ROW;
export const ROWS = [
  { x: STARTS[0], seen: 3 }, { x: STARTS[0] + 4, seen: 2 },
  { x: STARTS[1], seen: 3 }, { x: STARTS[1] + 4, seen: 2 },
] as const;
export const ROW_PLACE = { y: 2.4, z: -1.5 } as const;

export function levelProgram(): Program {
  const PLAYER = 1;
  const at = (w: Write, i: number, width = 4): number => OFFSET[w] + i * width;
  const bump = (address: number): number[] => code(I.i32(address), I.i32(address), I.load(0), I.i32(1), I.add, I.store(0));
  const advance = (seat: number): number[] => (seat < STARTS.length
    ? code(I.i32(at('at', seat, 8)), I.i32(at('at', seat, 8)), I.f64load(0), I.f64(1), I.fadd, I.f64(STARTS[seat]! + PLATE), I.fmin, I.f64store(0))
    : []);
  const entry = (row: number): number[] => {
    const base = 8 + row * ROW;
    return code(
      I.i32(0), I.load(0), I.i32(row), I.gtU, I.i32(base), I.load(8), I.i32(0), I.eq, I.and, I.if,
      I.i32(base), I.load(0), I.set(PLAYER),
      I.i32(base), I.load(12), I.i32(GO), I.eq, I.if,
      I.i32(OFFSET.order), I.i32(OFFSET.order), I.load(0), I.i32(31), I.mul, I.get(PLAYER), I.i32(8), I.mul, I.add, I.i32(GO), I.add, I.store(0),
      ...Array.from({ length: SEATS }, (_, seat) => code(I.get(PLAYER), I.i32(seat + 1), I.eq, I.if, bump(at('counts', seat)), advance(seat), I.end)),
      I.end,
      I.end,
    );
  };
  const seat = (s: number): number[] => code(
    I.i32(SEATS_AT + s), I.load8(0), I.i32(SEAT.seated), I.eq, I.if, I.i32(at('was', s)), I.i32(1), I.store(0), I.end,
    I.i32(SEATS_AT + s), I.load8(0), I.i32(GIVEN_UP), I.eq, I.i32(at('was', s)), I.load(0), I.and, I.if,
    I.i32(at('bots', s)), I.load(0), I.i32(BOT_EVERY), I.remU, I.i32(0), I.eq, I.if, advance(s), I.end,
    bump(at('bots', s)),
    I.end,
    I.i32(at('seats', s)), I.i32(SEATS_AT + s), I.load8(0), I.store(0),
  );
  const step = code(
    ...Array.from({ length: ENTRIES }, (_, k) => entry(k)),
    ...Array.from({ length: SEATS }, (_, s) => seat(s)),
    I.i32(OFFSET.open),
    ...STARTS.map((start, s) => code(I.i32(at('at', s, 8)), I.f64load(0), I.f64(start + PLATE), I.fge)), I.and, I.store(0),
  );
  const init = code(
    ...STARTS.map((x, s) => code(I.i32(at('at', s, 8)), I.f64(x), I.f64store(0))),
    I.i32(at('legal', 0)), I.i32(PLAYED_GO), I.store(0), I.i32(OFFSET.nlegal), I.i32(1), I.store(0),
    ...ROWS.map((r, i) => code(
      I.i32(at('rowlive', i)), I.i32(1), I.store(0), I.i32(at('rowgen', i)), I.i32(1), I.store(0), I.i32(at('rowseen', i)), I.i32(r.seen), I.store(0),
      ...[r.x, ROW_PLACE.y, ROW_PLACE.z].map((v, c) => code(I.i32(at('rowpos', i * 3 + c, 8)), I.f64(v), I.f64store(0))),
    )),
  );
  const body = (b: number[]): number[] => { const f = [0x01, 0x01, 0x7f, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...I.i32(0), 0x0b], [0x7f, 0x00, ...I.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body(init), body(step)])),
  ]);
  return { name: 'level', bytes, sha: sha256(bytes) };
}

export const DOC = (n: number): string => `01JB5878${String(n).padStart(18, '0')}`;
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #5878 acceptance tests.' };
export type Views = 'split' | 'shared';
export interface Couch { max?: number; views?: Views }
export const local = (o: Couch = {}): JsonObject => ({ players: { min: 1, max: o.max ?? 2 }, join: 'join', views: o.views ?? 'split' });

const moves: JsonObject = {
  kind: 'actions', class: 'document', label: 'Moves', role: 'application',
  actions: { join: { keys: ['Enter'], pad: ['start'] }, go: { keys: ['KeyD'], pad: ['south'] } }, contexts: { play: [...ACTIONS] },
};
const ordered = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
const logic = (program: Program, reads: string[]): JsonObject =>
  ({ kind: 'logic@1', params: { program: program.sha, step_rate: RATE, reads, writes: LEVEL_WRITES, checkpoint: { every: 60 } } });
const assets = (program: Program): JsonObject => ({ level_program: { sha256: program.sha, license: LICENSE } });

export interface Fixture { doc: JsonObject; program: Program }
export interface Shape { base?: boolean; reads?: string[] }
const seatsRead = (o: Shape): string[] => ['moves', ...(o.base ? [] : ['local.seats']), ...(o.reads ?? [])];

export const FLAT_SIZE: [number, number] = [480, 240];
export const WAVE_AT: [number, number] = [400, 60];
export function flatPiece(id: string, o: Couch & Shape = {}): Fixture {
  const program = levelProgram();
  return {
    program,
    doc: {
      format: 1, id, profile: 'figure', title: 'Two at one table', description: 'A flat piece the #5878 acceptance tests play from two devices.', size: FLAT_SIZE, seed: SEED, camera: 'cam',
      transport: { span: '60s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
      ...(o.base ? {} : { local: local(o) }),
      items: ordered({
        cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [FLAT_SIZE[0] / 2, FLAT_SIZE[1] / 2, 0], view_width: FLAT_SIZE[0] } },
        table: { kind: 'rect@1', role: 'part', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } },
        bell: { kind: 'rect@1', role: 'part', params: { box: [WAVE_AT[0] - 30, WAVE_AT[1] - 20, 60, 40], paint: { fill: { role: 'accent' } } } },
        level: logic(program, seatsRead(o)),
      }),
      assets: assets(program),
      controls: { moves, wave: { kind: 'point', class: 'document', label: 'Wave', role: 'application', on: 'bell' } },
    },
  };
}

export const SCENE_SIZE: [number, number] = [640, 360];
export const COLORS = { one: [0.9, 0.35, 0.1], two: [0.1, 0.7, 0.9], lantern: [0.9, 0.85, 0.2], ground: [0.2, 0.22, 0.25], dusk: [0.12, 0.12, 0.16], door: [0.45, 0.4, 0.38] } as const;
const unlit = (color: readonly number[]): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], unlit: true } });
export const CAMERA = { height: 1.2, distance: 9, fov: 40 } as const;
const box = (size: number[], pos: number[], material: string, more: JsonObject = {}): JsonObject => ({ kind: 'mark.box@1', params: { size }, material, at: { pos }, ...more });
const SPLIT_VIEWS = ['view_1', 'view_2'] as const;

export interface SceneShape extends Couch, Shape { overlays?: boolean }
export function scenePiece(id: string, o: SceneShape = {}): Fixture {
  const program = levelProgram();
  const split = o.overlays ?? (o.views ?? 'split') === 'split';
  const follows = 'one * max(0, 1 - abs(me - 1)) + two * max(0, 1 - abs(me - 2))';
  const vars: JsonObject = { one: 'level.at[0]', two: 'level.at[1]', me: 'match.me' };
  const column = (array: string, as: string): JsonObject => ({ array: `level.${array}`, as });
  const view = (k: number): JsonObject =>
    ({ kind: 'overlay.view@1', params: { camera: 'follow', include: ['stage'], size: [0.5, 1], anchor: k === 0 ? 'w' : 'e', ...(o.base ? {} : { player: k + 1 }) } });
  const stage = ['ground', 'backdrop', 'door_1', 'door_2', 'runner_1', 'runner_2', 'plate_1', 'plate_2', 'lantern', 'lanterns'];
  return {
    program,
    doc: {
      format: 1, id, profile: 'scene', title: 'Two plates, one door', description: 'The co-op level the #5878 acceptance tests play: the door opens when both runners stand on their plates.',
      size: SCENE_SIZE, seed: SEED, camera: 'cam', safe: 0, transport: { span: '60s', frame_rate: [60, 1] },
      requires: { modules: { scene3d: '^1', input: '^1', logic: '^1', net: '^1' } },
      ...(o.base ? {} : { local: local(o) }),
      controls: { moves }, assets: assets(program), collections: { stage: { members: stage } },
      items: ordered({
        cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 14, 52], target: [0, 1, 0], fov: 50 } },
        follow: { kind: 'camera@1', params: { projection: 'perspective', position: [0, CAMERA.height, CAMERA.distance], target: [0, CAMERA.height, 0], fov: CAMERA.fov } },
        paint_1: unlit(COLORS.one), paint_2: unlit(COLORS.two), glow: unlit(COLORS.lantern), earth: unlit(COLORS.ground), dusk: unlit(COLORS.dusk), timber: unlit(COLORS.door),
        ground: box([80, 0.2, 12], [0, -0.1, 0], 'earth'),
        backdrop: box([120, 60, 0.2], [0, 10, -8], 'dusk'),
        door_1: box([0.4, 3, 3], [STARTS[0] + PLATE + 2, 1.5, 0], 'timber'),
        door_2: box([0.4, 3, 3], [STARTS[1] + PLATE + 2, 1.5, 0], 'timber'),
        runner_1: box([1, 1.2, 1], [STARTS[0], CAMERA.height, 0], 'paint_1'),
        runner_2: box([1, 1.2, 1], [STARTS[1], CAMERA.height, 0], 'paint_2'),
        plate_1: box([1.6, 0.1, 1.6], [STARTS[0] + PLATE, 0.05, 0], 'paint_1'),
        plate_2: box([1.6, 0.1, 1.6], [STARTS[1] + PLATE, 0.05, 0], 'paint_2'),
        lantern: { kind: 'mark.box@1', params: { size: [0.8, 0.8, 0.8] }, material: 'glow', visible: false },
        lanterns: { kind: 'instance@1', params: { of: ['lantern'], live: column('rowlive', 'bool'), gen: column('rowgen', 'u32'), pos: column('rowpos', 'f32'), seen: column('rowseen', 'i32') } },
        level: logic(program, seatsRead(o)),
        ...(split ? Object.fromEntries(SPLIT_VIEWS.map((v, k) => [v, view(k)])) : {}),
      }),
      drivers: {
        follow_position: { target: 'items/follow/params/position/0', expr: follows, vars },
        follow_target: { target: 'items/follow/params/target/0', expr: follows, vars },
        runner_1_at: { target: 'items/runner_1/at/pos/0', expr: 'x', vars: { x: 'level.at[0]' } },
        door_1_up: { target: 'items/door_1/at/pos/1', expr: '1.5 + 3 * open', vars: { open: 'level.open[0]' } },
        door_2_up: { target: 'items/door_2/at/pos/1', expr: '1.5 + 3 * open', vars: { open: 'level.open[0]' } },
        runner_2_at: { target: 'items/runner_2/at/pos/0', expr: 'x', vars: { x: 'level.at[1]' } },
      },
    },
  };
}

export const PLAY: JsonObject = {
  actions: { go: { control: 'moves', action: 'go', args: 'none' } },
  legal: { rows: 'level.legal', count: 'level.nlegal' },
};
