import { inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(...parts) {
  let c = 0xffffffff;
  for (const bytes of parts) for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(head.subarray(4), data), 0);
  return Buffer.concat([head, data, tail]);
}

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
const LITERAL_CODE = Uint16Array.from({ length: 288 }, (_, s) => reversed(...fixedCode(s)));
const LITERAL_LENGTH = Uint8Array.from({ length: 288 }, (_, s) => fixedCode(s)[1]);
const ADLER_RUN = 5552;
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
  const symbol = (s) => put(LITERAL_CODE[s], LITERAL_LENGTH[s]);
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
        if (raw[j + best] !== raw[i + best]) continue;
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
  for (let start = 0; start < raw.length; start += ADLER_RUN) {
    const end = Math.min(raw.length, start + ADLER_RUN);
    for (let i = start; i < end; i++) {
      a += raw[i];
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(((b << 16) | a) >>> 0, 0);
  return Buffer.concat([out.subarray(0, at), tail]);
}

export function encodeRgba(width, height, data) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflated(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };

function unfiltered(raw, width, height, n) {
  const stride = width * n;
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const at = y * stride;
    const up = at - stride;
    const above = (x) => (y > 0 ? rows[up + x] : 0);
    const left = (x) => (x >= n ? rows[at + x - n] : 0);
    if (filter === 0) rows.set(raw.subarray(src, src + stride), at);
    else if (filter === 1) for (let x = 0; x < stride; x++) rows[at + x] = (raw[src + x] + left(x)) & 0xff;
    else if (filter === 2) for (let x = 0; x < stride; x++) rows[at + x] = (raw[src + x] + above(x)) & 0xff;
    else if (filter === 3) for (let x = 0; x < stride; x++) rows[at + x] = (raw[src + x] + ((left(x) + above(x)) >> 1)) & 0xff;
    else if (filter === 4) for (let x = 0; x < stride; x++) rows[at + x] = (raw[src + x] + paeth(left(x), above(x), x >= n && y > 0 ? rows[up + x - n] : 0)) & 0xff;
    else throw Error(`its row ${y} has the filter ${filter}`);
  }
  return rows;
}

export function decodePng(bytes) {
  const buf = Buffer.from(bytes);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) throw Error('it is no PNG file');
  let at = 8;
  let head;
  const idat = [];
  while (at + 8 <= buf.length) {
    const length = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    const data = buf.subarray(at + 8, at + 8 + length);
    at += 12 + length;
    if (type === 'IHDR') head = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colour: data[9], interlace: data[12] };
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  const n = CHANNELS[head?.colour];
  if (!head || head.depth !== 8 || !n || head.interlace !== 0) throw Error('it is no 8-bit grey, RGB or RGBA PNG without interlace');
  const { width, height, colour } = head;
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length < height * (width * n + 1)) throw Error('its image data is short');
  const rows = unfiltered(raw, width, height, n);
  if (n === 4) return { width, height, colour, data: rows };
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += n) {
    const grey = n < 3;
    data[i * 4] = rows[j];
    data[i * 4 + 1] = grey ? rows[j] : rows[j + 1];
    data[i * 4 + 2] = grey ? rows[j] : rows[j + 2];
    data[i * 4 + 3] = n % 2 === 0 ? rows[j + n - 1] : 255;
  }
  return { width, height, colour, data };
}
