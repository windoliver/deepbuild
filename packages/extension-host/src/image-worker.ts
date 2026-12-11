import { createHash } from 'node:crypto';
import { parentPort } from 'node:worker_threads';
import { inflateSync } from 'node:zlib';

interface Asked { id: number; body: Uint8Array; width: number; height: number; max: number; any: boolean }
type Read = { png: Buffer; pixels: string } | { refused: string };

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function pictureOf(body: Buffer): Buffer | string {
  let said: unknown;
  try { said = JSON.parse(body.toString('utf8')); } catch { return 'not_png: the answer is no JSON'; }
  const data = (said as { data?: unknown } | null)?.data;
  if (!Array.isArray(data) || data.length !== 1) return `count: the answer holds ${Array.isArray(data) ? data.length : 'no'} pictures, not one`;
  const b64 = (data[0] as { b64_json?: unknown } | null)?.b64_json;
  return typeof b64 === 'string' ? Buffer.from(b64, 'base64') : 'not_png: its picture has no b64_json';
}

function unfiltered(filter: number, row: Buffer, prev: Buffer, bpp: number): boolean {
  if (filter > 4) return false;
  for (let i = 0; i < row.length; i++) {
    const a = i >= bpp ? row[i - bpp]! : 0;
    const b = prev[i]!;
    const c = i >= bpp ? prev[i - bpp]! : 0;
    if (filter === 1) row[i] = row[i]! + a;
    else if (filter === 2) row[i] = row[i]! + b;
    else if (filter === 3) row[i] = row[i]! + ((a + b) >> 1);
    else if (filter === 4) {
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      row[i] = row[i]! + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
    }
  }
  return true;
}

function sameAcross(row: Buffer, width: number, depth: number, bpp: number): boolean {
  if (depth >= 8) {
    for (let i = bpp; i < row.length; i++) if (row[i] !== row[i % bpp]) return false;
    return true;
  }
  const sample = (x: number): number => (row[(x * depth) >> 3]! >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
  for (let x = 1; x < width; x++) if (sample(x) !== sample(0)) return false;
  return true;
}

function decoded(png: Buffer): { width: number; height: number; flat: boolean; pixels: string } | string {
  if (png.length < 33 || !png.subarray(0, 8).equals(SIGNATURE)) return 'not_png: it has no PNG signature';
  let ihdr: Buffer | undefined;
  const idat: Buffer[] = [];
  for (let at = 8; at + 8 <= png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (data.length !== length) return `not_png: its ${type} chunk is cut short`;
    if (type === 'IHDR') ihdr = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (ihdr?.length !== 13) return 'not_png: it has no IHDR';
  const [width, height, depth, colour, interlace] = [ihdr.readUInt32BE(0), ihdr.readUInt32BE(4), ihdr[8]!, ihdr[9]!, ihdr[12]!];
  const channels = CHANNELS[colour];
  if (!channels || ![1, 2, 4, 8, 16].includes(depth) || interlace !== 0 || !width || !height) return `not_png: colour type ${colour} at depth ${depth}${interlace ? ', interlaced,' : ''} isn't a PNG this reads`;
  let raw: Buffer;
  try { raw = inflateSync(Buffer.concat(idat)); } catch { return "not_png: its image data doesn't inflate"; }
  const bits = channels * depth;
  const stride = Math.ceil((width * bits) / 8);
  const bpp = Math.max(1, bits >> 3);
  if (raw.length < height * (stride + 1)) return 'not_png: its image data is short';
  const hash = createHash('sha256');
  let prev = Buffer.alloc(stride);
  let flat = true;
  for (let y = 0; y < height; y++) {
    const row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    if (!unfiltered(raw[y * (stride + 1)]!, row, prev, bpp)) return `not_png: row ${y} names no PNG filter`;
    flat &&= sameAcross(row, width, depth, bpp) && (y === 0 || row.equals(prev));
    hash.update(row);
    prev = row;
  }
  return { width, height, flat, pixels: hash.digest('hex') };
}

function read({ body, width, height, max, any }: Asked): Read {
  const answer = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const picture = pictureOf(answer);
  if (any) return { png: typeof picture === 'string' ? answer : picture, pixels: '' };
  if (typeof picture === 'string') return { refused: picture };
  if (picture.length > max) return { refused: `over_max_bytes: the picture is ${picture.length} bytes, over ${max}` };
  const png = decoded(picture);
  if (typeof png === 'string') return { refused: png };
  if (png.width !== width || png.height !== height) return { refused: `wrong_size: the picture is ${png.width}x${png.height}, not the ${width}x${height} asked` };
  if (png.flat) return { refused: `flat: every pixel of the ${width}x${height} picture is one colour` };
  return { png: picture, pixels: png.pixels };
}

parentPort!.on('message', (asked: Asked) => {
  const out = read(asked);
  if ('refused' in out) return parentPort!.postMessage({ id: asked.id, ...out });
  const png = new Uint8Array(out.png);
  const b64 = new Uint8Array(Buffer.from(out.png.toString('base64'), 'latin1'));
  parentPort!.postMessage({ id: asked.id, png, b64, pixels: out.pixels }, [png.buffer, b64.buffer]);
});
