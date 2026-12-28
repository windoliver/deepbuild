import { createHash } from 'node:crypto';

export interface Program { bytes: Buffer; b64: string; sha: string }

const u = (n: number): number[] => {
  const out: number[] = [];
  let v = n;
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return out;
};
const s = (n: number): number[] => {
  const out: number[] = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
};
const text = (t: string): number[] => [...Buffer.from(t, 'utf8')];
const name = (t: string): number[] => [...u(Buffer.byteLength(t, 'utf8')), ...text(t)];
const vec = (items: number[][]): number[] => [...u(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...u(body.length), ...body];
const fn = (locals: number[][], code: number[]): number[] => {
  const b = [...vec(locals), ...code, 0x0b];
  return [...u(b.length), ...b];
};

const I32 = 0x7f;
const i32 = (n: number): number[] => [0x41, ...s(n)];
const i64 = (n: number): number[] => [0x42, ...s(n)];
const at = (align: number, offset: number): number[] => [align, ...u(offset)];
const K = [0x20, 0];
const K32 = [...K, 0xa7];
const store32 = (addr: number, value: number[]): number[] => [...i32(addr), ...value, 0x36, ...at(2, 0)];

const STEP_TYPE = [0x60, 1, 0x7e, 0];
const VOID_TYPE = [0x60, 0, 0];
const FUNC = 0;
const MEMORY = 2;
const GLOBAL = 3;

interface Parts {
  types: number[][];
  funcs: number[];
  pages: number;
  globals: number[];
  exports: [string, number, number][];
  code: number[][];
  data?: [number, number[]][];
}

function wasm(p: Parts): Program {
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec(p.types)),
    ...section(3, vec(p.funcs.map((t) => u(t)))),
    ...section(5, vec([[0x01, ...u(p.pages), ...u(p.pages)]])),
    ...section(6, vec(p.globals.map((g) => [I32, 0x00, ...i32(g), 0x0b]))),
    ...section(7, vec(p.exports.map(([n, kind, index]) => [...name(n), kind, ...u(index)]))),
    ...section(10, vec(p.code)),
    ...(p.data ? section(11, vec(p.data.map(([offset, b]) => [0x00, ...i32(offset), 0x0b, ...u(b.length), ...b]))) : []),
  ]);
  return { bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex') };
}

export const PAGE = 65_536;
export const MIB = 1024 * 1024;
export const WRITES_AT = 4096;
export const LAYOUT_AT = 1024;
export const WRITTEN_PAGES = 48;
export const ROSTER = 12;
export const DUNGEON_WRITES = {
  request: { type: 'i32' },
  gold: { type: 'i32' },
  floor: { type: 'i32' },
  dealt: { type: 'i32' },
  roster: { type: 'i32', count: ROSTER },
} as const;
export type Offsets = Record<keyof typeof DUNGEON_WRITES, number>;

export interface Dungeon { mib: number; damage: number; layout: string; offsets: Offsets; saveAt: number }

export function dungeon(d: Dungeon): Program {
  const layout = Buffer.from(d.layout, 'utf8');
  const head = Buffer.alloc(4);
  head.writeUInt32LE(layout.length);
  const w = (key: keyof Offsets, extra = 0): number => WRITES_AT + d.offsets[key] + extra;
  const page = [
    ...K, ...i64(WRITTEN_PAGES - 1), 0x82, 0xa7, ...i32(1), 0x6a, ...i32(16), 0x74,
    ...K32, ...i32(1), 0x6a,
    0x36, ...at(2, 0),
  ];
  const roster: number[] = [];
  for (let j = 0; j < ROSTER; j++) roster.push(...store32(w('roster', 4 * j), [...K32, ...i32(j), 0x6a]));
  const step = [
    ...page,
    ...store32(w('request'), [...K, ...i64(d.saveAt - 1), 0x51]),
    ...store32(w('gold'), [...K32, ...i32(2), 0x6c]),
    ...store32(w('floor'), [...K, ...i64(100), 0x80, 0xa7]),
    ...store32(w('dealt'), [...K32, ...i32(d.damage), 0x6c]),
    ...roster,
  ];
  return wasm({
    types: [STEP_TYPE],
    funcs: [0, 0],
    pages: (d.mib * MIB) / PAGE,
    globals: [0, WRITES_AT, LAYOUT_AT],
    exports: [['memory', MEMORY, 0], ['init', FUNC, 0], ['step', FUNC, 1], ['reads_at', GLOBAL, 0], ['writes_at', GLOBAL, 1], ['layout_at', GLOBAL, 2]],
    code: [fn([], []), fn([], step)],
    data: [[LAYOUT_AT, [...head, ...layout]]],
  });
}

export function migration(oldMib: number, newMib: number): Program {
  const oldSize = oldMib * MIB;
  const newSize = newMib * MIB;
  const newAt = oldSize + PAGE;
  const end = newAt + 4 + newSize + 4 + 8 * 256;
  const copy = [
    ...i32(newAt), ...i32(newSize), 0x36, ...at(2, 0),
    ...i32(0), 0x21, 0,
    0x03, 0x40,
    0x20, 0, 0x20, 0, 0x29, ...at(3, 4), 0x37, ...at(3, newAt + 4),
    0x20, 0, ...i32(8), 0x6a, 0x22, 0, ...i32(oldSize), 0x49, 0x0d, 0,
    0x0b,
    ...i32(newAt + 4 + newSize), ...i32(4 + oldSize), 0x28, ...at(2, 0), 0x36, ...at(2, 0),
    ...i32(4 + oldSize), 0x28, ...at(2, 0), ...i32(8), 0x6c, 0x21, 1,
    ...i32(0), 0x21, 0,
    0x02, 0x40, 0x03, 0x40,
    0x20, 0, 0x20, 1, 0x4f, 0x0d, 1,
    0x20, 0, 0x20, 0, 0x29, ...at(3, 8 + oldSize), 0x37, ...at(3, newAt + 8 + newSize),
    0x20, 0, ...i32(8), 0x6a, 0x21, 0,
    0x0c, 0,
    0x0b, 0x0b,
  ];
  return wasm({
    types: [VOID_TYPE],
    funcs: [0],
    pages: Math.ceil(end / PAGE),
    globals: [0, 0, newAt],
    exports: [['memory', MEMORY, 0], ['migrate', FUNC, 0], ['old_at', GLOBAL, 0], ['remap_at', GLOBAL, 1], ['new_at', GLOBAL, 2]],
    code: [fn([[2, I32]], copy)],
  });
}

export function keeper(saveAt: number): Program {
  return wasm({
    types: [STEP_TYPE],
    funcs: [0, 0],
    pages: 1,
    globals: [0, WRITES_AT],
    exports: [['memory', MEMORY, 0], ['init', FUNC, 0], ['step', FUNC, 1], ['reads_at', GLOBAL, 0], ['writes_at', GLOBAL, 1]],
    code: [fn([], []), fn([], store32(WRITES_AT, [...K, ...i64(saveAt - 1), 0x51]))],
  });
}
