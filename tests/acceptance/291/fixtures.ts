import { createHash } from 'node:crypto';
import type { JsonObject } from './helpers.ts';

export interface Program { name: string; bytes: Buffer; sha: string }

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = BigInt(n | 0);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && !(b & 0x40)) || (v === -1n && (b & 0x40))) { o.push(b); return o; }
    o.push(b | 0x80);
  }
};
const f64bytes = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [...b]; };
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const I = {
  get: (l: number): number[] => [0x20, ...uleb(l)],
  set: (l: number): number[] => [0x21, ...uleb(l)],
  i32: (n: number): number[] => [0x41, ...sleb(n)],
  i64: (n: number): number[] => [0x42, ...sleb(n)],
  f64: (x: number): number[] => [0x44, ...f64bytes(x)],
  load: (offset = 0): number[] => [0x28, 0x02, ...uleb(offset)],
  store: (offset = 0): number[] => [0x36, 0x02, ...uleb(offset)],
  f64load: (offset = 0): number[] => [0x2b, 0x03, ...uleb(offset)],
  f64store: (offset = 0): number[] => [0x39, 0x03, ...uleb(offset)],
  block: [0x02, 0x40], loop: [0x03, 0x40], if: [0x04, 0x40], end: [0x0b],
  br: (d: number): number[] => [0x0c, ...uleb(d)],
  brIf: (d: number): number[] => [0x0d, ...uleb(d)],
  add: [0x6a], mul: [0x6c], eq: [0x46], eqz: [0x45], ltU: [0x49], gtU: [0x4b], geU: [0x4f], i64geS: [0x59], fadd: [0xa0],
} as const;
const code = (...parts: (readonly number[])[]): number[] => parts.flatMap((p) => [...p]);

export const WRITES_AT = 16384;
export const ENTRY_BYTES = 24;
export const MOST_ENTRIES = 16;
export const TAG = { action: 0, release: 3, lockEnd: 4 } as const;
export const ACTIONS_HELD = 4;
export const STEP_METRES = 0.1;

type Kind = 'i32' | 'vec2';
interface Array_ { name: string; type: Kind; count: number }
const BASE_WRITES: Array_[] = [
  { name: 'body', type: 'vec2', count: 1 },
  { name: 'count', type: 'i32', count: 1 },
  { name: 'held', type: 'i32', count: ACTIONS_HELD },
  { name: 'paused', type: 'i32', count: 1 },
  { name: 'read', type: 'i32', count: 4 },
  { name: 'ticks', type: 'i32', count: 1 },
];
const sizeOf = (a: Array_): number => Math.ceil((a.type === 'vec2' ? 16 : 4) * a.count / 8) * 8;
function laidOut(list: Array_[]): Record<string, number> {
  const at: Record<string, number> = {};
  let next = WRITES_AT;
  for (const a of list) { at[a.name] = next; next += sizeOf(a); }
  return at;
}

export function rulesProgram(modeFrom: number | null = null): { program: Program; writes: JsonObject } {
  const list = (modeFrom === null ? [...BASE_WRITES] : [...BASE_WRITES, { name: 'mode', type: 'i32' as Kind, count: 1 }]).sort((x, y) => (x.name < y.name ? -1 : 1));
  const at = laidOut(list);
  const [K, N, E, A, T, X] = [0, 1, 2, 3, 4, 5];
  const at_ = (n: string): number => at[n]!;
  const setHeld = (v: number): number[] => code(I.get(X), I.i32(ACTIONS_HELD), I.ltU, I.if, I.get(X), I.i32(4), I.mul, I.i32(at_('held')), I.add, I.i32(v), I.store(0), I.end);
  const step = code(
    ...(modeFrom === null ? [] : [code(I.i32(at_('mode')), I.get(K), I.i64(modeFrom), I.i64geS, I.store(0))]),
    I.i32(0), I.load(0), I.set(N),
    I.get(N), I.i32(MOST_ENTRIES), I.gtU, I.if, I.i32(MOST_ENTRIES), I.set(N), I.end,
    I.i32(at_('count')), I.get(N), I.store(0),
    ...[0, 4, 8, 12].map((o) => code(I.i32(at_('read') + o), I.i32(0), I.store(0))),
    I.i32(0), I.set(E),
    I.block, I.loop,
    I.get(E), I.get(N), I.geU, I.brIf(1),
    I.get(E), I.i32(ENTRY_BYTES), I.mul, I.i32(16), I.add, I.set(A),
    I.get(A), I.load(0), I.set(T),
    I.get(A), I.load(4), I.set(X),
    ...[0, 4, 8, 12].map((o) => code(I.i32(at_('read') + o), I.get(A), I.load(o), I.store(0))),
    I.get(T), I.i32(TAG.action), I.eq, I.if, setHeld(1), I.end,
    I.get(T), I.i32(TAG.release), I.eq, I.if, setHeld(0), I.end,
    I.get(T), I.i32(TAG.lockEnd), I.eq, I.if, I.i32(at_('paused')), I.i32(1), I.store(0), I.end,
    I.get(E), I.i32(1), I.add, I.set(E),
    I.br(0),
    I.end, I.end,
    I.i32(at_('paused')), I.load(0), I.eqz, I.if, I.i32(at_('ticks')), I.i32(at_('ticks')), I.load(0), I.i32(1), I.add, I.store(0), I.end,
    I.i32(at_('held')), I.load(0), I.if, I.i32(at_('body')), I.i32(at_('body')), I.f64load(0), I.f64(STEP_METRES), I.fadd, I.f64store(0), I.end,
  );
  const body = (locals: number[], b: number[]): number[] => { const f = [...locals, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...I.i32(0), 0x0b], [0x7f, 0x00, ...I.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([0x00], []), body([0x01, 0x05, 0x7f], step)])),
  ]);
  const writes = Object.fromEntries(list.map((a) => [a.name, { type: a.type, count: a.count }]));
  return { program: { name: modeFrom === null ? 'rules' : `rules_mode_${modeFrom}`, bytes, sha: createHash('sha256').update(bytes).digest('hex') }, writes };
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #291 acceptance tests.' };
export const SEED = 291;
export const RELAY = 'https://relay.test/291';
export const DELAY = 2;
export const WINDOW_STEPS = 8;

function ordered(items: Record<string, JsonObject>): JsonObject {
  return Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
}
const rulesItem = (program: Program, writes: JsonObject): JsonObject => ({ kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: ['moves'], writes } });
const moves = (fields: JsonObject): JsonObject => ({ kind: 'actions', class: 'document', label: 'Moves', role: 'application', ...fields });

export interface Piece { document: JsonObject; programs: Program[] }
interface Shape { id: string; controls: JsonObject; scene?: boolean; modeFrom?: number; span?: string; net?: boolean }
function piece(s: Shape): Piece {
  const { program, writes } = rulesProgram(s.modeFrom ?? null);
  const items: Record<string, JsonObject> = s.scene
    ? {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 6], target: [0, 1, 0], fov: 50, near: 0.1, far: 500 } },
      floor: { kind: 'plate@1', params: { grid: [1, 1], size: [200, 200] } },
    }
    : {
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [240, 120, 0], view_width: 480 } },
      floor: { kind: 'rect@1', role: 'part', params: { box: [40, 160, 400, 40], paint: { fill: { role: 'muted' } } } },
    };
  items['rules'] = rulesItem(program, writes);
  if (s.net) items['match'] = { kind: 'net@1', params: { relay: RELAY, players: 2, step_rate: 60, delay: DELAY, window: WINDOW_STEPS, hash_every: 1 } };
  return {
    programs: [program],
    document: {
      format: 1, id: s.id, profile: s.scene ? 'scene' : 'figure', title: `#291 ${s.id}`, description: `The #291 acceptance tests' document ${s.id}.`, size: [480, 240], seed: SEED, camera: 'cam',
      transport: { span: s.span ?? '12s', frame_rate: [60, 1] },
      requires: { modules: { ...(s.scene ? { scene3d: '^1' } : {}), input: '^1', logic: '^1', ...(s.net ? { net: '^1' } : {}) } },
      ...(s.scene ? { budget: { class: 'work_product' } } : {}),
      items: ordered(items),
      assets: { rules_program: { sha256: program.sha, license: LICENSE } },
      controls: s.controls,
    },
  };
}

export const WALK = 0;
export const walkPiece = (span = '12s'): Piece => piece({ id: 'walk', span, controls: { moves: moves({ actions: { walk: { keys: ['KeyW'], release: true } }, contexts: { play: ['walk'] } }) } });

export const NORTH = 0;
export const UP = 1;
export const MODE_FROM = 150;
export const contextPiece = (): Piece => piece({
  id: 'contexts', modeFrom: MODE_FROM,
  controls: { moves: moves({ actions: { north: { keys: ['KeyW'], release: true }, up: { keys: ['KeyW'], release: true } }, contexts: { walk: ['north'], menu: ['up'] }, context: 'rules.mode' }) },
});

export const FIRE = 0;
export const CLOSE = 1;
export const lockPiece = (): Piece => piece({
  id: 'lock', scene: true,
  controls: { moves: moves({ actions: { fire: { keys: ['KeyF'], release: true }, close: { keys: ['Escape'], release: true } }, contexts: { play: ['fire', 'close'] }, look: { buttons: ['primary'], lock_end: true } }) },
});
export const focusPiece = (): Piece => piece({
  id: 'focus', scene: true,
  controls: {
    moves: moves({ actions: { fire: { keys: ['KeyF'], release: true } }, contexts: { play: ['fire'] } }),
    aim: { kind: 'point', class: 'document', label: 'Aim', role: 'application', on: { plane: { y: 0 } } },
  },
});
export const matchPiece = (): Piece => piece({ id: 'match', net: true, controls: { moves: moves({ actions: { walk: { keys: ['KeyW'], release: true } }, contexts: { play: ['walk'] } }) } });
