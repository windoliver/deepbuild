import type { Json } from './fixtures.ts';

export interface Glb { json: Json; bin: Buffer }
export function readGlb(bytes: Buffer): Glb {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error('not a binary glTF file');
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Json;
  const binAt = 20 + jsonLength;
  const bin = binAt + 8 <= bytes.length ? bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt)) : Buffer.alloc(0);
  return { json, bin };
}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const SIZES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function readComponent(view: Buffer, at: number, type: number, normalized: boolean): number {
  switch (type) {
    case 5120: return normalized ? Math.max(view.readInt8(at) / 127, -1) : view.readInt8(at);
    case 5121: return normalized ? view.readUInt8(at) / 255 : view.readUInt8(at);
    case 5122: return normalized ? Math.max(view.readInt16LE(at) / 32767, -1) : view.readInt16LE(at);
    case 5123: return normalized ? view.readUInt16LE(at) / 65535 : view.readUInt16LE(at);
    case 5125: return view.readUInt32LE(at);
    case 5126: return view.readFloatLE(at);
    default: throw Error(`accessor componentType ${type} isn't one glTF names`);
  }
}

function accessor(g: Glb, index: number): number[] {
  const a = g.json.accessors?.[index];
  if (!a) throw Error(`no accessor ${index}`);
  const components = COMPONENTS[a.type]!;
  const values = new Array<number>(a.count * components).fill(0);
  if (typeof a.bufferView !== 'number') return values;
  const v = g.json.bufferViews[a.bufferView];
  const size = SIZES[a.componentType]!;
  const stride = v.byteStride ?? components * size;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  for (let e = 0; e < a.count; e++) for (let c = 0; c < components; c++) values[e * components + c] = readComponent(g.bin, base + e * stride + c * size, a.componentType, a.normalized === true);
  return values;
}

type Mat = number[];
const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a: Mat, b: Mat): Mat {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) out[col * 4 + row]! += a[k * 4 + row]! * b[col * 4 + k]!;
  return out;
}
function localMatrix(node: Json): Mat {
  if (Array.isArray(node.matrix)) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

export function worldCorners(g: Glb): number[] {
  const out: number[] = [];
  const visit = (index: number, parent: Mat) => {
    const node = g.json.nodes[index];
    const m = multiply(parent, localMatrix(node));
    if (typeof node.mesh === 'number') for (const p of g.json.meshes[node.mesh].primitives as Json[]) {
      if ((p.mode ?? 4) !== 4) continue;
      const position = accessor(g, p.attributes.POSITION);
      const order = typeof p.indices === 'number' ? accessor(g, p.indices) : Array.from({ length: position.length / 3 }, (_, i) => i);
      for (const i of order) {
        const [x, y, z] = [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!];
        out.push(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!);
      }
    }
    for (const child of node.children ?? []) visit(child, m);
  };
  for (const root of g.json.scenes?.[g.json.scene ?? 0]?.nodes ?? []) visit(root, IDENTITY);
  return out;
}

export function largestExtent(g: Glb): number {
  const points = worldCorners(g);
  if (!points.length) return 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) { min[i % 3] = Math.min(min[i % 3]!, points[i]!); max[i % 3] = Math.max(max[i % 3]!, points[i]!); }
  return Math.max(...[0, 1, 2].map((k) => max[k]! - min[k]!));
}

export function images(g: Glb): Buffer[] {
  return ((g.json.images ?? []) as Json[]).flatMap((image) => {
    if (typeof image.bufferView === 'number') {
      const v = g.json.bufferViews[image.bufferView];
      return [Buffer.from(g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))];
    }
    const uri = String(image.uri ?? '');
    return uri.startsWith('data:') ? [Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')] : [];
  });
}
