import { Refused, appendElement, propertyPath } from './specs.mjs';

const SPEC_TYPES = ['unknown', 'attribute', 'connection', 'expression', 'mapper', 'mapperArg', 'prim', 'pseudoRoot', 'relationship', 'relationshipTarget', 'variant', 'variantSet'];
const SPECIFIERS = ['def', 'over', 'class'];

function lz4Block(src, out, at) {
  let i = 0;
  let o = at;
  while (i < src.length) {
    const token = src[i++];
    let literals = token >> 4;
    if (literals === 15) { let b; do { b = src[i++]; literals += b; } while (b === 255); }
    src.copy(out, o, i, i + literals);
    i += literals;
    o += literals;
    if (i >= src.length) break;
    const offset = src[i] | (src[i + 1] << 8);
    i += 2;
    let match = token & 15;
    if (match === 15) { let b; do { b = src[i++]; match += b; } while (b === 255); }
    match += 4;
    for (let k = 0; k < match; k++, o++) out[o] = out[o - offset];
  }
  return o - at;
}

function decompress(src, size) {
  const out = Buffer.alloc(size);
  const chunks = src[0];
  if (chunks === 0) {
    lz4Block(src.subarray(1), out, 0);
    return out;
  }
  let i = 1;
  let o = 0;
  for (let c = 0; c < chunks; c++) {
    const n = src.readInt32LE(i);
    i += 4;
    o += lz4Block(src.subarray(i, i + n), out, o);
    i += n;
  }
  return out;
}

function decodeInts(buf, count, wide) {
  const size = wide ? 8 : 4;
  const read = (b, at, bytes) => (bytes === 1 ? b.readInt8(at) : bytes === 2 ? b.readInt16LE(at) : bytes === 4 ? b.readInt32LE(at) : Number(b.readBigInt64LE(at)));
  const common = read(buf, 0, size);
  const codeBytes = Math.floor((count * 2 + 7) / 8);
  let v = size + codeBytes;
  const widths = wide ? [0, 2, 4, 8] : [0, 1, 2, 4];
  const out = new Array(count);
  let prev = 0;
  for (let n = 0; n < count; n++) {
    const code = (buf[size + (n >> 2)] >> ((n & 3) * 2)) & 3;
    if (code === 0) prev += common;
    else { prev += read(buf, v, widths[code]); v += widths[code]; }
    out[n] = prev;
  }
  return out;
}

function workingSize(count, wide) {
  const size = wide ? 8 : 4;
  return size + Math.floor((count * 2 + 7) / 8) + count * size;
}

function halfToFloat(h) {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * f * 2 ** -24;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

const SCALAR = {
  1: [1, (b, at) => b[at] !== 0], 2: [1, (b, at) => b[at]], 3: [4, (b, at) => b.readInt32LE(at)], 4: [4, (b, at) => b.readUInt32LE(at)],
  5: [8, (b, at) => Number(b.readBigInt64LE(at))], 6: [8, (b, at) => Number(b.readBigUInt64LE(at))], 7: [2, (b, at) => halfToFloat(b.readUInt16LE(at))],
  8: [4, (b, at) => b.readFloatLE(at)], 9: [8, (b, at) => b.readDoubleLE(at)], 56: [8, (b, at) => b.readDoubleLE(at)],
};
const VECTORS = {
  13: [9, 9], 14: [9, 9], 15: [9, 16], 16: [9, 4], 17: [8, 4], 18: [7, 4],
  19: [9, 2], 20: [8, 2], 21: [7, 2], 22: [3, 2], 23: [9, 3], 24: [8, 3], 25: [7, 3], 26: [3, 3], 27: [9, 4], 28: [8, 4], 29: [7, 4], 30: [3, 4],
};
VECTORS[13] = [9, 4];
VECTORS[14] = [9, 9];

class Crate {
  constructor(bytes) {
    this.b = Buffer.from(bytes);
    if (this.b.subarray(0, 8).toString('latin1') !== 'PXR-USDC') throw new Refused('usdc_unreadable', 'the layer doesn\'t start with PXR-USDC');
    this.version = [this.b[8], this.b[9], this.b[10]];
    if (this.version[0] !== 0 || this.version[1] < 4 || this.version[1] > 11) throw new Refused('usdc_version', `the crate file is version ${this.version.join('.')}, and this reader reads 0.4.0 to 0.11.0`);
    const toc = Number(this.b.readBigInt64LE(16));
    const n = Number(this.b.readBigUInt64LE(toc));
    this.sections = {};
    for (let i = 0; i < n; i++) {
      const at = toc + 8 + i * 32;
      const name = this.b.subarray(at, at + 16).toString('latin1').replace(/\0.*$/s, '');
      this.sections[name] = Number(this.b.readBigInt64LE(at + 16));
    }
    for (const s of ['TOKENS', 'STRINGS', 'FIELDS', 'FIELDSETS', 'PATHS', 'SPECS']) if (this.sections[s] === undefined) throw new Refused('usdc_unreadable', `the crate file has no ${s} section`);
    this.readTokens();
    this.readStrings();
    this.readFields();
    this.readFieldSets();
    this.readPaths();
  }

  u64(at) { return Number(this.b.readBigUInt64LE(at)); }

  ints(at, count, wide = false) {
    const size = this.u64(at);
    const raw = decompress(this.b.subarray(at + 8, at + 8 + size), workingSize(count, wide));
    return { values: decodeInts(raw, count, wide), end: at + 8 + size };
  }

  readTokens() {
    const at = this.sections.TOKENS;
    const count = this.u64(at);
    const raw = this.u64(at + 8);
    const size = this.u64(at + 16);
    const text = decompress(this.b.subarray(at + 24, at + 24 + size), raw).toString('utf8');
    this.tokens = text.split('\0').slice(0, count);
  }

  readStrings() {
    const at = this.sections.STRINGS;
    const count = this.u64(at);
    this.strings = Array.from({ length: count }, (_, i) => this.tokens[this.b.readUInt32LE(at + 8 + i * 4)]);
  }

  readFields() {
    const at = this.sections.FIELDS;
    const count = this.u64(at);
    const names = this.ints(at + 8, count);
    const size = this.u64(names.end);
    const reps = decompress(this.b.subarray(names.end + 8, names.end + 8 + size), count * 8);
    this.fields = names.values.map((t, i) => ({ name: this.tokens[t], rep: reps.readBigUInt64LE(i * 8) }));
  }

  readFieldSets() {
    const at = this.sections.FIELDSETS;
    const count = this.u64(at);
    this.fieldSets = this.ints(at + 8, count).values;
  }

  readPaths() {
    const at = this.sections.PATHS;
    const total = this.u64(at);
    const encoded = this.u64(at + 8);
    const index = this.ints(at + 16, encoded);
    const element = this.ints(index.end, encoded);
    const jumps = this.ints(element.end, encoded);
    this.paths = new Array(total);
    const build = (start, parent) => {
      let cur = start;
      let hasChild;
      let hasSibling;
      do {
        const here = cur++;
        if (parent === undefined) {
          parent = '/';
          this.paths[index.values[here]] = '/';
        } else {
          const t = element.values[here];
          const token = this.tokens[Math.abs(t)];
          this.paths[index.values[here]] = t < 0 ? propertyPath(parent, token) : appendElement(parent, token);
        }
        const j = jumps.values[here];
        hasChild = j > 0 || j === -1;
        hasSibling = j >= 0;
        if (hasChild) {
          if (hasSibling) build(here + j, parent);
          parent = this.paths[index.values[here]];
        }
      } while (hasChild || hasSibling);
    };
    if (encoded) build(0, undefined);
  }

  specs() {
    const at = this.sections.SPECS;
    const count = this.u64(at);
    const paths = this.ints(at + 8, count);
    const sets = this.ints(paths.end, count);
    const types = this.ints(sets.end, count);
    const out = new Map();
    for (let i = 0; i < count; i++) {
      const fields = {};
      for (let f = sets.values[i]; f < this.fieldSets.length && this.fieldSets[f] !== -1 && this.fieldSets[f] !== 0xffffffff; f++) {
        const field = this.fields[this.fieldSets[f]];
        fields[field.name] = this.value(field.rep, field.name);
      }
      if (fields.specifier !== undefined) fields.specifier = SPECIFIERS[fields.specifier] ?? 'def';
      if (fields.variability !== undefined) fields.variability = fields.variability === 1 ? 'uniform' : 'varying';
      if (/^quat|^matrix/.test(String(fields.typeName ?? ''))) {
        if (fields.default !== undefined) fields.default = shaped(fields.typeName, fields.default);
        if (fields.timeSamples) fields.timeSamples = fields.timeSamples.map(([t, v]) => [t, shaped(fields.typeName, v)]);
      }
      const type = SPEC_TYPES[types.values[i]] ?? 'unknown';
      out.set(this.paths[paths.values[i]], { type, fields });
    }
    return out;
  }

  value(rep, name) {
    const isArray = (rep >> 63n) & 1n;
    const inlined = (rep >> 62n) & 1n;
    const compressed = (rep >> 61n) & 1n;
    const type = Number((rep >> 48n) & 0xffn);
    const payload = Number(rep & 0xffffffffffffn);
    if (inlined) return this.inline(type, payload, rep);
    if (isArray) return this.array(type, payload, !!compressed);
    return this.at(type, payload, name);
  }

  inline(type, payload, rep) {
    const low = Number(rep & 0xffffffffn);
    if (type === 1) return low !== 0;
    if (type === 2 || type === 4 || type === 42 || type === 43 || type === 44) return low;
    if (type === 3) return low | 0;
    if (type === 5 || type === 6) return low | 0;
    if (type === 7) return halfToFloat(low & 0xffff);
    if (type === 8 || type === 9 || type === 56) { const f = Buffer.alloc(4); f.writeUInt32LE(low); return f.readFloatLE(0); }
    if (type === 10) return this.strings[low];
    if (type === 11 || type === 12) return this.tokens[low];
    if (type === 51) return null;
    if (type === 31) return {};
    const b = Buffer.alloc(8);
    b.writeBigUInt64LE(BigInt(payload));
    if (type === 13 || type === 14 || type === 15) {
      const n = type === 13 ? 2 : type === 14 ? 3 : 4;
      const m = new Array(n * n).fill(0);
      for (let i = 0; i < n; i++) m[i * n + i] = b.readInt8(i);
      return m;
    }
    if (VECTORS[type]) return Array.from({ length: VECTORS[type][1] }, (_, i) => b.readInt8(i));
    return undefined;
  }

  element(type, at) {
    if (SCALAR[type]) return SCALAR[type][1](this.b, at);
    if (type === 10) return this.strings[this.b.readUInt32LE(at)];
    if (type === 11 || type === 12) return this.tokens[this.b.readUInt32LE(at)];
    const [kind, n] = VECTORS[type];
    const [size, read] = SCALAR[kind] ?? [4, (b, x) => b.readInt32LE(x)];
    return Array.from({ length: n }, (_, i) => read(this.b, at + i * size));
  }

  elementSize(type) {
    if (SCALAR[type]) return SCALAR[type][0];
    if (type === 10 || type === 11 || type === 12) return 4;
    const [kind, n] = VECTORS[type];
    return (SCALAR[kind]?.[0] ?? 4) * n;
  }

  count(at) {
    return this.version[1] >= 7 ? [this.u64(at), at + 8] : [this.b.readUInt32LE(at), at + 4];
  }

  array(type, at, compressed) {
    const [n, start] = this.count(at);
    if (n === 0) return [];
    if (compressed && (type === 3 || type === 4 || type === 5 || type === 6)) {
      const wide = type === 5 || type === 6;
      return this.ints(start, n, wide).values;
    }
    if (compressed && (type === 7 || type === 8 || type === 9)) {
      const code = String.fromCharCode(this.b[start]);
      if (code === 'i') return this.ints(start + 1, n).values;
      if (code === 't') {
        const lut = this.b.readUInt32LE(start + 1);
        const size = SCALAR[type][0];
        const table = Array.from({ length: lut }, (_, i) => SCALAR[type][1](this.b, start + 5 + i * size));
        return this.ints(start + 5 + lut * size, n).values.map((k) => table[k]);
      }
      throw new Refused('usdc_unreadable', `a compressed array of type ${type} has the code ${code}`);
    }
    if (!SCALAR[type] && !VECTORS[type] && type !== 10 && type !== 11 && type !== 12) return undefined;
    const size = this.elementSize(type);
    return Array.from({ length: n }, (_, i) => this.element(type, start + i * size));
  }

  rel(at) {
    const offset = Number(this.b.readBigInt64LE(at));
    return at + offset;
  }

  list(at, read, size) {
    const n = this.u64(at);
    return { items: Array.from({ length: n }, (_, i) => read(at + 8 + i * size)), end: at + 8 + n * size };
  }

  listOp(at, read, size) {
    const h = this.b[at];
    const op = {};
    let p = at + 1;
    const take = (key) => { const l = this.list(p, read, size); op[key] = l.items; p = l.end; };
    if (h & 1) op.explicit = [];
    if (h & 2) take('explicit');
    if (h & 4) take('added');
    if (h & 32) take('prepended');
    if (h & 64) take('appended');
    if (h & 8) take('deleted');
    if (h & 16) take('ordered');
    return op;
  }

  reference(at) {
    const assetPath = this.strings[this.b.readUInt32LE(at)];
    const primPath = this.paths[this.b.readUInt32LE(at + 4)] ?? '';
    const layerOffset = { offset: this.b.readDoubleLE(at + 8), scale: this.b.readDoubleLE(at + 16) };
    return { ref: { assetPath, primPath: primPath === '/' ? '' : primPath, layerOffset }, end: this.dictionaryEnd(at + 24) };
  }

  payload(at) {
    const assetPath = this.strings[this.b.readUInt32LE(at)];
    const primPath = this.paths[this.b.readUInt32LE(at + 4)] ?? '';
    const withOffset = this.version[1] >= 8;
    const layerOffset = withOffset ? { offset: this.b.readDoubleLE(at + 8), scale: this.b.readDoubleLE(at + 16) } : { offset: 0, scale: 1 };
    return { ref: { assetPath, primPath: primPath === '/' ? '' : primPath, layerOffset }, end: at + (withOffset ? 24 : 8) };
  }

  refListOp(at, one) {
    const h = this.b[at];
    const op = {};
    let p = at + 1;
    const take = (key) => {
      const n = this.u64(p);
      p += 8;
      const items = [];
      for (let i = 0; i < n; i++) { const r = one(p); items.push(r.ref); p = r.end; }
      op[key] = items;
    };
    if (h & 1) op.explicit = [];
    if (h & 2) take('explicit');
    if (h & 4) take('added');
    if (h & 32) take('prepended');
    if (h & 64) take('appended');
    if (h & 8) take('deleted');
    if (h & 16) take('ordered');
    return op;
  }

  dictionaryEnd(at) {
    return this.dictionary(at).end;
  }

  dictionary(at) {
    const n = this.u64(at);
    let p = at + 8;
    const d = {};
    for (let i = 0; i < n; i++) {
      const key = this.strings[this.b.readUInt32LE(p)];
      d[key] = this.value(this.b.readBigUInt64LE(p + 12));
      p = this.rel(p + 4);
    }
    return { value: d, end: p };
  }

  at(type, at) {
    if (SCALAR[type] || VECTORS[type] || type === 10 || type === 11 || type === 12) return this.element(type, at);
    const index32 = (x) => this.b.readUInt32LE(x);
    switch (type) {
      case 31: return this.dictionary(at).value;
      case 32: return this.listOp(at, (x) => this.tokens[index32(x)], 4);
      case 33: return this.listOp(at, (x) => this.strings[index32(x)], 4);
      case 34: return this.listOp(at, (x) => this.paths[index32(x)], 4);
      case 35: return this.refListOp(at, (x) => this.reference(x));
      case 36: case 38: return this.listOp(at, (x) => this.b.readInt32LE(x), 4);
      case 37: case 39: return this.listOp(at, (x) => Number(this.b.readBigInt64LE(x)), 8);
      case 40: return this.list(at, (x) => this.paths[index32(x)], 4).items;
      case 41: return this.list(at, (x) => this.tokens[index32(x)], 4).items;
      case 45: {
        const n = this.u64(at);
        const m = {};
        for (let i = 0; i < n; i++) m[this.strings[index32(at + 8 + i * 8)]] = this.strings[index32(at + 12 + i * 8)];
        return m;
      }
      case 46: return this.timeSamples(at);
      case 47: return { explicit: [this.payload(at).ref] };
      case 48: return this.list(at, (x) => this.b.readDoubleLE(x), 8).items;
      case 49: return this.list(at, (x) => ({ offset: this.b.readDoubleLE(x), scale: this.b.readDoubleLE(x + 8) }), 16).items;
      case 50: return this.list(at, (x) => this.strings[index32(x)], 4).items;
      case 55: return this.refListOp(at, (x) => this.payload(x));
      default: return undefined;
    }
  }

  timeSamples(at) {
    const timesAt = this.rel(at);
    const times = this.value(this.b.readBigUInt64LE(timesAt));
    const valuesStart = timesAt + 8;
    const valuesAt = this.rel(valuesStart);
    const n = this.u64(valuesAt);
    const samples = [];
    for (let i = 0; i < n; i++) samples.push([times[i], this.value(this.b.readBigUInt64LE(valuesAt + 8 + i * 8))]);
    return samples;
  }
}

function shaped(typeName, v) {
  if (v === null || v === undefined) return v;
  const array = typeName.endsWith('[]');
  const one = (x) => (/^matrix/.test(typeName) && Array.isArray(x) && Array.isArray(x[0]) ? x.flat() : x);
  return array ? v.map(one) : one(v);
}

export function readUsdc(bytes) {
  return new Crate(bytes).specs();
}
