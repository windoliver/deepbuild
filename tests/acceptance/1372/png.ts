import { inflateSync } from 'node:zlib';

export interface Png { width: number; height: number; phys: { x: number; y: number; unit: number } | null; rgba: Uint8Array }

const SIGNATURE = '89504e470d0a1a0a';

export function chunksOf(file: Buffer): { type: string; body: Buffer }[] {
  if (file.length < 8 || file.subarray(0, 8).toString('hex') !== SIGNATURE) throw Error('not a PNG: its first eight bytes are not the PNG signature');
  const out: { type: string; body: Buffer }[] = [];
  for (let at = 8; at + 8 <= file.length;) {
    const n = file.readUInt32BE(at);
    out.push({ type: file.toString('latin1', at + 4, at + 8), body: file.subarray(at + 8, at + 8 + n) });
    at += 12 + n;
  }
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function readPng(file: Buffer): Png {
  const chunks = chunksOf(file);
  const head = chunks.find((c) => c.type === 'IHDR');
  if (!head) throw Error('the PNG has no IHDR');
  const width = head.body.readUInt32BE(0);
  const height = head.body.readUInt32BE(4);
  const [depth, color, , , interlace] = [head.body[8]!, head.body[9]!, head.body[10]!, head.body[11]!, head.body[12]!];
  if (depth !== 8) throw Error(`the PNG has ${depth} bits a sample; this reader reads 8`);
  if (interlace !== 0) throw Error('the PNG is interlaced; this reader reads non-interlaced PNGs');
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[color];
  if (!channels) throw Error(`the PNG has color type ${color}`);
  const physChunk = chunks.find((c) => c.type === 'pHYs');
  const phys = physChunk && physChunk.body.length === 9 ? { x: physChunk.body.readUInt32BE(0), y: physChunk.body.readUInt32BE(4), unit: physChunk.body[8]! } : null;
  const palette = chunks.find((c) => c.type === 'PLTE')?.body;
  const alphas = chunks.find((c) => c.type === 'tRNS')?.body;
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.body)));
  const stride = width * channels;
  const rgba = new Uint8Array(width * height * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = Uint8Array.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0;
      const b = prev[i]!;
      const c = i >= channels ? prev[i - channels]! : 0;
      const add = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
      line[i] = (line[i]! + add) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const s = x * channels;
      if (color === 0) rgba.set([line[s]!, line[s]!, line[s]!, 255], o);
      else if (color === 4) rgba.set([line[s]!, line[s]!, line[s]!, line[s + 1]!], o);
      else if (color === 2) rgba.set([line[s]!, line[s + 1]!, line[s + 2]!, 255], o);
      else if (color === 6) rgba.set([line[s]!, line[s + 1]!, line[s + 2]!, line[s + 3]!], o);
      else {
        const k = line[s]!;
        rgba.set([palette?.[k * 3] ?? 0, palette?.[k * 3 + 1] ?? 0, palette?.[k * 3 + 2] ?? 0, alphas?.[k] ?? 255], o);
      }
    }
    prev = line;
  }
  return { width, height, phys, rgba };
}

export function pngSize(file: Buffer): [number, number] {
  const head = chunksOf(file).find((c) => c.type === 'IHDR');
  if (!head) throw Error('the PNG has no IHDR');
  return [head.body.readUInt32BE(0), head.body.readUInt32BE(4)];
}

export function rgbAt(png: Png, x: number, y: number): [number, number, number] {
  const o = (y * png.width + x) * 4;
  const a = png.rgba[o + 3]! / 255;
  const over = (v: number): number => v * a + 255 * (1 - a);
  return [over(png.rgba[o]!), over(png.rgba[o + 1]!), over(png.rgba[o + 2]!)];
}
