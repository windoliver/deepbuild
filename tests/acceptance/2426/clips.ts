import { blank, png, rect, strip, type Image } from '../195/sprites/helpers.ts';

export { WALK_PALETTE as PALETTE, walkThirdFrameDropped3px } from '../195/sprites/walks.ts';

const BOOTS = '#14121c';
const SHIRT = '#3a4466';
const BODY = '#5d8aa8';
const BLADE = '#c9d4dd';
const SKIN = '#e0a96d';
const WING = '#4a7c59';

export const RUN_CELL = 48;
export const GROUND_ROW = 42;
export const RUN_GROUND = [1, 2, 5, 6];

interface Stride { lift: number; dx: number; stance: number }

function runner({ lift, dx, stance }: Stride): Image {
  const f = blank(RUN_CELL, RUN_CELL);
  const c = 23 + dx;
  const top = GROUND_ROW - lift - 30;
  rect(f, c - 3, top, 7, 7, SKIN);
  rect(f, c - 4, top + 7, 9, 12, SHIRT);
  rect(f, c - 6, top + 8, 2, 8, SKIN);
  rect(f, c + 5, top + 8, 2, 8, SKIN);
  rect(f, c - stance - 2, top + 19, 3, 12, BOOTS);
  rect(f, c + stance, top + 19, 3, 12, BOOTS);
  return f;
}

const RUN: Stride[] = [
  { lift: 0, dx: 0, stance: 7 },
  { lift: 0, dx: 0, stance: 1 },
  { lift: 4, dx: 1, stance: 6 },
  { lift: 3, dx: 2, stance: 1 },
  { lift: 0, dx: 1, stance: 7 },
  { lift: 0, dx: 0, stance: 1 },
  { lift: 6, dx: 1, stance: 6 },
  { lift: 3, dx: 2, stance: 1 },
];

export const runOfEight = (): Buffer => png(strip(RUN.map(runner)));
export const runThirdFrameSunk3px = (): Buffer => png(strip(RUN.map((s, i) => runner(i === 2 ? { ...s, lift: -3 } : s))));

const ATTACK_CELL = 48;

function attacker(blade: boolean, dx = 0): Image {
  const f = blank(ATTACK_CELL, ATTACK_CELL);
  const c = 18 + dx;
  const top = GROUND_ROW - 36;
  rect(f, c - 2, top, 5, 5, SKIN);
  rect(f, c - 1, top + 5, 3, 20, SHIRT);
  rect(f, c - 2, top + 8, 1, 4, SKIN);
  rect(f, c + 2, top + 8, 1, 4, SKIN);
  rect(f, c - 2, top + 25, 1, 12, BOOTS);
  rect(f, c + 2, top + 25, 1, 12, BOOTS);
  if (blade) rect(f, c + 3, top + 8, 14, 4, BLADE);
  return f;
}

export const attackBladeInFrame3 = (): Buffer => png(strip([attacker(false), attacker(false), attacker(true), attacker(false)]));
export const attackFrame2Shifted3px = (): Buffer => png(strip([attacker(false), attacker(false, 3), attacker(true), attacker(false)]));

const HOVER_CELL = 32;

function hoverer(bob: number, wingsUp: boolean, dx = 0): Image {
  const f = blank(HOVER_CELL, HOVER_CELL);
  const c = 15 + dx;
  const y = 12 + bob;
  rect(f, c - 2, y, 5, 6, BODY);
  const [near, far] = wingsUp ? [y - 1, y - 3] : [y + 3, y + 5];
  rect(f, c - 5, near, 3, 2, WING);
  rect(f, c + 3, near, 3, 2, WING);
  rect(f, c - 8, far, 3, 2, WING);
  rect(f, c + 6, far, 3, 2, WING);
  return f;
}

const HOVER: [number, boolean][] = [[0, true], [2, false], [3, true], [1, false]];

export const hoverBobbing3px = (): Buffer => png(strip(HOVER.map(([bob, up]) => hoverer(bob, up))));
export const hoverFrame3Shifted3px = (): Buffer => png(strip(HOVER.map(([bob, up], i) => hoverer(bob, up, i === 2 ? 3 : 0))));
