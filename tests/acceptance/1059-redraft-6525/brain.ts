import { RUN_SPEED, WALK_SPEED } from './character.ts';

export const LOGIC = 'brain';
export const ARRAYS = { speed: `${LOGIC}.speed`, state: `${LOGIC}.state`, occurrences: `${LOGIC}.occurrences` } as const;
export const ATTACK_KIND = 'attack';
export const STEP_RATE = 60;
export const STATES = { idle: 0, move: 1, jump: 2 } as const;
export const STEPS = { walk: 120, speedUp: 180, running: 240, jump: 300, idleAgain: 360, attack: 400, end: 480 } as const;

const WRITES_AT = 4096;
const EMITS_AT = 8192;
const AT = { speed: WRITES_AT, state: WRITES_AT + 8 } as const;
const SPEED_SLOPE = (RUN_SPEED - WALK_SPEED) / (STEPS.running - STEPS.speedUp);

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = n | 0;
  for (;;) { const b = v & 0x7f; v >>= 7; if ((v === 0 && !(b & 0x40)) || (v === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const f64 = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [0x44, ...b]; };
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const i64 = (n: number): number[] => [0x42, ...sleb(n)];
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const body = (code: number[]): number[] => { const f = [...vec([]), ...code, 0x0b]; return [...uleb(f.length), ...f]; };

const K = [0x20, 0x00];
const before = (step: number): number[] => [...K, ...i64(step), 0x53];
const SELECT = 0x1b;
const STORE_I32 = [0x36, 0x02, 0x00];
const STORE_F64 = [0x39, 0x03, 0x00];
const [F64_ADD, F64_SUB, F64_MUL, F64_MIN, F64_MAX, F64_OF_I64] = [0xa0, 0xa1, 0xa2, 0xa4, 0xa5, 0xb9];

function stepCode(): number[] {
  const state = [
    ...i32(AT.state),
    ...i32(STATES.idle), ...i32(STATES.move), ...i32(STATES.jump), ...i32(STATES.idle),
    ...before(STEPS.idleAgain), SELECT, ...before(STEPS.jump), SELECT, ...before(STEPS.walk), SELECT,
    ...STORE_I32,
  ];
  const speed = [
    ...i32(AT.speed),
    ...K, F64_OF_I64, ...f64(STEPS.speedUp), F64_SUB, ...f64(SPEED_SLOPE), F64_MUL, ...f64(WALK_SPEED), F64_ADD,
    ...f64(WALK_SPEED), F64_MAX, ...f64(RUN_SPEED), F64_MIN,
    ...STORE_F64,
  ];
  const attack = [
    ...i32(EMITS_AT), ...i32(0), ...STORE_I32,
    ...K, ...i64(STEPS.attack), 0x51, 0x04, 0x40,
    ...i32(EMITS_AT + 4), ...i32(1), ...STORE_I32,
    ...i32(EMITS_AT + 8), ...i32(0), ...STORE_I32,
    ...i32(EMITS_AT), ...i32(1), ...STORE_I32,
    0x0b,
  ];
  return [...state, ...speed, ...attack];
}

export function brainProgram(): Buffer {
  const global = (v: number): number[] => [0x7f, 0x00, ...i32(v), 0x0b];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([global(0), global(WRITES_AT), global(EMITS_AT)])),
    ...section(7, vec([
      [...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('emits_at'), 0x03, 0x02],
      [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01],
    ])),
    ...section(10, vec([body([]), body(stepCode())])),
  ]);
}

export const brainItem = (sha: string): { kind: string; params: { [key: string]: unknown } } => ({
  kind: 'logic@1',
  params: {
    program: sha, step_rate: STEP_RATE,
    writes: { speed: { type: 'f64', interpolate: 'linear' }, state: { type: 'i32' } },
    emits: { [ATTACK_KIND]: { fields: {} } },
  },
});
