import { createHash } from 'node:crypto';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
export const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

export interface Program { name: string; bytes: Buffer; b64: string; sha: string }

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
  i64: (n: number): number[] => [0x42, ...sleb(n)],
  get: (i: number): number[] => [0x20, ...uleb(i)],
  set: (i: number): number[] => [0x21, ...uleb(i)],
  i32load: [0x28, 0x02, 0x00], i32store: [0x36, 0x02, 0x00],
  add: [0x6a], sub: [0x6b], shl: [0x74], eqz: [0x45], ltu64: [0x54], wrap: [0xa7],
  ifVoid: [0x04, 0x40], block: [0x02, 0x40], loop: [0x03, 0x40], end: [0x0b],
  br: (d: number): number[] => [0x0c, d], brIf: (d: number): number[] => [0x0d, d],
};

const DATA_AT = 4096;
const WRITES_AT = 1024;

export function burn(counts: readonly number[]): Program {
  const data = Buffer.alloc(4 * counts.length);
  counts.forEach((n, i) => data.writeUInt32LE(n, 4 * i));
  const n = 1;
  const acc = 2;
  const step = [
    ...op.get(0), ...op.i64(counts.length), ...op.ltu64, ...op.ifVoid,
    ...op.i32(DATA_AT), ...op.get(0), ...op.wrap, ...op.i32(2), ...op.shl, ...op.add, ...op.i32load, ...op.set(n),
    ...op.end,
    ...op.block, ...op.loop,
    ...op.get(n), ...op.eqz, ...op.brIf(1),
    ...op.get(acc), ...op.get(n), ...op.add, ...op.set(acc),
    ...op.get(n), ...op.i32(1), ...op.sub, ...op.set(n),
    ...op.br(0),
    ...op.end, ...op.end,
    ...op.i32(WRITES_AT), ...op.get(acc), ...op.i32store,
  ];
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...op.i32(0), 0x0b], [0x7f, 0x00, ...op.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body(0, []), body(2, step)])),
    ...section(11, vec([[0x00, ...op.i32(DATA_AT), 0x0b, ...uleb(data.length), ...data]])),
  ]);
  if (!WebAssembly.validate(bytes)) throw Error(`this suite's encoder wrote an invalid module for burn ${counts.join(',')}`);
  const sha = sha256(bytes);
  return { name: `burn_${sha.slice(0, 8)}`, bytes, b64: bytes.toString('base64'), sha };
}

export const burnParams = (hz: number, fuel = 10_000_000): JsonObject => ({ step_rate: hz, writes: { acc: { type: 'i32' } }, budget: { fuel } });

export function pieceOf(items: Record<string, { program: Program; params: JsonObject }>, piece: { seed: number; class: string }): JsonObject {
  const assets: JsonObject = {};
  const out: JsonObject = {};
  for (const [id, { program, params }] of Object.entries(items)) {
    assets[program.sha] = program.b64;
    out[id] = { kind: 'logic@1', params: { ...params, program: program.sha } };
  }
  return { seed: piece.seed, class: piece.class, assets, items: out };
}
