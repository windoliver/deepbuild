import { createHash } from 'node:crypto';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');

export const FLICKS = 705_600_000;
export const RATE = 60;
export const STEP = FLICKS / RATE;
export const DELAY = 2;
export const WINDOW = 8;
export const HASH_EVERY = 60;
export const LIVE_TIMEOUT_S = 120;
export const SEATS = 8;
export const PEOPLE = 2;
export const WEB_PLAYER = 2;
export const HIDE_AT = 1200;
export const HIDDEN_S = 20;
export const OWED = HIDDEN_S * RATE;
export const STEPS = 3600;
export const FRAME_CPU_MS = 4;
export const LOGIC = 'rules';
export const NET = 'match';
export const STATE = { left: 1, absent: 2, back: 3 } as const;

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
  load: (offset = 0): number[] => [0x28, 0x02, ...uleb(offset)],
  store: (offset = 0): number[] => [0x36, 0x02, ...uleb(offset)],
  f64load: (offset = 0): number[] => [0x2b, 0x03, ...uleb(offset)],
  f64store: (offset = 0): number[] => [0x39, 0x03, ...uleb(offset)],
  block: [0x02, 0x40], loop: [0x03, 0x40], if: [0x04, 0x40], else: [0x05], end: [0x0b],
  br: (d: number): number[] => [0x0c, ...uleb(d)],
  brIf: (d: number): number[] => [0x0d, ...uleb(d)],
  eqz: [0x45], eq: [0x46], ltU: [0x49], geU: [0x4f],
  add: [0x6a], sub: [0x6b], mul: [0x6c], and: [0x71], shl: [0x74],
  fadd: [0xa0], fsub: [0xa1], fmul: [0xa2], fmin: [0xa4], fmax: [0xa5],
  truncS: [0xaa], convertS: [0xb7], select: [0x1b],
} as const;
const code = (...parts: (readonly number[])[]): number[] => parts.flatMap((p) => [...p]);

export interface Program { bytes: Buffer; sha: string }

const SLOT = 264;
const SEATS_AT = 0;
const AIM_AT = SLOT;
const WRITES_AT = 4096;
const EMA = WRITES_AT;
const GONE = WRITES_AT + 64;
const OWNER = WRITES_AT + 96;
const POS = WRITES_AT + 128;
const TALLY = WRITES_AT + 192;
const GOAL = 8192;
const WRITES: JsonObject = {
  ema: { type: 'f64', count: SEATS }, gone: { type: 'i32', count: SEATS }, owner: { type: 'i32', count: SEATS }, pos: { type: 'f64', count: SEATS }, tally: { type: 'i32' },
};

const [N, E, Q, S, ST, V, X] = [1, 2, 3, 4, 6, 7, 8];
const at4 = (base: number, idx: readonly number[]): number[] => code(I.i32(base), idx, I.i32(2), I.shl, I.add);
const at8 = (base: number, idx: readonly number[]): number[] => code(I.i32(base), idx, I.i32(3), I.shl, I.add);
const qIndex = code(I.get(Q), I.i32(1), I.sub);
const eachRow = (slot: number, body: readonly number[]): number[] => code(
  I.i32(slot), I.load(0), I.set(N), I.i32(0), I.set(E),
  I.block, I.loop,
  I.get(E), I.get(N), I.geU, I.brIf(1),
  body,
  I.get(E), I.i32(1), I.add, I.set(E),
  I.br(0),
  I.end, I.end,
);
const rowAt = (slot: number): number[] => code(I.i32(slot), I.get(E), I.i32(4), I.shl, I.add);
const eachSeat = (body: readonly number[]): number[] => code(
  I.i32(0), I.set(S),
  I.block, I.loop,
  I.get(S), I.i32(SEATS), I.geU, I.brIf(1),
  body,
  I.get(S), I.i32(1), I.add, I.set(S),
  I.br(0),
  I.end, I.end,
);
const home = code(I.get(S), I.convertS, I.f64(2), I.fmul, I.f64(-7), I.fadd);

export function rulesProgram(): Program {
  const fold = (x: readonly number[]): number[] => code(I.i32(TALLY), I.i32(TALLY), I.load(0), I.i32(31), I.mul, x, I.add, I.store(0));
  const seatRow = code(
    rowAt(SEATS_AT), I.load(8), I.set(Q),
    rowAt(SEATS_AT), I.load(12), I.set(ST),
    fold(code(I.get(Q), I.i32(100), I.mul, I.get(ST), I.add)),
    qIndex, I.i32(SEATS), I.ltU, I.if,
    I.get(ST), I.i32(STATE.back), I.eq, I.if,
    at4(GONE, qIndex), I.load(0), I.i32(STATE.absent), I.eq, I.if,
    at4(OWNER, qIndex), I.get(Q), I.store(0),
    at4(GONE, qIndex), I.i32(0), I.store(0),
    I.end,
    I.else,
    at4(GONE, qIndex), I.get(ST), I.store(0),
    at4(OWNER, qIndex), I.load(0), I.get(Q), I.eq, I.if,
    at4(OWNER, qIndex), I.i32(0), I.store(0),
    I.end,
    I.end,
    I.end,
  );
  const aimRow = code(
    rowAt(AIM_AT), I.load(8), I.set(Q),
    rowAt(AIM_AT), I.f64load(16), I.set(V),
    fold(code(I.get(Q), I.i32(1000), I.mul, I.get(V), I.f64(2), I.fmul, I.truncS, I.add, I.i32(17), I.add)),
    eachSeat(code(
      at4(OWNER, I.get(S)), I.load(0), I.get(Q), I.eq, I.if,
      at8(GOAL, I.get(S)), I.get(V), I.f64store(0),
      I.end,
    )),
  );
  const bots = eachSeat(code(
    at4(OWNER, I.get(S)), I.load(0), I.eqz, I.if,
    at8(GOAL, I.get(S)),
    I.i32(POS), I.get(S), I.i32(4), I.add, I.i32(7), I.and, I.i32(3), I.shl, I.add, I.f64load(0), I.f64(-0.75), I.fmul,
    I.get(S), I.convertS, I.f64(0.5), I.fmul, I.f64(-1.75), I.fadd, I.fadd,
    I.f64(-8), I.fmax, I.f64(8), I.fmin,
    I.f64store(0),
    I.end,
  ));
  const move = eachSeat(code(
    at8(GOAL, I.get(S)), I.f64load(0), at8(POS, I.get(S)), I.f64load(0), I.fsub,
    I.f64(-0.25), I.fmax, I.f64(0.25), I.fmin, I.set(X),
    at8(POS, I.get(S)), at8(POS, I.get(S)), I.f64load(0), I.get(X), I.fadd, I.f64store(0),
    at8(EMA, I.get(S)), at8(EMA, I.get(S)), I.f64load(0), I.f64(0.999), I.fmul, at8(POS, I.get(S)), I.f64load(0), I.f64(0.001), I.fmul, I.fadd, I.f64store(0),
  ));
  const step = code(eachRow(SEATS_AT, seatRow), eachRow(AIM_AT, aimRow), bots, move);
  const init = eachSeat(code(
    at4(OWNER, I.get(S)), I.get(S), I.i32(1), I.add, I.i32(0), I.get(S), I.i32(PEOPLE), I.ltU, I.select, I.store(0),
    at8(GOAL, I.get(S)), home, I.f64store(0),
    at8(POS, I.get(S)), home, I.f64store(0),
    at8(EMA, I.get(S)), home, I.f64store(0),
  ));
  const body = (locals: number[], b: number[]): number[] => { const f = [...locals, ...b, 0x0b]; return [...uleb(f.length), ...f]; };
  const locals = [0x02, 0x06, 0x7f, 0x02, 0x7c];
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...I.i32(0), 0x0b], [0x7f, 0x00, ...I.i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body(locals, init), body(locals, step)])),
  ]);
  return { bytes, sha: sha256(bytes) };
}

export interface Play { step: number; control: string; value: number }

const AIMS = [-6, -3.5, -1, 0.5, 2, 4.5, 7, -7.5, 3, -2.5, 6, -4, 1.5, -5.5, 5, 0];
export function aimPlays(seed: number, steps: number): Play[] {
  let a = seed >>> 0;
  const draw = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: Play[] = [];
  for (let g = 0; g + DELAY < steps; g += 10) out.push({ step: g, control: 'aim', value: AIMS[Math.floor(draw() * AIMS.length)]! });
  return out;
}

export const DOC_ID = '01JB277R000000000000004688';
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #277 acceptance tests.' };

export interface Piece { doc: JsonObject; program: Program }
export function eightSeatPiece(relay: string): Piece {
  const program = rulesProgram();
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 30, 26], target: [0, 0, 0], fov: 50 } },
    table: { kind: 'mark.box@1', params: { size: [40, 0.2, 22] }, at: { pos: [0, -0.1, 0] } },
    [LOGIC]: { kind: 'logic@1', params: { program: program.sha, step_rate: RATE, reads: ['net.seats', 'aim'], writes: WRITES, checkpoint: { every: 60 } } },
    [NET]: { kind: 'net@1', params: { relay, players: PEOPLE, step_rate: RATE, delay: DELAY, window: WINDOW, hash_every: HASH_EVERY, timeout: LIVE_TIMEOUT_S } }, // deadline: the match's silence timeout, long so a loaded machine never turns a slow copy into a leave
  };
  const withIds: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: `a${String(k++).padStart(4, '0')}`, ...item };
  return {
    program,
    doc: {
      format: 1, id: DOC_ID, profile: 'scene', title: 'An eight-seat arena', description: 'A piece the #277 acceptance tests play.', size: [640, 360], camera: 'cam', seed: 277,
      transport: { span: '600s', frame_rate: [60, 1] },
      requires: { modules: { scene3d: '^1', input: '^1', logic: '^1', net: '^1' } },
      budget: { class: 'showpiece' },
      controls: { aim: { kind: 'slider', class: 'document', label: 'Aim', role: 'slider', range: [-8, 8], default: 0, increment: 0.5 } },
      assets: { rules_program: { sha256: program.sha, license: LICENSE } },
      items: withIds,
    },
  };
}
