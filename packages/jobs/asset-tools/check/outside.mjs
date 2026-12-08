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

export function convertHolds(params, outputs) {
  if (params.to === 'fbx') {
    const fbx = Buffer.from(outputs.fbx ?? []);
    return fbx.subarray(0, FBX_MAGIC.length).equals(FBX_MAGIC) ? [] : ['the fbx output isn\'t a binary FBX file'];
  }
  let glb;
  try { glb = readGlb(outputs.mesh ?? []); } catch (e) { return [`the mesh output can't be read: ${e.message}`]; }
  return bufferMissing(glb.json, glb.bin);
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
