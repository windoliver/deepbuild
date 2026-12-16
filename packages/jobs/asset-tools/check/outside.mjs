import { readSource, sha256 } from './formats.mjs';
import { createHash } from 'node:crypto';
import { decodePixels, formatOf } from './pixels.mjs';
import { alembicEntries, sequenceHolds } from './abc.mjs';
import { filesNamed, materialHolds } from './mtlx.mjs';
import { accessorValues, bvhHolds } from './bvh.mjs';
import { fbxClipHolds } from './fbx-time.mjs';
import { lwoHolds, mddHolds, vtkHolds } from './faces.mjs';

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const FBX_MAGIC = Buffer.from('Kaydara FBX Binary  \0', 'latin1');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOUR_CHUNKS = ['sRGB', 'gAMA', 'iCCP', 'cHRM'];
const ERROR_LINE = /\b(Error|ERROR|Traceback)\b/;

function readGlb(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== GLB_MAGIC) throw Error('it isn\'t a binary glTF file');
  if (b.readUInt32LE(4) !== 2) throw Error(`it is binary glTF version ${b.readUInt32LE(4)}, not 2`);
  if (b.readUInt32LE(8) !== b.length) throw Error(`its header says ${b.readUInt32LE(8)} bytes and it holds ${b.length}`);
  let json;
  let bin;
  for (let at = 12; at + 8 <= b.length;) {
    const size = b.readUInt32LE(at);
    const type = b.readUInt32LE(at + 4);
    const body = b.subarray(at + 8, at + 8 + size);
    if (body.length !== size) throw Error(`a chunk at byte ${at} runs past the file's end`);
    if (type === JSON_CHUNK && json === undefined) json = JSON.parse(body.toString('utf8'));
    else if (type === BIN_CHUNK && bin === undefined) bin = body;
    at += 8 + size;
  }
  if (!json) throw Error('it holds no JSON chunk');
  return { json, bin };
}

function triangleCount(json, primitive) {
  const mode = primitive.mode ?? 4;
  const accessor = json.accessors?.[primitive.indices ?? primitive.attributes?.POSITION];
  const n = accessor?.count ?? 0;
  if (mode === 4) return Math.floor(n / 3);
  if (mode === 5 || mode === 6) return Math.max(0, n - 2);
  return 0;
}

function counts(bytes) {
  const { json } = readGltf(bytes);
  const meshes = json.meshes ?? [];
  return {
    meshes: meshes.length,
    triangles: meshes.reduce((sum, m) => sum + (m.primitives ?? []).reduce((s, p) => s + triangleCount(json, p), 0), 0),
    materials: (json.materials ?? []).length,
    skins: (json.skins ?? []).length,
    animations: (json.animations ?? []).length,
  };
}

function reported(report) {
  const meshes = Array.isArray(report.meshes) ? report.meshes : [];
  return {
    meshes: meshes.length,
    triangles: meshes.reduce((sum, m) => sum + (Number.isFinite(m?.triangles) ? m.triangles : NaN), 0),
    materials: report.materials,
    skins: report.skins,
    animations: report.animations,
  };
}

const CORE_SLOTS = [['pbrMetallicRoughness', 'baseColorTexture'], ['pbrMetallicRoughness', 'metallicRoughnessTexture'], [null, 'normalTexture'], [null, 'occlusionTexture'], [null, 'emissiveTexture']];

function referencedTextures(material) {
  const core = CORE_SLOTS.filter(([under, key]) => (under ? material[under] : material)?.[key]).map(([, key]) => ({ input: key }));
  const lobes = Object.entries(material.extensions ?? {}).flatMap(([extension, body]) => Object.entries(body ?? {})
    .filter(([key, info]) => key.endsWith('Texture') && Number.isInteger(info?.index))
    .map(([key]) => ({ input: `${extension}/${key}`, extension })));
  return [...core, ...lobes];
}

function listedHolds(json, report, expect) {
  const found = [];
  const listed = (list) => (Array.isArray(list) ? list : []);
  const admitted = typeof report.code !== 'string';
  for (const e of json.extensionsRequired ?? []) if (admitted && !READ_BY_PROBE.has(e)) found.push(`the report admits a file that requires ${e}, which the probe doesn't read`);
  (json.materials ?? []).forEach((material, i) => {
    for (const t of referencedTextures(material)) {
      const named = (entry) => entry?.material === i && (entry.input === t.input || (t.extension && entry.input === t.extension));
      if (!listed(report.kept).some(named) && !listed(report.dropped).some(named)) found.push(`material ${i} (${material.name ?? 'unnamed'}) references ${t.input}, which the report neither keeps nor drops`);
    }
  });
  if (Number.isInteger(expect.dropped)) for (const entry of listed(report.dropped).slice(expect.dropped)) found.push(`the report drops ${JSON.stringify(entry)}, past the ${expect.dropped} expected`);
  return found;
}

function setsOf(json, prefix) {
  return Math.max(0, ...(json.meshes ?? []).flatMap((m) => (m.primitives ?? []).map((p) => Object.keys(p.attributes ?? {}).filter((k) => k.startsWith(prefix)).length)));
}

function curveTangents(json) {
  const count = (i) => json.accessors?.[i]?.count ?? 0;
  return (json.animations ?? []).flatMap((a) => a.samplers ?? []).filter((s) => s.interpolation === 'CUBICSPLINE')
    .filter((s) => count(s.output) === 3 * count(s.input)).reduce((sum, s) => sum + count(s.input), 0);
}

function channelHolds(json, report, expect) {
  const meshes = Array.isArray(report.meshes) ? report.meshes : [];
  const most = (k) => Math.max(0, ...meshes.map((m) => (Number.isInteger(m?.[k]) ? m[k] : NaN)));
  const keys = [
    ['uv_sets', setsOf(json, 'TEXCOORD_'), most('uv_sets')],
    ['vertex_colors', setsOf(json, 'COLOR_'), most('vertex_colors')],
    ['curve_tangents', curveTangents(json), report.curve_tangents],
  ];
  const found = [];
  for (const [key, file, theirs] of keys) {
    if (!Number.isInteger(expect[key])) continue;
    if (file !== expect[key]) found.push(`${key}: expected ${expect[key]}, the file holds ${file}`);
    if (theirs !== expect[key]) found.push(`${key}: expected ${expect[key]}, the report reads ${theirs ?? 'none'}`);
  }
  return found;
}

export function importHolds(file, reportBytes, logBytes, expect) {
  let report;
  try { report = JSON.parse(Buffer.from(reportBytes).toString('utf8')); } catch { return ['the importer\'s report isn\'t JSON']; }
  if (typeof report !== 'object' || report === null) return ['the importer\'s report isn\'t an object'];
  let own;
  try { own = counts(file); } catch (e) { return [`the imported file can't be read: ${e.message}`]; }
  const who = typeof report.importer === 'string' ? report.importer : 'the importer';
  const found = Buffer.from(logBytes).toString('utf8').split(/\r?\n/).filter((line) => ERROR_LINE.test(line)).map((line) => `${who}'s log: ${line.trim().slice(0, 300)}`);
  for (const e of Array.isArray(report.errors) ? report.errors : []) found.push(`${who} reports the error: ${String(e).slice(0, 300)}`);
  const theirs = reported(report);
  for (const [name, value] of Object.entries(own)) if (theirs[name] !== value) found.push(`${who} imported ${theirs[name] ?? 'no count of'} ${name}, where the file holds ${value}`);
  if (expect) found.push(...listedHolds(readGltf(file).json, report, expect), ...channelHolds(readGltf(file).json, report, expect));
  return found;
}

function bufferMissing(json, bin) {
  const found = [];
  (json.buffers ?? []).forEach((buffer, i) => {
    if (buffer.uri === undefined) {
      if (i !== 0 || !bin) found.push(`buffer ${i} names no file and the .glb holds no binary chunk for it`);
      else if (bin.length < buffer.byteLength) found.push(`buffer ${i} is ${buffer.byteLength} bytes and the binary chunk holds ${bin.length}`);
    } else if (!String(buffer.uri).startsWith('data:')) found.push(`buffer ${i} names the file ${buffer.uri}, which the .glb doesn't hold`);
  });
  (json.bufferViews ?? []).forEach((view, i) => {
    const buffer = json.buffers?.[view.buffer];
    if (!buffer) found.push(`buffer view ${i} names buffer ${view.buffer}, which the file doesn't hold`);
    else if ((view.byteOffset ?? 0) + view.byteLength > buffer.byteLength) found.push(`buffer view ${i} runs past buffer ${view.buffer}'s ${buffer.byteLength} bytes`);
  });
  (json.images ?? []).forEach((image, i) => {
    if (image.bufferView !== undefined) {
      if (!json.bufferViews?.[image.bufferView]) found.push(`image ${i} names buffer view ${image.bufferView}, which the file doesn't hold`);
    } else if (!String(image.uri ?? '').startsWith('data:')) found.push(`image ${i} names the file ${image.uri ?? '(none)'}, which the .glb doesn't hold`);
  });
  return found;
}

const READ_BY_PROBE = new Set([
  'KHR_texture_transform', 'KHR_texture_basisu', 'KHR_mesh_quantization', 'KHR_lights_punctual', 'KHR_materials_emissive_strength', 'KHR_materials_unlit',
  'KHR_materials_variants', 'EXT_mesh_gpu_instancing', 'KHR_animation_pointer',
  ...['sheen', 'anisotropy', 'diffuse_transmission', 'transmission', 'ior', 'volume', 'dispersion', 'iridescence', 'specular', 'diffuse_roughness', 'clearcoat'].map((l) => `KHR_materials_${l}`),
]);
const MTL_MAP = /^(map_\w+|bump|disp|decal|refl|norm)\s+(.+)$/i;

function dataUri(uri) {
  const at = uri.indexOf(';base64,');
  return at >= 0 ? Buffer.from(uri.slice(at + 8), 'base64') : Buffer.from(decodeURIComponent(uri.slice(uri.indexOf(',') + 1)), 'latin1');
}

function readGltf(bytes) {
  const b = Buffer.from(bytes);
  return b.length >= 4 && b.readUInt32LE(0) === GLB_MAGIC ? readGlb(b) : { json: JSON.parse(b.toString('utf8')) };
}

function viewBytes(json, buffers, index) {
  const view = json.bufferViews?.[index];
  const buffer = view && buffers[view.buffer ?? 0];
  return buffer?.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
}

const TEXTURE_SOURCES = ['EXT_texture_webp', 'EXT_texture_avif'];
const sourceOf = (texture) => TEXTURE_SOURCES.map((e) => texture.extensions?.[e]?.source).find((s) => s !== undefined) ?? texture.source;

function gltfImages(json, bin, side, found) {
  const sideFile = (uri, what) => {
    const held = side.get(uri) ?? side.get(decodeURIComponent(uri));
    if (!held) found.push(`the source names the ${what} ${uri}, which no side file holds`);
    return held;
  };
  const buffers = (json.buffers ?? []).map((b) => (b.uri === undefined ? bin : String(b.uri).startsWith('data:') ? dataUri(b.uri) : sideFile(b.uri, 'buffer')));
  const textures = json.textures ?? [];
  const read = new Set(textures.map(sourceOf));
  const fallback = new Set(textures.filter((t) => sourceOf(t) !== t.source).map((t) => t.source));
  return (json.images ?? []).flatMap((image, i) => {
    if (fallback.has(i) && !read.has(i)) return [];
    const name = image.uri && !String(image.uri).startsWith('data:') ? image.uri : `image ${i}`;
    const used = textures.flatMap((t, k) => (sourceOf(t) === i ? [k] : []));
    if (image.bufferView !== undefined) return [{ name, bytes: viewBytes(json, buffers, image.bufferView), textures: used }];
    if (String(image.uri ?? '').startsWith('data:')) return [{ name, bytes: dataUri(image.uri), textures: used }];
    return [{ name, bytes: sideFile(image.uri, 'image'), textures: used }];
  });
}

function objImages(file, side, found) {
  const lines = (b) => Buffer.from(b).toString('utf8').split(/\r?\n/).map((l) => l.trim());
  const images = [];
  for (const line of lines(file).filter((l) => /^mtllib\s/.test(l))) {
    for (const mtl of line.slice(6).trim().split(/\s+/)) {
      const library = side.get(mtl);
      if (!library) { found.push(`the source names the material library ${mtl}, which no side file holds`); continue; }
      for (const map of lines(library).map((l) => MTL_MAP.exec(l)).filter(Boolean)) {
        const uri = map[2].trim().split(/\s+/).at(-1);
        const bytes = side.get(uri);
        if (!bytes) found.push(`the source names the image ${uri}, which no side file holds`);
        images.push({ name: uri, bytes });
      }
    }
  }
  return images;
}

function sourceImages(params, inputs, found) {
  const names = Array.isArray(params.side) ? params.side : [];
  const side = new Map(names.map((uri, i) => [String(uri), inputs.side?.[i]]).filter(([, b]) => b !== undefined));
  try {
    if (params.from === 'gltf') { const { json, bin } = readGltf(inputs.file ?? []); return gltfImages(json, bin, side, found); }
    if (params.from === 'obj') return objImages(inputs.file ?? [], side, found);
    if (params.from === 'fbx') return [...side].map(([name, bytes]) => ({ name, bytes })).filter((image) => DECODED.has(formatOf(image.bytes, image.name)));
  } catch (e) { found.push(`the source can't be read: ${e.message}`); }
  return [];
}

function outputImages(json, bin) {
  return (json.images ?? []).map((image) => (image.bufferView !== undefined ? viewBytes(json, [bin], image.bufferView) : String(image.uri ?? '').startsWith('data:') ? dataUri(image.uri) : undefined));
}

const DECODED = new Set(['webp', 'avif', 'tga', 'tiff']);

function unlike(bytes, source) {
  if (!bytes) return 'is no image the .glb holds';
  const format = formatOf(bytes);
  if (format !== 'png') return format === 'other' ? 'is no PNG' : `is a ${format.toUpperCase()}, not a PNG`;
  let png;
  try { png = decodePixels(bytes); } catch (e) { return `can't be decoded: ${e.message}`; }
  if (png.width !== source.width || png.height !== source.height) return `is ${png.width} × ${png.height}, where the source's is ${source.width} × ${source.height}`;
  if (png.depth !== source.depth) return `is ${png.depth}-bit, where the source's is ${source.depth}-bit`;
  const at = png.data.findIndex((v, k) => v !== source.data[k]);
  return at < 0 ? '' : `differs from the source's at pixel (${(at >> 2) % png.width}, ${Math.floor((at >> 2) / png.width)})`;
}

function decodedHeld(image, json, held) {
  const what = `the source's ${formatOf(image.bytes, image.name).toUpperCase()} image ${image.name} (sha256 ${createHash('sha256').update(image.bytes).digest('hex')})`;
  let source;
  try { source = decodePixels(image.bytes, image.name); } catch (e) { return [`${what} can't be decoded: ${e.message}`]; }
  if (image.textures?.length) {
    return image.textures.flatMap((k) => {
      const index = json.textures?.[k]?.source;
      const why = unlike(held[index], source);
      return why ? [`${what} isn't the mesh output's texture ${k} as a PNG of its pixels: that texture's image ${index ?? '(none)'} ${why}`] : [];
    });
  }
  const reasons = held.map((bytes, i) => [i, unlike(bytes, source)]);
  if (reasons.some(([, why]) => !why)) return [];
  return [`${what} isn't in the mesh output as a PNG of its pixels: ${reasons.map(([i, why]) => `image ${i} ${why}`).join('; ') || 'it holds no image'}`];
}

export function convertHolds(params, inputs, outputs) {
  if (params.to === 'fbx') {
    const fbx = Buffer.from(outputs.fbx ?? []);
    return fbx.subarray(0, FBX_MAGIC.length).equals(FBX_MAGIC) ? [] : ['the fbx output isn\'t a binary FBX file'];
  }
  let glb;
  try { glb = readGlb(outputs.mesh ?? []); } catch (e) { return [`the mesh output can't be read: ${e.message}`]; }
  const found = bufferMissing(glb.json, glb.bin);
  if (params.from === 'bvh') found.push(...bvhHolds(params, inputs.file, glb));
  const read = { json: glb.json, bin: glb.bin ?? Buffer.alloc(0) };
  if (params.from === 'lwo') found.push(...lwoHolds(inputs.file, read));
  if (params.from === 'mdd') found.push(...mddHolds(params, inputs.file, read));
  if (params.from === 'vtk') found.push(...vtkHolds(params, inputs.file, read));
  if (params.from === 'fbx') found.push(...fbxClipHolds(inputs.file, glb, (i) => accessorValues(glb.json, glb.bin, i).map((row) => row[0])));
  for (const e of (glb.json.extensionsRequired ?? []).filter((x) => !READ_BY_PROBE.has(x))) found.push(`extension_required: the mesh output requires ${e}, which the probe doesn't read; a convert writes a .glb whose every required extension the probe reads`);
  if (params.from === 'abc') found.push(...sequenceHolds(inputs.file ?? [], glb));
  if (params.from === 'mtlx') found.push(...materialHolds(params, inputs, glb, outputs.receipt));
  const held = outputImages(glb.json, glb.bin);
  for (const image of sourceImages(params, inputs, found)) {
    if (!image.bytes) continue;
    if (DECODED.has(formatOf(image.bytes, image.name))) found.push(...decodedHeld(image, glb.json, held));
    else if (!held.some((b) => b?.equals(image.bytes))) found.push(`the source's image ${image.name} isn't in the mesh output: no image there holds its bytes`);
  }
  return [...found, ...formatHolds(params, inputs, glb, outputs.receipt)];
}

const near = (v) => String(Number(v.toPrecision(6)));
const span = (box) => [0, 1, 2].map((k) => `${'xyz'[k]} ${near(box.min[k])} to ${near(box.max[k])} m`).join(', ');

function formatHolds(params, inputs, glb, receiptBytes) {
  let source;
  try { source = readSource(params, inputs); } catch (e) { return [`the source file ${sha256(inputs.file)} can't be read: ${e.message}`]; }
  if (!source) return [];
  const found = [];
  const file = `the source file ${sha256(inputs.file)}`;
  const out = worldBounds(glb.json, glb.bin);
  if (!source.box.empty && out) {
    const size = Math.max(...[0, 1, 2].map((k) => source.box.max[k] - source.box.min[k]));
    const off = [0, 1, 2].some((k) => Math.abs(out.min[k] - source.box.min[k]) > 1e-4 * size || Math.abs(out.max[k] - source.box.max[k]) > 1e-4 * size);
    if (off) found.push(`the mesh output spans ${span(out)}, where ${file} (${params.from}), read in its own units and turned from its own up axis to +Y, spans ${span(source.box)}: a convert keeps the file's units and up axis`);
  }
  for (const c of source.colours ?? []) {
    const m = (glb.json.materials ?? []).find((x) => x.name === c.name);
    const got = m?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
    if (!m) found.push(`${file} holds the material ${c.name}, which the mesh output doesn't hold by that name`);
    else if (c.linear.some((v, k) => Math.abs(got[k] - v) > 1e-4)) found.push(`the material ${c.name}'s base color is (${got.slice(0, 3).map((v) => Number(v.toFixed(4))).join(', ')}), where ${file}'s display color ${c.srgb} is sRGB, linear (${c.linear.map((v) => v.toFixed(4)).join(', ')}): a glTF base color factor is linear`);
  }
  if (source.unheld?.length) {
    let rows = [];
    try { rows = JSON.parse(Buffer.from(receiptBytes ?? []).toString('utf8'))?.dropped ?? []; } catch { rows = []; }
    const names = (Array.isArray(rows) ? rows : []).map((r) => String(typeof r === 'string' ? r : r?.name ?? '').toLowerCase());
    for (const u of source.unheld) if (!names.some((n) => n.includes(String(u.id).toLowerCase()))) found.push(`${file}'s ${u.what} ${u.id} isn't listed in the receipt's dropped rows: what glTF can't hold is listed there, never dropped silently`);
  }
  return found;
}

function boxes(b, from, to) {
  const out = [];
  for (let at = from; at + 8 <= to;) {
    let size = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    let head = 8;
    if (size === 1) { size = Number(b.readBigUInt64BE(at + 8)); head = 16; } else if (size === 0) size = to - at;
    if (size < head || at + size > to) break;
    out.push({ type, start: at + head, end: at + size });
    at += size;
  }
  return out;
}

export function videoHolds(params, bytes) {
  const b = Buffer.from(bytes);
  const top = boxes(b, 0, b.length);
  if (top[0]?.type !== 'ftyp') return ['the video isn\'t an ISO media file: it starts with no ftyp box'];
  const moov = top.find((x) => x.type === 'moov');
  if (!moov) return ['the video holds no moov box'];
  for (const trak of boxes(b, moov.start, moov.end).filter((x) => x.type === 'trak')) {
    const inner = boxes(b, trak.start, trak.end);
    const mdia = inner.find((x) => x.type === 'mdia');
    const hdlr = mdia && boxes(b, mdia.start, mdia.end).find((x) => x.type === 'hdlr');
    if (!hdlr || b.toString('latin1', hdlr.start + 8, hdlr.start + 12) !== 'vide') continue;
    const tkhd = inner.find((x) => x.type === 'tkhd');
    if (!tkhd) return ['the video track holds no tkhd box'];
    const at = tkhd.start + (b[tkhd.start] === 1 ? 88 : 76);
    const [w, h] = [b.readUInt32BE(at) / 65536, b.readUInt32BE(at + 4) / 65536];
    const [sw, sh] = params.size;
    return w === sw && h === sh ? [] : [`the video is ${w} × ${h}, not size ${sw} × ${sh}`];
  }
  return ['the video holds no video track'];
}

export function occlusionHolds(params, bytes) {
  const b = Buffer.from(bytes);
  if (!b.subarray(0, 8).equals(PNG_SIGNATURE)) return ['the occlusion map isn\'t a PNG'];
  const found = [];
  for (let at = 8; at + 12 <= b.length;) {
    const size = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    if (type === 'IHDR') {
      const [w, h, depth] = [b.readUInt32BE(at + 8), b.readUInt32BE(at + 12), b[at + 16]];
      if (w !== params.size || h !== params.size) found.push(`the occlusion map is ${w} × ${h}, not size ${params.size} × ${params.size}`);
      if (depth !== 8) found.push(`the occlusion map is ${depth}-bit, not 8-bit`);
    }
    if (COLOUR_CHUNKS.includes(type)) found.push(`the occlusion map carries a ${type} chunk, and a data map is linear with no colour tag`);
    at += 12 + size;
  }
  return found;
}

function leavesFolder(uri) {
  const u = String(uri);
  if (/^data:/i.test(u)) return undefined;
  if (/^file:/i.test(u)) return 'a file: URI';
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) || /^[\\/]/.test(u)) return 'an absolute path';
  let path = u;
  try { path = decodeURIComponent(u); } catch { path = u; }
  if (/^[\\/]|^[a-z]:/i.test(path)) return 'an absolute path';
  let depth = 0;
  for (const part of path.split(/[\\/]/)) {
    if (part === '..') depth -= 1;
    else if (part && part !== '.') depth += 1;
    if (depth < 0) return 'a relative path that leaves the source\'s folder';
  }
  return undefined;
}

function namedSideFiles(params, inputs) {
  const named = [];
  for (const uri of Array.isArray(params.side) ? params.side : []) named.push({ what: 'side file', uri: String(uri) });
  const side = new Map((Array.isArray(params.side) ? params.side : []).map((uri, i) => [String(uri), inputs.side?.[i]]).filter(([, b]) => b !== undefined));
  if (params.from === 'gltf') {
    const { json } = readGltf(inputs.file ?? []);
    for (const b of json.buffers ?? []) if (b.uri !== undefined) named.push({ what: 'buffer', uri: String(b.uri) });
    for (const i of json.images ?? []) if (i.uri !== undefined) named.push({ what: 'image', uri: String(i.uri) });
  }
  if (params.from === 'mtlx') named.push(...filesNamed(inputs.file ?? []));
  if (params.from === 'obj') {
    const lines = (b) => Buffer.from(b).toString('utf8').split(/\r?\n/).map((l) => l.trim());
    for (const line of lines(inputs.file ?? []).filter((l) => /^mtllib\s/.test(l))) {
      const rest = line.slice(6).trim();
      for (const mtl of rest.startsWith('"') ? [rest.replace(/^"|"$/g, '')] : rest.split(/\s+/)) {
        named.push({ what: 'material library', uri: mtl });
        const library = side.get(mtl);
        if (library) for (const map of lines(library).map((l) => MTL_MAP.exec(l)).filter(Boolean)) named.push({ what: 'image', uri: map[2].trim().split(/\s+/).at(-1) });
      }
    }
  }
  return named;
}

export function sideHolds(params, inputs) {
  let named;
  try { named = namedSideFiles(params, inputs); } catch (e) { return [`the source can't be read: ${e.message}`]; }
  return named.flatMap(({ what, uri }) => {
    const why = leavesFolder(uri);
    return why ? [`the source names the ${what} ${uri}, ${why}: a side file is read only from inside the source's folder, so nothing outside it was opened`] : [];
  });
}

const METRES = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254 };
const UNIT_NAMES = { mm: 'millimetres', cm: 'centimetres', in: 'inches' };
const FORMAT_SCALE = { stl: 0.001, '3mf': 0.001, amf: 0.001, ldr: 0.0004, mpd: 0.0004 };
const shown = (v) => String(Number(v.toPrecision(2)));

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

function local(node) {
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

function positionBox(json, bin, index) {
  const a = json.accessors?.[index];
  if (!a) return undefined;
  if (Array.isArray(a.min) && Array.isArray(a.max) && !a.normalized) return { min: a.min, max: a.max };
  const view = json.bufferViews?.[a.bufferView];
  if (!view || !bin || a.componentType !== 5126) return undefined;
  const stride = view.byteStride ?? 12;
  const at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < 3; k++) {
    const v = bin.readFloatLE(at + i * stride + k * 4);
    min[k] = Math.min(min[k], v);
    max[k] = Math.max(max[k], v);
  }
  return { min, max };
}

function worldBounds(json, bin) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const children = new Set((json.nodes ?? []).flatMap((n) => n.children ?? []));
  const roots = json.scenes?.[json.scene ?? 0]?.nodes ?? (json.nodes ?? []).map((_, i) => i).filter((i) => !children.has(i));
  const visit = (i, parent) => {
    const node = json.nodes?.[i];
    if (!node) return;
    const world = multiply(parent, local(node));
    for (const p of json.meshes?.[node.mesh]?.primitives ?? []) {
      const box = positionBox(json, bin, p.attributes?.POSITION);
      if (!box) continue;
      for (let c = 0; c < 8; c++) {
        const v = [0, 1, 2].map((k) => ((c >> k) & 1 ? box.max[k] : box.min[k]));
        for (let k = 0; k < 3; k++) {
          const w = world[k] * v[0] + world[4 + k] * v[1] + world[8 + k] * v[2] + world[12 + k];
          min[k] = Math.min(min[k], w);
          max[k] = Math.max(max[k], w);
        }
      }
    }
    for (const c of node.children ?? []) visit(c, world);
  };
  for (const r of roots) visit(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return min[0] <= max[0] ? { min, max } : undefined;
}

export function unitsHold(params, outputs) {
  const expect = params.expect;
  if (!expect || params.to !== 'glb') return [];
  let glb;
  try { glb = readGlb(outputs.mesh ?? []); } catch (e) { return [`convert.units: the mesh output can't be read: ${e.message}`]; }
  const bounds = worldBounds(glb.json, glb.bin);
  const extent = bounds && bounds.max.map((m, k) => m - bounds.min[k]);
  if (!extent) return ['convert.units: the mesh output holds no positions to measure against expect.size'];
  const axis = expect.axis ?? 'largest';
  const measured = axis === 'largest' ? Math.max(...extent) : extent['xyz'.indexOf(axis)];
  const ratio = measured / expect.size;
  if (ratio < 10 && ratio > 0.1) return [];
  const scale = METRES[params.units] ?? params.unit_scale ?? FORMAT_SCALE[params.from] ?? 1;
  const off = (u) => Math.abs(Math.log((measured / scale) * METRES[u] / expect.size));
  const fits = Object.keys(UNIT_NAMES).filter((u) => off(u) <= Math.log(2)).sort((a, b) => off(a) - off(b));
  const what = axis === 'largest' ? 'largest extent' : `extent along ${axis}`;
  const fix = fits.length ? `the file reads as ${UNIT_NAMES[fits[0]]} (units: ${fits[0]}), where it measures ${shown((measured / scale) * METRES[fits[0]])} m` : 'none of millimetres, centimetres or inches brings it within a factor of 2 of it';
  return [`convert.units: the converted ${what} is ${shown(measured)} m against expect.size ${shown(expect.size)} m, a factor of 10 or more apart; ${fix}. The convert never rescales on its own, so nothing was kept`];
}

const CONTENT_KINDS = ['object', 'material', 'clip', 'image', 'attribute'];
const GLTF_ATTRIBUTES = { uv: 'TEXCOORD_0', N: 'NORMAL', Cd: 'COLOR_0' };
const STATES = ['kept', 'dropped', 'refused'];
const stem = (p) => String(p).split(/[\\/]/).at(-1).replace(/\.[^.]*$/, '');

function gltfEntries(json) {
  return [
    ...(json.nodes ?? []).flatMap((n, i) => (n.mesh === undefined ? [] : [{ kind: 'object', path: n.name ?? `node ${i}` }])),
    ...(json.materials ?? []).map((m, i) => ({ kind: 'material', path: m.name ?? `material ${i}` })),
    ...(json.animations ?? []).map((a, i) => ({ kind: 'clip', path: a.name ?? `animation ${i}` })),
    ...(json.images ?? []).map((m, i) => ({ kind: 'image', path: (m.uri && !String(m.uri).startsWith('data:') ? m.uri : m.name) ?? `image ${i}` })),
  ];
}

function sourceEntries(params, inputs) {
  if (params.from === 'gltf') return gltfEntries(readGltf(inputs.file ?? []).json);
  if (params.from === 'abc') return alembicEntries(inputs.file ?? []);
  if (params.from !== 'obj') return [];
  const side = new Map((Array.isArray(params.side) ? params.side : []).map((uri, i) => [String(uri), inputs.side?.[i]]).filter(([, b]) => b !== undefined));
  const lines = (b) => Buffer.from(b).toString('utf8').split(/\r?\n/).map((l) => l.trim());
  const entries = [];
  for (const line of lines(inputs.file ?? []).filter((l) => /^mtllib\s/.test(l))) {
    const rest = line.slice(6).trim();
    for (const mtl of rest.startsWith('"') ? [rest.replace(/^"|"$/g, '')] : rest.split(/\s+/)) {
      for (const l of lines(side.get(mtl) ?? [])) {
        if (/^newmtl\s/.test(l)) entries.push({ kind: 'material', path: l.slice(7).trim() });
        const map = MTL_MAP.exec(l);
        if (map) entries.push({ kind: 'image', path: map[2].trim().split(/\s+/).at(-1) });
      }
    }
  }
  return entries.filter((e, i) => entries.findIndex((x) => x.kind === e.kind && x.path === e.path) === i);
}

function probed(json, kind, path) {
  const indexed = (list, word) => { const m = new RegExp(`^${word} (\\d+)$`).exec(path); return m ? (list ?? [])[Number(m[1])] !== undefined : false; };
  if (kind === 'object') return (json.nodes ?? []).some((n) => n.name === path || (n.mesh !== undefined && json.meshes?.[n.mesh]?.name === path)) || indexed(json.nodes, 'node');
  if (kind === 'material') return (json.materials ?? []).some((m) => m.name === path) || indexed(json.materials, 'material');
  if (kind === 'attribute') {
    const cut = path.lastIndexOf('/');
    const name = path.slice(cut + 1);
    const key = GLTF_ATTRIBUTES[name] ?? `_${name.replace(/^\.+/, '').toUpperCase()}`;
    return (json.nodes ?? []).some((n) => n.name === path.slice(0, cut) && (json.meshes?.[n.mesh]?.primitives ?? []).some((p) => p.attributes?.[key] !== undefined));
  }
  if (kind === 'clip') return (json.animations ?? []).some((a) => a.name === path) || indexed(json.animations, 'animation');
  return (json.images ?? []).some((m) => [m.name, m.uri].some((n) => n !== undefined && (n === path || stem(n) === stem(path)))) || indexed(json.images, 'image');
}

export function contentsHold(params, inputs, outputs) {
  if (params.to !== 'glb' || params.from === 'mtlx') return [];
  let receipt;
  try { receipt = JSON.parse(Buffer.from(outputs.receipt ?? []).toString('utf8')); } catch { return ['the receipt isn\'t JSON, so it lists no contents'] }
  const rows = receipt?.contents;
  if (!Array.isArray(rows)) return ['the receipt holds no contents: a convert-in receipt lists one row {path, kind, state, why} for each object, material, clip and image its tool read in the source'];
  const found = [];
  const seen = new Map();
  rows.forEach((r, i) => {
    if (typeof r?.path !== 'string' || !CONTENT_KINDS.includes(r.kind) || !STATES.includes(r.state) || typeof r.why !== 'string') {
      found.push(`the receipt's contents row ${i} isn't {path, kind: object | material | clip | image | attribute, state: kept | dropped | refused, why}`);
      return;
    }
    const at = `${r.kind} ${r.path}`;
    seen.set(at, (seen.get(at) ?? 0) + 1);
    if (seen.get(at) === 2) found.push(`the ${r.kind} ${r.path} has two rows in the receipt's contents, where each entry has one`);
  });
  let glb;
  try { glb = readGlb(outputs.mesh ?? []); } catch { glb = undefined; }
  if (glb) for (const r of rows.filter((x) => x?.state === 'kept' && CONTENT_KINDS.includes(x.kind))) {
    if (!probed(glb.json, r.kind, r.path)) found.push(`the ${r.kind} ${r.path} is kept in the receipt's contents, and the probe finds no ${r.kind} by that name in the mesh output`);
  }
  let entries = [];
  try { entries = sourceEntries(params, inputs); } catch { entries = []; }
  for (const e of entries) if (!seen.has(`${e.kind} ${e.path}`)) found.push(`the source's ${e.kind} ${e.path} has no row in the receipt's contents`);
  return found;
}
