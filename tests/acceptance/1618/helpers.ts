import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { expect } from 'vitest';

export type Json = { [key: string]: any };

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const STUDIO = join(REPO, 'packs', 'studio-1.0.0');
export const KIND = 'material.plausible';
export const SIZE = 64;

export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
export const show = (v: unknown, n = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

type CheckFn = (spec: unknown) => Promise<unknown>;
let registered: Promise<Record<string, CheckFn> | string> | undefined;
async function registerOnce(): Promise<Record<string, CheckFn> | string> {
  const checks: Record<string, CheckFn> = {};
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerCheck') return async (n: unknown, fn: unknown) => { if (typeof fn === 'function') checks[String(n)] = fn as CheckFn; };
      return async () => undefined;
    },
  });
  try {
    const plugin = (await import(pathToFileURL(join(ASSET_TOOLS, 'index.ts')).href)) as { default?: (d: unknown) => Promise<void> };
    await plugin.default?.(deep);
  } catch (e) {
    return `packages/jobs/asset-tools/index.ts couldn't register its kinds: ${message(e)}`;
  }
  return checks;
}

export interface Verdict { outcome: unknown; messages: string[]; readings: string[]; raw: unknown }
export async function plausible(spec: Json): Promise<Verdict> {
  const checks = await (registered ??= registerOnce());
  expect(typeof checks === 'string' ? checks : '', 'the asset-tools plug-in registers its check kinds').toBe('');
  const all = checks as Record<string, CheckFn>;
  expect(Object.keys(all), `the asset-tools plug-in registers the check kind ${KIND}`).toContain(KIND);
  const raw = await all[KIND]!({ kind: KIND, ...spec });
  const r = isObj(raw) ? raw : {};
  const failures = Array.isArray(r['failures']) ? (r['failures'] as unknown[]) : [];
  const messages = failures.map((f) => (isObj(f) ? String(f['message'] ?? '') : String(f)));
  const rd = r['readings'];
  const readings = Array.isArray(rd) ? rd.map((x) => (typeof x === 'string' ? x : show(x, 4000)))
    : isObj(rd) ? Object.entries(rd).map(([k, v]) => `${k}: ${show(v, 4000)}`) : [];
  return { outcome: r['outcome'], messages, readings, raw };
}

export const naming = (lines: string[], ...parts: RegExp[]): string[] => lines.filter((l) => parts.every((p) => p.test(l)));
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const word = (w: string): RegExp => new RegExp(`(?<![A-Za-z0-9_])${esc(w)}(?![A-Za-z0-9_])`);
export const baseMap = (image: string): RegExp => new RegExp(`base_?colou?r|baseColorTexture|${esc(image)}`, 'i');
export const metallicMap = (image: string): RegExp => new RegExp(`metallic_?roughness|${esc(image)}`, 'i');

export function expectFails(v: Verdict, what: string, ...parts: RegExp[]): void {
  expect(v.outcome, `${what} fails ${KIND}: ${show(v.raw)}`).toBe('failed');
  expect(naming(v.messages, ...parts), `${what}: a failure names ${parts.map(String).join(', ')}: ${v.messages.join(' | ') || 'no failure'}`).not.toEqual([]);
}
export function expectPasses(v: Verdict, what: string): void {
  expect({ outcome: v.outcome, failures: v.messages }, `${what} passes ${KIND}: ${show(v.raw)}`).toEqual({ outcome: 'passed', failures: [] });
}

export const srgbByte = (linear: number): number => {
  const c = linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(255 * c)));
};
export const linearByte = (v: number): number => Math.max(0, Math.min(255, Math.round(255 * v)));

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Buffer): number => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer): Buffer => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
export type Texel = (x: number, y: number) => [number, number, number, number];
export function png(texel: Texel, w = SIZE, h = SIZE): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    for (let x = 0; x < w; x++) raw.set(texel(x, y), y * (1 + w * 4) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export const greyBase = (linear: (x: number, y: number) => number): Buffer => png((x, y) => { const s = srgbByte(linear(x, y)); return [s, s, s, 255]; });
export const metalMap = (metal: (x: number, y: number) => number): Buffer => png((x, y) => [255, 128, linearByte(metal(x, y)), 255]);

export interface MaterialSpec {
  name: string;
  base?: [number, number, number, number];
  metallic?: number;
  roughness?: number;
  ior?: number;
  baseMap?: { name: string; png: Buffer };
  metallicMap?: { name: string; png: Buffer };
}
const pad4 = (b: Buffer, fill: number): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);
export function quadGlb(m: MaterialSpec): Buffer {
  const pos = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]).buffer);
  const nrm = Buffer.from(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]).buffer);
  const uv = Buffer.from(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]).buffer);
  const idx = pad4(Buffer.from(new Uint16Array([0, 1, 2, 0, 2, 3]).buffer), 0);
  const parts: Buffer[] = [pos, nrm, uv, idx];
  const views: Json[] = [];
  let offset = 0;
  const view = (b: Buffer, length: number, target?: number): number => {
    views.push({ buffer: 0, byteOffset: offset, byteLength: length, ...(target ? { target } : {}) });
    offset += b.length;
    return views.length - 1;
  };
  view(pos, pos.length, 34962); view(nrm, nrm.length, 34962); view(uv, uv.length, 34962); view(idx, 12, 34963);
  const images: Json[] = [];
  const textures: Json[] = [];
  const addImage = (img: { name: string; png: Buffer }): number => {
    const padded = pad4(img.png, 0);
    parts.push(padded);
    const v = view(padded, img.png.length);
    images.push({ name: img.name, mimeType: 'image/png', bufferView: v });
    textures.push({ name: img.name, source: images.length - 1, sampler: 0 });
    return textures.length - 1;
  };
  const pbr: Json = { baseColorFactor: m.base ?? [1, 1, 1, 1], metallicFactor: m.metallic ?? 0, roughnessFactor: m.roughness ?? 0.5 };
  if (m.baseMap) pbr['baseColorTexture'] = { index: addImage(m.baseMap) };
  if (m.metallicMap) pbr['metallicRoughnessTexture'] = { index: addImage(m.metallicMap) };
  const material: Json = { name: m.name, pbrMetallicRoughness: pbr };
  if (m.ior !== undefined) material['extensions'] = { KHR_materials_ior: { ior: m.ior } };
  const bin = Buffer.concat(parts);
  const gltf: Json = {
    asset: { version: '2.0', generator: 'deepbuild #1618 acceptance fixture' },
    ...(m.ior !== undefined ? { extensionsUsed: ['KHR_materials_ior'] } : {}),
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'quad', mesh: 0 }],
    meshes: [{ name: 'quad', primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
    materials: [material],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: views, buffers: [{ byteLength: bin.length }],
    ...(images.length ? { images, textures, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] } : {}),
  };
  const json = pad4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jh, json, bh, bin]);
}
export const meshSpec = (glb: Buffer, extra: Json = {}): Json => ({ mesh: glb.toString('base64'), ...extra });

export const CHARCOAL = (): Buffer => quadGlb({ name: 'charcoal', baseMap: { name: 'charcoal_albedo', png: greyBase(() => 0.005) } });

export interface Presets { file: string; materials: Record<string, Json> }
export function studioPresets(dir = STUDIO): Presets {
  const file = join(dir, 'pack.json');
  expect(existsSync(file), `studio@1 ships its pack manifest ${file}`).toBe(true);
  const manifest = JSON.parse(readFileSync(file, 'utf8')) as Json;
  const raw = manifest['materials'];
  expect(isObj(raw), `studio@1's pack.json holds materials: {name → material}: ${show(Object.keys(manifest))}`).toBe(true);
  const materials: Record<string, Json> = {};
  for (const [name, v] of Object.entries(raw as Json)) materials[name] = typeof v === 'string' ? JSON.parse(readFileSync(join(dir, v), 'utf8')) as Json : v as Json;
  expect(Object.keys(materials).length, 'studio@1 holds its measured material presets').toBeGreaterThan(0);
  return { file, materials };
}
export const metallicOf = (m: Json): number => (typeof m['metallic'] === 'number' ? m['metallic'] : 0);
export const SNOW = 'planted_snow_1618';
export function plantedSnow(materials: Record<string, Json>): Json {
  const dielectric = Object.entries(materials).find(([, m]) => metallicOf(m) < 0.5 && !(typeof m['transmission'] === 'number' && m['transmission'] > 0));
  expect(dielectric, 'studio@1 holds a non-metal, opaque preset to plant from').toBeDefined();
  return { ...dielectric![1], base_color: [0.98, 0.98, 0.98, 1] };
}

export function stylizedLook(pbr: 'stylized' | 'physical', id: string): { id: string; bytes: Buffer; sha: string } {
  const look = JSON.parse(readFileSync(join(STUDIO, 'looks', 'physical_neutral.json'), 'utf8')) as Json;
  const bytes = Buffer.from(JSON.stringify({ ...look, id, pbr }), 'utf8');
  return { id, bytes, sha: sha256(bytes) };
}
