import { add, dot, unit, type Rgb, type V3 } from '../428/reference.ts';

export interface Bare { base: Rgb; metallic: number; roughness: number }
interface Albedo { A: (mu: number) => number; B: (mu: number) => number; meanA: number; meanB: number }

const DIELECTRIC_F0 = 0.04;
const STEPS = 128;
export const perChannel = (value: (channel: number) => number): Rgb => [value(0), value(1), value(2)];
const schlick = (f0: number, vh: number): number => f0 + (1 - f0) * (1 - vh) ** 5;

function visibility(nl: number, nv: number, alpha: number): number {
  const a2 = alpha * alpha;
  const smith = (x: number): number => Math.sqrt(a2 + (1 - a2) * x * x);
  return 0.5 / (nv * smith(nl) + nl * smith(nv));
}
export function ggx(n: V3, v: V3, l: V3, alpha: number): number {
  const a2 = alpha * alpha; const nh = dot(n, unit(add(v, l)));
  return (visibility(dot(n, l), dot(n, v), alpha) * a2) / (Math.PI * (nh * nh * (a2 - 1) + 1) ** 2);
}

export function splitAlbedo(mu: number, alpha: number, rings = 512, spokes = 64): [number, number] {
  const a2 = alpha * alpha; const sv = Math.sqrt(1 - mu * mu);
  let A = 0; let B = 0;
  for (let j = 0; j < rings; j++) {
    const u = (j + 0.5) / rings; const nh = Math.sqrt((1 - u) / (1 + (a2 - 1) * u)); const sh = Math.sqrt(1 - nh * nh);
    for (let k = 0; k < spokes; k++) {
      const vh = sv * sh * Math.cos((2 * Math.PI * (k + 0.5)) / spokes) + mu * nh; const nl = 2 * vh * nh - mu;
      if (vh <= 0 || nl <= 0) continue;
      const share = (4 * vh * nl * visibility(nl, mu, alpha)) / nh; const edge = (1 - vh) ** 5;
      A += share * (1 - edge); B += share * edge;
    }
  }
  return [A / (rings * spokes), B / (rings * spokes)];
}

const kept = new Map<number, Albedo>();
export function albedoOf(alpha: number): Albedo {
  const known = kept.get(alpha);
  if (known) return known;
  const rows = Array.from({ length: STEPS + 1 }, (_, i) => splitAlbedo(Math.max(i / STEPS, 1e-3), alpha));
  const read = (part: 0 | 1) => (mu: number): number => {
    const x = Math.min(mu, 1) * STEPS; const i = Math.min(Math.floor(x), STEPS - 1);
    return rows[i]![part] + (rows[i + 1]![part] - rows[i]![part]) * (x - i);
  };
  const cosineMean = (part: 0 | 1): number => rows.reduce((sum, row, i) => sum + (i === STEPS ? 1 : 2) * row[part] * (i / STEPS), 0) / STEPS;
  const made = { A: read(0), B: read(1), meanA: cosineMean(0), meanB: cosineMean(1) };
  kept.set(alpha, made);
  return made;
}

export function dielectricDiffuse(base: Rgb, alpha: number, nv: number, nl: number): Rgb {
  const { A, B, meanA, meanB } = albedoOf(alpha);
  const left = (mu: number): number => 1 - (DIELECTRIC_F0 * A(mu) + B(mu));
  const share = (left(nv) * left(nl)) / (1 - (DIELECTRIC_F0 * meanA + meanB));
  return perChannel((c) => (base[c]! / Math.PI) * share);
}
export const dielectricSpecular = (lobe: number, vh: number): number => lobe * schlick(DIELECTRIC_F0, vh);
export const pastTheDielectricFresnel = (vh: number): number => 1 - schlick(DIELECTRIC_F0, vh);
export function metalSpecular(base: Rgb, alpha: number, nv: number, lobe: number, vh: number): Rgb {
  const { A, B, meanA, meanB } = albedoOf(alpha);
  const white = A(nv) + B(nv); const whiteMean = meanA + meanB;
  return perChannel((c) => {
    const f0 = base[c]!; const mean = f0 + (1 - f0) / 21;
    const again = (mean * mean * whiteMean) / (1 - mean * (1 - whiteMean));
    return lobe * schlick(f0, vh) * (1 + (again * (1 - white)) / (f0 * A(nv) + B(nv)));
  });
}

export function reflected(m: Bare, n: V3, v: V3, l: V3, lobe = ggx(n, v, l, m.roughness ** 2), diffuseKept = 1): Rgb {
  const alpha = m.roughness ** 2; const nv = dot(n, v); const nl = dot(n, l); const vh = dot(v, unit(add(v, l)));
  const diffuse = dielectricDiffuse(m.base, alpha, nv, nl); const metal = metalSpecular(m.base, alpha, nv, lobe, vh);
  return perChannel((c) => ((1 - m.metallic) * (diffuseKept * diffuse[c]! + dielectricSpecular(lobe, vh)) + m.metallic * metal[c]!) * nl);
}
