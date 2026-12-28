import { createHash } from 'node:crypto';
import { TOKEN, type Peer } from '../3983/fixtures.ts';
import type { JsonObject, JsonValue } from '../549/fixtures.ts';

export { TOKEN };
export type { JsonObject, JsonValue, Peer };

export const RATE = 60;
export const HOST = 'https://server.test/3984';
export const SERVER_ITEM = 'server';
export const WRITES_AT = 4096;

export const DOC = {
  cards: '01JB3984000000000000000001',
  arena: '01JB3984000000000000000002',
  fog: '01JB3984000000000000000003',
} as const;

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
  step: [0x20, 0x00],
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  i64: (n: number): number[] => [0x42, ...sleb(n)],
  f64: (v: number): number[] => [0x44, ...f64le(v)],
  store: [0x36, 0x02, 0x00],
  f64store: [0x39, 0x03, 0x00],
  add: [0x6a], shl: [0x74], wrap: [0xa7], i64remU: [0x82], i64sub: [0x7d], i64geS: [0x59],
  toF64: [0xb9], f64add: [0xa0], f64sub: [0xa1], f64mul: [0xa2],
  if: [0x04, 0x40], end: [0x0b],
} as const;

const storeI32 = (at: number, value: number): number[] => [...op.i32(at), ...op.i32(value), ...op.store];
const storeF64 = (at: number, value: number): number[] => [...op.i32(at), ...op.f64(value), ...op.f64store];
const basePlusStep = (base: number): number[] => [...op.f64(base), ...op.step, ...op.toF64, ...op.f64add];
const storeTagged = (at: number, base: number): number[] => [...op.i32(at), ...basePlusStep(base), ...op.f64store];

function logicModule(init: number[], step: number[]): Program {
  const body = (code: number[]): number[] => { const b = [0x00, ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...op.i32(0), 0x0b], [0x7f, 0x00, ...op.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...nameOf('memory'), 0x02, 0x00], [...nameOf('reads_at'), 0x03, 0x00], [...nameOf('writes_at'), 0x03, 0x01], [...nameOf('init'), 0x00, 0x00], [...nameOf('step'), 0x00, 0x01]])),
    ...section(10, vec([body(init), body(step)])),
  ]);
  return { bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}

export const CARD_PLAYERS = 4;
export const HAND = 5;
export const CARD_STEPS = 1000;
export const CARDS_PATH = 'hand.cards';
const CARD_BASE = 5_000_000_000_000;
export const cardId = (owner: number, step: number): number => CARD_BASE + owner * 1_000_000 + step;
const CARDS_AT = WRITES_AT;
const CARD_OWNERS_AT = CARDS_AT + 8 * CARD_PLAYERS * HAND;

export function cardsProgram(): Program {
  const init: number[] = [];
  for (let i = 0; i < CARD_PLAYERS * HAND; i++) init.push(...storeI32(CARD_OWNERS_AT + 4 * i, Math.floor(i / HAND) + 1));
  const step: number[] = [];
  for (let owner = 1; owner <= CARD_PLAYERS; owner++) {
    step.push(...op.step, ...op.i64(HAND), ...op.i64remU, ...op.wrap, ...op.i32(3), ...op.shl, ...op.i32(CARDS_AT + 8 * (owner - 1) * HAND), ...op.add);
    step.push(...basePlusStep(cardId(owner, 0)), ...op.f64store);
  }
  return logicModule(init, step);
}

export const ARENA_PLAYERS = 16;
export const ARENA_STEPS = 240;
export const RADIUS = 50;
export const CELL_SIZE = 25;
export const MOVER = 2;
export const MOVES_FROM = 120;
export const SPEED = 0.875;
export const CROSSING_STEP = 154;
const BEACON_BASE = 6_000_000_000_000;
export const beaconOf = (player: number, step: number): number => BEACON_BASE + player * 1_000_000 + step;
const RING: [number, number, number][] = [
  [-80, 0, 0], [0, 0, 80], [0, 0, -80], [48, 0, 64], [48, 0, -64], [-48, 0, 64], [-48, 0, -64],
  [64, 0, 48], [64, 0, -48], [-64, 0, 48], [-64, 0, -48], [80, 0, 0],
];
export const STATIONS: [number, number, number][] = [[0, 0, 0], [80, 0, 0], ...Array.from({ length: ARENA_PLAYERS - 2 }, (_, k) => RING[k % RING.length]!)];
export const moverX = (step: number): number => (step < MOVES_FROM ? 80 : 80 - SPEED * (step - MOVES_FROM + 1));
const BEACONS_AT = WRITES_AT;
const ARENA_OWNERS_AT = BEACONS_AT + 8 * ARENA_PLAYERS;
const POS_AT = ARENA_OWNERS_AT + 4 * ARENA_PLAYERS;

export function arenaProgram(): Program {
  const init: number[] = [];
  STATIONS.forEach((p, i) => {
    init.push(...storeI32(ARENA_OWNERS_AT + 4 * i, i + 1));
    p.forEach((c, axis) => init.push(...storeF64(POS_AT + 24 * i + 8 * axis, c)));
  });
  const step: number[] = [];
  for (let i = 0; i < ARENA_PLAYERS; i++) step.push(...storeTagged(BEACONS_AT + 8 * i, beaconOf(i + 1, 0)));
  step.push(
    ...op.step, ...op.i64(MOVES_FROM), ...op.i64geS, ...op.if,
    ...op.i32(POS_AT + 24 * (MOVER - 1)), ...op.f64(80), ...op.step, ...op.i64(MOVES_FROM - 1), ...op.i64sub, ...op.toF64, ...op.f64(SPEED), ...op.f64mul, ...op.f64sub, ...op.f64store,
    ...op.end,
  );
  return logicModule(init, step);
}

export const FOG_PLAYERS = 4;
export const FOG_STEPS = 240;
export const FOG_PATH = 'fog.seen';
export const TEAM_OF_PLAYER = [1, 1, 2, 2];
export const CELLS_PER_TEAM = 4;
export const teamOfCell = (index: number): number => Math.floor(index / CELLS_PER_TEAM) + 1;
const SEEN_BASE = 7_000_000_000_000;
export const seenId = (index: number, step: number): number => SEEN_BASE + (index + 1) * 1_000_000 + step;
const PLAYER_TEAMS_AT = WRITES_AT;
const SEEN_AT = PLAYER_TEAMS_AT + 4 * FOG_PLAYERS;
const CELL_TEAMS_AT = SEEN_AT + 8 * 2 * CELLS_PER_TEAM;

export function fogProgram(): Program {
  const init: number[] = [];
  TEAM_OF_PLAYER.forEach((t, i) => init.push(...storeI32(PLAYER_TEAMS_AT + 4 * i, t)));
  for (let i = 0; i < 2 * CELLS_PER_TEAM; i++) init.push(...storeI32(CELL_TEAMS_AT + 4 * i, teamOfCell(i)));
  const step: number[] = [];
  for (let i = 0; i < 2 * CELLS_PER_TEAM; i++) step.push(...storeTagged(SEEN_AT + 8 * i, seenId(i, 0)));
  return logicModule(init, step);
}

export type Scope = 'all' | 'owner' | 'team' | 'spatial';
export interface Piece { id: string; doc: JsonObject; program: Program }

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #3984 acceptance tests.' };

function serverPiece(id: string, title: string, logic: string, program: Program, writes: JsonObject, visibility: Record<string, Scope>, interest?: { cell_size: number; radius: number }): Piece {
  const server: JsonObject = {
    host: HOST, max_players: 32, step_rate: RATE, snapshot_rate: RATE, auth: 'token', auth_timeout: 5, join_in_progress: true,
    visibility, ...(interest ? { interest } : {}),
  };
  const doc: JsonObject = {
    format: 1, id, profile: 'scene', title, description: `${title}: a piece the #3984 acceptance tests serve.`, size: [640, 360], camera: 'cam', seed: 3984,
    transport: { span: '30s', frame_rate: [60, 1] },
    requires: { modules: { scene3d: '^1', logic: '^1', net: '^1' } },
    items: {
      cam: { id: 'cam', name: 'cam', order: 'a0000', kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 12], target: [0, 0.5, 0], fov: 40 } },
      block: { id: 'block', name: 'block', order: 'a0001', kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] } },
      [logic]: { id: logic, name: logic, order: 'a0002', kind: 'logic@1', params: { program: program.sha, step_rate: RATE, writes } },
      [SERVER_ITEM]: { id: SERVER_ITEM, name: SERVER_ITEM, order: 'a9000', kind: 'net.server@1', params: server },
    },
    assets: { [`${logic}_program`]: { sha256: program.sha, license: LICENSE } },
  };
  return { id, doc, program };
}

export const cardsPiece = (): Piece => serverPiece(DOC.cards, 'Four secret hands', 'hand', cardsProgram(),
  { cards: { type: 'f64', count: CARD_PLAYERS * HAND }, owner: { type: 'i32', count: CARD_PLAYERS * HAND } },
  { [CARDS_PATH]: 'owner', 'hand.owner': 'all' });

export const arenaPiece = (): Piece => serverPiece(DOC.arena, 'A 16-player arena', 'arena', arenaProgram(),
  { beacon: { type: 'f64', count: ARENA_PLAYERS }, owner: { type: 'i32', count: ARENA_PLAYERS }, pos: { type: 'vec3', count: ARENA_PLAYERS } },
  { 'arena.beacon': 'spatial', 'arena.pos': 'spatial', 'arena.owner': 'all' }, { cell_size: CELL_SIZE, radius: RADIUS });

export const fogPiece = (): Piece => serverPiece(DOC.fog, 'Two teams under fog', 'fog', fogProgram(),
  { player_team: { type: 'i32', count: FOG_PLAYERS }, seen: { type: 'f64', count: 2 * CELLS_PER_TEAM }, team: { type: 'i32', count: 2 * CELLS_PER_TEAM } },
  { [FOG_PATH]: 'team', 'fog.team': 'all', 'fog.player_team': 'all' });

export const seatedPeers = (n: number): Peer[] => Array.from({ length: n }, (_, k) => ({ peer: k + 1, token: TOKEN, auth_at: 0, join_step: 0 }));
