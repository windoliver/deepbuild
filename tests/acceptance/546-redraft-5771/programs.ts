import { createHash } from 'node:crypto';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface Program { bytes: Buffer; b64: string; sha: string }

const uleb = (n: number): number[] => { const o: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, content: number[]): number[] => [id, ...uleb(content.length), ...content];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const body = (i32Locals: number, code: number[]): number[] => {
  const b = [...(i32Locals ? [0x01, ...uleb(i32Locals), 0x7f] : [0x00]), ...code, 0x0b];
  return [...uleb(b.length), ...b];
};
const op = {
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  get: (i: number): number[] => [0x20, ...uleb(i)],
  set: (i: number): number[] => [0x21, ...uleb(i)],
  i32load: [0x28, 0x02, 0x00], i32store: [0x36, 0x02, 0x00],
  add: [0x6a], sub: [0x6b], shl: [0x74], eqz: [0x45], ltu: [0x49],
  ifVoid: [0x04, 0x40], block: [0x02, 0x40], loop: [0x03, 0x40], end: [0x0b],
  br: (d: number): number[] => [0x0c, d], brIf: (d: number): number[] => [0x0d, d],
};

const WRITES_AT = 1024;
const SHARES_AT = 4096;
const STEPS_RUN_AT = 8192;
const CELL_AT = 8196;

export function searchInShares(shares: readonly number[]): Program {
  const data = Buffer.alloc(4 * shares.length);
  shares.forEach((n, i) => data.writeUInt32LE(n, 4 * i));
  const left = 1;
  const found = 2;
  const ran = 3;
  const step = [
    ...op.i32(STEPS_RUN_AT), ...op.i32load, ...op.set(ran),
    ...op.i32(STEPS_RUN_AT), ...op.get(ran), ...op.i32(1), ...op.add, ...op.i32store,
    ...op.get(ran), ...op.i32(shares.length), ...op.ltu, ...op.ifVoid,
    ...op.i32(SHARES_AT), ...op.get(ran), ...op.i32(2), ...op.shl, ...op.add, ...op.i32load, ...op.set(left),
    ...op.end,
    ...op.i32(WRITES_AT), ...op.i32load, ...op.set(found),
    ...op.block, ...op.loop,
    ...op.get(left), ...op.eqz, ...op.brIf(1),
    ...op.get(found), ...op.i32(CELL_AT), ...op.i32load, ...op.add, ...op.set(found),
    ...op.get(left), ...op.i32(1), ...op.sub, ...op.set(left),
    ...op.br(0),
    ...op.end, ...op.end,
    ...op.i32(WRITES_AT), ...op.get(found), ...op.i32store,
  ];
  const cell = Buffer.alloc(4);
  cell.writeUInt32LE(3, 0);
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...op.i32(0), 0x0b], [0x7f, 0x00, ...op.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body(0, []), body(3, step)])),
    ...section(11, vec([
      [0x00, ...op.i32(SHARES_AT), 0x0b, ...uleb(data.length), ...data],
      [0x00, ...op.i32(CELL_AT), 0x0b, ...uleb(cell.length), ...cell],
    ])),
  ]);
  if (!WebAssembly.validate(bytes)) throw Error(`this suite's encoder wrote an invalid module for shares ${shares.join(',')}`);
  const sha = createHash('sha256').update(bytes).digest('hex');
  return { bytes, b64: bytes.toString('base64'), sha };
}

export const ITEM = 'search';
export const CLASS = 'figure';

export function figureOf(program: Program, hz: number): JsonObject {
  return {
    seed: 546,
    class: CLASS,
    assets: { [program.sha]: program.b64 },
    items: { [ITEM]: { kind: 'logic@1', params: { program: program.sha, step_rate: hz, writes: { found: { type: 'i32' } }, budget: { fuel: 10_000_000 } } } },
  };
}
