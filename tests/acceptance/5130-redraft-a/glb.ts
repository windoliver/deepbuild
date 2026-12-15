export type Vec3 = [number, number, number];
type Json = { [key: string]: any };
type Mat4 = number[];

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

export interface GlbNode { name: string; positions: Vec3[]; primitives: { material: number; indices: number[] }[] }
export interface GlbMaterial { name: string; colour: Vec3 }

const padded = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);

export function writeGlb(nodes: GlbNode[], materials: GlbMaterial[]): Buffer {
  const parts: Buffer[] = [];
  let length = 0;
  const views: Json[] = [];
  const accessors: Json[] = [];
  const view = (bytes: Buffer, target: number): number => {
    views.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target });
    const p = padded(bytes, 0);
    parts.push(p);
    length += p.length;
    return views.length - 1;
  };
  const meshes = nodes.map((node) => {
    const positions = Buffer.alloc(node.positions.length * 12);
    node.positions.forEach((p, i) => p.forEach((v, k) => positions.writeFloatLE(v, i * 12 + k * 4)));
    const min = [0, 1, 2].map((k) => Math.min(...node.positions.map((p) => Math.fround(p[k]!))));
    const max = [0, 1, 2].map((k) => Math.max(...node.positions.map((p) => Math.fround(p[k]!))));
    accessors.push({ bufferView: view(positions, 34962), componentType: 5126, count: node.positions.length, type: 'VEC3', min, max });
    const position = accessors.length - 1;
    const primitives = node.primitives.map((p) => {
      const indices = Buffer.alloc(p.indices.length * 4);
      p.indices.forEach((v, i) => indices.writeUInt32LE(v, i * 4));
      accessors.push({ bufferView: view(indices, 34963), componentType: 5125, count: p.indices.length, type: 'SCALAR' });
      return { attributes: { POSITION: position }, indices: accessors.length - 1, material: p.material, mode: 4 };
    });
    return { name: node.name, primitives };
  });
  const json = {
    asset: { version: '2.0', generator: 'acceptance 5130 LWO tool' },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes: nodes.map((n, i) => ({ name: n.name, mesh: i })),
    meshes,
    materials: materials.map((m) => ({ name: m.name, pbrMetallicRoughness: { baseColorFactor: [...m.colour, 1], metallicFactor: 0, roughnessFactor: 1 } })),
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: length }],
  };
  const text = padded(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const bin = Buffer.concat(parts);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type: number, body: Buffer): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([header, chunk(JSON_CHUNK, text), chunk(BIN_CHUNK, bin)]);
}

function readGlb(bytes: Uint8Array): { json: Json; bin: Buffer } {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC) throw Error('it is not a binary glTF file');
  let json: Json | undefined;
  let bin = Buffer.alloc(0);
  for (let at = 12; at + 8 <= b.length;) {
    const size = b.readUInt32LE(at);
    const type = b.readUInt32LE(at + 4);
    const body = b.subarray(at + 8, at + 8 + size);
    if (type === JSON_CHUNK && !json) json = JSON.parse(body.toString('utf8')) as Json;
    else if (type === BIN_CHUNK && !bin.length) bin = body;
    at += 8 + size;
  }
  if (!json) throw Error('it holds no JSON chunk');
  return { json, bin };
}

const COMPONENTS: Record<number, [number, (b: Buffer, at: number) => number]> = {
  5121: [1, (b, at) => b.readUInt8(at)],
  5123: [2, (b, at) => b.readUInt16LE(at)],
  5125: [4, (b, at) => b.readUInt32LE(at)],
  5126: [4, (b, at) => b.readFloatLE(at)],
};
const WIDTH: Record<string, number> = { SCALAR: 1, VEC3: 3 };

function rows(json: Json, bin: Buffer, index: number): number[][] {
  const a = json.accessors?.[index];
  const [size, read] = COMPONENTS[a?.componentType] ?? [];
  const width = WIDTH[a?.type];
  if (!a || !size || !read || !width) throw Error(`accessor ${index} isn't a SCALAR or VEC3 of a plain component type`);
  const v = json.bufferViews?.[a.bufferView];
  if (!v) throw Error(`accessor ${index} has no buffer view`);
  const stride = v.byteStride ?? size * width;
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count }, (_, r) => Array.from({ length: width }, (_, k) => read(bin, start + r * stride + k * size)));
}

function localMatrix(node: Json): Mat4 {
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

const times = (a: Mat4, b: Mat4): Mat4 => Array.from({ length: 16 }, (_, i) => {
  const col = Math.floor(i / 4);
  const row = i % 4;
  return [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + row]! * b[col * 4 + k]!, 0);
});
const determinant = (m: Mat4): number => m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!);
const apply = (m: Mat4, [x, y, z]: number[]): Vec3 => [0, 1, 2].map((r) => m[r]! * x! + m[4 + r]! * y! + m[8 + r]! * z! + m[12 + r]!) as Vec3;

function corners(mode: number, n: number): number[][] {
  const out: number[][] = [];
  if (mode === 4) for (let i = 0; i + 2 < n; i += 3) out.push([i, i + 1, i + 2]);
  else if (mode === 5) for (let i = 0; i + 2 < n; i += 1) out.push(i % 2 ? [i + 1, i, i + 2] : [i, i + 1, i + 2]);
  else if (mode === 6) for (let i = 1; i + 1 < n; i += 1) out.push([0, i, i + 1]);
  else throw Error(`a primitive draws mode ${mode}, not triangles`);
  return out;
}

export function trianglesOf(bytes: Uint8Array): Vec3[][] {
  const { json, bin } = readGlb(bytes);
  const nodes = (json.nodes ?? []) as Json[];
  const children = new Set(nodes.flatMap((n) => (n.children ?? []) as number[]));
  const roots = (json.scenes?.[json.scene ?? 0]?.nodes as number[] | undefined) ?? nodes.map((_, i) => i).filter((i) => !children.has(i));
  const out: Vec3[][] = [];
  const visit = (i: number, parent: Mat4) => {
    const node = nodes[i]!;
    const world = times(parent, localMatrix(node));
    for (const p of (json.meshes?.[node.mesh]?.primitives ?? []) as Json[]) {
      const positions = rows(json, bin, p.attributes.POSITION).map((r) => apply(world, r));
      const indices = p.indices === undefined ? positions.map((_, k) => k) : rows(json, bin, p.indices).map((r) => r[0]!);
      const mirrored = determinant(world) < 0;
      for (const c of corners(p.mode ?? 4, indices.length)) out.push((mirrored ? [c[0]!, c[2]!, c[1]!] : c).map((k) => positions[indices[k]!]!));
    }
    for (const child of (node.children ?? []) as number[]) visit(child, world);
  };
  for (const r of roots) visit(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
}
