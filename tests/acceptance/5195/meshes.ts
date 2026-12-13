type Json = { [key: string]: any };
export interface Glb { json: Json; bin: Buffer }

const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NORMALIZED_STEP: Record<number, number> = { 5120: 1 / 127, 5121: 1 / 255, 5122: 1 / 32767, 5123: 1 / 65535 };

export function readGlb(bytes: Buffer): Glb {
  if (bytes.toString('latin1', 0, 4) !== 'glTF') throw Error('the mesh is not a binary glTF');
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString('utf8')) as Json;
  const binAt = 20 + length;
  const bin = binAt + 8 <= bytes.length ? bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt)) : Buffer.alloc(0);
  return { json, bin };
}

const unzigzag = (v: number): number => (v & 1 ? ~(v >> 1) : v >> 1) & 255;

function decodeGroup(src: Buffer, at: number, out: Uint8Array, o: number, mode: number): number {
  if (mode === 0) return at;
  if (mode === 3) { out.set(src.subarray(at, at + 16), o); return at + 16; }
  const bits = mode === 1 ? 2 : 4;
  const sentinel = (1 << bits) - 1;
  let extra = at + 2 * bits;
  for (let i = 0; i < 16; i++) {
    const v = (src[at + ((i * bits) >> 3)]! >> (8 - bits - ((i * bits) & 7))) & sentinel;
    out[o + i] = v === sentinel ? src[extra++]! : v;
  }
  return extra;
}

export function decodeMeshoptAttributes(src: Buffer, count: number, stride: number): Buffer {
  if ((src[0]! & 0xf0) !== 0xa0) throw Error('the buffer view is not a meshopt vertex stream (header byte)');
  if ((src[0]! & 0x0f) !== 0) throw Error(`the meshopt vertex stream is version ${src[0]! & 0x0f}; EXT_meshopt_compression names version 0`);
  const last = Uint8Array.from(src.subarray(src.length - stride));
  const out = Buffer.alloc(count * stride);
  const block = Math.min(Math.floor(8192 / stride) & ~15, 256);
  let at = 1;
  for (let first = 0; first < count; first += block) {
    const n = Math.min(block, count - first);
    const aligned = (n + 15) & ~15;
    const groups = aligned / 16;
    for (let k = 0; k < stride; k++) {
      const deltas = new Uint8Array(aligned);
      const header = at;
      at += (groups + 3) >> 2;
      for (let g = 0; g < groups; g++) at = decodeGroup(src, at, deltas, g * 16, (src[header + (g >> 2)]! >> ((g & 3) * 2)) & 3);
      let p = last[k]!;
      for (let i = 0; i < n; i++) { p = (p + unzigzag(deltas[i]!)) & 255; out[(first + i) * stride + k] = p; }
      last[k] = p;
    }
  }
  if (src.length - at !== Math.max(stride, 32)) throw Error(`the meshopt vertex stream ends ${src.length - at} bytes after its blocks, not ${Math.max(stride, 32)}`);
  return out;
}

function unfilterOctahedral(data: Buffer, count: number, stride: number): void {
  const wide = stride === 8;
  const max = wide ? 32767 : 127;
  const f = Math.fround;
  const read = (o: number) => (wide ? data.readInt16LE(o) : data.readInt8(o));
  const write = (v: number, o: number) => (wide ? data.writeInt16LE(v, o) : data.writeInt8(v, o));
  const size = wide ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const o = i * stride;
    let x = read(o);
    let y = read(o + size);
    const z = read(o + 2 * size) - Math.abs(x) - Math.abs(y);
    const t = z < 0 ? z : 0;
    x += x >= 0 ? t : -t;
    y += y >= 0 ? t : -t;
    const l = f(Math.sqrt(f(f(f(x * x) + f(y * y)) + f(z * z))));
    const s = f(max / l);
    const round = (v: number) => Math.trunc(f(f(v * s) + (v >= 0 ? 0.5 : -0.5)));
    write(round(x), o);
    write(round(y), o + size);
    write(round(z), o + 2 * size);
  }
}

function unfilterExponential(data: Buffer, count: number, stride: number): Float64Array {
  const units = new Float64Array((count * stride) / 4);
  for (let i = 0; i < units.length; i++) {
    const v = data.readUInt32LE(i * 4);
    const m = (v << 8) >> 8;
    const e = v >> 24;
    units[i] = 2 ** e;
    data.writeFloatLE(Math.fround(2 ** e * m), i * 4);
  }
  return units;
}

interface View { data: Buffer; stride: number; units?: Float64Array }
function viewOf(g: Glb, index: number): View {
  const view = g.json.bufferViews[index] as Json;
  const ext = view.extensions?.EXT_meshopt_compression as Json | undefined;
  if (ext) {
    if (ext.buffer !== 0) throw Error(`buffer view ${index} compresses buffer ${ext.buffer}, not the .glb's own`);
    if (ext.mode !== 'ATTRIBUTES') throw Error(`buffer view ${index} is meshopt ${ext.mode}, not ATTRIBUTES`);
    const data = decodeMeshoptAttributes(g.bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength), ext.count, ext.byteStride);
    const filter = ext.filter ?? 'NONE';
    if (filter === 'EXPONENTIAL') return { data, stride: ext.byteStride, units: unfilterExponential(data, ext.count, ext.byteStride) };
    if (filter === 'OCTAHEDRAL') unfilterOctahedral(data, ext.count, ext.byteStride);
    else if (filter !== 'NONE') throw Error(`buffer view ${index} uses the meshopt filter ${filter}, which no vertex attribute here takes`);
    return { data, stride: ext.byteStride };
  }
  if (view.buffer !== 0) throw Error(`buffer view ${index} reads buffer ${view.buffer}, not the .glb's own`);
  const from = view.byteOffset ?? 0;
  return { data: g.bin.subarray(from, from + view.byteLength), stride: view.byteStride ?? 0 };
}

function component(data: Buffer, o: number, type: number, normalized: boolean): number {
  switch (type) {
    case 5126: return data.readFloatLE(o);
    case 5120: return normalized ? Math.max(data.readInt8(o) / 127, -1) : data.readInt8(o);
    case 5121: return normalized ? data.readUInt8(o) / 255 : data.readUInt8(o);
    case 5122: return normalized ? Math.max(data.readInt16LE(o) / 32767, -1) : data.readInt16LE(o);
    case 5123: return normalized ? data.readUInt16LE(o) / 65535 : data.readUInt16LE(o);
    case 5125: return data.readUInt32LE(o);
    default: throw Error(`component type ${type} isn't a glTF vertex component type`);
  }
}

export interface Column { rows: number[][]; steps: number[][]; whole: boolean }
export function readAccessor(g: Glb, index: number): Column {
  const a = g.json.accessors[index] as Json;
  if (a.sparse) throw Error(`accessor ${index} is sparse`);
  const width = WIDTH[a.type]!;
  const size = BYTES[a.componentType]!;
  const whole = a.componentType !== 5126 && a.normalized !== true;
  const code = a.componentType === 5126 ? 0 : whole ? Number.NaN : NORMALIZED_STEP[a.componentType]!;
  if (a.bufferView === undefined) return { rows: Array.from({ length: a.count }, () => new Array<number>(width).fill(0)), steps: Array.from({ length: a.count }, () => new Array<number>(width).fill(code)), whole };
  const { data, stride, units } = viewOf(g, a.bufferView);
  const pitch = stride || width * size;
  const rows: number[][] = [];
  const steps: number[][] = [];
  for (let i = 0; i < a.count; i++) {
    const row: number[] = [];
    const step: number[] = [];
    for (let c = 0; c < width; c++) {
      const o = (a.byteOffset ?? 0) + i * pitch + c * size;
      row.push(component(data, o, a.componentType, a.normalized === true));
      step.push(units && a.componentType === 5126 ? units[o / 4]! : code);
    }
    rows.push(row);
    steps.push(step);
  }
  return { rows, steps, whole };
}

export interface Primitive { at: string; attributes: Record<string, number> }
export function primitivesOf(g: Glb): Primitive[] {
  return ((g.json.meshes ?? []) as Json[]).flatMap((m, mi) => (m.primitives as Json[]).map((p, pi) => ({ at: `mesh ${mi} primitive ${pi}`, attributes: p.attributes as Record<string, number> })));
}

export const KEPT = /^(NORMAL|TANGENT|TEXCOORD_\d+)$/;
export const keptNamesOf = (g: Glb): string[] => [...new Set(primitivesOf(g).flatMap((p) => Object.keys(p.attributes)))].filter((n) => KEPT.test(n)).sort();

export interface Vertices { names: string[]; rows: number[][][]; steps: number[][][]; whole: string[] }
export function verticesOf(g: Glb, names: string[]): Vertices {
  const rows: number[][][] = [];
  const steps: number[][][] = [];
  const whole: string[] = [];
  for (const p of primitivesOf(g)) {
    const columns = names.map((n) => readAccessor(g, p.attributes[n]!));
    columns.forEach((c, k) => { if (c.whole) whole.push(`${p.at} stores ${names[k]} as integers that aren't normalized: whole numbers, which no material's texture transform dequantizes on this mesh`); });
    const count = Math.min(...columns.map((c) => c.rows.length));
    for (let i = 0; i < count; i++) { rows.push(columns.map((c) => c.rows[i]!)); steps.push(columns.map((c) => c.steps[i]!)); }
  }
  return { names, rows, steps, whole };
}

const bits = (values: number[]): string => Array.from(new Uint32Array(Float32Array.from(values).buffer)).map((b) => b.toString(16)).join(',');
const shown = (values: number[]): string => `(${values.map((v) => Math.fround(v)).join(', ')})`;

export function missingAttributes(input: Glb, output: Glb): string[] {
  const names = keptNamesOf(input);
  return primitivesOf(output).flatMap((p) => names.filter((n) => p.attributes[n] === undefined).map((n) => `${p.at} lacks ${n}`));
}

export function bitForBit(input: Glb, output: Glb): string[] {
  const names = keptNamesOf(input);
  const missing = missingAttributes(input, output);
  if (missing.length) return missing;
  const a = verticesOf(input, names);
  const b = verticesOf(output, names);
  const found: string[] = [];
  names.forEach((name, k) => {
    const kept = new Set(a.rows.map((r) => bits(r[k]!)));
    const off = b.rows.findIndex((r) => !kept.has(bits(r[k]!)));
    if (off >= 0) found.push(`${name}: output vertex ${off} holds ${shown(b.rows[off]![k]!)}, which no input vertex holds bit for bit (${b.rows.filter((r) => !kept.has(bits(r[k]!))).length} of ${b.rows.length} such)`);
  });
  const whole = new Set(a.rows.map((r) => bits(r.flat())));
  const outWhole = new Set(b.rows.map((r) => bits(r.flat())));
  const stray = b.rows.filter((r) => !whole.has(bits(r.flat()))).length;
  if (stray) found.push(`${stray} of ${b.rows.length} output vertices hold ${names.join(', ')} together as no input vertex does`);
  const lost = a.rows.filter((r) => !outWhole.has(bits(r.flat()))).length;
  if (lost) found.push(`${lost} of ${a.rows.length} input vertices' ${names.join(', ')} are on no output vertex`);
  return found;
}

const within = (x: number[][], y: number[][], step: number[][]): boolean => x.every((xs, k) => xs.every((v, c) => Math.abs(v - Math.fround(y[k]![c]!)) <= step[k]![c]!));
const near = (x: number[], y: number[], step: number[]): boolean => x.every((v, c) => Math.abs(v - Math.fround(y[c]!)) <= step[c]!);

export function withinStep(input: Glb, output: Glb): string[] {
  const names = keptNamesOf(input);
  const missing = missingAttributes(input, output);
  if (missing.length) return missing;
  const a = verticesOf(input, names);
  const b = verticesOf(output, names);
  if (b.whole.length) return b.whole;
  const found: string[] = [];
  names.forEach((name, k) => {
    const distinct = [...new Map(a.rows.map((r) => [bits(r[k]!), r[k]!])).values()];
    const off = b.rows.map((_, i) => i).filter((i) => !distinct.some((v) => near(b.rows[i]![k]!, v, b.steps[i]![k]!)));
    if (off.length) found.push(`${name}: output vertex ${off[0]} holds ${shown(b.rows[off[0]!]![k]!)}, more than its step (${b.steps[off[0]!]![k]!.join(', ')}) from every input vertex's (${off.length} of ${b.rows.length} such)`);
  });
  const stray = b.rows.filter((r, i) => !a.rows.some((s) => within(r, s, b.steps[i]!))).length;
  if (stray) found.push(`${stray} of ${b.rows.length} output vertices are more than a step from every input vertex in ${names.join(', ')} together`);
  const lost = a.rows.filter((s) => !b.rows.some((r, i) => within(r, s, b.steps[i]!))).length;
  if (lost) found.push(`${lost} of ${a.rows.length} input vertices have no output vertex within a step in ${names.join(', ')} together`);
  return found;
}
