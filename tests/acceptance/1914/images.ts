import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

export interface Image { width: number; height: number; rgba: Uint8Array }
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}
export function decodePng(file: Buffer): Image {
  if (!file.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('not a PNG');
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) throw Error(`PNG is depth ${depth}, color type ${color}, interlace ${interlace}, not 8-bit RGB(A)`);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0; const x = line[i]!;
      const v = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : filter === 4 ? x + paeth(a, b, c) : NaN;
      if (Number.isNaN(v)) throw Error(`PNG filter ${filter}`);
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}
export function chunkTypes(file: Buffer): string[] {
  const types: string[] = [];
  for (let at = 8; at + 8 <= file.length; at += 12 + file.readUInt32BE(at)) types.push(file.toString('latin1', at + 4, at + 8));
  return types;
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b: Buffer): number { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}
export function encodePng(w: number, h: number, at: (x: number, y: number) => readonly number[]): Buffer {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(x, y); const o = y * (w * 4 + 1) + 1 + x * 4;
    raw[o] = c[0]!; raw[o + 1] = c[1]!; raw[o + 2] = c[2]!; raw[o + 3] = c[3] ?? 255;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const luma = (im: Image, k: number): number => (13938 * im.rgba[4 * k]! + 46869 * im.rgba[4 * k + 1]! + 4729 * im.rgba[4 * k + 2]! + 32768) >> 16;
export function lumaPsnr(a: Image, b: Image): number {
  if (a.width !== b.width || a.height !== b.height) throw Error(`the images are ${a.width}×${a.height} and ${b.width}×${b.height}`);
  let sum = 0;
  for (let k = 0; k < a.width * a.height; k++) sum += (luma(a, k) - luma(b, k)) ** 2;
  if (sum === 0) return 100;
  return 20 * Math.log10(255 / Math.sqrt(sum / (a.width * a.height)));
}

export const TRANSFER = { 1: 'linear', 2: 'srgb' } as Record<number, string>;
export const PRIMARIES = { 0: 'unspecified', 1: 'bt709' } as Record<number, string>;
export interface Dfd { transfer: string; primaries: string; width: number; height: number; levels: number }
export function dfdOf(ktx2: Buffer): Dfd {
  const magic = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!ktx2.subarray(0, 12).equals(magic)) throw Error(`not a KTX2 file (it starts ${ktx2.subarray(0, 12).toString('hex')})`);
  const block = ktx2.readUInt32LE(48) + 4;
  return {
    transfer: TRANSFER[ktx2[block + 10]!] ?? `transfer ${ktx2[block + 10]}`,
    primaries: PRIMARIES[ktx2[block + 9]!] ?? `primaries ${ktx2[block + 9]}`,
    width: ktx2.readUInt32LE(20), height: ktx2.readUInt32LE(24), levels: ktx2.readUInt32LE(40),
  };
}

const KTX = fileURLToPath(new URL('../../../packages/jobs/engine/check/ktx.cjs', import.meta.url));
export interface KtxRun { code: number; out: string; files: Record<string, Buffer> }
export async function ktx(args: string[], given: Record<string, Buffer>, read: string[] = []): Promise<KtxRun> {
  let out = '';
  const factory = createRequire(import.meta.url)(KTX) as (o: object) => Promise<{ FS: { writeFile(p: string, b: Uint8Array): void; readFile(p: string): Uint8Array }; callMain(a: string[]): number }>;
  const m = await factory({ print: (s: string) => (out += `${s}\n`), printErr: (s: string) => (out += `${s}\n`) });
  for (const [path, bytes] of Object.entries(given)) m.FS.writeFile(path, bytes);
  const code = m.callMain(args);
  const files = code === 0 ? Object.fromEntries(read.map((p) => [p, Buffer.from(m.FS.readFile(p))])) : {};
  return { code, out, files };
}
export async function validateGltf(ktx2: Buffer): Promise<KtxRun> {
  return ktx(['validate', '--gltf-basisu', '/a.ktx2'], { '/a.ktx2': ktx2 });
}
export async function decodeLevel0(ktx2: Buffer): Promise<Image> {
  const ran = await ktx(['extract', '--level', '0', '--transcode', 'rgba8', '/a.ktx2', '/a.png'], { '/a.ktx2': ktx2 }, ['/a.png']);
  if (ran.code !== 0) throw Error(`ktx extract --level 0 --transcode rgba8 exits ${ran.code}: ${ran.out.slice(0, 1500)}`);
  return decodePng(ran.files['/a.png']!);
}
