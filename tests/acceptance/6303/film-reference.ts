export type Rgb = [number, number, number];
export interface Film { weight: number; ior: number; thickness: number }
export interface FilmedMetal { color: Rgb; roughness: number; film: Film }
export interface Grid { rings: number; around: number }

const AIR = 1;
const HIGHEST_F0 = 0.9999;
export const F0_GUARD = 0.0001;
const NANOMETRE = 1e-9;
const VAL: Rgb = [5.4856e-13, 4.4201e-13, 5.2481e-13];
const POS: Rgb = [1.681e6, 1.7953e6, 2.2084e6];
const VAR: Rgb = [4.3278e9, 9.3046e9, 6.6121e9];
const SECOND_X = { val: 9.747e-14, pos: 2.2399e6, variance: 4.5282e9 };
const XYZ_SCALE = 1.0685e-7;
const REC709_FROM_XYZ: readonly Rgb[] = [
  [3.2404542, -1.5371385, -0.4985314],
  [-0.969266, 1.8760108, 0.041556],
  [0.0556434, -0.2040259, 1.0572252],
];
const GRID: Grid = { rings: 512, around: 256 };
const COARSE: Grid = { rings: 128, around: 64 };
const MEAN_STEPS = 64;

const sq = (x: number): number => x * x;
const clamp = (x: number, lo: number, hi: number): number => Math.min(Math.max(x, lo), hi);
const channels = (f: (c: 0 | 1 | 2) => number): Rgb => [f(0), f(1), f(2)];

const schlick = (f0: number, cosine: number): number => f0 + (1 - f0) * Math.pow(clamp(1 - cosine, 0, 1), 5);
const f0Between = (transmitted: number, incident: number): number => sq((transmitted - incident) / (transmitted + incident));
const iorOf = (f0: number): number => (1 + Math.sqrt(f0)) / (1 - Math.sqrt(f0));

function sensitivity(pathDifference: number, shift: Rgb): Rgb {
  const phase = 2 * Math.PI * pathDifference * NANOMETRE;
  const wave = (val: number, pos: number, variance: number, at: number): number =>
    (val * Math.sqrt(2 * Math.PI * variance) * Math.cos(pos * phase + at) * Math.exp(-sq(phase) * variance)) / XYZ_SCALE;
  const xyz = channels((c) => wave(VAL[c], POS[c], VAR[c], shift[c]));
  xyz[0] += wave(SECOND_X.val, SECOND_X.pos, SECOND_X.variance, shift[0]);
  return channels((c) => REC709_FROM_XYZ[c]!.reduce((sum, weight, k) => sum + weight * xyz[k]!, 0));
}

export function filmFresnel({ ior, thickness }: Film, baseF0: Rgb, cosine: number, guard = F0_GUARD): Rgb {
  const cosineInside = Math.sqrt(1 - sq(AIR / ior) * (1 - sq(cosine)));
  const outer = schlick(f0Between(ior, AIR), cosine);
  const through = 1 - outer;
  const baseIor = channels((c) => iorOf(Math.min(baseF0[c] + guard, HIGHEST_F0)));
  const inner = channels((c) => schlick(f0Between(baseIor[c], ior), cosineInside));
  const phase = channels((c) => (ior < AIR ? 0 : Math.PI) + (baseIor[c] < ior ? Math.PI : 0));
  const pathDifference = 2 * ior * thickness * cosineInside;
  const squared = channels((c) => clamp(outer * inner[c], 1e-5, 0.9999));
  const between = channels((c) => (sq(through) * inner[c]) / (1 - squared[c]));
  const [first, second] = [1, 2].map((order) => sensitivity(order * pathDifference, channels((c) => order * phase[c]))) as [Rgb, Rgb];
  return channels((c) => Math.max(outer + between[c] + 2 * (between[c] - through) * (Math.sqrt(squared[c]) * first[c] + squared[c] * second[c]), 0));
}

const distribution = (nh: number, a2: number): number => a2 / (Math.PI * sq(sq(nh) * (a2 - 1) + 1));
const visibility = (nl: number, nv: number, a2: number): number => 0.5 / (nv * Math.sqrt(a2 + (1 - a2) * sq(nl)) + nl * Math.sqrt(a2 + (1 - a2) * sq(nv)));
export function whiteLobe(roughness: number, nh: number, nl: number, nv: number): number {
  const a2 = sq(sq(roughness));
  return distribution(nh, a2) * visibility(nl, nv, a2) * nl;
}

type Fresnel = (cosine: number) => Rgb;
const WHITE: Fresnel = () => [1, 1, 1];
function singleScatter(fresnel: Fresnel, roughness: number, nv: number, { rings, around }: Grid): Rgb {
  const a2 = sq(sq(roughness));
  const across = Math.sqrt(1 - sq(nv));
  const total: Rgb = [0, 0, 0];
  for (let i = 0; i < rings; i++) {
    const w = (i + 0.5) / rings;
    const nh = w / Math.sqrt(sq(w) + a2 * (1 - sq(w)));
    const sine = Math.sqrt(Math.max(1 - sq(nh), 0));
    for (let j = 0; j < around; j++) {
      const vh = across * sine * Math.cos((Math.PI * (j + 0.5)) / around) + nv * nh;
      const nl = 2 * vh * nh - nv;
      if (vh <= 0 || nl <= 0) continue;
      const share = ((2 * i + 1) / sq(rings) / around) * visibility(nl, nv, a2) * nl * 4 * (vh / nh);
      const reflected = fresnel(vh);
      for (const c of [0, 1, 2] as const) total[c] += share * reflected[c];
    }
  }
  return total;
}
const whiteShare = (roughness: number, nv: number, grid: Grid): number => singleScatter(WHITE, roughness, nv, grid)[0];

interface Part { share: number; fresnel: Fresnel; gain: (nv: number, grid: Grid) => Rgb }
function barePart({ color, roughness, film }: FilmedMetal): Part {
  const fresnel: Fresnel = (cosine) => channels((c) => schlick(color[c], cosine));
  const gain = (nv: number, grid: Grid): Rgb => {
    const [white, single] = [whiteShare(roughness, nv, grid), singleScatter(fresnel, roughness, nv, grid)];
    let mean = 0;
    for (let k = 0; k < MEAN_STEPS; k++) mean += ((2 * k + 1) / sq(MEAN_STEPS)) * whiteShare(roughness, (k + 0.5) / MEAN_STEPS, COARSE);
    return channels((c) => {
      const average = color[c] + (1 - color[c]) / 21;
      return 1 + ((sq(average) * mean) / (1 - average * (1 - mean))) * ((1 - white) / single[c]);
    });
  };
  return { share: 1 - film.weight, fresnel, gain };
}
function filmPart({ color, roughness, film }: FilmedMetal, guard: number): Part {
  const fresnel: Fresnel = (cosine) => filmFresnel(film, color, cosine, guard);
  const gain = (nv: number, grid: Grid): Rgb => {
    const [facing, white] = [fresnel(1), whiteShare(roughness, nv, grid)];
    return channels((c) => 1 + facing[c] * (1 / white - 1));
  };
  return { share: film.weight, fresnel, gain };
}
function mixed(metal: FilmedMetal, guard: number, nv: number, grid: Grid, reflected: (fresnel: Fresnel) => Rgb): Rgb {
  const parts = [barePart(metal), filmPart(metal, guard)].filter(({ share }) => share > 0);
  const each = parts.map(({ share, fresnel, gain }) => ({ share, light: reflected(fresnel), gained: gain(nv, grid) }));
  return channels((c) => each.reduce((sum, { share, light, gained }) => sum + share * light[c] * gained[c], 0));
}

export function albedo(metal: FilmedMetal, viewDegrees: number, grid = GRID): Rgb {
  const nv = Math.cos((viewDegrees * Math.PI) / 180);
  return mixed(metal, F0_GUARD, nv, grid, (fresnel) => singleScatter(fresnel, metal.roughness, nv, grid));
}
export function reflectance(metal: FilmedMetal, nv: number, vh: number, guard = F0_GUARD): Rgb {
  return mixed(metal, guard, nv, GRID, (fresnel) => fresnel(vh));
}
