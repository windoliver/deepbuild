import { createHash } from 'node:crypto';

export const FLICKS = 705_600_000;
export const STEP_RATE = 30;
export const STEP = FLICKS / STEP_RATE;
export const STEPS = 72_000;
export const UNITS = 300;
export const SIDE_UNITS = 150;
export const SQUADS = 10;
export const SQUAD_UNITS = 15;
export const KEYFRAME_STEPS = 10 * STEP_RATE;
export const MIB = 2 ** 20;
export const PAGE = 65_536;
export const MEMORY_MIB = 15;
export const MAP_WIDTH = 4096;
export const MAP_HEIGHT = 3824;
export const FUEL_BUDGET = 9_000_000;
export const RING_BUDGET = 64 * MIB;
export const CACHE_BUDGET = 512 * MIB;
export const SEEKS = 20;
export const SEEK_SEED = 547_636;
export const MATCH_ID = 'match';
export const ORDERS = 'orders';

const READS_AT = 0;
const WRITES_AT = 1024;
const UNITS_AT = 4096;
const RALLY_AT = 16_384;
const ASSETS_AT = PAGE - 4;
const MAP_AT = PAGE;
const X_MOST = MAP_WIDTH * 4 - 1;
const Y_MOST = MAP_HEIGHT * 4 - 4;
const SEPARATION = 24 * 24;
const REACH = 40 * 40;
const SIGHT = 400 * 400;
const TICKS = 2;
const RESPAWN_TICKS = 90 * TICKS;
const COOLDOWN_TICKS = 10 * TICKS;

export interface Program { bytes: Buffer; b64: string; sha: string }
export interface Layout { entries: { region: string; name: string; offset: number; size: number }[] }

const I32 = 0x7f;
const I64 = 0x7e;
const VOID = 0x40;

type Code = number | Code[];

function uleb(value: number): number[] {
  const out: number[] = [];
  let v = value;
  do {
    let byte = v % 128;
    v = Math.floor(v / 128);
    if (v) byte |= 0x80;
    out.push(byte);
  } while (v);
  return out;
}

function sleb(value: number | bigint): number[] {
  const out: number[] = [];
  let v = BigInt(value);
  for (;;) {
    const byte = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && !(byte & 0x40)) || (v === -1n && byte & 0x40)) {
      out.push(byte);
      return out;
    }
    out.push(byte | 0x80);
  }
}

const flat = (code: Code): number[] => (Array.isArray(code) ? code.flatMap(flat) : [code]);
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const section = (id: number, content: number[]): number[] => [id, ...uleb(content.length), ...content];
const named = (text: string): number[] => [...uleb(Buffer.byteLength(text)), ...Buffer.from(text)];

const get = (l: number): Code => [0x20, uleb(l)];
const set = (l: number): Code => [0x21, uleb(l)];
const tee = (l: number): Code => [0x22, uleb(l)];
const globalGet = (g: number): Code => [0x23, uleb(g)];
const globalSet = (g: number): Code => [0x24, uleb(g)];
const i32 = (n: number): Code => [0x41, sleb(n)];
const i64 = (n: bigint): Code => [0x42, sleb(n)];
const load = (offset = 0): Code => [0x28, 2, uleb(offset)];
const loadU8 = (offset = 0): Code => [0x2d, 0, uleb(offset)];
const loadF64 = (offset = 0): Code => [0x2b, 3, uleb(offset)];
const store = (offset = 0): Code => [0x36, 2, uleb(offset)];
const OP = {
  eqz: 0x45, eq: 0x46, ne: 0x47, ltS: 0x48, ltU: 0x49, gtS: 0x4a, leS: 0x4c, geU: 0x4f,
  add: 0x6a, sub: 0x6b, mul: 0x6c, divU: 0x6e, remU: 0x70, and: 0x71, or: 0x72, shl: 0x74, shrS: 0x75, shrU: 0x76,
  i64Or: 0x84, i64Xor: 0x85, i64Shl: 0x86, i64ShrU: 0x88, wrap: 0xa7, select: 0x1b,
};
const truncSatF64U: Code = [0xfc, uleb(3)];
const block = (...body: Code[]): Code => [0x02, VOID, body, 0x0b];
const loop = (...body: Code[]): Code => [0x03, VOID, body, 0x0b];
const when = (cond: Code, ...body: Code[]): Code => [cond, 0x04, VOID, body, 0x0b];
const either = (cond: Code, yes: Code[], no: Code[]): Code => [cond, 0x04, VOID, yes, 0x05, no, 0x0b];
const brIf = (depth: number): Code => [0x0d, uleb(depth)];
const br = (depth: number): Code => [0x0c, uleb(depth)];
const each = (local: number, count: Code, ...body: Code[]): Code =>
  [i32(0), set(local), block(loop(get(local), count, OP.geU, brIf(1), body, get(local), i32(1), OP.add, set(local), br(0)))];
const range = (local: number, end: number, from: Code, count: number, ...body: Code[]): Code =>
  [from, tee(local), i32(count), OP.add, set(end), block(loop(get(local), get(end), OP.geU, brIf(1), body, get(local), i32(1), OP.add, set(local), br(0)))];
const pick = (yes: Code, no: Code, cond: Code): Code => [yes, no, cond, OP.select];
const unitAt = (local: number): Code => [get(local), i32(5), OP.shl, i32(UNITS_AT), OP.add];

const RNG = 3;

function wasmModule(funcs: { locals: [number, number][]; body: Code }[]): Buffer {
  const constant = (n: number): number[] => [I32, 0, ...flat(i32(n)), 0x0b];
  const globals = [constant(READS_AT), constant(WRITES_AT), constant(ASSETS_AT), [I64, 1, ...flat(i64(1n)), 0x0b]];
  const exports = [
    [...named('memory'), 2, 0], [...named('init'), 0, 0], [...named('step'), 0, 1],
    [...named('reads_at'), 3, 0], [...named('writes_at'), 3, 1], [...named('assets_at'), 3, 2],
  ];
  const code = funcs.map(({ locals, body }) => {
    const content = [...vec(locals.map(([count, type]) => [...uleb(count), type])), ...flat(body), 0x0b];
    return [...uleb(content.length), ...content];
  });
  const pages = (MEMORY_MIB * MIB) / PAGE;
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 1, I64, 0]])),
    ...section(3, vec(funcs.map(() => uleb(0)))),
    ...section(5, vec([[0x01, ...uleb(pages), ...uleb(pages)]])),
    ...section(6, vec(globals)),
    ...section(7, vec(exports)),
    ...section(10, vec(code)),
  ]);
}

export function program(bytes: Buffer): Program {
  return { bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex') };
}

export function entryOffset(layout: Layout, region: 'reads' | 'writes', name: string): number {
  const entry = layout.entries.find((e) => e.region === region && e.name === name);
  if (!entry) throw Error(`the layout has no ${region} entry ${name}: ${JSON.stringify(layout.entries)}`);
  return entry.offset;
}

export function matchProgram(layout: Layout | null): Program {
  const orders = layout ? READS_AT + entryOffset(layout, 'reads', ORDERS) : READS_AT;
  const hpAt = layout ? WRITES_AT + entryOffset(layout, 'writes', 'hp') : WRITES_AT;
  const standingAt = layout ? WRITES_AT + entryOffset(layout, 'writes', 'standing') : WRITES_AT;

  const [seed, i, p, side, col, row] = [0, 1, 2, 3, 4, 5];
  const init: Code = [
    get(seed), i64(1n), OP.i64Or, globalSet(RNG),
    each(i, i32(UNITS),
      unitAt(i), set(p),
      get(i), i32(SIDE_UNITS), OP.geU, set(side),
      get(i), i32(SIDE_UNITS), OP.remU, i32(SQUAD_UNITS), OP.remU, set(col),
      get(i), i32(SIDE_UNITS), OP.remU, i32(SQUAD_UNITS), OP.divU, set(row),
      get(p), pick([i32(15_000), get(col), i32(48), OP.mul, OP.sub], [i32(1_384), get(col), i32(48), OP.mul, OP.add], get(side)), store(0),
      get(p), i32(1_000), get(row), i32(1_400), OP.mul, OP.add, get(col), i32(1), OP.and, i32(200), OP.mul, OP.add, store(4),
      get(p), i32(100), store(8),
      get(p), get(side), store(16),
      get(p), get(row), store(20)),
    each(i, i32(2 * SQUADS),
      get(i), i32(3), OP.shl, i32(RALLY_AT), OP.add, set(p),
      get(p), pick(i32(4_000), i32(12_000), [get(i), i32(SQUADS), OP.geU]), store(0),
      get(p), i32(1_000), get(i), i32(SQUADS), OP.remU, i32(1_400), OP.mul, OP.add, store(4)),
  ];

  const L = { i: 1, j: 2, p: 3, q: 4, xi: 5, yi: 6, si: 7, dx: 8, dy: 9, d: 10, best: 11, tgt: 12, sx: 13, sy: 14, n: 15, e: 16, v: 17, t: 18, tx: 19, ty: 20, spd: 21, alive0: 22, alive1: 23, cool: 24, end: 25, tick: 26 };
  const distanceTo = (j: number): Code => [
    unitAt(j), tee(L.q), load(0), get(L.xi), OP.sub, set(L.dx),
    get(L.q), load(4), get(L.yi), OP.sub, set(L.dy),
    get(L.dx), get(L.dx), OP.mul, get(L.dy), get(L.dy), OP.mul, OP.add, set(L.d),
  ];
  const clamp = (local: number, most: number): Code => [
    i32(0), get(local), get(local), i32(0), OP.ltS, OP.select, set(local),
    i32(most), get(local), get(local), i32(most), OP.gtS, OP.select, set(local),
  ];
  const towards = (pos: number, target: number, delta: number, push: number, most: number): Code => [
    get(target), get(pos), OP.sub, set(delta),
    get(pos),
    pick(get(L.spd), pick([i32(0), get(L.spd), OP.sub], i32(0), [get(delta), i32(0), OP.ltS]), [get(delta), i32(0), OP.gtS]),
    OP.add, get(push), i32(2), OP.shrS, OP.add, set(pos),
    clamp(pos, most),
  ];
  const rng: Code = [
    globalGet(RNG), globalGet(RNG), i64(13n), OP.i64Shl, OP.i64Xor, globalSet(RNG),
    globalGet(RNG), globalGet(RNG), i64(7n), OP.i64ShrU, OP.i64Xor, globalSet(RNG),
    globalGet(RNG), globalGet(RNG), i64(17n), OP.i64Shl, OP.i64Xor, globalSet(RNG),
  ];
  const step: Code = [
    i32(orders), load(0), set(L.n),
    each(L.e, get(L.n),
      i32(orders + 8), get(L.e), i32(4), OP.shl, OP.add, set(L.t),
      get(L.t), loadF64(8), truncSatF64U, set(L.v),
      get(L.t), load(0), i32(1), OP.sub, i32(1), OP.and, i32(SQUADS), OP.mul, get(L.v), i32(SQUADS), OP.remU, OP.add,
      i32(3), OP.shl, i32(RALLY_AT), OP.add, set(L.q),
      get(L.v), i32(SQUADS), OP.divU, set(L.v),
      get(L.q), get(L.v), i32(MAP_WIDTH - 1), OP.and, i32(2), OP.shl, i32(2), OP.add, store(0),
      get(L.q), pick(i32(MAP_HEIGHT - 1), [get(L.v), i32(12), OP.shrU], [get(L.v), i32(12), OP.shrU, i32(MAP_HEIGHT - 1), OP.gtS]),
      i32(2), OP.shl, i32(2), OP.add, store(4)),
    each(L.tick, i32(TICKS),
      i32(0), set(L.alive0), i32(0), set(L.alive1),
      each(L.i, i32(UNITS),
        unitAt(L.i), set(L.p),
        get(L.p), load(0), set(L.xi),
        get(L.p), load(4), set(L.yi),
        get(L.p), load(16), set(L.si),
        i32(0x7fffffff), set(L.best), i32(-1), set(L.tgt), i32(0), set(L.sx), i32(0), set(L.sy),
        range(L.j, L.end, pick(i32(0), i32(SIDE_UNITS), get(L.si)), SIDE_UNITS,
          distanceTo(L.j),
          when([get(L.d), get(L.best), OP.ltS],
            when([get(L.q), load(8), i32(0), OP.gtS], get(L.d), set(L.best), get(L.j), set(L.tgt)))),
        range(L.j, L.end, [get(L.si), i32(SIDE_UNITS), OP.mul], SIDE_UNITS,
          distanceTo(L.j),
          when([get(L.d), i32(SEPARATION), OP.ltS],
            when([get(L.q), load(8), i32(0), OP.gtS],
              get(L.sx), get(L.dx), OP.sub, set(L.sx),
              get(L.sy), get(L.dy), OP.sub, set(L.sy)))),
        get(L.p), load(12), set(L.cool),
        either([get(L.p), load(8), i32(0), OP.gtS],
          [
            either([get(L.si)], [get(L.alive1), i32(1), OP.add, set(L.alive1)], [get(L.alive0), i32(1), OP.add, set(L.alive0)]),
            either([get(L.best), i32(REACH), OP.ltS],
              [either([get(L.cool), OP.eqz],
                [
                  rng,
                  unitAt(L.tgt), tee(L.t), get(L.t), load(8), i32(5), OP.sub, globalGet(RNG), OP.wrap, i32(7), OP.and, OP.sub, store(8),
                  when([get(L.t), load(8), i32(0), OP.leS], get(L.t), i32(RESPAWN_TICKS), store(12)),
                  get(L.p), i32(COOLDOWN_TICKS), store(12),
                ],
                [get(L.p), get(L.cool), i32(1), OP.sub, store(12)])],
              [
                either([get(L.best), i32(SIGHT), OP.ltS],
                  [unitAt(L.tgt), tee(L.t), load(0), set(L.tx), get(L.t), load(4), set(L.ty)],
                  [get(L.si), i32(SQUADS), OP.mul, get(L.p), load(20), OP.add, i32(3), OP.shl, i32(RALLY_AT), OP.add, tee(L.t), load(0), set(L.tx), get(L.t), load(4), set(L.ty)]),
                i32(12), get(L.yi), i32(2), OP.shrU, i32(12), OP.shl, get(L.xi), i32(2), OP.shrU, OP.add, loadU8(MAP_AT), OP.divU, set(L.spd),
                towards(L.xi, L.tx, L.dx, L.sx, X_MOST),
                towards(L.yi, L.ty, L.dy, L.sy, Y_MOST),
                get(L.p), get(L.xi), store(0),
                get(L.p), get(L.yi), store(4),
                get(L.p), pick([get(L.cool), i32(1), OP.sub], i32(0), [get(L.cool), i32(0), OP.gtS]), store(12),
              ]),
          ],
          [either([get(L.cool), i32(0), OP.gtS],
            [get(L.p), get(L.cool), i32(1), OP.sub, store(12)],
            [
              get(L.p), pick(i32(15_000), i32(1_384), get(L.si)), store(0),
              get(L.p), i32(1_000), get(L.p), load(20), i32(1_400), OP.mul, OP.add, store(4),
              get(L.p), i32(100), store(8),
            ])]),
        get(L.i), i32(2), OP.shl, i32(hpAt), OP.add, get(L.p), load(8), store(0))),
    i32(standingAt), get(L.alive0), store(0),
    i32(standingAt), get(L.alive1), store(4),
  ];

  return program(wasmModule([
    { locals: [[5, I32]], body: init },
    { locals: [[26, I32]], body: step },
  ]));
}

export function terrainMap(): Buffer {
  const map = Buffer.alloc(MAP_WIDTH * MAP_HEIGHT);
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      let h = Math.imul((x >> 6) + 1, 0x9e3779b1) ^ Math.imul((y >> 6) + 1, 0x85ebca77);
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
      map[y * MAP_WIDTH + x] = 1 + ((h >>> 13) & 3);
    }
  }
  return map;
}

export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Entry { t: number; seq: number; control: string; value: number; writer: string; player: number }

export function recordedTrack(): Entry[] {
  const r = seeded(547_300);
  const entries: Entry[] = [];
  for (const player of [1, 2]) {
    for (let k = 1 + Math.floor(r() * 120); k < STEPS; k += 60 + Math.floor(r() * 180)) {
      const squad = Math.floor(r() * SQUADS);
      const cx = Math.floor(r() * MAP_WIDTH);
      const cy = Math.floor(r() * MAP_HEIGHT);
      entries.push({ t: k * STEP, seq: player - 1, control: ORDERS, value: squad + SQUADS * (cy * MAP_WIDTH + cx), writer: 'you', player });
    }
  }
  return entries.sort((a, b) => a.t - b.t || a.seq - b.seq);
}

export const WRITES = { hp: { type: 'i32', count: UNITS }, standing: { type: 'i32', count: 2 } };

export function matchPiece(built: Program, map: Buffer, mapSha: string): Record<string, unknown> {
  return {
    seed: 547,
    controls: { [ORDERS]: { kind: 'slider' } },
    items: {
      [MATCH_ID]: {
        kind: 'logic@1',
        params: {
          program: built.sha,
          step_rate: STEP_RATE,
          reads: [ORDERS],
          writes: WRITES,
          assets: [mapSha],
          budget: { fuel: FUEL_BUDGET, memory: MEMORY_MIB },
          checkpoint: { every: 60, budget: RING_BUDGET },
        },
      },
    },
    assets: { [built.sha]: built.b64, [mapSha]: map.toString('base64') },
  };
}

export function seekTargets(): number[] {
  const r = seeded(SEEK_SEED);
  return Array.from({ length: SEEKS }, () => Math.floor(r() * STEPS));
}
