import { deflateSync, inflateSync } from 'node:zlib';

export interface Image { width: number; height: number; data: Uint8Array }

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC_TABLE = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (...parts: Uint8Array[]): number => {
  let c = -1;
  for (const part of parts) for (const b of part) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const paeth = (a: number, b: number, c: number): number => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };

interface Chunk { type: string; data: Buffer }
function chunksOf(bytes: Uint8Array): Chunk[] {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!b.subarray(0, 8).equals(SIGNATURE)) throw Error('not a PNG');
  const chunks: Chunk[] = [];
  for (let at = 8; at < b.length;) {
    const length = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    chunks.push({ type, data: b.subarray(at + 8, at + 8 + length) });
    if (type === 'IEND') break;
    at += 12 + length;
  }
  return chunks;
}
const chunkBytes = (type: string, body: Buffer): Buffer => {
  const t = Buffer.from(type, 'latin1');
  const head = Buffer.alloc(4); head.writeUInt32BE(body.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(t, body));
  return Buffer.concat([head, t, body, crc]);
};

export function decodePng(bytes: Uint8Array): Image {
  const chunks = chunksOf(bytes);
  const ihdr = chunks.find((c) => c.type === 'IHDR')!.data;
  const width = ihdr.readUInt32BE(0), height = ihdr.readUInt32BE(4), depth = ihdr[8]!, color = ihdr[9]!, interlace = ihdr[12]!;
  const palette = chunks.find((c) => c.type === 'PLTE')?.data;
  const alpha = chunks.find((c) => c.type === 'tRNS')?.data;
  if (depth !== 8 || ![2, 3, 6].includes(color) || interlace !== 0) throw Error(`a PNG this suite doesn't decode: depth ${depth}, color type ${color}, interlace ${interlace}`);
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
        out[o] = palette![p * 3]!; out[o + 1] = palette![p * 3 + 1]!; out[o + 2] = palette![p * 3 + 2]!; out[o + 3] = alpha && p < alpha.length ? alpha[p]! : 255;
      } else {
        const i = x * channels;
        out[o] = line[i]!; out[o + 1] = line[i + 1]!; out[o + 2] = line[i + 2]!; out[o + 3] = channels === 4 ? line[i + 3]! : 255;
      }
    }
    prev = line;
  }
  return { width, height, data: out };
}

export function encodePng(image: Image): Uint8Array {
  const { width, height, data } = image;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunkBytes('IHDR', ihdr), chunkBytes('IDAT', deflateSync(raw)), chunkBytes('IEND', Buffer.alloc(0))]);
}

export function textsOf(bytes: Uint8Array): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const c of chunksOf(bytes)) {
    const zero = c.data.indexOf(0);
    if (zero < 0) continue;
    const key = c.data.toString('latin1', 0, zero);
    if (c.type === 'tEXt') texts[key] = c.data.toString('latin1', zero + 1);
    else if (c.type === 'zTXt') texts[key] = inflateSync(c.data.subarray(zero + 2)).toString('latin1');
    else if (c.type === 'iTXt') {
      const compressed = c.data[zero + 1] === 1;
      let at = c.data.indexOf(0, zero + 3);
      at = c.data.indexOf(0, at + 1);
      const text = c.data.subarray(at + 1);
      texts[key] = (compressed ? inflateSync(text) : text).toString('utf8');
    }
  }
  return texts;
}

export function withText(bytes: Uint8Array, key: string, value: string): Uint8Array {
  const kept = chunksOf(bytes).filter((c) => !(['tEXt', 'zTXt', 'iTXt'].includes(c.type) && c.data.toString('latin1', 0, c.data.indexOf(0)) === key));
  const text = Buffer.concat([Buffer.from(key, 'latin1'), Buffer.from([0]), Buffer.from(value, 'latin1')]);
  const at = kept.findIndex((c) => c.type === 'IEND');
  kept.splice(at, 0, { type: 'tEXt', data: text });
  return Buffer.concat([SIGNATURE, ...kept.map((c) => chunkBytes(c.type, c.data))]);
}

export function appFrame(width: number, height: number, seed: number): Image {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = (y * width + x) * 4;
    const band = Math.floor(y / 40) % 3;
    data[o] = (x * 7 + seed * 31 + band * 60) & 0xff;
    data[o + 1] = (y * 5 + seed * 17) & 0xff;
    data[o + 2] = ((x ^ y) + seed * 3) & 0xff;
    data[o + 3] = 255;
  }
  return { width, height, data };
}
