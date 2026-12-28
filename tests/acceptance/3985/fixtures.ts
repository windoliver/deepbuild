import { createHash } from 'node:crypto';
import { TOKEN, type Peer as BasePeer, type Play } from '../3983/fixtures.ts';
import type { JsonObject, JsonValue } from '../549/fixtures.ts';

export { TOKEN };
export type { JsonObject, JsonValue, Play };

export const RATE = 60;
export const SNAPSHOT_RATE = 20;
export const INTERVAL = RATE / SNAPSHOT_RATE;
export const DELTA_WINDOW = 16;
export const HOST = 'https://server.test/3985';
export const SERVER_ITEM = 'server';
export const LOGIC = 'walk';
export const CONTROL = 'move';
export const WATCH = `${LOGIC}.pos`;
export const PLAYERS = 16;
export const DOC = { arena: '01JB3985000000000000000001' } as const;

export interface Program { bytes: Buffer; sha: string }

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
  store: [0x36, 0x02, 0x00],
  f64store: [0x39, 0x03, 0x00],
  block: [0x02, 0x40], loop: [0x03, 0x40], end: [0x0b],
  brIf: (d: number): number[] => [0x0d, ...uleb(d)],
  br: (d: number): number[] => [0x0c, ...uleb(d)],
  add: [0x6a], sub: [0x6b], mul: [0x6c], shl: [0x74], geU: [0x4f], f64add: [0xa0],
} as const;

function logicModule(init: number[], step: { locals: number; body: number[] }): Program {
  const body = (locals: number, code: number[]): number[] => { const b = [...(locals ? [0x01, ...uleb(locals), 0x7f] : [0x00]), ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...op.i32(0), 0x0b], [0x7f, 0x00, ...op.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...nameOf('memory'), 0x02, 0x00], [...nameOf('reads_at'), 0x03, 0x00], [...nameOf('writes_at'), 0x03, 0x01], [...nameOf('init'), 0x00, 0x00], [...nameOf('step'), 0x00, 0x01]])),
    ...section(10, vec([body(0, init), body(step.locals, step.body)])),
  ]);
  return { bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

export const WRITES_AT = 4096;
const HP_AT = WRITES_AT;
const OWNER_AT = HP_AT + 8 * PLAYERS;
const POS_AT = OWNER_AT + 4 * PLAYERS;
const TAG_AT = POS_AT + 24 * PLAYERS;
export const HP = 100;
export const LANE = 10;
const TAG_BASE = 8_000_000_000_000;
export const tagOf = (player: number): number => TAG_BASE + player * 1_000_000;
export const startOf = (player: number): [number, number, number] => [0, 0, LANE * (player - 1)];

export function walkProgram(): Program {
  const init: number[] = [];
  for (let i = 0; i < PLAYERS; i++) {
    init.push(...op.i32(HP_AT + 8 * i), ...op.f64(HP), ...op.f64store);
    init.push(...op.i32(OWNER_AT + 4 * i), ...op.i32(i + 1), ...op.store);
    startOf(i + 1).forEach((c, axis) => init.push(...op.i32(POS_AT + 24 * i + 8 * axis), ...op.f64(c), ...op.f64store));
    init.push(...op.i32(TAG_AT + 8 * i), ...op.f64(tagOf(i + 1)), ...op.f64store);
  }
  const [n, e, at] = [1, 2, 3];
  const step = [
    ...op.i32(0), ...op.load(), ...op.set(n),
    ...op.block, ...op.loop,
    ...op.get(e), ...op.get(n), ...op.geU, ...op.brIf(1),
    ...op.get(e), ...op.i32(4), ...op.shl, ...op.load(8), ...op.i32(1), ...op.sub, ...op.i32(24), ...op.mul, ...op.i32(POS_AT), ...op.add, ...op.set(at),
    ...op.get(at), ...op.get(at), ...op.f64load(), ...op.get(e), ...op.i32(4), ...op.shl, ...op.f64load(16), ...op.f64add, ...op.f64store,
    ...op.get(e), ...op.i32(1), ...op.add, ...op.set(e),
    ...op.br(0),
    ...op.end, ...op.end,
  ];
  return logicModule(init, { locals: 3, body: step });
}

export interface Piece { id: string; doc: JsonObject; program: Program }

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #3985 acceptance tests.' };

export function arenaPiece(): Piece {
  const program = walkProgram();
  const server: JsonObject = {
    host: HOST, max_players: 32, step_rate: RATE, snapshot_rate: SNAPSHOT_RATE, auth: 'token', auth_timeout: 5, join_in_progress: true, delta_window: DELTA_WINDOW,
  };
  const writes: JsonObject = { hp: { type: 'f64', count: PLAYERS }, owner: { type: 'i32', count: PLAYERS }, pos: { type: 'vec3', count: PLAYERS }, tag: { type: 'f64', count: PLAYERS } };
  const doc: JsonObject = {
    format: 1, id: DOC.arena, profile: 'scene', title: 'A 16-player walking arena', description: 'A 16-player walking arena: a piece the #3985 acceptance tests serve.', size: [640, 360], camera: 'cam', seed: 3985,
    transport: { span: '120s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', input: '^1', logic: '^1', net: '^1' } },
    controls: { [CONTROL]: { kind: 'slider', class: 'document', label: 'Move', role: 'slider', range: [-8, 8], default: 0, increment: 1 } },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a0000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 12], target: [0, 0.5, 0], fov: 40 } },
      block: { id: 'block', name: 'block', order: 'a0001', kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] } },
      [LOGIC]: { id: LOGIC, name: LOGIC, order: 'a0002', kind: 'logic@1', params: { program: program.sha, step_rate: RATE, reads: [CONTROL], writes } },
      [SERVER_ITEM]: { id: SERVER_ITEM, name: SERVER_ITEM, order: 'a9000', kind: 'net.server@1', params: server },
    },
    assets: { [`${LOGIC}_program`]: { sha256: program.sha, license: LICENSE } },
  };
  return { id: DOC.arena, doc, program };
}

export interface Link { rtt_ms: number; loss: number; seed: number }
export interface DropRun { from: number; count: number }
export interface Peer extends BasePeer { link?: Link; drop_snapshots?: DropRun }

export const RTT_MS = 80;
export const LOSS = 0.05;
export const rttSteps = (rttMs: number): number => Math.ceil((rttMs * RATE) / 1000);
export const SETTLE = rttSteps(RTT_MS) + 2 * INTERVAL;

export const moveValue = (step: number): number => 1 + (Math.floor(step / 2) % 8);
export function walking(from: number, to: number, every = 2): Play[] {
  const out: Play[] = [];
  for (let s = from; s < to; s++) if (s % every === 0) out.push({ step: s, control: CONTROL, value: moveValue(s) });
  return out;
}

export const seated = (peer: number, o: Partial<Peer> = {}): Peer => ({ peer, token: TOKEN, auth_at: 0, join_step: 0, ...o });
