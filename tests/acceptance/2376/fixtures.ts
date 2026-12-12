import { encodePng, type Image } from '../161/helpers.ts';

const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const blank = (width: number, height: number): Image => ({ width, height, rgba: new Uint8Array(width * height * 4) });
const png = (img: Image): Buffer => encodePng(img.width, img.height, img.rgba);
function put(img: Image, x: number, y: number, rgb: readonly number[]): void {
  img.rgba.set([rgb[0]!, rgb[1]!, rgb[2]!, 255], (y * img.width + x) * 4);
}
function rect(img: Image, x0: number, y0: number, w: number, h: number, hex: string): Image {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(img, x, y, rgbOf(hex));
  return img;
}
function strip(frames: Image[]): Image {
  const side = frames[0]!.height;
  const out = blank(side * frames.length, side);
  frames.forEach((f, k) => { for (let y = 0; y < side; y++) out.rgba.set(f.rgba.subarray(y * side * 4, (y + 1) * side * 4), (y * out.width + k * side) * 4); });
  return out;
}

export const SIXTEEN = [
  '#1b1f2a', '#4a2c40', '#a33b3b', '#d9773f', '#f0c35a', '#9bd46a', '#3f9e5c', '#2a6b6e',
  '#283a63', '#3d63b8', '#5aa2e0', '#8fe0e8', '#efeee6', '#9aa9b8', '#5f6f80', '#38404f',
];

const triple = (hex: string): string => rgbOf(hex).map((v) => String(v).padStart(3, ' ')).join(' ');

export const gplOf = (name: string, colors: string[]): Buffer =>
  Buffer.from(['GIMP Palette', `Name: ${name}`, 'Columns: 4', '#', ...colors.map(triple), ''].join('\n'));

export const sixteenGpl = (): Buffer => gplOf('sixteen', SIXTEEN);

export const sixteenHex = (): Buffer =>
  Buffer.from([...SIXTEEN.map((c, i) => (i % 2 ? c.slice(1).toUpperCase() : c)), ''].join('\n'));

export const palOf = (count: number, colors: string[]): Buffer =>
  Buffer.from(['JASC-PAL', '0100', String(count), ...colors.map((c) => rgbOf(c).join(' ')), ''].join('\r\n'));

export const sixteenPal = (): Buffer => palOf(16, SIXTEEN);

export function sixteenAct(): Buffer {
  const out = Buffer.alloc(772);
  SIXTEEN.forEach((c, i) => out.set(rgbOf(c), i * 3));
  out.writeUInt16BE(16, 768);
  out.writeUInt16BE(0xffff, 770);
  return out;
}

export function sixteenPngStrip(): Buffer {
  const side = 4;
  const img = blank(side * SIXTEEN.length, side);
  SIXTEEN.forEach((c, i) => rect(img, i * side, 0, side, side, c));
  return png(img);
}

export const WALK_COLORS = ['#e0a96d', '#14121c', '#3a4466', '#c94f4f', '#2f5d3a', '#f2e86d', '#8a5cb8', '#5fb8c9', '#d96aa0'];
const [HEAD, EYE, SHIRT, BELT, BOOTS, FEATHER, GLOVE, CUFF, MOUTH] = WALK_COLORS as [string, string, string, string, string, string, string, string, string];
export const WALK_CELL = 16;
export const OFF_PIXEL: [number, number] = [7, 7];
export const OFF_FRAME = 3;
export const OFF_COLOR = '#3a4467';

function walker(stride: 0 | 1, extras: [number, number, string][] = []): Image {
  const f = blank(WALK_CELL, WALK_CELL);
  rect(f, 6, 2, 4, 3, HEAD);
  put(f, 8, 3, rgbOf(EYE));
  rect(f, 5, 5, 6, 5, SHIRT);
  rect(f, 5, 8, 6, 1, BELT);
  const [a, b] = stride === 0 ? [5, 9] : [6, 8];
  rect(f, a, 10, 2, 3, BOOTS);
  rect(f, b, 10, 2, 3, BOOTS);
  for (const [x, y, c] of extras) put(f, x, y, rgbOf(c));
  return f;
}

const walkFrames = (third: [number, number, string][] = []): Image[] => [
  walker(0),
  walker(1, [[8, 0, FEATHER]]),
  walker(0, [[4, 6, GLOVE], [11, 6, CUFF], ...third]),
  walker(1, [[7, 4, MOUTH]]),
];

export const walkOfNineColors = (): Buffer => png(strip(walkFrames()));
export const walkWithOnePixelOff = (): Buffer => png(strip(walkFrames([[...OFF_PIXEL, OFF_COLOR]])));

export const FIVE_THOUSAND = 5000;
export function pictureOfFiveThousandColors(): Buffer {
  const img = blank(100, 50);
  for (let i = 0; i < FIVE_THOUSAND; i++) put(img, i % 100, Math.floor(i / 100), [i >> 8, i & 255, 77]);
  return png(img);
}

export const SIXTY_FOUR = Array.from({ length: 64 }, (_, k) => `#${[k * 4, 255 - k * 4, (k * 37) % 256].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
export const PICTURE_CELL = 8;
export function pictureOfSixtyFourColors(): Buffer {
  const img = blank(64, 8);
  SIXTY_FOUR.forEach((c, k) => rect(img, Math.floor(k / 8) * 8, k % 8, 8, 1, c));
  return png(img);
}

export const DOUBLED = '#14121c';
export const DOUBLED_COLORS = [DOUBLED, '#3a4466', '#5d8aa8', DOUBLED, '#c9d4dd', '#b85c38'];
export const doubledGpl = (): Buffer => gplOf('doubled', DOUBLED_COLORS);
export const swatchOf = (color: string): Buffer => png(rect(blank(16, 16), 0, 0, 16, 16, color));

export const BAD_HEX_LINE = 3;
export const fiveDigitHex = (): Buffer => Buffer.from(['#1b1f2a', '4a2c40', '3a446', '#a33b3b', ''].join('\n'));

export const palCountingSixteenOverFifteen = (): Buffer => palOf(16, SIXTEEN.slice(0, 15));

export const RGBA_KEPT = ['#1b1f2a', '#4a2c40', '#a33b3b', '#d9773f'];
export const rgbaGplClearFirst = (): Buffer =>
  Buffer.from(['GIMP Palette', 'Name: clear-first', 'Channels: RGBA', '#', '  0   0   0   0', ...RGBA_KEPT.map((c) => `${triple(c)} 255`), ''].join('\n'));
