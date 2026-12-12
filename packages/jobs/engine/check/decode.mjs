import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { readGlb, writeGlb } from './glb.mjs';
import { MeshoptDecoder } from './vendor/meshopt_decoder.mjs';

const require = createRequire(import.meta.url);
const MESHOPT = 'EXT_meshopt_compression';
const DRACO = 'KHR_draco_mesh_compression';
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function dropExtension(object, name) {
  const { [name]: _dropped, ...rest } = object.extensions ?? {};
  if (Object.keys(rest).length) object.extensions = rest;
  else delete object.extensions;
}

function decodedDraco(m, bytes, names, where) {
  const decoder = new m.Decoder();
  const mesh = new m.Mesh();
  try {
    const status = decoder.DecodeArrayToMesh(bytes, bytes.length, mesh);
    if (!status.ok() || mesh.ptr === 0) throw Error(`${where}'s Draco data doesn't decode: ${status.error_msg()}`);
    const points = mesh.num_points();
    const faces = mesh.num_faces();
    const take = (Type, length, fill) => {
      const at = m._malloc(Math.max(length * 4, 4));
      try {
        fill(at);
        return new Type(m.HEAPU8.buffer, at, length).slice();
      } finally {
        m._free(at);
      }
    };
    const indices = take(Uint32Array, faces * 3, (at) => decoder.GetTrianglesUInt32Array(mesh, faces * 12, at));
    const attributes = Object.fromEntries(Object.entries(names).map(([name, id]) => {
      const attribute = decoder.GetAttributeByUniqueId(mesh, id);
      if (!attribute.ptr) throw Error(`${where}'s Draco data holds no attribute ${id} for ${name}`);
      const length = points * attribute.num_components();
      return [name, take(Float32Array, length, (at) => decoder.GetAttributeDataArrayForAllPoints(mesh, attribute, m.DT_FLOAT32, length * 4, at))];
    }));
    return { points, indices, attributes };
  } finally {
    m.destroy(mesh);
    m.destroy(decoder);
  }
}

function bounds(values, width) {
  const min = new Array(width).fill(Infinity);
  const max = new Array(width).fill(-Infinity);
  values.forEach((x, i) => { min[i % width] = Math.min(min[i % width], x); max[i % width] = Math.max(max[i % width], x); });
  return { min, max };
}

export async function plain(glb) {
  const { json, bin } = readGlb(glb);
  const used = json.extensionsUsed ?? [];
  if (!used.includes(MESHOPT) && !used.includes(DRACO)) return glb;
  const fallback = (json.buffers ?? []).map((b) => b.extensions?.[MESHOPT]?.fallback === true);
  const views = json.bufferViews ?? [];
  if (views.some((v) => !v.extensions?.[MESHOPT] && v.buffer !== 0)) throw Error('a buffer view reads a buffer other than the .glb file\'s binary chunk');
  if (views.some((v) => v.extensions?.[MESHOPT] && v.extensions[MESHOPT].buffer !== 0)) throw Error(`an ${MESHOPT} buffer view reads its data from a buffer other than the .glb file's binary chunk`);
  await MeshoptDecoder.ready;
  const contents = views.map((v) => {
    const ext = v.extensions?.[MESHOPT];
    if (!ext) return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    const target = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(target, ext.count, ext.byteStride, bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength), ext.mode, ext.filter);
    dropExtension(v, MESHOPT);
    return Buffer.from(target.buffer, target.byteOffset, target.byteLength);
  });
  const primitives = (json.meshes ?? []).flatMap((mesh, i) => (mesh.primitives ?? []).map((p, k) => ({ p, where: `mesh ${i} primitive ${k}` }))).filter(({ p }) => p.extensions?.[DRACO]);
  if (primitives.length) {
    const m = await require('./draco_decoder_nodejs.cjs')({ wasmBinary: readFileSync(new URL('./draco_decoder.wasm', import.meta.url)), print: () => {}, printErr: () => {} });
    const add = (bytes, target) => {
      views.push({ buffer: 0, byteLength: bytes.byteLength, target });
      contents.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      return views.length - 1;
    };
    for (const { p, where } of primitives) {
      const ext = p.extensions[DRACO];
      const decoded = decodedDraco(m, contents[ext.bufferView], ext.attributes, where);
      for (const [name, values] of Object.entries(decoded.attributes)) {
        const a = json.accessors[p.attributes[name]];
        if (!a) throw Error(`${where}'s Draco attribute ${name} has no accessor among the primitive's attributes`);
        Object.assign(a, { bufferView: add(values, 34962), componentType: 5126, count: decoded.points });
        delete a.byteOffset;
        delete a.normalized;
        if (a.min || a.max) Object.assign(a, bounds(values, WIDTH[a.type]));
      }
      const index = { bufferView: add(decoded.indices, 34963), componentType: 5125, count: decoded.indices.length, type: 'SCALAR' };
      if (p.indices === undefined) {
        json.accessors.push(index);
        p.indices = json.accessors.length - 1;
      } else {
        const a = json.accessors[p.indices];
        delete a.byteOffset;
        Object.assign(a, index);
      }
      dropExtension(p, DRACO);
    }
  }
  const parts = [];
  let length = 0;
  views.forEach((v, i) => {
    const padding = Buffer.alloc((4 - (contents[i].length % 4)) % 4);
    Object.assign(v, { buffer: 0, byteOffset: length, byteLength: contents[i].length });
    parts.push(contents[i], padding);
    length += contents[i].length + padding.length;
  });
  json.buffers = [{ ...json.buffers.find((_, i) => !fallback[i]), byteLength: length }];
  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    const rest = (json[key] ?? []).filter((e) => e !== MESHOPT && e !== DRACO);
    if (rest.length) json[key] = rest;
    else delete json[key];
  }
  return writeGlb(json, Buffer.concat(parts));
}
