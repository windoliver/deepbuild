export type V3 = [number, number, number];
export type Rgb = [number, number, number];

interface Hair { melanin: number; redness: number; roughness: number; azimuthal_roughness: number; tilt: number; ior: number }
export type HairField = Partial<Hair>;

const HAIR_DEFAULTS: Hair = { melanin: 0.3, redness: 0, roughness: 0.3, azimuthal_roughness: 0.3, tilt: 2, ior: 1.55 };
const EUMELANIN_SIGMA_A: Rgb = [0.419, 0.697, 1.37];
const PHEOMELANIN_SIGMA_A: Rgb = [0.187, 0.4, 1.05];
const H_STEPS = 8192;

const withDefaults = (field: HairField): Hair => ({ ...HAIR_DEFAULTS, ...field });
export const rad = (deg: number): number => (deg * Math.PI) / 180;
export const deg = (r: number): number => (r * 180) / Math.PI;

function melaninConcentration(melanin: number): number {
  return -Math.log(Math.max(1 - melanin, 1e-4));
}

function sigmaA(melanin: number, redness: number): Rgb {
  const c = melaninConcentration(melanin);
  const eu = c * (1 - redness);
  const pheo = c * redness;
  return [0, 1, 2].map((k) => eu * EUMELANIN_SIGMA_A[k]! + pheo * PHEOMELANIN_SIGMA_A[k]!) as Rgb;
}

function longitudinalVariance(roughness: number): [number, number, number] {
  const v = (0.726 * roughness + 0.812 * roughness ** 2 + 3.7 * roughness ** 20) ** 2;
  return [v, v / 4, 4 * v];
}

function azimuthalScale(azimuthalRoughness: number): number {
  return Math.sqrt(Math.PI / 8) * (0.265 * azimuthalRoughness + 1.194 * azimuthalRoughness ** 2 + 5.372 * azimuthalRoughness ** 22);
}

function logI0(x: number): number {
  if (x < 30) {
    let term = 1;
    let sum = 1;
    for (let i = 1; i < 400; i++) {
      term *= (x * x) / (4 * i * i);
      sum += term;
      if (term < sum * 1e-17) break;
    }
    return Math.log(sum);
  }
  const y = 1 / (8 * x);
  const series = 1 + y + (9 * y * y) / 2 + (225 * y ** 3) / 6 + (11025 * y ** 4) / 24 + (893025 * y ** 5) / 120;
  return x - 0.5 * Math.log(2 * Math.PI * x) + Math.log(series);
}

function longitudinal(cosI: number, cosO: number, sinI: number, sinO: number, v: number): number {
  const a = (cosI * cosO) / v;
  const b = (sinI * sinO) / v;
  return Math.exp(logI0(a) - b - 1 / v - Math.log(v) - Math.log(1 - Math.exp(-2 / v)));
}

function fresnelDielectric(cosI0: number, eta0: number): number {
  let cosI = Math.min(Math.max(cosI0, -1), 1);
  let eta = eta0;
  if (cosI < 0) { eta = 1 / eta; cosI = -cosI; }
  const sin2T = (1 - cosI * cosI) / (eta * eta);
  if (sin2T >= 1) return 1;
  const cosT = Math.sqrt(1 - sin2T);
  const parl = (eta * cosI - cosT) / (eta * cosI + cosT);
  const perp = (cosI - eta * cosT) / (cosI + eta * cosT);
  return (parl * parl + perp * perp) / 2;
}

function logistic(x: number, s: number): number {
  const e = Math.exp(-Math.abs(x) / s);
  return e / (s * (1 + e) ** 2);
}
const logisticCdf = (x: number, s: number): number => 1 / (1 + Math.exp(-x / s));

function trimmedLogistic(x: number, s: number): number {
  return logistic(x, s) / (logisticCdf(Math.PI, s) - logisticCdf(-Math.PI, s));
}

function wrapAngle(x: number): number {
  let d = x;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

interface FiberAngles { sinThetaI: number; cosThetaI: number; sinThetaO: number; cosThetaO: number; phi: number }

function fiberAngles(wi: V3, wo: V3): FiberAngles {
  const ni = Math.hypot(...wi);
  const no = Math.hypot(...wo);
  const sinThetaI = wi[0] / ni;
  const sinThetaO = wo[0] / no;
  return {
    sinThetaI, cosThetaI: Math.sqrt(Math.max(0, 1 - sinThetaI ** 2)),
    sinThetaO, cosThetaO: Math.sqrt(Math.max(0, 1 - sinThetaO ** 2)),
    phi: Math.atan2(wi[2], wi[1]) - Math.atan2(wo[2], wo[1]),
  };
}

function shiftedOutgoing(p: number, sinThetaO: number, cosThetaO: number, tiltDeg: number): [number, number] {
  const alpha = rad(tiltDeg);
  const k = p === 0 ? -2 * alpha : p === 1 ? alpha : 4 * alpha;
  const s = sinThetaO * Math.cos(k) + cosThetaO * Math.sin(k);
  const c = Math.abs(cosThetaO * Math.cos(k) - sinThetaO * Math.sin(k));
  return [s, c];
}

export function lobes(field: HairField, wi: V3, wo: V3): [Rgb, Rgb, Rgb] {
  const hair = withDefaults(field);
  const a = fiberAngles(wi, wo);
  const eta = hair.ior;
  const sigma = sigmaA(hair.melanin, hair.redness);
  const v = longitudinalVariance(hair.roughness);
  const s = azimuthalScale(hair.azimuthal_roughness);
  const sinThetaT = a.sinThetaO / eta;
  const cosThetaT = Math.sqrt(Math.max(0, 1 - sinThetaT ** 2));
  const etap = Math.sqrt(Math.max(0, eta * eta - a.sinThetaO ** 2)) / a.cosThetaO;
  const m = [0, 1, 2].map((p) => {
    const [sinO, cosO] = shiftedOutgoing(p, a.sinThetaO, a.cosThetaO, hair.tilt);
    return longitudinal(a.cosThetaI, cosO, a.sinThetaI, sinO, v[p]!);
  });
  const n: Rgb[] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const dGamma = Math.PI / H_STEPS;
  for (let j = 0; j < H_STEPS; j++) {
    const gammaO = -Math.PI / 2 + (j + 0.5) * dGamma;
    const h = Math.sin(gammaO);
    const weight = 0.5 * Math.cos(gammaO) * dGamma;
    const f = fresnelDielectric(a.cosThetaO * Math.cos(gammaO), eta);
    const sinGammaT = h / etap;
    const cosGammaT = Math.sqrt(Math.max(0, 1 - sinGammaT ** 2));
    const gammaT = Math.asin(Math.min(1, Math.max(-1, sinGammaT)));
    for (let c = 0; c < 3; c++) {
      const t = Math.exp(-sigma[c]! * ((2 * cosGammaT) / cosThetaT));
      const ap = [f, (1 - f) ** 2 * t, (1 - f) ** 2 * t * t * f];
      for (let p = 0; p < 3; p++) {
        const big = 2 * p * gammaT - 2 * gammaO + p * Math.PI;
        n[p]![c] = n[p]![c]! + weight * ap[p]! * trimmedLogistic(wrapAngle(a.phi - big), s);
      }
    }
  }
  return [0, 1, 2].map((p) => n[p]!.map((x) => x * m[p]!) as Rgb) as [Rgb, Rgb, Rgb];
}

export function fiberLobe(field: HairField, wi: V3, wo: V3): Rgb {
  const [r, tt, trt] = lobes(field, wi, wo);
  return [0, 1, 2].map((c) => r[c]! + tt[c]! + trt[c]!) as Rgb;
}

export function fromAngles(thetaDeg: number, phiDeg: number): V3 {
  const t = rad(thetaDeg);
  const p = rad(phiDeg);
  return [Math.sin(t), Math.cos(t) * Math.cos(p), Math.cos(t) * Math.sin(p)];
}

const PAIR_HAIRS: HairField[] = [
  {},
  { melanin: 0.6, redness: 0.8, roughness: 0.25, azimuthal_roughness: 0.5 },
  { melanin: 0.1, redness: 0.3, roughness: 0.45, azimuthal_roughness: 0.25, tilt: 3, ior: 1.6 },
  { melanin: 0.85, roughness: 0.35, azimuthal_roughness: 0.4, tilt: 1 },
];

export interface Pair { hair: HairField; wi: V3; wo: V3; thetaI: number; thetaO: number; phiO: number; phi: number }

const LEAST_LOBE = 2e-3;

export function samplePairs(seed: number, count: number): Pair[] {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a: number, b: number): number => a + (b - a) * next();
  const pairs: Pair[] = [];
  while (pairs.length < count) {
    const thetaO = between(-60, 60);
    const phiO = between(30, 150);
    const thetaI = between(-75, 75);
    const phi = between(-180, 180);
    const pair = { hair: PAIR_HAIRS[pairs.length % PAIR_HAIRS.length]!, wi: fromAngles(thetaI, phiO + phi), wo: fromAngles(thetaO, phiO), thetaI, thetaO, phiO, phi };
    if (Math.min(...fiberLobe(pair.hair, pair.wi, pair.wo)) >= LEAST_LOBE) pairs.push(pair);
  }
  return pairs;
}

export function highlightOffset(lightDeg: number, peakPsiDeg: number): number {
  return lightDeg - 2 * peakPsiDeg;
}

export function peakOfLog(psi: readonly number[], values: readonly number[]): number {
  let best = 0;
  for (let k = 1; k < values.length; k++) if (values[k]! > values[best]!) best = k;
  const keep = psi.map((x, k) => ({ x, y: values[k]! })).filter((q) => q.y >= 0.8 * values[best]! && q.y > 0);
  const n = keep.length;
  if (n < 3) return psi[best]!;
  const x0 = psi[best]!;
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
  for (const q of keep) {
    const x = q.x - x0;
    const y = Math.log(q.y);
    s0 += 1; s1 += x; s2 += x * x; s3 += x ** 3; s4 += x ** 4;
    t0 += y; t1 += x * y; t2 += x * x * y;
  }
  const det = s4 * (s2 * s0 - s1 * s1) - s3 * (s3 * s0 - s1 * s2) + s2 * (s3 * s1 - s2 * s2);
  const a = (t2 * (s2 * s0 - s1 * s1) - s3 * (t1 * s0 - s1 * t0) + s2 * (t1 * s1 - s2 * t0)) / det;
  const b = (s4 * (t1 * s0 - s1 * t0) - t2 * (s3 * s0 - s1 * s2) + s2 * (s3 * t0 - t1 * s2)) / det;
  if (!(a < 0)) return psi[best]!;
  return x0 - b / (2 * a);
}
