const LN2_HI = 6.93147180369123816490e-01;
const LN2_LO = 1.90821492927058770002e-10;
const view = new DataView(new ArrayBuffer(8));

function split(x) {
  view.setFloat64(0, x);
  let e = ((view.getUint32(0) >>> 20) & 0x7ff) - 1023;
  view.setUint32(0, (view.getUint32(0) & 0x800fffff) | 0x3ff00000);
  let m = view.getFloat64(0);
  if (m > Math.SQRT2) { m /= 2; e += 1; }
  return [m, e];
}

export function ln(x) {
  if (!(x > 0) || !Number.isFinite(x) || x < 2.2250738585072014e-308) throw Error(`ln of ${x}`);
  const [m, e] = split(x);
  const s = (m - 1) / (m + 1);
  const s2 = s * s;
  let term = s;
  let sum = 0;
  for (let k = 1; k <= 41; k += 2) { sum += term / k; term *= s2; }
  return e * LN2_HI + (2 * sum + e * LN2_LO);
}

export function exp(x) {
  if (x > 709 || x < -708) throw Error(`exp of ${x}`);
  const k = Math.round(x / LN2_HI);
  const r = x - k * LN2_HI - k * LN2_LO;
  let term = 1;
  let sum = 1;
  for (let n = 1; n <= 24; n++) { term = term * r / n; sum += term; }
  view.setUint32(0, ((k + 1023) << 20) >>> 0);
  view.setUint32(4, 0);
  return sum * view.getFloat64(0);
}

export function pow(a, m) {
  if (m === 0.5) return Math.sqrt(a);
  if (m === 1) return a;
  if (m === 0) return 1;
  return exp(m * ln(a));
}

export function tanDegrees(deg) {
  const x = deg * (3.141592653589793 / 180);
  const x2 = x * x;
  let term = x;
  let sin = 0;
  for (let n = 1; n <= 41; n += 2) { sin += term; term = -term * x2 / ((n + 1) * (n + 2)); }
  term = 1;
  let cos = 0;
  for (let n = 0; n <= 40; n += 2) { cos += term; term = -term * x2 / ((n + 1) * (n + 2)); }
  return sin / cos;
}

export function nextUp(x) {
  if (x === 0) return Number.MIN_VALUE;
  view.setFloat64(0, x);
  let hi = view.getUint32(0);
  let lo = view.getUint32(4);
  if (x > 0) { lo = (lo + 1) >>> 0; if (lo === 0) hi = (hi + 1) >>> 0; } else { if (lo === 0) hi = (hi - 1) >>> 0; lo = (lo - 1) >>> 0; }
  view.setUint32(0, hi);
  view.setUint32(4, lo);
  return view.getFloat64(0);
}

const MASK = (1n << 64n) - 1n;
function mix(z) {
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
  return z ^ (z >> 31n);
}

export function draws(seed, index, count) {
  let z = mix((BigInt(seed) & MASK) ^ mix(BigInt(index) + 0x9e3779b97f4a7c15n));
  const out = [];
  for (let k = 0; k < count; k++) {
    z = mix((z + 0x9e3779b97f4a7c15n) & MASK);
    out.push(Number(z >> 11n) / 9007199254740992);
  }
  return out;
}
