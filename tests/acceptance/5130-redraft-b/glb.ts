import type { Vec3 } from './lwo.ts';

export interface MeshIn { name: string; positions: Vec3[]; primitives: { material: number; indices: number[] }[] }
export interface Glb { json: { [key: string]: any }; bin: Buffer }

const pad = (b: Buffer, fill: number): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);

export function writeGlb(meshes: MeshIn[], materials: { name: string; colour: Vec3 }[]): Buffer {
  const parts: Buffer[] = [];
  let length = 0;
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  const view = (bytes: Buffer, target: number): number => {
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target });
    const padded = pad(bytes, 0);
    parts.push(padded);
    length += padded.length;
    return bufferViews.length - 1;
  };
  const gltfMeshes = meshes.map((m) => {
    const flat = new Float32Array(m.positions.flat());
    const min = [0, 1, 2].map((k) => Math.min(...m.positions.map((p) => Math.fround(p[k]!))));
    const max = [0, 1, 2].map((k) => Math.max(...m.positions.map((p) => Math.fround(p[k]!))));
    accessors.push({ bufferView: view(Buffer.from(flat.buffer), 34962), componentType: 5126, count: m.positions.length, type: 'VEC3', min, max });
    const position = accessors.length - 1;
    const primitives = m.primitives.map((p) => {
      accessors.push({ bufferView: view(Buffer.from(new Uint32Array(p.indices).buffer), 34963), componentType: 5125, count: p.indices.length, type: 'SCALAR' });
      return { attributes: { POSITION: position }, indices: accessors.length - 1, material: p.material, mode: 4 };
    });
    return { name: m.name, primitives };
  });
  const bin = Buffer.concat(parts);
  const json = {
    asset: { version: '2.0', generator: 'acceptance-5130-redraft-b' },
    scene: 0,
    scenes: [{ nodes: meshes.map((_, i) => i) }],
    nodes: meshes.map((m, i) => ({ name: m.name, mesh: i })),
    meshes: gltfMeshes,
    materials: materials.map((m) => ({ name: m.name, pbrMetallicRoughness: { baseColorFactor: [...m.colour, 1], metallicFactor: 0, roughnessFactor: 1 } })),
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
  };
  const text = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type: number, body: Buffer): Buffer => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(body.length, 0);
    h.writeUInt32LE(type, 4);
    return Buffer.concat([h, body]);
  };
  return Buffer.concat([head, chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]);
}

export function readGlb(bytes: Uint8Array): Glb {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) throw Error('the bytes are no binary glTF');
  const jsonLength = b.readUInt32LE(12);
  if (b.readUInt32LE(16) !== 0x4e4f534a) throw Error('the first chunk is no JSON');
  const json = JSON.parse(b.toString('utf8', 20, 20 + jsonLength)) as Glb['json'];
  const at = 20 + jsonLength;
  const bin = at + 8 <= b.length && b.readUInt32LE(at + 4) === 0x004e4942 ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

const SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function accessorRows(g: Glb, index: number): number[][] {
  const a = g.json.accessors[index];
  const v = g.json.bufferViews[a.bufferView];
  const size = SIZE[a.componentType]!;
  const width = WIDTH[a.type]!;
  const stride = v.byteStride ?? size * width;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const read = (at: number): number => {
    if (a.componentType === 5126) return g.bin.readFloatLE(at);
    if (a.componentType === 5125) return g.bin.readUInt32LE(at);
    if (a.componentType === 5123) return g.bin.readUInt16LE(at);
    if (a.componentType === 5121) return g.bin.readUInt8(at);
    if (a.componentType === 5122) return g.bin.readInt16LE(at);
    return g.bin.readInt8(at);
  };
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, k) => read(base + i * stride + k * size)));
}

type Mat4 = number[];
const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
function local(node: { [key: string]: any }): Mat4 {
  if (Array.isArray(node.matrix)) return node.matrix as number[];
  const [x, y, z, w] = (node.rotation ?? [0, 0, 0, 1]) as number[];
  const [sx, sy, sz] = (node.scale ?? [1, 1, 1]) as number[];
  const [tx, ty, tz] = (node.translation ?? [0, 0, 0]) as number[];
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0,
    2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0,
    tx!, ty!, tz!, 1,
  ];
}
const apply = (m: Mat4, p: number[]): Vec3 => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as Vec3;
const det3 = (m: Mat4): number => m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!);

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: Vec3): number => Math.hypot(...a);

export interface Triangle { mesh: string; corners: [Vec3, Vec3, Vec3]; front: Vec3 }

export function worldTriangles(g: Glb): Triangle[] {
  const nodes = (g.json.nodes ?? []) as { [key: string]: any }[];
  const children = new Set(nodes.flatMap((n) => (n.children ?? []) as number[]));
  const scene = g.json.scenes?.[g.json.scene ?? 0];
  const roots: number[] = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => !children.has(i));
  const out: Triangle[] = [];
  const walk = (i: number, parent: Mat4): void => {
    const node = nodes[i]!;
    const world = multiply(parent, local(node));
    if (node.mesh !== undefined) {
      const mesh = g.json.meshes[node.mesh];
      const flip = det3(world) < 0 ? -1 : 1;
      for (const p of mesh.primitives ?? []) {
        if ((p.mode ?? 4) !== 4) throw Error(`the mesh ${mesh.name} has a primitive of mode ${p.mode}, not triangles`);
        const positions = accessorRows(g, p.attributes.POSITION).map((row) => apply(world, row));
        const indices = p.indices === undefined ? positions.map((_, k) => k) : accessorRows(g, p.indices).map((row) => row[0]!);
        for (let t = 0; t + 2 < indices.length; t += 3) {
          const corners = [positions[indices[t]!]!, positions[indices[t + 1]!]!, positions[indices[t + 2]!]!] as [Vec3, Vec3, Vec3];
          const n = cross(sub(corners[1], corners[0]), sub(corners[2], corners[0]));
          out.push({ mesh: String(mesh.name ?? `mesh ${node.mesh}`), corners, front: [n[0] * flip, n[1] * flip, n[2] * flip] });
        }
      }
    }
    for (const c of (node.children ?? []) as number[]) walk(c, world);
  };
  for (const r of roots) walk(r, IDENTITY);
  return out;
}
