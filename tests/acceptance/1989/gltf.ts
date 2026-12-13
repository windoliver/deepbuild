import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

export type Json = { [key: string]: any };
export interface Glb { json: Json; bin: Buffer }

const pad4 = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
export function writeGlb(json: Json, bin: Buffer): Buffer {
  const body = pad4(bin, 0);
  const text = pad4(Buffer.from(JSON.stringify({ ...json, buffers: [{ byteLength: body.length }] })), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + 8 + body.length, 8);
  const chunk = (type: number, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
  return Buffer.concat([header, chunk(0x4e4f534a, text), chunk(0x004e4942, body)]);
}

export function readGlb(bytes: Buffer): Glb {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67) throw Error('not a binary glTF file');
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Json;
  const binAt = 20 + jsonLength;
  const bin = binAt + 8 <= bytes.length ? bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt)) : Buffer.alloc(0);
  return { json, bin };
}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const SIZES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function readComponent(view: Buffer, at: number, type: number, normalized: boolean): number {
  switch (type) {
    case 5120: return normalized ? Math.max(view.readInt8(at) / 127, -1) : view.readInt8(at);
    case 5121: return normalized ? view.readUInt8(at) / 255 : view.readUInt8(at);
    case 5122: return normalized ? Math.max(view.readInt16LE(at) / 32767, -1) : view.readInt16LE(at);
    case 5123: return normalized ? view.readUInt16LE(at) / 65535 : view.readUInt16LE(at);
    case 5125: return view.readUInt32LE(at);
    case 5126: return view.readFloatLE(at);
    default: throw Error(`accessor componentType ${type} isn't one glTF names`);
  }
}
export function accessor(g: Glb, index: number): number[] {
  const a = g.json.accessors?.[index];
  if (!a) throw Error(`no accessor ${index}`);
  const components = COMPONENTS[a.type]!;
  const values = new Array<number>(a.count * components).fill(0);
  if (typeof a.bufferView !== 'number') return values;
  const v = g.json.bufferViews[a.bufferView];
  const size = SIZES[a.componentType]!;
  const stride = v.byteStride ?? components * size;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  for (let e = 0; e < a.count; e++) for (let c = 0; c < components; c++) values[e * components + c] = readComponent(g.bin, base + e * stride + c * size, a.componentType, a.normalized === true);
  return values;
}

export interface Image { width: number; height: number; rgba: Float64Array }
function pngChunk(type: string, body: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), body]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}
export function solidRgbPng(size: number, rgb: [number, number, number]): Buffer {
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3).map((_, i) => rgb[i % 3]!)]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))), pngChunk('IEND', Buffer.alloc(0))]);
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
export function decodePng(png: Buffer): Image {
  if (!png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('the map is not a PNG');
  let at = 8;
  let ihdr: Buffer | undefined;
  let palette: Buffer = Buffer.alloc(0);
  let alphas: Buffer = Buffer.alloc(0);
  const idat: Buffer[] = [];
  while (at < png.length) {
    const length = png.readUInt32BE(at);
    const type = png.toString('ascii', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') ihdr = body;
    else if (type === 'PLTE') palette = body;
    else if (type === 'tRNS') alphas = body;
    else if (type === 'IDAT') idat.push(body);
    at += 12 + length;
  }
  if (!ihdr) throw Error('the PNG has no IHDR');
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const depth = ihdr[8]!;
  const colorType = ihdr[9]!;
  if (ihdr[12] !== 0) throw Error('an interlaced PNG is not read here');
  if (depth !== 8 && depth !== 16) throw Error(`a PNG of bit depth ${depth} is not read here`);
  const channels = CHANNELS[colorType]!;
  const bpp = channels * (depth / 8);
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x]!;
      const left = x >= bpp ? pixels[y * stride + x - bpp]! : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x]! : 0;
      const corner = x >= bpp && y > 0 ? pixels[(y - 1) * stride + x - bpp]! : 0;
      const p = left + up - corner;
      const paeth = Math.abs(p - left) <= Math.abs(p - up) && Math.abs(p - left) <= Math.abs(p - corner) ? left : Math.abs(p - up) <= Math.abs(p - corner) ? up : corner;
      const predicted = [0, left, up, (left + up) >> 1, paeth][filter]!;
      pixels[y * stride + x] = (v + predicted) & 0xff;
    }
  }
  const rgba = new Float64Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const sample = (c: number) => (depth === 16 ? pixels.readUInt16BE(i * bpp + c * 2) / 257 : pixels[i * bpp + c]!);
    let px: number[];
    if (colorType === 0) px = [sample(0), sample(0), sample(0), 255];
    else if (colorType === 4) px = [sample(0), sample(0), sample(0), sample(1)];
    else if (colorType === 2) px = [sample(0), sample(1), sample(2), 255];
    else if (colorType === 6) px = [sample(0), sample(1), sample(2), sample(3)];
    else { const k = pixels[i]!; px = [palette[k * 3]!, palette[k * 3 + 1]!, palette[k * 3 + 2]!, k < alphas.length ? alphas[k]! : 255]; }
    rgba.set(px, i * 4);
  }
  return { width, height, rgba };
}

export const srgbToLinear = (s: number): number => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
export const linearToSrgb = (l: number): number => (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);

function textureImage(g: Glb, binding: Json | undefined, what: string): Image {
  if (!binding) throw Error(`the material has no ${what}`);
  if ((binding.texCoord ?? 0) !== 0) throw Error(`the ${what} reads TEXCOORD_${binding.texCoord}, not uv0`);
  const image = g.json.images?.[g.json.textures?.[binding.index]?.source];
  if (typeof image?.bufferView !== 'number') throw Error(`the ${what}'s image is not in the .glb's binary chunk`);
  const view = g.json.bufferViews[image.bufferView];
  return decodePng(Buffer.from(g.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)));
}
function texel(image: Image, u: number, v: number): number[] {
  const wrap = (t: number) => t - Math.floor(t);
  const x = Math.min(image.width - 1, Math.floor(wrap(u) * image.width));
  const y = Math.min(image.height - 1, Math.floor(wrap(v) * image.height));
  const at = (y * image.width + x) * 4;
  return [...image.rgba.subarray(at, at + 4)];
}

export interface Reading { primitive: string; uv: [number, number]; baseColor: number[]; roughness: number }
export function readMaterialAtTriangleCentres(g: Glb): Reading[] {
  const out: Reading[] = [];
  (g.json.meshes ?? []).forEach((mesh: Json, m: number) => (mesh.primitives as Json[]).forEach((p, k) => {
    const where = `mesh ${m} primitive ${k}`;
    const material = g.json.materials?.[p.material];
    if (!material) throw Error(`${where} has no material`);
    const pbr = material.pbrMetallicRoughness ?? {};
    const base = textureImage(g, pbr.baseColorTexture, 'base color texture');
    const mr = textureImage(g, pbr.metallicRoughnessTexture, 'metallic-roughness texture');
    const factor: number[] = pbr.baseColorFactor ?? [1, 1, 1, 1];
    const roughnessFactor: number = pbr.roughnessFactor ?? 1;
    if (typeof p.attributes.TEXCOORD_0 !== 'number') throw Error(`${where} has no TEXCOORD_0`);
    const uv = accessor(g, p.attributes.TEXCOORD_0);
    const indices = typeof p.indices === 'number' ? accessor(g, p.indices) : Array.from({ length: uv.length / 2 }, (_, i) => i);
    for (let t = 0; t + 2 < indices.length; t += 3) {
      const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
      const u = corners.reduce((s, i) => s + uv[i * 2]!, 0) / 3;
      const v = corners.reduce((s, i) => s + uv[i * 2 + 1]!, 0) / 3;
      const color = texel(base, u, v);
      out.push({
        primitive: where,
        uv: [u, v],
        baseColor: [0, 1, 2].map((c) => srgbToLinear(color[c]! / 255) * factor[c]!),
        roughness: (texel(mr, u, v)[1]! / 255) * roughnessFactor,
      });
    }
  }));
  return out;
}

const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
let validator: Promise<any> | undefined;
async function loadValidator(): Promise<any> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR.version}`);
  const tgz = join(dir, 'validator.tgz');
  const integrity = (b: Buffer) => `sha512-${createHash('sha512').update(b).digest('base64')}`;
  if (!existsSync(tgz) || integrity(readFileSync(tgz)) !== VALIDATOR.integrity) {
    let bytes: Buffer;
    try {
      const res = await fetch(`https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR.version}.tgz`);
      bytes = Buffer.from(await res.arrayBuffer());
    } catch (e) { throw Error(`BLOCKED: the Khronos glTF Validator ${VALIDATOR.version} couldn't be fetched from npm: ${e instanceof Error ? e.message : String(e)}`); }
    if (integrity(bytes) !== VALIDATOR.integrity) throw Error(`BLOCKED: the fetched gltf-validator ${VALIDATOR.version} isn't ${VALIDATOR.integrity}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(tgz, bytes);
  }
  const entry = join(dir, 'package', 'index.js');
  if (!existsSync(entry)) {
    const tar = spawnSync('tar', ['-xzf', tgz, '-C', dir], { encoding: 'utf8' });
    if (tar.status !== 0) throw Error(`BLOCKED: the validator's package didn't unpack: ${tar.stderr}`);
  }
  return createRequire(import.meta.url)(entry);
}

export async function validatorErrors(bytes: Buffer): Promise<Json[]> {
  validator ??= loadValidator();
  const v = await validator;
  const report = await v.validateBytes(new Uint8Array(bytes), { maxIssues: 0, writeTimestamp: false, format: 'glb' });
  return (report.issues.messages as Json[]).filter((m) => m.severity === 0);
}
