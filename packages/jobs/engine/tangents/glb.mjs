const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const COMPONENT = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export class Refused extends Error {}

export function readGlb(bytes) {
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

export function accessor({ json, bin }, index) {
  const a = json.accessors?.[index];
  if (!a) throw new Refused(`the .glb file names the accessor ${index}, which it doesn't hold`);
  const width = WIDTH[a.type];
  const component = COMPONENT[a.componentType];
  if (!width || !component || !Number.isSafeInteger(a.count) || a.count < 0 || a.sparse) throw new Refused(`the accessor ${index} is of a kind this tool doesn't read`);
  const [read, bytes, max] = component;
  const size = bytes * width;
  const raw = Buffer.alloc(size * a.count);
  if (a.bufferView !== undefined) {
    const view = json.bufferViews?.[a.bufferView];
    if (!view || (view.buffer ?? 0) !== 0) throw new Refused(`the accessor ${index} reads a buffer other than the .glb file's binary chunk`);
    const stride = view.byteStride || size;
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (a.count && start + stride * (a.count - 1) + size > bin.length) throw new Refused(`the accessor ${index} reads past the .glb file's binary chunk`);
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
    if (!node) throw new Refused(`the .glb file names the node ${i}, which it doesn't hold`);
    if (seen.has(i)) throw new Refused(`the .glb file's node ${i} is its own ancestor`);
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
  if (!Array.isArray(mesh?.primitives) || !mesh.primitives.length) throw new Refused(`the .glb file names the mesh ${index}, which holds no primitives`);
  return mesh.primitives.map((p, k) => {
    if ((p.mode ?? 4) !== 4) throw new Refused(`the mesh ${index}'s primitive ${k} isn't a triangle list`);
    if (p.attributes?.POSITION === undefined) throw new Refused(`the mesh ${index}'s primitive ${k} has no POSITION`);
    const attributes = Object.fromEntries(Object.entries(p.attributes).map(([name, a]) => [name, accessor(glb, a)]));
    const count = attributes.POSITION.count;
    for (const [name, a] of Object.entries(attributes)) if (a.count !== count) throw new Refused(`the mesh ${index}'s primitive ${k} has ${a.count} ${name} for ${count} vertices`);
    const indices = p.indices === undefined ? Array.from({ length: count }, (_, i) => i) : accessor(glb, p.indices).values.map(([i]) => i);
    if (indices.length % 3 || indices.some((i) => !Number.isInteger(i) || i < 0 || i >= count)) throw new Refused(`the mesh ${index}'s primitive ${k} has indices that aren't triangles of its ${count} vertices`);
    return { attributes, count, indices, material: p.material };
  });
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

const extensionsIn = (value) => Object.entries(Object(value)).flatMap(([key, held]) => [...(key === 'extensions' ? Object.keys(held) : []), ...(typeof held === 'object' ? extensionsIn(held) : [])]);

function declaring(json, required = []) {
  const used = [...new Set(extensionsIn([json.materials, json.textures, json.samplers, json.images]))];
  const needed = used.filter((name) => required.includes(name));
  return { ...json, ...(used.length && { extensionsUsed: used }), ...(needed.length && { extensionsRequired: needed }) };
}

export function writeMeshes(nodes, meshes, extra = {}, from) {
  const bufferViews = [];
  const accessors = [];
  const parts = [];
  let length = 0;
  const add = (raw, meta, target, stride) => {
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: raw.length, ...(stride ? { byteStride: stride } : {}), target });
    const padded = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4)]);
    parts.push(padded);
    length += padded.length;
    accessors.push({ bufferView: bufferViews.length - 1, ...meta });
    return accessors.length - 1;
  };
  const out = meshes.map((primitives) => ({
    primitives: primitives.map((p) => {
      const attributes = {};
      for (const [name, a] of Object.entries(p.attributes)) {
        const meta = { componentType: a.componentType, ...(a.normalized ? { normalized: true } : {}), count: a.count, type: a.type };
        if (name === 'POSITION') {
          const width = WIDTH[a.type];
          const floats = new Float32Array(a.raw.buffer.slice(a.raw.byteOffset, a.raw.byteOffset + a.raw.length));
          Object.assign(meta, {
            min: Array.from({ length: width }, (_, c) => { let m = Infinity; for (let i = c; i < floats.length; i += width) m = Math.min(m, floats[i]); return m; }),
            max: Array.from({ length: width }, (_, c) => { let m = -Infinity; for (let i = c; i < floats.length; i += width) m = Math.max(m, floats[i]); return m; }),
          });
        }
        const stride = Math.ceil(a.size / 4) * 4;
        let raw = a.raw;
        if (stride !== a.size) {
          raw = Buffer.alloc(stride * a.count);
          for (let i = 0; i < a.count; i += 1) a.raw.copy(raw, i * stride, i * a.size, (i + 1) * a.size);
        }
        attributes[name] = add(raw, meta, 34962, stride === a.size ? undefined : stride);
      }
      const indices = add(Buffer.from(Uint32Array.from(p.indices).buffer), { componentType: 5125, count: p.indices.length, type: 'SCALAR' }, 34963);
      return { attributes, indices, mode: 4, ...(p.material !== undefined ? { material: p.material } : {}) };
    }),
  }));
  const images = from?.json.images?.map((im, i) => {
    if (im.bufferView === undefined) return im;
    const v = from.json.bufferViews?.[im.bufferView];
    const start = v?.byteOffset ?? 0;
    if (!v || (v.buffer ?? 0) !== 0 || start + v.byteLength > from.bin.length) throw new Refused(`the image ${i} reads a buffer view the .glb file's binary chunk doesn't hold`);
    const raw = from.bin.subarray(start, start + v.byteLength);
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: raw.length });
    parts.push(Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4)]));
    length += parts[parts.length - 1].length;
    return { ...im, bufferView: bufferViews.length - 1 };
  });
  const kept = { ...(from?.json.textures ? { textures: from.json.textures } : {}), ...(from?.json.samplers ? { samplers: from.json.samplers } : {}), ...(images ? { images } : {}) };
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes: out, accessors, bufferViews, buffers: [{ byteLength: length }], ...extra, ...kept };
  return writeGlb(declaring(json, from?.json.extensionsRequired), Buffer.concat(parts));
}

export function subset(a, vertices) {
  const raw = Buffer.alloc(a.size * vertices.length);
  vertices.forEach((v, i) => a.raw.copy(raw, i * a.size, v * a.size, (v + 1) * a.size));
  return { type: a.type, componentType: a.componentType, normalized: a.normalized, size: a.size, count: vertices.length, raw };
}
