import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
const PASSES = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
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

function rgbaPng(width, height, rgba, deflate) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflate(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const encodeRgba = (width, height, rgba) => rgbaPng(width, height, rgba, deflateSync);

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const WINDOW = 32768;
const DEPTH = 32;

const reversed = (code, length) => {
  let r = 0;
  for (let i = 0; i < length; i++, code >>= 1) r = (r << 1) | (code & 1);
  return r;
};
const fixedCode = (s) => (s < 144 ? [0x30 + s, 8] : s < 256 ? [0x190 + s - 144, 9] : s < 280 ? [s - 256, 7] : [0xc0 + s - 280, 8]);
const LITERAL = Array.from({ length: 288 }, (_, s) => {
  const [code, length] = fixedCode(s);
  return [reversed(code, length), length];
});
const symbolOf = (bases, value) => {
  let k = 0;
  while (k + 1 < bases.length && bases[k + 1] <= value) k++;
  return k;
};
const LENGTH_SYMBOL = Uint8Array.from({ length: 259 }, (_, n) => (n < 3 ? 0 : symbolOf(LENGTH_BASE, n)));
const DISTANCE_SYMBOL = Uint8Array.from({ length: WINDOW + 1 }, (_, d) => (d < 1 ? 0 : symbolOf(DISTANCE_BASE, d)));

function deflated(raw) {
  const out = new Uint8Array(raw.length + (raw.length >> 3) + 16);
  let at = 2;
  let acc = 0;
  let bits = 0;
  const put = (value, count) => {
    acc |= value << bits;
    bits += count;
    while (bits >= 8) {
      out[at++] = acc & 0xff;
      acc >>>= 8;
      bits -= 8;
    }
  };
  const symbol = (s) => put(LITERAL[s][0], LITERAL[s][1]);
  const head = new Int32Array(WINDOW).fill(-1);
  const prev = new Int32Array(WINDOW);
  const hash = (i) => ((raw[i] << 10) ^ (raw[i + 1] << 5) ^ raw[i + 2]) & (WINDOW - 1);
  const insert = (i) => {
    if (i + 2 >= raw.length) return;
    const h = hash(i);
    prev[i & (WINDOW - 1)] = head[h];
    head[h] = i;
  };
  out[0] = 0x78;
  out[1] = 0x01;
  put(1, 1);
  put(1, 2);
  for (let i = 0; i < raw.length; ) {
    let best = 0;
    let distance = 0;
    if (i + 2 < raw.length) {
      const most = Math.min(258, raw.length - i);
      let j = head[hash(i)];
      for (let tries = 0; j >= 0 && j < i && i - j <= WINDOW && tries < DEPTH; tries++, j = prev[j & (WINDOW - 1)]) {
        let n = 0;
        while (n < most && raw[j + n] === raw[i + n]) n++;
        if (n > best) {
          best = n;
          distance = i - j;
          if (n === most) break;
        }
      }
    }
    if (best >= 3) {
      const l = LENGTH_SYMBOL[best];
      symbol(257 + l);
      put(best - LENGTH_BASE[l], LENGTH_EXTRA[l]);
      const d = DISTANCE_SYMBOL[distance];
      put(reversed(d, 5), 5);
      put(distance - DISTANCE_BASE[d], DISTANCE_EXTRA[d]);
      for (let k = 0; k < best; k++) insert(i + k);
      i += best;
    } else {
      symbol(raw[i]);
      insert(i);
      i++;
    }
  }
  symbol(256);
  if (bits > 0) out[at++] = acc & 0xff;
  let a = 1;
  let b = 0;
  for (let i = 0; i < raw.length; i++) {
    a = (a + raw[i]) % 65521;
    b = (b + a) % 65521;
  }
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(((b << 16) | a) >>> 0, 0);
  return Buffer.concat([out.subarray(0, at), tail]);
}

export const pinnedRgba = (width, height, rgba) => rgbaPng(width, height, rgba, deflated);

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

function unfilter(filter, row, prev, bpp, y) {
  const n = row.length;
  if (filter === 0 || n === 0) return;
  if (filter === 1) for (let x = bpp; x < n; x++) row[x] = (row[x] + row[x - bpp]) & 0xff;
  else if (filter === 2) for (let x = 0; x < n; x++) row[x] = (row[x] + prev[x]) & 0xff;
  else if (filter === 3) for (let x = 0; x < n; x++) row[x] = (row[x] + (((x >= bpp ? row[x - bpp] : 0) + prev[x]) >> 1)) & 0xff;
  else if (filter === 4) for (let x = 0; x < n; x++) row[x] = (row[x] + (x >= bpp ? paeth(row[x - bpp], prev[x], prev[x - bpp]) : prev[x])) & 0xff;
  else throw Error(`its row ${y} has the filter ${filter}`);
}

function copyRgb(row, channels, out, at, step, w) {
  for (let x = 0, s = 0; x < w; x++, s += channels, at += step) {
    out[at] = row[s];
    out[at + 1] = row[s + 1];
    out[at + 2] = row[s + 2];
    out[at + 3] = channels === 4 ? row[s + 3] : 255;
  }
}

function readHead(buf) {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) throw Error('it is no PNG file');
  let at = 8;
  let head;
  let palette;
  let transparent;
  const idat = [];
  while (at + 8 <= buf.length) {
    const length = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + length);
    at += 12 + length;
    if (type === 'IHDR') head = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colour: data[9], interlace: data[12] };
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparent = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!head) throw Error('it has no IHDR chunk');
  if (!DEPTHS[head.colour]?.includes(head.depth)) throw Error(`it has the colour type ${head.colour} at depth ${head.depth}, which PNG doesn't define`);
  if (head.interlace > 1) throw Error(`it has the interlace method ${head.interlace}`);
  if (head.colour === 3 && !palette) throw Error('it is a palette PNG with no PLTE chunk');
  return { ...head, palette, transparent, data: inflateSync(Buffer.concat(idat)) };
}

export function decodePng(bytes) {
  const png = readHead(Buffer.from(bytes));
  const { width, height, depth, colour, palette, transparent } = png;
  const channels = CHANNELS[colour];
  const bits = channels * depth;
  const bpp = Math.max(1, bits >> 3);
  const max = (1 << depth) - 1;
  const to8 = depth === 16 ? (v) => Math.round(v / 257) : depth < 8 ? (v) => Math.round((v * 255) / max) : (v) => v;
  const key = transparent && colour !== 3 ? Array.from({ length: transparent.length >> 1 }, (_, i) => transparent.readUInt16BE(i * 2)) : undefined;
  const out = new Uint8Array(width * height * 4);
  const sample = (row, x, c) => {
    if (depth === 16) return (row[(x * channels + c) * 2] << 8) | row[(x * channels + c) * 2 + 1];
    if (depth === 8) return row[x * channels + c];
    const bit = x * depth;
    return (row[bit >> 3] >> (8 - depth - (bit & 7))) & max;
  };
  const put = (row, x, at) => {
    if (colour === 3) {
      const i = sample(row, x, 0);
      if (i * 3 + 2 >= palette.length) throw Error(`a pixel names the palette entry ${i}, which its PLTE chunk doesn't hold`);
      out[at] = palette[i * 3];
      out[at + 1] = palette[i * 3 + 1];
      out[at + 2] = palette[i * 3 + 2];
      out[at + 3] = transparent && i < transparent.length ? transparent[i] : 255;
      return;
    }
    const grey = channels < 3;
    const r = sample(row, x, 0);
    const g = grey ? r : sample(row, x, 1);
    const b = grey ? r : sample(row, x, 2);
    out[at] = to8(r);
    out[at + 1] = to8(g);
    out[at + 2] = to8(b);
    if (channels === 2 || channels === 4) out[at + 3] = to8(sample(row, x, channels - 1));
    else out[at + 3] = key && key[0] === r && (grey || (key[1] === g && key[2] === b)) ? 0 : 255;
  };
  let at = 0;
  for (const [x0, y0, dx, dy] of png.interlace ? PASSES : [[0, 0, 1, 1]]) {
    const w = width > x0 ? Math.ceil((width - x0) / dx) : 0;
    const h = height > y0 ? Math.ceil((height - y0) / dy) : 0;
    if (!w || !h) continue;
    const rowBytes = Math.ceil((w * bits) / 8);
    let prev = new Uint8Array(rowBytes);
    for (let y = 0; y < h; y++) {
      if (at + 1 + rowBytes > png.data.length) throw Error('its image data is short');
      const row = Uint8Array.from(png.data.subarray(at + 1, at + 1 + rowBytes));
      unfilter(png.data[at], row, prev, bpp, y);
      at += rowBytes + 1;
      if (colour === 6 && depth === 8 && dx === 1) out.set(row, (y0 + y * dy) * width * 4);
      else if (depth === 8 && channels >= 3 && !key) copyRgb(row, channels, out, ((y0 + y * dy) * width + x0) * 4, dx * 4, w);
      else for (let x = 0; x < w; x++) put(row, x, ((y0 + y * dy) * width + x0 + x * dx) * 4);
      prev = row;
    }
  }
  return { width, height, data: out, alpha: colour === 4 || colour === 6 || transparent !== undefined };
}

