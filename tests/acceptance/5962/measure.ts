import { inflateSync } from 'node:zlib';
import type { Crate, Rgb } from './fixtures.ts';

type V3 = [number, number, number];
type V2 = [number, number];
type M4 = number[];
export type Json = { [key: string]: any };
export interface Glb { json: Json; bin: Buffer }
interface Image { width: number; height: number; rgb: Uint8Array }
interface Paint { factor: number[]; image: Image | undefined; wrap: [number, number]; set: number }
interface Triangle { at: [V3, V3, V3]; uv: [V2, V2, V2]; tint: [number[], number[], number[]]; paint: Paint }
export interface Share { level: number; triangles: number; samples: number; wrong: number; share: number; strict_wrong: number; strict_share: number; texcoord_sets: number[]; images: number }

export const SAMPLES = 40_000;
export const COLOUR_TOLERANCE = 24;

export function readGlb(bytes: Buffer): Glb {
  if (bytes.readUInt32LE(0) !== 0x46546c67) throw Error('not a GLB');
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Json;
  const at = 20 + jsonLength;
  const bin = at + 8 <= bytes.length ? bytes.subarray(at + 8, at + 8 + bytes.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function accessorValues(g: Glb, index: number): number[][] {
  const a = g.json.accessors[index];
  if (a.sparse) throw Error(`accessor ${index} is sparse, which this reading doesn't follow`);
  const n = COMPONENTS[a.type]!;
  const size = SIZE[a.componentType]!;
  const view = g.json.bufferViews[a.bufferView];
  const stride = view.byteStride || n * size;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const read = (o: number): number => {
    switch (a.componentType) {
      case 5126: return g.bin.readFloatLE(o);
      case 5125: return g.bin.readUInt32LE(o);
      case 5123: return a.normalized ? g.bin.readUInt16LE(o) / 65535 : g.bin.readUInt16LE(o);
      case 5121: return a.normalized ? g.bin.readUInt8(o) / 255 : g.bin.readUInt8(o);
      case 5122: return a.normalized ? Math.max(g.bin.readInt16LE(o) / 32767, -1) : g.bin.readInt16LE(o);
      default: return a.normalized ? Math.max(g.bin.readInt8(o) / 127, -1) : g.bin.readInt8(o);
    }
  };
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: n }, (_, c) => read(start + i * stride + c * size)));
}

function decodePng(bytes: Buffer): Image {
  if (bytes.readUInt32BE(0) !== 0x89504e47) throw Error('the delivered image is not a PNG, the one format this reading decodes');
  let at = 8;
  let width = 0, height = 0, depth = 0, type = 0;
  let palette: Buffer = Buffer.alloc(0);
  const data: Buffer[] = [];
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at);
    const kind = bytes.toString('ascii', at + 4, at + 8);
    const body = bytes.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; type = body[9]!; if (body[12]) throw Error('the delivered PNG is interlaced'); }
    if (kind === 'PLTE') palette = body;
    if (kind === 'IDAT') data.push(body);
    at += 12 + length;
  }
  if (depth !== 8) throw Error(`the delivered PNG has ${depth}-bit channels; this reading decodes 8-bit ones`);
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type]!;
  const raw = inflateSync(Buffer.concat(data));
  const row = width * channels;
  const out = new Uint8Array(height * row);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]!;
    for (let x = 0; x < row; x++) {
      const value = raw[y * (row + 1) + 1 + x]!;
      const left = x >= channels ? out[y * row + x - channels]! : 0;
      const up = y > 0 ? out[(y - 1) * row + x]! : 0;
      const corner = x >= channels && y > 0 ? out[(y - 1) * row + x - channels]! : 0;
      const p = left + up - corner;
      const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
      const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : corner;
      const predicted = [0, left, up, (left + up) >> 1, paeth][filter]!;
      out[y * row + x] = (value + predicted) & 0xff;
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    if (type === 3) rgb.set(palette.subarray(out[i]! * 3, out[i]! * 3 + 3), i * 3);
    else if (channels <= 2) rgb.fill(out[i * channels]!, i * 3, i * 3 + 3);
    else rgb.set(out.subarray(i * channels, i * channels + 3), i * 3);
  }
  return { width, height, rgb };
}

function imageOf(g: Glb, index: number): Image {
  const image = g.json.images?.[index];
  if (image?.bufferView === undefined) throw Error(`the delivered asset's image ${index} isn't held in the file: ${JSON.stringify(image)}`);
  const view = g.json.bufferViews[image.bufferView];
  return decodePng(g.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
}

function paintOf(g: Glb, material: number | undefined, images: Map<number, Image>): Paint {
  const pbr = (material === undefined ? {} : g.json.materials?.[material]?.pbrMetallicRoughness) ?? {};
  const factor = pbr.baseColorFactor ?? [1, 1, 1, 1];
  const slot = pbr.baseColorTexture;
  if (!slot) return { factor, image: undefined, wrap: [10497, 10497], set: -1 };
  const texture = g.json.textures?.[slot.index];
  if (texture?.source === undefined) throw Error(`the delivered material ${material} names texture ${slot.index}, which holds no image`);
  if (!images.has(texture.source)) images.set(texture.source, imageOf(g, texture.source));
  const sampler = texture.sampler === undefined ? {} : g.json.samplers?.[texture.sampler] ?? {};
  return { factor, image: images.get(texture.source), wrap: [sampler.wrapS ?? 10497, sampler.wrapT ?? 10497], set: slot.texCoord ?? 0 };
}

const IDENTITY: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a: M4, b: M4): M4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
function localOf(node: Json): M4 {
  if (node.matrix) return node.matrix;
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
const apply = (m: M4, p: number[]): V3 => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as V3;

export function levelRoots(g: Glb, lods: number): number[] {
  const tops = (g.json.scenes?.[g.json.scene ?? 0]?.nodes ?? []) as number[];
  const roots = [0];
  for (let i = 1; i < lods; i++) {
    const found = tops.find((n) => String(g.json.nodes[n].name ?? '').endsWith(`_LOD${i}`));
    if (found === undefined) throw Error(`the delivered asset holds no top-level node named _LOD${i}: ${JSON.stringify(tops.map((n) => g.json.nodes[n].name))}`);
    roots.push(found);
  }
  return roots;
}

function levelTriangles(g: Glb, root: number, images: Map<number, Image>): { triangles: Triangle[]; sets: Set<number> } {
  const triangles: Triangle[] = [];
  const sets = new Set<number>();
  const walk = (node: number, matrix: M4) => {
    const n = g.json.nodes[node];
    if (n.mesh !== undefined) for (const p of g.json.meshes[n.mesh].primitives as Json[]) {
      if ((p.mode ?? 4) !== 4) throw Error(`the delivered asset draws primitive mode ${p.mode}, not triangles`);
      const paint = paintOf(g, p.material, images);
      sets.add(paint.set);
      const positions = accessorValues(g, p.attributes.POSITION).map((v) => apply(matrix, v));
      const uv = paint.set >= 0 ? accessorValues(g, p.attributes[`TEXCOORD_${paint.set}`] ?? -1) : [];
      if (paint.set >= 0 && p.attributes[`TEXCOORD_${paint.set}`] === undefined) throw Error(`the delivered material reads TEXCOORD_${paint.set}, which its primitive doesn't hold`);
      const tint = p.attributes.COLOR_0 !== undefined ? accessorValues(g, p.attributes.COLOR_0) : [];
      const order = p.indices !== undefined ? accessorValues(g, p.indices).map((v) => v[0]!) : positions.map((_, i) => i);
      for (let t = 0; t + 2 < order.length; t += 3) {
        const k = [order[t]!, order[t + 1]!, order[t + 2]!];
        triangles.push({
          at: k.map((i) => positions[i]!) as Triangle['at'],
          uv: k.map((i) => (uv[i] ?? [0, 0]) as V2) as Triangle['uv'],
          tint: k.map((i) => tint[i] ?? [1, 1, 1]) as Triangle['tint'],
          paint,
        });
      }
    }
    for (const c of (n.children ?? []) as number[]) walk(c, multiply(matrix, localOf(g.json.nodes[c])));
  };
  walk(root, IDENTITY);
  return { triangles, sets };
}

function wrapped(x: number, mode: number): number {
  if (mode === 33071) return Math.min(1, Math.max(0, x));
  if (mode === 33648) { const m = ((x % 2) + 2) % 2; return m > 1 ? 2 - m : m; }
  return ((x % 1) + 1) % 1;
}
function texel(image: Image, x: number, y: number): Rgb {
  const cx = Math.min(image.width - 1, Math.max(0, x));
  const cy = Math.min(image.height - 1, Math.max(0, y));
  const i = (cy * image.width + cx) * 3;
  return [image.rgb[i]!, image.rgb[i + 1]!, image.rgb[i + 2]!];
}
function drawn(paint: Paint, uv: V2, tint: number[]): Rgb {
  let base: number[] = [255, 255, 255];
  if (paint.image) {
    const { width, height } = paint.image;
    const x = wrapped(uv[0], paint.wrap[0]) * width - 0.5;
    const y = wrapped(uv[1], paint.wrap[1]) * height - 0.5;
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - x0, y - y0];
    const corners = [texel(paint.image, x0, y0), texel(paint.image, x0 + 1, y0), texel(paint.image, x0, y0 + 1), texel(paint.image, x0 + 1, y0 + 1)];
    base = [0, 1, 2].map((c) => corners[0]![c]! * (1 - fx) * (1 - fy) + corners[1]![c]! * fx * (1 - fy) + corners[2]![c]! * (1 - fx) * fy + corners[3]![c]! * fx * fy);
  }
  return [0, 1, 2].map((c) => base[c]! * paint.factor[c]! * tint[c]!) as Rgb;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crossLength = (u: V3, v: V3): number => Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);

function closestOnTriangle(p: V3, a: V3, b: V3, c: V3): V3 {
  const at = (u: number, v: number, w: number): V3 => [a[0] * u + b[0] * v + c[0] * w, a[1] * u + b[1] * v + c[1] * w, a[2] * u + b[2] * v + c[2] * w];
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(1 - d1 / (d1 - d3), d1 / (d1 - d3), 0);
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(1 - d2 / (d2 - d6), 0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return at(0, 1 - w, w); }
  const s = 1 / (va + vb + vc);
  return at(1 - vb * s - vc * s, vb * s, vc * s);
}

export class GivenSurface {
  private readonly cells = new Map<string, number[]>();
  private readonly corners: [V3, V3, V3][] = [];
  private readonly cell = 0.02;
  readonly crate: Crate;
  constructor(crate: Crate) {
    this.crate = crate;
    const cell = this.cell;
    const p = (i: number): V3 => [crate.positions[i * 3]!, crate.positions[i * 3 + 1]!, crate.positions[i * 3 + 2]!].map(Math.fround) as V3;
    for (let t = 0; t < crate.indices.length / 3; t++) {
      const tri: [V3, V3, V3] = [p(crate.indices[t * 3]!), p(crate.indices[t * 3 + 1]!), p(crate.indices[t * 3 + 2]!)];
      this.corners.push(tri);
      const lo = [0, 1, 2].map((k) => Math.floor(Math.min(tri[0][k]!, tri[1][k]!, tri[2][k]!) / cell));
      const hi = [0, 1, 2].map((k) => Math.floor(Math.max(tri[0][k]!, tri[1][k]!, tri[2][k]!) / cell));
      for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) {
        const key = `${x},${y},${z}`;
        const list = this.cells.get(key);
        if (list) list.push(t); else this.cells.set(key, [t]);
      }
    }
  }

  private within(p: V3, reach: number): Set<number> {
    const lo = p.map((x) => Math.floor((x - reach) / this.cell));
    const hi = p.map((x) => Math.floor((x + reach) / this.cell));
    const out = new Set<number>();
    for (let x = lo[0]!; x <= hi[0]!; x++) for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) for (const t of this.cells.get(`${x},${y},${z}`) ?? []) out.add(t);
    return out;
  }

  nearest(p: V3): V3 {
    for (let reach = this.cell; reach < 2; reach *= 2) {
      let best = Infinity;
      let at: V3 | undefined;
      for (const t of this.within(p, reach)) {
        const q = closestOnTriangle(p, ...this.corners[t]!);
        const d = Math.hypot(...sub(p, q));
        if (d < best) { best = d; at = q; }
      }
      if (at && best <= reach) return at;
    }
    throw Error(`no point of the given crate lies within 2 m of ${p.join(', ')}`);
  }

  piecesNear(q: V3, band: number): number[] {
    const out = new Set<number>();
    for (const t of this.within(q, band)) {
      const c = closestOnTriangle(q, ...this.corners[t]!);
      if (Math.hypot(...sub(q, c)) <= band) out.add(this.crate.pieceOf[t]!);
    }
    return [...out];
  }
}

function distanceToSegment(p: Rgb, a: Rgb, b: Rgb): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2)) : 0;
  return Math.hypot(...sub(p, [a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]]));
}
export function drawsFrom(colour: Rgb, pieces: number[], colours: Rgb[]): boolean {
  for (const i of pieces) for (const j of pieces) if (distanceToSegment(colour, colours[i]!, colours[j]!) <= COLOUR_TOLERANCE) return true;
  return false;
}

export function wrongPieceShare(asset: Glb, level: number, root: number, given: GivenSurface, band: number): Share {
  const images = new Map<number, Image>();
  const { triangles, sets } = levelTriangles(asset, root, images);
  const areas = triangles.map((t) => crossLength(sub(t.at[1], t.at[0]), sub(t.at[2], t.at[0])) / 2);
  const total = areas.reduce((s, a) => s + a, 0);
  let wrong = 0;
  let strict = 0;
  let t = 0;
  let walked = areas[0] ?? 0;
  for (let k = 0; k < SAMPLES; k++) {
    const target = ((k + 0.5) / SAMPLES) * total;
    while (walked < target && t < triangles.length - 1) walked += areas[++t]!;
    let r1 = (k * 0.6180339887498949) % 1;
    let r2 = (k * 0.7548776662466927) % 1;
    if (r1 + r2 > 1) [r1, r2] = [1 - r1, 1 - r2];
    const w = [1 - r1 - r2, r1, r2];
    const tri = triangles[t]!;
    const p = [0, 1, 2].map((c) => w[0]! * tri.at[0][c]! + w[1]! * tri.at[1][c]! + w[2]! * tri.at[2][c]!) as V3;
    const uv = [0, 1].map((c) => w[0]! * tri.uv[0][c]! + w[1]! * tri.uv[1][c]! + w[2]! * tri.uv[2][c]!) as V2;
    const tint = [0, 1, 2].map((c) => w[0]! * tri.tint[0][c]! + w[1]! * tri.tint[1][c]! + w[2]! * tri.tint[2][c]!);
    const colour = drawn(tri.paint, uv, tint);
    const q = given.nearest(p);
    if (!drawsFrom(colour, given.piecesNear(q, 1e-6), given.crate.colours)) strict++;
    if (!drawsFrom(colour, given.piecesNear(q, band), given.crate.colours)) wrong++;
  }
  return { level, triangles: triangles.length, samples: SAMPLES, wrong, share: wrong / SAMPLES, strict_wrong: strict, strict_share: strict / SAMPLES, texcoord_sets: [...sets].sort(), images: images.size };
}
