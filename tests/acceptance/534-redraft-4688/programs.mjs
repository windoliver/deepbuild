import { createHash } from 'node:crypto';

const I32 = 0x7f;
const I64 = 0x7e;
const F64 = 0x7c;

export const PAGE = 65_536;
export const MIB = 1024 * 1024;
export const READS_AT = 0;
export const WRITES_AT = 1024;
export const BOIDS = 100;
export const STATE_PAGES = 64;

function uleb(value) {
  const out = [];
  let v = value;
  do {
    let byte = v % 128;
    v = Math.floor(v / 128);
    if (v) byte |= 0x80;
    out.push(byte);
  } while (v);
  return out;
}

function sleb(value) {
  const out = [];
  let v = BigInt(value);
  for (;;) {
    const byte = Number(v & 0x7fn);
    v >>= 7n;
    if ((v === 0n && !(byte & 0x40)) || (v === -1n && byte & 0x40)) {
      out.push(byte);
      return out;
    }
    out.push(byte | 0x80);
  }
}

function f64Bytes(x) {
  const b = Buffer.alloc(8);
  b.writeDoubleLE(x);
  return [...b];
}

function flat(parts) {
  if (Buffer.isBuffer(parts)) return parts;
  const out = [];
  const walk = (part) => {
    if (Buffer.isBuffer(part)) out.push(...part);
    else if (Array.isArray(part)) part.forEach(walk);
    else out.push(part);
  };
  walk(parts);
  return Buffer.from(out);
}
const join = (...parts) => Buffer.concat(parts.map(flat));
const vec = (items) => join(uleb(items.length), ...items);
const section = (id, content) => join([id], uleb(content.length), content);
const named = (text) => join(uleb(Buffer.byteLength(text)), Buffer.from(text));

const get = (i) => [0x20, uleb(i)];
const set = (i) => [0x21, uleb(i)];
const tee = (i) => [0x22, uleb(i)];
const i32 = (n) => [0x41, sleb(n)];
const f64 = (x) => [0x44, f64Bytes(x)];
const loadF64 = (offset) => [0x2b, 3, uleb(offset)];
const storeF64 = (offset) => [0x39, 3, uleb(offset)];
const storeI32 = (offset) => [0x36, 2, uleb(offset)];
const storeI8 = (offset) => [0x3a, 0, uleb(offset)];
const OP = {
  eqz: 0x45, eq: 0x46, ne: 0x47, geU: 0x4f, add: 0x6a, sub: 0x6b, divU: 0x6e, remU: 0x70, and: 0x71, or: 0x72, shl: 0x74,
  flt: 0x63, fadd: 0xa0, fsub: 0xa1, fmul: 0xa2, fdiv: 0xa3, wrap: 0xa7, fromU: 0xb8,
};
const block = (...body) => [0x02, 0x40, body, 0x0b];
const loop = (...body) => [0x03, 0x40, body, 0x0b];
const when = (cond, ...body) => [cond, 0x04, 0x40, body, 0x0b];
const either = (yes, no) => [0x04, 0x40, yes, 0x05, no, 0x0b];
const br = (depth) => [0x0c, uleb(depth)];
const brIf = (depth) => [0x0d, uleb(depth)];
const each = (i, n, ...body) => [i32(0), set(i), block(loop(get(i), i32(n), OP.geU, brIf(1), body, get(i), i32(1), OP.add, set(i), br(0)))];

const TYPES = [[0x60, 1, I64, 0], [0x60, 1, I32, 1, I32]];

function module({ pages, funcs }) {
  const globals = [[I32, 0, i32(READS_AT), 0x0b], [I32, 0, i32(WRITES_AT), 0x0b]];
  const exports = [named('memory'), 2, 0, named('init'), 0, 0, named('step'), 0, 1, named('reads_at'), 3, 0, named('writes_at'), 3, 1];
  const code = funcs.map(({ locals, body }) => {
    const content = join(vec(locals.map(([count, type]) => join(uleb(count), [type]))), body, [0x0b]);
    return join(uleb(content.length), content);
  });
  return Buffer.concat([
    Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]),
    section(1, vec(TYPES)),
    section(3, vec(funcs.map(({ type }) => uleb(type)))),
    section(5, vec([[0x01, uleb(pages), uleb(pages)]])),
    section(6, vec(globals)),
    section(7, join(uleb(5), exports.map((part) => (typeof part === 'number' ? [part] : part)))),
    section(10, vec(code)),
  ]);
}

export function program(bytes) {
  return { bytes, b64: bytes.toString('base64'), sha: createHash('sha256').update(bytes).digest('hex') };
}

const filler = (seed, f) => {
  const chunks = [];
  for (let j = 0; j < 10; j++) {
    const c = (seed * 1_000_003 + f * 131 + j * 7919) | 0;
    chunks.push(get(1), i32(c), OP.add, tee(1), i32(7), OP.and, either([i32((c * 4) & 0xeffc), get(1), storeI32(4096)], [get(1), i32(3), OP.shl, set(1)]));
  }
  return { type: 1, locals: [[1, I32]], body: flat([get(0), set(1), chunks, block(loop(get(1), i32(1), OP.sub, tee(1), OP.eqz, brIf(1), br(0))), get(1)]) };
};

export function bigProgram(seed, atLeast = MIB) {
  const funcs = [
    { type: 0, locals: [], body: flat([]) },
    { type: 0, locals: [], body: flat([i32(WRITES_AT), get(0), OP.wrap, storeI32(0)]) },
  ];
  let size = 0;
  for (let f = 0; size < atLeast + 4096; f++) {
    const next = filler(seed, f);
    size += next.body.length + 4;
    funcs.push(next);
  }
  return program(module({ pages: 1, funcs }));
}

const P = 8192;
const VEL = BOIDS * 16;
const NEXT = 2 * BOIDS * 16;
const at = (i, base) => [get(i), i32(4), OP.shl, i32(base), OP.add];
const add = (local, ...value) => [get(local), value, OP.fadd, set(local)];

export function flockProgram(posOffset) {
  const W = WRITES_AT + posOffset;
  const init = [
    each(1, BOIDS,
      at(1, P), set(3),
      get(3), get(1), i32(10), OP.remU, OP.fromU, f64(3), OP.fmul, storeF64(0),
      get(3), get(1), i32(10), OP.divU, OP.fromU, f64(3), OP.fmul, storeF64(8),
      get(3), get(1), i32(7), OP.remU, OP.fromU, f64(3), OP.fsub, f64(0.1), OP.fmul, storeF64(VEL),
      get(3), get(1), i32(5), OP.remU, OP.fromU, f64(2), OP.fsub, f64(0.1), OP.fmul, storeF64(VEL + 8)),
  ];
  const step = [
    each(1, BOIDS,
      at(1, P), set(3),
      get(3), loadF64(0), set(6),
      get(3), loadF64(8), set(7),
      [11, 12, 13, 14, 15, 16].map((l) => [f64(0), set(l)]),
      i32(0), set(5),
      each(2, BOIDS,
        when([get(1), get(2), OP.ne],
          at(2, P), set(4),
          get(4), loadF64(0), get(6), OP.fsub, set(8),
          get(4), loadF64(8), get(7), OP.fsub, set(9),
          get(8), get(8), OP.fmul, get(9), get(9), OP.fmul, OP.fadd, set(10),
          when([get(10), f64(100), OP.flt],
            get(5), i32(1), OP.add, set(5),
            add(11, get(4), loadF64(0)),
            add(12, get(4), loadF64(8)),
            add(13, get(4), loadF64(VEL)),
            add(14, get(4), loadF64(VEL + 8)),
            when([get(10), f64(4), OP.flt],
              get(15), get(8), OP.fsub, set(15),
              get(16), get(9), OP.fsub, set(16))))),
      get(3), loadF64(VEL), set(17),
      get(3), loadF64(VEL + 8), set(18),
      when([get(5), OP.eqz, OP.eqz],
        get(5), OP.fromU, set(19),
        get(17), get(11), get(19), OP.fdiv, get(6), OP.fsub, f64(0.01), OP.fmul, OP.fadd,
        get(13), get(19), OP.fdiv, get(17), OP.fsub, f64(0.05), OP.fmul, OP.fadd, set(17),
        get(18), get(12), get(19), OP.fdiv, get(7), OP.fsub, f64(0.01), OP.fmul, OP.fadd,
        get(14), get(19), OP.fdiv, get(18), OP.fsub, f64(0.05), OP.fmul, OP.fadd, set(18)),
      add(17, get(15), f64(0.05), OP.fmul),
      add(18, get(16), f64(0.05), OP.fmul),
      get(3), get(17), storeF64(NEXT),
      get(3), get(18), storeF64(NEXT + 8)),
    each(1, BOIDS,
      at(1, P), set(3),
      get(3), get(3), loadF64(NEXT), storeF64(VEL),
      get(3), get(3), loadF64(NEXT + 8), storeF64(VEL + 8),
      get(3), get(3), loadF64(0), get(3), loadF64(VEL), f64(0.1), OP.fmul, OP.fadd, storeF64(0),
      get(3), get(3), loadF64(8), get(3), loadF64(VEL + 8), f64(0.1), OP.fmul, OP.fadd, storeF64(8),
      at(1, W), get(3), loadF64(0), storeF64(0),
      at(1, W), get(3), loadF64(8), storeF64(8)),
  ];
  return program(module({
    pages: 1,
    funcs: [
      { type: 0, locals: [[3, I32]], body: flat(init) },
      { type: 0, locals: [[5, I32], [14, F64]], body: flat(step) },
    ],
  }));
}

export function stateProgram(saveOffset) {
  const page = (offset) => [get(1), i32(16), OP.shl, i32(offset), OP.add];
  const init = [each(1, STATE_PAGES, page(40_000), get(1), i32(1), OP.add, storeI8(0))];
  const step = [
    get(0), OP.wrap, set(2),
    each(1, STATE_PAGES, page(40_001), get(2), get(1), OP.add, i32(1), OP.or, storeI8(0)),
    i32(WRITES_AT + saveOffset), get(2), i32(60), OP.remU, i32(30), OP.eq, storeI32(0),
  ];
  return program(module({
    pages: STATE_PAGES,
    funcs: [
      { type: 0, locals: [[1, I32]], body: flat(init) },
      { type: 0, locals: [[2, I32]], body: flat(step) },
    ],
  }));
}
