export const FLOAT = 5126;
export const UNSIGNED_SHORT = 5123;
export const UNSIGNED_INT = 5125;

const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export interface Attribute { type: string; componentType: number; values: number[] }
export interface Primitive { attributes: Record<string, Attribute>; indices: number[] }
export interface Node { name?: string; mesh?: number; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }
export interface Scene { meshes: Primitive[][]; nodes: Node[]; roots: number[] }

function packValues(componentType: number, values: number[]): Buffer {
  const out = Buffer.alloc(values.length * BYTES[componentType]!);
  values.forEach((v, i) => {
    if (componentType === FLOAT) out.writeFloatLE(v, i * 4);
    else if (componentType === UNSIGNED_INT) out.writeUInt32LE(v, i * 4);
    else if (componentType === UNSIGNED_SHORT) out.writeUInt16LE(v, i * 2);
    else throw Error(`no writer for component type ${componentType}`);
  });
  return out;
}
const pad4 = (b: Buffer, fill: number): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);

export function writeGlb(scene: Scene): Buffer {
  const views: { buffer: number; byteOffset: number; byteLength: number; target?: number }[] = [];
  const accessors: Record<string, unknown>[] = [];
  const chunks: Buffer[] = [];
  let offset = 0;
  const add = (a: Attribute, target: number): number => {
    const bytes = pad4(packValues(a.componentType, a.values), 0);
    views.push({ buffer: 0, byteOffset: offset, byteLength: a.values.length * BYTES[a.componentType]!, target });
    chunks.push(bytes);
    offset += bytes.length;
    const accessor: Record<string, unknown> = { bufferView: views.length - 1, componentType: a.componentType, count: a.values.length / WIDTH[a.type]!, type: a.type };
    if (target === 34962 && a.type === 'VEC3') {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < a.values.length; i++) { const f = Math.fround(a.values[i]!); min[i % 3] = Math.min(min[i % 3]!, f); max[i % 3] = Math.max(max[i % 3]!, f); }
      accessor.min = min;
      accessor.max = max;
    }
    accessors.push(accessor);
    return accessors.length - 1;
  };
  const meshes = scene.meshes.map((prims) => ({
    primitives: prims.map((p) => {
      const attributes = Object.fromEntries(Object.entries(p.attributes).map(([name, a]) => [name, add(a, 34962)]));
      const indices = add({ type: 'SCALAR', componentType: Math.max(...p.indices) > 65535 ? UNSIGNED_INT : UNSIGNED_SHORT, values: p.indices }, 34963);
      return { attributes, indices, mode: 4 };
    }),
  }));
  const bin = Buffer.concat(chunks);
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: scene.roots }], nodes: scene.nodes, meshes, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
  const jsonChunk = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
  const chunkHead = (length: number, type: number) => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
  return Buffer.concat([header, chunkHead(jsonChunk.length, 0x4e4f534a), jsonChunk, chunkHead(bin.length, 0x004e4942), bin]);
}

export interface Gltf { json: { [key: string]: any }; bin: Buffer }
export function readGlb(bytes: Buffer): Gltf {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error(`not a .glb (it starts ${JSON.stringify(bytes.subarray(0, 16).toString('latin1'))})`);
  let at = 12;
  let json: Gltf['json'] | undefined;
  let bin: Buffer | undefined;
  while (at + 8 <= bytes.length) {
    const length = bytes.readUInt32LE(at);
    const type = bytes.readUInt32LE(at + 4);
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(body.toString('utf8'));
    else if (type === 0x004e4942) bin = body;
    at += 8 + length;
  }
  if (!json) throw Error('the .glb has no JSON chunk');
  return { json, bin: bin ?? Buffer.alloc(0) };
}

export function accessorValues(g: Gltf, index: number): number[][] {
  const a = g.json.accessors?.[index];
  if (!a) throw Error(`the .glb has no accessor ${index}`);
  const view = g.json.bufferViews?.[a.bufferView];
  const width = WIDTH[a.type]!;
  const size = BYTES[a.componentType]!;
  const stride = view?.byteStride ?? width * size;
  const base = (view?.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const read = (at: number): number => {
    switch (a.componentType) {
      case 5126: return g.bin.readFloatLE(at);
      case 5125: return g.bin.readUInt32LE(at);
      case 5123: return g.bin.readUInt16LE(at);
      case 5122: return g.bin.readInt16LE(at);
      case 5121: return g.bin.readUInt8(at);
      default: return g.bin.readInt8(at);
    }
  };
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, k) => read(base + i * stride + k * size)));
}

function multiply(a: number[], b: number[]): number[] {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
function localMatrix(n: Node): number[] {
  if (n.matrix) return n.matrix;
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0,
    2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0,
    tx!, ty!, tz!, 1,
  ];
}

export interface Placed { name: string; mesh: number; matrix: number[] }
export function placedNodes(g: Gltf): Placed[] {
  const nodes = (g.json.nodes ?? []) as Node[];
  const children = new Set(nodes.flatMap((n) => n.children ?? []));
  const scenes = g.json.scenes as { nodes?: number[] }[] | undefined;
  const roots = scenes?.length ? scenes[g.json.scene ?? 0]?.nodes ?? [] : nodes.map((_, i) => i).filter((i) => !children.has(i));
  const out: Placed[] = [];
  const visit = (i: number, parent: number[]) => {
    const n = nodes[i]!;
    const matrix = multiply(parent, localMatrix(n));
    if (typeof n.mesh === 'number') out.push({ name: n.name ?? `node ${i}`, mesh: n.mesh, matrix });
    for (const c of n.children ?? []) visit(c, matrix);
  };
  for (const r of roots) visit(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
}

export interface Triangles { positions: number[][]; faces: number[][] }
export function primitiveTriangles(g: Gltf, mesh: number, prim: number): Triangles {
  const p = g.json.meshes[mesh].primitives[prim];
  const positions = accessorValues(g, p.attributes.POSITION);
  const indices = typeof p.indices === 'number' ? accessorValues(g, p.indices).map((v) => v[0]!) : positions.map((_, i) => i);
  const faces: number[][] = [];
  for (let k = 0; k + 2 < indices.length; k += 3) faces.push([indices[k]!, indices[k + 1]!, indices[k + 2]!]);
  return { positions, faces };
}

export function worldTriangles(g: Gltf): Triangles {
  const positions: number[][] = [];
  const faces: number[][] = [];
  for (const node of placedNodes(g)) {
    const m = node.matrix;
    (g.json.meshes[node.mesh].primitives as unknown[]).forEach((_, prim) => {
      const t = primitiveTriangles(g, node.mesh, prim);
      const base = positions.length;
      for (const p of t.positions) positions.push([0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!));
      for (const f of t.faces) faces.push(f.map((i) => base + i));
    });
  }
  return { positions, faces };
}
