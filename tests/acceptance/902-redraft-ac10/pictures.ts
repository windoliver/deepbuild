import { createHash } from 'node:crypto';
import { crc32, inflateSync } from 'node:zlib';

export interface Picture { width: number; height: number; rgba: Uint8Array }
interface Chunk { type: string; data: Buffer }

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const BLANK_SHARE = 0.98;
export const DARK_LUMA = 0.06;

export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

function chunksOf(png: Buffer): Chunk[] {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw Error('not a PNG: it has no PNG signature');
  const chunks: Chunk[] = [];
  for (let at = 8; at + 12 <= png.length;) {
    const length = png.readUInt32BE(at);
    chunks.push({ type: png.toString('latin1', at + 4, at + 8), data: png.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  if (chunks[0]?.type !== 'IHDR' || chunks[0].data.length !== 13 || !chunks.some((c) => c.type === 'IDAT')) throw Error('not a PNG: it has no header and image data');
  return chunks;
}

const paeth = (left: number, up: number, corner: number): number => {
  const [l, u, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
  return l <= u && l <= c ? left : u <= c ? up : corner;
};

export function decodedPng(png: Buffer): Picture {
  const chunks = chunksOf(png);
  const header = chunks[0]!.data;
  const [width, height] = [header.readUInt32BE(0), header.readUInt32BE(4)];
  const channels = header[9] === 6 ? 4 : header[9] === 2 ? 3 : 0;
  if (header[8] !== 8 || channels === 0 || header[12] !== 0) throw Error(`a PNG of bit depth ${header[8]}, colour type ${header[9]} and interlace ${header[12]}, not 8-bit RGB or RGBA in one pass`);
  const lines = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const stride = width * channels;
  if (lines.length !== height * (stride + 1)) throw Error(`a PNG whose image data holds ${lines.length} bytes, not ${height} rows of ${stride + 1}`);
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = lines[y * (stride + 1)]!;
    if (filter > 4) throw Error(`a PNG whose row ${y} names filter ${filter}`);
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? rows[y * stride + x - channels]! : 0;
      const up = y > 0 ? rows[(y - 1) * stride + x]! : 0;
      const corner = x >= channels && y > 0 ? rows[(y - 1) * stride + x - channels]! : 0;
      const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter]!;
      rows[y * stride + x] = (lines[y * (stride + 1) + 1 + x]! + predicted) & 255;
    }
  }
  if (channels === 4) return { width, height, rgba: rows };
  const rgba = new Uint8Array(width * height * 4).fill(255);
  for (let p = 0; p < width * height; p++) rgba.set(rows.subarray(3 * p, 3 * p + 3), 4 * p);
  return { width, height, rgba };
}

export function blankReading(picture: Picture): string | null {
  const pixels = picture.width * picture.height;
  const counts = new Map<number, number>();
  let [most, dark] = [0, 0];
  for (let p = 0; p < pixels; p++) {
    const [r, g, b, a] = [picture.rgba[4 * p]!, picture.rgba[4 * p + 1]!, picture.rgba[4 * p + 2]!, picture.rgba[4 * p + 3]!];
    const colour = ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    const count = (counts.get(colour) ?? 0) + 1;
    counts.set(colour, count);
    most = Math.max(most, count);
    if ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 <= DARK_LUMA) dark++;
  }
  const percent = (n: number): string => `${((100 * n) / pixels).toFixed(2)}%`;
  if (most / pixels >= BLANK_SHARE) return `one colour covers ${percent(most)} of its ${pixels} pixels`;
  if (dark / pixels >= BLANK_SHARE) return `${percent(dark)} of its ${pixels} pixels have luma at most ${DARK_LUMA}`;
  return null;
}

export function pixelsChanged(from: Picture, to: Picture): number {
  if (from.width !== to.width || from.height !== to.height) throw Error(`a ${from.width} × ${from.height} picture beside a ${to.width} × ${to.height} one`);
  let changed = 0;
  for (let i = 0; i < from.rgba.length; i += 4) {
    if (from.rgba[i] !== to.rgba[i] || from.rgba[i + 1] !== to.rgba[i + 1] || from.rgba[i + 2] !== to.rgba[i + 2] || from.rgba[i + 3] !== to.rgba[i + 3]) changed++;
  }
  return changed;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function animatedPng(frames: readonly Buffer[], framesPerSecond: number): Buffer {
  const parsed = frames.map(chunksOf);
  const lead = (chunks: Chunk[]): Chunk[] => chunks.slice(0, chunks.findIndex((c) => c.type === 'IDAT'));
  const first = lead(parsed[0]!);
  parsed.forEach((chunks, k) => {
    const same = lead(chunks).length === first.length && lead(chunks).every((c, i) => c.type === first[i]!.type && c.data.equals(first[i]!.data));
    if (!same) throw Error(`frame ${k} is a PNG of another size or form than frame 0, so the two can't share one animated PNG`);
  });
  const count = Buffer.alloc(8);
  count.writeUInt32BE(frames.length, 0);
  const parts = [SIGNATURE, chunk('IHDR', first[0]!.data), chunk('acTL', count), ...first.slice(1).map((c) => chunk(c.type, c.data))];
  let sequence = 0;
  parsed.forEach((chunks, k) => {
    const control = Buffer.alloc(26);
    control.writeUInt32BE(sequence++, 0);
    first[0]!.data.copy(control, 4, 0, 8);
    control.writeUInt16BE(1, 20);
    control.writeUInt16BE(framesPerSecond, 22);
    parts.push(chunk('fcTL', control));
    for (const c of chunks.filter((c) => c.type === 'IDAT')) {
      const numbered = Buffer.alloc(4);
      if (k > 0) numbered.writeUInt32BE(sequence++, 0);
      parts.push(k === 0 ? chunk('IDAT', c.data) : chunk('fdAT', Buffer.concat([numbered, c.data])));
    }
  });
  return Buffer.concat([...parts, chunk('IEND', Buffer.alloc(0))]);
}
