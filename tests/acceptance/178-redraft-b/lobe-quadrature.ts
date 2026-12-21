export const COS_BINS = 32;
export const PHI_BINS = 64;
export const BINS = COS_BINS * PHI_BINS;
const TAU = 2 * Math.PI;
const GAUSS_X = [-0.8611363115940526, -0.3399810435848563, 0.3399810435848563, 0.8611363115940526];
const GAUSS_W = [0.3478548451374538, 0.6521451548625461, 0.6521451548625461, 0.3478548451374538];
export const NODES_PER_RECT = 16;

export interface Rect { c0: number; c1: number; p0: number; p1: number; bin: number; draws: Int32Array; p: number; f: number; peakF: number }

export const binOf = (c: number, phi: number): number =>
  Math.min(COS_BINS - 1, Math.floor(((c + 1) / 2) * COS_BINS)) * PHI_BINS + Math.min(PHI_BINS - 1, Math.floor((phi / TAU) * PHI_BINS));

export function gridRect(bin: number, draws: Int32Array): Rect {
  const i = Math.floor(bin / PHI_BINS); const j = bin % PHI_BINS;
  return { c0: -1 + (2 * i) / COS_BINS, c1: -1 + (2 * (i + 1)) / COS_BINS, p0: (TAU * j) / PHI_BINS, p1: (TAU * (j + 1)) / PHI_BINS, bin, draws, p: 0, f: 0, peakF: 0 };
}

export function writeRectNodes(r: Rect, into: Float32Array, at: number): void {
  const hc = (r.c1 - r.c0) / 2; const mc = (r.c0 + r.c1) / 2; const hp = (r.p1 - r.p0) / 2; const mp = (r.p0 + r.p1) / 2;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const c = mc + hc * GAUSS_X[i]!; const phi = mp + hp * GAUSS_X[j]!; const s = Math.sqrt(Math.max(0, 1 - c * c));
    const k = (at + i * 4 + j) * 3;
    into[k] = s * Math.cos(phi); into[k + 1] = s * Math.sin(phi); into[k + 2] = c;
  }
}

export function integrateRect(r: Rect, values: Float32Array, at: number): void {
  const area = ((r.c1 - r.c0) / 2) * ((r.p1 - r.p0) / 2);
  let p = 0; let f = 0; let peakF = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const k = (at + i * 4 + j) * 2; const w = GAUSS_W[i]! * GAUSS_W[j]! * area;
    const pdf = values[k]!; const fcos = values[k + 1]!;
    p += w * pdf; f += w * fcos;
    if (Math.abs(fcos) > peakF) peakF = Math.abs(fcos);
  }
  Object.assign(r, { p, f, peakF });
}

export function halvesAlongLongerArc(r: Rect, cosOf: Float64Array, phiOf: Float64Array): Rect[] {
  const thetaArc = Math.abs(Math.acos(r.c0) - Math.acos(r.c1));
  const widestSine = r.c0 <= 0 && r.c1 >= 0 ? 1 : Math.sqrt(1 - Math.min(r.c0 * r.c0, r.c1 * r.c1));
  const phiArc = (r.p1 - r.p0) * widestSine;
  const blank = { bin: r.bin, p: 0, f: 0, peakF: 0 };
  if (thetaArc >= phiArc) {
    const m = (r.c0 + r.c1) / 2;
    return [
      { ...blank, c0: r.c0, c1: m, p0: r.p0, p1: r.p1, draws: r.draws.filter((s) => cosOf[s]! < m) },
      { ...blank, c0: m, c1: r.c1, p0: r.p0, p1: r.p1, draws: r.draws.filter((s) => cosOf[s]! >= m) },
    ];
  }
  const m = (r.p0 + r.p1) / 2;
  return [
    { ...blank, c0: r.c0, c1: r.c1, p0: r.p0, p1: m, draws: r.draws.filter((s) => phiOf[s]! < m) },
    { ...blank, c0: r.c0, c1: r.c1, p0: m, p1: r.p1, draws: r.draws.filter((s) => phiOf[s]! >= m) },
  ];
}

function logGamma(x: number): number {
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const z = x - 1; let a = c[0]!; const t = z + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i]! / (z + i);
  return 0.5 * Math.log(TAU) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

export function upperRegularizedGamma(a: number, x: number): number {
  if (x <= 0) return 1;
  const front = -x + a * Math.log(x) - logGamma(a);
  if (x < a + 1) {
    let term = 1 / a; let sum = term;
    for (let n = 1; n < 100_000 && Math.abs(term) > Math.abs(sum) * 1e-16; n++) { term *= x / (a + n); sum += term; }
    return Math.max(0, 1 - sum * Math.exp(front));
  }
  const tiny = 1e-300; let b = x + 1 - a; let c = 1 / tiny; let d = 1 / b; let h = d;
  for (let i = 1; i < 100_000; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d; const step = d * c; h *= step;
    if (Math.abs(step - 1) < 1e-16) break;
  }
  return Math.exp(front) * h;
}

export interface Chi2 { chi2: number; dof: number; p: number }
export function pooledPearson(observed: number[], expected: number[]): Chi2 {
  const big: [number, number][] = []; let pooled: [number, number] = [0, 0];
  observed.forEach((o, k) => { const e = expected[k]!; if (e >= 5) big.push([o, e]); else pooled = [pooled[0] + o, pooled[1] + e]; });
  if (pooled[1] >= 5) big.push(pooled);
  else if (big.length > 0 && (pooled[0] > 0 || pooled[1] > 0)) {
    const smallest = big.reduce((m, cell, k) => (cell[1] < big[m]![1] ? k : m), 0);
    big[smallest] = [big[smallest]![0] + pooled[0], big[smallest]![1] + pooled[1]];
  }
  const chi2 = big.reduce((s, [o, e]) => s + (o - e) ** 2 / e, 0);
  const dof = big.length - 1;
  return { chi2, dof, p: dof > 0 ? upperRegularizedGamma(dof / 2, chi2 / 2) : 1 };
}
