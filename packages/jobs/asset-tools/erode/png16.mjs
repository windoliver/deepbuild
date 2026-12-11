import { inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(parts) {
  let c = 0xffffffff;
  for (const bytes of parts) for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32([head.subarray(4), data]), 0);
  return Buffer.concat([head, data, tail]);
}

function stored(raw) {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = Buffer.alloc(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let at = 2;
  for (let b = 0; b < blocks; b++) {
    const start = b * 65535;
    const len = Math.min(65535, raw.length - start);
    out[at] = b === blocks - 1 ? 1 : 0;
    out.writeUInt16LE(len, at + 1);
    out.writeUInt16LE(~len & 0xffff, at + 3);
    raw.copy(out, at + 5, start, start + len);
    at += 5 + len;
  }
  let a = 1;
  let s = 0;
  for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; s = (s + a) % 65521; }
  out.writeUInt32BE(((s << 16) | a) >>> 0, at);
  return out;
}

export function encodeGrey16(cols, rows, samples) {
  const stride = cols * 2 + 1;
  const raw = Buffer.alloc(rows * stride);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) raw.writeUInt16BE(samples[r * cols + c], r * stride + 1 + c * 2);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cols, 0);
  ihdr.writeUInt32BE(rows, 4);
  ihdr[8] = 16;
  ihdr[9] = 0;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', stored(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

export function decodeGrey16(bytes) {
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
    if (type === 'IHDR') head = { cols: data.readUInt32BE(0), rows: data.readUInt32BE(4), depth: data[8], colour: data[9], interlace: data[12] };
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!head || head.depth !== 16 || head.colour !== 0 || head.interlace !== 0) throw Error('it is no 16-bit greyscale PNG without interlace');
  const raw = inflateSync(Buffer.concat(idat));
  const stride = head.cols * 2;
  const prev = Buffer.alloc(stride);
  const line = Buffer.alloc(stride);
  const out = new Uint16Array(head.cols * head.rows);
  for (let r = 0; r < head.rows; r++) {
    const filter = raw[r * (stride + 1)];
    const src = raw.subarray(r * (stride + 1) + 1, (r + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= 2 ? line[i - 2] : 0;
      const b = prev[i];
      const c = i >= 2 ? prev[i - 2] : 0;
      const x = src[i];
      line[i] = (filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c)) & 0xff;
    }
    for (let c = 0; c < head.cols; c++) out[r * head.cols + c] = line.readUInt16BE(c * 2);
    line.copy(prev);
  }
  return { cols: head.cols, rows: head.rows, samples: out };
}
