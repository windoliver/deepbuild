import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, failsNaming, fmt, none, runGpu, sha256, shown, tilde, useDir, useGpu, type JsonObject, type Planted } from './helpers.ts';
import { gammaQ, rectNodes, splitRect, type Rect } from './reference.ts';

const gpu = useGpu();
const dir = useDir();
const LOBES = ['diffuse', 'specular', 'coat', 'sheen', 'transmission', 'fiber'] as const;
type Lobe = (typeof LOBES)[number];
const ROUGHNESS = [0.05, 0.3, 1];
const VIEWS = [0, 45, 80];
const N = 1_000_000;
const C_BINS = 32;
const P_BINS = 64;
const CASES = LOBES.length * ROUGHNESS.length * VIEWS.length;
const MAX_ROUNDS = 40;
const MAX_CELLS = 100_000;

interface Case { lobe: Lobe; roughness: number; view: number; name: string }
interface Drawn { counts: Float64Array; missing: number; cs: Float32Array; ps: Float32Array; order: Int32Array; start: Int32Array; mean: number; se: number; bad: number }
interface Cell extends Rect { bin: number; p: number; f: number; pdfs: number[]; samples: Int32Array }

const casesOf = (lobe: Lobe): Case[] => ROUGHNESS.flatMap((roughness) => VIEWS.map((view) => ({ lobe, roughness, view, name: `${lobe} at view ${view}° roughness ${roughness}` })));
const lobeCall = (c: Case, extra: JsonObject): JsonObject => ({ call: 'final_lobe', lobe: c.lobe, roughness: c.roughness, view: c.view, ...extra });
const binOf = (c: number, p: number): number => Math.min(C_BINS - 1, Math.floor(((c + 1) / 2) * C_BINS)) * P_BINS + Math.min(P_BINS - 1, Math.floor((p / (2 * Math.PI)) * P_BINS));
function readF32(out: string, sha: unknown, floats: number, what: string): Float32Array {
  expect(sha, `${what} is written, named by a SHA-256`).toMatch(/^[0-9a-f]{64}$/);
  const path = join(out, `${String(sha)}.f32`); const bytes = readFileSync(path);
  expect(sha256(bytes), `${what}'s file hashes to its name`).toBe(sha);
  expect(bytes.length, `${what} holds ${floats} f32 values`).toBe(floats * 4);
  rmSync(path);
  return new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
}

function draw(bin: string, out: string, cases: Case[], planted?: Planted): Drawn[] {
  const replies = runGpu(bin, out, cases.map((c) => lobeCall(c, { mode: 'draw', count: N })), planted ? { planted } : {});
  return replies.map((r, k) => {
    expect(r['code'], `${cases[k]!.name}: the draw answered: ${tilde(shown(r))}`).toBeUndefined();
    const v = readF32(out, r['samples'], N * 5, `${cases[k]!.name}: the drawn directions`);
    const binAt = new Int32Array(N); const counts = new Float64Array(C_BINS * P_BINS); const cs = new Float32Array(N); const ps = new Float32Array(N);
    let missing = 0; let sum = 0; let sumSq = 0; let bad = 0;
    for (let s = 0; s < N; s++) {
      const [x, y, z, pdf, w] = [v[s * 5]!, v[s * 5 + 1]!, v[s * 5 + 2]!, v[s * 5 + 3]!, v[s * 5 + 4]!];
      if (!Number.isFinite(w)) bad += 1; else { sum += w; sumSq += w * w; }
      const len = Math.hypot(x, y, z);
      if (!(pdf > 0) || !(len > 0)) { binAt[s] = -1; missing += 1; continue; }
      cs[s] = Math.max(-1, Math.min(1, z / len)); ps[s] = (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI);
      binAt[s] = binOf(cs[s]!, ps[s]!); counts[binAt[s]!]! += 1;
    }
    const start = new Int32Array(C_BINS * P_BINS + 1);
    for (let b = 0; b < C_BINS * P_BINS; b++) start[b + 1] = start[b]! + counts[b]!;
    const fill = start.slice(0, -1); const order = new Int32Array(N - missing);
    for (let s = 0; s < N; s++) if (binAt[s]! >= 0) order[fill[binAt[s]!]!++] = s;
    const mean = sum / N;
    return { counts, missing, cs, ps, order, start, mean, se: Math.sqrt(Math.max(0, sumSq / N - mean * mean) / (N - 1)), bad };
  });
}
function evaluate(bin: string, out: string, cases: Case[], cells: Cell[][], round: number, planted?: Planted): void {
  const calls = cases.map((c, k) => {
    const dirs = new Float32Array(cells[k]!.length * 16 * 3);
    cells[k]!.forEach((cell, i) => rectNodes(cell).dirs.forEach((d, j) => dirs.set(d, (i * 16 + j) * 3)));
    const path = join(out, `directions-${k}-${round}.f32`);
    writeFileSync(path, dirs);
    return lobeCall(c, { mode: 'eval', directions: path });
  });
  const replies = runGpu(bin, out, calls, planted ? { planted } : {});
  replies.forEach((r, k) => {
    expect(r['code'], `${cases[k]!.name}: the eval answered: ${tilde(shown(r))}`).toBeUndefined();
    const v = readF32(out, r['values'], cells[k]!.length * 16 * 2, `${cases[k]!.name}: the evaluated pdf and f·cos`);
    cells[k]!.forEach((cell, i) => {
      const { weights } = rectNodes(cell);
      cell.pdfs = weights.map((_, j) => v[(i * 16 + j) * 2]!);
      cell.p = weights.reduce((s, w, j) => s + w * v[(i * 16 + j) * 2]!, 0);
      cell.f = weights.reduce((s, w, j) => s + w * v[(i * 16 + j) * 2 + 1]!, 0);
    });
    rmSync(join(out, `directions-${k}-${round}.f32`));
  });
}
const within = (d: Drawn, cell: Rect, samples: Int32Array): Int32Array =>
  samples.filter((s) => d.cs[s]! >= cell.c0 && d.cs[s]! < cell.c1 && d.ps[s]! >= cell.p0 && d.ps[s]! < cell.p1);

function integrate(bin: string, out: string, cases: Case[], drawn: Drawn[], planted?: Planted): { p: Float64Array; albedo: number }[] {
  const totals = cases.map(() => ({ p: new Float64Array(C_BINS * P_BINS), albedo: 0 }));
  let active: Cell[][] = cases.map((_, k) => Array.from({ length: C_BINS * P_BINS }, (_, b): Cell => {
    const i = Math.floor(b / P_BINS); const j = b % P_BINS;
    return { c0: -1 + (2 * i) / C_BINS, c1: -1 + (2 * (i + 1)) / C_BINS, p0: (2 * Math.PI * j) / P_BINS, p1: (2 * Math.PI * (j + 1)) / P_BINS, depth: 0, bin: b, p: 0, f: 0, pdfs: [], samples: drawn[k]!.order.subarray(drawn[k]!.start[b]!, drawn[k]!.start[b + 1]!) };
  }));
  evaluate(bin, out, cases, active, 0, planted);
  for (let round = 1; round <= MAX_ROUNDS && active.some((a) => a.length); round++) {
    const children = active.map((cells, k) => cells.flatMap((cell) => splitRect(cell, cell.pdfs).map((r): Cell => ({ ...r, bin: cell.bin, p: 0, f: 0, pdfs: [], samples: within(drawn[k]!, r, cell.samples) }))));
    evaluate(bin, out, cases, children, round, planted);
    active = active.map((cells, k) => cells.flatMap((cell, i) => {
      const [a, b] = [children[k]![2 * i]!, children[k]![2 * i + 1]!];
      const p = a.p + b.p; const f = a.f + b.f;
      const settled = Math.abs(p - cell.p) * N <= 0.02 * Math.sqrt(Math.max(p * N, 1)) && Math.abs(f - cell.f) <= 1e-9 + 1e-7 * Math.abs(f);
      const unseen = [a, b].some((ch) => ch.samples.length > 0 && ch.p * N < ch.samples.length / 1000);
      if ((settled && !unseen) || !Number.isFinite(p + f) || round === MAX_ROUNDS || cells.length > MAX_CELLS) { totals[k]!.p[cell.bin]! += p; totals[k]!.albedo += f; return []; }
      return [a, b];
    }));
  }
  return totals;
}

function judge(c: Case, d: Drawn, q: { p: Float64Array; albedo: number }): string[] {
  const failures: string[] = [];
  if (d.bad) failures.push(`${c.name}: ${d.bad} drawn weights are not finite`);
  const cells: [number, number][] = [];
  let pooled: [number, number] = [0, 0]; let mass = 0;
  for (let b = 0; b < C_BINS * P_BINS; b++) {
    const e = N * Math.max(0, q.p[b]!); mass += q.p[b]!;
    if (e < 5) pooled = [pooled[0] + d.counts[b]!, pooled[1] + e]; else cells.push([d.counts[b]!, e]);
  }
  const left = N * Math.max(0, 1 - mass);
  if (left < 5) pooled = [pooled[0] + d.missing, pooled[1] + left]; else cells.push([d.missing, left]);
  if (pooled[1] > 0) cells.push(pooled); else if (pooled[0] > 0) failures.push(`${c.name}: ${pooled[0]} directions fall where the pdf integrates to 0`);
  const chi = cells.reduce((s, [o, e]) => s + (o - e) ** 2 / e, 0); const dof = cells.length - 1;
  const p = dof > 0 ? gammaQ(dof / 2, chi / 2) : 1;
  if (!(p >= 0.01 / CASES)) failures.push(`${c.name}: χ² ${fmt(chi)} on ${dof} degrees of freedom, p = ${p.toExponential(3)} under ${fmt(0.01 / CASES)}`);
  const gap = Math.abs(d.mean - q.albedo);
  if (!(gap <= 4 * d.se + 1e-6)) failures.push(`${c.name}: the mean of f·cos ÷ pdf is ${fmt(d.mean)}, the albedo by quadrature ${fmt(q.albedo)}, ${fmt(gap / Math.max(d.se, 1e-300))} standard errors apart`);
  return failures;
}
function lobeFailures(lobes: readonly Lobe[], planted?: Planted): string[] {
  return lobes.flatMap((lobe) => {
    const out = dir(); const cases = casesOf(lobe);
    const drawn = draw(gpu(), out, cases, planted);
    const quadrature = integrate(gpu(), out, cases, drawn, planted);
    return cases.flatMap((c, k) => judge(c, drawn[k]!, quadrature[k]!));
  });
}

describe(`${AC[19]} every lobe's sampler draws its pdf and weighs to its albedo`, () => {
  it(`${AC[19]} each lobe at roughness 0.05, 0.3 and 1 and view 0°, 45° and 80° passes Pearson χ² at p ≥ 0.01 after Bonferroni over 54 cases, and its mean f·cos ÷ pdf is its albedo within 4 standard errors`, () => {
    none(lobeFailures(LOBES), 'the final\'s lobe samplers');
  }, TIMEOUT);

  it(`${AC[19]} planted specular_pdf_without_jacobian fails, naming the lobe, angle and roughness`, () => {
    failsNaming(lobeFailures(['specular'], 'specular_pdf_without_jacobian'), ['specular at view'], 'a specular pdf without the 1 ÷ (4 |v·h|) Jacobian');
  }, TIMEOUT);

  it(`${AC[19]} planted fiber_draws_uniform_sphere keeps its mean and fails χ², naming the lobe, angle and roughness`, () => {
    const failures = lobeFailures(['fiber'], 'fiber_draws_uniform_sphere');
    failsNaming(failures, ['fiber at view', 'χ²'], 'a fiber sampler that draws uniformly on the sphere');
    expect(failures.filter((f) => f.includes('standard errors apart')), 'the uniform fiber sampler, weighted correctly, keeps its mean').toEqual([]);
  }, TIMEOUT);
});
