type Json = { [key: string]: any };
export type Vec3 = [number, number, number];
export interface Glb { json: Json; bin: Buffer }

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export const isGlb = (bytes: Buffer): boolean => bytes.length >= 4 && bytes.readUInt32LE(0) === GLB_MAGIC;

export function readGlb(bytes: Buffer): Glb {
  if (!isGlb(bytes) || bytes.length < 20) throw Error('the file is not a binary glTF file');
  let json: Json | undefined;
  let bin: Buffer = Buffer.alloc(0);
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32LE(at);
    const type = bytes.readUInt32LE(at + 4);
    const body = bytes.subarray(at + 8, at + 8 + size);
    if (type === JSON_CHUNK && !json) json = JSON.parse(body.toString('utf8')) as Json;
    if (type === BIN_CHUNK && !bin.length) bin = Buffer.from(body);
    at += 8 + size;
  }
  if (!json) throw Error('the .glb holds no JSON chunk');
  return { json, bin };
}

const padded = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
export function writeGlb(g: Glb): Buffer {
  const bin = padded(g.bin, 0);
  const json = padded(Buffer.from(JSON.stringify({ ...g.json, buffers: [{ byteLength: bin.length }] })), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([header, chunk(JSON_CHUNK, json), chunk(BIN_CHUNK, bin)]);
}

export function floats(g: Glb, index: number): { width: number; values: number[] } {
  const a = g.json.accessors?.[index] as Json | undefined;
  if (!a || a.componentType !== 5126 || a.sparse) throw Error(`accessor ${index} is not a plain float accessor: ${JSON.stringify(a)}`);
  const width = WIDTH[a.type]!;
  const view = g.json.bufferViews[a.bufferView] as Json;
  const stride = Number(view.byteStride ?? width * 4);
  const start = Number(view.byteOffset ?? 0) + Number(a.byteOffset ?? 0);
  const values: number[] = [];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < width; k++) values.push(g.bin.readFloatLE(start + i * stride + k * 4));
  return { width, values };
}

function appendFloats(g: Glb, values: number[], type: string): number {
  const offset = Math.ceil(g.bin.length / 4) * 4;
  const data = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => data.writeFloatLE(v, i * 4));
  g.bin = Buffer.concat([g.bin, Buffer.alloc(offset - g.bin.length), data]);
  g.json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length });
  const accessor: Json = { bufferView: g.json.bufferViews.length - 1, componentType: 5126, count: values.length / WIDTH[type]!, type };
  if (type === 'SCALAR') { accessor.min = [Math.min(...values)]; accessor.max = [Math.max(...values)]; }
  g.json.accessors.push(accessor);
  return g.json.accessors.length - 1;
}

function sampleAt(times: number[], values: number[], width: number, t: number, quaternion: boolean): number[] {
  const at = (i: number) => values.slice(i * width, (i + 1) * width);
  if (t <= times[0]!) return at(0);
  const last = times.length - 1;
  if (t >= times[last]!) return at(last);
  let i = 0;
  while (times[i + 1]! < t) i++;
  const f = (t - times[i]!) / (times[i + 1]! - times[i]!);
  const a = at(i);
  let b = at(i + 1);
  if (quaternion && a.reduce((s, v, k) => s + v * b[k]!, 0) < 0) b = b.map((v) => -v);
  const mixed = a.map((v, k) => v + (b[k]! - v) * f);
  if (!quaternion) return mixed;
  const n = Math.hypot(...mixed);
  return mixed.map((v) => v / n);
}

export function resampledAt(bytes: Buffer, fps: number): Buffer {
  const g = readGlb(bytes);
  for (const anim of (g.json.animations ?? []) as Json[]) {
    const rotationSamplers = new Set((anim.channels as Json[]).filter((c) => c.target.path === 'rotation').map((c) => c.sampler));
    const newInputs = new Map<number, { index: number; times: number[] }>();
    anim.samplers.forEach((s: Json, n: number) => {
      const times = floats(g, s.input).values;
      const end = times[times.length - 1]!;
      if (!newInputs.has(s.input)) {
        const resampled = Array.from({ length: Math.floor(end * fps + 1e-6) + 1 }, (_, k) => k / fps);
        newInputs.set(s.input, { index: appendFloats(g, resampled, 'SCALAR'), times: resampled });
      }
      const { index, times: resampled } = newInputs.get(s.input)!;
      const out = floats(g, s.output);
      const width = (out.values.length / times.length) | 0;
      const values = resampled.flatMap((t) => sampleAt(times, out.values, width, t, rotationSamplers.has(n)));
      const type = g.json.accessors[s.output].type as string;
      s.output = appendFloats(g, values, type);
      s.input = index;
    });
  }
  return writeGlb(g);
}

type Matrix = number[];
const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a: Matrix, b: Matrix): Matrix {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
function trs(t: number[], q: number[], s: number[]): Matrix {
  const [tx, ty, tz] = t as Vec3;
  const [x, y, z, w] = q as [number, number, number, number];
  const [sx, sy, sz] = s as Vec3;
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

export function worldsAt(g: Glb, anim: Json, t: number): Matrix[] {
  const posed = (g.json.nodes as Json[]).map((n) => ({ translation: n.translation ?? [0, 0, 0], rotation: n.rotation ?? [0, 0, 0, 1], scale: n.scale ?? [1, 1, 1], matrix: n.matrix as Matrix | undefined }));
  for (const c of anim.channels as Json[]) {
    if (!['translation', 'rotation', 'scale'].includes(c.target.path)) continue;
    const s = anim.samplers[c.sampler] as Json;
    const out = floats(g, s.output);
    (posed[c.target.node] as Json)[c.target.path] = sampleAt(floats(g, s.input).values, out.values, out.width, t, c.target.path === 'rotation');
  }
  const worlds: Matrix[] = new Array(posed.length);
  const visit = (i: number, parent: Matrix) => {
    const p = posed[i]!;
    worlds[i] = multiply(parent, p.matrix ?? trs(p.translation, p.rotation, p.scale));
    for (const child of (g.json.nodes[i].children ?? []) as number[]) visit(child, worlds[i]!);
  };
  for (const root of (g.json.scenes?.[g.json.scene ?? 0]?.nodes ?? []) as number[]) visit(root, IDENTITY);
  return worlds;
}

export function keyTimes(g: Glb, anim: Json, node: number, path: string): number[] {
  const c = (anim.channels as Json[]).find((x) => x.target.node === node && x.target.path === path);
  if (!c) throw Error(`the clip ${anim.name} keys no ${path} of node ${node}`);
  return floats(g, anim.samplers[c.sampler].input).values;
}

export function boneDirectionPerKey(bytes: Buffer, from: string, to: string): { t: number; direction: Vec3 }[] {
  const g = readGlb(bytes);
  const index = (name: string) => { const i = (g.json.nodes as Json[]).findIndex((n) => n.name === name); if (i < 0) throw Error(`the .glb has no node ${name}`); return i; };
  const [a, b] = [index(from), index(to)];
  const anim = g.json.animations?.[0] as Json | undefined;
  if (!anim) throw Error('the .glb holds no clip');
  return keyTimes(g, anim, a, 'rotation').map((t) => {
    const w = worldsAt(g, anim, t);
    const d = [0, 1, 2].map((k) => w[b]![12 + k]! - w[a]![12 + k]!);
    const n = Math.hypot(...d);
    return { t, direction: d.map((v) => v / n) as Vec3 };
  });
}
