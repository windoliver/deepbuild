import { deflateSync } from 'node:zlib';
import { SIZE } from './scene.ts';
import type { Reader, V3, V4 } from './helpers.ts';

const toLinear = (code: number): number => { const s = code / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const toCode = (light: number): number => { const l = Math.min(1, Math.max(0, light)); return Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)); };

export function over(page: V3, [r, g, b, a]: V4): V3 {
  const alpha = a / 255;
  return [r, g, b].map((code, c) => toLinear(code) * alpha + page[c]! * (1 - alpha)) as V3;
}
export const liftedFrom = (onWhite: Reader, onBlack: Reader): Reader => (x, y) => {
  const [white, black] = [onWhite(x, y), onBlack(x, y)];
  return [black[0], black[1], black[2], 1 - (white[1] - black[1])];
};
export const overLifted = (page: V3, [r, g, b, a]: V4): V3 => [r, g, b].map((light, c) => light + page[c]! * (1 - a)) as V3;

export type Page = (x: number, y: number) => V3;
export const whitePage: Page = () => [1, 1, 1];
const PAPER: V3 = [0.93, 0.9, 0.8];
const RULE: V3 = [0.25, 0.42, 0.7];
export const ruledPage: Page = (_, y) => (y % 24 === 12 ? RULE : PAPER);

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function chunk(type: string, body: Buffer): Buffer {
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), body]); const framed = Buffer.alloc(typed.length + 8);
  framed.writeUInt32BE(body.length); typed.copy(framed, 4);
  framed.writeUInt32BE((typed.reduce((c, b) => CRC[(c ^ b) & 255]! ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0, typed.length + 4);
  return framed;
}
export function pngOf(picture: Page): Buffer {
  const [width, height] = SIZE; const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(picture(x, y).map(toCode), y * (width * 3 + 1) + 1 + x * 3);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
