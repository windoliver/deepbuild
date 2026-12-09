import { crc32, deflateSync } from 'node:zlib';

export type Json = { [key: string]: any };

const pad4 = (b: Buffer, fill: number): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);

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

export function png(width: number, height: number, note: string): Buffer {
  const rows: number[] = [];
  for (let y = 0; y < height; y++) { rows.push(0); for (let x = 0; x < width; x++) rows.push(x * 60, y * 60, ((x + y) % 2) * 255, 255); }
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('tEXt', Buffer.from(`Comment\0${note}`, 'latin1')),
    chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function withOneByteChanged(bytes: Buffer, note: string): Buffer {
  const at = bytes.indexOf(Buffer.from(note, 'latin1')) + note.length - 1;
  const changed = Buffer.from(bytes);
  changed[at] = changed[at]! ^ 0x01;
  return changed;
}

export function texturedQuadGltf(imageUri: string): Buffer {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
  const uvs = new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const bin = Buffer.concat([Buffer.from(positions.buffer), Buffer.from(uvs.buffer), Buffer.from(indices.buffer)]);
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'panel', mesh: 0 }],
    meshes: [{ name: 'panel', primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0, mode: 4 }] }],
    materials: [{ name: 'painted', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.7 } }],
    textures: [{ source: 0 }],
    images: [{ uri: imageUri }],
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

export function boxStl(size: [number, number, number]): Buffer {
  const [x, y, z] = size;
  const p = [[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]];
  const faces = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const out = Buffer.alloc(84 + faces.length * 50);
  out.write('bracket drawn in inches', 0, 'ascii');
  out.writeUInt32LE(faces.length, 80);
  faces.forEach((f, i) => {
    const at = 84 + i * 50;
    f.forEach((v, k) => p[v]!.forEach((c, j) => out.writeFloatLE(c, at + 12 + k * 12 + j * 4)));
  });
  return out;
}

export const HANDLE_OBJ = [
  'mtllib handle.mtl',
  'o handle',
  'v 0 0 0', 'v 0.2 0 0', 'v 0.2 0.05 0', 'v 0 0.05 0',
  'v 0 0 0.05', 'v 0.2 0 0.05', 'v 0.2 0.05 0.05', 'v 0 0.05 0.05',
  'vt 0 0', 'vt 1 0', 'vt 1 1', 'vt 0 1',
  'usemtl steel',
  'f 1/1 3/3 2/2', 'f 1/1 4/4 3/3', 'f 5/1 6/2 7/3', 'f 5/1 7/3 8/4',
  'f 1/1 2/2 6/3', 'f 1/1 6/3 5/4',
  'usemtl rubber',
  'f 2/1 3/2 7/3', 'f 2/1 7/3 6/4', 'f 3/1 4/2 8/3', 'f 3/1 8/3 7/4', 'f 4/1 1/2 5/3', 'f 4/1 5/3 8/4',
  'o rail',
  'v 0 0.1 0', 'v 0.07 0.15 0', 'v 0.14 0.15 0', 'v 0.2 0.1 0',
  'cstype bspline',
  'deg 3',
  'curv 0.0 1.0 9 10 11 12',
  'parm u 0.0 0.0 0.0 0.0 1.0 1.0 1.0 1.0',
  'end',
  '',
].join('\n');

export const HANDLE_MTL = [
  'newmtl steel',
  'Kd 0.6 0.6 0.65',
  '',
  'newmtl rubber',
  'Kd 0.1 0.1 0.1',
  'map_Kd grip.png',
  '',
].join('\n');

export interface ObjEntry { path: string; kind: 'object' | 'material' | 'image' | 'curve' }
export function objEntries(obj: string, mtl: (name: string) => string | undefined): ObjEntry[] {
  const lines = obj.split(/\r?\n/).map((l) => l.trim());
  const entries: ObjEntry[] = [];
  let group = '';
  let grouped = false;
  for (const line of lines) {
    const named = /^[og]\s+(.+)$/.exec(line);
    if (named) { group = named[1]!; grouped = false; continue; }
    if (/^f\s/.test(line) && !grouped) { entries.push({ path: group || 'object', kind: 'object' }); grouped = true; }
    if (/^curv\s/.test(line)) entries.push({ path: group ? `${group}/curv` : 'curv', kind: 'curve' });
    const library = /^mtllib\s+(.+)$/.exec(line);
    if (library) for (const name of library[1]!.split(/\s+/)) {
      for (const m of (mtl(name) ?? '').split(/\r?\n/).map((l) => l.trim())) {
        const material = /^newmtl\s+(.+)$/.exec(m);
        if (material) entries.push({ path: material[1]!, kind: 'material' });
        const map = /^(map_\w+|bump|disp|decal|refl|norm)\s+(.+)$/i.exec(m);
        if (map) entries.push({ path: map[2]!.trim().split(/\s+/).at(-1)!, kind: 'image' });
      }
    }
  }
  return entries;
}

export function curveName(obj: string): string | undefined {
  return objEntries(obj, () => undefined).find((e) => e.kind === 'curve')?.path.replace(/\/curv$/, '');
}
