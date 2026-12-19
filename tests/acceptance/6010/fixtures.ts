import { createHash } from 'node:crypto';
import { cardsPiece as baseCardsPiece } from '../3984/fixtures.ts';
import { arenaPiece as baseArenaPiece, CONTROL, INTERVAL, LOGIC, PLAYERS, RATE, SERVER_ITEM, WATCH, moveValue, walking, type Play } from '../3985/fixtures.ts';
import type { JsonObject, JsonValue } from '../549/fixtures.ts';

export { CONTROL, INTERVAL, LOGIC, PLAYERS, RATE, WATCH, moveValue, walking };
export type { JsonObject, JsonValue, Play };

export const STEPS = 3600;
export const COPIES = 16;
export const SCRIPTED = 12;
export const WEB = 3;
export const CARD_STEPS = 1000;
export const JOIN_AT = 600;
export const STEP_US = 16_700;
export const RTT_MS = 80;
export const LOSS = 0.05;
export const SEED = 6010;
export const SETTLE = Math.ceil((RTT_MS * RATE) / 1000) + 2 * INTERVAL;
export const ARENA_ID = '01JB6010000000000000000001';
export const CARDS_ID = '01JB6010000000000000000002';

export const tokenOf = (n: number): string => `deep6010-token-${String(n).padStart(2, '0')}`;
export const WRONG_TOKEN = 'deep6010-not-a-held-token';

export interface Program { bytes: Buffer; sha: string }
export interface Piece { id: string; doc: JsonObject; program: Program }

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = n | 0;
  for (;;) { const b = v & 0x7f; v >>= 7; if ((v === 0 && !(b & 0x40)) || (v === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const nameOf = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const f64le = (v: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(v); return [...b]; };
const op = {
  get: (l: number): number[] => [0x20, ...uleb(l)],
  set: (l: number): number[] => [0x21, ...uleb(l)],
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  f64: (v: number): number[] => [0x44, ...f64le(v)],
  load: (offset = 0): number[] => [0x28, 0x02, ...uleb(offset)],
  f64load: (offset = 0): number[] => [0x2b, 0x03, ...uleb(offset)],
  store: [0x36, 0x02, 0x00], f64store: [0x39, 0x03, 0x00],
  block: [0x02, 0x40], loop: [0x03, 0x40], end: [0x0b],
  brIf: (d: number): number[] => [0x0d, ...uleb(d)], br: (d: number): number[] => [0x0c, ...uleb(d)],
  add: [0x6a], sub: [0x6b], mul: [0x6c], shl: [0x74], geU: [0x4f], f64add: [0xa0], f64mul: [0xa2], f64ofI32: [0xb7],
} as const;

const WRITES_AT = 4096;
const HP_AT = WRITES_AT;
const LEAD_AT = HP_AT + 8 * PLAYERS;
const OWNER_AT = LEAD_AT + 8;
const POS_AT = OWNER_AT + 4 * PLAYERS;
const TAG_AT = POS_AT + 24 * PLAYERS;
const TAG_BASE = 8_000_000_000_000;

export function orderedWalkProgram(): Program {
  const init: number[] = [];
  for (let i = 0; i < PLAYERS; i++) {
    init.push(...op.i32(HP_AT + 8 * i), ...op.f64(100), ...op.f64store);
    init.push(...op.i32(OWNER_AT + 4 * i), ...op.i32(i + 1), ...op.store);
    [0, 0, 10 * i].forEach((c, axis) => init.push(...op.i32(POS_AT + 24 * i + 8 * axis), ...op.f64(c), ...op.f64store));
    init.push(...op.i32(TAG_AT + 8 * i), ...op.f64(TAG_BASE + (i + 1) * 1_000_000), ...op.f64store);
  }
  const [n, e, at] = [1, 2, 3];
  const player = [...op.get(e), ...op.i32(4), ...op.shl, ...op.load(8)];
  const step = [
    ...op.i32(0), ...op.load(), ...op.set(n),
    ...op.block, ...op.loop,
    ...op.get(e), ...op.get(n), ...op.geU, ...op.brIf(1),
    ...player, ...op.i32(1), ...op.sub, ...op.i32(24), ...op.mul, ...op.i32(POS_AT), ...op.add, ...op.set(at),
    ...op.get(at), ...op.get(at), ...op.f64load(), ...op.get(e), ...op.i32(4), ...op.shl, ...op.f64load(16), ...op.f64add, ...op.f64store,
    ...op.i32(LEAD_AT), ...op.i32(LEAD_AT), ...op.f64load(), ...op.f64(0.5), ...op.f64mul, ...player, ...op.f64ofI32, ...op.f64add, ...op.f64store,
    ...op.get(e), ...op.i32(1), ...op.add, ...op.set(e),
    ...op.br(0),
    ...op.end, ...op.end,
  ];
  const body = (locals: number, code: number[]): number[] => { const b = [...(locals ? [0x01, ...uleb(locals), 0x7f] : [0x00]), ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...op.i32(0), 0x0b], [0x7f, 0x00, ...op.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...nameOf('memory'), 0x02, 0x00], [...nameOf('reads_at'), 0x03, 0x00], [...nameOf('writes_at'), 0x03, 0x01], [...nameOf('init'), 0x00, 0x00], [...nameOf('step'), 0x00, 0x01]])),
    ...section(10, vec([body(0, init), body(3, step)])),
  ]);
  return { bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

const withHost = (doc: JsonObject, id: string, host: string): JsonObject => {
  const items = doc['items'] as JsonObject;
  const server = items[SERVER_ITEM] as JsonObject;
  return { ...doc, id, items: { ...items, [SERVER_ITEM]: { ...server, params: { ...(server['params'] as JsonObject), host } } } };
};

export function arenaPiece(host: string): Piece {
  const program = orderedWalkProgram();
  const base = baseArenaPiece().doc;
  const items = base['items'] as JsonObject;
  const walk = items[LOGIC] as JsonObject;
  const params = walk['params'] as JsonObject;
  const { hp, owner, pos, tag } = params['writes'] as JsonObject;
  const writes: JsonObject = { hp: hp!, lead: { type: 'f64', count: 1 }, owner: owner!, pos: pos!, tag: tag! };
  const doc: JsonObject = {
    ...base, title: 'A 16-player arena played live', description: 'A 16-player walking arena whose lead depends on entry order: a piece the #6010 acceptance tests play live.', seed: SEED,
    items: { ...items, [LOGIC]: { ...walk, params: { ...params, program: program.sha, writes } } },
    assets: { [`${LOGIC}_program`]: { sha256: program.sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #6010 acceptance tests.' } } },
  };
  return { id: ARENA_ID, doc: withHost(doc, ARENA_ID, host), program };
}

export function cardsPiece(host: string): Piece {
  const base = baseCardsPiece();
  return { id: CARDS_ID, doc: withHost(base.doc, CARDS_ID, host), program: base.program };
}
