import { deflateSync } from 'node:zlib';

export type Json = { [key: string]: any };
export type V3 = [number, number, number];
export interface Box { min: V3; max: V3 }

export const DRACO = 'KHR_draco_mesh_compression';
export const EXT_MESHOPT = 'EXT_meshopt_compression';
export const KHR_MESHOPT = 'KHR_meshopt_compression';
export const BASISU = 'KHR_texture_basisu';

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

export class GlbBuilder {
  private held: Buffer[] = [];
  private length = 0;
  views: Json[] = [];
  accessors: Json[] = [];

  view(bytes: Buffer, target?: number): number {
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: bytes.length, ...(target ? { target } : {}) });
    const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
    bytes.copy(padded);
    this.held.push(padded);
    this.length += padded.length;
    return this.views.length - 1;
  }

  positions(rows: V3[]): number {
    const b = Buffer.alloc(rows.length * 12);
    rows.flat().forEach((v, i) => b.writeFloatLE(v, 4 * i));
    const box = boxOf(rows.map((r) => r.map(Math.fround) as V3));
    this.accessors.push({ bufferView: this.view(b, 34962), componentType: 5126, count: rows.length, type: 'VEC3', min: box.min, max: box.max });
    return this.accessors.length - 1;
  }

  uvs(rows: [number, number][]): number {
    const b = Buffer.alloc(rows.length * 8);
    rows.flat().forEach((v, i) => b.writeFloatLE(v, 4 * i));
    this.accessors.push({ bufferView: this.view(b, 34962), componentType: 5126, count: rows.length, type: 'VEC2' });
    return this.accessors.length - 1;
  }

  indices(list: number[]): number {
    const b = Buffer.alloc(list.length * 4);
    list.forEach((v, i) => b.writeUInt32LE(v, 4 * i));
    this.accessors.push({ bufferView: this.view(b, 34963), componentType: 5125, count: list.length, type: 'SCALAR' });
    return this.accessors.length - 1;
  }

  bin(): Buffer { return Buffer.concat(this.held); }

  glb(doc: Json): Buffer {
    const bin = this.bin();
    return glbOf({ asset: { version: '2.0', generator: 'acceptance-1984' }, scene: 0, ...doc, ...(bin.length ? { buffers: [{ byteLength: bin.length }], bufferViews: this.views } : {}), ...(this.accessors.length ? { accessors: this.accessors } : {}) }, bin);
  }
}

export function glbOf(json: Json, bin: Buffer): Buffer {
  const text = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonChunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const binChunk = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4, 0)]);
  const chunk = (kind: number, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(body.length, 0);
    head.writeUInt32LE(kind, 4);
    return Buffer.concat([head, body]);
  };
  const chunks = [chunk(JSON_CHUNK, jsonChunk), ...(bin.length ? [chunk(BIN_CHUNK, binChunk)] : [])];
  const head = Buffer.alloc(12);
  head.writeUInt32LE(GLB_MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + chunks.reduce((n, c) => n + c.length, 0), 8);
  return Buffer.concat([head, ...chunks]);
}

export function readGlb(bytes: Buffer): { json: Json; bin: Buffer } {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== GLB_MAGIC) throw Error('the file isn\'t binary glTF');
  let json: Json | undefined;
  let bin: Buffer = Buffer.alloc(0);
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = bytes.readUInt32LE(at);
    const type = bytes.readUInt32LE(at + 4);
    const body = bytes.subarray(at + 8, at + 8 + size);
    if (type === JSON_CHUNK && !json) json = JSON.parse(body.toString('utf8')) as Json;
    else if (type === BIN_CHUNK && !bin.length) bin = body;
    at += 8 + size;
  }
  if (!json) throw Error('the file holds no JSON chunk');
  return { json, bin };
}

export function boxOf(points: V3[]): Box {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of points) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, p[k]!); max[k] = Math.max(max[k]!, p[k]!); }
  return { min, max };
}

type M4 = number[];
const IDENTITY: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a: M4, b: M4): M4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
function localOf(node: Json): M4 {
  if (Array.isArray(node.matrix)) return node.matrix as M4;
  const [x, y, z, w] = (node.rotation ?? [0, 0, 0, 1]) as number[];
  const [sx, sy, sz] = (node.scale ?? [1, 1, 1]) as number[];
  const [tx, ty, tz] = (node.translation ?? [0, 0, 0]) as number[];
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0,
    2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0,
    tx!, ty!, tz!, 1,
  ];
}

export function positionsOf(json: Json, bin: Buffer, accessor: number): V3[] {
  const a = json.accessors[accessor];
  if (a.componentType !== 5126 || a.type !== 'VEC3' || a.bufferView === undefined) throw Error(`accessor ${accessor} isn't plain float VEC3 positions`);
  const view = json.bufferViews[a.bufferView];
  const stride = view.byteStride ?? 12;
  const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return Array.from({ length: a.count as number }, (_, i) => [0, 1, 2].map((k) => bin.readFloatLE(base + i * stride + 4 * k)) as V3);
}

export function worldBox(glb: Buffer): Box {
  const { json, bin } = readGlb(glb);
  const points: V3[] = [];
  const visit = (n: number, parent: M4) => {
    const node = json.nodes[n];
    const m = multiply(parent, localOf(node));
    if (node.mesh !== undefined) {
      for (const p of json.meshes[node.mesh].primitives) {
        for (const [x, y, z] of positionsOf(json, bin, p.attributes.POSITION)) points.push([0, 1, 2].map((r) => m[r]! * x + m[4 + r]! * y + m[8 + r]! * z + m[12 + r]!) as V3);
      }
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  for (const n of json.scenes[json.scene ?? 0].nodes) visit(n, IDENTITY);
  return boxOf(points);
}

export function imageBytes(glb: Buffer): Buffer[] {
  const { json, bin } = readGlb(glb);
  return (json.images ?? []).map((image: Json) => {
    if (image.bufferView !== undefined) {
      const v = json.bufferViews[image.bufferView];
      return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    }
    const uri = String(image.uri ?? '');
    return uri.startsWith('data:') ? Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64') : Buffer.alloc(0);
  });
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}
export function checkerPng(side: number): Buffer {
  const raw = Buffer.alloc(side * (side * 3 + 1));
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) raw.set((x + y) % 2 ? [150, 100, 60] : [90, 60, 30], y * (side * 3 + 1) + 1 + x * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(side, 0);
  ihdr.writeUInt32BE(side, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

export interface Mesh { positions: V3[]; uvs?: [number, number][]; indices: number[] }

export function boxMesh(min: V3, max: V3): Mesh {
  const positions: V3[] = [];
  const uvs: [number, number][] = [];
  const indices: number[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const side of [0, 1]) {
      const [u, v] = [0, 1, 2].filter((k) => k !== axis) as [number, number];
      const base = positions.length;
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]] as [number, number][]) {
        const p: V3 = [0, 0, 0];
        p[axis] = side ? max[axis]! : min[axis]!;
        p[u] = a ? max[u]! : min[u]!;
        p[v] = b ? max[v]! : min[v]!;
        positions.push(p);
        uvs.push([a, b]);
      }
      indices.push(...(side ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2]));
    }
  }
  return { positions, uvs, indices };
}

export function meshGlb(mesh: Mesh, extra: Json = {}): Buffer {
  const g = new GlbBuilder();
  const POSITION = g.positions(mesh.positions);
  const indices = g.indices(mesh.indices);
  return g.glb({ meshes: [{ name: 'part', primitives: [{ attributes: { POSITION }, indices }] }], nodes: [{ mesh: 0, name: 'part' }], scenes: [{ nodes: [0] }], ...extra });
}

export const CHEST_MIN: V3 = [-0.4, 0, -0.25];
export const CHEST_MAX: V3 = [0.4, 0.55, 0.25];

export function objChest(): { obj: Buffer; mtl: Buffer; png: Buffer } {
  const m = boxMesh(CHEST_MIN, CHEST_MAX);
  const lines = ['mtllib chest.mtl', 'o chest'];
  for (const p of m.positions) lines.push(`v ${p.map((c) => c.toFixed(6)).join(' ')}`);
  for (const t of m.uvs!) lines.push(`vt ${t.join(' ')}`);
  lines.push('usemtl wood');
  for (let i = 0; i < m.indices.length; i += 3) lines.push(`f ${m.indices.slice(i, i + 3).map((v) => `${v + 1}/${v + 1}`).join(' ')}`);
  const mtl = ['newmtl wood', 'Kd 1 1 1', 'map_Kd textures/wood.png', ''].join('\n');
  return { obj: Buffer.from(`${lines.join('\n')}\n`), mtl: Buffer.from(mtl), png: checkerPng(8) };
}

export const STL_MIN_MM: V3 = [-120, -80, 0];
export const STL_MAX_MM: V3 = [120, 80, 45];

export function stlBracket(): Buffer {
  const m = boxMesh(STL_MIN_MM, STL_MAX_MM);
  const count = m.indices.length / 3;
  const b = Buffer.alloc(84 + 50 * count);
  b.write('acceptance 1984 bracket, millimetres, +Z up', 0, 'latin1');
  b.writeUInt32LE(count, 80);
  for (let t = 0; t < count; t++) {
    const at = 84 + 50 * t;
    m.indices.slice(3 * t, 3 * t + 3).forEach((v, k) => m.positions[v]!.forEach((c, j) => b.writeFloatLE(c, at + 12 + 12 * k + 4 * j)));
  }
  return b;
}

export const PLY_POINTS: V3[] = [[0.12, -0.03, 0.4], [-0.31, 0.27, 0.05], [0.08, 0.66, -0.22], [0.45, 0.11, -0.37], [-0.18, 0.02, -0.41]];
export const PLY_FACES = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [1, 4, 2], [2, 4, 3]];

export function plyScan(): Buffer {
  return Buffer.from([
    'ply', 'format ascii 1.0', 'comment acceptance 1984 scan', `element vertex ${PLY_POINTS.length}`, 'property float x', 'property float y', 'property float z',
    `element face ${PLY_FACES.length}`, 'property list uchar int vertex_indices', 'end_header',
    ...PLY_POINTS.map((p) => p.join(' ')), ...PLY_FACES.map((f) => `3 ${f.join(' ')}`), '',
  ].join('\n'));
}

export function gltfChest(): { gltf: Buffer; bin: Buffer; png: Buffer } {
  const m = boxMesh(CHEST_MIN, CHEST_MAX);
  const g = new GlbBuilder();
  const POSITION = g.positions(m.positions);
  const TEXCOORD_0 = g.uvs(m.uvs!);
  const indices = g.indices(m.indices);
  const bin = g.bin();
  const json = {
    asset: { version: '2.0', generator: 'acceptance-1984' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'chest' }],
    meshes: [{ name: 'chest', primitives: [{ attributes: { POSITION, TEXCOORD_0 }, indices, material: 0 }] }],
    materials: [{ name: 'wood', pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }], images: [{ uri: 'textures/wood.png' }],
    buffers: [{ uri: 'chest.bin', byteLength: bin.length }], bufferViews: g.views, accessors: g.accessors,
  };
  return { gltf: Buffer.from(JSON.stringify(json, null, 2)), bin, png: checkerPng(8) };
}

export function requiring(required: string[], used: string[] = required): Buffer {
  const m = boxMesh([-0.5, 0, -0.5], [0.5, 1, 0.5]);
  return meshGlb(m, { extensionsUsed: [...new Set([...used, ...required])], ...(required.length ? { extensionsRequired: required } : {}) });
}

export function dracoGlb(required: boolean): Buffer {
  const g = new GlbBuilder();
  const payload = g.view(Buffer.alloc(64, 0x5a));
  g.accessors.push({ componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] });
  g.accessors.push({ componentType: 5125, count: 6, type: 'SCALAR' });
  const primitive = { attributes: { POSITION: 0 }, indices: 1, extensions: { [DRACO]: { bufferView: payload, attributes: { POSITION: 0 } } } };
  return g.glb({ extensionsUsed: [DRACO], ...(required ? { extensionsRequired: [DRACO] } : {}), meshes: [{ name: 'part', primitives: [primitive] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] });
}

export function meshoptKtx2Glb(): Buffer {
  const g = new GlbBuilder();
  const compressed = g.view(Buffer.alloc(48, 0x3c));
  const ktx2 = g.view(Buffer.concat([Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(68)]));
  const json: Json = {
    extensionsUsed: [EXT_MESHOPT, 'KHR_mesh_quantization', BASISU], extensionsRequired: [EXT_MESHOPT, 'KHR_mesh_quantization', BASISU],
    meshes: [{ name: 'part', primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ extensions: { [BASISU]: { source: 0 } } }],
    images: [{ bufferView: ktx2, mimeType: 'image/ktx2' }],
  };
  g.accessors.push({ bufferView: 2, componentType: 5123, normalized: false, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1000, 1000, 0] });
  g.views.push({ buffer: 1, byteLength: 32, byteStride: 8, extensions: { [EXT_MESHOPT]: { buffer: 0, byteOffset: g.views[compressed]!.byteOffset, byteLength: 48, byteStride: 8, count: 4, mode: 'ATTRIBUTES' } } });
  const bin = g.bin();
  return glbOf({ asset: { version: '2.0' }, scene: 0, ...json, buffers: [{ byteLength: bin.length }, { byteLength: 32, extensions: { [EXT_MESHOPT]: { fallback: true } } }], bufferViews: g.views, accessors: g.accessors }, bin);
}

export function fbxTruncated(): Buffer {
  const head = Buffer.alloc(27);
  head.write('Kaydara FBX Binary  \0', 0, 'latin1');
  head[21] = 0x1a;
  head[22] = 0x00;
  head.writeUInt32LE(7400, 23);
  return Buffer.concat([head, Buffer.from([0x40, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])]);
}
