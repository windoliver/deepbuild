import { inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (...parts) => {
  let c = -1;
  for (const part of parts) for (const b of part) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export function decodePng(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 8 || !b.subarray(0, 8).equals(SIGNATURE)) throw Error('it is no PNG');
  let width = 0;
  let height = 0;
  let depth = 0;
  let color = 0;
  let interlace = 0;
  let palette = Buffer.alloc(0);
  let alpha = Buffer.alloc(0);
  const idat = [];
  for (let at = 8; at + 8 <= b.length;) {
    const length = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    const data = b.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; color = data[9]; interlace = data[12]; }
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') alpha = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const channels = CHANNELS[color];
  if (!channels || interlace !== 0 || (color === 3 ? ![1, 2, 4, 8].includes(depth) : depth !== 8)) {
    throw Error(`it is a PNG of depth ${depth}, color type ${color}, interlace ${interlace}, which this reader doesn't decode`);
  }
  const bits = channels * depth;
  const stride = Math.ceil((width * bits) / 8);
  const step = Math.max(1, bits >> 3);
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length < (stride + 1) * height) throw Error('its pixel data is cut short');
  const out = new Uint8Array(width * height * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i += 1) {
      const a = i >= step ? line[i - step] : 0;
      const up = prev[i];
      const c = i >= step ? prev[i - step] : 0;
      const x = line[i];
      line[i] = filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + up : filter === 3 ? x + ((a + up) >> 1) : x + paeth(a, up, c);
    }
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      if (color === 3) {
        const bit = x * depth;
        const v = (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
        out[o] = palette[v * 3] ?? 0; out[o + 1] = palette[v * 3 + 1] ?? 0; out[o + 2] = palette[v * 3 + 2] ?? 0;
        out[o + 3] = alpha[v] ?? 255;
      } else {
        const i = x * channels;
        const g = color === 0 || color === 4;
        out[o] = line[i]; out[o + 1] = g ? line[i] : line[i + 1]; out[o + 2] = g ? line[i] : line[i + 2];
        out[o + 3] = color === 6 ? line[i + 3] : color === 4 ? line[i + 1] : 255;
      }
    }
    prev = line;
  }
  return { width, height, data: out };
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

export function encodePng({ width, height, data }) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  const chunk = (type, body) => {
    const t = Buffer.from(type, 'latin1');
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(t, body));
    return Buffer.concat([head, t, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflated(raw)), chunk('IEND', Buffer.alloc(0))]);
}
