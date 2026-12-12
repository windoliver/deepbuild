import { blank, png, rect, strip, type Image } from '../195/sprites/helpers.ts';

export const CELL = 16;
export const WALK_PALETTE = ['#14121c', '#3a4466', '#5d8aa8', '#c9d4dd', '#b85c38', '#e0a96d', '#4a7c59', '#a3c585'];
const SKIN = '#e0a96d';
const SHIRT = '#3a4466';
const BOOTS = '#14121c';
const EYE = '#14121c';
export const OFF_SHIRT = '#3a4467';

function walker(stride: 0 | 1, { drop = 0, shirt = SHIRT, eye = true } = {}): Image {
  const f = blank(CELL, CELL);
  rect(f, 6, 2 + drop, 4, 3, SKIN);
  if (eye) rect(f, 8, 3 + drop, 1, 1, EYE);
  rect(f, 5, 5 + drop, 6, 5, shirt);
  const [a, b] = stride === 0 ? [5, 9] : [6, 8];
  rect(f, a, 10 + drop, 2, 3, BOOTS);
  rect(f, b, 10 + drop, 2, 3, BOOTS);
  return f;
}
export const walkOfFourWithAnEye = (): Buffer => png(strip([walker(0), walker(1), walker(0), walker(1)]));
export const walkOfFourWithoutAnEye = (): Buffer => png(strip([0, 1, 0, 1].map((s) => walker(s as 0 | 1, { eye: false }))));
export const walkThirdFrameDropped3px = (): Buffer => png(strip([walker(0), walker(1), walker(0, { drop: 3 }), walker(1)]));
export const walkFourthFrameOffPalette = (): Image => strip([walker(0), walker(1), walker(0), walker(1, { shirt: OFF_SHIRT })]);
