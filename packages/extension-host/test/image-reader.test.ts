import { crc32, deflateSync } from 'node:zlib';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import { ImageReader } from '../src/images.js';

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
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

function pngOf(width: number, height: number, colour: number, depth: 8 | 16, samples: Uint8Array, filters: number[]): Buffer {
  const bpp = (CHANNELS[colour]! * depth) / 8;
  const stride = width * bpp;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    const filter = filters[y % filters.length]!;
    raw[y * (stride + 1)] = filter;
    for (let i = 0; i < stride; i++) {
      const at = (y: number, i: number): number => (y < 0 || i < 0 ? 0 : samples[y * stride + i]!);
      raw[y * (stride + 1) + 1 + i] = (at(y, i) - predicted(filter, at(y, i - bpp), at(y - 1, i), at(y - 1, i - bpp)) + 256) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth;
  ihdr[9] = colour;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const answerOf = (...pngs: Buffer[]): Buffer => Buffer.from(JSON.stringify({ created: 1, data: pngs.map((p) => ({ b64_json: p.toString('base64') })) }));
const MAX = 1 << 20;

const picture = fc.record({ width: fc.integer({ min: 2, max: 9 }), height: fc.integer({ min: 2, max: 9 }), colour: fc.constantFrom(0, 2, 4, 6), depth: fc.constantFrom<8 | 16>(8, 16) })
  .chain((p) => fc.record({
    p: fc.constant(p),
    samples: fc.uint8Array({ minLength: p.width * p.height * CHANNELS[p.colour]! * (p.depth / 8), maxLength: p.width * p.height * CHANNELS[p.colour]! * (p.depth / 8) }),
    one: fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 1, maxLength: 9 }),
    other: fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 1, maxLength: 9 }),
  }));

it('reads one picture under every PNG filter as the same pixels, and gives back the bytes it was answered', async () => {
  const reader = new ImageReader();
  await fc.assert(fc.asyncProperty(picture, async ({ p, samples, one, other }) => {
    const [a, b] = [pngOf(p.width, p.height, p.colour, p.depth, samples, one), pngOf(p.width, p.height, p.colour, p.depth, samples, other)];
    const [ra, rb] = [await reader.read(answerOf(a), [p.width, p.height], MAX, false), await reader.read(answerOf(b), [p.width, p.height], MAX, false)];
    if ('refused' in ra) return expect(ra.refused).toMatch(/^flat: /);
    expect(ra).toMatchObject({ png: new Uint8Array(a) });
    expect(rb).toMatchObject({ png: new Uint8Array(b), pixels: (ra as { pixels: string }).pixels });
  }), { numRuns: 200 });
});

it('refuses one flat colour under any filter, and keeps a picture one pixel apart', async () => {
  const reader = new ImageReader();
  await fc.assert(fc.asyncProperty(fc.integer({ min: 2, max: 9 }), fc.integer({ min: 2, max: 9 }), fc.uint8Array({ minLength: 4, maxLength: 4 }), fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 1, maxLength: 9 }), fc.nat(), async (width, height, rgba, filters, at) => {
    const samples = new Uint8Array(width * height * 4).map((_, i) => rgba[i % 4]!);
    expect(await reader.read(answerOf(pngOf(width, height, 6, 8, samples, filters)), [width, height], MAX, false)).toEqual({ refused: expect.stringMatching(/^flat: /) });
    const changed = (at % (width * height)) * 4;
    const sample = samples[changed];
    if (sample === undefined) throw new Error(`sample ${changed} is past the ${width}x${height} picture`);
    samples[changed] = sample ^ 1;
    expect(await reader.read(answerOf(pngOf(width, height, 6, 8, samples, filters)), [width, height], MAX, false)).toHaveProperty('pixels');
  }), { numRuns: 100 });
});

it('names the case of each answer it refuses, and keeps any answer when told to', async () => {
  const reader = new ImageReader();
  const samples = new Uint8Array(4 * 3 * 3).map((_, i) => i * 7);
  const png = pngOf(4, 3, 2, 8, samples, [4]);
  expect(await reader.read(answerOf(png), [3, 4], MAX, false)).toEqual({ refused: expect.stringMatching(/^wrong_size: the picture is 4x3, not the 3x4 asked/) });
  expect(await reader.read(answerOf(png), [4, 3], png.length - 1, false)).toEqual({ refused: expect.stringMatching(/^over_max_bytes: /) });
  expect(await reader.read(answerOf(Buffer.from('GIF89a not a png')), [4, 3], MAX, false)).toEqual({ refused: expect.stringMatching(/^not_png: /) });
  expect(await reader.read(Buffer.from('<html>busy</html>'), [4, 3], MAX, false)).toEqual({ refused: expect.stringMatching(/^not_png: /) });
  expect(await reader.read(answerOf(png, png), [4, 3], MAX, false)).toEqual({ refused: expect.stringMatching(/^count: /) });
  expect(await reader.read(answerOf(Buffer.from('GIF89a not a png')), [4, 3], MAX, true)).toMatchObject({ png: new Uint8Array(Buffer.from('GIF89a not a png')) });
});
