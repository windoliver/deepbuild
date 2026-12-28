import { oklab } from '../check/colour.mjs';

export const HOLD = 0.02;
export const CLEAR = -1;
const STAYS_CLEAR = 153;
const STAYS_OPAQUE = 102;

export const holdOf = (pixel, plant) => (plant === 'snap_each_frame_alone' ? 0 : pixel.hold ?? HOLD);

export function holding(rgbs, nearest, hold, plant) {
  const labs = rgbs.map(([r, g, b]) => oklab(r, g, b));
  const far = (lab, i) => Math.sqrt((labs[i][0] - lab[0]) ** 2 + (labs[i][1] - lab[1]) ** 2 + (labs[i][2] - lab[2]) ** 2);
  const second = (lab, first) => {
    let best = -1;
    for (let i = 0; i < labs.length; i++) if (i !== first && (best < 0 || far(lab, i) < far(lab, best))) best = i;
    return best;
  };
  const seen = new Map();
  const colorOf = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let color = seen.get(key);
    if (color === undefined) {
      const near = nearest(r, g, b);
      const lab = oklab(r, g, b);
      seen.set(key, (color = { lab, near, off: far(lab, near) }));
    }
    return color;
  };
  return (was, now, r, g, b, a) => {
    if (was === CLEAR) return a <= STAYS_CLEAR ? CLEAR : now;
    if (a < STAYS_OPAQUE) return CLEAR;
    const { lab, near, off } = colorOf(r, g, b);
    if (near === was) return was;
    if (plant === 'hold_while_second_nearest') return second(lab, near) === was ? was : near;
    return far(lab, was) - off <= hold ? was : near;
  };
}

export function changes(a, b) {
  let n = 0;
  for (let p = 0; p < a.length; p++) if (a[p] !== b[p]) n++;
  return n;
}
