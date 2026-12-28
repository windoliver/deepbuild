import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const u32 = (...values: number[]): Buffer => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((v, n) => out.writeUInt32BE(v, n * 4));
  return out;
};
const chunk = (type: string, body: Buffer): Buffer => {
  const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  return Buffer.concat([u32(body.length), named, u32(crc32(named))]);
};

function opened(png: Buffer): { head: Buffer; rows: Buffer } {
  const packed: Buffer[] = [];
  let head = Buffer.alloc(0);
  for (let at = SIGNATURE.length; at < png.length; ) {
    const size = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') head = Buffer.from(body);
    if (type === 'IDAT') packed.push(body);
    at += size + 12;
  }
  return { head, rows: inflateSync(Buffer.concat(packed)) };
}

export interface Pixels { width: number; height: number; rgba: Uint8Array }

export function pixelsOf(png: Buffer): Pixels {
  const { head, rows } = opened(png);
  const [width, height] = [head.readUInt32BE(0), head.readUInt32BE(4)];
  const stride = width * 4;
  const rgba = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = rows[y * (stride + 1)]!;
    for (let x = 0; x < stride; x++) {
      const left = x < 4 ? 0 : rgba[y * stride + x - 4]!;
      const up = y === 0 ? 0 : rgba[(y - 1) * stride + x]!;
      const corner = x < 4 || y === 0 ? 0 : rgba[(y - 1) * stride + x - 4]!;
      const [dl, du, dc] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
      const paeth = dl <= du && dl <= dc ? left : du <= dc ? up : corner;
      rgba[y * stride + x] = rows[y * (stride + 1) + 1 + x]! + [0, left, up, (left + up) >> 1, paeth][filter]!;
    }
  }
  return { width, height, rgba };
}

export function recordingOf(pngs: Buffer[], framesPerSecond: number): Buffer {
  const firsts = pngs.flatMap((png, n) => (n > 0 && png.equals(pngs[n - 1]!) ? [] : [n]));
  const frames = firsts.map((n, k) => ({ ...opened(pngs[n]!), shown: (firsts[k + 1] ?? pngs.length) - n }));
  const head = frames[0]!.head;
  let sequence = 0;
  const parts = frames.flatMap(({ rows, shown }, n) => {
    const control = Buffer.concat([u32(sequence++), head.subarray(0, 8), u32(0, 0), Buffer.from([0, shown, 0, framesPerSecond, 0, 0])]);
    const packed = deflateSync(rows, { level: 9 });
    return [chunk('fcTL', control), n === 0 ? chunk('IDAT', packed) : chunk('fdAT', Buffer.concat([u32(sequence++), packed]))];
  });
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('acTL', u32(frames.length, 0)), ...parts, chunk('IEND', Buffer.alloc(0))]);
}
