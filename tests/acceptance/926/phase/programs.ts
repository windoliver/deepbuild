import { CLIPS, NAN_FROM, NAN_TO, SPEED, STEP_RATE } from './rig.ts';

export const LOGIC = 'pacer';
const WRITES_AT = 4096;
export const ARRAYS = { phase: `${LOGIC}.phase`, run: `${LOGIC}.run`, walk: `${LOGIC}.walk` } as const;
const AT = { phase: WRITES_AT, run: WRITES_AT + 8, walk: WRITES_AT + 16 } as const;

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
const sleb = (n: number): number[] => {
  const o: number[] = [];
  let v = n | 0;
  for (;;) { const b = v & 0x7f; v >>= 7; if ((v === 0 && !(b & 0x40)) || (v === -1 && (b & 0x40))) { o.push(b); return o; } o.push(b | 0x80); }
};
const f64 = (x: number): number[] => { const b = Buffer.alloc(8); b.writeDoubleLE(x); return [0x44, ...b]; };
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const body = (locals: number[][], code: number[]): number[] => { const f = [...vec(locals), ...code, 0x0b]; return [...uleb(f.length), ...f]; };

const K = [0x20, 0x00];
const RUN = [0x20, 0x01];
const WALK = [0x20, 0x02];
const STORE = [0x39, 0x03, 0x00];
const [SUB, MUL, DIV, ADD] = [0xa1, 0xa2, 0xa3, 0xa0];

function stepCode(nanSpan: boolean): number[] {
  const weights = [
    ...f64(SPEED), ...f64(CLIPS.walk.travel), SUB, ...f64(CLIPS.run.travel), ...f64(CLIPS.walk.travel), SUB, DIV, 0x21, 0x01,
    ...f64(1), ...RUN, SUB, 0x21, 0x02,
    0x41, ...sleb(AT.run), ...RUN, ...STORE,
    0x41, ...sleb(AT.walk), ...WALK, ...STORE,
  ];
  const phase = [
    ...K, 0xb9, ...f64(SPEED), ...WALK, ...f64(CLIPS.walk.travel), MUL, ...RUN, ...f64(CLIPS.run.travel), MUL, ADD, DIV, MUL, ...f64(STEP_RATE), DIV,
  ];
  const inSpan = [...K, 0x42, ...sleb(NAN_FROM), 0x59, ...K, 0x42, ...sleb(NAN_TO), 0x57, 0x71];
  return [...weights, 0x41, ...sleb(AT.phase), ...(nanSpan ? [...f64(Number.NaN), ...phase, ...inSpan, 0x1b] : phase), ...STORE];
}

export function pacerProgram(nanSpan: boolean): Buffer {
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, 0x41, ...sleb(0), 0x0b], [0x7f, 0x00, 0x41, ...sleb(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([body([], []), body([[0x02, 0x7c]], stepCode(nanSpan))])),
  ]);
}

export const pacerItem = (sha: string): { kind: string; params: { [key: string]: unknown } } => ({
  kind: 'logic@1',
  params: {
    program: sha, step_rate: STEP_RATE,
    writes: { phase: { type: 'f64', interpolate: 'linear' }, run: { type: 'f64', interpolate: 'linear' }, walk: { type: 'f64', interpolate: 'linear' } },
  },
});
