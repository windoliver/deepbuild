import {
  add, anisoDV, charlieD, dielectricF0, dot, ggxD, max3, schlick, sheenE, sheenV, smithV, unit, type Lobes, type Rgb, type V3,
} from '../428/reference.ts';
import { splitAlbedo } from '../422-redraft-ac5/reference.ts';
import { cosineOnRoundLobe, stretchOf, type Stretch } from '../428-redraft-6306/reference.ts';

export interface Coat { weight: number; roughness: number; n: V3 }
export interface Grain { along: V3; across: V3 }
export interface Dfg { a: number; b: number }

const rgb = (f: (c: number) => number): Rgb => [f(0), f(1), f(2)];

export function dfgAt(mu: number, alpha: number, cells = 96): Dfg {
  const sv = Math.sqrt(Math.max(0, 1 - mu * mu));
  let a = 0; let b = 0;
  for (let i = 0; i < cells; i++) {
    const u = (i + 0.5) / cells;
    const nh = Math.sqrt((1 - u) / (1 + (alpha * alpha - 1) * u));
    const sh = Math.sqrt(Math.max(0, 1 - nh * nh));
    for (let j = 0; j < cells; j++) {
      const vh = sv * sh * Math.cos((Math.PI * (j + 0.5)) / cells) + mu * nh;
      const nl = 2 * vh * nh - mu;
      if (vh <= 0 || nl <= 0) continue;
      const reflected = (4 * smithV(nl, mu, alpha) * nl * vh) / nh;
      const grazing = (1 - vh) ** 5;
      a += reflected * (1 - grazing); b += reflected * grazing;
    }
  }
  return { a: a / cells ** 2, b: b / cells ** 2 };
}

const means = new Map<number, Dfg>();
export function dfgMean(alpha: number, rings = 48, cells = 48): Dfg {
  const known = means.get(alpha);
  if (known) return known;
  const mean: Dfg = { a: 0, b: 0 };
  for (let i = 0; i < rings; i++) {
    const mu = (i + 0.5) / rings;
    const at = dfgAt(mu, alpha, cells);
    mean.a += (2 * mu * at.a) / rings; mean.b += (2 * mu * at.b) / rings;
  }
  means.set(alpha, mean);
  return mean;
}

export const albedoOf = (f0: number, f90: number, d: Dfg): number => f0 * d.a + f90 * d.b;

export function metalGain(f0: number, toView: Dfg, mean: Dfg): number {
  const white = albedoOf(1, 1, toView);
  const whiteMean = albedoOf(1, 1, mean);
  const fresnelMean = f0 + (1 - f0) / 21;
  const again = (fresnelMean ** 2 * whiteMean) / (1 - fresnelMean * (1 - whiteMean));
  return 1 + (again * (1 - white)) / albedoOf(f0, 1, toView);
}

export const weightedF0 = (m: Lobes): Rgb => dielectricF0(m).map((f) => m.specular * f) as Rgb;

function stretchedDfg(s: Stretch, n: V3, grain: Grain, toward: V3): Dfg {
  const cosine = Math.min(1, dot(n, toward));
  const [a, b] = splitAlbedo(cosineOnRoundLobe(s, grain.along, grain.across, n, toward), s.round);
  const [, added] = splitAlbedo(cosine, Math.hypot(s.along * dot(grain.along, toward), s.across * dot(grain.across, toward), s.round * cosine));
  return { a: a + b - added, b: added };
}

function specularDV(m: Lobes, n: V3, grain: Grain, v: V3, l: V3, widened: number): number {
  const h = unit(add(v, l));
  const alpha = m.roughness ** 2;
  const plain = Math.hypot(alpha, Math.sqrt(widened));
  if (!m.anisotropy) return ggxD(dot(n, h), plain) * smithV(dot(n, l), dot(n, v), plain);
  const stretched = alpha + (1 - alpha) * m.anisotropy.strength ** 2;
  return anisoDV(grain.along, grain.across, n, h, v, l, Math.hypot(stretched, Math.sqrt(widened)), plain);
}

export function bareCos(m: Lobes, n: V3, grain: Grain, v: V3, l: V3, single: number): Rgb {
  const alpha = m.roughness ** 2;
  const nl = dot(n, l);
  const grazing = (1 - dot(v, unit(add(v, l)))) ** 5;
  const stretch = m.anisotropy && stretchOf(m.roughness, m.anisotropy.strength);
  const read = (toward: V3): Dfg => (stretch ? stretchedDfg(stretch, n, grain, toward) : dfgAt(dot(n, toward), alpha));
  const toView = read(v); const toLight = read(l); const mean = dfgMean(stretch ? stretch.round : alpha);
  const f0 = weightedF0(m); const f90 = m.specular;
  const left = (c: number, d: Dfg): number => 1 - albedoOf(f0[c]!, f90, d);
  const dielectric = rgb((c) => (f0[c]! + (f90 - f0[c]!) * grazing) * single + ((m.base[c]! / Math.PI) * left(c, toView) * left(c, toLight)) / left(c, mean));
  const metal = rgb((c) => (m.base[c]! + (1 - m.base[c]!) * grazing) * single * metalGain(m.base[c]!, toView, mean));
  return rgb((c) => ((1 - m.metallic) * dielectric[c]! + m.metallic * metal[c]!) * nl);
}

function underSheen(m: Lobes, n: V3, v: V3, l: V3, base: Rgb): Rgb {
  if (!m.sheen) return base;
  const { color, roughness } = m.sheen;
  const nv = dot(n, v); const nl = dot(n, l);
  const reflected = sheenE(roughness);
  const left = Math.min(1 - max3(color) * reflected(nv), 1 - max3(color) * reflected(nl));
  const lobe = charlieD(roughness, dot(n, unit(add(v, l)))) * sheenV(nl, nv, roughness) * nl;
  return rgb((c) => color[c]! * lobe + base[c]! * left);
}

function underCoat(coat: Coat, v: V3, l: V3, base: Rgb, widened: number): Rgb {
  const nv = dot(coat.n, v); const nl = dot(coat.n, l);
  const alpha = Math.hypot(coat.roughness ** 2, Math.sqrt(widened));
  const share = coat.weight * schlick(0.04, 1, nv);
  const lobe = ggxD(dot(coat.n, unit(add(v, l))), alpha) * smithV(nl, nv, alpha) * nl;
  return rgb((c) => (1 - share) * base[c]! + share * lobe);
}

export function layeredCos(m: Lobes, coat: Coat | null, n: V3, grain: Grain, v: V3, l: V3, widened = 0): Rgb {
  const sheened = underSheen(m, n, v, l, bareCos(m, n, grain, v, l, specularDV(m, n, grain, v, l, widened)));
  return coat ? underCoat(coat, v, l, sheened, widened) : sheened;
}
