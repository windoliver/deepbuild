import { CELLS, COS_CELLS, DRAWS, PHI_CELLS, type Integral } from './quadrature.ts';

export const LOBES = ['diffuse', 'specular', 'coat', 'sheen', 'transmission', 'fiber'] as const;
export const ROUGHNESSES = [0.05, 0.3, 1];
export const VIEWS = [0, 45, 80];
export interface Case { lobe: (typeof LOBES)[number]; roughness: number; view: number }
export const CASES: Case[] = LOBES.flatMap((lobe) => ROUGHNESSES.flatMap((roughness) => VIEWS.map((view) => ({ lobe, roughness, view }))));
export const nameOf = (c: Case): string => `${c.lobe}, roughness ${c.roughness}, view ${c.view}°:`;
const LEAST_P = 0.01 / CASES.length;
const LEAST_EXPECTED = 5;
const STANDARD_ERRORS = 4;
const F32_STEP = 2 ** -24;
const ARITHMETIC_STEPS = 64;
export const f32Scale = (roughness: number): number => (ARITHMETIC_STEPS + 2 / roughness ** 4) * F32_STEP;

export interface Tally { cells: Float64Array; undirected: number; mean: number; deviation: number; spread: number; toward: [number, number, number] }
export function tally(draws: Float32Array): Tally {
  const cells = new Float64Array(CELLS); const toward: [number, number, number] = [0, 0, 0];
  const count = draws.length / 5; let undirected = 0; let sum = 0; let squares = 0;
  for (let k = 0; k < count; k++) {
    const [x, y, z, pdf, weight] = [draws[k * 5]!, draws[k * 5 + 1]!, draws[k * 5 + 2]!, draws[k * 5 + 3]!, draws[k * 5 + 4]!];
    if (pdf === 0) { undirected++; continue; }
    const phi = Math.atan2(y, x); const turn = (phi < 0 ? phi + 2 * Math.PI : phi) / (2 * Math.PI);
    const i = Math.min(COS_CELLS - 1, Math.max(0, Math.floor(((z + 1) * COS_CELLS) / 2))); const j = Math.min(PHI_CELLS - 1, Math.floor(turn * PHI_CELLS));
    cells[i * PHI_CELLS + j]! += 1;
    toward[0] += x; toward[1] += y; toward[2] += z; sum += weight; squares += weight * weight;
  }
  const found = Math.max(1, count - undirected); const mean = sum / count; const meanFound = sum / found;
  return {
    cells, undirected, mean, deviation: Math.sqrt(Math.max(0, squares / count - mean * mean)),
    spread: Math.sqrt(Math.max(0, squares / found - meanFound * meanFound)) / Math.abs(meanFound), toward: [toward[0] / found, toward[1] / found, toward[2] / found],
  };
}
export const standardError = (t: Tally): number => t.deviation / Math.sqrt(DRAWS);

function logGamma(a: number): number {
  let shift = 0; let x = a;
  for (; x < 12; x++) shift -= Math.log(x);
  const inverse = 1 / (x * x);
  return shift + (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + (1 / 12 - inverse * (1 / 360 - inverse * (1 / 1260 - inverse / 1680))) / x;
}
export function upperGamma(a: number, x: number): number {
  if (!(x > 0)) return 1;
  const front = Math.exp(a * Math.log(x) - x - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a; let sum = term;
    for (let n = 1; term > sum * 1e-16; n++) { term *= x / (a + n); sum += term; }
    return 1 - front * sum;
  }
  let b = x + 1 - a; let c = 1e300; let d = 1 / b; let h = d; let step = 0;
  for (let n = 1; Math.abs(step - 1) > 1e-14; n++) {
    const an = -n * (n - a);
    b += 2; d = 1 / (an * d + b); c = b + an / c; step = c * d; h *= step;
  }
  return front * h;
}

export interface Verdict { open: string | null; distribution: string | null; mean: string | null }
export function judge(c: Case, t: Tally, g: Integral): Verdict {
  const say = (text: string): string => `${nameOf(c)} ${text}`;
  if (!Number.isFinite(g.total + g.light + t.mean + t.deviation)) return { open: null, distribution: say(`a value is not finite (pdf ${g.total}, f·cos ${g.light}, mean ${t.mean})`), mean: null };
  if (!g.converged) return { open: say(`the quadrature did not converge in ${g.rounds} rounds and ${g.directions} directions: ${g.why}`), distribution: null, mean: null };

  const slack = f32Scale(c.roughness) + g.totalError;
  const scale = Math.min(1 + slack, Math.max(1 - slack, (1 - t.undirected / DRAWS) / g.total));
  const undirected = DRAWS * (1 - scale * g.total);
  let distribution: string | null = null;
  if (undirected < -1e-3) distribution = say(`the pdf integrates to ${g.total.toPrecision(6)} over the sphere, more than 1`);
  else {
    const bins: { expected: number; drawn: number }[] = []; const pool = { expected: 0, drawn: 0 };
    const put = (expected: number, drawn: number): void => {
      if (expected >= LEAST_EXPECTED) bins.push({ expected, drawn });
      else { pool.expected += expected; pool.drawn += drawn; }
    };
    g.cells.forEach((mass, k) => put(DRAWS * scale * mass, t.cells[k]!));
    put(Math.max(0, undirected), t.undirected);
    bins.sort((a, b) => a.expected - b.expected);
    if (pool.expected >= LEAST_EXPECTED) bins.push(pool);
    else if (bins[0]) { bins[0].expected += pool.expected; bins[0].drawn += pool.drawn; }
    const chi = bins.reduce((s, b) => s + (b.drawn - b.expected) ** 2 / b.expected, 0);
    const p = bins.length > 1 ? upperGamma((bins.length - 1) / 2, chi / 2) : 0;
    if (!(p >= LEAST_P)) distribution = say(`χ² ${chi.toPrecision(6)} over ${bins.length} cells, p ${p.toExponential(2)} under ${LEAST_P.toExponential(2)}; the pdf integrates to ${g.total.toPrecision(6)}, ${t.undirected} draws found no direction`);
  }
  const albedo = scale * g.light;
  const allowed = STANDARD_ERRORS * standardError(t) + (ARITHMETIC_STEPS * F32_STEP + f32Scale(c.roughness) * t.spread) * Math.abs(albedo) + g.lightError;
  const off = Math.abs(t.mean - albedo);
  return { open: null, distribution, mean: off <= allowed ? null : say(`the mean of f·cos ÷ pdf is ${t.mean.toPrecision(7)} and the albedo ${albedo.toPrecision(7)}, ${off.toExponential(2)} apart where ${allowed.toExponential(2)} is allowed`) };
}
