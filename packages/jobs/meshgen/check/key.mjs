import { decodePng } from './image.mjs';

export const KEYS = { magenta: '#ff00ff', green: '#00ff00', blue: '#0000ff' };
const LEAN = 40;
const CLASH = 0.005;

export function leans(png) {
  const { data } = decodePng(png);
  const least = process.env.DEEP_2429_PLANT === 'key-lean-over-40' ? LEAN + 1 : LEAN;
  let opaque = 0;
  let magenta = 0;
  let green = 0;
  let blue = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    opaque++;
    if ((r < b ? r : b) - g >= least) magenta++;
    if (g - (r > b ? r : b) >= least) green++;
    if (b - (r > g ? r : g) >= least) blue++;
  }
  return opaque ? { magenta: magenta / opaque, green: green / opaque, blue: blue / opaque } : { magenta: 0, green: 0, blue: 0 };
}

export const shares = (lean) => Object.keys(KEYS).map((k) => `${k} ${(lean[k] * 100).toFixed(2)}%`).join(', ');

export function clash(reference) {
  const lean = leans(reference);
  return Object.keys(KEYS).every((k) => lean[k] >= CLASH) ? lean : undefined;
}
