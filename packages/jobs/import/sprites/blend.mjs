export const MODES = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color_dodge', 'color_burn', 'hard_light', 'soft_light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'add', 'subtract', 'divide'];

const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
function clip(c) {
  const l = lum(c);
  const [n, x] = [Math.min(...c), Math.max(...c)];
  let out = c;
  if (n < 0) out = out.map((v) => l + ((v - l) * l) / (l - n));
  if (x > 1) out = out.map((v) => l + ((v - l) * (1 - l)) / (x - l));
  return out;
}
const setLum = (c, l) => clip(c.map((v) => v + l - lum(c)));
const sat = (c) => Math.max(...c) - Math.min(...c);
function setSat(c, s) {
  const [lo, hi] = [Math.min(...c), Math.max(...c)];
  return hi <= lo ? [0, 0, 0] : c.map((v) => ((v - lo) * s) / (hi - lo));
}
const hard = (b, s) => (s <= 0.5 ? b * 2 * s : b + (2 * s - 1) - b * (2 * s - 1));
const dodge = (b, s) => (b === 0 ? 0 : s >= 1 ? 1 : Math.min(b / (1 - s), 1));
const burn = (b, s) => (b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min((1 - b) / s, 1));
const soft = (b, s) => (s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b));
const divide = (b, s) => (s <= 0 ? (b <= 0 ? 0 : 1) : Math.min(b / s, 1));

const SEPARABLE = [
  (_b, s) => s, (b, s) => b * s, (b, s) => b + s - b * s, (b, s) => hard(s, b), Math.min, Math.max, dodge, burn, hard, soft,
  (b, s) => Math.abs(b - s), (b, s) => b + s - 2 * b * s,
];

export function mix(mode, b, s) {
  if (mode < SEPARABLE.length) return [0, 1, 2].map((i) => SEPARABLE[mode](b[i], s[i]));
  if (mode === 12) return setLum(setSat(s, sat(b)), lum(b));
  if (mode === 13) return setLum(setSat(b, sat(s)), lum(b));
  if (mode === 14) return setLum(s, lum(b));
  if (mode === 15) return setLum(b, lum(s));
  if (mode === 16) return [0, 1, 2].map((i) => Math.min(b[i] + s[i], 1));
  if (mode === 17) return [0, 1, 2].map((i) => Math.max(b[i] - s[i], 0));
  return [0, 1, 2].map((i) => divide(b[i], s[i]));
}

export function draw(buf, i, cs, as, mode) {
  if (as <= 0) return;
  const ab = buf[i + 3];
  const cb = [0, 1, 2].map((c) => (ab > 0 ? buf[i + c] / ab : 0));
  const mixed = mode === 0 ? cs : mix(mode, cb, cs);
  for (let c = 0; c < 3; c += 1) buf[i + c] = as * ((1 - ab) * cs[c] + ab * mixed[c]) + (1 - as) * buf[i + c];
  buf[i + 3] = as + ab * (1 - as);
}

export function toBytes(buf) {
  const out = new Uint8Array(buf.length);
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3];
    const alpha = Math.round(Math.min(a, 1) * 255);
    if (alpha === 0) continue;
    for (let c = 0; c < 3; c += 1) out[i + c] = Math.round(Math.min(Math.max(buf[i + c] / a, 0), 1) * 255);
    out[i + 3] = alpha;
  }
  return out;
}
