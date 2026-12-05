const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const COMPONENT = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const NAMES = { positions: 'POSITION', normals: 'NORMAL', uv0: 'TEXCOORD_0', joints: 'JOINTS_0', weights: 'WEIGHTS_0', uv1: 'TEXCOORD_1', source: '_SOURCE' };

export function readGlb(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC) throw Error('the mesh is no binary glTF (.glb) file');
  const length = b.readUInt32LE(12);
  if (b.readUInt32LE(16) !== JSON_CHUNK || 20 + length > b.length) throw Error('the .glb file has no JSON chunk first');
  let json;
  try { json = JSON.parse(b.subarray(20, 20 + length).toString('utf8')); } catch (e) { throw Error(`the .glb file's JSON chunk isn't JSON: ${e.message}`); }
  const at = 20 + length;
  const bin = at + 8 <= b.length && b.readUInt32LE(at + 4) === BIN_CHUNK ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

function accessor({ json, bin }, index) {
  const a = json.accessors?.[index];
  if (!a) throw Error(`the .glb file names the accessor ${index}, which it doesn't hold`);
  const width = WIDTH[a.type];
  const component = COMPONENT[a.componentType];
  if (!width || !component || !Number.isSafeInteger(a.count) || a.count < 0) throw Error(`the accessor ${index} is of a type the check doesn't read`);
  if (a.sparse) throw Error(`the accessor ${index} is sparse, which the check doesn't read`);
  const [read, bytes, max] = component;
  const size = bytes * width;
  const raw = Buffer.alloc(size * a.count);
  if (a.bufferView !== undefined) {
    const view = json.bufferViews?.[a.bufferView];
    if (!view || (view.buffer ?? 0) !== 0) throw Error(`the accessor ${index} reads a buffer other than the .glb file's binary chunk`);
    const stride = view.byteStride || size;
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (a.count && start + stride * (a.count - 1) + size > bin.length) throw Error(`the accessor ${index} reads past the .glb file's binary chunk`);
    for (let i = 0; i < a.count; i += 1) bin.copy(raw, i * size, start + i * stride, start + i * stride + size);
  }
  const data = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const decode = a.normalized ? (x) => Math.max(x / max, -1) : (x) => x;
  const values = Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, c) => decode(data[read](i * size + c * bytes, true))));
  return { type: a.type, componentType: a.componentType, normalized: a.normalized === true, size, count: a.count, raw, values };
}

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

function fromTrs(t = [0, 0, 0], r = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = r;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

export function itemsOf(json) {
  const nodes = json.nodes ?? [];
  const items = [];
  const visit = (i, parent, seen) => {
    const node = nodes[i];
    if (!node) throw Error(`the .glb file names the node ${i}, which it doesn't hold`);
    if (seen.has(i)) throw Error(`the .glb file's node ${i} is its own ancestor`);
    const matrix = multiply(parent, node.matrix ?? fromTrs(node.translation, node.rotation, node.scale));
    if (node.mesh !== undefined) items.push({ node: i, id: node.name ?? `node ${i}`, matrix, mesh: node.mesh });
    for (const child of node.children ?? []) visit(child, matrix, new Set([...seen, i]));
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => !nodes.some((n) => (n.children ?? []).includes(i)));
  for (const root of roots) visit(root, IDENTITY, new Set());
  return items;
}

export function primitivesOf(glb, index) {
  const mesh = glb.json.meshes?.[index];
  if (!Array.isArray(mesh?.primitives) || !mesh.primitives.length) throw Error(`the .glb file names the mesh ${index}, which holds no primitives`);
  return mesh.primitives.map((p, k) => {
    if ((p.mode ?? 4) !== 4) throw Error(`the mesh ${index}'s primitive ${k} isn't a triangle list`);
    if (p.attributes?.POSITION === undefined) throw Error(`the mesh ${index}'s primitive ${k} has no POSITION`);
    const attributes = Object.fromEntries(Object.entries(p.attributes).map(([name, a]) => [name, accessor(glb, a)]));
    const count = attributes.POSITION.count;
    for (const [name, a] of Object.entries(attributes)) if (a.count !== count) throw Error(`the mesh ${index}'s primitive ${k} has ${a.count} ${name} for ${count} vertices`);
    const order = p.indices === undefined ? Array.from({ length: count }, (_, i) => i) : accessor(glb, p.indices).values.map(([i]) => i);
    if (order.length % 3 || order.some((i) => !Number.isInteger(i) || i < 0 || i >= count)) throw Error(`the mesh ${index}'s primitive ${k} has indices that aren't triangles of its ${count} vertices`);
    const faces = [];
    for (let i = 0; i < order.length; i += 3) faces.push(order.slice(i, i + 3));
    return { attributes, count, faces };
  });
}

export function flatten(primitives) {
  const mesh = { faces: [], primitive: [], offsets: [] };
  for (const [key, name] of Object.entries(NAMES)) if (primitives.some((p) => p.attributes[name])) mesh[key] = [];
  primitives.forEach((p, k) => {
    const base = mesh.primitive.length;
    mesh.offsets.push(base);
    for (const f of p.faces) mesh.faces.push(f.map((i) => i + base));
    for (let i = 0; i < p.count; i += 1) {
      mesh.primitive.push(k);
      for (const [key, name] of Object.entries(NAMES)) if (mesh[key]) mesh[key].push(p.attributes[name]?.values[i] ?? null);
    }
  });
  return mesh;
}
