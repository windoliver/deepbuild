export type Json = { [key: string]: any };
export type Vec3 = [number, number, number];
export interface Glb { json: Json; bin: Buffer }

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export const isGlb = (bytes: Buffer): boolean => bytes.length >= 4 && bytes.readUInt32LE(0) === GLB_MAGIC;
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const facing = (a: Vec3, b: Vec3, c: Vec3): Vec3 => cross(sub(b, a), sub(c, a));
export const shownVec = (v: readonly number[]): string => `(${v.map((x) => x.toFixed(3)).join(', ')})`;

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

export function rows(g: Glb, index: number): number[][] {
  const a = g.json.accessors?.[index] as Json | undefined;
  if (!a || a.sparse) throw Error(`accessor ${index} is missing or sparse: ${JSON.stringify(a)}`);
  const width = WIDTH[a.type];
  const size = ({ 5126: 4, 5125: 4, 5123: 2, 5121: 1 } as Record<number, number>)[a.componentType];
  if (!width || !size) throw Error(`accessor ${index} is ${a.type} of component ${a.componentType}, which this reader doesn't read`);
  const view = g.json.bufferViews[a.bufferView] as Json;
  const stride = Number(view.byteStride ?? width * size);
  const start = Number(view.byteOffset ?? 0) + Number(a.byteOffset ?? 0);
  const read = (at: number): number => (a.componentType === 5126 ? g.bin.readFloatLE(at) : a.componentType === 5125 ? g.bin.readUInt32LE(at) : a.componentType === 5123 ? g.bin.readUInt16LE(at) : g.bin.readUInt8(at));
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, k) => read(start + i * stride + k * size)));
}

export interface Triangle { node: string; primitive: number; index: number; corners: [Vec3, Vec3, Vec3] }

export function triangles(g: Glb): Triangle[] {
  const out: Triangle[] = [];
  for (const [n, node] of ((g.json.nodes ?? []) as Json[]).entries()) {
    if (node.mesh === undefined) continue;
    for (const [p, prim] of ((g.json.meshes[node.mesh].primitives ?? []) as Json[]).entries()) {
      if ((prim.mode ?? 4) !== 4) throw Error(`node ${node.name ?? n}'s primitive ${p} is mode ${prim.mode}, not triangles`);
      const positions = rows(g, prim.attributes.POSITION) as Vec3[];
      const order = prim.indices === undefined ? positions.map((_, i) => i) : rows(g, prim.indices).map((r) => r[0]!);
      for (let t = 0; t + 2 < order.length; t += 3) {
        out.push({ node: String(node.name ?? `node ${n}`), primitive: p, index: t / 3, corners: [positions[order[t]!]!, positions[order[t + 1]!]!, positions[order[t + 2]!]!] });
      }
    }
  }
  return out;
}

export function weightsAt(g: Glb, anim: Json, node: number, t: number): number[] {
  const channel = (anim.channels as Json[]).find((c) => c.target.node === node && c.target.path === 'weights');
  if (!channel) throw Error(`the clip ${anim.name} keys no weights of node ${node}`);
  const sampler = anim.samplers[channel.sampler] as Json;
  const interpolation = sampler.interpolation ?? 'LINEAR';
  if (interpolation !== 'LINEAR' && interpolation !== 'STEP') throw Error(`the clip ${anim.name} keys its weights ${interpolation}, which this reader doesn't sample`);
  const times = rows(g, sampler.input).map((r) => r[0]!);
  const values = rows(g, sampler.output).map((r) => r[0]!);
  const width = values.length / times.length;
  const at = (i: number) => values.slice(i * width, (i + 1) * width);
  if (t <= times[0]!) return at(0);
  const last = times.length - 1;
  if (t >= times[last]!) return at(last);
  let i = 0;
  while (times[i + 1]! <= t) i++;
  if (interpolation === 'STEP') return at(i);
  const f = (t - times[i]!) / (times[i + 1]! - times[i]!);
  const b = at(i + 1);
  return at(i).map((v, k) => v + (b[k]! - v) * f);
}

export function morphedAt(g: Glb, node: number, weights: number[]): Vec3[] {
  const mesh = g.json.meshes?.[g.json.nodes?.[node]?.mesh] as Json | undefined;
  if (!mesh) throw Error(`node ${node} holds no mesh`);
  return (mesh.primitives as Json[]).flatMap((prim) => {
    const base = rows(g, prim.attributes.POSITION) as Vec3[];
    const targets = ((prim.targets ?? []) as Json[]).map((target) => rows(g, target.POSITION) as Vec3[]);
    if (targets.length !== weights.length) throw Error(`the primitive holds ${targets.length} morph targets and the clip keys ${weights.length} weights`);
    return base.map((v, i) => [0, 1, 2].map((k) => v[k]! + targets.reduce((s, target, w) => s + weights[w]! * target[i]![k]!, 0)) as Vec3);
  });
}

export class GlbWriter {
  readonly json: Json = { asset: { version: '2.0', generator: 'acceptance 5130 test convert' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [] };
  private bin: Buffer = Buffer.alloc(0);

  private view(data: Buffer, target?: number): number {
    const offset = Math.ceil(this.bin.length / 4) * 4;
    this.bin = Buffer.concat([this.bin, Buffer.alloc(offset - this.bin.length), data]);
    this.json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, ...(target !== undefined && { target }) });
    return this.json.bufferViews.length - 1;
  }

  floats(values: number[], type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', target?: number): number {
    const width = WIDTH[type]!;
    const data = Buffer.alloc(values.length * 4);
    values.forEach((v, i) => data.writeFloatLE(v, i * 4));
    const stored = values.map((_, i) => data.readFloatLE(i * 4));
    const min = Array.from({ length: width }, (_, k) => Math.min(...stored.filter((_, i) => i % width === k)));
    const max = Array.from({ length: width }, (_, k) => Math.max(...stored.filter((_, i) => i % width === k)));
    this.json.accessors.push({ bufferView: this.view(data, target), componentType: 5126, count: values.length / width, type, min, max });
    return this.json.accessors.length - 1;
  }

  indices(values: number[]): number {
    const data = Buffer.alloc(values.length * 4);
    values.forEach((v, i) => data.writeUInt32LE(v, i * 4));
    this.json.accessors.push({ bufferView: this.view(data, 34963), componentType: 5125, count: values.length, type: 'SCALAR' });
    return this.json.accessors.length - 1;
  }

  node(name: string, mesh: Json): number {
    this.json.meshes.push({ name, ...mesh });
    this.json.nodes.push({ name, mesh: this.json.meshes.length - 1 });
    this.json.scenes[0].nodes.push(this.json.nodes.length - 1);
    return this.json.nodes.length - 1;
  }

  bytes(): Buffer {
    const pad = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
    const bin = pad(this.bin, 0);
    const json = pad(Buffer.from(JSON.stringify({ ...this.json, buffers: [{ byteLength: bin.length }] })), 0x20);
    const header = Buffer.alloc(12);
    header.writeUInt32LE(GLB_MAGIC, 0);
    header.writeUInt32LE(2, 4);
    header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
    const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
    return Buffer.concat([header, chunk(JSON_CHUNK, json), chunk(BIN_CHUNK, bin)]);
  }
}
