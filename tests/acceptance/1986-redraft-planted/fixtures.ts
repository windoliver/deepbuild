import { crc32, deflateSync } from 'node:zlib';

export type Json = { [key: string]: any };

const pad4 = (b: Buffer, fill: number): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);

export interface Glb { json: Json; bin: Buffer }
export function readGlb(bytes: Buffer): Glb {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error('not a binary glTF file');
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Json;
  const binAt = 20 + jsonLength;
  const bin = binAt + 8 <= bytes.length ? Buffer.from(bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt))) : Buffer.alloc(0);
  return { json, bin };
}

export function writeGlb(json: Json, bin: Buffer): Buffer {
  const jsonChunk = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const binChunk = pad4(bin, 0);
  const head = (length: number, type: number) => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + (bin.length ? 8 + binChunk.length : 0), 8);
  return Buffer.concat([header, head(jsonChunk.length, 0x4e4f534a), jsonChunk, ...(bin.length ? [head(binChunk.length, 0x004e4942), binChunk] : [])]);
}

export function imageBytes(g: Glb, index: number): Buffer | undefined {
  const image = g.json.images?.[index];
  if (!image) return undefined;
  if (typeof image.bufferView === 'number') {
    const v = g.json.bufferViews[image.bufferView];
    return Buffer.from(g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength));
  }
  const uri = String(image.uri ?? '');
  return uri.startsWith('data:') ? Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64') : undefined;
}

export function baseColorImages(g: Glb): number[] {
  return ((g.json.materials ?? []) as Json[]).flatMap((m) => {
    const texture = m.pbrMetallicRoughness?.baseColorTexture?.index;
    const source = typeof texture === 'number' ? g.json.textures?.[texture]?.source : undefined;
    return typeof source === 'number' ? [source] : [];
  });
}

export function withImageReplaced(g: Glb, index: number, bytes: Buffer): Buffer {
  const at = pad4(g.bin, 0).length;
  const bin = Buffer.concat([pad4(g.bin, 0), bytes]);
  const json = structuredClone(g.json);
  json.bufferViews = [...(json.bufferViews ?? []), { buffer: 0, byteOffset: at, byteLength: bytes.length }];
  const { uri: _uri, ...image } = json.images[index];
  json.images[index] = { ...image, mimeType: 'image/png', bufferView: json.bufferViews.length - 1 };
  json.buffers = [{ ...(json.buffers?.[0] ?? {}), byteLength: bin.length }];
  delete json.buffers[0].uri;
  return writeGlb(json, bin);
}

export interface PngHeader { width: number; height: number; bitDepth: number }
export function pngHeader(bytes: Buffer): PngHeader | undefined {
  if (bytes.length < 33 || bytes.toString('latin1', 12, 16) !== 'IHDR') return undefined;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bitDepth: bytes[24]! };
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

export function rgbPng(width: number, height: number, samples: number[]): Buffer {
  const rows: number[] = [];
  for (let y = 0; y < height; y++) { rows.push(0); for (let i = 0; i < width * 3; i++) rows.push(samples[y * width * 3 + i]!); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.from(rows))), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export const fallbackPng = (): Buffer => rgbPng(2, 2, [255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 0]);
export function panelPng(): Buffer {
  const samples: number[] = [];
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) samples.push(x, y, (x * 7 + y * 13) & 0xff);
  return rgbPng(256, 256, samples);
}

export function panelGltf(fallbackUri: string, webpUri: string): Buffer {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
  const uvs = new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(uvs.buffer), Buffer.from(indices.buffer)]);
  const json = {
    asset: { version: '2.0' }, extensionsUsed: ['EXT_texture_webp'], scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'panel', mesh: 0 }],
    meshes: [{ name: 'panel', primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0, mode: 4 }] }],
    materials: [{ name: 'painted', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.7 } }],
    textures: [{ source: 0, extensions: { EXT_texture_webp: { source: 1 } } }],
    images: [{ uri: fallbackUri, mimeType: 'image/png' }, { uri: webpUri, mimeType: 'image/webp' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 48, target: 34962 },
      { buffer: 0, byteOffset: 48, byteLength: 32, target: 34962 },
      { buffer: 0, byteOffset: 80, byteLength: 12, target: 34963 },
    ],
    buffers: [{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${bin.toString('base64')}` }],
  };
  return Buffer.from(`${JSON.stringify(json, null, 2)}\n`, 'utf8');
}

export interface Tiff16 { width: number; height: number; samples: number[] }
export function tiff16(t: Tiff16): Buffer {
  const data = Buffer.alloc(t.samples.length * 2);
  t.samples.forEach((v, i) => data.writeUInt16LE(v, i * 2));
  const tags: [number, number, number, number][] = [
    [256, 3, 1, t.width], [257, 3, 1, t.height], [258, 3, 3, 0], [259, 3, 1, 1], [262, 3, 1, 2],
    [273, 4, 1, 0], [277, 3, 1, 3], [278, 3, 1, t.height], [279, 4, 1, data.length], [284, 3, 1, 1],
  ];
  const ifdAt = 8;
  const ifdLength = 2 + tags.length * 12 + 4;
  const bitsAt = ifdAt + ifdLength;
  const dataAt = bitsAt + 6;
  const out = Buffer.alloc(dataAt + data.length);
  out.write('II', 0, 'latin1'); out.writeUInt16LE(42, 2); out.writeUInt32LE(ifdAt, 4);
  out.writeUInt16LE(tags.length, ifdAt);
  tags.forEach(([tag, type, count, value], i) => {
    const at = ifdAt + 2 + i * 12;
    out.writeUInt16LE(tag, at); out.writeUInt16LE(type, at + 2); out.writeUInt32LE(count, at + 4);
    const v = tag === 258 ? bitsAt : tag === 273 ? dataAt : value;
    if (type === 3 && count === 1) out.writeUInt16LE(v, at + 8); else out.writeUInt32LE(v, at + 8);
  });
  for (let i = 0; i < 3; i++) out.writeUInt16LE(16, bitsAt + i * 2);
  data.copy(out, dataAt);
  return out;
}

export function readTiff16(bytes: Buffer): Tiff16 | undefined {
  if (bytes.length < 8 || bytes.toString('latin1', 0, 2) !== 'II' || bytes.readUInt16LE(2) !== 42) return undefined;
  const ifd = bytes.readUInt32LE(4);
  const tags = new Map<number, number[]>();
  for (let i = 0; i < bytes.readUInt16LE(ifd); i++) {
    const at = ifd + 2 + i * 12;
    const type = bytes.readUInt16LE(at + 2);
    const count = bytes.readUInt32LE(at + 4);
    const width = type === 3 ? 2 : 4;
    const from = count * width > 4 ? bytes.readUInt32LE(at + 8) : at + 8;
    tags.set(bytes.readUInt16LE(at), Array.from({ length: count }, (_, k) => (width === 2 ? bytes.readUInt16LE(from + k * 2) : bytes.readUInt32LE(from + k * 4))));
  }
  const [width, height, offset] = [tags.get(256)?.[0], tags.get(257)?.[0], tags.get(273)];
  if (!width || !height || offset?.length !== 1 || (tags.get(259)?.[0] ?? 1) !== 1 || tags.get(277)?.[0] !== 3 || !tags.get(258)?.every((b) => b === 16)) return undefined;
  const samples = Array.from({ length: width * height * 3 }, (_, i) => bytes.readUInt16LE(offset[0]! + i * 2));
  return { width, height, samples };
}

export function gradeTiff(): Tiff16 {
  const samples: number[] = [];
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) samples.push((x * 16384 + y * 4111 + 0x1234) & 0xffff, (y * 16000 + x * 777 + 0x00ff) & 0xffff, (x * 3000 + y * 9000 + 0x80c1) & 0xffff);
  return { width: 4, height: 4, samples };
}

export function texturedFbx(textureUri: string): Buffer {
  return Buffer.from([
    '; FBX 7.4.0 project file',
    'FBXHeaderExtension:  {', '\tFBXHeaderVersion: 1003', '\tFBXVersion: 7400', '}',
    'GlobalSettings:  {', '\tVersion: 1000', '\tProperties70:  {',
    '\t\tP: "UpAxis", "int", "Integer", "",1', '\t\tP: "UpAxisSign", "int", "Integer", "",1',
    '\t\tP: "FrontAxis", "int", "Integer", "",2', '\t\tP: "FrontAxisSign", "int", "Integer", "",1',
    '\t\tP: "CoordAxis", "int", "Integer", "",0', '\t\tP: "CoordAxisSign", "int", "Integer", "",1',
    '\t\tP: "UnitScaleFactor", "double", "Number", "",100', '\t}', '}',
    'Definitions:  {', '\tVersion: 100', '\tCount: 5',
    ...['Model', 'Geometry', 'Material', 'Texture', 'Video'].flatMap((t) => [`\tObjectType: "${t}" {`, '\t\tCount: 1', '\t}']), '}',
    'Objects:  {',
    '\tGeometry: 100, "Geometry::Panel", "Mesh" {',
    '\t\tVertices: *12 {', '\t\t\ta: 0,0,0,1,0,0,1,1,0,0,1,0', '\t\t}',
    '\t\tPolygonVertexIndex: *6 {', '\t\t\ta: 0,1,-3,0,2,-4', '\t\t}',
    '\t\tGeometryVersion: 124',
    '\t\tLayerElementUV: 0 {', '\t\t\tVersion: 101', '\t\t\tName: "UVMap"', '\t\t\tMappingInformationType: "ByControlPoint"', '\t\t\tReferenceInformationType: "Direct"',
    '\t\t\tUV: *8 {', '\t\t\t\ta: 0,0,1,0,1,1,0,1', '\t\t\t}', '\t\t}',
    '\t\tLayerElementMaterial: 0 {', '\t\t\tVersion: 101', '\t\t\tName: ""', '\t\t\tMappingInformationType: "AllSame"', '\t\t\tReferenceInformationType: "IndexToDirect"',
    '\t\t\tMaterials: *1 {', '\t\t\t\ta: 0', '\t\t\t}', '\t\t}',
    '\t\tLayer: 0 {', '\t\t\tVersion: 100',
    '\t\t\tLayerElement:  {', '\t\t\t\tType: "LayerElementUV"', '\t\t\t\tTypedIndex: 0', '\t\t\t}',
    '\t\t\tLayerElement:  {', '\t\t\t\tType: "LayerElementMaterial"', '\t\t\t\tTypedIndex: 0', '\t\t\t}', '\t\t}',
    '\t}',
    '\tModel: 200, "Model::Panel", "Mesh" {', '\t\tVersion: 232', '\t\tProperties70:  {', '\t\t}', '\t\tShading: T', '\t\tCulling: "CullingOff"', '\t}',
    '\tMaterial: 300, "Material::Painted", "" {', '\t\tVersion: 102', '\t\tShadingModel: "lambert"', '\t\tMultiLayer: 0',
    '\t\tProperties70:  {', '\t\t\tP: "DiffuseColor", "Color", "", "A",1,1,1', '\t\t}', '\t}',
    '\tVideo: 400, "Video::grade", "Clip" {', '\t\tType: "Clip"', '\t\tProperties70:  {', `\t\t\tP: "Path", "KString", "XRefUrl", "", "${textureUri}"`, '\t\t}',
    '\t\tUseMipMap: 0', `\t\tFilename: "${textureUri}"`, `\t\tRelativeFilename: "${textureUri}"`, '\t}',
    '\tTexture: 500, "Texture::grade", "" {', '\t\tType: "TextureVideoClip"', '\t\tVersion: 202', '\t\tTextureName: "Texture::grade"', '\t\tMedia: "Video::grade"',
    `\t\tFileName: "${textureUri}"`, `\t\tRelativeFilename: "${textureUri}"`, '\t}',
    '}',
    'Connections:  {', '\tC: "OO",200,0', '\tC: "OO",100,200', '\tC: "OO",300,200', '\tC: "OP",500,300, "DiffuseColor"', '\tC: "OO",400,500', '}',
    '',
  ].join('\n'), 'utf8');
}
