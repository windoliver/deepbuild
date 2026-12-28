import { deflateSync } from 'node:zlib';

type V3 = [number, number, number];
export type Rgb = [number, number, number];

export const CRATE_HEIGHT = 1.04;
export const CRATE_TRIANGLES = 48_000;
const HALF = 0.5;
const BULGE = 0.02;
const CELLS: V3 = [60, 70, 60];
const INSET = 3;

export interface Crate { positions: number[]; uv0: number[]; indices: number[]; pieceOf: number[]; colours: Rgb[]; image: { width: number; height: number; rgb: Uint8Array } }

function pillowPoint(a: number, sign: number, tb: number, tc: number): V3 {
  const p: V3 = [0, 0, 0];
  p[a] = sign * HALF + sign * BULGE * Math.sin(Math.PI * tb) * Math.sin(Math.PI * tc);
  p[(a + 1) % 3] = -HALF + 2 * HALF * tb;
  p[(a + 2) % 3] = -HALF + 2 * HALF * tc;
  return p;
}

export function icosahedronColours(): Rgb[] {
  const phi = (1 + Math.sqrt(5)) / 2;
  const norm = Math.hypot(1, phi);
  const out: Rgb[] = [];
  for (const x of [1, -1]) for (const y of [phi, -phi]) {
    for (const v of [[0, x, y], [x, y, 0], [y, 0, x]] as V3[]) out.push(v.map((k) => Math.round(128 + (120 * k) / norm)) as Rgb);
  }
  return out;
}

export function gridColours(count: number): Rgb[] {
  return Array.from({ length: count }, (_, k) => [40 + 25 * (k % 9), 40 + 25 * (Math.floor(k / 9) % 9), 40 + 25 * Math.floor(k / 81)] as Rgb);
}

export function texturedCrate(cuts: [number, number], colours: Rgb[], size: number, stairs = 0): Crate {
  const pieces = 6 * cuts[0] * cuts[1];
  if (colours.length < pieces) throw Error(`${pieces} pieces need as many colours, not ${colours.length}`);
  const cols = Math.ceil(Math.sqrt(pieces));
  const rows = Math.ceil(pieces / cols);
  const rgb = new Uint8Array(size * size * 3);
  const cellX = (k: number) => Math.floor((k * size) / cols);
  const cellY = (k: number) => Math.floor((k * size) / rows);
  const positions: number[] = [];
  const uv0: number[] = [];
  const indices: number[] = [];
  const pieceOf: number[] = [];
  let side = 0;
  for (let a = 0; a < 3; a++) for (const sign of [-1, 1]) {
    const nb = CELLS[(a + 1) % 3]!;
    const nc = CELLS[(a + 2) % 3]!;
    const shift = (k: number, phase: number) => Math.round(stairs * Math.sin(1.7 * k + phase));
    const cutOf = (i: number, j: number): [number, number] => [
      Math.min(cuts[0] - 1, Math.max(0, Math.floor(((i + 0.5 + shift(j, side)) * cuts[0]) / nb))),
      Math.min(cuts[1] - 1, Math.max(0, Math.floor(((j + 0.5 + shift(i, side + 0.5)) * cuts[1]) / nc))),
    ];
    const quads = new Map<number, [number, number][]>();
    for (let i = 0; i < nb; i++) for (let j = 0; j < nc; j++) {
      const [pb, pc] = cutOf(i, j);
      const piece = side * cuts[0] * cuts[1] + pb * cuts[1] + pc;
      quads.set(piece, [...(quads.get(piece) ?? []), [i, j]]);
    }
    for (const [piece, held] of [...quads].sort((x, y) => x[0] - y[0])) {
      const [i0, i1] = [Math.min(...held.map((q) => q[0])), Math.max(...held.map((q) => q[0])) + 1];
      const [j0, j1] = [Math.min(...held.map((q) => q[1])), Math.max(...held.map((q) => q[1])) + 1];
      const [x0, x1, y0, y1] = [cellX(piece % cols), cellX((piece % cols) + 1), cellY(Math.floor(piece / cols)), cellY(Math.floor(piece / cols) + 1)];
      for (let y = y0 + 1; y < y1 - 1; y++) for (let x = x0 + 1; x < x1 - 1; x++) rgb.set(colours[piece]!, (y * size + x) * 3);
      const [u0, u1, v0, v1] = [(x0 + INSET) / size, (x1 - INSET) / size, (y0 + INSET) / size, (y1 - INSET) / size];
      const made = new Map<string, number>();
      const at = (i: number, j: number): number => {
        const key = `${i},${j}`;
        const old = made.get(key);
        if (old !== undefined) return old;
        made.set(key, positions.length / 3);
        positions.push(...pillowPoint(a, sign, i / nb, j / nc));
        uv0.push(u0 + ((u1 - u0) * (i - i0)) / (i1 - i0), v0 + ((v1 - v0) * (j - j0)) / (j1 - j0));
        return positions.length / 3 - 1;
      };
      const outward = (k: number[]) => {
        const [p, q, r] = k.map((v) => positions.slice(v * 3, v * 3 + 3));
        const n = [0, 1, 2].map((d) => (q![(d + 1) % 3]! - p![(d + 1) % 3]!) * (r![(d + 2) % 3]! - p![(d + 2) % 3]!) - (q![(d + 2) % 3]! - p![(d + 2) % 3]!) * (r![(d + 1) % 3]! - p![(d + 1) % 3]!));
        return n[a]! * sign > 0 ? k : [k[0]!, k[2]!, k[1]!];
      };
      for (const [i, j] of held) {
        indices.push(...outward([at(i, j), at(i + 1, j), at(i + 1, j + 1)]), ...outward([at(i, j), at(i + 1, j + 1), at(i, j + 1)]));
        pieceOf.push(piece, piece);
      }
    }
    side++;
  }
  const count = new Set(pieceOf).size;
  if (count !== pieces) throw Error(`the crate's texture holds ${count} pieces, not ${pieces}`);
  return { positions, uv0, indices, pieceOf, colours: colours.slice(0, pieces), image: { width: size, height: size, rgb } };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}
export function pngOf(image: Crate['image']): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(image.width, 0);
  header.writeUInt32BE(image.height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const raw = Buffer.alloc(image.height * (1 + image.width * 3));
  for (let y = 0; y < image.height; y++) raw.set(image.rgb.subarray(y * image.width * 3, (y + 1) * image.width * 3), y * (1 + image.width * 3) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}

const pad4 = (b: Buffer, fill: number): Buffer => {
  const extra = (4 - (b.length % 4)) % 4;
  return extra ? Buffer.concat([b, Buffer.alloc(extra, fill)]) : b;
};

export function crateGlb(crate: Crate): Buffer {
  const views: object[] = [];
  const chunks: Buffer[] = [];
  let offset = 0;
  const view = (bytes: Buffer, target?: number): number => {
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    const padded = pad4(bytes, 0);
    chunks.push(padded);
    offset += padded.length;
    return views.length - 1;
  };
  const f32 = (xs: number[]) => Buffer.from(Float32Array.from(xs).buffer);
  const n = crate.positions.length / 3;
  const lo = [0, 1, 2].map((k) => crate.positions.filter((_, i) => i % 3 === k).reduce((m, x) => Math.min(m, Math.fround(x)), Infinity));
  const hi = [0, 1, 2].map((k) => crate.positions.filter((_, i) => i % 3 === k).reduce((m, x) => Math.max(m, Math.fround(x)), -Infinity));
  const accessors = [
    { bufferView: view(f32(crate.positions), 34962), componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi },
    { bufferView: view(f32(crate.uv0), 34962), componentType: 5126, count: n, type: 'VEC2' },
    { bufferView: view(Buffer.from(Uint32Array.from(crate.indices).buffer), 34963), componentType: 5125, count: crate.indices.length, type: 'SCALAR' },
  ];
  const image = view(pngOf(crate.image));
  const json = {
    asset: { version: '2.0', generator: 'acceptance-5962' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'crate', mesh: 0 }],
    meshes: [{ name: 'crate', primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0, mode: 4 }] }],
    materials: [{ name: 'planks', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9729 }], images: [{ bufferView: image, mimeType: 'image/png' }],
    accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  const bin = Buffer.concat(chunks);
  const text = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const head = (len: number, type: number) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.writeUInt32LE(type, 4); return h; };
  return Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]);
}
