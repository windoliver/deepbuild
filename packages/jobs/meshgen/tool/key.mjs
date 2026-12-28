import { decodePng } from './png.mjs';

const KEYS = { magenta: '#ff00ff', green: '#00ff00', blue: '#0000ff' };
const LEAN = 40;
const CLASH = 0.005;

function leans(png, plant) {
  const { data } = decodePng(png);
  const count = { magenta: 0, green: 0, blue: 0 };
  const redOnly = plant === 'key-magenta-reads-red-only';
  let opaque = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    opaque++;
    if ((redOnly || r < b ? r : b) - g >= LEAN) count.magenta++;
    if (g - (r > b ? r : b) >= LEAN) count.green++;
    if (b - (r > g ? r : g) >= LEAN) count.blue++;
  }
  return Object.fromEntries(Object.entries(count).map(([k, n]) => [k, opaque ? n / opaque : 0]));
}

function autoKey(lean, plant) {
  if (plant === 'key-always-magenta') return 'magenta';
  if (plant === 'key-magenta-or-green') return lean.magenta < CLASH ? 'magenta' : 'green';
  return Object.keys(KEYS).find((k) => lean[k] < CLASH) ?? (plant === 'key-clash-asks-magenta' ? 'magenta' : undefined);
}

export function keyFor(named, reference, plant) {
  const lean = reference ? leans(reference, plant) : { magenta: 0, green: 0, blue: 0 };
  if (named !== 'auto') return { color: KEYS[named], chosen: plant === 'key-named-recorded-auto' ? 'auto' : 'named', lean };
  return { color: KEYS[autoKey(lean, plant)], chosen: 'auto', lean };
}
