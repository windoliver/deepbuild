import { createHash } from 'node:crypto';

export interface Program { bytes: Buffer; b64: string; sha: string }

export const MIB = 1024 * 1024;
export const STATE_PAGES = 1024;
export const STATE_BYTES = STATE_PAGES * 65_536;
export const FILL_STEPS = STATE_BYTES / MIB;
export const FILL_BYTE = 0x5a;
export const TAIL = 0x5a5a5a5a;
export const READS_AT = 0;
export const WRITES_AT = 4096;
export const WRITES = { n: { type: 'i32' }, tail: { type: 'i32' } } as const;
const TAIL_WRITE = 8;

const uleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value;
  do {
    let b = n & 0x7f;
    n >>>= 7;
    if (n) b |= 0x80;
    out.push(b);
  } while (n);
  return out;
};
const sleb = (value: number): number[] => {
  const out: number[] = [];
  let n = value;
  for (;;) {
    const b = n & 0x7f;
    n >>= 7;
    if ((n === 0 && !(b & 0x40)) || (n === -1 && (b & 0x40))) {
      out.push(b);
      return out;
    }
    out.push(b | 0x80);
  }
};
const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'latin1')];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const body = (code: number[]): number[] => {
  const b = [0x00, ...code, 0x0b];
  return [...uleb(b.length), ...b];
};

const i32 = (n: number): number[] => [0x41, ...sleb(n)];
const i64 = (n: number): number[] => [0x42, ...sleb(n)];
const k = [0x20, 0x00];
const wrap = [0xa7];

const step: number[] = [
  0x02, 0x40,
  ...k, ...i64(FILL_STEPS), 0x59, 0x0d, 0x00,
  ...k, ...wrap, ...i32(20), 0x74,
  ...i32(FILL_BYTE),
  ...i32(MIB),
  0xfc, 0x0b, 0x00,
  0x0b,
  ...i32(WRITES_AT), ...k, ...wrap, 0x36, 0x02, 0x00,
  ...i32(WRITES_AT), ...i32(STATE_BYTES - 4), 0x28, 0x02, 0x00, 0x36, 0x02, ...uleb(TAIL_WRITE),
];

export function fillProgram(): Program {
  const globals: [string, number][] = [['reads_at', READS_AT], ['writes_at', WRITES_AT]];
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, ...uleb(STATE_PAGES), ...uleb(STATE_PAGES)]])),
    ...section(6, vec(globals.map(([, v]) => [0x7f, 0x00, ...i32(v), 0x0b]))),
    ...section(7, vec([
      [...name('memory'), 0x02, 0x00],
      ...globals.map(([g], i) => [...name(g), 0x03, ...uleb(i)]),
      [...name('init'), 0x00, 0x00],
      [...name('step'), 0x00, 0x01],
    ])),
    ...section(10, vec([body([]), body(step)])),
  ]);
  if (!WebAssembly.validate(bytes)) throw Error('BLOCKED: this suite encoded an invalid WebAssembly module for the 64 MiB fill program');
  return { bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex') };
}
