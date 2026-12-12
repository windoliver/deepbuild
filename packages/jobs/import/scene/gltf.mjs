const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const ARRAY_BUFFER = 34962;

export class GltfBuilder {
  constructor() {
    this.json = { asset: { version: '2.0', generator: 'deepbuild scene-import 1.0.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
    this.chunks = [];
    this.length = 0;
  }

  view(bytes, target) {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) { this.chunks.push(Buffer.alloc(pad)); this.length += pad; }
    const view = { buffer: 0, byteOffset: this.length, byteLength: bytes.byteLength };
    if (target) view.target = target;
    this.chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
    this.length += bytes.byteLength;
    this.json.bufferViews.push(view);
    return this.json.bufferViews.length - 1;
  }

  floats(values, type, { vertex = false, bounds = false } = {}) {
    const n = COMPONENTS[type];
    const data = Float32Array.from(values);
    const accessor = { bufferView: this.view(new Uint8Array(data.buffer), vertex ? ARRAY_BUFFER : undefined), componentType: 5126, count: data.length / n, type };
    if (bounds) {
      const min = new Array(n).fill(Infinity);
      const max = new Array(n).fill(-Infinity);
      for (let i = 0; i < data.length; i++) { const k = i % n; if (data[i] < min[k]) min[k] = data[i]; if (data[i] > max[k]) max[k] = data[i]; }
      Object.assign(accessor, { min, max });
    }
    this.json.accessors.push(accessor);
    return this.json.accessors.length - 1;
  }

  joints(values) {
    const wide = values.some((v) => v > 255);
    const data = wide ? Uint16Array.from(values) : Uint8Array.from(values);
    this.json.accessors.push({ bufferView: this.view(new Uint8Array(data.buffer), ARRAY_BUFFER), componentType: wide ? 5123 : 5121, count: data.length / 4, type: 'VEC4' });
    return this.json.accessors.length - 1;
  }

  glb() {
    const json = this.json;
    for (const k of ['meshes', 'materials', 'accessors', 'bufferViews', 'buffers', 'animations', 'skins']) if (Array.isArray(json[k]) && !json[k].length) delete json[k];
    const bin = Buffer.concat([...this.chunks, Buffer.alloc((4 - (this.length % 4)) % 4)]);
    if (bin.length) json.buffers = [{ byteLength: bin.length }];
    return writeGlb(json, bin);
  }
}

export function writeGlb(json, bin) {
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const parts = [text, bin.length ? bin : null];
  const total = 12 + 8 + text.length + (bin.length ? 8 + bin.length : 0);
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'latin1');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const out = [header];
  const chunk = (data, type) => {
    const h = Buffer.alloc(8);
    h.writeUInt32LE(data.length, 0);
    h.writeUInt32LE(type, 4);
    out.push(h, data);
  };
  chunk(parts[0], 0x4e4f534a);
  if (parts[1]) chunk(parts[1], 0x004e4942);
  return Buffer.concat(out);
}

export function readGlb(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.toString('latin1', 0, 4) !== 'glTF') throw new Error('the mesh is no binary glTF');
  let at = 12;
  let json;
  let bin = Buffer.alloc(0);
  while (at + 8 <= b.length) {
    const len = b.readUInt32LE(at);
    const type = b.readUInt32LE(at + 4);
    const data = b.subarray(at + 8, at + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    at += 8 + len;
  }
  if (!json) throw new Error('the mesh has no JSON chunk');
  return { json, bin };
}

export function readAccessor({ json, bin }, index) {
  const a = json.accessors[index];
  const v = json.bufferViews[a.bufferView];
  const n = COMPONENTS[a.type];
  const Type = { 5126: Float32Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType];
  const start = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const copy = new Uint8Array(a.count * n * Type.BYTES_PER_ELEMENT);
  copy.set(new Uint8Array(bin.buffer, start, copy.length));
  return Array.from(new Type(copy.buffer));
}
