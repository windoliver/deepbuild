export type Json = { [key: string]: any };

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

export interface Glb { json: Json; bin: Buffer }
export function readGlb(bytes: Buffer): Glb {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error('not a binary glTF file');
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Json;
  const binAt = 20 + jsonLength;
  const bin = binAt + 8 <= bytes.length ? bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt)) : Buffer.alloc(0);
  return { json, bin };
}

export interface Quad { bin: Buffer; json: Json }
export function texturedQuad(): Quad {
  const positions = new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const indices = new Uint16Array([0, 2, 1, 0, 3, 2, 0, 0]);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(uvs.buffer), Buffer.from(indices.buffer)]);
  return {
    bin,
    json: {
      asset: { version: '2.0', generator: 'acceptance-1986 fixture' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0, name: 'crate' }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
      materials: [{ name: 'paint', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-0.5, 0, -0.5], max: [0.5, 0, 0.5] },
        { bufferView: 1, componentType: 5126, count: 4, type: 'VEC2' },
        { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' },
      ],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 48, target: 34962 },
        { buffer: 0, byteOffset: 48, byteLength: 32, target: 34962 },
        { buffer: 0, byteOffset: 80, byteLength: 12, target: 34963 },
      ],
      buffers: [{ byteLength: bin.length }],
    },
  };
}

export function quadGlbWithImage(png: Buffer): Buffer {
  const q = texturedQuad();
  const at = q.bin.length;
  q.json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: png.length });
  q.json.images = [{ bufferView: 3, mimeType: 'image/png' }];
  q.json.textures = [{ source: 0 }];
  const bin = Buffer.concat([q.bin, png]);
  q.json.buffers[0].byteLength = bin.length;
  return writeGlb(q.json, bin);
}

export interface BaseColorImage { bytes: Buffer; mimeType: string; image: number }
export function baseColorImage(bytes: Buffer): BaseColorImage {
  const { json, bin } = readGlb(bytes);
  const materials: Json[] = json.materials ?? [];
  const used = (json.meshes ?? []).flatMap((m: Json) => m.primitives ?? []).map((p: Json) => materials[p.material]).filter((m: Json | undefined) => m?.pbrMetallicRoughness?.baseColorTexture);
  if (!used.length) throw Error(`no primitive of the working copy has a base color map: materials ${JSON.stringify(materials).slice(0, 600)}`);
  const texture = json.textures?.[used[0].pbrMetallicRoughness.baseColorTexture.index];
  if (typeof texture?.source !== 'number') throw Error(`the base color texture has no core source a reader without image extensions reads: ${JSON.stringify(texture)}`);
  const image = json.images?.[texture.source];
  if (typeof image?.bufferView !== 'number') throw Error(`the base color image ${texture.source} is not held in the .glb's binary chunk: ${JSON.stringify(image).slice(0, 300)}`);
  const view = json.bufferViews[image.bufferView];
  return { bytes: bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), mimeType: String(image.mimeType ?? ''), image: texture.source };
}
