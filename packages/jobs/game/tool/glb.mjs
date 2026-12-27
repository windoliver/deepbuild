const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMPONENT = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export class Refused extends Error {}

export function readGlb(bytes, what) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC || b.readUInt32LE(16) !== JSON_CHUNK) throw new Refused(`${what} is no binary glTF (.glb) file`);
  const length = b.readUInt32LE(12);
  let json;
  try { json = JSON.parse(b.subarray(20, 20 + length).toString('utf8')); } catch (e) { throw new Refused(`${what}'s JSON chunk isn't JSON: ${e.message}`); }
  const at = 20 + length;
  const bin = at + 8 <= b.length && b.readUInt32LE(at + 4) === BIN_CHUNK ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

const extensionsIn = (value) => Object.entries(Object(value)).flatMap(([key, held]) => [...(key === 'extensions' ? Object.keys(held) : []), ...(typeof held === 'object' ? extensionsIn(held) : [])]);

export function writeGlb(json, bin) {
  const pad = (buf, fill) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, fill)]);
  const used = new Set([...(json.extensionsUsed ?? []), ...extensionsIn([json.materials, json.textures, json.samplers, json.images])]);
  const text = pad(Buffer.from(JSON.stringify({ ...json, ...(used.size && { extensionsUsed: [...used] }) }), 'utf8'), 0x20);
  const data = pad(Buffer.from(bin), 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + (data.length ? 8 + data.length : 0), 8);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return [h, body]; };
  return Buffer.concat([head, ...chunk(JSON_CHUNK, text), ...(data.length ? chunk(BIN_CHUNK, data) : [])]);
}

function stored({ json }, index) {
  const a = json.accessors?.[index];
  if (a?.sparse) throw new Refused(`the accessor ${index} is stored as sparse changes; write every number out first`);
  return a;
}

export function values(glb, index) {
  const { json, bin } = glb;
  const a = stored(glb, index);
  const width = WIDTH[a?.type];
  const component = COMPONENT[a?.componentType];
  if (!a || !width || !component) throw new Refused(`the accessor ${index} isn't one the asset tool reads`);
  const [read, bytes, max] = component;
  const view = json.bufferViews?.[a.bufferView];
  const size = bytes * width;
  const stride = view?.byteStride || size;
  const start = (view?.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const decode = a.normalized ? (x) => Math.max(x / max, -1) : (x) => x;
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, c) => (view ? decode(data[read](start + i * stride + c * bytes, true)) : 0)));
}

export function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) for (let k = 0; k < 4; k += 1) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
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

export const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

export function placed(glb) {
  const nodes = glb.json.nodes ?? [];
  const out = [];
  const visit = (i, parent) => {
    const node = nodes[i];
    const matrix = multiply(parent, node.matrix ?? fromTrs(node.translation, node.rotation, node.scale));
    if (node.mesh !== undefined) out.push({ node: i, name: node.name ?? `node ${i}`, matrix, mesh: node.mesh, skin: node.skin });
    for (const child of node.children ?? []) visit(child, matrix);
  };
  const scene = glb.json.scenes?.[glb.json.scene ?? 0];
  const roots = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => !nodes.some((n) => (n.children ?? []).includes(i)));
  for (const root of roots) visit(root, IDENTITY);
  return out;
}

export function triangles(glb) {
  const out = [];
  for (const item of placed(glb)) {
    for (const p of glb.json.meshes[item.mesh].primitives) {
      const positions = values(glb, p.attributes.POSITION).map((v) => apply(item.matrix, v));
      const order = p.indices === undefined ? positions.map((_, i) => i) : values(glb, p.indices).map(([i]) => i);
      const joints = p.attributes.JOINTS_0 === undefined ? null : values(glb, p.attributes.JOINTS_0);
      const weights = p.attributes.WEIGHTS_0 === undefined ? null : values(glb, p.attributes.WEIGHTS_0);
      out.push({ item, positions, order, joints, weights, material: p.material });
    }
  }
  return out;
}

function raw(glb, index) {
  const { json, bin } = glb;
  const { bufferView, byteOffset = 0, type, componentType, count } = stored(glb, index);
  const view = json.bufferViews[bufferView];
  const size = COMPONENT[componentType][1] * WIDTH[type];
  const start = (view.byteOffset ?? 0) + byteOffset;
  const stride = view.byteStride || size;
  const aligned = Math.ceil(size / 4) * 4;
  const out = Buffer.alloc(count * aligned);
  for (let i = 0; i < count; i += 1) bin.copy(out, i * aligned, start + i * stride, start + i * stride + size);
  return { bytes: out, stride: aligned };
}

const layoutOf = (json, p, k) => (p.targets ? `morphed ${k}` : JSON.stringify([p.material, ...Object.keys(p.attributes).sort().map((n) => { const a = json.accessors[p.attributes[n]]; return [n, a.type, a.componentType, a.normalized === true]; })]));

export function joined(glb) {
  const json = structuredClone(glb.json);
  const chunks = [glb.bin];
  let end = glb.bin.length;
  const add = (bytes, view, accessor) => {
    const gap = (4 - (end % 4)) % 4;
    json.bufferViews.push({ buffer: 0, byteOffset: end + gap, byteLength: bytes.length, ...view });
    chunks.push(Buffer.alloc(gap), bytes);
    end += gap + bytes.length;
    return json.accessors.push({ bufferView: json.bufferViews.length - 1, ...accessor }) - 1;
  };
  for (const mesh of json.meshes ?? []) {
    const groups = new Map();
    mesh.primitives.forEach((p, k) => { const key = layoutOf(json, p, k); groups.set(key, [...(groups.get(key) ?? []), p]); });
    mesh.primitives = [...groups.values()].map((group) => {
      if (group.length === 1) return group[0];
      const counts = group.map((p) => json.accessors[p.attributes.POSITION].count);
      const count = counts.reduce((n, c) => n + c, 0);
      const attributes = Object.fromEntries(Object.keys(group[0].attributes).map((name) => {
        const { type, componentType, normalized } = json.accessors[group[0].attributes[name]];
        const parts = group.map((p) => raw(glb, p.attributes[name]));
        const ends = name === 'POSITION' ? group.flatMap((p) => values(glb, p.attributes.POSITION)) : null;
        const range = ends && { min: [0, 1, 2].map((c) => ends.reduce((m, v) => Math.min(m, v[c]), Infinity)), max: [0, 1, 2].map((c) => ends.reduce((m, v) => Math.max(m, v[c]), -Infinity)) };
        return [name, add(Buffer.concat(parts.map((x) => x.bytes)), { byteStride: parts[0].stride, target: 34962 }, { type, componentType, count, ...(normalized && { normalized }), ...range })];
      }));
      let base = 0;
      const order = group.flatMap((p, k) => {
        const from = base;
        base += counts[k];
        return (p.indices === undefined ? Array.from({ length: counts[k] }, (_, i) => i) : values(glb, p.indices).map(([i]) => i)).map((i) => from + i);
      });
      return { attributes, indices: add(Buffer.from(Uint32Array.from(order).buffer), { target: 34963 }, { type: 'SCALAR', componentType: 5125, count: order.length }), material: group[0].material, mode: 4 };
    });
  }
  return { json, bin: Buffer.concat(chunks) };
}

const REFS = {
  accessors: { bufferView: 'bufferViews' },
  images: { bufferView: 'bufferViews' },
  textures: { source: 'images', sampler: 'samplers' },
  skins: { inverseBindMatrices: 'accessors', skeleton: 'nodes', joints: 'nodes' },
  nodes: { mesh: 'meshes', skin: 'skins', children: 'nodes' },
};

function shifted(kind, item, at) {
  const out = { ...item };
  for (const [field, to] of Object.entries(REFS[kind] ?? {})) {
    if (Array.isArray(out[field])) out[field] = out[field].map((i) => i + at[to]);
    else if (out[field] !== undefined) out[field] = out[field] + at[to];
  }
  if (kind === 'meshes') out.primitives = out.primitives.map((p) => ({ ...p, attributes: Object.fromEntries(Object.entries(p.attributes).map(([n, i]) => [n, i + at.accessors])), ...(p.indices !== undefined && { indices: p.indices + at.accessors }), ...(p.material !== undefined && { material: p.material + at.materials }) }));
  if (kind === 'materials') {
    const texture = (t) => (t && t.index !== undefined ? { ...t, index: t.index + at.textures } : t);
    for (const [k, v] of Object.entries(out)) if (k.endsWith('Texture')) out[k] = texture(v);
    if (out.pbrMetallicRoughness) out.pbrMetallicRoughness = Object.fromEntries(Object.entries(out.pbrMetallicRoughness).map(([k, v]) => [k, k.endsWith('Texture') ? texture(v) : v]));
  }
  return out;
}

const KINDS = ['accessors', 'bufferViews', 'images', 'samplers', 'textures', 'materials', 'meshes', 'skins', 'nodes'];

export function appended(into, glb) {
  const at = Object.fromEntries(KINDS.map((k) => [k, (into.json[k] ?? []).length]));
  const offset = into.bin.length + ((4 - (into.bin.length % 4)) % 4);
  for (const kind of KINDS) {
    const items = glb.json[kind] ?? [];
    if (!items.length) continue;
    into.json[kind] = [...(into.json[kind] ?? []), ...items.map((item) => (kind === 'bufferViews' ? { ...item, buffer: 0, byteOffset: (item.byteOffset ?? 0) + offset } : shifted(kind, item, at)))];
  }
  if (glb.bin.length) into.bin = Buffer.concat([into.bin, Buffer.alloc(offset - into.bin.length), glb.bin]);
  return at;
}
