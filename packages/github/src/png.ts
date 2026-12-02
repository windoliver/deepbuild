import { deflateSync, inflateSync } from 'node:zlib';

export interface Box { x: number; y: number; width: number; height: number }
interface Image { width: number; height: number; data: Uint8Array }

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const STRIP = 24;
const MARK = [220, 30, 30, 255];
const CRC_TABLE = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (...parts: Uint8Array[]): number => {
  let c = -1;
  for (const part of parts) for (const b of part) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const paeth = (a: number, b: number, c: number): number => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };

function chunksOf(bytes: Uint8Array): { type: string; data: Buffer }[] {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!b.subarray(0, 8).equals(SIGNATURE)) throw Error('not a PNG');
  const chunks: { type: string; data: Buffer }[] = [];
  for (let at = 8; at + 8 <= b.length;) {
    const length = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    chunks.push({ type, data: b.subarray(at + 8, at + 8 + length) });
    if (type === 'IEND') break;
    at += 12 + length;
  }
  return chunks;
}
const chunk = (type: string, body: Buffer): Buffer => {
  const t = Buffer.from(type, 'latin1');
  const head = Buffer.alloc(4); head.writeUInt32BE(body.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(t, body));
  return Buffer.concat([head, t, body, crc]);
};

function decode(bytes: Uint8Array): Image {
  const chunks = chunksOf(bytes);
  const ihdr = chunks.find((c) => c.type === 'IHDR')?.data;
  if (!ihdr) throw Error('a PNG with no header');
  const width = ihdr.readUInt32BE(0), height = ihdr.readUInt32BE(4), depth = ihdr[8]!, color = ihdr[9]!, interlace = ihdr[12]!;
  if (depth !== 8 || ![2, 3, 6].includes(color) || interlace !== 0) throw Error(`a PNG this reader doesn't decode: depth ${depth}, color type ${color}, interlace ${interlace}`);
  const palette = chunks.find((c) => c.type === 'PLTE')?.data;
  const alpha = chunks.find((c) => c.type === 'tRNS')?.data;
  const channels = color === 6 ? 4 : color === 2 ? 3 : 1;
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const stride = width * channels;
  const out = new Uint8Array(width * height * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0, up = prev[i]!, c = i >= channels ? prev[i - channels]! : 0;
      const x = line[i]!;
      line[i] = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + up : filter === 3 ? x + ((a + up) >> 1) : x + paeth(a, up, c);
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (color === 3) {
        const p = line[x]!;
        out.set([palette?.[p * 3] ?? 0, palette?.[p * 3 + 1] ?? 0, palette?.[p * 3 + 2] ?? 0, alpha && p < alpha.length ? alpha[p]! : 255], o);
      } else {
        const i = x * channels;
        out.set([line[i]!, line[i + 1]!, line[i + 2]!, channels === 4 ? line[i + 3]! : 255], o);
      }
    }
    prev = line;
  }
  return { width, height, data: out };
}

function encode(image: Image, texts: Record<string, string>): Uint8Array {
  const { width, height, data } = image;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const text = Object.entries(texts).map(([key, value]) => chunk('tEXt', Buffer.from(`${key}\0${value}`, 'latin1')));
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), ...text, chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function stripBeside(png: Uint8Array, boxes: readonly Box[], original: string): Uint8Array {
  const image = decode(png);
  const width = image.width + STRIP;
  const data = new Uint8Array(width * image.height * 4).fill(255);
  for (let y = 0; y < image.height; y++) data.set(image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4), y * width * 4);
  for (const b of boxes) {
    for (let y = Math.max(0, b.y); y < Math.min(image.height, b.y + b.height); y++) {
      for (let x = image.width + 4; x < width - 4; x++) data.set(MARK, (y * width + x) * 4);
    }
  }
  return encode({ width, height: image.height, data }, { 'deepbuild-original': original });
}
