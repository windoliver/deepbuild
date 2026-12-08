import { createHash } from 'node:crypto';
import { decodePixels, formatOf } from './pixels.mjs';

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
  const { json } = readGlb(bytes);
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

export function importHolds(file, reportBytes, logBytes) {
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
  ...['sheen', 'anisotropy', 'diffuse_transmission', 'transmission', 'ior', 'volume', 'dispersion', 'iridescence', 'specular', 'diffuse_roughness'].map((l) => `KHR_materials_${l}`),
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
  for (const e of (glb.json.extensionsRequired ?? []).filter((x) => !READ_BY_PROBE.has(x))) found.push(`extension_required: the mesh output requires ${e}, which the probe doesn't read; a convert writes a .glb whose every required extension the probe reads`);
  const held = outputImages(glb.json, glb.bin);
  for (const image of sourceImages(params, inputs, found)) {
    if (!image.bytes) continue;
    if (DECODED.has(formatOf(image.bytes, image.name))) found.push(...decodedHeld(image, glb.json, held));
    else if (!held.some((b) => b?.equals(image.bytes))) found.push(`the source's image ${image.name} isn't in the mesh output: no image there holds its bytes`);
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
