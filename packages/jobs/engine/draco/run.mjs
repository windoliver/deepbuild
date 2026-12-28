import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const DRACO = 'KHR_draco_mesh_compression';
const COMPRESSED = [DRACO, 'EXT_meshopt_compression'];
const COMPRESSION_LEVEL = 7;
const QUANTIZATION_BITS = { position: 11, normal: 8, tex_coord: 10, color: 8, generic: 8 };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const COMPONENT = { 5120: [Int8Array, 'AddInt8Attribute'], 5121: [Uint8Array, 'AddUInt8Attribute'], 5122: [Int16Array, 'AddInt16Attribute'], 5123: [Uint16Array, 'AddUInt16Attribute'], 5125: [Uint32Array, 'AddUInt32Attribute'], 5126: [Float32Array, 'AddFloatAttribute'] };

class Refused extends Error {}

function readGlb(b) {
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC || b.readUInt32LE(16) !== JSON_CHUNK) throw new Refused('the mesh is no binary glTF (.glb) file');
  const length = b.readUInt32LE(12);
  let json;
  try { json = JSON.parse(b.subarray(20, 20 + length).toString('utf8')); } catch (e) { throw new Refused(`the .glb file's JSON chunk isn't JSON: ${e.message}`); }
  const at = 20 + length;
  const bin = at + 8 <= b.length && b.readUInt32LE(at + 4) === BIN_CHUNK ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

function writeGlb(json, bin) {
  const pad = (buf, fill) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const data = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + (data.length ? 8 + data.length : 0), 8);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return [h, body]; };
  return Buffer.concat([head, ...chunk(JSON_CHUNK, text), ...(data.length ? chunk(BIN_CHUNK, data) : [])]);
}

function elements({ json, bin }, index) {
  const a = json.accessors?.[index];
  const width = WIDTH[a?.type];
  const [Type] = COMPONENT[a?.componentType] ?? [];
  if (!width || !Type || a.sparse) throw new Refused(`the accessor ${index} is of a kind draco3d doesn't encode`);
  const size = Type.BYTES_PER_ELEMENT * width;
  const out = new Type(a.count * width);
  if (a.bufferView === undefined) return out;
  const view = json.bufferViews?.[a.bufferView];
  if (!view || view.buffer !== 0) throw new Refused(`the accessor ${index} reads a buffer other than the .glb file's binary chunk`);
  const stride = view.byteStride || size;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (a.count && start + stride * (a.count - 1) + size > bin.length) throw new Refused(`the accessor ${index} reads past the .glb file's binary chunk`);
  const bytes = new Uint8Array(out.buffer);
  for (let i = 0; i < a.count; i += 1) bytes.set(bin.subarray(start + i * stride, start + i * stride + size), i * size);
  return out;
}

const attributeType = (m, name) => (name === 'POSITION' ? m.POSITION : name === 'NORMAL' ? m.NORMAL : name.startsWith('TEXCOORD_') ? m.TEX_COORD : name.startsWith('COLOR_') ? m.COLOR : m.GENERIC);

function encoded(m, glb, p, where, positionBits) {
  const builder = new m.MeshBuilder();
  const mesh = new m.Mesh();
  const encoder = new m.Encoder();
  const out = new m.DracoInt8Array();
  try {
    const count = glb.json.accessors?.[p.attributes.POSITION]?.count;
    const indices = p.indices === undefined ? Uint32Array.from({ length: count }, (_, i) => i) : Uint32Array.from(elements(glb, p.indices));
    if (indices.length % 3 || indices.some((i) => i >= count)) throw new Refused(`${where} has indices that aren't triangles of its ${count} vertices`);
    builder.AddFacesToMesh(mesh, indices.length / 3, indices);
    const ids = {};
    for (const [name, index] of Object.entries(p.attributes)) {
      const a = glb.json.accessors[index];
      const values = elements(glb, index);
      if (a.count !== count) throw new Refused(`${where} has ${a.count} ${name} for ${count} vertices`);
      ids[name] = builder[COMPONENT[a.componentType][1]](mesh, attributeType(m, name), a.count, WIDTH[a.type], values);
      if (a.normalized) builder.SetNormalizedFlagForAttribute(mesh, ids[name], true);
    }
    encoder.SetSpeedOptions(10 - COMPRESSION_LEVEL, 10 - COMPRESSION_LEVEL);
    encoder.SetAttributeQuantization(m.POSITION, positionBits);
    encoder.SetAttributeQuantization(m.NORMAL, QUANTIZATION_BITS.normal);
    encoder.SetAttributeQuantization(m.TEX_COORD, QUANTIZATION_BITS.tex_coord);
    encoder.SetAttributeQuantization(m.COLOR, QUANTIZATION_BITS.color);
    encoder.SetAttributeQuantization(m.GENERIC, QUANTIZATION_BITS.generic);
    encoder.SetTrackEncodedProperties(true);
    const length = encoder.EncodeMeshToDracoBuffer(mesh, out);
    if (!length) throw new Refused(`the Draco encoder wrote nothing for ${where}`);
    const bytes = Buffer.alloc(length);
    for (let i = 0; i < length; i += 1) bytes.writeInt8(out.GetValue(i), i);
    return { bytes, ids, points: encoder.GetNumberOfEncodedPoints(), faces: encoder.GetNumberOfEncodedFaces() };
  } finally {
    for (const o of [out, encoder, mesh, builder]) m.destroy(o);
  }
}

function repacked(json, bin, freed, payloads) {
  const kept = new Set();
  for (const a of json.accessors ?? []) for (const v of [a.bufferView, a.sparse?.indices?.bufferView, a.sparse?.values?.bufferView]) if (v !== undefined) kept.add(v);
  for (const image of json.images ?? []) if (image.bufferView !== undefined) kept.add(image.bufferView);
  const dropped = [...freed].filter((v) => !kept.has(v));
  const index = (v) => v - dropped.filter((d) => d < v).length;
  for (const a of json.accessors ?? []) {
    if (a.bufferView !== undefined) a.bufferView = index(a.bufferView);
    if (a.sparse) { a.sparse.indices.bufferView = index(a.sparse.indices.bufferView); a.sparse.values.bufferView = index(a.sparse.values.bufferView); }
  }
  for (const image of json.images ?? []) if (image.bufferView !== undefined) image.bufferView = index(image.bufferView);
  const parts = [];
  let length = 0;
  const views = [];
  const place = (view, bytes) => {
    views.push({ ...view, buffer: 0, byteOffset: length, byteLength: bytes.length });
    const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
    parts.push(padded);
    length += padded.length;
  };
  (json.bufferViews ?? []).forEach((view, v) => {
    if (dropped.includes(v)) return;
    if (view.buffer !== 0) views.push(view);
    else place(view, bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  });
  for (const { p, ids, bytes } of payloads) {
    p.extensions = { ...p.extensions, [DRACO]: { bufferView: views.length, attributes: ids } };
    place({}, bytes);
  }
  json.bufferViews = views;
  json.buffers = [{ ...json.buffers?.[0], byteLength: length }, ...(json.buffers ?? []).slice(1)];
  return Buffer.concat(parts);
}

async function compress(params, input) {
  if (params.mesh !== 'draco') throw new Refused(`draco3d writes mesh: draco only, not ${params.mesh}`);
  if (params.quantize) throw new Refused('draco3d quantizes each attribute itself, so it takes quantize: false; KHR_mesh_quantization on top would quantize the mesh twice');
  const positionBits = params.position_bits ?? QUANTIZATION_BITS.position;
  const glb = readGlb(input);
  const { json } = glb;
  const already = COMPRESSED.filter((e) => (json.extensionsUsed ?? []).includes(e));
  if (already.length) throw new Refused(`the mesh is already compressed with ${already.join(', ')}`);
  const all = (json.meshes ?? []).flatMap((mesh, i) => (mesh.primitives ?? []).map((p, k) => ({ p, where: `mesh ${i} primitive ${k}` })));
  const users = new Map();
  for (const { p, where } of all) {
    for (const a of [...Object.values(p.attributes ?? {}), ...(p.indices === undefined ? [] : [p.indices]), ...(p.targets ?? []).flatMap(Object.values)]) users.set(a, [...new Set([...(users.get(a) ?? []), where])]);
  }
  const triangles = all.filter(({ p }) => (p.mode ?? 4) === 4);
  for (const { p, where } of triangles) {
    if (p.attributes?.POSITION === undefined) throw new Refused(`${where} has no POSITION`);
    for (const a of [...Object.values(p.attributes), ...(p.indices === undefined ? [] : [p.indices])]) {
      const others = users.get(a).filter((w) => w !== where);
      if (others.length) throw new Refused(`${where} shares the accessor ${a} with ${others.join(', ')}, and Draco encodes each primitive's accessors as its own`);
    }
  }
  const m = await require('./draco_encoder_nodejs.cjs')({ wasmBinary: readFileSync(new URL('./draco_encoder.wasm', import.meta.url)), print: () => {}, printErr: () => {} });
  const freed = new Set();
  const payloads = [];
  const strip = (index, count) => {
    const a = json.accessors[index];
    if (a.bufferView !== undefined) freed.add(a.bufferView);
    delete a.bufferView;
    delete a.byteOffset;
    a.count = count;
  };
  for (const { p, where } of triangles) {
    const e = encoded(m, glb, p, where, positionBits);
    for (const a of new Set(Object.values(p.attributes))) strip(a, e.points);
    if (p.indices === undefined) {
      json.accessors.push({ componentType: 5125, count: e.faces * 3, type: 'SCALAR' });
      p.indices = json.accessors.length - 1;
    } else strip(p.indices, e.faces * 3);
    payloads.push({ p, ids: e.ids, bytes: e.bytes });
  }
  let bin = glb.bin;
  if (payloads.length) {
    bin = repacked(json, glb.bin, freed, payloads);
    json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), DRACO])];
    json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), DRACO])];
  }
  const out = writeGlb(json, bin);
  const receipt = { bytes_in: input.length, bytes_out: out.length, extensions_required: json.extensionsRequired ?? [], quantization_bits: { ...QUANTIZATION_BITS, position: positionBits } };
  return { mesh: out, receipt: Buffer.from(`${JSON.stringify(receipt)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const wrote = await compress(params, Buffer.from(String(inputs.mesh ?? ''), 'base64'));
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `compress: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
