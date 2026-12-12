const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const TURN = { '+x': [0, -Math.SQRT1_2, 0, Math.SQRT1_2], '-x': [0, Math.SQRT1_2, 0, Math.SQRT1_2], '-z': [0, 1, 0, 0] };
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function readGlb(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC) throw Error('the provider delivered no binary glTF (.glb) file');
  const jsonLength = b.readUInt32LE(12);
  if (b.readUInt32LE(16) !== JSON_CHUNK || 20 + jsonLength > b.length) throw Error('the delivered .glb file has no JSON chunk first');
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

export function turnedToFaceZ(bytes, forward) {
  if (forward === '+z') return Buffer.from(bytes);
  const { json, bin } = readGlb(bytes);
  const nodes = json.nodes ?? [];
  const scene = json.scene ?? 0;
  const roots = json.scenes?.[scene]?.nodes ?? nodes.map((_, i) => i).filter((i) => !nodes.some((n) => (n.children ?? []).includes(i)));
  json.nodes = [...nodes, { name: 'forward', rotation: TURN[forward], children: roots }];
  json.scenes = json.scenes?.length ? json.scenes.map((s, i) => (i === scene ? { ...s, nodes: [nodes.length] } : s)) : [{ nodes: [nodes.length] }];
  json.scene = scene;
  return writeGlb(json, bin);
}

function rotate([x, y, z], forward) {
  if (forward === '+x') return [-z, y, x];
  if (forward === '-x') return [z, y, -x];
  return [-x, y, -z];
}

export function verticesTurned(bytes, forward) {
  if (forward === '+z') return Buffer.from(bytes);
  const { json, bin } = readGlb(bytes);
  const out = Buffer.from(bin);
  const done = new Set();
  for (const prim of (json.meshes ?? []).flatMap((m) => m.primitives ?? [])) {
    for (const name of ['POSITION', 'NORMAL']) {
      const index = prim.attributes?.[name];
      const a = json.accessors?.[index];
      if (!a || done.has(index) || a.componentType !== 5126 || a.type !== 'VEC3' || a.bufferView === undefined) continue;
      done.add(index);
      const view = json.bufferViews[a.bufferView];
      const step = view.byteStride || SIZE[a.componentType] * WIDTH[a.type];
      const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < a.count; i++) {
        const at = start + i * step;
        const v = rotate([out.readFloatLE(at), out.readFloatLE(at + 4), out.readFloatLE(at + 8)], forward);
        v.forEach((c, k) => {
          out.writeFloatLE(c, at + 4 * k);
          const held = out.readFloatLE(at + 4 * k);
          lo[k] = Math.min(lo[k], held);
          hi[k] = Math.max(hi[k], held);
        });
      }
      if (a.min && a.max) Object.assign(a, { min: lo, max: hi });
    }
  }
  return writeGlb(json, out);
}

export function baseColourImage(json) {
  for (const prim of (json.meshes ?? []).flatMap((m) => m.primitives ?? [])) {
    const info = json.materials?.[prim.material]?.pbrMetallicRoughness?.baseColorTexture;
    const image = info !== undefined ? json.textures?.[info.index]?.source : undefined;
    if (image !== undefined) return { image, texCoord: info.texCoord ?? 0 };
  }
  return undefined;
}

export function imageOf({ json, bin }, index) {
  const image = json.images?.[index];
  if (image?.bufferView === undefined) throw Error(`image ${index} of the .glb file isn't in its binary chunk`);
  const view = json.bufferViews[image.bufferView];
  return bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
}

export function withImage(bytes, index, png) {
  const { json, bin } = readGlb(bytes);
  const target = json.images?.[index]?.bufferView;
  if (target === undefined) throw Error(`image ${index} of the .glb file isn't in its binary chunk`);
  const parts = [];
  let at = 0;
  json.bufferViews = json.bufferViews.map((view, v) => {
    const piece = v === target ? Buffer.from(png) : bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const gap = (4 - (at % 4)) % 4;
    if (gap) parts.push(Buffer.alloc(gap));
    at += gap;
    parts.push(piece);
    const moved = { ...view, byteOffset: at, byteLength: piece.length };
    at += piece.length;
    return moved;
  });
  const joined = Buffer.concat(parts);
  json.buffers = [{ ...(json.buffers?.[0] ?? {}), byteLength: joined.length }, ...(json.buffers ?? []).slice(1)];
  json.images[index] = { ...json.images[index], mimeType: 'image/png' };
  return writeGlb(json, joined);
}
