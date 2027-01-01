import { estimateOf, num, runGpu, samplesOf, writeAsset, type JsonObject, type V3 } from './helpers.ts';
import { STEPS_OF_ONE, sparseAsset } from './sparse.ts';

const N = 256;
const METRES = 2.56;
const CENTRE: V3 = [131.3, 126.6, 124.9];
const RADIUS = 64;
const SIGMA = 1.5;
const LINES = 200;
const SAMPLES_A_RAY = 2500;
const STARTS_BEFORE = 5;
const MARCH = METRES / N / 16;
export const RAYS = LINES * 2 * SAMPLES_A_RAY;

const inside = (i: number, j: number, k: number): number => ((i + 0.5 - CENTRE[0]) ** 2 + (j + 0.5 - CENTRE[1]) ** 2 + (k + 0.5 - CENTRE[2]) ** 2 <= RADIUS ** 2 ? 1 : 0);

function seeded(from: number): () => number {
  let s = from;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface Ray { origin: V3; dir: V3 }
const along = (r: Ray, t: number): V3 => r.origin.map((o, a) => o + t * r.dir[a]!) as V3;

function linesBothWays(): { ahead: Ray[]; back: Ray[] } {
  const next = seeded(4001); const ahead: Ray[] = []; const back: Ray[] = [];
  const positiveDirection = (): V3 => {
    for (;;) {
      const d: V3 = [next(), next(), next()]; const length = Math.hypot(...d);
      if (length > 0.1 && length <= 1) return d.map((c) => c / length) as V3;
    }
  };
  for (let l = 0; l < LINES; l++) {
    const through = [next(), next(), next()].map((u) => (u - 0.5) * METRES) as V3;
    const dir = positiveDirection(); const reversed = dir.map((c) => -c) as V3;
    ahead.push({ origin: along({ origin: through, dir }, -STARTS_BEFORE), dir });
    back.push({ origin: along({ origin: through, dir: reversed }, -STARTS_BEFORE), dir: reversed });
  }
  return { ahead, back };
}

function trilinear(p: V3): number {
  const g = p.map((c) => (c / METRES + 0.5) * N - 0.5); const base = g.map(Math.floor); const part = g.map((c, a) => c - base[a]!);
  let sum = 0;
  for (let corner = 0; corner < 8; corner++) {
    const o = [corner & 1, (corner >> 1) & 1, corner >> 2];
    sum += o.reduce((w, far, a) => w * (far ? part[a]! : 1 - part[a]!), 1) * inside(base[0]! + o[0]!, base[1]! + o[1]!, base[2]! + o[2]!);
  }
  return sum;
}

interface Expected { transmittance: number; denseLookups: number }
function marched(ray: Ray): Expected {
  let tau = 0; let denseLookups = 0;
  for (let t = MARCH / 2; t < 2 * STARTS_BEFORE; t += MARCH) {
    const p = along(ray, t);
    if (p.some((c) => Math.abs(c) > METRES / 2)) continue;
    const half = (trilinear(p) * SIGMA * MARCH) / 2;
    tau += half;
    denseLookups += SIGMA * Math.exp(-tau) * MARCH;
    tau += half;
  }
  return { transmittance: Math.exp(-tau), denseLookups };
}

export interface Group { mean: number; se: number; reference: number; lookups: number; denseLookups: number; leastLookups: number }
export function togetherOf(a: Group, b: Group): Group {
  return {
    mean: (a.mean + b.mean) / 2, se: Math.hypot(a.se, b.se) / 2, reference: (a.reference + b.reference) / 2,
    lookups: a.lookups + b.lookups, denseLookups: a.denseLookups + b.denseLookups, leastLookups: a.leastLookups + b.leastLookups,
  };
}

export function trackSphere(bin: string, out: string): { ahead: Group; back: Group } {
  const asset = writeAsset(out, sparseAsset(N, (i, j, k) => inside(i, j, k) * STEPS_OF_ONE).bytes);
  const volume: JsonObject = {
    kind: 'smoke', grid: asset.sha, size: [METRES, METRES, METRES],
    medium: { sigma_a: [0.5, 0.5, 0.5], sigma_s: [SIGMA - 0.5, SIGMA - 0.5, SIGMA - 0.5], density: 1, phase: 'isotropic', g: 0 },
  };
  const { ahead, back } = linesBothWays(); const rays = [...ahead, ...back];
  const replies = runGpu(bin, out, rays.map((r, i) => ({ call: 'medium', mode: 'transmittance', volume, assets: { [asset.sha]: asset.path }, ...r, samples: SAMPLES_A_RAY, seed: 40_010_000 + i })));
  const grouped = (from: number): Group => {
    let [mean, variance, reference, lookups, denseLookups, leastLookups] = [0, 0, 0, 0, 0, 0];
    for (let i = from; i < from + LINES; i++) {
      const what = `ray ${i} through the sphere`; const reply = samplesOf(replies[i]!, SAMPLES_A_RAY, what);
      const estimate = estimateOf(reply, what); const expected = marched(rays[i]!);
      mean += estimate.mean[0] / LINES;
      variance += (estimate.se[0] / LINES) ** 2;
      reference += expected.transmittance / LINES;
      lookups += num(reply['lookups'], `${what}: lookups`);
      denseLookups += expected.denseLookups * SAMPLES_A_RAY;
      leastLookups += (1 - expected.transmittance) * SAMPLES_A_RAY;
    }
    return { mean, se: Math.sqrt(variance), reference, lookups, denseLookups, leastLookups };
  };
  return { ahead: grouped(0), back: grouped(LINES) };
}
