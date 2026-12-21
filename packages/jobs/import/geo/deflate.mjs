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

export function deflated(raw) {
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
