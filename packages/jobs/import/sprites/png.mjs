import { deflateSync, inflateSync } from 'node:zlib';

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
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
