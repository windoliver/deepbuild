const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NORMAL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

export class Refused extends Error {}

export function readGlb(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC) throw new Refused('the mesh is no binary glTF (.glb) file');
  const jsonLength = b.readUInt32LE(12);
  if (b.readUInt32LE(16) !== JSON_CHUNK || 20 + jsonLength > b.length) throw new Refused('the .glb file has no JSON chunk first');
  const json = JSON.parse(b.subarray(20, 20 + jsonLength).toString('utf8'));
  const at = 20 + jsonLength;
  const bin = at + 8 <= b.length && b.readUInt32LE(at + 4) === BIN_CHUNK ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

export function writeGlb(json, bin) {
  const pad = (buf, fill) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const data = pad(Buffer.from(bin), 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + (data.length ? 8 + data.length : 0), 8);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return [h, body]; };
  return Buffer.concat([head, ...chunk(JSON_CHUNK, text), ...(data.length ? chunk(BIN_CHUNK, data) : [])]);
}

export function readAccessor({ json, bin }, index) {
  const a = json.accessors?.[index];
  if (!a) throw new Refused(`the .glb file names the accessor ${index}, which it doesn't hold`);
  const width = WIDTH[a.type];
  const Kind = ARRAYS[a.componentType];
  if (!width || !Kind) throw new Refused(`the accessor ${index} is of a type glTF doesn't define`);
  const out = new Float64Array(a.count * width);
  if (a.bufferView === undefined) return { values: out, width };
  const view = json.bufferViews[a.bufferView];
  if ((view.buffer ?? 0) !== 0) throw new Refused('the .glb file reads a buffer other than its own binary chunk');
  const size = Kind.BYTES_PER_ELEMENT;
  const stride = view.byteStride || size * width;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (start + stride * (a.count - 1) + size * width > bin.length) throw new Refused(`the accessor ${index} reads past the .glb file's binary chunk`);
  const scale = a.normalized ? NORMAL[a.componentType] : 1;
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const read = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType];
  for (let i = 0; i < a.count; i++) for (let c = 0; c < width; c++) out[i * width + c] = dv[read](start + i * stride + c * size, true) / scale;
  return { values: out, width };
}

export function fromTrs(t = [0, 0, 0], r = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = r;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

export function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

export const localMatrix = (node) => node.matrix ?? fromTrs(node.translation, node.rotation, node.scale);

export function worldMatrices(json) {
  const world = new Map();
  const visit = (i, parent, seen) => {
    if (seen.has(i)) throw new Refused(`the .glb file's node ${i} is its own ancestor`);
    const node = json.nodes?.[i];
    if (!node) throw new Refused(`the .glb file names the node ${i}, which it doesn't hold`);
    world.set(i, multiply(parent, localMatrix(node)));
    for (const c of node.children ?? []) visit(c, world.get(i), new Set([...seen, i]));
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene?.nodes ?? (json.nodes ?? []).map((_, i) => i).filter((i) => !(json.nodes ?? []).some((n) => (n.children ?? []).includes(i)));
  for (const r of roots) visit(r, fromTrs(), new Set());
  return world;
}

export function triangles(glb) {
  const positions = [];
  const indices = [];
  const colours = [];
  for (const [node, m] of worldMatrices(glb.json)) {
    const mesh = glb.json.meshes?.[glb.json.nodes[node].mesh];
    if (!mesh) continue;
    for (const p of mesh.primitives ?? []) {
      if ((p.mode ?? 4) !== 4 || p.attributes?.POSITION === undefined) continue;
      const pos = readAccessor(glb, p.attributes.POSITION).values;
      const base = positions.length / 3;
      for (let i = 0; i < pos.length; i += 3) {
        const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
        positions.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
      }
      const idx = p.indices === undefined ? Array.from({ length: pos.length / 3 }, (_, i) => i) : readAccessor(glb, p.indices).values;
      if (idx.length % 3) throw new Refused(`the mesh ${mesh.name ?? glb.json.nodes[node].mesh} has a triangle primitive whose index count isn't a multiple of 3`);
      for (const i of idx) {
        if (i >= pos.length / 3) throw new Refused(`the mesh ${mesh.name ?? glb.json.nodes[node].mesh} indexes a vertex it doesn't hold`);
        indices.push(base + i);
      }
      const material = p.material === undefined ? undefined : glb.json.materials?.[p.material];
      const colour = material?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
      for (let t = 0; t < idx.length; t += 3) colours.push(colour);
    }
  }
  if (!indices.length) throw new Refused('the mesh holds no triangles');
  return { positions: Float64Array.from(positions), indices: Uint32Array.from(indices), colours };
}
