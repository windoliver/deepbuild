import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const PASSES = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  let c = 0xffffffff;
  for (const b of Buffer.concat([head.subarray(4), data])) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([head, data, tail]);
}

function predicted(filter: number, a: number, b: number, c: number): number {
  if (filter === 1) return a;
  if (filter === 2) return b;
  if (filter === 3) return (a + b) >> 1;
  if (filter === 4) {
    const p = a + b - c;
    const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }
  return 0;
}

function encoded(width: number, height: number, rgba: Uint8Array, channels: 3 | 4, filter: number, interlaced: boolean): Buffer {
  const rows: Buffer[] = [];
  for (const [x0, y0, dx, dy] of interlaced ? PASSES : [[0, 0, 1, 1]]) {
    const w = width > x0! ? Math.ceil((width - x0!) / dx!) : 0;
    const h = height > y0! ? Math.ceil((height - y0!) / dy!) : 0;
    if (!w || !h) continue;
    let prev = new Uint8Array(w * channels);
    for (let y = 0; y < h; y++) {
      const raw = new Uint8Array(w * channels);
      for (let x = 0; x < w; x++) for (let k = 0; k < channels; k++) raw[x * channels + k] = rgba[((y0! + y * dy!) * width + x0! + x * dx!) * 4 + k]!;
      const row = Buffer.alloc(raw.length + 1);
      row[0] = filter;
      for (let i = 0; i < raw.length; i++) row[i + 1] = (raw[i]! - predicted(filter, i >= channels ? raw[i - channels]! : 0, prev[i]!, i >= channels ? prev[i - channels]! : 0)) & 0xff;
      rows.push(row);
      prev = raw;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  ihdr[12] = interlaced ? 1 : 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

describe('meshgen decodes 8-bit RGB and RGBA PNGs on its fast path', () => {
  it('both decoders give back every pixel under each row filter, opaque RGB and RGBA, plain and interlaced', async () => {
    const decoders = await Promise.all(['check/image.mjs', 'tool/png.mjs'].map(async (path) => ({ path, decodePng: (await import(new URL(`../packages/jobs/meshgen/${path}`, import.meta.url).href)).decodePng })));
    const [width, height] = [13, 11];
    let seed = 2429;
    const rgba = Uint8Array.from({ length: width * height * 4 }, () => (seed = (seed * 1103515245 + 12345) >>> 0) >>> 24);
    const opaque = rgba.map((v, i) => (i % 4 === 3 ? 255 : v));
    const wrong: string[] = [];
    for (const { path, decodePng } of decoders) {
      for (const channels of [3, 4] as const) for (const interlaced of [false, true]) for (const filter of [0, 1, 2, 3, 4]) {
        const want = channels === 4 ? rgba : opaque;
        const got = decodePng(encoded(width, height, want, channels, filter, interlaced));
        if (!Buffer.from(got.data).equals(Buffer.from(want))) wrong.push(`${path}: ${channels} channels, filter ${filter}${interlaced ? ', interlaced' : ''}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
