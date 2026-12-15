import { crc32, deflateSync, inflateSync } from 'node:zlib';

export interface Pixels { width: number; height: number; depth: 8 | 16; rgba: Uint16Array }

export function pixelsOf(width: number, height: number, depth: 8 | 16, at: (x: number, y: number) => [number, number, number]): Pixels {
  const rgba = new Uint16Array(width * height * 4);
  const max = depth === 16 ? 65535 : 255;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) rgba.set([...at(x, y), max], (y * width + x) * 4);
  return { width, height, depth, rgba };
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const isPng = (bytes: Uint8Array): boolean => Buffer.from(bytes.subarray(0, 8)).equals(PNG_SIGNATURE);

export function encodePngRgb(p: Pixels): Buffer {
  const bytesPerSample = p.depth / 8;
  const row = p.width * 3 * bytesPerSample;
  const raw = Buffer.alloc(p.height * (row + 1));
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) for (let c = 0; c < 3; c++) {
    const at = y * (row + 1) + 1 + (x * 3 + c) * bytesPerSample;
    const v = p.rgba[(y * p.width + x) * 4 + c]!;
    if (p.depth === 16) raw.writeUInt16BE(v, at); else raw[at] = v;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(p.width, 0);
  ihdr.writeUInt32BE(p.height, 4);
  ihdr[8] = p.depth;
  ihdr[9] = 2;
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(bytes: Uint8Array): Pixels {
  const b = Buffer.from(bytes);
  if (!isPng(b)) throw Error('the image is not a PNG: its first bytes are not the PNG signature');
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  let palette = Buffer.alloc(0);
  let alphas = Buffer.alloc(0);
  const idat: Buffer[] = [];
  for (let at = 8; at + 8 <= b.length;) {
    const length = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    const data = b.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]!; colorType = data[9]!; interlace = data[12]!; }
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') alphas = data;
    else if (type === 'IDAT') idat.push(data);
    at += 12 + length;
  }
  if (interlace !== 0) throw Error('the PNG is interlaced, which this reader does not decode');
  const channels = CHANNELS[colorType];
  if (!channels) throw Error(`the PNG has color type ${colorType}, which PNG does not name`);
  const raw = inflateSync(Buffer.concat(idat));
  const bitsPerPixel = channels * bitDepth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const step = Math.max(1, bitsPerPixel / 8);
  const rows = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i]!;
      const a = i >= step ? rows[y * stride + i - step]! : 0;
      const up = y > 0 ? rows[(y - 1) * stride + i]! : 0;
      const c = y > 0 && i >= step ? rows[(y - 1) * stride + i - step]! : 0;
      const predicted = [0, a, up, (a + up) >> 1, paeth(a, up, c)][filter];
      if (predicted === undefined) throw Error(`the PNG has row filter ${filter}, which PNG does not name`);
      rows[y * stride + i] = (x + predicted) & 0xff;
    }
  }
  const sample = (y: number, index: number): number => {
    if (bitDepth === 16) return rows.readUInt16BE(y * stride + index * 2);
    if (bitDepth === 8) return rows[y * stride + index]!;
    const bit = index * bitDepth;
    return (rows[y * stride + (bit >> 3)]! >> (8 - bitDepth - (bit & 7))) & ((1 << bitDepth) - 1);
  };
  const depth: 8 | 16 = bitDepth === 16 ? 16 : 8;
  const max = depth === 16 ? 65535 : 255;
  const widen = (v: number) => (colorType === 3 || bitDepth >= 8 ? v : Math.round((v * 255) / ((1 << bitDepth) - 1)));
  const rgba = new Uint16Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const s = (c: number) => sample(y, x * channels + c);
    const at = (y * width + x) * 4;
    if (colorType === 3) { const i = s(0); rgba.set([palette[i * 3]!, palette[i * 3 + 1]!, palette[i * 3 + 2]!, i < alphas.length ? alphas[i]! : 255], at); }
    else if (colorType === 0) { const g = widen(s(0)); rgba.set([g, g, g, max], at); }
    else if (colorType === 4) rgba.set([s(0), s(0), s(0), s(1)], at);
    else if (colorType === 2) rgba.set([s(0), s(1), s(2), max], at);
    else rgba.set([s(0), s(1), s(2), s(3)], at);
  }
  return { width, height, depth, rgba };
}

export function firstDifference(got: Pixels, want: Pixels): string | undefined {
  if (got.width !== want.width || got.height !== want.height) return `it is ${got.width} × ${got.height}, not ${want.width} × ${want.height}`;
  if (got.depth !== want.depth) return `it holds ${got.depth}-bit samples, not ${want.depth}-bit`;
  for (let i = 0; i < want.rgba.length; i++) if (got.rgba[i] !== want.rgba[i]) {
    const pixel = Math.floor(i / 4);
    return `pixel (${pixel % want.width}, ${Math.floor(pixel / want.width)}) channel ${'RGBA'[i % 4]} is ${got.rgba[i]}, not ${want.rgba[i]}`;
  }
  return undefined;
}

export function encodeTga(p: Pixels): Buffer {
  const header = Buffer.alloc(18);
  header[2] = 2;
  header.writeUInt16LE(p.width, 12);
  header.writeUInt16LE(p.height, 14);
  header[16] = 24;
  const body = Buffer.alloc(p.width * p.height * 3);
  for (let row = 0; row < p.height; row++) for (let x = 0; x < p.width; x++) {
    const from = ((p.height - 1 - row) * p.width + x) * 4;
    body.set([p.rgba[from + 2]!, p.rgba[from + 1]!, p.rgba[from]!], (row * p.width + x) * 3);
  }
  return Buffer.concat([header, body]);
}

const TIFF_TAGS = { width: 256, height: 257, bits: 258, compression: 259, photometric: 262, stripOffsets: 273, samples: 277, rowsPerStrip: 278, stripBytes: 279, planar: 284 };
export function encodeTiff16(p: Pixels): Buffer {
  const pixelBytes = p.width * p.height * 6;
  const entries: [number, number, number, number][] = [
    [TIFF_TAGS.width, 4, 1, p.width], [TIFF_TAGS.height, 4, 1, p.height], [TIFF_TAGS.bits, 3, 3, 8], [TIFF_TAGS.compression, 3, 1, 1],
    [TIFF_TAGS.photometric, 3, 1, 2], [TIFF_TAGS.stripOffsets, 4, 1, 0], [TIFF_TAGS.samples, 3, 1, 3], [TIFF_TAGS.rowsPerStrip, 4, 1, p.height],
    [TIFF_TAGS.stripBytes, 4, 1, pixelBytes], [TIFF_TAGS.planar, 3, 1, 1],
  ];
  const ifdAt = 14;
  const ifd = Buffer.alloc(2 + entries.length * 12 + 4);
  ifd.writeUInt16LE(entries.length, 0);
  entries.forEach(([tag, type, count, value], i) => {
    const at = 2 + i * 12;
    ifd.writeUInt16LE(tag, at);
    ifd.writeUInt16LE(type, at + 2);
    ifd.writeUInt32LE(count, at + 4);
    if (tag === TIFF_TAGS.stripOffsets) ifd.writeUInt32LE(ifdAt + ifd.length, at + 8);
    else if (type === 3 && count === 1) ifd.writeUInt16LE(value, at + 8);
    else ifd.writeUInt32LE(value, at + 8);
  });
  const header = Buffer.alloc(ifdAt);
  header.write('II', 0, 'latin1');
  header.writeUInt16LE(42, 2);
  header.writeUInt32LE(ifdAt, 4);
  [16, 16, 16].forEach((v, i) => header.writeUInt16LE(v, 8 + i * 2));
  const body = Buffer.alloc(pixelBytes);
  for (let i = 0; i < p.width * p.height; i++) for (let c = 0; c < 3; c++) body.writeUInt16LE(p.rgba[i * 4 + c]!, (i * 3 + c) * 2);
  return Buffer.concat([header, ifd, body]);
}

export function decodeTiff16(bytes: Uint8Array): Pixels {
  const b = Buffer.from(bytes);
  const ifdAt = b.readUInt32LE(4);
  const tags = new Map<number, number>();
  for (let i = 0; i < b.readUInt16LE(ifdAt); i++) {
    const at = ifdAt + 2 + i * 12;
    const type = b.readUInt16LE(at + 2);
    tags.set(b.readUInt16LE(at), type === 3 && b.readUInt32LE(at + 4) === 1 ? b.readUInt16LE(at + 8) : b.readUInt32LE(at + 8));
  }
  const width = tags.get(TIFF_TAGS.width)!;
  const height = tags.get(TIFF_TAGS.height)!;
  const start = tags.get(TIFF_TAGS.stripOffsets)!;
  return pixelsOf(width, height, 16, (x, y) => [0, 1, 2].map((c) => b.readUInt16LE(start + ((y * width + x) * 3 + c) * 2)) as [number, number, number]);
}

export function truncatedTo8Bits(p: Pixels): Pixels {
  return { width: p.width, height: p.height, depth: 8, rgba: p.rgba.map((v) => v >> 8) };
}
