import { createHash } from 'node:crypto';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [k: string]: JsonValue };
export type JsonObject = { [k: string]: JsonValue };
type Part = JsonObject & { id: string; kind: string };
export interface Circuit { nodes: string[]; parts: Part[] }

export const RATE = 1000;
const STATE_AT = 1 << 20;
const READS_AT = 0;
const WRITES_AT = 4096;
const DATA_AT = 49152;
const ASSETS_AT = 262144;
const PAGES = 32;
const INTERFACE = 'lib:circuit@2';
export const CONTROL = 'stair';

const mains = (from: string, to: string): Part => ({ id: 'mains', kind: 'source_ac', from, to, v_rms: 230, f: 50 });
const load = (id: string, from: string, to: string, w: number, v = 230): Part => ({ id, kind: 'load', from, to, p_rated: w, v_rated: v });

export const CHAINS = [11, 11, 11, 10] as const;
const EXTRA_LOADS = 20;

export const BOARD: Circuit = (() => {
  const nodes = ['neutral', 'live'];
  for (let j = 0; j < 8; j++) nodes.push(`c${j}`);
  nodes.push('r0l', 'r0n', 'r1l', 'r1n', 'a1', 'b1', 'a2', 'b2', 'l2', 't0', 't1');
  const chainNodes: string[] = [];
  CHAINS.forEach((len, j) => { for (let m = 1; m <= len; m++) { nodes.push(`x${j}_${m}`); chainNodes.push(`x${j}_${m}`); } });
  const parts: Part[] = [mains('neutral', 'live')];
  for (let j = 0; j < 8; j++) parts.push({ id: `breaker${j}`, kind: 'breaker', from: 'live', to: `c${j}`, rating: 16, curve: 'B' });
  for (const j of [0, 1]) parts.push({ id: `rcd${j}`, kind: 'rcd', live: [`c${j}`, `r${j}l`], neutral: ['neutral', `r${j}n`], rating: 0.03 });
  for (const j of [0, 1]) for (const s of ['a', 'b']) parts.push(load(`lamp${j}${s}`, `r${j}l`, `r${j}n`, 60));
  parts.push({ id: 'top', kind: 'changeover', common: 'c2', a: 'a1', b: 'b1', at_b_by: CONTROL });
  parts.push({ id: 'middle_a', kind: 'changeover', common: 'a1', a: 'a2', b: 'b2', at_b_by: CONTROL });
  parts.push({ id: 'middle_b', kind: 'changeover', common: 'b1', a: 'b2', b: 'a2', at_b_by: CONTROL });
  parts.push({ id: 'bottom', kind: 'changeover', common: 'l2', a: 'a2', b: 'b2', at_b_by: CONTROL });
  parts.push(load('stair_lamp', 'l2', 'neutral', 60));
  parts.push({ id: 'transformer', kind: 'transformer', primary: ['c3', 'neutral'], secondary: ['t0', 't1'], turns: [115, 6] });
  parts.push(load('bell', 't0', 't1', 6, 12));
  CHAINS.forEach((len, j) => {
    for (let m = 1; m <= len; m++) {
      parts.push({ id: `run${j}_${m}`, kind: 'resistor', from: m === 1 ? `c${4 + j}` : `x${j}_${m - 1}`, to: `x${j}_${m}`, r: 0.05 });
      parts.push(load(`bulb${j}_${m}`, `x${j}_${m}`, 'neutral', 100));
    }
  });
  for (let e = 0; e < EXTRA_LOADS; e++) parts.push(load(`heater${e}`, chainNodes[e]!, 'neutral', 50));
  return { nodes, parts };
})();

export const index = (c: Circuit, id: string): number => {
  const i = c.parts.findIndex((p) => p.id === id);
  if (i < 0) throw Error(`no part ${id}`);
  return i;
};

const HEAD_ARRAYS = ['v', 'i_rms', 'i', 'p', 'r', 'on', 'energy', 'kwh', 'drift', 'drift_x', 'heat', 'residual', 'i2_rms', 'i2'] as const;
export function writesOf(c: Circuit): JsonObject {
  const out: JsonObject = {};
  for (const name of HEAD_ARRAYS) out[name] = { type: name === 'on' ? 'i32' : 'f64', count: name === 'v' ? c.nodes.length : c.parts.length };
  return out;
}
export function headBytes(c: Circuit): number {
  return HEAD_ARRAYS.reduce((sum, name) => sum + Math.ceil(((name === 'on' ? 4 : 8) * (name === 'v' ? c.nodes.length : c.parts.length)) / 8) * 8, 0);
}

const BUILDERS = ['node', 'source_dc', 'source_ac', 'resistor', 'load', 'switch', 'connector', 'fuse', 'meter', 'wire', 'fault', 'breaker', 'rcd', 'changeover', 'transformer'];

function uleb(n: number): number[] {
  const out: number[] = [];
  let v = n;
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
}
const uleb5 = (n: number): number[] => [0, 1, 2, 3, 4].map((i) => ((n >>> (7 * i)) & 0x7f) | (i < 4 ? 0x80 : 0));
function sleb(n: number): number[] {
  const out: number[] = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0)) {
      out.push(b);
      return out;
    }
    out.push(b | 0x80);
  }
}
const name = (s: string): number[] => [...uleb(Buffer.byteLength(s)), ...Buffer.from(s, 'utf8')];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
const I32 = 0x7f;
const I64 = 0x7e;

interface Body { bytes: number[]; calls: { at: number; symbol: number }[] }
const i32 = (b: Body, v: number): void => { b.bytes.push(0x41, ...sleb(v)); };
const call = (b: Body, f: number): void => {
  b.bytes.push(0x10);
  b.calls.push({ at: b.bytes.length, symbol: f });
  b.bytes.push(...uleb5(f));
};

export function program(c: Circuit, solves: boolean): Buffer {
  const kinds = new Set(c.parts.map((p) => p.kind));
  const imported = [...BUILDERS.filter((b) => b === 'node' || kinds.has(b)), 'solve'];
  const fn = (n: string): number => {
    const i = imported.indexOf(n);
    if (i < 0) throw Error(`the program imports no ${n}`);
    return i;
  };
  const init: Body = { bytes: [], calls: [] };
  const add = (builder: string, i: number): void => {
    i32(init, STATE_AT);
    i32(init, ASSETS_AT + 4);
    i32(init, i);
    call(init, fn(builder));
    init.bytes.push(0x1a);
  };
  c.nodes.forEach((_, i) => add('node', i));
  c.parts.forEach((p, i) => add(p.kind, i));
  const step: Body = { bytes: [], calls: [] };
  if (solves) {
    i32(step, STATE_AT);
    i32(step, READS_AT);
    step.bytes.push(0x20, 0x00, 0x42, ...sleb(RATE));
    call(step, fn('solve'));
    step.bytes.push(0x1a);
  }
  i32(step, WRITES_AT);
  i32(step, STATE_AT);
  i32(step, headBytes(c));
  step.bytes.push(0xfc, ...uleb(10), 0x00, 0x00);

  const code: number[] = [...uleb(2)];
  const relocs: number[][] = [];
  for (const b of [init, step]) {
    const whole = [0x00, ...b.bytes, 0x0b];
    const size = uleb(whole.length);
    const start = code.length + size.length + 1;
    for (const k of b.calls) relocs.push([0x00, ...uleb(start + k.at), ...uleb(k.symbol)]);
    code.push(...size, ...whole);
  }
  const types = [[0x60, 3, I32, I32, I32, 1, I32], [0x60, 4, I32, I32, I64, I64, 1, I32], [0x60, 1, I64, 0]];
  const imports = [
    [...name('env'), ...name('__linear_memory'), 0x02, 0x01, ...uleb(PAGES), ...uleb(PAGES)],
    ...imported.map((n) => [...name(INTERFACE), ...name(n), 0x00, ...uleb(n === 'solve' ? 1 : 0)]),
  ];
  const globals = [READS_AT, WRITES_AT, ASSETS_AT].map((v) => [I32, 0x00, 0x41, ...sleb(v), 0x0b]);
  const exports = [
    [...name('reads_at'), 0x03, ...uleb(0)],
    [...name('writes_at'), 0x03, ...uleb(1)],
    [...name('assets_at'), 0x03, ...uleb(2)],
    [...name('init'), 0x00, ...uleb(imported.length)],
    [...name('step'), 0x00, ...uleb(imported.length + 1)],
  ];
  const data = [0x00, 0x41, ...sleb(DATA_AT), 0x0b, ...uleb(8), 0, 0, 0, 0, 0, 0, 0, 0];
  const symbols = [...uleb(imported.length), ...imported.flatMap((_, i) => [0x00, ...uleb(0x10), ...uleb(i)])];
  const linking = [...name('linking'), ...uleb(2), 8, ...uleb(symbols.length), ...symbols];
  const CODE_SECTION = 5;
  const reloc = [...name('reloc.CODE'), ...uleb(CODE_SECTION), ...uleb(relocs.length), ...relocs.flat()];
  return Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec(types)),
    ...section(2, vec(imports)),
    ...section(3, vec([uleb(2), uleb(2)])),
    ...section(6, vec(globals)),
    ...section(7, vec(exports)),
    ...section(10, code),
    ...section(11, vec([data])),
    ...section(0, linking),
    ...section(0, reloc),
  ]);
}

export const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
