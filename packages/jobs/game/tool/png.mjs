import { inflateSync } from 'node:zlib';
import { Refused } from './glb.mjs';

const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };

export function readPng(bytes, what) {
  const b = Buffer.from(bytes);
  if (b.length < 8 || b.readUInt32BE(0) !== 0x89504e47) throw new Refused(`${what} is no PNG; the atlas bake reads PNG textures only`);
  let [width, height, channels] = [0, 0, 0];
  const data = [];
  for (let at = 8; at + 8 <= b.length; at += 12 + b.readUInt32BE(at)) {
    const type = b.toString('latin1', at + 4, at + 8);
    const body = b.subarray(at + 8, at + 8 + b.readUInt32BE(at));
    if (type === 'IHDR') {
      [width, height, channels] = [body.readUInt32BE(0), body.readUInt32BE(4), CHANNELS[body[9]]];
      if (body[8] !== 8 || !channels || body[12] !== 0) throw new Refused(`${what} is a PNG of bit depth ${body[8]}, colour type ${body[9]}, interlace ${body[12]}; the atlas bake reads 8-bit grey, RGB and RGBA without interlace`);
    }
    if (type === 'IDAT') data.push(body);
  }
  if (!width || !height) throw new Refused(`${what} is a PNG with no IHDR`);
  const raw = inflateSync(Buffer.concat(data));
  const row = width * channels;
  const px = new Uint8Array(row * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x += 1) {
      const v = raw[y * (row + 1) + 1 + x];
      const a = x >= channels ? px[y * row + x - channels] : 0;
      const up = y > 0 ? px[(y - 1) * row + x] : 0;
      const c = x >= channels && y > 0 ? px[(y - 1) * row + x - channels] : 0;
      const p = a + up - c;
      const near = Math.abs(p - a) <= Math.abs(p - up) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - up) <= Math.abs(p - c) ? up : c;
      px[y * row + x] = (v + [0, a, up, (a + up) >> 1, near][filter]) & 0xff;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const s = px.subarray(i * channels, i * channels + channels);
    rgba.set(channels === 1 ? [s[0], s[0], s[0], 255] : channels === 2 ? [s[0], s[0], s[0], s[1]] : channels === 3 ? [s[0], s[1], s[2], 255] : s, i * 4);
  }
  return { width, height, rgba };
}
