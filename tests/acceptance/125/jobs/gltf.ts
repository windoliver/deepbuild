import { decodePng, encodePng } from '../../1915/fixtures/planted/atlas.mjs';

export type Json = { [key: string]: any };
export interface Glb { json: Json; bin: Buffer }
export interface Image { width: number; height: number; data: Uint8Array }
export type Rgba = [number, number, number, number];

const FLOAT = 5126;
const UBYTE = 5121;
const USHORT = 5123;
const UINT = 5125;
const SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { [FLOAT]: 4, [UBYTE]: 1, [USHORT]: 2, [UINT]: 4 };

export const ATLAS = 256;
export const BASE: Rgba = [100, 140, 180, 255];
export const PAINT: Rgba = [210, 105, 105, 255];
export const HEAD_RECT = { x0: 160, y0: 96, x1: 224, y1: 160 };
const BODY_RECT = { x0: 16, y0: 16, x1: 112, y1: 240 };

function padTo4(b: Buffer, fill: number): Buffer {
  return Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
}

export function packGlb(json: Json, bin: Buffer): Buffer {
  const j = padTo4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const b = padTo4(bin, 0);
  const total = 12 + 8 + j.length + (b.length ? 8 + b.length : 0);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(total, 8);
  head.writeUInt32LE(j.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const parts = [head, j];
  if (b.length) {
    const bh = Buffer.alloc(8);
    bh.writeUInt32LE(b.length, 0);
    bh.writeUInt32LE(0x004e4942, 4);
    parts.push(bh, b);
  }
  return Buffer.concat(parts);
}

export function unpackGlb(bytes: Uint8Array): Glb {
  const buf = Buffer.from(bytes);
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) throw Error('not a .glb');
  const jlen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8')) as Json;
  const at = 20 + jlen;
  const bin = at + 8 <= buf.length ? buf.subarray(at + 8, at + 8 + buf.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

export function accessorBytes(g: Glb, index: number): Buffer {
  const a = g.json.accessors?.[index];
  if (!a || a.bufferView === undefined) return Buffer.alloc(0);
  const v = g.json.bufferViews[a.bufferView];
  const size = SIZES[a.type]! * BYTES[a.componentType]!;
  const stride = v.byteStride ?? size;
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out: Buffer[] = [];
  for (let i = 0; i < a.count; i++) out.push(g.bin.subarray(start + i * stride, start + i * stride + size));
  return Buffer.concat(out);
}

export function baseColorImage(g: Glb): Image | undefined {
  const t = g.json.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture;
  if (!t) return undefined;
  const image = g.json.images?.[g.json.textures?.[t.index]?.source];
  if (!image || image.bufferView === undefined) return undefined;
  const v = g.json.bufferViews[image.bufferView];
  return decodePng(g.bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)) as Image;
}

class Builder {
  parts: Buffer[] = [];
  length = 0;
  views: Json[] = [];
  accessors: Json[] = [];
  view(bytes: Buffer, target?: number): number {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) { this.parts.push(Buffer.alloc(pad)); this.length += pad; }
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: bytes.length, ...(target ? { target } : {}) });
    this.parts.push(bytes);
    this.length += bytes.length;
    return this.views.length - 1;
  }
  accessor(bytes: Buffer, componentType: number, type: string, count: number, extra: Json = {}, target?: number): number {
    this.accessors.push({ bufferView: this.view(bytes, target), componentType, type, count, ...extra });
    return this.accessors.length - 1;
  }
  finish(json: Json): Buffer {
    const bin = Buffer.concat(this.parts);
    return packGlb({ asset: { version: '2.0', generator: 'acceptance 125' }, ...json, bufferViews: this.views, accessors: this.accessors, buffers: [{ byteLength: padTo4(bin, 0).length }] }, bin);
  }
}

const f32 = (values: number[]): Buffer => Buffer.from(new Float32Array(values).buffer);
const u16 = (values: number[]): Buffer => Buffer.from(new Uint16Array(values).buffer);
const u32 = (values: number[]): Buffer => Buffer.from(new Uint32Array(values).buffer);
function bounds(positions: number[]): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = Math.fround(positions[i + k]!);
    min[k] = Math.min(min[k]!, v);
    max[k] = Math.max(max[k]!, v);
  }
  return { min, max };
}

export const JOINTS: { name: string; at: [number, number, number]; parent: number }[] = [
  { name: 'Hips', at: [0, 0.5, 0], parent: -1 },
  { name: 'Spine', at: [0, 0.1, 0], parent: 0 },
  { name: 'Head', at: [0, 0.2, 0], parent: 1 },
  { name: 'LeftArm', at: [0.15, 0.15, 0], parent: 1 },
  { name: 'LeftForeArm', at: [0.15, -0.25, 0], parent: 3 },
  { name: 'LeftHand', at: [0.12, -0.2, 0], parent: 4 },
  { name: 'RightArm', at: [-0.15, 0.15, 0], parent: 1 },
  { name: 'RightForeArm', at: [-0.15, -0.25, 0], parent: 6 },
  { name: 'RightHand', at: [-0.12, -0.2, 0], parent: 7 },
  { name: 'LeftUpLeg', at: [0.1, -0.025, 0], parent: 0 },
  { name: 'LeftLeg', at: [0, -0.225, 0], parent: 9 },
  { name: 'LeftFoot', at: [0, -0.225, 0], parent: 10 },
  { name: 'RightUpLeg', at: [-0.1, -0.025, 0], parent: 0 },
  { name: 'RightLeg', at: [0, -0.225, 0], parent: 12 },
  { name: 'RightFoot', at: [0, -0.225, 0], parent: 13 },
];
const HEAD = 2;

function worldOf(j: number): [number, number, number] {
  const p = JOINTS[j]!;
  if (p.parent < 0) return [...p.at];
  const w = worldOf(p.parent);
  return [w[0] + p.at[0], w[1] + p.at[1], w[2] + p.at[2]];
}

interface Box { center: number[]; half: number[]; joint: number; head: boolean }
function boxes(): Box[] {
  const out: Box[] = JOINTS.map((_, j) => {
    const here = worldOf(j);
    const child = JOINTS.findIndex((c) => c.parent === j);
    const there = child >= 0 ? worldOf(child) : here;
    const center = [(here[0] + there[0]) / 2, (here[1] + there[1]) / 2 + (j === HEAD ? 0.06 : 0), (here[2] + there[2]) / 2];
    const half = j === 1 ? [0.1, 0.1, 0.05] : j === HEAD ? [0.06, 0.06, 0.06] : [0.03, 0.03, 0.03];
    return { center, half, joint: j, head: j === HEAD };
  });
  const head = out[HEAD]!;
  out.push({ center: [head.center[0]!, head.center[1]!, head.center[2]! + 0.07], half: [0.015, 0.015, 0.015], joint: HEAD, head: false });
  return out;
}

const FACES: [number[], number[], number[]][] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
];

export const HEAD_FACES: number[] = Array.from({ length: 12 }, (_, i) => HEAD * 12 + i);

export function atlas(fill: (x: number, y: number) => Rgba): Image {
  const data = new Uint8Array(ATLAS * ATLAS * 4);
  for (let y = 0; y < ATLAS; y++) for (let x = 0; x < ATLAS; x++) data.set(fill(x, y), (y * ATLAS + x) * 4);
  return { width: ATLAS, height: ATLAS, data };
}
export const sourceMap = (): Image => atlas(() => BASE);
export const insideHead = (x: number, y: number, pad: number): boolean => x >= HEAD_RECT.x0 - pad && x < HEAD_RECT.x1 + pad && y >= HEAD_RECT.y0 - pad && y < HEAD_RECT.y1 + pad;
export const regeneratedMap = (): Image => atlas((x, y) => (insideHead(x, y, 0) ? PAINT : [BASE[0] + 3, BASE[1] - 1, BASE[2] + 2, 255]));

export interface CharacterOptions { map?: Image; animation?: string; badBounds?: boolean }

export function character(o: CharacterOptions = {}): Buffer {
  const b = new Builder();
  const pos: number[] = [];
  const uv: number[] = [];
  const joints: number[] = [];
  const weights: number[] = [];
  const index: number[] = [];
  for (const box of boxes()) {
    const rect = box.head ? HEAD_RECT : BODY_RECT;
    for (const [n, u, v] of FACES) {
      const base = pos.length / 3;
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        for (let k = 0; k < 3; k++) pos.push(box.center[k]! + box.half[k]! * (n[k]! + su * u[k]! + sv * v[k]!));
        uv.push((su < 0 ? rect.x0 : rect.x1) / ATLAS, (sv < 0 ? rect.y1 : rect.y0) / ATLAS);
        joints.push(box.joint, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      }
      index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const count = pos.length / 3;
  const box = bounds(pos);
  if (o.badBounds) box.max[1] = box.max[1]! - 0.25;
  const attributes: Json = {
    POSITION: b.accessor(f32(pos), FLOAT, 'VEC3', count, box, 34962),
    JOINTS_0: b.accessor(Buffer.from(Uint8Array.from(joints)), UBYTE, 'VEC4', count, {}, 34962),
    WEIGHTS_0: b.accessor(f32(weights), FLOAT, 'VEC4', count, {}, 34962),
  };
  if (o.map) attributes.TEXCOORD_0 = b.accessor(f32(uv), FLOAT, 'VEC2', count, {}, 34962);
  const indices = b.accessor(u16(index), USHORT, 'SCALAR', index.length, {}, 34963);
  const ibm: number[] = [];
  for (let j = 0; j < JOINTS.length; j++) { const w = worldOf(j); ibm.push(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -w[0], -w[1], -w[2], 1); }
  const inverseBindMatrices = b.accessor(f32(ibm), FLOAT, 'MAT4', JOINTS.length);
  const nodes: Json[] = JOINTS.map((j, i) => ({ name: j.name, translation: j.at, ...(JOINTS.some((c) => c.parent === i) ? { children: JOINTS.flatMap((c, k) => (c.parent === i ? [k] : [])) } : {}) }));
  nodes.push({ name: 'body', mesh: 0, skin: 0 });
  const material: Json = { name: 'skin', pbrMetallicRoughness: { baseColorFactor: o.map ? [1, 1, 1, 1] : [0.4, 0.55, 0.7, 1], metallicFactor: 0, roughnessFactor: 0.8 } };
  const json: Json = {
    scene: 0, scenes: [{ nodes: [0, JOINTS.length] }], nodes,
    meshes: [{ name: 'body', primitives: [{ attributes, indices, material: 0 }] }],
    skins: [{ joints: JOINTS.map((_, i) => i), inverseBindMatrices, skeleton: 0 }],
    materials: [material],
  };
  if (o.map) {
    const png = Buffer.from(encodePng(o.map) as Uint8Array);
    json.images = [{ bufferView: b.view(png), mimeType: 'image/png' }];
    json.samplers = [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }];
    json.textures = [{ sampler: 0, source: 0 }];
    material.pbrMetallicRoughness.baseColorTexture = { index: 0 };
  }
  if (o.animation) {
    const times = [0, 0.5, 1];
    const input = b.accessor(f32(times), FLOAT, 'SCALAR', times.length, { min: [0], max: [1] });
    const s = Math.SQRT1_2;
    const wave = b.accessor(f32([0, 0, 0, 1, 0, 0, s, s, 0, 0, 0, 1]), FLOAT, 'VEC4', 3);
    const step = b.accessor(f32([0, 0.5, 0, 0, 0.5, 0.2, 0, 0.5, 0.4]), FLOAT, 'VEC3', 3);
    json.animations = [{
      name: o.animation,
      samplers: [{ input, output: wave, interpolation: 'LINEAR' }, { input, output: step, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 6, path: 'rotation' } }, { sampler: 1, target: { node: 0, path: 'translation' } }],
    }];
  }
  return b.finish(json);
}

function plainMesh(name: string, pos: number[], index: number[]): Buffer {
  const b = new Builder();
  const POSITION = b.accessor(f32(pos), FLOAT, 'VEC3', pos.length / 3, bounds(pos), 34962);
  const indices = b.accessor(u16(index), USHORT, 'SCALAR', index.length, {}, 34963);
  return b.finish({
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION }, indices, material: 0 }] }],
    materials: [{ name: 'clay', pbrMetallicRoughness: { baseColorFactor: [0.6, 0.6, 0.6, 1], metallicFactor: 0, roughnessFactor: 0.9 } }],
  });
}

export function fanAndSquares(): Buffer {
  const pos: number[] = [0, 1, 0];
  const index: number[] = [];
  for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; pos.push(0.5 * Math.cos(a), 1 + 0.5 * Math.sin(a), 0); }
  for (let i = 0; i < 12; i++) index.push(0, 1 + i, 1 + ((i + 1) % 12));
  const at = pos.length / 3;
  for (const [x, y] of [[1, 0], [1.5, 0], [2, 0], [1, 0.5], [1.5, 0.5], [2, 0.5]]) pos.push(x!, y!, 0);
  index.push(at, at + 1, at + 4, at, at + 4, at + 3, at + 1, at + 2, at + 5, at + 1, at + 5, at + 4);
  return plainMesh('figure', pos, index);
}

export function quadGrid(): Buffer {
  const pos: number[] = [];
  const index: number[] = [];
  for (let y = 0; y <= 3; y++) for (let x = 0; x <= 3; x++) pos.push(x * 0.3, y * 0.3, 0);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const a = y * 4 + x; index.push(a, a + 1, a + 5, a, a + 5, a + 4); }
  return plainMesh('figure', pos, index);
}

export function bigGrid(side: number): Buffer {
  const b = new Builder();
  const n = side + 1;
  const pos = new Float32Array(n * n * 3);
  const normal = new Float32Array(n * n * 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 3;
    pos[i] = x / side;
    pos[i + 2] = y / side;
    normal[i + 1] = 1;
  }
  const index = new Uint32Array(side * side * 6);
  let k = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const a = y * n + x;
    index.set([a, a + n, a + n + 1, a, a + n + 1, a + 1], k);
    k += 6;
  }
  const POSITION = b.accessor(Buffer.from(pos.buffer), FLOAT, 'VEC3', n * n, { min: [0, 0, 0], max: [1, 0, 1] }, 34962);
  const NORMAL = b.accessor(Buffer.from(normal.buffer), FLOAT, 'VEC3', n * n, {}, 34962);
  const indices = b.accessor(Buffer.from(index.buffer), UINT, 'SCALAR', index.length, {}, 34963);
  return b.finish({
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'ground', mesh: 0 }],
    meshes: [{ name: 'ground', primitives: [{ attributes: { POSITION, NORMAL }, indices, material: 0 }] }],
    materials: [{ name: 'clay', pbrMetallicRoughness: { baseColorFactor: [0.6, 0.6, 0.6, 1], metallicFactor: 0, roughnessFactor: 0.9 } }],
  });
}

export const pngOf = (image: Image): Buffer => Buffer.from(encodePng(image) as Uint8Array);
export const imageOf = (bytes: Uint8Array): Image => decodePng(bytes) as Image;
