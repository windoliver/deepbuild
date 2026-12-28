import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

export type Json = { [key: string]: any };
export type Vec3 = [number, number, number];

const pad4 = (b: Buffer, fill: number): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);

export function writeGlb(json: Json, bin: Buffer): Buffer {
  const jsonChunk = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binChunk = pad4(bin, 0);
  const head = (length: number, type: number) => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  return Buffer.concat([header, head(jsonChunk.length, 0x4e4f534a), jsonChunk, head(binChunk.length, 0x004e4942), binChunk]);
}

export interface Grid { positions: number[]; uvs: number[]; indices: number[] }
export function wavyGrid(columns: number, rows: number, origin: Vec3, size: Vec3): Grid {
  const positions: number[] = [];
  const uvs: number[] = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= columns; c++) {
    const u = c / columns;
    const v = r / rows;
    positions.push(origin[0] + u * size[0], origin[1] + size[1] * (0.5 + 0.5 * Math.sin(1.7 * c + 0.9 * r + 0.3)), origin[2] + v * size[2]);
    uvs.push(u, v);
  }
  const indices: number[] = [];
  const at = (c: number, r: number) => r * (columns + 1) + c;
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) indices.push(at(c, r), at(c, r + 1), at(c + 1, r + 1), at(c, r), at(c + 1, r + 1), at(c + 1, r));
  return { positions, uvs, indices };
}

export const cornersOf = (positions: ArrayLike<number>, indices: ArrayLike<number>): number[] =>
  Array.from(indices).flatMap((i) => [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!]);

export interface DracoFixture { glb: Buffer; original: Grid; step: number }
export async function dracoGlb(draco3d: any, grid: Grid, bits: number): Promise<DracoFixture> {
  const enc = await draco3d.createEncoderModule({});
  const builder = new enc.MeshBuilder();
  const mesh = new enc.Mesh();
  const points = grid.positions.length / 3;
  builder.AddFacesToMesh(mesh, grid.indices.length / 3, new Uint32Array(grid.indices));
  const positionId = builder.AddFloatAttributeToMesh(mesh, enc.POSITION, points, 3, new Float32Array(grid.positions));
  const encoder = new enc.Encoder();
  encoder.SetAttributeQuantization(enc.POSITION, bits);
  encoder.SetEncodingMethod(enc.MESH_SEQUENTIAL_ENCODING);
  const out = new enc.DracoInt8Array();
  const length = encoder.EncodeMeshToDracoBuffer(mesh, out);
  const compressed = Buffer.alloc(length);
  for (let i = 0; i < length; i++) compressed[i] = out.GetValue(i) & 0xff;
  enc.destroy(out);
  enc.destroy(encoder);
  enc.destroy(mesh);
  enc.destroy(builder);
  const decoded = await decodeDraco(draco3d, compressed, positionId);
  const min = [0, 1, 2].map((k) => Math.min(...decoded.positions.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...decoded.positions.filter((_, i) => i % 3 === k)));
  const json = {
    asset: { version: '2.0', generator: 'acceptance 1984 redraft a' },
    extensionsUsed: ['KHR_draco_mesh_compression'],
    extensionsRequired: ['KHR_draco_mesh_compression'],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'terrace', mesh: 0 }],
    meshes: [{ name: 'terrace', primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4, extensions: { KHR_draco_mesh_compression: { bufferView: 0, attributes: { POSITION: positionId } } } }] }],
    accessors: [
      { componentType: 5126, count: decoded.positions.length / 3, type: 'VEC3', min, max },
      { componentType: 5125, count: decoded.indices.length, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: compressed.length }],
    buffers: [{ byteLength: pad4(compressed, 0).length }],
  };
  const extent = Math.max(...[0, 1, 2].map((k) => Math.max(...grid.positions.filter((_, i) => i % 3 === k)) - Math.min(...grid.positions.filter((_, i) => i % 3 === k))));
  return { glb: writeGlb(json, compressed), original: grid, step: extent / (2 ** bits - 1) };
}

export interface Decoded { positions: Float32Array; indices: Uint32Array }
export async function decodeDraco(draco3d: any, compressed: Uint8Array, attributeId: number): Promise<Decoded> {
  const dec = await draco3d.createDecoderModule({});
  const decoder = new dec.Decoder();
  const mesh = new dec.Mesh();
  const status = decoder.DecodeArrayToMesh(new Int8Array(compressed.buffer, compressed.byteOffset, compressed.byteLength), compressed.byteLength, mesh);
  if (!status.ok()) throw Error(`draco3d can't decode the source: ${status.error_msg()}`);
  const attribute = decoder.GetAttributeByUniqueId(mesh, attributeId);
  const values = mesh.num_points() * 3;
  const pointer = dec._malloc(values * 4);
  decoder.GetAttributeDataArrayForAllPoints(mesh, attribute, dec.DT_FLOAT32, values * 4, pointer);
  const positions = new Float32Array(dec.HEAPF32.buffer, pointer, values).slice();
  dec._free(pointer);
  const corners = mesh.num_faces() * 3;
  const indexPointer = dec._malloc(corners * 4);
  decoder.GetTrianglesUInt32Array(mesh, corners * 4, indexPointer);
  const indices = new Uint32Array(dec.HEAPU32.buffer, indexPointer, corners).slice();
  dec._free(indexPointer);
  dec.destroy(mesh);
  dec.destroy(decoder);
  return { positions, indices };
}

export function dracoPayload(glb: Buffer): { compressed: Buffer; attributeId: number } {
  const jsonLength = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8')) as Json;
  const bin = glb.subarray(20 + jsonLength + 8);
  const ext = json.meshes[0].primitives[0].extensions.KHR_draco_mesh_compression;
  const view = json.bufferViews[ext.bufferView];
  return { compressed: Buffer.from(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)), attributeId: ext.attributes.POSITION };
}

function png(width: number, height: number, rgba: (x: number, y: number) => [number, number, number, number]): Buffer {
  const rows: number[] = [];
  for (let y = 0; y < height; y++) { rows.push(0); for (let x = 0; x < width; x++) rows.push(...rgba(x, y)); }
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export async function uastcKtx2(repo: string): Promise<Buffer> {
  const dir = join(repo, 'packages', 'jobs', 'engine', 'ktx');
  const said: string[] = [];
  const m = await createRequire(import.meta.url)(join(dir, 'ktx.cjs'))({ wasmBinary: readFileSync(join(dir, 'ktx.wasm')), print: (t: string) => said.push(t), printErr: (t: string) => said.push(t) });
  m.FS.writeFile('/in.png', png(8, 8, (x, y) => [x * 32, y * 32, ((x + y) % 2) * 255, 255]));
  let code: number;
  try { code = m.callMain(['create', '--format', 'R8G8B8A8_SRGB', '--assign-tf', 'srgb', '--assign-primaries', 'bt709', '--encode', 'uastc', '/in.png', '/out.ktx2']); } catch (e: any) { code = typeof e?.status === 'number' ? e.status : 1; }
  if (code !== 0) throw Error(`ktx create made no KTX2 image: ${said.join('\n')}`);
  return Buffer.from(m.FS.readFile('/out.ktx2'));
}

export interface MeshoptFixture { glb: Buffer; original: Grid; step: number; ktx2: Buffer }
export async function meshoptKtx2Glb(meshopt: any, grid: Grid, ktx2: Buffer): Promise<MeshoptFixture> {
  const { MeshoptEncoder } = meshopt;
  await MeshoptEncoder.ready;
  const n = grid.positions.length / 3;
  const min = [0, 1, 2].map((k) => Math.min(...grid.positions.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...grid.positions.filter((_, i) => i % 3 === k)));
  const step = Math.max(...[0, 1, 2].map((k) => max[k]! - min[k]!)) / 65535;
  const quantized = new Uint16Array(n * 4);
  for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) quantized[v * 4 + k] = Math.round((grid.positions[v * 3 + k]! - min[k]!) / step);
  const uv = new Float32Array(n * 2);
  grid.uvs.forEach((value, i) => (uv[i] = value));
  const indices = new Uint32Array(grid.indices);
  const plain = [Buffer.from(quantized.buffer), Buffer.from(uv.buffer), Buffer.from(indices.buffer)];
  const packed = [
    Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(quantized.buffer), n, 8, 'ATTRIBUTES')),
    Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(uv.buffer), n, 8, 'ATTRIBUTES')),
    Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(indices.buffer), indices.length, 4, 'TRIANGLES')),
  ];
  const parts: Buffer[] = [];
  let at = 0;
  const place = (b: Buffer) => { const offset = at; const padded = pad4(b, 0); parts.push(padded); at += padded.length; return offset; };
  const packedAt = packed.map(place);
  const imageAt = place(ktx2);
  const plainAt = [0, plain[0]!.length, plain[0]!.length + plain[1]!.length];
  const modes = ['ATTRIBUTES', 'ATTRIBUTES', 'TRIANGLES'];
  const strides = [8, 8, 4];
  const counts = [n, n, indices.length];
  const qmin = [0, 1, 2].map((k) => Math.min(...Array.from({ length: n }, (_, v) => quantized[v * 4 + k]!)));
  const qmax = [0, 1, 2].map((k) => Math.max(...Array.from({ length: n }, (_, v) => quantized[v * 4 + k]!)));
  const json = {
    asset: { version: '2.0', generator: 'acceptance 1984 redraft a' },
    extensionsUsed: ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_texture_basisu'],
    extensionsRequired: ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_texture_basisu'],
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'dune', mesh: 0, translation: min, scale: [step, step, step] }],
    meshes: [{ name: 'dune', primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0, mode: 4 }] }],
    materials: [{ name: 'sand', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.9 } }],
    textures: [{ sampler: 0, extensions: { KHR_texture_basisu: { source: 0 } } }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ name: 'sand', bufferView: 3, mimeType: 'image/ktx2' }],
    accessors: [
      { bufferView: 0, componentType: 5123, count: n, type: 'VEC3', min: qmin, max: qmax },
      { bufferView: 1, componentType: 5126, count: n, type: 'VEC2' },
      { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: [
      ...[0, 1, 2].map((i) => ({
        buffer: 1, byteOffset: plainAt[i], byteLength: plain[i]!.length, ...(i < 2 ? { byteStride: 8, target: 34962 } : { target: 34963 }),
        extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: packedAt[i], byteLength: packed[i]!.length, byteStride: strides[i], count: counts[i], mode: modes[i] } },
      })),
      { buffer: 0, byteOffset: imageAt, byteLength: ktx2.length },
    ],
    buffers: [{ byteLength: at }, { byteLength: plain.reduce((s, b) => s + b.length, 0), extensions: { EXT_meshopt_compression: { fallback: true } } }],
  };
  return { glb: writeGlb(json, Buffer.concat(parts)), original: grid, step, ktx2 };
}

type Prop = ['I', number] | ['D', number] | ['L', bigint] | ['S', string] | ['d', number[]] | ['i', number[]];
interface FbxNode { name: string; props: Prop[]; children: FbxNode[] }
const n = (name: string, props: Prop[], children: FbxNode[] = []): FbxNode => ({ name, props, children });

function encodeProp(p: Prop): Buffer {
  const code = Buffer.from(p[0], 'ascii');
  switch (p[0]) {
    case 'I': { const b = Buffer.alloc(4); b.writeInt32LE(p[1]); return Buffer.concat([code, b]); }
    case 'D': { const b = Buffer.alloc(8); b.writeDoubleLE(p[1]); return Buffer.concat([code, b]); }
    case 'L': { const b = Buffer.alloc(8); b.writeBigInt64LE(p[1]); return Buffer.concat([code, b]); }
    case 'S': { const s = Buffer.from(p[1], 'binary'); const b = Buffer.alloc(4); b.writeUInt32LE(s.length); return Buffer.concat([code, b, s]); }
    case 'd': case 'i': {
      const size = p[0] === 'd' ? 8 : 4;
      const data = Buffer.alloc(p[1].length * size);
      p[1].forEach((v, i) => (p[0] === 'd' ? data.writeDoubleLE(v, i * 8) : data.writeInt32LE(v, i * 4)));
      const head = Buffer.alloc(12); head.writeUInt32LE(p[1].length, 0); head.writeUInt32LE(0, 4); head.writeUInt32LE(data.length, 8);
      return Buffer.concat([code, head, data]);
    }
  }
}

function encodeNode(node: FbxNode, start: number): Buffer {
  const props = Buffer.concat(node.props.map(encodeProp));
  const name = Buffer.from(node.name, 'ascii');
  let at = start + 13 + name.length + props.length;
  const nested: Buffer[] = [];
  for (const child of node.children) { const b = encodeNode(child, at); nested.push(b); at += b.length; }
  if (node.children.length || !node.props.length) { nested.push(Buffer.alloc(13)); at += 13; }
  const head = Buffer.alloc(13);
  head.writeUInt32LE(at, 0); head.writeUInt32LE(node.props.length, 4); head.writeUInt32LE(props.length, 8); head[12] = name.length;
  return Buffer.concat([head, name, props, ...nested]);
}

const p70 = (name: string, type: string, label: string, value: Prop): FbxNode => n('P', [['S', name], ['S', type], ['S', label], ['S', ''], value]);

export function boxFbxCentimetresZUp(min: Vec3, max: Vec3): Buffer {
  const corners: number[] = [];
  for (let i = 0; i < 8; i++) corners.push(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]);
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const polygonVertexIndex = quads.flatMap((q) => [q[0]!, q[1]!, q[2]!, -q[3]! - 1]);
  const geometry = 1984000001n;
  const model = 1984000002n;
  const top = [
    n('FBXHeaderExtension', [], [n('FBXHeaderVersion', [['I', 1003]]), n('FBXVersion', [['I', 7400]]), n('Creator', [['S', 'acceptance 1984 redraft a']])]),
    n('GlobalSettings', [], [n('Version', [['I', 1000]]), n('Properties70', [], [
      p70('UpAxis', 'int', 'Integer', ['I', 2]), p70('UpAxisSign', 'int', 'Integer', ['I', 1]),
      p70('FrontAxis', 'int', 'Integer', ['I', 1]), p70('FrontAxisSign', 'int', 'Integer', ['I', -1]),
      p70('CoordAxis', 'int', 'Integer', ['I', 0]), p70('CoordAxisSign', 'int', 'Integer', ['I', 1]),
      p70('OriginalUpAxis', 'int', 'Integer', ['I', 2]), p70('OriginalUpAxisSign', 'int', 'Integer', ['I', 1]),
      p70('UnitScaleFactor', 'double', 'Number', ['D', 1]), p70('OriginalUnitScaleFactor', 'double', 'Number', ['D', 1]),
    ])]),
    n('Definitions', [], [
      n('Version', [['I', 100]]), n('Count', [['I', 3]]),
      n('ObjectType', [['S', 'GlobalSettings']], [n('Count', [['I', 1]])]),
      n('ObjectType', [['S', 'Model']], [n('Count', [['I', 1]])]),
      n('ObjectType', [['S', 'Geometry']], [n('Count', [['I', 1]])]),
    ]),
    n('Objects', [], [
      n('Geometry', [['L', geometry], ['S', 'crate\x00\x01Geometry'], ['S', 'Mesh']], [n('GeometryVersion', [['I', 124]]), n('Vertices', [['d', corners]]), n('PolygonVertexIndex', [['i', polygonVertexIndex]])]),
      n('Model', [['L', model], ['S', 'crate\x00\x01Model'], ['S', 'Mesh']], [n('Version', [['I', 232]]), n('Properties70', [])]),
    ]),
    n('Connections', [], [n('C', [['S', 'OO'], ['L', geometry], ['L', model]]), n('C', [['S', 'OO'], ['L', model], ['L', 0n]])]),
  ];
  const header = Buffer.concat([Buffer.from('Kaydara FBX Binary  \x00\x1a\x00', 'binary'), Buffer.from([0xe8, 0x1c, 0, 0])]);
  const blocks: Buffer[] = [header];
  let at = header.length;
  for (const node of top) { const b = encodeNode(node, at); blocks.push(b); at += b.length; }
  blocks.push(Buffer.alloc(13)); at += 13;
  const footId = Buffer.from([0xfa, 0xbc, 0xab, 0x09, 0xd0, 0xc8, 0xd4, 0x66, 0xb1, 0x76, 0xfb, 0x83, 0x1c, 0xf7, 0x26, 0x7e, 0, 0, 0, 0]);
  at += footId.length;
  const padding = ((at + 15) & ~15) - at || 16;
  const version = Buffer.alloc(4); version.writeUInt32LE(7400);
  const magic = Buffer.from([0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e, 0xec, 0xe9, 0x0c, 0xe3, 0x75, 0x8f, 0x29, 0x0b]);
  return Buffer.concat([...blocks, footId, Buffer.alloc(padding), version, Buffer.alloc(120), magic]);
}
