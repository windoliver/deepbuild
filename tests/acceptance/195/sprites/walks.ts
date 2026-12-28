import { blank, png, put, rect, rgbOf, strip, type Image } from './helpers.ts';

export const CELL = 16;
export const WALK_PALETTE = ['#14121c', '#3a4466', '#5d8aa8', '#c9d4dd', '#b85c38', '#e0a96d', '#4a7c59', '#a3c585'];
const SKIN = '#e0a96d';
const SHIRT = '#3a4466';
const BOOTS = '#14121c';
const BODY = '#5d8aa8';
const MARK = '#c9d4dd';
export const OFF_SHIRT = '#3a4467';

function walker(stride: 0 | 1, drop = 0, shirt = SHIRT): Image {
  const f = blank(CELL, CELL);
  rect(f, 6, 2 + drop, 4, 3, SKIN);
  rect(f, 5, 5 + drop, 6, 5, shirt);
  const [a, b] = stride === 0 ? [5, 9] : [6, 8];
  rect(f, a, 10 + drop, 2, 3, BOOTS);
  rect(f, b, 10 + drop, 2, 3, BOOTS);
  return f;
}
export const walkOfFour = (): Buffer => png(strip([walker(0), walker(1), walker(0), walker(1)]));
export const walkThirdFrameDropped3px = (): Buffer => png(strip([walker(0), walker(1), walker(0, 3), walker(1)]));
export const walkFourthFrameOffPalette = (): Image => strip([walker(0), walker(1), walker(0), walker(1, 0, OFF_SHIRT)]);

function stepper(leg: number, speck = false): Image {
  const f = blank(CELL, CELL);
  rect(f, 2, 2, 12, 8, BODY);
  rect(f, 3 + leg, 10, 4, 4, BOOTS);
  if (speck) put(f, 7, 5, rgbOf(MARK));
  return f;
}
export const loopingWalkOfSix = (): Buffer => png(strip([0, 1, 2, 3, 2, 1].map((leg) => stepper(leg))));
export const walkWhoseWrapSnaps = (): Buffer => png(strip([0, 1, 2, 3, 4, 5].map((leg) => stepper(leg))));
export const walkRepeatingItsFirstHalf = (): Buffer => png(strip([0, 1, 2, 0, 1, 2].map((leg, i) => stepper(leg, i === 4))));

export const frameOf = (img: Image, k: number): Image => {
  const f = blank(img.height, img.height);
  for (let y = 0; y < img.height; y++) f.rgba.set(img.rgba.subarray((y * img.width + (k - 1) * img.height) * 4, (y * img.width + k * img.height) * 4), y * img.height * 4);
  return f;
};
