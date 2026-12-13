type Json = { [key: string]: any };
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Matrix = number[];
export interface Glb { json: Json; bin: Buffer }

export const isGlb = (bytes: Buffer): boolean => bytes.length >= 4 && bytes.readUInt32LE(0) === 0x46546c67;

export function readGlb(bytes: Buffer): Glb {
  if (!isGlb(bytes) || bytes.length < 20) throw Error('the file is not a binary glTF file');
  let json: Json | undefined;
  let bin: Buffer = Buffer.alloc(0);
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32LE(at);
    const type = bytes.readUInt32LE(at + 4);
    const body = bytes.subarray(at + 8, at + 8 + size);
    if (type === 0x4e4f534a && !json) json = JSON.parse(body.toString('utf8')) as Json;
    if (type === 0x004e4942 && !bin.length) bin = body;
    at += 8 + size;
  }
  if (!json) throw Error('the .glb holds no JSON chunk');
  return { json, bin };
}

const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMPONENT: Record<number, [number, (b: Buffer, at: number) => number]> = {
  5126: [4, (b, at) => b.readFloatLE(at)],
  5121: [1, (b, at) => b.readUInt8(at)],
  5123: [2, (b, at) => b.readUInt16LE(at)],
  5125: [4, (b, at) => b.readUInt32LE(at)],
};

export function readAccessor(g: Glb, index: number): number[][] {
  const a = g.json.accessors?.[index] as Json | undefined;
  if (!a || a.sparse) throw Error(`accessor ${index} is missing or sparse`);
  const width = WIDTH[a.type as string];
  const component = COMPONENT[a.componentType as number];
  if (!width || !component || a.normalized) throw Error(`accessor ${index} is ${a.type} of component ${a.componentType}${a.normalized ? ' normalized' : ''}, which this reader doesn't read`);
  const [size, read] = component;
  const view = g.json.bufferViews?.[a.bufferView] as Json | undefined;
  if (!view || view.buffer !== 0 || g.json.buffers?.[0]?.uri !== undefined) throw Error(`accessor ${index} doesn't read from the .glb's binary chunk`);
  const stride = Number(view.byteStride ?? width * size);
  const start = Number(view.byteOffset ?? 0) + Number(a.byteOffset ?? 0);
  const rows: number[][] = [];
  for (let i = 0; i < a.count; i++) rows.push(Array.from({ length: width }, (_, k) => read(g.bin, start + i * stride + k * size)));
  return rows;
}

export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
export function trs(t: number[], q: number[], s: number[]): Matrix {
  const [x, y, z, w] = q as Quat;
  const [sx, sy, sz] = s as Vec3;
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
}
export const translation = (t: Vec3): Matrix => trs(t, [0, 0, 0, 1], [1, 1, 1]);

export function quatMultiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}
export function axisAngle(axis: 'X' | 'Y' | 'Z', degrees: number): Quat {
  const h = (degrees * Math.PI) / 360;
  const s = Math.sin(h);
  return [axis === 'X' ? s : 0, axis === 'Y' ? s : 0, axis === 'Z' ? s : 0, Math.cos(h)];
}
function slerp(a: number[], b: number[], f: number): number[] {
  let dot = a.reduce((sum, v, i) => sum + v * b[i]!, 0);
  const to = dot < 0 ? b.map((v) => -v) : b;
  dot = Math.abs(dot);
  if (dot > 1 - 1e-12) return a.map((v, i) => v + (to[i]! - v) * f);
  const theta = Math.acos(Math.min(1, dot));
  const s = Math.sin(theta);
  const wa = Math.sin((1 - f) * theta) / s;
  const wb = Math.sin(f * theta) / s;
  return a.map((v, i) => v * wa + to[i]! * wb);
}

export interface Channel { node: number; path: string; times: number[]; values: number[][]; interpolation: string }

export function animationNamed(g: Glb, name: string): Channel[] | undefined {
  const anim = ((g.json.animations ?? []) as Json[]).find((a) => a.name === name);
  if (!anim) return undefined;
  return (anim.channels as Json[]).map((c) => {
    const s = anim.samplers[c.sampler] as Json;
    const interpolation = String(s.interpolation ?? 'LINEAR');
    const times = readAccessor(g, s.input).map((r) => r[0]!);
    const out = readAccessor(g, s.output);
    const values = c.target.path === 'weights' ? chunk(out.map((r) => r[0]!), out.length / times.length) : out;
    return { node: c.target.node as number, path: String(c.target.path), times, values, interpolation };
  });
}
function chunk(flat: number[], width: number): number[][] {
  const rows: number[][] = [];
  for (let i = 0; i < flat.length; i += width) rows.push(flat.slice(i, i + width));
  return rows;
}

export function sample(c: Channel, t: number): number[] {
  if (c.interpolation === 'CUBICSPLINE') throw Error(`the channel ${c.path} of node ${c.node} is CUBICSPLINE, not LINEAR`);
  const { times, values } = c;
  if (t <= times[0]!) return values[0]!;
  if (t >= times[times.length - 1]!) return values[values.length - 1]!;
  let k = 0;
  while (times[k + 1]! < t) k++;
  if (c.interpolation === 'STEP') return values[k]!;
  const f = (t - times[k]!) / (times[k + 1]! - times[k]!);
  if (c.path === 'rotation') return slerp(values[k]!, values[k + 1]!, f);
  return values[k]!.map((v, i) => v + (values[k + 1]![i]! - v) * f);
}

export function nodeNamed(g: Glb, name: string): number {
  const found = ((g.json.nodes ?? []) as Json[]).flatMap((n, i) => (n.name === name ? [i] : []));
  if (found.length !== 1) throw Error(`the .glb holds ${found.length} nodes named ${name}`);
  return found[0]!;
}

export function worldMatrices(g: Glb, clip: Channel[] = [], t = 0): Map<number, Matrix> {
  const nodes = (g.json.nodes ?? []) as Json[];
  const posed = new Map<string, number[]>();
  for (const c of clip) if (c.path !== 'weights') posed.set(`${c.node}/${c.path}`, sample(c, t));
  const local = (i: number): Matrix => {
    const n = nodes[i]!;
    if (Array.isArray(n.matrix)) return n.matrix.map(Number);
    return trs(posed.get(`${i}/translation`) ?? n.translation ?? [0, 0, 0], posed.get(`${i}/rotation`) ?? n.rotation ?? [0, 0, 0, 1], posed.get(`${i}/scale`) ?? n.scale ?? [1, 1, 1]);
  };
  const world = new Map<number, Matrix>();
  const visit = (i: number, parent: Matrix) => {
    const m = multiply(parent, local(i));
    world.set(i, m);
    for (const child of (nodes[i]!.children ?? []) as number[]) visit(child, m);
  };
  const scene = g.json.scenes?.[g.json.scene ?? 0] as Json | undefined;
  for (const root of (scene?.nodes ?? []) as number[]) visit(root, IDENTITY);
  return world;
}

export const positionOf = (m: Matrix): Vec3 => [m[12]!, m[13]!, m[14]!];
export function direction(from: Vec3, to: Vec3): Vec3 {
  const d = to.map((v, k) => v - from[k]!) as Vec3;
  const length = Math.hypot(...d);
  return d.map((v) => v / length) as Vec3;
}
export const within = (got: number[], want: number[], tolerance: number): boolean => got.length === want.length && got.every((v, k) => Math.abs(v - want[k]!) <= tolerance);

export class GlbWriter {
  json: Json = { asset: { version: '2.0', generator: 'deepbuild acceptance 1988' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], accessors: [], bufferViews: [], buffers: [] };
  private parts: Buffer[] = [];
  private length = 0;
  accessor(rows: number[][], type: string, componentType = 5126, bounds = false): number {
    const flat = rows.flat();
    const size = componentType === 5126 || componentType === 5125 ? 4 : componentType === 5123 ? 2 : 1;
    const bytes = Buffer.alloc(Math.ceil((flat.length * size) / 4) * 4);
    flat.forEach((v, i) => {
      if (componentType === 5126) bytes.writeFloatLE(v, i * 4);
      else if (componentType === 5125) bytes.writeUInt32LE(v, i * 4);
      else if (componentType === 5123) bytes.writeUInt16LE(v, i * 2);
      else bytes.writeUInt8(v, i);
    });
    this.json.bufferViews.push({ buffer: 0, byteOffset: this.length, byteLength: flat.length * size });
    this.parts.push(bytes);
    this.length += bytes.length;
    const accessor: Json = { bufferView: this.json.bufferViews.length - 1, componentType, count: rows.length, type };
    if (bounds) {
      accessor.min = rows[0]!.map((_, k) => Math.min(...rows.map((r) => Math.fround(r[k]!))));
      accessor.max = rows[0]!.map((_, k) => Math.max(...rows.map((r) => Math.fround(r[k]!))));
    }
    this.json.accessors.push(accessor);
    return this.json.accessors.length - 1;
  }
  bytes(): Buffer {
    const bin = Buffer.concat(this.parts);
    this.json.buffers = [{ byteLength: bin.length }];
    const pad = (b: Buffer, fill: number) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);
    const jsonChunk = pad(Buffer.from(JSON.stringify(this.json), 'utf8'), 0x20);
    const head = (length: number, type: number) => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
    return Buffer.concat([header, head(jsonChunk.length, 0x4e4f534a), jsonChunk, head(bin.length, 0x004e4942), bin]);
  }
}
