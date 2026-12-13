import { createHash } from 'node:crypto';

export const READS_AT = 0;
export const WRITES_AT = 4096;
export const DATA_AT = 49_152;
export const ASSETS_AT = 262_144;
export const TABLE_AT = ASSETS_AT + 4;
export const STATE_AT = 1 << 20;
export const PAGES = 32;
export const INTERFACE_MODULE = 'lib:circuit@1';

export interface Program { bytes: Buffer; b64: string; sha: string }

const I32 = 0x7f;
const I64 = 0x7e;
const SYM_LOCAL = 0x02;
const SYM_UNDEFINED = 0x10;
const SYM_EXPORTED = 0x20;

function uleb(v: number): number[] {
  const out: number[] = [];
  let x = v;
  for (;;) {
    const b = x % 128;
    x = Math.floor(x / 128);
    if (x === 0) {
      out.push(b);
      return out;
    }
    out.push(b | 0x80);
  }
}

function uleb5(v: number): number[] {
  const out: number[] = [];
  let x = v;
  for (let i = 0; i < 5; i++) {
    const b = x % 128;
    x = Math.floor(x / 128);
    out.push(i < 4 ? b | 0x80 : b);
  }
  return out;
}

function sleb(v: number): number[] {
  const out: number[] = [];
  let x = BigInt(v);
  for (;;) {
    const b = Number(x & 0x7fn);
    x >>= 7n;
    const done = (x === 0n && (b & 0x40) === 0) || (x === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
}

const text = (s: string): number[] => [...uleb(Buffer.byteLength(s)), ...Buffer.from(s, 'utf8')];
const vec = (items: number[][]): number[] => [...uleb(items.length), ...items.flat()];
const section = (id: number, content: number[]): number[] => [id, ...uleb(content.length), ...content];
const custom = (name: string, payload: number[]): number[] => section(0, [...text(name), ...payload]);
const i32c = (v: number): number[] => [0x41, ...sleb(v)];
const i64c = (v: number): number[] => [0x42, ...sleb(v)];

class Body {
  readonly bytes: number[] = [0x00];
  readonly calls: { at: number; symbol: number }[] = [];
  op(...bytes: number[][]): this {
    for (const b of bytes) this.bytes.push(...b);
    return this;
  }
  call(index: number): this {
    this.bytes.push(0x10);
    this.calls.push({ at: this.bytes.length, symbol: index });
    this.bytes.push(...uleb5(index));
    return this;
  }
  end(): this {
    this.bytes.push(0x0b);
    return this;
  }
}

export interface Plan {
  nodes: number;
  parts: string[];
  solves: boolean;
  per: number;
  copy: { from: number; to: number; bytes: number };
}

export function program(plan: Plan): Program {
  const imports = ['node', ...new Set(plan.parts), ...(plan.solves ? ['solve'] : [])];
  const fn = (name: string): number => imports.indexOf(name);
  const types = vec([
    [0x60, ...vec([[I32], [I32], [I32]]), ...vec([[I32]])],
    [0x60, ...vec([[I32], [I32], [I64], [I64]]), ...vec([[I32]])],
    [0x60, ...vec([[I64]]), ...vec([])],
  ]);
  const importSection = vec([
    [...text('env'), ...text('__linear_memory'), 0x02, 0x01, ...uleb(PAGES), ...uleb(PAGES)],
    ...imports.map((name) => [...text(INTERFACE_MODULE), ...text(name), 0x00, ...uleb(name === 'solve' ? 1 : 0)]),
  ]);
  const functions = vec([uleb(2), uleb(2)]);
  const globalValues: [string, number][] = [['reads_at', READS_AT], ['writes_at', WRITES_AT], ['assets_at', ASSETS_AT]];
  const globals = vec(globalValues.map(([, v]) => [I32, 0x00, ...i32c(v), 0x0b]));

  const s = i32c(STATE_AT);
  const g = i32c(TABLE_AT);
  const init = new Body();
  for (let i = 0; i < plan.nodes; i++) init.op(s, g, i32c(i)).call(fn('node')).op([0x1a]);
  plan.parts.forEach((kind, i) => init.op(s, g, i32c(i)).call(fn(kind)).op([0x1a]));
  init.end();
  const step = new Body();
  if (plan.solves) step.op(s, i32c(READS_AT), [0x20, 0x00], i64c(plan.per)).call(fn('solve')).op([0x1a]);
  step.op(i32c(plan.copy.to), i32c(plan.copy.from), i32c(plan.copy.bytes), [0xfc, ...uleb(10), 0x00, 0x00]).end();

  const code: number[] = uleb(2);
  const relocs: { offset: number; symbol: number }[] = [];
  for (const b of [init, step]) {
    const sized = uleb(b.bytes.length);
    const base = code.length + sized.length;
    code.push(...sized, ...b.bytes);
    for (const c of b.calls) relocs.push({ offset: base + c.at, symbol: c.symbol });
  }
  const data = vec([[0x00, ...i32c(DATA_AT), 0x0b, ...uleb(8), 0, 0, 0, 0, 0, 0, 0, 0]]);

  const symbols: number[][] = [
    ...imports.map((_, i) => [0x00, ...uleb(SYM_UNDEFINED), ...uleb(i)]),
    [0x00, ...uleb(SYM_EXPORTED), ...uleb(imports.length), ...text('init')],
    [0x00, ...uleb(SYM_EXPORTED), ...uleb(imports.length + 1), ...text('step')],
    ...globalValues.map(([name], i) => [0x02, ...uleb(SYM_EXPORTED), ...uleb(i), ...text(name)]),
    [0x01, ...uleb(SYM_LOCAL), ...text('.data.0'), ...uleb(0), ...uleb(0), ...uleb(8)],
  ];
  const table = vec(symbols);
  const info = vec([[...text('.data.0'), ...uleb(3), ...uleb(0)]]);
  const linking = [...uleb(2), 8, ...uleb(table.length), ...table, 5, ...uleb(info.length), ...info];
  const reloc = [...uleb(4), ...vec(relocs.map((r) => [0x00, ...uleb(r.offset), ...uleb(r.symbol)]))];

  const bytes = Buffer.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, types),
    ...section(2, importSection),
    ...section(3, functions),
    ...section(6, globals),
    ...section(10, code),
    ...section(11, data),
    ...custom('linking', linking),
    ...custom('reloc.CODE', reloc),
  ]);
  return { bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex') };
}
