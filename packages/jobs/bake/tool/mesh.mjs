import { Refused } from './canvas.mjs';

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const COMPONENT = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const NAMES = { positions: 'POSITION', normals: 'NORMAL', uv0: 'TEXCOORD_0', uv1: 'TEXCOORD_1' };

function readGlb(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC) throw new Refused('the mesh is no binary glTF (.glb) file');
  const length = b.readUInt32LE(12);
  if (b.readUInt32LE(16) !== JSON_CHUNK || 20 + length > b.length) throw new Refused('the .glb file has no JSON chunk first');
  let json;
  try { json = JSON.parse(b.subarray(20, 20 + length).toString('utf8')); } catch (e) { throw new Refused(`the .glb file's JSON chunk isn't JSON: ${e.message}`); }
  const at = 20 + length;
  const bin = at + 8 <= b.length && b.readUInt32LE(at + 4) === BIN_CHUNK ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

function values({ json, bin }, index) {
  const a = json.accessors?.[index];
  const width = WIDTH[a?.type];
  const component = COMPONENT[a?.componentType];
  if (!width || !component || a.sparse || !Number.isSafeInteger(a.count) || a.count < 0) throw new Refused(`the .glb file's accessor ${index} is missing, sparse or of a type the bake doesn't read`);
  const [read, bytes, max] = component;
  if (a.bufferView === undefined) return Array.from({ length: a.count }, () => new Array(width).fill(0));
  const view = json.bufferViews?.[a.bufferView];
  if (!view || (view.buffer ?? 0) !== 0) throw new Refused(`the accessor ${index} reads a buffer other than the .glb file's binary chunk`);
  const stride = view.byteStride || bytes * width;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (a.count && start + stride * (a.count - 1) + bytes * width > bin.length) throw new Refused(`the accessor ${index} reads past the .glb file's binary chunk`);
  const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const decode = a.normalized ? (x) => Math.max(x / max, -1) : (x) => x;
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, c) => decode(data[read](start + i * stride + c * bytes, true))));
}

function placedMeshes(json) {
  const nodes = json.nodes ?? [];
  const found = [];
  const visit = (i, seen) => {
    if (!nodes[i] || seen.has(i)) throw new Refused(`the .glb file's node ${i} is missing or its own ancestor`);
    if (nodes[i].mesh !== undefined) found.push(nodes[i].mesh);
    for (const child of nodes[i].children ?? []) visit(child, new Set([...seen, i]));
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => !nodes.some((n) => (n.children ?? []).includes(i)));
  for (const root of roots) visit(root, new Set());
  return found;
}

export function readMesh(bytes) {
  const glb = readGlb(bytes);
  const primitives = placedMeshes(glb.json).flatMap((m) => glb.json.meshes?.[m]?.primitives ?? []);
  if (!primitives.length) throw new Refused('no node of the .glb file places a mesh');
  const mesh = { faces: [] };
  for (const key of Object.keys(NAMES)) if (primitives.every((p) => p.attributes?.[NAMES[key]] !== undefined)) mesh[key] = [];
  if (!mesh.positions || !mesh.uv1) throw new Refused('the mesh holds POSITION and TEXCOORD_1 (uv1) in every primitive');
  for (const p of primitives) {
    if ((p.mode ?? 4) !== 4) throw new Refused('the mesh holds a primitive that isn\'t a triangle list');
    const base = mesh.positions.length;
    const read = Object.fromEntries(Object.keys(NAMES).filter((key) => mesh[key]).map((key) => [key, values(glb, p.attributes[NAMES[key]])]));
    const count = read.positions.length;
    if (Object.values(read).some((v) => v.length !== count)) throw new Refused('the mesh holds a primitive whose attributes count different vertices');
    const order = p.indices === undefined ? Array.from({ length: count }, (_, i) => i) : values(glb, p.indices).map(([i]) => i);
    if (order.length % 3 || order.some((i) => !Number.isInteger(i) || i < 0 || i >= count)) throw new Refused('the mesh holds a primitive whose indices aren\'t triangles of its vertices');
    for (const [key, list] of Object.entries(read)) for (const v of list) mesh[key].push(v);
    for (let i = 0; i < order.length; i += 3) mesh.faces.push([order[i] + base, order[i + 1] + base, order[i + 2] + base]);
  }
  return mesh;
}
