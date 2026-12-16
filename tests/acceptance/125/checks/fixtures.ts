import { crc32, deflateSync } from 'node:zlib';

export type Rgba = [number, number, number, number];
export type Vec3 = [number, number, number];
type Json = { [key: string]: unknown };

export function png(width: number, height: number, pixel: (x: number, y: number) => Rgba): Buffer {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * (width * 4 + 1) + 1 + x * 4;
      pixel(x, y).forEach((v, c) => { raw[at + c] = Math.max(0, Math.min(255, Math.round(v))); });
    }
  }
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const toLinear = (v8: number): number => { const c = v8 / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const toSrgb8 = (linear: number): number => { const c = Math.max(0, Math.min(1, linear)); return 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055); };

export function oklabToSrgb8([l, a, b]: Vec3): [number, number, number] {
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    toSrgb8(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
    toSrgb8(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
    toSrgb8(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
  ];
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Bin {
  readonly parts: Buffer[] = [];
  readonly views: Json[] = [];
  readonly accessors: Json[] = [];
  private length = 0;

  view(bytes: Buffer): number {
    const padded = Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: bytes.length });
    this.parts.push(padded);
    this.length += padded.length;
    return this.views.length - 1;
  }

  floats(values: number[], type: 'VEC2' | 'VEC3' | 'VEC4' | 'MAT4', bounds = false): number {
    const width = { VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type];
    const f = Float32Array.from(values);
    const accessor: Json = { bufferView: this.view(Buffer.from(f.buffer)), componentType: 5126, count: values.length / width, type };
    if (bounds) {
      accessor['min'] = [...Array(width).keys()].map((k) => Math.min(...f.filter((_, i) => i % width === k)));
      accessor['max'] = [...Array(width).keys()].map((k) => Math.max(...f.filter((_, i) => i % width === k)));
    }
    this.accessors.push(accessor);
    return this.accessors.length - 1;
  }

  ints(values: number[], type: 'SCALAR' | 'VEC4', componentType: 5121 | 5123 | 5125): number {
    const Kind = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[componentType];
    const data = Kind.from(values);
    this.accessors.push({ bufferView: this.view(Buffer.from(data.buffer)), componentType, count: values.length / (type === 'VEC4' ? 4 : 1), type });
    return this.accessors.length - 1;
  }

  glb(json: Json): Buffer {
    const bin = Buffer.concat(this.parts);
    const full = { ...json, accessors: this.accessors, bufferViews: this.views, buffers: [{ byteLength: bin.length }] };
    const text = Buffer.from(JSON.stringify(full), 'utf8');
    const jsonChunk = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
    const head = (length: number, type: number): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + bin.length, 8);
    return Buffer.concat([header, head(jsonChunk.length, 0x4e4f534a), jsonChunk, head(bin.length, 0x004e4942), bin]);
  }
}

export interface TexturedMesh {
  mesh: string;
  texture: string;
  positions: number[];
  normals?: number[];
  uvs: number[];
  indices: number[];
  image: Buffer;
}

export function texturedGlb(m: TexturedMesh): Buffer {
  const bin = new Bin();
  const position = bin.floats(m.positions, 'VEC3', true);
  const normal = m.normals ? bin.floats(m.normals, 'VEC3') : undefined;
  const uv = bin.floats(m.uvs, 'VEC2');
  const indices = bin.ints(m.indices, 'SCALAR', 5125);
  const image = bin.view(m.image);
  const attributes: Json = { POSITION: position, TEXCOORD_0: uv, ...(normal === undefined ? {} : { NORMAL: normal }) };
  return bin.glb({
    asset: { version: '2.0', generator: 'acceptance 125 checks' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: m.mesh, mesh: 0 }],
    meshes: [{ name: m.mesh, primitives: [{ attributes, indices, material: 0, mode: 4 }] }],
    materials: [{ name: m.mesh, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
    samplers: [{ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }],
    textures: [{ name: m.texture, sampler: 0, source: 0 }],
    images: [{ name: m.texture, bufferView: image, mimeType: 'image/png' }],
  });
}

export interface Globe { positions: number[]; normals: number[]; uvs: number[]; indices: number[]; rows: number[] }

export function globe(radius: number, rows: number, columns: number): Globe {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [], triangleRows: number[] = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= columns; j++) {
      const theta = Math.PI * i / rows, phi = 2 * Math.PI * j / columns;
      const n: Vec3 = [Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)];
      positions.push(...n.map((v) => v * radius));
      normals.push(...n);
      uvs.push(j / columns, i / rows);
    }
  }
  const at = (i: number, j: number): number => i * (columns + 1) + j;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < columns; j++) {
      if (i !== rows - 1) { indices.push(at(i, j), at(i + 1, j + 1), at(i + 1, j)); triangleRows.push(i); }
      if (i !== 0) { indices.push(at(i, j), at(i, j + 1), at(i + 1, j + 1)); triangleRows.push(i); }
    }
  }
  return { positions, normals, uvs, indices, rows: triangleRows };
}

export function triangleArea(positions: number[], indices: number[], t: number): number {
  const p = [0, 1, 2].map((k) => positions.slice(indices[t * 3 + k]! * 3, indices[t * 3 + k]! * 3 + 3) as Vec3);
  const u = [0, 1, 2].map((c) => p[1]![c]! - p[0]![c]!), v = [0, 1, 2].map((c) => p[2]![c]! - p[0]![c]!);
  const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
  return Math.hypot(...cross) / 2;
}
