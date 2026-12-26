import { createHash } from 'node:crypto';

const PAGE = 65_536;
const READS_AT = 0;
const FIRST_VALUE_AT = 16;
const WRITES_AT = PAGE;
const HEARD_AT = WRITES_AT + 4096;
const FIRST_CELLS_PAGE = 2;
const CELL_PAGES = 8;
const PAGES_AHEAD = 5;
const PLANTED_CELL_AT = 7 * PAGE + 0x1238;
const CELL_IN_PAGE = 0xfff8;
const TURNS = 32_768;
const MULTIPLIER = 6_364_136_223_846_793_005n;

export const PAGES = { large: 256, small: 10 } as const;
export const WRITES = ['beats', 'heard', 'high', 'low'] as const;
export interface Program { bytes: Buffer; sha: string }

type Code = number[];
function uleb(value: number): Code {
  const out: Code = [];
  let rest = value;
  while (rest >= 0x80) { out.push((rest & 0x7f) | 0x80); rest >>>= 7; }
  return [...out, rest];
}
function sleb(value: bigint): Code {
  const out: Code = [];
  let rest = value;
  while (rest < -64n || rest > 63n) { out.push(Number(rest & 0x7fn) | 0x80); rest >>= 7n; }
  return [...out, Number(rest & 0x7fn)];
}
const named = (text: string): Code => [...uleb(text.length), ...Buffer.from(text, 'latin1')];
const listOf = (entries: Code[]): Code => [...uleb(entries.length), ...entries.flat()];
const section = (id: number, body: Code): Code => [id, ...uleb(body.length), ...body];

const I32 = 0x7f, I64 = 0x7e;
const END = 0x0b;
const i32 = (value: number): Code => [0x41, ...sleb(BigInt(value))];
const i64 = (value: bigint): Code => [0x42, ...sleb(value)];
const get = (local: number): Code => [0x20, local];
const set = (local: number): Code => [0x21, local];
const tee = (local: number): Code => [0x22, local];
const globalGet = (index: number): Code => [0x23, index];
const globalSet = (index: number): Code => [0x24, index];
const OP = {
  load32: [0x28, 2, 0], load64: [0x29, 3, 0], store32: [0x36, 2, 0], store64: [0x37, 3, 0],
  add32: [0x6a], sub32: [0x6b], and32: [0x71], or32: [0x72], shl32: [0x74],
  add64: [0x7c], mul64: [0x7e], xor64: [0x85], shr64: [0x88], rotl64: [0x89],
  wrap: [0xa7], loop: [0x03, 0x40], again: [0x0d, 0], end: [END],
} satisfies Record<string, Code>;

const CHAIN = 2, BEATS = 3;
const STEP = 0, X = 1, V = 2, TURN = 3, HERE = 4, BEHIND = 5, CELL = 6;

const pageOf = (stepsAhead: number): Code =>
  [...get(STEP), ...OP.wrap, ...i32(stepsAhead), ...OP.add32, ...i32(CELL_PAGES - 1), ...OP.and32, ...i32(FIRST_CELLS_PAGE), ...OP.add32, ...i32(16), ...OP.shl32];
const cellIn = (page: number, shift: bigint): Code =>
  [...get(X), ...i64(shift), ...OP.shr64, ...OP.wrap, ...i32(CELL_IN_PAGE), ...OP.and32, ...get(page), ...OP.or32];

const writeOf = (name: (typeof WRITES)[number]): number => WRITES_AT + 8 * WRITES.indexOf(name);
const stepBody: Code = [
  ...globalGet(CHAIN), ...i32(READS_AT), ...OP.load64, ...OP.xor64, ...i32(FIRST_VALUE_AT), ...OP.load64, ...OP.add64, ...set(X),
  ...i32(HEARD_AT), ...i32(HEARD_AT), ...OP.load32, ...i32(READS_AT), ...OP.load32, ...OP.add32, ...OP.store32,
  ...pageOf(0), ...set(HERE),
  ...pageOf(PAGES_AHEAD), ...set(BEHIND),
  ...i32(TURNS), ...set(TURN),
  ...OP.loop,
  ...cellIn(HERE, 40n), ...tee(CELL), ...OP.load64, ...i64(9n), ...OP.rotl64, ...get(X), ...OP.xor64,
  ...cellIn(BEHIND, 20n), ...OP.load64, ...OP.add64, ...set(V),
  ...get(CELL), ...get(V), ...OP.store64,
  ...get(X), ...i64(MULTIPLIER), ...OP.mul64, ...get(V), ...OP.add64, ...set(X),
  ...get(TURN), ...i32(1), ...OP.sub32, ...tee(TURN), ...OP.again,
  ...OP.end,
  ...get(X), ...globalSet(CHAIN),
  ...globalGet(BEATS), ...i32(1), ...OP.add32, ...globalSet(BEATS),
  ...i32(writeOf('beats')), ...globalGet(BEATS), ...OP.store32,
  ...i32(writeOf('heard')), ...i32(HEARD_AT), ...OP.load32, ...OP.store32,
  ...i32(writeOf('high')), ...get(X), ...i64(32n), ...OP.shr64, ...OP.wrap, ...OP.store32,
  ...i32(writeOf('low')), ...get(X), ...OP.wrap, ...OP.store32,
];

const func = (locals: Code[], body: Code): Code => { const code = [...listOf(locals), ...body, END]; return [...uleb(code.length), ...code]; };
const global = (type: number, mutable: boolean, start: Code): Code => [type, mutable ? 1 : 0, ...start, END];

export function gears(pages: number, plantedByte = 1): Program {
  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, listOf([[0x60, 1, I64, 0]])),
    ...section(3, listOf([[0], [0]])),
    ...section(5, listOf([[0x01, ...uleb(pages), ...uleb(pages)]])),
    ...section(6, listOf([global(I32, false, i32(READS_AT)), global(I32, false, i32(WRITES_AT)), global(I64, true, i64(0n)), global(I32, true, i32(0))])),
    ...section(7, listOf([[...named('memory'), 2, 0], [...named('reads_at'), 3, 0], [...named('writes_at'), 3, 1], [...named('init'), 0, 0], [...named('step'), 0, 1]])),
    ...section(10, listOf([
      func([], [...get(STEP), ...globalSet(CHAIN)]),
      func([[2, I64], [4, I32]], stepBody),
    ])),
    ...section(11, listOf([[0, ...i32(PLANTED_CELL_AT), END, 1, plantedByte]])),
  ]);
  return { bytes, sha: createHash('sha256').update(bytes).digest('hex') };
}
