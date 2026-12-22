export type Json = { [key: string]: any };
export type Quat = [number, number, number, number];
export type Vec3 = [number, number, number];

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const pad4 = (b: Buffer, fill = 0): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);

export class GlbBuilder {
  readonly json: Json = { asset: { version: '2.0', generator: 'planted twin' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], accessors: [], bufferViews: [], buffers: [] };
  private chunks: Buffer[] = [];
  private size = 0;

  view(bytes: Buffer): number {
    const at = this.size;
    const padded = pad4(bytes);
    this.chunks.push(padded);
    this.size += padded.length;
    this.json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length });
    return this.json.bufferViews.length - 1;
  }

  floats(rows: number[][], type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4', bounds = false): number {
    const width = rows[0]?.length ?? 1;
    const b = Buffer.alloc(rows.length * width * 4);
    rows.forEach((r, i) => r.forEach((v, k) => b.writeFloatLE(v, (i * width + k) * 4)));
    const accessor: Json = { bufferView: this.view(b), componentType: 5126, count: rows.length, type };
    if (bounds) {
      const stored = rows.map((r) => r.map((v) => Math.fround(v)));
      accessor.min = Array.from({ length: width }, (_, k) => Math.min(...stored.map((r) => r[k]!)));
      accessor.max = Array.from({ length: width }, (_, k) => Math.max(...stored.map((r) => r[k]!)));
    }
    this.json.accessors.push(accessor);
    return this.json.accessors.length - 1;
  }

  bytes4(rows: number[][]): number {
    const b = Buffer.from(rows.flat());
    this.json.accessors.push({ bufferView: this.view(b), componentType: 5121, count: rows.length, type: 'VEC4' });
    return this.json.accessors.length - 1;
  }

  indices(list: number[]): number {
    const b = Buffer.alloc(list.length * 4);
    list.forEach((v, i) => b.writeUInt32LE(v, i * 4));
    this.json.accessors.push({ bufferView: this.view(b), componentType: 5125, count: list.length, type: 'SCALAR' });
    return this.json.accessors.length - 1;
  }

  add(list: string, item: Json): number {
    (this.json[list] ??= []).push(item);
    return this.json[list].length - 1;
  }

  write(): Buffer {
    const bin = Buffer.concat(this.chunks);
    const json: Json = { ...this.json, buffers: [{ byteLength: bin.length }] };
    for (const key of ['accessors', 'bufferViews']) if (!json[key].length) delete json[key];
    if (!bin.length) delete json.buffers;
    const text = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
    const parts = [Buffer.alloc(12), Buffer.alloc(8), text];
    if (bin.length) parts.push(Buffer.alloc(8), bin);
    parts[1]!.writeUInt32LE(text.length, 0);
    parts[1]!.writeUInt32LE(JSON_CHUNK, 4);
    if (bin.length) { parts[3]!.writeUInt32LE(bin.length, 0); parts[3]!.writeUInt32LE(BIN_CHUNK, 4); }
    const out = Buffer.concat(parts);
    out.writeUInt32LE(GLB_MAGIC, 0);
    out.writeUInt32LE(2, 4);
    out.writeUInt32LE(out.length, 8);
    return out;
  }
}

export interface Glb { json: Json; bin: Buffer }
export function readGlb(bytes: Uint8Array): Glb {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== GLB_MAGIC) throw Error('it isn\'t a binary glTF file');
  let json: Json | undefined;
  let bin = Buffer.alloc(0);
  for (let at = 12; at + 8 <= b.length;) {
    const size = b.readUInt32LE(at);
    const type = b.readUInt32LE(at + 4);
    if (type === JSON_CHUNK && !json) json = JSON.parse(b.subarray(at + 8, at + 8 + size).toString('utf8')) as Json;
    if (type === BIN_CHUNK) bin = b.subarray(at + 8, at + 8 + size);
    at += 8 + size;
  }
  if (!json) throw Error('the .glb holds no JSON chunk');
  return { json, bin };
}

export function accessorRows(g: Glb, index: number): number[][] {
  const a = g.json.accessors?.[index];
  const view = a && g.json.bufferViews?.[a.bufferView];
  if (!a || !view || a.componentType !== 5126) throw Error(`accessor ${index} isn't a float accessor of the .glb`);
  const width = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 } as Record<string, number>)[a.type]!;
  const stride = view.byteStride ?? width * 4;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, k) => g.bin.readFloatLE(start + i * stride + k * 4)));
}

export const quatMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const about = (axis: 'X' | 'Y' | 'Z', degrees: number): Quat => {
  const half = (degrees * Math.PI) / 360;
  const q: Quat = [0, 0, 0, Math.cos(half)];
  q['XYZ'.indexOf(axis)] = Math.sin(half);
  return q;
};
export const conjugate = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export function rotate(q: Quat, v: Vec3): Vec3 {
  const r = quatMul(quatMul(q, [v[0], v[1], v[2], 0]), conjugate(q));
  return [r[0], r[1], r[2]];
}

function sampled(times: number[], values: number[][], t: number): number[] {
  if (t <= times[0]!) return values[0]!;
  let k = 0;
  while (k + 1 < times.length && times[k + 1]! <= t) k++;
  if (k + 1 >= times.length) return values[k]!;
  const f = (t - times[k]!) / (times[k + 1]! - times[k]!);
  const a = values[k]!;
  const b = values[k + 1]!;
  return a.map((v, i) => v + (b[i]! - v) * f);
}

export function nodeAt(g: Glb, name: string): number {
  const i = (g.json.nodes ?? []).findIndex((n: Json) => n.name === name);
  if (i < 0) throw Error(`the .glb holds no node named ${name}`);
  return i;
}

export function worldPosition(g: Glb, node: number, t: number): Vec3 {
  const clip = (g.json.animations ?? [])[0] as Json | undefined;
  const channel = (n: number, path: string): number[] | undefined => {
    const c = (clip?.channels ?? []).find((x: Json) => x.target?.node === n && x.target?.path === path);
    if (!c) return undefined;
    const s = clip!.samplers[c.sampler];
    return sampled(accessorRows(g, s.input).map((r) => r[0]!), accessorRows(g, s.output), t);
  };
  const parents = new Map<number, number>();
  (g.json.nodes ?? []).forEach((n: Json, i: number) => (n.children ?? []).forEach((c: number) => parents.set(c, i)));
  const chain: number[] = [];
  for (let at: number | undefined = node; at !== undefined; at = parents.get(at)) chain.unshift(at);
  let rotation: Quat = [0, 0, 0, 1];
  let position: Vec3 = [0, 0, 0];
  let scale: Vec3 = [1, 1, 1];
  for (const i of chain) {
    const n = g.json.nodes[i] as Json;
    const local = (channel(i, 'translation') ?? n.translation ?? [0, 0, 0]) as Vec3;
    const turn = (channel(i, 'rotation') ?? n.rotation ?? [0, 0, 0, 1]) as Quat;
    const own = (channel(i, 'scale') ?? n.scale ?? [1, 1, 1]) as Vec3;
    const moved = rotate(rotation, [local[0] * scale[0], local[1] * scale[1], local[2] * scale[2]]);
    position = [position[0] + moved[0], position[1] + moved[1], position[2] + moved[2]];
    rotation = quatMul(rotation, turn);
    scale = [scale[0] * own[0], scale[1] * own[1], scale[2] * own[2]];
  }
  return position;
}

export function clipTimes(g: Glb, name: string): number[][] {
  const clip = (g.json.animations ?? []).find((a: Json) => a.name === name) as Json | undefined;
  if (!clip) return [];
  return [...new Set<number>((clip.samplers ?? []).map((s: Json) => s.input))].map((i) => accessorRows(g, i).map((r) => r[0]!));
}
