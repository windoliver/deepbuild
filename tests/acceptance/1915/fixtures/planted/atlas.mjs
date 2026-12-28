import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

export function decodePng(bytes) {
  const buf = Buffer.from(bytes);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) throw Error('not a PNG: its first 8 bytes are not the PNG signature');
  let at = 8;
  let header = null;
  const idat = [];
  while (at + 8 <= buf.length) {
    const length = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + length);
    at += 12 + length;
    if (type === 'IHDR') header = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colour: data[9], interlace: data[12] };
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!header) throw Error('the PNG has no IHDR');
  if (header.depth !== 8 || header.colour !== 6 || header.interlace !== 0) throw Error(`the PNG is bit depth ${header.depth}, colour type ${header.colour}, interlace ${header.interlace}, not 8-bit RGBA (colour type 6) without interlace`);
  const { width, height } = header;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  if (raw.length < height * (stride + 1)) throw Error(`the PNG's image data holds ${raw.length} bytes, short of ${height * (stride + 1)}`);
  const data = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? data[out + x - 4] : 0;
      const b = y > 0 ? data[out - stride + x] : 0;
      const c = x >= 4 && y > 0 ? data[out - stride + x - 4] : 0;
      const v = line[x];
      let r;
      if (filter === 0) r = v;
      else if (filter === 1) r = v + a;
      else if (filter === 2) r = v + b;
      else if (filter === 3) r = v + ((a + b) >> 1);
      else if (filter === 4) r = v + paeth(a, b, c);
      else throw Error(`the PNG's row ${y} has filter ${filter}`);
      data[out + x] = r & 0xff;
    }
  }
  return { width, height, data };
}

export function encodePng(image) {
  const { width, height, data } = image;
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const tilesASide = (views) => Math.ceil(Math.sqrt(views));

export const captureOf = (view, views, captures) => {
  const every = views / captures;
  return Math.floor(view / every) * every;
};

export function reuseCaptures(image, views, captures) {
  const n = tilesASide(views);
  const tile = image.width / n;
  const data = new Uint8Array(image.data);
  for (let view = 0; view < views; view++) {
    const from = captureOf(view, views, captures);
    if (from === view) continue;
    const [sx, sy] = [(from % n) * tile, Math.floor(from / n) * tile];
    const [dx, dy] = [(view % n) * tile, Math.floor(view / n) * tile];
    for (let row = 0; row < tile; row++) {
      const s = ((sy + row) * image.width + sx) * 4;
      const d = ((dy + row) * image.width + dx) * 4;
      data.set(image.data.subarray(s, s + tile * 4), d);
    }
  }
  return { width: image.width, height: image.height, data };
}
