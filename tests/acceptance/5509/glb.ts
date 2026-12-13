// The one-file mesh sequence a convert writes (one root node per frame in scenes[0].nodes, a child per mesh
// named by its full Alembic path, a POSITION per frame, extras.sequence), written and read here without the
// converter or the job's check.
import type { Vec3 } from './abc.ts';

export interface Frame { P: Vec3[]; indices: number[] }

/** Frames that hold the same index list share one indices accessor, as the convert's output does. */
export function writeSequence(path: string, rate: number, frames: Frame[]): Buffer {
  const chunks: Buffer[] = [];
  let length = 0;
  const views: object[] = [];
  const accessors: object[] = [];
  const view = (b: Buffer, target: number): number => { views.push({ buffer: 0, byteOffset: length, byteLength: b.length, target }); chunks.push(b); length += b.length; return views.length - 1; };
  const shared = new Map<string, number>();
  const indexAccessor = (idx: number[]): number => {
    const k = idx.join(',');
    if (!shared.has(k)) {
      const b = Buffer.alloc(idx.length * 4);
      idx.forEach((v, i) => b.writeUInt32LE(v, i * 4));
      accessors.push({ bufferView: view(b, 34963), componentType: 5125, count: idx.length, type: 'SCALAR' });
      shared.set(k, accessors.length - 1);
    }
    return shared.get(k)!;
  };
  const nodes: object[] = [];
  const meshes: object[] = [];
  const roots: number[] = [];
  frames.forEach((f, i) => {
    const b = Buffer.alloc(f.P.length * 12);
    f.P.flat().forEach((v, k) => b.writeFloatLE(v, k * 4));
    const min = [0, 1, 2].map((k) => Math.min(...f.P.map((p) => Math.fround(p[k]!))));
    const max = [0, 1, 2].map((k) => Math.max(...f.P.map((p) => Math.fround(p[k]!))));
    accessors.push({ bufferView: view(b, 34962), componentType: 5126, count: f.P.length, type: 'VEC3', min, max });
    const position = accessors.length - 1;
    meshes.push({ name: `${path} frame ${i}`, primitives: [{ attributes: { POSITION: position }, indices: indexAccessor(f.indices), mode: 4 }] });
    nodes.push({ name: path, mesh: meshes.length - 1 });
    nodes.push({ name: `frame ${i}`, children: [nodes.length - 1] });
    roots.push(nodes.length - 1);
  });
  const json = {
    asset: { version: '2.0', generator: 'acceptance 5509 planted sequence' }, scene: 0, scenes: [{ nodes: roots }], nodes, meshes, accessors,
    bufferViews: views, buffers: [{ byteLength: length }], extras: { sequence: { frame_rate: rate, start: 0, frames: frames.length } },
  };
  const pad = (b: Buffer, fill: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const j = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const bin = pad(Buffer.concat(chunks), 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + j.length + 8 + bin.length, 8);
  const ch = (len: number, type: number) => { const c = Buffer.alloc(8); c.writeUInt32LE(len, 0); c.writeUInt32LE(type, 4); return c; };
  return Buffer.concat([head, ch(j.length, 0x4e4f534a), j, ch(bin.length, 0x004e4942), bin]);
}

/** Each frame's triangles of the node named `path`: corner indices and their positions. */
export function readSequence(glb: Uint8Array, path: string): { rate: number; frames: { indices: number[]; P: Vec3[] }[] } {
  const b = Buffer.from(glb);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + jl));
  const binAt = 20 + jl + 8;
  const read = (i: number): number[] => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const width = a.type === 'VEC3' ? 3 : 1;
    const size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType as number]!;
    const stride = v.byteStride ?? width * size;
    const at = binAt + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const one = (o: number) => (a.componentType === 5126 ? b.readFloatLE(o) : a.componentType === 5125 ? b.readUInt32LE(o) : a.componentType === 5123 ? b.readUInt16LE(o) : b[o]!);
    return Array.from({ length: a.count * width }, (_, k) => one(at + Math.floor(k / width) * stride + (k % width) * size));
  };
  const frames = (json.scenes[json.scene ?? 0].nodes as number[]).map((r) => {
    const child = (json.nodes[r].children ?? []).map((c: number) => json.nodes[c]).find((n: { name?: string }) => n.name === path);
    if (!child) throw Error(`a frame holds no node ${path}`);
    const prim = json.meshes[child.mesh].primitives[0];
    const p = read(prim.attributes.POSITION);
    const P = Array.from({ length: p.length / 3 }, (_, v) => [p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!] as Vec3);
    return { indices: prim.indices === undefined ? P.map((_, i) => i) : read(prim.indices), P };
  });
  return { rate: Number(json.extras?.sequence?.frame_rate), frames };
}
