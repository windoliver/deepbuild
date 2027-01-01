export const LOGIC = 'brain';
export const ARRAYS = { speed: `${LOGIC}.speed`, state: `${LOGIC}.state`, occurrences: `${LOGIC}.occurrences` } as const;
export const ATTACK_KIND = 'attack';
export const STEP_RATE = 60;

export const STATE = { idle: 0, moving: 1, jump: 2 } as const;
export const STEPS = { walkFrom: 120, rampFrom: 240, runFrom: 270, jumpFrom: 360, idleAgainFrom: 480, attackAt: 500, end: 600 } as const;
export const SPEEDS = { walk: 1.4, run: 2.8 } as const;

const READS_AT = 0;
const WRITES_AT = 4096;
const EMITS_AT = 8192;
const SPEED_AT = WRITES_AT;
const STATE_AT = WRITES_AT + 8;

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = n | 0;
  for (;;) { const b = v & 0x7f; v >>= 7; if ((v === 0 && !(b & 0x40)) || (v === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const f64 = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [0x44, ...b]; };
const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const body = (code: number[]): number[] => { const f = [0x00, ...code, 0x0b]; return [...uleb(f.length), ...f]; };

const K = [0x20, 0x00];
const kBelow = (step: number): number[] => [...K, 0x42, ...sleb(step), 0x53];
const kIs = (step: number): number[] => [...K, 0x42, ...sleb(step), 0x51];
const SELECT = 0x1b;
const I32_STORE = [0x36, 0x02, 0x00];
const F64_STORE = [0x39, 0x03, 0x00];
const [F64_ADD, F64_SUB, F64_MUL, F64_DIV, F64_FROM_I64] = [0xa0, 0xa1, 0xa2, 0xa3, 0xb9];

const stateCode = [
  ...i32(STATE_AT),
  ...i32(STATE.idle), ...i32(STATE.moving), ...i32(STATE.jump), ...i32(STATE.idle),
  ...kBelow(STEPS.idleAgainFrom), SELECT,
  ...kBelow(STEPS.jumpFrom), SELECT,
  ...kBelow(STEPS.walkFrom), SELECT,
  ...I32_STORE,
];
const ramp = [
  ...f64(SPEEDS.walk),
  ...K, F64_FROM_I64, ...f64(STEPS.rampFrom), F64_SUB, ...f64(STEPS.runFrom - STEPS.rampFrom), F64_DIV,
  ...f64(SPEEDS.run - SPEEDS.walk), F64_MUL, F64_ADD,
];
const speedCode = [
  ...i32(SPEED_AT),
  ...f64(SPEEDS.walk), ...ramp, ...f64(SPEEDS.run),
  ...kBelow(STEPS.runFrom), SELECT,
  ...kBelow(STEPS.rampFrom), SELECT,
  ...F64_STORE,
];
const attackCode = [
  ...i32(EMITS_AT + 4), ...i32(1), ...I32_STORE,
  ...i32(EMITS_AT + 8), ...i32(0), ...I32_STORE,
  ...i32(EMITS_AT), ...kIs(STEPS.attackAt), ...I32_STORE,
];

export function brainProgram(): Buffer {
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([READS_AT, WRITES_AT, EMITS_AT].map((at) => [0x7f, 0x00, ...i32(at), 0x0b]))),
    ...section(7, vec([
      [...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('emits_at'), 0x03, 0x02],
      [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01],
    ])),
    ...section(10, vec([body([]), body([...stateCode, ...speedCode, ...attackCode])])),
  ]);
}

export const brainItem = (sha: string): { kind: string; params: { [key: string]: unknown } } => ({
  kind: 'logic@1',
  params: {
    program: sha, step_rate: STEP_RATE,
    writes: { speed: { type: 'f64' }, state: { type: 'i32' } },
    emits: { [ATTACK_KIND]: { fields: {} } },
  },
});
