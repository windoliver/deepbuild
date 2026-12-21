import { createHash } from 'node:crypto';

export const ROWS = 10_000;
export const ROW_BYTES = 8;
export const ROWS_AT = 65_536;
export const SPARE_AT = ROWS_AT + ROWS * ROW_BYTES;
export const READS_AT = 1024;
export const WRITES_AT = 2048;
export const PAGES = 4;
export const KEY_MASK = 0x3fff_ffff;
const PAST_EVERY_KEY = 0x7fff_ffff;
const SEED_MIX = 0x2545_f491;

export interface Program { bytes: Buffer; sha: string }

const unsignedLeb = (n: number): number[] => {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
};
const signedLeb = (n: number): number[] => {
  const out: number[] = [];
  let v = n | 0;
  for (;;) {
    const b = v & 0x7f;
    v >>= 7;
    if ((v === 0 && (b & 0x40) === 0) || (v === -1 && (b & 0x40) !== 0)) { out.push(b); return out; }
    out.push(b | 0x80);
  }
};
const vec = (items: number[][]): number[] => [...unsignedLeb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...unsignedLeb(body.length), ...body];
const name = (s: string): number[] => { const b = [...Buffer.from(s, 'utf8')]; return [...unsignedLeb(b.length), ...b]; };

const I32 = 0x7f;
const I64 = 0x7e;
export const op = {
  get: (l: number): number[] => [0x20, ...unsignedLeb(l)],
  set: (l: number): number[] => [0x21, ...unsignedLeb(l)],
  tee: (l: number): number[] => [0x22, ...unsignedLeb(l)],
  i32: (n: number): number[] => [0x41, ...signedLeb(n)],
  load32: (offset: number): number[] => [0x28, 2, ...unsignedLeb(offset)],
  load64: (offset: number): number[] => [0x29, 3, ...unsignedLeb(offset)],
  store32: (offset: number): number[] => [0x36, 2, ...unsignedLeb(offset)],
  store64: (offset: number): number[] => [0x37, 3, ...unsignedLeb(offset)],
  wrap: [0xa7],
  and: [0x71],
  xor: [0x73],
  shl: [0x74],
  shrU: [0x76],
  add: [0x6a],
  ltU: [0x49],
  leS: [0x4c],
  select: [0x1b],
  loop: [0x03, 0x40],
  brIf: (depth: number): number[] => [0x0d, ...unsignedLeb(depth)],
  end: [0x0b],
};

function logicModule(locals: number, step: number[][]): Program {
  const type = section(1, vec([[0x60, 1, I64, 0]]));
  const funcs = section(3, vec([[0], [0]]));
  const memory = section(5, vec([[0x01, ...unsignedLeb(PAGES), ...unsignedLeb(PAGES)]]));
  const globals = section(6, vec([[I32, 0, ...op.i32(READS_AT), ...op.end], [I32, 0, ...op.i32(WRITES_AT), ...op.end]]));
  const exports = section(7, vec([
    [...name('memory'), 2, 0], [...name('reads_at'), 3, 0], [...name('writes_at'), 3, 1], [...name('init'), 0, 0], [...name('step'), 0, 1],
  ]));
  const body = (localGroups: number[][], code: number[][]): number[] => {
    const b = [...vec(localGroups), ...code.flat(), ...op.end];
    return [...unsignedLeb(b.length), ...b];
  };
  const code = section(10, vec([body([], []), body(locals > 0 ? [[...unsignedLeb(locals), I32]] : [], step)]));
  const bytes = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...type, ...funcs, ...memory, ...globals, ...exports, ...code]);
  return { bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

const [K, X, R, SRC, DST, RUN, LO, I, IE, J, JE, O, OE, KA, KB, T, TMP] = Array.from({ length: 17 }, (_, n) => n) as [
  number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number,
];
const TOTAL = ROWS * ROW_BYTES;
const leastOf = (l: number): number[][] => [op.get(l), op.i32(TOTAL), op.get(l), op.i32(TOTAL), op.ltU, op.select];

export function sorterProgram(): Program {
  const fill = [
    op.get(K), op.wrap, op.i32(SEED_MIX), op.xor, op.set(X),
    op.i32(0), op.set(R),
    op.loop,
    op.get(X), op.get(X), op.i32(13), op.shl, op.xor, op.set(X),
    op.get(X), op.get(X), op.i32(17), op.shrU, op.xor, op.set(X),
    op.get(X), op.get(X), op.i32(5), op.shl, op.xor, op.set(X),
    op.get(R), op.i32(3), op.shl, op.get(X), op.i32(KEY_MASK), op.and, op.store32(ROWS_AT),
    op.get(R), op.i32(3), op.shl, op.get(R), op.store32(ROWS_AT + 4),
    op.get(R), op.i32(1), op.add, op.tee(R), op.i32(ROWS), op.ltU, op.brIf(0),
    op.end,
  ];
  const merge = [
    op.loop,
    op.get(I), op.load32(0), op.i32(PAST_EVERY_KEY), op.get(I), op.get(IE), op.ltU, op.select, op.set(KA),
    op.get(J), op.load32(0), op.i32(PAST_EVERY_KEY), op.get(J), op.get(JE), op.ltU, op.select, op.set(KB),
    op.get(KA), op.get(KB), op.leS, op.set(T),
    op.get(O), op.get(I), op.get(J), op.get(T), op.select, op.load64(0), op.store64(0),
    op.get(I), op.get(T), op.i32(3), op.shl, op.add, op.set(I),
    op.get(J), op.get(T), op.i32(1), op.xor, op.i32(3), op.shl, op.add, op.set(J),
    op.get(O), op.i32(ROW_BYTES), op.add, op.tee(O), op.get(OE), op.ltU, op.brIf(0),
    op.end,
  ];
  const sort = [
    op.i32(ROWS_AT), op.set(SRC), op.i32(SPARE_AT), op.set(DST), op.i32(ROW_BYTES), op.set(RUN),
    op.loop,
    op.i32(0), op.set(LO),
    op.loop,
    op.get(SRC), op.get(LO), op.add, op.set(I),
    op.get(LO), op.get(RUN), op.add, op.set(TMP), op.get(SRC), ...leastOf(TMP), op.add, op.set(IE),
    op.get(IE), op.set(J),
    op.get(TMP), op.get(RUN), op.add, op.set(TMP), op.get(SRC), ...leastOf(TMP), op.add, op.set(JE),
    op.get(DST), op.get(LO), op.add, op.set(O),
    op.get(DST), ...leastOf(TMP), op.add, op.set(OE),
    ...merge,
    op.get(TMP), op.tee(LO), op.i32(TOTAL), op.ltU, op.brIf(0),
    op.end,
    op.get(SRC), op.set(TMP), op.get(DST), op.set(SRC), op.get(TMP), op.set(DST),
    op.get(RUN), op.i32(1), op.shl, op.tee(RUN), op.i32(TOTAL), op.ltU, op.brIf(0),
    op.end,
  ];
  const write = [
    op.i32(0), op.get(SRC), op.load32(0), op.store32(WRITES_AT),
    op.i32(0), op.get(SRC), op.load32(TOTAL - ROW_BYTES), op.store32(WRITES_AT + 8),
  ];
  return logicModule(TMP, [...fill, ...sort, ...write]);
}

export function tickerProgram(): Program {
  return logicModule(0, [op.i32(0), op.get(0), op.wrap, op.store32(WRITES_AT)]);
}
