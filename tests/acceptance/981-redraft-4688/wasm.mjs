import { createHash } from 'node:crypto';

export const I32 = 0x7f;
export const I64 = 0x7e;
export const F64 = 0x7c;

export function uleb(n) {
  const out = [];
  let v = n;
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
}

export function sleb(n) {
  const out = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    out.push(done ? b : b | 0x80);
    if (done) return out;
  }
}

const uleb5 = (n) => [0, 1, 2, 3, 4].map((k) => (Math.floor(n / 2 ** (7 * k)) % 128) | (k < 4 ? 0x80 : 0));
const utf8 = (s) => {
  const b = [...Buffer.from(s, 'utf8')];
  return [...uleb(b.length), ...b];
};
const vec = (items) => [...uleb(items.length), ...items.flat()];
const section = (id, body) => [id, ...uleb(body.length), ...body];
const custom = (title, body) => section(0, [...utf8(title), ...body]);
const double = (x) => {
  const b = Buffer.alloc(8);
  b.writeDoubleLE(x);
  return [...b];
};

export const op = {
  get: (i) => [0x20, ...uleb(i)],
  set: (i) => [0x21, ...uleb(i)],
  tee: (i) => [0x22, ...uleb(i)],
  i32: (n) => [0x41, ...sleb(n)],
  f64: (x) => [0x44, ...double(x)],
  load: (offset) => [0x28, 2, ...uleb(offset)],
  store: (offset) => [0x36, 2, ...uleb(offset)],
  storeF64: (offset) => [0x39, 3, ...uleb(offset)],
  add: [0x6a],
  mul: [0x6c],
  remU: [0x70],
  shl: [0x74],
  ltU: [0x49],
  eqz: [0x45],
  wrap: [0xa7],
  drop: [0x1a],
  loop: [0x03, 0x40],
  if: [0x04, 0x40],
  end: [0x0b],
  brIf: (depth) => [0x0d, ...uleb(depth)],
  call: (index) => ({ call: index }),
};

function body(f) {
  const bytes = [...vec(f.locals.map(([count, type]) => [...uleb(count), type]))];
  const calls = [];
  for (const piece of f.code) {
    if (Array.isArray(piece)) bytes.push(...piece);
    else {
      bytes.push(0x10);
      calls.push({ at: bytes.length, index: piece.call });
      bytes.push(...uleb5(piece.call));
    }
  }
  bytes.push(0x0b);
  return { bytes, calls };
}

export function object({ pages, types, imports, funcs, globals, exports, data }) {
  const sections = [];
  sections.push(section(1, vec(types.map(([params, results]) => [0x60, ...vec(params.map((v) => [v])), ...vec(results.map((v) => [v]))]))));
  const memory = [...utf8('env'), ...utf8('__linear_memory'), 0x02, 0x01, ...uleb(pages), ...uleb(pages)];
  sections.push(section(2, vec([memory, ...imports.map((i) => [...utf8(i.module), ...utf8(i.name), 0x00, ...uleb(i.type)])])));
  sections.push(section(3, vec(funcs.map((f) => uleb(f.type)))));
  sections.push(section(6, vec(globals.map((g) => [I32, 0x00, ...op.i32(g), 0x0b]))));
  sections.push(section(7, vec(exports.map((e) => [...utf8(e.name), e.kind === 'func' ? 0x00 : 0x03, ...uleb(e.index)]))));
  const codeIndex = sections.length;
  const content = [...uleb(funcs.length)];
  const relocs = [];
  for (const f of funcs) {
    const b = body(f);
    const size = uleb(b.bytes.length);
    const start = content.length + size.length;
    for (const c of b.calls) relocs.push({ offset: start + c.at, symbol: c.index });
    content.push(...size, ...b.bytes);
  }
  sections.push(section(10, content));
  sections.push(section(11, vec(data.map((d) => [0x00, ...op.i32(d.at), 0x0b, ...uleb(d.bytes.length), ...d.bytes]))));
  const symbols = vec(imports.map((_, i) => [0x00, ...uleb(0x10), ...uleb(i)]));
  sections.push(custom('linking', [...uleb(2), 8, ...uleb(symbols.length), ...symbols]));
  sections.push(custom('reloc.CODE', [...uleb(codeIndex), ...vec(relocs.map((r) => [0x00, ...uleb(r.offset), ...uleb(r.symbol)]))]));
  const bytes = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, ...sections.flat()]);
  return { bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex') };
}
