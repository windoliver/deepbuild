const MAGIC = 'GEOSHAP1';
const HEADER = 64;
const TYPES = { f64: 0, f32: 1, i32: 2, str: 3, i64: 4, bool: 5 };
const WIDE = { 0: 8, 1: 4, 2: 4, 3: 8, 4: 8, 5: 1 };

const aligned = (n) => Math.ceil(n / 8) * 8;

class Writer {
  constructor() { this.parts = []; this.at = HEADER; }
  pad() {
    const to = aligned(this.at);
    if (to > this.at) { this.parts.push(Buffer.alloc(to - this.at)); this.at = to; }
  }
  put(buf) { this.pad(); const at = this.at; this.parts.push(buf); this.at += buf.length; return at; }
}

const u32s = (v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
const i32s = (v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeInt32LE(x, i * 4)); return b; };
const f64s = (v) => { const b = Buffer.alloc(v.length * 8); v.forEach((x, i) => b.writeDoubleLE(x, i * 8)); return b; };
const starts = (lengths) => { const out = [0]; for (const n of lengths) out.push(out[out.length - 1] + n); return out; };

export function encodeShapes({ arcs, regions, columns, lines = [] }) {
  const keys = regions.map((r) => Buffer.from(r.key, 'utf8'));
  const text = [...keys];
  let textBytes = keys.reduce((n, k) => n + k.length, 0);
  const keyStarts = starts(keys.map((k) => k.length));
  const placed = new Map();
  const put = (s) => {
    const found = placed.get(s);
    if (found) return found;
    const b = Buffer.from(s, 'utf8');
    const at = [textBytes, b.length];
    text.push(b);
    textBytes += b.length;
    placed.set(s, at);
    return at;
  };
  const rows = regions.flatMap((r) => r.rows);
  const polygons = regions.flatMap((r) => r.polygons);
  const rings = polygons.flat();
  const refs = rings.flat();
  const points = arcs.flat();
  const w = new Writer();
  w.put(u32s(starts(arcs.map((a) => a.length))));
  w.put(f64s(points.flat()));
  w.put(u32s(starts(regions.map((r) => r.polygons.length))));
  w.put(u32s(starts(polygons.map((p) => p.length))));
  w.put(u32s(starts(rings.map((r) => r.length))));
  w.put(i32s(refs));
  w.put(u32s(keyStarts));
  w.put(u32s(starts(regions.map((r) => r.rows.length))));
  w.put(f64s(rows.flatMap((r) => [r.from, r.to])));
  const names = columns.map((c) => put(c.name));
  const cellsOf = (c, cells) => {
    switch (TYPES[c.type]) {
      case 0: return f64s(cells);
      case 2: return i32s(cells);
      case 4: { const b = Buffer.alloc(cells.length * 8); cells.forEach((x, i) => b.writeBigInt64LE(BigInt(x), i * 8)); return b; }
      case 5: return Buffer.from(cells.map((x) => (x ? 1 : 0)));
      case 3: return u32s(cells.flatMap((s) => put(s)));
      default: throw Error(`a column of type ${c.type}`);
    }
  };
  const values = columns.map((c, k) => cellsOf(c, rows.map((r) => r.cells[k])));
  const lineRows = lines.flatMap((l) => l.rows);
  const lineKeys = lines.map((l) => put(l.key));
  const lineValues = columns.map((c, k) => cellsOf(c, lineRows.map((r) => r.cells[k])));
  w.pad();
  const headsAt = w.at;
  let at = aligned(headsAt + 16 * columns.length);
  const valueAt = values.map((v) => { const here = at; at = aligned(at + v.length); return here; });
  w.put(u32s(columns.flatMap((c, k) => [names[k][0], names[k][1], TYPES[c.type], valueAt[k]])));
  values.forEach((v) => w.put(v));
  w.put(Buffer.concat(text));
  if (lines.length) {
    w.put(u32s(starts(lines.map((l) => l.refs.length))));
    w.put(i32s(lines.flatMap((l) => l.refs)));
    w.put(u32s(lineKeys.flat()));
    w.put(u32s(starts(lines.map((l) => l.rows.length))));
    w.put(f64s(lineRows.flatMap((r) => [r.from, r.to])));
    lineValues.forEach((v) => w.put(v));
  }
  w.pad();
  const header = Buffer.alloc(HEADER);
  header.write(MAGIC, 0, 'latin1');
  [1, arcs.length, points.length, regions.length, polygons.length, rings.length, refs.length, rows.length, columns.length, textBytes, lines.length, lines.reduce((n, l) => n + l.refs.length, 0), lineRows.length]
    .forEach((v, i) => header.writeUInt32LE(v, 8 + 4 * i));
  return Buffer.concat([header, ...w.parts]);
}

export function decodeShapes(bytes) {
  if (bytes.length < HEADER || bytes.toString('latin1', 0, 8) !== MAGIC) throw Error('it is no geo.shapes@1 asset');
  const h = Array.from({ length: 13 }, (_, i) => bytes.readUInt32LE(8 + 4 * i));
  if (h[0] !== 1) throw Error(`it is version ${h[0]}, not 1`);
  const [, A, P, G, Y, Q, F, N, C, T, L, R, M] = h;
  let at = HEADER;
  const section = (len) => { const from = aligned(at); at = from + len; if (at > bytes.length) throw Error('it ends inside a section'); return from; };
  const u32 = (n) => { const o = section(n * 4); return Array.from({ length: n }, (_, i) => bytes.readUInt32LE(o + i * 4)); };
  const i32 = (n) => { const o = section(n * 4); return Array.from({ length: n }, (_, i) => bytes.readInt32LE(o + i * 4)); };
  const f64 = (n) => { const o = section(n * 8); return Array.from({ length: n }, (_, i) => bytes.readDoubleLE(o + i * 8)); };
  const arcStart = u32(A + 1);
  const flat = f64(2 * P);
  const regionPolygon = u32(G + 1);
  const polygonRing = u32(Y + 1);
  const ringRef = u32(Q + 1);
  const refs = i32(F);
  const regionKey = u32(G + 1);
  const regionRow = u32(G + 1);
  const periods = f64(2 * N);
  const heads = u32(4 * C);
  const raw = [];
  for (let c = 0; c < C; c++) {
    const [, , type, offset] = heads.slice(4 * c, 4 * c + 4);
    at = offset;
    raw.push([type, section(N * WIDE[type])]);
  }
  const textAt = section(T);
  const textOf = (o, n) => bytes.toString('utf8', textAt + o, textAt + o + n);
  const lineArc = L ? u32(L + 1) : [];
  const lineRefs = L ? i32(R) : [];
  const lineKey = L ? u32(2 * L) : [];
  const lineRow = L ? u32(L + 1) : [];
  const linePeriods = L ? f64(2 * M) : [];
  const lineRaw = L ? raw.map(([type]) => [type, section(M * WIDE[type])]) : [];
  const cellsAt = (type, o, n) => Array.from({ length: n }, (_, i) => {
    switch (type) {
      case 0: return bytes.readDoubleLE(o + 8 * i);
      case 1: return bytes.readFloatLE(o + 4 * i);
      case 2: return bytes.readInt32LE(o + 4 * i);
      case 3: return textOf(bytes.readUInt32LE(o + 8 * i), bytes.readUInt32LE(o + 8 * i + 4));
      case 4: return Number(bytes.readBigInt64LE(o + 8 * i));
      case 5: return bytes[o + i] === 1;
      default: throw Error(`a column of type ${type}`);
    }
  });
  const points = Array.from({ length: P }, (_, i) => [flat[2 * i], flat[2 * i + 1]]);
  const arcs = Array.from({ length: A }, (_, a) => points.slice(arcStart[a], arcStart[a + 1]));
  const columns = raw.map(([type, o], c) => {
    const name = textOf(heads[4 * c], heads[4 * c + 1]);
    const lineCells = lineRaw[c] ? cellsAt(type, lineRaw[c][1], M) : [];
    return { name, type: Object.keys(TYPES).find((k) => TYPES[k] === type), cells: cellsAt(type, o, N), lineCells };
  });
  const regions = Array.from({ length: G }, (_, g) => ({
    key: textOf(regionKey[g], regionKey[g + 1] - regionKey[g]),
    polygons: Array.from({ length: regionPolygon[g + 1] - regionPolygon[g] }, (_, k) => {
      const y = regionPolygon[g] + k;
      return Array.from({ length: polygonRing[y + 1] - polygonRing[y] }, (_, j) => {
        const q = polygonRing[y] + j;
        return refs.slice(ringRef[q], ringRef[q + 1]);
      });
    }),
    rows: Array.from({ length: regionRow[g + 1] - regionRow[g] }, (_, k) => regionRow[g] + k),
  }));
  const rows = Array.from({ length: N }, (_, i) => ({ from: periods[2 * i], to: periods[2 * i + 1] }));
  const lines = Array.from({ length: L }, (_, l) => ({
    key: textOf(lineKey[2 * l], lineKey[2 * l + 1]),
    refs: lineRefs.slice(lineArc[l], lineArc[l + 1]),
    rows: Array.from({ length: lineRow[l + 1] - lineRow[l] }, (_, k) => lineRow[l] + k),
  }));
  const lineRows = Array.from({ length: M }, (_, i) => ({ from: linePeriods[2 * i], to: linePeriods[2 * i + 1] }));
  return { arcs, regions, rows, columns, lines, lineRows };
}

export function ringPoints(arcs, ring) {
  const out = [];
  for (const ref of ring) {
    const arc = arcs[Math.abs(ref) - 1];
    const run = ref > 0 ? arc : [...arc].reverse();
    out.push(...(out.length ? run.slice(1) : run));
  }
  if (out.length > 1) out.pop();
  return out;
}
