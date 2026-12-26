export type Rgb = [number, number, number];
export interface Lobes {
  baseColor: Rgb; metallic: number; roughness: number; specularLevel: number; specularColor: Rgb; ior: number;
  coat: number; coatRoughness: number;
  sheen: { weight: number; color: Rgb; roughness: number };
  iridescence: { weight: number; ior: number; thickness: number };
}

const RINGS = 192;
const SPOKES = 192;
const GRAZING = 1e-6;
const FILM_ORDERS = [1, 2];
const REC709_FROM_XYZ = [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]];
const SENSITIVITY = {
  value: [5.4856e-13, 4.4201e-13, 5.2481e-13], position: [1.681e6, 1.7953e6, 2.2084e6], variance: [4.3278e9, 9.3046e9, 6.6121e9],
  secondLobe: { value: 9.747e-14, position: 2.2399e6, variance: 4.5282e9 }, norm: 1.0685e-7,
};

const channels = (f: (c: 0 | 1 | 2) => number): Rgb => [f(0), f(1), f(2)];
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const schlick = (f0: number, f90: number, cosine: number): number => f0 + (f90 - f0) * (1 - cosine) ** 5;
const reflectance = (inner: number, outer: number): number => ((inner - outer) / (inner + outer)) ** 2;
const alphaOf = (roughness: number): number => roughness * roughness;

function ggxVisibility(nl: number, nv: number, alpha: number): number {
  const a2 = alpha * alpha;
  return 0.5 / (nl * Math.sqrt(nv * nv * (1 - a2) + a2) + nv * Math.sqrt(nl * nl * (1 - a2) + a2));
}

function sheenLambda(cosine: number, alpha: number): number {
  const t = (1 - alpha) ** 2;
  const [a, b, c, d, e] = [mix(21.5473, 25.3245, t), mix(3.82987, 3.32435, t), mix(0.19823, 0.16801, t), mix(-1.9776, -1.27393, t), mix(-4.32054, -4.85967, t)];
  const fitted = (x: number): number => a / (1 + b * x ** c) + d * x + e;
  return Math.exp(cosine < 0.5 ? fitted(cosine) : 2 * fitted(0.5) - fitted(1 - cosine));
}
function sheenLobe(nl: number, nv: number, nh: number, alpha: number): number {
  const distribution = ((2 + 1 / alpha) * Math.max(0, 1 - nh * nh) ** (0.5 / alpha)) / (2 * Math.PI);
  return distribution / ((1 + sheenLambda(nv, alpha) + sheenLambda(nl, alpha)) * 4 * nv * nl);
}

interface Pair { nl: number; nh: number; vh: number }
function overHalfVectors(nv: number, alpha: number, visit: (p: Pair, weight: number) => void): void {
  const sinView = Math.sqrt(1 - nv * nv);
  for (let i = 0; i < RINGS; i++) {
    const u = (i + 0.5) / RINGS;
    const nh = Math.sqrt((1 - u) / (1 + (alpha * alpha - 1) * u));
    const sinHalf = Math.sqrt(1 - nh * nh);
    for (let j = 0; j < SPOKES; j++) {
      const vh = sinView * sinHalf * Math.cos((Math.PI * (j + 0.5)) / SPOKES) + nv * nh;
      const nl = 2 * vh * nh - nv;
      if (vh > 0 && nl > 0) visit({ nl, nh, vh }, (4 * vh * nl) / nh / (RINGS * SPOKES));
    }
  }
}
function overCosineLobe(nv: number, visit: (p: Pair, weight: number) => void): void {
  const sinView = Math.sqrt(1 - nv * nv);
  for (let i = 0; i < RINGS; i++) {
    const u = (i + 0.5) / RINGS;
    const nl = u * u;
    const sinLight = Math.sqrt(1 - nl * nl);
    for (let j = 0; j < SPOKES; j++) {
      const lv = sinView * sinLight * Math.cos((Math.PI * (j + 0.5)) / SPOKES) + nv * nl;
      const halfLength = Math.sqrt(2 + 2 * lv);
      visit({ nl, nh: (nl + nv) / halfLength, vh: halfLength / 2 }, (4 * nl * u) / (RINGS * SPOKES));
    }
  }
}

function ggxAlbedo(nv: number, alpha: number): number {
  let sum = 0;
  overHalfVectors(nv, alpha, ({ nl }, weight) => { sum += ggxVisibility(nl, nv, alpha) * weight; });
  return sum;
}
function sheenAlbedo(nv: number, alpha: number): number {
  let sum = 0;
  overCosineLobe(nv, ({ nl, nh }, weight) => { sum += Math.PI * sheenLobe(nl, nv, nh, alpha) * weight; });
  return sum;
}

function filmSensitivity(pathDifference: number, shift: Rgb): Rgb {
  const phase = 2 * Math.PI * pathDifference * 1e-9;
  const lobe = (value: number, position: number, variance: number, by: number): number =>
    value * Math.sqrt(2 * Math.PI * variance) * Math.cos(position * phase + by) * Math.exp(-phase * phase * variance);
  const { value, position, variance, secondLobe, norm } = SENSITIVITY;
  const xyz = channels((c) => lobe(value[c]!, position[c]!, variance[c]!, shift[c]));
  xyz[0] += lobe(secondLobe.value, secondLobe.position, secondLobe.variance, shift[0]);
  return channels((c) => REC709_FROM_XYZ[c]!.reduce((sum, k, i) => sum + (k * xyz[i]!) / norm, 0));
}
export function filmFresnel(filmIor: number, thickness: number, baseF0: Rgb, cosine: number): Rgb {
  const cosInside2 = 1 - (1 - cosine * cosine) / (filmIor * filmIor);
  if (cosInside2 < 0) return [1, 1, 1];
  const cosInside = Math.sqrt(cosInside2);
  const outer = schlick(reflectance(filmIor, 1), 1, cosine);
  const through = 1 - outer;
  const baseIor = channels((c) => { const s = Math.sqrt(Math.min(baseF0[c] + 0.0001, 0.9999)); return (1 + s) / (1 - s); });
  const inner = channels((c) => schlick(reflectance(baseIor[c], filmIor), 1, cosInside));
  const shift = channels((c) => (filmIor < 1 ? 0 : Math.PI) + (baseIor[c] < filmIor ? Math.PI : 0));
  const roundTrip = channels((c) => Math.min(Math.max(outer * inner[c], 1e-5), 0.9999));
  const single = channels((c) => (through * through * inner[c]) / (1 - roundTrip[c]));
  const total = channels((c) => outer + single[c]);
  const amplitude = channels((c) => single[c] - through);
  for (const order of FILM_ORDERS) {
    const wave = filmSensitivity(order * 2 * filmIor * thickness * cosInside, channels((c) => order * shift[c]));
    for (const c of [0, 1, 2] as const) { amplitude[c] *= Math.sqrt(roundTrip[c]); total[c] += amplitude[c] * 2 * wave[c]; }
  }
  return channels((c) => Math.max(total[c], 0));
}

export function directionalAlbedo(m: Lobes, viewDegrees: number): Rgb {
  const nv = Math.max(Math.cos((viewDegrees * Math.PI) / 180), GRAZING);
  const alpha = alphaOf(m.roughness);
  const strength = 2 * m.specularLevel;
  const dielectricF0 = channels((c) => Math.min(reflectance(m.ior, 1) * m.specularColor[c], 1) * strength);
  const film = m.iridescence;
  const fresnel = (f0: Rgb, f90: number, cosine: number): Rgb => {
    const plain = channels((c) => schlick(f0[c], f90, cosine));
    if (film.weight === 0) return plain;
    const thin = filmFresnel(film.ior, film.thickness, f0, cosine);
    return channels((c) => mix(plain[c], thin[c], film.weight));
  };
  const singleScatter = ggxAlbedo(nv, alpha);
  const addedBack = (f0: number): number => 1 + f0 * (1 / singleScatter - 1);

  const base: Rgb = [0, 0, 0];
  overHalfVectors(nv, alpha, ({ nl, vh }, weight) => {
    const lobe = ggxVisibility(nl, nv, alpha) * weight;
    const [dielectric, metal] = [fresnel(dielectricF0, strength, vh), fresnel(m.baseColor, 1, vh)];
    for (const c of [0, 1, 2] as const) base[c] += lobe * mix(dielectric[c] * addedBack(dielectricF0[c]), metal[c] * addedBack(m.baseColor[c]), m.metallic);
  });
  overCosineLobe(nv, ({ vh }, weight) => {
    const share = weight * (1 - m.metallic) * (1 - Math.max(...fresnel(dielectricF0, strength, vh)));
    for (const c of [0, 1, 2] as const) base[c] += share * m.baseColor[c];
  });

  const sheen = m.sheen.weight > 0 ? m.sheen.weight * sheenAlbedo(nv, alphaOf(m.sheen.roughness)) : 0;
  const underSheen = 1 - sheen * Math.max(...m.sheen.color);
  const coatShare = m.coat * schlick(0.04, 1, nv);
  const coat = coatShare > 0 ? ggxAlbedo(nv, alphaOf(m.coatRoughness)) : 0;
  return channels((c) => (1 - coatShare) * (base[c] * underSheen + m.sheen.color[c] * sheen) + coatShare * coat);
}
